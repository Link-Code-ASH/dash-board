import test from "node:test";
import assert from "node:assert/strict";
import { emptyDeck, importWords, inspectRows, setStages, setFavorites, validateDeck } from "../src/lingo/model.js";
import { POOL_ID, POOL_NAME, newBook, addToBook } from "../src/lingo/books.js";
import { PROGRESS_ID, composeDecks, expandDictionary, routeChanges, emptyProgress, compactChanges } from "../src/lingo/builtin.js";
import { createLingoStore } from "../src/lingo/store.js";
import { accountLock } from "../src/lingo/storage.js";
import { wordEntryKey } from "../src/lingo/filter.js";
import dictFile from "../src/lingo/dict/words.json" with { type: "json" };

const fields = ["japanese", "reading", "meaning", "partsOfSpeech", "jlpt", "topics"];
const builtin = expandDictionary({ fields, rows: [["猫", "ねこ", "고양이", "명사", "N5", "동물"], ["犬", "いぬ", "개", "명사", "N5", ""], ["鳥", "とり", "새", "명사", "N5", ""]] });
const pool = () => importWords(emptyDeck(POOL_NAME, POOL_ID), inspectRows([["일본어", "한국어 뜻", "읽는 법"], ["猫", "냥이", "ねこ"], ["魚", "물고기", "さかな"]]), null);

function memoryStore() {
  const saved = new Map(), uploads = [];
  const storage = { read: async (id) => saved.get(id), write: async (id, value) => { saved.set(id, structuredClone(value)); } };
  const rows = new Map();
  const cloud = {
    read: async () => [...rows.values()].map((row) => structuredClone(row)),
    write: async (deck, revision) => { uploads.push(deck.id); rows.set(deck.id, { deck_id: deck.id, payload: structuredClone(deck), revision: revision + 1 }); return revision + 1; },
  };
  return { store: createLingoStore("u", { storage, cloud, lock: accountLock }), uploads, rows };
}

test("shipped dictionary is valid and its words are unique", () => {
  const value = expandDictionary(dictFile);
  assert.equal(value.words.length, dictFile.rows.length);
  if (value.words.length) validateDeck({ ...emptyDeck(POOL_NAME, POOL_ID), words: value.words.map((word) => ({ ...word, stage: 1, favorite: false })) });
});

test("pool shows stored words first, then built-in words it lacks, with progress", () => {
  const progress = { ...emptyProgress(), progress: { "word:[\"犬\",\"いぬ\"]": { s: 3, f: true } } };
  const decks = composeDecks([pool(), progress, newBook("A", "book:a")], builtin);
  assert.deepEqual(decks.map((deck) => deck.id), [POOL_ID, "book:a"]);
  assert.deepEqual(decks[0].words.map((word) => word.japanese), ["猫", "魚", "犬", "鳥"]);
  assert.equal(decks[0].words[0].meaning, "냥이");
  assert.deepEqual([decks[0].words[2].stage, decks[0].words[2].favorite], [3, true]);
  assert.deepEqual([decks[0].words[3].stage, decks[0].words[3].favorite], [1, false]);
  assert.deepEqual(composeDecks([pool(), progress], null).map((deck) => deck.id), [POOL_ID]);
  assert.deepEqual(composeDecks([], builtin)[0].words.length, 3);
});

test("stage and favorite changes on built-in words only touch the small progress row", async () => {
  const { store, uploads, rows } = memoryStore();
  await store.load();
  await store.changeMany([{ id: POOL_ID, transform: () => pool() }]);
  await store.sync();
  assert.deepEqual(uploads, [POOL_ID]);
  const dog = "word:[\"犬\",\"いぬ\"]", cat = "word:[\"猫\",\"ねこ\"]";
  await store.changeMany(routeChanges([{ id: POOL_ID, transform: (current) => setStages(current, [dog], 4) }], builtin));
  await store.changeMany(routeChanges([{ id: POOL_ID, transform: (current) => setFavorites(current, [dog], true) }], builtin));
  await store.sync();
  assert.deepEqual(uploads, [POOL_ID, PROGRESS_ID]);
  assert.deepEqual(rows.get(PROGRESS_ID).payload.progress, { [dog]: { s: 4, f: true } });
  // A stored word still lives in the pool row.
  await store.changeMany(routeChanges([{ id: POOL_ID, transform: (current) => setStages(current, [cat], 2) }], builtin));
  await store.sync();
  assert.deepEqual(uploads.slice(2), [POOL_ID]);
  // Back to stage 1 without a star removes the record.
  await store.changeMany(routeChanges([{ id: POOL_ID, transform: (current) => setFavorites(setStages(current, [dog], 1), [dog], false) }], builtin));
  const decks = composeDecks(store.getSnapshot().decks, builtin);
  assert.deepEqual(store.getSnapshot().decks.find((deck) => deck.id === PROGRESS_ID).progress, {});
  assert.equal(decks[0].words.find((word) => word.id === dog).stage, 1);
  // Books keep referencing built-in words by the pool key.
  const key = wordEntryKey(POOL_ID, dog);
  assert.deepEqual(addToBook(newBook("A", "book:a"), [key]).items, [{ id: key }]);
});

test("reimporting a built-in word with new content copies it into the pool row", async () => {
  const { store } = memoryStore();
  await store.load();
  const dog = "word:[\"犬\",\"いぬ\"]";
  await store.changeMany(routeChanges([{ id: POOL_ID, transform: (current) => setStages(current, [dog], 5) }], builtin));
  assert.equal(store.getSnapshot().decks.some((deck) => deck.id === POOL_ID), false);
  const preview = inspectRows([["일본어", "한국어 뜻", "읽는 법"], ["犬", "멍멍이", "いぬ"], ["象", "코끼리", "ぞう"]]);
  await store.changeMany(routeChanges([{ id: POOL_ID, transform: (current) => importWords(current, preview, null) }], builtin));
  const stored = store.getSnapshot().decks;
  const poolRow = stored.find((deck) => deck.id === POOL_ID);
  assert.deepEqual(poolRow.words.map((word) => [word.japanese, word.meaning, word.stage]), [["犬", "멍멍이", 5], ["象", "코끼리", 1]]);
  assert.deepEqual(stored.find((deck) => deck.id === PROGRESS_ID).progress, {});
  assert.equal(composeDecks(stored, builtin)[0].words.length, 4);
});

test("frequency levels show on built-in and stored words but are never stored", async () => {
  const leveled = expandDictionary({ fields: ["japanese", "reading", "meaning", "level"], rows: [["猫", "ねこ", "고양이", 3], ["犬", "いぬ", "개", 7]] });
  const stored = importWords(emptyDeck(POOL_NAME, POOL_ID), inspectRows([["일본어", "한국어 뜻", "읽는 법"], ["猫", "냥이", "ねこ"]]), null);
  const shown = composeDecks([stored], leveled)[0].words;
  assert.deepEqual(shown.map((word) => word.level), [3, 7]);
  const { store } = memoryStore();
  await store.load();
  await store.changeMany([{ id: POOL_ID, transform: () => stored }]);
  await store.changeMany(routeChanges([{ id: POOL_ID, transform: (current) => setStages(current, current.words.map((word) => word.id), 2) }], leveled));
  const decks = store.getSnapshot().decks;
  assert.equal("level" in decks.find((deck) => deck.id === POOL_ID).words[0], false);
  assert.deepEqual(Object.values(decks.find((deck) => deck.id === PROGRESS_ID).progress), [{ s: 2, f: false }]);
});

test("broken progress rows are rejected", () => {
  assert.throws(() => validateDeck({ ...emptyProgress(), progress: { a: { s: 9, f: false } } }));
  assert.throws(() => validateDeck({ ...emptyProgress(), progress: [] }));
  assert.equal(validateDeck({ ...emptyProgress(), progress: { a: { s: 2, f: true } } }).kind, "progress");
});

test("compaction moves unchanged stored words into progress and keeps edited ones", async () => {
  const { store, uploads, rows } = memoryStore();
  await store.load();
  const stored = importWords(emptyDeck(POOL_NAME, POOL_ID), inspectRows([["일본어", "한국어 뜻", "읽는 법", "품사", "JLPT", "특성"],
    ["猫", "고양이", "ねこ", "명사", "N5", "동물"], ["犬", "개", "いぬ", "명사", "N5", ""], ["鳥", "참새", "とり", "명사", "N5", ""], ["魚", "물고기", "さかな"]]), null);
  const dog = "word:[\"犬\",\"いぬ\"]", cat = "word:[\"猫\",\"ねこ\"]";
  await store.changeMany([{ id: POOL_ID, transform: () => setFavorites(setStages(stored, [dog], 2), [cat], true) }]);
  await store.sync();
  const before = composeDecks(store.getSnapshot().decks, builtin)[0].words.map((w) => [w.japanese, w.meaning, w.stage, w.favorite]).sort();
  await store.changeMany(compactChanges(builtin));
  await store.sync();
  assert.deepEqual(uploads, [POOL_ID, PROGRESS_ID, POOL_ID]);
  assert.deepEqual(rows.get(POOL_ID).payload.words.map((w) => w.japanese), ["鳥", "魚"]);
  assert.deepEqual(rows.get(PROGRESS_ID).payload.progress, { [cat]: { s: 1, f: true }, [dog]: { s: 2, f: false } });
  const after = composeDecks(store.getSnapshot().decks, builtin)[0].words.map((w) => [w.japanese, w.meaning, w.stage, w.favorite]).sort();
  assert.deepEqual(after, before);
  // Running again changes nothing and uploads nothing.
  await store.changeMany(compactChanges(builtin));
  await store.sync();
  assert.equal(uploads.length, 3);
});
