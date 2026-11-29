import test from "node:test";
import assert from "node:assert/strict";
import { MEMO_DIVIDER, memoBody, normalizeMemos } from "../src/dashboard/model.js";
import { mergeDashboard } from "../src/hub/merge.js";

const oldCard = {
  id: "memo-life", title: "Main",
  leftTitle: "할 일", leftText: "장보기\n청소", textFormats: { leftText: [{ start: 0, end: 3, type: "red" }], rightText: [{ start: 2, end: 4, type: "bold" }] },
  centerTitle: "", centerText: "", rightTitle: "", rightText: "책 목록", leftExtraTitle: "제목만", leftTextExtra: "",
  centerExtraTitle: "", centerTextExtra: "   ", rightExtraTitle: "", rightTextExtra: "",
};

test("old six sections are shown in one memo, in 01–06 order, with titles and formatting", () => {
  const { text, marks } = memoBody(oldCard);
  assert.equal(text, `할 일\n장보기\n청소\n${MEMO_DIVIDER}\n책 목록\n${MEMO_DIVIDER}\n제목만`);
  const at = (mark) => text.slice(mark.start, mark.end);
  assert.deepEqual(marks.map((mark) => [mark.type, at(mark)]), [
    ["bold", "할 일"], ["red", "장보기"], ["divider", MEMO_DIVIDER], ["bold", "목록"], ["divider", MEMO_DIVIDER], ["bold", "제목만"],
  ]);
  // Every old word is still there.
  for (const word of ["할 일", "장보기", "청소", "책 목록", "제목만"]) assert.ok(text.includes(word), word);
});

test("once edited, the memo body is used and the old sections stay stored untouched", () => {
  const edited = { ...oldCard, body: "새 메모", textFormats: { ...oldCard.textFormats, body: [{ start: 0, end: 1, type: "bold" }] } };
  assert.deepEqual(memoBody(edited), { text: "새 메모", marks: [{ start: 0, end: 1, type: "bold" }] });
  const [card] = normalizeMemos({ cards: [edited] }).cards;
  assert.equal(card.body, "새 메모");
  assert.equal(card.leftText, oldCard.leftText);
  assert.equal(card.rightText, oldCard.rightText);
  assert.equal(card.leftTitle, oldCard.leftTitle);
  assert.equal("body" in normalizeMemos({ cards: [oldCard] }).cards[0], false);
});

test("an empty card shows an empty memo", () => {
  assert.deepEqual(memoBody({ id: "x" }), { text: "", marks: [] });
});

test("the memo body merges with its own formatting like the old sections", () => {
  const base = { memos: { cards: [{ ...oldCard }] } };
  const local = { memos: { cards: [{ ...oldCard, body: "local", textFormats: { ...oldCard.textFormats, body: [] } }] } };
  const remote = { memos: { cards: [{ ...oldCard, title: "Renamed" }] } };
  const result = mergeDashboard(base, local, remote);
  assert.equal(result.data.memos.cards[0].body, "local");
  assert.equal(result.data.memos.cards[0].title, "Renamed");
  assert.equal(result.data.memos.cards[0].leftText, oldCard.leftText);
});
