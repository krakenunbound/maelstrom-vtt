/* Map Studio inside Kraken VTT: an image Kraken opened here (?kraken=<token>)
 * is loaded from its master (its picture, walls, doors, lights and weather),
 * and Save to Kraken writes the work back into that master: walls, lights and
 * weather, and, when art was painted, the rendered map as the image's picture.
 * The image is the same wherever Kraken shows it. */
(() => {
  const token = new URLSearchParams(location.search).get('kraken');
  const S = () => window.KrakenStudio;
  const actions = document.querySelector('.actions');
  if (!token || !actions) return;
  document.body.classList.add('in-kraken');

  const button = document.createElement('button');
  button.className = 'gold';
  button.id = 'saveKrakenBtn';
  button.textContent = 'Save to Maelstrom';
  button.title = 'Write this map into its image in Maelstrom: walls, doors, windows, lights, weather and sounds, and the painted art as its picture';
  actions.prepend(button);

  // The tab of the image Kraken opened here: what Map Studio saves into its master.
  let bound = null;
  // The scene of the image Maelstrom opened here (a staircase on another floor leads back to it).
  let homeScene = null;
  let homeKey = 'ground/';
  const shell = () => window.KrakenShell;
  const inFront = () => bound !== null && shell()?.tabs?.[shell().active]?.id === bound;

  async function open() {
    try {
      const r = await fetch('/api/kraken/open?token=' + encodeURIComponent(token));
      const data = await r.json();
      if (!r.ok) throw Error(data.error || 'Could not open the image.');
      await S().refreshAssets?.();
      S().openDocument(data.project);
      bound = shell()?.tabs?.[shell().active]?.id ?? null;
      homeScene = data.kraken?.sceneId ?? null;
      // The floor this image is: the one it was saved as, else the floor it opened on (a map with no floors yet
      // is the ground floor its first floor is made from).
      const atlas = data.project.atlas;
      homeKey = data.project.krakenHome || (atlas ? keyOf({ level: atlas.active, state: atlas.levels.find((l) => l.id === atlas.active)?.state }) : 'ground/');
      S().toast(`Opened ${data.project.name} from the campaign: what you do here is that map, wherever it is shown.`);
    } catch (e) {
      S().toast(e.message, true);
    }
  }

  // Into the image's master: walls, doors, lights, weather, and the painted map as its picture.
  let saving = null;
  let again = false;
  async function save(quiet) {
    if (!inFront()) {
      if (!quiet) S().toast('This tab is not the campaign map Maelstrom opened here.', true);
      return;
    }
    if (saving) { again = true; return saving; }
    button.disabled = true;
    const label = button.textContent;
    if (!quiet) button.textContent = 'Saving…';
    saving = (async () => {
      try {
        const M = window.KrakenAtlasModel, p = S().project;
        if (M && p.atlas && M.exportScenes(p).length > 1) {
          const saved = await saveFloors(p, M);
          S().markSaved?.();
          button.dataset.saved = String(Date.now());
          if (!quiet) S().toast(`Saved to Maelstrom: ${saved} floors and encounter states, each its own map in Campaign > Images, joined by their stairs.`);
          return;
        }
        const project = window.KrakenLayers?.forExport?.(p) || p;
        const image = await S().flat();
        const data = await post('/api/kraken/save', { token, project, image });
        S().markSaved?.();
        button.dataset.saved = String(Date.now());
        if (!quiet) S().toast(`Saved to Maelstrom: ${data.walls} wall segments, ${data.lights} lights, ${data.fx} weather layers${data.sounds ? `, ${data.sounds} sounds` : ''}${data.picture ? ', and the painted map' : ''}.`);
      } catch (e) {
        S().toast('Save to Maelstrom failed: ' + e.message, true);
      } finally {
        button.disabled = false;
        button.textContent = label;
        saving = null;
        if (again) { again = false; save(true); }
      }
    })();
    return saving;
  }
  async function post(url, body) {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await r.json();
    if (!r.ok) throw Error(data.error || 'Could not save.');
    return data;
  }
  // A map with floors (and encounter states): each one its own map in the campaign, the floor it was opened
  // on saved into this image with the whole project (its floors come back with it), the others made the first
  // time from their picture and found by their file after (the project keeps which is which: krakenFloors).
  // A staircase's landing is a teleport to the landing on the other floor's map.
  const floorTokens = new Map();
  function keyOf(view) { return `${view.level}/${view.state || ''}`; }
  async function saveFloors(p, M) {
    p.krakenHome ??= homeKey;
    p.krakenFloors ??= {};
    const scenes = M.exportScenes(p);
    // Every floor's map first, so a staircase knows where it leads.
    for (const scene of scenes) {
      const key = keyOf(scene.atlasView);
      if (key === p.krakenHome) continue;
      if (!floorTokens.has(key)) {
        const known = p.krakenFloors[key];
        const made = await post('/api/kraken/floor', { token, file: known?.file || '', name: scene.name, image: known?.file ? '' : await S().flat({ project: scene }) });
        p.krakenFloors[key] = { file: made.file, sceneId: made.sceneId };
        floorTokens.set(key, made.token);
      }
    }
    const grid = Number(p.grid) || 50;
    for (const scene of scenes) {
      const view = scene.atlasView, key = keyOf(view);
      // Its stairs: a square on each landing on this floor, leading to the landing on the other floor's own map.
      const stairs = (view.stairs || []).flatMap((stair) => {
        const [mine, other] = stair.a.level === view.level ? [stair.a, stair.b] : stair.b.level === view.level ? [stair.b, stair.a] : [null, null];
        const to = mine && (keyOf({ level: other.level }) === p.krakenHome ? { home: true } : p.krakenFloors[keyOf({ level: other.level })]);
        if (!mine || !to) return [];
        const h = grid / 2;
        return [{ id: `stairs-${stair.id}-${view.level}`, kind: 'teleport', name: 'Stairs', points: [mine.x - h, mine.y - h, mine.x + h, mine.y - h, mine.x + h, mine.y + h, mine.x - h, mine.y + h],
          to: { x: other.x, y: other.y, ...(to.home ? { sceneId: homeScene } : { sceneId: to.sceneId }) } }];
      });
      let project;
      if (key === p.krakenHome) {
        // This image keeps the whole project (every floor) as it looks on its own floor.
        project = structuredClone(p);
        M.switchView(project, view.level, view.state);
        project.regions = [...(project.regions || []).filter((r) => !String(r.id).startsWith('stairs-')), ...stairs];
      } else {
        project = { ...scene, regions: [...(scene.regions || []).filter((r) => !String(r.id).startsWith('stairs-')), ...stairs] };
        delete project.atlasView;
        delete project.krakenFloors;
        delete project.krakenHome;
        // Only the opened map's project held the table's sounds: another floor's own map keeps its table-placed ones.
        delete project.soundsSeen;
      }
      const out = window.KrakenLayers?.forExport?.(project) || project;
      await post('/api/kraken/save', { token: key === p.krakenHome ? token : floorTokens.get(key), project: out, image: await S().flat({ project }) });
    }
    return scenes.length;
  }
  button.onclick = () => save(false);
  // As FG's: an edit is the map's, wherever the campaign shows it. Saved by itself a moment after each change.
  let soon = 0;
  const watch = () => {
    const sh = shell();
    if (!sh || sh.changed.krakenWatched) return;
    const changed = sh.changed;
    sh.changed = (...args) => {
      changed(...args);
      clearTimeout(soon);
      soon = setTimeout(() => save(true), 2000);
    };
    sh.changed.krakenWatched = true;
  };

  // After the editor's own scripts have set up.
  if (document.readyState === 'complete') { watch(); open(); }
  else addEventListener('load', () => { watch(); open(); });
})();
