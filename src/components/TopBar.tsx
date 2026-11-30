interface TopBarProps {
  search: React.ReactNode;
  showLabels: boolean;
  showScores: boolean;
  onToggleLabels: () => void;
  onToggleScores: () => void;
  onOpenSettings: () => void;
  onOpenSidebar: () => void;
  liveConnected: boolean;
  matchCount: number;
}

export default function TopBar({
  search,
  showLabels,
  showScores,
  onToggleLabels,
  onToggleScores,
  onOpenSettings,
  onOpenSidebar,
  liveConnected,
  matchCount,
}: TopBarProps) {
  return (
    <header className="topbar">
      <div className="brand">
        <svg className="brand__mark" viewBox="0 0 40 40" aria-hidden="true">
          <circle cx="20" cy="20" r="18" className="brand__ring" />
          <path d="M11 26 19 11l4 9 6-4" className="brand__line" />
          <circle cx="11" cy="26" r="2.2" className="brand__node" />
          <circle cx="19" cy="11" r="2.6" className="brand__node brand__node--hot" />
          <circle cx="23" cy="20" r="1.8" className="brand__node" />
          <circle cx="29" cy="16" r="2" className="brand__node" />
        </svg>
        <div className="brand__text">
          <span className="brand__name">CineVerse Atlas</span>
          <span className="brand__tag">Movie &amp; TV universe map</span>
        </div>
      </div>

      <div className="topbar__search">{search}</div>

      <div className="topbar__actions">
        <span className={`live-dot${liveConnected ? ' is-live' : ''}`}>
          <span className="live-dot__dot" />
          {liveConnected ? 'Live TMDB' : 'Demo mode'}
        </span>
        <button
          type="button"
          className={`chip-button${showLabels ? ' is-active' : ''}`}
          aria-pressed={showLabels}
          onClick={onToggleLabels}
          title="Toggle cluster labels (L)"
        >
          Labels
          <kbd>L</kbd>
        </button>
        <button
          type="button"
          className={`chip-button${showScores ? ' is-active' : ''}`}
          aria-pressed={showScores}
          onClick={onToggleScores}
          title="Show similarity scores on connection lines"
        >
          Scores
        </button>
        <button type="button" className="icon-button" onClick={onOpenSidebar} aria-label="Open filters" title="Filters">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M3 5h14M6 10h8M8.5 15h3" />
          </svg>
        </button>
        <button type="button" className="icon-button" onClick={onOpenSettings} aria-label="API settings" title="API settings">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="10" cy="10" r="2.7" />
            <path d="M10 2.6v2.2M10 15.2v2.2M2.6 10h2.2M15.2 10h2.2M4.8 4.8l1.6 1.6M13.6 13.6l1.6 1.6M15.2 4.8l-1.6 1.6M6.4 13.6l-1.6 1.6" />
          </svg>
        </button>
        <span className="topbar__count" aria-live="polite">
          {matchCount.toLocaleString()} titles
        </span>
      </div>
    </header>
  );
}
