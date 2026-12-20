import type { TimelineClip, TimelineState } from '../types/audio';
import { generateWaveformPeaks } from './audioAnalysis';
import { renderBuiltInSfxBuffer } from './sfxLibrary';

export class TimelineHistoryManager {
  private undoStack: TimelineState[] = [];
  private redoStack: TimelineState[] = [];

  pushSnapshot(state: TimelineState) {
    this.undoStack.push(structuredClone(state));
    if (this.undoStack.length > 40) this.undoStack.shift();
    this.redoStack = [];
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  undo(current: TimelineState): TimelineState | null {
    const prev = this.undoStack.pop();
    if (!prev) return null;
    this.redoStack.push(structuredClone(current));
    return prev;
  }

  redo(current: TimelineState): TimelineState | null {
    const next = this.redoStack.pop();
    if (!next) return null;
    this.undoStack.push(structuredClone(current));
    return next;
  }

  clear() {
    this.undoStack = [];
    this.redoStack = [];
  }
}

export function getTimelineTotalDuration(clips: TimelineClip[]): number {
  if (clips.length === 0) return 0;
  return clips.reduce((max, c) => Math.max(max, c.startTime + c.duration), 0);
}

/**
 * Splits a clip at a given timeline timestamp into two sequential clips.
 */
export function splitClipAtTime(clips: TimelineClip[], clipId: string, splitTime: number): TimelineClip[] {
  const idx = clips.findIndex((c) => c.id === clipId);
  if (idx === -1) return clips;
  const clip = clips[idx];
  const localOffset = splitTime - clip.startTime;
  if (localOffset <= 0.1 || localOffset >= clip.duration - 0.1) return clips;

  const splitRatio = localOffset / clip.duration;
  const peakSplit = Math.max(1, Math.floor(clip.peaks.length * splitRatio));

  const leftClip: TimelineClip = {
    ...clip,
    duration: localOffset,
    fadeOut: Math.min(clip.fadeOut, localOffset * 0.4),
    peaks: clip.peaks.slice(0, peakSplit),
  };

  const rightClip: TimelineClip = {
    ...clip,
    id: `clip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    label: `${clip.label} (2)`,
    startTime: splitTime,
    sourceOffset: clip.sourceOffset + localOffset,
    duration: clip.duration - localOffset,
    fadeIn: Math.min(clip.fadeIn, (clip.duration - localOffset) * 0.4),
    peaks: clip.peaks.slice(peakSplit),
  };

  const next = [...clips];
  next.splice(idx, 1, leftClip, rightClip);
  return next;
}

/**
 * Trims a clip cleanly from both start and end by relative delta seconds.
 */
export function trimClipRange(
  clips: TimelineClip[],
  clipId: string,
  trimStartSec: number,
  trimEndSec: number
): TimelineClip[] {
  return clips.map((clip) => {
    if (clip.id !== clipId) return clip;
    const safeStart = Math.max(0, Math.min(clip.duration - 0.3, trimStartSec));
    const safeEnd = Math.max(0, Math.min(clip.duration - safeStart - 0.2, trimEndSec));
    const newDur = Math.max(0.2, clip.duration - safeStart - safeEnd);
    const startFrac = safeStart / clip.duration;
    const endFrac = 1 - safeEnd / clip.duration;
    const pStart = Math.floor(startFrac * clip.peaks.length);
    const pEnd = Math.max(pStart + 2, Math.floor(endFrac * clip.peaks.length));

    return {
      ...clip,
      startTime: clip.startTime + safeStart,
      sourceOffset: clip.sourceOffset + safeStart,
      duration: newDur,
      fadeIn: Math.min(clip.fadeIn, newDur * 0.4),
      fadeOut: Math.min(clip.fadeOut, newDur * 0.4),
      peaks: clip.peaks.slice(pStart, pEnd),
    };
  });
}

/**
 * Cuts (excises) an arbitrary timeline region [cutStart, cutEnd] across selected or all clips,
 * optionally closing the gap.
 */
export function cutTimelineRegion(
  clips: TimelineClip[],
  cutStart: number,
  cutEnd: number,
  rippleCloseGap = true
): TimelineClip[] {
  const start = Math.max(0, Math.min(cutStart, cutEnd));
  const end = Math.max(cutStart, cutEnd);
  const cutDur = end - start;
  if (cutDur < 0.08) return clips;

  const result: TimelineClip[] = [];

  for (const clip of clips) {
    const cStart = clip.startTime;
    const cEnd = clip.startTime + clip.duration;

    // Completely before cut
    if (cEnd <= start) {
      result.push(clip);
      continue;
    }

    // Completely after cut
    if (cStart >= end) {
      result.push({
        ...clip,
        startTime: rippleCloseGap ? cStart - cutDur : cStart,
      });
      continue;
    }

    // Inside cut completely -> removed
    if (cStart >= start && cEnd <= end) {
      continue;
    }

    // Cut splits the middle of this clip into left + right pieces
    if (cStart < start && cEnd > end) {
      const leftDur = start - cStart;
      const rightDur = cEnd - end;
      const leftPeaksCount = Math.max(1, Math.floor((leftDur / clip.duration) * clip.peaks.length));
      const rightPeaksStart = Math.min(
        clip.peaks.length - 1,
        Math.floor(((end - cStart) / clip.duration) * clip.peaks.length)
      );

      result.push({
        ...clip,
        duration: leftDur,
        peaks: clip.peaks.slice(0, leftPeaksCount),
      });
      result.push({
        ...clip,
        id: `clip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        startTime: rippleCloseGap ? start : end,
        sourceOffset: clip.sourceOffset + (end - cStart),
        duration: rightDur,
        peaks: clip.peaks.slice(rightPeaksStart),
      });
      continue;
    }

    // Cut overlaps tail of clip
    if (cStart < start && cEnd > start) {
      const keepDur = start - cStart;
      const pCount = Math.max(1, Math.floor((keepDur / clip.duration) * clip.peaks.length));
      result.push({
        ...clip,
        duration: keepDur,
        peaks: clip.peaks.slice(0, pCount),
      });
      continue;
    }

    // Cut overlaps head of clip
    if (cStart >= start && cStart < end && cEnd > end) {
      const trimHead = end - cStart;
      const keepDur = cEnd - end;
      const pStart = Math.floor((trimHead / clip.duration) * clip.peaks.length);
      result.push({
        ...clip,
        startTime: rippleCloseGap ? start : end,
        sourceOffset: clip.sourceOffset + trimHead,
        duration: keepDur,
        peaks: clip.peaks.slice(pStart),
      });
    }
  }

  return result;
}

/**
 * Renders the multi-track timeline (main tracks + SFX clips + drum clips + fades + gains)
 * into a single stereo AudioBuffer for preview playback, merging, or export!
 */
export async function renderTimelineToBuffer(
  clips: TimelineClip[],
  bufferLookup: (trackId: string) => Promise<AudioBuffer | undefined>,
  sampleRate = 44100
): Promise<AudioBuffer> {
  const activeClips = clips.filter((c) => !c.muted && c.duration > 0.02);
  const totalSec = Math.max(0.5, getTimelineTotalDuration(activeClips));
  const offline = new OfflineAudioContext(2, Math.ceil(totalSec * sampleRate), sampleRate);

  for (const clip of activeClips) {
    let buf: AudioBuffer | undefined;
    if (clip.sourceTrackId) {
      buf = await bufferLookup(clip.sourceTrackId);
    } else if (clip.sfxId) {
      buf = await renderBuiltInSfxBuffer(clip.sfxId, sampleRate);
    }
    if (!buf) continue;

    const src = offline.createBufferSource();
    src.buffer = buf;

    const clipGain = offline.createGain();
    const baseGain = Math.max(0, Math.min(2, clip.gain));
    const start = Math.max(0, clip.startTime);
    const dur = Math.min(clip.duration, Math.max(0.02, buf.duration - clip.sourceOffset));

    if (clip.fadeIn > 0.01) {
      const fadeInEnd = start + Math.min(clip.fadeIn, dur * 0.8);
      clipGain.gain.setValueAtTime(0.0001, start);
      clipGain.gain.linearRampToValueAtTime(baseGain, fadeInEnd);
    } else {
      clipGain.gain.setValueAtTime(baseGain, start);
    }

    if (clip.fadeOut > 0.01) {
      const fadeOutStart = Math.max(start, start + dur - Math.min(clip.fadeOut, dur * 0.8));
      clipGain.gain.setValueAtTime(baseGain, fadeOutStart);
      clipGain.gain.linearRampToValueAtTime(0.0001, start + dur);
    }

    src.connect(clipGain);
    clipGain.connect(offline.destination);
    src.start(start, Math.max(0, clip.sourceOffset), dur);
  }

  return offline.startRendering();
}

export function createClipFromTrack(
  trackId: string,
  label: string,
  buffer: AudioBuffer,
  startTime = 0,
  trackLane: TimelineClip['trackLane'] = 'main'
): TimelineClip {
  return {
    id: `clip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    trackLane,
    label,
    sourceTrackId: trackId,
    startTime,
    sourceOffset: 0,
    duration: buffer.duration,
    fadeIn: 0,
    fadeOut: 0,
    gain: 1,
    muted: false,
    peaks: generateWaveformPeaks(buffer, 140),
    color: trackLane === 'main' ? '#a855f7' : trackLane === 'drums' ? '#ff2e63' : '#00d4ff',
  };
}
