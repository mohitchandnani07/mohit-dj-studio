import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  BUILT_IN_EQ_PRESETS,
  TRENDING_DJ_PRESETS,
  createDefaultProject,
} from '../data/presets';
import {
  analyzeAudioSpectrum,
  computeAutoDjRecommendation,
  decodeAudioBlobWithFallback,
  processImportedAudioFile,
} from '../services/audioAnalysis';
import { masterAudioEngine } from '../services/audioEngine';
import { beatStudioEngine, synthesizeDrumHitOnContext } from '../services/beatStudioEngine';
import * as db from '../services/db';
import { dualDeckEngine } from '../services/dualDeckEngine';
import { encodeAudioBufferToWav } from '../services/exportEngine';
import { updateMediaSession } from '../services/pwaService';
import {
  TimelineHistoryManager,
  createClipFromTrack,
} from '../services/timelineEngine';
import type {
  AutoDjModeId,
  AutoDjRecommendation,
  BassEffectsState,
  CustomEqPreset,
  DjEffectsState,
  DjPresetBundle,
  DjProject,
  DrumPattern,
  EffectsSubTab,
  EqState,
  ExportRecord,
  LibrarySubTab,
  NavTab,
  Playlist,
  SfxAsset,
  StudioSubTab,
  TimelineState,
  TrackMetadata,
  VisualizerConfig,
  YouTubeVideoInfo,
} from '../types/audio';

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'info' | 'success' | 'error';
}

interface ImportTagOverride {
  source?: TrackMetadata['source'];
  youtubeVideoId?: string;
  overrideTitle?: string;
  overrideArtist?: string;
  overrideCoverUrl?: string;
}

interface StudioContextValue {
  // Navigation
  activeTab: NavTab;
  setActiveTab: (t: NavTab) => void;
  studioSubTab: StudioSubTab;
  setStudioSubTab: (t: StudioSubTab) => void;
  effectsSubTab: EffectsSubTab;
  setEffectsSubTab: (t: EffectsSubTab) => void;
  librarySubTab: LibrarySubTab;
  setLibrarySubTab: (t: LibrarySubTab) => void;

  // Library & Data
  tracks: TrackMetadata[];
  playlists: Playlist[];
  projects: DjProject[];
  currentProject: DjProject;
  customEqPresets: CustomEqPreset[];
  savedDjPresets: DjPresetBundle[];
  exportsHistory: ExportRecord[];
  customSfx: SfxAsset[];
  activeTrack: TrackMetadata | null;
  activeYoutube: YouTubeVideoInfo | null;
  setActiveYoutube: (info: YouTubeVideoInfo | null) => void;

  // Player Live State
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  audioContextState: AudioContextState | 'uninitialized';
  importing: boolean;
  showExportModal: boolean;
  setShowExportModal: (v: boolean) => void;
  toasts: ToastMessage[];
  pushToast: (text: string, tone?: ToastMessage['tone']) => void;

  // Actions
  unlockAudioEngine: () => Promise<void>;
  importAudioFiles: (files: FileList | File[], override?: ImportTagOverride) => Promise<TrackMetadata[]>;
  generateStarterBeatTrack: () => Promise<TrackMetadata>;
  selectAndLoadTrack: (trackId: string, autoPlay?: boolean) => Promise<void>;
  togglePlayPause: () => Promise<void>;
  seekTo: (sec: number) => Promise<void>;
  deleteTrackById: (trackId: string) => Promise<void>;
  getDecodedBuffer: (trackId: string) => Promise<AudioBuffer | undefined>;
  getCustomSfxBuffer: (sfxId: string) => Promise<AudioBuffer | undefined>;
  importCustomSfxFile: (file: File) => Promise<void>;

  // DSP Updates
  updateBassEffects: (updater: (prev: BassEffectsState) => BassEffectsState) => void;
  updateDjEffects: (updater: (prev: DjEffectsState) => DjEffectsState) => void;
  updateEq: (updater: (prev: EqState) => EqState) => void;
  applyPresetBundle: (bundle: DjPresetBundle) => void;
  toggleFavouriteDjPreset: (bundle: DjPresetBundle) => Promise<void>;
  saveNewCustomEqPreset: (name: string) => Promise<void>;
  deleteCustomEqPresetById: (id: string) => Promise<void>;

  // Auto DJ
  autoDjPreview: AutoDjRecommendation | null;
  autoDjAbBypass: boolean;
  setAutoDjAbBypass: (bypass: boolean) => void;
  previewAutoDjMode: (modeId: AutoDjModeId) => Promise<void>;
  applyAutoDjRecommendation: () => void;
  cancelAutoDjPreview: () => void;

  // Timeline / Editor
  updateTimeline: (updater: (prev: TimelineState) => TimelineState, recordHistory?: boolean) => void;
  undoTimeline: () => void;
  redoTimeline: () => void;
  canUndoTimeline: boolean;
  canRedoTimeline: boolean;
  loadTrackIntoEditorTimeline: (trackId: string) => Promise<void>;
  loadBufferAsNewTrack: (
    buffer: AudioBuffer,
    title: string,
    artist: string,
    source?: TrackMetadata['source']
  ) => Promise<TrackMetadata>;

  // Beat Studio
  updateDrumPattern: (pattern: DrumPattern) => void;

  // Visualizer & Exports
  updateVisualizerConfig: (patch: Partial<VisualizerConfig>) => void;
  addExportRecord: (record: ExportRecord, blob: Blob) => Promise<void>;
  deleteExportById: (id: string) => Promise<void>;
  downloadExportById: (id: string, fileName: string) => Promise<void>;

  // Playlists
  createPlaylist: (name: string, initialTrackId?: string) => Promise<void>;
  toggleTrackInPlaylist: (playlistId: string, trackId: string) => Promise<void>;
  deletePlaylistById: (playlistId: string) => Promise<void>;

  // Projects
  createNewProject: (name?: string) => Promise<void>;
  openProjectById: (id: string) => Promise<void>;
  saveCurrentProjectNow: () => Promise<void>;
  renameProjectById: (id: string, newName: string) => Promise<void>;
  duplicateProjectById: (id: string) => Promise<void>;
  deleteProjectById: (id: string) => Promise<void>;
}

const StudioContext = createContext<StudioContextValue | null>(null);

export const StudioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [studioSubTab, setStudioSubTab] = useState<StudioSubTab>('player');
  const [effectsSubTab, setEffectsSubTab] = useState<EffectsSubTab>('bass');
  const [librarySubTab, setLibrarySubTab] = useState<LibrarySubTab>('tracks');

  const [tracks, setTracks] = useState<TrackMetadata[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [projects, setProjects] = useState<DjProject[]>([]);
  const [currentProject, setCurrentProject] = useState<DjProject>(() =>
    createDefaultProject('Main Club Session')
  );
  const [customEqPresets, setCustomEqPresets] = useState<CustomEqPreset[]>([]);
  const [savedDjPresets, setSavedDjPresets] = useState<DjPresetBundle[]>(TRENDING_DJ_PRESETS);
  const [exportsHistory, setExportsHistory] = useState<ExportRecord[]>([]);
  const [customSfx, setCustomSfx] = useState<SfxAsset[]>([]);
  const [activeYoutube, setActiveYoutube] = useState<YouTubeVideoInfo | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [audioContextState, setAudioContextState] = useState<AudioContextState | 'uninitialized'>(
    'uninitialized'
  );
  const [importing, setImporting] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const [autoDjPreview, setAutoDjPreview] = useState<AutoDjRecommendation | null>(null);
  const [autoDjAbBypass, setAutoDjAbBypass] = useState(false);
  const preAutoSnapshotRef = useRef<{
    bassEffects: BassEffectsState;
    djEffects: DjEffectsState;
    eq: EqState;
  } | null>(null);

  // Cache up to 8 decoded AudioBuffers in memory for snappy mobile performance
  const bufferCacheRef = useRef<Map<string, AudioBuffer>>(new Map());
  const timelineHistoryRef = useRef(new TimelineHistoryManager());
  const [historyTick, setHistoryTick] = useState(0);

  const pushToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-1), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2200);
  }, []);

  // Load initial IndexedDB state
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [
          dbTracks,
          dbPlaylists,
          dbProjects,
          dbEq,
          dbDjPresets,
          dbExports,
          dbCustomSfx,
        ] = await Promise.all([
          db.getAllTracks(),
          db.getAllPlaylists(),
          db.getAllProjects(),
          db.getAllCustomEqPresets(),
          db.getAllSavedDjPresets(),
          db.getAllExports(),
          db.getAllCustomSfx(),
        ]);

        if (!mounted) return;
        setTracks(dbTracks);
        setPlaylists(dbPlaylists);
        setCustomEqPresets(dbEq);
        setExportsHistory(dbExports);
        setCustomSfx(dbCustomSfx);

        if (dbDjPresets.length > 0) {
          const merged = [...TRENDING_DJ_PRESETS];
          for (const item of dbDjPresets) {
            const idx = merged.findIndex((m) => m.id === item.id);
            if (idx >= 0) merged[idx] = item;
            else merged.unshift(item);
          }
          setSavedDjPresets(merged);
        }

        if (dbProjects.length > 0) {
          setProjects(dbProjects);
          setCurrentProject(dbProjects[0]);
          beatStudioEngine.setPattern(dbProjects[0].drumPattern);
        } else {
          const starter = createDefaultProject('Main Club Session');
          await db.saveProject(starter);
          if (!mounted) return;
          setProjects([starter]);
          setCurrentProject(starter);
        }
      } catch (err) {
        console.error('IndexedDB boot error:', err);
      }
    })();

    return () => {
      mounted = false;
    };
  }, []);

  // Subscribe to masterAudioEngine playback updates + smooth playhead timer
  useEffect(() => {
    const unsub = masterAudioEngine.subscribe(() => {
      setIsPlaying(masterAudioEngine.getPlaying());
      setDuration(masterAudioEngine.getDuration());
      setCurrentTime(masterAudioEngine.getCurrentTime());
      setAudioContextState(masterAudioEngine.getContextState());
    });

    const interval = window.setInterval(() => {
      if (masterAudioEngine.getPlaying()) {
        setCurrentTime(masterAudioEngine.getCurrentTime());
      }
    }, 100);

    return () => {
      unsub();
      window.clearInterval(interval);
    };
  }, []);

  // Sync DSP snapshot to live audioEngine whenever project DSP or Auto-DJ preview changes
  useEffect(() => {
    const effective =
      autoDjPreview && !autoDjAbBypass
        ? {
            bassEffects: autoDjPreview.bassEffects,
            djEffects: autoDjPreview.djEffects,
            eq: autoDjPreview.eq,
          }
        : autoDjPreview && autoDjAbBypass && preAutoSnapshotRef.current
          ? preAutoSnapshotRef.current
          : {
              bassEffects: currentProject.bassEffects,
              djEffects: currentProject.djEffects,
              eq: currentProject.eq,
            };

    masterAudioEngine.updateDspState(effective).catch((err) => {
      console.warn('DSP sync warning:', err);
    });
  }, [
    currentProject.bassEffects,
    currentProject.djEffects,
    currentProject.eq,
    autoDjPreview,
    autoDjAbBypass,
  ]);

  // Debounced auto-save active project to IndexedDB
  useEffect(() => {
    const timer = window.setTimeout(() => {
      db.saveProject(currentProject).catch(() => {});
      setProjects((prev) => {
        const idx = prev.findIndex((p) => p.id === currentProject.id);
        if (idx === -1) return [currentProject, ...prev];
        const copy = [...prev];
        copy[idx] = { ...currentProject, updatedAt: Date.now() };
        return copy;
      });
    }, 650);
    return () => window.clearTimeout(timer);
  }, [currentProject]);

  const activeTrack =
    tracks.find((t) => t.id === currentProject.activeTrackId) || tracks[0] || null;

  // Update Lock-screen MediaSession
  useEffect(() => {
    if (!activeTrack) return;
    updateMediaSession({
      title: activeTrack.title,
      artist: activeTrack.artist,
      artworkUrl: activeTrack.coverArtDataUrl,
      playing: isPlaying,
      onPlay: () => masterAudioEngine.play(),
      onPause: () => masterAudioEngine.pause(),
      onSeekTo: (s) => masterAudioEngine.seek(s),
    });
  }, [activeTrack, isPlaying]);

  const unlockAudioEngine = useCallback(async () => {
    const ctx = await masterAudioEngine.ensureContext();
    await dualDeckEngine.ensureContext();
    await beatStudioEngine.ensureContext();
    setAudioContextState(ctx.state);
  }, []);

  const getDecodedBuffer = useCallback(async (trackId: string): Promise<AudioBuffer | undefined> => {
    const existing = bufferCacheRef.current.get(trackId);
    if (existing) return existing;

    const blob = await db.getTrackBlob(trackId);
    if (!blob) return undefined;

    const ctx = await masterAudioEngine.ensureContext();
    const decoded = await decodeAudioBlobWithFallback(blob, ctx);

    // LRU cap of 8 tracks in memory
    if (bufferCacheRef.current.size >= 8) {
      const oldestKey = bufferCacheRef.current.keys().next().value;
      if (oldestKey) bufferCacheRef.current.delete(oldestKey);
    }
    bufferCacheRef.current.set(trackId, decoded);
    return decoded;
  }, []);

  const selectAndLoadTrack = useCallback(
    async (trackId: string, autoPlay = false) => {
      try {
        const buffer = await getDecodedBuffer(trackId);
        if (!buffer) {
          pushToast('Audio file could not be loaded from local storage.', 'error');
          return;
        }
        await masterAudioEngine.loadBuffer(buffer, autoPlay);
        const trackMeta = tracks.find((t) => t.id === trackId);
        setCurrentProject((prev) => ({
          ...prev,
          activeTrackId: trackId,
          visualizer: {
            ...prev.visualizer,
            title: trackMeta?.title || prev.visualizer.title,
            subtitle: trackMeta?.artist || prev.visualizer.subtitle,
            albumArtDataUrl: trackMeta?.coverArtDataUrl || prev.visualizer.albumArtDataUrl,
          },
        }));
        setDuration(buffer.duration);
        setCurrentTime(0);
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Failed to decode track.', 'error');
      }
    },
    [getDecodedBuffer, pushToast, tracks]
  );

  const importAudioFiles = useCallback(
    async (files: FileList | File[], override?: ImportTagOverride): Promise<TrackMetadata[]> => {
      const arr = Array.from(files);
      if (arr.length === 0) return [];
      setImporting(true);
      const imported: TrackMetadata[] = [];

      try {
        const ctx = await masterAudioEngine.ensureContext();
        for (const file of arr) {
          const { metadata, buffer } = await processImportedAudioFile(file, ctx, override);
          await db.saveTrack(metadata, file);
          bufferCacheRef.current.set(metadata.id, buffer);
          imported.push(metadata);
        }

        setTracks((prev) => [...imported, ...prev]);

        // Auto-load first imported file into player and timeline if empty
        const first = imported[0];
        const firstBuf = bufferCacheRef.current.get(first.id);
        if (first && firstBuf) {
          await masterAudioEngine.loadBuffer(firstBuf, false);
          setCurrentProject((prev) => ({
            ...prev,
            activeTrackId: first.id,
            timeline:
              prev.timeline.clips.length === 0
                ? {
                    ...prev.timeline,
                    clips: [createClipFromTrack(first.id, first.title, firstBuf, 0, 'main')],
                    loopEnd: Math.min(8, firstBuf.duration),
                  }
                : prev.timeline,
            visualizer: {
              ...prev.visualizer,
              title: first.title,
              subtitle: first.artist,
              albumArtDataUrl: first.coverArtDataUrl,
            },
          }));
        }

        pushToast(
          imported.length === 1
            ? `Imported "${imported[0].title}" (${Math.round(imported[0].bpm || 120)} BPM)`
            : `Imported ${imported.length} tracks to your library`,
          'success'
        );
      } catch (err) {
        pushToast(
          err instanceof Error ? err.message : 'Unsupported or corrupted audio file.',
          'error'
        );
      } finally {
        setImporting(false);
      }

      return imported;
    },
    [pushToast]
  );

  /**
   * Generates a real, punchy 128 BPM royalty-free electronic demo track (kick, bassline, chords, arp, hats)
   * and saves it as a genuine WAV in IndexedDB so users can immediately test every studio feature.
   */
  const generateStarterBeatTrack = useCallback(async (): Promise<TrackMetadata> => {
    setImporting(true);
    try {
      const sr = 44100;
      const bpm = 128;
      const stepDur = 60 / bpm / 4; // 16th note
      const totalSteps = 128; // 8 bars (~15 seconds)
      const durationSec = totalSteps * stepDur;
      const offline = new OfflineAudioContext(2, Math.ceil(durationSec * sr), sr);
      const bus = offline.createGain();
      bus.gain.value = 0.85;
      bus.connect(offline.destination);

      const bassNotes = [55, 55, 65.41, 73.42]; // A1, A1, C2, D2
      const chordProg = [
        [220, 261.63, 329.63],
        [220, 261.63, 329.63],
        [174.61, 220, 261.63],
        [196, 246.94, 293.66],
      ];

      for (let s = 0; s < totalSteps; s++) {
        const t = s * stepDur;
        const bar = Math.floor(s / 16) % 4;
        if (s % 4 === 0) synthesizeDrumHitOnContext(offline, bus, 'kick', t, 0.95);
        if (s % 8 === 4) synthesizeDrumHitOnContext(offline, bus, 'clap', t, 0.7);
        if (s % 4 === 2 || s % 16 === 15) synthesizeDrumHitOnContext(offline, bus, 'hihat', t, 0.55);

        // Rolling offbeat synth bass
        if (s % 2 === 1) {
          const osc = offline.createOscillator();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(bassNotes[bar], t);
          const lp = offline.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(480, t);
          lp.frequency.exponentialRampToValueAtTime(140, t + stepDur * 0.9);
          const g = offline.createGain();
          g.gain.setValueAtTime(0.32, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 0.95);
          osc.connect(lp);
          lp.connect(g);
          g.connect(bus);
          osc.start(t);
          osc.stop(t + stepDur);
        }

        // Pad / Pluck chords on beat 1 & 9
        if (s % 16 === 0 || s % 16 === 6) {
          chordProg[bar].forEach((freq) => {
            const osc = offline.createOscillator();
            osc.type = 'triangle';
            osc.frequency.value = freq;
            const g = offline.createGain();
            g.gain.setValueAtTime(0.11, t);
            g.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 4);
            osc.connect(g);
            g.connect(bus);
            osc.start(t);
            osc.stop(t + stepDur * 4.1);
          });
        }
      }

      const rendered = await offline.startRendering();
      const wavBlob = encodeAudioBufferToWav(rendered, 16);
      const file = new File([wavBlob], 'Mohit Studio - Neon Anthem 128BPM.wav', {
        type: 'audio/wav',
      });
      const res = await importAudioFiles([file], {
        overrideTitle: 'Neon Club Anthem (128 BPM)',
        overrideArtist: 'MOHIT DJ STUDIO Original',
      });
      return res[0];
    } finally {
      setImporting(false);
    }
  }, [importAudioFiles]);

  const togglePlayPause = useCallback(async () => {
    if (!masterAudioEngine.getDuration() && activeTrack) {
      await selectAndLoadTrack(activeTrack.id, true);
      return;
    }
    await masterAudioEngine.togglePlay();
  }, [activeTrack, selectAndLoadTrack]);

  const seekTo = useCallback(async (sec: number) => {
    await masterAudioEngine.seek(sec);
    setCurrentTime(sec);
  }, []);

  const deleteTrackById = useCallback(
    async (trackId: string) => {
      await db.deleteTrack(trackId);
      bufferCacheRef.current.delete(trackId);
      setTracks((prev) => prev.filter((t) => t.id !== trackId));
      pushToast('Track removed from library.', 'info');
    },
    [pushToast]
  );

  const importCustomSfxFile = useCallback(
    async (file: File) => {
      const ctx = await masterAudioEngine.ensureContext();
      const buf = await decodeAudioBlobWithFallback(file, ctx);
      const asset: SfxAsset = {
        id: `csfx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name.replace(/\.[^.]+$/, '').slice(0, 28),
        category: 'Electronic Sounds',
        duration: buf.duration,
        isCustom: true,
        color: '#00d4ff',
      };
      await db.saveCustomSfx(asset, file);
      setCustomSfx((prev) => [asset, ...prev]);
      pushToast(`Added custom SFX "${asset.name}"`, 'success');
    },
    [pushToast]
  );

  const getCustomSfxBuffer = useCallback(async (sfxId: string) => {
    const blob = await db.getCustomSfxBlob(sfxId);
    if (!blob) return undefined;
    const ctx = await masterAudioEngine.ensureContext();
    return decodeAudioBlobWithFallback(blob, ctx);
  }, []);

  const updateBassEffects = useCallback(
    (updater: (prev: BassEffectsState) => BassEffectsState) => {
      setCurrentProject((prev) => ({
        ...prev,
        bassEffects: updater(prev.bassEffects),
      }));
    },
    []
  );

  const updateDjEffects = useCallback((updater: (prev: DjEffectsState) => DjEffectsState) => {
    setCurrentProject((prev) => ({
      ...prev,
      djEffects: updater(prev.djEffects),
    }));
  }, []);

  const updateEq = useCallback((updater: (prev: EqState) => EqState) => {
    setCurrentProject((prev) => ({
      ...prev,
      eq: updater(prev.eq),
    }));
  }, []);

  const applyPresetBundle = useCallback(
    (bundle: DjPresetBundle) => {
      setCurrentProject((prev) => ({
        ...prev,
        bassEffects: structuredClone(bundle.bassEffects),
        djEffects: structuredClone(bundle.djEffects),
        eq: structuredClone(bundle.eq),
      }));
      pushToast(`Applied "${bundle.name}" preset`, 'success');
    },
    [pushToast]
  );

  const toggleFavouriteDjPreset = useCallback(async (bundle: DjPresetBundle) => {
    const updated: DjPresetBundle = { ...bundle, favourite: !bundle.favourite };
    await db.saveDjPresetBundle(updated);
    setSavedDjPresets((prev) => prev.map((p) => (p.id === bundle.id ? updated : p)));
  }, []);

  const saveNewCustomEqPreset = useCallback(
    async (name: string) => {
      const preset: CustomEqPreset = {
        id: `eq_${Date.now()}`,
        name: name.trim() || 'Custom EQ',
        bands: [...currentProject.eq.bands],
        bassMacro: currentProject.eq.bassMacro,
        midMacro: currentProject.eq.midMacro,
        trebleMacro: currentProject.eq.trebleMacro,
        favourite: true,
      };
      await db.saveCustomEqPreset(preset);
      setCustomEqPresets((prev) => [preset, ...prev]);
      setCurrentProject((prev) => ({ ...prev, eq: { ...prev.eq, presetId: preset.id } }));
      pushToast(`Saved EQ preset "${preset.name}"`, 'success');
    },
    [currentProject.eq, pushToast]
  );

  const deleteCustomEqPresetById = useCallback(async (id: string) => {
    await db.deleteCustomEqPreset(id);
    setCustomEqPresets((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const previewAutoDjMode = useCallback(
    async (modeId: AutoDjModeId) => {
      if (!activeTrack) {
        pushToast('Import or select an audio track first to analyze & preview Auto DJ.', 'error');
        return;
      }
      const buffer = await getDecodedBuffer(activeTrack.id);
      if (!buffer) return;

      if (!preAutoSnapshotRef.current) {
        preAutoSnapshotRef.current = {
          bassEffects: structuredClone(currentProject.bassEffects),
          djEffects: structuredClone(currentProject.djEffects),
          eq: structuredClone(currentProject.eq),
        };
      }

      const analysis = analyzeAudioSpectrum(buffer);
      const rec = computeAutoDjRecommendation(modeId, analysis);
      setAutoDjAbBypass(false);
      setAutoDjPreview(rec);
      pushToast(`Previewing ${rec.modeName} (toggle A/B to compare)`, 'info');
    },
    [activeTrack, currentProject.bassEffects, currentProject.djEffects, currentProject.eq, getDecodedBuffer, pushToast]
  );

  const applyAutoDjRecommendation = useCallback(() => {
    if (!autoDjPreview) return;
    setCurrentProject((prev) => ({
      ...prev,
      bassEffects: structuredClone(autoDjPreview.bassEffects),
      djEffects: structuredClone(autoDjPreview.djEffects),
      eq: structuredClone(autoDjPreview.eq),
      autoDjMode: autoDjPreview.modeId,
    }));
    preAutoSnapshotRef.current = null;
    setAutoDjPreview(null);
    setAutoDjAbBypass(false);
    pushToast(`Applied ${autoDjPreview.modeName} to project!`, 'success');
  }, [autoDjPreview, pushToast]);

  const cancelAutoDjPreview = useCallback(() => {
    preAutoSnapshotRef.current = null;
    setAutoDjPreview(null);
    setAutoDjAbBypass(false);
  }, []);

  // Timeline
  const updateTimeline = useCallback(
    (updater: (prev: TimelineState) => TimelineState, recordHistory = true) => {
      setCurrentProject((prev) => {
        if (recordHistory) {
          timelineHistoryRef.current.pushSnapshot(prev.timeline);
          setHistoryTick((t) => t + 1);
        }
        return {
          ...prev,
          timeline: updater(prev.timeline),
        };
      });
    },
    []
  );

  const undoTimeline = useCallback(() => {
    setCurrentProject((prev) => {
      const restored = timelineHistoryRef.current.undo(prev.timeline);
      if (!restored) return prev;
      setHistoryTick((t) => t + 1);
      return { ...prev, timeline: restored };
    });
  }, []);

  const redoTimeline = useCallback(() => {
    setCurrentProject((prev) => {
      const restored = timelineHistoryRef.current.redo(prev.timeline);
      if (!restored) return prev;
      setHistoryTick((t) => t + 1);
      return { ...prev, timeline: restored };
    });
  }, []);

  const loadTrackIntoEditorTimeline = useCallback(
    async (trackId: string) => {
      const buf = await getDecodedBuffer(trackId);
      const meta = tracks.find((t) => t.id === trackId);
      if (!buf || !meta) return;
      const clip = createClipFromTrack(trackId, meta.title, buf, 0, 'main');
      updateTimeline((prev) => ({
        ...prev,
        clips: [...prev.clips, clip],
        selectedClipId: clip.id,
        loopEnd: Math.min(8, buf.duration),
      }));
      pushToast(`Added "${meta.title}" to Audio Editor timeline`, 'success');
    },
    [getDecodedBuffer, pushToast, tracks, updateTimeline]
  );

  const loadBufferAsNewTrack = useCallback(
    async (
      buffer: AudioBuffer,
      title: string,
      artist: string,
      source: TrackMetadata['source'] = 'rendered'
    ): Promise<TrackMetadata> => {
      const wavBlob = encodeAudioBufferToWav(buffer, 16);
      const safeName = `${title.replace(/[^a-zA-Z0-9._-]/g, '_')}.wav`;
      const file = new File([wavBlob], safeName, { type: 'audio/wav' });
      const res = await importAudioFiles([file], {
        source,
        overrideTitle: title,
        overrideArtist: artist,
      });
      return res[0];
    },
    [importAudioFiles]
  );

  const updateDrumPattern = useCallback((pattern: DrumPattern) => {
    beatStudioEngine.setPattern(pattern);
    setCurrentProject((prev) => ({ ...prev, drumPattern: pattern }));
  }, []);

  const updateVisualizerConfig = useCallback((patch: Partial<VisualizerConfig>) => {
    setCurrentProject((prev) => ({
      ...prev,
      visualizer: { ...prev.visualizer, ...patch },
    }));
  }, []);

  const addExportRecord = useCallback(async (record: ExportRecord, blob: Blob) => {
    await db.saveExportRecord(record, blob);
    setExportsHistory((prev) => [record, ...prev]);
  }, []);

  const deleteExportById = useCallback(async (id: string) => {
    await db.deleteExportRecord(id);
    setExportsHistory((prev) => prev.filter((e) => e.id !== id));
  }, []);

  const downloadExportById = useCallback(
    async (id: string, fileName: string) => {
      const blob = await db.getExportBlob(id);
      if (!blob) {
        pushToast('Exported file blob was not found.', 'error');
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    },
    [pushToast]
  );

  // Playlists
  const createPlaylist = useCallback(
    async (name: string, initialTrackId?: string) => {
      const now = Date.now();
      const pl: Playlist = {
        id: `pl_${now}_${Math.random().toString(36).slice(2, 6)}`,
        name: name.trim() || 'My DJ Set',
        trackIds: initialTrackId ? [initialTrackId] : [],
        createdAt: now,
        updatedAt: now,
      };
      await db.savePlaylist(pl);
      setPlaylists((prev) => [pl, ...prev]);
      pushToast(`Created playlist "${pl.name}"`, 'success');
    },
    [pushToast]
  );

  const toggleTrackInPlaylist = useCallback(async (playlistId: string, trackId: string) => {
    setPlaylists((prev) =>
      prev.map((pl) => {
        if (pl.id !== playlistId) return pl;
        const exists = pl.trackIds.includes(trackId);
        const updated: Playlist = {
          ...pl,
          trackIds: exists ? pl.trackIds.filter((id) => id !== trackId) : [...pl.trackIds, trackId],
          updatedAt: Date.now(),
        };
        db.savePlaylist(updated).catch(() => {});
        return updated;
      })
    );
  }, []);

  const deletePlaylistById = useCallback(async (playlistId: string) => {
    await db.deletePlaylist(playlistId);
    setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
  }, []);

  // Projects
  const createNewProject = useCallback(
    async (name?: string) => {
      const proj = createDefaultProject(name || `DJ Mix #${projects.length + 1}`);
      await db.saveProject(proj);
      timelineHistoryRef.current.clear();
      setHistoryTick((t) => t + 1);
      setProjects((prev) => [proj, ...prev]);
      setCurrentProject(proj);
      beatStudioEngine.setPattern(proj.drumPattern);
      pushToast(`Started new mix "${proj.name}"`, 'success');
    },
    [projects.length, pushToast]
  );

  const openProjectById = useCallback(
    async (id: string) => {
      const target = projects.find((p) => p.id === id);
      if (!target) return;
      timelineHistoryRef.current.clear();
      setHistoryTick((t) => t + 1);
      setCurrentProject(structuredClone(target));
      beatStudioEngine.setPattern(target.drumPattern);
      if (target.activeTrackId) {
        await selectAndLoadTrack(target.activeTrackId, false);
      }
      pushToast(`Loaded project "${target.name}"`, 'info');
    },
    [projects, pushToast, selectAndLoadTrack]
  );

  const saveCurrentProjectNow = useCallback(async () => {
    await db.saveProject(currentProject);
    pushToast(`Saved "${currentProject.name}"`, 'success');
  }, [currentProject, pushToast]);

  const renameProjectById = useCallback(
    async (id: string, newName: string) => {
      const clean = newName.trim();
      if (!clean) return;
      setProjects((prev) =>
        prev.map((p) => {
          if (p.id !== id) return p;
          const up = { ...p, name: clean, updatedAt: Date.now() };
          db.saveProject(up).catch(() => {});
          return up;
        })
      );
      if (currentProject.id === id) {
        setCurrentProject((prev) => ({ ...prev, name: clean }));
      }
      pushToast(`Renamed project to "${clean}"`, 'success');
    },
    [currentProject.id, pushToast]
  );

  const duplicateProjectById = useCallback(
    async (id: string) => {
      const source = projects.find((p) => p.id === id);
      if (!source) return;
      const now = Date.now();
      const copy: DjProject = {
        ...structuredClone(source),
        id: `proj_${now}_${Math.random().toString(36).slice(2, 6)}`,
        name: `${source.name} (Copy)`,
        createdAt: now,
        updatedAt: now,
      };
      await db.saveProject(copy);
      setProjects((prev) => [copy, ...prev]);
      pushToast(`Duplicated "${source.name}"`, 'success');
    },
    [projects, pushToast]
  );

  const deleteProjectById = useCallback(
    async (id: string) => {
      if (projects.length <= 1) {
        pushToast('At least one project must remain in the workspace.', 'error');
        return;
      }
      await db.deleteProject(id);
      const remaining = projects.filter((p) => p.id !== id);
      setProjects(remaining);
      if (currentProject.id === id && remaining[0]) {
        setCurrentProject(remaining[0]);
      }
      pushToast('Project deleted.', 'info');
    },
    [currentProject.id, projects, pushToast]
  );

  // Silence unused warning on historyTick
  void historyTick;

  const value: StudioContextValue = {
    activeTab,
    setActiveTab,
    studioSubTab,
    setStudioSubTab,
    effectsSubTab,
    setEffectsSubTab,
    librarySubTab,
    setLibrarySubTab,
    tracks,
    playlists,
    projects,
    currentProject,
    customEqPresets,
    savedDjPresets,
    exportsHistory,
    customSfx,
    activeTrack,
    activeYoutube,
    setActiveYoutube,
    isPlaying,
    currentTime,
    duration,
    audioContextState,
    importing,
    showExportModal,
    setShowExportModal,
    toasts,
    pushToast,
    unlockAudioEngine,
    importAudioFiles,
    generateStarterBeatTrack,
    selectAndLoadTrack,
    togglePlayPause,
    seekTo,
    deleteTrackById,
    getDecodedBuffer,
    getCustomSfxBuffer,
    importCustomSfxFile,
    updateBassEffects,
    updateDjEffects,
    updateEq,
    applyPresetBundle,
    toggleFavouriteDjPreset,
    saveNewCustomEqPreset,
    deleteCustomEqPresetById,
    autoDjPreview,
    autoDjAbBypass,
    setAutoDjAbBypass,
    previewAutoDjMode,
    applyAutoDjRecommendation,
    cancelAutoDjPreview,
    updateTimeline,
    undoTimeline,
    redoTimeline,
    canUndoTimeline: timelineHistoryRef.current.canUndo(),
    canRedoTimeline: timelineHistoryRef.current.canRedo(),
    loadTrackIntoEditorTimeline,
    loadBufferAsNewTrack,
    updateDrumPattern,
    updateVisualizerConfig,
    addExportRecord,
    deleteExportById,
    downloadExportById,
    createPlaylist,
    toggleTrackInPlaylist,
    deletePlaylistById,
    createNewProject,
    openProjectById,
    saveCurrentProjectNow,
    renameProjectById,
    duplicateProjectById,
    deleteProjectById,
  };

  return <StudioContext.Provider value={value}>{children}</StudioContext.Provider>;
};

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error('useStudio must be used inside StudioProvider');
  return ctx;
}
