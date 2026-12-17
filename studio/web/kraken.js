/* Map Studio inside Maelstrom VTT: an image Kraken opened here (?kraken=<token>)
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
      homeKey = data.project.krakenHome || window.KrakenSave.viewKey(data.project);
      S().toast(`Opened ${data.project.name} from the campaign: what you do here is that map, wherever it is shown.`);
    } catch (e) {
      S().toast(e.message, true);
    }
  }

  // Into the image's master: walls, doors, lights, weather, and the painted map as its picture.
  let saving = null;
  let again = false;
  const projectVersions = new WeakMap();
  const versionOf = (p) => (p ? projectVersions.get(p) ?? 0 : 0);
  async function save(quiet) {
    if (!inFront()) {
      if (!quiet) S().toast('This tab is not the campaign map Maelstrom opened here.', true);
      return;
    }
    if (saving) { again = true; return saving; }
    const targetProject = S().project;
    const savedVersion = versionOf(targetProject);
    button.disabled = true;
    const label = button.textContent;
    if (!quiet) button.textContent = 'Saving…';
    saving = (async () => {
      try {
        // The same save as the agent's kraken action (kraken-save.js): every floor and encounter state.
        const data = await window.KrakenSave.save({ project: targetProject, M: window.KrakenAtlasModel, token, homeScene, homeKey, floorTokens,
          flat: (options) => S().flat(options), forExport: (q) => window.KrakenLayers?.forExport?.(q) || q });
        if (versionOf(targetProject) === savedVersion) {
          S().markSaved?.(targetProject);
        }
        button.dataset.saved = String(Date.now());
        if (quiet) return;
        if (data.floors > 1) S().toast(`Saved to Maelstrom: ${data.floors} floors and encounter states, each its own map in Campaign > Images, joined by their stairs.`);
        else S().toast(`Saved to Maelstrom: ${data.walls} wall segments, ${data.lights} lights, ${data.fx} weather layers${data.vfxProps ? `, ${data.vfxProps} hazards` : ''}${data.sounds ? `, ${data.sounds} sounds` : ''}${data.picture ? ', and the painted map' : ''}${data.darkness != null ? `, darkness ${data.darkness}` : ''}.`);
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
  // The other floors' maps in the campaign (a map with floors), by floor: kept while this page is open.
  const floorTokens = new Map();
  button.onclick = () => save(false);
  // As FG's: an edit is the map's, wherever the campaign shows it. Saved by itself a moment after each change.
  let soon = 0;
  const watch = () => {
    const sh = shell();
    if (!sh || sh.changed.krakenWatched) return;
    const changed = sh.changed;
    sh.changed = (...args) => {
      const activeProject = S().project;
      if (activeProject) projectVersions.set(activeProject, versionOf(activeProject) + 1);
      changed(...args);
      clearTimeout(soon);
      if (inFront()) {
        const queuedProject = activeProject;
        soon = setTimeout(() => {
          if (inFront() && S().project === queuedProject) save(true);
        }, 2000);
      }
    };
    sh.changed.krakenWatched = true;
  };

  // After the editor's own scripts have set up.
  if (document.readyState === 'complete') { watch(); open(); }
  else addEventListener('load', () => { watch(); open(); });
})();
