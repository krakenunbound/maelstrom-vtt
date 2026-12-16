'use strict';
// AoE Effects descriptors. Only continuous, roll-time filters belong here.
// Unknown or stateful descriptors must not silently become unfiltered bonuses.
const factions = new Set(['friend','foe','neutral','none']);
const aliases = {allies:'ally', friendly:'ally', enemies:'enemy', hostile:'enemy', noself:'!self'};
const sizes = new Set('fine diminutive tiny small medium large huge gargantuan colossal'.split(' '));
const types = new Set('aberration animal construct dragon elemental fey giant humanoid ooze outsider plant undead vermin'.split(' '));
const alignments = {lg:'lawful good',ng:'neutral good',cg:'chaotic good',ln:'lawful neutral',n:'neutral',tn:'true neutral',cn:'chaotic neutral',le:'lawful evil',ne:'neutral evil',ce:'chaotic evil'};
function recordMatch(data,key) {
  if (!data) return null;
  const text = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (sizes.has(key)) {
    const size = text(data.size);
    return sizes.has(size) ? size === key : null;
  }
  if (['lawful','chaotic','good','evil'].includes(key)) {
    const raw = text(data.alignment);
    const alignment = Object.hasOwn(alignments,raw) ? alignments[raw] : raw;
    return Object.values(alignments).includes(alignment) ? alignment.split(' ').includes(key) : null;
  }
  if (types.has(key)) {
    const type = text(data.creaturetype) || text(data.type);
    const words = type.split(/[^a-z]+/);
    return words.some(word => types.has(word)) ? words.includes(key) : null;
  }
  return null;
}

function matches(actor, entry, descriptor, range) {
  const name = Object.hasOwn(aliases,descriptor) ? aliases[descriptor] : descriptor;
  const invert = name.startsWith('!');
  const key = invert ? name.slice(1) : name;
  let match;
  if (key === 'self') match = actor.id === entry.id;
  else if (key === 'ally' || key === 'enemy') {
    if (!factions.has(actor.faction) || !factions.has(entry.faction)) return false;
    match = (actor.faction === entry.faction) === (key === 'ally');
  } else if (factions.has(key) && factions.has(entry.faction)) match = entry.faction === key;
  else {
    match = recordMatch(range.auraData?.(entry), key);
    if (match === null) return false;
  }
  return match !== invert;
}

function parseShape(text) {
  const [kind, ...args] = text.split('|');
  const limits = {cube:0, '3drect':4, cylinder:3, cone:2};
  if (!Object.hasOwn(limits,kind) || args.length > limits[kind]) return null;
  const startsAtBase = kind === '3drect' && args[0]?.startsWith('*');
  if (startsAtBase) args[0] = args[0].slice(1);
  if (args.some(value => !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) || !Number.isFinite(Number(value)))) return null;
  const params = args.map(Number);
  if (kind === 'cone' && ((params[1] ?? 0) < 0 || params[1] > 180)) return null;
  if (kind === '3drect' && (params[0] < 0 || (params[1] ?? 0) > (params[2] ?? 0))) return null;
  if (kind === 'cylinder' && ((params[0] ?? 0) > (params[1] ?? 0) || params[2] < 0)) return null;
  return {kind, params, startsAtBase};
}

// Center-based targeting in scene units. MVTT faces clockwise from north,
// while explicit package angles run counterclockwise from east.
function inside({kind,params,startsAtBase}, size, point, geometry) {
  const {x,y,z,facing,sourceExtra,targetExtra} = geometry;
  const pad = targetExtra + (point || kind === 'cube' ? 0 : sourceExtra);
  const epsilon = 1e-8;
  if (kind === 'sphere') return Math.hypot(x,y,z) <= size + pad + epsilon;
  if (kind === 'cylinder') {
    const [low=0,high=0,other=0] = params;
    const distance = Math.hypot(x,y);
    return z >= low && z <= high && distance <= Math.max(size,other) + pad + epsilon &&
      (!other || distance + targetExtra > Math.min(size,other) + (point ? 0 : sourceExtra) + epsilon);
  }
  const orientation = kind === 'cube' ? 0 : (kind === 'cone' ? params[0] : params[3]) ?? (90-facing);
  const radians = orientation * Math.PI / 180;
  const along = x*Math.cos(radians) - y*Math.sin(radians);
  const across = x*Math.sin(radians) + y*Math.cos(radians);
  if (kind === 'cone') {
    const distance = Math.hypot(x,y,z);
    const half = (params[1] || 26.5) * Math.PI / 180;
    return distance <= size + pad + epsilon && along + epsilon >= distance*Math.cos(half);
  }
  const [width,low=0,high=0] = params;
  const center = startsAtBase ? size/2 + (point ? 0 : sourceExtra) : 0;
  return z >= low && z <= high && Math.abs(along-center) <= size/2 + pad + epsilon &&
    Math.abs(across) <= (width || size)/2 + (startsAtBase ? targetExtra : pad) + epsilon;
}

function eligible(actor,entry,size,descriptors,range) {
  if (!Number.isFinite(size) || size <= 0) return false;
  let shape;
  const point = descriptors.includes('point');
  for (const flag of descriptors) {
    if (['all','passive','point'].includes(flag) || matches(actor,entry,flag,range)) continue;
    if (shape || !(shape = parseShape(flag))) return false;
  }
  if (!shape && !point) {
    if (actor.id === entry.id) return true;
    const d = range(actor,entry);
    return Number.isFinite(d) && d >= 0 && d <= size;
  }
  const geometry = range.geometry?.(actor,entry);
  return !!geometry && inside(shape || {kind:'sphere'}, size, point, geometry);
}
module.exports = {eligible};
