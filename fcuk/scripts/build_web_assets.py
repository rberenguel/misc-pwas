#!/usr/bin/env python3
"""Build compact web assets for the fcuk PWA:
  1. web_stars.bin    (~3.9 MB): ~195,000 unbiased Gaia DR3 + named HYG stars (20B/star FCUK v1 format)
  2. web_names.json   (~140 KB): display names for named/bright HYG stars (sparse index->name map)
  3. hall_of_fame.json (~180 KB): pre-baked instant discoveries extracted from the full 1M-star catalog
     so the landing page loads in <50ms with zero CPU fan spin!
"""

import json
import math
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
GAIA_423K_BIN = DATA_DIR / "gaia_stars.bin"
GAIA_423K_META = DATA_DIR / "gaia_meta.tsv"
GAIA_1M_BIN = DATA_DIR / "gaia_deep_stars.bin"
GAIA_1M_META = DATA_DIR / "gaia_deep_meta.tsv"

WEB_BIN = ROOT / "web_stars.bin"
WEB_NAMES = ROOT / "web_names.json"
HOF_JSON = ROOT / "hall_of_fame.json"


def load_catalog(bin_path: Path, meta_path: Path):
    raw = bin_path.read_bytes()
    magic, ver, count, _ = struct.unpack_from("<4sIII", raw, 0)
    assert magic == b"FCUK" and ver == 1
    stars = []
    for i in range(count):
        x, y, z, absmag, ci = struct.unpack_from("<fffff", raw, 16 + i * 20)
        stars.append((x, y, z, absmag, ci))
    names = []
    with open(meta_path, "r", encoding="utf-8") as f:
        next(f)
        for line in f:
            cols = line.rstrip("\n").split("\t")
            names.append(cols[2] if len(cols) > 2 else "")
    return stars, names


def build_web_catalog():
    """Filter the 423k unbiased Gaia DR3 + HYG catalog down to ~200,000 highest-value stars
    (~4.0 MB binary) for snappy browser loading & fast WASM searching:
      - Keep ALL named/HYG stars (including Sol & all bright stars!)
      - Keep ALL stars within 200 pc with M <= 4.0
      - Keep ALL stars 200..500 pc with M <= 1.5
      - Keep ALL luminous giants/supergiants 500..1500 pc with M <= -1.2
    """
    stars, names = load_catalog(GAIA_423K_BIN, GAIA_423K_META)
    kept = []
    kept_names = {}

    for i, (x, y, z, m, ci) in enumerate(stars):
        d = math.sqrt(x * x + y * y + z * z)
        nm = names[i] if i < len(names) else ""
        is_hyg = nm and not nm.startswith("Gaia ")
        keep = False
        if is_hyg or d < 1e-3:
            keep = True
        elif d <= 200.0 and m <= 4.0:
            keep = True
        elif d <= 500.0 and m <= 1.5:
            keep = True
        elif d <= 1500.0 and m <= -1.2:
            keep = True

        if keep:
            new_idx = len(kept)
            kept.append((x, y, z, m, ci))
            if is_hyg:
                kept_names[str(new_idx)] = nm

    # Already sorted by absmag ascending (preserving input sort order)
    with open(WEB_BIN, "wb") as out:
        out.write(struct.pack("<4sIII", b"FCUK", 1, len(kept), 0))
        for x, y, z, m, ci in kept:
            out.write(struct.pack("<fffff", x, y, z, m, ci))

    WEB_NAMES.write_text(json.dumps(kept_names, separators=(",", ":")), encoding="utf-8")
    print(
        f"Built {WEB_BIN.name}: {len(kept):,} stars ({WEB_BIN.stat().st_size / 1e6:.2f} MB) + "
        f"{len(kept_names):,} named stars ({WEB_NAMES.stat().st_size / 1e3:.1f} KB)"
    )


def extract_patch_stars(stars, names, pos, ra_h, dec_deg, fov_deg, mag_limit=6.3):
    """Extract all stars visible inside a generous cone around (ra_h, dec_deg) from `pos`."""
    px, py, pz = pos
    ra_r = ra_h * math.pi / 12.0
    dec_r = math.radians(dec_deg)
    fx = math.cos(dec_r) * math.cos(ra_r)
    fy = math.cos(dec_r) * math.sin(ra_r)
    fz = math.sin(dec_r)
    # Include generous cone so user can pan & zoom smoothly (even on compact 1-glyph presets)!
    cos_min = math.cos(math.radians(min(78.0, max(28.0, fov_deg * 1.25))))

    out = []
    sol_entry = None
    for i, (x, y, z, m, ci) in enumerate(stars):
        dx, dy, dz = x - px, y - py, z - pz
        d2 = dx * dx + dy * dy + dz * dz
        if d2 < 1e-4:
            continue
        d = math.sqrt(d2)
        ux, uy, uz = dx / d, dy / d, dz / d
        dot = ux * fx + uy * fy + uz * fz
        is_sol = (x * x + y * y + z * z) < 1e-6
        if dot < cos_min and not is_sol:
            continue
        app_mag = m + 5.0 * math.log10(d) - 5.0
        if is_sol:
            sol_entry = {
                "u": [round(ux, 5), round(uy, 5), round(uz, 5)],
                "m": round(app_mag, 2),
                "d": round(d, 1),
            }
        if app_mag <= mag_limit and dot >= cos_min:
            nm = names[i] if i < len(names) else ""
            # Compact tuple: [ux, uy, uz, app_mag, ci, dist_ly, name_or_empty]
            out.append([
                round(ux, 5),
                round(uy, 5),
                round(uz, 5),
                round(app_mag, 2),
                round(ci, 2),
                round(d * 3.26156, 1),
                nm if (nm and not nm.startswith("Gaia ")) else (nm if app_mag <= 4.3 else ""),
            ])
    out.sort(key=lambda s: s[3])
    return out, sol_entry


def build_hall_of_fame():
    """Extract verified real-star discoveries from our full 1M-star Gaia DR3 catalog."""
    stars_1m, names_1m = load_catalog(GAIA_1M_BIN, GAIA_1M_META)

    presets = [
        {
            "id": "fu-gaia-1917",
            "title": "FU — Gaia 19179392 (Blazing Beacons)",
            "badge": "10/10 blazing mag 1.2–2.6 · GAP +0.7 · Works even at 0% lines",
            "blurb": (
                "Proof that blazing Big-Dipper-bright letters really exist in our galaxy: "
                "try toggling Lines OFF — literally the only 10 bright stars "
                "in this 26° patch of pitch-black sky spell F U from a real star 1,599 light-years away."
            ),
            "word": "FU",
            "star_name": "Gaia 19179392",
            "spectral": "Real Gaia DR3 star (+0.0 pc)",
            "pos": [-165.4273, 344.7651, -306.7899],
            "ra_h": 19.53899,
            "dec_deg": 64.87891,
            "roll": 6.15819,
            "h_rad": 0.29089,
            "fov_deg": 26.0,
            "default_line_opacity": 0.24,
            "mag_range": "1.2–2.6",
        },
        {
            "id": "fuck-gaia-5710",
            "title": "FUCK — Gaia DR3 5710215954120693376",
            "badge": "20/20 vertices · Big Dipper scale · GAP +0.2",
            "blurb": (
                "Found by 3D parallax search across 1M Gaia DR3 stars and snapped to a real cool dwarf "
                "964 light-years away. Every star of FUCK is brighter than every clutter star inside the word box — "
                "subtle 25% star-chart lines lock it right in."
            ),
            "word": "FUCK",
            "star_name": "Gaia DR3 5710215954120693376",
            "spectral": "M-dwarf (M_G = 11.55)",
            "pos": [-182.0189, 218.3886, -80.8136],
            "ra_h": 7.18056,
            "dec_deg": -76.17825,
            "roll": 0.04500,
            "h_rad": 0.14224,
            "fov_deg": 29.2,
            "default_line_opacity": 0.32,
            "mag_range": "2.8–4.5",
        },
        {
            "id": "fuck-gaia-1593",
            "title": "FUCK + Sol — Gaia DR3 1593705824874081664",
            "badge": "mag 2.6–3.9 · Δmag 1.3 · Sol visible in frame",
            "blurb": (
                "From a real M2V red dwarf 626 light-years from Earth, all four letters shine at mag 2.6–3.9 "
                "(tight 1.3 mag spread), and our own Sun (Sol) hangs right at the top of the frame."
            ),
            "word": "FUCK",
            "star_name": "Gaia DR3 1593705824874081664",
            "spectral": "M2V Red Dwarf (M_G = 9.55)",
            "pos": [-84.9861, -79.9975, 152.4628],
            "ra_h": 0.98036,
            "dec_deg": -76.57785,
            "roll": 5.31599,
            "h_rad": 0.25000,
            "fov_deg": 49.3,
            "default_line_opacity": 0.30,
            "mag_range": "2.6–3.9",
        },
        {
            "id": "earth-w",
            "title": "W — Earth (Sol Calibration)",
            "badge": "0 ly · mag 0.6–2.6 · Southern Sky",
            "blurb": (
                "Calibration sanity check straight from Earth's own night sky (Crux/Centaurus): "
                "five blazing mag 0.6–2.6 stars forming an unmistakable W with zero lines."
            ),
            "word": "W",
            "star_name": "Sol (Earth)",
            "spectral": "G2V Yellow Dwarf",
            "pos": [0.0, 0.0, 0.0],
            "ra_h": 12.80,
            "dec_deg": -56.30,
            "roll": 2.15,
            "h_rad": 0.253,
            "fov_deg": 18.0,
            "default_line_opacity": 0.0,
            "mag_range": "0.6–2.6",
        },
    ]

    # Fix exact coordinates for fu-gaia-1917 directly from out_bright_fu/hits.tsv if present!
    fu_tsv = ROOT / "out_bright_fu" / "hits.tsv"
    if fu_tsv.exists():
        import csv
        with open(fu_tsv, "r", encoding="utf-8") as f:
            for row in csv.DictReader(f, delimiter="\t"):
                if row["rank"] == "2":
                    presets[1]["pos"] = [float(row["x"]), float(row["y"]), float(row["z"])]
                    presets[1]["ra_h"] = float(row["ra_h"])
                    presets[1]["dec_deg"] = float(row["dec_deg"])
                    presets[1]["roll"] = float(row["roll"])
                    presets[1]["h_rad"] = float(row["h_rad"])
                    presets[1]["star_name"] = row["name"].replace("NEAR ", "").replace(" (+0.0pc)", "")
                    break

    # Fix exact roll for earth-w if out_cassiopeia/hits.tsv exists
    w_tsv = ROOT / "out_cassiopeia" / "hits.tsv"
    if w_tsv.exists():
        import csv
        with open(w_tsv, "r", encoding="utf-8") as f:
            for row in csv.DictReader(f, delimiter="\t"):
                if row["rank"] == "1":
                    presets[3]["ra_h"] = float(row["ra_h"])
                    presets[3]["dec_deg"] = float(row["dec_deg"])
                    presets[3]["roll"] = float(row["roll"])
                    presets[3]["h_rad"] = float(row["h_rad"])
                    break

    # Visually verified high-precision gems from our 1M-star Gaia DR3 runs (exact verified coordinates)
    presets.extend([
        {
            "id": "wtf-gaia-2675",
            "title": "WTF — Near Gaia 26759680",
            "badge": "15/15v · prec 56% · mag 2.5–3.8 · GAP +0.6",
            "blurb": (
                "Found by a 200,000-star / 1M Gaia DR3 3D parallax search (1,057 ly from Earth): "
                "all 15/15 vertices of W, T, and F shine at uniform mag 2.5–3.8 (Δmag 1.3) in a spotless dark sky (GAP +0.6)."
            ),
            "word": "WTF",
            "star_name": "Near Gaia 26759680 (+12.1 pc)",
            "spectral": "Gaia DR3 3D parallax vantage",
            "pos": [81.3667, -295.1799, 106.0833],
            "ra_h": 5.97399,
            "dec_deg": 20.98336,
            "roll": 1.76580,
            "h_rad": 0.23213,
            "fov_deg": 35.9,
            "default_line_opacity": 0.28,
            "mag_range": "2.5–3.8",
        },
        {
            "id": "42-gaia",
            "title": "42 — Near Gaia 35170304",
            "badge": "11/11v · open 4 + curved 2 · mag 1.2–2.6 · GAP +1.5",
            "blurb": (
                "Multi-variant Hitchhiker's Guide 42 (451 ly from Earth): blazing open-top 4 and 6-star curved 2 "
                "shining at mag 1.2–2.6 in a pitch-black 22° sky (GAP +1.5 — readable even with Lines OFF!)."
            ),
            "word": "42",
            "star_name": "Near Gaia 35170304 (+11.6 pc)",
            "spectral": "Gaia DR3 3D parallax vantage",
            "pos": [-77.8418, -97.6584, -59.5193],
            "ra_h": 6.34757,
            "dec_deg": -27.77959,
            "roll": 5.31099,
            "h_rad": 0.24750,
            "fov_deg": 22.1,
            "default_line_opacity": 0.22,
            "mag_range": "1.2–2.6",
        },
        {
            "id": "horns-gaia-2226",
            "title": "🤘 — Near Gaia 22263040",
            "badge": "7/7v · prec 86% · mag 1.5–2.7 · GAP +1.5",
            "blurb": (
                "Cosmic metal horns (783 ly from Earth): 7 blazing mag 1.5–2.7 beacons spanning just 10.3° "
                "with 86% precision and zero clutter (GAP +1.5). \\m/"
            ),
            "word": "🤘",
            "star_name": "Near Gaia 22263040 (+33.8 pc)",
            "spectral": "Gaia DR3 3D parallax vantage",
            "pos": [-157.0258, 38.0478, -177.5404],
            "ra_h": 6.91138,
            "dec_deg": -71.00140,
            "roll": 2.69799,
            "h_rad": 0.25000,
            "fov_deg": 10.3,
            "default_line_opacity": 0.24,
            "mag_range": "1.5–2.7",
        },
        {
            "id": "lol-gaia",
            "title": "LOL — Near Gaia 18560640",
            "badge": "13/14v · prec 55% · mag 1.7–3.1 · GAP +1.5",
            "blurb": (
                "Clean 3-letter dark-sky gem: every star in LOL shines 1.5 magnitudes (4×) brighter "
                "than any background clutter star inside the word (GAP +1.5, mag 1.7–3.1)."
            ),
            "word": "LOL",
            "star_name": "NEAR Gaia 18560640 (+3.9pc)",
            "spectral": "Gaia DR3 3D parallax vantage",
            "pos": [-173.0680, 91.9494, -144.3286],
            "ra_h": 7.84184,
            "dec_deg": -86.88090,
            "roll": 5.34599,
            "h_rad": 0.23179,
            "fov_deg": 33.2,
            "default_line_opacity": 0.22,
            "mag_range": "1.7–3.1",
        },
        {
            "id": "love-gaia-8817",
            "title": "LOVE — Near Gaia 88170880",
            "badge": "18/19v · prec 49% · mag 2.6–4.2 · GAP +0.6",
            "blurb": (
                "Found by a calibrated 1M Gaia DR3 search (942 ly from Earth): "
                "all four letters L, O, V, E sit cleanly in a spotless 31° dark sky with zero clutter inside the word (GAP +0.6)."
            ),
            "word": "LOVE",
            "star_name": "Near Gaia 88170880 (+2.8 pc)",
            "spectral": "Gaia DR3 3D parallax vantage",
            "pos": [130.0488, -233.0183, 110.6622],
            "ra_h": 17.91493,
            "dec_deg": 79.92036,
            "roll": 1.08220,
            "h_rad": 0.15648,
            "fov_deg": 30.8,
            "default_line_opacity": 0.30,
            "mag_range": "2.6–4.2",
        },
        {
            "id": "laia-gaia-1647",
            "hidden": True,
            "title": "LAIA — Near Gaia 16479872 (+Sol)",
            "badge": "17/17v · prec 50% · mag 2.2–3.8 · GAP +0.3 · Sol above!",
            "blurb": (
                "Deep 200,000-star / 1M Gaia DR3 discovery (569 ly from Earth): all 17/17 stars of LAIA "
                "shine cleanly at mag 2.2–3.8 (GAP +0.3, amber star on the second A) — with our own Sun (Sol) right above!"
            ),
            "word": "LAIA",
            "star_name": "Near Gaia 16479872 (+24.9 pc)",
            "spectral": "Gaia DR3 3D parallax vantage · Sol in frame",
            "pos": [-38.2237, -79.1216, 150.8181],
            "ra_h": 6.53670,
            "dec_deg": -66.81760,
            "roll": 4.81239,
            "h_rad": 0.22307,
            "fov_deg": 38.6,
            "default_line_opacity": 0.28,
            "mag_range": "2.2–3.8",
        },
        {
            "id": "laia-gaia-3552",
            "hidden": True,
            "title": "LAIA — Near Gaia 35525376 (Compact 26°)",
            "badge": "17/17v · prec 49% · mag 1.7–3.7 · GAP +0.6 · 25.8° span",
            "blurb": (
                "Compact Big-Dipper-sized (25.8°) 1M Gaia DR3 discovery (863 ly from Earth): "
                "all 17/17 stars of LAIA shine at mag 1.7–3.7 (GAP +0.6) beneath a bright ruby-orange giant."
            ),
            "word": "LAIA",
            "star_name": "Near Gaia 35525376 (+5.8 pc)",
            "spectral": "Gaia DR3 3D parallax vantage",
            "pos": [-116.2857, -232.2405, -49.8603],
            "ra_h": 4.60857,
            "dec_deg": -11.65654,
            "roll": 3.96379,
            "h_rad": 0.14920,
            "fov_deg": 25.8,
            "default_line_opacity": 0.28,
            "mag_range": "1.7–3.7",
        },
        {
            "id": "laia-gaia-3085",
            "hidden": True,
            "title": "LAIA — Near Gaia 30854016 (Crispest Letters)",
            "badge": "17/17v · score 0.035 · prec 54% · mag 2.4–3.7 · Δ1.3",
            "blurb": (
                "Allograph-era 1M Gaia DR3 discovery (1,069 ly from Earth): highest-scoring balanced geometry yet "
                "(all 17/17 stars of L, A, I, A crisp at uniform mag 2.4–3.7, tight Δ1.3 mag spread)."
            ),
            "word": "LAIA",
            "star_name": "Near Gaia 30854016 (+29.7 pc)",
            "spectral": "Gaia DR3 3D parallax vantage",
            "pos": [-8.2305, 327.1452, -18.7104],
            "ra_h": 3.27951,
            "dec_deg": -10.48875,
            "roll": 2.65299,
            "h_rad": 0.25000,
            "fov_deg": 43.3,
            "default_line_opacity": 0.26,
            "mag_range": "2.4–3.7",
        },
    ])

    output = []
    for p in presets:
        dist_pc = math.sqrt(sum(c * c for c in p["pos"]))
        p["dist_pc"] = round(dist_pc, 1)
        p["dist_ly"] = round(dist_pc * 3.26156, 0)
        patch, sol = extract_patch_stars(
            stars_1m, names_1m, p["pos"], p["ra_h"], p["dec_deg"], p["fov_deg"], mag_limit=6.2
        )
        p["stars"] = patch
        p["sol"] = sol
        print(f"  Hall of Fame [{p['id']}]: {len(patch)} pre-baked stars (d={p['dist_ly']:.0f} ly)")
        output.append(p)

    HOF_JSON.write_text(json.dumps(output, separators=(",", ":")), encoding="utf-8")
    print(f"Built {HOF_JSON.name} ({HOF_JSON.stat().st_size / 1e3:.1f} KB)")


if __name__ == "__main__":
    if GAIA_423K_BIN.exists():
        build_web_catalog()
    build_hall_of_fame()
