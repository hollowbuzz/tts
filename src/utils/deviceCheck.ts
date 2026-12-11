import type { DeviceCapabilities, ModelDtype, ResolvedBackend } from '../types/tts';

/**
 * Minimal valid WebAssembly module containing a v128.const SIMD instruction
 * so we can synchronously detect WASM SIMD support across all browsers.
 */
const WASM_SIMD_PROBE = new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
  0x01, 0x05, 0x01, 0x60, 0x00, 0x01, 0x7b,
  0x03, 0x02, 0x01, 0x00,
  0x0a, 0x16, 0x01, 0x14, 0x00,
  0xfd, 0x0c,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0x0b,
]);

function detectWasmSimd(): boolean {
  try {
    return typeof WebAssembly === 'object' && WebAssembly.validate(WASM_SIMD_PROBE);
  } catch {
    return false;
  }
}

function detectBrowserLabel(ua: string): string {
  if (/Edg\//.test(ua)) return 'Microsoft Edge';
  if (/Chrome\//.test(ua) && !/Edg\//.test(ua)) return 'Chrome / Chromium';
  if (/Firefox\//.test(ua)) return 'Firefox';
  if (/Safari\//.test(ua) && !/Chrome\//.test(ua)) return 'Safari';
  return 'Web Browser';
}

export async function probeDeviceCapabilities(): Promise<DeviceCapabilities> {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (typeof navigator !== 'undefined' &&
      navigator.platform === 'MacIntel' &&
      navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isMobile = isIOS || isAndroid || /Mobile/i.test(ua);
  const isSafari = /Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\//.test(ua);
  const browserLabel = detectBrowserLabel(ua);

  const wasm = typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function';
  const wasmSimd = wasm && detectWasmSimd();
  const sharedArrayBuffer = typeof SharedArrayBuffer !== 'undefined';
  const crossOriginIsolated =
    typeof self !== 'undefined' && Boolean(self.crossOriginIsolated);

  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
  const navWithMem = navigator as Navigator & { deviceMemory?: number };
  const memoryGB = typeof navWithMem.deviceMemory === 'number' ? navWithMem.deviceMemory : null;

  let webgpu = false;
  let webgpuAdapterName: string | null = null;
  let webgpuFp16 = false;

  try {
    const navGpu = navigator as Navigator & {
      gpu?: {
        requestAdapter: () => Promise<{
          features?: Set<string>;
          info?: {
            description?: string;
            architecture?: string;
            vendor?: string;
          };
        } | null>;
      };
    };

    if (navGpu.gpu) {
      const adapter = await navGpu.gpu.requestAdapter();
      if (adapter) {
        webgpu = true;
        webgpuFp16 = Boolean(adapter.features?.has('shader-f16'));
        const info = adapter.info;
        const parts = [info?.vendor, info?.architecture, info?.description]
          .filter((v): v is string => Boolean(v && v.trim()))
          .filter((v, idx, arr) => arr.indexOf(v) === idx);
        webgpuAdapterName = parts.length > 0 ? parts.join(' · ') : 'WebGPU Adapter Available';
      }
    }
  } catch {
    webgpu = false;
  }

  let storageQuotaMB: number | null = null;
  let storageUsageMB: number | null = null;
  try {
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      if (typeof est.quota === 'number') {
        storageQuotaMB = Math.round(est.quota / (1024 * 1024));
      }
      if (typeof est.usage === 'number') {
        storageUsageMB = Math.round(est.usage / (1024 * 1024));
      }
    }
  } catch {
    // Storage estimation can be restricted in private browsing
  }

  const notes: string[] = [];
  let recommendedBackend: ResolvedBackend = 'wasm';
  let recommendedDtype: ModelDtype = 'q8';
  let supportTier: DeviceCapabilities['supportTier'] = 'good';

  if (!wasm) {
    supportTier = 'unsupported';
    notes.push('WebAssembly is unavailable in this browser.');
  } else if (webgpu && !isMobile) {
    recommendedBackend = 'webgpu';
    // kokoro-js recommends fp32 on WebGPU for highest stability, or q4f16/fp16 when smaller download is preferred.
    // Default to fp32 on desktop WebGPU if RAM is unknown or >= 8GB, otherwise q4f16.
    recommendedDtype = memoryGB !== null && memoryGB < 8 ? 'q4f16' : 'fp32';
    supportTier = 'optimal';
    notes.push('WebGPU detected — GPU-accelerated synthesis is available for fast generation.');
    if (recommendedDtype === 'fp32') {
      notes.push('Tip: Switch to q8 (~93 MB) on WASM if you want a smaller initial download.');
    }
  } else {
    recommendedBackend = 'wasm';
    recommendedDtype = 'q8';
    supportTier = isIOS ? 'limited' : 'good';

    if (isMobile) {
      notes.push(
        'Mobile browser detected — WASM + q8 (~93 MB) is recommended to stay safely within mobile tab memory limits.'
      );
    } else if (!webgpu) {
      notes.push('WebGPU is not active here — running on WebAssembly (CPU) with q8 (~93 MB).');
    }

    if (!crossOriginIsolated) {
      notes.push(
        'Single-threaded WASM mode (standard on GitHub Pages without COOP/COEP headers) — still works reliably, just slightly slower per sentence.'
      );
    }
    if (!wasmSimd) {
      notes.push('WASM SIMD not detected — synthesis will be noticeably slower.');
      supportTier = 'limited';
    }
  }

  if (storageQuotaMB !== null && storageQuotaMB < 450) {
    notes.push(
      `Low browser cache quota (${storageQuotaMB} MB) — choose q8 (~93 MB) and avoid Private/Incognito mode for model caching.`
    );
  }

  return {
    webgpu,
    webgpuAdapterName,
    webgpuFp16,
    wasm,
    wasmSimd,
    sharedArrayBuffer,
    crossOriginIsolated,
    cores,
    memoryGB,
    storageQuotaMB,
    storageUsageMB,
    isMobile,
    isIOS,
    isSafari,
    browserLabel,
    recommendedBackend,
    recommendedDtype,
    supportTier,
    notes,
  };
}
