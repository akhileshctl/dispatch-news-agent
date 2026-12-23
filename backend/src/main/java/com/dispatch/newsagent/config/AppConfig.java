package com.dispatch.newsagent.config;

import com.dispatch.newsagent.model.Models.FeedSource;
import com.dispatch.newsagent.model.Models.VoicePreset;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.util.List;

@Configuration
public class AppConfig implements WebMvcConfigurer {

    public static final List<VoicePreset> GEMINI_VOICES = List.of(
            new VoicePreset("Kore", "Kore", "Firm, crisp news anchor"),
            new VoicePreset("Puck", "Puck", "Upbeat, conversational host"),
            new VoicePreset("Charon", "Charon", "Warm, authoritative broadcaster"),
            new VoicePreset("Aoede", "Aoede", "Breezy, articulate narrator"),
            new VoicePreset("Fenrir", "Fenrir", "Energetic, dynamic briefing"),
            new VoicePreset("Zephyr", "Zephyr", "Bright, clear morning tone")
    );

    public static final List<FeedSource> DEFAULT_FEEDS = List.of(
            // Tech & AI
            new FeedSource("techcrunch", "TechCrunch", "https://techcrunch.com/feed/", "tech_ai", true, false),
            new FeedSource("theverge", "The Verge", "https://www.theverge.com/rss/index.xml", "tech_ai", true, false),
            new FeedSource("arstechnica", "Ars Technica", "https://feeds.arstechnica.com/arstechnica/index", "tech_ai", true, false),
            new FeedSource("hackernews", "Hacker News (Front Page)", "https://hnrss.org/frontpage", "tech_ai", true, false),
            new FeedSource("mit_tech_review", "MIT Technology Review", "https://www.technologyreview.com/feed/", "tech_ai", true, false),
            // World & General News
            new FeedSource("bbc_world", "BBC World News", "https://feeds.bbci.co.uk/news/world/rss.xml", "world", true, false),
            new FeedSource("npr_news", "NPR News", "https://feeds.npr.org/1001/rss.xml", "world", true, false),
            new FeedSource("guardian_world", "The Guardian World", "https://www.theguardian.com/world/rss", "world", true, false),
            new FeedSource("abc_intl", "ABC News International", "https://abcnews.go.com/abcnews/internationalheadlines", "world", true, false)
    );

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        registry.addMapping("/api/**")
                .allowedOriginPatterns("http://localhost:*", "http://127.0.0.1:*")
                .allowedMethods("GET", "POST", "PATCH", "DELETE", "OPTIONS")
                .allowedHeaders("*");
    }
}
