use std::env;
use std::fs;
use std::path::PathBuf;

use fcuk::catalog::{Catalog, Vec3, dir_to_radec};
use fcuk::font::WordLayout;
use fcuk::render::{render_hit_png, render_reference_sky};
use fcuk::search::{SearchConfig, SearchHit, search_galaxy};
use fcuk::template::refine_candidate;

fn resolve_catalog_paths(
    data_dir: &PathBuf,
    bin_override: Option<PathBuf>,
    meta_override: Option<PathBuf>,
) -> (PathBuf, Option<PathBuf>) {
    let bin_path = bin_override.unwrap_or_else(|| {
        for cand in [
            data_dir.join("gaia_deep_stars.bin"),
            data_dir.join("gaia_stars.bin"),
            data_dir.join("stars.bin"),
            PathBuf::from("web_stars.bin"),
        ] {
            if cand.exists() {
                return cand;
            }
        }
        PathBuf::from("web_stars.bin")
    });
    let meta_path = meta_override.or_else(|| {
        for cand in [
            data_dir.join("gaia_deep_meta.tsv"),
            data_dir.join("gaia_deep_names.json"),
            data_dir.join("meta.tsv"),
            PathBuf::from("web_names.json"),
        ] {
            if cand.exists() {
                return Some(cand);
            }
        }
        None
    });
    (bin_path, meta_path)
}

fn load_catalog_metadata(catalog: &mut Catalog, meta_path: Option<&PathBuf>) {
    if let Some(p) = meta_path {
        if let Ok(text) = fs::read_to_string(p) {
            if p.extension().and_then(|e| e.to_str()) == Some("json") {
                catalog.load_names_json(&text);
            } else {
                catalog.load_meta_tsv(&text);
            }
        }
    }
}

fn main() {
    let mut args = env::args().skip(1);
    let mut cfg = SearchConfig::default();
    let mut data_dir = PathBuf::from("data");
    let mut bin_override: Option<PathBuf> = None;
    let mut meta_override: Option<PathBuf> = None;
    let mut out_dir = PathBuf::from("out");
    // Search cutoff 5.45 keeps all stars <= 4.55 plus competing ambient stars up to 4.55 + 0.85 = 5.40!
    let mut mag_cutoff = 5.45_f32;
    let mut sol_only = false;
    let mut ref_earth = false;

    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--word" | "-w" => {
                cfg.word = args.next().expect("missing --word value");
            }
            "--sol-only" => {
                sol_only = true;
            }
            "--ref-earth" => {
                ref_earth = true;
            }
            "--scales" => {
                let s = args.next().expect("missing --scales");
                cfg.scales_deg = s.split(',').map(|x| x.trim().parse().unwrap()).collect();
            }
            "--limit" | "-n" => {
                cfg.max_stars = args.next().expect("missing --limit").parse().unwrap();
            }
            "--max-dist" => {
                cfg.max_vantage_dist = args.next().expect("missing --max-dist").parse().unwrap();
            }
            "--mag" => {
                mag_cutoff = args.next().expect("missing --mag").parse().unwrap();
            }
            "--max-mag" => {
                cfg.max_star_mag = args.next().expect("missing --max-mag").parse().unwrap();
                mag_cutoff = (cfg.max_star_mag + 0.95).max(4.4);
            }
            "--top" => {
                cfg.top_k = args.next().expect("missing --top").parse().unwrap();
            }
            "--min-bright" => {
                cfg.min_bright_stars = args.next().expect("missing --min-bright").parse().unwrap();
                cfg.rich_first = true;
            }
            "--fly3d" => {
                cfg.fly3d_seeds = args.next().expect("missing --fly3d").parse().unwrap();
            }
            "--fly-radius" => {
                cfg.fly3d_radius_pc = args.next().expect("missing --fly-radius").parse().unwrap();
            }
            "--render-pos" => {
                // Format: x,y,z,ra_h,dec_deg,roll,h_rad,name
                let spec = args.next().expect("missing --render-pos");
                let parts: Vec<&str> = spec.split(',').collect();
                assert!(parts.len() >= 8, "--render-pos needs x,y,z,ra_h,dec_deg,roll,h_rad,name");
                let px: f32 = parts[0].parse().unwrap();
                let py: f32 = parts[1].parse().unwrap();
                let pz: f32 = parts[2].parse().unwrap();
                let ra_h: f32 = parts[3].parse().unwrap();
                let dec_d: f32 = parts[4].parse().unwrap();
                let roll: f32 = parts[5].parse().unwrap();
                let h_rad: f32 = parts[6].parse().unwrap();
                let name = parts[7..].join(",");

                let (bin_path, meta_path) = resolve_catalog_paths(&data_dir, bin_override, meta_override);
                let bytes = fs::read(&bin_path).expect("read catalog bin");
                let mut catalog = Catalog::from_bytes(&bytes, mag_cutoff).expect("invalid catalog bin");
                load_catalog_metadata(&mut catalog, meta_path.as_ref());
                let pos = Vec3::new(px, py, pz);
                let ra_r = ra_h * (std::f32::consts::PI / 12.0);
                let dec_r = dec_d.to_radians();
                let dir = Vec3::new(dec_r.cos() * ra_r.cos(), dec_r.cos() * ra_r.sin(), dec_r.sin());
                let mut visible = Vec::with_capacity(2048);
                catalog.visible_stars_from_pos(pos, &mut visible);
                let layout = WordLayout::new(&cfg.word);
                let detail = refine_candidate(&layout, &visible, dir, roll, h_rad, cfg.max_star_mag);
                let hit = SearchHit {
                    vantage_idx: usize::MAX,
                    vantage_name: name,
                    vantage_pos: pos,
                    dist_from_sol: pos.len(),
                    coarse_score: 0.0,
                    detail,
                };
                fs::create_dir_all(&out_dir).expect("create out dir");
                let out_p = out_dir.join("snapped.png");
                render_hit_png(&catalog, &layout, &hit, 1, &out_p).unwrap();
                println!(
                    "Snapped {} | score={:.3} ({}/{}v prec={:.0}% gap={:+.1} mag={:.1}..{:.1} dMag={:.1}) -> {}",
                    hit.vantage_name,
                    hit.detail.total,
                    hit.detail.matched_vertices,
                    hit.detail.total_vertices,
                    hit.detail.precision * 100.0,
                    hit.detail.bg_gap,
                    hit.detail.best_mag,
                    hit.detail.worst_mag,
                    hit.detail.mag_delta,
                    out_p.display()
                );
                return;
            }
            "--threads" | "-t" => {
                cfg.threads = args.next().expect("missing --threads").parse().unwrap();
            }
            "--data" => {
                data_dir = PathBuf::from(args.next().expect("missing --data"));
            }
            "--catalog" => {
                bin_override = Some(PathBuf::from(args.next().expect("missing --catalog")));
            }
            "--meta" => {
                meta_override = Some(PathBuf::from(args.next().expect("missing --meta")));
            }
            "--out" => {
                out_dir = PathBuf::from(args.next().expect("missing --out"));
            }
            other if !other.starts_with('-') => {
                cfg.word = other.to_string();
            }
            other => {
                eprintln!("Unknown argument: {other}");
                std::process::exit(1);
            }
        }
    }

    let (bin_path, meta_path) = resolve_catalog_paths(&data_dir, bin_override, meta_override);
    let bytes = fs::read(&bin_path).unwrap_or_else(|e| {
        eprintln!("Failed to read {}: {e}", bin_path.display());
        std::process::exit(1);
    });

    let mut catalog = Catalog::from_bytes(&bytes, mag_cutoff).expect("invalid catalog bin");
    load_catalog_metadata(&mut catalog, meta_path.as_ref());
    if sol_only {
        cfg.only_star_idx = catalog.sol_idx;
        cfg.peaks_per_star = 8;
        cfg.min_separation_pc = 0.0;
    }

    eprintln!(
        "Loaded {} stars (search mag cutoff <= {:.1}).",
        catalog.len(),
        mag_cutoff
    );

    if ref_earth {
        let sol = catalog.sol_idx.expect("Sol not found");
        fs::create_dir_all(&out_dir).expect("create out dir");
        render_reference_sky(&catalog, sol, 5.55, 0.0, 42.0, "EARTH: ORION", &out_dir.join("ref_orion.png")).unwrap();
        render_reference_sky(&catalog, sol, 12.2, 56.0, 42.0, "EARTH: BIG DIPPER", &out_dir.join("ref_dipper.png")).unwrap();
        render_reference_sky(&catalog, sol, 1.0, 60.0, 32.0, "EARTH: CASSIOPEIA", &out_dir.join("ref_cassiopeia.png")).unwrap();
        render_reference_sky(&catalog, sol, 20.65, 14.5, 22.0, "EARTH: DELPHINUS", &out_dir.join("ref_delphinus.png")).unwrap();
        render_reference_sky(&catalog, sol, 15.5, 78.0, 32.0, "EARTH: LITTLE DIPPER", &out_dir.join("ref_little_dipper.png")).unwrap();
        println!("Rendered Earth reference skies to {}/", out_dir.display());
        return;
    }

    let hits = search_galaxy(&catalog, &cfg);
    fs::create_dir_all(&out_dir).expect("create out dir");

    let layout = WordLayout::new(&cfg.word);
    let safe_word: String = layout
        .word
        .chars()
        .map(|c| match c {
            '♥' => "heart".to_string(),
            '🤘' => "horns".to_string(),
            _ if c.is_ascii_alphanumeric() => c.to_string(),
            _ => String::new(),
        })
        .collect();

    println!("\n=== TOP {} MATCHES FOR \"{}\" ===", hits.len(), layout.word);
    let mut tsv_lines = vec![
        "rank\tname\tx\ty\tz\tdist_pc\tra_h\tdec_deg\troll\th_rad\tscore\tmatched_v\ttotal_v\tprec\tbg_gap\tbest_mag\tworst_mag".to_string()
    ];
    for (i, hit) in hits.iter().enumerate() {
        let rank = i + 1;
        let (ra, dec) = dir_to_radec(hit.detail.center_dir);
        let fov = (hit.detail.letter_height_rad * layout.width).to_degrees();
        let letters: String = hit
            .detail
            .letter_matches
            .iter()
            .map(|l| format!("{}:{:.2}({}*)", l.ch, l.score, l.distinct_stars))
            .collect::<Vec<_>>()
            .join(" ");
        println!(
            "#{:<2} {:<28} | {:6.1} pc ({:6.1} ly) | score={:.3} [{}/{}v minL={:.2} prec={:2.0}% gap={:+.1} mag={:.1}..{:.1} dMag={:.1}] | fov={:4.1}° | RA={:4.1}h Dec={:+5.1}° | {}",
            rank,
            hit.vantage_name,
            hit.dist_from_sol,
            hit.dist_from_sol * 3.26156,
            hit.detail.total,
            hit.detail.matched_vertices,
            hit.detail.total_vertices,
            hit.detail.min_letter,
            hit.detail.precision * 100.0,
            hit.detail.bg_gap,
            hit.detail.best_mag,
            hit.detail.worst_mag,
            hit.detail.mag_delta,
            fov,
            ra,
            dec,
            letters
        );
        tsv_lines.push(format!(
            "{}\t{}\t{:.4}\t{:.4}\t{:.4}\t{:.2}\t{:.5}\t{:.5}\t{:.5}\t{:.5}\t{:.5}\t{}\t{}\t{:.3}\t{:.2}\t{:.2}\t{:.2}",
            rank,
            hit.vantage_name,
            hit.vantage_pos.x,
            hit.vantage_pos.y,
            hit.vantage_pos.z,
            hit.dist_from_sol,
            ra,
            dec,
            hit.detail.roll,
            hit.detail.letter_height_rad,
            hit.detail.total,
            hit.detail.matched_vertices,
            hit.detail.total_vertices,
            hit.detail.precision,
            hit.detail.bg_gap,
            hit.detail.best_mag,
            hit.detail.worst_mag
        ));

        let png_path = out_dir.join(format!("{}_{:02}.png", safe_word.to_lowercase(), rank));
        if let Err(e) = render_hit_png(&catalog, &layout, hit, rank, &png_path) {
            eprintln!("Failed to render {}: {e}", png_path.display());
        }
    }
    let _ = fs::write(out_dir.join("hits.tsv"), tsv_lines.join("\n") + "\n");
    println!("\nRendered side-by-side PNGs + hits.tsv to {}/", out_dir.display());
}
