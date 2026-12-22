"use client";

import { useEffect, useMemo, useState } from "react";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

export function toDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default function DiaryCalendar({
  selectedDateKey,
  entries,
  onSelectDate,
}) {
  const [today, setToday] = useState(null);
  const [viewYear, setViewYear] = useState(null);
  const [viewMonth, setViewMonth] = useState(null);

  // Next.js 16 프리렌더 에러 방지: 클라이언트 마운트 후 날짜 계산
  useEffect(() => {
    const now = new Date();
    setToday(now);
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
  }, []);

  const todayKey = today ? toDateKey(today) : "";

  const monthCount = useMemo(() => {
    if (viewYear === null || viewMonth === null) return 0;
    const prefix = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-`;
    return Object.keys(entries).filter((k) => k.startsWith(prefix)).length;
  }, [entries, viewYear, viewMonth]);

  const streak = useMemo(() => {
    if (!today) return 0;
    let count = 0;
    const cursor = new Date(today);
    if (!entries[toDateKey(cursor)]) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while (entries[toDateKey(cursor)]) {
      count += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return count;
  }, [entries, today]);

  const cells = useMemo(() => {
    if (viewYear === null || viewMonth === null) return [];
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const list = [];

    for (let i = 0; i < firstDay; i += 1) {
      list.push(null);
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const dateKey = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      list.push({ day, dateKey });
    }
    return list;
  }, [viewYear, viewMonth]);

  const moveMonth = (delta) => {
    if (viewYear === null || viewMonth === null) return;
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const goToday = () => {
    if (!today) return;
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    onSelectDate(todayKey);
  };

  if (viewYear === null || viewMonth === null) {
    return (
      <aside className="sheet calendar-sheet">
        <div className="sk-box" style={{ height: 320 }} />
      </aside>
    );
  }

  return (
    <aside className="sheet calendar-sheet">
      <div className="cal-header">
        <div>
          <h2 className="cal-title">
            {viewYear}년 {viewMonth + 1}월
          </h2>
          <p className="cal-sub">이번 달 {monthCount}편 작성</p>
        </div>
        <div className="cal-nav">
          <button
            type="button"
            className="cal-icon-btn"
            onClick={() => moveMonth(-1)}
            aria-label="이전 달"
          >
            ‹
          </button>
          <button type="button" className="cal-today-btn" onClick={goToday}>
            오늘
          </button>
          <button
            type="button"
            className="cal-icon-btn"
            onClick={() => moveMonth(1)}
            aria-label="다음 달"
          >
            ›
          </button>
        </div>
      </div>

      <div className="cal-weekdays">
        {WEEKDAYS.map((w, idx) => (
          <span key={w} className={idx === 0 ? "sun" : idx === 6 ? "sat" : ""}>
            {w}
          </span>
        ))}
      </div>

      <div className="cal-grid">
        {cells.map((cell, idx) => {
          if (!cell)
            return <div key={`empty-${idx}`} className="cal-cell empty" />;
          const hasEntry = Boolean(entries[cell.dateKey]);
          const isSelected = cell.dateKey === selectedDateKey;
          const isToday = cell.dateKey === todayKey;

          return (
            <button
              key={cell.dateKey}
              type="button"
              onClick={() => onSelectDate(cell.dateKey)}
              className={[
                "cal-cell",
                hasEntry ? "has-entry" : "",
                isSelected ? "selected" : "",
                isToday ? "today" : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <span className="cal-day">{cell.day}</span>
              {hasEntry && <span className="cal-dot" />}
            </button>
          );
        })}
      </div>

      <div className="cal-stats">
        <div className="stat-item">
          <span className="stat-label">연속 작성</span>
          <strong className="stat-value">{streak}일</strong>
        </div>
        <div className="stat-divider" />
        <div className="stat-item">
          <span className="stat-label">누적 일기</span>
          <strong className="stat-value">
            {Object.keys(entries).length}편
          </strong>
        </div>
      </div>
    </aside>
  );
}
