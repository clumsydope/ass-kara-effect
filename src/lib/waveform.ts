import { WaveformData } from '../types/ass';

/**
 * Decodes audio locally in the browser using Web Audio API without uploading anything.
 * Produces normalized peak amplitude buckets suitable for rendering the timeline waveform.
 */
export async function extractLocalWaveform(
  file: File,
  bucketsPerSecond = 32
): Promise<WaveformData | null> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  let ctx: AudioContext | null = null;
  try {
    const arrayBuffer = await file.arrayBuffer();
    ctx = new AudioCtx();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    const duration = audioBuffer.duration;
    const totalBuckets = Math.max(64, Math.min(8000, Math.ceil(duration * bucketsPerSecond)));
    const channelData = audioBuffer.getChannelData(0);
    const secondChannel = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : null;
    const blockSize = Math.max(1, Math.floor(channelData.length / totalBuckets));

    const peaks = new Float32Array(totalBuckets);
    let maxPeak = 0.001;

    for (let i = 0; i < totalBuckets; i++) {
      const start = i * blockSize;
      const end = Math.min(channelData.length, start + blockSize);
      let peak = 0;
      const step = Math.max(1, Math.floor((end - start) / 64));
      for (let j = start; j < end; j += step) {
        const s1 = Math.abs(channelData[j]);
        const s2 = secondChannel ? Math.abs(secondChannel[j]) : 0;
        const v = s1 > s2 ? s1 : s2;
        if (v > peak) peak = v;
      }
      peaks[i] = peak;
      if (peak > maxPeak) maxPeak = peak;
    }

    for (let i = 0; i < totalBuckets; i++) {
      peaks[i] = peaks[i] / maxPeak;
    }

    return {
      peaks,
      duration,
      sampleRate: audioBuffer.sampleRate,
    };
  } catch {
    return null;
  } finally {
    if (ctx) {
      ctx.close().catch(() => {});
    }
  }
}

/**
 * Generates a subtle deterministic reference envelope synced to the demo song's
 * syllable timing so the SMPTE preview timeline immediately visualizes vocal cadence.
 */
export function buildDemoWaveform(
  lines: Array<{ start: number; end: number; syllables: Array<{ durationCs: number }> }>,
  duration: number,
  bucketsPerSecond = 32
): WaveformData {
  const totalBuckets = Math.max(64, Math.ceil(duration * bucketsPerSecond));
  const peaks = new Float32Array(totalBuckets);

  for (let i = 0; i < totalBuckets; i++) {
    const t = i / bucketsPerSecond;
    let energy = 0.05 + 0.04 * Math.abs(Math.sin(t * 2.1));

    for (const line of lines) {
      if (t >= line.start && t <= line.end) {
        let cursor = line.start;
        for (const syl of line.syllables) {
          const sDur = Math.max(0.05, syl.durationCs / 100);
          if (t >= cursor && t <= cursor + sDur) {
            const p = (t - cursor) / sDur;
            const env = Math.sin(p * Math.PI);
            energy = Math.max(energy, 0.25 + env * 0.62 + 0.1 * Math.abs(Math.sin(t * 18)));
            break;
          }
          cursor += sDur;
        }
        break;
      }
    }
    peaks[i] = Math.min(1, energy);
  }

  return {
    peaks,
    duration,
    sampleRate: 48000,
  };
}
