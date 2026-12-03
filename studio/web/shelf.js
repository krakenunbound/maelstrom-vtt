/* Search local artwork and unopened packs together. Only choosing Use artwork
 * registers a pack texture for future map loads. */
(() => {
  'use strict';
  const S = window.KrakenStudio, $ = selector => document.querySelector(selector);
  const aside = $('.assets'), canvas = $('#mapCanvas');
  const enter = document.createElement('button');
  enter.type = 'button';
  enter.id = 'openArtShelf';
  enter.className = 'dd-pack shelf-trigger';
  enter.textContent = 'Search all packs';
  enter.title = 'Search local artwork and all installed Dungeondraft packs together';
  const slot = $('#shelfTriggerSlot');
  if (slot) slot.append(enter); else $('#ddPackBtn').before(enter);
  const shelf = document.createElement('section');
  shelf.id = 'artShelf';
  shelf.hidden = true;
  shelf.innerHTML = `<div class="shelf-head">
      <b>All pack artwork</b>
      <input id="shelfQuery" type="search" class="search" aria-label="Search all artwork" placeholder="Search name, material, tag or creator…">
      <select id="shelfCollection" aria-label="Filter by collection"></select>
      <button type="button" id="shelfMatch" hidden>Find matching chairs</button>
      <span id="shelfStatus" class="workspace-note" role="status"></span>
      <div id="shelfChoice" hidden>
        <strong id="shelfName"></strong><small id="shelfSource"></small>
        <div class="shelf-actions"><button type="button" class="gold" id="shelfUse">Use artwork</button><select id="shelfSave" aria-label="Change collection membership"></select></div>
      </div>
      <button type="button" id="shelfClose">Back to library</button>
    </div>
    <div class="shelf-scroll"><div id="shelfResults" class="asset-grid"></div><button type="button" id="shelfMore" hidden>Show more artwork</button></div>`;
  aside.append(shelf);
  const css = document.createElement('style');
  css.textContent = `
    .assets.shelf-open > :not(#artShelf):not(#drawerResize) { display:none !important }
    #artShelf { display:flex; flex-direction:column; gap:6px; flex:1; min-height:0; }
    #artShelf[hidden],#artShelf [hidden] { display:none !important }
    .shelf-head { display:flex; flex-wrap:wrap; gap:6px; align-items:center; flex:none; }
    .shelf-head #shelfQuery { width:clamp(160px,22vw,280px); padding:5px 8px; }
    .shelf-head #shelfCollection { width:auto; max-width:160px; }
    .shelf-actions { display:flex; gap:6px; align-items:center; }
    #artShelf select { min-width:0; color:var(--text); background:var(--well); border:1px solid var(--line); border-radius:5px; padding:5px 6px; font-size:12px; }
    #shelfChoice { display:flex; align-items:center; gap:8px; background:var(--raised); border:1px solid var(--accent); padding:3px 8px; border-radius:6px; }
    #shelfChoice strong { font-size:12px; max-width:160px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    #shelfChoice small { display:none; }
    #shelfStatus { margin:0; font-size:11px; color:var(--muted); margin-right:auto; }
    #shelfUse { white-space:nowrap; padding:4px 8px; font-size:12px; }
    .shelf-scroll { flex:1; min-height:0; overflow:auto; padding-right:2px; }
    #shelfResults .asset { min-width:0 }
    #shelfResults .asset span { overflow-wrap:anywhere }
  `;
  document.head.append(css);
  let collections;
  try { collections = JSON.parse(localStorage.getItem('kraken-art-shelves-v1')) || []; } catch { collections = []; }
  if (!Array.isArray(collections)) collections = [];
  collections = collections.filter(c => typeof c?.name === 'string' && Array.isArray(c.ids));
  const source = a => a?.sourcePack === 'Dungeondraft' ? a.tags?.[1] || a.category : a?.sourcePack || '';
  let chosen = null, hovered = null, reference = null, timer = 0, generation = 0, loaded = 0;
  let previewAsset = null, previewImage = null, previewTimer = 0, previewPoint = null, armed = false;
  function currentObject() { return S.project.objects.find(o => o.id === S.selected); }
  function selectedArt() {
    const object = currentObject();
    return object && S.assets.find(a => a.id === object.assetId);
  }
  function isTable(a) { return /\btable(s)?\b/i.test((a?.name || '').replace(/[_-]/g, ' ')); }
  function showMatch() {
    const target = isTable(chosen) ? chosen : selectedArt();
    $('#shelfMatch').hidden = !isTable(target);
    $('#shelfMatch').title = target ? 'Match chairs to ' + target.name : '';
  }
  function updateCollections() {
    const filter = $('#shelfCollection'), selected = filter.value;
    filter.replaceChildren(new Option('All artwork', ''), ...collections.map(c => new Option(c.name, c.name)));
    filter.value = collections.some(c => c.name === selected) ? selected : '';
    const save = $('#shelfSave');
    save.replaceChildren(new Option('Collections…', ''), ...collections.map((c, i) =>
      new Option((c.ids.includes(chosen?.id) ? 'Remove from ' : 'Add to ') + c.name, String(i))), new Option('New collection…', 'new'));
  }
  function setMembership(name, id, enabled) {
    const next = collections.map(c => ({name:c.name, ids:[...c.ids]}));
    let collection = next.find(c => c.name.toLowerCase() === name.toLowerCase());
    if (!collection) {
      if (!enabled) throw Error('Unknown art collection: ' + name);
      collection = {name, ids:[]}; next.push(collection);
    }
    if (enabled && !collection.ids.includes(id)) collection.ids.push(id);
    if (!enabled) collection.ids = collection.ids.filter(v => v !== id);
    localStorage.setItem('kraken-art-shelves-v1', JSON.stringify(next));
    collections = next;
    updateCollections();
    if ($('#shelfCollection').value) refresh();
    return collection;
  }
  async function membership() {
    const select = $('#shelfSave'), n = select.value, asset = chosen;
    select.value = '';
    if (n === '' || !asset) return;
    let collection;
    if (n === 'new') {
      const name = await window.KrakenWorkspace.ask({title:'New art collection', value:'', accept:'Create'});
      if (!name) return;
      collection = setMembership(name, asset.id, true);
    } else {
      collection = collections[Number(n)];
      if (!collection) return;
      collection = setMembership(collection.name, asset.id, !collection.ids.includes(asset.id));
    }
    S.toast(asset.name + (collection.ids.includes(asset.id) ? ' added to ' : ' removed from ') + collection.name);
  }
  async function post(url, data) {
    const r = await fetch(url, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)});
    if (!r.ok) {
      if (r.status === 404) throw Error('Reopen Map Maker with its updated launcher to use the art shelf.');
      throw Error((await r.json()).error || 'The art service is unavailable.');
    }
    return r.json();
  }
  function clearPreview() {
    clearTimeout(previewTimer);
    previewAsset = previewImage = previewPoint = null;
    armed = false;
  }
  function preview(asset, delay = 0) {
    clearPreview();
    if (!asset) { S.draw(); return; }
    previewAsset = asset;
    previewTimer = setTimeout(() => {
      if (previewAsset !== asset) return;
      const image = new Image();
      image.onload = () => { if (previewAsset === asset) { previewImage = image; S.draw(); } };
      image.src = '/api/asset/' + encodeURIComponent(asset.id);
    }, delay);
    S.draw();
  }
  function draw(ctx, zoom) {
    if (shelf.hidden || !previewAsset || !previewImage || document.body.classList.contains('no-map')) return;
    if (armed && (S.asset !== previewAsset.id || S.mode !== 'paint' || $('#paintTool').value !== 'stamp')) return;
    const p = S.project, anchor = currentObject(), image = previewImage;
    const scale = p.grid / (previewAsset.gridSize || 100), w = (previewAsset.width || image.naturalWidth) * scale, h = (previewAsset.height || image.naturalHeight) * scale;
    const r = $('#viewport').getBoundingClientRect();
    const center = S.point({clientX:r.x + r.width / 2, clientY:r.y + r.height / 2});
    const at = previewPoint || (anchor ? {x:anchor.x + anchor.width + w/2, y:anchor.y + anchor.height/2} : center);
    const x = S.snap(at.x - w/2, 'x'), y = S.snap(at.y - h/2, 'y');
    ctx.save();
    ctx.globalAlpha = .72; ctx.drawImage(image, x, y, w, h);
    ctx.globalAlpha = 1; ctx.strokeStyle = '#91deca'; ctx.lineWidth = 1.5 / zoom;
    ctx.setLineDash([5 / zoom, 4 / zoom]); ctx.strokeRect(x, y, w, h);
    ctx.restore();
  }
  function choose(asset) {
    chosen = asset;
    $('#shelfChoice').hidden = !asset;
    if (asset) {
      $('#shelfName').textContent = asset.name;
      $('#shelfSource').textContent = [source(asset), asset.author].filter(Boolean).join(' · ');
    }
    $('#shelfResults').querySelectorAll('[data-shelf-id]').forEach(b => b.classList.toggle('selected', b.dataset.shelfId === asset?.id));
    showMatch(); updateCollections(); preview(asset);
  }
  function card(asset) {
    const button = document.createElement('button'), img = document.createElement('img'), label = document.createElement('span');
    button.className = 'asset'; button.dataset.shelfId = asset.id;
    button.title = asset.name + ' · ' + source(asset); img.loading = 'lazy'; img.alt = ''; img.draggable = false;
    img.src = '/api/asset/' + encodeURIComponent(asset.id) + '?thumb=1';
    label.textContent = asset.name; button.append(img, label);
    button.classList.toggle('selected', asset.id === chosen?.id);
    button.onpointerenter = () => { hovered = asset; preview(asset, 130); };
    button.onpointerleave = () => { if (hovered === asset) { hovered = null; if (!armed) preview(chosen); } };
    button.onclick = () => choose(asset);
    button.ondblclick = () => use(asset);
    return button;
  }
  function refresh() {
    const ticket = ++generation;
    clearTimeout(timer);
    $('#shelfMore').hidden = true;
    loaded = 0;
    timer = setTimeout(() => search(ticket, false), 140);
  }
  async function search(ticket, append) {
    if (shelf.hidden || ticket !== generation) return;
    const filter = collections.find(c => c.name === $('#shelfCollection').value);
    $('#shelfMore').disabled = true;
    try {
      const preferred = reference ? collections.filter(c => c.ids.includes(reference.id)).flatMap(c => c.ids) : [];
      const data = await post('/api/shelf/search', {query:$('#shelfQuery').value, reference:reference?.id, preferred, ids:filter?.ids, offset:append ? loaded : 0});
      if (shelf.hidden || generation !== ticket) return;
      const list = $('#shelfResults');
      if (!append) list.replaceChildren();
      list.append(...data.assets.map(card));
      loaded = append ? loaded + data.assets.length : data.assets.length;
      $('#shelfStatus').textContent = data.scanning ? 'Indexing local packs…' :
        data.total.toLocaleString() + ' results · ' + data.packs + ' packs indexed';
      $('#shelfMore').hidden = loaded >= data.total || data.scanning;
      if (data.scanning) timer = setTimeout(() => search(ticket, false), 800);
    } catch (error) { if (ticket === generation) $('#shelfStatus').textContent = error.message; }
    finally { if (ticket === generation) $('#shelfMore').disabled = false; }
  }
  async function use(asset) {
    if (!asset || shelf.hidden) return;
    const doc = S.project;
    try {
      const data = await post('/api/shelf/use', {id:asset.id});
      if (data.companions?.length) (S.assets.find(a=>a.id===asset.id) || data.asset).capAssetId=data.companions[0].id;
      S.addAssets([data.asset,...(data.companions || [])]);
      if (doc !== S.project || shelf.hidden || chosen?.id !== asset.id) return;
      if (window.KrakenBeta02?.toggleScatterAsset?.(asset.id)) { clearPreview(); S.draw(); return; }
      if (S.mode === 'rooms' && window.KrakenRooms.pickAsset(asset.id)) { clearPreview(); S.draw(); return; }
      S.switchMode('paint'); S.asset = asset.id; S.active('select');
      $('#paintTool').value = 'stamp';
      $('#paintTool').dispatchEvent(new Event('change'));
      window.KrakenWallArt?.assetPicked(asset.id); window.KrakenBeta02?.assetPicked(asset.id);
      S.showAssets(); preview(data.asset); armed = true;
      S.toast($('#paintTool').value === 'wall' ? 'Click the map to draw with ' + asset.name : 'Click the map to place ' + asset.name);
    } catch (error) { S.toast(error.message, true); }
  }
  canvas.addEventListener('pointermove', e => {
    if (!armed || shelf.hidden || !previewAsset || S.asset !== previewAsset.id) return;
    previewPoint = S.point(e); S.draw();
  });
  canvas.addEventListener('pointerleave', () => { if (armed) { previewPoint = null; S.draw(); } });
  enter.onclick = () => {
    aside.classList.add('shelf-open'); shelf.hidden = false; reference = null;
    choose(null); $('#shelfQuery').value = ''; $('#shelfCollection').value = '';
    $('#shelfQuery').focus(); refresh();
  };
  $('#shelfClose').onclick = () => {
    generation++; clearTimeout(timer); clearPreview(); chosen = hovered = reference = null;
    aside.classList.remove('shelf-open'); shelf.hidden = true; S.draw(); enter.focus();
  };
  $('#shelfMatch').onclick = () => {
    reference = isTable(chosen) ? chosen : selectedArt();
    $('#shelfQuery').value = 'chair'; $('#shelfCollection').value = ''; refresh();
  };
  $('#shelfQuery').oninput = () => { reference = null; refresh(); };
  $('#shelfCollection').onchange = refresh;
  $('#shelfSave').onchange = membership;
  $('#shelfUse').onclick = () => use(chosen);
  $('#shelfMore').onclick = () => search(generation, true);
  window.KrakenShelf = {
    draw, setMembership,
    collections: () => collections.map(c => ({name:c.name, ids:[...c.ids]})),
    async hasAsset(id) {
      if (S.assets.some(a => a.id === id)) return true;
      const result = await post('/api/shelf/search', {ids:[id]});
      if (!result.assets.length && result.scanning) throw Error('Art packs are still being indexed. Retry after the shelf scan.');
      return result.assets.some(a => a.id === id);
    },
  };
})();
