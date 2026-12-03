/* Open maps from FG campaigns and modules, and save them back. */
(() => {
  'use strict';
  const S = window.KrakenStudio, $ = s => document.querySelector(s);
  const KEPT_NAMES = {shortcut: 'pins', text: 'text labels', paint: 'drawings', token: 'tokens', folder: 'folders',
    fx: 'other effects', pointer: 'pointers', image: 'art layers from locked packs'};
  let sources = null, current = null, showAll = false;

  const el = (tag, props = {}, ...children) => {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...children);
    return e;
  };

  async function getJson(url, options) {
    const r = await fetch(url, options), data = await r.json();
    if (!r.ok) throw Error(data.error || r.status);
    return data;
  }

  function keptText(kept) {
    const parts = Object.entries(kept || {}).map(([k, n]) => `${n} ${KEPT_NAMES[k] || k}`);
    return parts.length ? 'Kept as they are in FG: ' + parts.join(', ') + '.' : '';
  }

  async function openDialog() {
    $('#fgDialog').showModal();
    $('#fgSearch').value = '';
    if (!sources) {
      $('#fgSources').textContent = 'Looking for campaigns and modules...';
      try { sources = await getJson('/api/fg/sources'); } catch (e) { $('#fgSources').textContent = e.message; return; }
      $('#fgNote').textContent = (sources.vaultPacks ? `${sources.vaultPacks} map packs and books in FG's vault are encrypted by FG, so they can't be opened here. ` : '')
        + `Reading ${sources.dataFolder}`;
    }
    showSources();
    $('#fgSearch').focus();
  }

  function showSources() {
    const q = $('#fgSearch').value.trim().toLowerCase(), list = $('#fgSources');
    list.replaceChildren();
    for (const [title, items] of [['Campaigns', sources.campaigns], ['Modules', sources.modules]]) {
      const shown = items.filter(s => s.name.toLowerCase().includes(q));
      if (!shown.length) continue;
      list.append(el('h4', {textContent: title}));
      for (const s of shown) {
        const b = el('button', {textContent: s.name, title: s.name, className: current && current.key === s.key && current.kind === s.kind ? 'active' : ''});
        b.onclick = () => showMaps(s);
        list.append(b);
      }
    }
    if (!list.children.length) list.textContent = 'Nothing matches.';
  }

  async function showMaps(source) {
    current = source;
    showSources();
    const grid = $('#fgMaps');
    grid.replaceChildren(el('p', {textContent: 'Reading ' + source.name + '...'}));
    let maps;
    try {
      maps = (await getJson(`/api/fg/maps?kind=${source.kind}&key=${encodeURIComponent(source.key)}&all=${showAll ? 1 : 0}`)).maps;
    } catch (e) { grid.replaceChildren(el('p', {textContent: e.message})); return; }
    grid.replaceChildren();
    if (!maps.length) grid.append(el('p', {textContent: showAll ? 'No pictures in this one.' : 'No maps here. Tick "Show pictures too" to see handouts and other images.'}));
    for (const m of maps) {
      const q = `kind=${source.kind}&key=${encodeURIComponent(source.key)}&file=${encodeURIComponent(m.file)}&path=${encodeURIComponent(JSON.stringify(m.path))}&n=${m.n}`;
      const img = el('img', {loading: 'lazy', alt: '', src: '/api/fg/thumb?' + q});
      img.onerror = () => img.replaceWith(el('div', {className: 'fg-nothumb', textContent: 'No preview'}));
      const card = el('button', {className: 'fg-map', title: 'Open ' + m.name}, img, el('span', {textContent: m.name}));
      card.onclick = () => openMap(source, m, card);
      grid.append(card);
    }
  }

  async function openMap(source, m, card) {
    card.disabled = true;
    try {
      const data = await getJson('/api/fg/open', {method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({kind: source.kind, key: source.key, file: m.file, path: m.path, n: m.n})});
      data.assets.forEach(a => S.addAsset(a));
      S.openDocument(data.project);
      $('#fgDialog').close();
      const p = data.project, lost = p.fgUnreadableArt ? ` ${p.fgUnreadableArt} art layer(s) use art FG keeps locked; they stay in FG but aren't shown here.` : '';
      S.toast(`Opened ${p.name} from ${p.fgSource.sourceName}. ${keptText(p.fgKept)}${lost}`);
    } catch (e) {
      S.toast('Could not open: ' + e.message, true);
    } finally { card.disabled = false; }
  }

  async function saveBack() {
    const original=S.project;
    if(!original.fgSource || window.KrakenAtlasModel?.current(original)?.state)return;
    const button = $('#fgSaveBtn');
    button.disabled = true;
    button.textContent = 'Saving...';
    try {
      const data = await getJson('/api/fg/save', {method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({project: S.project})});
      data.assets.forEach(a => S.addAsset(a));
      if(S.project===original){
        // FG stores this image. The Studio document also owns its other floors,
        // states and editable room relationships, which FG does not round-trip.
        if(original.atlas || original.rehearsals?.length || original.regions?.length ||
            original.objects.some(o=>o.floorShape || o.wallPath || o.roof || o.groupId)){
          original.fgSource=data.project.fgSource;S.save();S.draw();
        }
        else {S.replace(data.project);S.markSaved();}
      }
      S.toast(data.message);
    } catch (e) {
      S.toast('Not saved: ' + e.message, true);
    } finally {
      button.disabled = false;
      button.textContent = 'Save back to FG';
    }
  }

  function updateBar() {
    const meta = S.project.fgSource, bar = $('#fgBar');
    $('#fgSaveBtn').hidden = !meta || !!window.KrakenAtlasModel?.current(S.project)?.state;
    bar.hidden = !meta;
    if (meta) bar.textContent = `Editing "${meta.recordName}" from ${meta.kind === 'campaign' ? 'campaign' : 'module'} ${meta.sourceName}`;
  }

  $('#fgOpenBtn').onclick = openDialog;
  // Maelstrom opens FG maps but never writes into FG (saving back is the stand-alone Map Maker's).
  void saveBack;
  $('#fgClose').onclick = () => $('#fgDialog').close();
  $('#fgSearch').oninput = () => sources && showSources();
  $('#fgAll').onchange = e => { showAll = e.target.checked; if (current) showMaps(current); };
  setInterval(updateBar, 700);
  updateBar();
})();
