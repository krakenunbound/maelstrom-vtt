// Build a portable, network-free test from the same renderer the player uses.
// node scripts/build-dice-check.mjs <output.html>
import { build } from "esbuild";
import { writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { CHROME } from "./lib/chrome.mjs";
import { pathToFileURL } from "node:url";

const out = process.argv[2];
if (!out?.endsWith(".html")) throw Error("Supply an output .html path");
const [{ text: code }] = (await build({
  stdin: {
    resolveDir: process.cwd(),
    loader: "tsx",
    contents: `
import { createRoot } from "react-dom/client";
import { PRESETS } from "./src/dice/diceStore";
import { renderTray, renderSets } from "./src/dice/trayArt";
import DicePreview from "./src/dice/DicePreview";
import { dicePerf } from "./src/dice/perf";
const byId = id => document.getElementById(id);
const looks = PRESETS.map(({name, ...item}) => ({ ...item, pips: Boolean(item.pips) }));
const starter = PRESETS.findIndex(p => p.name === "Classic Ruby");
const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
const root = createRoot(byId("live"));
const status = byId("status");
const button = byId("run");
const report = byId("report");

const set = (id, text) => byId(id).textContent = text;
function showDie(index) {
  const item = PRESETS[index];
  root.render(<DicePreview look={looks[index]} />);
  set("name",item.name);
}
function picture(src, name) {
  const img = new Image();
  img.alt = name;
  img.title = name;
  img.src = src;
  return img;
}
let running = false;
let hidden = false;
document.addEventListener("visibilitychange", () => {
  if (running && document.hidden) hidden = true;
});
async function run() {
  if (running) return;
  running = true;
  button.disabled = true;
  hidden = false;
  byId("result").hidden = true;
  status.textContent = "Loading the stock tray and picker…";
  await frame();
  await frame();
  const start = performance.now();
  let previous = start;
  let worst = 0;
  let over = 0;
  let active = true;
  const tick = () => {
    const now = performance.now();
    const gap = now - previous;
    worst = Math.max(worst, gap);
    if (gap >= 100) over++;
    previous = now;
    if (active) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  let result;
  try {
    const tray = await renderTray(looks[starter]);
    byId("tray").replaceChildren(...[4,6,8,10,12,20,100].map(side => picture(tray[side], "d" + side)));
    const sets = await renderSets(looks);
    const images = sets.map((src, i) => picture(src, PRESETS[i].name));
    byId("sets").replaceChildren(...images);
    await Promise.all(images.map(img => img.decode()));
    await frame();
    await frame();
    const load = Math.round(performance.now() - start);
    set("ready",load + " ms");
    const quality = dicePerf.effective();
    status.textContent = "Checking the live preview. Keep this tab visible.";
    const steps = [starter, PRESETS.findIndex(p => p.name === "Aether Core"), PRESETS.findIndex(p => p.name === "Ancient Bone")];
    for (let i=0; i<steps.length; i++) {
      showDie(steps[i]);
      const until = performance.now() + 1800;
      do { await frame(); } while (performance.now() < until);
      if (hidden) break;
    }
    await frame();
    const mode = dicePerf.effective();
    const live = !!byId("live").querySelector("canvas");
    set("gap",Math.round(worst) + " ms");
    set("stalls",String(over));
    set("mode",quality === mode ? mode : quality + " → " + mode);
    const summary = ["Maelstrom dice check", "Mode " + dicePerf.mode() + " (" + byId("mode").textContent + ")", images.length + " tiles ready in " + load + " ms", "Longest frame gap " + Math.round(worst) + " ms", "Gaps of 100 ms or more " + over, "3D preview " + (live ? "available" : "unavailable")];
    result = hidden ? "Tab hidden during test. Run again with the tab visible." : summary.join(" · ");
    status.textContent = hidden ? result : "Done. Copy the result into the chat.";
  } catch (error) {
    result = "Maelstrom dice check stopped. " + String(error.message);
    status.textContent = result;
  } finally {
    active = false;
    running = false;
    root.render(null);
    set("name", "Live preview");
    button.disabled = false;
    button.textContent = "Run again";
    report.value = result;
    byId("result").hidden = false;
    byId("result").scrollIntoView({ block: "nearest" });
  }
}
button.onclick = run;
byId("copy").onclick = async () => {
  report.focus();
  report.select();
  try {
    await navigator.clipboard.writeText(report.value);
    status.textContent = "Copied. Paste it into the chat.";
  } catch {
    status.textContent = "The result is selected. Press Ctrl+C to copy it.";
  }
};
set("mode",dicePerf.effective());
    `,
  },
  bundle: true, write: false, minify: true, jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
})).outputFiles;
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'">
<title>Maelstrom · Dice check</title>
<style>
*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at top,#193539,#0b121b 78%);min-height:100vh;color:#f2e9d8;font:16px/1.45 system-ui,sans-serif}
main{max-width:960px;margin:auto;padding:clamp(18px,4vw,42px)}header{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}
h1{font:normal clamp(34px,5vw,48px)/1.18 Georgia,serif;margin:4px 0}p{color:#bdd0d2;margin:8px 0 16px}small,dt{font-size:12px;letter-spacing:.13em;color:#e5c58a;text-transform:uppercase;font-weight:600}
button{border:0;border-radius:7px;background:#f1ca88;color:#17232c;padding:13px 22px;cursor:pointer;font:700 16px system-ui}
button:hover{background:#ffdea8}button:disabled{opacity:.6}button:focus-visible,textarea:focus{outline:3px solid #6feadd;outline-offset:4px}
section,dl{border:1px solid #576057;border-radius:12px;background:#0c1820cc}
dl{display:grid;grid-template-columns:repeat(4,1fr);gap:16px;padding:18px 24px;margin:14px 0}dd{font-size:24px;margin:3px 0 0;font-variant-numeric:tabular-nums}#mode{text-transform:capitalize}
#board{display:grid;grid-template-columns:minmax(160px,29%) 1fr;gap:24px;padding:18px;align-items:center}
#sets,#tray{display:grid;grid-template-columns:repeat(7,1fr);gap:4px}img{width:100%;max-width:60px;display:block;margin:auto}
#tray{max-width:370px;min-height:46px;margin:0 auto 7px}#live{max-width:188px;aspect-ratio:1;margin:auto;background:radial-gradient(circle,#263745,#0e1c24 68%);border-radius:50%;position:relative}
.dice-preview,canvas{width:100%;height:100%}#live:empty::after{content:"d20";position:absolute;inset:35% 0;color:#b8c8c6;font:42px Georgia;text-align:center}
#name{text-align:center;color:#e3c795;margin:6px auto 0}#result{margin-top:12px;padding:13px}textarea{background:#0d1822;color:#daf6f1;width:100%;resize:vertical;border:none;font:15px/1.48 system-ui}#copy{padding:8px 14px;font-size:14px}
#status{margin:15px 0 0;color:#9ce2d5}footer{color:#afbdc3;font-size:13px;margin-top:15px}
@media(max-width:670px){dl{grid-template-columns:1fr 1fr;padding:14px}#board{grid-template-columns:1fr;gap:8px}#live{width:118px}#tray{min-height:0}}
</style></head><body>
<main><header><div><small>Maelstrom VTT &nbsp; / &nbsp; Player diagnostics</small><h1>Dice performance</h1></div><button id="run">Run test</button></header>
<p>Keep this tab visible for about six seconds. The test loads the tray and picker, then spins three dice.</p>
<dl><div><dt>Quality</dt><dd id="mode">Auto</dd></div><div><dt>Picker ready</dt><dd id="ready">—</dd></div><div><dt>Longest gap</dt><dd id="gap">—</dd></div><div><dt>Gaps ≥ 100 ms</dt><dd id="stalls">—</dd></div></dl>
<section id="board"><div><div id="live"></div><div id="name">Live preview</div></div><div><div id="tray"></div><div id="sets"></div></div></section>
<p role="status" id="status">Ready to test the built-in dice.</p>
<section id="result" hidden><textarea id="report" rows="3" aria-label="Test result" readonly></textarea><button id="copy">Copy result</button></section>
<footer>Runs offline and sends nothing. The gap measures browser responsiveness during the test. Maps, custom packs and LAN traffic are excluded.</footer>
</main><script>${code.replace(/<\/script/gi, "<\\/script")}</script></body></html>`;
writeFileSync(out, html);
const browser = await chromium.launch({ executablePath: CHROME, headless: true });
try {
  const page = await browser.newPage({ viewport: {width: 990, height: 700} });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("request", r => { if (r.url().startsWith("http")) errors.push("unexpected network request"); });
  await page.goto(pathToFileURL(out).href);
  await page.click("#run");
  await page.waitForSelector("#live canvas", {timeout: 12000});
  await page.waitForSelector("#copy", {timeout: 25000});
  const result = await page.locator("#report").inputValue();
  if (errors.length || !result.includes("tiles ready") || await page.locator("#sets img").count() < 35) throw Error([...errors, result].join("\n"));
  console.log(result);
} finally {
  await browser.close();
}
