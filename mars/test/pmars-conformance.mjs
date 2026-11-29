/*
 * pMARS / ICWS '94 Conformance & Preprocessor Test Suite
 */
import fs from 'node:fs';
import { assemble } from '../src/assembler.js';
import { MarsEngine } from '../src/mars-engine.js';

const bytes = fs.readFileSync(new URL('../mars.wasm', import.meta.url));
const engine = await MarsEngine.loadFromBytes(bytes);

let passed = 0;
let failed = 0;

function check(cond, msg) {
  if (cond) {
    console.log('PASS:', msg);
    passed++;
  } else {
    console.error('FAIL:', msg);
    failed++;
  }
}

function runSolo(source, cycles, config = {}) {
  const coresize = config.coresize || 8000;
  const maxProcesses = config.maxProcesses || 8000;
  const asm = assemble(source, { coresize, maxProcesses });
  if (!asm.ok) throw new Error(`Assembly failed: ${asm.error}`);
  engine.resetPSpace();
  engine.init({ coresize, maxCycles: 1000, maxProcesses, pspaceSize: Math.floor(coresize / 16) });
  const [p] = engine.loadWarriors([asm], { seed: 1 });
  engine.step(cycles);
  return { p, asm, state: engine.getState() };
}

// 1. Self-modifying MOV.I with post-increment >0:
// ICWS '94: read IRA = core[target] BEFORE incrementing pointer, then write IRA to dst
{
  const { p } = runSolo(`
    ORG start
    start MOV.I >ptr, $2
    ptr   DAT.F #0,   #2
          DAT.F #0,   #0
    src   DAT.F #42,  #99
  `, 1);
  const dstCell = engine.getCell(p.startAddr + 2);
  const ptrCell = engine.getCell(p.startAddr + 1);
  check(dstCell.aVal === 42 && dstCell.bVal === 99, 'Post-increment > fetches target before incrementing pointer');
  check(ptrCell.bVal === 3, 'Post-increment > increments pointer B-field after fetch');
}

// 2. A-operand post-increment side effect is visible to B-operand evaluation
{
  const { p } = runSolo(`
    ORG start
    start ADD.AB }ptr, @ptr
    ptr   DAT.F  #1,   #2
    aCell DAT.F  #10,  #0
    bCell DAT.F  #0,   #5
  `, 1);
  // ptr.a_val starts at 1 -> points to aCell (ptr+1), reads aVal=10, then increments ptr.a_val to 2
  // B-operand @ptr uses ptr.b_val=2 -> bCell (ptr+2), adds 10 to bCell.b_val (5 -> 15)
  const ptrCell = engine.getCell(p.startAddr + 1);
  const bCell = engine.getCell(p.startAddr + 3);
  check(ptrCell.aVal === 2 && bCell.bVal === 15, 'A-operand } post-increment executes before B-operand evaluation');
}

// 3. Immediate DJN self-decrement (#3 loops 3 times then falls through)
{
  const { p, state } = runSolo(`
    ORG loop
    loop  ADD.AB #1, count
          DJN.B  loop, #3
    done  JMP.A  $0
    count DAT.F  #0, #0
  `, 10);
  const cnt = engine.getCell(p.startAddr + 3);
  check(cnt.bVal === 3 && state.warriors[0].pc === (p.startAddr + 2) % 8000,
    `Immediate DJN.B #3 loops exactly 3 times (count=${cnt.bVal})`);
}

// 4. DIV.F partial write before divide-by-zero process death
{
  const { p, state } = runSolo(`
    ORG start
    start DIV.F src, dst
    src   DAT.F #2,  #0
    dst   DAT.F #10, #20
  `, 1);
  const dst = engine.getCell(p.startAddr + 2);
  check(!state.warriors[0].alive && dst.aVal === 5 && dst.bVal === 20,
    'DIV.F writes valid A-field quotient (10/2=5) before dying on B-field div-by-zero');
}

// 5. DIV.X partial write before divide-by-zero
{
  const { p, state } = runSolo(`
    ORG start
    start DIV.X src, dst
    src   DAT.F #0,  #4
    dst   DAT.F #12, #20
  `, 1);
  const dst = engine.getCell(p.startAddr + 2);
  check(!state.warriors[0].alive && dst.aVal === 3 && dst.bVal === 20,
    'DIV.X writes valid B->A quotient (12/4=3) before dying on A->B div-by-zero');
}

// 6. SPL queue ordering: next instruction executes BEFORE spawned target
{
  const { p } = runSolo(`
    ORG start
    start SPL.B  child
          MOV.AB #1, log
          DAT.F  #0, #0
    child MOV.AB #2, log
          DAT.F  #0, #0
    log   DAT.F  #0, #0
  `, 3);
  // Cycle 1: SPL pushes next(1) then child(3)
  // Cycle 2: executes line 1 (log=1)
  // Cycle 3: executes line 3 (log=2) -> final log should be 2!
  const log = engine.getCell(p.startAddr + 5);
  check(log.bVal === 2, 'SPL enqueues pc+1 before target (child runs second, log=2)');
}

// 7. SPL respects MAXPROCESSES cap
{
  const { state } = runSolo(`
    SPL.B $0, #0
    JMP.A $-1, #0
  `, 30, { maxProcesses: 8 });
  check(state.warriors[0].procs === 8, `SPL caps process queue at MAXPROCESSES=8 (got ${state.warriors[0].procs})`);
}

// 8. SEQ / SNE / SLT skip semantics
{
  const { p } = runSolo(`
    ORG start
    start SEQ.I  a, b
          ADD.AB #1, res
          SNE.A  a, c
          ADD.AB #2, res
          SLT.AB #5, c
          ADD.AB #4, res
          JMP.A  $0
    a     DAT.F  #3, #7
    b     DAT.F  #3, #7
    c     DAT.F  #3, #9
    res   DAT.F  #0, #0
  `, 10);
  // SEQ.I a,b -> equal -> skip ADD #1
  // SNE.A a,c -> 3==3 (not ne) -> execute ADD #2 (res=2)
  // SLT.AB #5, c -> 5 < 9 -> skip ADD #4
  const res = engine.getCell(p.startAddr + 10);
  check(res.bVal === 2, `SEQ/SNE/SLT modifiers skip accurately (res=${res.bVal})`);
}

// 9. P-Space: STP/LDP persistence, read-only cell 0, and shared PIN between warriors!
{
  const w1 = assemble(`
    PIN 4242
    ORG start
    start STP.AB #77, #5
          STP.AB #99, #0
          LDP.AB #0,  out0
          JMP.A  $0
    out0  DAT.F  #0,  #0
  `, { coresize: 8000 });
  const w2 = assemble(`
    PIN 4242
    ORG start
    start NOP.F  $0,  $0
          LDP.AB #5,  out5
          LDP.AB #0,  out0
          JMP.A  $0
    out5  DAT.F  #0,  #0
    out0  DAT.F  #0,  #0
  `, { coresize: 8000 });

  check(w1.ok && w1.pin === 4242 && w2.ok && w2.pin === 4242, 'PIN directive parsed on both warriors');
  engine.resetPSpace();
  engine.setPSpaceResult(0, 1);
  engine.setPSpaceResult(1, 0);
  engine.init({ coresize: 8000, maxCycles: 100, maxProcesses: 8000, pspaceSize: 500, startTurn: 0 });
  const [p1, p2] = engine.loadWarriors([w1, w2], { seed: 7 });
  engine.step(4);

  const w1Out0 = engine.getCell(p1.startAddr + 4);
  const w2Out5 = engine.getCell(p2.startAddr + 4);
  const w2Out0 = engine.getCell(p2.startAddr + 5);
  check(w1Out0.bVal === 1, `P-space cell 0 is read-only & private to W1 (got ${w1Out0.bVal})`);
  check(w2Out5.bVal === 77, `Shared PIN P-space lets W2 read W1's STP #77 at cell 5 (got ${w2Out5.bVal})`);
  check(w2Out0.bVal === 0, `P-space cell 0 remains private to W2 (got ${w2Out0.bVal})`);
}

// 10. pMARS Preprocessor: Multi-line EQU macros
{
  const asm = assemble(`
    boot EQU MOV.I src, dst
         EQU ADD.AB #4, dst
         EQU JMP.A boot_start
    ORG boot_start
    boot_start
         boot
    src  DAT.F #1, #2
    dst  DAT.F #0, #10
  `, { coresize: 8000 });
  check(asm.ok && asm.instructions.length === 5,
    `Multi-line EQU macro expands into 3 instructions + 2 DATs (got ${asm.ok ? asm.instructions.length : asm.error})`);
}

// 11. pMARS Preprocessor: Nested FOR/ROF, & / &0 concatenation, and conditional FOR
{
  const asm = assemble(`
    ;assert CORESIZE == 8000 && MAXLENGTH >= 100
    i FOR 3
      lbl&i  DAT.F #i, #0
      pad&0i NOP.F $0, #i
    ROF
    FOR CORESIZE == 8000
      JMP.A lbl1, pad03
    ROF
    FOR CORESIZE == 800
      DAT.F #99, #99
    ROF
  `, { coresize: 8000 });
  check(asm.ok && asm.instructions.length === 7,
    `Nested FOR/ROF + &/&0 label concat + conditional FOR (got ${asm.ok ? asm.instructions.length : asm.error})`);
  if (asm.ok) {
    // lbl1 is at addr 0, JMP is at addr 6 -> rel = -6 -> 7994
    // pad03 is at addr 5, JMP is at addr 6 -> rel = -1 -> 7999
    const jmp = asm.instructions[6];
    check(jmp.aVal === 7994 && jmp.bVal === 7999, `Concatenated labels lbl1 & pad03 resolve accurately (${jmp.aVal}, ${jmp.bVal})`);
  }
}

// 12. ;assert failure is caught cleanly
{
  const asm = assemble(`
    ;assert CORESIZE == 800
    MOV.I $0, $1
  `, { coresize: 8000 });
  check(!asm.ok && asm.error.includes(';assert failed'), `Failing ;assert reports clean error: "${asm.error}"`);
}

// 13. Expression operators: || && == != < <= > >= !
{
  const asm = assemble(`
    A EQU (10 > 5 && 3 != 4)
    B EQU (!0 || 0)
    C EQU (5 <= 5) + (6 >= 7)
    DAT.F #A + B, #C
  `, { coresize: 8000 });
  check(asm.ok && asm.instructions[0].aVal === 2 && asm.instructions[0].bVal === 1,
    `pMARS logical & comparison operators evaluate accurately (A+B=${asm.instructions?.[0]?.aVal}, C=${asm.instructions?.[0]?.bVal})`);
}

console.log(`\nCONFORMANCE SUMMARY: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
