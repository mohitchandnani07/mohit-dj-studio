import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Film,
  Image as ImageIcon,
  Music,
  Save,
  Sparkles,
  X,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import {
  drawVisualizerFrame,
  exportProcessedAudio,
  exportVisualizerVideo,
  triggerBlobDownload,
} from '../services/exportEngine';
import type { ExportRecord, VisualizerConfig, VisualizerStyle } from '../types/audio';

export const ExportModal: React.FC = () => {
  const {
    showExportModal,
    setShowExportModal,
    activeTrack,
    currentProject,
    updateVisualizerConfig,
    getDecodedBuffer,
    addExportRecord,
    saveCurrentProjectNow,
    pushToast,
  } = useStudio();

  const [exportKind, setExportKind] = useState<'audio' | 'video'>('audio');
  const [audioFormat, setAudioFormat] = useState<'mp3' | 'wav' | 'm4a' | 'flac'>('mp3');
  const [videoFormat, setVideoFormat] = useState<'mp4' | 'webm'>('mp4');
  const [bitrateKbps, setBitrateKbps] = useState<128 | 192 | 256 | 320>(320);
  const [sampleRate, setSampleRate] = useState<44100 | 48000>(44100);
  const [fileName, setFileName] = useState(() =>
    (activeTrack?.title || currentProject.name || 'mohit-dj-mix').replace(/[^a-zA-Z0-9_-]+/g, '_')
  );

  const [exporting, setExporting] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [progressStage, setProgressStage] = useState('');
  const [readyBlob, setReadyBlob] = useState<{ blob: Blob; fullFileName: string } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const artInputRef = useRef<HTMLInputElement | null>(null);
  const bgInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (activeTrack && !exporting) {
      setFileName(
        `${activeTrack.title}_MOHIT_DJ_MIX`.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 48)
      );
    }
  }, [activeTrack, exporting]);

  // Live animated preview of Visualizer Video style
  useEffect(() => {
    if (!showExportModal || exportKind !== 'video') return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    const start = performance.now();
    let artImg: HTMLImageElement | null = null;
    let bgImg: HTMLImageElement | null = null;

    if (currentProject.visualizer.albumArtDataUrl) {
      artImg = new Image();
      artImg.src = currentProject.visualizer.albumArtDataUrl;
    }
    if (currentProject.visualizer.customBgDataUrl) {
      bgImg = new Image();
      bgImg.src = currentProject.visualizer.customBgDataUrl;
    }

    const renderPreview = () => {
      const t = (performance.now() - start) / 1000;
      const bands = new Float32Array(48);
      const wave = new Float32Array(128);
      const bassPulse = 0.4 + 0.35 * Math.sin(t * 4.2);
      for (let i = 0; i < 48; i++) {
        bands[i] = Math.max(0.1, Math.min(1, 0.35 + 0.45 * Math.abs(Math.sin(t * 3 + i * 0.25))));
      }
      for (let i = 0; i < 128; i++) {
        wave[i] = Math.sin(i * 0.22 + t * 6) * (0.4 + 0.35 * Math.cos(t * 2.5 + i * 0.05));
      }

      drawVisualizerFrame(ctx, canvas.width, canvas.height, currentProject.visualizer, bands, wave, bassPulse, t, {
        albumArt: artImg,
        customBg: bgImg,
      });
      raf = requestAnimationFrame(renderPreview);
    };
    raf = requestAnimationFrame(renderPreview);
    return () => cancelAnimationFrame(raf);
  }, [showExportModal, exportKind, currentProject.visualizer]);

  if (!showExportModal) return null;

  const handleImageUpload = (file: File | undefined, field: 'albumArtDataUrl' | 'customBgDataUrl') => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateVisualizerConfig({
          [field]: reader.result,
          ...(field === 'customBgDataUrl' ? { backgroundPreset: 'custom' } : {}),
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleExport = async () => {
    if (!activeTrack) {
      setErrorMsg('Please import or select an audio track before exporting.');
      return;
    }

    setErrorMsg(null);
    setReadyBlob(null);
    setExporting(true);
    setProgressPct(2);
    setProgressStage('Decoding source audio...');

    try {
      const sourceBuffer = await getDecodedBuffer(activeTrack.id);
      if (!sourceBuffer) {
        throw new Error('Could not read track audio data.');
      }

      const dspSnapshot = {
        bassEffects: currentProject.bassEffects,
        djEffects: currentProject.djEffects,
        eq: currentProject.eq,
      };
      const cleanName = fileName.trim().replace(/[^a-zA-Z0-9._-]/g, '_') || 'mohit_dj_mix';

      if (exportKind === 'audio') {
        const res = await exportProcessedAudio(sourceBuffer, dspSnapshot, {
          format: audioFormat,
          bitrateKbps,
          sampleRate,
          fileName: cleanName,
          onProgress: (pct, stage) => {
            setProgressPct(pct);
            setProgressStage(stage);
          },
        });

        const fullFileName = `${cleanName}.${res.actualFormat}`;
        const record: ExportRecord = {
          id: `exp_${Date.now()}`,
          fileName: fullFileName,
          format: res.actualFormat,
          kind: 'audio',
          bitrateKbps: res.actualFormat === 'wav' || res.actualFormat === 'flac' ? undefined : bitrateKbps,
          sampleRate,
          duration: res.renderedBuffer.duration,
          sizeBytes: res.blob.size,
          createdAt: Date.now(),
        };
        await addExportRecord(record, res.blob);
        setReadyBlob({ blob: res.blob, fullFileName });
        triggerBlobDownload(res.blob, fullFileName);
        pushToast(`Exported & downloaded ${fullFileName}`, 'success');
      } else {
        const res = await exportVisualizerVideo(sourceBuffer, dspSnapshot, {
          format: videoFormat,
          bitrateKbps,
          sampleRate,
          fileName: cleanName,
          visualizer: currentProject.visualizer,
          onProgress: (pct, stage) => {
            setProgressPct(pct);
            setProgressStage(stage);
          },
        });

        const fullFileName = `${cleanName}.${res.actualFormat}`;
        const record: ExportRecord = {
          id: `exp_${Date.now()}`,
          fileName: fullFileName,
          format: res.actualFormat,
          kind: 'video',
          bitrateKbps,
          sampleRate,
          duration: res.renderedBuffer.duration,
          sizeBytes: res.blob.size,
          createdAt: Date.now(),
        };
        await addExportRecord(record, res.blob);
        setReadyBlob({ blob: res.blob, fullFileName });
        triggerBlobDownload(res.blob, fullFileName);
        pushToast(`Exported & downloaded ${fullFileName}`, 'success');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Export failed.';
      setErrorMsg(msg);
      pushToast(msg, 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4">
      <div className="glass-card w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-cyan-400" />
              Export Audio &amp; DJ Visualizer
            </h2>
            <p className="text-xs text-slate-400">
              {activeTrack ? `Source: ${activeTrack.title}` : 'No active track selected'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => !exporting && setShowExportModal(false)}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300"
            aria-label="Close export modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Audio vs Video Switcher */}
        <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-black/50 border border-white/10">
          <button
            type="button"
            onClick={() => setExportKind('audio')}
            className={`py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition ${
              exportKind === 'audio'
                ? 'bg-gradient-to-r from-rose-500 to-purple-600 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Music className="w-4 h-4" />
            Audio Mix Export
          </button>
          <button
            type="button"
            onClick={() => setExportKind('video')}
            className={`py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition ${
              exportKind === 'video'
                ? 'bg-gradient-to-r from-purple-600 to-cyan-500 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Film className="w-4 h-4" />
            Visualizer Video
          </button>
        </div>

        {/* File Name */}
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
            Output File Name
          </label>
          <input
            type="text"
            value={fileName}
            onChange={(e) => setFileName(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-black/55 border border-white/15 text-sm text-white focus:outline-none focus:border-cyan-400"
          />
        </div>

        {/* Format + Bitrate + Sample Rate */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Format
            </label>
            {exportKind === 'audio' ? (
              <select
                value={audioFormat}
                onChange={(e) => setAudioFormat(e.target.value as typeof audioFormat)}
                className="w-full px-3 py-2.5 rounded-xl bg-[#0e0a1d] border border-white/15 text-sm text-white"
              >
                <option value="mp3">MP3 (Compressed)</option>
                <option value="wav">WAV (Lossless 16-bit)</option>
                <option value="m4a">M4A / AAC (FFmpeg)</option>
                <option value="flac">FLAC (Lossless FFmpeg)</option>
              </select>
            ) : (
              <select
                value={videoFormat}
                onChange={(e) => setVideoFormat(e.target.value as typeof videoFormat)}
                className="w-full px-3 py-2.5 rounded-xl bg-[#0e0a1d] border border-white/15 text-sm text-white"
              >
                <option value="mp4">MP4 (H.264 + AAC)</option>
                <option value="webm">WebM (VP9)</option>
              </select>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Bitrate
            </label>
            <select
              value={bitrateKbps}
              onChange={(e) => setBitrateKbps(Number(e.target.value) as 128 | 192 | 256 | 320)}
              disabled={exportKind === 'audio' && (audioFormat === 'wav' || audioFormat === 'flac')}
              className="w-full px-3 py-2.5 rounded-xl bg-[#0e0a1d] border border-white/15 text-sm text-white disabled:opacity-45"
            >
              <option value={128}>128 kbps</option>
              <option value={192}>192 kbps</option>
              <option value={256}>256 kbps</option>
              <option value={320}>320 kbps (Studio)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Sample Rate
            </label>
            <select
              value={sampleRate}
              onChange={(e) => setSampleRate(Number(e.target.value) as 44100 | 48000)}
              className="w-full px-3 py-2.5 rounded-xl bg-[#0e0a1d] border border-white/15 text-sm text-white"
            >
              <option value={44100}>44,100 Hz</option>
              <option value={48000}>48,000 Hz</option>
            </select>
          </div>
        </div>

        {/* Visualizer Settings when Video selected */}
        {exportKind === 'video' && (
          <div className="space-y-3 rounded-2xl bg-black/45 border border-purple-400/20 p-3.5">
            <canvas
              ref={previewCanvasRef}
              width={480}
              height={270}
              className="w-full rounded-xl border border-white/15 bg-black"
            />

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'circular_spectrum', label: 'Circular' },
                  { id: 'neon_waveform', label: 'Neon Wave' },
                  { id: 'bass_bars', label: 'Bass Bars' },
                ] as Array<{ id: VisualizerStyle; label: string }>
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => updateVisualizerConfig({ style: s.id })}
                  className={`py-2 rounded-xl text-xs font-bold border transition ${
                    currentProject.visualizer.style === s.id
                      ? 'bg-purple-600/35 border-cyan-400 text-white'
                      : 'bg-white/5 border-white/10 text-slate-400'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={currentProject.visualizer.title}
                onChange={(e) => updateVisualizerConfig({ title: e.target.value })}
                placeholder="Visualizer Title"
                className="px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-xs text-white"
              />
              <input
                type="text"
                value={currentProject.visualizer.subtitle}
                onChange={(e) => updateVisualizerConfig({ subtitle: e.target.value })}
                placeholder="Subtitle / DJ Name"
                className="px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-xs text-white"
              />
            </div>

            <div className="grid grid-cols-4 gap-2">
              {(
                [
                  { id: 'cosmic_purple', label: 'Purple' },
                  { id: 'obsidian_red', label: 'Neon Red' },
                  { id: 'cyber_blue', label: 'Cyber Blue' },
                ] as Array<{ id: VisualizerConfig['backgroundPreset']; label: string }>
              ).map((bg) => (
                <button
                  key={bg.id}
                  type="button"
                  onClick={() => updateVisualizerConfig({ backgroundPreset: bg.id })}
                  className={`py-1.5 rounded-lg text-[11px] font-semibold border ${
                    currentProject.visualizer.backgroundPreset === bg.id
                      ? 'border-rose-400 bg-rose-500/20 text-white'
                      : 'border-white/10 bg-white/5 text-slate-400'
                  }`}
                >
                  {bg.label}
                </button>
              ))}
              <select
                value={currentProject.visualizer.aspectRatio}
                onChange={(e) =>
                  updateVisualizerConfig({
                    aspectRatio: e.target.value as VisualizerConfig['aspectRatio'],
                  })
                }
                className="px-2 py-1.5 rounded-lg bg-[#0e0a1d] border border-white/10 text-[11px] text-white"
              >
                <option value="16:9">16:9 HD</option>
                <option value="1:1">1:1 Square</option>
                <option value="9:16">9:16 Reels</option>
              </select>
            </div>

            <div className="flex gap-2">
              <input
                ref={artInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleImageUpload(e.target.files?.[0], 'albumArtDataUrl')}
              />
              <input
                ref={bgInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleImageUpload(e.target.files?.[0], 'customBgDataUrl')}
              />
              <button
                type="button"
                onClick={() => artInputRef.current?.click()}
                className="flex-1 py-2 px-3 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5"
              >
                <ImageIcon className="w-3.5 h-3.5 text-cyan-300" />
                Album Artwork
              </button>
              <button
                type="button"
                onClick={() => bgInputRef.current?.click()}
                className="flex-1 py-2 px-3 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5"
              >
                <ImageIcon className="w-3.5 h-3.5 text-fuchsia-300" />
                Custom Background
              </button>
            </div>
          </div>
        )}

        {/* Progress Indicator */}
        {(exporting || progressPct > 0) && (
          <div className="space-y-1.5 rounded-xl bg-black/50 border border-white/10 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-200 font-medium">{progressStage}</span>
              <span className="font-mono text-cyan-300 font-bold">{progressPct}%</span>
            </div>
            <div className="h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-rose-500 via-purple-500 to-cyan-400 transition-all duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {errorMsg && (
          <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl p-3">
            {errorMsg}
          </p>
        )}

        {readyBlob && (
          <div className="flex items-center justify-between rounded-xl bg-emerald-500/15 border border-emerald-400/35 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
              <CheckCircle2 className="w-4 h-4" />
              <span className="truncate">{readyBlob.fullFileName}</span>
            </div>
            <button
              type="button"
              onClick={() => triggerBlobDownload(readyBlob.blob, readyBlob.fullFileName)}
              className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-extrabold"
            >
              Download Again
            </button>
          </div>
        )}

        <div className="flex gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => saveCurrentProjectNow()}
            className="px-4 py-3 rounded-2xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white flex items-center gap-1.5"
          >
            <Save className="w-4 h-4 text-purple-300" />
            Save Project
          </button>
          <button
            type="button"
            disabled={exporting || !activeTrack}
            onClick={handleExport}
            className="flex-1 py-3 px-4 rounded-2xl bg-gradient-to-r from-rose-500 via-purple-600 to-cyan-500 text-sm font-extrabold text-white shadow-xl flex items-center justify-center gap-2 active:scale-[0.99] transition disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            {exporting ? 'Processing & Rendering...' : 'Export & Download'}
          </button>
        </div>
      </div>
    </div>
  );
};
