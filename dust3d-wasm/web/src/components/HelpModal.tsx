import React from 'react';
import { BookOpen, ExternalLink, HelpCircle, PlayCircle, X } from 'lucide-react';

interface HelpModalProps {
  open: boolean;
  onClose: () => void;
}

export const HelpModal: React.FC<HelpModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        style={{ width: 'min(640px, 96vw)' }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Help and Dust3D Tutorials"
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <HelpCircle size={18} color="#38d9a9" />
            <div>
              <div className="modal-title">Help &amp; Tutorials</div>
              <div className="modal-sub">Quick start for Dust3D Web + official Dust3D learning resources</div>
            </div>
          </div>
          <button className="top-btn" onClick={onClose} aria-label="Close help">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="help-caveat">
            <strong>Note about tutorials:</strong> Dust3D Web runs the real upstream{' '}
            <strong>Dust3D C++17 engine</strong>, so all core concepts (2D nodes &amp; circles,
            Front/Side turnaround sheets, Mirror X, boolean Combine modes, Cut Faces, and bone
            edge-painting) work the same way as desktop Dust3D — however,{' '}
            <strong>this web/iPad port uses a custom UI</strong>, so menus, toolbars, and shortcuts
            differ from the desktop Qt app shown in the videos below.
          </div>

          <div className="credit-block">
            <div className="insp-title">Official Dust3D Docs &amp; Video Tutorials</div>
            <div className="help-link-list">
              <a
                className="help-link-card"
                href="https://www.youtube.com/@dust3d"
                target="_blank"
                rel="noreferrer"
              >
                <PlayCircle size={18} color="#38d9a9" />
                <div className="help-link-text">
                  <strong>Official Dust3D YouTube Channel (@dust3d)</strong>
                  <span>Creator walkthroughs, Modeling Fundamentals, timelapses &amp; rigging demos by Jeremy HU</span>
                </div>
                <ExternalLink size={14} />
              </a>

              <a
                className="help-link-card"
                href="https://docs.dust3d.org/"
                target="_blank"
                rel="noreferrer"
              >
                <BookOpen size={18} color="#38d9a9" />
                <div className="help-link-text">
                  <strong>Official Dust3D Documentation (docs.dust3d.org)</strong>
                  <span>Reference manual covering modeling, cut faces, rigging, UV unwrapping &amp; exports</span>
                </div>
                <ExternalLink size={14} />
              </a>

              <a
                className="help-link-card"
                href="https://www.youtube.com/results?search_query=Dust3D+Tutorial+Modeling+Fundamentals"
                target="_blank"
                rel="noreferrer"
              >
                <PlayCircle size={18} color="#ffa94d" />
                <div className="help-link-text">
                  <strong>YouTube: Dust3D Modeling Fundamentals &amp; Beginner Guides</strong>
                  <span>Search community beginner walkthroughs (including askNK &amp; Gamefromscratch overviews)</span>
                </div>
                <ExternalLink size={14} />
              </a>

              <a
                className="help-link-card"
                href="https://dust3d.org/"
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={16} color="#74c0fc" />
                <div className="help-link-text">
                  <strong>Dust3D Homepage (dust3d.org)</strong>
                  <span>Official desktop app downloads (Windows, macOS, Linux) and project overview</span>
                </div>
                <ExternalLink size={14} />
              </a>
            </div>
          </div>

          <div className="credit-block">
            <div className="insp-title">Quick Start in Dust3D Web</div>
            <ol className="help-steps">
              <li>
                <strong>Optional Reference Sheet:</strong> Drop a Front+Side turnaround image onto
                the window (or upload separate Front &amp; Side photos in the Inspector) and switch
                the 2D canvas to <strong>Sheet (F+S)</strong>.
              </li>
              <li>
                <strong>Build Shapes with Circles:</strong> Use <strong>Add Node</strong>{' '}
                (<code>A</code>) to extrude connected circles. Switch to <strong>Select</strong>{' '}
                (<code>V</code>) to drag nodes or pull the orange ring to change radius.
              </li>
              <li>
                <strong>Symmetry &amp; Booleans:</strong> Toggle <strong>Mirror X</strong> for
                limbs/ears/wings, pick a <strong>Cut Face</strong> (Quad, Hexagon, Circle), or set{' '}
                <strong>Combine</strong> to <code>Normal</code> (union), <code>Inversion</code>{' '}
                (subtract), or <code>Uncombined</code>.
              </li>
              <li>
                <strong>Rig &amp; Animate:</strong> Open <strong>Rig</strong> mode, choose a rig
                template, select a bone, and tap edges (or <em>Paint Active Part</em>). Switch to{' '}
                <strong>Animate</strong> to play procedural clips + synthesized audio.
              </li>
              <li>
                <strong>Export:</strong> Export <strong>STL</strong> (100 mm Z-up for 3D printers),{' '}
                <strong>GLB</strong> (Three.js / Blender / game engines), <strong>OBJ</strong>,{' '}
                <strong>DS3</strong> (desktop Dust3D), or try <strong>Papercraft Cut Sheet</strong>.
              </li>
            </ol>
          </div>

          <div className="credit-block">
            <div className="insp-title">Desktop &amp; iPad Controls</div>
            <div className="help-shortcuts">
              <div><code>V</code> / <code>A</code> — Select / Add Node</div>
              <div><code>Shift + Scroll</code> — Resize node radius</div>
              <div><code>Ctrl/Cmd + Z</code> — Undo (<code>+ Shift</code> Redo)</div>
              <div><code>Delete / Backspace</code> — Delete selected node</div>
              <div><strong>iPad 2-finger tap</strong> — Undo · <strong>3-finger tap</strong> — Redo</div>
              <div><strong>iPad Left Rail</strong> — Drag <code>RAD</code> bar with thumb for radius</div>
              <div><strong>Apple Pencil Only</strong> — Toggle in <code>View</code> so finger always pans</div>
              <div><strong>Double-click divider</strong> — Reset 2D / 3D split to 50/50</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
