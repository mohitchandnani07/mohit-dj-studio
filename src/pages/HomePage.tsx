import React, { useRef, useState } from 'react';
import {
  Disc3,
  Download,
  Flame,
  FolderPlus,
  Heart,
  Headphones,
  Music,
  Play,
  Plus,
  Sparkles,
  Upload,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { PwaInstallBanner } from '../components/PwaInstallBanner';
import { YouTubeCard } from '../components/YouTubeCard';
import { useStudio } from '../context/StudioContext';

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export const HomePage: React.FC = () => {
  const {
    tracks,
    projects,
    savedDjPresets,
    exportsHistory,
    importing,
    importAudioFiles,
    generateStarterBeatTrack,
    selectAndLoadTrack,
    createNewProject,
    openProjectById,
    applyPresetBundle,
    toggleFavouriteDjPreset,
    downloadExportById,
    setActiveTab,
    setStudioSubTab,
    setEffectsSubTab,
    setLibrarySubTab,
    setShowExportModal,
  } = useStudio();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const favouritePresets = savedDjPresets.filter((p) => p.favourite);
  const trendingPresets = savedDjPresets.filter((p) => p.isTrending);

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files?.length) {
      await importAudioFiles(e.dataTransfer.files);
      setActiveTab('studio');
    }
  };

  return (
    <div className="space-y-5 pb-36">
      {/* Top Header */}
      <header className="flex items-center justify-between gap-2 pt-1">
        <BrandLogo size="md" />
        <button
          type="button"
          onClick={() => setShowExportModal(true)}
          className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-rose-500/25 to-purple-500/25 border border-rose-400/40 text-xs font-bold text-white flex items-center gap-1.5 hover:from-rose-500/40 transition"
        >
          <Download className="w-3.5 h-3.5 text-cyan-300" />
          Export
        </button>
      </header>

      <PwaInstallBanner />

      {/* Welcome Hero + Dropzone */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        className={`glass-card rounded-3xl p-5 relative overflow-hidden transition ${
          dragOver ? 'border-cyan-400 neon-glow-blue' : ''
        }`}
      >
        <div className="absolute -right-8 -top-10 w-40 h-40 rounded-full bg-fuchsia-600/20 blur-3xl pointer-events-none" />
        <div className="absolute -left-8 -bottom-10 w-40 h-40 rounded-full bg-cyan-500/15 blur-3xl pointer-events-none" />

        <div className="relative z-10 space-y-4">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-purple-500/20 border border-purple-400/30 text-[11px] font-bold text-purple-200">
            <Headphones className="w-3.5 h-3.5 text-cyan-300" />
            WELCOME TO MOHIT DJ STUDIO
          </div>

          <div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
              Mix, Boost Bass &amp; Master in Real Time
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-xl">
              Import MP3, WAV, AAC, M4A or FLAC tracks, sculpt 8 Bass engines &amp; 13 DJ FX, spin
              dual decks, edit multi-track timelines, and export MP3 or Visualizer MP4 videos.
            </p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="audio/*,.mp3,.wav,.aac,.m4a,.flac"
            className="hidden"
            onChange={async (e) => {
              if (e.target.files?.length) {
                await importAudioFiles(e.target.files);
                setActiveTab('studio');
              }
            }}
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              disabled={importing}
              onClick={() => fileInputRef.current?.click()}
              className="py-3.5 px-4 rounded-2xl bg-gradient-to-r from-rose-500 via-fuchsia-600 to-purple-600 text-sm font-extrabold text-white shadow-lg flex items-center justify-center gap-2 active:scale-[0.98] transition"
            >
              <Upload className="w-4 h-4" />
              {importing ? 'Decoding Audio...' : 'Import Music'}
            </button>

            <button
              type="button"
              onClick={async () => {
                await createNewProject();
                setActiveTab('studio');
                setStudioSubTab('mixer');
              }}
              className="py-3.5 px-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-sm font-bold text-white flex items-center justify-center gap-2 active:scale-[0.98] transition"
            >
              <FolderPlus className="w-4 h-4 text-cyan-300" />
              Start New Mix
            </button>

            <button
              type="button"
              disabled={importing}
              onClick={async () => {
                await generateStarterBeatTrack();
                setActiveTab('studio');
              }}
              className="py-3.5 px-4 rounded-2xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-sm font-bold text-cyan-200 flex items-center justify-center gap-2 active:scale-[0.98] transition"
            >
              <Sparkles className="w-4 h-4 text-cyan-300" />
              Load Demo 128 BPM Track
            </button>
          </div>
          <p className="text-[11px] text-slate-400">
            Desktop tip: Drag &amp; drop audio files anywhere onto this card.
          </p>
        </div>
      </section>

      {/* YouTube Link Section */}
      <YouTubeCard compact />

      {/* Trending DJ Presets */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
            <Flame className="w-4 h-4 text-rose-400" />
            Trending DJ Presets
          </h2>
          <button
            type="button"
            onClick={() => {
              setActiveTab('effects');
              setEffectsSubTab('bass');
            }}
            className="text-xs font-semibold text-cyan-300"
          >
            Customize FX
          </button>
        </div>
        <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
          {trendingPresets.map((preset) => (
            <div
              key={preset.id}
              className="glass-panel min-w-[230px] max-w-[250px] rounded-2xl p-3.5 flex flex-col justify-between gap-2.5 shrink-0"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-500/20 text-rose-300 border border-rose-500/30">
                    {preset.tag}
                  </span>
                  <h3 className="text-sm font-bold text-white mt-1.5">{preset.name}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => toggleFavouriteDjPreset(preset)}
                  aria-label="Toggle favourite preset"
                  className="p-1.5 rounded-lg bg-white/5 text-slate-300 hover:text-rose-400"
                >
                  <Heart
                    className={`w-4 h-4 ${preset.favourite ? 'fill-rose-500 text-rose-500' : ''}`}
                  />
                </button>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">{preset.description}</p>
              <button
                type="button"
                onClick={() => applyPresetBundle(preset)}
                className="w-full py-2 rounded-xl bg-gradient-to-r from-purple-600/40 to-cyan-500/30 border border-purple-400/35 text-xs font-bold text-white hover:from-purple-600/60"
              >
                Apply Preset Live
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Favourite Effects */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
            <Heart className="w-4 h-4 text-fuchsia-400" />
            Favourite Effects
          </h2>
          <button
            type="button"
            onClick={() => {
              setActiveTab('effects');
              setEffectsSubTab('djfx');
            }}
            className="text-xs font-semibold text-cyan-300"
          >
            All 21 Effects
          </button>
        </div>
        {favouritePresets.length === 0 ? (
          <div className="glass-panel rounded-2xl p-4 text-xs text-slate-400">
            Tap the heart on any DJ preset to pin your favourite chains here.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {favouritePresets.slice(0, 4).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPresetBundle(preset)}
                className="glass-panel rounded-2xl p-3 text-left flex items-center justify-between gap-2 hover:border-fuchsia-400/50 transition"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white truncate">{preset.name}</p>
                  <p className="text-[11px] text-slate-400 truncate">{preset.description}</p>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-fuchsia-500/20 text-fuchsia-300 text-[11px] font-bold shrink-0">
                  Load
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* My Music Library Preview */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
            <Music className="w-4 h-4 text-cyan-400" />
            My Music Library ({tracks.length})
          </h2>
          <button
            type="button"
            onClick={() => {
              setActiveTab('library');
              setLibrarySubTab('tracks');
            }}
            className="text-xs font-semibold text-cyan-300"
          >
            Manage All
          </button>
        </div>
        {tracks.length === 0 ? (
          <div className="glass-panel rounded-2xl p-5 text-center space-y-2.5">
            <p className="text-xs text-slate-400">
              No imported tracks yet. Upload MP3, WAV, AAC, M4A, or FLAC audio from your device.
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600/30 border border-purple-400/40 text-xs font-bold text-white"
            >
              <Plus className="w-3.5 h-3.5" />
              Import First Track
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {tracks.slice(0, 4).map((trk) => (
              <div
                key={trk.id}
                className="glass-panel rounded-2xl p-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-purple-950 border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                    {trk.coverArtDataUrl ? (
                      <img src={trk.coverArtDataUrl} alt={trk.title} className="w-full h-full object-cover" />
                    ) : (
                      <Disc3 className="w-5 h-5 text-purple-300" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-white truncate">{trk.title}</p>
                    <p className="text-[11px] text-slate-400 truncate">
                      {trk.artist} • {formatDuration(trk.duration)}
                      {trk.bpm ? ` • ${Math.round(trk.bpm)} BPM` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await selectAndLoadTrack(trk.id, true);
                    setActiveTab('studio');
                    setStudioSubTab('player');
                  }}
                  className="px-3 py-2 rounded-xl bg-gradient-to-r from-rose-500 to-purple-600 text-xs font-bold text-white flex items-center gap-1 shrink-0"
                >
                  <Play className="w-3.5 h-3.5" />
                  Mix
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Recent Projects & Exported Music */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-200">
              Recent Projects ({projects.length})
            </h2>
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className="text-xs font-semibold text-cyan-300"
            >
              Projects
            </button>
          </div>
          <div className="space-y-2">
            {projects.slice(0, 3).map((proj) => (
              <button
                key={proj.id}
                type="button"
                onClick={async () => {
                  await openProjectById(proj.id);
                  setActiveTab('studio');
                }}
                className="w-full glass-panel rounded-2xl p-3 text-left flex items-center justify-between gap-2 hover:border-purple-400/40"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white truncate">{proj.name}</p>
                  <p className="text-[11px] text-slate-400">
                    Updated {new Date(proj.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
                <span className="text-xs font-bold text-purple-300 shrink-0">Open</span>
              </button>
            ))}
          </div>
        </section>

        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-200">
              Exported Music ({exportsHistory.length})
            </h2>
            <button
              type="button"
              onClick={() => {
                setActiveTab('library');
                setLibrarySubTab('exports');
              }}
              className="text-xs font-semibold text-cyan-300"
            >
              View All
            </button>
          </div>
          {exportsHistory.length === 0 ? (
            <div className="glass-panel rounded-2xl p-4 text-xs text-slate-400">
              Exported MP3, WAV, and Visualizer MP4 files appear here for instant re-download.
            </div>
          ) : (
            <div className="space-y-2">
              {exportsHistory.slice(0, 3).map((exp) => (
                <div
                  key={exp.id}
                  className="glass-panel rounded-2xl p-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">{exp.fileName}</p>
                    <p className="text-[11px] text-slate-400 uppercase">
                      {exp.format} {exp.bitrateKbps ? `• ${exp.bitrateKbps} kbps` : ''} •{' '}
                      {(exp.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => downloadExportById(exp.id, exp.fileName)}
                    className="p-2 rounded-xl bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30"
                    title="Download"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
