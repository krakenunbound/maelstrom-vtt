import * as THREE from "three";
import * as CANNON from "cannon-es";
import { catchEscapedDie, FELT_BOUNCE, RAIL_BOUNCE, type Area } from "./rails";
import type { ChatLine } from "../session/useSession";
import { FATE_FACES, SHAPED, SIX_SIDED, fateFace, type DiceThrow } from "./diceStore";
import { bottomFace, collider, model, topFace, type ShapeKind } from "./models";

// A throw worked out before it is shown: the dice of a roll, their flight in
// a physics world of their own, and the labels that put the host's number on
// the face each die comes to rest on. (No DOM here: the checks run it too.)

// faces: what each face shows when it is not the shape's own numbers (a d3 is a d6 with 1-3 twice).
export type Die = { kind: ShapeKind; label: string; faces?: string[] };
export type Hit = { frame: number; strength: number; onDie: boolean; die?: number };
// Full mode uses four physics steps per recorded frame, Light uses two.
const STEP = 1 / 240;
export const MAX_DICE = 24;

// The dice of a roll, as the host rolled them (d100 is a tens and a ones die).
export function diceOf(line: ChatLine): Die[] {
  const dice: Die[] = [];
  for (const term of line.roll?.terms ?? []) {
    if (term.kind !== "dice" || !SHAPED.has(term.sides)) continue;
    const fate = Boolean((term as { fate?: boolean }).fate);
    for (const value of term.rolls) {
      if (dice.length >= MAX_DICE) break;
      // A Fate die (4dF): a d6 of plus, minus and blank faces, its own face up.
      if (fate) dice.push({ kind: "d6", label: fateFace(value), faces: FATE_FACES });
      else if (term.sides === 66 || (term as { d66?: boolean }).d66) {
        const tens = Math.max(1, Math.min(6, Math.floor(value / 10)));
        const ones = Math.max(1, Math.min(6, value % 10));
        dice.push({ kind: "d6", label: `${tens}` }, { kind: "d6", label: `${ones}` });
      } else if (term.sides === 100) {
        const tens = Math.floor((value % 100) / 10);
        dice.push({ kind: "d100tens", label: `${tens}0` }, { kind: "d100", label: `${value % 10}` });
      } else if (SIX_SIDED[term.sides]) dice.push({ kind: "d6", label: `${value}`, faces: SIX_SIDED[term.sides] });
      else if (term.sides === 10) dice.push({ kind: "d10", label: value === 10 ? "0" : `${value}` });
      else dice.push({ kind: `d${term.sides}` as ShapeKind, label: `${value}` });
    }
  }
  return dice;
}

// A roll nobody threw by hand comes from the chat corner toward the middle.
export function defaultThrow(): DiceThrow {
  const x = 0.16 + Math.random() * 0.08;
  const y = 0.78 + Math.random() * 0.08;
  return { x, y, vx: 0.55 + Math.random() * 0.15, vy: -0.42 - Math.random() * 0.12 };
}

// The part of the window the dice roll in (world units, x across, z down).
export type { Area } from "./rails";

// Dice already on the table (an earlier throw, rolling or at rest): their
// recorded flight, from frame `from` of it at this throw's first frame, until
// `until` (this throw's frame when they fade away).
export type OnTable = { kinds: ShapeKind[]; frames: Float32Array; count: number; from: number; until: number };

export type SimulateOptions = { light?: boolean };

// The throw in its own physics world, recorded frame by frame. width, depth:
// the whole window (the throw is in fractions of it); area: the table's rails;
// onTable: the dice already there, which the new dice knock against and
// cannot pass through or come to rest inside (they move as they were recorded).
export function simulate(
  dice: Die[],
  thrown: DiceThrow,
  width: number,
  depth: number,
  area: Area = { left: 0, top: 0, right: width, bottom: depth },
  onTable: OnTable[] = [],
  options: SimulateOptions = {},
) {
  const light = Boolean(options.light);
  // Realistic tabletop dice physics: natural weight, true momentum preservation
  // from gentle rolls to hard rail-bouncing flicks, and higher solver iterations
  // so polyhedra roll end-over-end cleanly without snagging or swerving backwards.
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -46, 0), allowSleep: true });
  const solver = world.solver as CANNON.GSSolver;
  solver.iterations = light ? 10 : 18;
  solver.tolerance = 0.001;
  const diceStuff = new CANNON.Material("dice");
  const felt = new CANNON.Material("felt");
  const wood = new CANNON.Material("rail");
  world.addContactMaterial(
    new CANNON.ContactMaterial(diceStuff, felt, {
      friction: 0.28,
      restitution: FELT_BOUNCE,
      contactEquationStiffness: 8e5,
      contactEquationRelaxation: 4,
      frictionEquationStiffness: 2.2e5,
      frictionEquationRelaxation: 5,
    }),
  );
  world.addContactMaterial(
    new CANNON.ContactMaterial(diceStuff, wood, {
      friction: 0.08,
      restitution: RAIL_BOUNCE,
      contactEquationStiffness: 1.2e6,
      contactEquationRelaxation: 4,
    }),
  );
  world.addContactMaterial(
    new CANNON.ContactMaterial(diceStuff, diceStuff, {
      friction: 0.18,
      restitution: 0.45,
      contactEquationStiffness: 1e6,
      contactEquationRelaxation: 4,
    }),
  );
  const floor = new CANNON.Body({ type: CANNON.Body.STATIC, shape: new CANNON.Plane(), material: felt });
  floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  world.addBody(floor);
  // The edges of the table are its rails.
  const rail = (x: number, z: number, hx: number, hz: number) => {
    const body = new CANNON.Body({ type: CANNON.Body.STATIC, shape: new CANNON.Box(new CANNON.Vec3(hx, 20, hz)), material: wood });
    body.position.set(x, 20, z);
    world.addBody(body);
  };
  const across = area.right - area.left;
  const down = area.bottom - area.top;
  // Thick, and overlapping at the corners, so nothing gets through them.
  const thick = 6;
  rail(area.left - thick, area.top + down / 2, thick, down / 2 + thick * 2);
  rail(area.right + thick, area.top + down / 2, thick, down / 2 + thick * 2);
  rail(area.left + across / 2, area.top - thick, across / 2 + thick * 2, thick);
  rail(area.left + across / 2, area.bottom + thick, across / 2 + thick * 2, thick);

  // The dice leave the hand carrying their full speed (world units/sec):
  // slow drag = gentle short tumble (~4-12), medium = brisk roll (~18-40),
  // hard flick = fast table-crossing throw bouncing off rails (~55-95).
  const speed = Math.hypot(thrown.vx * width, thrown.vy * depth);
  const clampedSpeed = speed < 1e-3 ? 0 : Math.min(95, Math.max(3.5, speed));
  const scale = speed < 1e-3 ? 0 : clampedSpeed / speed;
  const heading = Math.atan2(thrown.vy * depth, thrown.vx * width);
  // Spread a handful along the longer edge if a square grid would start
  // inside the rails (large roll sizes, portrait or short windows).
  const side = Math.ceil(Math.sqrt(dice.length));
  const span = (side - 1) * 1.9 + 1.6;
  const aspect = Math.min(across, span) / Math.min(down, span);
  const columns = Math.max(1, Math.min(dice.length, Math.round(side * Math.sqrt(aspect))));
  const rows = Math.ceil(dice.length / columns);
  const gap = (length: number, cells: number) => cells > 1 ? Math.max(0, length - 1.6) / (cells - 1) : 1.9;
  const spacing = Math.min(1.9, gap(across, columns), gap(down, rows));
  const start = (pos: number, low: number, high: number, cells: number) => {
    const reach = Math.min((high - low) / 2, (cells - 1) * spacing / 2 + 1.1);
    return Math.max(low + reach, Math.min(high - reach, pos));
  };
  const startX = start(thrown.x * width, area.left, area.right, columns);
  const startZ = start(thrown.y * depth, area.top, area.bottom, rows);
  const intensity = Math.min(1, Math.max(0, (clampedSpeed - 4) / 70));
  const bodies = dice.map((die, index) => {
    const body = new CANNON.Body({
      mass: 1,
      shape: collider(die.kind),
      material: diceStuff,
      linearDamping: 0.025,
      angularDamping: 0.05,
      sleepSpeedLimit: 0.25,
      sleepTimeLimit: 0.28,
    });
    const column = index % columns;
    const row = Math.floor(index / columns);
    const dropY = 1.65 + intensity * 1.1 + Math.random() * 0.45;
    body.position.set(startX + (column - (columns - 1) / 2) * spacing, dropY, startZ + (row - (rows - 1) / 2) * spacing);
    body.quaternion.setFromEuler(Math.random() * Math.PI * 2, Math.random() * Math.PI * 2, Math.random() * Math.PI * 2);
    const turn = heading + (Math.random() - 0.5) * (0.18 + intensity * 0.12);
    const push = speed * scale * (0.9 + Math.random() * 0.2);
    // Loft scales with throw speed: gentle drops fall straight into a short roll; hard flicks loft and skip across felt.
    const arcY = -0.6 + intensity * 2.8 + Math.random() * (1.2 + intensity * 1.4);
    body.velocity.set(Math.cos(turn) * push, arcY, Math.sin(turn) * push);
    // Natural forward tumble matched to throw velocity so dice roll smoothly instead of skidding.
    const roll = push * (0.9 + Math.random() * 0.35) + 2.2;
    const along = { x: Math.cos(turn), z: Math.sin(turn) };
    const wobble = () => (Math.random() - 0.5) * (3 + intensity * 4);
    body.angularVelocity.set(along.z * roll + wobble(), wobble() * 0.65, -along.x * roll + wobble());
    world.addBody(body);
    return body;
  });

  // The dice already on the table: bodies that follow their recorded flight.
  // In light mode (low-power tablets/devices), skip kinematic on-table bodies so
  // rapid roll bursts (e.g. character creation) never compound O(N^2) collisions.
  const others = light
    ? []
    : onTable.flatMap((item) =>
        item.kinds.map((kind, die) => {
          const body = new CANNON.Body({ type: CANNON.Body.KINEMATIC, shape: collider(kind), material: diceStuff });
          world.addBody(body);
          return { body, item, die };
        }),
      );
  const gone = -500;
  const placeOthers = (count: number) => {
    for (const { body, item, die } of others) {
      if (count >= item.until) {
        body.position.set(0, gone, 0);
        body.velocity.set(0, 0, 0);
        continue;
      }
      const at = Math.min(item.count - 1, item.from + count);
      const next = Math.min(item.count - 1, at + 1);
      const n = item.kinds.length;
      const a = (at * n + die) * 7;
      const b = (next * n + die) * 7;
      body.position.set(item.frames[a], item.frames[a + 1], item.frames[a + 2]);
      body.quaternion.set(item.frames[a + 3], item.frames[a + 4], item.frames[a + 5], item.frames[a + 6]);
      // Moving as it was recorded, so a knock from it carries its speed.
      body.velocity.set((item.frames[b] - item.frames[a]) * 60, (item.frames[b + 1] - item.frames[a + 1]) * 60, (item.frames[b + 2] - item.frames[a + 2]) * 60);
    }
  };

  const hits: Hit[] = [];
  let frame = 0;
  bodies.forEach((body, index) =>
    body.addEventListener("collide", (event: { body: CANNON.Body; contact: CANNON.ContactEquation }) => {
      const onDie = bodies.includes(event.body) || others.some((other) => other.body === event.body);
      if (bodies.includes(event.body) && event.body.id < body.id) return; // each knock between two dice once
      hits.push({ frame, strength: Math.abs(event.contact.getImpactVelocityAlongNormal()), onDie, die: index });
    }),
  );

  const limit = light ? 210 : 6 * 60;
  const extraSettle = light ? 90 : 180;
  const maxFrames = limit + extraSettle;
  const gentleSettleStart = light ? 85 : 195;
  const substeps = light ? 2 : 4;
  const stepDt = light ? 1 / 120 : STEP;
  const advance = () => {
    for (let step = 0; step < substeps; step++) {
      world.step(stepDt);
      for (const body of bodies) catchEscapedDie(body, area);
    }
  };
  const frames = new Float32Array(maxFrames * bodies.length * 7);
  const recordFrame = (idx: number) => {
    bodies.forEach((body, index) => {
      const at = (idx * bodies.length + index) * 7;
      frames[at] = body.position.x;
      frames[at + 1] = body.position.y;
      frames[at + 2] = body.position.z;
      frames[at + 3] = body.quaternion.x;
      frames[at + 4] = body.quaternion.y;
      frames[at + 5] = body.quaternion.z;
      frames[at + 6] = body.quaternion.w;
    });
  };
  const kickPerched = (perched: CANNON.Body[], attempt = 0) => {
    const under = [...bodies, ...others.filter((other) => other.body.position.y > gone / 2).map((other) => other.body)];
    const pushSpeed = 4.5 + attempt * 1.8;
    const margin = 2.4;
    perched.forEach((body) => {
      // Slide off the die it rests on, away from that die's middle.
      const below = under.filter((other) => other !== body).sort((a, b) => a.position.distanceTo(body.position) - b.position.distanceTo(body.position))[0];
      let dx = below ? body.position.x - below.position.x : 1;
      let dz = below ? body.position.z - below.position.z : 0;
      const length = Math.hypot(dx, dz);
      if (length < 0.05) {
        const angle = Math.random() * Math.PI * 2;
        [dx, dz] = [Math.cos(angle), Math.sin(angle)];
      } else [dx, dz] = [dx / length, dz / length];
      // Never shove a rail-wedged die back into the rail: zero any rail-ward component and steer inward.
      let rx = 0;
      let rz = 0;
      if (body.position.x < area.left + margin) rx += 1;
      if (body.position.x > area.right - margin) rx -= 1;
      if (body.position.z < area.top + margin) rz += 1;
      if (body.position.z > area.bottom - margin) rz -= 1;
      if ((rx > 0 && dx < 0) || (rx < 0 && dx > 0)) dx = 0;
      if ((rz > 0 && dz < 0) || (rz < 0 && dz > 0)) dz = 0;
      // Steer toward open table interior; escalate inward bias and hop height on retries so corner-cradled dice clear neighbors.
      const cx = (area.left + area.right) / 2 - body.position.x;
      const cz = (area.top + area.bottom) / 2 - body.position.z;
      const toMiddle = Math.hypot(cx, cz) || 1;
      const inward = 0.9 + attempt * 0.35;
      dx += (cx / toMiddle) * inward + rx * 1.6;
      dz += (cz / toMiddle) * inward + rz * 1.6;
      const both = Math.hypot(dx, dz) || 1;
      [dx, dz] = [dx / both, dz / both];
      const lift = attempt === 0 ? 1.8 : Math.min(9, 2.6 + attempt * 1.4);
      body.linearDamping = 0.22;
      body.angularDamping = 0.35;
      body.velocity.set(dx * pushSpeed, lift, dz * pushSpeed);
      body.angularVelocity.set((Math.random() - 0.5) * 8, 0, (Math.random() - 0.5) * 8);
      body.wakeUp();
    });
  };

  let count = 0;
  for (; count < limit; count++) {
    frame = count;
    // Preserve real forward rolling momentum (no artificial high-speed felt brake).
    // Only damp tiny low-speed wobbles and gently settle long rolls near the end of the cap.
    bodies.forEach((body) => {
      if (body.sleepState === CANNON.Body.SLEEPING) return;
      if (body.position.y < 0.85) {
        const horiz = Math.hypot(body.velocity.x, body.velocity.z);
        if (horiz < 1.8) {
          body.velocity.x *= 0.96;
          body.velocity.z *= 0.96;
          body.angularVelocity.scale(0.955, body.angularVelocity);
        }
      }
      if (count >= gentleSettleStart) {
        const ramp = Math.min(1, (count - gentleSettleStart) / 90);
        body.linearDamping = 0.025 + ramp * 0.5;
        body.angularDamping = 0.05 + ramp * 0.58;
      }
      // Guard only against extreme numeric spin spikes (never artificial normal-roll clamping).
      const spin = body.angularVelocity.length();
      if (spin > 65) body.angularVelocity.scale(65 / spin, body.angularVelocity);
    });
    if (others.length) placeOthers(count);
    advance();
    recordFrame(count);
    if (count > 20 && bodies.every((body) => body.sleepState === CANNON.Body.SLEEPING)) {
      // A die left lying on another (of this throw or one already there) is
      // knocked off it, so every die is read flat on the table.
      const perched = bodies.filter((body) => body.position.y > 1);
      if (perched.length === 0) {
        count += 1;
        break;
      }
      if (count > limit - 40) {
        count += 1;
        break;
      }
      kickPerched(perched, 0);
    }
  }

  // Bounded settling pass: if any die is still perched above the floor (y > 1) when the main loop ends,
  // slide or hop it off its support and let it settle flat before finalizing face orientation.
  let settleKicks = 0;
  let lastKickFrame = -999;
  while (count < maxFrames && bodies.some((body) => body.position.y > 1 || (settleKicks > 0 && body.sleepState !== CANNON.Body.SLEEPING))) {
    const perched = bodies.filter((body) => body.position.y > 1);
    const perchedStalled = perched.every(
      (body) => body.sleepState === CANNON.Body.SLEEPING || (body.velocity.lengthSquared() < 0.45 && body.angularVelocity.lengthSquared() < 0.45),
    );
    if (perched.length > 0 && settleKicks < 8 && count - lastKickFrame >= 16 && (perchedStalled || count - lastKickFrame >= 28)) {
      kickPerched(perched, settleKicks);
      settleKicks += 1;
      lastKickFrame = count;
    }
    frame = count;
    bodies.forEach((body) => {
      if (body.sleepState === CANNON.Body.SLEEPING) return;
      if (count - lastKickFrame > 10) {
        body.linearDamping = Math.max(body.linearDamping, 0.35);
        body.angularDamping = Math.max(body.angularDamping, 0.45);
      }
      const spin = body.angularVelocity.length();
      if (spin > 65) body.angularVelocity.scale(65 / spin, body.angularVelocity);
    });
    if (others.length) placeOthers(count);
    advance();
    recordFrame(count);
    count += 1;
    if (bodies.every((body) => body.position.y <= 1 && body.sleepState === CANNON.Body.SLEEPING)) break;
  }

  const rest = bodies.map((body) => new THREE.Quaternion(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w));
  return { frames, count: Math.min(count, maxFrames), hits, rest };
}

// The labels a die is made with so that its own number is on the face it rests on.
export function labelsFor(die: Die, rest: THREE.Quaternion) {
  const values = (die.faces ?? model(die.kind).shape.values).slice();
  // A d4 is read at its top, as a real one: the three faces that can be seen
  // all show its number, and the face it rests on another.
  if (die.kind === "d4") {
    const bottom = bottomFace(die.kind, rest);
    return values.map((_, index) => (index === bottom ? values.find((value) => value !== die.label)! : die.label));
  }
  const top = topFace(die.kind, rest);
  const wanted = values.indexOf(die.label);
  if (wanted >= 0 && wanted !== top) [values[top], values[wanted]] = [values[wanted], values[top]];
  return values;
}

