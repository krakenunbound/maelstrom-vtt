// One encoder per joined socket. Its only input is an already filtered seat
// view. Compare wire values: a map edit can mutate a nested object in place.
// No baseline (including a GM's) is ever reused for another viewer.
const LIMIT = 2 * 1024 * 1024;
const CONTEXT = ["sceneId", "testing", "previewing", "previewAs", "previewTokenId", "sceneHidden", "prep"];

function createMapStream() {
  let last = null;
  let serial = 0;
  function encode(view) {
    const { tokens, ...rest } = view;
    if (!view.sceneId || !Array.isArray(tokens)) {
      last = null;
      return { type: "map", ...view };
    }
    const fields = Object.create(null);
    let size = 0;
    for (const key of Object.keys(rest)) {
      const wire = JSON.stringify(rest[key]);
      if (wire === undefined) continue;
      fields[key] = wire;
      size += wire.length;
    }
    if (size > LIMIT) {
      last = null;
      return { type: "map", ...view };
    }
    const rows = tokens.map((token) => {
      const wire = JSON.stringify(token);
      size += wire.length;
      return wire;
    });
    const previous = last;
    const seq = ++serial;
    last = size <= LIMIT ? { seq, fields, rows } : null;
    // Reset on a scene, audience, key-set or token-count change. A changed
    // token replaces its complete row, including any newly redacted fields.
    if (!previous || !last || previous.rows.length !== rows.length ||
        CONTEXT.some((key) => previous.fields[key] !== fields[key]) ||
        Object.keys(previous.fields).some((key) => !(key in fields))) {
      return { type: "map", ...view, mapSerial: seq };
    }
    let cost = 90;
    const changed = Object.create(null);
    for (const key of Object.keys(fields)) {
      if (fields[key] === previous.fields[key]) continue;
      changed[key] = rest[key];
      cost += fields[key].length + key.length + 4;
    }
    const replace = [];
    for (let i = 0; i < rows.length; i++) {
      if (previous.rows[i] === rows[i]) continue;
      replace.push([i, tokens[i]]);
      cost += rows[i].length + 10;
    }
    if (cost >= size) return { type: "map", ...view, mapSerial: seq };
    return { type: "map-change", base: previous.seq, seq, changed, replace };
  }
  return { encode, reset() { last = null; } };
}
module.exports = { createMapStream };
