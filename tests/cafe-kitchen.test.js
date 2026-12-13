import test from "node:test";
import assert from "node:assert/strict";
import {
  addXp, bake, boardSize, buyStaff, collectOvens, deliverOrder, orderMs, startOrder, levelInfo, levelOf, makeOrder, newSave, openNewTown,
  ovenSlots, rates, refillOrders, sellStock, skipOrder, tap, unlocksAt, validateSave,
} from "../src/cafe/model.js";
import { ORDER_EVERY_MS, RECIPES, xpToNext } from "../src/cafe/data.js";

const T0 = Date.parse("2026-12-05T00:00:00Z");

test("cafe level grows with XP and pays a gift per level", () => {
  assert.equal(levelInfo(0).level, 1);
  assert.equal(levelInfo(xpToNext(1)).level, 2);
  const before = newSave(T0);
  const after = addXp(before, xpToNext(1) + xpToNext(2));
  assert.equal(levelOf(after), 3);
  assert.ok(after.cash > 0, "level gifts are paid");
  // Each level adds 5% to sales.
  const staffed = buyStaff({ ...before, cash: 1e9 }, "parttimer", 1, T0);
  const base = rates(staffed).perSec;
  assert.ok(Math.abs(rates({ ...staffed, xp: after.xp }).perSec - base * 1.1) < 1e-6);
  // Tapping gives XP, and the level stays when moving to a new town.
  const tapped = tap(before, T0, 1);
  assert.equal(tapped.xp, 1);
  const moved = openNewTown({ ...after, allTime: 1e13 }, T0);
  assert.equal(levelOf(moved), 3);
  assert.ok(unlocksAt(2).some((u) => u.id === "scone"));
  assert.ok(unlocksAt(3).some((u) => u.kind === "oven"));
});

test("ovens bake while away and fill the showcase", () => {
  let save = newSave(T0);
  assert.equal(ovenSlots(save), 1);
  save = bake(save, 0, "cookie", T0);
  assert.equal(bake(save, 0, "cookie", T0), save, "a busy oven can't take another batch");
  assert.equal(bake(save, 0, "scone", T0).ovens[0].r, "cookie", "locked recipes can't be baked");
  assert.equal(collectOvens(save, T0 + 30000).batches, 0);
  const done = collectOvens(save, T0 + 61000);
  assert.equal(done.batches, 1);
  assert.equal(done.save.stock.cookie, 4);
  assert.equal(done.save.ovens[0], null);
  assert.equal(done.save.stats.bakes, 1);
  assert.ok(done.save.xp >= RECIPES[0].xp);
  const sold = sellStock(done.save, T0 + 62000);
  assert.ok(sold.amount >= 4 * RECIPES[0].min);
  assert.deepEqual(sold.save.stock, {});
});

test("orders pile up over time, up to the board size, and pay for pieces", () => {
  let save = refillOrders(newSave(T0), T0);
  assert.equal(save.orders.length, 2, "a first visit starts with two orders");
  save = refillOrders(save, T0 + 10 * ORDER_EVERY_MS);
  assert.equal(save.orders.length, boardSize(save));
  // Same number, same order.
  assert.deepEqual(makeOrder(7, 5), makeOrder(7, 5));
  for (let id = 1; id < 60; id++) for (const level of [1, 4, 12, 20]) {
    const order = makeOrder(id, level);
    assert.ok(Object.keys(order.items).length >= 1);
    for (const key of Object.keys(order.items)) assert.ok(RECIPES.find((r) => r.id === key).level <= level);
  }
  // An order is baked on its own (not from the showcase): start it, wait its time, deliver.
  const order = save.orders[0];
  const t0 = T0 + 10 * ORDER_EVERY_MS;
  assert.equal(deliverOrder(save, order.id, t0).amount, 0, "not baked yet");
  const started = startOrder({ ...save, stock: {} }, order.id, t0);
  const ms = orderMs(started, order);
  assert.ok(ms > 0 && started.orders[0].bake === t0 + ms);
  assert.equal(startOrder(started, order.id, t0 + 5).orders[0].bake, t0 + ms, "starting twice changes nothing");
  assert.equal(deliverOrder(started, order.id, t0 + ms - 1).amount, 0, "still baking");
  assert.equal(validateSave(started).orders[0].bake, t0 + ms, "kept through a reload");
  const t = t0 + ms + 1000;
  const result = deliverOrder(started, order.id, t);
  assert.ok(result.amount > 0);
  assert.deepEqual(result.save.stock, {}, "the showcase is not touched");
  assert.equal(result.save.orders.length, boardSize(save) - 1);
  assert.equal(result.save.stats.orders, 1);
  // The freed slot fills again one interval later.
  assert.equal(refillOrders(result.save, t + ORDER_EVERY_MS - 1).orders.length, boardSize(save) - 1);
  assert.equal(refillOrders(result.save, t + ORDER_EVERY_MS).orders.length, boardSize(save));
  assert.equal(skipOrder(save, save.orders[1].id, t).orders.length, boardSize(save) - 1);
});

test("kitchen fields survive validation and junk is dropped", () => {
  const save = validateSave({ ...newSave(T0), xp: 50, ovens: [{ r: "cookie", end: T0 }, { r: "nope", end: 1 }], stock: { cookie: 3, nope: 2, scone: -1 },
    orders: [{ id: 1, guest: "cat", items: { cookie: 2 } }, { id: 2, guest: "cat", items: { nope: 1 } }, null], orderSeq: 2, orderAt: T0 });
  assert.deepEqual(save.ovens, [{ r: "cookie", end: T0 }, null]);
  assert.deepEqual(save.stock, { cookie: 3 });
  assert.equal(save.orders.length, 1);
  const old = validateSave({ ...newSave(T0), xp: undefined, ovens: undefined, stock: undefined, orders: undefined, orderAt: undefined });
  assert.equal(old.xp, 0);
  assert.deepEqual(old.orders, []);
});

test("owning 10, 25, 50, 100… of a line multiplies that line automatically", async () => {
  const { milestoneX, nextMilestone, milestonesCrossed } = await import("../src/cafe/model.js");
  assert.equal(milestoneX(9), 1);
  assert.equal(milestoneX(10), 2);
  assert.equal(milestoneX(25), 4);
  assert.equal(milestoneX(100), 24);
  assert.deepEqual(nextMilestone(12), { at: 25, x: 2, from: 10, share: 2 / 15 });
  assert.deepEqual(milestonesCrossed(8, 26).map((m) => m.at), [10, 25]);
  const nine = { ...newSave(T0), staff: { parttimer: 9 } };
  const ten = { ...newSave(T0), staff: { parttimer: 10 } };
  // Ten units earn as much as twenty would without the jump.
  assert.ok(Math.abs(rates(ten).perSec - (rates(nine).perSec / 9) * 20) < 1e-6);
});

test("wall and floor styles: buying one puts it up, owned ones can be switched, others are refused", async () => {
  const { buyDecor, setLook } = await import("../src/cafe/model.js");
  let save = { ...newSave(T0), cash: 1e9 };
  save = buyDecor(save, "wall-mint", T0);
  assert.equal(save.looks.wall, "wall-mint");
  save = buyDecor(save, "wall-stripe", T0);
  assert.equal(save.looks.wall, "wall-stripe");
  save = setLook(save, "wall", "wall-mint");
  assert.equal(save.looks.wall, "wall-mint");
  assert.equal(setLook(save, "wall", "wall-night"), save, "not owned");
  assert.equal(setLook(save, "floor", "wall-mint"), save, "wrong place");
  assert.equal(setLook(save, "wall", null).looks.wall, undefined);
  // A save edited by hand cannot wear a style it does not own.
  assert.deepEqual(validateSave({ ...save, looks: { wall: "wall-night", floor: "floor-hex" } }).looks, {});
});

test("furniture styles: three open once the piece is bought, one more per move, old bought ones kept until moving", async () => {
  const { buyDecor, setLook, styleNow, hasStyle, movesForStyle, decorMultiplier, achievementValue } = await import("../src/cafe/model.js");
  let save = { ...newSave(T0), cash: 1e12 };
  assert.equal(setLook(save, "sofa", "pink"), save, "not before the sofa itself");
  save = buyDecor(save, "sofa", T0);
  assert.equal(styleNow(save, "sofa"), "base");
  const mult = decorMultiplier(save), cash = save.cash;
  save = setLook(save, "sofa", "pink");
  assert.equal(styleNow(save, "sofa"), "pink", "the third style is open and free");
  assert.equal(save.cash, cash);
  assert.equal(decorMultiplier(save), mult, "switching styles does not change sales");
  assert.equal(achievementValue(save, "styles"), 2, "the two open extra styles of the sofa");
  assert.equal(achievementValue(save, "decor"), 1, "styles are not counted as pieces");
  assert.equal(setLook(save, "sofa", "navy"), save, "the 4th style needs a move");
  assert.equal(movesForStyle(save, "sofa", "navy"), 1);
  assert.equal(movesForStyle(save, "sofa", "cream"), 3);
  assert.equal(movesForStyle(save, "sofa", "pink"), 0);
  assert.ok(hasStyle({ ...save, towns: 1 }, "sofa", "navy"), "open after one move");
  assert.ok(!hasStyle({ ...save, towns: 2 }, "sofa", "cream"));
  assert.ok(hasStyle({ ...save, towns: 3 }, "sofa", "cream"));
  assert.equal(validateSave(save).looks.sofa, "pink");
  assert.deepEqual(validateSave({ ...save, looks: { sofa: "navy", piano: "white" } }).looks, {}, "hand-edited looks are dropped");
  assert.equal(validateSave({ ...save, towns: 1, looks: { sofa: "navy" } }).looks.sofa, "navy");
  // A style bought with money before round 21 stays open (and keeps its bonus) until the next move.
  const old = { ...save, decor: [...save.decor, "sofa:navy"] };
  assert.ok(hasStyle(old, "sofa", "navy"));
  assert.ok(decorMultiplier(old) > decorMultiplier(save));
  const moved = openNewTown({ ...old, allTime: 1e13, looks: { sofa: "navy" } }, T0);
  assert.deepEqual(moved.decor, []);
  assert.deepEqual(moved.looks, {});
  assert.equal(moved.towns, 1);
  const again = setLook(buyDecor({ ...moved, cash: 1e12 }, "sofa", T0), "sofa", "navy");
  assert.equal(styleNow(again, "sofa"), "navy", "after the move the 4th style is open for everyone");
});

test("a new town empties the bakery and the expeditions, keeps level and souvenirs", () => {
  const save = { ...newSave(T0), allTime: 1e13, xp: 500, ovens: [{ r: "croissant", end: T0 + 1e5 }], stock: { croissant: 3 }, orders: [{ id: 1, guest: "cat", items: { croissant: 1 } }],
    managers: { baker: true }, managerLv: { baker: 4 }, managedAt: T0, gear: 5, trips: [{ id: "x", start: T0, end: T0 + 1e6, prize: 9 }], souvenirs: ["a:b"] };
  const moved = openNewTown(save, T0);
  assert.deepEqual([moved.ovens, moved.stock, moved.orders, moved.managers, moved.managerLv, moved.trips], [[], {}, [], {}, {}, []]);
  assert.equal(moved.gear, 1);
  assert.equal(moved.managedAt, null);
  assert.equal(moved.xp, save.xp);
  assert.deepEqual(moved.souvenirs, ["a:b"]);
});

test("managers: hired once at their level, then bake, deliver and sell by themselves, also for the time away", async () => {
  const { hireManager, toggleManager, runManagers, managerWork, managerCost, bake, refillOrders } = await import("../src/cafe/model.js");
  const { xpToNext } = await import("../src/cafe/data.js");
  let xp = 0; for (let l = 1; l < 15; l++) xp += xpToNext(l);
  let save = { ...newSave(T0), xp, cash: 1e15, staff: { parttimer: 10 } };
  assert.equal(hireManager({ ...save, xp: 0 }, "baker", T0).managers.baker, undefined, "locked below its level");
  save = hireManager(save, "baker", T0);
  assert.equal(save.managers.baker, true);
  assert.ok(save.cash < 1e15 && 1e15 - save.cash >= managerCost(save, "baker") * 0.99);
  save = bake(save, 0, "cookie", T0);
  // An hour later: the baker took out 60 batches and kept the oven going.
  let ran = runManagers(save, T0 + 3600e3);
  assert.equal(ran.did.batches, 60);
  assert.equal(ran.save.stock.cookie, 240);
  assert.ok(ran.save.ovens[0].end > T0 + 3600e3);
  assert.equal(ran.save.xp, save.xp, "no XP for a manager's bakes");
  // The seller sells the whole showcase; the courier starts every order and delivers it when it is done.
  save = hireManager(hireManager(ran.save, "seller", T0 + 3600e3), "courier", T0 + 3600e3);
  save = refillOrders({ ...save, orders: [{ id: 1, guest: "cat", items: { cookie: 3 } }], orderAt: T0 + 3600e3 }, T0 + 3600e3);
  save = toggleManager(save, "baker");
  ran = runManagers(save, T0 + 3600e3 + 1000);
  assert.equal(ran.save.stock.cookie || 0, 0, "the showcase was sold");
  assert.ok(Number.isFinite(ran.save.orders.find((o) => o.id === 1).bake), "the order was started");
  ran = runManagers(ran.save, T0 + 2 * 3600e3);
  assert.ok(ran.did.orders >= 1, "and delivered once baked");
  assert.ok(ran.did.amount > 0);
  // Switched off: nothing happens.
  const off = toggleManager(toggleManager(ran.save, "seller"), "courier"); // the baker is already off
  assert.equal(runManagers(off, T0 + 99e6).did.batches, 0);
  assert.equal(validateSave(off).managers.baker, false, "kept as hired but off");
});

test("managers train with money: each level makes baking faster, orders and sales pay more", async () => {
  const { hireManager, trainManager, managerLv, managerLvCost, managerBoost, bakeMs, orderReward, sellStock, bake } = await import("../src/cafe/model.js");
  const { xpToNext, MANAGER_MAX } = await import("../src/cafe/data.js");
  let xp = 0; for (let l = 1; l < 15; l++) xp += xpToNext(l);
  let save = { ...newSave(T0), xp, cash: 1e30, staff: { parttimer: 10 } };
  assert.equal(managerLv(save, "baker"), 0);
  assert.equal(trainManager(save, "baker", T0).managerLv?.baker, undefined, "not hired yet");
  for (const id of ["baker", "courier", "seller"]) save = hireManager(save, id, T0);
  assert.equal(managerLv(save, "baker"), 1);
  const cookie = RECIPES.find((r) => r.id === "cookie");
  const order = { id: 1, guest: "cat", items: { cookie: 2 } };
  const ms1 = bakeMs(save, cookie), pay1 = orderReward(save, order).amount;
  const sold1 = sellStock({ ...save, stock: { cookie: 10 } }, T0).amount;
  const cost1 = managerLvCost(save, "baker");
  for (const id of ["baker", "courier", "seller"]) save = trainManager(save, id, T0);
  assert.equal(managerLv(save, "baker"), 2);
  assert.ok(managerLvCost(save, "baker") > cost1, "the next level costs more");
  assert.ok(bakeMs(save, cookie) < ms1);
  assert.ok(orderReward(save, order).amount > pay1 * 1.1);
  assert.ok(sellStock({ ...save, stock: { cookie: 10 } }, T0).amount > sold1 * 1.1);
  // An oven remembers its own time, so the progress bar is right.
  assert.equal(bake(save, 0, "cookie", T0).ovens[0].ms, bakeMs(save, cookie));
  // Capped, kept through a reload, and a broken value is dropped.
  for (let i = 0; i < 20; i++) save = trainManager(save, "baker", T0);
  assert.equal(managerLv(save, "baker"), MANAGER_MAX);
  assert.equal(validateSave(save).managerLv.baker, MANAGER_MAX);
  assert.equal(validateSave({ ...save, managerLv: { baker: "x", nobody: 3 } }).managerLv.baker, undefined);
  assert.ok(managerBoost(save, "baker") > 0.4 && managerBoost(save, "baker") < 1);
});

test("lines: a pool does not repeat a recent line", async () => {
  const { LINES, say } = await import("../src/cafe/lines.js");
  const seen = [];
  for (let i = 0; i < 200; i++) seen.push(say(LINES.greet));
  const gap = Math.floor(LINES.greet.length * 0.6);
  for (let i = gap; i < seen.length; i++) assert.ok(!seen.slice(i - gap, i).includes(seen[i]), `repeat at ${i}`);
});

test("expeditions: a team goes, comes back with the prize fixed at the start, and may bring a souvenir", async () => {
  const { sendTrip, returnTrip, teams, souvenirMultiplier, rates } = await import("../src/cafe/model.js");
  const { xpToNext, TRIPS } = await import("../src/cafe/data.js");
  let xp = 0; for (let l = 1; l < 3; l++) xp += xpToNext(l);
  let save = { ...newSave(T0), xp, staff: { parttimer: 10 } };
  assert.equal(teams(save), 1);
  assert.equal(sendTrip(save, 0, "kona", T0), save, "region not open yet");
  save = sendTrip(save, 0, "santos", T0);
  const trip = save.trips[0];
  assert.equal(trip.end, T0 + TRIPS[0].min * 60000);
  assert.equal(sendTrip(save, 0, "santos", T0), save, "the team is away");
  assert.equal(returnTrip(save, 0, T0 + 1000).amount, 0, "not back yet");
  const before = rates(save).perSec;
  const back = returnTrip(save, 0, trip.end, () => 0);
  assert.equal(back.amount, trip.prize);
  assert.equal(back.save.trips[0], null);
  assert.equal(back.souvenir, "santos:parrot");
  assert.ok(souvenirMultiplier(back.save) > 1 && rates(back.save).perSec > before);
  assert.equal(validateSave({ ...back.save, souvenirs: ["santos:parrot", "nope"] }).souvenirs.length, 1);
  assert.equal(returnTrip(sendTrip(back.save, 0, "santos", T0 + 1), 0, T0 + 99e6, () => 0.99).souvenir, null, "unlucky: no souvenir");
});
