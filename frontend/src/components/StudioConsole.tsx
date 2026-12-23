import type { RefObject } from "react";
import type { AudioEngine, Briefing, VoicePreset } from "../types";
import { formatDuration } from "../utils";
import { WaveformCanvas } from "./WaveformCanvas";

interface StudioConsoleProps {
  consoleRef: RefObject<HTMLElement | null>;
  briefing: Briefing | null;
  isProducing: boolean;
  errorMsg: string | null;
  geminiConfigured: boolean;
  geminiVoices: VoicePreset[];
  browserVoices: SpeechSynthesisVoice[];
  audioEngine: AudioEngine;
  selectedVoice: string;
  speed: number;
  currentSegmentIdx: number;
  isPlaying: boolean;
  isLoadingAudio: boolean;
  singleClipLabel: string | null;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onJumpToSegment: (idx: number) => void;
  onEngineChange: (engine: AudioEngine) => void;
  onVoiceChange: (voice: string) => void;
  onSpeedChange: (speed: number) => void;
}

export function StudioConsole({
  consoleRef,
  briefing,
  isProducing,
  errorMsg,
  geminiConfigured,
  geminiVoices,
  browserVoices,
  audioEngine,
  selectedVoice,
  speed,
  currentSegmentIdx,
  isPlaying,
  isLoadingAudio,
  singleClipLabel,
  onTogglePlay,
  onPrev,
  onNext,
  onJumpToSegment,
  onEngineChange,
  onVoiceChange,
  onSpeedChange,
}: StudioConsoleProps) {
  const hasBriefing = Boolean(briefing && briefing.segments.length > 0);
  const currentSeg = hasBriefing ? briefing!.segments[currentSegmentIdx] : null;
  const storyCount = briefing ? briefing.segments.filter((s) => s.kind === "story").length : 0;

  const stateLabel = isProducing
    ? "PRODUCING"
    : errorMsg
    ? "ERROR"
    : isLoadingAudio
    ? "SYNTHESIZING"
    : isPlaying
    ? "ON AIR"
    : hasBriefing
    ? "READY"
    : "STAND BY";

  const elapsedEst = hasBriefing
    ? briefing!.segments
        .slice(0, currentSegmentIdx)
        .reduce((sum, s) => sum + s.estimated_seconds, 0)
    : 0;

  const segPrefix = currentSeg
    ? currentSeg.kind === "intro"
      ? "Intro"
      : currentSeg.kind === "outro"
      ? "Outro"
      : `Ch ${String(currentSeg.chapter_number ?? 1).padStart(2, "0")}`
    : "";

  const nowPlayingText = singleClipLabel
    ? singleClipLabel
    : currentSeg
    ? `${segPrefix}: ${currentSeg.headline}`
    : "Ready to play";

  const progressRatio = hasBriefing
    ? (currentSegmentIdx + (isPlaying ? 0.5 : 0)) / Math.max(1, briefing!.segments.length)
    : 0;

  return (
    <article
      ref={consoleRef}
      id="studio-console"
      className={`studio-console ${isPlaying ? "is-playing" : ""}`}
    >
      <div className="console-top">
        <div className="on-air-badge">
          <span className="on-air-dot" aria-hidden="true" />
          <span id="console-state-label">{stateLabel}</span>
        </div>
        <div id="console-meta-mono" className="console-meta-mono">
          {briefing
            ? `${storyCount} Stories · ~${formatDuration(briefing.total_estimated_seconds)} · ${
                briefing.powered_by === "gemini" ? briefing.model_name : "Local RSS Broadcaster"
              }`
            : "Preparing studio..."}
        </div>
      </div>

      <h2 id="briefing-title" className="console-title">
        {errorMsg
          ? "Could not produce briefing"
          : briefing
          ? briefing.edition_title
          : "Producing your first audio dispatch..."}
      </h2>
      <p id="briefing-subtitle" className="console-subtitle">
        {errorMsg
          ? errorMsg
          : briefing
          ? briefing.subtitle
          : "Fetching live Tech & AI and World News wires and assembling your podcast script."}
      </p>

      <div className="transport-row">
        <div className="transport-buttons">
          <button
            id="btn-prev-chapter"
            className="btn-transport-sm"
            type="button"
            aria-label="Previous chapter"
            disabled={!hasBriefing || currentSegmentIdx <= 0}
            onClick={onPrev}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M6 6h2v12H6zm3.5 6 8.5 6V6z" />
            </svg>
          </button>

          <button
            id="btn-play-pause"
            className="btn-play-main"
            type="button"
            aria-label={isPlaying ? "Pause briefing" : "Play briefing"}
            disabled={!hasBriefing}
            onClick={onTogglePlay}
          >
            {isPlaying ? (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
              </svg>
            ) : (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M8 5v14l11-7z" />
              </svg>
            )}
          </button>

          <button
            id="btn-next-chapter"
            className="btn-transport-sm"
            type="button"
            aria-label="Next chapter"
            disabled={!hasBriefing || currentSegmentIdx >= (briefing?.segments.length ?? 1) - 1}
            onClick={onNext}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" />
            </svg>
          </button>
        </div>

        <div className="waveform-wrap">
          <div className="now-playing-line">
            <span id="now-playing-label" className="now-playing-label">
              {nowPlayingText}
            </span>
            <span id="now-playing-time" className="now-playing-time">
              {formatDuration(elapsedEst)} / {formatDuration(briefing?.total_estimated_seconds)}
            </span>
          </div>
          <WaveformCanvas
            isPlaying={isPlaying}
            isLoading={isLoadingAudio}
            progressRatio={progressRatio}
            hasBriefing={hasBriefing}
          />
        </div>
      </div>

      {hasBriefing && (
        <div id="chapter-timeline" className="chapter-timeline" aria-label="Chapter progress">
          {briefing!.segments.map((seg, idx) => (
            <button
              key={seg.id}
              type="button"
              className={`timeline-pill ${
                idx < currentSegmentIdx ? "is-done" : idx === currentSegmentIdx ? "is-current" : ""
              }`}
              title={seg.headline}
              aria-label={`Jump to ${seg.headline}`}
              onClick={() => onJumpToSegment(idx)}
            />
          ))}
        </div>
      )}

      <div className="audio-controls-footer">
        <div className="console-select-group">
          <label className="console-field">
            Engine
            <select
              id="select-audio-engine"
              className="console-select"
              value={audioEngine}
              onChange={(e) => onEngineChange(e.target.value as AudioEngine)}
            >
              <option value="browser">Browser Speech</option>
              <option value="gemini" disabled={!geminiConfigured}>
                {geminiConfigured ? "Gemini Neural TTS" : "Gemini Neural TTS (Add API Key)"}
              </option>
            </select>
          </label>

          <label className="console-field">
            Voice
            <select
              id="select-voice"
              className="console-select"
              value={selectedVoice}
              onChange={(e) => onVoiceChange(e.target.value)}
            >
              {audioEngine === "gemini" ? (
                geminiVoices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label} — {v.tone}
                  </option>
                ))
              ) : browserVoices.length > 0 ? (
                browserVoices.slice(0, 14).map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name.replace(/Microsoft |Google |Apple /g, "")}
                  </option>
                ))
              ) : (
                <option value="">System Default Voice</option>
              )}
            </select>
          </label>

          <label className="console-field">
            Speed
            <select
              id="select-speed"
              className="console-select"
              value={String(speed)}
              onChange={(e) => onSpeedChange(parseFloat(e.target.value) || 1.0)}
            >
              <option value="0.85">0.85x</option>
              <option value="1">1.0x</option>
              <option value="1.15">1.15x</option>
              <option value="1.3">1.3x</option>
              <option value="1.5">1.5x</option>
            </select>
          </label>
        </div>

        <span className="engine-note">
          {audioEngine === "gemini"
            ? "Gemini Studio Neural Voice"
            : geminiConfigured
            ? "Instant Browser Speech (Gemini TTS ready)"
            : "Instant Browser Speech — add Gemini key for Neural Voices"}
        </span>
      </div>
    </article>
  );
}
