const ROLES = {
  citizen: {
    label: "시민", team: "citizen", core: true, defaultCount: 0,
    description: "낮 토론과 투표로 마피아를 찾아냅니다.",
    male: "./assets/chibi/citizen-male-01.webp", female: "./assets/chibi/citizen-female-01.webp"
  },
  mafia: {
    label: "마피아", team: "mafia", core: true, defaultCount: 2,
    description: "매일 밤 시민 한 명을 습격합니다.",
    male: "./assets/chibi/mafia-male.webp", female: "./assets/chibi/mafia-female.webp"
  },
  godfather: {
    label: "대부", team: "mafia", defaultCount: 1,
    description: "마피아 진영이지만 경찰 조사에는 시민으로 보입니다.",
    male: "./assets/chibi/godfather-male.webp", female: "./assets/chibi/godfather-female.webp"
  },
  police: {
    label: "경찰", team: "citizen", defaultCount: 1,
    description: "매일 밤 한 명이 마피아 진영인지 조사합니다.",
    male: "./assets/chibi/police-male.webp", female: "./assets/chibi/police-female.webp"
  },
  reporter: {
    label: "기자", team: "citizen", defaultCount: 1,
    description: "한 명의 실제 직업을 다음 날 신문으로 공개합니다.",
    male: "./assets/chibi/reporter-male.webp", female: "./assets/chibi/reporter-female.webp"
  },
  doctor: {
    label: "의사", team: "citizen", defaultCount: 1,
    description: "매일 밤 한 명을 마피아의 습격에서 살립니다.",
    male: "./assets/chibi/doctor-male.webp", female: "./assets/chibi/doctor-female.webp"
  },
  bodyguard: {
    label: "경호원", team: "citizen", defaultCount: 1,
    description: "보호 대상이 습격당하면 그 사람 대신 희생합니다.",
    male: "./assets/chibi/bodyguard-male.webp", female: "./assets/chibi/bodyguard-female.webp"
  },
  roleblocker: {
    label: "방해꾼", team: "citizen", defaultCount: 1,
    description: "한 명의 야간 능력을 막습니다. 마지막 마피아도 막을 수 있습니다.",
    male: "./assets/chibi/roleblocker-male.webp", female: "./assets/chibi/roleblocker-female.webp"
  }
};

const ROLE_KEYS = Object.keys(ROLES);
const ASSIGNABLE_ROLES = ROLE_KEYS.filter((role) => role !== "citizen");
const OPTIONAL_ROLES = ASSIGNABLE_ROLES.filter((role) => !ROLES[role].core);
const DEFAULT_ENABLED_ROLES = {
  citizen: true,
  mafia: true,
  godfather: false,
  police: true,
  reporter: true,
  doctor: true,
  bodyguard: false,
  roleblocker: false
};

const SAVE_VERSION = 4;
// Parts of the game a timer can close. When time runs out the game moves on as if the teacher
// pressed 다음 (without the "아직 N명이…" questions). [key, label, tablets only]
const TIMER_KINDS = [
  ["discuss", "낮 토론", false],
  ["nominate", "후보 지목", true],
  ["defense", "최후 변론 (1명당)", false],
  ["vote", "투표", true],
  ["night", "밤 선택", true]
];
const TIMER_CHOICES = [0, 15, 30, 45, 60, 90, 120, 180, 300, 420, 600];
const DEFAULT_TIMERS = Object.fromEntries(TIMER_KINDS.map(([key]) => [key, 0]));
const TARGET_SELECTION_MODES = new Set([
  "roleblockTarget",
  "mafiaTarget",
  "policeCheck",
  "reporterReveal",
  "doctorSave",
  "bodyguardSave"
]);

const AUDIO_ASSETS = {
  night: "./assets/audio/night-dark-ambient.mp3",
  day: "./assets/audio/day-birds-ambience.mp3",
  gunshot: "./assets/audio/rifle-gunshot.mp3",
  victory: "./assets/audio/victory-fanfare.mp3",
  evilLaugh: "./assets/audio/evil-laugh.mp3"
};

const ROLE_ART = {
  mafia: { male: "./assets/mafia-male-cutout.webp", female: "./assets/mafia-female-cutout.webp" },
  godfather: { male: "./assets/godfather-male-cutout.webp", female: "./assets/godfather-female-cutout.webp" },
  citizen: { male: "./assets/citizen-male-cutout.webp", female: "./assets/citizen-female-cutout.webp" },
  police: { male: "./assets/police-male-cutout.webp", female: "./assets/police-female-cutout.webp" },
  reporter: { male: "./assets/reporter-male-cutout.webp", female: "./assets/reporter-female-cutout.webp" },
  doctor: { male: "./assets/doctor-male-cutout.webp", female: "./assets/doctor-female-cutout.webp" },
  bodyguard: { male: "./assets/bodyguard-male-cutout.webp", female: "./assets/bodyguard-female-cutout.webp" },
  roleblocker: { male: "./assets/roleblocker-male-cutout.webp", female: "./assets/roleblocker-female-cutout.webp" }
};

// Tablet nights run every team at once. `field` is where the team's agreed target lands,
// so the existing night resolution and morning reveal work unchanged.
const TABLET_ACTIONS = {
  roleblocker: { mode: "roleblockTarget", field: "blockedName", prompt: "오늘 밤 능력을 막을 사람을 고르세요." },
  mafiaTeam: { mode: "mafiaTarget", field: "pendingKill", prompt: "오늘 밤 습격할 사람을 고르세요." },
  police: { mode: "policeCheck", field: "policeTarget", prompt: "마피아인지 조사할 사람을 고르세요.", hint: "조사 결과는 밤이 끝나면 '밤 결과 확인'을 누르고 있으면 보여요." },
  reporter: { mode: "reporterReveal", field: "reporterTarget", prompt: "실제 직업을 신문에 폭로할 사람을 고르세요." },
  doctor: { mode: "doctorSave", field: "protectedName", prompt: "마피아의 습격에서 살릴 사람을 고르세요." },
  bodyguard: { mode: "bodyguardSave", field: "bodyguardTarget", prompt: "대신 지켜줄 사람을 고르세요." },
  citizen: { mode: "", field: "", prompt: "가장 의심되는 사람을 고르세요.", hint: "시민도 밤마다 한 명을 골라요. 누가 능력자인지 들키지 않게 하기 위해서예요." }
};

const TABLET_STATUS_LABELS = {
  off: "꺼짐",
  connecting: "연결 중",
  online: "연결됨",
  offline: "끊김 · 다시 연결 중",
  busy: "오늘 사용량 초과 · 몇 분 뒤 다시 연결",
  replaced: "다른 창에서 사용 중",
  unconfigured: "중계 서버 주소 필요"
};

// The board keeps its tablet room for a school day, so a closed or reloaded board gets the same number back.
const TABLET_ROOM_STORAGE = "mafiaTabletRoom";
const TABLET_ROOM_LIFETIME = 11 * 60 * 60 * 1000;
const TYPED_NAME_LIMIT = 12;

const ICONS = {
  board: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="3.5" width="20" height="13" rx="2"/><path d="M8 20.5h8M12 16.5v4"/></svg>',
  tablet: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4.5" y="2" width="15" height="20" rx="2.5"/><path d="M10.5 18h3"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>',
  users: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14.8c1.7.8 2.7 2.5 3 5.2"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor"/></svg>',
  soundOn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/></svg>',
  soundOff: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>',
  eye: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  eyeOff: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><path d="M4 4l16 16"/></svg>',
  moon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" fill="currentColor"/></svg>',
  sun: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="currentColor"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg>'
};

let STEPS = [];

const state = {
  // Who plays this game. In tablet mode with typed names this is the room's list; otherwise the roster.
  students: [],
  // The teacher's saved roster (명단 편집).
  roster: [],
  // Tablet joining: "type" (students type their own name) or "roster" (they pick from the roster).
  joinMode: "type",
  candidateMode: "students",
  // Adds "아무도 죽이지 말자" to every vote. Off by default: the classic game always eliminates someone.
  noKillVote: false,
  // Speed mode: how many students one vote eliminates (the most voted 1, 2 or 3).
  votesOut: 1,
  // Before the vote each candidate speaks in turn, shown full-body on the board.
  defenseOn: true,
  // Seconds per timed part (TIMER_KINDS); 0 is off.
  timers: { ...DEFAULT_TIMERS },
  // Roles students say they have ("나는 경찰이다"). Anyone may lie; only the reporter's article proves one.
  declared: Object.create(null),
  // 최후 변론 this round: who speaks in which order, and whose turn it is (order.length = finished).
  defense: { round: 0, order: [], index: 0 },
  // Speed-mode votes that tie: who is already out, and how many more the revote picks.
  voteLocked: [],
  voteSeats: 1,
  // Set during a tie revote: whether "아무도 죽이지 말자" was among the tied.
  voteRevote: null,
  roles: {},
  enabledRoles: { ...DEFAULT_ENABLED_ROLES },
  roleCounts: {},
  genders: {},
  iconIndexes: {},
  dead: new Set(),
  publicDead: new Set(),
  revealed: new Set(),
  reporterTarget: "",
  reporterPublished: false,
  viewMode: "grid",
  selectedVoteCandidates: new Set(),
  votes: new Map(),
  voteResolved: false,
  voteOutcome: null,
  pendingVictory: "",
  stepIndex: 0,
  round: 1,
  pendingKill: "",
  protectedName: "",
  bodyguardTarget: "",
  blockedName: "",
  nightResolved: false,
  nightOutcome: null,
  nightAttackShownKey: "",
  nightRevealStep: 0,
  phase: "ready",
  // Which end-of-game screen is up: the mafia team first, then the citizens' roles.
  endScreen: "team",
  sessionActive: false,
  teacherRole: "mafia",
  music: { night: "", day: "" },
  currentMusic: "",
  lastEffectKey: "",
  voteRevealStep: 0,
  focusedPlayerIndex: 0,
  focusedSelectionMode: "",
  policeTarget: "",
  reviewFloor: 0,
  muted: false,
  musicVolume: 0.45,
  effectsVolume: 0.7,
  musicNames: { day: "기본 새소리", night: "기본 밤 음악" },
  playMode: "board",
  // False until roles are dealt for the next game; starting then deals them at random.
  rolesDealt: false,
  tablet: newTabletState()
};

const els = {
  setupScreen: document.querySelector("#setupScreen"),
  prepRoom: document.querySelector("#prepRoom"),
  teacherTabletChip: document.querySelector("#teacherTabletChip"),
  gameScreen: document.querySelector("#gameScreen"),
  teacherWindowScreen: document.querySelector("#teacherWindowScreen"),
  teacherWindowStatus: document.querySelector("#teacherWindowStatus"),
  teacherWindowSummary: document.querySelector("#teacherWindowSummary"),
  teacherWindowGrid: document.querySelector("#teacherWindowGrid"),
  stage: document.querySelector("#stage"),
  phaseLabel: document.querySelector("#phaseLabel"),
  victoryTitle: document.querySelector("#victoryTitle"),
  roleReveal: document.querySelector("#roleReveal"),
  sceneMessage: document.querySelector("#sceneMessage"),
  roleShowcase: document.querySelector("#roleShowcase"),
  policeResult: document.querySelector("#policeResult"),
  newspaperReveal: document.querySelector("#newspaperReveal"),
  sceneArt: document.querySelector("#sceneArt"),
  circleBoard: document.querySelector("#circleBoard"),
  boardZone: document.querySelector("#boardZone"),
  playerPager: document.querySelector("#playerPager"),
  targetPreview: document.querySelector("#targetPreview"),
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
  defenseStage: document.querySelector("#defenseStage"),
  timerPill: document.querySelector("#timerPill"),
  timerExtend: document.querySelector("#timerExtend"),
  candidateGrid: document.querySelector("#candidateGrid"),
  voteTally: document.querySelector("#voteTally"),
  tabletLobby: document.querySelector("#tabletLobby"),
  tabletProgress: document.querySelector("#tabletProgress"),
  tabletQrButton: document.querySelector("#tabletQrButton"),
  audioPlayer: document.querySelector("#audioPlayer"),
  nightMusic: document.querySelector("#nightMusic"),
  dayMusic: document.querySelector("#dayMusic")
};

const isTeacherWindow = new URLSearchParams(window.location.search).get("teacher") === "1";
let teacherWindow = null;
let teacherTab = "students";
let teacherPage = 0;
let playerPage = 0;
// A tied vote waiting for the teacher's "동점 후보 재투표": { out, seats, tied }.
let pendingRevote = null;
let toastTimer;
let syncQueued = false;
let lastSnapshot = "";
let lastTeacherContact = 0;
let activeEffects = new Set();
let cueContext;
let tabletHost = null;
let tabletRoom = null;
let tabletQrOpen = false;
let tabletQr = { url: "", svg: "" };
let tabletRoomTries = 0;
let prepHtml = "";
const tabletPeersOnline = new Set();
const tabletViewCache = new Map();
const tabletLobbyErrors = new Map();
const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
// Name-keyed tablet records arrive in the teacher window as plain objects, so reads stay own-only.
const own = (object, key) => (object && hasOwn(object, key) ? object[key] : undefined);
const escapeHTML = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
// The "nobody dies today" choice on a ballot, counted like a candidate.
// Student names are always trimmed, so no name can start with a space and clash with it.
const NO_KILL = " no-kill";
const NO_KILL_LABEL = "아무도 죽이지 말자";
const voteLabel = (key) => (key === NO_KILL ? NO_KILL_LABEL : key);

function notify(message) {
  if (!isTeacherWindow && teacherWindow && !teacherWindow.closed) teacherWindow.postMessage({ type: "mafia:notice", message }, "*");
  const toast = document.querySelector("#toast");
  toast.textContent = message;
  toast.classList.remove("is-hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add("is-hidden"), 4200);
}

function cleanNames(list) {
  return [...new Set((Array.isArray(list) ? list : [])
    .filter((name) => typeof name === "string" && name.trim()).map((name) => name.trim().slice(0, 30)))].slice(0, 60);
}

function usesTypedNames() {
  return isTabletMode() && state.joinMode === "type";
}

// The list this game plays with. Typed names belong to the tablet room and go away with it.
function activeStudents() {
  if (!usesTypedNames()) return [...state.roster];
  const room = tabletRoom || (isTeacherWindow ? null : loadTabletRoom(relayOrigin()));
  return cleanNames(room?.students);
}

function setStudents(names) {
  state.students = [...names];
  if (!usesTypedNames()) {
    state.roster = [...names];
    return;
  }
  if (tabletRoom) {
    tabletRoom.students = [...names];
    storeTabletRoom();
  }
}

// After the mode or join style changes, play with the matching list.
function syncActiveStudents() {
  const next = activeStudents();
  if (next.join("\n") !== state.students.join("\n")) {
    state.students = next;
    state.rolesDealt = false;
  }
  ensureStudentState();
}

function loadState() {
  let saved = {};
  try {
    const parsed = JSON.parse(localStorage.getItem("mafiaGameState") || "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) saved = parsed;
  } catch { notify("저장된 설정을 읽지 못했습니다. 새 명단으로 시작할 수 있습니다."); }
  state.roster = cleanNames(saved.students);
  state.playMode = saved.playMode === "tablet" ? "tablet" : "board";
  state.joinMode = saved.joinMode === "roster" ? "roster" : "type";
  state.candidateMode = saved.candidateMode === "teacher" ? "teacher" : "students";
  state.noKillVote = saved.noKillVote === true;
  state.votesOut = [1, 2, 3].includes(saved.votesOut) ? saved.votesOut : 1;
  state.defenseOn = saved.defenseOn !== false;
  state.timers = { ...DEFAULT_TIMERS };
  TIMER_KINDS.forEach(([key]) => {
    const seconds = saved.timers?.[key];
    if (TIMER_CHOICES.includes(seconds)) state.timers[key] = seconds;
  });
  state.students = activeStudents();
  for (const field of ["roles", "genders", "iconIndexes", "roleCounts"]) {
    const source = saved[field];
    state[field] = Object.assign(Object.create(null), source && typeof source === "object" && !Array.isArray(source) ? source : {});
  }
  state.enabledRoles = { ...DEFAULT_ENABLED_ROLES, ...(saved.enabledRoles || {}) };
  state.viewMode = saved.viewMode === "circle" ? "circle" : "grid";
  for (const field of ["musicVolume", "effectsVolume"]) {
    if (typeof saved[field] === "number" && Number.isFinite(saved[field])) state[field] = Math.max(0, Math.min(1, saved[field]));
  }
  state.muted = saved.muted === true;
  // Only the roster and preferences survive a reload; live play belongs to the main window.
  resetGameplayState();
  state.sessionActive = false;
  state.phase = "ready";
  ensureStudentState();
  // Older saves have no flag: a valid assignment there was set up on purpose, so keep it.
  state.rolesDealt = typeof saved.rolesDealt === "boolean"
    ? saved.rolesDealt
    : !GameRules.validateRoster(state.students, state.roles, state.enabledRoles);
  refreshSteps();
  els.studentInput.value = state.students.join("\n");
}

function saveState() {
  if (isTeacherWindow) return;
  try { localStorage.setItem("mafiaGameState", JSON.stringify({
    version: SAVE_VERSION,
    students: state.roster,
    joinMode: state.joinMode,
    candidateMode: state.candidateMode,
    noKillVote: state.noKillVote,
    votesOut: state.votesOut,
    defenseOn: state.defenseOn,
    timers: state.timers,
    roles: state.roles,
    enabledRoles: state.enabledRoles,
    roleCounts: state.roleCounts,
    genders: state.genders,
    iconIndexes: state.iconIndexes,
    viewMode: state.viewMode,
    musicVolume: state.musicVolume,
    effectsVolume: state.effectsVolume,
    muted: state.muted,
    playMode: state.playMode,
    rolesDealt: state.rolesDealt
  })); } catch { notify("이 브라우저에서는 명단을 저장할 수 없습니다. 다음 실행 시 명단을 다시 등록해야 합니다."); }
  if (!syncQueued) {
    syncQueued = true;
    queueMicrotask(() => {
      syncQueued = false;
      sendSnapshot();
      syncTabletViews();
      renderPrepRoom();
      renderTabletLobby();
      renderTabletProgress();
      if (!els.teacherModal.classList.contains("is-hidden")) renderTeacherGuide();
    });
  }
}

function sendSnapshot() {
  if (isTeacherWindow || !teacherWindow || teacherWindow.closed) return;
  const snapshot = { ...state, steps: STEPS };
  for (const field of ["dead", "publicDead", "revealed", "selectedVoteCandidates", "votes"]) snapshot[field] = [...state[field]];
  teacherWindow.postMessage({ type: "mafia:snapshot", snapshot }, "*");
}

function teacherCommand(action, data = {}) {
  if (!isTeacherWindow) return false;
  if (!window.opener || window.opener.closed || Date.now() - lastTeacherContact > 6000) {
    notify("게임 화면과 연결되지 않았습니다. 게임 화면에서 교사용 창을 다시 열어 주세요.");
    return true;
  }
  window.opener.postMessage({ type: "mafia:command", action, data }, "*");
  return true;
}

function canEditSetup() {
  if (!state.sessionActive) return true;
  notify("게임 중에는 명단과 역할을 바꿀 수 없습니다. 게임을 끝낸 뒤 수정해 주세요.");
  return false;
}

function saveStudents() {
  if (!canEditSetup()) return false;
  const names = els.studentInput.value.split(/\n|,/).map((name) => name.trim()).filter(Boolean);
  if (names.length > 60 || names.some((name) => name.length > 30) || new Set(names).size !== names.length) {
    const error = "최대 60명, 이름은 30자까지 입력할 수 있습니다. 동명이인은 번호로 구분해 주세요.";
    document.querySelector("#studentStatus").textContent = error;
    notify(error);
    return false;
  }
  const next = [...new Set(names)];
  if (next.join("\n") !== state.students.join("\n")) state.rolesDealt = false;
  setStudents(next);
  state.dead = new Set([...state.dead].filter((name) => state.students.includes(name)));
  state.revealed = new Set([...state.revealed].filter((name) => state.students.includes(name)));
  ensureStudentState();
  saveState();
  renderSetup();
  renderPlayers();
  return true;
}

function ensureStudentState() {
  state.students.forEach((name) => {
    if (!hasOwn(ROLES, state.roles[name])) state.roles[name] = "citizen";
    if (!["male", "female"].includes(state.genders[name])) state.genders[name] = Math.random() < 0.5 ? "male" : "female";
    if (!Number.isInteger(state.iconIndexes[name]) || state.iconIndexes[name] < 1 || state.iconIndexes[name] > 10) state.iconIndexes[name] = randomIconIndex();
  });
  // Names in the saved roster keep their settings while typed names are in use, and the other way round.
  const known = new Set([...state.students, ...state.roster]);
  for (const field of ["roles", "genders", "iconIndexes"]) {
    Object.keys(state[field]).forEach((name) => {
      if (!known.has(name)) delete state[field][name];
    });
  }
  ensureRoleConfiguration();
}

function ensureRoleConfiguration() {
  ROLE_KEYS.forEach((role) => {
    if (ROLES[role].core) state.enabledRoles[role] = true;
    if (typeof state.enabledRoles[role] !== "boolean") state.enabledRoles[role] = DEFAULT_ENABLED_ROLES[role] ?? false;
    if (!Number.isFinite(Number(state.roleCounts[role]))) {
      const assignedCount = state.students.filter((name) => state.roles[name] === role).length;
      state.roleCounts[role] = assignedCount || ROLES[role].defaultCount || 0;
    }
  });
}

function isRoleEnabled(role) {
  return Boolean(ROLES[role]?.core || state.enabledRoles[role]);
}

function isMafiaRole(role) {
  return ROLES[role]?.team === "mafia";
}

function hasAliveRole(role) {
  return isRoleEnabled(role) && state.students.some((name) => !state.dead.has(name) && state.roles[name] === role);
}

function hasAliveMafia() {
  return state.students.some((name) => !state.dead.has(name) && isMafiaRole(state.roles[name]));
}

function roleTurn(role, mode, wakeMessage, actionMessage) {
  if (!hasAliveRole(role)) return [];
  return [
    { phase: "night", role, message: wakeMessage },
    { phase: "night", abilityRole: role, mode, message: actionMessage },
    { phase: "night", message: "고개를 숙이세요." }
  ];
}

function refreshSteps() {
  STEPS = isTabletMode() ? tabletNightSteps() : boardNightSteps();
  STEPS.push(...morningSteps());
  state.stepIndex = Math.min(state.stepIndex, Math.max(0, STEPS.length - 1));
}

function tabletNightSteps() {
  const steps = state.round === 1 ? [{ phase: "night", mode: "roleCheck", message: "각자 태블릿에서 내 역할을 확인하세요." }] : [];
  steps.push(
    { phase: "night", message: "밤이 되었습니다." },
    { phase: "night", mode: "tabletNight", message: "모두 태블릿에서 오늘 밤 선택을 마쳐 주세요." }
  );
  return steps;
}

function boardNightSteps() {
  const steps = [{ phase: "night", message: "밤이 되었습니다.\n모두 고개를 숙이고 눈을 감아 주세요." }];
  steps.push(...roleTurn("roleblocker", "roleblockTarget", "방해꾼은 고개를 들어 주세요.", "오늘 밤 능력을 막을 학생을 선택해 주세요."));
  if (hasAliveMafia()) {
    steps.push(
      { phase: "night", role: "mafia", message: "마피아 진영은 고개를 들어 주세요." },
      { phase: "night", abilityRole: "mafiaTeam", mode: "mafiaTarget", message: "의논 후 누구를 습격할지 선택해 주세요." },
      { phase: "night", message: "고개를 숙이세요." }
    );
  }
  steps.push(...roleTurn("police", "policeCheck", "경찰은 고개를 들어 주세요.", "누구의 마피아 여부를 조사할지 선택해 주세요."));
  steps.push(...roleTurn("reporter", "reporterReveal", "기자는 고개를 들어 주세요.", "누구의 실제 직업을 폭로할지 선택해 주세요."));
  steps.push(...roleTurn("doctor", "doctorSave", "의사는 고개를 들어 주세요.", "마피아의 습격에서 살릴 학생을 선택해 주세요."));
  steps.push(...roleTurn("bodyguard", "bodyguardSave", "경호원은 고개를 들어 주세요.", "대신 지켜줄 학생을 선택해 주세요."));
  return steps;
}

function morningSteps() {
  const steps = [
    { phase: "night", mode: "mafiaAttack", message: "어둠 속에서 총성이 울립니다." },
    { phase: "day", mode: "nightResult", message: "밤 사이 일어난 일을 확인합니다." }
  ];
  if (hasAliveRole("reporter") || state.reporterTarget) {
    steps.push({ phase: "day", mode: "reporterNews", message: "기자의 폭로를 확인합니다." });
  }
  steps.push(
    { phase: "day", message: "낮이 되었습니다. 토론을 시작하세요." },
    { phase: "day", mode: "voteCandidate", message: "마피아 후보자로 의심되는 학생을 탭하세요." }
  );
  return steps;
}

function resetGameplayState() {
  state.dead.clear();
  state.publicDead.clear();
  state.revealed.clear();
  state.reporterTarget = "";
  state.reporterPublished = false;
  state.stepIndex = 0;
  state.round = 1;
  state.pendingKill = "";
  state.protectedName = "";
  state.bodyguardTarget = "";
  state.blockedName = "";
  state.nightResolved = false;
  state.nightOutcome = null;
  state.nightAttackShownKey = "";
  state.nightRevealStep = 0;
  state.voteResolved = false;
  state.voteOutcome = null;
  state.voteRevealStep = 0;
  state.pendingVictory = "";
  state.endScreen = "team";
  state.lastEffectKey = "";
  state.focusedPlayerIndex = 0;
  state.focusedSelectionMode = "";
  state.policeTarget = "";
  state.reviewFloor = 0;
  playerPage = 0;
  state.selectedVoteCandidates.clear();
  state.votes.clear();
  state.declared = Object.create(null);
  state.defense = { round: 0, order: [], index: 0 };
  state.voteLocked = [];
  state.voteSeats = state.votesOut;
  state.voteRevote = null;
  pendingRevote = null;
  // Seats (claims) outlive a game; what happened in the game does not.
  const fresh = newTabletState();
  for (const field of ["acked", "notes", "night", "nominate", "ballot"]) state.tablet[field] = fresh[field];
}

function resetSession() {
  const finished = ["mafia", "citizen"].includes(state.phase);
  if (state.sessionActive && !finished && !window.confirm("진행 중인 게임을 끝낼까요? 학생 명단과 배정은 유지됩니다.")) return;
  // A finished game is followed by a new one with new roles. Ending mid-game keeps the roles,
  // so the class can replay a game that went wrong without everyone learning a new role.
  if (finished) {
    state.students.forEach((name) => { state.roles[name] = "citizen"; });
    state.rolesDealt = false;
  }
  resetGameplayState();
  state.sessionActive = false;
  state.phase = "ready";
  stopAllAudio();
  closeVote();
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
        card.innerHTML = `<img src="${neutralIconFor(name)}" alt=""><strong>${escapeHTML(name)}</strong>`;
        els.setupStudentGrid.append(card);
      });
    }
  }
  renderPrepRoom();
  renderTeacherGuide();
}

function neutralIconFor(name) {
  const gender = state.genders[name] || "male";
  if (!state.iconIndexes[name]) {
    state.iconIndexes[name] = randomIconIndex();
    saveState();
  }
  return `./assets/chibi/citizen-${gender}-${String(state.iconIndexes[name]).padStart(2, "0")}.webp`;
}

function actualIconFor(name) {
  const roleKey = state.roles[name] || "citizen";
  if (roleKey === "citizen") return neutralIconFor(name);
  const gender = state.genders[name] || "male";
  return ROLES[roleKey][gender] || ROLES[roleKey].male;
}

function roleCountValue(role, root = document) {
  const input = root.querySelector(`[data-role-count="${role}"]`);
  if (!input) return Math.max(0, Number(state.roleCounts[role]) || 0);
  return Math.max(0, Number.parseInt(input.value || "0", 10) || 0);
}

// Role counts the next game will use: the dealt roles, or the random plan from 직업 설정.
function randomRolePlan() {
  const counts = Object.create(null);
  ASSIGNABLE_ROLES.forEach((role) => {
    if (isRoleEnabled(role)) counts[role] = Math.max(0, Math.min(60, Math.floor(Number(state.roleCounts[role]) || 0)));
  });
  counts.citizen = state.students.length - Object.values(counts).reduce((sum, count) => sum + count, 0);
  return counts;
}

function dealtRoleCounts() {
  const counts = Object.create(null);
  state.students.forEach((name) => {
    const role = hasOwn(ROLES, state.roles[name]) ? state.roles[name] : "citizen";
    counts[role] = (counts[role] || 0) + 1;
  });
  return counts;
}

function rolePlanProblem(counts) {
  const total = state.students.length;
  if (total < 4) return usesTypedNames() ? `학생이 4명 이상 들어와야 시작할 수 있어요. (지금 ${total}명)` : "학생을 4명 이상 등록해 주세요.";
  if (total > 60) return "한 게임에는 최대 60명까지 참여할 수 있습니다.";
  if (counts.citizen < 0) return `직업 수(${total - counts.citizen}명)가 학생 수(${total}명)보다 많습니다. 직업 설정에서 줄여 주세요.`;
  const mafia = Object.keys(counts).filter((role) => ROLES[role].team === "mafia").reduce((sum, role) => sum + counts[role], 0);
  if (!mafia) return "마피아 진영을 한 명 이상 정해 주세요.";
  if (mafia >= total - mafia) return "마피아 진영은 시민 진영보다 적어야 합니다. 직업 설정에서 마피아 수를 줄여 주세요.";
  return "";
}

function startProblem() {
  if (isTabletMode() && state.tablet.status === "unconfigured") return "중계 서버 주소가 없어 태블릿으로 시작할 수 없습니다. 진행 방식을 바꾸거나 주소를 설정해 주세요.";
  return state.rolesDealt
    ? GameRules.validateRoster(state.students, state.roles, state.enabledRoles)
    : rolePlanProblem(randomRolePlan());
}

// Deals roles at random from 직업 설정. Callers check rolePlanProblem first.
function dealRoles() {
  const counts = randomRolePlan();
  const shuffled = GameRules.shuffle(state.students);
  state.students.forEach((name) => { state.roles[name] = "citizen"; });
  let cursor = 0;
  ASSIGNABLE_ROLES.forEach((role) => {
    for (let i = 0; i < (counts[role] || 0); i += 1) {
      state.roles[shuffled[cursor]] = role;
      cursor += 1;
    }
  });
  state.rolesDealt = true;
}

function randomizeRoles() {
  if (!canEditSetup()) return;
  ASSIGNABLE_ROLES.forEach((role) => {
    if (isRoleEnabled(role)) state.roleCounts[role] = Math.max(0, Math.min(60, Math.floor(Number(state.roleCounts[role]) || 0)));
  });
  const problem = rolePlanProblem(randomRolePlan());
  if (problem) {
    notify(problem);
    return;
  }
  dealRoles();
  resetGameplayState();
  refreshSteps();
  saveState();
  renderSetup();
  notify("직업을 랜덤으로 배정했습니다.");
}

function startGameSession() {
  if (state.sessionActive) return;
  const problem = startProblem();
  if (problem) { notify(problem); return; }
  const dealtNow = !state.rolesDealt;
  if (dealtNow) dealRoles();
  resetGameplayState();
  state.sessionActive = true;
  state.stepIndex = 0;
  state.round = 1;
  state.phase = "night";
  tabletQrOpen = false;
  refreshSteps();
  saveState();
  if (dealtNow && !isTabletMode()) notify("직업을 무작위로 나눴습니다. 교사용 창에서 확인해 학생들에게 몰래 알려 주세요.");
  if (isTeacherWindow) {
    renderTeacherGuide();
    return;
  }
  closeTeacherGuide();
  showScreen("game");
  renderStep();
}

// Asked where the start button was pressed, so a teacher at their desk sees it there.
function confirmTabletStart() {
  if (!isTabletMode() || state.sessionActive || startProblem()) return true;
  const { on, total } = tabletJoinStats();
  if (on >= total) return true;
  return window.confirm(`아직 ${total - on}명의 태블릿이 들어오지 않았습니다.\n태블릿이 없는 학생은 교사용 창의 태블릿 탭에서 대신 고를 수 있습니다.\n지금 시작할까요?`);
}

function renderTeacherControls(target) {
  if (!target) return;
  // Re-rendering would snap shut a proxy dropdown the teacher is still choosing from.
  if (target.contains(document.activeElement) && document.activeElement.matches("select[data-proxy]")) return;
  if (!isRoleEnabled(state.teacherRole)) state.teacherRole = "citizen";
  target.innerHTML = `
    <div class="teacher-toolbar">
      <nav class="teacher-tabs" aria-label="교사 메뉴">
        ${[["students", "학생 배정"], ["roles", "직업 설정"], ["rules", "게임 규칙"], ["tablet", "태블릿"], ["audio", "음향"]].map(([key, label]) => `<button data-action="teacher-tab" data-tab="${key}" aria-pressed="${teacherTab === key}" class="${teacherTab === key ? "active" : ""}">${label}</button>`).join("")}
      </nav>
      <div class="teacher-action-row">
        ${!isTeacherWindow && (state.sessionActive || state.rolesDealt) && tabHasSecrets()
          ? `<button class="secret-toggle${boardSecretsShown ? " is-shown" : ""}" data-action="toggle-board-secrets" aria-pressed="${boardSecretsShown}">${boardSecretsShown ? ICONS.eyeOff : ICONS.eye}<span>${boardSecretsShown ? "직업 가리기" : "직업 보기"}</span></button>` : ""}
        ${state.sessionActive ? '<button class="danger" data-action="new-session">게임 끝내기</button>' : '<button data-action="open-student-modal">명단 편집</button><button class="primary" data-action="start-game">게임 시작</button>'}
      </div>
    </div>
    ${boardSecretsHidden() && tabHasSecrets() ? '<p class="secret-note">학생들이 보는 칠판이라 직업과 밤 선택을 가려 두었어요. 확인하려면 ‘직업 보기’를 누르거나 교사용 창을 쓰세요.</p>' : ""}
    <div class="teacher-role-tabs ${teacherTab !== "students" || state.sessionActive || boardSecretsHidden() ? "is-hidden" : ""}" role="group" aria-label="배정할 직업">
      ${Object.entries(ROLES).filter(([role]) => isRoleEnabled(role)).map(([role, info]) => `
        <button aria-pressed="${state.teacherRole === role}" class="${state.teacherRole === role ? "active" : ""}${isMafiaRole(role) ? " is-mafia" : ""}" data-action="set-teacher-role" data-role="${role}">
          ${info.label}
        </button>
      `).join("")}
      <span class="teacher-role-hint">직업을 고른 뒤 학생 카드를 누르면 그 직업으로 바뀌어요</span>
    </div>
    <div class="teacher-random-row ${teacherTab !== "roles" ? "is-hidden" : ""}">
      ${ASSIGNABLE_ROLES.map((role) => {
        const info = ROLES[role];
        const enabled = isRoleEnabled(role);
        const toggle = info.core
          ? `<span class="role-core-badge">필수</span>`
          : `<input class="role-enabled-input" data-role-enabled="${role}" type="checkbox" ${enabled ? "checked" : ""} ${state.sessionActive ? "disabled" : ""} aria-label="${info.label} 사용 여부">`;
        return `
          <div class="role-config-item${enabled ? " is-enabled" : ""}">
            <img src="${info.male}" alt="">
            ${toggle}
            <span>${info.label}</span>
            <div class="role-stepper">
              <button data-action="role-step" data-role="${role}" data-delta="-1" aria-label="${info.label} 한 명 줄이기" ${enabled && !state.sessionActive && (state.roleCounts[role] ?? info.defaultCount) > 0 ? "" : "disabled"}>−</button>
              <input data-role-count="${role}" type="number" min="0" max="60" value="${state.roleCounts[role] ?? info.defaultCount}" ${enabled && !state.sessionActive ? "" : "disabled"} aria-label="${info.label} 인원 수">
              <button data-action="role-step" data-role="${role}" data-delta="1" aria-label="${info.label} 한 명 늘리기" ${enabled && !state.sessionActive ? "" : "disabled"}>+</button>
            </div>
            <small>${info.description}</small>
          </div>
        `;
      }).join("")}
      <footer class="config-footer"><span class="role-summary">${escapeHTML(roleSummaryText())}</span><button class="primary" data-action="random-roles" ${state.sessionActive ? "disabled" : ""}>랜덤 배정</button></footer>
    </div>
    <div class="rules-panel ${teacherTab !== "rules" ? "is-hidden" : ""}">${rulesPanelHtml()}</div>
    <div class="audio-settings ${teacherTab !== "audio" ? "is-hidden" : ""}">
      <h2>배경음과 효과음</h2>
      <label class="setting-row">전체 음소거 <span class="switch-wrap"><input type="checkbox" role="switch" data-setting="muted" ${state.muted ? "checked" : ""}><b class="switch-state" aria-hidden="true"></b></span></label>
      <label class="setting-row">배경음 <input type="range" min="0" max="100" value="${state.musicVolume * 100}" data-setting="musicVolume"><output>${Math.round(state.musicVolume * 100)}%</output></label>
      <label class="setting-row">효과음 <input type="range" min="0" max="100" value="${state.effectsVolume * 100}" data-setting="effectsVolume"><output>${Math.round(state.effectsVolume * 100)}%</output></label>
      ${["night", "day"].map((phase) => `<label class="file-row">${phase === "night" ? "밤 음악" : "낮 음악"}<span>${escapeHTML(state.musicNames[phase])}</span><input type="file" accept="audio/*" data-music="${phase}"></label>`).join("")}
      <button data-action="reset-audio">기본 음악 복원</button>
    </div>
    <div class="tablet-panel ${teacherTab !== "tablet" ? "is-hidden" : ""}">${renderTabletPanel()}</div>
  `;
}

function setRoleEnabled(role, enabled) {
  if (!canEditSetup()) return;
  if (!ROLES[role] || ROLES[role].core) return;
  state.enabledRoles[role] = Boolean(enabled);
  if (enabled && Number(state.roleCounts[role]) <= 0) {
    state.roleCounts[role] = ROLES[role].defaultCount || 1;
  }
  if (!enabled) {
    state.students.forEach((name) => {
      if (state.roles[name] === role) state.roles[name] = "citizen";
    });
    if (state.teacherRole === role) state.teacherRole = "citizen";
  }
  state.rolesDealt = false;
  resetGameplayState();
  state.sessionActive = false;
  refreshSteps();
  saveState();
  renderSetup();
}

// Special roles first; everyone else is a citizen.
function roleSummaryText() {
  const special = ASSIGNABLE_ROLES.reduce((sum, role) => sum + (isRoleEnabled(role) ? Number(state.roleCounts[role] ?? ROLES[role].defaultCount) || 0 : 0), 0);
  const total = state.students.length;
  return special > total
    ? `특수 직업 ${special}명이 학생 ${total}명보다 많아요`
    : `특수 직업 ${special}명 · 시민 ${total - special}명 (전체 ${total}명)`;
}

function setRoleCount(role, value) {
  if (!canEditSetup()) return;
  if (!ROLES[role]) return;
  state.roleCounts[role] = Math.min(60, Math.max(0, Number.parseInt(value || "0", 10) || 0));
  state.rolesDealt = false;
  saveState();
  renderPrepRoom();
}

function setTeacherRole(role) {
  if (!ROLES[role] || !isRoleEnabled(role)) return;
  state.teacherRole = role;
  renderTeacherGuide();
}

function assignRoleFromTeacher(name) {
  if (!canEditSetup()) return;
  if (!state.students.includes(name) || !ROLES[state.teacherRole] || !isRoleEnabled(state.teacherRole)) return;
  state.roles[name] = state.teacherRole;
  state.rolesDealt = true;
  resetGameplayState();
  state.sessionActive = false;
  refreshSteps();
  saveState();
  renderSetup();
}

function setStudentGender(name, gender) {
  if (!canEditSetup()) return;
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
  renderTeacherTabletChip();
  renderTeacherControls(els.teacherControls);
  renderTeacherControls(els.teacherWindowControls);
  const alive = state.students.filter((name) => !state.dead.has(name));
  const aliveCount = (role) => alive.filter((name) => state.roles[name] === role).length;
  const mafiaAlive = alive.filter((name) => isMafiaRole(state.roles[name])).length;
  // A big class fits on one page: face beside the name, five rows of six.
  const compact = window.innerWidth > 1000 && window.innerHeight >= 700 && state.students.length > 18;
  const pageSize = window.innerWidth < 700 ? 8 : window.innerWidth <= 1000 ? 12 : compact ? 30 : 18;
  [els.teacherGrid, els.teacherWindowGrid].forEach((grid) => grid?.classList.toggle("is-compact", compact));
  const pages = Math.max(1, Math.ceil(state.students.length / pageSize));
  teacherPage = Math.max(0, Math.min(teacherPage, pages - 1));
  // How many of each role are still alive is secret too while the board hides roles.
  const roleStats = boardSecretsHidden() ? "" : `<span>마피아 진영 <b>${mafiaAlive}</b></span>
    ${OPTIONAL_ROLES.filter((role) => isRoleEnabled(role) && ROLES[role].team !== "mafia").map((role) => `<span>${ROLES[role].label} <b>${aliveCount(role)}</b></span>`).join("")}`;
  const summaryHtml = `<div class="roster-stats"><span>전체 <b>${state.students.length}</b></span><span>생존 <b>${alive.length}</b></span>${roleStats}</div>
    <div class="pager"><button data-action="teacher-page" data-delta="-1" aria-label="이전 학생 페이지" ${teacherPage === 0 ? "disabled" : ""}>←</button><span>${teacherPage + 1} / ${pages}</span><button data-action="teacher-page" data-delta="1" aria-label="다음 학생 페이지" ${teacherPage === pages - 1 ? "disabled" : ""}>→</button></div>`;
  els.teacherSummary.innerHTML = summaryHtml;
  if (els.teacherWindowSummary) els.teacherWindowSummary.innerHTML = summaryHtml;
  if (els.teacherWindowStatus) {
    const step = STEPS[state.stepIndex];
    const phaseLabel = state.phase === "night" ? "밤" : state.phase === "day" ? "낮" : state.phase === "mafia" ? "마피아 승리" : state.phase === "citizen" ? "시민 승리" : "대기";
    els.teacherWindowStatus.textContent = state.sessionActive ? `${state.round}일차 · ${phaseLabel} · ${step?.message || ""}` : "게임 준비";
  }
  const cards = document.createDocumentFragment();
  if (!state.students.length) {
    const empty = document.createElement("div");
    empty.className = "roster-empty";
    empty.innerHTML = '<img src="./assets/chibi/citizen-female-01.webp" alt=""><h2>참여 학생 0명</h2><button class="primary" data-action="open-student-modal">학생 명단 등록</button>';
    cards.append(empty);
  }
  const hidden = boardSecretsHidden();
  state.students.slice(teacherPage * pageSize, (teacherPage + 1) * pageSize).forEach((name) => {
    const roleKey = ROLES[state.roles[name]] ? state.roles[name] : "citizen";
    const gender = state.genders[name] || "male";
    const card = document.createElement("div");
    card.className = `teacher-card${state.dead.has(name) ? " is-dead" : ""}${hidden ? " is-secret" : ""}`;
    const roleLabel = hidden ? "직업 가림" : ROLES[roleKey].label;
    const roleClass = hidden ? "is-hidden-role" : isMafiaRole(roleKey) ? "is-mafia" : roleKey === "citizen" ? "" : "is-special";
    card.innerHTML = `
      <button class="teacher-assign" data-action="assign-role" data-name="${escapeHTML(name)}" ${state.sessionActive || hidden ? "disabled" : ""} aria-label="${escapeHTML(name)}, ${roleLabel}">
        <img src="${hidden ? neutralIconFor(name) : actualIconFor(name)}" alt="">
        <strong title="${escapeHTML(name)}(${roleLabel})">${escapeHTML(name)}<span class="${roleClass}">(${roleLabel})</span></strong>
      </button>
      <div class="teacher-card-footer">
      ${state.sessionActive ? declareSelectHtml(name) : `<div class="teacher-gender-row">
        <button aria-label="${escapeHTML(name)} 남성" aria-pressed="${gender === "male"}" class="${gender === "male" ? "active" : ""}" data-action="set-gender" data-name="${escapeHTML(name)}" data-gender="male">남</button>
        <button aria-label="${escapeHTML(name)} 여성" aria-pressed="${gender === "female"}" class="${gender === "female" ? "active" : ""}" data-action="set-gender" data-name="${escapeHTML(name)}" data-gender="female">여</button>
      </div>`}
      <em>${state.dead.has(name) ? "탈락" : "생존"}</em>
      </div>
    `;
    cards.append(card);
  });
  // Re-rendering would snap shut a "밝힌 직업" dropdown the teacher is still choosing from.
  const choosing = (grid) => grid?.contains(document.activeElement) && document.activeElement.matches("select[data-declare]");
  if (!choosing(els.teacherGrid)) els.teacherGrid.replaceChildren(cards.cloneNode(true));
  if (els.teacherWindowGrid && !choosing(els.teacherWindowGrid)) els.teacherWindowGrid.replaceChildren(cards);
  [els.teacherGrid, els.teacherWindowGrid, els.teacherSummary, els.teacherWindowSummary].forEach((element) => element.classList.toggle("is-hidden", teacherTab !== "students"));
  document.querySelectorAll(".teacher-window-panel, .teacher-modal").forEach((element) => element.dataset.tab = teacherTab);
  fitLabels();
}

function openStudentModal() {
  if (!canEditSetup()) return;
  document.querySelector("#studentStatus").textContent = "";
  els.studentInput.value = state.students.join("\n");
  els.studentModal.classList.remove("is-hidden");
  els.studentModal.setAttribute("aria-hidden", "false");
  els.studentInput.focus();
}

function closeStudentModal() {
  els.studentModal.classList.add("is-hidden");
  els.studentModal.setAttribute("aria-hidden", "true");
}

// The board is what the class sees, so its own settings panel hides who has which role (and who
// picked whom) until the teacher asks to see it. The separate 교사용 창 always shows everything.
let boardSecretsShown = false;
// Only the student cards and, when tablets are in use, the tablet table show roles.
function tabHasSecrets() {
  return teacherTab === "students" || (teacherTab === "tablet" && isTabletMode());
}

function boardSecretsHidden() {
  return !isTeacherWindow && !boardSecretsShown && (state.sessionActive || state.rolesDealt);
}

function toggleBoardSecrets() {
  if (!boardSecretsShown && !window.confirm("이 화면에 모든 직업이 표시됩니다. 학생들에게 보이지 않는 화면인가요?")) return;
  boardSecretsShown = !boardSecretsShown;
  renderTeacherGuide();
}

function openTeacherGuide() {
  boardSecretsShown = false;
  renderTeacherGuide();
  els.teacherModal.classList.remove("is-hidden");
  els.teacherModal.setAttribute("aria-hidden", "false");
}

function closeTeacherGuide() {
  boardSecretsShown = false;
  els.teacherModal.classList.add("is-hidden");
  els.teacherModal.setAttribute("aria-hidden", "true");
}

function openTeacherWindow() {
  const url = new URL(window.location.href);
  url.searchParams.set("teacher", "1");
  teacherWindow = window.open(url.toString(), "mafiaTeacherGuide", "popup=yes,width=1280,height=800,left=80,top=80");
  if (!teacherWindow) {
    notify("팝업이 차단되었습니다. 팝업을 허용하거나 이 화면에서 설정을 열어 주세요.");
    return;
  }
  teacherWindow.focus();
  sendSnapshot();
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
  document.body.classList.toggle("is-playing", name === "game");
  els.setupScreen.classList.toggle("is-hidden", name !== "setup");
  els.gameScreen.classList.toggle("is-hidden", name !== "game");
  els.teacherWindowScreen.classList.add("is-hidden");
}

function backgroundFor(phase) {
  return {
    ready: "./assets/day-street.webp",
    day: "./assets/day-street.webp",
    night: "./assets/night-street.webp",
    mafia: "./assets/mafia-victory.webp",
    citizen: "./assets/citizen-victory.webp"
  }[phase] || "./assets/day-street.webp";
}

function setStage(phase, message) {
  state.phase = phase;
  clearSceneArt();
  els.stage.dataset.mode = "";
  els.stage.dataset.scene = "";
  els.stage.style.backgroundImage = `url("${backgroundFor(phase)}")`;
  // Day number and time of day, readable from the back of the room.
  const phaseName = phase === "night" ? "밤" : phase === "day" ? "낮" : phase === "mafia" ? "마피아 승리" : phase === "citizen" ? "시민 승리" : "게임 준비";
  const timeOfDay = phase === "night" || phase === "day";
  els.phaseLabel.dataset.phase = phase;
  els.phaseLabel.innerHTML = timeOfDay ? `${phase === "night" ? ICONS.moon : ICONS.sun}<span>${state.round}일차 ${phaseName}</span>` : `<span>${phaseName}</span>`;
  renderPlainMessage(message);
  const victoryTitle = phase === "mafia" ? "./assets/mafia-victory-title-cutout.webp" : phase === "citizen" ? "./assets/citizen-victory-title-cutout.webp" : "";
  els.victoryTitle.hidden = !victoryTitle;
  if (victoryTitle) els.victoryTitle.src = victoryTitle;
  els.sceneMessage.hidden = Boolean(victoryTitle);
  renderRoleReveal(victoryTitle ? phase : "");
  if (phase === "night" || phase === "day") playMusic(phase);
  if (phase === "citizen") playEffect(AUDIO_ASSETS.victory, `victory:${phase}:${state.round}`, 0.92);
  if (phase === "mafia") playEffect(AUDIO_ASSETS.evilLaugh, `victory:${phase}:${state.round}`, 0.95);
  renderSoundButton();
}

// End of the game, in two screens. First the victory title with every mafia-team student
// standing in their own role art; then the citizens who had a special role. Plain citizens are
// not shown. Eliminated students are drawn in grey.
function roleOfStudent(name) {
  return hasOwn(ROLES, state.roles[name]) ? state.roles[name] : "citizen";
}

function endLineup(screen) {
  const wanted = screen === "roles"
    ? (name) => ROLES[roleOfStudent(name)].team !== "mafia" && roleOfStudent(name) !== "citizen"
    : (name) => ROLES[roleOfStudent(name)].team === "mafia";
  return state.students.filter(wanted).sort((a, b) => ROLE_KEYS.indexOf(roleOfStudent(a)) - ROLE_KEYS.indexOf(roleOfStudent(b)));
}

function renderRoleReveal(winner) {
  const show = Boolean(winner) && state.students.length > 0;
  const rolesScreen = show && state.endScreen === "roles";
  els.roleReveal.hidden = !show;
  els.stage.classList.toggle("is-victory", show);
  els.stage.classList.toggle("is-role-screen", rolesScreen);
  els.victoryTitle.classList.toggle("is-hidden", rolesScreen);
  if (!show) {
    els.roleReveal.innerHTML = "";
    return;
  }
  const names = endLineup(rolesScreen ? "roles" : "team");
  const heading = rolesScreen
    ? `<h2 class="reveal-heading">시민들의 직업</h2>`
    : `<p class="reveal-caption">마피아 진영 <b>${names.length}명</b></p>`;
  const figures = names.map((name, index) => {
    const role = roleOfStudent(name);
    const info = ROLES[role];
    const dead = state.dead.has(name);
    const gender = state.genders[name] === "female" ? "female" : "male";
    const classes = ["reveal-person", `is-${info.team}`, dead ? "is-dead" : info.team === winner ? "is-winner" : ""].filter(Boolean).join(" ");
    return `<figure class="${classes}" data-name="${escapeHTML(name)}" data-role="${role}" style="--i:${index}">
      <div class="reveal-art"><img src="${ROLE_ART[role][gender] || ROLE_ART[role].male}" alt=""></div>
      <figcaption><strong>${escapeHTML(name)}</strong><span>${info.label}${dead ? " · 탈락" : ""}</span></figcaption>
    </figure>`;
  }).join("");
  const crowd = names.length > 8 ? " is-crowded" : "";
  els.roleReveal.innerHTML = `${heading}<div class="reveal-lineup${crowd}" style="grid-template-columns: repeat(${names.length}, minmax(0, 270px))">${figures}</div>`;
}

function hasRoleScreen() {
  return endLineup("roles").length > 0;
}

function updateEndNavigation() {
  const next = document.querySelector("#nextButton");
  next.textContent = state.endScreen === "team" && hasRoleScreen() ? "직업 공개" : "다음 게임 준비";
  next.classList.remove("is-waiting");
  document.querySelector('[data-action="prev-step"]').disabled = state.endScreen !== "roles";
  // The steps of a day mean nothing once the game is over: say how long it lasted instead.
  els.stepCounter.textContent = `${state.round}일차에 끝남`;
  els.viewModeButton.classList.add("is-hidden");
}

function showEndScreen(screen) {
  state.endScreen = screen;
  renderRoleReveal(state.phase);
  updateEndNavigation();
  saveState();
}

function clearSceneArt() {
  els.sceneArt.innerHTML = "";
  els.sceneArt.className = "scene-art is-hidden";
  els.stage.classList.remove("has-scene-art");
  els.stage.dataset.scene = "";
}

function renderStep() {
  const step = STEPS[state.stepIndex];
  if (!step) return;
  if (step.mode === "tabletNight") openTabletNight();
  if (step.mode === "voteCandidate") openTabletNomination();
  if (step.mode === "nightResult") resolveNight();
  const blocked = isModeBlocked(step.mode);
  const attackSkipped = step.mode === "mafiaAttack" && (!state.pendingKill || isMafiaAttackBlocked());
  const message = blocked
    ? "방해꾼의 방해로 이번 밤 능력을 사용할 수 없습니다."
    : attackSkipped
      ? "밤은 조용히 흘러갑니다."
      : (step.mode === "voteCandidate" && (nominationMessage() || candidatesMessage())) || step.message;
  setStage(step.phase, message);
  els.stage.dataset.mode = blocked ? "abilityBlocked" : step.mode || "";
  els.stepCounter.textContent = `${state.round}일차 · ${state.stepIndex + 1} / ${STEPS.length}`;
  renderRoleShowcase(step);
  renderPoliceResult();
  renderNewspaperReveal(step.mode);
  renderNightReveal(step.mode);
  renderSceneArt(step.mode);
  renderPlayers(blocked ? "" : step.mode);
  if (step.mode === "voteCandidate" && state.voteResolved) {
    renderPlayers("");
    renderVoteReveal();
  }
  renderDefenseStage();
  updateNavigation();
  saveState();
  if (step.mode === "nightResult") {
    state.pendingVictory = getWinner();
    return;
  }
}

function updateNavigation() {
  const mode = STEPS[state.stepIndex]?.mode;
  const inDefense = mode === "voteCandidate" && !state.voteResolved && state.defense.round === state.round && !state.tablet.ballot.open;
  document.querySelector('[data-action="prev-step"]').disabled = state.stepIndex <= state.reviewFloor && !inDefense;
  document.querySelector("#nextButton").textContent = nextButtonLabel(mode);
  els.viewModeButton.classList.toggle("is-hidden", mode !== "voteCandidate" || state.voteResolved || defenseLive());
  updateNextHint();
  fitLabels();
}

// 다음 stays pressable (it explains what is missing) but looks idle until there is a choice to go on with.
function updateNextHint() {
  const mode = STEPS[state.stepIndex]?.mode;
  const noCandidates = mode === "voteCandidate" && !state.voteResolved && !defenseLive() && !nominationLive() && !state.selectedVoteCandidates.size;
  const noTarget = isTargetSelectionMode(mode) && !selectedTargetForMode(mode);
  document.querySelector("#nextButton").classList.toggle("is-waiting", state.sessionActive && (noCandidates || noTarget));
}

function nextButtonLabel(mode) {
  if (mode !== "voteCandidate" || state.voteResolved) return "다음";
  if (defenseLive()) return state.defense.index < state.defense.order.length - 1 ? "다음 사람" : "투표 시작";
  if (state.defenseOn && state.defense.round !== state.round && !nominationLive()) return "최후 변론";
  return "투표 진행";
}

function aliveRoleMembers(role) {
  return state.students.filter((name) => !state.dead.has(name) && state.roles[name] === role);
}

function aliveMafiaMembers() {
  return state.students.filter((name) => !state.dead.has(name) && isMafiaRole(state.roles[name]));
}

function isRoleBlocked(role) {
  const holders = aliveRoleMembers(role);
  return holders.length > 0 && holders.every((name) => name === state.blockedName);
}

function isMafiaAttackBlocked() {
  const mafia = aliveMafiaMembers();
  return mafia.length > 0 && mafia.every((name) => name === state.blockedName);
}

function isModeBlocked(mode) {
  if (!mode || mode === "roleblockTarget") return false;
  if (mode === "mafiaTarget") return isMafiaAttackBlocked();
  const roleByMode = {
    policeCheck: "police",
    reporterReveal: "reporter",
    doctorSave: "doctor",
    bodyguardSave: "bodyguard"
  };
  return roleByMode[mode] ? isRoleBlocked(roleByMode[mode]) : false;
}

function currentInteractiveMode() {
  const mode = STEPS[state.stepIndex]?.mode || "";
  return isModeBlocked(mode) ? "" : mode;
}

function resolveNight() {
  if (state.nightResolved) return "";
  if (isRoleBlocked("reporter")) state.reporterTarget = "";
  state.nightResolved = true;
  state.reviewFloor = state.stepIndex;
  state.nightOutcome = GameRules.resolveNight(state);
  state.nightRevealStep = 0;
  if (state.nightOutcome?.died) state.dead.add(state.nightOutcome.died);
  return "";
}

function renderDramaticMessage(parts, tone = "") {
  els.sceneMessage.className = `message dramatic-message${tone ? ` ${tone}` : ""}`;
  els.sceneMessage.innerHTML = parts.map((part, index) => {
    const text = typeof part === "string" ? part : part.text;
    const className = typeof part === "string" ? "" : part.className || "";
    return `<span class="dramatic-part ${className}">${escapeHTML(text)}</span>`;
  }).join("");
}

function renderPlainMessage(text) {
  els.sceneMessage.className = `message${String(text).includes("\n") ? " is-lines" : ""}`;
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
    renderDramaticMessage(["습격당한 학생은"], "morning");
    return;
  }
  if (state.nightRevealStep === 3) {
    renderDramaticMessage(["습격당한 학생은", "바로…"], "morning");
    return;
  }
  if (state.nightRevealStep === 4) {
    renderDramaticMessage([`${name} 학생이었습니다.`], "morning");
    playDramaticCue("shock", `night-victim:${state.round}:${name}`);
    return;
  }
  if (state.nightOutcome.bodyguardSaved) {
    if (state.nightRevealStep === 5) {
      renderDramaticMessage([
        "그러나",
        "경호원이 대신 몸을 던졌습니다!"
      ], "success-text");
      playDramaticCue("success", `night-bodyguard-save:${state.round}:${name}`);
      return;
    }
    renderDramaticMessage([
      `${state.nightOutcome.bodyguardName} 학생이`,
      "대신 희생되었습니다."
    ], "danger-text");
    playDramaticCue("shock", `night-bodyguard-loss:${state.round}:${state.nightOutcome.bodyguardName}`);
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
  const maxStep = state.nightOutcome?.bodyguardSaved ? 6 : state.nightOutcome?.saved ? 5 : state.nightOutcome ? 4 : 1;
  if (state.nightRevealStep < maxStep) {
    state.nightRevealStep += 1;
    renderNightReveal("nightResult");
    showNightOutcomeArt();
    publishNightDeath();
    saveState();
    return true;
  }
  return false;
}

function publishNightDeath() {
  const outcome = state.nightOutcome;
  if (!outcome?.died || state.nightRevealStep < (outcome.bodyguardSaved ? 6 : 4)) return;
  state.publicDead.add(outcome.died);
  if (outcome.bodyguardSaved) state.revealed.add(outcome.died);
  renderGraveyard();
}

function renderRoleShowcase(step) {
  els.roleShowcase.innerHTML = "";
  els.roleShowcase.classList.toggle("is-hidden", !step.role);
  if (!step.role) return;
  const displayRole = step.role === "mafia" && hasAliveRole("godfather") && (!hasAliveRole("mafia") || state.round % 2 === 0)
    ? "godfather"
    : step.role;
  const gender = Math.random() < 0.5 ? "male" : "female";
  const img = document.createElement("img");
  img.src = ROLE_ART[displayRole][gender];
  img.alt = ROLES[displayRole].label;
  els.roleShowcase.append(img);
}

// What the class can see about a student's role: proven by the reporter's article ("확정 시민"),
// or only what they said about themselves ("나는 경찰!"), which may be a lie.
function publicRole(name) {
  if (state.revealed.has(name)) {
    const role = ROLES[state.roles[name]] ? state.roles[name] : "citizen";
    return { role, kind: "confirmed", text: `확정 ${ROLES[role].label}` };
  }
  const said = own(state.declared, name);
  if (said && ROLES[said]) return { role: said, kind: "claimed", text: `나는 ${ROLES[said].label}!` };
  return null;
}

function roleTagHtml(name) {
  const tag = publicRole(name);
  return tag ? `<em class="role-tag is-${tag.kind}">${escapeHTML(tag.text)}</em>` : "";
}

// Roles a student may say they have: the citizen-side jobs dealt in this game (the role chips on
// the first screen already show which). Saying "마피아" is not offered.
function declarableRoles() {
  const dealt = new Set(state.students.map((name) => state.roles[name]));
  return ["citizen", ...ASSIGNABLE_ROLES.filter((role) => ROLES[role].team === "citizen" && dealt.has(role))];
}

function declareRole(name, role, byTeacher = false) {
  if (!state.sessionActive || !state.students.includes(name) || state.dead.has(name)) return;
  if (["mafia", "citizen"].includes(state.phase)) return;
  if (!byTeacher && state.phase !== "day") return;
  const next = typeof role === "string" && declarableRoles().includes(role) ? role : "";
  if ((own(state.declared, name) || "") === next) return;
  if (next) state.declared[name] = next;
  else delete state.declared[name];
  if (next && !isTeacherWindow) notify(`${name} 학생: “나는 ${ROLES[next].label}입니다!”`);
  const mode = currentInteractiveMode();
  if (!isTeacherWindow && (mode === "voteCandidate" || isTargetSelectionMode(mode)) && !state.voteResolved) renderPlayers(mode);
  renderDefenseStage();
  saveState();
}

// Teacher window, during a game: record what a student said out loud ("나는 의사예요"), mainly
// for 전자칠판 mode where students have no tablet to claim a role with.
function declareSelectHtml(name) {
  if (state.dead.has(name) || ["mafia", "citizen"].includes(state.phase)) return '<span class="declare-none"></span>';
  const current = own(state.declared, name) || "";
  return `<select class="declare-select" data-declare="${escapeHTML(name)}" aria-label="${escapeHTML(name)} 학생이 밝힌 직업">
      <option value="">밝힌 직업 없음</option>
      ${declarableRoles().map((role) => `<option value="${role}" ${current === role ? "selected" : ""}>“${ROLES[role].label}” 주장</option>`).join("")}
    </select>`;
}

// `claims` false: only a role the reporter proved changes the icon (graves: a claim ends with death).
function iconFor(name, claims = true) {
  const shown = publicRole(name);
  if (shown && !claims && shown.kind !== "confirmed") return neutralIconFor(name);
  const roleKey = shown?.role || "citizen";
  const gender = state.genders[name] || "male";
  if (roleKey === "citizen") {
    if (!state.iconIndexes[name]) {
      state.iconIndexes[name] = randomIconIndex();
      saveState();
    }
    const index = state.iconIndexes[name];
    return `./assets/chibi/citizen-${gender}-${String(index).padStart(2, "0")}.webp`;
  }
  return ROLES[roleKey][gender] || ROLES[roleKey].male;
}

function randomIconIndex() {
  return Math.floor(Math.random() * 10) + 1;
}

function isTargetSelectionMode(mode = currentInteractiveMode()) {
  return TARGET_SELECTION_MODES.has(mode);
}

function playerPageSize(mode) {
  if (mode === "voteCandidate" && state.viewMode === "circle") return window.innerWidth < 700 ? 6 : 10;
  return window.innerWidth < 700 ? 12 : isTargetSelectionMode(mode) ? 18 : 24;
}

function alivePlayers() {
  return state.students.filter((name) => !state.dead.has(name));
}

function selectablePlayers(mode) {
  const alive = alivePlayers();
  if (mode === "mafiaTarget") return alive.filter((name) => !isMafiaRole(state.roles[name]));
  if (mode === "roleblockTarget") return alive.filter((name) => state.roles[name] !== "roleblocker");
  if (mode === "bodyguardSave") return alive.filter((name) => state.roles[name] !== "bodyguard");
  return alive;
}

// -1 means nobody is picked yet: a night choice starts empty, so 확인 cannot land on whoever is first.
function normalizeFocusedPlayer(alive) {
  if (!alive.length || state.focusedPlayerIndex < 0) {
    state.focusedPlayerIndex = alive.length ? -1 : 0;
    return;
  }
  state.focusedPlayerIndex %= alive.length;
}

function focusPlayerByName(name, alive = alivePlayers()) {
  const index = alive.indexOf(name);
  if (index >= 0) state.focusedPlayerIndex = index;
}

function selectedTargetForMode(mode) {
  if (mode === "policeCheck") return state.policeTarget;
  if (mode === "roleblockTarget") return state.blockedName;
  if (mode === "mafiaTarget") return state.pendingKill;
  if (mode === "doctorSave") return state.protectedName;
  if (mode === "bodyguardSave") return state.bodyguardTarget;
  if (mode === "reporterReveal") return state.reporterTarget;
  return "";
}

function moveFocusedPlayer(delta) {
  const mode = currentInteractiveMode();
  if (!isTargetSelectionMode(mode)) return false;
  const alive = selectablePlayers(mode);
  if (!alive.length) return true;
  const current = state.focusedPlayerIndex;
  state.focusedPlayerIndex = current < 0 ? (delta > 0 ? 0 : alive.length - 1) : (current + delta + alive.length) % alive.length;
  renderPoliceResult();
  renderPlayers(mode);
  return true;
}

function confirmFocusedTarget() {
  const mode = currentInteractiveMode();
  if (!isTargetSelectionMode(mode)) return false;
  const alive = selectablePlayers(mode);
  normalizeFocusedPlayer(alive);
  const name = alive[state.focusedPlayerIndex];
  if (!name) { notify("먼저 학생을 눌러 골라 주세요."); return true; }
  handlePlayerPick(name, mode);
  return true;
}

function renderTargetPreview(mode, alive) {
  els.targetPreview.innerHTML = "";
  els.targetPreview.classList.toggle("is-hidden", !isTargetSelectionMode(mode) || !alive.length);
  if (!isTargetSelectionMode(mode) || !alive.length) return;
  normalizeFocusedPlayer(alive);
  const name = alive[state.focusedPlayerIndex];
  const roleLabel = {
    roleblockTarget: "방해 대상",
    mafiaTarget: "습격 대상",
    policeCheck: "조사 대상",
    reporterReveal: "취재 대상",
    doctorSave: "치료 대상",
    bodyguardSave: "경호 대상"
  }[mode] || "대상";
  els.targetPreview.innerHTML = name ? `
    <div class="target-preview-card">
      <img src="${iconFor(name)}" alt="">
      <div class="target-details"><p>${roleLabel}</p><strong>${escapeHTML(name)}</strong>
      ${selectedTargetForMode(mode) === name
        ? '<button class="is-chosen" data-action="confirm-target">✓ 선택됨</button>'
        : '<button class="primary" data-action="confirm-target">확인</button>'}</div>
    </div>
  ` : `
    <div class="target-preview-card is-empty">
      <i class="target-placeholder" aria-hidden="true">?</i>
      <div class="target-details"><p>${roleLabel}</p><strong>학생을 눌러 고르세요</strong>
      <button class="primary" data-action="confirm-target" disabled>확인</button></div>
    </div>
  `;
}

function renderPlayers(mode) {
  // During 최후 변론 the candidates stand full-body instead of the board of icons.
  if (mode === "voteCandidate" && defenseLive()) mode = "";
  els.circleBoard.innerHTML = "";
  const targetSelectionMode = isTargetSelectionMode(mode);
  const isSelectionMode = targetSelectionMode || mode === "voteCandidate";
  els.circleBoard.classList.toggle("is-hidden", !isSelectionMode);
  els.boardZone.classList.toggle("is-hidden", !isSelectionMode);
  els.stage.classList.toggle("is-selecting", isSelectionMode);
  els.stage.classList.toggle("is-target-select", targetSelectionMode);
  els.circleBoard.classList.toggle("grid-view", targetSelectionMode || state.viewMode === "grid");
  els.circleBoard.classList.toggle("circle-view", !targetSelectionMode && state.viewMode !== "grid");
  els.viewModeButton.textContent = state.viewMode === "grid" ? "원형으로 보기" : "격자로 보기";
  const alive = targetSelectionMode ? selectablePlayers(mode) : alivePlayers();
  const selectedTarget = selectedTargetForMode(mode);
  if (targetSelectionMode && state.focusedSelectionMode !== mode) {
    state.focusedSelectionMode = mode;
    if (selectedTarget) focusPlayerByName(selectedTarget, alive);
    else state.focusedPlayerIndex = -1;
  }
  if (!targetSelectionMode) state.focusedSelectionMode = "";
  normalizeFocusedPlayer(alive);
  renderTargetPreview(mode, alive);
  const pageSize = playerPageSize(mode);
  const pageCount = Math.max(1, Math.ceil(alive.length / pageSize));
  if (targetSelectionMode && state.focusedPlayerIndex >= 0) playerPage = Math.floor(state.focusedPlayerIndex / pageSize);
  playerPage = Math.min(playerPage, pageCount - 1);
  const pagePlayers = alive.slice(playerPage * pageSize, (playerPage + 1) * pageSize);
  els.playerPager.innerHTML = pageCount > 1 ? `<button data-action="player-page" data-delta="-1" aria-label="이전 학생 페이지" ${playerPage === 0 ? "disabled" : ""}>←</button><span>${playerPage + 1} / ${pageCount}</span><button data-action="player-page" data-delta="1" aria-label="다음 학생 페이지" ${playerPage === pageCount - 1 ? "disabled" : ""}>→</button>` : "";
  // A big class takes more columns, so faces keep their size in three rows instead of shrinking into four.
  const gridCols = window.innerWidth < 700 || pagePlayers.length <= 18 ? 6 : pagePlayers.length <= 21 ? 7 : 8;
  const gridRows = Math.max(1, Math.ceil(pagePlayers.length / gridCols));
  els.circleBoard.style.setProperty("--board-rows", gridRows);
  els.circleBoard.style.setProperty("--board-cols", Math.max(1, Math.min(gridCols, pagePlayers.length)));
  els.stage.dataset.playerCount = String(alive.length);
  els.stage.dataset.gridRows = String(gridRows);
  const nominations = mode === "voteCandidate" && usesStudentNomination() && state.tablet.nominate.round === state.round ? nominationCounts() : null;
  // When anyone shows a role tag, every token keeps room for one so the rows stay level.
  const reserveTag = pagePlayers.some((name) => publicRole(name));
  pagePlayers.forEach((name, index) => {
    const angle = (index / Math.max(pagePlayers.length, 1)) * Math.PI * 2 - Math.PI / 2;
    const radius = 38;
    const token = document.createElement("button");
    token.className = "player-token";
    if (mode === "mafiaTarget" && name === state.pendingKill) token.classList.add("targeted");
    if (mode === "doctorSave" && name === state.protectedName) token.classList.add("protected");
    if (mode === "bodyguardSave" && name === state.bodyguardTarget) token.classList.add("guarded");
    if (mode === "roleblockTarget" && name === state.blockedName) token.classList.add("blocked");
    if (mode === "voteCandidate" && state.selectedVoteCandidates.has(name)) token.classList.add("vote-selected");
    if (targetSelectionMode && name === alive[state.focusedPlayerIndex]) token.classList.add("focused");
    token.setAttribute("aria-pressed", String(targetSelectionMode ? name === alive[state.focusedPlayerIndex] : state.selectedVoteCandidates.has(name)));
    if (targetSelectionMode || state.viewMode === "grid") {
      token.style.left = "";
      token.style.top = "";
    } else {
      token.style.left = `${50 + Math.cos(angle) * radius}%`;
      token.style.top = `${50 + Math.sin(angle) * radius}%`;
    }
    token.dataset.name = name;
    const nominated = nominations?.get(name) || 0;
    token.innerHTML = `<img src="${iconFor(name)}" alt=""><span>${escapeHTML(name)}</span>${roleTagHtml(name) || (reserveTag ? '<em class="role-tag is-empty" aria-hidden="true">·</em>' : "")}${nominated ? `<em class="nominate-count" aria-label="${nominated}명이 지목">${nominated}</em>` : ""}`;
    token.addEventListener("click", () => {
      if (targetSelectionMode) {
        focusPlayerByName(name, alive);
        renderPoliceResult();
        renderPlayers(mode);
        return;
      }
      handlePlayerPick(name, mode);
    });
    els.circleBoard.append(token);
  });
  els.circleBoard.classList.toggle("has-picks", mode === "voteCandidate" && state.selectedVoteCandidates.size > 0);
  updateNextHint();
  renderGraveyard();
  fitLabels();
}

function renderGraveyard() {
  els.graveyard.innerHTML = "";
  [...state.dead].forEach((name) => {
    if (!isGravePublic(name)) return;
    const grave = document.createElement("div");
    grave.className = "grave";
    grave.innerHTML = `<img src="${iconFor(name, false)}" alt=""><span>${escapeHTML(name)}</span>`;
    els.graveyard.append(grave);
  });
  els.graveyard.classList.toggle("is-empty", !els.graveyard.childElementCount);
  els.stage.classList.toggle("has-graves", Boolean(els.graveyard.childElementCount));
}

function isGravePublic(name) {
  if (!state.publicDead.has(name)) return false;
  const stepMode = STEPS[state.stepIndex]?.mode;
  const victim = stepMode === "voteCandidate" ? state.voteOutcome?.victims?.findIndex((entry) => entry.name === name) ?? -1 : -1;
  if (victim >= 0 && state.voteRevealStep < 3 * victim + 3) return false;
  if (stepMode === "nightResult" && state.nightOutcome?.died === name) {
    const revealAt = state.nightOutcome.bodyguardSaved ? 6 : 4;
    if (state.nightRevealStep < revealAt) return false;
  }
  return true;
}

function handlePlayerPick(name, mode) {
  if (state.nightResolved && mode !== "voteCandidate") return;
  if (!state.students.includes(name) || state.dead.has(name)) return;
  document.querySelector("#toast").classList.add("is-hidden");
  if (mode === "roleblockTarget") {
    state.blockedName = name;
    state.nightResolved = false;
    saveState();
    renderPlayers(mode);
    setStage("night", `${name} 학생의 야간 능력을 방해합니다.`);
  }
  if (mode === "mafiaTarget") {
    state.pendingKill = name;
    state.nightResolved = false;
    renderPlayers(mode);
    setStage("night", `${name} 학생이 마피아에게 지목되었습니다.`);
  }
  if (mode === "policeCheck") {
    state.policeTarget = name;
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
  if (mode === "bodyguardSave") {
    state.bodyguardTarget = name;
    state.nightResolved = false;
    saveState();
    renderPlayers(mode);
    setStage("night", `${name} 학생을 대신 지키기로 했습니다.`);
  }
  if (mode === "voteCandidate") {
    if (nominationLive()) {
      notify("학생들이 태블릿으로 지목하고 있습니다. 지목이 끝나면 후보를 고칠 수 있어요.");
      return;
    }
    if (state.selectedVoteCandidates.has(name)) state.selectedVoteCandidates.delete(name);
    else state.selectedVoteCandidates.add(name);
    renderPlayers(mode);
    setStage("day", candidatesMessage() || STEPS[state.stepIndex].message);
  }
  els.stage.dataset.mode = mode;
  saveState();
}

function killPlayer(name) {
  state.dead.add(name);
  saveState();
  renderPlayers(STEPS[state.stepIndex]?.mode);
}

function openVote() {
  els.voteModal.classList.remove("is-hidden");
  els.voteModal.setAttribute("aria-hidden", "false");
  const { ballot } = state.tablet;
  if (isTabletMode() && (ballot.open || ballot.revealed)) {
    const chosen = state.selectedVoteCandidates;
    if (chosen.size === ballot.candidates.length && ballot.candidates.every((name) => chosen.has(name))) {
      showVoteTally();
      return;
    }
    // The teacher closed the vote and changed the candidates: the old ballot no longer fits.
    notify("후보가 바뀌어 투표를 새로 시작합니다.");
    state.voteRevote = null;
  }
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
  document.querySelector('[data-action="reveal-ballot"]').classList.add("is-hidden");
  renderCandidateGrid();
}

// A fresh vote offers "아무도 죽이지 말자" if the setting says so and picks `votesOut` students.
// A tie revote keeps who is already out and offers "아무도 죽이지 말자" only if it was in the tie.
function startVote(revote = null) {
  const candidates = [...state.selectedVoteCandidates];
  if (!candidates.length) return;
  if (revote) {
    state.voteLocked = [...state.voteLocked, ...revote.out];
    state.voteSeats = revote.seats;
    state.voteRevote = { noKill: revote.noKill };
  } else if (!state.voteRevote) {
    state.voteLocked = [];
    state.voteSeats = state.votesOut;
  }
  const withNoKill = state.voteRevote ? state.voteRevote.noKill : state.noKillVote;
  pendingRevote = null;
  state.votes = new Map((withNoKill ? [...candidates, NO_KILL] : candidates).map((key) => [key, 0]));
  if (isTabletMode()) openTabletBallot(candidates, withNoKill);
  showVoteTally();
}

function showVoteTally() {
  els.voteModalTitle.textContent = state.voteSeats > 1 || state.voteLocked.length
    ? `투표 진행 · ${state.voteSeats}명 탈락` : "투표 진행";
  els.candidateGrid.classList.add("is-hidden");
  els.voteTally.classList.remove("is-hidden");
  document.querySelector('[data-action="start-vote"]').classList.add("is-hidden");
  document.querySelector('[data-action="execute-vote"]').classList.remove("is-hidden");
  renderVoteTally();
  document.querySelector("#revoteButton").classList.add("is-hidden");
}

function renderVoteTally() {
  els.voteTally.innerHTML = "";
  const counting = isTabletMode() && state.tablet.ballot.open;
  document.querySelector('[data-action="execute-vote"]').classList.toggle("is-hidden", counting);
  document.querySelector('[data-action="reveal-ballot"]').classList.toggle("is-hidden", !counting);
  // Each row: face, name, the count and a bar, so the class can follow the tally from their seats.
  const face = (name) => name === NO_KILL ? '<i class="vote-face is-no-kill" aria-hidden="true"></i>' : `<img class="vote-face" src="${iconFor(name)}" alt="">`;
  if (counting) {
    // Ballots stay hidden on the board until every voter is in or the teacher opens the count.
    state.votes.forEach((count, name) => {
      const row = document.createElement("div");
      row.className = `vote-row is-sealed${name === NO_KILL ? " is-no-kill" : ""}`;
      row.innerHTML = `${face(name)}<strong>${escapeHTML(voteLabel(name))}</strong><span>?</span>`;
      els.voteTally.append(row);
    });
    const { done, total } = tabletBallotCount();
    document.querySelector("#voteStatus").textContent = `태블릿 투표 ${done} / ${total}명 완료 · 모두 투표하면 자동으로 개표합니다.`;
    return;
  }
  const voters = alivePlayers().length;
  const top = Math.max(0, ...state.votes.values());
  state.votes.forEach((count, name) => {
    const row = document.createElement("div");
    const label = escapeHTML(voteLabel(name));
    row.className = `vote-row${name === NO_KILL ? " is-no-kill" : ""}${count > 0 && count === top ? " is-leading" : ""}`;
    row.style.setProperty("--share", `${voters ? Math.round((count / voters) * 100) : 0}%`);
    row.innerHTML = `${face(name)}<strong>${label}</strong><button data-delta="-1" aria-label="${label} 한 표 빼기" ${count === 0 ? "disabled" : ""}>−</button><span aria-live="polite">${count}</span><button data-delta="1" aria-label="${label} 한 표 추가">+</button><i class="vote-bar" aria-hidden="true"></i>`;
    row.querySelectorAll("button").forEach((button) => {
      button.addEventListener("click", () => {
        const next = Math.max(0, (state.votes.get(name) || 0) + Number(button.dataset.delta));
        const total = [...state.votes.values()].reduce((sum, value) => sum + value, 0);
        if (next > count && total >= alivePlayers().length) { notify("생존 학생 수보다 많은 표를 입력할 수 없습니다."); return; }
        state.votes.set(name, next);
        renderVoteTally();
      });
    });
    els.voteTally.append(row);
  });
  const cast = [...state.votes.values()].reduce((sum, count) => sum + count, 0);
  // Nothing to decide yet: 투표 확정 waits for the first vote.
  document.querySelector('[data-action="execute-vote"]').disabled = cast === 0;
  document.querySelector("#voteStatus").textContent = cast >= voters ? `${cast}표 · 생존 ${voters}명 모두 투표했어요` : `${cast}표 / 생존 ${voters}명 · ${voters - cast}명 남음`;
}

function executeVote() {
  if (state.voteResolved || (isTabletMode() && state.tablet.ballot.open)) return;
  const cast = [...state.votes.values()].reduce((sum, count) => sum + count, 0);
  const voters = alivePlayers().length;
  if (!isTabletMode() && cast > 0 && cast < voters && !window.confirm(`아직 ${voters - cast}명의 표가 입력되지 않았어요. 지금 표로 확정할까요?`)) return;
  const counts = new Map(state.votes);
  const result = GameRules.votedOut(counts, alivePlayers().length, state.voteSeats, NO_KILL);
  const out = result.out.map((name) => ({ name, count: counts.get(name) }));
  if (result.error || result.tied) {
    pendingRevote = result.tied ? { out, seats: result.seats, tied: result.tied } : null;
    document.querySelector("#voteStatus").textContent = result.error || revoteMessage(pendingRevote);
    document.querySelector("#revoteButton").classList.toggle("is-hidden", !pendingRevote);
    return;
  }
  const victims = [...state.voteLocked, ...out].map((victim) => ({ ...victim, isMafia: isMafiaRole(state.roles[victim.name]) }));
  // Nobody is unmasked when the class spares everyone, so that result is shown in one go.
  state.voteOutcome = victims.length ? { victims } : { victims, noKill: true, count: counts.get(NO_KILL) || 0 };
  state.voteResolved = true;
  state.voteRevealStep = 0;
  state.reviewFloor = state.stepIndex;
  state.voteLocked = [];
  state.voteRevote = null;
  victims.forEach((victim) => killPlayer(victim.name));
  closeVote();
  state.pendingVictory = getWinner();
  state.selectedVoteCandidates.clear();
  state.votes.clear();
  setStage("day", "");
  renderVoteReveal();
  els.circleBoard.classList.add("is-hidden");
  els.boardZone.classList.add("is-hidden");
  els.stage.classList.remove("is-selecting");
  saveState();
  updateNavigation();
}

function revoteMessage({ out, seats, tied }) {
  const decided = [...state.voteLocked, ...out].map((victim) => victim.name);
  if (!decided.length && state.voteSeats === 1) return "최다 득표가 동점입니다. 동점 후보로 재투표해 주세요.";
  return `${decided.length ? `${decided.join(", ")} 학생은 탈락이 정해졌습니다. ` : ""}동점인 ${tied.map(voteLabel).join(", ")}끼리 다시 투표해 ${seats}명을 정합니다.`;
}

function captionLine(text) {
  const caption = document.createElement("small");
  caption.className = "outcome-caption";
  caption.textContent = text;
  els.sceneMessage.append(caption);
}

// Each eliminated student takes three presses: "○○ 학생은" → "마피아가" → "맞았습니다!/아니었습니다!".
function voteRevealEnd() {
  return 3 * (state.voteOutcome?.victims?.length || 0);
}

function renderVoteReveal() {
  const outcome = state.voteOutcome;
  if (!outcome) return;
  if (outcome.noKill) {
    clearSceneArt();
    renderDramaticMessage(["오늘은", "아무도 죽지 않았습니다."], "morning");
    captionLine(`‘${NO_KILL_LABEL}’가 ${outcome.count}표로 가장 많았습니다.`);
    return;
  }
  const { victims } = outcome;
  const step = state.voteRevealStep;
  // A later step may be drawn first (after 이전/다음): everyone revealed by then is public.
  victims.forEach((victim, index) => {
    if (step < 3 * index + 3) return;
    state.publicDead.add(victim.name);
    if (victim.isMafia) state.revealed.add(victim.name);
  });
  if (step === 0) {
    clearSceneArt();
    renderDramaticMessage([victims.length === 1
      ? `${victims[0].name} 학생이 ${victims[0].count}표로 탈락했습니다.`
      : `${victims.map((victim) => `${victim.name}(${victim.count}표)`).join(", ")} 학생이 탈락했습니다.`], "danger-text");
    if (victims.length > 1) captionLine(`스피드 모드: 표를 가장 많이 받은 ${victims.length}명이 함께 탈락합니다.`);
    return;
  }
  const victim = victims[Math.floor((step - 1) / 3)];
  const part = (step - 1) % 3 + 1;
  const { name, isMafia } = victim;
  if (part < 3) clearSceneArt();
  const parts = [`${name} 학생은`];
  if (part >= 2) parts.push("마피아가");
  if (part >= 3) parts.push({ text: isMafia ? "맞았습니다!" : "아니었습니다!", className: isMafia ? "result-correct" : "result-wrong" });
  renderDramaticMessage(parts, part < 3 ? "" : isMafia ? "success-text" : "danger-text");
  if (part === 3) {
    playDramaticCue(isMafia ? "success" : "shock", `vote-result:${state.round}:${name}:${isMafia}`);
    showVoteOutcomeArt(victim);
    renderGraveyard();
    if (!isMafia) captionLine(`${name} 학생은 무고한 시민이었습니다.`);
  }
}

function advanceVoteReveal() {
  if (STEPS[state.stepIndex]?.mode !== "voteCandidate" || !state.voteResolved) return false;
  if (state.voteRevealStep < voteRevealEnd()) {
    state.voteRevealStep += 1;
    renderVoteReveal();
    saveState();
    return true;
  }
  return false;
}

function renderSceneArt(mode) {
  clearSceneArt();
  if (mode === "mafiaAttack") {
    if (!state.pendingKill || isMafiaAttackBlocked()) return;
    const key = `${state.round}:${state.pendingKill}`;
    els.stage.classList.add("has-scene-art");
    els.stage.dataset.scene = "mafiaAttack";
    els.sceneArt.className = "scene-art scene-art-shooter";
    els.sceneArt.innerHTML = `<img src="./assets/mafia-shooting-cutout.webp" alt="">`;
    if (state.nightAttackShownKey !== key) {
      state.nightAttackShownKey = key;
      playGunshot();
    }
    return;
  }
  if (mode === "nightResult") showNightOutcomeArt();
}

function showNightOutcomeArt() {
  clearSceneArt();
  if (state.nightOutcome?.bodyguardSaved) {
    if (state.nightRevealStep < 5) return;
    els.stage.classList.add("has-scene-art");
    if (state.nightRevealStep === 5) {
      const bodyguardName = state.nightOutcome.bodyguardName;
      const gender = state.genders[bodyguardName] || "male";
      els.stage.dataset.scene = "bodyguardSave";
      els.sceneArt.className = "scene-art scene-art-bodyguard-save";
      els.sceneArt.innerHTML = `<img src="${ROLE_ART.bodyguard[gender]}" alt="">`;
      return;
    }
    els.stage.dataset.scene = "victim";
    els.sceneArt.className = "scene-art scene-art-victim";
    els.sceneArt.innerHTML = `<img src="./assets/fallen-victim-cutout.webp" alt="">`;
    renderGraveyard();
    return;
  }
  if (state.nightOutcome?.saved) {
    if (state.nightRevealStep < 5) {
      if (state.nightRevealStep === 4) {
        els.stage.classList.add("has-scene-art");
        els.stage.dataset.scene = "victim";
        els.sceneArt.className = "scene-art scene-art-victim";
        els.sceneArt.innerHTML = `<img src="./assets/fallen-victim-cutout.webp" alt="">`;
      }
      return;
    }
    els.stage.classList.add("has-scene-art");
    els.stage.dataset.scene = "doctorSave";
    els.sceneArt.className = "scene-art scene-art-doctor-save";
    els.sceneArt.innerHTML = `<img src="./assets/doctor-save-scene.webp" alt="">`;
    renderGraveyard();
    return;
  }
  if (!state.nightOutcome?.died) {
    els.sceneArt.innerHTML = "";
    els.sceneArt.classList.toggle("is-hidden", true);
    return;
  }
  if (state.nightRevealStep < 4) return;
  els.stage.classList.add("has-scene-art");
  els.stage.dataset.scene = "victim";
  els.sceneArt.className = "scene-art scene-art-victim";
  els.sceneArt.innerHTML = `<img src="./assets/fallen-victim-cutout.webp" alt="">`;
  renderGraveyard();
}

function showVoteOutcomeArt(victim) {
  if (!victim) return;
  els.stage.classList.add("has-scene-art");
  els.stage.dataset.scene = victim.isMafia ? "mafiaCaught" : "innocentVote";
  els.sceneArt.className = victim.isMafia ? "scene-art scene-art-mafia-caught" : "scene-art scene-art-innocent-vote";
  const src = victim.isMafia ? "./assets/mafia-caught-scene.webp" : "./assets/innocent-citizen-vote-cutout.webp";
  els.sceneArt.innerHTML = `<img src="${src}" alt="">`;
}

function renderPoliceResult(name = "") {
  els.policeResult.classList.toggle("is-hidden", !name);
  if (!name) {
    els.policeResult.innerHTML = "";
    return;
  }
  const actualRole = state.roles[name] || "citizen";
  const isMafia = isMafiaRole(actualRole) && actualRole !== "godfather";
  els.policeResult.innerHTML = `
    <div class="police-card">
      <img src="${iconFor(name)}" alt="">
      <strong>${escapeHTML(name)}</strong>
      <span class="${isMafia ? "mark-o" : "mark-x"}">${isMafia ? "O" : "X"}</span>
      <p>${isMafia ? "마피아입니다." : "마피아가 아닙니다."}</p>
    </div>
  `;
}

function renderNewspaperReveal(mode) {
  const shouldPublish = mode === "reporterNews" && state.reporterTarget;
  els.newspaperReveal.classList.toggle("is-hidden", !shouldPublish);
  if (!shouldPublish) {
    els.newspaperReveal.innerHTML = "";
    if (state.phase !== "mafia" && state.phase !== "citizen") els.sceneMessage.hidden = false;
    if (mode === "reporterNews") renderPlainMessage("오늘은 발행된 기사가 없습니다.");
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
      <img class="newspaper-frame" src="./assets/newspaper-template.webp" alt="">
      <img class="newspaper-portrait" src="${iconFor(name)}" alt="">
      <strong>${escapeHTML(headline)}</strong>
    </div>
  `;
}

function reporterHeadline(name, roleKey) {
  return {
    mafia: `${name}, 마피아로 밝혀져 충격!`,
    godfather: `${name}, 마피아 대부로 밝혀져 충격!`,
    police: `${name}, 정의로운 경찰로 밝혀져!`,
    doctor: `${name}, 생명을 살리는 의사로 밝혀져!`,
    reporter: `${name}, 특종을 쫓는 기자로 밝혀져!`,
    bodyguard: `${name}, 시민을 지키는 경호원으로 밝혀져!`,
    roleblocker: `${name}, 밤의 방해꾼으로 밝혀져!`,
    citizen: `${name}, 무고한 시민으로 밝혀져!`
  }[roleKey] || `${name}, 무고한 시민으로 밝혀져!`;
}

function getWinner() {
  return GameRules.winner(state.students, state.roles, state.dead);
}

function finishGame(winner) {
  state.pendingVictory = "";
  renderPlayers("");
  renderPoliceResult();
  els.roleShowcase.classList.add("is-hidden");
  els.newspaperReveal.classList.add("is-hidden");
  stopAllAudio();
  state.endScreen = "team";
  setStage(winner, "");
  updateEndNavigation();
  saveState();
}

// `auto` is the timer running out: it moves on without asking "아직 N명이…".
function nextStep(auto = false) {
  if (!state.sessionActive) return;
  document.querySelector("#toast").classList.add("is-hidden");
  if (state.phase === "mafia" || state.phase === "citizen") {
    if (state.endScreen === "team" && hasRoleScreen()) showEndScreen("roles");
    else resetSession();
    return;
  }
  if (!finishTabletWait(auto)) return;
  const mode = currentInteractiveMode();
  if (isTargetSelectionMode(mode) && !selectedTargetForMode(mode)) {
    notify("학생을 선택한 뒤 확인을 눌러 주세요.");
    return;
  }
  if (advanceNightReveal()) return;
  if (STEPS[state.stepIndex]?.mode === "voteCandidate") {
    if (state.voteResolved) {
      if (advanceVoteReveal()) return;
      if (state.pendingVictory) {
        finishGame(state.pendingVictory);
        return;
      }
      startNextRound();
      return;
    }
    if (nominationLive()) {
      const { done, total } = tabletNominationCount();
      if (!auto && done < total && !window.confirm(`아직 ${total - done}명이 지목하지 않았습니다. 지목을 마감하고 투표를 시작할까요?`)) return;
      closeTabletNomination();
      if (!state.selectedVoteCandidates.size) return;
    }
    if (!state.selectedVoteCandidates.size) {
      setStage("day", "투표 후보자를 한 명 이상 선택해 주세요.");
      renderPlayers("voteCandidate");
      return;
    }
    if (defenseLive()) {
      advanceDefense();
      return;
    }
    if (state.defenseOn && state.defense.round !== state.round) {
      startDefense();
      return;
    }
    openVote();
    return;
  }
  if (state.pendingVictory && STEPS[state.stepIndex + 1]?.mode !== "reporterNews") {
    finishGame(state.pendingVictory);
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
  state.bodyguardTarget = "";
  state.blockedName = "";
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
  state.policeTarget = "";
  state.reviewFloor = 0;
  state.defense = { round: 0, order: [], index: 0 };
  state.voteLocked = [];
  state.voteSeats = state.votesOut;
  state.voteRevote = null;
  pendingRevote = null;
  state.tablet.ballot = newTabletState().ballot;
  refreshSteps();
  renderStep();
}

function toggleViewMode() {
  state.viewMode = state.viewMode === "grid" ? "circle" : "grid";
  playerPage = 0;
  saveState();
  renderPlayers(currentInteractiveMode());
}

function prevStep() {
  if (!state.sessionActive) return;
  if (["mafia", "citizen"].includes(state.phase)) {
    if (state.endScreen === "roles") showEndScreen("team");
    return;
  }
  if (rewindDefense()) return;
  state.stepIndex = Math.max(state.reviewFloor, state.stepIndex - 1);
  renderStep();
}

function setMusicFile(phase, file) {
  if (!file) return;
  if (file.size > 25 * 1024 * 1024 || (file.type && !file.type.startsWith("audio/"))) { notify("25MB 이하의 오디오 파일을 선택해 주세요."); return; }
  if (state.music[phase]) URL.revokeObjectURL(state.music[phase]);
  state.music[phase] = URL.createObjectURL(file);
  state.musicNames[phase] = file.name;
  if (state.phase === phase) playMusic(phase);
  saveState();
}

function playMusic(phase) {
  if (isTeacherWindow || state.muted) { els.audioPlayer.pause(); return; }
  const src = state.music[phase] || AUDIO_ASSETS[phase];
  if (!src) return;
  if (state.currentMusic !== src) {
    els.audioPlayer.src = src;
    state.currentMusic = src;
  }
  els.audioPlayer.volume = state.musicVolume;
  els.audioPlayer.play().catch(() => {});
}

function toggleMusic() {
  setAudioSetting("muted", !state.muted);
}

// The button shows what is true now (소리 켜짐 / 꺼짐); pressed means the sound is on.
function renderSoundButton() {
  const button = document.querySelector("#soundButton");
  button.innerHTML = `${state.muted ? ICONS.soundOff : ICONS.soundOn}<span>${state.muted ? "소리 꺼짐" : "소리 켜짐"}</span>`;
  button.classList.toggle("is-off", state.muted);
}

function setAudioSetting(key, value) {
  if (key === "muted") state.muted = Boolean(value);
  else if (["musicVolume", "effectsVolume"].includes(key)) state[key] = Math.max(0, Math.min(1, Number(value) || 0));
  if (state.muted) stopAllAudio();
  else if (state.sessionActive && ["day", "night"].includes(state.phase)) playMusic(state.phase);
  renderSoundButton();
  saveState();
}

function stopAllAudio() {
  stopMusic();
  activeEffects.forEach((effect) => { effect.pause(); effect.currentTime = 0; });
  activeEffects.clear();
  if (cueContext) { cueContext.close().catch(() => {}); cueContext = null; }
}

function stopMusic() {
  els.audioPlayer.pause();
  els.audioPlayer.currentTime = 0;
}

function playEffect(src, key, volume = 1) {
  if (isTeacherWindow || state.muted || !src || state.lastEffectKey === key) return;
  state.lastEffectKey = key;
  const effect = new Audio(src);
  effect.volume = volume * state.effectsVolume;
  activeEffects.add(effect);
  effect.addEventListener("ended", () => activeEffects.delete(effect), { once: true });
  effect.play().catch(() => {});
}

function playDramaticCue(type, key) {
  if (isTeacherWindow || state.muted || state.lastEffectKey === key) return;
  state.lastEffectKey = key;
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;
  if (cueContext) cueContext.close().catch(() => {});
  const context = new AudioContext();
  cueContext = context;
  const now = context.currentTime;
  const gain = context.createGain();
  gain.gain.value = state.effectsVolume;
  gain.connect(context.destination);
  setTimeout(() => { if (context.state !== "closed") context.close().catch(() => {}); if (cueContext === context) cueContext = null; }, 1200);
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

// ---- Tablet mode -------------------------------------------------------------
// The board stays the only owner of game state. Tablets get a per-student "view" (what to
// show now) through the encrypted relay, and send back claims, picks and ballots.

function newTabletState() {
  return {
    status: "off",
    roomCode: "",
    joinUrl: "",
    claims: Object.create(null),
    online: Object.create(null),
    acked: Object.create(null),
    notes: Object.create(null),
    night: { round: 0, open: false, picks: Object.create(null), confirmed: Object.create(null) },
    nominate: { round: 0, open: false, picks: Object.create(null), confirmed: Object.create(null) },
    ballot: { id: "", open: false, revealed: false, candidates: [], noKill: false, votes: Object.create(null) }
  };
}

function isTabletMode() {
  return state.playMode === "tablet";
}

function relayOrigin() {
  const configured = String(window.MAFIA_CONFIG?.relayOrigin || "").trim().replace(/\/+$/, "");
  if (/^https?:\/\/[^/]+$/.test(configured)) return configured;
  return /^https?:$/.test(window.location.protocol) ? window.location.origin : "";
}

function setPlayMode(mode) {
  if (!canEditSetup()) return;
  state.playMode = mode === "tablet" ? "tablet" : "board";
  if (isTabletMode()) startTabletRoom();
  else stopTabletRoom();
  syncActiveStudents();
  resetGameplayState();
  refreshSteps();
  saveState();
  renderSetup();
}

function loadTabletRoom(origin) {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(TABLET_ROOM_STORAGE) || "null"); } catch {}
  const usable = saved && saved.origin === origin && /^[1-9][0-9]{4}$/.test(saved.room || "")
    && /^[A-Za-z0-9_-]{22}$/.test(saved.key || "") && typeof saved.token === "string" && Number(saved.expires) > Date.now();
  return usable ? saved : null;
}

function startTabletRoom() {
  if (isTeacherWindow || tabletHost) return;
  const origin = relayOrigin();
  if (!origin || !window.TabletNet || !window.crypto?.subtle) {
    state.tablet.status = "unconfigured";
    return;
  }
  // The room outlives a reload or a closed board, so seated tablets do not have to rejoin.
  tabletRoom = loadTabletRoom(origin) || {
    origin,
    room: TabletNet.roomNumber(),
    key: TabletNet.newKey(),
    token: TabletNet.randomId(),
    claims: {},
    students: [],
    expires: Date.now() + TABLET_ROOM_LIFETIME
  };
  if (usesTypedNames()) syncActiveStudents();
  state.tablet.claims = Object.create(null);
  Object.entries(tabletRoom.claims || {}).forEach(([name, peer]) => {
    if (state.students.includes(name) && typeof peer === "string") state.tablet.claims[name] = peer;
  });
  state.tablet.roomCode = tabletRoom.room;
  state.tablet.joinUrl = TabletNet.joinUrl(origin, tabletRoom.room, tabletRoom.key);
  state.tablet.status = "connecting";
  storeTabletRoom();
  let host = null;
  host = TabletNet.createHost({
    origin,
    room: tabletRoom.room,
    key: tabletRoom.key,
    token: tabletRoom.token,
    onStatus(status) {
      // The first status arrives before createHost returns; later ones from a replaced room are ignored.
      if (host && tabletHost !== host) return;
      if (status === "taken") { moveToNewTabletRoom(); return; }
      state.tablet.status = hasOwn(TABLET_STATUS_LABELS, status) ? status : "offline";
      if (status === "online") {
        tabletRoomTries = 0;
        tabletRoom.expires = Date.now() + TABLET_ROOM_LIFETIME;
        storeTabletRoom();
      }
      tabletViewCache.clear();
      if (status !== "online") tabletPeersOnline.clear();
      updateTabletOnline();
      saveState();
    },
    onPeer: handleTabletPeer,
    onMessage: handleTabletMessage
  });
  tabletHost = host;
}

// Another board already uses this room number: take a new one. Seats are kept for the new room.
function moveToNewTabletRoom() {
  const claims = { ...state.tablet.claims };
  tabletHost?.close();
  tabletHost = null;
  tabletRoom = null;
  try { localStorage.removeItem(TABLET_ROOM_STORAGE); } catch {}
  tabletRoomTries += 1;
  if (tabletRoomTries > 5) {
    state.tablet.status = "offline";
    saveState();
    return;
  }
  const typed = [...state.students];
  startTabletRoom();
  if (tabletRoom && usesTypedNames()) {
    tabletRoom.students = typed;
    state.students = typed;
  }
  state.tablet.claims = Object.assign(Object.create(null), claims);
  storeTabletRoom();
  saveState();
}

// Closes the connection only. The room stays stored, so switching back gets the same number,
// seats and typed names, and the tablets reconnect on their own.
function stopTabletRoom() {
  tabletHost?.close();
  tabletHost = null;
  tabletRoom = null;
  tabletQrOpen = false;
  tabletPeersOnline.clear();
  tabletViewCache.clear();
  tabletLobbyErrors.clear();
  state.tablet = newTabletState();
}

function setJoinMode(mode) {
  if (!canEditSetup()) return;
  const next = mode === "roster" ? "roster" : "type";
  if (state.joinMode === next) return;
  state.joinMode = next;
  syncActiveStudents();
  tabletViewCache.clear();
  resetGameplayState();
  refreshSteps();
  saveState();
  renderSetup();
}

function storeTabletRoom() {
  if (!tabletRoom) return;
  tabletRoom.claims = { ...state.tablet.claims };
  try { localStorage.setItem(TABLET_ROOM_STORAGE, JSON.stringify(tabletRoom)); } catch {}
}

function tabletNameOf(peer) {
  return state.students.find((name) => own(state.tablet.claims, name) === peer) || "";
}

function updateTabletOnline() {
  state.tablet.online = Object.create(null);
  state.students.forEach((name) => {
    if (tabletPeersOnline.has(own(state.tablet.claims, name))) state.tablet.online[name] = true;
  });
}

function handleTabletPeer(peer, online) {
  if (online) tabletPeersOnline.add(peer);
  else {
    tabletPeersOnline.delete(peer);
    tabletViewCache.delete(peer);
    tabletLobbyErrors.delete(peer);
  }
  updateTabletOnline();
  saveState();
}

function handleTabletMessage(peer, message) {
  tabletPeersOnline.add(peer);
  const name = tabletNameOf(peer);
  if (message.t === "hello") tabletViewCache.delete(peer);
  if (message.t === "claim") claimTablet(peer, message.name, message.gender);
  if (message.t === "join") joinTyped(peer, message.name, message.gender);
  if (message.t === "unclaim" && name && !state.sessionActive) {
    if (usesTypedNames()) removeStudent(name);
    else releaseTablet(name);
  }
  if (message.t === "ack" && name && state.sessionActive) state.tablet.acked[name] = true;
  if (message.t === "pick" && name) tabletPick(name, message.target, message.confirm === true);
  if (message.t === "nominate" && name) tabletNominate(name, message.target, message.confirm === true);
  if (message.t === "vote" && name) tabletVote(name, message.target);
  if (message.t === "declare" && name) declareRole(name, message.role);
  if (message.t === "defenseDone" && name) advanceDefense(name);
  updateTabletOnline();
  saveState();
}

function claimTablet(peer, name, gender) {
  tabletViewCache.delete(peer);
  if (typeof name !== "string" || !state.students.includes(name)) {
    tabletLobbyErrors.set(peer, "명단에 없는 이름이에요.");
    return;
  }
  const owner = own(state.tablet.claims, name);
  if (owner && owner !== peer) {
    tabletLobbyErrors.set(peer, "이미 다른 태블릿이 고른 이름이에요. 선생님께 말해 주세요.");
    return;
  }
  const current = tabletNameOf(peer);
  if (current && current !== name) {
    if (state.sessionActive) return;
    delete state.tablet.claims[current];
  }
  state.tablet.claims[name] = peer;
  // Before the game the student says which character they are; during it the art stays put.
  if (!state.sessionActive && ["male", "female"].includes(gender) && state.genders[name] !== gender) {
    state.genders[name] = gender;
    state.iconIndexes[name] = randomIconIndex();
  }
  tabletLobbyErrors.delete(peer);
  storeTabletRoom();
}

function cleanTypedName(text) {
  return String(text || "").normalize("NFC").replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, TYPED_NAME_LIMIT);
}

// A student typed their own name. Before the game this adds them; during it they can only
// take back a name that is already in the game (for example after changing tablets).
function joinTyped(peer, typed, gender) {
  tabletViewCache.delete(peer);
  const fail = (message) => { tabletLobbyErrors.set(peer, message); };
  if (!usesTypedNames()) { fail("선생님이 명단에서 고르는 방식으로 바꿨어요."); return; }
  const name = cleanTypedName(typed);
  if (!name) { fail("이름을 입력해 주세요."); return; }
  const owner = own(state.tablet.claims, name);
  const current = tabletNameOf(peer);
  if (owner && owner !== peer && state.sessionActive) { fail(`‘${name}’ 자리에 다른 태블릿이 연결되어 있어요. 선생님께 교사용 창의 태블릿 탭에서 ‘연결 끊기’를 눌러 달라고 말해 주세요.`); return; }
  if (owner && owner !== peer) { fail(`‘${name}’ 이름으로 이미 들어온 친구가 있어요. 번호를 붙여 주세요. (예: ${name}2)`); return; }
  const pickedGender = ["male", "female"].includes(gender) ? gender : "";
  if (state.sessionActive) {
    if (current) return;
    if (!state.students.includes(name)) { fail("게임이 이미 시작했어요. 이번 판이 끝나면 들어올 수 있어요."); return; }
    state.tablet.claims[name] = peer;
  } else {
    const names = state.students.filter((other) => other !== current);
    if (current && current !== name) delete state.tablet.claims[current];
    if (!names.includes(name)) {
      if (names.length >= 60) { fail("한 게임에는 60명까지 들어올 수 있어요."); return; }
      names.push(name);
      state.iconIndexes[name] = randomIconIndex();
    }
    if (pickedGender) state.genders[name] = pickedGender;
    if (names.join("\n") !== state.students.join("\n")) state.rolesDealt = false;
    setStudents(names);
    ensureStudentState();
    state.tablet.claims[name] = peer;
  }
  tabletLobbyErrors.delete(peer);
  storeTabletRoom();
}

// Takes a typed name out of the game before it starts (the student left or mistyped).
function removeStudent(name) {
  if (state.sessionActive || !state.students.includes(name)) return;
  const peer = own(state.tablet.claims, name);
  delete state.tablet.claims[name];
  if (peer) tabletViewCache.delete(peer);
  setStudents(state.students.filter((other) => other !== name));
  state.rolesDealt = false;
  ensureStudentState();
  updateTabletOnline();
  storeTabletRoom();
  saveState();
  renderSetup();
}

function releaseTablet(name) {
  const peer = own(state.tablet.claims, name);
  if (!peer) return;
  delete state.tablet.claims[name];
  tabletViewCache.delete(peer);
  updateTabletOnline();
  storeTabletRoom();
  saveState();
}

function tabletActionKey(name) {
  const role = state.roles[name];
  if (isMafiaRole(role)) return "mafiaTeam";
  return role !== "citizen" && hasOwn(TABLET_ACTIONS, role) ? role : "citizen";
}

function tabletTeam(key) {
  return alivePlayers().filter((name) => tabletActionKey(name) === key);
}

function tabletNightOptions(name) {
  const action = TABLET_ACTIONS[tabletActionKey(name)];
  return action.mode ? selectablePlayers(action.mode) : alivePlayers().filter((other) => other !== name);
}

function openTabletNight() {
  if (state.tablet.night.round === state.round) return;
  state.tablet.night = { round: state.round, open: true, picks: Object.create(null), confirmed: Object.create(null) };
}

function tabletPick(name, target, confirm) {
  const night = state.tablet.night;
  if (!night.open || !state.students.includes(name) || state.dead.has(name)) return;
  if (!tabletNightOptions(name).includes(target)) return;
  night.picks[name] = target;
  night.confirmed[name] = Boolean(confirm);
  saveState();
}

function closeTabletNight() {
  const night = state.tablet.night;
  if (!night.open) return;
  night.open = false;
  Object.entries(TABLET_ACTIONS).forEach(([key, action]) => {
    // The roleblocker's entry comes first, so a blocked student's pick counts for nothing below.
    const members = tabletTeam(key).filter((name) => name !== state.blockedName);
    if (action.field) state[action.field] = GameRules.pluralityPick(members, night.picks);
  });
  state.reporterPublished = false;
  state.nightResolved = false;
  // Every police student gets a note each night, also when there is nothing to report, so an
  // empty result never looks like a broken one.
  const target = state.policeTarget;
  tabletTeam("police").forEach((name) => {
    const note = name === state.blockedName ? { round: state.round, result: "blocked" }
      : !target ? { round: state.round, result: "none" }
        : { round: state.round, target, result: isMafiaRole(state.roles[target]) && state.roles[target] !== "godfather" ? "O" : "X" };
    state.tablet.notes[name] = [...(own(state.tablet.notes, name) || []), note];
  });
  state.reviewFloor = state.stepIndex + 1;
}

// What last night told this student. Everyone alive gets the same button for it, so holding it
// does not give the police away; only the police find something inside.
function tabletNightReport(name) {
  const note = (own(state.tablet.notes, name) || []).find((entry) => entry.round === state.round);
  return note || { round: state.round, result: "" };
}

function tabletNightCount() {
  const alive = alivePlayers();
  return { done: alive.filter((name) => own(state.tablet.night.confirmed, name)).length, total: alive.length };
}

function tabletAckCount() {
  return { done: state.students.filter((name) => own(state.tablet.acked, name)).length, total: state.students.length };
}

// Called before leaving a tablet step: the teacher may move on early, but is asked first.
function finishTabletWait(auto = false) {
  const mode = STEPS[state.stepIndex]?.mode;
  if (!isTabletMode() || !["roleCheck", "tabletNight"].includes(mode)) return true;
  if (mode === "tabletNight" && !state.tablet.night.open) return true;
  const { done, total } = mode === "roleCheck" ? tabletAckCount() : tabletNightCount();
  const question = mode === "roleCheck"
    ? `아직 ${total - done}명이 역할을 확인하지 않았습니다. 계속할까요?`
    : `아직 ${total - done}명이 선택하지 않았습니다. 밤을 마감할까요?`;
  if (!auto && done < total && !window.confirm(question)) return false;
  if (mode === "tabletNight") closeTabletNight();
  return true;
}

// Students nominate suspects on their tablets instead of the teacher tapping candidates.
function usesStudentNomination() {
  return isTabletMode() && state.candidateMode === "students";
}

function nominationLive() {
  return state.sessionActive && state.tablet.nominate.open && STEPS[state.stepIndex]?.mode === "voteCandidate" && !state.voteResolved;
}

function openTabletNomination() {
  if (!usesStudentNomination() || state.voteResolved || state.tablet.nominate.round === state.round) return;
  state.tablet.nominate = { round: state.round, open: true, picks: Object.create(null), confirmed: Object.create(null) };
  state.selectedVoteCandidates.clear();
}

function nominationOptions(name) {
  return alivePlayers().filter((other) => other !== name);
}

function confirmedNominations() {
  const { picks, confirmed } = state.tablet.nominate;
  const result = Object.create(null);
  alivePlayers().forEach((name) => {
    if (own(confirmed, name) && own(picks, name)) result[name] = picks[name];
  });
  return result;
}

function nominationCounts() {
  const counts = new Map();
  Object.values(confirmedNominations()).forEach((target) => counts.set(target, (counts.get(target) || 0) + 1));
  return counts;
}

function tabletNominationCount() {
  const alive = alivePlayers();
  return { done: alive.filter((name) => own(state.tablet.nominate.confirmed, name)).length, total: alive.length };
}

function nominationMessage() {
  if (!usesStudentNomination() || state.voteResolved || state.tablet.nominate.round !== state.round) return "";
  if (state.tablet.nominate.open) {
    const { done, total } = tabletNominationCount();
    return `각자 태블릿에서 마피아로 의심되는 친구를 지목하세요. (${done} / ${total}명)`;
  }
  return candidatesMessage() || "아무도 지목하지 않았습니다. 후보자를 직접 탭하세요.";
}

// Who the candidates are and what to press next, however they were chosen.
function candidatesMessage() {
  const candidates = [...state.selectedVoteCandidates];
  if (!candidates.length) return "";
  // Short, so it stays on one line above the faces.
  const hint = state.defenseOn && state.defense.round !== state.round ? "‘최후 변론’을 누르세요." : "‘투표 진행’을 누르세요.";
  return `후보 ${candidates.length}명: ${candidates.join(", ")} · ${hint}`;
}

function renderNominationStage() {
  if (isTeacherWindow || STEPS[state.stepIndex]?.mode !== "voteCandidate" || state.voteResolved) return;
  const message = nominationMessage();
  if (message) renderPlainMessage(message);
  renderPlayers("voteCandidate");
  updateNavigation();
}

// 최후 변론: before the vote each candidate speaks in turn. The board shows them full-body with
// the speaker lit; the speaker's tablet ("발언 끝") or the teacher's 다음 사람 passes the turn on.
function defenseLive() {
  return state.sessionActive && STEPS[state.stepIndex]?.mode === "voteCandidate" && !state.voteResolved
    && state.defense.round === state.round && state.defense.index < state.defense.order.length;
}

function startDefense() {
  const order = [...state.selectedVoteCandidates].filter((name) => !state.dead.has(name));
  state.defense = { round: state.round, order, index: 0 };
  if (!order.length) { openVote(); return; }
  renderStep();
}

function advanceDefense(from = "") {
  if (!defenseLive()) return;
  const { order, index } = state.defense;
  if (from && order[index] !== from) return;
  state.defense = { ...state.defense, index: index + 1 };
  renderStep();
  if (!defenseLive()) openVote();
}

// 이전 during 최후 변론: back one speaker, or from the first one back to the candidates.
function rewindDefense() {
  if (state.defense.round !== state.round || STEPS[state.stepIndex]?.mode !== "voteCandidate" || state.voteResolved || state.tablet.ballot.open) return false;
  const { index } = state.defense;
  state.defense = index > 0 ? { ...state.defense, index: Math.min(index, state.defense.order.length) - 1 } : { round: 0, order: [], index: 0 };
  renderStep();
  return true;
}

function bodyFor(name) {
  const gender = state.genders[name] === "female" ? "female" : "male";
  if (!state.iconIndexes[name]) iconFor(name);
  return `./assets/bodies/citizen-${gender}-${String(state.iconIndexes[name]).padStart(2, "0")}.webp`;
}

function renderDefenseStage() {
  if (isTeacherWindow || !els.defenseStage) return;
  const live = defenseLive();
  els.defenseStage.classList.toggle("is-hidden", !live);
  els.stage.classList.toggle("is-defense", live);
  if (!live) {
    els.defenseStage.innerHTML = "";
    return;
  }
  const { order, index } = state.defense;
  renderPlainMessage(`최후 변론 · ${order[index]} 학생 차례 (${index + 1} / ${order.length})`);
  els.defenseStage.style.setProperty("--count", order.length);
  els.defenseStage.innerHTML = order.map((name, i) => {
    const status = i === index ? "is-speaking" : i < index ? "is-done" : "is-waiting";
    return `<figure class="defense-person ${status}" data-name="${escapeHTML(name)}">
      <img src="${bodyFor(name)}" alt="">
      <figcaption><strong>${escapeHTML(name)}</strong>${roleTagHtml(name)}<small>${i === index ? "발언 중" : i < index ? "발언 끝" : "대기"}</small></figcaption>
    </figure>`;
  }).join("");
}

function tabletNominate(name, target, confirm) {
  if (!nominationLive() || !state.students.includes(name) || state.dead.has(name)) return;
  if (!nominationOptions(name).includes(target)) return;
  const nominate = state.tablet.nominate;
  nominate.picks[name] = target;
  nominate.confirmed[name] = Boolean(confirm);
  const { done, total } = tabletNominationCount();
  if (done >= total) closeTabletNomination();
  else renderNominationStage();
  saveState();
}

function closeTabletNomination() {
  const nominate = state.tablet.nominate;
  if (!nominate.open) return;
  nominate.open = false;
  state.selectedVoteCandidates.clear();
  GameRules.nominees(confirmedNominations(), 2 + state.votesOut, 4 + state.votesOut).forEach((name) => state.selectedVoteCandidates.add(name));
  renderNominationStage();
  saveState();
}

// Takes effect from the next vote: a ballot already open keeps the choices it was opened with.
function setNoKillVote(enabled) {
  const next = enabled === true || enabled === "true";
  if (state.noKillVote === next) return;
  state.noKillVote = next;
  saveState();
}

function switchHtml(action, on, label, className) {
  return `<button class="${className}" data-action="${action}" data-enabled="${!on}" role="switch" aria-checked="${on}">
      <i aria-hidden="true"></i><span>${label}</span><b>${on ? "켬" : "끔"}</b>
    </button>`;
}

function noKillSwitchHtml(className = "rule-switch") {
  return switchHtml("set-no-kill-vote", state.noKillVote, `‘${NO_KILL_LABEL}’ 선택지`, className);
}

function defenseSwitchHtml(className = "rule-switch") {
  return switchHtml("set-defense", state.defenseOn, "최후 변론", className);
}

// Speed mode: how many students one vote eliminates.
function votesOutHtml(className = "rule-seg") {
  return `<div class="${className}" role="radiogroup" aria-label="한 번 투표로 탈락하는 인원">
      <span>투표 탈락</span>
      ${[1, 2, 3].map((count) => `<button role="radio" aria-checked="${state.votesOut === count}" data-action="set-votes-out" data-count="${count}">${count}명${count > 1 ? "" : ""}</button>`).join("")}
    </div>`;
}

function timerLabel(seconds) {
  if (!seconds) return "끔";
  if (seconds < 60) return `${seconds}초`;
  return seconds % 60 ? `${Math.floor(seconds / 60)}분 ${seconds % 60}초` : `${seconds / 60}분`;
}

function timerSummary() {
  const on = TIMER_KINDS.filter(([key, , tabletOnly]) => state.timers[key] && (!tabletOnly || isTabletMode()));
  return on.length ? `타이머 ${on.map(([key, label]) => `${label.replace(/ \(.*\)/, "")} ${timerLabel(state.timers[key])}`).join(" · ")}` : "타이머 설정";
}

function rulesPanelHtml() {
  const tablet = isTabletMode();
  return `
    <section class="rule-config" aria-label="스피드 모드">
      <div>
        <strong>스피드 모드</strong>
        <small>한 번 투표로 표를 가장 많이 받은 학생을 2명이나 3명까지 함께 탈락시킵니다. 경계에서 동점이 나오면 동점인 학생끼리 다시 투표합니다. ‘${NO_KILL_LABEL}’보다 표가 적은 학생은 탈락하지 않습니다.</small>
      </div>
      ${votesOutHtml("rule-seg is-light")}
    </section>
    <section class="rule-config" aria-label="최후 변론">
      <div>
        <strong>최후 변론</strong>
        <small>투표 전에 후보가 한 명씩 전신 그림으로 나와 마지막 발언을 합니다. 발언을 마치면 그 학생의 태블릿이나 선생님의 ‘다음 사람’으로 차례를 넘깁니다.</small>
      </div>
      ${defenseSwitchHtml("rule-switch is-light")}
    </section>
    <section class="rule-config" aria-label="아무도 죽이지 말자">
      <div>
        <strong>‘${NO_KILL_LABEL}’ 선택지</strong>
        <small>켜면 투표에 ‘${NO_KILL_LABEL}’가 함께 나옵니다. 이 선택지가 가장 많은 표를 받으면 그날은 아무도 죽지 않고 밤으로 넘어갑니다.</small>
      </div>
      ${noKillSwitchHtml("rule-switch is-light")}
    </section>
    <section class="rule-config is-timers" aria-label="타이머">
      <div>
        <strong>타이머</strong>
        <small>정한 시간이 지나면 ‘다음’을 누른 것처럼 자동으로 넘어갑니다. 화면 위 시계를 누르면 잠시 멈춥니다.${tablet ? "" : " 지목·투표·밤 선택 타이머는 태블릿 모드에서만 쓰입니다."}</small>
      </div>
      <div class="timer-grid">
        ${TIMER_KINDS.map(([key, label, tabletOnly]) => `<label class="${tabletOnly && !tablet ? "is-off" : ""}"><span>${label}</span>
          <select data-timer="${key}" aria-label="${label} 타이머">${TIMER_CHOICES.map((seconds) => `<option value="${seconds}" ${state.timers[key] === seconds ? "selected" : ""}>${timerLabel(seconds)}</option>`).join("")}</select></label>`).join("")}
      </div>
    </section>
    <p class="rule-note">게임 중에 바꾸면 다음 단계부터 적용됩니다.</p>`;
}

function setVotesOut(count) {
  const next = Number(count);
  if (![1, 2, 3].includes(next) || state.votesOut === next) return;
  state.votesOut = next;
  saveState();
}

function setDefenseOn(enabled) {
  const next = enabled === true || enabled === "true";
  if (state.defenseOn === next) return;
  state.defenseOn = next;
  saveState();
}

function setTimer(kind, seconds) {
  const value = Number(seconds);
  if (!TIMER_KINDS.some(([key]) => key === kind) || !TIMER_CHOICES.includes(value)) return;
  state.timers = { ...state.timers, [kind]: value };
  saveState();
}

function setCandidateMode(mode) {
  const next = mode === "teacher" ? "teacher" : "students";
  if (state.candidateMode === next || nominationLive()) return;
  state.candidateMode = next;
  if (!isTeacherWindow && state.sessionActive && STEPS[state.stepIndex]?.mode === "voteCandidate" && !state.voteResolved) renderStep();
  saveState();
}

function openTabletBallot(candidates, noKill = false) {
  state.tablet.ballot = { id: Date.now().toString(36), open: true, revealed: false, candidates: [...candidates], noKill: Boolean(noKill), seats: state.voteSeats, votes: Object.create(null) };
  saveState();
}

// Everything a student may vote for on this ballot: the candidates, then "아무도 죽이지 말자" if offered.
function ballotChoices(ballot = state.tablet.ballot) {
  return ballot.noKill ? [...ballot.candidates, NO_KILL] : [...ballot.candidates];
}

function tabletBallotCount() {
  const voters = alivePlayers();
  return { done: voters.filter((name) => own(state.tablet.ballot.votes, name)).length, total: voters.length };
}

function tabletVote(name, target) {
  const ballot = state.tablet.ballot;
  if (!ballot.open || !state.students.includes(name) || state.dead.has(name) || own(ballot.votes, name)) return;
  if (!ballotChoices(ballot).includes(target)) return;
  ballot.votes[name] = target;
  const { done, total } = tabletBallotCount();
  if (done >= total) revealTabletBallot();
  else if (!els.voteModal.classList.contains("is-hidden")) renderVoteTally();
  saveState();
}

function revealTabletBallot() {
  const ballot = state.tablet.ballot;
  if (!ballot.open) return;
  ballot.open = false;
  ballot.revealed = true;
  const counts = new Map(ballotChoices(ballot).map((key) => [key, 0]));
  Object.values(ballot.votes).forEach((target) => {
    if (counts.has(target)) counts.set(target, counts.get(target) + 1);
  });
  state.votes = counts;
  if (!els.voteModal.classList.contains("is-hidden")) renderVoteTally();
  saveState();
}

// Everything one tablet may know right now. Nothing here may reveal another student's role
// or choice, except to teammates who would see it in the head-up version of the game.
function tabletViewFor(name) {
  const mode = STEPS[state.stepIndex]?.mode || "";
  const view = { t: "view", name, icon: iconFor(name), round: state.round, phase: state.phase === "day" ? "day" : "night", session: state.sessionActive, screen: "wait" };
  if (!state.sessionActive) return view;
  const roleKey = hasOwn(ROLES, state.roles[name]) ? state.roles[name] : "citizen";
  const roleInfo = ROLES[roleKey];
  const actionKey = tabletActionKey(name);
  view.role = {
    key: roleKey,
    label: roleInfo.label,
    team: roleInfo.team,
    description: roleInfo.description,
    art: ROLE_ART[roleKey][state.genders[name] || "male"],
    hint: TABLET_ACTIONS[actionKey].hint || ""
  };
  view.mates = actionKey === "citizen" ? [] : state.students
    .filter((other) => other !== name && tabletActionKey(other) === actionKey)
    .map((other) => ({ name: other, label: (ROLES[state.roles[other]] || ROLES.citizen).label }));
  view.notes = own(state.tablet.notes, name) || [];
  view.acked = Boolean(own(state.tablet.acked, name));
  if (state.phase === "mafia" || state.phase === "citizen") {
    view.screen = "end";
    view.end = {
      winner: state.phase,
      won: roleInfo.team === state.phase,
      roster: state.students.map((other) => {
        const info = ROLES[state.roles[other]] || ROLES.citizen;
        return { name: other, icon: actualIconFor(other), label: info.label, team: info.team, dead: state.dead.has(other) };
      })
    };
    return view;
  }
  if (mode === "roleCheck") {
    view.screen = "role";
    return view;
  }
  const alive = !state.dead.has(name);
  const night = state.tablet.night;
  if (alive && mode === "tabletNight" && night.open) {
    const mates = actionKey === "citizen" ? [] : tabletTeam(actionKey).filter((other) => other !== name);
    const valid = new Set(tabletNightOptions(name));
    view.screen = "night";
    view.night = {
      prompt: TABLET_ACTIONS[actionKey].prompt,
      // Every role is shown the same list (everyone still in the game, in roster order), so the
      // length of a neighbour's list or their own name in it gives nothing away. Choices this
      // role cannot make are marked for the tablet only, and look the same on screen.
      options: alivePlayers().map((other) => (valid.has(other) ? optionCard(other) : { ...optionCard(other), off: true })),
      pick: own(night.picks, name) || "",
      confirmed: Boolean(own(night.confirmed, name)),
      matePicks: mates.length ? mates.map((other) => ({ name: other, target: own(night.picks, other) || "" })).filter((entry) => entry.target) : null
    };
    return view;
  }
  const nominate = state.tablet.nominate;
  if (alive && nominationLive()) {
    view.screen = "nominate";
    view.nominate = {
      round: state.round,
      options: nominationOptions(name).map(optionCard),
      pick: own(nominate.picks, name) || "",
      confirmed: Boolean(own(nominate.confirmed, name))
    };
    return view;
  }
  const ballot = state.tablet.ballot;
  if (alive && ballot.open) {
    view.screen = "vote";
    view.vote = {
      id: ballot.id,
      candidates: ballot.candidates.map(optionCard),
      seats: ballot.seats || 1,
      // The key a "아무도 죽이지 말자" vote is sent with, or "" when this ballot does not offer it.
      noKill: ballot.noKill ? NO_KILL : "",
      pick: own(ballot.votes, name) || ""
    };
    return view;
  }
  if (defenseLive() && !state.publicDead.has(name)) {
    const { order, index } = state.defense;
    view.screen = "defense";
    view.defense = {
      speaker: order[index],
      mine: order[index] === name,
      step: index + 1,
      total: order.length,
      order: order.map((other, i) => ({ ...optionCard(other), status: i === index ? "speaking" : i < index ? "done" : "waiting" }))
    };
    return view;
  }
  view.screen = state.publicDead.has(name) ? "dead" : "board";
  const candidatesReady = mode === "voteCandidate" && !state.voteResolved && usesStudentNomination() && nominate.round === state.round && state.selectedVoteCandidates.size;
  const spared = mode === "voteCandidate" && state.voteResolved && state.voteOutcome?.noKill;
  view.message = candidatesReady
    ? `투표 후보: ${[...state.selectedVoteCandidates].join(", ")}. 최후 변론을 들어 보세요.`
    : spared ? "투표 결과, 오늘은 아무도 죽지 않았어요."
      : state.phase === "day" ? "함께 토론하며 마피아를 찾아보세요." : "밤이 깊었어요. 선생님의 진행을 기다려요.";
  // "나는 경찰이다": alive students may tell the class a role during the day. It can be a lie.
  if (view.screen === "board" && state.phase === "day") {
    const gender = state.genders[name] === "female" ? "female" : "male";
    view.declare = {
      current: own(state.declared, name) || "",
      options: declarableRoles().map((role) => ({ key: role, label: ROLES[role].label, icon: role === "citizen" ? neutralIconFor(name) : ROLES[role][gender] }))
    };
  }
  view.claims = state.students.filter((other) => publicRole(other)).map((other) => ({ ...optionCard(other), dead: state.publicDead.has(other) }));
  if (view.screen === "board" && night.round === state.round && !night.open && !state.voteResolved) view.report = tabletNightReport(name);
  return view;
}

// A student as other students see them: icon, and the role they are known or claim to have.
function optionCard(name) {
  const tag = publicRole(name);
  return tag ? { name, icon: iconFor(name), tag: tag.text, tagKind: tag.kind } : { name, icon: iconFor(name) };
}

function tabletLobbyMessage(peer) {
  if (usesTypedNames()) return { t: "lobby", mode: "type", limit: TYPED_NAME_LIMIT, session: state.sessionActive, error: tabletLobbyErrors.get(peer) || "" };
  return {
    t: "lobby",
    mode: "pick",
    session: state.sessionActive,
    names: state.students.map((name) => ({ name, icon: neutralIconFor(name), taken: Boolean(own(state.tablet.claims, name)) })),
    error: tabletLobbyErrors.get(peer) || ""
  };
}

// Timer (board window only). Each timed part of the game gets one countdown; when it runs out
// the game moves on as if the teacher pressed 다음, without the "아직 N명이…" questions.
// Pressing the clock on the board pauses it. Nothing about it is saved: a reload starts over.
let timerRun = null;
let timerStamp = 0;

function timerSegment() {
  if (!state.sessionActive || ["mafia", "citizen"].includes(state.phase)) return null;
  const step = STEPS[state.stepIndex];
  const mode = step?.mode || "";
  if (mode === "tabletNight" && state.tablet.night.open) return { kind: "night", key: `night:${state.round}` };
  if (mode === "voteCandidate" && !state.voteResolved) {
    if (state.tablet.ballot.open) return { kind: "vote", key: `vote:${state.tablet.ballot.id}` };
    if (defenseLive()) return { kind: "defense", key: `defense:${state.round}:${state.defense.index}` };
    if (nominationLive()) return { kind: "nominate", key: `nominate:${state.round}` };
    return null;
  }
  if (step?.phase === "day" && !mode) return { kind: "discuss", key: `discuss:${state.round}` };
  return null;
}

function timerLeft() {
  if (!timerRun) return 0;
  return Math.max(0, timerRun.paused ? timerRun.left : timerRun.endsAt - Date.now());
}

function tickTimer() {
  const segment = timerSegment();
  const kind = TIMER_KINDS.find(([key]) => key === segment?.kind);
  const seconds = kind && (!kind[2] || isTabletMode()) ? state.timers[kind[0]] || 0 : 0;
  if (!seconds) {
    if (timerRun) { timerRun = null; renderTimer(); syncTabletViews(); }
    return;
  }
  if (!timerRun || timerRun.key !== segment.key || timerRun.total !== seconds) {
    timerRun = { key: segment.key, kind: segment.kind, total: seconds, endsAt: Date.now() + seconds * 1000, left: seconds * 1000, paused: false, fired: false, stamp: ++timerStamp };
    syncTabletViews();
  }
  if (!timerRun.paused && !timerRun.fired && timerLeft() <= 0) {
    timerRun.fired = true;
    renderTimer();
    timerExpired(timerRun.kind);
    return;
  }
  renderTimer();
}

function timerExpired(kind) {
  // A dialog the teacher has open (명단, 설정) is left alone: the game waits for it.
  if (!els.studentModal.classList.contains("is-hidden")) return;
  if (kind === "defense") { advanceDefense(); return; }
  if (kind === "vote") { revealTabletBallot(); return; }
  nextStep(true);
}

function toggleTimerPause() {
  if (!timerRun || timerRun.fired) return;
  if (timerRun.paused) timerRun.endsAt = Date.now() + timerRun.left;
  else timerRun.left = timerLeft();
  timerRun.paused = !timerRun.paused;
  timerRun.stamp = ++timerStamp;
  renderTimer();
  syncTabletViews();
}

function extendTimer(seconds) {
  if (!timerRun || timerRun.fired) return;
  if (timerRun.paused) timerRun.left += seconds * 1000;
  else timerRun.endsAt += seconds * 1000;
  timerRun.stamp = ++timerStamp;
  renderTimer();
  syncTabletViews();
}

function clockText(ms) {
  const total = Math.ceil(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function renderTimer() {
  if (!els.timerPill) return;
  els.timerPill.classList.toggle("is-hidden", !timerRun);
  // Day discussion has nothing else in the middle of the board: the clock goes there, large.
  const big = Boolean(timerRun) && timerRun.kind === "discuss";
  els.stage.classList.toggle("has-big-timer", big);
  els.timerExtend?.classList.toggle("is-hidden", !big || timerRun.fired);
  if (!timerRun) return;
  const left = timerLeft();
  const label = TIMER_KINDS.find(([key]) => key === timerRun.kind)?.[1].replace(/ \(.*\)/, "") || "";
  els.timerPill.classList.toggle("is-paused", timerRun.paused);
  els.timerPill.classList.toggle("is-ending", !timerRun.paused && left <= 10000);
  // The icon shows what a touch does: pause while it runs, play while it is paused.
  els.timerPill.innerHTML = `<i class="timer-icon">${timerRun.paused ? ICONS.play : ICONS.pause}</i><span>${timerRun.paused ? "멈춤" : label}</span><b>${clockText(left)}</b>`;
  els.timerPill.setAttribute("aria-label", `${label} 남은 시간 ${clockText(left)}. ${timerRun.paused ? "누르면 다시 갑니다" : "누르면 멈춥니다"}`);
}

function tabletTimer() {
  if (!timerRun || timerRun.fired) return null;
  return { stamp: timerRun.stamp, ms: timerLeft(), paused: timerRun.paused, kind: TIMER_KINDS.find(([key]) => key === timerRun.kind)?.[1].replace(/ \(.*\)/, "") || "" };
}

function syncTabletViews() {
  if (isTeacherWindow || !tabletHost) return;
  const stale = Object.keys(state.tablet.claims).filter((name) => !state.students.includes(name));
  stale.forEach((name) => delete state.tablet.claims[name]);
  if (stale.length) storeTabletRoom();
  tabletPeersOnline.forEach((peer) => {
    const name = tabletNameOf(peer);
    const message = name ? tabletViewFor(name) : tabletLobbyMessage(peer);
    if (name && state.sessionActive) message.timer = tabletTimer();
    // The time left changes every moment; the tablet counts down itself, so only a new or
    // paused countdown (a new stamp) is worth sending again.
    const text = JSON.stringify({ ...message, timer: message.timer?.stamp || 0 });
    if (tabletViewCache.get(peer) === text) return;
    tabletViewCache.set(peer, text);
    tabletHost.send(peer, message);
  });
}

function renderTabletProgress() {
  if (isTeacherWindow || !els.tabletProgress) return;
  const mode = STEPS[state.stepIndex]?.mode;
  const show = isTabletMode() && state.sessionActive && !["mafia", "citizen"].includes(state.phase)
    && (mode === "roleCheck" || (mode === "tabletNight" && state.tablet.night.open));
  els.tabletProgress.classList.toggle("is-hidden", !show);
  if (!show) {
    els.tabletProgress.innerHTML = "";
    return;
  }
  const { done, total } = mode === "roleCheck" ? tabletAckCount() : tabletNightCount();
  const away = (mode === "roleCheck" ? state.students : alivePlayers()).filter((name) => !own(state.tablet.online, name)).length;
  els.tabletProgress.innerHTML = `
    <div class="tablet-count"><strong>${done}</strong><span>/ ${total}명</span></div>
    <p>${mode === "roleCheck" ? "역할 확인 완료" : "오늘 밤 선택 완료"}</p>
    <div class="tablet-meter" aria-hidden="true"><i style="width:${total ? Math.round((done / total) * 100) : 0}%"></i></div>
    ${done >= total
      ? '<p class="tablet-ready">모두 마쳤습니다. 다음을 눌러 주세요.</p>'
      : away ? `<small>태블릿 미접속 ${away}명 · ${mode === "roleCheck" ? "교사용 창에서 직업을 확인해 직접 알려 주세요." : "교사용 창에서 대신 입력할 수 있습니다."}</small>` : ""}
  `;
}

function tabletQrSvg(url) {
  if (tabletQr.url !== url) {
    let svg = "";
    try {
      const qr = qrcode(0, "M");
      qr.addData(url);
      qr.make();
      svg = qr.createSvgTag({ cellSize: 6, margin: 3, scalable: true, alt: "태블릿 참여 QR 코드" });
    } catch {}
    tabletQr = { url, svg };
  }
  return tabletQr.svg;
}

function seatState(name) {
  if (!own(state.tablet.claims, name)) return "none";
  return own(state.tablet.online, name) ? "on" : "away";
}

function tabletJoinStats() {
  const stats = { total: state.students.length, on: 0, away: 0 };
  state.students.forEach((name) => {
    const seat = seatState(name);
    if (seat === "on") stats.on += 1;
    if (seat === "away") stats.away += 1;
  });
  return stats;
}

// ok: everyone seated and online, warn: someone missing, bad: the room itself is not connected.
function tabletHealth(stats = tabletJoinStats()) {
  if (state.tablet.status !== "online") return "bad";
  return stats.on >= stats.total ? "ok" : "warn";
}

function shortJoinAddress() {
  const origin = relayOrigin();
  return origin ? `${origin.replace(/^https?:\/\//, "")}/play` : "";
}

function tabletStatusText(status) {
  return {
    online: "연결됨",
    connecting: "연결하는 중…",
    offline: "연결이 끊겼어요 · 다시 연결하는 중",
    busy: "중계 서버 오늘 사용량 초과 · 몇 분마다 다시 연결해요",
    replaced: "다른 창에서 이 방을 쓰고 있어요",
    unconfigured: "중계 서버 주소가 없어요",
    off: "꺼짐"
  }[status] || "";
}

function joinCardHtml(large = false) {
  const { status, roomCode, joinUrl } = state.tablet;
  if (status === "unconfigured") {
    return `<section class="join-card is-unconfigured">
      <p class="join-status" data-status="offline">${tabletStatusText(status)}</p>
      <p class="join-help">README의 ‘태블릿 모드 준비’를 따라 배포한 주소에서 게임을 열거나 config.js에 주소를 넣어 주세요.</p>
    </section>`;
  }
  const qr = joinUrl ? tabletQrSvg(joinUrl) : "";
  const qrBox = large
    ? `<div class="join-qr">${qr || "<span>준비 중</span>"}</div>`
    : `<button class="join-qr" data-action="toggle-tablet-qr" aria-label="QR 코드 크게 보기">${qr || "<span>준비 중</span>"}<small>눌러서 크게</small></button>`;
  return `<section class="join-card${large ? " is-large" : ""}">
    ${qrBox}
    <div class="join-text">
      <p class="join-step"><b>QR</b>을 찍거나 주소창에</p>
      <p class="join-address">${escapeHTML(shortJoinAddress())}</p>
      <p class="join-step">입력하고 <b>방 번호</b>를 넣어요</p>
      <p class="join-code" aria-label="방 번호 ${escapeHTML(roomCode)}">${[...(roomCode || "-----")].map((digit) => `<span>${escapeHTML(digit)}</span>`).join("")}</p>
      <p class="join-status" data-status="${escapeHTML(status)}">${tabletStatusText(status)}</p>
    </div>
  </section>`;
}

function seatGridHtml(withStatus, removable = false) {
  const dense = state.students.length > 16 ? " is-dense" : "";
  const labels = { on: "접속", away: "끊김", none: "미접속" };
  if (!state.students.length) {
    return `<div class="seat-empty">${ICONS.tablet}<p>학생이 태블릿에서 이름을 입력하면<br>여기에 나타나요</p></div>`;
  }
  return `<ul class="seat-grid${dense}">${state.students.map((name) => {
    const seat = withStatus ? seatState(name) : "plain";
    const label = withStatus ? `<small>${labels[seat]}</small>` : "";
    const inner = `<img src="${neutralIconFor(name)}" alt=""><span>${escapeHTML(name)}</span>${label}`;
    const title = `${escapeHTML(name)}${withStatus ? ` · ${labels[seat]}` : ""}`;
    return removable
      ? `<li class="seat is-${seat}"><button data-action="remove-seat" data-name="${escapeHTML(name)}" title="${title} · 눌러서 빼기">${inner}</button></li>`
      : `<li class="seat is-${seat}" title="${title}">${inner}</li>`;
  }).join("")}</ul>`;
}

function joinProgressHtml() {
  const stats = tabletJoinStats();
  const typed = usesTypedNames();
  const all = stats.total > 0 && stats.on >= stats.total;
  const percent = stats.total ? Math.round((stats.on / stats.total) * 100) : 0;
  const count = typed && stats.on >= stats.total
    ? `<b>${stats.on}</b><span>명 들어옴</span>`
    : `<b>${stats.on}</b><span>/ ${stats.total}명 들어옴</span>`;
  const note = !stats.total ? "QR이나 방 번호로 들어와 이름을 입력해요."
    : typed && stats.total < 4 ? "4명 이상 들어오면 시작할 수 있어요."
    : all ? (typed ? "더 들어올 학생이 없으면 게임을 시작하세요." : "모두 들어왔어요! 게임을 시작하세요.")
      : typed ? "아직 들어오지 않은 이름은 흐리게 보여요." : "이름을 고른 학생은 밝게 바뀌어요.";
  return `<div class="join-progress${all ? " is-all" : ""}">
    <p class="join-count">${count}${stats.away ? `<em>끊김 ${stats.away}</em>` : ""}</p>
    ${typed && stats.on >= stats.total ? "" : `<div class="join-meter" aria-hidden="true"><i style="width:${percent}%"></i></div>`}
    <p class="join-note">${note}</p>
  </div>`;
}

function roleChipsHtml(counts) {
  return ROLE_KEYS.filter((role) => role === "citizen" || isRoleEnabled(role))
    .filter((role) => (counts[role] || 0) > 0)
    .sort((a, b) => (ROLES[a].team === "mafia" ? 0 : 1) - (ROLES[b].team === "mafia" ? 0 : 1) || (a === "citizen") - (b === "citizen"))
    .map((role) => `<li class="team-${ROLES[role].team}">${ROLES[role].label} <b>${counts[role]}</b></li>`).join("");
}

// The board's first screen: how to play, who plays, the role mix and one start button.
function renderPrepRoom() {
  if (isTeacherWindow || !els.prepRoom) return;
  const tablet = isTabletMode();
  els.setupScreen.classList.toggle("is-tablet", tablet && state.students.length > 0);
  const modes = [
    ["board", ICONS.board, "전자칠판으로만", "칠판 하나로 진행 · 인터넷이 없어도 돼요"],
    ["tablet", ICONS.tablet, "태블릿으로 함께", "역할·밤 선택·투표를 각자 태블릿에서"]
  ].map(([mode, icon, label, help]) => `
    <button class="prep-mode" data-action="set-play-mode" data-mode="${mode}" aria-pressed="${state.playMode === mode}">
      ${icon}<span><strong>${label}</strong><small>${help}</small></span>
    </button>`).join("");
  let body;
  let foot = "";
  const typed = usesTypedNames();
  if (!state.students.length && !typed) {
    body = `<div class="prep-empty">
      <img src="./assets/chibi/citizen-female-01.webp" alt="">
      <h2>학생 명단을 먼저 등록하세요</h2>
      <p>한 줄에 한 명씩 이름을 넣으면 바로 시작할 수 있어요.</p>
      <button class="primary" data-action="open-student-modal">학생 명단 등록</button>
    </div>`;
  } else {
    const joinStyle = tablet ? `<div class="join-style" role="group" aria-label="학생이 들어오는 방법">
        <button data-action="set-join-mode" data-mode="type" aria-pressed="${typed}">이름 입력</button>
        <button data-action="set-join-mode" data-mode="roster" aria-pressed="${!typed}">명단에서 고르기</button>
      </div>` : "";
    const roster = `<section class="prep-roster" aria-label="참여 학생">
      <div class="prep-roster-head">
        ${tablet ? joinProgressHtml() : `<p class="join-count"><b>${state.students.length}</b><span>명 참여</span></p>`}
        ${joinStyle}
      </div>
      ${seatGridHtml(tablet, typed)}
    </section>`;
    body = tablet ? `<div class="prep-body is-tablet">${joinCardHtml()}${roster}</div>` : `<div class="prep-body">${roster}</div>`;
    const counts = state.rolesDealt ? dealtRoleCounts() : randomRolePlan();
    let problem = startProblem();
    const hint = state.rolesDealt
      ? tablet ? "나눠 둔 직업으로 시작해요." : "직업을 나눠 두었어요. 교사용 창에서 확인해 학생들에게 몰래 알려 주세요."
      : tablet ? "시작하면 직업을 무작위로 나눠 각자 태블릿에 보여줘요." : "시작하면 직업을 무작위로 나눠요. 교사용 창에서 확인해 알려 주세요.";
    const stats = tabletJoinStats();
    // While typed names are still arriving, "4명 이상" is progress, not an error.
    const waiting = typed && state.students.length < 4;
    if (waiting) problem = "";
    const sub = !tablet ? `학생 ${state.students.length}명`
      : state.tablet.status !== "online" ? tabletStatusText(state.tablet.status)
        : waiting ? "4명부터 시작할 수 있어요"
          : stats.on >= stats.total ? (typed ? `${stats.on}명 들어옴` : "모두 들어왔어요") : `${stats.on} / ${stats.total}명 접속`;
    foot = `<footer class="prep-foot">
      <div class="prep-roles">
        <p class="prep-label">직업</p>
        <ul class="role-chips">${roleChipsHtml(counts)}</ul>
        <p class="prep-hint">${hint}
          <button class="link-button" data-action="open-role-settings">직업 설정</button>
          <button class="link-button" data-action="random-roles">${state.rolesDealt ? "다시 섞기" : "지금 나누기"}</button>
        </p>
        <p class="prep-label">규칙</p>
        <div class="prep-rule">
          ${votesOutHtml()}
          ${defenseSwitchHtml()}
          ${noKillSwitchHtml()}
          <button class="link-button" data-action="open-rule-settings">${escapeHTML(timerSummary())}</button>
        </div>
        ${problem ? `<p class="prep-problem" role="alert">${escapeHTML(problem)}</p>` : ""}
      </div>
      <button class="primary prep-start${tablet && stats.total && stats.on >= stats.total && !problem ? " is-ready" : ""}${tablet && !stats.on ? " is-idle" : ""}" data-action="start-game" ${problem || waiting || !state.students.length ? "disabled" : ""}>
        ${ICONS.play}<span><strong>게임 시작</strong><small>${escapeHTML(sub)}</small></span>
      </button>
    </footer>`;
  }
  const html = `<div class="prep-card">
    <header class="prep-head">
      <div class="prep-modes" role="group" aria-label="진행 방식">${modes}</div>
      ${state.students.length || typed ? `<button class="ghost prep-roster-edit" data-action="open-student-modal">${ICONS.users}명단 편집</button>` : ""}
    </header>
    ${body}
    ${foot}
  </div>`;
  if (html === prepHtml) return;
  prepHtml = html;
  els.prepRoom.innerHTML = html;
}

// During the game the room badge in the top bar opens this: a big QR and who is connected.
function renderTabletLobby() {
  if (isTeacherWindow || !els.tabletLobby) return;
  const tablet = isTabletMode();
  const stats = tabletJoinStats();
  els.tabletQrButton.classList.toggle("is-hidden", !tablet || !state.sessionActive);
  els.tabletQrButton.setAttribute("aria-pressed", String(tabletQrOpen));
  if (tablet) {
    els.tabletQrButton.innerHTML = `<i class="health-dot is-${tabletHealth(stats)}"></i>${ICONS.tablet}<b>${escapeHTML(state.tablet.roomCode || "")}</b><span>${stats.on}/${stats.total}</span>`;
    els.tabletQrButton.setAttribute("aria-label", `태블릿 방 ${state.tablet.roomCode || ""}, ${stats.total}명 중 ${stats.on}명 접속. 누르면 QR과 접속 현황`);
  }
  const show = tablet && tabletQrOpen && state.tablet.status !== "unconfigured";
  els.tabletLobby.classList.toggle("is-hidden", !show);
  if (!show) {
    els.tabletLobby.innerHTML = "";
    return;
  }
  els.tabletLobby.innerHTML = `
    <div class="lobby-card">
      ${joinCardHtml(true)}
      <section class="prep-roster" aria-label="태블릿 접속 현황">
        ${joinProgressHtml()}
        ${seatGridHtml(true)}
      </section>
      <button class="primary lobby-close" data-action="toggle-tablet-qr">닫기</button>
    </div>`;
}

function renderTeacherTabletChip() {
  const chip = els.teacherTabletChip;
  if (!chip) return;
  const show = isTeacherWindow && isTabletMode();
  chip.classList.toggle("is-hidden", !show);
  if (!show) return;
  const stats = tabletJoinStats();
  const mode = STEPS[state.stepIndex]?.mode;
  let progress = "";
  if (state.sessionActive && mode === "roleCheck") {
    const { done, total } = tabletAckCount();
    progress = ` · 역할 확인 ${done}/${total}`;
  } else if (state.sessionActive && mode === "tabletNight" && state.tablet.night.open) {
    const { done, total } = tabletNightCount();
    progress = ` · 밤 선택 ${done}/${total}`;
  } else if (nominationLive()) {
    const { done, total } = tabletNominationCount();
    progress = ` · 지목 ${done}/${total}`;
  } else if (state.sessionActive && state.tablet.ballot.open) {
    const { done, total } = tabletBallotCount();
    progress = ` · 투표 ${done}/${total}`;
  }
  chip.innerHTML = `<i class="health-dot is-${tabletHealth(stats)}"></i>방 <b>${escapeHTML(state.tablet.roomCode || "-")}</b> · 접속 ${stats.on}/${stats.total}${stats.away ? ` · 끊김 ${stats.away}` : ""}${progress}`;
}

function renderTabletPanel() {
  const tablet = state.tablet;
  const modeButtons = [
    ["board", "전자칠판으로만", "학생들이 고개를 들고 전자칠판에서 대상을 고릅니다."],
    ["tablet", "태블릿으로 함께", "역할 확인, 밤 선택, 투표를 각자 태블릿에서 비밀로 합니다."]
  ].map(([mode, label, help]) => `
    <button class="play-mode${state.playMode === mode ? " active" : ""}" data-action="set-play-mode" data-mode="${mode}" aria-pressed="${state.playMode === mode}" ${state.sessionActive ? "disabled" : ""}>
      <strong>${label}</strong><small>${help}</small>
    </button>`).join("");
  // Disabled buttons say why, so the teacher is not left guessing.
  const locked = state.sessionActive ? '<p class="setting-lock">게임 중에는 진행 방식과 접속 방법을 바꿀 수 없어요. 게임을 끝낸 뒤 바꿔 주세요.</p>' : "";
  if (!isTabletMode()) return `${locked}<div class="play-mode-row">${modeButtons}</div>`;
  const joinButtons = [
    ["type", "학생이 이름 입력", "명단 없이 바로 시작합니다. 들어온 학생이 곧 명단이 됩니다."],
    ["roster", "명단에서 고르기", "미리 등록한 명단에서 자기 이름을 고릅니다."]
  ].map(([mode, label, help]) => `
    <button class="play-mode${state.joinMode === mode ? " active" : ""}" data-action="set-join-mode" data-mode="${mode}" aria-pressed="${state.joinMode === mode}" ${state.sessionActive ? "disabled" : ""}>
      <strong>${label}</strong><small>${help}</small>
    </button>`).join("");
  const candidateButtons = [
    ["students", "학생이 지목", "토론 뒤 각자 태블릿에서 한 명씩 지목합니다. 많이 지목된 학생이 후보가 됩니다 (보통 3명, 스피드 모드는 더 많이, 동점 포함)."],
    ["teacher", "선생님이 고르기", "토론을 들은 뒤 칠판에서 후보를 직접 누릅니다."]
  ].map(([mode, label, help]) => `
    <button class="play-mode${state.candidateMode === mode ? " active" : ""}" data-action="set-candidate-mode" data-mode="${mode}" aria-pressed="${state.candidateMode === mode}" ${nominationLive() ? "disabled" : ""}>
      <strong>${label}</strong><small>${help}</small>
    </button>`).join("");
  const mode = STEPS[state.stepIndex]?.mode;
  const nightOpen = state.sessionActive && mode === "tabletNight" && tablet.night.open;
  const nominateOpen = nominationLive();
  const ballotOpen = state.sessionActive && tablet.ballot.open;
  const options = (names) => names.map((other) => `<option value="${escapeHTML(other)}">${escapeHTML(voteLabel(other))}</option>`).join("");
  const hidden = boardSecretsHidden();
  const rows = state.students.map((name) => {
    const claimed = own(tablet.claims, name);
    const online = own(tablet.online, name);
    const dead = state.dead.has(name);
    let progress = "";
    let proxy = "";
    if (!state.sessionActive) progress = claimed ? "준비" : "";
    else if (dead) progress = "탈락";
    else if (mode === "roleCheck") progress = own(tablet.acked, name) ? "역할 확인" : "확인 전";
    else if (nightOpen) {
      const pick = own(tablet.night.picks, name);
      const confirmed = own(tablet.night.confirmed, name);
      progress = confirmed ? `선택 완료 → ${pick}` : pick ? `고르는 중 → ${pick}` : "선택 전";
      // Who can be picked differs by role, so the list itself would give a role away.
      if (!confirmed) proxy = hidden ? '<span class="proxy-locked">직업 보기 후</span>' : `<select data-proxy="pick" data-name="${escapeHTML(name)}" aria-label="${escapeHTML(name)} 대신 선택"><option value="">대신 선택</option>${options(tabletNightOptions(name))}</select>`;
    } else if (nominateOpen) {
      const pick = own(tablet.nominate.picks, name);
      const confirmed = own(tablet.nominate.confirmed, name);
      progress = confirmed ? `지목 → ${pick}` : pick ? `고르는 중 → ${pick}` : "지목 전";
      if (!confirmed) proxy = `<select data-proxy="nominate" data-name="${escapeHTML(name)}" aria-label="${escapeHTML(name)} 대신 지목"><option value="">대신 지목</option>${options(nominationOptions(name))}</select>`;
    } else if (ballotOpen) {
      const vote = own(tablet.ballot.votes, name);
      progress = vote ? `투표 → ${voteLabel(vote)}` : "투표 전";
      if (!vote) proxy = `<select data-proxy="vote" data-name="${escapeHTML(name)}" aria-label="${escapeHTML(name)} 대신 투표"><option value="">대신 투표</option>${options(ballotChoices(tablet.ballot))}</select>`;
    }
    const seat = claimed ? online ? "접속" : "끊김" : "미접속";
    if (hidden) progress = progress.replace(/\s*→.*$/, "");
    return `<tr class="${dead ? "is-dead" : ""}">
      <th scope="row">${escapeHTML(name)}</th>
      <td>${hidden ? '<span class="role-masked">•••</span>' : (ROLES[state.roles[name]] || ROLES.citizen).label}</td>
      <td><span class="tablet-dot ${claimed ? online ? "on" : "away" : ""}"></span>${seat}</td>
      <td>${escapeHTML(progress)}</td>
      <td>${proxy}</td>
      <td>${usesTypedNames() && !state.sessionActive
        ? `<button data-action="remove-student" data-name="${escapeHTML(name)}" aria-label="${escapeHTML(name)} 명단에서 빼기">빼기</button>`
        : claimed ? `<button data-action="release-tablet" data-name="${escapeHTML(name)}" aria-label="${escapeHTML(name)} 태블릿 연결 해제">연결 끊기</button>` : ""}</td>
    </tr>`;
  }).join("");
  const { on: online, away } = tabletJoinStats();
  return `
    ${locked}
    <div class="play-mode-row">${modeButtons}</div>
    <p class="setting-label">학생이 들어오는 방법</p>
    <div class="play-mode-row">${joinButtons}</div>
    <p class="setting-label">투표 후보 정하기</p>
    <div class="play-mode-row">${candidateButtons}</div>
    <div class="tablet-status-row">
      <span class="tablet-dot ${tablet.status === "online" ? "on" : "away"}"></span>
      <strong>중계 서버 ${TABLET_STATUS_LABELS[tablet.status] || ""}</strong>
      ${tablet.roomCode ? `<span class="tablet-room">방 번호 <b>${escapeHTML(tablet.roomCode)}</b></span><span>주소 ${escapeHTML(shortJoinAddress())}</span>` : ""}
      <span>접속 ${online} / ${state.students.length}명${away ? ` · 끊김 ${away}명` : ""}</span>
      ${tablet.joinUrl ? '<button data-action="copy-join-link">참여 링크 복사</button>' : ""}
    </div>
    <p class="tablet-help">${tablet.status === "unconfigured"
      ? "config.js에 중계 서버 주소를 넣거나 배포한 주소에서 게임을 열어야 태블릿을 연결할 수 있습니다."
      : tablet.status === "busy"
        ? "중계 서버(Cloudflare 무료 플랜)가 오늘 쓸 수 있는 요청 수를 다 썼습니다. 한도는 매일 오전 9시에 초기화되며, 그 전까지는 몇 분마다 자동으로 다시 연결해 봅니다. 지금 바로 진행하려면 진행 방식을 ‘전자칠판으로만’으로 바꾸세요."
      : usesTypedNames()
        ? "학생은 칠판의 QR을 찍거나, 주소창에 위 주소를 넣고 방 번호를 입력한 뒤 자기 이름을 씁니다. 잘못 들어온 이름은 ‘빼기’로 지웁니다. 태블릿이 없는 학생은 명단 편집으로 넣고, 밤·지목·투표 때 여기서 대신 선택할 수 있습니다."
        : "학생은 칠판의 QR을 찍거나, 주소창에 위 주소를 넣고 방 번호를 입력한 뒤 명단에서 자기 이름을 고릅니다. 이름을 잘못 고른 학생은 ‘연결 끊기’를 누른 뒤 다시 고르게 하세요. 태블릿이 없는 학생은 밤·지목·투표 때 여기서 대신 선택할 수 있습니다."}</p>
    <div class="tablet-table-wrap">
      <table class="tablet-table">
        <thead><tr><th scope="col">이름</th><th scope="col">직업</th><th scope="col">태블릿</th><th scope="col">진행</th><th scope="col">대신 입력</th><th scope="col">관리</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

function copyJoinLink() {
  const url = state.tablet.joinUrl;
  if (!url) return;
  const fallback = () => window.prompt("참여 링크를 복사해 학생들에게 보내 주세요.", url);
  if (!navigator.clipboard) { fallback(); return; }
  navigator.clipboard.writeText(url).then(() => notify("참여 링크를 복사했습니다. 학급 게시판 등에 붙여넣을 수 있습니다."), fallback);
}

let gestureStart = null;

function isModalOpen() {
  return !els.voteModal.classList.contains("is-hidden")
    || !els.studentModal.classList.contains("is-hidden")
    || !els.teacherModal.classList.contains("is-hidden");
}

function shouldIgnoreStageGesture(target) {
  return Boolean(target.closest("a, button, input, select, textarea, label, .hud, .bottom-bar, .modal, .player-token, .target-preview, .police-card, .newspaper-reveal, .graveyard"));
}

function handleStagePointerDown(event) {
  if (!event.isPrimary || event.button !== 0) return;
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
  if (actionTarget.disabled) return;
  if (action === "toggle-board-secrets") { toggleBoardSecrets(); return; }
  if (action === "teacher-tab") {
    teacherTab = actionTarget.dataset.tab;
    renderTeacherGuide();
    return;
  }
  if (action === "teacher-page") { teacherPage += Number(actionTarget.dataset.delta); renderTeacherGuide(); return; }
  if (action === "player-page") {
    const mode = currentInteractiveMode();
    const pageSize = playerPageSize(mode);
    playerPage += Number(actionTarget.dataset.delta);
    if (isTargetSelectionMode(mode) && state.focusedPlayerIndex >= 0) state.focusedPlayerIndex = playerPage * pageSize;
    renderPoliceResult();
    renderPlayers(mode);
    return;
  }
  if (action === "fullscreen") {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.().catch(() => notify("이 브라우저에서는 전체 화면을 사용할 수 없습니다."));
    return;
  }
  if (action === "revote") {
    if (!pendingRevote) return;
    const { tied } = pendingRevote;
    state.selectedVoteCandidates = new Set(tied.filter((key) => key !== NO_KILL));
    startVote({ ...pendingRevote, noKill: tied.includes(NO_KILL) });
    return;
  }
  if (action === "copy-join-link") { copyJoinLink(); return; }
  if (action === "start-game" && !confirmTabletStart()) return;
  if (action === "role-step") {
    const role = actionTarget.dataset.role;
    const value = (Number(state.roleCounts[role] ?? ROLES[role]?.defaultCount) || 0) + Number(actionTarget.dataset.delta);
    if (teacherCommand("role-count", { role, value: String(value) })) return;
    setRoleCount(role, value);
    renderTeacherGuide();
    return;
  }
  if (action === "release-tablet" && state.sessionActive && !window.confirm(`${actionTarget.dataset.name} 학생의 태블릿 연결을 끊을까요? 그 태블릿에서 이름을 다시 골라야 해요.`)) return;
  if (action === "open-role-settings") { teacherTab = "roles"; openTeacherGuide(); return; }
  if (action === "open-rule-settings") { teacherTab = "rules"; openTeacherGuide(); return; }
  const remoteActions = ["save-students", "new-session", "random-roles", "set-gender", "assign-role", "start-game", "reset-audio", "set-play-mode", "set-join-mode", "set-candidate-mode", "set-no-kill-vote", "set-votes-out", "set-defense", "declare-role", "defense-next", "release-tablet", "remove-student"];
  if (isTeacherWindow && remoteActions.includes(action)) {
    teacherCommand(action, { ...actionTarget.dataset, role: state.teacherRole, text: els.studentInput.value });
    return;
  }
  if (action === "open-student-modal") openStudentModal();
  if (action === "close-student-modal") closeStudentModal();
  if (action === "save-students") {
    if (saveStudents()) closeStudentModal();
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
  if (action === "confirm-target") confirmFocusedTarget();
  if (action === "toggle-music") toggleMusic();
  if (action === "stop-music") stopMusic();
  if (action === "reset-audio") resetAudio();
  if (action === "set-play-mode") setPlayMode(actionTarget.dataset.mode);
  if (action === "release-tablet") releaseTablet(actionTarget.dataset.name);
  if (action === "set-join-mode") setJoinMode(actionTarget.dataset.mode);
  if (action === "set-candidate-mode") setCandidateMode(actionTarget.dataset.mode);
  if (action === "set-no-kill-vote") setNoKillVote(actionTarget.dataset.enabled);
  if (action === "set-votes-out") setVotesOut(actionTarget.dataset.count);
  if (action === "set-defense") setDefenseOn(actionTarget.dataset.enabled);
  if (action === "declare-role") declareRole(actionTarget.dataset.name, actionTarget.dataset.role, true);
  if (action === "defense-next") advanceDefense();
  if (action === "toggle-timer") toggleTimerPause();
  if (action === "timer-extend") extendTimer(30);
  if (action === "remove-student") removeStudent(actionTarget.dataset.name);
  if (action === "remove-seat" && window.confirm(`${actionTarget.dataset.name} 학생을 명단에서 뺄까요?`)) removeStudent(actionTarget.dataset.name);
  if (action === "reveal-ballot") {
    const { done, total } = tabletBallotCount();
    if (done < total && !window.confirm(`아직 ${total - done}명이 투표하지 않았어요. 지금 개표할까요?`)) return;
    revealTabletBallot();
  }
  if (action === "toggle-tablet-qr") { tabletQrOpen = !tabletQrOpen; renderTabletLobby(); }
});

document.addEventListener("change", (event) => {
  const roleToggle = event.target.closest?.("[data-role-enabled]");
  if (roleToggle) {
    if (teacherCommand("role-enabled", { role: roleToggle.dataset.roleEnabled, enabled: roleToggle.checked })) return;
    setRoleEnabled(roleToggle.dataset.roleEnabled, roleToggle.checked);
    return;
  }
  const roleCount = event.target.closest?.("[data-role-count]");
  if (roleCount) {
    if (teacherCommand("role-count", { role: roleCount.dataset.roleCount, value: roleCount.value })) return;
    setRoleCount(roleCount.dataset.roleCount, roleCount.value);
    document.querySelectorAll(".role-summary").forEach((element) => { element.textContent = roleSummaryText(); });
  }
  const setting = event.target.dataset.setting;
  if (setting) {
    const value = setting === "muted" ? event.target.checked : Number(event.target.value) / 100;
    if (teacherCommand("audio-setting", { setting, value })) return;
    setAudioSetting(setting, value);
  }
  const phase = event.target.dataset.music;
  if (phase) {
    const file = event.target.files[0];
    if (teacherCommand("music-file", { phase, file })) return;
    setMusicFile(phase, file);
  }
  const timerKind = event.target.dataset?.timer;
  if (timerKind) {
    if (teacherCommand("timer-setting", { kind: timerKind, seconds: event.target.value })) return;
    setTimer(timerKind, event.target.value);
    return;
  }
  const declare = event.target.closest?.("[data-declare]");
  if (declare) {
    const data = { name: declare.dataset.declare, role: declare.value };
    declare.blur();
    if (teacherCommand("declare-role", data)) return;
    declareRole(data.name, data.role, true);
    return;
  }
  const proxy = event.target.closest?.("[data-proxy]");
  if (proxy && proxy.value) {
    const data = { name: proxy.dataset.name, target: proxy.value };
    const action = { vote: "proxy-vote", nominate: "proxy-nominate" }[proxy.dataset.proxy] || "proxy-pick";
    if (teacherCommand(action, data)) return;
    if (action === "proxy-vote") tabletVote(data.name, data.target);
    else if (action === "proxy-nominate") tabletNominate(data.name, data.target, true);
    else tabletPick(data.name, data.target, true);
  }
});

document.addEventListener("keydown", (event) => {
  // The QR card covers the stage: Esc closes it, and the game behind it does not move on.
  if (tabletQrOpen && !isTeacherWindow && !isModalOpen()) {
    if (event.key === "Escape") { tabletQrOpen = false; renderTabletLobby(); }
    return;
  }
  if (event.key === "Escape") {
    if (!els.studentModal.classList.contains("is-hidden")) closeStudentModal();
    else if (!els.voteModal.classList.contains("is-hidden")) closeVote();
    else closeTeacherGuide();
    return;
  }
  if (isModalOpen() && event.key === "Tab") { trapModalFocus(event); return; }
  if (isTeacherWindow) return;
  if (isModalOpen()) return;
  if (!state.sessionActive || event.target.matches("input, textarea, select") || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.repeat) return;
  if (isTargetSelectionMode()) {
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      moveFocusedPlayer(1);
      return;
    }
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      moveFocusedPlayer(-1);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      confirmFocusedTarget();
      return;
    }
  }
  // Tab stays with the browser (it moves between buttons). Presenter clickers send PageDown / PageUp.
  if (event.key === "ArrowRight" || event.key === "PageDown") {
    event.preventDefault();
    nextStep();
  }
  if (event.key === "ArrowLeft" || event.key === "PageUp") { event.preventDefault(); prevStep(); }
});

els.stage.addEventListener("pointerdown", handleStagePointerDown);
els.stage.addEventListener("pointerup", handleStagePointerUp);
els.stage.addEventListener("pointercancel", () => { gestureStart = null; });

els.nightMusic?.addEventListener("change", (event) => setMusicFile("night", event.target.files[0]));
els.dayMusic?.addEventListener("change", (event) => setMusicFile("day", event.target.files[0]));

function resetAudio() {
  for (const phase of ["night", "day"]) {
    if (state.music[phase]) URL.revokeObjectURL(state.music[phase]);
    state.music[phase] = "";
  }
  state.musicNames = { day: "기본 새소리", night: "기본 밤 음악" };
  if (state.sessionActive) playMusic(state.phase);
  saveState();
}

// The projector window owns gameplay. The teacher popup sends commands, never storage writes.
window.addEventListener("message", (event) => {
  const expectedOrigin = window.location.protocol === "file:" ? "null" : window.location.origin;
  if (event.origin !== expectedOrigin) return;
  const message = event.data;
  if (!message || typeof message.type !== "string") return;
  if (isTeacherWindow) {
    if (event.source !== window.opener) return;
    if (message.type === "mafia:notice") { notify(message.message); return; }
    if (message.type === "mafia:students-saved") { closeStudentModal(); return; }
    if (message.type !== "mafia:snapshot") return;
    lastTeacherContact = Date.now();
    document.querySelector("#connectionStatus").textContent = "게임 화면 연결됨";
    const serialized = JSON.stringify(message.snapshot);
    if (serialized === lastSnapshot) return;
    lastSnapshot = serialized;
    const { steps, ...snapshot } = message.snapshot;
    const teacherRole = state.teacherRole;
    Object.assign(state, snapshot);
    state.teacherRole = teacherRole;
    for (const field of ["dead", "publicDead", "revealed", "selectedVoteCandidates"]) state[field] = new Set(snapshot[field]);
    state.votes = new Map(snapshot.votes);
    STEPS = steps;
    if (els.studentModal.classList.contains("is-hidden")) els.studentInput.value = state.students.join("\n");
    renderTeacherGuide();
    return;
  }
  if (message.type === "mafia:hello") {
    if (!teacherWindow || teacherWindow.closed) teacherWindow = event.source;
    if (event.source === teacherWindow) sendSnapshot();
    return;
  }
  if (event.source !== teacherWindow || message.type !== "mafia:command") return;
  const data = message.data || {};
  const commands = {
    "save-students": () => { els.studentInput.value = data.text || ""; if (saveStudents()) teacherWindow.postMessage({ type: "mafia:students-saved" }, "*"); },
    "new-session": resetSession,
    "start-game": startGameSession,
    "random-roles": () => randomizeRoles(),
    "assign-role": () => { state.teacherRole = data.role; assignRoleFromTeacher(data.name); },
    "set-gender": () => setStudentGender(data.name, data.gender),
    "role-enabled": () => setRoleEnabled(data.role, data.enabled),
    "role-count": () => setRoleCount(data.role, data.value),
    "audio-setting": () => setAudioSetting(data.setting, data.value),
    "music-file": () => { if (["day", "night"].includes(data.phase)) setMusicFile(data.phase, data.file); },
    "reset-audio": resetAudio,
    "set-play-mode": () => setPlayMode(data.mode),
    "release-tablet": () => releaseTablet(data.name),
    "set-join-mode": () => setJoinMode(data.mode),
    "set-candidate-mode": () => setCandidateMode(data.mode),
    "set-no-kill-vote": () => setNoKillVote(data.enabled),
    "set-votes-out": () => setVotesOut(data.count),
    "set-defense": () => setDefenseOn(data.enabled),
    "timer-setting": () => setTimer(data.kind, data.seconds),
    "declare-role": () => declareRole(data.name, data.role, true),
    "defense-next": () => advanceDefense(),
    "remove-student": () => removeStudent(data.name),
    "proxy-pick": () => tabletPick(data.name, data.target, true),
    "proxy-vote": () => tabletVote(data.name, data.target),
    "proxy-nominate": () => tabletNominate(data.name, data.target, true)
  };
  if (hasOwn(commands, message.action)) commands[message.action]();
  sendSnapshot();
});

function trapModalFocus(event) {
  const modal = [els.studentModal, els.voteModal, els.teacherModal].find((element) => !element.classList.contains("is-hidden"));
  const controls = [...modal.querySelectorAll("button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled)")].filter((element) => element.getClientRects().length);
  const current = controls.indexOf(document.activeElement);
  if (!controls.length) return;
  if (event.shiftKey ? current <= 0 : current < 0 || current === controls.length - 1) {
    event.preventDefault();
    controls[event.shiftKey ? controls.length - 1 : 0].focus();
  }
}

let fitFrame;
function fitLabels() {
  cancelAnimationFrame(fitFrame);
  fitFrame = requestAnimationFrame(() => {
    document.querySelectorAll(".teacher-assign strong, .player-token span, .target-details strong, .newspaper-card strong").forEach((label) => {
      if (!label.getClientRects().length) return;
      label.style.fontSize = "";
      let size = parseFloat(getComputedStyle(label).fontSize);
      while ((label.scrollWidth > label.clientWidth + 1 || label.scrollHeight > label.clientHeight + 1) && size > 10) {
        size -= 1;
        label.style.fontSize = `${size}px`;
      }
    });
  });
}

window.addEventListener("resize", () => {
  if (isTeacherWindow || !els.teacherModal.classList.contains("is-hidden")) renderTeacherGuide();
  if (!isTeacherWindow && state.sessionActive && !state.voteResolved) renderPlayers(currentInteractiveMode());
  fitLabels();
});

// Scene pictures appear suddenly mid-game, so fetch them all quietly once the board is up.
// Keeping the decoded images referenced lets the browser show them without a pause.
const preloadedArt = [];
function preloadArt() {
  if (preloadedArt.length || isTeacherWindow) return;
  const urls = new Set([
    "./assets/night-street.webp", "./assets/day-street.webp",
    "./assets/mafia-shooting-cutout.webp", "./assets/fallen-victim-cutout.webp", "./assets/doctor-save-scene.webp",
    "./assets/mafia-caught-scene.webp", "./assets/innocent-citizen-vote-cutout.webp", "./assets/newspaper-template.webp",
    "./assets/mafia-victory.webp", "./assets/citizen-victory.webp",
    "./assets/mafia-victory-title-cutout.webp", "./assets/citizen-victory-title-cutout.webp"
  ]);
  Object.values(ROLE_ART).forEach((art) => { urls.add(art.male); urls.add(art.female); });
  ROLE_KEYS.forEach((role) => { urls.add(ROLES[role].male); urls.add(ROLES[role].female); });
  // 최후 변론 full-body pictures (about 25 KB each), so a candidate appears the moment it is their turn.
  if (state.defenseOn) state.students.forEach((name) => urls.add(bodyFor(name)));
  [...urls].forEach((url, index) => setTimeout(() => {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    img.decode?.().catch(() => {});
    preloadedArt.push(img);
  }, index * 30));
}

loadState();
if (isTeacherWindow) {
  showTeacherWindow();
  const requestSnapshot = () => {
    if (window.opener && !window.opener.closed) window.opener.postMessage({ type: "mafia:hello" }, "*");
    if (Date.now() - lastTeacherContact > 6000) document.querySelector("#connectionStatus").textContent = "게임 화면 연결 대기";
  };
  requestSnapshot();
  setInterval(requestSnapshot, 2000);
} else {
  if (isTabletMode()) startTabletRoom();
  setInterval(tickTimer, 250);
  renderSetup();
  renderTabletLobby();
  if (document.readyState === "complete") setTimeout(preloadArt, 300);
  else window.addEventListener("load", () => setTimeout(preloadArt, 300), { once: true });
}
