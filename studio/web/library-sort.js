/* Sorting the art library: where each picture comes from (its source) and what kind of art it
 * is, the same kinds for every source, so "Walls" finds walls in the starter kit, in Battle Map
 * Forge and in every Dungeondraft pack, and a pack picked as the source narrows any kind. */
(function (root) {
  'use strict';
  const KINDS = ['Walls', 'Doors & windows', 'Floors', 'Ground & water', 'Dungeon tiles', 'Roofs', 'Paths', 'Furniture', 'Objects', 'Items',
    'Plants & trees', 'Terrain & scatter', 'Shore & sea', 'Effects & lights', 'Markers', 'Imported', 'FG map art', 'Other'];
  const OWN_PACK = 'Kraken Map Art';  // our own art: its folders are already named after the kinds
  const OWN_PACKS = new Set(['Kraken Map Art', 'Maelstrom Assets']);
  // Things hung on a wall are not walls.
  const DECOR = /(torch|shield|sconce|banner|candle|lamp|lantern|painting|tapestry|mirror|clock|hook|trophy|plaque|shrine|relief)/i;
  const DD_KINDS = {walls: 'Walls', caves: 'Walls', portals: 'Doors & windows', roofs: 'Roofs', paths: 'Paths', lights: 'Effects & lights',
    tilesets: 'Floors', terrain: 'Floors', materials: 'Floors', patterns: 'Floors'};

  const isDD = a => a.sourcePack === 'Dungeondraft';
  const ddPack = a => String((a.tags || [])[1] || 'Dungeondraft');
  const ddKind = a => String((a.tags || [])[2] || '').toLowerCase();
  // Art from a pack (.mod, or an art pack's map art): not Dungeondraft's, FG's maps' or the GM's own pictures.
  const isPackArt = a => !!a && !isDD(a) && a.sourcePack !== 'Fantasy Grounds' && a.sourcePack !== 'Imported artwork';
  // A pack folder named after a kind (any case: images/Furniture, images/Effects & lights/Braziers), in every pack.
  const FOLDER_KINDS = KINDS.filter(k => !['Imported', 'FG map art', 'Other'].includes(k));
  function folderKind(a) {
    const cat = String(a?.category || '').replace(/^images\//i, '').toLowerCase();
    return FOLDER_KINDS.find(k => k.toLowerCase() === cat) || FOLDER_KINDS.find(k => k.toLowerCase() === cat.split('/')[0]) || '';
  }

  function kindOf(a) {
    const name = String(a.name || ''), cat = String(a.category || '').replace(/^images\//, '');
    if (a.sourcePack === 'Fantasy Grounds') return 'FG map art';
    if (a.sourcePack === 'Imported artwork') return /^Wall - /.test(name) ? 'Walls' : /^Path - /.test(name) ? 'Paths' : 'Imported';  // drawn with the Wall tool
    if (isPackArt(a) && folderKind(a)) return folderKind(a);
    const dd = isDD(a) ? ddKind(a) : '';
    if (DD_KINDS[dd]) return DD_KINDS[dd];
    if (cat === 'Markers') return 'Markers';
    if (cat === 'Effects') return 'Effects & lights';
    if (cat === 'Items') return 'Items';
    if (cat === 'Walls' || cat === 'Tiles/Cave' || (/wall/i.test(name) && !DECOR.test(name))) return 'Walls';
    if (/door|window|gate|portcullis|bars|hatch|threshold/i.test(name)) return 'Doors & windows';
    if (dd) return 'Objects';
    if (cat === 'Tiles/Roofs') return 'Roofs';
    if (cat === 'Floors' || cat === 'Forge Floors' || cat === 'Backgrounds') return 'Floors';
    if (cat.startsWith('Tiles/')) return 'Dungeon tiles';
    if (cat === 'Terrain Objects') return 'Terrain & scatter';
    if (cat.startsWith('Forge ')) return 'Objects';
    return 'Other';
  }
  // Wall art and paths (the Wall tool repeats a strip along a line), the same in every pack: a pack's Walls
  // folder (its _end pictures are end caps, not walls) and Paths folder, Dungeondraft's walls and paths, and
  // elsewhere a picture whose name has both "wall" and "brush".
  function isPath(a) {
    if (!a) return false;
    if (isDD(a)) return (a.tags || []).some(t => String(t).toLowerCase() === 'paths');
    return isPackArt(a) && folderKind(a) === 'Paths';
  }
  function isWallArt(a) {
    if (!a) return false;
    const tags = (a.tags || []).map(t => String(t).toLowerCase());
    if (isDD(a)) return (tags.includes('walls') && !/_end$/i.test(a.name)) || tags.includes('paths');
    if (isPackArt(a) && folderKind(a) === 'Walls') return !/_end$/i.test(a.name);
    if (isPath(a)) return true;
    return /wall/i.test(a.name) && /brush/i.test(a.name);
  }
  // A wall strip's end cap: the picture of the same name with _end, beside it in its pack.
  const capOf = (a, assets) => (a && (isDD(a) || isPackArt(a)) ? assets.find(v => v.sourcePack === a.sourcePack && v.category === a.category && v.name === a.name + '_end') || null : null);

  // A key for the source, and the name shown for it.
  const sourceOf = a => isDD(a) ? 'dd:' + ddPack(a) : String(a.sourcePack || 'Other');
  function sourceLabel(key) {
    if (key.startsWith('dd:')) return key.slice(3) + ' (Dungeondraft)';
    return key === 'Fantasy Grounds' ? 'Fantasy Grounds map art' : key;
  }
  const isMarkerTile = a => kindOf(a) === 'Markers' || /^\d+$/.test(String(a.name || '').trim());
  const byName = (a, b) => {
    const am = isMarkerTile(a) ? 1 : 0;
    const bm = isMarkerTile(b) ? 1 : 0;
    if (am !== bm) return am - bm;
    return String(a.name || '').localeCompare(String(b.name || ''), undefined, {numeric: true, sensitivity: 'base'});
  };

  const api = {KINDS, OWN_PACK, OWN_PACKS, kindOf, sourceOf, sourceLabel, byName, isPath, isWallArt, capOf};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.KrakenLibrarySort = api;
})(this);
