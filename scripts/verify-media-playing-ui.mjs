// The media player's Playing list in the real app: a tavern's loop and music at once, each shown; the music stopped
// on its own (the loop plays on) and played again; and a sound dropped into a page's words drawn as a sound.
//   node scripts/verify-media-playing-ui.mjs [screenshot.png]
import "./loopback.mjs";
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import readline from "node:readline";
import { _electron as electron } from "playwright-core";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const shot = process.argv[2];
const profile = mkdtempSync(path.join(tmpdir(), "maelstrom-media-playing-ui-"));
const home = path.join(profile, "home");
execFileSync(process.execPath, ["scripts/build-sound-packs.mjs", "sound-packs/Placeholder", path.join(home, "Sound Packs"), "--name", "Placeholder", "--official"], { stdio: "ignore" });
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
const settle = (ms = 500) => new Promise((resolve) => setTimeout(resolve, ms));
try {
  await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "check", version: "1" } });
  const campaign = await tool("kraken_campaign_create", { name: "Media playing UI", ruleset: "D&D 5E" });
  await tool("kraken_host", { campaignId: campaign.id, port: 47395, password: "pw" });
  await page.waitForSelector("text=Hosting");
  await page.evaluate(() => localStorage.removeItem("kraken-media-player"));
  const loop = (await tool("kraken_sound", { action: "list", kind: "ambience", search: "Tavern" })).sounds[0].id;
  await tool("kraken_sound", { action: "ambience", do: "add", id: loop });
  await tool("kraken_sound", { action: "music", do: "play", id: "music/Tavern" });
  await page.waitForSelector('[data-action="media-playing"]:has-text("2")');
  await page.click('[data-action="media-playing"]');
  await page.waitForSelector(".media-playing:popover-open");
  const rows = await page.$$eval(".media-playing-row", (items) => items.map((item) => item.getAttribute("data-playing")));
  assert(rows.length === 2 && rows.some((id) => id.startsWith("music/Tavern/")) && rows.includes(loop), `both sounds listed: ${rows}`);
  if (shot) await page.screenshot({ path: shot });
  // Someone says something strange: the music stops, the tavern's chatter goes on.
  await page.click('.media-playing-row[data-playing^="music/"] [data-action="playing-stop"]');
  await settle();
  let scape = await tool("kraken_sound", { action: "scape" });
  assert(!scape.music && scape.ambience.some((item) => item.id === loop), `the music stopped, the loop plays on: ${JSON.stringify(scape)}`);
  await page.waitForSelector('[data-action="playing-music-again"]');
  await page.click('[data-action="playing-music-again"]');
  await settle();
  scape = await tool("kraken_sound", { action: "scape" });
  assert(scape.music?.id.startsWith("music/Tavern/") && scape.ambience.length === 1, `the music back on: ${JSON.stringify(scape)}`);
  // And one loop of two stopped on its own.
  await page.click('.media-playing-row[data-playing="' + loop + '"] [data-action="playing-stop"]').catch(async () => {
    await page.click('[data-action="media-playing"]');
    await page.click('.media-playing-row[data-playing="' + loop + '"] [data-action="playing-stop"]');
  });
  await settle();
  scape = await tool("kraken_sound", { action: "scape" });
  assert(scape.ambience.length === 0 && scape.music, `the loop stopped, the music plays on: ${JSON.stringify(scape)}`);
  await tool("kraken_sound", { action: "music", do: "stop" });

  // A sound in a page's words, as the page draws it: its speaker and colour.
  const look = await page.evaluate(() => {
    const host = document.createElement("div");
    host.className = "book-text";
    host.innerHTML = '<a class="book-link kraken kraken-sound" data-sound-id="ambience/Temple/temple-1.mp3">temple 1</a>';
    document.body.append(host);
    const link = host.querySelector("a");
    const style = getComputedStyle(link);
    const icon = getComputedStyle(link, "::before");
    const out = { color: style.color, border: style.borderTopStyle, icon: icon.maskImage || icon.webkitMaskImage, width: icon.width };
    host.remove();
    return out;
  });
  assert(look.color === "rgb(111, 224, 192)" && look.border === "solid" && /svg/.test(look.icon) && look.width !== "auto", `a sound link has its speaker and colour: ${JSON.stringify(look)}`);
  console.log("MEDIA_PLAYING_UI_OK loop and music listed; music stopped alone and back; a loop stopped alone; a page's sound link drawn as a sound");
} finally {
  child.kill();
  await app.close();
}
