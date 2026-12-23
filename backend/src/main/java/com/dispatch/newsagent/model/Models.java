package com.dispatch.newsagent.model;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.Map;

public final class Models {

    private Models() {}

    public record VoicePreset(String id, String label, String tone) {}

    public record FeedSource(
            String id,
            String name,
            String url,
            String category,
            boolean enabled,
            @JsonProperty("is_custom") boolean isCustom
    ) {}

    public record AddFeedRequest(
            @NotBlank @Size(max = 80) String name,
            @NotBlank @Size(max = 500) String url,
            String category
    ) {}

    public record ToggleFeedRequest(boolean enabled) {}

    public record Article(
            String id,
            String title,
            String summary,
            String url,
            String source,
            String category,
            String published,
            @JsonProperty("published_ts") long publishedTs,
            @JsonProperty("image_url") String imageUrl
    ) {}

    public record ArticlesResponse(
            List<Article> articles,
            int count,
            @JsonProperty("used_fallback") boolean usedFallback,
            @JsonProperty("feed_errors") Map<String, String> feedErrors
    ) {}

    public record BriefingSegment(
            String id,
            String kind,
            @JsonProperty("chapter_number") Integer chapterNumber,
            String category,
            String headline,
            @JsonProperty("spoken_script") String spokenScript,
            @JsonProperty("key_takeaways") List<String> keyTakeaways,
            @JsonProperty("source_name") String sourceName,
            @JsonProperty("source_url") String sourceUrl,
            @JsonProperty("estimated_seconds") int estimatedSeconds
    ) {}

    public record Briefing(
            String id,
            @JsonProperty("edition_title") String editionTitle,
            String subtitle,
            @JsonProperty("generated_at") String generatedAt,
            @JsonProperty("category_filter") String categoryFilter,
            String style,
            String length,
            @JsonProperty("total_estimated_seconds") int totalEstimatedSeconds,
            @JsonProperty("powered_by") String poweredBy,
            @JsonProperty("model_name") String modelName,
            @JsonProperty("live_article_count") int liveArticleCount,
            @JsonProperty("used_fallback_articles") boolean usedFallbackArticles,
            List<BriefingSegment> segments,
            @JsonProperty("source_articles") List<Article> sourceArticles
    ) {}

    public record BriefingRequest(
            String category,
            String style,
            String length,
            @JsonProperty("focus_topic") String focusTopic,
            @JsonProperty("force_refresh") boolean forceRefresh
    ) {}

    public record TTSRequest(
            @NotBlank @Size(max = 5000) String text,
            String voice,
            @JsonProperty("style_hint") String styleHint
    ) {}

    public record AskRequest(
            @NotBlank @Size(max = 600) String question,
            @JsonProperty("briefing_id") String briefingId,
            @JsonProperty("article_id") String articleId
    ) {}

    public record AskResponse(
            String answer,
            @JsonProperty("spoken_answer") String spokenAnswer,
            List<Map<String, String>> sources,
            @JsonProperty("powered_by") String poweredBy
    ) {}

    public record ApiKeyRequest(
            @JsonProperty("api_key") String apiKey
    ) {}

    public record HealthResponse(
            String status,
            @JsonProperty("gemini_configured") boolean geminiConfigured,
            @JsonProperty("text_model") String textModel,
            @JsonProperty("tts_model") String ttsModel,
            List<VoicePreset> voices,
            @JsonProperty("feed_count") int feedCount,
            @JsonProperty("enabled_feed_count") int enabledFeedCount,
            String runtime
    ) {}
}
