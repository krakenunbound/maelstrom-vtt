import { readFileSync } from "node:fs";
import ts from "typescript";

function source(file) {
  return ts.createSourceFile(file, readFileSync(new URL("../" + file, import.meta.url), "utf8"), ts.ScriptTarget.Latest);
}

// The ownership guide is the index. Check declarations, so a name in a
// comment, import or interface cannot stand in for an implementation.
function exportsValue(file, name) {
  return source(file).statements.some(statement => {
    if (!statement.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword)) return false;
    if (ts.isFunctionDeclaration(statement)) return statement.name?.text === name && !!statement.body;
    return ts.isVariableStatement(statement) && statement.declarationList.declarations.some(d =>
      ts.isIdentifier(d.name) && d.name.text === name && !!d.initializer);
  });
}

export function checkFeatureOwners(features, declared) {
  const ids = new Set(features);
  if (ids.size !== features.length) throw new Error("Duplicate feature ID in the registry");
  const union = source("shared/rulesets/types.d.ts").statements.find(s => ts.isTypeAliasDeclaration(s) && s.name.text === "FeatureId")?.type;
  if (!union || !ts.isUnionTypeNode(union)) throw new Error("Missing FeatureId union");
  const typed = new Set(union.types.map(node => ts.isLiteralTypeNode(node) && node.literal.text));
  if (typed.size !== ids.size || features.some(id => !typed.has(id))) throw new Error("FeatureId and FEATURES disagree");

  const guide = readFileSync(new URL("../docs/feature-owners.md", import.meta.url), "utf8");
  const owners = new Set();
  for (const line of guide.split(/\r?\n/)) {
    if (!line.startsWith("| `")) continue;
    const row = /^\| `([\w.]+)` \| (Declared|Reserved) \| `((?:src|shared)\/(?:[\w-]+\/)*[\w-]+\.(?:tsx?|mjs))#(\w+)` \| (.+) \|$/.exec(line);
    if (!row) throw new Error("Malformed feature owner row " + line);
    const [, id, status, file, name] = row;
    if (!ids.has(id) || owners.has(id)) throw new Error("Unknown or duplicate feature owner " + id);
    if (declared.has(id) !== (status === "Declared")) throw new Error("Update built-in use for " + id);
    if (!exportsValue(file, name)) throw new Error(id + " has no exported implementation at " + file + "#" + name);
    owners.add(id);
  }
  for (const id of ids) if (!owners.has(id)) throw new Error("Missing feature owner " + id);
  console.log("FEATURE_OWNERS_OK", owners.size, "verified,", declared.size, "declared,", owners.size - declared.size, "reserved");
}
