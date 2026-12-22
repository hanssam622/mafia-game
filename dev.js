// 개발자용 확인 화면: a real board and real tablets in frames, with made-up students who act by
// themselves. Messages between them stay on this page (MafiaDevRelay); nothing reaches a real room.
(function () {
  "use strict";

  const $ = (selector) => document.querySelector(selector);
  const escapeHTML = (text) => String(text ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  const any = (list) => list[Math.floor(Math.random() * list.length)];
  const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
  const NAMES = ["가온", "나래", "다솜", "라온", "마루", "바다", "사랑", "아람", "자두", "차돌", "카이", "타미", "파랑", "하늘", "구름", "노을", "단비", "루리", "미르", "별이", "솔이", "여울", "온새", "잎새", "초롱", "푸름", "한결", "다온", "이슬", "빛나"];
  const ROLES = {
    mafia: "마피아", godfather: "대부", spy: "스파이", police: "경찰", doctor: "의사", reporter: "기자", bodyguard: "경호원", roleblocker: "방해꾼",
    soldier: "군인", medium: "영매", priest: "성직자", detective: "탐정", clown: "광대", citizen: "시민"
  };
  const MAFIA_TEAM = ["mafia", "godfather", "spy"];
  const SCENES = {
    ready: "준비", role: "역할 확인", page: "안내", pick: "밤 선택(칠판)", night: "밤 선택", dawn: "밤 결과", news: "기자 특종", revival: "부활",
    discuss: "토론", nominate: "후보 지목", defense: "최후 변론", ballot: "투표 준비", vote: "투표", tally: "개표", verdict: "탈락 발표", end: "게임 끝"
  };

  // ---- The relay, without a network ----
  const rooms = new Map();
  const roomOf = (id) => {
    if (!rooms.has(id)) rooms.set(id, { host: null, key: "", players: new Map(), table: null });
    return rooms.get(id);
  };
  const copy = (message) => JSON.parse(JSON.stringify(message));

  window.MafiaDevRelay = {
    lookupRoom: async (id) => rooms.get(id)?.host ? { open: true, key: rooms.get(id).key, host: true } : { open: false },
    createHost({ room: id, key, onStatus, onPeer, onMessage }) {
      const room = roomOf(id);
      const host = { onPeer, onMessage };
      const deliver = (peer, message) => {
        const player = room.players.get(peer);
        if (!player || room.host !== host) return;
        const view = copy(message);
        room.table?.onView(peer, view);
        player.onMessage(copy(message));
      };
      queueMicrotask(() => {
        room.host = host;
        room.key = key;
        onStatus("online");
        room.players.forEach((player, peer) => { onPeer(peer, true); player.onHost?.(true); });
      });
      return {
        send: (peer, message) => queueMicrotask(() => deliver(peer, message)),
        broadcast: (message) => queueMicrotask(() => room.players.forEach((player, peer) => deliver(peer, message))),
        close: () => { if (room.host === host) { room.host = null; room.players.forEach((player) => player.onHost?.(false)); } }
      };
    },
    createPlayer({ room: id, peer, onStatus, onHost, onMessage }) {
      const room = roomOf(id);
      const player = { onStatus, onHost, onMessage, cut: false };
      queueMicrotask(() => {
        room.players.set(peer, player);
        room.table?.onPlayer(peer, player);
        onStatus?.("online");
        onHost?.(Boolean(room.host));
        room.host?.onPeer(peer, true);
      });
      return {
        send: (message) => queueMicrotask(() => {
          if (player.cut || room.players.get(peer) !== player || !room.host) return;
          room.table?.onSent(peer, message);
          room.host.onMessage(peer, copy(message));
        }),
        close: () => {
          if (room.players.get(peer) !== player) return;
          room.players.delete(peer);
          room.host?.onPeer(peer, false);
        }
      };
    }
  };

  // ---- What a made-up student does with the screen in front of them ----
  function decide(view, seat, table) {
    if (view.t === "lobby") {
      if (view.error) return null;
      if (view.mode === "type") return view.session ? null : { t: "join", name: seat.name, gender: seat.gender };
      return { t: "claim", name: seat.name, gender: seat.gender };
    }
    if (view.t !== "view" || !view.session) return null;
    if (view.screen === "role") return view.acked ? null : { t: "ack" };
    const lazy = table.style === "idle" || (table.style === "some" && seat.index % 3 === 2);
    if (lazy) return null;
    const team = MAFIA_TEAM.includes(view.role.key);
    const mates = view.mates.map((mate) => mate.name);
    // The mafia team agrees by taking the first suitable name in an order that changes every day.
    const agreed = (names) => names.filter((name) => !mates.includes(name) && name !== seat.name)
      .sort((a, b) => spread(a, view.round) - spread(b, view.round))[0];
    if (view.screen === "night" && !view.night.confirmed) {
      const names = view.night.options.filter((option) => !option.off).map((option) => option.name);
      if (!names.length) return null;
      const target = (table.style === "together" && team && agreed(names)) || any(names);
      return { t: "pick", target, confirm: true };
    }
    if (view.screen === "nominate" && !view.nominate.confirmed) {
      const names = view.nominate.options.map((option) => option.name);
      return { t: "nominate", target: (table.style === "together" && team && agreed(names)) || any(names), confirm: true };
    }
    if (view.screen === "vote" && !view.vote.pick) {
      const names = view.vote.candidates.map((option) => option.name);
      if (table.style === "tie") return { t: "vote", target: names[seat.index % names.length] };
      if (table.style === "together" && team && agreed(names)) return { t: "vote", target: agreed(names) };
      return { t: "vote", target: view.vote.noKill && Math.random() < .2 ? view.vote.noKill : any(names) };
    }
    if (view.screen === "defense" && view.defense.mine) return { t: "defenseDone" };
    if (view.screen === "board") {
      if (view.declare && !view.declare.current && Math.random() < .03) return { t: "declare", role: any(view.declare.options).key };
      if (view.ready && !view.ready.mine) return { t: "ready" };
    }
    return null;
  }

  function spread(name, round) {
    return [...name].reduce((sum, char) => (sum * 31 + char.charCodeAt(0) * (round + 7)) % 9973, 17);
  }

  // ---- A table: one board and its students ----
  function createTable({ quick = false, onProblem = () => {}, onChange = () => {}, onLog = () => {} } = {}) {
    const table = { seats: [], style: "random", speed: 1, room: "", frame: null, nights: new Map() };

    // The hidden engine of 학생끼리 sits inside the host's tablet, everything else in the board frame.
    table.debug = () => {
      try {
        const win = table.frame?.contentWindow;
        return win?.MafiaDebug || win?.document.querySelector(".engine-frame")?.contentWindow?.MafiaDebug || null;
      } catch { return null; }
    };

    table.seatOf = (peer) => table.seats.find((seat) => seat.peer === peer);

    table.addSeat = (name, index) => {
      const seat = { name, index, gender: index % 2 ? "male" : "female", peer: TabletNet.randomId(), auto: true, view: null, frame: null, line: null, online: true };
      table.seats.push(seat);
      return seat;
    };

    table.connect = (seat) => {
      seat.line?.close();
      seat.online = true;
      seat.line = window.MafiaDevRelay.createPlayer({ room: table.room, peer: seat.peer, onMessage: () => {}, onStatus: (status) => { if (status === "online") seat.line.send({ t: "hello" }); } });
    };

    table.cut = (seat, cut) => {
      const room = rooms.get(table.room);
      const player = room?.players.get(seat.peer) || seat.gone;
      if (!player) return;
      seat.online = !cut;
      player.cut = cut;
      if (cut) {
        seat.gone = player;
        room.players.delete(seat.peer);
        player.onStatus?.("offline", 3);
        room.host?.onPeer(seat.peer, false);
      } else {
        seat.gone = null;
        room.players.set(seat.peer, player);
        room.host?.onPeer(seat.peer, true);
        player.onStatus?.("online");
        player.onHost?.(Boolean(room.host));
        seat.line?.send({ t: "hello" });
      }
      onChange();
    };

    // The relay's side of the table: every message passes here.
    table.onPlayer = (peer) => {
      if (table.seatOf(peer)) return;
      // The host of 학생끼리 names their own device: that is the first seat.
      const host = table.seats.find((seat) => seat.isHost);
      if (host) host.peer = peer;
    };
    table.onSent = (peer, message) => {
      const seat = table.seatOf(peer);
      if (message.t !== "hello") onLog("up", seat?.name || "?", message);
    };
    table.onView = (peer, view) => {
      const seat = table.seatOf(peer);
      if (!seat) return;
      seat.view = view;
      onLog("down", seat.name, view);
      if (quick) inspect(view, seat, table, onProblem);
      table.think(seat);
      onChange();
    };

    table.think = (seat, now = quick) => {
      if (!seat.auto || !seat.view || !seat.online) return;
      const act = () => {
        seat.timer = 0;
        if (!seat.auto || !seat.online || !seat.view) return;
        const message = decide(seat.view, seat, table);
        const room = rooms.get(table.room);
        if (!message || !room?.host) return;
        table.onSent(seat.peer, message);
        room.host.onMessage(seat.peer, message);
      };
      if (now) { queueMicrotask(act); return; }
      // A choice still being thought over is dropped when the screen has moved on.
      const about = `${seat.view.round}:${seat.view.screen}:${Boolean(seat.view.defense?.mine)}`;
      if (seat.timer && seat.about === about) return;
      clearTimeout(seat.timer);
      seat.about = about;
      const [least, most] = seat.view.t === "lobby" ? [50, 400] : seat.view.screen === "board" ? [6000, 40000] : seat.view.screen === "defense" ? [4000, 8000] : [1500, 7000];
      seat.timer = setTimeout(act, (least + Math.random() * (most - least)) / table.speed);
    };

    table.watch = (win) => {
      win.addEventListener("error", (event) => onProblem("오류", event.message || `불러오지 못한 파일: ${event.target?.src || event.target?.href || "?"}`));
      win.addEventListener("unhandledrejection", (event) => onProblem("오류", String(event.reason?.message || event.reason)));
    };

    // Opens the board. `host` is the box for 학생끼리, where the first student's tablet runs the game.
    table.open = async (box, { group, name }) => {
      table.close();
      const frame = document.createElement("iframe");
      frame.title = group ? "방장 화면" : "칠판";
      Object.keys(localStorage).filter((key) => key.startsWith(`dev-${name}-`)).forEach((key) => localStorage.removeItem(key));
      // The board fills its frame at a classroom size and is scaled down to fit.
      if (group && !quick) {
        table.seats[0].isHost = true;
        frame.src = `./play.html?make=1&dev=${name}`;
      } else frame.src = `./index.html?room=1&dev=${name}${group ? "&engine=1" : ""}`;
      table.frame = frame;
      box.replaceChildren(frame);
      await new Promise((resolve) => frame.addEventListener("load", resolve, { once: true }));
      table.watch(frame.contentWindow);
      for (let i = 0; i < 200 && !table.debug(); i += 1) await wait(25);
      const inner = frame.contentDocument.querySelector(".engine-frame");
      if (inner) table.watch(inner.contentWindow);
      if (!table.debug()) throw new Error("칠판을 열지 못했습니다.");
      return frame;
    };

    // Seats the students at a room that is open now.
    table.join = async () => {
      for (let i = 0; i < 200 && !rooms.get(table.debug().room())?.host; i += 1) await wait(10);
      table.room = table.debug().room();
      rooms.get(table.room).table = table;
      table.seats.filter((seat) => !seat.isHost).forEach(table.connect);
      const host = table.seats.find((seat) => seat.isHost);
      if (host) {
        const [peer] = [...rooms.get(table.room).players.keys()].filter((known) => !table.seats.some((seat) => !seat.isHost && seat.peer === known));
        if (peer) { host.peer = peer; rooms.get(table.room).host.onMessage(peer, { t: "hello" }); }
      }
      for (let i = 0; i < 300 && table.debug().snapshot().students.length < table.seats.length; i += 1) await wait(quick ? 0 : 25);
    };

    table.close = () => {
      table.seats.forEach((seat) => { clearTimeout(seat.timer); seat.timer = 0; seat.line?.close(); seat.line = null; });
      rooms.delete(table.room);
      table.room = "";
      table.frame?.remove();
      table.frame = null;
    };
    return table;
  }

  // ---- Does a tablet ever get to know more than its student may? ----
  const ROLE_ICON = new RegExp(`/(${Object.keys(ROLES).filter((role) => role !== "citizen").join("|")})-(?:fe)?male\\.`);

  function inspect(view, seat, table, problem) {
    if (view.t !== "view" || !view.session) return;
    const truth = table.debug()?.snapshot();
    if (!truth?.session) return;
    const leak = (text) => problem("비밀 노출", `${seat.name}(${ROLES[truth.roles[seat.name]]}) 화면: ${text}`);
    if (view.name !== seat.name) leak(`${view.name} 학생의 화면을 받았습니다.`);
    if (view.role?.key !== truth.roles[view.name]) leak("역할 카드가 실제 직업과 다릅니다.");
    if (view.screen === "end") return;
    const mafia = (name) => MAFIA_TEAM.includes(truth.roles[name]);
    view.mates.forEach((mate) => {
      if (mafia(view.name) !== mafia(mate.name) || (!mafia(view.name) && truth.roles[mate.name] !== truth.roles[view.name])) leak(`동료가 아닌 ${mate.name} 학생이 동료로 나옵니다.`);
    });
    const cards = [...(view.night?.options || []), ...(view.nominate?.options || []), ...(view.vote?.candidates || []), ...(view.defense?.order || []), ...(view.claims || [])];
    cards.forEach((card) => {
      const known = truth.revealed.includes(card.name) || truth.declared[card.name];
      if (!known && (card.tag || ROLE_ICON.test(card.icon || ""))) leak(`${card.name} 학생의 직업이 그림이나 이름표에 드러납니다.`);
    });
    if (view.night) {
      // Everyone's list of the same night must read the same, whatever their role.
      const listed = view.night.options.map((option) => `${option.name}${option.grave ? "†" : ""}`).join();
      if (table.nights.has(view.round) && table.nights.get(view.round) !== listed) leak("밤 명단이 다른 학생과 다릅니다.");
      table.nights.set(view.round, listed);
    }
    [...(view.notes || []), ...(view.report ? [view.report] : [])].forEach((note) => {
      const owner = note.kind || (note.target || note.mark ? "police" : "");
      if (owner && truth.roles[view.name] !== owner) leak(`${ROLES[owner] || owner}만 알아야 할 밤 결과가 나옵니다.`);
    });
    if (view.scene && truth.phase === "night" && truth.scene !== "dawn") {
      const text = JSON.stringify([view.scene.lines, view.scene.caption]);
      const named = truth.students.find((name) => text.includes(name));
      if (named) leak(`밤 장면에 ${named} 학생의 이름이 나옵니다.`);
    }
  }

  // ---- 자동 검증: whole games at full speed ----
  function randomGame(index) {
    const count = 4 + Math.floor(Math.random() * 22);
    const playMode = ["tablet", "group", "board"][index % 3];
    const seats = Math.max(1, Math.round((count - .5) / 4));
    const roleCounts = {};
    roleCounts.mafia = Math.max(1, seats - (Math.random() < .5 ? 1 : 0));
    let room = Math.floor((count - roleCounts.mafia) * .8);
    ["spy", "godfather"].forEach((role) => { if (roleCounts.mafia + (roleCounts.spy || 0) + 1 < count / 2 - 1 && Math.random() < .4) { roleCounts[role] = 1; room -= 1; } });
    ["police", "doctor", "reporter", "bodyguard", "roleblocker", "soldier", "medium", "priest", "detective", "clown"].sort(() => Math.random() - .5)
      .forEach((role) => { if (room > 0 && Math.random() < .6) { const many = room > 4 && Math.random() < .2 ? 2 : 1; roleCounts[role] = many; room -= many; } });
    ["police", "doctor"].forEach((role) => { if (!roleCounts[role]) roleCounts[role] = 1; });
    if (count < 8) { Object.keys(roleCounts).forEach((role) => { if (!["mafia", "police", "doctor"].includes(role)) delete roleCounts[role]; }); roleCounts.mafia = 1; }
    return {
      count, playMode, roleCounts, style: any(["random", "random", "together", "tie", "some", "idle"]),
      votesOut: any([1, 1, 2, 3]), candidateCount: any([2, 3, 3, 4, 6]), defenseOn: Math.random() < .7, noKillVote: Math.random() < .4, dropouts: Math.random() < .3
    };
  }

  const describe = (game) => `${game.count}명 · ${{ tablet: "칠판+태블릿", group: "학생끼리", board: "칠판만" }[game.playMode]} · ${Object.entries(game.roleCounts).filter(([, count]) => count).map(([role, count]) => `${ROLES[role]} ${count}`).join(", ")} · 탈락 ${game.votesOut} · 후보 ${game.candidateCount}${game.defenseOn ? " · 변론" : ""}${game.noKillVote ? " · 안 죽이기" : ""} · 행동 ${$(`#style [value="${game.style}"]`).textContent}`;

  let checking = null;

  async function runChecks(total) {
    const report = { games: 0, total, wins: { mafia: 0, citizen: 0 }, clown: 0, stopped: 0, ended: 0, rounds: 0, problems: [], seconds: 0, scenes: {} };
    checking = report;
    const startedAt = Date.now();
    const box = document.createElement("div");
    box.style.cssText = "position:fixed;left:-4000px;top:0;width:1280px;height:720px";
    document.body.append(box);
    let game = null;
    const problem = (kind, text) => {
      const same = report.problems.find((entry) => entry.kind === kind && entry.text === text);
      if (same) same.times += 1;
      else if (report.problems.length < 60) report.problems.push({ kind, text, game: game ? describe(game) : "", times: 1 });
    };
    const tables = {};
    try {
      for (let index = 0; index < total && checking === report; index += 1) {
        game = randomGame(index);
        // One board per way of playing is kept open and used again, as in a real lesson.
        const kind = game.playMode === "group" ? "group" : "board";
        let table = tables[kind];
        if (!table) {
          const holder = document.createElement("div");
          box.append(holder);
          table = tables[kind] = createTable({ quick: true, onProblem: problem });
          await table.open(holder, { group: kind === "group", name: `check-${kind}` });
          table.frame.width = 1280;
          table.frame.height = 720;
        }
        await playOne(table, game, problem, report);
        report.games += 1;
        report.seconds = (Date.now() - startedAt) / 1000;
        renderReport(report);
      }
    } catch (error) {
      problem("오류", error.message);
    }
    Object.values(tables).forEach((table) => table.close());
    box.remove();
    report.finished = true;
    if (checking === report) checking = null;
    renderReport(report);
    return report;
  }

  async function playOne(table, game, problem, report) {
    const debug = table.debug();
    const { count, style, roleCounts, playMode, dropouts, ...rules } = game;
    table.style = style;
    table.nights.clear();
    table.seats.forEach((seat) => seat.line?.close());
    table.seats = [];
    debug.speed(1e9);
    NAMES.slice(0, count).forEach((name, index) => table.addSeat(name, index));
    const settings = { ...rules, autoPlay: true, voiceOn: false };
    debug.configure(playMode === "group" ? settings : { ...settings, playMode });
    if (playMode === "board") debug.setStudents(table.seats.map((seat) => seat.name));
    else {
      debug.setStudents([]);
      if (playMode === "tablet") debug.configure({ joinMode: "type" });
      await table.join();
    }
    debug.configure({ roleCounts });
    const reason = debug.problem();
    if (reason || !debug.start()) { problem("시작 못 함", reason || "게임이 시작되지 않았습니다."); return; }
    let last = "";
    let still = 0;
    let dead = [];
    for (let turn = 0; turn < 6000; turn += 1) {
      await wait();
      const now = debug.snapshot();
      report.scenes[now.scene] = (report.scenes[now.scene] || 0) + 1;
      if (now.scene === "end") { checkEnd(now, problem, report); debug.end(); return; }
      if (now.paused) {
        // The game stops by itself after a day without a single choice, and only then.
        if (style === "idle" || style === "some" || dropouts) report.stopped += 1;
        else problem("멈춤", `${now.round}일차에 자동 진행이 저절로 멈췄습니다.`);
        debug.end();
        return;
      }
      if (!now.session) { problem("멈춤", "게임이 끝나기 전에 준비 화면으로 돌아갔습니다."); return; }
      dead.filter((name) => !now.dead.includes(name)).forEach((name) => { if (!now.priestUsed.length) problem("규칙", `${name} 학생이 성직자 없이 되살아났습니다.`); });
      dead = now.dead;
      if (now.round > 80) { problem("멈춤", "80일이 지나도 끝나지 않습니다."); debug.end(); return; }
      if (dropouts && playMode !== "board" && Math.random() < .03) {
        const seat = any(table.seats);
        table.cut(seat, seat.online);
      }
      const key = JSON.stringify([now.round, now.step, now.scene, now.reveal, now.dead.length]);
      still = key === last ? still + 1 : 0;
      last = key;
      if (still > 60) { problem("멈춤", `${now.round}일차 ${SCENES[now.scene]}에서 더 나아가지 않습니다. (${now.message.slice(0, 40)})`); debug.end(); return; }
      if (playMode === "board") debug.boardPick();
      // Nobody waits here: with idle students the clock runs out at once.
      debug.tick();
    }
    problem("멈춤", "너무 오래 걸립니다.");
    debug.end();
  }

  function checkEnd(now, problem, report) {
    const living = now.students.filter((name) => !now.dead.includes(name));
    const attackers = living.filter((name) => ["mafia", "godfather"].includes(now.roles[name])).length;
    const team = living.filter((name) => MAFIA_TEAM.includes(now.roles[name])).length;
    if (now.phase === "citizen" && attackers) problem("규칙", "공격할 마피아가 남아 있는데 시민이 이겼습니다.");
    if (now.phase === "mafia" && team < living.length - team) problem("규칙", "마피아가 적은데 마피아가 이겼습니다.");
    now.clownWinners.forEach((name) => { if (now.roles[name] !== "clown") problem("규칙", `${name} 학생은 광대가 아닌데 광대로 이겼습니다.`); });
    if (now.priestUsed.some((name) => now.roles[name] !== "priest") || new Set(now.priestUsed).size !== now.priestUsed.length) problem("규칙", "성직자가 아닌 학생이 되살렸거나 두 번 되살렸습니다.");
    report.wins[now.phase] += 1;
    report.clown += now.clownWinners.length ? 1 : 0;
    report.rounds += now.round;
    report.ended += 1;
  }

  function renderReport(report) {
    const good = !report.problems.length;
    $("#checkButton").textContent = report.finished ? "다시 검증" : "멈추기";
    $("#checkResult").innerHTML = `
      ${report.finished ? "" : `<progress max="${report.total}" value="${report.games}"></progress>`}
      <p class="verdict ${good ? "is-ok" : "is-bad"}">${report.finished ? (good ? `${report.games}판 모두 이상 없음` : `${report.games}판에서 문제 ${report.problems.length}가지`) : `${report.games} / ${report.total}판 확인 중${good ? "" : ` · 문제 ${report.problems.length}가지`}`}</p>
      ${report.games ? `<p>시민 승 ${report.wins.citizen} · 마피아 승 ${report.wins.mafia} · 광대가 이긴 판 ${report.clown} · 아무도 고르지 않아 스스로 멈춘 판 ${report.stopped} · 평균 ${(report.rounds / Math.max(1, report.ended)).toFixed(1)}일 · ${report.seconds.toFixed(0)}초 걸림</p>` : ""}
      ${good ? "" : `<ul class="problems">${report.problems.map((entry) => `<li><b>${escapeHTML(entry.kind)}</b> ${escapeHTML(entry.text)}${entry.times > 1 ? ` (${entry.times}번)` : ""}<br><small>${escapeHTML(entry.game)}</small></li>`).join("")}</ul>`}`;
  }

  // ---- The desk: one table to watch and touch ----
  const log = [];
  let dirty = true;
  const table = createTable({
    onChange: () => { dirty = true; },
    onProblem: (kind, text) => addLog("!!", kind, { t: text }),
    onLog: addLog
  });
  let roleCounts = {};
  let handRoles = {};
  let busy = false;

  function addLog(way, name, message) {
    log.unshift({ at: new Date().toLocaleTimeString("ko-KR", { hour12: false }), way, name, text: JSON.stringify(message) });
    log.length = Math.min(log.length, 200);
    dirty = true;
  }

  const settings = () => ({
    playMode: $("#playMode").value,
    headcount: Math.max(4, Math.min(30, Number($("#headcount").value) || 12)),
    votesOut: Number($("#votesOut").value),
    candidateCount: Number($("#candidateCount").value),
    defenseOn: $("#defenseOn").checked,
    noKillVote: $("#noKillVote").checked,
    autoPlay: $("#autoPlay").checked
  });

  function fit(frame, width, height) {
    frame.width = width;
    frame.height = height;
    const box = frame.parentElement;
    const scale = () => { frame.style.transform = `scale(${box.clientWidth / width})`; };
    scale();
    new ResizeObserver(scale).observe(box);
  }

  // A new room with the chosen number of students.
  async function openTable() {
    if (busy) return;
    busy = true;
    try {
      const { playMode, headcount, ...rules } = settings();
      handRoles = {};
      table.close();
      table.seats = [];
      NAMES.slice(0, headcount).forEach((name, index) => table.addSeat(name, index));
      const group = playMode === "group";
      const box = $("#boardBox");
      box.style.aspectRatio = group ? "390 / 640" : "";
      box.style.maxWidth = group ? "420px" : "";
      const frame = await table.open(box, { group, name: "desk" });
      fit(frame, group ? 390 : 1280, group ? 640 : 720);
      const debug = table.debug();
      if (!group) debug.configure({ playMode, joinMode: "type" });
      debug.configure({ ...rules, voiceOn: false });
      if (playMode === "board") debug.setStudents(table.seats.map((seat) => seat.name));
      else await table.join();
      if (!Object.keys(roleCounts).length) roleCounts = debug.recommended(headcount);
      debug.configure({ roleCounts });
      setSpeed();
      table.seats.slice(group ? 1 : 0, group ? 5 : 4).forEach((seat) => { seat.show = playMode !== "board"; });
      renderRoleCounts();
      renderTablets();
    } finally {
      busy = false;
      dirty = true;
    }
  }

  function setSpeed() {
    table.speed = Number($("#speed").value) || 1;
    table.debug()?.speed(table.speed);
  }

  async function startGame() {
    const debug = table.debug();
    if (!debug) return;
    const now = debug.snapshot();
    if (now.session) debug.end();
    if (Object.keys(handRoles).length) debug.assign(Object.fromEntries(now.students.map((name) => [name, handRoles[name] || "citizen"])));
    else debug.configure({ roleCounts });
    const problem = debug.problem();
    if (problem) { $("#now").textContent = problem; return; }
    debug.start();
    dirty = true;
  }

  // Plays on at once, with every student deciding immediately, until the scene comes up.
  async function jump(target) {
    const debug = table.debug();
    if (!debug || busy) return;
    busy = true;
    try {
      if (["ready", "end"].includes(debug.snapshot().scene)) { await startGame(); await wait(); if (debug.snapshot().scene === target) return; }
      else if (debug.snapshot().scene === target) debug.skip();
      for (let i = 0; i < 400; i += 1) {
        const { scene } = debug.snapshot();
        if (scene === target || scene === "end" || scene === "ready") break;
        if (settings().playMode === "board") debug.boardPick();
        else table.seats.forEach((seat) => table.think(seat, true));
        await wait();
        // Everyone acting can bring the next scene by itself.
        if (debug.snapshot().scene === scene) debug.skip();
        await wait();
      }
    } finally {
      busy = false;
      dirty = true;
    }
  }

  function showSeat(seat, show) {
    seat.show = show;
    if (!show) {
      seat.frame?.remove();
      seat.frame = null;
      table.connect(seat);
    }
    renderTablets();
  }

  // A shown student is a real tablet page that takes over the made-up student's connection.
  function renderTablets() {
    const box = $("#tablets");
    const shown = table.seats.filter((seat) => seat.show);
    box.querySelectorAll(".tablet").forEach((card) => { if (!shown.some((seat) => seat.card === card)) card.remove(); });
    box.querySelector("p")?.remove();
    if (!shown.length) box.insertAdjacentHTML("beforeend", `<p>${settings().playMode === "board" ? "‘칠판만’으로 진행할 때는 학생 화면이 없습니다." : "왼쪽 표에서 ‘보기’를 누르면 그 학생의 화면이 여기에 나옵니다."}</p>`);
    shown.forEach((seat) => {
      if (seat.card?.isConnected && seat.frame) return;
      const card = document.createElement("article");
      card.className = "tablet";
      card.innerHTML = `<header><b>${escapeHTML(seat.name)}</b> <span></span><label class="check"><input type="checkbox" data-auto="${seat.index}" ${seat.auto ? "checked" : ""}> 자동</label><button type="button" data-show="${seat.index}" aria-label="${escapeHTML(seat.name)} 화면 닫기">✕</button></header><div class="screen-box"></div>`;
      seat.card = card;
      const store = `dev-seat${seat.index}`;
      localStorage.setItem(`${store}-mafiaTablet`, JSON.stringify({ room: table.room, peer: seat.peer, name: seat.name, gender: seat.gender }));
      seat.line?.close();
      seat.line = null;
      seat.frame = document.createElement("iframe");
      seat.frame.title = `${seat.name} 화면`;
      seat.frame.src = `./play.html?dev=seat${seat.index}#${table.room}.${rooms.get(table.room).key}`;
      card.querySelector(".screen-box").append(seat.frame);
      box.append(card);
      fit(seat.frame, 390, 720);
    });
  }

  function renderRoleCounts() {
    $("#roleCounts").innerHTML = Object.entries(ROLES).filter(([role]) => role !== "citizen").map(([role, label]) => `<li><label class="is-${MAFIA_TEAM.includes(role) ? "mafia" : role === "clown" ? "solo" : "citizen"}">${label} <input type="number" min="0" max="10" data-count="${role}" value="${roleCounts[role] || 0}"></label></li>`).join("");
  }

  function renderDesk() {
    if (!dirty) return;
    dirty = false;
    const debug = table.debug();
    const now = debug?.snapshot();
    if (!now) return;
    $("#now").textContent = now.session ? `${now.round}일차 · ${SCENES[now.scene]}${now.paused ? " (멈춤)" : ""}` : busy ? "준비하는 중…" : `${now.students.length}명 준비 완료`;
    $("#startButton").textContent = now.session ? "새 게임" : "게임 시작";
    document.querySelectorAll("[data-jump]").forEach((button) => button.setAttribute("aria-current", String(button.dataset.jump === now.scene)));
    // A list that is open must not be drawn again under the pointer.
    if (!$("#seatRows").contains(document.activeElement)) {
      const chosen = now.session ? now.roles : handRoles;
      $("#seatRows").innerHTML = table.seats.map((seat) => {
        const role = chosen[seat.name] || (Object.keys(handRoles).length ? "citizen" : "");
        const team = MAFIA_TEAM.includes(role) ? "mafia" : role === "clown" ? "solo" : "citizen";
        const status = now.dead.includes(seat.name) ? "탈락" : seat.view?.screen === "night" ? (seat.view.night.confirmed ? "고름" : "고르는 중") : now.declared[seat.name] ? `“${ROLES[now.declared[seat.name]]}”` : "";
        return `<tr class="${now.dead.includes(seat.name) ? "is-dead" : ""}">
          <td>${escapeHTML(seat.name)}${seat.isHost ? " (방장)" : ""}</td>
          <td class="is-${team}">${now.session ? ROLES[role] : `<select data-role="${seat.index}" aria-label="${escapeHTML(seat.name)} 직업"><option value="">무작위</option>${Object.entries(ROLES).map(([key, label]) => `<option value="${key}" ${key === role ? "selected" : ""}>${label}</option>`).join("")}</select>`}</td>
          <td>${status}</td>
          <td><input type="checkbox" data-auto="${seat.index}" ${seat.auto ? "checked" : ""} aria-label="${escapeHTML(seat.name)} 자동으로 고르기"></td>
          <td>${settings().playMode === "board" || seat.isHost ? "" : `<button type="button" data-show="${seat.index}">${seat.show ? "닫기" : "보기"}</button>`}</td>
          <td>${settings().playMode === "board" ? "" : `<button type="button" data-cut="${seat.index}">${seat.online ? "끊기" : "다시 연결"}</button>`}</td></tr>`;
      }).join("");
    }
    table.seats.filter((seat) => seat.show && seat.card).forEach((seat) => {
      const role = now.session ? now.roles[seat.name] : "";
      const tag = seat.card.querySelector("header span");
      tag.textContent = role ? ROLES[role] : "";
      tag.className = `is-${MAFIA_TEAM.includes(role) ? "mafia" : role === "clown" ? "solo" : "citizen"}`;
      seat.card.querySelector("[data-auto]").checked = seat.auto;
    });
    if ($(".log-box").open) $("#log").innerHTML = log.map((entry) => `<li class="${entry.way === "up" ? "from-tablet" : ""}"><span>${entry.at}</span><span>${entry.way === "up" ? "→ 칠판" : entry.way === "down" ? "← 칠판" : "문제"} ${escapeHTML(entry.name)}</span><span title="${escapeHTML(entry.text)}">${escapeHTML(entry.text)}</span></li>`).join("");
  }

  document.addEventListener("click", (event) => {
    const target = event.target.closest("button");
    if (!target) return;
    const seat = table.seats[target.dataset.show ?? target.dataset.cut];
    if (target.dataset.jump) jump(target.dataset.jump);
    if (target.dataset.show && seat) showSeat(seat, !seat.show);
    if (target.dataset.cut && seat) { target.blur(); table.cut(seat, seat.online); }
    const action = target.dataset.do;
    if (action === "start") startGame();
    if (action === "end") table.debug()?.end();
    if (action === "skip") table.debug()?.skip();
    if (action === "roles-recommend" || action === "roles-all") {
      const count = settings().headcount;
      roleCounts = action === "roles-recommend" ? table.debug().recommended(count) : Object.fromEntries(Object.keys(ROLES).filter((role) => role !== "citizen").slice(0, count - 2).map((role) => [role, 1]));
      handRoles = {};
      table.debug().configure({ roleCounts });
      renderRoleCounts();
    }
    if (action === "check") {
      if (checking) checking = null;
      else runChecks(Math.max(1, Math.min(500, Number($("#checkGames").value) || 30)));
    }
    dirty = true;
  });

  document.addEventListener("change", (event) => {
    const { target } = event;
    if (["playMode", "headcount"].includes(target.id)) { if (target.id === "headcount") roleCounts = {}; openTable(); return; }
    if (target.id === "style") { table.style = target.value; table.seats.forEach((seat) => table.think(seat)); }
    if (target.id === "speed") setSpeed();
    if (["autoPlay", "votesOut", "candidateCount", "defenseOn", "noKillVote"].includes(target.id)) {
      const { playMode, headcount, ...rules } = settings();
      table.debug()?.configure(rules);
    }
    if (target.dataset.count) {
      roleCounts = { ...roleCounts, [target.dataset.count]: Math.max(0, Number(target.value) || 0) };
      handRoles = {};
      table.debug()?.configure({ roleCounts });
    }
    if (target.dataset.role) {
      const { name } = table.seats[target.dataset.role];
      if (target.value) handRoles[name] = target.value; else delete handRoles[name];
      target.blur();
    }
    if (target.dataset.auto) {
      const seat = table.seats[target.dataset.auto];
      seat.auto = target.checked;
      if (seat.auto) table.think(seat);
    }
    dirty = true;
  });

  $(".log-box").addEventListener("toggle", () => { dirty = true; });
  setInterval(() => { dirty = true; }, 1000);
  setInterval(renderDesk, 150);
  window.MafiaDev = { table, runChecks, jump, openTable, startGame, scenes: SCENES };
  if (window.location.protocol === "file:") $("#boardBox").innerHTML = "<p>이 화면은 웹 주소(http)로 열어야 합니다.</p>";
  else openTable();
})();
