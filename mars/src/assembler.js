/*
 * ICWS '94 Redcode Assembler & Disassembler
 */

export const OPCODES = [
  'DAT', 'MOV', 'ADD', 'SUB', 'MUL', 'DIV', 'MOD',
  'JMP', 'JMZ', 'JMN', 'DJN', 'SPL', 'SEQ', 'SNE',
  'SLT', 'NOP', 'LDP', 'STP'
];

export const OPCODE_MAP = Object.fromEntries(OPCODES.map((op, i) => [op, i]));
OPCODE_MAP.CMP = OPCODE_MAP.SEQ;

export const MODIFIERS = ['A', 'B', 'AB', 'BA', 'F', 'X', 'I'];
export const MODIFIER_MAP = Object.fromEntries(MODIFIERS.map((m, i) => [m, i]));

export const MODES = ['#', '$', '*', '@', '{', '<', '}', '>'];
export const MODE_MAP = Object.fromEntries(MODES.map((m, i) => [m, i]));

const PSEUDO_OPS = new Set(['ORG', 'END', 'EQU', 'FOR', 'ROF', 'PIN']);

function defaultModifier(op, aMode, bMode) {
  switch (op) {
    case OPCODE_MAP.DAT:
    case OPCODE_MAP.NOP:
      return MODIFIER_MAP.F;
    case OPCODE_MAP.MOV:
    case OPCODE_MAP.SEQ:
    case OPCODE_MAP.SNE:
      if (aMode === MODE_MAP['#']) return MODIFIER_MAP.AB;
      if (bMode === MODE_MAP['#']) return MODIFIER_MAP.B;
      return MODIFIER_MAP.I;
    case OPCODE_MAP.ADD:
    case OPCODE_MAP.SUB:
    case OPCODE_MAP.MUL:
    case OPCODE_MAP.DIV:
    case OPCODE_MAP.MOD:
      if (aMode === MODE_MAP['#']) return MODIFIER_MAP.AB;
      if (bMode === MODE_MAP['#']) return MODIFIER_MAP.B;
      return MODIFIER_MAP.F;
    case OPCODE_MAP.SLT:
    case OPCODE_MAP.LDP:
    case OPCODE_MAP.STP:
      if (aMode === MODE_MAP['#']) return MODIFIER_MAP.AB;
      return MODIFIER_MAP.B;
    case OPCODE_MAP.JMP:
    case OPCODE_MAP.JMZ:
    case OPCODE_MAP.JMN:
    case OPCODE_MAP.DJN:
    case OPCODE_MAP.SPL:
      return MODIFIER_MAP.B;
    default:
      return MODIFIER_MAP.F;
  }
}

/* Recursive descent expression evaluator for Redcode arithmetic */
function evalExpr(exprStr, lookup) {
  const tokens = [];
  let i = 0;
  const s = exprStr.trim();
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) { i++; continue; }
    if ('+-*/%()'.includes(ch)) {
      tokens.push({ type: 'op', val: ch });
      i++;
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let num = '';
      while (i < s.length && /[0-9]/.test(s[i])) num += s[i++];
      tokens.push({ type: 'num', val: parseInt(num, 10) });
      continue;
    }
    if (/[A-Za-z_&]/.test(ch)) {
      let id = '';
      while (i < s.length && /[A-Za-z0-9_&]/.test(s[i])) id += s[i++];
      tokens.push({ type: 'id', val: id });
      continue;
    }
    throw new Error(`Unexpected character "${ch}" in expression "${exprStr}"`);
  }

  let pos = 0;
  function peek() { return tokens[pos]; }
  function next() { return tokens[pos++]; }

  function parseAddSub() {
    let left = parseMulDiv();
    while (peek() && peek().type === 'op' && (peek().val === '+' || peek().val === '-')) {
      const op = next().val;
      const right = parseMulDiv();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseMulDiv() {
    let left = parseUnary();
    while (peek() && peek().type === 'op' && (peek().val === '*' || peek().val === '/' || peek().val === '%')) {
      const op = next().val;
      const right = parseUnary();
      if (op === '*') left = Math.trunc(left * right);
      else if (op === '/') {
        if (right === 0) throw new Error('Division by zero in expression');
        left = Math.trunc(left / right);
      } else {
        if (right === 0) throw new Error('Modulo by zero in expression');
        left = left % right;
      }
    }
    return left;
  }

  function parseUnary() {
    if (peek() && peek().type === 'op' && (peek().val === '+' || peek().val === '-')) {
      const op = next().val;
      const v = parseUnary();
      return op === '-' ? -v : v;
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const t = peek();
    if (!t) throw new Error(`Unexpected end of expression "${exprStr}"`);
    if (t.type === 'num') {
      next();
      return t.val;
    }
    if (t.type === 'id') {
      next();
      const v = lookup(t.val);
      if (v === undefined) throw new Error(`Undefined symbol "${t.val}"`);
      return v;
    }
    if (t.type === 'op' && t.val === '(') {
      next();
      const v = parseAddSub();
      if (!peek() || peek().val !== ')') throw new Error(`Missing closing ")" in "${exprStr}"`);
      next();
      return v;
    }
    throw new Error(`Unexpected token "${t.val}" in "${exprStr}"`);
  }

  if (tokens.length === 0) return 0;
  const result = parseAddSub();
  if (pos < tokens.length) {
    throw new Error(`Unexpected token "${tokens[pos].val}" in "${exprStr}"`);
  }
  return result;
}

function normMod(val, coresize) {
  return ((val % coresize) + coresize) % coresize;
}

function splitOperands(rest) {
  let depth = 0;
  for (let i = 0; i < rest.length; i++) {
    const c = rest[i];
    if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ',' && depth === 0) {
      return [rest.slice(0, i).trim(), rest.slice(i + 1).trim()];
    }
  }
  return [rest.trim(), null];
}

function parseOperandToken(str) {
  const s = str.trim();
  if (!s) return { mode: MODE_MAP['$'], expr: '0' };
  const first = s[0];
  if (MODE_MAP[first] !== undefined) {
    return { mode: MODE_MAP[first], expr: s.slice(1).trim() || '0' };
  }
  return { mode: MODE_MAP['$'], expr: s };
}

function isInstructionOrPseudo(word) {
  const upper = word.toUpperCase();
  const base = upper.split('.')[0];
  return OPCODE_MAP[base] !== undefined || PSEUDO_OPS.has(base);
}

/**
 * Assemble ICWS '94 Redcode source into instructions
 */
export function assemble(source, config = {}) {
  const coresize = config.coresize || 8000;
  const maxCycles = config.maxCycles || 80000;
  const maxProcesses = config.maxProcesses || 8000;
  const maxLength = config.maxLength || 100;
  const minDistance = config.minDistance || 100;
  const pspaceSize = config.pspaceSize || Math.floor(coresize / 16);
  const warriors = config.warriors || 2;

  const meta = { name: 'Untitled', author: 'Anonymous', strategy: '' };
  const constants = {
    CORESIZE: coresize,
    MAXCYCLES: maxCycles,
    MAXPROCESSES: maxProcesses,
    MAXLENGTH: maxLength,
    MINDISTANCE: minDistance,
    PSPACESIZE: pspaceSize,
    WARRIORS: warriors
  };

  const rawLines = source.replace(/\r\n/g, '\n').split('\n');
  const equs = new Map();
  const labels = new Map();
  const parsed = [];
  let orgExpr = null;
  let endReached = false;
  let curLine = 0;

  // Helper to expand EQU substitutions inside an expression/line
  function expandEqus(text, depth = 0) {
    if (depth > 16 || equs.size === 0) return text;
    let out = text;
    let changed = false;
    for (const [k, v] of equs.entries()) {
      const re = new RegExp(`\\b${k}\\b`, 'gi');
      if (re.test(out)) {
        out = out.replace(re, `(${v})`);
        changed = true;
      }
    }
    return changed ? expandEqus(out, depth + 1) : out;
  }

  // Pass 1: Extract metadata, strip comments, expand simple FOR/ROF, collect EQUs & labels
  const expandedLines = [];
  for (let idx = 0; idx < rawLines.length; idx++) {
    const raw = rawLines[idx];
    const lineNo = idx + 1;

    // Extract metadata comments
    const commentIdx = raw.indexOf(';');
    if (commentIdx !== -1) {
      const comment = raw.slice(commentIdx + 1).trim();
      const mName = comment.match(/^name\s+(.+)$/i);
      const mAuthor = comment.match(/^author\s+(.+)$/i);
      const mStrat = comment.match(/^strategy\s+(.+)$/i);
      if (mName) meta.name = mName[1].trim();
      else if (mAuthor) meta.author = mAuthor[1].trim();
      else if (mStrat) meta.strategy += (meta.strategy ? ' ' : '') + mStrat[1].trim();
    }

    const code = (commentIdx !== -1 ? raw.slice(0, commentIdx) : raw).trim();
    if (!code) continue;
    expandedLines.push({ lineNo, code });
  }

  // Handle FOR/ROF expansion
  const flatLines = [];
  for (let i = 0; i < expandedLines.length; i++) {
    const { lineNo, code } = expandedLines[i];
    const mFor = code.match(/^(?:([A-Za-z_][A-Za-z0-9_]*)\s+)?FOR\s+(.+)$/i);
    if (mFor) {
      const iterLabel = mFor[1] || null;
      const countExpr = expandEqus(mFor[2]);
      let count = 0;
      try {
        count = evalExpr(countExpr, (id) => {
          const u = id.toUpperCase();
          if (constants[u] !== undefined) return constants[u];
          if (u === 'CURLINE') return flatLines.length;
          return undefined;
        });
      } catch (e) {
        return { ok: false, error: `Line ${lineNo}: ${e.message}`, line: lineNo, meta };
      }
      const body = [];
      let depth = 1;
      i++;
      while (i < expandedLines.length && depth > 0) {
        const l = expandedLines[i];
        if (/^(?:[A-Za-z_][A-Za-z0-9_]*\s+)?FOR\b/i.test(l.code)) depth++;
        else if (/^ROF\b/i.test(l.code)) depth--;
        if (depth > 0) body.push(l);
        i++;
      }
      i--; // outer loop increments
      const safeCount = Math.max(0, Math.min(count, maxLength));
      for (let k = 1; k <= safeCount; k++) {
        for (const bl of body) {
          let c = bl.code;
          if (iterLabel) {
            c = c.replace(new RegExp(`&${iterLabel}\\b`, 'gi'), String(k));
            c = c.replace(new RegExp(`\\b${iterLabel}\\b`, 'gi'), String(k));
          }
          flatLines.push({ lineNo: bl.lineNo, code: c });
        }
      }
      continue;
    }
    flatLines.push({ lineNo, code });
  }

  // Pass 2: Parse instructions, labels, EQU, ORG, END
  for (const { lineNo, code } of flatLines) {
    if (endReached) break;

    let rest = code;
    // Check for EQU first: `NAME EQU expr`
    const mEqu = rest.match(/^([A-Za-z_][A-Za-z0-9_]*):?\s+EQU\s+(.+)$/i);
    if (mEqu) {
      equs.set(mEqu[1].toUpperCase(), expandEqus(mEqu[2].trim()));
      continue;
    }

    // Extract leading labels
    while (rest.length > 0) {
      const mWord = rest.match(/^([A-Za-z_][A-Za-z0-9_.]*)(:?)(?:\s+(.*))?$/);
      if (!mWord) break;
      const word = mWord[1];
      const hasColon = mWord[2] === ':';
      const after = (mWord[3] || '').trim();

      if (!hasColon && isInstructionOrPseudo(word)) {
        break;
      }
      // It's a label
      const lblName = word.toUpperCase();
      if (lblName.includes('.')) {
        return { ok: false, error: `Line ${lineNo}: Unknown opcode "${word}"`, line: lineNo, meta };
      }
      labels.set(lblName, curLine);
      rest = after;
    }

    if (!rest) continue;

    // Now parse opcode or pseudo-op
    const mOp = rest.match(/^([A-Za-z_][A-Za-z0-9_.]*)(?:\s+(.*))?$/);
    if (!mOp) {
      return { ok: false, error: `Line ${lineNo}: Syntax error "${rest}"`, line: lineNo, meta };
    }

    const opToken = mOp[1].toUpperCase();
    const operandsStr = (mOp[2] || '').trim();

    if (opToken === 'ORG') {
      orgExpr = operandsStr || '0';
      continue;
    }
    if (opToken === 'END') {
      if (operandsStr) orgExpr = operandsStr;
      endReached = true;
      continue;
    }
    if (opToken === 'PIN') {
      continue;
    }

    const [opBase, modStr] = opToken.split('.');
    const opCode = OPCODE_MAP[opBase];
    if (opCode === undefined) {
      return { ok: false, error: `Line ${lineNo}: Unknown instruction "${opToken}"`, line: lineNo, meta };
    }

    let explicitMod = null;
    if (modStr !== undefined) {
      if (MODIFIER_MAP[modStr] === undefined) {
        return { ok: false, error: `Line ${lineNo}: Invalid modifier ".${modStr}"`, line: lineNo, meta };
      }
      explicitMod = MODIFIER_MAP[modStr];
    }

    const [opA, opB] = splitOperands(operandsStr);
    let aSpec, bSpec;

    if (opB === null) {
      if (opCode === OPCODE_MAP.DAT) {
        // ICWS '94: `DAT expr` -> `DAT #0, expr` (if no expr -> `DAT #0, #0`)
        aSpec = { mode: MODE_MAP['#'], expr: '0' };
        bSpec = opA ? parseOperandToken(opA) : { mode: MODE_MAP['#'], expr: '0' };
      } else {
        // Single-operand JMP/SPL/NOP etc: A-field = expr, B-field = $0 (or #0)
        aSpec = opA ? parseOperandToken(opA) : { mode: MODE_MAP['$'], expr: '0' };
        bSpec = { mode: MODE_MAP['$'], expr: '0' };
      }
    } else {
      aSpec = parseOperandToken(opA);
      bSpec = parseOperandToken(opB);
    }

    const mod = explicitMod !== null ? explicitMod : defaultModifier(opCode, aSpec.mode, bSpec.mode);

    parsed.push({
      lineNo,
      addr: curLine,
      op: opCode,
      mod,
      aMode: aSpec.mode,
      aExpr: expandEqus(aSpec.expr),
      bMode: bSpec.mode,
      bExpr: expandEqus(bSpec.expr)
    });
    curLine++;
  }

  if (parsed.length === 0) {
    return { ok: false, error: 'Warrior contains no executable instructions.', line: 1, meta };
  }
  if (parsed.length > maxLength) {
    return {
      ok: false,
      error: `Warrior length (${parsed.length}) exceeds MAXLENGTH (${maxLength}).`,
      line: parsed[maxLength].lineNo,
      meta
    };
  }

  // Pass 3: Resolve expressions
  const instructions = [];
  for (const ins of parsed) {
    const lookup = (id) => {
      const u = id.toUpperCase();
      if (u === 'CURLINE') return ins.addr;
      if (labels.has(u)) return labels.get(u) - ins.addr;
      if (constants[u] !== undefined) return constants[u];
      if (equs.has(u)) {
        return evalExpr(equs.get(u), lookup);
      }
      return undefined;
    };

    let aVal, bVal;
    try {
      aVal = normMod(evalExpr(ins.aExpr, lookup), coresize);
      bVal = normMod(evalExpr(ins.bExpr, lookup), coresize);
    } catch (e) {
      return { ok: false, error: `Line ${ins.lineNo}: ${e.message}`, line: ins.lineNo, meta };
    }

    instructions.push({
      op: ins.op,
      mod: ins.mod,
      aMode: ins.aMode,
      aVal,
      bMode: ins.bMode,
      bVal,
      lineNo: ins.lineNo
    });
  }

  // Resolve ORG
  let org = 0;
  if (orgExpr) {
    const orgLookup = (id) => {
      const u = id.toUpperCase();
      if (labels.has(u)) return labels.get(u);
      if (constants[u] !== undefined) return constants[u];
      if (equs.has(u)) return evalExpr(equs.get(u), orgLookup);
      return undefined;
    };
    try {
      org = normMod(evalExpr(expandEqus(orgExpr), orgLookup), coresize);
    } catch (e) {
      return { ok: false, error: `ORG error: ${e.message}`, line: 1, meta };
    }
  }

  return {
    ok: true,
    meta,
    org,
    instructions
  };
}

/**
 * Disassemble a cell into readable Redcode
 */
export function disassembleCell(cell, coresize = 8000) {
  const op = OPCODES[cell.op] || 'DAT';
  const mod = MODIFIERS[cell.mod] || 'F';
  const aMode = MODES[cell.aMode] || '$';
  const bMode = MODES[cell.bMode] || '$';

  const fmtVal = (v) => {
    const half = Math.floor(coresize / 2);
    return v > half ? String(v - coresize) : String(v);
  };

  return `${op}.${mod.padEnd(2, ' ')} ${aMode}${fmtVal(cell.aVal)}, ${bMode}${fmtVal(cell.bVal)}`;
}
