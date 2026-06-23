const ROLES = {
  citizen: { label: "시민", team: "citizen", male: "./assets/chibi/citizen-male-01.png", female: "./assets/chibi/citizen-female-01.png" },
  mafia: { label: "마피아", team: "mafia", male: "./assets/chibi/mafia-male.png", female: "./assets/chibi/mafia-female.png" },
  police: { label: "경찰", team: "citizen", male: "./assets/chibi/police-male.png", female: "./assets/chibi/police-female.png" },
  reporter: { label: "기자", team: "citizen", male: "./assets/chibi/reporter-male.png", female: "./assets/chibi/reporter-female.png" },
  doctor: { label: "의사", team: "citizen", male: "./assets/chibi/doctor-male.png", female: "./assets/chibi/doctor-female.png" }
};

const SAVE_VERSION = 2;

const AUDIO_ASSETS = {
  night: "./assets/audio/night-dark-ambient.mp3",
  day: "./assets/audio/day-birds-ambience.mp3",
  gunshot: "./assets/audio/rifle-gunshot.mp3",
  victory: "./assets/audio/victory-fanfare.mp3",
  evilLaugh: "./assets/audio/evil-laugh.mp3"
};

const ROLE_ART = {
  mafia: { male: "./assets/mafia-male-cutout.png", female: "./assets/mafia-female-cutout.png" },
  citizen: { male: "./assets/citizen-male-cutout.png", female: "./assets/citizen-female-cutout.png" },
  police: { male: "./assets/police-male-cutout.png", female: "./assets/police-female-cutout.png" },
  reporter: { male: "./assets/reporter-male-cutout.png", female: "./assets/reporter-female-cutout.png" },
  doctor: { male: "./assets/doctor-male-cutout.png", female: "./assets/doctor-female-cutout.png" }
};

const STEPS = [
  { phase: "night", message: "밤이 되었습니다." },
  { phase: "night", role: "mafia", message: "마피아는 고개를 들어주세요." },
  { phase: "night", mode: "mafiaTarget", message: "의논 후 누구를 쏠지 손가락으로 가리켜 주세요." },
  { phase: "night", message: "고개를 숙이세요." },
  { phase: "night", role: "police", message: "경찰은 고개를 들어주세요." },
  { phase: "night", mode: "policeCheck", message: "의논 후 누구의 정체를 조사할 지 손가락으로 가리켜주세요." },
  { phase: "night", message: "고개를 숙이세요." },
  { phase: "night", role: "reporter", message: "기자는 고개를 들어주세요." },
  { phase: "night", mode: "reporterReveal", message: "누구의 정체를 폭로할 지 손가락으로 지목해주세요." },
  { phase: "night", message: "고개를 숙이세요." },
  { phase: "night", role: "doctor", message: "의사는 고개를 들어주세요." },
  { phase: "night", mode: "doctorSave", message: "누구를 살릴 지 손가락으로 지목해주세요." },
  { phase: "night", mode: "mafiaAttack", message: "어둠 속에서 총성이 울립니다." },
  { phase: "day", mode: "nightResult", message: "밤 사이 일어난 일을 확인합니다." },
  { phase: "day", mode: "reporterNews", message: "기자의 폭로를 확인합니다." },
  { phase: "day", message: "낮이 되었습니다. 토론을 시작하세요." },
  { phase: "day", mode: "voteCandidate", message: "마피아 후보자로 의심되는 학생을 탭하세요." }
];

const state = {
  students: [],
  roles: {},
  genders: {},
  iconIndexes: {},
  dead: new Set(),
  revealed: new Set(),
  reporterTarget: "",
  reporterPublished: false,
  viewMode: "circle",
  selectedVoteCandidates: new Set(),
  votes: new Map(),
  voteResolved: false,
  voteOutcome: null,
  pendingVictory: "",
  stepIndex: 0,
  round: 1,
  pendingKill: "",
  protectedName: "",
  nightResolved: false,
  nightOutcome: null,
  nightAttackShownKey: "",
  nightRevealStep: 0,
  phase: "ready",
  sessionActive: false,
  teacherRole: "mafia",
  music: { night: "", day: "" },
  currentMusic: "",
  lastEffectKey: "",
  voteRevealStep: 0
};

const els = {
  setupScreen: document.querySelector("#setupScreen"),
  gameScreen: document.querySelector("#gameScreen"),
  teacherWindowScreen: document.querySelector("#teacherWindowScreen"),
  teacherWindowStatus: document.querySelector("#teacherWindowStatus"),
  teacherWindowSummary: document.querySelector("#teacherWindowSummary"),
  teacherWindowGrid: document.querySelector("#teacherWindowGrid"),
  stage: document.querySelector("#stage"),
  phaseLabel: document.querySelector("#phaseLabel"),
  victoryTitle: document.querySelector("#victoryTitle"),
  sceneMessage: document.querySelector("#sceneMessage"),
  roleShowcase: document.querySelector("#roleShowcase"),
  policeResult: document.querySelector("#policeResult"),
  newspaperReveal: document.querySelector("#newspaperReveal"),
  sceneArt: document.querySelector("#sceneArt"),
  circleBoard: document.querySelector("#circleBoard"),
  graveyard: document.querySelector("#graveyard"),
  stepCounter: document.querySelector("#stepCounter"),
  viewModeButton: document.querySelector("#viewModeButton"),
  setupStudentGrid: document.querySelector("#setupStudentGrid"),
  studentCount: document.querySelector("#studentCount"),
  studentInput: document.querySelector("#studentInput"),
  studentModal: document.querySelector("#studentModal"),
  teacherModal: document.querySelector("#teacherModal"),
  teacherControls: document.querySelector("#teacherControls"),
  teacherWindowControls: document.querySelector("#teacherWindowControls"),
  teacherSummary: document.querySelector("#teacherSummary"),
  teacherGrid: document.querySelector("#teacherGrid"),
  voteModal: document.querySelector("#voteModal"),
  voteModalTitle: document.querySelector("#voteModalTitle"),
  candidateGrid: document.querySelector("#candidateGrid"),
  voteTally: document.querySelector("#voteTally"),
  audioPlayer: document.querySelector("#audioPlayer"),
  nightMusic: document.querySelector("#nightMusic"),
  dayMusic: document.querySelector("#dayMusic")
};

const isTeacherWindow = new URLSearchParams(window.location.search).get("teacher") === "1";

function loadState() {
  const saved = JSON.parse(localStorage.getItem("mafiaGameState") || "{}");
  state.students = Array.isArray(saved.students) ? saved.students : [];
  state.roles = saved.roles || {};
  state.genders = saved.genders || {};
  state.iconIndexes = saved.iconIndexes || {};
  state.dead = new Set(Array.isArray(saved.dead) ? saved.dead : []);
  state.revealed = new Set(saved.version === SAVE_VERSION && Array.isArray(saved.revealed) ? saved.revealed : []);
  state.reporterTarget = saved.reporterTarget || "";
  state.reporterPublished = Boolean(saved.reporterPublished);
  state.viewMode = saved.viewMode === "grid" ? "grid" : "circle";
  state.round = Number.isFinite(saved.round) ? saved.round : Number(saved.round) || state.round;
  state.stepIndex = Number.isFinite(saved.stepIndex) ? saved.stepIndex : Number(saved.stepIndex) || state.stepIndex;
  state.phase = saved.phase || state.phase;
  state.sessionActive = Boolean(saved.sessionActive);
  els.studentInput.value = state.students.join("\n");
}

function saveState() {
  localStorage.setItem("mafiaGameState", JSON.stringify({
    version: SAVE_VERSION,
    students: state.students,
    roles: state.roles,
    genders: state.genders,
    iconIndexes: state.iconIndexes,
    dead: [...state.dead],
    revealed: [...state.revealed],
    reporterTarget: state.reporterTarget,
    reporterPublished: state.reporterPublished,
    viewMode: state.viewMode,
    round: state.round,
    stepIndex: state.stepIndex,
    phase: state.phase,
    sessionActive: state.sessionActive
  }));
}

function saveStudents() {
  const names = els.studentInput.value.split(/\n|,/).map((name) => name.trim()).filter(Boolean);
  state.students = [...new Set(names)];
  state.dead = new Set([...state.dead].filter((name) => state.students.includes(name)));
  state.revealed = new Set([...state.revealed].filter((name) => state.students.includes(name)));
  ensureStudentState();
  saveState();
  renderSetup();
  renderPlayers();
}

function ensureStudentState() {
  state.students.forEach((name) => {
    state.roles[name] ||= "citizen";
    state.genders[name] ||= Math.random() < 0.5 ? "male" : "female";
    state.iconIndexes[name] ||= randomIconIndex();
  });
  Object.keys(state.roles).forEach((name) => {
    if (!state.students.includes(name)) delete state.roles[name];
  });
  Object.keys(state.genders).forEach((name) => {
    if (!state.students.includes(name)) delete state.genders[name];
  });
  Object.keys(state.iconIndexes).forEach((name) => {
    if (!state.students.includes(name)) delete state.iconIndexes[name];
  });
}

function resetGameplayState() {
  state.dead.clear();
  state.revealed.clear();
  state.reporterTarget = "";
  state.reporterPublished = false;
  state.stepIndex = 0;
  state.round = 1;
  state.pendingKill = "";
  state.protectedName = "";
  state.nightResolved = false;
  state.nightOutcome = null;
  state.nightAttackShownKey = "";
  state.nightRevealStep = 0;
  state.voteResolved = false;
  state.voteOutcome = null;
  state.voteRevealStep = 0;
  state.pendingVictory = "";
  state.lastEffectKey = "";
  state.selectedVoteCandidates.clear();
  state.votes.clear();
}

function resetSession() {
  resetGameplayState();
  state.sessionActive = false;
  saveState();
  renderSetup();
  if (!isTeacherWindow) showScreen("setup");
  renderTeacherGuide();
}

function renderSetup() {
  ensureStudentState();
  if (els.studentCount) els.studentCount.textContent = `${state.students.length}명`;
  if (els.setupStudentGrid) {
    els.setupStudentGrid.innerHTML = "";
    if (!state.students.length) {
      const empty = document.createElement("div");
      empty.className = "setup-empty";
      empty.textContent = "교사용 가이드에서 명단을 등록하세요.";
      els.setupStudentGrid.append(empty);
    } else {
      state.students.forEach((name) => {
        const card = document.createElement("div");
        card.className = "setup-student-card";
        card.innerHTML = `<img src="${neutralIconFor(name)}" alt=""><strong>${name}</strong>`;
        els.setupStudentGrid.append(card);
      });
    }
  }
  renderTeacherGuide();
}

function neutralIconFor(name) {
  const gender = state.genders[name] || "male";
  if (!state.iconIndexes[name]) {
    state.iconIndexes[name] = randomIconIndex();
    saveState();
  }
  return `./assets/chibi/citizen-${gender}-${String(state.iconIndexes[name]).padStart(2, "0")}.png`;
}

function actualIconFor(name) {
  const roleKey = state.roles[name] || "citizen";
  if (roleKey === "citizen") return neutralIconFor(name);
  const gender = state.genders[name] || "male";
  return ROLES[roleKey][gender] || ROLES[roleKey].male;
}

function roleCountValue(role, root = document) {
  const input = root.querySelector(`[data-role-count="${role}"]`);
  return Math.max(0, Number.parseInt(input?.value || "0", 10) || 0);
}

function randomizeRoles(source = document) {
  saveStudents();
  const root = source.closest?.(".teacher-controls") || document;
  const counts = {
    mafia: roleCountValue("mafia", root),
    police: roleCountValue("police", root),
    reporter: roleCountValue("reporter", root),
    doctor: roleCountValue("doctor", root)
  };
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  if (total > state.students.length) {
    window.alert("직업 수가 학생 수보다 많습니다.");
    return;
  }
  const shuffled = [...state.students].sort(() => Math.random() - 0.5);
  state.students.forEach((name) => {
    state.roles[name] = "citizen";
    state.genders[name] ||= Math.random() < 0.5 ? "male" : "female";
    state.iconIndexes[name] ||= randomIconIndex();
  });
  let cursor = 0;
  Object.entries(counts).forEach(([role, count]) => {
    for (let i = 0; i < count; i += 1) {
      state.roles[shuffled[cursor]] = role;
      cursor += 1;
    }
  });
  resetGameplayState();
  saveState();
  renderSetup();
}

function startGameSession() {
  saveStudents();
  resetGameplayState();
  state.sessionActive = true;
  state.stepIndex = 0;
  state.round = 1;
  state.phase = "night";
  saveState();
  if (isTeacherWindow) {
    renderTeacherGuide();
    return;
  }
  closeTeacherGuide();
  showScreen("game");
  renderStep();
}

function renderTeacherControls(target) {
  if (!target) return;
  target.innerHTML = `
    <div class="teacher-action-row">
      <button data-action="open-student-modal">학생 명단 편집</button>
      <button data-action="new-session">새 기록 초기화</button>
      <button class="primary" data-action="start-game">세션 시작</button>
    </div>
    <div class="teacher-role-tabs">
      ${Object.entries(ROLES).map(([role, info]) => `
        <button class="${state.teacherRole === role ? "active" : ""}" data-action="set-teacher-role" data-role="${role}">
          ${info.label}
        </button>
      `).join("")}
    </div>
    <div class="teacher-random-row">
      <label><span>마피아</span><input data-role-count="mafia" type="number" min="0" max="20" value="${state.students.filter((name) => state.roles[name] === "mafia").length || 2}" /></label>
      <label><span>경찰</span><input data-role-count="police" type="number" min="0" max="20" value="${state.students.filter((name) => state.roles[name] === "police").length || 1}" /></label>
      <label><span>기자</span><input data-role-count="reporter" type="number" min="0" max="20" value="${state.students.filter((name) => state.roles[name] === "reporter").length || 1}" /></label>
      <label><span>의사</span><input data-role-count="doctor" type="number" min="0" max="20" value="${state.students.filter((name) => state.roles[name] === "doctor").length || 1}" /></label>
      <button data-action="random-roles">랜덤 배정</button>
    </div>
  `;
}

function setTeacherRole(role) {
  if (!ROLES[role]) return;
  state.teacherRole = role;
  renderTeacherGuide();
}

function assignRoleFromTeacher(name) {
  if (!state.students.includes(name) || !ROLES[state.teacherRole]) return;
  state.roles[name] = state.teacherRole;
  resetGameplayState();
  state.sessionActive = false;
  saveState();
  renderSetup();
}

function setStudentGender(name, gender) {
  if (!state.students.includes(name) || !["male", "female"].includes(gender)) return;
  state.genders[name] = gender;
  state.iconIndexes[name] = randomIconIndex();
  resetGameplayState();
  state.sessionActive = false;
  saveState();
  renderSetup();
}

function renderTeacherGuide() {
  if (!els.teacherSummary || !els.teacherGrid) return;
  renderTeacherControls(els.teacherControls);
  renderTeacherControls(els.teacherWindowControls);
  const alive = state.students.filter((name) => !state.dead.has(name));
  const aliveCount = (role) => alive.filter((name) => state.roles[name] === role).length;
  const summaryHtml = `
    <span>전체 ${state.students.length}명</span>
    <span>생존 ${alive.length}명</span>
    <span>마피아 ${aliveCount("mafia")}명</span>
    <span>경찰 ${aliveCount("police")}명</span>
    <span>기자 ${aliveCount("reporter")}명</span>
  `;
  els.teacherSummary.innerHTML = summaryHtml;
  if (els.teacherWindowSummary) els.teacherWindowSummary.innerHTML = summaryHtml;
  if (els.teacherWindowStatus) {
    const step = STEPS[state.stepIndex];
    const phaseLabel = state.phase === "night" ? "밤" : state.phase === "day" ? "낮" : state.phase === "mafia" ? "마피아 승리" : state.phase === "citizen" ? "시민 승리" : "대기";
    els.teacherWindowStatus.textContent = `${state.round}회차 · ${phaseLabel}${step ? ` · ${state.stepIndex + 1}/${STEPS.length}` : ""}`;
  }
  const cards = document.createDocumentFragment();
  state.students.forEach((name) => {
    const roleKey = state.roles[name] || "citizen";
    const gender = state.genders[name] || "male";
    const card = document.createElement("div");
    card.className = `teacher-card${state.dead.has(name) ? " is-dead" : ""}`;
    card.dataset.action = "assign-role";
    card.dataset.name = name;
    card.innerHTML = `
      <img src="${actualIconFor(name)}" alt="">
      <strong>${name}(${ROLES[roleKey].label})</strong>
      <div class="teacher-gender-row">
        <button class="${gender === "male" ? "active" : ""}" data-action="set-gender" data-name="${name}" data-gender="male">남</button>
        <button class="${gender === "female" ? "active" : ""}" data-action="set-gender" data-name="${name}" data-gender="female">여</button>
      </div>
      <em>${state.dead.has(name) ? "사망" : "생존"}</em>
    `;
    cards.append(card);
  });
  els.teacherGrid.replaceChildren(cards.cloneNode(true));
  if (els.teacherWindowGrid) els.teacherWindowGrid.replaceChildren(cards);
}

function openStudentModal() {
  els.studentInput.value = state.students.join("\n");
  els.studentModal.classList.remove("is-hidden");
  els.studentModal.setAttribute("aria-hidden", "false");
}

function closeStudentModal() {
  els.studentModal.classList.add("is-hidden");
  els.studentModal.setAttribute("aria-hidden", "true");
}

function openTeacherGuide() {
  renderTeacherGuide();
  els.teacherModal.classList.remove("is-hidden");
  els.teacherModal.setAttribute("aria-hidden", "false");
}

function closeTeacherGuide() {
  els.teacherModal.classList.add("is-hidden");
  els.teacherModal.setAttribute("aria-hidden", "true");
}

function openTeacherWindow() {
  const url = new URL(window.location.href);
  url.searchParams.set("teacher", "1");
  window.open(url.toString(), "mafiaTeacherGuide", "popup=yes,width=1280,height=800,left=80,top=80");
}

function showTeacherWindow() {
  document.body.classList.add("teacher-window-mode");
  els.setupScreen.classList.add("is-hidden");
  els.gameScreen.classList.add("is-hidden");
  els.teacherWindowScreen.classList.remove("is-hidden");
  document.title = "교사용 가이드 - 마피아 게임";
  renderTeacherGuide();
}

function showScreen(name) {
  els.setupScreen.classList.toggle("is-hidden", name !== "setup");
  els.gameScreen.classList.toggle("is-hidden", name !== "game");
  els.teacherWindowScreen.classList.add("is-hidden");
}

function backgroundFor(phase) {
  return {
    ready: "./assets/day-street.png",
    day: "./assets/day-street.png",
    night: "./assets/night-street.png",
    mafia: "./assets/mafia-victory.png",
    citizen: "./assets/citizen-victory.png"
  }[phase] || "./assets/day-street.png";
}

function setStage(phase, message) {
  state.phase = phase;
  clearSceneArt();
  els.stage.dataset.mode = "";
  els.stage.dataset.scene = "";
  els.stage.style.backgroundImage = `url("${backgroundFor(phase)}")`;
  els.phaseLabel.textContent = phase === "night" ? "밤" : phase === "day" ? "낮" : phase === "mafia" ? "마피아 승리" : phase === "citizen" ? "시민 승리" : "게임 준비";
  renderPlainMessage(message);
  saveState();
  const victoryTitle = phase === "mafia" ? "./assets/mafia-victory-title-cutout.png" : phase === "citizen" ? "./assets/citizen-victory-title-cutout.png" : "";
  els.victoryTitle.hidden = !victoryTitle;
  if (victoryTitle) els.victoryTitle.src = victoryTitle;
  els.sceneMessage.hidden = Boolean(victoryTitle);
  if (phase === "night" || phase === "day") playMusic(phase);
  if (phase === "citizen") playEffect(AUDIO_ASSETS.victory, `victory:${phase}:${state.round}`, 0.92);
  if (phase === "mafia") playEffect(AUDIO_ASSETS.evilLaugh, `victory:${phase}:${state.round}`, 0.95);
}

function clearSceneArt() {
  els.sceneArt.innerHTML = "";
  els.sceneArt.className = "scene-art is-hidden";
  els.stage.classList.remove("has-scene-art");
  els.stage.dataset.scene = "";
}

function renderStep() {
  const step = STEPS[state.stepIndex];
  if (step.mode === "nightResult") resolveNight();
  setStage(step.phase, step.message);
  els.stage.dataset.mode = step.mode || "";
  els.stepCounter.textContent = `${state.round}회차 · ${state.stepIndex + 1} / ${STEPS.length}`;
  renderRoleShowcase(step);
  renderPoliceResult();
  renderNewspaperReveal(step.mode);
  renderNightReveal(step.mode);
  renderSceneArt(step.mode);
  renderPlayers(step.mode);
  if (step.mode === "nightResult") {
    state.pendingVictory = getWinner();
    return;
  }
  checkVictory();
}

function resolveNight() {
  if (state.nightResolved) return "";
  state.nightResolved = true;
  state.nightOutcome = null;
  state.nightRevealStep = 0;
  if (!state.pendingKill) return "";
  state.nightOutcome = { attacked: state.pendingKill, died: "", saved: false };
  if (state.pendingKill === state.protectedName) {
    state.dead.delete(state.pendingKill);
    state.nightOutcome.saved = true;
    saveState();
    return `${state.pendingKill} 학생은 의사의 보호로 살아났습니다.`;
  }
  killPlayer(state.pendingKill, false);
  state.nightOutcome.died = state.pendingKill;
  return `${state.pendingKill} 학생이 밤 사이 사망했습니다.`;
}

function renderDramaticMessage(parts, tone = "") {
  els.sceneMessage.className = `message dramatic-message${tone ? ` ${tone}` : ""}`;
  els.sceneMessage.innerHTML = parts.map((part, index) => {
    const text = typeof part === "string" ? part : part.text;
    const className = typeof part === "string" ? "" : part.className || "";
    const delay = `${index * 0.36}s`;
    return `<span class="dramatic-part ${className}" style="--word-delay:${delay}">${text}</span>`;
  }).join("");
}

function renderPlainMessage(text) {
  els.sceneMessage.className = "message";
  els.sceneMessage.textContent = text;
}

function renderNightReveal(mode) {
  if (mode !== "nightResult") return;
  if (!state.nightOutcome) {
    const lines = state.nightRevealStep === 0
      ? ["아침이 되었습니다."]
      : ["밤 사이 아무 일도 일어나지 않았습니다."];
    renderDramaticMessage(lines, "morning");
    return;
  }
  const name = state.nightOutcome.attacked;
  if (state.nightRevealStep === 0) {
    renderDramaticMessage(["아침이 되었습니다."], "morning");
    return;
  }
  if (state.nightRevealStep === 1) {
    renderDramaticMessage(["마피아가 밤에 누군가를 습격했습니다!"], "danger-text");
    return;
  }
  if (state.nightRevealStep === 2) {
    renderDramaticMessage([
      "희생자는",
      "바로",
      `${name} 학생이었습니다.`
    ], "danger-text");
    playDramaticCue("shock", `night-victim:${state.round}:${name}`);
    return;
  }
  if (state.nightOutcome.saved) {
    renderDramaticMessage([
      "그러나",
      `의사가 ${name} 학생을`,
      "살리는데 성공했습니다!"
    ], "success-text");
    playDramaticCue("success", `night-saved:${state.round}:${name}`);
  }
}

function advanceNightReveal() {
  if (STEPS[state.stepIndex]?.mode !== "nightResult") return false;
  const maxStep = state.nightOutcome?.saved ? 3 : state.nightOutcome ? 2 : 1;
  if (state.nightRevealStep < maxStep) {
    state.nightRevealStep += 1;
    renderNightReveal("nightResult");
    showNightOutcomeArt();
    return true;
  }
  return false;
}

function renderRoleShowcase(step) {
  els.roleShowcase.innerHTML = "";
  els.roleShowcase.classList.toggle("is-hidden", !step.role);
  if (!step.role) return;
  const gender = Math.random() < 0.5 ? "male" : "female";
  const img = document.createElement("img");
  img.src = ROLE_ART[step.role][gender];
  img.alt = ROLES[step.role].label;
  els.roleShowcase.append(img);
}

function iconFor(name) {
  const roleKey = state.revealed.has(name) ? state.roles[name] || "citizen" : "citizen";
  const gender = state.genders[name] || "male";
  if (roleKey === "citizen") {
    if (!state.iconIndexes[name]) {
      state.iconIndexes[name] = randomIconIndex();
      saveState();
    }
    const index = state.iconIndexes[name];
    return `./assets/chibi/citizen-${gender}-${String(index).padStart(2, "0")}.png`;
  }
  return ROLES[roleKey][gender] || ROLES[roleKey].male;
}

function randomIconIndex() {
  return Math.floor(Math.random() * 10) + 1;
}

function renderPlayers(mode) {
  els.circleBoard.innerHTML = "";
  const isSelectionMode = mode === "mafiaTarget" || mode === "reporterReveal" || mode === "doctorSave" || mode === "policeCheck" || mode === "voteCandidate";
  els.circleBoard.classList.toggle("is-hidden", !isSelectionMode);
  els.stage.classList.toggle("is-selecting", isSelectionMode);
  els.circleBoard.classList.toggle("grid-view", state.viewMode === "grid");
  els.circleBoard.classList.toggle("circle-view", state.viewMode !== "grid");
  els.viewModeButton.textContent = state.viewMode === "grid" ? "원형" : "그리드";
  const alive = state.students.filter((name) => !state.dead.has(name));
  const gridRows = state.viewMode === "grid" ? Math.ceil(alive.length / 6) : 0;
  els.stage.dataset.playerCount = String(alive.length);
  els.stage.dataset.gridRows = String(gridRows);
  alive.forEach((name, index) => {
    const angle = (index / Math.max(alive.length, 1)) * Math.PI * 2 - Math.PI / 2;
    const radius = 38;
    const token = document.createElement("button");
    token.className = "player-token";
    if (mode === "mafiaTarget" && name === state.pendingKill) token.classList.add("targeted");
    if (mode === "doctorSave" && name === state.protectedName) token.classList.add("protected");
    if (mode === "voteCandidate" && state.selectedVoteCandidates.has(name)) token.classList.add("vote-selected");
    if (state.viewMode === "grid") {
      token.style.left = "";
      token.style.top = "";
    } else {
      token.style.left = `${50 + Math.cos(angle) * radius}%`;
      token.style.top = `${50 + Math.sin(angle) * radius}%`;
    }
    token.dataset.name = name;
    token.innerHTML = `<img src="${iconFor(name)}" alt=""><span>${name}</span>`;
    token.addEventListener("click", () => handlePlayerPick(name, mode));
    els.circleBoard.append(token);
  });
  renderGraveyard();
}

function renderGraveyard() {
  els.graveyard.innerHTML = "";
  [...state.dead].forEach((name) => {
    const grave = document.createElement("div");
    grave.className = "grave";
    grave.innerHTML = `<img src="${iconFor(name)}" alt=""><span>${name}</span>`;
    els.graveyard.append(grave);
  });
}

function handlePlayerPick(name, mode) {
  if (mode === "mafiaTarget") {
    state.pendingKill = name;
    state.nightResolved = false;
    renderPlayers(mode);
    setStage("night", `${name} 학생이 마피아에게 지목되었습니다.`);
  }
  if (mode === "policeCheck") {
    renderPoliceResult(name);
    renderPlayers(mode);
    setStage("night", `${name} 학생의 마피아 여부를 확인했습니다.`);
  }
  if (mode === "reporterReveal") {
    state.reporterTarget = name;
    state.reporterPublished = false;
    saveState();
    renderPlayers(mode);
    setStage("night", `${name} 학생에 대한 취재가 예약되었습니다.`);
  }
  if (mode === "doctorSave") {
    state.protectedName = name;
    state.nightResolved = false;
    renderPlayers(mode);
    setStage("night", `${name} 학생을 보호했습니다.`);
  }
  if (mode === "voteCandidate") {
    if (state.selectedVoteCandidates.has(name)) state.selectedVoteCandidates.delete(name);
    else state.selectedVoteCandidates.add(name);
    renderPlayers(mode);
    setStage("day", `${state.selectedVoteCandidates.size}명의 후보자가 선택되었습니다.`);
  }
  checkVictory();
}

function killPlayer(name, reveal = false) {
  state.dead.add(name);
  if (reveal) state.revealed.add(name);
  saveState();
  renderPlayers(STEPS[state.stepIndex]?.mode);
}

function openVote() {
  state.votes.clear();
  els.voteModal.classList.remove("is-hidden");
  els.voteModal.setAttribute("aria-hidden", "false");
  if (STEPS[state.stepIndex]?.mode === "voteCandidate" && state.selectedVoteCandidates.size) {
    startVote();
    return;
  }
  if (STEPS[state.stepIndex]?.phase === "day") {
    state.selectedVoteCandidates.clear();
    state.stepIndex = STEPS.findIndex((step) => step.mode === "voteCandidate");
    renderStep();
    closeVote();
    return;
  }
  state.selectedVoteCandidates.clear();
  showCandidateModal();
}

function closeVote() {
  els.voteModal.classList.add("is-hidden");
  els.voteModal.setAttribute("aria-hidden", "true");
}

function renderCandidateGrid() {
  els.candidateGrid.innerHTML = "";
  state.students.filter((name) => !state.dead.has(name)).forEach((name) => {
    const button = document.createElement("button");
    button.className = `candidate${state.selectedVoteCandidates.has(name) ? " selected" : ""}`;
    button.textContent = name;
    button.addEventListener("click", () => {
      if (state.selectedVoteCandidates.has(name)) state.selectedVoteCandidates.delete(name);
      else state.selectedVoteCandidates.add(name);
      renderCandidateGrid();
    });
    els.candidateGrid.append(button);
  });
}

function showCandidateModal() {
  els.voteModalTitle.textContent = "후보자 선정";
  els.candidateGrid.classList.remove("is-hidden");
  els.voteTally.classList.add("is-hidden");
  document.querySelector('[data-action="start-vote"]').classList.remove("is-hidden");
  document.querySelector('[data-action="execute-vote"]').classList.add("is-hidden");
  renderCandidateGrid();
}

function startVote() {
  const candidates = [...state.selectedVoteCandidates];
  if (!candidates.length) return;
  state.votes = new Map(candidates.map((name) => [name, 0]));
  els.voteModalTitle.textContent = "투표 진행";
  els.candidateGrid.classList.add("is-hidden");
  els.voteTally.classList.remove("is-hidden");
  document.querySelector('[data-action="start-vote"]').classList.add("is-hidden");
  document.querySelector('[data-action="execute-vote"]').classList.remove("is-hidden");
  renderVoteTally();
}

function renderVoteTally() {
  els.voteTally.innerHTML = "";
  state.votes.forEach((count, name) => {
    const row = document.createElement("div");
    row.className = "vote-row";
    row.innerHTML = `<strong>${name}</strong><button data-delta="-1">-</button><span>${count}</span><button data-delta="1">+</button>`;
    row.querySelectorAll("button").forEach((button) => {
      button.addEventListener("click", () => {
        const next = Math.max(0, (state.votes.get(name) || 0) + Number(button.dataset.delta));
        state.votes.set(name, next);
        renderVoteTally();
      });
    });
    els.voteTally.append(row);
  });
}

function executeVote() {
  const sorted = [...state.votes.entries()].sort((a, b) => b[1] - a[1]);
  if (!sorted.length) return;
  const [name, count] = sorted[0];
  const isMafia = state.roles[name] === "mafia";
  killPlayer(name, isMafia);
  closeVote();
  state.voteOutcome = { name, count, isMafia };
  state.voteResolved = true;
  state.voteRevealStep = 0;
  state.pendingVictory = getWinner();
  state.selectedVoteCandidates.clear();
  state.votes.clear();
  setStage("day", "");
  renderVoteReveal();
  els.circleBoard.classList.add("is-hidden");
  els.stage.classList.remove("is-selecting");
}

function renderVoteReveal() {
  if (!state.voteOutcome) return;
  const { name, count, isMafia } = state.voteOutcome;
  if (state.voteRevealStep < 3) clearSceneArt();
  if (state.voteRevealStep === 0) {
    renderDramaticMessage([`${name} 학생이 ${count}표로 사망했습니다.`], "danger-text");
    return;
  }
  const parts = [`${name} 학생은`];
  if (state.voteRevealStep >= 2) parts.push("마피아가");
  if (state.voteRevealStep >= 3) {
    parts.push({ text: isMafia ? "맞았습니다!" : "아니었습니다!", className: isMafia ? "result-correct" : "result-wrong" });
  }
  renderDramaticMessage([
    ...parts
  ], isMafia ? "success-text" : "danger-text");
  if (state.voteRevealStep >= 3) {
    playDramaticCue(isMafia ? "success" : "shock", `vote-result:${state.round}:${name}:${isMafia}`);
    showVoteOutcomeArt();
  }
}

function advanceVoteReveal() {
  if (STEPS[state.stepIndex]?.mode !== "voteCandidate" || !state.voteResolved) return false;
  if (state.voteRevealStep < 3) {
    state.voteRevealStep += 1;
    renderVoteReveal();
    return true;
  }
  return false;
}

function renderSceneArt(mode) {
  clearSceneArt();
  if (mode === "mafiaAttack") {
    if (!state.pendingKill) return;
    const key = `${state.round}:${state.pendingKill}`;
    els.stage.classList.add("has-scene-art");
    els.stage.dataset.scene = "mafiaAttack";
    els.sceneArt.className = "scene-art scene-art-shooter";
    els.sceneArt.innerHTML = `<img src="./assets/mafia-shooting-cutout.png" alt="">`;
    if (state.nightAttackShownKey !== key) {
      state.nightAttackShownKey = key;
      playGunshot();
    }
    return;
  }
  if (mode === "nightResult") showNightOutcomeArt();
}

function showNightOutcomeArt() {
  if (state.nightOutcome?.saved) {
    if (state.nightRevealStep < 3) {
      if (state.nightRevealStep === 2) {
        els.stage.classList.add("has-scene-art");
        els.stage.dataset.scene = "victim";
        els.sceneArt.className = "scene-art scene-art-victim";
        els.sceneArt.innerHTML = `<img src="./assets/fallen-victim-cutout.png" alt="">`;
      }
      return;
    }
    els.stage.classList.add("has-scene-art");
    els.stage.dataset.scene = "doctorSave";
    els.sceneArt.className = "scene-art scene-art-doctor-save";
    els.sceneArt.innerHTML = `<img src="./assets/doctor-save-scene.png" alt="">`;
    return;
  }
  if (!state.nightOutcome?.died) {
    els.sceneArt.innerHTML = "";
    els.sceneArt.classList.toggle("is-hidden", true);
    return;
  }
  if (state.nightRevealStep < 2) return;
  els.stage.classList.add("has-scene-art");
  els.stage.dataset.scene = "victim";
  els.sceneArt.className = "scene-art scene-art-victim";
  els.sceneArt.innerHTML = `<img src="./assets/fallen-victim-cutout.png" alt="">`;
}

function showVoteOutcomeArt() {
  if (!state.voteOutcome) return;
  els.stage.classList.add("has-scene-art");
  els.stage.dataset.scene = state.voteOutcome.isMafia ? "mafiaCaught" : "innocentVote";
  els.sceneArt.className = state.voteOutcome.isMafia ? "scene-art scene-art-mafia-caught" : "scene-art scene-art-innocent-vote";
  const src = state.voteOutcome.isMafia ? "./assets/mafia-caught-scene.png" : "./assets/innocent-citizen-vote-cutout.png";
  els.sceneArt.innerHTML = `<img src="${src}" alt="">`;
}

function renderPoliceResult(name = "") {
  els.policeResult.classList.toggle("is-hidden", !name);
  if (!name) {
    els.policeResult.innerHTML = "";
    return;
  }
  const isMafia = state.roles[name] === "mafia";
  els.policeResult.innerHTML = `
    <div class="police-card">
      <img src="${iconFor(name)}" alt="">
      <strong>${name}</strong>
      <span class="${isMafia ? "mark-o" : "mark-x"}">${isMafia ? "O" : "X"}</span>
      <p>${isMafia ? "마피아입니다." : "마피아가 아닙니다."}</p>
    </div>
  `;
}

function renderNewspaperReveal(mode) {
  const shouldPublish = mode === "reporterNews" && state.reporterTarget && !state.reporterPublished;
  els.newspaperReveal.classList.toggle("is-hidden", !shouldPublish);
  if (!shouldPublish) {
    els.newspaperReveal.innerHTML = "";
    if (state.phase !== "mafia" && state.phase !== "citizen") els.sceneMessage.hidden = false;
    return;
  }
  const name = state.reporterTarget;
  const roleKey = state.roles[name] || "citizen";
  state.revealed.add(name);
  state.reporterPublished = true;
  saveState();
  const headline = reporterHeadline(name, roleKey);
  els.sceneMessage.hidden = true;
  els.newspaperReveal.innerHTML = `
    <div class="newspaper-card">
      <img class="newspaper-frame" src="./assets/newspaper-template.png" alt="">
      <img class="newspaper-portrait" src="${iconFor(name)}" alt="">
      <strong>${headline}</strong>
    </div>
  `;
}

function reporterHeadline(name, roleKey) {
  return {
    mafia: `${name}, 마피아로 밝혀져 충격!`,
    police: `${name}, 정의로운 경찰로 밝혀져!`,
    doctor: `${name}, 생명을 살리는 의사로 밝혀져!`,
    reporter: `${name}, 특종을 쫓는 기자로 밝혀져!`,
    citizen: `${name}, 무고한 시민으로 밝혀져!`
  }[roleKey] || `${name}, 무고한 시민으로 밝혀져!`;
}

function checkVictory() {
  const winner = getWinner();
  if (!winner) return;
  setStage(winner, winner === "citizen" ? "시민 승리" : "마피아 승리");
  stopMusic();
}

function getWinner() {
  const alive = state.students.filter((name) => !state.dead.has(name));
  const mafiaCount = alive.filter((name) => state.roles[name] === "mafia").length;
  const citizenCount = alive.length - mafiaCount;
  if (!alive.length) return "";
  if (mafiaCount === 0 && state.students.some((name) => state.roles[name] === "mafia")) {
    return "citizen";
  }
  if (mafiaCount > 0 && mafiaCount >= citizenCount) return "mafia";
  return "";
}

function nextStep() {
  if (state.phase === "mafia" || state.phase === "citizen") return;
  if (advanceNightReveal()) return;
  if (STEPS[state.stepIndex]?.mode === "voteCandidate") {
    if (state.voteResolved) {
      if (advanceVoteReveal()) return;
      if (state.pendingVictory) {
        const winner = state.pendingVictory;
        state.pendingVictory = "";
        setStage(winner, winner === "citizen" ? "시민 승리" : "마피아 승리");
        stopMusic();
        return;
      }
      startNextRound();
      return;
    }
    if (!state.selectedVoteCandidates.size) {
      setStage("day", "투표 후보자를 한 명 이상 선택해주세요.");
      renderPlayers("voteCandidate");
      return;
    }
    openVote();
    return;
  }
  if (state.pendingVictory) {
    const winner = state.pendingVictory;
    state.pendingVictory = "";
    setStage(winner, winner === "citizen" ? "시민 승리" : "마피아 승리");
    stopMusic();
    return;
  }
  if (state.stepIndex >= STEPS.length - 1) {
    startNextRound();
    return;
  } else {
    state.stepIndex += 1;
  }
  renderStep();
}

function startNextRound() {
  state.stepIndex = 0;
  state.round += 1;
  state.pendingKill = "";
  state.protectedName = "";
  state.nightResolved = false;
  state.nightOutcome = null;
  state.nightAttackShownKey = "";
  state.nightRevealStep = 0;
  state.reporterTarget = "";
  state.reporterPublished = false;
  state.selectedVoteCandidates.clear();
  state.votes.clear();
  state.voteResolved = false;
  state.voteOutcome = null;
  state.voteRevealStep = 0;
  state.pendingVictory = "";
  renderStep();
}

function toggleViewMode() {
  state.viewMode = state.viewMode === "grid" ? "circle" : "grid";
  saveState();
  renderPlayers(STEPS[state.stepIndex]?.mode);
}

function prevStep() {
  state.stepIndex = Math.max(0, state.stepIndex - 1);
  renderStep();
}

function setMusicFile(phase, file) {
  if (!file) return;
  if (state.music[phase]) URL.revokeObjectURL(state.music[phase]);
  state.music[phase] = URL.createObjectURL(file);
  if (state.phase === phase) playMusic(phase);
}

function playMusic(phase) {
  const src = state.music[phase] || AUDIO_ASSETS[phase];
  if (!src) return;
  if (state.currentMusic !== src) {
    els.audioPlayer.src = src;
    state.currentMusic = src;
  }
  els.audioPlayer.volume = 0.72;
  els.audioPlayer.play().catch(() => {});
}

function toggleMusic() {
  if (els.audioPlayer.paused) {
    if (state.phase === "night" || state.phase === "day") playMusic(state.phase);
  } else {
    els.audioPlayer.pause();
  }
}

function stopMusic() {
  els.audioPlayer.pause();
  els.audioPlayer.currentTime = 0;
}

function playEffect(src, key, volume = 1) {
  if (!src || state.lastEffectKey === key) return;
  state.lastEffectKey = key;
  const effect = new Audio(src);
  effect.volume = volume;
  effect.play().catch(() => {});
}

function playDramaticCue(type, key) {
  if (state.lastEffectKey === key) return;
  state.lastEffectKey = key;
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;
  const context = new AudioContext();
  const now = context.currentTime;
  const gain = context.createGain();
  gain.connect(context.destination);
  if (type === "success") {
    [523.25, 659.25, 783.99].forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const noteGain = context.createGain();
      oscillator.type = "triangle";
      oscillator.frequency.setValueAtTime(frequency, now + index * 0.09);
      noteGain.gain.setValueAtTime(0.001, now + index * 0.09);
      noteGain.gain.exponentialRampToValueAtTime(0.18, now + index * 0.09 + 0.03);
      noteGain.gain.exponentialRampToValueAtTime(0.001, now + index * 0.09 + 0.34);
      oscillator.connect(noteGain).connect(gain);
      oscillator.start(now + index * 0.09);
      oscillator.stop(now + index * 0.09 + 0.36);
    });
    return;
  }
  const oscillator = context.createOscillator();
  const lowGain = context.createGain();
  oscillator.type = "sawtooth";
  oscillator.frequency.setValueAtTime(128, now);
  oscillator.frequency.exponentialRampToValueAtTime(34, now + 0.62);
  lowGain.gain.setValueAtTime(0.3, now);
  lowGain.gain.exponentialRampToValueAtTime(0.001, now + 0.68);
  oscillator.connect(lowGain).connect(gain);
  oscillator.start(now);
  oscillator.stop(now + 0.72);
}

function playGunshot() {
  playEffect(AUDIO_ASSETS.gunshot, `gunshot:${state.round}:${state.pendingKill}`, 0.95);
}

let gestureStart = null;

function isModalOpen() {
  return !els.voteModal.classList.contains("is-hidden")
    || !els.studentModal.classList.contains("is-hidden")
    || !els.teacherModal.classList.contains("is-hidden");
}

function shouldIgnoreStageGesture(target) {
  return Boolean(target.closest("button, input, select, textarea, label, .modal, .player-token, .police-card, .newspaper-reveal"));
}

function handleStagePointerDown(event) {
  if (isTeacherWindow || isModalOpen() || shouldIgnoreStageGesture(event.target)) return;
  gestureStart = { x: event.clientX, y: event.clientY, time: Date.now() };
}

function handleStagePointerUp(event) {
  if (!gestureStart || isTeacherWindow || isModalOpen() || shouldIgnoreStageGesture(event.target)) {
    gestureStart = null;
    return;
  }
  const deltaX = event.clientX - gestureStart.x;
  const deltaY = event.clientY - gestureStart.y;
  const elapsed = Date.now() - gestureStart.time;
  gestureStart = null;
  if (Math.abs(deltaY) > 120 || elapsed > 900) return;
  if (Math.abs(deltaX) > 70) {
    if (deltaX < 0) nextStep();
    else prevStep();
    return;
  }
  if (Math.abs(deltaX) < 18 && Math.abs(deltaY) < 18) nextStep();
}

document.addEventListener("click", (event) => {
  const actionTarget = event.target.closest("[data-action]");
  const action = actionTarget?.dataset.action;
  if (!action) return;
  if (action === "open-student-modal") openStudentModal();
  if (action === "close-student-modal") closeStudentModal();
  if (action === "save-students") {
    saveStudents();
    closeStudentModal();
  }
  if (action === "new-session") resetSession();
  if (action === "random-roles") randomizeRoles(actionTarget);
  if (action === "set-teacher-role") setTeacherRole(actionTarget.dataset.role);
  if (action === "set-gender") setStudentGender(actionTarget.dataset.name, actionTarget.dataset.gender);
  if (action === "assign-role") assignRoleFromTeacher(actionTarget.dataset.name);
  if (action === "open-teacher-window") openTeacherWindow();
  if (action === "open-teacher-guide") openTeacherGuide();
  if (action === "close-teacher-guide") closeTeacherGuide();
  if (action === "start-game") startGameSession();
  if (action === "open-setup") {
    showScreen("setup");
    renderSetup();
  }
  if (action === "next-step") nextStep();
  if (action === "prev-step") prevStep();
  if (action === "open-vote") openVote();
  if (action === "toggle-view") toggleViewMode();
  if (action === "close-vote") closeVote();
  if (action === "start-vote") startVote();
  if (action === "execute-vote") executeVote();
  if (action === "toggle-music") toggleMusic();
  if (action === "stop-music") stopMusic();
});

document.addEventListener("keydown", (event) => {
  if (isTeacherWindow) return;
  if (isModalOpen()) return;
  if (event.key === "ArrowRight" || event.key === "Tab") {
    event.preventDefault();
    nextStep();
  }
  if (event.key === "ArrowLeft") prevStep();
});

els.stage.addEventListener("pointerdown", handleStagePointerDown);
els.stage.addEventListener("pointerup", handleStagePointerUp);

els.nightMusic?.addEventListener("change", (event) => setMusicFile("night", event.target.files[0]));
els.dayMusic?.addEventListener("change", (event) => setMusicFile("day", event.target.files[0]));

window.addEventListener("storage", (event) => {
  if (event.key !== "mafiaGameState") return;
  loadState();
  renderTeacherGuide();
  if (isTeacherWindow) return;
  if (state.sessionActive) {
    showScreen("game");
    renderStep();
  } else {
    showScreen("setup");
    renderSetup();
  }
});

loadState();
if (isTeacherWindow) {
  showTeacherWindow();
} else {
  renderSetup();
  if (state.sessionActive) {
    showScreen("game");
    renderStep();
  }
}
