import test from "node:test";
import assert from "node:assert/strict";
import {
  addXp, bake, boardSize, buyStaff, canFill, collectOvens, deliverOrder, levelInfo, levelOf, makeOrder, newSave, openNewTown,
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
  const order = save.orders[0];
  assert.equal(deliverOrder(save, order.id, T0 + 10 * ORDER_EVERY_MS).amount, 0, "needs the pieces");
  const stocked = { ...save, stock: { ...order.items } };
  assert.ok(canFill(stocked, order));
  const t = T0 + 10 * ORDER_EVERY_MS + 1000;
  const result = deliverOrder(stocked, order.id, t);
  assert.ok(result.amount > 0);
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

test("furniture styles: the first comes with the piece, others are bought, switched, kept valid and add sales", async () => {
  const { buyDecor, buyStyle, setLook, styleNow, styleCost, decorMultiplier, achievementValue } = await import("../src/cafe/model.js");
  let save = { ...newSave(T0), cash: 1e12 };
  assert.equal(buyStyle(save, "sofa", "pink", T0).cash, save.cash, "not before the sofa itself");
  save = buyDecor(save, "sofa", T0);
  assert.equal(styleNow(save, "sofa"), "base");
  const before = decorMultiplier(save);
  const cash = save.cash;
  save = buyStyle(save, "sofa", "pink", T0);
  assert.ok(Math.abs(cash - save.cash - styleCost("sofa")) < 1e6, "costs half the piece (a level-up gift may come back)");
  assert.equal(styleNow(save, "sofa"), "pink", "a new style goes out straight away");
  assert.ok(decorMultiplier(save) > before);
  assert.equal(achievementValue(save, "styles"), 1);
  assert.equal(achievementValue(save, "decor"), 1, "styles are not counted as pieces");
  assert.equal(buyStyle(save, "sofa", "pink", T0).cash, save.cash, "the same style twice");
  save = setLook(save, "sofa", "base");
  assert.equal(styleNow(save, "sofa"), "base");
  assert.equal(setLook(save, "sofa", "navy"), save, "not owned");
  save = setLook(save, "sofa", "pink");
  assert.equal(validateSave(save).looks.sofa, "pink");
  assert.deepEqual(validateSave({ ...save, looks: { sofa: "navy", piano: "white" } }).looks, {}, "hand-edited looks are dropped");
});
