// Local ComfyUI batch art generator for Maelstrom VTT packs using Kraken MOSS Image 2026.
// Zero cloud image quota: submits short prompts to http://127.0.0.1:8188/prompt, waits for
// completion, converts the 16-bit PNG output to crisp WebP via sharp, and optionally generates
// circular sci-fi map tokens. 100% resumable (skips existing output files unless --force).
//
// Usage:
//   node scripts/comfy-art.mjs <manifest.json> [--only id1,id2] [--force] [--url http://127.0.0.1:8188]
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import sharp from "sharp";

const args = process.argv.slice(2);
const manifestPath = args.find((a) => !a.startsWith("--"));
if (!manifestPath) {
  console.error("Usage: node scripts/comfy-art.mjs <manifest.json> [--only id1,id2] [--force]");
  process.exit(1);
}
const onlyArg = args.includes("--only") ? args[args.indexOf("--only") + 1] : "";
const onlySet = onlyArg ? new Set(onlyArg.split(",").map((s) => s.trim()).filter(Boolean)) : null;
const force = args.includes("--force");
const baseUrl = args.includes("--url") ? args[args.indexOf("--url") + 1] : "http://127.0.0.1:8188";
const comfyOutputDir = process.env.COMFY_OUTPUT_DIR || "E:/AI_Art/ComfyUI/output";

const template = JSON.parse(fs.readFileSync(path.resolve("scripts/comfy-moss-template.json"), "utf8"));
const manifest = JSON.parse(fs.readFileSync(path.resolve(manifestPath), "utf8"));
const jobs = (Array.isArray(manifest) ? manifest : manifest.jobs ?? []).filter((j) => !onlySet || onlySet.has(j.id));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const randSeed = () => crypto.randomBytes(6).readUIntBE(0, 6);

// Make a clean circular 256x256 sci-fi token with a subtle brushed-brass/teal ring.
async function makeToken(srcBuffer, tokenOut) {
  const size = 256;
  const maskSvg = Buffer.from(
    `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2 - 4}" fill="#fff"/></svg>`,
  );
  const ringSvg = Buffer.from(
    `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
      <circle cx="${size / 2}" cy="${size / 2}" r="${size / 2 - 5}" fill="none" stroke="#18222c" stroke-width="10"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${size / 2 - 6}" fill="none" stroke="#d4a756" stroke-width="4"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${size / 2 - 10}" fill="none" stroke="#42c8c4" stroke-width="1.5" opacity="0.85"/>
    </svg>`,
  );
  const cropped = await sharp(srcBuffer)
    .resize(size, size, { fit: "cover", position: "attention" })
    .composite([{ input: maskSvg, blend: "dest-in" }])
    .png()
    .toBuffer();
  fs.mkdirSync(path.dirname(tokenOut), { recursive: true });
  await sharp(cropped)
    .composite([{ input: ringSvg, blend: "over" }])
    .webp({ quality: 88 })
    .toFile(tokenOut);
}

async function submitAndWait(job) {
  const wf = structuredClone(template);
  const prefix = job.prefix || `Apeira_Astra/${job.id}`;
  wf["2"].inputs.value = job.prompt;
  wf["11"].inputs.switch = job.enhance !== false;
  wf["12"].inputs.resolution = job.resolution || "Square | 1024x1024";
  wf["8"].inputs.seed = Number.isInteger(job.seed) ? job.seed : randSeed();
  if (wf["4"]?.inputs?.sampling_mode && typeof wf["4"].inputs.sampling_mode === "object") {
    wf["4"].inputs.sampling_mode.seed = Math.floor(Math.random() * 2_000_000_000);
  } else if (wf["4"]?.inputs && "sampling_mode.seed" in wf["4"].inputs) {
    wf["4"].inputs["sampling_mode.seed"] = Math.floor(Math.random() * 2_000_000_000);
  }
  wf["1"].inputs.filename_prefix = prefix;

  const clientId = `mvtt-${crypto.randomBytes(4).toString("hex")}`;
  const resp = await fetch(`${baseUrl}/prompt`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: wf, client_id: clientId }),
  });
  if (!resp.ok) throw new Error(`ComfyUI /prompt HTTP ${resp.status}: ${await resp.text()}`);
  const { prompt_id } = await resp.json();
  if (!prompt_id) throw new Error("ComfyUI returned no prompt_id");

  const started = Date.now();
  while (true) {
    await sleep(2500);
    const histResp = await fetch(`${baseUrl}/history/${prompt_id}`);
    if (!histResp.ok) continue;
    const hist = await histResp.json();
    const item = hist[prompt_id];
    if (!item) {
      if (Date.now() - started > 600_000) throw new Error(`Timed out waiting for ${job.id}`);
      continue;
    }
    if (item.status?.status_str === "error") {
      throw new Error(`ComfyUI execution error on ${job.id}: ${JSON.stringify(item.status)}`);
    }
    const outputs = item.outputs?.["1"];
    const imgInfo = outputs?.images?.[0] ?? Object.values(item.outputs ?? {}).flatMap((o) => o.images ?? [])[0];
    if (!imgInfo) throw new Error(`No output image in history for ${job.id}: ${JSON.stringify(item.outputs)}`);
    const subfolder = imgInfo.subfolder ? `${imgInfo.subfolder}/` : "";
    const diskPath = path.join(comfyOutputDir, subfolder, imgInfo.filename);
    let buf;
    if (fs.existsSync(diskPath)) {
      buf = fs.readFileSync(diskPath);
    } else {
      const q = new URLSearchParams({ filename: imgInfo.filename, subfolder: imgInfo.subfolder || "", type: imgInfo.type || "output" });
      const view = await fetch(`${baseUrl}/view?${q}`);
      if (!view.ok) throw new Error(`Failed to fetch /view for ${job.id}`);
      buf = Buffer.from(await view.arrayBuffer());
    }
    const sec = ((Date.now() - started) / 1000).toFixed(1);
    return { buf, sec };
  }
}

let done = 0;
let skipped = 0;
for (let i = 0; i < jobs.length; i += 1) {
  const job = jobs[i];
  const outPath = path.resolve(job.out);
  const tokenPath = job.tokenOut ? path.resolve(job.tokenOut) : "";
  if (!force && fs.existsSync(outPath) && (!tokenPath || fs.existsSync(tokenPath))) {
    skipped += 1;
    console.log(`[${i + 1}/${jobs.length}] SKIP ${job.id} (exists)`);
    continue;
  }
  console.log(`[${i + 1}/${jobs.length}] RENDER ${job.id} (${job.resolution || "Square | 1024x1024"})...`);
  const { buf, sec } = await submitAndWait(job);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const maxDim = job.maxDim || (String(job.resolution).startsWith("Landscape") ? 1280 : 1024);
  await sharp(buf)
    .resize(maxDim, maxDim, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 88 })
    .toFile(outPath);
  if (tokenPath) await makeToken(buf, tokenPath);
  done += 1;
  console.log(`  SAVED ${path.relative(process.cwd(), outPath)} (${sec}s)${tokenPath ? " + token" : ""}`);
}
console.log(`\nComfyUI batch complete: ${done} rendered, ${skipped} skipped.`);
