import { useState } from "react";
import type { Category, FeedSource } from "../types";

interface StudioDrawerProps {
  isOpen: boolean;
  feeds: FeedSource[];
  onClose: () => void;
  onSaveApiKey: (apiKey: string) => Promise<void>;
  onAddFeed: (name: string, url: string, category: Category) => Promise<void>;
  onToggleFeed: (feed: FeedSource, enabled: boolean) => Promise<void>;
  onDeleteFeed: (feed: FeedSource) => Promise<void>;
}

export function StudioDrawer({
  isOpen,
  feeds,
  onClose,
  onSaveApiKey,
  onAddFeed,
  onToggleFeed,
  onDeleteFeed,
}: StudioDrawerProps) {
  const [apiKey, setApiKey] = useState("");
  const [feedName, setFeedName] = useState("");
  const [feedUrl, setFeedUrl] = useState("");
  const [feedCat, setFeedCat] = useState<Category>("tech_ai");

  const handleSaveKey = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveApiKey(apiKey.trim());
    setApiKey("");
  };

  const handleAddFeed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedName.trim() || !feedUrl.trim()) return;
    await onAddFeed(feedName.trim(), feedUrl.trim(), feedCat);
    setFeedName("");
    setFeedUrl("");
  };

  return (
    <>
      <div
        id="drawer-backdrop"
        className={`drawer-backdrop ${isOpen ? "is-open" : ""}`}
        onClick={onClose}
      />
      <aside
        id="studio-drawer"
        className={`drawer ${isOpen ? "is-open" : ""}`}
        aria-label="Studio settings and RSS sources"
        aria-hidden={!isOpen}
      >
        <div className="drawer-header">
          <h2 className="drawer-title">Studio &amp; Sources</h2>
          <button id="btn-close-drawer" className="btn-outline" type="button" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="drawer-content">
          <section className="drawer-card">
            <h3>Google Gemini API (Java GenAI SDK)</h3>
            <p>
              Connect a Gemini API key to unlock AI-curated podcast scripting (<code>gemini-2.5-flash</code>),
              interactive Q&amp;A, and studio neural voices (<code>gemini-2.5-flash-preview-tts</code>).
              Stored in Spring Boot memory for this session (or set <code>GEMINI_API_KEY</code> in the environment).
            </p>
            <form id="form-api-key" className="field-stack" onSubmit={handleSaveKey}>
              <input
                id="input-api-key"
                className="text-input"
                type="password"
                placeholder="AIza... (leave empty to clear)"
                autoComplete="off"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
              />
              <button id="btn-save-key" className="btn-primary" type="submit">
                Save Gemini Key
              </button>
            </form>
          </section>

          <section className="drawer-card">
            <h3>Add Custom RSS Feed</h3>
            <p>Subscribe to any publication, newsletter RSS, or subreddit feed.</p>
            <form id="form-add-feed" className="field-stack" onSubmit={handleAddFeed}>
              <input
                id="input-feed-name"
                className="text-input"
                type="text"
                placeholder="Publication name (e.g. Wired AI)"
                value={feedName}
                onChange={(e) => setFeedName(e.target.value)}
                required
              />
              <input
                id="input-feed-url"
                className="text-input"
                type="url"
                placeholder="https://example.com/feed.xml"
                value={feedUrl}
                onChange={(e) => setFeedUrl(e.target.value)}
                required
              />
              <select
                id="select-feed-category"
                className="control-select"
                aria-label="Feed category"
                value={feedCat}
                onChange={(e) => setFeedCat(e.target.value as Category)}
              >
                <option value="tech_ai">Tech &amp; AI</option>
                <option value="world">World &amp; General News</option>
              </select>
              <button id="btn-add-feed" className="btn-outline" type="submit">
                Add Feed Source
              </button>
            </form>
          </section>

          <section className="drawer-card">
            <h3>Active News Sources</h3>
            <p>Toggle sources included when producing your briefing.</p>
            <div id="drawer-feeds-list">
              {feeds.map((feed) => (
                <div key={feed.id} className="feed-row">
                  <label className="feed-info" style={{ cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={feed.enabled}
                      onChange={(e) => onToggleFeed(feed, e.target.checked)}
                    />
                    <span className={`cat-tag ${feed.category}`}>
                      {feed.category === "tech_ai" ? "Tech" : "World"}
                    </span>
                    <span className="feed-name" title={feed.url}>
                      {feed.name}
                    </span>
                  </label>
                  {feed.is_custom && (
                    <button
                      className="btn-micro"
                      type="button"
                      onClick={() => onDeleteFeed(feed)}
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      </aside>
    </>
  );
}
