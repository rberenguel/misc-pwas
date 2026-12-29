// pipix — Alternate Artistic Poster Presentations (separate from poster.js)
// Layouts:
//   1. orbital       — Circular π Astrolabe Dial + dot-matrix pips + radial chord arcs
//   2. punchcard     — Vintage Jacquard / Hollerith punched paper-tape strips + sprocket holes
//   3. constellation — Connected node-graph / circuit-trace glyphs + ascending diagonal π river

window.PipixPosterStyles = (() => {
  'use strict';

  const LAYOUTS = [
    { id: 'classic',       label: 'Classic Mesh' },
    { id: 'wrapunfold',    label: 'Wrap Unfold' },
    { id: 'orbital',       label: 'Orbital Dial' },
    { id: 'punchcard',     label: 'Punch Tape' },
    { id: 'constellation', label: 'Node Trace' },
  ];

  const PALETTES = {
    observatory: {
      bg: '#060a16',
      bg2: '#0b142b',
      ink: '#eaf3ff',
      sub: '#8ea5cf',
      muted: '#596e99',
      accent: '#5ec2ff',
      gold: '#f6c453',
      heart: '#fb7185',
      hole: '#02040a',
      card: '#0e1830',
      border: '#223561',
      strands: ['#5ec2ff', '#7dd3fc', '#38bdf8', '#60a5fa', '#818cf8', '#34d399', '#f6c453', '#a78bfa'],
    },
    archival: {
      bg: '#f2ecdf',
      bg2: '#e7dfd0',
      ink: '#171b26',
      sub: '#4e5566',
      muted: '#827c70',
      accent: '#1b3f7d',
      gold: '#c83e2b',
      heart: '#c83e2b',
      hole: '#191c24',
      card: '#ece4d3',
      border: '#bfb5a1',
      strands: ['#1b3f7d', '#245299', '#1c6d7a', '#354b7a', '#4f3d85', '#187a52', '#9c6318', '#782b52'],
    },
  };

  const SYM_BADGES = ['', '↻90°', '↻180°', '↻270°', '⇄', '⇄↻90°', '⇅', '⇄↻270°'];
  function formatTransformTag(hit) {
    const parts = [];
    if (hit.symId && SYM_BADGES[hit.symId]) parts.push(SYM_BADGES[hit.symId]);
    if (hit.inverted) parts.push('◐');
    return parts.join(' ');
  }

  function invTransformCoord(sym, w, h, ax, ay) {
    let rx = ax, ry = ay;
    const rot = sym & 3;
    if (w === h) {
      if (rot === 1) { const t = rx; rx = ry; ry = (w - 1) - t; }
      else if (rot === 2) { rx = (w - 1) - rx; ry = (w - 1) - ry; }
      else if (rot === 3) { const t = rx; rx = (w - 1) - ry; ry = t; }
    } else if (rot === 2) {
      rx = (w - 1) - rx; ry = (h - 1) - ry;
    }
    if (sym & 4) rx = (w - 1) - rx;
    return [rx, ry];
  }

  function readBitSafe(piBytes, bitOff) {
    if (bitOff < 0) return -1;
    const bo = Math.floor(bitOff / 8);
    if (bo >= piBytes.length) return -1;
    return (piBytes[bo] >>> (7 - (bitOff % 8))) & 1;
  }

  function extractAlignedGrid(piBytes, hit, w, h) {
    const out = new Uint8Array(w * h);
    for (let ay = 0; ay < h; ay++) {
      for (let ax = 0; ax < w; ax++) {
        const [rx, ry] = invTransformCoord(hit.symId, w, h, ax, ay);
        const b = readBitSafe(piBytes, hit.bitOffset + ry * hit.stride + rx);
        out[ay * w + ax] = b < 0 ? 0 : (hit.inverted ? (b ^ 1) : b);
      }
    }
    return out;
  }

  function normalizeItems(opts) {
    const dedication = (opts.dedication && opts.dedication.trim()) ? opts.dedication.trim() : '';
    const subtitle = 'FOUND IN THE BINARY DIGITS OF π = 3.1415926535…';
    if (opts.mode === 'word') {
      return {
        title: (opts.title && opts.title.trim()) ? opts.title.trim() : opts.word,
        subtitle,
        dedication,
        items: opts.glyphHits.map((g) => {
          const gw = g.w || 5, gh = g.h || 7;
          return {
            char: g.char,
            spaceBefore: !!g.spaceBefore,
            w: gw, h: gh,
            hit: g.hit,
            grid: extractAlignedGrid(opts.piBytes, g.hit, gw, gh),
          };
        }),
      };
    }
    return {
      title: (opts.title && opts.title.trim()) ? opts.title.trim() : `${opts.w}×${opts.h} PATTERN IN π`,
      subtitle,
      dedication,
      items: [{
        char: '',
        spaceBefore: false,
        w: opts.w, h: opts.h,
        hit: opts.hit,
        grid: extractAlignedGrid(opts.piBytes, opts.hit, opts.w, opts.h),
      }],
    };
  }

  function drawFooterDedication(ctx, T, W, H, pad, dedication, footLine) {
    ctx.textAlign = 'center';
    if (dedication) {
      ctx.fillStyle = T.ink;
      ctx.font = 'italic 500 23px Georgia, "Times New Roman", serif';
      ctx.fillText(dedication, W / 2, H - pad - 54, W - pad * 2 - 120);
    }
    ctx.fillStyle = T.muted;
    ctx.font = '500 15px ui-monospace, "SF Mono", Menlo, monospace';
    ctx.fillText(footLine, W / 2, H - pad - 24, W - pad * 2 - 80);
  }

  function drawFrame(ctx, T, W, H, pad) {
    ctx.strokeStyle = T.border;
    ctx.lineWidth = 2;
    ctx.strokeRect(pad, pad, W - pad * 2, H - pad * 2);
    const tick = 22;
    ctx.strokeStyle = T.gold;
    ctx.lineWidth = 2.8;
    for (const [cx, cy, dx, dy] of [
      [pad, pad, 1, 1], [W - pad, pad, -1, 1],
      [pad, H - pad, 1, -1], [W - pad, H - pad, -1, -1],
    ]) {
      ctx.beginPath();
      ctx.moveTo(cx, cy + dy * tick);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + dx * tick, cy);
      ctx.stroke();
    }
  }

  /* ============================================================================
   * LAYOUT 1: ORBITAL DIAL (Circular π Astrolabe + Dot-Matrix Pips + Radial Chords)
   * ============================================================================ */
  function renderOrbital(canvas, opts) {
    const T = PALETTES[opts.themeName] || PALETTES.observatory;
    const isDark = opts.themeName !== 'archival';
    const W = 2400, H = opts.ratio === '3:2' ? 1600 : 1800;
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    const { title, subtitle, dedication, items } = normalizeItems(opts);
    const piBytes = opts.piBytes;
    const totalBits = piBytes.length * 8;
    const pad = 74;

    ctx.fillStyle = T.bg;
    ctx.fillRect(0, 0, W, H);
    const radGrad = ctx.createRadialGradient(W * 0.5, H * 0.52, 60, W * 0.5, H * 0.52, H * 0.55);
    radGrad.addColorStop(0, isDark ? 'rgba(94,194,255,0.12)' : 'rgba(27,63,125,0.08)');
    radGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = radGrad;
    ctx.fillRect(0, 0, W, H);
    drawFrame(ctx, T, W, H, pad);

    // Header
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = T.ink;
    ctx.font = '800 50px -apple-system, BlinkMacSystemFont, "Inter", sans-serif';
    ctx.fillText(title, W / 2, pad + 66);
    ctx.fillStyle = T.sub;
    ctx.font = '500 19px ui-monospace, "SF Mono", Menlo, monospace';
    ctx.fillText(subtitle, W / 2, pad + 106);

    // Grand circular π astrolabe dial
    const cx = W / 2;
    const cy = H * 0.535;
    const outerR = Math.min(W, H) * (opts.ratio === '3:2' ? 0.37 : 0.365);
    const innerR = outerR * 0.78;

    // Concentric astrolabe hairlines
    for (const [r, a, dash] of [
      [outerR + 34, 0.14, [3, 6]],
      [outerR,      0.45, []],
      [innerR,      0.24, []],
      [innerR * 0.62, 0.12, [4, 8]],
    ]) {
      ctx.save();
      ctx.strokeStyle = T.border;
      ctx.globalAlpha = a * 1.8;
      ctx.lineWidth = r === outerR ? 2 : 1.2;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Radial barcode of real π bit density around full 360° circumference
    const ticks = 360;
    for (let i = 0; i < ticks; i++) {
      const ang = (i / ticks) * Math.PI * 2 - Math.PI / 2;
      const b = piBytes[Math.floor((i / ticks) * (piBytes.length - 2))];
      let pc = 0;
      for (let k = 0; k < 8; k++) if ((b >> k) & 1) pc++;
      const len = 8 + pc * 3.6;
      ctx.strokeStyle = isDark ? 'rgba(94,194,255,0.28)' : 'rgba(27,63,125,0.24)';
      ctx.lineWidth = i % 30 === 0 ? 2.2 : 1.2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * outerR, cy + Math.sin(ang) * outerR);
      ctx.lineTo(cx + Math.cos(ang) * (outerR + len), cy + Math.sin(ang) * (outerR + len));
      ctx.stroke();
    }

    // Center dot-matrix glyph arrangement inside the dial
    const n = items.length;
    const isSingle = n === 1;
    const rows = n > 7 ? [items.slice(0, Math.ceil(n / 2)), items.slice(Math.ceil(n / 2))] : [items];
    const maxCols = Math.max(...rows.map((r) => r.length));
    const maxSpanW = innerR * 1.56;
    const cell = isSingle
      ? Math.floor(Math.min(innerR * 1.1 / items[0].w, innerR * 1.1 / items[0].h))
      : Math.floor(Math.min(34, maxSpanW / (maxCols * 6.4), (innerR * 1.15) / (rows.length * 8.5)));

    const anchors = [];
    let gIdx = 0;
    const totalBlockH = rows.length * (7 * cell) + (rows.length - 1) * (cell * 2.2);
    const startY = isSingle ? (cy - (items[0].h * cell) / 2) : (cy - totalBlockH / 2);

    rows.forEach((rowArr, rIdx) => {
      const gap = cell * 1.4;
      const rw = isSingle
        ? items[0].w * cell
        : rowArr.reduce((acc, it, i) => acc + it.w * cell + (i > 0 ? gap + (it.spaceBefore ? cell * 1.6 : 0) : 0), 0);
      let curX = cx - rw / 2;
      const gy0 = isSingle ? startY : startY + rIdx * (7 * cell + cell * 2.2);

      rowArr.forEach((it, i) => {
        if (i > 0) curX += gap + (it.spaceBefore ? cell * 1.6 : 0);
        const col = it.char === '♥' ? T.heart : T.strands[gIdx % T.strands.length];
        const gcx = curX + (it.w * cell) / 2;
        const gcy = gy0 + (it.h * cell) / 2;
        const ang = (it.hit.bitOffset / totalBits) * Math.PI * 2 - Math.PI / 2;
        const rx = cx + Math.cos(ang) * outerR;
        const ry = cy + Math.sin(ang) * outerR;
        anchors.push({ it, gx0: curX, gy0, gcx, gcy, col, ang, rx, ry });
        curX += it.w * cell;
        gIdx++;
      });
    });

    // Draw sweeping orbital chords from each glyph to its exact angular coordinate on the π dial
    anchors.forEach((a) => {
      ctx.save();
      ctx.strokeStyle = a.col;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 2.0;
      const ctrlR = innerR * 0.85;
      const midAng = a.ang + 0.14;
      ctx.beginPath();
      ctx.moveTo(a.gcx, a.gcy);
      ctx.quadraticCurveTo(cx + Math.cos(midAng) * ctrlR, cy + Math.sin(midAng) * ctrlR, a.rx, a.ry);
      ctx.stroke();

      // Secondary ghost chord
      ctx.globalAlpha = 0.18;
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(a.gcx, a.gcy);
      ctx.quadraticCurveTo(cx + Math.cos(a.ang - 0.18) * ctrlR, cy + Math.sin(a.ang - 0.18) * ctrlR, a.rx, a.ry);
      ctx.stroke();
      ctx.restore();

      // Dial pin + radial bit offset label
      ctx.fillStyle = a.col;
      ctx.beginPath();
      ctx.arc(a.rx, a.ry, 6.5, 0, Math.PI * 2);
      ctx.fill();

      const lx = cx + Math.cos(a.ang) * (outerR + 58);
      const ly = cy + Math.sin(a.ang) * (outerR + 58);
      const xform = formatTransformTag(a.it.hit);
      ctx.fillStyle = T.sub;
      ctx.font = '600 14px ui-monospace, "SF Mono", Menlo, monospace';
      ctx.textAlign = Math.cos(a.ang) > 0.2 ? 'left' : (Math.cos(a.ang) < -0.2 ? 'right' : 'center');
      ctx.fillText(`${a.it.char ? a.it.char + ' ' : ''}#${a.it.hit.bitOffset.toLocaleString()}${xform ? ' ' + xform : ''}`, lx, ly);
    });

    // Cardinal markers on the π astrolabe ring so the circular stream is immediately readable
    ctx.font = '600 14px ui-monospace, "SF Mono", Menlo, monospace';
    ctx.fillStyle = T.muted;
    const totalM = (totalBits / 1e6).toFixed(1);
    for (const [deg, lbl] of [[0, 'BIT 0'], [90, `${(totalBits * 0.25 / 1e6).toFixed(1)}M`], [180, `${(totalBits * 0.5 / 1e6).toFixed(1)}M`], [270, `${(totalBits * 0.75 / 1e6).toFixed(1)}M`]]) {
      const a = (deg * Math.PI) / 180 - Math.PI / 2;
      const mx = cx + Math.cos(a) * (outerR + 46);
      const my = cy + Math.sin(a) * (outerR + 46);
      ctx.textAlign = 'center';
      ctx.fillText(lbl, mx, my);
    }

    // Draw dot-matrix circular pips WITH real surrounding π bit context halo around each glyph
    const halo = isSingle ? 4 : (n <= 4 ? 2 : 1);
    anchors.forEach((a) => {
      const { it, gx0, gy0, col } = a;
      for (let ay = -halo; ay < it.h + halo; ay++) {
        for (let ax = -halo; ax < it.w + halo; ax++) {
          const inCrop = ax >= 0 && ax < it.w && ay >= 0 && ay < it.h;
          const [rx, ry] = invTransformCoord(it.hit.symId, it.w, it.h, ax, ay);
          const rawB = readBitSafe(piBytes, it.hit.bitOffset + ry * it.hit.stride + rx);
          if (rawB < 0) continue;
          const val = it.hit.inverted ? (rawB ^ 1) : rawB;
          const px = gx0 + (ax + 0.5) * cell;
          const py = gy0 + (ay + 0.5) * cell;

          if (!inCrop) {
            const dx = ax < 0 ? -ax : (ax >= it.w ? ax - it.w + 1 : 0);
            const dy = ay < 0 ? -ay : (ay >= it.h ? ay - it.h + 1 : 0);
            const dist = Math.hypot(dx / halo, dy / halo);
            if (dist > 1.25) continue;
            ctx.save();
            ctx.globalAlpha = Math.max(0.08, (1 - dist * 0.72) * 0.28);
            if (val) {
              ctx.fillStyle = col;
              ctx.beginPath();
              ctx.arc(px, py, cell * 0.26, 0, Math.PI * 2);
              ctx.fill();
            } else {
              ctx.strokeStyle = T.border;
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.arc(px, py, cell * 0.12, 0, Math.PI * 2);
              ctx.stroke();
            }
            ctx.restore();
          } else if (val) {
            ctx.save();
            ctx.shadowColor = isDark ? col : 'transparent';
            ctx.shadowBlur = isDark ? cell * 0.45 : 0;
            ctx.fillStyle = it.char === '♥' ? T.heart : T.ink;
            ctx.beginPath();
            ctx.arc(px, py, cell * 0.36, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          } else {
            ctx.strokeStyle = T.border;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.arc(px, py, cell * 0.16, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }
      // Subtle crop bracket so the viewer sees the exact extracted window
      ctx.save();
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(gx0 - 3, gy0 - 3, it.w * cell + 6, it.h * cell + 6);
      ctx.restore();
    });

    // Quiet footer
    const foot = items.map((it) => `${it.char ? it.char + '@' : ''}#${it.hit.bitOffset.toLocaleString()}`).join('   ·   ');
    drawFooterDedication(ctx, T, W, H, pad, dedication, foot);
  }

  /* ============================================================================
   * LAYOUT 2: PUNCH TAPE (Jacquard / Hollerith Paper Tape + Sprocket Feed Holes)
   * ============================================================================ */
  function renderPunchcard(canvas, opts) {
    const T = PALETTES[opts.themeName] || PALETTES.observatory;
    const isDark = opts.themeName !== 'archival';
    const W = 2400, H = opts.ratio === '3:2' ? 1600 : 1800;
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    const { title, subtitle, dedication, items } = normalizeItems(opts);
    const piBytes = opts.piBytes;
    const pad = 74;

    ctx.fillStyle = T.bg;
    ctx.fillRect(0, 0, W, H);
    drawFrame(ctx, T, W, H, pad);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = T.ink;
    ctx.font = '800 50px -apple-system, BlinkMacSystemFont, "Inter", sans-serif';
    ctx.fillText(title, W / 2, pad + 68);
    ctx.fillStyle = T.sub;
    ctx.font = '500 19px ui-monospace, "SF Mono", Menlo, monospace';
    ctx.fillText(subtitle, W / 2, pad + 108);

    // Split items into 1 or 2 horizontal punched paper-tape bands
    const n = items.length;
    const tapeRows = n > 6 ? [items.slice(0, Math.ceil(n / 2)), items.slice(Math.ceil(n / 2))] : [items];
    const bandTop = pad + 175;
    const bandBot = H - pad - 105;
    const availH = bandBot - bandTop;
    const bandH = tapeRows.length === 1 ? Math.min(680, availH * 0.78) : (availH - 64) / 2;
    const tapeX = pad + 56;
    const tapeW = W - tapeX * 2;

    tapeRows.forEach((rowItems, rIdx) => {
      const y0 = tapeRows.length === 1
        ? bandTop + (availH - bandH) / 2
        : bandTop + rIdx * (bandH + 64);

      // Paper tape strip body
      ctx.fillStyle = T.card;
      ctx.fillRect(tapeX, y0, tapeW, bandH);
      ctx.strokeStyle = T.border;
      ctx.lineWidth = 2;
      ctx.strokeRect(tapeX, y0, tapeW, bandH);

      // Sprocket feed-holes along top and bottom margins of the tape!
      const sprocketStep = 36;
      ctx.fillStyle = T.hole;
      for (let sx = tapeX + 26; sx < tapeX + tapeW - 20; sx += sprocketStep) {
        ctx.beginPath();
        ctx.arc(sx, y0 + 22, 6, 0, Math.PI * 2);
        ctx.arc(sx, y0 + bandH - 22, 6, 0, Math.PI * 2);
        ctx.fill();
      }

      // Faint continuous background real-pi micro-punches across the entire tape
      const gridRows = rowItems[0].h;
      const innerTop = y0 + 52;
      const innerH = bandH - 104;
      const cell = Math.floor(Math.min(innerH / gridRows, (tapeW - 120) / (rowItems.length * (rowItems[0].w + 2.2))));
      const bgCols = Math.floor((tapeW - 60) / cell);
      const bgStartX = tapeX + Math.floor((tapeW - bgCols * cell) / 2);
      const bgStartY = innerTop + Math.floor((innerH - gridRows * cell) / 2);

      for (let gy = 0; gy < gridRows; gy++) {
        for (let gx = 0; gx < bgCols; gx++) {
          const b = readBitSafe(piBytes, (rIdx * 100000 + gy * 1031 + gx * 17) % (piBytes.length * 8));
          if (b === 1) {
            ctx.fillStyle = isDark ? 'rgba(94,194,255,0.08)' : 'rgba(23,27,38,0.07)';
            const pw = cell * 0.42, ph = cell * 0.62;
            ctx.fillRect(bgStartX + gx * cell + (cell - pw) / 2, bgStartY + gy * cell + (cell - ph) / 2, pw, ph);
          }
        }
      }

      // Render each discovered glyph WITH its real surrounding π tape punches (±2 cols) inside a reading-head window!
      const gapCols = rowItems.length <= 2 ? 5 : 3;
      const totalCols = rowItems.reduce((acc, it, i) => acc + it.w + (i > 0 ? gapCols + (it.spaceBefore ? 2 : 0) : 0), 0);
      let colCursor = Math.floor((bgCols - totalCols) / 2);

      rowItems.forEach((it, i) => {
        if (i > 0) colCursor += gapCols + (it.spaceBefore ? 2 : 0);
        const gx0 = bgStartX + colCursor * cell;
        const accent = it.char === '♥' ? T.heart : T.gold;

        // Real surrounding π punches on the tape immediately left & right of this glyph (±2 cols at exact stride S)
        const sidePad = rowItems.length <= 3 ? 3 : 1;
        for (let ay = 0; ay < it.h; ay++) {
          for (let ax = -sidePad; ax < it.w + sidePad; ax++) {
            const inCrop = ax >= 0 && ax < it.w;
            if (inCrop) continue;
            const [rx, ry] = invTransformCoord(it.hit.symId, it.w, it.h, ax, ay);
            const rawB = readBitSafe(piBytes, it.hit.bitOffset + ry * it.hit.stride + rx);
            if (rawB < 0) continue;
            const val = it.hit.inverted ? (rawB ^ 1) : rawB;
            const cx = gx0 + ax * cell;
            const cy = bgStartY + ay * cell;
            if (val) {
              const sw = cell * 0.46, sh = cell * 0.64;
              ctx.fillStyle = isDark ? 'rgba(94,194,255,0.22)' : 'rgba(23,27,38,0.22)';
              ctx.fillRect(cx + (cell - sw) / 2, cy + (cell - sh) / 2, sw, sh);
            }
          }
        }

        // Translucent mechanical reading-head frame around the exact extracted glyph
        ctx.save();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2.2;
        ctx.strokeRect(gx0 - 4, bgStartY - 6, it.w * cell + 8, it.h * cell + 12);
        ctx.restore();

        for (let y = 0; y < it.h; y++) {
          for (let x = 0; x < it.w; x++) {
            const val = it.grid[y * it.w + x];
            const cx = gx0 + x * cell;
            const cy = bgStartY + y * cell;
            if (val) {
              const sw = cell * 0.56;
              const sh = cell * 0.74;
              const sx = cx + (cell - sw) / 2;
              const sy = cy + (cell - sh) / 2;
              ctx.fillStyle = it.char === '♥' ? T.heart : (isDark ? T.accent : T.hole);
              ctx.fillRect(sx, sy, sw, sh);
              ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.25)';
              ctx.lineWidth = 1.2;
              ctx.strokeRect(sx, sy, sw, sh);
            } else {
              ctx.fillStyle = isDark ? 'rgba(142,165,207,0.16)' : 'rgba(23,27,38,0.12)';
              ctx.beginPath();
              ctx.arc(cx + cell / 2, cy + cell / 2, Math.max(1.5, cell * 0.06), 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }

        // Address + wrap-width stamp printed beneath the tape strip
        const xform = formatTransformTag(it.hit);
        ctx.textAlign = 'center';
        ctx.fillStyle = T.sub;
        ctx.font = '600 14px ui-monospace, "SF Mono", Menlo, monospace';
        ctx.fillText(`#${it.hit.bitOffset.toLocaleString()} · S=${it.hit.stride.toLocaleString()}${xform ? ' · ' + xform : ''}`, gx0 + (it.w * cell) / 2, y0 + bandH + 22);

        colCursor += it.w;
      });
    });

    const foot = items.map((it) => `${it.char ? it.char + '@' : ''}#${it.hit.bitOffset.toLocaleString()}`).join('   ·   ');
    drawFooterDedication(ctx, T, W, H, pad, dedication, foot);
  }

  /* ============================================================================
   * LAYOUT 3: NODE TRACE (Connected Circuit/Constellation Strokes + Diagonal π River)
   * ============================================================================ */
  function renderConstellation(canvas, opts) {
    const T = PALETTES[opts.themeName] || PALETTES.observatory;
    const isDark = opts.themeName !== 'archival';
    const W = 2400, H = opts.ratio === '3:2' ? 1600 : 1800;
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    const { title, subtitle, dedication, items } = normalizeItems(opts);
    const piBytes = opts.piBytes;
    const pad = 74;

    ctx.fillStyle = T.bg;
    ctx.fillRect(0, 0, W, H);
    drawFrame(ctx, T, W, H, pad);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = T.ink;
    ctx.font = '800 50px -apple-system, BlinkMacSystemFont, "Inter", sans-serif';
    ctx.fillText(title, W / 2, pad + 68);
    ctx.fillStyle = T.sub;
    ctx.font = '500 19px ui-monospace, "SF Mono", Menlo, monospace';
    ctx.fillText(subtitle, W / 2, pad + 108);

    // Sweeping diagonal harmonic π bit-density river across the canvas
    const xL = pad + 60, xR = W - pad - 60;
    const yBot = H - pad - 150, yTop = pad + 210;
    ctx.save();
    for (let layer = -3; layer <= 3; layer++) {
      ctx.strokeStyle = layer === 0 ? T.gold : T.accent;
      ctx.globalAlpha = layer === 0 ? 0.25 : 0.08;
      ctx.lineWidth = layer === 0 ? 2 : 1.2;
      ctx.beginPath();
      for (let i = 0; i <= 120; i++) {
        const t = i / 120;
        const b = piBytes[Math.floor(t * (piBytes.length - 4))];
        const jitter = ((b - 128) / 128) * 18;
        const px = xL + t * (xR - xL);
        const py = yBot + t * (yTop - yBot) + layer * 44 + Math.sin(t * Math.PI * 3 + layer) * 36 + jitter;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();

    // Place glyphs along a graceful ascending diagonal (or centered for 1 glyph)
    const n = items.length;
    const isSingle = n === 1;
    const cell = isSingle
      ? Math.floor(Math.min(720 / items[0].w, 720 / items[0].h))
      : Math.floor(Math.min(46, (xR - xL - 120) / (n * 6.5)));

    items.forEach((it, idx) => {
      const col = it.char === '♥' ? T.heart : T.strands[idx % T.strands.length];
      const t = isSingle ? 0.5 : (idx + 0.5) / n;
      const gcx = isSingle ? W / 2 : (xL + 80 + t * (xR - xL - 160));
      const gcy = isSingle ? H * 0.52 : (yBot - 80 + t * (yTop - yBot + 160) + (idx % 2 === 0 ? -24 : 24));
      const gx0 = gcx - (it.w * cell) / 2;
      const gy0 = gcy - (it.h * cell) / 2;

      // Surrounding real-π starfield (unconnected real surrounding 1-bits at this glyph's exact stride!)
      const starPad = isSingle ? 4 : 2;
      for (let ay = -starPad; ay < it.h + starPad; ay++) {
        for (let ax = -starPad; ax < it.w + starPad; ax++) {
          if (ax >= 0 && ax < it.w && ay >= 0 && ay < it.h) continue;
          const [rx, ry] = invTransformCoord(it.hit.symId, it.w, it.h, ax, ay);
          const rawB = readBitSafe(piBytes, it.hit.bitOffset + ry * it.hit.stride + rx);
          if (rawB < 0) continue;
          const val = it.hit.inverted ? (rawB ^ 1) : rawB;
          if (!val) continue;
          const dx = ax < 0 ? -ax : (ax >= it.w ? ax - it.w + 1 : 0);
          const dy = ay < 0 ? -ay : (ay >= it.h ? ay - it.h + 1 : 0);
          const dist = Math.hypot(dx / starPad, dy / starPad);
          if (dist > 1.3) continue;
          ctx.save();
          ctx.fillStyle = col;
          ctx.globalAlpha = Math.max(0.10, (1 - dist * 0.72) * 0.36);
          ctx.beginPath();
          ctx.arc(gx0 + (ax + 0.5) * cell, gy0 + (ay + 0.5) * cell, Math.max(2, cell * 0.09), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // Connect adjacent lit 1-bits (horizontal, vertical, diagonal) as sleek circuit/constellation edges!
      ctx.save();
      ctx.strokeStyle = col;
      ctx.shadowColor = isDark ? col : 'transparent';
      ctx.shadowBlur = isDark ? 12 : 0;
      ctx.lineWidth = Math.max(2.5, cell * 0.14);
      ctx.lineCap = 'round';
      for (let y = 0; y < it.h; y++) {
        for (let x = 0; x < it.w; x++) {
          if (!it.grid[y * it.w + x]) continue;
          const x1 = gx0 + (x + 0.5) * cell;
          const y1 = gy0 + (y + 0.5) * cell;
          for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) {
            const nx = x + dx, ny = y + dy;
            if (nx >= 0 && nx < it.w && ny >= 0 && ny < it.h && it.grid[ny * it.w + nx]) {
              ctx.beginPath();
              ctx.moveTo(x1, y1);
              ctx.lineTo(gx0 + (nx + 0.5) * cell, gy0 + (ny + 0.5) * cell);
              ctx.stroke();
            }
          }
        }
      }
      ctx.restore();

      // Draw crisp star/circuit nodes at every lit 1-bit
      for (let y = 0; y < it.h; y++) {
        for (let x = 0; x < it.w; x++) {
          const px = gx0 + (x + 0.5) * cell;
          const py = gy0 + (y + 0.5) * cell;
          if (it.grid[y * it.w + x]) {
            ctx.fillStyle = T.ink;
            ctx.beginPath();
            ctx.arc(px, py, Math.max(3.5, cell * 0.17), 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = col;
            ctx.lineWidth = 2;
            ctx.stroke();
          } else {
            ctx.fillStyle = isDark ? 'rgba(142,165,207,0.14)' : 'rgba(23,27,38,0.12)';
            ctx.beginPath();
            ctx.arc(px, py, Math.max(1.5, cell * 0.05), 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Floating coordinate tag below glyph
      const xform = formatTransformTag(it.hit);
      ctx.textAlign = 'center';
      ctx.fillStyle = T.sub;
      ctx.font = '600 14px ui-monospace, "SF Mono", Menlo, monospace';
      ctx.fillText(`#${it.hit.bitOffset.toLocaleString()}${xform ? ' · ' + xform : ''}`, gcx, gy0 + it.h * cell + 26);
    });

    const foot = items.map((it) => `${it.char ? it.char + '@' : ''}#${it.hit.bitOffset.toLocaleString()}`).join('   →   ');
    drawFooterDedication(ctx, T, W, H, pad, dedication, foot);
  }

  /* ============================================================================
   * LAYOUT 4: WRAP UNFOLD (Visually demonstrates 1D π -> 2D stride S wrapping!)
   * ============================================================================ */
  function renderWrapUnfold(canvas, opts) {
    const T = PALETTES[opts.themeName] || PALETTES.observatory;
    const isDark = opts.themeName !== 'archival';
    const W = 2400, H = opts.ratio === '3:2' ? 1600 : 1800;
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    const { title, subtitle, dedication, items } = normalizeItems(opts);
    const piBytes = opts.piBytes;
    const totalBits = piBytes.length * 8;
    const pad = 74;

    ctx.fillStyle = T.bg;
    ctx.fillRect(0, 0, W, H);
    drawFrame(ctx, T, W, H, pad);

    // Header
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = T.ink;
    ctx.font = '800 50px -apple-system, BlinkMacSystemFont, "Inter", sans-serif';
    ctx.fillText(title, W / 2, pad + 64);
    ctx.fillStyle = T.sub;
    ctx.font = '500 19px ui-monospace, "SF Mono", Menlo, monospace';
    ctx.fillText(subtitle, W / 2, pad + 104);

    const n = items.length;
    const contentTop = pad + 150;
    const timelineY = H - pad - 120;
    const contentBot = timelineY - 56;
    const contentH = contentBot - contentTop;

    if (n === 1) {
      // SINGLE PATTERN: Left = 2D Cropped Tile, Right = Full Row-by-Row Unfolded 1D Stream + Hairpin Wrap Arcs!
      const it = items[0];
      const leftW = 860;
      const rightX = pad + 90 + leftW + 70;
      const rightW = W - pad - 90 - rightX;
      const cell = Math.floor(Math.min((leftW - 140) / (it.w + 4), (contentH - 100) / (it.h + 4)));
      const gx0 = Math.floor(pad + 90 + (leftW - it.w * cell) / 2);
      const gy0 = Math.floor(contentTop + (contentH - it.h * cell) / 2);

      // Draw 2D tile + real surrounding π halo on the left
      for (let ay = -2; ay < it.h + 2; ay++) {
        for (let ax = -2; ax < it.w + 2; ax++) {
          const inCrop = ax >= 0 && ax < it.w && ay >= 0 && ay < it.h;
          const [rx, ry] = invTransformCoord(it.hit.symId, it.w, it.h, ax, ay);
          const rawB = readBitSafe(piBytes, it.hit.bitOffset + ry * it.hit.stride + rx);
          if (rawB < 0) continue;
          const val = it.hit.inverted ? (rawB ^ 1) : rawB;
          const px = gx0 + ax * cell, py = gy0 + ay * cell;
          if (!inCrop) {
            ctx.fillStyle = val ? (isDark ? 'rgba(94,194,255,0.16)' : 'rgba(27,63,125,0.16)') : 'transparent';
            ctx.fillRect(px + 4, py + 4, cell - 8, cell - 8);
          } else {
            ctx.fillStyle = val ? T.accent : T.card;
            ctx.fillRect(px + 2, py + 2, cell - 4, cell - 4);
            ctx.strokeStyle = T.border;
            ctx.lineWidth = 1;
            ctx.strokeRect(px + 2, py + 2, cell - 4, cell - 4);
          }
        }
      }
      ctx.strokeStyle = T.gold;
      ctx.lineWidth = 2.4;
      ctx.strokeRect(gx0 - 4, gy0 - 4, it.w * cell + 8, it.h * cell + 8);

      // Right side: Row-by-row 1D bitstream unfold with hairpin wrap-return arcs showing +S jump!
      const rowStep = Math.min(92, Math.floor((contentH - 40) / it.h));
      const unfoldTop = Math.floor(contentTop + (contentH - rowStep * it.h) / 2);
      const padBits = 6;
      const totalRowBits = it.w + padBits * 2;
      const bitCell = Math.floor(Math.min(34, (rightW - 140) / totalRowBits));
      const ribX0 = rightX + 90;
      const ribW = totalRowBits * bitCell;

      for (let r = 0; r < it.h; r++) {
        const ry = unfoldTop + r * rowStep;
        const rowBitStart = it.hit.bitOffset + r * it.hit.stride;

        // Row label on left of ribbon
        ctx.textAlign = 'right';
        ctx.fillStyle = T.muted;
        ctx.font = '600 14px ui-monospace, "SF Mono", Menlo, monospace';
        ctx.fillText(`r${r}`, ribX0 - 16, ry + bitCell * 0.55);

        // Actual 1D bit cells: leading context + highlighted tile row + trailing context
        for (let k = -padBits; k < it.w + padBits; k++) {
          const b = readBitSafe(piBytes, rowBitStart + k);
          if (b < 0) continue;
          const inRow = k >= 0 && k < it.w;
          const bx = ribX0 + (k + padBits) * bitCell;
          ctx.fillStyle = inRow
            ? (b ? T.accent : T.card)
            : (b ? (isDark ? 'rgba(94,194,255,0.20)' : 'rgba(27,63,125,0.20)') : 'transparent');
          ctx.fillRect(bx + 1, ry + 1, bitCell - 2, bitCell - 2);
          ctx.strokeStyle = inRow ? T.border : (isDark ? 'rgba(34,53,97,0.45)' : 'rgba(191,181,161,0.45)');
          ctx.lineWidth = 1;
          ctx.strokeRect(bx + 1, ry + 1, bitCell - 2, bitCell - 2);

          // Tiny 0/1 digit inside each cell
          ctx.textAlign = 'center';
          ctx.fillStyle = inRow ? (b ? T.bg : T.muted) : T.muted;
          ctx.font = '600 13px ui-monospace, "SF Mono", Menlo, monospace';
          ctx.fillText(String(b), bx + bitCell / 2, ry + bitCell / 2 + 1);
        }

        // Gold highlight box around the W extracted bits of row r
        ctx.strokeStyle = T.gold;
        ctx.lineWidth = 1.8;
        ctx.strokeRect(ribX0 + padBits * bitCell, ry, it.w * bitCell, bitCell);

        // Hairpin wrap-return arc from end of row r back to start of row r+1!
        if (r < it.h - 1) {
          const yMid = ry + bitCell + (rowStep - bitCell) / 2;
          const xEnd = ribX0 + ribW + 10;
          const xStart = ribX0 - 4;
          const skipped = it.hit.stride - it.w;
          const isContig = skipped <= 0;

          ctx.save();
          ctx.strokeStyle = T.gold;
          ctx.globalAlpha = isContig ? 0.75 : 0.55;
          ctx.lineWidth = isContig ? 1.8 : 1.4;
          if (!isContig) ctx.setLineDash([4, 4]);

          if (isContig) {
            ctx.beginPath();
            ctx.moveTo(xEnd, ry + bitCell / 2);
            ctx.lineTo(xEnd + 22, ry + bitCell / 2);
            ctx.lineTo(xEnd + 22, yMid);
            ctx.lineTo(xStart - 6, yMid);
            ctx.lineTo(xStart - 6, ry + rowStep + bitCell / 2);
            ctx.lineTo(xStart, ry + rowStep + bitCell / 2);
            ctx.stroke();
          } else {
            // Honest broken return path with central ellipsis gap for skipped bits!
            const midX = ribX0 + ribW / 2;
            const gapHalf = r === 0 ? 115 : 26;
            ctx.beginPath();
            ctx.moveTo(xEnd, ry + bitCell / 2);
            ctx.lineTo(xEnd + 22, ry + bitCell / 2);
            ctx.lineTo(xEnd + 22, yMid);
            ctx.lineTo(midX + gapHalf, yMid);
            ctx.moveTo(midX - gapHalf, yMid);
            ctx.lineTo(xStart - 6, yMid);
            ctx.lineTo(xStart - 6, ry + rowStep + bitCell / 2);
            ctx.lineTo(xStart, ry + rowStep + bitCell / 2);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.textAlign = 'center';
            ctx.fillStyle = T.gold;
            ctx.globalAlpha = 0.85;
            ctx.font = '600 13px ui-monospace, "SF Mono", Menlo, monospace';
            const skipLbl = r === 0
              ? `··· +${skipped.toLocaleString()} skipped ···`
              : '· · ·';
            ctx.fillText(skipLbl, midX, yMid + 1);
          }
          ctx.restore();
        }
      }
    } else {
      // WORD MODE: Each glyph paired with its own miniature 7-row wrap-unfold diagram + hairpin return arcs!
      const rows = n > 6 ? [items.slice(0, Math.ceil(n / 2)), items.slice(Math.ceil(n / 2))] : [items];
      const numRows = rows.length;
      const bandH = numRows === 1 ? contentH : (contentH - 36) / 2;
      const maxCols = Math.max(...rows.map((r) => r.length));
      const usableW = W - (pad + 70) * 2;
      const cardGap = 20;
      const cardW = Math.min(340, Math.floor((usableW - (maxCols - 1) * cardGap) / maxCols));

      let gIdx = 0;
      rows.forEach((rowItems, rIdx) => {
        const rowW = rowItems.length * cardW + (rowItems.length - 1) * cardGap;
        let curX = Math.floor((W - rowW) / 2);
        const y0 = Math.floor(contentTop + rIdx * (bandH + 36));

        rowItems.forEach((it) => {
          const col = it.char === '♥' ? T.heart : T.strands[gIdx % T.strands.length];
          const cx = curX + cardW / 2;

          // Subtle card container
          ctx.fillStyle = isDark ? 'rgba(14,24,48,0.55)' : 'rgba(236,228,211,0.65)';
          ctx.fillRect(curX, y0, cardW, bandH);
          ctx.strokeStyle = T.border;
          ctx.lineWidth = 1.2;
          ctx.strokeRect(curX, y0, cardW, bandH);

          // Top half of card: 2D glyph
          const glyphAreaH = bandH * 0.46;
          const cell = Math.floor(Math.min((cardW - 44) / (it.w + 2), (glyphAreaH - 22) / it.h));
          const gx0 = Math.floor(cx - (it.w * cell) / 2);
          const gy0 = Math.floor(y0 + 16 + (glyphAreaH - 16 - it.h * cell) / 2);

          for (let y = 0; y < it.h; y++) {
            for (let x = 0; x < it.w; x++) {
              const val = it.grid[y * it.w + x];
              ctx.fillStyle = val ? (it.char === '♥' ? T.heart : T.ink) : T.card;
              ctx.fillRect(gx0 + x * cell + 1, gy0 + y * cell + 1, cell - 2, cell - 2);
            }
          }
          ctx.strokeStyle = col;
          ctx.lineWidth = 1.8;
          ctx.strokeRect(gx0 - 3, gy0 - 3, it.w * cell + 6, it.h * cell + 6);

          // Bottom half of card: H-row unfolded wrap tape + hairpin return arrows!
          const uTop = y0 + glyphAreaH + 14;
          const uH = bandH - glyphAreaH - 54;
          const rStep = Math.floor(uH / it.h);
          const uBitW = Math.floor(Math.min(16, (cardW - 48) / (it.w + 6)));
          const uX0 = Math.floor(cx - ((it.w + 6) * uBitW) / 2);

          for (let r = 0; r < it.h; r++) {
            const ry = uTop + r * rStep;
            const rBit = it.hit.bitOffset + r * it.hit.stride;
            for (let k = -3; k < it.w + 3; k++) {
              const b = readBitSafe(piBytes, rBit + k);
              if (b < 0) continue;
              const inG = k >= 0 && k < it.w;
              const bx = uX0 + (k + 3) * uBitW;
              ctx.fillStyle = inG
                ? (b ? col : T.card)
                : (b ? (isDark ? 'rgba(94,194,255,0.22)' : 'rgba(27,63,125,0.22)') : 'transparent');
              ctx.fillRect(bx + 0.5, ry, uBitW - 1, Math.max(4, Math.min(uBitW - 2, rStep - 5)));
            }
            if (r < it.h - 1) {
              const bh = Math.max(4, Math.min(uBitW - 2, rStep - 5));
              const ym = ry + bh + (rStep - bh) / 2;
              const skipped = it.hit.stride - it.w;
              const isContig = skipped <= 0;
              const totalCols = it.w + 6;
              ctx.save();
              ctx.strokeStyle = col;
              ctx.globalAlpha = isContig ? 0.72 : 0.48;
              ctx.lineWidth = isContig ? 1.4 : 1.0;
              if (!isContig) ctx.setLineDash([2, 2]);
              if (isContig) {
                ctx.beginPath();
                ctx.moveTo(uX0 + totalCols * uBitW + 2, ry + bh / 2);
                ctx.lineTo(uX0 + totalCols * uBitW + 9, ry + bh / 2);
                ctx.lineTo(uX0 + totalCols * uBitW + 9, ym);
                ctx.lineTo(uX0 - 9, ym);
                ctx.lineTo(uX0 - 9, ry + rStep + bh / 2);
                ctx.lineTo(uX0 - 2, ry + rStep + bh / 2);
                ctx.stroke();
              } else {
                // Broken return path with explicit ellipsis gap showing skipped bits
                const midX = uX0 + (totalCols * 0.5) * uBitW;
                const gapHalf = 18;
                ctx.beginPath();
                ctx.moveTo(uX0 + totalCols * uBitW + 2, ry + bh / 2);
                ctx.lineTo(uX0 + totalCols * uBitW + 9, ry + bh / 2);
                ctx.lineTo(uX0 + totalCols * uBitW + 9, ym);
                ctx.lineTo(midX + gapHalf, ym);
                ctx.moveTo(midX - gapHalf, ym);
                ctx.lineTo(uX0 - 9, ym);
                ctx.lineTo(uX0 - 9, ry + rStep + bh / 2);
                ctx.lineTo(uX0 - 2, ry + rStep + bh / 2);
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.fillStyle = col;
                ctx.globalAlpha = 0.8;
                for (const dx of [-7, 0, 7]) {
                  ctx.beginPath();
                  ctx.arc(midX + dx, ym, 1.3, 0, Math.PI * 2);
                  ctx.fill();
                }
              }
              ctx.restore();
            }
          }

          // Wrap & bit coordinate label at card bottom
          const xform = formatTransformTag(it.hit);
          const skipTxt = it.hit.stride === it.w ? 'contiguous' : `skip +${(it.hit.stride - it.w).toLocaleString()}`;
          ctx.textAlign = 'center';
          ctx.fillStyle = T.sub;
          ctx.font = '600 13px ui-monospace, "SF Mono", Menlo, monospace';
          ctx.fillText(`#${it.hit.bitOffset.toLocaleString()} · ${skipTxt}${xform ? ' ' + xform : ''}`, cx, y0 + bandH - 14, cardW - 16);

          curX += cardW + cardGap;
          gIdx++;
        });
      });
    }

    // Bottom non-overlapping span timeline proving each glyph's full [b .. b + (H-1)*S] span is disjoint!
    const trackX0 = pad + 84, trackX1 = W - pad - 84, trackW = trackX1 - trackX0;
    ctx.strokeStyle = T.border;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(trackX0, timelineY);
    ctx.lineTo(trackX1, timelineY);
    ctx.stroke();

    items.forEach((it, idx) => {
      const col = it.char === '♥' ? T.heart : T.strands[idx % T.strands.length];
      const x0 = trackX0 + (it.hit.bitOffset / totalBits) * trackW;
      const endBit = it.hit.bitOffset + (it.h - 1) * it.hit.stride + it.w;
      const x1 = Math.max(x0 + 6, trackX0 + Math.min(1, endBit / totalBits) * trackW);
      ctx.fillStyle = col;
      ctx.fillRect(x0, timelineY - 7, x1 - x0, 14);
    });

    ctx.textAlign = 'left';
    ctx.fillStyle = T.muted;
    ctx.font = '600 13px ui-monospace, "SF Mono", Menlo, monospace';
    ctx.fillText('BIT 0', trackX0, timelineY + 22);
    ctx.textAlign = 'right';
    ctx.fillText(`BIT ${totalBits.toLocaleString()} (DISJOINT WRAP SPANS)`, trackX1, timelineY + 22);

    const foot = items.map((it) => `${it.char ? it.char + '@' : ''}#${it.hit.bitOffset.toLocaleString()}`).join('   →   ');
    drawFooterDedication(ctx, T, W, H, pad, dedication, foot);
  }

  function render(layoutId, canvas, opts) {
    if (layoutId === 'wrapunfold') return renderWrapUnfold(canvas, opts);
    if (layoutId === 'orbital') return renderOrbital(canvas, opts);
    if (layoutId === 'punchcard') return renderPunchcard(canvas, opts);
    if (layoutId === 'constellation') return renderConstellation(canvas, opts);
    return false;
  }

  return { LAYOUTS, render };
})();
