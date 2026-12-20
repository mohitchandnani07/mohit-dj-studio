import express from 'express';
import cors from 'cors';
import multer from 'multer';
import ffmpegPath from 'ffmpeg-static';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildYouTubeCanonicalUrl, extractYouTubeVideoId } from './youtubeUtils.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const app = express();
const PORT = Number(process.env.PORT || 3001);

app.use(cors());
app.use(express.json({ limit: '5mb' }));

const upload = multer({
  dest: path.join(os.tmpdir(), 'mohit-dj-studio-uploads'),
  limits: {
    fileSize: 250 * 1024 * 1024, // 250 MB safety cap
  },
});

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!ffmpegPath) {
      reject(new Error('FFmpeg binary is not available on the server.'));
      return;
    }

    const proc = spawn(ffmpegPath, ['-y', ...args], {
      windowsHide: true,
    });

    let stderr = '';
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      if (stderr.length > 8000) stderr = stderr.slice(-4000);
    });

    proc.on('error', (err) => reject(err));
    proc.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`FFmpeg exited with code ${code}: ${stderr.trim()}`));
      }
    });
  });
}

async function cleanupFiles(paths: Array<string | undefined>) {
  await Promise.all(
    paths.filter(Boolean).map(async (p) => {
      try {
        await fs.unlink(p!);
      } catch {
        // Ignore missing temp files
      }
    })
  );
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'MOHIT DJ STUDIO API',
    ffmpegAvailable: Boolean(ffmpegPath),
    timestamp: Date.now(),
  });
});

/**
 * Permitted YouTube metadata lookup via official YouTube oEmbed endpoint.
 * Does NOT extract, download, or proxy copyrighted media streams.
 */
app.get('/api/youtube/info', async (req, res) => {
  const rawUrl = String(req.query.url || '');
  const videoId = extractYouTubeVideoId(rawUrl);

  if (!videoId) {
    res.status(400).json({
      error: 'Please enter a valid YouTube video URL (youtube.com/watch?v=... or youtu.be/...).',
    });
    return;
  }

  const canonicalUrl = buildYouTubeCanonicalUrl(videoId);
  const oembedEndpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`;

  try {
    const response = await fetch(oembedEndpoint, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'MOHIT-DJ-STUDIO/1.0',
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      res.status(response.status === 404 || response.status === 401 ? 404 : 502).json({
        error:
          response.status === 404 || response.status === 401
            ? 'Video unavailable or embedding is disabled by the uploader.'
            : `YouTube oEmbed returned HTTP ${response.status}.`,
        videoId,
      });
      return;
    }

    const data = (await response.json()) as {
      title?: string;
      author_name?: string;
      author_url?: string;
      thumbnail_url?: string;
      provider_name?: string;
    };

    res.json({
      videoId,
      url: canonicalUrl,
      title: data.title || `YouTube Video (${videoId})`,
      authorName: data.author_name || 'YouTube Creator',
      authorUrl: data.author_url,
      thumbnailUrl: data.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      provider: data.provider_name || 'YouTube',
    });
  } catch (err) {
    res.status(502).json({
      error: 'Unable to reach YouTube oEmbed metadata service right now. Check network connectivity.',
      details: err instanceof Error ? err.message : String(err),
      videoId,
      fallback: {
        videoId,
        url: canonicalUrl,
        title: `YouTube Video (${videoId})`,
        authorName: 'YouTube Player Ready',
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        provider: 'YouTube',
      },
    });
  }
});

/**
 * Fallback decoder for local audio formats that a specific mobile browser cannot decode natively.
 */
app.post('/api/decode', upload.single('audio'), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'No audio file uploaded.' });
    return;
  }

  const inputPath = req.file.path;
  const outputPath = `${inputPath}.wav`;

  try {
    await runFfmpeg([
      '-i',
      inputPath,
      '-vn',
      '-acodec',
      'pcm_s16le',
      '-ar',
      '44100',
      '-ac',
      '2',
      outputPath,
    ]);

    const wavBuffer = await fs.readFile(outputPath);
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Content-Length', String(wavBuffer.byteLength));
    res.send(wavBuffer);
  } catch (err) {
    res.status(500).json({
      error: 'Audio decode fallback failed.',
      details: err instanceof Error ? err.message : String(err),
    });
  } finally {
    await cleanupFiles([inputPath, outputPath]);
  }
});

/**
 * Server-side FFmpeg audio transcode endpoint for MP3 / M4A / FLAC / WAV high-quality exports.
 */
app.post('/api/export/audio', upload.single('audio'), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'No rendered audio file provided.' });
    return;
  }

  const format = String(req.body.format || 'mp3').toLowerCase();
  const bitrate = Number(req.body.bitrate || 320);
  const sampleRate = Number(req.body.sampleRate || 44100);
  const safeBaseName = String(req.body.fileName || 'mohit-dj-mix').replace(/[^a-zA-Z0-9._-]/g, '_');

  const allowedBitrates = [128, 192, 256, 320];
  const validBitrate = allowedBitrates.includes(bitrate) ? bitrate : 320;
  const allowedRates = [44100, 48000, 96000];
  const validRate = allowedRates.includes(sampleRate) ? sampleRate : 44100;

  const extMap: Record<string, { ext: string; mime: string; codecArgs: string[] }> = {
    mp3: {
      ext: 'mp3',
      mime: 'audio/mpeg',
      codecArgs: ['-codec:a', 'libmp3lame', '-b:a', `${validBitrate}k`],
    },
    m4a: {
      ext: 'm4a',
      mime: 'audio/mp4',
      codecArgs: ['-codec:a', 'aac', '-b:a', `${validBitrate}k`, '-movflags', '+faststart'],
    },
    flac: {
      ext: 'flac',
      mime: 'audio/flac',
      codecArgs: ['-codec:a', 'flac'],
    },
    wav: {
      ext: 'wav',
      mime: 'audio/wav',
      codecArgs: ['-codec:a', 'pcm_s16le'],
    },
  };

  const target = extMap[format];
  if (!target) {
    await cleanupFiles([req.file.path]);
    res.status(400).json({ error: `Unsupported target audio format: ${format}` });
    return;
  }

  const inputPath = req.file.path;
  const outputPath = `${inputPath}.${target.ext}`;

  try {
    await runFfmpeg([
      '-i',
      inputPath,
      '-ar',
      String(validRate),
      '-ac',
      '2',
      ...target.codecArgs,
      outputPath,
    ]);

    const buffer = await fs.readFile(outputPath);
    res.setHeader('Content-Type', target.mime);
    res.setHeader('Content-Disposition', `attachment; filename="${safeBaseName}.${target.ext}"`);
    res.send(buffer);
  } catch (err) {
    res.status(500).json({
      error: 'FFmpeg audio export failed.',
      details: err instanceof Error ? err.message : String(err),
    });
  } finally {
    await cleanupFiles([inputPath, outputPath]);
  }
});

/**
 * Server-side FFmpeg MP4 muxing/transcode endpoint:
 * Combines rendered visualizer video (WebM/MP4) + lossless rendered audio into fast-start H.264/AAC MP4.
 */
app.post(
  '/api/export/video',
  upload.fields([
    { name: 'video', maxCount: 1 },
    { name: 'audio', maxCount: 1 },
  ]),
  async (req, res) => {
    const files = req.files as Record<string, Express.Multer.File[]> | undefined;
    const videoFile = files?.video?.[0];
    const audioFile = files?.audio?.[0];

    if (!videoFile || !audioFile) {
      await cleanupFiles([videoFile?.path, audioFile?.path]);
      res.status(400).json({ error: 'Both visualizer video and audio streams are required.' });
      return;
    }

    const bitrate = Number(req.body.bitrate || 256);
    const validBitrate = [128, 192, 256, 320].includes(bitrate) ? bitrate : 256;
    const safeBaseName = String(req.body.fileName || 'mohit-dj-visualizer').replace(
      /[^a-zA-Z0-9._-]/g,
      '_'
    );
    const outputPath = `${videoFile.path}.mp4`;

    try {
      await runFfmpeg([
        '-i',
        videoFile.path,
        '-i',
        audioFile.path,
        '-map',
        '0:v:0',
        '-map',
        '1:a:0',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        `${validBitrate}k`,
        '-shortest',
        '-movflags',
        '+faststart',
        outputPath,
      ]);

      const mp4Buffer = await fs.readFile(outputPath);
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Disposition', `attachment; filename="${safeBaseName}.mp4"`);
      res.send(mp4Buffer);
    } catch (err) {
      res.status(500).json({
        error: 'FFmpeg MP4 video export failed.',
        details: err instanceof Error ? err.message : String(err),
      });
    } finally {
      await cleanupFiles([videoFile.path, audioFile.path, outputPath]);
    }
  }
);

// Serve built production frontend if present
async function setupStaticServing() {
  try {
    const stat = await fs.stat(DIST_DIR);
    if (stat.isDirectory()) {
      app.use(express.static(DIST_DIR));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api/')) {
          next();
          return;
        }
        res.sendFile(path.join(DIST_DIR, 'index.html'));
      });
    }
  } catch {
    // Development mode runs Vite on :5173
  }
}

export async function startServer(port = PORT) {
  await setupStaticServing();
  return app.listen(port, () => {
    console.log(`[MOHIT DJ STUDIO] Express server listening on http://localhost:${port}`);
  });
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMainModule) {
  startServer();
}

export { app };
