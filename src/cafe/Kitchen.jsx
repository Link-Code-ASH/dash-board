import React, { useState } from "react";
import {
  Bird, Cake, CakeSlice, Candy, Cat, Check, ChefHat, ClipboardList, Coins, Cookie, CookingPot, Croissant, Dessert, Dog, Donut,
  Flame, Gift, Hourglass, Lock, PawPrint, Rabbit, Sparkles, Squirrel, Star, Timer, TrendingUp, Turtle, Wheat, X,
} from "lucide-react";
import { LEVEL_BONUS, OVEN_LEVELS, RECIPES } from "./data.js";
import {
  boardSize, canFill, levelInfo, nextOrderIn, orderReward, ovenSlots, pieceValue, recipeOf, recipesOpen, stockValue, won,
} from "./model.js";
import { Dialog, Icon } from "./Extras.jsx";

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
const bakeTime = (sec) => (sec >= 3600 ? `${sec / 3600}시간` : sec >= 60 ? `${sec / 60}분` : `${sec}초`);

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

// ---- kitchen ----
export function KitchenDialog({ live, now, onBake, onCollect, onSell, onClose }) {
  const [picking, setPicking] = useState(null);
  const slots = ovenSlots(live);
  const open = recipesOpen(live);
  const level = levelInfo(live.xp).level;
  const stock = Object.entries(live.stock || {});
  const ready = (live.ovens || []).filter((oven) => oven && oven.end <= now).length;
  return (
    <Dialog title="주방" icon={ChefHat} onClose={onClose} wide>
      <div className="cf-ovens">
        {OVEN_LEVELS.slice(0, slots + 1).map((need, slot) => {
          if (slot >= slots) return (
            <div key={slot} className="cf-oven is-locked"><Lock size={22} strokeWidth={2.6} /><span className="cf-tag">Lv {need}</span></div>
          );
          const oven = (live.ovens || [])[slot];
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
              <Icon icon={glyph} color={color} size={50} done={done} />
              <b>{recipe.name}</b>
              {done
                ? <span className="cf-oven-take"><Sparkles size={15} strokeWidth={2.6} />×{recipe.yield}</span>
                : <span className="cf-oven-bar"><i style={{ width: `${Math.round(100 * (1 - left / (recipe.sec * 1000)))}%` }} /><span>{clock(left)}</span></span>}
            </button>
          );
        })}
      </div>
      {ready > 1 && <button className="cf-btn is-strong cf-take-all" onClick={(event) => onCollect(null, event)}><Sparkles size={17} />모두 꺼내기 ×{ready}</button>}

      {picking !== null && (
        <div className="cf-recipes">
          {RECIPES.map((recipe) => {
            const [glyph, color] = RECIPE_LOOK[recipe.id];
            const locked = level < recipe.level;
            return (
              <button key={recipe.id} className={`cf-recipe${locked ? " is-locked" : ""}`} disabled={locked}
                onClick={(event) => { onBake(picking, recipe.id, event); setPicking(null); }}>
                <Icon icon={glyph} color={color} size={44} locked={locked} />
                <b>{recipe.name}</b>
                {locked
                  ? <span className="cf-tag">Lv {recipe.level}</span>
                  : <span className="cf-recipe-meta"><span><Hourglass size={13} strokeWidth={2.6} />{bakeTime(recipe.sec)}</span><span>×{recipe.yield}</span></span>}
              </button>
            );
          })}
        </div>
      )}

      <div className="cf-shelf">
        <span className="cf-shelf-title"><Cake size={18} strokeWidth={2.6} />진열장</span>
        <div className="cf-shelf-row">
          {stock.length ? stock.map(([id, n]) => <Piece key={id} id={id} n={n} />) : <span className="cf-shelf-empty"><Cookie size={26} /></span>}
        </div>
        {stock.length > 0 && <button className="cf-btn" onClick={(event) => onSell(event)}><Coins size={17} />모두 팔기 +{won(stockValue(live))}</button>}
      </div>
      {open.length < RECIPES.length && <div className="cf-next-recipe"><Lock size={14} />{RECIPES[open.length].name} Lv {RECIPES[open.length].level}</div>}
    </Dialog>
  );
}

// ---- order board ----
export function OrdersDialog({ live, now, onDeliver, onSkip, onKitchen, onClose }) {
  const orders = live.orders || [];
  const wait = nextOrderIn(live, now);
  return (
    <Dialog title="주문 게시판" icon={ClipboardList} onClose={onClose} wide>
      <div className="cf-board-top">
        <span className="cf-tag is-green"><ClipboardList size={14} />{orders.length}/{boardSize(live)}</span>
        {wait !== null && <span className="cf-tag"><Timer size={14} />{clock(wait)}</span>}
        <button className="cf-btn cf-to-kitchen" onClick={onKitchen}><ChefHat size={17} />주방</button>
      </div>
      {orders.length ? (
        <ul className="cf-orders">
          {orders.map((order) => {
            const [glyph, color] = GUEST_LOOK[order.guest] || [PawPrint, "#8a5a3c"];
            const can = canFill(live, order);
            const { amount, xp } = orderReward(live, order);
            return (
              <li key={order.id} className={`cf-order${can ? " is-ready" : ""}`}>
                <button className="cf-order-skip" onClick={() => onSkip(order.id)} aria-label="다른 주문으로" title="다른 주문으로"><X size={14} strokeWidth={3} /></button>
                <span className="cf-order-who"><Icon icon={glyph} color={color} size={52} /><small>{GUEST_NAME[order.guest]}</small></span>
                <span className="cf-order-items">
                  {Object.entries(order.items).map(([id, n]) => <Piece key={id} id={id} n={n} have={(live.stock || {})[id] || 0} size={38} />)}
                </span>
                <button className={`cf-claim${can ? " is-ready" : ""}`} disabled={!can} onClick={(event) => onDeliver(order.id, event)}>
                  <span className="cf-order-prize"><span><Gift size={15} strokeWidth={2.6} />{won(amount)}</span><small><Star size={12} strokeWidth={2.6} />{xp}</small></span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : <div className="cf-empty"><ClipboardList size={30} /></div>}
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
  const rows = [
    done > 0 && { id: "kitchen", icon: Flame, color: "#d0613f", text: `오븐 ${done}개 완성`, go: "주방" },
    idle > 0 && !done && { id: "kitchen", icon: CookingPot, color: "#c4703a", text: `빈 오븐 ${idle}칸`, go: "주방" },
    orders.length > 0 && { id: "orders", icon: ClipboardList, color: "#3f7fa8", text: `주문 ${orders.length}건${fillable ? ` · 바로 ${fillable}` : ""}`, go: "주문" },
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
