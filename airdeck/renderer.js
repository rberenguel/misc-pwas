/**
 * Pure SVG mm-exact card & sheet renderer for Air Deck (87 × 32 mm)
 * Supports:
 *   - Canon SELPHY 100 × 148 mm (4 cards/sheet, 300 DPI PNG export, scale compensation)
 *   - A4 Duplex 210 × 297 mm (up to 16 cards/sheet, mirrored back page)
 *   - A4 Bi-Fold 210 × 297 mm (up to 8 games/sheet, 174 × 32 mm foldable strips)
 */

export const CARD_W = 87; // mm (landscape)
export const CARD_H = 32; // mm

export const SELPHY_W = 148; // mm (landscape postcard)
export const SELPHY_H = 100; // mm
export const SELPHY_DPI = 300;
export const SELPHY_PX_W = Math.round((SELPHY_W / 25.4) * SELPHY_DPI); // 1748
export const SELPHY_PX_H = Math.round((SELPHY_H / 25.4) * SELPHY_DPI); // 1181

export const A4_W = 210; // mm (portrait)
export const A4_H = 297; // mm

const FONT_STACK = "'Avenir Next Condensed', 'Helvetica Neue', Arial, sans-serif";
const FONT_TITLE = "'Avenir Next', 'Helvetica Neue', Arial, sans-serif";

// Offscreen canvas for deterministic text measurement (10 px = 1 mm)
const MEASURE_SCALE = 10;
let measureCtx = null;
function getMeasureCtx() {
  if (!measureCtx) {
    const c = document.createElement('canvas');
    measureCtx = c.getContext('2d');
  }
  return measureCtx;
}

function measureMm(text, sizeMm, bold = false, family = FONT_STACK) {
  const ctx = getMeasureCtx();
  ctx.font = `${bold ? 700 : 400} ${sizeMm * MEASURE_SCALE}px ${family}`;
  return ctx.measureText(text).width / MEASURE_SCALE;
}

function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getSuitMap(fourColor) {
  return {
    S: { char: '♠', color: '#111827' },
    H: { char: '♥', color: '#dc2626' },
    C: { char: '♣', color: fourColor ? '#2563eb' : '#111827' },
    D: { char: '♦', color: fourColor ? '#d97706' : '#dc2626' },
  };
}

/**
 * Tokenize inline markup (**bold** and {S}{H}{C}{D}) into styled word-level chunks.
 */
function parseInline(text, fourColor) {
  const suits = getSuitMap(fourColor);
  const runs = [];
  const regex = /(\*\*[^*]+\*\*|\{[SHCD]\})/g;
  let last = 0;
  let m;
  while ((m = regex.exec(text)) !== null) {
    if (m.index > last) {
      runs.push({ text: text.slice(last, m.index), bold: false, color: null });
    }
    const tok = m[0];
    if (tok.startsWith('**')) {
      // Allow suit tokens inside bold spans too
      const inner = tok.slice(2, -2);
      const subRe = /(\{[SHCD]\})/g;
      let sLast = 0;
      let sm;
      while ((sm = subRe.exec(inner)) !== null) {
        if (sm.index > sLast) {
          runs.push({ text: inner.slice(sLast, sm.index), bold: true, color: null });
        }
        const s = suits[sm[0][1]];
        runs.push({ text: s.char, bold: false, color: s.color, isSuit: true });
        sLast = sm.index + sm[0].length;
      }
      if (sLast < inner.length) {
        runs.push({ text: inner.slice(sLast), bold: true, color: null });
      }
    } else {
      const s = suits[tok[1]];
      runs.push({ text: s.char, bold: false, color: s.color, isSuit: true });
    }
    last = m.index + tok.length;
  }
  if (last < text.length) {
    runs.push({ text: text.slice(last), bold: false, color: null });
  }
  return runs;
}

/**
 * Word-wrap styled runs to maxWidthMm, returning an array of lines (each line = array of spans).
 */
function wrapRuns(runs, maxWidthMm, fontSizeMm) {
  // Split into atomic word/space tokens while preserving style
  const atoms = [];
  for (const r of runs) {
    const parts = r.text.split(/(\s+)/);
    for (const p of parts) {
      if (!p) continue;
      atoms.push({
        text: p,
        bold: r.bold,
        color: r.color,
        isSuit: r.isSuit,
        isSpace: /^\s+$/.test(p),
        w: measureMm(p, fontSizeMm, r.bold),
      });
    }
  }

  // Group consecutive non-space atoms into indivisible word clusters so punctuation
  // after bold/suit tokens (e.g. "**Q{H}**.") never orphans onto a new line.
  const clusters = [];
  for (const a of atoms) {
    if (a.isSpace) {
      clusters.push({ atoms: [a], isSpace: true, w: a.w });
    } else if (clusters.length > 0 && !clusters[clusters.length - 1].isSpace) {
      const prev = clusters[clusters.length - 1];
      prev.atoms.push(a);
      prev.w += a.w;
    } else {
      clusters.push({ atoms: [a], isSpace: false, w: a.w });
    }
  }

  const lines = [];
  let cur = [];
  let curW = 0;

  const limitW = maxWidthMm * 0.96;
  for (const cl of clusters) {
    if (cl.isSpace && cur.length === 0) continue; // trim leading space on new line
    if (cur.length > 0 && !cl.isSpace && curW + cl.w > limitW) {
      while (cur.length > 0 && cur[cur.length - 1].isSpace) {
        cur.pop();
      }
      lines.push(cur);
      cur = [...cl.atoms];
      curW = cl.w;
    } else {
      cur.push(...cl.atoms);
      curW += cl.w;
    }
  }
  if (cur.length > 0) {
    while (cur.length > 0 && cur[cur.length - 1].isSpace) cur.pop();
    if (cur.length > 0) lines.push(cur);
  }
  return lines;
}

/**
 * Render mini schematic diagram (height ~7.5 mm, width = colW ~39.5 mm)
 */
function renderDiagram(name, x, y, w, accent, fourColor = true) {
  const suits = getSuitMap(fourColor);
  const stroke = '#64748b';
  const fill = '#f8fafc';
  const lbl = `font-family="${FONT_STACK}" font-size="1.55" fill="#475569" text-anchor="middle"`;
  const card = (cx, cy, cw, ch, text, opts = {}) => `
    <rect x="${cx}" y="${cy}" width="${cw}" height="${ch}" rx="0.6"
          fill="${opts.fill || fill}" stroke="${opts.stroke || stroke}" stroke-width="0.22"
          ${opts.dashed ? 'stroke-dasharray="0.7 0.5"' : ''} />
    ${text ? `<text x="${cx + cw / 2}" y="${cy + ch / 2 + 0.55}" font-family="${FONT_STACK}" font-size="${opts.fs || 1.5}" font-weight="700" fill="${opts.color || '#334155'}" text-anchor="middle">${esc(text)}</text>` : ''}
  `;

  if (name === 'scoundrel') {
    const parts = [];
    // 4 room cards
    for (let i = 0; i < 4; i++) {
      parts.push(card(x + i * 5.1, y, 4.3, 5.8, i < 3 ? '✓' : '→', {
        color: i < 3 ? '#0f172a' : accent,
        stroke: i === 3 ? accent : stroke,
      }));
    }
    parts.push(`<text x="${x + 9.8}" y="${y + 7.4}" ${lbl}>ROOM (resolve 3, keep 1)</text>`);
    // Weapon + stacked monster
    parts.push(card(x + 23.2, y, 4.5, 5.8, '♦', { color: suits.D.color, stroke: suits.D.color, fill: fourColor ? '#fffbeb' : '#fef2f2' }));
    parts.push(card(x + 25.2, y + 1.0, 4.5, 4.8, '♠<', { fill: '#ffffff', color: '#0f172a' }));
    parts.push(`<text x="${x + 26.4}" y="${y + 7.4}" ${lbl}>WPN</text>`);
    // HP pill
    parts.push(`<rect x="${x + 31.8}" y="${y + 0.9}" width="7.2" height="4.0" rx="1.2" fill="#fef2f2" stroke="#dc2626" stroke-width="0.24"/>`);
    parts.push(`<text x="${x + 35.4}" y="${y + 3.45}" font-family="${FONT_STACK}" font-size="1.65" font-weight="700" fill="#dc2626" text-anchor="middle">20 HP</text>`);
    return { svg: `<g>${parts.join('')}</g>`, height: 8.2 };
  }

  if (name === 'card-capture') {
    const parts = [];
    // 4 enemy positions 4 -> 3 -> 2 -> 1 -> Capture
    for (let i = 0; i < 4; i++) {
      parts.push(card(x + i * 5.2, y, 4.4, 5.4, String(4 - i), { color: '#1e293b' }));
    }
    parts.push(`<text x="${x + 21.8}" y="${y + 3.2}" font-family="${FONT_STACK}" font-size="2.0" fill="#64748b" text-anchor="middle">→</text>`);
    parts.push(card(x + 23.2, y, 5.4, 5.4, '✕', { fill: '#fef2f2', stroke: '#dc2626', color: '#dc2626', dashed: true }));
    parts.push(`<text x="${x + 10.2}" y="${y + 7.0}" ${lbl}>ENEMY ROW (slide →)</text>`);
    parts.push(`<text x="${x + 25.9}" y="${y + 7.0}" ${lbl}>CAPT.</text>`);
    // Hand indicator
    parts.push(card(x + 31.2, y, 7.6, 5.4, 'HAND 4', { fill: '#eff6ff', stroke: '#1d4ed8', color: '#1d4ed8', fs: 1.4 }));
    return { svg: `<g>${parts.join('')}</g>`, height: 7.8 };
  }

  if (name === 'club-fight') {
    const parts = [];
    // 3x3 mini grid
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        parts.push(`<rect x="${x + c * 3.1}" y="${y + r * 2.3}" width="2.5" height="1.8" rx="0.3" fill="${fill}" stroke="${stroke}" stroke-width="0.2"/>`);
      }
    }
    parts.push(`<text x="${x + 4.3}" y="${y + 8.1}" ${lbl}>3×3 GRID</text>`);
    // Arrow + Clubs hand
    parts.push(`<text x="${x + 12.2}" y="${y + 4.0}" font-family="${FONT_STACK}" font-size="2.2" fill="${suits.C.color}" text-anchor="middle">←</text>`);
    for (let i = 0; i < 4; i++) {
      parts.push(card(x + 14.8 + i * 4.2, y + 0.6, 3.6, 5.2, '♣', { fill: fourColor ? '#eff6ff' : '#f8fafc', stroke: suits.C.color, color: suits.C.color }));
    }
    parts.push(`<text x="${x + 22.9}" y="${y + 8.1}" ${lbl}>♣ HAND (4)</text>`);
    return { svg: `<g>${parts.join('')}</g>`, height: 8.6 };
  }

  if (name === 'gridcannon') {
    const parts = [];
    // Trigger card -> Payload 1 + Payload 2 -> Royal
    parts.push(card(x, y + 0.5, 5.4, 5.2, 'PLAY', { fill: '#f5f3ff', stroke: accent, color: accent, fs: 1.35 }));
    parts.push(`<text x="${x + 6.9}" y="${y + 3.6}" font-family="${FONT_STACK}" font-size="1.9" fill="${accent}" text-anchor="middle">→</text>`);
    parts.push(card(x + 8.4, y + 0.5, 5.2, 5.2, 'P1', { fill: '#f8fafc', stroke: '#334155', color: '#0f172a', fs: 1.45 }));
    parts.push(`<text x="${x + 14.9}" y="${y + 3.5}" font-family="${FONT_STACK}" font-size="1.8" fill="#64748b" text-anchor="middle">+</text>`);
    parts.push(card(x + 16.2, y + 0.5, 5.2, 5.2, 'P2', { fill: '#f8fafc', stroke: '#334155', color: '#0f172a', fs: 1.45 }));
    parts.push(`<text x="${x + 23.0}" y="${y + 3.6}" font-family="${FONT_STACK}" font-size="1.9" fill="#dc2626" text-anchor="middle">⇒</text>`);
    parts.push(card(x + 24.7, y + 0.5, 7.6, 5.2, 'J/Q/K', { fill: '#fef2f2', stroke: '#dc2626', color: '#dc2626', fs: 1.45 }));
    parts.push(`<text x="${x + 14.8}" y="${y + 7.4}" ${lbl}>PAYLOAD SUM ≥ ARMOR</text>`);
    return { svg: `<g>${parts.join('')}</g>`, height: 8.0 };
  }

  return { svg: '', height: 0 };
}

/**
 * Render a single 87 × 32 mm card face as an SVG <g> snippet (coordinates 0..87, 0..32).
 * Returns { svg, overflow }.
 */
export function renderCardGroup(game, face, opts = {}) {
  const {
    compact = false,
    fourColor = true,
    fontScale = 1.0,
    showBorder = false,
  } = opts;

  const PAD_X = 2.8; // safe for 3–4 mm corner rounder
  const HEADER_INSET = 3.2; // extra clearance at top corners
  const COL_GAP = 2.2;
  const COL_W = (CARD_W - PAD_X * 2 - COL_GAP) / 2; // 39.6 mm
  const HEADER_H = compact ? 4.3 : 4.7;
  const BODY_TOP = HEADER_H + 1.4;
  const BODY_BOT = CARD_H - 1.8;

  const bodySize = (compact ? 1.92 : 2.18) * fontScale;
  const lineH = bodySize * 1.23;
  const headSize = (compact ? 1.60 : 1.75) * fontScale;
  const paraGap = (compact ? 0.50 : 0.66) * fontScale;
  const bulletIndent = 1.55;

  let overflow = false;
  const out = [];

  // Card background (3.2 mm rx preview when showBorder is on, matching standard corner rounder)
  out.push(`<rect x="0" y="0" width="${CARD_W}" height="${CARD_H}" fill="#ffffff"${showBorder ? ' stroke="#cbd5e1" stroke-width="0.2" rx="3.2"' : ''}/>`);

  // Accent bar along left edge of header (inset past corner-rounder curve)
  out.push(`<rect x="${HEADER_INSET}" y="1.25" width="1.0" height="${HEADER_H - 1.5}" rx="0.3" fill="${game.accent}"/>`);

  // Header title & tag
  out.push(`<text x="${HEADER_INSET + 1.8}" y="${HEADER_H - 0.5}" font-family="${FONT_TITLE}" font-size="${compact ? 2.75 : 3.0}" font-weight="800" fill="#0f172a" letter-spacing="-0.03">${esc(game.title)}</text>`);

  if (game.subtitle && !compact) {
    const titleW = measureMm(game.title, 3.0, true, FONT_TITLE);
    out.push(`<text x="${HEADER_INSET + 1.8 + titleW + 2.0}" y="${HEADER_H - 0.65}" font-family="${FONT_STACK}" font-size="1.62" font-weight="500" fill="#64748b">${esc(game.subtitle)}</text>`);
  }

  out.push(`<text x="${CARD_W - HEADER_INSET}" y="${HEADER_H - 0.65}" font-family="${FONT_STACK}" font-size="1.62" font-weight="700" fill="${game.accent}" text-anchor="end" letter-spacing="0.06">${esc(face.tag)}</text>`);

  // Header divider rule
  out.push(`<line x1="${PAD_X}" y1="${HEADER_H + 0.3}" x2="${CARD_W - PAD_X}" y2="${HEADER_H + 0.3}" stroke="#e2e8f0" stroke-width="0.22"/>`);

  // Center vertical column divider
  const midX = CARD_W / 2;
  out.push(`<line x1="${midX}" y1="${BODY_TOP}" x2="${midX}" y2="${BODY_BOT}" stroke="#e2e8f0" stroke-width="0.18"/>`);

  function renderColumn(items, colX) {
    let y = BODY_TOP;
    for (let idx = 0; idx < items.length; idx++) {
      const item = items[idx];

      if (item.h) {
        if (idx > 0) y += paraGap * 0.7;
        y += headSize * 0.85;
        out.push(`<text x="${colX}" y="${y.toFixed(2)}" font-family="${FONT_TITLE}" font-size="${headSize.toFixed(2)}" font-weight="800" fill="${game.accent}" letter-spacing="0.08">${esc(item.h)}</text>`);
        y += paraGap * 0.85;
        continue;
      }

      if (item.diagram) {
        y += 0.5;
        const diag = renderDiagram(item.diagram, colX, y, COL_W, game.accent, fourColor);
        out.push(diag.svg);
        y += diag.height;
        continue;
      }

      if (item.b) {
        const runs = parseInline(item.b, fourColor);
        const lines = wrapRuns(runs, COL_W - bulletIndent, bodySize);
        for (let li = 0; li < lines.length; li++) {
          y += li === 0 ? bodySize * 0.92 : lineH;
          if (li === 0) {
            out.push(`<circle cx="${(colX + 0.55).toFixed(2)}" cy="${(y - bodySize * 0.32).toFixed(2)}" r="0.34" fill="${game.accent}"/>`);
          }
          const tspans = lines[li].map((sp) => {
            const attrs = [];
            if (sp.bold) attrs.push('font-weight="700"');
            if (sp.color) attrs.push(`fill="${sp.color}"`);
            return `<tspan${attrs.length ? ' ' + attrs.join(' ') : ''}>${esc(sp.text)}</tspan>`;
          }).join('');
          out.push(`<text x="${(colX + bulletIndent).toFixed(2)}" y="${y.toFixed(2)}" font-family="${FONT_STACK}" font-size="${bodySize.toFixed(2)}" fill="#1e293b">${tspans}</text>`);
        }
        y += paraGap;
      }
    }
    if (y - paraGap > BODY_BOT + 0.35) {
      overflow = true;
    }
  }

  renderColumn(face.left, PAD_X);
  renderColumn(face.right, midX + COL_GAP / 2);

  return { svg: `<g>${out.join('')}</g>`, overflow };
}

/**
 * Render a standalone single card SVG (for interactive preview / inspection).
 */
export function renderStandaloneCardSvg(game, face, opts = {}) {
  const { svg, overflow } = renderCardGroup(game, face, { ...opts, showBorder: true });
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CARD_W} ${CARD_H}" width="${CARD_W}mm" height="${CARD_H}mm">${svg}</svg>`,
    overflow,
  };
}

/**
 * Render corner crop marks outside a rectangle (x, y, w, h)
 */
function renderCropMarks(x, y, w, h, len = 2.6, offset = 0.8) {
  const s = 'stroke="#64748b" stroke-width="0.18"';
  const x2 = x + w;
  const y2 = y + h;
  return `
    <g ${s}>
      <line x1="${x - offset - len}" y1="${y}" x2="${x - offset}" y2="${y}"/>
      <line x1="${x}" y1="${y - offset - len}" x2="${x}" y2="${y - offset}"/>
      <line x1="${x2 + offset}" y1="${y}" x2="${x2 + offset + len}" y2="${y}"/>
      <line x1="${x2}" y1="${y - offset - len}" x2="${x2}" y2="${y - offset}"/>
      <line x1="${x - offset - len}" y1="${y2}" x2="${x - offset}" y2="${y2}"/>
      <line x1="${x}" y1="${y2 + offset}" x2="${x}" y2="${y2 + offset + len}"/>
      <line x1="${x2 + offset}" y1="${y2}" x2="${x2 + offset + len}" y2="${y2}"/>
      <line x1="${x2}" y1="${y2 + offset}" x2="${x2}" y2="${y2 + offset + len}"/>
    </g>
  `;
}

/**
 * Render a 50 mm calibration ruler to verify physical print scale.
 */
function renderCalibrationRuler(x, y) {
  const parts = [];
  parts.push(`<line x1="${x}" y1="${y}" x2="${x + 50}" y2="${y}" stroke="#64748b" stroke-width="0.2"/>`);
  for (let mm = 0; mm <= 50; mm += 5) {
    const h = mm % 10 === 0 ? 1.5 : 0.9;
    parts.push(`<line x1="${x + mm}" y1="${y - h}" x2="${x + mm}" y2="${y + 0.3}" stroke="#64748b" stroke-width="0.18"/>`);
  }
  parts.push(`<text x="${x + 25}" y="${y + 2.0}" font-family="${FONT_STACK}" font-size="1.55" fill="#64748b" text-anchor="middle">50 mm scale check</text>`);
  return `<g>${parts.join('')}</g>`;
}

/**
 * Build paginated Canon SELPHY 148 × 100 mm sheets (4 cards per sheet, rotated -90°).
 * Each entry in `cards` is { game, face }.
 */
export function renderSelphySheets(cards, opts = {}) {
  const {
    gap = 0, // 0 mm = shared cut lines, 2 mm = gutter
    scaleComp = 1.0, // e.g. 0.965 to counter Selphy borderless overspray
    showCutGuides = true,
    showCalibration = true,
  } = opts;

  const sheets = [];
  for (let start = 0; start < cards.length; start += 4) {
    const batch = cards.slice(start, start + 4);
    const count = batch.length;
    const totalW = count * CARD_H + (count - 1) * gap; // each rotated card is 32 mm wide × 87 mm tall
    const startX = (SELPHY_W - totalW) / 2;
    const startY = (SELPHY_H - CARD_W) / 2; // 6.5 mm top & bottom

    const inner = [];
    let anyOverflow = false;

    batch.forEach((item, idx) => {
      const cx = startX + idx * (CARD_H + gap);
      const cy = startY;
      const { svg, overflow } = renderCardGroup(item.game, item.face, opts);
      if (overflow) anyOverflow = true;

      // Rotate landscape 87×32 card by -90° around origin, then translate into (cx, cy..cy+87)
      inner.push(`<g transform="translate(${cx.toFixed(2)}, ${(cy + CARD_W).toFixed(2)}) rotate(-90)">${svg}</g>`);

      if (showCutGuides) {
        inner.push(`<rect x="${cx.toFixed(2)}" y="${cy.toFixed(2)}" width="${CARD_H}" height="${CARD_W}" fill="none" stroke="#cbd5e1" stroke-width="0.15" stroke-dasharray="1.2 1.2"/>`);
      }
      inner.push(renderCropMarks(cx, cy, CARD_H, CARD_W, 2.2, 0.7));
    });

    const cxCenter = SELPHY_W / 2;
    const cyCenter = SELPHY_H / 2;
    const scaleTransform = scaleComp !== 1.0
      ? `transform="translate(${cxCenter}, ${cyCenter}) scale(${scaleComp.toFixed(4)}) translate(${-cxCenter}, ${-cyCenter})"`
      : '';

    const footer = [];
    if (showCalibration) {
      footer.push(`<g ${scaleTransform}>${renderCalibrationRuler(10, SELPHY_H - 3.2)}</g>`);
    }
    const sheetNum = sheets.length + 1;
    const totalSheets = Math.ceil(cards.length / 4);
    footer.push(`<text x="${SELPHY_W - 10}" y="${SELPHY_H - 1.5}" font-family="${FONT_STACK}" font-size="1.6" fill="#94a3b8" text-anchor="end">Air Deck · Selphy ${sheetNum}/${totalSheets}${scaleComp !== 1 ? ` · ${(scaleComp * 100).toFixed(1)}%` : ''}</text>`);

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SELPHY_W} ${SELPHY_H}" width="${SELPHY_W}mm" height="${SELPHY_H}mm">
      <rect width="${SELPHY_W}" height="${SELPHY_H}" fill="#ffffff"/>
      <g ${scaleTransform}>${inner.join('')}</g>
      ${footer.join('')}
    </svg>`;

    sheets.push({
      label: `Selphy Sheet ${sheetNum} of ${totalSheets}`,
      svg,
      overflow: anyOverflow,
      widthMm: SELPHY_W,
      heightMm: SELPHY_H,
    });
  }
  return sheets;
}

/**
 * Build A4 (210 × 297 mm) Duplex sheets: Front page + horizontally mirrored Back page.
 * Pairs: [{ game, front, back }] (back may be null in 1-face mode).
 */
export function renderA4DuplexSheets(pairs, opts = {}) {
  const { showCutGuides = true, showCalibration = true } = opts;
  const COLS = 2;
  const ROWS = 8;
  const PER_PAGE = COLS * ROWS;
  const gridW = COLS * CARD_W; // 174 mm
  const gridH = ROWS * CARD_H; // 256 mm
  const startX = (A4_W - gridW) / 2; // 18 mm
  const startY = (A4_H - gridH) / 2; // 20.5 mm

  const hasBacks = pairs.some((p) => p.back);
  const sheets = [];

  for (let start = 0; start < pairs.length; start += PER_PAGE) {
    const batch = pairs.slice(start, start + PER_PAGE);
    const pageIdx = Math.floor(start / PER_PAGE) + 1;

    // Front page
    const frontItems = [];
    let frontOverflow = false;
    batch.forEach((pair, i) => {
      const col = i % COLS;
      const row = Math.floor(i / COLS);
      const x = startX + col * CARD_W;
      const y = startY + row * CARD_H;
      const { svg, overflow } = renderCardGroup(pair.game, pair.front, opts);
      if (overflow) frontOverflow = true;
      frontItems.push(`<g transform="translate(${x}, ${y})">${svg}</g>`);
      if (showCutGuides) {
        frontItems.push(`<rect x="${x}" y="${y}" width="${CARD_W}" height="${CARD_H}" fill="none" stroke="#cbd5e1" stroke-width="0.15" stroke-dasharray="1.5 1.5"/>`);
      }
      frontItems.push(renderCropMarks(x, y, CARD_W, CARD_H, 3, 1));
    });

    sheets.push({
      label: `A4 Page ${pageIdx} — Fronts`,
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${A4_W} ${A4_H}" width="${A4_W}mm" height="${A4_H}mm">
        <rect width="${A4_W}" height="${A4_H}" fill="#ffffff"/>
        <text x="${startX}" y="${startY - 6}" font-family="${FONT_TITLE}" font-size="3.2" font-weight="700" fill="#64748b">Air Deck Rules · A4 Fronts (Page ${pageIdx}) — Print at 100% / Actual Size</text>
        ${frontItems.join('')}
        ${showCalibration ? renderCalibrationRuler(startX, A4_H - 10) : ''}
      </svg>`,
      overflow: frontOverflow,
      widthMm: A4_W,
      heightMm: A4_H,
    });

    // Mirrored Back page (for long-edge duplex)
    if (hasBacks) {
      const backItems = [];
      let backOverflow = false;
      batch.forEach((pair, i) => {
        if (!pair.back) return;
        const col = COLS - 1 - (i % COLS); // mirror horizontally!
        const row = Math.floor(i / COLS);
        const x = startX + col * CARD_W;
        const y = startY + row * CARD_H;
        const { svg, overflow } = renderCardGroup(pair.game, pair.back, opts);
        if (overflow) backOverflow = true;
        backItems.push(`<g transform="translate(${x}, ${y})">${svg}</g>`);
        if (showCutGuides) {
          backItems.push(`<rect x="${x}" y="${y}" width="${CARD_W}" height="${CARD_H}" fill="none" stroke="#cbd5e1" stroke-width="0.15" stroke-dasharray="1.5 1.5"/>`);
        }
        backItems.push(renderCropMarks(x, y, CARD_W, CARD_H, 3, 1));
      });

      sheets.push({
        label: `A4 Page ${pageIdx} — Backs (Duplex Long-Edge)`,
        svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${A4_W} ${A4_H}" width="${A4_W}mm" height="${A4_H}mm">
          <rect width="${A4_W}" height="${A4_H}" fill="#ffffff"/>
          <text x="${startX}" y="${startY - 6}" font-family="${FONT_TITLE}" font-size="3.2" font-weight="700" fill="#64748b">Air Deck Rules · A4 Backs (Mirrored for Flip on Long Edge)</text>
          ${backItems.join('')}
          ${showCalibration ? renderCalibrationRuler(startX, A4_H - 10) : ''}
        </svg>`,
        overflow: backOverflow,
        widthMm: A4_W,
        heightMm: A4_H,
      });
    }
  }
  return sheets;
}

/**
 * Build A4 (210 × 297 mm) Bi-Fold Strip sheets:
 * Each game is one 174 × 32 mm strip (Front left + dashed fold line + Back right).
 * Cut strip & fold in half -> instant double-sided 87 × 32 mm card with zero duplex alignment!
 */
export function renderA4BifoldSheets(pairs, opts = {}) {
  const { showCutGuides = true, showCalibration = true } = opts;
  const ROWS = 8;
  const stripW = CARD_W * 2; // 174 mm
  const gridH = ROWS * CARD_H; // 256 mm
  const startX = (A4_W - stripW) / 2; // 18 mm
  const startY = (A4_H - gridH) / 2; // 20.5 mm

  const sheets = [];
  for (let start = 0; start < pairs.length; start += ROWS) {
    const batch = pairs.slice(start, start + ROWS);
    const pageIdx = Math.floor(start / ROWS) + 1;
    const items = [];
    let anyOverflow = false;

    batch.forEach((pair, row) => {
      const y = startY + row * CARD_H;
      const f = renderCardGroup(pair.game, pair.front, opts);
      if (f.overflow) anyOverflow = true;
      items.push(`<g transform="translate(${startX}, ${y})">${f.svg}</g>`);

      if (pair.back) {
        const b = renderCardGroup(pair.game, pair.back, opts);
        if (b.overflow) anyOverflow = true;
        items.push(`<g transform="translate(${startX + CARD_W}, ${y})">${b.svg}</g>`);
      }

      // Outer strip cut box + center fold line
      if (showCutGuides) {
        items.push(`<rect x="${startX}" y="${y}" width="${stripW}" height="${CARD_H}" fill="none" stroke="#94a3b8" stroke-width="0.2"/>`);
      }
      // Dashed fold line down the center (x = startX + CARD_W)
      items.push(`<line x1="${startX + CARD_W}" y1="${y - 1.5}" x2="${startX + CARD_W}" y2="${y + CARD_H + 1.5}" stroke="#0ea5e9" stroke-width="0.25" stroke-dasharray="1.4 1.0"/>`);
      items.push(renderCropMarks(startX, y, stripW, CARD_H, 3, 1));
    });

    sheets.push({
      label: `A4 Bi-Fold Page ${pageIdx} (Cut 174×32 mm strip, fold on blue line)`,
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${A4_W} ${A4_H}" width="${A4_W}mm" height="${A4_H}mm">
        <rect width="${A4_W}" height="${A4_H}" fill="#ffffff"/>
        <text x="${startX}" y="${startY - 6}" font-family="${FONT_TITLE}" font-size="3.2" font-weight="700" fill="#64748b">Air Deck Rules · A4 Bi-Fold Strips — Cut outer box, fold on blue dashed line (100% scale)</text>
        ${items.join('')}
        ${showCalibration ? renderCalibrationRuler(startX, A4_H - 10) : ''}
      </svg>`,
      overflow: anyOverflow,
      widthMm: A4_W,
      heightMm: A4_H,
    });
  }
  return sheets;
}

/**
 * Rasterize an SVG string to a crisp PNG Blob at exact pixel dimensions (e.g., 1748 × 1181 for 300 DPI Selphy).
 */
export async function svgToPngBlob(svgString, pxW = SELPHY_PX_W, pxH = SELPHY_PX_H) {
  const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = (e) => reject(e);
      i.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = pxW;
    canvas.height = pxH;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, pxW, pxH);
    ctx.drawImage(img, 0, 0, pxW, pxH);
    return await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}
