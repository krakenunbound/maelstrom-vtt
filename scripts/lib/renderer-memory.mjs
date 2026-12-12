import assert from "node:assert/strict";
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

// Store only the GM renderer's allocator data. Never retain a full trace,
// request URLs, page content, or a snapshot of another process.
export async function dumpRendererMemory(cdp, pid, folder, stage) {
  const samples = [];
  function collect({ value }) {
    for (const event of value) {
      if (event.pid === pid && event.args?.dumps) samples.push(event.args.dumps);
    }
  }
  cdp.on("Tracing.dataCollected", collect);
  try {
    await cdp.send("Tracing.start", {
      categories: "-*,disabled-by-default-memory-infra", transferMode: "ReportEvents",
    });
    try {
      const dump = await cdp.send("Tracing.requestMemoryDump", { levelOfDetail: "detailed", deterministic: true });
      assert(dump.success, "Chromium declined the native memory dump");
    } finally {
      await Promise.all([
        once(cdp, "Tracing.tracingComplete", { signal: AbortSignal.timeout(15000) }),
        cdp.send("Tracing.end"),
      ]);
    }
  } finally {
    cdp.off("Tracing.dataCollected", collect);
  }
  const allocators = Object.assign({}, ...samples.map(s => s.allocators));
  assert(Object.keys(allocators).length, "missing GM renderer memory counters");
  writeFileSync(join(folder, stage + ".json"), JSON.stringify(samples));
  // These are separate accounting views and can overlap. Do not sum them.
  const size = key => {
    const hex = allocators[key]?.attrs?.size?.value;
    return hex === undefined ? null : parseInt(hex, 16);
  };
  return {
    buffers: size("partition_alloc/partitions/buffer"),
    compositorImages: size("cc/image_memory"),
    webCache: size("web_cache"),
  };
}
