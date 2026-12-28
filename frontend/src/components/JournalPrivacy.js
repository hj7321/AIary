"use client";

import { useEffect, useId, useRef, useState } from "react";
import { phraseKey, prepareImport } from "./guestImport.mjs";
import styles from "./JournalPrivacy.module.css";

function Confirmation({
  title, children, action, disabled, onConfirm, onClose, destructive, failure,
}) {
  const dialog = useRef(null);
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);

  async function confirm() {
    if (busy || disabled) return;
    setBusy(true);
    setError("");
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError([failure, err.message].filter(Boolean).join(" ") || "다시 시도해 주세요.");
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClose={() => {
        // Esc를 거듭 누르면 브라우저가 창을 강제로 닫는다. 처리 중이면 다시 연다.
        const node = dialog.current;
        if (!node || node.open) return;
        if (busy) node.showModal();
        else onClose();
      }}
    >
      <h2 id={titleId}>{title}</h2>
      <fieldset className={styles.body} disabled={busy}>{children}</fieldset>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <div className={styles.actions}>
        <button type="button" className="outline-btn" disabled={busy} onClick={onClose}>
          취소
        </button>
        <button
          type="button"
          className={destructive ? styles.danger : styles.confirm}
          disabled={busy || disabled}
          onClick={confirm}
        >
          {busy ? "처리 중…" : action}
        </button>
      </div>
    </dialog>
  );
}

const SAVE_LABELS = {
  saving: "저장 중…",
  saved: "저장됨",
  local: "이 브라우저에 저장됨", // 서버 기록을 불러오면 이어서 보낸다.
};

export function SaveStatus({ state, onRetry }) {
  if (!state) return null;
  if (state.status !== "failed") return <span>{SAVE_LABELS[state.status]}</span>;
  return (
    <span className={styles.failed} role="alert">
      저장하지 못했어요. {state.message}
      {onRetry && <button type="button" onClick={onRetry}>다시 저장</button>}
    </span>
  );
}

export function SaveConflict({ server, onResolve }) {
  return (
    <section className={styles.conflict} aria-label="저장할 글 고르기">
      <p>
        <strong>다른 곳에서 이 날짜의 일기를 바꿨어요.</strong> 위에는 이 기기에서 쓴 글이 보여요.
        고르지 않은 글은 사라져요.
      </p>
      <article className={styles.preview}>
        <div>계정에 저장된 글</div>
        <h3>{server.title?.trim() || "제목 없는 일기"}</h3>
        <p>{server.content}</p>
      </article>
      <div className={styles.row}>
        <button type="button" className="outline-btn" onClick={() => onResolve(true)}>
          이 기기에서 쓴 글로 저장
        </button>
        <button type="button" className="outline-btn" onClick={() => onResolve(false)}>
          계정에 저장된 글 쓰기
        </button>
      </div>
    </section>
  );
}

export function PublicationControls({
  user, dateKey, entry, blocked, onPublish, onUnpublish,
}) {
  const [dialog, setDialog] = useState(null);
  const reasonId = useId();
  const posted = entry?.publication;
  const changed = posted &&
    (posted.title !== entry.title || posted.content !== entry.content);
  const disabled = Boolean(blocked);
  const reason = blocked || (entry?.content?.trim() ? "" : "본문을 쓰면 게시할 수 있어요.");
  const cannotPublish = Boolean(reason);
  const close = () => setDialog(null);
  if (!user) {
    return <div className={styles.row}>비공개 · 이 브라우저에만 저장돼요. 로그인하면 게시할 수 있어요.</div>;
  }
  return (
    <div className={styles.row}>
      <span role="status">
        {!posted ? "비공개" : changed
          ? "이전 글만 공개 중 · 수정한 내용은 나만 볼 수 있어요."
          : "모두의 일기에 공개 중"}
      </span>
      {posted && (
        <button type="button" className="outline-btn" disabled={disabled}
          onClick={() => setDialog("unpublish")}>
          공개 취소
        </button>
      )}
      {(!posted || changed) && (
        <button type="button" className="outline-btn" disabled={cannotPublish}
          aria-describedby={reason ? reasonId : undefined}
          onClick={() => setDialog("publish")}>
          {posted ? "다시 게시하기" : "게시하기"}
        </button>
      )}
      {reason && <span id={reasonId}>{reason}</span>}
      {dialog === "publish" && (
        <Confirmation title="모두의 일기에 게시할까요?" action="공개 게시하기"
          disabled={cannotPublish} onConfirm={onPublish} onClose={close}
          failure="게시됐는지 확인하지 못했어요. 이미 공개됐을 수 있어요.">
          <p>누구나 아래 이름과 날짜, 글을 볼 수 있어요. 첨삭 기록과 코치 노트는 공개되지 않아요.</p>
          <article className={styles.preview}>
            <div>{user.name} · {dateKey}</div>
            <h3>{entry?.title?.trim() || "제목 없는 일기"}</h3>
            <p>{entry?.content}</p>
          </article>
          {posted && <p>게시하면 이전 공개 글이 이 내용으로 바뀌어요.</p>}
        </Confirmation>
      )}
      {dialog === "unpublish" && (
        <Confirmation title="공개를 취소할까요?" action="공개 취소하기"
          disabled={disabled} onConfirm={onUnpublish} onClose={close}
          failure="공개 취소를 확인하지 못했어요. 아직 공개 중일 수 있어요.">
          <p>{dateKey}의 게시물을 ‘모두의 일기’에서 내려요. 내 일기와 첨삭 기록은 유지돼요.</p>
        </Confirmation>
      )}
    </div>
  );
}

function ImportDialog({ guest, user, entries, vocab, onImport, onClose, disabled }) {
  const [dates, setDates] = useState({});
  const [phrases, setPhrases] = useState([]);
  const result = prepareImport(guest, entries, vocab, dates, phrases);
  const count = result.error ? 0 : Object.keys(result.entries).length + result.vocab.length;
  const saved = new Set(vocab.map((item) => phraseKey(item.phrase)));

  function selectDate(from, to) {
    const next = { ...dates };
    if (to === null) delete next[from];
    else next[from] = to;
    setDates(next);
  }

  return (
    <Confirmation
      title="기기 기록 가져오기"
      action={count ? `선택한 기록 ${count}개 가져오기` : "선택한 기록 가져오기"}
      disabled={disabled || !count}
      onConfirm={() => onImport(result)}
      onClose={onClose}
    >
      <p>
        선택한 비회원 기록만 {user.name} 계정에 비공개로 복사해요.
        이 브라우저의 원본과 계정의 기존 기록은 그대로 남아요.
      </p>
      {Object.keys(guest.entries).length > 0 && (
        <section className={styles.choices}>
          <h3>일기와 첨삭 기록</h3>
          {Object.entries(guest.entries).map(([date, entry]) => {
            const checked = Object.hasOwn(dates, date);
            const conflict = Boolean(entries[date]);
            return (
              <div key={date}>
                <label>
                  <input type="checkbox" checked={checked} onChange={() =>
                    selectDate(date, checked ? null : conflict ? "" : date)} />
                  {date} · {entry.title?.trim() || entry.content?.slice(0, 36) || "제목 없는 일기"}
                  {conflict && " (이미 쓰고 있는 날짜예요)"}
                </label>
                {checked && conflict && (
                  <label>다른 날짜에 저장
                    <input type="date" value={dates[date]} aria-label={`${date} 일기를 저장할 날짜`}
                      onChange={(event) => selectDate(date, event.target.value)} />
                  </label>
                )}
              </div>
            );
          })}
        </section>
      )}
      {guest.vocab.length > 0 && (
        <section className={styles.choices}>
          <h3>단어장</h3>
          {guest.vocab.map(({ phrase }) => {
            const key = phraseKey(phrase);
            const duplicate = saved.has(key);
            return (
              <label key={key}>
                <input type="checkbox" checked={!duplicate && phrases.includes(key)}
                  disabled={duplicate} onChange={(event) => setPhrases(event.target.checked
                    ? [...phrases, key] : phrases.filter((value) => value !== key))} />
                {phrase}{duplicate && " (이미 저장됨)"}
              </label>
            );
          })}
        </section>
      )}
      {result.error && <p className={styles.error} role="status">{result.error}</p>}
    </Confirmation>
  );
}

const CLEARED = "이 브라우저의 비회원 기록을 지웠어요.";

export function DeviceRecords({
  user, guest, entries, vocab, disabled, onClearGuest, onImport,
}) {
  const [dialog, setDialog] = useState(null);
  const [notice, setNotice] = useState("");
  const close = () => setDialog(null);
  const diaryCount = Object.keys(guest?.entries || {}).length;
  const vocabCount = guest?.vocab?.length || 0;
  const hasRecords = diaryCount + vocabCount > 0;
  // 지운 뒤 새 기록이 생기면 이전 안내는 더 이상 맞지 않는다.
  const shownNotice = notice === CLEARED && hasRecords ? "" : notice;
  if (!hasRecords && !shownNotice) return null;

  return (
    <div className={styles.device}>
      {hasRecords && (
        <>
          {user && (
            <button type="button" disabled={disabled} onClick={() => setDialog("import")}>
              기기 기록 가져오기
            </button>
          )}
          <button type="button" disabled={disabled} onClick={() => setDialog("clear")}>
            이 기기의 비회원 기록 지우기
          </button>
        </>
      )}
      {shownNotice && <span role="status">{shownNotice}</span>}
      {dialog === "import" && user && (
        <ImportDialog guest={guest} user={user} entries={entries} vocab={vocab}
          disabled={disabled} onClose={close} onImport={async (selection) => {
            await onImport(selection);
            setNotice("선택한 기록을 계정으로 가져왔어요.");
          }} />
      )}
      {dialog === "clear" && (
        <Confirmation title="비회원 기록을 지울까요?" action="비회원 기록 지우기"
          destructive disabled={disabled} onClose={close} onConfirm={async () => {
            await onClearGuest();
            setNotice(CLEARED);
          }}>
          <p>
            이 브라우저에 보관된 비회원 일기 {diaryCount}편과 표현 {vocabCount}개가
            삭제돼요. 삭제한 기록은 되돌릴 수 없어요. 계정에 저장한 기록은 유지돼요.
          </p>
        </Confirmation>
      )}
    </div>
  );
}
