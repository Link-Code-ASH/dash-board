import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowBigUpDash, Armchair, Bike, Building2, Cake, ChevronDown, ChevronUp, Cloud, CloudOff, Coffee, Croissant, CupSoda,
  Flame, Gift, Globe, Hand, Heart, Lock, LocateFixed, Sparkles, Sprout, Star, Store, Timer, TrendingUp, UserRound, Users, X, Zap,
  BookOpen, Cat, Check, Clock, Disc3, Fish, Flower2, Frame, Gem, LampFloor, Lightbulb, Sofa, Trophy,
  Blinds, Flag, Grid3x3, Leaf, PaintRoller, PawPrint, Piano, TreePine,
  Umbrella, Image, Presentation, CakeSlice, LampCeiling, Table2, Palette, Armchair as Beanbag,
  BarChart3, CalendarCheck, Medal, ScrollText, Settings,
  Camera, CloudRain, CloudSnow, CloudSun, Moon, Music, PartyPopper, Sun, Sunrise, Sunset, ArrowUp, ArrowDown,
} from "lucide-react";
import { useHubRuntime } from "../hub/context.jsx";
import { registerBackupProvider } from "../hub/moduleRegistry.js";
import { celebrate } from "../hub/celebrate.js";
import {
  ACHIEVE_BONUS, BEAN_EVERY_MS, BEAN_STAY_MS, DECOR, DECOR_BONUS, FEVER_X, OVEN_LEVELS, RECIPES, STAFF, STAR_BONUS,
} from "./data.js";
import {
  COMBO_GAP_MS, REGULAR_STAY_MS, advance, affordable, buyStaff, buyUpgrade, catchBean, checkAchievements,
  EVENT_REWARD_MIN, claimEvent, claimLogin, claimMission, comboMultiplier, dayKey, duration, loginDue, openNewTown,
  owned, price, rates, regularDelay, nextMilestone, milestonesCrossed, buyDecor, buyStyle, hasStyle, styleNow, styleCost, placed, rushActive, serveRegular, stageOf, starsOnOffer, startDay, tap, tapValue,
  upgradesOnOffer, won, pokeGuest, runManagers, managerWork, hireManager, trainManager, toggleManager, sendTrip, returnTrip, buyGear, teams, setLook, bake, collectOvens, sellStock, deliverOrder, skipOrder, refillOrders, levelInfo, levelGift, unlocksAt, orderReady, startOrder,
} from "./model.js";
import { BakeryDialog, LevelChip, LevelUp } from "./Kitchen.jsx";
import { TripsDialog } from "./Trips.jsx";
import { createCafeStore } from "./store.js";
import { clockLabel, nextEvent, worldAt } from "./world.js";
import { CafeSound } from "./sound.js";
import { cafeLock, localCafeStorage } from "./storage.js";
import { cafeCloud } from "./cloud.js";
import { ChefHat, ClipboardList, Compass } from "lucide-react";
import { AchievementsDialog, Dock, GoldenBean, LoginDialog, MissionsDialog, SettingsDialog, StatsDialog, missionState } from "./Extras.jsx";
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

function Scene({ save, sceneRef, soundRef, onTap, onPoke, insets, prefs }) {
  const host = useRef(null);
  const [error, setError] = useState("");
  const tapRef = useRef(onTap);
  tapRef.current = onTap;
  const pokeRef = useRef(onPoke);
  pokeRef.current = onPoke;
  const insetsRef = useRef(insets);
  insetsRef.current = insets;
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  // What the room shows: staff/equipment counts, "decor:<id>" for each interior piece you own and
  // "look:<id>:<style>" for the style each piece of furniture is wearing.
  const counts = { ...(save?.staff || {}), ...Object.fromEntries((save?.decor || []).map((id) => [`decor:${id}`, 1])) };
  if (save) for (const item of DECOR) if (item.styles && placed(save, item.id)) counts[`look:${item.id}:${styleNow(save, item.id)}`] = 1;
  const key = JSON.stringify(counts);
  const looks = save?.looks || {};
  const looksRef = useRef(looks);
  looksRef.current = looks;
  useEffect(() => {
    let disposed = false;
    import("./scene.js").then(async (module) => { await module.loadFigures(); return module; }).then(({ CafeScene }) => {
      if (disposed || !host.current) return;
      try {
        const scene = new CafeScene(host.current);
        scene.setLevel(counts);
        scene.setLooks(looksRef.current);
        scene.setInsets(insetsRef.current);
        scene.setBubbles(prefsRef.current.bubbles);
        scene.setQuality(prefsRef.current.quality);
        scene.setWorld(worldAt(Date.now()));
        scene.onClick = (point) => tapRef.current?.(point);
        scene.onSound = (name) => soundRef.current?.play(name);
        scene.onPoke = (kind, point) => pokeRef.current?.(kind, point);
        sceneRef.current = scene;
        if (import.meta.env.DEV) window.__cafeScene = scene;
      } catch { setError("이 기기에서는 3D 화면을 열 수 없습니다."); }
    }).catch(() => setError("가게 모습을 불러오지 못했습니다."));
    return () => { disposed = true; sceneRef.current?.dispose(); sceneRef.current = null; };
  }, []);
  useEffect(() => { sceneRef.current?.setLevel(counts); }, [key]);
  useEffect(() => { sceneRef.current?.setLooks(looks); }, [looks.wall, looks.floor]);
  useEffect(() => { sceneRef.current?.setInsets(insets); }, [insets.top, insets.right, insets.bottom, insets.left]);
  useEffect(() => { sceneRef.current?.setBubbles(prefs.bubbles); }, [prefs.bubbles]);
  useEffect(() => { sceneRef.current?.setQuality(prefs.quality); }, [prefs.quality]);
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

// How far the line is toward its next automatic jump (10, 25, 50, 100… owned).
function milestone(have) {
  const next = nextMilestone(have);
  if (!next) return { share: 1, label: "MAX", x: null };
  return { share: next.share, label: `${next.at}`, x: next.x };
}

// The game's rounded display font, loaded once when the cafe opens. Jua draws its letters high in the line (ascent
// 80%, letters centred 36.5% above the baseline), so text sat above the middle of every pill and button. The font
// faces are loaded with ascent/descent overrides that put the letters' middle on the middle of the line.
const FONT_CSS = "https://fonts.googleapis.com/css2?family=Jua&display=swap";
export const centreJua = (css) => css.replace(/font-family: 'Jua';/g, "font-family: 'Jua'; ascent-override: 88%; descent-override: 12%; line-gap-override: 0%;");
function useGameFont() {
  useEffect(() => {
    if (document.getElementById("cf-font")) return;
    const style = document.createElement("style");
    style.id = "cf-font";
    document.head.appendChild(style);
    fetch(FONT_CSS).then((r) => (r.ok ? r.text() : Promise.reject())).then((css) => { style.textContent = centreJua(css); }).catch(() => {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = FONT_CSS;
      document.head.appendChild(link);
    });
  }, []);
}

// The bar toward the line's next jump: how many owned of how many, and what it multiplies by.
function Jump({ have }) {
  const next = milestone(have);
  return (
    <span className={`cf-jump${next.x ? "" : " is-max"}`}>
      <span className="cf-jump-bar"><i style={{ width: `${Math.round(next.share * 100)}%` }} /><span>{next.x ? `${have}/${next.label}` : "MAX"}</span></span>
      {next.x && <span className="cf-jump-x">×{next.x}</span>}
    </span>
  );
}

function StaffList({ save, live, step, onBuy }) {
  const r = rates(live);
  // Every line you own, plus the next one to discover.
  const firstLocked = STAFF.findIndex((line) => !owned(save, line.id));
  const shown = STAFF.filter((line, index) => owned(save, line.id) || index <= Math.max(0, firstLocked));
  // The best buy right now: the line whose next unit pays itself back soonest.
  const payback = (line) => price(line, owned(live, line.id), 1) / Math.max(1e-9, r.each[line.id] || line.rate);
  const best = shown.length > 1 ? shown.reduce((a, b) => (payback(b) < payback(a) ? b : a)).id : null;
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
              <span className="cf-ico-wrap">
                <Badge icon={icon} color={color} locked={!have && !can} />
                {have > 0 && <span className="cf-ico-count">{have}</span>}
              </span>
              <span className="cf-line-main">
                <span className="cf-line-top">
                  <b>{line.name}</b>
                  {line.id === best && <span className="cf-best">추천</span>}
                </span>
                <span className="cf-line-sub"><span className="cf-rate">+{won(have ? r.lines[line.id] || 0 : line.rate)}<small>/초</small></span></span>
                <Jump have={have} />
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

const SHORT_NAME = {
  espresso: "에스프레소", dessert: "디저트", seats: "좌석", delivery: "배달", roaster: "로스팅", bakery: "베이커리",
  goods: "굿즈", branch: "지점", farm: "농장", global: "해외 매장",
};
// What an upgrade improves (icon, colour, short name), its effect tag, and what it adds once bought.
function upgradeLook(upgrade) {
  const e = upgrade.effect || {};
  if (e.type === "staff") {
    const [icon, color] = LOOK[e.id] || [Coffee, "#8a5a3c"];
    return { icon, color, target: SHORT_NAME[e.id] || STAFF.find((line) => line.id === e.id)?.name || "", tag: `×${e.x}`, per: "sec" };
  }
  if (e.type === "tap") return { icon: Hand, color: "#b8873a", target: "직접 내린 잔", tag: `×${e.x}`, per: "tap" };
  if (e.type === "tapRate") return { icon: Hand, color: "#b8873a", target: "직접 내린 잔", tag: `+${Math.round(e.v * 100)}%`, per: "tap" };
  if (e.type === "all") return { icon: Sparkles, color: "#c9a25a", target: "모든 매출", tag: `+${Math.round((e.x - 1) * 100)}%`, per: "sec" };
  if (e.type === "rushLong") return { icon: Timer, color: "#d0613f", target: "바쁜 시간", tag: `×${e.x}`, gain: [Timer, `시간 ×${e.x}`] };
  return { icon: Heart, color: "#d77a8f", target: "단골 손님", tag: `×${(1 / (e.x || 1)).toFixed(1)}`, gain: [Heart, `방문 ×${(1 / (e.x || 1)).toFixed(1)}`] };
}

function UpgradeList({ live, onBuy }) {
  const offer = upgradesOnOffer(live).slice(0, 12);
  const now = rates(live);
  // What each one would add: the shop's earnings with it bought, minus now.
  const gains = Object.fromEntries(offer.map((upgrade) => {
    const next = rates({ ...live, upgrades: [...live.upgrades, upgrade.id] });
    return [upgrade.id, { sec: Math.max(0, next.perSec - now.perSec), tap: Math.max(0, next.perTap - now.perTap) }];
  }));
  if (!offer.length) return <div className="cf-empty"><ArrowBigUpDash size={22} /></div>;
  // The best buy: most extra earnings per second for the money.
  const best = offer.reduce((top, upgrade) => {
    const value = (gains[upgrade.id]?.sec || 0) / upgrade.cost;
    return value > top.value ? { id: upgrade.id, value } : top;
  }, { id: null, value: 0 }).id;
  return (
    <div className="cf-upgrade-grid" aria-label="업그레이드">
      {offer.map((upgrade) => {
        const look = upgradeLook(upgrade);
        const can = live.cash >= upgrade.cost;
        const gain = gains[upgrade.id] || { sec: 0, tap: 0 };
        const [GainIcon, gainText] = look.gain || [TrendingUp, `+${won(look.per === "tap" ? gain.tap : gain.sec)}`];
        return (
          <button key={upgrade.id} className={`cf-upgrade is-boost${can ? " is-ready" : ""}`} disabled={!can} onClick={(event) => onBuy(upgrade.id, event)} title={upgrade.note}>
            {upgrade.id === best && <span className="cf-best">추천</span>}
            <span className="cf-up-head">
              <Badge icon={look.icon} color={look.color} />
              <span className="cf-up-what"><b>{look.target}</b><span className="cf-tag">{look.tag}</span></span>
            </span>
            <span className="cf-up-name">{upgrade.name}</span>
            <span className={`cf-up-gain${look.gain ? " is-other" : ""}`}>
              <GainIcon size={15} strokeWidth={2.8} />{gainText}
              {!look.gain && <small>{look.per === "tap" ? "/잔" : "/초"}</small>}
            </span>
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
  "string-lights": [Lightbulb, "#e0a13a"], "hanging-plants": [Leaf, "#5f9a5a"], "mug-shelf": [Coffee, "#d77a8f"], curtains: [Blinds, "#a07850"],
  mirror: [Gem, "#7fa8c0"], sofa: [Sofa, "#6f8f7a"], piano: [Piano, "#3b2a1e"], bunting: [Flag, "#e0607a"],
  "xmas-tree": [TreePine, "#2f7a4e"], teddy: [PawPrint, "#b9875a"],
  monstera: [Leaf, "#3f7a4a"], tablecloth: [Table2, "#d9455a"], "table-lamps": [LampCeiling, "#c9a25a"], "cake-stand": [CakeSlice, "#e07a8f"],
  "plant-ladder": [Sprout, "#a07850"], umbrella: [Umbrella, "#d9455a"], fireplace: [Flame, "#e0703a"], beanbag: [Beanbag, "#d9a441"],
  gallery: [Image, "#7fa58c"], "cat-bed": [Cat, "#c98b86"], easel: [Presentation, "#3f5d4a"],
};

// One piece of furniture: buy it, then pick its style from the swatches (owned ones switch at once, others show a price).
function PieceCard({ live, item, onBuy, onStyle, onLook }) {
  const [icon, color] = DECOR_LOOK[item.id] || [Sofa, "#8a5a3c"];
  const own = placed(live, item.id);
  const now = own ? styleNow(live, item.id) : item.styles[0][0];
  const [pick, setPick] = useState(null);
  useEffect(() => setPick(null), [now]);
  const chosen = pick || now;
  const chosenName = item.styles.find(([id]) => id === chosen)?.[1];
  const mine = item.styles.filter(([id]) => hasStyle(live, item.id, id)).length;
  if (!own) {
    const can = live.cash >= item.cost;
    return (
      <button className={`cf-upgrade${can ? " is-ready" : ""}`} disabled={!can} onClick={(event) => onBuy(item.id, event)}>
        <span className="cf-upgrade-top"><Badge icon={icon} color={color} /><span className="cf-tag">+{Math.round(DECOR_BONUS * 100)}%</span></span>
        <b>{item.name}</b>
        <span className="cf-swatches is-preview">{item.styles.map(([id, name, swatch]) => <i key={id} className="cf-sw" style={{ background: swatch }} title={name} />)}</span>
        <span className="cf-buy">{won(item.cost)}</span>
      </button>
    );
  }
  const cost = styleCost(item.id);
  const locked = !hasStyle(live, item.id, chosen);
  const can = locked && live.cash >= cost;
  return (
    <div className={`cf-upgrade is-piece${can ? " is-ready" : ""}`}>
      <span className="cf-upgrade-top"><Badge icon={icon} color={color} /><span className="cf-tag is-green"><Palette size={13} strokeWidth={2.6} />{mine}/{item.styles.length}</span></span>
      <b>{item.name}</b>
      <span className="cf-swatches" role="radiogroup" aria-label={`${item.name} 스타일`}>
        {item.styles.map(([id, name, swatch]) => {
          const have = hasStyle(live, item.id, id);
          return (
            <button key={id} role="radio" aria-checked={id === chosen} aria-label={name} title={name}
              className={`cf-sw${id === chosen ? " is-pick" : ""}${have ? "" : " is-locked"}`} style={{ background: swatch }}
              onClick={() => { if (have) { setPick(null); if (id !== now) onLook(item.id, id); } else setPick(id); }}>
              {!have && <Lock size={10} strokeWidth={3} />}
            </button>
          );
        })}
      </span>
      {locked
        ? <button className={`cf-buy${can ? " is-can" : ""}`} disabled={!can} onClick={(event) => onStyle(item.id, chosen, event)}><small>{chosenName}</small>{won(cost)}</button>
        : <span className="cf-buy is-done"><small>{chosenName}</small><Check size={16} strokeWidth={3} /></span>}
    </div>
  );
}

// Interior: furniture (the next few to buy, then what you own), and wall and floor styles you can buy and switch.
const DECOR_PARTS = [["piece", "가구", Sofa], ["wall", "벽지", PaintRoller], ["floor", "바닥", Grid3x3]];
function DecorList({ live, onBuy, onStyle, onLook }) {
  const [part, setPart] = useState("piece");
  const sorted = [...DECOR].sort((a, b) => a.cost - b.cost);
  const looks = live.looks || {};
  const ready = (kind) => sorted.filter((item) => (item.kind || "piece") === kind && !placed(live, item.id) && item.cost <= live.cash).length;
  let body;
  if (part === "piece") {
    const pieces = sorted.filter((item) => !item.kind);
    const mine = pieces.filter((item) => placed(live, item.id));
    const next = pieces.filter((item) => !placed(live, item.id)).slice(0, 4);
    body = [...next, ...mine].map((item) => <PieceCard key={item.id} live={live} item={item} onBuy={onBuy} onStyle={onStyle} onLook={onLook} />);
  } else {
    const styles = sorted.filter((item) => item.kind === part);
    const on = looks[part] || null;
    const tile = (id, name, swatch, footer, { ready: isReady = false, active = false, click } = {}) => (
      <button key={id || "base"} className={`cf-style${active ? " is-on" : ""}${isReady ? " is-ready" : ""}`} onClick={click} disabled={!click}>
        <span className="cf-swatch" style={{ background: swatch }}>{active && <i><Check size={16} strokeWidth={3.4} /></i>}</span>
        <b>{name}</b>
        {footer}
      </button>
    );
    body = [
      tile(null, "기본", part === "wall" ? "#e8ddcf" : "repeating-linear-gradient(0deg, #6f523a 0 1px, #8c684a 1px 9px)",
        <span className={`cf-buy${on ? "" : " is-done"}`}>{on ? "적용" : <Check size={18} strokeWidth={3} />}</span>, { active: !on, click: on ? () => onLook(part, null) : null }),
      ...styles.map((item) => {
        const own = placed(live, item.id);
        const active = on === item.id;
        const can = !own && live.cash >= item.cost;
        const footer = own
          ? <span className={`cf-buy${active ? " is-done" : ""}`}>{active ? <Check size={18} strokeWidth={3} /> : "적용"}</span>
          : <span className="cf-buy">{won(item.cost)}</span>;
        return tile(item.id, item.name, item.swatch, footer, {
          ready: can, active,
          click: own ? (active ? null : () => onLook(part, item.id)) : can ? (event) => onBuy(item.id, event) : null,
        });
      }),
    ];
  }
  return (
    <>
      <div className="cf-seg is-parts" role="radiogroup" aria-label="인테리어 종류">
        {DECOR_PARTS.map(([id, label, Icon]) => (
          <button key={id} role="radio" aria-checked={part === id} onClick={() => setPart(id)}>
            <Icon size={15} strokeWidth={2.6} />{label}{ready(id) > 0 && <i className="cf-dot">{ready(id)}</i>}
          </button>
        ))}
      </div>
      <div className={part === "piece" ? "cf-upgrade-grid" : "cf-style-grid"} aria-label="인테리어">{body}</div>
    </>
  );
}

// A line reached 10, 25, 50… units: its icon, the count and the new multiplier.
function JumpBanner({ jump, onClose }) {
  const line = STAFF.find((l) => l.id === jump.id);
  const [icon, color] = LOOK[jump.id] || [Coffee, "#8a5a3c"];
  return (
    <div className="cf-levelup is-jump" role="status" onClick={onClose} key={jump.key}>
      <span className="cf-ico-wrap is-big"><Badge icon={icon} color={color} /><span className="cf-ico-count">{jump.at}</span></span>
      <span className="cf-levelup-main">
        <b>{line?.name} {jump.at}!</b>
        <span className="cf-levelup-row"><span className="cf-jump-x is-big">매출 ×{jump.x}</span></span>
      </span>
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

// Per-device display settings (not game progress, so they stay out of the save).
const PREFS_KEY = "hub-cafe-prefs";
function loadPrefs() {
  const defaults = { bubbles: true, quality: "high", sfx: true, ambience: true, music: true };
  try { return { ...defaults, ...JSON.parse(localStorage.getItem(PREFS_KEY) || "{}") }; }
  catch { return defaults; }
}
const recipeName = (id) => RECIPES.find((recipe) => recipe.id === id)?.name || id;
const OVEN_LEVELS_OPEN = (save) => OVEN_LEVELS.filter((level) => levelInfo(save.xp).level >= level).length;
const between = ([lo, hi]) => lo + Math.random() * (hi - lo);

const SETTLED = /동기화됨|연결됨|이 기기에 저장|불러왔습니다/;
function CafeGame() {
  useGameFont();
  const { save, ready, status, welcome, store } = useCafeStore();
  const now = useNow();
  const sceneRef = useRef(null);
  const gameRef = useRef(null);
  const panelRef = useRef(null);
  const comboRef = useRef({ n: 0, at: 0 });
  const [tab, setTab] = useState("staff");
  const [step, setStep] = useState(1);
  const [open, setOpen] = useState(true);
  const [pops, setPops] = useState([]);
  const [insets, setInsets] = useState({ top: 0, right: 0, bottom: 0, left: 0 });
  // The whole UI layer is scaled to the size of the game area, so it reads the same on a laptop and a big monitor.
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(1);
  zoomRef.current = zoom;
  const [regular, setRegular] = useState(null); // { until }
  const [bean, setBean] = useState(null); // { x, y, until } in pixels of the game area
  const [fever, setFever] = useState(null); // { until }
  const [combo, setCombo] = useState({ n: 0, at: 0 });
  const [notices, setNotices] = useState([]);
  const [dialog, setDialog] = useState(null);
  const [prefs, setPrefsState] = useState(loadPrefs);
  const [floor, setFloor] = useState(1);
  const soundRef = useRef(null);
  const sfx = (name, options) => soundRef.current?.play(name, options);
  const [eventCups, setEventCups] = useState({ key: null, n: 0 }); // hand-made cups during the current street event
  const eventRef = useRef({ key: null, n: 0 });
  const insetsRef = useRef(insets);
  insetsRef.current = insets;
  // What you see: sales up to now, and the orders that have arrived since the last action.
  const live = useMemo(() => (save ? refillOrders(advance(save, now), now) : null), [save, now]);
  const [levelUp, setLevelUp] = useState(null); // { level, gift, unlocks, key }
  const [jump, setJump] = useState(null); // { id, at, x, key }: a line just reached an efficiency jump
  const setPrefs = (next) => {
    setPrefsState(next);
    soundRef.current?.setPrefs(next);
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* private mode: keep for this visit only */ }
  };
  const say = (text, kind = "") => {
    const id = Math.random().toString(36).slice(2);
    setNotices((list) => [...list.slice(-2), { id, text, kind }]);
    setTimeout(() => setNotices((list) => list.filter((n) => n.id !== id)), 4200);
  };
  // Every game action: start today's mission count if needed, apply it, then record any achievement it reached.
  // Orders that arrived meanwhile are put on the board first; a level reached shows the level-up banner.
  const openedAt = useRef(Infinity);
  const askedLogin = useRef("");
  // On entry, everything earned while away (achievements reached, managers' work) is recorded quietly, then banners resume.
  useEffect(() => {
    if (!ready) return;
    play((current, t) => advance(current, t));
    openedAt.current = Date.now();
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const play = (transform) => {
    let fresh = [];
    let from = 1;
    let managed = null;
    const next = store.act((current, t) => {
      // Managers catch up first (they may have worked for hours while you were away).
      const span = t - (current.managedAt ?? t);
      const ran = runManagers(startDay(current, t), t);
      if (span > 120000 && ran.did.amount + ran.did.batches > 0) managed = ran.did;
      const before = refillOrders(ran.save, t);
      from = levelInfo(before.xp).level;
      const result = checkAchievements(transform(before, t));
      fresh = result.fresh;
      return result.save;
    });
    // Right after you come in, catch-up results are applied quietly: no banners or cards (only what you press shows).
    if (Date.now() - openedAt.current < 5000) return next;
    for (const a of fresh) say(`${a.name} +${Math.round(ACHIEVE_BONUS * 100)}%`, "award");
    if (managed) say(`매니저 · ${[managed.batches && `빵 ${managed.batches}판`, managed.orders && `주문 ${managed.orders}건`, managed.amount > 0 && `+${won(managed.amount)}원`].filter(Boolean).join(" · ")}`, "gold");
    const to = levelInfo(next.xp).level;
    if (to > from) {
      const levels = Array.from({ length: to - from }, (_, i) => from + 1 + i);
      const unlocks = levels.flatMap(unlocksAt);
      setLevelUp({ level: to, gift: levels.reduce((sum, level) => sum + levelGift(next, level), 0), unlocks, key: Date.now() });
      sfx(unlocks.length ? "fanfare" : "twinkle");
    }
    return next;
  };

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

  // Golden beans float into the free part of the room now and then (the first one fairly soon).
  useEffect(() => {
    if (!ready) return;
    let timer;
    const plan = (delay) => {
      timer = setTimeout(() => {
        const box = gameRef.current?.getBoundingClientRect();
        const pad = insetsRef.current;
        if (box && document.visibilityState === "visible") {
          const z = zoomRef.current;
          const x0 = pad.left + (box.width - pad.left - pad.right) * 0.35, x1 = box.width - pad.right - 70 * z;
          const y0 = pad.top + 110 * z, y1 = box.height - pad.bottom - 100 * z;
          if (x1 > x0 && y1 > y0) setBean({ x: Math.round(between([x0, x1]) / z), y: Math.round(between([y0, y1]) / z), until: Date.now() + BEAN_STAY_MS });
        }
        plan(between(BEAN_EVERY_MS));
      }, delay);
    };
    plan(between([20000, 40000]));
    return () => clearTimeout(timer);
  }, [ready]);
  useEffect(() => {
    if (!bean) return;
    const timer = setTimeout(() => setBean(null), bean.until - Date.now());
    return () => clearTimeout(timer);
  }, [bean]);
  useEffect(() => {
    if (!fever) return;
    const timer = setTimeout(() => setFever(null), fever.until - Date.now());
    return () => clearTimeout(timer);
  }, [fever]);

  useEffect(() => {
    if (!levelUp) return;
    const timer = setTimeout(() => setLevelUp(null), levelUp.unlocks.length ? 5200 : 3400);
    return () => clearTimeout(timer);
  }, [levelUp?.key]);
  useEffect(() => {
    if (!jump) return;
    const timer = setTimeout(() => setJump(null), 3600);
    return () => clearTimeout(timer);
  }, [jump?.key]);
  // Nothing pops up when you come in (애쉬 opens what they want from the dock); the money made while away is already
  // in the till, so the "welcome back" summary is just dropped.
  useEffect(() => {
    if (ready && welcome) store.dismissWelcome();
  }, [ready, !!welcome]);

  // Managers at work: whenever one of them has something to do, let them do it.
  useEffect(() => {
    if (ready && live && managerWork(live, now)) play((current) => current);
  }, [ready, Math.floor(now / 1000)]);

  // Achievements that come from time passing (total sales) are checked every few seconds.
  useEffect(() => {
    if (!ready) return;
    const timer = setInterval(() => {
      const current = store.getSnapshot().save;
      if (!current || document.visibilityState !== "visible") return;
      if (checkAchievements(advance(current, Date.now())).fresh.length) play((c, t) => advance(c, t));
    }, 5000);
    return () => clearInterval(timer);
  }, [ready, store]);

  // Attendance is the one card that opens by itself: once a day, after the account's save has been checked (never over a
  // fresh, unsynced one). Everything else waits for a press (애쉬 2026-12-07/08).
  useEffect(() => {
    if (!ready || !live || dialog || welcome || !SETTLED.test(status || "")) return;
    const day = dayKey(now);
    if (askedLogin.current === day || !loginDue(live, now)) return;
    askedLogin.current = day;
    setDialog("login");
  }, [ready, status, live?.login?.day, dialog, !!welcome, dayKey(now)]);

  // Sound starts with the first press (browsers keep audio locked until then) and stops when the cafe closes.
  useEffect(() => {
    const sound = new CafeSound(prefs);
    soundRef.current = sound;
    if (import.meta.env.DEV) window.__cafeSound = sound;
    const unlock = () => { sound.unlock(); sound.setWorld(worldAt(Date.now())); };
    window.addEventListener("pointerdown", unlock, true);
    window.addEventListener("keydown", unlock, true);
    return () => {
      window.removeEventListener("pointerdown", unlock, true);
      window.removeEventListener("keydown", unlock, true);
      sound.dispose();
      soundRef.current = null;
    };
  }, []);

  // Keep the diorama framed in the space the panel leaves: beside it on wide screens, above it on phones.
  useEffect(() => {
    const game = gameRef.current, panel = panelRef.current;
    if (!game || !panel) return;
    const measure = () => {
      const g = game.getBoundingClientRect(), p = panel.getBoundingClientRect();
      const side = p.width < g.width * 0.7;
      const narrow = window.matchMedia("(max-width: 899px)").matches;
      const fit = narrow ? Math.min(1.25, Math.max(0.92, g.width / 372)) : Math.min(1.6, Math.max(0.9, Math.min(g.width / 1240, g.height / 790)));
      setZoom(Math.round(fit * 50) / 50);
      setInsets(side ? { top: 70, right: g.right - p.left, bottom: 30, left: 0 } : { top: 92, right: 0, bottom: g.bottom - p.top + 30, left: 0 });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(game); observer.observe(panel);
    return () => observer.disconnect();
  }, [ready, open]);

  // The town's clock, weather and events move the scene's light and guests.
  const world = worldAt(now);
  const minute = Math.floor(now / 2500);
  useEffect(() => { sceneRef.current?.setWorld(worldAt(Date.now())); soundRef.current?.setWorld(worldAt(Date.now())); }, [minute]);

  if (!ready || !live) return <div className="cf-room"><div className="cf-game"><p className="cf-loading">{status}</p></div></div>;

  const r = rates(live);
  const rush = rushActive(live, now);
  const stage = stageOf(live);
  const feverOn = fever && fever.until > now;
  const comboOn = combo.n >= 5 && now - combo.at < COMBO_GAP_MS + 150;
  const offerCount = upgradesOnOffer(live).filter((u) => u.cost <= live.cash).length;
  const popAt = (clientX, clientY, text, kind = "") => {
    const box = gameRef.current?.getBoundingClientRect();
    if (!box) return;
    const id = Math.random().toString(36).slice(2);
    setPops((list) => [...list.slice(-14), { id, kind, x: Math.round((clientX - box.left) / zoomRef.current), y: Math.round((clientY - box.top) / zoomRef.current), text }]);
    setTimeout(() => setPops((list) => list.filter((pop) => pop.id !== id)), 900);
  };
  // A click anywhere on the shop brews a cup. Quick clicks build a combo; a fever multiplies hand-made cups.
  const tapAt = (point) => {
    const t = Date.now();
    const c = comboRef.current;
    c.n = t - c.at < COMBO_GAP_MS ? c.n + 1 : 1;
    c.at = t;
    setCombo({ n: c.n, at: t });
    const here = worldAt(t);
    const mult = comboMultiplier(c.n) * (fever && fever.until > t ? FEVER_X : 1) * here.x;
    // Street events with a goal count the cups made while they last.
    const ev = here.event;
    if (ev?.goal && live.eventDone !== ev.key) {
      const counted = eventRef.current;
      const n = (counted.key === ev.key ? counted.n : 0) + 1;
      eventRef.current = { key: ev.key, n };
      setEventCups({ key: ev.key, n });
      if (n >= ev.goal) {
        let result;
        play((current, time) => { result = claimEvent(current, ev, time); return result.save; });
        if (result?.amount > 0) { say(`${ev.name} 성공! +${won(result.amount)}원`, "gold"); sfx("fanfare"); }
      }
    }
    const gained = tapValue(live, t, mult);
    const n = c.n;
    play((current, time) => tap(current, time, 1, { mult, combo: n }));
    sceneRef.current?.pour();
    sceneRef.current?.cheer();
    sfx("tap", { step: n });
    popAt(point.clientX, point.clientY, `+${won(gained)}`, mult >= FEVER_X ? "fever" : "");
  };
  // Clicking a guest says hello: the first time each visit leaves a small tip.
  const poke = (kind, point) => {
    if (kind !== "guest") { sfx("pop"); return; }
    let result;
    play((current, t) => { result = pokeGuest(current, t); return result.save; });
    sfx("coin");
    if (result?.amount > 0) setTimeout(() => popAt(point.clientX, point.clientY - 40, `♥ +${won(result.amount)}`, "love"), 120);
  };
  const celebrateAt = (event) => celebrate(event.currentTarget, { point: event.clientX ? event : null });
  // Buying past 10, 25, 50, 100… units multiplies the line: a banner and a fanfare say so.
  const buy = (id, step, event) => {
    const before = owned(live, id);
    const next = play((current, t) => buyStaff(current, id, step, t));
    const jumps = milestonesCrossed(before, owned(next, id));
    celebrateAt(event);
    if (!jumps.length) { sfx("accept"); return; }
    setJump({ id, at: jumps.at(-1).at, x: jumps.reduce((product, j) => product * j.x, 1), key: Date.now() });
    sfx("fanfare");
    sceneRef.current?.cheer();
  };
  const look = (kind, id) => { play((current) => setLook(current, kind, id)); sfx("pop"); };
  const decorate = (id, event) => { play((current, t) => buyDecor(current, id, t)); celebrateAt(event); sfx("twinkle"); };
  const restyle = (id, style, event) => { play((current, t) => buyStyle(current, id, style, t)); celebrateAt(event); sfx("twinkle"); };
  const upgrade = (id, event) => { play((current, t) => buyUpgrade(current, id, t)); celebrateAt(event); sfx("pluck"); };
  const serve = () => {
    let result;
    play((current, t) => { result = serveRegular(current, t); return result.save; });
    setRegular(null);
    sfx("flip");
    say(result.kind === "tip" ? `팁 +${won(result.amount)}원` : `손님이 몰려와요! ×5 · ${Math.round(result.amount / 1000)}초`);
  };
  const grabBean = (event) => {
    let result;
    play((current, t) => { result = catchBean(current, t); return result.save; });
    setBean(null);
    sfx("twinkle");
    if (result.kind === "cash") { say(`황금 원두 +${won(result.amount)}원`, "gold"); popAt(event.clientX, event.clientY, `+${won(result.amount)}`, "fever"); }
    else if (result.kind === "rush") say("황금 원두 · 매출 ×3 · 30초", "gold");
    else { setFever({ until: Date.now() + result.amount }); say(`피버! 직접 내리기 ×${result.x}`, "gold"); }
  };
  const claim = (id, event) => {
    let result;
    play((current, t) => { result = claimMission(current, id, t); return result.save; });
    if (result.amount > 0) { celebrateAt(event); sfx("fanfare"); say(result.all ? `올클리어! +${won(result.amount)}원` : `미션 보상 +${won(result.amount)}원`, "gold"); }
  };
  const attend = (event) => {
    let result;
    play((current, t) => { result = claimLogin(current, t); return result.save; });
    if (result.amount > 0) { celebrateAt(event); sfx("fanfare"); say(`출석 ${result.streak}일째 +${won(result.amount)}원`, "gold"); }
  };
  const bakeIt = (slot, id, event) => { play((current, t) => bake(current, slot, id, t)); celebrateAt(event); sfx("pluck"); };
  const collect = (slot, event) => {
    let result;
    play((current, t) => { result = collectOvens(current, t, slot); return result.save; });
    if (result?.batches) { celebrateAt(event); sfx("twinkle"); say(`${Object.entries(result.got).map(([id, n]) => `${recipeName(id)} ${n}`).join(" · ")} · XP +${result.xp}`, "gold"); }
  };
  const sell = (event) => {
    let result;
    play((current, t) => { result = sellStock(current, t); return result.save; });
    if (result?.amount > 0) { celebrateAt(event); sfx("coin"); say(`판매 +${won(result.amount)}원`, "gold"); }
  };
  const deliver = (id, event) => {
    let result;
    play((current, t) => { result = deliverOrder(current, id, t); return result.save; });
    if (result?.amount > 0) { celebrateAt(event); sfx("flip"); say(`주문 완료 +${won(result.amount)}원 · XP +${result.xp}`, "gold"); sceneRef.current?.cheer(); sceneRef.current?.dispatch(); }
  };
  const hire = (id, event) => { play((current, t) => hireManager(current, id, t)); celebrateAt(event); sfx("fanfare"); };
  const train = (id, event) => { play((current, t) => trainManager(current, id, t)); celebrateAt(event); sfx("pluck"); };
  const toggle = (id) => { play((current, t) => toggleManager(current, id, t)); sfx("click"); };
  const gear = (event) => { play((current, t) => buyGear(current, t)); celebrateAt(event); sfx("pluck"); };
  const send = (slot, id, event) => { play((current, t) => sendTrip(current, slot, id, t)); celebrateAt(event); sfx("pluck"); };
  const comeBack = (slot, event) => {
    let result;
    play((current, t) => { result = returnTrip(current, slot, t); return result.save; });
    if (result?.amount > 0) {
      celebrateAt(event); sfx(result.souvenir ? "fanfare" : "coin");
      say(`${result.trip.name} +${won(result.amount)}원 · XP +${result.xp}${result.souvenir ? ` · 기념품 ${result.trip.souvenirs.find(([sid]) => `${result.trip.id}:${sid}` === result.souvenir)[1]}` : ""}`, "gold");
    }
  };
  const skip = (id) => { play((current, t) => skipOrder(current, id, t)); sfx("click"); };
  const startIt = (id, event) => { play((current, t) => startOrder(current, id, t)); celebrateAt(event); sfx("pluck"); };
  const move = () => {
    const before = live.stars;
    const next = play((current, t) => openNewTown(current, t));
    say(`새 동네 오픈! 별 +${next.stars - before}`);
    sfx("fanfare");
  };
  const upCount = sceneRef.current?.upstairsCount?.() || 0;
  const rushLeft = rush ? Math.ceil((live.rush.until - now) / 1000) : 0;
  // The next thing to unlock, shown as a bar under the money.
  const nextLine = STAFF.find((line) => !owned(live, line.id));
  const goal = nextLine ? { line: nextLine, icon: LOOK[nextLine.id][0], color: LOOK[nextLine.id][1], share: Math.min(1, live.cash / price(nextLine, 0, 1)) } : null;
  const decorCount = DECOR.filter((item) => !placed(live, item.id) && item.cost <= live.cash).length;
  const tabs = [["staff", "직원", Users, 0], ["upgrades", "업그레이드", ArrowBigUpDash, offerCount], ["decor", "인테리어", Sofa, decorCount], ["town", "이사", Store, 0]];
  const synced = !/실패|필요|이 기기에 저장/.test(status || "");
  const missions = missionState(live, now);
  const due = loginDue(live, now);
  const ovensReady = (live.ovens || []).filter((oven) => oven && oven.end <= now).length;
  const ovensIdle = Math.max(0, (OVEN_LEVELS_OPEN(live)) - (live.ovens || []).filter(Boolean).length);
  // Orders waiting for you: not started yet, or done and ready to deliver.
  const fillable = (live.orders || []).filter((order) => !Number.isFinite(order.bake) || orderReady(order, now)).length;
  const dock = [
    // Every badge is a count of things waiting for you there (never a "!"), so they all look alike.
    { id: "bakery", label: "베이커리", icon: ChefHat, color: "#c4703a", dot: ovensReady + fillable + ovensIdle },
    { id: "trips", label: "탐험", icon: Compass, color: "#3f8fb8", dot: (live.trips || []).filter((trip) => trip && trip.end <= now).length + Math.max(0, teams(live) - (live.trips || []).filter(Boolean).length) },
    { id: "missions", label: "미션", icon: ScrollText, color: "#d0613f", dot: Number(missions.ready) || 0 },
    { id: "login", label: "출석", icon: CalendarCheck, color: "#3f7fa8", dot: due ? 1 : 0 },
    { id: "achieve", label: "업적", icon: Medal, color: "#c68f22", dot: 0 },
    { id: "stats", label: "기록", icon: BarChart3, color: "#5f8a6e", dot: 0 },
    { id: "settings", label: "설정", icon: Settings, color: "#8a7a6a", dot: 0 },
  ];
  const close = () => setDialog(null);

  return (
    <div className="cf-room">
      <div className="cf-game" ref={gameRef}>
        <Scene save={live} sceneRef={sceneRef} soundRef={soundRef} onTap={tapAt} onPoke={poke} insets={insets} prefs={prefs} />
        <div className="cf-ui" style={{ zoom, "--cf-right": `${Math.round(insets.right / zoom)}px`, "--cf-bottom": `${Math.round(insets.bottom / zoom)}px` }}>
        <div className="cf-pops" aria-hidden="true">
          {pops.map((pop) => <span key={pop.id} className={`cf-pop${pop.kind ? ` is-${pop.kind}` : ""}`} style={{ left: pop.x, top: pop.y }}>{pop.text}</span>)}
        </div>
        {bean && <GoldenBean bean={bean} onCatch={grabBean} />}

        <div className="cf-top">
          <div className="cf-left">
            <header className="cf-hud">
              <LevelChip xp={live.xp} />
              <div className="cf-hud-main">
                <div className="cf-hud-top">
                  <span className="cf-stage-name">{stage.name}</span>
                  <span className="cf-stars" title="명성 별"><Star size={14} strokeWidth={2.4} />{live.stars}</span>
                  <span className="cf-sync" title={status}>{synced ? <Cloud size={15} /> : <CloudOff size={15} />}</span>
                </div>
                <div className="cf-hud-money"><span className="cf-coin" aria-hidden="true">₩</span><b>{won(live.cash)}</b></div>
              </div>
              <div className="cf-hud-foot">
                <span className="cf-income"><TrendingUp size={15} strokeWidth={2.8} />{won(r.perSec * (rush ? live.rush.x : 1))}/초</span>
                {goal && (
                  <span className="cf-goal" title={goal.line.name}>
                    <span className="cf-goal-ico" style={{ "--hue": goal.color }}><goal.icon size={14} strokeWidth={2.6} /></span>
                    <span className="cf-goal-bar"><i style={{ width: `${Math.round(goal.share * 100)}%` }} /></span>
                  </span>
                )}
              </div>
            </header>
            <Dock items={dock} onOpen={(id) => { sfx("pop"); setDialog(id); }} />
          </div>
          <div className="cf-mid">
            <div className="cf-world"><WorldPills world={world} now={now} /></div>
            {(rush || feverOn || comboOn) && (
              <div className="cf-boosts">
                {rush && <span className="cf-rush"><Zap size={15} strokeWidth={2.6} />×{live.rush.x} {rushLeft}초</span>}
                {feverOn && <span className="cf-fever"><Flame size={15} strokeWidth={2.6} />×{FEVER_X} {Math.ceil((fever.until - now) / 1000)}초</span>}
                {comboOn && <span className="cf-combo">콤보 {combo.n} ×{comboMultiplier(combo.n).toFixed(1)}</span>}
              </div>
            )}
            {regular && <button className="cf-regular" onClick={serve}><Sparkles size={20} strokeWidth={2.4} />단골 손님!</button>}
            {notices.length > 0 && (
              <div className="cf-toasts">
                {notices.map((n) => (
                  <div key={n.id} className={`cf-toast${n.kind ? ` is-${n.kind}` : ""}`} role="status">
                    <span>{n.kind === "award" && <Medal size={18} strokeWidth={2.6} />}{n.kind === "award" ? `업적 · ${n.text}` : n.text}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {world.event && (
          <EventCard event={world.event} now={now} done={live.eventDone === world.event.key} cups={eventCups.key === world.event.key ? eventCups.n : 0}
            reward={world.event.goal ? Math.max(EVENT_REWARD_MIN, r.perSec * world.event.rewardSec) : 0} />
        )}
        <div className="cf-corner">
          <button className="cf-round cf-floor" onClick={() => { const next = floor === 1 ? 2 : 1; setFloor(next); sceneRef.current?.setFloor(next); sfx("click"); }}
            aria-label={floor === 1 ? "2층 보기" : "1층 보기"} title={floor === 1 ? "2층 보기" : "1층 보기"}>
            <b>{floor === 1 ? "2F" : "1F"}</b>{floor === 1 ? <ArrowUp size={14} strokeWidth={3} /> : <ArrowDown size={14} strokeWidth={3} />}
            {floor === 1 && upCount > 0 && <i className="cf-dot">{upCount}</i>}
          </button>
          <button className="cf-round" onClick={() => sceneRef.current?.resetView()} aria-label="처음 시점으로" title="처음 시점으로"><LocateFixed size={21} strokeWidth={2.4} /></button>
        </div>
        {(levelUp || jump) && (
          <div className="cf-banners">
            {levelUp && <LevelUp up={levelUp} onClose={() => setLevelUp(null)} />}
            {jump && <JumpBanner jump={jump} onClose={() => setJump(null)} />}
          </div>
        )}

        <aside className={`cf-panel${open ? "" : " is-folded"}`} ref={panelRef}>
          <i className="cf-awning" aria-hidden="true" />
          <div className="cf-tabs" role="tablist">
            {tabs.map(([id, label, Icon, count]) => (
              <button key={id} role="tab" aria-selected={open && tab === id} onClick={() => { sfx("click"); if (open && tab === id) setOpen(false); else { setTab(id); setOpen(true); } }}>
                <Icon size={17} strokeWidth={2.6} /><span>{label}</span>
                {count > 0 && <i className="cf-dot">{count}</i>}
              </button>
            ))}
            <button className="cf-fold" onClick={() => setOpen(!open)} aria-label={open ? "접기" : "펴기"}>
              {open ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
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
              {tab === "decor" && <DecorList live={live} onBuy={decorate} onStyle={restyle} onLook={look} />}
              {tab === "town" && <TownCard live={live} onMove={move} />}
            </div>
          )}
        </aside>

        {dialog === "bakery" && <BakeryDialog live={live} now={now} onBake={bakeIt} onCollect={collect} onSell={sell} onDeliver={deliver} onStart={startIt} onSkip={skip} onHire={hire} onToggle={toggle} onTrain={train} onClose={close} />}
        {dialog === "trips" && <TripsDialog live={live} now={now} onSend={send} onReturn={comeBack} onGear={gear} onClose={close} />}
        {dialog === "missions" && <MissionsDialog live={live} now={now} onClaim={claim} onClose={close} />}
        {dialog === "login" && <LoginDialog live={live} now={now} due={due} onClaim={attend} onClose={close} />}
        {dialog === "achieve" && <AchievementsDialog live={live} onClose={close} />}
        {dialog === "stats" && <StatsDialog live={live} now={now} onClose={close} />}
        {dialog === "settings" && <SettingsDialog prefs={prefs} setPrefs={setPrefs} status={status} synced={synced} onClose={close} />}
        </div>
      </div>
    </div>
  );
}

// Time, weather and busy hours, as pills under the income.
const PHASE_ICON = { night: Moon, dawn: Sunrise, morning: Sun, day: Sun, evening: Sunset };
const WEATHER_ICON = { cloudy: CloudSun, rain: CloudRain, snow: CloudSnow };
const EVENT_LOOK = {
  busking: [Music, "#8a6fb0"], group: [Users, "#3f7fa8"], influencer: [Camera, "#d0613f"],
  festival: [PartyPopper, "#e0a13a"], delivery: [Bike, "#5f8a6e"],
};
function WorldPills({ world, now }) {
  const TimeIcon = PHASE_ICON[world.phase.id] || Sun;
  const WeatherIcon = WEATHER_ICON[world.weather.id];
  const next = world.event ? null : nextEvent(now);
  const NextIcon = next ? EVENT_LOOK[next.id][0] : null;
  const wait = next ? Math.max(0, Math.ceil((next.start - now) / 1000)) : 0;
  return (
    <>
      <span className={`cf-clock is-${world.phase.id}`}><TimeIcon size={15} strokeWidth={2.6} />{clockLabel(world.hour)}</span>
      {WeatherIcon && <span className={`cf-weather is-${world.weather.id}`}><WeatherIcon size={15} strokeWidth={2.6} />{world.weather.name}{world.weather.x > 1 && ` ×${world.weather.x}`}</span>}
      {world.rush && <span className="cf-busy"><Zap size={14} strokeWidth={2.6} />{world.rush.name} ×{world.rush.x}</span>}
      {next && <span className="cf-next" title={next.name}><NextIcon size={14} strokeWidth={2.6} />{Math.floor(wait / 60)}:{String(wait % 60).padStart(2, "0")}</span>}
    </>
  );
}
// The street event now on: name, time left, and the goal (cups made) with its reward, or the boost it gives.
function EventCard({ event, now, done, cups, reward, style }) {
  const [Icon, color] = EVENT_LOOK[event.id] || [Sparkles, "#d0613f"];
  const left = Math.max(0, Math.ceil((event.end - now) / 1000));
  const share = event.goal ? Math.min(1, (done ? event.goal : cups) / event.goal) : (event.end - now) / (event.end - event.start);
  return (
    <section className={`cf-event${done ? " is-done" : ""}`} style={{ "--hue": color, ...style }}>
      <span className="cf-event-ico"><Icon size={22} strokeWidth={2.4} /></span>
      <span className="cf-event-main">
        <span className="cf-event-top"><b>{event.name}</b><span className="cf-event-time"><Timer size={13} strokeWidth={2.6} />{left}초</span></span>
        <span className="cf-event-bar"><i style={{ width: `${Math.round(share * 100)}%` }} />{event.goal && <span>{done ? <Check size={13} strokeWidth={3.2} /> : `${cups}/${event.goal}`}</span>}</span>
      </span>
      {event.goal ? <span className="cf-event-prize">+{won(reward)}</span> : <span className="cf-event-prize is-boost">×{event.x}</span>}
    </section>
  );
}

export default function Cafe() {
  return <CafeGame />;
}
