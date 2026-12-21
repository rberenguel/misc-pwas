#!/usr/bin/env python3
"""Fetch an unbiased, multi-shell bright-star catalog from ESA Gaia DR3 TAP
and merge with HYG's brightest stars (where Gaia saturates at G < 3.5).

Produces:
  data/gaia_stars.bin  (same FCUK v1 binary format, sorted by absmag ascending!)
  data/gaia_meta.tsv   (matching metadata with real HYG/Gaia names)
"""

import csv
import gzip
import io
import math
import struct
import sys
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
HYG_RAW = DATA_DIR / "hyg_raw.csv.gz"
GAIA_CACHE = DATA_DIR / "gaia_dr3_shells.csv.gz"
BIN_PATH = DATA_DIR / "gaia_stars.bin"
META_PATH = DATA_DIR / "gaia_meta.tsv"

TAP_URLS = [
    "https://gea.esac.esa.int/tap-server/tap/sync",
    "https://gaia.ari.uni-heidelberg.de/tap/sync",
]

# Multi-shell unbiased Milky Way bright-star selection:
# M_G = phot_g_mean_mag + 5 * log10(parallax_mas) - 10
# Every shell has strict parallax_over_error > 8 so 3D positions are rock-solid!
#   Shell 1: d <= 250 pc (parallax >= 4.0),   M_G <= 4.2  (A/F/G + giants nearby)
#   Shell 2: 250..600 pc (parallax >= 1.667), M_G <= 2.0  (Orion OB1, Sco-Cen, Vela, Perseus)
#   Shell 3: 600..2000 pc (parallax >= 0.5),  M_G <= -0.8 (Carina, Cygnus, Double Cluster, supergiants)
WHERE_CLAUSE = """
parallax_over_error > 8
AND phot_g_mean_mag IS NOT NULL
AND (
    (parallax >= 4.0 AND (phot_g_mean_mag + 5.0 * LOG10(parallax) - 10.0) <= 4.2)
 OR (parallax >= 1.6667 AND parallax < 4.0 AND (phot_g_mean_mag + 5.0 * LOG10(parallax) - 10.0) <= 2.0)
 OR (parallax >= 0.5 AND parallax < 1.6667 AND (phot_g_mean_mag + 5.0 * LOG10(parallax) - 10.0) <= -0.8)
)
""".strip()

WHERE_CLAUSE_DEEP = """
parallax_over_error > 8
AND phot_g_mean_mag IS NOT NULL
AND (
    (parallax >= 2.857 AND (phot_g_mean_mag + 5.0 * LOG10(parallax) - 10.0) <= 4.6)
 OR (parallax >= 1.25 AND parallax < 2.857 AND (phot_g_mean_mag + 5.0 * LOG10(parallax) - 10.0) <= 2.2)
 OR (parallax >= 0.4545 AND parallax < 1.25 AND (phot_g_mean_mag + 5.0 * LOG10(parallax) - 10.0) <= -0.5)
)
""".strip()

COUNT_QUERY = f"SELECT COUNT(*) AS n FROM gaiadr3.gaia_source WHERE {WHERE_CLAUSE}"

FETCH_QUERY = f"""
SELECT source_id, ra, dec, parallax, phot_g_mean_mag, bp_rp
FROM gaiadr3.gaia_source
WHERE {WHERE_CLAUSE}
""".strip()


def run_tap_query(query: str, timeout: int = 180) -> bytes:
    params = urllib.parse.urlencode({
        "REQUEST": "doQuery",
        "LANG": "ADQL",
        "FORMAT": "csv",
        "MAXREC": "2000000",
        "QUERY": query,
    }).encode("utf-8")
    last_err = None
    for url in TAP_URLS:
        print(f"Querying {url} ...", flush=True)
        try:
            req = urllib.request.Request(
                url,
                data=params,
                headers={"User-Agent": "fcuk-gaia-fetcher/0.1"},
            )
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except Exception as e:
            print(f"  Failed ({url}): {e}", flush=True)
            last_err = e
    raise RuntimeError(f"All TAP endpoints failed: {last_err}")


def bp_rp_to_bv(bp_rp: float) -> float:
    """Rough conversion from Gaia (BP-RP) color to Johnson (B-V) for spectral rendering."""
    # Empirically B-V ≈ 0.78 * (BP-RP) - 0.05 across main sequence
    return max(-0.4, min(2.0, 0.78 * bp_rp - 0.05))


def fetch_gaia():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if GAIA_CACHE.exists() and GAIA_CACHE.stat().st_size > 1_000_000:
        print(f"Using cached {GAIA_CACHE} ({GAIA_CACHE.stat().st_size / 1e6:.2f} MB)")
        return

    print("Running Gaia DR3 multi-shell ADQL query (this may take 30-90s)...", flush=True)
    raw_csv = run_tap_query(FETCH_QUERY, timeout=300)
    print(f"Downloaded {len(raw_csv) / 1e6:.2f} MB CSV from Gaia DR3.", flush=True)
    with gzip.open(GAIA_CACHE, "wb", compresslevel=6) as gz:
        gz.write(raw_csv)
    print(f"Cached compressed CSV -> {GAIA_CACHE} ({GAIA_CACHE.stat().st_size / 1e6:.2f} MB)")


def count_gaia():
    raw = run_tap_query(COUNT_QUERY, timeout=60)
    print(raw.decode("utf-8", errors="replace").strip())


def pack_merged():
    """Merge HYG bright/named stars (Earth mag <= 6.5, where Gaia saturates or loses proper names)
    with all Gaia DR3 stars, deduplicating by 3D/angular proximity for bright stars."""
    stars = []  # (absmag, x, y, z, ci, dist, id_str, name, proper, spect)
    hyg_bright_dirs = []  # (ux, uy, uz, earth_mag) for deduplicating against Gaia

    # 1. Load HYG stars with Earth apparent mag <= 6.5 (plus Sol) so we keep ALL naked-eye named
    # stars (Sirius, Betelgeuse, Rigel, Vega, Cassiopeia, Orion, Big Dipper) with exact proper names!
    hyg_kept = 0
    if HYG_RAW.exists():
        with gzip.open(HYG_RAW, "rt", encoding="utf-8", errors="replace") as f:
            for row in csv.DictReader(f):
                try:
                    dist = float(row["dist"])
                    x = float(row["x"])
                    y = float(row["y"])
                    z = float(row["z"])
                    absmag = float(row["absmag"])
                    mag = float(row["mag"])
                except (KeyError, ValueError, TypeError):
                    continue
                if not all(math.isfinite(v) for v in (dist, x, y, z, absmag, mag)):
                    continue
                if dist >= 99999.0 or dist < 0.0:
                    continue
                # Keep Sol and Earth-bright stars (mag <= 6.2) from HYG
                if dist > 0.0 and mag > 6.2:
                    continue
                ci_str = (row.get("ci") or "").strip()
                try:
                    ci = float(ci_str) if ci_str else 0.65
                except ValueError:
                    ci = 0.65
                name = ""
                for field in ("proper", "bf", "gl"):
                    v = (row.get(field) or "").strip()
                    if v:
                        name = v
                        break
                if not name:
                    hip = (row.get("hip") or "").strip()
                    hd = (row.get("hd") or "").strip()
                    name = f"HIP {hip}" if hip else (f"HD {hd}" if hd else f"HYG {row.get('id', '?')}")
                proper = (row.get("proper") or "").strip()
                spect = (row.get("spect") or "").strip()
                stars.append((absmag, x, y, z, ci, dist, f"HYG{row.get('id','')}", name, proper, spect))
                hyg_kept += 1
                if dist > 0.0:
                    inv_d = 1.0 / dist
                    hyg_bright_dirs.append((x * inv_d, y * inv_d, z * inv_d, mag))

    print(f"Kept {hyg_kept:,} bright/named stars from HYG (including Sol).")

    # Build a simple spatial hash on unit sphere (2-deg bins) to deduplicate Gaia stars already in HYG (mag <= 6.2)
    hyg_grid: dict[tuple[int, int], list[tuple[float, float, float]]] = {}
    for ux, uy, uz, _ in hyg_bright_dirs:
        bx = int(math.floor(ux * 30.0))
        by = int(math.floor(uy * 30.0))
        # Use (dec_bin, ra_bin) for clean angular lookup
        dec_b = int(math.floor(math.asin(max(-1.0, min(1.0, uz))) * 57.29578))
        ra_b = int(math.floor(math.atan2(uy, ux) * 57.29578))
        hyg_grid.setdefault((dec_b, ra_b), []).append((ux, uy, uz))

    gaia_added = 0
    gaia_dups = 0
    with gzip.open(GAIA_CACHE, "rt", encoding="utf-8", errors="replace") as f:
        reader = csv.DictReader(f)
        for row in reader:
            try:
                ra_deg = float(row["ra"])
                dec_deg = float(row["dec"])
                plx_mas = float(row["parallax"])
                g_mag = float(row["phot_g_mean_mag"])
            except (KeyError, ValueError, TypeError):
                continue
            if plx_mas <= 0.0 or not math.isfinite(g_mag):
                continue

            dist_pc = 1000.0 / plx_mas
            ra_rad = math.radians(ra_deg)
            dec_rad = math.radians(dec_deg)
            cos_d = math.cos(dec_rad)
            ux = cos_d * math.cos(ra_rad)
            uy = cos_d * math.sin(ra_rad)
            uz = math.sin(dec_rad)

            # Deduplicate Earth-bright Gaia stars (G <= 6.6) against HYG bright stars within 0.15 deg
            if g_mag <= 6.6:
                dec_b = int(math.floor(dec_deg))
                ra_b = int(math.floor(math.atan2(uy, ux) * 57.29578))
                is_dup = False
                for dd in (-1, 0, 1):
                    for dr in (-1, 0, 1):
                        for hx, hy, hz in hyg_grid.get((dec_b + dd, ra_b + dr), ()):
                            if ux * hx + uy * hy + uz * hz > 0.999996:  # ~0.16 deg
                                is_dup = True
                                break
                        if is_dup:
                            break
                    if is_dup:
                        break
                if is_dup:
                    gaia_dups += 1
                    continue

            x = ux * dist_pc
            y = uy * dist_pc
            z = uz * dist_pc
            # Absolute magnitude M_G = G + 5*log10(parallax_mas) - 10
            absmag = g_mag + 5.0 * math.log10(plx_mas) - 10.0

            bp_rp_s = (row.get("bp_rp") or "").strip()
            try:
                ci = bp_rp_to_bv(float(bp_rp_s)) if bp_rp_s else 0.65
            except ValueError:
                ci = 0.65

            sid = (row.get("source_id") or "").strip()
            short_name = f"Gaia {sid[-8:]}" if len(sid) >= 8 else f"Gaia {sid}"
            stars.append((absmag, x, y, z, ci, dist_pc, sid, short_name, "", ""))
            gaia_added += 1

    stars.sort(key=lambda s: s[0])
    print(f"Added {gaia_added:,} Gaia DR3 stars (deduplicated {gaia_dups:,} bright HYG overlaps).")
    print(f"TOTAL merged unbiased catalog: {len(stars):,} stars!")

    within_200 = sum(1 for s in stars if s[5] <= 200.0)
    within_500 = sum(1 for s in stars if s[5] <= 500.0)
    lum_m0 = sum(1 for s in stars if s[0] <= 0.0)
    lum_m2 = sum(1 for s in stars if s[0] <= 2.0)
    print(f"Within 200 pc: {within_200:,} | 500 pc: {within_500:,} | M <= 0: {lum_m0:,} | M <= 2: {lum_m2:,}")

    with open(BIN_PATH, "wb") as out:
        out.write(struct.pack("<4sIII", b"FCUK", 1, len(stars), 0))
        for s in stars:
            absmag, x, y, z, ci = s[0], s[1], s[2], s[3], s[4]
            out.write(struct.pack("<fffff", x, y, z, absmag, ci))

    with open(META_PATH, "w", encoding="utf-8", newline="\n") as mf:
        mf.write("idx\thyg_id\tname\tproper\tbf\thip\thd\tdist\tspect\n")
        for idx, s in enumerate(stars):
            _, _, _, _, _, dist, sid, name, proper, spect = s
            mf.write(f"{idx}\t{sid}\t{name}\t{proper}\t\t\t\t{dist:.3f}\t{spect}\n")

    print(f"Wrote {BIN_PATH} ({BIN_PATH.stat().st_size / 1e6:.2f} MB) and {META_PATH} ({META_PATH.stat().st_size / 1e6:.2f} MB)")


if __name__ == "__main__":
    if "--deep" in sys.argv:
        WHERE_CLAUSE = WHERE_CLAUSE_DEEP
        COUNT_QUERY = f"SELECT COUNT(*) AS n FROM gaiadr3.gaia_source WHERE {WHERE_CLAUSE}"
        FETCH_QUERY = f"SELECT source_id, ra, dec, parallax, phot_g_mean_mag, bp_rp FROM gaiadr3.gaia_source WHERE {WHERE_CLAUSE}"
        GAIA_CACHE = DATA_DIR / "gaia_dr3_deep.csv.gz"
        BIN_PATH = DATA_DIR / "gaia_deep_stars.bin"
        META_PATH = DATA_DIR / "gaia_deep_meta.tsv"
    if "--count" in sys.argv:
        count_gaia()
    elif "--fetch-only" in sys.argv:
        fetch_gaia()
    elif "--pack-only" in sys.argv:
        pack_merged()
    else:
        fetch_gaia()
        pack_merged()
