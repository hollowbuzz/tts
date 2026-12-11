export interface CachedFileItem {
  cacheName: string;
  url: string;
  label: string;
  sizeBytes: number;
}

export interface CacheBucketSummary {
  cacheName: string;
  title: string;
  description: string;
  engine: 'kokoro' | 'nabra' | 'runtime';
  fileCount: number;
  totalBytes: number;
  files: CachedFileItem[];
}

export const MODEL_CACHE_BUCKETS: Array<{
  cacheName: string;
  title: string;
  description: string;
  engine: 'kokoro' | 'nabra' | 'runtime';
}> = [
  {
    cacheName: 'transformers-cache',
    title: 'Kokoro-82M Model Weights',
    description: 'ONNX weights and tokenizer files for English speech synthesis.',
    engine: 'kokoro',
  },
  {
    cacheName: 'kokoro-voices',
    title: 'Kokoro-82M Voice Embeddings',
    description: 'Cached voice style vectors (af_heart, bm_george, etc.).',
    engine: 'kokoro',
  },
  {
    cacheName: 'nabra-tts',
    title: 'Nabra Arabic Models & Voicepack',
    description: 'Nabra-82M / Nabra-7M Arabic ONNX weights and MSA voicepack.',
    engine: 'nabra',
  },
  {
    cacheName: 'ort-wasm-runtime',
    title: 'ONNX Runtime WebAssembly',
    description: 'Cached .wasm / .mjs inference runtime for 100% offline execution.',
    engine: 'runtime',
  },
];

function friendlyFileLabel(url: string): string {
  try {
    const parsed = new URL(url);
    const filename = parsed.pathname.split('/').pop() || url;
    if (filename === 'model_quantized.onnx') return 'Kokoro-82M Q8 (model_quantized.onnx)';
    if (filename === 'model_q4f16.onnx') return 'Kokoro-82M Q4F16 (model_q4f16.onnx)';
    if (filename === 'model_fp16.onnx' && parsed.pathname.includes('Kokoro')) {
      return 'Kokoro-82M FP16 (model_fp16.onnx)';
    }
    if (filename === 'model.onnx' && parsed.pathname.includes('Kokoro')) {
      return 'Kokoro-82M FP32 (model.onnx)';
    }
    if (filename === 'nabra_int8.onnx' || filename === 'model.int8.onnx') {
      return 'Nabra-82M Arabic INT8';
    }
    if (filename === 'nabra_fp16.onnx') return 'Nabra-82M Arabic FP16';
    if (filename === 'model_fp16.onnx' && parsed.pathname.includes('Nabra')) {
      return 'Nabra-7M Arabic Distill FP16';
    }
    if (filename === 'model.onnx' && parsed.pathname.includes('Nabra')) {
      return 'Nabra-7M Arabic Distill FP32';
    }
    if (filename === 'af_msa.bin' || filename === 'voices.bin') {
      return 'Nabra Arabic MSA Voicepack';
    }
    if (filename.endsWith('.bin')) {
      return `Voice embedding (${filename})`;
    }
    return filename;
  } catch {
    return url;
  }
}

async function measureResponseSize(res: Response): Promise<number> {
  const headerLen = Number(res.headers.get('content-length'));
  if (Number.isFinite(headerLen) && headerLen > 0) {
    return headerLen;
  }
  try {
    const blob = await res.clone().blob();
    return blob.size;
  } catch {
    return 0;
  }
}

export async function inspectModelCaches(): Promise<CacheBucketSummary[]> {
  if (typeof caches === 'undefined') {
    return MODEL_CACHE_BUCKETS.map((b) => ({
      ...b,
      fileCount: 0,
      totalBytes: 0,
      files: [],
    }));
  }

  const existingNames = new Set(await caches.keys());
  const summaries: CacheBucketSummary[] = [];

  for (const bucket of MODEL_CACHE_BUCKETS) {
    if (!existingNames.has(bucket.cacheName)) {
      summaries.push({
        ...bucket,
        fileCount: 0,
        totalBytes: 0,
        files: [],
      });
      continue;
    }

    try {
      const cache = await caches.open(bucket.cacheName);
      const requests = await cache.keys();
      const files: CachedFileItem[] = [];
      let totalBytes = 0;

      for (const req of requests) {
        const res = await cache.match(req);
        const sizeBytes = res ? await measureResponseSize(res) : 0;
        totalBytes += sizeBytes;
        files.push({
          cacheName: bucket.cacheName,
          url: req.url,
          label: friendlyFileLabel(req.url),
          sizeBytes,
        });
      }

      files.sort((a, b) => b.sizeBytes - a.sizeBytes);
      summaries.push({
        ...bucket,
        fileCount: files.length,
        totalBytes,
        files,
      });
    } catch {
      summaries.push({
        ...bucket,
        fileCount: 0,
        totalBytes: 0,
        files: [],
      });
    }
  }

  return summaries;
}

export async function deleteCachedFile(cacheName: string, url: string): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  const cache = await caches.open(cacheName);
  return cache.delete(url);
}

export async function deleteCacheBucket(cacheName: string): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  return caches.delete(cacheName);
}

export async function clearAllModelCaches(): Promise<void> {
  if (typeof caches === 'undefined') return;
  await Promise.all(
    MODEL_CACHE_BUCKETS.map((bucket) => caches.delete(bucket.cacheName).catch(() => false))
  );
}
