# FCUK — Algorithmic Architecture & Engineering Postmortem

Finding a star system in the Milky Way whose night sky honestly spells an arbitrary word (like `FUCK`, `WTF`, `42`, or two names for a couples chart) turns out to be a surprisingly deep mix of **3D astrophysics, Fourier signal processing, computational geometry, and visual psychophysics**.

This document explains how the engine works end-to-end — and, just as importantly, **all the clever ideas that failed along the way**.

---

## 1. The Astrophysical Data Pipeline (Eliminating Earth-POV Bias)

A naive implementation downloads the Hipparcos/HYG catalog (~109k stars) and starts projecting skies. That immediately fails for an astrophysical reason:

- **Earth-POV selection bias:** HYG is magnitude-limited *from Earth*. Once you move 300 parsecs away, every dim G/K dwarf around your new host star is missing from HYG, while Earth's bright neighbors shrink into a weird distant lump.
- **Unbiased multi-shell Gaia DR3 catalog (`scripts/fetch_gaia.py`):** We query the ESA Gaia DR3 TAP archive with strict astrometric quality (`parallax_over_error > 8`) in **absolute-magnitude shells**:
  - Within `350 pc`: $M_G \le 4.6$ (A/F/G main sequence + giants)
  - `350–800 pc`: $M_G \le 2.2$ (B/A stars & luminous giants)
  - `800–2,200 pc`: $M_G \le -0.5$ (OB associations & supergiants)
- **Bright-star saturation merge:** Gaia saturates below $G \approx 3.5$, losing Sirius, Vega, Betelgeuse, and proper names. We merge 6,182 bright/named HYG stars (including Sol) and deduplicate bright angular overlaps within `0.16°`.
- **True apparent magnitude recomputation:** From any arbitrary 3D position $\mathbf{p} = (x, y, z)$ in parsecs, every star $i$ at $\mathbf{s}_i$ with absolute magnitude $M_i$ gets its real apparent magnitude at $\mathbf{p}$:
  $$m_i(\mathbf{p}) = M_i + 5\log_{10}\!\left(\|\mathbf{s}_i - \mathbf{p}\|\right) - 5$$
- **Compact `FCUK v1` binary format:** Sorted by `absmag` ascending (`20 bytes/star`: `x, y, z, absmag, bv_color`), giving **1,004,792 stars in 20.1 MB** offline and **195,259 stars in 4.1 MB** (`web_stars.bin`) for the browser.

---

## 2. Two-Tier 3D Spatial Acceleration

Recomputing distances to 1,000,000 stars from every vantage point would be $O(N^2) \approx 10^{12}$ operations. Instead we exploit the inverse-square visibility cutoff:

A star with absolute magnitude $M$ can only appear brighter than $m_{\text{cut}}$ inside a sphere of radius:
$$d_{\max}(M) = 10^{\,0.2\,(m_{\text{cut}} + 5 - M)} \text{ pc}$$

Because the catalog is pre-sorted by `absmag` ascending, $d_{\max}$ is monotonically decreasing:
1. **Tier 1 (Luminous stars, $d_{\max} > 85\text{ pc}$):** Scanned linearly in tight SoA arrays (`xs`, `ys`, `zs`, `dmax_sq`).
2. **Tier 2 (Dim stars, $d_{\max} \le 85\text{ pc}$):** Inserted into an $85\text{ pc}$ 3D spatial hash grid. At query time we only visit the $3 \times 3 \times 3 = 27$ neighboring cells — **100% mathematically exact** while skipping >90% of the catalog.

---

## 3. Stage 1 — All-Sky Search via 6-Face Cubemap + Paired 2D FFT NCC

For each candidate vantage star, we need to search the entire $4\pi$ steradian celestial sphere across all positions, multiple angular scales (e.g. `24°`, `32°`), and 12 in-plane rotations (`0°..330°`).

1. **6 Overlapping Gnomonic Cubemap Faces:** Rather than projecting 12 icosahedral faces (2× slower), we project the visible sky onto the 6 faces of a cube with generous overlap (`half_extent = 1.40` tangent units, ~`109°` per face), guaranteeing that even a `40°`-wide word straddling a cube edge appears completely intact on at least one face.
2. **Perceptually Capped Star Splatting:** Each visible star is splatted onto a $64 \times 64$ grid with weight proportional to perceived eye brightness (capped so a single mag `-1` supergiant cannot drown out an entire quadrant).
3. **2-for-1 Real Forward FFT Trick (`unpack_two_real_fft2d`):** To compute **Normalized Cross-Correlation (NCC)**, we need both the face image $I$ and its squared-energy image $I^2$. Because both are real-valued, we pack them into a single complex array $Z = I + i\,I^2$, run **one** specialized flat-twiddle 64×64 radix-2 2D FFT, and algebraically separate $\mathcal{F}\{I\}$ and $\mathcal{F}\{I^2\}$ via conjugate symmetry!
4. **Paired-Template Inverse FFTs:** Similarly, we pair two templates $(T_a, T_b)$ as $T_a + i\,T_b$ in frequency space so a single inverse 2D FFT computes both correlation maps simultaneously (real part = $T_a$, imaginary part = $T_b$).
5. **Local Energy Normalization (Anti-Cluster Gate):** Raw cross-correlation loves dense star clusters (because any mask placed over 100 stars sums to a huge number). Dividing correlation by $\sqrt{E_{\text{local}} + \epsilon}$ (computed via $I^2 \star M_{\text{box}}$) penalizes bright clutter clouds right in Stage 1.

This runs at **~1,100–1,400 vantage stars/sec** across 8 native Rust threads, and **~300–350 stars/sec** on just 2 cores in WebAssembly (`wasm/engine.c`). In **Two-Word Couples Mode**, both words share the exact same 6 forward face FFTs, making dual-word search almost free compared to two separate scans.

---

## 4. Stage 2 — Perceptual Psychophysics & Gabriel-Gestalt Scoring

FFT peaks are only rough hints. Every top Stage-1 peak goes through a strict exact-geometry & human-perception scorer (`src/template.rs`):

1. **Sparse Keypoint Stick-Font (`src/font.rs`):** Real constellations (like Cassiopeia's 5-star `W` or Delphinus) are made of sparse vertices, not dotted lines. Each glyph (`A–Z`, `0–9`) is defined by 3–7 structural keypoints (corners, junctions, curve inflections — e.g. 5-star curved `U` and `C`).
2. **Tight Apparent-Magnitude Window:** Stars are ranked by brightness inside the core word bounding box (`ref_mag` = 2nd brightest star). Candidate constellation stars are strictly capped at `min(ref_mag + 2.05, max_star_mag)` — preventing the scorer from ever "cheating" by linking a mag 5.2 speck to a mag 2.0 beacon.
3. **1-to-1 Greedy Keypoint Matching + Smooth Power-Mean Coverage:** Each keypoint must claim a *distinct* star (no reusing one star for two corners). Letter coverage uses a negative power mean ($p = -1.8$) multiplied by a steep completeness gate $(\text{matched}/\text{total})^3$, so missing even a single corner of an `F` or `K` slashes the score rather than averaging it away.
4. **Per-Letter Handwriting Flex:** Natural star fields rarely align on a rigid monospace grid. Each letter is allowed bounded independent flex ($\Delta x, \Delta y, \text{scale}, \theta$) with a small regularity penalty — matching how human eyes naturally read handwritten letters.
5. **Gabriel-Disk Gestalt Proximity Check:** For every stroke edge $(A, B)$ connecting two matched stars, we inspect the **Gabriel disk** (the open circle whose diameter is segment $AB$). If an unmatched competing bright star sits inside that disk (off the stroke line), human Gestalt proximity grouping breaks (turning an `F` into an `H` or a featureless blob), so the edge is penalized.
6. **Brightness-Gap (`GAP`) & Exclusivity (`PREC`):**
   - `GAP = brightest_clutter_mag - worst_letter_mag`: a **positive `GAP`** means *every single star of the word* is strictly brighter than *every single clutter star* inside the word box!
   - Anti-blob & photobomb penalties punish dense background fields and glaring unmatched intruders.
7. **Intermediate Collinear Star Snapping:** When drawing soft Stellarium-style constellation lines, long strokes automatically snap through collinear intermediate stars along the segment so lines look authentically astronomical.

---

## 5. Stage 3 — Continuous 3D Parallax Spaceship Optimizer + Real-Star Snapping

There are ~1,000,000 luminous catalog stars in our search sphere, but **~50,000,000 real M/K red dwarfs** float in the spaces *between* them. Checking every red dwarf individually is intractable — so instead we treat 3D space as a **continuous optimization problem** (`fly_spaceship_3d`):

1. Take the top $K$ discrete vantage seeds from Stage 1/2 (e.g. `K = 1,000–2,500`).
2. Extract a **local 3D star cone cache** once per seed (all stars within `±40 pc` of the seed that lie in the target sky direction) — usually just 80–250 stars!
3. Run annealed Nelder-Mead / coordinate-descent in **9+ continuous dimensions**: viewpoint `(px, py, pz)` + camera `(ra, dec, roll, scale)` + per-letter handwriting flex, using differential 3D stellar parallax to nudge near stars relative to far stars until every corner snaps cleanly onto the template and clutter stars drift out of the way.
   - This routinely multiplies scores by **5×–15× in milliseconds**!
4. **Snap to a Real Star (`scripts/snap_to_gaia_star.py`):** Query the full **1.8-billion-star** ESA Gaia DR3 archive around the optimal `(px, py, pz)` coordinate to find the closest real cataloged star (typically a genuine M or K dwarf within `0.8–1.5 pc` — small enough that parallax changes are negligible — and re-verify the exact sky from that real star's coordinates!).

---

## 6. What Did Not Work (Dead Ends & Lessons Learned)

Almost every feature above exists because an earlier, simpler approach failed visually when we inspected the actual rendered skies:

1. **Raw Cross-Correlation Without Local Energy Normalization (Cluster-Blob Cheating):**
   - *Failure:* Early searches returned skies that looked like solid star clusters (Orion OB1 / Carina / Double Cluster). Putting an `F` mask over 80 bright stars scores huge raw correlation even though a human sees only a white blob.
   - *Fix:* Normalized Cross-Correlation (NCC) in Stage 1 + `off_star_count` blob penalty + Gabriel-disk Gestalt checks in Stage 2.
2. **Faint Specks Masquerading as Vertices (`Δmag` Too Wide):**
   - *Failure:* Early `F` matches paired a blazing mag 1.8 star with a nearly invisible mag 5.1 speck for the top-right corner — mathematically "matched", visually nonexistent.
   - *Fix:* Anchored cutoff `max_allowed_cut = min(ref_mag + 2.05, max_star_mag)` + steep per-letter magnitude uniformity penalty.
3. **The `vis_limit` Bug Under Bright Stars:**
   - *Failure:* Originally exclusivity only counted clutter stars brighter than `word_worst_mag`. When `FUCK` sat at `mag 2.5`, a massive cloud of mag `2.7–3.4` Orion OB1 cluster stars right behind it went completely unpenalized!
   - *Fix:* Extended ambient clutter inspection down to `min(word_worst_mag + 0.85, 5.75)` and introduced explicit `GAP` scoring.
4. **Hard Early-Return `0.0` Cliffs Killing 3D Optimization:**
   - *Failure:* Returning `0.0` whenever a letter missed a keypoint created a flat zero plateau where 3D parallax descent had zero gradient to climb onto a 20/20 match.
   - *Fix:* Smooth annealed Gaussian $\sigma$ (`0.15 → 0.11 → 0.09`), power-mean coverage ($p = -1.8$), and continuous completeness $(\text{matched}/\text{total})^3$.
5. **4-Corner Boxy `U` and `C`:**
   - *Failure:* A 4-star `U` looks like an empty square/trapezoid to the human eye; an `F` with an extra star on the right looks like an `H`.
   - *Fix:* Curved 5-star `U` and `C` glyphs + Gabriel-disk intrusion checks.
6. **Giant-Frame `brightest_frame_mag` Starvation:**
   - *Failure:* Anchoring the brightness cutoff to the brightest star in the entire `54° × 32°` viewport meant a single unrelated mag `-0.5` star in the corner starved the entire constellation.
   - *Fix:* Anchor `ref_mag` strictly inside the core word bounding box, and apply a smooth separate photobomb penalty for intruders.
7. **12-Face Icosahedral Projection in Stage 1:**
   - *Failure:* Twice the forward/inverse FFT cost of 6 overlapping cubemap faces with no real sensitivity gain.
   - *Fix:* Replaced with 6 overlapping cubemap faces (`half_extent = 1.40`) for an instant **2× speedup**.
8. **Square PSF Halo Clipping on Bright Stars:**
   - *Failure:* Bright stars in early PNG renders showed faint square boxes around their glow halos because the pixel splat radius cut off too early.
   - *Fix:* Expanded halo splat radius to `ceil(halo_sigma * 3.8)` and calibrated star sizes/colors directly against rendered Earth skies of Orion, Big Dipper, Cassiopeia, Delphinus, and the Little Dipper.
9. **The Combinatorial Wall for 4–5+ Letter Words at Mag ≤ 3.0:**
   - *Astrophysical reality:* A normal `30° × 10°` dark-sky strip contains only ~5–7 stars brighter than mag 3.5. Therefore:
     - **1–2 characters (`W`, `FU`, `42`, 5–10 stars):** Genuine **zero-line** Big-Dipper-bright constellations (`mag 1.2–2.6`, `GAP +0.7 to +1.5`) really exist in our galaxy!
     - **3 characters (`LOL`, `WTF`, 12–15 stars):** Clean dark-sky gems (`mag 1.7–3.1`, `GAP +0.5 to +1.5`) exist and read easily with subtle lines.
     - **4 characters (`FUCK`, `LOVE`, 20 stars):** Forcing `≤ 3.5m` pushes every hit into Orion OB1 cluster haze; relaxing to true Bortle-1 dark sky (`mag 2.6–4.5`) finds clean, positive-`GAP`, 20/20 real-star constellations that lock right in with subtle 25–32% Stellarium-style tapered lines (comparable to Hercules, Leo, or Pisces on Earth).
     - **5+ characters (`HELLO`, 26+ stars):** Exponentially scarce in a single contiguous strip — which is why **Two-Word Couples Mode** searches two separate sky directions from the *same* host star instead!
