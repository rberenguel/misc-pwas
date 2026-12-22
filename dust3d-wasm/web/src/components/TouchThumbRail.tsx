import React, { useRef } from 'react';
import {
  BoxSelect,
  FlipHorizontal2,
  MousePointer2,
  PenTool,
  Plus,
  Redo2,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { ToolMode } from '../model/types';

interface TouchThumbRailProps {
  toolMode: ToolMode;
  onToolModeChange: (m: ToolMode) => void;
  selectedRadius: number | null;
  onRadiusChange: (r: number, commit: boolean) => void;
  xMirrored: boolean;
  onToggleMirror: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  canDelete: boolean;
  onDeleteNode: () => void;
  onAddPart: () => void;
}

const MIN_R = 0.005;
const MAX_R = 0.35;

export const TouchThumbRail: React.FC<TouchThumbRailProps> = ({
  toolMode,
  onToolModeChange,
  selectedRadius,
  onRadiusChange,
  xMirrored,
  onToggleMirror,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  canDelete,
  onDeleteNode,
  onAddPart,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);

  const ratio =
    selectedRadius !== null
      ? Math.max(0, Math.min(1, (selectedRadius - MIN_R) / (MAX_R - MIN_R)))
      : 0;

  const updateFromPointerY = (clientY: number, commit: boolean) => {
    const el = trackRef.current;
    if (!el || selectedRadius === null) return;
    const rect = el.getBoundingClientRect();
    const norm = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
    const nextR = MIN_R + norm * (MAX_R - MIN_R);
    onRadiusChange(nextR, commit);
  };

  return (
    <aside className="thumb-rail" aria-label="Touch tool rail">
      <button
        className={`rail-btn ${toolMode === 'select' ? 'active' : ''}`}
        onClick={() => onToolModeChange('select')}
        title="Select & Drag Nodes"
        aria-label="Select tool"
      >
        <MousePointer2 size={20} />
      </button>
      <button
        className={`rail-btn ${toolMode === 'box' ? 'active' : ''}`}
        onClick={() => onToolModeChange('box')}
        title="Box Select Multiple Nodes"
        aria-label="Box select tool"
      >
        <BoxSelect size={20} />
      </button>
      <button
        className={`rail-btn ${toolMode === 'add' ? 'active' : ''}`}
        onClick={() => onToolModeChange('add')}
        title="Add / Extrude Nodes"
        aria-label="Add node tool"
      >
        <PenTool size={20} />
      </button>
      <button
        className="rail-btn"
        onClick={onAddPart}
        title="New Part"
        aria-label="New part"
      >
        <Plus size={20} />
      </button>

      <div className="rail-divider" />

      {/* Procreate-style vertical Radius Scrubber under your left thumb */}
      <div className={`rail-scrubber-wrap ${selectedRadius === null ? 'disabled' : ''}`}>
        <span className="rail-scrubber-label">
          {selectedRadius !== null ? Math.round(selectedRadius * 1000) : '—'}
        </span>
        <div
          ref={trackRef}
          className="rail-scrubber-track"
          role="slider"
          aria-label="Node radius"
          aria-valuemin={MIN_R}
          aria-valuemax={MAX_R}
          aria-valuenow={selectedRadius ?? 0}
          onPointerDown={(e) => {
            if (selectedRadius === null) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            draggingRef.current = true;
            updateFromPointerY(e.clientY, false);
          }}
          onPointerMove={(e) => {
            if (!draggingRef.current) return;
            updateFromPointerY(e.clientY, false);
          }}
          onPointerUp={(e) => {
            if (!draggingRef.current) return;
            draggingRef.current = false;
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
            updateFromPointerY(e.clientY, true);
          }}
          onPointerCancel={() => {
            draggingRef.current = false;
          }}
        >
          <div className="rail-scrubber-fill" style={{ height: `${ratio * 100}%` }} />
          <div className="rail-scrubber-knob" style={{ bottom: `calc(${ratio * 100}% - 6px)` }} />
        </div>
        <span className="rail-scrubber-cap">RAD</span>
      </div>

      <div className="rail-divider" />

      <button
        className={`rail-btn ${xMirrored ? 'active' : ''}`}
        onClick={onToggleMirror}
        title="Toggle Mirror X"
        aria-label="Mirror X"
      >
        <FlipHorizontal2 size={19} />
      </button>
      <button
        className="rail-btn"
        onClick={onUndo}
        disabled={!canUndo}
        title="Undo (or 2-finger tap)"
        aria-label="Undo"
      >
        <Undo2 size={19} />
      </button>
      <button
        className="rail-btn"
        onClick={onRedo}
        disabled={!canRedo}
        title="Redo (or 3-finger tap)"
        aria-label="Redo"
      >
        <Redo2 size={19} />
      </button>
      <button
        className="rail-btn danger"
        onClick={onDeleteNode}
        disabled={!canDelete}
        title="Delete selected node"
        aria-label="Delete node"
      >
        <Trash2 size={19} />
      </button>
    </aside>
  );
};
