"use client";

import { useEffect, useState, useCallback } from "react";
import { wakeFetch } from "@/lib/serverWake.mjs";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";

function getAuthHeaders(extra = {}) {
  if (typeof window === "undefined") return extra;
  const token = localStorage.getItem("aiary_token");
  return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
}

export default function WeeklyReport({
  onGoReview,
  onGoDiary,
  isLoggedIn = false,
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchReport = useCallback(async () => {
    const token =
      typeof window !== "undefined"
        ? localStorage.getItem("aiary_token")
        : null;

    if (!isLoggedIn || !token) {
      setData(null);
      setError("");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    try {
      const res = await wakeFetch(`${API_BASE}/api/report/weekly`, {
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error("주간 리포트를 불러오지 못했습니다.");
      setData(await res.json());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [isLoggedIn]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  if (!isLoggedIn) {
    return (
      <section className="journal-column">
        <div className="page-head">
          <h1 className="journal-title-static">주간 리포트</h1>
        </div>
        <div className="review-empty">
          <div className="review-done-title">로그인이 필요한 기능이에요</div>
          <p className="review-done-sub">
            왼쪽 아래 Google로 로그인하면 최근 7일의 영어 DNA 리포트를 확인할 수
            있어요.
          </p>
        </div>
      </section>
    );
  }

  if (loading) {
    return (
      <section className="journal-column">
        <div className="page-head">
          <h1 className="journal-title-static">주간 리포트</h1>
        </div>
        <div className="empty-open">최근 7일 기록을 분석하는 중…</div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="journal-column">
        <div className="page-head">
          <h1 className="journal-title-static">주간 리포트</h1>
        </div>
        <div className="empty-open">
          <p className="review-error">{error}</p>
          <button type="button" className="outline-btn" onClick={fetchReport}>
            다시 시도
          </button>
        </div>
      </section>
    );
  }

  const totalCorr = data?.totalCorrections || 0;
  const grammarPct =
    totalCorr > 0 ? Math.round((data.grammarCount / totalCorr) * 100) : 0;
  const exprPct = totalCorr > 0 ? 100 - grammarPct : 0;

  return (
    <section className="journal-column">
      <div className="report-page-head">
        <div>
          <h1 className="journal-title-static">주간 영어 DNA</h1>
          <p className="page-sub">
            {data.range.startKey} ~ {data.range.endKey} (최근 7일 기준)
          </p>
        </div>
        <button
          type="button"
          className="outline-btn mini"
          onClick={fetchReport}
        >
          새로고침
        </button>
      </div>

      {/* 상단 요약 KPI 4개 */}
      <div className="dna-kpi-grid">
        <div className="dna-kpi-card">
          <span className="dna-kpi-label">작성한 일기</span>
          <strong className="dna-kpi-value">{data.diaryCount}편</strong>
        </div>
        <div className="dna-kpi-card">
          <span className="dna-kpi-label">총 작성 단어</span>
          <strong className="dna-kpi-value">{data.totalWords}개</strong>
        </div>
        <div className="dna-kpi-card">
          <span className="dna-kpi-label">교정 포인트</span>
          <strong className="dna-kpi-value">{totalCorr}건</strong>
        </div>
        <div className="dna-kpi-card">
          <span className="dna-kpi-label">복습한 표현</span>
          <strong className="dna-kpi-value">
            {data.vocabReviewed} / {data.vocabTotal}
          </strong>
        </div>
      </div>

      {data.diaryCount === 0 ? (
        <div className="empty-open">
          <p>최근 7일 동안 작성한 일기가 아직 없어요.</p>
          <button type="button" className="forest-btn" onClick={onGoDiary}>
            오늘 일기 쓰러 가기
          </button>
        </div>
      ) : (
        <>
          {/* 문법 교정 vs 표현 다듬기 비율 바 */}
          <div className="dna-panel">
            <div className="dna-panel-head">
              <h2 className="dna-panel-title">문법 교정 vs 표현 다듬기</h2>
              <span className="dna-panel-meta">
                문법 {data.grammarCount} ({grammarPct}%) · 표현{" "}
                {data.expressionCount} ({exprPct}%)
              </span>
            </div>
            <div className="dna-ratio-bar">
              {grammarPct > 0 && (
                <div
                  className="dna-ratio-fill grammar"
                  style={{ width: `${grammarPct}%` }}
                />
              )}
              {exprPct > 0 && (
                <div
                  className="dna-ratio-fill expr"
                  style={{ width: `${exprPct}%` }}
                />
              )}
            </div>
            <p className="dna-ratio-hint">
              {data.grammarCount >= data.expressionCount
                ? "이번 주는 시제·관사 같은 기본 문법 교정이 많았어요. 아래 오답노트를 한 번만 훑어보세요."
                : "문법은 안정적이에요! 원어민다운 표현 다듬기 비중이 높게 나왔어요."}
            </p>
          </div>

          {/* 자주 등장한 문법 패턴 */}
          {data.topPatterns?.length > 0 && (
            <div className="dna-panel">
              <h2 className="dna-panel-title">
                자주 잡힌 패턴 TOP {data.topPatterns.length}
              </h2>
              <div className="dna-pattern-list">
                {data.topPatterns.map((p) => (
                  <span key={p.tag} className="sage-tag dna-pattern-chip">
                    #{p.tag} <strong>{p.count}</strong>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* 이번 주 문법 오답노트 */}
          <div className="dna-panel">
            <h2 className="dna-panel-title">
              이번 주 핵심 문법 오답노트{" "}
              <span>{data.grammarMistakes.length}</span>
            </h2>
            {data.grammarMistakes.length === 0 ? (
              <p className="dna-empty-sub">
                이번 주에는 문법 교정이 없었어요. 아주 훌륭해요!
              </p>
            ) : (
              <div className="dna-mistake-list">
                {data.grammarMistakes.map((m, idx) => (
                  <article key={idx} className="dna-mistake-item">
                    <div className="dna-mistake-meta">
                      <span className="edit-type-badge grammar">문법 교정</span>
                      <span className="dna-mistake-date">{m.dateKey}</span>
                    </div>
                    <p className="edit-before">{m.originalSentence}</p>
                    <p className="edit-after">{m.correctedSentence}</p>
                    <p className="edit-reason">{m.reason}</p>
                  </article>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* 복습 유도 배너 */}
      {data.dueNowCount > 0 && (
        <div className="dna-cta-banner">
          <div>
            <strong>지금 복습할 표현 {data.dueNowCount}개</strong>
            <p>망각곡선 타이밍이 돌아온 표현들을 바로 복습해 보세요.</p>
          </div>
          <button type="button" className="forest-btn" onClick={onGoReview}>
            오늘의 복습 →
          </button>
        </div>
      )}
    </section>
  );
}
