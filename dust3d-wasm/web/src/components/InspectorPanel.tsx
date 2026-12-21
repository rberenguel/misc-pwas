import React, { useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  FlipHorizontal2,
  Pause,
  Play,
  Plus,
  Search,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AnimationClipInfo,
  AnimationPayload,
  AppMode,
  DustComponent,
  DustDocument,
  DustNode,
  DustPart,
  MeshPayload,
} from '../model/types';
import { COMBINE_MODES, CUT_FACES, PART_PALETTE, RIG_TEMPLATES } from '../model/presets';
import { getComponentForPart } from '../model/xml';

interface InspectorPanelProps {
  doc: DustDocument;
  mesh: MeshPayload | null;
  appMode: AppMode;
  selectedNodeId: string | null;
  selectedPartId: string | null;
  onSelectPart: (partId: string) => void;
  onUpdateNode: (nodeId: string, patch: Partial<Pick<DustNode, 'x' | 'y' | 'z' | 'radius'>>, commit: boolean) => void;
  onDeleteNode: (nodeId: string) => void;
  onUpdatePart: (partId: string, patch: Partial<DustPart>) => void;
  onUpdateComponent: (compId: string, patch: Partial<DustComponent>) => void;
  onAddPart: () => void;
  onDeletePart: (partId: string) => void;
  // Rig props
  rigBonesTemplate: { name: string; parent: string }[];
  selectedBoneName: string | null;
  onSelectBoneName: (name: string | null) => void;
  onChangeRigType: (rigType: string) => void;
  onToggleEyelids: (val: boolean) => void;
  onAssignPartToBone: (partId: string, boneName: string) => void;
  // Animation props
  availableAnimations: AnimationClipInfo[];
  activeAnimName: string | null;
  activeAnim: AnimationPayload | null;
  isPlaying: boolean;
  playbackSpeed: number;
  currentTime: number;
  soundEnabled: boolean;
  onSelectAnimation: (clipName: string) => void;
  onTogglePlay: () => void;
  onSpeedChange: (speed: number) => void;
  onScrub: (time: number | null) => void;
  onToggleSound: () => void;
  // Turnaround
  turnaroundUrl: string | null;
  turnaroundOpacity: number;
  turnaroundScale: number;
  onTurnaroundOpacityChange: (v: number) => void;
  onTurnaroundScaleChange: (v: number) => void;
  onUploadTurnaround: (file: File) => void;
  onUploadTurnaroundPair: (frontFile: File | null, sideFile: File | null) => void;
  onClearTurnaround: () => void;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  doc,
  mesh,
  appMode,
  selectedNodeId,
  selectedPartId,
  onSelectPart,
  onUpdateNode,
  onDeleteNode,
  onUpdatePart,
  onUpdateComponent,
  onAddPart,
  onDeletePart,
  rigBonesTemplate,
  selectedBoneName,
  onSelectBoneName,
  onChangeRigType,
  onToggleEyelids,
  onAssignPartToBone,
  availableAnimations,
  activeAnimName,
  activeAnim,
  isPlaying,
  playbackSpeed,
  currentTime,
  soundEnabled,
  onSelectAnimation,
  onTogglePlay,
  onSpeedChange,
  onScrub,
  onToggleSound,
  turnaroundUrl,
  turnaroundOpacity,
  turnaroundScale,
  onTurnaroundOpacityChange,
  onTurnaroundScaleChange,
  onUploadTurnaround,
  onUploadTurnaroundPair,
  onClearTurnaround,
}) => {
  const [animSearch, setAnimSearch] = useState('');

  const selectedNode = selectedNodeId ? doc.nodes[selectedNodeId] : null;
  const activePartId = selectedNode?.partId ?? selectedPartId;
  const activePart = activePartId ? doc.parts[activePartId] : null;
  const activeComp = activePartId ? getComponentForPart(doc, activePartId) : null;

  // Count edge assignments per bone
  const boneEdgeCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const edge of Object.values(doc.edges)) {
      if (edge.boneName) {
        counts[edge.boneName] = (counts[edge.boneName] ?? 0) + 1;
      }
    }
    return counts;
  }, [doc.edges]);

  const filteredAnims = useMemo(() => {
    const q = animSearch.trim().toLowerCase();
    if (!q) return availableAnimations;
    return availableAnimations.filter((a) => a.name.toLowerCase().includes(q));
  }, [availableAnimations, animSearch]);

  const partComponents = useMemo(() => {
    const list: { part: DustPart; comp: DustComponent | undefined; nodeCount: number }[] = [];
    const nodeCounts: Record<string, number> = {};
    for (const n of Object.values(doc.nodes)) {
      nodeCounts[n.partId] = (nodeCounts[n.partId] ?? 0) + 1;
    }
    for (const part of Object.values(doc.parts)) {
      list.push({
        part,
        comp: getComponentForPart(doc, part.id),
        nodeCount: nodeCounts[part.id] ?? 0,
      });
    }
    return list;
  }, [doc.parts, doc.components, doc.nodes]);

  if (appMode === 'rig') {
    return (
      <div className="inspector-scroll">
        <section className="insp-section">
          <div className="insp-title">Rig Template</div>
          <select
            className="insp-select"
            value={doc.rigType || ''}
            onChange={(e) => onChangeRigType(e.target.value)}
          >
            <option value="">None (Unrigged)</option>
            {Object.keys(RIG_TEMPLATES).map((rt) => (
              <option key={rt} value={rt}>
                {rt}
              </option>
            ))}
          </select>

          <label className="insp-check" style={{ marginTop: 8 }}>
            <input
              type="checkbox"
              checked={doc.headHasEyelids}
              onChange={(e) => onToggleEyelids(e.target.checked)}
            />
            <span>Auto-generate Eyelid Bones</span>
          </label>

          <div className="rig-status-pill">
            {mesh?.hasRig ? (
              <span className="status-ok">
                Active Rig: {mesh.rigType} · {mesh.bones.length} bones
              </span>
            ) : (
              <span className="status-warn">
                {mesh?.rigError || 'Assign edges to bones to generate rig'}
              </span>
            )}
          </div>
        </section>

        <section className="insp-section">
          <div className="insp-row-between">
            <div className="insp-title">Bone Brush ({rigBonesTemplate.length})</div>
            {activePartId && selectedBoneName && (
              <button
                className="chip-btn accent"
                onClick={() => onAssignPartToBone(activePartId, selectedBoneName)}
                title="Assign every edge of the active part to this bone"
              >
                Paint Active Part
              </button>
            )}
          </div>
          <p className="insp-help">
            Select a bone below, then tap edges in the 2D canvas to bind them.
          </p>
          <div className="bone-list">
            {rigBonesTemplate.map((b) => {
              const count = boneEdgeCounts[b.name] ?? 0;
              const active = selectedBoneName === b.name;
              return (
                <button
                  key={b.name}
                  className={`bone-item ${active ? 'active' : ''}`}
                  onClick={() => onSelectBoneName(active ? null : b.name)}
                >
                  <span className="bone-name">{b.name}</span>
                  <span className={`bone-badge ${count > 0 ? 'bound' : ''}`}>{count}</span>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    );
  }

  if (appMode === 'animate') {
    const duration = activeAnim?.duration ?? 1;
    return (
      <div className="inspector-scroll">
        <section className="insp-section">
          <div className="insp-title">Playback</div>
          {!mesh?.hasRig ? (
            <div className="empty-note">
              This model does not have an active rig yet. Load a rigged example (Rooster, Biped, Quadruped, Penguin) or bind bones in Rig mode.
            </div>
          ) : (
            <>
              <div className="playback-controls">
                <button className="primary-btn" onClick={onTogglePlay} disabled={!activeAnim}>
                  {isPlaying ? <Pause size={16} /> : <Play size={16} />}
                  <span>{isPlaying ? 'Pause' : 'Play'}</span>
                </button>
                <button
                  className={`icon-toggle ${soundEnabled ? 'active' : ''}`}
                  onClick={onToggleSound}
                  title="Procedural footstep & whoosh sound synthesis"
                >
                  {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
                </button>
              </div>

              {activeAnim && (
                <div className="timeline-box">
                  <div className="insp-row-between">
                    <span className="mono-small">{currentTime.toFixed(2)}s</span>
                    <span className="mono-small">{duration.toFixed(2)}s · {activeAnim.frameCount}f</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0.01, duration)}
                    step={0.01}
                    value={Math.min(currentTime, duration)}
                    onChange={(e) => onScrub(parseFloat(e.target.value))}
                    onPointerUp={() => onScrub(null)}
                    className="insp-slider"
                  />
                  <div className="insp-row-between" style={{ marginTop: 8 }}>
                    <span className="insp-label">Speed</span>
                    <span className="mono-small">{playbackSpeed.toFixed(2)}x</span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={2.0}
                    step={0.05}
                    value={playbackSpeed}
                    onChange={(e) => onSpeedChange(parseFloat(e.target.value))}
                    className="insp-slider"
                  />
                </div>
              )}
            </>
          )}
        </section>

        <section className="insp-section">
          <div className="insp-title">
            Procedural Clips ({filteredAnims.length})
          </div>
          <div className="search-box">
            <Search size={14} />
            <input
              type="text"
              placeholder="Filter clips (walk, run, fly, die...)"
              value={animSearch}
              onChange={(e) => setAnimSearch(e.target.value)}
            />
          </div>
          <div className="anim-list">
            {filteredAnims.map((clip) => (
              <button
                key={clip.name}
                className={`anim-item ${activeAnimName === clip.name ? 'active' : ''}`}
                onClick={() => onSelectAnimation(clip.name)}
                disabled={!mesh?.hasRig}
              >
                <span className="anim-name">{clip.name}</span>
                <span className="anim-meta">
                  {clip.duration.toFixed(1)}s{clip.loop ? ' · loop' : ''}
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>
    );
  }

  // MODEL MODE INSPECTOR
  return (
    <div className="inspector-scroll">
      {selectedNode && (
        <section className="insp-section">
          <div className="insp-row-between">
            <div className="insp-title">Selected Node</div>
            <button
              className="chip-btn danger"
              onClick={() => onDeleteNode(selectedNode.id)}
              title="Delete selected node"
            >
              <Trash2 size={13} /> Delete
            </button>
          </div>
          <div className="insp-row-between">
            <span className="insp-label">Radius</span>
            <span className="mono-small">{selectedNode.radius.toFixed(3)}</span>
          </div>
          <input
            type="range"
            min={0.005}
            max={0.35}
            step={0.002}
            value={selectedNode.radius}
            onChange={(e) =>
              onUpdateNode(selectedNode.id, { radius: parseFloat(e.target.value) }, false)
            }
            onPointerUp={() => onUpdateNode(selectedNode.id, {}, true)}
            className="insp-slider"
          />
          <div className="coord-grid">
            <span>X: {(selectedNode.x - doc.originX).toFixed(3)}</span>
            <span>Y: {(doc.originY - selectedNode.y).toFixed(3)}</span>
            <span>Z: {(doc.originZ - selectedNode.z).toFixed(3)}</span>
          </div>
        </section>
      )}

      {activePart && activeComp && (
        <section className="insp-section">
          <div className="insp-row-between">
            <div className="insp-title">Active Part</div>
            <button
              className="chip-btn danger"
              onClick={() => onDeletePart(activePart.id)}
              title="Delete active part"
            >
              <Trash2 size={13} />
            </button>
          </div>

          <div className="palette-row">
            <input
              type="color"
              value={activeComp.color}
              onChange={(e) => onUpdateComponent(activeComp.id, { color: e.target.value })}
              className="color-input"
              title="Part color"
            />
            {PART_PALETTE.map((hex) => (
              <button
                key={hex}
                className={`swatch ${activeComp.color.toLowerCase() === hex ? 'active' : ''}`}
                style={{ background: hex }}
                onClick={() => onUpdateComponent(activeComp.id, { color: hex })}
                title={hex}
              />
            ))}
          </div>

          <div className="toggle-grid">
            <button
              className={`toggle-pill ${activePart.xMirrored ? 'active' : ''}`}
              onClick={() => onUpdatePart(activePart.id, { xMirrored: !activePart.xMirrored })}
            >
              <FlipHorizontal2 size={14} /> Mirror X
            </button>
            <button
              className={`toggle-pill ${activePart.subdived ? 'active' : ''}`}
              onClick={() => onUpdatePart(activePart.id, { subdived: !activePart.subdived })}
            >
              Subdiv
            </button>
            <button
              className={`toggle-pill ${activePart.rounded ? 'active' : ''}`}
              onClick={() => onUpdatePart(activePart.id, { rounded: !activePart.rounded })}
            >
              Round End
            </button>
            <button
              className={`toggle-pill ${activePart.chamfered ? 'active' : ''}`}
              onClick={() => onUpdatePart(activePart.id, { chamfered: !activePart.chamfered })}
            >
              Chamfer
            </button>
          </div>

          <div className="field-row">
            <span className="insp-label">Combine</span>
            <select
              className="insp-select compact"
              value={activeComp.combineMode}
              onChange={(e) => onUpdateComponent(activeComp.id, { combineMode: e.target.value })}
            >
              {COMBINE_MODES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div className="field-row">
            <span className="insp-label">Cut Face</span>
            <select
              className="insp-select compact"
              value={activePart.cutFace || 'Quad'}
              onChange={(e) => onUpdatePart(activePart.id, { cutFace: e.target.value })}
            >
              {CUT_FACES.map((cf) => (
                <option key={cf} value={cf}>
                  {cf}
                </option>
              ))}
            </select>
          </div>

          <div className="insp-row-between" style={{ marginTop: 8 }}>
            <span className="insp-label">Deform Width</span>
            <span className="mono-small">{(activePart.deformWidth ?? 1).toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.2}
            max={2.0}
            step={0.05}
            value={activePart.deformWidth ?? 1}
            onChange={(e) =>
              onUpdatePart(activePart.id, {
                deformWidth: parseFloat(e.target.value) === 1 ? undefined : parseFloat(e.target.value),
              })
            }
            className="insp-slider"
          />
        </section>
      )}

      <section className="insp-section">
        <div className="insp-row-between">
          <div className="insp-title">Parts ({partComponents.length})</div>
          <button className="chip-btn accent" onClick={onAddPart}>
            <Plus size={13} /> New Part
          </button>
        </div>
        <div className="parts-list">
          {partComponents.map(({ part, comp, nodeCount }, idx) => {
            const active = part.id === activePartId;
            return (
              <div
                key={part.id}
                className={`part-row ${active ? 'active' : ''}`}
                onClick={() => onSelectPart(part.id)}
              >
                <span
                  className="part-dot"
                  style={{ background: comp?.color ?? '#ccc' }}
                />
                <span className="part-label">
                  {comp?.name || `Part ${idx + 1}`}
                  <small> · {nodeCount}n{part.xMirrored ? ' · M' : ''}</small>
                </span>
                <button
                  className="icon-mini"
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdatePart(part.id, { visible: !part.visible });
                  }}
                  title={part.visible ? 'Hide part' : 'Show part'}
                >
                  {part.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      <section className="insp-section">
        <div className="insp-row-between">
          <div className="insp-title">Turnaround Reference</div>
          {turnaroundUrl && (
            <button className="chip-btn" onClick={onClearTurnaround}>
              Clear
            </button>
          )}
        </div>
        <p className="insp-help">
          Trace over a Front + Side turnaround sheet (or separate Front / Side photos). Switch the 2D view to <b>Sheet (F+S)</b> to align both sides at once.
        </p>
        <label className="upload-btn">
          <span>{turnaroundUrl ? 'Replace Turnaround Sheet...' : 'Upload Turnaround Sheet...'}</span>
          <input
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadTurnaround(f);
              e.target.value = '';
            }}
          />
        </label>
        <div className="toggle-grid">
          <label className="upload-btn" style={{ padding: '5px 6px', fontSize: 11.5 }}>
            <span>Front Photo...</span>
            <input
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                if (f) onUploadTurnaroundPair(f, null);
                e.target.value = '';
              }}
            />
          </label>
          <label className="upload-btn" style={{ padding: '5px 6px', fontSize: 11.5 }}>
            <span>Side Photo...</span>
            <input
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                if (f) onUploadTurnaroundPair(null, f);
                e.target.value = '';
              }}
            />
          </label>
        </div>
        {turnaroundUrl && (
          <div style={{ marginTop: 4, display: 'flex', flexDirection: 'column', gap: 5 }}>
            <div className="insp-row-between">
              <span className="insp-label">Opacity</span>
              <span className="mono-small">{Math.round(turnaroundOpacity * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.05}
              max={0.95}
              step={0.05}
              value={turnaroundOpacity}
              onChange={(e) => onTurnaroundOpacityChange(parseFloat(e.target.value))}
              className="insp-slider"
            />
            <div className="insp-row-between">
              <span className="insp-label">Sheet Scale</span>
              <span className="mono-small">{Math.round(turnaroundScale * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.4}
              max={2.2}
              step={0.05}
              value={turnaroundScale}
              onChange={(e) => onTurnaroundScaleChange(parseFloat(e.target.value))}
              className="insp-slider"
            />
          </div>
        )}
      </section>
    </div>
  );
};
