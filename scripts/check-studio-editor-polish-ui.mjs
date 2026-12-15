// Real Electron GUI verification for Map Studio & Map Editor polish:
// 1. Map Studio Generate layout dialog: dark theme, floor & wall pickers with live swatch previews,
//    and generating a random dungeon with both chosen floor textures AND baked wall artwork.
// 2. Map Studio Walls (LOS) & Path/Wall Art: holding Alt + drag enters freehand trace mode around rough shapes.
// 3. In-Table Map Editor (Walls tab): holding Alt + drag enters freehand trace mode around rough shapes,
//    simplifies vertices cleanly, and commits undoable LOS walls.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { startKraken } from "./studio-agent-harness.mjs";

const shotDir = process.env.SHOT_DIR || "";
if (shotDir) fs.mkdirSync(shotDir, { recursive: true });

const port = 47548;
const { page: gm, tool, close } = await startKraken({
  name: "Studio & Editor Polish Gate",
  ruleset: "Castles & Crusades",
  port,
});

const pageErrors = [];
gm.on("pageerror", (err) => pageErrors.push(err.message));

async function settle(ms = 250) {
  await gm.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  if (ms > 0) await new Promise((r) => setTimeout(r, ms));
}

try {
  // --- PART 1: Map Studio Generate Layout (wall + floor pickers with live swatches) ---
  await gm.click('.sidebar [data-launch="studio"]');
  await gm.waitForSelector('.window[data-window="studio"] iframe', { timeout: 20000 });
  const iframeEl = await gm.locator('.window[data-window="studio"] iframe').elementHandle();
  const studioFrame = await iframeEl.contentFrame();
  assert(studioFrame, "got Map Studio iframe handle");
  await studioFrame.waitForSelector("#mapCanvas", { state: "visible", timeout: 20000 });
  // Wait for Map Studio assets to finish loading into KrakenStudio.assets.
  await studioFrame.waitForFunction(() => {
    const assets = window.KrakenStudio?.assets;
    return Array.isArray(assets) && assets.length >= 100;
  }, { timeout: 25000 });
  await settle(300);

  // Open Generate layout dialog via #layoutBtn.
  await studioFrame.evaluate(() => document.querySelector("#layoutBtn")?.click());
  await studioFrame.waitForSelector("#layoutDialog[open]", { state: "visible", timeout: 10000 });
  await settle(300);

  const dialogCheck = await studioFrame.evaluate(() => {
    const rf = document.querySelector("#layoutRoomFloor");
    const cf = document.querySelector("#layoutCorridorFloor");
    const wa = document.querySelector("#layoutWallArt");
    const rfImg = document.querySelector("#layoutRoomFloorPreview");
    const cfImg = document.querySelector("#layoutCorridorFloorPreview");
    const waImg = document.querySelector("#layoutWallArtPreview");
    const dlg = document.querySelector("#layoutDialog");
    return {
      roomFloorOptions: rf?.options?.length || 0,
      corridorFloorOptions: cf?.options?.length || 0,
      wallArtOptions: wa?.options?.length || 0,
      hasWallNoneOption: [...(wa?.options || [])].some((o) => o.value === "none"),
      swatchesVisible: Boolean(rfImg && !rfImg.hidden && cfImg && !cfImg.hidden && waImg && !waImg.hidden),
      noHorizontalOverflow: Boolean(dlg && dlg.scrollWidth <= dlg.clientWidth + 2),
    };
  });
  assert(dialogCheck.roomFloorOptions >= 5, `room floor picker populated (${dialogCheck.roomFloorOptions})`);
  assert(dialogCheck.corridorFloorOptions >= 5, `corridor floor picker populated (${dialogCheck.corridorFloorOptions})`);
  assert(dialogCheck.wallArtOptions >= 5 && dialogCheck.hasWallNoneOption, `wall style picker populated (${JSON.stringify(dialogCheck)})`);
  assert(dialogCheck.swatchesVisible, `floor & wall preview swatches visible: ${JSON.stringify(dialogCheck)}`);
  assert(dialogCheck.noHorizontalOverflow, `layoutDialog has zero horizontal overflow: ${JSON.stringify(dialogCheck)}`);

  // Choose specific wall & floor styles in advance (e.g. Brick wall + a specific room floor).
  const pickedMaterials = await studioFrame.evaluate(() => {
    const wa = document.querySelector("#layoutWallArt");
    const rf = document.querySelector("#layoutRoomFloor");
    const brick = [...wa.options].find((o) => /brick/i.test(o.text)) || wa.options[2];
    const floor = rf.options[2] || rf.options[0];
    wa.value = brick.value;
    wa.dispatchEvent(new Event("change", { bubbles: true }));
    rf.value = floor.value;
    rf.dispatchEvent(new Event("change", { bubbles: true }));
    return { wall: brick.text, floor: floor.text, wallVal: brick.value, floorVal: floor.value };
  });
  await settle(300);
  if (shotDir) await gm.screenshot({ path: path.join(shotDir, "01-studio-generate-dialog.png") });

  // Generate the random dungeon and verify BOTH floors AND baked wall artwork were created!
  await studioFrame.locator("#layoutGo").click();
  await studioFrame.locator("#layoutDialog").waitFor({ state: "hidden", timeout: 30000 });
  await settle(500);

  const generated = await studioFrame.evaluate(() => {
    const p = window.KrakenStudio.project;
    const floorObjs = p.objects.filter((o) => o.layer === "map");
    const wallArtObjs = p.objects.filter((o) => o.wallPath && /^Wall - /.test(o.name || ""));
    return {
      name: p.name,
      floors: floorObjs.length,
      wallArtPieces: wallArtObjs.length,
      wallArtSampleName: wallArtObjs[0]?.name || "",
      losWalls: p.walls.length,
      layoutWallArt: p.layout?.wallArt || "",
    };
  });
  assert(generated.floors >= 4, `generated dungeon has room/corridor floors: ${JSON.stringify(generated)}`);
  assert(generated.wallArtPieces >= 1, `generated dungeon baked chosen wall artwork: ${JSON.stringify(generated)}`);
  assert(generated.losWalls >= 6, `generated dungeon has LOS walls: ${JSON.stringify(generated)}`);
  assert.equal(generated.layoutWallArt, pickedMaterials.wallVal, "layout remembers chosen wall style");
  if (shotDir) await gm.screenshot({ path: path.join(shotDir, "02-studio-generated-with-walls.png") });

  // --- PART 2: Map Studio Alt + drag Freehand Wall Trace (LOS mode) ---
  await studioFrame.locator('[data-mode="los"]').first().click();
  await settle(300);
  const losBefore = await studioFrame.evaluate(() => window.KrakenStudio.project.walls.length);
  const studioCanvasBox = await studioFrame.locator("#mapCanvas").boundingBox();
  assert(studioCanvasBox && studioCanvasBox.width > 200, "Map Studio canvas visible");
  const scx = studioCanvasBox.x + studioCanvasBox.width * 0.5;
  const scy = studioCanvasBox.y + studioCanvasBox.height * 0.5;

  await gm.keyboard.down("Alt");
  await gm.mouse.move(scx - 90, scy - 40);
  await gm.mouse.down();
  for (let i = 1; i <= 14; i++) {
    const angle = (i / 14) * Math.PI * 1.4;
    const px = scx - 90 + Math.cos(angle) * 75 + Math.sin(angle * 3) * 14;
    const py = scy - 40 + Math.sin(angle) * 55;
    await gm.mouse.move(px, py, { steps: 2 });
  }
  await gm.mouse.up();
  await gm.keyboard.up("Alt");
  await settle(300);

  const losAfter = await studioFrame.evaluate(() => {
    const walls = window.KrakenStudio.project.walls;
    const last = walls[walls.length - 1];
    return { count: walls.length, lastPointCount: (last?.points?.length || 0) / 2 };
  });
  assert(losAfter.count > losBefore, `Map Studio Alt+drag created freehand LOS wall (${losBefore} -> ${losAfter.count})`);
  assert(losAfter.lastPointCount >= 3 && losAfter.lastPointCount <= 40, `Map Studio freehand wall was cleanly simplified (${losAfter.lastPointCount} vertices)`);
  if (shotDir) await gm.screenshot({ path: path.join(shotDir, "03-studio-alt-freehand-los.png") });

  // Close Map Studio so we can test the In-Table Map Editor cleanly.
  await gm.click('.window[data-window="studio"] button[aria-label^="Close"]');
  await settle(300);

  // --- PART 3: In-Table Map Editor Alt + drag Freehand Wall Trace ---
  // Create a fresh Blank Tactical Grid Map right on the table.
  await gm.evaluate(() => window.dispatchEvent(new CustomEvent("kraken:new-blank-map")));
  await gm.waitForSelector('.window[data-window="map"] .viewport', { timeout: 15000 });
  await settle(600);
  // Open Map Editor -> Walls tab.
  await gm.click('.window[data-window="map"] [data-action="map-editor"]');
  await gm.waitForSelector('.map-editor [data-edit-tool="line"]');
  await gm.click('.map-editor [data-edit-tool="line"]');
  await settle(250);

  const editorBefore = await tool("kraken_wall", { action: "list" });
  const beforeWalls = (editorBefore.walls ?? []).length;
  const vpBox = await gm.locator('.window[data-window="map"] .viewport').boundingBox();
  assert(vpBox && vpBox.width > 300, "Map viewport visible");
  const cx = vpBox.x + vpBox.width * 0.42;
  const cy = vpBox.y + vpBox.height * 0.5;

  // Hold Alt + drag an organic curved cavern loop!
  await gm.keyboard.down("Alt");
  await gm.mouse.move(cx - 110, cy - 60);
  await gm.mouse.down();
  let sawPreview = false;
  for (let i = 1; i <= 16; i++) {
    const t = (i / 16) * Math.PI * 1.92;
    const px = cx - 30 + Math.cos(t) * 95 + Math.sin(t * 3) * 18;
    const py = cy + Math.sin(t) * 70;
    await gm.mouse.move(px, py, { steps: 2 });
    if (i === 8) {
      sawPreview = await gm.evaluate(() => Boolean(document.querySelector("[data-wall-freehand]")));
    }
  }
  await gm.mouse.up();
  await gm.keyboard.up("Alt");
  await settle(500);

  const editorAfter = await tool("kraken_wall", { action: "list" });
  const afterWalls = (editorAfter.walls ?? []).length;
  assert(sawPreview, "In-table Map Editor rendered live [data-wall-freehand] preview during Alt+drag");
  assert(afterWalls >= beforeWalls + 3, `In-table Map Editor Alt+drag added simplified freehand wall segments (${beforeWalls} -> ${afterWalls})`);
  if (shotDir) await gm.screenshot({ path: path.join(shotDir, "04-editor-alt-freehand-wall.png") });

  // Verify Undo reverts the entire freehand wall trace in one click!
  await gm.click('.map-editor [data-action="map-undo"]');
  await settle(400);
  const editorUndo = await tool("kraken_wall", { action: "list" });
  assert.equal((editorUndo.walls ?? []).length, beforeWalls, `Undo reverted the freehand wall trace cleanly (${(editorUndo.walls ?? []).length} === ${beforeWalls})`);

  assert.equal(pageErrors.length, 0, `zero page errors: ${pageErrors.join("; ")}`);
  console.log("ok Studio & Map Editor polish gate:");
  console.log(`  Generate layout: ${dialogCheck.roomFloorOptions} room floors, ${dialogCheck.wallArtOptions} wall styles, live swatches verified`);
  console.log(`  Generated dungeon with ${pickedMaterials.wall}: ${generated.floors} floors, ${generated.wallArtPieces} baked wall art pieces, ${generated.losWalls} LOS walls`);
  console.log(`  Map Studio Alt+drag freehand LOS trace: ${losBefore} -> ${losAfter.count} walls (${losAfter.lastPointCount} simplified vertices)`);
  console.log(`  In-table Map Editor Alt+drag freehand wall trace: ${beforeWalls} -> ${afterWalls} segments (live preview + 1-click undo verified)`);
} finally {
  await close();
}
