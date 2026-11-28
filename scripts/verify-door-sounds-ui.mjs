// Door kinds and their sounds in the real app (shared/map/doors.mjs). A Universal
// VTT map with one door is opened; the GM unlocks the map editor, clicks the
// door, and picks Door kind: Rusty metal. A player in Chrome (Aldric's) clicks
// the door: chat on both seats reads "Aldric opens the rusty metal door" and
// the player's browser fetches the rusty door's sound (a loose sound of the
// GM's in sfx/Doors/Rusty/Open). Closing it: the rusty door has no Close sound,
// so the sound pack's door slam plays (the Placeholder pack's
// sfx/Effects/Doors/Slam, the plain door's last fallback). Its own profile and
// Kraken home; the window at KRAKEN_WINDOW_AT (-2500,40 by default). The GM's own click opens it with the
// line "<the GM> opens the rusty metal door" and its sound, heard on the GM's screen.
import "./loopback.mjs";
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import readline from "node:readline";
import { _electron as electron, chromium } from "playwright-core";
import { CHROME } from "./lib/chrome.mjs";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function wav() {
  const data = Buffer.alloc(8000);
  for (let i = 0; i < 4000; i++) data.writeInt16LE(Math.round(Math.sin(i / 6) * 6000), i * 2);
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(8000, 24);
  head.writeUInt32LE(16000, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

const profile = mkdtempSync(path.join(tmpdir(), "kraken-door-sounds-"));
const home = path.join(profile, "home");
// The sound pack the app finds in Documents/Kraken VTT/Sound Packs (the Placeholder set), when it is on this computer.
const placeholder = path.join(homedir(), "Documents", "Kraken VTT", "Sound Packs", "Maelstrom-Sounds-Placeholder.kpack");
mkdirSync(path.join(home, "Sound Packs"), { recursive: true });
const havePack = existsSync(placeholder);
if (havePack) copyFileSync(placeholder, path.join(home, "Sound Packs", path.basename(placeholder)));
// The GM's own loose sound for a rusty door opening.
const rusty = path.join(profile, "assets", "sounds", "sfx", "Doors", "Rusty", "Open");
mkdirSync(rusty, { recursive: true });
writeFileSync(path.join(rusty, "rusty-open-1.wav"), wav());

const env = { ...process.env, KRAKEN_HOME: home, KRAKEN_WINDOW_AT: process.env.KRAKEN_WINDOW_AT ?? "-2500,40", KRAKEN_AGENT_FILE: path.join(profile, "agent.json"), KRAKEN_AGENT_PORT: "0" };
const app = await electron.launch({ args: [".", "--mute-audio", `--user-data-dir=${profile}`], cwd: process.cwd(), env });
const page = await app.firstWindow();
await page.setViewportSize({ width: 1500, height: 950 }).catch(() => undefined);
await page.waitForSelector("text=My Campaigns");
const child = spawn(process.execPath, ["electron/agent/mcp-stdio.cjs"], { env, stdio: ["pipe", "pipe", "inherit"] });
const answers = new Map();
readline.createInterface({ input: child.stdout }).on("line", (line) => {
  const message = JSON.parse(line);
  answers.get(message.id)?.(message);
});
let nextId = 0;
function rpc(method, params) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${method} timed out`)), 90000);
    answers.set(id, (message) => {
      clearTimeout(timer);
      if (message.error) reject(new Error(`${method}: ${message.error.message}`));
      else resolve(message.result);
    });
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
  });
}
async function tool(name, args = {}) {
  const result = await rpc("tools/call", { name, arguments: args });
  const text = result.content?.[0]?.text ?? "";
  if (result.isError) throw new Error(`${name}: ${text}`);
  return JSON.parse(text);
}
const settle = (ms = 400) => new Promise((resolve) => setTimeout(resolve, ms));
const failures = [];
page.on("pageerror", (error) => failures.push(error.message));
const gmFetched = [];
page.on("request", (request) => gmFetched.push(decodeURIComponent(request.url())));
let browser = null;
let gmLine = "";
const shots = { gm: path.join(tmpdir(), "kraken-door-sounds-gm.png"), editor: path.join(tmpdir(), "kraken-door-sounds-editor.png"), player: path.join(tmpdir(), "kraken-door-sounds-player.png"), menu: path.join(tmpdir(), "kraken-door-sounds-menu.png") };
try {
  await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "check", version: "1" } });
  const campaign = await tool("kraken_campaign_create", { name: "Door sounds", ruleset: "Worldbuilding" });
  const port = 47419;
  await tool("kraken_host", { campaignId: campaign.id, port, password: "pw" });
  await page.waitForSelector("text=Hosting");

  // A room with a closed door in its west wall (the Universal VTT map of verify-uvtt-map-ui).
  const P = (x, y) => ({ x, y });
  const uvtt = {
    format: 0.3,
    resolution: { map_origin: P(0, 0), map_size: P(14, 8), pixels_per_grid: 128 },
    line_of_sight: [[P(3, 3), P(3, 1), P(10, 1), P(10, 7), P(3, 7), P(3, 4)]],
    objects_line_of_sight: [],
    portals: [{ position: P(3, 3.5), bounds: [P(3, 4), P(3, 3)], rotation: 1.5708, closed: true, freestanding: false }],
    lights: [{ position: P(6.5, 4), range: 4, intensity: 1, color: "ffeccd8b", shadows: true }],
    environment: { baked_lighting: true, ambient_light: "ffffffff" },
    image: readFileSync(path.join(process.cwd(), "src", "assets", "great-hall.webp")).toString("base64"),
  };
  const file = path.join(profile, "Door_Hall.dd2vtt");
  writeFileSync(file, JSON.stringify(uvtt));
  await tool("kraken_open_adventure", { path: file });
  await page.waitForSelector(".map-toolbar");
  await settle(1200);
  const door = (await tool("kraken_wall", { action: "list", kind: "door" })).walls[0];
  assert(door && !door.doorKind, `one plain door: ${JSON.stringify(door)}`);

  // The GM: unlock the map, click the door with the select tool, pick Door kind: Rusty metal.
  await page.click('[data-action="map-editor"]');
  await page.waitForSelector(".edit-overlay");
  const selectTool = page.locator('.me-tools [title^="Select walls"]');
  if (await selectTool.count()) await selectTool.first().click();
  const box = await page.locator(".edit-overlay").boundingBox();
  const world = await page.$eval(".edit-overlay", (svg) => ({ x: svg.viewBox.baseVal.x, y: svg.viewBox.baseVal.y, width: svg.viewBox.baseVal.width, height: svg.viewBox.baseVal.height }));
  const at = { x: box.x + ((door.x1 + door.x2) / 2 - world.x) * (box.width / world.width), y: box.y + ((door.y1 + door.y2) / 2 - world.y) * (box.height / world.height) };
  await page.mouse.click(at.x, at.y);
  await page.waitForSelector('select[aria-label="Door kind"]', { timeout: 5000 });
  await page.selectOption('select[aria-label="Door kind"]', "rusty");
  await settle(600);
  await page.screenshot({ path: shots.editor });
  const set = (await tool("kraken_wall", { action: "list", kind: "door" })).walls[0];
  assert(set.doorKind === "rusty", `the editor set the door rusty: ${JSON.stringify(set)}`);
  assert((await page.$eval('select[aria-label="Door kind"]', (select) => select.value)) === "rusty", "the editor shows Rusty metal");
  await page.click('[data-action="map-editor"]');
  await settle(600);

  // A player (Aldric's) in Chrome opens the door by clicking it.
  await tool("kraken_line_of_sight", { on: true });
  const hero = await tool("kraken_record_create", { type: "character", name: "Aldric", owner: "Ann", visibility: "owner", data: {} });
  await tool("kraken_token_place", { recordId: hero.id, col: 2, row: 3 });
  browser = await chromium.launch({ args: ["--mute-audio", "--autoplay-policy=no-user-gesture-required"], executablePath: CHROME, headless: true });
  const seat = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  seat.on("pageerror", (error) => failures.push(`player: ${error.message}`));
  const fetched = [];
  seat.on("request", (request) => fetched.push(decodeURIComponent(request.url())));
  // What the table sends the player: sounds played to every seat.
  const soundsSent = [];
  const doorChat = [];
  seat.on("websocket", (socket) => socket.on("framereceived", (frame) => {
    try {
      const msg = JSON.parse(String(frame.payload));
      if (msg.type === "sound") soundsSent.push(msg.id);
      if (msg.type === "chat" && msg.door) doorChat.push(msg);
    } catch {
      /* not JSON */
    }
  }));
  await seat.goto(`http://127.0.0.1:${port}/`);
  await seat.fill('input[name="name"]', "Ann");
  await seat.fill('input[name="account-password"]', "test-pass");
  await seat.fill('input[name="password"]', "pw");
  await seat.click('button[type="submit"]');
  await seat.waitForSelector('.token[data-name="Aldric"]', { timeout: 15000 });
  await seat.waitForSelector(`[data-door="${door.id}"]`, { timeout: 10000 });
  await seat.click(`[data-door="${door.id}"]`, { force: true });
  await seat.waitForFunction(() => [...document.querySelectorAll(".chat-line")].some((line) => /Aldric\s+opens the rusty metal door/.test(line.textContent ?? "")), null, { timeout: 8000 });
  await page.waitForFunction(() => [...document.querySelectorAll(".chat-line")].some((line) => /Aldric\s+opens the rusty metal door/.test(line.textContent ?? "")), null, { timeout: 8000 });
  await settle(1000);
  assert(fetched.some((url) => url.includes("Doors/Rusty/Open/rusty-open-1.wav")), `the player's browser fetched the rusty door's sound: ${fetched.filter((url) => /sound/i.test(url)).slice(-5).join(" | ")}`);
  assert(gmFetched.some((url) => url.includes("Doors/Rusty/Open/rusty-open-1.wav")), `the GM hears it too: ${gmFetched.filter((url) => /sound/i.test(url)).slice(-5).join(" | ")}`);
  const opened = (await tool("kraken_wall", { action: "list", kind: "door" })).walls[0];
  assert(opened.ds === 1 || (await tool("kraken_map", {})).doors.some((item) => item.id === door.id && item.state === 1), "the door is open");
  await seat.screenshot({ path: shots.player });

  // Closed again: no rusty Close sound, so the plain door's fallback (the pack's slam) plays, and the line says so.
  await seat.click(`[data-door="${door.id}"]`, { force: true });
  await seat.waitForFunction(() => [...document.querySelectorAll(".chat-line")].some((line) => /Aldric\s+closes the rusty metal door/.test(line.textContent ?? "")), null, { timeout: 8000 });
  await settle(1000);
  if (havePack) assert(fetched.some((url) => url.includes("Effects/Doors/Slam/")), `the pack's door slam for the close: ${fetched.filter((url) => /sound/i.test(url)).slice(-5).join(" | ")}`);
  // The GM's own click (no voice): "<the GM> opens the rusty metal door" on both seats, and its sound out loud on the GM's.
  const openLines = (where) => where.$$eval(".chat-line", (lines) => lines.filter((line) => /opens the rusty metal door/.test(line.textContent ?? "")).map((line) => line.textContent ?? ""));
  const opensBefore = (await openLines(seat)).length;
  await page.click(`[data-door="${door.id}"]`, { force: true });
  for (let tries = 0; tries < 40 && (await openLines(seat)).length === opensBefore; tries++) await settle(200);
  const gmLines = await openLines(seat);
  assert(gmLines.length > opensBefore && !/Aldric/.test(gmLines.at(-1)), `the GM's click writes its line for the player: ${JSON.stringify(gmLines)}`);
  assert((await openLines(page)).length === gmLines.length, "and for the GM");
  gmLine = gmLines.at(-1).replace(/\s+/g, " ").trim();
  let peak = 0;
  for (let tries = 0; tries < 30; tries++) {
    await settle(100);
    peak = Math.max(peak, await page.evaluate(() => window.maelstromSoundPeak?.() ?? 0));
  }
  // (The GM's screen keeps a sound it has played, so the rusty door's is not fetched again: the line carries it, the peak hears it.)
  assert(/^sfx\/Doors\/Rusty\/Open\//.test(doorChat.filter((msg) => msg.door.action === "open").at(-1)?.sound ?? ""), "the GM's line carries the rusty door's sound");
  assert(peak > 0.01, `the GM's click is heard on the GM's screen: peak ${peak}`);
  assert((await tool("kraken_map", {})).doors.some((item) => item.id === door.id && item.state === 1), "the GM's click opened it");
  await page.screenshot({ path: shots.gm });

  // The GM right-clicks the door: its menu; Closes set to one sound of the library; closing the door plays that one.
  await page.click(`[data-door="${door.id}"]`, { button: "right", force: true });
  await page.waitForSelector(`[data-door-menu="${door.id}"] select[data-door-sound="close"] option[value="sfx/Doors/Rusty/Open/rusty-open-1.wav"]`, { state: "attached", timeout: 8000 });
  await page.selectOption(`[data-door-menu="${door.id}"] select[data-door-sound="close"]`, "sfx/Doors/Rusty/Open/rusty-open-1.wav");
  for (let tries = 0; tries < 30 && !(await tool("kraken_wall", { action: "list", kind: "door" })).walls[0].doorSounds?.close; tries++) await settle(200);
  assert((await tool("kraken_wall", { action: "list", kind: "door" })).walls[0].doorSounds?.close === "sfx/Doors/Rusty/Open/rusty-open-1.wav", "the menu set the door's own close sound");
  await page.screenshot({ path: shots.menu });
  await page.click(`[data-door-menu="${door.id}"] button:text-is("Done")`);
  const closesBefore = doorChat.length;
  await page.click(`[data-door="${door.id}"]`, { force: true });
  for (let tries = 0; tries < 40 && !doorChat.slice(closesBefore).some((msg) => msg.door.action === "close"); tries++) await settle(200);
  const ownClose = doorChat.slice(closesBefore).find((msg) => msg.door.action === "close");
  assert(ownClose?.sound === "sfx/Doors/Rusty/Open/rusty-open-1.wav", `the door's own close sound played: ${JSON.stringify(ownClose)}`);

  assert(failures.length === 0, `page errors: ${failures.join(" | ")}`);
  console.log(`ok door sounds ui: the GM set the door Rusty metal in the map editor; Ann's click wrote "Aldric opens the rusty metal door" on both seats and her browser fetched sfx/Doors/Rusty/Open; the GM heard it too; closing it wrote "closes the rusty metal door"${havePack ? " and played the pack's door slam" : ""}; the GM's own click wrote "${gmLine}" on both seats and was heard on the GM's screen (peak ${peak.toFixed(2)}); the door's right-click menu set its own close sound and closing it played that one. ${shots.editor} ${shots.player} ${shots.gm}`);
} finally {
  await browser?.close();
  child.kill();
  await app.close();
}
