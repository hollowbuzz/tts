import { useEffect } from 'react';
import {
  CheckCircle2,
  X,
  AlertTriangle,
  XCircle,
  Cpu,
  Smartphone,
  Laptop,
  Globe,
  Sparkles,
} from 'lucide-react';
import type {
  ComputeBackend,
  DeviceCapabilities,
  ModelDtype,
} from '../types/tts';

interface CompatibilityModalProps {
  isOpen: boolean;
  capabilities: DeviceCapabilities | null;
  onClose: () => void;
  onApplyRecommended: (backend: ComputeBackend, dtype: ModelDtype) => void;
}

export function CompatibilityModal({
  isOpen,
  capabilities,
  onClose,
  onApplyRecommended,
}: CompatibilityModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="compat-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <h2 id="compat-modal-title">Device Support &amp; Requirements</h2>
            <p className="modal-subtitle">
              Live hardware check + compatibility matrix for Kokoro-82M &amp; Qwen3-TTS
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {/* Live Device Scan */}
          <section className="compat-section">
            <div className="section-heading-row">
              <h3>
                <Cpu size={16} />
                Your Current Device &amp; Browser
              </h3>
              {capabilities && (
                <button
                  type="button"
                  className="apply-rec-btn"
                  onClick={() => {
                    onApplyRecommended(
                      capabilities.recommendedBackend,
                      capabilities.recommendedDtype
                    );
                    onClose();
                  }}
                >
                  <Sparkles size={14} />
                  Apply Recommended ({capabilities.recommendedBackend.toUpperCase()} ·{' '}
                  {capabilities.recommendedDtype.toUpperCase()})
                </button>
              )}
            </div>

            {capabilities ? (
              <>
                <div className="telemetry-grid">
                  <div className="telemetry-item">
                    <span className="tele-label">Browser</span>
                    <span className="tele-value">{capabilities.browserLabel}</span>
                  </div>
                  <div className="telemetry-item">
                    <span className="tele-label">WebGPU</span>
                    <span className={`tele-value ${capabilities.webgpu ? 'ok-text' : 'warn-text'}`}>
                      {capabilities.webgpu ? 'Supported' : 'Not Available'}
                    </span>
                    {capabilities.webgpuAdapterName && (
                      <span className="tele-sub">{capabilities.webgpuAdapterName}</span>
                    )}
                  </div>
                  <div className="telemetry-item">
                    <span className="tele-label">WebAssembly + SIMD</span>
                    <span
                      className={`tele-value ${capabilities.wasmSimd ? 'ok-text' : capabilities.wasm ? 'warn-text' : 'err-text'}`}
                    >
                      {capabilities.wasmSimd
                        ? 'WASM + SIMD'
                        : capabilities.wasm
                          ? 'WASM (No SIMD)'
                          : 'Unavailable'}
                    </span>
                  </div>
                  <div className="telemetry-item">
                    <span className="tele-label">CPU Threads / RAM</span>
                    <span className="tele-value">
                      {capabilities.cores} cores
                      {capabilities.memoryGB !== null ? ` · ~${capabilities.memoryGB} GB+` : ''}
                    </span>
                    <span className="tele-sub">
                      {capabilities.crossOriginIsolated
                        ? 'Multi-threaded WASM enabled'
                        : 'Single-thread WASM (standard GitHub Pages)'}
                    </span>
                  </div>
                  <div className="telemetry-item">
                    <span className="tele-label">Cache Storage Quota</span>
                    <span className="tele-value">
                      {capabilities.storageQuotaMB !== null
                        ? `${capabilities.storageQuotaMB.toLocaleString()} MB`
                        : 'Browser-managed'}
                    </span>
                    {capabilities.storageUsageMB !== null && (
                      <span className="tele-sub">
                        {capabilities.storageUsageMB.toLocaleString()} MB currently used
                      </span>
                    )}
                  </div>
                  <div className="telemetry-item">
                    <span className="tele-label">Recommended Setup</span>
                    <span className="tele-value ok-text">
                      {capabilities.recommendedBackend.toUpperCase()} +{' '}
                      {capabilities.recommendedDtype.toUpperCase()}
                    </span>
                  </div>
                </div>

                {capabilities.notes.length > 0 && (
                  <ul className="compat-notes">
                    {capabilities.notes.map((note, idx) => (
                      <li key={idx}>{note}</li>
                    ))}
                  </ul>
                )}
              </>
            ) : (
              <p className="muted-copy">Probing browser capabilities…</p>
            )}
          </section>

          {/* Device Matrix */}
          <section className="compat-section">
            <h3>
              <Laptop size={16} />
              Device Support Matrix — Kokoro-82M (In-Browser)
            </h3>
            <div className="matrix-table-wrap">
              <table className="matrix-table">
                <thead>
                  <tr>
                    <th>Device / Platform</th>
                    <th>Backend</th>
                    <th>Recommended Model</th>
                    <th>Requirements &amp; Notes</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <strong>macOS (Apple Silicon M1–M4)</strong>
                      <div className="table-sub">Chrome 113+, Edge, Safari 26+</div>
                    </td>
                    <td>
                      <span className="pill-ok">
                        <CheckCircle2 size={13} /> WebGPU / WASM
                      </span>
                    </td>
                    <td>FP32 (WebGPU) or Q8 (WASM)</td>
                    <td>8 GB+ unified RAM. Very fast (often 3x–10x faster than realtime).</td>
                  </tr>
                  <tr>
                    <td>
                      <strong>Windows / Linux Desktop</strong>
                      <div className="table-sub">Chrome 113+, Edge 113+, Firefox 141+</div>
                    </td>
                    <td>
                      <span className="pill-ok">
                        <CheckCircle2 size={13} /> WebGPU / WASM
                      </span>
                    </td>
                    <td>FP32 or Q4F16 (GPU) · Q8 (CPU)</td>
                    <td>4 GB+ free RAM; modern GPU (Vulkan/DX12) for WebGPU. WASM fallback works on any 64-bit CPU.</td>
                  </tr>
                  <tr>
                    <td>
                      <strong>Android Phones &amp; Tablets</strong>
                      <div className="table-sub">Chrome 121+ (Snapdragon / Tensor / Dimensity)</div>
                    </td>
                    <td>
                      <span className="pill-ok">
                        <CheckCircle2 size={13} /> WASM (or WebGPU)
                      </span>
                    </td>
                    <td>Q8 (~93 MB)</td>
                    <td>6 GB+ device RAM recommended. Uses ~300–600 MB tab memory in Q8 mode.</td>
                  </tr>
                  <tr>
                    <td>
                      <strong>iPhone &amp; iPad (iOS / iPadOS)</strong>
                      <div className="table-sub">Safari 16.4+ / iOS 17–26</div>
                    </td>
                    <td>
                      <span className="pill-warn">
                        <AlertTriangle size={13} /> WASM (Limited RAM)
                      </span>
                    </td>
                    <td>Q8 (~93 MB) only</td>
                    <td>iOS enforces strict per-tab WebKit memory caps (~1–1.5 GB). Keep text chunks moderate; avoid FP32.</td>
                  </tr>
                  <tr>
                    <td>
                      <strong>Older / Low-RAM (&lt;4 GB) or 32-bit</strong>
                      <div className="table-sub">Legacy browsers without WASM SIMD</div>
                    </td>
                    <td>
                      <span className="pill-err">
                        <XCircle size={13} /> Not Recommended
                      </span>
                    </td>
                    <td>—</td>
                    <td>May run out of memory or stall while loading the ONNX runtime.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* Hosting & Qwen3-TTS */}
          <section className="compat-section two-col-notes">
            <div className="info-tile">
              <h4>
                <Globe size={15} />
                GitHub Pages Hosting Notes
              </h4>
              <ul>
                <li>
                  <strong>100% static compatible:</strong> Built with relative paths (<code>base: &apos;./&apos;</code>) — no backend server needed.
                </li>
                <li>
                  <strong>Model weights:</strong> Fetched directly from Hugging Face Hub CDN (CORS enabled) and cached locally in the browser&apos;s Cache Storage (~93 MB for Q8).
                </li>
                <li>
                  <strong>COOP/COEP headers:</strong> GitHub Pages doesn&apos;t allow custom HTTP headers, so WASM automatically runs in single-threaded SIMD mode (completely reliable, zero crashes).
                </li>
              </ul>
            </div>

            <div className="info-tile">
              <h4>
                <Smartphone size={15} />
                Why Qwen3-TTS Needs Much Stronger Hardware
              </h4>
              <ul>
                <li>
                  <strong>Size:</strong> Even the smallest 0.6B variant splits into ~1.5–2.2 GB of ONNX graphs (Talker LLM + 16-codebook predictor + 12Hz vocoder).
                </li>
                <li>
                  <strong>Hardware:</strong> Demands WebGPU + 4–8 GB+ VRAM/RAM — exceeds mobile browser limits and standard WASM memory caps.
                </li>
                <li>
                  <strong>Best option today:</strong> Run Kokoro-82M directly in the browser, or host Qwen3-TTS on a local GPU server (CUDA / Apple MLX).
                </li>
              </ul>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
