import React, { useLayoutEffect, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Plus, RotateCcw, StickyNote, Star } from "lucide-react";
import { addDays, getWeekStart, normalizeDateMarkers, weekDays } from "../dashboard/model.js";
import { useDashboardData } from "./context.jsx";
import { todayKey } from "./routing.js";
import { ScheduleIcon, navigationStrokeWidth } from "./icons.jsx";
import { FlowEvent, useFlowItems } from "./FlowSchedule.jsx";
import { calendarAddKey } from "./views/Calendar.jsx";
import "./flow-mobile.css";

// Phones show Flow one job at a time: the day's schedule, today's tasks, or
// the memo. Which tab was open is a per-device view preference, so it stays
// in localStorage and never touches the synced dashboard data.
const tabStorageKey = "hub-flow-mobile-tab-v1";
const tabs = [
  { id: "schedule", label: "Schedule", Icon: CalendarDays },
  { id: "tasks", label: "Tasks", Icon: ScheduleIcon },
  { id: "memo", label: "Memo", Icon: StickyNote },
];

function readTab() {
  try {
    const saved = localStorage.getItem(tabStorageKey);
    return tabs.some((tab) => tab.id === saved) ? saved : "schedule";
  } catch {
    return "schedule";
  }
}

export default function FlowMobile({ route, navigate, tasks, memo, markers }) {
  const [tab, setTab] = useState(readTab);
  const choose = (id) => {
    setTab(id);
    try { localStorage.setItem(tabStorageKey, id); } catch {}
  };
  // Memo and Schedule: the memo box (or the chosen day's list) is sized so
  // the page itself never scrolls; only the text inside it does. Its height
  // is 100dvh minus what sits above and below it, so the phone's address bar
  // coming and going doesn't break it.
  const root = useRef(null);
  useLayoutEffect(() => {
    const view = root.current;
    const target = {
      memo: { box: ".hub-memo-columns", name: "--fm-memo-box", min: 220, watch: ".hub-memo-toolbar, .hub-memo-group-heading, .fm-tabs" },
      schedule: { box: ".fm-day-panel", name: "--fm-day-box", min: 150, watch: ".fm-fortnight, .flow-markers, .fm-tabs" },
    }[tab];
    if (!target || !view) return undefined;
    const fit = () => {
      const box = view.querySelector(target.box);
      if (!box) return;
      view.style.setProperty(target.name, "2000px");
      const rect = box.getBoundingClientRect();
      const top = rect.top + window.scrollY;
      const below = document.documentElement.scrollHeight - (rect.bottom + window.scrollY);
      view.style.setProperty(target.name, `max(${target.min}px, calc(100dvh - ${Math.ceil(top + below) + 1}px))`);
    };
    fit();
    // Refit when something above the box changes height.
    const watch = new ResizeObserver(() => fit());
    view.querySelectorAll(target.watch).forEach((node) => watch.observe(node));
    return () => { watch.disconnect(); view.style.removeProperty(target.name); };
  }, [tab]);
  // Tasks: rows shrink (46px down to 36px) so the open group fits the screen
  // without scrolling; only a very long group still scrolls.
  useLayoutEffect(() => {
    const view = root.current;
    if (tab !== "tasks" || !view) return undefined;
    let frame = 0;
    const fit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const list = view.querySelector(".fm-tasks .hub-task-groups");
        const rows = view.querySelectorAll(".fm-tasks .hub-task").length;
        if (!list || !rows) return;
        view.style.setProperty("--fm-row", "46px");
        const rect = list.getBoundingClientRect();
        const top = rect.top + window.scrollY;
        const below = document.documentElement.scrollHeight - (rect.bottom + window.scrollY);
        const rest = rect.height - rows * 46;
        const row = Math.floor((window.innerHeight - top - below - rest - 1) / rows);
        view.style.setProperty("--fm-row", `${Math.max(36, Math.min(46, row))}px`);
      });
    };
    fit();
    const watch = new MutationObserver(fit);
    watch.observe(view.querySelector(".fm-tasks") || view, { childList: true, subtree: true });
    window.addEventListener("resize", fit);
    return () => { cancelAnimationFrame(frame); watch.disconnect(); window.removeEventListener("resize", fit); view.style.removeProperty("--fm-row"); };
  }, [tab]);
  return (
    <div className={`fm-view is-${tab}`} ref={root}>
      <nav className="hub-segments fm-tabs" aria-label="Flow 보기">
        {tabs.map(({ id, label, Icon }) => (
          <button key={id} type="button" aria-current={tab === id ? "page" : undefined} onClick={() => choose(id)}>
            <Icon size={18} strokeWidth={navigationStrokeWidth} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </nav>
      {tab === "schedule" && <MobileSchedule route={route} navigate={navigate} markers={markers} />}
      {tab === "tasks" && tasks}
      {tab === "memo" && memo}
    </div>
  );
}

const koWeekday = ["일", "월", "화", "수", "목", "금", "토"];

function MobileSchedule({ route, navigate, markers }) {
  const d = useDashboardData();
  const today = todayKey();
  const date = d.selectedDate;
  // Two weeks from route.week, the same range as the computer's Schedule.
  const week = route.week || getWeekStart(date);
  const currentWeek = getWeekStart(today);
  const { actionError, external, itemsFor, open, perform } = useFlowItems(week, navigate);
  const flags = normalizeDateMarkers(d.data.dateMarkers).filter((marker) => marker.date);
  const items = itemsFor(date);
  const label = date === today ? "오늘" : `${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일 (${koWeekday[new Date(`${date}T12:00:00`).getDay()]})`;
  const pick = (key) => navigate("flow", "today", key, { week });
  const move = (direction) => navigate("flow", "today", addDays(date, direction * 7), { week: addDays(week, direction * 7) });
  const end = addDays(week, 13);
  const range = `${Number(week.slice(5, 7))}월 ${Number(week.slice(8))}일 – ${week.slice(5, 7) === end.slice(5, 7) ? "" : `${Number(end.slice(5, 7))}월 `}${Number(end.slice(8))}일`;
  // Opens the Planner calendar on this day with a new, empty entry ready to type in.
  const addEvent = () => {
    try { sessionStorage.setItem(calendarAddKey, date); } catch {}
    navigate("routine", "calendar", date, { month: date.slice(0, 7) });
  };
  return (
    <section className="fm-schedule" aria-label="2주 일정">
      <div className="fm-fortnight">
        <header className="fm-range">
          <strong>{range}</strong>
          <span>
            {week !== currentWeek && (
              <button type="button" className="fm-range-back" onClick={() => navigate("flow", "today", today, { week: currentWeek })}>
                <RotateCcw size={13} /> 이번 주
              </button>
            )}
            <button type="button" className="fm-week-step" aria-label="이전 주" title="이전 주" onClick={() => move(-1)}>
              <ChevronLeft size={18} />
            </button>
            <button type="button" className="fm-week-step" aria-label="다음 주" title="다음 주" onClick={() => move(1)}>
              <ChevronRight size={18} />
            </button>
          </span>
        </header>
        <div className="fm-weekdays" aria-hidden="true">
          {weekDays.map((day, index) => <span key={day.key} className={index === 0 ? "is-sun" : index === 6 ? "is-sat" : ""}>{day.label}</span>)}
        </div>
        {[0, 1].map((row) => (
          <div className="fm-grid-row" key={row}>
            {weekDays.map((day, column) => {
              const key = addDays(week, row * 7 + column);
              const dayItems = itemsFor(key);
              const flagged = flags.some((marker) => marker.date === key);
              return (
                <button
                  type="button"
                  key={key}
                  className={`fm-cell${key === today ? " is-today" : ""}${column === 0 ? " is-sun" : column === 6 ? " is-sat" : ""}`}
                  aria-pressed={key === date}
                  aria-label={`${key} 일정 ${dayItems.length}개${flagged ? ", Date Marker" : ""}`}
                  onClick={() => pick(key)}
                >
                  <span className="fm-cell-head">
                    <b>{Number(key.slice(8))}</b>
                    {flagged && <Star size={10} fill="currentColor" strokeWidth={0} aria-hidden="true" />}
                  </span>
                  {dayItems.slice(0, dayItems.length > 2 ? 1 : 2).map((item) => (
                    <span className="fm-chip" data-source={item.source?.id || "calendar"} key={`${item.source?.id || "calendar"}:${item.id}`}>
                      {item.source ? item.displayTitle || item.title : item.text}
                    </span>
                  ))}
                  {dayItems.length > 2 && <span className="fm-more">+{dayItems.length - 1}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {markers}
      <div className="fm-day-panel">
        <header>
          <h2>{label}<span>{items.length}</span></h2>
          <button type="button" className="fm-add" onClick={addEvent}>
            <Plus size={15} /> 일정 추가
          </button>
        </header>
        {items.length ? (
          <div className="fm-events">
            {items.map((item) => <FlowEvent key={`${item.source?.id || "calendar"}:${item.id}`} item={item} open={open} perform={perform} />)}
          </div>
        ) : (
          <button type="button" className="fm-empty" onClick={addEvent}>
            일정 없음
          </button>
        )}
        {(external.error || actionError) && <p className="flow-desk-warning" role="status">{actionError || external.error}</p>}
      </div>
    </section>
  );
}
