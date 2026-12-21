import React from 'react';
import { ExternalLink, X } from 'lucide-react';

interface CreditsModalProps {
  open: boolean;
  onClose: () => void;
}

const UPSTREAM_AUTHORS = [
  'Jeremy HU (huxingyi) — Creator & Lead Author',
  'Siaržuk Piatroŭski',
  'PowPingDone',
  'anderejd',
  'creepertron95',
  'Karl Robillard',
  "Jete O'Keeffe",
  'Jarred Sumner',
  'Andreas Stallinger',
  'Carl Olson',
  'Bubble',
  'Quaylyn Rimer',
  'Moritz Scheuerle',
  'Anders Laub',
  'Andreas Fehn',
  'Krist Pregracke',
];

export const CreditsModal: React.FC<CreditsModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="About Dust3D Web and Credits">
        <div className="modal-header">
          <div>
            <div className="modal-title">Dust3D Web (Unofficial WASM Port)</div>
            <div className="modal-sub">Custom Web &amp; iPad PWA frontend powered by the upstream Dust3D C++17 engine</div>
          </div>
          <button className="top-btn" onClick={onClose} aria-label="Close credits">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="credit-block">
            <div className="insp-title">Upstream Engine &amp; Assets — Dust3D (MIT License)</div>
            <p className="credit-p">
              All core 3D mesh generation, solid booleans, quad recovery, AutoRemesher wrap remeshing,
              skeletal rigging, procedural animations, procedural sound synthesis, <code>.ds3</code> I/O,
              rig templates, and built-in showcase models come directly from{' '}
              <strong>Dust3D</strong> by <strong>Jeremy HU (huxingyi)</strong> and the Dust3D contributors.
            </p>
            <div className="credit-links">
              <a href="https://github.com/huxingyi/dust3d" target="_blank" rel="noreferrer">
                github.com/huxingyi/dust3d <ExternalLink size={12} />
              </a>
              <a href="https://dust3d.org/" target="_blank" rel="noreferrer">
                dust3d.org <ExternalLink size={12} />
              </a>
            </div>
          </div>

          <div className="credit-block">
            <div className="insp-title">Upstream Dust3D Authors</div>
            <div className="author-grid">
              {UPSTREAM_AUTHORS.map((a) => (
                <div key={a} className="author-chip">
                  {a}
                </div>
              ))}
            </div>
            <p className="credit-p" style={{ marginTop: 6, color: 'var(--text-2)' }}>
              Plus 57+ community contributors listed in <code>vendor/dust3d/CONTRIBUTORS</code> and{' '}
              <code>ATTRIBUTION.md</code>.
            </p>
          </div>

          <div className="credit-block">
            <div className="insp-title">Bundled Libraries &amp; Toolchain</div>
            <ul className="credit-list">
              <li><strong>AutoRemesher</strong> (Jeremy HU) — MIT License</li>
              <li><strong>Eigen</strong> — MPL2 License</li>
              <li><strong>earcut.hpp</strong> (Mapbox) — ISC License</li>
              <li><strong>RapidXML 1.13</strong> (Marcin Kalicinski) — Boost / MIT License</li>
              <li><strong>Guigue &amp; Devillers (2003)</strong> — Triangle-Triangle Intersection</li>
              <li><strong>Emscripten</strong>, <strong>Three.js</strong>, <strong>React</strong>, <strong>Vite</strong>, <strong>Lucide</strong></li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
