"use client";

import { useEffect, useMemo, useState } from "react";

const LIKES_KEY = "aiary_community_likes_v1";

function readLikes() {
  try {
    return JSON.parse(localStorage.getItem(LIKES_KEY)) || {};
  } catch {
    return {};
  }
}

// 다른 유저의 공개 일기가 아직 없을 때 피드가 비어 보이지 않도록 보여주는 샘플
const SAMPLE_POSTS = [
  {
    id: "sample-mina-1",
    author: "Mina",
    level: "B1",
    mood: "뿌듯함",
    dateKey: "2026-12-22",
    title: "Late night ramen",
    content:
      "I worked late today and felt completely wiped out. On my way home, I grabbed a quick bowl of ramen and it totally hit the spot.",
    isMine: false,
    isSample: true,
    baseLikes: 12,
    expressions: [
      { phrase: "wiped out", meaning: "완전히 지친, 녹초가 된" },
      {
        phrase: "hit the spot",
        meaning: "(음식 등이) 딱 원하던 맛이다, 최고다",
      },
    ],
  },
  {
    id: "sample-david-2",
    author: "David",
    level: "B2",
    mood: "상쾌함",
    dateKey: "2026-12-23",
    title: "Morning walk by the Han River",
    content:
      "I woke up early and went for a brisk walk along the river to clear my head. The crisp winter air really lifted my mood for the rest of the day.",
    isMine: false,
    isSample: true,
    baseLikes: 8,
    expressions: [
      { phrase: "clear my head", meaning: "머리를 식히다, 생각을 정리하다" },
      { phrase: "lift my mood", meaning: "기분을 한결 좋게 만들다" },
    ],
  },
];

function AvatarCircle({ name, picture }) {
  const [imgError, setImgError] = useState(false);
  if (picture && !imgError) {
    return (
      <img
        src={picture}
        alt={name}
        className="avatar"
        style={{ objectFit: "cover" }}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
      />
    );
  }
  return (
    <div className="avatar">{(name || "A").slice(0, 1).toUpperCase()}</div>
  );
}

export default function CommunityFeed({
  savedVocab = [],
  onToggleVocab,
  isLoggedIn = false,
  request,
  vocabBusy = false,
}) {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [likes, setLikes] = useState(readLikes);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError("");
      try {
        const data = await request("community");
        if (!Array.isArray(data?.items)) {
          throw new Error("공개 일기를 불러오지 못했어요.");
        }

        // 예전 공개 기본값으로 저장된 일기는 표시하지 않는다.
        const normalized = data.items
          .filter((item) => item?.publishedAt && item.content?.trim())
          .map((item) => ({
            id: item.id,
            dateKey: item.dateKey,
            title: item.title?.trim() || "제목 없는 일기",
            content: item.content,
            author: item.author || "학습자",
            isMine: Boolean(isLoggedIn && item.isMine),
          }));

        // 다른 실제 사용자의 글이 2개 미만이면 더미 글로 자연스럽게 채움
        const otherCount = normalized.filter((item) => !item.isMine).length;
        const neededSamples = Math.max(0, 2 - otherCount);
        const merged = [...normalized, ...SAMPLE_POSTS.slice(0, neededSamples)];

        if (!cancelled) setPosts(merged);
      } catch (err) {
        if (!cancelled) {
          setError(err.message);
          setPosts(SAMPLE_POSTS);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isLoggedIn, request]);

  const toggleLike = (id) => {
    setLikes((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      localStorage.setItem(LIKES_KEY, JSON.stringify(next));
      return next;
    });
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return posts;
    return posts.filter((item) => {
      const inText = [item.title, item.content, item.author]
        .join(" ")
        .toLowerCase()
        .includes(q);
      const inExpr = (item.expressions || []).some(
        (e) =>
          (e.phrase || "").toLowerCase().includes(q) ||
          (e.meaning || "").toLowerCase().includes(q),
      );
      return inText || inExpr;
    });
  }, [posts, query]);

  return (
    <section className="community-wrap">
      <div className="community-toolbar">
        <div>
          <h2 className="community-title">모두의 일기</h2>
          <p className="community-desc">
            다른 학습자의 일기를 읽고, 마음에 드는 표현은 클릭해서 단어장에
            담거나 해제해 보세요.
          </p>
        </div>
        <input
          type="text"
          className="search-input"
          placeholder="키워드나 표현 검색 (예: meeting, coffee)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {error && (
        <div className="journal-error" style={{ marginBottom: 16 }}>
          {error}
        </div>
      )}

      {loading ? (
        <div className="empty-open">공개 일기를 불러오는 중…</div>
      ) : filtered.length === 0 ? (
        <div className="empty-open">
          <p>조건에 맞는 공개 일기가 없어요.</p>
        </div>
      ) : (
        <div className="feed-grid">
          {filtered.map((item, idx) => {
            const itemKey =
              item.id ||
              item._id ||
              `${item.dateKey || "post"}-${item.title || "item"}-${idx}`;
            const liked = !!likes[itemKey];
            const likeCount = (item.baseLikes || 0) + (liked ? 1 : 0);

            return (
              <article
                key={itemKey}
                className={item.isMine ? "feed-card mine" : "feed-card"}
              >
                <div className="feed-meta">
                  <div className="author-row">
                    <AvatarCircle name={item.author} picture={item.picture} />
                    <div>
                      <div className="author-name">
                        {item.author}{" "}
                        {item.level && <span className="level-badge">{item.level}</span>}
                      </div>
                      <div className="feed-date">{item.dateKey}</div>
                    </div>
                  </div>
                  {item.mood && <span className="mood-pill">{item.mood}</span>}
                </div>

                <h3 className="feed-title">{item.title}</h3>
                <p className="feed-body">{item.content}</p>

                {item.expressions?.length > 0 && (
                  <div className="feed-exprs">
                    <div className="expr-label">표현 줍기</div>
                    {item.expressions.map((exp, expIdx) => {
                      const saved = savedVocab.some(
                        (v) =>
                          v.phrase.toLowerCase() === exp.phrase.toLowerCase(),
                      );
                      return (
                        <div
                          key={`${itemKey}-${exp.phrase || "expr"}-${expIdx}`}
                          className="pickup-row"
                        >
                          <div className="pickup-text">
                            <strong>{exp.phrase}</strong>
                            <span>{exp.meaning}</span>
                          </div>
                          <button
                            type="button"
                            disabled={vocabBusy}
                            className={
                              saved
                                ? "outline-btn mini applied nowrap"
                                : "outline-btn mini nowrap"
                            }
                            onClick={() =>
                              onToggleVocab?.({
                                phrase: exp.phrase,
                                meaning: exp.meaning,
                                source: item.title,
                                sourceDateKey: item.isMine
                                  ? item.dateKey
                                  : null,
                              })
                            }
                          >
                            {saved ? "담김 ✓" : "+ 담기"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="feed-footer">
                  <button
                    type="button"
                    className={liked ? "like-btn active" : "like-btn"}
                    onClick={() => toggleLike(itemKey)}
                  >
                    ♡ {likeCount}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
