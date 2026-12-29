// pipix — High-Resolution Mathematical Poster Renderer (2400x1800 4:3 & 2400x1600 3:2)

window.PipixPoster = (() => {
  'use strict';

  const THEMES = {
    observatory: {
      bg: '#060a16',
      bgGlow: 'rgba(56, 132, 235, 0.16)',
      frameOuter: '#22345e',
      frameInner: '#182648',
      cornerTick: '#f6c453',
      title: '#f0f6ff',
      sub: '#8fa5cf',
      muted: '#5f76a3',
      accent: '#5ec2ff',
      gold: '#f6c453',
      ok: '#34d399',
      err: '#f87171',
      tileBg: '#0a1224',
      lit: '#68caff',
      litGlow: 'rgba(94, 194, 255, 0.42)',
      dark: '#0e1830',
      darkStroke: '#1a2b52',
      neighLit: 'rgba(94, 194, 255, 0.22)',
      neighDark: 'rgba(20, 34, 66, 0.45)',
      reticle: '#f6c453',
      colophonBg: 'rgba(10, 17, 34, 0.85)',
      colophonBorder: '#1f3159',
      hexHiBg: 'rgba(94, 194, 255, 0.22)',
      hexHiFg: '#ffffff',
    },
    archival: {
      bg: '#f4efe4',
      bgGlow: 'rgba(198, 178, 140, 0.18)',
      frameOuter: '#262b38',
      frameInner: '#b9b09c',
      cornerTick: '#c83e2b',
      title: '#161a24',
      sub: '#525969',
      muted: '#7c776b',
      accent: '#1d4485',
      gold: '#c83e2b',
      ok: '#187a52',
      err: '#c83e2b',
      tileBg: '#ebe4d5',
      lit: '#162442',
      litGlow: 'rgba(22, 36, 66, 0.12)',
      dark: '#e8e0cf',
      darkStroke: '#cfc6b2',
      neighLit: 'rgba(22, 36, 66, 0.20)',
      neighDark: 'rgba(22, 36, 66, 0.05)',
      reticle: '#c83e2b',
      colophonBg: 'rgba(235, 228, 213, 0.72)',
      colophonBorder: '#c9bfaa',
      hexHiBg: 'rgba(200, 62, 43, 0.15)',
      hexHiFg: '#a82c1b',
    },
  };

  // Inverse of transformCoord(sym, w, h, rx, ry) -> (ox, oy)
  // Given aligned coordinate (ax, ay), returns raw pi coordinate (rx, ry)
  // Supports out-of-bounds coordinates for seamless surrounding pi neighborhood!
  const SYM_BADGES = ['', '↻90°', '↻180°', '↻270°', '⇄', '⇄↻90°', '⇅', '⇄↻270°'];
  function formatTransformTag(hit) {
    const parts = [];
    if (hit.symId && SYM_BADGES[hit.symId]) parts.push(SYM_BADGES[hit.symId]);
    if (hit.inverted) parts.push('◐');
    return parts.join(' ');
  }

  function invTransformCoord(sym, w, h, ax, ay) {
    let rx = ax;
    let ry = ay;
    const rot = sym & 3;
    if (w === h) {
      if (rot === 1) { const t = rx; rx = ry; ry = (w - 1) - t; }
      else if (rot === 2) { rx = (w - 1) - rx; ry = (w - 1) - ry; }
      else if (rot === 3) { const t = rx; rx = (w - 1) - ry; ry = t; }
    } else if (rot === 2) {
      rx = (w - 1) - rx; ry = (h - 1) - ry;
    }
    if (sym & 4) {
      rx = (w - 1) - rx;
    }
    return [rx, ry];
  }

  function readBitSafe(piBytes, bitOff) {
    if (bitOff < 0) return -1;
    const bo = Math.floor(bitOff / 8);
    if (bo >= piBytes.length) return -1;
    const sh = bitOff % 8;
    return (piBytes[bo] >>> (7 - sh)) & 1;
  }

  function drawRoundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* ---------- Artsy Side-Margin Geometric Motifs (Pure Visual Math, Zero Text) ---------- */
  const PI_MOTIFS = [
    { id: 'archimedes', label: 'Archimedes Arcs' },
    { id: 'mandelbrot', label: 'Mandelbrot Cusp' },
    { id: 'harmonic',   label: 'Harmonic Waves' },
    { id: 'buffon',     label: 'Buffon Needles' },
    { id: 'none',       label: 'Minimal' },
  ];

  function drawSideMotifArt(ctx, T, isDark, motifId, innerX, innerY, innerW, innerH, piBytes) {
    if (motifId === 'none') return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(innerX, innerY, innerW, innerH);
    ctx.clip();

    const midY = innerY + innerH * 0.46;
    const strokeMain = T.accent;
    const strokeGold = T.cornerTick;
    const strokeSoft = T.sub;

    if (motifId === 'archimedes') {
      // Sweeping left & right giant circle arcs with nested inscribed/circumscribed polygon chords
      const R = innerH * 0.56;
      const sidesList = [
        [6,  0.22, strokeGold, 1.8],
        [12, 0.16, strokeMain, 1.3],
        [24, 0.12, strokeSoft, 1.0],
        [48, 0.08, strokeSoft, 0.8],
      ];

      for (const side of [-1, 1]) {
        const cx = side < 0 ? (innerX - R * 0.52) : (innerX + innerW + R * 0.52);
        // Main circle arc
        ctx.strokeStyle = strokeMain;
        ctx.globalAlpha = isDark ? 0.24 : 0.20;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(cx, midY, R, 0, Math.PI * 2);
        ctx.stroke();

        // Concentric faint compass rings
        ctx.strokeStyle = strokeSoft;
        ctx.globalAlpha = isDark ? 0.09 : 0.08;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 8]);
        ctx.beginPath();
        ctx.arc(cx, midY, R * 0.82, 0, Math.PI * 2);
        ctx.arc(cx, midY, R * 1.12, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Nested inscribed polygons + radial spokes to vertices
        for (const [nSides, alpha, col, lw] of sidesList) {
          ctx.strokeStyle = col;
          ctx.globalAlpha = isDark ? alpha : alpha * 1.1;
          ctx.lineWidth = lw;
          ctx.beginPath();
          for (let i = 0; i <= nSides; i++) {
            const a = (i / nSides) * Math.PI * 2;
            const px = cx + Math.cos(a) * R;
            const py = midY + Math.sin(a) * R;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }

        // Subtle vertex dots on the 12-gon
        ctx.fillStyle = strokeGold;
        ctx.globalAlpha = isDark ? 0.45 : 0.38;
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(cx + Math.cos(a) * R, midY + Math.sin(a) * R, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (motifId === 'mandelbrot') {
      // Main Mandelbrot cardioid cusp (c = 1/4 + eps) + escape orbit spirals on left & right flanks
      const scale = innerH * 0.42;
      for (const side of [-1, 1]) {
        const ox = side < 0 ? (innerX + innerW * 0.04) : (innerX + innerW * 0.96);
        const dir = side < 0 ? 1 : -1;

        // Cardioid parametric curve: c(t) = (e^(it)/2 - e^(2it)/4), cusp at x = 0.25
        for (const [rMult, alpha, col, lw] of [
          [1.0,  0.26, strokeMain, 2.0],
          [1.06, 0.11, strokeGold, 1.1],
          [0.94, 0.10, strokeSoft, 1.0],
        ]) {
          ctx.strokeStyle = col;
          ctx.globalAlpha = isDark ? alpha : alpha * 1.15;
          ctx.lineWidth = lw;
          ctx.beginPath();
          for (let i = 0; i <= 240; i++) {
            const t = (i / 240) * Math.PI * 2;
            const cr = (0.5 * Math.cos(t) - 0.25 * Math.cos(2 * t)) * rMult;
            const ci = (0.5 * Math.sin(t) - 0.25 * Math.sin(2 * t)) * rMult;
            // Shift so the cusp (0.25, 0) points inward toward the poster center
            const px = ox + dir * (cr + 0.12) * scale;
            const py = midY + ci * scale;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }

        // Escape-orbit trajectories z_{n+1} = z_n^2 + c near the cusp (c = 0.25 + eps)
        const cuspX = ox + dir * (0.25 + 0.12) * scale;
        const epsList = [0.008, 0.018, 0.036, 0.065, 0.11];
        epsList.forEach((eps, ei) => {
          let zr = 0, zi = 0;
          const cr = 0.25 + eps;
          const ci = (ei % 2 === 0 ? 1 : -1) * eps * 0.42;
          ctx.strokeStyle = ei === 0 ? strokeGold : strokeMain;
          ctx.globalAlpha = isDark ? (0.34 - ei * 0.05) : (0.30 - ei * 0.04);
          ctx.lineWidth = ei === 0 ? 1.8 : 1.1;
          ctx.beginPath();
          ctx.moveTo(cuspX, midY);
          for (let step = 0; step < 36; step++) {
            const nr = zr * zr - zi * zi + cr;
            const ni = 2 * zr * zi + ci;
            zr = nr; zi = ni;
            if (zr * zr + zi * zi > 6.0) break;
            const px = ox + dir * (zr * 0.55 + 0.37) * scale;
            const py = midY + zi * 0.55 * scale;
            ctx.lineTo(px, py);
          }
          ctx.stroke();
        });

        // Glowing cusp point
        ctx.fillStyle = strokeGold;
        ctx.globalAlpha = isDark ? 0.65 : 0.55;
        ctx.beginPath();
        ctx.arc(cuspX, midY, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (motifId === 'harmonic') {
      // Damped harmonic / Leibniz convergence waves + Basel 1/n concentric arcs along both flanks
      for (const side of [-1, 1]) {
        const edgeX = side < 0 ? innerX : (innerX + innerW);
        const dir = side < 0 ? 1 : -1;

        // Concentric Basel 1/n arcs radiating from margin
        for (let k = 1; k <= 14; k++) {
          const r = (innerH * 0.52) / Math.pow(k, 0.55);
          ctx.strokeStyle = k <= 2 ? strokeGold : strokeMain;
          ctx.globalAlpha = isDark ? (0.20 / Math.pow(k, 0.35)) : (0.18 / Math.pow(k, 0.35));
          ctx.lineWidth = k === 1 ? 1.8 : 1.1;
          ctx.beginPath();
          ctx.arc(edgeX, midY, r, side < 0 ? -Math.PI * 0.48 : Math.PI * 0.52, side < 0 ? Math.PI * 0.48 : Math.PI * 1.48);
          ctx.stroke();
        }

        // Vertical damped alternating harmonic wave (Leibniz partial sums running down the flank)
        const waveX = edgeX + dir * 135;
        const topY = innerY + 120;
        const botY = innerY + innerH - 160;
        ctx.strokeStyle = strokeSoft;
        ctx.globalAlpha = 0.16;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.moveTo(waveX, topY);
        ctx.lineTo(waveX, botY);
        ctx.stroke();
        ctx.setLineDash([]);

        let sum = 0;
        ctx.strokeStyle = strokeGold;
        ctx.globalAlpha = isDark ? 0.38 : 0.34;
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        const N = 34;
        for (let k = 0; k < N; k++) {
          sum += (k % 2 === 0 ? 1 : -1) / (2 * k + 1);
          const py = topY + (k / (N - 1)) * (botY - topY);
          const px = waveX + dir * (sum - Math.PI / 4) * 320;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();

        // Delicate nodes at each alternating term
        sum = 0;
        for (let k = 0; k < N; k++) {
          sum += (k % 2 === 0 ? 1 : -1) / (2 * k + 1);
          const py = topY + (k / (N - 1)) * (botY - topY);
          const px = waveX + dir * (sum - Math.PI / 4) * 320;
          ctx.fillStyle = k % 2 === 0 ? strokeMain : strokeGold;
          ctx.globalAlpha = isDark ? 0.55 : 0.45;
          ctx.beginPath();
          ctx.arc(px, py, k < 6 ? 3.2 : 2.0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (motifId === 'buffon') {
      // Buffon's Needles: parallel ruled lines + real-pi-seeded needles on left & right margins
      const lineSpacing = 68;
      const needleLen = lineSpacing * 0.88;
      for (const side of [-1, 1]) {
        const bandX0 = side < 0 ? innerX + 26 : (innerX + innerW - 320);
        const bandW = 294;
        const yStart = innerY + 110;
        const yEnd = innerY + innerH - 150;

        // Parallel ruled lines
        ctx.strokeStyle = strokeSoft;
        ctx.globalAlpha = isDark ? 0.12 : 0.14;
        ctx.lineWidth = 1;
        for (let lx = bandX0; lx <= bandX0 + bandW; lx += lineSpacing) {
          ctx.beginPath();
          ctx.moveTo(lx, yStart);
          ctx.lineTo(lx, yEnd);
          ctx.stroke();
        }

        // Deterministic pi-seeded needles: crossing needles glow gold, non-crossing stay subtle
        const count = 48;
        for (let i = 0; i < count; i++) {
          const seed = (side < 0 ? 0 : 500) + i * 13;
          const u1 = piBytes ? piBytes[seed % piBytes.length] / 255 : ((i * 29) % 100) / 100;
          const u2 = piBytes ? piBytes[(seed + 5) % piBytes.length] / 255 : ((i * 53) % 100) / 100;
          const u3 = piBytes ? piBytes[(seed + 9) % piBytes.length] / 255 : ((i * 71) % 100) / 100;
          const cx = bandX0 + u1 * bandW;
          const cy = yStart + u2 * (yEnd - yStart);
          const ang = u3 * Math.PI;
          const dx = Math.cos(ang) * (needleLen / 2);
          const dy = Math.sin(ang) * (needleLen / 2);
          const x1 = cx - dx, x2 = cx + dx;
          const y1 = cy - dy, y2 = cy + dy;

          const col1 = Math.floor((Math.min(x1, x2) - bandX0) / lineSpacing);
          const col2 = Math.floor((Math.max(x1, x2) - bandX0) / lineSpacing);
          const crosses = col1 !== col2;

          ctx.strokeStyle = crosses ? strokeGold : strokeMain;
          ctx.globalAlpha = crosses ? (isDark ? 0.42 : 0.45) : (isDark ? 0.16 : 0.16);
          ctx.lineWidth = crosses ? 1.8 : 1.1;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  function renderPoster(canvas, opts) {
    const {
      ratio = '4:3',
      themeName = 'observatory',
      motif = 'archimedes',
      title = '',
      dedication = '',
      showDiff = true,
      bbpVerified = false,
      w, h,
      bits, mask,
      hit,
      piBytes,
      symName,
    } = opts;

    const T = THEMES[themeName] || THEMES.observatory;
    const W = 2400;
    const H = ratio === '3:2' ? 1600 : 1800;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // Background & soft radial tone
    ctx.fillStyle = T.bg;
    ctx.fillRect(0, 0, W, H);

    const grad = ctx.createRadialGradient(W * 0.5, H * 0.44, 60, W * 0.5, H * 0.44, W * 0.52);
    grad.addColorStop(0, T.bgGlow);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Outer museum mat & double hairline frame
    const pad = ratio === '3:2' ? 76 : 86;
    drawSideMotifArt(ctx, T, themeName === 'observatory', motif, pad + 16, pad + 16, W - (pad + 16) * 2, H - (pad + 16) * 2, piBytes);

    ctx.strokeStyle = T.frameOuter;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(pad, pad, W - pad * 2, H - pad * 2);

    ctx.strokeStyle = T.frameInner;
    ctx.lineWidth = 1;
    ctx.strokeRect(pad + 14, pad + 14, W - (pad + 14) * 2, H - (pad + 14) * 2);

    // Corner registration ticks
    const tick = 26;
    ctx.strokeStyle = T.cornerTick;
    ctx.lineWidth = 3;
    const corners = [
      [pad, pad, 1, 1],
      [W - pad, pad, -1, 1],
      [pad, H - pad, 1, -1],
      [W - pad, H - pad, -1, -1],
    ];
    for (const [cx, cy, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx, cy + dy * tick);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + dx * tick, cy);
      ctx.stroke();
    }

    // Header Title & Dedication
    const headerY = pad + (ratio === '3:2' ? 78 : 92);
    const displayTitle = (title && title.trim())
      ? title.trim().toUpperCase()
      : `${w}×${h} PATTERN IN π`;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = T.title;
    ctx.font = '800 54px -apple-system, BlinkMacSystemFont, "Inter", "Helvetica Neue", sans-serif';
    ctx.fillText(displayTitle, W / 2, headerY);

    ctx.fillStyle = T.sub;
    ctx.font = '500 22px ui-monospace, "SF Mono", Menlo, monospace';
    ctx.fillText('FOUND IN THE BINARY DIGITS OF π = 3.1415926535…', W / 2, headerY + 46);

    // Hero Field: Wider 2D wrapped neighborhood of REAL pi bits around the crop
    const fieldTop = headerY + (ratio === '3:2' ? 88 : 108);
    const colophonH = 62;
    const fieldBot = H - pad - colophonH - 28;
    const fieldH = fieldBot - fieldTop;
    const fieldW = W - (pad + 96) * 2;

    const padCols = w <= 8 ? 10 : 6;
    const padRows = h <= 8 ? 4 : 3;
    const gridCols = w + padCols * 2;
    const gridRows = h + padRows * 2;

    const cell = Math.floor(Math.min(fieldW / gridCols, fieldH / gridRows));
    const totalGridW = gridCols * cell;
    const totalGridH = gridRows * cell;
    const originX = Math.floor((W - totalGridW) / 2);
    const originY = Math.floor(fieldTop + (fieldH - totalGridH) / 2);

    // Draw surrounding raw pi bits + illuminated crop
    for (let gy = 0; gy < gridRows; gy++) {
      const ay = gy - padRows;
      for (let gx = 0; gx < gridCols; gx++) {
        const ax = gx - padCols;
        const inCrop = ax >= 0 && ax < w && ay >= 0 && ay < h;
        const [rx, ry] = invTransformCoord(hit.symId, w, h, ax, ay);
        const bitAddr = hit.bitOffset + ry * hit.stride + rx;
        const rawB = readBitSafe(piBytes, bitAddr);
        if (rawB < 0) continue;
        const val = hit.inverted ? (rawB ^ 1) : rawB;

        const px = originX + gx * cell;
        const py = originY + gy * cell;

        if (!inCrop) {
          // Soft vignette fade by distance from crop
          const distX = ax < 0 ? -ax : (ax >= w ? ax - w + 1 : 0);
          const distY = ay < 0 ? -ay : (ay >= h ? ay - h + 1 : 0);
          const dist = Math.hypot(distX / padCols, distY / padRows);
          const alpha = Math.max(0.14, 1 - dist * 0.72);

          ctx.save();
          ctx.globalAlpha = alpha;
          const inset = Math.max(4, Math.floor(cell * 0.18));
          const sz = cell - inset * 2;
          if (val) {
            ctx.fillStyle = T.neighLit;
            drawRoundRect(ctx, px + inset, py + inset, sz, sz, Math.max(2, sz * 0.18));
            ctx.fill();
          } else {
            ctx.fillStyle = T.neighDark;
            ctx.beginPath();
            ctx.arc(px + cell / 2, py + cell / 2, Math.max(2, cell * 0.08), 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        } else {
          // Inside discovered tile!
          const idx = ay * w + ax;
          const constrained = mask[idx] === 1;
          const isErr = constrained && val !== bits[idx];
          const inset = Math.max(3, Math.floor(cell * 0.08));
          const sz = cell - inset * 2;
          const rad = Math.max(3, sz * 0.14);

          if (!constrained) {
            ctx.fillStyle = val ? T.neighLit : T.neighDark;
            drawRoundRect(ctx, px + inset, py + inset, sz, sz, rad);
            ctx.fill();
          } else if (val) {
            ctx.save();
            ctx.shadowColor = T.litGlow;
            ctx.shadowBlur = themeName === 'observatory' ? cell * 0.28 : 4;
            ctx.fillStyle = T.lit;
            drawRoundRect(ctx, px + inset, py + inset, sz, sz, rad);
            ctx.fill();
            ctx.restore();
          } else {
            ctx.fillStyle = T.dark;
            drawRoundRect(ctx, px + inset, py + inset, sz, sz, rad);
            ctx.fill();
            ctx.strokeStyle = T.darkStroke;
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }

          if (showDiff && isErr) {
            ctx.strokeStyle = T.err;
            ctx.lineWidth = Math.max(2.5, cell * 0.055);
            drawRoundRect(ctx, px + inset + 2, py + inset + 2, sz - 4, sz - 4, rad);
            ctx.stroke();
            // Subtle corner dot on mismatched bit
            ctx.fillStyle = T.err;
            ctx.beginPath();
            ctx.arc(px + cell - inset - 8, py + inset + 8, Math.max(3, cell * 0.06), 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }

    // Crisp Crop Reticle & Coordinate Ticks around discovered tile
    const cropX = originX + padCols * cell;
    const cropY = originY + padRows * cell;
    const cropW = w * cell;
    const cropH = h * cell;

    ctx.strokeStyle = T.reticle;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(cropX - 5, cropY - 5, cropW + 10, cropH + 10);

    // Reticle corner extensions
    const ext = 18;
    ctx.lineWidth = 3.5;
    const rCorners = [
      [cropX - 5, cropY - 5, -1, -1],
      [cropX + cropW + 5, cropY - 5, 1, -1],
      [cropX - 5, cropY + cropH + 5, -1, 1],
      [cropX + cropW + 5, cropY + cropH + 5, 1, 1],
    ];
    for (const [cx, cy, dx, dy] of rCorners) {
      ctx.beginPath();
      ctx.moveTo(cx + dx * ext, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + dy * ext);
      ctx.stroke();
    }

    // Tiny coordinate callout above crop reticle
    const xformTag = formatTransformTag(hit);
    ctx.fillStyle = T.reticle;
    ctx.font = '600 18px ui-monospace, "SF Mono", Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`CROP @ BIT ${hit.bitOffset.toLocaleString()} · STRIDE S = ${hit.stride.toLocaleString()}${xformTag ? ' · ' + xformTag : ''}`, cropX - 4, cropY - 18);

    // Minimal archival footer (optional dedication above clean coordinate line)
    const matched = hit.maskBits - hit.errors;
    const pct = hit.maskBits > 0 ? ((matched / hit.maskBits) * 100).toFixed(1) : '0.0';
    const footNote = `BIT #${hit.bitOffset.toLocaleString()}   ·   WRAP ${hit.stride.toLocaleString()} px   ·   ${matched}/${hit.maskBits} (${pct}%)${xformTag ? '   ·   ' + xformTag : ''}${bbpVerified ? '   ·   ✓ Verified' : ''}`;
    ctx.textAlign = 'center';
    if (dedication && dedication.trim()) {
      ctx.fillStyle = T.title;
      ctx.font = 'italic 500 24px Georgia, "Times New Roman", serif';
      ctx.fillText(dedication.trim(), W / 2, H - pad - 58, W - pad * 2 - 120);
    }
    ctx.fillStyle = T.sub;
    ctx.font = '500 17px ui-monospace, "SF Mono", Menlo, monospace';
    ctx.fillText(footNote, W / 2, H - pad - 26, W - pad * 2 - 80);
  }

  function renderWordPoster(canvas, opts) {
    const {
      ratio = '4:3',
      themeName = 'observatory',
      motif = 'archimedes',
      word = '',
      title = '',
      dedication = '',
      glyphHits = [], // [{ char, bits, hit, symName }]
      piBytes,
    } = opts;

    const T = THEMES[themeName] || THEMES.observatory;
    const isDark = themeName === 'observatory';
    const heartColor = isDark ? '#fb7185' : '#c83e2b';
    const W = 2400;
    const H = ratio === '3:2' ? 1600 : 1800;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // 1. Rich layered background
    ctx.fillStyle = T.bg;
    ctx.fillRect(0, 0, W, H);
    const grad = ctx.createRadialGradient(W * 0.5, H * 0.38, 60, W * 0.5, H * 0.38, W * 0.58);
    grad.addColorStop(0, T.bgGlow);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    const pad = ratio === '3:2' ? 70 : 80;
    const innerX = pad + 18;
    const innerY = pad + 18;
    const innerW = W - innerX * 2;
    const innerH = H - innerY * 2;

    if (!glyphHits.length || !piBytes) return;
    const totalBits = piBytes.length * 8;
    const n = glyphHits.length;

    // 2. Full-bleed subtle real-pi binary tapestry inside the frame (zero dead empty void!)
    ctx.save();
    ctx.beginPath();
    ctx.rect(innerX, innerY, innerW, innerH);
    ctx.clip();
    const bgCols = 112;
    const bgRows = Math.round(bgCols * (innerH / innerW));
    const bgStepX = innerW / bgCols;
    const bgStepY = innerH / bgRows;
    ctx.font = '500 10px ui-monospace, "SF Mono", Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const sampleStride = Math.max(1, Math.floor((piBytes.length * 8) / (bgCols * bgRows)));
    for (let r = 0; r < bgRows; r++) {
      for (let c = 0; c < bgCols; c++) {
        const bitIdx = (r * bgCols + c) * sampleStride;
        const b = readBitSafe(piBytes, bitIdx);
        if (b < 0) continue;
        const cx = innerX + (c + 0.5) * bgStepX;
        const cy = innerY + (r + 0.5) * bgStepY;
        // Soft radial visibility so edges stay calm and center glows softly
        const dNorm = Math.hypot((cx - W * 0.5) / (W * 0.55), (cy - H * 0.45) / (H * 0.55));
        const a = Math.max(0.025, (b ? 0.085 : 0.035) * (1 - dNorm * 0.55));
        ctx.fillStyle = isDark ? `rgba(120, 185, 255, ${a})` : `rgba(22, 36, 66, ${a * 1.15})`;
        if (b) {
          ctx.fillRect(cx - 2, cy - 2, 4, 4);
        } else {
          ctx.fillRect(cx - 0.8, cy - 0.8, 1.6, 1.6);
        }
      }
    }
    ctx.restore();

    // 2b. Artsy geometric side-margin artwork (pure visual math, zero formula text!)
    drawSideMotifArt(ctx, T, isDark, motif, innerX, innerY, innerW, innerH, piBytes);

    // 3. Outer museum mat & double hairline frame + corner ticks
    ctx.strokeStyle = T.frameOuter;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(pad, pad, W - pad * 2, H - pad * 2);
    ctx.strokeStyle = T.frameInner;
    ctx.lineWidth = 1;
    ctx.strokeRect(pad + 14, pad + 14, W - (pad + 14) * 2, H - (pad + 14) * 2);

    const tick = 26;
    ctx.strokeStyle = T.cornerTick;
    ctx.lineWidth = 3;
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

    // 4. Header
    const headerY = pad + (ratio === '3:2' ? 72 : 86);
    const displayTitle = (title && title.trim()) ? title.trim() : word;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = T.title;
    ctx.font = '800 58px -apple-system, BlinkMacSystemFont, "Inter", "Helvetica Neue", sans-serif';
    ctx.fillText(displayTitle, W / 2, headerY);

    ctx.fillStyle = T.sub;
    ctx.font = '500 21px ui-monospace, "SF Mono", Menlo, monospace';
    ctx.fillText('FOUND IN THE BINARY DIGITS OF π = 3.1415926535…', W / 2, headerY + 46);

    // 5. Cohesive centered word layout — supports spaces & automatic 2-row wrapping for phrases like "HELLO WORLD"!
    const colophonH = 58;
    const glyphZoneTop = headerY + (ratio === '3:2' ? 86 : 102);
    const glyphZoneH = ratio === '3:2' ? 540 : 630;
    const maxWordW = W - (pad + 110) * 2;

    // Split into 1 or 2 balanced visual rows (preferring a space boundary near the middle)
    let visualRows = [glyphHits];
    if (n > 8) {
      let splitIdx = -1;
      let bestDist = 999;
      for (let i = 1; i < n; i++) {
        if (glyphHits[i].spaceBefore) {
          const d = Math.abs(i - n / 2);
          if (d < bestDist) { bestDist = d; splitIdx = i; }
        }
      }
      if (splitIdx === -1) splitIdx = Math.ceil(n / 2);
      visualRows = [glyphHits.slice(0, splitIdx), glyphHits.slice(splitIdx)];
    }

    const numRows = visualRows.length;
    const maxRowLen = Math.max(...visualRows.map((r) => r.length));
    const gapUnits = maxRowLen <= 3 ? 2.5 : (maxRowLen <= 6 ? 1.7 : 1.2);
    const spaceExtraUnits = 2.4;

    function rowWidthUnits(rowArr) {
      let u = 0;
      rowArr.forEach((item, i) => {
        if (i > 0) u += gapUnits + (item.spaceBefore ? spaceExtraUnits : 0);
        u += 5;
      });
      return u;
    }

    const gw = glyphHits[0].w || 5;
    const gh = glyphHits[0].h || 7;
    const maxUnits = Math.max(...visualRows.map(rowWidthUnits));
    const rowSlotH = numRows === 1 ? glyphZoneH : (glyphZoneH - 28) / 2;
    const labelReserve = numRows === 1 ? 86 : 58;
    const cell = Math.floor(Math.min(numRows === 1 ? 62 : 38, maxWordW / maxUnits, (rowSlotH - labelReserve) / gh));
    const glyphW = gw * cell;
    const glyphH = gh * cell;
    const glyphGap = Math.round(gapUnits * cell);
    const spaceExtraPx = Math.round(spaceExtraUnits * cell);

    const letterPalette = isDark
      ? ['#5ec2ff', '#7dd3fc', '#38bdf8', '#60a5fa', '#818cf8', '#34d399', '#f6c453', '#a78bfa']
      : ['#1d4485', '#255299', '#1c6d7a', '#2c4a7c', '#4b3b82', '#187a52', '#9c6318', '#5e3c8c'];

    // 6. Compute glyph positions across 1 or 2 rows
    const timelineY = H - pad - colophonH - 84;
    const trackX0 = pad + 88;
    const trackX1 = W - pad - 88;
    const trackW = trackX1 - trackX0;
    const maxObservedBit = Math.max(totalBits, glyphHits[n - 1].hit.bitOffset + 6 * glyphHits[n - 1].hit.stride + 5);

    const glyphMeta = [];
    let globalIdx = 0;
    const totalRowsBlockH = numRows * (glyphH + labelReserve) + (numRows - 1) * 26;
    const blockStartY = Math.floor(glyphZoneTop + (glyphZoneH - totalRowsBlockH) / 2);

    visualRows.forEach((rowArr, rIdx) => {
      const rw = rowArr.reduce((acc, item, i) => acc + glyphW + (i > 0 ? glyphGap + (item.spaceBefore ? spaceExtraPx : 0) : 0), 0);
      let curX = Math.floor((W - rw) / 2);
      const gy0 = blockStartY + rIdx * (glyphH + labelReserve + 26);

      rowArr.forEach((item, i) => {
        if (i > 0) curX += glyphGap + (item.spaceBefore ? spaceExtraPx : 0);
        const gx0 = curX;
        const cx = gx0 + glyphW / 2;
        const isHeart = item.char === '♥';
        const accent = isHeart ? heartColor : letterPalette[globalIdx % letterPalette.length];
        const tx = trackX0 + Math.min(1, Math.max(0, item.hit.bitOffset / maxObservedBit)) * trackW;
        glyphMeta.push({ ...item, idx: globalIdx, rowIdx: rIdx, gx0, gy0, cx, isHeart, accent, tx });
        curX += glyphW;
        globalIdx++;
      });
    });

    // Draw rich overlapping multi-ribbon bit-stream mesh fanning across the middle zone
    const meshStartY = blockStartY + totalRowsBlockH;
    const meshMidY = (meshStartY + timelineY) * 0.5;
    const strandsPerGlyph = n > 8 ? 11 : 21;
    glyphMeta.forEach((g) => {
      const { gx0, gy0, cx, tx, accent, hit } = g;
      const waveSpan = Math.min(trackW * 0.38, 360 + (hit.stride % 340));
      const waveDir = (g.idx % 2 === 0) ? 1 : -1;
      for (let s = 0; s < strandsPerGlyph; s++) {
        const frac = s / Math.max(1, strandsPerGlyph - 1);
        const r = Math.min(6, Math.floor(frac * 7));
        const sx = gx0 + frac * glyphW;
        const sy = gy0 + glyphH + 10;
        const spread = (frac - 0.5) * waveSpan;
        const ctrl1X = cx + spread * 0.85 + waveDir * 85;
        const ctrl1Y = sy + (timelineY - sy) * 0.36;
        const ctrl2X = (cx * 0.35 + tx * 0.65) - spread * 0.55 - waveDir * 55;
        const ctrl2Y = sy + (timelineY - sy) * 0.74;
        const endX = tx + (frac - 0.5) * 24;

        ctx.save();
        ctx.strokeStyle = accent;
        const isMajor = (s % 3 === 0);
        ctx.globalAlpha = isMajor ? (isDark ? 0.30 : 0.25) : (isDark ? 0.11 : 0.09);
        ctx.lineWidth = isMajor ? 1.6 : 0.9;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.bezierCurveTo(ctrl1X, ctrl1Y, ctrl2X, ctrl2Y, endX, timelineY);
        ctx.stroke();

        if (isMajor) {
          const sampleBit = readBitSafe(piBytes, hit.bitOffset + r * hit.stride + (s % 5));
          const t = 0.30 + (s % 5) * 0.11;
          const omt = 1 - t;
          const bx = omt*omt*omt*sx + 3*omt*omt*t*ctrl1X + 3*omt*t*t*ctrl2X + t*t*t*endX;
          const by = omt*omt*omt*sy + 3*omt*omt*t*ctrl1Y + 3*omt*t*t*ctrl2Y + t*t*t*timelineY;
          ctx.globalAlpha = sampleBit ? 0.72 : 0.28;
          ctx.fillStyle = accent;
          ctx.beginPath();
          ctx.arc(bx, by, sampleBit ? 3.0 : 1.7, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      ctx.save();
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.80;
      ctx.lineWidth = n > 8 ? 2.0 : 2.5;
      ctx.beginPath();
      ctx.moveTo(cx, gy0 + glyphH + (numRows === 1 ? 64 : 44));
      ctx.bezierCurveTo(cx, meshMidY, tx, meshMidY, tx, timelineY);
      ctx.stroke();
      ctx.restore();
    });

    // 7. Render each centered glyph with a real-pi halo
    const haloPad = numRows > 1 ? 1 : (n <= 3 ? 3 : 2);
    glyphMeta.forEach((g) => {
      const { gx0, gy0, cx, isHeart, accent, hit } = g;

      for (let ay = -haloPad; ay < gh + haloPad; ay++) {
        for (let ax = -haloPad; ax < gw + haloPad; ax++) {
          const inCrop = ax >= 0 && ax < gw && ay >= 0 && ay < gh;
          const [rx, ry] = invTransformCoord(hit.symId, gw, gh, ax, ay);
          const rawB = readBitSafe(piBytes, hit.bitOffset + ry * hit.stride + rx);
          if (rawB < 0) continue;
          const val = hit.inverted ? (rawB ^ 1) : rawB;
          const px = gx0 + ax * cell;
          const py = gy0 + ay * cell;

          if (!inCrop) {
            const dx = ax < 0 ? -ax : (ax >= gw ? ax - (gw - 1) : 0);
            const dy = ay < 0 ? -ay : (ay >= gh ? ay - (gh - 1) : 0);
            const dist = Math.hypot(dx / haloPad, dy / haloPad);
            if (dist > 1.25) continue;
            const alpha = Math.max(0.06, (1 - dist * 0.78) * 0.34);
            ctx.save();
            ctx.globalAlpha = alpha;
            const ins = Math.max(3, Math.floor(cell * 0.2));
            if (val) {
              ctx.fillStyle = accent;
              drawRoundRect(ctx, px + ins, py + ins, cell - ins * 2, cell - ins * 2, 3);
              ctx.fill();
            } else {
              ctx.fillStyle = T.neighDark;
              ctx.beginPath();
              ctx.arc(px + cell / 2, py + cell / 2, Math.max(2, cell * 0.08), 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          } else {
            const ins = Math.max(2, Math.floor(cell * 0.08));
            const sz = cell - ins * 2;
            const rad = Math.max(3, sz * 0.16);
            if (val) {
              ctx.save();
              ctx.shadowColor = isDark ? accent : 'transparent';
              ctx.shadowBlur = isDark ? cell * 0.32 : 0;
              ctx.fillStyle = isHeart ? heartColor : T.lit;
              drawRoundRect(ctx, px + ins, py + ins, sz, sz, rad);
              ctx.fill();
              ctx.restore();
            } else {
              ctx.fillStyle = T.dark;
              drawRoundRect(ctx, px + ins, py + ins, sz, sz, rad);
              ctx.fill();
              ctx.strokeStyle = T.darkStroke;
              ctx.lineWidth = 1.2;
              ctx.stroke();
            }
          }
        }
      }

      // Crisp crop frame + corner brackets
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.2;
      ctx.strokeRect(gx0 - 5, gy0 - 5, glyphW + 10, glyphH + 10);

      // Clean readable coordinate badge below each glyph (plus subtle transform tag only if rotated/flipped/inverted)
      const xformTag = formatTransformTag(hit);
      ctx.textAlign = 'center';
      ctx.fillStyle = T.title;
      ctx.font = numRows === 1 ? '700 20px ui-monospace, "SF Mono", Menlo, monospace' : '700 15px ui-monospace, "SF Mono", Menlo, monospace';
      ctx.fillText(`#${hit.bitOffset.toLocaleString()}`, cx, gy0 + glyphH + (numRows === 1 ? 28 : 22));
      ctx.fillStyle = T.sub;
      ctx.font = numRows === 1 ? '600 15px ui-monospace, "SF Mono", Menlo, monospace' : '600 12px ui-monospace, "SF Mono", Menlo, monospace';
      ctx.fillText(`wrap ${hit.stride.toLocaleString()}${xformTag ? ' · ' + xformTag : ''}`, cx, gy0 + glyphH + (numRows === 1 ? 50 : 39));
    });

    // 8. Full-width real-pi bit-density timeline + ordered gap bridge arcs
    const numBins = 320;
    const binW = trackW / numBins;
    for (let i = 0; i < numBins; i++) {
      const byteIdx = Math.floor((i / numBins) * (piBytes.length - 4));
      const b = piBytes[byteIdx];
      let pc = 0;
      for (let k = 0; k < 8; k++) if ((b >> k) & 1) pc++;
      const barH = 12 + pc * 4.5;
      ctx.fillStyle = isDark ? 'rgba(94, 194, 255, 0.20)' : 'rgba(22, 36, 66, 0.16)';
      ctx.fillRect(trackX0 + i * binW, timelineY - barH / 2, Math.max(1.5, binW - 1.5), barH);
    }

    ctx.strokeStyle = T.frameOuter;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(trackX0, timelineY);
    ctx.lineTo(trackX1, timelineY);
    ctx.stroke();

    // Bridge arcs showing exact bit gaps between ordered glyphs (auto-staggered so labels never collide!)
    let lastLabelRight = [-Infinity, -Infinity];
    for (let i = 0; i < n - 1; i++) {
      const x0 = glyphMeta[i].tx;
      const x1 = glyphMeta[i + 1].tx;
      const gapBits = glyphMeta[i + 1].hit.bitOffset - glyphMeta[i].hit.bitOffset;
      if (x1 - x0 > 32) {
        const midX = (x0 + x1) / 2;
        const gapLabel = gapBits >= 1e6 ? `+${(gapBits / 1e6).toFixed(2)}M` : `+${(gapBits / 1e3).toFixed(0)}K`;
        ctx.font = '700 14px ui-monospace, "SF Mono", Menlo, monospace';
        const lblW = ctx.measureText(gapLabel).width;

        // Pick lowest non-colliding vertical tier (tier 0 = close to timeline, tier 1 = higher)
        let tier = -1;
        if (midX - lblW / 2 > lastLabelRight[0] + 10) tier = 0;
        else if (midX - lblW / 2 > lastLabelRight[1] + 10) tier = 1;

        const arcH = tier === 1 ? 66 : Math.min(46, Math.max(22, (x1 - x0) * 0.12));
        ctx.save();
        ctx.strokeStyle = T.cornerTick;
        ctx.globalAlpha = 0.52;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(x0, timelineY);
        ctx.quadraticCurveTo(midX, timelineY - arcH, x1, timelineY);
        ctx.stroke();
        ctx.restore();

        if (tier >= 0) {
          lastLabelRight[tier] = midX + lblW / 2;
          ctx.textAlign = 'center';
          ctx.fillStyle = T.cornerTick;
          ctx.fillText(gapLabel, midX, timelineY - arcH * 0.58 - 8);
        }
      }
    }

    // Concentric radar pins at each glyph's exact bit position
    glyphMeta.forEach((g) => {
      ctx.save();
      ctx.strokeStyle = g.accent;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(g.tx, timelineY, 13, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = g.accent;
      ctx.beginPath();
      ctx.arc(g.tx, timelineY, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = T.bg;
      ctx.lineWidth = 2;
      ctx.stroke();
    });

    // Timeline endpoints
    ctx.textAlign = 'left';
    ctx.fillStyle = T.muted;
    ctx.font = '600 15px ui-monospace, "SF Mono", Menlo, monospace';
    ctx.fillText('BIT 0 (π = 11.001001…)', trackX0, timelineY + 32);
    ctx.textAlign = 'right';
    ctx.fillText(`BIT ${totalBits.toLocaleString()} (${(piBytes.length / (1024 * 1024)).toFixed(0)} MiB)`, trackX1, timelineY + 32);

    // 9. Whisper-quiet minimal footer (optional dedication above clean coordinate line)
    const coordLine = glyphHits.map((g) => `${g.char}@#${g.hit.bitOffset.toLocaleString()}`).join('   →   ');
    ctx.textAlign = 'center';
    if (dedication && dedication.trim()) {
      ctx.fillStyle = T.title;
      ctx.font = 'italic 500 24px Georgia, "Times New Roman", serif';
      ctx.fillText(dedication.trim(), W / 2, H - pad - 54, W - pad * 2 - 120);
    }
    ctx.fillStyle = T.sub;
    ctx.font = '500 15px ui-monospace, "SF Mono", Menlo, monospace';
    ctx.fillText(coordLine, W / 2, H - pad - 24, W - pad * 2 - 90);
  }

  return { PI_MOTIFS, renderPoster, renderWordPoster };
})();
