import React, { useEffect, useRef } from 'react';

interface WaveformCanvasProps {
  peaks: number[];
  duration: number;
  currentTime: number;
  analyser?: AnalyserNode;
  isPlaying?: boolean;
  accentColor?: string;
  height?: number;
  cuePoint?: number;
  onSeek?: (seconds: number) => void;
}

export const WaveformCanvas: React.FC<WaveformCanvasProps> = ({
  peaks,
  duration,
  currentTime,
  analyser,
  isPlaying = false,
  accentColor = '#ff2e63',
  height = 84,
  cuePoint,
  onSeek,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let rafId = 0;

    const draw = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(240, Math.floor(rect.width));
      const h = height;

      if (canvas.width !== width * dpr || canvas.height !== h * dpr) {
        canvas.width = width * dpr;
        canvas.height = h * dpr;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, h);

      // Subtle background grid
      ctx.fillStyle = 'rgba(10, 7, 22, 0.55)';
      ctx.fillRect(0, 0, width, h);

      const bars = peaks.length > 0 ? peaks : new Array(100).fill(0.15);
      const progress = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;
      const barWidth = width / bars.length;
      const midY = h / 2;

      // Optional live FFT backdrop glow
      let freqBoost = 0;
      if (analyser && isPlaying) {
        const freqData = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(freqData);
        let subSum = 0;
        for (let i = 0; i < 12; i++) subSum += freqData[i];
        freqBoost = (subSum / (12 * 255)) * 0.16;

        // Draw subtle translucent spectrum behind waveform
        const specStep = Math.max(1, Math.floor(freqData.length / 48));
        ctx.fillStyle = 'rgba(0, 212, 255, 0.12)';
        const colW = width / 48;
        for (let i = 0; i < 48; i++) {
          const v = freqData[i * specStep] / 255;
          const colH = v * h * 0.72;
          ctx.fillRect(i * colW, h - colH, Math.max(1, colW - 2), colH);
        }
      }

      for (let i = 0; i < bars.length; i++) {
        const x = i * barWidth;
        const barFrac = i / bars.length;
        const played = barFrac <= progress;
        const amp = Math.min(1, bars[i] * (1 + freqBoost));
        const barH = Math.max(4, amp * (h * 0.84));

        if (played) {
          const g = ctx.createLinearGradient(0, midY - barH / 2, 0, midY + barH / 2);
          g.addColorStop(0, '#00d4ff');
          g.addColorStop(0.5, '#a855f7');
          g.addColorStop(1, accentColor);
          ctx.fillStyle = g;
        } else {
          ctx.fillStyle = 'rgba(148, 163, 184, 0.34)';
        }

        ctx.beginPath();
        ctx.roundRect(x + 0.5, midY - barH / 2, Math.max(1.5, barWidth - 1.2), barH, 2);
        ctx.fill();
      }

      // Cue marker
      if (typeof cuePoint === 'number' && duration > 0) {
        const cx = (cuePoint / duration) * width;
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx, 0);
        ctx.lineTo(cx, h);
        ctx.stroke();
      }

      // Playhead line
      if (duration > 0) {
        const px = progress * width;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.shadowColor = '#00d4ff';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.moveTo(px, 0);
        ctx.lineTo(px, h);
        ctx.stroke();
      }

      ctx.restore();
      if (isPlaying) {
        rafId = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [peaks, duration, currentTime, analyser, isPlaying, accentColor, height, cuePoint]);

  const handlePointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!onSeek || duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(frac * duration);
  };

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={handlePointer}
      style={{ height }}
      className="w-full rounded-xl border border-white/10 cursor-pointer touch-none block"
    />
  );
};
