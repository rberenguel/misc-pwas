/*
 * fcuk WebAssembly Search & 3D Parallax Engine (C11 -> Emscripten WASM -O3)
 *
 * Ports our battle-tested Rust constellation engine directly to browser Web Workers:
 * - 2-tier 3D spatial hash grid for fast visibility scans across ~200k Gaia DR3 + HYG stars
 * - 6 overlapping cubemap faces x 64x64 blocked-transpose radix-2 2D FFT
 * - Packed (face + i*face^2) forward FFT + paired-template inverse FFT for NCC
 * - Gabriel-disk Gestalt proximity + curved keypoints + brightness-gap exact scorer
 * - Single-word AND two-word ("same sky") couples mode sharing the 6 face FFTs
 * - Continuous 3D parallax spaceship optimizer (`fcuk_fly3d_seed`)
 */

#include <math.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <emscripten/emscripten.h>

#define PI_F 3.14159265358979323846f
#define TWO_PI_F 6.28318530717958647692f
#define GRID_N 64
#define GRID_NN (GRID_N * GRID_N)
#define FACE_HALF_EXTENT 1.40f
#define MAX_LETTERS 12
#define MAX_VARS 4
#define MAX_SEGS 384
#define MAX_KPS 384
#define MAX_TEMPLATES 48
#define MAX_SCALES 4
#define MAX_VISIBLE 8192
#define MAX_LOCAL 256
#define HASH_BUCKETS 32768
#define HASH_MASK (HASH_BUCKETS - 1)

typedef struct { float x, y, z; } Vec3;
typedef struct { float re, im; } C32;
typedef struct { Vec3 f, r, u; } Basis;

static inline float v3_dot(Vec3 a, Vec3 b) { return a.x*b.x + a.y*b.y + a.z*b.z; }
static inline Vec3 v3_add(Vec3 a, Vec3 b) { Vec3 o = {a.x+b.x, a.y+b.y, a.z+b.z}; return o; }
static inline Vec3 v3_sub(Vec3 a, Vec3 b) { Vec3 o = {a.x-b.x, a.y-b.y, a.z-b.z}; return o; }
static inline Vec3 v3_scale(Vec3 a, float s) { Vec3 o = {a.x*s, a.y*s, a.z*s}; return o; }
static inline Vec3 v3_cross(Vec3 a, Vec3 b) {
    Vec3 o = {a.y*b.z - a.z*b.y, a.z*b.x - a.x*b.z, a.x*b.y - a.y*b.x};
    return o;
}
static inline float v3_len2(Vec3 a) { return v3_dot(a, a); }
static inline float v3_len(Vec3 a) { return sqrtf(v3_len2(a)); }
static inline Vec3 v3_norm(Vec3 a) {
    float l = v3_len(a);
    if (l > 1e-12f) return v3_scale(a, 1.0f / l);
    Vec3 z = {0.0f, 0.0f, 1.0f};
    return z;
}

static Basis basis_from_dir_roll(Vec3 fwd, float roll) {
    Vec3 f = v3_norm(fwd);
    Vec3 ref = (fabsf(f.z) < 0.9f) ? (Vec3){0.0f, 0.0f, 1.0f} : (Vec3){0.0f, 1.0f, 0.0f};
    Vec3 r0 = v3_norm(v3_cross(f, ref));
    Vec3 u0 = v3_norm(v3_cross(r0, f));
    float s = sinf(roll), c = cosf(roll);
    Basis b;
    b.f = f;
    b.r = v3_add(v3_scale(r0, c), v3_scale(u0, s));
    b.u = v3_sub(v3_scale(u0, c), v3_scale(r0, s));
    return b;
}

static inline int basis_project(const Basis* b, Vec3 dir, float* out_u, float* out_v) {
    float z = v3_dot(dir, b->f);
    if (z <= 0.15f) return 0;
    float iz = 1.0f / z;
    *out_u = v3_dot(dir, b->r) * iz;
    *out_v = v3_dot(dir, b->u) * iz;
    return 1;
}

static inline Vec3 basis_unproject(const Basis* b, float u, float v) {
    return v3_norm(v3_add(v3_add(b->f, v3_scale(b->r, u)), v3_scale(b->u, v)));
}

/* ======================== 64x64 FAST FFT ======================== */

static int g_bitrev[GRID_N];
static C32 g_tw_fwd[GRID_N];
static C32 g_tw_inv[GRID_N];
static int g_fft_ready = 0;

static void init_fft_tables(void) {
    if (g_fft_ready) return;
    for (int i = 0; i < 64; i++) {
        int r = 0, x = i;
        for (int b = 0; b < 6; b++) { r = (r << 1) | (x & 1); x >>= 1; }
        g_bitrev[i] = r;
    }
    int off = 0;
    for (int len = 2; len <= 64; len <<= 1) {
        int half = len >> 1;
        float step = -TWO_PI_F / (float)len;
        for (int k = 0; k < half; k++) {
            float ang = step * (float)k;
            float s = sinf(ang), c = cosf(ang);
            g_tw_fwd[off + k].re = c;  g_tw_fwd[off + k].im = s;
            g_tw_inv[off + k].re = c;  g_tw_inv[off + k].im = -s;
        }
        off += half;
    }
    g_fft_ready = 1;
}

static void fft_64(C32* d, int inverse) {
    for (int i = 0; i < 64; i++) {
        int j = g_bitrev[i];
        if (i < j) { C32 t = d[i]; d[i] = d[j]; d[j] = t; }
    }
    for (int s = 0; s < 64; s += 2) {
        C32 u = d[s], v = d[s+1];
        d[s].re = u.re + v.re; d[s].im = u.im + v.im;
        d[s+1].re = u.re - v.re; d[s+1].im = u.im - v.im;
    }
    float sign = inverse ? 1.0f : -1.0f;
    for (int s = 0; s < 64; s += 4) {
        C32 u0 = d[s], v0 = d[s+2];
        d[s].re = u0.re + v0.re; d[s].im = u0.im + v0.im;
        d[s+2].re = u0.re - v0.re; d[s+2].im = u0.im - v0.im;

        C32 u1 = d[s+1], raw = d[s+3];
        float vr = -raw.im * sign, vi = raw.re * sign;
        d[s+1].re = u1.re + vr; d[s+1].im = u1.im + vi;
        d[s+3].re = u1.re - vr; d[s+3].im = u1.im - vi;
    }
    const C32* tw = inverse ? g_tw_inv : g_tw_fwd;
    int off = 3;
    for (int len = 8; len <= 64; len <<= 1) {
        int half = len >> 1;
        const C32* tws = tw + off;
        for (int s = 0; s < 64; s += len) {
            for (int k = 0; k < half; k++) {
                C32 u = d[s + k];
                C32 r = d[s + k + half];
                C32 w = tws[k];
                float vr = r.re * w.re - r.im * w.im;
                float vi = r.re * w.im + r.im * w.re;
                d[s + k].re = u.re + vr;
                d[s + k].im = u.im + vi;
                d[s + k + half].re = u.re - vr;
                d[s + k + half].im = u.im - vi;
            }
        }
        off += half;
    }
    if (inverse) {
        const float inv64 = 1.0f / 64.0f;
        for (int i = 0; i < 64; i++) { d[i].re *= inv64; d[i].im *= inv64; }
    }
}

static void transpose_64x64(C32* g) {
    for (int br = 0; br < 64; br += 8) {
        for (int r = br; r < br + 8; r++) {
            for (int c = r + 1; c < br + 8; c++) {
                C32 t = g[r*64 + c]; g[r*64 + c] = g[c*64 + r]; g[c*64 + r] = t;
            }
        }
        for (int bc = br + 8; bc < 64; bc += 8) {
            for (int r = 0; r < 8; r++) {
                int rr = br + r;
                for (int c = 0; c < 8; c++) {
                    int cc = bc + c;
                    C32 t = g[rr*64 + cc]; g[rr*64 + cc] = g[cc*64 + rr]; g[cc*64 + rr] = t;
                }
            }
        }
    }
}

static void fft_2d_64(C32* g, int inverse) {
    for (int r = 0; r < 64; r++) fft_64(g + r * 64, inverse);
    transpose_64x64(g);
    for (int r = 0; r < 64; r++) fft_64(g + r * 64, inverse);
    transpose_64x64(g);
}

static void unpack_two_real_fft2d(const C32* z, C32* out_a, C32* out_b) {
    for (int y = 0; y < 64; y++) {
        int ny = (64 - y) & 63;
        int row = y * 64, nrow = ny * 64;
        for (int x = 0; x < 64; x++) {
            int nx = (64 - x) & 63;
            C32 zk = z[row + x], znk = z[nrow + nx];
            out_a[row + x].re = 0.5f * (zk.re + znk.re);
            out_a[row + x].im = 0.5f * (zk.im - znk.im);
            out_b[row + x].re = 0.5f * (zk.im + znk.im);
            out_b[row + x].im = 0.5f * (znk.re - zk.re);
        }
    }
}

/* ======================== CATALOG + 2-TIER SPATIAL GRID ======================== */

static int g_star_count = 0;
static float* g_xs = NULL;
static float* g_ys = NULL;
static float* g_zs = NULL;
static float* g_absmag = NULL;
static float* g_ci = NULL;
static float* g_dmax_sq = NULL;
static float g_mag_cutoff = 5.45f;
static int g_luminous_split = 0;
static float g_grid_cell = 85.0f;

/* Chained spatial hash table (no per-cell malloc!) */
static int g_cell_head[HASH_BUCKETS];
static int* g_cell_next = NULL;
static int* g_cell_cx = NULL;
static int* g_cell_cy = NULL;
static int* g_cell_cz = NULL;

static int* g_ordered_vantage = NULL;
static int g_ordered_count = 0;

static inline uint32_t hash_cell(int cx, int cy, int cz) {
    uint32_t h = (uint32_t)(cx * 73856093) ^ (uint32_t)(cy * 19349663) ^ (uint32_t)(cz * 83492791);
    return h & HASH_MASK;
}

static int gcd_int(int a, int b) {
    while (b) { int t = a % b; a = b; b = t; }
    return a;
}

EMSCRIPTEN_KEEPALIVE
int fcuk_init_catalog(const uint8_t* bytes, int byte_len, float mag_cutoff) {
    init_fft_tables();
    if (byte_len < 16) return -1;
    if (bytes[0] != 'F' || bytes[1] != 'C' || bytes[2] != 'U' || bytes[3] != 'K') return -2;

    uint32_t count = 0;
    memcpy(&count, bytes + 8, 4);
    if ((int)(16 + count * 20) > byte_len) return -3;

    free(g_xs); free(g_ys); free(g_zs); free(g_absmag); free(g_ci); free(g_dmax_sq);
    free(g_cell_next); free(g_cell_cx); free(g_cell_cy); free(g_cell_cz);
    free(g_ordered_vantage);

    g_star_count = (int)count;
    g_mag_cutoff = mag_cutoff;
    g_xs = (float*)malloc(count * sizeof(float));
    g_ys = (float*)malloc(count * sizeof(float));
    g_zs = (float*)malloc(count * sizeof(float));
    g_absmag = (float*)malloc(count * sizeof(float));
    g_ci = (float*)malloc(count * sizeof(float));
    g_dmax_sq = (float*)malloc(count * sizeof(float));
    g_cell_next = (int*)malloc(count * sizeof(int));
    g_cell_cx = (int*)malloc(count * sizeof(int));
    g_cell_cy = (int*)malloc(count * sizeof(int));
    g_cell_cz = (int*)malloc(count * sizeof(int));

    for (int b = 0; b < HASH_BUCKETS; b++) g_cell_head[b] = -1;

    float cell_sq = g_grid_cell * g_grid_cell;
    float inv_cell = 1.0f / g_grid_cell;
    g_luminous_split = g_star_count;

    for (int i = 0; i < g_star_count; i++) {
        const uint8_t* rec = bytes + 16 + i * 20;
        float x, y, z, m, ci;
        memcpy(&x, rec + 0, 4);
        memcpy(&y, rec + 4, 4);
        memcpy(&z, rec + 8, 4);
        memcpy(&m, rec + 12, 4);
        memcpy(&ci, rec + 16, 4);
        g_xs[i] = x; g_ys[i] = y; g_zs[i] = z; g_absmag[i] = m; g_ci[i] = ci;

        double expv = 0.4 * (double)(mag_cutoff + 5.0f - m);
        float dm2 = (expv > 30.0) ? 1e30f : (float)pow(10.0, expv);
        g_dmax_sq[i] = dm2;
        if (g_luminous_split == g_star_count && dm2 <= cell_sq) {
            g_luminous_split = i;
        }
    }

    for (int i = g_luminous_split; i < g_star_count; i++) {
        int cx = (int)floorf(g_xs[i] * inv_cell);
        int cy = (int)floorf(g_ys[i] * inv_cell);
        int cz = (int)floorf(g_zs[i] * inv_cell);
        g_cell_cx[i] = cx; g_cell_cy[i] = cy; g_cell_cz[i] = cz;
        uint32_t h = hash_cell(cx, cy, cz);
        g_cell_next[i] = g_cell_head[h];
        g_cell_head[h] = i;
    }

    /* Precompute golden-stride permutation of stars within 550 pc for diverse streaming */
    g_ordered_vantage = (int*)malloc(g_star_count * sizeof(int));
    int* cands = (int*)malloc(g_star_count * sizeof(int));
    int n_c = 0;
    for (int i = 0; i < g_star_count; i++) {
        float d2 = g_xs[i]*g_xs[i] + g_ys[i]*g_ys[i] + g_zs[i]*g_zs[i];
        if (d2 <= 550.0f * 550.0f) cands[n_c++] = i;
    }
    g_ordered_count = n_c;
    if (n_c > 0) {
        int stride = ((int)((double)n_c * 0.61803398875)) | 1;
        while (gcd_int(stride, n_c) != 1) stride += 2;
        int idx = 0;
        for (int i = 0; i < n_c; i++) {
            g_ordered_vantage[i] = cands[idx];
            idx = (idx + stride) % n_c;
        }
    }
    free(cands);
    return g_ordered_count;
}

typedef struct {
    Vec3 dir;
    float app_mag;
    float ci;
    int star_idx;
} SkyStar;

static SkyStar g_vis[MAX_VISIBLE];

static int visible_from_pos(Vec3 pos, float cutoff, SkyStar* out, int max_out) {
    int cnt = 0;
    float px = pos.x, py = pos.y, pz = pos.z;
    float scale = (cutoff == g_mag_cutoff) ? 1.0f : (float)pow(10.0, 0.4 * (double)(cutoff - g_mag_cutoff));

    for (int i = 0; i < g_luminous_split; i++) {
        float dx = g_xs[i] - px, dy = g_ys[i] - py, dz = g_zs[i] - pz;
        float d2 = dx*dx + dy*dy + dz*dz;
        if (d2 <= g_dmax_sq[i] * scale && d2 > 1e-4f) {
            float app_mag = g_absmag[i] + 2.5f * log10f(d2) - 5.0f;
            if (app_mag <= cutoff && cnt < max_out) {
                float inv_d = 1.0f / sqrtf(d2);
                out[cnt].dir.x = dx * inv_d;
                out[cnt].dir.y = dy * inv_d;
                out[cnt].dir.z = dz * inv_d;
                out[cnt].app_mag = app_mag;
                out[cnt].ci = g_ci[i];
                out[cnt].star_idx = i;
                cnt++;
            }
        }
    }

    if (g_luminous_split < g_star_count) {
        float inv_cell = 1.0f / g_grid_cell;
        int cx0 = (int)floorf(px * inv_cell);
        int cy0 = (int)floorf(py * inv_cell);
        int cz0 = (int)floorf(pz * inv_cell);
        for (int dzc = -1; dzc <= 1; dzc++) {
            for (int dyc = -1; dyc <= 1; dyc++) {
                for (int dxc = -1; dxc <= 1; dxc++) {
                    int cx = cx0 + dxc, cy = cy0 + dyc, cz = cz0 + dzc;
                    uint32_t h = hash_cell(cx, cy, cz);
                    for (int i = g_cell_head[h]; i != -1; i = g_cell_next[i]) {
                        if (g_cell_cx[i] != cx || g_cell_cy[i] != cy || g_cell_cz[i] != cz) continue;
                        float dx = g_xs[i] - px, dy = g_ys[i] - py, dz = g_zs[i] - pz;
                        float d2 = dx*dx + dy*dy + dz*dz;
                        if (d2 <= g_dmax_sq[i] * scale && d2 > 1e-4f) {
                            float app_mag = g_absmag[i] + 2.5f * log10f(d2) - 5.0f;
                            if (app_mag <= cutoff && cnt < max_out) {
                                float inv_d = 1.0f / sqrtf(d2);
                                out[cnt].dir.x = dx * inv_d;
                                out[cnt].dir.y = dy * inv_d;
                                out[cnt].dir.z = dz * inv_d;
                                out[cnt].app_mag = app_mag;
                                out[cnt].ci = g_ci[i];
                                out[cnt].star_idx = i;
                                cnt++;
                            }
                        }
                    }
                }
            }
        }
    }
    return cnt;
}

/* ======================== WORD LAYOUT & TEMPLATE BANK (2 SLOTS!) ======================== */

typedef struct { float x0, y0, x1, y1; int letter_idx; int var_idx; } Seg;
typedef struct { float x, y; int letter_idx; int var_idx; } Kp;

typedef struct {
    int active;
    float width;
    int n_letters;
    int n_segs;
    int n_kps;
    int primary_kps;
    Seg segs[MAX_SEGS];
    Kp kps[MAX_KPS];
    int letter_n_vars[MAX_LETTERS];
    int var_kp_start[MAX_LETTERS][MAX_VARS];
    int var_kp_count[MAX_LETTERS][MAX_VARS];
    int var_seg_start[MAX_LETTERS][MAX_VARS];
    int var_seg_count[MAX_LETTERS][MAX_VARS];
    float lx_min[MAX_LETTERS], lx_max[MAX_LETTERS], ly_min[MAX_LETTERS], ly_max[MAX_LETTERS];

    int n_scales;
    int n_templates;
    float tpl_roll[MAX_TEMPLATES];
    float tpl_h[MAX_TEMPLATES];
    int tpl_scale_idx[MAX_TEMPLATES];
    C32 tpl_fft[MAX_TEMPLATES][GRID_NN];
    C32 energy_fft[MAX_SCALES][GRID_NN];
} WordSlot;

static WordSlot g_slots[2];

static inline float seg_dist_sq(const Seg* s, float px, float py) {
    float vx = s->x1 - s->x0, vy = s->y1 - s->y0;
    float wx = px - s->x0, wy = py - s->y0;
    float c1 = vx*wx + vy*wy;
    if (c1 <= 0.0f) return wx*wx + wy*wy;
    float c2 = vx*vx + vy*vy;
    if (c2 <= c1) { float dx = px - s->x1, dy = py - s->y1; return dx*dx + dy*dy; }
    float t = c1 / c2;
    float dx = px - (s->x0 + t*vx), dy = py - (s->y0 + t*vy);
    return dx*dx + dy*dy;
}

static float min_dist_word(const WordSlot* w, float x, float y) {
    float best = 1e30f;
    /* Keep Stage 1 FFT razor-sharp on multi-letter words by anchoring to primary strokes
       (all allographs are still evaluated at full precision in Stage 2!); on 1-2 char words
       like "42", blend alt topologies into Stage 1 as well. */
    int primary_only = (w->n_letters >= 3);
    for (int i = 0; i < w->n_segs; i++) {
        if (primary_only && w->segs[i].var_idx != 0) continue;
        float d2 = seg_dist_sq(&w->segs[i], x, y);
        if (d2 < best) best = d2;
    }
    return sqrtf(best);
}

EMSCRIPTEN_KEEPALIVE
void fcuk_set_word(
    int slot_idx,
    const float* segs_flat, int n_segs,      /* 5 floats per seg: x0,y0,x1,y1,letter_idx */
    const float* kps_flat, int n_kps,        /* 3 floats per kp:  x,y,letter_idx */
    const float* lbounds, int n_letters,     /* 4 floats per letter: xmin,xmax,ymin,ymax */
    float word_width,
    const float* scales_deg, int n_scales,
    int n_rotations
) {
    init_fft_tables();
    if (slot_idx < 0 || slot_idx > 1) return;
    WordSlot* ws = &g_slots[slot_idx];
    memset(ws, 0, sizeof(WordSlot));
    if (n_letters <= 0 || n_segs <= 0 || n_kps <= 0) return;
    if (n_letters > MAX_LETTERS) n_letters = MAX_LETTERS;
    if (n_segs > MAX_SEGS) n_segs = MAX_SEGS;
    if (n_kps > MAX_KPS) n_kps = MAX_KPS;
    if (n_scales > MAX_SCALES) n_scales = MAX_SCALES;

    ws->active = 1;
    ws->width = word_width;
    ws->n_letters = n_letters;
    ws->n_segs = n_segs;
    ws->n_kps = n_kps;
    ws->n_scales = n_scales;

    for (int l = 0; l < n_letters; l++) {
        ws->lx_min[l] = lbounds[l*4 + 0];
        ws->lx_max[l] = lbounds[l*4 + 1];
        ws->ly_min[l] = lbounds[l*4 + 2];
        ws->ly_max[l] = lbounds[l*4 + 3];
        ws->letter_n_vars[l] = 0;
        for (int v = 0; v < MAX_VARS; v++) {
            ws->var_kp_start[l][v] = -1;
            ws->var_kp_count[l][v] = 0;
            ws->var_seg_start[l][v] = -1;
            ws->var_seg_count[l][v] = 0;
        }
    }
    for (int i = 0; i < n_segs; i++) {
        int code = (int)segs_flat[i*5 + 4];
        int li = code >> 2;
        int vi = code & 3;
        ws->segs[i].x0 = segs_flat[i*5 + 0];
        ws->segs[i].y0 = segs_flat[i*5 + 1];
        ws->segs[i].x1 = segs_flat[i*5 + 2];
        ws->segs[i].y1 = segs_flat[i*5 + 3];
        ws->segs[i].letter_idx = li;
        ws->segs[i].var_idx = vi;
        if (li >= 0 && li < n_letters && vi >= 0 && vi < MAX_VARS) {
            if (ws->var_seg_start[li][vi] < 0) ws->var_seg_start[li][vi] = i;
            ws->var_seg_count[li][vi]++;
            if (vi + 1 > ws->letter_n_vars[li]) ws->letter_n_vars[li] = vi + 1;
        }
    }
    for (int i = 0; i < n_kps; i++) {
        int code = (int)kps_flat[i*3 + 2];
        int li = code >> 2;
        int vi = code & 3;
        ws->kps[i].x = kps_flat[i*3 + 0];
        ws->kps[i].y = kps_flat[i*3 + 1];
        ws->kps[i].letter_idx = li;
        ws->kps[i].var_idx = vi;
        if (li >= 0 && li < n_letters && vi >= 0 && vi < MAX_VARS) {
            if (ws->var_kp_start[li][vi] < 0) ws->var_kp_start[li][vi] = i;
            ws->var_kp_count[li][vi]++;
            if (vi + 1 > ws->letter_n_vars[li]) ws->letter_n_vars[li] = vi + 1;
        }
    }
    ws->primary_kps = 0;
    for (int l = 0; l < n_letters; l++) {
        ws->primary_kps += ws->var_kp_count[l][0];
    }

    float pixel_tan = (2.0f * FACE_HALF_EXTENT) / (float)GRID_N;
    static float pos_vals[GRID_NN];
    static float neg_vals[GRID_NN];
    int t_idx = 0;

    for (int si = 0; si < n_scales; si++) {
        float word_w_rad = scales_deg[si] * (PI_F / 180.0f);
        float h_rad = word_w_rad / (word_width > 0.5f ? word_width : 0.5f);

        /* Isotropic energy mask for NCC */
        float radius_tan = 0.5f * hypotf(word_w_rad, h_rad) * 1.15f;
        float inv_2r2 = 1.0f / (2.0f * (radius_tan * 0.65f) * (radius_tan * 0.65f));
        float env_sum = 0.0f;
        for (int iy = -32; iy < 32; iy++) {
            for (int ix = -32; ix < 32; ix++) {
                float tx = (float)ix * pixel_tan, ty = (float)iy * pixel_tan;
                float v = expf(-(tx*tx + ty*ty) * inv_2r2);
                int gx = (ix + 64) & 63, gy = (iy + 64) & 63;
                ws->energy_fft[si][gy*64 + gx].re = v;
                ws->energy_fft[si][gy*64 + gx].im = 0.0f;
                env_sum += v;
            }
        }
        float inv_es = 1.0f / (env_sum > 1e-6f ? env_sum : 1e-6f);
        for (int i = 0; i < GRID_NN; i++) ws->energy_fft[si][i].re *= inv_es;
        fft_2d_64(ws->energy_fft[si], 0);

        for (int ri = 0; ri < n_rotations && t_idx < MAX_TEMPLATES; ri++) {
            float roll = (float)ri * (TWO_PI_F / (float)n_rotations);
            float sr = sinf(roll), cr = cosf(roll);
            float margin_x = word_width * 0.5f + 0.42f;
            float margin_y = 0.5f + 0.42f;

            float s_min = (pixel_tan / h_rad) * 0.85f;
            float sigma_pos = (0.14f > s_min) ? 0.14f : s_min;
            float inv_2sig2 = 1.0f / (2.0f * sigma_pos * sigma_pos);
            float neg_start = sigma_pos * 1.35f;
            float neg_width = sigma_pos * 1.45f;

            memset(pos_vals, 0, sizeof(pos_vals));
            memset(neg_vals, 0, sizeof(neg_vals));
            float pos_sum = 0.0f, neg_sum = 0.0f;

            for (int iy = -32; iy < 32; iy++) {
                for (int ix = -32; ix < 32; ix++) {
                    float tx = (float)ix * pixel_tan, ty = (float)iy * pixel_tan;
                    float lx = (tx * cr + ty * sr) / h_rad;
                    float ly = (-tx * sr + ty * cr) / h_rad;
                    if (fabsf(lx) > margin_x || fabsf(ly) > margin_y) continue;
                    float d = min_dist_word(ws, lx, ly);
                    float p = expf(-d*d * inv_2sig2);
                    float nv = 0.0f;
                    if (d > neg_start) {
                        float u = (d - neg_start) / neg_width; if (u > 1.0f) u = 1.0f;
                        float bx = (margin_x - fabsf(lx)) / 0.25f; if (bx < 0.0f) bx = 0.0f; else if (bx > 1.0f) bx = 1.0f;
                        float by = (margin_y - fabsf(ly)) / 0.25f; if (by < 0.0f) by = 0.0f; else if (by > 1.0f) by = 1.0f;
                        nv = u * bx * by;
                    }
                    int gx = (ix + 64) & 63, gy = (iy + 64) & 63;
                    int idx = gy * 64 + gx;
                    pos_vals[idx] = p; neg_vals[idx] = nv;
                    pos_sum += p; neg_sum += nv;
                }
            }
            float neg_scale = (neg_sum > 1e-6f) ? (pos_sum / neg_sum) * 1.06f : 0.0f;
            float norm_sq = 0.0f;
            for (int i = 0; i < GRID_NN; i++) {
                float v = pos_vals[i] - neg_scale * neg_vals[i];
                norm_sq += v * v;
                ws->tpl_fft[t_idx][i].re = v;
                ws->tpl_fft[t_idx][i].im = 0.0f;
            }
            float inv_n = 1.0f / (sqrtf(norm_sq) > 1e-6f ? sqrtf(norm_sq) : 1e-6f);
            for (int i = 0; i < GRID_NN; i++) ws->tpl_fft[t_idx][i].re *= inv_n;
            fft_2d_64(ws->tpl_fft[t_idx], 0);
            ws->tpl_roll[t_idx] = roll;
            ws->tpl_h[t_idx] = h_rad;
            ws->tpl_scale_idx[t_idx] = si;
            t_idx++;
        }
    }
    ws->n_templates = t_idx;
}

/* ======================== STAGE 2: EXACT GESTALT + BRIGHTNESS-GAP SCORER ======================== */

typedef struct { float dx, dy, scale, angle; } Flex;

typedef struct {
    float total;
    float min_letter;
    float precision;
    float bg_gap;
    float best_mag;
    float worst_mag;
    int matched_v;
    int total_v;
    Vec3 dir;
    float roll;
    float h_rad;
    Flex flex[MAX_LETTERS];
} ExactScore;

typedef struct { float lx, ly, mag; int sky_idx; } LocalStar;

static inline float eye_flux(float mag, float ref_mag) {
    float v = powf(10.0f, -0.30f * (mag - ref_mag));
    if (v < 0.015f) v = 0.015f;
    if (v > 4.5f) v = 4.5f;
    return v;
}

static void sort_local_by_mag(LocalStar* arr, int n) {
    /* Insertion sort is super fast for n <= 128! */
    for (int i = 1; i < n; i++) {
        LocalStar key = arr[i];
        int j = i - 1;
        while (j >= 0 && arr[j].mag > key.mag) {
            arr[j + 1] = arr[j];
            j--;
        }
        arr[j + 1] = key;
    }
}

static ExactScore eval_at_cutoff(
    const WordSlot* ws,
    const LocalStar* local, int n_local,
    int active_len, float ref_mag,
    Vec3 center_dir, float roll, float h_rad,
    float sigma, const Flex* flexes
) {
    ExactScore out;
    memset(&out, 0, sizeof(out));
    out.dir = center_dir; out.roll = roll; out.h_rad = h_rad;
    out.best_mag = 9.9f; out.worst_mag = 9.9f; out.bg_gap = -9.9f;
    if (flexes) memcpy(out.flex, flexes, ws->n_letters * sizeof(Flex));
    else for (int l = 0; l < ws->n_letters; l++) { out.flex[l].scale = 1.0f; }

    float half_w = ws->width * 0.5f;
    float max_kp_dist = sigma * 2.8f; if (max_kp_dist < 0.24f) max_kp_dist = 0.24f;
    float max_kp_dist2 = max_kp_dist * max_kp_dist;
    float inv_2sig2 = 1.0f / (2.0f * sigma * sigma);
    float on_thresh = sigma * 1.45f; if (on_thresh < 0.11f) on_thresh = 0.11f; else if (on_thresh > 0.17f) on_thresh = 0.17f;
    float clut_thresh = on_thresh + 0.03f;

    uint8_t used_word[MAX_LOCAL];
    memset(used_word, 0, active_len);

    float min_letter = 1.0f, prod_letter = 1.0f;
    float word_worst = -10.0f, word_best = 99.0f, word_mag_sum = 0.0f;
    int word_stars = 0, matched_v = 0, total_v = 0;
    int chosen_vi[MAX_LETTERS];

    for (int li = 0; li < ws->n_letters; li++) {
        int n_vars = ws->letter_n_vars[li];
        if (n_vars <= 0) { chosen_vi[li] = 0; continue; }

        Flex flx = out.flex[li];
        float cx = 0.5f * (ws->lx_min[li] + ws->lx_max[li]);
        float cy = 0.5f * (ws->ly_min[li] + ws->ly_max[li]);
        float sf = sinf(flx.angle), cf = cosf(flx.angle), inv_sc = 1.0f / flx.scale;

        float best_ls = -1.0f;
        int best_vi = 0, best_l_matched = 0, best_n_kp = 0;
        int best_kp_star[16];
        float best_kp_hit[16];
        for (int k = 0; k < 16; k++) { best_kp_star[k] = -1; best_kp_hit[k] = 0.0f; }

        for (int vi = 0; vi < n_vars; vi++) {
            int kp0 = ws->var_kp_start[li][vi], n_kp = ws->var_kp_count[li][vi];
            int sg0 = ws->var_seg_start[li][vi], n_sg = ws->var_seg_count[li][vi];
            if (kp0 < 0 || n_kp <= 0) continue;

            float kp_hit[16];
            int kp_star[16];
            uint8_t star_taken[MAX_LOCAL];
            memset(star_taken, 0, active_len);
            for (int k = 0; k < n_kp; k++) { kp_hit[k] = 0.0f; kp_star[k] = -1; }

            for (int round = 0; round < n_kp; round++) {
                float best_q = 0.0f;
                int best_k = -1, best_s = -1;
                for (int k = 0; k < n_kp; k++) {
                    if (kp_star[k] >= 0) continue;
                    float rx = (ws->kps[kp0 + k].x - cx) * flx.scale;
                    float ry = (ws->kps[kp0 + k].y - cy) * flx.scale;
                    float kx = cx + flx.dx + rx * cf - ry * sf;
                    float ky = cy + flx.dy + rx * sf + ry * cf;
                    for (int si = 0; si < active_len; si++) {
                        if (used_word[si] || star_taken[si]) continue;
                        float dx = local[si].lx - kx, dy = local[si].ly - ky;
                        float d2 = dx*dx + dy*dy;
                        if (d2 <= max_kp_dist2) {
                            float sp = expf(-d2 * inv_2sig2);
                            float dm = local[si].mag - ref_mag; if (dm < 0.0f) dm = 0.0f;
                            float rb = 1.0f - dm / 2.8f; if (rb < 0.20f) rb = 0.20f; else if (rb > 1.0f) rb = 1.0f;
                            float q = sp * (0.45f + 0.55f * rb);
                            if (q > best_q) { best_q = q; best_k = k; best_s = si; }
                        }
                    }
                }
                if (best_k < 0) break;
                kp_star[best_k] = best_s;
                kp_hit[best_k] = best_q;
                star_taken[best_s] = 1;
            }

            float psum = 0.0f, l_worst = -10.0f, l_best = 99.0f;
            int l_matched = 0;
            for (int k = 0; k < n_kp; k++) {
                float h = kp_hit[k];
                float fl = h + 0.035f; if (fl > 1.035f) fl = 1.035f;
                psum += powf(fl, -1.8f);
                int si = kp_star[k];
                if (si >= 0 && h > 0.18f) {
                    l_matched++;
                    float mg = local[si].mag;
                    if (mg > l_worst) l_worst = mg;
                    if (mg < l_best) l_best = mg;
                }
            }

            float cov = powf(psum / (float)n_kp, -1.0f / 1.8f) - 0.035f;
            if (cov < 0.0f) cov = 0.0f; else if (cov > 1.0f) cov = 1.0f;
            float comp_r = (float)l_matched / (float)n_kp;
            float completeness = comp_r * comp_r * comp_r;

            float amb_lim = (l_matched > 0) ? (l_worst + 0.80f) : 4.5f;
            if (amb_lim > 5.75f) amb_lim = 5.75f;
            float l_on = 0.0f, l_off = 0.0f;
            int l_off_cnt = 0;
            for (int i = 0; i < n_local; i++) {
                if (local[i].mag > amb_lim) break;
                float tx = local[i].lx - (cx + flx.dx);
                float ty = local[i].ly - (cy + flx.dy);
                float ux = cx + (tx * cf + ty * sf) * inv_sc;
                float uy = cy + (-tx * sf + ty * cf) * inv_sc;
                if (ux >= ws->lx_min[li] - 0.18f && ux <= ws->lx_max[li] + 0.18f &&
                    uy >= ws->ly_min[li] - 0.18f && uy <= ws->ly_max[li] + 0.18f) {
                    float d2m = 1e30f;
                    for (int s = 0; s < n_sg; s++) {
                        float d2 = seg_dist_sq(&ws->segs[sg0 + s], ux, uy);
                        if (d2 < d2m) d2m = d2;
                    }
                    float d = sqrtf(d2m);
                    float ef = eye_flux(local[i].mag, ref_mag);
                    if (d <= on_thresh) l_on += ef;
                    else if (d >= clut_thresh) { l_off += ef; l_off_cnt++; }
                }
            }
            float l_prec = l_on / (l_on + 2.4f * l_off + 0.04f);
            if (l_matched + 1 == n_kp && n_kp >= 3 && l_off_cnt <= 1 && l_prec >= 0.72f) {
                completeness = powf(comp_r, 1.35f);
            }
            float l_crowd = (l_off_cnt > 3) ? powf(3.0f / (float)l_off_cnt, 0.95f) : 1.0f;
            float l_delta = (l_matched >= 2) ? (l_worst - l_best) : 3.0f;
            if (l_delta < 0.0f) l_delta = 0.0f;
            float l_unif = 1.0f - ((l_delta > 1.1f ? l_delta - 1.1f : 0.0f) / 1.4f);
            if (l_unif < 0.10f) l_unif = 0.10f; else if (l_unif > 1.0f) l_unif = 1.0f;
            float fpen = 1.0f - 0.25f*(fabsf(flx.dx)+fabsf(flx.dy)) - 0.20f*fabsf(flx.scale-1.0f) - 0.15f*fabsf(flx.angle);
            if (fpen < 0.75f) fpen = 0.75f; else if (fpen > 1.0f) fpen = 1.0f;

            float ls = cov * completeness * powf(l_prec, 0.95f) * l_crowd * (0.30f + 0.70f * l_unif) * fpen;
            if (ls > best_ls) {
                best_ls = ls;
                best_vi = vi;
                best_l_matched = l_matched;
                best_n_kp = n_kp;
                for (int k = 0; k < n_kp; k++) { best_kp_star[k] = kp_star[k]; best_kp_hit[k] = kp_hit[k]; }
            }
        }

        chosen_vi[li] = best_vi;
        total_v += best_n_kp;
        matched_v += best_l_matched;
        for (int k = 0; k < best_n_kp; k++) {
            int si = best_kp_star[k];
            if (si >= 0 && best_kp_hit[k] > 0.18f) {
                used_word[si] = 1;
                float mg = local[si].mag;
                if (mg > word_worst) word_worst = mg;
                if (mg < word_best) word_best = mg;
                word_mag_sum += mg;
                word_stars++;
            }
        }
        if (best_ls < 0.0f) best_ls = 0.0f;
        if (best_ls < min_letter) min_letter = best_ls;
        prod_letter *= (best_ls > 1e-5f ? best_ls : 1e-5f);
    }

    if (word_stars < 3) return out;

    /* Word-wide exclusivity & brightness gap */
    float vis_lim = word_worst + 0.85f; if (vis_lim > 5.75f) vis_lim = 5.75f;
    float e_on = 0.0f, e_off = 0.0f;
    int off_cnt = 0;
    float brightest_off = 99.0f;
    for (int i = 0; i < n_local; i++) {
        if (local[i].mag > vis_lim) break;
        float d2m = 1e30f;
        for (int li = 0; li < ws->n_letters; li++) {
            Flex flx = out.flex[li];
            float cx = 0.5f * (ws->lx_min[li] + ws->lx_max[li]);
            float cy = 0.5f * (ws->ly_min[li] + ws->ly_max[li]);
            float sf = sinf(flx.angle), cf = cosf(flx.angle), inv_sc = 1.0f / flx.scale;
            float tx = local[i].lx - (cx + flx.dx), ty = local[i].ly - (cy + flx.dy);
            float ux = cx + (tx * cf + ty * sf) * inv_sc;
            float uy = cy + (-tx * sf + ty * cf) * inv_sc;
            int vi = chosen_vi[li];
            int sg0 = ws->var_seg_start[li][vi], n_sg = ws->var_seg_count[li][vi];
            for (int s = 0; s < n_sg; s++) {
                float d2 = seg_dist_sq(&ws->segs[sg0 + s], ux, uy);
                if (d2 < d2m) d2m = d2;
            }
        }
        float d = sqrtf(d2m);
        float ef = eye_flux(local[i].mag, ref_mag);
        if (d <= on_thresh) e_on += ef;
        else if (d >= clut_thresh) {
            int in_core = (fabsf(local[i].lx) <= half_w + 0.18f && fabsf(local[i].ly) <= 0.66f);
            e_off += ef * (in_core ? 2.4f : 1.15f);
            if (in_core) {
                off_cnt++;
                if (local[i].mag < brightest_off) brightest_off = local[i].mag;
            }
        }
    }

    float precision = e_on / (e_on + e_off + 0.04f);
    float mag_delta = word_worst - word_best; if (mag_delta < 0.0f) mag_delta = 0.0f;
    float unif = (mag_delta <= 1.35f) ? 1.0f : powf(fmaxf(0.05f, 1.0f - (mag_delta - 1.35f) / 1.15f), 1.5f);
    float avg_mag = word_mag_sum / (float)word_stars;
    float b_norm = (4.8f - avg_mag) / 2.4f;
    if (b_norm < 0.12f) b_norm = 0.12f; else if (b_norm > 1.0f) b_norm = 1.0f;
    float b_bonus = powf(b_norm, 1.15f);

    int max_clean_off = ws->n_letters * 2 + 2;
    float blob_pen = (off_cnt > max_clean_off) ? powf((float)max_clean_off / (float)off_cnt, 1.55f) : 1.0f;
    float pb_gap = word_best - brightest_off; if (pb_gap < 0.0f) pb_gap = 0.0f;
    float pb_pen = (pb_gap > 0.3f) ? fmaxf(0.25f, 1.0f - (pb_gap - 0.3f) / 1.8f) : 1.0f;

    float bg_gap = (brightest_off < 90.0f) ? (brightest_off - word_worst) : 1.5f;
    int missing = (total_v > matched_v) ? (total_v - matched_v) : 0;
    float comp_mult = (missing == 0) ? 1.0f : (missing == 1
        ? ((bg_gap >= 0.35f && off_cnt <= ws->n_letters + 1) ? 0.68f : 0.35f)
        : (missing == 2 ? 0.12f : 0.03f));
    float gap_c = bg_gap < -0.9f ? -0.9f : (bg_gap > 1.2f ? 1.2f : bg_gap);
    float gap_bonus = 1.0f + 0.55f * gap_c;
    if (gap_bonus < 0.45f) gap_bonus = 0.45f; else if (gap_bonus > 1.65f) gap_bonus = 1.65f;

    float geo_mean = powf(prod_letter, 1.0f / (float)ws->n_letters);
    float lblend = 0.55f * min_letter + 0.45f * geo_mean;

    out.total = lblend * powf(precision, 1.80f) * unif * b_bonus * blob_pen * pb_pen * comp_mult * gap_bonus;
    out.min_letter = min_letter;
    out.precision = precision;
    out.bg_gap = bg_gap;
    out.best_mag = word_best;
    out.worst_mag = word_worst;
    out.matched_v = matched_v;
    out.total_v = total_v;
    return out;
}

static ExactScore score_exact(
    const WordSlot* ws, const SkyStar* stars, int n_stars,
    Vec3 dir, float roll, float h_rad, float sigma, float max_star_mag, const Flex* flexes
) {
    ExactScore best;
    memset(&best, 0, sizeof(best));
    best.dir = dir; best.roll = roll; best.h_rad = h_rad;

    Basis b = basis_from_dir_roll(dir, roll);
    float inv_h = 1.0f / h_rad;
    float half_w = ws->width * 0.5f;
    float max_x = half_w + 0.65f, max_y = 0.5f + 0.90f;

    LocalStar local[MAX_LOCAL];
    int n_loc = 0;
    for (int i = 0; i < n_stars; i++) {
        float u, v;
        if (basis_project(&b, stars[i].dir, &u, &v)) {
            float lx = u * inv_h, ly = v * inv_h;
            if (fabsf(lx) <= max_x && fabsf(ly) <= max_y) {
                if (n_loc < MAX_LOCAL) {
                    local[n_loc].lx = lx; local[n_loc].ly = ly;
                    local[n_loc].mag = stars[i].app_mag; local[n_loc].sky_idx = i;
                    n_loc++;
                }
            }
        }
    }
    if (n_loc < ws->primary_kps) return best;
    sort_local_by_mag(local, n_loc);

    float core_mags[MAX_LOCAL];
    int n_core = 0;
    for (int i = 0; i < n_loc; i++) {
        if (fabsf(local[i].lx) <= half_w + 0.18f && fabsf(local[i].ly) <= 0.65f) {
            core_mags[n_core++] = local[i].mag;
        }
    }
    int min_c = ws->primary_kps - 3; if (min_c < 3) min_c = 3;
    if (n_core < min_c) return best;

    float ref_mag = (n_core >= 3) ? core_mags[1] : core_mags[0];
    float max_cut = ref_mag + 2.05f;
    if (max_cut > max_star_mag) max_cut = max_star_mag;

    int ks[3] = { ws->primary_kps, (ws->primary_kps * 5)/4 + 2, (ws->primary_kps * 7)/4 + 2 };
    int prev_act = 0;
    for (int ki = 0; ki < 3; ki++) {
        int ic = ks[ki] < n_core ? ks[ki] : n_core;
        if (ic <= 0) continue;
        float m_cut = core_mags[ic - 1];
        if (m_cut > max_cut) m_cut = max_cut;
        int act = 0;
        while (act < n_loc && local[act].mag <= m_cut) act++;
        if (act < min_c || act == prev_act) continue;
        prev_act = act;
        ExactScore sc = eval_at_cutoff(ws, local, n_loc, act, ref_mag, dir, roll, h_rad, sigma, flexes);
        if (sc.total > best.total) best = sc;
    }
    return best;
}

static ExactScore refine_candidate(
    const WordSlot* ws, const SkyStar* stars, int n_stars,
    Vec3 dir, float roll, float h_rad, float max_star_mag
) {
    dir = v3_norm(dir);
    const float stages[3][4] = {
        {0.15f, 0.22f, 0.18f, 0.15f},
        {0.11f, 0.09f, 0.08f, 0.08f},
        {0.09f, 0.04f, 0.035f, 0.04f},
    };
    for (int st = 0; st < 3; st++) {
        float sigma = stages[st][0], pf = stages[st][1], rs = stages[st][2], sf = stages[st][3];
        ExactScore best = score_exact(ws, stars, n_stars, dir, roll, h_rad, sigma, max_star_mag, NULL);
        for (int it = 0; it < 3; it++) {
            int imp = 0;
            Basis b = basis_from_dir_roll(dir, roll);
            float du = h_rad * pf;
            const float offs[4][2] = {{du,0},{-du,0},{0,du},{0,-du}};
            for (int o = 0; o < 4; o++) {
                Vec3 d = basis_unproject(&b, offs[o][0], offs[o][1]);
                ExactScore s = score_exact(ws, stars, n_stars, d, roll, h_rad, sigma, max_star_mag, NULL);
                if (s.total > best.total) { best = s; dir = d; imp = 1; }
            }
            for (int rdir = -1; rdir <= 1; rdir += 2) {
                float nr = fmodf(roll + rdir * rs + TWO_PI_F, TWO_PI_F);
                ExactScore s = score_exact(ws, stars, n_stars, dir, nr, h_rad, sigma, max_star_mag, NULL);
                if (s.total > best.total) { best = s; roll = nr; imp = 1; }
            }
            for (int sdir = -1; sdir <= 1; sdir += 2) {
                float nh = h_rad * (1.0f + sdir * sf);
                if (nh < 0.055f) nh = 0.055f; else if (nh > 0.28f) nh = 0.28f;
                ExactScore s = score_exact(ws, stars, n_stars, dir, roll, nh, sigma, max_star_mag, NULL);
                if (s.total > best.total) { best = s; h_rad = nh; imp = 1; }
            }
            if (!imp) break;
        }
    }

    Flex flexes[MAX_LETTERS];
    for (int l = 0; l < ws->n_letters; l++) { flexes[l].dx = 0; flexes[l].dy = 0; flexes[l].scale = 1.0f; flexes[l].angle = 0; }
    ExactScore best = score_exact(ws, stars, n_stars, dir, roll, h_rad, 0.105f, max_star_mag, flexes);
    if (ws->n_letters > 1 && best.total > 0.0f && (best.total_v - best.matched_v) <= 6) {
        const float fstages[2][4] = {{0.11f, 0.10f, 0.12f, 0.14f}, {0.095f, 0.05f, 0.06f, 0.06f}};
        for (int fs = 0; fs < 2; fs++) {
            float sig = fstages[fs][0], dp = fstages[fs][1], ds = fstages[fs][2], da = fstages[fs][3];
            best = score_exact(ws, stars, n_stars, dir, roll, h_rad, sig, max_star_mag, flexes);
            for (int li = 0; li < ws->n_letters; li++) {
                float prev;
                for (int sg = -1; sg <= 1; sg += 2) {
                    prev = flexes[li].dx;
                    flexes[li].dx = fmaxf(-0.18f, fminf(0.18f, prev + sg * dp));
                    ExactScore s = score_exact(ws, stars, n_stars, dir, roll, h_rad, sig, max_star_mag, flexes);
                    if (s.total > best.total) best = s; else flexes[li].dx = prev;
                }
                for (int sg = -1; sg <= 1; sg += 2) {
                    prev = flexes[li].dy;
                    flexes[li].dy = fmaxf(-0.18f, fminf(0.18f, prev + sg * dp));
                    ExactScore s = score_exact(ws, stars, n_stars, dir, roll, h_rad, sig, max_star_mag, flexes);
                    if (s.total > best.total) best = s; else flexes[li].dy = prev;
                }
                for (int sg = -1; sg <= 1; sg += 2) {
                    prev = flexes[li].scale;
                    flexes[li].scale = fmaxf(0.80f, fminf(1.22f, prev + sg * ds));
                    ExactScore s = score_exact(ws, stars, n_stars, dir, roll, h_rad, sig, max_star_mag, flexes);
                    if (s.total > best.total) best = s; else flexes[li].scale = prev;
                }
                for (int sg = -1; sg <= 1; sg += 2) {
                    prev = flexes[li].angle;
                    flexes[li].angle = fmaxf(-0.22f, fminf(0.22f, prev + sg * da));
                    ExactScore s = score_exact(ws, stars, n_stars, dir, roll, h_rad, sig, max_star_mag, flexes);
                    if (s.total > best.total) best = s; else flexes[li].angle = prev;
                }
            }
        }
    }
    return score_exact(ws, stars, n_stars, dir, roll, h_rad, 0.095f, max_star_mag, flexes);
}

/* ======================== STAGE 1: 6-FACE SHARED NCC ======================== */

typedef struct { float score; Vec3 dir; float roll; float h_rad; } CoarsePeak;

static float g_face_real[GRID_NN];
static C32 g_face_fft[6][GRID_NN];
static C32 g_energy_fft[6][GRID_NN];
static C32 g_corr_buf[GRID_NN];
static float g_inv_norm[MAX_SCALES][GRID_NN];
static Basis g_cubemap[6];
static int g_cube_ready = 0;

static void init_cubemap(void) {
    if (g_cube_ready) return;
    const Vec3 dirs[6] = {{1,0,0},{-1,0,0},{0,1,0},{0,-1,0},{0,0,1},{0,0,-1}};
    for (int f = 0; f < 6; f++) g_cubemap[f] = basis_from_dir_roll(dirs[f], 0.0f);
    g_cube_ready = 1;
}

static void build_face_ffts(const SkyStar* stars, int n_stars, float max_star_mag) {
    init_cubemap();
    float inv_span = (float)GRID_N / (2.0f * FACE_HALF_EXTENT);
    float cut = max_star_mag + 0.20f;

    for (int f = 0; f < 6; f++) {
        memset(g_face_real, 0, sizeof(g_face_real));
        for (int i = 0; i < n_stars; i++) {
            if (stars[i].app_mag > cut) continue;
            float u, v;
            if (!basis_project(&g_cubemap[f], stars[i].dir, &u, &v)) continue;
            if (fabsf(u) >= FACE_HALF_EXTENT || fabsf(v) >= FACE_HALF_EXTENT) continue;
            float fx = (u + FACE_HALF_EXTENT) * inv_span - 0.5f;
            float fy = (v + FACE_HALF_EXTENT) * inv_span - 0.5f;
            int x0 = (int)floorf(fx), y0 = (int)floorf(fy);
            float tx = fx - (float)x0, ty = fy - (float)y0;
            float w = (cut + 0.15f - stars[i].app_mag) / 2.2f;
            if (w <= 0.0f) continue;
            if (w > 1.0f) w = 1.0f;
            int xs[4] = {x0, x0+1, x0, x0+1};
            int ys[4] = {y0, y0, y0+1, y0+1};
            float ws[4] = {(1-tx)*(1-ty)*w, tx*(1-ty)*w, (1-tx)*ty*w, tx*ty*w};
            for (int k = 0; k < 4; k++) {
                if (xs[k] >= 0 && xs[k] < GRID_N && ys[k] >= 0 && ys[k] < GRID_N) {
                    g_face_real[ys[k]*GRID_N + xs[k]] += ws[k];
                }
            }
        }
        for (int i = 0; i < GRID_NN; i++) {
            float val = g_face_real[i];
            if (val > 0.0f) val = val / (1.0f + val * 0.75f);
            g_corr_buf[i].re = val;
            g_corr_buf[i].im = val * val;
        }
        fft_2d_64(g_corr_buf, 0);
        unpack_two_real_fft2d(g_corr_buf, g_face_fft[f], g_energy_fft[f]);
    }
}

static void record_peak(CoarsePeak* pks, int* n_pks, int max_pks, const Basis* face,
                        int bx, int by, float score, float roll, float h_rad, float inv_span) {
    if (*n_pks >= max_pks && score <= pks[*n_pks - 1].score) return;
    if (score <= 0.0f) return;
    float u = ((float)bx + 0.5f) * inv_span - FACE_HALF_EXTENT;
    float v = ((float)by + 0.5f) * inv_span - FACE_HALF_EXTENT;
    Vec3 dir = basis_unproject(face, u, v);

    for (int i = 0; i < *n_pks; i++) {
        if (v3_dot(pks[i].dir, dir) > 0.90f) {
            if (score > pks[i].score) {
                pks[i].score = score; pks[i].dir = dir; pks[i].roll = roll; pks[i].h_rad = h_rad;
                /* Bubble up */
                while (i > 0 && pks[i].score > pks[i-1].score) {
                    CoarsePeak t = pks[i]; pks[i] = pks[i-1]; pks[i-1] = t; i--;
                }
            }
            return;
        }
    }
    int pos = (*n_pks < max_pks) ? (*n_pks)++ : (max_pks - 1);
    pks[pos].score = score; pks[pos].dir = dir; pks[pos].roll = roll; pks[pos].h_rad = h_rad;
    while (pos > 0 && pks[pos].score > pks[pos-1].score) {
        CoarsePeak t = pks[pos]; pks[pos] = pks[pos-1]; pks[pos-1] = t; pos--;
    }
}

static int scan_slot_on_ffts(const WordSlot* ws, CoarsePeak* peaks, int max_peaks) {
    int n_pks = 0;
    float inv_span = (2.0f * FACE_HALF_EXTENT) / (float)GRID_N;
    const int border = 8;

    for (int f = 0; f < 6; f++) {
        const C32* f_fft = g_face_fft[f];
        const C32* e_fft = g_energy_fft[f];

        /* Per-scale local energy normalizers (paired IFFT) */
        int si = 0;
        while (si + 1 < ws->n_scales) {
            const C32* ma = ws->energy_fft[si];
            const C32* mb = ws->energy_fft[si+1];
            for (int i = 0; i < GRID_NN; i++) {
                float er = e_fft[i].re, ei = e_fft[i].im;
                float car = er*ma[i].re + ei*ma[i].im, cai = ei*ma[i].re - er*ma[i].im;
                float cbr = er*mb[i].re + ei*mb[i].im, cbi = ei*mb[i].re - er*mb[i].im;
                g_corr_buf[i].re = car - cbi;
                g_corr_buf[i].im = cai + cbr;
            }
            fft_2d_64(g_corr_buf, 1);
            for (int i = 0; i < GRID_NN; i++) {
                float ea = g_corr_buf[i].re; if (ea < 0.0f) ea = 0.0f;
                float eb = g_corr_buf[i].im; if (eb < 0.0f) eb = 0.0f;
                g_inv_norm[si][i] = 1.0f / sqrtf(ea + 0.012f);
                g_inv_norm[si+1][i] = 1.0f / sqrtf(eb + 0.012f);
            }
            si += 2;
        }
        if (si < ws->n_scales) {
            const C32* ma = ws->energy_fft[si];
            for (int i = 0; i < GRID_NN; i++) {
                float er = e_fft[i].re, ei = e_fft[i].im;
                g_corr_buf[i].re = er*ma[i].re + ei*ma[i].im;
                g_corr_buf[i].im = ei*ma[i].re - er*ma[i].im;
            }
            fft_2d_64(g_corr_buf, 1);
            for (int i = 0; i < GRID_NN; i++) {
                float ea = g_corr_buf[i].re; if (ea < 0.0f) ea = 0.0f;
                g_inv_norm[si][i] = 1.0f / sqrtf(ea + 0.012f);
            }
        }

        /* Correlate templates in pairs */
        int ti = 0;
        while (ti + 1 < ws->n_templates) {
            const C32* ta = ws->tpl_fft[ti];
            const C32* tb = ws->tpl_fft[ti+1];
            const float* ia = g_inv_norm[ws->tpl_scale_idx[ti]];
            const float* ib = g_inv_norm[ws->tpl_scale_idx[ti+1]];
            for (int i = 0; i < GRID_NN; i++) {
                float fr = f_fft[i].re, fi = f_fft[i].im;
                float car = fr*ta[i].re + fi*ta[i].im, cai = fi*ta[i].re - fr*ta[i].im;
                float cbr = fr*tb[i].re + fi*tb[i].im, cbi = fi*tb[i].re - fr*tb[i].im;
                g_corr_buf[i].re = car - cbi;
                g_corr_buf[i].im = cai + cbr;
            }
            fft_2d_64(g_corr_buf, 1);

            float ba = -1e30f, bb = -1e30f;
            int ax = 0, ay = 0, bx = 0, by = 0;
            for (int y = border; y < GRID_N - border; y++) {
                int row = y * GRID_N;
                for (int x = border; x < GRID_N - border; x++) {
                    int idx = row + x;
                    float va = g_corr_buf[idx].re * ia[idx];
                    float vb = g_corr_buf[idx].im * ib[idx];
                    if (va > ba) { ba = va; ax = x; ay = y; }
                    if (vb > bb) { bb = vb; bx = x; by = y; }
                }
            }
            record_peak(peaks, &n_pks, max_peaks, &g_cubemap[f], ax, ay, ba, ws->tpl_roll[ti], ws->tpl_h[ti], inv_span);
            record_peak(peaks, &n_pks, max_peaks, &g_cubemap[f], bx, by, bb, ws->tpl_roll[ti+1], ws->tpl_h[ti+1], inv_span);
            ti += 2;
        }
    }
    return n_pks;
}

/* Pack result record (28 floats):
 * [0] vantage_idx, [1..3] px,py,pz, [4] combined_score,
 * [5..7] dir1, [8] roll1, [9] h1, [10] score1, [11] prec1, [12] gap1, [13] best1, [14] worst1, [15] mv1, [16] tv1,
 * [17..19] dir2, [20] roll2, [21] h2, [22] score2, [23] prec2, [24] gap2, [25] best2, [26] worst2, [27] mv2
 */
#define RESULT_STRIDE 28

static void write_result(float* dst, int v_idx, Vec3 pos, float combined, const ExactScore* s1, const ExactScore* s2) {
    dst[0] = (float)v_idx;
    dst[1] = pos.x; dst[2] = pos.y; dst[3] = pos.z;
    dst[4] = combined;
    dst[5] = s1->dir.x; dst[6] = s1->dir.y; dst[7] = s1->dir.z;
    dst[8] = s1->roll; dst[9] = s1->h_rad; dst[10] = s1->total;
    dst[11] = s1->precision; dst[12] = s1->bg_gap;
    dst[13] = s1->best_mag; dst[14] = s1->worst_mag;
    dst[15] = (float)s1->matched_v; dst[16] = (float)s1->total_v;
    if (s2) {
        dst[17] = s2->dir.x; dst[18] = s2->dir.y; dst[19] = s2->dir.z;
        dst[20] = s2->roll; dst[21] = s2->h_rad; dst[22] = s2->total;
        dst[23] = s2->precision; dst[24] = s2->bg_gap;
        dst[25] = s2->best_mag; dst[26] = s2->worst_mag;
        dst[27] = (float)s2->matched_v;
    } else {
        for (int k = 17; k < 28; k++) dst[k] = 0.0f;
    }
}

EMSCRIPTEN_KEEPALIVE
int fcuk_scan_batch(
    int start_idx, int count,
    float max_star_mag, int dual_mode,
    float min_score_floor,
    float* out_results, int max_out
) {
    if (!g_slots[0].active || g_ordered_count <= 0) return 0;
    int end_idx = start_idx + count;
    if (end_idx > g_ordered_count) end_idx = g_ordered_count;
    int n_out = 0;

    float vis_cut = max_star_mag + 0.90f;
    if (vis_cut > g_mag_cutoff) vis_cut = g_mag_cutoff;

    for (int oi = start_idx; oi < end_idx; oi++) {
        int v_idx = g_ordered_vantage[oi];
        Vec3 pos = {g_xs[v_idx], g_ys[v_idx], g_zs[v_idx]};
        int n_vis = visible_from_pos(pos, vis_cut, g_vis, MAX_VISIBLE);
        if (n_vis < 30) continue;

        /* Build 6 face FFTs ONCE — shared between Word 1 and optional Word 2! */
        build_face_ffts(g_vis, n_vis, max_star_mag);

        CoarsePeak pks1[3];
        int np1 = scan_slot_on_ffts(&g_slots[0], pks1, 2);
        if (np1 == 0) continue;

        ExactScore best1; memset(&best1, 0, sizeof(best1));
        for (int p = 0; p < np1; p++) {
            ExactScore q = score_exact(&g_slots[0], g_vis, n_vis, pks1[p].dir, pks1[p].roll, pks1[p].h_rad, 0.15f, max_star_mag, NULL);
            if (q.total > min_score_floor * 0.35f || min_score_floor <= 1e-6f) {
                ExactScore r = refine_candidate(&g_slots[0], g_vis, n_vis, pks1[p].dir, pks1[p].roll, pks1[p].h_rad, max_star_mag);
                if (r.total > best1.total) best1 = r;
            }
        }
        if (best1.total <= 1e-6f) continue;

        if (dual_mode && g_slots[1].active) {
            /* Only bother checking Word 2 if Word 1 is promising enough to beat floor */
            if (best1.total < min_score_floor * 0.30f) continue;
            CoarsePeak pks2[3];
            int np2 = scan_slot_on_ffts(&g_slots[1], pks2, 3);
            ExactScore best2; memset(&best2, 0, sizeof(best2));
            for (int p = 0; p < np2; p++) {
                /* Prefer Word 2 not overlapping right on top of Word 1 */
                if (v3_dot(pks2[p].dir, best1.dir) > 0.92f) continue;
                ExactScore r2 = refine_candidate(&g_slots[1], g_vis, n_vis, pks2[p].dir, pks2[p].roll, pks2[p].h_rad, max_star_mag);
                if (r2.total > best2.total) best2 = r2;
            }
            if (best2.total <= 1e-6f) continue;
            /* Geometric mean so BOTH names in the couple's sky must be strong! */
            float combined = sqrtf(best1.total * best2.total);
            if (combined > min_score_floor && n_out < max_out) {
                write_result(out_results + n_out * RESULT_STRIDE, v_idx, pos, combined, &best1, &best2);
                n_out++;
            }
        } else {
            if (best1.total > min_score_floor && n_out < max_out) {
                write_result(out_results + n_out * RESULT_STRIDE, v_idx, pos, best1.total, &best1, NULL);
                n_out++;
            }
        }
    }
    return n_out;
}

/* ======================== 3D PARALLAX SPACESHIP OPTIMIZER ======================== */

static int g_cone_idx[8192];
static SkyStar g_cone_vis[MAX_VISIBLE];

static int extract_cone(Vec3 pos0, Vec3 dir0, float radius_pc) {
    int cnt = 0;
    float px = pos0.x, py = pos0.y, pz = pos0.z;
    float near_r2 = (radius_pc + 20.0f) * (radius_pc + 20.0f);
    for (int i = 0; i < g_star_count && cnt < 8192; i++) {
        float dx = g_xs[i] - px, dy = g_ys[i] - py, dz = g_zs[i] - pz;
        float d2 = dx*dx + dy*dy + dz*dz;
        float dm = sqrtf(g_dmax_sq[i]) + radius_pc;
        if (d2 <= dm * dm) {
            if (d2 <= near_r2) {
                g_cone_idx[cnt++] = i;
            } else {
                float dot = dx*dir0.x + dy*dir0.y + dz*dir0.z;
                if (dot > 0.0f && dot*dot >= 0.0625f * d2) g_cone_idx[cnt++] = i;
            }
        }
    }
    return cnt;
}

static int vis_from_cone(Vec3 pos, float cutoff, int n_cone, SkyStar* out) {
    int cnt = 0;
    float px = pos.x, py = pos.y, pz = pos.z;
    float scale = (float)pow(10.0, 0.4 * (double)(cutoff - g_mag_cutoff));
    for (int c = 0; c < n_cone; c++) {
        int i = g_cone_idx[c];
        float dx = g_xs[i] - px, dy = g_ys[i] - py, dz = g_zs[i] - pz;
        float d2 = dx*dx + dy*dy + dz*dz;
        if (d2 <= g_dmax_sq[i] * scale && d2 > 0.04f) {
            float app_mag = g_absmag[i] + 2.5f * log10f(d2) - 5.0f;
            if (app_mag <= cutoff && cnt < MAX_VISIBLE) {
                float inv_d = 1.0f / sqrtf(d2);
                out[cnt].dir.x = dx * inv_d; out[cnt].dir.y = dy * inv_d; out[cnt].dir.z = dz * inv_d;
                out[cnt].app_mag = app_mag; out[cnt].ci = g_ci[i]; out[cnt].star_idx = i;
                cnt++;
            }
        }
    }
    return cnt;
}

EMSCRIPTEN_KEEPALIVE
int fcuk_fly3d_seed(
    int slot_idx,
    float px, float py, float pz,
    float dx, float dy, float dz,
    float roll, float h_rad,
    float radius_pc, float max_star_mag,
    float* out_result
) {
    if (slot_idx < 0 || slot_idx > 1 || !g_slots[slot_idx].active) return 0;
    const WordSlot* ws = &g_slots[slot_idx];
    Vec3 pos0 = {px, py, pz}, best_pos = pos0;
    Vec3 best_dir = v3_norm((Vec3){dx, dy, dz});
    float best_roll = roll, best_h = h_rad;
    float vis_cut = max_star_mag + 0.90f;
    if (vis_cut > g_mag_cutoff) vis_cut = g_mag_cutoff;

    int n_cone = extract_cone(pos0, best_dir, radius_pc);
    float steps[4] = { radius_pc * 0.40f, radius_pc * 0.18f, radius_pc * 0.08f, 1.5f };
    float sigmas[4] = { 0.115f, 0.105f, 0.095f, 0.095f };
    float max_r2 = radius_pc * radius_pc;

    for (int st = 0; st < 4; st++) {
        int nv = vis_from_cone(best_pos, vis_cut, n_cone, g_cone_vis);
        ExactScore best_sc = score_exact(ws, g_cone_vis, nv, best_dir, best_roll, best_h, sigmas[st], max_star_mag, NULL);
        for (int it = 0; it < 2; it++) {
            int imp = 0;
            float pivot_d = 95.0f;
            Vec3 pivot = v3_add(best_pos, v3_scale(best_dir, pivot_d));
            Basis b = basis_from_dir_roll(best_dir, best_roll);
            float step = steps[st];
            Vec3 offs[6] = {
                v3_scale(b.r, step), v3_scale(b.r, -step),
                v3_scale(b.u, step), v3_scale(b.u, -step),
                v3_scale(b.f, step), v3_scale(b.f, -step)
            };
            for (int o = 0; o < 6; o++) {
                Vec3 cp = v3_add(best_pos, offs[o]);
                if (v3_len2(v3_sub(cp, pos0)) > max_r2) continue;
                if (v3_len(cp) > 600.0f) continue;
                Vec3 to_p = v3_sub(pivot, cp);
                float nd = v3_len(to_p);
                if (nd < 12.0f) continue;
                Vec3 cd = v3_scale(to_p, 1.0f / nd);
                float ch = best_h * (pivot_d / nd);
                if (ch < 0.055f) ch = 0.055f; else if (ch > 0.28f) ch = 0.28f;
                int cnv = vis_from_cone(cp, vis_cut, n_cone, g_cone_vis);
                if (cnv < 15) continue;
                ExactScore sc = score_exact(ws, g_cone_vis, cnv, cd, best_roll, ch, sigmas[st], max_star_mag, NULL);
                /* Quick micro-pan */
                Basis cb = basis_from_dir_roll(cd, best_roll);
                float du = ch * 0.10f;
                const float po[4][2] = {{du,0},{-du,0},{0,du},{0,-du}};
                for (int k = 0; k < 4; k++) {
                    Vec3 td = basis_unproject(&cb, po[k][0], po[k][1]);
                    ExactScore ts = score_exact(ws, g_cone_vis, cnv, td, best_roll, ch, sigmas[st], max_star_mag, NULL);
                    if (ts.total > sc.total) { sc = ts; cd = td; }
                }
                if (sc.total > best_sc.total) {
                    best_pos = cp; best_dir = cd; best_h = ch; best_sc = sc; imp = 1;
                }
            }
            if (!imp) break;
        }
    }

    int final_nv = visible_from_pos(best_pos, vis_cut, g_vis, MAX_VISIBLE);
    ExactScore fin = refine_candidate(ws, g_vis, final_nv, best_dir, best_roll, best_h, max_star_mag);
    write_result(out_result, -1, best_pos, fin.total, &fin, NULL);
    return 1;
}

/* ======================== INTERACTIVE SKY EXTRACTOR ======================== */

/* Returns N stars; each star writes 7 floats: ux, uy, uz, app_mag, ci, dist_ly, star_idx */
EMSCRIPTEN_KEEPALIVE
int fcuk_extract_sky(
    float px, float py, float pz,
    float fx, float fy, float fz,
    float cone_deg, float mag_limit,
    float* out_buf, int max_stars
) {
    float cos_min = cosf(cone_deg * (PI_F / 180.0f));
    int cnt = 0;
    for (int i = 0; i < g_star_count && cnt < max_stars; i++) {
        float dx = g_xs[i] - px, dy = g_ys[i] - py, dz = g_zs[i] - pz;
        float d2 = dx*dx + dy*dy + dz*dz;
        if (d2 < 1e-4f) continue;
        int is_sol = (g_xs[i]*g_xs[i] + g_ys[i]*g_ys[i] + g_zs[i]*g_zs[i]) < 1e-6f;
        float d = sqrtf(d2);
        float inv_d = 1.0f / d;
        float ux = dx * inv_d, uy = dy * inv_d, uz = dz * inv_d;
        float dot = ux*fx + uy*fy + uz*fz;
        if (dot < cos_min && !is_sol) continue;
        float app_mag = g_absmag[i] + 5.0f * log10f(d) - 5.0f;
        if (app_mag <= mag_limit || is_sol) {
            float* o = out_buf + cnt * 7;
            o[0] = ux; o[1] = uy; o[2] = uz;
            o[3] = app_mag; o[4] = g_ci[i];
            o[5] = d * 3.26156f;
            o[6] = (float)i;
            cnt++;
        }
    }
    return cnt;
}
