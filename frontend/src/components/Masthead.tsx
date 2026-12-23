interface MastheadProps {
  geminiConfigured: boolean;
  runtimeLabel: string;
  onOpenDrawer: () => void;
}

export function Masthead({ geminiConfigured, runtimeLabel, onOpenDrawer }: MastheadProps) {
  const dateLabel = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  return (
    <header className="masthead">
      <div className="masthead-inner">
        <div className="brand-lockup">
          <div className="brand-kicker">
            <span id="masthead-date">{dateLabel}</span>
            <span>&middot;</span>
            <span>Tech &amp; AI + World Affairs</span>
            {runtimeLabel && (
              <>
                <span>&middot;</span>
                <span>{runtimeLabel}</span>
              </>
            )}
          </div>
          <h1 className="brand-title">
            Dispatch
            <span className="brand-edition-tag">AI Audio Newsroom</span>
          </h1>
        </div>

        <div className="masthead-actions">
          <button
            id="btn-gemini-status"
            className={`status-chip ${geminiConfigured ? "is-connected" : ""}`}
            type="button"
            onClick={onOpenDrawer}
            title="Configure Gemini API key and voices"
          >
            <span className="status-dot" aria-hidden="true" />
            <span>{geminiConfigured ? "Gemini Connected" : "Connect Gemini Key"}</span>
          </button>

          <button id="btn-open-sources" className="btn-outline" type="button" onClick={onOpenDrawer}>
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M4 11a9 9 0 0 1 9 9" />
              <path d="M4 4a16 16 0 0 1 16 16" />
              <circle cx="5" cy="19" r="1" />
            </svg>
            Sources &amp; Studio
          </button>
        </div>
      </div>
    </header>
  );
}
