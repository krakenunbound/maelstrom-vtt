import * as THREE from "three";
import * as CANNON from "cannon-es";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type DiceKind = "d4" | "d6" | "d8" | "d10" | "d12" | "d20" | "d100";
type Face = number[];
export type ShapeData = { vertices: THREE.Vector3[]; faces: Face[]; values: string[]; radius: number };
type FaceGroup = { normal: THREE.Vector3; center: THREE.Vector3; right: THREE.Vector3; up: THREE.Vector3; edges: { a: THREE.Vector3; b: THREE.Vector3 }[] };

const UP = new THREE.Vector3(0, 1, 0);

function orientFaces(vertices: THREE.Vector3[], faces: Face[]) {
  faces.forEach((face) => {
    const [a, b, c] = face.map((index) => vertices[index]);
    const normal = new THREE.Vector3().crossVectors(new THREE.Vector3().subVectors(b, a), new THREE.Vector3().subVectors(c, a));
    const center = face.reduce((sum, index) => sum.add(vertices[index]), new THREE.Vector3()).multiplyScalar(1 / face.length);
    if (normal.dot(center) < 0) face.reverse();
  });
}

function geometryShape(geometry: THREE.BufferGeometry, values: string[], radius: number): ShapeData {
  const source = geometry.index ? geometry.toNonIndexed() : geometry;
  const position = source.getAttribute("position");
  const vertices: THREE.Vector3[] = [];
  const faces: Face[] = [];
  for (let i = 0; i < position.count; i += 3) {
    const face: Face = [];
    for (let j = 0; j < 3; j++) {
      const vertex = new THREE.Vector3().fromBufferAttribute(position, i + j);
      let index = vertices.findIndex((candidate) => candidate.distanceToSquared(vertex) < 0.000001);
      if (index < 0) {
        index = vertices.length;
        vertices.push(vertex);
      }
      face.push(index);
    }
    faces.push(face);
  }
  return { vertices, faces, values, radius };
}

function cubeShape(): ShapeData {
  const vertices = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => new THREE.Vector3(x, y, z).multiplyScalar(0.46))));
  const faces = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];
  orientFaces(vertices, faces);
  return { vertices, faces, values: ["1", "6", "2", "5", "3", "4"], radius: 0.74 };
}

// A true pentagonal trapezohedron: two poles and an alternating, offset ten-point equator.
function d10Shape(percentile = false): ShapeData {
  const vertices = [new THREE.Vector3(0, 0.76, 0), new THREE.Vector3(0, -0.76, 0)];
  const half = Math.PI / 5;
  const equator = (0.76 * (1 - Math.cos(half))) / (1 + Math.cos(half));
  for (let i = 0; i < 10; i++) {
    const angle = (i * Math.PI * 2) / 10 + Math.PI / 10;
    vertices.push(new THREE.Vector3(Math.cos(angle) * 0.62, i % 2 ? -equator : equator, Math.sin(angle) * 0.62));
  }
  const faces: Face[] = [];
  for (let i = 0; i < 5; i++) {
    const a = 2 + i * 2;
    const b = 2 + ((i * 2 + 1) % 10);
    const c = 2 + ((i * 2 + 2) % 10);
    const d = 2 + ((i * 2 + 3) % 10);
    faces.push([0, a, b, c]);
    faces.push([1, b, c, d]);
  }
  orientFaces(vertices, faces);
  return { vertices, faces, values: percentile ? ["00", "10", "20", "30", "40", "50", "60", "70", "80", "90"] : ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"], radius: 0.82 };
}

// The tens die of a percentile pair is its own kind here, for its labels.
export type ShapeKind = DiceKind | "d100tens";

function makeShape(kind: ShapeKind): ShapeData {
  if (kind === "d6") return cubeShape();
  if (kind === "d10" || kind === "d100") return d10Shape();
  if (kind === "d100tens") return d10Shape(true);
  const config = {
    d4: [new THREE.TetrahedronGeometry(0.7), ["1", "2", "3", "4"], 0.78],
    d8: [new THREE.OctahedronGeometry(0.74), ["1", "2", "3", "4", "5", "6", "7", "8"], 0.78],
    d12: [new THREE.DodecahedronGeometry(0.73), Array.from({ length: 12 }, (_, i) => `${i + 1}`), 0.82],
    d20: [new THREE.IcosahedronGeometry(0.76), Array.from({ length: 20 }, (_, i) => `${i + 1}`), 0.84],
  }[kind] as [THREE.BufferGeometry, string[], number];
  return geometryShape(config[0], config[1], config[2]);
}

function makeFaces(shape: ShapeData): FaceGroup[] {
  type Edge = { a: THREE.Vector3; b: THREE.Vector3; count: number };
  const groups: { normal: THREE.Vector3; center: THREE.Vector3; triangles: number; edges: Map<string, Edge> }[] = [];
  shape.faces.forEach((face) => {
    const [a, b, c] = face.map((index) => shape.vertices[index]);
    const normal = new THREE.Vector3().crossVectors(new THREE.Vector3().subVectors(b, a), new THREE.Vector3().subVectors(c, a)).normalize();
    const center = face.reduce((sum, index) => sum.add(shape.vertices[index]), new THREE.Vector3()).multiplyScalar(1 / face.length);
    const group = groups.find((candidate) => candidate.normal.dot(normal) > 0.995);
    const target = group ?? { normal, center: new THREE.Vector3(), triangles: 0, edges: new Map<string, Edge>() };
    target.center.add(center);
    target.triangles++;
    face.forEach((start, index) => {
      const end = face[(index + 1) % face.length];
      const key = start < end ? `${start}:${end}` : `${end}:${start}`;
      const edge = target.edges.get(key);
      if (edge) edge.count++;
      else target.edges.set(key, { a: shape.vertices[start], b: shape.vertices[end], count: 1 });
    });
    if (!group) groups.push(target);
  });
  return groups.map((group) => {
    group.center.multiplyScalar(1 / group.triangles);
    const preferred = [UP, new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)]
      .map((axis) => axis.clone().addScaledVector(group.normal, -axis.dot(group.normal)))
      .find((axis) => axis.lengthSq() > 0.08)!
      .normalize();
    const boundary = [...group.edges.values()].filter((edge) => edge.count === 1);
    const height = (edge: Edge) => edge.a.clone().add(edge.b).multiplyScalar(0.5).sub(group.center).dot(preferred);
    const baseline = boundary.reduce((lowest, edge) => (height(edge) < height(lowest) ? edge : lowest));
    const right = new THREE.Vector3().subVectors(baseline.b, baseline.a).normalize();
    const up = new THREE.Vector3().crossVectors(group.normal, right).normalize();
    if (up.dot(preferred) < 0) {
      right.negate();
      up.negate();
    }
    return { normal: group.normal, center: group.center, right, up, edges: [...group.edges.values()] };
  });
}

function visualGeometry(kind: ShapeKind, shape: ShapeData) {
  if (kind === "d6") return new RoundedBoxGeometry(0.92, 0.92, 0.92, 6, 0.11);
  const radius = kind === "d4" ? 0.055 : kind === "d10" || kind === "d100" || kind === "d100tens" ? 0.042 : kind === "d20" ? 0.044 : 0.05;
  const planes = shape.faces.map((face) => {
    const [a, b, c] = face.map((index) => shape.vertices[index]);
    const normal = new THREE.Vector3().crossVectors(new THREE.Vector3().subVectors(b, a), new THREE.Vector3().subVectors(c, a)).normalize();
    const center = face.reduce((sum, index) => sum.add(shape.vertices[index]), new THREE.Vector3()).multiplyScalar(1 / face.length);
    return { normal, distance: normal.dot(center) };
  });
  const inradius = Math.min(...planes.map((plane) => plane.distance));
  const innerScale = Math.max(0.72, 1 - radius / inradius);
  const inner = shape.vertices.map((vertex) => vertex.clone().multiplyScalar(innerScale));
  const positions: number[] = [];
  shape.faces.forEach((face, faceIndex) => {
    const outer = face.map((index) => inner[index].clone().addScaledVector(planes[faceIndex].normal, radius));
    for (let i = 1; i < outer.length - 1; i++) positions.push(...outer[0].toArray(), ...outer[i].toArray(), ...outer[i + 1].toArray());
  });
  const faceGeometry = new THREE.BufferGeometry();
  faceGeometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  faceGeometry.computeVertexNormals();
  const parts: THREE.BufferGeometry[] = [faceGeometry];
  const edges = new Set<string>();
  shape.faces.forEach((face) =>
    face.forEach((start, index) => {
      const end = face[(index + 1) % face.length];
      edges.add(start < end ? `${start}:${end}` : `${end}:${start}`);
    }),
  );
  edges.forEach((key) => {
    const [aIndex, bIndex] = key.split(":").map(Number);
    const start = inner[aIndex];
    const end = inner[bIndex];
    const direction = new THREE.Vector3().subVectors(end, start);
    const edge = new THREE.CylinderGeometry(radius, radius, direction.length(), 12, 1, false).toNonIndexed();
    edge.deleteAttribute("uv");
    edge.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, direction.normalize()));
    edge.translate((start.x + end.x) / 2, (start.y + end.y) / 2, (start.z + end.z) / 2);
    parts.push(edge);
  });
  inner.forEach((vertex) => {
    const cap = new THREE.SphereGeometry(radius, 12, 8).toNonIndexed();
    cap.deleteAttribute("uv");
    cap.translate(vertex.x, vertex.y, vertex.z);
    parts.push(cap);
  });
  const geometry = mergeGeometries(parts, false)!;
  const position = geometry.getAttribute("position");
  const uv: number[] = [];
  for (let i = 0; i < position.count; i++) {
    const vertex = new THREE.Vector3().fromBufferAttribute(position, i).normalize();
    uv.push(0.5 + Math.atan2(vertex.z, vertex.x) / (Math.PI * 2), 0.5 - Math.asin(THREE.MathUtils.clamp(vertex.y, -1, 1)) / Math.PI);
  }
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return geometry;
}

// --- Shared, made once ------------------------------------------------------

type Model = { shape: ShapeData; faces: FaceGroup[]; geometry: THREE.BufferGeometry };
const models = new Map<ShapeKind, Model>();

export function model(kind: ShapeKind): Model {
  let found = models.get(kind);
  if (!found) {
    const shape = makeShape(kind);
    found = { shape, faces: makeFaces(shape), geometry: visualGeometry(kind, shape) };
    models.set(kind, found);
  }
  return found;
}

// A dice pack's picture laid flat on each face at one size (the die's width shows about three quarters of
// the picture), so its pattern reads on every die. The shared geometry wraps the whole die once, as a globe
// map, which suits the painted themes but smears a picture's skulls, scales or runes into a sliver a face.
const PICTURE_SCALE = 0.8;
const pictureGeometries = new Map<ShapeKind, THREE.BufferGeometry>();
export function pictureGeometry(kind: ShapeKind) {
  let found = pictureGeometries.get(kind);
  if (!found) {
    found = model(kind).geometry.clone();
    if (!found.getAttribute("normal")) found.computeVertexNormals();
    const position = found.getAttribute("position");
    const normal = found.getAttribute("normal");
    const uv: number[] = [];
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    const t = new THREE.Vector3();
    const b = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i);
      n.fromBufferAttribute(normal, i).normalize();
      // The face's own plane: two directions across it, the same for every point of a flat face.
      t.crossVectors(Math.abs(n.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), n).normalize();
      b.crossVectors(n, t);
      uv.push(p.dot(t) * PICTURE_SCALE + 0.5, p.dot(b) * PICTURE_SCALE + 0.5);
    }
    found.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    pictureGeometries.set(kind, found);
  }
  return found;
}

// Merge coplanar triangle faces into single convex polygon faces (e.g. a d12's
// 36 triangles become 12 true pentagons) so cannon-es ConvexPolyhedron never
// snags on fake internal diagonal edges.
function mergedPolyFaces(vertices: THREE.Vector3[], faces: Face[]): Face[] {
  const groups: { normal: THREE.Vector3; center: THREE.Vector3; verts: Set<number> }[] = [];
  for (const face of faces) {
    const [a, b, c] = face.map((i) => vertices[i]);
    const normal = new THREE.Vector3().crossVectors(new THREE.Vector3().subVectors(b, a), new THREE.Vector3().subVectors(c, a)).normalize();
    let group = groups.find((g) => g.normal.dot(normal) > 0.995);
    if (!group) {
      group = { normal, center: new THREE.Vector3(), verts: new Set<number>() };
      groups.push(group);
    }
    for (const idx of face) group.verts.add(idx);
  }
  return groups.map((group) => {
    const indices = [...group.verts];
    const center = indices.reduce((sum, idx) => sum.add(vertices[idx]), new THREE.Vector3()).multiplyScalar(1 / indices.length);
    const ref = new THREE.Vector3().subVectors(vertices[indices[0]], center).normalize();
    const tangent = new THREE.Vector3().crossVectors(group.normal, ref).normalize();
    indices.sort((i, j) => {
      const vi = new THREE.Vector3().subVectors(vertices[i], center);
      const vj = new THREE.Vector3().subVectors(vertices[j], center);
      return Math.atan2(vi.dot(tangent), vi.dot(ref)) - Math.atan2(vj.dot(tangent), vj.dot(ref));
    });
    // Ensure outward CCW winding relative to center.
    const [a, b, c] = indices.slice(0, 3).map((idx) => vertices[idx]);
    const n = new THREE.Vector3().crossVectors(new THREE.Vector3().subVectors(b, a), new THREE.Vector3().subVectors(c, a));
    if (n.dot(center) < 0) indices.reverse();
    return indices;
  });
}

// Each body gets its own collider (cannon keeps per-shape world vertices).
export function collider(kind: ShapeKind): CANNON.Shape {
  const { shape, geometry } = model(kind);
  // The size the die is drawn (its bevelled shell), so it touches what it is seen to touch.
  geometry.computeBoundingBox();
  const drawn = geometry.boundingBox!.max.x - geometry.boundingBox!.min.x;
  if (kind === "d6") {
    const half = drawn / 2;
    return new CANNON.Box(new CANNON.Vec3(half, half, half));
  }
  const xs = shape.vertices.map((v) => v.x);
  const fit = Math.min(1, drawn / (Math.max(...xs) - Math.min(...xs)));
  const polyFaces = kind === "d12" ? mergedPolyFaces(shape.vertices, shape.faces) : shape.faces.map((face) => [...face]);
  return new CANNON.ConvexPolyhedron({
    vertices: shape.vertices.map((v) => new CANNON.Vec3(v.x * fit, v.y * fit, v.z * fit)),
    faces: polyFaces,
  });
}
