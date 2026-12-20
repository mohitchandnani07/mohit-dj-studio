export type NavTab = 'home' | 'studio' | 'effects' | 'library' | 'profile';
export type StudioSubTab = 'player' | 'mixer' | 'beats' | 'editor';
export type EffectsSubTab = 'bass' | 'djfx' | 'eq' | 'autodj';
export type LibrarySubTab = 'tracks' | 'playlists' | 'sfx' | 'youtube' | 'exports';

export interface TrackMetadata {
  id: string;
  title: string;
  artist: string;
  album?: string;
  duration: number;
  sampleRate: number;
  channels: number;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  bpm?: number;
  bpmConfidence?: number;
  peaks: number[]; // downsampled normalized peaks [0..1]
  coverArtDataUrl?: string;
  source: 'local' | 'recorded' | 'rendered' | 'youtube-matched';
  youtubeVideoId?: string;
  createdAt: number;
}

export interface Playlist {
  id: string;
  name: string;
  trackIds: string[];
  createdAt: number;
  updatedAt: number;
}

export type BassEffectKey =
  | 'deepBass'
  | 'heavyBass'
  | 'ultraBass'
  | 'subwooferBass'
  | 'punchyBass'
  | 'clubBass'
  | 'cinematicBass'
  | 'bass3d';

export interface BassEffectSetting {
  enabled: boolean;
  intensity: number; // 0..100
}

export type BassEffectsState = Record<BassEffectKey, BassEffectSetting>;

export type DjEffectKey =
  | 'echo'
  | 'reverb'
  | 'delay'
  | 'flanger'
  | 'chorus'
  | 'distortion'
  | 'filter'
  | 'djScratch'
  | 'reverseAudio'
  | 'stereoWidening'
  | 'beatDrop'
  | 'slowMotion'
  | 'pitchShift';

export interface DjEffectSetting {
  enabled: boolean;
  intensity: number; // 0..100
  /** Extra parameter per effect:
   * - filter: -100 (LPF) to +100 (HPF), 0 = neutral
   * - pitchShift: -12 to +12 semitones (intensity scales wet/mix or semitones)
   * - slowMotion: 50..95 (% speed)
   * - beatDrop: bar/drop style
   */
  param?: number;
}

export type DjEffectsState = Record<DjEffectKey, DjEffectSetting>;

export const EQ_FREQUENCIES = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;

export interface EqState {
  bands: number[]; // length 10, -12 to +12 dB
  bassMacro: number; // -12 to +12 dB
  midMacro: number; // -12 to +12 dB
  trebleMacro: number; // -12 to +12 dB
  masterVolume: number; // 0 to 150 (%)
  balance: number; // -1 (L) to +1 (R)
  presetId: string;
}

export interface CustomEqPreset {
  id: string;
  name: string;
  bands: number[];
  bassMacro: number;
  midMacro: number;
  trebleMacro: number;
  isBuiltIn?: boolean;
  favourite?: boolean;
}

export type AutoDjModeId =
  | 'auto_bass_boost'
  | 'auto_dj_remix'
  | 'club_music'
  | 'wedding_dj'
  | 'festival'
  | 'car_dj'
  | 'headphone'
  | 'loud_bass'
  | 'cinematic';

export interface AudioSpectralAnalysis {
  bpm: number;
  bpmConfidence: number;
  peakDb: number;
  rmsDb: number;
  crestFactorDb: number;
  headroomDb: number;
  subEnergy: number; // 0..1
  bassEnergy: number; // 0..1
  midEnergy: number; // 0..1
  highEnergy: number; // 0..1
  dynamicRangeScore: number; // 0..100
}

export interface AutoDjRecommendation {
  modeId: AutoDjModeId;
  modeName: string;
  summary: string;
  analysis: AudioSpectralAnalysis;
  bassEffects: BassEffectsState;
  djEffects: DjEffectsState;
  eq: EqState;
  rationale: string[];
}

export interface DeckState {
  trackId: string | null;
  playing: boolean;
  currentTime: number;
  duration: number;
  volume: number; // 0..100
  pitchSemitones: number; // -12..+12
  tempoRate: number; // 0.5..1.5
  cuePoint: number; // seconds
  eqLow: number; // -12..+12
  eqMid: number; // -12..+12
  eqHigh: number; // -12..+12
  filterAmount: number; // -100..+100
  bpm: number;
  synced: boolean;
  keyLock: boolean;
}

export interface MixerState {
  deckA: DeckState;
  deckB: DeckState;
  crossfader: number; // -1 (Deck A) to +1 (Deck B)
  crossfaderCurve: 'smooth' | 'sharp';
}

export type DrumInstrument = 'kick' | 'snare' | 'hihat' | 'clap';

export interface DrumPattern {
  id: string;
  name: string;
  bpm: number;
  swing: number; // 0..50%
  metronomeEnabled: boolean;
  steps: Record<DrumInstrument, boolean[]>; // 16 steps each
  volumes: Record<DrumInstrument, number>; // 0..100
  muted: Record<DrumInstrument, boolean>;
}

export interface TimelineClip {
  id: string;
  trackLane: 'main' | 'sfx' | 'drums';
  label: string;
  sourceTrackId?: string;
  sfxId?: string;
  startTime: number; // timeline position in seconds
  sourceOffset: number; // offset within source audio in seconds
  duration: number; // clip playback duration in seconds
  fadeIn: number; // seconds
  fadeOut: number; // seconds
  gain: number; // 0..2
  muted: boolean;
  reversed?: boolean;
  peaks: number[];
  color: string;
}

export interface TimelineState {
  clips: TimelineClip[];
  playhead: number;
  loopEnabled: boolean;
  loopStart: number;
  loopEnd: number;
  zoom: number; // pixels per second
  selectedClipId: string | null;
}

export type VisualizerStyle = 'neon_waveform' | 'circular_spectrum' | 'bass_bars';

export interface VisualizerConfig {
  style: VisualizerStyle;
  title: string;
  subtitle: string;
  accentColor: string;
  secondaryColor: string;
  backgroundPreset: 'cosmic_purple' | 'obsidian_red' | 'cyber_blue' | 'custom';
  customBgDataUrl?: string;
  albumArtDataUrl?: string;
  aspectRatio: '16:9' | '1:1' | '9:16';
  fps: 30 | 60;
}

export interface DjPresetBundle {
  id: string;
  name: string;
  tag: string;
  description: string;
  bassEffects: BassEffectsState;
  djEffects: DjEffectsState;
  eq: EqState;
  isTrending?: boolean;
  favourite?: boolean;
  createdAt: number;
}

export interface DjProject {
  id: string;
  name: string;
  activeTrackId: string | null;
  bassEffects: BassEffectsState;
  djEffects: DjEffectsState;
  eq: EqState;
  mixer: MixerState;
  drumPattern: DrumPattern;
  timeline: TimelineState;
  visualizer: VisualizerConfig;
  autoDjMode: AutoDjModeId | null;
  createdAt: number;
  updatedAt: number;
}

export interface ExportRecord {
  id: string;
  fileName: string;
  format: 'wav' | 'mp3' | 'm4a' | 'flac' | 'mp4' | 'webm';
  kind: 'audio' | 'video';
  bitrateKbps?: number;
  sampleRate: number;
  duration: number;
  sizeBytes: number;
  createdAt: number;
}

export interface YouTubeVideoInfo {
  videoId: string;
  url: string;
  title: string;
  authorName: string;
  authorUrl?: string;
  thumbnailUrl: string;
  provider: string;
}

export type SfxCategory =
  | 'Bass Drops'
  | 'DJ Horns'
  | 'Sirens'
  | 'Drum Loops'
  | 'Crowd Sounds'
  | 'Transition Effects'
  | 'Scratches'
  | 'Risers'
  | 'Impacts'
  | 'Electronic Sounds';

export interface SfxAsset {
  id: string;
  name: string;
  category: SfxCategory;
  duration: number;
  bpm?: number;
  isCustom?: boolean;
  color: string;
}
