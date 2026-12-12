function out(value) {
  return { content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }] };
}

function needTable(ctx) {
  const table = ctx.table();
  if (!table) throw new Error("Not hosting. Host a campaign first (kraken_host).");
  return table.agent;
}

// A grid corner in scene pixels (kraken_wall cells, kraken_region rect, kraken_mask cells), on the grid as the
// GM set it; not on a hex grid.
function cornerOf(map, col, row) {
  const corner = map.squareCorner(Number(col), Number(row));
  if (!corner) throw new Error(map.scene?.() ? "This map has a hex grid (no square corners): give points in scene pixels." : "No scene is open.");
  return corner;
}

function summary(record) {
  return { id: record.id, type: record.type, name: record.name, owner: record.owner, visibility: record.visibility, source: record.source };
}

const string = (description) => ({ type: "string", description });
const number = (description) => ({ type: "number", description });
const object = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });

module.exports = { out, needTable, cornerOf, summary, string, number, object };
