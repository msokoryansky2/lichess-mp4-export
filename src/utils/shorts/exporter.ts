import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  Quality,
  canEncodeAudio,
  canEncodeVideo,
} from 'mediabunny';
import { renderOfflineAudioTrack, scheduleAudioCue } from './audio';
import type { PieceImageMap } from './pieces';
import { renderShortFrame } from './renderer';
import { sampleTimeline } from './timeline';
import { ASPECT_SPECS, type ShortConfig, type ShortTimeline } from './types';

export interface ExportProgress {
  phase: 'preparing' | 'encoding_audio' | 'encoding_video' | 'finalizing';
  percent: number;
  currentFrame: number;
  totalFrames: number;
  detail: string;
}

export interface ExportResult {
  blob: Blob;
  mimeType: string;
  extension: 'mp4' | 'webm';
  filename: string;
  encoderUsed: 'webcodecs-mp4' | 'mediarecorder-mp4' | 'mediarecorder-webm';
  hasAudio: boolean;
  durationSec: number;
  width: number;
  height: number;
}

export interface EncoderCapability {
  mode: 'webcodecs-mp4' | 'mediarecorder-mp4' | 'mediarecorder-webm' | 'unsupported';
  label: string;
  fastOffline: boolean;
}

const VIDEO_QUALITY = new Quality('high');
const AUDIO_QUALITY = new Quality('medium');

async function supportsMediabunnyH264(
  width: number,
  height: number,
  fps: number,
): Promise<boolean> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return false;
  }
  try {
    return await canEncodeVideo('avc', {
      width,
      height,
      quality: VIDEO_QUALITY,
      frameRate: fps,
    });
  } catch {
    return false;
  }
}

async function supportsMediabunnyAac(): Promise<boolean> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
    return false;
  }
  try {
    return await canEncodeAudio('aac', {
      numberOfChannels: 2,
      sampleRate: 48000,
      quality: AUDIO_QUALITY,
    });
  } catch {
    return false;
  }
}

function pickMediaRecorderMime(): { mimeType: string; extension: 'mp4' | 'webm' } | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates: { mimeType: string; extension: 'mp4' | 'webm' }[] = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1', extension: 'mp4' },
    { mimeType: 'video/mp4', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp9', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
  ];
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
    } catch {
      // continue
    }
  }
  return null;
}

export async function detectEncoderCapability(
  width = 1080,
  height = 1920,
  fps = 30,
): Promise<EncoderCapability> {
  if (await supportsMediabunnyH264(width, height, fps)) {
    return {
      mode: 'webcodecs-mp4',
      label: 'MP4 (H.264 · Fast Export)',
      fastOffline: true,
    };
  }
  const mr = pickMediaRecorderMime();
  if (mr) {
    return mr.extension === 'mp4'
      ? { mode: 'mediarecorder-mp4', label: 'MP4 (Real-time Capture)', fastOffline: false }
      : { mode: 'mediarecorder-webm', label: 'WebM (Real-time Fallback)', fastOffline: false };
  }
  return {
    mode: 'unsupported',
    label: 'Video export unsupported in this browser',
    fastOffline: false,
  };
}

export function buildShortFilename(
  timeline: ShortTimeline,
  config: ShortConfig,
  extension: 'mp4' | 'webm',
): string {
  const clean = (s: string) =>
    s
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 28) || 'player';
  const ratioTag =
    config.aspect === 'vertical' ? '9x16' : config.aspect === 'square' ? '1x1' : '16x9';
  return `${clean(timeline.whiteName)}-vs-${clean(timeline.blackName)}-short-${ratioTag}.${extension}`;
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new DOMException('Export cancelled', 'AbortError');
  }
}

function yieldTick(ms = 0): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function exportWithMediabunny(
  timeline: ShortTimeline,
  pieces: PieceImageMap,
  config: ShortConfig,
  onProgress?: (p: ExportProgress) => void,
  signal?: AbortSignal,
): Promise<ExportResult> {
  const spec = ASPECT_SPECS[config.aspect];
  const { width, height } = spec;
  const fps = config.fps || 30;
  const frameDurationSec = 1 / fps;
  const totalFrames = Math.max(1, Math.ceil((timeline.totalDurationMs / 1000) * fps));

  onProgress?.({
    phase: 'preparing',
    percent: 1,
    currentFrame: 0,
    totalFrames,
    detail: 'Initializing MP4 H.264 encoder...',
  });

  // Render optional audio track upfront if AAC encoding is supported
  let audioBuffer: AudioBuffer | null = null;
  if (config.soundEnabled && timeline.audioCues.length > 0 && (await supportsMediabunnyAac())) {
    onProgress?.({
      phase: 'encoding_audio',
      percent: 3,
      currentFrame: 0,
      totalFrames,
      detail: 'Synthesizing chess audio track...',
    });
    audioBuffer = await renderOfflineAudioTrack(timeline.audioCues, timeline.totalDurationMs, 48000);
  }
  throwIfAborted(signal);

  // Offscreen render canvas
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context');
  }

  const target = new BufferTarget();
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
    target,
  });

  output.setMetadataTags({
    title: config.customTitle.trim() || `${timeline.whiteName} vs ${timeline.blackName}`,
    comment: timeline.openingLabel,
  });

  const videoSource = new CanvasSource(canvas, {
    codec: 'avc',
    quality: VIDEO_QUALITY,
    keyFrameInterval: 2,
  });
  output.addVideoTrack(videoSource, { frameRate: fps });

  const hasAudio = Boolean(audioBuffer);
  let audioSource: AudioBufferSource | null = null;
  if (audioBuffer) {
    audioSource = new AudioBufferSource({
      codec: 'aac',
      quality: AUDIO_QUALITY,
    });
    output.addAudioTrack(audioSource);
  }

  let finalized = false;
  try {
    await output.start();

    // Feed audio concurrently with video so track interleaving never stalls on backpressure
    const audioTask =
      audioSource && audioBuffer
        ? audioSource.add(audioBuffer).then(() => {
            audioSource?.close();
          })
        : Promise.resolve();

    for (let i = 0; i < totalFrames; i++) {
      throwIfAborted(signal);

      const timeMs = (i / fps) * 1000;
      const frame = sampleTimeline(timeline, timeMs);
      renderShortFrame(ctx, timeline, frame, pieces, config);

      await videoSource.add(i * frameDurationSec, frameDurationSec);

      if (i % 4 === 0 || i === totalFrames - 1) {
        const pct = Math.min(95, Math.round(5 + ((i + 1) / totalFrames) * 90));
        onProgress?.({
          phase: 'encoding_video',
          percent: pct,
          currentFrame: i + 1,
          totalFrames,
          detail: `Rendering frame ${i + 1} / ${totalFrames}`,
        });
        await yieldTick(0);
      }
    }

    videoSource.close();
    await audioTask;
    throwIfAborted(signal);

    onProgress?.({
      phase: 'finalizing',
      percent: 98,
      currentFrame: totalFrames,
      totalFrames,
      detail: 'Finalizing MP4 container...',
    });

    await output.finalize();
    finalized = true;
  } finally {
    if (!finalized && output.state !== 'canceled' && output.state !== 'finalized') {
      try {
        await output.cancel();
      } catch {
        // ignore cleanup error
      }
    }
  }

  if (!target.buffer) {
    throw new Error('MP4 export finished without producing output data');
  }

  const blob = new Blob([target.buffer], { type: 'video/mp4' });
  onProgress?.({
    phase: 'finalizing',
    percent: 100,
    currentFrame: totalFrames,
    totalFrames,
    detail: 'Done!',
  });

  return {
    blob,
    mimeType: 'video/mp4',
    extension: 'mp4',
    filename: buildShortFilename(timeline, config, 'mp4'),
    encoderUsed: 'webcodecs-mp4',
    hasAudio,
    durationSec: timeline.totalDurationMs / 1000,
    width,
    height,
  };
}

async function exportWithMediaRecorder(
  timeline: ShortTimeline,
  pieces: PieceImageMap,
  config: ShortConfig,
  mimeChoice: { mimeType: string; extension: 'mp4' | 'webm' },
  onProgress?: (p: ExportProgress) => void,
  signal?: AbortSignal,
): Promise<ExportResult> {
  const spec = ASPECT_SPECS[config.aspect];
  const { width, height } = spec;
  const fps = config.fps || 30;
  const totalFrames = Math.max(1, Math.ceil((timeline.totalDurationMs / 1000) * fps));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Could not acquire 2D canvas context');

  // Render initial frame so stream has dimensions
  renderShortFrame(ctx, timeline, sampleTimeline(timeline, 0), pieces, config);

  const videoStream = canvas.captureStream(fps);
  const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

  let audioCtx: AudioContext | null = null;
  let hasAudio = false;
  if (config.soundEnabled && timeline.audioCues.length > 0) {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        audioCtx = new AudioCtx();
        const dest = audioCtx.createMediaStreamDestination();
        const noiseLen = Math.floor(audioCtx.sampleRate * 0.08);
        const noiseBuf = audioCtx.createBuffer(1, noiseLen, audioCtx.sampleRate);
        const data = noiseBuf.getChannelData(0);
        for (let i = 0; i < noiseLen; i++) data[i] = Math.random() * 2 - 1;

        const baseTime = audioCtx.currentTime + 0.05;
        for (const cue of timeline.audioCues) {
          scheduleAudioCue(audioCtx, dest, noiseBuf, baseTime + cue.timeMs / 1000, cue.kind);
        }
        tracks.push(...dest.stream.getAudioTracks());
        hasAudio = dest.stream.getAudioTracks().length > 0;
      }
    } catch {
      // continue without audio
    }
  }

  const combined = new MediaStream(tracks);
  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(combined, {
    mimeType: mimeChoice.mimeType,
    videoBitsPerSecond: 4_500_000,
  });

  const stoppedPromise = new Promise<Blob>((resolve, reject) => {
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onerror = () => reject(new Error('MediaRecorder encoding failed'));
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeChoice.mimeType }));
  });

  recorder.start(250);
  const startPerf = performance.now();

  try {
    await new Promise<void>((resolve, reject) => {
      const tick = () => {
        if (signal?.aborted) {
          reject(new DOMException('Export cancelled', 'AbortError'));
          return;
        }
        const elapsed = performance.now() - startPerf;
        const clamped = Math.min(timeline.totalDurationMs, elapsed);
        const frame = sampleTimeline(timeline, clamped);
        renderShortFrame(ctx, timeline, frame, pieces, config);

        const curFrame = Math.min(totalFrames, Math.floor((clamped / 1000) * fps));
        const pct = Math.min(98, Math.round((clamped / timeline.totalDurationMs) * 98));
        onProgress?.({
          phase: 'encoding_video',
          percent: pct,
          currentFrame: curFrame,
          totalFrames,
          detail: `Capturing real-time (${(clamped / 1000).toFixed(1)}s / ${(timeline.totalDurationMs / 1000).toFixed(1)}s)`,
        });

        if (elapsed >= timeline.totalDurationMs + 80) {
          resolve();
        } else {
          window.requestAnimationFrame(tick);
        }
      };
      window.requestAnimationFrame(tick);
    });
  } finally {
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    tracks.forEach((t) => t.stop());
    if (audioCtx) {
      void audioCtx.close();
    }
  }

  const blob = await stoppedPromise;
  onProgress?.({
    phase: 'finalizing',
    percent: 100,
    currentFrame: totalFrames,
    totalFrames,
    detail: 'Done!',
  });

  return {
    blob,
    mimeType: mimeChoice.mimeType,
    extension: mimeChoice.extension,
    filename: buildShortFilename(timeline, config, mimeChoice.extension),
    encoderUsed: mimeChoice.extension === 'mp4' ? 'mediarecorder-mp4' : 'mediarecorder-webm',
    hasAudio,
    durationSec: timeline.totalDurationMs / 1000,
    width,
    height,
  };
}

export async function exportGameShort(
  timeline: ShortTimeline,
  pieces: PieceImageMap,
  config: ShortConfig,
  onProgress?: (p: ExportProgress) => void,
  signal?: AbortSignal,
): Promise<ExportResult> {
  const spec = ASPECT_SPECS[config.aspect];
  const fps = config.fps || 30;

  if (await supportsMediabunnyH264(spec.width, spec.height, fps)) {
    return exportWithMediabunny(timeline, pieces, config, onProgress, signal);
  }

  const mr = pickMediaRecorderMime();
  if (mr) {
    return exportWithMediaRecorder(timeline, pieces, config, mr, onProgress, signal);
  }

  throw new Error(
    'This browser does not support video encoding. Try Chrome, Safari, Edge, or Firefox on localhost/HTTPS.',
  );
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}
