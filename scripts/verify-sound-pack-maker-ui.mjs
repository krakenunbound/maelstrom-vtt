// The Sound window's Make a pack in the real app: a sound dropped on a chat trigger's folder and one on a folder of
// the GM's own, a name, Create pack; the .kpack is in the Sound Packs folder and its sounds are in the library at once.
// Starts the app (throwaway profile and home, muted, on the left monitor) and drives it as an MCP client and the GM.
//   node scripts/verify-sound-pack-maker-ui.mjs [screenshot.png]
import "./loopback.mjs";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import readline from "node:readline";
import { _electron as electron } from "playwright-core";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const shot = process.argv[2];
const profile = mkdtempSync(path.join(tmpdir(), "maelstrom-pack-maker-ui-"));
const home = path.join(profile, "home");
const env = { ...process.env, KRAKEN_HOME: home, KRAKEN_AGENT_FILE: path.join(profile, "agent.json"), KRAKEN_AGENT_PORT: "0", KRAKEN_WINDOW_AT: process.env.KRAKEN_WINDOW_AT ?? "-2500,40" };
const app = await electron.launch({ args: [".", "--mute-audio", `--user-data-dir=${profile}`], cwd: process.cwd(), env });
const page = await app.firstWindow();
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
// A sound file dropped from the desktop onto a folder's row.
const dropOn = (folder, name) =>
  page.evaluate(
    ([where, file]) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 0, ...Array.from(file, (c) => c.charCodeAt(0))])], file, { type: "audio/mpeg" }));
      const row = document.querySelector(`[data-pack-folder="${where}"]`);
      row.dispatchEvent(new DragEvent("dragover", { dataTransfer: transfer, bubbles: true, cancelable: true }));
      row.dispatchEvent(new DragEvent("drop", { dataTransfer: transfer, bubbles: true, cancelable: true }));
    },
    [folder, name],
  );

try {
  await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "check", version: "1" } });
  const campaign = await tool("kraken_campaign_create", { name: "Pack Maker UI", ruleset: "5E" });
  await tool("kraken_host", { campaignId: campaign.id, port: 47394, password: "pw" });
  await page.waitForSelector("text=Hosting");
  await tool("kraken_windows", { action: "open", kind: "sound" });
  await page.click('[data-tab="pack"]');
  await page.waitForSelector('[data-window="sound-pack-maker"]');
  assert((await page.$$("[data-pack-folder]")).length > 300, "every folder Maelstrom listens for is listed");

  // A sword's hit, found by searching.
  await page.fill('[aria-label="Find a folder"]', "sword/hit");
  await page.waitForSelector('[data-pack-folder="sfx/Weapons/Sword/Hit"]');
  await dropOn("sfx/Weapons/Sword/Hit", "my-clang.mp3");
  await page.waitForSelector('[data-pack-folder="sfx/Weapons/Sword/Hit"] [data-count="1"]');

  // A folder of the GM's own under music.
  await page.fill('[aria-label="Find a folder"]', "");
  await page.fill('[data-field="own-music"]', "Barrow Theme");
  await page.press('[data-field="own-music"]', "Enter");
  await page.waitForSelector('[data-pack-folder="music/Barrow Theme"]');
  await dropOn("music/Barrow Theme", "barrow-theme.mp3");
  await page.waitForSelector('[data-pack-folder="music/Barrow Theme"] [data-count="1"]');

  // A folder's +: Explorer opens that folder of the draft (the system's opener stands in, so no window opens).
  await app.evaluate(({ shell }) => {
    shell.openPath = async (where) => {
      globalThis.__opened = where;
      return "";
    };
  });
  await page.click('[data-pack-folder="music/Barrow Theme"] [data-action="pack-add"]');
  await page.waitForSelector(".pack-maker-note:has-text('folder is open')");
  const opened = await app.evaluate(() => globalThis.__opened);
  assert(typeof opened === "string" && opened.split(path.sep).join("/").endsWith("Sound Packs/Make a pack/music/Barrow Theme"), `the + opens that folder: ${opened}`);

  await page.fill('[data-field="pack-name"]', "Barrow Sounds");
  await page.press('[data-field="pack-name"]', "Enter");
  await page.waitForSelector("[data-pack-summary]:has-text('Barrow Sounds.kpack')");
  const state = await tool("kraken_sound_pack_maker", { action: "state" });
  assert(state.sounds === 2 && state.name === "Barrow Sounds", `the window and the tool share the draft: ${JSON.stringify(state)}`);
  if (shot) await page.screenshot({ path: shot });

  await page.click('[data-action="pack-make"]');
  await page.waitForSelector(".pack-maker-note:has-text('Made Barrow Sounds')");
  assert(existsSync(path.join(state.packsFolder, "Barrow Sounds.kpack")), "the pack is in the Sound Packs folder");
  const library = await tool("kraken_sound", { action: "list", search: "Barrow" });
  assert(library.sounds.some((item) => item.id === "music/Barrow Theme/barrow-theme.mp3"), `its sounds are in the library at once: ${JSON.stringify(library.sounds)}`);
  const packs = await tool("kraken_sound", { action: "packs" });
  assert(packs.packs.some((item) => item.name === "Barrow Sounds" && item.sounds === 2), "and it is listed with the sound packs");
  assert((await tool("kraken_sound_pack_maker", { action: "state" })).sounds === 2, "the draft stays, to change and make again");
  const dir = await tool("kraken_sound_pack_maker", { action: "dir", folder: "music/Barrow Theme" });
  assert(dir.path.split(path.sep).join("/").endsWith("Sound Packs/Make a pack/music/Barrow Theme"), `its folder on disk is in the Sound Packs folder: ${dir.path}`);
  console.log("SOUND_PACK_MAKER_UI_OK dropped on a trigger's folder and an own folder, named, made; the library reads it");
} finally {
  child.kill();
  await app.close();
}
