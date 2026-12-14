// Shared character-sheet path mutation helper used across all host ruleset modules.

function setPath(data, key, value) {
  const keys = String(key).split(".");
  let node = data;
  for (const part of keys.slice(0, -1)) {
    if (part === "__proto__" || part === "constructor" || part === "prototype") return;
    node = node[part] = node[part] && typeof node[part] === "object" ? node[part] : {};
  }
  const last = keys.at(-1);
  if (last === "__proto__" || last === "constructor" || last === "prototype") return;
  node[last] = value;
}

module.exports = { setPath };
