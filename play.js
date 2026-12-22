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
    timerChip: document.querySelector("#timerChip")
  };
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
    const show = Boolean(timer && joined && view?.session);
    els.timerChip.classList.toggle("is-hidden", !show);
    if (!show) return;
    const left = timer.paused ? timer.ms : timer.deadline - Date.now();
    els.timerChip.classList.toggle("is-ending", !timer.paused && left <= 10000);
    els.timerChip.innerHTML = `<span>${escapeHTML(timer.kind)}</span><b>${timer.paused ? "멈춤 " : ""}${clockText(left)}</b>`;
  }

  function loadSaved() {
    try { return JSON.parse(localStorage.getItem("mafiaTablet") || "{}") || {}; } catch { return {}; }
  }

  function saveSaved(patch) {
    try { localStorage.setItem("mafiaTablet", JSON.stringify({ ...loadSaved(), ...patch })); } catch {}
  }

  function renderBanner() {
    let text = "";
    // Stopped for good: the room is gone or full. Only a new room number helps.
    const ended = status === "closed" || status === "full";
    if (joined && status === "replaced") text = "다른 창에서 이 게임에 접속했어요. 이 창은 닫아 주세요.";
    else if (joined && status === "closed") text = "이 방은 닫혔어요. 칠판에 있는 방 번호를 다시 넣어 주세요.";
    else if (joined && status === "full") text = "방이 가득 찼어요. 선생님께 알려 주세요.";
    else if (joined && status === "busy") text = "지금은 서버에 연결할 수 없어요. 몇 분 뒤에 저절로 다시 연결해요.";
    else if (joined && status !== "online") text = failures >= 3 ? "연결이 안 돼요. 와이파이를 확인하거나 방 번호를 다시 넣어보세요." : "연결하는 중…";
    else if (joined && !hostOnline) text = "선생님 화면을 기다리는 중…";
    const offerLeave = joined && (ended || (failures >= 3 && status !== "online" && status !== "busy"));
    els.banner.innerHTML = text ? `<span>${escapeHTML(text)}</span>${offerLeave ? '<button class="ghost" data-action="leave">방 번호 다시 넣기</button>' : ""}` : "";
    els.banner.classList.toggle("is-hidden", !text);
  }

  // Room number and the way out, only while nothing in the game depends on this tablet yet.
  function renderTopBar() {
    const show = Boolean(joined) && (Boolean(lobby) || view?.screen === "wait" || !view);
    els.topBar.classList.toggle("is-hidden", !show);
    if (show) els.roomChip.textContent = `방 ${joined.room}`;
  }

  function render() {
    renderBanner();
    renderTopBar();
    renderTimer();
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
          <p>칠판에 보이는 다섯 자리 숫자예요.</p></header>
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
        : "그 번호의 방이 없어요. 칠판의 방 번호를 다시 확인해 주세요.";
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
        <p>선생님과 친구들이 알아볼 수 있게 써 주세요.</p></header>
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
    els.screen.innerHTML = `
      <div class="center-card">
        ${avatar(view.icon, "avatar large")}
        <h1>${escapeHTML(view.name)}</h1>
        <p>준비 완료! 선생님이 게임을 시작하면 역할 카드가 나와요.</p>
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
      <span class="team team-${role.team}">${role.team === "mafia" ? "마피아 진영" : "시민 진영"}</span>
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
          ? '<p class="done">확인 완료! 칠판을 보세요.</p>'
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
        <p>다른 친구들이 고를 때까지 기다려요. 밤이 끝나면 칠판을 보세요.</p>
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
          <button class="pick-card${option.name === night.pick ? " is-selected" : ""}" data-pick="${escapeHTML(option.name)}" ${night.confirmed ? "disabled" : ""} aria-pressed="${option.name === night.pick}">
            ${avatar(option.icon)}<span>${escapeHTML(option.name)}</span>${roleTag(option)}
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
        <p>칠판을 보세요.</p>
        <button class="ghost" data-action="renominate">다시 고르기</button>
      </div>`;
      return;
    }
    els.screen.innerHTML = `
      <header class="screen-head"><p class="eyebrow">${view.round}일차 낮</p><h1>마피아로 의심되는 친구는?</h1>
        <p class="prompt">한 명을 지목하세요. 많이 지목된 친구가 투표 후보가 돼요.</p>
        <p class="hint">칠판에는 지목된 수만 나오고, 누가 지목했는지는 나오지 않아요.</p></header>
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
        <p>비밀 투표예요. 칠판을 보세요.</p>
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
    if (holding === "report" && text) { text.textContent = message; return; }
    if (!view.declare) declareOpen = false;
    if (declareOpen) { renderDeclare(); return; }
    const declare = view.declare;
    const said = declare?.current && declare.options.find((option) => option.key === declare.current);
    const claims = (view.claims || []).filter((entry) => !entry.dead);
    els.screen.innerHTML = `
      <div class="center-card">
        <div class="board-mark" aria-hidden="true"></div>
        <h1>칠판을 보세요</h1>
        <p id="boardMessage">${escapeHTML(message)}</p>
        ${view.report ? `<button class="primary report-button" data-hold="report"><strong>${view.report.round}일차 밤 결과 확인</strong><small>누르고 있는 동안만 보여요</small></button>` : ""}
        ${declare ? `<button class="ghost declare-button" data-action="open-declare">${said ? `‘${escapeHTML(said.label)}’라고 밝혔어요 · 바꾸기` : "내 직업 밝히기"}</button>` : ""}
      </div>
      ${claims.length ? `<section class="claims" aria-label="친구들이 밝힌 직업"><h2>친구들이 밝힌 직업</h2><ul>
        ${claims.map((entry) => `<li>${avatar(entry.icon, "mini")}<b>${escapeHTML(entry.name)}</b>${roleTag(entry)}</li>`).join("")}
      </ul><p class="hint">‘확정’은 기자가 밝혀낸 진짜 직업이에요. 나머지는 스스로 한 말이라 거짓말일 수도 있어요.</p></section>` : ""}`;
  }

  // "나는 경찰이다": the choice shows on the board and on every tablet. It may be a lie.
  function renderDeclare() {
    const declare = view.declare;
    els.screen.innerHTML = `
      <header class="screen-head"><p class="eyebrow">${view.round}일차 낮</p><h1>내 직업 밝히기</h1>
        <p>고른 직업이 칠판과 친구들 태블릿에 ‘나는 ○○!’로 보여요.</p>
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
    els.screen.innerHTML = defense.mine ? `
      <header class="screen-head"><p class="eyebrow">최후 변론 ${defense.step} / ${defense.total}</p><h1>지금 내 차례예요</h1>
        <p>일어나서 친구들에게 내가 마피아가 아닌 이유를 말해 보세요.</p></header>
      ${list}
      <footer class="action-bar"><button class="primary wide" data-action="defense-done">발언을 마쳤어요</button></footer>` : `
      <header class="screen-head"><p class="eyebrow">최후 변론 ${defense.step} / ${defense.total}</p><h1>${escapeHTML(defense.speaker)} 학생 차례</h1>
        <p>조용히 듣고, 누가 마피아인지 생각해 보세요.</p></header>
      ${list}`;
  }

  function renderDead() {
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
        <p class="result ${end.won ? "won" : "lost"}">${end.won ? "우리 진영이 이겼어요!" : "아쉽게 졌어요."}</p>
      </header>
      <ul class="roster">
        ${end.roster.map((entry) => `<li class="${entry.dead ? "is-dead" : ""}${entry.team === "mafia" ? " is-mafia" : ""}">${avatar(entry.icon, "mini")}<b>${escapeHTML(entry.name)}</b><span>${escapeHTML(entry.label)}</span></li>`).join("")}
      </ul>`;
  }

  function noteText(note) {
    if (note.result === "blocked") return "방해를 받아 조사하지 못했어요.";
    if (note.result === "none") return "조사할 사람을 고르지 않았어요.";
    return note.result === "O" ? "마피아예요" : "마피아가 아니에요";
  }

  function reportCard(report) {
    const body = report.target
      ? `<strong>${escapeHTML(report.target)}</strong><em class="report-mark ${report.result === "O" ? "mark-o" : "mark-x"}">${report.result}</em><p>${noteText(report)}</p>`
      : report.result
        ? `<strong>조사 결과가 없어요</strong><p>${noteText(report)}</p>`
        : "<strong>새로 알게 된 것이 없어요</strong><p>밤에 일어난 일은 칠판에서 함께 확인해요.</p>";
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
        ${notes.length ? `<ul class="notes">${notes.map((note) => `<li><span>${note.round}일차</span>${note.target
          ? `<b>${escapeHTML(note.target)}</b> → <em class="${note.result === "O" ? "mark-o" : "mark-x"}">${note.result}</em> `
          : ""}${noteText(note)}</li>`).join("")}</ul>` : ""}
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
  const fromLink = TabletNet.parseJoinHash(window.location.hash);
  if (fromLink) enterRoom(fromLink);
  else render();
})();
