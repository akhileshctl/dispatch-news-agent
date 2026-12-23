package com.dispatch.newsagent.controller;

import com.dispatch.newsagent.config.AppConfig;
import com.dispatch.newsagent.model.Models.AddFeedRequest;
import com.dispatch.newsagent.model.Models.ApiKeyRequest;
import com.dispatch.newsagent.model.Models.Article;
import com.dispatch.newsagent.model.Models.ArticlesResponse;
import com.dispatch.newsagent.model.Models.AskRequest;
import com.dispatch.newsagent.model.Models.AskResponse;
import com.dispatch.newsagent.model.Models.Briefing;
import com.dispatch.newsagent.model.Models.BriefingRequest;
import com.dispatch.newsagent.model.Models.FeedSource;
import com.dispatch.newsagent.model.Models.HealthResponse;
import com.dispatch.newsagent.model.Models.TTSRequest;
import com.dispatch.newsagent.model.Models.ToggleFeedRequest;
import com.dispatch.newsagent.service.NewsAgentService;
import com.dispatch.newsagent.service.NewsAgentService.AudioClip;
import com.dispatch.newsagent.service.NewsStoreService;
import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class NewsApiController {

    private final NewsStoreService newsStore;
    private final NewsAgentService newsAgent;

    public NewsApiController(NewsStoreService newsStore, NewsAgentService newsAgent) {
        this.newsStore = newsStore;
        this.newsAgent = newsAgent;
    }

    @GetMapping("/health")
    public HealthResponse health() {
        List<FeedSource> feeds = newsStore.listFeeds();
        int enabled = (int) feeds.stream().filter(FeedSource::enabled).count();
        return new HealthResponse(
                "ok",
                newsAgent.hasApiKey(),
                newsAgent.getTextModel(),
                newsAgent.getTtsModel(),
                AppConfig.GEMINI_VOICES,
                feeds.size(),
                enabled,
                "Java 21 · Spring Boot + React"
        );
    }

    @PostMapping("/config/key")
    public Map<String, Object> configureApiKey(@RequestBody ApiKeyRequest payload) {
        boolean configured = newsAgent.setApiKey(payload != null ? payload.apiKey() : "");
        return Map.of(
                "gemini_configured", configured,
                "text_model", newsAgent.getTextModel(),
                "tts_model", newsAgent.getTtsModel()
        );
    }

    @GetMapping("/feeds")
    public List<FeedSource> listFeeds() {
        return newsStore.listFeeds();
    }

    @PostMapping("/feeds")
    public FeedSource addFeed(@Valid @RequestBody AddFeedRequest payload) {
        String url = payload.url().trim();
        if (!url.startsWith("http://") && !url.startsWith("https://")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Feed URL must start with http:// or https://");
        }
        return newsStore.addFeed(payload.name(), url, payload.category());
    }

    @PatchMapping("/feeds/{feedId}")
    public FeedSource toggleFeed(@PathVariable String feedId, @RequestBody ToggleFeedRequest payload) {
        return newsStore.toggleFeed(feedId, payload.enabled())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Feed not found"));
    }

    @DeleteMapping("/feeds/{feedId}")
    public Map<String, Object> deleteFeed(@PathVariable String feedId) {
        if (!newsStore.deleteFeed(feedId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Feed not found");
        }
        return Map.of("deleted", true, "id", feedId);
    }

    @GetMapping("/articles")
    public ArticlesResponse getArticles(
            @RequestParam(defaultValue = "all") String category,
            @RequestParam(defaultValue = "false") boolean refresh,
            @RequestParam(defaultValue = "36") int limit
    ) {
        return newsStore.getArticles(category, refresh, limit);
    }

    @PostMapping("/briefing")
    public Briefing createBriefing(@RequestBody(required = false) BriefingRequest payload) {
        String cat = payload != null && payload.category() != null ? payload.category() : "all";
        String style = payload != null && payload.style() != null ? payload.style() : "morning_brief";
        String length = payload != null && payload.length() != null ? payload.length() : "standard";
        String focus = payload != null ? payload.focusTopic() : null;
        boolean forceRefresh = payload != null && payload.forceRefresh();

        ArticlesResponse wire = newsStore.getArticles(cat, forceRefresh, 40);
        if (wire.articles().isEmpty()) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "No articles available. Enable at least one RSS feed in Studio & Sources."
            );
        }
        return newsAgent.generateBriefing(wire.articles(), cat, style, length, focus, wire.usedFallback());
    }

    @PostMapping("/tts")
    public ResponseEntity<byte[]> textToSpeech(@Valid @RequestBody TTSRequest payload) {
        if (!newsAgent.hasApiKey()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "GEMINI_API_KEY is not configured. Using browser speech synthesis fallback."
            );
        }
        try {
            AudioClip clip = newsAgent.synthesizeSpeech(payload.text(), payload.voice(), payload.styleHint());
            return ResponseEntity.ok()
                    .header(HttpHeaders.CONTENT_TYPE, clip.mediaType())
                    .contentType(MediaType.parseMediaType(clip.mediaType()))
                    .body(clip.bytes());
        } catch (Exception ex) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Gemini TTS error: " + ex.getMessage(), ex);
        }
    }

    @PostMapping("/ask")
    public AskResponse askAnchor(@Valid @RequestBody AskRequest payload) {
        ArticlesResponse wire = newsStore.getArticles("all", false, 30);
        Briefing briefing = newsAgent.getBriefing(payload.briefingId()).orElse(null);
        Article focusArticle = newsStore.findArticleById(payload.articleId()).orElse(null);
        return newsAgent.ask(payload.question(), wire.articles(), briefing, focusArticle);
    }
}
