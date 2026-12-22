(function (root) {
  "use strict";
  const isMafia = (role) => role === "mafia" || role === "godfather";

  function shuffle(items, random = Math.random) {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  function validateRoster(students, roles, enabled) {
    if (students.length < 4) return "학생을 4명 이상 등록해 주세요.";
    if (students.length > 60) return "한 세션에는 최대 60명까지 참여할 수 있습니다.";
    const mafia = students.filter((name) => isMafia(roles[name])).length;
    if (!mafia) return "마피아 진영을 한 명 이상 배정해 주세요.";
    if (mafia >= students.length - mafia) return "마피아 진영은 시민 진영보다 적어야 합니다.";
    if (students.some((name) => enabled[roles[name]] === false)) return "사용하지 않는 직업이 배정되어 있습니다.";
    return "";
  }

  function voteResult(entries, aliveCount) {
    const sorted = [...entries].sort((a, b) => b[1] - a[1]);
    if (!sorted.length || !sorted.some(([, count]) => count > 0)) {
      return { error: "투표 수를 입력해 주세요. 0표로는 결정할 수 없습니다." };
    }
    if (sorted.some(([, count]) => !Number.isInteger(count) || count < 0) ||
        sorted.reduce((sum, [, count]) => sum + count, 0) > aliveCount) {
      return { error: "전체 투표 수는 생존 학생 수를 넘을 수 없습니다." };
    }
    const [name, count] = sorted[0];
    const tied = sorted.filter(([, votes]) => votes === count).map(([candidate]) => candidate);
    if (tied.length > 1) return { tied, error: "최다 득표가 동점입니다. 동점 후보로 재투표해 주세요." };
    return { name, count };
  }

  // One vote can eliminate up to `seats` students (speed mode), the most voted first. `nobody`
  // is the "아무도 죽이지 말자" choice: nobody ranked at or below it is eliminated. A tie that
  // decides who goes is settled by a revote among the tied: { out, tied, seats } says who is
  // already out and how many the revote picks. Students with no votes are never eliminated.
  function votedOut(entries, aliveCount, seats = 1, nobody = "") {
    const all = [...entries];
    if (!all.some(([, count]) => count > 0)) return { out: [], error: "투표 수를 입력해 주세요. 0표로는 결정할 수 없습니다." };
    if (all.some(([, count]) => !Number.isInteger(count) || count < 0) || all.reduce((sum, [, count]) => sum + count, 0) > aliveCount) {
      return { out: [], error: "전체 투표 수는 생존 학생 수를 넘을 수 없습니다." };
    }
    const counts = [...new Set(all.map(([, count]) => count).filter((count) => count > 0))].sort((a, b) => b - a);
    const out = [];
    for (const count of counts) {
      const room = seats - out.length;
      if (room <= 0) break;
      const group = all.filter(([, votes]) => votes === count).map(([key]) => key);
      const people = group.filter((key) => key !== nobody);
      if (group.includes(nobody)) {
        // "Nobody" alone here: the class wants no more eliminations. Tied with students: revote.
        if (!people.length) break;
        return { out, tied: group, seats: Math.min(room, people.length) };
      }
      if (people.length > room) return { out, tied: group, seats: room };
      out.push(...people);
    }
    return { out };
  }

  function winner(students, roles, dead) {
    const alive = students.filter((name) => !dead.has(name));
    const mafia = alive.filter((name) => isMafia(roles[name])).length;
    if (!alive.length) return "";
    if (!mafia && students.some((name) => isMafia(roles[name]))) return "citizen";
    return mafia > 0 && mafia >= alive.length - mafia ? "mafia" : "";
  }

  function resolveNight({ students, roles, dead, pendingKill, protectedName, bodyguardTarget, blockedName }) {
    const alive = students.filter((name) => !dead.has(name));
    const holders = (role) => alive.filter((name) => roles[name] === role);
    const active = (role) => holders(role).some((name) => name !== blockedName);
    if (!alive.includes(pendingKill) || !alive.some((name) => isMafia(roles[name]) && name !== blockedName)) return null;
    const outcome = { attacked: pendingKill, died: "", saved: false, bodyguardSaved: false, bodyguardName: "" };
    if (active("doctor") && pendingKill === protectedName) return { ...outcome, saved: true };
    const guard = holders("bodyguard").find((name) => name !== blockedName && name !== pendingKill);
    if (guard && pendingKill === bodyguardTarget) return { ...outcome, died: guard, bodyguardSaved: true, bodyguardName: guard };
    return { ...outcome, died: pendingKill };
  }

  // Tablet nights: members of one team pick at the same time; the most picked target wins
  // and a tie is broken at random so the night never stalls.
  function pluralityPick(members, picks, random = Math.random) {
    const counts = new Map();
    members.forEach((name) => {
      const target = picks[name];
      if (target) counts.set(target, (counts.get(target) || 0) + 1);
    });
    const best = Math.max(0, ...counts.values());
    const tied = [...counts].filter(([, count]) => count === best).map(([target]) => target);
    return tied.length ? tied[Math.floor(random() * tied.length)] : "";
  }

  // Students nominate on their tablets; the most nominated become the vote candidates.
  // Up to three, with everyone tied for third place included, but never more than five:
  // a big tie at the bottom is dropped when someone is clearly ahead of it.
  function nominees(picks, limit = 3, cap = 5) {
    const counts = new Map();
    Object.values(picks).forEach((target) => {
      if (target) counts.set(target, (counts.get(target) || 0) + 1);
    });
    const ranked = [...counts].sort((a, b) => b[1] - a[1]);
    if (!ranked.length) return [];
    const cutoff = ranked[Math.min(limit, ranked.length) - 1][1];
    let chosen = ranked.filter(([, count]) => count >= cutoff);
    if (chosen.length > cap) {
      const ahead = ranked.filter(([, count]) => count > cutoff);
      if (ahead.length) chosen = ahead;
    }
    return chosen.map(([name]) => name);
  }

  const api = { isMafia, shuffle, validateRoster, voteResult, votedOut, winner, resolveNight, pluralityPick, nominees };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.GameRules = api;
})(globalThis);
