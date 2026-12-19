import React, { useLayoutEffect, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Plus, StickyNote, Star } from "lucide-react";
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

export default function FlowMobile({ navigate, tasks, memo, markers }) {
  const [tab, setTab] = useState(readTab);
  const choose = (id) => {
    setTab(id);
    try { localStorage.setItem(tabStorageKey, id); } catch {}
  };
  // Memo: the memo box is sized so the page itself never scrolls; only the
  // memo text scrolls. Its height is 100dvh minus what sits above and below
  // it, so the phone's address bar coming and going doesn't break it.
  const root = useRef(null);
  useLayoutEffect(() => {
    const view = root.current;
    if (tab !== "memo" || !view) return undefined;
    const fit = () => {
      const box = view.querySelector(".hub-memo-columns");
      if (!box) return;
      view.style.setProperty("--fm-memo-box", "2000px");
      const rect = box.getBoundingClientRect();
      const top = rect.top + window.scrollY;
      const below = document.documentElement.scrollHeight - (rect.bottom + window.scrollY);
      view.style.setProperty("--fm-memo-box", `max(220px, calc(100dvh - ${Math.ceil(top + below) + 1}px))`);
    };
    fit();
    // Refit when the toolbar or title above the memo changes height.
    const watch = new ResizeObserver(() => fit());
    view.querySelectorAll(".hub-memo-toolbar, .hub-memo-group-heading, .fm-tabs").forEach((node) => watch.observe(node));
    return () => { watch.disconnect(); view.style.removeProperty("--fm-memo-box"); };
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
      {tab === "schedule" && <MobileSchedule navigate={navigate} markers={markers} />}
      {tab === "tasks" && tasks}
      {tab === "memo" && memo}
    </div>
  );
}

const koWeekday = ["일", "월", "화", "수", "목", "금", "토"];

function MobileSchedule({ navigate, markers }) {
  const d = useDashboardData();
  const today = todayKey();
  const date = d.selectedDate;
  const week = getWeekStart(date);
  const { actionError, external, itemsFor, open, perform } = useFlowItems(week, navigate);
  const flags = normalizeDateMarkers(d.data.dateMarkers).filter((marker) => marker.date);
  const items = itemsFor(date);
  const label = date === today ? "오늘" : `${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일 (${koWeekday[new Date(`${date}T12:00:00`).getDay()]})`;
  // Opens the Planner calendar on this day with a new, empty entry ready to type in.
  const addEvent = () => {
    try { sessionStorage.setItem(calendarAddKey, date); } catch {}
    navigate("routine", "calendar", date, { month: date.slice(0, 7) });
  };
  return (
    <section className="fm-schedule" aria-label="선택한 날 일정">
      <div className="fm-week">
        <button type="button" className="fm-week-step" aria-label="이전 주" title="이전 주" onClick={() => d.setSelectedDate(addDays(date, -7))}>
          <ChevronLeft size={18} />
        </button>
        <div className="fm-week-days">
          {weekDays.map((day, index) => {
            const key = addDays(week, index);
            const count = itemsFor(key).length;
            const flagged = flags.some((marker) => marker.date === key);
            return (
              <button
                type="button"
                key={key}
                className={`fm-day${key === today ? " is-today" : ""}${index === 0 ? " is-sun" : index === 6 ? " is-sat" : ""}`}
                aria-pressed={key === date}
                aria-label={`${key} 일정 ${count}개${flagged ? ", Date Marker" : ""}`}
                onClick={() => d.setSelectedDate(key)}
              >
                <small>{day.label}</small>
                <b>{Number(key.slice(8))}</b>
                <span className="fm-day-marks" aria-hidden="true">
                  {count > 0 && <i />}
                  {flagged && <Star size={9} fill="currentColor" strokeWidth={0} />}
                </span>
              </button>
            );
          })}
        </div>
        <button type="button" className="fm-week-step" aria-label="다음 주" title="다음 주" onClick={() => d.setSelectedDate(addDays(date, 7))}>
          <ChevronRight size={18} />
        </button>
      </div>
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
      {markers}
    </section>
  );
}
