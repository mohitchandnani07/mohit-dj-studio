import React, { useRef } from 'react';

interface KnobProps {
  label: string;
  value: number;
  min: number;
  max: number;
  defaultValue?: number;
  unit?: string;
  accentColor?: string;
  size?: number;
  onChange: (val: number) => void;
}

export const Knob: React.FC<KnobProps> = ({
  label,
  value,
  min,
  max,
  defaultValue = 0,
  unit = '',
  accentColor = '#a855f7',
  size = 54,
  onChange,
}) => {
  const dragStateRef = useRef<{ startY: number; startVal: number } | null>(null);
  const norm = Math.max(0, Math.min(1, (value - min) / (max - min)));
  const angle = -135 + norm * 270;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = { startY: e.clientY, startVal: value };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current) return;
    const dy = dragStateRef.current.startY - e.clientY;
    const span = max - min;
    const next = Math.max(min, Math.min(max, dragStateRef.current.startVal + (dy / 120) * span));
    onChange(Math.round(next * 10) / 10);
  };

  const handlePointerUp = () => {
    dragStateRef.current = null;
  };

  return (
    <div className="flex flex-col items-center gap-1 select-none">
      <div
        role="slider"
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        tabIndex={0}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onDoubleClick={() => onChange(defaultValue)}
        onKeyDown={(e) => {
          const step = (max - min) / 20;
          if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
            e.preventDefault();
            onChange(Math.min(max, Math.round((value + step) * 10) / 10));
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
            e.preventDefault();
            onChange(Math.max(min, Math.round((value - step) * 10) / 10));
          }
        }}
        className="relative flex items-center justify-center rounded-full cursor-ns-resize touch-none bg-gradient-to-b from-slate-800 to-slate-950 border border-white/15 shadow-inner"
        style={{ width: size, height: size }}
        title="Drag up/down to adjust, double-tap to reset"
      >
        <svg className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none" viewBox="0 0 60 60">
          <circle
            cx="30"
            cy="30"
            r="25"
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="4"
            strokeDasharray="118 160"
            strokeDashoffset="-21"
            strokeLinecap="round"
          />
          <circle
            cx="30"
            cy="30"
            r="25"
            fill="none"
            stroke={accentColor}
            strokeWidth="4"
            strokeDasharray={`${norm * 118} 160`}
            strokeDashoffset="-21"
            strokeLinecap="round"
          />
        </svg>
        <div
          className="w-7 h-7 rounded-full bg-gradient-to-br from-slate-700 to-black border border-white/20 flex items-start justify-center shadow"
          style={{ transform: `rotate(${angle}deg)` }}
        >
          <span
            className="w-1 h-2.5 rounded-full mt-0.5"
            style={{ backgroundColor: accentColor, boxShadow: `0 0 6px ${accentColor}` }}
          />
        </div>
      </div>
      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-300">{label}</span>
      <span className="text-[10px] font-mono text-cyan-300">
        {value > 0 && min < 0 ? `+${value}` : value}
        {unit}
      </span>
    </div>
  );
};
