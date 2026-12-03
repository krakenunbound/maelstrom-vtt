/* MCP adapters call the same edit and local-library commands as the visible controls. */
(() => {
  'use strict';
  const beta = () => window.KrakenBeta02;
  function requiredText(value, field) {
    if (typeof value !== 'string' || !value.trim()) throw Error('Supply ' + field + '.');
    return value.trim();
  }
  function selection({operation = 'inspect', ids, locked}) {
    if (operation === 'focus_light') {
      const id = ids?.[0];
      if (ids?.length !== 1 || !window.KrakenStudio.project.lights.some(light => light.id === id))
        throw Error('Supply one light ID from the current floor.');
      window.KrakenLighting.focus(id, true);
      return {focused: id};
    }
    const tools = beta();
    if (!['inspect','select','group','ungroup','duplicate','lock','align'].includes(operation)) throw Error('Unknown selection operation.');
    if (operation === 'lock' && typeof locked !== 'boolean') throw Error('Supply locked as true or false.');
    if (operation === 'select' && !Array.isArray(ids)) throw Error('Supply IDs to select. Use [] to clear the selection.');
    if (ids !== undefined) tools.setSelection(ids);
    const items = tools.selectionInfo().items;
    if (operation === 'group' && items.length < 2) throw Error('Select at least two elements to group.');
    if (!['select','inspect'].includes(operation) && !items.length) throw Error('Select at least one map element.');
    switch (operation) {
      case 'group': tools.group(); break;
      case 'ungroup': tools.ungroup(); break;
      case 'duplicate': tools.duplicate(); break;
      case 'lock': tools.setLocked(locked); break;
      case 'align': if (!tools.align()) throw Error('Select at least two unlocked items or groups to align.'); break;
    }
    return tools.selectionInfo();
  }
  function assembly({operation = 'list', ids, name, index}) {
    const tools = beta();
    if (operation === 'list') return {assemblies:tools.assemblies()};
    if (operation === 'save') {
      const title = requiredText(name, 'an assembly name');
      if (ids !== undefined) tools.setSelection(ids);
      const saved = tools.storeAssembly(title);
      return tools.assemblies()[saved];
    }
    if (operation !== 'place') throw Error('Unknown assembly operation.');
    if (!Number.isInteger(index) || index < 0) throw Error('Supply an assembly index from the list.');
    tools.placeAssembly(index);
    return tools.selectionInfo();
  }
  function favorites({operation = 'list', id}) {
    if (operation !== 'list') {
      if (!['add','remove'].includes(operation)) throw Error('Unknown favorites operation.');
      id = requiredText(id, 'an artwork ID');
      if (operation === 'add' && !window.KrakenStudio.assets.some(a => a.id === id)) throw Error('Load this artwork into the editor library first.');
      beta().setFavorite(id, operation === 'add');
    }
    return {ids:beta().favorites()};
  }
  async function shelf_collection({operation = 'list', name, id}) {
    const shelf = window.KrakenShelf;
    if (operation === 'list') return {collections:shelf.collections()};
    if (!['add','remove'].includes(operation)) throw Error('Unknown collection operation.');
    const collection = requiredText(name, 'a collection name');
    id = requiredText(id, 'an artwork ID');
    if (operation === 'add' && !await shelf.hasAsset(id)) throw Error('Unknown shelf artwork: ' + id);
    return shelf.setMembership(collection, id, operation === 'add');
  }
  window.MaelstromLibraryActions = {selection, assembly, favorites, shelf_collection};
})();

