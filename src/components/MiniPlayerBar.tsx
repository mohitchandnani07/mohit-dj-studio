import React from 'react';
import { motion } from 'framer-motion';
import { Download, Pause, Play, Sliders } from 'lucide-react';
import { useStudio } from '../context/StudioContext';

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export const MiniPlayerBar: React.FC = () => {
  const {
    activeTab,
    studioSubTab,
    activeTrack,
    isPlaying,
    currentTime,
    duration,
    togglePlayPause,
    setActiveTab,
    setStudioSubTab,
    setEffectsSubTab,
    setShowExportModal,
  } = useStudio();

  if (!activeTrack || (activeTab === 'studio' && studioSubTab === 'player')) return null;

  const pct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <motion.div
      initial={{ y: 20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      className="fixed bottom-[68px] left-2 right-2 z-30 max-w-3xl mx-auto"
    >
      <div className="glass-card rounded-2xl overflow-hidden border-fuchsia-500/35 shadow-[0_8px_30px_rgba(0,0,0,0.75)]">
        <div className="h-0.5 w-full bg-white/10">
          <div
            className="h-full bg-gradient-to-r from-rose-500 via-purple-500 to-cyan-400 transition-all duration-150"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="px-3 py-2 flex items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => {
              setActiveTab('studio');
              setStudioSubTab('player');
            }}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
          >
            <div className="w-10 h-10 rounded-xl overflow-hidden bg-purple-950 border border-white/15 shrink-0 flex items-center justify-center">
              {activeTrack.coverArtDataUrl ? (
                <img
                  src={activeTrack.coverArtDataUrl}
                  alt={activeTrack.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-xs font-extrabold text-cyan-300">DJ</span>
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-white truncate">{activeTrack.title}</p>
              <p className="text-[11px] text-slate-400 truncate font-mono">
                {formatClock(currentTime)} / {formatClock(duration || activeTrack.duration)}
                {activeTrack.bpm ? ` • ${Math.round(activeTrack.bpm)} BPM` : ''}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveTab('effects');
                setEffectsSubTab('bass');
              }}
              className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-purple-300"
              title="Open Bass & Effects"
            >
              <Sliders className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowExportModal(true)}
              className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-cyan-300"
              title="Export Mix / Visualizer"
            >
              <Download className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => togglePlayPause()}
              className="w-10 h-10 rounded-xl bg-gradient-to-br from-rose-500 to-purple-600 text-white flex items-center justify-center shadow-lg active:scale-95 transition"
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  );
};
