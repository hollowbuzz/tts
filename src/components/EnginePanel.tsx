import {
  Cpu,
  Download,
  HardDrive,
  Info,
  Loader2,
  Sparkles,
  Zap,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { formatBytes } from '../utils/audio';
import type {
  ComputeBackend,
  DeviceCapabilities,
  EngineId,
  FileProgress,
  ModelDtype,
  ModelStatus,
  ResolvedBackend,
} from '../types/tts';

interface EnginePanelProps {
  selectedEngine: EngineId;
  onSelectEngine: (engine: EngineId) => void;
  backend: ComputeBackend;
  onChangeBackend: (backend: ComputeBackend) => void;
  dtype: ModelDtype;
  onChangeDtype: (dtype: ModelDtype) => void;
  modelStatus: ModelStatus;
  statusMessage: string;
  activeBackend: ResolvedBackend | null;
  activeDtype: ModelDtype | null;
  fallbackNote: string | null;
  errorMessage: string | null;
  fileProgress: Record<string, FileProgress>;
  capabilities: DeviceCapabilities | null;
  onLoadModel: () => void;
  onOpenCompatibility: () => void;
}

const DTYPE_OPTIONS: Array<{
  value: ModelDtype;
  label: string;
  size: string;
  note: string;
}> = [
  { value: 'q8', label: 'Q8 (8-bit)', size: '~93 MB', note: 'Best for WASM, mobile & fast first load' },
  { value: 'q4f16', label: 'Q4F16 (Hybrid)', size: '~155 MB', note: 'Compact quantized option for WebGPU' },
  { value: 'fp16', label: 'FP16 (Half)', size: '~163 MB', note: 'Half precision for f16-capable WebGPU GPUs' },
  { value: 'fp32', label: 'FP32 (Full)', size: '~326 MB', note: 'Highest quality & stability on desktop WebGPU' },
];

export function EnginePanel({
  selectedEngine,
  onSelectEngine,
  backend,
  onChangeBackend,
  dtype,
  onChangeDtype,
  modelStatus,
  statusMessage,
  activeBackend,
  activeDtype,
  fallbackNote,
  errorMessage,
  fileProgress,
  capabilities,
  onLoadModel,
  onOpenCompatibility,
}: EnginePanelProps) {
  const isLoadedSameConfig =
    modelStatus === 'ready' &&
    activeDtype === dtype &&
    (backend === 'auto' || activeBackend === backend);

  const progressEntries = Object.values(fileProgress);
  const aggregateProgress = (() => {
    if (progressEntries.length === 0) return null;
    const withTotals = progressEntries.filter((f) => f.total && f.total > 0);
    if (withTotals.length > 0) {
      const totalBytes = withTotals.reduce((acc, f) => acc + (f.total ?? 0), 0);
      const loadedBytes = withTotals.reduce((acc, f) => acc + (f.loaded ?? 0), 0);
      const pct = totalBytes > 0 ? Math.min(100, Math.round((loadedBytes / totalBytes) * 100)) : 0;
      return { pct, loadedBytes, totalBytes };
    }
    const avg =
      progressEntries.reduce((acc, f) => acc + f.progress, 0) / progressEntries.length;
    return { pct: Math.min(100, Math.round(avg)), loadedBytes: 0, totalBytes: 0 };
  })();

  return (
    <section className="panel engine-panel" aria-label="Speech Engine Configuration">
      <div className="panel-header">
        <div className="panel-title-group">
          <Cpu size={16} className="accent-icon" />
          <h2>Speech Engine</h2>
        </div>
        <button
          type="button"
          className="text-link-btn"
          onClick={onOpenCompatibility}
        >
          <Info size={14} />
          Requirements
        </button>
      </div>

      <div className="engine-tabs" role="tablist" aria-label="TTS Models">
        <button
          type="button"
          role="tab"
          aria-selected={selectedEngine === 'kokoro'}
          className={`engine-tab ${selectedEngine === 'kokoro' ? 'active' : ''}`}
          onClick={() => onSelectEngine('kokoro')}
        >
          <Sparkles size={14} />
          <span>Kokoro-82M</span>
          <span className="mini-tag tag-live">In-Browser</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={selectedEngine === 'qwen3'}
          className={`engine-tab ${selectedEngine === 'qwen3' ? 'active' : ''}`}
          onClick={() => onSelectEngine('qwen3')}
        >
          <Zap size={14} />
          <span>Qwen3-TTS</span>
          <span className="mini-tag tag-info">Status</span>
        </button>
      </div>

      {selectedEngine === 'kokoro' ? (
        <div className="engine-body">
          <div className="control-group">
            <label className="control-label">Compute Backend</label>
            <div className="segmented-control">
              {(['auto', 'webgpu', 'wasm'] as ComputeBackend[]).map((opt) => {
                const disabled = opt === 'webgpu' && capabilities !== null && !capabilities.webgpu;
                return (
                  <button
                    key={opt}
                    type="button"
                    disabled={disabled || modelStatus === 'loading' || modelStatus === 'generating'}
                    className={`seg-btn ${backend === opt ? 'active' : ''}`}
                    onClick={() => onChangeBackend(opt)}
                    title={
                      disabled
                        ? 'WebGPU is not available in this browser'
                        : opt === 'auto'
                          ? 'Automatically picks WebGPU when available, otherwise WASM'
                          : undefined
                    }
                  >
                    {opt === 'auto' ? 'Auto' : opt === 'webgpu' ? 'WebGPU' : 'WASM'}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="control-group">
            <label htmlFor="dtype-select" className="control-label">
              Model Precision &amp; Size
            </label>
            <select
              id="dtype-select"
              className="studio-select"
              value={dtype}
              disabled={modelStatus === 'loading' || modelStatus === 'generating'}
              onChange={(e) => onChangeDtype(e.target.value as ModelDtype)}
            >
              {DTYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label} — {opt.size}
                </option>
              ))}
            </select>
            <p className="field-hint">
              {DTYPE_OPTIONS.find((o) => o.value === dtype)?.note}. Cached automatically in your
              browser after the first download.
            </p>
          </div>

          <button
            type="button"
            className={`engine-load-btn ${isLoadedSameConfig ? 'is-loaded' : ''}`}
            disabled={modelStatus === 'loading' || modelStatus === 'generating'}
            onClick={onLoadModel}
          >
            {modelStatus === 'loading' ? (
              <>
                <Loader2 size={16} className="spin" />
                <span>Downloading &amp; Initializing…</span>
              </>
            ) : isLoadedSameConfig ? (
              <>
                <CheckCircle2 size={16} />
                <span>
                  Loaded on {activeBackend?.toUpperCase()} ({activeDtype?.toUpperCase()})
                </span>
              </>
            ) : (
              <>
                <Download size={16} />
                <span>
                  {modelStatus === 'ready'
                    ? 'Switch & Reload Kokoro-82M'
                    : 'Load Kokoro-82M Weights'}
                </span>
              </>
            )}
          </button>

          {modelStatus === 'loading' && (
            <div className="download-box" aria-live="polite">
              <div className="download-top">
                <span className="download-msg">
                  {aggregateProgress && aggregateProgress.pct >= 100
                    ? 'Compiling ONNX runtime in Web Worker…'
                    : statusMessage || 'Fetching ONNX model…'}
                </span>
                {aggregateProgress && (
                  <span className="mono">{aggregateProgress.pct}%</span>
                )}
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{ width: `${aggregateProgress?.pct ?? 8}%` }}
                />
              </div>
              {aggregateProgress && aggregateProgress.totalBytes > 0 && (
                <div className="download-meta mono">
                  <span>
                    {formatBytes(aggregateProgress.loadedBytes)} /{' '}
                    {formatBytes(aggregateProgress.totalBytes)}
                  </span>
                  <span>Cached for offline reuse</span>
                </div>
              )}
            </div>
          )}

          {fallbackNote && (
            <div className="notice-banner notice-info">
              <Info size={15} />
              <span>{fallbackNote}</span>
            </div>
          )}

          {errorMessage && modelStatus === 'error' && (
            <div className="notice-banner notice-error" role="alert">
              <AlertCircle size={15} />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="cache-footnote">
            <HardDrive size={13} />
            <span>
              Weights load from <code>onnx-community/Kokoro-82M-v1.0-ONNX</code> via Hugging Face
              Hub and run locally in a Web Worker.
            </span>
          </div>
        </div>
      ) : (
        <div className="engine-body qwen-status-card">
          <div className="qwen-header-badge">
            <AlertCircle size={16} />
            <span>Not practical for pure static WASM / GitHub Pages yet</span>
          </div>
          <p className="qwen-copy">
            <strong>Qwen3-TTS</strong> (0.6B / 1.7B) is a multi-stage autoregressive speech LLM +
            16-codebook predictor + 12Hz neural vocoder. Unlike Kokoro-82M, it does not yet have a
            lightweight <code>transformers.js</code> / WASM browser runtime.
          </p>

          <div className="mini-compare">
            <div className="compare-row compare-head">
              <span>Metric</span>
              <span>Kokoro-82M</span>
              <span>Qwen3-TTS 0.6B</span>
            </div>
            <div className="compare-row">
              <span>Download</span>
              <span className="ok-text">~93 MB (Q8)</span>
              <span className="warn-text">~1.5 – 2.2 GB</span>
            </div>
            <div className="compare-row">
              <span>Browser RAM</span>
              <span className="ok-text">~0.5 – 1.2 GB</span>
              <span className="warn-text">4 – 8 GB+ VRAM</span>
            </div>
            <div className="compare-row">
              <span>WASM / Mobile</span>
              <span className="ok-text">Supported</span>
              <span className="err-text">WebGPU Desktop only</span>
            </div>
            <div className="compare-row">
              <span>JS Runtime</span>
              <span className="ok-text">kokoro-js (Ready)</span>
              <span className="warn-text">Custom multi-ONNX</span>
            </div>
          </div>

          <p className="qwen-footnote">
            Experimental WebGPU-only ONNX exports exist (e.g.{' '}
            <code>onnx-community/Qwen3-TTS-12Hz-0.6B-CustomVoice</code>), but require gigabyte
            downloads and dedicated desktop GPUs. For reliable in-browser synthesis on GitHub Pages,
            use <strong>Kokoro-82M</strong>.
          </p>

          <button
            type="button"
            className="secondary-btn"
            onClick={() => onSelectEngine('kokoro')}
          >
            Switch back to Kokoro-82M
          </button>
        </div>
      )}
    </section>
  );
}
