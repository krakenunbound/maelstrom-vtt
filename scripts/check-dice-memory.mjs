// Run the actual die builder and WebGL renderer. Count renderer textures
// after repeated colour changes, including a die still rolling in the scene.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { CHROME } from "./lib/chrome.mjs";

const bundle = await build({
  stdin: { resolveDir: process.cwd(), contents: `
    import * as THREE from "three";
    import { buildDie, model } from "./src/dice/models";
    import { dicePacks } from "./src/dice/dicePacks";
    import { rolling } from "./src/dice/diceStore";
    import { sound } from "./src/sound/soundEngine";
    window.testDice = { THREE, buildDie, model, dicePacks, rolling, sound };
  ` },
  bundle: true, write: false, platform: "browser", format: "iife",
});
const browser = await chromium.launch({ headless: true, executablePath: CHROME, args: ["--mute-audio", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage();
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const result = await page.evaluate(() => {
    const { THREE, buildDie, model, dicePacks } = window.testDice;
    const renderer = new THREE.WebGLRenderer({ antialias: false });
    renderer.setSize(128, 128);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
    camera.position.z = 3;
    scene.add(new THREE.AmbientLight(0xffffff, 2));
    const values = model("d20").shape.values;
    const make = i => buildDie("d20", {
      theme: "classic", material: "plastic", accent: "#ffa500", font: "classic",
      body: "#" + (0x101010 + i).toString(16), ink: "#" + (0xff0000 + i).toString(16),
    }, values);
    const live = make(0);
    scene.add(live);
    const map = live.children[1].material.map;
    let disposed = 0;
    map.addEventListener("dispose", () => disposed++);
    const render = () => { renderer.render(scene, camera); return renderer.info.memory.textures; };
    const initial = render();
    const pixels = () => {
      const gl = renderer.getContext();
      const buf = new Uint8Array(128 * 128 * 4);
      gl.readPixels(0, 0, 128, 128, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      return buf;
    };
    const before = pixels();
    const counts = [];
    for (let i = 1; i <= 24; i++) {
      const die = make(i);
      die.position.x = 0.5;
      scene.add(die);
      counts.push(render());
      scene.remove(die);
    }
    const held = render();
    const same = pixels().every((v, i) => v === before[i]);
    const activeDisposed = disposed;
    scene.remove(live);
    const retired = render();
    dicePacks.disconnect();
    const left = render();
    // Reloading packs while two dice share an inclusion must keep both the
    // material and the geometry alive until the second die leaves the scene.
    const glass = () => buildDie("d20", {
      theme: "classic", material: "glass", inclusion: "crystal", body: "#0e194f",
      accent: "#aaffff", font: "classic", ink: "#ffffff"
    }, values);
    const a = glass(), b = glass();
    scene.add(a, b);
    const crystal = a.children[2];
    if (crystal.material !== b.children[2].material || crystal.geometry !== b.children[2].geometry)
      throw Error("Missing shared inclusion");
    const shared = { material: 0, geometry: 0 };
    for (const key of Object.keys(shared)) crystal[key].addEventListener("dispose", () => shared[key]++);
    dicePacks.disconnect();
    scene.remove(a);
    if (shared.material || shared.geometry) throw Error("Disposed a shared resource too early");
    scene.remove(b);
    renderer.dispose();
    renderer.forceContextLoss();
    return { initial, peak: Math.max(...counts), held, activeDisposed, retired, disposed, left, same, shared,
      visible: before.some((v, i) => i % 4 !== 3 && v > 0) };
  });
  console.log("d20 colour changes", result);
  assert(result.visible && result.same, "active die pixels must survive cache pressure");
  assert.equal(result.activeDisposed, 0);
  assert.equal(result.disposed, 1);
  assert(result.peak <= 200);
  assert.equal(result.left, 0);
  assert.deepEqual(result.shared, { material: 1, geometry: 1 });
  const timers = await page.evaluate(() => {
    const { rolling, sound } = window.testDice;
    const pending = new Map();
    const original = { setTimeout, clearTimeout };
    let id = 0;
    window.setTimeout = (fn, ms) => { pending.set(++id, { fn, ms }); return id; };
    window.clearTimeout = key => pending.delete(key);
    const played = [];
    sound.play = async file => { played.push(file); };
    const line = { id: "r", at: 1, roll: { terms: [{ kind: "dice", sides: 20, rolls: [2] }] } };
    const detach = rolling.attach();
    let calls = 0;
    try {
      for (let i = 0; i < 100; i++) {
        const item = { ...line, at: i };
        rolling.arrived(item);
        rolling.whenSettled(() => calls++);
        const cancel = rolling.whenSettled(() => { calls += 10000; });
        cancel();
        rolling.take();
        rolling.landed(item);
      }
      const afterRolls = pending.size;
      rolling.arrived(line);
      sound.lineArrived({ ...line, sound: "sfx/test/a.mp3", impact: "sfx/hit/b.mp3" });
      rolling.reset();
      sound.leaveTable();
      const afterReset = pending.size;
      sound.lineArrived({ ...line, sound: "sfx/test/a.mp3", impact: "sfx/hit/b.mp3" });
      const impact = [...pending.values()].map(item => item.ms);
      sound.leaveTable();
      rolling.arrived(line);
      rolling.whenLineLanded(line, () => calls++);
      detach();
      return { calls, afterRolls, afterReset, impact, played, remaining: pending.size };
    } finally {
      Object.assign(window, original);
    }
  });
  console.log("Roll and sound timers", timers);
  assert.deepEqual(timers, { calls: 101, afterRolls: 0, afterReset: 0, impact: [90], played: ["sfx/test/a.mp3"], remaining: 0 });
} finally {
  await browser.close();
}
