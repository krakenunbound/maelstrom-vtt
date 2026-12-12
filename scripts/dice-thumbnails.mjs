// Regenerate with node scripts/dice-thumbnails.mjs --write after changing the stock
// art. Without --write this verifies a cold picker and tray in both quality modes.
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { writeFileSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { CHROME } from "./lib/chrome.mjs";

const bake = process.argv.includes("--write");
const [{ text }] = (await build({
  stdin: {
    resolveDir: process.cwd(),
    loader: "ts",
    contents: `
      import { PRESETS } from "./src/dice/diceStore";
      import { renderSets, renderTray, peekSets, keyOf } from "./src/dice/trayArt";
      import { dicePerf } from "./src/dice/perf";
      window.testArt = async (quality) => {
        dicePerf.setMode(quality);
        const looks = PRESETS.map(({name, ...look}) => ({ ...look, pips: Boolean(look.pips) }));
        const starter = looks[PRESETS.findIndex(p => p.name === "Classic Ruby")];
        const pictures = {};
        const tray = await renderTray(starter);
        for (const [side, src] of Object.entries(tray)) pictures[keyOf(starter, +side)] = src;
        const sets = await renderSets(looks);
        sets.forEach((src, i) => pictures[keyOf(looks[i], 20)] = src);
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        const size = quality === "light" ? 96 : 128;
        canvas.width = canvas.height = size;
        for (const src of Object.values(pictures)) {
          const image = new Image();
          image.src = src;
          await image.decode();
          if (image.width !== size || image.height !== size) throw Error("Bad thumbnail size");
          ctx.clearRect(0, 0, size, size);
          ctx.drawImage(image, 0, 0);
          const rgba = ctx.getImageData(0, 0, size, size).data;
          if (!rgba.some((v, i) => i % 4 === 3 && v > 50)) throw Error("Blank thumbnail");
        }
        const recolored = { ...starter, body: "#00ffee" };
        if (peekSets([recolored])[0]) throw Error("A custom color incorrectly matched a built-in");
        const contexts = window.glContexts;
        // A new look takes the live path once, with duplicate requests coalesced.
        const custom = await renderSets([recolored, recolored]);
        if (!custom[0] || custom[0] !== custom[1] || peekSets([recolored])[0] !== custom[0]) throw Error("Custom thumbnail cache mismatch");
        const preview = new Image();
        preview.src = custom[0];
        await preview.decode();
        if (preview.width !== size) throw Error("Custom preview size mismatch");
        const stop = new AbortController();
        stop.abort();
        const cancelled = await renderSets([{ ...starter, ink: "#ee7788" }], { signal: stop.signal });
        if (cancelled[0]) throw Error("Cancelled job was rendered");
        return { pictures, count: sets.length, cached: peekSets(looks).filter(Boolean).length, contexts, finalContexts: window.glContexts };
      };
    `,
  },
  bundle: true, write: false, define: { "process.env.NODE_ENV": '"production"' },
  plugins: bake ? [{
    name: "force-live-dice",
    setup(api) {
      api.onLoad({ filter: /thumbnails[\\/](full|light)\.json$/ }, () => ({ contents: "{}", loader: "json" }));
    },
  }] : [],
})).outputFiles;
const browser = await chromium.launch({ executablePath: CHROME, headless: true });
try {
  for (const quality of ["light", "full"]) {
    const page = await browser.newPage();
    page.on("pageerror", err => console.error(err.message));
    await page.route("http://maelstrom.test/", route => route.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
    await page.goto("http://maelstrom.test/");
    await page.evaluate(() => {
      window.glContexts = 0;
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (name, ...args) {
        if (name.startsWith("webgl")) window.glContexts++;
        return getContext.call(this, name, ...args);
      };
    });
    await page.addScriptTag({ content: text });
    const { pictures, count, cached, contexts, finalContexts } = await page.evaluate(q => window.testArt(q), quality);
    assert.equal(finalContexts, 1, "The live renderer should use one shared context");
    assert.equal(cached, count);
    assert.ok(count > 0 && Object.keys(pictures).length > count);
    if (bake) {
      assert.ok(contexts > 0);
      mkdirSync("src/dice/thumbnails", { recursive: true });
      writeFileSync(`src/dice/thumbnails/${quality}.json`, JSON.stringify(pictures, null, 2) + "\n");
    } else assert.equal(contexts, 0, "Stock dice created a WebGL context. Rebuild the thumbnails.");
    console.log(quality, count, "stock looks,", Object.keys(pictures).length, "unique pictures,", contexts, "WebGL contexts");
    await page.close();
  }
} finally {
  await browser.close();
}
