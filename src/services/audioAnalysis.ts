import { parseBlob } from 'music-metadata';
import {
  AUTO_DJ_MODE_META,
  createDefaultBassEffects,
  createDefaultDjEffects,
  createDefaultEqState,
} from '../data/presets';
import type {
  AudioSpectralAnalysis,
  AutoDjModeId,
  AutoDjRecommendation,
  BassEffectsState,
  DjEffectsState,
  EqState,
  TrackMetadata,
} from '../types/audio';

/**
 * Generates normalized peak values [0..1] across bucketCount slices for fast Canvas waveforms.
 */
export function generateWaveformPeaks(buffer: AudioBuffer, bucketCount = 240): number[] {
  const channelData = buffer.getChannelData(0);
  const rightData = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const totalSamples = channelData.length;
  if (totalSamples === 0) return new Array(bucketCount).fill(0.05);

  const blockSize = Math.max(1, Math.floor(totalSamples / bucketCount));
  const peaks: number[] = new Array(bucketCount).fill(0);
  let globalMax = 0.0001;

  for (let i = 0; i < bucketCount; i++) {
    const start = i * blockSize;
    const end = Math.min(totalSamples, start + blockSize);
    const step = Math.max(1, Math.floor((end - start) / 48));
    let localPeak = 0;

    for (let j = start; j < end; j += step) {
      const sL = Math.abs(channelData[j]);
      const sR = rightData ? Math.abs(rightData[j]) : sL;
      const val = Math.max(sL, sR);
      if (val > localPeak) localPeak = val;
    }

    peaks[i] = localPeak;
    if (localPeak > globalMax) globalMax = localPeak;
  }

  return peaks.map((p) => Math.max(0.03, Math.min(1, p / globalMax)));
}

/**
 * Estimates BPM using energy-flux onset envelope + autocorrelation with octave folding.
 */
export function detectBpmFromBuffer(buffer: AudioBuffer): { bpm: number; confidence: number } {
  const sampleRate = buffer.sampleRate;
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;

  // Analyze up to 75 seconds from the energy-rich core of the track for speed & memory safety
  const maxSamples = Math.min(left.length, Math.floor(sampleRate * 75));
  const startOffset = left.length > maxSamples ? Math.floor((left.length - maxSamples) * 0.25) : 0;

  const hopSize = 512;
  const frameSize = 1024;
  const envRate = sampleRate / hopSize;
  const frameCount = Math.floor((maxSamples - frameSize) / hopSize);

  if (frameCount < 32) {
    return { bpm: 120, confidence: 0.1 };
  }

  // Low-frequency emphasized energy envelope (1-pole LPF ~ 200Hz before energy calculation)
  const lpAlpha = Math.min(0.99, (2 * Math.PI * 220) / sampleRate);
  let lpPrev = 0;
  const energies = new Float32Array(frameCount);

  for (let f = 0; f < frameCount; f++) {
    const base = startOffset + f * hopSize;
    let sumSq = 0;
    for (let i = 0; i < frameSize; i++) {
      const idx = base + i;
      const mono = right ? 0.5 * (left[idx] + right[idx]) : left[idx];
      lpPrev = lpPrev + lpAlpha * (mono - lpPrev);
      // Mix 70% sub/kick energy + 30% full-band transient
      const weighted = 0.7 * lpPrev + 0.3 * mono;
      sumSq += weighted * weighted;
    }
    energies[f] = Math.sqrt(sumSq / frameSize);
  }

  // Half-wave rectified onset flux relative to local moving average
  const onset = new Float32Array(frameCount);
  const avgWindow = Math.max(4, Math.round(envRate * 0.25));
  for (let f = 1; f < frameCount; f++) {
    let localMean = 0;
    const wStart = Math.max(0, f - avgWindow);
    const wEnd = Math.min(frameCount, f + 2);
    for (let k = wStart; k < wEnd; k++) {
      localMean += energies[k];
    }
    localMean /= wEnd - wStart;
    const diff = energies[f] - energies[f - 1];
    const aboveMean = energies[f] - localMean * 1.04;
    onset[f] = Math.max(0, diff * 0.65 + aboveMean * 0.8);
  }

  // Autocorrelation across 62..182 BPM
  const minBpm = 62;
  const maxBpm = 182;
  const minLag = Math.max(2, Math.floor((60 * envRate) / maxBpm));
  const maxLag = Math.min(frameCount - 2, Math.ceil((60 * envRate) / minBpm));

  const lagScores = new Float32Array(maxLag + 1);
  let maxScore = 0;
  let meanScore = 0;
  let bestLag = minLag;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    const count = frameCount - lag;
    for (let i = 0; i < count; i++) {
      sum += onset[i] * onset[i + lag];
    }
    let score = sum / Math.max(1, count);

    // Subtle perceptual weighting favoring common dance/pop tempos (95..142 BPM)
    const candidateBpm = (60 * envRate) / lag;
    const tempoWeight =
      candidateBpm >= 95 && candidateBpm <= 145
        ? 1.15
        : candidateBpm >= 75 && candidateBpm <= 165
          ? 1.0
          : 0.86;
    score *= tempoWeight;
    lagScores[lag] = score;
    meanScore += score;

    if (score > maxScore) {
      maxScore = score;
      bestLag = lag;
    }
  }

  meanScore /= Math.max(1, maxLag - minLag + 1);
  let estimatedBpm = (60 * envRate) / bestLag;

  // Octave disambiguation: if half-lag (2x BPM) is comparably strong and puts tempo in DJ sweet spot 95..148
  const halfLag = Math.round(bestLag / 2);
  if (halfLag >= minLag && lagScores[halfLag] > maxScore * 0.84) {
    const doubled = (60 * envRate) / halfLag;
    if (doubled >= 96 && doubled <= 152) {
      estimatedBpm = doubled;
    }
  }

  const confidence =
    meanScore > 0 ? Math.min(0.99, Math.max(0.15, (maxScore / meanScore - 1) / 3.5)) : 0.15;

  return {
    bpm: Math.round(estimatedBpm * 10) / 10,
    confidence: Math.round(confidence * 100) / 100,
  };
}

/**
 * In-place radix-2 Cooley-Tukey FFT for spectral band measurement.
 */
function computeMagnitudeSpectrum(real: Float32Array): Float32Array {
  const n = real.length;
  const imag = new Float32Array(n);

  // Bit-reversal permutation
  let j = 0;
  for (let i = 0; i < n; i++) {
    if (i < j) {
      const tr = real[i];
      real[i] = real[j];
      real[j] = tr;
    }
    let m = n >> 1;
    while (m >= 1 && j >= m) {
      j -= m;
      m >>= 1;
    }
    j += m;
  }

  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = (-2 * Math.PI) / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k++) {
        const angle = k * step;
        const wr = Math.cos(angle);
        const wi = Math.sin(angle);
        const idx1 = start + k;
        const idx2 = idx1 + half;
        const tr = wr * real[idx2] - wi * imag[idx2];
        const ti = wr * imag[idx2] + wi * real[idx2];
        real[idx2] = real[idx1] - tr;
        imag[idx2] = imag[idx1] - ti;
        real[idx1] += tr;
        imag[idx1] += ti;
      }
    }
  }

  const mags = new Float32Array(n / 2);
  for (let i = 0; i < mags.length; i++) {
    mags[i] = Math.hypot(real[i], imag[i]) / n;
  }
  return mags;
}

/**
 * Measures real loudness, dynamic range, headroom, BPM, and 4-band spectral energy on an AudioBuffer.
 */
export function analyzeAudioSpectrum(buffer: AudioBuffer): AudioSpectralAnalysis {
  const sampleRate = buffer.sampleRate;
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;

  let peak = 0;
  let sumSq = 0;
  const stride = Math.max(1, Math.floor(left.length / 250000));
  let count = 0;

  for (let i = 0; i < left.length; i += stride) {
    const sL = left[i];
    const sR = right ? right[i] : sL;
    const absMax = Math.max(Math.abs(sL), Math.abs(sR));
    if (absMax > peak) peak = absMax;
    const mono = 0.5 * (sL + sR);
    sumSq += mono * mono;
    count++;
  }

  const rms = Math.sqrt(sumSq / Math.max(1, count));
  const peakDb = 20 * Math.log10(Math.max(1e-5, peak));
  const rmsDb = 20 * Math.log10(Math.max(1e-5, rms));
  const crestFactorDb = Math.max(0, peakDb - rmsDb);
  const headroomDb = Math.max(0, -peakDb);

  // Sample 12 evenly spaced 2048-sample FFT windows to measure Sub/Bass/Mid/High energy
  const fftSize = 2048;
  const windows = 12;
  let subRaw = 0;
  let bassRaw = 0;
  let midRaw = 0;
  let highRaw = 0;

  if (left.length >= fftSize) {
    for (let w = 0; w < windows; w++) {
      const start = Math.floor(((left.length - fftSize) * (w + 0.5)) / windows);
      const frame = new Float32Array(fftSize);
      for (let i = 0; i < fftSize; i++) {
        // Hann window
        const hann = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (fftSize - 1)));
        const mono = right
          ? 0.5 * (left[start + i] + right[start + i])
          : left[start + i];
        frame[i] = mono * hann;
      }

      const mags = computeMagnitudeSpectrum(frame);
      const hzPerBin = sampleRate / fftSize;

      for (let bin = 1; bin < mags.length; bin++) {
        const freq = bin * hzPerBin;
        const energy = mags[bin] * mags[bin];
        if (freq >= 20 && freq < 80) subRaw += energy;
        else if (freq >= 80 && freq < 250) bassRaw += energy;
        else if (freq >= 250 && freq < 4000) midRaw += energy;
        else if (freq >= 4000 && freq <= 18000) highRaw += energy;
      }
    }
  }

  const totalEnergy = Math.max(1e-9, subRaw + bassRaw + midRaw + highRaw);
  // Normalize with perceptual tilt compensation
  const norm = (v: number, scale: number) =>
    Math.min(1, Math.max(0.05, Math.sqrt(v / totalEnergy) * scale));

  const subEnergy = norm(subRaw, 1.45);
  const bassEnergy = norm(bassRaw, 1.35);
  const midEnergy = norm(midRaw, 1.25);
  const highEnergy = norm(highRaw, 1.9);

  const { bpm, confidence } = detectBpmFromBuffer(buffer);
  const dynamicRangeScore = Math.min(100, Math.max(10, Math.round((crestFactorDb / 18) * 100)));

  return {
    bpm,
    bpmConfidence: confidence,
    peakDb: Math.round(peakDb * 10) / 10,
    rmsDb: Math.round(rmsDb * 10) / 10,
    crestFactorDb: Math.round(crestFactorDb * 10) / 10,
    headroomDb: Math.round(headroomDb * 10) / 10,
    subEnergy: Math.round(subEnergy * 100) / 100,
    bassEnergy: Math.round(bassEnergy * 100) / 100,
    midEnergy: Math.round(midEnergy * 100) / 100,
    highEnergy: Math.round(highEnergy * 100) / 100,
    dynamicRangeScore,
  };
}

/**
 * Computes deterministic, track-adaptive DSP settings from measured spectral features.
 */
export function computeAutoDjRecommendation(
  modeId: AutoDjModeId,
  analysis: AudioSpectralAnalysis
): AutoDjRecommendation {
  const meta = AUTO_DJ_MODE_META[modeId];
  const bassEffects: BassEffectsState = createDefaultBassEffects();
  const djEffects: DjEffectsState = createDefaultDjEffects();
  const eq: EqState = createDefaultEqState();

  const subDeficit = Math.max(0, 0.52 - analysis.subEnergy); // extra boost if track is bass-light
  const subExcess = Math.max(0, analysis.subEnergy - 0.65); // tame boost if already sub-heavy
  const highDeficit = Math.max(0, 0.35 - analysis.highEnergy);
  const safeFactor = analysis.crestFactorDb < 6 ? 0.78 : 1.0; // protect brickwalled masters
  const eighthDelayMs = Math.round(Math.min(550, Math.max(150, 30000 / Math.max(70, analysis.bpm))));

  const rationale: string[] = [
    `Measured BPM ${analysis.bpm} (${Math.round(analysis.bpmConfidence * 100)}% confidence), RMS ${analysis.rmsDb} dBFS, Crest ${analysis.crestFactorDb} dB.`,
    `Spectral Energy — Sub: ${Math.round(analysis.subEnergy * 100)}%, Bass: ${Math.round(analysis.bassEnergy * 100)}%, Mid: ${Math.round(analysis.midEnergy * 100)}%, High: ${Math.round(analysis.highEnergy * 100)}%.`,
  ];

  const clampDb = (v: number) => Math.max(-12, Math.min(12, Math.round(v * 10) / 10));
  const clampPct = (v: number) => Math.max(0, Math.min(100, Math.round(v)));

  switch (modeId) {
    case 'auto_bass_boost': {
      const subBoost = clampPct((55 + subDeficit * 85 - subExcess * 45) * safeFactor);
      const punchBoost = clampPct((42 + subDeficit * 50) * safeFactor);
      bassEffects.deepBass = { enabled: true, intensity: subBoost };
      bassEffects.punchyBass = { enabled: true, intensity: punchBoost };
      eq.bands = [
        clampDb((5.5 + subDeficit * 6 - subExcess * 3) * safeFactor),
        clampDb((4.5 + subDeficit * 4) * safeFactor),
        clampDb(2.5 * safeFactor),
        0.5,
        -0.5,
        0,
        0.5,
        clampDb(1.5 + highDeficit * 4),
        clampDb(2 + highDeficit * 5),
        1.5,
      ];
      eq.bassMacro = clampDb(3.5 * safeFactor);
      eq.trebleMacro = clampDb(1.5 + highDeficit * 3);
      rationale.push(
        `Applied ${subBoost}% Deep Bass & ${punchBoost}% Punchy Bass adapted to ${subDeficit > 0.1 ? 'compensate lean sub energy' : 'preserve tight low-end headroom'}.`
      );
      break;
    }

    case 'auto_dj_remix': {
      bassEffects.clubBass = { enabled: true, intensity: clampPct(62 * safeFactor) };
      bassEffects.punchyBass = { enabled: true, intensity: clampPct(48 * safeFactor) };
      djEffects.delay = { enabled: true, intensity: 22, param: eighthDelayMs };
      djEffects.stereoWidening = { enabled: true, intensity: 48, param: 55 };
      djEffects.reverb = { enabled: true, intensity: 16, param: 1.8 };
      eq.bands = [5, 4.5, 2.5, 0.5, -1, 0, 2, 3.5, 4, 3.5];
      eq.bassMacro = 3;
      eq.trebleMacro = 2.5;
      rationale.push(
        `Locked rhythmic DJ Delay to ${eighthDelayMs} ms (1/8th note at ${analysis.bpm} BPM) + 48% Mid/Side stereo expansion.`
      );
      break;
    }

    case 'club_music': {
      bassEffects.clubBass = { enabled: true, intensity: clampPct(74 * safeFactor) };
      bassEffects.subwooferBass = { enabled: true, intensity: clampPct(44 * safeFactor) };
      djEffects.stereoWidening = { enabled: true, intensity: 38, param: 45 };
      eq.bands = [6.5, 5.5, 3.5, 0.5, -1.5, -0.5, 2, 3.5, 4.5, 4];
      eq.bassMacro = 4;
      eq.midMacro = -0.5;
      eq.trebleMacro = 3;
      rationale.push('Tuned 60–110Hz club kick thump and reduced 500Hz mud for PA punch.');
      break;
    }

    case 'wedding_dj': {
      bassEffects.deepBass = { enabled: true, intensity: 38 };
      djEffects.reverb = { enabled: true, intensity: 15, param: 1.6 };
      djEffects.stereoWidening = { enabled: true, intensity: 28, param: 35 };
      eq.bands = [3, 2.5, 1.5, 0.5, 1, 2.5, 3, 2.5, 2, 1.5];
      eq.bassMacro = 2;
      eq.midMacro = 2;
      eq.trebleMacro = 1.5;
      rationale.push('Elevated 1–2 kHz vocal presence while keeping sub-bass clean for banquet PAs.');
      break;
    }

    case 'festival': {
      bassEffects.punchyBass = { enabled: true, intensity: clampPct(76 * safeFactor) };
      bassEffects.heavyBass = { enabled: true, intensity: clampPct(58 * safeFactor) };
      djEffects.stereoWidening = { enabled: true, intensity: 64, param: 75 };
      djEffects.reverb = { enabled: true, intensity: 24, param: 2.6 };
      djEffects.delay = { enabled: true, intensity: 18, param: eighthDelayMs };
      eq.bands = [7, 6, 3, 0, -2, 1, 3.5, 5, 5.5, 4.5];
      eq.bassMacro = 4.5;
      eq.trebleMacro = 4;
      rationale.push(`Mainstage wide imaging (64%) + BPM-synced ${eighthDelayMs} ms throw + bright air shelf.`);
      break;
    }

    case 'car_dj': {
      bassEffects.heavyBass = { enabled: true, intensity: clampPct(72 * safeFactor) };
      bassEffects.deepBass = { enabled: true, intensity: clampPct(60 * safeFactor) };
      djEffects.distortion = { enabled: true, intensity: 12, param: 30 };
      eq.bands = [7, 6, 3.5, 0.5, -2, -0.5, 2, 4, 5, 4];
      eq.bassMacro = 4.5;
      eq.midMacro = -1;
      eq.trebleMacro = 3.5;
      rationale.push('Compensated cabin road-noise curve at 31–125Hz and 4–16kHz with gentle harmonic warmth.');
      break;
    }

    case 'headphone': {
      bassEffects.bass3d = { enabled: true, intensity: 68 };
      bassEffects.deepBass = { enabled: true, intensity: 45 };
      djEffects.stereoWidening = { enabled: true, intensity: 56, param: 65 };
      djEffects.reverb = { enabled: true, intensity: 20, param: 1.9 };
      eq.bands = [4.5, 3.5, 2, 0.5, 0, 1, 2.5, 4, 4.5, 5];
      eq.bassMacro = 2.5;
      eq.trebleMacro = 3.5;
      rationale.push('Activated 3D Binaural Bass + Mid/Side soundstage for immersive headphone depth.');
      break;
    }

    case 'loud_bass': {
      bassEffects.subwooferBass = { enabled: true, intensity: clampPct(86 * safeFactor) };
      bassEffects.ultraBass = { enabled: true, intensity: clampPct(68 * safeFactor) };
      bassEffects.heavyBass = { enabled: true, intensity: clampPct(58 * safeFactor) };
      djEffects.distortion = { enabled: true, intensity: 16, param: 40 };
      eq.bands = [9.5, 8, 5, 1.5, -1, 0, 1.5, 2.5, 3, 2.5];
      eq.bassMacro = 6;
      eq.masterVolume = 112;
      rationale.push('Engaged subharmonic octave synthesis & protective master limiter for maximum SPL.');
      break;
    }

    case 'cinematic': {
      bassEffects.cinematicBass = { enabled: true, intensity: 76 };
      bassEffects.deepBass = { enabled: true, intensity: 54 };
      djEffects.reverb = { enabled: true, intensity: 48, param: 3.4 };
      djEffects.stereoWidening = { enabled: true, intensity: 58, param: 65 };
      eq.bands = [6.5, 5, 3.5, 1.5, 0, 0.5, 1.5, 2.5, 3.5, 4];
      eq.bassMacro = 3.5;
      eq.trebleMacro = 2.5;
      rationale.push('Shaped widescreen 35–90Hz sub bloom with 3.4s hall reverb tail.');
      break;
    }
  }

  return {
    modeId,
    modeName: meta.name,
    summary: meta.subtitle,
    analysis,
    bassEffects,
    djEffects,
    eq,
    rationale,
  };
}

/**
 * Decodes an audio Blob using Web Audio API, with automatic server FFmpeg WAV fallback
 * if the browser lacks native codec support (e.g. certain FLAC/M4A profiles).
 */
export async function decodeAudioBlobWithFallback(
  blob: Blob,
  audioCtx: BaseAudioContext
): Promise<AudioBuffer> {
  const arrayBuffer = await blob.arrayBuffer();
  try {
    return await audioCtx.decodeAudioData(arrayBuffer.slice(0));
  } catch (nativeErr) {
    // Fallback to server FFmpeg decoder when running with Express API
    const form = new FormData();
    form.append('audio', blob, 'upload-audio');
    const resp = await fetch('/api/decode', {
      method: 'POST',
      body: form,
    });
    if (!resp.ok) {
      throw new Error(
        `Browser could not decode this audio file (${nativeErr instanceof Error ? nativeErr.message : 'unsupported codec'}) and server fallback returned HTTP ${resp.status}.`
      );
    }
    const wavBuffer = await resp.arrayBuffer();
    return await audioCtx.decodeAudioData(wavBuffer);
  }
}

function uint8ToDataUrl(bytes: Uint8Array, mime: string): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

/**
 * Parses uploaded audio File/Blob metadata (ID3/MP4/FLAC/WAV), decodes PCM,
 * builds waveform peaks, detects BPM, and returns TrackMetadata.
 */
export async function processImportedAudioFile(
  file: File,
  audioCtx: BaseAudioContext,
  options?: {
    source?: TrackMetadata['source'];
    youtubeVideoId?: string;
    overrideTitle?: string;
    overrideArtist?: string;
    overrideCoverUrl?: string;
  }
): Promise<{ metadata: TrackMetadata; buffer: AudioBuffer }> {
  const buffer = await decodeAudioBlobWithFallback(file, audioCtx);
  const peaks = generateWaveformPeaks(buffer, 240);
  const { bpm, confidence } = detectBpmFromBuffer(buffer);

  const cleanBase = file.name.replace(/\.[^.]+$/, '');
  const parts = cleanBase.split(' - ');
  let title = parts.length > 1 ? parts.slice(1).join(' - ').trim() : cleanBase;
  let artist = parts.length > 1 ? parts[0].trim() : 'Unknown Artist';
  let album: string | undefined;
  let coverArtDataUrl: string | undefined = options?.overrideCoverUrl;

  try {
    const parsed = await parseBlob(file);
    if (parsed.common.title?.trim()) title = parsed.common.title.trim();
    if (parsed.common.artist?.trim()) artist = parsed.common.artist.trim();
    if (parsed.common.album?.trim()) album = parsed.common.album.trim();
    if (!coverArtDataUrl && parsed.common.picture && parsed.common.picture.length > 0) {
      const pic = parsed.common.picture[0];
      coverArtDataUrl = uint8ToDataUrl(pic.data, pic.format || 'image/jpeg');
    }
  } catch {
    // Graceful fallback to filename metadata
  }

  if (options?.overrideTitle?.trim()) title = options.overrideTitle.trim();
  if (options?.overrideArtist?.trim()) artist = options.overrideArtist.trim();

  const metadata: TrackMetadata = {
    id: `trk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    title,
    artist,
    album,
    duration: buffer.duration,
    sampleRate: buffer.sampleRate,
    channels: buffer.numberOfChannels,
    fileName: file.name,
    mimeType: file.type || 'audio/mpeg',
    sizeBytes: file.size,
    bpm,
    bpmConfidence: confidence,
    peaks,
    coverArtDataUrl,
    source: options?.source || 'local',
    youtubeVideoId: options?.youtubeVideoId,
    createdAt: Date.now(),
  };

  return { metadata, buffer };
}
