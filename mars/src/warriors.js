/*
 * Curated Classic ICWS '94 Redcode Warriors
 */

export const BUILTIN_WARRIORS = [
  {
    id: 'dwarf',
    name: 'Dwarf',
    author: 'A.K. Dewdney',
    archetype: 'Bomber',
    description: 'The iconic 1984 DAT bomber. Drops lethal DAT bombs every 4 cells across the entire core.',
    code: `;redcode-94
;name Dwarf
;author A.K. Dewdney
;strategy Classic 4-step DAT bomber

        ORG     loop
bomb    DAT.F   #0,     #0
loop    ADD.AB  #4,     bomb
        MOV.I   bomb,   @bomb
        JMP.A   loop
        END`
  },
  {
    id: 'imp',
    name: 'Imp',
    author: 'A.K. Dewdney',
    archetype: 'Imp',
    description: 'One single instruction that copies itself forward forever. Nearly impossible to kill without a core clear.',
    code: `;redcode-94
;name Imp
;author A.K. Dewdney
;strategy The eternal single-instruction runner

        MOV.I   $0,     $1
        END`
  },
  {
    id: 'mice',
    name: 'Mice',
    author: 'Chip Wendell',
    archetype: 'Paper',
    description: 'Legendary self-replicating warrior that spawns copies of itself throughout core, overwhelming bombers.',
    code: `;redcode-94
;name Mice
;author Chip Wendell
;strategy Classic self-replicating paper

        ORG     start
ptr     DAT.F   #0,     #0
start   MOV.AB  #12,    ptr
loop    MOV.I   @ptr,   <copy
        DJN.B   loop,   ptr
        SPL.A   @copy
        ADD.AB  #653,   copy
        JMZ.A   start,  ptr
copy    DAT.F   #0,     #833
        END`
  },
  {
    id: 'silk',
    name: 'Silk',
    author: 'Juha Pohjalainen',
    archetype: 'Paper',
    description: 'Ultra-fast parallel replicator using SPL chains to flood the core with living copies in hundreds of cycles.',
    code: `;redcode-94
;name Silk
;author Juha Pohjalainen
;strategy High-speed parallel replicator

        ORG     silk
step1   EQU     3620
step2   EQU     1270

silk    SPL.B   $1,     #0
        MOV.I   $-1,    $0
        SPL.B   $1,     #0
        SPL.B   step1,  #0
        MOV.I   >-1,    }-1
        MOV.I   bomb,   >2005
        MOV.I   bomb,   }2042
        JMP.A   silk,   #0
bomb    DAT.F   <2667,  <5334
        END`
  },
  {
    id: 'stone',
    name: 'Carbonite',
    author: 'Ian Sutton',
    archetype: 'Stone',
    description: 'Compact, ferocious stone bomber with an aggressive 2-step carpet pattern and self-modifying decoy.',
    code: `;redcode-94
;name Carbonite
;author Ian Sutton
;strategy Fast compact stone bomber

        ORG     start
dbomb   DAT.F   #-1,    #0
start   SPL.B   #0,     #0
        MOV.I   dbomb,  @ptr
ptr     ADD.AB  #3039,  #197
        JMP.A   $-2,    <-2
        END`
  },
  {
    id: 'scanner',
    name: 'Blur',
    author: 'Anton Marsden',
    archetype: 'Scanner',
    description: 'Sleek 0.5c B-scanner that hunts for non-empty cells and wipes detected enemies with an SPL/DAT carpet.',
    code: `;redcode-94
;name Blur
;author Anton Marsden
;strategy Fast B-scanner with SPL/DAT clear

        ORG     scan
step    EQU     70
time    EQU     2210

top     MOV.I   sbomb,  >ptr
scan    SEQ.I   2*step, 2*step+8
        MOV.AB  scan,   @top
a       SUB.F   inc,    scan
        JMN.B   top,    @top
inc     SPL.B   #-step, >-step
        MOV.I   clr,    >gate
        DJN.F   $-1,    >gate
clr     DAT.F   <2667,  #12
sbomb   SPL.B   #0,     #0
ptr     DAT.F   #0,     #15
gate    DAT.F   #0,     #10
        END`
  },
  {
    id: 'vampire',
    name: 'Vampire',
    author: 'Classic',
    archetype: 'Vampire',
    description: 'Scatters JMP fangs across core that hijack enemy processes and trap them in an endless SPL pit.',
    code: `;redcode-94
;name Vampire
;author Core War Classic
;strategy Throws JMP fangs to trap enemies in a pit

        ORG     loop
step    EQU     3044
fang    JMP.A   pit-step, step
loop    ADD.F   inc,    fang
        MOV.I   fang,   @fang
        JMP.A   loop,   #0
inc     DAT.F   #-step, #step
pit     SPL.B   $0,     #0
        SPL.B   $-1,    #0
        JMP.A   pit,    #0
        END`
  },
  {
    id: 'impring',
    name: 'Imp Spiral',
    author: 'Classic',
    archetype: 'Imp Ring',
    description: 'Launches a resilient 3-point binary imp spiral (step 2667) that slices right through standard bombers.',
    code: `;redcode-94
;name Imp Spiral
;author Core War Classic
;strategy 3-point 2667 imp ring launcher

        ORG     launch
istep   EQU     2667

launch  SPL.B   $1,     #0
        SPL.B   $1,     #0
        ADD.A   #istep, jump
jump    JMP.A   imp-istep, #0
imp     MOV.I   #0,     istep
        END`
  }
];
