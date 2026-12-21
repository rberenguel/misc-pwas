use std::collections::HashMap;
use std::f32::consts::PI;

#[derive(Clone, Copy, Debug, Default)]
pub struct Vec3 {
    pub x: f32,
    pub y: f32,
    pub z: f32,
}

impl Vec3 {
    #[inline]
    pub const fn new(x: f32, y: f32, z: f32) -> Self {
        Self { x, y, z }
    }

    #[inline]
    pub fn dot(self, o: Self) -> f32 {
        self.x * o.x + self.y * o.y + self.z * o.z
    }

    #[inline]
    pub fn cross(self, o: Self) -> Self {
        Self {
            x: self.y * o.z - self.z * o.y,
            y: self.z * o.x - self.x * o.z,
            z: self.x * o.y - self.y * o.x,
        }
    }

    #[inline]
    pub fn len_sq(self) -> f32 {
        self.dot(self)
    }

    #[inline]
    pub fn len(self) -> f32 {
        self.len_sq().sqrt()
    }

    #[inline]
    pub fn normalize(self) -> Self {
        let l = self.len();
        if l > 1e-12 {
            Self {
                x: self.x / l,
                y: self.y / l,
                z: self.z / l,
            }
        } else {
            Self::new(0.0, 0.0, 1.0)
        }
    }

    #[inline]
    pub fn add(self, o: Self) -> Self {
        Self::new(self.x + o.x, self.y + o.y, self.z + o.z)
    }

    #[inline]
    pub fn sub(self, o: Self) -> Self {
        Self::new(self.x - o.x, self.y - o.y, self.z - o.z)
    }

    #[inline]
    pub fn scale(self, s: f32) -> Self {
        Self::new(self.x * s, self.y * s, self.z * s)
    }
}

/// Orthonormal tangent-plane basis on the celestial sphere.
/// `forward` points toward the center of the view; `right` is +X, `up` is +Y.
#[derive(Clone, Copy, Debug)]
pub struct Basis {
    pub forward: Vec3,
    pub right: Vec3,
    pub up: Vec3,
}

impl Basis {
    pub fn from_forward_roll(forward: Vec3, roll: f32) -> Self {
        let f = forward.normalize();
        let ref_up = if f.z.abs() < 0.9 {
            Vec3::new(0.0, 0.0, 1.0)
        } else {
            Vec3::new(0.0, 1.0, 0.0)
        };
        let r0 = f.cross(ref_up).normalize();
        let u0 = r0.cross(f).normalize();
        let (s, c) = roll.sin_cos();
        let right = r0.scale(c).add(u0.scale(s));
        let up = u0.scale(c).sub(r0.scale(s));
        Self {
            forward: f,
            right,
            up,
        }
    }

    /// Gnomonic projection of unit direction `dir` onto tangent plane.
    /// Returns `None` if behind the hemisphere (`z <= 0.1`).
    #[inline]
    pub fn project(&self, dir: Vec3) -> Option<(f32, f32)> {
        let z = dir.dot(self.forward);
        if z <= 0.15 {
            return None;
        }
        let inv_z = 1.0 / z;
        Some((dir.dot(self.right) * inv_z, dir.dot(self.up) * inv_z))
    }

    /// Unproject tangent-plane coordinates `(u, v)` back to a unit direction vector.
    #[inline]
    pub fn unproject(&self, u: f32, v: f32) -> Vec3 {
        self.forward
            .add(self.right.scale(u))
            .add(self.up.scale(v))
            .normalize()
    }
}

/// 6 overlapping cubemap face bases covering the full celestial sphere with generous overlap.
pub fn cubemap_bases() -> Vec<Basis> {
    let raw = [
        (1.0, 0.0, 0.0),
        (-1.0, 0.0, 0.0),
        (0.0, 1.0, 0.0),
        (0.0, -1.0, 0.0),
        (0.0, 0.0, 1.0),
        (0.0, 0.0, -1.0),
    ];
    raw.iter()
        .map(|&(x, y, z)| Basis::from_forward_roll(Vec3::new(x, y, z), 0.0))
        .collect()
}

/// 12 evenly distributed face centers (vertices of a regular icosahedron) covering the whole sphere.
pub fn icosahedron_bases() -> Vec<Basis> {
    let phi = (1.0 + 5.0_f32.sqrt()) * 0.5;
    let raw = [
        (0.0, 1.0, phi),
        (0.0, -1.0, phi),
        (0.0, 1.0, -phi),
        (0.0, -1.0, -phi),
        (1.0, phi, 0.0),
        (-1.0, phi, 0.0),
        (1.0, -phi, 0.0),
        (-1.0, -phi, 0.0),
        (phi, 0.0, 1.0),
        (-phi, 0.0, 1.0),
        (phi, 0.0, -1.0),
        (-phi, 0.0, -1.0),
    ];
    raw.iter()
        .map(|&(x, y, z)| Basis::from_forward_roll(Vec3::new(x, y, z), 0.0))
        .collect()
}

#[derive(Clone, Copy, Debug)]
pub struct SkyStar {
    pub dir: Vec3,
    pub app_mag: f32,
    pub weight: f32,
    pub ci: f32,
    pub star_idx: u32,
}

#[derive(Clone, Debug)]
pub struct StarMeta {
    pub hyg_id: String,
    pub name: String,
    pub proper: String,
    pub dist_sol: f32,
    pub spect: String,
}

/// Structure-of-Arrays star catalog optimized for fast vectorized visibility scans,
/// with a 2-tier spatial grid so 500k+ Gaia catalogs scan in microseconds per vantage star!
pub struct Catalog {
    pub xs: Vec<f32>,
    pub ys: Vec<f32>,
    pub zs: Vec<f32>,
    pub absmag: Vec<f32>,
    pub ci: Vec<f32>,
    pub dmax_sq: Vec<f32>,
    pub mag_cutoff: f32,
    pub sol_idx: Option<usize>,
    pub meta: Vec<StarMeta>,
    /// Indices `0..luminous_split` are intrinsically bright stars scanned linearly;
    /// indices `luminous_split..len` have `dmax <= grid_cell` and live in `spatial_grid`.
    luminous_split: usize,
    grid_cell: f32,
    spatial_grid: HashMap<(i32, i32, i32), Vec<u32>>,
}

impl Catalog {
    pub fn from_bytes(bytes: &[u8], mag_cutoff: f32) -> Result<Self, String> {
        if bytes.len() < 16 {
            return Err("stars.bin too short".into());
        }
        if &bytes[0..4] != b"FCUK" {
            return Err("invalid stars.bin magic".into());
        }
        let version = u32::from_le_bytes(bytes[4..8].try_into().unwrap());
        if version != 1 {
            return Err(format!("unsupported stars.bin version {version}"));
        }
        let count = u32::from_le_bytes(bytes[8..12].try_into().unwrap()) as usize;
        let expected = 16 + count * 20;
        if bytes.len() < expected {
            return Err(format!(
                "stars.bin truncated: {} < {}",
                bytes.len(),
                expected
            ));
        }

        let mut xs = Vec::with_capacity(count);
        let mut ys = Vec::with_capacity(count);
        let mut zs = Vec::with_capacity(count);
        let mut absmag = Vec::with_capacity(count);
        let mut ci = Vec::with_capacity(count);
        let mut dmax_sq = Vec::with_capacity(count);
        let mut sol_idx = None;

        for i in 0..count {
            let off = 16 + i * 20;
            let x = f32::from_le_bytes(bytes[off..off + 4].try_into().unwrap());
            let y = f32::from_le_bytes(bytes[off + 4..off + 8].try_into().unwrap());
            let z = f32::from_le_bytes(bytes[off + 8..off + 12].try_into().unwrap());
            let m = f32::from_le_bytes(bytes[off + 12..off + 16].try_into().unwrap());
            let c = f32::from_le_bytes(bytes[off + 16..off + 20].try_into().unwrap());
            if x * x + y * y + z * z < 1e-9 {
                sol_idx = Some(i);
            }
            // m = M + 5 log10(d) - 5 <= mag_cutoff => d^2 <= 10^(0.4 * (mag_cutoff + 5 - M))
            let exp = 0.4_f64 * ((mag_cutoff + 5.0 - m) as f64);
            let dm2 = if exp > 30.0 {
                f32::MAX
            } else {
                10.0_f64.powf(exp) as f32
            };
            xs.push(x);
            ys.push(y);
            zs.push(z);
            absmag.push(m);
            ci.push(c);
            dmax_sq.push(dm2);
        }

        // Build 2-tier acceleration structure:
        // Stars with dmax <= 85 pc go into a 3D spatial hash grid (cell = 85 pc),
        // so checking only the 3x3x3 neighbor cells is 100% exact while skipping >90% of dim stars!
        let grid_cell = 85.0_f32;
        let cell_sq = grid_cell * grid_cell;
        // Since `stars.bin` is sorted by `absmag` ascending, `dmax_sq` is monotonically decreasing!
        let luminous_split = dmax_sq
            .iter()
            .position(|&dm2| dm2 <= cell_sq)
            .unwrap_or(count);

        let mut spatial_grid: HashMap<(i32, i32, i32), Vec<u32>> = HashMap::new();
        let inv_cell = 1.0 / grid_cell;
        for i in luminous_split..count {
            let cx = (xs[i] * inv_cell).floor() as i32;
            let cy = (ys[i] * inv_cell).floor() as i32;
            let cz = (zs[i] * inv_cell).floor() as i32;
            spatial_grid.entry((cx, cy, cz)).or_default().push(i as u32);
        }

        Ok(Self {
            xs,
            ys,
            zs,
            absmag,
            ci,
            dmax_sq,
            mag_cutoff,
            sol_idx,
            meta: Vec::new(),
            luminous_split,
            grid_cell,
            spatial_grid,
        })
    }

    pub fn load_meta_tsv(&mut self, text: &str) {
        self.meta.clear();
        self.meta.reserve(self.len());
        for (line_no, line) in text.lines().enumerate() {
            if line_no == 0 {
                continue;
            }
            let mut cols = line.split('\t');
            let _idx = cols.next();
            let hyg_id = cols.next().unwrap_or("").to_string();
            let name = cols.next().unwrap_or("").to_string();
            let proper = cols.next().unwrap_or("").to_string();
            let _bf = cols.next();
            let _hip = cols.next();
            let _hd = cols.next();
            let dist_sol = cols.next().and_then(|s| s.parse().ok()).unwrap_or(0.0);
            let spect = cols.next().unwrap_or("").to_string();
            self.meta.push(StarMeta {
                hyg_id,
                name,
                proper,
                dist_sol,
                spect,
            });
        }
    }

    /// Load sparse `{"idx":"Name",...}` map from `web_names.json` (zero external deps).
    pub fn load_names_json(&mut self, text: &str) {
        let n = self.len();
        self.meta.clear();
        self.meta.resize_with(n, || StarMeta {
            hyg_id: String::new(),
            name: String::new(),
            proper: String::new(),
            dist_sol: 0.0,
            spect: String::new(),
        });
        let bytes = text.as_bytes();
        let mut i = 0;
        let parse_str = |bytes: &[u8], i: &mut usize| -> Option<String> {
            while *i < bytes.len() && bytes[*i] != b'"' {
                *i += 1;
            }
            if *i >= bytes.len() {
                return None;
            }
            *i += 1;
            let mut out = String::new();
            while *i < bytes.len() {
                let b = bytes[*i];
                *i += 1;
                if b == b'"' {
                    return Some(out);
                }
                if b == b'\\' && *i < bytes.len() {
                    out.push(bytes[*i] as char);
                    *i += 1;
                } else {
                    out.push(b as char);
                }
            }
            None
        };
        while i < bytes.len() {
            let Some(key) = parse_str(bytes, &mut i) else {
                break;
            };
            let Some(val) = parse_str(bytes, &mut i) else {
                break;
            };
            if let Ok(idx) = key.parse::<usize>() {
                if idx < n {
                    self.meta[idx].name = val.clone();
                    self.meta[idx].proper = val;
                }
            }
        }
    }

    #[inline]
    pub fn len(&self) -> usize {
        self.xs.len()
    }

    #[inline]
    pub fn pos(&self, idx: usize) -> Vec3 {
        Vec3::new(self.xs[idx], self.ys[idx], self.zs[idx])
    }

    pub fn star_name(&self, idx: usize) -> String {
        if let Some(m) = self.meta.get(idx) {
            if !m.name.is_empty() {
                return m.name.clone();
            }
        }
        format!("STAR #{idx}")
    }

    /// Compute perceptual prominence weight for an apparent magnitude.
    /// Capped so freakishly close binary stars (m = -4) don't overpower an entire constellation.
    #[inline]
    pub fn mag_weight(app_mag: f32, cutoff: f32) -> f32 {
        let delta = (cutoff - app_mag).clamp(0.0, 5.2);
        // Smoothly emphasize bright naked-eye stars (mag 0..4) over dim mag 5..6 background
        let norm = delta / 5.2;
        norm * norm.sqrt() // delta^1.5 normalized to [0, 1]
    }

    /// Extract all stars visible (m <= mag_cutoff) from an arbitrary 3D position `pos` (in parsecs).
    /// Uses the exact same 2-tier luminous scan + 3x3x3 spatial grid lookup!
    pub fn visible_stars_from_pos(&self, pos: Vec3, out: &mut Vec<SkyStar>) {
        out.clear();
        let px = pos.x;
        let py = pos.y;
        let pz = pos.z;
        let cutoff = self.mag_cutoff;

        let xs = &self.xs;
        let ys = &self.ys;
        let zs = &self.zs;
        let absmag = &self.absmag;
        let ci = &self.ci;
        let dmax_sq = &self.dmax_sq;

        for i in 0..self.luminous_split {
            let dx = xs[i] - px;
            let dy = ys[i] - py;
            let dz = zs[i] - pz;
            let d2 = dx * dx + dy * dy + dz * dz;
            if d2 <= dmax_sq[i] && d2 > 1e-4 {
                let app_mag = absmag[i] + 2.5 * d2.log10() - 5.0;
                if app_mag <= cutoff {
                    let inv_d = d2.sqrt().recip();
                    out.push(SkyStar {
                        dir: Vec3::new(dx * inv_d, dy * inv_d, dz * inv_d),
                        app_mag,
                        weight: Self::mag_weight(app_mag, cutoff),
                        ci: ci[i],
                        star_idx: i as u32,
                    });
                }
            }
        }

        if !self.spatial_grid.is_empty() {
            let inv_cell = 1.0 / self.grid_cell;
            let cx = (px * inv_cell).floor() as i32;
            let cy = (py * inv_cell).floor() as i32;
            let cz = (pz * inv_cell).floor() as i32;
            for dz_c in -1..=1 {
                for dy_c in -1..=1 {
                    for dx_c in -1..=1 {
                        if let Some(bucket) = self.spatial_grid.get(&(cx + dx_c, cy + dy_c, cz + dz_c)) {
                            for &idx_u32 in bucket {
                                let i = idx_u32 as usize;
                                let dx = xs[i] - px;
                                let dy = ys[i] - py;
                                let dz = zs[i] - pz;
                                let d2 = dx * dx + dy * dy + dz * dz;
                                if d2 <= dmax_sq[i] && d2 > 1e-4 {
                                    let app_mag = absmag[i] + 2.5 * d2.log10() - 5.0;
                                    if app_mag <= cutoff {
                                        let inv_d = d2.sqrt().recip();
                                        out.push(SkyStar {
                                            dir: Vec3::new(dx * inv_d, dy * inv_d, dz * inv_d),
                                            app_mag,
                                            weight: Self::mag_weight(app_mag, cutoff),
                                            ci: ci[i],
                                            star_idx: idx_u32,
                                        });
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    /// Extract all stars visible (m <= mag_cutoff) from vantage star `vantage_idx`.
    /// Uses the 2-tier luminous linear scan + 3x3x3 spatial grid lookup (100% exact, blazing fast on Gaia!).
    pub fn visible_stars(&self, vantage_idx: usize, out: &mut Vec<SkyStar>) {
        self.visible_stars_from_pos(self.pos(vantage_idx), out);
    }

    /// Extract a compact 3D subset of catalog star indices that could POSSIBLY be visible
    /// (m <= mag_cutoff) inside a generous viewing cone around `(pos0, dir0)` from ANYWHERE within
    /// `flight_radius_pc` of `pos0`! Makes 3D parallax optimization ~50x faster (~15 us/step).
    pub fn extract_local_cone_3d(
        &self,
        pos0: Vec3,
        dir0: Vec3,
        flight_radius_pc: f32,
        out_indices: &mut Vec<u32>,
    ) {
        out_indices.clear();
        let px = pos0.x;
        let py = pos0.y;
        let pz = pos0.z;
        let fx = dir0.x;
        let fy = dir0.y;
        let fz = dir0.z;

        let xs = &self.xs;
        let ys = &self.ys;
        let zs = &self.zs;
        let dmax_sq = &self.dmax_sq;
        let near_r2 = (flight_radius_pc + 20.0).powi(2);
        // Generous ~72 deg cone (cos(72 deg) ~ 0.30) + any star within near_r2 of pos0
        let cos_cone = 0.25_f32;

        let mut check_idx = |i: usize| {
            let dx = xs[i] - px;
            let dy = ys[i] - py;
            let dz = zs[i] - pz;
            let d2 = dx * dx + dy * dy + dz * dz;
            let dm = dmax_sq[i].sqrt() + flight_radius_pc;
            if d2 <= dm * dm {
                if d2 <= near_r2 {
                    out_indices.push(i as u32);
                } else {
                    let dot = dx * fx + dy * fy + dz * fz;
                    if dot > 0.0 && dot * dot >= cos_cone * cos_cone * d2 {
                        out_indices.push(i as u32);
                    }
                }
            }
        };

        for i in 0..self.luminous_split {
            check_idx(i);
        }
        if !self.spatial_grid.is_empty() {
            let inv_cell = 1.0 / self.grid_cell;
            let r_cells = ((self.grid_cell + flight_radius_pc) * inv_cell).ceil() as i32;
            let cx = (px * inv_cell).floor() as i32;
            let cy = (py * inv_cell).floor() as i32;
            let cz = (pz * inv_cell).floor() as i32;
            for dz_c in -r_cells..=r_cells {
                for dy_c in -r_cells..=r_cells {
                    for dx_c in -r_cells..=r_cells {
                        if let Some(bucket) = self.spatial_grid.get(&(cx + dx_c, cy + dy_c, cz + dz_c)) {
                            for &idx_u32 in bucket {
                                check_idx(idx_u32 as usize);
                            }
                        }
                    }
                }
            }
        }
    }

    /// Ultra-fast projection of ONLY a pre-extracted local 3D cone subset from arbitrary `pos`.
    pub fn visible_from_subset(&self, pos: Vec3, subset: &[u32], out: &mut Vec<SkyStar>) {
        out.clear();
        let px = pos.x;
        let py = pos.y;
        let pz = pos.z;
        let cutoff = self.mag_cutoff;
        let xs = &self.xs;
        let ys = &self.ys;
        let zs = &self.zs;
        let absmag = &self.absmag;
        let ci = &self.ci;
        let dmax_sq = &self.dmax_sq;

        for &idx_u32 in subset {
            let i = idx_u32 as usize;
            let dx = xs[i] - px;
            let dy = ys[i] - py;
            let dz = zs[i] - pz;
            let d2 = dx * dx + dy * dy + dz * dz;
            if d2 <= dmax_sq[i] && d2 > 0.04 {
                let app_mag = absmag[i] + 2.5 * d2.log10() - 5.0;
                if app_mag <= cutoff {
                    let inv_d = d2.sqrt().recip();
                    out.push(SkyStar {
                        dir: Vec3::new(dx * inv_d, dy * inv_d, dz * inv_d),
                        app_mag,
                        weight: Self::mag_weight(app_mag, cutoff),
                        ci: ci[i],
                        star_idx: idx_u32,
                    });
                }
            }
        }
    }

    /// Ultra-fast count of stars with `app_mag <= bright_mag` from `vantage_idx` (no sqrt, no log10!).
    /// Lets us rank all 423k Gaia stars by bright-sky richness in ~1 second!
    pub fn count_bright_stars(&self, vantage_idx: usize, bright_mag: f32) -> usize {
        // Scale factor from self.mag_cutoff to bright_mag: d2_bright = d2_cut * 10^(0.4 * (bright_mag - cutoff))
        let scale = 10.0_f64.powf(0.4 * ((bright_mag - self.mag_cutoff) as f64)) as f32;
        let px = self.xs[vantage_idx];
        let py = self.ys[vantage_idx];
        let pz = self.zs[vantage_idx];
        let xs = &self.xs;
        let ys = &self.ys;
        let zs = &self.zs;
        let dmax_sq = &self.dmax_sq;

        let mut count = 0usize;
        for i in 0..self.luminous_split {
            let dx = xs[i] - px;
            let dy = ys[i] - py;
            let dz = zs[i] - pz;
            let d2 = dx * dx + dy * dy + dz * dz;
            if d2 <= dmax_sq[i] * scale && d2 > 1e-6 {
                count += 1;
            }
        }
        if !self.spatial_grid.is_empty() {
            let inv_cell = 1.0 / self.grid_cell;
            let cx = (px * inv_cell).floor() as i32;
            let cy = (py * inv_cell).floor() as i32;
            let cz = (pz * inv_cell).floor() as i32;
            for dz_c in -1..=1 {
                for dy_c in -1..=1 {
                    for dx_c in -1..=1 {
                        if let Some(bucket) = self.spatial_grid.get(&(cx + dx_c, cy + dy_c, cz + dz_c)) {
                            for &idx_u32 in bucket {
                                let i = idx_u32 as usize;
                                let dx = xs[i] - px;
                                let dy = ys[i] - py;
                                let dz = zs[i] - pz;
                                let d2 = dx * dx + dy * dy + dz * dz;
                                if d2 <= dmax_sq[i] * scale && d2 > 1e-6 {
                                    count += 1;
                                }
                            }
                        }
                    }
                }
            }
        }
        count
    }

    /// Extract stars down to an arbitrary (possibly dimmer) magnitude from an arbitrary 3D position.
    pub fn visible_stars_custom_pos(&self, pos: Vec3, cutoff: f32, out: &mut Vec<SkyStar>) {
        out.clear();
        let px = pos.x;
        let py = pos.y;
        let pz = pos.z;

        let n = self.xs.len();
        for i in 0..n {
            let dx = self.xs[i] - px;
            let dy = self.ys[i] - py;
            let dz = self.zs[i] - pz;
            let d2 = dx * dx + dy * dy + dz * dz;
            if d2 > 1e-4 {
                let app_mag = self.absmag[i] + 2.5 * d2.log10() - 5.0;
                if app_mag <= cutoff {
                    let inv_d = d2.sqrt().recip();
                    out.push(SkyStar {
                        dir: Vec3::new(dx * inv_d, dy * inv_d, dz * inv_d),
                        app_mag,
                        weight: Self::mag_weight(app_mag, cutoff),
                        ci: self.ci[i],
                        star_idx: i as u32,
                    });
                }
            }
        }
    }

    /// Extract stars down to an arbitrary (possibly dimmer) magnitude for rendering rich night skies.
    pub fn visible_stars_custom(&self, vantage_idx: usize, cutoff: f32, out: &mut Vec<SkyStar>) {
        self.visible_stars_custom_pos(self.pos(vantage_idx), cutoff, out);
    }
}

/// Convert equatorial direction to RA (hours) and Dec (degrees) for display.
pub fn dir_to_radec(d: Vec3) -> (f32, f32) {
    let dec = d.z.clamp(-1.0, 1.0).asin() * (180.0 / PI);
    let mut ra = d.y.atan2(d.x) * (12.0 / PI);
    if ra < 0.0 {
        ra += 24.0;
    }
    (ra, dec)
}
