import React from "react";
import {
  Backpack, Bike, Bird, ChefHat, Coins, Compass, Drum, Feather, Gem, Hourglass, Lock, Luggage, Mountain, Package, Plane, Shell, Shirt,
  Star, Sunrise, Tent, TreePalm, Flower2, Cherry, Coffee, Guitar, Volleyball, TrendingUp, Flame,
} from "lucide-react";
import { MANAGERS, SOUVENIR_BONUS, TEAM_LEVELS, TRIPS } from "./data.js";
import { hired, levelOf, managerCost, managerOn, teams, tripOf, tripPrize, won } from "./model.js";
import { Dialog, Icon } from "./Extras.jsx";

// Expeditions (teams sent to coffee regions) and the bakery managers. Numbers and icons, no sentences.

const TRIP_LOOK = {
  santos: [Volleyball, "#3f9a5a"], huila: [Mountain, "#c9a25a"], yirgacheffe: [Coffee, "#8a5a3c"],
  antigua: [Flame, "#d0613f"], nyeri: [Sunrise, "#e0a13a"], kona: [TreePalm, "#3f8fb8"],
};
const SOUVENIR_LOOK = {
  "santos:parrot": Bird, "santos:sack": Package, "santos:ball": Volleyball,
  "huila:orchid": Flower2, "huila:poncho": Shirt, "huila:mountain": Mountain,
  "yirgacheffe:jebena": Coffee, "yirgacheffe:drum": Drum, "yirgacheffe:cherry": Cherry,
  "antigua:volcano": Gem, "antigua:weave": Shirt, "antigua:quetzal": Feather,
  "nyeri:sunrise": Sunrise, "nyeri:tent": Tent, "nyeri:beads": Gem,
  "kona:shell": Shell, "kona:ukulele": Guitar, "kona:palm": TreePalm,
};
const TEAM_LOOK = [["#d98ba0", "토끼팀"], ["#8a5a3c", "곰팀"], ["#d98b5f", "고양이팀"]];
const clock = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s >= 3600) return `${Math.floor(s / 3600)}시간 ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}분`;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const tripTime = (min) => (min < 60 ? `${min}분` : min % 60 ? `${Math.floor(min / 60)}시간 ${min % 60}분` : `${min / 60}시간`);

export function TripsDialog({ live, now, onSend, onReturn, onClose }) {
  const level = levelOf(live);
  const open = teams(live);
  const trips = live.trips || [];
  const free = Array.from({ length: open }, (_, i) => i).find((i) => !trips[i]);
  const found = new Set(live.souvenirs || []);
  return (
    <Dialog title="탐험" icon={Compass} onClose={onClose} wide>
      <div className="cf-teams">
        {TEAM_LEVELS.map((need, slot) => {
          const [hue, name] = TEAM_LOOK[slot];
          if (slot >= open) return (
            <div key={slot} className="cf-team is-locked"><Lock size={20} strokeWidth={2.6} /><span className="cf-tag">Lv {need}</span></div>
          );
          const away = trips[slot];
          if (!away) return (
            <div key={slot} className="cf-team is-free">
              <Icon icon={Backpack} color={hue} size={44} />
              <b>{name}</b>
            </div>
          );
          const trip = tripOf(away.id);
          const [glyph, color] = TRIP_LOOK[trip.id];
          const left = away.end - now;
          const back = left <= 0;
          return (
            <button key={slot} className={`cf-team${back ? " is-back" : " is-away"}`} disabled={!back} onClick={(event) => onReturn(slot, event)}>
              <Icon icon={back ? glyph : Plane} color={back ? color : hue} size={44} done={back} />
              <b>{trip.name}</b>
              {back
                ? <span className="cf-claim is-ready"><Coins size={15} strokeWidth={2.6} />{won(away.prize)}</span>
                : <span className="cf-oven-bar"><i style={{ width: `${Math.round(100 * (1 - left / (away.end - away.start)))}%` }} /><span>{clock(left)}</span></span>}
            </button>
          );
        })}
      </div>
      <div className="cf-trips">
        {TRIPS.map((trip) => {
          const [glyph, color] = TRIP_LOOK[trip.id];
          const locked = level < trip.level;
          const can = !locked && free !== undefined;
          return (
            <button key={trip.id} className={`cf-trip${can ? " is-ready" : ""}${locked ? " is-locked" : ""}`} disabled={!can} onClick={(event) => onSend(free, trip.id, event)}>
              <Icon icon={glyph} color={color} size={44} locked={locked} />
              <span className="cf-trip-main">
                <b>{trip.name}</b>
                <span className="cf-trip-meta">
                  <span><Hourglass size={13} strokeWidth={2.6} />{tripTime(trip.min)}</span>
                  <span><Star size={13} strokeWidth={2.6} />{trip.xp}</span>
                </span>
                <span className="cf-souvenirs">
                  {trip.souvenirs.map(([sid, name]) => {
                    const key = `${trip.id}:${sid}`;
                    const Glyph = SOUVENIR_LOOK[key] || Gem;
                    const have = found.has(key);
                    return <i key={key} className={`cf-souvenir${have ? " is-found" : ""}`} title={have ? name : "?"} style={{ "--hue": color }}>{have ? <Glyph size={14} strokeWidth={2.6} /> : "?"}</i>;
                  })}
                </span>
              </span>
              {locked ? <span className="cf-tag">Lv {trip.level}</span> : <span className="cf-buy">{won(tripPrize(live, trip))}</span>}
            </button>
          );
        })}
      </div>
      <div className="cf-trips-foot">
        <span className="cf-tag is-green"><Luggage size={13} strokeWidth={2.6} />{found.size}/{TRIPS.length * 3}</span>
        <span className="cf-tag is-green"><TrendingUp size={13} strokeWidth={2.6} />+{Math.round(found.size * SOUVENIR_BONUS * 100)}%</span>
      </div>
    </Dialog>
  );
}

// A bakery manager at the top of its column: locked (level), hire (price), or a switch.
const MANAGER_LOOK = { baker: [ChefHat, "#c4703a"], courier: [Bike, "#3f7fa8"], seller: [Coins, "#c68f22"] };
export function ManagerChip({ id, live, onHire, onToggle }) {
  const m = MANAGERS.find((x) => x.id === id);
  const [glyph, color] = MANAGER_LOOK[id];
  const level = levelOf(live);
  const own = hired(live, id);
  const on = managerOn(live, id);
  const cost = managerCost(live, id);
  const can = !own && level >= m.level && live.cash >= cost;
  return (
    <div className={`cf-manager${on ? " is-on" : ""}${own ? "" : " is-off"}`} title={m.name}>
      <Icon icon={glyph} color={color} size={34} locked={!own && level < m.level} />
      <b>{m.label}</b>
      {own
        ? <button className={`cf-switch${on ? " is-on" : ""}`} role="switch" aria-checked={on} aria-label={m.label} onClick={() => onToggle(id)}><i /></button>
        : level < m.level
          ? <span className="cf-tag">Lv {m.level}</span>
          : <button className={`cf-hire${can ? " is-ready" : ""}`} disabled={!can} onClick={(event) => onHire(id, event)}>{won(cost)}</button>}
    </div>
  );
}
