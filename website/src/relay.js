// Maelstrom Cloud Relay Durable Object: bridges players at https://maelstromvtt.com/t/<id>/
// straight to a GM's local Maelstrom table over a single outbound WebSocket from the GM's app.
// Zero port forwarding, zero UPnP, automatic HTTPS/WSS.
import { DurableObject } from "cloudflare:workers";

function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToB64(bytes) {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

const SKIP_REQ_HEADERS = new Set([
  "host",
  "connection",
  "upgrade",
  "sec-websocket-key",
  "sec-websocket-version",
  "sec-websocket-extensions",
  "sec-websocket-protocol",
  "cf-connecting-ip",
  "cf-ipcountry",
  "cf-ray",
  "cf-visitor",
  "x-forwarded-for",
  "x-forwarded-proto",
  "x-real-ip",
  "x-relay-role",
  "x-relay-path",
  "x-relay-key-hash",
]);

const SKIP_RES_HEADERS = new Set(["connection", "keep-alive", "transfer-encoding", "upgrade", "set-cookie", "service-worker-allowed", "clear-site-data"]);
const MAX_PLAYERS = 64;
const MAX_PENDING_HTTP = 64;
const MAX_REQ_BODY = 10 * 1024 * 1024; // 10 MB cap per relayed player HTTP upload
const MAX_WS_MSG = 1024 * 1024; // 1 MB cap per relayed player WebSocket frame
const CHUNK_BYTES = 192 * 1024; // 192 KB raw -> ~256 KB base64 (well under CF's 1 MB WS frame limit)
const WS_INLINE_JSON_LIMIT = 512 * 1024;
const MAX_WS_HOST_REASSEMBLE = 16 * 1024 * 1024; // 16 MB cap for large host->player welcome/state payloads
const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

export class TableRelay extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.hostWs = null;
    this.hostKeyHash = null;
    this.players = new Map();
    this.wsPending = new Map(); // connId -> { chunks: Uint8Array[], total: number, bin: boolean }
    this.pendingHttp = new Map();
    this.seq = 0;
  }

  // RPC method called by worker.js (/api/lobby/checkin & /api/lobby/join).
  isHostConnected() {
    return Boolean(this.hostWs && this.hostWs.readyState === 1);
  }

  // Persisted table owner key hash (prevents offline hijack/lockout of unlisted relay tables).
  async ownerKeyHash() {
    if (this.hostKeyHash) return this.hostKeyHash;
    const stored = await this.ctx.storage.get("hostKeyHash");
    if (stored) this.hostKeyHash = stored;
    return stored || null;
  }

  sendHostRaw(serialized) {
    if (!this.hostWs || this.hostWs.readyState !== 1) return false;
    try {
      this.hostWs.send(serialized);
      return true;
    } catch {
      return false;
    }
  }

  sendHost(msg) {
    return this.sendHostRaw(JSON.stringify(msg));
  }

  sendPlayerToHost(connId, payload, isBinary) {
    if (isBinary) {
      if (payload.byteLength <= CHUNK_BYTES) {
        return this.sendHost({ t: "ws-bin", id: connId, b64: bytesToB64(payload) });
      }
      for (let offset = 0; offset < payload.byteLength; offset += CHUNK_BYTES) {
        const slice = payload.subarray(offset, Math.min(payload.byteLength, offset + CHUNK_BYTES));
        if (!this.sendHost({ t: "ws-chunk", id: connId, bin: 1, b64: bytesToB64(slice) })) return false;
      }
      return this.sendHost({ t: "ws-end", id: connId, bin: 1 });
    }
    if (payload.length <= CHUNK_BYTES) {
      const frame = JSON.stringify({ t: "ws-msg", id: connId, data: payload });
      if (frame.length <= WS_INLINE_JSON_LIMIT) return this.sendHostRaw(frame);
    }
    const bytes = new TextEncoder().encode(payload);
    for (let offset = 0; offset < bytes.byteLength; offset += CHUNK_BYTES) {
      const slice = bytes.subarray(offset, Math.min(bytes.byteLength, offset + CHUNK_BYTES));
      if (!this.sendHost({ t: "ws-chunk", id: connId, bin: 0, b64: bytesToB64(slice) })) return false;
    }
    return this.sendHost({ t: "ws-end", id: connId, bin: 0 });
  }

  cleanupHost(ws) {
    if (this.hostWs !== ws) return;
    this.hostWs = null;
    // Keep persisted hostKeyHash intact so another app cannot hijack this table id while offline.
    for (const [, pending] of this.pendingHttp) {
      clearTimeout(pending.timer);
      if (pending.started) {
        try {
          pending.controller.error(new Error("Host disconnected"));
        } catch {
          /* ignore */
        }
      } else {
        pending.resolve(new Response("The GM's table disconnected.", { status: 502 }));
      }
    }
    this.pendingHttp.clear();
    this.wsPending.clear();
    for (const [, playerWs] of this.players) {
      try {
        playerWs.close(1012, "Host disconnected");
      } catch {
        /* ignore */
      }
    }
    this.players.clear();
  }

  handleHostMessage(raw) {
    let msg;
    try {
      msg = JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw));
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object") return;
    const t = msg.t;
    if (t === "ping") {
      this.sendHost({ t: "pong" });
      return;
    }
    if (t === "pong") return;

    if (t === "http-head") {
      const pending = this.pendingHttp.get(msg.id);
      if (!pending || pending.started) return;
      pending.started = true;
      const headers = new Headers();
      for (const [k, v] of Object.entries(msg.headers || {})) {
        if (!SKIP_RES_HEADERS.has(k.toLowerCase()) && v != null) {
          try {
            headers.set(k, String(v));
          } catch {
            /* skip invalid header */
          }
        }
      }
      headers.set("x-content-type-options", "nosniff");
      const rawStatus = Number(msg.status);
      const status = Number.isInteger(rawStatus) && rawStatus >= 200 && rawStatus <= 599 ? rawStatus : 502;
      if (NULL_BODY_STATUSES.has(status) || pending.method === "HEAD") {
        clearTimeout(pending.timer);
        this.pendingHttp.delete(msg.id);
        try {
          pending.resolve(new Response(null, { status, headers }));
        } catch {
          pending.resolve(new Response("Bad gateway.", { status: 502 }));
        }
        return;
      }
      const stream = new ReadableStream({
        start: (controller) => {
          pending.controller = controller;
        },
        cancel: () => {
          this.pendingHttp.delete(msg.id);
          clearTimeout(pending.timer);
          this.sendHost({ t: "http-abort", id: msg.id });
        },
      });
      try {
        pending.resolve(new Response(stream, { status, headers }));
      } catch {
        clearTimeout(pending.timer);
        this.pendingHttp.delete(msg.id);
        pending.resolve(new Response("Bad gateway.", { status: 502 }));
      }
      return;
    }

    if (t === "http-chunk") {
      const pending = this.pendingHttp.get(msg.id);
      if (!pending?.controller || !msg.b64) return;
      pending.armTimer?.();
      try {
        pending.controller.enqueue(b64ToBytes(msg.b64));
      } catch {
        this.pendingHttp.delete(msg.id);
        clearTimeout(pending.timer);
      }
      return;
    }

    if (t === "http-end") {
      const pending = this.pendingHttp.get(msg.id);
      if (!pending) return;
      clearTimeout(pending.timer);
      this.pendingHttp.delete(msg.id);
      if (!pending.started) {
        pending.resolve(new Response(null, { status: 204 }));
      } else {
        try {
          pending.controller.close();
        } catch {
          /* already closed */
        }
      }
      return;
    }

    if (t === "http-err") {
      const pending = this.pendingHttp.get(msg.id);
      if (!pending) return;
      clearTimeout(pending.timer);
      this.pendingHttp.delete(msg.id);
      if (!pending.started) {
        pending.resolve(new Response(String(msg.message || "Bad gateway"), { status: Number(msg.status) || 502 }));
      } else {
        try {
          pending.controller.error(new Error(String(msg.message || "Stream error")));
        } catch {
          /* ignore */
        }
      }
      return;
    }

    const deliverPlayer = (connId, payload) => {
      const playerWs = this.players.get(connId);
      if (!playerWs || playerWs.readyState !== 1) return;
      try {
        playerWs.send(payload);
      } catch {
        this.players.delete(connId);
        this.wsPending.delete(connId);
        try {
          playerWs.close(1011, "Send failed");
        } catch {
          /* ignore */
        }
        this.sendHost({ t: "ws-close", id: connId, code: 1011, reason: "Send failed" });
      }
    };

    if (t === "ws-msg" || t === "ws-bin") {
      deliverPlayer(msg.id, t === "ws-bin" ? b64ToBytes(msg.b64) : String(msg.data ?? ""));
      return;
    }

    if (t === "ws-chunk") {
      if (!this.players.has(msg.id) || typeof msg.b64 !== "string") return;
      const chunk = b64ToBytes(msg.b64);
      let pending = this.wsPending.get(msg.id);
      if (!pending) {
        pending = { chunks: [], total: 0, bin: Boolean(msg.bin) };
        this.wsPending.set(msg.id, pending);
      }
      if (pending.total + chunk.byteLength > MAX_WS_HOST_REASSEMBLE) {
        this.wsPending.delete(msg.id);
        const playerWs = this.players.get(msg.id);
        this.players.delete(msg.id);
        try { playerWs?.close(1009, "Message too big"); } catch { /* ignore */ }
        this.sendHost({ t: "ws-close", id: msg.id, code: 1009, reason: "Message too big" });
        return;
      }
      pending.chunks.push(chunk);
      pending.total += chunk.byteLength;
      return;
    }

    if (t === "ws-end") {
      const pending = this.wsPending.get(msg.id);
      this.wsPending.delete(msg.id);
      if (!pending) return;
      const merged = new Uint8Array(pending.total);
      let offset = 0;
      for (const chunk of pending.chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
      }
      deliverPlayer(msg.id, pending.bin || Boolean(msg.bin) ? merged : new TextDecoder().decode(merged));
      return;
    }

    if (t === "ws-close") {
      this.wsPending.delete(msg.id);
      const playerWs = this.players.get(msg.id);
      if (!playerWs) return;
      this.players.delete(msg.id);
      try {
        const code = Number(msg.code);
        playerWs.close(code >= 1000 && code < 5000 && code !== 1005 && code !== 1006 ? code : 1000, String(msg.reason || "").slice(0, 120));
      } catch {
        /* ignore */
      }
    }
  }

  async fetch(request) {
    const url = new URL(request.url);
    const role = request.headers.get("x-relay-role") || "";

    // 1. GM Host attaching its outbound relay tunnel.
    if (role === "host") {
      if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
        return new Response("Expected WebSocket upgrade.", { status: 426 });
      }
      const keyHash = request.headers.get("x-relay-key-hash") || "";
      if (!keyHash) return new Response("Missing host key.", { status: 403 });
      const ownerHash = await this.ownerKeyHash();
      if (ownerHash && ownerHash !== keyHash) {
        return new Response("This table id belongs to another host.", { status: 403 });
      }
      if (!ownerHash) await this.ctx.storage.put("hostKeyHash", keyHash);
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      server.accept();
      if (this.hostWs && this.hostWs !== server) {
        const prev = this.hostWs;
        this.cleanupHost(prev);
        try {
          prev.close(1000, "Replaced by new host connection");
        } catch {
          /* ignore */
        }
      }
      this.hostWs = server;
      this.hostKeyHash = keyHash;
      server.addEventListener("message", (event) => this.handleHostMessage(event.data));
      server.addEventListener("close", () => this.cleanupHost(server));
      server.addEventListener("error", () => this.cleanupHost(server));
      return new Response(null, { status: 101, webSocket: client });
    }

    // 2. Player request (WebSocket or HTTP) to /t/<id>/*
    if (!this.isHostConnected()) {
      return new Response("This Maelstrom table is not currently online.", {
        status: 503,
        headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
      });
    }

    const subPath = request.headers.get("x-relay-path") || (url.pathname + url.search);
    const clientIp = request.headers.get("cf-connecting-ip") || "";

    // 2a. Player WebSocket upgrade
    if (request.headers.get("upgrade")?.toLowerCase() === "websocket") {
      const origin = request.headers.get("origin");
      if (origin && origin !== url.origin) {
        return new Response("Forbidden origin.", { status: 403 });
      }
      if (this.players.size >= MAX_PLAYERS) {
        return new Response("This table is full.", { status: 503 });
      }
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      server.accept();
      const connId = `w${++this.seq}`;
      this.players.set(connId, server);
      if (!this.sendHost({ t: "ws-open", id: connId, path: subPath, ip: clientIp })) {
        this.players.delete(connId);
        try {
          server.close(1013, "Host unavailable");
        } catch {
          /* ignore */
        }
        return new Response("Host unavailable.", { status: 503 });
      }
      server.addEventListener("message", (event) => {
        if (typeof event.data === "string") {
          if (event.data.length > MAX_WS_MSG) {
            finish(1009, "Message too big");
            try { server.close(1009, "Message too big"); } catch { /* ignore */ }
            return;
          }
          this.sendPlayerToHost(connId, event.data, false);
        } else {
          const bytes = event.data instanceof ArrayBuffer ? new Uint8Array(event.data) : new Uint8Array(event.data.buffer || event.data);
          if (bytes.byteLength > MAX_WS_MSG) {
            finish(1009, "Message too big");
            try { server.close(1009, "Message too big"); } catch { /* ignore */ }
            return;
          }
          this.sendPlayerToHost(connId, bytes, true);
        }
      });
      const finish = (code, reason) => {
        this.wsPending.delete(connId);
        if (!this.players.has(connId)) return;
        this.players.delete(connId);
        this.sendHost({ t: "ws-close", id: connId, code: code || 1000, reason: reason || "" });
      };
      server.addEventListener("close", (event) => finish(event.code, event.reason));
      server.addEventListener("error", () => finish(1011, "Socket error"));
      return new Response(null, { status: 101, webSocket: client });
    }

    // 2b. Player HTTP request (HTML, JS/CSS bundles, map images, tokens, dice, sounds, book pages)
    if (this.pendingHttp.size >= MAX_PENDING_HTTP) {
      return new Response("Too many concurrent requests to this table.", { status: 429 });
    }
    const contentLength = Number(request.headers.get("content-length") ?? 0);
    if (contentLength > MAX_REQ_BODY) {
      return new Response("Request payload too large.", { status: 413 });
    }
    const reqId = `h${++this.seq}`;
    const hostRef = this.hostWs;
    // Reserve the pending slot BEFORE streaming the request body so concurrent chunked POSTs cannot bypass MAX_PENDING_HTTP.
    const slot = { resolve: () => undefined, timer: null, armTimer: null, started: false, controller: null, method: request.method };
    this.pendingHttp.set(reqId, slot);
    const headers = {};
    for (const [k, v] of request.headers.entries()) {
      if (!SKIP_REQ_HEADERS.has(k.toLowerCase())) headers[k] = v;
    }
    let bodyB64 = "";
    if (request.method !== "GET" && request.method !== "HEAD" && request.body) {
      try {
        const reader = request.body.getReader();
        const chunks = [];
        let total = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value || value.byteLength === 0) continue;
          total += value.byteLength;
          if (total > MAX_REQ_BODY) {
            reader.cancel().catch(() => undefined);
            if (this.pendingHttp.get(reqId) === slot) this.pendingHttp.delete(reqId);
            return new Response("Request payload too large.", { status: 413 });
          }
          chunks.push(value);
        }
        if (total > 0) {
          const merged = new Uint8Array(total);
          let offset = 0;
          for (const chunk of chunks) {
            merged.set(chunk, offset);
            offset += chunk.byteLength;
          }
          bodyB64 = bytesToB64(merged);
        }
      } catch {
        if (this.pendingHttp.get(reqId) === slot) this.pendingHttp.delete(reqId);
        return new Response("Bad request body.", { status: 400 });
      }
    }
    // If the host disconnected or reconnected while the request body was streaming, abort cleanly instead of hanging.
    if (this.hostWs !== hostRef || this.pendingHttp.get(reqId) !== slot) {
      if (this.pendingHttp.get(reqId) === slot) this.pendingHttp.delete(reqId);
      return new Response("The GM's table disconnected.", { status: 502 });
    }

    return await new Promise((resolve) => {
      const armTimer = () => {
        if (slot.timer) clearTimeout(slot.timer);
        slot.timer = setTimeout(() => {
          const pending = this.pendingHttp.get(reqId);
          if (!pending) return;
          this.pendingHttp.delete(reqId);
          this.sendHost({ t: "http-abort", id: reqId });
          if (!pending.started) resolve(new Response("The GM's table took too long to answer.", { status: 504 }));
          else {
            try {
              pending.controller.error(new Error("Gateway timeout"));
            } catch {
              /* ignore */
            }
          }
        }, 30000);
      };
      slot.resolve = resolve;
      slot.armTimer = armTimer;
      armTimer();
      const sent = this.sendHost({
        t: "http-req",
        id: reqId,
        method: request.method,
        path: subPath,
        headers,
        ip: clientIp,
        ...(bodyB64 ? { bodyB64 } : {}),
      });
      if (!sent) {
        clearTimeout(slot.timer);
        this.pendingHttp.delete(reqId);
        resolve(new Response("The GM's table is not connected.", { status: 503 }));
      }
    });
  }
}
