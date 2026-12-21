use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;
use std::time::Instant;

use crate::catalog::{Basis, Catalog, SkyStar, Vec3, cubemap_bases};
use crate::fft::{C32, unpack_two_real_fft2d};
use crate::template::{
    DetailedScore, FACE_HALF_EXTENT, GRID_N, TemplateBank, fly_spaceship_3d, refine_candidate,
    score_exact,
};

#[derive(Clone, Debug)]
pub struct SearchHit {
    pub vantage_idx: usize,
    pub vantage_name: String,
    pub vantage_pos: Vec3,
    pub dist_from_sol: f32,
    pub coarse_score: f32,
    pub detail: DetailedScore,
}

pub struct SearchConfig {
    pub word: String,
    /// Angular widths (in degrees) of the word to search in coarse pass.
    pub scales_deg: Vec<f32>,
    /// Number of roll angles across 360 degrees.
    pub num_rotations: usize,
    /// Maximum distance from Sol (pc) for candidate vantage stars.
    pub max_vantage_dist: f32,
    /// Optional cap on number of vantage stars to scan (0 = all matching).
    pub max_stars: usize,
    /// Top K hits to return.
    pub top_k: usize,
    /// Minimum 3D distance (pc) between distinct winners so binaries/neighbors don't duplicate.
    pub min_separation_pc: f32,
    /// How many coarse peaks per vantage star to verify with Stage 2 exact scorer.
    pub peaks_per_star: usize,
    /// Minimum number of bright stars (<= 3.85 mag) across the sky to bother running FFTs.
    pub min_bright_stars: usize,
    /// If true, rank ALL stars in the catalog by bright-sky richness first and scan the richest skies!
    pub rich_first: bool,
    /// Hard maximum apparent magnitude allowed for any star forming a letter (e.g. 3.2 for Big Dipper brightness!).
    pub max_star_mag: f32,
    /// Number of top seeds to fly in continuous 3D parallax space (0 = disabled).
    pub fly3d_seeds: usize,
    /// Maximum 3D flight radius (pc) around each seed during 3D parallax optimization.
    pub fly3d_radius_pc: f32,
    /// Optional single vantage star index (e.g., Sol for calibration!).
    pub only_star_idx: Option<usize>,
    /// Number of worker threads (0 = auto).
    pub threads: usize,
}

impl Default for SearchConfig {
    fn default() -> Self {
        Self {
            word: "FUCK".to_string(),
            // 2 crisp coarse scales (28°, 38°) -> Stage 2 continuously refines across 22°–44°!
            scales_deg: vec![28.0, 38.0],
            num_rotations: 12,
            max_vantage_dist: 1800.0,
            max_stars: 0,
            top_k: 12,
            min_separation_pc: 5.0,
            peaks_per_star: 3,
            min_bright_stars: 400,
            rich_first: false,
            max_star_mag: 3.4,
            fly3d_seeds: 0,
            fly3d_radius_pc: 35.0,
            only_star_idx: None,
            threads: 0,
        }
    }
}

#[derive(Clone, Copy)]
struct CoarsePeak {
    score: f32,
    dir: Vec3,
    roll: f32,
    letter_height_rad: f32,
}

/// Splat stars up to `max_star_mag + 0.2` onto one tangent face for NCC Stage 1!
fn splat_face(stars: &[SkyStar], basis: &Basis, max_star_mag: f32, grid: &mut [f32]) {
    grid.fill(0.0);
    let inv_span = (GRID_N as f32) / (2.0 * FACE_HALF_EXTENT);
    let cut = max_star_mag + 0.20;

    for st in stars {
        if st.app_mag > cut {
            continue;
        }
        if let Some((u, v)) = basis.project(st.dir) {
            if u.abs() >= FACE_HALF_EXTENT || v.abs() >= FACE_HALF_EXTENT {
                continue;
            }
            let fx = (u + FACE_HALF_EXTENT) * inv_span - 0.5;
            let fy = (v + FACE_HALF_EXTENT) * inv_span - 0.5;
            let x0 = fx.floor() as isize;
            let y0 = fy.floor() as isize;
            let tx = fx - (x0 as f32);
            let ty = fy - (y0 as f32);

            let w = ((cut + 0.15 - st.app_mag) / 2.2).clamp(0.0, 1.0);
            let weights = [
                (x0, y0, (1.0 - tx) * (1.0 - ty) * w),
                (x0 + 1, y0, tx * (1.0 - ty) * w),
                (x0, y0 + 1, (1.0 - tx) * ty * w),
                (x0 + 1, y0 + 1, tx * ty * w),
            ];
            for (gx, gy, gw) in weights {
                if gx >= 0 && gx < GRID_N as isize && gy >= 0 && gy < GRID_N as isize {
                    grid[(gy as usize) * GRID_N + (gx as usize)] += gw;
                }
            }
        }
    }

    // Soft per-pixel saturation so one single mag -1 star doesn't blow up NCC energy
    for val in grid.iter_mut() {
        if *val > 0.0 {
            *val = *val / (1.0 + *val * 0.75);
        }
    }
}

#[inline]
fn record_peak(
    best_peaks: &mut Vec<CoarsePeak>,
    peaks_wanted: usize,
    face: &Basis,
    best_x: usize,
    best_y: usize,
    face_best: f32,
    roll: f32,
    letter_height_rad: f32,
    inv_span: f32,
) {
    let min_keep = if best_peaks.len() < peaks_wanted {
        0.0
    } else {
        best_peaks.last().unwrap().score
    };
    if face_best <= min_keep {
        return;
    }

    let u = ((best_x as f32) + 0.5) * inv_span - FACE_HALF_EXTENT;
    let v = ((best_y as f32) + 0.5) * inv_span - FACE_HALF_EXTENT;
    let dir = face.unproject(u, v);

    if let Some(existing) = best_peaks.iter_mut().find(|p| p.dir.dot(dir) > 0.90) {
        if face_best > existing.score {
            *existing = CoarsePeak {
                score: face_best,
                dir,
                roll,
                letter_height_rad,
            };
            best_peaks.sort_by(|a, b| b.score.partial_cmp(&a.score).unwrap());
        }
    } else {
        best_peaks.push(CoarsePeak {
            score: face_best,
            dir,
            roll,
            letter_height_rad,
        });
        best_peaks.sort_by(|a, b| b.score.partial_cmp(&a.score).unwrap());
        if best_peaks.len() > peaks_wanted {
            best_peaks.pop();
        }
    }
}

/// Evaluate one vantage star across all 12 icosahedron faces using **Normalized Cross-Correlation (NCC)**
/// + the complex-pair IFFT trick!
/// Dividing correlation by sqrt(local_energy + eps) prevents dense star blobs from outscoring clean,
/// isolated, Cassiopeia-style dark-sky constellations!
#[allow(clippy::too_many_arguments)]
fn scan_vantage_coarse(
    stars: &[SkyStar],
    faces: &[Basis],
    bank: &TemplateBank,
    peaks_wanted: usize,
    max_star_mag: f32,
    face_real: &mut [f32],
    face_fft: &mut [C32],
    energy_fft: &mut [C32],
    inv_norm_maps: &mut [Vec<f32>],
    corr_buf: &mut [C32],
    scratch: &mut [C32],
) -> Vec<CoarsePeak> {
    let mut best_peaks: Vec<CoarsePeak> = Vec::with_capacity(peaks_wanted + 1);
    let n = GRID_N;
    let nn = n * n;
    let inv_span = (2.0 * FACE_HALF_EXTENT) / (n as f32);
    let border = 8usize;
    let n_tpl = bank.templates.len();

    for face in faces {
        splat_face(stars, face, max_star_mag, face_real);

        // Pack BOTH face_real (Re) and face_real^2 (Im) into ONE single forward 2D FFT!
        for i in 0..nn {
            let v = face_real[i];
            corr_buf[i] = C32::new(v, v * v);
        }
        bank.plan.fft_2d(corr_buf, scratch, false);
        unpack_two_real_fft2d(corr_buf, face_fft, energy_fft);

        // Compute per-scale local energy normalizers (packed in pairs when >= 2 scales!)
        let mut si = 0;
        while si + 1 < bank.energy_masks.len() {
            let ma = &bank.energy_masks[si];
            let mb = &bank.energy_masks[si + 1];
            for i in 0..nn {
                let e = energy_fft[i];
                let ca = e.mul_conj(ma.fft[i]);
                let cb = e.mul_conj(mb.fft[i]);
                corr_buf[i] = C32::new(ca.re - cb.im, ca.im + cb.re);
            }
            bank.plan.fft_2d(corr_buf, scratch, true);
            let (left, right) = inv_norm_maps.split_at_mut(si + 1);
            let map_a = &mut left[si];
            let map_b = &mut right[0];
            for i in 0..nn {
                let c = corr_buf[i];
                map_a[i] = (c.re.max(0.0) + 0.012).sqrt().recip();
                map_b[i] = (c.im.max(0.0) + 0.012).sqrt().recip();
            }
            si += 2;
        }
        if si < bank.energy_masks.len() {
            let ma = &bank.energy_masks[si];
            for i in 0..nn {
                corr_buf[i] = energy_fft[i].mul_conj(ma.fft[i]);
            }
            bank.plan.fft_2d(corr_buf, scratch, true);
            let inv_map = &mut inv_norm_maps[si];
            for i in 0..nn {
                inv_map[i] = (corr_buf[i].re.max(0.0) + 0.012).sqrt().recip();
            }
        }

        // Correlate templates in pairs (each pair shares the same scale_idx when num_rotations is even!)
        let mut ti = 0;
        while ti + 1 < n_tpl {
            let ta = &bank.templates[ti];
            let tb = &bank.templates[ti + 1];
            let inv_a = &inv_norm_maps[ta.scale_idx];
            let inv_b = &inv_norm_maps[tb.scale_idx];

            for i in 0..nn {
                let f = face_fft[i];
                let ca = f.mul_conj(ta.fft[i]);
                let cb = f.mul_conj(tb.fft[i]);
                corr_buf[i] = C32::new(ca.re - cb.im, ca.im + cb.re);
            }
            bank.plan.fft_2d(corr_buf, scratch, true);

            let mut best_a = f32::NEG_INFINITY;
            let mut ax = 0usize;
            let mut ay = 0usize;
            let mut best_b = f32::NEG_INFINITY;
            let mut bx = 0usize;
            let mut by = 0usize;

            for y in border..(n - border) {
                let row = y * n;
                for x in border..(n - border) {
                    let idx = row + x;
                    let c = corr_buf[idx];
                    let va = c.re * inv_a[idx];
                    let vb = c.im * inv_b[idx];
                    if va > best_a {
                        best_a = va;
                        ax = x;
                        ay = y;
                    }
                    if vb > best_b {
                        best_b = vb;
                        bx = x;
                        by = y;
                    }
                }
            }

            record_peak(
                &mut best_peaks,
                peaks_wanted,
                face,
                ax,
                ay,
                best_a,
                ta.roll,
                ta.letter_height_rad,
                inv_span,
            );
            record_peak(
                &mut best_peaks,
                peaks_wanted,
                face,
                bx,
                by,
                best_b,
                tb.roll,
                tb.letter_height_rad,
                inv_span,
            );

            ti += 2;
        }

        if ti < n_tpl {
            let ta = &bank.templates[ti];
            let inv_a = &inv_norm_maps[ta.scale_idx];
            for i in 0..nn {
                corr_buf[i] = face_fft[i].mul_conj(ta.fft[i]);
            }
            bank.plan.fft_2d(corr_buf, scratch, true);
            let mut best_a = f32::NEG_INFINITY;
            let mut ax = 0usize;
            let mut ay = 0usize;
            for y in border..(n - border) {
                let row = y * n;
                for x in border..(n - border) {
                    let idx = row + x;
                    let va = corr_buf[idx].re * inv_a[idx];
                    if va > best_a {
                        best_a = va;
                        ax = x;
                        ay = y;
                    }
                }
            }
            record_peak(
                &mut best_peaks,
                peaks_wanted,
                face,
                ax,
                ay,
                best_a,
                ta.roll,
                ta.letter_height_rad,
                inv_span,
            );
        }
    }

    best_peaks
}

fn insert_leaderboard(
    board: &mut Vec<SearchHit>,
    hit: SearchHit,
    top_k: usize,
    min_sep_sq: f32,
) -> bool {
    if let Some(idx) = board
        .iter()
        .position(|h| h.vantage_pos.sub(hit.vantage_pos).len_sq() < min_sep_sq)
    {
        if hit.detail.total > board[idx].detail.total {
            board[idx] = hit;
            board.sort_by(|a, b| b.detail.total.partial_cmp(&a.detail.total).unwrap());
            return true;
        }
        return false;
    }

    if board.len() < top_k || hit.detail.total > board.last().unwrap().detail.total {
        board.push(hit);
        board.sort_by(|a, b| b.detail.total.partial_cmp(&a.detail.total).unwrap());
        if board.len() > top_k {
            board.pop();
        }
        return true;
    }
    false
}

/// Run the full multi-threaded Milky Way search!
pub fn search_galaxy(catalog: &Catalog, cfg: &SearchConfig) -> Vec<SearchHit> {
    let t0 = Instant::now();
    let bank = TemplateBank::new(&cfg.word, &cfg.scales_deg, cfg.num_rotations);
    let faces = cubemap_bases();

    let num_threads = if cfg.threads > 0 {
        cfg.threads
    } else {
        std::thread::available_parallelism()
            .map(|n| n.get())
            .unwrap_or(4)
    };

    let mut ordered = Vec::new();
    if let Some(only_idx) = cfg.only_star_idx {
        ordered.push(only_idx);
    } else if cfg.rich_first {
        // Phase 0: Ultra-fast parallel bright-sky census across ALL stars in the catalog!
        let t_rank = Instant::now();
        let n_all = catalog.len();
        let mut counts = vec![0u32; n_all];
        let chunk_sz = (n_all + num_threads - 1) / num_threads;
        std::thread::scope(|s| {
            for (ti, chunk) in counts.chunks_mut(chunk_sz).enumerate() {
                let start_i = ti * chunk_sz;
                s.spawn(move || {
                    for (off, slot) in chunk.iter_mut().enumerate() {
                        let i = start_i + off;
                        if catalog.pos(i).len() <= cfg.max_vantage_dist {
                            *slot = catalog.count_bright_stars(i, 3.85) as u32;
                        }
                    }
                });
            }
        });

        let c300 = counts.iter().filter(|&&c| c >= 300).count();
        let c500 = counts.iter().filter(|&&c| c >= 500).count();
        let c800 = counts.iter().filter(|&&c| c >= 800).count();
        let cmax = counts.iter().copied().max().unwrap_or(0);
        eprintln!(
            "Bright-sky census (<= 3.85 mag) across {} stars in {:.2}s: max={}, >=300: {}, >=500: {}, >=800: {}",
            n_all,
            t_rank.elapsed().as_secs_f32(),
            cmax,
            c300,
            c500,
            c800
        );

        // Keep all rich skies (>= min_bright_stars) and shuffle via golden-ratio stride so we
        // explore EVERY region of the spiral arm evenly (not just one 480 pc cluster blob)!
        let ranked: Vec<(u32, usize)> = counts
            .iter()
            .enumerate()
            .filter(|&(_, &c)| (c as usize) >= cfg.min_bright_stars)
            .map(|(i, &c)| (c, i))
            .collect();
        let n_p = ranked.len();
        if n_p > 0 {
            let mut stride = ((n_p as f64) * 0.61803398875) as usize | 1;
            while gcd(stride, n_p) != 1 {
                stride += 2;
            }
            let mut idx = 0;
            let limit = if cfg.max_stars > 0 { cfg.max_stars.min(n_p) } else { n_p };
            ordered.reserve(limit);
            for _ in 0..limit {
                ordered.push(ranked[idx].1);
                idx = (idx + stride) % n_p;
            }
        }
    } else {
        let mut candidates: Vec<usize> = Vec::new();
        for i in 0..catalog.len() {
            let p = catalog.pos(i);
            if p.len() <= cfg.max_vantage_dist {
                candidates.push(i);
            }
        }
        let n_cand = candidates.len();
        ordered.reserve(n_cand);
        if n_cand > 0 {
            let mut stride = ((n_cand as f64) * 0.61803398875) as usize | 1;
            while gcd(stride, n_cand) != 1 {
                stride += 2;
            }
            let mut idx = 0;
            for _ in 0..n_cand {
                ordered.push(candidates[idx]);
                idx = (idx + stride) % n_cand;
            }
        }
        if cfg.max_stars > 0 && ordered.len() > cfg.max_stars {
            ordered.truncate(cfg.max_stars);
        }
    }

    let total_vantage = ordered.len();

    eprintln!(
        "Searching for \"{}\" across {} vantage stars (<= {:.0} pc) using {} threads ({} NCC templates/face)...",
        bank.layout.word,
        total_vantage,
        cfg.max_vantage_dist,
        num_threads,
        bank.templates.len()
    );

    let next_job = AtomicUsize::new(0);
    let done_count = AtomicUsize::new(0);
    let pool_k = cfg.top_k.max(cfg.fly3d_seeds);
    let leaderboard: Mutex<Vec<SearchHit>> = Mutex::new(Vec::with_capacity(pool_k + 1));
    let min_sep_sq = cfg.min_separation_pc * cfg.min_separation_pc;
    let num_scales = bank.energy_masks.len();

    std::thread::scope(|s| {
        for _ in 0..num_threads {
            s.spawn(|| {
                let mut visible: Vec<SkyStar> = Vec::with_capacity(2048);
                let mut face_real = vec![0.0_f32; GRID_N * GRID_N];
                let mut face_fft = vec![C32::default(); GRID_N * GRID_N];
                let mut energy_fft = vec![C32::default(); GRID_N * GRID_N];
                let mut inv_norm_maps = vec![vec![1.0_f32; GRID_N * GRID_N]; num_scales];
                let mut corr_buf = vec![C32::default(); GRID_N * GRID_N];
                let mut scratch = vec![C32::default(); GRID_N];

                loop {
                    let start = next_job.fetch_add(16, Ordering::Relaxed);
                    if start >= total_vantage {
                        break;
                    }
                    let end = (start + 16).min(total_vantage);

                    for &vantage_idx in &ordered[start..end] {
                        catalog.visible_stars(vantage_idx, &mut visible);
                        if visible.len() < 30 {
                            continue;
                        }

                        let peaks = scan_vantage_coarse(
                            &visible,
                            &faces,
                            &bank,
                            cfg.peaks_per_star,
                            cfg.max_star_mag,
                            &mut face_real,
                            &mut face_fft,
                            &mut energy_fft,
                            &mut inv_norm_maps,
                            &mut corr_buf,
                            &mut scratch,
                        );

                        for pk in peaks {
                            let quick = score_exact(
                                &bank.layout,
                                &visible,
                                pk.dir,
                                pk.roll,
                                pk.letter_height_rad,
                                0.15,
                                cfg.max_star_mag,
                                None,
                                false,
                            );

                            let should_refine = {
                                let lb = leaderboard.lock().unwrap();
                                lb.len() < pool_k
                                    || quick.total > lb.last().unwrap().detail.total * 0.45
                            };

                            if should_refine {
                                let refined = refine_candidate(
                                    &bank.layout,
                                    &visible,
                                    pk.dir,
                                    pk.roll,
                                    pk.letter_height_rad,
                                    cfg.max_star_mag,
                                );
                                if refined.total <= 0.0 {
                                    continue;
                                }
                                let vantage_pos = catalog.pos(vantage_idx);
                                let hit = SearchHit {
                                    vantage_idx,
                                    vantage_name: catalog.star_name(vantage_idx),
                                    vantage_pos,
                                    dist_from_sol: vantage_pos.len(),
                                    coarse_score: pk.score,
                                    detail: refined,
                                };

                                let mut lb = leaderboard.lock().unwrap();
                                let prev_best =
                                    lb.first().map(|h| h.detail.total).unwrap_or(0.0);
                                if insert_leaderboard(&mut lb, hit, pool_k, min_sep_sq) {
                                    let new_best = lb[0].detail.total;
                                    if new_best > prev_best + 1e-4 {
                                        let h = &lb[0];
                                        eprintln!(
                                            "  [NEW #1] {:<14} ({:5.1} pc) | score={:.3} ({}/{}v minL={:.2} prec={:.0}% mag={:.1}..{:.1} dMag={:.1}) fov={:.1}°",
                                            h.vantage_name,
                                            h.dist_from_sol,
                                            h.detail.total,
                                            h.detail.matched_vertices,
                                            h.detail.total_vertices,
                                            h.detail.min_letter,
                                            h.detail.precision * 100.0,
                                            h.detail.best_mag,
                                            h.detail.worst_mag,
                                            h.detail.mag_delta,
                                            (h.detail.letter_height_rad * bank.layout.width).to_degrees()
                                        );
                                    }
                                }
                            }
                        }
                    }

                    let done = done_count.fetch_add(end - start, Ordering::Relaxed) + (end - start);
                    let step_log = if total_vantage >= 50_000 { 10_000 } else { 2_000 };
                    if done % step_log < 16 || done == total_vantage {
                        let dt = t0.elapsed().as_secs_f32().max(0.001);
                        let rate = (done as f32) / dt;
                        eprintln!(
                            "  progress: {}/{} ({:.1}%) | {:.0} stars/s | elapsed {:.1}s",
                            done,
                            total_vantage,
                            100.0 * (done as f32) / (total_vantage as f32),
                            rate,
                            dt
                        );
                    }
                }
            });
        }
    });

    let mut results = leaderboard.into_inner().unwrap();
    eprintln!(
        "Phase 1 done in {:.2}s. Collected {} distinct seeds.",
        t0.elapsed().as_secs_f32(),
        results.len()
    );

    // === PHASE 2: 3D PARALLAX SPACESHIP OPTIMIZATION ===
    if cfg.fly3d_seeds > 0 && !results.is_empty() {
        let t_fly = Instant::now();
        let n_seeds = results.len().min(cfg.fly3d_seeds);
        let seeds = &results[..n_seeds];
        eprintln!(
            "Phase 2: Flying top {} seeds in continuous 3D parallax space (radius ±{:.0} pc) across {} threads...",
            n_seeds, cfg.fly3d_radius_pc, num_threads
        );

        let next_seed = AtomicUsize::new(0);
        let fly_board: Mutex<Vec<SearchHit>> = Mutex::new(Vec::with_capacity(cfg.top_k + 1));

        std::thread::scope(|s| {
            for _ in 0..num_threads {
                s.spawn(|| loop {
                    let si = next_seed.fetch_add(1, Ordering::Relaxed);
                    if si >= n_seeds {
                        break;
                    }
                    let seed = &seeds[si];
                    let (opt_pos, opt_detail) = fly_spaceship_3d(
                        catalog,
                        &bank.layout,
                        seed.vantage_pos,
                        seed.detail.center_dir,
                        seed.detail.roll,
                        seed.detail.letter_height_rad,
                        cfg.fly3d_radius_pc,
                        cfg.max_star_mag,
                    );
                    if opt_detail.total <= 0.0 {
                        continue;
                    }
                    let moved_pc = opt_pos.sub(seed.vantage_pos).len();
                    let hit = SearchHit {
                        vantage_idx: seed.vantage_idx,
                        vantage_name: format!("NEAR {} (+{:.1}pc)", seed.vantage_name, moved_pc),
                        vantage_pos: opt_pos,
                        dist_from_sol: opt_pos.len(),
                        coarse_score: seed.coarse_score,
                        detail: opt_detail,
                    };

                    let mut fb = fly_board.lock().unwrap();
                    let prev_best = fb.first().map(|h| h.detail.total).unwrap_or(0.0);
                    if insert_leaderboard(&mut fb, hit, cfg.top_k, min_sep_sq) {
                        if fb[0].detail.total > prev_best + 1e-4 {
                            let h = &fb[0];
                            eprintln!(
                                "  [FLY3D #1] {:<28} ({:5.1} pc) | score={:.3} ({}/{}v minL={:.2} prec={:.0}% gap={:+.1} mag={:.1}..{:.1} dMag={:.1}) fov={:.1}°",
                                h.vantage_name,
                                h.dist_from_sol,
                                h.detail.total,
                                h.detail.matched_vertices,
                                h.detail.total_vertices,
                                h.detail.min_letter,
                                h.detail.precision * 100.0,
                                h.detail.bg_gap,
                                h.detail.best_mag,
                                h.detail.worst_mag,
                                h.detail.mag_delta,
                                (h.detail.letter_height_rad * bank.layout.width).to_degrees()
                            );
                        }
                    }
                });
            }
        });

        results = fly_board.into_inner().unwrap();
        eprintln!(
            "Phase 2 (3D parallax flight) done in {:.2}s. Final top {} ready!",
            t_fly.elapsed().as_secs_f32(),
            results.len()
        );
    } else if results.len() > cfg.top_k {
        results.truncate(cfg.top_k);
    }

    results
}

fn gcd(mut a: usize, mut b: usize) -> usize {
    while b != 0 {
        let t = a % b;
        a = b;
        b = t;
    }
    a
}
