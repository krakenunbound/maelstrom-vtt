/* Squares for the agent (kraken_map_studio): counted along the map's own grid, as the editor draws it.
 * [x, y] in squares is x cell widths right and y cell heights down from where the grid's lines start
 * (its offset), so whole numbers are grid corners and [3.5, 4.5] the centre of the square in column 3,
 * row 4, on any grid: offset, or with cells not square (gridY, the Grid & map size's height). */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.KrakenAgentGrid = api;
})(globalThis, () => {
  'use strict';
  // A cell's width (w) and height (h) in pixels, and where the grid's lines start (x, y).
  function cell(p) {
    const w = Number(p?.grid) > 0 ? Number(p.grid) : 100, h = Number(p?.gridY) > 0 ? Number(p.gridY) : w;
    const o = p?.gridOffset && typeof p.gridOffset === 'object' ? p.gridOffset : {};
    return {w, h, x: Number(o.x) || 0, y: Number(o.y) || 0};
  }
  // A point in squares as map pixels, and back.
  const toPx = (p, x, y) => { const c = cell(p); return {x: c.x + x * c.w, y: c.y + y * c.h}; };
  const toSquares = (p, x, y) => { const c = cell(p); return [(x - c.x) / c.w, (y - c.y) / c.h]; };
  // A box in squares ({x, y, width, height}, x, y its top-left corner) as map pixels.
  function box(p, r) {
    const c = cell(p), at = toPx(p, Number(r.x), Number(r.y));
    return {x: at.x, y: at.y, width: Number(r.width) * c.w, height: Number(r.height) * c.h};
  }
  return {cell, toPx, toSquares, box};
});
