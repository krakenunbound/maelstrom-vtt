"use strict";
// Clean-room animated WebM motion map registry & HTTP Range streamer.
// Validates Matroska/WebM headers via webmSize, prevents path traversal & symlinks,
// and streams bytes with proper 200/206/416/HEAD semantics.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { pipeline } = require("node:stream");
const webmSize = require("../importers/webmSize.cjs");

const MEDIA_DIR = "motion-media";

function regular(root, relative) {
  if (!/^images\/.+\.webm$/i.test(relative) || /[\\:\0]/.test(relative)) return null;
  let file = root;
  if (!fs.lstatSync(root).isDirectory()) return null;
  for (const part of relative.split("/")) {
    if (!part || part === "." || part === "..") return null;
    file = path.join(file, part);
    if (fs.lstatSync(file).isSymbolicLink()) return null;
  }
  const stat = fs.statSync(file);
  return stat.isFile() ? { file, size: stat.size } : null;
}

function probeMotion(root, bitmap) {
  const relative = String(bitmap ?? "").replaceAll("\\", "/");
  const item = regular(root, relative);
  if (!item) return null;
  const fd = fs.openSync(item.file, "r");
  try {
    const buffer = Buffer.allocUnsafe(Math.min(item.size, 4 * 1024 * 1024));
    const bytes = buffer.subarray(0, fs.readSync(fd, buffer, 0, buffer.length, 0));
    const dims = webmSize(bytes);
    if (dims) return { relative, size: item.size, bytes, ...dims };
  } finally {
    fs.closeSync(fd);
  }
  return null;
}

function token(record) {
  return crypto.createHash("sha256").update(JSON.stringify(record)).digest("hex");
}

function registerMotion(root, scene, { relative, size }) {
  const record = { scene, relative, size };
  const id = token(record);
  fs.writeFileSync(path.join(root, `motion-${id}.json`), JSON.stringify(record));
  return id;
}

function lookup(home, id) {
  if (typeof id !== "string" || !/^[a-f0-9]{64}$/.test(id)) return null;
  try {
    const root = path.join(home, MEDIA_DIR);
    const index = path.join(root, `motion-${id}.json`);
    if (!fs.lstatSync(root).isDirectory()) return null;
    const stat = fs.lstatSync(index);
    if (!stat.isFile() || stat.size > 65536) return null;
    const entry = JSON.parse(fs.readFileSync(index, "utf8"));
    if (token(entry) !== id) return null;
    const item = regular(root, entry.relative);
    if (item && item.size === entry.size) return { ...item, scene: entry.scene };
  } catch {
    /* No motion media for this campaign, or an incomplete restore. */
  }
  return null;
}

function motionScene(home, id) {
  return lookup(home, id)?.scene ?? null;
}

function interval(range, size) {
  const m = /^bytes=(\d*)-(\d*)$/i.exec(range.trim());
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1;
  return start <= end && start < size ? { start, end } : null;
}

// The caller must authenticate and authorize the current scene before serving.
function serveMotion(req, res, home, id) {
  const item = lookup(home, id);
  if (!item) return false;
  if (!["GET", "HEAD"].includes(req.method)) {
    res.writeHead(405, { Allow: "GET, HEAD" });
    res.end();
    return true;
  }
  const { size, file } = item;
  const range = req.headers.range;
  const part = range === undefined ? { start: 0, end: size - 1 } : interval(range, size);
  const headers = {
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store",
    "Content-Type": "video/webm",
    "X-Content-Type-Options": "nosniff",
  };
  if (!part) {
    res.writeHead(416, { ...headers, "Content-Range": `bytes */${size}` });
    res.end();
    return true;
  }
  const { start, end } = part;
  headers["Content-Length"] = end - start + 1;
  if (range !== undefined) headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
  res.writeHead(range === undefined ? 200 : 206, headers);
  if (req.method === "HEAD") res.end();
  else pipeline(fs.createReadStream(file, part), res, () => {});
  return true;
}

module.exports = { MEDIA_DIR, probeMotion, registerMotion, motionScene, serveMotion };
