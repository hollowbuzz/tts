/// <reference lib="webworker" />
import * as ort from 'onnxruntime-web';
import { initArabicEspeak, prepareArabicChunks } from '../nabra/arabicG2p';
import { concatAudioChunks } from '../utils/audio';
import { NABRA_MODELS } from '../utils/voices';
import type {
  ComputeBackend,
  NabraVariant,
  NabraWorkerRequest,
  NabraWorkerResponse,
  ResolvedBackend,
} from '../types/tts';

const NABRA_CACHE_NAME = 'nabra-tts';
const STYLE_DIM = 256;
const SAMPLE_RATE = 24000;

// Share the exact same ONNX Runtime WASM CDN path as @huggingface/transformers (v3.8.1)
// so both Kokoro-82M and Nabra share one cached offline WASM binary via the Service Worker.
ort.env.wasm.wasmPaths =
  'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/';
if (!self.crossOriginIsolated) {
  ort.env.wasm.numThreads = 1;
}

let session: ort.InferenceSession | null = null;
let voicePack: Float32Array | null = null;
let loadedBackend: ResolvedBackend | null = null;
let loadedVariant: NabraVariant | null = null;
let cancelledRequestIds = new Set<string>();

function post(message: NabraWorkerResponse, transfer?: Transferable[]): void {
  if (transfer && transfer.length > 0) {
    self.postMessage(message, transfer);
  } else {
    self.postMessage(message);
  }
}

async function hasWorkingWebGPU(): Promise<boolean> {
  try {
    const nav = self.navigator as Navigator & {
      gpu?: { requestAdapter: () => Promise<unknown | null> };
    };
    if (!nav?.gpu) return false;
    const adapter = await nav.gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

async function openNabraCache(): Promise<Cache | null> {
  try {
    return typeof caches !== 'undefined' ? await caches.open(NABRA_CACHE_NAME) : null;
  } catch {
    return null;
  }
}

async function readStreamWithProgress(
  res: Response,
  fileLabel: string
): Promise<Uint8Array> {
  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body) {
    const buf = new Uint8Array(await res.arrayBuffer());
    post({
      type: 'load-progress',
      file: fileLabel,
      status: 'done',
      progress: 100,
      loaded: buf.byteLength,
      total: buf.byteLength,
    });
    return buf;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  let lastEmitAt = 0;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;

    const now = performance.now();
    if (now - lastEmitAt > 120 || (total > 0 && loaded >= total)) {
      lastEmitAt = now;
      post({
        type: 'load-progress',
        file: fileLabel,
        status: 'progress',
        progress: total > 0 ? Math.min(99, (loaded / total) * 100) : 50,
        loaded,
        total: total || undefined,
      });
    }
  }

  const out = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }

  post({
    type: 'load-progress',
    file: fileLabel,
    status: 'done',
    progress: 100,
    loaded,
    total: total || loaded,
  });

  return out;
}

async function fetchCachedBinary(url: string, fileLabel: string): Promise<Uint8Array> {
  const cache = await openNabraCache();
  const cached = await cache?.match(url);
  if (cached) {
    const bytes = new Uint8Array(await cached.arrayBuffer());
    post({
      type: 'load-progress',
      file: fileLabel,
      status: 'done',
      progress: 100,
      loaded: bytes.byteLength,
      total: bytes.byteLength,
    });
    return bytes;
  }

  post({
    type: 'load-progress',
    file: fileLabel,
    status: 'initiate',
    progress: 0,
  });

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to download ${fileLabel} (HTTP ${res.status})`);
  }

  const bytes = await readStreamWithProgress(res, fileLabel);

  if (cache) {
    try {
      await cache.put(
        url,
        new Response(bytes as Uint8Array<ArrayBuffer>, {
          headers: {
            'Content-Type': 'application/octet-stream',
            'Content-Length': String(bytes.byteLength),
          },
        })
      );
    } catch {
      // Cache quota exceeded or private browsing — continue with in-memory weights
    }
  }

  return bytes;
}

async function releaseSession(): Promise<void> {
  if (session) {
    try {
      await session.release();
    } catch {
      // ignore release errors
    }
  }
  session = null;
  voicePack = null;
  loadedBackend = null;
  loadedVariant = null;
}

async function loadNabra(
  requestedBackend: ComputeBackend,
  variant: NabraVariant
): Promise<void> {
  const meta = NABRA_MODELS[variant];
  let targetBackend: ResolvedBackend = 'wasm';
  let fallbackNote: string | undefined;

  if (requestedBackend === 'webgpu') {
    const webgpuOk = await hasWorkingWebGPU();
    if (webgpuOk && !meta.preferWasm) {
      targetBackend = 'webgpu';
    } else if (webgpuOk && meta.preferWasm) {
      targetBackend = 'wasm';
      fallbackNote = `${meta.label} uses WASM to avoid WebGPU f16/int8 InstanceNormalization shader issues. Use Nabra-7M FP32 for WebGPU.`;
    } else {
      targetBackend = 'wasm';
      fallbackNote = 'WebGPU unavailable — switched Nabra Arabic to WebAssembly (WASM).';
    }
  } else if (requestedBackend === 'auto') {
    const webgpuOk = await hasWorkingWebGPU();
    if (webgpuOk && !meta.preferWasm) {
      targetBackend = 'webgpu';
    } else {
      targetBackend = 'wasm';
    }
  }

  if (session && loadedBackend === targetBackend && loadedVariant === variant) {
    post({
      type: 'ready',
      backend: targetBackend,
      variant,
      fallbackNote,
    });
    return;
  }

  await releaseSession();

  try {
    post({
      type: 'load-status',
      message: `Loading ${meta.label} (${meta.size}) & Arabic espeak-ng…`,
    });

    const [modelBytes, voiceBytes] = await Promise.all([
      fetchCachedBinary(meta.modelUrl, meta.label),
      fetchCachedBinary(meta.voiceUrl, 'af_msa.bin'),
      initArabicEspeak(),
    ]);

    voicePack = new Float32Array(
      voiceBytes.buffer,
      voiceBytes.byteOffset,
      Math.floor(voiceBytes.byteLength / 4)
    );

    post({
      type: 'load-status',
      message: `Compiling ${meta.label} on ${targetBackend.toUpperCase()}…`,
    });

    try {
      session = await ort.InferenceSession.create(modelBytes, {
        executionProviders: [targetBackend],
        logSeverityLevel: 3,
      });
      loadedBackend = targetBackend;
      loadedVariant = variant;
    } catch (primaryErr) {
      if (targetBackend === 'webgpu') {
        const reason =
          primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
        post({
          type: 'load-status',
          message: `WebGPU unsupported for ${meta.label}; switching to WASM…`,
        });
        session = await ort.InferenceSession.create(modelBytes, {
          executionProviders: ['wasm'],
          logSeverityLevel: 3,
        });
        loadedBackend = 'wasm';
        loadedVariant = variant;
        fallbackNote = `WebGPU fell back to WASM for ${meta.label} (${reason.slice(0, 70)}).`;
      } else {
        throw primaryErr;
      }
    }

    post({
      type: 'ready',
      backend: loadedBackend,
      variant: loadedVariant,
      fallbackNote,
    });
  } catch (err) {
    await releaseSession();
    const message = err instanceof Error ? err.message : String(err);
    post({
      type: 'error',
      phase: 'load',
      message: `Failed to load ${meta.label}: ${message}`,
    });
  }
}

async function generateArabic(
  requestId: string,
  text: string,
  speed: number,
  normalize: boolean
): Promise<void> {
  if (!session || !voicePack) {
    post({
      type: 'error',
      requestId,
      phase: 'generate',
      message: 'Nabra Arabic model is not loaded yet.',
    });
    return;
  }

  const startedAt = performance.now();

  try {
    const chunks = await prepareArabicChunks(text, normalize);
    if (chunks.length === 0) {
      post({
        type: 'error',
        requestId,
        phase: 'generate',
        message: 'Could not extract Arabic phonemes from the input text. Try entering Arabic text.',
      });
      return;
    }

    const inputNames = session.inputNames;
    const idsKey = inputNames.includes('input_ids')
      ? 'input_ids'
      : inputNames.includes('tokens')
        ? 'tokens'
        : inputNames[0];
    const styleKey = inputNames.includes('style')
      ? 'style'
      : inputNames.includes('ref_s')
        ? 'ref_s'
        : inputNames[1];
    const speedKey = inputNames.includes('speed') ? 'speed' : inputNames[2];

    const outKey = session.outputNames.includes('waveform')
      ? 'waveform'
      : session.outputNames.includes('audio')
        ? 'audio'
        : session.outputNames[0];

    const maxStyleRow = Math.max(0, Math.floor(voicePack.length / STYLE_DIM) - 1);
    const audioParts: Float32Array[] = [];
    const phonemeParts: string[] = [];
    const chunkTimings: Array<{ text: string; startSec: number; endSec: number }> = [];
    const pauseMs = 150;
    let cursorSamples = 0;

    for (let i = 0; i < chunks.length; i++) {
      if (cancelledRequestIds.has(requestId)) {
        cancelledRequestIds.delete(requestId);
        post({ type: 'generate-cancelled', requestId });
        return;
      }

      const chunk = chunks[i];
      post({
        type: 'generate-progress',
        requestId,
        currentChunk: i + 1,
        totalChunks: chunks.length,
        chunkText: chunk.graphemes,
      });

      const row = Math.min(chunk.styleIndex, maxStyleRow);
      const styleSlice = voicePack.slice(row * STYLE_DIM, (row + 1) * STYLE_DIM);

      const feeds: Record<string, ort.Tensor> = {
        [idsKey]: new ort.Tensor(
          'int64',
          BigInt64Array.from(chunk.inputIds, BigInt),
          [1, chunk.inputIds.length]
        ),
        [styleKey]: new ort.Tensor('float32', styleSlice, [1, STYLE_DIM]),
        [speedKey]: new ort.Tensor('float32', new Float32Array([speed]), [1]),
      };

      const outputs = await session.run(feeds);
      const outTensor = outputs[outKey];
      const raw =
        outTensor.data instanceof Float32Array
          ? outTensor.data.slice()
          : Float32Array.from(outTensor.data as ArrayLike<number>);

      for (const tensor of Object.values(outputs)) {
        tensor.dispose?.();
      }

      if (cancelledRequestIds.has(requestId)) {
        cancelledRequestIds.delete(requestId);
        post({ type: 'generate-cancelled', requestId });
        return;
      }

      const startSec = cursorSamples / SAMPLE_RATE;
      const endSec = (cursorSamples + raw.length) / SAMPLE_RATE;
      chunkTimings.push({ text: chunk.graphemes, startSec, endSec });
      cursorSamples += raw.length + Math.round((SAMPLE_RATE * pauseMs) / 1000);

      audioParts.push(raw);
      phonemeParts.push(chunk.phonemes);
    }

    const merged = concatAudioChunks(audioParts, SAMPLE_RATE, pauseMs);
    const synthesisMs = Math.round(performance.now() - startedAt);

    post(
      {
        type: 'generate-complete',
        requestId,
        audio: merged,
        sampleRate: SAMPLE_RATE,
        synthesisMs,
        phonemes: phonemeParts.join(' '),
        chunkTimings,
      },
      [merged.buffer]
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    post({
      type: 'error',
      requestId,
      phase: 'generate',
      message: `Arabic synthesis error: ${message}`,
    });
  }
}

self.onmessage = (event: MessageEvent<NabraWorkerRequest>) => {
  const msg = event.data;
  if (msg.type === 'load') {
    void loadNabra(msg.backend, msg.variant);
  } else if (msg.type === 'generate') {
    void generateArabic(msg.requestId, msg.text, msg.speed, msg.normalize);
  } else if (msg.type === 'cancel') {
    cancelledRequestIds.add(msg.requestId);
  } else if (msg.type === 'unload') {
    void releaseSession().then(() => post({ type: 'unloaded' }));
  }
};
