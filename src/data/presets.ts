import type {
  AutoDjModeId,
  BassEffectsState,
  CustomEqPreset,
  DeckState,
  DjEffectsState,
  DjPresetBundle,
  DjProject,
  DrumPattern,
  EqState,
  MixerState,
  TimelineState,
  VisualizerConfig,
} from '../types/audio';

export function createDefaultBassEffects(): BassEffectsState {
  return {
    deepBass: { enabled: false, intensity: 45 },
    heavyBass: { enabled: false, intensity: 40 },
    ultraBass: { enabled: false, intensity: 35 },
    subwooferBass: { enabled: false, intensity: 50 },
    punchyBass: { enabled: false, intensity: 45 },
    clubBass: { enabled: false, intensity: 50 },
    cinematicBass: { enabled: false, intensity: 40 },
    bass3d: { enabled: false, intensity: 45 },
  };
}

export function createDefaultDjEffects(): DjEffectsState {
  return {
    echo: { enabled: false, intensity: 35, param: 380 },
    reverb: { enabled: false, intensity: 30, param: 2.2 },
    delay: { enabled: false, intensity: 30, param: 250 },
    flanger: { enabled: false, intensity: 40, param: 0.35 },
    chorus: { enabled: false, intensity: 35, param: 1.1 },
    distortion: { enabled: false, intensity: 25, param: 50 },
    filter: { enabled: false, intensity: 65, param: 0 },
    djScratch: { enabled: false, intensity: 50, param: 2 },
    reverseAudio: { enabled: false, intensity: 100, param: 0 },
    stereoWidening: { enabled: false, intensity: 45, param: 50 },
    beatDrop: { enabled: false, intensity: 80, param: 1 },
    slowMotion: { enabled: false, intensity: 50, param: 82 },
    pitchShift: { enabled: false, intensity: 100, param: 0 },
  };
}

export function createDefaultEqState(): EqState {
  return {
    bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    bassMacro: 0,
    midMacro: 0,
    trebleMacro: 0,
    masterVolume: 100,
    balance: 0,
    presetId: 'flat',
  };
}

export const BUILT_IN_EQ_PRESETS: CustomEqPreset[] = [
  {
    id: 'flat',
    name: 'Flat Studio',
    bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    bassMacro: 0,
    midMacro: 0,
    trebleMacro: 0,
    isBuiltIn: true,
  },
  {
    id: 'bass-boost',
    name: 'Bass Boost',
    bands: [7, 6, 4.5, 2.5, 0.5, 0, 0.5, 1.5, 2, 2.5],
    bassMacro: 4,
    midMacro: 0,
    trebleMacro: 1,
    isBuiltIn: true,
    favourite: true,
  },
  {
    id: 'deep-sub',
    name: 'Subwoofer Tremor',
    bands: [9.5, 8, 5, 1.5, -1, 0, 1, 2, 3, 2],
    bassMacro: 6,
    midMacro: -1,
    trebleMacro: 1.5,
    isBuiltIn: true,
  },
  {
    id: 'club-dj',
    name: 'Club Console',
    bands: [6, 5.5, 3.5, 1, -1.5, -0.5, 2, 3.5, 4.5, 4],
    bassMacro: 3.5,
    midMacro: -0.5,
    trebleMacro: 3,
    isBuiltIn: true,
    favourite: true,
  },
  {
    id: 'edm-festival',
    name: 'Festival Mainstage',
    bands: [7, 6, 3, 0, -2, 1, 3, 5, 5.5, 4.5],
    bassMacro: 4,
    midMacro: 0,
    trebleMacro: 4,
    isBuiltIn: true,
  },
  {
    id: 'hip-hop',
    name: 'Hip-Hop & Trap',
    bands: [8, 6.5, 4, 1.5, -1, 0.5, 2, 2.5, 3.5, 3],
    bassMacro: 5,
    midMacro: 0,
    trebleMacro: 2,
    isBuiltIn: true,
  },
  {
    id: 'vocal-focus',
    name: 'Vocal Clarity',
    bands: [-3, -2, -1, 0, 2.5, 4.5, 4, 3, 1.5, 0.5],
    bassMacro: -1.5,
    midMacro: 3.5,
    trebleMacro: 2,
    isBuiltIn: true,
  },
  {
    id: 'car-audio',
    name: 'Car System Vibe',
    bands: [6.5, 5, 3, 0.5, -2, -1, 2, 4, 5, 3.5],
    bassMacro: 4,
    midMacro: -1,
    trebleMacro: 3.5,
    isBuiltIn: true,
  },
  {
    id: 'headphone-hi-fi',
    name: 'Headphone 3D Hi-Fi',
    bands: [4.5, 3.5, 2, 0.5, 0, 1, 2.5, 4, 4.5, 5],
    bassMacro: 2.5,
    midMacro: 0.5,
    trebleMacro: 3.5,
    isBuiltIn: true,
  },
  {
    id: 'cinematic',
    name: 'Cinematic Night',
    bands: [6, 5, 3.5, 2, 0, 0.5, 1.5, 2.5, 3.5, 4],
    bassMacro: 3.5,
    midMacro: 0,
    trebleMacro: 2.5,
    isBuiltIn: true,
  },
];

export const TRENDING_DJ_PRESETS: DjPresetBundle[] = [
  {
    id: 'trend-neon-club',
    name: 'Neon Club Bass Drop',
    tag: 'TRENDING #1',
    description: 'Punchy club low-end, subtle stereo widen, crisp top-end sheen & echo tail.',
    bassEffects: {
      ...createDefaultBassEffects(),
      clubBass: { enabled: true, intensity: 72 },
      punchyBass: { enabled: true, intensity: 55 },
    },
    djEffects: {
      ...createDefaultDjEffects(),
      stereoWidening: { enabled: true, intensity: 45, param: 50 },
      echo: { enabled: true, intensity: 18, param: 375 },
    },
    eq: {
      ...createDefaultEqState(),
      bands: [5.5, 5, 3, 1, -1, 0, 2, 3.5, 4, 3.5],
      bassMacro: 3,
      trebleMacro: 2.5,
      presetId: 'club-dj',
    },
    isTrending: true,
    favourite: true,
    createdAt: 1700000000000,
  },
  {
    id: 'trend-slowed-reverb',
    name: 'Midnight Slowed + Reverb',
    tag: 'VIRAL REMIX',
    description: 'Atmospheric 86% slow-motion groove drenched in lush hall reverb & deep sub.',
    bassEffects: {
      ...createDefaultBassEffects(),
      deepBass: { enabled: true, intensity: 68 },
      cinematicBass: { enabled: true, intensity: 52 },
    },
    djEffects: {
      ...createDefaultDjEffects(),
      slowMotion: { enabled: true, intensity: 60, param: 86 },
      reverb: { enabled: true, intensity: 58, param: 3.2 },
      stereoWidening: { enabled: true, intensity: 50, param: 60 },
    },
    eq: {
      ...createDefaultEqState(),
      bands: [6, 5, 3, 1, 0, 0.5, 1.5, 2, 2.5, 2],
      bassMacro: 3,
      trebleMacro: 1.5,
      presetId: 'cinematic',
    },
    isTrending: true,
    favourite: true,
    createdAt: 1700000001000,
  },
  {
    id: 'trend-sub-earthquake',
    name: 'Subwoofer Earthquake',
    tag: 'EXTREME BASS',
    description: 'Subharmonic ultra-bass synthesis + 3D low-end expansion for massive drop impact.',
    bassEffects: {
      ...createDefaultBassEffects(),
      subwooferBass: { enabled: true, intensity: 85 },
      ultraBass: { enabled: true, intensity: 65 },
      bass3d: { enabled: true, intensity: 50 },
    },
    djEffects: {
      ...createDefaultDjEffects(),
      stereoWidening: { enabled: true, intensity: 35, param: 40 },
    },
    eq: {
      ...createDefaultEqState(),
      bands: [9, 7.5, 4.5, 1.5, -1, 0, 1, 2, 3, 2.5],
      bassMacro: 5.5,
      trebleMacro: 1.5,
      presetId: 'deep-sub',
    },
    isTrending: true,
    createdAt: 1700000002000,
  },
  {
    id: 'trend-festival-arena',
    name: 'Mainstage Arena EDM',
    tag: 'FESTIVAL',
    description: 'Stadium-sized stereo width, tight punchy kick focus, delay throws & bright air.',
    bassEffects: {
      ...createDefaultBassEffects(),
      punchyBass: { enabled: true, intensity: 78 },
      heavyBass: { enabled: true, intensity: 54 },
    },
    djEffects: {
      ...createDefaultDjEffects(),
      delay: { enabled: true, intensity: 26, param: 234 },
      reverb: { enabled: true, intensity: 28, param: 2.4 },
      stereoWidening: { enabled: true, intensity: 62, param: 70 },
    },
    eq: {
      ...createDefaultEqState(),
      bands: [6.5, 5.5, 3, 0, -1.5, 1, 3, 5, 5.5, 4.5],
      bassMacro: 4,
      trebleMacro: 4,
      presetId: 'edm-festival',
    },
    isTrending: true,
    favourite: true,
    createdAt: 1700000003000,
  },
  {
    id: 'trend-car-shaker',
    name: 'Car Trunk Shaker',
    tag: 'CAR AUDIO',
    description: 'Tailored 45–90Hz trunk resonance with warm analog drive and crisp hi-hats.',
    bassEffects: {
      ...createDefaultBassEffects(),
      heavyBass: { enabled: true, intensity: 75 },
      deepBass: { enabled: true, intensity: 60 },
    },
    djEffects: {
      ...createDefaultDjEffects(),
      distortion: { enabled: true, intensity: 14, param: 35 },
    },
    eq: {
      ...createDefaultEqState(),
      bands: [7, 5.5, 3.5, 0.5, -2, -1, 2, 4, 4.5, 3.5],
      bassMacro: 4.5,
      trebleMacro: 3,
      presetId: 'car-audio',
    },
    isTrending: true,
    createdAt: 1700000004000,
  },
];

export const AUTO_DJ_MODE_META: Record<
  AutoDjModeId,
  {
    name: string;
    subtitle: string;
    badge: string;
    accent: string;
    description: string;
  }
> = {
  auto_bass_boost: {
    name: 'Auto Bass Boost',
    subtitle: 'Adaptive Sub & Headroom Tuning',
    badge: 'ADAPTIVE DSP',
    accent: '#ff2e63',
    description: 'Measures sub-bass density & headroom to boost low end cleanly without mud.',
  },
  auto_dj_remix: {
    name: 'Auto DJ Remix',
    subtitle: 'BPM-Matched FX + Width + Punch',
    badge: 'REMIX ENGINE',
    accent: '#a855f7',
    description: 'Locks echo/delay to detected BPM and adds stereo energy & punchy bass.',
  },
  club_music: {
    name: 'Club Music Mode',
    subtitle: 'Tight Dancefloor Low-End & Presence',
    badge: 'CLUB',
    accent: '#ec4899',
    description: 'Club contour EQ with punchy kick impact and bright crowd-ready highs.',
  },
  wedding_dj: {
    name: 'Wedding DJ Mode',
    subtitle: 'Warm Crowd Vocals & Smooth Bass',
    badge: 'RECEPTION',
    accent: '#38bdf8',
    description: 'Balanced vocal clarity, gentle warmth, and controlled PA-safe limiting.',
  },
  festival: {
    name: 'Festival Mode',
    subtitle: 'Mainstage Stadium Projection',
    badge: 'ARENA',
    accent: '#f43f5e',
    description: 'Wide stereo field, high-energy upper mids, and sub-heavy festival thump.',
  },
  car_dj: {
    name: 'Car DJ Mode',
    subtitle: 'Cabin Sub Compensation',
    badge: 'CAR AUDIO',
    accent: '#00d4ff',
    description: 'Boosts 50–90Hz punch and treble shimmer to overcome road noise.',
  },
  headphone: {
    name: 'Headphone Mode',
    subtitle: '3D Binaural Stage & Detail',
    badge: '3D SPATIAL',
    accent: '#c084fc',
    description: 'Psychoacoustic 3D bass widening and intimate reverb depth for earphones.',
  },
  loud_bass: {
    name: 'Loud Bass Mode',
    subtitle: 'Subharmonic Max Pressure',
    badge: 'MAX SUB',
    accent: '#ff1e56',
    description: 'Engages subharmonic bass synthesis + heavy saturation with peak safety limiter.',
  },
  cinematic: {
    name: 'Cinematic Mode',
    subtitle: 'Deep Atmosphere & Wide Horizon',
    badge: 'CINEMA',
    accent: '#6366f1',
    description: 'Expansive low-frequency bloom, hall reverb space, and lush stereo width.',
  },
};

export const DRUM_PATTERN_PRESETS: DrumPattern[] = [
  {
    id: 'house-128',
    name: 'Club House 128',
    bpm: 128,
    swing: 5,
    metronomeEnabled: false,
    steps: {
      kick: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false],
      snare: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false],
      hihat: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, true],
      clap: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false],
    },
    volumes: { kick: 95, snare: 78, hihat: 68, clap: 82 },
    muted: { kick: false, snare: false, hihat: false, clap: false },
  },
  {
    id: 'trap-140',
    name: 'Trap 808 Drop 140',
    bpm: 140,
    swing: 8,
    metronomeEnabled: false,
    steps: {
      kick: [true, false, false, true, false, false, true, false, false, false, true, false, false, false, false, false],
      snare: [false, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false],
      hihat: [true, true, true, true, true, false, true, true, true, true, true, true, true, true, true, false],
      clap: [false, false, false, false, false, false, false, false, true, false, false, false, false, false, true, false],
    },
    volumes: { kick: 100, snare: 85, hihat: 74, clap: 86 },
    muted: { kick: false, snare: false, hihat: false, clap: false },
  },
  {
    id: 'bollywood-126',
    name: 'Desi Club Bounce 126',
    bpm: 126,
    swing: 12,
    metronomeEnabled: false,
    steps: {
      kick: [true, false, false, true, true, false, false, false, true, false, true, false, true, false, false, false],
      snare: [false, false, false, false, true, false, false, true, false, false, false, false, true, false, false, true],
      hihat: [true, false, true, true, true, false, true, true, true, false, true, true, true, false, true, true],
      clap: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, true, false],
    },
    volumes: { kick: 96, snare: 80, hihat: 72, clap: 88 },
    muted: { kick: false, snare: false, hihat: false, clap: false },
  },
  {
    id: 'techno-134',
    name: 'Dark Techno Drive 134',
    bpm: 134,
    swing: 0,
    metronomeEnabled: false,
    steps: {
      kick: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false],
      snare: [false, false, false, false, false, false, true, false, false, false, false, false, false, false, true, false],
      hihat: [false, true, true, false, false, true, true, false, false, true, true, false, false, true, true, true],
      clap: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false],
    },
    volumes: { kick: 100, snare: 74, hihat: 80, clap: 76 },
    muted: { kick: false, snare: false, hihat: false, clap: false },
  },
];

export function createDefaultDeckState(): DeckState {
  return {
    trackId: null,
    playing: false,
    currentTime: 0,
    duration: 0,
    volume: 90,
    pitchSemitones: 0,
    tempoRate: 1,
    cuePoint: 0,
    eqLow: 0,
    eqMid: 0,
    eqHigh: 0,
    filterAmount: 0,
    bpm: 120,
    synced: false,
    keyLock: false,
  };
}

export function createDefaultMixerState(): MixerState {
  return {
    deckA: createDefaultDeckState(),
    deckB: createDefaultDeckState(),
    crossfader: 0,
    crossfaderCurve: 'smooth',
  };
}

export function createDefaultTimelineState(): TimelineState {
  return {
    clips: [],
    playhead: 0,
    loopEnabled: false,
    loopStart: 0,
    loopEnd: 8,
    zoom: 42,
    selectedClipId: null,
  };
}

export function createDefaultVisualizerConfig(): VisualizerConfig {
  return {
    style: 'circular_spectrum',
    title: 'MOHIT DJ STUDIO MIX',
    subtitle: 'Bass Boosted Edition',
    accentColor: '#ff2e63',
    secondaryColor: '#00d4ff',
    backgroundPreset: 'cosmic_purple',
    aspectRatio: '16:9',
    fps: 30,
  };
}

export function createDefaultProject(name = 'Untitled DJ Mix'): DjProject {
  const now = Date.now();
  return {
    id: `proj_${now}_${Math.random().toString(36).slice(2, 7)}`,
    name,
    activeTrackId: null,
    bassEffects: createDefaultBassEffects(),
    djEffects: createDefaultDjEffects(),
    eq: createDefaultEqState(),
    mixer: createDefaultMixerState(),
    drumPattern: structuredClone(DRUM_PATTERN_PRESETS[0]),
    timeline: createDefaultTimelineState(),
    visualizer: createDefaultVisualizerConfig(),
    autoDjMode: null,
    createdAt: now,
    updatedAt: now,
  };
}
