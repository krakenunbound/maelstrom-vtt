/* Room boundaries and transforms use world pixels, including the editable wall paths. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.KrakenRoomGeometry = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const area = p => p.reduce((sum, a, i) => {
    const b = p[(i + 1) % p.length];
    return sum + a.x * b.y - b.x * a.y;
  }, 0) / 2;

  function contains(poly, point) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[j], b = poly[i];
      if ((a.y > point.y) !== (b.y > point.y) &&
          point.x < a.x + (b.x - a.x) * (point.y - a.y) / (b.y - a.y)) inside = !inside;
    }
    return inside;
  }

  // Walk both sides of each joined edge. Turning to the previous edge in angular
  // order follows the face on that side through corners, spurs and T junctions.
  function enclosure(walls, point) {
    const nodes = new Map(), edges = [];
    function node(x, y) {
      const key = Math.round(x * 1e5) + ',' + Math.round(y * 1e5);
      if (!nodes.has(key)) nodes.set(key, {x, y, neighbors: new Map(), outgoing: []});
      return nodes.get(key);
    }
    function link(a, b, groupId) {
      if (a === b || a.neighbors.has(b)) return;
      const ab = {a, b, groupId}, ba = {a: b, b: a, groupId};
      ab.twin = ba; ba.twin = ab;
      edges.push(ab, ba);
      a.neighbors.set(b, ab); b.neighbors.set(a, ba);
      a.outgoing.push(ab); b.outgoing.push(ba);
    }
    for (const wall of walls) {
      if (wall.flags?.some(f => ['terrain', 'pit', 'shadow'].includes(f))) continue;
      const pts = wall.points || [wall.x1, wall.y1, wall.x2, wall.y2];
      let first, last;
      for (let i = 0; i < pts.length; i += 2) {
        const n = node(pts[i], pts[i + 1]);
        if (last) link(last, n, wall.groupId); else first = n;
        last = n;
      }
      if (wall.flags?.includes('closed') && pts.length >= 6) link(last, first, wall.groupId);
    }
    for (const n of nodes.values()) {
      n.outgoing.sort((e, f) => Math.atan2(e.b.y - n.y, e.b.x - n.x) - Math.atan2(f.b.y - n.y, f.b.x - n.x));
      n.outgoing.forEach((e, i, list) => { e.twin.next = list[(i + list.length - 1) % list.length]; });
    }
    const faces = [];
    for (const start of edges) {
      if (start.visited) continue;
      const ring = [], groups = new Set();
      let e = start;
      do {
        ring.push(e.a);
        groups.add(e.groupId);
        e.visited = true;
        e = e.next;
      } while (e !== start);
      const signedArea = area(ring);
      if (Math.abs(signedArea) >= 1) faces.push({ring, signedArea, groups});
    }
    const outer = faces.filter(f => f.signedArea > 0 && contains(f.ring, point)).sort((a, b) => a.signedArea - b.signedArea)[0];
    if (!outer) return null;
    const boundaryNodes = new Set(outer.ring);
    const islands = faces.filter(f => f.signedArea < 0 && -f.signedArea < outer.signedArea &&
      !f.ring.some(n => boundaryNodes.has(n)) && contains(outer.ring, f.ring[0])).sort((a, b) => a.signedArea - b.signedArea);
    const holes = [];
    for (const island of islands) if (!holes.some(h => contains(h.ring, island.ring[0]))) holes.push(island);
    const bounds = [outer, ...holes], groups = new Set(bounds.flatMap(f => [...f.groups]));
    return {loops: bounds.map(f => f.ring.map(({x, y}) => ({x, y}))), groupId: groups.size === 1 ? [...groups][0] : null};
  }

  function transformPart(item, from, to, scale = 1, degrees = 0) {
    const radians = degrees * Math.PI / 180, c = Math.cos(radians), s = Math.sin(radians);
    function point(x, y) {
      const dx = (x - from.x) * scale, dy = (y - from.y) * scale;
      return {x: to.x + dx * c - dy * s, y: to.y + dx * s + dy * c};
    }
    function path(points) {
      const result = [];
      for (let i = 0; i < points.length; i += 2) {
        const q = point(points[i], points[i + 1]);
        result.push(q.x, q.y);
      }
      return result;
    }
    if (Array.isArray(item.points)) item.points = path(item.points);
    else if ('x1' in item) {
      [item.x1, item.y1, item.x2, item.y2] = path([item.x1, item.y1, item.x2, item.y2]);
    } else {
      const center = point(item.x + (item.width || 0) / 2, item.y + (item.height || 0) / 2);
      if (item.width) {
        item.width *= scale; item.height *= scale;
        if (degrees) item.rotation = (item.rotation || 0) + degrees;
      }
      item.x = center.x - (item.width || 0) / 2;
      item.y = center.y - (item.height || 0) / 2;
      if (item.wallPath?.points) {
        item.wallPath = {...item.wallPath, points: path(item.wallPath.points)};
        if (item.wallPath.scale) item.wallPath.scale *= scale;
      }
    }
    return item;
  }

  function editRoomProperty(project, target, key, value) {
    if (!target.groupId || !['x', 'y', 'width', 'height', 'rotation'].includes(key) || !Number.isFinite(value)) return false;
    const objects = project.objects.filter(o => o.groupId === target.groupId);
    if (!objects.includes(target) || !objects.some(o => o.floor || o.wallPath)) return false;
    const center = {x: target.x + target.width / 2, y: target.y + target.height / 2}, to = {...center};
    const scale = ['width', 'height'].includes(key) ? value / target[key] : 1;
    if (scale <= 0) throw Error('Room dimensions must be positive.');
    const degrees = key === 'rotation' ? value - (target.rotation || 0) : 0;
    if (key === 'x' || key === 'y') to[key] += value - target[key];
    const walls = project.walls.filter(w => w.groupId === target.groupId);
    for (const part of [...objects, ...walls]) transformPart(part, center, to, scale, degrees);
    return true;
  }
  const enclosureLoops = (walls, point) => enclosure(walls, point)?.loops || [];
  return {enclosure, enclosureLoops, transformPart, editRoomProperty};
});
