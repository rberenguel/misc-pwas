# Dust3D Web (WASM) — Visual Test Checklists

Use **Quick Smoke Test** after routine changes to confirm nothing fundamental broke, and **Marquee Features** before cutting a bigger release or testing on iPad.

---

## 1. Quick Smoke Test (~2 min)

- [ ] **Boot & Default Model**: Open the app → Rooster preset loads cleanly with no console errors, non-zero vertex/quad count in the top pill, and the status dot settles green (idle).
- [ ] **Nonsymmetric Node Edit**: Drag a Rooster body/head/tail node on the 2D canvas. While dragging, 2D updates smoothly without spamming rebuilds; on release, 3D mesh regenerates once and visibly reflects the move.
- [ ] **Mirrored Node Edit**: On Front view, drag a mirrored leg node (test both the solid side and the dashed mirrored ghost side) → both legs move symmetrically in 2D and regenerate symmetrically in 3D.
- [ ] **Add & Delete Node**: Switch to **Add Node (`A`)**, tap empty canvas to extrude a new node → 3D mesh visibly grows. Press `Delete`/`Backspace` (or Undo) → cleanly reverts.
- [ ] **Orbit & Idle GPU**: Orbit the 3D viewport smoothly, then let go → damping settles and status/FPS drops to idle (no continuous flashing or device warm-up).

---

## 2. Marquee Features Visual Suite (~8–10 min)

### Modeling & Part Controls
- [ ] **Presets**: Switch between *Rooster*, *Quadruped*, *Biped Character*, *Seagull*, and *New Blank* → each builds cleanly and auto-fits the 3D camera.
- [ ] **Part Properties**: Toggle **Mirror X**, **Subdiv**, **Round End**, **Chamfer**, **Combine** (`Normal` / `Uncombined` / `Inversion`), **Cut Face** (`Quad`, `Hexagon`, `Circle`), **Deform Width**, and part color swatches → 3D updates accurately on each change.
- [ ] **Radius Editing**: Drag the orange radius ring on a selected node, use the Inspector radius slider, and `Shift + Scroll` (desktop) → mesh thickness updates on release.
- [ ] **Undo / Redo**: Perform several edits, undo back to initial state, redo forward → 2D and 3D stay in sync.

### Dust3D 1.1+ Features (Stitching Loop & GLB Import)
- [ ] **Stitching Loop (Face / Contours)**: Create two new parts, set both **Target** → `Stitching Loop (Face)`, add 3+ nodes in a loop, click **Close Loop** (and test **Fill Interior**) → Dust3D lofts a quad surface across the loops.
- [ ] **GLB Import**: Click **Import GLB** (in Parts panel) or **Import** (top bar) / drag-and-drop a `.glb` file → mesh imports as an `ImportedModel` part with 2 spine nodes. Drag/scale the nodes or toggle **Mirror X** / **Combine (`Inversion`)** → imported mesh deforms/mirrors/combines in 3D. Delete the part → cleanly removed.

### Turnaround Reference Sheet
- [ ] **Single Sheet or Pair**: Upload a turnaround image (or separate Front + Side photos) and switch 2D view to **Sheet (F+S)** → image aligns behind Front and Side axes; **Opacity** and **Sheet Scale** sliders work smoothly.

### Auto-Rigging & Procedural Animation
- [ ] **Rig Mode**: Switch to **Rig** → X-ray + 3D bones auto-enable. Select a bone, tap edges (or click **Paint Active Part**), and toggle **Auto-generate Eyelid Bones** → bone count & bindings update.
- [ ] **Animate Mode**: Switch to **Animate** on *Biped* or *Rooster*, pick a clip (e.g. walk/run/attack) → smooth skinned playback, timeline scrubber & speed slider work, and procedural footstep SFX plays when unmuted.
- [ ] **Background Pause**: Switch away to another tab/app while an animation is playing → audio and rendering pause immediately; returning resumes cleanly.

### Exports & Experimental Papercraft
- [ ] **3D Exports**: Export **STL** (100 mm Z-up), **GLB**, **OBJ**, and **DS3** → files download non-empty; re-importing the exported `.ds3` restores the model.
- [ ] **Papercraft Cut Sheet**: Open **Papercraft** from Export menu → target face count reduction works, paper-only (no-color) toggle works, fold indicators appear cleanly outside fold lines without leaking onto faces, and printable sheet exports.

### iPad PWA, Touch & Offline
- [ ] **Touch Mode**: Toggle **iPad Touch Mode** → left thumb rail appears (`RAD` drag bar, Select/Add, Undo/Redo, Mirror), 2-finger tap triggers Undo, 3-finger tap triggers Redo, and **Apple Pencil Only** makes finger touch always pan.
- [ ] **Resizable Split**: Drag the 2D/3D divider (and double-click to reset 50/50) → both canvases resize crisply without stretching.
- [ ] **Offline / Airplane Mode**: Load once online, toggle Airplane Mode / Offline in DevTools, reload → full app + WASM engine + presets still load and build offline.
- [ ] **Help & Credits**: Open **Help (`?`)** and **Credits (`i`)** → all curated YouTube links open properly and upstream Dust3D attribution is intact.
