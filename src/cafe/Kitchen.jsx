import React, { useState } from "react";
import {
  Bird, Cake, CakeSlice, Candy, Cat, Check, ChefHat, ChevronRight, ClipboardList, Coins, Cookie, CookingPot, Croissant, Dessert, Dog, Donut,
  Flame, Gift, Hourglass, Lock, Luggage, PawPrint, Rabbit, Sparkles, Squirrel, Star, Timer, TrendingUp, Turtle, Wheat, X,
} from "lucide-react";
import { LEVEL_BONUS, ORDER_X, OVEN_LEVELS, RECIPES } from "./data.js";
import {
  bakeMs, boardSize, canFill, levelInfo, nextOrderIn, orderReward, ovenSlots, recipeOf, recipesOpen, stockValue, won,
} from "./model.js";
import { Dialog, Icon } from "./Extras.jsx";
import { ManagerChip } from "./Trips.jsx";

// Kitchen (ovens and the showcase), the order board, the level-up banner and the welcome-back card.
// Same chunky look as the other dialogs; numbers and icons, no sentences.

export const RECIPE_LOOK = {
  cookie: [Cookie, "#b9773a"], scone: [Wheat, "#c9a25a"], muffin: [Dessert, "#9a5a3c"], croissant: [Croissant, "#d09a3a"],
  donut: [Donut, "#e07a9a"], cheesecake: [CakeSlice, "#e0b04a"], strawberry: [Cake, "#e0607a"], macaron: [Candy, "#a07ad0"],
};
export const GUEST_LOOK = {
  rabbit: [Rabbit, "#d98ba0"], cat: [Cat, "#d98b5f"], dog: [Dog, "#a07850"], bear: [PawPrint, "#8a5a3c"],
  squirrel: [Squirrel, "#c4703a"], bird: [Bird, "#5a8ac0"], turtle: [Turtle, "#5f9a5a"], panda: [PawPrint, "#4a4a4a"],
};
const GUEST_NAME = { rabbit: "토끼", cat: "고양이", dog: "강아지", bear: "곰", squirrel: "다람쥐", bird: "참새", turtle: "거북이", panda: "판다" };

export const clock = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s >= 3600) return `${Math.floor(s / 3600)}시간 ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}분`;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const bakeTime = (sec) => {
  if (sec < 59.5) return `${Math.round(sec)}초`;
  const all = Math.round(sec / 60);
  if (all < 60) return `${all}분`;
  const h = Math.floor(all / 60), m = all % 60;
  return m ? `${h}시간 ${m}분` : `${h}시간`;
};

function Piece({ id, n, have, size = 40 }) {
  const [glyph, color] = RECIPE_LOOK[id] || [Cookie, "#b9773a"];
  const short = have !== undefined && have < n;
  return (
    <span className={`cf-piece${short ? " is-short" : have !== undefined ? " is-ok" : ""}`} title={recipeOf(id)?.name}>
      <Icon icon={glyph} color={color} size={size} />
      <b>{have !== undefined ? `${Math.min(have, n)}/${n}` : `×${n}`}</b>
    </span>
  );
}

// ---- bakery: one card that reads left to right, 1 bake → 2 showcase → 3 deliver ----
// Ovens bake pieces into the showcase; animals on the board order pieces and pay ×ORDER_X for them.
// A piece an order is missing can be put in a free oven straight from the order card.
export function BakeryDialog({ live, now, onBake, onCollect, onSell, onDeliver, onSkip, onHire, onToggle, onTrain, onClose }) {
  const [picking, setPicking] = useState(null);
  const [nudge, setNudge] = useState(0);
  const slots = ovenSlots(live);
  const level = levelInfo(live.xp).level;
  const ovens = live.ovens || [];
  const stock = live.stock || {};
  const orders = live.orders || [];
  const ready = ovens.filter((oven) => oven && oven.end <= now).length;
  const free = Array.from({ length: slots }, (_, i) => i).find((i) => !ovens[i]);
  const open = recipesOpen(live);
  // Pieces the board still needs that are neither on the shelf nor in an oven.
  const wanted = {};
  for (const order of orders) for (const [id, n] of Object.entries(order.items)) wanted[id] = (wanted[id] || 0) + n;
  const coming = {};
  ovens.forEach((oven) => { if (oven) coming[oven.r] = (coming[oven.r] || 0) + recipeOf(oven.r).yield; });
  const missing = (id) => Math.max(0, (wanted[id] || 0) - (stock[id] || 0) - (coming[id] || 0));
  const bakeFor = (id, event) => {
    if (free === undefined) { setNudge(Date.now()); return; }
    onBake(free, id, event);
  };
  const wait = nextOrderIn(live, now);
  const shelf = Object.entries(stock);
  return (
    <Dialog title="베이커리" icon={ChefHat} onClose={onClose} wide="xl">
      <div className="cf-bake">
        <section className={`cf-bake-col is-oven${nudge && now - nudge < 900 ? " is-nudge" : ""}`} key={nudge}>
          <h3 className="cf-step"><i>1</i>굽기<span className="cf-step-note"><CookingPot size={15} strokeWidth={2.6} />{ovens.filter(Boolean).length}/{slots}</span></h3>
          <ManagerChip id="baker" live={live} onHire={onHire} onToggle={onToggle} onTrain={onTrain} />
          <div className="cf-ovens">
            {OVEN_LEVELS.slice(0, slots + 1).map((need, slot) => {
              if (slot >= slots) return (
                <div key={slot} className="cf-oven is-locked"><Lock size={20} strokeWidth={2.6} /><span className="cf-tag">Lv {need}</span></div>
              );
              const oven = ovens[slot];
              if (!oven) return (
                <button key={slot} className={`cf-oven is-empty${picking === slot ? " is-picking" : ""}`} onClick={() => setPicking(picking === slot ? null : slot)}>
                  <CookingPot size={30} strokeWidth={2.2} /><b>+</b>
                </button>
              );
              const recipe = recipeOf(oven.r);
              const [glyph, color] = RECIPE_LOOK[oven.r];
              const left = oven.end - now;
              const done = left <= 0;
              return (
                <button key={slot} className={`cf-oven${done ? " is-done" : " is-baking"}`} disabled={!done} onClick={(event) => onCollect(slot, event)}>
                  <Icon icon={glyph} color={color} size={44} done={done} />
                  {done
                    ? <span className="cf-oven-take"><Sparkles size={14} strokeWidth={2.6} />×{recipe.yield}</span>
                    : <span className="cf-oven-bar"><i style={{ width: `${Math.round(100 * (1 - left / (oven.ms || recipe.sec * 1000)))}%` }} /><span>{clock(left)}</span></span>}
                </button>
              );
            })}
          </div>
          {ready > 1 && <button className="cf-btn is-strong cf-take-all" onClick={(event) => onCollect(null, event)}><Sparkles size={17} />모두 꺼내기 ×{ready}</button>}
          {open.length < RECIPES.length && <div className="cf-next-recipe"><Lock size={13} />{RECIPES[open.length].name} Lv {RECIPES[open.length].level}</div>}
          {picking !== null && (
            <div className="cf-recipes">
              <div className="cf-recipes-head"><CookingPot size={18} strokeWidth={2.6} /><b>레시피</b>
                <button className="cf-icon" onClick={() => setPicking(null)} aria-label="닫기"><X size={16} strokeWidth={3} /></button></div>
              <div className="cf-recipe-grid">
                {RECIPES.map((recipe) => {
                  const [glyph, color] = RECIPE_LOOK[recipe.id];
                  const locked = level < recipe.level;
                  const need = missing(recipe.id);
                  return (
                    <button key={recipe.id} className={`cf-recipe${locked ? " is-locked" : ""}`} disabled={locked}
                      onClick={(event) => { onBake(picking, recipe.id, event); setPicking(null); }}>
                      {need > 0 && <span className="cf-recipe-want"><ClipboardList size={12} strokeWidth={2.8} />{need}</span>}
                      <span className="cf-ico-wrap"><Icon icon={glyph} color={color} size={44} locked={locked} />{!locked && <span className="cf-ico-count">×{recipe.yield}</span>}</span>
                      <b>{recipe.name}</b>
                      {locked
                        ? <span className="cf-tag">Lv {recipe.level}</span>
                        : <span className="cf-recipe-time"><Hourglass size={13} strokeWidth={2.6} />{bakeTime(bakeMs(live, recipe) / 1000).replace(" ", "")}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        <span className="cf-flow" aria-hidden="true"><ChevronRight size={26} strokeWidth={3.4} /></span>

        <section className="cf-bake-col is-shelf">
          <h3 className="cf-step"><i>2</i>진열장</h3>
          <ManagerChip id="seller" live={live} onHire={onHire} onToggle={onToggle} onTrain={onTrain} />
          <ul className="cf-shelf-list">
            {shelf.length ? shelf.map(([id, n]) => {
              const [glyph, color] = RECIPE_LOOK[id] || [Cookie, "#b9773a"];
              return (
                <li key={id} className="cf-shelf-item">
                  <Icon icon={glyph} color={color} size={40} />
                  <b>{recipeOf(id)?.name}</b>
                  <span className="cf-count">{n}</span>
                </li>
              );
            }) : <li className="cf-shelf-empty"><Cake size={30} strokeWidth={2} /></li>}
          </ul>
          {shelf.length > 0 && <button className="cf-btn cf-sell" onClick={(event) => onSell(event)}><Coins size={17} />모두 팔기 <span className="cf-sell-sum">+{won(stockValue(live))}</span></button>}
        </section>

        <span className="cf-flow" aria-hidden="true"><ChevronRight size={26} strokeWidth={3.4} /></span>

        <section className="cf-bake-col is-orders">
          <h3 className="cf-step"><i>3</i>주문 배달
            <span className="cf-step-x" title={`주문은 진열장 판매보다 ×${ORDER_X}`}>×{ORDER_X}</span>
            <span className="cf-step-note"><ClipboardList size={15} strokeWidth={2.6} />{orders.length}/{boardSize(live)}</span>
            {wait !== null && <span className="cf-step-note"><Timer size={15} strokeWidth={2.6} />{clock(wait)}</span>}
          </h3>
          <ManagerChip id="courier" live={live} onHire={onHire} onToggle={onToggle} onTrain={onTrain} />
          {orders.length ? (
            <ul className="cf-orders">
              {orders.map((order) => {
                const [glyph, color] = GUEST_LOOK[order.guest] || [PawPrint, "#8a5a3c"];
                const can = canFill(live, order);
                const { amount, xp } = orderReward(live, order);
                return (
                  <li key={order.id} className={`cf-order${can ? " is-ready" : ""}`}>
                    <span className="cf-order-who"><Icon icon={glyph} color={color} size={44} /><small>{GUEST_NAME[order.guest]}</small></span>
                    <span className="cf-order-items">
                      {Object.entries(order.items).map(([id, n]) => {
                        const have = stock[id] || 0;
                        if (have >= n) return <Piece key={id} id={id} n={n} have={have} size={40} />;
                        const baking = (coming[id] || 0) > 0;
                        return (
                          <button key={id} className="cf-piece-btn" onClick={(event) => bakeFor(id, event)} disabled={baking}
                            title={baking ? "굽는 중" : `${recipeOf(id)?.name} 굽기`}>
                            <Piece id={id} n={n} have={have} size={40} />
                            <span className={`cf-piece-go${baking ? " is-baking" : ""}`}>{baking ? <Hourglass size={12} strokeWidth={3} /> : <Flame size={12} strokeWidth={3} />}</span>
                          </button>
                        );
                      })}
                    </span>
                    <button className={`cf-claim${can ? " is-ready" : ""}`} disabled={!can} onClick={(event) => onDeliver(order.id, event)}>
                      <span className="cf-order-prize"><b>{won(amount)}</b><small><Star size={11} strokeWidth={2.8} />{xp}</small></span>
                    </button>
                    <button className="cf-order-skip" onClick={() => onSkip(order.id)} aria-label="다른 주문으로" title="다른 주문으로"><X size={13} strokeWidth={3} /></button>
                  </li>
                );
              })}
            </ul>
          ) : <div className="cf-empty"><ClipboardList size={30} /></div>}
        </section>
      </div>
    </Dialog>
  );
}

// ---- level ----
// The level medal in the HUD: the number inside a ring that fills with XP.
export function LevelChip({ xp }) {
  const info = levelInfo(xp);
  return (
    <span className="cf-level" style={{ "--p": info.share }} title={`${Math.floor(info.into)}/${info.need} XP`}>
      <span className="cf-level-in"><small>Lv</small><b>{info.level}</b></span>
    </span>
  );
}

const UNLOCK_LOOK = { oven: [CookingPot, "#c4703a"], orders: [ClipboardList, "#3f7fa8"] };
export function LevelUp({ up, style, onClose }) {
  return (
    <div className="cf-levelup" role="status" style={style} onClick={onClose}>
      <span className="cf-levelup-badge"><Star size={30} strokeWidth={2} /><b>{up.level}</b></span>
      <span className="cf-levelup-main">
        <b>레벨 업!</b>
        <span className="cf-levelup-row">
          <span className="cf-tag"><Gift size={13} />+{won(up.gift)}</span>
          <span className="cf-tag is-green"><TrendingUp size={13} />+{Math.round(LEVEL_BONUS * 100)}%</span>
          {up.unlocks.map((u) => {
            const [glyph, color] = u.kind === "recipe" ? RECIPE_LOOK[u.id] : UNLOCK_LOOK[u.kind];
            return <span key={u.name} className="cf-tag is-new" style={{ "--hue": color }}>{React.createElement(glyph, { size: 14 })}{u.name}</span>;
          })}
        </span>
      </span>
    </div>
  );
}

// ---- welcome back: what happened while you were away, and what is waiting ----
export function WelcomeDialog({ welcome, live, now, onOpen, onClose }) {
  const done = (live.ovens || []).filter((oven) => oven && oven.end <= now).length;
  const idle = ovenSlots(live) - (live.ovens || []).filter(Boolean).length;
  const orders = live.orders || [];
  const fillable = orders.filter((order) => canFill(live, order)).length;
  const back = (live.trips || []).filter((trip) => trip && trip.end <= now).length;
  const rows = [
    done > 0 && { id: "bakery", icon: Flame, color: "#d0613f", text: `오븐 ${done}개 완성`, go: "굽기" },
    idle > 0 && !done && { id: "bakery", icon: CookingPot, color: "#c4703a", text: `빈 오븐 ${idle}칸`, go: "굽기" },
    back > 0 && { id: "trips", icon: Luggage, color: "#3f8fb8", text: `탐험 ${back}팀 도착`, go: "탐험" },
    orders.length > 0 && { id: "bakery", icon: ClipboardList, color: "#3f7fa8", text: `주문 ${orders.length}건${fillable ? ` · 바로 ${fillable}` : ""}`, go: "배달" },
  ].filter(Boolean);
  return (
    <Dialog title="어서 와요" icon={Sparkles} onClose={onClose}>
      <div className="cf-welcome-money">
        <span className="cf-tag"><Timer size={14} />{clock(welcome.away).includes("시간") ? clock(welcome.away) : `${Math.max(1, Math.round(welcome.away / 60000))}분`}</span>
        {welcome.gained > 0 && <span className="cf-welcome-gain"><span className="cf-coin" aria-hidden="true">₩</span><b>+{won(welcome.gained)}</b></span>}
      </div>
      {rows.length > 0 && (
        <ul className="cf-missions">
          {rows.map((row) => (
            <li key={row.text} className="cf-mission">
              <Icon icon={row.icon} color={row.color} />
              <span className="cf-mission-main"><b>{row.text}</b></span>
              <button className="cf-claim is-ready" onClick={() => onOpen(row.id)}>{row.go}</button>
            </li>
          ))}
        </ul>
      )}
      <div className="cf-welcome-foot"><button className="cf-btn is-strong" onClick={onClose}><Check size={18} />좋아요</button></div>
    </Dialog>
  );
}
