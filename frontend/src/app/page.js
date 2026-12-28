"use client";

import { useId, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import "./landing.css";

const STEPS = [
  {
    title: "영어 일기 쓰기",
    description: <>오늘 기억에 남는 순간을<br />짧은 영어 문장으로 적어 보세요.</>,
  },
  {
    title: "AI 첨삭 받기",
    description: <>더 자연스럽게 바꿀 수 있는 표현과<br />틀린 문법을 따로 확인해요.</>,
  },
  {
    title: "내 표현으로 만들기",
    description: "마음에 드는 표현을 단어장에 담고, 복습할 때 카드로 다시 만나요.",
  },
  {
    title: "한 주 돌아보기",
    description: <>주간 리포트에서 일주일간 쓴<br />단어 수와 자주 틀린 문법을 살펴봐요.</>,
  },
];

const TONES = [
  {
    label: "일상 구어체",
    expression: "ran into",
    sentence: "I ran into an old friend at a café yesterday.",
    note: "‘run into’는 계획 없이 누군가를 우연히 만났을 때 쓰는 표현이에요.",
  },
  {
    label: "비즈니스",
    expression: "unexpectedly met",
    sentence: "I unexpectedly met an old friend at a café yesterday.",
    note: "‘unexpectedly met’은 뜻밖의 만남을 차분하고 격식 있게 전할 때 쓸 수 있어요.",
  },
  {
    label: "고급 이디엄",
    expression: "crossed paths with",
    sentence: "I crossed paths with an old friend at a café yesterday.",
    note: "‘cross paths with’는 각자 길을 가다 우연히 마주친 장면을 생생하게 전해요.",
  },
];

const FEATURES = [
  {
    category: "첨삭",
    title: "문법 교정과 표현 다듬기",
    description: "꼭 고쳐야 하는 문법에는 빨간 표시가, 더 자연스러운 표현에는 노란 표시가 붙어요. 문장마다 바꾼 이유도 확인해 보세요.",
  },
  {
    category: "리라이팅",
    title: "세 가지 말투로 다시 쓰기",
    description: "Pro에서 일상 구어체, 비즈니스, 고급 이디엄을 비교해 보세요. 한 문장만 바꾸거나 일기 전체에 적용하고 되돌릴 수 있어요.",
  },
  {
    category: "복습",
    title: "기억에 맞춰 돌아오는 낱말 카드",
    description: "저장한 표현의 뜻을 떠올려 보고 난이도를 네 단계로 평가해요. 헷갈린 표현은 더 자주, 익숙한 표현은 더 긴 간격으로 만나요.",
  },
  {
    category: "분석",
    title: "주간 영어 DNA 리포트",
    description: "지난 7일간 쓴 단어 수와 문법·표현별 첨삭 비율을 살펴보세요. 오답노트에서 자주 틀린 문장도 다시 읽을 수 있어요.",
  },
  {
    category: "커뮤니티",
    title: "모두의 일기에서 표현 찾기",
    description: "다른 사람들은 비슷한 하루를 영어로 어떻게 썼을까요? 공개 일기를 읽다가 마음에 드는 표현을 내 단어장에 담아 보세요.",
  },
  {
    category: "계정",
    title: "Google 계정으로 이어 쓰기",
    description: "같은 Google 계정으로 로그인하면 기기를 바꿔도 내 일기와 단어장, 복습 기록을 이어서 볼 수 있어요.",
  },
];

const QUESTIONS = [
  {
    title: "회원가입 없이도 일기를 쓸 수 있나요?",
    answer: (
      <>
        네. 비회원 일기와 단어장은 지금 쓰는 브라우저에만 저장돼요.<br />
        브라우저 데이터를 지우기 전에 Google 계정으로 로그인하고 ‘기기 기록 가져오기’에서 보관할 기록을 선택해 주세요.
      </>
    ),
  },
  {
    title: "다른 사람에게 내 일기가 보이나요?",
    answer: (
      <>
        일기를 저장하거나 AI 첨삭을 받아도 비공개로 유지돼요.<br />
        로그인 후 ‘게시하기’에서 미리 본 내용을 직접 게시해야 ‘모두의 일기’에 보여요.<br />
        게시한 뒤 수정한 내용은 다시 게시할 때까지 나만 볼 수 있어요. 기존 게시물은 ‘공개 취소’로 내릴 수 있어요.
      </>
    ),
  },
  {
    title: "Free와 Pro 첨삭은 어떻게 다른가요?",
    answer: (
      <>
        Free에서는 문법 교정과 표현 다듬기를 구분해 볼 수 있어요.<br />
        Pro에서는 여기에 일상 구어체, 비즈니스, 고급 이디엄 세 가지 버전이 더해져요.<br />
        마음에 드는 문장만 골라 적용하거나 일기 전체를 바꿀 수 있고, 적용한 내용은 되돌릴 수도 있어요.
      </>
    ),
  },
  {
    title: "단어장에 담은 표현은 어떻게 복습하나요?",
    answer: (
      <>
        로그인 후 내 일기나 ‘모두의 일기’에서 표현을 담고, 내 단어장의 ‘오늘의 복습’을 열어 보세요.<br />
        뜻을 떠올려 본 뒤 얼마나 쉬웠는지 고르면 다음 복습 날짜가 정해져요.
      </>
    ),
  },
];

function Arrow() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 12h16m-7-7 7 7-7 7" />
    </svg>
  );
}

function Sparkles() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M10 3c1.3 6.2 2.8 7.7 9 9-6.2 1.3-7.7 2.8-9 9-1.3-6.2-2.8-7.7-9-9 6.2-1.3 7.7-2.8 9-9Z"/>
      <path d="M19 0c.5 3 1.5 4 4.5 4.5C20.5 5 19.5 6 19 9c-.5-3-1.5-4-4.5-4.5C17.5 4 18.5 3 19 0ZM19.5 15c.5 2.7 1.3 3.5 4 4-2.7.5-3.5 1.3-4 4-.5-2.7-1.3-3.5-4-4 2.7-.5 3.5-1.3 4-4Z"/>
    </svg>
  );
}

function Brand() {
  return (
    <a href="#top" className="lp-brand" aria-label="AIary 홈">
      <span className="lp-logo-mark">
        <Image src="/aiary.svg" width={28} height={28} alt="" className="lp-logo-svg" />
      </span>
      <span className="lp-brand-name">AIary</span>
    </a>
  );
}

function Header() {
  const [menuOpen, setMenuOpen] = useState(false);
  const toggle = useRef(null);

  return (
    <header
      className="lp-header"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && menuOpen) {
          setMenuOpen(false);
          toggle.current.focus();
        }
      }}
    >
      <div className="lp-wrap lp-header-inner" onClick={(event) => {
        if (event.target.closest("a")) setMenuOpen(false);
      }}>
        <Brand />
        <Link href="/journal" className="lp-button lp-open lp-shine">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m4 15 12-12a2.8 2.8 0 0 1 4 4L8 19l-5 1zM14 5l4 4M13 20h8" />
          </svg>
          일기장 열기
        </Link>
        <button
          className="lp-menu-toggle"
          type="button"
          ref={toggle}
          aria-controls="landing-nav"
          aria-expanded={menuOpen}
          aria-label={menuOpen ? "메뉴 닫기" : "메뉴 열기"}
          onClick={() => setMenuOpen(!menuOpen)}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d={menuOpen ? "M5 5l14 14M19 5 5 19" : "M3 5h18M3 12h18M3 19h18"} />
          </svg>
        </button>
        <nav id="landing-nav" aria-label="페이지 메뉴" data-open={menuOpen}>
          <a href="#flow">학습 방법</a>
          <a href="#preview">첨삭 미리보기</a>
          <a href="#features">주요 기능</a>
          <a href="#faq">자주 묻는 질문</a>
        </nav>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="lp-hero" aria-labelledby="landing-heading">
      <div className="lp-wrap lp-hero-inner">
        <div className="lp-intro">
          <span className="lp-eyebrow"><Sparkles /> AI 영어 일기장</span>
          <h1 id="landing-heading">
            오늘의 일기가<br />
            <span>내일의 영어로
              <svg viewBox="0 0 410 24" preserveAspectRatio="none" aria-hidden="true">
                <path fill="currentColor" d="M5 14Q102 1 219 4T404 14Q410 17 404 18Q272 10 161 14T7 23L0 21 4 19 1 17Z"/>
                <path d="M14 13Q212-8 393 12M40 22Q180 9 367 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
              </svg>
            </span>
          </h1>
          <p>
            영어로 하루를 기록하면 AI가 문법과 표현을 다듬어 줘요.{" "}<br />
            새로 배운 표현은 복습하며 내 것으로 만들어 보세요.
          </p>
          <div className="lp-actions">
            <Link href="/journal" className="lp-button lp-shine">무료로 시작하기 <Arrow /></Link>
            <a href="#preview" className="lp-button lp-secondary">
              첨삭 미리보기
              <svg width="18" height="18" viewBox="0 0 20 20" fill="none"
                stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m5 8 5 5 5-5" />
              </svg>
            </a>
          </div>
        </div>
        <Image
          className="lp-bunny"
          src="/diary-bunny.webp"
          width={1448}
          height={1086}
          alt="초록색 스웨터를 입고 연필로 일기를 쓰는 토끼"
          decoding="sync"
          unoptimized
          preload
        />
      </div>
      <svg className="lp-wave" viewBox="0 0 1440 62" preserveAspectRatio="none" aria-hidden="true">
        <path fill="currentColor" d="M0 29Q177-10 425 20T891 24Q1194-12 1440 28V62H0Z"/>
      </svg>
    </section>
  );
}

function LearningFlow() {
  return (
    <section id="flow" className="lp-flow" aria-labelledby="flow-title">
      <div className="lp-wrap">
        <h2 id="flow-title">영어 일기, 이렇게 시작해요</h2>
        <ol>
          {STEPS.map((step, index) => (
            <li key={step.title}>
              <div className="lp-step-icon" aria-hidden="true" />
              {index < STEPS.length - 1 && (
                <svg className="lp-step-arrow" viewBox="0 0 100 36" fill="none" stroke="currentColor"
                  strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 26Q44 0 93 22" strokeDasharray="4 7" />
                  <path d="m85 11 10 12-15 3" />
                </svg>
              )}
              <h3>{step.title}</h3>
              <p>{step.description}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function CorrectionPreview() {
  const [selected, setSelected] = useState(TONES[0]);
  const [before, after] = selected.sentence.split(selected.expression);

  return (
    <section id="preview" className="lp-wrap lp-preview" aria-labelledby="preview-title">
      <div className="lp-section-copy">
        <span className="lp-label">첨삭 미리보기</span>
        <h2 id="preview-title">같은 하루를{" "}<br />세 가지 말투로</h2>
        <p>
          어제 카페에서 옛 친구를 우연히 만났다면,<br />
          영어로 어떻게 쓸까요?<br />
          Pro 첨삭이 제안하는 세 가지 표현을 비교해 보세요.
        </p>
      </div>
      <div className="lp-paper">
        <h3>내가 쓴 문장</h3>
        <p className="lp-sentence" lang="en">
          I <del>meet</del> <ins>met</ins> an old friend at a café yesterday.
        </p>
        <p className="lp-hint">어제 있었던 일이니 meet의 과거형인 met을 써요.</p>
        <div className="lp-tones" role="group" aria-label="표현을 다듬을 말투 선택">
          {TONES.map((tone) => (
            <button key={tone.label} type="button" aria-pressed={tone === selected}
              onClick={() => setSelected(tone)}>
              {tone.label}
            </button>
          ))}
        </div>
        <div aria-live="polite" aria-atomic="true">
          <p className="lp-sentence" lang="en">{before}<mark>{selected.expression}</mark>{after}</p>
          <p className="lp-hint">{selected.note}</p>
        </div>
      </div>
    </section>
  );
}

function Features() {
  return (
    <section id="features" className="lp-features" aria-labelledby="features-title">
      <div className="lp-wrap">
        <span className="lp-label">주요 기능</span>
        <h2 id="features-title">글쓰기부터 복습까지 한곳에서</h2>
        <div className="lp-feature-grid">
          {FEATURES.map(({ category, title, description }) => (
            <article key={category}>
              <span className="lp-feature-label">{category}</span>
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function Question({ title, answer }) {
  const [open, setOpen] = useState(false);
  const answerId = useId();

  return (
    <div className="lp-question">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={answerId}
          onClick={() => setOpen(!open)}
        >
          {title}
        </button>
      </h3>
      <div className="lp-answer" id={answerId} aria-hidden={!open}>
        <div><p>{answer}</p></div>
      </div>
    </div>
  );
}

export default function LandingPage() {
  return (
    <div className="lp-root" id="top">
      <Header />
      <main>
        <Hero />
        <LearningFlow />
        <CorrectionPreview />
        <Features />
        <section id="faq" className="lp-wrap lp-faq" aria-labelledby="faq-title">
          <h2 id="faq-title">자주 묻는 질문</h2>
          <div>
            {QUESTIONS.map(({ title, answer }) => (
              <Question key={title} title={title} answer={answer} />
            ))}
          </div>
        </section>
        <section className="lp-closing">
          <Sparkles />
          <h2>오늘은 어떤 하루였나요?</h2>
          <Link href="/journal" className="lp-button">첫 문장 쓰러 가기 <Arrow /></Link>
        </section>
      </main>
      <footer className="lp-footer lp-wrap">
        <span>© AIary v2.0 · AI 영어 일기 첨삭 저널</span>
        <a href="https://github.com/hj7321/AIary" target="_blank" rel="noreferrer">GitHub ↗</a>
      </footer>
    </div>
  );
}
