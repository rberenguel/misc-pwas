/*
 * gen_pi_bits.c — Compute binary fractional bits of pi via Chudnovsky binary splitting (GMP)
 * and self-verify against Bellard's BBP-type formula.
 *
 * Outputs:
 *   pi_bits_4m.bin            (4 MiB = 33,554,432 bits)
 *   data/pi_128m.part0..part7 (8 x 16 MiB = 128 MiB = 1,073,741,824 bits = 2^30 bits)
 *
 * Build:
 *   clang -O3 -I/opt/homebrew/include -L/opt/homebrew/lib -lgmp -lm scripts/gen_pi_bits.c -o scripts/gen_pi_bits
 */

#include <gmp.h>
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#define C3_OVER_24 10939058860032000ULL /* 640320^3 / 24 */
#define BITS_PER_TERM 47.11041313821584202247 /* log2(151931373056000) */

typedef struct {
    mpz_t P, Q, T;
} BSplit;

static void bs_init(BSplit *s) {
    mpz_init(s->P);
    mpz_init(s->Q);
    mpz_init(s->T);
}

static void bs_clear(BSplit *s) {
    mpz_clear(s->P);
    mpz_clear(s->Q);
    mpz_clear(s->T);
}

static void chudnovsky_bs(uint64_t a, uint64_t b, BSplit *res) {
    if (b - a == 1) {
        if (a == 0) {
            mpz_set_ui(res->P, 1);
            mpz_set_ui(res->Q, 1);
            mpz_set_ui(res->T, 13591409UL);
        } else {
            mpz_t t1;
            mpz_init(t1);
            mpz_set_ui(res->P, 6 * a - 5);
            mpz_mul_ui(res->P, res->P, 2 * a - 1);
            mpz_mul_ui(res->P, res->P, 6 * a - 1);

            mpz_set_ui(res->Q, a);
            mpz_mul_ui(res->Q, res->Q, a);
            mpz_mul_ui(res->Q, res->Q, a);
            mpz_mul_ui(res->Q, res->Q, C3_OVER_24);

            mpz_set_ui(t1, 545140134UL);
            mpz_mul_ui(t1, t1, a);
            mpz_add_ui(t1, t1, 13591409UL);
            mpz_mul(res->T, res->P, t1);
            if (a & 1) mpz_neg(res->T, res->T);
            mpz_clear(t1);
        }
    } else {
        uint64_t m = a + (b - a) / 2;
        BSplit left, right;
        bs_init(&left);
        bs_init(&right);
        chudnovsky_bs(a, m, &left);
        chudnovsky_bs(m, b, &right);

        mpz_mul(res->P, left.P, right.P);
        mpz_mul(res->Q, left.Q, right.Q);
        mpz_mul(res->T, left.T, right.Q);
        mpz_t tmp;
        mpz_init(tmp);
        mpz_mul(tmp, left.P, right.T);
        mpz_add(res->T, res->T, tmp);
        mpz_clear(tmp);

        bs_clear(&left);
        bs_clear(&right);
    }
}

/* ---------- Bellard's formula for independent bit verification ---------- */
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

static uint32_t bellard_bits32(uint64_t b) {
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
    return (uint32_t)floor(s * 4294967296.0);
}

static uint32_t read_bits32_be(const uint8_t *buf, uint64_t bit_off) {
    uint64_t byte_off = bit_off >> 3;
    int shift = (int)(bit_off & 7);
    uint64_t v = ((uint64_t)buf[byte_off] << 32) |
                 ((uint64_t)buf[byte_off + 1] << 24) |
                 ((uint64_t)buf[byte_off + 2] << 16) |
                 ((uint64_t)buf[byte_off + 3] << 8) |
                 ((uint64_t)buf[byte_off + 4]);
    return (uint32_t)((v >> (8 - shift)) & 0xFFFFFFFFULL);
}

static double now_sec(void) {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return ts.tv_sec + ts.tv_nsec * 1e-9;
}

int main(void) {
    const size_t COMPACT_BYTES = 4UL * 1024UL * 1024UL;     /* 4 MiB = 33,554,432 bits */
    const size_t CHUNK_BYTES   = 16UL * 1024UL * 1024UL;    /* 16 MiB per chunk (GitHub-safe) */
    const int    NUM_CHUNKS    = 16;                        /* 16 x 16 MiB = 256 MiB = 2^31 bits */
    const size_t TOTAL_BYTES   = CHUNK_BYTES * (size_t)NUM_CHUNKS;
    const size_t TARGET_BITS   = TOTAL_BYTES * 8UL;
    const size_t GUARD_BITS    = 512;
    const size_t PREC_BITS     = TARGET_BITS + GUARD_BITS;
    const uint64_t TERMS       = (uint64_t)(PREC_BITS / BITS_PER_TERM) + 32;

    printf("Computing %zu bits (%zu MiB = 2^31 bits) of pi via Chudnovsky binary splitting (%llu terms)...\n",
           TARGET_BITS, TOTAL_BYTES / (1024 * 1024), (unsigned long long)TERMS);
    fflush(stdout);

    double t0 = now_sec();
    BSplit bs;
    bs_init(&bs);
    chudnovsky_bs(0, TERMS, &bs);
    double t1 = now_sec();
    printf("  Binary splitting done in %.2f s\n", t1 - t0);
    fflush(stdout);

    mpz_t sqrt_val, num, pi_fixed;
    mpz_init(sqrt_val);
    mpz_init(num);
    mpz_init(pi_fixed);

    mpz_set_ui(sqrt_val, 10005UL);
    mpz_mul_2exp(sqrt_val, sqrt_val, 2 * PREC_BITS);
    mpz_sqrt(sqrt_val, sqrt_val);
    double t2 = now_sec();
    printf("  isqrt(10005) done in %.2f s\n", t2 - t1);
    fflush(stdout);

    mpz_mul_ui(num, bs.Q, 426880UL);
    mpz_mul(num, num, sqrt_val);
    mpz_clear(sqrt_val);
    mpz_clear(bs.P);
    mpz_clear(bs.Q);

    mpz_tdiv_q(pi_fixed, num, bs.T);
    mpz_clear(num);
    mpz_clear(bs.T);
    double t3 = now_sec();
    printf("  Final division done in %.2f s\n", t3 - t2);
    fflush(stdout);

    mpz_tdiv_q_2exp(pi_fixed, pi_fixed, GUARD_BITS);

    mpz_t int_part;
    mpz_init(int_part);
    mpz_tdiv_q_2exp(int_part, pi_fixed, TARGET_BITS);
    if (mpz_cmp_ui(int_part, 3) != 0) {
        fprintf(stderr, "ERROR: integer part of pi != 3!\n");
        return 1;
    }
    mpz_clear(int_part);

    mpz_t three_shifted;
    mpz_init_set_ui(three_shifted, 3);
    mpz_mul_2exp(three_shifted, three_shifted, TARGET_BITS);
    mpz_sub(pi_fixed, pi_fixed, three_shifted);
    mpz_clear(three_shifted);

    uint8_t *buf = (uint8_t *)calloc(TOTAL_BYTES, 1);
    if (!buf) {
        fprintf(stderr, "ERROR: OOM allocating %zu bytes\n", TOTAL_BYTES);
        return 1;
    }
    size_t count = 0;
    uint8_t *exported = (uint8_t *)mpz_export(NULL, &count, 1, 1, 1, 0, pi_fixed);
    mpz_clear(pi_fixed);
    if (!exported || count > TOTAL_BYTES) {
        fprintf(stderr, "ERROR: unexpected export size %zu (expected <= %zu)\n", count, TOTAL_BYTES);
        return 1;
    }
    memcpy(buf + (TOTAL_BYTES - count), exported, count);
    free(exported);

    const uint8_t expected16[16] = {
        0x24, 0x3F, 0x6A, 0x88, 0x85, 0xA3, 0x08, 0xD3,
        0x13, 0x19, 0x8A, 0x2E, 0x03, 0x70, 0x73, 0x44
    };
    if (memcmp(buf, expected16, 16) != 0) {
        fprintf(stderr, "ERROR: First 16 bytes mismatch!\n");
        return 1;
    }

    /* Write Compact 4 MiB and 8 x 16 MiB chunks immediately before Bellard check */
    FILE *f4 = fopen("pi_bits_4m.bin", "wb");
    if (!f4 || fwrite(buf, 1, COMPACT_BYTES, f4) != COMPACT_BYTES) {
        fprintf(stderr, "ERROR: failed writing pi_bits_4m.bin\n");
        return 1;
    }
    fclose(f4);

    for (int c = 0; c < NUM_CHUNKS; c++) {
        char path[128];
        snprintf(path, sizeof(path), "data/pi_128m.part%d", c);
        FILE *fc = fopen(path, "wb");
        if (!fc || fwrite(buf + (size_t)c * CHUNK_BYTES, 1, CHUNK_BYTES, fc) != CHUNK_BYTES) {
            fprintf(stderr, "ERROR: failed writing %s\n", path);
            return 1;
        }
        fclose(fc);
    }
    printf("  Wrote pi_bits_4m.bin (4 MiB) + 16 x 16 MiB chunks (data/pi_128m.part0..15) in %.2f s\n", now_sec() - t0);
    fflush(stdout);

    /* Independent Bellard BBP spot-check verification (including end of 128M & 256M!) */
    uint64_t check_offsets[] = {
        0,
        1000003,
        167772096ULL,                /* end of 20 MiB (known: A111AFAA) */
        1073741760ULL,               /* end of 128 MiB (known: 8293097A) */
        TOTAL_BYTES * 8UL - 64       /* end of 256 MiB (bit 2,147,483,584!) */
    };
    int n_checks = (int)(sizeof(check_offsets) / sizeof(check_offsets[0]));
    printf("Verifying %d bit offsets via independent Bellard formula...\n", n_checks);
    fflush(stdout);
    for (int i = 0; i < n_checks; i++) {
        uint64_t off = check_offsets[i];
        uint32_t got = read_bits32_be(buf, off);
        uint32_t bbp = bellard_bits32(off);
        int match32 = (got == bbp);
        int match24 = ((got >> 8) == (bbp >> 8));
        printf("  bit %11llu: file=%08X  bellard=%08X  [%s]\n",
               (unsigned long long)off, got, bbp,
               match32 ? "EXACT 32b" : (match24 ? "MATCH 24b" : "MISMATCH!"));
        fflush(stdout);
        if (!match24) {
            fprintf(stderr, "ERROR: Bellard verification failed at bit %llu!\n", (unsigned long long)off);
            return 1;
        }
    }

    free(buf);
    printf("All done & verified in %.2f s total.\n", now_sec() - t0);
    return 0;
}
