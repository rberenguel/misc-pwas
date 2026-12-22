import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bone,
  Box,
  BoxSelect,
  Columns2,
  Download,
  Eye,
  Film,
  Grid3x3,
  HelpCircle,
  Info,
  Layers,
  Monitor,
  MousePointer2,
  PanelRight,
  PenTool,
  PlusCircle,
  Redo2,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Tablet,
  Undo2,
  Upload,
} from 'lucide-react';
import { SkeletonCanvas } from './components/SkeletonCanvas';
import { Viewport3D, type Viewport3DHandle } from './components/Viewport3D';
import { InspectorPanel } from './components/InspectorPanel';
import { TouchThumbRail } from './components/TouchThumbRail';
import { CreditsModal } from './components/CreditsModal';
import { HelpModal } from './components/HelpModal';
import { PapercraftModal } from './experiments/papercraft/PapercraftModal';
import { EXAMPLE_MODELS, PART_PALETTE, RIG_TEMPLATES } from './model/presets';
import type {
  AnimationClipInfo,
  AnimationPayload,
  AppMode,
  DustComponent,
  DustDocument,
  DustNode,
  DustPart,
  MeshPayload,
  ProfileAxis,
  RenderStyle,
  ToolMode,
  ViewportLayout,
} from './model/types';
import {
  createEmptyDocument,
  createStarterDocument,
  createUuid,
  fixEdgeIds,
  getComponentForPart,
  parseDustXml,
  parseRigTemplateBones,
  serializeDustXml,
} from './model/xml';
import { parseGlbFile } from './model/glbImport';
import { engineClient } from './worker/engineClient';

const MAX_HISTORY = 40;

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
  const iPadOS =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return coarse || iPadOS;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function App() {
  const viewportRef = useRef<Viewport3DHandle>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const panesRef = useRef<HTMLDivElement>(null);
  const [splitRatio, setSplitRatio] = useState(0.46);
  const [isResizingSplit, setIsResizingSplit] = useState(false);

  const [engineReady, setEngineReady] = useState(false);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [isBuilding, setIsBuilding] = useState(false);

  const [doc, setDoc] = useState<DustDocument | null>(null);
  const [buildSeq, setBuildSeq] = useState(0);
  const [modelLoadSeq, setModelLoadSeq] = useState(0);
  const [activePresetId, setActivePresetId] = useState<string>('bird');
  const [history, setHistory] = useState<DustDocument[]>([]);
  const [future, setFuture] = useState<DustDocument[]>([]);

  const [mesh, setMesh] = useState<MeshPayload | null>(null);
  const rigXmlCacheRef = useRef<Record<string, string>>({});
  const [rigBonesTemplate, setRigBonesTemplate] = useState<{ name: string; parent: string }[]>([]);

  // Modes & UI state
  const [appMode, setAppMode] = useState<AppMode>('model');
  const [toolMode, setToolMode] = useState<ToolMode>('select');
  const [profile, setProfile] = useState<ProfileAxis>('front');
  const [layout, setLayout] = useState<ViewportLayout>('pip');
  const [pipPos, setPipPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [pipLarge, setPipLarge] = useState(false);
  const pipDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const [renderStyle, setRenderStyle] = useState<RenderStyle>('shaded');
  const [showWireframe, setShowWireframe] = useState(false);
  const [showBones, setShowBones] = useState(false);
  const [xrayMode, setXrayMode] = useState(false);
  const [paintedShading, setPaintedShading] = useState(true);
  const [exportOpen, setExportOpen] = useState(false);
  const [displayMenuOpen, setDisplayMenuOpen] = useState(false);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [papercraftOpen, setPapercraftOpen] = useState(false);
  const [touchMode, setTouchMode] = useState<boolean>(() => detectTouchDevice());
  const [pencilOnly, setPencilOnly] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(() => !detectTouchDevice());
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [gestureToast, setGestureToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setGestureToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setGestureToast(null), 1300);
  }, []);

  // Selection
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [selectedBoneName, setSelectedBoneName] = useState<string | null>(null);

  // Animation state
  const [availableAnimations, setAvailableAnimations] = useState<AnimationClipInfo[]>([]);
  const [activeAnimName, setActiveAnimName] = useState<string | null>(null);
  const [activeAnim, setActiveAnim] = useState<AnimationPayload | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(false);

  // Turnaround reference
  const [turnaroundUrl, setTurnaroundUrl] = useState<string | null>(null);
  const [turnaroundOpacity, setTurnaroundOpacity] = useState(0.42);
  const [turnaroundScale, setTurnaroundScale] = useState(1.0);
  const frontPhotoRef = useRef<HTMLImageElement | null>(null);
  const sidePhotoRef = useRef<HTMLImageElement | null>(null);

  const loadImageFile = (file: File): Promise<HTMLImageElement> =>
    new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = (e) => {
        URL.revokeObjectURL(url);
        reject(e);
      };
      img.src = url;
    });

  const handleUploadTurnaroundPair = async (frontFile: File | null, sideFile: File | null) => {
    try {
      if (frontFile) frontPhotoRef.current = await loadImageFile(frontFile);
      if (sideFile) sidePhotoRef.current = await loadImageFile(sideFile);
      const fImg = frontPhotoRef.current;
      const sImg = sidePhotoRef.current;
      if (!fImg && !sImg) return;
      // Composite into a standard 2:1 Dust3D turnaround sheet (Front left, Side right)
      const h = Math.max(fImg?.height ?? 0, sImg?.height ?? 0, 512);
      const clampedH = Math.min(h, 1600);
      const halfW = clampedH;
      const canvas = document.createElement('canvas');
      canvas.width = halfW * 2;
      canvas.height = clampedH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const drawCentered = (img: HTMLImageElement, offsetX: number) => {
        const scale = Math.min(halfW / img.width, clampedH / img.height);
        const dw = img.width * scale;
        const dh = img.height * scale;
        ctx.drawImage(img, offsetX + (halfW - dw) * 0.5, (clampedH - dh) * 0.5, dw, dh);
      };
      if (fImg) drawCentered(fImg, 0);
      if (sImg) drawCentered(sImg, halfW);
      setTurnaroundUrl(canvas.toDataURL('image/png'));
      setProfile('both');
    } catch (err) {
      console.error('Failed to stitch turnaround images:', err);
    }
  };

  // Build coalescing refs
  const buildInFlightRef = useRef(false);
  const queuedBuildRef = useRef<{ doc: DustDocument; shaded: boolean } | null>(null);

  // Load a rig XML template (cached in ref so it never invalidates closures or re-triggers builds)
  const getRigXml = useCallback(async (rigType: string): Promise<string> => {
    if (!rigType || !RIG_TEMPLATES[rigType]) return '';
    if (rigXmlCacheRef.current[rigType]) return rigXmlCacheRef.current[rigType];
    const resp = await fetch(RIG_TEMPLATES[rigType]);
    const text = await resp.text();
    rigXmlCacheRef.current[rigType] = text;
    return text;
  }, []);

  // Update template bone list whenever rigType changes
  useEffect(() => {
    let cancelled = false;
    if (!doc || !doc.rigType || !RIG_TEMPLATES[doc.rigType]) {
      setRigBonesTemplate([]);
      return;
    }
    getRigXml(doc.rigType).then((xml) => {
      if (!cancelled && xml) {
        setRigBonesTemplate(parseRigTemplateBones(xml));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [doc?.rigType, getRigXml]);

  // Run WASM build with automatic coalescing for buttery smooth dragging
  const triggerBuild = useCallback(
    async (targetDoc: DustDocument, shaded: boolean) => {
      if (!engineReady) return;
      if (buildInFlightRef.current) {
        queuedBuildRef.current = { doc: targetDoc, shaded };
        return;
      }
      buildInFlightRef.current = true;
      setIsBuilding(true);
      let current: { doc: DustDocument; shaded: boolean } | null = { doc: targetDoc, shaded };
      try {
        while (current) {
          const { doc: runDoc, shaded: runShaded } = current;
          current = null;
          const xml = serializeDustXml(runDoc);
          const rigXml = await getRigXml(runDoc.rigType);
          const result = await engineClient.generate(xml, rigXml, runShaded);
          setMesh(result);

          if (result.hasRig && result.rigType) {
            const clips = await engineClient.listAnimations(result.rigType);
            setAvailableAnimations(clips);
          } else {
            setAvailableAnimations([]);
            setActiveAnim(null);
            setActiveAnimName(null);
          }

          if (queuedBuildRef.current) {
            current = queuedBuildRef.current;
            queuedBuildRef.current = null;
          }
        }
      } catch (err: any) {
        console.error('WASM generate failed:', err);
      } finally {
        buildInFlightRef.current = false;
        queuedBuildRef.current = null;
        setIsBuilding(false);
      }
    },
    [engineReady, getRigXml]
  );

  // Initialize WASM engine & load default Rooster preset
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await engineClient.init();
        if (cancelled) return;
        setEngineReady(true);
        const resp = await fetch(EXAMPLE_MODELS[0].url);
        const xmlText = await resp.text();
        if (cancelled) return;
        const parsed = parseDustXml(xmlText);
        setDoc(parsed);
        setBuildSeq((n) => n + 1);
        setModelLoadSeq((n) => n + 1);
        const firstPartId = Object.keys(parsed.parts)[0] ?? null;
        setSelectedPartId(firstPartId);
        const firstNode = Object.values(parsed.nodes).find((n) => n.partId === firstPartId);
        setSelectedNodeId(firstNode?.id ?? null);
      } catch (err: any) {
        if (!cancelled) setEngineError(err?.message ?? String(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Re-run WASM mesh generation only on committed edits (buildSeq) or shading toggle —
  // NOT on every pointermove frame while dragging, keeping iPad cool and responsive!
  const docRef = useRef<DustDocument | null>(null);
  docRef.current = doc;
  useEffect(() => {
    if (!engineReady || !docRef.current || buildSeq === 0) return;
    triggerBuild(docRef.current, paintedShading);
  }, [buildSeq, paintedShading, engineReady, triggerBuild]);

  // Mode transitions: auto-toggle helpful overlays
  const handleModeChange = async (mode: AppMode) => {
    setAppMode(mode);
    if (mode === 'rig') {
      setShowBones(true);
      setXrayMode(true);
      setActiveAnim(null);
      setActiveAnimName(null);
    } else if (mode === 'animate') {
      setShowBones(false);
      setXrayMode(false);
      setLayout('3d');
      if (touchMode) setInspectorOpen(true);
      if (mesh?.hasRig && availableAnimations.length > 0 && !activeAnimName) {
        const preferred =
          availableAnimations.find((a) => a.name.endsWith('Walk')) ??
          availableAnimations.find((a) => a.name.endsWith('Idle')) ??
          availableAnimations[0];
        if (preferred) {
          handleSelectAnimation(preferred.name);
        }
      }
    } else {
      setShowBones(false);
      setXrayMode(false);
      setActiveAnim(null);
      setActiveAnimName(null);
      if (layout === '3d') setLayout('split');
    }
  };

  // Document mutation helper with undo history (triggers 3D WASM rebuild)
  const commitDoc = useCallback((updater: (prev: DustDocument) => DustDocument) => {
    setDoc((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      setHistory((h) => [...h.slice(-(MAX_HISTORY - 1)), prev]);
      setFuture([]);
      return next;
    });
    setBuildSeq((n) => n + 1);
  }, []);

  const handleUndo = () => {
    if (history.length === 0 || !doc) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setFuture((f) => [doc, ...f.slice(0, MAX_HISTORY - 1)]);
    setDoc(prev);
    setBuildSeq((n) => n + 1);
  };

  const handleRedo = () => {
    if (future.length === 0 || !doc) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setHistory((h) => [...h.slice(-(MAX_HISTORY - 1)), doc]);
    setDoc(next);
    setBuildSeq((n) => n + 1);
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a' && document.activeElement?.tagName !== 'INPUT') {
        if (doc && selectedPartId) {
          e.preventDefault();
          handleSelectPartNodes(selectedPartId);
        }
      } else if (e.key === 'a' && !e.metaKey && !e.ctrlKey && document.activeElement?.tagName !== 'INPUT') {
        setToolMode('add');
      } else if (e.key === 'b' && !e.metaKey && !e.ctrlKey && document.activeElement?.tagName !== 'INPUT') {
        setToolMode('box');
      } else if (e.key === 'v' && !e.metaKey && !e.ctrlKey && document.activeElement?.tagName !== 'INPUT') {
        setToolMode('select');
      } else if (e.key === 'Escape') {
        setSelectedNodeIds(selectedNodeId ? [selectedNodeId] : []);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && (selectedNodeIds.length > 0 || selectedNodeId) && document.activeElement?.tagName !== 'INPUT') {
        handleDeleteSelectedNodes();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [history, future, doc, selectedNodeId, selectedNodeIds, selectedPartId]);

  // Preset loading
  const handleLoadPreset = async (presetId: string) => {
    setActivePresetId(presetId);
    setActiveAnim(null);
    setActiveAnimName(null);
    await engineClient.clearImportedModels();
    await engineClient.resetCache();
    let nextDoc: DustDocument;
    if (presetId === 'empty') {
      nextDoc = createEmptyDocument();
      setToolMode('add');
    } else if (presetId === 'starter') {
      nextDoc = fixEdgeIds(createStarterDocument());
    } else {
      const preset = EXAMPLE_MODELS.find((m) => m.id === presetId);
      if (!preset) return;
      const resp = await fetch(preset.url);
      nextDoc = parseDustXml(await resp.text());
    }
    setHistory([]);
    setFuture([]);
    setDoc(nextDoc);
    setBuildSeq((n) => n + 1);
    setModelLoadSeq((n) => n + 1);
    const firstPartId = Object.keys(nextDoc.parts)[0] ?? null;
    setSelectedPartId(firstPartId);
    const firstNode = Object.values(nextDoc.nodes).find((n) => n.partId === firstPartId);
    setSelectedNodeId(firstNode?.id ?? null);
    setSelectedNodeIds(firstNode ? [firstNode.id] : []);
  };

  // Node & Part editing handlers
  const dragStartDocRef = useRef<DustDocument | null>(null);

  const handleMoveNode = useCallback(
    (nodeId: string, patch: Partial<Pick<DustNode, 'x' | 'y' | 'z' | 'radius'>>, commit: boolean) => {
      setDoc((prev) => {
        if (!prev) return prev;
        if (!dragStartDocRef.current && Object.keys(patch).length > 0) {
          dragStartDocRef.current = prev;
        }
        const existing = prev.nodes[nodeId];
        if (!existing) return prev;
        const next =
          Object.keys(patch).length > 0
            ? {
                ...prev,
                nodes: {
                  ...prev.nodes,
                  [nodeId]: { ...existing, ...patch },
                },
              }
            : prev;
        if (commit) {
          if (dragStartDocRef.current) {
            const snapshotBefore = dragStartDocRef.current;
            dragStartDocRef.current = null;
            setHistory((h) => [...h.slice(-(MAX_HISTORY - 1)), snapshotBefore]);
            setFuture([]);
          }
          setBuildSeq((n) => n + 1);
        }
        return next;
      });
    },
    []
  );

  const handleMoveNodesDelta = useCallback(
    (nodeIds: string[], delta: { dx?: number; dy?: number; dz?: number }, commit: boolean) => {
      const hasDelta = Boolean(delta.dx || delta.dy || delta.dz);
      setDoc((prev) => {
        if (!prev) return prev;
        if (!dragStartDocRef.current && hasDelta) {
          dragStartDocRef.current = prev;
        }
        let next = prev;
        if (hasDelta && nodeIds.length > 0) {
          const nodes = { ...prev.nodes };
          for (const nid of nodeIds) {
            const n = nodes[nid];
            if (!n) continue;
            nodes[nid] = {
              ...n,
              x: n.x + (delta.dx ?? 0),
              y: n.y + (delta.dy ?? 0),
              z: n.z + (delta.dz ?? 0),
            };
          }
          next = { ...prev, nodes };
        }
        if (commit) {
          if (dragStartDocRef.current) {
            const snapshotBefore = dragStartDocRef.current;
            dragStartDocRef.current = null;
            setHistory((h) => [...h.slice(-(MAX_HISTORY - 1)), snapshotBefore]);
            setFuture([]);
          }
          setBuildSeq((n) => n + 1);
        }
        return next;
      });
    },
    []
  );

  const handleUpdateNodeExtra = (nodeId: string, key: string, value: string | undefined) => {
    commitDoc((prev) => {
      const existing = prev.nodes[nodeId];
      if (!existing) return prev;
      const extra = { ...existing.extra };
      if (value === undefined) delete extra[key];
      else extra[key] = value;
      return {
        ...prev,
        nodes: { ...prev.nodes, [nodeId]: { ...existing, extra } },
      };
    });
  };

  const handleSelectNodes = (ids: string[], primaryId?: string | null) => {
    setSelectedNodeIds(ids);
    const prim = primaryId !== undefined ? primaryId : ids[0] ?? null;
    setSelectedNodeId(prim);
    if (prim && doc?.nodes[prim]) {
      setSelectedPartId(doc.nodes[prim].partId);
    }
  };

  const handleSelectPartNodes = (partId: string) => {
    if (!doc) return;
    const ids = Object.values(doc.nodes)
      .filter((n) => n.partId === partId)
      .map((n) => n.id);
    setSelectedPartId(partId);
    setSelectedNodeIds(ids);
    setSelectedNodeId(ids[0] ?? null);
    showToast(`Selected ${ids.length} node${ids.length !== 1 ? 's' : ''} in part`);
  };

  const handleSelectConnectedNodes = (startNodeId: string) => {
    if (!doc || !doc.nodes[startNodeId]) return;
    const visited = new Set<string>([startNodeId]);
    const queue = [startNodeId];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const e of Object.values(doc.edges)) {
        if (e.from === cur && !visited.has(e.to)) {
          visited.add(e.to);
          queue.push(e.to);
        } else if (e.to === cur && !visited.has(e.from)) {
          visited.add(e.from);
          queue.push(e.from);
        }
      }
    }
    const ids = Array.from(visited);
    setSelectedNodeIds(ids);
    setSelectedNodeId(startNodeId);
    setSelectedPartId(doc.nodes[startNodeId].partId);
    showToast(`Selected ${ids.length} connected node${ids.length !== 1 ? 's' : ''}`);
  };

  const handleConnectSelectedNodes = () => {
    if (!doc) return;
    const ids = Array.from(new Set(selectedNodeIds.length > 0 ? selectedNodeIds : selectedNodeId ? [selectedNodeId] : []));
    if (ids.length !== 2) return;
    const [aId, bId] = ids;
    const a = doc.nodes[aId];
    const b = doc.nodes[bId];
    if (!a || !b || a.partId !== b.partId) {
      showToast('Nodes must belong to the same part');
      return;
    }
    const already = Object.values(doc.edges).some(
      (e) => (e.from === aId && e.to === bId) || (e.from === bId && e.to === aId)
    );
    if (already) {
      showToast('Nodes are already connected');
      return;
    }
    const aHasOut = Object.values(doc.edges).some((e) => e.partId === a.partId && e.from === aId);
    const bHasOut = Object.values(doc.edges).some((e) => e.partId === a.partId && e.from === bId);
    const fromId = aHasOut && !bHasOut ? bId : aId;
    const toId = fromId === aId ? bId : aId;
    commitDoc((prev) => {
      const edgeId = createUuid();
      return {
        ...prev,
        edges: {
          ...prev.edges,
          [edgeId]: { id: edgeId, partId: a.partId, from: fromId, to: toId, extra: {} },
        },
      };
    });
    showToast('Connected 2 nodes');
  };

  const handleCenterSelectedOnAxis = () => {
    const ids = Array.from(new Set(selectedNodeIds.length > 0 ? selectedNodeIds : selectedNodeId ? [selectedNodeId] : []));
    if (ids.length === 0) return;
    commitDoc((prev) => {
      const nodes = { ...prev.nodes };
      for (const nid of ids) {
        if (nodes[nid]) nodes[nid] = { ...nodes[nid], x: prev.originX };
      }
      return { ...prev, nodes };
    });
    showToast(`Centered ${ids.length} node${ids.length > 1 ? 's' : ''} on X = 0`);
  };

  const handleScaleSelectedRadius = (factor: number) => {
    const ids = Array.from(new Set(selectedNodeIds.length > 0 ? selectedNodeIds : selectedNodeId ? [selectedNodeId] : []));
    if (ids.length === 0) return;
    commitDoc((prev) => {
      const nodes = { ...prev.nodes };
      for (const nid of ids) {
        const n = nodes[nid];
        if (!n) continue;
        nodes[nid] = { ...n, radius: Math.max(0.005, Math.min(0.6, n.radius * factor)) };
      }
      return { ...prev, nodes };
    });
  };

  const handleDeleteSelectedNodes = () => {
    const ids = new Set(selectedNodeIds.length > 0 ? selectedNodeIds : selectedNodeId ? [selectedNodeId] : []);
    if (ids.size === 0) return;
    commitDoc((prev) => {
      const nodes = { ...prev.nodes };
      for (const nid of ids) delete nodes[nid];
      const edges: typeof prev.edges = {};
      for (const [eid, e] of Object.entries(prev.edges)) {
        if (!ids.has(e.from) && !ids.has(e.to)) edges[eid] = e;
      }
      return { ...prev, nodes, edges };
    });
    setSelectedNodeIds([]);
    setSelectedNodeId(null);
  };

  const handleAddNode = (x: number, y: number, z: number, fromNodeId: string | null) => {
    commitDoc((prev) => {
      const fromNode = fromNodeId ? prev.nodes[fromNodeId] : null;
      let partId = fromNode?.partId ?? selectedPartId;
      const parts = { ...prev.parts };
      const components = { ...prev.components };
      let rootChildren = [...prev.rootChildren];

      if (!partId || !parts[partId]) {
        partId = createUuid();
        const compId = createUuid();
        parts[partId] = {
          id: partId,
          visible: true,
          locked: false,
          disabled: false,
          xMirrored: false,
          subdived: true,
          rounded: true,
          chamfered: false,
          cutFace: 'Quad',
          target: 'Model',
          extra: {},
        };
        components[compId] = {
          id: compId,
          name: `Part ${Object.keys(parts).length}`,
          linkData: partId,
          linkDataType: 'partId',
          color: PART_PALETTE[Object.keys(parts).length % PART_PALETTE.length],
          combineMode: 'Normal',
          smoothCutoffDegrees: 120,
          expanded: false,
          children: [],
          extra: {},
        };
        rootChildren.push(compId);
      }

      const newNodeId = createUuid();
      const newNode: DustNode = {
        id: newNodeId,
        partId,
        x,
        y,
        z,
        radius: fromNode ? fromNode.radius : 0.055,
        extra: {},
      };

      const edges = { ...prev.edges };
      if (fromNode && fromNode.partId === partId) {
        const hasOutgoing = Object.values(edges).some(
          (e) => e.partId === partId && e.from === fromNode.id
        );
        const hasIncoming = Object.values(edges).some(
          (e) => e.partId === partId && e.to === fromNode.id
        );
        if (hasOutgoing && hasIncoming) {
          // Middle node already has 2 connections — Dust3D parts are linear tubes,
          // so start a new overlapping branch part that boolean-unions seamlessly.
          const branchPartId = createUuid();
          const branchCompId = createUuid();
          const anchorNodeId = createUuid();
          const branchEdgeId = createUuid();
          const parentComp = getComponentForPart(prev, partId);
          parts[branchPartId] = {
            id: branchPartId,
            visible: true,
            locked: false,
            disabled: false,
            xMirrored: false,
            subdived: true,
            rounded: true,
            chamfered: false,
            cutFace: 'Quad',
            target: 'Model',
            extra: {},
          };
          components[branchCompId] = {
            id: branchCompId,
            name: `Branch ${Object.keys(parts).length}`,
            linkData: branchPartId,
            linkDataType: 'partId',
            color: parentComp?.color ?? PART_PALETTE[Object.keys(parts).length % PART_PALETTE.length],
            combineMode: 'Normal',
            smoothCutoffDegrees: 120,
            expanded: false,
            children: [],
            extra: {},
          };
          rootChildren.push(branchCompId);
          newNode.partId = branchPartId;
          const anchorNode: DustNode = {
            id: anchorNodeId,
            partId: branchPartId,
            x: fromNode.x,
            y: fromNode.y,
            z: fromNode.z,
            radius: Math.max(0.01, fromNode.radius * 0.85),
            extra: {},
          };
          edges[branchEdgeId] = {
            id: branchEdgeId,
            partId: branchPartId,
            from: anchorNodeId,
            to: newNodeId,
            extra: {},
          };
          setSelectedNodeId(newNodeId);
          setSelectedNodeIds([newNodeId]);
          setSelectedPartId(branchPartId);
          showToast('Started new branch part');
          return {
            ...prev,
            nodes: { ...prev.nodes, [anchorNodeId]: anchorNode, [newNodeId]: newNode },
            edges,
            parts,
            components,
            rootChildren,
          };
        }
        // Dust3D's MeshGenerator stores part chains as directed map[from] = to.
        // If fromNode already has an outgoing edge (it's the head of the chain),
        // prepend the new node (newNode -> fromNode) so we don't overwrite its link!
        const edgeId = createUuid();
        edges[edgeId] = {
          id: edgeId,
          partId,
          from: hasOutgoing ? newNodeId : fromNode.id,
          to: hasOutgoing ? fromNode.id : newNodeId,
          extra: {},
        };
      }

      setSelectedNodeId(newNodeId);
      setSelectedNodeIds([newNodeId]);
      setSelectedPartId(partId);

      return {
        ...prev,
        nodes: { ...prev.nodes, [newNodeId]: newNode },
        edges,
        parts,
        components,
        rootChildren,
      };
    });
  };

  const handleInsertNodeOnEdge = (edgeId: string, t: number) => {
    commitDoc((prev) => {
      const edge = prev.edges[edgeId];
      if (!edge) return prev;
      const n1 = prev.nodes[edge.from];
      const n2 = prev.nodes[edge.to];
      if (!n1 || !n2) return prev;
      const clampedT = Math.max(0.05, Math.min(0.95, t));
      const midId = createUuid();
      const midNode: DustNode = {
        id: midId,
        partId: edge.partId,
        x: n1.x + (n2.x - n1.x) * clampedT,
        y: n1.y + (n2.y - n1.y) * clampedT,
        z: n1.z + (n2.z - n1.z) * clampedT,
        radius: Math.max(0.005, n1.radius + (n2.radius - n1.radius) * clampedT),
        extra: {},
      };
      const edges = { ...prev.edges };
      delete edges[edgeId];
      const e1Id = createUuid();
      const e2Id = createUuid();
      edges[e1Id] = {
        id: e1Id,
        partId: edge.partId,
        from: edge.from,
        to: midId,
        boneName: edge.boneName,
        extra: {},
      };
      edges[e2Id] = {
        id: e2Id,
        partId: edge.partId,
        from: midId,
        to: edge.to,
        boneName: edge.boneName,
        extra: {},
      };
      setSelectedNodeId(midId);
      setSelectedNodeIds([midId]);
      setSelectedPartId(edge.partId);
      return {
        ...prev,
        nodes: { ...prev.nodes, [midId]: midNode },
        edges,
      };
    });
    showToast('Inserted node on edge');
  };

  const handleDeleteEdge = (edgeId: string) => {
    commitDoc((prev) => {
      if (!prev.edges[edgeId]) return prev;
      const edges = { ...prev.edges };
      delete edges[edgeId];
      return { ...prev, edges };
    });
    showToast('Broke edge');
  };

  const handleDeleteNode = (nodeId: string) => {
    commitDoc((prev) => {
      const nodes = { ...prev.nodes };
      delete nodes[nodeId];
      const edges: typeof prev.edges = {};
      for (const [eid, e] of Object.entries(prev.edges)) {
        if (e.from !== nodeId && e.to !== nodeId) edges[eid] = e;
      }
      return { ...prev, nodes, edges };
    });
    setSelectedNodeIds((prev) => prev.filter((id) => id !== nodeId));
    setSelectedNodeId(null);
  };

  const handleUpdatePart = (partId: string, patch: Partial<DustPart>) => {
    commitDoc((prev) => {
      const existing = prev.parts[partId];
      if (!existing) return prev;
      return {
        ...prev,
        parts: { ...prev.parts, [partId]: { ...existing, ...patch } },
      };
    });
  };

  const handleUpdateComponent = (compId: string, patch: Partial<DustComponent>) => {
    commitDoc((prev) => {
      const existing = prev.components[compId];
      if (!existing) return prev;
      return {
        ...prev,
        components: { ...prev.components, [compId]: { ...existing, ...patch } },
      };
    });
  };

  const handleAddPart = () => {
    commitDoc((prev) => {
      const partId = createUuid();
      const compId = createUuid();
      const n1 = createUuid();
      const n2 = createUuid();
      const e1 = createUuid();
      const idx = Object.keys(prev.parts).length;
      const offsetX = 0.08 + (idx % 4) * 0.03;

      const part: DustPart = {
        id: partId,
        visible: true,
        locked: false,
        disabled: false,
        xMirrored: false,
        subdived: true,
        rounded: true,
        chamfered: false,
        cutFace: 'Quad',
        target: 'Model',
        extra: {},
      };
      const comp: DustComponent = {
        id: compId,
        name: `Part ${idx + 1}`,
        linkData: partId,
        linkDataType: 'partId',
        color: PART_PALETTE[idx % PART_PALETTE.length],
        combineMode: 'Normal',
        smoothCutoffDegrees: 120,
        expanded: false,
        children: [],
        extra: {},
      };

      setSelectedPartId(partId);
      setSelectedNodeId(n2);
      setToolMode('add');

      return {
        ...prev,
        nodes: {
          ...prev.nodes,
          [n1]: { id: n1, partId, x: prev.originX + offsetX, y: prev.originY - 0.08, z: prev.originZ, radius: 0.05, extra: {} },
          [n2]: { id: n2, partId, x: prev.originX + offsetX, y: prev.originY + 0.08, z: prev.originZ, radius: 0.045, extra: {} },
        },
        edges: {
          ...prev.edges,
          [e1]: { id: e1, partId, from: n1, to: n2, extra: {} },
        },
        parts: { ...prev.parts, [partId]: part },
        components: { ...prev.components, [compId]: comp },
        rootChildren: [...prev.rootChildren, compId],
      };
    });
  };

  const handleDeletePart = (partId: string) => {
    const existingPart = doc?.parts[partId];
    const importedId = existingPart?.extra?.importedModelId;
    if (importedId) {
      engineClient.removeImportedModel(importedId).catch(() => {});
    }
    commitDoc((prev) => {
      const parts = { ...prev.parts };
      delete parts[partId];
      const nodes: typeof prev.nodes = {};
      for (const [nid, n] of Object.entries(prev.nodes)) {
        if (n.partId !== partId) nodes[nid] = n;
      }
      const edges: typeof prev.edges = {};
      for (const [eid, e] of Object.entries(prev.edges)) {
        if (e.partId !== partId) edges[eid] = e;
      }
      const components = { ...prev.components };
      const removedCompIds = new Set<string>();
      for (const [cid, c] of Object.entries(components)) {
        if (c.linkDataType === 'partId' && c.linkData === partId) {
          removedCompIds.add(cid);
          delete components[cid];
        }
      }
      const rootChildren = prev.rootChildren.filter((id) => !removedCompIds.has(id));
      for (const c of Object.values(components)) {
        c.children = c.children.filter((id) => !removedCompIds.has(id));
      }
      return { ...prev, parts, nodes, edges, components, rootChildren };
    });
    setSelectedNodeId(null);
    setSelectedPartId(null);
  };

  const handleSelectPart = (partId: string) => {
    setSelectedPartId(partId);
    if (!doc) return;
    const firstNode = Object.values(doc.nodes).find((n) => n.partId === partId);
    setSelectedNodeId(firstNode?.id ?? null);
    setSelectedNodeIds(firstNode ? [firstNode.id] : []);
  };

  // Rigging handlers
  const handleAssignEdgeBone = (edgeId: string, boneName: string) => {
    commitDoc((prev) => {
      const edge = prev.edges[edgeId];
      if (!edge) return prev;
      return {
        ...prev,
        edges: { ...prev.edges, [edgeId]: { ...edge, boneName } },
      };
    });
  };

  const handleAssignPartToBone = (partId: string, boneName: string) => {
    commitDoc((prev) => {
      const edges = { ...prev.edges };
      for (const [eid, e] of Object.entries(edges)) {
        if (e.partId === partId) edges[eid] = { ...e, boneName };
      }
      return { ...prev, edges };
    });
  };

  // Procedural animation generation
  const handleSelectAnimation = async (clipName: string) => {
    setActiveAnimName(clipName);
    setIsPlaying(true);
    setScrubTime(null);
    try {
      const payload = await engineClient.generateAnimation(clipName, true);
      if (payload.success) {
        setActiveAnim(payload);
      }
    } catch (err) {
      console.error('Animation generation failed:', err);
    }
  };

  const handleApplyMirror = (partId: string) => {
    if (!doc) return;
    const srcPart = doc.parts[partId];
    if (!srcPart || !srcPart.xMirrored) return;
    const srcComp = getComponentForPart(doc, partId);

    commitDoc((prev) => {
      const p = prev.parts[partId];
      if (!p || !p.xMirrored) return prev;
      const newPartId = createUuid();
      const newCompId = createUuid();

      const parts = {
        ...prev.parts,
        [partId]: { ...p, xMirrored: false },
        [newPartId]: {
          ...p,
          id: newPartId,
          xMirrored: false,
          extra: { ...p.extra },
        },
      };

      const nodeIdMap: Record<string, string> = {};
      const nodes = { ...prev.nodes };
      for (const n of Object.values(prev.nodes)) {
        if (n.partId !== partId) continue;
        const nid = createUuid();
        nodeIdMap[n.id] = nid;
        nodes[nid] = {
          ...n,
          id: nid,
          partId: newPartId,
          x: 2 * prev.originX - n.x,
          extra: { ...n.extra },
        };
      }

      const swapSide = (bone?: string) => {
        if (!bone) return undefined;
        if (bone.includes('Left')) return bone.replace('Left', 'Right');
        if (bone.includes('Right')) return bone.replace('Right', 'Left');
        return bone;
      };

      const edges = { ...prev.edges };
      for (const e of Object.values(prev.edges)) {
        if (e.partId !== partId) continue;
        const from = nodeIdMap[e.from];
        const to = nodeIdMap[e.to];
        if (!from || !to) continue;
        const eid = createUuid();
        edges[eid] = {
          ...e,
          id: eid,
          partId: newPartId,
          from,
          to,
          boneName: swapSide(e.boneName),
          extra: { ...e.extra },
        };
      }

      const components = { ...prev.components };
      const baseName = srcComp?.name || 'Part';
      components[newCompId] = {
        id: newCompId,
        name: `${baseName} (R)`,
        linkData: newPartId,
        linkDataType: 'partId',
        color: srcComp?.color ?? '#e4e2dd',
        combineMode: srcComp?.combineMode ?? 'Normal',
        smoothCutoffDegrees: srcComp?.smoothCutoffDegrees,
        expanded: false,
        children: [],
        extra: srcComp ? { ...srcComp.extra } : {},
      };

      // Insert mirrored component right next to the original in its parent (or root)
      const rootChildren = [...prev.rootChildren];
      let inserted = false;
      if (srcComp) {
        const rootIdx = rootChildren.indexOf(srcComp.id);
        if (rootIdx !== -1) {
          rootChildren.splice(rootIdx + 1, 0, newCompId);
          inserted = true;
        } else {
          for (const [cid, c] of Object.entries(components)) {
            const idx = c.children.indexOf(srcComp.id);
            if (idx !== -1) {
              const nextChildren = [...c.children];
              nextChildren.splice(idx + 1, 0, newCompId);
              components[cid] = { ...c, children: nextChildren };
              inserted = true;
              break;
            }
          }
        }
      }
      if (!inserted) rootChildren.push(newCompId);

      return { ...prev, parts, nodes, edges, components, rootChildren };
    });
    showToast('Materialized mirror into separate part');
  };

  const handleCloseLoop = (partId: string) => {
    if (!doc) return;
    const partNodes = Object.values(doc.nodes).filter((n) => n.partId === partId);
    if (partNodes.length < 3) {
      showToast('Need at least 3 nodes to close a loop');
      return;
    }
    const outDeg: Record<string, number> = {};
    const inDeg: Record<string, number> = {};
    for (const n of partNodes) {
      outDeg[n.id] = 0;
      inDeg[n.id] = 0;
    }
    for (const e of Object.values(doc.edges)) {
      if (e.partId === partId) {
        if (outDeg[e.from] !== undefined) outDeg[e.from]++;
        if (inDeg[e.to] !== undefined) inDeg[e.to]++;
      }
    }
    const endpoints = partNodes.filter((n) => outDeg[n.id] + inDeg[n.id] === 1);
    if (endpoints.length !== 2) {
      showToast(endpoints.length === 0 ? 'Loop is already closed' : 'Connect nodes in a single chain first');
      return;
    }
    // Orient closing edge from tail (outDeg === 0) to head (inDeg === 0)
    const tail = endpoints.find((n) => outDeg[n.id] === 0) ?? endpoints[0];
    const head = endpoints.find((n) => n.id !== tail.id) ?? endpoints[1];
    commitDoc((prev) => {
      const edgeId = createUuid();
      return {
        ...prev,
        edges: {
          ...prev.edges,
          [edgeId]: {
            id: edgeId,
            partId,
            from: tail.id,
            to: head.id,
            extra: {},
          },
        },
      };
    });
    showToast('Closed stitching loop');
  };

  const handleImportGlb = async (file: File) => {
    try {
      const parsed = await parseGlbFile(file);
      const modelId = createUuid();
      await engineClient.setImportedModel(
        modelId,
        parsed.positions,
        parsed.normals,
        parsed.indices,
        parsed.colors
      );
      commitDoc((prev) => {
        const partId = createUuid();
        const compId = createUuid();
        const n1 = createUuid();
        const n2 = createUuid();
        const e1 = createUuid();
        const halfH = 0.14;
        const aspectR = Math.max(
          0.025,
          Math.min(0.18, (Math.max(parsed.width, parsed.depth) / parsed.height) * halfH)
        );
        const part: DustPart = {
          id: partId,
          visible: true,
          locked: false,
          disabled: false,
          xMirrored: false,
          subdived: false,
          rounded: false,
          chamfered: false,
          cutFace: 'Quad',
          target: 'ImportedModel',
          extra: { importedModelId: modelId },
        };
        const comp: DustComponent = {
          id: compId,
          name: parsed.name,
          linkData: partId,
          linkDataType: 'partId',
          color: '#e4e2dd',
          combineMode: 'Normal',
          smoothCutoffDegrees: 0,
          expanded: false,
          children: [],
          extra: {},
        };
        setSelectedPartId(partId);
        setSelectedNodeId(n1);
        setToolMode('select');
        return {
          ...prev,
          nodes: {
            ...prev.nodes,
            [n1]: { id: n1, partId, x: prev.originX, y: prev.originY + halfH, z: prev.originZ, radius: aspectR, extra: {} },
            [n2]: { id: n2, partId, x: prev.originX, y: prev.originY - halfH, z: prev.originZ, radius: aspectR, extra: {} },
          },
          edges: {
            ...prev.edges,
            [e1]: { id: e1, partId, from: n1, to: n2, extra: {} },
          },
          parts: { ...prev.parts, [partId]: part },
          components: { ...prev.components, [compId]: comp },
          rootChildren: [...prev.rootChildren, compId],
        };
      });
      showToast(`Imported ${parsed.name} (${parsed.triangleCount} tris)`);
    } catch (err: any) {
      alert(`GLB import failed: ${err?.message ?? err}`);
    }
  };

  // File Import (.ds3, .xml, .glb, .gltf, or turnaround image)
  const handleImportFile = async (file: File) => {
    try {
      if (/\.(glb|gltf)$/i.test(file.name)) {
        await handleImportGlb(file);
        return;
      }
      if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(file.name)) {
        frontPhotoRef.current = null;
        sidePhotoRef.current = null;
        setTurnaroundUrl(URL.createObjectURL(file));
        setProfile('both');
        return;
      }
      await engineClient.clearImportedModels();
      await engineClient.resetCache();
      setActiveAnim(null);
      setActiveAnimName(null);
      if (file.name.toLowerCase().endsWith('.ds3')) {
        const buf = await file.arrayBuffer();
        const res = await engineClient.readDs3(buf);
        if (!res.success) {
          alert(`Failed to read .ds3: ${res.error}`);
          return;
        }
        const parsed = parseDustXml(res.modelXml);
        setDoc(parsed);
        setBuildSeq((n) => n + 1);
        setModelLoadSeq((n) => n + 1);
        setActivePresetId('custom');
        if (res.canvasPng && res.canvasPng.byteLength > 0) {
          const blob = new Blob([res.canvasPng.slice().buffer], { type: 'image/png' });
          setTurnaroundUrl(URL.createObjectURL(blob));
        }
      } else {
        const text = await file.text();
        const parsed = parseDustXml(text);
        setDoc(parsed);
        setBuildSeq((n) => n + 1);
        setModelLoadSeq((n) => n + 1);
        setActivePresetId('custom');
      }
    } catch (err: any) {
      alert(`Import failed: ${err?.message ?? err}`);
    }
  };

  // Exports (.ds3, .glb, .obj)
  const handleExportDs3 = async () => {
    setExportOpen(false);
    if (!doc) return;
    const xml = serializeDustXml(doc);
    const bytes = await engineClient.writeDs3(xml);
    downloadBlob(new Blob([bytes.slice().buffer], { type: 'application/octet-stream' }), `dust3d-${activePresetId}.ds3`);
  };

  const handleExportGlb = async () => {
    setExportOpen(false);
    if (!viewportRef.current) return;
    const blob = await viewportRef.current.exportGlb();
    downloadBlob(blob, `dust3d-${activePresetId}.glb`);
  };

  const handleExportStl = () => {
    setExportOpen(false);
    if (!viewportRef.current) return;
    const blob = viewportRef.current.exportStl(100);
    downloadBlob(blob, `dust3d-${activePresetId}-100mm.stl`);
  };

  const handleExportObj = async () => {
    setExportOpen(false);
    const objText = await engineClient.exportObj();
    downloadBlob(new Blob([objText], { type: 'text/plain' }), `dust3d-${activePresetId}.obj`);
  };

  const selectedNode = doc && selectedNodeId ? doc.nodes[selectedNodeId] ?? null : null;
  const activePartId = selectedNode?.partId ?? selectedPartId;
  const activePart = doc && activePartId ? doc.parts[activePartId] ?? null : null;
  const activeComp = doc && activePartId ? getComponentForPart(doc, activePartId) ?? null : null;

  const toggleTouchMode = () => {
    setTouchMode((prev) => {
      const next = !prev;
      setInspectorOpen(!next);
      setDisplayMenuOpen(false);
      setExportOpen(false);
      showToast(next ? 'iPad Touch Mode' : 'Desktop Mode');
      return next;
    });
  };

  return (
    <div
      className={`studio-shell ${touchMode ? 'touch-mode' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={() => setIsDraggingFile(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingFile(false);
        const file = e.dataTransfer.files?.[0];
        if (file) handleImportFile(file);
      }}
    >
      {isDraggingFile && <div className="drop-overlay">Drop .ds3, .xml, or turnaround reference image</div>}

      {/* Top Bar */}
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand">
            <Box size={18} color="#38d9a9" />
            <span>Dust3D</span>
            <span className="brand-badge">WASM</span>
          </div>

          <select
            className="preset-select"
            value={activePresetId}
            onChange={(e) => handleLoadPreset(e.target.value)}
            aria-label="Load model"
          >
            {EXAMPLE_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} ({m.subtitle})
              </option>
            ))}
            <option value="starter">New Blank Starter</option>
            <option value="empty">Empty Canvas</option>
            {activePresetId === 'custom' && <option value="custom">Imported Model</option>}
          </select>
        </div>

        <div className="topbar-center">
          <div className="mode-tabs" role="tablist">
            <button
              role="tab"
              aria-selected={appMode === 'model'}
              className={appMode === 'model' ? 'active' : ''}
              onClick={() => handleModeChange('model')}
            >
              <Layers size={14} /> Model
            </button>
            <button
              role="tab"
              aria-selected={appMode === 'rig'}
              className={appMode === 'rig' ? 'active' : ''}
              onClick={() => handleModeChange('rig')}
            >
              <Bone size={14} /> Rig
            </button>
            <button
              role="tab"
              aria-selected={appMode === 'animate'}
              className={appMode === 'animate' ? 'active' : ''}
              onClick={() => handleModeChange('animate')}
            >
              <Film size={14} /> Animate
            </button>
          </div>
        </div>

        <div className="topbar-right">
          {!touchMode && (
            <>
              <button
                className="top-btn"
                onClick={handleUndo}
                disabled={history.length === 0}
                title="Undo (Ctrl/Cmd+Z)"
              >
                <Undo2 size={15} />
              </button>
              <button
                className="top-btn"
                onClick={handleRedo}
                disabled={future.length === 0}
                title="Redo (Ctrl/Cmd+Shift+Z)"
              >
                <Redo2 size={15} />
              </button>
            </>
          )}

          {touchMode && (
            <div className="dropdown-wrap">
              <button
                className={`top-btn ${displayMenuOpen ? 'active' : ''}`}
                onClick={() => {
                  setDisplayMenuOpen((v) => !v);
                  setExportOpen(false);
                }}
                title="Viewport display & Apple Pencil options"
              >
                <Eye size={16} />
                <span>View</span>
              </button>
              {displayMenuOpen && (
                <div className="dropdown-menu display-popover">
                  <div className="popover-label">Layout</div>
                  <div className="popover-row">
                    {(['split', 'canvas', '3d'] as ViewportLayout[]).map((l) => (
                      <button
                        key={l}
                        className={`popover-seg ${layout === l ? 'active' : ''}`}
                        onClick={() => setLayout(l)}
                      >
                        {l === 'split' ? 'Split' : l === 'canvas' ? '2D' : '3D'}
                      </button>
                    ))}
                  </div>
                  <div className="popover-label">Shading</div>
                  <div className="popover-row">
                    {(['shaded', 'clay', 'wireframe'] as RenderStyle[]).map((s) => (
                      <button
                        key={s}
                        className={`popover-seg ${renderStyle === s ? 'active' : ''}`}
                        onClick={() => setRenderStyle(s)}
                      >
                        {s.charAt(0).toUpperCase() + s.slice(1)}
                      </button>
                    ))}
                  </div>
                  <div className="popover-label">Overlays &amp; Input</div>
                  <div className="popover-grid">
                    <button
                      className={`popover-toggle ${showWireframe ? 'active' : ''}`}
                      onClick={() => setShowWireframe((v) => !v)}
                    >
                      <Grid3x3 size={15} /> Wire
                    </button>
                    <button
                      className={`popover-toggle ${paintedShading ? 'active' : ''}`}
                      onClick={() => setPaintedShading((v) => !v)}
                    >
                      <Sparkles size={15} /> AO Shade
                    </button>
                    <button
                      className={`popover-toggle ${showBones ? 'active' : ''}`}
                      onClick={() => setShowBones((v) => !v)}
                    >
                      <Bone size={15} /> Bones
                    </button>
                    <button
                      className={`popover-toggle ${xrayMode ? 'active' : ''}`}
                      onClick={() => setXrayMode((v) => !v)}
                    >
                      <Eye size={15} /> X-Ray
                    </button>
                  </div>
                  <button
                    className={`popover-toggle full ${pencilOnly ? 'active' : ''}`}
                    onClick={() => {
                      setPencilOnly((v) => !v);
                      showToast(!pencilOnly ? 'Apple Pencil Only ON' : 'Apple Pencil Only OFF');
                    }}
                  >
                    <PenTool size={15} /> Apple Pencil Only (Finger Pans)
                  </button>
                </div>
              )}
            </div>
          )}

          <button
            className="top-btn"
            onClick={() => fileInputRef.current?.click()}
            title="Import .glb, .ds3, .xml, or turnaround image"
          >
            <Upload size={touchMode ? 16 : 14} />
            <span>Import</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".glb,.gltf,.ds3,.xml,image/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleImportFile(f);
              e.target.value = '';
            }}
          />

          <div className="dropdown-wrap">
            <button
              className={`top-btn ${exportOpen ? 'active' : ''}`}
              onClick={() => {
                setExportOpen((v) => !v);
                setDisplayMenuOpen(false);
              }}
            >
              <Download size={touchMode ? 16 : 14} />
              <span>Export</span>
            </button>
            {exportOpen && (
              <div className="dropdown-menu">
                <button onClick={handleExportStl}>
                  <span>Export STL</span>
                  <small>3D Print · 100mm Z-up</small>
                </button>
                <button onClick={handleExportGlb}>
                  <span>Export GLB</span>
                  <small>Three.js / Game Engine</small>
                </button>
                <button onClick={handleExportObj}>
                  <span>Export OBJ</span>
                  <small>Quads + Vertex Color</small>
                </button>
                <button onClick={handleExportDs3}>
                  <span>Export DS3</span>
                  <small>Dust3D Project</small>
                </button>
                <button
                  onClick={() => {
                    setExportOpen(false);
                    setPapercraftOpen(true);
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Scissors size={13} color="#ffa94d" /> Papercraft Cut Sheet
                  </span>
                  <small>Beta · PDF / SVG</small>
                </button>
              </div>
            )}
          </div>

          <button
            className={`top-btn ${touchMode ? 'active' : ''}`}
            onClick={toggleTouchMode}
            title={touchMode ? 'Switch to compact Desktop UI' : 'Switch to iPad / Touch UI'}
          >
            {touchMode ? <Tablet size={16} /> : <Monitor size={14} />}
            <span>{touchMode ? 'iPad' : 'Desktop'}</span>
          </button>

          {touchMode && (
            <button
              className={`top-btn ${inspectorOpen ? 'active' : ''}`}
              onClick={() => setInspectorOpen((v) => !v)}
              title="Toggle Inspector drawer"
            >
              <PanelRight size={16} />
              <span>{appMode === 'model' ? 'Parts' : appMode === 'rig' ? 'Rig' : 'Clips'}</span>
            </button>
          )}

          <button
            className="top-btn"
            onClick={() => setHelpOpen(true)}
            title="Help & Dust3D Tutorials"
            aria-label="Help and Tutorials"
          >
            <HelpCircle size={touchMode ? 16 : 14} />
          </button>

          <button
            className="top-btn"
            onClick={() => setCreditsOpen(true)}
            title="About Dust3D Web & Attribution"
            aria-label="Credits and Attribution"
          >
            <Info size={touchMode ? 16 : 14} />
          </button>
        </div>
      </header>

      {/* Secondary Tool & Viewport Bar (Desktop mode only; Touch mode uses Left Thumb Rail + View popover) */}
      {!touchMode && (
      <div className="subbar">
        <div className="subbar-group">
          {appMode === 'model' && (
            <>
              <button
                className={`pill-btn ${toolMode === 'select' ? 'active' : ''}`}
                onClick={() => setToolMode('select')}
                title="Select & Move Nodes (V)"
              >
                <MousePointer2 size={13} /> Select
              </button>
              <button
                className={`pill-btn ${toolMode === 'box' ? 'active' : ''}`}
                onClick={() => setToolMode('box')}
                title="Box Select Multiple Nodes (B)"
              >
                <BoxSelect size={13} /> Box
              </button>
              <button
                className={`pill-btn ${toolMode === 'add' ? 'active' : ''}`}
                onClick={() => setToolMode('add')}
                title="Add / Extrude Nodes (A)"
              >
                <PenTool size={13} /> Add Node
              </button>
              <button className="pill-btn" onClick={handleAddPart} title="Create a new part">
                <PlusCircle size={13} /> New Part
              </button>
            </>
          )}

          <div className="segmented-mini" style={{ marginLeft: 4 }}>
            <button
              className={layout === 'split' ? 'active' : ''}
              onClick={() => setLayout('split')}
              title="Split 2D + 3D view"
            >
              <Columns2 size={13} />
            </button>
            <button
              className={layout === 'pip' ? 'active' : ''}
              onClick={() => setLayout('pip')}
              title="Full 2D canvas with floating mini 3D preview"
            >
              Mini 3D
            </button>
            <button
              className={layout === 'canvas' ? 'active' : ''}
              onClick={() => setLayout('canvas')}
              title="2D canvas only (hides 3D render)"
            >
              2D
            </button>
            <button
              className={layout === '3d' ? 'active' : ''}
              onClick={() => setLayout('3d')}
              title="Full-screen 3D viewport"
            >
              3D
            </button>
          </div>
        </div>

        <div className="subbar-group">
          <div className="segmented-mini">
            {(['shaded', 'clay', 'wireframe'] as RenderStyle[]).map((s) => (
              <button
                key={s}
                className={renderStyle === s ? 'active' : ''}
                onClick={() => setRenderStyle(s)}
              >
                {s.charAt(0).toUpperCase() + s.slice(1)}
              </button>
            ))}
          </div>

          <button
            className={`pill-btn ${showWireframe ? 'active' : ''}`}
            onClick={() => setShowWireframe((v) => !v)}
            title="Toggle quad wireframe overlay"
          >
            <Grid3x3 size={13} /> Wire
          </button>
          <button
            className={`pill-btn ${paintedShading ? 'active' : ''}`}
            onClick={() => setPaintedShading((v) => !v)}
            title="Dust3D baked occlusion shading"
          >
            <Sparkles size={13} /> AO Shade
          </button>
          <button
            className={`pill-btn ${showBones ? 'active' : ''}`}
            onClick={() => setShowBones((v) => !v)}
            title="Show 3D rig skeleton"
          >
            <Bone size={13} /> Bones
          </button>
          <button
            className={`pill-btn ${xrayMode ? 'active' : ''}`}
            onClick={() => setXrayMode((v) => !v)}
            title="X-Ray translucent mesh"
          >
            <Eye size={13} /> X-Ray
          </button>

          <div className="stats-chip" title="Real-time WASM C++ engine build stats">
            <span className={`pulse-dot ${isBuilding ? 'busy' : ''}`} />
            {mesh && !mesh.empty
              ? `${mesh.vertexCount}v · ${mesh.quadCount}q · ${Math.round(mesh.buildMs)}ms`
              : engineReady
              ? 'Ready'
              : 'Loading WASM...'}
          </div>
        </div>
      </div>
      )}

      {/* Workspace */}
      <main
        className="workspace"
        onClick={() => {
          if (exportOpen) setExportOpen(false);
          if (displayMenuOpen) setDisplayMenuOpen(false);
        }}
      >
        {gestureToast && <div className="gesture-toast">{gestureToast}</div>}

        {touchMode && appMode === 'model' && (
          <TouchThumbRail
            toolMode={toolMode}
            onToolModeChange={setToolMode}
            selectedRadius={selectedNode?.radius ?? null}
            onRadiusChange={(r, commit) => {
              if (selectedNode) handleMoveNode(selectedNode.id, { radius: r }, commit);
            }}
            xMirrored={Boolean(activePart?.xMirrored)}
            onToggleMirror={() => {
              if (activePart) handleUpdatePart(activePart.id, { xMirrored: !activePart.xMirrored });
            }}
            canUndo={history.length > 0}
            canRedo={future.length > 0}
            onUndo={handleUndo}
            onRedo={handleRedo}
            canDelete={Boolean(selectedNode)}
            onDeleteNode={() => {
              if (selectedNode) handleDeleteNode(selectedNode.id);
            }}
            onAddPart={handleAddPart}
          />
        )}
        {!engineReady && (
          <div className="loading-splash">
            <div className="spinner" />
            <div style={{ fontWeight: 600 }}>
              {engineError ? `WASM Load Error: ${engineError}` : 'Initializing Dust3D C++17 WASM Engine...'}
            </div>
          </div>
        )}

        <div ref={panesRef} className="panes">
          <div
            className={`pane-2d ${layout === '3d' ? 'pane-hidden' : ''}`}
            style={layout === 'split' ? { flex: `0 0 ${(splitRatio * 100).toFixed(3)}%` } : { flex: '1 1 auto' }}
          >
            {doc && (
              <SkeletonCanvas
                doc={doc}
                appMode={appMode}
                toolMode={toolMode}
                profile={profile}
                onProfileChange={setProfile}
                selectedNodeId={selectedNodeId}
                selectedNodeIds={selectedNodeIds}
                selectedPartId={selectedPartId}
                selectedBoneName={selectedBoneName}
                onSelectNode={(nid) => {
                  setSelectedNodeId(nid);
                  setSelectedNodeIds(nid ? [nid] : []);
                  if (nid && doc.nodes[nid]) setSelectedPartId(doc.nodes[nid].partId);
                }}
                onSelectNodes={handleSelectNodes}
                onMoveNode={handleMoveNode}
                onMoveNodesDelta={handleMoveNodesDelta}
                onAddNode={handleAddNode}
                onInsertNodeOnEdge={handleInsertNodeOnEdge}
                onDeleteEdge={handleDeleteEdge}
                onAssignEdgeBone={handleAssignEdgeBone}
                onSelectPartNodes={handleSelectPartNodes}
                onSelectConnectedNodes={handleSelectConnectedNodes}
                onConnectSelectedNodes={handleConnectSelectedNodes}
                onCenterSelectedOnAxis={handleCenterSelectedOnAxis}
                onScaleSelectedRadius={handleScaleSelectedRadius}
                onDeleteSelectedNodes={handleDeleteSelectedNodes}
                onAddPart={handleAddPart}
                onApplyMirror={handleApplyMirror}
                turnaroundUrl={turnaroundUrl}
                turnaroundOpacity={turnaroundOpacity}
                turnaroundScale={turnaroundScale}
                touchMode={touchMode}
                pencilOnly={pencilOnly}
                onUndo={handleUndo}
                onRedo={handleRedo}
                onGestureToast={showToast}
              />
            )}
          </div>

          {layout === 'split' && (
            <div
              className={`pane-resizer ${isResizingSplit ? 'dragging' : ''}`}
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize 2D and 3D views"
              title="Drag to resize · Double-click to reset 50/50"
              onDoubleClick={() => setSplitRatio(0.5)}
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                setIsResizingSplit(true);
              }}
              onPointerMove={(e) => {
                if (!isResizingSplit || !panesRef.current) return;
                const rect = panesRef.current.getBoundingClientRect();
                if (rect.width <= 0) return;
                const next = (e.clientX - rect.left) / rect.width;
                setSplitRatio(Math.max(0.18, Math.min(0.82, next)));
              }}
              onPointerUp={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                setIsResizingSplit(false);
              }}
              onPointerCancel={() => setIsResizingSplit(false)}
            >
              <div className="pane-resizer-grip" />
            </div>
          )}

          <div
            className={`pane-3d ${layout === 'canvas' ? 'pane-hidden' : ''} ${layout === 'pip' ? 'pane-3d-pip' : ''} ${layout === 'pip' && pipLarge ? 'large' : ''}`}
            style={
              layout === 'pip'
                ? { transform: `translate(${pipPos.x}px, ${pipPos.y}px)` }
                : { flex: '1 1 0%' }
            }
          >
            {layout === 'pip' && (
              <div
                className="pip-header"
                onPointerDown={(e) => {
                  if ((e.target as HTMLElement).closest('button')) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  pipDragRef.current = {
                    startX: e.clientX,
                    startY: e.clientY,
                    origX: pipPos.x,
                    origY: pipPos.y,
                  };
                }}
                onPointerMove={(e) => {
                  const d = pipDragRef.current;
                  if (!d) return;
                  setPipPos({
                    x: d.origX + (e.clientX - d.startX),
                    y: d.origY + (e.clientY - d.startY),
                  });
                }}
                onPointerUp={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                  pipDragRef.current = null;
                }}
                onPointerCancel={() => {
                  pipDragRef.current = null;
                }}
                onDoubleClick={() => setPipPos({ x: 0, y: 0 })}
                title="Drag to move · Double-click to reset position"
              >
                <span>⠿ 3D Preview</span>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button
                    onClick={() => setPipLarge((v) => !v)}
                    title={pipLarge ? 'Smaller preview' : 'Larger preview'}
                  >
                    {pipLarge ? '−' : '+'}
                  </button>
                  <button onClick={() => setLayout('split')} title="Return to Split view">
                    Split
                  </button>
                  <button onClick={() => setLayout('3d')} title="Expand to full 3D view">
                    Full
                  </button>
                  <button onClick={() => setLayout('canvas')} title="Hide 3D preview">
                    ×
                  </button>
                </div>
              </div>
            )}
            <Viewport3D
              ref={viewportRef}
              mesh={mesh}
              modelLoadSeq={modelLoadSeq}
              animation={activeAnim}
              isPlaying={isPlaying}
              playbackSpeed={playbackSpeed}
              scrubTime={scrubTime}
              onTimeUpdate={setCurrentTime}
              renderStyle={renderStyle}
              showWireframe={showWireframe}
              showBones={showBones}
              xrayMode={xrayMode}
              soundEnabled={soundEnabled}
              selectedBoneName={selectedBoneName}
            />
          </div>
        </div>

        {touchMode && inspectorOpen && (
          <div className="drawer-backdrop" onClick={() => setInspectorOpen(false)} />
        )}

        {touchMode && appMode === 'model' && !inspectorOpen && activeComp && (
          <div className="touch-context-bar" onClick={(e) => e.stopPropagation()}>
            <div className="context-swatches">
              {PART_PALETTE.slice(0, 7).map((hex) => (
                <button
                  key={hex}
                  className={`context-swatch ${activeComp.color.toLowerCase() === hex ? 'active' : ''}`}
                  style={{ background: hex }}
                  onClick={() => handleUpdateComponent(activeComp.id, { color: hex })}
                  aria-label={`Set part color ${hex}`}
                />
              ))}
            </div>
            <div className="stats-chip">
              <span className={`pulse-dot ${isBuilding ? 'busy' : ''}`} />
              {mesh && !mesh.empty ? `${mesh.vertexCount}v · ${mesh.quadCount}q` : 'Ready'}
            </div>
          </div>
        )}

        <aside
          className={`inspector-sidebar ${inspectorOpen ? 'open' : 'closed'}`}
        >
          {doc && (
            <InspectorPanel
            doc={doc}
            mesh={mesh}
            appMode={appMode}
            selectedNodeId={selectedNodeId}
            selectedNodeIds={selectedNodeIds}
            selectedPartId={selectedPartId}
            onSelectPart={handleSelectPart}
            onUpdateNode={handleMoveNode}
            onUpdateNodeExtra={handleUpdateNodeExtra}
            onDeleteNode={handleDeleteNode}
            onDeleteSelectedNodes={handleDeleteSelectedNodes}
            onScaleSelectedRadius={handleScaleSelectedRadius}
            onCenterSelectedOnAxis={handleCenterSelectedOnAxis}
            onConnectSelectedNodes={handleConnectSelectedNodes}
            onClearSelection={() => handleSelectNodes([], null)}
            onUpdatePart={handleUpdatePart}
            onUpdateComponent={handleUpdateComponent}
            onAddPart={handleAddPart}
            onDeletePart={handleDeletePart}
            onCloseLoop={handleCloseLoop}
            onApplyMirror={handleApplyMirror}
            onImportGlb={handleImportGlb}
            rigBonesTemplate={rigBonesTemplate}
            selectedBoneName={selectedBoneName}
            onSelectBoneName={setSelectedBoneName}
            onChangeRigType={(rigType) => commitDoc((prev) => ({ ...prev, rigType }))}
            onToggleEyelids={(headHasEyelids) => commitDoc((prev) => ({ ...prev, headHasEyelids }))}
            onAssignPartToBone={handleAssignPartToBone}
            availableAnimations={availableAnimations}
            activeAnimName={activeAnimName}
            activeAnim={activeAnim}
            isPlaying={isPlaying}
            playbackSpeed={playbackSpeed}
            currentTime={currentTime}
            soundEnabled={soundEnabled}
            onSelectAnimation={handleSelectAnimation}
            onTogglePlay={() => setIsPlaying((p) => !p)}
            onSpeedChange={setPlaybackSpeed}
            onScrub={setScrubTime}
            onToggleSound={() => setSoundEnabled((s) => !s)}
            turnaroundUrl={turnaroundUrl}
            turnaroundOpacity={turnaroundOpacity}
            turnaroundScale={turnaroundScale}
            onTurnaroundOpacityChange={setTurnaroundOpacity}
            onTurnaroundScaleChange={setTurnaroundScale}
            onUploadTurnaround={(file) => {
              frontPhotoRef.current = null;
              sidePhotoRef.current = null;
              setTurnaroundUrl(URL.createObjectURL(file));
              setProfile('both');
            }}
            onUploadTurnaroundPair={handleUploadTurnaroundPair}
            onClearTurnaround={() => {
              frontPhotoRef.current = null;
              sidePhotoRef.current = null;
              setTurnaroundUrl(null);
            }}
            />
          )}
        </aside>
      </main>

      {/* Mobile / Narrow Tablet Bottom Navigation */}
      <nav className="mobile-nav">
        <button
          className={layout === 'canvas' && !inspectorOpen ? 'active' : ''}
          onClick={() => {
            setLayout('canvas');
            setInspectorOpen(false);
          }}
        >
          <PenTool size={16} /> 2D Canvas
        </button>
        <button
          className={layout === 'split' && !inspectorOpen ? 'active' : ''}
          onClick={() => {
            setLayout('split');
            setInspectorOpen(false);
          }}
        >
          <Columns2 size={16} /> Split
        </button>
        <button
          className={layout === '3d' && !inspectorOpen ? 'active' : ''}
          onClick={() => {
            setLayout('3d');
            setInspectorOpen(false);
          }}
        >
          <Box size={16} /> 3D View
        </button>
        <button
          className={inspectorOpen ? 'active' : ''}
          onClick={() => setInspectorOpen((v) => !v)}
        >
          <SlidersHorizontal size={16} /> Inspector
        </button>
      </nav>

      <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
      <CreditsModal open={creditsOpen} onClose={() => setCreditsOpen(false)} />
      <PapercraftModal
        open={papercraftOpen}
        onClose={() => setPapercraftOpen(false)}
        mesh={mesh}
        modelName={activePresetId}
      />
    </div>
  );
}

export default App;
