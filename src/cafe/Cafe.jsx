import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowBigUpDash, Armchair, Bike, Building2, Cake, ChevronDown, ChevronUp, Cloud, CloudOff, Coffee, Croissant, CupSoda,
  Flame, Gift, Globe, Hand, Heart, Lock, LocateFixed, Sparkles, Sprout, Star, Store, Timer, TrendingUp, UserRound, Users, X, Zap,
  BookOpen, Cat, Check, Clock, Disc3, Fish, Flower2, Frame, Gem, LampFloor, Lightbulb, Sofa, Trophy,
} from "lucide-react";
import { useHubRuntime } from "../hub/context.jsx";
import { registerBackupProvider } from "../hub/moduleRegistry.js";
import { celebrate } from "../hub/celebrate.js";
import { DECOR, DECOR_BONUS, STAFF, STAR_BONUS, TIER_OWN } from "./data.js";
import {
  REGULAR_STAY_MS, advance, affordable, buyStaff, buyUpgrade, duration, openNewTown, owned, price, rates, regularDelay,
  buyDecor, placed, rushActive, serveRegular, stageOf, starsOnOffer, tap, upgradesOnOffer, won,
} from "./model.js";
import { createCafeStore } from "./store.js";
import { cafeLock, localCafeStorage } from "./storage.js";
import { cafeCloud } from "./cloud.js";
import "./cafe.css";

const noSubscribe = () => () => {};
const initial = { save: null, ready: false, status: "계정 확인 중…", welcome: null };

// Store per account, synced on focus, when the tab comes back and once a minute while visible (revision only).
function useCafeStore() {
  const { account } = useHubRuntime();
  const userId = account.user?.id || null;
  const [store, setStore] = useState(null);
  useLayoutEffect(() => {
    if (account.loading) return;
    const next = createCafeStore(userId || "local", { storage: localCafeStorage, cloud: userId ? cafeCloud(userId) : null, lock: cafeLock });
    setStore(next);
    return () => { void next.flush().catch(() => {}); next.dispose(); };
  }, [userId, account.loading]);
  const snapshot = useSyncExternalStore(store?.subscribe || noSubscribe, store?.getSnapshot || (() => initial));
  useEffect(() => {
    if (!store) return;
    let running = false;
    let pending = null;
    const sync = async () => {
      if (running) return;
      running = true;
      try { await store.sync(); } catch { /* status shows the problem; the save stays on this device */ }
      finally { running = false; }
    };
    // Player actions are sent at most every 20 s; nothing is sent while just watching.
    const soon = () => { if (!pending) pending = setTimeout(() => { pending = null; void sync(); }, 20000); };
    const unsubscribe = store.subscribe(() => { if (store.getSnapshot().save && document.visibilityState === "visible") soon(); });
    store.load().then(sync).catch(() => {});
    const unregister = registerBackupProvider({ id: "cafe", exportBackup: store.exportBackup,
      restoreBackup: async (value) => { await store.restoreBackup(value); void sync(); } });
    const timer = setInterval(() => { if (document.visibilityState === "visible") void sync(); }, 60000);
    const onVisible = () => {
      if (document.visibilityState === "visible") { store.wake(); void sync(); }
      else { void store.flush().catch(() => {}); clearTimeout(pending); pending = null; void sync(); }
    };
    const onHide = () => { void store.flush().catch(() => {}); };
    window.addEventListener("focus", sync);
    window.addEventListener("online", sync);
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      unsubscribe(); unregister(); clearInterval(timer); clearTimeout(pending);
      window.removeEventListener("focus", sync); window.removeEventListener("online", sync);
      window.removeEventListener("pagehide", onHide); document.removeEventListener("visibilitychange", onVisible);
    };
  }, [store]);
  return { ...snapshot, store };
}

// Re-render on a steady beat so the money counts up smoothly between actions.
function useNow(interval = 100) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => { if (document.visibilityState === "visible") setNow(Date.now()); }, interval);
    return () => clearInterval(timer);
  }, [interval]);
  return now;
}

function Scene({ save, sceneRef, onTap, insets }) {
  const host = useRef(null);
  const [error, setError] = useState("");
  const tapRef = useRef(onTap);
  tapRef.current = onTap;
  const insetsRef = useRef(insets);
  insetsRef.current = insets;
  // What the room shows: staff/equipment counts plus "decor:<id>" for each interior piece you own.
  const counts = { ...(save?.staff || {}), ...Object.fromEntries((save?.decor || []).map((id) => [`decor:${id}`, 1])) };
  const key = JSON.stringify(counts);
  useEffect(() => {
    let disposed = false;
    import("./scene.js").then(({ CafeScene }) => {
      if (disposed || !host.current) return;
      try {
        const scene = new CafeScene(host.current);
        scene.setLevel(counts);
        scene.setInsets(insetsRef.current);
        scene.onClick = (point) => tapRef.current?.(point);
        sceneRef.current = scene;
        if (import.meta.env.DEV) window.__cafeScene = scene;
      } catch { setError("이 기기에서는 3D 화면을 열 수 없습니다."); }
    }).catch(() => setError("가게 모습을 불러오지 못했습니다."));
    return () => { disposed = true; sceneRef.current?.dispose(); sceneRef.current = null; };
  }, []);
  useEffect(() => { sceneRef.current?.setLevel(counts); }, [key]);
  useEffect(() => { sceneRef.current?.setInsets(insets); }, [insets.top, insets.right, insets.bottom, insets.left]);
  return (
    <div className="cf-stage" ref={host}>
      {error && <p className="cf-stage-error">{error}</p>}
    </div>
  );
}

const BUY_STEPS = [[1, "×1"], [10, "×10"], ["max", "MAX"]];

// Each line's badge: an icon and a colour.
const LOOK = {
  parttimer: [UserRound, "#d98b5f"], espresso: [Coffee, "#8a5a3c"], barista: [CupSoda, "#5f8a6e"], dessert: [Cake, "#d77a8f"],
  seats: [Armchair, "#a07850"], delivery: [Bike, "#d0613f"], roaster: [Flame, "#c4703a"], bakery: [Croissant, "#c9a25a"],
  goods: [Gift, "#8a6fb0"], branch: [Building2, "#5a7a9a"], farm: [Sprout, "#5f9a5a"], global: [Globe, "#3f7fa8"],
};

function Badge({ icon: Icon, color, locked = false }) {
  return (
    <span className={`cf-ico${locked ? " is-locked" : ""}`} style={{ "--hue": color }}>
      {locked ? <Lock size={18} strokeWidth={2.6} /> : <Icon size={21} strokeWidth={2.4} />}
    </span>
  );
}

// How far the line is toward its next ×2 upgrade (1, 10, 25, 50, 100 owned).
function milestone(have) {
  const next = TIER_OWN.find((n) => n > have);
  if (!next) return { share: 1, label: "MAX" };
  const prev = [0, ...TIER_OWN].filter((n) => n <= have).at(-1);
  return { share: (have - prev) / (next - prev), label: `${have}/${next}` };
}

// The game's rounded display font, loaded once when the cafe opens.
function useGameFont() {
  useEffect(() => {
    if (document.getElementById("cf-font")) return;
    const link = document.createElement("link");
    link.id = "cf-font";
    link.rel = "stylesheet";
    link.href = "https://fonts.googleapis.com/css2?family=Jua&display=swap";
    document.head.appendChild(link);
  }, []);
}

function StaffList({ save, live, step, onBuy }) {
  const r = rates(live);
  // Every line you own, plus the next one to discover.
  const firstLocked = STAFF.findIndex((line) => !owned(save, line.id));
  const shown = STAFF.filter((line, index) => owned(save, line.id) || index <= Math.max(0, firstLocked));
  return (
    <ul className="cf-lines" aria-label="직원·설비">
      {shown.map((line) => {
        const have = owned(live, line.id);
        const count = step === "max" ? Math.max(1, affordable(line, have, live.cash)) : step;
        const cost = price(line, have, count);
        const can = live.cash >= cost;
        const [icon, color] = LOOK[line.id] || [Coffee, "#8a5a3c"];
        return (
          <li key={line.id}>
            <button className={`cf-line${can ? " is-ready" : ""}`} disabled={!can} onClick={(event) => onBuy(line.id, step, event)}>
              <Badge icon={icon} color={color} locked={!have && !can} />
              <span className="cf-line-main">
                <span className="cf-line-top">
                  <b>{line.name}</b>
                  {have > 0 && <span className="cf-lv">{have}</span>}
                </span>
                {have > 0
                  ? <span className="cf-line-sub"><span className="cf-bar"><i style={{ width: `${Math.round(milestone(have).share * 100)}%` }} /><span>{milestone(have).label}</span></span><span className="cf-rate">+{won(r.lines[line.id] || 0)}/초</span></span>
                  : <span className="cf-line-sub"><span className="cf-rate">+{won(line.rate)}/초</span></span>}
              </span>
              <span className="cf-buy">
                {count > 1 && <small>×{count}</small>}
                {won(cost)}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

// A short effect tag for an upgrade, and the badge it wears.
function upgradeLook(upgrade) {
  const e = upgrade.effect || {};
  if (e.type === "staff") { const [icon, color] = LOOK[e.id] || [Coffee, "#8a5a3c"]; return [icon, color, `×${e.x}`]; }
  if (e.type === "tap") return [Hand, "#b8873a", `×${e.x}`];
  if (e.type === "tapRate") return [Hand, "#b8873a", `+${Math.round(e.v * 100)}%`];
  if (e.type === "all") return [Sparkles, "#c9a25a", `+${Math.round((e.x - 1) * 100)}%`];
  if (e.type === "rushLong") return [Timer, "#d0613f", "×2"];
  return [Heart, "#d77a8f", "↑"];
}

function UpgradeList({ live, onBuy }) {
  const offer = upgradesOnOffer(live).slice(0, 12);
  if (!offer.length) return <div className="cf-empty"><ArrowBigUpDash size={22} /></div>;
  return (
    <div className="cf-upgrade-grid" aria-label="업그레이드">
      {offer.map((upgrade) => {
        const [icon, color, tag] = upgradeLook(upgrade);
        const can = live.cash >= upgrade.cost;
        return (
          <button key={upgrade.id} className={`cf-upgrade${can ? " is-ready" : ""}`} disabled={!can} onClick={(event) => onBuy(upgrade.id, event)} title={upgrade.note}>
            <span className="cf-upgrade-top"><Badge icon={icon} color={color} /><span className="cf-tag">{tag}</span></span>
            <b>{upgrade.name}</b>
            <span className="cf-buy">{won(upgrade.cost)}</span>
          </button>
        );
      })}
    </div>
  );
}

const DECOR_LOOK = {
  "sill-plants": [Sprout, "#5f9a5a"], "floor-lamp": [LampFloor, "#c9a25a"], "table-flowers": [Flower2, "#d77a8f"],
  "wall-clock": [Clock, "#8a5a3c"], "record-player": [Disc3, "#3b2a1e"], bookshelf: [BookOpen, "#a8452f"],
  "neon-sign": [Lightbulb, "#f08a2c"], aquarium: [Fish, "#3f7fa8"], painting: [Frame, "#c9a25a"],
  "cat-tower": [Cat, "#8a7a6a"], chandelier: [Gem, "#b89252"], trophy: [Trophy, "#d9a23c"],
};

// Interior pieces: everything you own, then the next few to buy (cheapest first).
function DecorList({ live, onBuy }) {
  const mine = DECOR.filter((item) => placed(live, item.id));
  const next = DECOR.filter((item) => !placed(live, item.id)).slice(0, 4);
  return (
    <div className="cf-upgrade-grid" aria-label="인테리어">
      {[...next, ...mine].map((item) => {
        const [icon, color] = DECOR_LOOK[item.id] || [Sofa, "#8a5a3c"];
        const done = placed(live, item.id);
        const can = !done && live.cash >= item.cost;
        return (
          <button key={item.id} className={`cf-upgrade${can ? " is-ready" : ""}${done ? " is-done" : ""}`} disabled={!can} onClick={(event) => onBuy(item.id, event)}>
            <span className="cf-upgrade-top"><Badge icon={icon} color={color} /><span className="cf-tag">+{Math.round(DECOR_BONUS * 100)}%</span></span>
            <b>{item.name}</b>
            {done ? <span className="cf-buy is-done"><Check size={18} strokeWidth={3} /></span> : <span className="cf-buy">{won(item.cost)}</span>}
          </button>
        );
      })}
    </div>
  );
}

function TownCard({ live, onMove }) {
  const [asking, setAsking] = useState(false);
  const gain = starsOnOffer(live);
  return (
    <div className="cf-town" aria-label="새 동네">
      <div className="cf-town-gain">
        <Star size={30} strokeWidth={1.8} />
        <b>+{gain}</b>
      </div>
      <div className="cf-town-chips">
        <span className="cf-tag"><Star size={12} />1 = +{Math.round(STAR_BONUS * 100)}%</span>
        {live.stars > 0 && <span className="cf-tag"><TrendingUp size={12} />+{Math.round(live.stars * STAR_BONUS * 100)}%</span>}
      </div>
      {!asking ? (
        <button className="cf-btn is-strong" disabled={gain < 1} onClick={() => setAsking(true)}><Store size={16} />새 동네로 이사</button>
      ) : (
        <span className="cf-confirm">
          <button className="cf-btn" onClick={() => setAsking(false)}>취소</button>
          <button className="cf-btn is-strong" onClick={() => { setAsking(false); onMove(); }}>이사하기</button>
        </span>
      )}
      {gain < 1 && <small className="cf-town-need">누적 1조원부터</small>}
    </div>
  );
}

function CafeGame() {
  useGameFont();
  const { save, ready, status, welcome, store } = useCafeStore();
  const now = useNow();
  const sceneRef = useRef(null);
  const gameRef = useRef(null);
  const panelRef = useRef(null);
  const [tab, setTab] = useState("staff");
  const [step, setStep] = useState(1);
  const [open, setOpen] = useState(true);
  const [pops, setPops] = useState([]);
  const [insets, setInsets] = useState({ top: 0, right: 0, bottom: 0, left: 0 });
  const [regular, setRegular] = useState(null); // { until }
  const [notice, setNotice] = useState(null);
  const live = useMemo(() => (save ? advance(save, now) : null), [save, now]);

  // Regular customers drop by now and then while the page is in view.
  useEffect(() => {
    if (!ready || !save) return;
    let timer;
    const plan = () => {
      timer = setTimeout(() => {
        if (document.visibilityState === "visible") setRegular({ until: Date.now() + REGULAR_STAY_MS });
        plan();
      }, regularDelay(store.getSnapshot().save || save));
    };
    plan();
    return () => clearTimeout(timer);
  }, [ready, store]);
  useEffect(() => {
    if (!regular) return;
    const timer = setTimeout(() => setRegular(null), regular.until - Date.now());
    return () => clearTimeout(timer);
  }, [regular]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4200);
    return () => clearTimeout(timer);
  }, [notice]);

  // Keep the diorama framed in the space the panel leaves: beside it on wide screens, above it on phones.
  useEffect(() => {
    const game = gameRef.current, panel = panelRef.current;
    if (!game || !panel) return;
    const measure = () => {
      const g = game.getBoundingClientRect(), p = panel.getBoundingClientRect();
      const side = p.width < g.width * 0.7;
      setInsets(side ? { top: 70, right: g.right - p.left, bottom: 30, left: 0 } : { top: 92, right: 0, bottom: g.bottom - p.top + 30, left: 0 });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(game); observer.observe(panel);
    return () => observer.disconnect();
  }, [ready, open]);

  if (!ready || !live) return <div className="cf-room"><div className="cf-game"><p className="cf-loading">{status}</p></div></div>;

  const r = rates(live);
  const rush = rushActive(live, now);
  const stage = stageOf(live);
  const offerCount = upgradesOnOffer(live).filter((u) => u.cost <= live.cash).length;
  // A click anywhere on the shop brews a cup: the gain floats up from that spot and a guest gives a little hop.
  const tapAt = (point) => {
    const gained = r.perTap * (rush ? live.rush.x : 1);
    store.act((current, t) => tap(current, t));
    sceneRef.current?.pour();
    sceneRef.current?.cheer();
    const box = gameRef.current?.getBoundingClientRect();
    if (!box) return;
    const id = Math.random().toString(36).slice(2);
    setPops((list) => [...list.slice(-14), { id, x: Math.round(point.clientX - box.left), y: Math.round(point.clientY - box.top), text: won(gained) }]);
    setTimeout(() => setPops((list) => list.filter((pop) => pop.id !== id)), 900);
  };
  const buy = (id, step, event) => {
    store.act((current, t) => buyStaff(current, id, step, t));
    celebrate(event.currentTarget, { point: event.clientX ? event : null });
  };
  const decorate = (id, event) => {
    store.act((current, t) => buyDecor(current, id, t));
    celebrate(event.currentTarget, { point: event.clientX ? event : null });
  };
  const upgrade = (id, event) => {
    store.act((current, t) => buyUpgrade(current, id, t));
    celebrate(event.currentTarget, { point: event.clientX ? event : null });
  };
  const serve = () => {
    let result;
    store.act((current, t) => { result = serveRegular(current, t); return result.save; });
    setRegular(null);
    setNotice(result.kind === "tip"
      ? `팁 +${won(result.amount)}원`
      : `손님이 몰려와요! ×5 · ${Math.round(result.amount / 1000)}초`);
  };
  const move = () => {
    const before = live.stars;
    const next = store.act((current, t) => openNewTown(current, t));
    setNotice(`새 동네 오픈! 별 +${next.stars - before}`);
  };
  const rushLeft = rush ? Math.ceil((live.rush.until - now) / 1000) : 0;
  // The next thing to unlock, shown as a bar under the money.
  const nextLine = STAFF.find((line) => !owned(live, line.id));
  const goal = nextLine ? { line: nextLine, icon: LOOK[nextLine.id][0], color: LOOK[nextLine.id][1], share: Math.min(1, live.cash / price(nextLine, 0, 1)) } : null;
  const decorCount = DECOR.filter((item) => !placed(live, item.id) && item.cost <= live.cash).length;
  const tabs = [["staff", "직원", Users, 0], ["upgrades", "업그레이드", ArrowBigUpDash, offerCount], ["decor", "인테리어", Sofa, decorCount], ["town", "이사", Store, 0]];
  const synced = !/실패|필요|이 기기에 저장/.test(status || "");

  return (
    <div className="cf-room">
      <div className="cf-game" ref={gameRef}>
        <Scene save={live} sceneRef={sceneRef} onTap={tapAt} insets={insets} />
        <div className="cf-pops" aria-hidden="true">
          {pops.map((pop) => <span key={pop.id} className="cf-pop" style={{ left: pop.x, top: pop.y }}>+{pop.text}</span>)}
        </div>

        <header className="cf-hud">
          <div className="cf-hud-top">
            <span className="cf-stage-name">{stage.name}</span>
            <span className="cf-stars" title="명성 별"><Star size={13} strokeWidth={2.4} />{live.stars}</span>
            <span className="cf-sync" title={status}>{synced ? <Cloud size={13} /> : <CloudOff size={13} />}</span>
          </div>
          <div className="cf-hud-money"><span className="cf-coin" aria-hidden="true">₩</span><b>{won(live.cash)}</b></div>
          <div className="cf-hud-rate">
            <span className="cf-income"><TrendingUp size={14} strokeWidth={2.6} />{won(r.perSec * (rush ? live.rush.x : 1))}/초</span>
            {rush && <span className="cf-rush"><Zap size={13} strokeWidth={2.6} />×{live.rush.x} {rushLeft}초</span>}
          </div>
          {goal && (
            <div className="cf-goal" title={goal.line.name}>
              <span className="cf-goal-ico" style={{ "--hue": goal.color }}><goal.icon size={14} strokeWidth={2.6} /></span>
              <span className="cf-goal-bar"><i style={{ width: `${Math.round(goal.share * 100)}%` }} /></span>
            </div>
          )}
        </header>

        <div className="cf-corner">
          {regular && <button className="cf-regular" onClick={serve}><Sparkles size={18} strokeWidth={2.4} />단골 손님!</button>}
          <button className="cf-round" onClick={() => sceneRef.current?.resetView()} aria-label="처음 시점으로" title="처음 시점으로"><LocateFixed size={20} strokeWidth={2.4} /></button>
        </div>

        {(welcome || notice) && (
          <div className="cf-toasts">
            {welcome && (
              <div className="cf-toast" role="status">
                <span><Timer size={14} />{duration(welcome.away)} <b>+{won(welcome.gained)}원</b></span>
                <button className="cf-icon" onClick={() => store.dismissWelcome()} aria-label="닫기"><X size={15} /></button>
              </div>
            )}
            {notice && <div className="cf-toast" role="status"><span>{notice}</span></div>}
          </div>
        )}

        <aside className={`cf-panel${open ? "" : " is-folded"}`} ref={panelRef}>
          <div className="cf-tabs" role="tablist">
            {tabs.map(([id, label, Icon, count]) => (
              <button key={id} role="tab" aria-selected={open && tab === id} onClick={() => { if (open && tab === id) setOpen(false); else { setTab(id); setOpen(true); } }}>
                <Icon size={17} strokeWidth={2.6} /><span>{label}</span>
                {count > 0 && <i className="cf-dot">{count}</i>}
              </button>
            ))}
            <button className="cf-fold" onClick={() => setOpen(!open)} aria-label={open ? "접기" : "펴기"}>
              {open ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
            </button>
          </div>
          {open && tab === "staff" && (
            <div className="cf-seg" role="radiogroup" aria-label="한 번에 살 개수">
              {BUY_STEPS.map(([value, label]) => (
                <button key={label} role="radio" aria-checked={step === value} onClick={() => setStep(value)}>{label}</button>
              ))}
            </div>
          )}
          {open && (
            <div className="cf-panel-body">
              {tab === "staff" && <StaffList save={live} live={live} step={step} onBuy={buy} />}
              {tab === "upgrades" && <UpgradeList live={live} onBuy={upgrade} />}
              {tab === "decor" && <DecorList live={live} onBuy={decorate} />}
              {tab === "town" && <TownCard live={live} onMove={move} />}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

export default function Cafe() {
  return <CafeGame />;
}
