/**
 * Encode mono Float32Array PCM samples (-1..1) into a standard 16-bit PCM WAV Blob.
 */
export function encodeWavBlob(samples: Float32Array, sampleRate: number): Blob {
  const numChannels = 1;
  const bitsPerSample = 16;
  const bytesPerSample = bitsPerSample / 8;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = samples.length * bytesPerSample;

  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // AudioFormat = PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    view.setInt16(offset, int16, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function writeAscii(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

/**
 * Downsample Float32Array PCM samples into normalized peak amplitudes (0.04..1.0)
 * for crisp studio waveform rendering.
 */
export function extractWaveformPeaks(samples: Float32Array, barCount = 128): number[] {
  if (samples.length === 0) {
    return new Array(barCount).fill(0.06);
  }

  const blockSize = Math.max(1, Math.floor(samples.length / barCount));
  const rawPeaks: number[] = new Array(barCount);
  let maxPeak = 0.001;

  for (let i = 0; i < barCount; i++) {
    const start = i * blockSize;
    const end = i === barCount - 1 ? samples.length : Math.min(samples.length, start + blockSize);
    let peak = 0;
    // Use RMS + peak blend for visually natural speech envelope
    let sumSq = 0;
    const count = Math.max(1, end - start);
    for (let j = start; j < end; j++) {
      const abs = Math.abs(samples[j]);
      if (abs > peak) peak = abs;
      sumSq += samples[j] * samples[j];
    }
    const rms = Math.sqrt(sumSq / count);
    const value = peak * 0.45 + rms * 0.85;
    rawPeaks[i] = value;
    if (value > maxPeak) maxPeak = value;
  }

  return rawPeaks.map((v) => Math.max(0.05, Math.min(1, v / maxPeak)));
}

/**
 * Concatenate multiple Float32Array speech chunks with a short natural pause between them.
 */
export function concatAudioChunks(
  chunks: Float32Array[],
  sampleRate: number,
  pauseMs = 140
): Float32Array {
  if (chunks.length === 0) return new Float32Array(0);
  if (chunks.length === 1) return chunks[0];

  const pauseSamples = Math.round((sampleRate * pauseMs) / 1000);
  const totalLength =
    chunks.reduce((sum, c) => sum + c.length, 0) + pauseSamples * (chunks.length - 1);

  const out = new Float32Array(totalLength);
  let offset = 0;
  for (let i = 0; i < chunks.length; i++) {
    out.set(chunks[i], offset);
    offset += chunks[i].length;
    if (i < chunks.length - 1) {
      offset += pauseSamples;
    }
  }
  return out;
}

/**
 * Linearly resample mono Float32Array audio from srcRate to dstRate.
 * Used before MP3 encoding so 192/320 kbps MPEG-1 Layer III (44.1 kHz) works universally
 * across all media players and matches standard MP3 specs cleanly.
 */
export function resampleLinear(
  input: Float32Array,
  srcRate: number,
  dstRate: number
): Float32Array {
  if (srcRate === dstRate || input.length === 0) {
    return input;
  }

  const ratio = srcRate / dstRate;
  const outLength = Math.max(1, Math.round(input.length / ratio));
  const output = new Float32Array(outLength);
  const lastIndex = input.length - 1;

  for (let i = 0; i < outLength; i++) {
    const srcPos = i * ratio;
    const idx = Math.floor(srcPos);
    const frac = srcPos - idx;
    const s0 = input[Math.min(idx, lastIndex)];
    const s1 = input[Math.min(idx + 1, lastIndex)];
    output[i] = s0 + (s1 - s0) * frac;
  }

  return output;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx >= 2 ? 1 : 0)} ${units[idx]}`;
}

/**
 * Split long text into natural sentence-bounded chunks (~220–320 chars max)
 * so Kokoro-82M stays well within its 510-phoneme token window and gives
 * responsive chunk-by-chunk synthesis progress.
 */
export function splitTextIntoChunks(rawText: string, maxChars = 260): string[] {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const paragraphs = normalized
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: string[] = [];

  for (const para of paragraphs) {
    // Split on sentence punctuation while keeping punctuation attached
    const sentences = para.match(/[^.!?…]+(?:[.!?…]+["')\]”’]*|$)/g) ?? [para];
    let current = '';

    for (const rawSentence of sentences) {
      const sentence = rawSentence.trim();
      if (!sentence) continue;

      if (sentence.length > maxChars) {
        if (current) {
          chunks.push(current);
          current = '';
        }
        // Further split overly long sentences on clauses or spaces
        const subParts = splitLongSentence(sentence, maxChars);
        chunks.push(...subParts);
        continue;
      }

      if (!current) {
        current = sentence;
      } else if (current.length + 1 + sentence.length <= maxChars) {
        current = `${current} ${sentence}`;
      } else {
        chunks.push(current);
        current = sentence;
      }
    }

    if (current) {
      chunks.push(current);
    }
  }

  return chunks;
}

function splitLongSentence(sentence: string, maxChars: number): string[] {
  const parts: string[] = [];
  const clauses = sentence.split(/(?<=[,;:\u2014])\s+/);
  let buf = '';

  for (const clause of clauses) {
    if (clause.length > maxChars) {
      if (buf) {
        parts.push(buf);
        buf = '';
      }
      const words = clause.split(/\s+/);
      let wordBuf = '';
      for (const word of words) {
        if (!wordBuf) {
          wordBuf = word;
        } else if (wordBuf.length + 1 + word.length <= maxChars) {
          wordBuf = `${wordBuf} ${word}`;
        } else {
          parts.push(wordBuf);
          wordBuf = word;
        }
      }
      if (wordBuf) parts.push(wordBuf);
      continue;
    }

    if (!buf) {
      buf = clause;
    } else if (buf.length + 1 + clause.length <= maxChars) {
      buf = `${buf} ${clause}`;
    } else {
      parts.push(buf);
      buf = clause;
    }
  }

  if (buf) parts.push(buf);
  return parts;
}
