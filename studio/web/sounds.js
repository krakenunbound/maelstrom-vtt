/* Sounds: a sound from the table's library looping at a point of the map (Foundry's ambient
 * sound), heard by players whose tokens are within its radius, louder nearer, muffled by walls.
 *
 * A sound is {id, name, sound (the library's id, e.g. "ambience/Cave/drips.ogg"), x, y (map px),
 * radius (ft), volume 0..1, on?: false}, the table's own shape (kraken mapState.cjs cleanMapSound):
 * Save to Maelstrom puts them in the scene's placed sounds (krakenBridge.cjs), and opening the
 * table's map brings the sounds placed there. The list of sounds is the table's (ambience loops). */
window.KrakenSounds = (() => {
  'use strict';
  const S = () => window.KrakenStudio, $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
  const uid = () => 's-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const COLOR = '#4fc3f7';
  let tool = 'select', pick = '', drag = null, catalog = null, loading = null;
  const active = () => S().mode === 'sounds';
  const list = () => (S().project.sounds ||= []);
  const selected = () => list().find(s => s.id === S().selected);
  // Feet to map pixels (grid px per gridDistance ft).
  const ftPx = ft => ft * S().project.grid / (Number(S().project.gridDistance) || 5);

  function normalize(raw) {
    if (!raw || typeof raw !== 'object') throw Error('Invalid sound.');
    const sound = String(raw.sound ?? '').trim().slice(0, 300);
    if (!sound) throw Error('A sound needs one from the library.');
    const x = Number(raw.x), y = Number(raw.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw Error('A sound needs a place on the map.');
    return {id: String(raw.id || uid()).slice(0, 64), name: String(raw.name || sound.split('/').pop().replace(/\.[a-z0-9]+$/i, '') || 'Sound').slice(0, 80), sound,
      x: Math.round(x), y: Math.round(y), radius: Math.round(num(raw.radius, 5, 1000, 30)), volume: Math.round(num(raw.volume, 0, 1, 0.8) * 100) / 100,
      ...(raw.on === false ? {on: false} : {})};
  }

  // The table's sounds (ambience loops), from the host's library; none outside Maelstrom.
  function load() {
    loading ||= fetch('/api/kraken/sounds').then(r => r.ok ? r.json() : {sounds: []}).catch(() => ({sounds: []}))
      .then(d => { catalog = Array.isArray(d.sounds) ? d.sounds : []; if (!pick) pick = catalog[0]?.id || ''; if (active()) render(); return catalog; });
    return loading;
  }
  const nameOf = id => catalog?.find(c => c.id === id)?.name;
  // A sound from the library by its id or name ("drips", "Cave/drips").
  async function find(ref) {
    const want = String(ref ?? '').trim();
    if (!want) throw Error('Name the sound (its id from the sound library, e.g. ambience/Cave/drips.ogg).');
    const all = await load();
    const hit = all.find(c => c.id === want) || all.find(c => c.name.toLowerCase() === want.toLowerCase()) || all.find(c => c.id.toLowerCase().includes(want.toLowerCase()));
    if (hit) return hit;
    if (!all.length && want.includes('/')) return {id: want, name: want.split('/').pop()};
    throw Error(`There is no sound "${want}" in the table's ambience.${all.length ? ' Some: ' + all.slice(0, 8).map(c => c.id).join(', ') + '.' : ''}`);
  }

  function change(fn) { S().snapshot(); fn(S().project); S().save(); if (active()) render(); S().draw(); }
  function add(fields) {
    const s = normalize({id: uid(), radius: 30, volume: 0.8, ...fields, name: fields.name || nameOf(fields.sound)});
    change(() => { list().push(s); S().selected = s.id; });
    return s;
  }
  function remove(id) {
    if (!list().some(s => s.id === id)) return false;
    change(p => { p.sounds = list().filter(s => s.id !== id); if (S().selected === id) S().selected = null; });
    S().toast('Sound deleted. Undo restores it.');
    return true;
  }
  function set(id, fields) {
    change(() => { const i = list().findIndex(s => s.id === id); if (i >= 0) list()[i] = normalize({...list()[i], ...fields}); });
  }

  function options(current) {
    const items = [...(catalog || [])];
    if (current && !items.some(c => c.id === current)) items.unshift({id: current, name: current});
    return items.map(c => `<option value="${esc(c.id)}" ${c.id === current ? 'selected' : ''}>${esc(c.group ? c.group + ' · ' : '')}${esc(c.name)}</option>`).join('');
  }
  function render() {
    const box = $('#soundsPanel'); if (!box) return;
    if (!catalog) load();
    const s = selected(), none = catalog && !catalog.length;
    box.innerHTML = `
      <div class="lighting-heading"><b>Sounds on this map</b><span>${list().length}</span></div>
      <p class="los-help">A sound loops where you put it; players hear it near their tokens, louder nearer, muffled through walls.</p>
      <div class="lighting-add">
        ${none ? '<input id="soundPick" placeholder="ambience/Cave/drips.ogg" aria-label="Sound to place" title="The table\'s sound library is read when Map Studio runs in a hosted campaign">'
          : `<select id="soundPick" aria-label="Sound to place">${options(pick)}</select>`}
        <button id="addSound" class="${tool === 'place' ? '' : 'gold'}">${tool === 'place' ? 'Cancel' : '+ Add sound'}</button>
      </div>
      ${none ? '<p class="los-help">The table\'s sound library has no ambience loops: add some (a sound pack, or the Sound window\'s Make a pack), or type a sound\'s id.</p>' : ''}
      ${tool === 'place' ? '<p class="los-help">Click the map to place the sound. Esc cancels.</p>' : ''}
      <div class="light-list">${list().map(item => {
        const id = esc(item.id), name = esc(item.name), on = item.id === S().selected;
        return `<div class="light-row ${on ? 'selected' : ''}">
          <button class="light-locate" data-sound-id="${id}" aria-pressed="${on}" title="Center on ${name}">
            <i style="--light-color:${COLOR}"></i><span>${name}<small>${item.radius} ft · ${Math.round(item.volume * 100)}%${item.on === false ? ' · Off' : ''}</small></span>
          </button>
          <button class="light-icon light-remove" data-sound-remove="${id}" aria-label="Delete ${name}" title="Delete ${name}"><img src="icons/delete.svg" alt=""></button>
        </div>`;
      }).join('') || '<p class="los-help">Use Add sound to place your first sound.</p>'}</div>
      ${s ? `<div class="region-edit light-properties">
        <label>Name <input id="soundName" value="${esc(s.name)}"></label>
        <label>Sound ${catalog?.length ? `<select id="soundWhich">${options(s.sound)}</select>` : `<input id="soundWhich" value="${esc(s.sound)}">`}</label>
        <label>Radius (ft) <input id="soundRadius" type="number" min="5" max="1000" step="5" value="${s.radius}"></label>
        <label class="fx-slider">Volume<input id="soundVolume" type="range" min="0" max="100" step="5" value="${Math.round(s.volume * 100)}"><span>${Math.round(s.volume * 100)}%</span></label>
        <label class="fx-check"><input id="soundOn" type="checkbox" ${s.on !== false ? 'checked' : ''}> Sound on</label>
      </div>` : ''}`;
    $('#soundPick').onchange = e => { pick = e.target.value.trim(); hint(); };
    $('#addSound').onclick = () => { pick = $('#soundPick').value.trim(); tool = tool === 'place' || !pick ? 'select' : 'place'; if (!pick) S().toast('Pick a sound first.', true); render(); hint(); };
    box.querySelectorAll('[data-sound-id]').forEach(b => b.onclick = () => focus(b.dataset.soundId));
    box.querySelectorAll('[data-sound-remove]').forEach(b => b.onclick = () => remove(b.dataset.soundRemove));
    if (s) {
      $('#soundName').onchange = e => set(s.id, {name: e.target.value || nameOf(s.sound) || s.name});
      $('#soundWhich').onchange = e => { const v = e.target.value.trim(); if (v) set(s.id, {sound: v, ...(s.name === nameOf(s.sound) && nameOf(v) ? {name: nameOf(v)} : {})}); };
      $('#soundRadius').onchange = e => set(s.id, {radius: num(e.target.value, 5, 1000, s.radius)});
      $('#soundVolume').oninput = e => { e.target.nextElementSibling.textContent = e.target.value + '%'; };
      $('#soundVolume').onchange = e => set(s.id, {volume: Number(e.target.value) / 100});
      $('#soundOn').onchange = e => set(s.id, {on: e.target.checked});
    }
  }
  function focus(id) {
    const s = list().find(v => v.id === id); if (!s) return;
    if (!active()) S().switchMode('sounds');
    tool = 'select'; S().selected = id; render(); hint(); S().centerOn?.(s);
  }
  function select(id) { focus(id); }
  function hint() { if (active()) $('#canvasHint').textContent = tool === 'place' ? 'Click to place the sound' : 'Click a sound to select it; drag it to move, drag its ring\'s handle to change its reach.'; }

  // The selected sound's radius handle: on its circle, to the right.
  const handleOf = s => ({x: s.x + ftPx(s.radius), y: s.y});
  function hit(q) {
    const r = 12 / S().zoom, s = selected();
    if (s && Math.hypot(handleOf(s).x - q.x, handleOf(s).y - q.y) < r) return {s, radius: true};
    let best = null, d = r;
    for (const v of list()) { const e = Math.hypot(v.x - q.x, v.y - q.y); if (e < d) { best = v; d = e; } }
    return best ? {s: best} : null;
  }
  function pointerDown(e) {
    if (!active() || e.button !== 0 || S().tool === 'pan') return false;
    const q = S().point(e), found = hit(q);
    if (found) {
      S().selected = found.s.id;
      drag = {id: found.s.id, radius: !!found.radius, dx: q.x - found.s.x, dy: q.y - found.s.y, moved: false};
      $('#mapCanvas').setPointerCapture?.(e.pointerId); render(); S().draw(); return true;
    }
    if (tool === 'place' && pick) { tool = 'select'; add({sound: pick, x: S().snap(q.x, 'x'), y: S().snap(q.y, 'y')}); hint(); }
    else { S().selected = null; render(); S().draw(); }
    return true;
  }
  function pointerMove(e) {
    if (!drag) return false;
    const q = S().point(e), s = list().find(v => v.id === drag.id);
    if (!s) return true;
    if (!drag.moved) { S().snapshot(); drag.moved = true; }
    if (drag.radius) {
      const ft = Math.hypot(q.x - s.x, q.y - s.y) / ftPx(1);
      s.radius = Math.round(num(ft, 5, 1000, s.radius) / 5) * 5 || 5;
    } else { s.x = Math.round(q.x - drag.dx); s.y = Math.round(q.y - drag.dy); }
    S().draw();
    return true;
  }
  function pointerUp() {
    if (!drag) return false;
    const s = list().find(v => v.id === drag.id);
    if (s && drag.moved) { if (!drag.radius) { s.x = Math.round(S().snap(s.x, 'x')); s.y = Math.round(S().snap(s.y, 'y')); } S().save(); S().draw(); }
    drag = null; render(); return true;
  }
  function keyDown(e) {
    if (!active()) return false;
    if (e.key === 'Escape' && tool === 'place') { tool = 'select'; render(); hint(); return true; }
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return false;
    if ((e.key === 'Delete' || e.key === 'Backspace') && selected()) { e.preventDefault(); return remove(S().selected); }
    return false;
  }
  // Each sound: a speaker marker and its reach (a dashed ring); the selected one's ring has its handle.
  function draw(ctx, zoom) {
    const items = S().project.sounds || [];
    if (!items.length) return;
    const on = active();
    ctx.save();
    for (const s of items) {
      const chosen = on && s.id === S().selected, reach = ftPx(s.radius), off = s.on === false;
      ctx.globalAlpha = on ? (off ? 0.5 : 1) : 0.45;
      ctx.beginPath(); ctx.arc(s.x, s.y, reach, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(79,195,247,0.07)'; ctx.fill();
      ctx.setLineDash([8 / zoom, 6 / zoom]); ctx.lineWidth = (chosen ? 2.5 : 1.5) / zoom; ctx.strokeStyle = chosen ? '#ffd25e' : COLOR; ctx.stroke();
      ctx.setLineDash([]);
      const r = (chosen ? 10 : 8) / zoom;
      ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2); ctx.fillStyle = off ? '#263139' : COLOR; ctx.fill();
      ctx.lineWidth = 2 / zoom; ctx.strokeStyle = chosen ? '#ffd25e' : '#0d1a22'; ctx.stroke();
      // A speaker in the marker.
      ctx.beginPath(); ctx.fillStyle = '#0d1a22';
      ctx.moveTo(s.x - r * 0.55, s.y - r * 0.25); ctx.lineTo(s.x - r * 0.2, s.y - r * 0.25); ctx.lineTo(s.x + r * 0.2, s.y - r * 0.6);
      ctx.lineTo(s.x + r * 0.2, s.y + r * 0.6); ctx.lineTo(s.x - r * 0.2, s.y + r * 0.25); ctx.lineTo(s.x - r * 0.55, s.y + r * 0.25); ctx.closePath(); ctx.fill();
      if (on) {
        ctx.font = `${Math.max(11, 13 / zoom)}px sans-serif`; ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3 / zoom;
        ctx.strokeText(s.name, s.x + r + 4 / zoom, s.y - r); ctx.fillText(s.name, s.x + r + 4 / zoom, s.y - r);
      }
      if (chosen) {
        const h = handleOf(s), k = 6 / zoom;
        ctx.fillStyle = '#ffd25e'; ctx.strokeStyle = '#0d1a22'; ctx.lineWidth = 1.5 / zoom;
        ctx.fillRect(h.x - k, h.y - k, 2 * k, 2 * k); ctx.strokeRect(h.x - k, h.y - k, 2 * k, 2 * k);
      }
    }
    ctx.restore();
  }
  function modeChanged(mode) { tool = 'select'; drag = null; if (mode === 'sounds') { render(); hint(); } }
  return {normalize, add, set, remove, select, find, load, render, pointerDown, pointerMove, pointerUp, keyDown, draw, modeChanged};
})();
