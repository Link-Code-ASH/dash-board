import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Coffee, Sparkles, Star, Store, X } from "lucide-react";
import { useHubRuntime } from "../hub/context.jsx";
import { registerBackupProvider } from "../hub/moduleRegistry.js";
import { celebrate } from "../hub/celebrate.js";
import { STAFF, STAR_BONUS } from "./data.js";
import {
  REGULAR_STAY_MS, advance, affordable, buyStaff, buyUpgrade, duration, openNewTown, owned, price, rates, regularDelay,
  rushActive, serveRegular, stageOf, starsOnOffer, tap, upgradesOnOffer, won,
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

function Scene({ save, pourRef }) {
  const host = useRef(null);
  const scene = useRef(null);
  const [error, setError] = useState("");
  const counts = save?.staff || {};
  const key = JSON.stringify(counts);
  useEffect(() => {
    let disposed = false;
    import("./scene.js").then(({ CafeScene }) => {
      if (disposed || !host.current) return;
      try {
        scene.current = new CafeScene(host.current);
        scene.current.setLevel(counts);
        pourRef.current = () => scene.current?.pour();
      } catch { setError("이 기기에서는 3D 화면을 열 수 없습니다."); }
    }).catch(() => setError("가게 모습을 불러오지 못했습니다."));
    return () => { disposed = true; pourRef.current = null; scene.current?.dispose(); scene.current = null; };
  }, []);
  useEffect(() => { scene.current?.setLevel(counts); }, [key]);
  return (
    <div className="cf-stage" ref={host}>
      {error && <p className="cf-stage-error">{error}</p>}
    </div>
  );
}

const BUY_STEPS = [[1, "1개"], [10, "10개"], ["max", "최대"]];

function StaffList({ save, live, onBuy }) {
  const [step, setStep] = useState(1);
  const r = rates(live);
  // Show every line you own, plus the next one to discover.
  const firstLocked = STAFF.findIndex((line) => !owned(save, line.id));
  const shown = STAFF.filter((line, index) => owned(save, line.id) || index <= Math.max(0, firstLocked));
  return (
    <section className="cf-card cf-staff" aria-label="직원·설비">
      <header className="cf-card-head">
        <h2>직원·설비</h2>
        <div className="cf-seg" role="radiogroup" aria-label="한 번에 살 개수">
          {BUY_STEPS.map(([value, label]) => (
            <button key={label} role="radio" aria-checked={step === value} onClick={() => setStep(value)}>{label}</button>
          ))}
        </div>
      </header>
      <ul className="cf-lines">
        {shown.map((line) => {
          const have = owned(live, line.id);
          const count = step === "max" ? Math.max(1, affordable(line, have, live.cash)) : step;
          const cost = price(line, have, count);
          const can = live.cash >= cost;
          const share = r.perSec ? Math.round((r.lines[line.id] / r.perSec) * 100) : 0;
          return (
            <li key={line.id}>
              <button className="cf-line" disabled={!can} onClick={(event) => onBuy(line.id, step, event)}>
                <span className="cf-line-text">
                  <b>{line.name}</b>
                  <small>{have ? `개당 초당 ${won(r.each[line.id])}원${share ? ` · 매출의 ${share}%` : ""}` : line.note}</small>
                </span>
                <span className="cf-line-side">
                  <span className="cf-count">{have}</span>
                  <span className="cf-price">{step === "max" && count > 1 ? `${count}개 · ` : step === 10 ? "10개 · " : ""}{won(cost)}원</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function UpgradeList({ live, onBuy }) {
  const offer = upgradesOnOffer(live).slice(0, 12);
  return (
    <section className="cf-card cf-upgrades" aria-label="업그레이드">
      <header className="cf-card-head"><h2>업그레이드</h2></header>
      {offer.length ? (
        <div className="cf-upgrade-grid">
          {offer.map((upgrade) => (
            <button key={upgrade.id} className="cf-upgrade" disabled={live.cash < upgrade.cost} onClick={(event) => onBuy(upgrade.id, event)}>
              <b>{upgrade.name}</b>
              <small>{upgrade.note}</small>
              <span className="cf-price">{won(upgrade.cost)}원</span>
            </button>
          ))}
        </div>
      ) : <p className="cf-empty">직원과 설비를 늘리면 새 업그레이드가 열려요.</p>}
    </section>
  );
}

function TownCard({ live, onMove }) {
  const [asking, setAsking] = useState(false);
  const gain = starsOnOffer(live);
  return (
    <section className="cf-card cf-town" aria-label="새 동네">
      <header className="cf-card-head">
        <h2>새 동네에서 다시 열기</h2>
        <span className="cf-stars" title="명성 별 하나당 모든 매출 +2%"><Star size={14} />{live.stars}</span>
      </header>
      <p className="cf-town-text">
        가게를 정리하고 새 동네에서 처음부터 다시 열면, 지금까지의 평판이 <b>명성 별</b>로 남아요. 별 하나마다 모든 매출이 {Math.round(STAR_BONUS * 100)}% 늘어요.
      </p>
      <div className="cf-town-row">
        <span>지금 옮기면 <b>별 {gain}개</b> 추가{live.stars ? ` · 현재 보너스 +${Math.round(live.stars * STAR_BONUS * 100)}%` : ""}</span>
        {!asking ? (
          <button className="cf-btn" disabled={gain < 1} onClick={() => setAsking(true)}><Store size={15} />옮기기</button>
        ) : (
          <span className="cf-confirm">
            <button className="cf-btn is-quiet" onClick={() => setAsking(false)}>취소</button>
            <button className="cf-btn is-strong" onClick={() => { setAsking(false); onMove(); }}>정말 옮기기</button>
          </span>
        )}
      </div>
      {gain < 1 && <p className="cf-note">누적 매출이 1조원을 넘으면 첫 별을 받을 수 있어요.</p>}
    </section>
  );
}

function CafeGame() {
  const { save, ready, status, welcome, store } = useCafeStore();
  const now = useNow();
  const pourRef = useRef(null);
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

  if (!ready || !live) return <div className="cf-room"><p className="cf-loading">{status}</p></div>;

  const r = rates(live);
  const rush = rushActive(live, now);
  const stage = stageOf(live);
  const pour = (event) => {
    store.act((current, t) => tap(current, t));
    pourRef.current?.();
    celebrate(event.currentTarget, { point: event.clientX ? event : null, on: false });
  };
  const buy = (id, step, event) => {
    store.act((current, t) => buyStaff(current, id, step, t));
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
      ? `단골 손님이 팁으로 ${won(result.amount)}원을 두고 갔어요.`
      : `단골 손님이 친구들을 데려왔어요! ${Math.round(result.amount / 1000)}초 동안 매출 ×5`);
  };
  const move = () => {
    const before = live.stars;
    const next = store.act((current, t) => openNewTown(current, t));
    setNotice(`새 동네에서 다시 열었어요. 명성 별 ${next.stars - before}개를 얻었어요.`);
  };
  const rushLeft = rush ? Math.ceil((live.rush.until - now) / 1000) : 0;

  return (
    <div className="cf-room">
      <header className="cf-head">
        <div className="cf-title">
          <h1>Cafe</h1>
          <span className="cf-stage-name">{stage.name}{live.towns ? ` · ${live.towns + 1}번째 동네` : ""}</span>
        </div>
        <div className="cf-money" aria-live="off">
          <b>{won(live.cash)}<small>원</small></b>
          <span className={rush ? "is-rush" : ""}>초당 {won(r.perSec * (rush ? live.rush.x : 1))}원{rush ? ` · 바쁜 시간 ×${live.rush.x} ${rushLeft}초` : ""}</span>
        </div>
      </header>
      <div className="cf-layout">
        <div className="cf-main">
          <div className="cf-stage-wrap">
            <Scene save={live} pourRef={pourRef} />
            {regular && (
              <button className="cf-regular" onClick={serve}><Sparkles size={15} />단골 손님이 왔어요</button>
            )}
            {welcome && (
              <div className="cf-welcome" role="status">
                <span>자리를 비운 {duration(welcome.away)} 동안 <b>{won(welcome.gained)}원</b>을 벌었어요.</span>
                <button className="cf-icon" onClick={() => store.dismissWelcome()} aria-label="닫기"><X size={15} /></button>
              </div>
            )}
            {notice && <p className="cf-notice" role="status">{notice}</p>}
            <button className="cf-pour" onClick={pour}>
              <Coffee size={18} />
              <span>커피 내리기</span>
              <small>+{won(r.perTap * (rush ? live.rush.x : 1))}원</small>
            </button>
          </div>
          <UpgradeList live={live} onBuy={upgrade} />
        </div>
        <div className="cf-side">
          <StaffList save={live} live={live} onBuy={buy} />
          <TownCard live={live} onMove={move} />
          <p className="cf-status">{status} · 지금까지 {won(live.cups)}잔 · 누적 매출 {won(live.allTime)}원</p>
        </div>
      </div>
    </div>
  );
}

export default function Cafe() {
  return <CafeGame />;
}
