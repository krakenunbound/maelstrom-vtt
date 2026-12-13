// A leaf such as the chat voice store must be usable without eagerly evaluating
// the entire dock through a chain of imports. Check static renderer imports and
// re-exports, including paths that run through older screens outside these folders.
import { readFileSync, readdirSync } from "node:fs";
import { posix } from "node:path";
import ts from "typescript";

const files = new Set(readdirSync("src", { recursive: true })
  .filter(file => /\.tsx?$/.test(file) && !file.endsWith(".d.ts"))
  .map(file => "src/" + file.replaceAll("\\", "/")));
const graph = new Map();
function dependencies(file) {
  if (graph.has(file)) return graph.get(file);
  const edges = [];
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest);
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
    const specifier = statement.moduleSpecifier?.text;
    if (!specifier?.startsWith(".")) continue;
    const clause = statement.importClause;
    const names = clause?.namedBindings ?? statement.exportClause;
    if (clause?.isTypeOnly || statement.isTypeOnly) continue;
    if (!clause?.name && names?.elements?.length && names.elements.every(item => item.isTypeOnly)) continue;
    const stem = posix.join(posix.dirname(file), specifier);
    const target = [stem, stem + ".ts", stem + ".tsx", stem + "/index.ts", stem + "/index.tsx"].find(p => files.has(p));
    if (target) edges.push(target);
  }
  graph.set(file, edges);
  return edges;
}

// A re-export or convenience import can silently merge a whole screen back
// into the launcher. Check actual import paths instead of built file names.
function checkDeferred(entry, deferred) {
  const paths = new Map([[entry, [entry]]]);
  for (const [file, chain] of paths) {
    if (deferred.test(file)) throw new Error("Unexpected startup import " + chain.join(" -> "));
    for (const dep of dependencies(file)) {
      if (!paths.has(dep)) paths.set(dep, [...chain, dep]);
    }
  }
}
const panels = /\/(MapEditor|PartySheet|OrderTab|PartyStash|PartyToken|ShipsWindow|CombatTracker|CombatRow|SoundWindow|TheaterWindow|AssetsWindow|characters\/(Wizard\w*|useAstraLifepath|wizard35\/Choices))\.tsx?$/;
checkDeferred("src/main.tsx", /\/(Desktop|MapView|DiceLayer|tabletop)\.tsx?$/);
for (const entry of ["src/main.tsx", "src/ui/tabletop.ts"]) checkDeferred(entry, panels);

// Shared drag data and link actions must work without mounting a full screen.
for (const entry of ["src/core/parts/inventoryDrag.ts", "src/ui/linkDrag.ts", "src/ui/useOpenLink.ts"]) {
  checkDeferred(entry, /\/(Parts|PartySheet|Books|QuickSlots|Desktop)\.tsx$/);
}

// Walk every component once, including screens opened only by dynamic import.
// A static edge back to an unfinished ancestor is a runtime cycle.
const done = new Set();
const visiting = new Set();
function visit(file) {
  if (done.has(file)) return;
  if (visiting.has(file)) {
    const path = [...visiting];
    throw new Error("Circular renderer import " + [...path.slice(path.indexOf(file)), file].join(" -> "));
  }
  visiting.add(file);
  for (const dependency of dependencies(file)) visit(dependency);
  visiting.delete(file);
  done.add(file);
}
for (const file of files) visit(file);
console.log("ok desktop modules, checked", done.size, "modules for circular imports");
