/// <reference lib="webworker" />
import { Mp3Encoder } from '@breezystack/lamejs';
import { resampleLinear } from '../utils/audio';
import type { Mp3WorkerRequest, Mp3WorkerResponse } from '../types/tts';

const TARGET_SAMPLE_RATE = 44100;
const BLOCK_SIZE = 1152;

function post(message: Mp3WorkerResponse, transfer?: Transferable[]): void {
  if (transfer && transfer.length > 0) {
    self.postMessage(message, transfer);
  } else {
    self.postMessage(message);
  }
}

self.onmessage = (event: MessageEvent<Mp3WorkerRequest>) => {
  const { requestId, pcm, sampleRate, bitrateKbps } = event.data;

  try {
    // Resample 24kHz mono speech to standard 44.1kHz MPEG-1 Layer III so 128/192/320 kbps
    // produce true-bitrate, universally compatible MP3 files.
    const resampled =
      sampleRate === TARGET_SAMPLE_RATE
        ? pcm
        : resampleLinear(pcm, sampleRate, TARGET_SAMPLE_RATE);

    const int16 = new Int16Array(resampled.length);
    for (let i = 0; i < resampled.length; i++) {
      const clamped = Math.max(-1, Math.min(1, resampled[i]));
      int16[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    }

    const encoder = new Mp3Encoder(1, TARGET_SAMPLE_RATE, bitrateKbps);
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    let lastReportedPct = -1;

    for (let i = 0; i < int16.length; i += BLOCK_SIZE) {
      const slice = int16.subarray(i, Math.min(i + BLOCK_SIZE, int16.length));
      const encoded = encoder.encodeBuffer(slice);
      if (encoded.length > 0) {
        chunks.push(encoded);
        totalBytes += encoded.length;
      }

      const pct = Math.min(99, Math.round((i / Math.max(1, int16.length)) * 100));
      if (pct >= lastReportedPct + 5) {
        lastReportedPct = pct;
        post({ type: 'progress', requestId, progress: pct });
      }
    }

    const tail = encoder.flush();
    if (tail.length > 0) {
      chunks.push(tail);
      totalBytes += tail.length;
    }

    const output = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      output.set(chunk, offset);
      offset += chunk.length;
    }

    post({ type: 'progress', requestId, progress: 100 });
    post(
      {
        type: 'complete',
        requestId,
        mp3Buffer: output.buffer,
        outputSampleRate: TARGET_SAMPLE_RATE,
        bitrateKbps,
      },
      [output.buffer]
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    post({
      type: 'error',
      requestId,
      message: `MP3 encoding failed: ${message}`,
    });
  }
};
