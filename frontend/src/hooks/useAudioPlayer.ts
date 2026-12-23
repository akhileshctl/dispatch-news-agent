import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";
import type { AudioEngine, Briefing, VoicePreset } from "../types";

interface UseAudioPlayerOptions {
  briefing: Briefing | null;
  geminiConfigured: boolean;
  geminiVoices: VoicePreset[];
  onNotify: (msg: string) => void;
}

export function useAudioPlayer({
  briefing,
  geminiConfigured,
  geminiVoices,
  onNotify,
}: UseAudioPlayerOptions) {
  const [audioEngine, setAudioEngineState] = useState<AudioEngine>("browser");
  const [browserVoices, setBrowserVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoice, setSelectedVoiceState] = useState<string>("");
  const [speed, setSpeedState] = useState<number>(1.0);
  const [currentSegmentIdx, setCurrentSegmentIdx] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState<boolean>(false);
  const [singleClipLabel, setSingleClipLabel] = useState<string | null>(null);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const blobCacheRef = useRef<Map<string, string>>(new Map());
  const nonceRef = useRef<number>(0);
  const engineRef = useRef<AudioEngine>(audioEngine);
  const voiceRef = useRef<string>(selectedVoice);
  const speedRef = useRef<number>(speed);
  const browserVoicesRef = useRef<SpeechSynthesisVoice[]>(browserVoices);
  const geminiConfiguredRef = useRef<boolean>(geminiConfigured);

  engineRef.current = audioEngine;
  voiceRef.current = selectedVoice;
  speedRef.current = speed;
  browserVoicesRef.current = browserVoices;
  geminiConfiguredRef.current = geminiConfigured;

  useEffect(() => {
    audioElRef.current = new Audio();
    return () => {
      nonceRef.current += 1;
      audioElRef.current?.pause();
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      blobCacheRef.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  // Load browser speech voices
  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const loadVoices = () => {
      const raw = window.speechSynthesis.getVoices() || [];
      const english = raw.filter((v) => /^en/i.test(v.lang));
      const list = [...(english.length ? english : raw)];
      list.sort((a, b) => {
        const score = (v: SpeechSynthesisVoice) => {
          const n = v.name.toLowerCase();
          if (n.includes("natural") || n.includes("neural")) return 4;
          if (n.includes("google") || n.includes("samantha") || n.includes("daniel") || n.includes("aria")) return 3;
          if (v.localService) return 2;
          return 1;
        };
        return score(b) - score(a);
      });
      setBrowserVoices(list);
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }, []);

  // Sync engine & default voice when Gemini connection changes
  useEffect(() => {
    if (geminiConfigured) {
      setAudioEngineState("gemini");
      setSelectedVoiceState((prev) =>
        geminiVoices.some((v) => v.id === prev) ? prev : geminiVoices[0]?.id || "Kore"
      );
    } else {
      setAudioEngineState("browser");
      setSelectedVoiceState((prev) =>
        browserVoices.some((v) => v.name === prev) ? prev : browserVoices[0]?.name || ""
      );
    }
  }, [geminiConfigured, geminiVoices, browserVoices]);

  const stop = useCallback(() => {
    nonceRef.current += 1;
    setIsPlaying(false);
    setIsLoadingAudio(false);
    setSingleClipLabel(null);
    const audio = audioElRef.current;
    if (audio) {
      audio.pause();
      audio.onended = null;
      audio.onerror = null;
    }
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  // Reset segment index when a new briefing arrives
  useEffect(() => {
    stop();
    setCurrentSegmentIdx(0);
  }, [briefing?.id, stop]);

  const fetchGeminiAudioUrl = useCallback(async (text: string, voice: string) => {
    const key = `${voice}::${text}`;
    const cached = blobCacheRef.current.get(key);
    if (cached) return cached;
    const blob = await api.synthesizeTts(text, voice);
    const url = URL.createObjectURL(blob);
    blobCacheRef.current.set(key, url);
    return url;
  }, []);

  const speakBrowserText = useCallback((text: string, nonce: number) => {
    return new Promise<"done" | "cancelled">((resolve, reject) => {
      if (!("speechSynthesis" in window)) {
        reject(new Error("Browser speech synthesis is unavailable."));
        return;
      }
      window.speechSynthesis.cancel();
      const sentences = text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [text];
      const chunks: string[] = [];
      let buf = "";
      for (const s of sentences) {
        if ((buf + " " + s).trim().length > 240 && buf) {
          chunks.push(buf.trim());
          buf = s;
        } else {
          buf = (buf + " " + s).trim();
        }
      }
      if (buf.trim()) chunks.push(buf.trim());

      let idx = 0;
      const chosen = browserVoicesRef.current.find((v) => v.name === voiceRef.current) || null;

      const speakNext = () => {
        if (nonce !== nonceRef.current) {
          resolve("cancelled");
          return;
        }
        if (idx >= chunks.length) {
          resolve("done");
          return;
        }
        const utt = new SpeechSynthesisUtterance(chunks[idx++]);
        if (chosen) utt.voice = chosen;
        utt.rate = speedRef.current;
        utt.onend = () => speakNext();
        utt.onerror = (ev) => {
          if (ev.error === "canceled" || ev.error === "interrupted") {
            resolve("cancelled");
          } else {
            reject(new Error(ev.error || "Speech synthesis error"));
          }
        };
        window.speechSynthesis.speak(utt);
      };
      speakNext();
    });
  }, []);

  const playTextWithEngine = useCallback(
    async (text: string, nonce: number): Promise<"done" | "cancelled"> => {
      if (engineRef.current === "gemini" && geminiConfiguredRef.current) {
        setIsLoadingAudio(true);
        try {
          const url = await fetchGeminiAudioUrl(text, voiceRef.current || "Kore");
          if (nonce !== nonceRef.current) return "cancelled";
          setIsLoadingAudio(false);
          setIsPlaying(true);

          return await new Promise<"done" | "cancelled">((resolve, reject) => {
            const audio = audioElRef.current!;
            audio.src = url;
            audio.playbackRate = speedRef.current;
            audio.onended = () => resolve("done");
            audio.onerror = () => reject(new Error("Audio playback failed"));
            audio.play().catch(reject);
          });
        } catch {
          if (nonce !== nonceRef.current) return "cancelled";
          setIsLoadingAudio(false);
          onNotify("Gemini TTS unavailable — falling back to Browser Speech");
          setAudioEngineState("browser");
          engineRef.current = "browser";
        }
      }
      setIsLoadingAudio(false);
      setIsPlaying(true);
      return speakBrowserText(text, nonce);
    },
    [fetchGeminiAudioUrl, onNotify, speakBrowserText]
  );

  const playFromSegment = useCallback(
    async (index: number) => {
      if (!briefing || !briefing.segments.length) return;
      const clamped = Math.max(0, Math.min(index, briefing.segments.length - 1));
      stop();
      const nonce = nonceRef.current;
      setSingleClipLabel(null);
      setCurrentSegmentIdx(clamped);
      setIsPlaying(true);

      for (let i = clamped; i < briefing.segments.length; i++) {
        if (nonce !== nonceRef.current) return;
        setCurrentSegmentIdx(i);

        // Prefetch upcoming chapter audio if Gemini TTS is active
        const nextSeg = briefing.segments[i + 1];
        if (nextSeg && engineRef.current === "gemini" && geminiConfiguredRef.current) {
          fetchGeminiAudioUrl(nextSeg.spoken_script, voiceRef.current || "Kore").catch(() => {});
        }

        try {
          const outcome = await playTextWithEngine(briefing.segments[i].spoken_script, nonce);
          if (outcome === "cancelled" || nonce !== nonceRef.current) return;
        } catch (err) {
          onNotify(err instanceof Error ? err.message : "Audio playback error");
          stop();
          return;
        }
      }

      if (nonce === nonceRef.current) {
        setIsPlaying(false);
        setIsLoadingAudio(false);
        onNotify("Briefing finished");
      }
    },
    [briefing, fetchGeminiAudioUrl, onNotify, playTextWithEngine, stop]
  );

  const playSingleClip = useCallback(
    async (label: string, text: string) => {
      stop();
      const nonce = nonceRef.current;
      setSingleClipLabel(label);
      setIsPlaying(true);
      try {
        const outcome = await playTextWithEngine(text, nonce);
        if (outcome !== "cancelled" && nonce === nonceRef.current) {
          setIsPlaying(false);
          setSingleClipLabel(null);
        }
      } catch (err) {
        onNotify(err instanceof Error ? err.message : "Could not play clip");
        stop();
      }
    },
    [onNotify, playTextWithEngine, stop]
  );

  const togglePlayPause = useCallback(() => {
    if (isPlaying || isLoadingAudio) {
      stop();
    } else {
      playFromSegment(currentSegmentIdx);
    }
  }, [currentSegmentIdx, isLoadingAudio, isPlaying, playFromSegment, stop]);

  const setAudioEngine = useCallback(
    (engine: AudioEngine) => {
      setAudioEngineState(engine);
      engineRef.current = engine;
      if (engine === "gemini") {
        const v = geminiVoices[0]?.id || "Kore";
        setSelectedVoiceState(v);
        voiceRef.current = v;
      } else {
        const v = browserVoices[0]?.name || "";
        setSelectedVoiceState(v);
        voiceRef.current = v;
      }
      if (isPlaying) playFromSegment(currentSegmentIdx);
    },
    [browserVoices, currentSegmentIdx, geminiVoices, isPlaying, playFromSegment]
  );

  const setSelectedVoice = useCallback(
    (voice: string) => {
      setSelectedVoiceState(voice);
      voiceRef.current = voice;
      if (isPlaying) playFromSegment(currentSegmentIdx);
    },
    [currentSegmentIdx, isPlaying, playFromSegment]
  );

  const setSpeed = useCallback(
    (nextSpeed: number) => {
      setSpeedState(nextSpeed);
      speedRef.current = nextSpeed;
      if (audioElRef.current) {
        audioElRef.current.playbackRate = nextSpeed;
      }
      if (isPlaying && engineRef.current === "browser") {
        playFromSegment(currentSegmentIdx);
      }
    },
    [currentSegmentIdx, isPlaying, playFromSegment]
  );

  return {
    audioEngine,
    setAudioEngine,
    browserVoices,
    selectedVoice,
    setSelectedVoice,
    speed,
    setSpeed,
    currentSegmentIdx,
    isPlaying,
    isLoadingAudio,
    singleClipLabel,
    playFromSegment,
    playSingleClip,
    togglePlayPause,
    stop,
  };
}
