import type { SfxAsset, SfxCategory } from '../types/audio';
import { synthesizeDrumHitOnContext } from './beatStudioEngine';

export const SFX_CATEGORIES: SfxCategory[] = [
  'Bass Drops',
  'DJ Horns',
  'Sirens',
  'Drum Loops',
  'Crowd Sounds',
  'Transition Effects',
  'Scratches',
  'Risers',
  'Impacts',
  'Electronic Sounds',
];

export const BUILT_IN_SFX_ASSETS: SfxAsset[] = [
  // Bass Drops
  { id: 'sfx-bass-808', name: '808 Sub Drop', category: 'Bass Drops', duration: 1.6, color: '#ff2e63' },
  { id: 'sfx-bass-club', name: 'Heavy Club Boom', category: 'Bass Drops', duration: 1.4, color: '#ff2e63' },
  { id: 'sfx-bass-cinema', name: 'Cinematic Sub Slam', category: 'Bass Drops', duration: 2.0, color: '#ff2e63' },
  // DJ Horns
  { id: 'sfx-horn-triple', name: 'Reggae Airhorn x3', category: 'DJ Horns', duration: 1.2, color: '#f59e0b' },
  { id: 'sfx-horn-brass', name: 'Festival Brass Stab', category: 'DJ Horns', duration: 0.9, color: '#f59e0b' },
  { id: 'sfx-horn-stadium', name: 'Stadium Blast Horn', category: 'DJ Horns', duration: 1.3, color: '#f59e0b' },
  // Sirens
  { id: 'sfx-siren-dub', name: 'Dub Reggae Siren', category: 'Sirens', duration: 1.8, color: '#ec4899' },
  { id: 'sfx-siren-alert', name: 'Club Alert Sweep', category: 'Sirens', duration: 1.6, color: '#ec4899' },
  { id: 'sfx-siren-laser', name: 'Rave Laser Siren', category: 'Sirens', duration: 1.4, color: '#ec4899' },
  // Drum Loops
  { id: 'sfx-loop-house', name: '128 BPM House Loop', category: 'Drum Loops', duration: 1.875, bpm: 128, color: '#a855f7' },
  { id: 'sfx-loop-trap', name: '140 BPM Trap Fill', category: 'Drum Loops', duration: 1.714, bpm: 140, color: '#a855f7' },
  { id: 'sfx-loop-build', name: 'Snare Roll Build', category: 'Drum Loops', duration: 2.0, bpm: 128, color: '#a855f7' },
  // Crowd Sounds
  { id: 'sfx-crowd-cheer', name: 'Festival Crowd Swell', category: 'Crowd Sounds', duration: 2.4, color: '#38bdf8' },
  { id: 'sfx-crowd-clap', name: 'Arena Hands-Up Clap', category: 'Crowd Sounds', duration: 1.8, color: '#38bdf8' },
  // Transition Effects
  { id: 'sfx-trans-whoosh', name: 'White Noise Whoosh', category: 'Transition Effects', duration: 1.2, color: '#00d4ff' },
  { id: 'sfx-trans-tapestop', name: 'Vinyl Tape Stop', category: 'Transition Effects', duration: 1.1, color: '#00d4ff' },
  { id: 'sfx-trans-revcymb', name: 'Reverse Crash Swell', category: 'Transition Effects', duration: 1.6, color: '#00d4ff' },
  // Scratches
  { id: 'sfx-scratch-baby', name: 'Baby Vinyl Scratch', category: 'Scratches', duration: 0.75, color: '#f43f5e' },
  { id: 'sfx-scratch-chirp', name: 'Chirp Cut Scratch', category: 'Scratches', duration: 0.85, color: '#f43f5e' },
  { id: 'sfx-scratch-flare', name: 'Double Flare Scratch', category: 'Scratches', duration: 0.95, color: '#f43f5e' },
  // Risers
  { id: 'sfx-riser-synth', name: '4-Beat Pitch Riser', category: 'Risers', duration: 2.2, color: '#c084fc' },
  { id: 'sfx-riser-noise', name: 'Tension Sweep Build', category: 'Risers', duration: 2.5, color: '#c084fc' },
  // Impacts
  { id: 'sfx-impact-hit', name: 'Deep Cinema Impact', category: 'Impacts', duration: 1.8, color: '#fb7185' },
  { id: 'sfx-impact-crash', name: 'Metallic Crash Boom', category: 'Impacts', duration: 2.0, color: '#fb7185' },
  // Electronic Sounds
  { id: 'sfx-elec-zap', name: 'Laser Synth Zap', category: 'Electronic Sounds', duration: 0.6, color: '#22d3ee' },
  { id: 'sfx-elec-chord', name: 'Neon Saw Chord Stab', category: 'Electronic Sounds', duration: 0.9, color: '#22d3ee' },
  { id: 'sfx-elec-blip', name: 'Acid Arp Blip', category: 'Electronic Sounds', duration: 0.8, color: '#22d3ee' },
];

const sfxBufferCache = new Map<string, AudioBuffer>();

/**
 * Procedurally synthesizes crisp, 100% original royalty-free stereo AudioBuffers for every DJ SFX.
 */
export async function renderBuiltInSfxBuffer(id: string, sampleRate = 44100): Promise<AudioBuffer> {
  const cached = sfxBufferCache.get(id);
  if (cached && cached.sampleRate === sampleRate) return cached;

  const asset = BUILT_IN_SFX_ASSETS.find((a) => a.id === id) || BUILT_IN_SFX_ASSETS[0];
  const length = Math.max(1, Math.floor(asset.duration * sampleRate));
  const ctx = new OfflineAudioContext(2, length, sampleRate);
  const master = ctx.createGain();
  master.gain.value = 0.85;
  master.connect(ctx.destination);

  const makeNoise = (sec: number) => {
    const nLen = Math.max(1, Math.floor(sec * sampleRate));
    const buf = ctx.createBuffer(2, nLen, sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < nLen; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    return src;
  };

  switch (id) {
    case 'sfx-bass-808':
    case 'sfx-bass-club':
    case 'sfx-bass-cinema': {
      const startHz = id === 'sfx-bass-club' ? 160 : id === 'sfx-bass-cinema' ? 110 : 140;
      const endHz = id === 'sfx-bass-cinema' ? 28 : 34;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(startHz, 0);
      osc.frequency.exponentialRampToValueAtTime(endHz, asset.duration * 0.65);

      const sub = ctx.createOscillator();
      sub.type = 'triangle';
      sub.frequency.setValueAtTime(startHz * 0.5, 0);
      sub.frequency.exponentialRampToValueAtTime(Math.max(22, endHz * 0.75), asset.duration * 0.6);

      const g = ctx.createGain();
      g.gain.setValueAtTime(1.0, 0);
      g.gain.exponentialRampToValueAtTime(0.001, asset.duration - 0.02);
      osc.connect(g);
      sub.connect(g);
      g.connect(master);
      osc.start(0);
      sub.start(0);
      osc.stop(asset.duration);
      sub.stop(asset.duration);
      break;
    }

    case 'sfx-horn-triple': {
      const bursts = [0, 0.2, 0.4];
      bursts.forEach((t, idx) => {
        const dur = idx === 2 ? 0.68 : 0.14;
        [440, 554.37, 659.25].forEach((freq) => {
          const osc = ctx.createOscillator();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(freq, t);
          osc.frequency.linearRampToValueAtTime(freq * 0.97, t + dur);
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = 1400;
          bp.Q.value = 1.2;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.28, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + dur);
          osc.connect(bp);
          bp.connect(g);
          g.connect(master);
          osc.start(t);
          osc.stop(t + dur);
        });
      });
      break;
    }

    case 'sfx-horn-brass':
    case 'sfx-horn-stadium': {
      const freqs = id === 'sfx-horn-brass' ? [220, 277.18, 329.63, 440] : [196, 293.66, 392];
      freqs.forEach((f) => {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, 0);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(3400, 0);
        lp.frequency.exponentialRampToValueAtTime(900, asset.duration);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.24, 0);
        g.gain.exponentialRampToValueAtTime(0.001, asset.duration - 0.02);
        osc.connect(lp);
        lp.connect(g);
        g.connect(master);
        osc.start(0);
        osc.stop(asset.duration);
      });
      break;
    }

    case 'sfx-siren-dub':
    case 'sfx-siren-alert':
    case 'sfx-siren-laser': {
      const osc = ctx.createOscillator();
      osc.type = id === 'sfx-siren-laser' ? 'sawtooth' : 'square';
      const lfo = ctx.createOscillator();
      lfo.frequency.value = id === 'sfx-siren-alert' ? 2.5 : 5.5;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = id === 'sfx-siren-laser' ? 420 : 260;
      osc.frequency.value = id === 'sfx-siren-dub' ? 680 : 880;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2800;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.45, 0);
      g.gain.exponentialRampToValueAtTime(0.001, asset.duration - 0.02);
      osc.connect(lp);
      lp.connect(g);
      g.connect(master);
      osc.start(0);
      lfo.start(0);
      osc.stop(asset.duration);
      lfo.stop(asset.duration);
      break;
    }

    case 'sfx-loop-house': {
      const step = 60 / 128 / 4;
      for (let i = 0; i < 16; i++) {
        const t = i * step;
        if (i % 4 === 0) synthesizeDrumHitOnContext(ctx, master, 'kick', t, 0.95);
        if (i % 8 === 4) synthesizeDrumHitOnContext(ctx, master, 'clap', t, 0.78);
        if (i % 4 === 2 || i === 15) synthesizeDrumHitOnContext(ctx, master, 'hihat', t, 0.65);
      }
      break;
    }

    case 'sfx-loop-trap': {
      const step = 60 / 140 / 4;
      for (let i = 0; i < 16; i++) {
        const t = i * step;
        if ([0, 3, 6, 10].includes(i)) synthesizeDrumHitOnContext(ctx, master, 'kick', t, 0.95);
        if (i === 8) synthesizeDrumHitOnContext(ctx, master, 'snare', t, 0.85);
        if (i !== 5) synthesizeDrumHitOnContext(ctx, master, 'hihat', t, 0.55);
      }
      break;
    }

    case 'sfx-loop-build': {
      const hits = 16;
      for (let i = 0; i < hits; i++) {
        const t = (i / hits) * (asset.duration - 0.15);
        synthesizeDrumHitOnContext(ctx, master, 'snare', t, 0.35 + (i / hits) * 0.65);
      }
      break;
    }

    case 'sfx-crowd-cheer':
    case 'sfx-crowd-clap': {
      const noise = makeNoise(asset.duration);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(950, 0);
      bp.frequency.linearRampToValueAtTime(1600, asset.duration * 0.5);
      bp.Q.value = 0.7;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.01, 0);
      g.gain.linearRampToValueAtTime(0.65, asset.duration * 0.35);
      g.gain.exponentialRampToValueAtTime(0.001, asset.duration - 0.02);
      noise.connect(bp);
      bp.connect(g);
      g.connect(master);
      noise.start(0);
      noise.stop(asset.duration);

      if (id === 'sfx-crowd-clap') {
        for (let i = 0; i < 8; i++) {
          synthesizeDrumHitOnContext(ctx, master, 'clap', i * 0.21, 0.45);
        }
      }
      break;
    }

    case 'sfx-trans-whoosh':
    case 'sfx-trans-revcymb':
    case 'sfx-riser-noise': {
      const noise = makeNoise(asset.duration);
      const bp = ctx.createBiquadFilter();
      bp.type = id === 'sfx-trans-revcymb' ? 'highpass' : 'bandpass';
      bp.Q.value = 2.2;
      const g = ctx.createGain();
      if (id === 'sfx-trans-whoosh') {
        bp.frequency.setValueAtTime(3200, 0);
        bp.frequency.exponentialRampToValueAtTime(220, asset.duration);
        g.gain.setValueAtTime(0.65, 0);
        g.gain.exponentialRampToValueAtTime(0.001, asset.duration);
      } else {
        bp.frequency.setValueAtTime(240, 0);
        bp.frequency.exponentialRampToValueAtTime(7200, asset.duration);
        g.gain.setValueAtTime(0.01, 0);
        g.gain.exponentialRampToValueAtTime(0.75, asset.duration - 0.05);
        g.gain.linearRampToValueAtTime(0.001, asset.duration);
      }
      noise.connect(bp);
      bp.connect(g);
      g.connect(master);
      noise.start(0);
      noise.stop(asset.duration);
      break;
    }

    case 'sfx-trans-tapestop': {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(520, 0);
      osc.frequency.exponentialRampToValueAtTime(36, asset.duration - 0.05);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(3800, 0);
      lp.frequency.exponentialRampToValueAtTime(260, asset.duration);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.6, 0);
      g.gain.exponentialRampToValueAtTime(0.001, asset.duration);
      osc.connect(lp);
      lp.connect(g);
      g.connect(master);
      osc.start(0);
      osc.stop(asset.duration);
      break;
    }

    case 'sfx-scratch-baby':
    case 'sfx-scratch-chirp':
    case 'sfx-scratch-flare': {
      const bursts = id === 'sfx-scratch-baby' ? 2 : id === 'sfx-scratch-chirp' ? 3 : 4;
      for (let b = 0; b < bursts; b++) {
        const t = b * (asset.duration / bursts);
        const dur = (asset.duration / bursts) * 0.85;
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(240, t);
        osc.frequency.exponentialRampToValueAtTime(860, t + dur * 0.45);
        osc.frequency.exponentialRampToValueAtTime(190, t + dur);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1400;
        bp.Q.value = 2.0;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.65, t);
        g.gain.exponentialRampToValueAtTime(0.01, t + dur);
        osc.connect(bp);
        bp.connect(g);
        g.connect(master);
        osc.start(t);
        osc.stop(t + dur);
      }
      break;
    }

    case 'sfx-riser-synth': {
      [1, 1.5].forEach((mult) => {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(130 * mult, 0);
        osc.frequency.exponentialRampToValueAtTime(1400 * mult, asset.duration - 0.04);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(600, 0);
        lp.frequency.exponentialRampToValueAtTime(6500, asset.duration);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.03, 0);
        g.gain.exponentialRampToValueAtTime(0.5, asset.duration - 0.05);
        g.gain.linearRampToValueAtTime(0.001, asset.duration);
        osc.connect(lp);
        lp.connect(g);
        g.connect(master);
        osc.start(0);
        osc.stop(asset.duration);
      });
      break;
    }

    case 'sfx-impact-hit':
    case 'sfx-impact-crash': {
      synthesizeDrumHitOnContext(ctx, master, 'kick', 0, 1.15);
      const noise = makeNoise(asset.duration);
      const hp = ctx.createBiquadFilter();
      hp.type = id === 'sfx-impact-crash' ? 'highpass' : 'lowpass';
      hp.frequency.value = id === 'sfx-impact-crash' ? 2800 : 1200;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.65, 0);
      g.gain.exponentialRampToValueAtTime(0.001, asset.duration - 0.02);
      noise.connect(hp);
      hp.connect(g);
      g.connect(master);
      noise.start(0);
      noise.stop(asset.duration);
      break;
    }

    case 'sfx-elec-zap': {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(2200, 0);
      osc.frequency.exponentialRampToValueAtTime(85, asset.duration);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.7, 0);
      g.gain.exponentialRampToValueAtTime(0.001, asset.duration);
      osc.connect(g);
      g.connect(master);
      osc.start(0);
      osc.stop(asset.duration);
      break;
    }

    case 'sfx-elec-chord': {
      [261.63, 311.13, 392.0, 466.16].forEach((freq) => {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = freq;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(4200, 0);
        lp.frequency.exponentialRampToValueAtTime(450, asset.duration);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.22, 0);
        g.gain.exponentialRampToValueAtTime(0.001, asset.duration);
        osc.connect(lp);
        lp.connect(g);
        g.connect(master);
        osc.start(0);
        osc.stop(asset.duration);
      });
      break;
    }

    case 'sfx-elec-blip': {
      [330, 440, 660, 880].forEach((freq, idx) => {
        const t = idx * 0.14;
        const osc = ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.value = freq;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 2400;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.32, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
        osc.connect(lp);
        lp.connect(g);
        g.connect(master);
        osc.start(t);
        osc.stop(t + 0.135);
      });
      break;
    }
  }

  const rendered = await ctx.startRendering();
  sfxBufferCache.set(id, rendered);
  return rendered;
}

let sfxPlayCtx: AudioContext | null = null;
export async function previewSfxAsset(
  id: string,
  customBuffer?: AudioBuffer
): Promise<void> {
  if (!sfxPlayCtx) {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    sfxPlayCtx = new AudioCtx();
  }
  if (sfxPlayCtx.state === 'suspended') {
    await sfxPlayCtx.resume();
  }
  const buf = customBuffer || (await renderBuiltInSfxBuffer(id, sfxPlayCtx.sampleRate));
  const src = sfxPlayCtx.createBufferSource();
  src.buffer = buf;
  src.connect(sfxPlayCtx.destination);
  src.start();
}
