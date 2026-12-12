const fs = require("fs");
const path = require("path");

// The web client players open in a browser: the built app (dist/).
const WEB_ROOT = path.join(__dirname, "..", "..", "dist");
const WEB_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

// A file streamed to a seat; one that vanished or failed halfway ends that answer only.
// A picture or a video answered whole, or by the byte range the browser asks for (a looping animated token or map
// seeks back to its start). source: { bytes } in memory or { path, size } on disk.
function sendMedia(req, res, source, mime, cache) {
  const size = source.bytes ? source.bytes.length : source.size;
  const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ""));
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
    if (start >= size || start > end) {
      res.writeHead(416, { "Content-Range": `bytes */${size}` });
      res.end();
      return;
    }
    res.writeHead(206, { "Content-Type": mime, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": end - start + 1, "Accept-Ranges": "bytes", "Cache-Control": cache, "X-Content-Type-Options": "nosniff" });
    if (source.bytes) res.end(source.bytes.subarray(start, end + 1));
    else streamFile(source.path, res, { start, end });
    return;
  }
  res.writeHead(200, { "Content-Type": mime, "Content-Length": size, "Accept-Ranges": "bytes", "Cache-Control": cache, "X-Content-Type-Options": "nosniff" });
  if (source.bytes) res.end(source.bytes);
  else streamFile(source.path, res);
}
function streamFile(file, res, range) {
  const stream = fs.createReadStream(file, range);
  stream.on("error", () => res.destroy());
  res.on("close", () => {
    if (!res.writableEnded) stream.destroy();
  });
  stream.pipe(res);
}

function acceptsGzip(header) {
  if (typeof header !== "string" || !header) return false;
  for (const raw of header.split(",")) {
    const parts = raw.trim().toLowerCase().split(";");
    const name = parts[0]?.trim();
    if (name !== "gzip" && name !== "x-gzip") continue;
    let q = 1;
    for (let i = 1; i < parts.length; i += 1) {
      const m = /^q\s*=\s*([0-9.]+)$/.exec(parts[i].trim());
      if (m) q = Number(m[1]);
    }
    if (Number.isFinite(q) && q > 0) return true;
  }
  return false;
}

function serveWeb(req, url, res, root) {
  let wanted;
  try {
    wanted = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
  } catch {
    return false;
  }
  const file = path.normalize(path.join(root, wanted));
  if (!file.startsWith(root + path.sep) && file !== path.join(root, "index.html")) return false;
  const ext = path.extname(file).toLowerCase();
  const compressible = ext === ".js" || ext === ".css";
  let bytes = null;
  let encoded = "";
  if (compressible && acceptsGzip(req?.headers?.["accept-encoding"])) {
    try {
      bytes = fs.readFileSync(`${file}.gz`);
      encoded = "gzip";
    } catch {
      bytes = null;
    }
  }
  if (!bytes) {
    try {
      bytes = fs.readFileSync(file);
    } catch {
      return false;
    }
  }
  const headers = {
    "Content-Type": WEB_TYPES[ext] ?? "application/octet-stream",
    "Content-Length": bytes.length,
    // Built assets carry a content hash in their names; the page itself does not.
    "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  };
  if (compressible) headers.Vary = "Accept-Encoding";
  if (encoded) headers["Content-Encoding"] = encoded;
  res.writeHead(200, headers);
  if (req?.method === "HEAD") res.end();
  else res.end(bytes);
  return true;
}

module.exports = { WEB_ROOT, serveWeb, sendMedia, streamFile };
