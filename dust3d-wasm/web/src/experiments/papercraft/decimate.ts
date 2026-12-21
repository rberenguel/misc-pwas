// Isolated experimental module: Quadric Error Metric (QEM) Mesh Simplification
// Garland & Heckbert (1997) adapted for low-poly papercraft generation.

export interface IndexedMesh {
  vertices: [number, number, number][];
  faces: [number, number, number][];
  faceColors: [number, number, number][]; // 0..1 RGB per face
}

type Mat4Sym = Float64Array; // 10 unique entries of symmetric 4x4: [00,01,02,03, 11,12,13, 22,23, 33]

function createQuadric(): Mat4Sym {
  return new Float64Array(10);
}

function addPlaneQuadric(q: Mat4Sym, a: number, b: number, c: number, d: number) {
  q[0] += a * a;
  q[1] += a * b;
  q[2] += a * c;
  q[3] += a * d;
  q[4] += b * b;
  q[5] += b * c;
  q[6] += b * d;
  q[7] += c * c;
  q[8] += c * d;
  q[9] += d * d;
}

function addQuadricInto(dst: Mat4Sym, src: Mat4Sym) {
  for (let i = 0; i < 10; i++) dst[i] += src[i];
}

function evalQuadric(q: Mat4Sym, x: number, y: number, z: number): number {
  return (
    q[0] * x * x +
    2 * q[1] * x * y +
    2 * q[2] * x * z +
    2 * q[3] * x +
    q[4] * y * y +
    2 * q[5] * y * z +
    2 * q[6] * y +
    q[7] * z * z +
    2 * q[8] * z +
    q[9]
  );
}

function solveOptimalPoint(
  q: Mat4Sym,
  p1: [number, number, number],
  p2: [number, number, number]
): { pos: [number, number, number]; cost: number } {
  // Solve 3x3 linear system A * x = -b
  const a00 = q[0], a01 = q[1], a02 = q[2];
  const a11 = q[4], a12 = q[5];
  const a22 = q[7];
  const b0 = -q[3], b1 = -q[6], b2 = -q[8];

  const det =
    a00 * (a11 * a22 - a12 * a12) -
    a01 * (a01 * a22 - a12 * a02) +
    a02 * (a01 * a12 - a11 * a02);

  if (Math.abs(det) > 1e-10) {
    const invDet = 1 / det;
    const x =
      (b0 * (a11 * a22 - a12 * a12) -
        a01 * (b1 * a22 - a12 * b2) +
        a02 * (b1 * a12 - a11 * b2)) *
      invDet;
    const y =
      (a00 * (b1 * a22 - a12 * b2) -
        b0 * (a01 * a22 - a12 * a02) +
        a02 * (a01 * b2 - b1 * a02)) *
      invDet;
    const z =
      (a00 * (a11 * b2 - b1 * a12) -
        a01 * (a01 * b2 - b1 * a02) +
        b0 * (a01 * a12 - a11 * a02)) *
      invDet;

    // Guard against ill-conditioned spikes far outside the edge segment
    const mx = (p1[0] + p2[0]) * 0.5;
    const my = (p1[1] + p2[1]) * 0.5;
    const mz = (p1[2] + p2[2]) * 0.5;
    const edgeLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]);
    const distFromMid = Math.hypot(x - mx, y - my, z - mz);
    if (isFinite(x) && isFinite(y) && isFinite(z) && distFromMid <= Math.max(edgeLen * 1.5, 0.05)) {
      return { pos: [x, y, z], cost: Math.max(0, evalQuadric(q, x, y, z)) };
    }
  }

  // Fallback: best of endpoints or midpoint
  const mid: [number, number, number] = [
    (p1[0] + p2[0]) * 0.5,
    (p1[1] + p2[1]) * 0.5,
    (p1[2] + p2[2]) * 0.5,
  ];
  const c1 = Math.max(0, evalQuadric(q, p1[0], p1[1], p1[2]));
  const c2 = Math.max(0, evalQuadric(q, p2[0], p2[1], p2[2]));
  const cm = Math.max(0, evalQuadric(q, mid[0], mid[1], mid[2]));
  if (cm <= c1 && cm <= c2) return { pos: mid, cost: cm };
  if (c1 <= c2) return { pos: [p1[0], p1[1], p1[2]], cost: c1 };
  return { pos: [p2[0], p2[1], p2[2]], cost: c2 };
}

interface HeapItem {
  v1: number;
  v2: number;
  cost: number;
  pos: [number, number, number];
  ver1: number;
  ver2: number;
}

class MinHeap {
  private data: HeapItem[] = [];
  get size() {
    return this.data.length;
  }
  push(item: HeapItem) {
    this.data.push(item);
    let i = this.data.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.data[p].cost <= this.data[i].cost) break;
      const tmp = this.data[p];
      this.data[p] = this.data[i];
      this.data[i] = tmp;
      i = p;
    }
  }
  pop(): HeapItem | undefined {
    const n = this.data.length;
    if (n === 0) return undefined;
    const top = this.data[0];
    const last = this.data.pop()!;
    if (n > 1) {
      this.data[0] = last;
      let i = 0;
      while (true) {
        const l = i * 2 + 1;
        const r = l + 1;
        let smallest = i;
        if (l < this.data.length && this.data[l].cost < this.data[smallest].cost) smallest = l;
        if (r < this.data.length && this.data[r].cost < this.data[smallest].cost) smallest = r;
        if (smallest === i) break;
        const tmp = this.data[i];
        this.data[i] = this.data[smallest];
        this.data[smallest] = tmp;
        i = smallest;
      }
    }
    return top;
  }
}

function faceNormal(
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number]
): [number, number, number, number] {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz);
  if (len < 1e-12) return [0, 0, 0, 0];
  return [nx / len, ny / len, nz / len, len * 0.5];
}

export function weldSoupToIndexed(
  positions: Float32Array,
  colors: Float32Array
): IndexedMesh {
  const triCount = Math.floor(positions.length / 9);
  const vertMap = new Map<string, number>();
  const vertices: [number, number, number][] = [];
  const faces: [number, number, number][] = [];
  const faceColors: [number, number, number][] = [];

  const getVert = (x: number, y: number, z: number): number => {
    const key = `${Math.round(x * 10000)},${Math.round(y * 10000)},${Math.round(z * 10000)}`;
    const existing = vertMap.get(key);
    if (existing !== undefined) return existing;
    const idx = vertices.length;
    vertices.push([x, y, z]);
    vertMap.set(key, idx);
    return idx;
  };

  for (let t = 0; t < triCount; t++) {
    const base = t * 9;
    const i0 = getVert(positions[base], positions[base + 1], positions[base + 2]);
    const i1 = getVert(positions[base + 3], positions[base + 4], positions[base + 5]);
    const i2 = getVert(positions[base + 6], positions[base + 7], positions[base + 8]);
    if (i0 === i1 || i1 === i2 || i2 === i0) continue;
    const [, , , area] = faceNormal(vertices[i0], vertices[i1], vertices[i2]);
    if (area < 1e-9) continue;
    faces.push([i0, i1, i2]);
    if (colors.length >= base + 9) {
      faceColors.push([
        (colors[base] + colors[base + 3] + colors[base + 6]) / 3,
        (colors[base + 1] + colors[base + 4] + colors[base + 7]) / 3,
        (colors[base + 2] + colors[base + 5] + colors[base + 8]) / 3,
      ]);
    } else {
      faceColors.push([0.85, 0.85, 0.85]);
    }
  }

  return { vertices, faces, faceColors };
}

export function decimateMeshQEM(
  positions: Float32Array,
  colors: Float32Array,
  targetFaceCount: number
): IndexedMesh {
  const mesh = weldSoupToIndexed(positions, colors);
  const V = mesh.vertices.length;
  const F = mesh.faces.length;
  if (F <= targetFaceCount || targetFaceCount < 4) {
    return mesh;
  }

  const verts = mesh.vertices.map((p): [number, number, number] => [p[0], p[1], p[2]]);
  const aliveVert = new Uint8Array(V).fill(1);
  const vertVersion = new Int32Array(V);
  const vertFaces: Set<number>[] = Array.from({ length: V }, () => new Set<number>());
  const quadrics: Mat4Sym[] = Array.from({ length: V }, () => createQuadric());

  const faces = mesh.faces.map((f): [number, number, number] => [f[0], f[1], f[2]]);
  const fColors = mesh.faceColors;
  const aliveFace = new Uint8Array(F).fill(1);
  let activeFaceCount = F;

  // Build adjacency and initial vertex quadrics
  for (let fi = 0; fi < F; fi++) {
    const [a, b, c] = faces[fi];
    vertFaces[a].add(fi);
    vertFaces[b].add(fi);
    vertFaces[c].add(fi);
    const [nx, ny, nz, area] = faceNormal(verts[a], verts[b], verts[c]);
    if (area > 1e-10) {
      const d = -(nx * verts[a][0] + ny * verts[a][1] + nz * verts[a][2]);
      addPlaneQuadric(quadrics[a], nx, ny, nz, d);
      addPlaneQuadric(quadrics[b], nx, ny, nz, d);
      addPlaneQuadric(quadrics[c], nx, ny, nz, d);
    }
  }

  // Penalize boundary edges slightly so open boundaries keep their silhouette
  const edgeFaceCount = new Map<string, number>();
  const edgeKey = (u: number, v: number) => (u < v ? `${u}_${v}` : `${v}_${u}`);
  for (let fi = 0; fi < F; fi++) {
    const [a, b, c] = faces[fi];
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const k = edgeKey(u, v);
      edgeFaceCount.set(k, (edgeFaceCount.get(k) ?? 0) + 1);
    }
  }
  for (let fi = 0; fi < F; fi++) {
    const [a, b, c] = faces[fi];
    const [nx, ny, nz, area] = faceNormal(verts[a], verts[b], verts[c]);
    if (area <= 1e-10) continue;
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      if (edgeFaceCount.get(edgeKey(u, v)) === 1) {
        const ex = verts[v][0] - verts[u][0];
        const ey = verts[v][1] - verts[u][1];
        const ez = verts[v][2] - verts[u][2];
        let bx = ey * nz - ez * ny;
        let by = ez * nx - ex * nz;
        let bz = ex * ny - ey * nx;
        const bl = Math.hypot(bx, by, bz);
        if (bl > 1e-10) {
          bx /= bl; by /= bl; bz /= bl;
          const bd = -(bx * verts[u][0] + by * verts[u][1] + bz * verts[u][2]);
          const w = 10.0;
          addPlaneQuadric(quadrics[u], bx * w, by * w, bz * w, bd * w);
          addPlaneQuadric(quadrics[v], bx * w, by * w, bz * w, bd * w);
        }
      }
    }
  }

  const heap = new MinHeap();
  const qSum = createQuadric();

  const pushEdge = (u: number, v: number) => {
    if (u === v || !aliveVert[u] || !aliveVert[v]) return;
    const a = u < v ? u : v;
    const b = u < v ? v : u;
    for (let i = 0; i < 10; i++) qSum[i] = quadrics[a][i] + quadrics[b][i];
    const { pos, cost } = solveOptimalPoint(qSum, verts[a], verts[b]);
    // Slight preference for collapsing shorter edges when cost ties (cleaner papercraft triangles)
    const len = Math.hypot(
      verts[b][0] - verts[a][0],
      verts[b][1] - verts[a][1],
      verts[b][2] - verts[a][2]
    );
    heap.push({
      v1: a,
      v2: b,
      cost: cost + len * len * 1e-5,
      pos,
      ver1: vertVersion[a],
      ver2: vertVersion[b],
    });
  };

  // Seed heap with all unique edges
  const seenEdges = new Set<string>();
  for (let fi = 0; fi < F; fi++) {
    const [a, b, c] = faces[fi];
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const k = edgeKey(u, v);
      if (!seenEdges.has(k)) {
        seenEdges.add(k);
        pushEdge(u, v);
      }
    }
  }

  // Check if moving v1 & v2 -> newPos flips any surviving adjacent triangle normal
  const wouldFlipNormals = (v1: number, v2: number, newPos: [number, number, number]): boolean => {
    const checkSet = (fSet: Set<number>, movingV: number) => {
      for (const fi of fSet) {
        if (!aliveFace[fi]) continue;
        const [a, b, c] = faces[fi];
        if ((a === v1 || b === v1 || c === v1) && (a === v2 || b === v2 || c === v2)) {
          continue; // this face will be collapsed away
        }
        const [onx, ony, onz, oArea] = faceNormal(verts[a], verts[b], verts[c]);
        if (oArea < 1e-10) continue;
        const pa = a === movingV ? newPos : verts[a];
        const pb = b === movingV ? newPos : verts[b];
        const pc = c === movingV ? newPos : verts[c];
        const [nnx, nny, nnz, nArea] = faceNormal(pa, pb, pc);
        if (nArea < 1e-10) return true;
        if (onx * nnx + ony * nny + onz * nnz < 0.2) return true;
      }
      return false;
    };
    return checkSet(vertFaces[v1], v1) || checkSet(vertFaces[v2], v2);
  };

  let maxIters = F * 12;
  while (activeFaceCount > targetFaceCount && heap.size > 0 && maxIters-- > 0) {
    const item = heap.pop()!;
    const { v1, v2, pos, ver1, ver2 } = item;
    if (!aliveVert[v1] || !aliveVert[v2]) continue;
    if (vertVersion[v1] !== ver1 || vertVersion[v2] !== ver2) continue;

    // Verify edge still exists in at least one alive face
    let sharedFaces = 0;
    for (const fi of vertFaces[v1]) {
      if (aliveFace[fi] && vertFaces[v2].has(fi)) sharedFaces++;
    }
    if (sharedFaces === 0) continue;

    if (wouldFlipNormals(v1, v2, pos)) continue;

    // Collapse v2 -> v1
    verts[v1] = pos;
    addQuadricInto(quadrics[v1], quadrics[v2]);
    aliveVert[v2] = 0;
    vertVersion[v1]++;

    const affectedFaces = Array.from(vertFaces[v2]);
    for (const fi of affectedFaces) {
      if (!aliveFace[fi]) continue;
      const f = faces[fi];
      if (f[0] === v1 || f[1] === v1 || f[2] === v1) {
        // Degenerate face: delete it
        aliveFace[fi] = 0;
        activeFaceCount--;
        vertFaces[f[0]].delete(fi);
        vertFaces[f[1]].delete(fi);
        vertFaces[f[2]].delete(fi);
      } else {
        if (f[0] === v2) f[0] = v1;
        if (f[1] === v2) f[1] = v1;
        if (f[2] === v2) f[2] = v1;
        vertFaces[v1].add(fi);
      }
    }
    vertFaces[v2].clear();

    // Push updated edges incident to v1
    const neighbors = new Set<number>();
    for (const fi of vertFaces[v1]) {
      if (!aliveFace[fi]) continue;
      const [a, b, c] = faces[fi];
      if (a !== v1) neighbors.add(a);
      if (b !== v1) neighbors.add(b);
      if (c !== v1) neighbors.add(c);
    }
    for (const nb of neighbors) {
      pushEdge(v1, nb);
    }
  }

  // Compact surviving vertices & faces
  const remap = new Int32Array(V).fill(-1);
  const outVerts: [number, number, number][] = [];
  const outFaces: [number, number, number][] = [];
  const outColors: [number, number, number][] = [];

  for (let fi = 0; fi < F; fi++) {
    if (!aliveFace[fi]) continue;
    const [a, b, c] = faces[fi];
    if (a === b || b === c || c === a) continue;
    const [, , , area] = faceNormal(verts[a], verts[b], verts[c]);
    if (area < 1e-9) continue;
    const mapV = (vi: number) => {
      if (remap[vi] >= 0) return remap[vi];
      const ni = outVerts.length;
      remap[vi] = ni;
      outVerts.push(verts[vi]);
      return ni;
    };
    outFaces.push([mapV(a), mapV(b), mapV(c)]);
    outColors.push(fColors[fi]);
  }

  return { vertices: outVerts, faces: outFaces, faceColors: outColors };
}
