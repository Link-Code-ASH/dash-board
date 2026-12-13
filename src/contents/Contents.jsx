import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useHubRuntime } from "../hub/context.jsx";
import {
  ArrowRight, BookOpen, BookText, CalendarDays, Check, ChevronDown, Clapperboard, ClipboardPaste, ExternalLink, Gamepad2, Hourglass, ImagePlus,
  ListTodo, MessageCircle, Minus, Pencil, Plus, RefreshCw, Search, Send, Shapes, Sparkles, Star, Trash2, Tv, Undo2, X,
} from "lucide-react";
import { useContents } from "./ContentsProvider.jsx";
import {
  PARTS, TYPES, archiveNumbers, backlogItems, collectionStats, dDayLabel, daysUntil, emptyItem, isTodo, isUpcoming, localDateKey,
  typeLabel, uid, upcomingItems, visibleItems,
} from "./model.js";
import { awaitingAnswer, nextQuestion } from "./interview.js";
import { coverUrl, imageFromUrl, naverSearch, prepareCover, proxyImage, saveCover } from "./cloud.js";
import { imageFromTransfer, mayHoldImage } from "./intake.js";
import { downloadCover, searchCovers } from "./coverSearch.js";
import "./fonts.css";
import "./contents.css";
import "./magazine.css";

const typeIcons = { webtoon: BookOpen, drama: Tv, movie: Clapperboard, anime: Sparkles, novel: BookText, game: Gamepad2, etc: Shapes };
const SORTS = [{ id: "edited", label: "최근 수정" }, { id: "rating", label: "평점" }, { id: "title", label: "이름" }];
const dotted = (date) => date.replaceAll("-", ".");
// The last time a title was edited, shown as a plain local date.
const editedOn = (item) => dotted(localDateKey(new Date(item.updatedAt || item.createdAt)));
const recordNo = (number) => `No.${String(number || 0).padStart(3, "0")}`;
const answers = (item) => (item.dialogue || []).filter((entry) => entry.role === "me");
// What a card shows under the title: the one-line review, else the latest answer from the Q&A.
const excerpt = (item) => item.review || answers(item).at(-1)?.text || "";
const WHO = { me: "나", claude: "Claude", guide: "질문" };
// Magazine section kickers above each part's Korean name.
const KICKERS = { upcoming: "02 · Coming Soon", todo: "03 · Reading List", done: "01 · The Reviews" };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const NO_STORY = { cover: null, coverUrl: "" };
const GOOGLE_HINTS = { movie: "영화 포스터", drama: "드라마 포스터", anime: "애니 포스터", webtoon: "웹툰", novel: "소설 표지", game: "게임 표지", etc: "포스터" };

function useCover(item) {
  const { userId } = useContents();
  const [url, setUrl] = useState("");
  useEffect(() => {
    let live = true;
    setUrl(item.cover ? "" : item.coverUrl);
    if (item.cover) coverUrl(userId, item.cover).then((value) => live && setUrl(value)).catch(() => live && setUrl(item.coverUrl));
    return () => { live = false; };
  }, [item.cover, item.coverUrl, userId]);
  return url;
}

// Lucide's star outline. Its centre line is x = 12, so clipping at 24 * fill cuts the star exactly in half at 0.5.
const STAR_PATH = "M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z";

function StarGlyph({ fill = 0, ghost = 0, size = 16 }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <svg className="ct-star" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <clipPath id={`${id}f`}><rect x="0" y="0" width={24 * fill} height="24" /></clipPath>
        <clipPath id={`${id}g`}><rect x="0" y="0" width={24 * ghost} height="24" /></clipPath>
      </defs>
      <path className="ct-star-off" d={STAR_PATH} />
      {ghost > fill && <path className="ct-star-ghost" d={STAR_PATH} clipPath={`url(#${id}g)`} />}
      {fill > 0 && <path className="ct-star-on" d={STAR_PATH} clipPath={`url(#${id}f)`} />}
    </svg>
  );
}
const starFill = (value, index) => Math.max(0, Math.min(1, value - index));

function Stars({ rating, size = 14 }) {
  return (
    <span className="ct-stars" role="img" aria-label={rating ? `별점 ${rating}점` : "평가 전"}>
      {[0, 1, 2, 3, 4].map((index) => <StarGlyph key={index} fill={starFill(rating, index)} size={size} />)}
    </span>
  );
}

// Covers sit in a wide frame. A wide picture fills it; a tall or square one (an older poster) is shown
// whole over a blurred copy of itself, so nothing important is cut off.
function Cover({ item, url, className = "" }) {
  const Icon = typeIcons[item.type] || Shapes;
  const [tall, setTall] = useState(false);
  useEffect(() => { setTall(false); }, [url]);
  return (
    <span className={`ct-cover ${tall ? "is-tall" : ""} ${className}`}>
      {url ? (
        <>
          {tall && <img className="ct-cover-fill" src={url} alt="" aria-hidden="true" draggable="false" />}
          <img src={url} alt="" draggable="false"
            onLoad={(event) => setTall(event.currentTarget.naturalHeight > event.currentTarget.naturalWidth * 0.75)} />
        </>
      ) : (
        <span className="ct-cover-blank"><Icon size={22} strokeWidth={1.5} /><span>{item.title || "표지"}</span></span>
      )}
    </span>
  );
}

function RecordCard({ item, number, onOpen, featured = false }) {
  const url = useCover(item);
  const text = excerpt(item);
  const count = answers(item).length;
  return (
    <button type="button" className={featured ? "ct-card is-featured" : "ct-card"} onClick={() => onOpen(item.id)} aria-label={`${item.title} 기록 열기`}>
      <Cover item={item} url={url} />
      <span className="ct-card-body">
        <span className="ct-card-top">
          <span className="ct-no">{recordNo(number)}</span>
          <span className="ct-type">{typeLabel(item.type)}</span>
        </span>
        <strong className="ct-card-title">{item.title}</strong>
        <span className="ct-card-score"><Stars rating={item.rating} size={14} /><b>{item.rating ? item.rating.toFixed(1) : "–"}</b></span>
        <span className={text ? "ct-card-text" : "ct-card-text is-empty"}>{text || "아직 감상평이 없어요."}</span>
        <span className="ct-card-foot">
          <span><MessageCircle size={12} />문답 {count}</span>
          <span>{editedOn(item)} 수정</span>
        </span>
      </span>
    </button>
  );
}

// Bar widths for the cover's barcode, drawn from the issue's digits so it stays the same for the same issue.
function barcodeBars(seed) {
  const digits = `9${seed}`.padEnd(13, "7").slice(0, 13);
  const bars = [1, 1, 1];
  for (const digit of digits) bars.push(1 + (Number(digit) % 3), 1 + ((Number(digit) * 7) % 2), 1 + ((Number(digit) + 1) % 3), 1);
  return [...bars, 1, 1, 1];
}

function Barcode({ seed, label }) {
  let x = 0;
  const rects = barcodeBars(seed).map((width, index) => {
    const rect = index % 2 === 0 ? <rect key={index} x={x} y="0" width={width} height="34" /> : null;
    x += width;
    return rect;
  });
  return (
    <span className="ct-mag-barcode" aria-hidden="true">
      <svg viewBox={`0 0 ${x} 34`} preserveAspectRatio="none">{rects}</svg>
      <small>{label}</small>
    </span>
  );
}

// The magazine cover: the latest review that has a picture fills it, under the nameplate, with cover lines
// for what is coming and what is waiting, and a barcode. Clicking a line opens that title.
function MagazineCover({ story, issue, stats, coming, backlog, onOpen }) {
  const url = useCover(story || NO_STORY);
  const now = new Date();
  const text = story ? excerpt(story) : "";
  return (
    <section className={url ? "ct-mag has-photo" : "ct-mag"} aria-label="이번 호 표지">
      {url && <img className="ct-mag-photo" src={url} alt="" draggable="false" />}
      <div className="ct-mag-top">
        <span>My Culture Archive</span>
        <span className="ct-issue">{MONTHS[now.getMonth()]} {now.getFullYear()} · Issue {issue}</span>
      </div>
      <h1 className="ct-mag-name">Contents</h1>
      <p className="ct-mag-tag">보고, 읽고, 플레이한 모든 것의 기록</p>
      <ul className="ct-mag-lines">
        <li className="ct-mag-count"><span>Inside</span><strong><b>{stats.total}</b>편의 리뷰</strong></li>
        {coming.slice(0, 2).map((item) => (
          <li key={item.id}>
            <button type="button" onClick={() => onOpen(item.id)}>
              <span>Coming Soon</span>
              <strong>{item.title}</strong>
              <em>{item.releaseDate ? `${dotted(item.releaseDate).slice(5)} · ${dDayLabel(daysUntil(item.releaseDate))}` : "출시일 미정"}</em>
            </button>
          </li>
        ))}
        {backlog.length > 0 && (
          <li>
            <button type="button" onClick={() => onOpen(backlog[0].id)}>
              <span>Reading List</span>
              <strong>{backlog[0].title}</strong>
              <em>{backlog.length > 1 ? `외 ${backlog.length - 1}편이 기다려요` : "다음에 볼 작품"}</em>
            </button>
          </li>
        )}
      </ul>
      {story ? (
        <button type="button" className="ct-mag-story" onClick={() => onOpen(story.id)} aria-label={`${story.title} 기록 열기`}>
          <span className="ct-mag-kicker">Cover Story · {typeLabel(story.type)}</span>
          <strong>{story.title}</strong>
          {text && <q>{text}</q>}
          <span className="ct-mag-score"><Stars rating={story.rating} size={17} /><b>{story.rating ? story.rating.toFixed(1) : "–"}</b></span>
        </button>
      ) : (
        <div className="ct-mag-story">
          <span className="ct-mag-kicker">Cover Story</span>
          <strong>첫 리뷰를 기다리는 중</strong>
          <q>다 본 작품을 리뷰에 적으면 이 표지에 실려요.</q>
        </div>
      )}
      <Barcode seed={`${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${issue}`} label={`No.${issue} · ${dotted(localDateKey())}`} />
    </section>
  );
}

// A small type picker that opens a popover of the seven kinds.
function TypePick({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => { if (!ref.current?.contains(event.target)) setOpen(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  const Icon = typeIcons[value] || Shapes;
  return (
    <span className="ct-typepick" ref={ref}>
      <button type="button" className="ct-typepick-btn" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)} title="종류 바꾸기">
        <Icon size={15} strokeWidth={1.8} /><span>{typeLabel(value)}</span><ChevronDown size={13} />
      </button>
      {open && (
        <span className="ct-typepick-menu" role="listbox" aria-label="종류">
          {TYPES.map((type) => {
            const TypeIcon = typeIcons[type.id];
            return (
              <button key={type.id} type="button" role="option" aria-selected={value === type.id} onClick={() => { onChange(type.id); setOpen(false); }}>
                <TypeIcon size={15} strokeWidth={1.8} />{type.label}
              </button>
            );
          })}
        </span>
      )}
    </span>
  );
}

const TYPE_KEY = "hub-contents-quick-type-v1";
const readType = (part) => { try { return JSON.parse(localStorage.getItem(TYPE_KEY) || "{}")[part] || "drama"; } catch { return "drama"; } };
const writeType = (part, type) => {
  try { localStorage.setItem(TYPE_KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(TYPE_KEY) || "{}"), [part]: type })); } catch { /* private mode */ }
};

// One line to add a title: pick the kind, type the name, press Enter. Upcoming titles also take a date.
function QuickAdd({ part, onAdd }) {
  const [title, setTitle] = useState("");
  const [type, setType] = useState(() => readType(part));
  const [date, setDate] = useState("");
  const inputRef = useRef(null);
  const pick = (next) => { setType(next); writeType(part, next); inputRef.current?.focus(); };
  const submit = (event) => {
    event.preventDefault();
    if (!title.trim()) { inputRef.current?.focus(); return; }
    onAdd({ title: title.trim(), type, releaseDate: part === "upcoming" ? date : "" });
    setTitle("");
    setDate("");
    inputRef.current?.focus();
  };
  const placeholder = { upcoming: "기다리는 작품", todo: "보고 싶은 작품", done: "다 본 작품" }[part];
  return (
    <form className={`ct-quick ct-quick-${part}`} onSubmit={submit}>
      <TypePick value={type} onChange={pick} />
      <input ref={inputRef} className="ct-quick-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder={placeholder} maxLength={120} aria-label={`${placeholder} 제목`} />
      {part === "upcoming" && (
        <label className={date ? "ct-quick-date has-date" : "ct-quick-date"} title="출시일 (Flow 일정에 표시돼요)">
          <CalendarDays size={15} />
          <span>{date ? dotted(date).slice(5) : "날짜"}</span>
          <input type="date" value={date} onChange={(event) => setDate(event.target.value)} aria-label="출시일" />
        </label>
      )}
      <button type="submit" className="ct-quick-add" aria-label="추가"><Plus size={17} /></button>
    </form>
  );
}

function UpcomingRow({ item, onOpen, onMove }) {
  const days = daysUntil(item.releaseDate);
  return (
    <div className={`ct-row${days !== null && days <= 0 ? " is-out" : ""}`}>
      <button type="button" className="ct-row-main" onClick={() => onOpen(item.id)}>
        <span className="ct-row-date">
          <b>{item.releaseDate ? dotted(item.releaseDate).slice(5) : "미정"}</b>
          {item.releaseDate && <span className="ct-dday">{dDayLabel(days)}</span>}
        </span>
        <span className="ct-row-body">
          <strong>{item.title}</strong>
          <span>{typeLabel(item.type)}{item.releaseDate ? ` · ${item.releaseDate.slice(0, 4)}` : " · 출시일 미정"}</span>
        </span>
      </button>
      <span className="ct-row-actions">
        <button type="button" onClick={() => onMove(item, "todo")} title="볼 것으로 옮기기" aria-label={`${item.title} 볼 것으로 옮기기`}><ArrowRight size={15} /></button>
        <button type="button" onClick={() => onMove(item, "done")} title="다 봤어요 (리뷰로)" aria-label={`${item.title} 다 봤어요`}><Check size={15} /></button>
      </span>
    </div>
  );
}

function TodoRow({ item, index, onOpen, onMove }) {
  return (
    <div className="ct-row">
      <button type="button" className="ct-row-main" onClick={() => onOpen(item.id)}>
        <span className="ct-row-num">{String(index + 1).padStart(2, "0")}</span>
        <span className="ct-row-body">
          <strong>{item.title}</strong>
          <span>{item.review ? `${typeLabel(item.type)} · ${item.review}` : typeLabel(item.type)}</span>
        </span>
      </button>
      <span className="ct-row-actions">
        <button type="button" className="ct-row-done" onClick={() => onMove(item, "done")} title="다 봤어요 (리뷰로)" aria-label={`${item.title} 다 봤어요`}><Check size={15} /><span>다 봤어요</span></button>
      </span>
    </div>
  );
}

function Panel({ part, count, icon: Icon, hint, children, extra = null }) {
  return (
    <section className={`ct-panel ct-panel-${part}`} aria-label={PARTS.find((entry) => entry.id === part).label}>
      <div className="ct-panel-head">
        <div className="ct-panel-title">
          <span className="ct-kicker">{KICKERS[part]}</span>
          <h2><Icon size={16} strokeWidth={2} />{PARTS.find((entry) => entry.id === part).label}<b>{count}</b></h2>
        </div>
        {extra}
      </div>
      {hint && <p className="ct-panel-hint">{hint}</p>}
      {children}
    </section>
  );
}

// Lets a dialog take an image dropped anywhere on it or pasted while it is open, from a file, a copied
// image or a picture dragged straight out of another page (Google Images). onImage gets the image data.
function useImageIntake(onImage) {
  const { userId } = useContents();
  const [dragging, setDragging] = useState(false);
  const [state, setState] = useState({ busy: false, error: "" });
  const depth = useRef(0);
  const latest = useRef(onImage);
  latest.current = onImage;
  const take = async (source) => {
    if (!source) return;
    setState({ busy: true, error: "" });
    try {
      const blob = source.file || await imageFromUrl(source.url, Boolean(userId));
      if (!blob) throw new Error("이 이미지는 바로 가져올 수 없어요. 이미지를 우클릭해서 '이미지 복사' 후 붙여넣어(Ctrl+V) 주세요.");
      await latest.current(blob);
      setState({ busy: false, error: "" });
    } catch (problem) {
      setState({ busy: false, error: problem.message });
    }
  };
  useEffect(() => {
    const onPaste = (event) => {
      const source = imageFromTransfer(event.clipboardData);
      if (!source) return;
      // Text pasted into a field stays text; only a real picture (or nothing else) becomes the cover.
      const typing = event.target.closest?.("input, textarea, [contenteditable]");
      if (typing && !source.file && event.clipboardData.getData("text/plain")) return;
      event.preventDefault();
      void take(source);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [userId]);
  const handlers = {
    onDragEnter: (event) => { if (!mayHoldImage(event.dataTransfer)) return; event.preventDefault(); depth.current += 1; setDragging(true); },
    onDragOver: (event) => { if (!mayHoldImage(event.dataTransfer)) return; event.preventDefault(); event.dataTransfer.dropEffect = "copy"; },
    onDragLeave: () => { depth.current = Math.max(0, depth.current - 1); if (!depth.current) setDragging(false); },
    onDrop: (event) => {
      if (!mayHoldImage(event.dataTransfer)) return;
      event.preventDefault();
      depth.current = 0;
      setDragging(false);
      void take(imageFromTransfer(event.dataTransfer));
    },
  };
  return { dragging, handlers, ...state };
}

// Looks for cover candidates for a title; a new search drops the answer of the one before it.
function useCoverFinder() {
  const { userId } = useContents();
  const [found, setFound] = useState({ status: "idle", list: [], term: "" });
  const ref = useRef(null);
  useEffect(() => () => ref.current?.abort(), []);
  const find = (title, type) => {
    ref.current?.abort();
    const controller = new AbortController();
    ref.current = controller;
    const term = `${type}:${title.trim()}`;
    setFound((current) => ({ ...current, status: "loading", term }));
    searchCovers(title, type, { signal: controller.signal, naver: userId ? naverSearch : null })
      .then((list) => { if (!controller.signal.aborted) setFound({ status: "done", list, term }); })
      .catch(() => { if (!controller.signal.aborted) setFound({ status: "done", list: [], term }); });
  };
  return { found, find };
}

// Image data for a picked candidate: from its host when allowed, else through our server function (signed in).
async function candidateImage(candidate, signedIn) {
  return await downloadCover(candidate.url)
    || (signedIn && (await proxyImage(candidate.url) || (candidate.thumb && candidate.thumb !== candidate.url && await proxyImage(candidate.thumb))))
    || null;
}

// The picture on the clipboard (Chrome asks once for permission), or null when there is none.
async function clipboardImage() {
  if (!navigator.clipboard?.read) throw new Error("no clipboard");
  for (const entry of await navigator.clipboard.read()) {
    const type = entry.types.find((name) => /^image\/(png|jpeg|webp|gif)$/.test(name));
    if (type) return entry.getType(type);
  }
  return null;
}

// After the Google button opens image search in another tab, coming back to HUB takes the picture the
// person copied there ("이미지 복사") without a Ctrl+V. arm() is called by the Google button.
function useClipboardReturn(onImage, onBlocked) {
  const armed = useRef(false);
  const latest = useRef({ onImage, onBlocked });
  latest.current = { onImage, onBlocked };
  useEffect(() => {
    const back = async () => {
      if (!armed.current || document.visibilityState === "hidden") return;
      armed.current = false;
      try {
        const blob = await clipboardImage();
        if (blob) await latest.current.onImage(blob);
      } catch { latest.current.onBlocked?.(); }
    };
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", back);
    return () => { window.removeEventListener("focus", back); document.removeEventListener("visibilitychange", back); };
  }, []);
  return () => { armed.current = true; };
}

const googleImages = (title, type) => `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(`${title.trim()} ${GOOGLE_HINTS[type] || "포스터"}`)}`;

// The cover picker inside a record: found candidates, Google search, paste and file, all applied at once.
function CoverChoices({ found, onFind, onPick, google, onGoogle, onPaste, onFile }) {
  return (
    <div className="ct-choices">
      <div className="ct-choices-tools">
        <a href={google} target="_blank" rel="noreferrer" onClick={onGoogle}><ExternalLink size={13} />구글에서 찾기</a>
        <button type="button" onClick={onPaste}><ClipboardPaste size={13} />붙여넣기</button>
        <button type="button" onClick={onFile}><ImagePlus size={13} />파일</button>
        <button type="button" className="ct-choices-again" onClick={onFind} disabled={found.status === "loading"} aria-label="후보 다시 찾기" title="후보 다시 찾기"><RefreshCw size={13} /></button>
      </div>
      {found.status === "loading" ? (
        <p className="ct-suggest-note" role="status">표지를 찾는 중…</p>
      ) : found.list.length ? (
        <div className="ct-suggest-grid">
          {found.list.slice(0, 9).map((candidate) => (
            <button key={candidate.url} type="button" className="ct-suggest-item" onClick={() => onPick(candidate)}
              title={`${candidate.title} · ${candidate.source}`} aria-label={`${candidate.title} 표지 쓰기`}>
              <img src={candidate.thumb || candidate.url} alt="" loading="lazy" referrerPolicy="no-referrer"
                onError={(event) => { event.currentTarget.parentElement.hidden = true; }} />
              <span>{candidate.source}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="ct-suggest-note">{found.status === "done" ? "알맞은 후보가 없어요." : ""}</p>
      )}
      <p className="ct-choices-tip">구글에서 이미지를 우클릭해 <b>이미지 복사</b>를 누르고 이 창으로 돌아오면 바로 표지가 돼요.</p>
    </div>
  );
}

function Modal({ label, onClose, className = "", intake = null, children }) {
  const { displayMode } = useHubRuntime();
  useEffect(() => {
    const onKey = (event) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = overflow; };
  }, [onClose]);
  return createPortal(
    <div className={`ct-layer ${displayMode === "mobile" ? "ct-layer-mobile" : ""}`}>
      <div className="ct-overlay" onPointerDown={(event) => event.target === event.currentTarget && onClose()}>
        <section className={`ct-modal ${className}`} role="dialog" aria-modal="true" aria-label={label} {...(intake?.handlers || {})}>
          <button type="button" className="ct-close" onClick={onClose} aria-label="닫기"><X size={20} /></button>
          {children}
          {intake?.dragging && <div className="ct-drop-veil" aria-hidden="true"><ImagePlus size={30} strokeWidth={1.6} /><strong>여기에 놓으면 표지가 돼요</strong><span>크기는 알아서 맞춰요</span></div>}
        </section>
      </div>
    </div>,
    document.getElementById("root") || document.body,
  );
}

// The Q&A review. Claude writes the chat's questions and answers here; the built-in questions work without it.
function Dialogue({ item, onChange }) {
  const dialogue = item.dialogue || [];
  const visible = dialogue.filter((entry) => !entry.skipped);
  const [text, setText] = useState("");
  const waiting = awaitingAnswer(visible);
  const next = nextQuestion(item);
  const listRef = useRef(null);
  // Keeps the newest entry in view inside the list without moving the dialog itself.
  useEffect(() => { if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight; }, [visible.length]);
  const push = (entry) => onChange([...dialogue, { id: uid(), at: new Date().toISOString(), ...entry }]);
  const ask = () => next && push({ role: "guide", text: next });
  const answer = (event) => {
    event?.preventDefault();
    if (!text.trim()) return;
    push({ role: "me", text: text.trim() });
    setText("");
  };
  // Swapping keeps the unanswered question marked as skipped (hidden) so the plan moves past it.
  const swap = () => {
    const marked = [...dialogue.slice(0, -1), { ...dialogue.at(-1), skipped: true }];
    const after = nextQuestion({ ...item, dialogue: marked });
    onChange(after ? [...marked, { id: uid(), at: new Date().toISOString(), role: "guide", text: after }] : marked);
  };
  const drop = (id) => onChange(dialogue.filter((entry) => entry.id !== id));
  return (
    <section className="ct-dialogue" aria-label="감상 문답">
      <div className="ct-dialogue-head">
        <h3>감상 문답</h3>
        <span>답변 {answers(item).length}</span>
      </div>
      {visible.length ? (
        <ol className="ct-qa" ref={listRef}>
          {visible.map((entry) => (
            <li key={entry.id} className={entry.role === "me" ? "ct-qa-item ct-qa-me" : "ct-qa-item ct-qa-ask"}>
              <span className="ct-qa-who">{WHO[entry.role]}</span>
              <p>{entry.text}</p>
              <button type="button" className="ct-qa-drop" onClick={() => drop(entry.id)} aria-label="이 문답 지우기"><X size={13} /></button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="ct-dialogue-empty">프로젝트 채팅에서 Claude와 이 작품 이야기를 나누면, 그 문답이 여기에 차곡차곡 기록돼요. 혼자 적고 싶을 땐 아래 질문으로 시작해 보세요.</p>
      )}
      {waiting ? (
        <form className="ct-reply" onSubmit={answer}>
          <textarea className="ct-input ct-textarea" rows={2} value={text} onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) answer(event); }}
            placeholder="생각나는 대로 적어 보세요 (Ctrl+Enter로 보내기)" aria-label="답변" />
          <div className="ct-reply-actions">
            {visible.at(-1).role === "guide" && <button type="button" className="ct-btn ct-btn-ghost" onClick={swap}><RefreshCw size={14} />다른 질문</button>}
            <button type="submit" className="ct-btn ct-btn-primary" disabled={!text.trim()}><Send size={15} />답하기</button>
          </div>
        </form>
      ) : next ? (
        <button type="button" className="ct-btn ct-ask" onClick={ask}><MessageCircle size={16} />{visible.length ? "다음 질문 받기" : "기본 질문으로 시작하기"}</button>
      ) : null}
    </section>
  );
}

function Record({ item, number, onClose, onEdit, onRemove, onMove, onPatch, onDialogue, onCover }) {
  const { userId } = useContents();
  const url = useCover(item);
  const hasCover = Boolean(item.cover || item.coverUrl);
  const finder = useCoverFinder();
  const [picking, setPicking] = useState(false);
  const [note, setNote] = useState({ text: "", error: false });
  const [undo, setUndo] = useState(null);
  const fileRef = useRef(null);
  useEffect(() => { setPicking(false); setUndo(null); setNote({ text: "", error: false }); }, [item.id]);
  const remember = () => setUndo({ cover: item.cover || null, coverUrl: item.coverUrl || "" });
  const done = (text) => { setNote({ text, error: false }); setPicking(false); };
  const applyImage = async (blob, text = "표지를 바꿨어요") => {
    setNote({ text: "표지를 넣는 중…", error: false });
    try { remember(); await onCover(blob); done(text); }
    catch (problem) { setNote({ text: problem.message, error: true }); }
  };
  const intake = useImageIntake((blob) => applyImage(blob));
  const armGoogle = useClipboardReturn((blob) => applyImage(blob, "복사한 이미지로 표지를 바꿨어요"),
    () => setNote({ text: "복사한 이미지를 Ctrl+V로 붙여넣어 주세요.", error: false }));
  const term = `${item.type}:${item.title.trim()}`;
  const find = () => { if (item.title.trim().length >= 2) finder.find(item.title, item.type); };
  // Titles without a cover look for candidates as soon as the record opens, so the picker is ready.
  useEffect(() => { if (!hasCover) find(); }, [item.id]);
  const togglePicker = () => {
    setPicking((open) => !open);
    if (finder.found.term !== term) find();
  };
  const pick = async (candidate) => {
    setNote({ text: "표지를 가져오는 중…", error: false });
    const blob = await candidateImage(candidate, Boolean(userId));
    if (blob) { await applyImage(blob); return; }
    remember();
    onPatch({ cover: null, coverUrl: candidate.thumb || candidate.url });
    done("표지를 바꿨어요");
  };
  const paste = async () => {
    try {
      const blob = await clipboardImage();
      if (blob) await applyImage(blob);
      else setNote({ text: "복사한 이미지가 없어요. 이미지를 우클릭(휴대폰은 길게 눌러) 복사한 뒤 눌러 주세요.", error: true });
    } catch { setNote({ text: "여기서는 붙여넣기 버튼이 막혀 있어요. Ctrl+V로 붙여넣어 주세요.", error: true }); }
  };
  const revert = () => { if (!undo) return; onPatch(undo); setUndo(null); setNote({ text: "이전 표지로 되돌렸어요", error: false }); };
  const status = intake.busy ? "표지를 가져오는 중…" : intake.error || note.text;
  const upcoming = isUpcoming(item);
  const todo = isTodo(item);
  const waiting = upcoming || todo;
  const [review, setReview] = useState(item.review);
  useEffect(() => { setReview(item.review); }, [item.id, item.review]);
  const saveReview = () => { if (review.trim() !== item.review) onPatch({ review: review.trim() }); };
  const days = daysUntil(item.releaseDate);
  const [confirm, setConfirm] = useState(false);
  return (
    <Modal label={`${item.title} 기록`} onClose={onClose} className={upcoming ? "ct-record ct-record-upcoming" : "ct-record"} intake={intake}>
      <aside className="ct-record-side">
        <button type="button" className={hasCover ? "ct-cover-btn" : "ct-cover-btn is-empty"} onClick={togglePicker} aria-expanded={picking} aria-label={hasCover ? "표지 바꾸기" : "표지 찾기"}>
          <Cover item={item} url={url} className="ct-cover-large" />
          <span className="ct-cover-cta"><ImagePlus size={14} />{hasCover ? "표지 바꾸기" : "표지 찾기"}</span>
        </button>
        {(status || undo) && (
          <p className={intake.error || note.error ? "ct-drop-hint ct-error" : "ct-drop-hint"} role="status">
            {status}
            {undo && !intake.busy && <button type="button" className="ct-undo" onClick={revert}><Undo2 size={12} />되돌리기</button>}
          </p>
        )}
        {picking && (
          <CoverChoices found={finder.found} onFind={find} onPick={(candidate) => void pick(candidate)}
            google={googleImages(item.title, item.type)} onGoogle={armGoogle} onPaste={() => void paste()} onFile={() => fileRef.current?.click()} />
        )}
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden
          onChange={(event) => { const file = event.target.files[0]; event.target.value = ""; if (file) void applyImage(file); }} />
        <div className="ct-record-meta">
          <span className="ct-no">{upcoming ? "출시 예정" : todo ? "볼 것" : recordNo(number)}</span>
          <h2>{item.title}</h2>
          <span className="ct-type">{typeLabel(item.type)}</span>
          {upcoming ? (
            <label className="ct-record-score ct-record-date">
              <b className="ct-dday">{dDayLabel(days)}</b>
              <input type="date" className="ct-input" value={item.releaseDate} onChange={(event) => onPatch({ releaseDate: event.target.value })} aria-label="출시일" />
            </label>
          ) : todo ? null : (
            <RatingPicker compact value={item.rating} onChange={(rating) => onPatch({ rating })} />
          )}
          <span className="ct-updated">마지막 수정 {editedOn(item)}</span>
        </div>
        <div className="ct-actions">
          {confirm ? (
            <>
              <span className="ct-confirm-text">기록을 지울까요?</span>
              <button type="button" className="ct-btn ct-btn-danger" onClick={onRemove}>지우기</button>
              <button type="button" className="ct-btn" onClick={() => setConfirm(false)}>취소</button>
            </>
          ) : (
            <>
              {waiting && <button type="button" className="ct-btn ct-btn-primary" onClick={() => onMove(item, "done")}><Check size={16} />다 봤어요</button>}
              {upcoming && <button type="button" className="ct-btn" onClick={() => onMove(item, "todo")}><ListTodo size={16} />볼 것으로</button>}
              <button type="button" className={waiting ? "ct-btn ct-btn-square" : "ct-btn"} onClick={onEdit} aria-label="제목·종류·표지 수정" title="제목·종류·표지 수정"><Pencil size={16} />{waiting ? null : "수정"}</button>
              <button type="button" className="ct-btn ct-btn-icon" onClick={() => setConfirm(true)} aria-label="기록 지우기"><Trash2 size={16} /></button>
            </>
          )}
        </div>
      </aside>
      <div className="ct-record-main">
        <section className="ct-oneline">
          <h3>{waiting ? "메모" : "한 줄 평"}</h3>
          <textarea className="ct-oneline-input" rows={2} value={review} onChange={(event) => setReview(event.target.value)} onBlur={saveReview}
            placeholder={upcoming ? "기대하는 점, 예고편 링크 등" : todo ? "어디서 볼지, 누가 추천했는지 등" : "한 문장으로 남긴다면?"} aria-label={waiting ? "메모" : "한 줄 평"} />
        </section>
        {!waiting && <Dialogue item={item} onChange={onDialogue} />}
      </div>
    </Modal>
  );
}

// Each star has a left half (x.5) and a right half (x.0) as separate targets, so a click always lands on
// a clear value. Hovering only shows a faint preview; the chosen value stays solid until another click.
function RatingPicker({ value, onChange, compact = false }) {
  const [hover, setHover] = useState(null);
  const step = (delta) => onChange(Math.min(5, Math.max(0, value + delta)));
  return (
    <div className={compact ? "ct-rating-picker is-compact" : "ct-rating-picker"}>
      <div className="ct-rating-stars" role="radiogroup" aria-label="별점" onPointerLeave={() => setHover(null)}>
        {[0, 1, 2, 3, 4].map((index) => (
          <span key={index} className="ct-star-slot">
            <StarGlyph fill={starFill(value, index)} ghost={hover === null ? 0 : starFill(hover, index)} size={compact ? 26 : 34} />
            {[0.5, 1].map((part) => {
              const score = index + part;
              return (
                <button key={part} type="button" role="radio" aria-checked={value === score} aria-label={`${score.toFixed(1)}점`}
                  className={part === 0.5 ? "ct-half ct-half-left" : "ct-half ct-half-right"}
                  onPointerEnter={() => setHover(score)} onClick={() => onChange(compact && value === score ? 0 : score)} />
              );
            })}
          </span>
        ))}
      </div>
      {compact ? <strong className="ct-rating-value">{(hover ?? value) ? (hover ?? value).toFixed(1) : "–"}</strong> : (<>
      <div className="ct-rating-step">
        <button type="button" onClick={() => step(-0.5)} disabled={value <= 0} aria-label="0.5점 내리기"><Minus size={16} /></button>
        <strong>{value ? value.toFixed(1) : "–"}</strong>
        <button type="button" onClick={() => step(0.5)} disabled={value >= 5} aria-label="0.5점 올리기"><Plus size={16} /></button>
      </div>
      <div className="ct-rating-hint">
        {hover !== null && hover !== value ? <em>{hover.toFixed(1)}점으로</em>
          : value > 0 ? <button type="button" onClick={() => onChange(0)}>지우기</button>
            : <em>평가 전</em>}
      </div>
      </>)}
    </div>
  );
}

function Editor({ initial, number, onClose, onSave }) {
  const { userId } = useContents();
  const [draft, setDraft] = useState(initial);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const savedUrl = useCover(initial);
  const set = (patch) => setDraft((current) => ({ ...current, ...patch }));
  const shownUrl = draft.cover === initial.cover && !preview ? (draft.cover ? savedUrl : draft.coverUrl) : preview || draft.coverUrl;
  const { found, find } = useCoverFinder();
  const [picked, setPicked] = useState("");
  const hasCover = Boolean(draft.cover || draft.coverUrl);
  const findCovers = (title = draft.title, type = draft.type) => find(title, type);
  // Looks for covers on its own while a title has none, shortly after typing stops.
  useEffect(() => {
    const title = draft.title.trim();
    if (hasCover || title.length < 2 || found.term === `${draft.type}:${title}`) return undefined;
    const timer = setTimeout(() => findCovers(draft.title, draft.type), 650);
    return () => clearTimeout(timer);
  }, [draft.title, draft.type, hasCover]);

  const takeImage = async (file) => {
    if (!file) return;
    try {
      setError("");
      const blob = await prepareCover(file);
      const id = await saveCover(userId, blob);
      setPreview(URL.createObjectURL(blob));
      set({ cover: id, coverUrl: "" });
    } catch (problem) { setError(problem.message); }
  };
  // A chosen candidate is copied into our own storage: straight from its host when allowed, else through
  // our server function (signed in), else it is kept as a link to the preview that already showed.
  const pickCover = async (candidate) => {
    setPicked(candidate.url);
    setError("");
    const blob = await candidateImage(candidate, Boolean(userId));
    if (blob) { await takeImage(blob); return; }
    setPreview("");
    set({ cover: null, coverUrl: candidate.thumb || candidate.url });
  };
  const googleUrl = googleImages(draft.title, draft.type);
  const intake = useImageIntake(async (blob) => { setPicked(""); await takeImage(blob); });
  const armGoogle = useClipboardReturn(async (blob) => { setPicked(""); await takeImage(blob); });
  const submit = async (event) => {
    event.preventDefault();
    if (!draft.title.trim()) { setError("제목을 입력해 주세요."); return; }
    setBusy(true);
    try { await onSave({ ...draft, title: draft.title.trim(), coverUrl: draft.coverUrl.trim() }); }
    catch (problem) { setError(problem.message); setBusy(false); }
  };
  const upcoming = isUpcoming(draft);
  const todo = isTodo(draft);
  return (
    <Modal label={upcoming ? "출시 예정 작품" : todo ? "볼 것" : initial.title ? "기록 수정" : "새 기록"} onClose={onClose} className="ct-editor" intake={intake}>
      <form onSubmit={submit}>
        <aside className="ct-editor-side">
          <button type="button" className="ct-drop" onClick={() => fileRef.current?.click()} aria-label="표지 이미지 고르기">
            {shownUrl || draft.title ? <Cover item={draft} url={shownUrl} className="ct-cover-large" /> : (
              <span className="ct-cover ct-cover-large ct-cover-empty"><ImagePlus size={28} strokeWidth={1.4} /><span>표지 이미지</span></span>
            )}
          </button>
          <p className={intake.error ? "ct-drop-hint ct-error" : "ct-drop-hint"} role="status">
            {intake.busy ? "표지를 가져오는 중…" : intake.error || "구글에서 이미지를 복사해 오거나 끌어다 놓으면 바로 표지가 돼요"}
          </p>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden
            onChange={(event) => { void takeImage(event.target.files[0]); event.target.value = ""; }} />
          <div className="ct-cover-row">
            <input className="ct-input" placeholder="또는 이미지 주소 붙여넣기" value={draft.coverUrl}
              onChange={(event) => { setPreview(""); set({ coverUrl: event.target.value, cover: null }); }} />
            {(draft.cover || draft.coverUrl) && (
              <button type="button" className="ct-btn ct-btn-ghost" onClick={() => { setPreview(""); setPicked(""); set({ cover: null, coverUrl: "" }); }}>지우기</button>
            )}
          </div>
          <div className="ct-suggest">
            <div className="ct-suggest-head">
              <span><Sparkles size={14} />표지 후보</span>
              <div className="ct-suggest-tools">
                {draft.title.trim().length >= 2 && (
                  <a href={googleUrl} target="_blank" rel="noreferrer" onClick={armGoogle} title="구글에서 이미지를 복사하고 돌아오면 바로 표지가 돼요"><ExternalLink size={13} />구글</a>
                )}
                <button type="button" onClick={() => findCovers()} disabled={draft.title.trim().length < 2 || found.status === "loading"}>
                  <RefreshCw size={13} />{found.status === "idle" ? "찾기" : "다시 찾기"}
                </button>
              </div>
            </div>
            {found.status === "loading" ? (
              <p className="ct-suggest-note" role="status">표지를 찾는 중…</p>
            ) : found.list.length ? (
              <div className="ct-suggest-grid">
                {found.list.map((candidate) => (
                  <button key={candidate.url} type="button" className="ct-suggest-item" aria-pressed={picked === candidate.url}
                    onClick={() => void pickCover(candidate)} title={`${candidate.title} · ${candidate.source}`} aria-label={`${candidate.title} 표지 쓰기`}>
                    <img src={candidate.thumb || candidate.url} alt="" loading="lazy" referrerPolicy="no-referrer"
                      onError={(event) => { event.currentTarget.parentElement.hidden = true; }} />
                    <span>{candidate.source}</span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="ct-suggest-note">{found.status === "done" ? "찾지 못했어요. 구글 버튼으로 찾은 이미지를 복사해서 붙여넣어(Ctrl+V) 주세요." : "제목을 입력하면 표지를 알아서 찾아 드려요."}</p>
            )}
          </div>
        </aside>
        <div className="ct-form">
          <span className="ct-no">{upcoming ? "출시 예정" : todo ? "볼 것" : initial.title ? recordNo(number) : "새 기록"}</span>
          <label className="ct-field">
            <span>제목</span>
            <input className="ct-input ct-input-title" autoFocus value={draft.title} onChange={(event) => set({ title: event.target.value })} placeholder="작품 이름" maxLength={120} />
          </label>
          <div className="ct-field">
            <span>종류</span>
            <div className="ct-choice">
              {TYPES.map((type) => {
                const Icon = typeIcons[type.id];
                return (
                  <button key={type.id} type="button" aria-pressed={draft.type === type.id} onClick={() => set({ type: type.id })}>
                    <Icon size={16} strokeWidth={1.8} />{type.label}
                  </button>
                );
              })}
            </div>
          </div>
          {upcoming ? (
            <label className="ct-field">
              <span>출시일 · Flow 일정에 자동으로 표시돼요</span>
              <input className="ct-input" type="date" value={draft.releaseDate} onChange={(event) => set({ releaseDate: event.target.value })} />
            </label>
          ) : todo ? null : (
            <div className="ct-field">
              <span>평가</span>
              <RatingPicker value={draft.rating} onChange={(rating) => set({ rating })} />
            </div>
          )}
          <label className="ct-field">
            <span>{upcoming || todo ? "메모" : "한 줄 평"}</span>
            <textarea className="ct-input ct-textarea" rows={3} value={draft.review} onChange={(event) => set({ review: event.target.value })}
              placeholder={upcoming ? "기대하는 점, 예고편 링크 등" : todo ? "어디서 볼지, 누가 추천했는지 등" : "한 문장으로 남긴다면? 문답을 나눈 뒤에 적어도 돼요."} />
          </label>
          {error && <p className="ct-error" role="alert">{error}</p>}
          <div className="ct-actions">
            <button type="submit" className="ct-btn ct-btn-primary" disabled={busy}>{upcoming ? <Hourglass size={16} /> : <Check size={16} />}{initial.title ? "저장" : upcoming ? "출시 예정에 올리기" : "기록하기"}</button>
            <button type="button" className="ct-btn" onClick={onClose}>취소</button>
          </div>
          <p className="ct-updated">{initial.title ? `마지막 수정 ${editedOn(initial)}` : "저장하면 오늘 날짜가 수정일로 기록돼요."}</p>
        </div>
      </form>
    </Modal>
  );
}

export default function Contents({ route }) {
  const { items, ready, status, change, userId } = useContents();
  const { displayMode } = useHubRuntime();
  const mobile = displayMode === "mobile";
  const [type, setType] = useState("all");
  const [sort, setSort] = useState("edited");
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState("done");
  const [openId, setOpenId] = useState(null);
  const [editing, setEditing] = useState(null);
  const stats = useMemo(() => collectionStats(items), [items]);
  const shown = useMemo(() => visibleItems(items, { type, sort, query }), [items, type, sort, query]);
  const coming = useMemo(() => upcomingItems(items, { type, query }), [items, type, query]);
  const backlog = useMemo(() => backlogItems(items, { type, query }), [items, type, query]);
  const numbers = useMemo(() => archiveNumbers(items), [items]);
  // The cover story: the most recently edited review that has a picture, else the latest review.
  const story = useMemo(() => {
    const reviews = visibleItems(items, { sort: "edited" });
    return reviews.find((item) => item.cover || item.coverUrl) || reviews[0] || null;
  }, [items]);
  const issue = String(stats.total).padStart(3, "0");
  // Flow's release chips open a title here via #/contents/item:<id>.
  useEffect(() => {
    const target = route?.section?.match(/^item:(.+)$/)?.[1];
    if (target) setOpenId(target);
  }, [route?.section]);
  const opened = items.find((item) => item.id === openId && !item.deletedAt);

  const stamp = (patch) => (current) => ({ ...current, ...patch, updatedAt: new Date().toISOString() });
  const save = async (draft) => {
    const now = new Date().toISOString();
    await change(draft.id, (current) => ({ ...(current || {}), ...draft, updatedAt: now }));
    setEditing(null);
    setOpenId(draft.id);
  };
  // Quick add: one line per part. A finished title opens right away so it can be rated.
  const add = async (part, { title, type: kind, releaseDate }) => {
    const item = { ...emptyItem(), title, type: kind, status: part, releaseDate, date: part === "done" ? localDateKey() : "" };
    await change(item.id, () => item);
    if (part === "done") setOpenId(item.id);
  };
  // Moving between parts keeps everything else; finishing a title dates it today and opens it for rating.
  const move = async (item, part) => {
    await change(item.id, stamp(part === "done" ? { status: "done", date: localDateKey() } : { status: part }));
    if (part === "done") setOpenId(item.id);
  };
  const patch = (fields) => { void change(opened.id, stamp(fields)); };
  const remove = async () => {
    const now = new Date().toISOString();
    await change(opened.id, (current) => ({ ...current, deletedAt: now, updatedAt: now }));
    setOpenId(null);
  };
  const saveDialogue = (dialogue) => { void change(opened.id, stamp({ dialogue })); };
  // An image dropped or pasted on an open record becomes its cover right away.
  const setCover = async (blob) => {
    const id = await saveCover(userId, await prepareCover(blob));
    await change(opened.id, stamp({ cover: id, coverUrl: "" }));
  };

  const filtering = type !== "all" || query.trim();
  const panels = {
    upcoming: (
      <Panel key="upcoming" part="upcoming" count={coming.length} icon={Hourglass}>
        <QuickAdd part="upcoming" onAdd={(value) => add("upcoming", value)} />
        {coming.length ? (
          <div className="ct-rows">{coming.map((item) => <UpcomingRow key={item.id} item={item} onOpen={setOpenId} onMove={move} />)}</div>
        ) : <p className="ct-panel-empty">{filtering ? "조건에 맞는 작품이 없어요." : "출시일을 넣으면 Flow 일정에 자동으로 떠요."}</p>}
      </Panel>
    ),
    todo: (
      <Panel key="todo" part="todo" count={backlog.length} icon={ListTodo}>
        <QuickAdd part="todo" onAdd={(value) => add("todo", value)} />
        {backlog.length ? (
          <div className="ct-rows">{backlog.map((item, index) => <TodoRow key={item.id} item={item} index={index} onOpen={setOpenId} onMove={move} />)}</div>
        ) : <p className="ct-panel-empty">{filtering ? "조건에 맞는 작품이 없어요." : "보고 싶은 작품을 제목만 적어 두세요."}</p>}
      </Panel>
    ),
    done: (
      <Panel key="done" part="done" count={shown.length} icon={Star}
        extra={(
          <div className="ct-sort" role="group" aria-label="정렬">
            {SORTS.map((entry) => (
              <button key={entry.id} type="button" aria-pressed={sort === entry.id} onClick={() => setSort(entry.id)}>{entry.label}</button>
            ))}
          </div>
        )}>
        <QuickAdd part="done" onAdd={(value) => add("done", value)} />
        {shown.length ? (
          <div className="ct-cards">
            {shown.map((item, index) => <RecordCard key={item.id} item={item} number={numbers.get(item.id)} onOpen={setOpenId} featured={index === 0 && item.id !== story?.id} />)}
          </div>
        ) : <p className="ct-panel-empty">{filtering ? "조건에 맞는 기록이 없어요." : "다 본 작품을 적으면 별점과 한 줄 평을 바로 남길 수 있어요."}</p>}
      </Panel>
    ),
  };

  return (
    <div className="ct-room">
      <header className="ct-head">
        <MagazineCover story={story} issue={issue} stats={stats} coming={upcomingItems(items)} backlog={backlogItems(items)} onOpen={setOpenId} />
        <div className="ct-mag-bar">
          <span className="ct-mag-bar-label">In This Issue</span>
          <div className="ct-filters" role="tablist" aria-label="종류">
            <button type="button" role="tab" aria-selected={type === "all"} onClick={() => setType("all")}>전체</button>
            {TYPES.filter((entry) => stats.counts[entry.id] || type === entry.id).map((entry) => {
              const Icon = typeIcons[entry.id];
              return (
                <button key={entry.id} type="button" role="tab" aria-selected={type === entry.id} onClick={() => setType(type === entry.id ? "all" : entry.id)}>
                  <Icon size={14} strokeWidth={1.8} />{entry.label}<b>{stats.counts[entry.id]}</b>
                </button>
              );
            })}
          </div>
          <label className="ct-search">
            <Search size={15} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="검색" aria-label="제목, 메모, 한 줄 평 검색" />
          </label>
        </div>
      </header>

      {!ready ? (
        <p className="ct-status" role="status">{status}</p>
      ) : mobile ? (
        <>
          <div className="ct-tabs" role="tablist" aria-label="Contents 구역">
            {PARTS.map((part) => (
              <button key={part.id} type="button" role="tab" aria-selected={tab === part.id} onClick={() => setTab(part.id)}>
                {part.id === "todo" ? "볼 것" : part.label}<b>{{ upcoming: coming.length, todo: backlog.length, done: shown.length }[part.id]}</b>
              </button>
            ))}
          </div>
          {panels[tab]}
        </>
      ) : (
        <div className="ct-board">
          <div className="ct-main">{panels.done}</div>
          <aside className="ct-aside">{panels.upcoming}{panels.todo}</aside>
        </div>
      )}
      {ready && (
        <footer className="ct-folio">
          <span>Contents</span>
          <span className="ct-sync">{status}</span>
          <span>Issue {issue}</span>
        </footer>
      )}

      {opened && !editing && (
        <Record item={opened} number={numbers.get(opened.id)} onClose={() => setOpenId(null)} onEdit={() => setEditing(opened)} onRemove={remove}
          onMove={move} onPatch={patch} onDialogue={saveDialogue} onCover={setCover} />
      )}
      {editing && <Editor initial={editing} number={numbers.get(editing.id)} onClose={() => setEditing(null)} onSave={save} />}
    </div>
  );
}
