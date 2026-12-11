import {
  AudioWaveform,
  Cpu,
  ShieldCheck,
  Laptop,
  AlertTriangle,
  Loader2,
  HardDrive,
  Download,
  WifiOff,
} from 'lucide-react';
import { formatBytes } from '../utils/audio';
import type {
  DeviceCapabilities,
  EngineId,
  ModelStatus,
  ResolvedBackend,
} from '../types/tts';

interface HeaderProps {
  selectedEngine: EngineId;
  modelStatus: ModelStatus;
  activeBackend: ResolvedBackend | null;
  activeVariantLabel: string | null;
  capabilities: DeviceCapabilities | null;
  totalCachedBytes: number;
  isOnline: boolean;
  pwaReady: boolean;
  canInstallPwa: boolean;
  isStandalone: boolean;
  onInstallPwa: () => void;
  onOpenCacheManager: () => void;
  onOpenCompatibility: () => void;
}

export function Header({
  selectedEngine,
  modelStatus,
  activeBackend,
  activeVariantLabel,
  capabilities,
  totalCachedBytes,
  isOnline,
  pwaReady,
  canInstallPwa,
  isStandalone,
  onInstallPwa,
  onOpenCacheManager,
  onOpenCompatibility,
}: HeaderProps) {
  const engineTitle = selectedEngine === 'nabra' ? 'Nabra Arabic' : 'Kokoro-82M';

  const statusLabel = (() => {
    switch (modelStatus) {
      case 'loading':
        return `Loading ${engineTitle}…`;
      case 'ready':
        return `Ready · ${activeBackend?.toUpperCase() ?? 'WASM'} (${activeVariantLabel ?? ''})`;
      case 'generating':
        return 'Synthesizing Speech…';
      case 'error':
        return 'Engine Error';
      default:
        return `${engineTitle} Idle`;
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
                {pwaReady ? 'Offline PWA' : '100% On-Device'}
              </span>
              {!isOnline && (
                <span className="offline-pill">
                  <WifiOff size={12} />
                  Offline
                </span>
              )}
            </div>
            <p className="brand-subtitle">
              Offline Neural Speech Studio · Kokoro-82M (English) &amp; Nabra (Arabic)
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

          {canInstallPwa && !isStandalone && (
            <button
              type="button"
              className="install-pwa-btn"
              onClick={onInstallPwa}
              title="Install VoxLocal as an offline desktop or mobile app"
            >
              <Download size={14} />
              <span>Install App</span>
            </button>
          )}

          <button
            type="button"
            className="cache-trigger"
            onClick={onOpenCacheManager}
            title="Inspect or delete cached offline models"
          >
            <HardDrive size={14} />
            <span>
              {totalCachedBytes > 0 ? `Cache · ${formatBytes(totalCachedBytes)}` : 'Offline Cache'}
            </span>
          </button>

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
                : 'Checking…'}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
