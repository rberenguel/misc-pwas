// Isolated experimental feature: Papercraft (Pepakura) generator modal.
// To remove this experiment completely, delete `src/experiments/papercraft/` and the
// single import + button + <PapercraftModal /> mount in `src/App.tsx`.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Download, Printer, Scissors, X } from 'lucide-react';
import type { MeshPayload } from '../../model/types';
import { decimateMeshQEM } from './decimate';
import { generatePapercraft, PAPER_SIZES, type PaperSizeId, type PapercraftResult } from './unfold';
import { openPrintPagesWindow, renderPageToSvgString } from './svgExport';
import './papercraft.css';

interface PapercraftModalProps {
  open: boolean;
  onClose: () => void;
  mesh: MeshPayload | null;
  modelName: string;
}

const LowPolyPreview3D: React.FC<{ result: PapercraftResult | null; colored: boolean }> = ({
  result,
  colored,
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const groupRef = useRef<THREE.Group | null>(null);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#101319');
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      38,
      Math.max(1, el.clientWidth) / Math.max(1, el.clientHeight),
      0.01,
      100
    );
    camera.position.set(1.5, 1.0, 1.8);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(el.clientWidth, el.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controlsRef.current = controls;

    scene.add(new THREE.HemisphereLight('#ffffff', '#334155', 1.25));
    const key = new THREE.DirectionalLight('#fff7eb', 1.3);
    key.position.set(3, 5, 3);
    scene.add(key);

    const grp = new THREE.Group();
    scene.add(grp);
    groupRef.current = grp;

    const ro = new ResizeObserver(() => {
      const w = Math.max(1, el.clientWidth);
      const h = Math.max(1, el.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(el);

    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      controls.update();
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === el) el.removeChild(renderer.domElement);
    };
  }, []);

  useEffect(() => {
    const grp = groupRef.current;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!grp || !camera || !controls) return;

    while (grp.children.length > 0) {
      const c = grp.children[0];
      grp.remove(c);
      if (c instanceof THREE.Mesh || c instanceof THREE.LineSegments) {
        c.geometry.dispose();
        (c.material as THREE.Material).dispose();
      }
    }
    if (!result || result.mesh.faces.length === 0) return;

    const { vertices, faces, faceColors } = result.mesh;
    const pos = new Float32Array(faces.length * 9);
    const col = new Float32Array(faces.length * 9);
    const wire = new Float32Array(faces.length * 18);

    for (let i = 0; i < faces.length; i++) {
      const [a, b, c] = faces[i];
      const va = vertices[a], vb = vertices[b], vc = vertices[c];
      const fc = faceColors[i];
      const o = i * 9;
      pos[o] = va[0]; pos[o + 1] = va[1]; pos[o + 2] = va[2];
      pos[o + 3] = vb[0]; pos[o + 4] = vb[1]; pos[o + 5] = vb[2];
      pos[o + 6] = vc[0]; pos[o + 7] = vc[1]; pos[o + 8] = vc[2];

      for (let k = 0; k < 3; k++) {
        col[o + k * 3] = fc[0];
        col[o + k * 3 + 1] = fc[1];
        col[o + k * 3 + 2] = fc[2];
      }

      const w = i * 18;
      wire[w] = va[0]; wire[w + 1] = va[1]; wire[w + 2] = va[2];
      wire[w + 3] = vb[0]; wire[w + 4] = vb[1]; wire[w + 5] = vb[2];
      wire[w + 6] = vb[0]; wire[w + 7] = vb[1]; wire[w + 8] = vb[2];
      wire[w + 9] = vc[0]; wire[w + 10] = vc[1]; wire[w + 11] = vc[2];
      wire[w + 12] = vc[0]; wire[w + 13] = vc[1]; wire[w + 14] = vc[2];
      wire[w + 15] = va[0]; wire[w + 16] = va[1]; wire[w + 17] = va[2];
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: colored,
      color: colored ? '#ffffff' : '#e8e4dc',
      roughness: 0.85,
      metalness: 0.0,
      flatShading: true,
      side: THREE.DoubleSide,
    });
    grp.add(new THREE.Mesh(geo, mat));

    // Faint crease edges
    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute('position', new THREE.BufferAttribute(wire, 3));
    grp.add(
      new THREE.LineSegments(
        wGeo,
        new THREE.LineBasicMaterial({ color: '#0f172a', transparent: true, opacity: 0.3 })
      )
    );

    // Highlighted orange cut seams where paper splits
    if (result.cutSeams3D.length > 0) {
      const sGeo = new THREE.BufferGeometry();
      sGeo.setAttribute('position', new THREE.BufferAttribute(result.cutSeams3D, 3));
      grp.add(
        new THREE.LineSegments(
          sGeo,
          new THREE.LineBasicMaterial({ color: '#ff922b' })
        )
      );
    }

    if (geo.boundingBox && geo.boundingSphere) {
      const center = geo.boundingBox.getCenter(new THREE.Vector3());
      const radius = Math.max(0.25, geo.boundingSphere.radius);
      const dist = radius * 2.9;
      controls.target.copy(center);
      camera.position.set(center.x + dist * 0.65, center.y + dist * 0.35, center.z + dist * 0.82);
      controls.update();
    }
  }, [result, colored]);

  return (
    <div className="pc-3d-wrap">
      <div ref={hostRef} className="pc-3d-canvas" />
      <div className="pc-3d-legend">
        <span className="pc-seam-swatch" /> Orange lines = paper cut seams
      </div>
    </div>
  );
};

export const PapercraftModal: React.FC<PapercraftModalProps> = ({
  open,
  onClose,
  mesh,
  modelName,
}) => {
  const [targetFaces, setTargetFaces] = useState(96);
  const [modelHeightMm, setModelHeightMm] = useState(180);
  const [paperSize, setPaperSize] = useState<PaperSizeId>('A4');
  const [tabWidthMm, setTabWidthMm] = useState(6);
  const [colored, setColored] = useState(false);
  const [showFoldTicks, setShowFoldTicks] = useState(true);
  const [showFoldLines, setShowFoldLines] = useState(false);
  const [showEdgeNumbers, setShowEdgeNumbers] = useState(true);
  const [showPieceLabels, setShowPieceLabels] = useState(false);
  const [activePage, setActivePage] = useState(0);

  // Stage 1: QEM Mesh Decimation (cached independently of paper/scale changes!)
  const decimated = useMemo(() => {
    if (!open || !mesh || mesh.empty || mesh.positions.length === 0) return null;
    return decimateMeshQEM(mesh.positions, mesh.colors, targetFaces);
  }, [open, mesh, targetFaces]);

  // Stage 2: Overlap-free Unfolding + Glue Tabs + Multi-Page Bin Packing
  const result = useMemo(() => {
    if (!decimated || decimated.faces.length === 0) return null;
    return generatePapercraft(decimated, {
      modelHeightMm,
      paperSize,
      marginMm: 12,
      tabWidthMm,
    });
  }, [decimated, modelHeightMm, paperSize, tabWidthMm]);

  useEffect(() => {
    if (result && activePage >= result.pages.length) {
      setActivePage(0);
    }
  }, [result, activePage]);

  const currentSvg = useMemo(() => {
    if (!result || result.pages.length === 0) return '';
    const page = result.pages[Math.min(activePage, result.pages.length - 1)];
    return renderPageToSvgString(page, result, {
      colored,
      showFoldTicks,
      showFoldLines,
      showEdgeNumbers,
      showPieceLabels,
      modelName,
    });
  }, [result, activePage, colored, showFoldTicks, showFoldLines, showEdgeNumbers, showPieceLabels, modelName]);

  if (!open) return null;

  const handleDownloadSvg = () => {
    if (!result) return;
    const page = result.pages[Math.min(activePage, result.pages.length - 1)];
    const svg = renderPageToSvgString(page, result, {
      colored,
      showFoldTicks,
      showFoldLines,
      showEdgeNumbers,
      showPieceLabels,
      modelName,
    });
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dust3d-papercraft-${modelName}-p${page.pageIndex + 1}.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const handlePrintPdf = () => {
    if (!result) return;
    openPrintPagesWindow(result, {
      colored,
      showFoldTicks,
      showFoldLines,
      showEdgeNumbers,
      showPieceLabels,
      modelName,
    });
  };

  return (
    <div className="pc-backdrop" onClick={onClose}>
      <div className="pc-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Papercraft Generator">
        {/* Header */}
        <div className="pc-header">
          <div className="pc-title-group">
            <Scissors size={18} color="#38d9a9" />
            <div>
              <div className="pc-title">
                Papercraft Cut &amp; Fold Generator <span className="pc-beta">EXPERIMENTAL</span>
              </div>
              <div className="pc-sub">
                {result
                  ? `${mesh?.triangleCount ?? 0} → ${result.mesh.faces.length} triangles · ${result.islands.length} pieces · ${result.pages.length} ${result.paper.id} page${result.pages.length === 1 ? '' : 's'} · ${result.totalCutPairs} glue seams`
                  : 'Generating papercraft template...'}
              </div>
            </div>
          </div>

          <div className="pc-actions">
            <button className="top-btn" onClick={handleDownloadSvg} disabled={!result}>
              <Download size={14} /> Page SVG (mm)
            </button>
            <button className="primary-btn pc-print-btn" onClick={handlePrintPdf} disabled={!result}>
              <Printer size={15} /> Print / Save PDF
            </button>
            <button className="top-btn" onClick={onClose} aria-label="Close papercraft">
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Body: 3D Low-Poly Seam Preview + Multi-Page Paper Sheet + Controls */}
        <div className="pc-body">
          <div className="pc-left">
            <LowPolyPreview3D result={result} colored={colored} />

            <div className="pc-controls">
              <div className="pc-ctrl">
                <div className="insp-row-between">
                  <span className="insp-label">Target Triangles (Poly-Reduce)</span>
                  <span className="mono-small">{targetFaces}</span>
                </div>
                <input
                  type="range"
                  min={32}
                  max={260}
                  step={4}
                  value={targetFaces}
                  onChange={(e) => setTargetFaces(parseInt(e.target.value, 10))}
                  className="insp-slider"
                />
              </div>

              <div className="pc-ctrl">
                <div className="insp-row-between">
                  <span className="insp-label">Finished Model Height</span>
                  <span className="mono-small">{modelHeightMm} mm</span>
                </div>
                <input
                  type="range"
                  min={80}
                  max={360}
                  step={10}
                  value={modelHeightMm}
                  onChange={(e) => setModelHeightMm(parseInt(e.target.value, 10))}
                  className="insp-slider"
                />
              </div>

              <div className="pc-ctrl-row">
                <div style={{ flex: 1 }}>
                  <span className="insp-label">Paper Size</span>
                  <select
                    className="insp-select"
                    style={{ marginTop: 4 }}
                    value={paperSize}
                    onChange={(e) => setPaperSize(e.target.value as PaperSizeId)}
                  >
                    {Object.values(PAPER_SIZES).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div style={{ width: 110 }}>
                  <div className="insp-row-between">
                    <span className="insp-label">Tabs</span>
                    <span className="mono-small">{tabWidthMm}mm</span>
                  </div>
                  <input
                    type="range"
                    min={3}
                    max={10}
                    step={1}
                    value={tabWidthMm}
                    onChange={(e) => setTabWidthMm(parseInt(e.target.value, 10))}
                    className="insp-slider"
                    style={{ marginTop: 8 }}
                  />
                </div>
              </div>

              <div className="pc-toggles">
                <button
                  className={`toggle-pill ${showFoldTicks ? 'active' : ''}`}
                  onClick={() => setShowFoldTicks((v) => !v)}
                  title="Show M (Mountain/Ridge) and V (Valley) score ticks strictly outside the cut perimeter"
                >
                  Outer M/V Ticks
                </button>
                <button
                  className={`toggle-pill ${showEdgeNumbers ? 'active' : ''}`}
                  onClick={() => setShowEdgeNumbers((v) => !v)}
                  title="Print matching glue pair numbers on tabs & outside cut margins"
                >
                  Edge #s
                </button>
                <button
                  className={`toggle-pill ${colored ? 'active' : ''}`}
                  onClick={() => setColored((v) => !v)}
                  title="Fill triangles with model colors (off = clean paper-only)"
                >
                  Color Fill
                </button>
                <button
                  className={`toggle-pill ${showFoldLines ? 'active' : ''}`}
                  onClick={() => setShowFoldLines((v) => !v)}
                  title="Draw dashed fold lines on top of faces"
                >
                  Inner Folds
                </button>
                <button
                  className={`toggle-pill ${showPieceLabels ? 'active' : ''}`}
                  onClick={() => setShowPieceLabels((v) => !v)}
                  title="Print P1/P2 piece labels on faces"
                >
                  Piece IDs
                </button>
              </div>
            </div>
          </div>

          <div className="pc-right">
            {result && result.pages.length > 0 && (
              <div className="pc-page-tabs">
                {result.pages.map((p) => (
                  <button
                    key={p.pageIndex}
                    className={`pc-page-tab ${activePage === p.pageIndex ? 'active' : ''}`}
                    onClick={() => setActivePage(p.pageIndex)}
                  >
                    Page {p.pageIndex + 1} <small>({p.items.length} pcs)</small>
                  </button>
                ))}
              </div>
            )}

            <div className="pc-sheet-stage">
              {currentSvg ? (
                <div
                  className="pc-sheet-paper"
                  dangerouslySetInnerHTML={{ __html: currentSvg }}
                />
              ) : (
                <div className="empty-note">No mesh loaded.</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
