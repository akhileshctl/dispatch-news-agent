import type { BriefingLength, BriefingStyle, CategoryFilter } from "../types";

interface EditionControlsProps {
  category: CategoryFilter;
  style: BriefingStyle;
  length: BriefingLength;
  focusTopic: string;
  isProducing: boolean;
  onCategoryChange: (cat: CategoryFilter) => void;
  onStyleChange: (style: BriefingStyle) => void;
  onLengthChange: (length: BriefingLength) => void;
  onFocusTopicChange: (val: string) => void;
  onProduce: () => void;
}

const CATEGORIES: { id: CategoryFilter; elId: string; label: string }[] = [
  { id: "all", elId: "cat-all", label: "All Editions" },
  { id: "tech_ai", elId: "cat-tech", label: "Tech & AI" },
  { id: "world", elId: "cat-world", label: "World News" },
];

export function EditionControls({
  category,
  style,
  length,
  focusTopic,
  isProducing,
  onCategoryChange,
  onStyleChange,
  onLengthChange,
  onFocusTopicChange,
  onProduce,
}: EditionControlsProps) {
  return (
    <section className="controls-bar" aria-label="Briefing producer controls">
      <div className="controls-inner">
        <div className="controls-left">
          <div className="segmented" role="group" aria-label="News topic filter">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                id={c.elId}
                type="button"
                className={`segmented-btn ${category === c.id ? "is-active" : ""}`}
                onClick={() => onCategoryChange(c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>

          <select
            id="select-style"
            className="control-select"
            aria-label="Briefing style"
            value={style}
            onChange={(e) => onStyleChange(e.target.value as BriefingStyle)}
          >
            <option value="morning_brief">Morning Brief</option>
            <option value="deep_dive">Deep Dive</option>
            <option value="quick_headlines">Quick Headlines</option>
          </select>

          <select
            id="select-length"
            className="control-select"
            aria-label="Briefing length"
            value={length}
            onChange={(e) => onLengthChange(e.target.value as BriefingLength)}
          >
            <option value="short">~2 min (3 stories)</option>
            <option value="standard">~4 min (5 stories)</option>
            <option value="extended">~6 min (7 stories)</option>
          </select>
        </div>

        <div className="controls-right">
          <input
            id="input-focus-topic"
            className="focus-input"
            type="text"
            placeholder="Focus topic (e.g. robotics, climate)..."
            aria-label="Optional focus topic"
            value={focusTopic}
            onChange={(e) => onFocusTopicChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onProduce();
              }
            }}
          />
          <button
            id="btn-produce-briefing"
            className="btn-primary"
            type="button"
            disabled={isProducing}
            onClick={onProduce}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
              <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              <line x1="12" x2="12" y1="19" y2="22" />
            </svg>
            <span>{isProducing ? "Producing..." : "Produce Briefing"}</span>
          </button>
        </div>
      </div>
    </section>
  );
}
