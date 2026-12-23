# Dispatch — AI Audio News Agent (Java 21 + Spring Boot + React)

A podcast-style AI news reader built with **Java 21 + Spring Boot 3.4**, **Google GenAI Java SDK (`com.google.genai:google-genai`)**, **ROME RSS + Jsoup**, and a **React 19 + TypeScript + Vite** editorial audio dashboard.

## Architecture

- `backend/` — Spring Boot 3.4 Maven service serving `/api/*` and the compiled React SPA (`static/`):
  - `NewsStoreService`: Concurrent RSS aggregation (`HttpClient` + `ROME` + `Jsoup`) across Tech & AI and World News feeds.
  - `NewsAgentService`: Google Gemini `gemini-2.5-flash` structured JSON briefing producer, `gemini-2.5-flash-preview-tts` neural WAV synthesis with LRU caching, grounded Q&A, and instant local RSS fallback.
- `frontend/` — React + TypeScript + Vite editorial UI with dual-engine audio playback (Gemini Studio Neural TTS + Browser SpeechSynthesis), animated waveform canvas, chapter timeline, Live Wire rail, Anchor Q&A, and Studio/Sources drawer.

## Quick Start

### Production Single-Server Mode (Spring Boot serving built React UI)
```bash
# 1. Build React bundle into backend/src/main/resources/static
cd /home/antigravity/dispatch-java-react/frontend
npm install
npm run build

# 2. Run Spring Boot on port 8080
cd /home/antigravity/dispatch-java-react/backend
export GEMINI_API_KEY="your-key-here" # optional
mvn spring-boot:run
```

### Development Mode (Hot-Reload React + Spring Boot API)
- Terminal 1 (`backend/`): `mvn spring-boot:run` (port `8080`)
- Terminal 2 (`frontend/`): `npm run dev` (port `5173`, proxies `/api` to `:8080`)
