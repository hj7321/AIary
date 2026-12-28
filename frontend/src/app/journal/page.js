"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import Image from "next/image";
import { createClient, loadAccount } from "@/lib/account.mjs";
import { wakeFetch } from "@/lib/serverWake.mjs";
import DiaryCalendar, { toDateKey } from "@/components/DiaryCalendar";
import CommunityFeed from "@/components/CommunityFeed";
import VocabReview from "@/components/VocabReview";
import AuthButton from "@/components/AuthButton";
import {
  DeviceRecords,
  PublicationControls,
} from "@/components/JournalPrivacy";
import { missedDates } from "@/components/guestImport.mjs";
import ServerWakeNotice from "@/components/ServerWakeNotice";
import WeeklyReport from "@/components/WeeklyReport";

const STORAGE_KEY = "aiary_entries_v1";
const VOCAB_KEY = "aiary_vocab_v1";
const MIGRATION_KEY = "aiary_pending_migration";
const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";
const TOKEN_KEY = "aiary_token";
const USER_KEY = "aiary_user";

function readCache(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function cacheKey(key, user) {
  return `${key}:${user?.id || "guest"}`;
}

function readAccountCache(user, initial) {
  // 처음 실행한 계정에만 기존 캐시를 연결하고, 이관에 실패하면 다시 시도한다.
  if (initial) {
    for (const key of [STORAGE_KEY, VOCAB_KEY]) {
      const legacy = localStorage.getItem(key);
      const scoped = cacheKey(key, user);
      if (legacy !== null && localStorage.getItem(scoped) === null) {
        localStorage.setItem(cacheKey(MIGRATION_KEY, user), "1");
        localStorage.setItem(scoped, legacy);
        localStorage.removeItem(key);
      }
    }
  }
  return {
    entries: readCache(cacheKey(STORAGE_KEY, user), {}),
    vocab: readCache(cacheKey(VOCAB_KEY, user), []),
  };
}

function getAuthHeaders(extra = {}) {
  if (typeof window === "undefined") return extra;
  const token = localStorage.getItem(TOKEN_KEY);
  return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
}

function requestAccount(path, options) {
  const request = createClient(API_BASE, {
    token: localStorage.getItem(TOKEN_KEY),
    signal: new AbortController().signal,
    onExpired: () => {},
  });
  return request(path, options);
}

const SAMPLE_DIARY = {
  title: "Rainy Afternoon",
  content:
    "Today it was raining so hard. I forgot bringing my umbrella so I got wet in the morning. In the evening, I ate spicy ramen and felt very good.",
};

const TONE_TABS = [
  {
    key: "casual",
    label: "일상 구어체",
    desc: "친구·동료와 편하게 나누는 자연스러운 톤",
  },
  {
    key: "professional",
    label: "비즈니스",
    desc: "이메일·업무 공유에 어울리는 정제된 톤",
  },
  {
    key: "native",
    label: "고급 이디엄",
    desc: "원어민 구동사·관용 표현이 녹아든 톤",
  },
];

function formatJournalDate(dateKey) {
  if (!dateKey) return "";
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function formatTime(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

// 기존 단일 result 저장 포맷도 history 배열로 자동 호환
function normalizeHistory(entry) {
  if (!entry) return [];
  if (Array.isArray(entry.history)) return entry.history;
  if (entry.result) {
    return [
      {
        id: entry.updatedAt || "legacy-1",
        createdAt: entry.updatedAt || new Date().toISOString(),
        plan: entry.result.rewrites ? "pro" : "free",
        result: entry.result,
      },
    ];
  }
  return [];
}

// 로그인하지 않고 이 브라우저에서 쓴 기록
function readGuest() {
  const { entries, vocab } = readAccountCache(null, false);
  return {
    entries: Object.fromEntries(
      Object.entries(entries)
        .filter(([, entry]) => typeof entry?.content === "string")
        .map(([date, entry]) => [
          date,
          { ...entry, history: normalizeHistory(entry) },
        ]),
    ),
    vocab: Array.isArray(vocab) ? vocab.filter((item) => item?.phrase) : [],
  };
}

export default function Home() {
  const [view, setView] = useState("diary");
  const [calOpen, setCalOpen] = useState(false);
  const [entries, setEntries] = useState({});
  const [vocab, setVocab] = useState([]);
  const [selectedDateKey, setSelectedDateKey] = useState("");

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [plan, setPlan] = useState("pro");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [history, setHistory] = useState([]);
  const [activeHistoryIdx, setActiveHistoryIdx] = useState(0);
  const [showCommentKo, setShowCommentKo] = useState(false);
  const [appliedNotice, setAppliedNotice] = useState("");
  const [undoStack, setUndoStack] = useState([]);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [selectedVocab, setSelectedVocab] = useState(null);
  const [meaningVisible, setMeaningVisible] = useState(false);
  const [meaningLoading, setMeaningLoading] = useState(false);

  const [activeTone, setActiveTone] = useState("casual");
  const [accent, setAccent] = useState("en-US");
  const [speaking, setSpeaking] = useState(false);
  const [copied, setCopied] = useState(false);

  const [vocabTab, setVocabTab] = useState("list"); // "list" | "review"
  const [dueCount, setDueCount] = useState(null);
  const [user, setUser] = useState(null);
  const [syncAttempt, setSyncAttempt] = useState(0);
  const [syncFailed, setSyncFailed] = useState(false);
  const [synced, setSynced] = useState(false);
  const [deviceGuest, setDeviceGuest] = useState(null);

  const activeRecord = history[activeHistoryIdx] || null;
  const result = activeRecord?.result || null;

  // 응답을 기다리는 동안 동기화된 내용을 예전 상태로 덮어쓰지 않도록 최신 값을 읽는다.
  const latest = useRef({ entries, vocab, user });
  useEffect(() => {
    latest.current = { entries, vocab, user };
  }, [entries, vocab, user]);

  const applyAccount = useEffectEvent((data) => {
    const dateKey = selectedDateKey || toDateKey(new Date());
    const previous = entries[dateKey];
    // 동기화를 기다리는 동안 날짜를 바꾸거나 작성한 초안을 보호한다.
    if (
      title === (previous?.title || "") &&
      content === (previous?.content || "")
    ) {
      const entry = data.entries[dateKey];
      setTitle(entry?.title || "");
      setContent(entry?.content || "");
      setHistory(normalizeHistory(entry));
      setActiveHistoryIdx(0);
    }
    setSelectedDateKey(dateKey);
    setEntries(data.entries);
    setVocab(data.vocab);
    setDueCount(null);
  });

  // 다른 탭에서 쓴 비회원 기록을 이 탭의 예전 상태로 덮어쓰지 않도록 바로 반영한다.
  const applyGuestFromOtherTab = useEffectEvent((event) => {
    const keys = [cacheKey(STORAGE_KEY, null), cacheKey(VOCAB_KEY, null)];
    if (event.key !== null && !keys.includes(event.key)) return;
    const guest = readGuest();
    setDeviceGuest(guest);
    if (!user) applyAccount(guest);
  });

  useEffect(() => {
    const onStorage = (event) => applyGuestFromOtherTab(event);
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function sync() {
      if (signal.aborted) return;
      try {
        const token = localStorage.getItem(TOKEN_KEY); // ← 여기 추가
        const savedUser = readCache(USER_KEY, null);

        const guest = readGuest();
        setDeviceGuest(guest);

        // 로그인 전이면 이 브라우저의 비회원 기록만 보여주고 서버에는 요청하지 않는다.
        if (!token || !savedUser) {
          setUser(null);
          applyAccount(guest);
          setSyncFailed(false);
          localStorage.removeItem(STORAGE_KEY);
          localStorage.removeItem(VOCAB_KEY);
          return;
        }

        const cache = readAccountCache(savedUser, syncAttempt === 0);
        const migrationKey = cacheKey(MIGRATION_KEY, savedUser);
        setUser(savedUser);
        applyAccount(cache);

        // 요청마다 제한 시간을 따로 두어 서버가 깨어나는 시간을 기다린다.
        const request = createClient(API_BASE, {
          token,
          signal,
          onExpired: () => {},
        });
        const data = await loadAccount(
          request,
          savedUser.id,
          // 서버를 기다리는 동안 지운 항목이 되살아나지 않도록 보내기 직전에 읽는다.
          () =>
            localStorage.getItem(migrationKey)
              ? readAccountCache(savedUser, false)
              : null,
        );
        if (signal.aborted) return;

        applyAccount(data);
        localStorage.setItem(
          cacheKey(STORAGE_KEY, savedUser),
          JSON.stringify(data.entries),
        );
        localStorage.setItem(
          cacheKey(VOCAB_KEY, savedUser),
          JSON.stringify(data.vocab),
        );
        localStorage.removeItem(migrationKey);
        setSynced(true);
      } catch {
        if (!signal.aborted) setSyncFailed(true);
      }
    }

    // 개발 모드에서 바로 정리되는 첫 effect는 이관 요청을 보내지 않는다.
    queueMicrotask(sync);
    return () => controller.abort();
  }, [syncAttempt]);

  const retrySync = () => {
    setSyncFailed(false);
    setSynced(false);
    setSyncAttempt((attempt) => attempt + 1);
  };

  const persistEntries = (next) => {
    setEntries(next);
    localStorage.setItem(cacheKey(STORAGE_KEY, user), JSON.stringify(next));
  };

  const changeAccount = (nextUser) => {
    setUser(nextUser);
    setEntries({});
    setVocab([]);
    setTitle("");
    setContent("");
    setHistory([]);
    setSelectedVocab(null);
    setDueCount(null);
    setError("");
    setAppliedNotice("");
    setUndoStack([]);
    setShowCommentKo(false);
    retrySync();
  };

  const savedEntry = entries[selectedDateKey];
  const hasDraft =
    Boolean(title.trim() || content.trim()) &&
    (title !== (savedEntry?.title || "") ||
      content !== (savedEntry?.content || ""));

  const handleLoginSuccess = (token, userData) => {
    // 저장 전에 로그인해도 쓰던 글을 비회원 기록에 남겨 가져올 수 있게 한다.
    if (!user && hasDraft) {
      persistEntries({
        ...latest.current.entries,
        [selectedDateKey]: { ...savedEntry, title, content, history },
      });
    }
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(userData));
    changeAccount(userData);
  };

  const handleLogout = async () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(VOCAB_KEY);

    setUser(null);
    setEntries({});
    setVocab([]);
    setHistory([]);
    setTitle("");
    setContent("");
    setDueCount(null);
    setError("");
    setAppliedNotice("");
    setUndoStack([]);
    setShowCommentKo(false);
    // 진행 중인 동기화를 취소해 로그아웃한 계정의 기록이 다시 나타나지 않게 한다.
    retrySync();
  };

  const handleClearGuest = () => {
    localStorage.removeItem(cacheKey(STORAGE_KEY, null));
    localStorage.removeItem(cacheKey(VOCAB_KEY, null));
    if (user) {
      setDeviceGuest(readGuest());
      return;
    }
    // 아직 저장하지 않고 쓰던 글은 지우지 않는다.
    setHistory([]);
    setUndoStack([]);
    setAppliedNotice("");
    setSelectedVocab(null);
    retrySync();
  };

  // 선택한 비회원 기록을 계정에 복사한다. 브라우저의 원본은 그대로 둔다.
  const handleImportGuest = async (selection) => {
    assertSameAccount();
    let missed;
    try {
      await requestAccount("sync/migrate", {
        method: "POST",
        body: { entries: selection.entries, vocab: [] },
      });
      // 서버는 이미 있는 날짜를 건너뛰므로 실제로 저장됐는지 확인한다.
      const { entries: saved } = await requestAccount("diaries");
      missed = missedDates(selection.entries, saved);
      // 가져오지 못한 일기의 표현이 계정의 다른 일기에 연결되지 않게 한다.
      await requestAccount("sync/migrate", {
        method: "POST",
        body: {
          entries: {},
          vocab: selection.vocab.filter(
            (item) => !missed.includes(item.sourceDateKey),
          ),
        },
      });
    } finally {
      if (latest.current.user?.id === user?.id) retrySync();
    }
    if (missed.length) {
      throw new Error(
        `${missed.join(", ")}에는 계정에 다른 일기가 있어 가져오지 못했어요. 다른 날짜를 선택해 주세요.`,
      );
    }
  };

  // 저장/해제 토글
  const handleToggleVocab = (item) => {
    const exists = vocab.some(
      (v) => v.phrase.toLowerCase() === item.phrase.toLowerCase(),
    );
    const next = exists
      ? vocab.filter(
          (v) => v.phrase.toLowerCase() !== item.phrase.toLowerCase(),
        )
      : [{ ...item, savedAt: new Date().toISOString() }, ...vocab];
    setVocab(next);
    localStorage.setItem(cacheKey(VOCAB_KEY, user), JSON.stringify(next));
    if (!user) return; // 비회원 기록은 이 브라우저에만 보관한다.
    wakeFetch(`${API_BASE}/api/vocab`, {
      method: exists ? "DELETE" : "POST",
      headers: getAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(exists ? { phrase: item.phrase } : item),
    }).catch((err) => console.error("vocab sync error:", err));
  };

  const handleRemoveVocab = (phrase) => {
    const next = vocab.filter((v) => v.phrase !== phrase);
    setVocab(next);
    localStorage.setItem(cacheKey(VOCAB_KEY, user), JSON.stringify(next));
    if (!user) return; // 비회원 기록은 이 브라우저에만 보관한다.
    wakeFetch(`${API_BASE}/api/vocab`, {
      method: "DELETE",
      headers: getAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ phrase }),
    }).catch((err) => console.error("vocab delete error:", err));
  };

  const openVocabModal = (item) => {
    setSelectedVocab(item);
    setMeaningVisible(false);
  };

  const handleRevealMeaningKo = async () => {
    if (!selectedVocab) return;
    if (meaningVisible) {
      setMeaningVisible(false);
      return;
    }

    // 이미 한국어 뜻이 저장돼 있으면 API 호출 없이 바로 표시
    if (selectedVocab.meaningKo) {
      setMeaningVisible(true);
      return;
    }

    setMeaningLoading(true);
    try {
      const res = await wakeFetch(`${API_BASE}/api/vocab/translate`, {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ phrase: selectedVocab.phrase }),
      });
      const json = await res.json();
      if (!res.ok || json.status !== "success") {
        throw new Error(json.error || "뜻을 불러오지 못했어요.");
      }

      if (latest.current.user?.id !== user?.id) return;

      const meaningKo = json.data.meaningKo;
      const updated = { ...selectedVocab, meaningKo };
      setSelectedVocab(updated);

      // localStorage 단어장에도 캐시 저장
      const next = latest.current.vocab.map((v) =>
        v.phrase === selectedVocab.phrase ? updated : v,
      );
      setVocab(next);
      localStorage.setItem(cacheKey(VOCAB_KEY, user), JSON.stringify(next));
      setMeaningVisible(true);
      if (!user) return;
      wakeFetch(`${API_BASE}/api/vocab/meaning`, {
        method: "PATCH",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          phrase: selectedVocab.phrase,
          meaningKo: updated.meaningKo,
        }),
      }).catch((err) => console.error("meaning sync error:", err));
    } catch (err) {
      alert(err.message);
    } finally {
      setMeaningLoading(false);
    }
  };

  const handleSelectDate = (
    dateKey,
    targetHistoryId = null,
    fallbackPhrase = "",
  ) => {
    window.speechSynthesis?.cancel();
    setSpeaking(false);
    setError("");
    setShowCommentKo(false);
    setAppliedNotice("");
    setUndoStack([]);
    setSelectedDateKey(dateKey);
    setView("diary");
    setCalOpen(false);

    const existing = entries[dateKey];
    setTitle(existing?.title || "");
    setContent(existing?.content || "");
    const nextHistory = normalizeHistory(existing);
    setHistory(nextHistory);

    let targetIdx = 0;
    if (targetHistoryId != null) {
      const found = nextHistory.findIndex(
        (r) => (r?.id ?? r?.createdAt) === targetHistoryId,
      );
      if (found >= 0) targetIdx = found;
    } else if (fallbackPhrase) {
      const found = nextHistory.findIndex((r) =>
        JSON.stringify(r?.result || "").includes(fallbackPhrase),
      );
      if (found >= 0) targetIdx = found;
    }

    setActiveHistoryIdx(targetIdx);
    setActiveTone("casual");
  };

  const handleDeleteEntry = async () => {
    if (!selectedDateKey || !entries[selectedDateKey]) return;
    const { publication } = entries[selectedDateKey];
    if (publication) {
      // 공개 글이 남은 채 화면에서만 사라지지 않도록 서버 삭제를 먼저 확인한다.
      try {
        assertSameAccount();
        await requestAccount(`diaries/${encodeURIComponent(selectedDateKey)}`, {
          method: "DELETE",
        });
      } catch (err) {
        alert(`일기를 삭제하지 못했어요. ${err.message}`);
        return;
      }
      if (latest.current.user?.id !== user?.id) return;
    }
    const next = { ...latest.current.entries };
    delete next[selectedDateKey];
    persistEntries(next);
    if (user && !publication) {
      wakeFetch(`${API_BASE}/api/diaries/${encodeURIComponent(selectedDateKey)}`, {
        method: "DELETE",
        headers: getAuthHeaders(),
      }).catch((err) => console.error("diary delete error:", err));
    }
    setTitle("");
    setContent("");
    setHistory([]);
    setActiveHistoryIdx(0);
    setShowCommentKo(false);
    setUndoStack([]);
    setAppliedNotice("");
    setDeleteModalOpen(false);
  };

  // 원문 변경만 저장 (첨삭 히스토리는 그대로 유지)
  const updateCurrentEntry = (patch) => {
    if (!selectedDateKey) return;
    const current = latest.current.entries;
    const existing = current[selectedDateKey] || {};
    const merged = { ...existing, ...patch };
    persistEntries({
      ...current,
      [selectedDateKey]: merged,
    });
    if (!user) return;
    wakeFetch(`${API_BASE}/api/diaries/${encodeURIComponent(selectedDateKey)}`, {
      method: "PUT",
      headers: getAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(merged),
    }).catch((err) => console.error("diary save error:", err));
  };

  // 다른 탭에서 계정을 바꾸면 토큰도 바뀌므로 화면에 보이는 계정인지 확인한다.
  const assertSameAccount = () => {
    if (readCache(USER_KEY, null)?.id !== user?.id) {
      throw new Error("다른 탭에서 계정이 바뀌었어요. 새로고침해 주세요.");
    }
  };

  // 확인 창에서 미리 본 저장본을 게시하거나 공개를 취소한다.
  const savePublication = async (method) => {
    const dateKey = selectedDateKey;
    const { title: savedTitle = "", content: savedContent } = entries[dateKey];
    assertSameAccount();
    let publication;
    try {
      ({ publication } = await requestAccount(
        `diaries/${encodeURIComponent(dateKey)}/publication`,
        {
          method,
          body:
            method === "PUT"
              ? { title: savedTitle, content: savedContent }
              : undefined,
        },
      ));
    } catch (err) {
      // 응답만 끊겼을 수 있으므로 실제 공개 상태를 다시 불러온다.
      retrySync();
      throw err;
    }
    const current = latest.current;
    if (current.user?.id !== user?.id || !current.entries[dateKey]) return;
    persistEntries({
      ...current.entries,
      [dateKey]: { ...current.entries[dateKey], publication },
    });
  };

  // 버전 전체 적용 (되돌리기 스택에 이전 본문 저장)
  const handleApplyCorrections = (text, label) => {
    if (!text || text === content) return;
    setUndoStack((prev) => [content, ...prev]);
    setContent(text);
    updateCurrentEntry({ content: text });
    setAppliedNotice(`${label}으로 일기 본문을 변경했어요.`);
  };

  // 한 문장만 교체 적용
  const handleApplySingleSentence = (original, corrected) => {
    if (!original || !corrected || !content.includes(original)) {
      setAppliedNotice("현재 일기 본문에서 해당 원문을 찾지 못했어요.");
      return;
    }
    const nextText = content.replace(original, corrected);
    setUndoStack((prev) => [content, ...prev]);
    setContent(nextText);
    updateCurrentEntry({ content: nextText });
    setAppliedNotice("선택한 문장을 교정된 표현으로 바꿨어요.");
  };

  // 직전 본문으로 되돌리기
  const handleUndoContent = () => {
    if (undoStack.length === 0) return;
    const [prevText, ...rest] = undoStack;
    setUndoStack(rest);
    setContent(prevText);
    updateCurrentEntry({ content: prevText });
    setAppliedNotice(rest.length === 0 ? "" : "이전 문장으로 되돌렸어요.");
  };

  const wordCount = content.trim() ? content.trim().split(/\s+/).length : 0;

  const handleAnalyze = async (e) => {
    e.preventDefault();
    if (!content.trim()) {
      setError("영어 일기 내용을 먼저 입력해 주세요.");
      return;
    }

    window.speechSynthesis?.cancel();
    setSpeaking(false);
    setShowCommentKo(false);
    setAppliedNotice("");
    setLoading(true);
    setError("");

    try {
      const res = await wakeFetch(`${API_BASE}/api/diary/analyze`, {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          title: title.trim(),
          content: content.trim(),
          plan,
        }),
      });
      const json = await res.json();
      if (!res.ok || json.status !== "success") {
        throw new Error(json.error || "첨삭 요청에 실패했습니다.");
      }

      if (latest.current.user?.id !== user?.id) return;

      // 기존 히스토리 맨 앞에 새 첨삭 누적 (이전 노트·조언 보존)
      const now = new Date();
      const newRecord = {
        id: `${now.getTime()}`,
        createdAt: now.toISOString(),
        plan,
        result: json.data,
      };
      const nextHistory = [
        newRecord,
        ...normalizeHistory(latest.current.entries[selectedDateKey]),
      ];
      setHistory(nextHistory);
      setActiveHistoryIdx(0);
      setActiveTone("casual");

      updateCurrentEntry({
        title: title.trim(),
        content: content.trim(),
        history: nextHistory,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const speak = (text) => {
    if (!window.speechSynthesis || !text) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = accent;
    utterance.rate = 0.92;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const handleCopy = async (text) => {
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const activeToneInfo = TONE_TABS.find((t) => t.key === activeTone);
  const fullCorrectedText = (result?.corrections || [])
    .map((c) => c.correctedSentence)
    .join(" ");

  return (
    <div className="journal-shell">
      <ServerWakeNotice />
      <aside className="forest-rail">
        <div className="rail-top-row">
          <Link
            href="/"
            className="rail-brand"
            title="홈으로 이동"
            style={{
              textDecoration: "none",
              color: "inherit",
              cursor: "pointer",
            }}
          >
            <Image
              src="/aiary.svg"
              alt=""
              width={29}
              height={29}
              loading="eager"
            />
            <span>AIary</span>
          </Link>

          <button
            type="button"
            className={
              calOpen ? "mobile-cal-toggle active" : "mobile-cal-toggle"
            }
            onClick={() => setCalOpen((prev) => !prev)}
            aria-label="달력 열기/닫기"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
              <rect
                x="3"
                y="4"
                width="18"
                height="18"
                rx="3"
                stroke="currentColor"
                strokeWidth="2"
              />
              <path
                d="M16 2v4M8 2v4M3 10h18"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            <span>
              {selectedDateKey
                ? selectedDateKey.slice(5).replace("-", "/")
                : "달력"}
            </span>
          </button>
        </div>

        <nav className="rail-nav">
          <button
            type="button"
            className={view === "diary" ? "rail-link active" : "rail-link"}
            onClick={() => setView("diary")}
          >
            <span>내 일기장</span>
          </button>
          <button
            type="button"
            className={view === "community" ? "rail-link active" : "rail-link"}
            onClick={() => setView("community")}
          >
            <span>모두의 일기</span>
          </button>
          <button
            type="button"
            className={view === "vocab" ? "rail-link active" : "rail-link"}
            onClick={() => setView("vocab")}
          >
            <span>내 단어장</span>
            {vocab.length > 0 && (
              <span className="rail-count">{vocab.length}</span>
            )}
          </button>
          <button
            type="button"
            className={view === "report" ? "rail-link active" : "rail-link"}
            onClick={() => setView("report")}
          >
            <span>주간 리포트</span>
          </button>
        </nav>

        {syncFailed && (
          <div className="rail-sync" role="status">
            <span>일기와 단어장을 동기화하지 못했어요.</span>
            <button type="button" onClick={retrySync}>
              다시 시도
            </button>
          </div>
        )}

        <div
          className={calOpen ? "rail-calendar-slot open" : "rail-calendar-slot"}
        >
          <DiaryCalendar
            selectedDateKey={selectedDateKey}
            entries={entries}
            onSelectDate={handleSelectDate}
          />
        </div>

        {result?.modelUsed && (
          <div className="rail-model">
            <span className="rail-dot" />
            {result.modelUsed}
          </div>
        )}

        <DeviceRecords
          key={user?.id || "guest"}
          user={user}
          guest={user ? deviceGuest : { entries, vocab }}
          // 저장하지 않은 글이 있는 날짜도 이미 쓰는 날짜로 본다.
          entries={
            hasDraft && !savedEntry
              ? { ...entries, [selectedDateKey]: { title, content } }
              : entries
          }
          vocab={vocab}
          disabled={loading || Boolean(user && !synced)}
          onClearGuest={handleClearGuest}
          onImport={handleImportGuest}
        />

        <AuthButton
          user={user}
          onLoginSuccess={handleLoginSuccess}
          onLogout={handleLogout}
        />
      </aside>

      <main className="paper-canvas">
        {view === "diary" && (
          <div className="journal-column">
            <header className="journal-top">
              <div className="journal-date">
                {selectedDateKey ? formatJournalDate(selectedDateKey) : ""}
              </div>
              <div className="journal-top-actions">
                {entries[selectedDateKey] && (
                  <button
                    type="button"
                    className="text-btn danger"
                    onClick={() => setDeleteModalOpen(true)}
                  >
                    삭제
                  </button>
                )}
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => {
                    setTitle(SAMPLE_DIARY.title);
                    setContent(SAMPLE_DIARY.content);
                    setError("");
                  }}
                >
                  예시 일기 채우기
                </button>
              </div>
            </header>

            <form onSubmit={handleAnalyze} className="paper-form">
              <input
                type="text"
                className="journal-title-input"
                placeholder="오늘의 제목을 적어보세요"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <textarea
                className="journal-body-input"
                placeholder="Write about your day in English..."
                value={content}
                onChange={(e) => setContent(e.target.value)}
                rows={7}
              />

              {error && <div className="journal-error">{error}</div>}
              {(appliedNotice || undoStack.length > 0) && (
                <div className="applied-toast row">
                  <span>
                    {appliedNotice || "이전 일기 본문으로 되돌릴 수 있어요."}
                  </span>
                  {undoStack.length > 0 && (
                    <button
                      type="button"
                      className="undo-btn"
                      onClick={handleUndoContent}
                    >
                      ↩ 되돌리기 ({undoStack.length})
                    </button>
                  )}
                </div>
              )}

              <div className="journal-toolbar">
                <div className="toolbar-left">
                  <span className="word-counter">{wordCount} words</span>
                  <span className="tb-sep" />
                  <PublicationControls
                    key={`${user?.id}:${selectedDateKey}`}
                    user={user}
                    dateKey={selectedDateKey}
                    entry={entries[selectedDateKey]}
                    disabled={loading || !synced}
                    onPublish={() => savePublication("PUT")}
                    onUnpublish={() => savePublication("DELETE")}
                  />
                </div>

                <div className="toolbar-right">
                  <div className="plan-help">
                    <button
                      type="button"
                      className="help-icon-btn"
                      aria-label="Free와 Pro 차이 보기"
                    >
                      ?
                    </button>
                    <div className="plan-tooltip" role="tooltip">
                      <div className="tt-row">
                        <strong>Free</strong>
                        <span>문장별 교정 · AI 코멘트</span>
                      </div>
                      <div className="tt-row pro">
                        <strong>Pro</strong>
                        <span>
                          Free 전체 + 3톤 리라이팅(일상·비즈니스·고급)
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mode-switch">
                    <button
                      type="button"
                      className={plan === "free" ? "active" : ""}
                      onClick={() => setPlan("free")}
                    >
                      Free
                    </button>
                    <button
                      type="button"
                      className={plan === "pro" ? "active" : ""}
                      onClick={() => setPlan("pro")}
                    >
                      Pro
                    </button>
                  </div>

                  <button
                    type="submit"
                    className="forest-btn"
                    disabled={loading}
                  >
                    {loading ? "읽고 다듬는 중..." : "첨삭받기"}
                  </button>
                </div>
              </div>
            </form>

            {loading && (
              <section className="report-section">
                <div className="sk-line wide" />
                <div className="sk-line mid" />
                <div className="sk-line short" />
              </section>
            )}

            {result && !loading && (
              <section className="report-section">
                {/* 첨삭 히스토리 선택기 (2회 이상 누적 시 표시) */}
                {history.length > 1 && (
                  <div className="history-bar">
                    <span className="history-label">첨삭 히스토리</span>
                    <div className="history-chips">
                      {history.map((rec, idx) => (
                        <button
                          key={rec.id}
                          type="button"
                          className={
                            idx === activeHistoryIdx
                              ? "history-chip active"
                              : "history-chip"
                          }
                          onClick={() => {
                            setActiveHistoryIdx(idx);
                            setShowCommentKo(false);
                            setActiveTone("casual");
                          }}
                        >
                          #{history.length - idx} · {formatTime(rec.createdAt)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* AI Coach's Note + 한국어 해석 토글 */}
                <div className="coach-quote">
                  <div className="coach-top">
                    <span className="quote-label">AI Coach’s Note</span>
                    {result.commentKo && (
                      <button
                        type="button"
                        className={
                          showCommentKo
                            ? "outline-btn active mini"
                            : "outline-btn mini"
                        }
                        onClick={() => setShowCommentKo((prev) => !prev)}
                      >
                        {showCommentKo ? "해석 숨기기" : "한국어 해석"}
                      </button>
                    )}
                  </div>
                  <p>{result.comment}</p>
                  {showCommentKo && result.commentKo && (
                    <p className="coach-ko">{result.commentKo}</p>
                  )}
                  {result.grammarPatterns?.length > 0 && (
                    <div className="tag-strip">
                      {result.grammarPatterns.map((tag) => (
                        <span key={tag} className="sage-tag">
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* 3톤 리라이팅 */}
                {result.rewrites ? (
                  <div className="tone-section">
                    <div className="tone-bar">
                      <div className="tone-tabs">
                        {TONE_TABS.map((t) => (
                          <button
                            key={t.key}
                            type="button"
                            className={
                              activeTone === t.key
                                ? "tone-tab active"
                                : "tone-tab"
                            }
                            onClick={() => {
                              window.speechSynthesis?.cancel();
                              setSpeaking(false);
                              setActiveTone(t.key);
                            }}
                          >
                            {t.label}
                          </button>
                        ))}
                      </div>
                      <div className="accent-switch">
                        <button
                          type="button"
                          className={accent === "en-US" ? "active" : ""}
                          onClick={() => setAccent("en-US")}
                        >
                          US
                        </button>
                        <button
                          type="button"
                          className={accent === "en-GB" ? "active" : ""}
                          onClick={() => setAccent("en-GB")}
                        >
                          UK
                        </button>
                      </div>
                    </div>

                    <p className="tone-hint">{activeToneInfo?.desc}</p>
                    <p className="tone-prose">{result.rewrites[activeTone]}</p>

                    <div className="tone-actions">
                      <button
                        type="button"
                        className={
                          speaking ? "outline-btn active" : "outline-btn"
                        }
                        onClick={() => speak(result.rewrites[activeTone])}
                      >
                        {speaking ? "읽기 중지" : "원어민 발음 듣기"}
                      </button>
                      <button
                        type="button"
                        className="outline-btn"
                        onClick={() => handleCopy(result.rewrites[activeTone])}
                      >
                        {copied ? "복사됨" : "문장 복사"}
                      </button>
                      <button
                        type="button"
                        className="outline-btn"
                        onClick={() =>
                          handleApplyCorrections(
                            result.rewrites[activeTone],
                            `${activeToneInfo?.label} 버전`,
                          )
                        }
                      >
                        이 버전으로 일기 변경
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="tone-locked">
                    Pro 3톤 모드에서 일상·비즈니스·고급 이디엄 버전을 비교할 수
                    있어요.
                  </div>
                )}

                {/* 문장별 교정 포인트 */}
                <div className="edits-section">
                  <div className="edits-header-row">
                    <h2 className="edits-heading">
                      문장별 교정 포인트{" "}
                      <span>{result.corrections.length}</span>
                      <em className="edit-summary-counts">
                        문법{" "}
                        {
                          result.corrections.filter((c) => c.type === "grammar")
                            .length
                        }
                        {" · "}
                        표현{" "}
                        {
                          result.corrections.filter(
                            (c) => c.type === "expression",
                          ).length
                        }
                      </em>
                    </h2>
                  </div>

                  {result.corrections.map((c, idx) => (
                    <article key={idx} className="edit-row">
                      <div className="edit-index">0{idx + 1}</div>
                      <div className="edit-content">
                        {c.type && (
                          <span className={`edit-type-badge ${c.type}`}>
                            {c.type === "grammar" ? "문법 교정" : "표현 다듬기"}
                          </span>
                        )}
                        <p
                          className={
                            c.type === "expression"
                              ? "edit-before expr"
                              : "edit-before"
                          }
                        >
                          {c.originalSentence}
                        </p>
                        <div className="edit-after-row">
                          <p className="edit-after">{c.correctedSentence}</p>
                          <button
                            type="button"
                            disabled={!content.includes(c.originalSentence)}
                            className={
                              content.includes(c.correctedSentence) &&
                              !content.includes(c.originalSentence)
                                ? "outline-btn mini applied"
                                : "outline-btn mini"
                            }
                            onClick={() =>
                              handleApplySingleSentence(
                                c.originalSentence,
                                c.correctedSentence,
                              )
                            }
                          >
                            {content.includes(c.correctedSentence) &&
                            !content.includes(c.originalSentence)
                              ? "적용됨 ✓"
                              : "이 문장 적용"}
                          </button>
                        </div>
                        <p className="edit-reason">{c.reason}</p>

                        {c.similarExpressions?.length > 0 && (
                          <div className="edit-extras">
                            <span className="extra-label">이렇게도 말해요</span>
                            <div className="pickup-pills">
                              {c.similarExpressions.map((expr, i) => {
                                const saved = vocab.some(
                                  (v) =>
                                    v.phrase.toLowerCase() ===
                                    expr.toLowerCase(),
                                );
                                return (
                                  <button
                                    key={i}
                                    type="button"
                                    className={
                                      saved
                                        ? "pickup-pill saved"
                                        : "pickup-pill"
                                    }
                                    onClick={() =>
                                      handleToggleVocab({
                                        phrase: expr,
                                        meaning: "내 일기 추천 표현",
                                        source: title || selectedDateKey,
                                        sourceDateKey: selectedDateKey,
                                        sourceHistoryId:
                                          activeRecord?.id ??
                                          activeRecord?.createdAt ??
                                          null,
                                      })
                                    }
                                  >
                                    <span>{expr}</span>
                                    <em>{saved ? "✓" : "+"}</em>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {c.extraExamples?.length > 0 && (
                          <div className="edit-extras">
                            <span className="extra-label">추가 예문</span>
                            <ul className="edit-examples">
                              {c.extraExamples.map((ex, i) => (
                                <li key={i}>{ex}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {view === "community" && (
          <CommunityFeed
            savedVocab={vocab}
            onToggleVocab={handleToggleVocab}
            isLoggedIn={Boolean(user)}
            request={requestAccount}
          />
        )}

        {view === "vocab" && (
          <section className="journal-column">
            <div className="page-head">
              <h1 className="journal-title-static">내 단어장</h1>
              <p className="page-sub">
                내 일기와 모두의 일기에서 모아둔 원어민 표현 {vocab.length}개
              </p>
            </div>

            <div className="vocab-tabs">
              <button
                type="button"
                className={
                  vocabTab === "list" ? "vocab-tab-btn active" : "vocab-tab-btn"
                }
                onClick={() => setVocabTab("list")}
              >
                전체 목록
              </button>
              <button
                type="button"
                className={
                  vocabTab === "review"
                    ? "vocab-tab-btn active"
                    : "vocab-tab-btn"
                }
                onClick={() => setVocabTab("review")}
              >
                오늘의 복습
                {dueCount > 0 && (
                  <span className="vocab-due-badge">{dueCount}</span>
                )}
              </button>
            </div>

            {vocabTab === "review" ? (
              <VocabReview
                key={String(synced)}
                isLoggedIn={Boolean(user)}
                onCountChange={setDueCount}
              />
            ) : vocab.length === 0 ? (
              <div className="empty-open">
                <p>아직 담아둔 표현이 없어요.</p>
                <button
                  type="button"
                  className="forest-btn"
                  onClick={() => setView("community")}
                >
                  모두의 일기에서 표현 찾기
                </button>
              </div>
            ) : (
              <div className="vocab-list-open">
                {vocab.map((item) => (
                  <article key={item.phrase} className="vocab-row">
                    <button
                      type="button"
                      className="vocab-main-btn"
                      onClick={() => openVocabModal(item)}
                    >
                      <strong className="vocab-phrase">{item.phrase}</strong>
                      <span className="vocab-note">
                        {item.meaning} · 출처: {item.source}
                      </span>
                    </button>

                    <div className="vocab-row-actions">
                      {item.sourceDateKey && entries[item.sourceDateKey] ? (
                        <button
                          type="button"
                          className="outline-btn mini nowrap"
                          onClick={() =>
                            handleSelectDate(
                              item.sourceDateKey,
                              item.sourceHistoryId ?? null,
                              item.phrase,
                            )
                          }
                        >
                          일기 보기 →
                        </button>
                      ) : item.sourceDateKey ? (
                        <span className="deleted-source-label nowrap">
                          삭제된 일기
                        </span>
                      ) : null}
                      <button
                        type="button"
                        className="text-btn danger nowrap"
                        onClick={() => handleRemoveVocab(item.phrase)}
                      >
                        삭제
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {view === "report" && (
          <WeeklyReport
            isLoggedIn={Boolean(user)}
            onGoDiary={() => setView("diary")}
            onGoReview={() => {
              setVocabTab("review");
              setView("vocab");
            }}
          />
        )}
      </main>
      {deleteModalOpen && (
        <div
          className="modal-backdrop"
          onClick={() => setDeleteModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-modal-title"
        >
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <h3 id="delete-modal-title" className="modal-title">
              이 일기를 삭제할까요?
            </h3>
            <p className="modal-desc">
              <strong>{selectedDateKey}</strong>에 저장된 일기와 첨삭 히스토리가
              모두 삭제되며 되돌릴 수 없습니다.
              <br />
              {(() => {
                const count = vocab.filter(
                  (v) => v.sourceDateKey === selectedDateKey,
                ).length;
                return count > 0 ? (
                  <span className="modal-vocab-note">
                    현재 이 일기에서 저장한 표현 <strong>{count}개</strong>가 내
                    단어장에 있으며, 일기를 삭제해도 단어장의 표현은 삭제되지
                    않습니다.
                  </span>
                ) : (
                  <span className="modal-vocab-note">
                    이 일기를 삭제해도 내 단어장에 저장된 표현은 삭제되지
                    않습니다.
                  </span>
                );
              })()}
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="outline-btn"
                onClick={() => setDeleteModalOpen(false)}
              >
                취소
              </button>
              <button
                type="button"
                className="danger-btn"
                onClick={handleDeleteEntry}
              >
                삭제하기
              </button>
            </div>
          </div>
        </div>
      )}
      {selectedVocab && (
        <div
          className="modal-backdrop"
          onClick={() => setSelectedVocab(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="modal-box vocab-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="quote-label">내 단어장 표현</span>
            <h3 className="vocab-modal-phrase">{selectedVocab.phrase}</h3>
            <p className="vocab-modal-source">출처 · {selectedVocab.source}</p>

            <div className="vocab-meaning-area">
              {meaningVisible && selectedVocab.meaningKo ? (
                <p className="vocab-ko-text">{selectedVocab.meaningKo}</p>
              ) : (
                <button
                  type="button"
                  className="outline-btn"
                  disabled={meaningLoading}
                  onClick={handleRevealMeaningKo}
                >
                  {meaningLoading ? "뜻 불러오는 중..." : "한국어 뜻 보기"}
                </button>
              )}
            </div>

            <div className="modal-actions">
              {selectedVocab.sourceDateKey &&
              entries[selectedVocab.sourceDateKey] ? (
                <button
                  type="button"
                  className="forest-btn"
                  onClick={() => {
                    const target = selectedVocab.sourceDateKey;
                    const targetHistoryId =
                      selectedVocab.sourceHistoryId ?? null;
                    const targetPhrase = selectedVocab.phrase || "";
                    setSelectedVocab(null);
                    handleSelectDate(target, targetHistoryId, targetPhrase);
                  }}
                >
                  출처 일기로 이동 →
                </button>
              ) : !selectedVocab.sourceDateKey ? (
                <button
                  type="button"
                  className="forest-btn"
                  onClick={() => {
                    setSelectedVocab(null);
                    setView("community");
                  }}
                >
                  모두의 일기 보기 →
                </button>
              ) : (
                <span className="deleted-source-label">삭제된 일기입니다</span>
              )}
              <button
                type="button"
                className="outline-btn"
                onClick={() => setSelectedVocab(null)}
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
