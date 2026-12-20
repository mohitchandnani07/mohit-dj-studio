import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  Edit3,
  FolderPlus,
  Heart,
  Info,
  Save,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { useStudio } from '../context/StudioContext';
import { masterAudioEngine } from '../services/audioEngine';
import {
  canTriggerInstallPrompt,
  isIosSafari,
  isRunningStandalone,
  promptPwaInstall,
} from '../services/pwaService';

export const ProfilePage: React.FC = () => {
  const {
    projects,
    currentProject,
    savedDjPresets,
    tracks,
    exportsHistory,
    createNewProject,
    openProjectById,
    saveCurrentProjectNow,
    renameProjectById,
    duplicateProjectById,
    deleteProjectById,
    applyPresetBundle,
    setShowExportModal,
    setActiveTab,
  } = useStudio();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [apiHealth, setApiHealth] = useState<{ ok: boolean; ffmpegAvailable: boolean } | null>(null);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => setApiHealth({ ok: Boolean(d.ok), ffmpegAvailable: Boolean(d.ffmpegAvailable) }))
      .catch(() => setApiHealth({ ok: false, ffmpegAvailable: false }));
  }, []);

  const webCodecsSupported =
    typeof VideoEncoder !== 'undefined' && typeof AudioEncoder !== 'undefined';
  const workletSupported = typeof AudioWorkletNode !== 'undefined';
  const favPresets = savedDjPresets.filter((p) => p.favourite);

  return (
    <div className="space-y-5 pb-36">
      {/* Studio Brand Banner */}
      <div className="glass-card rounded-3xl p-5 flex items-center justify-between gap-3">
        <BrandLogo size="md" />
        <button
          type="button"
          onClick={() => setShowExportModal(true)}
          className="px-4 py-2.5 rounded-2xl bg-gradient-to-r from-rose-500 to-purple-600 text-xs font-extrabold text-white flex items-center gap-1.5"
        >
          <Download className="w-4 h-4" />
          Export Studio
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-4 gap-2 text-center">
        {[
          { label: 'Tracks', value: tracks.length },
          { label: 'Projects', value: projects.length },
          { label: 'Favourites', value: favPresets.length },
          { label: 'Exports', value: exportsHistory.length },
        ].map((st) => (
          <div key={st.label} className="glass-panel rounded-2xl p-3">
            <div className="text-lg font-black text-cyan-300">{st.value}</div>
            <div className="text-[11px] font-semibold text-slate-400">{st.label}</div>
          </div>
        ))}
      </div>

      {/* Project Management */}
      <section className="glass-card rounded-3xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-white">
            DJ Projects (IndexedDB)
          </h2>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => saveCurrentProjectNow()}
              className="px-3 py-1.5 rounded-xl bg-white/10 text-xs font-bold text-cyan-200 flex items-center gap-1"
            >
              <Save className="w-3.5 h-3.5" />
              Save
            </button>
            <button
              type="button"
              onClick={() => createNewProject()}
              className="px-3 py-1.5 rounded-xl bg-purple-600 text-xs font-bold text-white flex items-center gap-1"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              New
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {projects.map((proj) => {
            const isCurrent = proj.id === currentProject.id;
            const isEditing = editingId === proj.id;
            return (
              <div
                key={proj.id}
                className={`rounded-2xl p-3 border flex items-center justify-between gap-2 ${
                  isCurrent
                    ? 'bg-purple-950/50 border-cyan-400/50'
                    : 'bg-black/40 border-white/10'
                }`}
              >
                <div className="min-w-0 flex-1">
                  {isEditing ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        renameProjectById(proj.id, renameText);
                        setEditingId(null);
                      }}
                      className="flex gap-1.5"
                    >
                      <input
                        type="text"
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        className="flex-1 px-2.5 py-1 rounded-lg bg-black border border-cyan-400 text-xs text-white"
                        autoFocus
                      />
                      <button
                        type="submit"
                        className="px-2.5 py-1 rounded-lg bg-cyan-500 text-slate-950 text-xs font-bold"
                      >
                        OK
                      </button>
                    </form>
                  ) : (
                    <>
                      <p className="text-sm font-bold text-white truncate">
                        {proj.name}{' '}
                        {isCurrent && (
                          <span className="text-[10px] text-cyan-300 font-mono">(ACTIVE)</span>
                        )}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Saved {new Date(proj.updatedAt).toLocaleString()}
                      </p>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {!isCurrent && (
                    <button
                      type="button"
                      onClick={async () => {
                        await openProjectById(proj.id);
                        setActiveTab('studio');
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-purple-600/35 text-[11px] font-bold text-white"
                    >
                      Open
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(proj.id);
                      setRenameText(proj.name);
                    }}
                    className="p-1.5 rounded-lg bg-white/5 text-slate-300 hover:text-white"
                    title="Rename project"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => duplicateProjectById(proj.id)}
                    className="p-1.5 rounded-lg bg-white/5 text-slate-300 hover:text-cyan-300"
                    title="Duplicate project"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteProjectById(proj.id)}
                    className="p-1.5 rounded-lg bg-white/5 text-slate-300 hover:text-rose-400"
                    title="Delete project"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Favourite Presets */}
      <section className="glass-card rounded-3xl p-4 space-y-2.5">
        <h2 className="text-sm font-extrabold uppercase tracking-wider text-white flex items-center gap-1.5">
          <Heart className="w-4 h-4 text-rose-400" />
          Favourite DJ Presets
        </h2>
        <div className="flex flex-wrap gap-2">
          {favPresets.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPresetBundle(p)}
              className="px-3 py-2 rounded-xl bg-white/5 border border-purple-400/30 text-xs font-bold text-white hover:bg-purple-600/30"
            >
              {p.name}
            </button>
          ))}
        </div>
      </section>

      {/* PWA App Install & Capabilities */}
      <section className="glass-card rounded-3xl p-4 space-y-3">
        <h2 className="text-sm font-extrabold uppercase tracking-wider text-white flex items-center gap-1.5">
          <Smartphone className="w-4 h-4 text-cyan-400" />
          Mobile App (PWA) &amp; Audio Diagnostics
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          <div className="glass-panel rounded-xl p-2.5 flex items-center justify-between">
            <span className="text-slate-400">Display Mode</span>
            <span className="font-bold text-white">
              {isRunningStandalone() ? 'Standalone App' : 'Browser'}
            </span>
          </div>
          <div className="glass-panel rounded-xl p-2.5 flex items-center justify-between">
            <span className="text-slate-400">Audio Engine</span>
            <span className="font-mono text-cyan-300">
              {masterAudioEngine.getSampleRate()} Hz ({masterAudioEngine.getContextState()})
            </span>
          </div>
          <div className="glass-panel rounded-xl p-2.5 flex items-center justify-between">
            <span className="text-slate-400">AudioWorklet DSP</span>
            <span className="font-bold text-emerald-400">
              {workletSupported ? 'Active' : 'Fallback'}
            </span>
          </div>
          <div className="glass-panel rounded-xl p-2.5 flex items-center justify-between">
            <span className="text-slate-400">MP4 Pipeline</span>
            <span className="font-bold text-cyan-300">
              {webCodecsSupported
                ? 'WebCodecs H.264'
                : apiHealth?.ffmpegAvailable
                  ? 'Server FFmpeg'
                  : 'WebM Capture'}
            </span>
          </div>
          <div className="glass-panel rounded-xl p-2.5 flex items-center justify-between sm:col-span-2">
            <span className="text-slate-400 flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5" />
              Express + FFmpeg Server
            </span>
            <span className={`font-bold ${apiHealth?.ok ? 'text-emerald-400' : 'text-amber-300'}`}>
              {apiHealth?.ok
                ? apiHealth.ffmpegAvailable
                  ? 'Connected (FFmpeg 6 Ready)'
                  : 'Connected (No FFmpeg)'
                : 'Offline / Standalone PWA Mode'}
            </span>
          </div>
        </div>

        {canTriggerInstallPrompt() && (
          <button
            type="button"
            onClick={() => promptPwaInstall()}
            className="w-full py-2.5 rounded-xl bg-cyan-500 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5"
          >
            <CheckCircle2 className="w-4 h-4" />
            Install MOHIT DJ STUDIO to Home Screen
          </button>
        )}

        {isIosSafari() && !isRunningStandalone() && (
          <p className="text-[11px] text-slate-300">
            On iPhone Safari, tap the Share button and select &quot;Add to Home Screen&quot; to
            run MOHIT DJ STUDIO in standalone full-screen mode.
          </p>
        )}

        <div className="rounded-xl bg-black/40 border border-white/10 p-3 text-[11px] text-slate-400 space-y-1">
          <p className="font-bold text-slate-200 flex items-center gap-1">
            <Info className="w-3.5 h-3.5 text-purple-300" />
            Browser &amp; Legal Transparency Notes
          </p>
          <p>
            • Mobile browsers (iOS Safari / Android Chrome) require a tap gesture to unlock audio
            playback and pause Web Audio when backgrounded unless handled via system controls.
          </p>
          <p>
            • FLAC &amp; M4A/AAC support depends on device codecs; when connected to the MOHIT DJ
            STUDIO server, FFmpeg automatically provides decoding &amp; transcoding fallback.
          </p>
          <p>
            • YouTube integration plays via YouTube&apos;s official IFrame Player only and never
            downloads or extracts copyrighted streams.
          </p>
        </div>
      </section>
    </div>
  );
};
