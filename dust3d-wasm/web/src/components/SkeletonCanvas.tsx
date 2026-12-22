import React, { useEffect, useRef, useState } from 'react';
import type { AppMode, DustDocument, DustNode, ProfileAxis, ToolMode } from '../model/types';
import { getComponentForPart } from '../model/xml';

interface SkeletonCanvasProps {
  doc: DustDocument;
  appMode: AppMode;
  toolMode: ToolMode;
  profile: ProfileAxis;
  onProfileChange: (p: ProfileAxis) => void;
  selectedNodeId: string | null;
  selectedPartId: string | null;
  selectedBoneName: string | null;
  onSelectNode: (nodeId: string | null) => void;
  onMoveNode: (
    nodeId: string,
    patch: Partial<Pick<DustNode, 'x' | 'y' | 'z' | 'radius'>>,
    commit: boolean
  ) => void;
  onAddNode: (x: number, y: number, z: number, fromNodeId: string | null) => void;
  onAssignEdgeBone: (edgeId: string, boneName: string) => void;
  turnaroundUrl: string | null;
  turnaroundOpacity: number;
  turnaroundScale: number;
  touchMode: boolean;
  pencilOnly: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onGestureToast?: (msg: string) => void;
}

interface ViewTransform {
  cx: number;
  cy: number;
  scale: number;
}

type SingleProfile = 'front' | 'side';

function getNodeU(node: DustNode, p: SingleProfile): number {
  return p === 'front' ? node.x : node.z;
}

function getOriginU(doc: DustDocument, p: SingleProfile): number {
  return p === 'front' ? doc.originX : doc.originZ;
}

function distToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export const SkeletonCanvas: React.FC<SkeletonCanvasProps> = ({
  doc,
  appMode,
  toolMode,
  profile,
  onProfileChange,
  selectedNodeId,
  selectedPartId,
  selectedBoneName,
  onSelectNode,
  onMoveNode,
  onAddNode,
  onAssignEdgeBone,
  turnaroundUrl,
  turnaroundOpacity,
  turnaroundScale,
  touchMode,
  pencilOnly,
  onUndo,
  onRedo,
  onGestureToast,
}) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState<ViewTransform>({ cx: 0.5, cy: 0.5, scale: 420 });
  const bgImageRef = useRef<HTMLImageElement | null>(null);
  const [bgLoadedTick, setBgLoadedTick] = useState(0);

  const pointersRef = useRef<Map<number, { x: number; y: number; startX: number; startY: number; pointerType: string }>>(new Map());
  const tapGestureRef = useRef<{ startTime: number; maxTouchCount: number; moved: boolean } | null>(null);
  const dragStateRef = useRef<
    | null
    | { kind: 'pan'; startX: number; startY: number; origCx: number; origCy: number }
    | {
        kind: 'pinch';
        startDist: number;
        startScale: number;
        startMidX: number;
        startMidY: number;
        origCx: number;
        origCy: number;
      }
    | { kind: 'node'; nodeId: string; hitProfile: SingleProfile; mirrored: boolean; moved: boolean }
    | { kind: 'radius'; nodeId: string; hitProfile: SingleProfile; mirrored: boolean; moved: boolean }
  >(null);

  const activeProfiles: SingleProfile[] =
    profile === 'both' ? ['front', 'side'] : [profile];

  useEffect(() => {
    if (!turnaroundUrl) {
      bgImageRef.current = null;
      setBgLoadedTick((n) => n + 1);
      return;
    }
    const img = new Image();
    img.onload = () => {
      bgImageRef.current = img;
      setBgLoadedTick((n) => n + 1);
    };
    img.src = turnaroundUrl;
  }, [turnaroundUrl]);

  const fitView = () => {
    const canvas = canvasRef.current;
    const w = canvas ? canvas.clientWidth : 400;
    const h = canvas ? canvas.clientHeight : 400;
    const nodes = Object.values(doc.nodes);
    const profilesToFit: SingleProfile[] = profile === 'both' ? ['front', 'side'] : [profile];

    if (nodes.length === 0) {
      const cx =
        profile === 'both'
          ? (doc.originX + doc.originZ) * 0.5
          : getOriginU(doc, profile);
      const span = profile === 'both' ? Math.max(1.2, Math.abs(doc.originZ - doc.originX) + 0.8) : 1.0;
      setView({
        cx,
        cy: doc.originY,
        scale: Math.min((w * 0.8) / span, h * 0.75),
      });
      return;
    }

    let minU = Infinity,
      maxU = -Infinity,
      minV = Infinity,
      maxV = -Infinity;

    for (const p of profilesToFit) {
      const originU = getOriginU(doc, p);
      for (const n of nodes) {
        const part = doc.parts[n.partId];
        if (part && !part.visible) continue;
        const u = getNodeU(n, p);
        const r = n.radius;
        minU = Math.min(minU, u - r);
        maxU = Math.max(maxU, u + r);
        minV = Math.min(minV, n.y - r);
        maxV = Math.max(maxV, n.y + r);
        if (p === 'front' && part?.xMirrored) {
          const mu = 2 * originU - u;
          minU = Math.min(minU, mu - r);
          maxU = Math.max(maxU, mu + r);
        }
      }
    }

    if (!isFinite(minU)) {
      setView({
        cx: profile === 'both' ? (doc.originX + doc.originZ) * 0.5 : getOriginU(doc, profile),
        cy: doc.originY,
        scale: Math.min(w, h) * 0.75,
      });
      return;
    }

    const spanU = Math.max(0.2, maxU - minU);
    const spanV = Math.max(0.2, maxV - minV);
    const scale = Math.min((w * 0.8) / spanU, (h * 0.78) / spanV);
    setView({
      cx: (minU + maxU) * 0.5,
      cy: (minV + maxV) * 0.5,
      scale: Math.max(60, Math.min(4000, scale)),
    });
  };

  const docSignature = `${doc.originX.toFixed(4)}:${doc.originY.toFixed(4)}:${doc.originZ.toFixed(4)}:${doc.rootChildren[0] ?? ''}`;
  useEffect(() => {
    fitView();
  }, [profile, docSignature]);

  const worldToScreen = (u: number, v: number, width: number, height: number): [number, number] => [
    width * 0.5 + (u - view.cx) * view.scale,
    height * 0.5 + (v - view.cy) * view.scale,
  ];

  const screenToWorld = (sx: number, sy: number, width: number, height: number): [number, number] => [
    view.cx + (sx - width * 0.5) / view.scale,
    view.cy + (sy - height * 0.5) / view.scale,
  ];

  // Draw 2D orthographic skeleton canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, wrap.clientWidth);
      const height = Math.max(1, wrap.clientHeight);
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);

      // Background
      ctx.fillStyle = '#111419';
      ctx.fillRect(0, 0, width, height);

      // Adaptive world grid
      const rawStep = 64 / view.scale;
      const pow10 = Math.pow(10, Math.floor(Math.log10(Math.max(1e-4, rawStep))));
      const step = rawStep / pow10 > 5 ? pow10 * 5 : rawStep / pow10 > 2 ? pow10 * 2 : pow10;
      const [uMin, vMin] = screenToWorld(0, 0, width, height);
      const [uMax, vMax] = screenToWorld(width, height, width, height);

      ctx.strokeStyle = 'rgba(255,255,255,0.045)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let u = Math.floor(uMin / step) * step; u <= uMax; u += step) {
        const [sx] = worldToScreen(u, 0, width, height);
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, height);
      }
      for (let v = Math.floor(vMin / step) * step; v <= vMax; v += step) {
        const [, sy] = worldToScreen(0, v, width, height);
        ctx.moveTo(0, sy);
        ctx.lineTo(width, sy);
      }
      ctx.stroke();

      // Turnaround Reference Sheet image
      if (bgImageRef.current) {
        const img = bgImageRef.current;
        const isDualSheet = img.width > img.height * 1.35;
        ctx.save();
        ctx.globalAlpha = turnaroundOpacity;

        if (profile === 'both') {
          // Span across [originX - halfSpan, originZ + halfSpan] centered on the midpoint
          const midU = (doc.originX + doc.originZ) * 0.5;
          const separation = Math.max(0.6, Math.abs(doc.originZ - doc.originX));
          const [mx, my] = worldToScreen(midU, doc.originY, width, height);
          const drawW = separation * 2 * view.scale * turnaroundScale;
          const drawH = (img.height / Math.max(1, img.width)) * drawW;
          ctx.drawImage(img, mx - drawW * 0.5, my - drawH * 0.5, drawW, drawH);
        } else if (isDualSheet) {
          // Crop left half for Front, right half for Side
          const originU = getOriginU(doc, profile);
          const [ox, oy] = worldToScreen(originU, doc.originY, width, height);
          const halfW = img.width * 0.5;
          const drawH = view.scale * turnaroundScale;
          const drawW = (halfW / Math.max(1, img.height)) * drawH;
          const sxSrc = profile === 'front' ? 0 : halfW;
          ctx.drawImage(img, sxSrc, 0, halfW, img.height, ox - drawW * 0.5, oy - drawH * 0.5, drawW, drawH);
        } else {
          // Single-view photo centered on active profile
          const originU = getOriginU(doc, profile);
          const [ox, oy] = worldToScreen(originU, doc.originY, width, height);
          const drawH = view.scale * turnaroundScale;
          const drawW = (img.width / Math.max(1, img.height)) * drawH;
          ctx.drawImage(img, ox - drawW * 0.5, oy - drawH * 0.5, drawW, drawH);
        }
        ctx.restore();
      }

      // Origin axes for each visible profile
      const [, oy] = worldToScreen(0, doc.originY, width, height);
      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.beginPath();
      ctx.moveTo(0, oy);
      ctx.lineTo(width, oy);
      ctx.stroke();

      for (const p of activeProfiles) {
        const [ox] = worldToScreen(getOriginU(doc, p), doc.originY, width, height);
        ctx.strokeStyle = p === 'front' ? 'rgba(56, 217, 169, 0.52)' : 'rgba(116, 192, 252, 0.52)';
        ctx.beginPath();
        ctx.moveTo(ox, 0);
        ctx.lineTo(ox, height);
        ctx.stroke();

        if (profile === 'both') {
          ctx.setLineDash([]);
          ctx.font = '600 10px -apple-system, system-ui, sans-serif';
          ctx.fillStyle = p === 'front' ? 'rgba(56, 217, 169, 0.78)' : 'rgba(116, 192, 252, 0.78)';
          ctx.fillText(p === 'front' ? 'FRONT (X, Y)' : 'SIDE (Z, Y)', ox + 6, 46);
          ctx.setLineDash([5, 5]);
        }
      }

      // Divider between Front & Side in Both mode
      if (profile === 'both') {
        const [divX] = worldToScreen((doc.originX + doc.originZ) * 0.5, 0, width, height);
        ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(255,255,255,0.09)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(divX, 0);
        ctx.lineTo(divX, height);
        ctx.stroke();
      }
      ctx.restore();

      // Horizontal Y-alignment guide linking Front & Side circles of the selected node!
      if (profile === 'both' && selectedNodeId && doc.nodes[selectedNodeId]) {
        const sn = doc.nodes[selectedNodeId];
        const [fx, fy] = worldToScreen(sn.x, sn.y, width, height);
        const [sx] = worldToScreen(sn.z, sn.y, width, height);
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(255, 169, 77, 0.55)';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(sx, fy);
        ctx.stroke();
        ctx.restore();
      }

      // Draw edges & nodes for each active profile
      for (const p of activeProfiles) {
        const originU = getOriginU(doc, p);

        // Edges
        for (const edge of Object.values(doc.edges)) {
          const part = doc.parts[edge.partId];
          if (part && !part.visible) continue;
          const n1 = doc.nodes[edge.from];
          const n2 = doc.nodes[edge.to];
          if (!n1 || !n2) continue;

          const comp = getComponentForPart(doc, edge.partId);
          const isPartActive = selectedPartId === edge.partId;
          const isBoneMatch = appMode === 'rig' && selectedBoneName && edge.boneName === selectedBoneName;

          const [x1, y1] = worldToScreen(getNodeU(n1, p), n1.y, width, height);
          const [x2, y2] = worldToScreen(getNodeU(n2, p), n2.y, width, height);

          if (p === 'front' && part?.xMirrored) {
            const [mx1, my1] = worldToScreen(2 * originU - n1.x, n1.y, width, height);
            const [mx2, my2] = worldToScreen(2 * originU - n2.x, n2.y, width, height);
            ctx.strokeStyle = 'rgba(255,255,255,0.16)';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(mx1, my1);
            ctx.lineTo(mx2, my2);
            ctx.stroke();
            ctx.setLineDash([]);
          }

          if (appMode === 'rig') {
            ctx.strokeStyle = isBoneMatch
              ? '#ff9f43'
              : edge.boneName
              ? '#38d9a9'
              : 'rgba(255,255,255,0.28)';
            ctx.lineWidth = isBoneMatch ? 4.5 : edge.boneName ? 3 : 2;
          } else {
            ctx.strokeStyle = isPartActive
              ? comp?.color ?? '#74c0fc'
              : 'rgba(220,226,236,0.45)';
            ctx.lineWidth = isPartActive ? 2.5 : 1.75;
          }
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();

          if (appMode === 'rig' && edge.boneName && isBoneMatch) {
            ctx.fillStyle = '#ff9f43';
            ctx.beginPath();
            ctx.arc((x1 + x2) * 0.5, (y1 + y2) * 0.5, 3.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Mirrored ghost nodes (front only)
        if (p === 'front') {
          for (const node of Object.values(doc.nodes)) {
            const part = doc.parts[node.partId];
            if (part && !part.visible) continue;
            if (!part?.xMirrored) continue;
            const [mx, my] = worldToScreen(2 * originU - node.x, node.y, width, height);
            const mr = Math.max(3, node.radius * view.scale);
            ctx.strokeStyle = 'rgba(255,255,255,0.14)';
            ctx.fillStyle = 'rgba(255,255,255,0.03)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(mx, my, mr, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }

        // Real nodes
        for (const node of Object.values(doc.nodes)) {
          const part = doc.parts[node.partId];
          if (part && !part.visible) continue;
          const comp = getComponentForPart(doc, node.partId);
          const [sx, sy] = worldToScreen(getNodeU(node, p), node.y, width, height);
          const rPx = Math.max(4, node.radius * view.scale);
          const isSel = node.id === selectedNodeId;
          const isPartActive = node.partId === selectedPartId;

          const baseColor = comp?.color ?? '#74c0fc';
          ctx.fillStyle = isSel
            ? 'rgba(255, 169, 77, 0.22)'
            : isPartActive
            ? `${baseColor}33`
            : 'rgba(180, 194, 214, 0.10)';
          ctx.strokeStyle = isSel
            ? '#ffa94d'
            : isPartActive
            ? baseColor
            : 'rgba(210, 220, 236, 0.55)';
          ctx.lineWidth = isSel ? 2.4 : isPartActive ? 1.7 : 1.2;

          ctx.beginPath();
          ctx.arc(sx, sy, rPx, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = isSel ? '#ffa94d' : isPartActive ? '#ffffff' : 'rgba(255,255,255,0.6)';
          ctx.beginPath();
          ctx.arc(sx, sy, isSel ? 4.2 : 2.8, 0, Math.PI * 2);
          ctx.fill();

          if (isSel && appMode === 'model') {
            const hx = sx + rPx;
            const hy = sy;
            ctx.fillStyle = '#181c23';
            ctx.strokeStyle = '#ffa94d';
            ctx.lineWidth = touchMode ? 2.5 : 2;
            ctx.beginPath();
            ctx.arc(hx, hy, touchMode ? 8.5 : 6.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }
      }

      ctx.restore();
    };

    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [
    doc,
    view,
    profile,
    selectedNodeId,
    selectedPartId,
    selectedBoneName,
    appMode,
    turnaroundOpacity,
    turnaroundScale,
    touchMode,
    bgLoadedTick,
  ]);

  const findHitNode = (
    sx: number,
    sy: number,
    width: number,
    height: number
  ): { nodeId: string; hitProfile: SingleProfile; mirrored: boolean; isRadiusHandle: boolean } | null => {
    const handleTolerance = touchMode ? 28 : 18;
    const nodeMinTolerance = touchMode ? 28 : 18;

    if (selectedNodeId && appMode === 'model') {
      const sel = doc.nodes[selectedNodeId];
      if (sel) {
        for (const p of activeProfiles) {
          const [nsx, nsy] = worldToScreen(getNodeU(sel, p), sel.y, width, height);
          const rPx = Math.max(4, sel.radius * view.scale);
          if (Math.hypot(sx - (nsx + rPx), sy - nsy) <= handleTolerance) {
            return { nodeId: sel.id, hitProfile: p, mirrored: false, isRadiusHandle: true };
          }
        }
      }
    }

    let best: { id: string; hitProfile: SingleProfile; mirrored: boolean; score: number } | null = null;
    for (const p of activeProfiles) {
      const originU = getOriginU(doc, p);
      for (const node of Object.values(doc.nodes)) {
        const part = doc.parts[node.partId];
        if (part && (!part.visible || part.locked)) continue;
        const rPx = Math.max(nodeMinTolerance, node.radius * view.scale);
        const maxHit = Math.max(nodeMinTolerance, Math.min(rPx, touchMode ? 52 : 42));

        // Real node
        const [nsx, nsy] = worldToScreen(getNodeU(node, p), node.y, width, height);
        const d = Math.hypot(sx - nsx, sy - nsy);
        if (d <= maxHit) {
          const score = d - (node.partId === selectedPartId ? 4 : 0);
          if (!best || score < best.score) {
            best = { id: node.id, hitProfile: p, mirrored: false, score };
          }
        }

        // Mirrored ghost node on Front profile (dragging either side moves both symmetrically!)
        if (p === 'front' && part?.xMirrored) {
          const [msx, msy] = worldToScreen(2 * originU - node.x, node.y, width, height);
          const md = Math.hypot(sx - msx, sy - msy);
          if (md <= maxHit) {
            const score = md - (node.partId === selectedPartId ? 3 : 0) + 1;
            if (!best || score < best.score) {
              best = { id: node.id, hitProfile: p, mirrored: true, score };
            }
          }
        }
      }
    }
    return best
      ? { nodeId: best.id, hitProfile: best.hitProfile, mirrored: best.mirrored, isRadiusHandle: false }
      : null;
  };

  const findHitEdge = (sx: number, sy: number, width: number, height: number): string | null => {
    let best: { id: string; d: number } | null = null;
    for (const p of activeProfiles) {
      for (const edge of Object.values(doc.edges)) {
        const part = doc.parts[edge.partId];
        if (part && !part.visible) continue;
        const n1 = doc.nodes[edge.from];
        const n2 = doc.nodes[edge.to];
        if (!n1 || !n2) continue;
        const [x1, y1] = worldToScreen(getNodeU(n1, p), n1.y, width, height);
        const [x2, y2] = worldToScreen(getNodeU(n2, p), n2.y, width, height);
        const d = distToSegment(sx, sy, x1, y1, x2, y2);
        if (d <= 16 && (!best || d < best.d)) {
          best = { id: edge.id, d };
        }
      }
    }
    return best ? best.id : null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    pointersRef.current.set(e.pointerId, {
      x: sx,
      y: sy,
      startX: sx,
      startY: sy,
      pointerType: e.pointerType,
    });

    // Track 2-finger Undo / 3-finger Redo quick tap gestures for touch
    if (e.pointerType === 'touch') {
      const touchCount = Array.from(pointersRef.current.values()).filter(
        (p) => p.pointerType === 'touch'
      ).length;
      if (touchCount === 1) {
        tapGestureRef.current = { startTime: Date.now(), maxTouchCount: 1, moved: false };
      } else if (tapGestureRef.current) {
        tapGestureRef.current.maxTouchCount = Math.max(
          tapGestureRef.current.maxTouchCount,
          touchCount
        );
      }
    } else {
      tapGestureRef.current = null;
    }

    if (pointersRef.current.size === 2) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      const dist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      dragStateRef.current = {
        kind: 'pinch',
        startDist: dist,
        startScale: view.scale,
        startMidX: (p1.x + p2.x) * 0.5,
        startMidY: (p1.y + p2.y) * 0.5,
        origCx: view.cx,
        origCy: view.cy,
      };
      return;
    }

    if (pointersRef.current.size >= 3) {
      dragStateRef.current = null;
      return;
    }

    // Apple Pencil Only mode: finger touch always pans instead of editing nodes
    if (pencilOnly && e.pointerType === 'touch') {
      dragStateRef.current = {
        kind: 'pan',
        startX: sx,
        startY: sy,
        origCx: view.cx,
        origCy: view.cy,
      };
      return;
    }

    if (e.button === 1 || e.altKey) {
      dragStateRef.current = {
        kind: 'pan',
        startX: sx,
        startY: sy,
        origCx: view.cx,
        origCy: view.cy,
      };
      return;
    }

    if (appMode === 'rig' && selectedBoneName) {
      const hitEdgeId = findHitEdge(sx, sy, rect.width, rect.height);
      if (hitEdgeId) {
        onAssignEdgeBone(hitEdgeId, selectedBoneName);
        return;
      }
    }

    const hit = findHitNode(sx, sy, rect.width, rect.height);

    if (toolMode === 'add' && appMode === 'model') {
      if (hit) {
        onSelectNode(hit.nodeId);
        dragStateRef.current = {
          kind: 'node',
          nodeId: hit.nodeId,
          hitProfile: hit.hitProfile,
          mirrored: hit.mirrored,
          moved: false,
        };
      } else {
        const [u, v] = screenToWorld(sx, sy, rect.width, rect.height);
        const refNode = selectedNodeId ? doc.nodes[selectedNodeId] : null;
        const targetProfile: SingleProfile =
          profile === 'both'
            ? u < (doc.originX + doc.originZ) * 0.5
              ? 'front'
              : 'side'
            : profile;
        const x = targetProfile === 'front' ? u : refNode ? refNode.x : doc.originX;
        const z = targetProfile === 'side' ? u : refNode ? refNode.z : doc.originZ;
        onAddNode(x, v, z, selectedNodeId);
      }
      return;
    }

    if (hit) {
      onSelectNode(hit.nodeId);
      dragStateRef.current = hit.isRadiusHandle
        ? { kind: 'radius', nodeId: hit.nodeId, hitProfile: hit.hitProfile, mirrored: hit.mirrored, moved: false }
        : { kind: 'node', nodeId: hit.nodeId, hitProfile: hit.hitProfile, mirrored: hit.mirrored, moved: false };
    } else {
      dragStateRef.current = {
        kind: 'pan',
        startX: sx,
        startY: sy,
        origCx: view.cx,
        origCy: view.cy,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !pointersRef.current.has(e.pointerId)) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const prevPtr = pointersRef.current.get(e.pointerId)!;
    pointersRef.current.set(e.pointerId, { ...prevPtr, x: sx, y: sy });
    if (
      tapGestureRef.current &&
      Math.hypot(sx - prevPtr.startX, sy - prevPtr.startY) > 14
    ) {
      tapGestureRef.current.moved = true;
    }

    const drag = dragStateRef.current;
    if (!drag) return;

    if (drag.kind === 'pinch' && pointersRef.current.size >= 2) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      const dist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const newScale = Math.max(60, Math.min(5000, drag.startScale * (dist / drag.startDist)));
      const midX = (p1.x + p2.x) * 0.5;
      const midY = (p1.y + p2.y) * 0.5;
      setView({
        scale: newScale,
        cx: drag.origCx - (midX - drag.startMidX) / newScale,
        cy: drag.origCy - (midY - drag.startMidY) / newScale,
      });
      return;
    }

    if (drag.kind === 'pan') {
      const dx = sx - drag.startX;
      const dy = sy - drag.startY;
      setView((prev) => ({
        ...prev,
        cx: drag.origCx - dx / prev.scale,
        cy: drag.origCy - dy / prev.scale,
      }));
      return;
    }

    if (drag.kind === 'node') {
      const [u, v] = screenToWorld(sx, sy, rect.width, rect.height);
      drag.moved = true;
      if (drag.hitProfile === 'front') {
        const nextX = drag.mirrored ? 2 * doc.originX - u : u;
        onMoveNode(drag.nodeId, { x: nextX, y: v }, false);
      } else {
        onMoveNode(drag.nodeId, { z: u, y: v }, false);
      }
      return;
    }

    if (drag.kind === 'radius') {
      const node = doc.nodes[drag.nodeId];
      if (!node) return;
      const [u, v] = screenToWorld(sx, sy, rect.width, rect.height);
      const newR = Math.max(
        0.005,
        Math.min(0.6, Math.hypot(u - getNodeU(node, drag.hitProfile), v - node.y))
      );
      drag.moved = true;
      onMoveNode(drag.nodeId, { radius: newR }, false);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    const drag = dragStateRef.current;
    if (drag && (drag.kind === 'node' || drag.kind === 'radius') && drag.moved) {
      onMoveNode(drag.nodeId, {}, true);
    }
    if (pointersRef.current.size === 0) {
      dragStateRef.current = null;
      const tap = tapGestureRef.current;
      tapGestureRef.current = null;
      if (tap && !tap.moved && Date.now() - tap.startTime < 280) {
        if (tap.maxTouchCount === 2 && onUndo) {
          onUndo();
          onGestureToast?.('Undo (2-finger tap)');
        } else if (tap.maxTouchCount === 3 && onRedo) {
          onRedo();
          onGestureToast?.('Redo (3-finger tap)');
        }
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (e.shiftKey && selectedNodeId) {
      const node = doc.nodes[selectedNodeId];
      if (node) {
        const factor = e.deltaY < 0 ? 1.08 : 0.92;
        onMoveNode(node.id, { radius: Math.max(0.005, Math.min(0.6, node.radius * factor)) }, true);
        return;
      }
    }

    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    const [wu, wv] = screenToWorld(sx, sy, rect.width, rect.height);
    setView((prev) => {
      const nextScale = Math.max(60, Math.min(5000, prev.scale * factor));
      return {
        scale: nextScale,
        cx: wu - (sx - rect.width * 0.5) / nextScale,
        cy: wv - (sy - rect.height * 0.5) / nextScale,
      };
    });
  };

  return (
    <div ref={wrapRef} className="skeleton-canvas-wrap">
      <canvas
        ref={canvasRef}
        className="skeleton-canvas"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
      />
      <div className="canvas-overlay-top">
        <div className="segmented-mini">
          <button
            className={profile === 'both' ? 'active' : ''}
            onClick={() => onProfileChange('both')}
            title="Show Front and Side turnaround profiles side-by-side"
          >
            Sheet (F+S)
          </button>
          <button
            className={profile === 'front' ? 'active' : ''}
            onClick={() => onProfileChange('front')}
          >
            Front
          </button>
          <button
            className={profile === 'side' ? 'active' : ''}
            onClick={() => onProfileChange('side')}
          >
            Side
          </button>
        </div>
        <button className="mini-btn" onClick={fitView} title="Fit nodes in view">
          Fit
        </button>
      </div>
      <div className="canvas-overlay-hint">
        {appMode === 'rig'
          ? selectedBoneName
            ? `Tap any edge to assign bone "${selectedBoneName}"`
            : 'Select a bone in the Rig panel, then tap edges'
          : pencilOnly
          ? 'Pencil edits nodes · Finger pans · 2-tap Undo · 3-tap Redo'
          : touchMode
          ? 'Drag node · Left rail = Radius · 2-tap Undo · 3-tap Redo'
          : toolMode === 'add'
          ? 'Tap canvas to extrude a new connected node'
          : 'Drag node · Drag orange ring for radius · Drop image for reference sheet'}
      </div>
    </div>
  );
};
