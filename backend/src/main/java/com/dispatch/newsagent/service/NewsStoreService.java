package com.dispatch.newsagent.service;

import com.dispatch.newsagent.config.AppConfig;
import com.dispatch.newsagent.model.Models.Article;
import com.dispatch.newsagent.model.Models.ArticlesResponse;
import com.dispatch.newsagent.model.Models.FeedSource;
import com.rometools.rome.feed.synd.SyndContent;
import com.rometools.rome.feed.synd.SyndEnclosure;
import com.rometools.rome.feed.synd.SyndEntry;
import com.rometools.rome.feed.synd.SyndFeed;
import com.rometools.rome.io.SyndFeedInput;
import com.rometools.rome.io.XmlReader;
import org.jsoup.Jsoup;
import org.springframework.stereotype.Service;

import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Date;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@Service
public class NewsStoreService {

    private static final String USER_AGENT = "DispatchNewsAgentJava/1.0 (+https://github.com/dispatch-news-agent)";
    private static final long CACHE_TTL_MS = 600_000L;

    private final HttpClient httpClient;
    private final ExecutorService executor;
    private final Map<String, FeedSource> feeds = new LinkedHashMap<>();

    private volatile List<Article> cache = List.of();
    private volatile long cacheTimestampMs = 0L;
    private volatile boolean usedFallback = false;
    private final Map<String, String> lastFeedErrors = new ConcurrentHashMap<>();

    public NewsStoreService() {
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(6))
                .followRedirects(HttpClient.Redirect.NORMAL)
                .build();
        this.executor = Executors.newFixedThreadPool(8);
        for (FeedSource f : AppConfig.DEFAULT_FEEDS) {
            feeds.put(f.id(), f);
        }
    }

    public synchronized List<FeedSource> listFeeds() {
        return new ArrayList<>(feeds.values());
    }

    public synchronized FeedSource addFeed(String name, String url, String category) {
        String safeCat = "world".equalsIgnoreCase(category) ? "world" : "tech_ai";
        String slug = name.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "_").replaceAll("^_|_$", "");
        if (slug.isEmpty()) slug = "custom";
        String id = "custom_" + slug + "_" + sha256Hex(url).substring(0, 6);
        FeedSource source = new FeedSource(id, name.trim(), url.trim(), safeCat, true, true);
        feeds.put(id, source);
        invalidateCache();
        return source;
    }

    public synchronized Optional<FeedSource> toggleFeed(String feedId, boolean enabled) {
        FeedSource existing = feeds.get(feedId);
        if (existing == null) return Optional.empty();
        FeedSource updated = new FeedSource(
                existing.id(), existing.name(), existing.url(), existing.category(), enabled, existing.isCustom()
        );
        feeds.put(feedId, updated);
        invalidateCache();
        return Optional.of(updated);
    }

    public synchronized boolean deleteFeed(String feedId) {
        if (feeds.remove(feedId) != null) {
            invalidateCache();
            return true;
        }
        return false;
    }

    public void invalidateCache() {
        this.cacheTimestampMs = 0L;
    }

    public ArticlesResponse getArticles(String category, boolean forceRefresh, int limit) {
        long now = System.currentTimeMillis();
        if (forceRefresh || cache.isEmpty() || (now - cacheTimestampMs) > CACHE_TTL_MS) {
            refreshCache();
        }
        String cat = category == null ? "all" : category.toLowerCase(Locale.ROOT);
        List<Article> filtered = cache.stream()
                .filter(a -> "all".equals(cat) || a.category().equals(cat))
                .limit(Math.max(1, Math.min(limit, 100)))
                .toList();
        return new ArticlesResponse(filtered, filtered.size(), usedFallback, Map.copyOf(lastFeedErrors));
    }

    public Optional<Article> findArticleById(String articleId) {
        if (articleId == null || articleId.isBlank()) return Optional.empty();
        return cache.stream().filter(a -> articleId.equals(a.id())).findFirst();
    }

    private synchronized void refreshCache() {
        lastFeedErrors.clear();
        List<FeedSource> activeFeeds = feeds.values().stream().filter(FeedSource::enabled).toList();
        if (activeFeeds.isEmpty()) {
            cache = List.of();
            cacheTimestampMs = System.currentTimeMillis();
            usedFallback = false;
            return;
        }

        List<CompletableFuture<List<Article>>> futures = activeFeeds.stream()
                .map(feed -> CompletableFuture.supplyAsync(() -> fetchOne(feed), executor))
                .toList();

        List<Article> merged = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (CompletableFuture<List<Article>> future : futures) {
            try {
                for (Article art : future.join()) {
                    String normTitle = art.title().toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "");
                    String titleKey = normTitle.substring(0, Math.min(normTitle.length(), 72));
                    if (seen.contains(art.url()) || seen.contains(titleKey)) continue;
                    seen.add(art.url());
                    seen.add(titleKey);
                    merged.add(art);
                }
            } catch (Exception ignored) {
            }
        }

        if (!merged.isEmpty()) {
            merged.sort(Comparator.comparingLong(Article::publishedTs).reversed());
            cache = List.copyOf(merged);
            usedFallback = false;
        } else {
            cache = offlineDemoArticles();
            usedFallback = true;
        }
        cacheTimestampMs = System.currentTimeMillis();
    }

    private List<Article> fetchOne(FeedSource feed) {
        try {
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(feed.url()))
                    .timeout(Duration.ofSeconds(8))
                    .header("User-Agent", USER_AGENT)
                    .header("Accept", "application/rss+xml, application/atom+xml, application/xml, text/xml, */*")
                    .GET()
                    .build();

            HttpResponse<byte[]> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofByteArray());
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
                lastFeedErrors.put(feed.id(), "HTTP " + resp.statusCode());
                return List.of();
            }

            SyndFeedInput input = new SyndFeedInput();
            SyndFeed parsed;
            try (XmlReader reader = new XmlReader(new ByteArrayInputStream(resp.body()))) {
                parsed = input.build(reader);
            }

            List<Article> items = new ArrayList<>();
            List<SyndEntry> entries = parsed.getEntries();
            int cap = Math.min(12, entries.size());
            for (int i = 0; i < cap; i++) {
                SyndEntry entry = entries.get(i);
                String title = cleanHtml(entry.getTitle(), 200);
                String link = entry.getLink() == null ? "" : entry.getLink().trim();
                if (title.isEmpty() || link.isEmpty()) continue;

                String rawDesc = "";
                SyndContent desc = entry.getDescription();
                if (desc != null && desc.getValue() != null) {
                    rawDesc = desc.getValue();
                } else if (entry.getContents() != null && !entry.getContents().isEmpty()) {
                    rawDesc = entry.getContents().get(0).getValue();
                }
                String summary = cleanHtml(rawDesc, 420);
                if (summary.isEmpty()) {
                    summary = "Reported by " + feed.name() + ". Open the source article for full details.";
                }

                Date date = entry.getPublishedDate() != null ? entry.getPublishedDate() : entry.getUpdatedDate();
                long ts = date != null ? date.getTime() / 1000L : 0L;
                String iso = date != null ? date.toInstant().toString() : "";

                String imageUrl = extractImageUrl(entry);
                items.add(new Article(
                        sha256Hex(link + "|" + title).substring(0, 12),
                        title,
                        summary,
                        link,
                        feed.name(),
                        feed.category(),
                        iso,
                        ts,
                        imageUrl
                ));
            }
            return items;
        } catch (Exception ex) {
            lastFeedErrors.put(feed.id(), ex.getMessage() == null ? ex.getClass().getSimpleName() : ex.getMessage());
            return List.of();
        }
    }

    private static String extractImageUrl(SyndEntry entry) {
        if (entry.getEnclosures() != null) {
            for (SyndEnclosure enc : entry.getEnclosures()) {
                if (enc.getType() != null && enc.getType().startsWith("image/") && enc.getUrl() != null) {
                    return enc.getUrl();
                }
            }
        }
        return null;
    }

    private static String cleanHtml(String raw, int maxLen) {
        if (raw == null || raw.isBlank()) return "";
        String text = Jsoup.parse(raw).text().replaceAll("\\s+", " ").trim();
        if (text.length() > maxLen) {
            int lastSpace = text.lastIndexOf(' ', maxLen);
            int cut = lastSpace > 40 ? lastSpace : maxLen;
            return text.substring(0, cut) + "...";
        }
        return text;
    }

    private static String sha256Hex(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] hash = md.digest(input.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (Exception e) {
            return Integer.toHexString(input.hashCode());
        }
    }

    private static List<Article> offlineDemoArticles() {
        long nowTs = Instant.now().getEpochSecond();
        String nowIso = Instant.now().toString();
        return List.of(
                new Article(
                        "demo_tech_01",
                        "Frontier Reasoning Models Shift Toward Real-Time Agentic Tool Use",
                        "Major AI labs are rolling out low-latency multimodal models engineered specifically for continuous background research, code execution, and voice-first briefings.",
                        "https://techcrunch.com/",
                        "TechCrunch (Offline Preview)",
                        "tech_ai",
                        nowIso,
                        nowTs - 120,
                        null
                ),
                new Article(
                        "demo_tech_02",
                        "Open-Weight Speech Models Bring Studio Narration to Consumer Hardware",
                        "New compact neural speech architectures cut inference latency under 120 milliseconds, making personalized news podcasts viable on laptops.",
                        "https://www.theverge.com/",
                        "The Verge (Offline Preview)",
                        "tech_ai",
                        nowIso,
                        nowTs - 360,
                        null
                ),
                new Article(
                        "demo_world_01",
                        "Global Energy Ministers Finalize Cross-Border Grid Storage Compact",
                        "Delegates from forty nations signed an operational framework to expand utility-scale battery corridors and synchronize renewable transmission across regional grids.",
                        "https://www.bbc.com/news/world",
                        "BBC World (Offline Preview)",
                        "world",
                        nowIso,
                        nowTs - 480,
                        null
                ),
                new Article(
                        "demo_world_02",
                        "Central Banks Signal Measured Rate Path as Global Trade Rebalances",
                        "Updated quarterly guidance highlighted resilient services demand and easing supply-chain pressures, while policymakers flagged energy transition investments as a key driver.",
                        "https://www.npr.org/sections/world/",
                        "NPR News (Offline Preview)",
                        "world",
                        nowIso,
                        nowTs - 600,
                        null
                )
        );
    }
}
