// Test the projected corners of every die, including between recorded frames.
import assert from "node:assert/strict";
import * as THREE from "three";
import { Body } from "cannon-es";
import { model } from "../src/dice/models";
import { catchEscapedDie, fitDieToView, resizeThrow } from "../src/dice/rails";
import { simulate, type Die } from "../src/dice/throw";

const body = new Body();
body.position.set(-0.05, 2, 17.03);
body.velocity.set(-90, 4, 70);
catchEscapedDie(body, { left: 0, top: 0, right: 30, bottom: 17 });
assert(body.position.x > 0 && body.position.z < 17);
assert(body.velocity.x > 0 && body.velocity.z < 0 && body.velocity.y === 4);

const point = new THREE.Vector3(), centre = new THREE.Vector3(), next = new THREE.Vector3();
const rotation = new THREE.Quaternion(), turn = new THREE.Quaternion();
let samples = 0;
function checkView(dice: Die[], { frames, count }: ReturnType<typeof simulate>, width: number, depth: number) {
  const eye = depth / 2 / Math.tan(Math.PI / 12);
  const camera = new THREE.PerspectiveCamera(30, width / depth, 0.5, 200);
  camera.up.set(0, 0, -1);
  camera.position.set(width / 2, eye, depth / 2);
  camera.lookAt(width / 2, 0, depth / 2);
  camera.updateMatrixWorld();
  for (let frame = 0; frame < count; frame++) {
    dice.forEach(({ kind }, i) => {
      const a = (frame * dice.length + i) * 7;
      const b = (Math.min(count - 1, frame + 1) * dice.length + i) * 7;
      for (const fraction of [0, 0.5]) {
        centre.fromArray(frames, a).lerp(next.fromArray(frames, b), fraction);
        rotation.fromArray(frames, a + 3).slerp(turn.fromArray(frames, b + 3), fraction);
        assert(centre.y >= 0 && centre.x >= 0 && centre.z >= 0 && centre.x <= width && centre.z <= depth);
        fitDieToView(centre, rotation, kind, width, depth, eye);
        for (const corner of model(kind).shape.vertices) {
          point.copy(corner).applyQuaternion(rotation).add(centre).project(camera);
          assert(Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z)) <= 1.000001,
            `${kind} crossed the viewport at frame ${frame + fraction} in ${width} x ${depth}`);
        }
        samples++;
      }
    });
  }
}

const originalRandom = Math.random;
let seed = 121266;
Math.random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
try {
  for (const light of [false, true]) {
    const die: Die[] = [{ kind: "d20", label: "9" }];
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const result = simulate(die, { x: 0.5, y: 0.5, vx: dx * 5, vy: dz * 8 }, 30, 17, undefined, [], { light });
      const distances = Array.from({ length: 30 }, (_, i) => {
        const x = result.frames[i * 7], z = result.frames[i * 7 + 2];
        return dx ? (dx > 0 ? 30 - x : x) : (dz > 0 ? 17 - z : z);
      });
      const nearest = Math.min(...distances);
      assert(nearest < 1.6 && distances.slice(distances.indexOf(nearest) + 1).some(d => d > nearest + 2),
        `No inward rebound at ${dx},${dz} in ${light ? "Light" : "Full"}`);
      checkView(die, result, 30, 17);
    }
    const dice: Die[] = (["d4", "d6", "d8", "d10", "d12", "d20", "d100", "d100tens"] as const).map(kind => ({ kind, label: "1" }));
    const roll = simulate(dice, { x: 1, y: 0, vx: 8, vy: -8 }, 15, 7, undefined, [], { light });
    checkView(dice, roll, 15, 7);
    resizeThrow(roll.frames, 7 / 15, 15 / 7);
    checkView(dice, roll, 7, 15);
  }

  // This throw wedges a d20 under an earlier, still-moving handful of d6s.
  // Check the floor throughout the flight and the clearance after landing.
  seed = 1043;
  const first: Die[] = Array.from({ length: 4 }, () => ({ kind: "d6", label: "1" }));
  const second: Die[] = Array.from({ length: 4 }, () => ({ kind: "d20", label: "1" }));
  const a = simulate(first, { x: 0.5, y: 0.5, vx: 0.05, vy: 0.02 }, 30, 16);
  const b = simulate(second, { x: 0.45, y: 0.52, vx: 0.4, vy: 0 }, 30, 16, undefined, [
    { kinds: first.map(die => die.kind), frames: a.frames, count: a.count, from: 0, until: 1000 },
  ]);
  checkView(second, b, 30, 16);
  for (let i = 0; i < second.length; i++) {
    const at = ((b.count - 1) * second.length + i) * 7;
    assert(b.frames[at + 1] > 0.5 && b.frames[at + 1] < 1);
    for (let j = 0; j < first.length; j++) {
      const other = ((a.count - 1) * first.length + j) * 7;
      assert(Math.hypot(b.frames[at] - a.frames[other], b.frames[at + 2] - a.frames[other + 2]) > 0.85);
    }
  }
} finally {
  Math.random = originalRandom;
}
console.log(`ok dice rebound at all four edges in Full and Light. ${samples} die positions checked, including corner throws and portrait resize.`);
