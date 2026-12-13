import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useHubRuntime } from "../hub/context.jsx";
import {
  BookOpen, BookText, CalendarDays, Check, ChevronDown, Clapperboard, ClipboardPaste, ExternalLink, Gamepad2, Hourglass, ImagePlus,
  ListTodo, MessageCircle, Minus, Pencil, Plus, RefreshCw, Search, Send, Shapes, Sparkles, Star, Trash2, Tv, Undo2, X,
} from "lucide-react";
import { useContents } from "./ContentsProvider.jsx";
import {
  TYPES, archiveNumbers, backlogItems, collectionStats, dDayLabel, daysUntil, emptyItem, isTodo, isUpcoming, localDateKey,
  typeLabel, uid, upcomingItems, visibleItems,
} from "./model.js";
import { awaitingAnswer, nextQuestion } from "./interview.js";
import { coverUrl, imageFromUrl, naverSearch, prepareCover, proxyImage, saveCover } from "./cloud.js";
import { imageFromTransfer, mayHoldImage } from "./intake.js";
import { downloadCover, searchCovers } from "./coverSearch.js";
import "./contents.css";
import "./ott.css";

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
// Cards without a picture get a soft gradient, always the same one for the same title.
const GRADIENTS = ["#5b6cff,#a46bff", "#ff8a5b,#ffc35b", "#2bb6a3,#5bd1ff", "#ff5b8a,#ff9a5b", "#3f8cff,#53d6c5", "#8a6bff,#ff7eb3"];
const tint = (id = "") => {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return `linear-gradient(135deg, ${GRADIENTS[hash % GRADIENTS.length]})`;
};
const NO_COVER = { cover: null, coverUrl: "" };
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

// A finished title in the review grid: a wide cover with its kind and score on it, then the one-liner.
function ReviewTile({ item, number, onOpen }) {
  const url = useCover(item);
  const text = excerpt(item);
  const count = answers(item).length;
  return (
    <button type="button" className="ox-tile" onClick={() => onOpen(item.id)} aria-label={`${item.title} 기록 열기`}>
      <span className="ox-thumb">
        <Cover item={item} url={url} />
        <span className="ox-badge ox-type">{typeLabel(item.type)}</span>
        {item.rating > 0 && <span className="ox-badge ox-score"><Star size={11} strokeWidth={0} fill="currentColor" />{item.rating.toFixed(1)}</span>}
      </span>
      <strong>{item.title}</strong>
      <small className={text ? "" : "is-empty"}>{text || "아직 감상평이 없어요."}</small>
      <span className="ox-tile-foot">{recordNo(number)}{count ? ` · 문답 ${count}` : ""} · {editedOn(item)}</span>
    </button>
  );
}

function HeroImage({ item, active }) {
  const url = useCover(item);
  return url ? <img className={active ? "ox-hero-img is-on" : "ox-hero-img"} src={url} alt="" draggable="false" /> : null;
}

// The banner on top: the latest finished titles that have a picture take turns, like a streaming home page.
function OttHero({ slides, onOpen, onAdd }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const key = slides.map((item) => item.id).join(",");
  useEffect(() => { setIndex(0); }, [key]);
  useEffect(() => {
    if (slides.length < 2 || paused || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return undefined;
    const timer = setInterval(() => setIndex((current) => (current + 1) % slides.length), 9000);
    return () => clearInterval(timer);
  }, [key, paused]);
  const item = slides[index] || slides[0];
  const url = useCover(item || NO_COVER);
  const text = item ? excerpt(item) : "";
  return (
    <section className={url ? "ox-hero has-photo" : "ox-hero"} style={{ "--g": tint(item?.id) }} aria-label="최근 다 본 작품"
      onPointerEnter={() => setPaused(true)} onPointerLeave={() => setPaused(false)}>
      {slides.map((slide, at) => <HeroImage key={slide.id} item={slide} active={at === index} />)}
      {item ? (
        <div className="ox-hero-copy" key={item.id}>
          <span className="ox-pill">{index === 0 ? "최근 다 본 작품" : "다 본 작품"} · {typeLabel(item.type)}</span>
          <h1>{item.title}</h1>
          {text && <p>“{text}”</p>}
          <div className="ox-hero-meta">
            <Stars rating={item.rating} size={17} />
            <b>{item.rating ? item.rating.toFixed(1) : "평가 전"}</b>
            {item.date && <span>{dotted(item.date)} 완료</span>}
          </div>
          <div className="ox-hero-btns">
            <button type="button" className="ox-primary" onClick={() => onOpen(item.id)}><Pencil size={16} />리뷰 이어 쓰기</button>
            <button type="button" onClick={onAdd}><Plus size={17} />다 본 작품 추가</button>
          </div>
        </div>
      ) : (
        <div className="ox-hero-copy">
          <span className="ox-pill">나만의 OTT</span>
          <h1>첫 리뷰를 기다리는 중</h1>
          <p>다 본 작품을 적으면 표지가 여기에 크게 걸려요.</p>
          <div className="ox-hero-btns">
            <button type="button" className="ox-primary" onClick={onAdd}><Plus size={17} />다 본 작품 추가</button>
          </div>
        </div>
      )}
      {slides.length > 1 && (
        <div className="ox-hero-dots" role="tablist" aria-label="배너 넘기기">
          {slides.map((slide, at) => (
            <button key={slide.id} type="button" role="tab" aria-selected={at === index} aria-label={slide.title} onClick={() => setIndex(at)} />
          ))}
        </div>
      )}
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
function QuickAdd({ part, onAdd, inputRef: givenRef = null }) {
  const [title, setTitle] = useState("");
  const [type, setType] = useState(() => readType(part));
  const [date, setDate] = useState("");
  const ownRef = useRef(null);
  const inputRef = givenRef || ownRef;
  const pick = (next) => { setType(next); writeType(part, next); inputRef.current?.focus(); };
  const submit = (event) => {
    event.preventDefault();
    if (!title.trim()) { inputRef.current?.focus(); return; }
    onAdd({ title: title.trim(), type, releaseDate: part === "upcoming" ? date : "" });
    setTitle("");
    setDate("");
    inputRef.current?.focus();
  };
  const placeholder = { upcoming: "기다리는 작품 추가", todo: "보고 싶은 작품 추가", done: "다 본 작품 추가" }[part];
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

// A titled row of the page: the name, a count, an optional hint, and tools on the right.
function Shelf({ id, title, count, hint, tools = null, className = "", children }) {
  return (
    <section className={`ox-row ox-row-${id} ${className}`} aria-label={title}>
      <div className="ox-row-head">
        <h2>{title}{count !== undefined && <span>{count}</span>}{hint && <em>{hint}</em>}</h2>
        {tools}
      </div>
      {children}
    </section>
  );
}

// An upcoming title: the D-day big on a gradient (or its cover), with moves to the wish list or reviews.
function SoonCard({ item, onOpen, onMove }) {
  const url = useCover(item);
  const days = daysUntil(item.releaseDate);
  return (
    <div className={`ox-soon${url ? " has-photo" : ""}${days !== null && days <= 0 ? " is-out" : ""}`} style={{ "--g": tint(item.id) }}>
      {url && <img className="ox-soon-img" src={url} alt="" draggable="false" />}
      <button type="button" className="ox-soon-main" onClick={() => onOpen(item.id)} aria-label={`${item.title} 열기`}>
        <span className="ox-dday">{dDayLabel(days)}</span>
        <strong>{item.title}</strong>
        <small>{typeLabel(item.type)} · {item.releaseDate ? dotted(item.releaseDate) : "출시일 미정"}</small>
      </button>
      <span className="ox-soon-actions">
        <button type="button" onClick={() => onMove(item, "todo")} title="찜한 작품으로 옮기기" aria-label={`${item.title} 찜한 작품으로 옮기기`}><ListTodo size={15} /></button>
        <button type="button" onClick={() => onMove(item, "done")} title="다 봤어요 (리뷰로)" aria-label={`${item.title} 다 봤어요`}><Check size={15} /></button>
      </span>
      {item.releaseDate && <span className="ox-flow"><CalendarDays size={12} />Flow</span>}
    </div>
  );
}

// A title on the wish list: a small cover (or its first letter on a gradient), and one button to finish it.
function WantRow({ item, onOpen, onMove }) {
  const url = useCover(item);
  return (
    <div className="ox-want">
      <button type="button" className="ox-want-main" onClick={() => onOpen(item.id)}>
        <span className="ox-art" style={{ "--g": tint(item.id) }}>{url ? <img src={url} alt="" draggable="false" /> : item.title.slice(0, 1)}</span>
        <span className="ox-want-body">
          <strong>{item.title}</strong>
          <small>{item.review ? `${typeLabel(item.type)} · ${item.review}` : typeLabel(item.type)}</small>
        </span>
      </button>
      <button type="button" className="ox-want-done" onClick={() => onMove(item, "done")} aria-label={`${item.title} 다 봤어요`}><Check size={14} /><span>다 봤어요</span></button>
    </div>
  );
}

function RankRow({ item, rank, onOpen }) {
  const url = useCover(item);
  return (
    <button type="button" className="ox-rank" onClick={() => onOpen(item.id)} aria-label={`${rank}위 ${item.title} 열기`}>
      <strong>{rank}</strong>
      <Cover item={item} url={url} />
      <span className="ox-rank-body">
        <b>{item.title}</b>
        <small>{typeLabel(item.type)} · <Star size={11} strokeWidth={0} fill="currentColor" /> {item.rating.toFixed(1)}</small>
      </span>
    </button>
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
  const [openId, setOpenId] = useState(null);
  const [editing, setEditing] = useState(null);
  const stats = useMemo(() => collectionStats(items), [items]);
  const shown = useMemo(() => visibleItems(items, { type, sort, query }), [items, type, sort, query]);
  const coming = useMemo(() => upcomingItems(items, { type, query }), [items, type, query]);
  const backlog = useMemo(() => backlogItems(items, { type, query }), [items, type, query]);
  const numbers = useMemo(() => archiveNumbers(items), [items]);
  const doneInput = useRef(null);
  // The banner: up to three recently edited reviews that have a picture, else the latest review.
  const slides = useMemo(() => {
    const reviews = visibleItems(items, { sort: "edited" });
    const pictured = reviews.filter((item) => item.cover || item.coverUrl).slice(0, 3);
    return pictured.length ? pictured : reviews.slice(0, 1);
  }, [items]);
  // Best rated first; equal scores keep the most recently edited first.
  const best = useMemo(() => shown.filter((item) => item.rating > 0)
    .sort((a, b) => b.rating - a.rating || String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""))).slice(0, 3), [shown]);
  const focusAdd = () => {
    doneInput.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    doneInput.current?.focus({ preventScroll: true });
  };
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
  const none = (text) => <p className="ox-empty">{filtering ? "조건에 맞는 작품이 없어요." : text}</p>;

  return (
    <div className="ct-room ct-ott">
      <OttHero slides={slides} onOpen={setOpenId} onAdd={focusAdd} />
      <nav className="ox-chips" aria-label="종류와 검색">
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
      </nav>

      {!ready ? (
        <p className="ct-status" role="status">{status}</p>
      ) : (
        <>
          <Shelf id="upcoming" title="곧 나와요" count={coming.length} hint={mobile ? "" : "출시일은 Flow 일정에도 떠요"}
            tools={<QuickAdd part="upcoming" onAdd={(value) => add("upcoming", value)} />}>
            {coming.length ? (
              <div className="ox-scroll">{coming.map((item) => <SoonCard key={item.id} item={item} onOpen={setOpenId} onMove={move} />)}</div>
            ) : none("기다리는 작품과 출시일을 넣으면 D-day 카드가 생기고 Flow 일정에도 떠요.")}
          </Shelf>

          <div className="ox-split">
            <Shelf id="todo" title="찜한 작품" count={backlog.length} className="ox-box">
              {backlog.length ? (
                <div className="ox-list">{backlog.map((item) => <WantRow key={item.id} item={item} onOpen={setOpenId} onMove={move} />)}</div>
              ) : none("보고 싶은 작품을 제목만 적어 두세요.")}
              <QuickAdd part="todo" onAdd={(value) => add("todo", value)} />
            </Shelf>
            <Shelf id="best" title="별점 TOP 3" className="ox-box">
              {best.length ? (
                <div className="ox-list">{best.map((item, index) => <RankRow key={item.id} item={item} rank={index + 1} onOpen={setOpenId} />)}</div>
              ) : none("리뷰에 별점을 매기면 여기에 순위가 생겨요.")}
            </Shelf>
          </div>

          <Shelf id="done" title="내 리뷰" count={shown.length}
            hint={(
              <span className="ct-sort" role="group" aria-label="정렬">
                {SORTS.map((entry) => (
                  <button key={entry.id} type="button" aria-pressed={sort === entry.id} onClick={() => setSort(entry.id)}>{entry.label}</button>
                ))}
              </span>
            )}
            tools={<QuickAdd part="done" inputRef={doneInput} onAdd={(value) => add("done", value)} />}>
            {shown.length ? (
              <div className="ox-grid">{shown.map((item) => <ReviewTile key={item.id} item={item} number={numbers.get(item.id)} onOpen={setOpenId} />)}</div>
            ) : none("다 본 작품을 적으면 별점과 한 줄 평을 바로 남길 수 있어요.")}
          </Shelf>
          <p className="ox-foot ct-sync">{status}</p>
        </>
      )}

      {opened && !editing && (
        <Record item={opened} number={numbers.get(opened.id)} onClose={() => setOpenId(null)} onEdit={() => setEditing(opened)} onRemove={remove}
          onMove={move} onPatch={patch} onDialogue={saveDialogue} onCover={setCover} />
      )}
      {editing && <Editor initial={editing} number={numbers.get(editing.id)} onClose={() => setEditing(null)} onSave={save} />}
    </div>
  );
}
