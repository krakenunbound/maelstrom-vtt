#!/usr/bin/env node
"use strict";
const tools = require("./index.cjs");

function flagValue(args, flag, fallback = "") {
  const idx = args.indexOf(flag);
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : fallback;
}

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0];
  const ndjson = args.includes("--progress");

  if (!cmd || cmd === "--help" || cmd === "-h") {
    console.log(
      [
        `@maelstrom/kpack-tools v${tools.VERSION} (${tools.CONTRACT_VERSION})`,
        "Commands:",
        "  inspect <sourcePath>",
        "  compile <sourcePath> --out <dir> [--name <fileBase>] [--no-scene] [--progress]",
        "  verify  <pack.kpack>",
        "  ruleset <validate|smoke> <game.json|pack.kpack>",
      ].join("\n"),
    );
    return;
  }

  if (cmd === "inspect") {
    const target = args[1];
    if (!target) throw new Error("Missing <sourcePath>.");
    console.log(JSON.stringify(tools.inspect(target), null, 2));
    return;
  }

  if (cmd === "compile") {
    const target = args[1];
    const outDir = flagValue(args, "--out");
    const fileName = flagValue(args, "--name");
    const projectScene = !args.includes("--no-scene");
    if (!target || !outDir) throw new Error("Usage: compile <sourcePath> --out <dir>");
    const res = tools.compile(target, {
      outDir,
      fileName,
      projectScene,
      onProgress: (ev) => {
        if (ndjson) process.stderr.write(`${JSON.stringify({ event: "progress", ...ev })}\n`);
      },
    });
    console.log(JSON.stringify(res, null, 2));
    if (!res.ok) process.exitCode = 2;
    return;
  }

  if (cmd === "verify") {
    const target = args[1];
    if (!target) throw new Error("Missing <pack.kpack>.");
    const res = tools.verify(target);
    console.log(JSON.stringify(res, null, 2));
    if (!res.ok) process.exitCode = 2;
    return;
  }

  if (cmd === "ruleset") {
    const act = args[1];
    const target = args[2];
    if (!act || !target) throw new Error("Usage: ruleset <validate|smoke> <path>");
    const res = await tools.ruleset(act, { path: target });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  throw new Error(`Unknown command "${cmd}".`);
}

main().catch((err) => {
  console.error(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
  process.exit(1);
});
