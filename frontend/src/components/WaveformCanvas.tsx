import { useEffect, useRef } from "react";

interface WaveformCanvasProps {
  isPlaying: boolean;
  isLoading: boolean;
  progressRatio: number;
  hasBriefing: boolean;
}

export function WaveformCanvas({
  isPlaying,
  isLoading,
  progressRatio,
  hasBriefing,
}: WaveformCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({ isPlaying, isLoading, progressRatio, hasBriefing });
  stateRef.current = { isPlaying, isLoading, progressRatio, hasBriefing };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const bars = 44;
    let phase = 0;
    let rafId = 0;

    const draw = () => {
      const { isPlaying: playing, isLoading: loading, progressRatio: ratio, hasBriefing: ready } =
        stateRef.current;

      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0) {
        const targetW = Math.round(rect.width * dpr);
        const targetH = Math.round(rect.height * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
      }

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const gap = 4 * dpr;
      const barW = Math.max(2 * dpr, (w - gap * (bars - 1)) / bars);
      const midY = h / 2;

      phase += playing ? 0.11 : loading ? 0.06 : 0.015;

      for (let i = 0; i < bars; i++) {
        const norm = i / (bars - 1);
        const envelope = Math.sin(norm * Math.PI);
        let amp: number;

        if (playing) {
          const v1 = Math.sin(phase * 1.4 + i * 0.45);
          const v2 = Math.cos(phase * 0.9 - i * 0.28);
          amp = (0.22 + 0.72 * Math.abs(v1 * 0.6 + v2 * 0.4)) * (0.35 + 0.65 * envelope);
        } else if (loading) {
          amp = (0.18 + 0.24 * Math.abs(Math.sin(phase * 1.6 + i * 0.3))) * (0.5 + 0.5 * envelope);
        } else {
          amp = (0.14 + 0.18 * Math.abs(Math.sin(i * 0.62 + 0.8))) * (0.4 + 0.6 * envelope);
        }

        const barH = Math.max(4 * dpr, amp * (h * 0.84));
        const x = i * (barW + gap);
        const y = midY - barH / 2;

        if (norm <= ratio && ready) {
          ctx.fillStyle = playing ? "#e05334" : "#b86855";
        } else {
          ctx.fillStyle = "#47433c";
        }

        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, barW / 2);
        ctx.fill();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return <canvas ref={canvasRef} className="waveform-canvas" width={520} height={40} aria-hidden="true" />;
}
