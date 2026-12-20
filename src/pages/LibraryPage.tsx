import React, { useRef, useState } from 'react';
import {
  Disc3,
  Download,
  ListMusic,
  Music,
  Play,
  Plus,
  Scissors,
  Trash2,
  Upload,
  Volume2,
  Youtube,
  Zap,
} from 'lucide-react';
import { YouTubeCard } from '../components/YouTubeCard';
import { useStudio } from '../context/StudioContext';
import { getExportBlob } from '../services/db';
import { BUILT_IN_SFX_ASSETS, SFX_CATEGORIES, previewSfxAsset } from '../services/sfxLibrary';
import type { LibrarySubTab, SfxCategory } from '../types/audio';

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export const LibraryPage: React.FC = () => {
  const {
    librarySubTab,
    setLibrarySubTab,
    tracks,
    playlists,
    exportsHistory,
    customSfx,
    activeTrack,
    importAudioFiles,
    importCustomSfxFile,
    getCustomSfxBuffer,
    selectAndLoadTrack,
    deleteTrackById,
    loadTrackIntoEditorTimeline,
    createPlaylist,
    toggleTrackInPlaylist,
    deletePlaylistById,
    downloadExportById,
    deleteExportById,
    updateTimeline,
    setActiveTab,
    setStudioSubTab,
    pushToast,
  } = useStudio();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const customSfxRef = useRef<HTMLInputElement | null>(null);
  const [selectedSfxCategory, setSelectedSfxCategory] = useState<SfxCategory | 'All'>('All');
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [previewExportUrl, setPreviewExportUrl] = useState<{
    id: string;
    url: string;
    kind: 'audio' | 'video';
  } | null>(null);

  const subTabs: Array<{ id: LibrarySubTab; label: string }> = [
    { id: 'tracks', label: 'Music' },
    { id: 'playlists', label: 'Playlists' },
    { id: 'sfx', label: 'DJ Sound FX' },
    { id: 'youtube', label: 'YouTube' },
    { id: 'exports', label: 'Exports' },
  ];

  const allSfx = [...customSfx, ...BUILT_IN_SFX_ASSETS];
  const filteredSfx =
    selectedSfxCategory === 'All'
      ? allSfx
      : allSfx.filter((s) => s.category === selectedSfxCategory);

  const handlePlayExport = async (id: string, kind: 'audio' | 'video') => {
    const blob = await getExportBlob(id);
    if (!blob) {
      pushToast('Export data missing from IndexedDB.', 'error');
      return;
    }
    if (previewExportUrl?.url) URL.revokeObjectURL(previewExportUrl.url);
    const url = URL.createObjectURL(blob);
    setPreviewExportUrl({ id, url, kind });
  };

  return (
    <div className="space-y-4 pb-36">
      <div className="flex items-center justify-between pt-1">
        <div>
          <h1 className="text-xl font-black text-white">Music &amp; DJ Sound Library</h1>
          <p className="text-xs text-slate-400">
            Import local tracks, organize playlists, trigger SFX &amp; browse exports
          </p>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="audio/*,.mp3,.wav,.aac,.m4a,.flac"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) importAudioFiles(e.target.files);
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-rose-500 to-purple-600 text-xs font-extrabold text-white flex items-center gap-1.5 shadow-lg"
        >
          <Upload className="w-3.5 h-3.5" />
          Import
        </button>
      </div>

      {/* Sub-navigation */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {subTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setLibrarySubTab(t.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 transition ${
              librarySubTab === t.id
                ? 'bg-gradient-to-r from-purple-600 to-cyan-600 text-white shadow'
                : 'bg-white/5 text-slate-400 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 1. MUSIC LIBRARY */}
      {librarySubTab === 'tracks' && (
        <div className="space-y-3">
          {tracks.length === 0 ? (
            <div className="glass-card rounded-2xl p-6 text-center space-y-3">
              <Music className="w-10 h-10 text-purple-400 mx-auto" />
              <p className="text-sm font-bold text-white">Your Music Library is Empty</p>
              <p className="text-xs text-slate-400">
                Supports MP3, WAV, AAC, M4A &amp; FLAC. Files stay privately in your browser&apos;s
                IndexedDB storage.
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-500 to-purple-600 text-xs font-extrabold text-white"
              >
                Choose Audio Files
              </button>
            </div>
          ) : (
            tracks.map((trk) => {
              const isActive = activeTrack?.id === trk.id;
              return (
                <div
                  key={trk.id}
                  className={`glass-card rounded-2xl p-3.5 space-y-2.5 ${
                    isActive ? 'border-cyan-400/60' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-xl bg-purple-950 border border-white/15 overflow-hidden shrink-0 flex items-center justify-center">
                        {trk.coverArtDataUrl ? (
                          <img
                            src={trk.coverArtDataUrl}
                            alt={trk.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Disc3 className="w-6 h-6 text-fuchsia-300" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-white truncate">{trk.title}</p>
                        <p className="text-xs text-slate-400 truncate">
                          {trk.artist} • {formatClock(trk.duration)} •{' '}
                          {Math.round(trk.bpm || 120)} BPM
                        </p>
                        <p className="text-[10px] font-mono text-slate-500 uppercase">
                          {trk.fileName.split('.').pop()} • {(trk.sizeBytes / (1024 * 1024)).toFixed(2)} MB •{' '}
                          {trk.sampleRate}Hz
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => deleteTrackById(trk.id)}
                      aria-label={`Delete ${trk.title}`}
                      className="p-2 rounded-xl bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await selectAndLoadTrack(trk.id, true);
                        setActiveTab('studio');
                        setStudioSubTab('player');
                      }}
                      className="flex-1 py-2 px-3 rounded-xl bg-gradient-to-r from-rose-500 to-purple-600 text-xs font-bold text-white flex items-center justify-center gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Play in Studio
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await loadTrackIntoEditorTimeline(trk.id);
                        setActiveTab('studio');
                        setStudioSubTab('editor');
                      }}
                      className="py-2 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-cyan-200 flex items-center gap-1.5"
                    >
                      <Scissors className="w-3.5 h-3.5" />
                      Add to Editor
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* 2. PLAYLISTS */}
      {librarySubTab === 'playlists' && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newPlaylistName.trim()) return;
              await createPlaylist(newPlaylistName);
              setNewPlaylistName('');
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={newPlaylistName}
              onChange={(e) => setNewPlaylistName(e.target.value)}
              placeholder="New playlist name (e.g. Saturday Club Set)"
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
            />
            <button
              type="submit"
              className="px-4 py-2.5 rounded-xl bg-purple-600 text-xs font-extrabold text-white flex items-center gap-1"
            >
              <Plus className="w-4 h-4" />
              Create
            </button>
          </form>

          {playlists.length === 0 ? (
            <div className="glass-panel rounded-2xl p-6 text-center text-xs text-slate-400">
              <ListMusic className="w-8 h-8 text-purple-400 mx-auto mb-2" />
              Create custom DJ set playlists and assign imported tracks below.
            </div>
          ) : (
            playlists.map((pl) => (
              <div key={pl.id} className="glass-card rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-white">{pl.name}</h3>
                    <p className="text-[11px] text-slate-400">{pl.trackIds.length} tracks</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => deletePlaylistById(pl.id)}
                    className="p-2 rounded-xl bg-white/5 text-slate-400 hover:text-rose-400"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {tracks.length > 0 && (
                  <div className="space-y-1.5 pt-1 border-t border-white/10">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Toggle Tracks in Playlist:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {tracks.map((trk) => {
                        const included = pl.trackIds.includes(trk.id);
                        return (
                          <button
                            key={trk.id}
                            type="button"
                            onClick={() => toggleTrackInPlaylist(pl.id, trk.id)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                              included
                                ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                                : 'bg-white/5 border-white/10 text-slate-400'
                            }`}
                          >
                            {included ? '✓ ' : '+ '}
                            {trk.title.slice(0, 24)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* 3. DJ SOUND FX LIBRARY (10 Categories) */}
      {librarySubTab === 'sfx' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-slate-300">
              100% original synthesized royalty-free DJ sound pads. Tap to trigger live or insert into timeline!
            </p>
            <input
              ref={customSfxRef}
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) importCustomSfxFile(f);
              }}
            />
            <button
              type="button"
              onClick={() => customSfxRef.current?.click()}
              className="px-3 py-1.5 rounded-xl bg-white/10 text-xs font-bold text-cyan-200 shrink-0"
            >
              + Custom SFX
            </button>
          </div>

          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {(['All', ...SFX_CATEGORIES] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedSfxCategory(cat)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-bold shrink-0 border ${
                  selectedSfxCategory === cat
                    ? 'bg-rose-500/25 border-rose-400 text-white'
                    : 'bg-white/5 border-white/10 text-slate-400'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {filteredSfx.map((sfx) => (
              <div
                key={sfx.id}
                className="glass-panel rounded-2xl p-3 flex flex-col justify-between gap-2 border-white/10"
              >
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-purple-300">
                    {sfx.category}
                  </span>
                  <p className="text-xs font-extrabold text-white mt-0.5">{sfx.name}</p>
                  <p className="text-[10px] font-mono text-slate-400">
                    {sfx.duration.toFixed(2)}s {sfx.bpm ? `• ${sfx.bpm} BPM` : ''}
                  </p>
                </div>

                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      const customBuf = sfx.isCustom ? await getCustomSfxBuffer(sfx.id) : undefined;
                      await previewSfxAsset(sfx.id, customBuf);
                    }}
                    className="flex-1 py-2 rounded-xl bg-gradient-to-r from-rose-500/80 to-purple-600/80 text-[11px] font-extrabold text-white flex items-center justify-center gap-1 active:scale-95 transition"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    Fire
                  </button>
                  {!sfx.isCustom && (
                    <button
                      type="button"
                      onClick={() => {
                        updateTimeline((prev) => ({
                          ...prev,
                          clips: [
                            ...prev.clips,
                            {
                              id: `clip_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                              trackLane: 'sfx',
                              label: sfx.name,
                              sfxId: sfx.id,
                              startTime: prev.playhead,
                              sourceOffset: 0,
                              duration: sfx.duration,
                              fadeIn: 0,
                              fadeOut: 0.05,
                              gain: 1,
                              muted: false,
                              peaks: [0.6, 0.95, 0.8, 0.6, 0.4, 0.2],
                              color: sfx.color,
                            },
                          ],
                        }));
                        pushToast(`Inserted "${sfx.name}" at Editor playhead`, 'success');
                      }}
                      className="px-2.5 py-2 rounded-xl bg-cyan-500/20 text-cyan-200 text-[11px] font-bold"
                      title="Insert into Audio Editor timeline"
                    >
                      <Zap className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. YOUTUBE INTEGRATION */}
      {librarySubTab === 'youtube' && (
        <div className="space-y-3">
          <div className="glass-panel rounded-2xl p-3 flex items-center gap-2 text-xs text-slate-300">
            <Youtube className="w-5 h-5 text-red-400 shrink-0" />
            <span>
              Look up permitted video metadata, preview inside the official YouTube IFrame Player,
              or pair with an owned local audio file for DJ mixing.
            </span>
          </div>
          <YouTubeCard />
        </div>
      )}

      {/* 5. EXPORTED MUSIC & VIDEOS */}
      {librarySubTab === 'exports' && (
        <div className="space-y-3">
          {previewExportUrl && (
            <div className="glass-card rounded-2xl p-3 space-y-2 border-cyan-400/40">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-cyan-300">Export Preview Player</p>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(previewExportUrl.url);
                    setPreviewExportUrl(null);
                  }}
                  className="text-xs text-slate-400 hover:text-white"
                >
                  Close
                </button>
              </div>
              {previewExportUrl.kind === 'video' ? (
                <video src={previewExportUrl.url} controls autoPlay className="w-full rounded-xl max-h-64 bg-black" />
              ) : (
                <audio src={previewExportUrl.url} controls autoPlay className="w-full" />
              )}
            </div>
          )}

          {exportsHistory.length === 0 ? (
            <div className="glass-panel rounded-2xl p-6 text-center text-xs text-slate-400">
              No exports yet. Open the Export button to render MP3, WAV, M4A, FLAC, or MP4 Visualizer videos.
            </div>
          ) : (
            exportsHistory.map((exp) => (
              <div
                key={exp.id}
                className="glass-card rounded-2xl p-3.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white truncate">{exp.fileName}</p>
                  <p className="text-[11px] text-slate-400 uppercase font-mono">
                    {exp.kind} • {exp.format} {exp.bitrateKbps ? `• ${exp.bitrateKbps}k` : ''} •{' '}
                    {exp.sampleRate}Hz • {(exp.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handlePlayExport(exp.id, exp.kind)}
                    className="p-2 rounded-xl bg-purple-500/20 text-purple-200 hover:bg-purple-500/30"
                    title="Preview Export"
                  >
                    <Play className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadExportById(exp.id, exp.fileName)}
                    className="p-2 rounded-xl bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30"
                    title="Download"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteExportById(exp.id)}
                    className="p-2 rounded-xl bg-white/5 text-slate-400 hover:text-rose-400"
                    title="Delete Export"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
