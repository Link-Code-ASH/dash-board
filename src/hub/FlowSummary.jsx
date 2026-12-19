import React, { useEffect, useState } from "react";
import { Check, ChevronDown, Minus, Plus, RotateCcw } from "lucide-react";
import { useDashboardData } from "./context.jsx";
import { formatScore } from "../dashboard/model.js";
import "./flow-summary.css";
import { celebrate } from "./celebrate.js";

const signedScore = (score) => formatScore(score).replace(/^-/, "−");
const scoreTone = (score) => score > 0 ? "positive" : score < 0 ? "negative" : "neutral";

// `compact` (phones): one row; the Carry controls open from the Carry number.
export function FlowScore({ compact = false }) {
  const d = useDashboardData();
  const [carryOpen, setCarryOpen] = useState(false);
  useEffect(() => {
    if (!carryOpen) return undefined;
    const close = (event) => { if (!event.target.closest?.(".fs-carry-toggle, .fs-carry-tools")) setCarryOpen(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [carryOpen]);
  // Scores (total, plus, minus, carry), then the carry controls and the two routine checks.
  return (
    <section className={`flow-score-strip${compact ? " is-compact" : ""}${carryOpen ? " is-carry-open" : ""}`} aria-label="선택 날짜 점수">
      <div className="fs-row">
        <div className="fs-total">
          <span>Total</span>
          <strong className={`is-${scoreTone(d.scoreInfo.total)}`}>{signedScore(d.scoreInfo.total)}</strong>
        </div>
        <dl className="fs-split">
          <div><dt>Plus</dt><dd className="is-positive">{signedScore(d.scoreInfo.plus)}</dd></div>
          <div><dt>Minus</dt><dd className="is-negative">{signedScore(d.scoreInfo.minus)}</dd></div>
          <div><dt>Carry</dt><dd>{compact ? (
            <button type="button" className="fs-carry-toggle" aria-expanded={carryOpen} aria-label="Carry 조정 열기" onClick={() => setCarryOpen((value) => !value)}>
              {signedScore(d.scoreInfo.carry)}<ChevronDown size={13} aria-hidden="true" />
            </button>
          ) : signedScore(d.scoreInfo.carry)}</dd></div>
        </dl>
        <div className="fs-actions">
          <span className="fs-carry-tools" aria-label="Carry 조정">
            <span className="fs-tools-label" aria-hidden="true">Carry</span>
            <button type="button" aria-label="Carry 1 감소" title="Carry 1 감소" onClick={() => d.adjustCarry(-1)}>
              <Minus size={13} aria-hidden="true" />
            </button>
            <button type="button" aria-label="선택 날짜부터 Carry 초기화" title="Carry 초기화" onClick={d.resetCarry}>
              <RotateCcw size={12} aria-hidden="true" />
            </button>
            <button type="button" aria-label="Carry 1 증가" title="Carry 1 증가" onClick={() => d.adjustCarry(1)}>
              <Plus size={13} aria-hidden="true" />
            </button>
          </span>
          <div className="fs-checks">
            <label className={`fs-check is-attempt ${d.routineTried ? "is-checked" : ""}`} title="초록 체크">
              <input type="checkbox" checked={d.routineTried} onChange={(e) => { celebrate(e.target.closest("label"), { on: e.target.checked }); d.toggleRoutineAttempt(e); }} aria-label="선택 날짜 초록 체크" />
              <Check size={16} strokeWidth={3} aria-hidden="true" />
            </label>
            <label className={`fs-check is-penalty ${d.carryPenaltyMarked ? "is-checked" : ""}`} title="빨간 체크 (−2)">
              <input type="checkbox" checked={d.carryPenaltyMarked} onChange={(e) => { celebrate(e.target.closest("label"), { on: e.target.checked }); d.toggleCarryPenalty(e); }} aria-label="선택 날짜 빨간 체크, −2점" />
              <Check size={16} strokeWidth={3} aria-hidden="true" />
            </label>
          </div>
        </div>
      </div>
    </section>
  );
}
