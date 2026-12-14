// Big maps as tiles, as map viewers do (Google's, Foundry's large scenes):
// the picture is decoded once in a worker, off the window's thread, and cut
// into 1024-pixel tiles at every halving of its size, the coarsest first, so a
// map shows at once and only the tiles in view are ever drawn, at the detail
// the zoom needs. An opaque map's tiles are JPEG (it decodes ~4x faster than
// WebP: B1's lower level 166 ms against 683 ms); one with transparency keeps
// it as WebP. The last few maps' tiles are kept for this visit.

import { sceneImageSource } from "./sceneImages";

export type MapTile = { level: number; x: number; y: number; width: number; height: number; url: string };
// A level: its scale (1 the picture's own pixels, 0.5 half...) and its tiles, in the picture's pixels.
export type TileLevel = { scale: number; tiles: MapTile[] };
export type TileSet = { width: number; height: number; levels: TileLevel[]; done: boolean };

const TILE = 1024;
// Small pictures are drawn as they are.
const WORTH_TILING = 2048 * 2048;

const WORKER = `
const TILE = ${TILE};
onmessage = async ({ data: { url, blob } }) => {
  let full, source, canvas;
  try {
    if (!blob) {
      const response = await fetch(url);
      if (!response.ok) throw new Error("Map unavailable");
      blob = await response.blob();
    }
    full = await createImageBitmap(blob);
    const { width, height } = full;
    if (width * height < ${WORTH_TILING}) {
      postMessage({ kind: "small" });
      return;
    }
    // Use a tiny dedicated canvas for the alpha probe (readback) and a separate normal
    // canvas without willReadFrequently for hardware-accelerated tile slicing.
    const probe = new OffscreenCanvas(64, 64);
    const probeCtx = probe.getContext("2d", { willReadFrequently: true });
    probeCtx.drawImage(full, 0, 0, 64, 64);
    const alpha = probeCtx.getImageData(0, 0, 64, 64).data;
    probe.width = 0;
    probe.height = 0;
    let clear = false;
    for (let i = 3; i < alpha.length; i += 4) if (alpha[i] < 250) { clear = true; break; }
    const type = clear ? "image/webp" : "image/jpeg";
    canvas = new OffscreenCanvas(TILE, TILE);
    const ctx = canvas.getContext("2d");
    let scale = 1;
    while (Math.max(width, height) * scale > TILE) scale /= 2;
    let slicedCount = 0;
    for (let level = 0; scale <= 1; scale *= 2, level++) {
      const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
      source = scale === 1 ? full : await createImageBitmap(full, { resizeWidth: w, resizeHeight: h, resizeQuality: "high" });
      const tiles = [];
      for (let ty = 0; ty < h; ty += TILE)
        for (let tx = 0; tx < w; tx += TILE) {
          const tw = Math.min(TILE, w - tx), th = Math.min(TILE, h - ty);
          if (canvas.width !== tw) canvas.width = tw;
          if (canvas.height !== th) canvas.height = th;
          ctx.clearRect(0, 0, tw, th);
          ctx.drawImage(source, tx, ty, tw, th, 0, 0, tw, th);
          const blob = await canvas.convertToBlob({ type, quality: 0.9 });
          tiles.push({ x: tx / scale, y: ty / scale, width: tw / scale, height: th / scale, blob });
          slicedCount += 1;
          // Heartbeat every 8 tiles so 16K (256-tile) encoding on older CPUs never triggers the stall watchdog.
          if ((slicedCount & 7) === 0) postMessage({ kind: "progress" });
        }
      if (source !== full) source.close();
      source = null;
      postMessage({ kind: "level", width, height, level, scale, tiles });
    }
    postMessage({ kind: "done" });
  } catch {
    postMessage({ kind: "error" });
  } finally {
    if (source && source !== full) source.close();
    full?.close();
    if (canvas) { canvas.width = 0; canvas.height = 0; }
  }
};`;

type Listener = (set: TileSet) => void;
type TileJob = {
  listeners: Set<Listener>;
  worker: Worker | null;
  timer: ReturnType<typeof setTimeout> | null;
  set: TileSet;
  bytes: number;
  retired: boolean;
};
type TileMessage = { kind: "done" | "error" | "small" | "progress" } | {
  kind: "level"; width: number; height: number; level: number; scale: number;
  tiles: (Omit<MapTile, "level" | "url"> & { blob: Blob })[];
};
const jobs = new Map<string, TileJob>();
const MAX_TILE_BYTES = 48 * 1024 * 1024;
const TILE_STALL_MS = 20000;

function stop(job: TileJob) {
  if (job.timer !== null) {
    clearTimeout(job.timer);
    job.timer = null;
  }
  job.worker?.terminate();
  job.worker = null;
}
function discard(url: string, job: TileJob) {
  stop(job);
  for (const level of job.set.levels) for (const tile of level.tiles) URL.revokeObjectURL(tile.url);
  jobs.delete(url);
}

// Keep the four most recently viewed maps within the byte budget. Never
// revoke an image a mounted view still needs, even if it alone exceeds it.
function trim() {
  let bytes = 0;
  for (const job of jobs.values()) bytes += job.bytes;
  for (const [url, job] of jobs) {
    if (jobs.size <= 4 && bytes <= MAX_TILE_BYTES) break;
    if (job.listeners.size) continue;
    bytes -= job.bytes;
    discard(url, job);
  }
}

// Called when the GM revokes a source blob or either seat leaves the table.
export function forgetMapTiles(url?: string) {
  if (url === undefined) {
    for (const key of jobs.keys()) forgetMapTiles(key);
    return;
  }
  const job = jobs.get(url);
  if (!job) return;
  job.retired = true;
  if (!job.listeners.size) discard(url, job);
}

function start(url: string, job: TileJob) {
  const armStallWatchdog = () => {
    if (job.timer !== null) clearTimeout(job.timer);
    job.timer = setTimeout(() => update({ kind: "error" }), TILE_STALL_MS);
  };
  function update(message: TileMessage) {
    if (jobs.get(url) !== job || job.set.done) return;
    if (message.kind === "progress") {
      armStallWatchdog();
      return;
    }
    if (message.kind === "level") {
      armStallWatchdog();
      const { width, height, level, scale } = message;
      const tiles = message.tiles.map(({ blob, ...rect }) => {
        job.bytes += blob.size;
        return { ...rect, level, url: URL.createObjectURL(blob) };
      });
      job.set = { width, height, levels: [...job.set.levels, { scale, tiles }], done: false };
    } else if (message.kind === "done") {
      stop(job);
      job.set = { ...job.set, done: true };
    } else {
      // A failed later level must also release the earlier levels. The
      // ordinary image element handles small maps and worker failures.
      discard(url, job);
      job.set = { width: 0, height: 0, levels: [], done: true };
    }
    trim();
    for (const listener of job.listeners) listener(job.set);
  }
  const script = URL.createObjectURL(new Blob([WORKER], { type: "text/javascript" }));
  try {
    const worker = job.worker = new Worker(script);
    armStallWatchdog();
    worker.onmessage = (event: MessageEvent<TileMessage>) => update(event.data);
    worker.onerror = worker.onmessageerror = () => update({ kind: "error" });
    worker.postMessage({ url, blob: sceneImageSource(url) });
  } catch {
    update({ kind: "error" });
  } finally {
    URL.revokeObjectURL(script);
  }
}

export function watchTiles(url: string, listener: Listener): () => void {
  const existing = jobs.get(url);
  const known = existing && !existing.retired ? existing : undefined;
  const job: TileJob = known ?? {
    listeners: new Set(), worker: null, timer: null, set: { width: 0, height: 0, levels: [], done: false }, bytes: 0, retired: false,
  };
  if (known) jobs.delete(url);
  jobs.set(url, job);
  job.listeners.add(listener);
  if (!known) start(url, job);
  else if (job.set.levels.length || job.set.done) listener(job.set);
  return () => {
    job.listeners.delete(listener);
    if (job.listeners.size || jobs.get(url) !== job) return;
    if (!job.set.done || job.retired) discard(url, job);
    else trim();
  };
}

// The finest level worth drawing at this zoom (screen pixels per map pixel), and its tiles in view.
export function tilesInView(set: TileSet, zoom: number, view: { left: number; top: number; right: number; bottom: number }): MapTile[] {
  if (!set.levels.length) return [];
  // The coarsest level that still has at least one of its pixels per screen pixel (or the finest there is).
  let chosen = set.levels[set.levels.length - 1];
  for (const level of set.levels) {
    if (level.scale >= zoom * 0.95) {
      chosen = level;
      break;
    }
  }
  return chosen.tiles.filter((tile) => tile.x < view.right && tile.x + tile.width > view.left && tile.y < view.bottom && tile.y + tile.height > view.top);
}
