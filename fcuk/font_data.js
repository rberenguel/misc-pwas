// Shared geometric constellation stick-font (A-Z, 0-9) for both the WASM search workers
// and the interactive Stellarium-style canvas overlay!

export function glyphStrokes(ch) {
  const w = 0.62;
  const hw = w * 0.5;
  switch (ch) {
    case 'A': return [w, [[[0, -0.5], [0.14, -0.05], [hw, 0.5], [w - 0.14, -0.05], [w, -0.5]], [[0.14, -0.05], [w - 0.14, -0.05]]]];
    case 'B': return [w, [[[0, -0.5], [0, 0.02], [0, 0.5]], [[0, 0.5], [0.50, 0.5], [0.56, 0.24], [0, 0.02]], [[0, 0.02], [0.60, -0.24], [0.48, -0.5], [0, -0.5]]]];
    case 'C': return [w, [[[w, 0.38], [0.20, 0.50], [0.0, 0.0], [0.20, -0.50], [w, -0.38]]]];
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
    case 'V': return [w, [[[0, 0.5], [0.15, 0], [hw, -0.5], [w - 0.15, 0], [w, 0.5]]]];
    case 'W': return [0.82, [[[0, 0.5], [0.205, -0.5], [0.41, 0.12], [0.615, -0.5], [0.82, 0.5]]]];
    case 'X': return [w, [[[0, 0.5], [hw, 0], [w, -0.5]], [[0, -0.5], [hw, 0], [w, 0.5]]]];
    case 'Y': return [w, [[[0, 0.5], [hw, 0], [w, 0.5]], [[hw, 0], [hw, -0.5]]]];
    case 'Z': return [w, [[[0, 0.5], [w, 0.5], [hw, 0], [0, -0.5], [w, -0.5]]]];
    case '0': return [w, [[[hw, 0.5], [0, 0.25], [0, -0.25], [hw, -0.5], [w, -0.25], [w, 0.25], [hw, 0.5]]]];
    case '1': return [0.36, [[[0.04, 0.34], [0.20, 0.5], [0.20, -0.5]], [[0, -0.5], [0.36, -0.5]]]];
    case '2': return [w, [[[0, 0.34], [hw, 0.5], [w, 0.28], [0, -0.5], [w, -0.5]]]];
    case '3': return [w, [[[0, 0.42], [w, 0.42], [0.28, 0.02], [w, -0.36], [0, -0.44]]]];
    case '4': return [w, [[[0.48, -0.5], [0.48, 0.5], [0, -0.14], [w, -0.14]]]];
    case '5': return [w, [[[w, 0.5], [0, 0.5], [0, 0.06], [w, -0.16], [0.38, -0.5], [0, -0.42]]]];
    case '6': return [w, [[[w, 0.44], [0.14, 0.44], [0, 0], [0, -0.42], [w, -0.42], [w, 0], [0, 0]]]];
    case '7': return [w, [[[0, 0.5], [w, 0.5], [0.38, 0], [0.18, -0.5]]]];
    case '8': return [w, [[[hw, 0.02], [0.04, 0.34], [hw, 0.5], [w - 0.04, 0.34], [hw, 0.02], [0.04, -0.34], [hw, -0.5], [w - 0.04, -0.34], [hw, 0.02]]]];
    case '9': return [w, [[[0, -0.44], [w, -0.44], [w, 0.02], [w, 0.48], [0, 0.48], [0, 0.02], [w, 0.02]]]];
    case '♥': return [0.72, [[[0.36, -0.50], [0.00, 0.14], [0.16, 0.48], [0.36, 0.24], [0.56, 0.48], [0.72, 0.14], [0.36, -0.50]]]];
    default: return [0.40, []];
  }
}

export function normalizeWord(rawWord) {
  return (rawWord || '')
    .trim()
    .toUpperCase()
    .replace(/<3/g, '♥')
    .replace(/[❤♡]/g, '♥')
    .replace(/[^A-Z0-9 ♥]/g, '')
    .slice(0, 8);
}

export function buildWordLayout(rawWord) {
  const word = normalizeWord(rawWord);
  const gap = 0.32;
  const raw = [];
  let cursor = 0;
  for (const ch of word) {
    if (ch === ' ') { cursor += 0.45; continue; }
    const [gw, strokes] = glyphStrokes(ch);
    if (!strokes.length) continue;
    if (raw.length) cursor += gap;
    raw.push({ ch, x0: cursor, strokes });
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
    const strokes = [];
    const keypoints = [];
    for (const poly of item.strokes) {
      const shifted = poly.map(([x, y]) => [x + item.x0 + shift, y]);
      for (const [x, y] of shifted) {
        if (x < xmin) xmin = x;
        if (x > xmax) xmax = x;
        if (y < ymin) ymin = y;
        if (y > ymax) ymax = y;
        if (!keypoints.some(([kx, ky]) => (kx - x) ** 2 + (ky - y) ** 2 < 0.02)) {
          keypoints.push([x, y]);
          kpsFlat.push(x, y, li);
        }
      }
      for (let i = 0; i + 1 < shifted.length; i++) {
        segsFlat.push(shifted[i][0], shifted[i][1], shifted[i + 1][0], shifted[i + 1][1], li);
      }
      strokes.push(shifted);
    }
    lbounds.push(xmin, xmax, ymin, ymax);
    letters.push({ ch: item.ch, xmin, xmax, ymin, ymax, strokes, keypoints });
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
