import fs from 'node:fs';
import { assemble, disassembleCell } from '../src/assembler.js';
import { BUILTIN_WARRIORS } from '../src/warriors.js';
import { MarsEngine } from '../src/mars-engine.js';

const bytes = fs.readFileSync(new URL('../mars.wasm', import.meta.url));
const engine = await MarsEngine.loadFromBytes(bytes);

let failures = 0;
function assert(cond, msg) {
  if (!cond) {
    console.error('FAIL:', msg);
    failures++;
  } else {
    console.log('PASS:', msg);
  }
}

// 1. Assemble all built-in warriors
const assembled = {};
for (const w of BUILTIN_WARRIORS) {
  const res = assemble(w.code, { coresize: 8000 });
  assert(res.ok, `Assemble ${w.name} (${res.ok ? res.instructions.length + ' ins, org=' + res.org : res.error})`);
  if (res.ok) assembled[w.id] = res;
}

// 2. Test Imp solo execution (moves forward 1 cell per cycle)
engine.init({ coresize: 8000, maxCycles: 100, maxProcesses: 8000 });
const [impP] = engine.loadWarriors([assembled.imp], { seed: 42 });
engine.step(10);
const stImp = engine.getState();
assert(stImp.warriors[0].alive && stImp.warriors[0].pc === (impP.startPc + 10) % 8000,
  `Imp advances PC by 10 (expected ${(impP.startPc + 10) % 8000}, got ${stImp.warriors[0].pc})`);

// 3. Test Dwarf vs Imp (classic battle)
engine.init({ coresize: 8000, maxCycles: 80000, maxProcesses: 8000 });
engine.loadWarriors([assembled.dwarf, assembled.imp], { seed: 1234 });
const finished = engine.step(80000);
const stDI = engine.getState();
assert(finished, `Dwarf vs Imp completes (cycles=${stDI.cycle}, winner=${stDI.winner})`);

// 4. Test Mice vs Dwarf (Mice should replicate > 10 processes quickly)
engine.init({ coresize: 8000, maxCycles: 80000, maxProcesses: 8000 });
engine.loadWarriors([assembled.mice, assembled.dwarf], { seed: 777 });
engine.step(1000);
const stMD = engine.getState();
assert(stMD.warriors[0].procs > 5, `Mice replicates (procs=${stMD.warriors[0].procs} at cycle 1000)`);

// 5. Test Silk vs Carbonite
engine.init({ coresize: 8000, maxCycles: 80000, maxProcesses: 8000 });
engine.loadWarriors([assembled.silk, assembled.stone], { seed: 999 });
engine.step(500);
const stSC = engine.getState();
assert(stSC.warriors[0].procs > 20, `Silk replicates rapidly (procs=${stSC.warriors[0].procs} at cycle 500)`);

// 6. Test disassembly
const cell = engine.getCell(impP.startPc);
const dis = disassembleCell(cell, 8000);
assert(typeof dis === 'string' && dis.length > 5, `Disassemble cell: "${dis}"`);

// 7. Benchmark speed: 80,000 cycles of Silk vs Mice
const t0 = performance.now();
engine.init({ coresize: 8000, maxCycles: 80000, maxProcesses: 8000 });
engine.loadWarriors([assembled.silk, assembled.mice], { seed: 2026 });
engine.step(80000);
const dt = (performance.now() - t0).toFixed(2);
const stBench = engine.getState();
console.log(`BENCH: Silk vs Mice (${stBench.cycle} cycles) in ${dt}ms, winner=${stBench.winner}`);

if (failures > 0) {
  process.exit(1);
}
console.log('ALL ENGINE TESTS PASSED!');
