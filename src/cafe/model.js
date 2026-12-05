import { DECOR, DECOR_BONUS, GROWTH, OFFLINE_CAP_MS, STAFF, STAGES, STAR_BONUS, STAR_UNIT, TAP_BASE, UPGRADES } from "./data.js";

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
    staff: {}, upgrades: [], decor: [], stars: 0, towns: 0, rush: null,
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
    stars: Number.isInteger(value.stars) && value.stars > 0 ? value.stars : 0,
    towns: Number.isInteger(value.towns) && value.towns > 0 ? value.towns : 0,
    rush, at: finite(value.at, now), createdAt: finite(value.createdAt, now), runStartedAt: finite(value.runStartedAt, now),
  };
}

export const owned = (save, id) => save.staff[id] || 0;
export const has = (save, id) => save.upgrades.includes(id);
export const placed = (save, id) => (save.decor || []).includes(id);
// All sales multiplier from the interior pieces you own.
export const decorMultiplier = (save) => 1 + DECOR_BONUS * (save.decor || []).filter((id) => decorById.has(id)).length;

export function starMultiplier(save) {
  return 1 + save.stars * STAR_BONUS;
}

// Earnings per second (without a rush) and per hand-made cup, plus each line's share.
export function rates(save) {
  let all = starMultiplier(save) * decorMultiplier(save);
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

export function tap(save, now = Date.now(), count = 1) {
  const current = advance(save, now);
  const amount = rates(current).perTap * rushX(current, now) * count;
  return { ...earn(current, amount), cups: current.cups + count };
}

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
  return { ...current, cash: Math.max(0, current.cash - cost), staff: { ...current.staff, [id]: have + count } };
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
  return { ...current, cash: current.cash - upgrade.cost, upgrades: [...current.upgrades, id] };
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
