import { useEffect } from 'react';
import {
  CheckCircle2,
  X,
  AlertTriangle,
  XCircle,
  Cpu,
  Languages,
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
              Live hardware check + compatibility matrix for Kokoro-82M (English) &amp; Nabra (Arabic)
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
              Device Support Matrix — Kokoro-82M (EN) &amp; Nabra (AR)
            </h3>
            <div className="matrix-table-wrap">
              <table className="matrix-table">
                <thead>
                  <tr>
                    <th>Device / Platform</th>
                    <th>Backend</th>
                    <th>Recommended Models</th>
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
                    <td>Kokoro FP32/Q8 · Nabra-82M INT8 or 7M</td>
                    <td>8 GB+ unified RAM. Fast offline synthesis &amp; PWA installable in Chrome/Edge/Safari.</td>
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
                    <td>Kokoro FP32/Q8 · Nabra-82M INT8</td>
                    <td>4 GB+ free RAM; Vulkan/DX12 GPU for WebGPU. WASM fallback works on any 64-bit CPU.</td>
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
                    <td>Kokoro Q8 (~93 MB) · Nabra-7M FP16 (~16 MB)</td>
                    <td>6 GB+ RAM recommended. Installable as a standalone offline PWA from Chrome.</td>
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
                    <td>Nabra-7M FP16 (~16 MB) · Kokoro Q8 (~93 MB)</td>
                    <td>Use Share → Add to Home Screen to install. Keep passages moderate to stay inside WebKit tab RAM caps.</td>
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
                    <td>Nabra-7M FP16 only</td>
                    <td>Larger 82M models may run out of memory on constrained devices.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* Offline PWA & Nabra Arabic */}
          <section className="compat-section two-col-notes">
            <div className="info-tile">
              <h4>
                <Globe size={15} />
                Offline PWA &amp; Cache Management
              </h4>
              <ul>
                <li>
                  <strong>Installable app:</strong> Includes a Web App Manifest and Workbox Service
                  Worker precaching the UI, Web Workers, and Arabic <code>espeak-ng</code> WASM.
                </li>
                <li>
                  <strong>100% Offline after first load:</strong> Model weights, voices, and the
                  ONNX Runtime WASM binary persist in browser Cache Storage.
                </li>
                <li>
                  <strong>Full storage control:</strong> Use <strong>Offline Cache</strong> in the
                  header to inspect exact file sizes and delete individual models anytime.
                </li>
              </ul>
            </div>

            <div className="info-tile">
              <h4>
                <Languages size={15} />
                Arabic TTS — Nabra (نبرة) Architecture
              </h4>
              <ul>
                <li>
                  <strong>Kokoro-based MSA fine-tune:</strong> Built from{' '}
                  <code>oddadmix/Nabra-82M-v0.1</code> (82M INT8/FP16) and{' '}
                  <code>Nabra-7M-Distill</code> (16–30 MB), outputting 24 kHz mono speech.
                </li>
                <li>
                  <strong>In-browser G2P:</strong> Runs Arabic <code>espeak-ng 1.52</code> WASM
                  locally with dedicated pharyngeal tokens for <code>ع</code> and <code>ح</code>.
                </li>
                <li>
                  <strong>Tashkeel tip:</strong> Vowelized Arabic text gives the most natural
                  pronunciation; unvowelized Arabic is phonemized automatically.
                </li>
              </ul>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
