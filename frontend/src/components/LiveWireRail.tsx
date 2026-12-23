import { useEffect, useMemo, useRef, useState } from "react";
import type { Article, CategoryFilter, ChatMessage } from "../types";
import { formatRelativeTime } from "../utils";

interface LiveWireRailProps {
  activeTab: "wire" | "ask";
  onTabChange: (tab: "wire" | "ask") => void;
  articles: Article[];
  categoryFilter: CategoryFilter;
  isLoadingWire: boolean;
  onRefreshWire: () => void;
  onListenArticle: (article: Article) => void;
  onAskArticle: (article: Article) => void;
  askContextTitle: string | null;
  onClearAskContext: () => void;
  chatMessages: ChatMessage[];
  isAsking: boolean;
  onSubmitQuestion: (question: string) => void;
  onListenAnswer: (spokenText: string) => void;
}

const STARTER_PROMPTS = [
  { label: "Biggest AI story?", prompt: "What is the biggest AI or tech story today?" },
  { label: "World news recap", prompt: "Give me a 30-second recap of today's world news." },
  { label: "Key themes today", prompt: "What themes connect today's top stories?" },
];

export function LiveWireRail({
  activeTab,
  onTabChange,
  articles,
  categoryFilter,
  isLoadingWire,
  onRefreshWire,
  onListenArticle,
  onAskArticle,
  askContextTitle,
  onClearAskContext,
  chatMessages,
  isAsking,
  onSubmitQuestion,
  onListenAnswer,
}: LiveWireRailProps) {
  const [search, setSearch] = useState("");
  const [question, setQuestion] = useState("");
  const askBodyRef = useRef<HTMLDivElement | null>(null);

  const filteredArticles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return articles.filter((art) => {
      if (categoryFilter !== "all" && art.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        art.title.toLowerCase().includes(q) ||
        art.summary.toLowerCase().includes(q) ||
        art.source.toLowerCase().includes(q)
      );
    });
  }, [articles, categoryFilter, search]);

  useEffect(() => {
    if (askBodyRef.current) {
      askBodyRef.current.scrollTop = askBodyRef.current.scrollHeight;
    }
  }, [chatMessages]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed) return;
    setQuestion("");
    onSubmitQuestion(trimmed);
  };

  return (
    <aside className="rail-panel" aria-label="Live news wire and anchor Q&A">
      <div className="rail-tabs" role="tablist">
        <button
          id="tab-wire"
          type="button"
          role="tab"
          aria-selected={activeTab === "wire"}
          className={`rail-tab ${activeTab === "wire" ? "is-active" : ""}`}
          onClick={() => onTabChange("wire")}
        >
          Live Wire
          <span id="wire-count-pill" className="count-pill">
            {filteredArticles.length}
          </span>
        </button>

        <button
          id="tab-ask"
          type="button"
          role="tab"
          aria-selected={activeTab === "ask"}
          className={`rail-tab ${activeTab === "ask" ? "is-active" : ""}`}
          onClick={() => onTabChange("ask")}
        >
          Ask Anchor
        </button>
      </div>

      {activeTab === "wire" ? (
        <div id="pane-wire" className="rail-pane" role="tabpanel">
          <div className="wire-toolbar">
            <input
              id="input-wire-search"
              className="wire-search"
              type="search"
              placeholder="Filter headlines or sources..."
              aria-label="Filter live news wire"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button
              id="btn-refresh-wire"
              className="btn-micro"
              type="button"
              onClick={onRefreshWire}
              disabled={isLoadingWire}
            >
              {isLoadingWire ? "..." : "Refresh"}
            </button>
          </div>

          <div id="wire-list" className="wire-list">
            {isLoadingWire && articles.length === 0 ? (
              <div className="skeleton-stack">
                <div className="skeleton-card" />
                <div className="skeleton-card" />
              </div>
            ) : filteredArticles.length === 0 ? (
              <p style={{ color: "var(--ink-muted)", fontSize: "0.86rem", padding: "18px 0" }}>
                No wire stories match your current filter.
              </p>
            ) : (
              filteredArticles.map((art) => (
                <article key={art.id} className="wire-item">
                  <div className="wire-meta">
                    <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                      <span className={`cat-tag ${art.category}`}>
                        {art.category === "tech_ai" ? "Tech" : "World"}
                      </span>
                      <span className="wire-source">{art.source}</span>
                    </div>
                    <span className="wire-time">{formatRelativeTime(art.published)}</span>
                  </div>
                  <h3 className="wire-title">{art.title}</h3>
                  <p className="wire-summary">{art.summary}</p>
                  <div className="wire-actions">
                    <button
                      className="btn-micro is-accent"
                      type="button"
                      onClick={() => onListenArticle(art)}
                    >
                      &#9654; Listen
                    </button>
                    <button className="btn-micro" type="button" onClick={() => onAskArticle(art)}>
                      Ask
                    </button>
                    <a
                      className="source-link"
                      href={art.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Source &#8599;
                    </a>
                  </div>
                </article>
              ))
            )}
          </div>
        </div>
      ) : (
        <div id="pane-ask" className="rail-pane" role="tabpanel">
          {askContextTitle && (
            <div id="ask-context-banner" className="ask-context-banner">
              <span>
                Topic: {askContextTitle.slice(0, 58)}
                {askContextTitle.length > 58 ? "..." : ""}
              </span>
              <button
                id="btn-clear-ask-context"
                className="btn-micro"
                type="button"
                onClick={onClearAskContext}
              >
                Clear
              </button>
            </div>
          )}

          <div ref={askBodyRef} id="ask-messages" className="ask-body">
            <div className="ask-welcome">
              <strong>Ask the Dispatch Anchor</strong>
              Ask follow-up questions about today&apos;s briefing or any wire headline. Every answer can be read aloud.
              <div className="prompt-chips">
                {STARTER_PROMPTS.map((item) => (
                  <button
                    key={item.label}
                    className="prompt-chip"
                    type="button"
                    onClick={() => onSubmitQuestion(item.prompt)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {chatMessages.map((msg) => (
              <div key={msg.id} className={`chat-msg ${msg.role}`}>
                <div>{msg.text}</div>
                {msg.role === "agent" && (
                  <div className="chat-agent-footer">
                    <button
                      type="button"
                      className="btn-micro is-accent"
                      onClick={() => onListenAnswer(msg.spokenAnswer || msg.text)}
                    >
                      &#9654; Read Aloud
                    </button>
                    {msg.sources && msg.sources.length > 0 && (
                      <div className="chat-sources">
                        {msg.sources.slice(0, 3).map((s, idx) => (
                          <a
                            key={idx}
                            className="chat-source-pill"
                            href={s.url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {s.source || "Source"}
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          <form id="ask-form" className="ask-form" onSubmit={handleSubmit}>
            <input
              id="input-ask"
              className="ask-input"
              type="text"
              placeholder="Ask a follow-up question..."
              aria-label="Ask the news anchor"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              required
            />
            <button id="btn-ask-submit" className="btn-primary" type="submit" disabled={isAsking}>
              {isAsking ? "..." : "Ask"}
            </button>
          </form>
        </div>
      )}
    </aside>
  );
}
