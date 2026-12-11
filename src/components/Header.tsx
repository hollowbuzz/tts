import { AudioWaveform, Cpu, ShieldCheck, Laptop, AlertTriangle, Loader2 } from 'lucide-react';
import type {
  DeviceCapabilities,
  ModelDtype,
  ModelStatus,
  ResolvedBackend,
} from '../types/tts';

interface HeaderProps {
  modelStatus: ModelStatus;
  activeBackend: ResolvedBackend | null;
  activeDtype: ModelDtype | null;
  capabilities: DeviceCapabilities | null;
  onOpenCompatibility: () => void;
}

export function Header({
  modelStatus,
  activeBackend,
  activeDtype,
  capabilities,
  onOpenCompatibility,
}: HeaderProps) {
  const statusLabel = (() => {
    switch (modelStatus) {
      case 'loading':
        return 'Loading Kokoro-82M…';
      case 'ready':
        return `Ready · ${activeBackend?.toUpperCase() ?? 'WASM'} (${activeDtype?.toUpperCase() ?? 'Q8'})`;
      case 'generating':
        return 'Synthesizing Speech…';
      case 'error':
        return 'Engine Error';
      default:
        return 'Model Idle (On-Demand)';
    }
  })();

  const tierClass =
    capabilities?.supportTier === 'optimal'
      ? 'badge-optimal'
      : capabilities?.supportTier === 'good'
        ? 'badge-good'
        : capabilities?.supportTier === 'limited'
          ? 'badge-limited'
          : 'badge-muted';

  return (
    <header className="app-header">
      <div className="header-inner">
        <div className="brand">
          <div className="brand-icon" aria-hidden="true">
            <AudioWaveform size={22} />
          </div>
          <div>
            <div className="brand-title-row">
              <h1>VoxLocal</h1>
              <span className="privacy-pill">
                <ShieldCheck size={13} />
                100% On-Device
              </span>
            </div>
            <p className="brand-subtitle">
              In-Browser Neural Text-to-Speech Studio · Kokoro-82M (WebGPU &amp; WASM)
            </p>
          </div>
        </div>

        <div className="header-actions">
          <div className={`status-pill status-${modelStatus}`} role="status" aria-live="polite">
            {modelStatus === 'loading' || modelStatus === 'generating' ? (
              <Loader2 size={14} className="spin" />
            ) : modelStatus === 'error' ? (
              <AlertTriangle size={14} />
            ) : (
              <span className="status-dot" />
            )}
            <span>{statusLabel}</span>
          </div>

          <button
            type="button"
            className={`compat-trigger ${tierClass}`}
            onClick={onOpenCompatibility}
            title="Inspect this device's WebGPU/WASM support and full requirements"
          >
            {capabilities?.webgpu ? <Cpu size={15} /> : <Laptop size={15} />}
            <span>
              {capabilities
                ? capabilities.webgpu
                  ? 'WebGPU Ready'
                  : capabilities.wasm
                    ? 'WASM Ready'
                    : 'Unsupported'
                : 'Checking Device…'}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
