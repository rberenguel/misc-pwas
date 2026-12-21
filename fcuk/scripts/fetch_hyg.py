#!/usr/bin/env python3
"""Download and pack the HYG stellar catalog into a compact binary for fcuk."""

import csv
import gzip
import json
import math
import os
import struct
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
RAW_PATH = DATA_DIR / "hyg_raw.csv.gz"
BIN_PATH = DATA_DIR / "stars.bin"
META_PATH = DATA_DIR / "meta.tsv"

CODEBERG_API = "https://codeberg.org/api/v1/repos/astronexus/hyg/contents/data/hyg/CURRENT"
FALLBACK_URLS = [
    "https://codeberg.org/astronexus/hyg/raw/branch/main/data/hyg/CURRENT/hyg_v42.csv.gz",
    "https://codeberg.org/astronexus/hyg/raw/branch/main/data/hyg/CURRENT/hyg_v41.csv.gz",
    "https://codeberg.org/astronexus/hyg/raw/branch/main/data/hyg/CURRENT/hygdata_v41.csv.gz",
    "https://www.astronexus.com/downloads/catalogs/hygdata_v41.csv.gz",
]


def discover_download_url() -> list[str]:
    urls = []
    try:
        req = urllib.request.Request(CODEBERG_API, headers={"User-Agent": "fcuk-catalog-fetcher/0.1"})
        with urllib.request.urlopen(req, timeout=20) as resp:
            items = json.loads(resp.read().decode("utf-8"))
            for item in items:
                name = item.get("name", "")
                dl = item.get("download_url")
                if name.endswith(".csv.gz") and dl:
                    urls.append(dl)
            # Prefer highest version name if multiple
            urls.sort(reverse=True)
    except Exception as e:
        print(f"Note: Codeberg API lookup failed ({e}), trying fallback URLs...", file=sys.stderr)
    return urls + FALLBACK_URLS


def download_hyg():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if RAW_PATH.exists() and RAW_PATH.stat().st_size > 1_000_000:
        print(f"Using cached {RAW_PATH} ({RAW_PATH.stat().st_size / 1e6:.2f} MB)")
        return

    for url in discover_download_url():
        print(f"Trying {url} ...")
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "fcuk-catalog-fetcher/0.1"})
            with urllib.request.urlopen(req, timeout=60) as resp:
                data = resp.read()
                if len(data) < 500_000:
                    print(f"  Too small ({len(data)} bytes), skipping.")
                    continue
                RAW_PATH.write_bytes(data)
                print(f"  Downloaded {len(data) / 1e6:.2f} MB -> {RAW_PATH}")
                return
        except Exception as e:
            print(f"  Failed: {e}")

    sys.exit("ERROR: Could not download HYG catalog from any URL.")


def best_display_name(row: dict) -> str:
    for field in ("proper", "bf", "gl"):
        v = (row.get(field) or "").strip()
        if v:
            return v
    hip = (row.get("hip") or "").strip()
    if hip:
        return f"HIP {hip}"
    hd = (row.get("hd") or "").strip()
    if hd:
        return f"HD {hd}"
    hr = (row.get("hr") or "").strip()
    if hr:
        return f"HR {hr}"
    return f"HYG {row.get('id', '?').strip()}"


def pack_hyg():
    stars = []
    total = 0
    skipped_dist = 0
    skipped_parse = 0

    with gzip.open(RAW_PATH, "rt", encoding="utf-8", errors="replace") as f:
        reader = csv.DictReader(f)
        for row in reader:
            total += 1
            try:
                dist = float(row["dist"])
                x = float(row["x"])
                y = float(row["y"])
                z = float(row["z"])
                absmag = float(row["absmag"])
            except (KeyError, ValueError, TypeError):
                skipped_parse += 1
                continue

            # HYG uses dist >= 100000 as a sentinel for unknown parallax.
            if not (math.isfinite(dist) and math.isfinite(x) and math.isfinite(y) and math.isfinite(z) and math.isfinite(absmag)):
                skipped_parse += 1
                continue
            if dist >= 99999.0 or dist < 0.0:
                skipped_dist += 1
                continue

            ci_str = (row.get("ci") or "").strip()
            try:
                ci = float(ci_str) if ci_str else 0.65
                if not math.isfinite(ci):
                    ci = 0.65
            except ValueError:
                ci = 0.65

            hyg_id = (row.get("id") or "").strip()
            proper = (row.get("proper") or "").strip()
            bf = (row.get("bf") or "").strip()
            hip = (row.get("hip") or "").strip()
            hd = (row.get("hd") or "").strip()
            spect = (row.get("spect") or "").strip()
            name = best_display_name(row)

            stars.append((absmag, x, y, z, ci, dist, hyg_id, name, proper, bf, hip, hd, spect))

    # Sort by absolute magnitude ascending (most luminous stars first!)
    stars.sort(key=lambda s: s[0])

    print(f"Total rows: {total:,}")
    print(f"Valid stars: {len(stars):,} (skipped bad/sentinel dist: {skipped_dist:,}, parse: {skipped_parse:,})")

    # Stats
    within_100 = sum(1 for s in stars if s[5] <= 100.0)
    within_300 = sum(1 for s in stars if s[5] <= 300.0)
    within_1000 = sum(1 for s in stars if s[5] <= 1000.0)
    luminous_m0 = sum(1 for s in stars if s[0] <= 0.0)
    luminous_m2 = sum(1 for s in stars if s[0] <= 2.0)
    print(f"Within 100 pc: {within_100:,} | 300 pc: {within_300:,} | 1000 pc: {within_1000:,}")
    print(f"Intrinsic M <= 0: {luminous_m0:,} | M <= 2: {luminous_m2:,}")
    print(f"Most luminous: {stars[0][7]} (M={stars[0][0]:.2f}, d={stars[0][5]:.1f} pc)")
    sol = [i for i, s in enumerate(stars) if s[5] == 0.0]
    if sol:
        s = stars[sol[0]]
        print(f"Sol index: {sol[0]} ({s[7]}, M={s[0]:.2f})")

    # Write stars.bin:
    # Header: magic b"FCUK" (4B), version u32=1 (4B), count u32 (4B), reserved u32=0 (4B)
    # Body: count * (x: f32, y: f32, z: f32, absmag: f32, ci: f32) = 20B/star
    with open(BIN_PATH, "wb") as out:
        out.write(struct.pack("<4sIII", b"FCUK", 1, len(stars), 0))
        for s in stars:
            absmag, x, y, z, ci = s[0], s[1], s[2], s[3], s[4]
            out.write(struct.pack("<fffff", x, y, z, absmag, ci))

    with open(META_PATH, "w", encoding="utf-8", newline="\n") as mf:
        mf.write("idx\thyg_id\tname\tproper\tbf\thip\thd\tdist\tspect\n")
        for idx, s in enumerate(stars):
            _, _, _, _, _, dist, hyg_id, name, proper, bf, hip, hd, spect = s
            clean = lambda v: v.replace("\t", " ").replace("\n", " ")
            mf.write(f"{idx}\t{clean(hyg_id)}\t{clean(name)}\t{clean(proper)}\t{clean(bf)}\t{clean(hip)}\t{clean(hd)}\t{dist:.3f}\t{clean(spect)}\n")

    print(f"Wrote {BIN_PATH} ({BIN_PATH.stat().st_size / 1e6:.2f} MB) and {META_PATH} ({META_PATH.stat().st_size / 1e6:.2f} MB)")


if __name__ == "__main__":
    if "--download-only" in sys.argv:
        download_hyg()
    elif "--pack-only" in sys.argv:
        pack_hyg()
    else:
        download_hyg()
        pack_hyg()
