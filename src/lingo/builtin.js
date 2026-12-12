import { VERSION, identity } from "./model.js";
import { POOL_ID, POOL_NAME } from "./books.js";

// Built-in words ship with the app (src/lingo/dict, a lazily loaded chunk served by
// GitHub Pages), so their content never touches Supabase. Only the learner's stage
// and favorite for those words are synced, in one small `pool-progress` row:
// `progress[wordId] = { s: stage, f: favorite }`, with untouched words left out.
//
// The UI keeps seeing a single `pool` deck: stored pool words (imports) first, then
// built-in words that the stored pool does not already have. Changes to that
// combined deck are split back: stored words stay in the pool row, built-in words
// whose content is unchanged only record progress, and a built-in word whose
// content was changed (e.g. reimported from Excel) is copied into the pool row.
export const PROGRESS_ID = "pool-progress";
export const isProgress = (deck) => deck?.kind === "progress";
export const builtinId = (word) => `word:${identity(word)}`;
const CONTENT = ["japanese", "meaning", "reading", "hanja", "example", "exampleReading", "translation", "partsOfSpeech", "jlpt", "topics"];

export const emptyProgress = () => ({ version: VERSION, id: PROGRESS_ID, name: "학습 기록", source: null, words: [], kind: "progress", progress: {} });

// The dictionary file is compact: `{ fields: [...], rows: [[...], ...] }` where
// list fields are stored as ";"-joined strings.
export function expandDictionary(data) {
  if (!data || !Array.isArray(data.fields) || !Array.isArray(data.rows)) throw new Error("기본 단어 사전 형식이 올바르지 않습니다.");
  const words = [], byId = new Map();
  for (const row of data.rows) {
    const word = Object.fromEntries(CONTENT.map((key) => [key, ""]));
    data.fields.forEach((key, index) => { if (CONTENT.includes(key)) word[key] = String(row[index] ?? ""); });
    word.partsOfSpeech = word.partsOfSpeech ? word.partsOfSpeech.split(";") : [];
    word.topics = word.topics ? word.topics.split(";") : [];
    // Frequency level 1–10 (equal tenths of the dictionary by subtitle frequency).
    // It is not word content: it is attached when shown and never stored.
    const level = Number(row[data.fields.indexOf("level")]);
    if (Number.isInteger(level) && level >= 1 && level <= 10) word.level = level;
    if (!word.japanese || !word.meaning) continue;
    word.id = builtinId(word);
    if (byId.has(word.id)) continue;
    byId.set(word.id, word); words.push(word);
  }
  return { words, byId };
}

const withoutLevel = ({ level, ...word }) => word;
const sameContent = (a, b) => CONTENT.every((key) => JSON.stringify(a[key] ?? "") === JSON.stringify(b[key] ?? ""));

function combine(stored, progressDeck, builtin) {
  const pool = stored || { version: VERSION, id: POOL_ID, name: POOL_NAME, source: null, words: [] };
  const ids = new Set(pool.words.map((word) => word.id)), keys = new Set(pool.words.map(identity));
  const progress = progressDeck?.progress || {};
  const extra = builtin.words.filter((word) => !ids.has(word.id) && !keys.has(identity(word))).map((word) => {
    const mark = progress[word.id];
    return { ...word, stage: mark?.s ?? 1, favorite: mark?.f ?? false };
  });
  const leveled = pool.words.map((word) => {
    const level = builtin.byId.get(word.id)?.level;
    return level ? { ...word, level } : word;
  });
  return { ...pool, words: leveled.concat(extra) };
}

// Decks as the UI sees them: progress rows hidden, built-in words inside `pool`.
export function composeDecks(decks, builtin) {
  const visible = decks.filter((deck) => !isProgress(deck));
  if (!builtin) return visible;
  const stored = decks.find((deck) => deck.id === POOL_ID);
  const pool = combine(stored, decks.find((deck) => deck.id === PROGRESS_ID), builtin);
  return stored ? visible.map((deck) => deck.id === POOL_ID ? pool : deck) : [pool, ...visible];
}

export function splitPool(next, stored, progressDeck, builtin) {
  const storedIds = new Set((stored?.words || []).map((word) => word.id));
  const progress = { ...(progressDeck?.progress || {}) }, words = [];
  for (const word of next.words) {
    const original = builtin.byId.get(word.id);
    if (storedIds.has(word.id) || !original) { words.push(withoutLevel(word)); continue; }
    if (sameContent(word, original)) {
      if (word.stage === 1 && !word.favorite) delete progress[word.id];
      else progress[word.id] = { s: word.stage, f: word.favorite };
    } else { words.push(withoutLevel(word)); delete progress[word.id]; }
  }
  return { pool: { ...next, words }, progress: { ...(progressDeck || emptyProgress()), progress } };
}

// Turns UI changes into store changes: a `pool` change becomes a pool change plus a
// progress change, both computed once from the latest snapshot inside the store lock.
export function routeChanges(changes, builtin) {
  if (!builtin || !changes.some((change) => change.id === POOL_ID)) return changes;
  if (changes.some((change) => change.id === PROGRESS_ID)) throw new Error("학습 기록은 직접 바꿀 수 없습니다.");
  const pool = changes.find((change) => change.id === POOL_ID);
  let result = null;
  const run = (get) => {
    if (!result) {
      const stored = get(POOL_ID), progressDeck = get(PROGRESS_ID);
      const next = pool.transform(combine(stored, progressDeck, builtin));
      if (!next || next.id !== POOL_ID) throw new Error("단어장 ID가 변경되었습니다.");
      result = splitPool(next, stored, progressDeck, builtin);
    }
    return result;
  };
  return changes.flatMap((change) => change.id !== POOL_ID ? [change] : [
    { id: POOL_ID, transform: (current, get) => !current && !run(get).pool.words.length ? null : run(get).pool },
    { id: PROGRESS_ID, transform: (current, get) => !current && !Object.keys(run(get).progress.progress).length ? null : run(get).progress },
  ]);
}

// Moves stored pool words whose content equals the built-in copy out of the
// (large) pool row: their stage and favorite go to the progress row. Words the
// user changed or added stay in the pool row. Safe to run repeatedly.
export function compactChanges(builtin) {
  let result = null;
  const run = (get) => {
    if (result) return result;
    const stored = get(POOL_ID), progressDeck = get(PROGRESS_ID);
    if (!stored) return (result = { pool: null, progress: null });
    const progress = { ...(progressDeck?.progress || {}) }, words = [];
    for (const word of stored.words) {
      const original = builtin.byId.get(word.id);
      if (!original || !sameContent(word, original)) { words.push(word); continue; }
      if (word.stage !== 1 || word.favorite) progress[word.id] = { s: word.stage, f: word.favorite };
      else delete progress[word.id];
    }
    if (words.length === stored.words.length) return (result = { pool: null, progress: null });
    return (result = { pool: { ...stored, words }, progress: { ...(progressDeck || emptyProgress()), progress } });
  };
  // Progress is listed first so it is uploaded before the pool row shrinks.
  return [
    { id: PROGRESS_ID, transform: (_, get) => run(get).progress },
    { id: POOL_ID, transform: (_, get) => run(get).pool },
  ];
}
