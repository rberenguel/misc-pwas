#!/usr/bin/env python3
"""Given a 3D Cartesian coordinate (x, y, z) in parsecs from hits.tsv, query the FULL
1.8-billion-star ESA Gaia DR3 TAP archive for the nearest real star (including M/K/G dwarfs!)
within a small 3D box around (x, y, z).
"""

import csv
import io
import math
import sys
import urllib.parse
import urllib.request

TAP_URL = "https://gea.esac.esa.int/tap-server/tap/sync"


def find_nearest_real_star(x: float, y: float, z: float, search_pc: float = 5.0):
    dist = math.sqrt(x * x + y * y + z * z)
    ra_deg = math.degrees(math.atan2(y, x)) % 360.0
    dec_deg = math.degrees(math.asin(max(-1.0, min(1.0, z / dist))))
    ang_deg = math.degrees(math.atan2(search_pc, max(dist, 1.0))) * 1.35

    plx_min = 1000.0 / (dist + search_pc * 1.4)
    plx_max = 1000.0 / max(1.0, dist - search_pc * 1.4)

    query = f"""
    SELECT TOP 200 source_id, ra, dec, parallax, phot_g_mean_mag, bp_rp
    FROM gaiadr3.gaia_source
    WHERE CONTAINS(
        POINT('ICRS', ra, dec),
        CIRCLE('ICRS', {ra_deg:.6f}, {dec_deg:.6f}, {ang_deg:.6f})
    ) = 1
    AND parallax BETWEEN {plx_min:.5f} AND {plx_max:.5f}
    AND parallax_over_error > 5
    """.strip()

    params = urllib.parse.urlencode({
        "REQUEST": "doQuery",
        "LANG": "ADQL",
        "FORMAT": "csv",
        "QUERY": query,
    }).encode("utf-8")

    req = urllib.request.Request(TAP_URL, data=params, headers={"User-Agent": "fcuk-snap/0.1"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        text = resp.read().decode("utf-8", errors="replace")

    best = None
    for row in csv.DictReader(io.StringIO(text)):
        try:
            ra = math.radians(float(row["ra"]))
            dec = math.radians(float(row["dec"]))
            plx = float(row["parallax"])
            g = float(row["phot_g_mean_mag"])
        except (KeyError, ValueError):
            continue
        d = 1000.0 / plx
        sx = d * math.cos(dec) * math.cos(ra)
        sy = d * math.cos(dec) * math.sin(ra)
        sz = d * math.sin(dec)
        sep = math.sqrt((sx - x) ** 2 + (sy - y) ** 2 + (sz - z) ** 2)
        if best is None or sep < best[0]:
            best = (sep, row["source_id"], sx, sy, sz, d, g, row.get("bp_rp", ""))
    return best


def main():
    if len(sys.argv) < 2:
        print("Usage: snap_to_gaia_star.py <hits.tsv> [top_n]")
        sys.exit(1)
    tsv_path = sys.argv[1]
    top_n = int(sys.argv[2]) if len(sys.argv) > 2 else 3
    with open(tsv_path, "r", encoding="utf-8") as f:
        rows = list(csv.DictReader(f, delimiter="\t"))

    for row in rows[:top_n]:
        x, y, z = float(row["x"]), float(row["y"]), float(row["z"])
        print(f"\nRank #{row['rank']} ({row['name']}) target=({x:.2f}, {y:.2f}, {z:.2f}) pc:")
        hit = find_nearest_real_star(x, y, z, search_pc=5.0)
        if not hit:
            hit = find_nearest_real_star(x, y, z, search_pc=12.0)
        if hit:
            sep, sid, sx, sy, sz, d, g, bp_rp = hit
            abs_g = g - 5.0 * math.log10(d) + 5.0
            print(f"  -> Nearest REAL Gaia DR3 star: Gaia DR3 {sid} (only {sep:.2f} pc away!)")
            print(f"     pos=({sx:.3f}, {sy:.3f}, {sz:.3f}) pc | d_Sol={d:.1f} pc ({d*3.26156:.0f} ly) | M_G={abs_g:.2f} | BP-RP={bp_rp}")
            print(f"     --render-pos {sx:.4f},{sy:.4f},{sz:.4f},{row['ra_h']},{row['dec_deg']},{row['roll']},{row['h_rad']},GaiaDR3-{sid}")
        else:
            print("  -> No Gaia DR3 star found within 12 pc.")


if __name__ == "__main__":
    main()
