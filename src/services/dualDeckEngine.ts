import * as Tone from 'tone';
import { createDefaultMixerState } from '../data/presets';
import type { DeckState, MixerState } from '../types/audio';

interface DeckChannelNodes {
  buffer: AudioBuffer | null;
  source: AudioBufferSourceNode | null;
  eqLow: BiquadFilterNode;
  eqMid: BiquadFilterNode;
  eqHigh: BiquadFilterNode;
  filter: BiquadFilterNode;
  deckGain: GainNode;
  crossfadeGain: GainNode;
  analyser: AnalyserNode;
  startedAtCtxTime: number;
  offsetSec: number;
  playing: boolean;
  pitchShift: Tone.PitchShift | null;
}

export class DualDeckEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterLimiter: DynamicsCompressorNode | null = null;
  private masterAnalyser: AnalyserNode | null = null;
  private mixStreamDest: MediaStreamAudioDestinationNode | null = null;
  private recorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private isRecordingMix = false;

  private decks: Record<'A' | 'B', DeckChannelNodes | null> = { A: null, B: null };
  private state: MixerState = createDefaultMixerState();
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
      this.masterLimiter = this.ctx.createDynamicsCompressor();
      this.masterLimiter.threshold.value = -2;
      this.masterLimiter.ratio.value = 12;
      this.masterAnalyser = this.ctx.createAnalyser();
      this.masterAnalyser.fftSize = 1024;
      this.mixStreamDest = this.ctx.createMediaStreamDestination();

      this.masterGain.connect(this.masterLimiter);
      this.masterLimiter.connect(this.masterAnalyser);
      this.masterAnalyser.connect(this.ctx.destination);
      this.masterLimiter.connect(this.mixStreamDest);

      this.decks.A = this.createDeckNodes(this.ctx);
      this.decks.B = this.createDeckNodes(this.ctx);
      this.applyMixerNodes();
    }

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    return this.ctx;
  }

  private createDeckNodes(ctx: AudioContext): DeckChannelNodes {
    const eqLow = ctx.createBiquadFilter();
    eqLow.type = 'lowshelf';
    eqLow.frequency.value = 250;

    const eqMid = ctx.createBiquadFilter();
    eqMid.type = 'peaking';
    eqMid.frequency.value = 1000;
    eqMid.Q.value = 1.0;

    const eqHigh = ctx.createBiquadFilter();
    eqHigh.type = 'highshelf';
    eqHigh.frequency.value = 3800;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 20000;
    filter.Q.value = 1.0;

    const deckGain = ctx.createGain();
    const crossfadeGain = ctx.createGain();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;

    let pitchShift: Tone.PitchShift | null = null;
    try {
      Tone.setContext(ctx);
      pitchShift = new Tone.PitchShift({ pitch: 0, windowSize: 0.06, wet: 0 });
    } catch {
      pitchShift = null;
    }

    eqLow.connect(eqMid);
    eqMid.connect(eqHigh);
    eqHigh.connect(filter);
    if (pitchShift) {
      try {
        Tone.connect(filter, pitchShift);
        Tone.connect(pitchShift, deckGain);
      } catch {
        filter.connect(deckGain);
      }
    } else {
      filter.connect(deckGain);
    }
    deckGain.connect(crossfadeGain);
    crossfadeGain.connect(analyser);
    analyser.connect(this.masterGain!);

    return {
      buffer: null,
      source: null,
      eqLow,
      eqMid,
      eqHigh,
      filter,
      deckGain,
      crossfadeGain,
      analyser,
      startedAtCtxTime: 0,
      offsetSec: 0,
      playing: false,
      pitchShift,
    };
  }

  getState(): MixerState {
    return {
      ...this.state,
      deckA: {
        ...this.state.deckA,
        currentTime: this.getDeckTime('A'),
      },
      deckB: {
        ...this.state.deckB,
        currentTime: this.getDeckTime('B'),
      },
    };
  }

  getDeckAnalyser(deck: 'A' | 'B'): AnalyserNode | undefined {
    return this.decks[deck]?.analyser;
  }

  getMasterAnalyser(): AnalyserNode | undefined {
    return this.masterAnalyser ?? undefined;
  }

  getDeckTime(deck: 'A' | 'B'): number {
    const ch = this.decks[deck];
    const dState = deck === 'A' ? this.state.deckA : this.state.deckB;
    if (!ch || !ch.buffer) return 0;
    if (!ch.playing || !this.ctx) return ch.offsetSec;
    const rate = this.computePlaybackRate(dState);
    const pos = ch.offsetSec + (this.ctx.currentTime - ch.startedAtCtxTime) * rate;
    return Math.max(0, Math.min(ch.buffer.duration, pos));
  }

  private computePlaybackRate(d: DeckState): number {
    const tempo = Math.max(0.5, Math.min(1.6, d.tempoRate));
    if (d.keyLock) return tempo;
    const pitchMul = Math.pow(2, d.pitchSemitones / 12);
    return Math.max(0.35, Math.min(2.2, tempo * pitchMul));
  }

  async loadTrack(
    deck: 'A' | 'B',
    trackId: string,
    buffer: AudioBuffer,
    bpm = 120
  ): Promise<void> {
    await this.ensureContext();
    const ch = this.decks[deck];
    if (!ch) return;
    this.stopDeckSource(deck);
    ch.buffer = buffer;
    ch.offsetSec = 0;
    ch.playing = false;

    const target = deck === 'A' ? this.state.deckA : this.state.deckB;
    target.trackId = trackId;
    target.duration = buffer.duration;
    target.currentTime = 0;
    target.cuePoint = 0;
    target.playing = false;
    target.bpm = bpm || 120;
    target.tempoRate = 1;
    target.pitchSemitones = 0;
    target.synced = false;

    this.applyMixerNodes();
    this.notify();
  }

  private stopDeckSource(deck: 'A' | 'B') {
    const ch = this.decks[deck];
    if (!ch?.source) return;
    try {
      ch.source.onended = null;
      ch.source.stop();
      ch.source.disconnect();
    } catch {
      // Ignore
    }
    ch.source = null;
  }

  private async startDeckAt(deck: 'A' | 'B', sec: number) {
    const ctx = await this.ensureContext();
    const ch = this.decks[deck];
    const dState = deck === 'A' ? this.state.deckA : this.state.deckB;
    if (!ch?.buffer) return;

    this.stopDeckSource(deck);
    const clamped = Math.max(0, Math.min(ch.buffer.duration - 0.01, sec));
    const src = ctx.createBufferSource();
    src.buffer = ch.buffer;
    src.playbackRate.value = this.computePlaybackRate(dState);
    src.connect(ch.eqLow);

    src.onended = () => {
      if (ch.source === src && ch.playing) {
        ch.playing = false;
        ch.offsetSec = 0;
        ch.source = null;
        dState.playing = false;
        dState.currentTime = 0;
        this.notify();
      }
    };

    src.start(0, clamped);
    ch.source = src;
    ch.offsetSec = clamped;
    ch.startedAtCtxTime = ctx.currentTime;
    ch.playing = true;
    dState.playing = true;
    this.notify();
  }

  async togglePlay(deck: 'A' | 'B') {
    const ch = this.decks[deck];
    const dState = deck === 'A' ? this.state.deckA : this.state.deckB;
    if (!ch?.buffer) return;

    if (ch.playing) {
      ch.offsetSec = this.getDeckTime(deck);
      ch.playing = false;
      dState.playing = false;
      this.stopDeckSource(deck);
      this.notify();
    } else {
      const startAt = ch.offsetSec >= ch.buffer.duration - 0.05 ? 0 : ch.offsetSec;
      await this.startDeckAt(deck, startAt);
    }
  }

  async seekDeck(deck: 'A' | 'B', sec: number) {
    const ch = this.decks[deck];
    if (!ch?.buffer) return;
    const clamped = Math.max(0, Math.min(ch.buffer.duration, sec));
    ch.offsetSec = clamped;
    if (ch.playing) {
      await this.startDeckAt(deck, clamped);
    } else {
      this.notify();
    }
  }

  async setOrJumpCue(deck: 'A' | 'B', mode: 'set' | 'jump') {
    const ch = this.decks[deck];
    const dState = deck === 'A' ? this.state.deckA : this.state.deckB;
    if (!ch?.buffer) return;
    if (mode === 'set') {
      dState.cuePoint = this.getDeckTime(deck);
      this.notify();
    } else {
      ch.offsetSec = dState.cuePoint;
      if (ch.playing) {
        await this.startDeckAt(deck, dState.cuePoint);
      } else {
        await this.startDeckAt(deck, dState.cuePoint);
      }
    }
  }

  scratchDeck(deck: 'A' | 'B', deltaVelocity: number) {
    const ch = this.decks[deck];
    const dState = deck === 'A' ? this.state.deckA : this.state.deckB;
    if (!ch?.source || !this.ctx || !ch.playing) return;
    const baseRate = this.computePlaybackRate(dState);
    const rate = Math.max(0.15, Math.min(2.5, baseRate + deltaVelocity * 1.2));
    ch.source.playbackRate.setTargetAtTime(rate, this.ctx.currentTime, 0.015);
    window.setTimeout(() => {
      if (ch.source && this.ctx && ch.playing) {
        ch.source.playbackRate.setTargetAtTime(baseRate, this.ctx.currentTime, 0.04);
      }
    }, 110);
  }

  /**
   * Synchronizes target deck's tempo and beat phase to the opposite deck's BPM.
   */
  async syncDeck(targetDeck: 'A' | 'B'): Promise<{ ok: boolean; message: string }> {
    const masterDeck = targetDeck === 'A' ? 'B' : 'A';
    const master = masterDeck === 'A' ? this.state.deckA : this.state.deckB;
    const target = targetDeck === 'A' ? this.state.deckA : this.state.deckB;

    if (!master.trackId || !target.trackId) {
      return { ok: false, message: 'Load tracks on both Deck A and Deck B to Beat Sync.' };
    }

    const masterEffectiveBpm = master.bpm * master.tempoRate;
    let ratio = masterEffectiveBpm / Math.max(40, target.bpm);
    // Double/half-time octave safeguard if ratio is far apart
    if (ratio < 0.65) ratio *= 2;
    if (ratio > 1.45) ratio /= 2;
    const clampedRate = Math.max(0.5, Math.min(1.5, Math.round(ratio * 1000) / 1000));

    target.tempoRate = clampedRate;
    target.synced = true;

    // Align phase to nearest beat grid position of master deck
    const beatDur = 60 / Math.max(40, masterEffectiveBpm);
    const masterPhase = this.getDeckTime(masterDeck) % beatDur;
    const targetTime = this.getDeckTime(targetDeck);
    const targetPhase = targetTime % beatDur;
    const phaseDiff = masterPhase - targetPhase;
    const aligned = Math.max(0, Math.min(target.duration - 0.02, targetTime + phaseDiff));

    if (this.decks[targetDeck]?.playing) {
      await this.startDeckAt(targetDeck, aligned);
    } else if (this.decks[targetDeck]) {
      this.decks[targetDeck]!.offsetSec = aligned;
    }

    this.applyMixerNodes();
    this.notify();
    return {
      ok: true,
      message: `Synced Deck ${targetDeck} to ${masterEffectiveBpm.toFixed(1)} BPM (${clampedRate.toFixed(2)}x).`,
    };
  }

  updateDeckParams(deck: 'A' | 'B', patch: Partial<DeckState>) {
    const dState = deck === 'A' ? this.state.deckA : this.state.deckB;
    const ch = this.decks[deck];
    const prevRate = this.computePlaybackRate(dState);
    Object.assign(dState, patch);
    const nextRate = this.computePlaybackRate(dState);

    if (ch?.source && this.ctx && Math.abs(prevRate - nextRate) > 0.001) {
      ch.offsetSec = this.getDeckTime(deck);
      ch.startedAtCtxTime = this.ctx.currentTime;
      ch.source.playbackRate.setTargetAtTime(nextRate, this.ctx.currentTime, 0.02);
    }
    this.applyMixerNodes();
    this.notify();
  }

  setCrossfader(value: number, curve?: 'smooth' | 'sharp') {
    this.state.crossfader = Math.max(-1, Math.min(1, value));
    if (curve) this.state.crossfaderCurve = curve;
    this.applyMixerNodes();
    this.notify();
  }

  /**
   * Executes an automated DJ Transition between Deck A and Deck B.
   */
  async triggerTransition(type: 'crossfade_to_b' | 'crossfade_to_a' | 'echo_slam' | 'filter_sweep') {
    await this.ensureContext();
    const steps = 24;
    const durationMs = type === 'echo_slam' ? 500 : 1800;
    const startCf = this.state.crossfader;
    const targetCf =
      type === 'crossfade_to_b' ? 1 : type === 'crossfade_to_a' ? -1 : startCf < 0 ? 1 : -1;

    if (targetCf > 0 && !this.state.deckB.playing && this.decks.B?.buffer) {
      await this.togglePlay('B');
    } else if (targetCf < 0 && !this.state.deckA.playing && this.decks.A?.buffer) {
      await this.togglePlay('A');
    }

    let i = 0;
    const timer = window.setInterval(() => {
      i++;
      const t = i / steps;
      const cf = startCf + (targetCf - startCf) * t;
      this.setCrossfader(cf);

      if (type === 'filter_sweep') {
        const outgoing = targetCf > 0 ? 'A' : 'B';
        this.updateDeckParams(outgoing, { filterAmount: Math.round(t * 75) });
      }

      if (i >= steps) {
        window.clearInterval(timer);
        if (type === 'filter_sweep') {
          this.updateDeckParams('A', { filterAmount: 0 });
          this.updateDeckParams('B', { filterAmount: 0 });
        }
      }
    }, durationMs / steps);
  }

  private applyMixerNodes() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const cf = this.state.crossfader; // -1..1
    const norm = (cf + 1) / 2; // 0..1
    let gainA = Math.cos(norm * Math.PI * 0.5);
    let gainB = Math.sin(norm * Math.PI * 0.5);

    if (this.state.crossfaderCurve === 'sharp') {
      gainA = cf <= 0.75 ? 1 : Math.max(0, 1 - (cf - 0.75) * 4);
      gainB = cf >= -0.75 ? 1 : Math.max(0, 1 + (cf + 0.75) * 4);
    }

    const applyDeck = (deck: 'A' | 'B', dState: DeckState, cfGain: number) => {
      const ch = this.decks[deck];
      if (!ch) return;
      ch.eqLow.gain.setTargetAtTime(dState.eqLow, now, 0.02);
      ch.eqMid.gain.setTargetAtTime(dState.eqMid, now, 0.02);
      ch.eqHigh.gain.setTargetAtTime(dState.eqHigh, now, 0.02);
      ch.deckGain.gain.setTargetAtTime(dState.volume / 100, now, 0.02);
      ch.crossfadeGain.gain.setTargetAtTime(cfGain, now, 0.02);

      if (Math.abs(dState.filterAmount) <= 2) {
        ch.filter.type = 'lowpass';
        ch.filter.frequency.setTargetAtTime(20000, now, 0.02);
        ch.filter.Q.setTargetAtTime(0.7, now, 0.02);
      } else if (dState.filterAmount < 0) {
        ch.filter.type = 'lowpass';
        const f = 18000 * Math.pow(180 / 18000, Math.abs(dState.filterAmount) / 100);
        ch.filter.frequency.setTargetAtTime(f, now, 0.02);
        ch.filter.Q.setTargetAtTime(3.5, now, 0.02);
      } else {
        ch.filter.type = 'highpass';
        const f = 30 * Math.pow(4000 / 30, dState.filterAmount / 100);
        ch.filter.frequency.setTargetAtTime(f, now, 0.02);
        ch.filter.Q.setTargetAtTime(3.5, now, 0.02);
      }

      if (ch.pitchShift) {
        if (dState.keyLock && Math.abs(dState.pitchSemitones) > 0.05) {
          ch.pitchShift.pitch = dState.pitchSemitones;
          ch.pitchShift.wet.value = 1;
        } else {
          ch.pitchShift.wet.value = 0;
        }
      }
    };

    applyDeck('A', this.state.deckA, gainA);
    applyDeck('B', this.state.deckB, gainB);
  }

  /**
   * Live Mix Recorder: records Deck A + Deck B crossfaded live performance into an audio Blob.
   */
  async startRecordingMix(): Promise<void> {
    await this.ensureContext();
    if (!this.mixStreamDest || this.isRecordingMix) return;
    this.recordedChunks = [];
    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : 'audio/webm';
    this.recorder = new MediaRecorder(this.mixStreamDest.stream, { mimeType });
    this.recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.recordedChunks.push(e.data);
    };
    this.recorder.start(250);
    this.isRecordingMix = true;
    this.notify();
  }

  async stopRecordingMix(): Promise<Blob | null> {
    if (!this.recorder || !this.isRecordingMix) return null;
    return new Promise((resolve) => {
      const rec = this.recorder!;
      rec.onstop = () => {
        const blob = new Blob(this.recordedChunks, { type: rec.mimeType || 'audio/webm' });
        this.isRecordingMix = false;
        this.recorder = null;
        this.notify();
        resolve(blob);
      };
      rec.stop();
    });
  }

  getIsRecordingMix(): boolean {
    return this.isRecordingMix;
  }
}

export const dualDeckEngine = new DualDeckEngine();
