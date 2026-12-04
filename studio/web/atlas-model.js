/* The active floor and encounter state always occupy the ordinary project fields.
 * Other floors hold their base scene. Each state stores only its changes to that base. */
((root, factory) => {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.KrakenAtlasModel = api;
})(globalThis, () => {
  'use strict';
  const lists = ['objects','walls','lights','effects','regions','sounds','layers','rehearsals'];
  const settings = ['ambient','darkness','background','groups','activeLayer','peek','layout',
    'fgSource','fgKept','fgImage','fgOrigin','fgGrid','fgConverted','fgHolders','fgUnreadableArt'];
  const clone = structuredClone;
  const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  function scene(p) {
    const out = {};
    for (const k of [...lists,...settings]) if (Object.hasOwn(p,k)) out[k] = clone(p[k]);
    return out;
  }
  function properties(before, after, keys) {
    const set = {}, unset = [];
    for (const key of keys) {
      if (['__proto__','constructor','prototype'].includes(key) || equal(before[key],after[key])) continue;
      if (Object.hasOwn(after,key)) set[key] = clone(after[key]);
      else unset.push(key);
    }
    return {set,unset};
  }
  function applyProps(obj, delta) {
    for (const [k,v] of Object.entries(delta.set)) if (!['__proto__','constructor','prototype'].includes(k)) obj[k] = clone(v);
    for (const k of delta.unset) delete obj[k];
  }
  function diff(base, active) {
    const patch = {settings: properties(base,active,settings), lists: {}};
    for (const k of lists) {
      const a = base[k] || [], b = active[k] || [];
      if (equal(a,b)) continue;
      const old = new Map(a.map(o => [o.id,o])), ids = new Set(b.map(o => o.id));
      const removed = a.filter(o => !ids.has(o.id)).map(o => o.id);
      const added = [], edits = [];
      for (const item of b) {
        const prev = old.get(item.id);
        if (!prev) added.push(clone(item));
        else {
          const delta = properties(prev,item,new Set([...Object.keys(prev),...Object.keys(item)]));
          if (Object.keys(delta.set).length || delta.unset.length) edits.push({id:item.id,...delta});
        }
      }
      const order = b.map(o=>o.id);
      const defaultOrder = a.filter(o=>ids.has(o.id)).concat(added).map(o=>o.id);
      patch.lists[k] = {added,removed,edits,...(equal(defaultOrder,order) ? {} : {order})};
    }
    return patch;
  }
  function materialize(base, patch) {
    const out = scene(base);
    if (!patch) return out;
    applyProps(out,patch.settings);
    for (const k of lists) {
      const d = patch.lists[k];
      if (!d) continue;
      const byId = new Map((out[k] || []).map(o=>[o.id,o]));
      d.removed.forEach(id=>byId.delete(id));
      for (const e of d.edits) if (byId.has(e.id)) applyProps(byId.get(e.id),e);
      for (const o of d.added) byId.set(o.id,clone(o));
      const items = [];
      for (const id of d.order || []) if (byId.has(id)) { items.push(byId.get(id)); byId.delete(id); }
      out[k] = items.concat([...byId.values()]);
    }
    return out;
  }
  function ensure(p) {
    p.atlas ??= {active:'ground',levels:[{id:'ground',name:'Ground floor',elevation:0,states:[]}],stairs:[]};
    return p.atlas;
  }
  function validate(atlas) {
    const record = v => v && typeof v === 'object' && !Array.isArray(v);
    const named = v => record(v) && typeof v.id === 'string' && v.id && typeof v.name === 'string';
    const unique = rows => Array.isArray(rows) && rows.every(named) &&
      new Set(rows.map(v=>v.id)).size === rows.length;
    const strings = v => Array.isArray(v) && v.every(k=>typeof k === 'string');
    const props = v => record(v) && record(v.set) && strings(v.unset);
    function validState(state) {
      const p = state.patch;
      if (p == null) return true;
      if (!props(p.settings) || !record(p.lists)) return false;
      return Object.entries(p.lists).every(([key,d])=>lists.includes(key) && record(d) &&
        strings(d.removed) && (d.order == null || strings(d.order)) &&
        Array.isArray(d.added) && d.added.every(o=>record(o) && typeof o.id === 'string') &&
        Array.isArray(d.edits) && d.edits.every(e=>props(e) && typeof e.id === 'string'));
    }
    if (!record(atlas) || !unique(atlas.levels) || !atlas.levels.some(l=>l.id===atlas.active))
      throw Error('The project has an invalid floor list.');
    const ids = new Set(atlas.levels.map(l=>l.id));
    for (const l of atlas.levels) {
      if (!Number.isFinite(l.elevation) || !unique(l.states) || !l.states.every(validState) ||
          (l.state && !l.states.some(s=>s.id===l.state)) ||
          ((l.id!==atlas.active || l.state) && !record(l.base)) ||
          (l.base && !lists.every(k=>l.base[k]==null || Array.isArray(l.base[k]))))
        throw Error('Invalid floor or encounter state in '+l.name+'.');
    }
    const landing = end=>record(end) && ids.has(end.level) && Number.isFinite(end.x) && Number.isFinite(end.y);
    if (!Array.isArray(atlas.stairs) || !atlas.stairs.every(s=>record(s) && typeof s.id==='string' &&
        landing(s.a) && landing(s.b) && s.a.level!==s.b.level))
      throw Error('A staircase has an invalid landing.');
  }
  function current(p) { return p.atlas?.levels.find(l=>l.id===p.atlas.active); }
  function saveView(p) {
    const level = current(p);
    if (level.state) level.states.find(s=>s.id===level.state).patch = diff(level.base,p);
    else level.base = scene(p);
  }
  function switchView(p,id,stateId) {
    const atlas = ensure(p), dest = atlas.levels.find(l=>l.id===id);
    if (!dest) throw Error('Floor could not be found.');
    const state = stateId && dest.states.find(s=>s.id===stateId);
    if (stateId && !state) throw Error('Encounter state could not be found.');
    saveView(p);
    const view = materialize(dest.base || {},state?.patch);
    for (const key of [...lists,...settings]) delete p[key];
    Object.assign(p,view);
    atlas.active = id;
    dest.state = state?.id || null;
    if (!state) delete dest.base;
  }
  function sceneName(p) {
    const level = current(p);
    if (!level) return p.name;
    const state = level.states.find(s=>s.id===level.state);
    return [p.name,level.name,state?.name].filter(Boolean).join(' · ');
  }
  function exportScenes(project) {
    if (!project.atlas) return [clone(project)];
    const copy=clone(project), atlas=copy.atlas;
    saveView(copy);
    delete copy.atlas;
    for (const key of [...lists,...settings]) delete copy[key];
    return atlas.levels.flatMap(level=>[null,...level.states].map(state=>{
      const result={...copy,...materialize(level.base,state?.patch),
        name:[project.name,level.name,state?.name].filter(Boolean).join(' · '),
        atlasView:{level:level.id,levelName:level.name,elevation:level.elevation,state:state?.id||null,stateName:state?.name||'',stairs:atlas.stairs}};
      return result;
    }));
  }
  return {lists,scene,diff,materialize,ensure,validate,current,switchView,sceneName,exportScenes};
});
