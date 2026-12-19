import React, { useEffect, useRef, useState } from "react";
import {
  Plus,
  Trash2,
  CalendarDays,
  Star,
  ChevronRight,
  StickyNote,
  GripVertical,
  ArrowUp,
  ArrowDown,
  Columns2,
  X,
} from "lucide-react";
import { useDashboardData } from "../context.jsx";
import { MemoArea } from "../../dashboard/components.jsx";
import { TimePicker } from "../CalendarEventEditor.jsx";
import { MemoFormatToolbar } from "../../MemoEditor.jsx";
import { DateHeading, PanelToggle, RoutineTasks, usePanelOpen } from "./shared.jsx";
import { MEMO_COLUMN_MIN_WIDTH, formatDDay, memoBody, normalizeDateMarkers, normalizeMemoColumns } from "../../dashboard/model.js";
import ItemIconButton from "../ItemIconButton.jsx";
import { ScheduleIcon, navigationStrokeWidth } from "../icons.jsx";
import { FlowScore } from "../FlowSummary.jsx";
import FlowSchedule from "../FlowSchedule.jsx";
import FlowMobile from "../FlowMobile.jsx";

function MemoDesk() {
  const d = useDashboardData();
  const cards = d.data.memos.cards;
  const card =
    cards.find((item) => item.id === d.data.memos.activeMemoId) || cards[0];
  if (!card) return null;
  const body = memoBody(card);
  return (
    <section className="hub-memo-section" aria-label="메모">
      <div className="hub-memo-toolbar">
        <h2>
          <StickyNote size={18} />
          Memo
        </h2>
        <div className="hub-memo-tabs" aria-label="메모 묶음">
          {cards.map((item, index) => (
            <button
              key={item.id}
              draggable
              title={item.title}
              aria-label={`메모 묶음 ${index + 1}`}
              aria-pressed={item.id === card.id}
              onClick={() => d.setActiveMemo(item.id)}
              onDragStart={(event) =>
                event.dataTransfer.setData("text/memo-card", item.id)
              }
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                d.moveMemoCard(
                  event.dataTransfer.getData("text/memo-card"),
                  item.id,
                );
              }}
            >
              {String(index + 1).padStart(2, "0")}
            </button>
          ))}
          <button
            aria-label="메모 묶음 추가"
            title="메모 묶음 추가"
            onClick={d.addMemoCard}
          >
            <Plus size={18} />
          </button>
        </div>
        <MemoFormatToolbar />
        <button
          className="hub-memo-split"
          type="button"
          aria-label="세로로 단 나누기"
          title="세로로 단 나누기"
          disabled={(normalizeMemoColumns(d.data.memoColumns)[card.id]?.columns.length || 0) >= 3}
          onClick={() => d.addMemoColumn(card.id)}
        >
          <Columns2 size={17} />
        </button>
        <button
          className="hub-delete-memo"
          aria-label="메모 묶음 삭제"
          title="메모 묶음 삭제"
          disabled={cards.length <= 1}
          onClick={() => d.removeMemoCard(card.id)}
        >
          <Trash2 size={17} />
        </button>
      </div>
      <div className="hub-memo-group-heading">
        <ItemIconButton itemKey={`memo:${card.id}:title`} label="메모 묶음" />
        <input
          className="hub-memo-group-title"
          aria-label="메모 묶음 제목"
          value={card.title}
          onChange={(e) => d.updateMemoCard(card.id, "title", e.target.value)}
        />
      </div>
      <MemoColumns card={card} body={body} />
    </section>
  );
}

// The memo split into vertical columns. Column 1 is the card's body; each
// extra column has its own text. The bars between columns drag (or take the
// arrow keys) to change widths; phones stack the columns instead.
function MemoColumns({ card, body }) {
  const d = useDashboardData();
  const scope = d.account.user?.id || "local";
  const entry = normalizeMemoColumns(d.data.memoColumns)[card.id] || { columns: [], widths: [100] };
  const [preview, setPreview] = useState(null);
  // Phones show one column at a time; this is the one on screen.
  const [phoneColumn, setPhoneColumn] = useState(0);
  const widths = preview || entry.widths;
  const root = useRef(null);
  const split = entry.columns.length > 0;
  const columns = [
    { id: "body", text: body.text, marks: body.marks, update: d.updateMemoCard },
    ...entry.columns.map((column) => ({
      ...column,
      update: (cardId, _kind, value) => d.updateMemoColumn(cardId, column.id, value.text, value.marks),
    })),
  ];
  // Move the bar between column `index` and `index + 1` by `delta` percent.
  const shifted = (list, index, delta) => {
    const pair = list[index] + list[index + 1];
    const left = Math.min(pair - MEMO_COLUMN_MIN_WIDTH, Math.max(MEMO_COLUMN_MIN_WIDTH, list[index] + delta));
    const next = [...list];
    next[index] = Math.round(left * 10) / 10;
    next[index + 1] = Math.round((pair - left) * 10) / 10;
    return next;
  };
  const startResize = (event, index) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.preventDefault();
    const width = root.current?.getBoundingClientRect().width || 1;
    const startX = event.clientX;
    const startWidths = entry.widths;
    let latest = startWidths;
    const onMove = (e) => { latest = shifted(startWidths, index, ((e.clientX - startX) / width) * 100); setPreview(latest); };
    const stop = (commit) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      document.documentElement.classList.remove("is-col-resizing");
      setPreview(null);
      if (commit && latest !== startWidths) d.setMemoColumnWidths(card.id, latest);
    };
    const onUp = () => stop(true);
    const onCancel = () => stop(false);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    document.documentElement.classList.add("is-col-resizing");
  };
  const shownColumn = Math.min(phoneColumn, columns.length - 1);
  const tracks = widths.flatMap((width, index) => index ? ["10px", `minmax(0, ${width}fr)`] : [`minmax(0, ${width}fr)`]).join(" ");
  return (
    <div className={`hub-memo-columns${split ? " is-split" : ""}`} ref={root} style={{ "--memo-tracks": tracks }}>
      {split && d.effectiveDisplayMode === "mobile" && (
        <div className="hub-memo-column-pick" aria-label="보이는 단">
          {columns.map((column, index) => (
            <button key={column.id} type="button" aria-pressed={index === shownColumn} onClick={() => setPhoneColumn(index)}>
              {String(index + 1).padStart(2, "0")}
            </button>
          ))}
        </div>
      )}
      {columns.map((column, index) => (
        <React.Fragment key={column.id}>
          {index > 0 && (
            <div
              className="hub-memo-resizer"
              role="separator"
              aria-orientation="vertical"
              aria-label={`${index}번 단과 ${index + 1}번 단 사이 너비 조절`}
              aria-valuenow={Math.round(widths[index - 1])}
              tabIndex={0}
              title="끌어서 너비 조절 (두 번 누르면 같은 너비로)"
              onPointerDown={(e) => startResize(e, index - 1)}
              onDoubleClick={() => d.setMemoColumnWidths(card.id, [])}
              onKeyDown={(e) => {
                const step = e.key === "ArrowLeft" ? -2 : e.key === "ArrowRight" ? 2 : 0;
                if (!step) return;
                e.preventDefault();
                d.setMemoColumnWidths(card.id, shifted(entry.widths, index - 1, step));
              }}
            >
              <i aria-hidden="true" />
            </div>
          )}
          <div className={`hub-memo-cell hub-memo-single${index === shownColumn ? " is-phone-active" : ""}`} data-column={index + 1}>
            {split && (
              <div className="hub-memo-column-head">
                <span>{String(index + 1).padStart(2, "0")}</span>
                {index > 0 && (
                  <button
                    type="button"
                    aria-label={`${index + 1}번 단 없애기 (내용은 왼쪽 단 끝으로 옮겨져요)`}
                    title="단 없애기 · 내용은 왼쪽 단 끝으로 옮겨져요"
                    onClick={() => d.removeMemoColumn(card.id, column.id)}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            )}
            <MemoArea
              key={`${scope}:${card.id}:${column.id}`}
              cardId={card.id}
              draftScope={scope}
              field={column.id === "body" ? "body" : `column:${column.id}`}
              value={column.text}
              marks={column.marks}
              updateMemoCard={column.update}
            />
          </div>
        </React.Fragment>
      ))}
    </div>
  );
}

// Folded, Date Marker is one line of D-day chips; unfolded, the full editor.
const markerWeekdays = ["일", "월", "화", "수", "목", "금", "토"];

function markerDateLabel(date) {
  if (!date) return "";
  const [, month, day] = date.split("-").map(Number);
  return `${month}/${day} (${markerWeekdays[new Date(`${date}T12:00:00`).getDay()]})`;
}

function markerTone(dday) {
  if (dday === "D-Day") return "is-today";
  if (dday.startsWith("D-")) return "is-upcoming";
  if (dday.startsWith("D+")) return "is-past";
  return "is-empty";
}

const isFilledMarker = (marker) => Boolean(marker.text.trim() || marker.date || marker.time);

function DateMarkerEditor({ markers, onClose }) {
  const d = useDashboardData();
  const [editing, setEditing] = useState(-1);
  const [dragFrom, setDragFrom] = useState(-1);
  const [dragOver, setDragOver] = useState(-1);
  const [armed, setArmed] = useState(-1);
  const focusIndex = useRef(-1);
  const list = useRef(null);
  const rows = markers
    .map((marker, index) => ({ ...marker, index }))
    .filter((marker) => isFilledMarker(marker) || marker.index === editing);
  const filledCount = markers.filter(isFilledMarker).length;
  useEffect(() => {
    if (focusIndex.current < 0) return;
    list.current?.querySelector(`[data-marker="${focusIndex.current}"] .mk-text`)?.focus();
    focusIndex.current = -1;
  });
  const add = () => {
    const empty = markers.findIndex((marker) => !isFilledMarker(marker));
    if (empty < 0) return;
    let lastFilled = -1;
    markers.forEach((marker, index) => { if (isFilledMarker(marker)) lastFilled = index; });
    const target = empty < lastFilled ? lastFilled : empty;
    if (target !== empty) d.moveDateMarker(empty, target);
    focusIndex.current = target;
    setEditing(target);
  };
  const move = (from, to) => {
    if (to < 0 || to >= rows.length) return;
    const target = rows[to].index;
    d.moveDateMarker(from, target);
    if (editing === from) setEditing(target);
  };
  const endDrag = () => { setDragFrom(-1); setDragOver(-1); setArmed(-1); };
  return (
    <ol className="mk-list" ref={list}>
      {rows.map((marker, position) => {
        const dday = formatDDay(marker.date, d.selectedDate);
        const isEditing = editing === marker.index;
        return (
          <li
            key={marker.index}
            data-marker={marker.index}
            className={`mk-row${isEditing ? " is-editing" : ""}${dragFrom === marker.index ? " is-dragging" : ""}${dragOver === marker.index && dragFrom !== marker.index ? (dragFrom > marker.index ? " is-drop-before" : " is-drop-after") : ""}`}
            draggable={armed === marker.index}
            onDragStart={(event) => { setDragFrom(marker.index); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", String(marker.index)); }}
            onDragOver={(event) => { if (dragFrom < 0) return; event.preventDefault(); if (dragOver !== marker.index) setDragOver(marker.index); }}
            onDrop={(event) => { event.preventDefault(); if (dragFrom >= 0 && dragFrom !== marker.index) d.moveDateMarker(dragFrom, marker.index); endDrag(); }}
            onDragEnd={endDrag}
          >
            <span
              className="mk-grip"
              title="끌어서 순서 바꾸기"
              aria-hidden="true"
              onPointerDown={() => setArmed(marker.index)}
              onPointerUp={() => setArmed(-1)}
            >
              <GripVertical size={14} />
            </span>
            <span className={`mk-dday ${markerTone(dday)}`}>{marker.date ? dday : "D"}</span>
            <input
              className="mk-text"
              type="text"
              maxLength={36}
              placeholder="이름"
              aria-label={`Marker ${position + 1} 이름`}
              value={marker.text}
              onChange={(event) => d.updateDateMarker(marker.index, "text", event.target.value)}
            />
            <button
              type="button"
              className={`mk-when${marker.date ? "" : " is-empty"}`}
              aria-expanded={isEditing}
              title="날짜·시간 편집"
              onClick={() => setEditing(isEditing ? -1 : marker.index)}
            >
              {marker.date ? <span>{markerDateLabel(marker.date)}</span> : <span>날짜</span>}
              {marker.time && <small>{marker.time}</small>}
            </button>
            {isEditing && (
              <div className="mk-edit">
                <input
                  className="mk-date"
                  type="date"
                  aria-label={`Marker ${position + 1} 날짜`}
                  value={marker.date}
                  onClick={(event) => event.currentTarget.showPicker?.()}
                  onChange={(event) => d.updateDateMarker(marker.index, "date", event.target.value)}
                />
                <TimePicker
                  label={`Marker ${position + 1}`}
                  value={marker.time}
                  onChange={(time) => d.updateDateMarker(marker.index, "time", time)}
                />
                <span className="mk-edit-tools">
                  <button type="button" title="위로" aria-label="위로 옮기기" disabled={position === 0} onClick={() => move(marker.index, position - 1)}>
                    <ArrowUp size={14} />
                  </button>
                  <button type="button" title="아래로" aria-label="아래로 옮기기" disabled={position === rows.length - 1} onClick={() => move(marker.index, position + 1)}>
                    <ArrowDown size={14} />
                  </button>
                  <button type="button" className="is-danger" title="삭제" aria-label="Marker 삭제" onClick={() => { d.removeDateMarker(marker.index); setEditing(-1); }}>
                    <Trash2 size={14} />
                  </button>
                </span>
              </div>
            )}
          </li>
        );
      })}
      <li className="mk-foot">
        {filledCount < markers.length && (
          <button type="button" className="mk-add" onClick={add}>
            <Plus size={14} /> Marker 추가
          </button>
        )}
        <span className="mk-count">{filledCount}/{markers.length}</span>
        <button type="button" className="mk-done" onClick={onClose}>완료</button>
      </li>
    </ol>
  );
}

function DateMarkers() {
  const d = useDashboardData();
  const [open, toggle] = usePanelOpen("flow-markers", false);
  const markers = normalizeDateMarkers(d.data.dateMarkers);
  const filled = markers.filter((marker) => marker.text.trim() || marker.date);
  return (
    <section className={`flow-markers ${open ? "" : "is-collapsed"}`}>
      <div className="hub-section-title">
        <h2>
          <Star size={18} />
          Date Marker
        </h2>
        <PanelToggle open={open} onToggle={toggle} label="Date Marker" />
      </div>
      {open ? (
        <DateMarkerEditor markers={markers} onClose={toggle} />
      ) : (
        <ul className="flow-marker-chips">
          {filled.map((marker, index) => (
            <li key={index}>
              <span>{marker.text || "Marker"}</span>
              {marker.time && <small>{marker.time}</small>}
              {marker.date && <b>{formatDDay(marker.date, d.selectedDate)}</b>}
            </li>
          ))}
          {!filled.length && (
            <li className="is-empty">
              <button type="button" onClick={toggle}>
                <Plus size={14} /> 추가
              </button>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

export default function Flow({ route, navigate }) {
  const d = useDashboardData();
  useEffect(() => {
    if (route.section === "calendar")
      navigate("routine", "calendar", route.date, {
        week: route.week,
        month: route.month,
        replace: true,
      });
  }, [route.section, route.date, route.week, navigate]);
  // Phones: one job per screen (schedule, tasks or memo) instead of one long page.
  if (d.effectiveDisplayMode === "mobile")
    return (
      <div className="flow-view is-mobile-tabs">
        <DateHeading title="Flow" />
        <FlowMobile
          route={route}
          navigate={navigate}
          markers={<DateMarkers />}
          memo={<MemoDesk />}
          tasks={
            <section className="flow-routines fm-tasks" aria-label="Today's Tasks">
              <FlowScore compact />
              <RoutineTasks compact tabs />
            </section>
          }
        />
      </div>
    );
  return (
    <div className="flow-view">
      <DateHeading title="Flow" />
      <div className="flow-layout">
        <div className="flow-workspace">
          <section className="flow-schedule">
            <div className="hub-section-title">
              <h2>
                <CalendarDays size={18} />
                Schedule
              </h2>
              <button
                title="전체 달력"
                aria-label="전체 달력"
                onClick={() => navigate("routine", "calendar")}
              >
                <CalendarDays size={18} />
              </button>
            </div>
            <FlowSchedule route={route} navigate={navigate} />
          </section>
          <aside className="flow-support" aria-label="오늘 루틴과 보조 정보">
            <section className="flow-routines">
              <div className="hub-section-title">
                <h2>
                  <ScheduleIcon size={18} strokeWidth={navigationStrokeWidth} />
                  Today's Tasks
                </h2>
                <button
                  aria-label="Planner 열기"
                  title="Planner 열기"
                  onClick={() => navigate("routine")}
                >
                  <ChevronRight size={18} />
                </button>
              </div>
              <FlowScore />
              <RoutineTasks compact />
            </section>
            <DateMarkers />
          </aside>
        </div>
        <MemoDesk />
      </div>
    </div>
  );
}
