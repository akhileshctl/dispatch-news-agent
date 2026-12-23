import type { Briefing, BriefingSegment } from "../types";
import { categoryLabel, formatDuration } from "../utils";

interface ChapterListProps {
  briefing: Briefing | null;
  isProducing: boolean;
  errorMsg: string | null;
  currentSegmentIdx: number;
  isPlaying: boolean;
  singleClipActive: boolean;
  onPlayFrom: (idx: number) => void;
  onAskAbout: (articleId: string | null, headline: string) => void;
}

export function ChapterList({
  briefing,
  isProducing,
  errorMsg,
  currentSegmentIdx,
  isPlaying,
  singleClipActive,
  onPlayFrom,
  onAskAbout,
}: ChapterListProps) {
  const findArticleId = (seg: BriefingSegment): string | null => {
    if (!briefing) return null;
    const match = briefing.source_articles.find(
      (a) => a.url === seg.source_url || a.title === seg.headline
    );
    return match ? match.id : null;
  };

  return (
    <>
      <div className="section-header">
        <h2 className="section-title">Broadcast Script &amp; Chapters</h2>
        <span id="chapters-meta" className="section-meta">
          {briefing
            ? `${briefing.segments.length} segments · ${briefing.live_article_count} wire items scanned${
                briefing.used_fallback_articles ? " (Offline Preview)" : ""
              }`
            : "Loading segments..."}
        </span>
      </div>

      <div id="chapters-list" className="chapters-list">
        {isProducing ? (
          <div className="skeleton-stack">
            <div className="skeleton-card" />
            <div className="skeleton-card" />
            <div className="skeleton-card" />
          </div>
        ) : errorMsg ? (
          <p style={{ color: "var(--accent-vermilion)", fontSize: "0.9rem" }}>{errorMsg}</p>
        ) : briefing ? (
          briefing.segments.map((seg, idx) => {
            const isActive = !singleClipActive && idx === currentSegmentIdx;
            const numLabel =
              seg.kind === "intro"
                ? "INTRO"
                : seg.kind === "outro"
                ? "SIGN-OFF"
                : `CHAPTER ${String(seg.chapter_number ?? idx).padStart(2, "0")}`;

            return (
              <article
                key={seg.id}
                className={`chapter-card ${isActive ? "is-active" : ""}`}
                data-seg-idx={idx}
              >
                <div className="chapter-head">
                  <div className="chapter-badges">
                    <span className="chapter-num">{numLabel}</span>
                    {seg.category && (
                      <span className={`cat-tag ${seg.category}`}>{categoryLabel(seg.category)}</span>
                    )}
                    {isActive && isPlaying && (
                      <span className="playing-indicator">Now Playing</span>
                    )}
                  </div>
                  <span className="chapter-duration">{formatDuration(seg.estimated_seconds)}</span>
                </div>

                <h3 className="chapter-headline">{seg.headline}</h3>
                <p className="chapter-script">{seg.spoken_script}</p>

                {seg.key_takeaways && seg.key_takeaways.length > 0 && (
                  <ul className="takeaways-list">
                    {seg.key_takeaways.map((item, tIdx) => (
                      <li key={tIdx}>{item}</li>
                    ))}
                  </ul>
                )}

                <div className="chapter-actions">
                  <div className="chapter-btn-group">
                    <button
                      className="btn-micro is-accent"
                      type="button"
                      onClick={() => onPlayFrom(idx)}
                    >
                      &#9654; Play from here
                    </button>
                    {seg.kind === "story" && (
                      <button
                        className="btn-micro"
                        type="button"
                        onClick={() => onAskAbout(findArticleId(seg), seg.headline)}
                      >
                        Ask Anchor
                      </button>
                    )}
                  </div>

                  {seg.source_url && seg.source_name && (
                    <a
                      className="source-link"
                      href={seg.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Read at {seg.source_name} &#8599;
                    </a>
                  )}
                </div>
              </article>
            );
          })
        ) : null}
      </div>
    </>
  );
}
