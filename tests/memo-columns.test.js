import test from "node:test";
import assert from "node:assert/strict";
import { normalizeMemoColumns, normalizeMemoWidths, normalizeState } from "../src/dashboard/model.js";
import { mergeDashboard } from "../src/hub/merge.js";

test("memo columns keep every column and fix up widths", () => {
  const columns = normalizeMemoColumns({
    m1: { columns: [{ id: "c1", text: "둘째" }, { id: "c1", text: "중복" }, { id: "c2", text: "셋째", marks: [{ start: 0, end: 1, type: "bold" }] }], widths: [50, 25] },
    bad: "x",
  });
  assert.deepEqual(Object.keys(columns), ["m1"]);
  assert.deepEqual(columns.m1.columns.map((column) => column.text), ["둘째", "셋째"]);
  assert.deepEqual(columns.m1.widths, [33.3, 33.3, 33.3]);
  assert.deepEqual(normalizeMemoWidths([2, 1, 1], 3), [50, 25, 25]);
});

test("memo columns survive normalizeState and leave old memo fields alone", () => {
  const memoColumns = { m1: { columns: [{ id: "c1", text: "오른쪽", marks: [] }], widths: [60, 40] } };
  const state = normalizeState({ memos: { cards: [{ id: "m1", title: "A", body: "왼쪽", leftText: "옛 내용" }], activeMemoId: "m1" }, memoColumns });
  assert.deepEqual(state.memoColumns, memoColumns);
  assert.equal(state.memos.cards[0].body, "왼쪽");
  assert.equal(state.memos.cards[0].leftText, "옛 내용");
  assert.deepEqual(normalizeState({}).memoColumns, {});
});

test("a memo column's text and marks merge together from one side", () => {
  const column = (text, marks) => ({ memoColumns: { m1: { columns: [{ id: "c1", text, marks }], widths: [50, 50] } } });
  const base = column("abc", []);
  const local = column("abcdef", [{ start: 3, end: 6, type: "bold" }]);
  const remote = column("abc", []);
  assert.deepEqual(mergeDashboard(base, local, remote).data.memoColumns.m1.columns[0], local.memoColumns.m1.columns[0]);
  const remoteEdit = column("xabc", [{ start: 0, end: 1, type: "bold" }]);
  const result = mergeDashboard(base, local, remoteEdit);
  const merged = result.data.memoColumns.m1.columns[0];
  assert.ok(merged.text === "abcdef" ? merged.marks[0].start === 3 : merged.marks[0].start === 0);
  // A new column added on another device is kept.
  const added = { memoColumns: { m1: { columns: [{ id: "c1", text: "abc", marks: [] }, { id: "c2", text: "new", marks: [] }], widths: [40, 30, 30] } } };
  assert.equal(mergeDashboard(base, local, added).data.memoColumns.m1.columns.length, 2);
});
