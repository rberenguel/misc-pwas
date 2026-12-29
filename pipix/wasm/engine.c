/*
 * pipix — WebAssembly SIMD Binary Pi Pattern Finder + Bellard BBP Verifier
 * Compiled with:
 *   emcc wasm/engine.c -O3 -msimd128 -lm -s WASM=1 -s MODULARIZE=1 -s EXPORT_NAME=PipixWasm \
 *     -s ALLOW_MEMORY_GROWTH=1 -s INITIAL_MEMORY=67108864 \
 *     -s EXPORTED_FUNCTIONS='[...]' -s EXPORTED_RUNTIME_METHODS='["HEAPU8","HEAPU32"]' \
 *     -o pipix_wasm.js
 */

#include <math.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <emscripten/emscripten.h>

#ifdef __wasm_simd128__
#include <wasm_simd128.h>
#endif

#define MAX_VARIANTS 8
#define MAX_H 16
#define MAX_HITS_INTERNAL 64

/* Output hit layout: 8 x uint32_t per hit */
#define HIT_STRIDE_U32 8
/*
 * out[0] = bit_offset_lo (uint32)
 * out[1] = bit_offset_hi (uint32)
 * out[2] = stride (bits)
 * out[3] = errors (Hamming distance on masked bits)
 * out[4] = mask_bits (total constrained bits)
 * out[5] = sym_id (0..7 D4 transform)
 * out[6] = inverted (0 or 1)
 * out[7] = reserved (0)
 */

typedef struct {
    uint64_t bit_offset;
    uint32_t stride;
    uint16_t errors;
    uint16_t mask_bits;
    uint8_t  sym_id;
    uint8_t  inverted;
} Hit;

typedef struct {
    uint64_t pat64;       /* packed top-to-bottom MSB-first for W<=8, H<=8 */
    uint64_t mask64;
    uint8_t  pat_hi[16];  /* MSB 8 bits of each row (or full row for W<=8, left-aligned) */
    uint8_t  pat_lo[16];  /* LSB 8 bits of each row (for W==16) */
    uint8_t  msk_hi[16];
    uint8_t  msk_lo[16];
    uint8_t  sym_id;
} Variant;

static uint8_t *g_pi = NULL;
static uint32_t g_pi_len = 0;

static int g_width = 8;
static int g_height = 8;
static int g_mask_bits = 64;
static int g_full_mask = 1;
static int g_allow_invert = 1;
static int g_n_variants = 0;
static Variant g_vars[MAX_VARIANTS];

/* ---------- Data management ---------- */

EMSCRIPTEN_KEEPALIVE
uint8_t *pipix_alloc_data(uint32_t len) {
    if (g_pi) {
        free(g_pi);
        g_pi = NULL;
        g_pi_len = 0;
    }
    if (len == 0) return NULL;
    /* +64 bytes zero padding for safe SIMD loads near end */
    g_pi = (uint8_t *)calloc((size_t)len + 64, 1);
    if (!g_pi) return NULL;
    g_pi_len = len;
    return g_pi;
}

EMSCRIPTEN_KEEPALIVE
uint32_t pipix_init_data(const uint8_t *ptr, uint32_t len) {
    uint8_t *dst = pipix_alloc_data(len);
    if (!dst || !ptr) return 0;
    memcpy(dst, ptr, len);
    return len;
}

/* ---------- D4 Symmetry & Pattern Setup ---------- */

static void transform_coord(int sym, int w, int h, int x, int y, int *ox, int *oy) {
    /*
     * For square grids (w == h), sym 0..7 covers full D4:
     *   0: id, 1: rot90, 2: rot180, 3: rot270,
     *   4: flipH, 5: flipH+rot90, 6: flipV, 7: flipH+rot270
     * For non-square grids (5x7), only sym 0 (id), 2 (rot180), 4 (flipH), 6 (flipV) preserve WxH.
     */
    int rx = x, ry = y;
    if (sym & 4) {
        rx = (w - 1) - rx;
    }
    int rot = sym & 3;
    if (w == h) {
        int n = w;
        if (rot == 1) { int t = rx; rx = (n - 1) - ry; ry = t; }
        else if (rot == 2) { rx = (n - 1) - rx; ry = (n - 1) - ry; }
        else if (rot == 3) { int t = rx; rx = ry; ry = (n - 1) - t; }
    } else {
        if (rot == 2) { rx = (w - 1) - rx; ry = (h - 1) - ry; }
    }
    *ox = rx;
    *oy = ry;
}

static int variant_equals(const Variant *a, const Variant *b, int h, int w) {
    for (int r = 0; r < h; r++) {
        if ((a->pat_hi[r] & a->msk_hi[r]) != (b->pat_hi[r] & b->msk_hi[r])) return 0;
        if (a->msk_hi[r] != b->msk_hi[r]) return 0;
        if (w > 8) {
            if ((a->pat_lo[r] & a->msk_lo[r]) != (b->pat_lo[r] & b->msk_lo[r])) return 0;
            if (a->msk_lo[r] != b->msk_lo[r]) return 0;
        }
    }
    return 1;
}

EMSCRIPTEN_KEEPALIVE
int pipix_set_pattern(int width, int height, const uint8_t *bits, const uint8_t *mask,
                      int allow_d4, int allow_invert) {
    g_width = width;
    g_height = height;
    g_allow_invert = allow_invert ? 1 : 0;
    g_n_variants = 0;

    int total_bits = width * height;
    int mcount = 0;
    for (int i = 0; i < total_bits; i++) {
        if (mask[i]) mcount++;
    }
    g_mask_bits = mcount;
    g_full_mask = (mcount == total_bits) ? 1 : 0;

    int sym_list[8];
    int n_syms = 0;
    if (!allow_d4) {
        sym_list[n_syms++] = 0;
    } else if (width == height) {
        for (int s = 0; s < 8; s++) sym_list[n_syms++] = s;
    } else {
        sym_list[n_syms++] = 0;
        sym_list[n_syms++] = 2;
        sym_list[n_syms++] = 4;
        sym_list[n_syms++] = 6;
    }

    for (int si = 0; si < n_syms; si++) {
        int sym = sym_list[si];
        Variant v;
        memset(&v, 0, sizeof(v));
        v.sym_id = (uint8_t)sym;

        uint64_t p64 = 0, m64 = 0;
        int bit_idx = 0;
        for (int y = 0; y < height; y++) {
            uint16_t row_p = 0, row_m = 0;
            for (int x = 0; x < width; x++) {
                int ox, oy;
                transform_coord(sym, width, height, x, y, &ox, &oy);
                /* Put source (x, y) into transformed (ox, oy)?
                 * Actually iterate destination (dx, dy) and map back or map forward:
                 * Let's map destination (x, y) directly from source (ox, oy):
                 */
                uint8_t pb = bits[oy * width + ox] ? 1 : 0;
                uint8_t mb = mask[oy * width + ox] ? 1 : 0;
                if (width <= 8) {
                    row_p |= (uint16_t)(pb << (7 - x));
                    row_m |= (uint16_t)(mb << (7 - x));
                } else {
                    row_p |= (uint16_t)(pb << (15 - x));
                    row_m |= (uint16_t)(mb << (15 - x));
                }
                if (total_bits <= 64) {
                    if (pb) p64 |= (1ULL << (63 - bit_idx));
                    if (mb) m64 |= (1ULL << (63 - bit_idx));
                    bit_idx++;
                }
            }
            if (width <= 8) {
                v.pat_hi[y] = (uint8_t)row_p;
                v.msk_hi[y] = (uint8_t)row_m;
            } else {
                v.pat_hi[y] = (uint8_t)(row_p >> 8);
                v.pat_lo[y] = (uint8_t)(row_p & 0xFF);
                v.msk_hi[y] = (uint8_t)(row_m >> 8);
                v.msk_lo[y] = (uint8_t)(row_m & 0xFF);
            }
        }
        v.pat64 = p64;
        v.mask64 = m64;

        int dup = 0;
        for (int j = 0; j < g_n_variants; j++) {
            if (variant_equals(&v, &g_vars[j], height, width)) {
                dup = 1;
                break;
            }
        }
        if (!dup && g_n_variants < MAX_VARIANTS) {
            g_vars[g_n_variants++] = v;
        }
    }
    return g_n_variants;
}

/* ---------- Top-K Hit Buffer ---------- */

typedef struct {
    Hit hits[MAX_HITS_INTERNAL];
    int count;
    int cap;
    int worst_err;
} HitList;

static void hitlist_init(HitList *hl, int cap, int max_err_init) {
    hl->count = 0;
    hl->cap = (cap > MAX_HITS_INTERNAL) ? MAX_HITS_INTERNAL : cap;
    if (hl->cap < 1) hl->cap = 1;
    hl->worst_err = max_err_init;
}

static void hitlist_try_add(HitList *hl, uint64_t bit_offset, uint32_t stride,
                            uint16_t errors, uint8_t sym_id, uint8_t inverted) {
    if ((int)errors > hl->worst_err) return;

    /* Avoid near-duplicate overlapping hits on the same stride (unless exact 0-error) */
    uint64_t min_sep = (errors == 0) ? 1 : (uint64_t)(g_width * 2);
    for (int i = 0; i < hl->count; i++) {
        if (hl->hits[i].stride == stride) {
            uint64_t d = (bit_offset >= hl->hits[i].bit_offset)
                         ? (bit_offset - hl->hits[i].bit_offset)
                         : (hl->hits[i].bit_offset - bit_offset);
            if (d < min_sep) {
                if (errors < hl->hits[i].errors) {
                    hl->hits[i].bit_offset = bit_offset;
                    hl->hits[i].errors = errors;
                    hl->hits[i].sym_id = sym_id;
                    hl->hits[i].inverted = inverted;
                    /* Re-sort insertion */
                    Hit tmp = hl->hits[i];
                    int k = i;
                    while (k > 0 && hl->hits[k - 1].errors > tmp.errors) {
                        hl->hits[k] = hl->hits[k - 1];
                        k--;
                    }
                    hl->hits[k] = tmp;
                    if (hl->count == hl->cap) {
                        hl->worst_err = hl->hits[hl->count - 1].errors;
                    }
                }
                return;
            }
        }
    }

    int pos = hl->count;
    if (pos < hl->cap) {
        hl->count++;
    } else {
        if ((int)errors >= hl->hits[hl->cap - 1].errors) return;
        pos = hl->cap - 1;
    }

    while (pos > 0 && hl->hits[pos - 1].errors > errors) {
        hl->hits[pos] = hl->hits[pos - 1];
        pos--;
    }
    hl->hits[pos].bit_offset = bit_offset;
    hl->hits[pos].stride = stride;
    hl->hits[pos].errors = errors;
    hl->hits[pos].mask_bits = (uint16_t)g_mask_bits;
    hl->hits[pos].sym_id = sym_id;
    hl->hits[pos].inverted = inverted;

    if (hl->count == hl->cap) {
        hl->worst_err = hl->hits[hl->cap - 1].errors;
    }
}

static int hitlist_flush(const HitList *hl, uint32_t *out) {
    for (int i = 0; i < hl->count; i++) {
        uint32_t *dst = out + i * HIT_STRIDE_U32;
        dst[0] = (uint32_t)(hl->hits[i].bit_offset & 0xFFFFFFFFULL);
        dst[1] = (uint32_t)(hl->hits[i].bit_offset >> 32);
        dst[2] = hl->hits[i].stride;
        dst[3] = hl->hits[i].errors;
        dst[4] = hl->hits[i].mask_bits;
        dst[5] = hl->hits[i].sym_id;
        dst[6] = hl->hits[i].inverted;
        dst[7] = 0;
    }
    return hl->count;
}

/* ---------- Bit Reading Helpers ---------- */

static inline uint64_t load_u64_be(const uint8_t *p) {
    return ((uint64_t)p[0] << 56) | ((uint64_t)p[1] << 48) |
           ((uint64_t)p[2] << 40) | ((uint64_t)p[3] << 32) |
           ((uint64_t)p[4] << 24) | ((uint64_t)p[5] << 16) |
           ((uint64_t)p[6] << 8)  | ((uint64_t)p[7]);
}

static inline uint16_t read_row_bits(const uint8_t *buf, uint64_t bit_off, int width) {
    uint64_t bo = bit_off >> 3;
    int sh = (int)(bit_off & 7);
    uint32_t v = ((uint32_t)buf[bo] << 16) | ((uint32_t)buf[bo + 1] << 8) | (uint32_t)buf[bo + 2];
    v <<= sh;
    return (uint16_t)((v >> (24 - width)) & ((1U << width) - 1U));
}

/* ---------- Fast Contiguous Scanner (<= 64 bits: 8x8, 6x6, 5x7) ---------- */

static int scan_contiguous_u64(uint32_t start_byte, uint32_t end_byte,
                               int max_err_init, int exact_only,
                               uint32_t *out_hits, int max_hits) {
    if (!g_pi || g_pi_len < 16 || g_mask_bits == 0) return 0;

    int total_bits = g_width * g_height;
    uint32_t safe_end = g_pi_len - 9;
    if (end_byte > safe_end) end_byte = safe_end;
    if (start_byte >= end_byte) return 0;

    HitList hl;
    hitlist_init(&hl, max_hits, exact_only ? 0 : max_err_init);

    const uint8_t *pi = g_pi;
    const int n_vars = g_n_variants;
    const int allow_inv = g_allow_invert;
    const int mbits = g_mask_bits;
    const uint32_t stride = (uint32_t)g_width;

    uint64_t pats[MAX_VARIANTS];
    uint64_t masks[MAX_VARIANTS];
    uint8_t syms[MAX_VARIANTS];
    for (int v = 0; v < n_vars; v++) {
        pats[v] = g_vars[v].pat64;
        masks[v] = g_vars[v].mask64;
        syms[v] = g_vars[v].sym_id;
    }

    int fast_full64 = (total_bits == 64 && g_full_mask);
    int thresh = hl.worst_err;

    for (uint32_t byte_i = start_byte; byte_i < end_byte; byte_i++) {
        uint64_t w0 = load_u64_be(pi + byte_i);
        uint64_t next_b = (uint64_t)pi[byte_i + 8];
        uint64_t base_bit = (uint64_t)byte_i << 3;

        for (int sh = 0; sh < 8; sh++) {
            uint64_t tile = (sh == 0) ? w0 : ((w0 << sh) | (next_b >> (8 - sh)));

            if (fast_full64) {
                for (int v = 0; v < n_vars; v++) {
                    int err = __builtin_popcountll(tile ^ pats[v]);
                    if (err <= thresh) {
                        hitlist_try_add(&hl, base_bit + (uint64_t)sh, stride, (uint16_t)err, syms[v], 0);
                        if (!exact_only) thresh = hl.worst_err;
                    } else if (allow_inv && (64 - err) <= thresh) {
                        hitlist_try_add(&hl, base_bit + (uint64_t)sh, stride, (uint16_t)(64 - err), syms[v], 1);
                        if (!exact_only) thresh = hl.worst_err;
                    }
                }
            } else {
                for (int v = 0; v < n_vars; v++) {
                    int err = __builtin_popcountll((tile ^ pats[v]) & masks[v]);
                    if (err <= thresh) {
                        hitlist_try_add(&hl, base_bit + (uint64_t)sh, stride, (uint16_t)err, syms[v], 0);
                        if (!exact_only) thresh = hl.worst_err;
                    } else if (allow_inv && (mbits - err) <= thresh) {
                        hitlist_try_add(&hl, base_bit + (uint64_t)sh, stride, (uint16_t)(mbits - err), syms[v], 1);
                        if (!exact_only) thresh = hl.worst_err;
                    }
                }
            }
        }
    }

    return hitlist_flush(&hl, out_hits);
}

/* ---------- SIMD Helper: Load 16 shifted bytes at bit shift sh (0..7) ---------- */

#ifdef __wasm_simd128__
static inline v128_t load_16_shifted(const uint8_t *p, int sh) {
    v128_t a = wasm_v128_load(p);
    if (sh == 0) return a;
    v128_t b = wasm_v128_load(p + 1);
    return wasm_v128_or(wasm_i8x16_shl(a, sh), wasm_u8x16_shr(b, 8 - sh));
}
#endif

/* ---------- Multi-Stride & 16x16 SIMD Scanner ---------- */

static void scan_stride_8_simd(uint32_t stride, uint32_t start_byte, uint32_t end_byte,
                               int bit_step, int exact_only, HitList *hl) {
    const uint8_t *pi = g_pi;
    const int H = g_height;
    const int n_vars = g_n_variants;
    const int allow_inv = g_allow_invert;
    const int mbits = g_mask_bits;
    const int full_mask8 = (g_width == 8 && g_full_mask);
    const int half_h = H >> 1; /* 4 for 8x8, 3 for 6x6/5x7 */

    uint64_t max_row_bit_span = (uint64_t)(H - 1) * stride + 16;
    uint32_t max_row_byte_span = (uint32_t)((max_row_bit_span + 7) >> 3) + 18;
    if (g_pi_len <= max_row_byte_span) return;
    uint32_t safe_end = g_pi_len - max_row_byte_span;
    if (end_byte > safe_end) end_byte = safe_end;
    if (start_byte >= end_byte) return;

#ifdef __wasm_simd128__
    /* Pre-splat patterns, masks, and top-half constrained bit counts */
    v128_t v_pat[MAX_VARIANTS][8];
    v128_t v_msk[MAX_VARIANTS][8];
    int top_mbits[MAX_VARIANTS];
    for (int v = 0; v < n_vars; v++) {
        int tm = 0;
        for (int r = 0; r < H; r++) {
            v_pat[v][r] = wasm_i8x16_splat((int8_t)g_vars[v].pat_hi[r]);
            v_msk[v][r] = wasm_i8x16_splat((int8_t)g_vars[v].msk_hi[r]);
            if (r < half_h) tm += __builtin_popcount((unsigned)g_vars[v].msk_hi[r]);
        }
        top_mbits[v] = tm;
    }

    /* Precompute row byte offsets & shifts for all active bit shifts */
    uint32_t row_boff[8][8];
    int row_bsh[8][8];
    for (int sh = 0; sh < 8; sh += bit_step) {
        for (int r = 0; r < H; r++) {
            uint64_t b = (uint64_t)sh + (uint64_t)r * stride;
            row_boff[sh][r] = (uint32_t)(b >> 3);
            row_bsh[sh][r] = (int)(b & 7);
        }
    }

    /* L1 cache-blocked outer loop: keeps all 8 bit shifts hot in L1D cache */
    const uint32_t L1_BLOCK = 8192;
    int thresh = hl->worst_err;
    v128_t v_thresh = wasm_i8x16_splat((int8_t)thresh);
    v128_t v_inv_thresh = wasm_i8x16_splat((int8_t)(mbits - thresh));
    v128_t v_top_inv[MAX_VARIANTS];
    for (int v = 0; v < n_vars; v++) {
        int ti = top_mbits[v] - thresh;
        v_top_inv[v] = wasm_i8x16_splat((int8_t)(ti > 0 ? ti : 127));
    }

    for (uint32_t blk = start_byte; blk < end_byte; blk += L1_BLOCK) {
        uint32_t blk_end = blk + L1_BLOCK;
        if (blk_end > end_byte) blk_end = end_byte;

        for (int sh = 0; sh < 8; sh += bit_step) {
            const uint32_t *boff_r = row_boff[sh];
            const int *bsh_r = row_bsh[sh];
            /* Only use lazy half-row early exit when threshold is tight enough (<1% survival) */
            const int use_early_exit = (H == 8 && full_mask8 && thresh <= 7);

            for (uint32_t bi = blk; bi < blk_end; bi += 16) {
                v128_t rows[8];
                for (int r = 0; r < half_h; r++) {
                    rows[r] = load_16_shifted(pi + bi + boff_r[r], bsh_r[r]);
                }
                int loaded_bot = 0;
                if (!use_early_exit) {
                    for (int r = half_h; r < H; r++) {
                        rows[r] = load_16_shifted(pi + bi + boff_r[r], bsh_r[r]);
                    }
                    loaded_bot = 1;
                }

                for (int v = 0; v < n_vars; v++) {
                    v128_t acc = wasm_i8x16_splat(0);
                    if (full_mask8) {
                        for (int r = 0; r < half_h; r++) {
                            acc = wasm_i8x16_add(acc, wasm_i8x16_popcnt(wasm_v128_xor(rows[r], v_pat[v][r])));
                        }
                    } else {
                        for (int r = 0; r < half_h; r++) {
                            acc = wasm_i8x16_add(acc, wasm_i8x16_popcnt(wasm_v128_and(wasm_v128_xor(rows[r], v_pat[v][r]), v_msk[v][r])));
                        }
                    }

                    if (use_early_exit) {
                        v128_t cand = wasm_u8x16_le(acc, v_thresh);
                        if (allow_inv) {
                            cand = wasm_v128_or(cand, wasm_u8x16_ge(acc, v_top_inv[v]));
                        }
                        if (!wasm_i8x16_bitmask(cand)) continue;
                        if (!loaded_bot) {
                            for (int r = half_h; r < H; r++) {
                                rows[r] = load_16_shifted(pi + bi + boff_r[r], bsh_r[r]);
                            }
                            loaded_bot = 1;
                        }
                    }

                    if (full_mask8) {
                        for (int r = half_h; r < H; r++) {
                            acc = wasm_i8x16_add(acc, wasm_i8x16_popcnt(wasm_v128_xor(rows[r], v_pat[v][r])));
                        }
                    } else {
                        for (int r = half_h; r < H; r++) {
                            acc = wasm_i8x16_add(acc, wasm_i8x16_popcnt(wasm_v128_and(wasm_v128_xor(rows[r], v_pat[v][r]), v_msk[v][r])));
                        }
                    }

                    v128_t hit_mask = wasm_u8x16_le(acc, v_thresh);
                    if (allow_inv) {
                        hit_mask = wasm_v128_or(hit_mask, wasm_u8x16_ge(acc, v_inv_thresh));
                    }
                    int bm = wasm_i8x16_bitmask(hit_mask);
                    if (bm) {
                        uint8_t errs[16];
                        wasm_v128_store(errs, acc);
                        while (bm) {
                            int lane = __builtin_ctz(bm);
                            bm &= bm - 1;
                            uint32_t b_idx = bi + (uint32_t)lane;
                            if (b_idx >= end_byte) break;
                            int e = (int)errs[lane];
                            uint64_t boff = ((uint64_t)b_idx << 3) + (uint64_t)sh;
                            int updated = 0;
                            if (e <= thresh) {
                                hitlist_try_add(hl, boff, stride, (uint16_t)e, g_vars[v].sym_id, 0);
                                updated = 1;
                            } else if (allow_inv && (mbits - e) <= thresh) {
                                hitlist_try_add(hl, boff, stride, (uint16_t)(mbits - e), g_vars[v].sym_id, 1);
                                updated = 1;
                            }
                            if (updated && !exact_only && hl->worst_err != thresh) {
                                thresh = hl->worst_err;
                                v_thresh = wasm_i8x16_splat((int8_t)thresh);
                                v_inv_thresh = wasm_i8x16_splat((int8_t)(mbits - thresh));
                                for (int k = 0; k < n_vars; k++) {
                                    int ti = top_mbits[k] - thresh;
                                    v_top_inv[k] = wasm_i8x16_splat((int8_t)(ti > 0 ? ti : 127));
                                }
                            }
                        }
                    }
                }
            }
        }
    }
#else
    /* Scalar fallback (non-SIMD) */
    for (int sh = 0; sh < 8; sh += bit_step) {
        for (uint32_t bi = start_byte; bi < end_byte; bi++) {
            uint64_t base_bit = ((uint64_t)bi << 3) + (uint64_t)sh;
            uint8_t rows[8];
            for (int r = 0; r < H; r++) {
                uint64_t rb = base_bit + (uint64_t)r * stride;
                uint32_t rbo = (uint32_t)(rb >> 3);
                int rsh = (int)(rb & 7);
                rows[r] = (uint8_t)((((uint16_t)pi[rbo] << 8) | pi[rbo + 1]) >> (8 - rsh));
            }
            for (int v = 0; v < n_vars; v++) {
                int err = 0;
                for (int r = 0; r < H; r++) {
                    err += __builtin_popcount((unsigned)((rows[r] ^ g_vars[v].pat_hi[r]) & g_vars[v].msk_hi[r]));
                }
                if (err <= hl->worst_err) {
                    hitlist_try_add(hl, base_bit, stride, (uint16_t)err, g_vars[v].sym_id, 0);
                } else if (allow_inv && (mbits - err) <= hl->worst_err) {
                    hitlist_try_add(hl, base_bit, stride, (uint16_t)(mbits - err), g_vars[v].sym_id, 1);
                }
            }
        }
    }
#endif
}

static void scan_stride_16_simd(uint32_t stride, uint32_t start_byte, uint32_t end_byte,
                                int bit_step, int exact_only, HitList *hl) {
    const uint8_t *pi = g_pi;
    const int n_vars = g_n_variants;
    const int allow_inv = g_allow_invert;
    const int mbits = g_mask_bits;
    const int full_mask16 = g_full_mask;

    uint64_t max_row_bit_span = 15ULL * stride + 24;
    uint32_t max_row_byte_span = (uint32_t)((max_row_bit_span + 7) >> 3) + 18;
    if (g_pi_len <= max_row_byte_span) return;
    uint32_t safe_end = g_pi_len - max_row_byte_span;
    if (end_byte > safe_end) end_byte = safe_end;
    if (start_byte >= end_byte) return;

#ifdef __wasm_simd128__
    v128_t v_pat_hi[MAX_VARIANTS][16];
    v128_t v_pat_lo[MAX_VARIANTS][16];
    v128_t v_msk_hi[MAX_VARIANTS][16];
    v128_t v_msk_lo[MAX_VARIANTS][16];
    for (int v = 0; v < n_vars; v++) {
        for (int r = 0; r < 16; r++) {
            v_pat_hi[v][r] = wasm_i8x16_splat((int8_t)g_vars[v].pat_hi[r]);
            v_pat_lo[v][r] = wasm_i8x16_splat((int8_t)g_vars[v].pat_lo[r]);
            v_msk_hi[v][r] = wasm_i8x16_splat((int8_t)g_vars[v].msk_hi[r]);
            v_msk_lo[v][r] = wasm_i8x16_splat((int8_t)g_vars[v].msk_lo[r]);
        }
    }

    for (int sh = 0; sh < 8; sh += bit_step) {
        uint32_t row_boff[16];
        int row_bsh[16];
        for (int r = 0; r < 16; r++) {
            uint64_t b = (uint64_t)sh + (uint64_t)r * stride;
            row_boff[r] = (uint32_t)(b >> 3);
            row_bsh[r] = (int)(b & 7);
        }

        int thresh = hl->worst_err;
        v128_t v_thresh16 = wasm_i16x8_splat((int16_t)thresh);
        v128_t v_inv_thresh16 = wasm_i16x8_splat((int16_t)(mbits - thresh));

        for (uint32_t bi = start_byte; bi < end_byte; bi += 16) {
            v128_t r_hi[16], r_lo[16];
            for (int r = 0; r < 16; r++) {
                const uint8_t *p = pi + bi + row_boff[r];
                r_hi[r] = load_16_shifted(p, row_bsh[r]);
                r_lo[r] = load_16_shifted(p + 1, row_bsh[r]);
            }

            for (int v = 0; v < n_vars; v++) {
                /* Accumulate top 8 rows (max 128) and bottom 8 rows (max 128) separately to avoid u8 overflow */
                v128_t e0 = wasm_i8x16_splat(0);
                v128_t e1 = wasm_i8x16_splat(0);
                if (full_mask16) {
                    for (int r = 0; r < 8; r++) {
                        e0 = wasm_i8x16_add(e0, wasm_i8x16_popcnt(wasm_v128_xor(r_hi[r], v_pat_hi[v][r])));
                        e0 = wasm_i8x16_add(e0, wasm_i8x16_popcnt(wasm_v128_xor(r_lo[r], v_pat_lo[v][r])));
                    }
                    for (int r = 8; r < 16; r++) {
                        e1 = wasm_i8x16_add(e1, wasm_i8x16_popcnt(wasm_v128_xor(r_hi[r], v_pat_hi[v][r])));
                        e1 = wasm_i8x16_add(e1, wasm_i8x16_popcnt(wasm_v128_xor(r_lo[r], v_pat_lo[v][r])));
                    }
                } else {
                    for (int r = 0; r < 8; r++) {
                        e0 = wasm_i8x16_add(e0, wasm_i8x16_popcnt(wasm_v128_and(wasm_v128_xor(r_hi[r], v_pat_hi[v][r]), v_msk_hi[v][r])));
                        e0 = wasm_i8x16_add(e0, wasm_i8x16_popcnt(wasm_v128_and(wasm_v128_xor(r_lo[r], v_pat_lo[v][r]), v_msk_lo[v][r])));
                    }
                    for (int r = 8; r < 16; r++) {
                        e1 = wasm_i8x16_add(e1, wasm_i8x16_popcnt(wasm_v128_and(wasm_v128_xor(r_hi[r], v_pat_hi[v][r]), v_msk_hi[v][r])));
                        e1 = wasm_i8x16_add(e1, wasm_i8x16_popcnt(wasm_v128_and(wasm_v128_xor(r_lo[r], v_pat_lo[v][r]), v_msk_lo[v][r])));
                    }
                }

                /* Widen u8x16 -> u16x8 lo & hi, sum without overflow */
                v128_t sum_lo = wasm_i16x8_add(wasm_u16x8_extend_low_u8x16(e0), wasm_u16x8_extend_low_u8x16(e1));
                v128_t sum_hi = wasm_i16x8_add(wasm_u16x8_extend_high_u8x16(e0), wasm_u16x8_extend_high_u8x16(e1));

                v128_t m_lo = wasm_u16x8_le(sum_lo, v_thresh16);
                v128_t m_hi = wasm_u16x8_le(sum_hi, v_thresh16);
                if (allow_inv) {
                    m_lo = wasm_v128_or(m_lo, wasm_u16x8_ge(sum_lo, v_inv_thresh16));
                    m_hi = wasm_v128_or(m_hi, wasm_u16x8_ge(sum_hi, v_inv_thresh16));
                }
                int bm_lo = wasm_i16x8_bitmask(m_lo);
                int bm_hi = wasm_i16x8_bitmask(m_hi);
                if (bm_lo | bm_hi) {
                    uint16_t errs[16];
                    wasm_v128_store(errs, sum_lo);
                    wasm_v128_store(errs + 8, sum_hi);
                    int bm = bm_lo | (bm_hi << 8);
                    while (bm) {
                        int lane = __builtin_ctz(bm);
                        bm &= bm - 1;
                        uint32_t b_idx = bi + (uint32_t)lane;
                        if (b_idx >= end_byte) break;
                        int e = (int)errs[lane];
                        uint64_t boff = ((uint64_t)b_idx << 3) + (uint64_t)sh;
                        if (e <= thresh) {
                            hitlist_try_add(hl, boff, stride, (uint16_t)e, g_vars[v].sym_id, 0);
                            if (!exact_only && hl->worst_err != thresh) {
                                thresh = hl->worst_err;
                                v_thresh16 = wasm_i16x8_splat((int16_t)thresh);
                                v_inv_thresh16 = wasm_i16x8_splat((int16_t)(mbits - thresh));
                            }
                        } else if (allow_inv && (mbits - e) <= thresh) {
                            hitlist_try_add(hl, boff, stride, (uint16_t)(mbits - e), g_vars[v].sym_id, 1);
                            if (!exact_only && hl->worst_err != thresh) {
                                thresh = hl->worst_err;
                                v_thresh16 = wasm_i16x8_splat((int16_t)thresh);
                                v_inv_thresh16 = wasm_i16x8_splat((int16_t)(mbits - thresh));
                            }
                        }
                    }
                }
            }
        }
    }
#else
    (void)stride; (void)start_byte; (void)end_byte; (void)bit_step; (void)exact_only; (void)hl;
#endif
}

/* ---------- Public Search Entry Points ---------- */

EMSCRIPTEN_KEEPALIVE
int pipix_scan_contiguous(uint32_t start_byte, uint32_t end_byte,
                          int max_err_init, int exact_only,
                          uint32_t *out_hits, int max_hits) {
    if (!g_pi || g_mask_bits == 0) return 0;
    if (g_width <= 8 && g_height <= 8) {
        return scan_contiguous_u64(start_byte, end_byte, max_err_init, exact_only, out_hits, max_hits);
    }
    HitList hl;
    hitlist_init(&hl, max_hits, exact_only ? 0 : max_err_init);
    scan_stride_16_simd((uint32_t)g_width, start_byte, end_byte, 1, exact_only, &hl);
    return hitlist_flush(&hl, out_hits);
}

EMSCRIPTEN_KEEPALIVE
int pipix_scan_strides(int stride_start, int stride_end,
                       uint32_t start_byte, uint32_t end_byte,
                       int bit_step, int max_err_init, int exact_only,
                       uint32_t *out_hits, int max_hits) {
    if (!g_pi || g_mask_bits == 0) return 0;
    if (bit_step < 1) bit_step = 1;
    HitList hl;
    hitlist_init(&hl, max_hits, exact_only ? 0 : max_err_init);
    for (int s = stride_start; s < stride_end; s++) {
        if (g_width <= 8 && g_height <= 8) {
            scan_stride_8_simd((uint32_t)s, start_byte, end_byte, bit_step, exact_only, &hl);
        } else {
            scan_stride_16_simd((uint32_t)s, start_byte, end_byte, bit_step, exact_only, &hl);
        }
    }
    return hitlist_flush(&hl, out_hits);
}

/* ---------- Tile & Hex Context Extraction ---------- */

/*
 * Extracts the raw tile bits from g_pi at (bit_offset, stride, width, height)
 * into out_raw (width*height bytes, 0 or 1), AND the D4+polarity aligned tile
 * (matching the user's canvas orientation) into out_aligned (width*height bytes).
 */
EMSCRIPTEN_KEEPALIVE
int pipix_extract_tile(double bit_offset_d, int stride, int width, int height,
                       int sym_id, int inverted,
                       uint8_t *out_raw, uint8_t *out_aligned) {
    if (!g_pi || bit_offset_d < 0) return 0;
    uint64_t bit_off = (uint64_t)bit_offset_d;
    uint64_t last_bit = bit_off + (uint64_t)(height - 1) * (uint64_t)stride + (uint64_t)width;
    if (((last_bit + 7) >> 3) + 2 > g_pi_len) return 0;

    for (int y = 0; y < height; y++) {
        uint16_t row = read_row_bits(g_pi, bit_off + (uint64_t)y * (uint64_t)stride, width);
        for (int x = 0; x < width; x++) {
            out_raw[y * width + x] = (uint8_t)((row >> (width - 1 - x)) & 1);
        }
    }

    /*
     * During pipix_set_pattern:
     *   variant[y, x] = user_bits[oy, ox] where (ox, oy) = transform_coord(sym, w, h, x, y).
     * So raw_pi[y, x] corresponds to user position (ox, oy)!
     */
    for (int y = 0; y < height; y++) {
        for (int x = 0; x < width; x++) {
            int ox, oy;
            transform_coord(sym_id, width, height, x, y, &ox, &oy);
            uint8_t b = out_raw[y * width + x];
            if (inverted) b ^= 1;
            out_aligned[oy * width + ox] = b;
        }
    }
    return 1;
}

/* Extracts n_hex hex digits (0..15) starting at 0-indexed hex digit d_start */
EMSCRIPTEN_KEEPALIVE
int pipix_extract_hex(double hex_start_d, int n_hex, uint8_t *out_hex) {
    if (!g_pi || hex_start_d < 0 || n_hex <= 0) return 0;
    uint64_t d0 = (uint64_t)hex_start_d;
    for (int i = 0; i < n_hex; i++) {
        uint64_t d = d0 + (uint64_t)i;
        uint64_t bo = d >> 1;
        if (bo >= g_pi_len) return i;
        out_hex[i] = (d & 1) ? (g_pi[bo] & 0x0F) : (g_pi[bo] >> 4);
    }
    return n_hex;
}

/* ---------- Independent Bellard BBP Verifier ---------- */

static inline uint64_t mulmod_u64(uint64_t a, uint64_t b, uint64_t m) {
    return (uint64_t)(((__uint128_t)a * b) % m);
}

static uint64_t powmod_u64(uint64_t base, uint64_t exp, uint64_t mod) {
    if (mod == 1) return 0;
    uint64_t res = 1;
    base %= mod;
    while (exp > 0) {
        if (exp & 1) res = mulmod_u64(res, base, mod);
        base = mulmod_u64(base, base, mod);
        exp >>= 1;
    }
    return res;
}

static double bellard_series(int64_t b_eff, uint64_t a, uint64_t c) {
    double sum = 0.0;
    int64_t max_k = (b_eff >= 0) ? (b_eff / 10) : -1;

    for (int64_t k = 0; k <= max_k; k++) {
        uint64_t denom = a * (uint64_t)k + c;
        uint64_t exp = (uint64_t)(b_eff - 10 * k);
        uint64_t r = powmod_u64(2, exp, denom);
        double term = (double)r / (double)denom;
        if (k & 1) sum -= term;
        else sum += term;
        sum -= floor(sum);
    }

    int64_t k = max_k + 1;
    if (k < 0) k = 0;
    for (int i = 0; i < 20; i++, k++) {
        int64_t p = b_eff - 10 * k;
        double num = ldexp(1.0, (int)p);
        double denom = (double)(a * (uint64_t)k + c);
        double term = num / denom;
        if (term < 1e-17) break;
        if (k & 1) sum -= term;
        else sum += term;
    }
    sum -= floor(sum);
    return sum;
}

/* Returns 24 reliable bits of pi starting at 0-indexed fractional bit offset b */
EMSCRIPTEN_KEEPALIVE
uint32_t pipix_bellard_bits24(double bit_offset_d) {
    uint64_t b = (uint64_t)bit_offset_d;
    int64_t base = (int64_t)b - 6;
    double s = 0.0;
    s -= bellard_series(base + 5, 4, 1);
    s -= bellard_series(base + 0, 4, 3);
    s += bellard_series(base + 8, 10, 1);
    s -= bellard_series(base + 6, 10, 3);
    s -= bellard_series(base + 2, 10, 5);
    s -= bellard_series(base + 2, 10, 7);
    s += bellard_series(base + 0, 10, 9);
    s -= floor(s);
    if (s < 0.0) s += 1.0;
    return (uint32_t)floor(s * 16777216.0);
}

/*
 * Verifies a single row (width <= 16 bits) at bit_offset_d via Bellard's formula.
 * Returns the Bellard-computed row bits (LSB-aligned width bits) in low 16 bits,
 * and bit 16 = 1 if it matches g_pi (when loaded), 0 otherwise.
 */
EMSCRIPTEN_KEEPALIVE
uint32_t pipix_bellard_verify_row(double bit_offset_d, int width) {
    uint32_t b24 = pipix_bellard_bits24(bit_offset_d);
    uint32_t bbp_row = (b24 >> (24 - width)) & ((1U << width) - 1U);
    uint32_t match = 0;
    if (g_pi && bit_offset_d >= 0) {
        uint64_t bo = (uint64_t)bit_offset_d;
        if (((bo + (uint64_t)width + 7) >> 3) + 2 <= g_pi_len) {
            uint32_t file_row = read_row_bits(g_pi, bo, width);
            if (file_row == bbp_row) match = 1;
        }
    }
    return bbp_row | (match << 16);
}
