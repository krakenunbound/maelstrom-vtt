/* MCP room tools use the same prepared artwork and undo transactions as pointer edits. */
window.MaelstromRoomActions = (() => {
  'use strict';
  const studio = () => window.KrakenStudio;
  function point(value, name) {
    if (!Array.isArray(value) || value.length !== 2 || !value.every(Number.isFinite))
      throw Error(name + ' must be [x, y] in grid squares.');
    // Squares along the map's grid, its offset and cell height too (agent-grid.js).
    return window.KrakenAgentGrid.toPx(studio().project, value[0], value[1]);
  }
  function asset(id, field) {
    const found = studio().assets.find(a => a.id === id);
    if (!found) throw Error('Choose a registered library asset ID for ' + field + '.');
    return found;
  }
  function options(args) {
    const angle = args.angle ?? 0;
    if (!Number.isFinite(angle)) throw Error('Angle must be a number of degrees.');
    return {floor:asset(args.floor, 'floor').id, angle, wall:'', door:false, doorArt:''};
  }
  function build_room(args) {
    const rooms = window.KrakenRooms, settings = options(args);
    const shape = args.shape ?? 'rectangle', perimeter = args.perimeter ?? 'los';
    if (!['los','open','art'].includes(perimeter)) throw Error('Unknown room perimeter.');
    if (perimeter === 'art') {
      const wall = asset(args.wallArt, 'wallArt');
      if (!window.KrakenWallArt.isWallArt(wall) || window.KrakenWallArt.isPath(wall)) throw Error('Choose a wall strip for the perimeter.');
      settings.wall = wall.id;
    } else {
      if (args.wallArt != null) throw Error('Set perimeter to art when using wallArt.');
      if (perimeter === 'open') settings.wall = 'none';
    }
    settings.door = args.door ?? (perimeter !== 'open');
    if (typeof settings.door !== 'boolean' || (settings.door && perimeter === 'open')) throw Error('An open floor cannot have a perimeter door.');
    if (args.doorArt != null) {
      if (!settings.door) throw Error('Enable the perimeter door to use doorArt.');
      settings.doorArt = asset(args.doorArt, 'doorArt').id;
    }
    let points;
    if (shape === 'polygon') {
      if (!Array.isArray(args.points) || args.points.length < 3 || args.points.length > 96)
        throw Error('A polygon room requires 3 to 96 corners.');
      if (settings.angle) throw Error('Supply rotated corners for a polygon room.');
      points = args.points.map(p => point(p, 'points'));
    } else {
      const preset = {rectangle:'box', ellipse:'ellipse', hexagon:'hex'}[shape];
      if (!preset) throw Error('Unknown room shape.');
      points = rooms.outline({shape:preset, start:point(args.from, 'from'), end:point(args.to, 'to')}, settings);
    }
    return rooms.build(points, null, settings);
  }
  function fill_room(args) {
    const rooms = window.KrakenRooms;
    const enclosure = window.KrakenRoomGeometry.enclosure(rooms.boundaries(studio().project), point(args.at, 'at'));
    if (!enclosure) throw Error('No enclosed floor here. Connect the wall ends or use Join existing crossings.');
    return rooms.build(enclosure.loops[0], enclosure, options(args));
  }
  function cut_opening(args) {
    if (!['door','window','bars','breach'].includes(args.kind)) throw Error('Unknown wall opening kind.');
    return window.KrakenOpenings.cut(point(args.from,'from'), point(args.to,'to'), args.kind,
      args.art == null ? null : asset(args.art, 'art'));
  }
  return {build_room, fill_room, cut_opening,
    reshape_wall: args => window.KrakenReshape.editEdge('reshape', point(args.from,'from'), point(args.to,'to')),
    slide_opening: args => window.KrakenReshape.editEdge('slide', point(args.from,'from'), point(args.to,'to')),
    mount_fixture: args => window.KrakenReshape.attachById(args.id, args.anchor == null ? null : point(args.anchor,'anchor'), point(args.at,'at')),
  };
})();
