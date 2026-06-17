const ROLES = {
  citizen: { label: "시민", team: "citizen", male: "./assets/chibi/citizen-male-01.png", female: "./assets/chibi/citizen-female-01.png" },
  mafia: { label: "마피아", team: "mafia", male: "./assets/chibi/mafia-male.png", female: "./assets/chibi/mafia-female.png" },
  police: { label: "경찰", team: "citizen", male: "./assets/chibi/police-male.png", female: "./assets/chibi/police-female.png" },
  reporter: { label: "기자", team: "citizen", male: "./assets/chibi/reporter-male.png", female: "./assets/chibi/reporter-female.png" },
  doctor: { label: "의사", team: "citizen", male: "./assets/chibi/doctor-male.png", female: "./assets/chibi/doctor-female.png" }
};

const SAVE_VERSION = 2;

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
  phase: "ready",
  music: { night: "", day: "" },
  currentMusic: ""
};

const els = {
  setupScreen: document.querySelector("#setupScreen"),
  gameScreen: document.querySelector("#gameScreen"),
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
  studentInput: document.querySelector("#studentInput"),
  roleTable: document.querySelector("#roleTable"),
  voteModal: document.querySelector("#voteModal"),
  voteModalTitle: document.querySelector("#voteModalTitle"),
  candidateGrid: document.querySelector("#candidateGrid"),
  voteTally: document.querySelector("#voteTally"),
  audioPlayer: document.querySelector("#audioPlayer"),
  nightMusic: document.querySelector("#nightMusic"),
  dayMusic: document.querySelector("#dayMusic")
};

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
    viewMode: state.viewMode
  }));
}

function saveStudents() {
  const names = els.studentInput.value.split(/\n|,/).map((name) => name.trim()).filter(Boolean);
  state.students = [...new Set(names)];
  state.dead = new Set([...state.dead].filter((name) => state.students.includes(name)));
  state.revealed = new Set([...state.revealed].filter((name) => state.students.includes(name)));
  state.students.forEach((name, index) => {
    state.roles[name] ||= "citizen";
    state.genders[name] ||= index % 2 === 0 ? "male" : "female";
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
  saveState();
  renderSetup();
  renderPlayers();
}

function resetSession() {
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
  state.voteResolved = false;
  state.voteOutcome = null;
  state.pendingVictory = "";
  state.selectedVoteCandidates.clear();
  state.votes.clear();
  saveState();
  renderSetup();
  renderStep();
}

function renderSetup() {
  els.roleTable.innerHTML = "";
  state.students.forEach((name) => {
    const row = document.createElement("div");
    row.className = "role-row";
    const label = document.createElement("strong");
    label.textContent = name;
    const roleSelect = document.createElement("select");
    Object.entries(ROLES).forEach(([value, role]) => {
      roleSelect.append(new Option(role.label, value, value === state.roles[name], value === state.roles[name]));
    });
    roleSelect.addEventListener("change", () => {
      state.roles[name] = roleSelect.value;
      saveState();
      renderPlayers();
    });
    const genderSelect = document.createElement("select");
    genderSelect.append(new Option("남", "male", state.genders[name] === "male", state.genders[name] === "male"));
    genderSelect.append(new Option("여", "female", state.genders[name] === "female", state.genders[name] === "female"));
    genderSelect.addEventListener("change", () => {
      state.genders[name] = genderSelect.value;
      state.iconIndexes[name] = randomIconIndex();
      saveState();
      renderPlayers();
    });
    row.append(label, roleSelect, genderSelect);
    els.roleTable.append(row);
  });
}

function showScreen(name) {
  els.setupScreen.classList.toggle("is-hidden", name !== "setup");
  els.gameScreen.classList.toggle("is-hidden", name !== "game");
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
  els.stage.style.backgroundImage = `url("${backgroundFor(phase)}")`;
  els.phaseLabel.textContent = phase === "night" ? "밤" : phase === "day" ? "낮" : phase === "mafia" ? "마피아 승리" : phase === "citizen" ? "시민 승리" : "게임 준비";
  els.sceneMessage.textContent = message;
  const victoryTitle = phase === "mafia" ? "./assets/mafia-victory-title-cutout.png" : phase === "citizen" ? "./assets/citizen-victory-title-cutout.png" : "";
  els.victoryTitle.hidden = !victoryTitle;
  if (victoryTitle) els.victoryTitle.src = victoryTitle;
  els.sceneMessage.hidden = Boolean(victoryTitle);
  if (phase === "night" || phase === "day") playMusic(phase);
}

function clearSceneArt() {
  els.sceneArt.innerHTML = "";
  els.sceneArt.className = "scene-art is-hidden";
}

function renderStep() {
  const step = STEPS[state.stepIndex];
  const resolvedMessage = step.mode === "nightResult" ? resolveNight() : "";
  setStage(step.phase, resolvedMessage || step.message);
  els.stepCounter.textContent = `${state.round}회차 · ${state.stepIndex + 1} / ${STEPS.length}`;
  renderRoleShowcase(step);
  renderPoliceResult();
  renderNewspaperReveal(step.mode);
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
  setStage("day", isMafia
    ? `${name} 학생이 ${count}표로 사망했습니다. 정체는 마피아입니다.`
    : `${name} 학생이 ${count}표로 사망했습니다.`);
  state.voteOutcome = { name, count, isMafia };
  state.voteResolved = true;
  state.pendingVictory = getWinner();
  state.selectedVoteCandidates.clear();
  state.votes.clear();
  showVoteOutcomeArt();
  els.circleBoard.classList.add("is-hidden");
  els.stage.classList.remove("is-selecting");
}

function renderSceneArt(mode) {
  clearSceneArt();
  if (mode === "mafiaAttack") {
    if (!state.pendingKill) return;
    const key = `${state.round}:${state.pendingKill}`;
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
    els.sceneArt.className = "scene-art scene-art-doctor-save";
    els.sceneArt.innerHTML = `<img src="./assets/doctor-save-scene.png" alt="">`;
    return;
  }
  if (!state.nightOutcome?.died) {
    els.sceneArt.innerHTML = "";
    els.sceneArt.classList.toggle("is-hidden", true);
    return;
  }
  els.sceneArt.className = "scene-art scene-art-victim";
  els.sceneArt.innerHTML = `<img src="./assets/fallen-victim-cutout.png" alt="">`;
}

function showVoteOutcomeArt() {
  if (!state.voteOutcome) return;
  els.sceneArt.className = state.voteOutcome.isMafia ? "scene-art scene-art-mafia-caught" : "scene-art scene-art-victim";
  const src = state.voteOutcome.isMafia ? "./assets/mafia-caught-scene.png" : "./assets/fallen-victim-cutout.png";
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
  const isMafia = state.roles[name] === "mafia";
  state.revealed.add(name);
  state.reporterPublished = true;
  saveState();
  const paper = isMafia ? "./assets/newspaper-mafia.png" : "./assets/newspaper-citizen.png";
  const headline = isMafia ? `${name}, 마피아로 밝혀져 충격!` : `${name}, 명명백백한 시민으로 밝혀져!`;
  els.sceneMessage.hidden = true;
  els.newspaperReveal.innerHTML = `
    <div class="newspaper-card">
      <img class="newspaper-frame" src="${paper}" alt="">
      <img class="newspaper-portrait" src="${iconFor(name)}" alt="">
      <strong>${headline}</strong>
    </div>
  `;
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
  if (state.pendingVictory) {
    const winner = state.pendingVictory;
    state.pendingVictory = "";
    setStage(winner, winner === "citizen" ? "시민 승리" : "마피아 승리");
    stopMusic();
    return;
  }
  if (STEPS[state.stepIndex]?.mode === "voteCandidate") {
    if (state.voteResolved) {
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
  state.reporterTarget = "";
  state.reporterPublished = false;
  state.selectedVoteCandidates.clear();
  state.votes.clear();
  state.voteResolved = false;
  state.voteOutcome = null;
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
  const src = state.music[phase];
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

function playGunshot() {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  const context = new AudioContext();
  const duration = 0.34;
  const buffer = context.createBuffer(1, context.sampleRate * duration, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-(i / context.sampleRate) * 18);
  }
  const noise = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const gain = context.createGain();
  noise.buffer = buffer;
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(900, context.currentTime);
  filter.frequency.exponentialRampToValueAtTime(130, context.currentTime + duration);
  gain.gain.setValueAtTime(0.95, context.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + duration);
  noise.connect(filter).connect(gain).connect(context.destination);
  noise.start();
  noise.stop(context.currentTime + duration);
}

document.addEventListener("click", (event) => {
  const action = event.target.dataset.action;
  if (!action) return;
  if (action === "save-students") saveStudents();
  if (action === "new-session") resetSession();
  if (action === "start-game") {
    saveStudents();
    showScreen("game");
    renderStep();
  }
  if (action === "open-setup") showScreen("setup");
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
  if (!els.voteModal.classList.contains("is-hidden")) return;
  if (event.key === "ArrowRight" || event.key === "Tab") {
    event.preventDefault();
    nextStep();
  }
  if (event.key === "ArrowLeft") prevStep();
});

els.nightMusic.addEventListener("change", (event) => setMusicFile("night", event.target.files[0]));
els.dayMusic.addEventListener("change", (event) => setMusicFile("day", event.target.files[0]));

loadState();
renderSetup();
renderStep();
