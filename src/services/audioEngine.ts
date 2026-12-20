import * as Tone from 'tone';
import {
  createDefaultBassEffects,
  createDefaultDjEffects,
  createDefaultEqState,
} from '../data/presets';
import {
  EQ_FREQUENCIES,
  type BassEffectsState,
  type DjEffectsState,
  type EqState,
} from '../types/audio';

export interface DspStateSnapshot {
  bassEffects: BassEffectsState;
  djEffects: DjEffectsState;
  eq: EqState;
}

/**
 * Creates a stereo algorithmic impulse response AudioBuffer for realistic DJ Hall/Club Reverb.
 */
export function createReverbImpulseBuffer(
  ctx: BaseAudioContext,
  durationSec = 2.4,
  decay = 2.6
): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(rate * durationSec));
  const impulse = ctx.createBuffer(2, length, rate);

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, decay);
      const white = Math.random() * 2 - 1;
      // Gentle dark damping over time for smooth tail
      lp = lp * 0.35 + white * 0.65;
      data[i] = lp * env;
    }
  }
  return impulse;
}

/**
 * Creates a WaveShaper curve for warm overdrive / distortion.
 */
export function createDistortionCurve(amount = 50): Float32Array<ArrayBuffer> {
  const k = Math.max(0, amount) * 2.2;
  const n = 2048;
  const buffer = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buffer);
  const deg = Math.PI / 180;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    if (k <= 0.01) {
      curve[i] = x;
    } else {
      curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
    }
  }
  return curve;
}

/**
 * Returns a reversed clone of an AudioBuffer (for real Reverse Audio FX & Export).
 */
export function reverseAudioBuffer(ctx: BaseAudioContext, src: AudioBuffer): AudioBuffer {
  const out = ctx.createBuffer(src.numberOfChannels, src.length, src.sampleRate);
  for (let ch = 0; ch < src.numberOfChannels; ch++) {
    const inData = src.getChannelData(ch);
    const outData = out.getChannelData(ch);
    for (let i = 0, j = inData.length - 1; i < inData.length; i++, j--) {
      outData[i] = inData[j];
    }
  }
  return out;
}

/**
 * Granular overlap-add pitch shifter for deterministic offline rendering (matches Pitch Shift semitones).
 */
export function pitchShiftAudioBufferOffline(
  ctx: BaseAudioContext,
  src: AudioBuffer,
  semitones: number
): AudioBuffer {
  if (Math.abs(semitones) < 0.05) return src;
  const ratio = Math.pow(2, semitones / 12);
  const out = ctx.createBuffer(src.numberOfChannels, src.length, src.sampleRate);
  const grainSize = 2048;
  const hopOut = 512;
  const hopIn = hopOut / ratio;

  const hann = new Float32Array(grainSize);
  for (let i = 0; i < grainSize; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (grainSize - 1)));
  }

  for (let ch = 0; ch < src.numberOfChannels; ch++) {
    const inData = src.getChannelData(ch);
    const outData = out.getChannelData(ch);
    const norm = new Float32Array(src.length);

    for (let outPos = 0; outPos < src.length; outPos += hopOut) {
      const grainBase = Math.floor(outPos);
      // Center each Hann grain so output duration stays locked while pitch shifts
      const readCenter = grainBase + grainSize / 2;
      for (let i = 0; i < grainSize; i++) {
        const writeIdx = grainBase + i;
        if (writeIdx >= src.length) break;
        const readIdxFloat = readCenter + (i - grainSize / 2) * ratio;
        const idx0 = Math.floor(readIdxFloat);
        if (idx0 >= 0 && idx0 + 1 < src.length) {
          const frac = readIdxFloat - idx0;
          const sample = inData[idx0] * (1 - frac) + inData[idx0 + 1] * frac;
          const w = hann[i];
          outData[writeIdx] += sample * w;
          norm[writeIdx] += w;
        }
      }
    }

    for (let i = 0; i < src.length; i++) {
      outData[i] = norm[i] > 0.001 ? outData[i] / norm[i] : inData[i];
    }
  }
  return out;
}

/**
 * Reusable DSP Node Graph for both Live AudioContext and OfflineAudioContext.
 */
export interface DspGraphHandle {
  input: GainNode;
  output: GainNode;
  analyser?: AnalyserNode;
  applyState: (state: DspStateSnapshot, immediate?: boolean) => void;
  triggerBeatDrop: () => void;
  dispose: () => void;
}

export async function createDspGraph(
  ctx: BaseAudioContext,
  initialState: DspStateSnapshot,
  options?: { isLive?: boolean; useTonePitchShift?: boolean }
): Promise<DspGraphHandle> {
  const isLive = Boolean(options?.isLive);
  const input = ctx.createGain();
  const output = ctx.createGain();

  // Attempt to register AudioWorklet processor
  let workletNode: AudioWorkletNode | null = null;
  try {
    if ('audioWorklet' in ctx && ctx.audioWorklet) {
      await ctx.audioWorklet.addModule('/worklets/dj-dsp-processor.js');
      workletNode = new AudioWorkletNode(ctx, 'mohit-dj-dsp', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      });
    }
  } catch {
    // Graceful fallback if running in test/node or restricted environment
    workletNode = null;
  }

  // --- Bass Engine Nodes ---
  const subGuardHp = ctx.createBiquadFilter();
  subGuardHp.type = 'highpass';
  subGuardHp.frequency.value = 24;

  const deepBassShelf = ctx.createBiquadFilter();
  deepBassShelf.type = 'lowshelf';
  deepBassShelf.frequency.value = 56;

  const subBassPeak = ctx.createBiquadFilter();
  subBassPeak.type = 'peaking';
  subBassPeak.frequency.value = 42;
  subBassPeak.Q.value = 1.6;

  const heavyBassPeak = ctx.createBiquadFilter();
  heavyBassPeak.type = 'peaking';
  heavyBassPeak.frequency.value = 84;
  heavyBassPeak.Q.value = 1.1;

  const punchyBassPeak = ctx.createBiquadFilter();
  punchyBassPeak.type = 'peaking';
  punchyBassPeak.frequency.value = 112;
  punchyBassPeak.Q.value = 1.5;

  const clubBassPeak = ctx.createBiquadFilter();
  clubBassPeak.type = 'peaking';
  clubBassPeak.frequency.value = 66;
  clubBassPeak.Q.value = 1.2;

  const bassClarityDip = ctx.createBiquadFilter();
  bassClarityDip.type = 'peaking';
  bassClarityDip.frequency.value = 240;
  bassClarityDip.Q.value = 1.2;

  const bassComp = ctx.createDynamicsCompressor();
  bassComp.threshold.value = -14;
  bassComp.knee.value = 12;
  bassComp.ratio.value = 2.5;
  bassComp.attack.value = 0.012;
  bassComp.release.value = 0.16;

  // --- 10-Band EQ + Tone Macros ---
  const eqFilters: BiquadFilterNode[] = EQ_FREQUENCIES.map((freq, idx) => {
    const f = ctx.createBiquadFilter();
    f.type = idx === 0 ? 'lowshelf' : idx === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
    f.frequency.value = freq;
    f.Q.value = 1.35;
    return f;
  });

  // --- DJ Sweep Filter + Drop Filter ---
  const djFilter = ctx.createBiquadFilter();
  djFilter.type = 'lowpass';
  djFilter.frequency.value = 20000;
  djFilter.Q.value = 0.7;

  const dropFilter = ctx.createBiquadFilter();
  dropFilter.type = 'highpass';
  dropFilter.frequency.value = 18;
  dropFilter.Q.value = 0.8;

  // --- Distortion ---
  const distDry = ctx.createGain();
  const distWet = ctx.createGain();
  const distShaper = ctx.createWaveShaper();
  distShaper.oversample = '2x';
  distShaper.curve = createDistortionCurve(0);

  // --- Chorus ---
  const chorusDry = ctx.createGain();
  const chorusWet = ctx.createGain();
  const chorusDelayL = ctx.createDelay(0.1);
  const chorusDelayR = ctx.createDelay(0.1);
  chorusDelayL.delayTime.value = 0.018;
  chorusDelayR.delayTime.value = 0.025;
  const chorusLfo = ctx.createOscillator();
  chorusLfo.frequency.value = 1.1;
  const chorusLfoGain = ctx.createGain();
  chorusLfoGain.gain.value = 0.004;
  chorusLfo.connect(chorusLfoGain);
  chorusLfoGain.connect(chorusDelayL.delayTime);
  chorusLfoGain.connect(chorusDelayR.delayTime);
  chorusLfo.start();

  // --- Flanger ---
  const flangerDry = ctx.createGain();
  const flangerWet = ctx.createGain();
  const flangerDelay = ctx.createDelay(0.05);
  flangerDelay.delayTime.value = 0.004;
  const flangerFeedback = ctx.createGain();
  flangerFeedback.gain.value = 0.55;
  const flangerLfo = ctx.createOscillator();
  flangerLfo.frequency.value = 0.35;
  const flangerLfoGain = ctx.createGain();
  flangerLfoGain.gain.value = 0.0025;
  flangerLfo.connect(flangerLfoGain);
  flangerLfoGain.connect(flangerDelay.delayTime);
  flangerLfo.start();

  // --- Echo (warm tape feedback delay) ---
  const echoDry = ctx.createGain();
  const echoWet = ctx.createGain();
  const echoDelay = ctx.createDelay(2.0);
  echoDelay.delayTime.value = 0.38;
  const echoFeedback = ctx.createGain();
  echoFeedback.gain.value = 0.45;
  const echoTone = ctx.createBiquadFilter();
  echoTone.type = 'lowpass';
  echoTone.frequency.value = 2500;

  // --- Delay (crisp ping-pong) ---
  const delayDry = ctx.createGain();
  const delayWet = ctx.createGain();
  const delayNode = ctx.createDelay(2.0);
  delayNode.delayTime.value = 0.25;
  const delayFeedback = ctx.createGain();
  delayFeedback.gain.value = 0.38;

  // --- Reverb (ConvolverNode) ---
  const reverbDry = ctx.createGain();
  const reverbWet = ctx.createGain();
  const reverbConv = ctx.createConvolver();
  reverbConv.buffer = createReverbImpulseBuffer(ctx, 2.4, 2.6);
  let lastReverbDuration = 2.4;

  // --- Optional Live Tone.js PitchShift ---
  let tonePitchShift: Tone.PitchShift | null = null;
  const prePitchBus = ctx.createGain();
  const postPitchBus = ctx.createGain();
  if (isLive && options?.useTonePitchShift !== false) {
    try {
      Tone.setContext(ctx as AudioContext);
      tonePitchShift = new Tone.PitchShift({
        pitch: 0,
        windowSize: 0.08,
        delayTime: 0,
        feedback: 0,
        wet: 0,
      });
    } catch {
      tonePitchShift = null;
    }
  }

  // --- Master Balance, Volume & Limiter ---
  const panner = ctx.createStereoPanner();
  const masterGain = ctx.createGain();
  const masterLimiter = ctx.createDynamicsCompressor();
  masterLimiter.threshold.value = -2.5;
  masterLimiter.knee.value = 4;
  masterLimiter.ratio.value = 16;
  masterLimiter.attack.value = 0.002;
  masterLimiter.release.value = 0.08;

  const analyser = isLive ? ctx.createAnalyser() : undefined;
  if (analyser) {
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.78;
  }

  // Wire serial Bass + EQ + Filter stage
  input.connect(subGuardHp);
  subGuardHp.connect(deepBassShelf);
  deepBassShelf.connect(subBassPeak);
  subBassPeak.connect(heavyBassPeak);
  heavyBassPeak.connect(punchyBassPeak);
  punchyBassPeak.connect(clubBassPeak);
  clubBassPeak.connect(bassClarityDip);
  bassClarityDip.connect(bassComp);

  let eqChainTail: AudioNode = bassComp;
  for (const band of eqFilters) {
    eqChainTail.connect(band);
    eqChainTail = band;
  }
  eqChainTail.connect(djFilter);
  djFilter.connect(dropFilter);

  // Wire Distortion parallel stage
  const postDist = ctx.createGain();
  dropFilter.connect(distDry);
  distDry.connect(postDist);
  dropFilter.connect(distShaper);
  distShaper.connect(distWet);
  distWet.connect(postDist);

  // Wire Tone PitchShift stage (or direct bypass)
  postDist.connect(prePitchBus);
  if (tonePitchShift) {
    try {
      Tone.connect(prePitchBus, tonePitchShift);
      Tone.connect(tonePitchShift, postPitchBus);
    } catch {
      prePitchBus.connect(postPitchBus);
    }
  } else {
    prePitchBus.connect(postPitchBus);
  }

  // Wire Chorus stage
  const postChorus = ctx.createGain();
  postPitchBus.connect(chorusDry);
  chorusDry.connect(postChorus);
  postPitchBus.connect(chorusDelayL);
  postPitchBus.connect(chorusDelayR);
  chorusDelayL.connect(chorusWet);
  chorusDelayR.connect(chorusWet);
  chorusWet.connect(postChorus);

  // Wire Flanger stage
  const postFlanger = ctx.createGain();
  postChorus.connect(flangerDry);
  flangerDry.connect(postFlanger);
  postChorus.connect(flangerDelay);
  flangerDelay.connect(flangerFeedback);
  flangerFeedback.connect(flangerDelay);
  flangerDelay.connect(flangerWet);
  flangerWet.connect(postFlanger);

  // Wire Delay stage
  const postDelay = ctx.createGain();
  postFlanger.connect(delayDry);
  delayDry.connect(postDelay);
  postFlanger.connect(delayNode);
  delayNode.connect(delayFeedback);
  delayFeedback.connect(delayNode);
  delayNode.connect(delayWet);
  delayWet.connect(postDelay);

  // Wire Echo stage
  const postEcho = ctx.createGain();
  postDelay.connect(echoDry);
  echoDry.connect(postEcho);
  postDelay.connect(echoDelay);
  echoDelay.connect(echoTone);
  echoTone.connect(echoFeedback);
  echoFeedback.connect(echoDelay);
  echoTone.connect(echoWet);
  echoWet.connect(postEcho);

  // Wire Reverb stage
  const postReverb = ctx.createGain();
  postEcho.connect(reverbDry);
  reverbDry.connect(postReverb);
  postEcho.connect(reverbConv);
  reverbConv.connect(reverbWet);
  reverbWet.connect(postReverb);

  // Wire AudioWorklet (Subharmonic + Warm Drive + Stereo Width + 3D Bass + Limiter)
  let tailNode: AudioNode = postReverb;
  if (workletNode) {
    postReverb.connect(workletNode);
    tailNode = workletNode;
  }

  tailNode.connect(panner);
  panner.connect(masterGain);
  masterGain.connect(masterLimiter);
  if (analyser) {
    masterLimiter.connect(analyser);
    analyser.connect(output);
  } else {
    masterLimiter.connect(output);
  }

  const setParam = (param: AudioParam, value: number, immediate = false) => {
    const now = ctx.currentTime;
    if (immediate || !isLive) {
      param.setValueAtTime(value, now);
    } else {
      param.setTargetAtTime(value, now, 0.025);
    }
  };

  const applyState = (state: DspStateSnapshot, immediate = false) => {
    const { bassEffects: b, djEffects: d, eq } = state;

    // Combine all 8 Bass modes cleanly
    const deepInt = b.deepBass.enabled ? b.deepBass.intensity / 100 : 0;
    const heavyInt = b.heavyBass.enabled ? b.heavyBass.intensity / 100 : 0;
    const ultraInt = b.ultraBass.enabled ? b.ultraBass.intensity / 100 : 0;
    const subInt = b.subwooferBass.enabled ? b.subwooferBass.intensity / 100 : 0;
    const punchInt = b.punchyBass.enabled ? b.punchyBass.intensity / 100 : 0;
    const clubInt = b.clubBass.enabled ? b.clubBass.intensity / 100 : 0;
    const cineInt = b.cinematicBass.enabled ? b.cinematicBass.intensity / 100 : 0;
    const b3dInt = b.bass3d.enabled ? b.bass3d.intensity / 100 : 0;
    const dropFxInt = d.beatDrop.enabled ? d.beatDrop.intensity / 100 : 0;

    // Soft-sum gains with protective curve so enabling multiple bass effects feels rich, not muddy
    const deepGain = Math.min(13, deepInt * 8.5 + cineInt * 5.5 + ultraInt * 4.5);
    const subGain = Math.min(13, subInt * 10.5 + ultraInt * 5 + dropFxInt * 6);
    const heavyGain = Math.min(11, heavyInt * 8.5 + dropFxInt * 3.5);
    const punchGain = Math.min(10, punchInt * 8.5 + clubInt * 3.5);
    const clubGain = Math.min(10, clubInt * 8.2);
    const mudTrim = -Math.min(3.5, (deepInt + heavyInt + clubInt) * 0.9);

    setParam(deepBassShelf.gain, deepGain, immediate);
    setParam(subBassPeak.gain, subGain, immediate);
    setParam(heavyBassPeak.gain, heavyGain, immediate);
    setParam(punchyBassPeak.gain, punchGain, immediate);
    setParam(clubBassPeak.gain, clubGain, immediate);
    setParam(bassClarityDip.gain, mudTrim, immediate);

    const compThresh = -12 - Math.min(14, (heavyInt + punchInt + clubInt) * 4.5);
    const compRatio = 2.2 + Math.min(6, (punchInt + clubInt + subInt) * 1.8);
    setParam(bassComp.threshold, compThresh, immediate);
    setParam(bassComp.ratio, compRatio, immediate);

    // 10-band EQ + Bass/Mid/Treble Macros
    for (let i = 0; i < eqFilters.length; i++) {
      const freq = EQ_FREQUENCIES[i];
      let macro = 0;
      if (freq <= 125) macro = eq.bassMacro * (freq === 125 ? 0.65 : 1);
      else if (freq >= 250 && freq <= 2000) macro = eq.midMacro;
      else if (freq >= 4000) macro = eq.trebleMacro * (freq === 4000 ? 0.65 : 1);
      const totalDb = Math.max(-16, Math.min(16, (eq.bands[i] ?? 0) + macro));
      setParam(eqFilters[i].gain, totalDb, immediate);
    }

    // DJ Filter (-100 LPF .. 0 flat .. +100 HPF)
    if (d.filter.enabled && Math.abs(d.filter.param ?? 0) > 2) {
      const amt = d.filter.param ?? 0;
      const res = 1 + (d.filter.intensity / 100) * 7.5;
      if (amt < 0) {
        djFilter.type = 'lowpass';
        // Exponential sweep 18kHz -> 170Hz
        const norm = Math.abs(amt) / 100;
        const hz = 18000 * Math.pow(170 / 18000, norm);
        setParam(djFilter.frequency, hz, immediate);
        setParam(djFilter.Q, res, immediate);
      } else {
        djFilter.type = 'highpass';
        const norm = amt / 100;
        const hz = 24 * Math.pow(4200 / 24, norm);
        setParam(djFilter.frequency, hz, immediate);
        setParam(djFilter.Q, res, immediate);
      }
    } else {
      djFilter.type = 'lowpass';
      setParam(djFilter.frequency, 20000, immediate);
      setParam(djFilter.Q, 0.7, immediate);
    }

    // Distortion
    const distAmt = d.distortion.enabled ? d.distortion.intensity / 100 : 0;
    distShaper.curve = createDistortionCurve(distAmt * (d.distortion.param ?? 55));
    setParam(distDry.gain, 1 - distAmt * 0.45, immediate);
    setParam(distWet.gain, distAmt * 0.75, immediate);

    // Pitch Shift (Tone.js)
    if (tonePitchShift) {
      const psEnabled = d.pitchShift.enabled;
      const semitones = psEnabled ? (d.pitchShift.param ?? 0) : 0;
      const psWet = psEnabled && Math.abs(semitones) > 0.05 ? d.pitchShift.intensity / 100 : 0;
      tonePitchShift.pitch = semitones;
      tonePitchShift.wet.value = psWet;
    }

    // Chorus
    const chorusInt = d.chorus.enabled ? d.chorus.intensity / 100 : 0;
    setParam(chorusDry.gain, 1, immediate);
    setParam(chorusWet.gain, chorusInt * 0.55, immediate);
    setParam(chorusLfoGain.gain, 0.002 + chorusInt * 0.004, immediate);

    // Flanger
    const flangerInt = d.flanger.enabled ? d.flanger.intensity / 100 : 0;
    setParam(flangerDry.gain, 1, immediate);
    setParam(flangerWet.gain, flangerInt * 0.65, immediate);
    setParam(flangerFeedback.gain, flangerInt * 0.68, immediate);
    setParam(flangerLfo.frequency, d.flanger.param ?? 0.35, immediate);

    // Delay
    const delayInt = d.delay.enabled ? d.delay.intensity / 100 : 0;
    setParam(delayDry.gain, 1, immediate);
    setParam(delayWet.gain, delayInt * 0.65, immediate);
    setParam(delayFeedback.gain, delayInt * 0.52, immediate);
    setParam(delayNode.delayTime, Math.max(0.04, Math.min(1.5, (d.delay.param ?? 250) / 1000)), immediate);

    // Echo
    const echoInt = d.echo.enabled ? d.echo.intensity / 100 : 0;
    setParam(echoDry.gain, 1, immediate);
    setParam(echoWet.gain, echoInt * 0.72, immediate);
    setParam(echoFeedback.gain, Math.min(0.75, 0.2 + echoInt * 0.52), immediate);
    setParam(echoDelay.delayTime, Math.max(0.08, Math.min(1.8, (d.echo.param ?? 380) / 1000)), immediate);

    // Reverb
    const revInt = d.reverb.enabled ? d.reverb.intensity / 100 : 0;
    const desiredDur = Math.max(0.8, Math.min(4.5, d.reverb.param ?? 2.4));
    if (Math.abs(desiredDur - lastReverbDuration) > 0.35) {
      reverbConv.buffer = createReverbImpulseBuffer(ctx, desiredDur, 2.4);
      lastReverbDuration = desiredDur;
    }
    setParam(reverbDry.gain, 1 - revInt * 0.25, immediate);
    setParam(reverbWet.gain, revInt * 0.85, immediate);

    // AudioWorklet Parameters
    if (workletNode) {
      const subHarmonic = Math.min(0.75, ultraInt * 0.52 + subInt * 0.28 + dropFxInt * 0.3);
      const warmDrive = Math.min(0.95, heavyInt * 0.45 + ultraInt * 0.35 + clubInt * 0.25);
      const width =
        1 +
        (d.stereoWidening.enabled ? (d.stereoWidening.intensity / 100) * 1.25 : 0) +
        cineInt * 0.35;
      const bass3d = Math.min(1, b3dInt + cineInt * 0.35);

      const pSub = workletNode.parameters.get('subharmonicMix');
      const pDrive = workletNode.parameters.get('warmDrive');
      const pWidth = workletNode.parameters.get('stereoWidth');
      const p3d = workletNode.parameters.get('bass3dAmount');
      if (pSub) setParam(pSub, subHarmonic, immediate);
      if (pDrive) setParam(pDrive, warmDrive, immediate);
      if (pWidth) setParam(pWidth, width, immediate);
      if (p3d) setParam(p3d, bass3d, immediate);
    }

    // Balance & Master Volume
    setParam(panner.pan, Math.max(-1, Math.min(1, eq.balance)), immediate);
    setParam(masterGain.gain, Math.max(0, Math.min(1.6, eq.masterVolume / 100)), immediate);
  };

  const triggerBeatDrop = () => {
    if (!isLive) return;
    const now = ctx.currentTime;
    // 1. Tension HPF sweep up over 0.8s
    dropFilter.frequency.cancelScheduledValues(now);
    dropFilter.frequency.setValueAtTime(24, now);
    dropFilter.frequency.exponentialRampToValueAtTime(1600, now + 0.78);
    // 2. Dramatic pre-drop silence gap (120ms)
    masterGain.gain.cancelScheduledValues(now);
    const prevGain = masterGain.gain.value || 1;
    masterGain.gain.setValueAtTime(prevGain, now + 0.72);
    masterGain.gain.linearRampToValueAtTime(0.05, now + 0.82);
    // 3. Slam back at 0.94s with massive sub drop oscillator boom
    dropFilter.frequency.setValueAtTime(18, now + 0.92);
    masterGain.gain.setValueAtTime(Math.min(1.5, prevGain * 1.18), now + 0.93);
    masterGain.gain.linearRampToValueAtTime(prevGain, now + 2.2);

    // Synthesize 808 Sub Impact hit right on drop
    const osc = ctx.createOscillator();
    const boomGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, now + 0.93);
    osc.frequency.exponentialRampToValueAtTime(34, now + 1.55);
    boomGain.gain.setValueAtTime(0.001, now);
    boomGain.gain.setValueAtTime(0.85, now + 0.93);
    boomGain.gain.exponentialRampToValueAtTime(0.001, now + 2.1);
    osc.connect(boomGain);
    boomGain.connect(masterLimiter);
    osc.start(now + 0.92);
    osc.stop(now + 2.15);
  };

  applyState(initialState, true);

  return {
    input,
    output,
    analyser,
    applyState,
    triggerBeatDrop,
    dispose: () => {
      try {
        chorusLfo.stop();
        flangerLfo.stop();
        tonePitchShift?.dispose();
        workletNode?.disconnect();
      } catch {
        // Ignore teardown issues
      }
    },
  };
}

/**
 * Primary Live Player + Real-Time DSP Controller for MOHIT DJ STUDIO.
 */
export class MasterAudioEngine {
  private ctx: AudioContext | null = null;
  private graph: DspGraphHandle | null = null;
  private sourceNode: AudioBufferSourceNode | null = null;
  private activeBuffer: AudioBuffer | null = null;
  private reversedBuffer: AudioBuffer | null = null;
  private isPlaying = false;
  private startedAtCtxTime = 0;
  private offsetSec = 0;
  private playbackRate = 1;
  private isReversed = false;
  private scratchTimer: number | null = null;
  private scratchBurstPhase = 0;

  private state: DspStateSnapshot = {
    bassEffects: createDefaultBassEffects(),
    djEffects: createDefaultDjEffects(),
    eq: createDefaultEqState(),
  };

  private onStateCallbacks = new Set<() => void>();
  private onEndedCallbacks = new Set<() => void>();

  async ensureContext(): Promise<AudioContext> {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
      this.graph = await createDspGraph(this.ctx, this.state, {
        isLive: true,
        useTonePitchShift: true,
      });
      this.graph.output.connect(this.ctx.destination);
      this.ctx.onstatechange = () => this.notify();
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    return this.ctx;
  }

  getContextState(): AudioContextState | 'uninitialized' {
    return this.ctx ? this.ctx.state : 'uninitialized';
  }

  getSampleRate(): number {
    return this.ctx?.sampleRate || 44100;
  }

  getAnalyser(): AnalyserNode | undefined {
    return this.graph?.analyser;
  }

  subscribe(cb: () => void): () => void {
    this.onStateCallbacks.add(cb);
    return () => this.onStateCallbacks.delete(cb);
  }

  onTrackEnded(cb: () => void): () => void {
    this.onEndedCallbacks.add(cb);
    return () => this.onEndedCallbacks.delete(cb);
  }

  private notify() {
    this.onStateCallbacks.forEach((cb) => cb());
  }

  async loadBuffer(buffer: AudioBuffer, autoPlay = false): Promise<void> {
    await this.ensureContext();
    this.stopSourceOnly();
    this.activeBuffer = buffer;
    this.reversedBuffer = null;
    this.offsetSec = 0;
    this.isPlaying = false;
    if (autoPlay) {
      await this.play();
    }
    this.notify();
  }

  getDuration(): number {
    return this.activeBuffer?.duration ?? 0;
  }

  getPlaying(): boolean {
    return this.isPlaying;
  }

  getCurrentTime(): number {
    if (!this.activeBuffer) return 0;
    if (!this.isPlaying || !this.ctx) return this.offsetSec;
    const elapsed = (this.ctx.currentTime - this.startedAtCtxTime) * this.playbackRate;
    const pos = this.offsetSec + elapsed;
    return Math.max(0, Math.min(this.activeBuffer.duration, pos));
  }

  private computeEffectiveRate(dj: DjEffectsState): number {
    if (dj.slowMotion.enabled) {
      const pct = dj.slowMotion.param ?? 82;
      return Math.max(0.45, Math.min(0.98, pct / 100));
    }
    return 1;
  }

  async updateDspState(next: DspStateSnapshot): Promise<void> {
    const prevReversed = this.isReversed;
    const nextReversed = Boolean(next.djEffects.reverseAudio.enabled);
    const nextRate = this.computeEffectiveRate(next.djEffects);
    const prevRate = this.playbackRate;
    const prevScratch = this.state.djEffects.djScratch.enabled;
    const nextScratch = next.djEffects.djScratch.enabled;

    // Capture current playhead before updating playbackRate or reversal
    const currentPos = this.getCurrentTime();
    this.state = next;
    this.playbackRate = nextRate;

    if (this.graph) {
      this.graph.applyState(next);
    }

    if (this.sourceNode && this.ctx && Math.abs(nextRate - prevRate) > 0.002) {
      this.offsetSec = currentPos;
      this.startedAtCtxTime = this.ctx.currentTime;
      this.sourceNode.playbackRate.setTargetAtTime(nextRate, this.ctx.currentTime, 0.03);
    }

    // Handle Reverse Audio live toggle cleanly
    if (prevReversed !== nextReversed && this.activeBuffer) {
      this.isReversed = nextReversed;
      const flippedPos = Math.max(0, this.activeBuffer.duration - currentPos);
      this.offsetSec = flippedPos;
      if (this.isPlaying) {
        await this.startFromOffset(flippedPos);
      }
    } else {
      this.isReversed = nextReversed;
    }

    // Handle Auto DJ Scratch modulation loop
    if (nextScratch && !prevScratch) {
      this.startAutoScratchLoop();
    } else if (!nextScratch && prevScratch) {
      this.stopAutoScratchLoop();
    }

    this.notify();
  }

  private startAutoScratchLoop() {
    this.stopAutoScratchLoop();
    this.scratchBurstPhase = 0;
    this.scratchTimer = window.setInterval(() => {
      if (!this.isPlaying || !this.sourceNode || !this.ctx || !this.state.djEffects.djScratch.enabled) {
        return;
      }
      const intensity = this.state.djEffects.djScratch.intensity / 100;
      const now = this.ctx.currentTime;
      const step = this.scratchBurstPhase % 6;
      // Rhythmic baby-scratch pitch flutter + micro-gate feel
      const rateTarget =
        step === 0
          ? this.playbackRate * (1 + 0.55 * intensity)
          : step === 1
            ? Math.max(0.25, this.playbackRate * (1 - 0.65 * intensity))
            : step === 2
              ? this.playbackRate * (1 + 0.35 * intensity)
              : this.playbackRate;
      this.sourceNode.playbackRate.setTargetAtTime(rateTarget, now, 0.02);
      this.scratchBurstPhase++;
    }, 110);
  }

  private stopAutoScratchLoop() {
    if (this.scratchTimer !== null) {
      window.clearInterval(this.scratchTimer);
      this.scratchTimer = null;
    }
    if (this.sourceNode && this.ctx) {
      this.sourceNode.playbackRate.setTargetAtTime(this.playbackRate, this.ctx.currentTime, 0.03);
    }
  }

  triggerManualScratch(velocity: number) {
    if (!this.sourceNode || !this.ctx || !this.isPlaying) return;
    const clamped = Math.max(-1, Math.min(1, velocity));
    const rate = Math.max(0.15, Math.min(2.4, this.playbackRate + clamped * 1.1));
    const now = this.ctx.currentTime;
    this.sourceNode.playbackRate.setTargetAtTime(rate, now, 0.015);
    window.setTimeout(() => {
      if (this.sourceNode && this.ctx && !this.state.djEffects.djScratch.enabled) {
        this.sourceNode.playbackRate.setTargetAtTime(this.playbackRate, this.ctx.currentTime, 0.04);
      }
    }, 140);
  }

  triggerBeatDrop() {
    this.graph?.triggerBeatDrop();
  }

  private stopSourceOnly() {
    if (this.sourceNode) {
      try {
        this.sourceNode.onended = null;
        this.sourceNode.stop();
        this.sourceNode.disconnect();
      } catch {
        // Ignore stopped node
      }
      this.sourceNode = null;
    }
  }

  private async startFromOffset(sec: number) {
    const ctx = await this.ensureContext();
    if (!this.activeBuffer || !this.graph) return;

    this.stopSourceOnly();

    let bufToPlay = this.activeBuffer;
    if (this.isReversed) {
      if (!this.reversedBuffer) {
        this.reversedBuffer = reverseAudioBuffer(ctx, this.activeBuffer);
      }
      bufToPlay = this.reversedBuffer;
    }

    const clamped = Math.max(0, Math.min(bufToPlay.duration - 0.01, sec));
    const src = ctx.createBufferSource();
    src.buffer = bufToPlay;
    src.playbackRate.value = this.playbackRate;
    src.connect(this.graph.input);

    src.onended = () => {
      // Only fire natural end if still matching active sourceNode
      if (this.sourceNode === src && this.isPlaying) {
        this.isPlaying = false;
        this.offsetSec = 0;
        this.sourceNode = null;
        this.notify();
        this.onEndedCallbacks.forEach((cb) => cb());
      }
    };

    src.start(0, clamped);
    this.sourceNode = src;
    this.offsetSec = clamped;
    this.startedAtCtxTime = ctx.currentTime;
    this.isPlaying = true;
    this.notify();
  }

  async play(): Promise<void> {
    if (!this.activeBuffer) return;
    if (this.isPlaying) return;
    if (this.offsetSec >= this.activeBuffer.duration - 0.05) {
      this.offsetSec = 0;
    }
    await this.startFromOffset(this.offsetSec);
  }

  pause(): void {
    if (!this.isPlaying) return;
    this.offsetSec = this.getCurrentTime();
    this.isPlaying = false;
    this.stopSourceOnly();
    this.notify();
  }

  async togglePlay(): Promise<void> {
    if (this.isPlaying) {
      this.pause();
    } else {
      await this.play();
    }
  }

  async seek(seconds: number): Promise<void> {
    if (!this.activeBuffer) return;
    const clamped = Math.max(0, Math.min(this.activeBuffer.duration, seconds));
    this.offsetSec = clamped;
    if (this.isPlaying) {
      await this.startFromOffset(clamped);
    } else {
      this.notify();
    }
  }
}

export const masterAudioEngine = new MasterAudioEngine();

/**
 * Deterministic Offline DSP Renderer so exported WAV / MP3 / MP4 sounds identical to live monitoring.
 */
export async function renderProcessedAudioOffline(
  sourceBuffer: AudioBuffer,
  dspState: DspStateSnapshot,
  targetSampleRate = 44100
): Promise<AudioBuffer> {
  const { djEffects } = dspState;

  // 1. Apply Reverse Audio if enabled
  let workingBuffer = sourceBuffer;
  const tempCtx = new OfflineAudioContext(
    2,
    Math.max(1, Math.floor(sourceBuffer.duration * targetSampleRate)),
    targetSampleRate
  );

  if (djEffects.reverseAudio.enabled) {
    workingBuffer = reverseAudioBuffer(tempCtx, workingBuffer);
  }

  // 2. Apply Pitch Shift offline if enabled
  if (djEffects.pitchShift.enabled && Math.abs(djEffects.pitchShift.param ?? 0) > 0.05) {
    const semitones = (djEffects.pitchShift.param ?? 0) * (djEffects.pitchShift.intensity / 100);
    workingBuffer = pitchShiftAudioBufferOffline(tempCtx, workingBuffer, semitones);
  }

  // 3. Calculate duration accounting for Slow Motion speed + Reverb/Echo tail
  const rate = djEffects.slowMotion.enabled
    ? Math.max(0.45, Math.min(0.98, (djEffects.slowMotion.param ?? 82) / 100))
    : 1;
  const tailSeconds = djEffects.reverb.enabled || djEffects.echo.enabled ? 1.5 : 0.1;
  const totalOutSec = workingBuffer.duration / rate + tailSeconds;
  const totalFrames = Math.max(1, Math.ceil(totalOutSec * targetSampleRate));

  const offlineCtx = new OfflineAudioContext(2, totalFrames, targetSampleRate);
  const graph = await createDspGraph(offlineCtx, dspState, {
    isLive: false,
    useTonePitchShift: false,
  });

  const src = offlineCtx.createBufferSource();
  src.buffer = workingBuffer;
  src.playbackRate.value = rate;
  src.connect(graph.input);
  graph.output.connect(offlineCtx.destination);
  src.start(0);

  const rendered = await offlineCtx.startRendering();
  graph.dispose();
  return rendered;
}
