export function phraseKey(phrase) {
  return phrase.trim().toLowerCase();
}

// 날짜를 바꿔 가져온 일기와 표현을 연결하고 선택하지 않은 일기 정보는 제외한다.
export function prepareImport(guest, entries, vocab, dates, phrases) {
  const drafts = {};
  for (const [from, to] of Object.entries(dates)) {
    const draft = guest.entries[from];
    if (!draft || !to || entries[to] || drafts[to]) {
      return { error: "일기마다 비어 있는 날짜를 하나씩 선택해 주세요." };
    }
    drafts[to] = {
      title: draft.title,
      content: draft.content,
      history: draft.history || [],
      isPublic: false,
    };
  }

  const existing = new Set(vocab.map((item) => phraseKey(item.phrase)));
  const selected = [];
  for (const item of guest.vocab) {
    const key = phraseKey(item.phrase);
    if (!phrases.includes(key) || existing.has(key)) continue;
    existing.add(key);
    const date = dates[item.sourceDateKey] || null;
    selected.push({
      phrase: item.phrase,
      meaning: item.meaning,
      meaningKo: item.meaningKo,
      source: item.sourceDateKey ? drafts[date]?.title || date || "" : item.source,
      sourceDateKey: date,
      sourceHistoryId: date ? item.sourceHistoryId : null,
    });
  }
  return { entries: drafts, vocab: selected };
}

// 보낸 일기 중 계정에 그대로 저장되지 않은 날짜를 찾는다.
export function missedDates(drafts, saved) {
  return Object.keys(drafts).filter(
    (date) =>
      saved?.[date]?.content !== drafts[date].content ||
      saved[date].title !== (drafts[date].title || ""),
  );
}
