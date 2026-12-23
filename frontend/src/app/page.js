"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import "./landing.css";

const PREVIEW_TONES = {
  casual: {
    label: "일상 구어체",
    text: "I grabbed an iced americano even though it was freezing outside, and somehow that tiny win turned my whole day around.",
  },
  professional: {
    label: "비즈니스",
    text: "Despite the cold weather, I took a brief break at a quiet café and resolved a persistent issue that had delayed my project for three days.",
  },
  native: {
    label: "고급 이디엄",
    text: "Braving the biting cold, I ducked into a quiet café and finally cracked a stubborn bug that had been driving me up the wall for days.",
  },
};

const FLOW_STEPS = [
  {
    num: "01",
    title: "영어 일기 작성",
    desc: "부담 없이 오늘 있었던 일을 영어로 적어보세요. 달력에 하루의 기록과 연속 작성 일이 쌓입니다.",
  },
  {
    num: "02",
    title: "문법 · 표현 구분 첨삭",
    desc: "틀린 문법은 붉은 배지로, 더 자연스러운 표현 다듬기는 노란 배지로 분리해 3톤 리라이팅과 함께 보여줍니다.",
  },
  {
    num: "03",
    title: "ts-fsrs 간격 반복 복습",
    desc: "마음에 드는 표현을 단어장에 담으면 망각곡선 알고리즘이 최적의 복습 타이밍에 카드로 다시 꺼내줍니다.",
  },
  {
    num: "04",
    title: "주간 영어 DNA 리포트",
    desc: "최근 7일의 문법 vs 표현 비율과 핵심 오답노트를 한눈에 집계해 내 약점을 바로 점검합니다.",
  },
];

const FEATURES = [
  {
    badge: "첨삭",
    title: "문법 교정과 표현 다듬기 분리",
    desc: "실제로 틀린 문법과 원어민다운 뉘앙스 개선을 구분해 꼭 고쳐야 할 포인트만 빠르게 익힙니다.",
  },
  {
    badge: "리라이팅",
    title: "3톤 변환 · 적용 · 되돌리기",
    desc: "일상 구어체·비즈니스·고급 이디엄 버전을 비교하고, 한 문장씩 또는 전체로 적용한 뒤 언제든 되돌립니다.",
  },
  {
    badge: "복습",
    title: "ts-fsrs 기반 플래시카드",
    desc: "다시·어려움·알맞음·쉬움 4단계 평가만으로 다음 복습 간격이 자동 계산되며 한국어 뜻은 DB에 캐시됩니다.",
  },
  {
    badge: "분석",
    title: "주간 영어 DNA 리포트",
    desc: "추가 AI 호출 비용 없이 최근 7일의 작성량·교정 비율·핵심 문법 오답노트를 즉시 집계합니다.",
  },
  {
    badge: "커뮤니티",
    title: "모두의 일기 표현 줍기",
    desc: "공개로 설정된 일기 피드를 둘러보며 다른 학습자의 자연스러운 표현을 내 단어장으로 담아옵니다.",
  },
  {
    badge: "계정",
    title: "Google 로그인 & 영구 저장",
    desc: "Google ID 토큰 검증과 JWT 인증으로 계정별 일기·단어장·복습 기록을 MongoDB에 안전하게 분리 저장합니다.",
  },
];

export default function LandingPage() {
  const [tone, setTone] = useState("casual");
  const [activeStep, setActiveStep] = useState(0);
  const [hoveredStep, setHoveredStep] = useState(null);

  useEffect(() => {
    if (hoveredStep !== null) return;
    const timer = setInterval(() => {
      setActiveStep((prev) => (prev + 1) % FLOW_STEPS.length);
    }, 2200);
    return () => clearInterval(timer);
  }, [hoveredStep]);

  return (
    <div className="lp-root">
      {/* 상단 내비게이션 */}
      <header className="lp-header">
        <div className="lp-header-inner">
          <Link href="/" className="lp-brand">
            <span className="lp-logo-mark">
              <img
                src="/aiary.svg"
                alt=""
                width={28}
                height={28}
                className="lp-logo-svg"
              />
            </span>
            <span className="lp-brand-name">AIary</span>
          </Link>

          <nav className="lp-nav">
            <a href="#flow">학습 흐름</a>
            <a href="#features">주요 기능</a>
            <a
              href="https://github.com/hj7321/AIary"
              target="_blank"
              rel="noreferrer"
            >
              GitHub
            </a>
          </nav>

          <Link
            href="/journal"
            className="lp-btn lp-btn-primary lp-btn-sm lp-btn-shine"
          >
            일기 쓰러 가기 →
          </Link>
        </div>
      </header>

      <main>
        {/* 히어로 섹션 */}
        <section className="lp-hero">
          <div className="lp-hero-copy">
            <span className="lp-eyebrow">AI 영어 일기 첨삭 저널 · v2.0</span>
            <h1 className="lp-h1">
              오늘 쓴 영어 일기,
              <br />
              다듬고 기억해 내 표현으로
            </h1>
            <p className="lp-lead">
              AIary는 문법 교정과 자연스러운 표현 다듬기를 구분해 첨삭하고,
              마음에 드는 표현을 <strong>ts-fsrs 간격 반복 복습</strong>과{" "}
              <strong>주간 영어 DNA 리포트</strong>까지 이어주는 에디토리얼 학습
              저널입니다.
            </p>
            <div className="lp-hero-actions">
              <Link
                href="/journal"
                className="lp-btn lp-btn-primary lp-btn-shine"
              >
                무료로 시작하기
              </Link>
              <a href="#features" className="lp-btn lp-btn-outline">
                주요 기능 보기
              </a>
            </div>
          </div>

          {/* 인터랙티브 저널 미리보기 카드 */}
          <div
            className="lp-preview-card"
            aria-label="AIary 첨삭 화면 미리보기"
          >
            <div className="lp-preview-top">
              <span className="lp-preview-date">
                Saturday, December 19, 2026
              </span>
              <span className="lp-preview-chip">문법 1 · 표현 1</span>
            </div>

            <div className="lp-preview-item">
              <span className="lp-mini-badge grammar">문법 교정</span>
              <p className="lp-before-strike">
                I ordered an iced americano even though the weather is very cold
                outside.
              </p>
              <p className="lp-after-text">
                I ordered an iced americano even though it was very cold
                outside.
              </p>
            </div>

            <div className="lp-preview-tone-box">
              <div className="lp-tone-tabs">
                {Object.entries(PREVIEW_TONES).map(([key, item]) => (
                  <button
                    key={key}
                    type="button"
                    className={
                      tone === key ? "lp-tone-tab active" : "lp-tone-tab"
                    }
                    onClick={() => setTone(key)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <p className="lp-tone-text">{PREVIEW_TONES[tone].text}</p>
            </div>
          </div>
        </section>

        {/* 4단계 학습 흐름 */}
        <section id="flow" className="lp-section">
          <div className="lp-section-head">
            <span className="lp-section-kicker">LEARNING FLOW</span>
            <h2 className="lp-h2">일기가 실력이 되는 4단계 루프</h2>
          </div>
          <div className="lp-flow-grid">
            {FLOW_STEPS.map((s, idx) => {
              const isHighlighted = (hoveredStep ?? activeStep) === idx;
              return (
                <article
                  key={s.num}
                  className={
                    isHighlighted ? "lp-flow-card active" : "lp-flow-card"
                  }
                  onMouseEnter={() => {
                    setHoveredStep(idx);
                    setActiveStep(idx);
                  }}
                  onMouseLeave={() => setHoveredStep(null)}
                >
                  <span className="lp-flow-num">{s.num}</span>
                  <h3>{s.title}</h3>
                  <p>{s.desc}</p>
                </article>
              );
            })}
          </div>
        </section>

        {/* 주요 기능 그리드 */}
        <section id="features" className="lp-section">
          <div className="lp-section-head">
            <span className="lp-section-kicker">FEATURES</span>
            <h2 className="lp-h2">쓰는 즐거움을 해치지 않는 학습 도구</h2>
          </div>
          <div className="lp-feature-grid">
            {FEATURES.map((f) => (
              <article key={f.title} className="lp-feature-card">
                <span className="lp-feature-badge">{f.badge}</span>
                <h3>{f.title}</h3>
                <p>{f.desc}</p>
              </article>
            ))}
          </div>
        </section>

        {/* 하단 CTA (오픈 에디토리얼 마무리 섹션) */}
        <section className="lp-cta-section">
          <div className="lp-cta-open">
            <span className="lp-cta-kicker">START JOURNALING</span>
            <h2>오늘의 첫 영어 문장을 남겨보세요</h2>
            <p>
              가입 없이 바로 체험해 보거나, Google 로그인으로 일기와 단어장을
              영구 저장할 수 있어요.
            </p>
            <Link href="/journal" className="lp-cta-pill">
              <span>내 일기장 열기</span>
              <span className="lp-cta-arrow" aria-hidden="true">
                →
              </span>
            </Link>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <span>© AIary v2.0 · AI 영어 일기 첨삭 저널</span>
        <div className="lp-footer-links">
          <Link href="/journal">내 일기장</Link>
          <a
            href="https://github.com/hj7321/AIary"
            target="_blank"
            rel="noreferrer"
          >
            GitHub
          </a>
        </div>
      </footer>
    </div>
  );
}
