(function () {
  "use strict";
  const els = {
    app: document.querySelector("#app"),
    banner: document.querySelector("#banner"),
    screen: document.querySelector("#screen"),
    infoBar: document.querySelector("#infoBar"),
    infoButton: document.querySelector("#infoButton"),
    infoSheet: document.querySelector("#infoSheet"),
    topBar: document.querySelector("#topBar"),
    roomChip: document.querySelector("#roomChip"),
    timerChip: document.querySelector("#timerChip"),
    hostButton: document.querySelector("#hostButton"),
    hostSheet: document.querySelector("#hostSheet")
  };
  const pageParams = new URLSearchParams(window.location.search);
  const DEV_NAME = /^[a-z0-9-]{1,20}$/.test(pageParams.get("dev") || "") ? pageParams.get("dev") : "";
  const STORAGE = `${DEV_NAME ? `dev-${DEV_NAME}-` : ""}mafiaTablet`;
  // 학생끼리: this device made the room. The game itself runs in a hidden frame (index.html?engine=1).
  const isHost = pageParams.get("make") === "1";
  let engine = null;
  let hostOpen = false;
  let hostTab = "";
  let hostClosing = false;
  const CODE_LENGTH = 5;
  // The board sends the key for this choice with each ballot; only the words live here.
  const NO_KILL_LABEL = "아무도 죽이지 말자";
  const escapeHTML = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  let joined = null;
  let code = "";
  let codeError = "";
  let checking = false;
  let typedName = "";
  let typedGender = "";
  let joining = false;
  let lobby = null;
  let view = null;
  const preloaded = new Image();
  let status = "connecting";
  let failures = 0;
  let hostOnline = false;
  let pendingName = "";
  let voteChoice = "";
  let voteBallot = "";
  let roleSeen = false;
  let holding = "";
  // A finger on a button: screens that arrive meanwhile wait, so the button is not swapped away mid-tap.
  let pressing = false;
  let pressTimer = 0;
  const heldMessages = [];
  // The last choice sent, until the board shows it back. Sent again after a lost connection.
  let unsent = null;
  let rejoined = false;
  let wakeLock = null;
  let connection = null;
  // "나는 경찰이다" sheet on the day screen.
  let declareOpen = false;
  // The board's countdown: { stamp, deadline, paused, ms, kind }. The tablet counts down itself.
  let timer = null;

  function renderCenter(title, body, extra = "") {
    els.screen.innerHTML = `<div class="center-card"><h1>${escapeHTML(title)}</h1><p>${escapeHTML(body)}</p>${extra}</div>`;
  }

  function avatar(src, className = "avatar") {
    return `<img class="${className}" src="${escapeHTML(src || "./assets/chibi/citizen-male-01.webp")}" alt="">`;
  }

  // What the class knows about a classmate's role: "확정 시민" (the reporter's article) or
  // "나는 경찰!" (only what they said, maybe a lie).
  function roleTag(option) {
    return option?.tag ? `<em class="role-tag is-${option.tagKind === "confirmed" ? "confirmed" : "claimed"}">${escapeHTML(option.tag)}</em>` : "";
  }

  function clockText(ms) {
    const total = Math.ceil(Math.max(0, ms) / 1000);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
  }

  function renderTimer() {
    const stopped = Boolean(joined && view?.session && view.paused);
    const show = Boolean(timer && joined && view?.session);
    els.timerChip.classList.toggle("is-hidden", !show && !stopped);
    if (!show && stopped) {
      els.timerChip.classList.remove("is-ending");
      els.timerChip.innerHTML = `<span>${inGroup() ? "방장이" : "선생님이"} 다시 시작하면 이어져요</span><b>멈춤</b>`;
    }
    if (!show) return;
    const left = timer.paused ? timer.ms : timer.deadline - Date.now();
    els.timerChip.classList.toggle("is-ending", !timer.paused && left <= 10000);
    els.timerChip.innerHTML = `<span>${escapeHTML(timer.kind)}</span><b>${timer.paused ? "멈춤 " : ""}${clockText(left)}</b>`;
  }

  function loadSaved() {
    try { return JSON.parse(localStorage.getItem(STORAGE) || "{}") || {}; } catch { return {}; }
  }

  function saveSaved(patch) {
    try { localStorage.setItem(STORAGE, JSON.stringify({ ...loadSaved(), ...patch })); } catch {}
  }

  function renderBanner() {
    let text = "";
    // Stopped for good: the room is gone or full. Only a new room number helps.
    const ended = status === "closed" || status === "full";
    if (joined && status === "replaced") text = "다른 창에서 이 게임에 접속했어요. 이 창은 닫아 주세요.";
    else if (joined && status === "closed") text = "이 방은 닫혔어요. 방 번호를 다시 넣어 주세요.";
    else if (joined && status === "full") text = "방이 가득 찼어요. 선생님께 알려 주세요.";
    else if (joined && status === "busy") text = "지금은 서버에 연결할 수 없어요. 몇 분 뒤에 저절로 다시 연결해요.";
    else if (joined && status !== "online") text = failures >= 3 ? "연결이 안 돼요. 와이파이를 확인하거나 방 번호를 다시 넣어보세요." : "연결하는 중…";
    else if (joined && !hostOnline) text = inGroup() ? "방장 기기가 잠들었거나 연결이 끊겼어요. 방장에게 화면을 켜 달라고 말해 주세요." : "선생님 화면을 기다리는 중…";
    const offerLeave = joined && (ended || (failures >= 3 && status !== "online" && status !== "busy"));
    els.banner.innerHTML = text ? `<span>${escapeHTML(text)}</span>${offerLeave ? '<button class="ghost" data-action="leave">방 번호 다시 넣기</button>' : ""}` : "";
    els.banner.classList.toggle("is-hidden", !text);
  }

  // No board and no teacher: everything is on this screen.
  function inGroup() {
    return isHost || Boolean(view?.group || lobby?.group);
  }

  // What to do after choosing: look at the board, or here at who is still choosing.
  function waitLine() {
    if (!inGroup()) return "칠판을 보세요.";
    const progress = view.progress;
    return progress ? `친구들을 기다리고 있어요. (${progress.done} / ${progress.total}명)` : "잠시만 기다려요.";
  }

  // Room number and the way out, only while nothing in the game depends on this tablet yet.
  function renderTopBar() {
    const show = Boolean(joined) && (Boolean(lobby) || view?.screen === "wait" || !view);
    els.topBar.classList.toggle("is-hidden", !show || isHost);
    if (show) els.roomChip.textContent = `방 ${joined.room}`;
  }

  function render() {
    renderBanner();
    renderTopBar();
    renderTimer();
    renderHostSheet();
    if (!joined && isHost) { renderCenter("방을 만드는 중", hostClosing ? "방을 닫았어요." : "잠시만 기다려 주세요."); return; }
    if (!joined) { renderCode(); return; }
    els.app.dataset.phase = view?.phase || "night";
    const showInfo = Boolean(view?.session && view.role && !["role", "end"].includes(view.screen));
    els.infoBar.classList.toggle("is-hidden", !showInfo);
    renderInfoSheet();
    if (lobby) { renderLobby(); return; }
    if (!view) {
      const waiting = { closed: "이 방은 이제 열려 있지 않아요.", full: "방에 자리가 없어요.", busy: "서버에 다시 연결되기를 기다리고 있어요." };
      renderCenter("교실 마피아", waiting[status] || "게임에 연결하고 있어요.");
      return;
    }
    const screens = { wait: renderWait, role: renderRole, night: renderNight, nominate: renderNominate, vote: renderVote, defense: renderDefense, dead: renderDead, end: renderEnd };
    (screens[view.screen] || renderBoard)();
  }

  function renderCode() {
    const saved = loadSaved();
    const last = /^[1-9][0-9]{4}$/.test(saved.room || "") ? saved.room : "";
    els.screen.innerHTML = `
      <div class="code-screen">
        <header class="screen-head"><p class="eyebrow">교실 마피아</p><h1>방 번호를 입력하세요</h1>
          <p>칠판이나 방장 화면에 보이는 다섯 자리 숫자예요.</p></header>
        <div class="code-boxes${checking ? " is-checking" : ""}" aria-label="방 번호 ${code}">
          ${Array.from({ length: CODE_LENGTH }, (_, i) => `<span class="${i < code.length ? "is-filled" : ""}">${code[i] || ""}</span>`).join("")}
        </div>
        <p class="code-message${codeError ? " is-error" : ""}" role="status">${checking ? "방을 찾는 중…" : escapeHTML(codeError)}</p>
        <div class="keypad">
          ${["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "back"].map((key) => key
            ? `<button class="key" data-key="${key}" ${checking ? "disabled" : ""} aria-label="${key === "back" ? "지우기" : key}">${key === "back" ? "⌫" : key}</button>`
            : "<span></span>").join("")}
        </div>
        ${last && !code ? `<button class="ghost" data-action="last-room">지난 방 ${last}(으)로 들어가기</button>` : ""}
        <div class="make-room"><p>칠판도 선생님도 없이 친구들끼리 하려면</p>
          <a class="button ghost" href="./play.html?make=1${DEV_NAME ? `&dev=${DEV_NAME}` : ""}">우리끼리 방 만들기</a></div>
      </div>`;
  }

  function pressKey(key) {
    if (checking) return;
    codeError = "";
    if (key === "back") code = code.slice(0, -1);
    else if (/^[0-9]$/.test(key) && code.length < CODE_LENGTH) code += key;
    renderCode();
    if (code.length === CODE_LENGTH) findRoom(code);
  }

  async function findRoom(number) {
    if (!/^[1-9][0-9]{4}$/.test(number)) {
      codeError = "방 번호를 다시 확인해 주세요.";
      code = "";
      renderCode();
      return;
    }
    checking = true;
    renderCode();
    let found = null;
    try { found = await TabletNet.lookupRoom(window.location.origin, number); } catch { found = undefined; }
    checking = false;
    if (found?.open) {
      code = "";
      enterRoom({ room: number, key: found.key });
      return;
    }
    codeError = found === undefined ? "인터넷에 연결되지 않았어요. 와이파이를 확인해 주세요."
      : found.busy ? "지금은 서버에 연결할 수 없어요. 몇 분 뒤에 다시 넣어 주세요."
        : "그 번호의 방이 없어요. 방 번호를 다시 확인해 주세요.";
    code = "";
    renderCode();
  }

  function renderLobby() {
    if (lobby.mode === "type") { renderTypeLobby(); return; }
    const names = lobby.names || [];
    els.screen.innerHTML = `
      <header class="screen-head"><p class="eyebrow">교실 마피아</p><h1>내 이름을 골라 주세요</h1>
        <p>다른 친구의 이름을 고르지 않도록 조심하세요.</p></header>
      ${lobby.error ? `<p class="form-error" role="alert">${escapeHTML(lobby.error)}</p>` : ""}
      <div class="pick-grid">
        ${names.length ? names.map((entry) => `
          <button class="pick-card${entry.taken ? " is-taken" : ""}" data-claim="${escapeHTML(entry.name)}" ${entry.taken ? "disabled" : ""}>
            ${avatar(entry.icon)}<span>${escapeHTML(entry.name)}</span>${entry.taken ? "<small>선택됨</small>" : ""}
          </button>`).join("") : '<p class="empty">선생님이 아직 명단을 등록하지 않았어요.</p>'}
      </div>
      ${pendingName ? `
        <div class="confirm-sheet" role="dialog" aria-modal="true" aria-label="이름 확인">
          <p><strong>${escapeHTML(pendingName)}</strong> 학생이 맞나요?</p>
          ${lobby.session ? "" : `<p class="form-label">내 캐릭터</p>${genderPick()}`}
          <div class="confirm-actions"><button data-action="cancel-claim">아니요</button><button class="primary" data-action="claim" ${lobby.session || typedGender ? "" : "disabled"}>맞아요</button></div>
        </div>` : ""}
    `;
  }

  function genderPick() {
    return `<div class="gender-pick" role="group" aria-label="내 캐릭터">
      ${[["male", "남학생"], ["female", "여학생"]].map(([gender, label]) => `
        <button type="button" class="gender-card${typedGender === gender ? " is-selected" : ""}" data-gender="${gender}" aria-pressed="${typedGender === gender}">
          ${avatar(`./assets/chibi/citizen-${gender}-01.webp`)}<span>${label}</span>
        </button>`).join("")}
    </div>`;
  }

  function renderTypeLobby() {
    const active = document.activeElement?.id === "nameInput";
    const ready = typedName.trim() && typedGender;
    els.screen.innerHTML = `
      <header class="screen-head"><p class="eyebrow">교실 마피아</p><h1>내 이름을 입력하세요</h1>
        <p>${inGroup() ? "친구들이" : "선생님과 친구들이"} 알아볼 수 있게 써 주세요.</p></header>
      ${lobby.error ? `<p class="form-error" role="alert">${escapeHTML(lobby.error)}</p>` : ""}
      <form class="name-form" id="nameForm" autocomplete="off">
        <label class="sr-only" for="nameInput">이름</label>
        <input id="nameInput" class="name-input" maxlength="${Number(lobby.limit) || 12}" placeholder="이름" value="${escapeHTML(typedName)}" enterkeyhint="go" autocapitalize="off" spellcheck="false">
        <p class="form-label">내 캐릭터</p>
        ${genderPick()}
        <button class="primary wide" type="submit" ${ready && !joining ? "" : "disabled"}>${joining ? "들어가는 중…" : "들어가기"}</button>
        ${lobby.session ? '<p class="hint">게임이 이미 시작했어요. 이번 판에 있던 이름만 다시 들어올 수 있어요.</p>' : ""}
      </form>`;
    if (active) {
      const input = els.screen.querySelector("#nameInput");
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  }

  function submitName() {
    const name = typedName.trim();
    if (!name || !typedGender || joining) return;
    joining = true;
    saveSaved({ name, gender: typedGender });
    send({ t: "join", name, gender: typedGender });
    renderTypeLobby();
    // No answer within a few seconds (for example the board was offline): let them try again.
    setTimeout(() => { if (joining) { joining = false; if (lobby?.mode === "type") renderTypeLobby(); } }, 5000);
  }

  function renderWait() {
    if (isHost) { renderHostRoom(); return; }
    els.screen.innerHTML = `
      <div class="center-card">
        ${avatar(view.icon, "avatar large")}
        <h1>${escapeHTML(view.name)}</h1>
        <p>준비 완료! ${inGroup() ? "방장이" : "선생님이"} 게임을 시작하면 역할 카드가 나와요.</p>
        <button class="ghost" data-action="unclaim">이름 바꾸기</button>
      </div>`;
  }

  function roleFront() {
    const role = view.role;
    const mates = view.mates?.length
      ? `<p class="mates">${role.team === "mafia" ? "마피아 동료" : "같은 직업 동료"}: ${view.mates.map((mate) => `<b>${escapeHTML(mate.name)}</b>${mate.label !== role.label ? `(${escapeHTML(mate.label)})` : ""}`).join(", ")}</p>`
      : "";
    return `
      <img class="role-art" src="${escapeHTML(role.art)}" alt="">
      <strong>${escapeHTML(role.label)}</strong>
      <span class="team team-${role.team}">${escapeHTML(role.teamLabel)}</span>
      <p>${escapeHTML(role.description)}</p>
      ${role.hint ? `<p class="hint">${escapeHTML(role.hint)}</p>` : ""}
      ${mates}`;
  }

  function renderRole() {
    els.screen.innerHTML = `
      <header class="screen-head"><p class="eyebrow">역할 확인</p><h1>내 역할 카드</h1>
        <p>주변 친구에게 보이지 않게 화면을 가리고 확인하세요.</p></header>
      <div class="role-card${holding === "role" ? " is-open" : ""}" data-hold="role" role="button" tabindex="0" aria-label="누르고 있는 동안 역할 보기">
        <div class="card-back"><span>?</span><p>카드를 <b>누르고 있으면</b> 역할이 보여요</p></div>
        <div class="card-front">${roleFront()}</div>
      </div>
      <footer class="action-bar">
        ${view.acked
          ? `<p class="done">확인 완료! ${waitLine()}</p>`
          : `<button class="primary wide" data-action="ack" ${roleSeen ? "" : "disabled"}>${roleSeen ? "역할을 확인했어요" : "먼저 카드를 눌러 역할을 확인하세요"}</button>`}
      </footer>`;
  }

  function renderNight() {
    const night = view.night;
    const picksByTarget = new Map();
    (night.matePicks || []).forEach(({ name, target }) => {
      if (!picksByTarget.has(target)) picksByTarget.set(target, []);
      picksByTarget.get(target).push(name);
    });
    // Done: the grid goes away, so the choice is not left lit on the desk.
    if (night.confirmed) {
      els.screen.innerHTML = `
      <div class="center-card">
        <p class="eyebrow">${view.round}일차 밤</p>
        <h1>선택 완료!</h1>
        <p>${inGroup() ? waitLine() : "다른 친구들이 고를 때까지 기다려요. 밤이 끝나면 칠판을 보세요."}</p>
        <button class="ghost" data-action="repick">다시 고르기</button>
      </div>`;
      return;
    }
    // Every role sees the same words here, so a glance at a neighbour's screen gives nothing away.
    els.screen.innerHTML = `
      <header class="screen-head"><p class="eyebrow">${view.round}일차 밤</p><h1>오늘 밤 선택</h1>
        <p class="prompt">한 명을 골라 주세요.</p>
        <p class="hint" role="status" aria-live="polite">무엇을 고르는지는 아래 ‘내 정보 보기’를 누르고 있으면 보여요.</p></header>
      <div class="pick-grid">
        ${night.options.map((option) => `
          <button class="pick-card${option.name === night.pick ? " is-selected" : ""}${option.grave ? " is-grave" : ""}" data-pick="${escapeHTML(option.name)}" ${night.confirmed ? "disabled" : ""} aria-pressed="${option.name === night.pick}">
            ${avatar(option.icon)}<span>${escapeHTML(option.name)}</span>${option.grave ? "<small>탈락</small>" : ""}${roleTag(option)}
            ${(picksByTarget.get(option.name) || []).map((mate) => `<em class="mate-tag">${escapeHTML(mate)}</em>`).join("")}
          </button>`).join("")}
      </div>
      <footer class="action-bar">
        <button class="primary wide" data-action="confirm-pick" ${night.pick ? "" : "disabled"}>${night.pick ? `${escapeHTML(night.pick)} 선택하기` : "한 명을 골라 주세요"}</button>
      </footer>`;
  }

  function renderNominate() {
    const nominate = view.nominate;
    if (nominate.confirmed) {
      els.screen.innerHTML = `
      <div class="center-card">
        <p class="eyebrow">${view.round}일차 낮</p>
        <h1>지목 완료!</h1>
        <p>${waitLine()}</p>
        <button class="ghost" data-action="renominate">다시 고르기</button>
      </div>`;
      return;
    }
    els.screen.innerHTML = `
      <header class="screen-head"><p class="eyebrow">${view.round}일차 낮</p><h1>마피아로 의심되는 친구는?</h1>
        <p class="prompt">한 명을 지목하세요. 많이 지목된 친구가 투표 후보가 돼요.</p>
        <p class="hint">누가 누구를 지목했는지는 나오지 않아요.</p></header>
      <div class="pick-grid">
        ${nominate.options.map((option) => `
          <button class="pick-card${option.name === nominate.pick ? " is-selected" : ""}" data-nominate="${escapeHTML(option.name)}" ${nominate.confirmed ? "disabled" : ""} aria-pressed="${option.name === nominate.pick}">
            ${avatar(option.icon)}<span>${escapeHTML(option.name)}</span>${roleTag(option)}
          </button>`).join("")}
      </div>
      <footer class="action-bar">
        <button class="primary wide" data-action="confirm-nominate" ${nominate.pick ? "" : "disabled"}>${nominate.pick ? `${escapeHTML(nominate.pick)} 지목하기` : "한 명을 골라 주세요"}</button>
      </footer>`;
  }

  function renderVote() {
    const vote = view.vote;
    if (voteBallot !== vote.id) { voteBallot = vote.id; voteChoice = ""; }
    const chosen = vote.pick || voteChoice;
    const card = (key, face, label, option) => `
          <button class="pick-card${key === chosen ? " is-selected" : ""}${key === vote.noKill ? " is-no-kill" : ""}" data-vote="${escapeHTML(key)}" ${vote.pick ? "disabled" : ""} aria-pressed="${key === chosen}">
            ${face}<span>${escapeHTML(label)}</span>${roleTag(option)}
          </button>`;
    if (vote.pick) {
      els.screen.innerHTML = `
      <div class="center-card">
        <p class="eyebrow">${view.round}일차 투표</p>
        <h1>투표 완료!</h1>
        <p>비밀 투표예요. ${waitLine()}</p>
      </div>`;
      return;
    }
    const castLabel = voteChoice === "" ? "한 명을 골라 주세요"
      : voteChoice === vote.noKill ? `‘${NO_KILL_LABEL}’에 투표하기` : `${escapeHTML(voteChoice)}에게 투표하기`;
    els.screen.innerHTML = `
      <header class="screen-head"><p class="eyebrow">${view.round}일차 투표</p><h1>마피아라고 생각하는 사람은?</h1>
        <p>비밀 투표예요. 한 번 내면 바꿀 수 없어요.</p>
        ${vote.seats > 1 ? `<p class="hint">스피드 모드: 표를 가장 많이 받은 ${vote.seats}명이 함께 탈락해요.</p>` : ""}</header>
      <div class="pick-grid">
        ${vote.candidates.map((candidate) => card(candidate.name, avatar(candidate.icon), candidate.name, candidate)).join("")}
        ${vote.noKill ? card(vote.noKill, '<i class="no-kill-mark" aria-hidden="true"></i>', NO_KILL_LABEL) : ""}
      </div>
      <footer class="action-bar">
        <button class="primary wide" data-action="cast-vote" ${voteChoice ? "" : "disabled"}>${castLabel}</button>
      </footer>`;
  }

  function renderBoard() {
    const message = view.message || "선생님이 다음 장면을 진행하고 있어요.";
    // Keep the button under the student's finger while they are reading the result.
    const text = els.screen.querySelector("#boardMessage");
    if (holding === "report" && (text || view.scene)) { if (text) text.textContent = message; return; }
    if (!view.declare) declareOpen = false;
    if (declareOpen) { renderDeclare(); return; }
    const declare = view.declare;
    const said = declare?.current && declare.options.find((option) => option.key === declare.current);
    const claims = (view.claims || []).filter((entry) => !entry.dead);
    const ready = view.ready;
    els.screen.innerHTML = `
      <div class="center-card${view.scene ? " scene-card" : ""}">
        ${view.scene ? sceneHtml(view.scene) : `<div class="board-mark" aria-hidden="true"></div>
        <h1>칠판을 보세요</h1>
        <p id="boardMessage">${escapeHTML(message)}</p>`}
        ${ready ? `<button class="ghost ready-button" data-action="ready" ${ready.mine ? "disabled" : ""}>${ready.mine ? "토론을 마쳤어요" : "토론 그만하기"} (${ready.done} / ${ready.need}명)</button>` : ""}
        ${view.report ? `<button class="primary report-button" data-hold="report"><strong>${view.report.round}일차 밤 결과 확인</strong><small>누르고 있는 동안만 보여요</small></button>` : ""}
        ${declare ? `<button class="ghost declare-button" data-action="open-declare">${said ? `‘${escapeHTML(said.label)}’라고 밝혔어요 · 바꾸기` : "내 직업 밝히기"}</button>` : ""}
      </div>
      ${claims.length ? `<section class="claims" aria-label="친구들이 밝힌 직업"><h2>친구들이 밝힌 직업</h2><ul>
        ${claims.map((entry) => `<li>${avatar(entry.icon, "mini")}<b>${escapeHTML(entry.name)}</b>${roleTag(entry)}</li>`).join("")}
      </ul><p class="hint">‘확정’은 기자가 밝혀낸 진짜 직업이에요. 나머지는 스스로 한 말이라 거짓말일 수도 있어요.</p></section>` : ""}`;
  }

  // The scene everyone watches, when there is no board to watch it on.
  function sceneHtml(scene) {
    if (scene.news) {
      return `<p class="eyebrow">${scene.round}일차 신문</p>
        <div class="news"><img src="./assets/newspaper-template.webp" alt=""><img class="news-portrait" src="${escapeHTML(scene.news.portrait)}" alt=""><strong>${escapeHTML(scene.news.headline)}</strong></div>`;
    }
    const most = Math.max(1, ...(scene.tally || []).map((entry) => entry.count));
    return `<p class="eyebrow">${scene.round}일차 ${scene.phase === "day" ? "낮" : "밤"}</p>
      ${scene.art ? `<img class="scene-picture" src="${escapeHTML(scene.art)}" alt="">` : ""}
      <h1 class="scene-lines${scene.tone ? ` is-${scene.tone}` : ""}">${scene.lines.map((line) => `<span${line.tone ? ` class="is-${line.tone}"` : ""}>${escapeHTML(line.text)}</span>`).join(" ")}</h1>
      ${scene.tally ? `<ol class="tally">${scene.tally.map((entry) => `<li>${entry.icon ? avatar(entry.icon, "mini") : '<i class="mini no-kill-mark" aria-hidden="true"></i>'}<b>${escapeHTML(entry.name)}</b><i class="tally-bar"><i style="width:${Math.round((entry.count / most) * 100)}%"></i></i><span>${entry.count}표</span></li>`).join("")}</ol>` : ""}
      ${scene.caption ? `<p>${escapeHTML(scene.caption)}</p>` : ""}`;
  }

  // "나는 경찰이다": the choice shows on the board and on every tablet. It may be a lie.
  function renderDeclare() {
    const declare = view.declare;
    els.screen.innerHTML = `
      <header class="screen-head"><p class="eyebrow">${view.round}일차 낮</p><h1>내 직업 밝히기</h1>
        <p>고른 직업이 ${inGroup() ? "친구들 화면에" : "칠판과 친구들 태블릿에"} ‘나는 ○○!’로 보여요.</p>
        <p class="hint">진짜인지 거짓말인지는 아무도 몰라요. 기자가 밝혀낸 직업만 ‘확정’으로 나와요.</p></header>
      <div class="pick-grid">
        ${declare.options.map((option) => `
          <button class="pick-card${option.key === declare.current ? " is-selected" : ""}" data-declare="${escapeHTML(option.key)}" aria-pressed="${option.key === declare.current}">
            ${avatar(option.icon)}<span>나는 ${escapeHTML(option.label)}!</span>
          </button>`).join("")}
      </div>
      <footer class="action-bar">
        ${declare.current ? '<button class="ghost" data-declare="">밝힌 직업 지우기</button>' : ""}
        <button class="ghost" data-action="close-declare">닫기</button>
      </footer>`;
  }

  // 최후 변론: the candidates speak in turn. The speaker ends their turn here.
  function renderDefense() {
    const defense = view.defense;
    const list = `<ol class="defense-order">${defense.order.map((entry) => `
      <li class="is-${entry.status}">${avatar(entry.icon, "mini")}<b>${escapeHTML(entry.name)}</b>${roleTag(entry)}<span>${entry.status === "speaking" ? "발언 중" : entry.status === "done" ? "발언 끝" : "대기"}</span></li>`).join("")}</ol>`;
    const body = defense.body ? `<img class="defense-body" src="${escapeHTML(defense.body)}" alt="">` : "";
    els.screen.innerHTML = defense.mine ? `
      <header class="screen-head"><p class="eyebrow">최후 변론 ${defense.step} / ${defense.total}</p><h1>지금 내 차례예요</h1>
        <p>${inGroup() ? "" : "일어나서 "}친구들에게 내가 마피아가 아닌 이유를 말해 보세요.</p></header>
      ${body}${list}
      <footer class="action-bar"><button class="primary wide" data-action="defense-done">발언을 마쳤어요</button></footer>` : `
      <header class="screen-head"><p class="eyebrow">최후 변론 ${defense.step} / ${defense.total}</p><h1>${escapeHTML(defense.speaker)} 학생 차례</h1>
        <p>조용히 듣고, 누가 마피아인지 생각해 보세요.</p></header>
      ${body}${list}`;
  }

  function renderDead() {
    if (view.scene) {
      els.screen.innerHTML = `
      <div class="center-card scene-card">
        <p class="out-chip">${avatar(view.icon, "mini")}나는 탈락했어요 · 알게 된 것은 말하면 안 돼요</p>
        ${sceneHtml(view.scene)}
        ${view.progress ? `<p class="hint">친구들이 고르고 있어요. (${view.progress.done} / ${view.progress.total}명)</p>` : ""}
      </div>`;
      return;
    }
    els.screen.innerHTML = `
      <div class="center-card ghost-card">
        ${avatar(view.icon, "avatar large")}
        <h1>탈락했어요</h1>
        <p>끝날 때까지 조용히 지켜봐 주세요.<br>내 역할이나 알게 된 것은 말하면 안 돼요.</p>
      </div>`;
  }

  function renderEnd() {
    const end = view.end;
    els.screen.innerHTML = `
      <header class="screen-head end-head ${end.winner}">
        <p class="eyebrow">게임 종료</p>
        <h1>${end.winner === "mafia" ? "마피아 승리" : "시민 승리"}</h1>
        <p class="result ${end.won ? "won" : "lost"}">${end.solo ? (end.won ? "투표로 탈락하는 데 성공한 광대, 나도 승리!" : "투표로 탈락하지 못해 아쉽게 졌어요.") : end.won ? "우리 진영이 이겼어요!" : "아쉽게 졌어요."}</p>
      </header>
      <ul class="roster">
        ${end.roster.map((entry) => `<li class="${entry.dead ? "is-dead" : ""}${entry.team === "mafia" ? " is-mafia" : ""}">${avatar(entry.icon, "mini")}<b>${escapeHTML(entry.name)}</b><span>${escapeHTML(entry.label)}${entry.crown ? " · 승리" : ""}</span></li>`).join("")}
      </ul>
      ${isHost ? '<footer class="action-bar"><button class="primary wide" data-host="end">한 판 더 하기</button></footer>' : inGroup() ? '<p class="hint end-hint">방장이 ‘한 판 더 하기’를 누르면 다시 시작해요.</p>' : ""}`;
  }

  // What a role learned at night. Kept in the same dark, quiet card for every role.
  function noteText(note) {
    if (note.result === "blocked") return note.kind ? "방해를 받아 알아내지 못했어요." : "방해를 받아 조사하지 못했어요.";
    if (note.result === "none") return note.kind === "medium" ? "새로 탈락한 친구가 없어요." : note.kind ? "지켜볼 사람을 고르지 않았어요." : "조사할 사람을 고르지 않았어요.";
    if (note.kind === "spy") return `직업은 ${note.text}`;
    if (note.kind === "detective") return note.text ? `${note.text} 학생을 골랐어요` : "아무도 고르지 않았어요";
    return note.result === "O" ? "마피아예요" : "마피아가 아니에요";
  }

  function reportCard(report) {
    const body = report.people ? `<strong>탈락한 친구의 진짜 직업</strong><ul class="notes">${report.people.map((person) => `<li><b>${escapeHTML(person.name)}</b> → ${escapeHTML(person.text)}</li>`).join("")}</ul>`
      : report.target && report.kind ? `<strong>${escapeHTML(report.target)}</strong><p>${escapeHTML(noteText(report))}</p>`
      : report.target
      ? `<strong>${escapeHTML(report.target)}</strong><em class="report-mark ${report.result === "O" ? "mark-o" : "mark-x"}">${report.result}</em><p>${noteText(report)}</p>`
      : report.result
        ? `<strong>${report.kind ? "알아낸 것이 없어요" : "조사 결과가 없어요"}</strong><p>${noteText(report)}</p>`
        : `<strong>새로 알게 된 것이 없어요</strong><p>밤에 일어난 일은 ${inGroup() ? "화면" : "칠판"}에서 함께 확인해요.</p>`;
    return `<div class="info-card report-card"><span class="report-round">${report.round}일차 밤</span>${body}</div>`;
  }

  function renderInfoSheet() {
    const report = holding === "report" && view?.report;
    const open = report || (holding === "info" && view?.role);
    els.infoSheet.classList.toggle("is-hidden", !open);
    els.infoSheet.setAttribute("aria-hidden", String(!open));
    if (!open) { els.infoSheet.innerHTML = ""; return; }
    if (report) { els.infoSheet.innerHTML = reportCard(report); return; }
    // Newest first and above the role: the card cannot be scrolled while a finger holds the button.
    const notes = [...(view.notes || [])].reverse();
    const night = view.screen === "night" && view.night;
    const task = night ? `<div class="night-task"><span>오늘 밤 할 일</span><b>${escapeHTML(night.prompt)}</b>${night.matePicks ? "<small>동료가 고른 사람에는 이름표가 붙어요. 서로 다르면 가장 많이 고른 사람이, 같으면 무작위로 정해져요.</small>" : ""}</div>` : "";
    els.infoSheet.innerHTML = `
      <div class="info-card">
        ${task}
        ${notes.length ? `<ul class="notes">${notes.map((note) => `<li><span>${note.round}일차</span>${note.people ? note.people.map((person) => `<b>${escapeHTML(person.name)}</b> → ${escapeHTML(person.text)}`).join(", ") : note.kind && note.target ? `<b>${escapeHTML(note.target)}</b> → ${escapeHTML(noteText(note))}` : `${note.target
          ? `<b>${escapeHTML(note.target)}</b> → <em class="${note.result === "O" ? "mark-o" : "mark-x"}">${note.result}</em> `
          : ""}${noteText(note)}`}</li>`).join("")}</ul>` : ""}
        ${roleFront()}
      </div>`;
  }

  function setHolding(kind) {
    if (holding === kind) return;
    holding = kind;
    if (kind === "role") roleSeen = true;
    const card = els.screen.querySelector('[data-hold="role"]');
    card?.classList.toggle("is-open", kind === "role");
    // The button changes as soon as the card has been seen, even while the finger is still on it.
    if (view?.screen === "role" && !view.acked) {
      const ack = els.screen.querySelector('[data-action="ack"]');
      if (ack) {
        ack.disabled = !roleSeen;
        ack.textContent = roleSeen ? "역할을 확인했어요" : "먼저 카드를 눌러 역할을 확인하세요";
      }
    }
    renderInfoSheet();
  }

  // ---- 방장 (host of a room without a board) ----
  const discussChoices = [60, 90, 120, 180, 300, 420, 600];
  const minutes = (seconds) => seconds < 60 ? `${seconds}초` : seconds % 60 ? `${Math.floor(seconds / 60)}분 ${seconds % 60}초` : `${seconds / 60}분`;

  function startHost() {
    const frame = document.createElement("iframe");
    // `room` keeps the page's visitor counter out of it: this is the same visit.
    frame.src = `./index.html?engine=1&room=1${DEV_NAME ? `&dev=${DEV_NAME}` : ""}`;
    frame.className = "engine-frame";
    frame.title = "게임 진행";
    frame.tabIndex = -1;
    frame.setAttribute("aria-hidden", "true");
    document.body.append(frame);
    window.addEventListener("message", (event) => {
      if (event.origin !== window.location.origin || event.source !== frame.contentWindow || event.data?.type !== "mafia:engine") return;
      const before = engine;
      engine = event.data.report;
      if (hostClosing) return;
      if (engine.room && joined?.room !== engine.room) { enterRoom({ room: engine.room, key: engine.key }); return; }
      if (before?.session !== engine.session) hostOpen = false;
      const show = () => {
        if (view?.screen === "wait") renderHostRoom();
        renderHostSheet();
      };
      // A button under the finger is not drawn again until it is let go.
      if (pressing) heldMessages.push(show); else show();
    });
    startHost.frame = frame;
    frame.addEventListener("load", () => tellEngine("hello"));
  }

  function tellEngine(action, data = {}) {
    startHost.frame?.contentWindow?.postMessage({ type: "mafia:engine-command", action, data }, window.location.origin);
  }

  function hostSwitch(action, on, label) {
    return `<button class="host-switch" role="switch" aria-checked="${on}" data-host="${action}" data-enabled="${!on}"><span>${label}</span><b>${on ? "켬" : "끔"}</b></button>`;
  }

  // The host's waiting room: how to join, who is here, which roles, and the start button.
  function renderHostRoom() {
    if (!engine) { renderCenter("방을 만드는 중", "잠시만 기다려 주세요."); return; }
    const total = engine.students.length;
    const custom = engine.rolePlan === "custom";
    const roles = engine.roles.filter((role) => role.count > 0);
    const waiting = total < 4 ? `4명부터 시작할 수 있어요 (지금 ${total}명)` : engine.problem;
    const scroll = els.screen.querySelector(".host-room")?.scrollTop || 0;
    els.screen.innerHTML = `
      <div class="host-room">
        <section class="host-card host-join">
          <div class="host-qr">${engine.qr}</div>
          <div><p class="eyebrow">친구들에게 보여 주세요</p>
            <p class="host-code" aria-label="방 번호 ${escapeHTML(engine.room)}">${escapeHTML(engine.room)}</p>
            <p class="hint">QR을 찍거나 ${escapeHTML(engine.address)}에서 방 번호를 넣어요.</p></div>
        </section>
        <section class="host-card"><h2>들어온 친구 ${total}명</h2>
          <ul class="host-players">${engine.students.map((entry) => `<li class="${entry.online ? "" : "is-away"}">${avatar(entry.icon, "mini")}<b>${escapeHTML(entry.name)}</b>${entry.name === view?.name ? "<small>나 · 방장</small>" : `${entry.online ? "" : "<small>끊김</small>"}<button class="ghost small" data-host="kick" data-name="${escapeHTML(entry.name)}" aria-label="${escapeHTML(entry.name)} 내보내기">✕</button>`}</li>`).join("")}</ul>
        </section>
        <section class="host-card"><h2>직업</h2>
          <div class="host-seg" role="radiogroup" aria-label="직업 정하기">
            <button role="radio" aria-checked="${!custom}" data-host="role-plan" data-mode="auto">인원에 맞게 자동</button>
            <button role="radio" aria-checked="${custom}" data-host="role-plan" data-mode="custom">직접 정하기</button></div>
          ${custom ? `<ul class="host-roles">${engine.roles.filter((role) => role.key !== "citizen").map((role) => `
            <li class="${role.count ? "" : "is-off"}">${avatar(role.icon, "mini")}<div><b>${escapeHTML(role.label)}</b><small>${escapeHTML(role.description)}</small></div>
              <button class="ghost small" data-host="role-count" data-role="${role.key}" data-count="${role.count - 1}" ${role.count ? "" : "disabled"} aria-label="${escapeHTML(role.label)} 줄이기">−</button><span>${role.count}</span>
              <button class="ghost small" data-host="role-count" data-role="${role.key}" data-count="${role.count + 1}" aria-label="${escapeHTML(role.label)} 늘리기">+</button></li>`).join("")}</ul>` : ""}
          <p class="host-mix">${total < 4 ? "4명이 모이면 직업이 정해져요." : roles.map((role) => `<span class="team-${role.team}">${escapeHTML(role.label)} ${role.count}</span>`).join("")}</p>
        </section>
        <section class="host-card"><h2>규칙</h2>
          <label class="host-row"><span>토론 시간</span><select data-host-timer="discuss">${discussChoices.map((seconds) => `<option value="${seconds}" ${engine.rules.discuss === seconds ? "selected" : ""}>${minutes(seconds)}</option>`).join("")}</select></label>
          <label class="host-row"><span>투표 후보 <small>3~4명 권장</small></span><select data-host-candidates>${[2, 3, 4, 5, 6].map((count) => `<option ${engine.rules.candidates === count ? "selected" : ""} value="${count}">${count}명</option>`).join("")}</select></label>
          ${hostSwitch("defense", engine.rules.defenseOn, "최후 변론")}
          ${hostSwitch("no-kill", engine.rules.noKillVote, `‘${NO_KILL_LABEL}’ 선택지`)}
        </section>
        <div class="host-more"><button class="ghost" data-action="unclaim">내 이름 바꾸기</button>
          <button class="ghost" data-host="close">방 닫기</button></div>
        <footer class="action-bar">
          <button class="primary wide" data-host="start" ${waiting ? "disabled" : ""}>${waiting ? escapeHTML(waiting) : `${total}명으로 게임 시작`}</button>
        </footer>
      </div>`;
    els.screen.querySelector(".host-room").scrollTop = scroll;
  }

  // During the game: pause, move on, let someone back in, or stop.
  function renderHostSheet() {
    const show = isHost && Boolean(engine?.session) && view?.screen !== "end";
    els.hostButton.classList.toggle("is-hidden", !show);
    if (!show) hostOpen = false;
    els.hostButton.textContent = engine?.paused ? "멈춤 · 방장 메뉴" : "방장 메뉴";
    els.hostSheet.classList.toggle("is-hidden", !hostOpen);
    if (!hostOpen) { els.hostSheet.innerHTML = ""; return; }
    const away = engine.students.filter((entry) => !entry.online && !entry.dead);
    els.hostSheet.innerHTML = `<div class="host-card">
        <h2>방장 메뉴 <small>방 번호 ${escapeHTML(engine.room)}</small></h2>
        <button class="${engine.paused ? "primary" : "ghost"} wide" data-host="pause">${engine.paused ? "다시 진행하기" : "잠시 멈추기"}</button>
        <button class="ghost wide" data-host="skip">기다리지 않고 다음으로</button>
        <p class="hint">이 화면을 끄면 모두의 게임이 멈춰요. 다시 켜면 이어집니다.</p>
        ${away.length ? `<h2>연결이 끊긴 친구</h2><ul class="host-players">${away.map((entry) => `<li>${avatar(entry.icon, "mini")}<b>${escapeHTML(entry.name)}</b><button class="ghost small" data-host="kick" data-name="${escapeHTML(entry.name)}">연결 끊기</button></li>`).join("")}</ul>
          <p class="hint">다른 기기로 들어오려면 ‘연결 끊기’를 누른 뒤 같은 이름으로 다시 들어오게 하세요. 그동안은 시간이 다 되면 저절로 넘어가요.</p>` : ""}
        <button class="ghost wide" data-host="end">게임 끝내기</button>
        <button class="primary wide" data-action="close-host">닫기</button>
      </div>`;
  }

  function hostAction(target) {
    const action = target.dataset.host;
    if (action === "end" && view?.screen !== "end" && !window.confirm("진행 중인 게임을 끝낼까요? 친구들은 방에 그대로 남아요.")) return;
    if (action === "skip" && !window.confirm("아직 고르지 않은 친구가 있어도 다음으로 넘어갈까요?")) return;
    if (action === "kick" && !window.confirm(`${target.dataset.name} 학생을 ${engine?.session ? "연결 끊기 할까요?" : "내보낼까요?"}`)) return;
    if (action === "close") {
      if (!window.confirm("방을 닫을까요? 들어온 친구들의 연결이 모두 끊겨요.")) return;
      hostClosing = true;
      tellEngine("close");
      setTimeout(() => { window.location.href = `./play.html${DEV_NAME ? `?dev=${DEV_NAME}` : ""}`; }, 400);
      return;
    }
    if (["end", "skip", "start"].includes(action) || (action === "pause" && engine?.paused)) hostOpen = false;
    tellEngine(action, { ...target.dataset });
    renderHostSheet();
  }

  function send(message) {
    connection?.send(message);
  }

  const placeOf = (shown) => [shown?.screen, shown?.round, shown?.vote?.id || ""].join(":");

  // A choice the board must not miss.
  function sendChoice(message) {
    unsent = { message, place: placeOf(view) };
    send(message);
  }

  // After a reconnect the board shows what it really has. If a choice was lost on the way, send it again.
  function recoverChoice() {
    if (!unsent) return;
    const { message, place } = unsent;
    const part = { pick: view.night, nominate: view.nominate, vote: view.vote }[message.t];
    const arrived = message.t === "ack" ? view.acked : part && part.pick === message.target && (message.t === "vote" || part.confirmed === message.confirm);
    if (placeOf(view) !== place || arrived || (message.t === "vote" && part.pick)) { unsent = null; return; }
    if (!rejoined) return;
    unsent = null;
    send(message);
    if (message.t === "ack") view.acked = true;
    else {
      part.pick = message.target;
      if (message.t !== "vote") part.confirmed = message.confirm;
    }
  }

  async function keepAwake() {
    if (wakeLock || !navigator.wakeLock || document.visibilityState !== "visible") return;
    try {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => { wakeLock = null; });
    } catch {}
  }

  document.addEventListener("click", (event) => {
    keepAwake();
    const target = event.target.closest("button");
    if (!target || target.disabled) return;
    if (target.dataset.host) { hostAction(target); return; }
    if (target.dataset.action === "open-host") { hostOpen = true; renderHostSheet(); return; }
    if (target.dataset.action === "close-host") { hostOpen = false; renderHostSheet(); return; }
    if (target.dataset.key) { pressKey(target.dataset.key); return; }
    if (target.dataset.gender) {
      typedGender = target.dataset.gender;
      saveSaved({ gender: typedGender });
      if (lobby?.mode === "type") renderTypeLobby(); else renderLobby();
      return;
    }
    if (target.dataset.claim) { pendingName = target.dataset.claim; renderLobby(); return; }
    if (target.dataset.pick && view?.night && !view.night.confirmed) {
      // A choice this role cannot make looks like any other card; tapping it only says so.
      if (view.night.options.find((option) => option.name === target.dataset.pick)?.off) {
        const hint = els.screen.querySelector(".screen-head .hint");
        if (hint) hint.textContent = "그 친구는 오늘 밤 고를 수 없어요. ‘내 정보 보기’를 누르고 있으면 할 일이 보여요.";
        return;
      }
      view.night.pick = target.dataset.pick;
      sendChoice({ t: "pick", target: view.night.pick, confirm: false });
      renderNight();
      return;
    }
    if (target.dataset.nominate && view?.nominate && !view.nominate.confirmed) {
      view.nominate.pick = target.dataset.nominate;
      sendChoice({ t: "nominate", target: view.nominate.pick, confirm: false });
      renderNominate();
      return;
    }
    if (target.dataset.vote && view?.vote && !view.vote.pick) { voteChoice = target.dataset.vote; renderVote(); return; }
    if (target.dataset.declare !== undefined && view?.declare) {
      send({ t: "declare", role: target.dataset.declare });
      view.declare.current = target.dataset.declare;
      declareOpen = false;
      renderBoard();
      return;
    }
    const action = target.dataset.action;
    if (action === "last-room") { const last = loadSaved().room; if (last) findRoom(last); return; }
    if (action === "leave") { leaveRoom(); return; }
    if (action === "cancel-claim") { pendingName = ""; renderLobby(); }
    if (action === "claim") {
      if (!lobby.session && !typedGender) return;
      send({ t: "claim", name: pendingName, gender: lobby.session ? undefined : typedGender });
      pendingName = "";
      renderLobby();
    }
    if (action === "unclaim") send({ t: "unclaim" });
    if (action === "ack") { sendChoice({ t: "ack" }); view.acked = true; renderRole(); }
    if (action === "confirm-pick" && view?.night?.pick) { sendChoice({ t: "pick", target: view.night.pick, confirm: true }); view.night.confirmed = true; renderNight(); }
    if (action === "repick" && view?.night) { sendChoice({ t: "pick", target: view.night.pick, confirm: false }); view.night.confirmed = false; renderNight(); }
    if (action === "confirm-nominate" && view?.nominate?.pick) { sendChoice({ t: "nominate", target: view.nominate.pick, confirm: true }); view.nominate.confirmed = true; renderNominate(); }
    if (action === "renominate" && view?.nominate) { sendChoice({ t: "nominate", target: view.nominate.pick, confirm: false }); view.nominate.confirmed = false; renderNominate(); }
    if (action === "open-declare" && view?.declare) { declareOpen = true; renderBoard(); return; }
    if (action === "close-declare") { declareOpen = false; renderBoard(); return; }
    if (action === "ready" && view?.ready && !view.ready.mine) {
      send({ t: "ready" });
      view.ready = { ...view.ready, mine: true, done: view.ready.done + 1 };
      renderBoard();
      return;
    }
    if (action === "defense-done" && view?.defense?.mine) {
      send({ t: "defenseDone" });
      view.defense.mine = false;
      renderDefense();
      return;
    }
    if (action === "cast-vote" && voteChoice && view?.vote) { sendChoice({ t: "vote", target: voteChoice }); view.vote.pick = voteChoice; renderVote(); }
  });

  // Peek-style reveals: the card is visible only while a finger (or key) stays on it.
  document.addEventListener("pointerdown", (event) => {
    const hold = event.target.closest("[data-hold]");
    if (hold) setHolding(hold.dataset.hold);
    else if (event.target.closest("#infoButton")) setHolding("info");
    else if (event.target.closest("button")) {
      pressing = true;
      clearTimeout(pressTimer);
      // In case the lift is never reported.
      pressTimer = setTimeout(releasePress, 3000);
    }
  });
  // The click comes just after the lift, so let it reach the old button first.
  function endPress() {
    if (!pressing) return;
    clearTimeout(pressTimer);
    pressTimer = setTimeout(releasePress, 60);
  }
  function releasePress() {
    pressing = false;
    clearTimeout(pressTimer);
    heldMessages.splice(0).forEach((receive) => receive());
  }
  ["pointerup", "pointercancel"].forEach((type) => document.addEventListener(type, () => { setHolding(""); endPress(); }));
  document.addEventListener("keydown", (event) => {
    if (event.repeat || ![" ", "Enter"].includes(event.key)) return;
    if (event.target.matches("[data-hold]")) { event.preventDefault(); setHolding(event.target.dataset.hold); }
    if (event.target === els.infoButton) { event.preventDefault(); setHolding("info"); }
  });
  document.addEventListener("keyup", () => setHolding(""));
  document.addEventListener("keydown", (event) => {
    if (joined || event.target.matches("input")) return;
    if (/^[0-9]$/.test(event.key)) pressKey(event.key);
    if (event.key === "Backspace") pressKey("back");
  });
  document.addEventListener("input", (event) => {
    if (event.target.id !== "nameInput") return;
    typedName = event.target.value;
    const submit = els.screen.querySelector('#nameForm [type="submit"]');
    if (submit) submit.disabled = !(typedName.trim() && typedGender) || joining;
  });
  document.addEventListener("change", (event) => {
    const kind = event.target.dataset?.hostTimer;
    if (kind) tellEngine("timer", { kind, seconds: event.target.value });
    if (event.target.matches?.("[data-host-candidates]")) tellEngine("candidates", { count: event.target.value });
  });
  document.addEventListener("submit", (event) => {
    if (event.target.id !== "nameForm") return;
    event.preventDefault();
    submitName();
  });
  window.addEventListener("blur", () => { setHolding(""); endPress(); });
  document.addEventListener("contextmenu", (event) => event.preventDefault());
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") keepAwake(); });

  function enterRoom(next) {
    connection?.close();
    joined = next;
    lobby = null;
    view = null;
    hostOnline = false;
    failures = 0;
    status = "connecting";
    joining = false;
    pendingName = "";
    unsent = null;
    rejoined = false;
    // Keep the room in the address, so a reload comes straight back here.
    history.replaceState(null, "", `${window.location.pathname}${window.location.search}#${next.room}.${next.key}`);
    // The device id is this tablet's seat: reconnecting with it gets the same name back.
    const saved = loadSaved();
    const peer = saved.room === next.room && /^[A-Za-z0-9_-]{24}$/.test(saved.peer || "") ? saved.peer : TabletNet.randomId();
    saveSaved({ room: next.room, peer });
    const current = TabletNet.createPlayer({
      origin: window.location.origin,
      room: next.room,
      key: next.key,
      peer,
      onStatus(nextStatus, attempts = 0) {
        if (connection !== current) return;
        status = nextStatus;
        failures = attempts;
        if (nextStatus === "online") { rejoined = true; send({ t: "hello" }); }
        // Before the first screen arrives, the middle card says what the connection is doing.
        if (!view && !lobby) render();
        else renderBanner();
      },
      onHost(online) {
        if (connection !== current) return;
        hostOnline = online;
        if (online) { rejoined = true; send({ t: "hello" }); }
        renderBanner();
      },
      onMessage: function receive(message) {
        if (connection !== current) return;
        if (pressing) { heldMessages.push(() => receive(message)); return; }
        if (message.t === "lobby") {
          if (lobby?.mode !== message.mode) joining = false;
          if (message.error) joining = false;
          lobby = message;
          view = null;
        } else if (message.t === "view") {
          lobby = null;
          joining = false;
          pendingName = "";
          if (message.screen !== "role") roleSeen = false;
          // The role card is shown only while a finger is held on it: have the picture ready first.
          if (message.role?.art && preloaded.src !== new URL(message.role.art, location.href).href) preloaded.src = message.role.art;
          view = message;
          const next = message.timer;
          if (!next) timer = null;
          else if (timer?.stamp !== next.stamp) timer = { ...next, deadline: Date.now() + next.ms };
          recoverChoice();
          rejoined = false;
        } else return;
        if (holding === "role" && view?.screen !== "role") holding = "";
        if (holding === "report" && !view?.report) holding = "";
        render();
      }
    });
    connection = current;
    render();
  }

  // Back to the room number. Before the game the seat is given up, so the board does not keep a ghost.
  function leaveRoom() {
    const closing = connection;
    if (!view?.session && (view || lobby)) send({ t: "unclaim" });
    connection = null;
    setTimeout(() => closing?.close(), 400);
    joined = null;
    lobby = null;
    view = null;
    timer = null;
    code = "";
    codeError = "";
    history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    render();
  }

  if (!/^https?:$/.test(window.location.protocol)) {
    renderCenter("주소가 올바르지 않아요", "선생님이 알려준 주소로 다시 들어와 주세요.");
    return;
  }
  if (!window.crypto?.subtle) {
    renderCenter("이 브라우저에서는 열 수 없어요", "https 주소로 접속하거나 Chrome, Safari, Edge 같은 최신 브라우저를 사용해 주세요.");
    return;
  }
  {
    const saved = loadSaved();
    typedName = typeof saved.name === "string" ? saved.name : "";
    typedGender = ["male", "female"].includes(saved.gender) ? saved.gender : "";
  }
  setInterval(renderTimer, 250);
  if (isHost) startHost();
  const fromLink = TabletNet.parseJoinHash(window.location.hash);
  // The host's room comes from the game in the hidden frame, which remembers it through a reload.
  if (fromLink && !isHost) enterRoom(fromLink);
  else render();
})();
