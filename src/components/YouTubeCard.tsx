import React, { useRef, useState } from 'react';
import { ExternalLink, Link2, Music2, ShieldCheck, Upload, Youtube } from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import { fetchYouTubeVideoInfo, getYouTubeEmbedSrc } from '../services/youtubeService';

export const YouTubeCard: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const {
    activeYoutube,
    setActiveYoutube,
    importAudioFiles,
    pushToast,
    setActiveTab,
    setStudioSubTab,
    setLibrarySubTab,
  } = useStudio();

  const [urlInput, setUrlInput] = useState(activeYoutube?.url || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const licensedInputRef = useRef<HTMLInputElement | null>(null);

  const handleLoadYoutube = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError(null);
    if (!urlInput.trim()) {
      setError('Paste a YouTube watch or share URL first.');
      return;
    }
    setLoading(true);
    try {
      const info = await fetchYouTubeVideoInfo(urlInput);
      setActiveYoutube(info);
      pushToast(`Loaded YouTube player: ${info.title}`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid YouTube link.';
      setError(msg);
      pushToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleImportLicensedCopy = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const imported = await importAudioFiles(files, {
      source: 'youtube-matched',
      youtubeVideoId: activeYoutube?.videoId,
      overrideTitle: activeYoutube?.title,
      overrideArtist: activeYoutube?.authorName,
      overrideCoverUrl: activeYoutube?.thumbnailUrl,
    });
    if (imported.length > 0) {
      setActiveTab('studio');
      setStudioSubTab('player');
    }
  };

  return (
    <div className="glass-card rounded-2xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-red-500/20 border border-red-500/40 flex items-center justify-center text-red-400">
            <Youtube className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">YouTube Player Integration</h3>
            <p className="text-[11px] text-slate-400">
              Official embedded playback • Import owned local copy to remix
            </p>
          </div>
        </div>
        {compact && (
          <button
            type="button"
            onClick={() => {
              setActiveTab('library');
              setLibrarySubTab('youtube');
            }}
            className="text-xs font-semibold text-cyan-300 hover:text-cyan-200 px-2.5 py-1 rounded-lg bg-cyan-500/10 border border-cyan-500/25"
          >
            Full View
          </button>
        )}
      </div>

      <form onSubmit={handleLoadYoutube} className="flex gap-2">
        <div className="relative flex-1">
          <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="Paste YouTube URL (youtube.com/watch?v=... or youtu.be/...)"
            className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-red-400"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="px-4 py-2.5 rounded-xl font-bold text-sm bg-gradient-to-r from-red-600 to-fuchsia-600 text-white shadow-lg active:scale-95 transition disabled:opacity-50"
        >
          {loading ? 'Loading...' : 'Load'}
        </button>
      </form>

      {error && (
        <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
          {error}
        </p>
      )}

      {activeYoutube && (
        <div className="space-y-3 pt-1">
          <div className="flex items-center gap-3 p-2.5 rounded-xl bg-black/45 border border-white/10">
            <img
              src={activeYoutube.thumbnailUrl}
              alt={activeYoutube.title}
              className="w-16 h-12 rounded-lg object-cover shrink-0 border border-white/15"
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-white truncate">{activeYoutube.title}</p>
              <p className="text-xs text-slate-400 truncate">{activeYoutube.authorName}</p>
            </div>
            <a
              href={activeYoutube.url}
              target="_blank"
              rel="noreferrer"
              className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300"
              title="Open on YouTube"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>

          {!compact && (
            <div className="aspect-video w-full overflow-hidden rounded-xl border border-white/15 bg-black">
              <iframe
                title={activeYoutube.title}
                src={getYouTubeEmbedSrc(activeYoutube.videoId)}
                className="w-full h-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          )}

          <div className="rounded-xl bg-purple-950/40 border border-purple-400/25 p-3 space-y-2">
            <div className="flex items-start gap-2 text-[11px] text-slate-300">
              <ShieldCheck className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
              <span>
                YouTube audio plays strictly inside YouTube&apos;s official player without stream extraction.
                Have an authorized MP3/WAV copy? Import it directly into the DJ Mixer &amp; Bass Studio:
              </span>
            </div>
            <input
              ref={licensedInputRef}
              type="file"
              accept="audio/*,.mp3,.wav,.aac,.m4a,.flac"
              className="hidden"
              onChange={(e) => handleImportLicensedCopy(e.target.files)}
            />
            <button
              type="button"
              onClick={() => licensedInputRef.current?.click()}
              className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-cyan-500/20 to-purple-500/20 border border-cyan-400/40 text-xs font-bold text-cyan-200 flex items-center justify-center gap-2 hover:bg-cyan-500/30 transition"
            >
              <Upload className="w-4 h-4" />
              <span>Import Licensed Local Audio Copy for DJ Editing</span>
              <Music2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
