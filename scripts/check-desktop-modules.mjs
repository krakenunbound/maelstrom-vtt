// A leaf such as the chat voice store must be usable without eagerly evaluating
// the entire dock through a chain of imports. Check static renderer imports and
// re-exports, including paths that run through older screens outside these folders.
import { readFileSync, readdirSync } from "node:fs";
import { posix } from "node:path";
import ts from "typescript";

const files = new Set(readdirSync("src", { recursive: true })
  .filter(file => /\.tsx?$/.test(file) && !file.endsWith(".d.ts"))
  .map(file => "src/" + file.replaceAll("\\", "/")));
const screens = [
  "books/Books", "books/Records", "books/RecordEditor",
  "characters/Wizard", "characters/Wizard2e", "characters/Wizard5e",
  "table/MapView", "table/MapEditor", "table/CombatVfxLayer",
  "ui/Desktop", "ui/Settings", "ui/ChatDock", "ui/PlayersWindow",
  "ui/CombatList", "ui/TableNotifications", "ui/useReopenWindows", "ui/useWallpaperStyle",
];
const features = [...files].filter(file =>
  /^src\/(session|books\/(reader|editor|records)|characters\/(siegeWizard|wizard5e|wizard2e)|table\/(map|editor|vfx)|ui\/(chat|settings))\//.test(file) ||
  screens.includes(file.slice(4).replace(/\.tsx?$/, "")));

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
checkDeferred("src/main.tsx", /\/(Desktop|MapView|DiceLayer|tabletop)\.tsx?$/);
checkDeferred("src/ui/tabletop.ts", /\/(MapEditor|PartySheet|ShipsWindow|CombatTracker|SoundWindow|TheaterWindow|AssetsWindow|characters\/Wizard\w*)\.tsx$/);

for (const start of features) {
  const seen = new Set();
  const path = [];
  function visit(file) {
    if (seen.has(file)) return;
    seen.add(file);
    path.push(file);
    for (const next of dependencies(file)) {
      if (next === start) throw new Error("Circular renderer import " + [...path, start].join(" -> "));
      visit(next);
    }
    path.pop();
  }
  visit(start);
}
console.log("ok desktop modules, checked", features.length, "modules for circular imports");
