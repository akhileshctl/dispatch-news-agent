interface MiniAudioDockProps {
  visible: boolean;
  isPlaying: boolean;
  title: string;
  subtitle: string;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
}

export function MiniAudioDock({
  visible,
  isPlaying,
  title,
  subtitle,
  onTogglePlay,
  onPrev,
  onNext,
}: MiniAudioDockProps) {
  return (
    <div id="mini-dock" className={`mini-dock ${visible ? "is-visible" : ""}`} aria-label="Compact audio controls">
      <div className="mini-dock-left">
        <button
          id="btn-mini-play"
          className="mini-dock-play"
          type="button"
          aria-label={isPlaying ? "Pause" : "Play"}
          onClick={onTogglePlay}
        >
          {isPlaying ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
              <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
            </svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
              <path d="M8 5v14l11-7z" />
            </svg>
          )}
        </button>
        <div style={{ minWidth: 0 }}>
          <div className="mini-dock-title">{title}</div>
          <div className="mini-dock-sub">{subtitle}</div>
        </div>
      </div>

      <div className="mini-dock-controls">
        <button className="btn-transport-sm" type="button" aria-label="Previous chapter" onClick={onPrev}>
          &lsaquo;
        </button>
        <button className="btn-transport-sm" type="button" aria-label="Next chapter" onClick={onNext}>
          &rsaquo;
        </button>
      </div>
    </div>
  );
}
