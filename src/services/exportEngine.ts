import { Mp3Encoder } from '@breezystack/lamejs';
import { ArrayBufferTarget, Muxer as Mp4Muxer } from 'mp4-muxer';
import type { VisualizerConfig } from '../types/audio';
import { renderProcessedAudioOffline, type DspStateSnapshot } from './audioEngine';

export interface AudioExportOptions {
  format: 'wav' | 'mp3' | 'm4a' | 'flac';
  bitrateKbps: 128 | 192 | 256 | 320;
  sampleRate: 44100 | 48000;
  fileName: string;
  onProgress?: (pct: number, stage: string) => void;
}

export interface VideoExportOptions {
  format: 'mp4' | 'webm';
  bitrateKbps: 128 | 192 | 256 | 320;
  sampleRate: 44100 | 48000;
  fileName: string;
  visualizer: VisualizerConfig;
  onProgress?: (pct: number, stage: string) => void;
}

/**
 * Encodes an AudioBuffer into a standard stereo 16-bit or 24-bit PCM WAV Blob.
 */
export function encodeAudioBufferToWav(buffer: AudioBuffer, bitDepth: 16 | 24 = 16): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = length * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  const left = buffer.getChannelData(0);
  const right = numChannels > 1 ? buffer.getChannelData(1) : left;

  let offset = 44;
  for (let i = 0; i < length; i++) {
    const channels = numChannels === 1 ? [left[i]] : [left[i], right[i]];
    for (let ch = 0; ch < channels.length; ch++) {
      const s = Math.max(-1, Math.min(1, channels[ch]));
      if (bitDepth === 16) {
        view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        offset += 2;
      } else {
        const val = Math.round(s * 0x7fffff);
        view.setUint8(offset, val & 0xff);
        view.setUint8(offset + 1, (val >> 8) & 0xff);
        view.setUint8(offset + 2, (val >> 16) & 0xff);
        offset += 3;
      }
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

function floatToInt16(floatArr: Float32Array): Int16Array {
  const out = new Int16Array(floatArr.length);
  for (let i = 0; i < floatArr.length; i++) {
    const s = Math.max(-1, Math.min(1, floatArr[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

/**
 * Encodes an AudioBuffer to MP3 in browser via @breezystack/lamejs with progress yielding.
 */
export async function encodeAudioBufferToMp3(
  buffer: AudioBuffer,
  bitrateKbps = 320,
  onProgress?: (pct: number) => void
): Promise<Blob> {
  const channels = Math.min(2, buffer.numberOfChannels);
  const encoder = new Mp3Encoder(channels, buffer.sampleRate, bitrateKbps);
  const left = floatToInt16(buffer.getChannelData(0));
  const right = channels > 1 ? floatToInt16(buffer.getChannelData(1)) : left;

  const mp3Chunks: Uint8Array<ArrayBuffer>[] = [];
  const blockSize = 1152 * 16; // process ~18k samples per UI tick

  for (let i = 0; i < left.length; i += blockSize) {
    const end = Math.min(left.length, i + blockSize);
    const lSlice = left.subarray(i, end);
    const rSlice = right.subarray(i, end);
    const mp3buf = channels > 1 ? encoder.encodeBuffer(lSlice, rSlice) : encoder.encodeBuffer(lSlice);
    if (mp3buf.length > 0) {
      mp3Chunks.push(new Uint8Array(mp3buf));
    }
    if (onProgress) {
      onProgress(Math.min(98, Math.round((end / left.length) * 100)));
    }
    await new Promise((r) => setTimeout(r, 0));
  }

  const finalBuf = encoder.flush();
  if (finalBuf.length > 0) {
    mp3Chunks.push(new Uint8Array(finalBuf));
  }

  if (onProgress) onProgress(100);
  return new Blob(mp3Chunks, { type: 'audio/mpeg' });
}

/**
 * Full DSP render + Audio Export pipeline (WAV/MP3 client-side, M4A/FLAC via Express FFmpeg).
 */
export async function exportProcessedAudio(
  sourceBuffer: AudioBuffer,
  dspState: DspStateSnapshot,
  options: AudioExportOptions
): Promise<{ blob: Blob; renderedBuffer: AudioBuffer; mimeType: string; actualFormat: AudioExportOptions['format'] }> {
  const report = options.onProgress || (() => {});
  report(10, 'Applying Bass, EQ & DJ Effects (DSP Offline Render)...');

  const renderedBuffer = await renderProcessedAudioOffline(
    sourceBuffer,
    dspState,
    options.sampleRate
  );

  report(48, `Encoding ${options.format.toUpperCase()} (${options.bitrateKbps} kbps)...`);

  if (options.format === 'wav') {
    const blob = encodeAudioBufferToWav(renderedBuffer, 16);
    report(100, 'WAV Ready!');
    return { blob, renderedBuffer, mimeType: 'audio/wav', actualFormat: 'wav' };
  }

  if (options.format === 'mp3') {
    const blob = await encodeAudioBufferToMp3(renderedBuffer, options.bitrateKbps, (pct) => {
      report(48 + Math.round(pct * 0.5), `Encoding MP3 ${options.bitrateKbps} kbps (${pct}%)...`);
    });
    report(100, 'MP3 Ready!');
    return { blob, renderedBuffer, mimeType: 'audio/mpeg', actualFormat: 'mp3' };
  }

  // M4A / FLAC via Server FFmpeg
  report(58, `Uploading lossless PCM to FFmpeg transcode (${options.format.toUpperCase()})...`);
  const wavBlob = encodeAudioBufferToWav(renderedBuffer, 16);
  const form = new FormData();
  form.append('audio', wavBlob, 'render.wav');
  form.append('format', options.format);
  form.append('bitrate', String(options.bitrateKbps));
  form.append('sampleRate', String(options.sampleRate));
  form.append('fileName', options.fileName);

  const resp = await fetch('/api/export/audio', { method: 'POST', body: form });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(
      `Server FFmpeg ${options.format.toUpperCase()} export failed (${resp.status}): ${errText}`
    );
  }

  const blob = await resp.blob();
  report(100, `${options.format.toUpperCase()} Ready!`);
  return {
    blob,
    renderedBuffer,
    mimeType: options.format === 'flac' ? 'audio/flac' : 'audio/mp4',
    actualFormat: options.format,
  };
}

/**
 * Computes fast 48-band visual spectrum + bass energy from an AudioBuffer around timestamp t.
 */
export function sampleBufferVisualizerFrame(
  buffer: AudioBuffer,
  timeSec: number,
  bandCount = 48
): { bands: Float32Array; waveform: Float32Array; bassPulse: number } {
  const bands = new Float32Array(bandCount);
  const waveform = new Float32Array(128);
  const sr = buffer.sampleRate;
  const centerIdx = Math.floor(timeSec * sr);
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;

  const waveWindow = 1024;
  const start = Math.max(0, Math.min(left.length - waveWindow, centerIdx - waveWindow / 2));

  for (let i = 0; i < 128; i++) {
    const idx = Math.min(left.length - 1, start + i * 8);
    waveform[i] = 0.5 * (left[idx] + right[idx]);
  }

  // Approximate perceptual sub/bass/mid/high spectral bins via multi-rate local oscillation energy
  let bassAcc = 0;
  for (let b = 0; b < bandCount; b++) {
    const stride = Math.max(1, Math.round(28 - (b / bandCount) * 26));
    let sum = 0;
    let prev = 0;
    const samples = 48;
    for (let k = 0; k < samples; k++) {
      const idx = Math.min(left.length - 1, start + k * stride);
      const val = 0.5 * (left[idx] + right[idx]);
      const diff = b < 10 ? Math.abs(val) : Math.abs(val - prev);
      sum += diff;
      prev = val;
    }
    const val = Math.min(1, (sum / samples) * (b < 8 ? 2.8 : 3.4));
    bands[b] = val;
    if (b < 6) bassAcc += val;
  }

  const bassPulse = Math.min(1, bassAcc / 6);
  return { bands, waveform, bassPulse };
}

/**
 * Draws one animated DJ Visualizer frame onto a Canvas 2D context.
 */
export function drawVisualizerFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: VisualizerConfig,
  bands: Float32Array,
  waveform: Float32Array,
  bassPulse: number,
  elapsedSec: number,
  images?: { albumArt?: HTMLImageElement | null; customBg?: HTMLImageElement | null }
) {
  // 1. Background
  if (config.backgroundPreset === 'custom' && images?.customBg) {
    const img = images.customBg;
    const scale = Math.max(width / img.width, height / img.height);
    const w = img.width * scale;
    const h = img.height * scale;
    ctx.drawImage(img, (width - w) / 2, (height - h) / 2, w, h);
    ctx.fillStyle = 'rgba(6, 6, 12, 0.58)';
    ctx.fillRect(0, 0, width, height);
  } else {
    const bgGrad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.45,
      width * 0.05,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.78
    );
    if (config.backgroundPreset === 'obsidian_red') {
      bgGrad.addColorStop(0, '#2a0818');
      bgGrad.addColorStop(0.55, '#110612');
      bgGrad.addColorStop(1, '#050508');
    } else if (config.backgroundPreset === 'cyber_blue') {
      bgGrad.addColorStop(0, '#091f38');
      bgGrad.addColorStop(0.55, '#0b0a20');
      bgGrad.addColorStop(1, '#050508');
    } else {
      bgGrad.addColorStop(0, '#240b44');
      bgGrad.addColorStop(0.55, '#100720');
      bgGrad.addColorStop(1, '#050509');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);
  }

  // Bass reactive radial aura
  const auraRadius = Math.min(width, height) * (0.34 + bassPulse * 0.14);
  const aura = ctx.createRadialGradient(
    width / 2,
    height * 0.47,
    10,
    width / 2,
    height * 0.47,
    auraRadius
  );
  aura.addColorStop(0, `${config.accentColor}44`);
  aura.addColorStop(0.5, `${config.secondaryColor}22`);
  aura.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, width, height);

  const cx = width / 2;
  const cy = height * 0.46;
  const minDim = Math.min(width, height);

  // 2. Visualizer Mode
  if (config.style === 'circular_spectrum') {
    const baseR = minDim * (0.19 + bassPulse * 0.025);
    const count = bands.length;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + elapsedSec * 0.28;
      const mag = bands[i] * minDim * 0.18;
      const x1 = cx + Math.cos(angle) * baseR;
      const y1 = cy + Math.sin(angle) * baseR;
      const x2 = cx + Math.cos(angle) * (baseR + mag + 8);
      const y2 = cy + Math.sin(angle) * (baseR + mag + 8);

      const grad = ctx.createLinearGradient(x1, y1, x2, y2);
      grad.addColorStop(0, config.accentColor);
      grad.addColorStop(1, config.secondaryColor);
      ctx.strokeStyle = grad;
      ctx.lineWidth = Math.max(3, minDim * 0.009);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
  } else if (config.style === 'bass_bars') {
    const count = bands.length;
    const totalW = width * 0.84;
    const barW = totalW / count;
    const startX = (width - totalW) / 2;
    const baseY = height * 0.78;
    const maxH = height * 0.34;

    for (let i = 0; i < count; i++) {
      const h = Math.max(8, bands[i] * maxH * (1 + bassPulse * 0.25));
      const x = startX + i * barW + barW * 0.15;
      const w = barW * 0.7;
      const grad = ctx.createLinearGradient(x, baseY, x, baseY - h);
      grad.addColorStop(0, config.accentColor);
      grad.addColorStop(0.55, '#a855f7');
      grad.addColorStop(1, config.secondaryColor);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(x, baseY - h, w, h, 4);
      ctx.fill();
    }
  } else {
    // Neon Waveform
    ctx.save();
    ctx.shadowColor = config.secondaryColor;
    ctx.shadowBlur = 18;
    const grad = ctx.createLinearGradient(width * 0.1, cy, width * 0.9, cy);
    grad.addColorStop(0, config.accentColor);
    grad.addColorStop(0.5, '#a855f7');
    grad.addColorStop(1, config.secondaryColor);
    ctx.strokeStyle = grad;
    ctx.lineWidth = Math.max(3, minDim * 0.007);
    ctx.beginPath();
    const startX = width * 0.08;
    const spanW = width * 0.84;
    for (let i = 0; i < waveform.length; i++) {
      const x = startX + (i / (waveform.length - 1)) * spanW;
      const y = cy + waveform[i] * height * (0.22 + bassPulse * 0.12);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  // 3. Center Album Artwork Disc (for circular & bass_bars, or smaller badge for waveform)
  const artRadius =
    config.style === 'circular_spectrum'
      ? minDim * (0.165 + bassPulse * 0.015)
      : minDim * (0.125 + bassPulse * 0.012);
  const artY = config.style === 'bass_bars' ? height * 0.34 : cy;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, artY, artRadius, 0, Math.PI * 2);
  ctx.clip();

  if (images?.albumArt) {
    ctx.translate(cx, artY);
    ctx.rotate(elapsedSec * 0.35);
    ctx.drawImage(images.albumArt, -artRadius, -artRadius, artRadius * 2, artRadius * 2);
  } else {
    const discGrad = ctx.createLinearGradient(cx - artRadius, artY - artRadius, cx + artRadius, artY + artRadius);
    discGrad.addColorStop(0, '#1e0b36');
    discGrad.addColorStop(1, '#090912');
    ctx.fillStyle = discGrad;
    ctx.fillRect(cx - artRadius, artY - artRadius, artRadius * 2, artRadius * 2);

    // Draw headphone icon silhouette inside disc
    ctx.strokeStyle = config.secondaryColor;
    ctx.lineWidth = Math.max(3, artRadius * 0.08);
    ctx.beginPath();
    ctx.arc(cx, artY, artRadius * 0.48, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = config.accentColor;
    ctx.fillRect(cx - artRadius * 0.56, artY - artRadius * 0.05, artRadius * 0.18, artRadius * 0.36);
    ctx.fillRect(cx + artRadius * 0.38, artY - artRadius * 0.05, artRadius * 0.18, artRadius * 0.36);
  }
  ctx.restore();

  // Ring border around album art
  ctx.strokeStyle = config.accentColor;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, artY, artRadius + 2, 0, Math.PI * 2);
  ctx.stroke();

  // 4. Typography Overlay & MOHIT DJ STUDIO Watermark
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${Math.round(minDim * 0.045)}px Outfit, system-ui, sans-serif`;
  ctx.fillText(config.title.slice(0, 36), cx, height * 0.86);

  ctx.fillStyle = 'rgba(216, 180, 254, 0.86)';
  ctx.font = `600 ${Math.round(minDim * 0.025)}px Outfit, system-ui, sans-serif`;
  ctx.fillText(config.subtitle.slice(0, 46), cx, height * 0.905);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.font = `700 ${Math.round(minDim * 0.019)}px "JetBrains Mono", monospace`;
  ctx.fillText('MOHIT DJ STUDIO', cx, height * 0.955);
}

function loadImageElement(dataUrl?: string): Promise<HTMLImageElement | null> {
  if (!dataUrl) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

function getDimensionsForAspect(ratio: VisualizerConfig['aspectRatio']): { width: number; height: number } {
  if (ratio === '1:1') return { width: 720, height: 720 };
  if (ratio === '9:16') return { width: 540, height: 960 };
  return { width: 1280, height: 720 };
}

/**
 * Exports a real DJ Visualizer Video (MP4 via WebCodecs + mp4-muxer, or MediaRecorder WebM -> Server FFmpeg MP4).
 */
export async function exportVisualizerVideo(
  sourceBuffer: AudioBuffer,
  dspState: DspStateSnapshot,
  options: VideoExportOptions
): Promise<{ blob: Blob; renderedBuffer: AudioBuffer; mimeType: string; actualFormat: 'mp4' | 'webm' }> {
  const report = options.onProgress || (() => {});
  report(5, 'Rendering DSP processed audio...');

  const renderedBuffer = await renderProcessedAudioOffline(
    sourceBuffer,
    dspState,
    options.sampleRate
  );

  const { width, height } = getDimensionsForAspect(options.visualizer.aspectRatio);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx2d = canvas.getContext('2d');
  if (!ctx2d) throw new Error('Canvas 2D context unavailable for video export.');

  const [albumArt, customBg] = await Promise.all([
    loadImageElement(options.visualizer.albumArtDataUrl),
    loadImageElement(options.visualizer.customBgDataUrl),
  ]);

  // Check if WebCodecs H.264 + AAC is supported for fast client-side MP4 generation
  const canUseWebCodecs =
    options.format === 'mp4' &&
    typeof VideoEncoder !== 'undefined' &&
    typeof AudioEncoder !== 'undefined' &&
    typeof VideoFrame !== 'undefined' &&
    typeof AudioData !== 'undefined';

  if (canUseWebCodecs) {
    try {
      let chosenVideoConfig: VideoEncoderConfig | null = null;
      for (const codec of ['avc1.4d002a', 'avc1.42001f']) {
        const cfg: VideoEncoderConfig = {
          codec,
          width,
          height,
          bitrate: 3_500_000,
          framerate: options.visualizer.fps,
        };
        const sup = await VideoEncoder.isConfigSupported(cfg);
        if (sup.supported) {
          chosenVideoConfig = cfg;
          break;
        }
      }

      let chosenAudioConfig: AudioEncoderConfig | null = null;
      const candidateBitrates = Array.from(
        new Set([options.bitrateKbps * 1000, 256_000, 192_000, 128_000])
      );
      for (const br of candidateBitrates) {
        const cfg: AudioEncoderConfig = {
          codec: 'mp4a.40.2',
          numberOfChannels: 2,
          sampleRate: renderedBuffer.sampleRate,
          bitrate: br,
        };
        const sup = await AudioEncoder.isConfigSupported(cfg);
        if (sup.supported) {
          chosenAudioConfig = cfg;
          break;
        }
      }

      if (chosenVideoConfig && chosenAudioConfig) {
        report(20, 'Encoding H.264 + AAC MP4 in browser (WebCodecs)...');

        const target = new ArrayBufferTarget();
        const muxer = new Mp4Muxer({
          target,
          video: {
            codec: 'avc',
            width,
            height,
          },
          audio: {
            codec: 'aac',
            numberOfChannels: 2,
            sampleRate: renderedBuffer.sampleRate,
          },
          fastStart: 'in-memory',
        });

        let encoderErr: Error | null = null;
        const videoEncoder = new VideoEncoder({
          output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
          error: (e) => {
            encoderErr = e instanceof Error ? e : new Error(String(e));
          },
        });
        videoEncoder.configure(chosenVideoConfig);

        const audioEncoder = new AudioEncoder({
          output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
          error: (e) => {
            encoderErr = e instanceof Error ? e : new Error(String(e));
          },
        });
        audioEncoder.configure(chosenAudioConfig);

        // Encode audio frames in 1024-sample chunks (f32-planar)
        const left = renderedBuffer.getChannelData(0);
        const right =
          renderedBuffer.numberOfChannels > 1 ? renderedBuffer.getChannelData(1) : left;
        const sr = renderedBuffer.sampleRate;
        const chunkFrames = 1024;
        for (let offset = 0; offset < renderedBuffer.length; offset += chunkFrames) {
          if (encoderErr) throw encoderErr;
          const count = Math.min(chunkFrames, renderedBuffer.length - offset);
          const planar = new Float32Array(count * 2);
          planar.set(left.subarray(offset, offset + count), 0);
          planar.set(right.subarray(offset, offset + count), count);

          const audioData = new AudioData({
            format: 'f32-planar',
            sampleRate: sr,
            numberOfFrames: count,
            numberOfChannels: 2,
            timestamp: Math.round((offset / sr) * 1_000_000),
            data: planar,
          });
          audioEncoder.encode(audioData);
          audioData.close();
          if (audioEncoder.encodeQueueSize > 16) {
            await new Promise((r) => setTimeout(r, 2));
          }
        }

        // Encode visualizer frames faster than real time!
        const fps = options.visualizer.fps;
        const totalFrames = Math.max(1, Math.ceil(renderedBuffer.duration * fps));
        for (let f = 0; f < totalFrames; f++) {
          if (encoderErr) throw encoderErr;
          const tSec = f / fps;
          const { bands, waveform, bassPulse } = sampleBufferVisualizerFrame(renderedBuffer, tSec);
          drawVisualizerFrame(ctx2d, width, height, options.visualizer, bands, waveform, bassPulse, tSec, {
            albumArt,
            customBg,
          });

          const frame = new VideoFrame(canvas, {
            timestamp: Math.round(tSec * 1_000_000),
            duration: Math.round((1 / fps) * 1_000_000),
          });
          videoEncoder.encode(frame, { keyFrame: f % (fps * 2) === 0 });
          frame.close();

          while (videoEncoder.encodeQueueSize > 8 && !encoderErr) {
            await new Promise((r) => setTimeout(r, 4));
          }

          if (f % 10 === 0) {
            report(20 + Math.round((f / totalFrames) * 74), `Rendering Visualizer Frame ${f + 1}/${totalFrames}...`);
            await new Promise((r) => setTimeout(r, 0));
          }
        }

        if (encoderErr) throw encoderErr;
        report(96, 'Finalizing MP4 container...');
        await videoEncoder.flush();
        await audioEncoder.flush();
        muxer.finalize();

        const mp4Blob = new Blob([target.buffer], { type: 'video/mp4' });
        report(100, 'MP4 Visualizer Video Ready!');
        return { blob: mp4Blob, renderedBuffer, mimeType: 'video/mp4', actualFormat: 'mp4' };
      }
    } catch (webCodecsErr) {
      console.warn('WebCodecs MP4 failed, falling back to MediaRecorder + FFmpeg:', webCodecsErr);
    }
  }

  // Fallback Pipeline: Canvas CaptureStream -> WebM -> Server FFmpeg MP4 mux
  report(25, 'Recording Visualizer Canvas (MediaRecorder fallback)...');
  const fps = options.visualizer.fps;
  const stream = canvas.captureStream(fps);
  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';

  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 3_000_000,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const durationSec = renderedBuffer.duration;
  const recordingDone = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
  });

  recorder.start(200);
  const startWall = performance.now();

  await new Promise<void>((resolve) => {
    const tick = () => {
      const elapsed = (performance.now() - startWall) / 1000;
      if (elapsed >= durationSec) {
        resolve();
        return;
      }
      const { bands, waveform, bassPulse } = sampleBufferVisualizerFrame(renderedBuffer, elapsed);
      drawVisualizerFrame(ctx2d, width, height, options.visualizer, bands, waveform, bassPulse, elapsed, {
        albumArt,
        customBg,
      });
      report(25 + Math.round((elapsed / durationSec) * 55), `Capturing Video (${Math.round((elapsed / durationSec) * 100)}%)...`);
      requestAnimationFrame(tick);
    };
    tick();
  });

  recorder.stop();
  const webmVideoBlob = await recordingDone;

  if (options.format === 'webm') {
    report(100, 'WebM Video Ready!');
    return { blob: webmVideoBlob, renderedBuffer, mimeType: 'video/webm', actualFormat: 'webm' };
  }

  report(84, 'Muxing Audio + Video to H.264 MP4 on FFmpeg server...');
  const wavBlob = encodeAudioBufferToWav(renderedBuffer, 16);
  const form = new FormData();
  form.append('video', webmVideoBlob, 'visualizer.webm');
  form.append('audio', wavBlob, 'audio.wav');
  form.append('bitrate', String(options.bitrateKbps));
  form.append('fileName', options.fileName);

  const resp = await fetch('/api/export/video', { method: 'POST', body: form });
  if (!resp.ok) {
    // Return WebM cleanly if server unreachable offline
    report(100, 'MP4 server unavailable; downloaded WebM video instead.');
    return { blob: webmVideoBlob, renderedBuffer, mimeType: 'video/webm', actualFormat: 'webm' };
  }

  const mp4Blob = await resp.blob();
  report(100, 'MP4 Visualizer Video Ready!');
  return { blob: mp4Blob, renderedBuffer, mimeType: 'video/mp4', actualFormat: 'mp4' };
}

export function triggerBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
