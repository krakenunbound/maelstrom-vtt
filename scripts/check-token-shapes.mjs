// Foundry's token options in Maelstrom: a creature's token picture picked at random from a folder of the GM's art
// (ten goblins, not all alike), tokens W x H squares (a cart 2 x 1) that snap, stop at walls and fit corridors by
// their rectangle, and large tokens on hex grids (size 2 on the corner three hexes share, size 3 on a hex's centre).
import "./loopback.mjs";
import { createRequire } from "node:module";
import { WebSocket } from "ws";
import * as geometry from "../shared/map/geometry.mjs";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");
const { callTool } = require("../electron/agent/tools.cjs");
const { createArtLibrary, defaultRoots } = require("../electron/artLibrary.cjs");
const { randomArtPick } = require("../electron/mapState.cjs");
const { mkdtempSync, mkdirSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const near = (a, b) => Math.abs(a - b) < 1e-6;

// --- geometry: W x H ----------------------------------------------------------
const plain = { width: 500, height: 300, padding: 0, grid: { size: 50, distance: 5 } };
{
  const f = geometry.footprint({ squares: 2, w: 2, h: 1 });
  assert(f.w === 2 && f.h === 1, `footprint of a cart ${JSON.stringify(f)}`);
  assert(geometry.footprint(3).w === 3 && geometry.footprint({ squares: 2 }).h === 2, "footprint of square tokens");
  // A 2 x 1 cart dropped at 61, 140: its two squares line up with the grid (x 0-100, y 100-150).
  const cart = geometry.snapCenter(plain, 61, 140, { w: 2, h: 1 });
  assert(cart.x === 50 && cart.y === 125, `2x1 snap ${JSON.stringify(cart)}`);
  const tall = geometry.snapCenter(plain, 61, 140, { w: 1, h: 2 });
  assert(tall.x === 75 && tall.y === 150, `1x2 snap ${JSON.stringify(tall)}`);
  // Square tokens snap as before.
  const two = geometry.snapCenter(plain, 61, 140, 2);
  assert(two.x === 50 && two.y === 150, `2-square snap unchanged ${JSON.stringify(two)}`);

  // A stub of wall down x = 200 from the top to y = 160: it reaches into the row y 150-200 but not its middle line.
  const stub = [{ id: "stub", x1: 200, y1: 0, x2: 200, y2: 160, sight: 20, move: 20, door: 0 }];
  const from = { x: 100, y: 175 };
  const cartMove = geometry.settleMove(plain, stub, {}, from, { x: 200, y: 175 }, { w: 2, h: 1 });
  assert(cartMove.blocked && cartMove.x === 150 && cartMove.y === 175, `the cart's rectangle would straddle the wall: stopped beside it ${JSON.stringify(cartMove)}`);
  // Control: a one-square token walks the same line past it (its centre's path is clear).
  const oneMove = geometry.settleMove(plain, stub, {}, { x: 75, y: 175 }, { x: 225, y: 175 }, 1);
  assert(!oneMove.blocked && oneMove.x === 225, `a square token passes ${JSON.stringify(oneMove)}`);
  // Its rectangle counts where it lands: dropped past the stub (its centre's line clear), it goes.
  const past = geometry.settleMove(plain, stub, {}, from, { x: 300, y: 175 }, { w: 2, h: 1 });
  assert(!past.blocked && past.x === 300, `the cart lands past the stub ${JSON.stringify(past)}`);
  // A doorway two squares wide (long jambs on the grid line x = 250, open from y 100 to 150... and a 2 x 1 cart in it).
  const jambs = [
    { id: "j1", x1: 250, y1: -2000, x2: 250, y2: 100, sight: 20, move: 20, door: 0 },
    { id: "j2", x1: 250, y1: 150, x2: 250, y2: 2000, sight: 20, move: 20, door: 0 },
  ];
  assert(!geometry.footprintBlocked(plain, jambs, {}, { x: 250, y: 125 }, { w: 2, h: 1 }), "a cart in a doorway of its height is not cut by the jambs");
  // A corridor one square high (walls on the grid lines y = 100 and y = 150): the cart fits and rolls along it.
  const corridor = [
    { id: "top", x1: 0, y1: 100, x2: 500, y2: 100, sight: 20, move: 20, door: 0 },
    { id: "bottom", x1: 0, y1: 150, x2: 500, y2: 150, sight: 20, move: 20, door: 0 },
  ];
  const rolled = geometry.settleMove(plain, corridor, {}, { x: 100, y: 125 }, { x: 300, y: 125 }, { w: 2, h: 1 });
  assert(!rolled.blocked && rolled.x === 300 && rolled.y === 125, `the cart fits its corridor ${JSON.stringify(rolled)}`);
  // Turned across it (1 x 2), it does not.
  assert(geometry.footprintBlocked(plain, corridor, {}, { x: 100, y: 125 }, { w: 1, h: 2 }), "a 1x2 token across the corridor is cut by its walls");
}
console.log("ok W x H geometry");

// --- geometry: hex sizes 2 and 3 ------------------------------------------------
for (const type of [2, 4]) {
  const hex = { width: 1000, height: 1000, padding: 0, grid: { size: 100, type, distance: 5 } };
  const kind = geometry.gridKind(hex);
  const radius = 100 / Math.sqrt(3);
  const drop = { x: 431, y: 377 };
  const { q, r } = geometry.hexOf(hex, drop.x, drop.y);
  const centre = geometry.hexCenter(hex, q, r);
  const one = geometry.snapCenter(hex, drop.x, drop.y, 1);
  assert(near(one.x, centre.x) && near(one.y, centre.y), `${kind}: size 1 on its hex's centre`);
  const three = geometry.snapCenter(hex, drop.x, drop.y, 3);
  assert(near(three.x, centre.x) && near(three.y, centre.y), `${kind}: size 3 on a hex's centre (that hex and its ring)`);
  const twoAt = geometry.snapCenter(hex, drop.x, drop.y, 2);
  // On a corner of its hex: one hex radius from the centres of exactly three hexes.
  const around = [];
  for (let dq = -3; dq <= 3; dq += 1) for (let dr = -3; dr <= 3; dr += 1) around.push(geometry.hexCenter(hex, q + dq, r + dr));
  const touching = around.filter((c) => Math.abs(Math.hypot(c.x - twoAt.x, c.y - twoAt.y) - radius) < 1e-6);
  assert(touching.length === 3, `${kind}: size 2 on the corner three hexes share (${touching.length})`);
  assert(Math.hypot(twoAt.x - drop.x, twoAt.y - drop.y) <= radius + 1e-6, `${kind}: size 2 snaps to a near corner`);
  // Each corner is a fixed point.
  const again = geometry.snapCenter(hex, twoAt.x + 1, twoAt.y + 1, 2);
  assert(near(again.x, twoAt.x) && near(again.y, twoAt.y), `${kind}: size 2 stays on its corner`);
}
console.log("ok hex sizes 2 and 3");

// --- random art: the pick ---------------------------------------------------------
{
  const ids = ["tokens/Goblins/a.png", "tokens/Goblins/b.png", "tokens/Goblins/c.png", "tokens/Orcs/a.png"];
  assert(randomArtPick("tokens/Goblins", ids, () => 0) === "tokens/Goblins/a.png", "forced first pick");
  assert(randomArtPick("tokens/Goblins/", ids, () => 0.999) === "tokens/Goblins/c.png", "forced last pick (a trailing slash is the same folder)");
  assert(randomArtPick("tokens/*/a.png", ids, () => 0.999) === "tokens/Orcs/a.png", "a wildcard");
  assert(randomArtPick("tokens/Gob", ids) === null && randomArtPick("", ids) === null, "a folder is a whole folder; none is none");
}

// --- random art and W x H on a live table ----------------------------------------
const fgData = mkdtempSync(path.join(tmpdir(), "kraken-shapes-"));
mkdirSync(path.join(fgData, "tokens", "Goblins"), { recursive: true });
for (const name of ["Goblin A", "Goblin B", "Goblin C"]) writeFileSync(path.join(fgData, "tokens", "Goblins", `${name}.png`), Buffer.from(name));
// The campaign's own pictures (@campaign/): a player is sent one only when it is in use.
const campaign = path.join(fgData, "campaign-art");
mkdirSync(path.join(campaign, "Pack"), { recursive: true });
for (const name of ["Hunter 1", "Hunter 2", "Hunter 3"]) writeFileSync(path.join(campaign, "Pack", `${name}.png`), Buffer.from(name));
const roots = [...defaultRoots(fgData), { dir: campaign, kind: "token", group: "This campaign", prefix: "@campaign/tokens/" }];

function connect(port, join) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const inbox = [];
    ws.on("message", (data) => inbox.push(JSON.parse(data.toString())));
    ws.on("error", reject);
    ws.on("open", () => ws.send(JSON.stringify({ type: "join", ...join })));
    const start = Date.now();
    const poll = setInterval(() => {
      const ok = inbox.find((m) => m.type === "ok");
      if (ok || Date.now() - start > 4000) {
        clearInterval(poll);
        if (ok) resolve({ ws, inbox, ok });
        else reject(new Error("join timed out"));
      }
    }, 10);
  });
}

const scene = {
  id: "yard",
  name: "Yard",
  width: 500,
  height: 300,
  padding: 0,
  backgroundColor: "#000",
  grid: { size: 50, type: 1, color: "#000", alpha: 0.2, distance: 5, units: "ft" },
  lights: [],
  tokens: [],
  walls: [{ id: "stub", x1: 200, y1: 0, x2: 200, y2: 160, sight: 20, move: 20, door: 0, ds: 0 }],
};

const server = createTableServer({ art: createArtLibrary({ base: fgData, roots }) });
const sockets = [];
try {
  const info = await server.listen({ port: 0, password: "" });
  const ctx = { table: () => server };
  const tool = async (name, args) => {
    const result = await callTool(name, args, ctx);
    const text = result.content[0].text;
    if (result.isError) throw new Error(text);
    return JSON.parse(text);
  };
  const dm = await connect(info.port, { name: "DM", password: "", hostToken: info.hostToken });
  const ann = await connect(info.port, { name: "Ann", password: "" });
  sockets.push(dm.ws, ann.ws);
  dm.ws.send(JSON.stringify({ type: "scene", scene }));
  // The scene is open once the GM is sent its map.
  const start = Date.now();
  while (!dm.inbox.some((m) => m.type === "map" && m.sceneId === "yard")) {
    if (Date.now() - start > 3000) throw new Error("waiting for the yard's map");
    await new Promise((resolve) => setTimeout(resolve, 15));
  }

  // A goblin whose tokens pick their picture from the Goblins folder: placed ten times, not all alike.
  const goblin = server.agent.records.create({ type: "npc", name: "Goblin", visibility: "gm", data: { tokenRandom: "tokens/Goblins" } }, server.agent.seat);
  const picks = [];
  for (let index = 0; index < 10; index += 1) picks.push((await tool("kraken_token_place", { recordId: goblin.id, col: index % 5, row: 5 })).artId);
  assert(picks.every((id) => /^tokens\/Goblins\/Goblin [ABC]\.png$/.test(id)), `every goblin's picture is from its folder ${JSON.stringify(picks)}`);
  assert(new Set(picks).size > 1, `ten goblins, not all alike ${JSON.stringify(picks)}`);
  // One named outright wins; randomArt on the place picks from that folder.
  const named = await tool("kraken_token_place", { recordId: goblin.id, art: "tokens/Goblins/Goblin B.png", col: 6, row: 5 });
  assert(named.artId === "tokens/Goblins/Goblin B.png", `art names the picture ${named.artId}`);
  const plainToken = await tool("kraken_token_place", { name: "Barrel", randomArt: "tokens/Goblins/*.png", col: 7, row: 5 });
  assert(/^tokens\/Goblins\//.test(plainToken.artId), "randomArt on a token with no record");
  // The GM's view says which picture and which folder; the picture is the token's own.
  const gmView = server.agent.map.viewFor({ role: "dm", name: "DM" }, "t");
  const shown = gmView.tokens.find((t) => t.id === named.id);
  assert(shown.artId === named.artId && shown.randomArt === "tokens/Goblins" && shown.art.includes(encodeURIComponent(named.artId)), `the GM's token view ${JSON.stringify(shown)}`);

  // The token menu's folder button (kraken_token_update randomArt + forRecord): a wolf picks from the campaign's Pack folder.
  const wolf = server.agent.records.create({ type: "npc", name: "Grey Stalker", visibility: "gm", data: {} }, server.agent.seat);
  const firstWolf = await tool("kraken_token_place", { recordId: wolf.id, col: 0, row: 4, hidden: false });
  assert(!firstWolf.artId, "no folder yet: no picture of its own");
  const turned = await tool("kraken_token_update", { id: firstWolf.id, randomArt: "@campaign/tokens/Pack", forRecord: true });
  assert(/^@campaign\/tokens\/Pack\/Hunter [123]\.png$/.test(turned.artId), `its picture picked from the folder ${turned.artId}`);
  assert(server.agent.records.get(wolf.id).data.tokenRandom === "@campaign/tokens/Pack", "the record keeps the folder for tokens placed later");
  const secondWolf = await tool("kraken_token_place", { recordId: wolf.id, col: 1, row: 4 });
  assert(/^@campaign\/tokens\/Pack\//.test(secondWolf.artId), "a wolf placed later picks from it too");
  // A player is sent a campaign picture a token on the map shows, and not one none does.
  const asset = ann.ok.you.assetToken;
  const fetchArt = (id) => fetch(`http://127.0.0.1:${info.port}/art/file?token=${asset}&id=${encodeURIComponent(id)}`).then((res) => res.status);
  assert((await fetchArt(turned.artId)) === 200, "Ann may load the wolf's picture on the map");
  const used = server.agent.map.tokens().map((t) => t.artId);
  const unused = ["Hunter 1", "Hunter 2", "Hunter 3"].map((name) => `@campaign/tokens/Pack/${name}.png`).find((id) => !used.includes(id));
  if (unused) assert((await fetchArt(unused)) === 403, "a campaign picture no token shows stays the GM's");
  assert((await tool("kraken_token_update", { id: firstWolf.id, art: "" })).artId === undefined, "art \"\": back to its record's picture");
  const off = await tool("kraken_token_update", { id: secondWolf.id, randomArt: "", forRecord: true });
  assert(!off.artId && !server.agent.records.get(wolf.id).data.tokenRandom, "randomArt \"\" with forRecord turns the folder off");
  let refused = "";
  try {
    await tool("kraken_token_update", { id: secondWolf.id, randomArt: "tokens/Nothing" });
  } catch (error) {
    refused = error.message;
  }
  assert(refused.includes("No pictures"), `an empty folder is refused: ${refused}`);
  console.log("ok random token art");

  // A cart 2 x 1 (kraken_token_place width/height): drawn and moved by its rectangle.
  const cart = await tool("kraken_token_place", { name: "Cart", width: 2, height: 1, col: 1, row: 3 });
  assert(cart.w === 2 && cart.h === 1 && cart.squares === 2 && cart.col === 1 && cart.row === 3, `the cart placed by its top-left square ${JSON.stringify(cart)}`);
  assert(cart.x === 100 && cart.y === 175, `its centre ${cart.x},${cart.y}`);
  const cartView = server.agent.map.viewFor({ role: "dm", name: "DM" }, "t").tokens.find((t) => t.id === cart.id);
  assert(cartView.w === 2 && cartView.h === 1, "the view carries its width and height");
  // As a player would move it (the GM's own moves go through walls): the stub cuts its rectangle at col 3.
  server.agent.map.update(cart.id, { owner: "Ann" }, server.agent.seat);
  const moved = await tool("kraken_token_move", { id: cart.id, col: 3, row: 3, asPlayer: true });
  assert(moved.blocked && moved.col === 2 && moved.row === 3, `the cart stops beside the wall ${JSON.stringify(moved)}`);
  // Its menu's W and H (kraken_token_update width/height): its top-left square stays.
  const turnedCart = await tool("kraken_token_update", { id: cart.id, width: 1, height: 2 });
  const cartAt = server.agent.map.squareOf(turnedCart);
  assert(turnedCart.w === 1 && turnedCart.h === 2 && cartAt.col === 2 && cartAt.row === 3 && turnedCart.x === 125 && turnedCart.y === 200, `turned 1 x 2 in place ${JSON.stringify(turnedCart)}`);
  const squareAgain = await tool("kraken_token_update", { id: cart.id, width: 2, height: 2 });
  assert(squareAgain.w === undefined && squareAgain.squares === 2, "the same both ways: square again");
  const wide = await tool("kraken_token_update", { id: cart.id, width: 4, height: 1 });
  assert(wide.w === 4 && wide.squares === 4, "a long serpent 4 x 1");
  // Only a width given: the height is its size in squares.
  const bench = await tool("kraken_token_place", { name: "Bench", width: 3, col: 0, row: 0 });
  assert(bench.w === 3 && bench.h === 1 && bench.squares === 3, `a width alone ${JSON.stringify(bench)}`);
  const sized = await tool("kraken_token_update", { id: cart.id, squares: 1 });
  assert(sized.w === undefined && sized.h === undefined && sized.squares === 1, "a size in squares makes it square");
  console.log("ok W x H tokens");
  console.log("TOKEN_SHAPES_OK");
} finally {
  for (const ws of sockets) ws.close();
  await server.stop();
}
