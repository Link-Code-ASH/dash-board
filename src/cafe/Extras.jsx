import React from "react";
import {
  ArrowBigUpDash, BarChart3, Bean, CalendarCheck, Check, ChefHat, ClipboardList, PartyPopper, Coffee, Gift, Heart, Lock, Medal, MessageCircle, MonitorSmartphone,
  ScrollText, Settings, Sofa, Volume2, Music, Building2, Sparkles, Star, Store, TrendingUp, Users, X, Zap, Cloud, CloudOff, Hand, Timer, Palette, Compass, Luggage,
  Coins, Plane, Flame, UserPlus, Armchair, Shirt, GraduationCap, BriefcaseBusiness, Backpack, Croissant,
} from "lucide-react";
import { ACHIEVE_BONUS, ACHIEVEMENTS, ALL_MISSIONS_BONUS_SEC, DECOR } from "./data.js";
import {
  achievementValue, claimLogin, dayKey, missionProgress, missionReward, missionsFor, rates, startDay, won,
} from "./model.js";

// Game dialogs (missions, attendance, achievements, records, settings), the left dock that opens them,
// and the golden bean. Same chunky outlined look as the rest of the cafe; no explanatory sentences.

const MISSION_LOOK = {
  cups: [Coffee, "#8a5a3c"], earn: [TrendingUp, "#3b7f3a"], hires: [Users, "#5f8a6e"], hire: [UserPlus, "#5f8a6e"],
  buys: [ArrowBigUpDash, "#d0613f"], decorBuys: [Sofa, "#a07850"], looks: [Palette, "#c98fb8"], beans: [Bean, "#c68f22"],
  combo: [Zap, "#8a6fb0"], regulars: [Sparkles, "#c9a25a"], pokes: [Hand, "#d77a8f"], events: [PartyPopper, "#e0a13a"],
  bakes: [ChefHat, "#c4703a"], bake: [Croissant, "#d09a3a"], sold: [Coins, "#c68f22"], orders: [ClipboardList, "#3f7fa8"],
  sent: [Plane, "#3f8fb8"], trips: [Luggage, "#c4703a"], gearBuys: [Backpack, "#7a8a4a"], trains: [GraduationCap, "#6b5aa0"],
};
const ACHIEVE_LOOK = {
  cups: [Coffee, "#8a5a3c"], allTime: [TrendingUp, "#3b7f3a"], regulars: [Heart, "#d77a8f"], towns: [Store, "#5a7a9a"],
  decor: [Sofa, "#a07850"], styles: [Palette, "#c98fb8"], trips: [Compass, "#3f8fb8"], souvenirs: [Luggage, "#c4703a"], beans: [Bean, "#c68f22"], combo: [Zap, "#8a6fb0"], staffRun: [Users, "#5f8a6e"],
  level: [Star, "#3f93c8"], pokes: [Hand, "#d77a8f"], bakes: [ChefHat, "#c4703a"], orders: [ClipboardList, "#3f7fa8"], events: [PartyPopper, "#e0a13a"],
  sold: [Coins, "#c68f22"], sent: [Plane, "#3f8fb8"], missions: [ScrollText, "#d0613f"], logins: [CalendarCheck, "#3f7fa8"], bestStreak: [Flame, "#e07a3a"],
  hires: [UserPlus, "#5f8a6e"], buys: [ArrowBigUpDash, "#d0613f"], decorBuys: [Armchair, "#a07850"], looks: [Shirt, "#c98fb8"], trains: [GraduationCap, "#6b5aa0"],
  managers: [BriefcaseBusiness, "#6b5040"], gear: [Backpack, "#7a8a4a"], recipes: [Croissant, "#d09a3a"], lines: [Building2, "#5a7a9a"], stars: [Sparkles, "#e0b04a"],
};
const count = (n) => Math.floor(n).toLocaleString("ko-KR");
const short = (stat, n) => (stat === "allTime" ? `${won(n)}원` : count(n));

export function Icon({ icon: Glyph, color, size: asked = 48, done = false, locked = false }) {
  // Tiles are drawn a little smaller than asked (the calmer look of 2026-12-12); tiny inline icons keep their size.
  const size = asked >= 30 ? Math.round(asked * 0.82) : asked;
  return (
    <span className={`cf-ico${locked ? " is-locked" : ""}${done ? " is-gold" : ""}`} style={{ "--hue": color, width: size, height: size, borderRadius: Math.round(size * 0.3) }}>
      {locked ? <Lock size={size * 0.4} strokeWidth={2.2} /> : <Glyph size={Math.round(size * 0.48)} strokeWidth={2} />}
    </span>
  );
}

export function Meter({ value, goal, fmt = count }) {
  const share = Math.max(0, Math.min(1, value / goal));
  return (
    <span className="cf-meter">
      <i style={{ width: `${Math.round(share * 100)}%` }} />
      <span>{fmt(Math.min(value, goal))}/{fmt(goal)}</span>
    </span>
  );
}

export function Dialog({ title, icon: Glyph, onClose, children, wide = false }) {
  return (
    <div className="cf-modal" onPointerDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className={`cf-dialog${wide === "xl" ? " is-xl" : wide ? " is-wide" : ""}`} role="dialog" aria-label={title}>
        <i className="cf-awning" aria-hidden="true" />
        <header className="cf-dialog-head">
          <span className="cf-ribbon">{Glyph && <span className="cf-ribbon-ico"><Glyph size={19} strokeWidth={2.6} /></span>}{title}</span>
          <button className="cf-close" onClick={onClose} aria-label="닫기"><X size={19} strokeWidth={3} /></button>
        </header>
        <div className="cf-dialog-body">{children}</div>
      </section>
    </div>
  );
}

// ---- missions ----
export function missionState(live, now) {
  const today = startDay(live, now);
  const list = missionsFor(today).map((mission) => {
    const progress = missionProgress(today, mission);
    const claimed = today.today.claimed.includes(mission.id);
    return { ...mission, progress, claimed, ready: !claimed && progress >= mission.goal };
  });
  return { list, ready: list.filter((m) => m.ready).length, claimed: list.filter((m) => m.claimed).length, total: list.length };
}

export function MissionsDialog({ live, now, onClaim, onClose }) {
  const { list, claimed, total } = missionState(live, now);
  const reward = missionReward(live);
  const bonus = missionReward(live, ALL_MISSIONS_BONUS_SEC);
  return (
    <Dialog title="오늘의 미션" icon={ScrollText} onClose={onClose}>
      <ul className="cf-missions">
        {list.map((mission) => {
          const [glyph, color] = MISSION_LOOK[mission.icon] || [Star, "#c9a25a"];
          return (
            <li key={mission.id} className={`cf-mission${mission.claimed ? " is-done" : ""}`}>
              <Icon icon={glyph} color={color} />
              <span className="cf-mission-main">
                <b>{mission.name}</b>
                <Meter value={mission.progress} goal={mission.goal} />
              </span>
              <button className={`cf-claim${mission.ready ? " is-ready" : ""}${mission.claimed ? " is-done" : ""}`}
                disabled={!mission.ready} onClick={(event) => onClaim(mission.id, event)}>
                {mission.claimed ? <Check size={22} strokeWidth={3} /> : <><Gift size={16} strokeWidth={2.6} />{won(reward)}</>}
              </button>
            </li>
          );
        })}
      </ul>
      <div className={`cf-mission-bonus${total && claimed === total ? " is-done" : ""}`}>
        <span className="cf-bonus-steps">
          {Array.from({ length: total }, (_, i) => i).map((i) => <i key={i} className={i < claimed ? "is-on" : ""}>{i < claimed ? <Check size={14} strokeWidth={3.4} /> : null}</i>)}
        </span>
        <b>올클리어</b>
        <span className="cf-tag"><Gift size={14} />+{won(bonus)}</span>
      </div>
    </Dialog>
  );
}

// ---- attendance ----
export function loginPreview(live, now) {
  const yesterday = dayKey(now - 86400000);
  const streak = live.login?.day === dayKey(now) ? live.login.streak : live.login?.day === yesterday ? live.login.streak + 1 : 1;
  return { streak, amount: claimLogin(live, now).amount };
}

export function LoginDialog({ live, now, due, onClaim, onClose }) {
  const { streak, amount } = loginPreview(live, now);
  const today = ((Math.min(streak, 7) - 1) % 7) + 1;
  return (
    <Dialog title="출석 보상" icon={CalendarCheck} onClose={onClose}>
      <div className="cf-days">
        {[1, 2, 3, 4, 5, 6, 7].map((day) => {
          const done = day < today || (day === today && !due);
          const current = day === today && due;
          return (
            <span key={day} className={`cf-day${done ? " is-done" : ""}${current ? " is-today" : ""}${day === 7 ? " is-big" : ""}`}>
              <small>{day}일</small>
              {done ? <Check size={24} strokeWidth={3.2} /> : day === 7 ? <Gift size={24} strokeWidth={2.4} /> : <span className="cf-coin is-mini">₩</span>}
              <em>×{day}</em>
            </span>
          );
        })}
      </div>
      <div className="cf-login-foot">
        <span className="cf-streak"><Timer size={16} strokeWidth={2.6} />연속 {streak}일</span>
        <button className="cf-btn is-strong" disabled={!due} onClick={(event) => onClaim(event)}>
          {due ? <><span className="cf-coin is-mini">₩</span>{won(amount)} 받기</> : <><Check size={18} strokeWidth={3} />받음</>}
        </button>
      </div>
    </Dialog>
  );
}

// ---- achievements ----
export function AchievementsDialog({ live, onClose }) {
  const have = new Set(live.achieved || []);
  const done = ACHIEVEMENTS.filter((a) => have.has(a.id)).length;
  // Done ones first within each kind is noisy; keep the natural ladder order and let the colour speak.
  return (
    <Dialog title="업적" icon={Medal} onClose={onClose} wide>
      <div className="cf-ach-top">
        <span className="cf-tag"><Medal size={14} />{done}/{ACHIEVEMENTS.length}</span>
        <span className="cf-tag is-green"><TrendingUp size={14} />+{Math.round(done * ACHIEVE_BONUS * 100)}%</span>
      </div>
      <div className="cf-ach-grid">
        {ACHIEVEMENTS.map((a) => {
          const [glyph, color] = ACHIEVE_LOOK[a.stat] || [Medal, "#c9a25a"];
          const got = have.has(a.id);
          const value = achievementValue(live, a.stat);
          return (
            <div key={a.id} className={`cf-ach${got ? " is-done" : ""}`}>
              <Icon icon={glyph} color={got ? "#d9a23c" : color} size={44} done={got} />
              <span className="cf-ach-main">
                <b>{a.name}</b>
                <small>{a.label} {short(a.stat, a.goal)}</small>
                {got ? <span className="cf-ach-got"><Check size={13} strokeWidth={3.4} />+1%</span> : <Meter value={value} goal={a.goal} fmt={a.stat === "allTime" ? won : count} />}
              </span>
            </div>
          );
        })}
      </div>
    </Dialog>
  );
}

// ---- records ----
export function StatsDialog({ live, now, onClose }) {
  const r = rates(live);
  const stats = live.stats || {};
  const staffRun = Object.values(live.staff || {}).reduce((a, b) => a + b, 0);
  const started = new Date(live.createdAt);
  const rows = [
    [TrendingUp, "#3b7f3a", "누적 매출", `${won(live.allTime)}원`],
    [Store, "#5a7a9a", "이번 가게 매출", `${won(live.run)}원`],
    [Coffee, "#8a5a3c", "직접 내린 커피", `${count(live.cups)}잔`],
    [Hand, "#b8873a", "한 잔에", `${won(r.perTap)}원`],
    [Timer, "#d0613f", "1초에", `${won(r.perSec)}원`],
    [Users, "#5f8a6e", "직원·설비", count(staffRun)],
    [Sofa, "#a07850", "인테리어", `${(live.decor || []).filter((id) => !id.includes(":")).length}/${DECOR.length}`],
    [Heart, "#d77a8f", "단골 손님", `${count(live.regulars)}명`],
    [Bean, "#c68f22", "황금 원두", `${count(stats.beans || 0)}개`],
    [Zap, "#8a6fb0", "최고 콤보", count(stats.combo || 0)],
    [Medal, "#d9a23c", "업적", `${(live.achieved || []).length}/${ACHIEVEMENTS.length}`],
    [Star, "#c68f22", "명성 별", count(live.stars)],
    [Store, "#5a7a9a", "이사", `${count(live.towns)}번`],
    [CalendarCheck, "#3f7fa8", "연속 출석", `${live.login?.streak || 0}일`],
    [Sparkles, "#c9a25a", "개업일", `${started.getFullYear()}.${started.getMonth() + 1}.${started.getDate()}`],
  ];
  return (
    <Dialog title="기록" icon={BarChart3} onClose={onClose} wide>
      <div className="cf-stats">
        {rows.map(([glyph, color, label, value]) => (
          <div key={label} className="cf-stat">
            <Icon icon={glyph} color={color} size={40} />
            <span><small>{label}</small><b>{value}</b></span>
          </div>
        ))}
      </div>
    </Dialog>
  );
}

// ---- settings ----
function Toggle({ on, onChange, labels = ["끔", "켬"] }) {
  return (
    <span className="cf-seg is-inline" role="radiogroup">
      <button role="radio" aria-checked={!on} onClick={() => onChange(false)}>{labels[0]}</button>
      <button role="radio" aria-checked={on} onClick={() => onChange(true)}>{labels[1]}</button>
    </span>
  );
}

export function SettingsDialog({ prefs, setPrefs, status, synced, onClose }) {
  return (
    <Dialog title="설정" icon={Settings} onClose={onClose}>
      <ul className="cf-settings">
        <li>
          <Icon icon={MessageCircle} color="#5f8a6e" size={44} />
          <b>말풍선</b>
          <Toggle on={prefs.bubbles} onChange={(bubbles) => setPrefs({ ...prefs, bubbles })} />
        </li>
        <li>
          <Icon icon={MonitorSmartphone} color="#5a7a9a" size={44} />
          <b>화질</b>
          <Toggle on={prefs.quality === "high"} onChange={(high) => setPrefs({ ...prefs, quality: high ? "high" : "normal" })} labels={["보통", "높음"]} />
        </li>
        <li>
          <Icon icon={Volume2} color="#c0703f" size={44} />
          <b>효과음</b>
          <Toggle on={prefs.sfx} onChange={(sfx) => setPrefs({ ...prefs, sfx })} />
        </li>
        <li>
          <Icon icon={Building2} color="#6f7f8f" size={44} />
          <b>환경음</b>
          <Toggle on={prefs.ambience} onChange={(ambience) => setPrefs({ ...prefs, ambience })} />
        </li>
        <li>
          <Icon icon={Music} color="#9a6fb0" size={44} />
          <b>음악</b>
          <Toggle on={prefs.music} onChange={(music) => setPrefs({ ...prefs, music })} />
        </li>
        <li>
          <Icon icon={synced ? Cloud : CloudOff} color={synced ? "#3f7fa8" : "#a8927a"} size={44} />
          <b>저장</b>
          <small className="cf-sync-text">{/동기화됨|연결됨|불러왔습니다/.test(status || "") ? "계정에 저장됨" : /이 기기에 저장/.test(status || "") ? "이 기기에만 저장" : status}</small>
        </li>
      </ul>
    </Dialog>
  );
}

// ---- left dock ----
export function Dock({ items, onOpen }) {
  return (
    <nav className="cf-dock" aria-label="메뉴">
      {items.map(({ id, label, icon: Glyph, color, dot }) => (
        <button key={id} className="cf-dock-btn" onClick={() => onOpen(id)} aria-label={label} style={{ "--hue": color }}>
          <span className="cf-dock-ico"><Glyph size={19} strokeWidth={2.5} /></span>
          <span className="cf-dock-label">{label}</span>
          {dot > 0 ? <i className="cf-dot">{dot > 9 ? "9+" : dot}</i> : null}
        </button>
      ))}
    </nav>
  );
}

// ---- golden bean ----
export function GoldenBean({ bean, onCatch }) {
  return (
    <button className="cf-bean" style={{ left: bean.x, top: bean.y }} onClick={onCatch} aria-label="황금 원두">
      <svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">
        <ellipse cx="32" cy="32" rx="19" ry="25" transform="rotate(28 32 32)" fill="url(#cf-bean-fill)" stroke="#5a3a12" strokeWidth="3.5" />
        <path d="M24 13 C 36 24, 26 38, 40 51" fill="none" stroke="#7a4f16" strokeWidth="3.5" strokeLinecap="round" />
        <ellipse cx="23" cy="24" rx="4" ry="7" transform="rotate(28 23 24)" fill="#fff6c8" opacity="0.8" />
        <defs>
          <radialGradient id="cf-bean-fill" cx="0.35" cy="0.3" r="0.8">
            <stop offset="0" stopColor="#ffe9a0" />
            <stop offset="0.55" stopColor="#f2c14e" />
            <stop offset="1" stopColor="#c68f22" />
          </radialGradient>
        </defs>
      </svg>
    </button>
  );
}
