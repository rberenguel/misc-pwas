/*
 * MARS — Memory Array Redcode Simulator (ICWS '94)
 * Standalone WebAssembly Engine
 */
#include <stdint.h>
#include <stddef.h>

#ifdef __EMSCRIPTEN__
#include <emscripten/emscripten.h>
#define EXPORT EMSCRIPTEN_KEEPALIVE
#else
#define EXPORT
#endif

#define MAX_CORESIZE 16384
#define MAX_WARRIORS 4
#define MAX_PROCS    8192
#define MAX_PSPACE   1024

/* Opcodes */
enum {
    OP_DAT = 0,
    OP_MOV = 1,
    OP_ADD = 2,
    OP_SUB = 3,
    OP_MUL = 4,
    OP_DIV = 5,
    OP_MOD = 6,
    OP_JMP = 7,
    OP_JMZ = 8,
    OP_JMN = 9,
    OP_DJN = 10,
    OP_SPL = 11,
    OP_SEQ = 12,
    OP_SNE = 13,
    OP_SLT = 14,
    OP_NOP = 15,
    OP_LDP = 16,
    OP_STP = 17
};

/* Modifiers */
enum {
    MOD_A  = 0,
    MOD_B  = 1,
    MOD_AB = 2,
    MOD_BA = 3,
    MOD_F  = 4,
    MOD_X  = 5,
    MOD_I  = 6
};

/* Addressing modes */
enum {
    MODE_IMM     = 0, /* # */
    MODE_DIR     = 1, /* $ */
    MODE_A_IND   = 2, /* * */
    MODE_B_IND   = 3, /* @ */
    MODE_A_PRE   = 4, /* { */
    MODE_B_PRE   = 5, /* < */
    MODE_A_POST  = 6, /* } */
    MODE_B_POST  = 7  /* > */
};

/* Visual event types */
enum {
    EVT_NONE  = 0,
    EVT_READ  = 1,
    EVT_WRITE = 2,
    EVT_EXEC  = 3,
    EVT_SPLIT = 4,
    EVT_DEATH = 5
};

/* 8-byte compact instruction */
typedef struct {
    uint8_t  op;
    uint8_t  mod;
    uint8_t  a_mode;
    uint8_t  b_mode;
    uint16_t a_val;
    uint16_t b_val;
} Cell;

typedef struct {
    uint16_t queue[MAX_PROCS];
    uint32_t head;
    uint32_t tail;
    uint32_t count;
    uint32_t alive;
    uint32_t start_addr;
    uint32_t length;
    uint32_t total_execs;
    uint32_t total_writes;
    uint32_t total_splits;
} Warrior;

/* Core & visualization buffers (directly mapped by JS) */
static Cell     g_core[MAX_CORESIZE];
static uint8_t  g_vis_owner[MAX_CORESIZE];
static uint8_t  g_vis_heat[MAX_CORESIZE];
static uint8_t  g_vis_event[MAX_CORESIZE];
static uint8_t  g_vis_pc[MAX_CORESIZE];

/* Warrior state & P-space */
static Warrior  g_warriors[MAX_WARRIORS];
static uint16_t g_pspace[MAX_WARRIORS][MAX_PSPACE];
static uint16_t g_pspace_res[MAX_WARRIORS];
static int32_t  g_warrior_pin[MAX_WARRIORS];
static uint32_t g_pspace_slot[MAX_WARRIORS];

/* Simulation parameters & state */
static uint32_t g_coresize     = 8000;
static uint32_t g_max_cycles   = 80000;
static uint32_t g_max_procs    = 8000;
static uint32_t g_pspacesize   = 500;
static uint32_t g_num_warriors = 0;
static uint32_t g_cycle        = 0;
static uint32_t g_finished     = 0;
static int32_t  g_winner       = -1; /* -1 = running/tie, 0..3 = sole winner */
static uint32_t g_start_turn   = 0;

/* Helper: fast modular wrap for +/- 1 and additions */
static inline uint16_t mod_add(uint32_t a, uint32_t b, uint32_t m) {
    uint32_t s = a + b;
    return (uint16_t)(s >= m ? s - m : s);
}

static inline uint16_t mod_sub(uint32_t a, uint32_t b, uint32_t m) {
    return (uint16_t)(a >= b ? a - b : a + m - b);
}

static inline uint16_t mod_inc(uint16_t a, uint32_t m) {
    uint32_t s = (uint32_t)a + 1u;
    return (uint16_t)(s >= m ? 0u : s);
}

static inline uint16_t mod_dec(uint16_t a, uint32_t m) {
    return (uint16_t)(a == 0u ? m - 1u : (uint32_t)a - 1u);
}

static inline void mark_vis(uint16_t addr, uint8_t owner, uint8_t evt, uint8_t heat) {
    if (owner) g_vis_owner[addr] = owner;
    g_vis_event[addr] = evt;
    if (heat > g_vis_heat[addr]) g_vis_heat[addr] = heat;
}

static inline void queue_push(Warrior *w, uint16_t pc) {
    if (w->count >= g_max_procs || w->count >= MAX_PROCS) return;
    w->queue[w->tail] = pc;
    w->tail = (w->tail + 1u) & (MAX_PROCS - 1u);
    w->count++;
}

static inline uint16_t queue_pop(Warrior *w) {
    uint16_t pc = w->queue[w->head];
    w->head = (w->head + 1u) & (MAX_PROCS - 1u);
    w->count--;
    return pc;
}

/* Exported pointer getters for zero-copy JS views */
EXPORT uintptr_t mars_core_ptr(void)      { return (uintptr_t)g_core; }
EXPORT uintptr_t mars_vis_owner_ptr(void) { return (uintptr_t)g_vis_owner; }
EXPORT uintptr_t mars_vis_heat_ptr(void)  { return (uintptr_t)g_vis_heat; }
EXPORT uintptr_t mars_vis_event_ptr(void) { return (uintptr_t)g_vis_event; }
EXPORT uintptr_t mars_vis_pc_ptr(void)    { return (uintptr_t)g_vis_pc; }

/* Exported state getters */
EXPORT uint32_t mars_get_coresize(void)   { return g_coresize; }
EXPORT uint32_t mars_get_cycle(void)      { return g_cycle; }
EXPORT uint32_t mars_get_max_cycles(void) { return g_max_cycles; }
EXPORT uint32_t mars_is_finished(void)    { return g_finished; }
EXPORT int32_t  mars_get_winner(void)     { return g_winner; }
EXPORT uint32_t mars_get_num_warriors(void) { return g_num_warriors; }

EXPORT uint32_t mars_get_warrior_procs(uint32_t w) {
    if (w >= MAX_WARRIORS) return 0;
    return g_warriors[w].count;
}

EXPORT uint32_t mars_get_warrior_alive(uint32_t w) {
    if (w >= MAX_WARRIORS) return 0;
    return g_warriors[w].alive;
}

EXPORT uint32_t mars_get_warrior_pc(uint32_t w) {
    if (w >= MAX_WARRIORS || g_warriors[w].count == 0) return 0xFFFFFFFFu;
    return g_warriors[w].queue[g_warriors[w].head];
}

EXPORT uint32_t mars_get_warrior_execs(uint32_t w) {
    return w < MAX_WARRIORS ? g_warriors[w].total_execs : 0;
}

EXPORT uint32_t mars_get_warrior_writes(uint32_t w) {
    return w < MAX_WARRIORS ? g_warriors[w].total_writes : 0;
}

EXPORT void mars_reset_pspace(void) {
    for (uint32_t w = 0; w < MAX_WARRIORS; w++) {
        for (uint32_t i = 0; i < MAX_PSPACE; i++) {
            g_pspace[w][i] = 0;
        }
        g_pspace_res[w]  = (uint16_t)(g_coresize - 1u);
        g_warrior_pin[w] = -1;
        g_pspace_slot[w] = w;
    }
}

EXPORT void mars_set_pspace_result(uint32_t w, uint16_t val) {
    if (w < MAX_WARRIORS) {
        g_pspace_res[w] = (uint16_t)(val % g_coresize);
    }
}

EXPORT void mars_set_warrior_pin(uint32_t w, int32_t pin) {
    if (w >= MAX_WARRIORS) return;
    g_warrior_pin[w] = pin;
    g_pspace_slot[w] = w;
    if (pin >= 0) {
        for (uint32_t j = 0; j < w; j++) {
            if (g_warrior_pin[j] == pin) {
                g_pspace_slot[w] = g_pspace_slot[j];
                break;
            }
        }
    }
}

EXPORT void mars_init(uint32_t coresize, uint32_t max_cycles, uint32_t max_procs, uint32_t pspacesize, uint32_t start_turn) {
    if (coresize < 16) coresize = 16;
    if (coresize > MAX_CORESIZE) coresize = MAX_CORESIZE;
    if (max_procs > MAX_PROCS) max_procs = MAX_PROCS;
    if (pspacesize < 1) pspacesize = 1;
    if (pspacesize > MAX_PSPACE) pspacesize = MAX_PSPACE;

    g_coresize     = coresize;
    g_max_cycles   = max_cycles;
    g_max_procs    = max_procs;
    g_pspacesize   = pspacesize;
    g_num_warriors = 0;
    g_cycle        = 0;
    g_finished     = 0;
    g_winner       = -1;
    g_start_turn   = start_turn;

    for (uint32_t i = 0; i < coresize; i++) {
        g_core[i].op     = OP_DAT;
        g_core[i].mod    = MOD_F;
        g_core[i].a_mode = MODE_DIR;
        g_core[i].b_mode = MODE_DIR;
        g_core[i].a_val  = 0;
        g_core[i].b_val  = 0;
        g_vis_owner[i]   = 0;
        g_vis_heat[i]    = 0;
        g_vis_event[i]   = EVT_NONE;
        g_vis_pc[i]      = 0;
    }

    for (uint32_t w = 0; w < MAX_WARRIORS; w++) {
        g_warriors[w].head         = 0;
        g_warriors[w].tail         = 0;
        g_warriors[w].count        = 0;
        g_warriors[w].alive        = 0;
        g_warriors[w].start_addr   = 0;
        g_warriors[w].length       = 0;
        g_warriors[w].total_execs  = 0;
        g_warriors[w].total_writes = 0;
        g_warriors[w].total_splits = 0;
    }
}

EXPORT void mars_set_cell(uint32_t addr, uint8_t op, uint8_t mod, uint8_t a_mode, uint16_t a_val, uint8_t b_mode, uint16_t b_val, uint8_t owner) {
    uint32_t m = g_coresize;
    uint32_t idx = addr % m;
    g_core[idx].op     = op;
    g_core[idx].mod    = mod;
    g_core[idx].a_mode = a_mode;
    g_core[idx].b_mode = b_mode;
    g_core[idx].a_val  = (uint16_t)(a_val % m);
    g_core[idx].b_val  = (uint16_t)(b_val % m);
    if (owner) {
        g_vis_owner[idx] = owner;
        g_vis_heat[idx]  = 180;
        g_vis_event[idx] = EVT_WRITE;
    }
}

EXPORT int32_t mars_add_warrior(uint32_t start_pc, uint32_t length) {
    if (g_num_warriors >= MAX_WARRIORS) return -1;
    uint32_t id = g_num_warriors++;
    Warrior *w = &g_warriors[id];
    uint16_t pc = (uint16_t)(start_pc % g_coresize);
    w->head = 0;
    w->tail = 0;
    w->count = 0;
    w->alive = 1;
    w->start_addr = pc;
    w->length = length;
    queue_push(w, pc);
    g_vis_pc[pc] |= (uint8_t)(1u << id);
    return (int32_t)id;
}

/* Evaluate one operand according to ICWS '94 rules */
static inline uint16_t eval_operand(
    uint16_t pc,
    uint8_t  mode,
    uint16_t val,
    uint8_t  owner_id,
    Cell    *out_cell,
    const Cell *ir
) {
    uint32_t m = g_coresize;
    if (mode == MODE_IMM) {
        *out_cell = *ir;
        return pc;
    }

    uint16_t ptr = mod_add(pc, val, m);

    if (mode == MODE_DIR) {
        *out_cell = g_core[ptr];
        if (ptr != pc) mark_vis(ptr, 0, EVT_READ, 90);
        return ptr;
    }

    /* Indirect modes */
    if (mode == MODE_A_PRE) {
        g_core[ptr].a_val = mod_dec(g_core[ptr].a_val, m);
        mark_vis(ptr, owner_id, EVT_WRITE, 200);
        g_warriors[owner_id - 1u].total_writes++;
    } else if (mode == MODE_B_PRE) {
        g_core[ptr].b_val = mod_dec(g_core[ptr].b_val, m);
        mark_vis(ptr, owner_id, EVT_WRITE, 200);
        g_warriors[owner_id - 1u].total_writes++;
    }

    uint16_t offset = (mode == MODE_A_IND || mode == MODE_A_PRE || mode == MODE_A_POST)
        ? g_core[ptr].a_val
        : g_core[ptr].b_val;
    uint16_t target = mod_add(ptr, offset, m);

    /* Fetch target BEFORE post-increment per ICWS '94 */
    *out_cell = g_core[target];
    mark_vis(target, 0, EVT_READ, 110);

    if (mode == MODE_A_POST) {
        g_core[ptr].a_val = mod_inc(g_core[ptr].a_val, m);
        mark_vis(ptr, owner_id, EVT_WRITE, 200);
        g_warriors[owner_id - 1u].total_writes++;
    } else if (mode == MODE_B_POST) {
        g_core[ptr].b_val = mod_inc(g_core[ptr].b_val, m);
        mark_vis(ptr, owner_id, EVT_WRITE, 200);
        g_warriors[owner_id - 1u].total_writes++;
    }

    return target;
}

static void exec_warrior(uint32_t w_idx) {
    Warrior *w = &g_warriors[w_idx];
    if (!w->alive || w->count == 0) return;

    uint32_t m = g_coresize;
    uint8_t owner = (uint8_t)(w_idx + 1u);
    uint16_t pc = queue_pop(w);
    uint16_t next_pc = mod_inc(pc, m);

    Cell ir = g_core[pc];
    w->total_execs++;
    mark_vis(pc, owner, EVT_EXEC, 220);

    /* Evaluate A then B */
    Cell ira, irb;
    uint16_t rpa = eval_operand(pc, ir.a_mode, ir.a_val, owner, &ira, &ir);
    uint16_t wpb = eval_operand(pc, ir.b_mode, ir.b_val, owner, &irb, &ir);

    uint8_t mod = ir.mod;
    Cell *dst = &g_core[wpb];

    switch (ir.op) {
        case OP_DAT:
            mark_vis(pc, owner, EVT_DEATH, 255);
            /* Process terminates (do not re-enqueue) */
            break;

        case OP_MOV:
            switch (mod) {
                case MOD_A:  dst->a_val = ira.a_val; break;
                case MOD_B:  dst->b_val = ira.b_val; break;
                case MOD_AB: dst->b_val = ira.a_val; break;
                case MOD_BA: dst->a_val = ira.b_val; break;
                case MOD_F:  dst->a_val = ira.a_val; dst->b_val = ira.b_val; break;
                case MOD_X:  dst->b_val = ira.a_val; dst->a_val = ira.b_val; break;
                case MOD_I:  *dst = ira; break;
            }
            mark_vis(wpb, owner, EVT_WRITE, 255);
            w->total_writes++;
            queue_push(w, next_pc);
            break;

        case OP_ADD:
            switch (mod) {
                case MOD_A:  dst->a_val = mod_add(irb.a_val, ira.a_val, m); break;
                case MOD_B:  dst->b_val = mod_add(irb.b_val, ira.b_val, m); break;
                case MOD_AB: dst->b_val = mod_add(irb.b_val, ira.a_val, m); break;
                case MOD_BA: dst->a_val = mod_add(irb.a_val, ira.b_val, m); break;
                case MOD_F:
                case MOD_I:
                    dst->a_val = mod_add(irb.a_val, ira.a_val, m);
                    dst->b_val = mod_add(irb.b_val, ira.b_val, m);
                    break;
                case MOD_X:
                    dst->b_val = mod_add(irb.b_val, ira.a_val, m);
                    dst->a_val = mod_add(irb.a_val, ira.b_val, m);
                    break;
            }
            mark_vis(wpb, owner, EVT_WRITE, 230);
            w->total_writes++;
            queue_push(w, next_pc);
            break;

        case OP_SUB:
            switch (mod) {
                case MOD_A:  dst->a_val = mod_sub(irb.a_val, ira.a_val, m); break;
                case MOD_B:  dst->b_val = mod_sub(irb.b_val, ira.b_val, m); break;
                case MOD_AB: dst->b_val = mod_sub(irb.b_val, ira.a_val, m); break;
                case MOD_BA: dst->a_val = mod_sub(irb.a_val, ira.b_val, m); break;
                case MOD_F:
                case MOD_I:
                    dst->a_val = mod_sub(irb.a_val, ira.a_val, m);
                    dst->b_val = mod_sub(irb.b_val, ira.b_val, m);
                    break;
                case MOD_X:
                    dst->b_val = mod_sub(irb.b_val, ira.a_val, m);
                    dst->a_val = mod_sub(irb.a_val, ira.b_val, m);
                    break;
            }
            mark_vis(wpb, owner, EVT_WRITE, 230);
            w->total_writes++;
            queue_push(w, next_pc);
            break;

        case OP_MUL:
            switch (mod) {
                case MOD_A:  dst->a_val = (uint16_t)(((uint32_t)irb.a_val * ira.a_val) % m); break;
                case MOD_B:  dst->b_val = (uint16_t)(((uint32_t)irb.b_val * ira.b_val) % m); break;
                case MOD_AB: dst->b_val = (uint16_t)(((uint32_t)irb.b_val * ira.a_val) % m); break;
                case MOD_BA: dst->a_val = (uint16_t)(((uint32_t)irb.a_val * ira.b_val) % m); break;
                case MOD_F:
                case MOD_I:
                    dst->a_val = (uint16_t)(((uint32_t)irb.a_val * ira.a_val) % m);
                    dst->b_val = (uint16_t)(((uint32_t)irb.b_val * ira.b_val) % m);
                    break;
                case MOD_X:
                    dst->b_val = (uint16_t)(((uint32_t)irb.b_val * ira.a_val) % m);
                    dst->a_val = (uint16_t)(((uint32_t)irb.a_val * ira.b_val) % m);
                    break;
            }
            mark_vis(wpb, owner, EVT_WRITE, 230);
            w->total_writes++;
            queue_push(w, next_pc);
            break;

        case OP_DIV: {
            int died = 0;
            switch (mod) {
                case MOD_A:
                    if (ira.a_val == 0) died = 1;
                    else dst->a_val = (uint16_t)(irb.a_val / ira.a_val);
                    break;
                case MOD_B:
                    if (ira.b_val == 0) died = 1;
                    else dst->b_val = (uint16_t)(irb.b_val / ira.b_val);
                    break;
                case MOD_AB:
                    if (ira.a_val == 0) died = 1;
                    else dst->b_val = (uint16_t)(irb.b_val / ira.a_val);
                    break;
                case MOD_BA:
                    if (ira.b_val == 0) died = 1;
                    else dst->a_val = (uint16_t)(irb.a_val / ira.b_val);
                    break;
                case MOD_F:
                case MOD_I:
                    if (ira.a_val != 0) dst->a_val = (uint16_t)(irb.a_val / ira.a_val); else died = 1;
                    if (ira.b_val != 0) dst->b_val = (uint16_t)(irb.b_val / ira.b_val); else died = 1;
                    break;
                case MOD_X:
                    if (ira.a_val != 0) dst->b_val = (uint16_t)(irb.b_val / ira.a_val); else died = 1;
                    if (ira.b_val != 0) dst->a_val = (uint16_t)(irb.a_val / ira.b_val); else died = 1;
                    break;
            }
            if (died) {
                mark_vis(pc, owner, EVT_DEATH, 255);
            } else {
                mark_vis(wpb, owner, EVT_WRITE, 230);
                w->total_writes++;
                queue_push(w, next_pc);
            }
            break;
        }

        case OP_MOD: {
            int died = 0;
            switch (mod) {
                case MOD_A:
                    if (ira.a_val == 0) died = 1;
                    else dst->a_val = (uint16_t)(irb.a_val % ira.a_val);
                    break;
                case MOD_B:
                    if (ira.b_val == 0) died = 1;
                    else dst->b_val = (uint16_t)(irb.b_val % ira.b_val);
                    break;
                case MOD_AB:
                    if (ira.a_val == 0) died = 1;
                    else dst->b_val = (uint16_t)(irb.b_val % ira.a_val);
                    break;
                case MOD_BA:
                    if (ira.b_val == 0) died = 1;
                    else dst->a_val = (uint16_t)(irb.a_val % ira.b_val);
                    break;
                case MOD_F:
                case MOD_I:
                    if (ira.a_val != 0) dst->a_val = (uint16_t)(irb.a_val % ira.a_val); else died = 1;
                    if (ira.b_val != 0) dst->b_val = (uint16_t)(irb.b_val % ira.b_val); else died = 1;
                    break;
                case MOD_X:
                    if (ira.a_val != 0) dst->b_val = (uint16_t)(irb.b_val % ira.a_val); else died = 1;
                    if (ira.b_val != 0) dst->a_val = (uint16_t)(irb.a_val % ira.b_val); else died = 1;
                    break;
            }
            if (died) {
                mark_vis(pc, owner, EVT_DEATH, 255);
            } else {
                mark_vis(wpb, owner, EVT_WRITE, 230);
                w->total_writes++;
                queue_push(w, next_pc);
            }
            break;
        }

        case OP_JMP:
            queue_push(w, rpa);
            break;

        case OP_JMZ: {
            int jump = 0;
            if (mod == MOD_A || mod == MOD_BA)      jump = (irb.a_val == 0);
            else if (mod == MOD_B || mod == MOD_AB) jump = (irb.b_val == 0);
            else                                    jump = (irb.a_val == 0 && irb.b_val == 0);
            queue_push(w, jump ? rpa : next_pc);
            break;
        }

        case OP_JMN: {
            int jump = 0;
            if (mod == MOD_A || mod == MOD_BA)      jump = (irb.a_val != 0);
            else if (mod == MOD_B || mod == MOD_AB) jump = (irb.b_val != 0);
            else                                    jump = (irb.a_val != 0 || irb.b_val != 0);
            queue_push(w, jump ? rpa : next_pc);
            break;
        }

        case OP_DJN: {
            int jump = 0;
            if (mod == MOD_A || mod == MOD_BA) {
                dst->a_val = mod_dec(dst->a_val, m);
                uint16_t v = mod_dec(irb.a_val, m);
                jump = (v != 0);
            } else if (mod == MOD_B || mod == MOD_AB) {
                dst->b_val = mod_dec(dst->b_val, m);
                uint16_t v = mod_dec(irb.b_val, m);
                jump = (v != 0);
            } else {
                dst->a_val = mod_dec(dst->a_val, m);
                dst->b_val = mod_dec(dst->b_val, m);
                uint16_t va = mod_dec(irb.a_val, m);
                uint16_t vb = mod_dec(irb.b_val, m);
                jump = (va != 0 || vb != 0);
            }
            mark_vis(wpb, owner, EVT_WRITE, 210);
            w->total_writes++;
            queue_push(w, jump ? rpa : next_pc);
            break;
        }

        case OP_SPL:
            queue_push(w, next_pc);
            queue_push(w, rpa);
            w->total_splits++;
            mark_vis(pc, owner, EVT_SPLIT, 240);
            break;

        case OP_SEQ: {
            int eq = 0;
            switch (mod) {
                case MOD_A:  eq = (ira.a_val == irb.a_val); break;
                case MOD_B:  eq = (ira.b_val == irb.b_val); break;
                case MOD_AB: eq = (ira.a_val == irb.b_val); break;
                case MOD_BA: eq = (ira.b_val == irb.a_val); break;
                case MOD_F:  eq = (ira.a_val == irb.a_val && ira.b_val == irb.b_val); break;
                case MOD_X:  eq = (ira.a_val == irb.b_val && ira.b_val == irb.a_val); break;
                case MOD_I:
                    eq = (ira.op == irb.op && ira.mod == irb.mod &&
                          ira.a_mode == irb.a_mode && ira.a_val == irb.a_val &&
                          ira.b_mode == irb.b_mode && ira.b_val == irb.b_val);
                    break;
            }
            queue_push(w, eq ? mod_inc(next_pc, m) : next_pc);
            break;
        }

        case OP_SNE: {
            int eq = 0;
            switch (mod) {
                case MOD_A:  eq = (ira.a_val == irb.a_val); break;
                case MOD_B:  eq = (ira.b_val == irb.b_val); break;
                case MOD_AB: eq = (ira.a_val == irb.b_val); break;
                case MOD_BA: eq = (ira.b_val == irb.a_val); break;
                case MOD_F:  eq = (ira.a_val == irb.a_val && ira.b_val == irb.b_val); break;
                case MOD_X:  eq = (ira.a_val == irb.b_val && ira.b_val == irb.a_val); break;
                case MOD_I:
                    eq = (ira.op == irb.op && ira.mod == irb.mod &&
                          ira.a_mode == irb.a_mode && ira.a_val == irb.a_val &&
                          ira.b_mode == irb.b_mode && ira.b_val == irb.b_val);
                    break;
            }
            queue_push(w, !eq ? mod_inc(next_pc, m) : next_pc);
            break;
        }

        case OP_SLT: {
            int lt = 0;
            switch (mod) {
                case MOD_A:  lt = (ira.a_val < irb.a_val); break;
                case MOD_B:  lt = (ira.b_val < irb.b_val); break;
                case MOD_AB: lt = (ira.a_val < irb.b_val); break;
                case MOD_BA: lt = (ira.b_val < irb.a_val); break;
                case MOD_F:
                case MOD_I:  lt = (ira.a_val < irb.a_val && ira.b_val < irb.b_val); break;
                case MOD_X:  lt = (ira.a_val < irb.b_val && ira.b_val < irb.a_val); break;
            }
            queue_push(w, lt ? mod_inc(next_pc, m) : next_pc);
            break;
        }

        case OP_NOP:
            queue_push(w, next_pc);
            break;

        case OP_LDP: {
            uint32_t pidx = (mod == MOD_A || mod == MOD_AB)
                ? (ira.a_val % g_pspacesize)
                : (ira.b_val % g_pspacesize);
            uint16_t pval = (pidx == 0)
                ? g_pspace_res[w_idx]
                : g_pspace[g_pspace_slot[w_idx]][pidx];
            if (mod == MOD_A || mod == MOD_BA) dst->a_val = pval;
            else                               dst->b_val = pval;
            mark_vis(wpb, owner, EVT_WRITE, 200);
            w->total_writes++;
            queue_push(w, next_pc);
            break;
        }

        case OP_STP: {
            uint16_t sval = (mod == MOD_A || mod == MOD_AB) ? ira.a_val : ira.b_val;
            uint32_t pidx = (mod == MOD_A || mod == MOD_BA)
                ? (irb.a_val % g_pspacesize)
                : (irb.b_val % g_pspacesize);
            if (pidx != 0) {
                g_pspace[g_pspace_slot[w_idx]][pidx] = sval;
            }
            queue_push(w, next_pc);
            break;
        }

        default:
            break;
    }

    if (w->count == 0) {
        w->alive = 0;
    }
}

/* Refresh g_vis_pc with current active process heads */
EXPORT void mars_refresh_pc_markers(void) {
    uint32_t m = g_coresize;
    for (uint32_t i = 0; i < m; i++) {
        g_vis_pc[i] = 0;
    }
    for (uint32_t w = 0; w < g_num_warriors; w++) {
        Warrior *war = &g_warriors[w];
        if (!war->alive || war->count == 0) continue;
        uint8_t bit = (uint8_t)(1u << w);
        /* Mark head and up to 64 recent processes for clean visibility */
        uint32_t limit = war->count < 64u ? war->count : 64u;
        uint32_t idx = war->head;
        for (uint32_t k = 0; k < limit; k++) {
            g_vis_pc[war->queue[idx]] |= bit;
            idx = (idx + 1u) & (MAX_PROCS - 1u);
        }
    }
}

/* Step N cycles; returns 1 if round is finished, 0 otherwise */
EXPORT uint32_t mars_step(uint32_t cycles) {
    if (g_finished) return 1;

    uint32_t nw = g_num_warriors;
    if (nw == 0) {
        g_finished = 1;
        return 1;
    }

    for (uint32_t c = 0; c < cycles; c++) {
        if (g_cycle >= g_max_cycles) {
            g_finished = 1;
            g_winner = -1;
            break;
        }

        for (uint32_t i = 0; i < nw; i++) {
            uint32_t w_idx = (g_start_turn + i) % nw;
            if (g_warriors[w_idx].alive) {
                exec_warrior(w_idx);
            }
        }

        g_cycle++;

        uint32_t alive_count = 0;
        int32_t last_alive = -1;
        for (uint32_t w = 0; w < nw; w++) {
            if (g_warriors[w].alive) {
                alive_count++;
                last_alive = (int32_t)w;
            }
        }

        if (nw > 1 && alive_count <= 1) {
            g_finished = 1;
            g_winner = (alive_count == 1) ? last_alive : -1;
            break;
        } else if (nw == 1 && alive_count == 0) {
            g_finished = 1;
            g_winner = -1;
            break;
        } else if (g_cycle >= g_max_cycles) {
            g_finished = 1;
            g_winner = -1;
            break;
        }
    }

    mars_refresh_pc_markers();
    return g_finished;
}

/* Decay visual heat across the core */
EXPORT void mars_decay_heat(uint8_t amount) {
    uint32_t m = g_coresize;
    for (uint32_t i = 0; i < m; i++) {
        uint8_t h = g_vis_heat[i];
        if (h > amount) {
            g_vis_heat[i] = (uint8_t)(h - amount);
        } else {
            g_vis_heat[i] = 0;
            if (g_vis_event[i] == EVT_READ || g_vis_event[i] == EVT_EXEC) {
                g_vis_event[i] = EVT_NONE;
            }
        }
    }
}
