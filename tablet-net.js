(function (root) {
  "use strict";
  // Board and tablets share one AES-GCM room key. QR links carry it in their #fragment; tablets
  // that type the 5-digit room number fetch it from the room, which keeps it only while open.
  // The relay routes frames by connection, so each tablet only ever receives its own view.
  const PROTOCOL = 1;
  const ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  function randomBytes(length) {
    return crypto.getRandomValues(new Uint8Array(length));
  }

  function toBase64Url(bytes) {
    let binary = "";
    bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function fromBase64Url(text) {
    const binary = atob(String(text).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  }

  function roomCode(length = 10) {
    return [...randomBytes(length)].map((byte) => ROOM_ALPHABET[byte % ROOM_ALPHABET.length]).join("");
  }

  // Five digits, never starting with 0, so it reads and types like a number.
  function roomNumber() {
    const value = new Uint32Array(1);
    crypto.getRandomValues(value);
    return String(10000 + (value[0] % 90000));
  }

  const randomId = () => toBase64Url(randomBytes(18));
  const newKey = () => toBase64Url(randomBytes(16));

  function joinUrl(origin, room, key) {
    return `${origin}/play.html#${room}.${key}`;
  }

  const ROOM_TEXT = "[1-9][0-9]{4}|[A-Z0-9]{8,32}";

  function isRoom(text) {
    return new RegExp(`^(?:${ROOM_TEXT})$`).test(String(text || ""));
  }

  function parseJoinHash(hash) {
    const match = String(hash || "").replace(/^#/, "").match(new RegExp(`^(${ROOM_TEXT})\\.([A-Za-z0-9_-]{22})$`));
    return match ? { room: match[1], key: match[2] } : null;
  }

  // dev.html (개발자용 확인 화면) holds the board and its tablets in frames and passes their messages
  // itself, without a network. Everywhere else there is no such page around this one.
  function devRelay() {
    if (typeof window === "undefined" || !new URLSearchParams(window.location.search).has("dev")) return null;
    try {
      for (let frame = window; frame !== frame.parent; frame = frame.parent) {
        if (frame.parent.MafiaDevRelay) return frame.parent.MafiaDevRelay;
      }
    } catch {}
    return null;
  }

  // Asks the room for its key. Returns { open, key, host }, { open: false } (unknown or expired room)
  // or { open: false, busy: true } (the relay is over its daily quota).
  async function lookupRoom(origin, room) {
    if (!isRoom(room)) return { open: false };
    const dev = devRelay();
    if (dev) return dev.lookupRoom(room);
    const response = await fetch(`${origin}/relay/${room}/join`, { cache: "no-store" });
    if (response.status === 404) return { open: false };
    if (response.status === 503) return { open: false, busy: true };
    if (!response.ok) throw new Error(`relay ${response.status}`);
    const body = await response.json();
    return body?.open && /^[A-Za-z0-9_-]{22}$/.test(body.key || "") ? { open: true, key: body.key, host: Boolean(body.host) } : { open: false };
  }

  async function importKey(keyText) {
    return crypto.subtle.importKey("raw", fromBase64Url(keyText), "AES-GCM", false, ["encrypt", "decrypt"]);
  }

  async function seal(key, message) {
    const iv = randomBytes(12);
    const body = encoder.encode(JSON.stringify({ ...message, v: PROTOCOL }));
    const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, body));
    const out = new Uint8Array(iv.length + sealed.length);
    out.set(iv);
    out.set(sealed, iv.length);
    return toBase64Url(out);
  }

  async function unseal(key, text) {
    const bytes = fromBase64Url(text);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12) }, key, bytes.slice(12));
    const message = JSON.parse(decoder.decode(plain));
    if (!message || message.v !== PROTOCOL || typeof message.t !== "string") throw new Error("protocol");
    return message;
  }

  // Close codes from the relay (relay/src/index.js). A browser cannot read why a handshake was
  // refused, so the relay accepts the socket and closes it at once with one of these.
  const CLOSE = { replaced: 4000, expired: 4001, noRoom: 4404, full: 4429, busy: 4503 };
  // Keep-alive, answered by the relay without waking the room. Every message counts toward the
  // relay's daily request quota, so this stays well under Cloudflare's 100-second idle limit but no lower.
  const PING_MS = 50000;
  // A lost Wi-Fi or a tablet waking up can leave a socket that looks open but carries nothing.
  // Anything we send must be followed by some answer: after this long without one, ask with a ping...
  const QUIET_MS = 3000;
  // ...and if not even that is answered, drop the socket and connect again.
  const PONG_MS = 6000;
  // The same for a connection that never finishes opening.
  const OPEN_MS = 15000;
  // The room may be gone for a moment while the board reopens it after it expired.
  const NO_ROOM_TRIES = 3;

  // Waits of about 1, 2, 4, 8, 16 then 30 s, each moved up to 30% either way, so a classroom of
  // tablets that lost the network together does not come back in one burst.
  function retryDelay(attempt) {
    const base = Math.min(30000, 1000 * 2 ** Math.min(Math.max(attempt - 1, 0), 5));
    return Math.round(base * (0.7 + Math.random() * 0.6));
  }

  // The relay ran out of its daily quota: about 2, 4 then 5 minutes, spread the same way.
  function busyDelay(attempt) {
    const base = Math.min(300000, 120000 * 2 ** Math.min(Math.max(attempt - 1, 0), 2));
    return Math.round(base * (0.7 + Math.random() * 0.6));
  }

  const pageHidden = () => typeof document !== "undefined" && document.visibilityState === "hidden";

  // One reconnecting WebSocket. Status is "connecting", "online", "offline" (with the number of
  // failed attempts so far), "busy" (the relay is over its daily quota; tries again in minutes),
  // or, when it stops for good, "replaced" (the same device opened the game elsewhere), "closed"
  // (the room no longer exists) or "full".
  // prepare() runs before every attempt: false stops for good, null retries later, "busy" waits long.
  // With pauseWhenHidden, a hidden page (tablet screen off) makes no attempts until it is shown again.
  function connect(url, { onFrame, onStatus, prepare, pauseWhenHidden = false }) {
    let socket = null;
    let retry = 0;
    let busy = 0;
    let noRoom = 0;
    let timer = 0;
    let pinger = 0;
    let quietTimer = 0;
    let deadline = 0;
    let closed = false;
    // "socket" while a socket is open or opening, "waiting" between tries, "busy", or "stopped".
    let phase = "waiting";
    let parked = false;
    const stop = (status) => {
      phase = "stopped";
      clearTimeout(timer);
      onStatus(status);
    };
    const schedule = (delay) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (pauseWhenHidden && pageHidden()) { parked = true; return; }
        open();
      }, delay);
    };
    const retryLater = () => {
      retry += 1;
      phase = "waiting";
      onStatus("offline", retry);
      schedule(retryDelay(retry));
    };
    const clearChecks = () => {
      clearTimeout(quietTimer);
      clearTimeout(deadline);
      quietTimer = 0;
      deadline = 0;
    };
    // Gives up on a socket without waiting for the browser to notice that it is dead.
    const drop = (dead) => {
      if (closed || socket !== dead) return;
      clearInterval(pinger);
      clearChecks();
      socket = null;
      try { dead.close(); } catch {}
      retryLater();
    };
    const probe = () => {
      const current = socket;
      if (closed || current?.readyState !== 1 || deadline) return;
      current.send("ping");
      deadline = setTimeout(() => drop(current), PONG_MS);
    };
    const waitBusy = () => {
      busy += 1;
      retry += 1;
      phase = "busy";
      onStatus("busy", retry);
      schedule(busyDelay(busy));
    };
    // Back on screen or back on the network: try now instead of sitting out the wait.
    // A busy relay keeps its long wait, since trying sooner cannot help.
    const wake = () => {
      if (closed || pageHidden()) return;
      if (parked) { parked = false; open(); return; }
      if (phase === "waiting" && retry > 0) { clearTimeout(timer); open(); return; }
      if (phase === "socket") probe();
    };
    const open = async () => {
      if (closed || phase === "stopped") return;
      phase = "socket";
      onStatus("connecting");
      if (prepare) {
        let ready;
        try { ready = await prepare(); } catch { ready = null; }
        if (closed || ready === false) { phase = "stopped"; return; }
        if (ready === "busy") { waitBusy(); return; }
        if (ready === null) { retryLater(); return; }
      }
      const current = new WebSocket(url);
      socket = current;
      let opened = false;
      clearChecks();
      deadline = setTimeout(() => drop(current), OPEN_MS);
      current.addEventListener("message", (event) => {
        if (socket !== current) return;
        clearChecks();
        if (event.data === "pong") return;
        // Online once the room has spoken: a refused socket opens too, then closes at once.
        if (!opened) {
          opened = true;
          retry = 0;
          busy = 0;
          noRoom = 0;
          onStatus("online");
          clearInterval(pinger);
          pinger = setInterval(probe, PING_MS);
        }
        let frame;
        try { frame = JSON.parse(event.data); } catch { return; }
        onFrame(frame);
      });
      current.addEventListener("close", (event) => {
        if (socket !== current) return;
        clearInterval(pinger);
        clearChecks();
        if (closed) return;
        if (event.code === CLOSE.replaced) { stop("replaced"); return; }
        if (event.code === CLOSE.full) { stop("full"); return; }
        if (event.code === CLOSE.busy) { waitBusy(); return; }
        if (event.code === CLOSE.noRoom) {
          noRoom += 1;
          if (noRoom >= NO_ROOM_TRIES) { stop("closed"); return; }
        }
        if (opened) retry = 0;
        retryLater();
      });
    };
    const onVisibility = () => { if (!pageHidden()) wake(); };
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisibility);
    if (typeof window !== "undefined") window.addEventListener("online", wake);
    // Start after the caller has its handle, so no status arrives before createHost/createPlayer return.
    queueMicrotask(open);
    return {
      send(text) {
        if (socket?.readyState !== 1) return false;
        socket.send(text);
        if (!quietTimer && !deadline) quietTimer = setTimeout(() => { quietTimer = 0; probe(); }, QUIET_MS);
        return true;
      },
      close() {
        closed = true;
        clearTimeout(timer);
        clearInterval(pinger);
        clearChecks();
        if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisibility);
        if (typeof window !== "undefined") window.removeEventListener("online", wake);
        socket?.close(1000, "bye");
      }
    };
  }

  // codes=1 tells the relay this page understands the CLOSE codes above.
  function socketUrl(origin, room, params) {
    return `${origin.replace(/^http/, "ws")}/relay/${room}?${new URLSearchParams({ ...params, codes: "1" })}`;
  }

  // Sends and receives are chained so encryption never reorders messages.
  function createChannel(keyText) {
    const keyPromise = importKey(keyText);
    let outbox = Promise.resolve();
    let inbox = Promise.resolve();
    return {
      send(build) {
        outbox = outbox.then(async () => build(await keyPromise)).catch(() => {});
      },
      receive(text, handle) {
        inbox = inbox.then(async () => handle(await unseal(await keyPromise, text))).catch(() => {});
      }
    };
  }

  // Claims the room for this board and leaves the key for typed room numbers.
  // true: ready, false: another board owns this number, "busy": the relay is over its daily quota,
  // null: try again later.
  async function openRoom(origin, room, key, token) {
    const response = await fetch(`${origin}/relay/${room}/open`, {
      method: "POST",
      headers: { "content-type": "text/plain;charset=UTF-8" },
      body: JSON.stringify({ token, key }),
      cache: "no-store"
    });
    if (response.status === 409) return false;
    if (response.status === 503) return "busy";
    return response.ok ? true : null;
  }

  function createHost({ origin, room, key, token, onStatus, onPeer, onMessage }) {
    const dev = devRelay();
    if (dev) return dev.createHost({ room, key, onStatus, onPeer, onMessage });
    const channel = createChannel(key);
    const connection = connect(socketUrl(origin, room, { role: "host", token }), {
      onStatus,
      async prepare() {
        const ready = await openRoom(origin, room, key, token);
        if (ready === false) onStatus("taken");
        return ready;
      },
      onFrame(frame) {
        if (frame.type === "peers" && Array.isArray(frame.peers)) frame.peers.forEach((peer) => onPeer(peer, true));
        if (frame.type === "join") onPeer(frame.peer, true);
        if (frame.type === "leave") onPeer(frame.peer, false);
        if (frame.type === "msg" && typeof frame.data === "string") channel.receive(frame.data, (message) => onMessage(frame.peer, message));
      }
    });
    const deliver = (to, message) => channel.send(async (cryptoKey) => connection.send(JSON.stringify({ to, data: await seal(cryptoKey, message) })));
    return {
      send: deliver,
      broadcast: (message) => deliver("*", message),
      close: () => connection.close()
    };
  }

  function createPlayer({ origin, room, key, peer, onStatus, onHost, onMessage }) {
    const dev = devRelay();
    if (dev) return dev.createPlayer({ room, peer, onStatus, onHost, onMessage });
    const channel = createChannel(key);
    // A tablet with its screen off has nothing to show, so it waits to be woken before retrying.
    // The board keeps trying even in the background: the whole room depends on it.
    const connection = connect(socketUrl(origin, room, { role: "player", peer }), {
      onStatus,
      pauseWhenHidden: true,
      onFrame(frame) {
        if (frame.type === "host") onHost(Boolean(frame.online));
        if (frame.type === "msg" && typeof frame.data === "string") channel.receive(frame.data, onMessage);
      }
    });
    return {
      send: (message) => channel.send(async (cryptoKey) => connection.send(await seal(cryptoKey, message))),
      close: () => connection.close()
    };
  }

  root.TabletNet = { PROTOCOL, roomCode, roomNumber, isRoom, randomId, newKey, joinUrl, parseJoinHash, lookupRoom, createHost, createPlayer };
})(globalThis);
