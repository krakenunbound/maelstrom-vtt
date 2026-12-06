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

const SKIP_RES_HEADERS = new Set(["connection", "keep-alive", "transfer-encoding", "upgrade"]);
const MAX_PLAYERS = 64;
const MAX_PENDING_HTTP = 64;
const MAX_REQ_BODY = 10 * 1024 * 1024; // 10 MB cap per relayed player HTTP upload

export class TableRelay extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.hostWs = null;
    this.hostKeyHash = null;
    this.players = new Map();
    this.pendingHttp = new Map();
    this.seq = 0;
  }

  // RPC method called by worker.js (/api/lobby/checkin & /api/lobby/join).
  isHostConnected() {
    return Boolean(this.hostWs && this.hostWs.readyState === 1);
  }

  sendHost(msg) {
    if (!this.hostWs || this.hostWs.readyState !== 1) return false;
    try {
      this.hostWs.send(JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }

  cleanupHost(ws) {
    if (this.hostWs !== ws) return;
    this.hostWs = null;
    this.hostKeyHash = null;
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
      const stream = new ReadableStream({
        start: (controller) => {
          pending.controller = controller;
        },
        cancel: () => {
          this.pendingHttp.delete(msg.id);
          clearTimeout(pending.timer);
        },
      });
      pending.resolve(new Response(stream, { status: Number(msg.status) || 200, headers }));
      return;
    }

    if (t === "http-chunk") {
      const pending = this.pendingHttp.get(msg.id);
      if (!pending?.controller || !msg.b64) return;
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

    if (t === "ws-msg" || t === "ws-bin") {
      const playerWs = this.players.get(msg.id);
      if (!playerWs || playerWs.readyState !== 1) return;
      try {
        playerWs.send(t === "ws-bin" ? b64ToBytes(msg.b64) : String(msg.data ?? ""));
      } catch {
        this.players.delete(msg.id);
      }
      return;
    }

    if (t === "ws-close") {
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
      if (this.isHostConnected() && this.hostKeyHash && this.hostKeyHash !== keyHash) {
        return new Response("This table id belongs to another host.", { status: 403 });
      }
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
          this.sendHost({ t: "ws-msg", id: connId, data: event.data });
        } else {
          const bytes = event.data instanceof ArrayBuffer ? new Uint8Array(event.data) : new Uint8Array(event.data.buffer || event.data);
          this.sendHost({ t: "ws-bin", id: connId, b64: bytesToB64(bytes) });
        }
      });
      const finish = (code, reason) => {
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
    const headers = {};
    for (const [k, v] of request.headers.entries()) {
      if (!SKIP_REQ_HEADERS.has(k.toLowerCase())) headers[k] = v;
    }
    let bodyB64 = "";
    if (request.method !== "GET" && request.method !== "HEAD") {
      const buf = new Uint8Array(await request.arrayBuffer());
      if (buf.length > MAX_REQ_BODY) {
        return new Response("Request payload too large.", { status: 413 });
      }
      if (buf.length > 0) bodyB64 = bytesToB64(buf);
    }

    return await new Promise((resolve) => {
      const timer = setTimeout(() => {
        const pending = this.pendingHttp.get(reqId);
        if (!pending) return;
        this.pendingHttp.delete(reqId);
        if (!pending.started) resolve(new Response("The GM's table took too long to answer.", { status: 504 }));
        else {
          try {
            pending.controller.error(new Error("Gateway timeout"));
          } catch {
            /* ignore */
          }
        }
      }, 30000);
      this.pendingHttp.set(reqId, { resolve, timer, started: false, controller: null });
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
        clearTimeout(timer);
        this.pendingHttp.delete(reqId);
        resolve(new Response("The GM's table is not connected.", { status: 503 }));
      }
    });
  }
}
