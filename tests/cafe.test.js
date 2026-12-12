import test from "node:test";
import assert from "node:assert/strict";
import {
  advance, affordable, buyDecor, buyStaff, buyUpgrade, catchBean, catchUp, checkAchievements, claimLogin, claimMission,
  comboMultiplier, dayKey, loginDue, missionProgress, missionsFor, rates as ratesOf, startDay, newSave, openNewTown, preferred, price, rates, serveRegular,
  starsOnOffer, tap, upgradesOnOffer, validateSave, won,
} from "../src/cafe/model.js";
import { DECOR, DECOR_BONUS, MISSIONS_PER_DAY, OFFLINE_CAP_MS, STAFF, STAR_UNIT, TAP_BASE, UPGRADES } from "../src/cafe/data.js";
import { createCafeStore } from "../src/cafe/store.js";

const T0 = Date.parse("2026-12-04T00:00:00Z");
const copy = (value) => structuredClone(value);
const lock = (_id, action) => action();

test("cafe content ids are unique", () => {
  assert.equal(new Set(STAFF.map((line) => line.id)).size, STAFF.length);
  assert.equal(new Set(UPGRADES.map((upgrade) => upgrade.id)).size, UPGRADES.length);
});

test("tapping sells hand-made coffee and buying staff earns over time", () => {
  let save = newSave(T0);
  save = tap(save, T0, 20);
  assert.equal(save.cash, TAP_BASE * 20);
  save = buyStaff(save, "parttimer", 1, T0);
  assert.equal(save.staff.parttimer, 1);
  assert.equal(save.cash, TAP_BASE * 20 - 15000);
  const later = advance(save, T0 + 10000);
  assert.equal(later.cash, save.cash + 1000);
  assert.equal(later.allTime, save.allTime + 1000);
});

test("prices follow a geometric series and max buys what you can afford", () => {
  const line = STAFF[0];
  assert.equal(Math.round(price(line, 0, 2)), Math.round(line.cost + line.cost * 1.15));
  const n = affordable(line, 3, 1e6);
  assert.ok(price(line, 3, n) <= 1e6 && price(line, 3, n + 1) > 1e6);
  const save = buyStaff({ ...newSave(T0), cash: 1e6 }, "parttimer", "max", T0);
  assert.equal(save.staff.parttimer, affordable(line, 0, 1e6));
  assert.equal(buyStaff({ ...newSave(T0), cash: 10 }, "parttimer", 1, T0).staff.parttimer, undefined, "cannot go into debt");
});

test("upgrades unlock by ownership and double a line", () => {
  let save = buyStaff({ ...newSave(T0), cash: 1e7 }, "parttimer", 1, T0);
  const offer = upgradesOnOffer(save).map((u) => u.id);
  assert.ok(offer.includes("parttimer-1"));
  assert.ok(!offer.includes("parttimer-2"));
  const before = rates(save).perSec;
  save = buyUpgrade(save, "parttimer-1", T0);
  assert.equal(rates(save).perSec, before * 2);
});

test("time away counts at most 12 hours", () => {
  const save = buyStaff({ ...newSave(T0), cash: 15000 }, "parttimer", 1, T0);
  const { save: back, gained } = catchUp(save, T0 + 3 * OFFLINE_CAP_MS);
  assert.equal(gained, 100 * OFFLINE_CAP_MS / 1000);
  assert.equal(back.at, T0 + 3 * OFFLINE_CAP_MS);
});

test("a regular customer tips or starts a rush that ends on time", () => {
  let save = buyStaff({ ...newSave(T0), cash: 1e6 }, "parttimer", 10, T0);
  const tip = serveRegular(save, T0, () => 0.1);
  assert.equal(tip.kind, "tip");
  assert.ok(tip.save.cash > save.cash);
  const rush = serveRegular(save, T0, () => 0.9);
  assert.equal(rush.kind, "rush");
  const perSec = rates(rush.save).perSec;
  const after = advance(rush.save, rush.save.rush.until + 10000);
  const expected = perSec * 5 * (rush.amount / 1000) + perSec * 10;
  assert.ok(Math.abs(after.cash - rush.save.cash - expected) < 1e-6 * expected);
  assert.equal(after.rush, null);
});

test("opening in a new town keeps stars and lifetime sales, resets the shop", () => {
  const rich = { ...newSave(T0), cash: 5, run: 8 * STAR_UNIT, allTime: 8 * STAR_UNIT, staff: { parttimer: 3 }, upgrades: ["parttimer-1"] };
  assert.equal(starsOnOffer(rich), 2);
  const next = openNewTown(rich, T0);
  assert.equal(next.stars, 2);
  assert.equal(next.towns, 1);
  assert.equal(next.cash, 0);
  assert.deepEqual(next.staff, {});
  assert.equal(next.allTime, rich.allTime);
  assert.equal(rates(next).perTap, TAP_BASE * 1.04);
  assert.equal(openNewTown(next, T0), next, "no stars on offer: nothing happens");
});

test("old or partial saves are read without losing fields", () => {
  const save = validateSave({ version: 1, id: "x", cash: 12, staff: { parttimer: 2, bad: -1 }, upgrades: ["a", "a"], extra: { keep: true } });
  assert.equal(save.id, "main");
  assert.deepEqual(save.staff, { parttimer: 2 });
  assert.deepEqual(save.upgrades, ["a"]);
  assert.deepEqual(save.extra, { keep: true });
  assert.throws(() => validateSave({ version: 2 }));
});

test("the save that sold more wins between devices", () => {
  const a = { ...newSave(T0), allTime: 100 };
  const b = { ...newSave(T0), allTime: 200 };
  assert.equal(preferred(a, b, T0), b);
  assert.equal(preferred(b, a, T0), b);
});

test("korean money units", () => {
  assert.equal(won(9999), "9,999");
  assert.equal(won(12345), "1.23만");
  assert.equal(won(123456789), "1.23억");
  assert.equal(won(1.5e13), "15.0조");
  assert.equal(won(2.5e18), "250경");
});

function memoryStorage() {
  const data = new Map();
  return { data, read: async (id) => copy(data.get(id)), write: async (id, value) => { data.set(id, copy(value)); } };
}
function memoryCloud() {
  const box = { row: null, writes: 0 };
  return {
    box,
    revision: async () => box.row?.revision ?? null,
    read: async () => copy(box.row),
    write: async (save, revision) => {
      if ((box.row?.revision || 0) !== revision) throw Object.assign(new Error("conflict"), { code: "CAFE_CONFLICT" });
      box.writes++;
      box.row = { payload: copy(save), revision: revision + 1 };
      return revision + 1;
    },
  };
}

test("a fresh device never writes an empty cafe over the account", async () => {
  const cloud = memoryCloud();
  const rich = { ...newSave(T0), cash: 999, allTime: 5000, staff: { parttimer: 4 } };
  cloud.box.row = { payload: rich, revision: 7 };
  let clock = T0 + 1000;
  const store = createCafeStore("u", { storage: memoryStorage(), cloud, lock, now: () => clock });
  await store.load();
  await store.sync();
  assert.equal(cloud.box.writes, 0);
  assert.equal(store.getSnapshot().save.staff.parttimer, 4);
  assert.equal(cloud.box.row.revision, 7);
});

test("loading or syncing without playing writes nothing", async () => {
  const cloud = memoryCloud();
  const store = createCafeStore("u", { storage: memoryStorage(), cloud, lock, now: () => T0 });
  await store.load();
  await store.sync();
  assert.equal(cloud.box.row, null);
});

test("two devices: the one that sold more is kept, the other becomes a recovery copy", async () => {
  const cloud = memoryCloud();
  let clock = T0;
  const now = () => clock;
  const a = createCafeStore("u", { storage: memoryStorage(), cloud, lock, now });
  const b = createCafeStore("u", { storage: memoryStorage(), cloud, lock, now });
  await a.load(); await b.load();
  a.act((save, t) => tap(save, t, 50));
  await a.sync();
  assert.equal(cloud.box.row.revision, 1);
  b.act((save, t) => tap(save, t, 5));
  clock += 1000;
  await b.sync();
  assert.equal(b.getSnapshot().save.cups, 50, "B takes A's bigger cafe");
  const exported = await b.exportBackup();
  assert.equal(exported.recovery.at(-1).save.cups, 5);
  b.act((save, t) => tap(save, t, 1));
  await b.sync();
  assert.equal(cloud.box.row.payload.cups, 51);
  assert.equal(cloud.box.row.revision, 2);
  await a.sync();
  assert.equal(a.getSnapshot().save.cups, 51);
});

test("interior pieces are bought once, add to all sales and move with you to a new town", () => {
  const t = 1e12;
  let save = { ...newSave(t), cash: DECOR[0].cost * 3, staff: { parttimer: 10 } };
  const before = rates(save).perSec;
  save = buyDecor(save, DECOR[0].id, t);
  assert.deepEqual(save.decor, [DECOR[0].id]);
  assert.equal(save.cash, DECOR[0].cost * 2);
  assert.ok(Math.abs(rates(save).perSec - before * (1 + DECOR_BONUS)) < 1e-6);
  assert.equal(buyDecor(save, DECOR[0].id, t).cash, save.cash, "the same piece twice");
  assert.equal(buyDecor({ ...save, cash: 0 }, DECOR[1].id, t).decor.length, 1, "not enough money");
  const moved = openNewTown({ ...save, allTime: STAR_UNIT * 8 }, t);
  assert.deepEqual(moved.decor, [], "a new town starts the interior over");
  assert.deepEqual(moved.looks, {});
  assert.deepEqual(validateSave({ ...newSave(t), decor: undefined }).decor, []);
  assert.deepEqual(validateSave({ ...newSave(t), decor: ["x", 3, "x"] }).decor, ["x"], "unknown ids are kept, junk dropped");
  assert.ok(new Set(DECOR.map((d) => d.id)).size === DECOR.length);
});

test("daily missions: drawn each day from what the cafe can do, counted from the morning, paid once", () => {
  const t = new Date(2026, 11, 5, 10).getTime();
  let save = startDay({ ...newSave(t), cups: 500 }, t);
  const missions = missionsFor(save);
  assert.equal(missions.length, MISSIONS_PER_DAY);
  assert.equal(new Set(missions.map((m) => m.id)).size, MISSIONS_PER_DAY);
  // A brand-new cafe has no ovens or teams: no mission asks for them.
  for (const m of missions) assert.ok(!/^bake|^sold|^sent|^trips|^gear|^trains/.test(m.id), m.id);
  // Stored for the day: the same list later on, even after the cafe changes.
  assert.deepEqual(missionsFor(startDay({ ...save, xp: 1e9 }, t + 3600e3)), missions);
  // Different days draw different sets (over a month, many kinds show up).
  const kinds = new Set();
  let grown = { ...newSave(t), xp: 1e7, staff: { parttimer: 5, espresso: 3 } };
  for (let d = 0; d < 30; d++) { grown = startDay(grown, t + d * 86400000); for (const m of missionsFor(grown)) kinds.add(m.id); }
  assert.ok(kinds.size >= 15, `only ${kinds.size} kinds in a month`);
  const brew = { id: "cups", stat: "cups", goal: 5 };
  save = tap(save, t, 5);
  assert.equal(missionProgress(save, brew), 5);
  const m = missions[0];
  const notYet = claimMission(save, m.id, t);
  if (missionProgress(save, m) < m.goal) assert.equal(notYet.amount, 0);
  // Fake the progress and claim.
  const big = Object.fromEntries(missions.map((x) => [x.stat, 1e30]));
  const ready = { ...save, cups: 1e30, regulars: 1e30, allTime: 1e30, stats: { ...big }, today: { ...save.today, combo: 999 } };
  const first = claimMission(ready, m.id, t);
  assert.ok(first.amount >= 2e4);
  assert.equal(first.save.stats.missions, 1);
  assert.equal(claimMission(first.save, m.id, t).amount, 0, "only once");
  // Claiming every one pays the all-clear bonus on the last.
  let all = first;
  for (const x of missions.slice(1)) all = claimMission(all.save, x.id, t);
  assert.equal(all.all, true);
  // The next day starts fresh.
  const next = startDay(first.save, t + 86400000);
  assert.notEqual(next.today.day, first.save.today.day);
  assert.deepEqual(next.today.claimed, []);
  // An old save from the same day without stored missions keeps its counters and gets today's list.
  const old = validateSave({ ...save, today: { day: save.today.day, base: { cups: 1 }, claimed: ["brew"], combo: 3 } });
  const filled = startDay(old, t);
  assert.equal(filled.today.base.cups, 1);
  assert.equal(missionsFor(filled).length, MISSIONS_PER_DAY);
});

test("attendance pays once a day and counts a streak", () => {
  const t = new Date(2026, 11, 5, 10).getTime();
  let save = newSave(t);
  assert.ok(loginDue(save, t));
  const a = claimLogin(save, t);
  assert.equal(a.streak, 1);
  assert.ok(a.amount > 0);
  assert.equal(claimLogin(a.save, t + 1000).amount, 0);
  const b = claimLogin(a.save, t + 86400000);
  assert.equal(b.streak, 2);
  const c = claimLogin(b.save, t + 3 * 86400000);
  assert.equal(c.streak, 1, "a missed day restarts the streak");
});

test("golden beans, combo and achievements", () => {
  const t = 1e12;
  const save = { ...newSave(t), staff: { parttimer: 10 } };
  const cash = catchBean(save, t, () => 0.1);
  assert.equal(cash.kind, "cash");
  assert.equal(cash.save.stats.beans, 1);
  assert.equal(catchBean(save, t, () => 0.7).kind, "rush");
  assert.equal(catchBean(save, t, () => 0.95).kind, "fever");
  assert.equal(comboMultiplier(0), 1);
  assert.equal(comboMultiplier(100), 3);
  assert.equal(comboMultiplier(500), 3);
  const tapped = tap(save, t, 1, { mult: 2, combo: 12 });
  assert.equal(tapped.cash, ratesOf(save).perTap * 2);
  assert.equal(tapped.stats.combo, 12);
  const { save: done, fresh } = checkAchievements({ ...save, cups: 150 });
  assert.ok(fresh.some((a) => a.id === "cups-1"));
  assert.ok(ratesOf(done).perSec > ratesOf(save).perSec);
  assert.equal(checkAchievements(done).fresh.length, 0);
  // Old saves without the new fields read fine.
  const old = validateSave({ version: 1, cash: 5, staff: {}, upgrades: [], at: t });
  assert.deepEqual(old.achieved, []);
  assert.deepEqual(old.stats, {});
  assert.equal(old.today, null);
});
