// Time of day, weather and street events in the cafe's town.
// Everything here is worked out from the clock alone, so every device shows the same sky and nothing needs saving.
// A day in town lasts 24 real minutes (one game hour = one real minute).

export const GAME_DAY_MS = 24 * 60 * 1000;
const HOUR_MS = GAME_DAY_MS / 24;
const EPOCH = Date.UTC(2026, 0, 1);

// A small integer hash → 0..1, the same on every device.
function hash(n) {
  let x = (Math.floor(n) ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

export function gameTime(now = Date.now()) {
  const total = (now - EPOCH) / GAME_DAY_MS;
  const day = Math.floor(total);
  return { day, hour: (total - day) * 24 };
}

export const PHASES = [
  { id: "night", name: "밤", from: 0, to: 5 },
  { id: "dawn", name: "새벽", from: 5, to: 7 },
  { id: "morning", name: "아침", from: 7, to: 11 },
  { id: "day", name: "낮", from: 11, to: 17 },
  { id: "evening", name: "저녁", from: 17, to: 19.5 },
  { id: "night", name: "밤", from: 19.5, to: 24 },
];
export const phaseOf = (hour) => PHASES.find((p) => hour >= p.from && hour < p.to) || PHASES[0];

// Busy hours: hand-made coffee sells for more and more guests come in.
export const RUSHES = [
  { id: "commute", name: "출근 러시", from: 7.5, to: 9.5, x: 1.5, guests: 1.6 },
  { id: "lunch", name: "점심시간", from: 12, to: 13.5, x: 1.3, guests: 1.4 },
  { id: "homeward", name: "퇴근길", from: 18, to: 19.5, x: 1.3, guests: 1.3 },
];
export const rushOf = (hour) => RUSHES.find((r) => hour >= r.from && hour < r.to) || null;

// Weather changes every 6 game hours (6 real minutes). Snow only in the winter months.
export const WEATHERS = {
  clear: { id: "clear", name: "맑음", x: 1, guests: 1.15, stay: 1 },
  cloudy: { id: "cloudy", name: "흐림", x: 1, guests: 1, stay: 1.1 },
  rain: { id: "rain", name: "비", x: 1.2, guests: 0.85, stay: 1.5 },
  snow: { id: "snow", name: "눈", x: 1.3, guests: 0.9, stay: 1.4 },
};
const WEATHER_MS = HOUR_MS * 6;
export function weatherAt(now = Date.now()) {
  const block = Math.floor((now - EPOCH) / WEATHER_MS);
  const roll = hash(block * 7 + 3);
  const month = new Date(now).getMonth();
  const winter = month === 11 || month <= 1;
  if (roll < 0.5) return WEATHERS.clear;
  if (roll < 0.7) return WEATHERS.cloudy;
  if (roll < 0.88) return WEATHERS.rain;
  return winter ? WEATHERS.snow : WEATHERS.rain;
}

// Street events: three a day at set hours, each 1.5 game hours (90 real seconds).
// `goal` events ask for that many hand-made cups while they last and pay `rewardSec` seconds of sales;
// the others simply boost hand-made coffee (`x`) and bring more guests.
export const EVENTS = [
  { id: "busking", name: "버스킹 공연", x: 1.5, guests: 1.4 },
  { id: "group", name: "단체 손님", goal: 40, rewardSec: 600, guests: 1.8 },
  { id: "influencer", name: "인플루언서 방문", goal: 25, rewardSec: 900, guests: 1.2 },
  { id: "festival", name: "거리 축제", x: 2, guests: 1.6 },
  { id: "delivery", name: "배달 주문 폭주", goal: 60, rewardSec: 1200, guests: 1 },
];
const EVENT_SLOTS = [8, 10.5, 13.5, 15.5, 18, 20.5];
export const EVENT_HOURS = 1.5;
export const eventById = new Map(EVENTS.map((e) => [e.id, e]));

export function eventsOfDay(day) {
  const slots = EVENT_SLOTS.map((hour, i) => ({ hour, roll: hash(day * 31 + i) })).sort((a, b) => a.roll - b.roll).slice(0, 3);
  return slots.sort((a, b) => a.hour - b.hour).map((slot, i) => {
    const def = EVENTS[Math.floor(hash(day * 53 + slot.hour * 10) * EVENTS.length)];
    const start = EPOCH + day * GAME_DAY_MS + slot.hour * HOUR_MS;
    return { ...def, key: `${day}-${i}`, start, end: start + EVENT_HOURS * HOUR_MS };
  });
}
export function eventAt(now = Date.now()) {
  const { day } = gameTime(now);
  return eventsOfDay(day).find((e) => now >= e.start && now < e.end) || null;
}
export function nextEvent(now = Date.now()) {
  const { day } = gameTime(now);
  return [...eventsOfDay(day), ...eventsOfDay(day + 1)].find((e) => e.start > now) || null;
}

// Everything at once, with the combined effect on hand-made coffee (`x`), guests and how long they stay.
export function worldAt(now = Date.now()) {
  const { day, hour } = gameTime(now);
  const phase = phaseOf(hour);
  const rush = rushOf(hour);
  const weather = weatherAt(now);
  const event = eventAt(now);
  return {
    day, hour, phase, rush, weather, event,
    x: (rush?.x || 1) * weather.x * (event?.x || 1),
    guests: (rush?.guests || 1) * weather.guests * (event?.guests || 1) * (phase.id === "night" ? 0.6 : 1),
    stay: weather.stay,
  };
}

export function clockLabel(hour) {
  const h = Math.floor(hour), m = Math.floor((hour - h) * 60 / 10) * 10;
  const half = h < 12 ? "오전" : "오후";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${half} ${h12}:${String(m).padStart(2, "0")}`;
}
