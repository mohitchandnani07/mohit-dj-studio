import * as Tone from 'tone';
import { DRUM_PATTERN_PRESETS } from '../data/presets';
import type { DrumInstrument, DrumPattern } from '../types/audio';

export function synthesizeDrumHitOnContext(
  ctx: BaseAudioContext,
  dest: AudioNode,
  instrument: DrumInstrument,
  when: number,
  volume = 0.9
) {
  const v = Math.max(0, Math.min(1.2, volume));
  if (v <= 0.001) return;

  if (instrument === 'kick') {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, when);
    osc.frequency.exponentialRampToValueAtTime(42, when + 0.14);
    gain.gain.setValueAtTime(1.0 * v, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.36);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(when);
    osc.stop(when + 0.38);

    // Subtle click transient
    const click = ctx.createOscillator();
    const clickGain = ctx.createGain();
    click.type = 'triangle';
    click.frequency.setValueAtTime(1200, when);
    click.frequency.exponentialRampToValueAtTime(160, when + 0.025);
    clickGain.gain.setValueAtTime(0.35 * v, when);
    clickGain.gain.exponentialRampToValueAtTime(0.001, when + 0.03);
    click.connect(clickGain);
    clickGain.connect(dest);
    click.start(when);
    click.stop(when + 0.035);
    return;
  }

  if (instrument === 'snare') {
    // Body tone
    const body = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(210, when);
    body.frequency.exponentialRampToValueAtTime(115, when + 0.1);
    bodyGain.gain.setValueAtTime(0.55 * v, when);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, when + 0.14);
    body.connect(bodyGain);
    bodyGain.connect(dest);
    body.start(when);
    body.stop(when + 0.15);

    // Noise snap
    const noiseLen = Math.floor(ctx.sampleRate * 0.18);
    const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1100;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.72 * v, when);
    nGain.gain.exponentialRampToValueAtTime(0.001, when + 0.18);
    noise.connect(hp);
    hp.connect(nGain);
    nGain.connect(dest);
    noise.start(when);
    noise.stop(when + 0.19);
    return;
  }

  if (instrument === 'hihat') {
    const noiseLen = Math.floor(ctx.sampleRate * 0.07);
    const buf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6800;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 10500;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.45 * v, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.065);
    src.connect(hp);
    hp.connect(bp);
    bp.connect(gain);
    gain.connect(dest);
    src.start(when);
    src.stop(when + 0.07);
    return;
  }

  // Clap (triple micro-burst + reverb tail noise)
  const noiseLen = Math.floor(ctx.sampleRate * 0.22);
  const buf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < noiseLen; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1650;
  bp.Q.value = 1.4;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.001, when);
  [0, 0.012, 0.024].forEach((offset) => {
    gain.gain.setValueAtTime(0.75 * v, when + offset);
    gain.gain.exponentialRampToValueAtTime(0.15 * v, when + offset + 0.01);
  });
  gain.gain.setValueAtTime(0.65 * v, when + 0.032);
  gain.gain.exponentialRampToValueAtTime(0.001, when + 0.21);
  src.connect(bp);
  bp.connect(gain);
  gain.connect(dest);
  src.start(when);
  src.stop(when + 0.22);
}

export function triggerMetronomeClick(
  ctx: BaseAudioContext,
  dest: AudioNode,
  when: number,
  accent: boolean
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(accent ? 1320 : 880, when);
  gain.gain.setValueAtTime(accent ? 0.35 : 0.2, when);
  gain.gain.exponentialRampToValueAtTime(0.001, when + 0.045);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(when);
  osc.stop(when + 0.05);
}

export class BeatStudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private toneSynthsInitialized = false;
  private kickSynth: Tone.MembraneSynth | null = null;

  private pattern: DrumPattern = structuredClone(DRUM_PATTERN_PRESETS[0]);
  private isPlaying = false;
  private currentStep = 0;
  private nextNoteTime = 0;
  private schedulerId: number | null = null;
  private tapTimestamps: number[] = [];

  private listeners = new Set<() => void>();

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private notify() {
    this.listeners.forEach((cb) => cb());
  }

  async ensureContext(): Promise<AudioContext> {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.88;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    if (!this.toneSynthsInitialized) {
      try {
        Tone.setContext(this.ctx);
        this.kickSynth = new Tone.MembraneSynth({
          pitchDecay: 0.04,
          octaves: 5,
          oscillator: { type: 'sine' },
          envelope: { attack: 0.001, decay: 0.3, sustain: 0.01, release: 0.2 },
        });
        Tone.connect(this.kickSynth, this.masterGain!);
        this.toneSynthsInitialized = true;
      } catch {
        this.toneSynthsInitialized = true;
      }
    }
    return this.ctx;
  }

  getPattern(): DrumPattern {
    return this.pattern;
  }

  setPattern(next: DrumPattern) {
    this.pattern = structuredClone(next);
    this.notify();
  }

  getPlaying(): boolean {
    return this.isPlaying;
  }

  getCurrentStep(): number {
    return this.currentStep;
  }

  async triggerPad(instrument: DrumInstrument) {
    const ctx = await this.ensureContext();
    const vol = (this.pattern.volumes[instrument] ?? 85) / 100;
    if (instrument === 'kick' && this.kickSynth) {
      try {
        this.kickSynth.volume.value = Tone.gainToDb(Math.max(0.05, vol));
        this.kickSynth.triggerAttackRelease('C1', '8n');
        return;
      } catch {
        // Fallback below
      }
    }
    synthesizeDrumHitOnContext(ctx, this.masterGain!, instrument, ctx.currentTime, vol);
  }

  async triggerBeatDropSequence() {
    const ctx = await this.ensureContext();
    const now = ctx.currentTime;
    // Riser noise build (0.8s) -> Drop silence -> 808 Sub Boom + Crash
    const riserLen = Math.floor(ctx.sampleRate * 0.85);
    const riserBuf = ctx.createBuffer(1, riserLen, ctx.sampleRate);
    const rData = riserBuf.getChannelData(0);
    for (let i = 0; i < riserLen; i++) rData[i] = Math.random() * 2 - 1;
    const riser = ctx.createBufferSource();
    riser.buffer = riserBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 3;
    bp.frequency.setValueAtTime(300, now);
    bp.frequency.exponentialRampToValueAtTime(4800, now + 0.82);
    const rGain = ctx.createGain();
    rGain.gain.setValueAtTime(0.05, now);
    rGain.gain.exponentialRampToValueAtTime(0.55, now + 0.8);
    rGain.gain.linearRampToValueAtTime(0.001, now + 0.85);
    riser.connect(bp);
    bp.connect(rGain);
    rGain.connect(this.masterGain!);
    riser.start(now);
    riser.stop(now + 0.86);

    // Sub impact at +0.96s
    synthesizeDrumHitOnContext(ctx, this.masterGain!, 'kick', now + 0.96, 1.15);
    synthesizeDrumHitOnContext(ctx, this.masterGain!, 'clap', now + 0.96, 0.9);
  }

  tapTempo(): number {
    const now = performance.now();
    this.tapTimestamps = this.tapTimestamps.filter((t) => now - t < 2500);
    this.tapTimestamps.push(now);
    if (this.tapTimestamps.length >= 2) {
      let totalDiff = 0;
      for (let i = 1; i < this.tapTimestamps.length; i++) {
        totalDiff += this.tapTimestamps[i] - this.tapTimestamps[i - 1];
      }
      const avgMs = totalDiff / (this.tapTimestamps.length - 1);
      const bpm = Math.max(50, Math.min(200, Math.round(60000 / avgMs)));
      this.pattern = { ...this.pattern, bpm };
      this.notify();
      return bpm;
    }
    return this.pattern.bpm;
  }

  async togglePlay() {
    if (this.isPlaying) {
      this.stop();
    } else {
      await this.start();
    }
  }

  async start() {
    const ctx = await this.ensureContext();
    if (this.isPlaying) return;
    this.isPlaying = true;
    this.currentStep = 0;
    this.nextNoteTime = ctx.currentTime + 0.04;

    this.schedulerId = window.setInterval(() => this.scheduler(), 25);
    this.notify();
  }

  stop() {
    this.isPlaying = false;
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
    this.currentStep = 0;
    this.notify();
  }

  private scheduler() {
    if (!this.ctx || !this.masterGain || !this.isPlaying) return;
    const lookahead = 0.1;

    while (this.nextNoteTime < this.ctx.currentTime + lookahead) {
      this.scheduleStep(this.currentStep, this.nextNoteTime);
      const sixteenthSec = 60 / Math.max(50, this.pattern.bpm) / 4;
      const isOdd = this.currentStep % 2 === 1;
      const swingOffset = (this.pattern.swing / 100) * sixteenthSec * 0.45;
      this.nextNoteTime += isOdd ? sixteenthSec - swingOffset : sixteenthSec + swingOffset;
      this.currentStep = (this.currentStep + 1) % 16;
      this.notify();
    }
  }

  private scheduleStep(step: number, time: number) {
    if (!this.ctx || !this.masterGain) return;
    const instruments: DrumInstrument[] = ['kick', 'snare', 'hihat', 'clap'];
    for (const inst of instruments) {
      if (!this.pattern.muted[inst] && this.pattern.steps[inst][step]) {
        const vol = (this.pattern.volumes[inst] ?? 80) / 100;
        synthesizeDrumHitOnContext(this.ctx, this.masterGain, inst, time, vol);
      }
    }
    if (this.pattern.metronomeEnabled && step % 4 === 0) {
      triggerMetronomeClick(this.ctx, this.masterGain, time, step === 0);
    }
  }

  /**
   * Bounces N bars of the current drum pattern into a stereo AudioBuffer for Editor / Export.
   */
  async renderPatternToBuffer(bars = 4, sampleRate = 44100): Promise<AudioBuffer> {
    const sixteenthSec = 60 / Math.max(50, this.pattern.bpm) / 4;
    const totalSteps = bars * 16;
    const durationSec = totalSteps * sixteenthSec + 0.5;
    const offline = new OfflineAudioContext(2, Math.ceil(durationSec * sampleRate), sampleRate);
    const bus = offline.createGain();
    bus.gain.value = 0.9;
    bus.connect(offline.destination);

    let time = 0.01;
    const instruments: DrumInstrument[] = ['kick', 'snare', 'hihat', 'clap'];
    for (let s = 0; s < totalSteps; s++) {
      const stepIdx = s % 16;
      for (const inst of instruments) {
        if (!this.pattern.muted[inst] && this.pattern.steps[inst][stepIdx]) {
          const vol = (this.pattern.volumes[inst] ?? 80) / 100;
          synthesizeDrumHitOnContext(offline, bus, inst, time, vol);
        }
      }
      const isOdd = stepIdx % 2 === 1;
      const swingOffset = (this.pattern.swing / 100) * sixteenthSec * 0.45;
      time += isOdd ? sixteenthSec - swingOffset : sixteenthSec + swingOffset;
    }

    return offline.startRendering();
  }
}

export const beatStudioEngine = new BeatStudioEngine();
