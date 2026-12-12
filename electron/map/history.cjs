// Undo must survive in-place edits. Compare the actual JSON, including nested
// properties, and keep only changed blocks. Each snapshot stands on its own
// when the oldest entry drops out of a scene's fifty-step history.
const BLOCK = 128;

function snapshot(value, previous) {
  const data = JSON.stringify(value);
  return data === previous ? previous : data;
}

function snapshotRows(rows, previous) {
  const blocks = [];
  for (let i = 0; i < rows.length; i += BLOCK) {
    const part = rows.length <= BLOCK ? rows : rows.slice(i, i + BLOCK);
    blocks.push(snapshot(part, previous?.[blocks.length]));
  }
  return blocks;
}

function restoreRows(blocks, clean) {
  const rows = [];
  for (const block of blocks) {
    for (const row of JSON.parse(block)) {
      const value = clean(row);
      if (value) rows.push(value);
    }
  }
  return rows;
}

module.exports = { snapshot, snapshotRows, restoreRows };
