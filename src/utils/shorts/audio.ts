import type { AudioCue, AudioCueKind } from './types';

function createNoiseBuffer(ctx: BaseAudioContext, durationSec: number): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  // Deterministic pseudo-random noise so offline export is consistent
  let seed = 0x1234567;
  for (let i = 0; i < length; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    data[i] = (seed / 0xffffffff) * 2 - 1;
  }
  return buffer;
}

function scheduleWoodClick(
  ctx: BaseAudioContext,
  dest: AudioNode,
  noiseBuf: AudioBuffer,
  timeSec: number,
  pitchHz: number,
  volume: number,
  sharpness = 1.0,
) {
  // Warm wooden body resonance
  const osc = ctx.createOscillator();
  const oscGain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(pitchHz * 1.35, timeSec);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, pitchHz * 0.55), timeSec + 0.045);

  oscGain.gain.setValueAtTime(0.0001, timeSec);
  oscGain.gain.linearRampToValueAtTime(volume * 0.65, timeSec + 0.003);
  oscGain.gain.exponentialRampToValueAtTime(0.0001, timeSec + 0.055);

  osc.connect(oscGain);
  oscGain.connect(dest);
  osc.start(timeSec);
  osc.stop(timeSec + 0.065);

  // Crisp wood impact transient
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(950 * sharpness, timeSec);
  filter.Q.setValueAtTime(1.8, timeSec);

  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.0001, timeSec);
  noiseGain.gain.linearRampToValueAtTime(volume * 0.9, timeSec + 0.002);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, timeSec + 0.032);

  noise.connect(filter);
  filter.connect(noiseGain);
  noiseGain.connect(dest);
  noise.start(timeSec);
  noise.stop(timeSec + 0.04);
}

export function scheduleAudioCue(
  ctx: BaseAudioContext,
  dest: AudioNode,
  noiseBuf: AudioBuffer,
  timeSec: number,
  kind: AudioCueKind,
) {
  const t = Math.max(0, timeSec);
  switch (kind) {
    case 'move':
      scheduleWoodClick(ctx, dest, noiseBuf, t, 195, 0.42, 1.0);
      break;
    case 'capture':
      scheduleWoodClick(ctx, dest, noiseBuf, t, 260, 0.52, 1.45);
      scheduleWoodClick(ctx, dest, noiseBuf, t + 0.022, 155, 0.36, 0.85);
      break;
    case 'castle':
      scheduleWoodClick(ctx, dest, noiseBuf, t, 190, 0.4, 0.95);
      scheduleWoodClick(ctx, dest, noiseBuf, t + 0.085, 225, 0.42, 1.1);
      break;
    case 'check': {
      scheduleWoodClick(ctx, dest, noiseBuf, t, 240, 0.48, 1.3);
      // Subtle crisp chime accent for check
      const chime = ctx.createOscillator();
      const gain = ctx.createGain();
      chime.type = 'sine';
      chime.frequency.setValueAtTime(880, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      chime.connect(gain);
      gain.connect(dest);
      chime.start(t);
      chime.stop(t + 0.18);
      break;
    }
    case 'end': {
      // Soft two-note resolution chime
      const notes = [523.25, 659.25];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const nt = t + i * 0.09;
        osc.frequency.setValueAtTime(freq, nt);
        gain.gain.setValueAtTime(0.0001, nt);
        gain.gain.linearRampToValueAtTime(0.12, nt + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, nt + 0.42);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(nt);
        osc.stop(nt + 0.45);
      });
      break;
    }
  }
}

/**
 * Renders the complete game audio track offline into a stereo AudioBuffer
 * for sample-accurate muxing into MP4.
 */
export async function renderOfflineAudioTrack(
  cues: AudioCue[],
  totalDurationMs: number,
  sampleRate = 48000,
): Promise<AudioBuffer | null> {
  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  if (!OfflineCtx) return null;

  const totalSamples = Math.max(sampleRate, Math.ceil(((totalDurationMs + 250) / 1000) * sampleRate));
  const ctx = new OfflineCtx(2, totalSamples, sampleRate);
  const master = ctx.createGain();
  master.gain.value = 0.85;
  master.connect(ctx.destination);

  const noiseBuf = createNoiseBuffer(ctx, 0.08);
  for (const cue of cues) {
    scheduleAudioCue(ctx, master, noiseBuf, cue.timeMs / 1000, cue.kind);
  }
  return ctx.startRendering();
}

/** Lightweight live sound player for the interactive preview player. */
export class LiveShortAudioPlayer {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;

  play(kind: AudioCueKind) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.noiseBuf = createNoiseBuffer(this.ctx, 0.08);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.noiseBuf) return;
    scheduleAudioCue(this.ctx, this.ctx.destination, this.noiseBuf, this.ctx.currentTime + 0.005, kind);
  }

  dispose() {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.noiseBuf = null;
    }
  }
}
