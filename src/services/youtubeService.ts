import type { YouTubeVideoInfo } from '../types/audio';

const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

const ALLOWED_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

export function parseYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (YOUTUBE_ID_REGEX.test(trimmed)) return trimmed;

  let parsed: URL;
  try {
    parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_HOSTS.has(host)) return null;

  if (host.includes('youtu.be')) {
    const seg = parsed.pathname.split('/').filter(Boolean)[0];
    return seg && YOUTUBE_ID_REGEX.test(seg) ? seg : null;
  }

  const vParam = parsed.searchParams.get('v');
  if (vParam && YOUTUBE_ID_REGEX.test(vParam)) return vParam;

  const parts = parsed.pathname.split('/').filter(Boolean);
  if (parts.length >= 2 && ['embed', 'shorts', 'live', 'v'].includes(parts[0])) {
    return YOUTUBE_ID_REGEX.test(parts[1]) ? parts[1] : null;
  }

  return null;
}

export function getYouTubeEmbedSrc(videoId: string): string {
  return `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?enablejsapi=1&rel=0&playsinline=1`;
}

export async function fetchYouTubeVideoInfo(rawUrl: string): Promise<YouTubeVideoInfo> {
  const videoId = parseYouTubeVideoId(rawUrl);
  if (!videoId) {
    throw new Error('Please paste a valid YouTube link (youtube.com/watch?v=... or youtu.be/...).');
  }

  const resp = await fetch(`/api/youtube/info?url=${encodeURIComponent(rawUrl)}`);
  const data = await resp.json().catch(() => null);

  if (resp.ok && data && data.videoId) {
    return data as YouTubeVideoInfo;
  }

  if (data?.fallback) {
    return data.fallback as YouTubeVideoInfo;
  }

  throw new Error(data?.error || 'Could not retrieve YouTube video information.');
}
