import { DurableObject } from "cloudflare:workers";

// The relay forwards opaque ciphertext. QR links carry the room key in their #fragment, which
// browsers never send here. So that students can also type a short room number, the board
// leaves the key with its room while the room is open; the room deletes everything when it expires.
const ROOM_PATTERN = /^(?:[1-9][0-9]{4}|[A-Z0-9]{8,32})$/;
const ID_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;
const KEY_PATTERN = /^[A-Za-z0-9_-]{22}$/;
const MAX_MESSAGE = 32 * 1024;
const MAX_PLAYERS = 80;
const ROOM_TTL = 12 * 60 * 60 * 1000;
const OPEN = 1;
// The board may run from a file or another address (config.js relayOrigin), so these two calls allow any origin.
const CORS_HEADERS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "content-type", "access-control-max-age": "86400" };
const JSON_HEADERS = { ...CORS_HEADERS, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
// Close codes that tell tablet-net.js to stop or slow down. Keep in step with CLOSE there.
const CLOSE_NO_ROOM = 4404;
const CLOSE_FULL = 4429;
const CLOSE_BUSY = 4503;
// Seconds a client should wait after the account ran out of its daily Durable Objects quota.
const BUSY_RETRY_AFTER = 300;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/") return Response.redirect(`${url.origin}/index.html`, 302);
    // Short address for students to type: <site>/play
    if (url.pathname === "/play" || url.pathname === "/play/") return Response.redirect(`${url.origin}/play.html`, 302);
    const match = url.pathname.match(/^\/relay\/([^/]+)(?:\/(open|join))?$/);
    if (!match) return new Response("Not found", { status: 404 });
    if (match[2] && request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
    if (!ROOM_PATTERN.test(match[1])) return new Response("Bad room", { status: 400, headers: match[2] ? CORS_HEADERS : {} });
    if (!match[2] && request.headers.get("Upgrade") !== "websocket") return new Response("Expected WebSocket", { status: 426 });
    try {
      return await env.ROOMS.get(env.ROOMS.idFromName(match[1])).fetch(request);
    } catch (error) {
      // On the free plan the account's Durable Objects stop for the day once the quota is used up
      // ("Exceeded allowed volume of requests in Durable Objects free tier."). Answer "busy", so
      // boards and tablets wait minutes instead of retrying every few seconds.
      if (!/exceeded/i.test(String(error?.message || error))) return new Response("Relay error", { status: 500, headers: match[2] ? CORS_HEADERS : {} });
      if (!match[2]) return refuse(request, CLOSE_BUSY, "busy", 503);
      return new Response(JSON.stringify({ busy: true }), { status: 503, headers: { ...JSON_HEADERS, "retry-after": String(BUSY_RETRY_AFTER) } });
    }
  }
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname.endsWith("/open")) return this.open(request);
    if (url.pathname.endsWith("/join")) return this.join(request);
    const params = url.searchParams;
    const role = params.get("role");
    const id = params.get(role === "host" ? "token" : "peer") || "";
    if (!["host", "player"].includes(role) || !ID_PATTERN.test(id)) return new Response("Bad request", { status: 400 });
    const owner = await this.ctx.storage.get("owner");
    if (role === "host") {
      // The first host to connect owns the room; later hosts must present the same token.
      const hash = await sha256(id);
      if (owner && owner !== hash) return new Response("Room taken", { status: 403 });
      if (!owner) await this.ctx.storage.put("owner", hash);
      await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL);
    } else {
      if (!owner) return refuse(request, CLOSE_NO_ROOM, "no room", 404);
      const others = this.ctx.getWebSockets("player").filter((ws) => ws.deserializeAttachment()?.peer !== id);
      if (others.length >= MAX_PLAYERS) return refuse(request, CLOSE_FULL, "room full", 429);
    }
    const { 0: client, 1: server } = new WebSocketPair();
    const previous = this.ctx.getWebSockets(role === "host" ? "host" : `peer:${id}`);
    this.ctx.acceptWebSocket(server, role === "host" ? ["host"] : ["player", `peer:${id}`]);
    server.serializeAttachment(role === "host" ? { role } : { role, peer: id });
    previous.forEach((ws) => close(ws, 4000, "replaced"));
    if (role === "host") {
      send(server, { type: "peers", peers: this.onlinePeers() });
      this.toPlayers({ type: "host", online: true });
    } else {
      send(server, { type: "host", online: this.hostSockets().length > 0 });
      this.toHost({ type: "join", peer: id });
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  // The board claims the room and leaves its key: POST {token, key}. 409 means another board owns it.
  async open(request) {
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: CORS_HEADERS });
    let body;
    try { body = JSON.parse(await request.text()); } catch { return new Response("Bad request", { status: 400, headers: CORS_HEADERS }); }
    if (!ID_PATTERN.test(body?.token || "") || !KEY_PATTERN.test(body?.key || "")) return new Response("Bad request", { status: 400, headers: CORS_HEADERS });
    const hash = await sha256(body.token);
    const owner = await this.ctx.storage.get("owner");
    if (owner && owner !== hash) return new Response("Room taken", { status: 409, headers: CORS_HEADERS });
    await this.ctx.storage.put({ owner: hash, key: body.key });
    await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL);
    return new Response(JSON.stringify({ ok: true }), { headers: JSON_HEADERS });
  }

  // A tablet that typed the room number asks for the key.
  async join(request) {
    if (request.method !== "GET") return new Response("Method not allowed", { status: 405, headers: CORS_HEADERS });
    const key = await this.ctx.storage.get("key");
    if (!key) return new Response(JSON.stringify({ open: false }), { status: 404, headers: JSON_HEADERS });
    return new Response(JSON.stringify({ open: true, key, host: this.hostSockets().length > 0 }), { headers: JSON_HEADERS });
  }

  async webSocketMessage(ws, message) {
    if (typeof message !== "string" || message.length > MAX_MESSAGE) return;
    const meta = ws.deserializeAttachment() || {};
    if (meta.role === "player") {
      this.toHost({ type: "msg", peer: meta.peer, data: message });
      return;
    }
    if (meta.role !== "host") return;
    let frame;
    try { frame = JSON.parse(message); } catch { return; }
    if (typeof frame?.data !== "string") return;
    const targets = frame.to === "*"
      ? this.ctx.getWebSockets("player")
      : ID_PATTERN.test(frame.to || "") ? this.ctx.getWebSockets(`peer:${frame.to}`) : [];
    targets.forEach((target) => send(target, { type: "msg", data: frame.data }));
  }

  async webSocketClose(ws, code) {
    this.disconnected(ws);
    close(ws, code === 1005 || code === 1006 ? 1000 : code, "closed");
  }

  async webSocketError(ws) {
    this.disconnected(ws);
  }

  async alarm() {
    this.ctx.getWebSockets().forEach((ws) => close(ws, 4001, "expired"));
    await this.ctx.storage.deleteAll();
  }

  disconnected(ws) {
    const meta = ws.deserializeAttachment() || {};
    if (meta.role === "player" && !this.ctx.getWebSockets(`peer:${meta.peer}`).some((other) => other !== ws && other.readyState === OPEN)) {
      this.toHost({ type: "leave", peer: meta.peer });
    }
    if (meta.role === "host" && !this.hostSockets().some((other) => other !== ws)) this.toPlayers({ type: "host", online: false });
  }

  hostSockets() {
    return this.ctx.getWebSockets("host").filter((ws) => ws.readyState === OPEN);
  }

  onlinePeers() {
    return [...new Set(this.ctx.getWebSockets("player").filter((ws) => ws.readyState === OPEN).map((ws) => ws.deserializeAttachment()?.peer).filter(Boolean))];
  }

  toHost(frame) {
    this.hostSockets().forEach((ws) => send(ws, frame));
  }

  toPlayers(frame) {
    this.ctx.getWebSockets("player").forEach((ws) => send(ws, frame));
  }
}

// A browser cannot read the status of a refused WebSocket handshake: it only sees close code 1006
// and would retry forever. So refusals are sent as a socket that is accepted and closed at once.
// Only pages that send codes=1 understand this. Older pages still open count an accepted socket as
// a success, reset their backoff and would come back every second, so they get the plain status.
function refuse(request, code, reason, status) {
  if (new URL(request.url).searchParams.get("codes") !== "1") return new Response(reason, { status });
  const { 0: client, 1: server } = new WebSocketPair();
  server.accept();
  server.close(code, reason);
  return new Response(null, { status: 101, webSocket: client });
}

function send(ws, frame) {
  try { ws.send(JSON.stringify(frame)); } catch {}
}

function close(ws, code, reason) {
  try { ws.close(code, reason); } catch {}
}

async function sha256(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
