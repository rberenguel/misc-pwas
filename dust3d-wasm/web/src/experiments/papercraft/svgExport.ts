// Isolated experimental module: Vector SVG (exact physical mm) & 1:1 Print-to-PDF exporter

import type { PapercraftPage, PapercraftResult, PlacedIsland, Vec2 } from './unfold';

export interface RenderSheetOptions {
  colored: boolean;
  showFoldTicks: boolean;
  showFoldLines: boolean;
  showEdgeNumbers: boolean;
  showPieceLabels: boolean;
  modelName: string;
}

function rgbHex(c: [number, number, number]): string {
  const toByte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  return `rgb(${toByte(c[0])},${toByte(c[1])},${toByte(c[2])})`;
}

function tx(p: Vec2, item: PlacedIsland): Vec2 {
  if (!item.rotated90) {
    return { x: item.offsetX + p.x, y: item.offsetY + p.y };
  }
  // Rotate 90° clockwise inside [0..height, 0..width]
  return {
    x: item.offsetX + (item.island.height - p.y),
    y: item.offsetY + p.x,
  };
}

function f(n: number): string {
  return n.toFixed(2);
}

export function renderPageToSvgString(
  page: PapercraftPage,
  result: PapercraftResult,
  opts: RenderSheetOptions
): string {
  const W = page.widthMm;
  const H = page.heightMm;
  const M = page.marginMm;
  const out: string[] = [];

  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f(W)}mm" height="${f(H)}mm" viewBox="0 0 ${f(W)} ${f(H)}">`
  );
  out.push(`<rect x="0" y="0" width="${f(W)}" height="${f(H)}" fill="#ffffff"/>`);

  // Header strip with title, page number, fold legend, and 50mm true-scale ruler
  out.push(
    `<g font-family="Helvetica, Arial, sans-serif" font-size="3.1" fill="#334155">` +
      `<text x="${f(M)}" y="${f(M + 3.5)}" font-weight="700">Dust3D Papercraft · ${opts.modelName} · Page ${page.pageIndex + 1}/${result.pages.length}</text>` +
      `<text x="${f(M)}" y="${f(M + 7.5)}" font-size="2.35" fill="#64748b">${result.mesh.faces.length} faces · ${result.islands.length} pieces · Solid = Cut · Outer Ticks: M = Mountain (ridge) · V = Valley</text>` +
      // 50mm calibration scale bar
      `<rect x="${f(W - M - 50)}" y="${f(M + 1.5)}" width="50" height="3.2" fill="none" stroke="#0f172a" stroke-width="0.3"/>` +
      `<rect x="${f(W - M - 50)}" y="${f(M + 1.5)}" width="10" height="3.2" fill="#0f172a"/>` +
      `<rect x="${f(W - M - 30)}" y="${f(M + 1.5)}" width="10" height="3.2" fill="#0f172a"/>` +
      `<rect x="${f(W - M - 10)}" y="${f(M + 1.5)}" width="10" height="3.2" fill="#0f172a"/>` +
      `<text x="${f(W - M - 50)}" y="${f(M + 8)}" font-size="2.3" fill="#0f172a">0</text>` +
      `<text x="${f(W - M - 26)}" y="${f(M + 8)}" font-size="2.3" fill="#0f172a">25</text>` +
      `<text x="${f(W - M - 8)}" y="${f(M + 8)}" font-size="2.3" fill="#0f172a">50 mm</text>` +
      `<line x1="${f(M)}" y1="${f(M + 9.5)}" x2="${f(W - M)}" y2="${f(M + 9.5)}" stroke="#cbd5e1" stroke-width="0.25"/>` +
      `</g>`
  );

  for (const item of page.items) {
    const { island } = item;

    // 1. Glue tabs (only stroke the 3 outer cut edges so the hinge never leaks ink onto the face)
    for (const cut of island.cuts) {
      if (!cut.hasTab || !cut.tabPoly) continue;
      const q = cut.tabPoly.map((p) => tx(p, item));
      const ptsStr = q.map((p) => `${f(p.x)},${f(p.y)}`).join(' ');
      if (opts.colored) {
        out.push(`<polygon points="${ptsStr}" fill="#f1f5f9" stroke="none"/>`);
      }
      out.push(
        `<polyline points="${ptsStr}" fill="none" stroke="#0f172a" stroke-width="0.32"/>`
      );
    }

    // 2. Triangles (only emit filled polygons when Color Fill is enabled — pure paper otherwise!)
    if (opts.colored) {
      for (const tri of island.triangles) {
        const pts = tri.pts.map((p) => tx(p, item));
        const fill = rgbHex(tri.color);
        out.push(
          `<polygon points="${pts.map((p) => `${f(p.x)},${f(p.y)}`).join(' ')}" fill="${fill}" stroke="${fill}" stroke-width="0.12"/>`
        );
      }
    }

    // 3. Fold creases (optional — off by default so no ink leaks onto visible faces)
    if (opts.showFoldLines) {
      for (const fold of island.folds) {
        if (fold.foldType === 'flat') continue;
        const a = tx(fold.a, item);
        const b = tx(fold.b, item);
        const dash = fold.foldType === 'mountain' ? '2.2,1.3' : '2.6,1.0,0.5,1.0';
        const stroke = opts.colored ? 'rgba(15,23,42,0.55)' : '#475569';
        out.push(
          `<line x1="${f(a.x)}" y1="${f(a.y)}" x2="${f(b.x)}" y2="${f(b.y)}" stroke="${stroke}" stroke-width="0.25" stroke-dasharray="${dash}"/>`
        );
      }
    }

    // 3b. Exterior Fold Ticks (in surrounding waste paper outside the piece — zero ink on faces!)
    if (opts.showFoldTicks && island.foldTicks.length > 0) {
      for (const tk of island.foldTicks) {
        const s = tx(tk.start, item);
        const e = tx(tk.end, item);
        const lp = tx(tk.labelPos, item);
        const isM = tk.foldType === 'mountain';
        const stroke = isM ? '#0f766e' : '#c2410c';
        const dashAttr = isM ? '' : ' stroke-dasharray="1.1,0.7"';
        out.push(
          `<line x1="${f(s.x)}" y1="${f(s.y)}" x2="${f(e.x)}" y2="${f(e.y)}" stroke="${stroke}" stroke-width="0.32"${dashAttr}/>`
        );
        out.push(
          `<text x="${f(lp.x)}" y="${f(lp.y)}" font-family="Helvetica, Arial, sans-serif" font-size="1.9" font-weight="700" fill="${stroke}" text-anchor="middle" dominant-baseline="central">${isM ? 'M' : 'V'}</text>`
        );
      }
    }

    // 4. Perimeter cut lines & edge pair numbers
    for (const cut of island.cuts) {
      const a = tx(cut.a, item);
      const b = tx(cut.b, item);
      // If edge has a glue tab, only draw the tab hinge fold line when Fold Lines are enabled;
      // otherwise draw the clean outer cut line!
      if (cut.hasTab) {
        if (opts.showFoldLines) {
          out.push(
            `<line x1="${f(a.x)}" y1="${f(a.y)}" x2="${f(b.x)}" y2="${f(b.y)}" stroke="#334155" stroke-width="0.24" stroke-dasharray="1.8,1.2"/>`
          );
        }
      } else {
        out.push(
          `<line x1="${f(a.x)}" y1="${f(a.y)}" x2="${f(b.x)}" y2="${f(b.y)}" stroke="#0f172a" stroke-width="0.38"/>`
        );
      }

      if (opts.showEdgeNumbers && cut.pairId !== null) {
        const edgeLen = Math.hypot(b.x - a.x, b.y - a.y);
        if (edgeLen >= 7) {
          const mx = (a.x + b.x) * 0.5;
          const my = (a.y + b.y) * 0.5;
          let angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
          if (angle > 90 || angle < -90) angle += 180;
          // Print number inside the hidden glue tab, or outside the cut line in the waste margin
          // so numbers never leak onto the finished model's visible surface!
          let labelX = mx;
          let labelY = my;
          if (cut.hasTab && cut.tabPoly) {
            const q = cut.tabPoly.map((p) => tx(p, item));
            labelX = (q[0].x + q[1].x + q[2].x + q[3].x) * 0.25;
            labelY = (q[0].y + q[1].y + q[2].y + q[3].y) * 0.25;
          } else {
            // Compute outward normal away from this triangle's interior and place 1.8mm outside
            const tri = island.triangles.find((t) => t.faceIndex === cut.faceIndex);
            if (tri) {
              const tPts = tri.pts.map((p) => tx(p, item));
              const tcx = (tPts[0].x + tPts[1].x + tPts[2].x) / 3;
              const tcy = (tPts[0].y + tPts[1].y + tPts[2].y) / 3;
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              let nx = -dy / edgeLen;
              let ny = dx / edgeLen;
              if ((tcx - mx) * nx + (tcy - my) * ny > 0) {
                nx = -nx;
                ny = -ny;
              }
              labelX = mx + nx * 2.0;
              labelY = my + ny * 2.0;
            }
          }
          out.push(
            `<text x="${f(labelX)}" y="${f(labelY)}" font-family="Helvetica, Arial, sans-serif" font-size="2.1" font-weight="600" fill="#475569" text-anchor="middle" dominant-baseline="central" transform="rotate(${f(angle)} ${f(labelX)} ${f(labelY)})">${cut.pairId}</text>`
          );
        }
      }
    }

    // 5. Piece label badge
    if (opts.showPieceLabels && island.triangles.length > 0) {
      // Place at largest triangle centroid
      let bestTri = island.triangles[0];
      let bestArea = -1;
      for (const t of island.triangles) {
        const area = Math.abs(
          (t.pts[1].x - t.pts[0].x) * (t.pts[2].y - t.pts[0].y) -
            (t.pts[2].x - t.pts[0].x) * (t.pts[1].y - t.pts[0].y)
        );
        if (area > bestArea) {
          bestArea = area;
          bestTri = t;
        }
      }
      const pts = bestTri.pts.map((p) => tx(p, item));
      const cx = (pts[0].x + pts[1].x + pts[2].x) / 3;
      const cy = (pts[0].y + pts[1].y + pts[2].y) / 3;
      out.push(
        `<text x="${f(cx)}" y="${f(cy)}" font-family="Helvetica, Arial, sans-serif" font-size="3.2" font-weight="700" fill="${opts.colored ? '#0f172a' : '#64748b'}" opacity="0.7" text-anchor="middle" dominant-baseline="central">P${island.id}</text>`
      );
    }
  }

  out.push('</svg>');
  return out.join('\n');
}

export function openPrintPagesWindow(result: PapercraftResult, opts: RenderSheetOptions) {
  const win = window.open('', '_blank');
  if (!win) {
    alert('Popup blocked — please allow popups to print or use Download SVG.');
    return;
  }
  const W = result.paper.widthMm;
  const H = result.paper.heightMm;
  const svgs = result.pages.map((p) => renderPageToSvgString(p, result, opts));
  win.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Dust3D Papercraft — ${opts.modelName}</title>
  <style>
    @page { size: ${W}mm ${H}mm; margin: 0; }
    html, body { margin: 0; padding: 0; background: #1e2430; }
    .sheet { width: ${W}mm; height: ${H}mm; margin: 12px auto; background: #fff; box-shadow: 0 8px 28px rgba(0,0,0,0.45); page-break-after: always; break-after: page; }
    .sheet:last-child { page-break-after: auto; break-after: auto; }
    svg { display: block; width: 100%; height: 100%; }
    @media print {
      html, body { background: #fff; }
      .sheet { margin: 0; box-shadow: none; }
    }
  </style>
</head>
<body>
  ${svgs.map((s) => `<div class="sheet">${s}</div>`).join('\n')}
  <script>window.onload = () => setTimeout(() => window.print(), 250);</script>
</body>
</html>`);
  win.document.close();
}
