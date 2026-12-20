import React, { useEffect, useRef, useState } from 'react';
import {
  Disc3,
  Download,
  FastForward,
  Flame,
  Layers,
  Pause,
  Play,
  Plus,
  Radio,
  Redo2,
  Repeat,
  Rewind,
  Scissors,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Undo2,
  Upload,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { Knob } from '../components/Knob';
import { WaveformCanvas } from '../components/WaveformCanvas';
import { useStudio } from '../context/StudioContext';
import { DRUM_PATTERN_PRESETS } from '../data/presets';
import { masterAudioEngine } from '../services/audioEngine';
import { beatStudioEngine } from '../services/beatStudioEngine';
import { dualDeckEngine } from '../services/dualDeckEngine';
import { BUILT_IN_SFX_ASSETS } from '../services/sfxLibrary';
import {
  cutTimelineRegion,
  getTimelineTotalDuration,
  renderTimelineToBuffer,
  splitClipAtTime,
  trimClipRange,
} from '../services/timelineEngine';
import type { DrumInstrument, StudioSubTab } from '../types/audio';

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export const StudioPage: React.FC = () => {
  const {
    studioSubTab,
    setStudioSubTab,
    tracks,
    activeTrack,
    currentProject,
    isPlaying,
    currentTime,
    duration,
    importAudioFiles,
    selectAndLoadTrack,
    togglePlayPause,
    seekTo,
    updateEq,
    updateBassEffects,
    updateDrumPattern,
    updateTimeline,
    undoTimeline,
    redoTimeline,
    canUndoTimeline,
    canRedoTimeline,
    getDecodedBuffer,
    loadTrackIntoEditorTimeline,
    loadBufferAsNewTrack,
    setShowExportModal,
    setActiveTab,
    pushToast,
  } = useStudio();

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Dual-Deck live state subscription
  const [mixer, setMixer] = useState(() => dualDeckEngine.getState());
  const [recordingMix, setRecordingMix] = useState(false);
  useEffect(() => {
    const unsub = dualDeckEngine.subscribe(() => {
      setMixer(dualDeckEngine.getState());
      setRecordingMix(dualDeckEngine.getIsRecordingMix());
    });
    const timer = window.setInterval(() => {
      const s = dualDeckEngine.getState();
      if (s.deckA.playing || s.deckB.playing) setMixer(s);
    }, 100);
    return () => {
      unsub();
      window.clearInterval(timer);
    };
  }, []);

  // Beat Studio live state subscription
  const [beatPlaying, setBeatPlaying] = useState(() => beatStudioEngine.getPlaying());
  const [beatStep, setBeatStep] = useState(() => beatStudioEngine.getCurrentStep());
  const [pattern, setPattern] = useState(() => beatStudioEngine.getPattern());
  useEffect(() => {
    return beatStudioEngine.subscribe(() => {
      setBeatPlaying(beatStudioEngine.getPlaying());
      setBeatStep(beatStudioEngine.getCurrentStep());
      setPattern(beatStudioEngine.getPattern());
    });
  }, []);

  // Editor Timeline playback state
  const [editorPlaying, setEditorPlaying] = useState(false);
  const [editorPlayhead, setEditorPlayhead] = useState(0);
  const editorSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const editorTimerRef = useRef<number | null>(null);
  const [selectedSfxToAdd, setSelectedSfxToAdd] = useState(BUILT_IN_SFX_ASSETS[0].id);

  // Platter scratch drag refs
  const scratchLastXRef = useRef<number | null>(null);

  const subTabs: Array<{ id: StudioSubTab; label: string }> = [
    { id: 'player', label: 'Master Deck' },
    { id: 'mixer', label: '2-Deck Mixer' },
    { id: 'beats', label: 'Beat Studio' },
    { id: 'editor', label: 'Audio Editor' },
  ];

  // --- Editor Playback Controls ---
  const stopEditorPlayback = () => {
    if (editorSourceRef.current) {
      try {
        editorSourceRef.current.stop();
        editorSourceRef.current.disconnect();
      } catch {
        // Ignore
      }
      editorSourceRef.current = null;
    }
    if (editorTimerRef.current !== null) {
      window.clearInterval(editorTimerRef.current);
      editorTimerRef.current = null;
    }
    setEditorPlaying(false);
  };

  const playEditorTimeline = async () => {
    if (currentProject.timeline.clips.length === 0) {
      pushToast('Add a track or SFX clip to the Audio Editor timeline first.', 'error');
      return;
    }
    stopEditorPlayback();
    const ctx = await masterAudioEngine.ensureContext();
    const rendered = await renderTimelineToBuffer(
      currentProject.timeline.clips,
      getDecodedBuffer,
      ctx.sampleRate
    );
    const src = ctx.createBufferSource();
    src.buffer = rendered;
    const tl = currentProject.timeline;

    if (tl.loopEnabled && tl.loopEnd > tl.loopStart + 0.1) {
      src.loop = true;
      src.loopStart = Math.max(0, Math.min(rendered.duration - 0.1, tl.loopStart));
      src.loopEnd = Math.min(rendered.duration, tl.loopEnd);
    }

    const startOffset = Math.max(0, Math.min(rendered.duration - 0.05, tl.playhead));
    src.connect(ctx.destination);
    src.onended = () => {
      if (editorSourceRef.current === src) {
        stopEditorPlayback();
      }
    };
    src.start(0, startOffset);
    editorSourceRef.current = src;
    setEditorPlaying(true);

    const startWall = ctx.currentTime;
    editorTimerRef.current = window.setInterval(() => {
      const elapsed = ctx.currentTime - startWall;
      let pos = startOffset + elapsed;
      if (tl.loopEnabled && tl.loopEnd > tl.loopStart + 0.1) {
        const span = tl.loopEnd - tl.loopStart;
        if (pos >= tl.loopEnd) {
          pos = tl.loopStart + ((pos - tl.loopStart) % span);
        }
      } else if (pos >= rendered.duration) {
        stopEditorPlayback();
        return;
      }
      setEditorPlayhead(pos);
      updateTimeline((p) => ({ ...p, playhead: pos }), false);
    }, 80);
  };

  const handleBounceEditorToTrack = async () => {
    if (currentProject.timeline.clips.length === 0) return;
    try {
      const rendered = await renderTimelineToBuffer(
        currentProject.timeline.clips,
        getDecodedBuffer,
        44100
      );
      const saved = await loadBufferAsNewTrack(
        rendered,
        `${currentProject.name} - Merged Mix`,
        'MOHIT DJ STUDIO',
        'rendered'
      );
      await selectAndLoadTrack(saved.id, false);
      pushToast(`Merged timeline into "${saved.title}" and loaded in Master Deck!`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Merge failed.', 'error');
    }
  };

  const selectedClip = currentProject.timeline.clips.find(
    (c) => c.id === currentProject.timeline.selectedClipId
  );

  const loadTrackToDualDeck = async (deck: 'A' | 'B', trackId: string) => {
    const meta = tracks.find((t) => t.id === trackId);
    const buf = await getDecodedBuffer(trackId);
    if (!meta || !buf) return;
    await dualDeckEngine.loadTrack(deck, trackId, buf, meta.bpm || 120);
    pushToast(`Loaded "${meta.title}" on Deck ${deck}`, 'success');
  };

  const toggleMixRecording = async () => {
    if (recordingMix) {
      const blob = await dualDeckEngine.stopRecordingMix();
      if (blob) {
        const file = new File([blob], `Live_DJ_Mix_${Date.now()}.webm`, { type: blob.type });
        await importAudioFiles([file], {
          source: 'recorded',
          overrideTitle: `Live DJ Mix (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`,
          overrideArtist: 'MOHIT DJ STUDIO Live',
        });
      }
    } else {
      await dualDeckEngine.startRecordingMix();
      pushToast('Recording live Dual-Deck mix...', 'info');
    }
  };

  return (
    <div className="space-y-4 pb-36">
      <div className="flex items-center justify-between gap-2 pt-1">
        <div>
          <h1 className="text-xl font-black text-white">DJ Studio Console</h1>
          <p className="text-xs text-slate-400 truncate">Project: {currentProject.name}</p>
        </div>
        <div className="flex items-center gap-2">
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
            className="px-3 py-2 rounded-xl bg-white/10 text-xs font-bold text-white flex items-center gap-1"
          >
            <Upload className="w-3.5 h-3.5 text-cyan-300" />
            Load
          </button>
          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            className="px-3 py-2 rounded-xl bg-gradient-to-r from-rose-500 to-purple-600 text-xs font-extrabold text-white flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5" />
            Export
          </button>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="grid grid-cols-4 gap-1.5 p-1 rounded-2xl bg-black/50 border border-white/10">
        {subTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setStudioSubTab(t.id)}
            className={`py-2 px-1.5 rounded-xl text-[11px] sm:text-xs font-bold transition ${
              studioSubTab === t.id
                ? 'bg-gradient-to-r from-rose-500 via-purple-600 to-cyan-500 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ==================== 1. MASTER DECK PLAYER ==================== */}
      {studioSubTab === 'player' && (
        <div className="space-y-4">
          {!activeTrack ? (
            <div className="glass-card rounded-3xl p-6 text-center space-y-3">
              <Disc3 className="w-12 h-12 text-fuchsia-400 mx-auto" />
              <h2 className="text-base font-bold text-white">No Track Loaded in Master Deck</h2>
              <p className="text-xs text-slate-400">
                Import MP3, WAV, AAC, M4A, or FLAC audio to spin, apply real-time Bass &amp; DJ FX,
                and render mixes.
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-5 py-3 rounded-2xl bg-gradient-to-r from-rose-500 to-purple-600 text-xs font-extrabold text-white"
              >
                Import Audio Track
              </button>
            </div>
          ) : (
            <div className="glass-card rounded-3xl p-4 sm:p-5 space-y-4">
              {/* Track Picker */}
              <div className="flex items-center justify-between gap-2">
                <select
                  aria-label="Select Active Track"
                  value={activeTrack.id}
                  onChange={(e) => selectAndLoadTrack(e.target.value, false)}
                  className="min-w-0 w-full flex-1 px-3 py-2 rounded-xl bg-black/55 border border-white/15 text-xs font-bold text-white truncate"
                >
                  {tracks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} — {t.artist} ({Math.round(t.bpm || 120)} BPM)
                    </option>
                  ))}
                </select>
                <span className="px-2.5 py-2 rounded-xl bg-purple-500/20 border border-purple-400/30 font-mono text-xs font-bold text-cyan-300 shrink-0">
                  {Math.round(activeTrack.bpm || 120)} BPM
                </span>
              </div>

              {/* Interactive Vinyl Turntable Platter */}
              <div className="flex flex-col items-center py-2">
                <div
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    scratchLastXRef.current = e.clientX;
                  }}
                  onPointerMove={(e) => {
                    if (scratchLastXRef.current === null) return;
                    const dx = e.clientX - scratchLastXRef.current;
                    scratchLastXRef.current = e.clientX;
                    if (Math.abs(dx) > 1.5) {
                      masterAudioEngine.triggerManualScratch(Math.max(-1, Math.min(1, dx / 18)));
                    }
                  }}
                  onPointerUp={() => {
                    scratchLastXRef.current = null;
                  }}
                  title="Drag horizontally on platter for live DJ Vinyl Scratch"
                  className={`relative w-44 h-44 sm:w-52 sm:h-52 rounded-full border-4 border-purple-500/40 bg-gradient-to-br from-slate-900 via-black to-purple-950 flex items-center justify-center shadow-[0_0_40px_rgba(168,85,247,0.3)] cursor-grab active:cursor-grabbing touch-none ${
                    isPlaying ? 'animate-[spin_5s_linear_infinite]' : ''
                  }`}
                >
                  {/* Vinyl grooves */}
                  <div className="absolute inset-3 rounded-full border border-white/10 pointer-events-none" />
                  <div className="absolute inset-7 rounded-full border border-white/10 pointer-events-none" />
                  <div className="absolute inset-11 rounded-full border border-cyan-400/20 pointer-events-none" />
                  <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-rose-500/70 bg-black flex items-center justify-center">
                    {activeTrack.coverArtDataUrl ? (
                      <img
                        src={activeTrack.coverArtDataUrl}
                        alt={activeTrack.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-[11px] font-black text-center px-2 text-cyan-300">
                        MOHIT DJ
                      </span>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-slate-400 mt-2">
                  Touch &amp; drag platter horizontally to scratch live
                </p>
              </div>

              {/* Waveform & Time */}
              <WaveformCanvas
                peaks={activeTrack.peaks}
                duration={duration || activeTrack.duration}
                currentTime={currentTime}
                analyser={masterAudioEngine.getAnalyser()}
                isPlaying={isPlaying}
                onSeek={(sec) => seekTo(sec)}
              />

              <div className="flex items-center justify-between text-xs font-mono text-slate-300">
                <span>{fmtTime(currentTime)}</span>
                <span className="text-purple-300 truncate max-w-[190px]">{activeTrack.title}</span>
                <span>{fmtTime(duration || activeTrack.duration)}</span>
              </div>

              {/* Transport Controls */}
              <div className="flex items-center justify-center gap-4">
                <button
                  type="button"
                  onClick={() => seekTo(Math.max(0, currentTime - 10))}
                  className="p-3.5 rounded-2xl bg-white/10 hover:bg-white/15 text-white active:scale-95"
                  aria-label="Rewind 10 seconds"
                >
                  <Rewind className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => togglePlayPause()}
                  className="w-16 h-16 rounded-full bg-gradient-to-br from-rose-500 via-fuchsia-600 to-cyan-500 text-white flex items-center justify-center shadow-[0_0_25px_rgba(255,46,99,0.5)] active:scale-95 transition"
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                >
                  {isPlaying ? <Pause className="w-7 h-7" /> : <Play className="w-7 h-7 ml-1" />}
                </button>
                <button
                  type="button"
                  onClick={() => seekTo(Math.min(duration || activeTrack.duration, currentTime + 10))}
                  className="p-3.5 rounded-2xl bg-white/10 hover:bg-white/15 text-white active:scale-95"
                  aria-label="Forward 10 seconds"
                >
                  <FastForward className="w-5 h-5" />
                </button>
              </div>

              {/* Volume + Quick Bass & Beat Drop Console Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/10">
                <div className="flex items-center gap-3">
                  <Volume2 className="w-4 h-4 text-cyan-300 shrink-0" />
                  <input
                    type="range"
                    min={0}
                    max={150}
                    value={currentProject.eq.masterVolume}
                    onChange={(e) =>
                      updateEq((prev) => ({ ...prev, masterVolume: Number(e.target.value) }))
                    }
                    className="dj-slider flex-1"
                    aria-label="Master Volume"
                  />
                  <span className="text-xs font-mono text-cyan-300 w-10 text-right">
                    {currentProject.eq.masterVolume}%
                  </span>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateBassEffects((prev) => ({
                        ...prev,
                        deepBass: {
                          ...prev.deepBass,
                          enabled: !prev.deepBass.enabled,
                          intensity: prev.deepBass.enabled ? prev.deepBass.intensity : 72,
                        },
                      }))
                    }
                    className={`flex-1 py-2 px-3 rounded-xl text-xs font-extrabold border flex items-center justify-center gap-1.5 ${
                      currentProject.bassEffects.deepBass.enabled
                        ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                        : 'bg-white/5 border-white/15 text-slate-300'
                    }`}
                  >
                    <Flame className="w-3.5 h-3.5" />
                    Deep Bass
                  </button>
                  <button
                    type="button"
                    onClick={() => masterAudioEngine.triggerBeatDrop()}
                    className="flex-1 py-2 px-3 rounded-xl bg-gradient-to-r from-purple-600/40 to-cyan-500/40 border border-cyan-400/40 text-xs font-extrabold text-white flex items-center justify-center gap-1.5 active:scale-95"
                  >
                    <Zap className="w-3.5 h-3.5 text-cyan-300" />
                    Beat Drop!
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('effects')}
                    className="px-3 py-2 rounded-xl bg-white/10 text-xs font-bold text-purple-200"
                    title="Full Effects & EQ"
                  >
                    <Sliders className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== 2. TWO-DECK DJ MIXER ==================== */}
      {studioSubTab === 'mixer' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {(['A', 'B'] as const).map((deckId) => {
              const d = deckId === 'A' ? mixer.deckA : mixer.deckB;
              const trk = tracks.find((t) => t.id === d.trackId);
              const accent = deckId === 'A' ? '#ff2e63' : '#00d4ff';

              return (
                <div
                  key={deckId}
                  className="glass-card rounded-3xl p-4 space-y-3"
                  style={{ borderColor: `${accent}44` }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="px-2.5 py-1 rounded-lg text-xs font-black"
                      style={{ backgroundColor: `${accent}25`, color: accent }}
                    >
                      DECK {deckId}
                    </span>
                    <select
                      aria-label={`Select Track for Deck ${deckId}`}
                      value={d.trackId || ''}
                      onChange={(e) => e.target.value && loadTrackToDualDeck(deckId, e.target.value)}
                      className="min-w-0 w-full flex-1 px-2.5 py-1.5 rounded-xl bg-black/55 border border-white/15 text-xs text-white truncate"
                    >
                      <option value="">-- Choose Track --</option>
                      {tracks.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title} ({Math.round(t.bpm || 120)} BPM)
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Mini Platter + Waveform */}
                  <div className="flex items-center gap-3">
                    <div
                      onPointerDown={(e) => {
                        e.currentTarget.setPointerCapture(e.pointerId);
                        scratchLastXRef.current = e.clientX;
                      }}
                      onPointerMove={(e) => {
                        if (scratchLastXRef.current === null) return;
                        const dx = e.clientX - scratchLastXRef.current;
                        scratchLastXRef.current = e.clientX;
                        if (Math.abs(dx) > 1.5) {
                          dualDeckEngine.scratchDeck(deckId, Math.max(-1, Math.min(1, dx / 16)));
                        }
                      }}
                      onPointerUp={() => {
                        scratchLastXRef.current = null;
                      }}
                      className={`w-16 h-16 rounded-full border-2 bg-black flex items-center justify-center shrink-0 cursor-grab touch-none ${
                        d.playing ? 'animate-[spin_3s_linear_infinite]' : ''
                      }`}
                      style={{ borderColor: accent }}
                      title="Drag to scratch deck"
                    >
                      <Disc3 className="w-8 h-8" style={{ color: accent }} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <WaveformCanvas
                        peaks={trk?.peaks || []}
                        duration={d.duration}
                        currentTime={d.currentTime}
                        analyser={dualDeckEngine.getDeckAnalyser(deckId)}
                        isPlaying={d.playing}
                        accentColor={accent}
                        height={62}
                        cuePoint={d.cuePoint}
                        onSeek={(sec) => dualDeckEngine.seekDeck(deckId, sec)}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                    <span>{fmtTime(d.currentTime)} / {fmtTime(d.duration)}</span>
                    <span className="text-white font-bold">
                      {(d.bpm * d.tempoRate).toFixed(1)} BPM
                    </span>
                  </div>

                  {/* Play, Cue, Sync */}
                  <div className="grid grid-cols-4 gap-1.5">
                    <button
                      type="button"
                      onClick={() => dualDeckEngine.togglePlay(deckId)}
                      className="py-2.5 rounded-xl font-extrabold text-xs text-white flex items-center justify-center gap-1"
                      style={{
                        background: d.playing
                          ? 'rgba(255,255,255,0.16)'
                          : `linear-gradient(135deg, ${accent}, #a855f7)`,
                      }}
                    >
                      {d.playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      {d.playing ? 'Pause' : 'Play'}
                    </button>
                    <button
                      type="button"
                      onClick={() => dualDeckEngine.setOrJumpCue(deckId, 'set')}
                      className="py-2.5 rounded-xl bg-amber-500/20 border border-amber-400/35 text-xs font-bold text-amber-200"
                    >
                      Set Cue
                    </button>
                    <button
                      type="button"
                      onClick={() => dualDeckEngine.setOrJumpCue(deckId, 'jump')}
                      className="py-2.5 rounded-xl bg-white/10 text-xs font-bold text-white"
                    >
                      Cue ▶
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await dualDeckEngine.syncDeck(deckId);
                        pushToast(res.message, res.ok ? 'success' : 'error');
                      }}
                      className={`py-2.5 rounded-xl text-xs font-extrabold border ${
                        d.synced
                          ? 'bg-cyan-500/30 border-cyan-400 text-cyan-200'
                          : 'bg-white/10 border-white/15 text-slate-200'
                      }`}
                    >
                      SYNC
                    </button>
                  </div>

                  {/* Volume, Tempo, Pitch */}
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="w-12 text-slate-400 font-semibold">Vol</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={d.volume}
                        onChange={(e) =>
                          dualDeckEngine.updateDeckParams(deckId, { volume: Number(e.target.value) })
                        }
                        className="dj-slider flex-1"
                      />
                      <span className="w-9 text-right font-mono text-white">{d.volume}%</span>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="w-12 text-slate-400 font-semibold">Tempo</span>
                      <input
                        type="range"
                        min={50}
                        max={150}
                        value={Math.round(d.tempoRate * 100)}
                        onChange={(e) =>
                          dualDeckEngine.updateDeckParams(deckId, {
                            tempoRate: Number(e.target.value) / 100,
                            synced: false,
                          })
                        }
                        className="dj-slider flex-1"
                      />
                      <span className="w-9 text-right font-mono text-cyan-300">
                        {d.tempoRate.toFixed(2)}x
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="w-12 text-slate-400 font-semibold">Pitch</span>
                      <input
                        type="range"
                        min={-12}
                        max={12}
                        value={d.pitchSemitones}
                        onChange={(e) =>
                          dualDeckEngine.updateDeckParams(deckId, {
                            pitchSemitones: Number(e.target.value),
                          })
                        }
                        className="dj-slider flex-1"
                      />
                      <span className="w-9 text-right font-mono text-purple-300">
                        {d.pitchSemitones > 0 ? `+${d.pitchSemitones}` : d.pitchSemitones}st
                      </span>
                    </div>
                  </div>

                  {/* Individual 3-Band EQ + Filter */}
                  <div className="grid grid-cols-4 gap-2 pt-2 border-t border-white/10">
                    <Knob
                      label="Low"
                      min={-12}
                      max={12}
                      value={d.eqLow}
                      unit="dB"
                      accentColor={accent}
                      size={46}
                      onChange={(v) => dualDeckEngine.updateDeckParams(deckId, { eqLow: v })}
                    />
                    <Knob
                      label="Mid"
                      min={-12}
                      max={12}
                      value={d.eqMid}
                      unit="dB"
                      accentColor="#a855f7"
                      size={46}
                      onChange={(v) => dualDeckEngine.updateDeckParams(deckId, { eqMid: v })}
                    />
                    <Knob
                      label="High"
                      min={-12}
                      max={12}
                      value={d.eqHigh}
                      unit="dB"
                      accentColor="#00d4ff"
                      size={46}
                      onChange={(v) => dualDeckEngine.updateDeckParams(deckId, { eqHigh: v })}
                    />
                    <Knob
                      label="Filter"
                      min={-100}
                      max={100}
                      value={d.filterAmount}
                      accentColor="#f59e0b"
                      size={46}
                      onChange={(v) => dualDeckEngine.updateDeckParams(deckId, { filterAmount: v })}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Master Crossfader, Transitions & Live Mix Recording */}
          <div className="glass-card rounded-3xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-rose-400">DECK A</span>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-white">CROSSFADER</span>
                <button
                  type="button"
                  onClick={() =>
                    dualDeckEngine.setCrossfader(
                      mixer.crossfader,
                      mixer.crossfaderCurve === 'smooth' ? 'sharp' : 'smooth'
                    )
                  }
                  className="px-2 py-0.5 rounded-lg bg-white/10 text-[10px] font-bold text-purple-200"
                >
                  Curve: {mixer.crossfaderCurve.toUpperCase()}
                </button>
              </div>
              <span className="text-xs font-extrabold text-cyan-400">DECK B</span>
            </div>

            <input
              type="range"
              min={-100}
              max={100}
              value={Math.round(mixer.crossfader * 100)}
              onChange={(e) => dualDeckEngine.setCrossfader(Number(e.target.value) / 100)}
              className="dj-slider w-full"
              aria-label="DJ Crossfader"
            />

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
              <button
                type="button"
                onClick={() => dualDeckEngine.triggerTransition('crossfade_to_b')}
                className="py-2 rounded-xl bg-white/10 text-xs font-bold text-white hover:bg-white/15"
              >
                Auto Fade → B
              </button>
              <button
                type="button"
                onClick={() => dualDeckEngine.triggerTransition('crossfade_to_a')}
                className="py-2 rounded-xl bg-white/10 text-xs font-bold text-white hover:bg-white/15"
              >
                Auto Fade ← A
              </button>
              <button
                type="button"
                onClick={() => dualDeckEngine.triggerTransition('filter_sweep')}
                className="py-2 rounded-xl bg-purple-600/30 border border-purple-400/30 text-xs font-bold text-purple-100"
              >
                Filter Transition
              </button>
              <button
                type="button"
                onClick={toggleMixRecording}
                className={`py-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 ${
                  recordingMix
                    ? 'bg-rose-600 text-white animate-pulse'
                    : 'bg-rose-500/20 border border-rose-400/40 text-rose-200'
                }`}
              >
                <Radio className="w-3.5 h-3.5" />
                {recordingMix ? 'Stop & Save Mix' : 'Record Live Mix'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== 3. BEAT AND RHYTHM STUDIO ==================== */}
      {studioSubTab === 'beats' && (
        <div className="space-y-4">
          <div className="glass-card rounded-3xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-white">Beat &amp; Drum Sequencer</h2>
                <p className="text-xs text-slate-400">
                  {activeTrack?.bpm
                    ? `Track Detected BPM: ${activeTrack.bpm} (${Math.round((activeTrack.bpmConfidence || 0) * 100)}% conf)`
                    : 'Synthesized 4-voice Web Audio / Tone.js drum engine'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => beatStudioEngine.tapTempo()}
                  className="px-3 py-2 rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-xs font-extrabold text-cyan-200 active:scale-95"
                >
                  Tap Tempo
                </button>
                <button
                  type="button"
                  onClick={() => beatStudioEngine.togglePlay()}
                  className={`px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 ${
                    beatPlaying
                      ? 'bg-rose-600 text-white'
                      : 'bg-gradient-to-r from-rose-500 to-purple-600 text-white'
                  }`}
                >
                  {beatPlaying ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {beatPlaying ? 'Stop' : 'Play Beat'}
                </button>
              </div>
            </div>

            {/* BPM, Swing, Metronome, Preset */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-300 w-10">BPM</span>
                <input
                  type="range"
                  min={60}
                  max={190}
                  value={pattern.bpm}
                  onChange={(e) => updateDrumPattern({ ...pattern, bpm: Number(e.target.value) })}
                  className="dj-slider flex-1"
                />
                <span className="text-xs font-mono font-bold text-cyan-300 w-10 text-right">
                  {pattern.bpm}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-300 w-12">Swing</span>
                <input
                  type="range"
                  min={0}
                  max={45}
                  value={pattern.swing}
                  onChange={(e) => updateDrumPattern({ ...pattern, swing: Number(e.target.value) })}
                  className="dj-slider flex-1"
                />
                <span className="text-xs font-mono text-purple-300 w-9 text-right">
                  {pattern.swing}%
                </span>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    updateDrumPattern({ ...pattern, metronomeEnabled: !pattern.metronomeEnabled })
                  }
                  className={`flex-1 py-2 px-2.5 rounded-xl text-xs font-bold border ${
                    pattern.metronomeEnabled
                      ? 'bg-purple-600/35 border-purple-400 text-white'
                      : 'bg-white/5 border-white/10 text-slate-400'
                  }`}
                >
                  Metronome {pattern.metronomeEnabled ? 'ON' : 'OFF'}
                </button>
                <select
                  value={pattern.id}
                  onChange={(e) => {
                    const found = DRUM_PATTERN_PRESETS.find((p) => p.id === e.target.value);
                    if (found) updateDrumPattern(structuredClone(found));
                  }}
                  className="px-2.5 py-2 rounded-xl bg-[#0e0a1d] border border-white/15 text-xs text-white"
                >
                  {DRUM_PATTERN_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 16-Step Beat Grid */}
            <div className="space-y-2.5 overflow-x-auto pb-1">
              {(
                [
                  { id: 'kick', label: 'Kick', color: '#ff2e63' },
                  { id: 'snare', label: 'Snare', color: '#a855f7' },
                  { id: 'hihat', label: 'Hi-Hat', color: '#00d4ff' },
                  { id: 'clap', label: 'Clap', color: '#f59e0b' },
                ] as Array<{ id: DrumInstrument; label: string; color: string }>
              ).map((row) => (
                <div key={row.id} className="flex items-center gap-2 min-w-[540px]">
                  <button
                    type="button"
                    onClick={() => beatStudioEngine.triggerPad(row.id)}
                    className="w-16 py-2 rounded-xl text-[11px] font-extrabold text-white shrink-0 border border-white/15 active:scale-95"
                    style={{ backgroundColor: `${row.color}28` }}
                  >
                    {row.label}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateDrumPattern({
                        ...pattern,
                        muted: { ...pattern.muted, [row.id]: !pattern.muted[row.id] },
                      })
                    }
                    className="p-1.5 rounded-lg bg-white/5 text-slate-400"
                    title="Mute channel"
                  >
                    {pattern.muted[row.id] ? (
                      <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <div className="grid grid-cols-[repeat(16,minmax(0,1fr))] gap-1 flex-1">
                    {pattern.steps[row.id].map((active, stepIdx) => {
                      const isCurrent = beatPlaying && beatStep === stepIdx;
                      return (
                        <button
                          key={stepIdx}
                          type="button"
                          onClick={() => {
                            const nextSteps = [...pattern.steps[row.id]];
                            nextSteps[stepIdx] = !nextSteps[stepIdx];
                            updateDrumPattern({
                              ...pattern,
                              steps: { ...pattern.steps, [row.id]: nextSteps },
                            });
                          }}
                          aria-label={`${row.label} step ${stepIdx + 1}`}
                          className={`h-9 rounded-lg border transition ${
                            isCurrent ? 'ring-2 ring-white' : ''
                          } ${stepIdx % 4 === 0 ? 'border-white/25' : 'border-white/10'}`}
                          style={{
                            backgroundColor: active ? row.color : 'rgba(255,255,255,0.04)',
                            opacity: active ? 1 : 0.75,
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* Live Drum Pads + Beat Drop + Bounce */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => beatStudioEngine.triggerBeatDropSequence()}
                className="py-3 px-3 rounded-2xl bg-gradient-to-r from-rose-600 to-amber-500 text-xs font-extrabold text-white flex items-center justify-center gap-1.5 shadow-lg active:scale-95"
              >
                <Zap className="w-4 h-4" />
                Beat Drop Riser + Boom
              </button>
              <button
                type="button"
                onClick={async () => {
                  const buf = await beatStudioEngine.renderPatternToBuffer(4, 44100);
                  const saved = await loadBufferAsNewTrack(
                    buf,
                    `${pattern.name} Loop`,
                    'MOHIT DJ Beat Studio',
                    'rendered'
                  );
                  await loadTrackIntoEditorTimeline(saved.id);
                  setStudioSubTab('editor');
                }}
                className="py-3 px-3 rounded-2xl bg-purple-600/35 border border-purple-400/40 text-xs font-bold text-white flex items-center justify-center gap-1.5"
              >
                <Layers className="w-4 h-4 text-cyan-300" />
                Bounce 4 Bars to Editor
              </button>
              <button
                type="button"
                onClick={() => {
                  if (activeTrack?.bpm) {
                    updateDrumPattern({ ...pattern, bpm: Math.round(activeTrack.bpm) });
                    pushToast(`Locked Beat Studio to ${Math.round(activeTrack.bpm)} BPM`, 'success');
                  }
                }}
                className="col-span-2 sm:col-span-1 py-3 px-3 rounded-2xl bg-white/10 text-xs font-bold text-cyan-200 flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-4 h-4" />
                Match Track BPM
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== 4. INTERACTIVE AUDIO EDITOR TIMELINE ==================== */}
      {studioSubTab === 'editor' && (
        <div className="space-y-4">
          <div className="glass-card rounded-3xl p-4 space-y-3">
            {/* Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => (editorPlaying ? stopEditorPlayback() : playEditorTimeline())}
                  className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-rose-500 to-purple-600 text-xs font-extrabold text-white flex items-center gap-1.5"
                >
                  {editorPlaying ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {editorPlaying ? 'Stop' : 'Play Mix'}
                </button>
                <button
                  type="button"
                  disabled={!canUndoTimeline}
                  onClick={undoTimeline}
                  className="p-2 rounded-xl bg-white/10 text-white disabled:opacity-35"
                  title="Undo"
                >
                  <Undo2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={!canRedoTimeline}
                  onClick={redoTimeline}
                  className="p-2 rounded-xl bg-white/10 text-white disabled:opacity-35"
                  title="Redo"
                >
                  <Redo2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateTimeline((prev) => ({ ...prev, loopEnabled: !prev.loopEnabled }), false)
                  }
                  className={`px-2.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1 border ${
                    currentProject.timeline.loopEnabled
                      ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                      : 'bg-white/5 border-white/10 text-slate-400'
                  }`}
                >
                  <Repeat className="w-3.5 h-3.5" />
                  Loop
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (activeTrack) loadTrackIntoEditorTimeline(activeTrack.id);
                  }}
                  className="px-2.5 py-2 rounded-xl bg-white/10 text-xs font-bold text-slate-200 flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Active Track
                </button>
                <button
                  type="button"
                  onClick={handleBounceEditorToTrack}
                  className="px-3 py-2 rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-xs font-extrabold text-cyan-200"
                >
                  Merge &amp; Bounce
                </button>
              </div>
            </div>

            {/* Playhead & Loop Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs bg-black/40 p-2.5 rounded-xl border border-white/10">
              <div className="flex items-center gap-2">
                <span className="text-slate-400 font-semibold">Playhead:</span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(10, getTimelineTotalDuration(currentProject.timeline.clips))}
                  step={0.1}
                  value={editorPlaying ? editorPlayhead : currentProject.timeline.playhead}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setEditorPlayhead(v);
                    updateTimeline((prev) => ({ ...prev, playhead: v }), false);
                  }}
                  className="dj-slider flex-1"
                />
                <span className="font-mono text-cyan-300 w-10 text-right">
                  {currentProject.timeline.playhead.toFixed(1)}s
                </span>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-slate-400 font-semibold">Loop Start:</span>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={currentProject.timeline.loopStart}
                  onChange={(e) =>
                    updateTimeline((prev) => ({ ...prev, loopStart: Number(e.target.value) }), false)
                  }
                  className="w-16 px-2 py-1 rounded bg-black/60 border border-white/15 font-mono text-white"
                />
                <span className="text-slate-400">End:</span>
                <input
                  type="number"
                  min={0.5}
                  step={0.5}
                  value={currentProject.timeline.loopEnd}
                  onChange={(e) =>
                    updateTimeline((prev) => ({ ...prev, loopEnd: Number(e.target.value) }), false)
                  }
                  className="w-16 px-2 py-1 rounded bg-black/60 border border-white/15 font-mono text-white"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <select
                  value={selectedSfxToAdd}
                  onChange={(e) => setSelectedSfxToAdd(e.target.value)}
                  className="flex-1 px-2 py-1.5 rounded-lg bg-[#0e0a1d] border border-white/15 text-xs text-white"
                >
                  {BUILT_IN_SFX_ASSETS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.category}: {s.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const sfx = BUILT_IN_SFX_ASSETS.find((s) => s.id === selectedSfxToAdd);
                    if (!sfx) return;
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
                          peaks: [0.6, 0.95, 0.8, 0.55, 0.35],
                          color: sfx.color,
                        },
                      ],
                    }));
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-purple-600 text-xs font-bold text-white"
                >
                  + SFX
                </button>
              </div>
            </div>

            {/* Multi-Track Timeline Canvas */}
            <div className="overflow-x-auto rounded-2xl bg-[#070510] border border-white/10 p-3 space-y-2.5">
              {currentProject.timeline.clips.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-6">
                  Timeline empty. Click &quot;Add Active Track&quot; or insert a DJ Sound FX above.
                </p>
              ) : (
                (['main', 'drums', 'sfx'] as const).map((lane) => {
                  const laneClips = currentProject.timeline.clips.filter((c) => c.trackLane === lane);
                  const totalSec = Math.max(
                    16,
                    getTimelineTotalDuration(currentProject.timeline.clips) + 2
                  );
                  const zoom = currentProject.timeline.zoom;
                  const laneW = Math.max(520, totalSec * zoom);

                  return (
                    <div key={lane} className="space-y-1">
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                        {lane === 'main' ? 'Track 1 • Audio' : lane === 'drums' ? 'Track 2 • Drums' : 'Track 3 • DJ SFX'}
                      </div>
                      <div
                        className="relative h-16 rounded-xl bg-white/[0.03] border border-white/10 overflow-hidden"
                        style={{ width: laneW }}
                      >
                        {/* Loop highlight */}
                        {currentProject.timeline.loopEnabled && (
                          <div
                            className="absolute top-0 bottom-0 bg-cyan-500/12 border-x border-cyan-400/50 pointer-events-none"
                            style={{
                              left: currentProject.timeline.loopStart * zoom,
                              width: Math.max(
                                4,
                                (currentProject.timeline.loopEnd - currentProject.timeline.loopStart) *
                                  zoom
                              ),
                            }}
                          />
                        )}

                        {laneClips.map((clip) => {
                          const selected = currentProject.timeline.selectedClipId === clip.id;
                          return (
                            <button
                              key={clip.id}
                              type="button"
                              onClick={() =>
                                updateTimeline(
                                  (prev) => ({ ...prev, selectedClipId: clip.id }),
                                  false
                                )
                              }
                              style={{
                                left: clip.startTime * zoom,
                                width: Math.max(36, clip.duration * zoom),
                                borderColor: selected ? '#ffffff' : clip.color,
                                backgroundColor: `${clip.color}28`,
                              }}
                              className={`absolute top-1.5 bottom-1.5 rounded-lg border px-2 flex flex-col justify-between text-left overflow-hidden ${
                                selected ? 'ring-2 ring-cyan-300' : ''
                              } ${clip.muted ? 'opacity-40' : ''}`}
                            >
                              <span className="text-[10px] font-bold text-white truncate">
                                {clip.label}
                              </span>
                              <div className="flex items-end gap-px h-6 opacity-80">
                                {clip.peaks.slice(0, 36).map((pk, idx) => (
                                  <span
                                    key={idx}
                                    className="flex-1 rounded-sm"
                                    style={{
                                      height: `${Math.max(15, pk * 100)}%`,
                                      backgroundColor: clip.color,
                                    }}
                                  />
                                ))}
                              </div>
                            </button>
                          );
                        })}

                        {/* Playhead line */}
                        <div
                          className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_8px_#00d4ff] pointer-events-none"
                          style={{ left: currentProject.timeline.playhead * zoom }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Selected Clip Editing Actions: Split, Trim, Cut, Fade In/Out, Nudge, Delete */}
            <div className="rounded-2xl bg-black/45 border border-white/10 p-3 space-y-3">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!selectedClip}
                  onClick={() =>
                    selectedClip &&
                    updateTimeline((prev) => ({
                      ...prev,
                      clips: splitClipAtTime(prev.clips, selectedClip.id, prev.playhead),
                    }))
                  }
                  className="px-3 py-2 rounded-xl bg-purple-600/30 border border-purple-400/40 text-xs font-bold text-white flex items-center gap-1 disabled:opacity-40"
                >
                  <Scissors className="w-3.5 h-3.5" />
                  Split at Playhead
                </button>
                <button
                  type="button"
                  disabled={!selectedClip}
                  onClick={() =>
                    selectedClip &&
                    updateTimeline((prev) => ({
                      ...prev,
                      clips: trimClipRange(prev.clips, selectedClip.id, 0.5, 0.5),
                    }))
                  }
                  className="px-3 py-2 rounded-xl bg-white/10 text-xs font-bold text-white disabled:opacity-40"
                >
                  Trim Edges (-0.5s)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateTimeline((prev) => ({
                      ...prev,
                      clips: cutTimelineRegion(prev.clips, prev.loopStart, prev.loopEnd, true),
                    }))
                  }
                  className="px-3 py-2 rounded-xl bg-rose-500/20 border border-rose-400/35 text-xs font-bold text-rose-200"
                >
                  Cut Loop Range ({currentProject.timeline.loopStart}s–{currentProject.timeline.loopEnd}s)
                </button>
                {selectedClip && (
                  <button
                    type="button"
                    onClick={() =>
                      updateTimeline((prev) => ({
                        ...prev,
                        clips: prev.clips.filter((c) => c.id !== selectedClip.id),
                        selectedClipId: null,
                      }))
                    }
                    className="px-3 py-2 rounded-xl bg-white/5 text-xs font-bold text-rose-400 flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Clip
                  </button>
                )}
              </div>

              {selectedClip && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-white/10 text-xs">
                  <label className="space-y-1">
                    <span className="text-slate-400">Start Time ({selectedClip.startTime.toFixed(1)}s)</span>
                    <input
                      type="range"
                      min={0}
                      max={60}
                      step={0.1}
                      value={selectedClip.startTime}
                      onChange={(e) =>
                        updateTimeline((prev) => ({
                          ...prev,
                          clips: prev.clips.map((c) =>
                            c.id === selectedClip.id
                              ? { ...c, startTime: Number(e.target.value) }
                              : c
                          ),
                        }))
                      }
                      className="dj-slider w-full"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">Fade In ({selectedClip.fadeIn.toFixed(1)}s)</span>
                    <input
                      type="range"
                      min={0}
                      max={5}
                      step={0.1}
                      value={selectedClip.fadeIn}
                      onChange={(e) =>
                        updateTimeline((prev) => ({
                          ...prev,
                          clips: prev.clips.map((c) =>
                            c.id === selectedClip.id ? { ...c, fadeIn: Number(e.target.value) } : c
                          ),
                        }))
                      }
                      className="dj-slider w-full"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">Fade Out ({selectedClip.fadeOut.toFixed(1)}s)</span>
                    <input
                      type="range"
                      min={0}
                      max={5}
                      step={0.1}
                      value={selectedClip.fadeOut}
                      onChange={(e) =>
                        updateTimeline((prev) => ({
                          ...prev,
                          clips: prev.clips.map((c) =>
                            c.id === selectedClip.id
                              ? { ...c, fadeOut: Number(e.target.value) }
                              : c
                          ),
                        }))
                      }
                      className="dj-slider w-full"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">Clip Gain ({Math.round(selectedClip.gain * 100)}%)</span>
                    <input
                      type="range"
                      min={0}
                      max={1.8}
                      step={0.05}
                      value={selectedClip.gain}
                      onChange={(e) =>
                        updateTimeline((prev) => ({
                          ...prev,
                          clips: prev.clips.map((c) =>
                            c.id === selectedClip.id ? { ...c, gain: Number(e.target.value) } : c
                          ),
                        }))
                      }
                      className="dj-slider w-full"
                    />
                  </label>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
