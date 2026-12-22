"use client";

import { useEffect, useState, useCallback } from "react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";

const RATINGS = [
  { value: 1, label: "다시", cls: "again" },
  { value: 2, label: "어려움", cls: "hard" },
  { value: 3, label: "알맞음", cls: "good" },
  { value: 4, label: "쉬움", cls: "easy" },
];

export default function VocabReview({ onCountChange }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAnswer, setShowAnswer] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const fetchDue = useCallback(async () => {
    setLoading(true);
    setError("");
    setShowAnswer(false);
    try {
      const res = await fetch(`${API_BASE}/api/vocab/due`);
      if (!res.ok) throw new Error("복습 카드를 불러오지 못했습니다.");
      const data = await res.json();
      const list = Array.isArray(data.items) ? data.items : [];
      setItems(list);
      onCountChange?.(list.length);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [onCountChange]);

  useEffect(() => {
    fetchDue();
  }, [fetchDue]);

  const current = items[0] || null;

  const handleReveal = async () => {
    if (!current) return;
    setShowAnswer(true);

    // 한국어 뜻이 비어 있는 오래된 카드면 즉석 번역 후 DB에도 저장
    if (!current.meaningKo) {
      setTranslating(true);
      try {
        const res = await fetch(`${API_BASE}/api/vocab/translate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ phrase: current.phrase }),
        });
        if (res.ok) {
          const data = await res.json();
          const meaningKo = data.meaningKo || "";
          if (meaningKo) {
            setItems((prev) =>
              prev.map((it, idx) => (idx === 0 ? { ...it, meaningKo } : it)),
            );
            fetch(`${API_BASE}/api/vocab/meaning`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ phrase: current.phrase, meaningKo }),
            }).catch(() => {});
          }
        }
      } finally {
        setTranslating(false);
      }
    }
  };

  const handleRate = async (rating) => {
    if (!current || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/api/vocab/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phrase: current.phrase, rating }),
      });
      if (!res.ok) throw new Error("복습 결과 저장에 실패했습니다.");
      const data = await res.json();

      setNotice(`다음 복습 예정: ${data.nextLabel} 후`);
      setTimeout(() => setNotice(""), 2400);

      const nextList = items.slice(1);
      setItems(nextList);
      setShowAnswer(false);
      onCountChange?.(data.remainingDue ?? nextList.length);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="review-empty">복습 카드를 불러오는 중…</div>;
  }

  if (error) {
    return (
      <div className="review-empty">
        <p className="review-error">{error}</p>
        <button type="button" className="outline-btn" onClick={fetchDue}>
          다시 시도
        </button>
      </div>
    );
  }

  if (!current) {
    return (
      <div className="review-empty">
        <div className="review-done-title">오늘 복습을 모두 마쳤어요!</div>
        <p className="review-done-sub">
          다음 복습 타이밍이 되면 이 탭에 자동으로 다시 올라옵니다.
        </p>
        {notice && <div className="review-toast">{notice}</div>}
        <button type="button" className="outline-btn" onClick={fetchDue}>
          다시 확인하기
        </button>
      </div>
    );
  }

  return (
    <div className="review-wrap">
      <div className="review-meta-row">
        <span>
          남은 복습 카드 <strong>{items.length}</strong>장
        </span>
        {notice && <span className="review-toast">{notice}</span>}
      </div>

      <div className="review-card">
        <div className="review-card-eyebrow">기억나는지 떠올려 보세요</div>
        <div className="review-phrase">{current.phrase}</div>
        {current.source && (
          <div className="review-source">출처 · {current.source}</div>
        )}

        <div className="review-answer-area">
          {!showAnswer ? (
            <button type="button" className="forest-btn" onClick={handleReveal}>
              정답(한국어 뜻) 보기
            </button>
          ) : (
            <div className="review-meaning">
              {translating
                ? "뜻 불러오는 중…"
                : current.meaningKo || "등록된 뜻이 없습니다."}
            </div>
          )}
        </div>
      </div>

      {showAnswer && (
        <div className="review-rating-grid">
          {RATINGS.map((r) => (
            <button
              key={r.value}
              type="button"
              className={`review-rate-btn ${r.cls}`}
              disabled={submitting}
              onClick={() => handleRate(r.value)}
            >
              <span className="rate-label">{r.label}</span>
              <span className="rate-interval">
                {current.intervals?.[r.value] || ""}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
