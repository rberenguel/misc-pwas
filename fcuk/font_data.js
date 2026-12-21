// Shared geometric constellation stick-font (A-Z, 0-9) for both the WASM search workers
// and the interactive Stellarium-style canvas overlay!

export function glyphStrokes(ch) {
  const w = 0.62;
  const hw = w * 0.5;
  switch (ch) {
    case 'A': return [w, [[[0, -0.5], [0.14, -0.05], [hw, 0.5], [w - 0.14, -0.05], [w, -0.5]], [[0.14, -0.05], [w - 0.14, -0.05]]]];
    case 'B': return [w, [[[0, -0.5], [0, 0.02], [0, 0.5]], [[0, 0.5], [0.50, 0.5], [0.56, 0.24], [0, 0.02]], [[0, 0.02], [0.60, -0.24], [0.48, -0.5], [0, -0.5]]]];
    case 'C': return [w, [[[w, 0.34], [0.14, 0.44], [0.06, -0.42], [w, -0.34]]]];
    case 'D': return [w, [[[0, -0.5], [0, 0.5], [0.46, 0.44], [w, 0.0], [0.46, -0.44], [0, -0.5]]]];
    case 'E': return [w, [[[w, 0.5], [0, 0.5], [0, 0.02], [0, -0.5], [w, -0.5]], [[0, 0.02], [0.48, 0.02]]]];
    case 'F': return [w, [[[0, -0.5], [0, 0.04], [0, 0.5], [w, 0.5]], [[0, 0.04], [0.48, 0.04]]]];
    case 'G': return [w, [[[w, 0.38], [0.22, 0.50], [0, 0.0], [0.22, -0.50], [w, -0.38], [w, 0.0], [0.36, 0.0]]]];
    case 'H': return [w, [[[0, -0.5], [0, 0], [0, 0.5]], [[w, -0.5], [w, 0], [w, 0.5]], [[0, 0], [w, 0]]]];
    case 'I': return [0.20, [[[0.10, -0.5], [0.10, 0.0], [0.10, 0.5]]]];
    case 'J': return [w, [[[0.14, 0.5], [w, 0.5], [w, -0.25], [0.36, -0.5], [0, -0.26]]]];
    case 'K': return [w, [[[0, -0.5], [0, 0], [0, 0.5]], [[w, 0.5], [0, 0], [w, -0.5]]]];
    case 'L': return [w, [[[0, 0.5], [0, 0], [0, -0.5], [w, -0.5]]]];
    case 'M': return [0.76, [[[0, -0.5], [0, 0.5], [0.38, -0.08], [0.76, 0.5], [0.76, -0.5]]]];
    case 'N': return [w, [[[0, -0.5], [0, 0.5], [w, -0.5], [w, 0.5]]]];
    case 'O': return [w, [[[hw, 0.5], [0, 0.25], [0, -0.25], [hw, -0.5], [w, -0.25], [w, 0.25], [hw, 0.5]]]];
    case 'P': return [w, [[[0, -0.5], [0, 0], [0, 0.5]], [[0, 0.5], [0.50, 0.5], [w, 0.25], [0.48, 0], [0, 0]]]];
    case 'Q': return [w, [[[hw, 0.5], [0, 0.25], [0, -0.25], [hw, -0.5], [w, -0.25], [w, 0.25], [hw, 0.5]], [[0.38, -0.22], [w + 0.04, -0.52]]]];
    case 'R': return [w, [[[0, -0.5], [0, 0], [0, 0.5]], [[0, 0.5], [0.50, 0.5], [w, 0.25], [0.34, 0], [0, 0]], [[0.34, 0], [w, -0.5]]]];
    case 'S': return [w, [[[w, 0.40], [0.20, 0.50], [0, 0.20], [hw, 0], [w, -0.22], [0.42, -0.50], [0, -0.38]]]];
    case 'T': return [w, [[[0, 0.5], [hw, 0.5], [w, 0.5]], [[hw, 0.5], [hw, 0], [hw, -0.5]]]];
    case 'U': return [w, [[[0, 0.5], [0.02, -0.22], [hw, -0.50], [w - 0.02, -0.22], [w, 0.5]]]];
    case 'V': return [w, [[[0, 0.5], [hw, -0.5], [w, 0.5]]]];
    case 'W': return [0.82, [[[0, 0.5], [0.205, -0.5], [0.41, 0.12], [0.615, -0.5], [0.82, 0.5]]]];
    case 'X': return [w, [[[0, 0.5], [hw, 0], [w, -0.5]], [[0, -0.5], [hw, 0], [w, 0.5]]]];
    case 'Y': return [w, [[[0, 0.5], [hw, 0], [w, 0.5]], [[hw, 0], [hw, -0.5]]]];
    case 'Z': return [w, [[[0, 0.5], [w, 0.5], [0, -0.5], [w, -0.5]]]];
    case '0': return [w, [[[hw, 0.5], [0, 0.25], [0, -0.25], [hw, -0.5], [w, -0.25], [w, 0.25], [hw, 0.5]]]];
    case '1': return [0.38, [[[0.06, 0.32], [0.24, 0.5], [0.24, 0], [0.24, -0.5]]]];
    case '2': return [w, [[[0, 0.34], [hw, 0.5], [w, 0.28], [0, -0.5], [w, -0.5]]]];
    case '3': return [w, [[[0, 0.42], [w, 0.42], [0.28, 0.02], [w, -0.36], [0, -0.44]]]];
    case '4': return [w, [[[0, 0.5], [0, -0.06], [w, -0.06]], [[w, 0.5], [w, -0.06], [w, -0.5]]]];
    case '5': return [w, [[[w, 0.5], [0, 0.5], [0, 0.06], [w, -0.16], [0.38, -0.5], [0, -0.42]]]];
    case '6': return [w, [[[w, 0.44], [0.14, 0.44], [0, 0], [0, -0.42], [w, -0.42], [w, 0], [0, 0]]]];
    case '7': return [w, [[[0, 0.5], [w, 0.5], [0.38, 0], [0.18, -0.5]]]];
    case '8': return [w, [[[0, 0.5], [w, 0.5], [w, 0], [w, -0.5], [0, -0.5], [0, 0], [0, 0.5]], [[0, 0], [w, 0]]]];
    case '9': return [w, [[[0, -0.44], [w, -0.44], [w, 0.02], [w, 0.48], [0, 0.48], [0, 0.02], [w, 0.02]]]];
    case '♥': return [0.72, [[[0.36, -0.50], [0.00, 0.14], [0.16, 0.48], [0.36, 0.24], [0.56, 0.48], [0.72, 0.14], [0.36, -0.50]]]];
    case '🤘': return [0.72, [[[0.02, 0.50], [0.06, 0.00], [0.14, -0.50], [0.58, -0.50], [0.66, 0.00], [0.70, 0.50]], [[0.06, 0.00], [0.36, 0.08], [0.66, 0.00]]]];
    default: return [0.40, []];
  }
}

export function glyphVariants(ch) {
  const w = 0.62;
  const hw = w * 0.5;
  const [gw, primary] = glyphStrokes(ch);
  if (!primary.length) return [gw, []];
  const vars = [primary];
  if (ch === 'A') {
    vars.push([[[0, -0.5], [0.11, -0.20], [hw, 0.5], [w - 0.11, -0.20], [w, -0.5]], [[0.11, -0.20], [w - 0.11, -0.20]]]);
    vars.push([[[0, -0.5], [0.18, 0.08], [hw, 0.5], [w - 0.18, 0.08], [w, -0.5]], [[0.18, 0.08], [w - 0.18, 0.08]]]);
  } else if (ch === 'C') {
    vars.push([[[w, 0.38], [0.20, 0.50], [0, 0], [0.20, -0.50], [w, -0.38]]]);
  } else if (ch === 'D') {
    vars.push([[[0, -0.5], [0, 0], [0, 0.5], [w, 0.24], [w, -0.24], [0, -0.5]]]);
  } else if (ch === 'E') {
    vars.push([[[w, 0.5], [0, 0.5], [0, 0], [0, -0.5], [w, -0.5]], [[0, 0], [w, 0]]]);
  } else if (ch === 'F') {
    vars.push([[[0, -0.5], [0, -0.10], [0, 0.5], [w, 0.5]], [[0, -0.10], [0.52, -0.10]]]);
  } else if (ch === 'G') {
    vars.push([[[w, 0.44], [0, 0.44], [0, -0.44], [w, -0.44], [w, 0], [0.30, 0]]]);
  } else if (ch === 'I') {
    vars.push([[[0.10, -0.5], [0.10, 0.5]], [[-0.08, 0.5], [0.28, 0.5]], [[-0.08, -0.5], [0.28, -0.5]]]);
  } else if (ch === 'J') {
    vars.push([[[0, 0.5], [w, 0.5], [0.48, -0.26], [0.26, -0.5], [0, -0.24]]]);
  } else if (ch === 'K') {
    vars.push([[[0, -0.5], [0, -0.06], [0, 0.5]], [[w, 0.46], [0, -0.06], [w, -0.5]]]);
  } else if (ch === 'L') {
    vars.push([[[0, 0.5], [0, 0.04], [0, -0.5], [w + 0.08, -0.5]]]);
  } else if (ch === 'M') {
    vars.push([[[-0.04, -0.5], [0.06, 0.5], [0.38, -0.34], [0.70, 0.5], [0.80, -0.5]]]);
    vars.push([[[0, -0.5], [0, 0.5], [0.38, 0.14], [0.76, 0.5], [0.76, -0.5]]]);
  } else if (ch === 'N') {
    vars.push([[[0, -0.5], [0, 0.5], [hw, 0], [w, -0.5], [w, 0.5]]]);
  } else if (ch === 'O') {
    vars.push([[[hw, 0.5], [0, 0.14], [0.14, -0.5], [w - 0.14, -0.5], [w, 0.14], [hw, 0.5]]]);
  } else if (ch === 'P') {
    vars.push([[[0, -0.5], [0, 0], [0, 0.5]], [[0, 0.5], [w, 0.44], [w, 0.04], [0, 0]]]);
  } else if (ch === 'Q') {
    vars.push([[[hw, 0.5], [0, 0.14], [0.14, -0.5], [w - 0.14, -0.5], [w, 0.14], [hw, 0.5]], [[0.36, -0.22], [w + 0.06, -0.52]]]);
  } else if (ch === 'R') {
    vars.push([[[0, -0.5], [0, 0], [0, 0.5]], [[0, 0.5], [w, 0.44], [w, 0.06], [0, 0]], [[0, 0], [w, -0.5]]]);
  } else if (ch === 'S') {
    vars.push([[[w, 0.48], [0, 0.48], [0, 0.04], [w, -0.04], [w, -0.48], [0, -0.48]]]);
  } else if (ch === 'T') {
    vars.push([[[-0.06, 0.5], [hw, 0.5], [w + 0.06, 0.5]], [[hw, 0.5], [hw, 0], [hw, -0.5]]]);
  } else if (ch === 'U') {
    vars.push([[[-0.04, 0.50], [0.02, -0.36], [hw, -0.50], [w - 0.02, -0.36], [w + 0.04, 0.50]]]);
  } else if (ch === 'W') {
    vars.push([[[0, 0.5], [0.205, -0.5], [0.41, 0.36], [0.615, -0.5], [0.82, 0.5]]]);
    vars.push([[[-0.04, 0.5], [0.20, -0.5], [0.41, -0.08], [0.62, -0.5], [0.86, 0.5]]]);
  } else if (ch === 'Y') {
    vars.push([[[0, 0.5], [hw, 0.16], [w, 0.5]], [[hw, 0.16], [hw, -0.5]]]);
    vars.push([[[0, 0.5], [hw, -0.14], [w, 0.5]], [[hw, -0.14], [hw, -0.5]]]);
  } else if (ch === '♥') {
    vars.push([[[0.36, -0.50], [-0.04, 0.06], [0.14, 0.46], [0.36, 0.16], [0.58, 0.46], [0.76, 0.06], [0.36, -0.50]]]);
  } else if (ch === '1') {
    vars.push([[[0.04, 0.34], [0.20, 0.5], [0.20, -0.5]], [[0, -0.5], [0.36, -0.5]]]);
  } else if (ch === '2') {
    vars.push([[[0, 0.5], [w, 0.5], [w, 0], [0, 0], [0, -0.5], [w, -0.5]]]);
    vars.push([[[0, 0.34], [hw, 0.5], [w, 0.28], [hw, -0.10], [0, -0.5], [w, -0.5]]]);
  } else if (ch === '3') {
    vars.push([[[0, 0.5], [w, 0.5], [w, 0], [0.18, 0]], [[w, 0], [w, -0.5], [0, -0.5]]]);
  } else if (ch === '4') {
    vars.push([[[0.48, -0.5], [0.48, 0.5], [0, -0.14], [w, -0.14]]]);
    vars.push([[[0.46, -0.5], [0.46, -0.12], [0.46, 0.5], [0, -0.12], [0.46, -0.12], [w, -0.12]]]);
  } else if (ch === '8') {
    vars.push([[[hw, 0.02], [0.04, 0.34], [hw, 0.5], [w - 0.04, 0.34], [hw, 0.02], [0.04, -0.34], [hw, -0.5], [w - 0.04, -0.34], [hw, 0.02]]]);
  }
  return [gw, vars];
}

export function normalizeWord(rawWord) {
  return Array.from(
    (rawWord || '')
      .trim()
      .toUpperCase()
      .replace(/<3/g, '♥')
      .replace(/\\M\//g, '🤘')
      .replace(/[❤♡]/g, '♥')
      .replace(/[^A-Z0-9 ♥🤘]/gu, '')
  ).slice(0, 8).join('');
}

export function buildWordLayout(rawWord) {
  const word = normalizeWord(rawWord);
  const gap = 0.32;
  const raw = [];
  let cursor = 0;
  for (const ch of word) {
    if (ch === ' ') { cursor += 0.45; continue; }
    const [gw, variants] = glyphVariants(ch);
    if (!variants.length) continue;
    if (raw.length) cursor += gap;
    raw.push({ ch, x0: cursor, variants });
    cursor += gw;
  }
  const width = Math.max(cursor, 0.5);
  const shift = -width * 0.5;

  const letters = [];
  const segsFlat = [];
  const kpsFlat = [];
  const lbounds = [];

  raw.forEach((item, li) => {
    let xmin = 1e9, xmax = -1e9, ymin = 1e9, ymax = -1e9;
    const builtVars = [];
    for (const vStrokes of item.variants) {
      const strokes = [];
      const keypoints = [];
      for (const poly of vStrokes) {
        const shifted = poly.map(([x, y]) => [x + item.x0 + shift, y]);
        for (const [x, y] of shifted) {
          if (x < xmin) xmin = x;
          if (x > xmax) xmax = x;
          if (y < ymin) ymin = y;
          if (y > ymax) ymax = y;
          if (!keypoints.some(([kx, ky]) => (kx - x) ** 2 + (ky - y) ** 2 < 0.02)) {
            keypoints.push([x, y]);
          }
        }
        strokes.push(shifted);
      }
      builtVars.push({ strokes, keypoints });
    }
    const primary = builtVars[0];
    builtVars.forEach((bv, vi) => {
      const code = li * 4 + vi;
      for (const [x, y] of bv.keypoints) {
        kpsFlat.push(x, y, code);
      }
      for (const poly of bv.strokes) {
        for (let i = 0; i + 1 < poly.length; i++) {
          segsFlat.push(poly[i][0], poly[i][1], poly[i + 1][0], poly[i + 1][1], code);
        }
      }
    });
    lbounds.push(xmin, xmax, ymin, ymax);
    letters.push({
      ch: item.ch,
      xmin, xmax, ymin, ymax,
      strokes: primary.strokes,
      keypoints: primary.keypoints,
      variants: builtVars,
    });
  });

  return {
    word,
    width,
    letters,
    segsFlat: new Float32Array(segsFlat),
    nSegs: segsFlat.length / 5,
    kpsFlat: new Float32Array(kpsFlat),
    nKps: kpsFlat.length / 3,
    lbounds: new Float32Array(lbounds),
  };
}
