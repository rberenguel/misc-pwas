use std::f32::consts::PI;

use crate::catalog::{Basis, Catalog, SkyStar, Vec3};
use crate::fft::{C32, FftPlan};
use crate::font::{GlyphVariant, LetterLayout, WordLayout};

/// Grid resolution for coarse matched-filter FFT on each overlapping cubemap face.
pub const GRID_N: usize = 64;
/// Tangent-plane half-extent of each cubemap face (~54.5 deg half-FOV, ~109 deg full face).
/// Gives ~19 deg overlap past every cube edge (u,v = ±1.0), so any 38 deg constellation fits cleanly!
pub const FACE_HALF_EXTENT: f32 = 1.40;

#[derive(Clone)]
pub struct CoarseTemplate {
    pub roll: f32,
    pub letter_height_rad: f32,
    pub scale_idx: usize,
    pub fft: Vec<C32>,
}

#[derive(Clone)]
pub struct ScaleEnergyMask {
    pub letter_height_rad: f32,
    pub fft: Vec<C32>,
}

pub struct TemplateBank {
    pub layout: WordLayout,
    pub plan: FftPlan,
    pub templates: Vec<CoarseTemplate>,
    pub energy_masks: Vec<ScaleEnergyMask>,
}

impl TemplateBank {
    pub fn new(word: &str, scales_deg: &[f32], num_rotations: usize) -> Self {
        let layout = WordLayout::new(word);
        let plan = FftPlan::new(GRID_N);
        let pixel_tan = (2.0 * FACE_HALF_EXTENT) / (GRID_N as f32);

        let mut templates = Vec::with_capacity(scales_deg.len() * num_rotations);
        let mut energy_masks = Vec::with_capacity(scales_deg.len());
        let mut scratch = vec![C32::default(); GRID_N];
        let half_n = (GRID_N / 2) as isize;

        for (scale_idx, &width_deg) in scales_deg.iter().enumerate() {
            let word_width_rad = width_deg.to_radians();
            let letter_height_rad = word_width_rad / layout.width.max(0.5);

            let radius_tan = (0.5 * word_width_rad.hypot(letter_height_rad)) * 1.15;
            let inv_2r2 = 1.0 / (2.0 * (radius_tan * 0.65).powi(2));
            let mut env_fft = vec![C32::default(); GRID_N * GRID_N];
            let mut env_sum = 0.0_f32;
            for iy in -half_n..half_n {
                for ix in -half_n..half_n {
                    let tx = (ix as f32) * pixel_tan;
                    let ty = (iy as f32) * pixel_tan;
                    let r2 = tx * tx + ty * ty;
                    let v = (-r2 * inv_2r2).exp();
                    let gx = (ix.rem_euclid(GRID_N as isize)) as usize;
                    let gy = (iy.rem_euclid(GRID_N as isize)) as usize;
                    env_fft[gy * GRID_N + gx] = C32::new(v, 0.0);
                    env_sum += v;
                }
            }
            for c in &mut env_fft {
                c.re /= env_sum.max(1e-6);
            }
            plan.fft_2d(&mut env_fft, &mut scratch, false);
            energy_masks.push(ScaleEnergyMask {
                letter_height_rad,
                fft: env_fft,
            });

            for r_idx in 0..num_rotations {
                let roll = (r_idx as f32) * (2.0 * PI / num_rotations as f32);
                let (sin_r, cos_r) = roll.sin_cos();

                let mut spatial = vec![0.0_f32; GRID_N * GRID_N];
                let margin_x = layout.width * 0.5 + 0.42;
                let margin_y = 0.5 + 0.42;

                // Slightly wider coarse template so small per-letter handwriting shifts still correlate!
                let sigma_pos = (0.14_f32).max((pixel_tan / letter_height_rad) * 0.85);
                let inv_2sig2 = 1.0 / (2.0 * sigma_pos * sigma_pos);
                let neg_start = sigma_pos * 1.35;
                let neg_width = sigma_pos * 1.45;

                let mut pos_sum = 0.0_f32;
                let mut neg_sum = 0.0_f32;
                let mut pos_vals = vec![0.0_f32; GRID_N * GRID_N];
                let mut neg_vals = vec![0.0_f32; GRID_N * GRID_N];

                for iy in -half_n..half_n {
                    for ix in -half_n..half_n {
                        let tx = (ix as f32) * pixel_tan;
                        let ty = (iy as f32) * pixel_tan;
                        let lx = (tx * cos_r + ty * sin_r) / letter_height_rad;
                        let ly = (-tx * sin_r + ty * cos_r) / letter_height_rad;

                        if lx.abs() > margin_x || ly.abs() > margin_y {
                            continue;
                        }
                        let d = layout.min_dist_to_any_stroke(lx, ly);
                        let p = (-d * d * inv_2sig2).exp();
                        let n_val = if d > neg_start {
                            let u = ((d - neg_start) / neg_width).min(1.0);
                            let bx = ((margin_x - lx.abs()) / 0.25).clamp(0.0, 1.0);
                            let by = ((margin_y - ly.abs()) / 0.25).clamp(0.0, 1.0);
                            u * bx * by
                        } else {
                            0.0
                        };

                        let gx = (ix.rem_euclid(GRID_N as isize)) as usize;
                        let gy = (iy.rem_euclid(GRID_N as isize)) as usize;
                        let idx = gy * GRID_N + gx;
                        pos_vals[idx] = p;
                        neg_vals[idx] = n_val;
                        pos_sum += p;
                        neg_sum += n_val;
                    }
                }

                let neg_scale = if neg_sum > 1e-6 {
                    (pos_sum / neg_sum) * 1.06
                } else {
                    0.0
                };

                let mut norm_sq = 0.0_f32;
                for i in 0..spatial.len() {
                    let v = pos_vals[i] - neg_scale * neg_vals[i];
                    spatial[i] = v;
                    norm_sq += v * v;
                }
                let norm = norm_sq.sqrt().max(1e-6);

                let mut fft: Vec<C32> = spatial
                    .into_iter()
                    .map(|v| C32::new(v / norm, 0.0))
                    .collect();
                plan.fft_2d(&mut fft, &mut scratch, false);

                templates.push(CoarseTemplate {
                    roll,
                    letter_height_rad,
                    scale_idx,
                    fft,
                });
            }
        }

        Self {
            layout,
            plan,
            templates,
            energy_masks,
        }
    }
}

/// Small per-letter "handwriting flex" transform (around the letter's own center).
#[derive(Clone, Copy, Debug)]
pub struct LetterFlex {
    pub dx: f32,
    pub dy: f32,
    pub scale: f32,
    pub angle: f32,
}

impl Default for LetterFlex {
    fn default() -> Self {
        Self {
            dx: 0.0,
            dy: 0.0,
            scale: 1.0,
            angle: 0.0,
        }
    }
}

impl LetterFlex {
    /// Map a point `(px, py)` in letter-template space to its flexed word-space position.
    #[inline]
    pub fn apply(&self, px: f32, py: f32, cx: f32, cy: f32) -> (f32, f32) {
        let rx = (px - cx) * self.scale;
        let ry = (py - cy) * self.scale;
        let (s, c) = self.angle.sin_cos();
        (cx + self.dx + rx * c - ry * s, cy + self.dy + rx * s + ry * c)
    }

    /// Map a star `(lx, ly)` in word space back into this letter's unflexed local space.
    #[inline]
    pub fn invert(&self, lx: f32, ly: f32, cx: f32, cy: f32) -> (f32, f32) {
        let tx = lx - (cx + self.dx);
        let ty = ly - (cy + self.dy);
        let (s, c) = self.angle.sin_cos();
        let inv_s = 1.0 / self.scale;
        (cx + (tx * c + ty * s) * inv_s, cy + (-tx * s + ty * c) * inv_s)
    }
}

#[derive(Clone, Debug)]
pub struct LetterMatch {
    pub ch: char,
    pub score: f32,
    pub coverage: f32,
    pub distinct_stars: usize,
    pub needed_stars: usize,
    pub worst_mag: f32,
    pub best_mag: f32,
    pub flex: LetterFlex,
    /// Clean vertex-snapped polylines using ONLY prominent stars (<= mag_cut).
    pub lines: Vec<Vec<usize>>,
}

#[derive(Clone, Debug)]
pub struct DetailedScore {
    pub total: f32,
    pub min_letter: f32,
    pub mean_letter: f32,
    /// Fraction of visible starlight (<= worst_used_mag + 0.4) in the patch that lies ON the flexed word strokes!
    pub precision: f32,
    /// Magnitude spread (worst_used_mag - brightest_core_mag): smaller = uniform & human-readable!
    pub mag_delta: f32,
    pub best_mag: f32,
    pub worst_mag: f32,
    /// Brightness gap: (brightest off-stroke core clutter star) - (worst constellation star).
    /// Positive means EVERY star of the word is brighter than EVERY clutter star in the word box!
    pub bg_gap: f32,
    pub mag_cut: f32,
    pub all_complete: bool,
    pub matched_vertices: usize,
    pub total_vertices: usize,
    pub center_dir: Vec3,
    pub roll: f32,
    pub letter_height_rad: f32,
    pub letter_matches: Vec<LetterMatch>,
    pub used_sky_indices: Vec<usize>,
}

#[inline]
fn eye_flux(app_mag: f32, ref_mag: f32) -> f32 {
    10.0_f32.powf(-0.30 * (app_mag - ref_mag)).clamp(0.015, 4.5)
}

/// Evaluate a single glyph variant at a given `LetterFlex`.
#[allow(clippy::too_many_arguments)]
fn eval_glyph_variant(
    letter: &LetterLayout,
    variant: &GlyphVariant,
    flex: LetterFlex,
    active: &[(f32, f32, f32, usize)],
    local: &[(f32, f32, f32, usize)],
    used_in_word: &[bool],
    _m_cut: f32,
    ref_mag: f32,
    sigma: f32,
) -> (f32, f32, usize, f32, f32, Vec<Option<usize>>) {
    let cx = 0.5 * (letter.x_min + letter.x_max);
    let cy = 0.5 * (letter.y_min + letter.y_max);
    let n_kp = variant.keypoints.len();
    let max_kp_dist = (sigma * 2.8).max(0.24);
    let max_kp_dist2 = max_kp_dist * max_kp_dist;
    let inv_2sig2 = 1.0 / (2.0 * sigma * sigma);
    let on_stroke_thresh = (sigma * 1.45).clamp(0.11, 0.17);
    let clutter_thresh = on_stroke_thresh + 0.03;

    let mut pairs: Vec<(f32, usize, usize)> = Vec::with_capacity(n_kp * 4);
    for (ki, kp) in variant.keypoints.iter().enumerate() {
        let (kx, ky) = flex.apply(kp.x, kp.y, cx, cy);
        for (si, &(lx, ly, mag, _)) in active.iter().enumerate() {
            if used_in_word[si] {
                continue;
            }
            let d2 = (lx - kx).powi(2) + (ly - ky).powi(2);
            if d2 <= max_kp_dist2 {
                let spatial = (-d2 * inv_2sig2).exp();
                let rel_bright = (1.0 - ((mag - ref_mag).max(0.0) / 2.8)).clamp(0.20, 1.0);
                let q = spatial * (0.45 + 0.55 * rel_bright);
                pairs.push((q, ki, si));
            }
        }
    }
    pairs.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap());

    let mut kp_hit = vec![0.0_f32; n_kp];
    let mut kp_star: Vec<Option<usize>> = vec![None; n_kp];
    let mut star_taken = vec![false; active.len()];

    for &(q, ki, si) in &pairs {
        if kp_star[ki].is_none() && !star_taken[si] {
            kp_star[ki] = Some(si);
            kp_hit[ki] = q;
            star_taken[si] = true;
        }
    }

    let mut power_inv_sum = 0.0_f32;
    let mut l_worst_mag = -10.0_f32;
    let mut l_best_mag = 99.0_f32;
    let mut matched_count = 0usize;

    for ki in 0..n_kp {
        let hit = kp_hit[ki];
        let floored = (hit + 0.035).min(1.035);
        power_inv_sum += floored.powf(-1.8);
        if let Some(si) = kp_star[ki] {
            if hit > 0.18 {
                matched_count += 1;
                let mag = active[si].2;
                l_worst_mag = l_worst_mag.max(mag);
                l_best_mag = l_best_mag.min(mag);
            }
        }
    }

    let coverage = ((power_inv_sum / (n_kp as f32)).powf(-1.0 / 1.8) - 0.035).clamp(0.0, 1.0);
    // Strong completeness factor: 2/5 stars gets crushed (~0.06), 4/5 gets 0.51, 5/5 gets 1.0!
    let completeness = ((matched_count as f32) / (n_kp as f32)).powf(3.0);

    // === PER-LETTER GABRIEL-DISK GESTALT CHECK ===
    // For every consecutive matched stroke edge (A, B) in this letter:
    // If an UNMATCHED competing star (<= worst_mag + 0.75) sits inside the Gabriel disk
    // (circle with diameter AB), human visual grouping breaks (e.g., F turns into H or blob)!
    let ambient_check = if matched_count > 0 {
        (l_worst_mag + 0.80).min(5.75)
    } else {
        4.5
    };
    let mut gabriel_edges = 0usize;
    let mut gabriel_clean = 0.0_f32;
    for stroke in &variant.strokes {
        for pair in stroke.windows(2) {
            let find_kp = |vx: f32, vy: f32| -> Option<usize> {
                variant
                    .keypoints
                    .iter()
                    .enumerate()
                    .min_by(|(_, a), (_, b)| {
                        let da = (a.x - vx).powi(2) + (a.y - vy).powi(2);
                        let db = (b.x - vx).powi(2) + (b.y - vy).powi(2);
                        da.partial_cmp(&db).unwrap()
                    })
                    .and_then(|(ki, _)| kp_star[ki])
            };
            if let (Some(sa), Some(sb)) = (find_kp(pair[0].0, pair[0].1), find_kp(pair[1].0, pair[1].1)) {
                if sa == sb {
                    continue;
                }
                gabriel_edges += 1;
                let (ax, ay, _, sky_a) = active[sa];
                let (bx, by, _, sky_b) = active[sb];
                let mx = 0.5 * (ax + bx);
                let my = 0.5 * (ay + by);
                let r2 = 0.24 * ((bx - ax).powi(2) + (by - ay).powi(2)); // (0.49 * |AB|)^2
                let mut intrusions = 0.0_f32;
                for &(lx, ly, mag, sky_i) in local {
                    if mag > ambient_check {
                        break;
                    }
                    if sky_i == sky_a || sky_i == sky_b {
                        continue;
                    }
                    let d2 = (lx - mx).powi(2) + (ly - my).powi(2);
                    if d2 < r2 {
                        // A star inside the Gabriel disk that is NOT cleanly collinear on the stroke spoils grouping!
                        let vx = bx - ax;
                        let vy = by - ay;
                        let len = vx.hypot(vy).max(1e-4);
                        let perp = ((lx - ax) * vy - (ly - ay) * vx).abs() / len;
                        if perp > 0.075 {
                            intrusions += eye_flux(mag, ref_mag);
                        }
                    }
                }
                gabriel_clean += 1.0 / (1.0 + 2.2 * intrusions);
            }
        }
    }
    let gabriel_factor = if gabriel_edges > 0 {
        gabriel_clean / (gabriel_edges as f32)
    } else {
        0.2
    };

    // Per-letter exclusivity against ALL ambient stars brighter than `ambient_check`
    let mut l_on_flux = 0.0_f32;
    let mut l_off_flux = 0.0_f32;
    let mut l_off_count = 0usize;

    for &(lx, ly, mag, _) in local {
        if mag > ambient_check {
            break;
        }
        let (ux, uy) = flex.invert(lx, ly, cx, cy);
        if ux >= letter.x_min - 0.18
            && ux <= letter.x_max + 0.18
            && uy >= letter.y_min - 0.18
            && uy <= letter.y_max + 0.18
        {
            let mut d2_min = f32::MAX;
            for seg in &variant.segments {
                let d2 = seg.dist_sq(ux, uy);
                if d2 < d2_min {
                    d2_min = d2;
                }
            }
            let d = d2_min.sqrt();
            let fl = eye_flux(mag, ref_mag);
            if d <= on_stroke_thresh {
                l_on_flux += fl;
            } else if d >= clutter_thresh {
                l_off_flux += fl;
                l_off_count += 1;
            }
        }
    }

    let l_prec = l_on_flux / (l_on_flux + 2.4 * l_off_flux + 0.04);
    // Clean-contour mercy rule: if a letter (e.g. I, T, D, P) misses 1 secondary contour star
    // in a spotless void (no clutter polluting its contour), soften its completeness penalty!
    let completeness = if matched_count + 1 == n_kp
        && n_kp >= 3
        && l_off_count <= 1
        && l_prec >= 0.72
        && gabriel_factor >= 0.85
    {
        ((matched_count as f32) / (n_kp as f32)).powf(1.35)
    } else {
        completeness
    };
    let l_crowd_pen = if l_off_count > 3 {
        (3.0 / (l_off_count as f32)).powf(0.95)
    } else {
        1.0
    };

    // Per-letter magnitude spread: Delphinus is 0.8 mag, Cassiopeia is 1.2 mag!
    let l_delta = if matched_count >= 2 {
        (l_worst_mag - l_best_mag).max(0.0)
    } else {
        3.0
    };
    let l_uniform = (1.0 - ((l_delta - 1.1).max(0.0) / 1.4)).clamp(0.10, 1.0);

    let flex_pen = 1.0
        - 0.25 * (flex.dx.abs() + flex.dy.abs())
        - 0.20 * (flex.scale - 1.0).abs()
        - 0.15 * flex.angle.abs();

    let letter_score = coverage
        * completeness
        * l_prec.powf(0.95)
        * l_crowd_pen
        * (0.25 + 0.75 * gabriel_factor)
        * (0.30 + 0.70 * l_uniform)
        * flex_pen.clamp(0.75, 1.0);

    (
        letter_score,
        coverage,
        matched_count,
        if matched_count > 0 { l_best_mag } else { 9.9 },
        if matched_count > 0 { l_worst_mag } else { 9.9 },
        kp_star,
    )
}

/// Evaluate all visual allograph variants of `letter` and return the highest-scoring one
/// along with its `variant_idx`.
#[allow(clippy::too_many_arguments)]
fn eval_single_letter(
    letter: &LetterLayout,
    flex: LetterFlex,
    active: &[(f32, f32, f32, usize)],
    local: &[(f32, f32, f32, usize)],
    used_in_word: &[bool],
    m_cut: f32,
    ref_mag: f32,
    sigma: f32,
) -> (f32, f32, usize, f32, f32, Vec<Option<usize>>, usize) {
    let mut best = eval_glyph_variant(
        letter,
        &letter.variants[0],
        flex,
        active,
        local,
        used_in_word,
        m_cut,
        ref_mag,
        sigma,
    );
    let mut best_vi = 0usize;
    for (vi, var) in letter.variants.iter().enumerate().skip(1) {
        let cand = eval_glyph_variant(
            letter,
            var,
            flex,
            active,
            local,
            used_in_word,
            m_cut,
            ref_mag,
            sigma,
        );
        if cand.0 > best.0 {
            best = cand;
            best_vi = vi;
        }
    }
    (best.0, best.1, best.2, best.3, best.4, best.5, best_vi)
}

/// Strict Cassiopeia-Criterion scorer with optional per-letter handwriting flex.
pub fn score_exact(
    layout: &WordLayout,
    stars: &[SkyStar],
    center_dir: Vec3,
    roll: f32,
    letter_height_rad: f32,
    sigma: f32,
    max_star_mag: f32,
    flexes: Option<&[LetterFlex]>,
    compute_lines: bool,
) -> DetailedScore {
    let basis = Basis::from_forward_roll(center_dir, roll);
    let inv_h = 1.0 / letter_height_rad;
    let half_w = layout.width * 0.5;
    // Bortle-1 Dark-Sky / Delphinus visibility window:
    // Allows up to mag 5.10 (true dark-adapted naked eye, like Delphinus 3.6..4.4 & Little Dipper 4.2..5.0)
    // ONLY when tightly matched to the brightest stars in the ENTIRE frame (max_allowed_cut = ref_mag + 1.85)!
    // That guarantees NO mag 2.0 photobomber can ever appear alongside a mag 4.3 constellation!
    let pad = 0.65_f32;
    let max_x = half_w + pad;
    let max_y = 0.5 + pad * 1.4;

    let mut local: Vec<(f32, f32, f32, usize)> = Vec::with_capacity(96);
    for (idx, st) in stars.iter().enumerate() {
        if let Some((u, v)) = basis.project(st.dir) {
            let lx = u * inv_h;
            let ly = v * inv_h;
            if lx.abs() <= max_x && ly.abs() <= max_y {
                local.push((lx, ly, st.app_mag, idx));
            }
        }
    }

    let total_kp: usize = layout.letters.iter().map(|l| l.keypoints.len()).sum();
    if local.len() < total_kp {
        return empty_score(center_dir, roll, letter_height_rad);
    }

    local.sort_by(|a, b| a.2.partial_cmp(&b.2).unwrap());

    // Reference bright stars inside the core word bounding box
    let mut core_mags: Vec<f32> = Vec::with_capacity(48);
    for &(lx, ly, mag, _) in &local {
        if lx.abs() <= half_w + 0.18 && ly.abs() <= 0.65 {
            core_mags.push(mag);
        }
    }
    if core_mags.len() < total_kp.saturating_sub(3).max(3) {
        return empty_score(center_dir, roll, letter_height_rad);
    }
    let brightest_core_mag = core_mags[0];
    let ref_mag = if core_mags.len() >= 3 {
        core_mags[1]
    } else {
        core_mags[0]
    };

    // Strict brightness cap controlled by `max_star_mag` (e.g., 3.2 for Big-Dipper brightness!)
    let max_allowed_cut = (ref_mag + 2.05).min(max_star_mag);
    let candidate_core_ks = [
        total_kp,
        (total_kp * 5) / 4 + 2,
        (total_kp * 7) / 4 + 2,
    ];

    let default_flexes = vec![LetterFlex::default(); layout.letters.len()];
    let active_flexes = flexes.unwrap_or(&default_flexes);

    let mut best_result = empty_score(center_dir, roll, letter_height_rad);
    let mut prev_active = 0usize;

    for &ck in &candidate_core_ks {
        let idx_c = ck.min(core_mags.len()).saturating_sub(1);
        let m_cut = core_mags[idx_c].min(max_allowed_cut);
        let active_len = local.partition_point(|s| s.2 <= m_cut);
        if active_len < total_kp.saturating_sub(1).max(3) || active_len == prev_active {
            continue;
        }
        prev_active = active_len;

        let res = eval_at_cutoff(
            layout,
            &local,
            active_len,
            m_cut,
            brightest_core_mag,
            ref_mag,
            center_dir,
            roll,
            letter_height_rad,
            sigma,
            active_flexes,
            false,
        );
        if res.total > best_result.total {
            best_result = res;
        }
    }

    if compute_lines && best_result.total > 0.0 {
        let active_len = local.partition_point(|s| s.2 <= best_result.mag_cut);
        return eval_at_cutoff(
            layout,
            &local,
            active_len,
            best_result.mag_cut,
            brightest_core_mag,
            ref_mag,
            center_dir,
            roll,
            letter_height_rad,
            sigma,
            active_flexes,
            true,
        );
    }

    best_result
}

#[allow(clippy::too_many_arguments)]
fn eval_at_cutoff(
    layout: &WordLayout,
    local: &[(f32, f32, f32, usize)],
    active_len: usize,
    m_cut: f32,
    _brightest_core_mag: f32,
    ref_mag: f32,
    center_dir: Vec3,
    roll: f32,
    letter_height_rad: f32,
    sigma: f32,
    flexes: &[LetterFlex],
    compute_lines: bool,
) -> DetailedScore {
    let active = &local[..active_len];
    let half_w = layout.width * 0.5;
    let on_stroke_thresh = (sigma * 1.45).clamp(0.11, 0.17);
    let clutter_thresh = on_stroke_thresh + 0.03;

    let mut used_in_word = vec![false; active_len];
    let mut used_global: Vec<usize> = Vec::with_capacity(32);
    let mut letter_matches = Vec::with_capacity(layout.letters.len());

    let mut min_letter = 1.0_f32;
    let mut prod_letter = 1.0_f32;
    let mut sum_letter = 0.0_f32;

    let mut word_worst_mag = -10.0_f32;
    let mut word_best_mag = 99.0_f32;
    let mut word_mag_sum = 0.0_f32;
    let mut word_star_count = 0usize;
    let mut matched_vertices = 0usize;
    let mut total_vertices = 0usize;
    let mut all_complete = true;

    let mut chosen_variants: Vec<usize> = Vec::with_capacity(layout.letters.len());

    for (li, letter) in layout.letters.iter().enumerate() {
        let flex = flexes[li];
        let (l_score, cov, matched_count, l_best, l_worst, kp_star, vi) = eval_single_letter(
            letter,
            flex,
            active,
            local,
            &used_in_word,
            m_cut,
            ref_mag,
            sigma,
        );
        chosen_variants.push(vi);
        let variant = &letter.variants[vi];

        let n_kp = variant.keypoints.len();
        total_vertices += n_kp;
        matched_vertices += matched_count;
        if matched_count < n_kp {
            all_complete = false;
        }

        for opt in &kp_star {
            if let Some(si) = *opt {
                used_in_word[si] = true;
                let mag = active[si].2;
                word_worst_mag = word_worst_mag.max(mag);
                word_best_mag = word_best_mag.min(mag);
                word_mag_sum += mag;
                word_star_count += 1;
                let sky_idx = active[si].3;
                if !used_global.contains(&sky_idx) {
                    used_global.push(sky_idx);
                }
            }
        }

        min_letter = min_letter.min(l_score);
        prod_letter *= l_score.max(1e-5);
        sum_letter += l_score;

        let lines = if compute_lines {
            snap_letter_lines_strict(variant, active, &kp_star)
        } else {
            Vec::new()
        };

        letter_matches.push(LetterMatch {
            ch: letter.ch,
            score: l_score,
            coverage: cov,
            distinct_stars: matched_count,
            needed_stars: variant.keypoints.len(),
            worst_mag: l_worst,
            best_mag: l_best,
            flex,
            lines,
        });
    }

    if word_star_count < 3 {
        return empty_score(center_dir, roll, letter_height_rad);
    }

    // === WORD-WIDE DELPHINUS/CASSIOPEIA EXCLUSIVITY ===
    // Check ALL competing stars down to `word_worst_mag + 0.85` (capped at 5.75 Bortle-1 limit)!
    let vis_limit = (word_worst_mag + 0.85).min(5.75);
    let mut e_on = 0.0_f32;
    let mut e_off = 0.0_f32;
    let mut off_star_count = 0usize;
    let mut brightest_off_mag = 99.0_f32;

    for &(lx, ly, mag, _) in local {
        if mag > vis_limit {
            break;
        }
        // Min distance to ANY flexed letter stroke
        let mut d_min = f32::MAX;
        for (li, letter) in layout.letters.iter().enumerate() {
            let cx = 0.5 * (letter.x_min + letter.x_max);
            let cy = 0.5 * (letter.y_min + letter.y_max);
            let (ux, uy) = flexes[li].invert(lx, ly, cx, cy);
            for seg in &letter.variants[chosen_variants[li]].segments {
                let d2 = seg.dist_sq(ux, uy);
                if d2 < d_min {
                    d_min = d2;
                }
            }
        }
        let d = d_min.sqrt();
        let fl = eye_flux(mag, ref_mag);
        if d <= on_stroke_thresh {
            e_on += fl;
        } else if d >= clutter_thresh {
            let in_core = lx.abs() <= half_w + 0.18 && ly.abs() <= 0.66;
            let mult = if in_core { 2.4 } else { 1.15 };
            e_off += fl * mult;
            if in_core {
                off_star_count += 1;
                brightest_off_mag = brightest_off_mag.min(mag);
            }
        }
    }

    let precision = e_on / (e_on + e_off + 0.04);

    // Frame-wide photobomb & uniformity check:
    // Use word_best_mag for internal uniformity, plus penalize any unmatched bright intruder in the frame!
    let mag_delta = (word_worst_mag - word_best_mag).max(0.0);
    let uniformity = if mag_delta <= 1.35 {
        1.0
    } else {
        (1.0 - ((mag_delta - 1.35) / 1.15)).clamp(0.05, 1.0).powf(1.5)
    };

    // Steep Big-Dipper / Orion brightness reward:
    // avg_mag <= 2.2 gets 1.0, avg_mag 3.0 gets ~0.65, avg_mag 4.0 gets ~0.25!
    // Strongly incentivizes the 3D spaceship to fly CLOSER to brighten stars into true beacons!
    let avg_mag = word_mag_sum / (word_star_count as f32);
    let brightness_bonus = ((4.6 - avg_mag) / 2.4).clamp(0.08, 1.0).powf(1.35);

    // Harsh anti-blob & anti-photobomber penalty (checks core + immediate frame!)
    let max_clean_off = layout.letters.len() * 2 + 2;
    let blob_pen = if off_star_count > max_clean_off {
        ((max_clean_off as f32) / (off_star_count as f32)).powf(1.55)
    } else {
        1.0
    };
    let photobomb_gap = (word_best_mag - brightest_off_mag).max(0.0);
    let photobomb_pen = if photobomb_gap > 0.3 {
        (1.0 - ((photobomb_gap - 0.3) / 1.8)).clamp(0.25, 1.0)
    } else {
        1.0
    };
    let occluder_pen = blob_pen * photobomb_pen;

    let n_letters = layout.letters.len() as f32;
    let mean_letter = sum_letter / n_letters;
    let geo_mean = prod_letter.powf(1.0 / n_letters);
    let letter_blend = 0.55 * min_letter + 0.45 * geo_mean;

    // Strict vertex completeness bonus/gate:
    // Explicit brightness-gap bonus: reward positive gap between our dimmest constellation star
    // and the brightest off-stroke clutter star inside the core word box!
    let bg_gap = if brightest_off_mag < 90.0 {
        brightest_off_mag - word_worst_mag
    } else {
        1.5
    };
    // Any 100%-complete constellation gets full credit; if missing 1 secondary vertex in a
    // spotless dark sky (bg_gap >= +0.35 and almost zero clutter), apply a gentler penalty!
    let missing = total_vertices.saturating_sub(matched_vertices);
    let complete_mult = match missing {
        0 => 1.0,
        1 => {
            if bg_gap >= 0.35 && off_star_count <= layout.letters.len() + 1 {
                0.68
            } else {
                0.35
            }
        }
        2 => 0.12,
        _ => 0.03,
    };
    // Maps bg_gap: -1.0 -> 0.55, 0.0 -> 1.0, +0.8 -> 1.45 (Cassiopeia-style pop!)
    let gap_bonus = (1.0 + 0.55 * bg_gap.clamp(-0.9, 1.2)).clamp(0.45, 1.65);

    let total = letter_blend
        * precision.powf(1.85)
        * uniformity
        * brightness_bonus
        * occluder_pen
        * complete_mult
        * gap_bonus;

    DetailedScore {
        total,
        min_letter,
        mean_letter,
        precision,
        mag_delta,
        best_mag: word_best_mag,
        worst_mag: word_worst_mag,
        bg_gap,
        mag_cut: m_cut,
        all_complete,
        matched_vertices,
        total_vertices,
        center_dir,
        roll,
        letter_height_rad,
        letter_matches,
        used_sky_indices: used_global,
    }
}

fn empty_score(center_dir: Vec3, roll: f32, letter_height_rad: f32) -> DetailedScore {
    DetailedScore {
        total: 0.0,
        min_letter: 0.0,
        mean_letter: 0.0,
        precision: 0.0,
        mag_delta: 9.9,
        best_mag: 9.9,
        worst_mag: 9.9,
        bg_gap: -9.9,
        mag_cut: 0.0,
        all_complete: false,
        matched_vertices: 0,
        total_vertices: 0,
        center_dir,
        roll,
        letter_height_rad,
        letter_matches: Vec::new(),
        used_sky_indices: Vec::new(),
    }
}

/// Build clean constellation polylines for each stroke of a letter:
/// anchors on the matched keypoints AND cleanly threads through any bright on-stroke star
/// sitting between two consecutive keypoints (just like real star-chart constellations!).
fn snap_letter_lines_strict(
    variant: &GlyphVariant,
    active: &[(f32, f32, f32, usize)],
    kp_star: &[Option<usize>],
) -> Vec<Vec<usize>> {
    let mut polylines = Vec::new();
    for stroke in &variant.strokes {
        let mut pts: Vec<usize> = Vec::new();
        // Resolve each stroke vertex to its matched active star index
        let mut v_stars: Vec<Option<usize>> = Vec::with_capacity(stroke.len());
        for &(vx, vy) in stroke {
            let si = variant
                .keypoints
                .iter()
                .enumerate()
                .min_by(|(_, a), (_, b)| {
                    let da = (a.x - vx).powi(2) + (a.y - vy).powi(2);
                    let db = (b.x - vx).powi(2) + (b.y - vy).powi(2);
                    da.partial_cmp(&db).unwrap()
                })
                .and_then(|(ki, _)| kp_star[ki]);
            v_stars.push(si);
        }

        for pair in v_stars.windows(2) {
            let (Some(sa), Some(sb)) = (pair[0], pair[1]) else {
                if let Some(sa) = pair[0] {
                    let sky_a = active[sa].3;
                    if pts.last().copied() != Some(sky_a) {
                        pts.push(sky_a);
                    }
                }
                if let Some(sb) = pair[1] {
                    let sky_b = active[sb].3;
                    if pts.last().copied() != Some(sky_b) {
                        pts.push(sky_b);
                    }
                }
                continue;
            };
            if sa == sb {
                continue;
            }
            let (ax, ay, _, sky_a) = active[sa];
            let (bx, by, _, sky_b) = active[sb];
            if pts.last().copied() != Some(sky_a) {
                pts.push(sky_a);
            }

            // Thread through any prominent star sitting tightly collinear between A and B!
            let vx = bx - ax;
            let vy = by - ay;
            let len_sq = vx * vx + vy * vy;
            let len = len_sq.sqrt();
            if len > 0.35 {
                let mut mids: Vec<(f32, usize)> = Vec::new();
                for (si, &(lx, ly, _, sky_i)) in active.iter().enumerate() {
                    if si == sa || si == sb {
                        continue;
                    }
                    let t = ((lx - ax) * vx + (ly - ay) * vy) / len_sq;
                    if t > 0.18 && t < 0.82 {
                        let px = ax + t * vx;
                        let py = ay + t * vy;
                        let perp = ((lx - px).powi(2) + (ly - py).powi(2)).sqrt();
                        if perp <= 0.085 {
                            mids.push((t, sky_i));
                        }
                    }
                }
                mids.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap());
                let mut last_t = 0.0_f32;
                for (t, sky_i) in mids {
                    if t - last_t >= 0.16 && pts.last().copied() != Some(sky_i) {
                        pts.push(sky_i);
                        last_t = t;
                    }
                }
            }

            if pts.last().copied() != Some(sky_b) {
                pts.push(sky_b);
            }
        }
        if pts.len() >= 2 {
            polylines.push(pts);
        }
    }
    polylines
}

/// Coarse-to-fine continuous optimization:
/// 1. Global `(dir, roll, scale)` annealed from wide sigma `0.15` down to `0.095`.
/// 2. Natural per-letter "handwriting flex" (`dx, dy ∈ ±0.16`, `scale ∈ [0.82, 1.20]`, `tilt ∈ ±12°`)
///    so real stars don't have to sit on a rigid Arial grid to spell a crisp word!
pub fn refine_candidate(
    layout: &WordLayout,
    stars: &[SkyStar],
    init_dir: Vec3,
    init_roll: f32,
    init_height_rad: f32,
    max_star_mag: f32,
) -> DetailedScore {
    let mut best_dir = init_dir.normalize();
    let mut best_roll = init_roll;
    let mut best_h = init_height_rad;
    let mut flexes = vec![LetterFlex::default(); layout.letters.len()];

    let stages = [
        (0.15_f32, 0.22_f32, 0.18_f32, 0.15_f32),
        (0.11_f32, 0.09_f32, 0.08_f32, 0.08_f32),
        (0.09_f32, 0.04_f32, 0.035_f32, 0.04_f32),
    ];

    for &(sigma, pos_frac, roll_step, scale_frac) in &stages {
        let mut best = score_exact(layout, stars, best_dir, best_roll, best_h, sigma, max_star_mag, None, false);
        let mut improved = true;
        let mut iters = 0;
        while improved && iters < 4 {
            improved = false;
            iters += 1;
            let basis = Basis::from_forward_roll(best_dir, best_roll);
            let du = best_h * pos_frac;

            for &(ox, oy) in &[(du, 0.0), (-du, 0.0), (0.0, du), (0.0, -du)] {
                let d = basis.unproject(ox, oy);
                let s = score_exact(layout, stars, d, best_roll, best_h, sigma, max_star_mag, None, false);
                if s.total > best.total {
                    best = s;
                    best_dir = d;
                    improved = true;
                }
            }
            for &dr in &[roll_step, -roll_step] {
                let r = (best_roll + dr).rem_euclid(2.0 * PI);
                let s = score_exact(layout, stars, best_dir, r, best_h, sigma, max_star_mag, None, false);
                if s.total > best.total {
                    best = s;
                    best_roll = r;
                    improved = true;
                }
            }
            for &sf in &[1.0 + scale_frac, 1.0 - scale_frac] {
                let h = (best_h * sf).clamp(0.055, 0.25);
                let s = score_exact(layout, stars, best_dir, best_roll, h, sigma, max_star_mag, None, false);
                if s.total > best.total {
                    best = s;
                    best_h = h;
                    improved = true;
                }
            }
        }
    }

    // Stage 2b: Per-letter natural handwriting flex
    let mut best = score_exact(
        layout,
        stars,
        best_dir,
        best_roll,
        best_h,
        0.105,
        max_star_mag,
        Some(&flexes),
        false,
    );
    if layout.letters.len() > 1
        && best.total > 0.0
        && best.total_vertices.saturating_sub(best.matched_vertices) <= 7
    {
        for &(sigma_f, d_pos, d_sc, d_ang) in &[(0.11_f32, 0.11_f32, 0.12_f32, 0.14_f32), (0.095, 0.05, 0.06, 0.06)] {
            best = score_exact(layout, stars, best_dir, best_roll, best_h, sigma_f, max_star_mag, Some(&flexes), false);
            for li in 0..layout.letters.len() {
                for &delta in &[d_pos, -d_pos] {
                    let prev = flexes[li].dx;
                    flexes[li].dx = (prev + delta).clamp(-0.18, 0.18);
                    let s = score_exact(layout, stars, best_dir, best_roll, best_h, sigma_f, max_star_mag, Some(&flexes), false);
                    if s.total > best.total {
                        best = s;
                    } else {
                        flexes[li].dx = prev;
                    }
                }
                for &delta in &[d_pos, -d_pos] {
                    let prev = flexes[li].dy;
                    flexes[li].dy = (prev + delta).clamp(-0.18, 0.18);
                    let s = score_exact(layout, stars, best_dir, best_roll, best_h, sigma_f, max_star_mag, Some(&flexes), false);
                    if s.total > best.total {
                        best = s;
                    } else {
                        flexes[li].dy = prev;
                    }
                }
                for &delta in &[d_sc, -d_sc] {
                    let prev = flexes[li].scale;
                    flexes[li].scale = (prev + delta).clamp(0.80, 1.22);
                    let s = score_exact(layout, stars, best_dir, best_roll, best_h, sigma_f, max_star_mag, Some(&flexes), false);
                    if s.total > best.total {
                        best = s;
                    } else {
                        flexes[li].scale = prev;
                    }
                }
                for &delta in &[d_ang, -d_ang] {
                    let prev = flexes[li].angle;
                    flexes[li].angle = (prev + delta).clamp(-0.22, 0.22);
                    let s = score_exact(layout, stars, best_dir, best_roll, best_h, sigma_f, max_star_mag, Some(&flexes), false);
                    if s.total > best.total {
                        best = s;
                    } else {
                        flexes[li].angle = prev;
                    }
                }
            }
        }
    }

    score_exact(
        layout,
        stars,
        best_dir,
        best_roll,
        best_h,
        0.095,
        max_star_mag,
        Some(&flexes),
        true,
    )
}

/// Fast inner camera-only micro-recentering used during 3D parallax spaceship flight.
fn micro_recenter(
    layout: &WordLayout,
    stars: &[SkyStar],
    mut dir: Vec3,
    mut roll: f32,
    mut h: f32,
    sigma: f32,
    max_star_mag: f32,
) -> (Vec3, f32, f32, DetailedScore) {
    let mut best = score_exact(layout, stars, dir, roll, h, sigma, max_star_mag, None, false);
    for &(pos_f, r_step, s_f) in &[(0.14_f32, 0.08_f32, 0.10_f32), (0.05, 0.035, 0.045)] {
        let basis = Basis::from_forward_roll(dir, roll);
        let du = h * pos_f;
        for &(ox, oy) in &[(du, 0.0), (-du, 0.0), (0.0, du), (0.0, -du)] {
            let d = basis.unproject(ox, oy);
            let s = score_exact(layout, stars, d, roll, h, sigma, max_star_mag, None, false);
            if s.total > best.total {
                best = s;
                dir = d;
            }
        }
        for &dr in &[r_step, -r_step] {
            let r = (roll + dr).rem_euclid(2.0 * PI);
            let s = score_exact(layout, stars, dir, r, h, sigma, max_star_mag, None, false);
            if s.total > best.total {
                best = s;
                roll = r;
            }
        }
        for &sf in &[1.0 + s_f, 1.0 - s_f] {
            let nh = (h * sf).clamp(0.055, 0.25);
            let s = score_exact(layout, stars, dir, roll, nh, sigma, max_star_mag, None, false);
            if s.total > best.total {
                best = s;
                h = nh;
            }
        }
    }
    (dir, roll, h, best)
}

pub fn fly_spaceship_3d(
    catalog: &Catalog,
    layout: &WordLayout,
    pos0: Vec3,
    dir0: Vec3,
    roll0: f32,
    h0: f32,
    flight_radius_pc: f32,
    max_star_mag: f32,
) -> (Vec3, DetailedScore) {
    let mut subset: Vec<u32> = Vec::with_capacity(4096);
    catalog.extract_local_cone_3d(pos0, dir0.normalize(), flight_radius_pc, &mut subset);
    let mut stars: Vec<SkyStar> = Vec::with_capacity(1024);

    let mut best_pos = pos0;
    let mut best_dir = dir0.normalize();
    let mut best_roll = roll0;
    let mut best_h = h0;

    catalog.visible_from_subset(best_pos, &subset, &mut stars);
    let mut best_score: DetailedScore;

    let estimate_pivot_depth = |pos: Vec3, sc: &DetailedScore, st: &[SkyStar]| -> f32 {
        let mut dists: Vec<f32> = sc
            .used_sky_indices
            .iter()
            .filter_map(|&si| st.get(si))
            .map(|s| catalog.pos(s.star_idx as usize).sub(pos).len())
            .collect();
        if dists.is_empty() {
            return 90.0;
        }
        dists.sort_by(|a, b| a.partial_cmp(b).unwrap());
        dists[dists.len() / 2].clamp(25.0, 300.0)
    };

    let flight_stages = [
        (flight_radius_pc * 0.40, 0.115_f32, 3usize),
        (flight_radius_pc * 0.18, 0.105_f32, 3usize),
        (flight_radius_pc * 0.08, 0.095_f32, 3usize),
        (1.5_f32, 0.095_f32, 2usize),
    ];

    let max_r2 = flight_radius_pc * flight_radius_pc;

    for &(step_pc, sigma, max_iters) in &flight_stages {
        catalog.visible_from_subset(best_pos, &subset, &mut stars);
        best_score = score_exact(layout, &stars, best_dir, best_roll, best_h, sigma, max_star_mag, None, false);

        for _ in 0..max_iters {
            let mut improved = false;
            let pivot_d = estimate_pivot_depth(best_pos, &best_score, &stars);
            let pivot = best_pos.add(best_dir.scale(pivot_d));
            let basis = Basis::from_forward_roll(best_dir, best_roll);

            let diag = 0.7071_f32;
            let offsets = [
                basis.right.scale(step_pc),
                basis.right.scale(-step_pc),
                basis.up.scale(step_pc),
                basis.up.scale(-step_pc),
                basis.forward.scale(step_pc),
                basis.forward.scale(-step_pc),
                basis.right.scale(step_pc * diag).add(basis.up.scale(step_pc * diag)),
                basis.right.scale(-step_pc * diag).add(basis.up.scale(step_pc * diag)),
                basis.right.scale(step_pc * diag).add(basis.up.scale(-step_pc * diag)),
                basis.right.scale(-step_pc * diag).add(basis.up.scale(-step_pc * diag)),
            ];

            for delta in offsets {
                let cand_pos = best_pos.add(delta);
                if cand_pos.sub(pos0).len_sq() > max_r2 {
                    continue;
                }
                if cand_pos.len() > 1600.0 {
                    continue;
                }
                let to_pivot = pivot.sub(cand_pos);
                let new_d = to_pivot.len();
                if new_d < 12.0 {
                    continue;
                }
                let init_d = to_pivot.scale(1.0 / new_d);
                let init_h = (best_h * (pivot_d / new_d)).clamp(0.055, 0.25);

                catalog.visible_from_subset(cand_pos, &subset, &mut stars);
                if stars.len() < 12 {
                    continue;
                }
                let (cd, cr, ch, sc) = micro_recenter(layout, &stars, init_d, best_roll, init_h, sigma, max_star_mag);
                if sc.total > best_score.total {
                    best_pos = cand_pos;
                    best_dir = cd;
                    best_roll = cr;
                    best_h = ch;
                    best_score = sc;
                    improved = true;
                }
            }
            if !improved {
                break;
            }
        }
    }

    catalog.visible_stars_from_pos(best_pos, &mut stars);
    let final_detail = refine_candidate(layout, &stars, best_dir, best_roll, best_h, max_star_mag);
    (best_pos, final_detail)
}
