import type {
  ArticlesResponse,
  AskResponse,
  Briefing,
  BriefingLength,
  BriefingStyle,
  Category,
  CategoryFilter,
  FeedSource,
  HealthResponse,
} from "./types";

async function apiJson<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (err?.detail) detail = err.detail;
      else if (err?.message) detail = err.message;
    } catch {
      // ignore non-JSON error bodies
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getHealth: () => apiJson<HealthResponse>("/api/health"),

  setApiKey: (apiKey: string) =>
    apiJson<{ gemini_configured: boolean; text_model: string; tts_model: string }>("/api/config/key", {
      method: "POST",
      body: JSON.stringify({ api_key: apiKey }),
    }),

  listFeeds: () => apiJson<FeedSource[]>("/api/feeds"),

  addFeed: (name: string, url: string, category: Category) =>
    apiJson<FeedSource>("/api/feeds", {
      method: "POST",
      body: JSON.stringify({ name, url, category }),
    }),

  toggleFeed: (feedId: string, enabled: boolean) =>
    apiJson<FeedSource>(`/api/feeds/${encodeURIComponent(feedId)}`, {
      method: "PATCH",
      body: JSON.stringify({ enabled }),
    }),

  deleteFeed: (feedId: string) =>
    apiJson<{ deleted: boolean; id: string }>(`/api/feeds/${encodeURIComponent(feedId)}`, {
      method: "DELETE",
    }),

  getArticles: (category: CategoryFilter = "all", refresh = false, limit = 50) =>
    apiJson<ArticlesResponse>(
      `/api/articles?category=${encodeURIComponent(category)}&refresh=${refresh}&limit=${limit}`
    ),

  createBriefing: (payload: {
    category: CategoryFilter;
    style: BriefingStyle;
    length: BriefingLength;
    focus_topic?: string | null;
    force_refresh?: boolean;
  }) =>
    apiJson<Briefing>("/api/briefing", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  askAnchor: (payload: { question: string; briefing_id?: string | null; article_id?: string | null }) =>
    apiJson<AskResponse>("/api/ask", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  synthesizeTts: async (text: string, voice: string): Promise<Blob> => {
    const res = await fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, voice }),
    });
    if (!res.ok) {
      throw new Error(`TTS failed (${res.status})`);
    }
    return res.blob();
  },
};
