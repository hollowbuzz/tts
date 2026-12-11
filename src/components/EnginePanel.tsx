import {
  Cpu,
  Download,
  HardDrive,
  Info,
  Loader2,
  Sparkles,
  Languages,
  AlertCircle,
  CheckCircle2,
  Trash2,
} from 'lucide-react';
import { formatBytes } from '../utils/audio';
import { NABRA_MODELS } from '../utils/voices';
import type {
  ComputeBackend,
  DeviceCapabilities,
  EngineId,
  FileProgress,
  ModelDtype,
  ModelStatus,
  NabraVariant,
  ResolvedBackend,
} from '../types/tts';

interface EnginePanelProps {
  selectedEngine: EngineId;
  onSelectEngine: (engine: EngineId) => void;
  // Kokoro props
  kokoroBackend: ComputeBackend;
  onChangeKokoroBackend: (backend: ComputeBackend) => void;
  kokoroDtype: ModelDtype;
  onChangeKokoroDtype: (dtype: ModelDtype) => void;
  kokoroStatus: ModelStatus;
  kokoroActiveBackend: ResolvedBackend | null;
  kokoroActiveDtype: ModelDtype | null;
  // Nabra props
  nabraBackend: ComputeBackend;
  onChangeNabraBackend: (backend: ComputeBackend) => void;
  nabraVariant: NabraVariant;
  onChangeNabraVariant: (variant: NabraVariant) => void;
  nabraNormalize: boolean;
  onChangeNabraNormalize: (normalize: boolean) => void;
  nabraStatus: ModelStatus;
  nabraActiveBackend: ResolvedBackend | null;
  nabraActiveVariant: NabraVariant | null;
  // Shared active engine state
  statusMessage: string;
  fallbackNote: string | null;
  errorMessage: string | null;
  fileProgress: Record<string, FileProgress>;
  capabilities: DeviceCapabilities | null;
  totalCachedBytes: number;
  onLoadCurrentModel: () => void;
  onOpenCacheManager: () => void;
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

const NABRA_OPTION_LIST = Object.values(NABRA_MODELS);

export function EnginePanel({
  selectedEngine,
  onSelectEngine,
  kokoroBackend,
  onChangeKokoroBackend,
  kokoroDtype,
  onChangeKokoroDtype,
  kokoroStatus,
  kokoroActiveBackend,
  kokoroActiveDtype,
  nabraBackend,
  onChangeNabraBackend,
  nabraVariant,
  onChangeNabraVariant,
  nabraNormalize,
  onChangeNabraNormalize,
  nabraStatus,
  nabraActiveBackend,
  nabraActiveVariant,
  statusMessage,
  fallbackNote,
  errorMessage,
  fileProgress,
  capabilities,
  totalCachedBytes,
  onLoadCurrentModel,
  onOpenCacheManager,
  onOpenCompatibility,
}: EnginePanelProps) {
  const isKokoro = selectedEngine === 'kokoro';
  const currentStatus = isKokoro ? kokoroStatus : nabraStatus;
  const currentBackend = isKokoro ? kokoroBackend : nabraBackend;
  const isBusy = currentStatus === 'loading' || currentStatus === 'generating';

  const isLoadedSameConfig = isKokoro
    ? kokoroStatus === 'ready' &&
      kokoroActiveDtype === kokoroDtype &&
      (kokoroBackend === 'auto' || kokoroActiveBackend === kokoroBackend)
    : nabraStatus === 'ready' &&
      nabraActiveVariant === nabraVariant &&
      (nabraBackend === 'auto' || nabraActiveBackend === nabraBackend);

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

  const selectedNabraMeta = NABRA_MODELS[nabraVariant];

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
          aria-selected={isKokoro}
          className={`engine-tab ${isKokoro ? 'active' : ''}`}
          onClick={() => onSelectEngine('kokoro')}
        >
          <Sparkles size={14} />
          <span>Kokoro-82M</span>
          <span className="mini-tag tag-live">EN</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={!isKokoro}
          className={`engine-tab ${!isKokoro ? 'active' : ''}`}
          onClick={() => onSelectEngine('nabra')}
        >
          <Languages size={14} />
          <span>Nabra نبرة</span>
          <span className="mini-tag tag-ar">AR</span>
        </button>
      </div>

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
                  disabled={disabled || isBusy}
                  className={`seg-btn ${currentBackend === opt ? 'active' : ''}`}
                  onClick={() =>
                    isKokoro ? onChangeKokoroBackend(opt) : onChangeNabraBackend(opt)
                  }
                  title={
                    disabled
                      ? 'WebGPU is not available in this browser'
                      : opt === 'auto'
                        ? 'Automatically picks the best compatible backend'
                        : undefined
                  }
                >
                  {opt === 'auto' ? 'Auto' : opt === 'webgpu' ? 'WebGPU' : 'WASM'}
                </button>
              );
            })}
          </div>
        </div>

        {isKokoro ? (
          <div className="control-group">
            <label htmlFor="dtype-select" className="control-label">
              Model Precision &amp; Size
            </label>
            <select
              id="dtype-select"
              className="studio-select"
              value={kokoroDtype}
              disabled={isBusy}
              onChange={(e) => onChangeKokoroDtype(e.target.value as ModelDtype)}
            >
              {DTYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label} — {opt.size}
                </option>
              ))}
            </select>
            <p className="field-hint">
              {DTYPE_OPTIONS.find((o) => o.value === kokoroDtype)?.note}. Cached offline after
              first download.
            </p>
          </div>
        ) : (
          <>
            <div className="control-group">
              <label htmlFor="nabra-variant-select" className="control-label">
                Arabic Model Variant (MSA)
              </label>
              <select
                id="nabra-variant-select"
                className="studio-select"
                value={nabraVariant}
                disabled={isBusy}
                onChange={(e) => onChangeNabraVariant(e.target.value as NabraVariant)}
              >
                {NABRA_OPTION_LIST.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label} — {opt.size}
                  </option>
                ))}
              </select>
              <p className="field-hint">{selectedNabraMeta.note}.</p>
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={nabraNormalize}
                disabled={isBusy}
                onChange={(e) => onChangeNabraNormalize(e.target.checked)}
              />
              <span>Strip [citations] &amp; Latin words before Arabic phonemization</span>
            </label>
          </>
        )}

        <button
          type="button"
          className={`engine-load-btn ${isLoadedSameConfig ? 'is-loaded' : ''}`}
          disabled={isBusy}
          onClick={onLoadCurrentModel}
        >
          {currentStatus === 'loading' ? (
            <>
              <Loader2 size={16} className="spin" />
              <span>Downloading &amp; Initializing…</span>
            </>
          ) : isLoadedSameConfig ? (
            <>
              <CheckCircle2 size={16} />
              <span>
                {isKokoro
                  ? `Loaded on ${kokoroActiveBackend?.toUpperCase()} (${kokoroActiveDtype?.toUpperCase()})`
                  : `Loaded on ${nabraActiveBackend?.toUpperCase()} (${
                      nabraActiveVariant ? NABRA_MODELS[nabraActiveVariant].shortLabel : ''
                    })`}
              </span>
            </>
          ) : (
            <>
              <Download size={16} />
              <span>
                {currentStatus === 'ready'
                  ? `Switch & Reload ${isKokoro ? 'Kokoro-82M' : 'Nabra Arabic'}`
                  : `Load ${isKokoro ? 'Kokoro-82M' : selectedNabraMeta.label}`}
              </span>
            </>
          )}
        </button>

        {currentStatus === 'loading' && (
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

        {errorMessage && currentStatus === 'error' && (
          <div className="notice-banner notice-error" role="alert">
            <AlertCircle size={15} />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="cache-inline-row">
          <div className="cache-footnote">
            <HardDrive size={13} />
            <span>
              {isKokoro ? (
                <>
                  Weights cached locally from <code>onnx-community/Kokoro-82M-v1.0-ONNX</code>.
                </>
              ) : (
                <>
                  Arabic MSA Kokoro fine-tune by <code>oddadmix</code> + in-browser{' '}
                  <code>espeak-ng</code> WASM G2P.
                </>
              )}
            </span>
          </div>
          <button
            type="button"
            className="manage-cache-link"
            onClick={onOpenCacheManager}
          >
            <Trash2 size={12} />
            <span>
              {totalCachedBytes > 0
                ? `Manage Cache (${formatBytes(totalCachedBytes)})`
                : 'Manage Cache'}
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}
