// Isolated experimental module: Overlap-free Papercraft Unfolder, Glue Tab Generator,
// and Multi-Page Printable Sheet Packer (Pepakura-style).

import type { IndexedMesh } from './decimate';

export type PaperSizeId = 'A4' | 'Letter' | 'A3' | 'Tabloid';

export interface PaperSizeSpec {
  id: PaperSizeId;
  label: string;
  widthMm: number;
  heightMm: number;
}

export const PAPER_SIZES: Record<PaperSizeId, PaperSizeSpec> = {
  A4: { id: 'A4', label: 'A4 (210 × 297 mm)', widthMm: 210, heightMm: 297 },
  Letter: { id: 'Letter', label: 'US Letter (216 × 279 mm)', widthMm: 215.9, heightMm: 279.4 },
  A3: { id: 'A3', label: 'A3 (297 × 420 mm)', widthMm: 297, heightMm: 420 },
  Tabloid: { id: 'Tabloid', label: 'Tabloid (279 × 432 mm)', widthMm: 279.4, heightMm: 431.8 },
};

export interface Vec2 {
  x: number;
  y: number;
}

export type FoldType = 'mountain' | 'valley' | 'flat';

export interface UnfoldedTriangle {
  faceIndex: number;
  verts3D: [number, number, number];
  pts: [Vec2, Vec2, Vec2]; // in exact millimeters
  color: [number, number, number];
}

export interface FoldEdge2D {
  a: Vec2;
  b: Vec2;
  foldType: FoldType;
  angleDeg: number;
}

export interface FoldTick2D {
  start: Vec2; // 0.8mm outside the piece along the fold ray
  end: Vec2;   // 4.0mm outside the piece along the fold ray
  labelPos: Vec2; // 5.3mm outside for tiny M / V indicator
  foldType: 'mountain' | 'valley';
}

export interface CutEdge2D {
  a: Vec2;
  b: Vec2;
  pairId: number | null; // matching glue pair number across cut seam (1, 2, 3...)
  hasTab: boolean;
  tabPoly?: [Vec2, Vec2, Vec2, Vec2]; // [a, t1, t2, b]
  faceIndex: number;
}

export interface PapercraftIsland {
  id: number; // 1-based piece number
  triangles: UnfoldedTriangle[];
  folds: FoldEdge2D[];
  foldTicks: FoldTick2D[];
  cuts: CutEdge2D[];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

export interface PlacedIsland {
  island: PapercraftIsland;
  offsetX: number; // mm on page
  offsetY: number; // mm on page
  rotated90: boolean;
  placedWidth: number;
  placedHeight: number;
}

export interface PapercraftPage {
  pageIndex: number; // 0-based
  widthMm: number;
  heightMm: number;
  marginMm: number;
  items: PlacedIsland[];
}

export interface PapercraftResult {
  mesh: IndexedMesh;
  scaleToMm: number;
  paper: PaperSizeSpec;
  marginMm: number;
  tabWidthMm: number;
  islands: PapercraftIsland[];
  pages: PapercraftPage[];
  cutSeams3D: Float32Array; // 3D line segments for highlighting cut edges in 3D preview
  totalCutPairs: number;
}

// --- 2D Geometry & Exact Triangle Overlap Helpers ---

function cross2(ax: number, ay: number, bx: number, by: number): number {
  return ax * by - ay * bx;
}

function pointInTriStrict(p: Vec2, a: Vec2, b: Vec2, c: Vec2, eps: number): boolean {
  const d1 = cross2(b.x - a.x, b.y - a.y, p.x - a.x, p.y - a.y);
  const d2 = cross2(c.x - b.x, c.y - b.y, p.x - b.x, p.y - b.y);
  const d3 = cross2(a.x - c.x, a.y - c.y, p.x - c.x, p.y - c.y);
  return (d1 > eps && d2 > eps && d3 > eps) || (d1 < -eps && d2 < -eps && d3 < -eps);
}

function segmentsProperlyIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2, eps: number): boolean {
  const rX = b.x - a.x, rY = b.y - a.y;
  const sX = d.x - c.x, sY = d.y - c.y;
  const denom = cross2(rX, rY, sX, sY);
  if (Math.abs(denom) < 1e-9) return false;
  const qpX = c.x - a.x, qpY = c.y - a.y;
  const t = cross2(qpX, qpY, sX, sY) / denom;
  const u = cross2(qpX, qpY, rX, rY) / denom;
  return t > eps && t < 1 - eps && u > eps && u < 1 - eps;
}

function trianglesOverlap2D(t1: [Vec2, Vec2, Vec2], t2: [Vec2, Vec2, Vec2]): boolean {
  // Fast AABB reject
  const minX1 = Math.min(t1[0].x, t1[1].x, t1[2].x);
  const maxX1 = Math.max(t1[0].x, t1[1].x, t1[2].x);
  const minY1 = Math.min(t1[0].y, t1[1].y, t1[2].y);
  const maxY1 = Math.max(t1[0].y, t1[1].y, t1[2].y);

  const minX2 = Math.min(t2[0].x, t2[1].x, t2[2].x);
  const maxX2 = Math.max(t2[0].x, t2[1].x, t2[2].x);
  const minY2 = Math.min(t2[0].y, t2[1].y, t2[2].y);
  const maxY2 = Math.max(t2[0].y, t2[1].y, t2[2].y);

  if (maxX1 <= minX2 + 1e-4 || maxX2 <= minX1 + 1e-4 || maxY1 <= minY2 + 1e-4 || maxY2 <= minY1 + 1e-4) {
    return false;
  }

  // Edge-edge strict intersection
  const e1: [Vec2, Vec2][] = [[t1[0], t1[1]], [t1[1], t1[2]], [t1[2], t1[0]]];
  const e2: [Vec2, Vec2][] = [[t2[0], t2[1]], [t2[1], t2[2]], [t2[2], t2[0]]];
  for (const [a, b] of e1) {
    for (const [c, d] of e2) {
      if (segmentsProperlyIntersect(a, b, c, d, 0.002)) return true;
    }
  }

  // Any vertex or centroid strictly inside the other triangle
  const c1: Vec2 = { x: (t1[0].x + t1[1].x + t1[2].x) / 3, y: (t1[0].y + t1[1].y + t1[2].y) / 3 };
  const c2: Vec2 = { x: (t2[0].x + t2[1].x + t2[2].x) / 3, y: (t2[0].y + t2[1].y + t2[2].y) / 3 };
  const areaEps = 0.005; // tight mm^2 tolerance to prevent sliver self-intersections
  if (pointInTriStrict(c1, t2[0], t2[1], t2[2], areaEps)) return true;
  if (pointInTriStrict(c2, t1[0], t1[1], t1[2], areaEps)) return true;
  for (const p of t1) if (pointInTriStrict(p, t2[0], t2[1], t2[2], areaEps)) return true;
  for (const p of t2) if (pointInTriStrict(p, t1[0], t1[1], t1[2], areaEps)) return true;

  return false;
}

function quadOverlapsTriangles(quad: [Vec2, Vec2, Vec2, Vec2], tris: UnfoldedTriangle[]): boolean {
  const q1: [Vec2, Vec2, Vec2] = [quad[0], quad[1], quad[2]];
  const q2: [Vec2, Vec2, Vec2] = [quad[0], quad[2], quad[3]];
  for (const t of tris) {
    if (trianglesOverlap2D(q1, t.pts) || trianglesOverlap2D(q2, t.pts)) return true;
  }
  return false;
}

function quadOverlapsQuads(
  quad: [Vec2, Vec2, Vec2, Vec2],
  others: [Vec2, Vec2, Vec2, Vec2][]
): boolean {
  const a1: [Vec2, Vec2, Vec2] = [quad[0], quad[1], quad[2]];
  const a2: [Vec2, Vec2, Vec2] = [quad[0], quad[2], quad[3]];
  for (const o of others) {
    const b1: [Vec2, Vec2, Vec2] = [o[0], o[1], o[2]];
    const b2: [Vec2, Vec2, Vec2] = [o[0], o[2], o[3]];
    if (
      trianglesOverlap2D(a1, b1) ||
      trianglesOverlap2D(a1, b2) ||
      trianglesOverlap2D(a2, b1) ||
      trianglesOverlap2D(a2, b2)
    ) {
      return true;
    }
    // Also check direct outer-edge crossing between the two tabs (catches touching corner crossings)
    const edgesA: [Vec2, Vec2][] = [[quad[0], quad[1]], [quad[1], quad[2]], [quad[2], quad[3]]];
    const edgesB: [Vec2, Vec2][] = [[o[0], o[1]], [o[1], o[2]], [o[2], o[3]]];
    for (const [p1, p2] of edgesA) {
      for (const [p3, p4] of edgesB) {
        if (segmentsProperlyIntersect(p1, p2, p3, p4, 0.001)) return true;
      }
    }
  }
  return false;
}

function segmentEntersGeometry(
  s0: Vec2,
  s1: Vec2,
  tris: UnfoldedTriangle[],
  tabs: [Vec2, Vec2, Vec2, Vec2][]
): boolean {
  const mid: Vec2 = { x: (s0.x + s1.x) * 0.5, y: (s0.y + s1.y) * 0.5 };
  for (const t of tris) {
    if (
      pointInTriStrict(s0, t.pts[0], t.pts[1], t.pts[2], 1e-4) ||
      pointInTriStrict(mid, t.pts[0], t.pts[1], t.pts[2], 1e-4) ||
      pointInTriStrict(s1, t.pts[0], t.pts[1], t.pts[2], 1e-4)
    ) {
      return true;
    }
    const edges: [Vec2, Vec2][] = [[t.pts[0], t.pts[1]], [t.pts[1], t.pts[2]], [t.pts[2], t.pts[0]]];
    for (const [a, b] of edges) {
      if (segmentsProperlyIntersect(s0, s1, a, b, 0.001)) return true;
    }
  }
  for (const q of tabs) {
    const t1: [Vec2, Vec2, Vec2] = [q[0], q[1], q[2]];
    const t2: [Vec2, Vec2, Vec2] = [q[0], q[2], q[3]];
    if (
      pointInTriStrict(s0, t1[0], t1[1], t1[2], 1e-4) ||
      pointInTriStrict(mid, t1[0], t1[1], t1[2], 1e-4) ||
      pointInTriStrict(s1, t1[0], t1[1], t1[2], 1e-4) ||
      pointInTriStrict(s0, t2[0], t2[1], t2[2], 1e-4) ||
      pointInTriStrict(mid, t2[0], t2[1], t2[2], 1e-4) ||
      pointInTriStrict(s1, t2[0], t2[1], t2[2], 1e-4)
    ) {
      return true;
    }
    const edges: [Vec2, Vec2][] = [[q[0], q[1]], [q[1], q[2]], [q[2], q[3]], [q[3], q[0]]];
    for (const [a, b] of edges) {
      if (segmentsProperlyIntersect(s0, s1, a, b, 0.001)) return true;
    }
  }
  return false;
}

// --- 3D Helpers ---

function sub3(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function dot3(a: [number, number, number], b: [number, number, number]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross3(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function len3(a: [number, number, number]): number {
  return Math.hypot(a[0], a[1], a[2]);
}

function norm3(a: [number, number, number]): [number, number, number] {
  const l = len3(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

function dist3(a: [number, number, number], b: [number, number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function edgeKey(u: number, v: number): string {
  return u < v ? `${u}_${v}` : `${v}_${u}`;
}

interface AdjacencyEdge {
  neighborFace: number;
  sharedV0: number;
  sharedV1: number;
  foldType: FoldType;
  angleDeg: number;
}

// Place a 3D triangle (vA, vB, vC) in 2D given already-placed 2D positions (pA, pB)
// and the third vertex pOpp of the parent triangle so C lies on the OPPOSITE side of edge AB.
function unfoldTriangleAcrossEdge(
  vA: [number, number, number],
  vB: [number, number, number],
  vC: [number, number, number],
  pA: Vec2,
  pB: Vec2,
  pOpp: Vec2,
  scaleMm: number
): Vec2 | null {
  const ab3 = sub3(vB, vA);
  const ac3 = sub3(vC, vA);
  const abLen = len3(ab3) * scaleMm;
  if (abLen < 1e-5) return null;

  // Project AC onto AB in 3D (exact isometric coordinates u along AB, h perpendicular to AB)
  const u = (dot3(ac3, ab3) / (len3(ab3) * len3(ab3))) * abLen;
  const acLen = len3(ac3) * scaleMm;
  const hSq = Math.max(0, acLen * acLen - u * u);
  const h = Math.sqrt(hSq);
  if (h < 1e-5) return null;

  // 2D unit vector along pA -> pB
  const dx = pB.x - pA.x;
  const dy = pB.y - pA.y;
  const dLen = Math.hypot(dx, dy) || 1;
  const ex = dx / dLen;
  const ey = dy / dLen;

  // Pick perpendicular normal pointing AWAY from pOpp
  let nx = -ey;
  let ny = ex;
  const sideOpp = (pOpp.x - pA.x) * nx + (pOpp.y - pA.y) * ny;
  if (sideOpp > 0) {
    nx = -nx;
    ny = -ny;
  }

  return {
    x: pA.x + ex * u + nx * h,
    y: pA.y + ey * u + ny * h,
  };
}

function makeSeedTriangle2D(
  v0: [number, number, number],
  v1: [number, number, number],
  v2: [number, number, number],
  scaleMm: number
): [Vec2, Vec2, Vec2] {
  const e01 = sub3(v1, v0);
  const e02 = sub3(v2, v0);
  const l01 = len3(e01) * scaleMm;
  const l02 = len3(e02) * scaleMm;
  const u = l01 > 1e-6 ? (dot3(e02, e01) / (len3(e01) * len3(e01))) * l01 : 0;
  const h = Math.sqrt(Math.max(1e-6, l02 * l02 - u * u));
  return [
    { x: 0, y: 0 },
    { x: l01, y: 0 },
    { x: u, y: h },
  ];
}

export function generatePapercraft(
  mesh: IndexedMesh,
  options: {
    modelHeightMm: number;
    paperSize: PaperSizeId;
    marginMm?: number;
    tabWidthMm?: number;
  }
): PapercraftResult {
  const paper = PAPER_SIZES[options.paperSize];
  const marginMm = options.marginMm ?? 12;
  const tabWidthMm = options.tabWidthMm ?? 6;
  const headerMm = 14;
  const innerW = paper.widthMm - marginMm * 2;
  const innerH = paper.heightMm - marginMm * 2 - headerMm;
  // Reserve space for outward glue tabs so every island + its tabs fits cleanly inside a page
  const usableW = Math.max(40, innerW - tabWidthMm * 2 - 6);
  const usableH = Math.max(40, innerH - tabWidthMm * 2 - 6);

  // Compute model height in model units -> mm scale factor
  let minY = Infinity, maxY = -Infinity;
  for (const v of mesh.vertices) {
    if (v[1] < minY) minY = v[1];
    if (v[1] > maxY) maxY = v[1];
  }
  const modelH = Math.max(1e-5, maxY - minY);
  const scaleToMm = options.modelHeightMm / modelH;

  const F = mesh.faces.length;
  const faceNormals: [number, number, number][] = [];
  const faceAreas: number[] = [];

  for (let fi = 0; fi < F; fi++) {
    const [a, b, c] = mesh.faces[fi];
    const cr = cross3(sub3(mesh.vertices[b], mesh.vertices[a]), sub3(mesh.vertices[c], mesh.vertices[a]));
    const area = len3(cr) * 0.5;
    faceAreas.push(area);
    faceNormals.push(norm3(cr));
  }

  // Map undirected edges to incident faces
  const edgeToFaces = new Map<string, { face: number; u: number; v: number }[]>();
  for (let fi = 0; fi < F; fi++) {
    const [a, b, c] = mesh.faces[fi];
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const k = edgeKey(u, v);
      let list = edgeToFaces.get(k);
      if (!list) {
        list = [];
        edgeToFaces.set(k, list);
      }
      list.push({ face: fi, u, v });
    }
  }

  // Build face adjacency with dihedral fold angles (mountain vs valley)
  const adj: AdjacencyEdge[][] = Array.from({ length: F }, () => []);
  for (const [, inc] of edgeToFaces) {
    if (inc.length !== 2) continue; // ignore non-manifold or boundary edges for folding
    const f0 = inc[0].face;
    const f1 = inc[1].face;
    if (f0 === f1) continue;
    const u = inc[0].u;
    const v = inc[0].v;

    const n0 = faceNormals[f0];
    const n1 = faceNormals[f1];
    const cosAng = Math.max(-1, Math.min(1, dot3(n0, n1)));
    const angleDeg = (Math.acos(cosAng) * 180) / Math.PI;

    // Determine mountain (convex) vs valley (concave):
    // Find vertex of f1 not on shared edge (u, v) and test which side of f0's plane it lies on.
    const thirdF1 = mesh.faces[f1].find((idx) => idx !== u && idx !== v) ?? u;
    const side = dot3(sub3(mesh.vertices[thirdF1], mesh.vertices[u]), n0);
    const foldType: FoldType = angleDeg < 3.5 ? 'flat' : side < 0 ? 'mountain' : 'valley';

    adj[f0].push({ neighborFace: f1, sharedV0: u, sharedV1: v, foldType, angleDeg });
    adj[f1].push({ neighborFace: f0, sharedV0: u, sharedV1: v, foldType, angleDeg });
  }

  // Sort seed candidates by largest area first
  const faceOrder = Array.from({ length: F }, (_, i) => i).sort((a, b) => faceAreas[b] - faceAreas[a]);
  const visited = new Uint8Array(F);
  const faceToIsland = new Int32Array(F).fill(-1);
  const joinedEdgeKeys = new Set<string>(); // undirected face-pair edges that stayed folded

  const islands: PapercraftIsland[] = [];

  for (const seedFace of faceOrder) {
    if (visited[seedFace]) continue;

    const islandIdx = islands.length;
    const placedMap = new Map<number, UnfoldedTriangle>();
    const placedList: UnfoldedTriangle[] = [];
    const folds: FoldEdge2D[] = [];

    const [sv0, sv1, sv2] = mesh.faces[seedFace];
    const seedPts = makeSeedTriangle2D(
      mesh.vertices[sv0],
      mesh.vertices[sv1],
      mesh.vertices[sv2],
      scaleToMm
    );
    const seedTri: UnfoldedTriangle = {
      faceIndex: seedFace,
      verts3D: [sv0, sv1, sv2],
      pts: seedPts,
      color: mesh.faceColors[seedFace],
    };

    visited[seedFace] = 1;
    faceToIsland[seedFace] = islandIdx;
    placedMap.set(seedFace, seedTri);
    placedList.push(seedTri);

    let bbMinX = Math.min(seedPts[0].x, seedPts[1].x, seedPts[2].x);
    let bbMaxX = Math.max(seedPts[0].x, seedPts[1].x, seedPts[2].x);
    let bbMinY = Math.min(seedPts[0].y, seedPts[1].y, seedPts[2].y);
    let bbMaxY = Math.max(seedPts[0].y, seedPts[1].y, seedPts[2].y);

    // Priority frontier: prefer flatter dihedral angles & larger faces to minimize piece count cleanly
    interface FrontierCand {
      parentFace: number;
      edge: AdjacencyEdge;
      score: number;
    }
    const frontier: FrontierCand[] = [];
    const pushNeighbors = (fi: number) => {
      for (const e of adj[fi]) {
        if (visited[e.neighborFace]) continue;
        // Lower score = higher priority: flatter fold + longer shared edge
        const sharedLen = dist3(mesh.vertices[e.sharedV0], mesh.vertices[e.sharedV1]) * scaleToMm;
        const score = e.angleDeg * 1.4 - sharedLen * 0.45;
        frontier.push({ parentFace: fi, edge: e, score });
      }
    };
    pushNeighbors(seedFace);

    while (frontier.length > 0) {
      // Pick best candidate (smallest score)
      let bestIdx = 0;
      for (let i = 1; i < frontier.length; i++) {
        if (frontier[i].score < frontier[bestIdx].score) bestIdx = i;
      }
      const cand = frontier.splice(bestIdx, 1)[0];
      const nf = cand.edge.neighborFace;
      if (visited[nf]) continue;

      const parentTri = placedMap.get(cand.parentFace)!;
      const { sharedV0, sharedV1 } = cand.edge;

      // Locate shared vertices on parentTri
      const pIdx0 = parentTri.verts3D.indexOf(sharedV0);
      const pIdx1 = parentTri.verts3D.indexOf(sharedV1);
      if (pIdx0 < 0 || pIdx1 < 0) continue;
      const pIdxOpp = 3 - pIdx0 - pIdx1;

      const pA = parentTri.pts[pIdx0];
      const pB = parentTri.pts[pIdx1];
      const pOpp = parentTri.pts[pIdxOpp];

      // Locate third vertex of neighbor face
      const nVerts = mesh.faces[nf];
      const nIdx0 = nVerts.indexOf(sharedV0);
      const nIdx1 = nVerts.indexOf(sharedV1);
      if (nIdx0 < 0 || nIdx1 < 0) continue;
      const nIdxC = 3 - nIdx0 - nIdx1;
      const vC = nVerts[nIdxC];

      const pC = unfoldTriangleAcrossEdge(
        mesh.vertices[sharedV0],
        mesh.vertices[sharedV1],
        mesh.vertices[vC],
        pA,
        pB,
        pOpp,
        scaleToMm
      );
      if (!pC) continue;

      const nextPts: [Vec2, Vec2, Vec2] = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }];
      nextPts[nIdx0] = { x: pA.x, y: pA.y };
      nextPts[nIdx1] = { x: pB.x, y: pB.y };
      nextPts[nIdxC] = pC;

      // Check bounding box fits printable paper (either portrait or landscape orientation)
      const nMinX = Math.min(bbMinX, pC.x);
      const nMaxX = Math.max(bbMaxX, pC.x);
      const nMinY = Math.min(bbMinY, pC.y);
      const nMaxY = Math.max(bbMaxY, pC.y);
      const bw = nMaxX - nMinX;
      const bh = nMaxY - nMinY;
      const fitsPage =
        (bw <= usableW && bh <= usableH) || (bh <= usableW && bw <= usableH);
      if (!fitsPage) continue;

      // Exact 2D overlap rejection against every existing triangle in this island
      let overlaps = false;
      for (const existing of placedList) {
        if (existing.faceIndex === cand.parentFace) continue;
        if (trianglesOverlap2D(nextPts, existing.pts)) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;

      // Accept triangle into this island!
      const triObj: UnfoldedTriangle = {
        faceIndex: nf,
        verts3D: [nVerts[0], nVerts[1], nVerts[2]],
        pts: nextPts,
        color: mesh.faceColors[nf],
      };
      visited[nf] = 1;
      faceToIsland[nf] = islandIdx;
      placedMap.set(nf, triObj);
      placedList.push(triObj);
      bbMinX = nMinX;
      bbMaxX = nMaxX;
      bbMinY = nMinY;
      bbMaxY = nMaxY;

      folds.push({
        a: { x: pA.x, y: pA.y },
        b: { x: pB.x, y: pB.y },
        foldType: cand.edge.foldType,
        angleDeg: cand.edge.angleDeg,
      });

      const fPairKey =
        cand.parentFace < nf ? `${cand.parentFace}:${nf}` : `${nf}:${cand.parentFace}`;
      joinedEdgeKeys.add(fPairKey);

      pushNeighbors(nf);
    }

    islands.push({
      id: islandIdx + 1,
      triangles: placedList,
      folds,
      foldTicks: [],
      cuts: [],
      minX: bbMinX,
      minY: bbMinY,
      maxX: bbMaxX,
      maxY: bbMaxY,
      width: bbMaxX - bbMinX,
      height: bbMaxY - bbMinY,
    });
  }

  // Assign matching cut-edge pair IDs & build non-overlapping trapezoidal glue tabs!
  const cutPairMap = new Map<string, number>(); // "fMin:fMax:vMin_vMax" -> pairId
  const pairHasTab = new Set<number>();
  let nextPairId = 1;
  const cutSeamCoords: number[] = [];

  for (const island of islands) {
    const placedTabQuads: [Vec2, Vec2, Vec2, Vec2][] = [];
    for (const tri of island.triangles) {
      const fi = tri.faceIndex;
      const v = tri.verts3D;
      const pts = tri.pts;
      const triEdges: [number, number, number][] = [
        [0, 1, 2],
        [1, 2, 0],
        [2, 0, 1],
      ];

      for (const [ia, ib, ic] of triEdges) {
        const va = v[ia];
        const vb = v[ib];
        const k = edgeKey(va, vb);
        const inc = edgeToFaces.get(k) ?? [];
        const other = inc.find((e) => e.face !== fi);

        // If this edge is a folded interior crease, skip cut
        if (other) {
          const fPairKey = fi < other.face ? `${fi}:${other.face}` : `${other.face}:${fi}`;
          if (joinedEdgeKeys.has(fPairKey)) continue;
        }

        const pA: Vec2 = { x: pts[ia].x, y: pts[ia].y };
        const pB: Vec2 = { x: pts[ib].x, y: pts[ib].y };
        const pOpp: Vec2 = { x: pts[ic].x, y: pts[ic].y };

        let pairId: number | null = null;
        if (other) {
          const pk = fi < other.face ? `${fi}:${other.face}:${k}` : `${other.face}:${fi}:${k}`;
          let existingId = cutPairMap.get(pk);
          if (existingId === undefined) {
            existingId = nextPairId++;
            cutPairMap.set(pk, existingId);
            // Record 3D cut seam once for 3D preview overlay
            const va3 = mesh.vertices[va];
            const vb3 = mesh.vertices[vb];
            cutSeamCoords.push(va3[0], va3[1], va3[2], vb3[0], vb3[1], vb3[2]);
          }
          pairId = existingId;
        }

        // Try placing a trapezoidal glue tab on ONE side of each cut pair
        let hasTab = false;
        let tabPoly: [Vec2, Vec2, Vec2, Vec2] | undefined;

        if (pairId !== null && !pairHasTab.has(pairId)) {
          const dx = pB.x - pA.x;
          const dy = pB.y - pA.y;
          const edgeLen = Math.hypot(dx, dy);
          if (edgeLen > 5) {
            const ex = dx / edgeLen;
            const ey = dy / edgeLen;
            // Outward normal pointing away from pOpp
            let nx = -ey;
            let ny = ex;
            if ((pOpp.x - pA.x) * nx + (pOpp.y - pA.y) * ny > 0) {
              nx = -nx;
              ny = -ny;
            }
            // Try full tab width first, then a narrower beveled tab if a concave corner is tight;
            // reject any tab colliding with triangles OR already-placed tabs!
            for (const scaleW of [1.0, 0.65]) {
              const tw = Math.min(tabWidthMm * scaleW, edgeLen * 0.35);
              if (tw < 2.2) continue;
              const inset = Math.min(Math.max(tw * 0.9, 2.0), edgeLen * 0.32);
              const t1: Vec2 = { x: pA.x + ex * inset + nx * tw, y: pA.y + ey * inset + ny * tw };
              const t2: Vec2 = { x: pB.x - ex * inset + nx * tw, y: pB.y - ey * inset + ny * tw };
              const candQuad: [Vec2, Vec2, Vec2, Vec2] = [pA, t1, t2, pB];
              if (
                !quadOverlapsTriangles(candQuad, island.triangles) &&
                !quadOverlapsQuads(candQuad, placedTabQuads)
              ) {
                hasTab = true;
                tabPoly = candQuad;
                placedTabQuads.push(candQuad);
                pairHasTab.add(pairId);
                island.minX = Math.min(island.minX, t1.x, t2.x);
                island.maxX = Math.max(island.maxX, t1.x, t2.x);
                island.minY = Math.min(island.minY, t1.y, t2.y);
                island.maxY = Math.max(island.maxY, t1.y, t2.y);
                break;
              }
            }
          }
        }

        island.cuts.push({
          a: pA,
          b: pB,
          pairId,
          hasTab,
          tabPoly,
          faceIndex: fi,
        });
      }
    }

    // Compute exterior fold ticks (just outside the cut perimeter in the waste margin)
    // so you can line up a ruler & score Mountain/Valley creases with ZERO ink on the model!
    for (const f of island.folds) {
      if (f.foldType === 'flat') continue;
      const dx = f.b.x - f.a.x;
      const dy = f.b.y - f.a.y;
      const flen = Math.hypot(dx, dy);
      if (flen < 4) continue;
      const ux = dx / flen;
      const uy = dy / flen;

      const tryTick = (origin: Vec2, dirX: number, dirY: number) => {
        const s0: Vec2 = { x: origin.x + dirX * 0.8, y: origin.y + dirY * 0.8 };
        const s1: Vec2 = { x: origin.x + dirX * 4.0, y: origin.y + dirY * 4.0 };
        const labelPos: Vec2 = { x: origin.x + dirX * 5.6, y: origin.y + dirY * 5.6 };
        if (!segmentEntersGeometry(s0, labelPos, island.triangles, placedTabQuads)) {
          island.foldTicks.push({
            start: s0,
            end: s1,
            labelPos,
            foldType: f.foldType as 'mountain' | 'valley',
          });
          island.minX = Math.min(island.minX, s1.x, labelPos.x - 1.5);
          island.maxX = Math.max(island.maxX, s1.x, labelPos.x + 1.5);
          island.minY = Math.min(island.minY, s1.y, labelPos.y - 1.5);
          island.maxY = Math.max(island.maxY, s1.y, labelPos.y + 1.5);
        }
      };

      tryTick(f.a, -ux, -uy);
      tryTick(f.b, ux, uy);
    }

    // Normalize island coordinates so (minX, minY) = (0, 0)
    const ox = island.minX;
    const oy = island.minY;
    for (const tri of island.triangles) {
      for (const p of tri.pts) {
        p.x -= ox;
        p.y -= oy;
      }
    }
    for (const f of island.folds) {
      f.a.x -= ox; f.a.y -= oy;
      f.b.x -= ox; f.b.y -= oy;
    }
    for (const tk of island.foldTicks) {
      tk.start = { x: tk.start.x - ox, y: tk.start.y - oy };
      tk.end = { x: tk.end.x - ox, y: tk.end.y - oy };
      tk.labelPos = { x: tk.labelPos.x - ox, y: tk.labelPos.y - oy };
    }
    for (const c of island.cuts) {
      c.a = { x: c.a.x - ox, y: c.a.y - oy };
      c.b = { x: c.b.x - ox, y: c.b.y - oy };
      if (c.tabPoly) {
        c.tabPoly = [
          { x: c.tabPoly[0].x - ox, y: c.tabPoly[0].y - oy },
          { x: c.tabPoly[1].x - ox, y: c.tabPoly[1].y - oy },
          { x: c.tabPoly[2].x - ox, y: c.tabPoly[2].y - oy },
          { x: c.tabPoly[3].x - ox, y: c.tabPoly[3].y - oy },
        ];
      }
    }
    island.width = island.maxX - ox;
    island.height = island.maxY - oy;
    island.minX = 0;
    island.minY = 0;
    island.maxX = island.width;
    island.maxY = island.height;
  }

  // Multi-page Shelf Packing (sorted largest area first, trying 0° and 90° rotation)
  const sortedIslands = [...islands].sort((a, b) => b.width * b.height - a.width * a.height);
  const gapMm = 5;

  interface Shelf {
    y: number;
    height: number;
    cursorX: number;
  }
  interface PageBuilder {
    shelves: Shelf[];
    items: PlacedIsland[];
  }
  const pageBuilders: PageBuilder[] = [];

  const tryPlaceOnPage = (pb: PageBuilder, island: PapercraftIsland): boolean => {
    const orientations: { w: number; h: number; rot: boolean }[] = [
      { w: island.width, h: island.height, rot: false },
      { w: island.height, h: island.width, rot: true },
    ];
    // Prefer orientation that fits existing shelf tightly, else lower height
    orientations.sort((a, b) => a.h - b.h);

    for (const orient of orientations) {
      if (orient.w > innerW || orient.h > innerH) continue;
      // Try existing shelves
      for (const shelf of pb.shelves) {
        if (orient.h <= shelf.height && shelf.cursorX + orient.w <= innerW) {
          pb.items.push({
            island,
            offsetX: marginMm + shelf.cursorX,
            offsetY: marginMm + headerMm + shelf.y,
            rotated90: orient.rot,
            placedWidth: orient.w,
            placedHeight: orient.h,
          });
          shelf.cursorX += orient.w + gapMm;
          return true;
        }
      }
      // Try opening a new shelf
      const usedY = pb.shelves.reduce((acc, s) => acc + s.height + gapMm, 0);
      if (usedY + orient.h <= innerH) {
        const shelf: Shelf = { y: usedY, height: orient.h, cursorX: orient.w + gapMm };
        pb.shelves.push(shelf);
        pb.items.push({
          island,
          offsetX: marginMm,
          offsetY: marginMm + headerMm + usedY,
          rotated90: orient.rot,
          placedWidth: orient.w,
          placedHeight: orient.h,
        });
        return true;
      }
    }
    return false;
  };

  for (const island of sortedIslands) {
    let placed = false;
    for (const pb of pageBuilders) {
      if (tryPlaceOnPage(pb, island)) {
        placed = true;
        break;
      }
    }
    if (!placed) {
      const pb: PageBuilder = { shelves: [], items: [] };
      pageBuilders.push(pb);
      if (!tryPlaceOnPage(pb, island)) {
        // Oversized island fallback: give it its own exclusive page so nothing packs on top of it
        const rot = island.width > island.height && innerH > innerW;
        pb.shelves.push({ y: 0, height: innerH, cursorX: innerW });
        pb.items.push({
          island,
          offsetX: marginMm,
          offsetY: marginMm + headerMm,
          rotated90: rot,
          placedWidth: rot ? island.height : island.width,
          placedHeight: rot ? island.width : island.height,
        });
      }
    }
  }

  const pages: PapercraftPage[] = pageBuilders.map((pb, idx) => ({
    pageIndex: idx,
    widthMm: paper.widthMm,
    heightMm: paper.heightMm,
    marginMm,
    items: pb.items,
  }));

  return {
    mesh,
    scaleToMm,
    paper,
    marginMm,
    tabWidthMm,
    islands,
    pages,
    cutSeams3D: new Float32Array(cutSeamCoords),
    totalCutPairs: nextPairId - 1,
  };
}
