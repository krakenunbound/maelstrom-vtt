import { naturalCheered } from "../../shared/rulesets/naturals.mjs";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import * as THREE from "three";
import type { ChatLine } from "../session/useSession";
import { diceStore, FATE_FACES, FATE_SIDES, fullLook, rolling, shadow, SHAPED, tower, type DiceLook, type DiceThrow, type ShadowRoll, type TowerDrop } from "./diceStore";
import { createEffects } from "./effects";
import { bottomFace, buildDie, buildShadowDie, model, pulseDice, tensLook, topFace, type ShapeKind } from "./models";
import { disposeStudio, sparkColors, studioScene } from "./gilded";
import { TRAILS } from "./effects";
import { dicePerf } from "./perf";
import { playHit } from "./sound";
import { isSciFiRuleset, playNatural } from "./critSound";
import { reducedMotion } from "../ui/accessibility";
import { getUiScale } from "../ui/chatCommands";
import { clientOrigin, openPopOuts } from "../ui/PopOut";
import { fitDieToView, resizeThrow } from "./rails";
import { defaultThrow, diceOf, labelsFor, MAX_DICE, simulate, type Die, type Hit, type OnTable } from "./throw";

// 3D dice thrown across the whole table, as FG's. The host has already
// decided each number: every screen simulates its own throw first, then puts
// that number on the face the die comes to rest on, and plays the throw back.
// The chat card shows its result when the dice have landed.

type Throwing = {
  line: ChatLine | null;
  look: DiceLook;
  last: THREE.Vector3[];
  dice: Die[];
  labels: string[][];
  groups: THREE.Group[];
  frames: Float32Array;
  count: number;
  hits: Hit[];
  played: number;
  start: number;
  landed: number;
  secret?: boolean;
  shadow?: boolean;
};
type Flight = { groups: THREE.Group[]; from: THREE.Vector3[]; to: THREE.Vector3; spin: THREE.Vector3[]; start: number; look: DiceLook; last: THREE.Vector3[] };

const FRAME_MS = 1000 / 60;
// How long landed dice lie on the table (the GM's Dice on the table setting).
let HOLD_MS = 2600;
// The game's tests a natural 20 or 1 is cheered on (its manifest's naturalTests; none: every d20 thrown alone).
let NATURAL_TESTS: string[] | undefined;
let ACTIVE_RULESET = "";
const MAX_ON_TABLE = 16;
const SHRINK_MS = 380;

function lookOf(line: ChatLine): DiceLook {
  const look = (line.roll as { look?: DiceLook } | undefined)?.look;
  return look && typeof look.body === "string" ? fullLook(look) : diceStore.settings().look;
}

function createEngine(host: HTMLDivElement, light: boolean) {
  const maxOnTable = light ? 8 : MAX_ON_TABLE;
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: !light, powerPreference: light ? "default" : "high-performance" });
  renderer.setPixelRatio(light ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = !light;
  if (!light) renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  host.dataset.diceQuality = light ? "light" : "full";
  if (!light && dicePerf.mode() === "auto") dicePerf.inspectRenderer(renderer.getContext());
  host.appendChild(renderer.domElement);
  let contextLost = false;
  const onContextLost = (event: Event) => {
    event.preventDefault();
    contextLost = true;
    for (const item of throws) {
      if (item.line && !item.landed) {
        item.landed = performance.now();
        rolling.landed(item.line);
      }
    }
  };
  const scene = new THREE.Scene();
  let pmrem: THREE.PMREMGenerator | null = null;
  let lighting: THREE.WebGLRenderTarget | null = null;
  let fill: THREE.DirectionalLight | null = null;
  const rebuildPmrem = () => {
    if (light) return;
    try {
      lighting?.dispose();
      pmrem?.dispose();
    } catch {
      /* old GPU resources may already be lost */
    }
    pmrem = new THREE.PMREMGenerator(renderer);
    const studio = studioScene();
    lighting = pmrem.fromScene(studio, 0.04);
    disposeStudio(studio);
    scene.environment = lighting.texture;
    scene.environmentIntensity = 1.2;
  };
  const onContextRestored = () => {
    contextLost = false;
    rebuildPmrem();
  };
  renderer.domElement.addEventListener("webglcontextlost", onContextLost);
  renderer.domElement.addEventListener("webglcontextrestored", onContextRestored);
  if (!light) {
    rebuildPmrem();
    scene.add(new THREE.HemisphereLight("#f7e8cf", "#20232a", 1.5));
  } else {
    // Lightweight balanced rig without PMREM cube-map rendering or shadow pass.
    scene.add(new THREE.HemisphereLight("#fff1d6", "#2c313d", 2.0));
    fill = new THREE.DirectionalLight("#cfe2ff", 1.15);
    scene.add(fill, fill.target);
  }
  const key = new THREE.DirectionalLight("#ffe6bd", light ? 2.5 : 2.4);
  if (!light) {
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0008;
  }
  scene.add(key, key.target);
  // The dice cast their shadows on the map below (full mode only).
  const catcher = !light ? new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.38 })) : null;
  if (catcher) {
    catcher.rotation.x = -Math.PI / 2;
    catcher.receiveShadow = true;
    scene.add(catcher);
  }
  const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 200);
  camera.up.set(0, 0, -1);
  const effects = createEffects(scene);

  const throws: Throwing[] = [];
  let width = 1;
  let depth = 1;
  let unit = 64;
  let pendingSize: { w: number; h: number } | null = null;
  const resize = () => {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    unit = Math.min(66, Math.max(38, Math.min(w, h) / 17)) * Math.min(2.5, Math.max(0.5, diceStore.settings().roll ?? 1));
    // Leave room for the die and its arc even in a small, zoomed window.
    unit = Math.min(unit, Math.min(w, h) / 5);
    for (const item of throws) {
      resizeThrow(item.frames, (w / unit) / width, (h / unit) / depth);
      for (const last of item.last) last.set(Infinity, 0, 0);
    }
    width = w / unit;
    depth = h / unit;
    // Resizing the drawing buffer clears it. Apply the new size in the same
    // animation frame that paints the dice, including during a live resize.
    pendingSize = { w, h };
    camera.aspect = w / h;
    camera.position.set(width / 2, depth / 2 / Math.tan(THREE.MathUtils.degToRad(15)), depth / 2);
    camera.lookAt(width / 2, 0, depth / 2);
    camera.updateProjectionMatrix();
    effects.setScale(h * renderer.getPixelRatio(), camera.fov);
    if (catcher) {
      catcher.scale.set(width, depth, 1);
      catcher.position.set(width / 2, 0, depth / 2);
    }
    key.position.set(width * 0.32, 40, depth * 0.1);
    key.target.position.set(width / 2, 0, depth / 2);
    if (fill) {
      fill.position.set(width * 0.78, 28, depth * 0.9);
      fill.target.position.set(width / 2, 0, depth / 2);
    }
    if (!light) {
      const reach = Math.max(width, depth) / 2 + 6;
      Object.assign(key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 120 });
      key.shadow.camera.updateProjectionMatrix();
    }
  };
  resize();
  window.addEventListener("resize", resize);
  // The Roll size: bigger dice on the table.
  let rollSize = diceStore.settings().roll;
  const stopSize = diceStore.subscribe(() => {
    if (diceStore.settings().roll !== rollSize) {
      rollSize = diceStore.settings().roll;
      resize();
    }
  });

  const flights: Flight[] = [];
  // Mirror the live WebGL dice canvas onto every open popped-out Electron/browser child window
  // (e.g., popped-out Books, Sheets, Maps, Chat) so dice roll seamlessly ON TOP OF them too,
  // never behind a popped-out OS window.
  type Mirror = { wrap: HTMLDivElement; canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; dirty: boolean };
  const mirrors = new Map<Window, Mirror>();
  const ensureMirror = (child: Window): Mirror | null => {
    const existing = mirrors.get(child);
    if (existing && existing.wrap.isConnected) return existing;
    try {
      const doc = child.document;
      if (!doc?.body) return null;
      const wrap = doc.createElement("div");
      wrap.className = "dice-layer dice-layer-mirror";
      wrap.setAttribute("aria-hidden", "true");
      wrap.setAttribute("popover", "manual");
      wrap.style.cssText = "position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;background:transparent;pointer-events:none;z-index:2147483647;overflow:hidden;";
      const canvas = doc.createElement("canvas");
      canvas.style.cssText = "width:100%;height:100%;display:block;pointer-events:none;";
      wrap.appendChild(canvas);
      doc.body.appendChild(wrap);
      try {
        if (typeof wrap.showPopover === "function" && !wrap.matches(":popover-open")) wrap.showPopover();
      } catch {
        /* fallback z-index: 2147483647 */
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        wrap.remove();
        return null;
      }
      const created: Mirror = { wrap, canvas, ctx, dirty: false };
      mirrors.set(child, created);
      return created;
    } catch {
      return null;
    }
  };
  const raisePopOutMirrors = () => {
    for (const child of openPopOuts()) {
      const m = ensureMirror(child);
      if (!m) continue;
      try {
        if (typeof m.wrap.showPopover === "function") {
          if (m.wrap.matches(":popover-open")) m.wrap.hidePopover();
          m.wrap.showPopover();
        }
      } catch {
        /* z-index fallback */
      }
    }
  };
  const mirrorToPopOuts = () => {
    const popouts = openPopOuts();
    for (const [child, m] of mirrors) {
      if (child.closed || !popouts.includes(child)) {
        try {
          m.wrap.remove();
        } catch {
          /* already closed */
        }
        mirrors.delete(child);
      }
    }
    if (!popouts.length) return;
    const src = renderer.domElement;
    const mainW = Math.max(1, window.innerWidth);
    const mainH = Math.max(1, window.innerHeight);
    if (src.width <= 0 || src.height <= 0) return;
    const scaleX = src.width / mainW;
    const scaleY = src.height / mainH;
    const zoom = window.kraken ? getUiScale() : 1;
    const mainOrigin = clientOrigin(window, zoom);
    for (const child of popouts) {
      const m = ensureMirror(child);
      if (!m) continue;
      try {
        const cw = Math.max(1, child.innerWidth);
        const ch = Math.max(1, child.innerHeight);
        const childOrigin = clientOrigin(child, zoom);
        const dpr = light ? 1 : Math.min(child.devicePixelRatio || 1, 2);
        const bw = Math.max(1, Math.round(cw * dpr));
        const bh = Math.max(1, Math.round(ch * dpr));
        if (m.canvas.width !== bw || m.canvas.height !== bh) {
          m.canvas.width = bw;
          m.canvas.height = bh;
        }
        const dx = (childOrigin.x - mainOrigin.x) / zoom;
        const dy = (childOrigin.y - mainOrigin.y) / zoom;
        const srcLeft = Math.max(0, dx);
        const srcTop = Math.max(0, dy);
        const srcRight = Math.min(mainW, dx + cw);
        const srcBottom = Math.min(mainH, dy + ch);
        m.ctx.clearRect(0, 0, bw, bh);
        if (srcRight > srcLeft && srcBottom > srcTop) {
          const ow = srcRight - srcLeft;
          const oh = srcBottom - srcTop;
          const dstLeft = srcLeft - dx;
          const dstTop = srcTop - dy;
          m.ctx.drawImage(src, srcLeft * scaleX, srcTop * scaleY, ow * scaleX, oh * scaleY, dstLeft * dpr, dstTop * dpr, ow * dpr, oh * dpr);
          m.dirty = true;
        } else {
          m.dirty = false;
        }
      } catch {
        /* child closing */
      }
    }
  };
  const clearPopOutMirrors = () => {
    for (const [child, m] of mirrors) {
      if (child.closed) {
        mirrors.delete(child);
        continue;
      }
      if (m.dirty) {
        try {
          m.ctx.clearRect(0, 0, m.canvas.width, m.canvas.height);
        } catch {
          /* ignore */
        }
        m.dirty = false;
      }
    }
  };
  const disposePopOutMirrors = () => {
    for (const [, m] of mirrors) {
      try {
        m.wrap.remove();
      } catch {
        /* ignore */
      }
    }
    mirrors.clear();
  };

  let frame = 0;
  let lastTick = performance.now();
  let trailTick = 0;
  let slowFrames = 0;
  let pendingDowngrade = false;
  const quaternion = new THREE.Quaternion();
  const ahead2 = new THREE.Quaternion();
  // A die's effect, given off as it moves (how far since the last frame).
  const trailsOn = () => diceStore.settings().trails !== false && !reducedMotion();
  const motion = new THREE.Vector3();
  const trail = (look: DiceLook, group: THREE.Group, last: THREE.Vector3) => {
    const speed = group.position.distanceTo(last);
    motion.subVectors(group.position, last);
    if (speed < 2 && (!light || trailTick % 3 === 0) && trailsOn()) effects.emit(look.effect, group.position.x, group.position.y, group.position.z, speed, sparkColors(look), motion);
    last.copy(group.position);
  };

  const removeGroups = (groups: THREE.Group[]) => groups.forEach((group) => scene.remove(group));

  const tick = () => {
    const now = performance.now();
    const rawMs = now - lastTick;
    const dt = Math.min(0.05, rawMs / 1000);
    lastTick = now;
    trailTick += 1;
    // Live frame-time watchdog: if Auto mode started in Full on a slow device,
    // automatically switch this device to Light once the active throw settles.
    const activeRoll = throws.some((item) => !item.landed);
    if (!light && dicePerf.mode() === "auto" && activeRoll) {
      if (rawMs > 45 && rawMs < 500) slowFrames += 1;
      else slowFrames = 0;
      if (slowFrames >= 8) pendingDowngrade = true;
    }
    const volume = diceStore.settings().sound ? diceStore.settings().volume : 0;
    for (let index = throws.length - 1; index >= 0; index--) {
      const item = throws[index];
      // Between two recorded frames, so a slow screen frame never makes a fast die jump.
      const exact = Math.min(item.count - 1, (now - item.start) / FRAME_MS);
      const at = Math.floor(exact);
      const next = Math.min(item.count - 1, at + 1);
      const part = exact - at;
      item.groups.forEach((group, die) => {
        const offset = (at * item.groups.length + die) * 7;
        const ahead = (next * item.groups.length + die) * 7;
        group.position.set(
          item.frames[offset] + (item.frames[ahead] - item.frames[offset]) * part,
          item.frames[offset + 1] + (item.frames[ahead + 1] - item.frames[offset + 1]) * part,
          item.frames[offset + 2] + (item.frames[ahead + 2] - item.frames[offset + 2]) * part,
        );
        quaternion.set(item.frames[offset + 3], item.frames[offset + 4], item.frames[offset + 5], item.frames[offset + 6]);
        group.quaternion.copy(quaternion.slerp(ahead2.set(item.frames[ahead + 3], item.frames[ahead + 4], item.frames[ahead + 5], item.frames[ahead + 6]), part));
        fitDieToView(group.position, group.quaternion, item.dice[die].kind, width, depth, camera.position.y);
        if (!item.landed && !item.shadow) trail(item.look, group, item.last[die]);
        pulseDice(group, now / 1000);
      });
      while (item.played < item.hits.length && item.hits[item.played].frame <= at) {
        const hit = item.hits[item.played++];
        playHit(hit.strength, hit.onDie, volume);
        if (!light && !item.shadow && trailsOn() && hit.strength >= 4.5 && item.look.effect !== "none" && item.look.effect !== "glow") {
          const hitGroup = item.groups[hit.die ?? 0];
          if (hitGroup) effects.impact(item.look.effect, hitGroup.position.x, hitGroup.position.y, hitGroup.position.z, hit.strength, sparkColors(item.look));
        }
      }
      if (at >= item.count - 1 && !item.landed) {
        item.landed = now;
        host.dataset.landedAt = String(now);
        if (item.line) rolling.landed(item.line);
        // What the dice on the table show, read off them as they lie (checks read it).
        // Shadow dice have blank faces and never expose a number.
        host.dataset.landed = item.shadow
          ? "shadow"
          : item.groups
              .map((group, die) => {
                const kind = item.dice[die].kind;
                const labels = item.labels[die];
                return kind === "d4" ? labels.find((_, face) => face !== bottomFace(kind, group.quaternion)) : labels[topFace(kind, group.quaternion)];
              })
              .join(" ");
        const hiddenRoll = Boolean(item.shadow || item.secret);
        // Themed trails settle as a ring of sparks, and the highest face bursts (open rolls only).
        if (!item.shadow && item.look.effect !== "none" && item.look.effect !== "glow" && trailsOn())
          item.groups.forEach((group, die) => {
            const kind = item.dice[die].kind;
            const colors = sparkColors(item.look);
            effects.ring(item.look.effect, group.position.x, Math.max(0.02, group.position.y - 0.42), group.position.z, colors);
            if (hiddenRoll) return;
            const labels = item.labels[die];
            const shown = kind === "d4" ? labels.find((_, face) => face !== bottomFace(kind, group.quaternion)) : labels[topFace(kind, group.quaternion)];
            const max = kind === "d100" || kind === "d100tens" ? null : String(Number(kind.slice(1)));
            if (max && shown === max && kind !== "d20" && TRAILS.has(item.look.effect)) effects.burst(group.position.x, group.position.y, group.position.z, colors);
          });
        // A natural 20 or a 1 on a d20 flares where it lies: only a d20 thrown alone (a
        // check, an attack, a save). Among other dice (20d20, a handful) a 1 means nothing.
        // Only open rolls announce — secret / behind-the-screen / Dice Tower rolls stay silent.
        if (!hiddenRoll && item.look.crit !== false && item.dice.length === 1 && naturalCheered(item.line?.roll?.label, NATURAL_TESTS))
          item.groups.forEach((group, die) => {
            if (item.dice[die].kind !== "d20") return;
            const shown = item.labels[die][topFace("d20", group.quaternion)];
            if (shown === "20" || shown === "1") {
              if (!reducedMotion()) effects.flare(shown === "20" ? "high" : "low", group.position.x, group.position.y, group.position.z);
              // Natural 20 cheer clips play for player rolls ("player") or monster/enemy rolls ("monster") only — never plain DM rolls.
              if (shown === "20") {
                const cheer = item.line?.naturalCheer;
                if (cheer) playNatural("high", volume, cheer, ACTIVE_RULESET);
              } else {
                playNatural("low", volume, undefined, ACTIVE_RULESET);
              }
            }
          });
        // Sci-Fi 2d6 systems (e.g. Traveller / Apeira Astra): snake eyes (double 1s) triggers the Sci-Fi complete fail sound.
        if (
          !hiddenRoll &&
          item.look.crit !== false &&
          item.dice.length === 2 &&
          item.dice.every((d) => d.kind === "d6") &&
          naturalCheered(item.line?.roll?.label, NATURAL_TESTS) &&
          isSciFiRuleset(ACTIVE_RULESET)
        ) {
          const allOnes = item.groups.every((group, die) => item.labels[die][topFace("d6", group.quaternion)] === "1");
          if (allOnes) {
            if (!reducedMotion()) {
              const g = item.groups[0];
              effects.flare("low", g.position.x, g.position.y, g.position.z);
            }
            playNatural("low", volume, undefined, ACTIVE_RULESET);
          }
        }
      }
      if (item.landed && now - item.landed > HOLD_MS) {
        const left = 1 - (now - item.landed - HOLD_MS) / SHRINK_MS;
        if (left <= 0) {
          removeGroups(item.groups);
          throws.splice(index, 1);
        } else item.groups.forEach((group) => group.scale.setScalar(left));
      }
    }
    // How many throws lie on the table (checks read it).
    host.dataset.onTable = String(throws.length);
    for (let index = flights.length - 1; index >= 0; index--) {
      const flight = flights[index];
      const t = Math.min(1, (now - flight.start) / 900);
      flight.groups.forEach((group, die) => {
        group.position.lerpVectors(flight.from[die], flight.to, t * t * (3 - 2 * t));
        group.position.y += Math.sin(Math.PI * t) * 2.5;
        group.rotation.set(flight.spin[die].x * t, flight.spin[die].y * t, flight.spin[die].z * t);
        group.scale.setScalar(t < 0.7 ? 1 : Math.max(0.01, (1 - t) / 0.3));
        trail(flight.look, group, flight.last[die]);
      });
      if (t >= 1) {
        removeGroups(flight.groups);
        flights.splice(index, 1);
      }
    }
    const sparks = effects.update(dt);
    if (pendingSize) {
      renderer.setSize(pendingSize.w, pendingSize.h, false);
      pendingSize = null;
    }
    renderer.render(scene, camera);
    mirrorToPopOuts();
    if (pendingDowngrade && !throws.some((item) => !item.landed)) {
      pendingDowngrade = false;
      if (dicePerf.mode() === "auto") {
        frame = 0;
        dicePerf.reportSlow();
        if (dicePerf.effective() === "light") return;
      }
    }
    frame = throws.length || flights.length || sparks ? requestAnimationFrame(tick) : 0;
    if (!frame) {
      renderer.clear();
      clearPopOutMirrors();
    }
  };
  const wake = () => {
    raisePopOutMirrors();
    if (!frame) {
      lastTick = performance.now();
      frame = requestAnimationFrame(tick);
    }
  };

  return {
    throwLine(line: ChatLine) {
      const dice = diceOf(line);
      if (dice.length === 0 || contextLost) {
        rolling.landed(line);
        return;
      }
      const thrown = (line.roll as { throw?: DiceThrow } | undefined)?.throw ?? defaultThrow();
      // The dice already on the table, where they are now and where they go, until they fade.
      const now = performance.now();
      const already: OnTable[] = light
        ? []
        : throws.map((item) => {
            const from = Math.max(0, Math.floor((now - item.start) / FRAME_MS));
            const landsAt = item.landed || item.start + item.count * FRAME_MS;
            return { kinds: item.dice.map((die) => die.kind), frames: item.frames, count: item.count, from, until: Math.max(0, Math.floor((landsAt + HOLD_MS + SHRINK_MS - now) / FRAME_MS)) };
          });
      const simStart = performance.now();
      const result = simulate(dice, thrown, width, depth, undefined, already, { light });
      if (!light && dicePerf.mode() === "auto" && performance.now() - simStart > 120) pendingDowngrade = true;
      const look = lookOf(line);
      const labels = dice.map((die, index) => labelsFor(die, result.rest[index]));
      const groups = dice.map((die, index) => {
        const group = buildDie(die.kind, die.kind === "d100tens" ? tensLook(look) : look, labels[index]);
        scene.add(group);
        return group;
      });
      // A crowded table (a pack of kobolds, an agent's quick rolls): the oldest
      // landed dice make way at once, so no more than maxOnTable lie there.
      let onTable = throws.reduce((sum, item) => sum + item.groups.length, 0) + groups.length;
      for (const item of throws) {
        if (onTable <= maxOnTable) break;
        // Dice still rolling land first: their chat line waits for them.
        if (!item.landed) continue;
        const now = performance.now();
        if (now - item.landed < HOLD_MS) item.landed = now - HOLD_MS;
        onTable -= item.groups.length;
      }
      const secret = Boolean(line.secret || line.self || (line as { tower?: boolean }).tower || /^\[(TOWER|BLIND)\]/i.test(String(line.roll?.label ?? "")));
      throws.push({ line, look, last: groups.map(() => new THREE.Vector3(Infinity, 0, 0)), dice, labels, groups, frames: result.frames, count: result.count, hits: result.hits, played: 0, start: performance.now(), landed: 0, secret });
      // For tests and the agent's eyes: how this throw went (how far the first
      // die rolled in its first half second, in table widths, and how long to rest).
      let path = 0;
      for (let frame = 1; frame <= Math.min(result.count - 1, 30); frame++) {
        const at = frame * dice.length * 7;
        const before = (frame - 1) * dice.length * 7;
        path += Math.hypot(result.frames[at] - result.frames[before], result.frames[at + 2] - result.frames[before + 2]);
      }
      (window as unknown as { __krakenDice?: unknown }).__krakenDice = { thrown, table: { width, depth }, firstHalfSecond: path / width, seconds: result.count / 60 };
      wake();
    },
    // Shadow dice: dark unmarked silhouettes rolled across the table when a hidden / GM / Dice Tower
    // roll happens — players see dice tumble across the screen with zero clue what they landed on.
    shadowThrow(roll: ShadowRoll) {
      const dice: Die[] = roll.sides
        .flatMap((sides): Die[] =>
          sides === 100
            ? [{ kind: "d100tens", label: "" }, { kind: "d100", label: "" }]
            : sides === 66
              ? [{ kind: "d6", label: "" }, { kind: "d6", label: "" }]
              : sides === FATE_SIDES
                ? [{ kind: "d6", label: "" }]
                : sides === 2 || sides === 3
                  ? [{ kind: "d6", label: "" }]
                  : SHAPED.has(sides)
                    ? [{ kind: `d${sides}` as ShapeKind, label: "" }]
                    : [],
        )
        .slice(0, MAX_DICE);
      if (dice.length === 0) return;
      const thrown = roll.throw ?? defaultThrow();
      const now = performance.now();
      const already: OnTable[] = light
        ? []
        : throws.map((item) => {
            const from = Math.max(0, Math.floor((now - item.start) / FRAME_MS));
            const landsAt = item.landed || item.start + item.count * FRAME_MS;
            return { kinds: item.dice.map((die) => die.kind), frames: item.frames, count: item.count, from, until: Math.max(0, Math.floor((landsAt + HOLD_MS + SHRINK_MS - now) / FRAME_MS)) };
          });
      const result = simulate(dice, thrown, width, depth, undefined, already, { light });
      const groups = dice.map((die) => {
        const group = buildShadowDie(die.kind);
        scene.add(group);
        return group;
      });
      const labels = dice.map((die) => model(die.kind).shape.values.map(() => ""));
      let onTable = throws.reduce((sum, item) => sum + item.groups.length, 0) + groups.length;
      for (const item of throws) {
        if (onTable <= maxOnTable) break;
        if (!item.landed) continue;
        const t = performance.now();
        if (t - item.landed < HOLD_MS) item.landed = t - HOLD_MS;
        onTable -= item.groups.length;
      }
      throws.push({ line: null, look: diceStore.settings().look, last: groups.map(() => new THREE.Vector3(Infinity, 0, 0)), dice, labels, groups, frames: result.frames, count: result.count, hits: result.hits, played: 0, start: performance.now(), landed: 0, secret: true, shadow: true });
      host.dataset.shadowThrows = String((Number(host.dataset.shadowThrows) || 0) + 1);
      wake();
    },
    // Dice into the tower: they tumble over and drop in; nobody sees them land.
    towerDrop(drop: TowerDrop) {
      const look = diceStore.settings().look;
      const to = new THREE.Vector3(drop.to.x / unit, 0.4, drop.to.y / unit);
      // A Fate die (FATE_SIDES) is a d6 with plus, minus and blank faces.
      const dice = drop.sides
        .flatMap((sides): { kind: ShapeKind; fate?: boolean }[] => (sides === 100 ? [{ kind: "d100tens" }, { kind: "d100" }] : sides === FATE_SIDES ? [{ kind: "d6", fate: true }] : sides === 2 || sides === 3 ? [{ kind: "d6" }] : SHAPED.has(sides) ? [{ kind: `d${sides}` as ShapeKind }] : []))
        .slice(0, MAX_DICE);
      if (dice.length === 0) return;
      const groups = dice.map(({ kind, fate }) => {
        const group = buildDie(kind, kind === "d100tens" ? tensLook(look) : look, fate ? FATE_FACES : model(kind).shape.values);
        scene.add(group);
        return group;
      });
      const from = groups.map((_, index) => new THREE.Vector3(drop.from.x * width + (index % 3) * 0.9, 1.2, drop.from.y * depth + Math.floor(index / 3) * 0.9));
      const spin = groups.map(() => new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14));
      flights.push({ groups, from, to, spin, start: performance.now(), look, last: groups.map(() => new THREE.Vector3(Infinity, 0, 0)) });
      wake();
    },
    dispose() {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      stopSize();
      throws.forEach((item) => {
        removeGroups(item.groups);
        if (item.line) rolling.landed(item.line);
      });
      flights.forEach((flight) => removeGroups(flight.groups));
      effects.dispose();
      lighting?.dispose();
      catcher?.geometry.dispose();
      catcher?.material.dispose();
      renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
      renderer.domElement.removeEventListener("webglcontextrestored", onContextRestored);
      renderer.dispose();
      renderer.forceContextLoss();
      pmrem?.dispose();
      renderer.domElement.remove();
      disposePopOutMirrors();
    },
  };
}

// The layer over the whole window that the dice roll on. Clicks go through it.
export default function DiceLayer({ holdSeconds, naturalTests, ruleset }: { holdSeconds?: number; naturalTests?: string[]; ruleset?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const quality = useSyncExternalStore(dicePerf.subscribe, dicePerf.effective);
  useEffect(() => {
    const seconds = Number(holdSeconds);
    HOLD_MS = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 2600;
  }, [holdSeconds]);
  useEffect(() => {
    NATURAL_TESTS = naturalTests;
  }, [naturalTests]);
  useEffect(() => {
    ACTIVE_RULESET = ruleset ?? "";
  }, [ruleset]);
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    // Shown before the engine measures it (a popover not yet shown has no size).
    try {
      if (typeof element.showPopover === "function" && !element.matches(":popover-open")) element.showPopover();
    } catch {
      // Fallback: .dice-layer is portaled to document.body at z-index 2147483647.
    }
    let engine: ReturnType<typeof createEngine>;
    try {
      engine = createEngine(element, quality === "light");
    } catch {
      return; // No WebGL: results show at once, as without 3D dice.
    }
    // Over everything: the browser's top layer, which no window, panel, menu, tooltip, or modal dialog
    // can ever cover. Re-raised on every roll AND whenever any other popover or modal <dialog> enters
    // the top layer so dice can never slip underneath anything.
    let raising = false;
    const raise = () => {
      if (raising || !element.isConnected || typeof element.showPopover !== "function") return;
      raising = true;
      try {
        if (element.matches(":popover-open")) element.hidePopover();
        element.showPopover();
      } catch {
        // Fallback: .dice-layer stays portaled to document.body at z-index 2147483647.
      } finally {
        raising = false;
      }
    };
    raise();
    const onAnyToggle = (event: Event) => {
      if (raising || event.target === element) return;
      const state = (event as ToggleEvent).newState;
      if (state === "open" || !element.matches(":popover-open")) raise();
    };
    const onDialogOpen = new MutationObserver((records) => {
      if (raising) return;
      for (const rec of records) {
        if (rec.target instanceof HTMLDialogElement && rec.target.open) {
          raise();
          return;
        }
      }
    });
    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible" && element.isConnected && typeof element.showPopover === "function" && !element.matches(":popover-open")) {
        raise();
      }
    };
    document.addEventListener("toggle", onAnyToggle, true);
    onDialogOpen.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open"] });
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    const detach = rolling.attach();
    const drain = () => {
      const lines = rolling.take();
      if (lines.length) raise();
      lines.forEach((line) => engine.throwLine(line));
    };
    drain();
    const stopRolling = rolling.subscribe(drain);
    const stopTower = tower.subscribe((drop) => {
      raise();
      engine.towerDrop(drop);
    });
    const stopShadow = shadow.subscribe((roll) => {
      raise();
      engine.shadowThrow(roll);
    });
    return () => {
      document.removeEventListener("toggle", onAnyToggle, true);
      onDialogOpen.disconnect();
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
      stopRolling();
      stopTower();
      stopShadow();
      detach();
      engine.dispose();
    };
  }, [quality]);
  const layer = <div className="dice-layer" ref={host} aria-hidden="true" {...({ popover: "manual" } as object)} />;
  return typeof document !== "undefined" ? createPortal(layer, document.body) : layer;
}
