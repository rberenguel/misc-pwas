/*
 * Interactive Tutorials, Gauntlet Challenges, Snippets & ICWS '94 Reference
 */

export const OPCODE_DOCS = [
  { op: 'MOV', sig: 'MOV[.mod] A, B', short: 'Copy A to B (.I copies full instruction, .AB copies A-val to B-val).', example: 'MOV.I  $0, $1', snippet: 'MOV.I   $0,     $1' },
  { op: 'ADD', sig: 'ADD[.mod] A, B', short: 'Add A into B (modulo CORESIZE).', example: 'ADD.AB #4, bomb', snippet: 'ADD.AB  #4,     bomb' },
  { op: 'SUB', sig: 'SUB[.mod] A, B', short: 'Subtract A from B (modulo CORESIZE).', example: 'SUB.F  step, scan', snippet: 'SUB.F   #10,    scan' },
  { op: 'MUL', sig: 'MUL[.mod] A, B', short: 'Multiply B by A (modulo CORESIZE).', example: 'MUL.AB #2, count', snippet: 'MUL.AB  #2,     count' },
  { op: 'DIV', sig: 'DIV[.mod] A, B', short: 'Integer divide B by A. Div-by-zero kills the process!', example: 'DIV.AB #2, val', snippet: 'DIV.AB  #2,     val' },
  { op: 'MOD', sig: 'MOD[.mod] A, B', short: 'Remainder of B / A. Div-by-zero kills the process!', example: 'MOD.AB #4, val', snippet: 'MOD.AB  #4,     val' },
  { op: 'JMP', sig: 'JMP A [, B]', short: 'Jump unconditionally to address A.', example: 'JMP.A  loop', snippet: 'JMP.A   loop' },
  { op: 'JMZ', sig: 'JMZ[.mod] A, B', short: 'Jump to A if B-target field is zero.', example: 'JMZ.B  start, ptr', snippet: 'JMZ.B   start,  ptr' },
  { op: 'JMN', sig: 'JMN[.mod] A, B', short: 'Jump to A if B-target field is non-zero.', example: 'JMN.B  loop, count', snippet: 'JMN.B   loop,   count' },
  { op: 'DJN', sig: 'DJN[.mod] A, B', short: 'Decrement B-target by 1, then jump to A if non-zero.', example: 'DJN.B  loop, ptr', snippet: 'DJN.B   loop,   ptr' },
  { op: 'SPL', sig: 'SPL A [, B]', short: 'Spawn a new process at A (next line runs first, then A).', example: 'SPL.B  $1, #0', snippet: 'SPL.B   $1,     #0' },
  { op: 'SEQ', sig: 'SEQ[.mod] A, B', short: 'Skip next instruction if A equals B (alias: CMP).', example: 'SEQ.I  $10, $18', snippet: 'SEQ.I   $10,    $18' },
  { op: 'SNE', sig: 'SNE[.mod] A, B', short: 'Skip next instruction if A does NOT equal B.', example: 'SNE.I  $10, $18', snippet: 'SNE.I   $10,    $18' },
  { op: 'SLT', sig: 'SLT[.mod] A, B', short: 'Skip next instruction if A < B (unsigned mod CORESIZE).', example: 'SLT.AB #10, ptr', snippet: 'SLT.AB  #10,    ptr' },
  { op: 'DAT', sig: 'DAT A, B', short: 'Data cell — executing DAT immediately kills the process.', example: 'DAT.F  #0, #0', snippet: 'DAT.F   #0,     #0' },
  { op: 'NOP', sig: 'NOP A, B', short: 'No operation (still evaluates operand side effects like < >).', example: 'NOP.F  $0, $0', snippet: 'NOP.F   $0,     $0' },
  { op: 'LDP', sig: 'LDP[.mod] A, B', short: 'Load from persistent P-space cell A into B (cell 0 = last result).', example: 'LDP.AB #0, strat', snippet: 'LDP.AB  #0,     strat' },
  { op: 'STP', sig: 'STP[.mod] A, B', short: 'Store value A into persistent P-space cell B (cell 0 is read-only).', example: 'STP.AB #1, #1', snippet: 'STP.AB  #1,     #1' }
];

export const OPCODE_HINT_MAP = Object.fromEntries(
  OPCODE_DOCS.map((d) => [d.op, `${d.op} — ${d.short}`])
);
OPCODE_HINT_MAP.CMP = OPCODE_HINT_MAP.SEQ;
OPCODE_HINT_MAP.ORG = 'ORG — Sets the starting execution offset (label or number).';
OPCODE_HINT_MAP.EQU = 'EQU — Defines a compile-time constant or expression alias.';
OPCODE_HINT_MAP.END = 'END — Marks the end of source (optional entry label).';
OPCODE_HINT_MAP.FOR = 'FOR — Repeats the block up to ROF a fixed number of times.';
OPCODE_HINT_MAP.ROF = 'ROF — Closes a FOR assembly loop.';

export const MODE_DOCS = [
  { sym: '#', name: 'Immediate', desc: 'Uses the instruction itself as the operand (value is literal).' },
  { sym: '$', name: 'Direct (default)', desc: 'Relative offset from current instruction (pc + val).' },
  { sym: '*', name: 'A-Indirect', desc: 'Follows the A-field pointer stored at (pc + val).' },
  { sym: '@', name: 'B-Indirect', desc: 'Follows the B-field pointer stored at (pc + val).' },
  { sym: '{', name: 'A-Predecrement', desc: 'Decrements target A-field by 1 first, then follows it.' },
  { sym: '<', name: 'B-Predecrement', desc: 'Decrements target B-field by 1 first, then follows it.' },
  { sym: '}', name: 'A-Postincrement', desc: 'Follows target A-field, then increments it by 1.' },
  { sym: '>', name: 'B-Postincrement', desc: 'Follows target B-field, then increments it by 1.' }
];

export const MODIFIER_DOCS = [
  { sym: '.A',  desc: 'Reads A-field of source → writes A-field of dest.' },
  { sym: '.B',  desc: 'Reads B-field of source → writes B-field of dest.' },
  { sym: '.AB', desc: 'Reads A-field of source → writes B-field of dest.' },
  { sym: '.BA', desc: 'Reads B-field of source → writes A-field of dest.' },
  { sym: '.F',  desc: 'Both fields in parallel: A→A and B→B.' },
  { sym: '.X',  desc: 'Crossed fields: A→B and B→A.' },
  { sym: '.I',  desc: 'Entire instruction (opcode, modifier, modes, A & B).' }
];

export const SNIPPETS = [
  {
    name: 'DAT Bomber Loop',
    desc: 'Classic 4-cell carpet bomber',
    code: `bomb    DAT.F   #0,     #0\nloop    ADD.AB  #4,     bomb\n        MOV.I   bomb,   @bomb\n        JMP.A   loop`
  },
  {
    name: 'DJN Core Clear',
    desc: 'Wipes every cell in core with DAT',
    code: `ptr     DAT.F   #0,     #10\nclear   MOV.I   ptr,    >ptr\n        DJN.F   clear,  <ptr`
  },
  {
    name: '3-Point Imp Ring',
    desc: 'Spawns a 2667-step imp spiral',
    code: `        SPL.B   $1,     #0\n        SPL.B   $1,     #0\n        ADD.A   #2667,  $1\n        JMP.A   $1-2667,#0\n        MOV.I   #0,     2667`
  },
  {
    name: 'Simple B-Scanner',
    desc: 'Skips empty pairs until it spots an enemy',
    code: `scan    ADD.AB  #14,    ptr\n        SEQ.I   @ptr,   empty\n        MOV.I   bomb,   @ptr\n        JMP.A   scan\nptr     DAT.F   #0,     #20\nempty   DAT.F   #0,     #0\nbomb    DAT.F   #0,     #0`
  }
];

export const TUTORIAL_LESSONS = [
  {
    id: 'imp',
    step: '01',
    title: 'Your First Warrior: The Imp',
    body: 'Core memory is a ring of 8,000 instructions initialized to DAT. Executing DAT kills your process. A single MOV.I $0, $1 copies itself one cell ahead forever — wrapping endlessly around the core.',
    code: `;redcode-94
;name Mini Imp
        MOV.I   $0,     $1
        END`
  },
  {
    id: 'bomber',
    step: '02',
    title: 'Dropping Bombs with @ Indirect',
    body: 'To kill enemies, throw DAT bombs across core. ADD.AB #4, bomb advances the B-field of "bomb" by 4, and MOV.I bomb, @bomb copies the DAT to the address pointed to by bomb\'s B-field.',
    code: `;redcode-94
;name Mini Bomber
        ORG     loop
bomb    DAT.F   #0,     #0
loop    ADD.AB  #4,     bomb
        MOV.I   bomb,   @bomb
        JMP.A   loop
        END`
  },
  {
    id: 'replicator',
    step: '03',
    title: 'Swarming with SPL',
    body: 'SPL spawns a second thread of execution. Replicators ("Papers") copy themselves elsewhere in core and SPL into the copy — making them nearly immune to simple bombers.',
    code: `;redcode-94
;name Mini Paper
        ORG     copy
ptr     DAT.F   #0,     #0
copy    MOV.AB  #6,     ptr
loop    MOV.I   @ptr,   <dest
        DJN.B   loop,   ptr
        SPL.A   @dest
        ADD.AB  #700,   dest
        JMP.A   copy
dest    DAT.F   #0,     #700
        END`
  },
  {
    id: 'clear',
    step: '04',
    title: 'Core Clears & Anti-Imp Gates',
    body: 'An Imp is hard to hit with sparse bombs, but a core clear writes DAT to every consecutive cell using post-increment (>ptr). Adding <2667 in the DAT gate also trips 3-point Imp spirals!',
    code: `;redcode-94
;name Core Sweeper
        ORG     clear
gate    DAT.F   <2667,  #10
clear   SPL.B   #0,     #0
        MOV.I   gate,   >gate
        JMP.A   $-1,    #0
        END`
  },
  {
    id: 'triangle',
    step: '05',
    title: 'The Core War Triangle',
    body: 'Top warriors follow rock-paper-scissors: Stones (fast bombers) crush Scanners, Scanners (like Blur) hunt and wipe Papers, and Papers (like Silk & Mice) out-replicate Stones. Try mixing archetypes in Match mode!',
    code: null
  }
];

export const CHALLENGES = [
  {
    id: 'beat-dwarf',
    rank: 'Tier 1',
    title: 'Outsmart the Dwarf',
    opponentId: 'dwarf',
    opponentName: 'Dwarf',
    rounds: 20,
    targetWinPct: 65,
    hint: 'Dwarf bombs every 4 cells. Try a fast replicator, a tighter bomber, or a core clear!'
  },
  {
    id: 'beat-imp',
    rank: 'Tier 2',
    title: 'Squash the Imp',
    opponentId: 'imp',
    opponentName: 'Imp',
    rounds: 20,
    targetWinPct: 65,
    hint: 'Sparse bombs often draw against Imp. A core clear or SPL/DAT carpet catches it cleanly.'
  },
  {
    id: 'beat-vampire',
    rank: 'Tier 3',
    title: 'Stake the Vampire',
    opponentId: 'vampire',
    opponentName: 'Vampire',
    rounds: 20,
    targetWinPct: 60,
    hint: 'Vampire throws JMP fangs to trap you. Fast replication or quick bombing kills its pit.'
  },
  {
    id: 'beat-mice',
    rank: 'Tier 4',
    title: 'Exterminate Mice',
    opponentId: 'mice',
    opponentName: 'Mice',
    rounds: 20,
    targetWinPct: 60,
    hint: 'Mice multiplies fast. A scanner or a faster Silk-style paper can overwhelm it.'
  },
  {
    id: 'beat-blur',
    rank: 'Tier 5',
    title: 'Break the Scanner',
    opponentId: 'scanner',
    opponentName: 'Blur',
    rounds: 25,
    targetWinPct: 55,
    hint: 'Blur hunts non-empty cells and carpets them. Stay compact, bomb fast, or flood faster!'
  }
];
