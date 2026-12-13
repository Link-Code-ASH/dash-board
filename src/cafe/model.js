import {
  ACHIEVE_BONUS, ACHIEVEMENTS, ALL_MISSIONS_BONUS_SEC, DECOR, DECOR_BONUS, STYLE_BONUS, STYLE_START, FEVER_MS, FEVER_X, GROWTH, LOGIN_REWARD_MIN, LOGIN_REWARD_SEC,
  MISSION_REWARD_MIN, MISSION_REWARD_SEC, MISSIONS_PER_DAY, OFFLINE_CAP_MS, STAFF, STAGES, STAR_BONUS, STAR_UNIT, TAP_BASE, UPGRADES,
  GUESTS, MANAGERS, MANAGER_LV_PRICE, MANAGER_MAX, MANAGER_STEP, SOUVENIR_BONUS, TEAM_LEVELS, TRIPS, TRIP_GEAR, TRIP_GEAR_COST, TRIP_GEAR_MAX, TRIP_GEAR_PRICE, MILESTONES, LEVEL_BONUS, LEVEL_GIFT_MIN, LEVEL_GIFT_SEC, ORDER_EVERY_MS, ORDER_SLOTS, ORDER_X, OVEN_LEVELS, PIECE_SHARE, RECIPES, XP, xpToNext,
} from "./data.js";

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
const recipeById = new Map(RECIPES.map((recipe) => [recipe.id, recipe]));
const managerById = new Map(MANAGERS.map((m) => [m.id, m]));
const tripById = new Map(TRIPS.map((trip) => [trip.id, trip]));
const souvenirIds = new Set(TRIPS.flatMap((trip) => trip.souvenirs.map(([id]) => `${trip.id}:${id}`)));
const finite = (value, fallback = 0) => (Number.isFinite(value) && value >= 0 ? value : fallback);

export function newSave(now = Date.now()) {
  return {
    version: VERSION, id: SAVE_ID, cash: 0, run: 0, allTime: 0, cups: 0, regulars: 0,
    staff: {}, upgrades: [], decor: [], achieved: [], stats: {}, today: null, login: null, stars: 0, towns: 0, rush: null,
    xp: 0, ovens: [], stock: {}, orders: [], orderSeq: 0, orderAt: null, looks: {}, managers: {}, managerLv: {}, gear: 1, managedAt: null, trips: [], souvenirs: [],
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
    today: value.today && typeof value.today === "object" && typeof value.today.day === "string" ? { ...value.today, base: cleanStats(value.today.base), claimed: Array.isArray(value.today.claimed) ? value.today.claimed.filter((id) => typeof id === "string") : [], combo: finite(value.today.combo),
      missions: Array.isArray(value.today.missions) ? value.today.missions.filter((m) => m && typeof m.id === "string" && Number.isFinite(m.goal) && m.goal > 0).map((m) => ({ id: m.id, goal: m.goal })) : undefined } : null,
    login: value.login && typeof value.login.day === "string" ? { day: value.login.day, streak: Number.isInteger(value.login.streak) && value.login.streak > 0 ? value.login.streak : 1 } : null,
    stars: Number.isInteger(value.stars) && value.stars > 0 ? value.stars : 0,
    towns: Number.isInteger(value.towns) && value.towns > 0 ? value.towns : 0,
    rush, at: finite(value.at, now), createdAt: finite(value.createdAt, now), runStartedAt: finite(value.runStartedAt, now),
    xp: finite(value.xp),
    ovens: Array.isArray(value.ovens) ? value.ovens.slice(0, OVEN_LEVELS.length).map((oven) => (oven && recipeById.has(oven.r) && Number.isFinite(oven.end) ? { r: oven.r, end: oven.end, ...(Number.isFinite(oven.ms) && oven.ms > 0 ? { ms: oven.ms } : {}) } : null)) : [],
    stock: cleanCounts(value.stock),
    orders: Array.isArray(value.orders) ? value.orders.filter((order) => order && Number.isInteger(order.id) && typeof order.guest === "string" && order.items && typeof order.items === "object")
      .map((order) => ({ id: order.id, guest: order.guest, items: cleanCounts(order.items),
        ...(Number.isFinite(order.bake) && Number.isFinite(order.ms) ? { bake: order.bake, ms: order.ms } : {}) }))
      .filter((order) => Object.keys(order.items).length) : [],
    orderSeq: Number.isInteger(value.orderSeq) && value.orderSeq >= 0 ? value.orderSeq : 0,
    orderAt: Number.isFinite(value.orderAt) ? value.orderAt : null,
    looks: cleanLooks(value.looks, value.decor, Number.isInteger(value.towns) && value.towns > 0 ? value.towns : 0),
    managers: Object.fromEntries(Object.entries(value.managers && typeof value.managers === "object" ? value.managers : {})
      .filter(([id, on]) => managerById.has(id) && typeof on === "boolean")),
    managerLv: Object.fromEntries(Object.entries(value.managerLv && typeof value.managerLv === "object" ? value.managerLv : {})
      .filter(([id, lv]) => managerById.has(id) && Number.isInteger(lv) && lv > 1).map(([id, lv]) => [id, Math.min(MANAGER_MAX, lv)])),
    managedAt: Number.isFinite(value.managedAt) ? value.managedAt : null,
    gear: Number.isInteger(value.gear) && value.gear > 1 ? Math.min(TRIP_GEAR_MAX, value.gear) : 1,
    trips: Array.isArray(value.trips) ? value.trips.slice(0, TEAM_LEVELS.length).map((trip) => (trip && tripById.has(trip.id) && Number.isFinite(trip.end) && Number.isFinite(trip.start)
      ? { id: trip.id, start: trip.start, end: trip.end, prize: finite(trip.prize) } : null)) : [],
    souvenirs: [...new Set(Array.isArray(value.souvenirs) ? value.souvenirs.filter((id) => souvenirIds.has(id)) : [])],
  };
}
// The wall and floor style in use, and each piece of furniture's style: only what you own, and only in its own place.
function cleanLooks(looks, decor, towns = 0) {
  const out = {};
  const own = new Set(Array.isArray(decor) ? decor : []);
  if (looks && typeof looks === "object") for (const [kind, id] of Object.entries(looks)) {
    if (typeof id !== "string") continue;
    if (kind === "wall" || kind === "floor") { if (own.has(id) && decorById.get(id)?.kind === kind) out[kind] = id; continue; }
    if (own.has(kind) && styleOf(kind, id) && (styleIndex(kind, id) < styleOpen(towns) || own.has(`${kind}:${id}`))) out[kind] = id;
  }
  return out;
}
// Furniture styles: [id, name, swatch]. Once a piece is bought, the first STYLE_START are open and each move to a new
// town opens one more; styles bought before that (round 20 and earlier) stay open until the next move.
export const styleOf = (piece, style) => decorById.get(piece)?.styles?.find(([id]) => id === style) || null;
export const baseStyle = (piece) => decorById.get(piece)?.styles?.[0]?.[0] || null;
const styleIndex = (piece, style) => decorById.get(piece)?.styles?.findIndex(([id]) => id === style) ?? -1;
// How many styles of each piece are open after `towns` moves.
export const styleOpen = (towns = 0) => STYLE_START + Math.max(0, towns || 0);
// Moves still needed before this style opens (0 = open now).
export const movesForStyle = (save, piece, style) => Math.max(0, styleIndex(piece, style) - styleOpen(save.towns) + 1);
// Can this style of a piece be put out now?
export const hasStyle = (save, piece, style) => placed(save, piece) && !!styleOf(piece, style)
  && (styleIndex(piece, style) < styleOpen(save.towns) || placed(save, `${piece}:${style}`));
// The style that is out now.
export const styleNow = (save, piece) => { const id = save.looks?.[piece]; return id && hasStyle(save, piece, id) ? id : baseStyle(piece); };
// Extra styles open on the pieces you own (not counting the ones they come in).
export const stylesOwned = (save) => DECOR.reduce((n, item) => n + (item.styles && placed(save, item.id)
  ? item.styles.filter(([id], i) => i > 0 && hasStyle(save, item.id, id)).length : 0), 0);
// Styles bought with money before round 21 (each still adds STYLE_BONUS until the next move).
const boughtStyles = (save) => (save.decor || []).filter((entry) => { const [piece, style] = entry.split(":"); return style && placed(save, piece) && styleOf(piece, style) && style !== baseStyle(piece); }).length;
function cleanCounts(value) {
  const out = {};
  if (value && typeof value === "object") for (const [key, n] of Object.entries(value)) if (recipeById.has(key) && Number.isInteger(n) && n > 0) out[key] = n;
  return out;
}

function cleanStats(value) {
  const out = {};
  if (value && typeof value === "object") for (const [key, n] of Object.entries(value)) if (Number.isFinite(n) && n >= 0) out[key] = n;
  return out;
}
const bump = (save, key, n = 1) => ({ ...(save.stats || {}), [key]: ((save.stats || {})[key] || 0) + n });
// Several counters at once: bumps(save, { hires: 3, "hire:barista": 3 }).
const bumps = (save, add) => { const stats = { ...(save.stats || {}) }; for (const [key, n] of Object.entries(add)) stats[key] = (stats[key] || 0) + n; return stats; };

export const owned = (save, id) => save.staff[id] || 0;
export const has = (save, id) => save.upgrades.includes(id);
export const placed = (save, id) => (save.decor || []).includes(id);
// All sales multiplier from the interior pieces you own.
export const decorMultiplier = (save) => 1 + DECOR_BONUS * (save.decor || []).filter((id) => decorById.has(id)).length + STYLE_BONUS * boughtStyles(save);
const achievementById = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));
export const achieveMultiplier = (save) => 1 + ACHIEVE_BONUS * (save.achieved || []).filter((id) => achievementById.has(id)).length;

// ---- cafe level ----
// Level from total XP (level 1 at 0 XP), with how far it is into the current level.
export function levelInfo(xp = 0) {
  let level = 1, left = Math.max(0, xp || 0);
  while (left >= xpToNext(level) && level < 999) { left -= xpToNext(level); level++; }
  return { level, into: left, need: xpToNext(level), share: left / xpToNext(level) };
}
export const levelOf = (save) => levelInfo(save.xp).level;
export const levelMultiplier = (save) => 1 + LEVEL_BONUS * (levelOf(save) - 1);
export const levelGift = (save, level) => Math.max(LEVEL_GIFT_MIN * level, rates(save).perSec * LEVEL_GIFT_SEC);
// Add XP; every level reached pays its gift (worked out with the new level's bonus already in).
export function addXp(save, n) {
  if (!(n > 0)) return save;
  const before = levelOf(save);
  let next = { ...save, xp: (save.xp || 0) + n };
  const after = levelOf(next);
  for (let level = before + 1; level <= after; level++) next = earn(next, levelGift(next, level));
  return next;
}
// What opens at a level: recipes, an oven slot, a bigger order board.
export function unlocksAt(level) {
  const out = RECIPES.filter((recipe) => recipe.level === level).map((recipe) => ({ kind: "recipe", id: recipe.id, name: recipe.name }));
  if (level > 1 && OVEN_LEVELS.includes(level)) out.push({ kind: "oven", name: "오븐 한 칸" });
  const board = ORDER_SLOTS.find(([from]) => from === level);
  if (board && level > 1) out.push({ kind: "orders", name: `주문 ${board[1]}칸` });
  return out;
}

// ---- efficiency jumps ----
// The line multiplier from owning `have` units, and the next jump (null after the last one).
export function milestoneX(have) {
  let x = 1;
  for (const [own, mult] of MILESTONES) if (have >= own) x *= mult;
  return x;
}
export function nextMilestone(have) {
  const index = MILESTONES.findIndex(([own]) => own > have);
  if (index < 0) return null;
  const from = index ? MILESTONES[index - 1][0] : 0;
  const [at, x] = MILESTONES[index];
  return { at, x, from, share: (have - from) / (at - from) };
}
// Jumps reached by going from `before` to `after` units: [{ at, x }].
export const milestonesCrossed = (before, after) => MILESTONES.filter(([own]) => before < own && after >= own).map(([at, x]) => ({ at, x }));

export function starMultiplier(save) {
  return 1 + save.stars * STAR_BONUS;
}

// Earnings per second (without a rush) and per hand-made cup, plus each line's share.
export function rates(save) {
  const keep = starMultiplier(save) * decorMultiplier(save) * levelMultiplier(save) * souvenirMultiplier(save);
  let all = keep * achieveMultiplier(save);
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
    lineX[line.id] = (lineX[line.id] || 1) * milestoneX(owned(save, line.id));
    const value = line.rate * owned(save, line.id) * lineX[line.id] * all;
    lines[line.id] = value;
    perSec += value;
  }
  const perTap = TAP_BASE * tapX * keep + perSec * tapRate;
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
  const next = { ...addXp(earn(current, amount), XP.cup * count), cups: current.cups + count };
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
  return addXp({ ...current, cash: Math.max(0, current.cash - cost), staff: { ...current.staff, [id]: have + count }, stats: bumps(current, { hires: count, [`hire:${id}`]: count }) }, XP.hire * count);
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
  return addXp({ ...current, cash: current.cash - upgrade.cost, upgrades: [...current.upgrades, id], stats: bump(current, "buys") }, XP.upgrade);
}

// Interior pieces: bought once for this shop (a move to a new town starts the interior over).
export function buyDecor(save, id, now = Date.now()) {
  const item = decorById.get(id);
  if (!item) throw new Error("없는 인테리어입니다.");
  const current = advance(save, now);
  if (placed(current, id) || current.cash < item.cost) return current;
  // A new wall or floor style goes up straight away.
  const looks = item.kind ? { ...(current.looks || {}), [item.kind]: id } : current.looks;
  return addXp({ ...current, cash: current.cash - item.cost, decor: [...(current.decor || []), id], looks, stats: bump(current, "decorBuys") }, XP.decor);
}
// Switch the wall or floor to a style you own (null = the shop's original), or a piece of furniture to one of its styles.
export function setLook(save, kind, id) {
  if (decorById.get(kind)?.styles) {
    if (!hasStyle(save, kind, id)) return save;
    const looks = { ...(save.looks || {}) };
    if (id === baseStyle(kind)) delete looks[kind]; else looks[kind] = id;
    return { ...save, looks, stats: bump(save, "looks") };
  }
  if (kind !== "wall" && kind !== "floor") return save;
  if (id !== null && (!placed(save, id) || decorById.get(id)?.kind !== kind)) return save;
  const looks = { ...(save.looks || {}) };
  if (id) looks[kind] = id; else delete looks[kind];
  save = { ...save, stats: bump(save, "looks") };
  return { ...save, looks };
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
    return { save: addXp({ ...earn(current, tip), regulars: current.regulars + 1 }, XP.regular), kind: "tip", amount: tip };
  }
  const length = rushLength(current);
  return { save: addXp({ ...current, regulars: current.regulars + 1, rush: { until: now + length, x: RUSH_X } }, XP.regular), kind: "rush", amount: length };
}

// ---- saying hello to a guest (clicking one) ----
// The first click on a guest each visit: a small tip, some XP and the count for the achievement.
export function pokeGuest(save, now = Date.now()) {
  const current = advance(save, now);
  const { perSec, perTap } = rates(current);
  const amount = Math.max(perTap * 5, perSec * 5);
  return { save: addXp({ ...earn(current, amount), stats: bump(current, "pokes") }, XP.poke), amount };
}

// ---- golden beans ----
// A caught bean: a pile of money (60%), a rush ×3 for 30 s (25%), or a 15 s tap fever (15%, kept on screen only).
export function catchBean(save, now = Date.now(), random = Math.random) {
  const current = advance(save, now);
  const { perSec, perTap } = rates(current);
  const stats = bump(current, "beans");
  const gain = (next) => addXp(next, XP.bean);
  const roll = random();
  if (roll < 0.6) {
    const amount = Math.max(3000, perSec * 120 + perTap * 30);
    return { save: gain({ ...earn(current, amount), stats }), kind: "cash", amount };
  }
  if (roll < 0.85 && !rushActive(current, now)) return { save: gain({ ...current, stats, rush: { until: now + 30000, x: 3 } }), kind: "rush", amount: 30000 };
  return { save: gain({ ...current, stats }), kind: "fever", amount: FEVER_MS, x: FEVER_X };
}

// ---- street events ----
// A goal event met in time pays some minutes of sales, once per event (`eventDone` keeps the last one's key).
export const EVENT_REWARD_MIN = 2e4;
export function claimEvent(save, event, now = Date.now()) {
  if (!event?.goal || save.eventDone === event.key) return { save, amount: 0 };
  const current = advance(save, now);
  const amount = Math.max(EVENT_REWARD_MIN, rates(current).perSec * event.rewardSec);
  return { save: addXp({ ...earn(current, amount), eventDone: event.key, stats: bump(current, "events") }, XP.event), amount };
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
// ---- daily missions: MISSIONS_PER_DAY picked at random each morning from the kinds the cafe can do right now
// (a recipe it can bake, a line it owns, teams for expeditions…), with goals sized to the shop. They are stored in
// `today.missions`, so they stay the same all day.
const MISSION_KINDS = [
  { key: "cups", name: "커피 {n}잔 직접 내리기", stat: "cups", goals: () => [30, 60, 100, 150] },
  { key: "earn", name: "매출 {n}원 올리기", stat: "allTime", money: true, goals: (save) => [10, 20, 40].map((min) => niceNumber(Math.max(1e4, rates(save).perSec * min * 60))) },
  { key: "hires", name: "직원·설비 {n}개 늘리기", stat: "hires", goals: () => [5, 10, 20, 30] },
  ...STAFF.map((line) => ({ key: `hire:${line.id}`, group: "hire", name: `${line.name} {n}개 늘리기`, stat: `hire:${line.id}`, goals: () => [2, 3, 5, 10], when: (save) => owned(save, line.id) > 0 })),
  { key: "buys", name: "업그레이드 {n}개 사기", stat: "buys", goals: () => [1, 2, 3], when: (save) => upgradesOnOffer(save).length >= 3 },
  { key: "decorBuys", name: "인테리어 {n}개 들이기", stat: "decorBuys", goals: () => [1, 2], when: (save) => DECOR.some((item) => !placed(save, item.id)) },
  { key: "looks", name: "가구·벽지 스타일 {n}번 바꾸기", stat: "looks", goals: () => [2, 3, 5], when: (save) => (save.decor || []).length >= 3 },
  { key: "beans", name: "황금 원두 {n}개 줍기", stat: "beans", goals: () => [1, 2, 3] },
  { key: "combo", name: "콤보 {n} 달성하기", stat: "combo", goals: () => [20, 40, 70, 100] },
  { key: "regulars", name: "단골 손님 {n}명 맞이하기", stat: "regulars", goals: () => [1, 2, 3] },
  { key: "pokes", name: "손님 {n}명 콕 찌르기", stat: "pokes", goals: () => [3, 5, 10] },
  { key: "events", name: "거리 이벤트 {n}번 해내기", stat: "events", goals: () => [1, 2] },
  { key: "bakes", name: "오븐에서 {n}판 꺼내기", stat: "bakes", goals: () => [3, 6, 10], when: (save) => ovenSlots(save) > 0 },
  ...RECIPES.map((recipe) => ({ key: `bake:${recipe.id}`, group: "bake", name: `${recipe.name} {n}판 굽기`, stat: `bake:${recipe.id}`, goals: () => [1, 2, 3], when: (save) => ovenSlots(save) > 0 && levelOf(save) >= recipe.level })),
  { key: "sold", name: "진열장 빵 {n}개 팔기", stat: "sold", goals: () => [10, 20, 40], when: (save) => ovenSlots(save) > 0 },
  { key: "orders", name: "주문 {n}건 배달하기", stat: "orders", goals: () => [2, 4, 6] },
  { key: "sent", name: "탐험대 {n}번 보내기", stat: "sent", goals: () => [1, 2, 3], when: (save) => teams(save) > 0 },
  { key: "trips", name: "탐험대 {n}팀 맞이하기", stat: "trips", goals: () => [1, 2], when: (save) => teams(save) > 0 },
  { key: "gearBuys", name: "탐험 장비 {n}번 강화하기", stat: "gearBuys", goals: () => [1], when: (save) => teams(save) > 0 && gearLv(save) < TRIP_GEAR_MAX },
  { key: "trains", name: "매니저 {n}번 교육하기", stat: "trains", goals: () => [1, 2], when: (save) => MANAGERS.some((m) => managerLv(save, m.id) > 0 && managerLv(save, m.id) < MANAGER_MAX) },
];
const missionKind = new Map(MISSION_KINDS.map((kind) => [kind.key, kind]));
// 1, 2, 2.5, 5 × a power of ten, for goals that read well.
function niceNumber(n) {
  const p = 10 ** Math.floor(Math.log10(n));
  return [1, 2, 2.5, 5, 10].map((x) => x * p).find((x) => x >= n * 0.999) || 10 * p;
}
const statNow = (save, stat) => (stat === "cups" ? save.cups : stat === "regulars" ? save.regulars : stat === "allTime" ? save.allTime : (save.stats || {})[stat] || 0);
export const missionsOpen = (save) => MISSION_KINDS.filter((kind) => !kind.when || kind.when(save));
function pickMissions(save, day) {
  let h = hashText(`missions-${day}`);
  const next = (n) => { const v = h % n; h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; return v; };
  const pool = missionsOpen(save);
  const out = [];
  const groups = new Set();
  while (out.length < MISSIONS_PER_DAY && pool.length) {
    const kind = pool.splice(next(pool.length), 1)[0];
    const group = kind.group || kind.key;
    if (groups.has(group)) continue; // at most one "bake a recipe" and one "grow a line" a day
    groups.add(group);
    const goals = kind.goals(save);
    out.push({ id: kind.key, goal: goals[next(goals.length)] });
  }
  return out;
}
// Today's missions with their names and what they count.
export function missionsFor(save) {
  return (save.today?.missions || []).map(({ id, goal }) => {
    const kind = missionKind.get(id);
    if (!kind) return null;
    return { id, goal, stat: kind.stat, icon: kind.group || kind.key, name: kind.name.replace("{n}", kind.money ? won(goal) : goal.toLocaleString("ko-KR")) };
  }).filter(Boolean);
}

// Make sure `today` is today's: a new day starts counting from the current numbers and draws its missions.
export function startDay(save, now = Date.now()) {
  const day = dayKey(now);
  if (save.today?.day === day && save.today.missions) return save;
  const base = { ...(save.stats || {}), cups: save.cups, regulars: save.regulars, allTime: save.allTime };
  // Same day from before missions were stored: keep its counters and what was claimed.
  const kept = save.today?.day === day ? save.today : { day, base, claimed: [], combo: 0 };
  return { ...save, today: { ...kept, base: { ...base, ...kept.base }, missions: pickMissions(save, day) } };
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
  const list = missionsFor(current);
  const mission = list.find((m) => m.id === id);
  if (!mission || current.today.claimed.includes(id) || missionProgress(current, mission) < mission.goal) return { save: current, amount: 0 };
  const claimed = [...current.today.claimed, id];
  const all = list.every((m) => claimed.includes(m.id));
  let amount = missionReward(current);
  if (all) amount += missionReward(current, ALL_MISSIONS_BONUS_SEC);
  const stats = bump(current, "missions");
  return { save: addXp({ ...earn(current, amount), today: { ...current.today, claimed }, stats }, XP.mission * (all ? 2 : 1)), amount, all };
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
  const stats = bumps(current, { logins: 1 });
  stats.bestStreak = Math.max(stats.bestStreak || 0, streak);
  return { save: addXp({ ...earn(current, amount), login: { day, streak }, stats }, XP.login), amount, streak };
}

// ---- achievements ----
export function achievementValue(save, stat) {
  if (stat === "allTime") return save.allTime;
  if (stat === "towns") return save.towns;
  if (stat === "level") return levelOf(save);
  if (stat === "decor") return (save.decor || []).filter((id) => decorById.has(id)).length;
  if (stat === "styles") return stylesOwned(save);
  if (stat === "souvenirs") return (save.souvenirs || []).length;
  if (stat === "staffRun") return Object.values(save.staff || {}).reduce((a, b) => a + b, 0);
  if (stat === "gear") return gearLv(save);
  if (stat === "managers") return MANAGERS.filter((m) => hired(save, m.id)).length;
  if (stat === "recipes") return RECIPES.filter((recipe) => ((save.stats || {})[`bake:${recipe.id}`] || 0) > 0).length;
  if (stat === "lines") return STAFF.filter((line) => owned(save, line.id) > 0).length;
  if (stat === "stars") return save.stars || 0;
  return statNow(save, stat);
}
// Record every achievement that is now reached; returns the save (unchanged object if nothing new) and the new ones.
export function checkAchievements(save) {
  const have = new Set(save.achieved || []);
  const fresh = ACHIEVEMENTS.filter((a) => !have.has(a.id) && achievementValue(save, a.stat) >= a.goal);
  if (!fresh.length) return { save, fresh };
  return { save: { ...save, achieved: [...(save.achieved || []), ...fresh.map((a) => a.id)] }, fresh };
}

// ---- kitchen ----
export const ovenSlots = (save) => OVEN_LEVELS.filter((level) => levelOf(save) >= level).length;
export const recipesOpen = (save) => RECIPES.filter((recipe) => levelOf(save) >= recipe.level);
export const recipeOf = (id) => recipeById.get(id);
// What one piece sells for now: a share of the shop's sales over the baking time.
export const pieceValue = (save, recipe) => Math.max(recipe.min, rates(save).perSec * recipe.sec * PIECE_SHARE / recipe.yield);
// How long a batch takes (the baker manager's level makes it shorter), and what one piece sells for in the showcase
// (the seller's level raises it).
export const bakeMs = (save, recipe) => Math.round(recipe.sec * 1000 * managerBoost(save, "baker"));
export const sellValue = (save, recipe) => pieceValue(save, recipe) * managerBoost(save, "seller");
export function ovensDone(save, now = Date.now()) {
  return (save.ovens || []).filter((oven) => oven && oven.end <= now).length;
}
export function bake(save, slot, recipeId, now = Date.now()) {
  const recipe = recipeById.get(recipeId);
  if (!recipe || levelOf(save) < recipe.level || !(slot >= 0 && slot < ovenSlots(save)) || (save.ovens || [])[slot]) return save;
  const current = advance(save, now);
  const ovens = Array.from({ length: ovenSlots(current) }, (_, i) => (current.ovens || [])[i] || null);
  const ms = bakeMs(current, recipe);
  ovens[slot] = { r: recipe.id, end: now + ms, ms };
  return { ...current, ovens };
}
// Take finished batches out (one slot, or all of them): the pieces go to the showcase.
export function collectOvens(save, now = Date.now(), slot = null) {
  const current = advance(save, now);
  const ovens = [...(current.ovens || [])];
  const stock = { ...(current.stock || {}) };
  let xp = 0, batches = 0;
  const got = {};
  ovens.forEach((oven, i) => {
    if (!oven || oven.end > now || (slot !== null && slot !== i)) return;
    const recipe = recipeById.get(oven.r);
    stock[recipe.id] = (stock[recipe.id] || 0) + recipe.yield;
    got[recipe.id] = (got[recipe.id] || 0) + recipe.yield;
    xp += recipe.xp;
    batches++;
    ovens[i] = null;
  });
  if (!batches) return { save: current, got, batches };
  const counts = { bakes: batches };
  for (const [key, n] of Object.entries(got)) counts[`bake:${key}`] = n / recipeById.get(key).yield;
  return { save: addXp({ ...current, ovens, stock, stats: bumps(current, counts) }, xp), got, batches, xp };
}
export function sellStock(save, now = Date.now(), id = null) {
  const current = advance(save, now);
  const stock = { ...(current.stock || {}) };
  let amount = 0, pieces = 0;
  for (const [key, n] of Object.entries(stock)) {
    if (id && key !== id) continue;
    amount += sellValue(current, recipeById.get(key)) * n;
    pieces += n;
    delete stock[key];
  }
  if (!pieces) return { save: current, amount: 0, pieces };
  return { save: { ...earn(current, amount), stock, stats: bump(current, "sold", pieces) }, amount, pieces };
}
export const stockValue = (save) => Object.entries(save.stock || {}).reduce((sum, [key, n]) => sum + sellValue(save, recipeById.get(key)) * n, 0);

// ---- order board ----
export const boardSize = (save) => ORDER_SLOTS.filter(([from]) => levelOf(save) >= from).at(-1)[1];
// The order with this number, made from what the cafe can bake at `level` (the same number always gives the same order).
export function makeOrder(id, level) {
  let h = hashText(`order-${id}`);
  const next = (n) => { const v = h % n; h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; return v; };
  const open = RECIPES.filter((recipe) => level >= recipe.level);
  const kinds = Math.min(open.length, 1 + next(level < 4 ? 1 : level < 10 ? 2 : 3));
  const items = {};
  // Newer recipes are picked more often.
  const pool = open.flatMap((recipe, i) => Array(i + 1).fill(recipe));
  for (let tries = 0; Object.keys(items).length < kinds && tries < 12; tries++) {
    const recipe = pool[next(pool.length)];
    if (!items[recipe.id]) items[recipe.id] = 1 + next(Math.max(1, recipe.yield));
  }
  return { id, guest: GUESTS[next(GUESTS.length)].id, items };
}
// New orders arrive every ORDER_EVERY_MS while the board has room (also while you are away). The first visit starts with two.
export function refillOrders(save, now = Date.now()) {
  const size = boardSize(save);
  let orders = save.orders || [];
  let at = Number.isFinite(save.orderAt) ? save.orderAt : now - 2 * ORDER_EVERY_MS;
  let seq = save.orderSeq || 0;
  if (orders.length >= size) return save.orderAt === now ? save : { ...save, orderAt: Math.max(at, now) };
  const level = levelOf(save);
  orders = [...orders];
  while (orders.length < size && at + ORDER_EVERY_MS <= now) {
    at += ORDER_EVERY_MS;
    orders.push(makeOrder(++seq, level));
  }
  if (orders.length >= size) at = now;
  return { ...save, orders, orderSeq: seq, orderAt: at };
}
export const nextOrderIn = (save, now = Date.now()) => (save.orders || []).length >= boardSize(save) ? null : Math.max(0, (save.orderAt ?? now) + ORDER_EVERY_MS - now);
export function orderReward(save, order) {
  let amount = 0, xp = 5;
  for (const [key, n] of Object.entries(order.items)) {
    const recipe = recipeById.get(key);
    amount += pieceValue(save, recipe) * n * ORDER_X;
    xp += Math.round(recipe.xp * n / recipe.yield * 2);
  }
  return { amount: amount * managerBoost(save, "courier"), xp };
}
// Orders are baked on their own, just for that order (the ovens bake for the showcase only): press 굽기 on the order,
// wait its time (every batch it needs, one after another; the baker's level makes it shorter), then deliver.
export const orderMs = (save, order) => Object.entries(order.items)
  .reduce((sum, [key, n]) => { const recipe = recipeById.get(key); return sum + Math.ceil(n / recipe.yield) * bakeMs(save, recipe); }, 0);
export const orderReady = (order, now = Date.now()) => Number.isFinite(order.bake) && order.bake <= now;
export function startOrder(save, id, now = Date.now()) {
  const current = refillOrders(advance(save, now), now);
  const order = current.orders.find((o) => o.id === id);
  if (!order || Number.isFinite(order.bake)) return current;
  const ms = orderMs(current, order);
  return { ...current, orders: current.orders.map((o) => (o.id === id ? { ...o, bake: now + ms, ms } : o)) };
}
export function deliverOrder(save, id, now = Date.now()) {
  const current = refillOrders(advance(save, now), now);
  const order = current.orders.find((o) => o.id === id);
  if (!order || !orderReady(order, now)) return { save: current, amount: 0 };
  const { amount, xp } = orderReward(current, order);
  const orders = current.orders.filter((o) => o.id !== id);
  // A full board was waiting: the next order starts counting now.
  const orderAt = current.orders.length >= boardSize(current) ? now : current.orderAt;
  return { save: addXp({ ...earn(current, amount), orders, orderAt, stats: bump(current, "orders") }, xp), amount, xp, order };
}
export function skipOrder(save, id, now = Date.now()) {
  const current = refillOrders(advance(save, now), now);
  if (!current.orders.some((o) => o.id === id)) return current;
  const orderAt = current.orders.length >= boardSize(current) ? now : current.orderAt;
  return { ...current, orders: current.orders.filter((o) => o.id !== id), orderAt };
}

// ---- managers ----
export const managerOf = (id) => managerById.get(id);
export const hired = (save, id) => typeof (save.managers || {})[id] === "boolean";
export const managerOn = (save, id) => (save.managers || {})[id] === true;
export const managerCost = (save, id) => { const m = managerById.get(id); return Math.max(m.floor, rates(save).perSec * m.min * 60); };
// A hired manager's level (1…MANAGER_MAX; 0 = not hired), what it does to their part of the bakery, and the next level's price.
export const managerLv = (save, id) => (hired(save, id) ? Math.min(MANAGER_MAX, (save.managerLv || {})[id] || 1) : 0);
export const managerBoost = (save, id, lv = managerLv(save, id)) => 1 + MANAGER_STEP[id] * Math.max(0, lv - 1);
export const managerLvCost = (save, id) => managerCost(save, id) * MANAGER_LV_PRICE ** managerLv(save, id);
export function trainManager(save, id, now = Date.now()) {
  const current = advance(save, now);
  const lv = managerLv(current, id);
  const cost = managerLvCost(current, id);
  if (!lv || lv >= MANAGER_MAX || current.cash < cost) return current;
  return addXp({ ...current, cash: current.cash - cost, managerLv: { ...(current.managerLv || {}), [id]: lv + 1 }, stats: bump(current, "trains") }, XP.upgrade);
}
export function hireManager(save, id, now = Date.now()) {
  const m = managerById.get(id);
  if (!m) throw new Error("없는 매니저입니다.");
  const current = advance(save, now);
  const cost = managerCost(current, id);
  if (hired(current, id) || levelOf(current) < m.level || current.cash < cost) return current;
  return addXp({ ...current, cash: current.cash - cost, managers: { ...(current.managers || {}), [id]: true }, managedAt: current.managedAt ?? now }, XP.upgrade);
}
export function toggleManager(save, id, now = Date.now()) {
  if (!hired(save, id)) return save;
  return { ...save, managers: { ...save.managers, [id]: !managerOn(save, id) }, managedAt: save.managedAt ?? now };
}
// Is there something for a manager to do right now?
export function managerWork(save, now = Date.now()) {
  if (managerOn(save, "baker") && (save.ovens || []).some((oven) => oven && oven.end <= now)) return true;
  if (managerOn(save, "courier") && (save.orders || []).some((order) => !Number.isFinite(order.bake) || orderReady(order, now))) return true;
  if (managerOn(save, "seller") && Object.values(save.stock || {}).some((n) => n > 0)) return true;
  return false;
}
// Let the managers work from where they stopped up to `now`, step by step (an order every ORDER_EVERY_MS can arrive
// in between), at most OFFLINE_CAP_MS back. Returns the save and what they did.
export function runManagers(save, now = Date.now()) {
  const did = { batches: 0, orders: 0, sold: 0, amount: 0 };
  const any = MANAGERS.some((m) => managerOn(save, m.id));
  if (!any) return { save: save.managedAt === null ? save : { ...save, managedAt: null }, did };
  let current = advance(save, now);
  const from = Math.max(save.managedAt ?? now, now - OFFLINE_CAP_MS);
  for (let t = Math.min(now, from + ORDER_EVERY_MS); ; t = Math.min(now, t + ORDER_EVERY_MS)) {
    if (managerOn(current, "baker")) {
      const ovens = [...(current.ovens || [])];
      const stock = { ...(current.stock || {}) };
      let batches = 0;
      const counts = {};
      ovens.forEach((oven, i) => {
        if (!oven || oven.end > t) return;
        const recipe = recipeById.get(oven.r);
        const ms = bakeMs(current, recipe);
        let end = Math.max(oven.end, from);
        for (let k = 0; end <= t && k < 2000; k++) { stock[recipe.id] = (stock[recipe.id] || 0) + recipe.yield; batches++; counts[`bake:${recipe.id}`] = (counts[`bake:${recipe.id}`] || 0) + 1; end += ms; }
        ovens[i] = { r: recipe.id, end, ms };
      });
      if (batches) { current = { ...current, ovens, stock, stats: bumps(current, { ...counts, bakes: batches }) }; did.batches += batches; }
    }
    current = refillOrders(current, t);
    if (managerOn(current, "courier")) {
      // Deliver what is done, then start every order that is still waiting.
      for (const order of [...current.orders]) {
        if (!orderReady(order, t)) continue;
        const xpBefore = current.xp;
        const result = deliverOrder(current, order.id, t);
        if (!result.amount) continue;
        // Half the XP for an order a manager delivered.
        current = { ...result.save, xp: xpBefore + Math.floor((result.save.xp - xpBefore) / 2) };
        did.orders++; did.amount += result.amount;
      }
      for (const order of current.orders) if (!Number.isFinite(order.bake)) current = startOrder(current, order.id, t);
    }
    if (managerOn(current, "seller")) {
      // The showcase is for sale only, so the seller sells all of it.
      let amount = 0, pieces = 0;
      for (const [key, n] of Object.entries(current.stock || {})) { amount += sellValue(current, recipeById.get(key)) * n; pieces += n; }
      if (pieces) { current = { ...earn(current, amount), stock: {}, stats: bump(current, "sold", pieces) }; did.sold += pieces; did.amount += amount; }
    }
    if (t >= now) break;
  }
  return { save: { ...current, managedAt: now }, did };
}

// ---- expeditions ----
export const tripOf = (id) => tripById.get(id);
export const teams = (save) => TEAM_LEVELS.filter((level) => levelOf(save) >= level).length;
// Expedition gear, bought with money Lv 1 → TRIP_GEAR_MAX: each level above 1 adds to the prize, shortens the trip and
// makes a souvenir likelier. The next level costs TRIP_GEAR_COST minutes of sales × TRIP_GEAR_PRICE^level.
export const gearLv = (save) => Math.min(TRIP_GEAR_MAX, Math.max(1, save.gear || 1));
export const gearBoost = (save, lv = gearLv(save)) => ({
  prize: 1 + TRIP_GEAR.prize * (lv - 1), time: 1 - TRIP_GEAR.time * (lv - 1), find: TRIP_GEAR.find * (lv - 1),
});
export const gearCost = (save) => Math.max(2e5, rates(save).perSec * TRIP_GEAR_COST * 60) * TRIP_GEAR_PRICE ** gearLv(save);
export function buyGear(save, now = Date.now()) {
  const current = advance(save, now);
  const lv = gearLv(current);
  const cost = gearCost(current);
  if (lv >= TRIP_GEAR_MAX || current.cash < cost || teams(current) < 1) return current;
  return addXp({ ...current, cash: current.cash - cost, gear: lv + 1, stats: bump(current, "gearBuys") }, XP.upgrade);
}
export const tripMs = (save, trip) => Math.round(trip.min * 60000 * gearBoost(save).time);
export const tripPrize = (save, trip) => Math.max(2e4, rates(save).perSec * trip.min * 60 * trip.share) * gearBoost(save).prize;
export const tripFind = (save, trip) => Math.min(0.95, trip.find + gearBoost(save).find);
export const tripAway = (save, id) => (save.trips || []).some((away) => away && away.id === id);
export const souvenirMultiplier = (save) => 1 + SOUVENIR_BONUS * (save.souvenirs || []).filter((id) => souvenirIds.has(id)).length;
export function sendTrip(save, slot, id, now = Date.now()) {
  const trip = tripById.get(id);
  // One team per region at a time.
  if (!trip || levelOf(save) < trip.level || !(slot >= 0 && slot < teams(save)) || (save.trips || [])[slot] || tripAway(save, id)) return save;
  const current = advance(save, now);
  const trips = Array.from({ length: teams(current) }, (_, i) => (current.trips || [])[i] || null);
  trips[slot] = { id, start: now, end: now + tripMs(current, trip), prize: tripPrize(current, trip) };
  return { ...current, trips, stats: bump(current, "sent") };
}
// A team that is back: its money and XP, and with luck a souvenir from that region you do not have yet.
export function returnTrip(save, slot, now = Date.now(), random = Math.random) {
  const current = advance(save, now);
  const away = (current.trips || [])[slot];
  if (!away || away.end > now) return { save: current, amount: 0 };
  const trip = tripById.get(away.id);
  const trips = [...current.trips];
  trips[slot] = null;
  const missing = trip.souvenirs.map(([sid]) => `${trip.id}:${sid}`).filter((key) => !(current.souvenirs || []).includes(key));
  const souvenir = missing.length && random() < tripFind(current, trip) ? missing[Math.floor(random() * missing.length)] : null;
  const next = { ...earn(current, away.prize), trips, stats: bump(current, "trips"), souvenirs: souvenir ? [...(current.souvenirs || []), souvenir] : current.souvenirs || [] };
  return { save: addXp(next, trip.xp), amount: away.prize, xp: trip.xp, souvenir, trip };
}

// ---- new town (prestige) ----
export function starsFor(allTime) {
  return Math.floor(Math.cbrt(allTime / STAR_UNIT));
}
export function starsOnOffer(save) {
  return Math.max(0, starsFor(save.allTime) - save.stars);
}
// Sell this shop and open again in a new town: keep reputation stars, lifetime sales, level, souvenirs and counters,
// start fresh with everything else: interior (every piece has one more style to pick from in the new shop), bakery
// (ovens, showcase, order board, managers and their levels) and expeditions (teams away, gear).
export function openNewTown(save, now = Date.now()) {
  const current = advance(save, now);
  const gain = starsOnOffer(current);
  if (gain < 1) return current;
  return {
    ...current, cash: 0, run: 0, staff: {}, upgrades: [], rush: null, decor: [], looks: {},
    ovens: [], stock: {}, orders: [], orderAt: null, managers: {}, managerLv: {}, managedAt: null, trips: [], gear: 1,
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
