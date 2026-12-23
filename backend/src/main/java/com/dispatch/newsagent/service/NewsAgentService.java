package com.dispatch.newsagent.service;

import com.dispatch.newsagent.config.AppConfig;
import com.dispatch.newsagent.model.Models.Article;
import com.dispatch.newsagent.model.Models.AskResponse;
import com.dispatch.newsagent.model.Models.Briefing;
import com.dispatch.newsagent.model.Models.BriefingSegment;
import com.dispatch.newsagent.model.Models.VoicePreset;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.genai.Client;
import com.google.genai.types.Blob;
import com.google.genai.types.Candidate;
import com.google.genai.types.Content;
import com.google.genai.types.GenerateContentConfig;
import com.google.genai.types.GenerateContentResponse;
import com.google.genai.types.Part;
import com.google.genai.types.PrebuiltVoiceConfig;
import com.google.genai.types.SpeechConfig;
import com.google.genai.types.VoiceConfig;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Service
public class NewsAgentService {

    public record AudioClip(byte[] bytes, String mediaType) {}

    private static final Pattern WORD_PATTERN = Pattern.compile("\\b\\w+\\b");
    private static final Pattern RATE_PATTERN = Pattern.compile("rate=(\\d+)");

    private final ObjectMapper objectMapper;
    private final String textModel;
    private final String ttsModel;
    private final Set<String> validVoiceIds;

    private volatile String apiKey;
    private volatile Client genaiClient;

    private final Map<String, AudioClip> ttsCache = Collections.synchronizedMap(
            new LinkedHashMap<>(48, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, AudioClip> eldest) {
                    return size() > 40;
                }
            }
    );

    private final Map<String, Briefing> briefings = Collections.synchronizedMap(
            new LinkedHashMap<>(16, 0.75f, false) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, Briefing> eldest) {
                    return size() > 12;
                }
            }
    );

    public NewsAgentService(
            ObjectMapper objectMapper,
            @Value("${dispatch.gemini.text-model:gemini-2.5-flash}") String textModel,
            @Value("${dispatch.gemini.tts-model:gemini-2.5-flash-preview-tts}") String ttsModel
    ) {
        this.objectMapper = objectMapper;
        this.textModel = textModel;
        this.ttsModel = ttsModel;
        this.validVoiceIds = AppConfig.GEMINI_VOICES.stream().map(VoicePreset::id).collect(Collectors.toSet());

        String envKey = System.getenv("GEMINI_API_KEY");
        if (envKey == null || envKey.isBlank()) {
            envKey = System.getenv("GOOGLE_API_KEY");
        }
        if (envKey != null && !envKey.isBlank()) {
            setApiKey(envKey);
        }
    }

    public synchronized boolean setApiKey(String key) {
        String cleaned = key == null ? "" : key.trim();
        if (!cleaned.isEmpty()) {
            this.apiKey = cleaned;
            this.genaiClient = Client.builder().apiKey(cleaned).build();
        } else {
            this.apiKey = null;
            this.genaiClient = null;
        }
        return hasApiKey();
    }

    public boolean hasApiKey() {
        return genaiClient != null && apiKey != null && !apiKey.isBlank();
    }

    public String getTextModel() {
        return textModel;
    }

    public String getTtsModel() {
        return ttsModel;
    }

    public Optional<Briefing> getBriefing(String briefingId) {
        if (briefingId == null || briefingId.isBlank()) return latestBriefing();
        return Optional.ofNullable(briefings.get(briefingId));
    }

    public Optional<Briefing> latestBriefing() {
        synchronized (briefings) {
            Briefing last = null;
            for (Briefing b : briefings.values()) {
                last = b;
            }
            return Optional.ofNullable(last);
        }
    }

    public Briefing generateBriefing(
            List<Article> articles,
            String category,
            String style,
            String length,
            String focusTopic,
            boolean usedFallbackArticles
    ) {
        String safeCategory = normalizeCategory(category);
        String safeStyle = normalizeStyle(style);
        String safeLength = normalizeLength(length);
        List<Article> candidates = selectCandidates(articles, safeCategory, focusTopic, 18);
        int targetCount = Math.min(storyCountForLength(safeLength), Math.max(1, candidates.size()));

        Briefing briefing = null;
        if (hasApiKey() && !candidates.isEmpty()) {
            try {
                briefing = generateWithGemini(
                        candidates, safeCategory, safeStyle, safeLength, targetCount, focusTopic, usedFallbackArticles
                );
            } catch (Exception ignored) {
                // Fall back seamlessly to local RSS broadcaster
            }
        }

        if (briefing == null) {
            briefing = buildLocalBriefing(
                    candidates, safeCategory, safeStyle, safeLength, targetCount, focusTopic, usedFallbackArticles
            );
        }

        briefings.put(briefing.id(), briefing);
        return briefing;
    }

    private Briefing generateWithGemini(
            List<Article> candidates,
            String category,
            String style,
            String length,
            int targetCount,
            String focusTopic,
            boolean usedFallbackArticles
    ) throws Exception {
        String todayStr = ZonedDateTime.now(ZoneOffset.UTC).format(DateTimeFormatter.ofPattern("EEEE, MMMM dd, yyyy", Locale.US));
        String stylePrompt = switch (style) {
            case "deep_dive" -> "Tone: Analytical editorial podcast (like The Daily / Hard Fork). Connect dots, highlight stakes. Aim for 110-150 words per story.";
            case "quick_headlines" -> "Tone: Fast-paced hourly news flash. Tight, punchy delivery straight to the facts. Aim for 35-55 words per story.";
            default -> "Tone: Crisp, warm NPR-style morning podcast briefing. Clear context, why it matters, smooth transitions. Aim for 65-95 words per story.";
        };
        String catLabel = switch (category) {
            case "tech_ai" -> "Tech & AI";
            case "world" -> "World & General News";
            default -> "both Tech & AI and World & General News (keep a balanced mix)";
        };
        String focusLine = (focusTopic != null && !focusTopic.isBlank())
                ? "\nListener specifically asked to emphasize: " + focusTopic.trim()
                : "";

        List<Map<String, Object>> wirePayload = new ArrayList<>();
        for (Article a : candidates) {
            Map<String, Object> doc = new LinkedHashMap<>();
            doc.put("id", a.id());
            doc.put("category", a.category());
            doc.put("source", a.source());
            doc.put("title", a.title());
            doc.put("summary", a.summary());
            doc.put("published", a.published());
            wirePayload.add(doc);
        }

        String prompt = """
                You are the lead anchor and executive producer for Dispatch, a daily audio news podcast.
                Today's date is %s.
                Curate the %d most important, non-duplicate stories covering %s.%s
                %s

                Writing rules for spoken audio:
                - Write natural spoken English meant to be read aloud by a voice actor.
                - Never include URLs, markdown syntax, asterisks, hashtags, or bullet symbols inside spoken scripts.
                - Ground every claim strictly in the provided wire articles below; do not invent facts.
                - Return ONLY valid JSON matching this exact structure:
                {
                  "edition_title": "4 to 9 word episode title",
                  "subtitle": "One-sentence episode deck summarizing lead themes",
                  "intro_script": "Warm, concise podcast opening teasing top stories",
                  "stories": [
                    {
                      "article_id": "exact id from wire",
                      "category": "tech_ai or world",
                      "headline": "Punchy editorial headline",
                      "spoken_script": "Natural podcast narration prose",
                      "key_takeaways": ["bullet 1", "bullet 2"]
                    }
                  ],
                  "outro_script": "Brief, polished broadcast sign-off"
                }

                WIRE ARTICLES:
                %s
                """.formatted(
                todayStr,
                targetCount,
                catLabel,
                focusLine,
                stylePrompt,
                objectMapper.writeValueAsString(wirePayload)
        );

        GenerateContentConfig config = GenerateContentConfig.builder()
                .responseMimeType("application/json")
                .temperature(0.45f)
                .build();

        GenerateContentResponse response = genaiClient.models.generateContent(textModel, prompt, config);
        JsonNode root = objectMapper.readTree(stripJsonFence(response.text()));

        Map<String, Article> byId = new HashMap<>();
        for (Article a : candidates) byId.put(a.id(), a);

        String introScript = root.path("intro_script").asText("Welcome to Dispatch.").trim();
        String outroScript = root.path("outro_script").asText("Thanks for listening to Dispatch.").trim();

        List<BriefingSegment> segments = new ArrayList<>();
        segments.add(new BriefingSegment(
                "seg_intro", "intro", null, null, "Opening Headlines",
                introScript, List.of(), null, null, estimateSeconds(introScript)
        ));

        List<Article> selectedArticles = new ArrayList<>();
        JsonNode storiesNode = root.path("stories");
        int idx = 1;
        if (storiesNode.isArray()) {
            for (JsonNode st : storiesNode) {
                String aid = st.path("article_id").asText("");
                Article src = byId.get(aid);
                if (src == null && (idx - 1) < candidates.size()) {
                    src = candidates.get(idx - 1);
                }
                if (src != null && !selectedArticles.contains(src)) {
                    selectedArticles.add(src);
                }

                String spoken = st.path("spoken_script").asText("").trim();
                String headline = st.path("headline").asText(src != null ? src.title() : "Top Story").trim();
                String segCat = src != null ? src.category() : normalizeSegmentCat(st.path("category").asText("tech_ai"));

                List<String> takeaways = new ArrayList<>();
                JsonNode tkNode = st.path("key_takeaways");
                if (tkNode.isArray()) {
                    for (JsonNode t : tkNode) {
                        String s = t.asText("").trim();
                        if (!s.isEmpty() && takeaways.size() < 3) takeaways.add(s);
                    }
                }

                segments.add(new BriefingSegment(
                        "seg_story_" + idx,
                        "story",
                        idx,
                        segCat,
                        headline,
                        spoken,
                        takeaways,
                        src != null ? src.source() : null,
                        src != null ? src.url() : null,
                        estimateSeconds(spoken)
                ));
                idx++;
            }
        }

        segments.add(new BriefingSegment(
                "seg_outro", "outro", null, null, "Sign-Off",
                outroScript, List.of(), null, null, estimateSeconds(outroScript)
        ));

        int totalSecs = segments.stream().mapToInt(BriefingSegment::estimatedSeconds).sum();
        return new Briefing(
                "brf_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10),
                root.path("edition_title").asText("The Dispatch Daily Edition").trim(),
                root.path("subtitle").asText("Curated audio dispatch across Tech & AI and World News.").trim(),
                Instant.now().toString(),
                category,
                style,
                length,
                totalSecs,
                "gemini",
                textModel,
                candidates.size(),
                usedFallbackArticles,
                segments,
                selectedArticles.isEmpty() ? candidates.subList(0, Math.min(targetCount, candidates.size())) : selectedArticles
        );
    }

    private Briefing buildLocalBriefing(
            List<Article> candidates,
            String category,
            String style,
            String length,
            int targetCount,
            String focusTopic,
            boolean usedFallbackArticles
    ) {
        List<Article> chosen = candidates.subList(0, Math.min(targetCount, candidates.size()));
        ZonedDateTime now = ZonedDateTime.now(ZoneOffset.UTC);
        int hour = now.getHour();
        String greeting = hour < 12 ? "Good morning" : (hour < 18 ? "Good afternoon" : "Good evening");
        String dateReadable = now.format(DateTimeFormatter.ofPattern("EEEE, MMMM dd", Locale.US));

        String editionTitle = switch (category) {
            case "tech_ai" -> "Tech & AI Audio Dispatch";
            case "world" -> "World Affairs Audio Dispatch";
            default -> "The Dispatch Daily Edition";
        };
        if (focusTopic != null && !focusTopic.isBlank()) {
            editionTitle = "Dispatch Focus: " + focusTopic.trim();
        }

        String teaserPhrase;
        if (chosen.size() >= 2) {
            teaserPhrase = "Top stories today include " + chosen.get(0).title() + ", plus " + chosen.get(1).title() + ".";
        } else if (!chosen.isEmpty()) {
            teaserPhrase = "Leading the hour: " + chosen.get(0).title() + ".";
        } else {
            teaserPhrase = "Scanning the latest feeds.";
        }

        String introScript = greeting + ", and welcome to Dispatch for " + dateReadable
                + ". I have " + chosen.size() + " key stories lined up for your briefing. "
                + teaserPhrase + " Let's dive in.";

        List<BriefingSegment> segments = new ArrayList<>();
        segments.add(new BriefingSegment(
                "seg_intro", "intro", null, null, "Opening Headlines",
                introScript, List.of(), null, null, estimateSeconds(introScript)
        ));

        String lastCat = null;
        for (int i = 0; i < chosen.size(); i++) {
            Article art = chosen.get(i);
            int num = i + 1;
            String catName = "tech_ai".equals(art.category()) ? "Tech and AI" : "World News";
            String lead;
            if (num == 1) {
                lead = "Starting in " + catName + ". ";
            } else if (!art.category().equals(lastCat)) {
                lead = "Turning now to " + catName + ". ";
            } else {
                lead = "Next up. ";
            }
            lastCat = art.category();

            String summary = art.summary().trim();
            String firstSentence = summary.split("(?<=[.!?])\\s+")[0];
            String spoken = switch (style) {
                case "quick_headlines" -> lead + art.title() + ". According to " + art.source() + ", " + firstSentence;
                case "deep_dive" -> lead + "From " + art.source() + ": " + art.title() + ". " + summary
                        + " This development is one to watch across " + catName.toLowerCase(Locale.ROOT) + " as more details emerge.";
                default -> lead + "Reporting from " + art.source() + ": " + art.title() + ". " + summary;
            };

            List<String> takeaways = List.of(
                    "Reported by " + art.source() + " in " + catName + ".",
                    firstSentence.substring(0, Math.min(firstSentence.length(), 160))
            );

            segments.add(new BriefingSegment(
                    "seg_story_" + num,
                    "story",
                    num,
                    art.category(),
                    art.title(),
                    spoken,
                    takeaways,
                    art.source(),
                    art.url(),
                    estimateSeconds(spoken)
            ));
        }

        String outroScript = "That wraps up this edition of Dispatch. You can tap any chapter to read the original reporting, or ask me a follow-up question right here in the studio.";
        segments.add(new BriefingSegment(
                "seg_outro", "outro", null, null, "Sign-Off",
                outroScript, List.of(), null, null, estimateSeconds(outroScript)
        ));

        int totalSecs = segments.stream().mapToInt(BriefingSegment::estimatedSeconds).sum();
        String subtitle = chosen.size() + " curated stories across Tech & AI and World News — connect a Gemini API key in Studio & Sources for AI editorial synthesis & neural voices.";

        return new Briefing(
                "brf_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10),
                editionTitle,
                subtitle,
                Instant.now().toString(),
                category,
                style,
                length,
                totalSecs,
                "local_fallback",
                "Local RSS Broadcaster (Add Gemini Key to upgrade)",
                candidates.size(),
                usedFallbackArticles,
                segments,
                chosen
        );
    }

    public AudioClip synthesizeSpeech(String text, String voice, String styleHint) {
        if (!hasApiKey()) {
            throw new IllegalStateException("GEMINI_API_KEY is not configured.");
        }
        String chosenVoice = (voice != null && validVoiceIds.contains(voice)) ? voice : "Kore";
        String cacheKey = sha256Hex(chosenVoice + "|" + (styleHint == null ? "" : styleHint) + "|" + text);
        AudioClip cached = ttsCache.get(cacheKey);
        if (cached != null) return cached;

        String direction = (styleHint != null && !styleHint.isBlank())
                ? styleHint
                : "Read this in a clear, warm, authoritative podcast news anchor voice:";
        String prompt = direction + "\n\n" + text;

        GenerateContentConfig config = GenerateContentConfig.builder()
                .responseModalities("AUDIO")
                .speechConfig(SpeechConfig.builder()
                        .voiceConfig(VoiceConfig.builder()
                                .prebuiltVoiceConfig(PrebuiltVoiceConfig.builder().voiceName(chosenVoice))))
                .build();

        GenerateContentResponse response = genaiClient.models.generateContent(ttsModel, prompt, config);

        List<Candidate> candidates = response.candidates().orElse(List.of());
        for (Candidate cand : candidates) {
            Optional<Content> contentOpt = cand.content();
            if (contentOpt.isEmpty()) continue;
            for (Part part : contentOpt.get().parts().orElse(List.of())) {
                Optional<Blob> blobOpt = part.inlineData();
                if (blobOpt.isPresent() && blobOpt.get().data().isPresent()) {
                    Blob blob = blobOpt.get();
                    byte[] raw = blob.data().get();
                    String mime = blob.mimeType().orElse("audio/pcm").toLowerCase(Locale.ROOT);
                    AudioClip clip;
                    if (mime.contains("wav")) {
                        clip = new AudioClip(raw, "audio/wav");
                    } else if (mime.contains("mpeg") || mime.contains("mp3")) {
                        clip = new AudioClip(raw, "audio/mpeg");
                    } else {
                        int sampleRate = 24000;
                        Matcher m = RATE_PATTERN.matcher(mime);
                        if (m.find()) {
                            sampleRate = Integer.parseInt(m.group(1));
                        }
                        clip = new AudioClip(pcmToWav(raw, sampleRate, 1, 16), "audio/wav");
                    }
                    ttsCache.put(cacheKey, clip);
                    return clip;
                }
            }
        }
        throw new RuntimeException("Gemini TTS returned no audio payload");
    }

    public AskResponse ask(String question, List<Article> articles, Briefing briefing, Article focusArticle) {
        List<Article> contextArticles = new ArrayList<>(articles.subList(0, Math.min(20, articles.size())));
        if (focusArticle != null && contextArticles.stream().noneMatch(a -> a.id().equals(focusArticle.id()))) {
            contextArticles.add(0, focusArticle);
        }

        if (hasApiKey()) {
            try {
                return askWithGemini(question, contextArticles, briefing, focusArticle);
            } catch (Exception ignored) {
                // Fall back cleanly
            }
        }
        return askLocalFallback(question, contextArticles, focusArticle);
    }

    private AskResponse askWithGemini(
            String question,
            List<Article> articles,
            Briefing briefing,
            Article focusArticle
    ) throws Exception {
        List<Map<String, Object>> docs = new ArrayList<>();
        Map<String, Article> byId = new HashMap<>();
        for (Article a : articles) {
            byId.put(a.id(), a);
            docs.add(Map.of(
                    "id", a.id(),
                    "title", a.title(),
                    "source", a.source(),
                    "category", a.category(),
                    "summary", a.summary(),
                    "url", a.url()
            ));
        }

        StringBuilder ctx = new StringBuilder();
        if (briefing != null) {
            ctx.append("\nCURRENT BRIEFING (").append(briefing.editionTitle()).append("):\n");
            for (BriefingSegment seg : briefing.segments()) {
                if ("story".equals(seg.kind())) {
                    ctx.append("- ").append(seg.headline()).append(": ").append(seg.spokenScript()).append("\n");
                }
            }
        }
        if (focusArticle != null) {
            ctx.append("\nLISTENER IS SPECIFICALLY ASKING ABOUT:\n")
                    .append("Title: ").append(focusArticle.title()).append(" (").append(focusArticle.source()).append(")\n")
                    .append("Summary: ").append(focusArticle.summary()).append("\n");
        }

        String prompt = """
                You are the Dispatch AI News Anchor answering a listener's follow-up question.
                Ground your answer in the wire articles and briefing below. Be concise, insightful, and honest if a detail isn't in today's wire.
                Return ONLY valid JSON:
                {
                  "answer": "Clear, well-structured written answer",
                  "spoken_answer": "Conversational version suitable for reading aloud (no markdown or URLs)",
                  "cited_article_ids": ["article_id_1"]
                }
                %s
                WIRE ARTICLES:
                %s

                LISTENER QUESTION: %s
                """.formatted(ctx, objectMapper.writeValueAsString(docs), question);

        GenerateContentConfig config = GenerateContentConfig.builder()
                .responseMimeType("application/json")
                .temperature(0.35f)
                .build();

        GenerateContentResponse resp = genaiClient.models.generateContent(textModel, prompt, config);
        JsonNode root = objectMapper.readTree(stripJsonFence(resp.text()));

        List<Map<String, String>> sources = new ArrayList<>();
        JsonNode cited = root.path("cited_article_ids");
        if (cited.isArray()) {
            for (JsonNode idNode : cited) {
                Article a = byId.get(idNode.asText(""));
                if (a != null) {
                    sources.add(Map.of("title", a.title(), "source", a.source(), "url", a.url()));
                }
            }
        }
        if (sources.isEmpty() && focusArticle != null) {
            sources.add(Map.of("title", focusArticle.title(), "source", focusArticle.source(), "url", focusArticle.url()));
        }

        String answer = root.path("answer").asText("").trim();
        String spoken = root.path("spoken_answer").asText(answer).trim();
        return new AskResponse(answer, spoken, sources, "gemini");
    }

    private AskResponse askLocalFallback(String question, List<Article> articles, Article focusArticle) {
        if (focusArticle != null) {
            String ans = "Based on " + focusArticle.source() + "'s report \"" + focusArticle.title() + "\": "
                    + focusArticle.summary()
                    + " (Add a Gemini API key in Studio & Sources for deeper conversational analysis.)";
            String spoken = "According to " + focusArticle.source() + ", " + focusArticle.title() + ". " + focusArticle.summary();
            return new AskResponse(
                    ans,
                    spoken,
                    List.of(Map.of("title", focusArticle.title(), "source", focusArticle.source(), "url", focusArticle.url())),
                    "local_fallback"
            );
        }

        List<String> terms = new ArrayList<>();
        Matcher m = WORD_PATTERN.matcher(question.toLowerCase(Locale.ROOT));
        while (m.find()) {
            String t = m.group();
            if (t.length() > 2) terms.add(t);
        }

        record Scored(int score, Article article) {}
        List<Scored> scored = new ArrayList<>();
        for (Article art : articles) {
            String titleLower = art.title().toLowerCase(Locale.ROOT);
            String hay = (art.title() + " " + art.summary() + " " + art.source()).toLowerCase(Locale.ROOT);
            int score = 0;
            for (String t : terms) {
                if (titleLower.contains(t)) score += 2;
                else if (hay.contains(t)) score += 1;
            }
            if (score > 0) scored.add(new Scored(score, art));
        }
        scored.sort(Comparator.comparingInt(Scored::score).reversed());

        List<Article> matches = scored.stream().limit(3).map(Scored::article).toList();
        if (matches.isEmpty()) {
            matches = articles.subList(0, Math.min(2, articles.size()));
        }
        if (matches.isEmpty()) {
            String msg = "I don't have any wire articles loaded yet. Try refreshing the news feeds first.";
            return new AskResponse(msg, msg, List.of(), "local_fallback");
        }

        StringBuilder written = new StringBuilder("Here are the closest stories on today's wire matching your question:\n\n");
        StringBuilder spoken = new StringBuilder("Here is what is on today's wire. ");
        List<Map<String, String>> sources = new ArrayList<>();
        for (int i = 0; i < matches.size(); i++) {
            Article a = matches.get(i);
            written.append("• ").append(a.title()).append(" (").append(a.source()).append("): ").append(a.summary()).append("\n");
            if (i < 2) {
                spoken.append("From ").append(a.source()).append(": ").append(a.title()).append(". ").append(a.summary()).append(" ");
            }
            sources.add(Map.of("title", a.title(), "source", a.source(), "url", a.url()));
        }
        written.append("\nTip: Add a Gemini API key in Studio & Sources for full AI-synthesized answers.");

        return new AskResponse(written.toString().trim(), spoken.toString().trim(), sources, "local_fallback");
    }

    private static List<Article> selectCandidates(List<Article> articles, String category, String focusTopic, int maxCandidates) {
        List<Article> filtered = articles.stream()
                .filter(a -> "all".equals(category) || a.category().equals(category))
                .toList();
        if (filtered.isEmpty()) return List.of();

        if (focusTopic != null && !focusTopic.isBlank()) {
            List<String> terms = new ArrayList<>();
            Matcher m = WORD_PATTERN.matcher(focusTopic.toLowerCase(Locale.ROOT));
            while (m.find()) {
                if (m.group().length() > 1) terms.add(m.group());
            }
            if (!terms.isEmpty()) {
                return filtered.stream()
                        .sorted((a, b) -> {
                            int sa = topicScore(a, terms);
                            int sb = topicScore(b, terms);
                            if (sb != sa) return Integer.compare(sb, sa);
                            return Long.compare(b.publishedTs(), a.publishedTs());
                        })
                        .limit(maxCandidates)
                        .toList();
            }
        }

        if ("all".equals(category)) {
            List<Article> tech = filtered.stream().filter(a -> "tech_ai".equals(a.category())).toList();
            List<Article> world = filtered.stream().filter(a -> "world".equals(a.category())).toList();
            List<Article> interleaved = new ArrayList<>();
            int half = maxCandidates / 2;
            int techAdded = 0;
            int worldAdded = 0;
            int maxLen = Math.max(tech.size(), world.size());
            for (int i = 0; i < maxLen && interleaved.size() < maxCandidates; i++) {
                if (i < tech.size() && techAdded < half) {
                    interleaved.add(tech.get(i));
                    techAdded++;
                }
                if (i < world.size() && worldAdded < half && interleaved.size() < maxCandidates) {
                    interleaved.add(world.get(i));
                    worldAdded++;
                }
            }
            return interleaved.isEmpty() ? filtered.subList(0, Math.min(maxCandidates, filtered.size())) : interleaved;
        }
        return filtered.subList(0, Math.min(maxCandidates, filtered.size()));
    }

    private static int topicScore(Article art, List<String> terms) {
        String title = art.title().toLowerCase(Locale.ROOT);
        String hay = (art.title() + " " + art.summary() + " " + art.source()).toLowerCase(Locale.ROOT);
        int score = 0;
        for (String t : terms) {
            if (title.contains(t)) score += 2;
            else if (hay.contains(t)) score += 1;
        }
        return score;
    }

    private static int storyCountForLength(String length) {
        return switch (length) {
            case "short" -> 3;
            case "extended" -> 7;
            default -> 5;
        };
    }

    private static int estimateSeconds(String text) {
        if (text == null || text.isBlank()) return 8;
        int words = 0;
        Matcher m = WORD_PATTERN.matcher(text);
        while (m.find()) words++;
        return Math.max(8, (int) Math.round((words / 155.0) * 60.0));
    }

    private static String normalizeCategory(String c) {
        if (c == null) return "all";
        return switch (c.toLowerCase(Locale.ROOT)) {
            case "tech_ai", "world" -> c.toLowerCase(Locale.ROOT);
            default -> "all";
        };
    }

    private static String normalizeSegmentCat(String c) {
        return "world".equalsIgnoreCase(c) ? "world" : "tech_ai";
    }

    private static String normalizeStyle(String s) {
        if (s == null) return "morning_brief";
        return switch (s.toLowerCase(Locale.ROOT)) {
            case "deep_dive", "quick_headlines" -> s.toLowerCase(Locale.ROOT);
            default -> "morning_brief";
        };
    }

    private static String normalizeLength(String l) {
        if (l == null) return "standard";
        return switch (l.toLowerCase(Locale.ROOT)) {
            case "short", "extended" -> l.toLowerCase(Locale.ROOT);
            default -> "standard";
        };
    }

    private static String stripJsonFence(String raw) {
        if (raw == null) return "{}";
        String trimmed = raw.trim();
        if (trimmed.startsWith("```")) {
            trimmed = trimmed.replaceFirst("^```(?:json)?\\s*", "");
            trimmed = trimmed.replaceFirst("\\s*```$", "");
        }
        return trimmed.trim();
    }

    private static byte[] pcmToWav(byte[] pcmData, int sampleRate, int channels, int bitsPerSample) {
        int byteRate = sampleRate * channels * (bitsPerSample / 8);
        int blockAlign = channels * (bitsPerSample / 8);
        int dataSize = pcmData.length;
        int chunkSize = 36 + dataSize;

        ByteBuffer header = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN);
        header.put("RIFF".getBytes(StandardCharsets.US_ASCII));
        header.putInt(chunkSize);
        header.put("WAVE".getBytes(StandardCharsets.US_ASCII));
        header.put("fmt ".getBytes(StandardCharsets.US_ASCII));
        header.putInt(16); // PCM subchunk size
        header.putShort((short) 1); // PCM format
        header.putShort((short) channels);
        header.putInt(sampleRate);
        header.putInt(byteRate);
        header.putShort((short) blockAlign);
        header.putShort((short) bitsPerSample);
        header.put("data".getBytes(StandardCharsets.US_ASCII));
        header.putInt(dataSize);

        ByteArrayOutputStream out = new ByteArrayOutputStream(44 + dataSize);
        out.writeBytes(header.array());
        out.writeBytes(pcmData);
        return out.toByteArray();
    }

    private static String sha256Hex(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(input.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            return Integer.toHexString(input.hashCode());
        }
    }
}
