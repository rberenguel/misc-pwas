/*
 * ICWS '94 / pMARS Redcode Preprocessor, Assembler & Disassembler
 * Supports:
 *  - All 18 ICWS '94 opcodes, 7 modifiers (with default rules), 8 addressing modes
 *  - Multi-line EQU macros & expression EQUs
 *  - Nested FOR / ROF loops with & / &0 label concatenation & conditional FOR
 *  - Full pMARS expression operators: || && == != < <= > >= + - * / % ! unary +/-
 *  - ;assert directives, PIN, ORG, END, CURLINE, and predefined constants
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

/* Full pMARS recursive-descent expression evaluator */
export function evalExpr(exprStr, lookup) {
  const tokens = [];
  let i = 0;
  const s = exprStr.trim();

  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) { i++; continue; }

    // Two-char operators
    const two = s.slice(i, i + 2);
    if (two === '||' || two === '&&' || two === '==' || two === '!=' || two === '<=' || two === '>=') {
      tokens.push({ type: 'op', val: two });
      i += 2;
      continue;
    }

    if ('+-*/%()!<>'.includes(ch)) {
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

    if (/[A-Za-z_]/.test(ch)) {
      let id = '';
      while (i < s.length && /[A-Za-z0-9_]/.test(s[i])) id += s[i++];
      tokens.push({ type: 'id', val: id });
      continue;
    }

    throw new Error(`Unexpected character "${ch}" in expression "${exprStr}"`);
  }

  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];

  function parseOr() {
    let left = parseAnd();
    while (peek() && peek().type === 'op' && peek().val === '||') {
      next();
      const right = parseAnd();
      left = (left !== 0 || right !== 0) ? 1 : 0;
    }
    return left;
  }

  function parseAnd() {
    let left = parseEquality();
    while (peek() && peek().type === 'op' && peek().val === '&&') {
      next();
      const right = parseEquality();
      left = (left !== 0 && right !== 0) ? 1 : 0;
    }
    return left;
  }

  function parseEquality() {
    let left = parseRelational();
    while (peek() && peek().type === 'op' && (peek().val === '==' || peek().val === '!=')) {
      const op = next().val;
      const right = parseRelational();
      left = (op === '==' ? left === right : left !== right) ? 1 : 0;
    }
    return left;
  }

  function parseRelational() {
    let left = parseAddSub();
    while (peek() && peek().type === 'op' && (peek().val === '<' || peek().val === '<=' || peek().val === '>' || peek().val === '>=')) {
      const op = next().val;
      const right = parseAddSub();
      if (op === '<') left = left < right ? 1 : 0;
      else if (op === '<=') left = left <= right ? 1 : 0;
      else if (op === '>') left = left > right ? 1 : 0;
      else left = left >= right ? 1 : 0;
    }
    return left;
  }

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
    if (peek() && peek().type === 'op' && (peek().val === '+' || peek().val === '-' || peek().val === '!')) {
      const op = next().val;
      const v = parseUnary();
      if (op === '-') return -v;
      if (op === '!') return v === 0 ? 1 : 0;
      return v;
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
      const v = parseOr();
      if (!peek() || peek().val !== ')') throw new Error(`Missing closing ")" in "${exprStr}"`);
      next();
      return v;
    }
    throw new Error(`Unexpected token "${t.val}" in "${exprStr}"`);
  }

  if (tokens.length === 0) return 0;
  const result = parseOr();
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
 * Assemble ICWS '94 / pMARS Redcode source into instructions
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
    WARRIORS: warriors,
    VERSION: 94
  };

  const rawLines = source.replace(/\r\n/g, '\n').split('\n');
  const equs = new Map(); // name -> string[] (lines)
  const asserts = [];
  const sourceLines = [];

  // Pass 1: Extract metadata, ;assert directives, strip comments
  for (let idx = 0; idx < rawLines.length; idx++) {
    const raw = rawLines[idx];
    const lineNo = idx + 1;

    const commentIdx = raw.indexOf(';');
    if (commentIdx !== -1) {
      const comment = raw.slice(commentIdx + 1).trim();
      const mName = comment.match(/^name\s+(.+)$/i);
      const mAuthor = comment.match(/^author\s+(.+)$/i);
      const mStrat = comment.match(/^strategy\s+(.+)$/i);
      const mAssert = comment.match(/^assert\s+(.+)$/i);
      if (mName) meta.name = mName[1].trim();
      else if (mAuthor) meta.author = mAuthor[1].trim();
      else if (mStrat) meta.strategy += (meta.strategy ? ' ' : '') + mStrat[1].trim();
      else if (mAssert) asserts.push({ lineNo, expr: mAssert[1].trim() });
    }

    const code = (commentIdx !== -1 ? raw.slice(0, commentIdx) : raw).trim();
    if (!code) continue;
    sourceLines.push({ lineNo, code });
  }

  // Helper: expand inline (single-line) EQUs inside expressions
  function expandInlineEqus(text, depth = 0) {
    if (depth > 16 || equs.size === 0) return text;
    let out = text;
    let changed = false;
    for (const [k, lines] of equs.entries()) {
      if (lines.length !== 1) continue;
      const re = new RegExp(`\\b${k}\\b`, 'gi');
      if (re.test(out)) {
        out = out.replace(re, `(${lines[0]})`);
        changed = true;
      }
    }
    return changed ? expandInlineEqus(out, depth + 1) : out;
  }

  // Recursive preprocessor: handles EQU (single & multi-line) and nested FOR/ROF
  const labels = new Map();
  const parsed = [];
  let orgExpr = null;
  let pinExpr = null;
  let endReached = false;
  let curLine = 0;
  let lastEquKey = null;

  function substituteIter(code, iterLabel, k) {
    if (!iterLabel) return code;
    let out = code;
    // Zero-padded concatenation: &0i -> 01, 02...
    out = out.replace(new RegExp(`&0${iterLabel}\\b`, 'gi'), String(k).padStart(2, '0'));
    // Direct concatenation: &i -> 1, 2...
    out = out.replace(new RegExp(`&${iterLabel}\\b`, 'gi'), String(k));
    // Standalone identifier in expressions
    out = out.replace(new RegExp(`\\b${iterLabel}\\b`, 'gi'), String(k));
    return out;
  }

  function processBlock(lines, depth = 0) {
    if (depth > 32) throw { lineNo: lines[0]?.lineNo || 1, message: 'Macro/FOR recursion limit exceeded' };

    for (let i = 0; i < lines.length; i++) {
      if (endReached) break;
      const { lineNo, code } = lines[i];

      // Continuation of multi-line EQU: `EQU <text>` (no leading label)
      const mContEqu = code.match(/^EQU\s+(.+)$/i);
      if (mContEqu && lastEquKey) {
        equs.get(lastEquKey).push(mContEqu[1].trim());
        continue;
      }

      // Named EQU definition: `NAME[:] EQU <text>`
      const mEqu = code.match(/^([A-Za-z_][A-Za-z0-9_]*):?\s+EQU\s+(.+)$/i);
      if (mEqu) {
        const key = mEqu[1].toUpperCase();
        equs.set(key, [mEqu[2].trim()]);
        lastEquKey = key;
        continue;
      }

      lastEquKey = null;

      // FOR / ROF block (supports nested FOR and conditional FOR)
      const mFor = code.match(/^(?:([A-Za-z_][A-Za-z0-9_]*):?\s+)?FOR\s+(.+)$/i);
      if (mFor) {
        const iterLabel = mFor[1] || null;
        const countExpr = expandInlineEqus(mFor[2]);
        let count = 0;
        try {
          count = evalExpr(countExpr, (id) => {
            const u = id.toUpperCase();
            if (u === 'CURLINE') return curLine;
            if (constants[u] !== undefined) return constants[u];
            if (labels.has(u)) return labels.get(u);
            if (equs.has(u) && equs.get(u).length === 1) {
              return evalExpr(expandInlineEqus(equs.get(u)[0]), (x) => constants[x.toUpperCase()]);
            }
            return undefined;
          });
        } catch (e) {
          throw { lineNo, message: e.message };
        }

        const body = [];
        let nest = 1;
        i++;
        while (i < lines.length && nest > 0) {
          const l = lines[i];
          if (/^(?:[A-Za-z_][A-Za-z0-9_]*:?\s+)?FOR\b/i.test(l.code)) nest++;
          else if (/^ROF\b/i.test(l.code)) nest--;
          if (nest > 0) body.push(l);
          i++;
        }
        if (nest !== 0) {
          throw { lineNo, message: 'Unclosed FOR block (missing ROF)' };
        }
        i--; // outer loop increments

        const safeCount = Math.max(0, Math.min(count, maxLength * 2));
        for (let k = 1; k <= safeCount; k++) {
          const iterLines = body.map((bl) => ({
            lineNo: bl.lineNo,
            code: substituteIter(bl.code, iterLabel, k)
          }));
          processBlock(iterLines, depth + 1);
          if (endReached) break;
        }
        continue;
      }

      if (/^ROF\b/i.test(code)) {
        throw { lineNo, message: 'Unexpected ROF without matching FOR' };
      }

      // Check if whole line (or after leading labels) invokes a multi-line EQU macro
      let rest = code;
      while (rest.length > 0) {
        const mWord = rest.match(/^([A-Za-z_][A-Za-z0-9_.]*)(:?)(?:\s+(.*))?$/);
        if (!mWord) break;
        const word = mWord[1];
        const hasColon = mWord[2] === ':';
        const after = (mWord[3] || '').trim();
        const up = word.toUpperCase();

        // Multi-line or instruction EQU expansion
        if (!hasColon && !after && equs.has(up)) {
          const macroLines = equs.get(up).map((ml) => ({ lineNo, code: ml }));
          processBlock(macroLines, depth + 1);
          rest = '';
          break;
        }

        if (!hasColon && isInstructionOrPseudo(word)) {
          break;
        }

        if (up.includes('.')) {
          throw { lineNo, message: `Unknown opcode "${word}"` };
        }
        labels.set(up, curLine);
        rest = after;
      }

      if (!rest) continue;

      // Expand single-line instruction EQU if first token is an EQU alias
      const mFirst = rest.match(/^([A-Za-z_][A-Za-z0-9_.]*)(?:\s+(.*))?$/);
      if (mFirst && equs.has(mFirst[1].toUpperCase()) && !isInstructionOrPseudo(mFirst[1])) {
        const eqLines = equs.get(mFirst[1].toUpperCase());
        const tail = mFirst[2] ? ' ' + mFirst[2] : '';
        const expanded = eqLines.map((ml, idx) => ({
          lineNo,
          code: idx === eqLines.length - 1 ? ml + tail : ml
        }));
        processBlock(expanded, depth + 1);
        continue;
      }

      // Parse opcode or pseudo-op
      const mOp = rest.match(/^([A-Za-z_][A-Za-z0-9_.]*)(?:\s+(.*))?$/);
      if (!mOp) {
        throw { lineNo, message: `Syntax error "${rest}"` };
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
        pinExpr = operandsStr || '0';
        continue;
      }

      const [opBase, modStr] = opToken.split('.');
      const opCode = OPCODE_MAP[opBase];
      if (opCode === undefined) {
        throw { lineNo, message: `Unknown instruction "${opToken}"` };
      }

      let explicitMod = null;
      if (modStr !== undefined) {
        if (MODIFIER_MAP[modStr] === undefined) {
          throw { lineNo, message: `Invalid modifier ".${modStr}"` };
        }
        explicitMod = MODIFIER_MAP[modStr];
      }

      const [opA, opB] = splitOperands(operandsStr);
      let aSpec, bSpec;

      if (opB === null) {
        if (opCode === OPCODE_MAP.DAT) {
          aSpec = { mode: MODE_MAP['#'], expr: '0' };
          bSpec = opA ? parseOperandToken(opA) : { mode: MODE_MAP['#'], expr: '0' };
        } else {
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
        aExpr: expandInlineEqus(aSpec.expr),
        bMode: bSpec.mode,
        bExpr: expandInlineEqus(bSpec.expr)
      });
      curLine++;
    }
  }

  try {
    processBlock(sourceLines);
  } catch (err) {
    return { ok: false, error: `Line ${err.lineNo || 1}: ${err.message || err}`, line: err.lineNo || 1, meta };
  }

  // Evaluate ;assert directives
  for (const a of asserts) {
    const lookup = (id) => {
      const u = id.toUpperCase();
      if (constants[u] !== undefined) return constants[u];
      if (labels.has(u)) return labels.get(u);
      if (equs.has(u) && equs.get(u).length === 1) {
        return evalExpr(expandInlineEqus(equs.get(u)[0]), lookup);
      }
      return undefined;
    };
    try {
      const val = evalExpr(expandInlineEqus(a.expr), lookup);
      if (val === 0) {
        return { ok: false, error: `Line ${a.lineNo}: ;assert failed (${a.expr})`, line: a.lineNo, meta };
      }
    } catch (e) {
      return { ok: false, error: `Line ${a.lineNo}: ;assert error: ${e.message}`, line: a.lineNo, meta };
    }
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

  // Pass 3: Resolve operand expressions
  const instructions = [];
  for (const ins of parsed) {
    const lookup = (id) => {
      const u = id.toUpperCase();
      if (u === 'CURLINE') return ins.addr;
      if (labels.has(u)) return labels.get(u) - ins.addr;
      if (constants[u] !== undefined) return constants[u];
      if (equs.has(u) && equs.get(u).length === 1) {
        return evalExpr(expandInlineEqus(equs.get(u)[0]), lookup);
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
      if (equs.has(u) && equs.get(u).length === 1) {
        return evalExpr(expandInlineEqus(equs.get(u)[0]), orgLookup);
      }
      return undefined;
    };
    try {
      org = normMod(evalExpr(expandInlineEqus(orgExpr), orgLookup), coresize);
    } catch (e) {
      return { ok: false, error: `ORG error: ${e.message}`, line: 1, meta };
    }
  }

  // Resolve PIN
  let pin = null;
  if (pinExpr !== null) {
    const pinLookup = (id) => {
      const u = id.toUpperCase();
      if (constants[u] !== undefined) return constants[u];
      if (equs.has(u) && equs.get(u).length === 1) {
        return evalExpr(expandInlineEqus(equs.get(u)[0]), pinLookup);
      }
      return undefined;
    };
    try {
      pin = Math.abs(evalExpr(expandInlineEqus(pinExpr), pinLookup)) % 65536;
    } catch (e) {
      return { ok: false, error: `PIN error: ${e.message}`, line: 1, meta };
    }
  }

  return {
    ok: true,
    meta,
    org,
    pin,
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
