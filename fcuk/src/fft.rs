use std::f32::consts::PI;

#[derive(Clone, Copy, Debug, Default)]
pub struct C32 {
    pub re: f32,
    pub im: f32,
}

impl C32 {
    #[inline(always)]
    pub const fn new(re: f32, im: f32) -> Self {
        Self { re, im }
    }

    #[inline(always)]
    pub fn add(self, o: Self) -> Self {
        Self::new(self.re + o.re, self.im + o.im)
    }

    #[inline(always)]
    pub fn sub(self, o: Self) -> Self {
        Self::new(self.re - o.re, self.im - o.im)
    }

    #[inline(always)]
    pub fn mul(self, o: Self) -> Self {
        Self::new(
            self.re * o.re - self.im * o.im,
            self.re * o.im + self.im * o.re,
        )
    }

    #[inline(always)]
    pub fn mul_conj(self, o: Self) -> Self {
        Self::new(
            self.re * o.re + self.im * o.im,
            self.im * o.re - self.re * o.im,
        )
    }
}

/// Fast, cache-friendly radix-2 2D FFT for 64x64 grids with flat precomputed twiddle tables
/// and blocked transpose for contiguous column passes.
pub struct FftPlan {
    pub n: usize,
    bitrev: [usize; 64],
    /// Flat twiddle factors for stages len=2, 4, 8, 16, 32, 64 (1+2+4+8+16+32 = 63 entries).
    tw_fwd: [C32; 64],
    tw_inv: [C32; 64],
}

impl FftPlan {
    pub fn new(n: usize) -> Self {
        assert_eq!(n, 64, "Fast FftPlan is specialized for N=64");
        let mut bitrev = [0usize; 64];
        for i in 0..64 {
            bitrev[i] = i.reverse_bits() >> (usize::BITS as usize - 6);
        }

        let mut tw_fwd = [C32::default(); 64];
        let mut tw_inv = [C32::default(); 64];
        let mut off = 0;
        let mut len = 2;
        while len <= 64 {
            let half = len / 2;
            let step = -2.0 * PI / (len as f32);
            for k in 0..half {
                let ang = step * (k as f32);
                let (s, c) = ang.sin_cos();
                tw_fwd[off + k] = C32::new(c, s);
                tw_inv[off + k] = C32::new(c, -s);
            }
            off += half;
            len <<= 1;
        }

        Self {
            n,
            bitrev,
            tw_fwd,
            tw_inv,
        }
    }

    #[inline(always)]
    fn fft_64(&self, data: &mut [C32], inverse: bool) {
        // Bit-reversal permutation
        for i in 0..64 {
            let j = self.bitrev[i];
            if i < j {
                data.swap(i, j);
            }
        }

        // Stage 1 (len = 2, twiddle = (1, 0)): no complex multiply needed!
        let mut start = 0;
        while start < 64 {
            let u = data[start];
            let v = data[start + 1];
            data[start] = u.add(v);
            data[start + 1] = u.sub(v);
            start += 2;
        }

        // Stage 2 (len = 4, twiddles = (1,0) and (0, ±1)): pure add/sub, no multiply!
        let sign = if inverse { 1.0_f32 } else { -1.0_f32 };
        let mut start = 0;
        while start < 64 {
            let u0 = data[start];
            let v0 = data[start + 2];
            data[start] = u0.add(v0);
            data[start + 2] = u0.sub(v0);

            let u1 = data[start + 1];
            let raw = data[start + 3];
            // raw * (0, sign) = (-raw.im * sign, raw.re * sign)
            let v1 = C32::new(-raw.im * sign, raw.re * sign);
            data[start + 1] = u1.add(v1);
            data[start + 3] = u1.sub(v1);
            start += 4;
        }

        // Stages 3..6 (len = 8, 16, 32, 64)
        let tw = if inverse { &self.tw_inv } else { &self.tw_fwd };
        let mut off = 3; // skip 1 + 2
        let mut len = 8;
        while len <= 64 {
            let half = len >> 1;
            let tw_stage = &tw[off..off + half];
            let mut s = 0;
            while s < 64 {
                for k in 0..half {
                    let u = data[s + k];
                    let v = data[s + k + half].mul(tw_stage[k]);
                    data[s + k] = u.add(v);
                    data[s + k + half] = u.sub(v);
                }
                s += len;
            }
            off += half;
            len <<= 1;
        }

        if inverse {
            const INV_64: f32 = 1.0 / 64.0;
            for c in data.iter_mut() {
                c.re *= INV_64;
                c.im *= INV_64;
            }
        }
    }

    /// 2D 64x64 FFT using in-place 8x8 blocked transpose so both passes run on contiguous L1 rows!
    pub fn fft_2d(&self, grid: &mut [C32], _scratch: &mut [C32], inverse: bool) {
        for r in 0..64 {
            self.fft_64(&mut grid[r * 64..(r + 1) * 64], inverse);
        }
        transpose_64x64(grid);
        for r in 0..64 {
            self.fft_64(&mut grid[r * 64..(r + 1) * 64], inverse);
        }
        transpose_64x64(grid);
    }
}

#[inline]
fn transpose_64x64(grid: &mut [C32]) {
    // 8x8 tile transpose stays entirely inside L1 cache
    for br in (0..64).step_by(8) {
        // Diagonal block
        for r in br..(br + 8) {
            for c in (r + 1)..(br + 8) {
                grid.swap(r * 64 + c, c * 64 + r);
            }
        }
        // Off-diagonal blocks
        for bc in ((br + 8)..64).step_by(8) {
            for r in 0..8 {
                let rr = br + r;
                for c in 0..8 {
                    let cc = bc + c;
                    grid.swap(rr * 64 + cc, cc * 64 + rr);
                }
            }
        }
    }
}

/// Unpack FFT of two real signals packed as `z = a + i*b` into `F(a)` and `F(b)` on a 64x64 2D grid!
/// Uses conjugate symmetry: F(a)[k] = 0.5*(Z[k] + conj(Z[-k])), F(b)[k] = -0.5i*(Z[k] - conj(Z[-k])).
pub fn unpack_two_real_fft2d(z: &[C32], out_a: &mut [C32], out_b: &mut [C32]) {
    for y in 0..64 {
        let ny = (64 - y) & 63;
        let row = y * 64;
        let nrow = ny * 64;
        for x in 0..64 {
            let nx = (64 - x) & 63;
            let zk = z[row + x];
            let znk = z[nrow + nx];
            // conj(znk) = (znk.re, -znk.im)
            out_a[row + x] = C32::new(0.5 * (zk.re + znk.re), 0.5 * (zk.im - znk.im));
            out_b[row + x] = C32::new(0.5 * (zk.im + znk.im), 0.5 * (znk.re - zk.re));
        }
    }
}
