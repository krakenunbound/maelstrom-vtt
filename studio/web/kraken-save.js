/* Save to Maelstrom: one path for the editor's Save to Maelstrom button (kraken.js) and the agent's
 * kraken action (agent.js kraken_save, kraken_map_studio's kraken). A map without floors is one save
 * into the map Maelstrom named by the token: its walls, doors, lights, weather, regions, sounds, grid
 * and time of day, and its painted picture. A map with floors (and encounter states): each one its own
 * map in the campaign, the floor it was opened on saved into the token's map with the whole project
 * (its floors come back with it), the others made the first time from their picture and found by their
 * file after (the project keeps which is which: krakenFloors). A staircase's landing is a teleport to
 * the landing on the other floor's map. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.KrakenSave = api;
})(globalThis, () => {
  'use strict';
  const keyOf = view => `${view.level}/${view.state || ''}`;
  // The floor (and state) the project shows now: 'ground/' for a map with no floors yet.
  function viewKey(p) {
    const atlas = p.atlas;
    return atlas ? keyOf({level: atlas.active, state: atlas.levels.find(l => l.id === atlas.active)?.state}) : 'ground/';
  }
  async function postJson(url, body) {
    const r = await fetch(url, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
    const data = await r.json();
    if (!r.ok) throw Error(data.error || 'Could not save.');
    return data;
  }

  // project: the editor's project (krakenHome and krakenFloors are kept on it); M: KrakenAtlasModel;
  // token: the map in Maelstrom it saves into; homeScene: that map's scene (stairs on other floors lead
  // back to it); homeKey: the floor that map is, the first time; floorTokens: the other floors' tokens
  // known so far (a Map, kept between saves by the button); flat(options): the painted picture
  // (options.project: another floor's); forExport: hidden layers left out.
  async function save({project: p, M, token, homeScene = null, homeKey = 'ground/', floorTokens = new Map(), post = postJson, flat, forExport = q => q}) {
    if (M && p.atlas && M.exportScenes(p).length > 1) return {floors: await saveFloors({p, M, token, homeScene, homeKey, floorTokens, post, flat, forExport})};
    const data = await post('/api/kraken/save', {token, project: forExport(p) || p, image: await flat()});
    return {floors: 1, ...data};
  }

  async function saveFloors({p, M, token, homeScene, homeKey, floorTokens, post, flat, forExport}) {
    p.krakenHome ??= homeKey;
    p.krakenFloors ??= {};
    const scenes = M.exportScenes(p);
    // Every floor's map first, so a staircase knows where it leads.
    for (const scene of scenes) {
      const key = keyOf(scene.atlasView);
      if (key === p.krakenHome) continue;
      if (!floorTokens.has(key)) {
        const known = p.krakenFloors[key];
        const made = await post('/api/kraken/floor', {token, file: known?.file || '', name: scene.name, image: known?.file ? '' : await flat({project: scene})});
        p.krakenFloors[key] = {file: made.file, sceneId: made.sceneId};
        floorTokens.set(key, made.token);
      }
    }
    const grid = Number(p.grid) || 50, gridY = Number(p.gridY) > 0 ? Number(p.gridY) : grid;
    for (const scene of scenes) {
      const view = scene.atlasView, key = keyOf(view);
      // Its stairs: a square on each landing on this floor, leading to the landing on the other floor's own map.
      const stairs = (view.stairs || []).flatMap((stair) => {
        const [mine, other] = stair.a.level === view.level ? [stair.a, stair.b] : stair.b.level === view.level ? [stair.b, stair.a] : [null, null];
        const to = mine && (keyOf({level: other.level}) === p.krakenHome ? {home: true} : p.krakenFloors[keyOf({level: other.level})]);
        if (!mine || !to) return [];
        const h = grid / 2, v = gridY / 2;
        return [{id: `stairs-${stair.id}-${view.level}`, kind: 'teleport', name: 'Stairs', points: [mine.x - h, mine.y - v, mine.x + h, mine.y - v, mine.x + h, mine.y + v, mine.x - h, mine.y + v],
          to: {x: other.x, y: other.y, ...(to.home ? {sceneId: homeScene} : {sceneId: to.sceneId})}}];
      });
      let project;
      if (key === p.krakenHome) {
        // This map keeps the whole project (every floor) as it looks on its own floor.
        project = structuredClone(p);
        M.switchView(project, view.level, view.state);
        project.regions = [...(project.regions || []).filter((r) => !String(r.id).startsWith('stairs-')), ...stairs];
      } else {
        project = {...scene, regions: [...(scene.regions || []).filter((r) => !String(r.id).startsWith('stairs-')), ...stairs]};
        delete project.atlasView;
        delete project.krakenFloors;
        delete project.krakenHome;
        // Only the opened map's project held the table's sounds/hazards: another floor's own map keeps its table-placed ones.
        delete project.soundsSeen;
        delete project.vfxPropsSeen;
      }
      await post('/api/kraken/save', {token: key === p.krakenHome ? token : floorTokens.get(key), project: forExport(project) || project, image: await flat({project})});
    }
    return scenes.length;
  }

  return {save, keyOf, viewKey};
});
