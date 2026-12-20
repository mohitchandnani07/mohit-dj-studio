import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { extractYouTubeVideoId } from '../server/youtubeUtils';
import { startServer } from '../server/index';
import {
  analyzeAudioSpectrum,
  computeAutoDjRecommendation,
  detectBpmFromBuffer,
  generateWaveformPeaks,
} from '../src/services/audioAnalysis';
import { encodeAudioBufferToMp3, encodeAudioBufferToWav } from '../src/services/exportEngine';
import {
  TimelineHistoryManager,
  cutTimelineRegion,
  splitClipAtTime,
  trimClipRange,
} from '../src/services/timelineEngine';
import type { AutoDjModeId, TimelineClip, TimelineState } from '../src/types/audio';

function createMockAudioBuffer(
  durationSec: number,
  sampleRate: number,
  fillFn: (i: number, sr: number) => number
): AudioBuffer {
  const length = Math.floor(durationSec * sampleRate);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const val = fillFn(i, sampleRate);
    left[i] = val;
    right[i] = val;
  }
  return {
    sampleRate,
    length,
    duration: durationSec,
    numberOfChannels: 2,
    getChannelData: (ch: number) => (ch === 0 ? left : right),
    copyFromChannel: () => {},
    copyToChannel: () => {},
  } as unknown as AudioBuffer;
}

describe('YouTube URL validation', () => {
  it('extracts 11-char IDs from valid YouTube formats', () => {
    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ?t=42')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://www.youtube.com/shorts/abcdefghijk')).toBe('abcdefghijk');
    expect(extractYouTubeVideoId('https://music.youtube.com/watch?v=1234567890_')).toBe(
      '1234567890_'
    );
  });

  it('rejects non-YouTube URLs and malformed IDs', () => {
    expect(extractYouTubeVideoId('https://evil.example.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(extractYouTubeVideoId('not a url')).toBeNull();
    expect(extractYouTubeVideoId('https://youtube.com/watch?v=short')).toBeNull();
  });
});

describe('DSP Audio Analysis & Auto-DJ Engine', () => {
  it('detects 128 BPM from a synthesized 128 BPM kick pulse signal', () => {
    const sr = 44100;
    const beatSamples = Math.round((60 / 128) * sr);
    const buffer = createMockAudioBuffer(12, sr, (i) => {
      const posInBeat = i % beatSamples;
      if (posInBeat < 3200) {
        const env = Math.exp(-posInBeat / 900);
        return Math.sin((2 * Math.PI * 60 * posInBeat) / sr) * env * 0.9;
      }
      return 0;
    });

    const peaks = generateWaveformPeaks(buffer, 100);
    expect(peaks).toHaveLength(100);
    expect(Math.max(...peaks)).toBeLessThanOrEqual(1);

    const { bpm, confidence } = detectBpmFromBuffer(buffer);
    expect(bpm).toBeGreaterThanOrEqual(126);
    expect(bpm).toBeLessThanOrEqual(130);
    expect(confidence).toBeGreaterThan(0.2);

    const spectral = analyzeAudioSpectrum(buffer);
    expect(spectral.subEnergy).toBeGreaterThan(0.3);
    expect(spectral.peakDb).toBeGreaterThan(-3);

    const modes: AutoDjModeId[] = [
      'auto_bass_boost',
      'auto_dj_remix',
      'club_music',
      'wedding_dj',
      'festival',
      'car_dj',
      'headphone',
      'loud_bass',
      'cinematic',
    ];
    for (const m of modes) {
      const rec = computeAutoDjRecommendation(m, spectral);
      expect(rec.modeId).toBe(m);
      expect(rec.eq.bands).toHaveLength(10);
      expect(rec.rationale.length).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('Audio Editor Timeline Operations & Undo/Redo', () => {
  const sampleClip: TimelineClip = {
    id: 'clip-1',
    trackLane: 'main',
    label: 'Test Track',
    sourceTrackId: 'trk-1',
    startTime: 0,
    sourceOffset: 0,
    duration: 10,
    fadeIn: 0,
    fadeOut: 0,
    gain: 1,
    muted: false,
    peaks: new Array(20).fill(0.5),
    color: '#a855f7',
  };

  it('splits, trims, cuts, and supports undo/redo', () => {
    const split = splitClipAtTime([sampleClip], 'clip-1', 4);
    expect(split).toHaveLength(2);
    expect(split[0].duration).toBe(4);
    expect(split[1].startTime).toBe(4);
    expect(split[1].duration).toBe(6);

    const trimmed = trimClipRange([sampleClip], 'clip-1', 1, 2);
    expect(trimmed[0].startTime).toBe(1);
    expect(trimmed[0].sourceOffset).toBe(1);
    expect(trimmed[0].duration).toBe(7);

    const cut = cutTimelineRegion([sampleClip], 3, 6, true);
    expect(cut).toHaveLength(2);
    expect(cut[0].duration).toBe(3);
    expect(cut[1].startTime).toBe(3);
    expect(cut[1].duration).toBe(4);

    const history = new TimelineHistoryManager();
    const s0: TimelineState = {
      clips: [sampleClip],
      playhead: 0,
      loopEnabled: false,
      loopStart: 0,
      loopEnd: 5,
      zoom: 40,
      selectedClipId: 'clip-1',
    };
    history.pushSnapshot(s0);
    const s1: TimelineState = { ...s0, clips: split };
    const undone = history.undo(s1);
    expect(undone?.clips).toHaveLength(1);
    const redone = history.redo(undone!);
    expect(redone?.clips).toHaveLength(2);
  });
});

describe('Client WAV & MP3 Encoding', () => {
  it('encodes valid RIFF WAV and MP3 blobs', async () => {
    const buf = createMockAudioBuffer(0.6, 44100, (i, sr) => Math.sin((2 * Math.PI * 110 * i) / sr) * 0.5);
    const wavBlob = encodeAudioBufferToWav(buf, 16);
    const wavBytes = new Uint8Array(await wavBlob.arrayBuffer());
    expect(String.fromCharCode(...wavBytes.slice(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...wavBytes.slice(8, 12))).toBe('WAVE');

    const mp3Blob = await encodeAudioBufferToMp3(buf, 192);
    expect(mp3Blob.size).toBeGreaterThan(1000);
    expect(mp3Blob.type).toBe('audio/mpeg');
  });
});

describe('Express + FFmpeg Server Integration', () => {
  let server: Server;
  let baseUrl = '';

  beforeAll(async () => {
    server = await startServer(0);
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('serves /api/health with FFmpeg available and validates /api/youtube/info', async () => {
    const healthResp = await fetch(`${baseUrl}/api/health`);
    expect(healthResp.status).toBe(200);
    const health = (await healthResp.json()) as { ok: boolean; ffmpegAvailable: boolean };
    expect(health.ok).toBe(true);
    expect(health.ffmpegAvailable).toBe(true);

    const badYt = await fetch(`${baseUrl}/api/youtube/info?url=https://bad.site/123`);
    expect(badYt.status).toBe(400);
  });

  it('transcodes WAV to MP3 via server FFmpeg /api/export/audio', async () => {
    const buf = createMockAudioBuffer(0.5, 44100, (i, sr) => Math.sin((2 * Math.PI * 80 * i) / sr) * 0.6);
    const wavBlob = encodeAudioBufferToWav(buf, 16);
    const form = new FormData();
    form.append('audio', wavBlob, 'test.wav');
    form.append('format', 'mp3');
    form.append('bitrate', '320');
    form.append('sampleRate', '44100');
    form.append('fileName', 'test_mix');

    const resp = await fetch(`${baseUrl}/api/export/audio`, {
      method: 'POST',
      body: form,
    });
    expect(resp.status).toBe(200);
    expect(resp.headers.get('content-type')).toContain('audio/mpeg');
    const bytes = await resp.arrayBuffer();
    expect(bytes.byteLength).toBeGreaterThan(2000);
  });
});
