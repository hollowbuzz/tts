/// <reference lib="webworker" />
import { KokoroTTS } from 'kokoro-js';
import { env as transformersEnv } from '@huggingface/transformers';
import { concatAudioChunks, splitTextIntoChunks } from '../utils/audio';
import type {
  ComputeBackend,
  ModelDtype,
  ResolvedBackend,
  TtsWorkerRequest,
  TtsWorkerResponse,
} from '../types/tts';

const MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';

// Always pull ONNX weights from Hugging Face Hub and cache via browser Cache API.
transformersEnv.allowLocalModels = false;
transformersEnv.useBrowserCache = true;

// Prevent onnxruntime-web from attempting multi-threaded WASM workers when
// SharedArrayBuffer / crossOriginIsolated is unavailable (e.g. GitHub Pages).
if (!self.crossOriginIsolated && transformersEnv.backends?.onnx?.wasm) {
  transformersEnv.backends.onnx.wasm.numThreads = 1;
}

let ttsInstance: KokoroTTS | null = null;
let loadedBackend: ResolvedBackend | null = null;
let loadedDtype: ModelDtype | null = null;
let activeRequestId: string | null = null;
let cancelledRequestIds = new Set<string>();

function post(message: TtsWorkerResponse, transfer?: Transferable[]): void {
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

async function loadModel(requestedBackend: ComputeBackend, requestedDtype: ModelDtype): Promise<void> {
  let targetBackend: ResolvedBackend = 'wasm';
  let targetDtype: ModelDtype = requestedDtype;
  let fallbackNote: string | undefined;

  if (requestedBackend === 'webgpu') {
    const webgpuOk = await hasWorkingWebGPU();
    if (webgpuOk) {
      targetBackend = 'webgpu';
      // Kokoro q8 uses int8 ops best suited for WASM; upgrade to fp32 on explicit WebGPU if needed
      if (targetDtype === 'q8') {
        targetDtype = 'fp32';
        fallbackNote = 'Switched precision from Q8 to FP32 for WebGPU compatibility.';
      }
    } else {
      targetBackend = 'wasm';
      if (targetDtype === 'fp16' || targetDtype === 'q4f16') {
        targetDtype = 'q8';
      }
      fallbackNote = 'WebGPU adapter unavailable — automatically switched to WebAssembly (WASM).';
    }
  } else if (requestedBackend === 'auto') {
    const webgpuOk = await hasWorkingWebGPU();
    if (webgpuOk && targetDtype !== 'q8') {
      targetBackend = 'webgpu';
    } else {
      targetBackend = 'wasm';
    }
  }

  // If already loaded with identical config, immediately return ready
  if (ttsInstance && loadedBackend === targetBackend && loadedDtype === targetDtype) {
    emitReady(targetBackend, targetDtype, fallbackNote);
    return;
  }

  ttsInstance = null;
  loadedBackend = null;
  loadedDtype = null;

  const createProgressCallback = () => (info: Record<string, unknown>) => {
    const file = typeof info.file === 'string' ? info.file : 'model';
    const rawStatus = typeof info.status === 'string' ? info.status : 'progress';
    const status =
      rawStatus === 'initiate' ||
      rawStatus === 'download' ||
      rawStatus === 'progress' ||
      rawStatus === 'done' ||
      rawStatus === 'ready'
        ? rawStatus
        : 'progress';
    const loaded = typeof info.loaded === 'number' ? info.loaded : undefined;
    const total = typeof info.total === 'number' ? info.total : undefined;
    const progress =
      typeof info.progress === 'number'
        ? info.progress
        : loaded !== undefined && total && total > 0
          ? (loaded / total) * 100
          : status === 'done' || status === 'ready'
            ? 100
            : 0;

    post({
      type: 'load-progress',
      file,
      status,
      progress,
      loaded,
      total,
    });
  };

  try {
    post({
      type: 'load-status',
      message: `Loading Kokoro-82M (${targetDtype.toUpperCase()}) on ${targetBackend.toUpperCase()}…`,
    });

    ttsInstance = await KokoroTTS.from_pretrained(MODEL_ID, {
      dtype: targetDtype,
      device: targetBackend,
      progress_callback: createProgressCallback(),
    });
    loadedBackend = targetBackend;
    loadedDtype = targetDtype;

    emitReady(targetBackend, targetDtype, fallbackNote);
  } catch (primaryErr) {
    // Automatic graceful fallback: if WebGPU initialization fails (driver/shader bug), retry on WASM q8
    if (targetBackend === 'webgpu') {
      const errMsg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
      const wasmDtype: ModelDtype =
        targetDtype === 'fp16' || targetDtype === 'q4f16' ? 'q8' : targetDtype;

      post({
        type: 'load-status',
        message: `WebGPU failed (${errMsg.slice(0, 80)}). Falling back to WASM (${wasmDtype.toUpperCase()})…`,
      });

      try {
        ttsInstance = await KokoroTTS.from_pretrained(MODEL_ID, {
          dtype: wasmDtype,
          device: 'wasm',
          progress_callback: createProgressCallback(),
        });
        loadedBackend = 'wasm';
        loadedDtype = wasmDtype;

        emitReady(
          'wasm',
          wasmDtype,
          `WebGPU initialization failed on this GPU/browser; automatically switched to WASM (${wasmDtype.toUpperCase()}).`
        );
        return;
      } catch (fallbackErr) {
        const fallbackMsg =
          fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr);
        post({
          type: 'error',
          phase: 'load',
          message: `Failed to load Kokoro-82M on both WebGPU and WASM: ${fallbackMsg}`,
        });
        return;
      }
    }

    const message = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
    post({
      type: 'error',
      phase: 'load',
      message: `Failed to load Kokoro-82M: ${message}`,
    });
  }
}

function emitReady(
  backend: ResolvedBackend,
  dtype: ModelDtype,
  fallbackNote?: string
): void {
  const voiceEntries = ttsInstance
    ? Object.entries(ttsInstance.voices).map(([id, meta]) => ({
        id,
        name: meta.name,
        language: meta.language,
        gender: meta.gender,
        overallGrade: meta.overallGrade,
        traits: 'traits' in meta ? meta.traits : undefined,
      }))
    : [];

  post({
    type: 'ready',
    backend,
    dtype,
    fallbackNote,
    voices: voiceEntries,
  });
}

async function generateSpeech(
  requestId: string,
  text: string,
  voice: string,
  speed: number
): Promise<void> {
  if (!ttsInstance) {
    post({
      type: 'error',
      requestId,
      phase: 'generate',
      message: 'Kokoro-82M is not loaded yet. Click "Load Model" first.',
    });
    return;
  }

  const chunks = splitTextIntoChunks(text, 260);
  if (chunks.length === 0) {
    post({
      type: 'error',
      requestId,
      phase: 'generate',
      message: 'Please enter some text to synthesize.',
    });
    return;
  }

  activeRequestId = requestId;
  const startedAt = performance.now();
  const audioChunks: Float32Array[] = [];
  const chunkTimings: Array<{ text: string; startSec: number; endSec: number }> = [];
  const pauseMs = 140;
  let cursorSamples = 0;
  let sampleRate = 24000;

  try {
    for (let i = 0; i < chunks.length; i++) {
      if (cancelledRequestIds.has(requestId)) {
        cancelledRequestIds.delete(requestId);
        post({ type: 'generate-cancelled', requestId });
        return;
      }

      const chunkText = chunks[i];
      post({
        type: 'generate-progress',
        requestId,
        currentChunk: i + 1,
        totalChunks: chunks.length,
        chunkText,
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rawAudio = await ttsInstance.generate(chunkText, {
        voice: voice as keyof typeof ttsInstance.voices,
        speed,
      });

      if (cancelledRequestIds.has(requestId)) {
        cancelledRequestIds.delete(requestId);
        post({ type: 'generate-cancelled', requestId });
        return;
      }

      sampleRate = rawAudio.sampling_rate || 24000;
      const samples =
        rawAudio.audio instanceof Float32Array
          ? rawAudio.audio
          : new Float32Array(rawAudio.audio);
      const startSec = cursorSamples / sampleRate;
      const endSec = (cursorSamples + samples.length) / sampleRate;
      chunkTimings.push({ text: chunkText, startSec, endSec });
      cursorSamples += samples.length + Math.round((sampleRate * pauseMs) / 1000);
      audioChunks.push(samples);
    }

    const merged = concatAudioChunks(audioChunks, sampleRate, pauseMs);
    const synthesisMs = Math.round(performance.now() - startedAt);

    post(
      {
        type: 'generate-complete',
        requestId,
        audio: merged,
        sampleRate,
        synthesisMs,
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
      message: `Synthesis error: ${message}`,
    });
  } finally {
    if (activeRequestId === requestId) {
      activeRequestId = null;
    }
  }
}

self.onmessage = (event: MessageEvent<TtsWorkerRequest>) => {
  const msg = event.data;
  if (msg.type === 'load') {
    void loadModel(msg.backend, msg.dtype);
  } else if (msg.type === 'generate') {
    void generateSpeech(msg.requestId, msg.text, msg.voice, msg.speed);
  } else if (msg.type === 'cancel') {
    cancelledRequestIds.add(msg.requestId);
  } else if (msg.type === 'unload') {
    ttsInstance = null;
    loadedBackend = null;
    loadedDtype = null;
    activeRequestId = null;
    post({ type: 'unloaded' });
  }
};
