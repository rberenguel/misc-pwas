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
            <div className="insp-title">1. Quick Orientation &amp; Mental Model</div>
            <div className="help-link-list">
              <a
                className="help-link-card"
                href="https://www.youtube.com/watch?v=-tSzPkMvkNo"
                target="_blank"
                rel="noreferrer"
              >
                <PlayCircle size={18} color="#38d9a9" />
                <div className="help-link-text">
                  <strong>Dust3d, easy low poly modeling — BrianPansky (4:02)</strong>
                  <span>Fast, practical primer covering the node modeling tool, cross-sections, and reference images</span>
                </div>
                <ExternalLink size={14} />
              </a>

              <a
                className="help-link-card"
                href="https://www.youtube.com/watch?v=MytN8t4guuM"
                target="_blank"
                rel="noreferrer"
              >
                <PlayCircle size={18} color="#38d9a9" />
                <div className="help-link-text">
                  <strong>Dust3D — Incredibly Unique, Easy and Free Open Source 3D Modeller — Gamefromscratch (13:05)</strong>
                  <span>High-level feature tour showing how modeling, texturing, and rigging fit together</span>
                </div>
                <ExternalLink size={14} />
              </a>

              <a
                className="help-link-card"
                href="https://www.youtube.com/watch?v=6hf2yJ8CiW4"
                target="_blank"
                rel="noreferrer"
              >
                <PlayCircle size={18} color="#38d9a9" />
                <div className="help-link-text">
                  <strong>EASILY MAKE 3D MODELS FROM SCRATCH! — askNK (21:58)</strong>
                  <span>Accessible walkthrough explaining how Dust3D differs from traditional box modeling</span>
                </div>
                <ExternalLink size={14} />
              </a>
            </div>
          </div>

          <div className="credit-block">
            <div className="insp-title">2. Core Modeling Engine Deep Dive</div>
            <div className="help-link-list">
              <a
                className="help-link-card"
                href="https://www.youtube.com/watch?v=SZFVhbDtGhU"
                target="_blank"
                rel="noreferrer"
              >
                <PlayCircle size={18} color="#ffa94d" />
                <div className="help-link-text">
                  <strong>Dust3D Tutorial - Modeling Fundamentals — Dust3D Official (50:58)</strong>
                  <span>Comprehensive creator reference: front/side nodes, reference sheets, cut faces, hollowing, booleans, chamfering, remeshing, and export trade-offs</span>
                </div>
                <ExternalLink size={14} />
              </a>
            </div>
          </div>

          <div className="credit-block">
            <div className="insp-title">3. Auto-Rigging, Procedural Animation &amp; Export</div>
            <div className="help-link-list">
              <a
                className="help-link-card"
                href="https://www.youtube.com/watch?v=9KZi9LRs3Iw"
                target="_blank"
                rel="noreferrer"
              >
                <PlayCircle size={18} color="#74c0fc" />
                <div className="help-link-text">
                  <strong>What&apos;s new in Dust3D 1.0 — Dust3D Official (6:09)</strong>
                  <span>Concise walkthrough of the 7 creature rig templates, bone edge-painting, procedural animations, footstep SFX, and GLB/FBX export</span>
                </div>
                <ExternalLink size={14} />
              </a>

              <a
                className="help-link-card"
                href="https://www.youtube.com/watch?v=O5X_e9FBYKs"
                target="_blank"
                rel="noreferrer"
              >
                <PlayCircle size={18} color="#74c0fc" />
                <div className="help-link-text">
                  <strong>Dust3D 1.0.2 Release: Hair Physics + Biped Attack Animations — Dust3D Official (7:30)</strong>
                  <span>Covers Verlet-integrated hair bones (stiffness, damping, gravity) and procedural biped attack animations</span>
                </div>
                <ExternalLink size={14} />
              </a>

              <a
                className="help-link-card"
                href="https://www.youtube.com/watch?v=9poVBwT5PMQ"
                target="_blank"
                rel="noreferrer"
              >
                <PlayCircle size={18} color="#74c0fc" />
                <div className="help-link-text">
                  <strong>Dust3D 1.1.0 — Face Modeling, Blink Animation &amp; GLB Import — Dust3D Official (9:49)</strong>
                  <span>Covers Stitching Loop mode for face topology, automatic eyelid blink animation, and GLB import</span>
                </div>
                <ExternalLink size={14} />
              </a>
            </div>
          </div>

          <div className="credit-block">
            <div className="insp-title">4. End-to-End &ldquo;From Scratch&rdquo; Builds</div>
            <div className="help-link-list">
              <a
                className="help-link-card"
                href="https://www.youtube.com/watch?v=yZmnFiMi3mA"
                target="_blank"
                rel="noreferrer"
              >
                <PlayCircle size={18} color="#38d9a9" />
                <div className="help-link-text">
                  <strong>Low poly wildebeest model created from scratch — Dust3D Official (1:11:27)</strong>
                  <span>Full modern quadruped pipeline: modeling, rigging, and procedural animation from start to finish</span>
                </div>
                <ExternalLink size={14} />
              </a>

              <a
                className="help-link-card"
                href="https://www.youtube.com/watch?v=Q4DTeX48r8E"
                target="_blank"
                rel="noreferrer"
              >
                <PlayCircle size={18} color="#38d9a9" />
                <div className="help-link-text">
                  <strong>How to make low poly penguin head and wings — Dust3D Official (26:17)</strong>
                  <span>Focused demonstration on shaping organic bird anatomy (head and wings) cleanly</span>
                </div>
                <ExternalLink size={14} />
              </a>

              <a
                className="help-link-card"
                href="https://www.youtube.com/watch?v=wQerDObDjOs"
                target="_blank"
                rel="noreferrer"
              >
                <PlayCircle size={18} color="#38d9a9" />
                <div className="help-link-text">
                  <strong>Make a 3D model from scratch (Mosquito) — Dust3D Official (23:17)</strong>
                  <span>Classic reference-sheet build illustrating multi-limbed structures and part organization</span>
                </div>
                <ExternalLink size={14} />
              </a>
            </div>
          </div>

          <div className="credit-block">
            <div className="insp-title">Official Docs &amp; Project Links</div>
            <div className="help-link-list">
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
