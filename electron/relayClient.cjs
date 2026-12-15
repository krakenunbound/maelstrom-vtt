// Outbound Maelstrom Cloud Relay client: connects the GM's local table (127.0.0.1:<port>)
// to maelstromvtt.com's TableRelay Durable Object over a single outbound WebSocket so players
// anywhere on the internet can join at https://maelstromvtt.com/t/<id>/ with ZERO port forwarding.
const http = require("http");
const { WebSocket } = require("ws");

const CHUNK_BYTES = 192 * 1024; // 192 KB raw -> ~256 KB base64 (well under CF's 1 MB WS limit)
const WS_INLINE_JSON_LIMIT = 512 * 1024;
const MAX_WS_IN_BYTES = 2 * 1024 * 1024;
const PING_MS = Math.max(200, Number(process.env.KRAKEN_RELAY_PING_MS) || 25_000);
const HTTP_HIGH_WATER = 512 * 1024;
const HTTP_LOW_WATER = 128 * 1024;

function relayBase() {
  const base = process.env.KRAKEN_LOBBY_URL || "https://maelstromvtt.com";
  return base.replace(/\/+$/, "");
}

function wsOriginOf(httpBase) {
  return httpBase.replace(/^https:/i, "wss:").replace(/^http:/i, "ws:");
}

// Strip hostToken from any relayed path so remote players can never claim localhost DM privileges.
function sanitizePath(rawPath) {
  try {
    const u = new URL(String(rawPath || "/"), "http://127.0.0.1");
    u.searchParams.delete("hostToken");
    return u.pathname + u.search;
  } catch {
    return "/";
  }
}

const MAX_QUEUE_MSGS = 256;
const MAX_QUEUE_BYTES = 4 * 1024 * 1024;

function startRelay({ id, key, port, relaySecret = "", onConnect }) {
  const httpBase = relayBase();
  const publicUrl = `${httpBase}/t/${id}/`;
  const hostWsUrl = `${wsOriginOf(httpBase)}/api/relay/host?id=${encodeURIComponent(id)}&key=${encodeURIComponent(key)}`;

  let stopped = false;
  let hostWs = null;
  let pingTimer = null;
  let reconnectTimer = null;
  let backoff = 1000;
  let isConnected = false;
  let hostAlive = false;
  const localSockets = new Map(); // connId -> { ws, queue, queuedBytes }
  const wsPending = new Map(); // connId -> { chunks: Buffer[], total: number, bin: boolean }
  const activeHttp = new Map(); // reqId -> http.ClientRequest
  const pausedResponses = new Set(); // http.IncomingMessage paused for backpressure
  let drainTimer = null;

  const stopDrainMonitor = () => {
    if (drainTimer) {
      clearInterval(drainTimer);
      drainTimer = null;
    }
    pausedResponses.clear();
  };

  const ensureDrainMonitor = () => {
    if (drainTimer) return;
    drainTimer = setInterval(() => {
      if (!hostWs || hostWs.readyState !== WebSocket.OPEN) {
        stopDrainMonitor();
        return;
      }
      if (hostWs.bufferedAmount <= HTTP_LOW_WATER) {
        for (const res of [...pausedResponses]) {
          pausedResponses.delete(res);
          try {
            if (!res.destroyed) res.resume();
          } catch {
            /* ignore */
          }
        }
        if (pausedResponses.size === 0) {
          clearInterval(drainTimer);
          drainTimer = null;
        }
      }
    }, 30);
    drainTimer.unref?.();
  };

  let resolveReady;
  const ready = new Promise((resolve) => {
    resolveReady = resolve;
  });
  const readyTimeout = setTimeout(() => resolveReady({ ok: false, url: publicUrl, error: "Cloud relay timed out." }), 7000);
  readyTimeout.unref?.();

  const sendHostRaw = (serialized) => {
    if (!hostWs || hostWs.readyState !== WebSocket.OPEN) return false;
    try {
      hostWs.send(serialized);
      return true;
    } catch {
      return false;
    }
  };

  const sendHost = (msg) => sendHostRaw(JSON.stringify(msg));

  const sendWsPayload = (connId, data, isBinary) => {
    if (isBinary) {
      const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
      if (buf.length <= CHUNK_BYTES) {
        return sendHost({ t: "ws-bin", id: connId, b64: buf.toString("base64") });
      }
      for (let offset = 0; offset < buf.length; offset += CHUNK_BYTES) {
        const slice = buf.subarray(offset, Math.min(buf.length, offset + CHUNK_BYTES));
        if (!sendHost({ t: "ws-chunk", id: connId, bin: 1, b64: slice.toString("base64") })) return false;
      }
      return sendHost({ t: "ws-end", id: connId, bin: 1 });
    }
    const text = typeof data === "string" ? data : data.toString("utf8");
    if (text.length <= CHUNK_BYTES) {
      const frame = JSON.stringify({ t: "ws-msg", id: connId, data: text });
      if (Buffer.byteLength(frame, "utf8") <= WS_INLINE_JSON_LIMIT) return sendHostRaw(frame);
    }
    const buf = Buffer.from(text, "utf8");
    for (let offset = 0; offset < buf.length; offset += CHUNK_BYTES) {
      const slice = buf.subarray(offset, Math.min(buf.length, offset + CHUNK_BYTES));
      if (!sendHost({ t: "ws-chunk", id: connId, bin: 0, b64: slice.toString("base64") })) return false;
    }
    return sendHost({ t: "ws-end", id: connId, bin: 0 });
  };

  const closeAllLocals = () => {
    for (const [, entry] of localSockets) {
      try {
        entry.ws.close();
      } catch {
        /* ignore */
      }
    }
    for (const [, req] of activeHttp) {
      try { req.destroy(); } catch { /* ignore */ }
    }
    stopDrainMonitor();
    activeHttp.clear();
    localSockets.clear();
    wsPending.clear();
  };

  const handleHttp = (msg) => {
    const cleanPath = sanitizePath(msg.path);
    const reqHeaders = { ...(msg.headers || {}), "x-kraken-relay": "1", "x-kraken-relay-ip": String(msg.ip || ""), ...(relaySecret ? { "x-kraken-relay-secret": relaySecret } : {}) };
    delete reqHeaders.host;
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        method: msg.method || "GET",
        path: cleanPath,
        headers: reqHeaders,
        timeout: 25000,
      },
      (res) => {
        sendHost({ t: "http-head", id: msg.id, status: res.statusCode || 200, headers: res.headers });
        res.on("data", (chunk) => {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          for (let offset = 0; offset < buf.length; offset += CHUNK_BYTES) {
            const slice = buf.subarray(offset, Math.min(buf.length, offset + CHUNK_BYTES));
            sendHost({ t: "http-chunk", id: msg.id, b64: slice.toString("base64") });
          }
          // Apply backpressure when the outbound relay tunnel is congested so gameplay WS frames and pings are not starved.
          if (hostWs && hostWs.readyState === WebSocket.OPEN && hostWs.bufferedAmount > HTTP_HIGH_WATER && !res.destroyed) {
            res.pause();
            pausedResponses.add(res);
            ensureDrainMonitor();
          }
        });
        res.on("end", () => {
          pausedResponses.delete(res);
          activeHttp.delete(msg.id);
          sendHost({ t: "http-end", id: msg.id });
        });
        res.on("error", (err) => {
          pausedResponses.delete(res);
          activeHttp.delete(msg.id);
          sendHost({ t: "http-err", id: msg.id, status: 502, message: err?.message || "Local stream error" });
        });
      },
    );
    activeHttp.set(msg.id, req);
    req.on("timeout", () => req.destroy(new Error("Local table timed out.")));
    req.on("error", (err) => {
      activeHttp.delete(msg.id);
      sendHost({ t: "http-err", id: msg.id, status: 502, message: err?.message || "Local table unreachable." });
    });
    if (msg.bodyB64) {
      req.write(Buffer.from(msg.bodyB64, "base64"));
    }
    req.end();
  };

  const handleWsOpen = (msg) => {
    const cleanPath = sanitizePath(msg.path);
    const localUrl = `ws://127.0.0.1:${port}${cleanPath === "/" ? "" : cleanPath}`;
    const ws = new WebSocket(localUrl, {
      headers: {
        "x-kraken-relay": "1",
        "x-kraken-relay-ip": String(msg.ip || ""),
        ...(relaySecret ? { "x-kraken-relay-secret": relaySecret } : {}),
      },
    });
    const entry = { ws, queue: [], queuedBytes: 0 };
    localSockets.set(msg.id, entry);
    ws.on("open", () => {
      for (const item of entry.queue) {
        try {
          ws.send(item);
        } catch {
          /* ignore */
        }
      }
      entry.queue.length = 0;
    });
    ws.on("message", (data, isBinary) => {
      sendWsPayload(msg.id, data, isBinary);
    });
    ws.on("close", (code, reason) => {
      wsPending.delete(msg.id);
      if (!localSockets.has(msg.id)) return;
      localSockets.delete(msg.id);
      sendHost({ t: "ws-close", id: msg.id, code: code || 1000, reason: reason ? reason.toString("utf8") : "" });
    });
    ws.on("error", () => {
      wsPending.delete(msg.id);
      if (!localSockets.has(msg.id)) return;
      localSockets.delete(msg.id);
      sendHost({ t: "ws-close", id: msg.id, code: 1011, reason: "Local socket error" });
    });
  };

  const handleMessage = (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString("utf8"));
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object") return;
    hostAlive = true;
    if (msg.t === "ping") {
      sendHost({ t: "pong" });
      return;
    }
    if (msg.t === "pong") return;
    if (msg.t === "http-req") return handleHttp(msg);
    if (msg.t === "http-abort") {
      const req = activeHttp.get(msg.id);
      if (req) {
        activeHttp.delete(msg.id);
        try { req.destroy(); } catch { /* ignore */ }
      }
      return;
    }
    if (msg.t === "ws-open") return handleWsOpen(msg);
    const deliverLocal = (connId, payload) => {
      const entry = localSockets.get(connId);
      if (!entry) return;
      if (entry.ws.readyState === WebSocket.OPEN) {
        try {
          entry.ws.send(payload);
        } catch {
          /* ignore */
        }
      } else if (entry.ws.readyState === WebSocket.CONNECTING) {
        const size = typeof payload === "string" ? Buffer.byteLength(payload) : payload.byteLength;
        if (entry.queue.length >= MAX_QUEUE_MSGS || entry.queuedBytes + size > MAX_QUEUE_BYTES) {
          localSockets.delete(connId);
          wsPending.delete(connId);
          try { entry.ws.close(); } catch { /* ignore */ }
          sendHost({ t: "ws-close", id: connId, code: 1009, reason: "Message queue limit exceeded" });
          return;
        }
        entry.queuedBytes += size;
        entry.queue.push(payload);
      }
    };
    if (msg.t === "ws-msg" || msg.t === "ws-bin") {
      const payload = msg.t === "ws-bin" ? Buffer.from(msg.b64 || "", "base64") : String(msg.data ?? "");
      deliverLocal(msg.id, payload);
      return;
    }
    if (msg.t === "ws-chunk") {
      if (!localSockets.has(msg.id) || typeof msg.b64 !== "string") return;
      const chunk = Buffer.from(msg.b64, "base64");
      let pending = wsPending.get(msg.id);
      if (!pending) {
        pending = { chunks: [], total: 0, bin: Boolean(msg.bin) };
        wsPending.set(msg.id, pending);
      }
      if (pending.total + chunk.length > MAX_WS_IN_BYTES) {
        wsPending.delete(msg.id);
        const entry = localSockets.get(msg.id);
        localSockets.delete(msg.id);
        try { entry?.ws.close(1009, "Message too big"); } catch { /* ignore */ }
        sendHost({ t: "ws-close", id: msg.id, code: 1009, reason: "Message too big" });
        return;
      }
      pending.chunks.push(chunk);
      pending.total += chunk.length;
      return;
    }
    if (msg.t === "ws-end") {
      const pending = wsPending.get(msg.id);
      wsPending.delete(msg.id);
      if (!pending) return;
      const merged = Buffer.concat(pending.chunks, pending.total);
      deliverLocal(msg.id, pending.bin || Boolean(msg.bin) ? merged : merged.toString("utf8"));
      return;
    }
    if (msg.t === "ws-close") {
      wsPending.delete(msg.id);
      const entry = localSockets.get(msg.id);
      if (!entry) return;
      localSockets.delete(msg.id);
      try {
        const code = Number(msg.code);
        const validCode = Number.isInteger(code) && code >= 1000 && code <= 4999 && code !== 1005 && code !== 1006 && code !== 1015;
        if (validCode) entry.ws.close(code, typeof msg.reason === "string" ? msg.reason.slice(0, 120) : "");
        else entry.ws.close();
      } catch {
        /* ignore */
      }
    }
  };

  const connect = () => {
    if (stopped) return;
    const ws = new WebSocket(hostWsUrl);
    hostWs = ws;
    ws.on("open", () => {
      if (stopped || hostWs !== ws) {
        ws.close();
        return;
      }
      isConnected = true;
      hostAlive = true;
      backoff = 1000;
      clearTimeout(readyTimeout);
      resolveReady({ ok: true, url: publicUrl });
      if (typeof onConnect === "function") onConnect();
      clearInterval(pingTimer);
      pingTimer = setInterval(() => {
        if (!hostWs || hostWs !== ws) return;
        if (!hostAlive) {
          // Silent/zombie relay tunnel: tear down immediately so reconnect runs instead of hanging forever.
          try { ws.terminate(); } catch { /* ignore */ }
          return;
        }
        hostAlive = false;
        sendHost({ t: "ping" });
      }, PING_MS);
      pingTimer.unref?.();
    });
    ws.on("message", handleMessage);
    const onDown = () => {
      if (hostWs !== ws) return;
      hostWs = null;
      isConnected = false;
      hostAlive = false;
      clearInterval(pingTimer);
      pingTimer = null;
      closeAllLocals();
      if (!stopped) {
        const jitter = 0.75 + Math.random() * 0.5;
        const wait = Math.max(250, Math.round(backoff * jitter));
        backoff = Math.min(10_000, backoff * 2);
        reconnectTimer = setTimeout(connect, wait);
        reconnectTimer.unref?.();
      }
    };
    ws.on("close", onDown);
    ws.on("error", () => {
      try { ws.terminate(); } catch { /* ignore */ }
      onDown();
    });
  };

  connect();

  return {
    url: publicUrl,
    ready,
    connected: () => isConnected,
    async stop() {
      stopped = true;
      clearTimeout(readyTimeout);
      clearTimeout(reconnectTimer);
      clearInterval(pingTimer);
      isConnected = false;
      closeAllLocals();
      if (hostWs) {
        const ws = hostWs;
        hostWs = null;
        try {
          ws.close(1000, "Host stopped");
        } catch {
          /* ignore */
        }
      }
    },
  };
}

module.exports = { startRelay };
