/* Named art layers (show, hide, lock, rename, reorder) plus walls, lights and effects groups. */
window.KrakenLayers = (() => {
  'use strict';
  const S = () => window.KrakenStudio, $ = s => document.querySelector(s);
  const GROUPS = [['walls', 'Walls & doors'], ['lights', 'Lights'], ['effects', 'Weather effects'], ['regions', 'Traps & regions']];
  const KEPT = {shortcut: 'pins', text: 'text labels', paint: 'drawings', token: 'tokens', folder: 'folders',
    fx: 'other effects', pointer: 'pointers', image: 'locked-pack art layers'};
  const open = new Set();
  let lastSignature = '';
  const esc = s => String(s).replace(/[&<>"']/g, m => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[m]);
  const newId = () => 'layer-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

  function ensure(p) {
    if (!Array.isArray(p.layers) || !p.layers.length) {
      p.layers = [{id: 'map', name: 'Map picture', visible: true, locked: false},
                  {id: 'objects', name: 'Objects', visible: true, locked: false}];
      for (const o of p.objects) {
        if (!o.layer) o.layer = o.fgLayer !== undefined || o.width * o.height >= 0.6 * p.width * p.height ? 'map' : 'objects';
      }
    }
    if (!p.layers.some(l => l.id === p.activeLayer)) p.activeLayer = p.layers.at(-1).id;
    p.groups ??= {};
    for (const [g] of GROUPS) p.groups[g] ??= {visible: true};
  }

  // Every object belongs to a layer, and the object list stays in layer order,
  // so drawing, export and saving back to FG all stack art the way the panel shows.
  function normalize(p) {
    window.KrakenLOS?.normalizeAll(p);
    ensure(p);
    const order = new Map(p.layers.map((l, i) => [l.id, i]));
    for (const o of p.objects) if (!order.has(o.layer)) o.layer = p.activeLayer;
    const sorted = p.objects.map((o, i) => [order.get(o.layer), i, o]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(v => v[2]);
    if (sorted.some((o, i) => o !== p.objects[i])) p.objects.splice(0, p.objects.length, ...sorted);
  }

  const layerOf = o => S().project.layers?.find(l => l.id === o.layer);
  const hidden = o => layerOf(o)?.visible === false;
  const locked = o => !!layerOf(o)?.locked;
  const groupHidden = g => S().project.groups?.[g]?.visible === false;

  function forExport(p) {
    const out = JSON.parse(JSON.stringify(p));
    const off = new Set((out.layers || []).filter(l => l.visible === false).map(l => l.id));
    for (const o of out.objects) if (off.has(o.layer)) o.visible = false;
    return out;
  }

  function change(fn) {
    const s = S();
    s.snapshot();
    fn(s.project);
    s.save();
    s.draw();
  }

  function render() {
    const s = S(), p = s.project;
    ensure(p);
    const sel = s.selected;
    const signature = JSON.stringify([p.layers, p.activeLayer, p.groups, sel, [...open], p.objects.map(o => [o.id, o.name, o.layer, o.visible, o.locked]),
      p.walls.map(w => [w.id, w.type, w.flags]), p.lights.map(l => [l.id, l.name, l.preset, l.on]), p.effects.map(e => [e.id, e.name, e.type, e.visible]),
      (p.regions || []).map(r => [r.id, r.name, r.kind]), p.fgKept]);
    if (signature === lastSignature && $('#layerList').children.length) {
      if ($('#paintLayer') && !$('#paintLayer').options.length) syncPaintLayer(p);
      return;
    }
    lastSignature = signature;
    const selectedObject = p.objects.find(o => o.id === sel);
    let html = '<div class="lp-head"><button class="lp-new" title="Add a new art layer above the active one">+ New layer</button>';
    if (selectedObject && p.layers.length > 1) {
      html += `<label class="lp-move">Move selected to <select>${p.layers.slice().reverse().map(l =>
        `<option value="${esc(l.id)}" ${l.id === selectedObject.layer ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label>`;
    }
    html += '</div>';
    for (const l of p.layers.slice().reverse()) {
      const items = p.objects.filter(o => o.layer === l.id).reverse();
      const isOpen = open.has(l.id);
      html += `<div class="lp-layer ${l.id === p.activeLayer ? 'active' : ''} ${l.visible === false ? 'off' : ''}" data-layer="${esc(l.id)}">
        <button class="lp-twist" title="${isOpen ? 'Hide' : 'Show'} what is on this layer">${isOpen ? '▾' : '▸'}</button>
        <span class="lp-name" title="Click to put new art on this layer. Double-click or click ✎ to rename.">${esc(l.name)}</span>
        <span class="lp-count">${items.length}</span>
        <button class="lp-rename" title="Rename this layer">✎</button>
        <button class="lp-eye" title="${l.visible === false ? 'Show' : 'Hide'} this layer"><img src="icons/eye.svg" alt="" style="opacity:${l.visible === false ? .25 : 1}"></button>
        <button class="lp-lock" title="${l.locked ? 'Unlock' : 'Lock'} this layer (locked art can't be clicked or moved)"><img src="icons/lock.svg" alt="" style="opacity:${l.locked ? 1 : .25}"></button>
        <button class="lp-up" title="Move layer up">↑</button><button class="lp-down" title="Move layer down">↓</button>
        <button class="lp-del" title="Delete this layer">×</button></div>`;
      if (isOpen) {
        html += '<div class="lp-items">' + (items.map(o => `<button class="lp-item ${o.id === sel ? 'selected' : ''} ${o.visible === false ? 'off' : ''}" data-id="${esc(o.id)}">${o.locked ? '🔒 ' : ''}${esc(o.name || 'Artwork')}</button>`).join('')
          || '<span class="lp-empty">Nothing here yet. Make this the active layer, then place art.</span>') + '</div>';
      }
    }
    for (const [g, label] of GROUPS) {
      const list = p[g] || [], isOpen = open.has(g), off = p.groups[g].visible === false;
      html += `<div class="lp-layer lp-group ${off ? 'off' : ''}" data-group="${g}">
        <button class="lp-twist" title="${isOpen ? 'Hide' : 'Show'} the list">${isOpen ? '▾' : '▸'}</button>
        <span class="lp-name">${label}</span><span class="lp-count">${list.length}</span>
        <button class="lp-eye" title="${off ? 'Show' : 'Hide'} ${label.toLowerCase()} while editing (they still export)"><img src="icons/eye.svg" alt="" style="opacity:${off ? .25 : 1}"></button></div>`;
      if (isOpen) {
        const names = list.slice(0, 300).map(o => `<button class="lp-item ${o.id === sel ? 'selected' : ''}" data-id="${esc(o.id)}">${esc(g === 'walls' ? window.KrakenLOS.label(o) : o.name || o.type || 'Light')}</button>`).join('');
        html += `<div class="lp-items">${names || '<span class="lp-empty">None yet.</span>'}${list.length > 300 ? `<span class="lp-empty">and ${list.length - 300} more</span>` : ''}</div>`;
      }
    }
    const kept = Object.entries(p.fgKept || {}).map(([k, n]) => `${n} ${KEPT[k] || k}`);
    if (kept.length) html += `<div class="lp-kept" title="These stay exactly as they are in FG when you save back">Kept from Fantasy Grounds: ${esc(kept.join(', '))}</div>`;
    const box = $('#layerList');
    box.innerHTML = html;
    wire(box);
    syncPaintLayer(p);
  }

  function syncPaintLayer(p) {
    const sel = $('#paintLayer');
    if (!sel) return;
    sel.replaceChildren(...p.layers.slice().reverse().map(l => {
      const opt = new Option(`${l.name}${l.locked ? ' (locked)' : ''}${l.visible === false ? ' (hidden)' : ''}`, l.id);
      return opt;
    }));
    sel.value = p.activeLayer;
    sel.onchange = () => {
      const s = S();
      if (s.project.activeLayer === sel.value) return;
      s.project.activeLayer = sel.value;
      s.save();
      s.draw();
    };
  }

  function wire(box) {
    const s = S();
    box.querySelector('.lp-new').onclick = async () => {
      const project = s.project;
      const name = await window.KrakenWorkspace.ask({title: 'New layer', value: 'Layer ' + (project.layers.length + 1), accept: 'Create layer'});
      if (!name || s.project !== project) return;
      change(p => {
        const at = p.layers.findIndex(l => l.id === p.activeLayer);
        const l = {id: newId(), name: name.slice(0, 60), visible: true, locked: false};
        p.layers.splice(at + 1, 0, l);
        p.activeLayer = l.id;
      });
    };
    const move = box.querySelector('.lp-move select');
    if (move) move.onchange = () => change(p => {
      const selIds = window.KrakenBeta02?.selectionInfo?.().ids;
      const ids = selIds?.length ? new Set(selIds) : new Set([s.selected]);
      for (const o of p.objects) if (ids.has(o.id)) o.layer = move.value;
    });
    box.querySelectorAll('.lp-layer').forEach(row => {
      const id = row.dataset.layer, group = row.dataset.group, key = id || group;
      // Clicking the chevron (or a group row) expands/collapses; clicking a layer name activates it without destroying the element before dblclick.
      row.onclick = e => {
        const b = e.target.closest('button');
        if (b && !b.classList.contains('lp-twist')) return;
        if (id && e.target.closest('.lp-name')) return;
        open.has(key) ? open.delete(key) : open.add(key); render();
      };
      if (group) {
        row.querySelector('.lp-eye').onclick = () => change(p => { p.groups[group].visible = p.groups[group].visible === false; });
        return;
      }
      const layer = () => s.project.layers.find(l => l.id === id);
      const name = row.querySelector('.lp-name');
      name.onclick = e => {
        e.stopPropagation();
        if (s.project.activeLayer !== id) {
          s.project.activeLayer = id;
          box.querySelectorAll('.lp-layer.active').forEach(el => el.classList.remove('active'));
          row.classList.add('active');
          s.save(); s.draw();
        }
      };
      const renameLayer = async e => {
        e.stopPropagation();
        const original = layer();
        if (!original) return;
        const next = await window.KrakenWorkspace.ask({title: 'Rename layer', value: original.name});
        if (next && layer() === original) change(() => { original.name = next.slice(0, 60); });
      };
      name.ondblclick = renameLayer;
      row.querySelector('.lp-rename').onclick = renameLayer;
      row.querySelector('.lp-eye').onclick = () => change(() => { layer().visible = layer().visible === false; });
      row.querySelector('.lp-lock').onclick = () => change(() => { layer().locked = !layer().locked; });
      row.querySelector('.lp-up').onclick = () => change(p => {
        const i = p.layers.findIndex(l => l.id === id);
        if (i < p.layers.length - 1) [p.layers[i], p.layers[i + 1]] = [p.layers[i + 1], p.layers[i]];
      });
      row.querySelector('.lp-down').onclick = () => change(p => {
        const i = p.layers.findIndex(l => l.id === id);
        if (i > 0) [p.layers[i], p.layers[i - 1]] = [p.layers[i - 1], p.layers[i]];
      });
      row.querySelector('.lp-del').onclick = async () => {
        const p = s.project, count = p.objects.filter(o => o.layer === id).length;
        if (p.layers.length < 2) { s.toast('A map needs at least one layer.', true); return; }
        if (count && !await window.KrakenWorkspace.ask({title: 'Delete layer', message: `Delete "${layer().name}" and its ${count} artwork items? Undo restores the layer.`, accept: 'Delete layer'})) return;
        if (s.project !== p) return;
        change(p => {
          p.objects = p.objects.filter(o => o.layer !== id);
          p.layers = p.layers.filter(l => l.id !== id);
          if (p.activeLayer === id) p.activeLayer = p.layers.at(-1).id;
        });
      };
    });
    box.querySelectorAll('.lp-item').forEach(b => {
      b.onclick = () => {
        if (b.closest('.lp-items').previousElementSibling?.dataset.group === 'walls') {
          s.switchMode('los'); window.KrakenLOS.selectWallById(b.dataset.id); s.draw();
        } else if (b.closest('.lp-items').previousElementSibling?.dataset.group === 'effects') {
          // an effect opens Weather effects with it selected, ready to paint or edit
          s.selected = b.dataset.id; s.switchMode('fx', false);
        } else if (b.closest('.lp-items').previousElementSibling?.dataset.group === 'lights') {
          window.KrakenLighting.focus(b.dataset.id, true);
        } else if (b.closest('.lp-items').previousElementSibling?.dataset.group === 'regions') {
          s.switchMode('regions'); window.KrakenRegions?.select?.(b.dataset.id);
        } else window.KrakenBeta02.setSelection([b.dataset.id]);
      };
    });
  }

  return {normalize, hidden, locked, groupHidden, forExport, render, ensure};
})();
