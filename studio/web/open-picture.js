/* A picture from this computer as a new map: the editor's Open > Map picture (shell.js) and the
 * agent's open with a picture file (agent.js open_picture) make the same map from it. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.KrakenOpenPicture = api;
})(globalThis, () => {
  'use strict';
  // The grid's square size, from the file's name (70px, 30x20) or a size that divides the picture; 0 when unknown.
  function guessGrid(w, h, name) {
    const px = name.match(/(\d{2,3})\s*(px|ppi|dpi)/i);
    if (px) return Number(px[1]);
    const cells = name.match(/(\d{1,3})\s*[x×]\s*(\d{1,3})/i);
    if (cells) {
      const a = w / Number(cells[1]), b = h / Number(cells[2]);
      if (Math.abs(a - b) < 2) return Math.round(a);
      const c = w / Number(cells[2]), d = h / Number(cells[1]);
      if (Math.abs(c - d) < 2) return Math.round(c);
    }
    for (const g of [70, 100, 140, 50, 200, 256, 128, 64, 72, 96, 150, 120, 90, 80, 75, 60]) {
      if (w % g === 0 && h % g === 0 && w / g >= 8 && w / g <= 150 && h / g >= 6) return g;
    }
    return 0;  // no evidence: the picture's squares are unknown
  }
  // The map's name from the file's.
  const nameOf = file => String(file).replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Map';
  // The map: the picture locked on its own layer, the grid its squares (snapping to it when they were known).
  function pictureProject(blank, {asset, name, grid, snap}) {
    const g = Math.min(1000, Math.max(5, Math.round(Number(grid) || 50)));
    return Object.assign(blank, {name: String(name || '').trim() || 'Map', width: asset.width, height: asset.height, grid: g,
      layers: [{id: 'map', name: 'Map picture', visible: true, locked: true}, {id: 'objects', name: 'Objects', visible: true, locked: false}],
      activeLayer: 'objects', wallGridSnap: !!snap,
      objects: [{id: 'map-picture', assetId: asset.id, name: asset.name || 'Map picture', x: 0, y: 0, width: asset.width, height: asset.height, rotation: 0, visible: true, layer: 'map'}]});
  }
  return {guessGrid, nameOf, pictureProject};
});
