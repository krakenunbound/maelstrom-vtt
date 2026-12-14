// Automated host & shared architecture gate (Priority 1).
// Enforces directional module boundaries, zero top-level circular dependencies,
// a strictly shrinking cap on legacy lazy CJS cycles, zero unused exports in
// modularized host layers, and check-coverage.mjs kebab-case switch safety.
import { readFileSync, readdirSync } from "node:fs";
import { posix } from "node:path";
import ts from "typescript";

function collect(dir, pattern) {
  return readdirSync(dir, { recursive: true })
    .map((f) => dir + "/" + String(f).replaceAll("\\", "/"))
    .filter((f) => pattern.test(f));
}

const hostFiles = new Set([
  ...collect("electron", /\.(?:cjs|mjs|js)$/),
  ...collect("shared", /\.(?:cjs|mjs|js)$/),
]);
const allSearchFiles = [
  ...hostFiles,
  ...collect("src", /\.(?:ts|tsx|js|jsx)$/),
  ...collect("scripts", /\.(?:cjs|mjs|js|ts)$/),
];

const sourceCache = new Map();
function readText(file) {
  if (!sourceCache.has(file)) sourceCache.set(file, readFileSync(file, "utf8"));
  return sourceCache.get(file);
}

function resolveLocal(fromFile, specifier) {
  if (!specifier || !specifier.startsWith(".")) return null;
  const stem = posix.join(posix.dirname(fromFile), specifier);
  const candidates = [
    stem,
    stem + ".cjs",
    stem + ".mjs",
    stem + ".js",
    stem + "/index.cjs",
    stem + "/index.mjs",
    stem + "/index.js",
  ];
  return candidates.find((c) => hostFiles.has(c)) ?? null;
}

const topGraph = new Map();
const fullGraph = new Map();
const rawImports = new Map();

function analyzeFile(file) {
  const code = readText(file);
  const sf = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const topDeps = new Set();
  const allDeps = new Set();
  const raw = [];

  function record(specifier, inFunction) {
    raw.push({ specifier, inFunction });
    const target = resolveLocal(file, specifier);
    if (!target) return;
    allDeps.add(target);
    if (!inFunction) topDeps.add(target);
  }

  function walk(node, inFunction) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const spec = node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier) ? node.moduleSpecifier.text : null;
      if (spec) record(spec, inFunction);
    } else if (ts.isCallExpression(node)) {
      const expr = node.expression;
      const arg0 = node.arguments[0];
      if (ts.isIdentifier(expr) && expr.text === "require" && arg0 && ts.isStringLiteral(arg0)) {
        record(arg0.text, inFunction);
      } else if (expr.kind === ts.SyntaxKind.ImportKeyword && arg0 && ts.isStringLiteral(arg0)) {
        record(arg0.text, true);
      }
    }
    const nextInFn =
      inFunction ||
      ts.isFunctionDeclaration(node) ||
      ts.isFunctionExpression(node) ||
      ts.isArrowFunction(node) ||
      ts.isMethodDeclaration(node);
    ts.forEachChild(node, (child) => walk(child, nextInFn));
  }

  walk(sf, false);
  topGraph.set(file, [...topDeps]);
  fullGraph.set(file, [...allDeps]);
  rawImports.set(file, raw);
}

for (const file of hostFiles) analyzeFile(file);

const errors = [];

// 1. Directional layer boundary rules.
const FORBIDDEN_TARGETS = [
  {
    name: "shared/ must not depend on electron/ or src/",
    from: /^shared\//,
    checkRaw: (spec) => /(?:^|\/)(?:electron|src)(?:\/|$)/.test(spec),
    to: /^electron\//,
  },
  {
    name: "electron/table/* must not depend on tableServer.cjs, backend.cjs, or main.cjs",
    from: /^electron\/table\//,
    to: /^electron\/(?:tableServer|backend|main)\.cjs$/,
  },
  {
    name: "electron/map/* must not depend on mapState.cjs, tableServer.cjs, backend.cjs, or main.cjs",
    from: /^electron\/map\//,
    to: /^electron\/(?:mapState|tableServer|backend|main)\.cjs$/,
  },
  {
    name: "electron/saving/* must not depend on tableServer.cjs, backend.cjs, or main.cjs",
    from: /^electron\/saving\//,
    to: /^electron\/(?:tableServer|backend|main)\.cjs$/,
  },
  {
    name: "electron/agent/* must not depend on tableServer.cjs or main.cjs",
    from: /^electron\/agent\//,
    to: /^electron\/(?:tableServer|main)\.cjs$/,
  },
];

for (const file of hostFiles) {
  for (const rule of FORBIDDEN_TARGETS) {
    if (!rule.from.test(file)) continue;
    for (const target of fullGraph.get(file) ?? []) {
      if (rule.to.test(target)) {
        errors.push(`Boundary violation (${rule.name}): ${file} -> ${target}`);
      }
    }
    if (rule.checkRaw) {
      for (const { specifier } of rawImports.get(file) ?? []) {
        if (rule.checkRaw(specifier)) {
          errors.push(`Boundary violation (${rule.name}): ${file} -> ${specifier}`);
        }
      }
    }
  }
}

// 2. Cycle detection (Tarjan strongly connected components / elementary cycles).
function findCycleKeys(graph) {
  const keys = new Set();
  const nodes = [...graph.keys()].sort();
  const state = new Map();
  const stack = [];
  function dfs(u) {
    state.set(u, 1);
    stack.push(u);
    for (const v of graph.get(u) ?? []) {
      const s = state.get(v) ?? 0;
      if (s === 1) {
        const loop = stack.slice(stack.indexOf(v));
        const minIdx = loop.reduce((best, cur, i) => (cur < loop[best] ? i : best), 0);
        const normalized = [...loop.slice(minIdx), ...loop.slice(0, minIdx)];
        keys.add(normalized.join(" -> "));
      } else if (s === 0) {
        dfs(v);
      }
    }
    stack.pop();
    state.set(u, 2);
  }
  for (const n of nodes) if ((state.get(n) ?? 0) === 0) dfs(n);
  return [...keys].sort();
}

const topCycles = findCycleKeys(topGraph);
for (const cycle of topCycles) {
  errors.push(`Top-level circular dependency: ${cycle}`);
}

// Zero circular dependencies permitted (both top-level and lazy require/import).
const KNOWN_LAZY_CYCLES = new Set();

const allCycles = findCycleKeys(fullGraph);
for (const cycle of allCycles) {
  if (!KNOWN_LAZY_CYCLES.has(cycle)) {
    errors.push(`New circular dependency (not in legacy allowlist): ${cycle}`);
  }
}
for (const allowed of KNOWN_LAZY_CYCLES) {
  if (!allCycles.includes(allowed)) {
    errors.push(`Stale cycle allowlist entry (already fixed — remove from KNOWN_LAZY_CYCLES): ${allowed}`);
  }
}

// 3. Protect check-coverage.mjs invariant:
// check-coverage.mjs scans electron/tableServer.cjs + electron/table/*.cjs for `case "<kebab>":`
// and verifies every kebab-case case label against kraken_combat's action enum.
const COMBAT_SWITCH_ALLOWED = new Set(["electron/table/combatHandlers.cjs"]);
for (const file of hostFiles) {
  if (!file.startsWith("electron/table/") || COMBAT_SWITCH_ALLOWED.has(file)) continue;
  const code = readText(file);
  const bad = [...code.matchAll(/\bcase\s+"([a-z]+-[a-z-]+)"\s*:/g)].map((m) => m[1]);
  if (bad.length) {
    errors.push(`Kebab-case switch label in ${file} (${bad.join(", ")}) conflicts with check-coverage.mjs combat scan; use if/else or object map.`);
  }
}

// 4. Unused exports check for modularized host layers (table/, map/, saving/, agent/).
const MODULAR_LAYER = /^electron\/(?:table|map|saving|agent)\/.+\.cjs$/;
const ENTRYPOINTS = new Set(["electron/agent/mcp-stdio.cjs"]);

function exportedSymbols(file) {
  const code = readText(file);
  const sf = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const names = new Set();
  function walk(node) {
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isPropertyAccessExpression(node.left) &&
      ts.isIdentifier(node.left.expression) &&
      node.left.expression.text === "module" &&
      node.left.name.text === "exports" &&
      ts.isObjectLiteralExpression(node.right)
    ) {
      for (const prop of node.right.properties) {
        if (ts.isShorthandPropertyAssignment(prop)) names.add(prop.name.text);
        else if (ts.isPropertyAssignment(prop) && (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name))) {
          names.add(prop.name.text);
        }
      }
    }
    ts.forEachChild(node, walk);
  }
  walk(sf);
  return [...names];
}

const corpus = new Map();
for (const f of allSearchFiles) corpus.set(f, readText(f));

let checkedExports = 0;
for (const file of hostFiles) {
  if (!MODULAR_LAYER.test(file) || ENTRYPOINTS.has(file)) continue;
  for (const sym of exportedSymbols(file)) {
    checkedExports++;
    const re = new RegExp(`\\b${sym}\\b`);
    let used = false;
    for (const [other, text] of corpus) {
      if (other === file) continue;
      if (re.test(text)) {
        used = true;
        break;
      }
    }
    if (!used) errors.push(`Unused export in modular host layer: ${file}#${sym}`);
  }
}

// 5. Undefined-identifier safety scan (catches missing imports/destructurings during refactors).
const SCOPE_CHECK_ROOTS = new Set([
  "electron/mapState.cjs",
  "electron/tableServer.cjs",
  "electron/siege.cjs",
  "electron/siegeCore.cjs",
  "electron/sheetEdit.cjs",
  "electron/starships.cjs",
  "electron/fate.cjs",
  "electron/fateCombat.cjs",
  "electron/cairn.cjs",
  "electron/packGame.cjs",
  "electron/library.cjs",
]);
const scopeFiles = [...hostFiles].filter(
  (f) => SCOPE_CHECK_ROOTS.has(f) || /^electron\/(?:table|map|combat|saving|agent)\/.+\.cjs$/.test(f),
);
const scopeProgram = ts.createProgram(scopeFiles, {
  allowJs: true,
  checkJs: true,
  noEmit: true,
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.CommonJS,
  moduleResolution: ts.ModuleResolutionKind.Node10,
});
const scopeSet = new Set(scopeFiles);
for (const sf of scopeProgram.getSourceFiles()) {
  const norm = sf.fileName.replaceAll("\\", "/");
  const matched = scopeFiles.find((f) => norm.endsWith("/" + f) || norm === f);
  if (!matched || !scopeSet.has(matched)) continue;
  for (const diag of scopeProgram.getSemanticDiagnostics(sf)) {
    if (diag.code === 2304 || diag.code === 2552) {
      const { line } = sf.getLineAndCharacterOfPosition(diag.start);
      errors.push(`Undefined identifier in ${matched}:${line + 1}: ${ts.flattenDiagnosticMessageText(diag.messageText, " ")}`);
    }
  }
}

if (errors.length) {
  console.error("HOST ARCHITECTURE CHECK FAILED:");
  for (const err of errors) console.error("  -", err);
  process.exit(1);
}

console.log(
  `ok host architecture, checked ${hostFiles.size} host/shared modules (0 top-level cycles, ${allCycles.length} lazy cycles, ${checkedExports} modular exports, ${scopeFiles.length} scope-checked)`
);
