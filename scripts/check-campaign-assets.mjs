// The campaign's own assets (Assets > This campaign, FG's campaign assets folder): a token or portrait added is kept
// in the campaign's Assets folder by kind and listed by kind; it goes into the campaign's export; the GM's art
// pickers list it (This campaign) and the GM is served it; a player is not, until it is used where they see it (a
// token of it on the map, a portrait on a sheet of theirs), and not once that token is hidden again. The agent tool
// adds and lists by kind, and the DM assistant may not hand it a path.
//   node scripts/check-campaign-assets.mjs
import "./loopback.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { WebSocket } from "ws";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");
const { createArtLibrary } = require("../electron/artLibrary.cjs");
const campaignAssets = require("../electron/campaignAssets.cjs");
const campaigns = require("../electron/campaigns.cjs");
const { listTools, callTool } = require("../electron/agent/tools.cjs");
const { touchesDisk } = require("../electron/assistant.cjs");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const folder = fs.mkdtempSync(path.join(os.tmpdir(), "kraken-campaign-assets-"));
const named = path.join(folder, "Documents", "Campaigns", "Saltmarsh");
const assets = path.join(named, "Assets");
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(24, 1)]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([20, 0, 0, 0]), Buffer.from("WEBPVP8 "), Buffer.alloc(12)]);
const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(28)]);
const art = createArtLibrary({ base: path.join(folder, "data"), roots: campaignAssets.artRoots(assets) });
const server = createTableServer({ ruleset: "Worldbuilding", art });
const connect = (port, join) =>
  new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    ws.on("message", (data) => {
      const msg = JSON.parse(data.toString());
      if (msg.type === "ok") resolve({ ws, you: msg.you, send: (body) => ws.send(JSON.stringify(body)) });
    });
    ws.on("error", reject);
    ws.on("open", () => ws.send(JSON.stringify({ type: "join", ...join })));
  });
const settle = (ms = 300) => new Promise((resolve) => setTimeout(resolve, ms));
let gm;
let player;
try {
  // Added by kind: kept in its folder, a name numbered when another picture has it, the same picture kept once.
  const shark = campaignAssets.add(assets, "tokens", "Sea Shark.png", PNG);
  assert(shark.id === "@campaign/tokens/Sea Shark.png" && fs.existsSync(path.join(assets, "tokens", "Sea Shark.png")), `a token in Assets/tokens: ${JSON.stringify(shark)}`);
  assert(campaignAssets.add(assets, "tokens", "Sea Shark.png", PNG).file === "Sea Shark.png", "the same picture keeps its file");
  const other = campaignAssets.add(assets, "tokens", "Sea Shark.png", Buffer.concat([PNG, Buffer.from([2])]));
  assert(other.file === "Sea Shark (2).png", `another picture of that name is numbered: ${other.file}`);
  const captain = campaignAssets.add(assets, "portraits", "..\\..\\Captain.webp", WEBP);
  assert(captain.id === "@campaign/portraits/Captain.webp" && fs.existsSync(path.join(assets, "portraits", "Captain.webp")), `a path in the name stays in the folder: ${JSON.stringify(captain)}`);
  const ghost = campaignAssets.add(assets, "portraits", "Ghost.webm", WEBM);
  let refused = "";
  try {
    campaignAssets.add(assets, "tokens", "evil.png", Buffer.from("<script>alert(1)</script>"));
  } catch (error) {
    refused = error.message;
  }
  assert(/not the picture/.test(refused), `a file that is not the picture its name says is refused: ${refused}`);
  try {
    campaignAssets.add(assets, "maps", "x.png", PNG);
    refused = "";
  } catch (error) {
    refused = error.message;
  }
  assert(/kind/.test(refused), "only tokens and portraits are kinds of their own");
  const tokens = campaignAssets.list(assets, "tokens");
  const portraits = campaignAssets.list(assets, "portraits");
  assert(tokens.every((item) => item.kind === "tokens") && tokens.some((item) => item.id === shark.id), `listed by kind: ${JSON.stringify(tokens)}`);
  assert(portraits.length === 2 && portraits.some((item) => item.id === ghost.id && item.video), `portraits by kind, a WebM a video: ${JSON.stringify(portraits)}`);

  // In the campaign's export: its named folder goes as maps/, Assets with it.
  const file = path.join(folder, "data", "campaigns.json");
  const made = campaigns.create(file, { name: "Saltmarsh", ruleset: "Worldbuilding" });
  const zipPath = path.join(folder, "out", "Saltmarsh.zip");
  campaigns.exportZip(file, { id: made.id, path: zipPath, maps: named });
  const { unzipSync } = require("fflate");
  const entries = Object.keys(unzipSync(new Uint8Array(fs.readFileSync(zipPath))));
  assert(entries.includes("maps/Assets/tokens/Sea Shark.png") && entries.includes("maps/Assets/portraits/Captain.webp"), `the export holds the assets: ${entries.join(", ")}`);
  const back = campaigns.importZip(file, { bytes: fs.readFileSync(zipPath), mapsFolder: (name) => path.join(folder, "Documents", "Campaigns", name) });
  assert(fs.existsSync(path.join(folder, "Documents", "Campaigns", back.campaign.name, "Assets", "tokens", "Sea Shark.png")), "and an import brings them back");

  const { port, hostToken } = await server.listen({ port: 0, password: "" });
  const base = `http://127.0.0.1:${port}`;
  gm = await connect(port, { name: "GM", hostToken });
  player = await connect(port, { name: "Ana" });
  const list = async (seat, kind) => (await fetch(`${base}/art/list?token=${seat.you.assetToken}&kind=${kind}`)).json();
  const fetchArt = (seat, id) => fetch(`${base}/art/file?token=${seat.you.assetToken}&id=${encodeURIComponent(id)}`).then((response) => response.status);

  // The GM's pickers list them under This campaign, and the GM is served them.
  assert((await list(gm, "token")).some((item) => item.id === shark.id && item.group === "This campaign"), "the GM's token picker lists it under This campaign");
  assert((await fetchArt(gm, shark.id)) === 200, "the GM is served it");
  // A player: not listed, not served while unused.
  assert(!(await list(player, "token")).some((item) => item.id.startsWith("@campaign/")) && !(await list(player, "portrait")).some((item) => item.id.startsWith("@campaign/")), "a player's picker never lists the campaign's own");
  assert((await fetchArt(player, shark.id)) === 403 && (await fetchArt(player, captain.id)) === 403, "a player cannot fetch an unused campaign asset");

  // Used where they see it: a token of it on the map, then hidden again.
  gm.send({ type: "scene", scene: { id: "deck", name: "Deck", width: 500, height: 300, padding: 0, backgroundColor: "#000", grid: { size: 50, type: 1, color: "#000", alpha: 0.2, distance: 5, units: "ft" }, lights: [], tokens: [], walls: [] } });
  await settle();
  const agent = server.agent;
  const seat = agent.seat;
  const sharkRecord = agent.records.create({ type: "npc", name: "Shark", data: { token: shark.id } }, seat);
  assert((await fetchArt(player, shark.id)) === 403, "a creature of it with no token on the map: still not");
  const placed = agent.map.place({ recordId: sharkRecord.id, name: "Shark", x: 75, y: 75 }, seat);
  assert((await fetchArt(player, shark.id)) === 200, "a token of it on the map: the player is served it");
  agent.map.update(placed.id, { hidden: true }, seat);
  assert((await fetchArt(player, shark.id)) === 403, "the token hidden: not any more");
  // A portrait on a sheet of theirs; another player's own, unseen, stays withheld.
  assert((await fetchArt(player, captain.id)) === 403, "the portrait unused");
  agent.records.create({ type: "character", name: "Captain", owner: "Ana", visibility: "owner", data: { portrait: captain.id } }, seat);
  assert((await fetchArt(player, captain.id)) === 200, "a portrait on the player's own sheet: served");
  // A creature only the GM sees, with no token out: withheld.
  agent.records.create({ type: "npc", name: "Spirit", visibility: "gm", data: { portrait: ghost.id } }, seat);
  assert((await fetchArt(player, ghost.id)) === 403, "on a GM-only creature with no token: not served");
  // Another player's character: its portrait shows to the whole table (the party sheet), and so does its still.
  agent.records.create({ type: "character", name: "Wraith", owner: "Bo", visibility: "owner", data: { portrait: ghost.id } }, seat);
  assert((await fetchArt(player, ghost.id)) === 200, "on another player's character: the table sees it");
  const still = campaignAssets.add(assets, "portraits", "Ghost.png", PNG);
  art.forget();
  assert((await fetchArt(player, still.id)) === 200, `a used WebM's still goes with it: ${still.id}`);

  // The agent tool: list by kind and add by a path on this computer (never for the DM assistant).
  const tool = listTools().find((item) => item.name === "kraken_campaign_assets");
  assert(tool, "kraken_campaign_assets exists");
  const ctx = {
    table: () => server,
    campaignAssets: {
      list: (kind) => ({ [kind ?? "tokens"]: campaignAssets.list(assets, kind ?? "tokens") }),
      add: (kind, name, bytes) => campaignAssets.add(assets, kind, name, bytes),
    },
  };
  const source = path.join(folder, "Kraken Eye.png");
  fs.writeFileSync(source, PNG.subarray(0, 20));
  const added = JSON.parse((await callTool("kraken_campaign_assets", { action: "add", kind: "tokens", path: source }, ctx)).content[0].text);
  assert(added.id === "@campaign/tokens/Kraken Eye.png", `the tool adds by path: ${JSON.stringify(added)}`);
  const listed = JSON.parse((await callTool("kraken_campaign_assets", { action: "list", kind: "tokens" }, ctx)).content[0].text);
  assert(listed.tokens.some((item) => item.id === added.id), "and lists it by kind");
  assert(touchesDisk("kraken_campaign_assets", { action: "add", kind: "tokens", path: source }) && !touchesDisk("kraken_campaign_assets", { action: "list", kind: "tokens" }), "the DM assistant may list, never add by a path");

  console.log("CAMPAIGN_ASSETS_OK the campaign's tokens and portraits: kept by kind in its Assets folder, listed by kind, in its export and import; the GM's pickers list them; a player gets one only in use (a visible token, a sheet they see), never unused or hidden; the agent tool adds by path and lists, never for the DM assistant");
} finally {
  gm?.ws.close();
  player?.ws.close();
  await server.close?.();
  fs.rmSync(folder, { recursive: true, force: true });
}
// The agent tools hold handles open (their modules' timers): done is done.
process.exit(0);
