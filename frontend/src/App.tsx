import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { ChapterList } from "./components/ChapterList";
import { EditionControls } from "./components/EditionControls";
import { LiveWireRail } from "./components/LiveWireRail";
import { Masthead } from "./components/Masthead";
import { MiniAudioDock } from "./components/MiniAudioDock";
import { StudioConsole } from "./components/StudioConsole";
import { StudioDrawer } from "./components/StudioDrawer";
import { useAudioPlayer } from "./hooks/useAudioPlayer";
import type {
  Article,
  Briefing,
  BriefingLength,
  BriefingStyle,
  Category,
  CategoryFilter,
  ChatMessage,
  FeedSource,
  VoicePreset,
} from "./types";

export default function App() {
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [geminiVoices, setGeminiVoices] = useState<VoicePreset[]>([]);
  const [runtimeLabel, setRuntimeLabel] = useState("Java + React");

  const [category, setCategory] = useState<CategoryFilter>("all");
  const [style, setStyle] = useState<BriefingStyle>("morning_brief");
  const [length, setLength] = useState<BriefingLength>("standard");
  const [focusTopic, setFocusTopic] = useState("");

  const [feeds, setFeeds] = useState<FeedSource[]>([]);
  const [articles, setArticles] = useState<Article[]>([]);
  const [isLoadingWire, setIsLoadingWire] = useState(true);

  const [briefing, setBriefing] = useState<Briefing | null>(null);
  const [isProducing, setIsProducing] = useState(true);
  const [briefingError, setBriefingError] = useState<string | null>(null);

  const [railTab, setRailTab] = useState<"wire" | "ask">("wire");
  const [askArticleId, setAskArticleId] = useState<string | null>(null);
  const [askContextTitle, setAskContextTitle] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [isAsking, setIsAsking] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [consoleVisible, setConsoleVisible] = useState(true);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const consoleRef = useRef<HTMLElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 3200);
  }, []);

  const player = useAudioPlayer({
    briefing,
    geminiConfigured,
    geminiVoices,
    onNotify: showToast,
  });

  const loadArticles = useCallback(
    async (forceRefresh = false) => {
      setIsLoadingWire(true);
      try {
        const res = await api.getArticles("all", forceRefresh, 50);
        setArticles(res.articles || []);
        if (forceRefresh) {
          showToast(`Wire refreshed (${res.articles.length} stories)`);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Failed to load wire");
      } finally {
        setIsLoadingWire(false);
      }
    },
    [showToast]
  );

  const produceBriefing = useCallback(
    async (
      opts?: {
        cat?: CategoryFilter;
        st?: BriefingStyle;
        len?: BriefingLength;
        topic?: string;
        forceRefresh?: boolean;
      }
    ) => {
      player.stop();
      setIsProducing(true);
      setBriefingError(null);
      try {
        const result = await api.createBriefing({
          category: opts?.cat ?? category,
          style: opts?.st ?? style,
          length: opts?.len ?? length,
          focus_topic: (opts?.topic ?? focusTopic).trim() || null,
          force_refresh: Boolean(opts?.forceRefresh),
        });
        setBriefing(result);
        showToast("Fresh audio briefing ready");
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Could not produce briefing";
        setBriefingError(msg);
        showToast(msg);
      } finally {
        setIsProducing(false);
      }
    },
    [category, focusTopic, length, player, showToast, style]
  );

  // Initial load
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [health, feedList] = await Promise.all([api.getHealth(), api.listFeeds()]);
        if (!active) return;
        setGeminiConfigured(Boolean(health.gemini_configured));
        setGeminiVoices(health.voices || []);
        if (health.runtime) setRuntimeLabel(health.runtime);
        setFeeds(feedList);
        await Promise.all([
          loadArticles(false),
          produceBriefing({ cat: "all", st: "morning_brief", len: "standard", topic: "", forceRefresh: false }),
        ]);
      } catch (err) {
        if (!active) return;
        const msg = err instanceof Error ? err.message : "Startup error";
        setBriefingError(msg);
        setIsProducing(false);
        showToast(msg);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sticky mini-dock observer
  useEffect(() => {
    const el = consoleRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => setConsoleVisible(Boolean(entries[0]?.isIntersecting)),
      { threshold: 0.1 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Escape key closes drawer
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handleCategoryChange = (nextCat: CategoryFilter) => {
    setCategory(nextCat);
    produceBriefing({ cat: nextCat, forceRefresh: false });
  };

  const handleAskAbout = (articleId: string | null, headline: string) => {
    setAskArticleId(articleId);
    setAskContextTitle(headline);
    setRailTab("ask");
  };

  const handleSubmitQuestion = async (question: string) => {
    setRailTab("ask");
    const userMsg: ChatMessage = { id: `u_${Date.now()}`, role: "user", text: question };
    setChatMessages((prev) => [...prev, userMsg]);
    setIsAsking(true);

    try {
      const resp = await api.askAnchor({
        question,
        briefing_id: briefing?.id ?? null,
        article_id: askArticleId,
      });
      setChatMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: "agent",
          text: resp.answer,
          spokenAnswer: resp.spoken_answer,
          sources: resp.sources,
        },
      ]);
    } catch (err) {
      setChatMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: "agent",
          text: `Sorry, I couldn't reach the newsroom desk: ${
            err instanceof Error ? err.message : "Unknown error"
          }`,
        },
      ]);
    } finally {
      setIsAsking(false);
    }
  };

  const handleSaveApiKey = async (apiKey: string) => {
    try {
      const res = await api.setApiKey(apiKey);
      setGeminiConfigured(Boolean(res.gemini_configured));
      setDrawerOpen(false);
      showToast(
        res.gemini_configured
          ? "Gemini API connected! Regenerating AI briefing..."
          : "Gemini API key cleared (Local RSS mode)"
      );
      produceBriefing({ forceRefresh: false });
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not save key");
    }
  };

  const handleAddFeed = async (name: string, url: string, cat: Category) => {
    try {
      const feed = await api.addFeed(name, url, cat);
      setFeeds((prev) => [...prev, feed]);
      showToast(`Added ${feed.name} — refreshing wire...`);
      await loadArticles(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not add feed");
    }
  };

  const handleToggleFeed = async (feed: FeedSource, enabled: boolean) => {
    try {
      await api.toggleFeed(feed.id, enabled);
      setFeeds((prev) => prev.map((f) => (f.id === feed.id ? { ...f, enabled } : f)));
      showToast(`${feed.name} ${enabled ? "enabled" : "paused"}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not update feed");
    }
  };

  const handleDeleteFeed = async (feed: FeedSource) => {
    try {
      await api.deleteFeed(feed.id);
      setFeeds((prev) => prev.filter((f) => f.id !== feed.id));
      showToast(`Removed ${feed.name}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not delete feed");
    }
  };

  const currentSeg = briefing?.segments[player.currentSegmentIdx];
  const miniTitle = player.singleClipLabel || currentSeg?.headline || "Dispatch Audio";
  const miniSub = player.singleClipLabel
    ? "Instant Audio Readout"
    : currentSeg
    ? `${
        currentSeg.kind === "intro"
          ? "Intro"
          : currentSeg.kind === "outro"
          ? "Outro"
          : `Ch ${String(currentSeg.chapter_number ?? 1).padStart(2, "0")}`
      } · ${briefing?.edition_title ?? ""}`
    : "";

  return (
    <>
      <Masthead
        geminiConfigured={geminiConfigured}
        runtimeLabel={runtimeLabel}
        onOpenDrawer={() => setDrawerOpen(true)}
      />

      <EditionControls
        category={category}
        style={style}
        length={length}
        focusTopic={focusTopic}
        isProducing={isProducing}
        onCategoryChange={handleCategoryChange}
        onStyleChange={setStyle}
        onLengthChange={setLength}
        onFocusTopicChange={setFocusTopic}
        onProduce={() => produceBriefing({ forceRefresh: true })}
      />

      <main className="workspace">
        <section aria-label="Audio briefing player and script">
          <StudioConsole
            consoleRef={consoleRef}
            briefing={briefing}
            isProducing={isProducing}
            errorMsg={briefingError}
            geminiConfigured={geminiConfigured}
            geminiVoices={geminiVoices}
            browserVoices={player.browserVoices}
            audioEngine={player.audioEngine}
            selectedVoice={player.selectedVoice}
            speed={player.speed}
            currentSegmentIdx={player.currentSegmentIdx}
            isPlaying={player.isPlaying}
            isLoadingAudio={player.isLoadingAudio}
            singleClipLabel={player.singleClipLabel}
            onTogglePlay={player.togglePlayPause}
            onPrev={() => player.playFromSegment(player.currentSegmentIdx - 1)}
            onNext={() => player.playFromSegment(player.currentSegmentIdx + 1)}
            onJumpToSegment={(idx) => player.playFromSegment(idx)}
            onEngineChange={player.setAudioEngine}
            onVoiceChange={player.setSelectedVoice}
            onSpeedChange={player.setSpeed}
          />

          <ChapterList
            briefing={briefing}
            isProducing={isProducing}
            errorMsg={briefingError}
            currentSegmentIdx={player.currentSegmentIdx}
            isPlaying={player.isPlaying}
            singleClipActive={Boolean(player.singleClipLabel)}
            onPlayFrom={(idx) => player.playFromSegment(idx)}
            onAskAbout={handleAskAbout}
          />
        </section>

        <LiveWireRail
          activeTab={railTab}
          onTabChange={setRailTab}
          articles={articles}
          categoryFilter={category}
          isLoadingWire={isLoadingWire}
          onRefreshWire={() => loadArticles(true)}
          onListenArticle={(art) =>
            player.playSingleClip(
              `${art.source}: ${art.title}`,
              `From ${art.source}: ${art.title}. ${art.summary}`
            )
          }
          onAskArticle={(art) => handleAskAbout(art.id, art.title)}
          askContextTitle={askContextTitle}
          onClearAskContext={() => {
            setAskArticleId(null);
            setAskContextTitle(null);
          }}
          chatMessages={chatMessages}
          isAsking={isAsking}
          onSubmitQuestion={handleSubmitQuestion}
          onListenAnswer={(spoken) => player.playSingleClip("Anchor Answer", spoken)}
        />
      </main>

      <MiniAudioDock
        visible={!consoleVisible && Boolean(briefing)}
        isPlaying={player.isPlaying}
        title={miniTitle}
        subtitle={miniSub}
        onTogglePlay={player.togglePlayPause}
        onPrev={() => player.playFromSegment(player.currentSegmentIdx - 1)}
        onNext={() => player.playFromSegment(player.currentSegmentIdx + 1)}
      />

      <StudioDrawer
        isOpen={drawerOpen}
        feeds={feeds}
        onClose={() => setDrawerOpen(false)}
        onSaveApiKey={handleSaveApiKey}
        onAddFeed={handleAddFeed}
        onToggleFeed={handleToggleFeed}
        onDeleteFeed={handleDeleteFeed}
      />

      <div id="toast" className={`toast ${toastMsg ? "is-visible" : ""}`} role="status" aria-live="polite">
        {toastMsg || ""}
      </div>
    </>
  );
}
