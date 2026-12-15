// @ts-check
// Safe, deterministic expression evaluator for declarative Maelstrom ruleset packs.
// Zero eval / new Function; prototype-safe path access; bounded recursion & cache.

const MAX_LEN = 600;
const MAX_DEPTH = 40;
const CACHE_LIMIT = 512;
const BLOCKED_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/** @type {Map<string, any>} */
const astCache = new Map();

/** @param {unknown} v @param {number} [fallback] */
export const toNum = (v, fallback = 0) => {
  if (typeof v === "number") return Number.isFinite(v) ? v : fallback;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (v === null || v === undefined || v === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

/** @param {unknown} v */
export const toBool = (v) => {
  if (Array.isArray(v)) return v.length > 0;
  if (v && typeof v === "object") return Object.keys(v).length > 0;
  return Boolean(v);
};

/** @param {any} obj @param {string} path */
export function getPath(obj, path) {
  if (!obj || typeof obj !== "object" || !path) return undefined;
  let cur = obj;
  for (const part of String(path).split(".")) {
    if (cur === null || cur === undefined || typeof cur !== "object") return undefined;
    if (BLOCKED_KEYS.has(part)) return undefined;
    cur = cur[part];
  }
  return cur;
}

/** @param {any} obj @param {string} path @param {unknown} value */
export function setPath(obj, path, value) {
  if (!obj || typeof obj !== "object" || !path) return;
  const parts = String(path).split(".").filter(Boolean);
  if (!parts.length) return;
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const key = parts[i];
    if (BLOCKED_KEYS.has(key)) return;
    if (cur[key] === null || cur[key] === undefined || typeof cur[key] !== "object") cur[key] = {};
    cur = cur[key];
  }
  const last = parts[parts.length - 1];
  if (BLOCKED_KEYS.has(last)) return;
  cur[last] = value;
}

/** @param {any} obj @param {string} path */
export function deletePath(obj, path) {
  if (!obj || typeof obj !== "object" || !path) return;
  const parts = String(path).split(".").filter(Boolean);
  if (!parts.length) return;
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const key = parts[i];
    if (BLOCKED_KEYS.has(key) || !cur || typeof cur !== "object") return;
    cur = cur[key];
  }
  const last = parts[parts.length - 1];
  if (!BLOCKED_KEYS.has(last) && cur && typeof cur === "object") delete cur[last];
}

// --- Tokenizer -----------------------------------------------------------------------------------------------------------

/** @param {string} src */
function tokenize(src) {
  if (src.length > MAX_LEN) throw new Error("Expression is too long.");
  /** @type {{ type: string, value: any }[]} */
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    // Two-character operators
    const two = src.slice(i, i + 2);
    if (two === "==" || two === "!=" || two === "<=" || two === ">=" || two === "&&" || two === "||") {
      tokens.push({ type: "op", value: two });
      i += 2;
      continue;
    }
    // Single-character punctuation / operators
    if ("+-*/%<>!?():.,[]".includes(ch)) {
      tokens.push({ type: "punc", value: ch });
      i += 1;
      continue;
    }
    // String literal
    if (ch === "'" || ch === '"') {
      const quote = ch;
      let out = "";
      i += 1;
      while (i < src.length && src[i] !== quote) {
        if (src[i] === "\\" && i + 1 < src.length) {
          const next = src[i + 1];
          out += next === "n" ? "\n" : next === "t" ? "\t" : next;
          i += 2;
        } else {
          out += src[i];
          i += 1;
        }
      }
      if (src[i] !== quote) throw new Error(`Unterminated string in expression: ${src}`);
      i += 1;
      tokens.push({ type: "str", value: out });
      continue;
    }
    // Number literal
    if (/\d/.test(ch)) {
      let end = i;
      while (end < src.length && /[\d.]/.test(src[end])) end += 1;
      const n = Number(src.slice(i, end));
      if (!Number.isFinite(n)) throw new Error(`Invalid number in expression: ${src.slice(i, end)}`);
      tokens.push({ type: "num", value: n });
      i = end;
      continue;
    }
    // Identifier / keyword
    if (/[a-zA-Z_$]/.test(ch)) {
      let end = i;
      while (end < src.length && /[a-zA-Z0-9_$-]/.test(src[end])) {
        // Only allow '-' inside identifiers? No, '-' is subtraction! Stop at '-'.
        if (src[end] === "-") break;
        end += 1;
      }
      const word = src.slice(i, end);
      if (word === "true") tokens.push({ type: "bool", value: true });
      else if (word === "false") tokens.push({ type: "bool", value: false });
      else if (word === "null") tokens.push({ type: "null", value: null });
      else tokens.push({ type: "id", value: word });
      i = end;
      continue;
    }
    throw new Error(`Unexpected character "${ch}" in expression: ${src}`);
  }
  tokens.push({ type: "eof", value: null });
  return tokens;
}

// --- Parser (recursive descent) ------------------------------------------------------------------------------------------

/** @param {string} src */
export function parseExpr(src) {
  const key = String(src ?? "").trim();
  if (!key) return { kind: "lit", value: "" };
  const hit = astCache.get(key);
  if (hit) return hit;

  const tokens = tokenize(key);
  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];
  const match = (/** @type {string} */ type, /** @type {string} */ value) => {
    const t = peek();
    if (t.type === type && t.value === value) {
      pos += 1;
      return true;
    }
    return false;
  };
  const expect = (/** @type {string} */ type, /** @type {string} */ value) => {
    if (!match(type, value)) throw new Error(`Expected "${value}" in expression: ${key}`);
  };

  /** @param {number} [depth] @returns {any} */
  function parseTernary(depth = 0) {
    if (depth > MAX_DEPTH) throw new Error("Expression too deeply nested.");
    const test = parseOr(depth + 1);
    if (match("punc", "?")) {
      const thenExpr = parseTernary(depth + 1);
      expect("punc", ":");
      const elseExpr = parseTernary(depth + 1);
      return { kind: "cond", test, thenExpr, elseExpr };
    }
    return test;
  }

  /** @param {number} depth @returns {any} */
  function parseOr(depth) {
    let left = parseAnd(depth);
    while (match("op", "||")) left = { kind: "bin", op: "||", left, right: parseAnd(depth) };
    return left;
  }

  /** @param {number} depth @returns {any} */
  function parseAnd(depth) {
    let left = parseEq(depth);
    while (match("op", "&&")) left = { kind: "bin", op: "&&", left, right: parseEq(depth) };
    return left;
  }

  /** @param {number} depth @returns {any} */
  function parseEq(depth) {
    let left = parseRel(depth);
    while (peek().type === "op" && (peek().value === "==" || peek().value === "!=")) {
      const op = next().value;
      left = { kind: "bin", op, left, right: parseRel(depth) };
    }
    return left;
  }

  /** @param {number} depth @returns {any} */
  function parseRel(depth) {
    let left = parseAdd(depth);
    while (
      (peek().type === "op" && (peek().value === "<=" || peek().value === ">=")) ||
      (peek().type === "punc" && (peek().value === "<" || peek().value === ">"))
    ) {
      const op = next().value;
      left = { kind: "bin", op, left, right: parseAdd(depth) };
    }
    return left;
  }

  /** @param {number} depth @returns {any} */
  function parseAdd(depth) {
    let left = parseMul(depth);
    while (peek().type === "punc" && (peek().value === "+" || peek().value === "-")) {
      const op = next().value;
      left = { kind: "bin", op, left, right: parseMul(depth) };
    }
    return left;
  }

  /** @param {number} depth @returns {any} */
  function parseMul(depth) {
    let left = parseUnary(depth);
    while (peek().type === "punc" && (peek().value === "*" || peek().value === "/" || peek().value === "%")) {
      const op = next().value;
      left = { kind: "bin", op, left, right: parseUnary(depth) };
    }
    return left;
  }

  /** @param {number} depth @returns {any} */
  function parseUnary(depth) {
    if (peek().type === "punc" && (peek().value === "-" || peek().value === "+" || peek().value === "!")) {
      const op = next().value;
      return { kind: "unary", op, arg: parseUnary(depth + 1) };
    }
    return parsePostfix(depth);
  }

  /** @param {number} depth @returns {any} */
  function parsePostfix(depth) {
    let node = parsePrimary(depth);
    while (true) {
      if (match("punc", ".")) {
        const prop = next();
        if (prop.type !== "id" && prop.type !== "num") throw new Error(`Expected property name after "." in: ${key}`);
        node = { kind: "member", obj: node, prop: String(prop.value) };
      } else if (match("punc", "[")) {
        const index = parseTernary(depth + 1);
        expect("punc", "]");
        node = { kind: "index", obj: node, index };
      } else if (node.kind === "id" && match("punc", "(")) {
        const args = [];
        if (!match("punc", ")")) {
          do {
            args.push(parseTernary(depth + 1));
          } while (match("punc", ","));
          expect("punc", ")");
        }
        node = { kind: "call", name: node.name, args };
      } else {
        break;
      }
    }
    return node;
  }

  /** @param {number} depth @returns {any} */
  function parsePrimary(depth) {
    const t = peek();
    if (t.type === "num" || t.type === "str" || t.type === "bool" || t.type === "null") {
      next();
      return { kind: "lit", value: t.value };
    }
    if (t.type === "id") {
      next();
      return { kind: "id", name: t.value };
    }
    if (match("punc", "(")) {
      const inner = parseTernary(depth + 1);
      expect("punc", ")");
      return inner;
    }
    throw new Error(`Unexpected token "${t.value ?? t.type}" in expression: ${key}`);
  }

  const ast = parseTernary(0);
  if (peek().type !== "eof") throw new Error(`Unexpected trailing token "${peek().value}" in expression: ${key}`);
  if (astCache.size >= CACHE_LIMIT) astCache.clear();
  astCache.set(key, ast);
  return ast;
}

// --- Built-in pure functions ---------------------------------------------------------------------------------------------

/** @param {unknown} col @returns {[string, any][]} */
function entriesOf(col) {
  if (Array.isArray(col)) return col.map((row, idx) => [String(idx), row]);
  if (col && typeof col === "object") return Object.entries(col).filter(([, row]) => row && typeof row === "object");
  return [];
}

/** @param {any} row @param {string} key @param {any} ctx */
function rowScope(row, key, ctx) {
  const base = row && typeof row === "object" ? row : { value: row };
  return { ...ctx, ...base, row: base, key };
}

/** @param {string} name @param {any[]} args @param {any} ctx @param {number} [depth] @returns {any} */
function callFn(name, args, ctx, depth = 0) {
  const a0 = args[0];
  const a1 = args[1];
  const a2 = args[2];
  switch (name) {
    case "floor": return Math.floor(toNum(a0));
    case "ceil": return Math.ceil(toNum(a0));
    case "round": return Math.round(toNum(a0));
    case "abs": return Math.abs(toNum(a0));
    case "int": return Math.trunc(toNum(a0));
    case "num": return toNum(a0, toNum(a1, 0));
    case "min": return args.length ? Math.min(...args.map((v) => toNum(v))) : 0;
    case "max": return args.length ? Math.max(...args.map((v) => toNum(v))) : 0;
    case "clamp": return Math.min(toNum(a2, Infinity), Math.max(toNum(a1, -Infinity), toNum(a0)));
    case "signed": {
      const n = Math.round(toNum(a0));
      return n >= 0 ? `+${n}` : `${n}`;
    }
    case "hex": {
      // Standard Traveller / Cepheus UPP pseudo-hex (0-9, A-H, J-N, P-Z or standard 0-9A-Z).
      const digits = "0123456789ABCDEFGHJKLMNPQRSTUVWXYZ";
      const n = Math.max(0, Math.min(digits.length - 1, Math.round(toNum(a0))));
      return digits[n];
    }
    case "str": return a0 === null || a0 === undefined ? "" : String(a0);
    case "upper": return String(a0 ?? "").toUpperCase();
    case "lower": return String(a0 ?? "").toLowerCase();
    case "trim": return String(a0 ?? "").trim();
    case "concat": return args.map((v) => (v === null || v === undefined ? "" : String(v))).join("");
    case "join": return Array.isArray(a0) ? a0.filter((v) => v !== null && v !== undefined && v !== "").join(String(a1 ?? ", ")) : String(a0 ?? "");
    case "if": return toBool(a0) ? a1 : a2;
    case "coalesce": {
      for (const v of args) if (v !== null && v !== undefined && v !== "") return v;
      return "";
    }
    case "has": return toBool(a0);
    case "len": {
      if (Array.isArray(a0) || typeof a0 === "string") return a0.length;
      if (a0 && typeof a0 === "object") return Object.keys(a0).length;
      return 0;
    }
    case "includes": {
      if (Array.isArray(a0)) return a0.includes(a1);
      return String(a0 ?? "").toLowerCase().includes(String(a1 ?? "").toLowerCase());
    }
    case "match": {
      const pat = String(a1 ?? "");
      if (!pat || pat.length > 120) return false;
      try {
        return new RegExp(pat, "i").test(String(a0 ?? ""));
      } catch {
        return false;
      }
    }
    case "range": {
      // range(value, tableName, fallback?)
      const val = toNum(a0);
      const table = ctx?.$tables?.[String(a1 ?? "")];
      if (!Array.isArray(table) || !table.length) return a2 ?? 0;
      const rows = table
        .map((r) => (Array.isArray(r) ? { from: toNum(r[0]), to: toNum(r[1]), value: r[2] } : { from: toNum(r?.from ?? r?.min), to: toNum(r?.to ?? r?.max, toNum(r?.from ?? r?.min)), value: r?.value ?? r?.mod ?? r?.result }))
        .sort((x, y) => x.from - y.from);
      for (const row of rows) if (val >= row.from && val <= row.to) return row.value;
      if (a2 !== undefined) return a2;
      return val < rows[0].from ? rows[0].value : rows[rows.length - 1].value;
    }
    case "lookup": {
      // lookup(mapName, key, fallback?)
      const map = ctx?.$tables?.[String(a0 ?? "")];
      const wanted = String(a1 ?? "").trim().toLowerCase();
      if (!map || typeof map !== "object" || Array.isArray(map)) return a2 ?? "";
      for (const [k, v] of Object.entries(map)) if (k.toLowerCase() === wanted) return v;
      return a2 ?? "";
    }
    case "sum": {
      // sum(collection, valueExpr, condExpr?)
      const list = entriesOf(a0);
      const valExpr = String(a1 ?? "value");
      const condExpr = a2 ? String(a2) : "";
      let total = 0;
      for (const [k, row] of list) {
        const scope = rowScope(row, k, ctx);
        if (condExpr && !toBool(evalExprDepth(condExpr, scope, depth + 1))) continue;
        total += toNum(evalExprDepth(valExpr, scope, depth + 1));
      }
      return total;
    }
    case "count": {
      // count(collection, condExpr?)
      const list = entriesOf(a0);
      const condExpr = a1 ? String(a1) : "";
      if (!condExpr) return list.length;
      let total = 0;
      for (const [k, row] of list) if (toBool(evalExprDepth(condExpr, rowScope(row, k, ctx), depth + 1))) total += 1;
      return total;
    }
    case "maxOf": {
      const list = entriesOf(a0);
      const valExpr = String(a1 ?? "value");
      const condExpr = a2 ? String(a2) : "";
      let best = null;
      for (const [k, row] of list) {
        const scope = rowScope(row, k, ctx);
        if (condExpr && !toBool(evalExprDepth(condExpr, scope, depth + 1))) continue;
        const v = toNum(evalExprDepth(valExpr, scope, depth + 1));
        if (best === null || v > best) best = v;
      }
      return best ?? 0;
    }
    case "minOf": {
      const list = entriesOf(a0);
      const valExpr = String(a1 ?? "value");
      const condExpr = a2 ? String(a2) : "";
      let best = null;
      for (const [k, row] of list) {
        const scope = rowScope(row, k, ctx);
        if (condExpr && !toBool(evalExprDepth(condExpr, scope, depth + 1))) continue;
        const v = toNum(evalExprDepth(valExpr, scope, depth + 1));
        if (best === null || v < best) best = v;
      }
      return best ?? 0;
    }
    case "firstOf": {
      const list = entriesOf(a0);
      const valExpr = String(a1 ?? "name");
      const condExpr = a2 ? String(a2) : "";
      for (const [k, row] of list) {
        const scope = rowScope(row, k, ctx);
        if (condExpr && !toBool(evalExprDepth(condExpr, scope, depth + 1))) continue;
        return evalExprDepth(valExpr, scope, depth + 1);
      }
      return "";
    }
    case "option": {
      const key = String(args[0] ?? "").trim();
      const val = ctx?.$options && Object.hasOwn(ctx.$options, key) ? ctx.$options[key] : undefined;
      return val !== undefined ? val : args[1];
    }
    default:
      throw new Error(`Unknown formula function "${name}".`);
  }
}

// --- Evaluator -----------------------------------------------------------------------------------------------------------

/** @param {any} node @param {any} ctx @param {number} [depth] @returns {any} */
function runAst(node, ctx, depth = 0) {
  if (depth > MAX_DEPTH) throw new Error("Expression evaluation too deep.");
  switch (node.kind) {
    case "lit":
      return node.value;
    case "id":
      if (BLOCKED_KEYS.has(node.name)) return undefined;
      return ctx && typeof ctx === "object" ? ctx[node.name] : undefined;
    case "member": {
      const obj = runAst(node.obj, ctx, depth + 1);
      if (obj === null || obj === undefined || typeof obj !== "object") return undefined;
      if (BLOCKED_KEYS.has(node.prop)) return undefined;
      return obj[node.prop];
    }
    case "index": {
      const obj = runAst(node.obj, ctx, depth + 1);
      if (obj === null || obj === undefined || typeof obj !== "object") return undefined;
      const idx = String(runAst(node.index, ctx, depth + 1) ?? "");
      if (BLOCKED_KEYS.has(idx)) return undefined;
      return obj[idx];
    }
    case "unary": {
      const val = runAst(node.arg, ctx, depth + 1);
      if (node.op === "-") return -toNum(val);
      if (node.op === "+") return toNum(val);
      return !toBool(val);
    }
    case "cond":
      return toBool(runAst(node.test, ctx, depth + 1)) ? runAst(node.thenExpr, ctx, depth + 1) : runAst(node.elseExpr, ctx, depth + 1);
    case "bin": {
      if (node.op === "&&") {
        const l = runAst(node.left, ctx, depth + 1);
        return toBool(l) ? runAst(node.right, ctx, depth + 1) : l;
      }
      if (node.op === "||") {
        const l = runAst(node.left, ctx, depth + 1);
        return toBool(l) ? l : runAst(node.right, ctx, depth + 1);
      }
      const l = runAst(node.left, ctx, depth + 1);
      const r = runAst(node.right, ctx, depth + 1);
      switch (node.op) {
        case "+":
          if (typeof l === "string" || typeof r === "string") return `${l ?? ""}${r ?? ""}`;
          return toNum(l) + toNum(r);
        case "-": return toNum(l) - toNum(r);
        case "*": return toNum(l) * toNum(r);
        case "/": {
          const d = toNum(r);
          return d === 0 ? 0 : toNum(l) / d;
        }
        case "%": {
          const d = toNum(r);
          return d === 0 ? 0 : toNum(l) % d;
        }
        case "==": return typeof l === "string" && typeof r === "string" ? l.toLowerCase() === r.toLowerCase() : l == r;
        case "!=": return typeof l === "string" && typeof r === "string" ? l.toLowerCase() !== r.toLowerCase() : l != r;
        case "<": return toNum(l) < toNum(r);
        case "<=": return toNum(l) <= toNum(r);
        case ">": return toNum(l) > toNum(r);
        case ">=": return toNum(l) >= toNum(r);
        default: return 0;
      }
    }
    case "call": {
      const vals = node.args.map((/** @type {any} */ arg) => runAst(arg, ctx, depth + 1));
      return callFn(node.name, vals, ctx, depth + 1);
    }
    default:
      return undefined;
  }
}

/**
 * @param {unknown} expr
 * @param {Record<string, any>} ctx
 * @param {number} depth
 * @returns {any}
 */
function evalExprDepth(expr, ctx, depth) {
  if (typeof expr === "number" || typeof expr === "boolean" || expr === null || expr === undefined) return expr;
  const text = String(expr).trim();
  if (!text) return "";
  return runAst(parseExpr(text), ctx, depth);
}

/**
 * Evaluate a declarative expression (or return literal numbers/booleans untouched).
 * @param {unknown} expr
 * @param {Record<string, any>} ctx
 * @returns {any}
 */
export function evalExpr(expr, ctx) {
  return evalExprDepth(expr, ctx, 0);
}

/**
 * Interpolate `{expr}` placeholders inside a template string (e.g. `"{pool}d6"` or `"{row.name} check"`).
 * Supports `{path|signed}` and `{path|default}` shorthands as well as arbitrary expressions (preserving `||`).
 * @param {string} template
 * @param {Record<string, any>} ctx
 */
export function interpolate(template, ctx) {
  return String(template ?? "").replace(/\{([^{}]+)\}/g, (_, body) => {
    const m = /^(.*)(?<!\|)\|(?!\|)([^|]*)$/.exec(String(body));
    const exprPart = m ? m[1] : String(body);
    const fmt = m ? m[2] : undefined;
    let value;
    try {
      value = evalExpr(exprPart, ctx);
    } catch {
      value = undefined;
    }
    if (fmt === "signed") {
      const n = Math.round(toNum(value));
      return n >= 0 ? `+${n}` : `${n}`;
    }
    if (value === undefined || value === null || value === "") return fmt ?? "";
    return String(value);
  });
}
