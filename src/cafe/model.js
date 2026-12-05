import {
  ACHIEVE_BONUS, ACHIEVEMENTS, ALL_MISSIONS_BONUS_SEC, DECOR, DECOR_BONUS, FEVER_MS, FEVER_X, GROWTH, LOGIN_REWARD_MIN, LOGIN_REWARD_SEC,
  MISSION_REWARD_MIN, MISSION_REWARD_SEC, MISSION_TEMPLATES, OFFLINE_CAP_MS, STAFF, STAGES, STAR_BONUS, STAR_UNIT, TAP_BASE, UPGRADES } from "./data.js";

// Pure game rules: every function takes a save and returns a new one, so they can be tested without a browser.
export const VERSION = 1;
export const SAVE_ID = "main";
export const RUSH_X = 5;
export const RUSH_MS = 45000;
export const REGULAR_EVERY_MS = [100000, 220000]; // a regular customer shows up every 100–220 s while you watch
export const REGULAR_STAY_MS = 14000;

const staffById = new Map(STAFF.map((line) => [line.id, line]));
const upgradeById = new Map(UPGRADES.map((upgrade) => [upgrade.id, upgrade]));
const decorById = new Map(DECOR.map((item) => [item.id, item]));
const finite = (value, fallback = 0) => (Number.isFinite(value) && value >= 0 ? value : fallback);

export function newSave(now = Date.now()) {
  return {
    version: VERSION, id: SAVE_ID, cash: 0, run: 0, allTime: 0, cups: 0, regulars: 0,
    staff: {}, upgrades: [], decor: [], achieved: [], stats: {}, today: null, login: null, stars: 0, towns: 0, rush: null,
    at: now, createdAt: now, runStartedAt: now,
  };
}

// Accept anything that looks like a save and fill in what is missing; unknown fields are kept untouched.
export function validateSave(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("카페 저장 형식을 확인할 수 없습니다.");
  if (value.version !== VERSION) throw new Error("더 새로운 버전에서 저장된 카페입니다. 새로고침해 주세요.");
  const now = Date.now();
  const staff = {};
  for (const [id, count] of Object.entries(value.staff && typeof value.staff === "object" ? value.staff : {}))
    if (Number.isInteger(count) && count > 0) staff[id] = count;
  const rush = value.rush && Number.isFinite(value.rush.until) && Number.isFinite(value.rush.x) ? { until: value.rush.until, x: value.rush.x } : null;
  return {
    ...value, id: SAVE_ID,
    cash: finite(value.cash), run: finite(value.run), allTime: finite(value.allTime), cups: finite(value.cups),
    regulars: finite(value.regulars), staff,
    upgrades: [...new Set(Array.isArray(value.upgrades) ? value.upgrades.filter((id) => typeof id === "string") : [])],
    decor: [...new Set(Array.isArray(value.decor) ? value.decor.filter((id) => typeof id === "string") : [])],
    achieved: [...new Set(Array.isArray(value.achieved) ? value.achieved.filter((id) => typeof id === "string") : [])],
    stats: cleanStats(value.stats),
    today: value.today && typeof value.today === "object" && typeof value.today.day === "string" ? { ...value.today, base: cleanStats(value.today.base), claimed: Array.isArray(value.today.claimed) ? value.today.claimed.filter((id) => typeof id === "string") : [], combo: finite(value.today.combo) } : null,
    login: value.login && typeof value.login.day === "string" ? { day: value.login.day, streak: Number.isInteger(value.login.streak) && value.login.streak > 0 ? value.login.streak : 1 } : null,
    stars: Number.isInteger(value.stars) && value.stars > 0 ? value.stars : 0,
    towns: Number.isInteger(value.towns) && value.towns > 0 ? value.towns : 0,
    rush, at: finite(value.at, now), createdAt: finite(value.createdAt, now), runStartedAt: finite(value.runStartedAt, now),
  };
}

function cleanStats(value) {
  const out = {};
  if (value && typeof value === "object") for (const [key, n] of Object.entries(value)) if (Number.isFinite(n) && n >= 0) out[key] = n;
  return out;
}
const bump = (save, key, n = 1) => ({ ...(save.stats || {}), [key]: ((save.stats || {})[key] || 0) + n });

export const owned = (save, id) => save.staff[id] || 0;
export const has = (save, id) => save.upgrades.includes(id);
export const placed = (save, id) => (save.decor || []).includes(id);
// All sales multiplier from the interior pieces you own.
export const decorMultiplier = (save) => 1 + DECOR_BONUS * (save.decor || []).filter((id) => decorById.has(id)).length;
const achievementById = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));
export const achieveMultiplier = (save) => 1 + ACHIEVE_BONUS * (save.achieved || []).filter((id) => achievementById.has(id)).length;

export function starMultiplier(save) {
  return 1 + save.stars * STAR_BONUS;
}

// Earnings per second (without a rush) and per hand-made cup, plus each line's share.
export function rates(save) {
  let all = starMultiplier(save) * decorMultiplier(save) * achieveMultiplier(save);
  let tapX = 1;
  let tapRate = 0;
  const lineX = {};
  for (const id of save.upgrades) {
    const effect = upgradeById.get(id)?.effect;
    if (!effect) continue;
    if (effect.type === "staff") lineX[effect.id] = (lineX[effect.id] || 1) * effect.x;
    else if (effect.type === "all") all *= effect.x;
    else if (effect.type === "tap") tapX *= effect.x;
    else if (effect.type === "tapRate") tapRate += effect.v;
  }
  const lines = {};
  let perSec = 0;
  for (const line of STAFF) {
    const value = line.rate * owned(save, line.id) * (lineX[line.id] || 1) * all;
    lines[line.id] = value;
    perSec += value;
  }
  const perTap = TAP_BASE * tapX * starMultiplier(save) * decorMultiplier(save) + perSec * tapRate;
  return { perSec, perTap, lines, each: Object.fromEntries(STAFF.map((line) => [line.id, line.rate * (lineX[line.id] || 1) * all])) };
}

const rushX = (save, time) => (save.rush && time < save.rush.until ? save.rush.x : 1);
export const rushActive = (save, now = Date.now()) => rushX(save, now) > 1;

function earn(save, amount) {
  return { ...save, cash: save.cash + amount, run: save.run + amount, allTime: save.allTime + amount };
}

// Move the clock to `now`, adding what the shop sold meanwhile. `cap` limits how much absent time counts.
export function advance(save, now = Date.now(), cap = Infinity) {
  const from = save.at;
  if (!(now > from)) return save;
  const span = Math.min(now - from, cap);
  const start = now - span;
  const { perSec } = rates(save);
  let gained = perSec * span / 1000;
  if (save.rush && save.rush.until > start) {
    const boosted = Math.min(now, save.rush.until) - start;
    gained += perSec * (save.rush.x - 1) * boosted / 1000;
  }
  const next = earn(save, gained);
  next.at = now;
  if (next.rush && next.rush.until <= now) next.rush = null;
  return next;
}

// What the shop earned while nobody was looking (max 12 hours).
export function catchUp(save, now = Date.now()) {
  const away = now - save.at;
  const next = advance(save, now, OFFLINE_CAP_MS);
  return { save: next, away, gained: next.run - save.run };
}

// `mult` is the tap combo × fever from the screen; `combo` is the combo count reached with this tap.
export function tap(save, now = Date.now(), count = 1, { mult = 1, combo = 0 } = {}) {
  const current = advance(save, now);
  const amount = rates(current).perTap * rushX(current, now) * count * mult;
  const next = { ...earn(current, amount), cups: current.cups + count };
  if (combo > ((current.stats || {}).combo || 0)) next.stats = { ...(current.stats || {}), combo };
  if (current.today && combo > (current.today.combo || 0)) next.today = { ...current.today, combo };
  return next;
}
export const tapValue = (save, now = Date.now(), mult = 1) => rates(save).perTap * rushX(save, now) * mult;

// Tap combo: taps less than COMBO_GAP_MS apart build it up; the bonus grows to ×3 at 100.
export const COMBO_GAP_MS = 900;
export const comboMultiplier = (combo) => 1 + Math.min(combo, 100) / 50;

// Price of the next `n` units of a line (geometric series).
export function price(line, have, n = 1) {
  return line.cost * GROWTH ** have * (GROWTH ** n - 1) / (GROWTH - 1);
}
export function affordable(line, have, cash) {
  if (cash < price(line, have)) return 0;
  return Math.max(1, Math.floor(Math.log(cash * (GROWTH - 1) / (line.cost * GROWTH ** have) + 1) / Math.log(GROWTH)));
}

export function buyStaff(save, id, n = 1, now = Date.now()) {
  const line = staffById.get(id);
  if (!line) throw new Error("없는 항목입니다.");
  const current = advance(save, now);
  const have = owned(current, id);
  const count = n === "max" ? affordable(line, have, current.cash) : n;
  if (!count) return current;
  const cost = price(line, have, count);
  if (cost > current.cash * (1 + 1e-12)) return current;
  return { ...current, cash: Math.max(0, current.cash - cost), staff: { ...current.staff, [id]: have + count }, stats: bump(current, "hires", count) };
}

export function unlocked(save, upgrade) {
  const need = upgrade.need || {};
  if (need.staff && owned(save, need.staff) < need.own) return false;
  if (need.sold && save.run < need.sold) return false;
  if (need.regulars && save.regulars < need.regulars) return false;
  return true;
}
// Upgrades you could buy now or soon, cheapest first.
export function upgradesOnOffer(save) {
  return UPGRADES.filter((upgrade) => !has(save, upgrade.id) && unlocked(save, upgrade)).sort((a, b) => a.cost - b.cost);
}

export function buyUpgrade(save, id, now = Date.now()) {
  const upgrade = upgradeById.get(id);
  if (!upgrade) throw new Error("없는 업그레이드입니다.");
  const current = advance(save, now);
  if (has(current, id) || !unlocked(current, upgrade) || current.cash < upgrade.cost) return current;
  return { ...current, cash: current.cash - upgrade.cost, upgrades: [...current.upgrades, id], stats: bump(current, "buys") };
}

// Interior pieces: bought once, kept when moving to a new town.
export function buyDecor(save, id, now = Date.now()) {
  const item = decorById.get(id);
  if (!item) throw new Error("없는 인테리어입니다.");
  const current = advance(save, now);
  if (placed(current, id) || current.cash < item.cost) return current;
  return { ...current, cash: current.cash - item.cost, decor: [...(current.decor || []), id] };
}

// ---- regular customers (the occasional bonus) ----
export function regularDelay(save, random = Math.random) {
  let x = 1;
  for (const id of save.upgrades) { const e = upgradeById.get(id)?.effect; if (e?.type === "regularOften") x *= e.x; }
  const [lo, hi] = REGULAR_EVERY_MS;
  return (lo + (hi - lo) * random()) * x;
}
function rushLength(save) {
  let x = 1;
  for (const id of save.upgrades) { const e = upgradeById.get(id)?.effect; if (e?.type === "rushLong") x *= e.x; }
  return RUSH_MS * x;
}
// A regular either leaves a big tip or brings friends (a rush: everything ×5 for a while).
export function serveRegular(save, now = Date.now(), random = Math.random) {
  const current = advance(save, now);
  const { perSec } = rates(current);
  if (random() < 0.55 || perSec <= 0) {
    const tip = Math.max(rates(current).perTap * 20, Math.min(current.cash * 0.15, perSec * 900));
    return { save: { ...earn(current, tip), regulars: current.regulars + 1 }, kind: "tip", amount: tip };
  }
  const length = rushLength(current);
  return { save: { ...current, regulars: current.regulars + 1, rush: { until: now + length, x: RUSH_X } }, kind: "rush", amount: length };
}

// ---- golden beans ----
// A caught bean: a pile of money (60%), a rush ×3 for 30 s (25%), or a 15 s tap fever (15%, kept on screen only).
export function catchBean(save, now = Date.now(), random = Math.random) {
  const current = advance(save, now);
  const { perSec, perTap } = rates(current);
  const stats = bump(current, "beans");
  const roll = random();
  if (roll < 0.6) {
    const amount = Math.max(3000, perSec * 120 + perTap * 30);
    return { save: { ...earn(current, amount), stats }, kind: "cash", amount };
  }
  if (roll < 0.85 && !rushActive(current, now)) return { save: { ...current, stats, rush: { until: now + 30000, x: 3 } }, kind: "rush", amount: 30000 };
  return { save: { ...current, stats }, kind: "fever", amount: FEVER_MS, x: FEVER_X };
}

// ---- street events ----
// A goal event met in time pays some minutes of sales, once per event (`eventDone` keeps the last one's key).
export const EVENT_REWARD_MIN = 2e4;
export function claimEvent(save, event, now = Date.now()) {
  if (!event?.goal || save.eventDone === event.key) return { save, amount: 0 };
  const current = advance(save, now);
  const amount = Math.max(EVENT_REWARD_MIN, rates(current).perSec * event.rewardSec);
  return { save: { ...earn(current, amount), eventDone: event.key, stats: bump(current, "events") }, amount };
}

// ---- daily missions and attendance ----
export function dayKey(now = Date.now()) {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function hashText(text) {
  let h = 2166136261;
  for (const ch of text) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
// Today's three missions: three different kinds, goals that grow over the week.
export function missionsFor(day) {
  let h = hashText(day);
  const pool = [...MISSION_TEMPLATES];
  const out = [];
  for (let i = 0; i < 3; i++) {
    const t = pool.splice(h % pool.length, 1)[0];
    h = Math.floor(h / 7) + 13;
    const n = t.goals[(h >> 3) % t.goals.length];
    out.push({ id: `${t.id}`, stat: t.stat, goal: n, name: t.name.replace("{n}", n.toLocaleString("ko-KR")) });
  }
  return out;
}
const statNow = (save, stat) => (stat === "cups" ? save.cups : stat === "regulars" ? save.regulars : (save.stats || {})[stat] || 0);

// Make sure `today` is today's: a new day starts counting from the current numbers.
export function startDay(save, now = Date.now()) {
  const day = dayKey(now);
  if (save.today?.day === day) return save;
  const base = { cups: save.cups, regulars: save.regulars, hires: (save.stats || {}).hires || 0, buys: (save.stats || {}).buys || 0, beans: (save.stats || {}).beans || 0 };
  return { ...save, today: { day, base, claimed: [], combo: 0 } };
}
export function missionProgress(save, mission) {
  const today = save.today;
  if (!today) return 0;
  if (mission.stat === "combo") return today.combo || 0;
  return Math.max(0, statNow(save, mission.stat) - (today.base[mission.stat] || 0));
}
export const missionReward = (save, sec = MISSION_REWARD_SEC) => Math.max(MISSION_REWARD_MIN, rates(save).perSec * sec);
export function claimMission(save, id, now = Date.now()) {
  const current = startDay(advance(save, now), now);
  const mission = missionsFor(current.today.day).find((m) => m.id === id);
  if (!mission || current.today.claimed.includes(id) || missionProgress(current, mission) < mission.goal) return { save: current, amount: 0 };
  const claimed = [...current.today.claimed, id];
  let amount = missionReward(current);
  if (claimed.length === 3) amount += missionReward(current, ALL_MISSIONS_BONUS_SEC);
  return { save: { ...earn(current, amount), today: { ...current.today, claimed } }, amount, all: claimed.length === 3 };
}

// Attendance: true when today's reward has not been taken yet.
export const loginDue = (save, now = Date.now()) => save.login?.day !== dayKey(now);
export function claimLogin(save, now = Date.now()) {
  const current = advance(save, now);
  const day = dayKey(now);
  if (current.login?.day === day) return { save: current, amount: 0, streak: current.login.streak };
  const yesterday = dayKey(now - 86400000);
  const streak = current.login?.day === yesterday ? current.login.streak + 1 : 1;
  const amount = Math.max(LOGIN_REWARD_MIN * Math.min(streak, 7), rates(current).perSec * LOGIN_REWARD_SEC * Math.min(streak, 7));
  return { save: { ...earn(current, amount), login: { day, streak } }, amount, streak };
}

// ---- achievements ----
export function achievementValue(save, stat) {
  if (stat === "allTime") return save.allTime;
  if (stat === "towns") return save.towns;
  if (stat === "decor") return (save.decor || []).length;
  if (stat === "staffRun") return Object.values(save.staff || {}).reduce((a, b) => a + b, 0);
  return statNow(save, stat);
}
// Record every achievement that is now reached; returns the save (unchanged object if nothing new) and the new ones.
export function checkAchievements(save) {
  const have = new Set(save.achieved || []);
  const fresh = ACHIEVEMENTS.filter((a) => !have.has(a.id) && achievementValue(save, a.stat) >= a.goal);
  if (!fresh.length) return { save, fresh };
  return { save: { ...save, achieved: [...(save.achieved || []), ...fresh.map((a) => a.id)] }, fresh };
}

// ---- new town (prestige) ----
export function starsFor(allTime) {
  return Math.floor(Math.cbrt(allTime / STAR_UNIT));
}
export function starsOnOffer(save) {
  return Math.max(0, starsFor(save.allTime) - save.stars);
}
// Sell this shop and open again in a new town: keep reputation stars, lifetime sales and counters, start fresh.
export function openNewTown(save, now = Date.now()) {
  const current = advance(save, now);
  const gain = starsOnOffer(current);
  if (gain < 1) return current;
  return {
    ...current, cash: 0, run: 0, staff: {}, upgrades: [], rush: null,
    stars: current.stars + gain, towns: current.towns + 1, runStartedAt: now,
  };
}

export function stageOf(save) {
  let stage = STAGES[0];
  for (const candidate of STAGES) if (!candidate.from || owned(save, candidate.from) > 0) stage = candidate;
  return stage;
}

// When two devices both played, keep the one that sold more in total; the other one is kept as a recovery copy.
export function preferred(a, b, now = Date.now()) {
  const x = advance(a, now, OFFLINE_CAP_MS), y = advance(b, now, OFFLINE_CAP_MS);
  if (x.allTime !== y.allTime) return x.allTime > y.allTime ? a : b;
  return (a.at || 0) >= (b.at || 0) ? a : b;
}

// ---- formatting ----
const UNITS = [[1e48, "극"], [1e44, "재"], [1e40, "정"], [1e36, "간"], [1e32, "구"], [1e28, "양"], [1e24, "자"], [1e20, "해"], [1e16, "경"], [1e12, "조"], [1e8, "억"], [1e4, "만"]];
export function won(value) {
  if (!Number.isFinite(value)) return "∞";
  const n = Math.max(0, value);
  if (n < 1e4) return Math.floor(n).toLocaleString("ko-KR");
  if (n >= 1e52) return n.toExponential(2).replace("e+", "e");
  const [unit, name] = UNITS.find(([size]) => n >= size);
  const v = n / unit;
  const text = v < 10 ? (Math.floor(v * 100) / 100).toFixed(2) : v < 100 ? (Math.floor(v * 10) / 10).toFixed(1) : Math.floor(v).toLocaleString("ko-KR");
  return `${text}${name}`;
}
export function duration(ms) {
  const minutes = Math.max(0, Math.round(ms / 60000));
  if (minutes < 1) return "1분 미만";
  if (minutes < 60) return `${minutes}분`;
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return m ? `${h}시간 ${m}분` : `${h}시간`;
}
