import { buildWordLayout, normalizeWord } from './font_data.js?v=13';

const $ = (id) => document.getElementById(id);

/* ======================== VECTOR / BASIS MATH ======================== */

function norm3(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
function dot3(a, b) { return a[0]*b[0] + a[1]*b[1] + a[2]*b[2]; }
function cross3(a, b) {
  return [a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]];
}
function add3(a, b) { return [a[0]+b[0], a[1]+b[1], a[2]+b[2]]; }
function sub3(a, b) { return [a[0]-b[0], a[1]-b[1], a[2]-b[2]]; }
function scale3(a, s) { return [a[0]*s, a[1]*s, a[2]*s]; }

function radecToDir(raH, decDeg) {
  const ra = raH * Math.PI / 12;
  const dec = decDeg * Math.PI / 180;
  return [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
}

function dirToRadec(d) {
  const dec = Math.asin(Math.max(-1, Math.min(1, d[2]))) * 180 / Math.PI;
  let ra = Math.atan2(d[1], d[0]) * 12 / Math.PI;
  if (ra < 0) ra += 24;
  return [ra, dec];
}

function basisFromDirRoll(fwd, roll) {
  const f = norm3(fwd);
  const ref = Math.abs(f[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0];
  const r0 = norm3(cross3(f, ref));
  const u0 = norm3(cross3(r0, f));
  const s = Math.sin(roll), c = Math.cos(roll);
  return {
    f,
    r: add3(scale3(r0, c), scale3(u0, s)),
    u: sub3(scale3(u0, c), scale3(r0, s)),
  };
}

function project(b, dir) {
  const z = dot3(dir, b.f);
  if (z <= 0.12) return null;
  const iz = 1 / z;
  return [dot3(dir, b.r) * iz, dot3(dir, b.u) * iz];
}

function unproject(b, u, v) {
  return norm3(add3(add3(b.f, scale3(b.r, u)), scale3(b.u, v)));
}

function bvToRgb(bv) {
  const c = Math.max(-0.4, Math.min(2.0, bv ?? 0.65));
  const r = c < 0 ? 0.62 + 0.38 * ((c + 0.4) / 0.4) : c < 0.4 ? 0.85 + 0.15 * (c / 0.4) : 1.0;
  const g = c < 0 ? 0.72 + 0.28 * ((c + 0.4) / 0.4) : c < 0.4 ? 0.92 + 0.08 * (c / 0.4) : c < 1.5 ? 1.0 - 0.36 * ((c - 0.4) / 1.1) : 0.64 - 0.24 * ((c - 1.5) / 0.5);
  const b = c < 0 ? 1.0 : c < 0.4 ? 1.0 - 0.05 * (c / 0.4) : c < 1.5 ? 0.95 - 0.72 * ((c - 0.4) / 1.1) : 0.23 - 0.15 * ((c - 1.5) / 0.5);
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

/* ======================== CONSTELLATION LINE SNAPPER ======================== */

// Cleanly snaps the word's vector strokes to the actual prominent stars in the view
// (including collinear intermediate stars along long strokes) for soft Stellarium-style rendering.
function computeConstellationPolylines(word, stars, centerDir, roll, hRad, maxMag) {
  const layout = buildWordLayout(word);
  if (!layout.letters.length || !stars.length) return [];

  const basis = basisFromDirRoll(centerDir, roll);
  const invH = 1 / hRad;
  const halfW = layout.width * 0.5;
  const local = [];
  for (let i = 0; i < stars.length; i++) {
    const st = stars[i];
    if (st[3] > maxMag + 0.35) continue;
    const uv = project(basis, [st[0], st[1], st[2]]);
    if (!uv) continue;
    const lx = uv[0] * invH, ly = uv[1] * invH;
    if (Math.abs(lx) <= halfW + 0.55 && Math.abs(ly) <= 1.1) {
      local.push({ lx, ly, mag: st[3], idx: i });
    }
  }
  local.sort((a, b) => a.mag - b.mag);
  const refMag = local.length > 2 ? local[1].mag : (local[0]?.mag ?? 2.5);
  const active = local.filter((s) => s.mag <= Math.min(refMag + 2.35, maxMag + 0.25));
  if (active.length < 3) return [];

  const usedGlobal = new Set();
  const polylines = [];

  for (const letter of layout.letters) {
    // Evaluate all visual allograph variants (e.g. open vs closed 4, arched vs step 2) + slight flex
    const cx = 0.5 * (letter.xmin + letter.xmax);
    const cy = 0.5 * (letter.ymin + letter.ymax);
    const variants = letter.variants && letter.variants.length
      ? letter.variants
      : [{ strokes: letter.strokes, keypoints: letter.keypoints }];

    let bestVariant = variants[0];
    let bestFlex = [0, 0, 1, 0];
    let bestScore = -1;

    for (const variant of variants) {
      const nKp = variant.keypoints.length;
      const evalFlex = (dx, dy, sc, ang) => {
        const ca = Math.cos(ang), sa = Math.sin(ang);
        let score = 0;
        let hits = 0;
        for (const [kx0, ky0] of variant.keypoints) {
          const rx = (kx0 - cx) * sc;
          const ry = (ky0 - cy) * sc;
          const kx = cx + dx + rx * ca - ry * sa;
          const ky = cy + dy + rx * sa + ry * ca;
          let bq = 0;
          for (const s of active) {
            if (usedGlobal.has(s.idx)) continue;
            const d2 = (s.lx - kx) ** 2 + (s.ly - ky) ** 2;
            if (d2 < 0.09) {
              const q = Math.exp(-d2 / (2 * 0.11 * 0.11)) * Math.max(0.25, 1 - Math.max(0, s.mag - refMag) / 3.0);
              if (q > bq) bq = q;
            }
          }
          if (bq > 0.18) hits++;
          score += bq;
        }
        // Normalize by keypoint count + completion so 4★/5★/6★ allographs compete fairly
        const meanQ = score / Math.max(1, nKp);
        const comp = (hits / Math.max(1, nKp)) ** 2;
        return meanQ * comp - 0.12 * (Math.abs(dx) + Math.abs(dy)) - 0.10 * Math.abs(sc - 1) - 0.08 * Math.abs(ang);
      };

      for (const dx of [-0.14, 0, 0.14]) {
        for (const dy of [-0.14, 0, 0.14]) {
          for (const sc of [0.86, 1.0, 1.15]) {
            for (const ang of [-0.16, 0, 0.16]) {
              const scv = evalFlex(dx, dy, sc, ang);
              if (scv > bestScore) { bestScore = scv; bestFlex = [dx, dy, sc, ang]; bestVariant = variant; }
            }
          }
        }
      }
    }

    const [fdx, fdy, fsc, fang] = bestFlex;
    const fca = Math.cos(fang), fsa = Math.sin(fang);
    const kpStar = new Array(bestVariant.keypoints.length).fill(null);
    const taken = new Set();
    for (let round = 0; round < bestVariant.keypoints.length; round++) {
      let bq = 0, bk = -1, bs = null;
      for (let k = 0; k < bestVariant.keypoints.length; k++) {
        if (kpStar[k]) continue;
        const [kx0, ky0] = bestVariant.keypoints[k];
        const rx = (kx0 - cx) * fsc;
        const ry = (ky0 - cy) * fsc;
        const kx = cx + fdx + rx * fca - ry * fsa;
        const ky = cy + fdy + rx * fsa + ry * fca;
        for (const s of active) {
          if (usedGlobal.has(s.idx) || taken.has(s.idx)) continue;
          const d2 = (s.lx - kx) ** 2 + (s.ly - ky) ** 2;
          if (d2 < 0.09) {
            const q = Math.exp(-d2 / (2 * 0.11 * 0.11)) * Math.max(0.25, 1 - Math.max(0, s.mag - refMag) / 3.0);
            if (q > bq) { bq = q; bk = k; bs = s; }
          }
        }
      }
      if (bk < 0) break;
      kpStar[bk] = bs;
      taken.add(bs.idx);
      usedGlobal.add(bs.idx);
    }

    for (const stroke of bestVariant.strokes) {
      const pts = [];
      const vStars = stroke.map(([vx, vy]) => {
        let bestKi = 0, bestD = 1e9;
        bestVariant.keypoints.forEach(([kx, ky], ki) => {
          const d = (kx - vx) ** 2 + (ky - vy) ** 2;
          if (d < bestD) { bestD = d; bestKi = ki; }
        });
        return kpStar[bestKi];
      });
      for (let i = 0; i + 1 < vStars.length; i++) {
        const sa = vStars[i], sb = vStars[i + 1];
        if (!sa || !sb || sa.idx === sb.idx) continue;
        if (!pts.length || pts[pts.length - 1] !== sa.idx) pts.push(sa.idx);
        const vx = sb.lx - sa.lx, vy = sb.ly - sa.ly;
        const len2 = vx * vx + vy * vy;
        if (len2 > 0.12) {
          const mids = [];
          for (const s of active) {
            if (s.idx === sa.idx || s.idx === sb.idx) continue;
            const t = ((s.lx - sa.lx) * vx + (s.ly - sa.ly) * vy) / len2;
            if (t > 0.18 && t < 0.82) {
              const perp = Math.hypot(s.lx - (sa.lx + t * vx), s.ly - (sa.ly + t * vy));
              if (perp <= 0.085) mids.push([t, s.idx]);
            }
          }
          mids.sort((a, b) => a[0] - b[0]);
          let lt = 0;
          for (const [t, idx] of mids) {
            if (t - lt >= 0.16 && pts[pts.length - 1] !== idx) { pts.push(idx); lt = t; }
          }
        }
        if (pts[pts.length - 1] !== sb.idx) pts.push(sb.idx);
      }
      if (pts.length >= 2) {
        pts.isHeart = (letter.ch === '♥');
        polylines.push(pts);
      }
    }
  }
  return polylines;
}

/* ======================== APP STATE ======================== */

const state = {
  hof: [],
  namesMap: {},
  catalogBuffer: null,
  catalogCount: 0,
  catalogMode: 'web',
  catalogLoading: false,
  workers: [],
  activeWorkers: 0,

  // Current rendered sky
  current: null,       // { title, starName, spectral, pos, distLy, word1, word2, viewTab, w1, w2, stars, sol, polylines, blurb, magRange }
  camDir: [0, 0, 1],
  camRoll: 0,
  camFovDeg: 40,
  linesEnabled: true,
  lineOpacity: 0.32,
  lastNonZeroLineOpacity: 0.32,
  skyMagLimit: 6.2,
  posterRatio: '4:3',
  projectedStars: [],  // for hover tooltip

  // Search state
  searching: false,
  searchJobId: 0,
  nextStart: 0,
  totalToScan: 0,
  scanned: 0,
  searchStartMs: 0,
  liveLeaderboard: [],
  pendingRequests: new Map(),
  reqSeq: 1,
};

const canvas = $('sky');
const ctx = canvas.getContext('2d');

/* ======================== RENDERER ======================== */

function renderSkyToContext(targetCtx, width, height, opts = {}) {
  const cur = state.current;
  const effectiveLineAlpha = state.linesEnabled ? state.lineOpacity : 0;
  const lineAlpha = opts.lineOpacity ?? effectiveLineAlpha;
  const magLimit = opts.skyMagLimit ?? state.skyMagLimit;
  const camDir = opts.camDir ?? state.camDir;
  const camRoll = opts.camRoll ?? state.camRoll;
  const fovDeg = opts.fovDeg ?? state.camFovDeg;
  const isPoster = !!opts.isPoster;

  // Deep night sky gradient
  const grad = targetCtx.createRadialGradient(width * 0.5, height * 0.48, 20, width * 0.5, height * 0.5, Math.max(width, height) * 0.72);
  grad.addColorStop(0, '#070c1b');
  grad.addColorStop(1, '#03050c');
  targetCtx.fillStyle = grad;
  targetCtx.fillRect(0, 0, width, height);

  if (!cur || !cur.stars) return [];

  const basis = basisFromDirRoll(camDir, camRoll);
  const halfTan = Math.tan((fovDeg * 0.5) * Math.PI / 180);
  const pxPerTan = (width * 0.5) / halfTan;
  const cx0 = width * 0.5;
  const cy0 = height * 0.5;
  const scaleFactor = isPoster ? (width / 1000) : 1;

  // Project all stars
  const proj = new Array(cur.stars.length);
  const hitList = [];
  for (let i = 0; i < cur.stars.length; i++) {
    const st = cur.stars[i];
    if (st[3] > magLimit) continue;
    const uv = project(basis, [st[0], st[1], st[2]]);
    if (!uv) continue;
    const x = cx0 + uv[0] * pxPerTan;
    const y = cy0 - uv[1] * pxPerTan;
    if (x < -40 || x > width + 40 || y < -40 || y > height + 40) continue;
    proj[i] = [x, y];
    hitList.push({ x, y, st, i });
  }

  // 1. Delicate Stellarium-style tapered constellation lines (behind stars)
  const drawPolySet = (polys, rgbStr) => {
    if (!polys || !polys.length) return;
    targetCtx.save();
    targetCtx.lineCap = 'round';
    targetCtx.lineWidth = 1.45 * scaleFactor;
    const gapPx = 7.5 * scaleFactor;

    for (const poly of polys) {
      const strokeRgb = poly.isHeart ? '255, 132, 168' : rgbStr;
      for (let j = 0; j + 1 < poly.length; j++) {
        const p0 = proj[poly[j]], p1 = proj[poly[j + 1]];
        if (!p0 || !p1) continue;
        const dx = p1[0] - p0[0], dy = p1[1] - p0[1];
        const len = Math.hypot(dx, dy);
        if (len <= gapPx * 2.2) continue;
        const ux = dx / len, uy = dy / len;
        const sx0 = p0[0] + ux * gapPx, sy0 = p0[1] + uy * gapPx;
        const sx1 = p1[0] - ux * gapPx, sy1 = p1[1] - uy * gapPx;

        const lg = targetCtx.createLinearGradient(sx0, sy0, sx1, sy1);
        lg.addColorStop(0, `rgba(${strokeRgb}, 0)`);
        lg.addColorStop(0.14, `rgba(${strokeRgb}, ${lineAlpha.toFixed(3)})`);
        lg.addColorStop(0.86, `rgba(${strokeRgb}, ${lineAlpha.toFixed(3)})`);
        lg.addColorStop(1, `rgba(${strokeRgb}, 0)`);
        targetCtx.strokeStyle = lg;
        targetCtx.beginPath();
        targetCtx.moveTo(sx0, sy0);
        targetCtx.lineTo(sx1, sy1);
        targetCtx.stroke();
      }
    }
    targetCtx.restore();
  };

  if (lineAlpha > 0.005) {
    drawPolySet(cur.polylines, '115, 200, 255');
    if (cur.polylines2 && cur.polylines2.length) {
      drawPolySet(cur.polylines2, '246, 196, 83');
    }
  }

  // 2. Render photorealistic glowing stars (additive glow)
  targetCtx.save();
  targetCtx.globalCompositeOperation = 'lighter';
  for (const item of hitList) {
    const { x, y, st } = item;
    const mag = Math.max(-1.5, Math.min(6.5, st[3]));
    const [cr, cg, cb] = bvToRgb(st[4]);
    const t = Math.max(0, Math.min(1.3, (6.3 - mag) / 6.3));
    const coreR = (0.75 + 2.6 * Math.pow(t, 1.85)) * scaleFactor;
    const haloR = coreR * 3.8;
    const peak = mag <= 4.6
      ? Math.min(1.0, Math.pow(10, -0.18 * (mag - 2.4)))
      : Math.max(0.05, 0.40 * Math.pow(10, -0.45 * (mag - 4.6)));

    // Soft spectral halo
    if (haloR > 2.0) {
      const hg = targetCtx.createRadialGradient(x, y, 0, x, y, haloR);
      hg.addColorStop(0, `rgba(${cr},${cg},${cb},${(peak * 0.72).toFixed(3)})`);
      hg.addColorStop(0.32, `rgba(${cr},${cg},${cb},${(peak * 0.24).toFixed(3)})`);
      hg.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
      targetCtx.fillStyle = hg;
      targetCtx.beginPath();
      targetCtx.arc(x, y, haloR, 0, Math.PI * 2);
      targetCtx.fill();
    }

    // White-hot crisp star core
    const cg2 = targetCtx.createRadialGradient(x, y, 0, x, y, coreR * 1.4);
    cg2.addColorStop(0, `rgba(255,255,255,${Math.min(1, peak * 1.15).toFixed(3)})`);
    cg2.addColorStop(0.55, `rgba(${cr},${cg},${cb},${(peak * 0.75).toFixed(3)})`);
    cg2.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
    targetCtx.fillStyle = cg2;
    targetCtx.beginPath();
    targetCtx.arc(x, y, coreR * 1.4, 0, Math.PI * 2);
    targetCtx.fill();
  }
  targetCtx.restore();

  // 3. Sol marker if visible in frame
  if (cur.sol && cur.distLy > 1) {
    const uv = project(basis, cur.sol.u);
    if (uv) {
      const sx = cx0 + uv[0] * pxPerTan;
      const sy = cy0 - uv[1] * pxPerTan;
      if (sx > 20 && sx < width - 20 && sy > 20 && sy < height - 20) {
        targetCtx.save();
        targetCtx.strokeStyle = 'rgba(246, 196, 83, 0.78)';
        targetCtx.fillStyle = 'rgba(246, 196, 83, 0.92)';
        targetCtx.lineWidth = 1.2 * scaleFactor;
        const r = 8 * scaleFactor;
        targetCtx.beginPath();
        targetCtx.arc(sx, sy, r, 0, Math.PI * 2);
        targetCtx.stroke();
        targetCtx.font = `600 ${Math.round(11 * scaleFactor)}px -apple-system, sans-serif`;
        targetCtx.fillText(`SOL (Earth · ${Math.round(cur.distLy)} ly)`, sx + r + 6 * scaleFactor, sy + 4 * scaleFactor);
        targetCtx.restore();
      }
    }
  }

  // 4. Subtle couples constellation badges on-sky when zoomed out or showing both
  if (cur.w2 && cur.word2 && !isPoster) {
    const drawWordTag = (slot, label, color) => {
      const uv = project(basis, slot.dir);
      if (!uv) return;
      const sx = cx0 + uv[0] * pxPerTan;
      const sy = cy0 - uv[1] * pxPerTan - (slot.hRad * 0.72 * pxPerTan);
      if (sx > 30 && sx < width - 30 && sy > 24 && sy < height - 24) {
        targetCtx.save();
        targetCtx.font = '700 11px -apple-system, sans-serif';
        targetCtx.fillStyle = color;
        targetCtx.textAlign = 'center';
        targetCtx.fillText(label, sx, sy);
        targetCtx.restore();
      }
    };
    if (cur.viewTab === 'both' || fovDeg >= 62) {
      drawWordTag(cur.w1, cur.word1, 'rgba(130, 210, 255, 0.85)');
      drawWordTag(cur.w2, cur.word2, 'rgba(246, 204, 102, 0.88)');
    }
  }

  return hitList;
}

function updateCouplesOverlays(w, h) {
  const cur = state.current;
  const radar = $('skyRadar');
  const ptr = $('offscreenPointer');
  if (!cur || !cur.w2 || !cur.word2) {
    radar.classList.remove('visible');
    ptr.style.display = 'none';
    return;
  }

  // 1. Mini 360° Sky Dome Radar (azimuthal equidistant centered on current camera)
  radar.classList.add('visible');
  const rc = $('radarCanvas');
  const rg = rc.getContext('2d');
  const rw = rc.width, rh = rc.height;
  const cx = rw * 0.5, cy = rh * 0.5, R = rw * 0.44;
  rg.clearRect(0, 0, rw, rh);

  // Outer sphere (180°) & front hemisphere ring (90°)
  rg.fillStyle = 'rgba(8, 14, 30, 0.85)';
  rg.beginPath(); rg.arc(cx, cy, R, 0, Math.PI * 2); rg.fill();
  rg.strokeStyle = 'rgba(148, 184, 235, 0.22)';
  rg.lineWidth = 1;
  rg.beginPath(); rg.arc(cx, cy, R, 0, Math.PI * 2); rg.stroke();
  rg.setLineDash([2, 3]);
  rg.beginPath(); rg.arc(cx, cy, R * 0.5, 0, Math.PI * 2); rg.stroke();
  rg.setLineDash([]);

  // Current FOV circle
  const fovR = Math.min(R * 0.45, (state.camFovDeg * 0.5 / 180) * R);
  rg.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  rg.beginPath(); rg.arc(cx, cy, Math.max(4, fovR), 0, Math.PI * 2); rg.stroke();

  const basis = basisFromDirRoll(state.camDir, state.camRoll);
  const projectRadar = (dir) => {
    const z = Math.max(-1, Math.min(1, dot3(dir, basis.f)));
    const ang = Math.acos(z); // 0..pi
    const rx = dot3(dir, basis.r);
    const ry = dot3(dir, basis.u);
    const rLen = Math.hypot(rx, ry) || 1;
    const rad = (ang / Math.PI) * R;
    return [cx + (rx / rLen) * rad, cy - (ry / rLen) * rad, ang * 180 / Math.PI];
  };

  const p1 = projectRadar(cur.w1.dir);
  const p2 = projectRadar(cur.w2.dir);

  // Connecting arc line between the two constellations
  rg.strokeStyle = 'rgba(255, 255, 255, 0.20)';
  rg.lineWidth = 1;
  rg.beginPath(); rg.moveTo(p1[0], p1[1]); rg.lineTo(p2[0], p2[1]); rg.stroke();

  const drawDot = (pt, col, lbl) => {
    rg.fillStyle = col;
    rg.beginPath(); rg.arc(pt[0], pt[1], 4, 0, Math.PI * 2); rg.fill();
    rg.font = '700 9px -apple-system, sans-serif';
    rg.textAlign = 'center';
    rg.fillText(lbl, pt[0], pt[1] - 6);
  };
  drawDot(p1, '#5ec2ff', cur.word1);
  drawDot(p2, '#f6c453', cur.word2);

  const sep = Math.acos(Math.max(-1, Math.min(1, dot3(cur.w1.dir, cur.w2.dir)))) * 180 / Math.PI;
  $('radarCaption').textContent = `${Math.round(sep)}° apart · click to slew`;

  // 2. Off-screen directional compass pointer for whichever partner word is out of frame
  const targetTab = (p2[2] > state.camFovDeg * 0.48) ? 'w2' : (p1[2] > state.camFovDeg * 0.48 ? 'w1' : null);
  if (!targetTab) {
    ptr.style.display = 'none';
    return;
  }
  const tSlot = targetTab === 'w2' ? cur.w2 : cur.w1;
  const tWord = targetTab === 'w2' ? cur.word2 : cur.word1;
  const tDist = targetTab === 'w2' ? p2[2] : p1[2];
  const rx = dot3(tSlot.dir, basis.r);
  const ry = dot3(tSlot.dir, basis.u);
  const ang2d = Math.atan2(-ry, rx); // screen coords (+y down)
  const padX = 86, padY = 42;
  const hw = w * 0.5 - padX, hh = h * 0.5 - padY;
  const ca = Math.cos(ang2d), sa = Math.sin(ang2d);
  const tx = Math.abs(ca) > 1e-4 ? hw / Math.abs(ca) : 1e9;
  const ty = Math.abs(sa) > 1e-4 ? hh / Math.abs(sa) : 1e9;
  const t = Math.min(tx, ty);
  const px = w * 0.5 + ca * t;
  const py = h * 0.5 + sa * t;

  const arrows = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
  const aIdx = Math.round(((ang2d + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8;
  ptr.className = `offscreen-pointer ${targetTab === 'w1' ? 'c1' : 'c2'}`;
  ptr.textContent = `${arrows[aIdx]} ${tWord} · ${Math.round(tDist)}°`;
  ptr.style.left = `${Math.round(px)}px`;
  ptr.style.top = `${Math.round(py)}px`;
  ptr.style.display = 'inline-flex';
  ptr.dataset.targetTab = targetTab;
}

function redraw() {
  const wrap = $('canvasWrap');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = wrap.clientWidth;
  const h = wrap.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  state.projectedStars = renderSkyToContext(ctx, w, h);
  updateCouplesOverlays(w, h);
}

/* ======================== DISPLAYING A VIEW ======================== */

function getDisplayTitleOverride() {
  const el = $('displayTitleInput');
  if (!el || el.value === '') return null; // empty = default searched word
  return el.value.trim(); // space-only => '' (intentionally blank/hidden)
}

function updateHeaderUI() {
  const cur = state.current;
  if (!cur) return;
  const activeSlot = (cur.viewTab === 'w2' && cur.w2) ? cur.w2 : cur.w1;
  const activeWord = (cur.viewTab === 'w2' && cur.word2) ? cur.word2 : cur.word1;
  const override = getDisplayTitleOverride();
  const displayTitle = override === null ? activeWord : override;
  const [ra, dec] = dirToRadec(activeSlot.dir);
  const wordFov = activeSlot.hRad * buildWordLayout(activeWord).width * 180 / Math.PI;
  const dippers = (wordFov / 25.0).toFixed(1);

  $('viewTitle').textContent = displayTitle ? `${displayTitle} — ${cur.starName}` : cur.starName;
  $('fovPill').textContent = `${wordFov.toFixed(1)}° span (≈ ${dippers}× Big Dipper)`;
  $('magPill').textContent = `mag ${cur.magRange || `${activeSlot.bestMag?.toFixed(1)}–${activeSlot.worstMag?.toFixed(1)}`}`;
  $('viewSub').textContent = `${Math.round(cur.distLy).toLocaleString()} ly from Earth · ${cur.spectral || 'Gaia DR3'} · RA ${ra.toFixed(1)}h Dec ${dec >= 0 ? '+' : ''}${dec.toFixed(1)}°`;
  $('blurbBar').textContent = cur.blurb || '';
  $('blurbBar').style.display = cur.blurb ? 'block' : 'none';

  const tabs = $('dualTabs');
  if (cur.w2 && cur.word2) {
    const sep = Math.acos(Math.max(-1, Math.min(1, dot3(cur.w1.dir, cur.w2.dir)))) * 180 / Math.PI;
    tabs.classList.add('visible');
    tabs.querySelector('[data-tab="w1"] .tab-lbl').textContent = cur.word1;
    tabs.querySelector('[data-tab="w2"] .tab-lbl').textContent = cur.word2;
    const bothBtn = tabs.querySelector('[data-tab="both"]');
    bothBtn.style.display = sep <= 95 ? 'inline-flex' : 'none';
    $('dualSepBadge').textContent = `${Math.round(sep)}° apart`;
    tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.tab === cur.viewTab));
  } else {
    tabs.classList.remove('visible');
  }
}

let slewAnimId = 0;
function slewCameraTo(targetDir, targetRoll, targetFovDeg, durationMs = 520) {
  if (slewAnimId) cancelAnimationFrame(slewAnimId);
  const startDir = [...state.camDir];
  const startRoll = state.camRoll;
  const startFov = state.camFovDeg;
  // Shortest angular delta for roll
  let dRoll = ((targetRoll - startRoll + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  const t0 = performance.now();
  const step = (now) => {
    const u = Math.min(1, (now - t0) / durationMs);
    const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    state.camDir = norm3([
      startDir[0] + (targetDir[0] - startDir[0]) * e,
      startDir[1] + (targetDir[1] - startDir[1]) * e,
      startDir[2] + (targetDir[2] - startDir[2]) * e,
    ]);
    state.camRoll = (startRoll + dRoll * e + Math.PI * 2) % (Math.PI * 2);
    state.camFovDeg = startFov + (targetFovDeg - startFov) * e;
    redraw();
    if (u < 1) slewAnimId = requestAnimationFrame(step);
    else slewAnimId = 0;
  };
  slewAnimId = requestAnimationFrame(step);
}

function getCameraTargetForTab(tab) {
  const cur = state.current;
  if (tab === 'both' && cur.w2) {
    const mid = norm3(add3(cur.w1.dir, cur.w2.dir));
    const sep = Math.acos(Math.max(-1, Math.min(1, dot3(cur.w1.dir, cur.w2.dir)))) * 180 / Math.PI;
    return {
      dir: mid,
      roll: cur.w1.roll,
      fovDeg: Math.max(42, Math.min(115, sep + 34)),
    };
  }
  const slot = (tab === 'w2' && cur.w2) ? cur.w2 : cur.w1;
  const word = (tab === 'w2' && cur.word2) ? cur.word2 : cur.word1;
  const layout = buildWordLayout(word);
  const wordW = slot.hRad * layout.width * 180 / Math.PI;
  const wordH = slot.hRad * 180 / Math.PI;
  const wrap = $('canvasWrap');
  const aspect = wrap && wrap.clientHeight > 0 ? (wrap.clientWidth / wrap.clientHeight) : 1.4;
  return {
    dir: [...slot.dir],
    roll: slot.roll,
    fovDeg: Math.max(18, Math.min(78, Math.max(wordW / 0.56, (wordH * aspect) / 0.50))),
  };
}

function focusCameraOnActiveSlot(animate = false) {
  const cur = state.current;
  if (!cur) return;
  const maxMag1 = cur.w1.worstMag ? cur.w1.worstMag + 0.25 : 4.55;
  cur.polylines = computeConstellationPolylines(cur.word1, cur.stars, cur.w1.dir, cur.w1.roll, cur.w1.hRad, maxMag1);
  if (cur.w2 && cur.word2) {
    const maxMag2 = cur.w2.worstMag ? cur.w2.worstMag + 0.25 : 4.55;
    cur.polylines2 = computeConstellationPolylines(cur.word2, cur.stars, cur.w2.dir, cur.w2.roll, cur.w2.hRad, maxMag2);
  } else {
    cur.polylines2 = [];
  }
  const target = getCameraTargetForTab(cur.viewTab);
  updateHeaderUI();
  if (animate) {
    slewCameraTo(target.dir, target.roll, target.fovDeg);
  } else {
    state.camDir = target.dir;
    state.camRoll = target.roll;
    state.camFovDeg = target.fovDeg;
    redraw();
  }
}

function syncLinesUI() {
  const pct = Math.round(state.lineOpacity * 100);
  const on = state.linesEnabled && pct > 0;
  $('lineOpacity').value = on ? pct : 0;
  $('lineOpacityVal').textContent = on ? `${pct}%` : 'OFF';
  const btn = $('linesToggleBtn');
  if (btn) {
    btn.classList.toggle('active', on);
    $('linesToggleText').textContent = on ? 'Lines: ON' : 'Lines: OFF';
  }
}

function loadHofPreset(preset, opts = {}) {
  document.querySelectorAll('.hof-btn').forEach((b) => b.classList.toggle('active', b.dataset.id === preset.id));
  const dir = radecToDir(preset.ra_h, preset.dec_deg);
  if (!opts.preserveLines) {
    state.lineOpacity = preset.default_line_opacity;
    if (preset.default_line_opacity > 0.01) {
      state.linesEnabled = true;
      state.lastNonZeroLineOpacity = preset.default_line_opacity;
    } else {
      state.linesEnabled = false;
    }
    syncLinesUI();
  }

  state.current = {
    id: preset.id,
    starName: preset.star_name,
    spectral: preset.spectral,
    pos: preset.pos,
    distLy: preset.dist_ly,
    word1: preset.word,
    word2: null,
    viewTab: 'w1',
    w1: { dir, roll: preset.roll, hRad: preset.h_rad, fovDeg: preset.fov_deg },
    w2: null,
    stars: preset.stars,
    sol: preset.sol,
    blurb: preset.blurb,
    magRange: preset.mag_range,
    polylines: [],
  };
  focusCameraOnActiveSlot();
  if (!opts.skipUrlSync) syncUrlState();
}

/* ======================== WASM WORKER POOL ======================== */

function sendWorkerRequest(worker, payload) {
  return new Promise((resolve, reject) => {
    const reqId = state.reqSeq++;
    state.pendingRequests.set(reqId, { resolve, reject });
    worker.postMessage({ ...payload, reqId });
  });
}

function terminateAllWorkers() {
  stopSearch();
  for (const w of state.workers) {
    try { w.terminate(); } catch (_) {}
  }
  state.workers = [];
  state.pendingRequests.clear();
}

async function initCatalogAndWorkers(mode = 'web') {
  if (state.catalogLoading) return;
  state.catalogLoading = true;
  state.catalogMode = mode;
  terminateAllWorkers();

  const isDeep = mode === 'deep';
  const binUrl = isDeep ? 'data/gaia_deep_stars.bin' : 'web_stars.bin';
  const namesUrl = isDeep ? 'data/gaia_deep_names.json' : 'web_names.json';

  $('catalogBadge').textContent = isDeep ? 'Downloading 20 MB (1M stars)…' : 'Loading catalog…';
  $('catalogBadge').style.color = 'var(--warn-text)';
  $('catalogSelect').disabled = true;

  try {
    const [namesRes, binRes] = await Promise.all([
      fetch(namesUrl),
      fetch(binUrl),
    ]);
    if (!binRes.ok) throw new Error(`HTTP ${binRes.status} loading ${binUrl}`);
    state.namesMap = namesRes.ok ? await namesRes.json() : {};
    state.catalogBuffer = await binRes.arrayBuffer();

    $('catalogBadge').textContent = isDeep ? 'Indexing 1M stars in WASM…' : 'Indexing catalog…';
    // Boot 1 primary worker immediately (for sky extraction & 3D parallax); spawn more only when user clicks Search!
    const w0 = await spawnWorker();
    state.workers.push(w0);
    const totalStars = Math.floor((state.catalogBuffer.byteLength - 16) / 20);
    $('catalogBadge').textContent = `${state.catalogCount.toLocaleString()} vantages (${isDeep ? '1M' : `${Math.round(totalStars / 1000)}k`})`;
    $('catalogBadge').style.color = 'var(--ok)';
    $('searchBtn').disabled = false;

    if (isDeep) {
      toast(`Loaded full ${totalStars.toLocaleString()}-star Gaia DR3 catalog (${state.catalogCount.toLocaleString()} searchable systems)!`);
    }

    // Check URL permalink for custom live-search coordinates if present (only on initial boot)
    if (!state._hashChecked) {
      state._hashChecked = true;
      if (location.hash && location.hash.includes('pos=')) {
        await loadFromHashIfAny();
      }
    }
  } catch (err) {
    $('catalogBadge').textContent = 'Catalog failed';
    $('catalogBadge').style.color = 'var(--danger)';
    toast(`Failed to load ${isDeep ? 'Deep 1M' : 'Standard'} catalog: ${err.message}`);
    console.error(err);
  } finally {
    state.catalogLoading = false;
    $('catalogSelect').disabled = false;
  }
}

function spawnWorker() {
  return new Promise((resolve, reject) => {
    const w = new Worker('worker.js?v=13');
    w.onmessage = (ev) => {
      const m = ev.data;
      if (m.type === 'ready') {
        state.catalogCount = m.catalogCount;
        resolve(w);
      } else if (m.type === 'batchDone') {
        onBatchDone(w, m);
      } else if (m.type === 'fly3dDone' || m.type === 'skyExtracted') {
        const p = state.pendingRequests.get(m.reqId);
        if (p) { state.pendingRequests.delete(m.reqId); p.resolve(m); }
      } else if (m.type === 'wordsSet') {
        if (w._onWordsReady) { const fn = w._onWordsReady; w._onWordsReady = null; fn(); }
      } else if (m.type === 'error') {
        console.error('Worker error:', m.error);
        toast('Worker error: ' + m.error);
        stopSearch();
      }
    };
    w.onerror = reject;
    // Clone buffer slice so main thread keeps master copy for spawning more workers later
    const copy = state.catalogBuffer.slice(0);
    w.postMessage({ type: 'init', catalogBuffer: copy, magCutoff: 5.45 }, [copy]);
  });
}

async function ensureWorkerCount(n) {
  while (state.workers.length < n) {
    const w = await spawnWorker();
    state.workers.push(w);
  }
}

function starDisplayName(vIdx, pos) {
  if (vIdx >= 0 && state.namesMap[String(vIdx)]) return state.namesMap[String(vIdx)];
  const d = Math.round(Math.hypot(pos[0], pos[1], pos[2]) * 3.26156);
  return vIdx >= 0 ? `Gaia Star #${vIdx}` : `3D Parallax Spot (${d} ly)`;
}

async function displayLiveHit(hit, word1, word2, viewTab = 'w1', opts = {}) {
  const isDual = !!(hit.w2 && word2);
  const slot = (viewTab === 'w2' && hit.w2) ? hit.w2 : hit.w1;
  const word = (viewTab === 'w2' && word2) ? word2 : word1;
  const layout = buildWordLayout(word);
  const wordFov = slot.hRad * layout.width * 180 / Math.PI;
  // In couples mode, extract the full 360° sky so you can pan freely between both constellations!
  const coneDeg = isDual ? 180.0 : Math.min(78, Math.max(38, wordFov * 1.35));

  const resp = await sendWorkerRequest(state.workers[0], {
    type: 'extractSky',
    pos: hit.pos,
    dir: slot.dir,
    coneDeg,
    magLimit: isDual ? 5.95 : 6.3,
    maxStars: isDual ? 5500 : 3500,
  });

  const arr = resp.stars;
  const stars = [];
  let sol = null;
  for (let i = 0; i < resp.count; i++) {
    const b = i * 7;
    const sIdx = Math.round(arr[b + 6]);
    const nm = state.namesMap[String(sIdx)] || '';
    if (nm === 'Sol') {
      sol = { u: [arr[b], arr[b + 1], arr[b + 2]], m: arr[b + 3], d: arr[b + 5] / 3.26156 };
    }
    stars.push([arr[b], arr[b + 1], arr[b + 2], arr[b + 3], arr[b + 4], arr[b + 5], nm]);
  }
  stars.sort((a, b) => a[3] - b[3]);

  const distPc = Math.hypot(hit.pos[0], hit.pos[1], hit.pos[2]);
  const sName = hit.customName || starDisplayName(hit.vantageIdx, hit.pos);
  document.querySelectorAll('.hof-btn').forEach((b) => b.classList.remove('active'));
  if (state.liveLeaderboard.length) {
    const idx = state.liveLeaderboard.indexOf(hit);
    const liveBtns = $('liveHits')?.querySelectorAll('.hof-btn');
    if (idx >= 0 && liveBtns && liveBtns[idx]) liveBtns[idx].classList.add('active');
  }

  state.current = {
    id: null,
    starName: sName,
    spectral: hit.vantageIdx < 0 ? '3D Parallax Optimized (snap to Gaia DR3!)' : 'Real Gaia DR3 / HYG star',
    pos: hit.pos,
    distLy: distPc * 3.26156,
    word1,
    word2: hit.w2 ? word2 : null,
    viewTab,
    w1: hit.w1,
    w2: hit.w2,
    stars,
    sol,
    blurb: hit.w2
      ? `Same-sky couples match! Both "${word1}" and "${word2}" appear in the night sky of ${sName}. Switch tabs above to see each constellation.`
      : (hit.w1.totalV > 0
        ? `Live WASM discovery (${hit.w1.matchedV}/${hit.w1.totalV} vertices · prec ${Math.round(hit.w1.prec * 100)}% · GAP ${hit.w1.gap >= 0 ? '+' : ''}${hit.w1.gap.toFixed(1)}). Try "Fly 3D Parallax" to polish alignment!`
        : `Restored shared vantage near ${sName} (${Math.round(distPc * 3.26156).toLocaleString()} ly from Earth).`),
    magRange: `${slot.bestMag.toFixed(1)}–${slot.worstMag.toFixed(1)}`,
    polylines: [],
    rawHit: hit,
  };

  $('fly3dBtn').disabled = false;
  focusCameraOnActiveSlot();
  if (!opts.skipUrlSync) syncUrlState();
}

/* ======================== LIVE SEARCH LOOP ======================== */

function defaultScalesForWord(word) {
  const n = word.replace(/\s+/g, '').length;
  if (n <= 1) return [14, 22];
  if (n === 2) return [18, 26];
  if (n === 3) return [24, 34];
  if (n === 4) return [28, 38];
  return [34, 46];
}

function setResultsPanelOpen(open) {
  const shell = document.querySelector('.app-shell');
  if (!shell) return;
  state.resultsPanelOpen = !!open;
  shell.classList.toggle('has-results', state.resultsPanelOpen);
  const reopen = $('reopenResultsBtn');
  if (reopen) {
    const showReopen = !state.resultsPanelOpen && state.hasResultsContent;
    reopen.style.display = showReopen ? 'block' : 'none';
  }
  requestAnimationFrame(() => redraw());
}

function updateResultsHeader(count, subText) {
  $('resultsCountBadge').textContent = String(count);
  if (subText != null) $('resultsQuerySub').textContent = subText;
  const reopen = $('reopenResultsBtn');
  if (reopen) {
    reopen.textContent = count > 0 ? `Show Search Results (${count}) →` : 'Show Search Results →';
  }
}

async function startSearch() {
  const w1Raw = normalizeWord($('word1Input').value);
  const w2Raw = normalizeWord($('word2Input').value);
  if (!w1Raw) { toast('Enter at least one character (A–Z, 0–9, or ♥) for Word 1'); return; }

  const layout1 = buildWordLayout(w1Raw);
  const layout2 = w2Raw ? buildWordLayout(w2Raw) : null;
  if (!layout1.letters.length) { toast('No valid A–Z / 0–9 / ♥ characters in Word 1'); return; }

  // Hot-search cache: if this single word has hidden pre-baked 1M-star Gaia DR3 discoveries, surface them instantly!
  if (!layout2) {
    const hotMatches = state.hof.filter((p) => p.hidden && p.word.toUpperCase() === layout1.word);
    if (hotMatches.length) {
      stopSearch();
      state.hasResultsContent = true;
      $('progressWrap').style.display = 'none';
      $('fly3dBtn').disabled = true;
      updateResultsHeader(hotMatches.length, `1M Gaia DR3 matches for "${layout1.word}"`);
      setResultsPanelOpen(true);
      const box = $('liveHits');
      box.innerHTML = '';
      hotMatches.forEach((p, idx) => {
        const btn = document.createElement('button');
        btn.className = 'hof-btn';
        btn.dataset.id = p.id;
        btn.innerHTML = `
          <div class="hof-top">
            <span class="hof-word">#${idx + 1} ${p.word}</span>
            <span class="hof-star">${p.star_name}</span>
          </div>
          <div class="hof-meta">${Math.round(p.dist_ly).toLocaleString()} ly · ${p.badge}</div>
        `;
        btn.onclick = () => loadHofPreset(p);
        box.appendChild(btn);
      });
      loadHofPreset(hotMatches[0]);
      toast(`Loaded ${hotMatches.length} pre-computed 1M-star Gaia DR3 match${hotMatches.length > 1 ? 'es' : ''} for ${layout1.word}!`);
      return;
    }
  }

  if (!state.workers.length) {
    toast('Catalog is still loading — please wait a second!');
    return;
  }
  const nWorkers = parseInt($('threadsSlider').value, 10) || 2;
  const maxStarMag = parseFloat($('brightnessMode').value) || 4.55;

  state.hasResultsContent = true;
  $('searchBtn').disabled = true;
  $('stopBtn').disabled = false;
  $('progressWrap').style.display = 'flex';
  const queryLabel = layout2 ? `"${layout1.word}" + "${layout2.word}"` : `"${layout1.word}"`;
  updateResultsHeader(0, `Scanning Milky Way for ${queryLabel}…`);
  setResultsPanelOpen(true);
  $('liveHits').innerHTML = '<div class="hint-tiny">Spinning up WASM workers…</div>';

  await ensureWorkerCount(nWorkers);

  state.searching = true;
  state.searchJobId++;
  const jobId = state.searchJobId;
  state.nextStart = 0;
  state.totalToScan = state.catalogCount;
  state.scanned = 0;
  state.searchStartMs = performance.now();
  state.liveLeaderboard = [];
  state.activeSearchWords = { w1: layout1.word, w2: layout2 ? layout2.word : null, maxStarMag };

  const packWord = (lay) => lay ? ({
    segsFlat: lay.segsFlat,
    nSegs: lay.nSegs,
    kpsFlat: lay.kpsFlat,
    nKps: lay.nKps,
    lbounds: lay.lbounds,
    nLetters: lay.letters.length,
    width: lay.width,
    scalesDeg: defaultScalesForWord(lay.word),
    nRotations: 12,
  }) : null;

  const p1 = packWord(layout1);
  const p2 = packWord(layout2);

  // Configure words on all active workers in parallel
  await Promise.all(state.workers.slice(0, nWorkers).map((w) => new Promise((res) => {
    w._onWordsReady = res;
    w.postMessage({ type: 'setWords', jobId, word1: p1, word2: p2 });
  })));

  if (!state.searching || state.searchJobId !== jobId) return;
  $('liveHits').innerHTML = '<div class="hint-tiny">Scanning the Milky Way…</div>';
  state.activeWorkers = nWorkers;
  for (let i = 0; i < nWorkers; i++) {
    dispatchNextBatch(state.workers[i], jobId);
  }
}

function dispatchNextBatch(worker, jobId) {
  if (!state.searching || state.searchJobId !== jobId) return;
  if (state.nextStart >= state.totalToScan) {
    state.activeWorkers--;
    if (state.activeWorkers <= 0) finishSearch();
    return;
  }
  const batchSize = 32;
  const startIdx = state.nextStart;
  state.nextStart += batchSize;
  const floor = state.liveLeaderboard.length >= 15
    ? state.liveLeaderboard[state.liveLeaderboard.length - 1].score * 0.85
    : 0.0;

  worker.postMessage({
    type: 'scanBatch',
    jobId,
    startIdx,
    count: Math.min(batchSize, state.totalToScan - startIdx),
    maxStarMag: state.activeSearchWords.maxStarMag,
    dualMode: !!state.activeSearchWords.w2,
    minFloor: floor,
  });
}

function insertLiveHit(hit) {
  const sepSq = 100; // 10 pc dedup
  const existing = state.liveLeaderboard.findIndex((h) => {
    const dx = h.pos[0] - hit.pos[0], dy = h.pos[1] - hit.pos[1], dz = h.pos[2] - hit.pos[2];
    return dx*dx + dy*dy + dz*dz < sepSq;
  });
  if (existing >= 0) {
    if (hit.score > state.liveLeaderboard[existing].score) {
      state.liveLeaderboard[existing] = hit;
      state.liveLeaderboard.sort((a, b) => b.score - a.score);
      return existing === 0;
    }
    return false;
  }
  if (state.liveLeaderboard.length < 15 || hit.score > state.liveLeaderboard[state.liveLeaderboard.length - 1].score) {
    state.liveLeaderboard.push(hit);
    state.liveLeaderboard.sort((a, b) => b.score - a.score);
    if (state.liveLeaderboard.length > 15) state.liveLeaderboard.pop();
    return state.liveLeaderboard[0] === hit;
  }
  return false;
}

function renderLiveHitsList() {
  const box = $('liveHits');
  const { w1, w2 } = state.activeSearchWords;
  const queryLabel = w2 ? `"${w1}" + "${w2}"` : `"${w1}"`;
  updateResultsHeader(state.liveLeaderboard.length, `Top matches for ${queryLabel}`);
  box.innerHTML = '';
  const activeRaw = state.current?.rawHit || null;
  state.liveLeaderboard.forEach((h, idx) => {
    const btn = document.createElement('button');
    btn.className = 'hof-btn' + (activeRaw === h ? ' active' : '');
    const dLy = Math.round(Math.hypot(h.pos[0], h.pos[1], h.pos[2]) * 3.26156);
    const nm = h.customName || starDisplayName(h.vantageIdx, h.pos);
    const gapStr = `${h.w1.gap >= 0 ? '+' : ''}${h.w1.gap.toFixed(1)}`;
    btn.innerHTML = `
      <div class="hof-top">
        <span class="hof-word">#${idx + 1} ${w1}${w2 ? ' + ' + w2 : ''}</span>
        <span class="hof-star">${nm}</span>
      </div>
      <div class="hof-meta">${dLy.toLocaleString()} ly · score ${h.score.toFixed(3)} · ${h.w1.matchedV}/${h.w1.totalV}v · prec ${Math.round(h.w1.prec * 100)}% · GAP ${gapStr} · mag ${h.w1.bestMag.toFixed(1)}–${h.w1.worstMag.toFixed(1)}</div>
    `;
    btn.onclick = () => displayLiveHit(h, w1, w2, 'w1');
    box.appendChild(btn);
  });
}

function onBatchDone(worker, msg) {
  if (msg.jobId !== state.searchJobId) return;
  state.scanned += msg.scanned;

  let newBest = false;
  let listChanged = false;
  for (const h of msg.hits) {
    const prevTop = state.liveLeaderboard[0]?.score || 0;
    const isTop = insertLiveHit(h);
    listChanged = true;
    if (isTop && h.score > prevTop + 1e-5) newBest = true;
  }

  const pct = Math.min(100, (state.scanned / state.totalToScan) * 100);
  const dt = Math.max(0.05, (performance.now() - state.searchStartMs) / 1000);
  const rate = Math.round(state.scanned / dt);
  $('progressFill').style.width = `${pct.toFixed(1)}%`;
  $('progressText').textContent = `${state.scanned.toLocaleString()} / ${state.totalToScan.toLocaleString()} stars (${pct.toFixed(1)}%)`;
  $('rateText').textContent = `${rate} stars/s · ${Math.round(dt)}s`;

  if (listChanged) renderLiveHitsList();
  if (newBest && state.liveLeaderboard[0]) {
    const { w1, w2 } = state.activeSearchWords;
    displayLiveHit(state.liveLeaderboard[0], w1, w2, 'w1');
  }

  if (state.searching) dispatchNextBatch(worker, msg.jobId);
}

function stopSearch() {
  state.searching = false;
  $('searchBtn').disabled = false;
  $('stopBtn').disabled = true;
}

function finishSearch() {
  state.searching = false;
  $('searchBtn').disabled = false;
  $('stopBtn').disabled = true;
  toast(`Search complete! Scanned ${state.scanned.toLocaleString()} stars.`);
}

async function runFly3DOnCurrent() {
  const cur = state.current;
  if (!cur || !state.workers.length) return;
  if (!cur.rawHit) {
    toast('Hall of Fame presets are already 3D-parallax optimized from 1M Gaia stars!');
    return;
  }
  const btn = $('fly3dBtn');
  btn.disabled = true;
  btn.textContent = 'Flying 3D…';
  try {
    const slot = cur.viewTab === 'w2' ? 1 : 0;
    const active = slot === 1 ? cur.w2 : cur.w1;
    const res = await sendWorkerRequest(state.workers[0], {
      type: 'fly3d',
      slot,
      pos: cur.pos,
      dir: active.dir,
      roll: active.roll,
      hRad: active.hRad,
      radiusPc: 45.0,
      maxStarMag: state.activeSearchWords?.maxStarMag || 4.5,
    });
    if (res.hit && res.hit.score > active.score) {
      const moved = Math.hypot(
        res.hit.pos[0] - cur.pos[0],
        res.hit.pos[1] - cur.pos[1],
        res.hit.pos[2] - cur.pos[2]
      );
      res.hit.customName = `Near ${cur.starName} (+${moved.toFixed(1)} pc)`;
      insertLiveHit(res.hit);
      renderLiveHitsList();
      await displayLiveHit(res.hit, cur.word1, cur.word2, 'w1');
      toast(`3D Parallax Flight improved score: ${active.score.toFixed(3)} → ${res.hit.score.toFixed(3)}!`);
    } else {
      toast('Already at the local 3D parallax optimum!');
    }
  } finally {
    btn.disabled = false;
    btn.textContent = 'Fly 3D Parallax';
  }
}

/* ======================== POSTER PNG & PERMALINK ======================== */

function drawFourPointStar(g, x, y, r) {
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4;
    const rad = i % 2 === 0 ? r : r * 0.28;
    const px = x + Math.cos(ang) * rad;
    const py = y + Math.sin(ang) * rad;
    if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
  }
  g.closePath();
  g.fill();
}

function renderPosterCanvas() {
  const cur = state.current;
  if (!cur) return null;
  const isPostcard = state.posterRatio === '3:2';
  const W = 2400;
  const H = isPostcard ? 1600 : 1800;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');

  // 1. Deep archival navy-obsidian backing + full-resolution starfield (exact WYSIWYG line intensity)
  const posterLineAlpha = state.linesEnabled ? state.lineOpacity : 0;
  renderSkyToContext(g, W, H, { isPoster: true, lineOpacity: posterLineAlpha });

  // 2. Subtle atmospheric nebula radial warmth & deep editorial edge vignette
  const edgeVig = g.createRadialGradient(W * 0.5, H * 0.44, W * 0.22, W * 0.5, H * 0.5, W * 0.72);
  edgeVig.addColorStop(0, 'rgba(10, 18, 42, 0)');
  edgeVig.addColorStop(0.72, 'rgba(4, 7, 18, 0.22)');
  edgeVig.addColorStop(1, 'rgba(2, 4, 11, 0.78)');
  g.fillStyle = edgeVig;
  g.fillRect(0, 0, W, H);

  // Smooth bottom typography plinth gradient
  const customTitle = getDisplayTitleOverride();
  const hideTitle = customTitle === '';
  const vigH = hideTitle ? (isPostcard ? 300 : 330) : (isPostcard ? 440 : 470);
  const vig = g.createLinearGradient(0, H - vigH, 0, H);
  vig.addColorStop(0, 'rgba(3, 6, 15, 0)');
  vig.addColorStop(0.38, 'rgba(3, 6, 15, 0.74)');
  vig.addColorStop(0.75, 'rgba(3, 6, 15, 0.94)');
  vig.addColorStop(1, 'rgba(3, 6, 15, 0.98)');
  g.fillStyle = vig;
  g.fillRect(0, H - vigH, W, vigH);

  // 3. Museum-grade double-rule celestial border (extra print-safe inset for 3:2 borderless postcard overscan)
  const padOut = isPostcard ? 88 : 58;
  const padIn = isPostcard ? 104 : 74;
  g.save();
  g.strokeStyle = 'rgba(218, 192, 134, 0.42)';
  g.lineWidth = 2.2;
  g.strokeRect(padOut, padOut, W - padOut * 2, H - padOut * 2);

  g.strokeStyle = 'rgba(148, 184, 235, 0.28)';
  g.lineWidth = 1.2;
  g.strokeRect(padIn, padIn, W - padIn * 2, H - padIn * 2);

  // Fine astronomical tick marks between outer and inner frame
  g.strokeStyle = 'rgba(218, 192, 134, 0.28)';
  g.lineWidth = 1.1;
  const nTicksX = 36;
  for (let i = 1; i < nTicksX; i++) {
    const tx = padIn + ((W - padIn * 2) * i) / nTicksX;
    const major = i % 6 === 0;
    const len = major ? 13 : 6;
    g.beginPath();
    g.moveTo(tx, padOut);
    g.lineTo(tx, padOut + len);
    g.moveTo(tx, H - padOut);
    g.lineTo(tx, H - padOut - len);
    g.stroke();
  }
  const nTicksY = isPostcard ? 20 : 24;
  for (let i = 1; i < nTicksY; i++) {
    const ty = padIn + ((H - padIn * 2) * i) / nTicksY;
    const major = i % 5 === 0;
    const len = major ? 13 : 6;
    g.beginPath();
    g.moveTo(padOut, ty);
    g.lineTo(padOut + len, ty);
    g.moveTo(W - padOut, ty);
    g.lineTo(W - padOut - len, ty);
    g.stroke();
  }

  // Corner 4-point celestial compass rosettes
  g.fillStyle = 'rgba(246, 206, 118, 0.85)';
  const corners = [
    [padIn, padIn],
    [W - padIn, padIn],
    [padIn, H - padIn],
    [W - padIn, H - padIn],
  ];
  for (const [cx, cy] of corners) {
    drawFourPointStar(g, cx, cy, 10);
  }

  // Subtle top observatory header stamp
  const activeWord = (cur.viewTab === 'w2' && cur.word2) ? cur.word2 : cur.word1;
  const activeSlot = (cur.viewTab === 'w2' && cur.w2) ? cur.w2 : cur.w1;
  const [ra, dec] = dirToRadec(activeSlot.dir);
  const wordSpanDeg = activeSlot.hRad * buildWordLayout(activeWord).width * 180 / Math.PI;
  const dedication = $('dedicationInput').value.trim();

  g.textAlign = 'center';
  g.fillStyle = 'rgba(180, 204, 240, 0.62)';
  g.font = '500 18px "Optima", "Avenir Next", -apple-system, sans-serif';
  g.fillText('ESA GAIA DR3  ·  3D MILKY WAY PARALLAX PROJECTION', W * 0.5, padIn + 38);

  // 4. Editorial title lockup anchored cleanly inside the bottom inner border
  const innerBot = H - padIn;
  const dedOff = dedication ? 30 : 0;
  const dedY = innerBot - 22;
  const coordsY = innerBot - 28 - dedOff;
  const vantageY = innerBot - 64 - dedOff;
  const ruleY = innerBot - 108 - dedOff;
  const titleY = innerBot - 148 - dedOff;

  if (!hideTitle) {
    g.save();
    g.shadowColor = 'rgba(130, 198, 255, 0.35)';
    g.shadowBlur = 24;
    g.fillStyle = '#f8fbff';
    let titleText;
    let titlePx = isPostcard ? 76 : 84;
    if (customTitle !== null) {
      titleText = customTitle;
      const maxTitleW = W - padIn * 2 - 140;
      if ('letterSpacing' in g) g.letterSpacing = customTitle.length <= 14 ? '5px' : '2px';
      g.font = `600 ${titlePx}px "Didot", "Bodoni 72", "Georgia", serif`;
      while (titlePx > 32 && g.measureText(titleText).width > maxTitleW) {
        titlePx -= 2;
        g.font = `600 ${titlePx}px "Didot", "Bodoni 72", "Georgia", serif`;
      }
    } else {
      g.font = `600 ${titlePx}px "Didot", "Bodoni 72", "Georgia", serif`;
      titleText = (cur.viewTab === 'both' && cur.word2)
        ? `${Array.from(cur.word1).join(' ')}   ✦   ${Array.from(cur.word2).join(' ')}`
        : Array.from(activeWord).join('   ');
    }
    g.fillText(titleText, W * 0.5, titleY);
    g.restore();
  }

  // Delicate gold rule with centered 4-point star emblem
  const ruleHalf = 290;
  const ruleGradL = g.createLinearGradient(W * 0.5 - ruleHalf, ruleY, W * 0.5 - 24, ruleY);
  ruleGradL.addColorStop(0, 'rgba(246, 196, 83, 0)');
  ruleGradL.addColorStop(1, 'rgba(246, 196, 83, 0.65)');
  g.strokeStyle = ruleGradL;
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(W * 0.5 - ruleHalf, ruleY);
  g.lineTo(W * 0.5 - 24, ruleY);
  g.stroke();

  const ruleGradR = g.createLinearGradient(W * 0.5 + 24, ruleY, W * 0.5 + ruleHalf, ruleY);
  ruleGradR.addColorStop(0, 'rgba(246, 196, 83, 0.65)');
  ruleGradR.addColorStop(1, 'rgba(246, 196, 83, 0)');
  g.strokeStyle = ruleGradR;
  g.beginPath();
  g.moveTo(W * 0.5 + 24, ruleY);
  g.lineTo(W * 0.5 + ruleHalf, ruleY);
  g.stroke();

  g.fillStyle = 'rgba(246, 206, 118, 0.92)';
  drawFourPointStar(g, W * 0.5, ruleY, 11);

  // Star vantage & distance
  g.fillStyle = '#c8dffb';
  g.font = `500 ${isPostcard ? 23 : 25}px "Avenir Next", "Helvetica Neue", -apple-system, sans-serif`;
  const vantageText = cur.distLy < 1
    ? 'THE NIGHT SKY FROM EARTH (SOL)'
    : `AS SEEN FROM ${cur.starName.toUpperCase()}  ·  ${Math.round(cur.distLy).toLocaleString()} LIGHT-YEARS FROM EARTH`;
  g.fillText(vantageText, W * 0.5, vantageY);

  // Coordinates & scale line
  g.fillStyle = 'rgba(155, 178, 218, 0.85)';
  g.font = '400 18px "SF Mono", "Menlo", monospace';
  const raH = Math.floor(ra);
  const raM = Math.floor((ra - raH) * 60);
  const decSign = dec >= 0 ? '+' : '−';
  const decAbs = Math.abs(dec);
  const decD = Math.floor(decAbs);
  const decM = Math.floor((decAbs - decD) * 60);
  const coordsLine = `RA ${String(raH).padStart(2, '0')}h ${String(raM).padStart(2, '0')}m   ·   DEC ${decSign}${String(decD).padStart(2, '0')}° ${String(decM).padStart(2, '0')}′   ·   SPAN ${wordSpanDeg.toFixed(1)}°   ·   MAG ${cur.magRange || '—'}`;
  g.fillText(coordsLine, W * 0.5, coordsY);

  // Optional custom dedication in warm champagne italic serif
  if (dedication) {
    g.fillStyle = 'rgba(246, 216, 148, 0.92)';
    g.font = 'italic 400 23px "Georgia", "Times New Roman", serif';
    g.fillText(`“${dedication}”`, W * 0.5, dedY);
  }
  g.restore();

  return { canvas: c, activeWord, titleLabel: customTitle === null ? activeWord : customTitle, width: W, height: H };
}

function refreshPosterPreviewIfOpen() {
  if ($('posterModal').classList.contains('open')) {
    const out = renderPosterCanvas();
    if (out) $('posterPreviewImg').src = out.canvas.toDataURL('image/png');
  }
}

function setPosterRatio(ratio, skipUrlSync = false) {
  state.posterRatio = ratio === '3:2' ? '3:2' : '4:3';
  document.querySelectorAll('.ratio-toggle button').forEach((b) => {
    b.classList.toggle('active', b.dataset.ratio === state.posterRatio);
  });
  const isPostcard = state.posterRatio === '3:2';
  $('posterModalTitle').textContent = isPostcard
    ? 'Observatory Star-Chart Postcard (2400 × 1600 · 3:2)'
    : 'Observatory Star-Chart Poster (2400 × 1800 · 4:3)';
  refreshPosterPreviewIfOpen();
  if (!skipUrlSync) syncUrlState();
}

function exportPosterPng() {
  const out = renderPosterCanvas();
  if (!out) return;
  const cur = state.current;
  const a = document.createElement('a');
  const safeWord = out.titleLabel.replace(/♥/g, '-heart-').replace(/🤘/g, '-horns-').replace(/[^a-z0-9-]+/gi, '_').replace(/^[_-]+|[_-]+$/g, '').toLowerCase();
  const suffix = state.posterRatio === '3:2' ? '-3x2' : '';
  const starSlug = cur.starName.replace(/[^a-z0-9]+/gi, '_');
  a.download = safeWord ? `star-chart-${safeWord}-${starSlug}${suffix}.png` : `star-chart-${starSlug}${suffix}.png`;
  a.href = out.canvas.toDataURL('image/png');
  a.click();
  toast(`Exported ${out.width}×${out.height} (${state.posterRatio}) star-chart PNG!`);
}

function openPosterPreview() {
  const out = renderPosterCanvas();
  if (!out) return;
  setPosterRatio(state.posterRatio, true);
  $('posterPreviewImg').src = out.canvas.toDataURL('image/png');
  $('posterModal').classList.add('open');
}

function buildPermalinkParams() {
  const cur = state.current;
  if (!cur) return null;
  const params = new URLSearchParams();
  if (cur.id) {
    params.set('preset', cur.id);
  } else {
    const [ra1, dec1] = dirToRadec(cur.w1.dir);
    params.set('w', cur.word1);
    params.set('pos', cur.pos.map((v) => v.toFixed(3)).join(','));
    params.set('ra', ra1.toFixed(4));
    params.set('dec', dec1.toFixed(4));
    params.set('roll', cur.w1.roll.toFixed(4));
    params.set('h', cur.w1.hRad.toFixed(4));
    if (cur.w1.bestMag != null && cur.w1.worstMag != null) {
      params.set('mag', `${cur.w1.bestMag.toFixed(2)},${cur.w1.worstMag.toFixed(2)}`);
    }
    if (cur.w2 && cur.word2) {
      const [ra2, dec2] = dirToRadec(cur.w2.dir);
      params.set('w2', cur.word2);
      params.set('ra2', ra2.toFixed(4));
      params.set('dec2', dec2.toFixed(4));
      params.set('roll2', cur.w2.roll.toFixed(4));
      params.set('h2', cur.w2.hRad.toFixed(4));
      if (cur.w2.bestMag != null && cur.w2.worstMag != null) {
        params.set('mag2', `${cur.w2.bestMag.toFixed(2)},${cur.w2.worstMag.toFixed(2)}`);
      }
      if (cur.viewTab && cur.viewTab !== 'w1') params.set('tab', cur.viewTab);
    }
    params.set('star', cur.starName);
    if (state.catalogMode === 'deep') params.set('cat', 'deep');
  }
  const effectiveLines = state.linesEnabled ? Math.round(state.lineOpacity * 100) : 0;
  params.set('lines', String(effectiveLines));
  const rawTitle = $('displayTitleInput').value;
  if (rawTitle.length > 0) params.set('title', rawTitle);
  const dedication = $('dedicationInput').value.trim();
  if (dedication) params.set('ded', dedication);
  if (state.posterRatio === '3:2') params.set('ratio', '3:2');
  return params;
}

function syncUrlState() {
  if (state._restoringHash) return;
  const params = buildPermalinkParams();
  if (!params) return;
  const nextHash = '#' + params.toString();
  if (location.hash !== nextHash) {
    history.replaceState(null, '', nextHash);
  }
}

function copyPermalink() {
  const params = buildPermalinkParams();
  if (!params) return;
  const url = `${location.origin}${location.pathname}#${params.toString()}`;
  navigator.clipboard?.writeText(url).catch(() => {});
  history.replaceState(null, '', '#' + params.toString());
  toast('Shareable star link copied!');
}

function applyHashUiParams(p) {
  let hasLines = false;
  if (p.has('lines')) {
    hasLines = true;
    const pct = Math.max(0, Math.min(100, parseInt(p.get('lines'), 10) || 0));
    state.lineOpacity = pct / 100;
    state.linesEnabled = pct > 0;
    if (state.linesEnabled) state.lastNonZeroLineOpacity = state.lineOpacity;
    syncLinesUI();
  }
  if (p.has('title')) {
    $('displayTitleInput').value = p.get('title') || '';
  }
  if (p.has('ded')) {
    $('dedicationInput').value = p.get('ded') || '';
  }
  if (p.has('ratio')) {
    setPosterRatio(p.get('ratio'), true);
  }
  return hasLines;
}

async function loadFromHashIfAny() {
  if (!location.hash || location.hash.length < 2) return false;
  const p = new URLSearchParams(location.hash.slice(1));
  state._restoringHash = true;
  try {
    const hasLines = applyHashUiParams(p);
    if (p.has('preset')) {
      const found = state.hof.find((h) => h.id === p.get('preset'));
      if (found) {
        loadHofPreset(found, { preserveLines: hasLines, skipUrlSync: true });
        $('word1Input').value = found.word;
        $('w1Len').textContent = `${Array.from(found.word).length}/8`;
        $('word2Input').value = '';
        return true;
      }
      return false;
    }
    if (p.has('pos') && p.has('w')) {
      const w1 = normalizeWord(p.get('w'));
      const w2 = p.has('w2') ? normalizeWord(p.get('w2')) : '';
      $('word1Input').value = w1;
      $('w1Len').textContent = `${Array.from(w1).length}/8`;
      $('word2Input').value = w2;
      const wantCat = p.get('cat') === 'deep' ? 'deep' : 'web';
      if (wantCat !== state.catalogMode && !state.catalogLoading) {
        $('catalogSelect').value = wantCat;
        state._hashChecked = false;
        initCatalogAndWorkers(wantCat);
        return true;
      }
      if (!state.workers.length) return false;

      const pos = p.get('pos').split(',').map(Number);
      if (pos.length !== 3 || pos.some((v) => !Number.isFinite(v))) return false;
      const ra = parseFloat(p.get('ra') || '0');
      const dec = parseFloat(p.get('dec') || '0');
      const roll = parseFloat(p.get('roll') || '0');
      const hRad = parseFloat(p.get('h') || '0.18');
      const [bMag1, wMag1] = (p.get('mag') || '2.4,4.3').split(',').map(Number);
      const dir = radecToDir(ra, dec);

      let w2Slot = null;
      if (w2 && p.has('ra2') && p.has('dec2')) {
        const ra2 = parseFloat(p.get('ra2') || '0');
        const dec2 = parseFloat(p.get('dec2') || '0');
        const roll2 = parseFloat(p.get('roll2') || '0');
        const hRad2 = parseFloat(p.get('h2') || '0.18');
        const [bMag2, wMag2] = (p.get('mag2') || '2.4,4.3').split(',').map(Number);
        w2Slot = {
          dir: radecToDir(ra2, dec2),
          roll: roll2,
          hRad: hRad2,
          score: 0,
          prec: 0,
          gap: 0,
          bestMag: Number.isFinite(bMag2) ? bMag2 : 2.4,
          worstMag: Number.isFinite(wMag2) ? wMag2 : 4.3,
          matchedV: 0,
          totalV: 0,
        };
      }

      const hit = {
        vantageIdx: -1,
        customName: p.get('star') || 'Shared Star',
        pos,
        score: 0,
        w1: {
          dir,
          roll,
          hRad,
          score: 0,
          prec: 0,
          gap: 0,
          bestMag: Number.isFinite(bMag1) ? bMag1 : 2.4,
          worstMag: Number.isFinite(wMag1) ? wMag1 : 4.3,
          matchedV: 0,
          totalV: 0,
        },
        w2: w2Slot,
      };
      const tab = (w2Slot && ['w1', 'w2', 'both'].includes(p.get('tab'))) ? p.get('tab') : 'w1';
      await displayLiveHit(hit, w1, w2 || null, tab, { skipUrlSync: true });
      return true;
    }
    return false;
  } finally {
    state._restoringHash = false;
  }
}

/* ======================== INTERACTIVE PAN / ZOOM / HOVER ======================== */

function setupCanvasInteraction() {
  const wrap = $('canvasWrap');
  let dragging = false, lastX = 0, lastY = 0;

  wrap.addEventListener('pointerdown', (e) => {
    dragging = true; lastX = e.clientX; lastY = e.clientY;
    wrap.setPointerCapture(e.pointerId);
  });
  wrap.addEventListener('pointerup', () => { dragging = false; });
  wrap.addEventListener('pointercancel', () => { dragging = false; });

  wrap.addEventListener('pointermove', (e) => {
    if (dragging) {
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      if (e.shiftKey) {
        state.camRoll = (state.camRoll + dx * 0.006 + Math.PI * 2) % (Math.PI * 2);
      } else {
        const halfTan = Math.tan((state.camFovDeg * 0.5) * Math.PI / 180);
        const radPerPx = (halfTan * 2) / wrap.clientWidth;
        const b = basisFromDirRoll(state.camDir, state.camRoll);
        state.camDir = unproject(b, -dx * radPerPx, dy * radPerPx);
      }
      redraw();
      return;
    }

    // Hover star inspector
    const rect = wrap.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    let best = null, bestD2 = 144; // 12px hover radius
    for (const item of state.projectedStars) {
      const d2 = (item.x - mx) ** 2 + (item.y - my) ** 2;
      if (d2 < bestD2) { bestD2 = d2; best = item; }
    }
    const tip = $('tooltip');
    if (best) {
      const st = best.st;
      const nm = st[6] || 'Catalog Star';
      tip.innerHTML = `<strong>${nm}</strong> · mag ${st[3].toFixed(2)} · ${Math.round(st[5]).toLocaleString()} ly from here · B-V ${st[4].toFixed(2)}`;
      tip.style.left = `${Math.min(rect.width - 240, mx + 14)}px`;
      tip.style.top = `${Math.max(8, my - 34)}px`;
      tip.style.display = 'block';
    } else {
      tip.style.display = 'none';
    }
  });

  wrap.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 1.10 : 0.91;
    state.camFovDeg = Math.max(10, Math.min(95, state.camFovDeg * factor));
    redraw();
  }, { passive: false });
}

let toastTimer = null;
function toast(text) {
  const el = $('toast');
  el.textContent = text;
  el.style.display = 'block';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.style.display = 'none'; }, 3200);
}

/* ======================== BOOTSTRAP ======================== */

async function boot() {
  // Configure CPU throttle slider safely (never default to jet-engine!)
  const maxCores = Math.max(1, Math.min(12, navigator.hardwareConcurrency || 4));
  const defaultCores = Math.max(1, Math.min(3, Math.floor(maxCores / 2)));
  const ts = $('threadsSlider');
  ts.max = String(maxCores);
  ts.value = String(defaultCores);
  const updateThreadsLabel = () => {
    const v = parseInt(ts.value, 10);
    const tag = v === 1 ? 'Silent' : v <= Math.ceil(maxCores / 2) ? 'Warm' : 'Jet Engine ✈';
    $('threadsLabel').textContent = `${v} core${v > 1 ? 's' : ''} (${tag})`;
  };
  ts.addEventListener('input', updateThreadsLabel);
  updateThreadsLabel();

  $('word1Input').addEventListener('input', () => {
    $('w1Len').textContent = `${$('word1Input').value.length}/8`;
  });
  const insertSymbol = (sym) => {
    const inp = $('word1Input');
    const s = inp.selectionStart ?? inp.value.length;
    const e = inp.selectionEnd ?? inp.value.length;
    if (Array.from(inp.value).length - (e - s) >= 8) return;
    inp.value = inp.value.slice(0, s) + sym + inp.value.slice(e);
    inp.focus();
    inp.setSelectionRange(s + sym.length, s + sym.length);
    $('w1Len').textContent = `${Array.from(inp.value).length}/8`;
  };
  $('insertHeartBtn').addEventListener('click', () => insertSymbol('♥'));
  $('insertHornsBtn').addEventListener('click', () => insertSymbol('🤘'));
  const onEnterSearch = (e) => {
    if (e.key === 'Enter' && !$('searchBtn').disabled) startSearch();
  };
  $('word1Input').addEventListener('keydown', onEnterSearch);
  $('word2Input').addEventListener('keydown', onEnterSearch);

  $('linesToggleBtn').addEventListener('click', () => {
    if (state.linesEnabled && state.lineOpacity > 0.005) {
      state.lastNonZeroLineOpacity = state.lineOpacity;
      state.linesEnabled = false;
    } else {
      state.linesEnabled = true;
      state.lineOpacity = Math.max(0.15, state.lastNonZeroLineOpacity || 0.32);
    }
    syncLinesUI();
    redraw();
    syncUrlState();
  });

  $('lineOpacity').addEventListener('input', (e) => {
    const v = parseInt(e.target.value, 10) / 100;
    state.lineOpacity = v;
    state.linesEnabled = v > 0.005;
    if (state.linesEnabled) state.lastNonZeroLineOpacity = v;
    syncLinesUI();
    redraw();
    syncUrlState();
  });

  $('displayTitleInput').addEventListener('input', () => {
    updateHeaderUI();
    refreshPosterPreviewIfOpen();
    syncUrlState();
  });

  $('dedicationInput').addEventListener('input', () => {
    refreshPosterPreviewIfOpen();
    syncUrlState();
  });

  $('skyMagSlider').addEventListener('input', (e) => {
    state.skyMagLimit = parseFloat(e.target.value);
    $('skyMagVal').textContent = state.skyMagLimit.toFixed(1);
    redraw();
  });

  $('resetViewBtn').addEventListener('click', focusCameraOnActiveSlot);
  $('searchBtn').addEventListener('click', startSearch);
  $('stopBtn').addEventListener('click', stopSearch);
  $('closeResultsBtn').addEventListener('click', () => setResultsPanelOpen(false));
  $('reopenResultsBtn').addEventListener('click', () => setResultsPanelOpen(true));
  $('fly3dBtn').addEventListener('click', runFly3DOnCurrent);
  $('previewPosterBtn').addEventListener('click', openPosterPreview);
  $('posterBtn').addEventListener('click', exportPosterPng);
  $('modalDownloadBtn').addEventListener('click', exportPosterPng);
  document.querySelectorAll('.ratio-toggle button').forEach((btn) => {
    btn.addEventListener('click', () => setPosterRatio(btn.dataset.ratio));
  });
  $('closePosterModal').addEventListener('click', () => $('posterModal').classList.remove('open'));
  $('posterModal').addEventListener('click', (e) => {
    if (e.target === $('posterModal')) $('posterModal').classList.remove('open');
  });
  $('shareBtn').addEventListener('click', copyPermalink);

  // Keep inline info popovers cleanly aligned inside the sidebar regardless of line wrap
  document.querySelectorAll('.info-term').forEach((term) => {
    const pop = term.querySelector('.info-popover');
    if (!pop) return;
    const alignPopover = () => {
      const box = term.closest('.disclaimer-box') || term.closest('.sidebar');
      if (!box) return;
      const br = box.getBoundingClientRect();
      const tr = term.getBoundingClientRect();
      pop.style.left = `${Math.round(br.left - tr.left)}px`;
      pop.style.width = `${Math.round(br.width)}px`;
    };
    term.addEventListener('mouseenter', alignPopover);
    term.addEventListener('focusin', alignPopover);
  });

  $('dualTabs').querySelectorAll('button').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!state.current || !state.current.w2) return;
      const tab = btn.dataset.tab;
      state.current.viewTab = tab;
      focusCameraOnActiveSlot(true);
      syncUrlState();
    });
  });

  $('offscreenPointer').addEventListener('click', (e) => {
    const tab = e.currentTarget.dataset.targetTab;
    if (!state.current || !state.current.w2 || !tab) return;
    state.current.viewTab = tab;
    focusCameraOnActiveSlot(true);
    syncUrlState();
  });

  $('skyRadar').addEventListener('click', () => {
    if (!state.current || !state.current.w2) return;
    state.current.viewTab = state.current.viewTab === 'w1' ? 'w2' : 'w1';
    focusCameraOnActiveSlot(true);
    syncUrlState();
  });

  window.addEventListener('hashchange', () => {
    loadFromHashIfAny();
  });

  setupCanvasInteraction();
  window.addEventListener('resize', redraw);
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => redraw()).observe($('canvasWrap'));
  }

  $('catalogSelect').addEventListener('change', (e) => {
    const mode = e.target.value;
    if (mode === 'deep') {
      const ts = $('threadsSlider');
      if (parseInt(ts.value, 10) > 4) {
        ts.value = '3';
        ts.dispatchEvent(new Event('input'));
      }
    }
    initCatalogAndWorkers(mode);
  });

  // 1. Load Instant Hall of Fame first (0ms wait, zero CPU fan!, bypass browser cache)
  const hofRes = await fetch('hall_of_fame.json?v=5', { cache: 'no-store' });
  state.hof = await hofRes.json();
  // Enable Search button right away so hidden hot-searches (like LAIA) work even before WASM finishes booting!
  $('searchBtn').disabled = false;
  const hofList = $('hofList');
  hofList.innerHTML = '';
  const visibleHof = state.hof.filter((p) => !p.hidden);
  for (const p of visibleHof) {
    const btn = document.createElement('button');
    btn.className = 'hof-btn';
    btn.dataset.id = p.id;
    btn.innerHTML = `
      <div class="hof-top">
        <span class="hof-word">${p.word}</span>
        <span class="hof-star">${p.star_name}</span>
      </div>
      <div class="hof-meta">${p.badge}</div>
    `;
    btn.onclick = () => loadHofPreset(p);
    hofList.appendChild(btn);
  }
  const hashParams = (location.hash && location.hash.length > 1)
    ? new URLSearchParams(location.hash.slice(1))
    : null;
  let initialCatalog = 'web';
  if (hashParams && hashParams.get('cat') === 'deep') {
    initialCatalog = 'deep';
    $('catalogSelect').value = 'deep';
  }

  let loadedFromHash = false;
  if (hashParams && hashParams.has('preset')) {
    loadedFromHash = await loadFromHashIfAny();
  } else if (hashParams && hashParams.has('pos') && hashParams.has('w')) {
    // Pre-fill inputs immediately; full sky restores as soon as WASM worker finishes indexing
    applyHashUiParams(hashParams);
    const w1 = normalizeWord(hashParams.get('w'));
    const w2 = hashParams.has('w2') ? normalizeWord(hashParams.get('w2')) : '';
    $('word1Input').value = w1;
    $('w1Len').textContent = `${Array.from(w1).length}/8`;
    $('word2Input').value = w2;
    const initOverride = getDisplayTitleOverride();
    const initLabel = initOverride === null ? w1 : initOverride;
    $('viewTitle').textContent = initLabel ? `${initLabel} — Restoring shared star…` : 'Restoring shared star…';
    loadedFromHash = true;
  }

  if (!loadedFromHash && visibleHof.length) {
    const cycleIds = ['42-gaia', 'wtf-gaia-2675', 'lol-gaia'];
    const cyclePool = cycleIds.map((id) => visibleHof.find((p) => p.id === id)).filter(Boolean);
    let initial = visibleHof[0];
    if (cyclePool.length) {
      let idx = 0;
      try {
        idx = parseInt(localStorage.getItem('fcuk_landing_idx') || '0', 10) || 0;
        localStorage.setItem('fcuk_landing_idx', String((idx + 1) % cyclePool.length));
      } catch (_) {
        idx = Math.floor(Math.random() * cyclePool.length);
      }
      initial = cyclePool[idx % cyclePool.length];
    }
    loadHofPreset(initial, { skipUrlSync: true });
    $('word1Input').value = initial.word;
    $('w1Len').textContent = `${Array.from(initial.word).length}/8`;
  }

  // 2. Load binary star catalog & WASM worker in background
  initCatalogAndWorkers(initialCatalog);
}

boot();
