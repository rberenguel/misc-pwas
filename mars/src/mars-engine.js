/*
 * WASM MARS Engine Bridge (Zero-Copy Shared Memory)
 */

export const WARRIOR_PALETTE = [
  { id: 1, name: 'Cyan',  hex: '#22D3EE', rgb: [34, 211, 238] },
  { id: 2, name: 'Coral', hex: '#FB7185', rgb: [251, 113, 133] },
  { id: 3, name: 'Lime',  hex: '#A3E635', rgb: [163, 230, 53] },
  { id: 4, name: 'Amber', hex: '#FBBF24', rgb: [251, 191, 36] }
];

export class MarsEngine {
  constructor(instance) {
    this.exports = instance.exports;
    this.memory = instance.exports.memory;
    this.coresize = 8000;
    this._bindViews();
  }

  static async load(wasmUrl = './mars.wasm') {
    let instance;
    if (typeof fetch === 'function' && typeof WebAssembly.instantiateStreaming === 'function') {
      try {
        const res = await WebAssembly.instantiateStreaming(fetch(wasmUrl), {});
        instance = res.instance;
      } catch {
        const resp = await fetch(wasmUrl);
        const bytes = await resp.arrayBuffer();
        const res = await WebAssembly.instantiate(bytes, {});
        instance = res.instance;
      }
    } else {
      const resp = await fetch(wasmUrl);
      const bytes = await resp.arrayBuffer();
      const res = await WebAssembly.instantiate(bytes, {});
      instance = res.instance;
    }
    return new MarsEngine(instance);
  }

  static async loadFromBytes(bytes) {
    const res = await WebAssembly.instantiate(bytes, {});
    return new MarsEngine(res.instance);
  }

  _bindViews() {
    const buf = this.memory.buffer;
    const e = this.exports;
    const maxSize = 16384;
    this.coreBytes = new DataView(buf, e.mars_core_ptr(), maxSize * 8);
    this.visOwner = new Uint8Array(buf, e.mars_vis_owner_ptr(), maxSize);
    this.visHeat  = new Uint8Array(buf, e.mars_vis_heat_ptr(), maxSize);
    this.visEvent = new Uint8Array(buf, e.mars_vis_event_ptr(), maxSize);
    this.visPc    = new Uint8Array(buf, e.mars_vis_pc_ptr(), maxSize);
  }

  resetPSpace() {
    this.exports.mars_reset_pspace();
  }

  setPSpaceResult(wIdx, val) {
    this.exports.mars_set_pspace_result(wIdx, val);
  }

  init({ coresize = 8000, maxCycles = 80000, maxProcesses = 8000, pspaceSize = 500, startTurn = 0 } = {}) {
    this.coresize = coresize;
    this.exports.mars_init(coresize, maxCycles, maxProcesses, pspaceSize, startTurn);
  }

  /**
   * Load assembled warriors into core with minimum separation distance
   */
  loadWarriors(assembledWarriors, { minDistance = 100, seed = null } = {}) {
    const coresize = this.coresize;
    const count = assembledWarriors.length;
    if (count === 0) return [];

    // Deterministic or random PRNG (Mulberry32)
    let s = (seed !== null ? seed : (Date.now() ^ (Math.random() * 0xFFFFFFFF))) >>> 0;
    const rand = () => {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    const placements = [];
    for (let i = 0; i < count; i++) {
      const w = assembledWarriors[i];
      let startAddr = 0;
      if (i === 0) {
        startAddr = Math.floor(rand() * coresize);
      } else {
        let placed = false;
        for (let attempt = 0; attempt < 200; attempt++) {
          const cand = Math.floor(rand() * coresize);
          let ok = true;
          for (let j = 0; j < placements.length; j++) {
            const p = placements[j];
            const distFwd = (cand - p.startAddr + coresize) % coresize;
            const distBwd = (p.startAddr - cand + coresize) % coresize;
            const needFwd = Math.max(minDistance, p.length);
            const needBwd = Math.max(minDistance, w.instructions.length);
            if (distFwd < needFwd || distBwd < needBwd) {
              ok = false;
              break;
            }
          }
          if (ok) {
            startAddr = cand;
            placed = true;
            break;
          }
        }
        if (!placed) {
          startAddr = (placements[0].startAddr + Math.floor((coresize / count) * i)) % coresize;
        }
      }

      const ownerId = i + 1;
      for (let k = 0; k < w.instructions.length; k++) {
        const ins = w.instructions[k];
        const addr = (startAddr + k) % coresize;
        this.exports.mars_set_cell(
          addr, ins.op, ins.mod, ins.aMode, ins.aVal, ins.bMode, ins.bVal, ownerId
        );
      }
      const startPc = (startAddr + w.org) % coresize;
      const wId = this.exports.mars_add_warrior(startPc, w.instructions.length);
      if (wId >= 0 && typeof this.exports.mars_set_warrior_pin === 'function') {
        this.exports.mars_set_warrior_pin(wId, w.pin !== undefined && w.pin !== null ? w.pin : -1);
      }
      placements.push({ startAddr, startPc, length: w.instructions.length });
    }

    this.exports.mars_refresh_pc_markers();
    return placements;
  }

  step(cycles = 1) {
    return this.exports.mars_step(cycles) === 1;
  }

  decayHeat(amount = 14) {
    this.exports.mars_decay_heat(amount);
  }

  getCell(addr) {
    const idx = ((addr % this.coresize) + this.coresize) % this.coresize;
    const off = idx * 8;
    const dv = this.coreBytes;
    return {
      addr: idx,
      op: dv.getUint8(off),
      mod: dv.getUint8(off + 1),
      aMode: dv.getUint8(off + 2),
      bMode: dv.getUint8(off + 3),
      aVal: dv.getUint16(off + 4, true),
      bVal: dv.getUint16(off + 6, true),
      owner: this.visOwner[idx],
      heat: this.visHeat[idx],
      event: this.visEvent[idx],
      pcMask: this.visPc[idx]
    };
  }

  getState() {
    const e = this.exports;
    const n = e.mars_get_num_warriors();
    const warriors = [];
    for (let i = 0; i < n; i++) {
      warriors.push({
        id: i,
        alive: e.mars_get_warrior_alive(i) === 1,
        procs: e.mars_get_warrior_procs(i),
        pc: e.mars_get_warrior_pc(i),
        execs: e.mars_get_warrior_execs(i),
        writes: e.mars_get_warrior_writes(i)
      });
    }
    return {
      coresize: e.mars_get_coresize(),
      cycle: e.mars_get_cycle(),
      maxCycles: e.mars_get_max_cycles(),
      finished: e.mars_is_finished() === 1,
      winner: e.mars_get_winner(),
      warriors
    };
  }
}
