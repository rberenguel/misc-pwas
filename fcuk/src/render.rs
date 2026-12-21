use std::fs::File;
use std::io::Write;
use std::path::Path;

use crate::catalog::{Basis, Catalog, SkyStar, dir_to_radec};
use crate::font::WordLayout;
use crate::search::SearchHit;

/// Approximate RGB color from B-V color index (Ballesteros / Planckian curve).
fn bv_to_rgb(bv: f32) -> (f32, f32, f32) {
    let bv = bv.clamp(-0.4, 2.0);
    let r = if bv < 0.0 {
        0.62 + 0.38 * ((bv + 0.4) / 0.4)
    } else if bv < 0.4 {
        0.85 + 0.15 * (bv / 0.4)
    } else {
        1.0
    };
    let g = if bv < 0.0 {
        0.72 + 0.28 * ((bv + 0.4) / 0.4)
    } else if bv < 0.4 {
        0.92 + 0.08 * (bv / 0.4)
    } else if bv < 1.5 {
        1.0 - 0.36 * ((bv - 0.4) / 1.1)
    } else {
        0.64 - 0.24 * ((bv - 1.5) / 0.5)
    };
    let b = if bv < 0.0 {
        1.0
    } else if bv < 0.4 {
        1.0 - 0.05 * (bv / 0.4)
    } else if bv < 1.5 {
        0.95 - 0.72 * ((bv - 0.4) / 1.1)
    } else {
        0.23 - 0.15 * ((bv - 1.5) / 0.5)
    };
    (r, g, b)
}

struct Canvas {
    w: usize,
    h: usize,
    /// Linear-ish floating RGB buffer (allows additive glowing star PSFs!)
    rgb: Vec<[f32; 3]>,
}

impl Canvas {
    fn new(w: usize, h: usize, bg: [f32; 3]) -> Self {
        Self {
            w,
            h,
            rgb: vec![bg; w * h],
        }
    }

    #[inline]
    fn add_px(&mut self, x: isize, y: isize, c: [f32; 3]) {
        if x >= 0 && x < self.w as isize && y >= 0 && y < self.h as isize {
            let p = &mut self.rgb[(y as usize) * self.w + (x as usize)];
            p[0] += c[0];
            p[1] += c[1];
            p[2] += c[2];
        }
    }

    #[inline]
    fn blend_px(&mut self, x: isize, y: isize, c: [f32; 3], a: f32) {
        if x >= 0 && x < self.w as isize && y >= 0 && y < self.h as isize {
            let p = &mut self.rgb[(y as usize) * self.w + (x as usize)];
            p[0] = p[0] * (1.0 - a) + c[0] * a;
            p[1] = p[1] * (1.0 - a) + c[1] * a;
            p[2] = p[2] * (1.0 - a) + c[2] * a;
        }
    }

    fn draw_star(&mut self, cx: f32, cy: f32, app_mag: f32, ci: f32, highlight: bool) {
        let (cr, cg, cb) = bv_to_rgb(ci);
        // Bortle-1 dark-adapted human night vision (Stellarium-like curve):
        // - mag 0..2: bold white-hot core + glowing spectral halo (Orion, Sirius, Polaris)
        // - mag 2..4: crisp bright star clearly popping against black sky (Big Dipper, Cassiopeia, Delphinus)
        // - mag 4..5: clean visible pinpoint star (Little Dipper handle, Delphinus tail)
        // - mag 5.5..6.5: subtle dark-sky background dust
        let mag_clamped = app_mag.clamp(-1.5, 6.5);
        let t = ((6.3 - mag_clamped) / 6.3).clamp(0.0, 1.3);
        let core_sigma = 0.55 + 2.35 * t.powf(1.85);
        let halo_sigma = core_sigma * 2.5;
        let rad = (halo_sigma * 3.8).ceil() as isize;
        // Compressed log-luminance so mag 3.5..4.8 reads clearly without making mag 6 dust noisy
        let peak = if mag_clamped <= 4.6 {
            10.0_f32.powf(-0.18 * (mag_clamped - 2.2)).clamp(0.38, 4.5)
        } else {
            // Smooth steeper dropoff for faint background dust (mag 4.6..6.5)
            0.38 * 10.0_f32.powf(-0.48 * (mag_clamped - 4.6))
        };

        let ix0 = cx.round() as isize;
        let iy0 = cy.round() as isize;
        let inv_2c = 1.0 / (2.0 * core_sigma * core_sigma);
        let inv_2h = 1.0 / (2.0 * halo_sigma * halo_sigma);

        for dy in -rad..=rad {
            for dx in -rad..=rad {
                let px = (ix0 + dx) as f32;
                let py = (iy0 + dy) as f32;
                let d2 = (px - cx).powi(2) + (py - cy).powi(2);
                let core = (-d2 * inv_2c).exp();
                let halo = 0.24 * (-d2 * inv_2h).exp();
                let intensity = peak * (core + halo);
                if intensity > 0.003 {
                    // White-hot core transitioning to true spectral color in the halo
                    let white_mix = (core * 0.65).min(0.8);
                    let r = (cr * (1.0 - white_mix) + white_mix) * intensity;
                    let g = (cg * (1.0 - white_mix) + white_mix) * intensity;
                    let b = (cb * (1.0 - white_mix) + white_mix) * intensity;
                    self.add_px(ix0 + dx, iy0 + dy, [r, g, b]);
                }
            }
        }

        if highlight {
            // Subtle warm ring around matched constellation stars in annotated panel
            let r_ring = (core_sigma + 4.5).max(6.0);
            let steps = 40;
            for i in 0..steps {
                let a = (i as f32) * std::f32::consts::TAU / (steps as f32);
                let rx = (cx + r_ring * a.cos()).round() as isize;
                let ry = (cy + r_ring * a.sin()).round() as isize;
                self.blend_px(rx, ry, [0.35, 0.85, 1.0], 0.38);
            }
        }
    }

    /// Draw a Stellarium-style tapered constellation line that stops gently outside each star's core
    /// (with soft fading tips so the stars themselves remain the heroes!).
    fn draw_soft_constellation_line(
        &mut self,
        x0: f32,
        y0: f32,
        x1: f32,
        y1: f32,
        color: [f32; 3],
        alpha: f32,
        end_gap_px: f32,
    ) {
        let dx = x1 - x0;
        let dy = y1 - y0;
        let len = dx.hypot(dy);
        if len <= end_gap_px * 2.2 {
            return;
        }
        let ux = dx / len;
        let uy = dy / len;
        let sx0 = x0 + ux * end_gap_px;
        let sy0 = y0 + uy * end_gap_px;
        let sx1 = x1 - ux * end_gap_px;
        let sy1 = y1 - uy * end_gap_px;
        let slen = (len - end_gap_px * 2.0).max(1.0);
        let steps = (slen * 1.4).ceil() as usize;
        for i in 0..=steps {
            let t = (i as f32) / (steps as f32);
            // Smooth cosine fade at both ends of the segment
            let end_fade = (t * 5.0).min(1.0) * ((1.0 - t) * 5.0).min(1.0);
            let a = alpha * end_fade;
            let x = sx0 + t * (sx1 - sx0);
            let y = sy0 + t * (sy1 - sy0);
            let ix = x.floor() as isize;
            let iy = y.floor() as isize;
            let fx = x - (ix as f32);
            let fy = y - (iy as f32);
            self.blend_px(ix, iy, color, a * (1.0 - fx) * (1.0 - fy));
            self.blend_px(ix + 1, iy, color, a * fx * (1.0 - fy));
            self.blend_px(ix, iy + 1, color, a * (1.0 - fx) * fy);
            self.blend_px(ix + 1, iy + 1, color, a * fx * fy);
        }
    }

    fn draw_line(&mut self, x0: f32, y0: f32, x1: f32, y1: f32, color: [f32; 3], alpha: f32) {
        let dx = x1 - x0;
        let dy = y1 - y0;
        let steps = dx.abs().max(dy.abs()).ceil().max(1.0) as usize;
        for i in 0..=steps {
            let t = (i as f32) / (steps as f32);
            let x = x0 + t * dx;
            let y = y0 + t * dy;
            let ix = x.floor() as isize;
            let iy = y.floor() as isize;
            let fx = x - (ix as f32);
            let fy = y - (iy as f32);
            self.blend_px(ix, iy, color, alpha * (1.0 - fx) * (1.0 - fy));
            self.blend_px(ix + 1, iy, color, alpha * fx * (1.0 - fy));
            self.blend_px(ix, iy + 1, color, alpha * (1.0 - fx) * fy);
            self.blend_px(ix + 1, iy + 1, color, alpha * fx * fy);
        }
    }

    fn draw_text(&mut self, x: isize, y: isize, text: &str, scale: isize, color: [f32; 3]) {
        let mut cx = x;
        for ch in text.chars() {
            let bits = bitmap_char(ch);
            for (row, &mask) in bits.iter().enumerate() {
                for col in 0..5 {
                    if (mask >> (4 - col)) & 1 != 0 {
                        for sy in 0..scale {
                            for sx in 0..scale {
                                self.blend_px(
                                    cx + (col as isize) * scale + sx,
                                    y + (row as isize) * scale + sy,
                                    color,
                                    0.92,
                                );
                            }
                        }
                    }
                }
            }
            cx += 6 * scale;
        }
    }

    fn save_png(&self, path: &Path) -> std::io::Result<()> {
        let mut rgba_rows = Vec::with_capacity(self.h * (1 + self.w * 3));
        for y in 0..self.h {
            rgba_rows.push(0u8); // PNG filter type 0 (None)
            for x in 0..self.w {
                let p = self.rgb[y * self.w + x];
                // Filmic tone-mapping / soft clip
                let tone = |v: f32| -> u8 {
                    let t = (v / (1.0 + v * 0.28)).clamp(0.0, 1.0);
                    (t.powf(1.0 / 1.15) * 255.0).round() as u8
                };
                rgba_rows.push(tone(p[0]));
                rgba_rows.push(tone(p[1]));
                rgba_rows.push(tone(p[2]));
            }
        }
        write_png_rgb(path, self.w as u32, self.h as u32, &rgba_rows)
    }
}

/// Render a side-by-side PNG: Left = RAW night sky ("squint test"), Right = Constellation overlay!
pub fn render_hit_png(
    catalog: &Catalog,
    layout: &WordLayout,
    hit: &SearchHit,
    rank: usize,
    out_path: &Path,
) -> std::io::Result<()> {
    let panel_w = 720usize;
    let panel_h = 520usize;
    let header_h = 56usize;
    let w = panel_w * 2 + 4;
    let h = panel_h + header_h;

    let mut canvas = Canvas::new(w, h, [0.015, 0.020, 0.038]);

    // Divider bar between panels
    for y in header_h..h {
        for dx in 0..4 {
            canvas.rgb[y * w + panel_w + dx] = [0.16, 0.20, 0.30];
        }
    }
    // Header bar
    for y in 0..header_h {
        for x in 0..w {
            canvas.rgb[y * w + x] = [0.035, 0.045, 0.080];
        }
    }

    // Fetch rich sky (down to mag 6.5) from this exact 3D vantage position!
    let mut rich_stars: Vec<SkyStar> = Vec::with_capacity(4096);
    catalog.visible_stars_custom_pos(hit.vantage_pos, 6.5, &mut rich_stars);

    // Also fetch the search-cutoff stars to map `used_sky_indices` / `lines` back to catalog star_idx
    let mut search_stars: Vec<SkyStar> = Vec::with_capacity(2048);
    catalog.visible_stars_from_pos(hit.vantage_pos, &mut search_stars);

    let basis = Basis::from_forward_roll(hit.detail.center_dir, hit.detail.roll);
    let h_rad = hit.detail.letter_height_rad;
    let word_w_rad = h_rad * layout.width;

    // Choose pixel scale so the word occupies ~64% of the panel width (generous sky context around it!)
    let view_w_rad = (word_w_rad / 0.62).max(h_rad * 2.2);
    let px_per_rad = (panel_w as f32) / view_w_rad;

    let project_panel = |dir: crate::catalog::Vec3, panel_idx: usize| -> Option<(f32, f32)> {
        let (u, v) = basis.project(dir)?;
        let ox = if panel_idx == 0 {
            0.0
        } else {
            (panel_w + 4) as f32
        };
        let cx = ox + (panel_w as f32) * 0.5 + u * px_per_rad;
        let cy = (header_h as f32) + (panel_h as f32) * 0.5 - v * px_per_rad; // +v is UP
        if cx >= ox - 20.0
            && cx <= ox + (panel_w as f32) + 20.0
            && cy >= (header_h as f32) - 20.0
            && cy <= (h as f32) + 20.0
        {
            Some((cx, cy))
        } else {
            None
        }
    };

    // Draw delicate Stellarium-style tapered constellation lines on RIGHT panel
    // (no harsh rings or gold template boxes — clean, authentic star-chart presentation!)
    for lm in &hit.detail.letter_matches {
        for poly in &lm.lines {
            for pair in poly.windows(2) {
                if let (Some(s0), Some(s1)) = (search_stars.get(pair[0]), search_stars.get(pair[1]))
                {
                    if let (Some((x0, y0)), Some((x1, y1))) =
                        (project_panel(s0.dir, 1), project_panel(s1.dir, 1))
                    {
                        canvas.draw_soft_constellation_line(
                            x0,
                            y0,
                            x1,
                            y1,
                            [0.45, 0.78, 1.0],
                            0.30,
                            6.5,
                        );
                    }
                }
            }
        }
    }

    // Draw all visible stars onto BOTH panels (clean stars without cluttery circles!)
    for st in &rich_stars {
        if let Some((cx, cy)) = project_panel(st.dir, 0) {
            if cx < (panel_w as f32) && cy >= (header_h as f32) {
                canvas.draw_star(cx, cy, st.app_mag, st.ci, false);
            }
        }
        if let Some((cx, cy)) = project_panel(st.dir, 1) {
            if cx >= ((panel_w + 4) as f32) && cy >= (header_h as f32) {
                canvas.draw_star(cx, cy, st.app_mag, st.ci, false);
            }
        }
    }

    // If Sol is visible in frame, mark it on the right panel!
    if let Some(sol_idx) = catalog.sol_idx {
        if sol_idx != hit.vantage_idx {
            let sol_dir = catalog.pos(sol_idx).sub(hit.vantage_pos).normalize();
            if let Some((sx, sy)) = project_panel(sol_dir, 1) {
                if sx >= ((panel_w + 4) as f32) && sy >= (header_h as f32) {
                    canvas.draw_line(sx - 8.0, sy, sx + 8.0, sy, [1.0, 0.85, 0.2], 0.85);
                    canvas.draw_line(sx, sy - 8.0, sx, sy + 8.0, [1.0, 0.85, 0.2], 0.85);
                    canvas.draw_text(sx as isize + 10, sy as isize - 4, "SOL", 2, [1.0, 0.85, 0.2]);
                }
            }
        }
    }

    // Labels & HUD
    let (ra, dec) = dir_to_radec(hit.detail.center_dir);
    let title = format!(
        "#{}  {}  ({:.1} PC / {:.0} LY FROM EARTH)   SCORE {:.3}   FOV {:.1} DEG   RA {:.1}H DEC {:+.1}",
        rank,
        hit.vantage_name.to_uppercase(),
        hit.dist_from_sol,
        hit.dist_from_sol * 3.26156,
        hit.detail.total,
        word_w_rad.to_degrees(),
        ra,
        dec
    );
    canvas.draw_text(16, 12, &title, 2, [0.92, 0.96, 1.0]);

    let letter_str: String = hit
        .detail
        .letter_matches
        .iter()
        .map(|l| format!("{}:{:.2}({}*)", l.ch, l.score, l.distinct_stars))
        .collect::<Vec<_>>()
        .join("  ");
    let sub = format!(
        "WORD: {}  {}/{}V  PREC:{:.0}  GAP:{:+.1}  MAG:{:.1}-{:.1} (D{:.1})  {}",
        layout.word,
        hit.detail.matched_vertices,
        hit.detail.total_vertices,
        hit.detail.precision * 100.0,
        hit.detail.bg_gap,
        hit.detail.best_mag,
        hit.detail.worst_mag,
        hit.detail.mag_delta,
        letter_str
    );
    canvas.draw_text(16, 34, &sub, 2, [0.58, 0.78, 0.96]);

    canvas.draw_text(16, (header_h + 12) as isize, "RAW SKY (NO LINES)", 2, [0.65, 0.72, 0.85]);
    canvas.draw_text(
        (panel_w + 20) as isize,
        (header_h + 12) as isize,
        "SOFT STAR-CHART LINES",
        2,
        [0.45, 0.78, 1.0],
    );

    canvas.save_png(out_path)
}

/// Render a reference Earth night sky patch (e.g. Orion, Big Dipper, Cassiopeia) using the exact
/// same star PSF and projection so we can calibrate our brightness and angular scale honestly!
pub fn render_reference_sky(
    catalog: &Catalog,
    vantage_idx: usize,
    ra_hours: f32,
    dec_deg: f32,
    fov_deg: f32,
    label: &str,
    out_path: &Path,
) -> std::io::Result<()> {
    let w = 720usize;
    let h = 520usize;
    let header_h = 44usize;
    let mut canvas = Canvas::new(w, h + header_h, [0.015, 0.020, 0.038]);
    for y in 0..header_h {
        for x in 0..w {
            canvas.rgb[y * w + x] = [0.035, 0.045, 0.080];
        }
    }

    let ra_rad = ra_hours * (std::f32::consts::PI / 12.0);
    let dec_rad = dec_deg.to_radians();
    let dir = crate::catalog::Vec3::new(
        dec_rad.cos() * ra_rad.cos(),
        dec_rad.cos() * ra_rad.sin(),
        dec_rad.sin(),
    );
    // North up: roll = 0 has `right = f x +z` (West/right on sky chart) and `up = r x f` (+Dec up!)
    let basis = Basis::from_forward_roll(dir, 0.0);

    let mut rich_stars: Vec<SkyStar> = Vec::with_capacity(4096);
    catalog.visible_stars_custom(vantage_idx, 6.5, &mut rich_stars);

    let half_tan = (fov_deg * 0.5).to_radians().tan();
    let px_per_tan = (w as f32 * 0.5) / half_tan;

    let mut count_m3 = 0usize;
    let mut count_m4 = 0usize;
    let mut count_m5 = 0usize;

    for st in &rich_stars {
        if let Some((u, v)) = basis.project(st.dir) {
            let cx = (w as f32) * 0.5 + u * px_per_tan;
            let cy = (header_h as f32) + (h as f32) * 0.5 - v * px_per_tan;
            if cx >= 0.0 && cx < (w as f32) && cy >= (header_h as f32) && cy < ((h + header_h) as f32) {
                if st.app_mag <= 3.0 { count_m3 += 1; }
                if st.app_mag <= 4.0 { count_m4 += 1; }
                if st.app_mag <= 5.0 { count_m5 += 1; }
                canvas.draw_star(cx, cy, st.app_mag, st.ci, false);
            }
        }
    }

    let title = format!(
        "{}  FOV {:.0} DEG  (<3M:{} <4M:{} <5M:{})",
        label, fov_deg, count_m3, count_m4, count_m5
    );
    canvas.draw_text(14, 14, &title, 2, [0.92, 0.96, 1.0]);
    canvas.save_png(out_path)
}

/// Minimal 5x7 uppercase bitmap font for crisp HUD captions without external deps.
fn bitmap_char(ch: char) -> [u8; 7] {
    match ch.to_ascii_uppercase() {
        'A' => [0x0E, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11],
        'B' => [0x1E, 0x11, 0x11, 0x1E, 0x11, 0x11, 0x1E],
        'C' => [0x0E, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0E],
        'D' => [0x1E, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1E],
        'E' => [0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x1F],
        'F' => [0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x10],
        'G' => [0x0E, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0E],
        'H' => [0x11, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11],
        'I' => [0x0E, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0E],
        'J' => [0x07, 0x02, 0x02, 0x02, 0x12, 0x12, 0x0C],
        'K' => [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
        'L' => [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1F],
        'M' => [0x11, 0x1B, 0x15, 0x15, 0x11, 0x11, 0x11],
        'N' => [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11],
        'O' => [0x0E, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E],
        'P' => [0x1E, 0x11, 0x11, 0x1E, 0x10, 0x10, 0x10],
        'Q' => [0x0E, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0D],
        'R' => [0x1E, 0x11, 0x11, 0x1E, 0x14, 0x12, 0x11],
        'S' => [0x0E, 0x11, 0x10, 0x0E, 0x01, 0x11, 0x0E],
        'T' => [0x1F, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
        'U' => [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E],
        'V' => [0x11, 0x11, 0x11, 0x11, 0x11, 0x0A, 0x04],
        'W' => [0x11, 0x11, 0x11, 0x15, 0x15, 0x1B, 0x11],
        'X' => [0x11, 0x11, 0x0A, 0x04, 0x0A, 0x11, 0x11],
        'Y' => [0x11, 0x11, 0x0A, 0x04, 0x04, 0x04, 0x04],
        'Z' => [0x1F, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1F],
        '0' => [0x0E, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0E],
        '1' => [0x04, 0x0C, 0x04, 0x04, 0x04, 0x04, 0x0E],
        '2' => [0x0E, 0x11, 0x01, 0x06, 0x08, 0x10, 0x1F],
        '3' => [0x0E, 0x11, 0x01, 0x06, 0x01, 0x11, 0x0E],
        '4' => [0x02, 0x06, 0x0A, 0x12, 0x1F, 0x02, 0x02],
        '5' => [0x1F, 0x10, 0x1E, 0x01, 0x01, 0x11, 0x0E],
        '6' => [0x06, 0x08, 0x10, 0x1E, 0x11, 0x11, 0x0E],
        '7' => [0x1F, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
        '8' => [0x0E, 0x11, 0x11, 0x0E, 0x11, 0x11, 0x0E],
        '9' => [0x0E, 0x11, 0x11, 0x0F, 0x01, 0x02, 0x0C],
        '.' => [0x00, 0x00, 0x00, 0x00, 0x00, 0x0C, 0x0C],
        ':' => [0x00, 0x0C, 0x0C, 0x00, 0x0C, 0x0C, 0x00],
        '-' => [0x00, 0x00, 0x00, 0x1F, 0x00, 0x00, 0x00],
        '+' => [0x00, 0x04, 0x04, 0x1F, 0x04, 0x04, 0x00],
        '/' => [0x01, 0x02, 0x02, 0x04, 0x08, 0x08, 0x10],
        '(' => [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02],
        ')' => [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08],
        '#' => [0x0A, 0x0A, 0x1F, 0x0A, 0x1F, 0x0A, 0x0A],
        '*' => [0x00, 0x15, 0x0E, 0x1F, 0x0E, 0x15, 0x00],
        _ => [0x00; 7],
    }
}

/// Zero-dependency valid PNG encoder (RGB8 with uncompressed DEFLATE stored blocks).
fn write_png_rgb(path: &Path, width: u32, height: u32, raw_scanlines: &[u8]) -> std::io::Result<()> {
    let mut out = Vec::with_capacity(raw_scanlines.len() + 1024);
    out.extend_from_slice(&[137, 80, 78, 71, 13, 10, 26, 10]);

    // IHDR
    let mut ihdr = Vec::with_capacity(13);
    ihdr.extend_from_slice(&width.to_be_bytes());
    ihdr.extend_from_slice(&height.to_be_bytes());
    ihdr.push(8); // bit depth
    ihdr.push(2); // color type: Truecolor RGB
    ihdr.push(0); // compression
    ihdr.push(0); // filter
    ihdr.push(0); // interlace
    push_chunk(&mut out, b"IHDR", &ihdr);

    // IDAT: zlib header + uncompressed DEFLATE stored blocks + Adler32
    let mut zdata = Vec::with_capacity(raw_scanlines.len() + 64 + (raw_scanlines.len() / 65535) * 5);
    zdata.push(0x78); // CMF
    zdata.push(0x01); // FLG (no dict, fastest)

    let mut pos = 0;
    while pos < raw_scanlines.len() {
        let len = (raw_scanlines.len() - pos).min(65535);
        let is_final = if pos + len >= raw_scanlines.len() { 1u8 } else { 0u8 };
        zdata.push(is_final); // BFINAL + BTYPE=00 (stored)
        let l16 = len as u16;
        let nl16 = !l16;
        zdata.extend_from_slice(&l16.to_le_bytes());
        zdata.extend_from_slice(&nl16.to_le_bytes());
        zdata.extend_from_slice(&raw_scanlines[pos..pos + len]);
        pos += len;
    }
    let adler = adler32(raw_scanlines);
    zdata.extend_from_slice(&adler.to_be_bytes());
    push_chunk(&mut out, b"IDAT", &zdata);

    // IEND
    push_chunk(&mut out, b"IEND", &[]);

    let mut f = File::create(path)?;
    f.write_all(&out)
}

fn push_chunk(out: &mut Vec<u8>, chunk_type: &[u8; 4], data: &[u8]) {
    out.extend_from_slice(&(data.len() as u32).to_be_bytes());
    out.extend_from_slice(chunk_type);
    out.extend_from_slice(data);
    let mut crc = crc32_update(0xFFFF_FFFF, chunk_type);
    crc = crc32_update(crc, data);
    out.extend_from_slice(&(!crc).to_be_bytes());
}

fn crc32_update(mut crc: u32, data: &[u8]) -> u32 {
    for &b in data {
        crc ^= b as u32;
        for _ in 0..8 {
            let mask = (crc & 1).wrapping_neg();
            crc = (crc >> 1) ^ (0xEDB8_8320 & mask);
        }
    }
    crc
}

fn adler32(data: &[u8]) -> u32 {
    let mut a: u32 = 1;
    let mut b: u32 = 0;
    for &byte in data {
        a = (a + byte as u32) % 65521;
        b = (b + a) % 65521;
    }
    (b << 16) | a
}
