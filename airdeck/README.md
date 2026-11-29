# Air Deck — Pocket Ruleset Printer

A zero-dependency, print-exact web generator for **32 × 87 mm** ruleset reference cards sized to match an **Air Deck** (waterproof travel playing cards), designed for printing on a **Canon SELPHY** photo printer or standard **A4** paper.

---

## Why This Exists

An Air Deck is compact, waterproof, and easy to carry anywhere — but solo standard-deck card games (*Scoundrel*, *Card Capture*, *Club Fight*, *Gridcannon*, etc.) each have just enough setup and edge-case rules that you don't want to memorize them all or pull out your phone every time you play.

Printing rulesets at the exact **32 × 87 mm** card size lets them travel right alongside the deck.

---

## Design Decisions & Physical Math

### 1. Canon SELPHY Postcard Packing (`100 × 148 mm`)
Canon SELPHY CP-series printers use **300 DPI dye-sublimation** with a built-in protective overcoat, making the trimmed prints water-resistant and durable — a natural match for a PVC Air Deck.

In landscape (`148 × 100 mm`), **4 Air Deck cards fit side-by-side** (rotated 90°):
- `4 × 32 mm = 128 mm` wide → **10 mm** left/right margin
- `87 mm` tall → **6.5 mm** top/bottom margin

That leaves generous safe margins around the edges (for crop marks and a **50 mm calibration ruler**) and allows **0 mm shared cut lines** (5 straight cuts total per sheet) or a **2 mm gutter**.

### 2. Borderless Overspray & Calibration
When printing borderless on a Canon SELPHY, the printer enlarges the image by ~2–4% (~1.5–2 mm per edge) so no white borders appear. On a `87 × 32 mm` card, a 3% stretch would make cards ~2.6 mm too long.

To solve this cleanly:
- **300 DPI PNG Export (`1748 × 1181 px`):** Send the exact PNG directly to the Canon SELPHY Photo Layout app or AirPrint, bypassing browser print-margin quirks.
- **50 mm Scale Check Ruler:** Printed in the sheet margin. Measure it on your first test print; if it prints at e.g. `51.5 mm`, dial **Selphy Scale** to `50 / 51.5 ≈ 97%` and re-export.

### 3. Why Landscape `87 × 32 mm` (2-Column) Instead of Portrait?
A portrait `32 × 87 mm` card leaves only ~27 mm of usable line width (~20 characters/line), causing awkward 3-word wraps and wasted vertical space. Rotating the content to **landscape `87 × 32 mm`** with **two ~40 mm columns** gives natural, scannable line lengths and makes room for tiny schematic diagrams.

### 4. Two Densities: 2 Faces (Full) vs. 1 Face (Compact)
Because the Canon SELPHY is single-sided, the generator supports both:
- **2 Faces (Full, ~6.4 pt):** Comfortable reading size with mini table diagrams. On Selphy, 4 games fill **2 full sheets** (keep as 2 cards per game or glue back-to-back for a double-sided waterproof card).
- **1 Face (Compact, ~5.6 pt):** Ultra-condensed cheat-sheet. Fits **4 games on 1 single Selphy sheet**.

### 5. A4 Alternatives (Duplex & Bi-Fold)
For cheap, replaceable prints or true double-sided cards on regular A4 (`210 × 297 mm`):
- **A4 Duplex:** Up to 16 cards/sheet with Page 2 horizontally mirrored for **Flip on Long Edge** double-sided printing.
- **A4 Bi-Fold Strips:** Up to 8 games/sheet as `174 × 32 mm` strips (Front + Back side-by-side). Cut one strip and fold along the blue dashed center line for an instant double-sided `87 × 32 mm` card with zero duplex alignment hassle. *(Tip: cover with clear packing tape or self-adhesive laminating film for DIY waterproofing.)*

### 6. Pure SVG Engine & Balatro-Inspired 4-Color Suits
Every card and sheet is rendered as **pure, mm-exact SVG** (no HTML-in-SVG `foreignObject`), with deterministic Canvas `measureText` word-wrapping and automatic overflow detection. That guarantees the on-screen preview, browser print output, and exported 300 DPI PNG are pixel-identical.

In 4-color mode, suits use a high-contrast Balatro-inspired palette tuned for white paper:
- **♠ Spades:** Black (`#111827`)
- **♥ Hearts:** Red (`#dc2626`)
- **♣ Clubs:** Blue (`#2563eb`)
- **♦ Diamonds:** Deep Amber-Gold (`#d97706`) — rich enough to stay legible at 6 pt without washing out like pale yellow.

---

## Included Games (20: 12 Solo + 8 Two-Player)

Your top 4 favorites are listed first and selected by default; use **Top 4 / 1P (12) / 2P (8) / All / None** or checkboxes to pick any subset when printing.

### Solo Games (`1P`)
| # | Game | Designer | Cards | Notes |
| --- | --- | --- | --- | --- |
| 1 | **Scoundrel** | Zach Gage & Kurt Bieg | 44 | Dungeon crawler · 20 HP tracker |
| 2 | **Card Capture** | Lucas Gentry | 54 | Solo deckbuilder · pure deck |
| 3 | **Club Fight** | D. Teuber | 53–54 | 3×3 grid puzzle · pure deck |
| 4 | **Gridcannon** | Tom Francis | 54 | Regicide 3×3 cannon puzzle · pure deck |
| 5 | **Loot the Loop** | Wilhelm Su *(Isaludo)* | 53 | In-hand tomb delve · no table needed |
| 6 | **Clear the Dungeon** | Mark S. Ball | 54 | 4-column monster combat · pure deck |
| 7 | **Joker Jailbreak** | Ramon Huiskamp | 53 | Wall-breaking matching puzzle · pure deck |
| 8 | **Regicide** | Badgers from Mars | 54 | Solo boss battler · suit powers |
| 9 | **The Bogey** | Katharine Turner | 52 | Descending column solitaire · pure deck |
| 10 | **Alpine Solitaire** | Austin Palmer | 52 | Climbing shedding puzzle · pure deck |
| 11 | **Jam Tarts** | Julian Anstey | 52 | Berry set-collection solitaire · pure deck |
| 12 | **Solatro** | TechDweeb | 54 | Physical *Balatro* · poker scoring |

### Modern 2-Player Travel Games (`2P`)
| # | Game | Designer | Cards | Notes |
| --- | --- | --- | --- | --- |
| 13 | **Cuttle** | Kenneth Krenzel | 52 | Proto-*Magic* battle card game · rank powers |
| 14 | **Fox in the Forest** | Joshua Buergel | 33 | 3 suits `A–J` · odd-card powers & greedy scoring |
| 15 | **GOPS** | Merrill Flood | 39 | Simultaneous blind-bidding mind-games |
| 16 | **Schotten Totten** | Reiner Knizia *(Adapt.)* | 45 | 9 border stones + `2–10` 3-card lane duel |
| 17 | **Haggis** | Sean Ross | 42 | *Tichu*-style climbing with wilds & bombs |
| 18 | **Yaniv** | Modern Travel Classic | 54 | Fast shedding & *Assaf!* bluffing |
| 19 | **2-Player Durak** | Eastern European Classic | 36 | `6–A` attack/defend fencing duel |
| 20 | **Regicide (2P Co-op)** | Badgers from Mars | 52 | Cooperative boss battler · hand size 7 |

---

## More *Totally Decked* Games You Could Add Later
- **Empire Solitaire** *(Ep. #6)*, **Lobo** *(Ep. #8)*, **Cardbury** *(Ep. #9)*, **Jacks' Dream** *(Ep. #10)*, **Shadow Solitaire** *(Ep. #11)*, **Cabin by the Sea** *(Ep. #15)*.

---

## Running Locally

Because the app uses ES modules, serve the folder over HTTP:

```bash
python3 -m http.server 8765 --directory /Users/ruben/code/misc-pwas/airdeck
```

Open `http://localhost:8765/`.

---

## Adding a New Game

Add an entry to `GAMES` in `games.js` with `full` (`front` & `back`) and `compact` blocks. Inline markup supports `**bold**` and suit tokens `{S}`, `{H}`, `{C}`, `{D}` (automatically colored for 2-color or 4-color mode). Check the **Card Inspector (2× Zoom)** view to confirm the green `Fits 87×32 mm` badge on each face.
