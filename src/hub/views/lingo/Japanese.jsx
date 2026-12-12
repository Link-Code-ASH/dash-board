import React, { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, BookPlus, Library, Plus, Minus, Search, Play, RefreshCw, Download, Star, Pencil, Trash2, Check, X, FolderMinus, Shuffle, ArrowDownAZ, SlidersHorizontal } from "lucide-react";
import { useLingo } from "../../../lingo/LingoProvider.jsx";
import SpeakButton from "../../../lingo/SpeakButton.jsx";
import { speechText } from "../../../lingo/speech.js";
import { setStages } from "../../../lingo/model.js";
import { collectWordEntries, filterWordEntries, UNCATEGORIZED } from "../../../lingo/filter.js";
import { compareTopicGroups, wordTopicGroups } from "../../../lingo/topicGroups.js";
import { downloadJson } from "../../../lingo/importFile.js";
import ImportPanel from "../../../lingo/ImportPanel.jsx";
import Flashcards from "../../../lingo/Flashcards.jsx";
import { stageDeckChanges } from "../../../lingo/sessionStages.js";
import { favoriteDeckChanges } from "../../../lingo/favorites.js";
import { POOL_ID, isBook, newBook, addToBook, removeFromBook, renameBook, deleteBook } from "../../../lingo/books.js";
import "../../../lingo/lingo.css";
import "../../../lingo/category-filters.css";
import "../../../lingo/lingo-layout.css";

const emptyCategories = () => ({ partsOfSpeech: [], levels: [], topics: [] });
// Frequency levels of built-in words (1 = most frequent tenth), see lingo/builtin.js.
const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const levelLabel = (value) => `Lv.${value}`;

// Words per page: 10–100 in steps of 5, remembered on this device.
const PAGE_SIZE_KEY = "hub-lingo-page-size";
const clampPageSize = (value) => Math.min(100, Math.max(10, Math.round((Number(value) || 50) / 5) * 5));
const readPageSize = () => { try { return clampPageSize(localStorage.getItem(PAGE_SIZE_KEY) || 50); } catch { return 50; } };

// A stable shuffle: each seed gives one fixed order, so starring or checking a
// word does not move the list around. A new seed reshuffles.
function shuffleKey(text, seed) {
  let hash = 2166136261 ^ seed;
  for (let index = 0; index < text.length; index += 1) hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
  return hash >>> 0;
}

// After 품사/레벨 changes, drop checked 특성 that no longer appear, so no hidden
// condition keeps filtering the list.
function keepAvailableTopics(entries, categories) {
  if (!categories.topics.length) return categories;
  if (!categories.partsOfSpeech.length && !categories.levels.length) return { ...categories, topics: [] };
  const available = new Set(filterWordEntries(entries, { partsOfSpeech: categories.partsOfSpeech, levels: categories.levels })
    .flatMap(({ word }) => { const groups = wordTopicGroups(word); return groups.length ? groups : [UNCATEGORIZED]; }));
  return { ...categories, topics: categories.topics.filter((topic) => available.has(topic)) };
}

const valuesOf = (word, field) => field === "levels" ? (word.level ? [word.level] : [])
  : field === "topics" ? wordTopicGroups(word) : word[field] || [];

// 미분류 is offered only when some words really have no value for the group.
function CategoryFilter({ name, field, entries, selected, onChange }) {
  const counts = new Map();
  entries.forEach(({ word }) => {
    const values = valuesOf(word, field);
    (values.length ? values : [UNCATEGORIZED]).forEach((value) => counts.set(value, (counts.get(value) || 0) + 1));
  });
  const known = [...counts.keys()].filter((value) => value !== UNCATEGORIZED);
  const values = field === "levels" ? LEVELS : known.sort(field === "topics" ? compareTopicGroups : (a, b) => a.localeCompare(b, "ko"));
  const options = counts.has(UNCATEGORIZED) || selected.includes(UNCATEGORIZED) ? [...values, UNCATEGORIZED] : values;
  return <fieldset className="lingo-category-group" aria-label={name} data-field={field}><legend>{name}{selected.length > 0 && <span>{selected.length}개 선택</span>}</legend>
    <div className="lingo-category-options">{options.map((value) => <label key={value === UNCATEGORIZED ? "unclassified" : `tag:${value}`} className={selected.includes(value) ? "is-selected" : ""}>
      <input type="checkbox" checked={selected.includes(value)} onChange={() => onChange(selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value])} />
      <span>{value === UNCATEGORIZED ? "미분류" : field === "levels" ? levelLabel(value) : value}</span><small>{counts.get(value) || 0}</small>
    </label>)}</div>
  </fieldset>;
}

// 특성 sits under 품사·레벨: it appears once one of them is checked and lists
// only the groups found in the words that match those checks.
function TopicFilter({ entries, categories, onChange }) {
  const narrowed = categories.partsOfSpeech.length || categories.levels.length;
  if (!narrowed) return <fieldset className="lingo-category-group is-topic-hint" aria-label="특성"><legend>특성</legend>
    <p className="lingo-topic-hint">품사나 레벨을 고르면 그 단어들의 특성이 여기 나와요.</p></fieldset>;
  const matching = filterWordEntries(entries, { partsOfSpeech: categories.partsOfSpeech, levels: categories.levels });
  return <CategoryFilter name="특성" field="topics" entries={matching} selected={categories.topics} onChange={onChange} />;
}

// Small inline form for a word book name (new book or rename).
function NameForm({ initial = "", label, onSubmit, onCancel, disabled }) {
  const [name, setName] = useState(initial);
  return <form className="lingo-book-form" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onSubmit(name); }}>
    <input autoFocus aria-label={label} placeholder="단어장 이름" maxLength={100} value={name} disabled={disabled} onChange={(e) => setName(e.target.value)}
      onKeyDown={(e) => { if (e.key === "Escape") onCancel(); }} />
    <button type="submit" aria-label="확인" disabled={disabled || !name.trim()}><Check size={15} /></button>
    <button type="button" aria-label="취소" onClick={onCancel}><X size={15} /></button>
  </form>;
}

// "단어장에 담기": a small card of the user's books opened from the selection bar.
function BookPicker({ books, count, disabled, onPick, onCreate }) {
  const [open, setOpen] = useState(false), [creating, setCreating] = useState(false);
  const root = useRef(null);
  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (!root.current?.contains(e.target)) { setOpen(false); setCreating(false); } };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  const done = (run) => { setOpen(false); setCreating(false); run(); };
  return <div className="lingo-book-picker" ref={root}>
    <button type="button" disabled={disabled} aria-expanded={open} onClick={() => setOpen(!open)}><BookPlus size={15} />단어장에 담기</button>
    {open && <div className="lingo-book-pop" role="menu">
      <p>{count}개 단어를 담을 단어장</p>
      {books.map((book) => <button key={book.id} type="button" role="menuitem" onClick={() => done(() => onPick(book.id))}><BookOpen size={15} /><span>{book.name}</span><small>{book.items.length}</small></button>)}
      {creating ? <NameForm label="새 단어장 이름" onSubmit={(name) => done(() => onCreate(name))} onCancel={() => setCreating(false)} />
        : <button type="button" className="lingo-book-new" onClick={() => setCreating(true)}><Plus size={15} />새 단어장 만들어 담기</button>}
    </div>}
  </div>;
}

export default function Japanese() {
  const { decks, ready, status, recoveryCount, change, changeMany, store, loadBuiltin } = useLingo();
  useEffect(() => { loadBuiltin?.(); }, [loadBuiltin]);
  const [deckId, setDeckId] = useState("");
  const [favoriteScope, setFavoriteScope] = useState(false);
  const [stage, setStage] = useState(0);
  const [search, setSearch] = useState("");
  const [categories, setCategories] = useState(emptyCategories);
  const [selected, setSelected] = useState(new Set());
  const [importing, setImporting] = useState(null);
  const [sessionWords, setSessionWords] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSizeState] = useState(readPageSize);
  const [shuffleSeed, setShuffleSeed] = useState(0);
  const [naming, setNaming] = useState(null);
  // Filters start open on wide screens and folded on phones.
  const [filtersOpen, setFiltersOpen] = useState(() => typeof window === "undefined" || window.innerWidth > 760);
  const deck = decks.find((item) => item.id === deckId);
  const inBook = isBook(deck) && !deck.deleted;
  const books = decks.filter((item) => isBook(item) && !item.deleted);
  // Decks made by earlier imports keep showing as groups of their words.
  const oldDecks = decks.filter((item) => !isBook(item) && item.id !== POOL_ID && item.words.length);
  const entries = useMemo(() => collectWordEntries(decks), [decks]);
  const bookKeys = useMemo(() => new Set(inBook ? deck.items.map((item) => item.id) : []), [deck, inBook]);
  const favoriteEntries = useMemo(() => entries.filter((entry) => entry.word.favorite), [entries]);
  const scoped = useMemo(() => favoriteScope ? favoriteEntries : entries.filter((entry) => !deckId || (inBook ? bookKeys.has(entry.key) : entry.deckId === deckId)), [entries, favoriteEntries, deckId, favoriteScope, inBook, bookKeys]);
  const filtered = useMemo(() => filterWordEntries(scoped, { ...categories, stages: stage ? [stage] : [], query: search }), [scoped, categories, search, stage]);
  const visible = useMemo(() => shuffleSeed
    ? filtered.map((entry) => [shuffleKey(entry.key, shuffleSeed), entry]).sort((a, b) => a[0] - b[0]).map(([, entry]) => entry)
    : filtered, [filtered, shuffleSeed]);
  const setPageSize = (value) => {
    const next = clampPageSize(value);
    setPageSizeState(next); setPage(1);
    try { localStorage.setItem(PAGE_SIZE_KEY, String(next)); } catch { /* private mode */ }
  };
  const selectedEntries = visible.filter((entry) => selected.has(entry.key));
  const allChecked = visible.length > 0 && visible.every((entry) => selected.has(entry.key));
  const allFavorites = visible.length > 0 && visible.every((entry) => entry.word.favorite);
  const pages = Math.max(1, Math.ceil(visible.length / pageSize));
  const currentPage = Math.min(page, pages);
  const pageEntries = visible.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  // "Only this page": exactly the words shown now are selected, nothing else.
  const pageOnly = pageEntries.length > 0 && selected.size === pageEntries.length && pageEntries.every((entry) => selected.has(entry.key));
  const action = async (run) => {
    if (busy) return;
    setBusy(true); setError("");
    try { await run(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const resetSelection = () => { setSelected(new Set()); setPage(1); };
  const openDeck = (id) => {
    setDeckId(id); setFavoriteScope(false); resetSelection(); setStage(0); setSearch(""); setCategories(emptyCategories());
  };
  const openFavorites = () => {
    openDeck(""); setFavoriteScope(true);
  };
  const favorite = (items, value) => action(async () => {
    await changeMany(favoriteDeckChanges(items, value));
    if (favoriteScope) resetSelection();
  });
  const assign = (items, next) => action(() => {
    const groups = new Map();
    items.forEach(({ deckId: sourceId, word }) => {
      if (!groups.has(sourceId)) groups.set(sourceId, []);
      groups.get(sourceId).push(word.id);
    });
    return changeMany([...groups].map(([id, ids]) => ({ id, transform: (current) => setStages(current, ids, next) })));
  });
  const createBook = (name, keys = []) => action(async () => {
    const book = newBook(name);
    await change(book.id, () => addToBook(book, keys));
    setNaming(null);
    if (!keys.length) openDeck(book.id); else setSelected(new Set());
  });
  const putInBook = (id, items) => action(async () => { await change(id, (current) => addToBook(current, items.map((entry) => entry.key))); setSelected(new Set()); });
  const takeFromBook = (items) => action(async () => { await change(deck.id, (current) => removeFromBook(current, items.map((entry) => entry.key))); resetSelection(); });
  const rename = (name) => action(async () => { await change(deck.id, (current) => renameBook(current, name)); setNaming(null); });
  const removeBook = () => {
    if (!window.confirm(`'${deck.name}' 단어장을 지울까요? 단어는 전체 단어에 그대로 남아요.`)) return;
    action(async () => { await change(deck.id, deleteBook); openDeck(""); });
  };
  const showSource = (entry) => (!deckId || inBook) && entry.deckId !== POOL_ID;
  if (sessionWords) return <div className="lingo-workspace"><Flashcards words={sessionWords} onSaveStages={(changes) => changeMany(stageDeckChanges(changes))} onExit={() => { setSessionWords(null); resetSelection(); }} /></div>;
  const scopeName = favoriteScope ? "즐겨찾기" : deck?.name || "전체 단어";
  const filterCount = categories.partsOfSpeech.length + categories.levels.length + categories.topics.length;
  const toggle = (key) => setSelected((current) => { const next = new Set(current); next.has(key) ? next.delete(key) : next.add(key); return next; });
  const startSession = () => setSessionWords(selectedEntries.map(({ key, deckId: sourceId, word }) => ({ ...word, id: key, deckId: sourceId, sourceWordId: word.id })));
  return <div className="lingo-workspace lgx">
    <header className="lgx-top">
      <div className="lgx-title"><h1>일본어 단어</h1><p role="status">{entries.length.toLocaleString()}개 단어 · {status}</p></div>
      <label className="lgx-search"><Search size={20} /><input aria-label="단어 검색" placeholder="일본어, 읽는 법, 뜻으로 찾기" value={search} onChange={(e) => { setSearch(e.target.value); resetSelection(); }} />
        {search && <button type="button" aria-label="검색어 지우기" onClick={() => { setSearch(""); resetSelection(); }}><X size={16} /></button>}</label>
      <div className="lgx-top-actions">
        {recoveryCount > 0 && <button disabled={busy} onClick={() => action(async () => downloadJson("lingo-recovery.json", await store.exportRecovery()))}><Download size={16} />복구 사본 {recoveryCount}개</button>}
        <button className="lgx-icon" aria-label="단어장 다시 동기화" title="다시 동기화" disabled={busy || !store} onClick={() => action(async () => { await store.load(); await store.sync(); })}><RefreshCw size={18} /></button>
        <button className="lgx-ghost" disabled={!ready} onClick={() => setImporting("")}><Plus size={18} />단어 가져오기</button>
      </div>
    </header>
    {error && <p className="lingo-error" role="alert">{error}</p>}
    {importing !== null && <ImportPanel key={importing} initialDeckId={importing} onClose={() => setImporting(null)} onImported={() => { openDeck(""); setImporting(null); }} />}
    {!ready ? <p className="lgx-loading" role="status">단어를 불러오고 있어요…</p> : !entries.length && !books.length ? <section className="lingo-empty lingo-panel"><BookOpen size={44} strokeWidth={1.3} />
      <h2>첫 일본어 단어를 가져와 볼까요?</h2><p className="lingo-muted">엑셀이나 구글 시트에 정리한 단어가 전체 단어에 모여요.<br />단어장은 그 단어들 중에서 골라 직접 만들어요.</p>
      <button className="lingo-primary" onClick={() => setImporting("")}><Plus size={17} />단어 가져오기</button></section> : <div className="lgx-body">
      <aside className="lgx-side" aria-label="단어장 목록">
        <button aria-current={!deckId && !favoriteScope ? "true" : undefined} onClick={() => openDeck("")}><Library size={20} /><span><strong>전체 단어</strong><small>{entries.length.toLocaleString()}</small></span></button>
        <button aria-current={favoriteScope ? "true" : undefined} onClick={openFavorites}><Star size={20} /><span><strong>즐겨찾기</strong><small>{favoriteEntries.length.toLocaleString()}</small></span></button>
        <p className="lgx-side-label">내 단어장</p>
        {books.map((item) => <button key={item.id} aria-current={!favoriteScope && item.id === deckId ? "true" : undefined} onClick={() => openDeck(item.id)}><BookOpen size={20} /><span><strong>{item.name}</strong><small>{entries.filter((entry) => item.items.some((ref) => ref.id === entry.key)).length.toLocaleString()}</small></span></button>)}
        {oldDecks.map((item) => <button key={item.id} aria-current={!favoriteScope && item.id === deckId ? "true" : undefined} onClick={() => openDeck(item.id)}><BookOpen size={20} /><span><strong>{item.name}</strong><small>{item.words.length.toLocaleString()} · 예전 가져오기</small></span></button>)}
        {naming === "new" ? <NameForm label="새 단어장 이름" disabled={busy} onSubmit={(name) => createBook(name)} onCancel={() => setNaming(null)} />
          : <button className="lgx-side-add" onClick={() => setNaming("new")}><Plus size={20} /><span><strong>새 단어장</strong></span></button>}
      </aside>
      <section className="lgx-main" aria-label="단어 관리">
        <div className="lgx-scope">
          {inBook && naming === "rename" ? <NameForm key={deck.id} initial={deck.name} label="단어장 이름 바꾸기" disabled={busy} onSubmit={rename} onCancel={() => setNaming(null)} />
            : <h2>{scopeName}<span>{scoped.length.toLocaleString()}개</span></h2>}
          {inBook && naming !== "rename" && <div className="lgx-scope-actions"><button onClick={() => setNaming("rename")}><Pencil size={16} />이름 바꾸기</button><button disabled={busy} onClick={removeBook}><Trash2 size={16} />지우기</button></div>}
        </div>
        {inBook && !scoped.length && <p className="lgx-hint">전체 단어에서 단어를 고른 뒤 <b>단어장에 담기</b>를 누르면 여기에 모여요.</p>}
        <div className="lgx-stages" aria-label="단계 필터">{[0, 1, 2, 3, 4, 5].map((value) => <button key={value} aria-pressed={stage === value} onClick={() => { setStage(value); resetSelection(); }}>
          <span>{value ? `${value}단계` : "전체"}</span><strong>{(value ? scoped.filter(({ word }) => word.stage === value).length : scoped.length).toLocaleString()}</strong></button>)}</div>
        <details className="lgx-filters" open={filtersOpen} onToggle={(e) => setFiltersOpen(e.currentTarget.open)}>
          <summary><SlidersHorizontal size={18} /><span>조건으로 고르기</span>{filterCount > 0 && <b>{filterCount}</b>}
            {(filterCount > 0 || stage > 0 || search) && <button type="button" className="lgx-reset" onClick={(e) => { e.preventDefault(); setSearch(""); setStage(0); setCategories(emptyCategories()); resetSelection(); }}>조건 초기화</button>}</summary>
          <div className="lgx-filter-rows">
            {[["레벨", "levels"], ["품사", "partsOfSpeech"]].map(([name, field]) => <CategoryFilter key={field} name={name} field={field} entries={scoped} selected={categories[field]} onChange={(values) => { setCategories((current) => keepAvailableTopics(scoped, { ...current, [field]: values })); resetSelection(); }} />)}
            <TopicFilter entries={scoped} categories={categories} onChange={(values) => { setCategories((current) => ({ ...current, topics: values })); resetSelection(); }} />
            <p className="lgx-filter-help">레벨은 자주 쓰이는 순서예요. Lv.1이 가장 자주 쓰여요. 같은 줄에서는 하나라도, 줄끼리는 모두 맞는 단어를 찾아요.</p>
          </div>
        </details>
        <div className="lgx-bar">
          <div className="lgx-bar-left">
            <label className="lgx-check-all"><input type="checkbox" checked={allChecked} disabled={busy || !visible.length} onChange={() => setSelected((current) => {
              const next = new Set(current); visible.forEach((entry) => allChecked ? next.delete(entry.key) : next.add(entry.key)); return next;
            })} /><span>결과 {visible.length.toLocaleString()}개 모두</span></label>
            {visible.length > pageEntries.length && <label className="lgx-check-all"><input type="checkbox" checked={pageOnly} disabled={busy || !pageEntries.length} onChange={() => setSelected(pageOnly ? new Set() : new Set(pageEntries.map((entry) => entry.key)))} /><span>이 페이지만</span></label>}
          </div>
          <div className="lgx-bar-tools">
            <button type="button" className="lgx-tool" aria-pressed={Boolean(shuffleSeed)} title={shuffleSeed ? "누를 때마다 다시 섞어요" : "단어 순서를 무작위로 섞어요"}
              onClick={() => { setShuffleSeed(1 + Math.floor(Math.random() * 2147483646)); setPage(1); }}><Shuffle size={17} />{shuffleSeed ? "다시 섞기" : "섞기"}</button>
            {shuffleSeed > 0 && <button type="button" className="lgx-tool" title="원래 순서로" onClick={() => { setShuffleSeed(0); setPage(1); }}><ArrowDownAZ size={17} />순서대로</button>}
            <button className="lgx-tool lgx-star-all" disabled={busy || !visible.length} aria-pressed={allFavorites} onClick={() => favorite(visible, !allFavorites)}><Star size={17} fill={allFavorites ? "currentColor" : "none"} />{allFavorites ? "모두 즐겨찾기 해제" : "모두 즐겨찾기"}</button>
            <div className="lgx-page-size" role="group" aria-label="한 페이지 단어 수">
              <button type="button" aria-label="5개 줄이기" disabled={pageSize <= 10} onClick={() => setPageSize(pageSize - 5)}><Minus size={16} /></button>
              <span><strong>{pageSize}</strong>개씩</span>
              <button type="button" aria-label="5개 늘리기" disabled={pageSize >= 100} onClick={() => setPageSize(pageSize + 5)}><Plus size={16} /></button>
            </div>
          </div>
        </div>
        <div className={`lgx-selection${selectedEntries.length ? " has-selection" : ""}`} aria-live="polite">
          <span className="lgx-selected-count"><strong>{selectedEntries.length.toLocaleString()}</strong>개 선택</span>
          {selectedEntries.length > 0 && <button className="lgx-tool" onClick={() => setSelected(new Set())}><X size={16} />선택 해제</button>}
          <select aria-label="선택한 단어 단계 지정" value="" disabled={busy || !selectedEntries.length} onChange={(e) => assign(selectedEntries, Number(e.target.value))}>
            <option value="">단계 지정</option>{[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value}단계</option>)}</select>
          {inBook ? <button className="lgx-tool" disabled={busy || !selectedEntries.length} onClick={() => takeFromBook(selectedEntries)}><FolderMinus size={17} />단어장에서 빼기</button>
            : <BookPicker books={books} count={selectedEntries.length} disabled={busy || !selectedEntries.length} onPick={(id) => putInBook(id, selectedEntries)} onCreate={(name) => createBook(name, selectedEntries.map((entry) => entry.key))} />}
          <button className="lgx-start" disabled={!selectedEntries.length || busy} onClick={startSession}><Play size={18} fill="currentColor" />학습 시작</button>
        </div>
        <div className="lgx-grid">{pageEntries.map((entry) => { const { key, word, deckName } = entry; const wordLabel = `${word.japanese}${showSource(entry) ? ` (${deckName})` : ""}`; const checked = selected.has(key); return <article className={`lgx-card${checked ? " is-selected" : ""}`} key={key}>
          <div className="lgx-card-top">
            <label className="lgx-card-check"><input type="checkbox" aria-label={`${wordLabel} 선택`} checked={checked} disabled={busy} onChange={() => toggle(key)} /></label>
            <div className="lgx-card-tools">
              <button className="lingo-favorite-toggle" aria-label={`${wordLabel} 즐겨찾기 ${word.favorite ? "해제" : "추가"}`} aria-pressed={word.favorite} title={word.favorite ? "즐겨찾기 해제" : "즐겨찾기 추가"} disabled={busy} onClick={() => favorite([entry], !word.favorite)}><Star size={19} fill={word.favorite ? "currentColor" : "none"} /></button>
              <select className={`lgx-stage s${word.stage}`} aria-label={`${wordLabel} 단계`} value={word.stage} disabled={busy} onChange={(e) => assign([entry], Number(e.target.value))}>{[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value}단계</option>)}</select>
            </div>
          </div>
          <div className="lgx-card-word" onClick={(e) => { if (!busy && !e.target.closest("button")) toggle(key); }}>
            <span className="lgx-jp"><strong lang="ja">{word.japanese}</strong><SpeakButton text={speechText(word.japanese, word.reading)} label={`${word.japanese} 발음 듣기`} /></span>
            {word.reading && word.reading !== word.japanese && <span className="lgx-reading" lang="ja">{word.reading}</span>}
            <p className="lgx-meaning">{word.meaning}</p>
          </div>
          <div className="lgx-tags">{word.level && <span className="lgx-level">{levelLabel(word.level)}</span>}{word.partsOfSpeech.map((part) => <span key={`part:${part}`}>{part}</span>)}{wordTopicGroups(word).map((topic) => <span key={`topic:${topic}`} className="lgx-topic" title={word.topics.join(", ")}>{topic}</span>)}</div>
          {word.example && <p className="lgx-example" lang="ja">{word.example}</p>}
          {showSource(entry) && <small className="lgx-source"><BookOpen size={13} />{deckName}</small>}
        </article>; })}</div>
        {!visible.length && <p className="lingo-empty-result" role="status">{favoriteScope && !favoriteEntries.length ? "별표를 누른 단어가 여기에 모여요." : "조건에 맞는 단어가 없어요."}</p>}
        {pages > 1 && <nav className="lgx-pages" aria-label="단어 목록 페이지"><button disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>이전</button><span><strong>{currentPage}</strong> / {pages}</span><button disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>다음</button></nav>}
      </section>
    </div>}
  </div>;
}
