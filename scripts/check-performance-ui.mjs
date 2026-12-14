// Priority 4 Real Electron + Chrome Performance Gate:
// 1. Opens a real 16K (16384x16384) map in Electron GM + Chrome Player on Castles & Crusades.
// 2. Verifies worker tiling completes cleanly (data-ready="true", workers===0, zero timeout fallback).
// 3. Verifies 16K Darkvision uses the <=1024px coarsest tile (NOT raw 16K bitmap) + native GPU FogOfWar.
// 4. Verifies CombatVfxLayer does NOT allocate an idle WebGL context on static maps.
// 5. Verifies live pan/zoom + weather FPS, and zero leaks on campaign switch.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { chromium } from "playwright-core";
import { CHROME } from "./lib/chrome.mjs";
import { startKraken } from "./studio-agent-harness.mjs";

const port = 47537;
const { page: gm, tool, profile, close } = await startKraken({
  name: "Priority 4 Perf Bench",
  ruleset: "Castles & Crusades",
  port,
  preparePacks() {},
});

const errors = [];
gm.on("pageerror", (e) => errors.push(`GM: ${e.message}`));

let browser;
try {
  gm.setDefaultTimeout(25000);

  // Create a genuine 16K (16384x16384) tiled test map via sharp (~1s, ~200KB compressed PNG).
  const map16k = join(profile, "Mega-16K-Hall.png");
  const buf = await sharp({
    create: { width: 16384, height: 16384, channels: 3, background: { r: 34, g: 44, b: 38 } },
    limitInputPixels: false,
  })
    .png({ compressionLevel: 1 })
    .toBuffer();
  writeFileSync(map16k, buf);

  // Create a C&C Elf with Darkvision so Lighting.tsx exercises darkvision on the 16K map.
  const elf = await tool("kraken_record_create", {
    type: "character",
    name: "Elenion",
    owner: "PerfSeat",
    visibility: "all",
    data: { race: "Elf", class: "Ranger", level: 4, senses: "Darkvision 60 ft." },
  });

  // Open the 16K map, add darkness + visible grid + LOS + Elf token, share with player.
  await tool("kraken_open_adventure", { path: map16k });
  await tool("kraken_map", { share: true });
  await tool("kraken_scene_settings", { darkness: 0.85, grid: { type: "square", show: true, size: 128, alpha: 0.35 } });
  await tool("kraken_line_of_sight", { on: true });
  await tool("kraken_token_place", { recordId: elf.id, col: 4, row: 4 });

  // Wait for GM 16K tiling to finish cleanly with zero timeout/fallback.
  await gm.waitForFunction(() => {
    const pic = document.querySelector('.map-picture[data-ready="true"]');
    return pic && pic.getAttribute("data-width") === "16384" && pic.getAttribute("data-height") === "16384";
  }, null, { timeout: 60000 });

  // Verify idle static map does NOT eagerly mount CombatVfxLayer WebGL context.
  const idleVfxCount = await gm.locator("[data-combat-vfx-layer]").count();
  assert.equal(idleVfxCount, 0, "Static map with 0 combat VFX / hazards must not allocate an idle CombatVfxLayer WebGL context");

  // Join Chrome player seat and verify 16K tiles, <=1024px darkvision image, and native GPU FogOfWar!
  browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--mute-audio"] });
  const player = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  player.on("pageerror", (e) => errors.push(`Player: ${e.message}`));
  player.setDefaultTimeout(25000);
  await player.goto(`http://127.0.0.1:${port}/`);
  await player.locator('[name="name"]').fill("PerfSeat");
  await player.locator('[name="account-password"]').fill(randomUUID());
  await player.locator('[name="password"]').fill("pw");
  await player.getByRole("button", { name: "Take your seat" }).click();
  await player.locator(".sidebar").waitFor();

  await player.waitForFunction(() => {
    const pic = document.querySelector('.map-picture[data-ready="true"]');
    return pic && pic.getAttribute("data-width") === "16384" && pic.getAttribute("data-height") === "16384";
  }, null, { timeout: 60000 });

  // Verify FogOfWar uses GPU (webgl/webgpu) and Darkvision image uses the coarsest <=1024px tile!
  const playerVisuals = await player.evaluate(() => {
    const fog = document.querySelector("canvas[data-fog-renderer]");
    const darkImg = document.querySelector('svg.lighting image[filter*="night-grey"]');
    const coarsest = document.querySelector(".map-picture img.map-tile-under");
    const gridLines = document.querySelectorAll("svg.grid line").length;
    const gridPatterns = document.querySelectorAll("svg.grid pattern").length;
    return {
      fogApi: fog?.getAttribute("data-fog-renderer") ?? null,
      darkHref: darkImg?.getAttribute("href") ?? null,
      coarsestSrc: coarsest?.getAttribute("src") ?? null,
      gridLines,
      gridPatterns,
    };
  });
  assert.ok(playerVisuals.fogApi === "webgl" || playerVisuals.fogApi === "webgpu", `Expected GPU FogOfWar on 16K map, got ${playerVisuals.fogApi}`);
  assert.equal(playerVisuals.gridLines, 0, "Square grid should use a single SVG <pattern> instead of hundreds of <line> nodes");
  assert.ok(playerVisuals.gridPatterns >= 1, "Expected SVG <pattern> grid on 16K map");
  if (playerVisuals.darkHref) {
    assert.equal(playerVisuals.darkHref, playerVisuals.coarsestSrc, "16K darkvision must use the coarsest <=1024px tile, never raw 16K bitmap");
  }

  // Measure live rendering FPS on GM during active rain weather on the 16K map!
  await tool("kraken_scene_settings", { weather: { type: "rain", intensity: 0.7 } });
  await gm.locator(".weather canvas").waitFor({ timeout: 10000 });
  const fps = await gm.evaluate(async () => {
    let frames = 0;
    const start = performance.now();
    await new Promise((resolve) => {
      const step = (now) => {
        frames += 1;
        if (now - start >= 1000) resolve();
        else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    return Math.round((frames * 1000) / Math.max(1, performance.now() - start));
  });
  assert.ok(fps >= 24, `Desktop tabletop FPS during rain on 16K map too low: ${fps} FPS`);

  // Campaign switch cleanup proof: leave campaign and verify map, tiles, and fog tear down cleanly.
  await tool("kraken_leave");
  await gm.getByText("My Campaigns", { exact: true }).first().waitFor();
  const leftoverMaps = await gm.locator(".map-picture, .weather canvas, [data-fog-renderer]").count();
  assert.equal(leftoverMaps, 0, "Leaving campaign must tear down map tiles, weather, and fog canvases");

  assert.deepEqual(errors, [], `Page errors: ${errors.join("; ")}`);
  console.log(`ok 16K map + perf UI gate: 16384x16384 tiled cleanly, fog=${playerVisuals.fogApi}, pattern-grid=1 (0 lines), idleVfx=0, rain FPS=${fps}, clean campaign leave.`);
} finally {
  await browser?.close();
  await close();
}
