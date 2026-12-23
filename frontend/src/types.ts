export type Category = "tech_ai" | "world";
export type CategoryFilter = "all" | Category;
export type BriefingStyle = "morning_brief" | "deep_dive" | "quick_headlines";
export type BriefingLength = "short" | "standard" | "extended";
export type AudioEngine = "browser" | "gemini";

export interface VoicePreset {
  id: string;
  label: string;
  tone: string;
}

export interface HealthResponse {
  status: string;
  gemini_configured: boolean;
  text_model: string;
  tts_model: string;
  voices: VoicePreset[];
  feed_count: number;
  enabled_feed_count: number;
  runtime: string;
}

export interface FeedSource {
  id: string;
  name: string;
  url: string;
  category: Category;
  enabled: boolean;
  is_custom: boolean;
}

export interface Article {
  id: string;
  title: string;
  summary: string;
  url: string;
  source: string;
  category: Category;
  published: string;
  published_ts: number;
  image_url?: string | null;
}

export interface ArticlesResponse {
  articles: Article[];
  count: number;
  used_fallback: boolean;
  feed_errors: Record<string, string>;
}

export interface BriefingSegment {
  id: string;
  kind: "intro" | "story" | "outro";
  chapter_number?: number | null;
  category?: Category | null;
  headline: string;
  spoken_script: string;
  key_takeaways: string[];
  source_name?: string | null;
  source_url?: string | null;
  estimated_seconds: number;
}

export interface Briefing {
  id: string;
  edition_title: string;
  subtitle: string;
  generated_at: string;
  category_filter: CategoryFilter;
  style: BriefingStyle;
  length: BriefingLength;
  total_estimated_seconds: number;
  powered_by: "gemini" | "local_fallback";
  model_name: string;
  live_article_count: number;
  used_fallback_articles: boolean;
  segments: BriefingSegment[];
  source_articles: Article[];
}

export interface AskSource {
  title: string;
  source: string;
  url: string;
}

export interface AskResponse {
  answer: string;
  spoken_answer: string;
  sources: AskSource[];
  powered_by: "gemini" | "local_fallback";
}

export interface ChatMessage {
  id: string;
  role: "user" | "agent";
  text: string;
  spokenAnswer?: string;
  sources?: AskSource[];
}
