import { useEffect, useState } from 'react';
import {
  HardDrive,
  Trash2,
  X,
  RefreshCw,
  Wifi,
  WifiOff,
  Download,
  CheckCircle2,
  FolderArchive,
} from 'lucide-react';
import { formatBytes } from '../utils/audio';
import type { CacheBucketSummary } from '../utils/cacheManager';

interface CacheManagerModalProps {
  isOpen: boolean;
  buckets: CacheBucketSummary[];
  loading: boolean;
  isOnline: boolean;
  pwaReady: boolean;
  canInstallPwa: boolean;
  isStandalone: boolean;
  storageQuotaMB: number | null;
  onClose: () => void;
  onRefresh: () => void;
  onDeleteFile: (cacheName: string, url: string, engine: 'kokoro' | 'nabra' | 'runtime') => void;
  onDeleteBucket: (cacheName: string, engine: 'kokoro' | 'nabra' | 'runtime') => void;
  onClearAll: () => void;
  onInstallPwa: () => void;
}

export function CacheManagerModal({
  isOpen,
  buckets,
  loading,
  isOnline,
  pwaReady,
  canInstallPwa,
  isStandalone,
  storageQuotaMB,
  onClose,
  onRefresh,
  onDeleteFile,
  onDeleteBucket,
  onClearAll,
  onInstallPwa,
}: CacheManagerModalProps) {
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setConfirmClearAll(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const totalBytes = buckets.reduce((sum, b) => sum + b.totalBytes, 0);
  const totalFiles = buckets.reduce((sum, b) => sum + b.fileCount, 0);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cache-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <h2 id="cache-modal-title">Offline Mode &amp; Cached Models</h2>
            <p className="modal-subtitle">
              Inspect or delete locally stored neural TTS weights, voices, and offline runtime files
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close cache manager"
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {/* PWA & Offline Status Summary */}
          <div className="cache-status-strip">
            <div className="cache-stat-pill">
              {isOnline ? <Wifi size={15} className="ok-text" /> : <WifiOff size={15} className="warn-text" />}
              <span>{isOnline ? 'Online' : 'Offline Mode Active'}</span>
            </div>

            <div className="cache-stat-pill">
              <CheckCircle2 size={15} className={pwaReady ? 'ok-text' : 'muted-icon'} />
              <span>
                {pwaReady
                  ? 'App Shell Cached for Offline'
                  : 'Preparing Offline App Shell…'}
              </span>
            </div>

            <div className="cache-stat-pill mono">
              <HardDrive size={15} className="accent-icon" />
              <span>
                {formatBytes(totalBytes)} cached
                {storageQuotaMB ? ` / ${storageQuotaMB.toLocaleString()} MB quota` : ''}
              </span>
            </div>

            {canInstallPwa && !isStandalone && (
              <button
                type="button"
                className="apply-rec-btn"
                onClick={onInstallPwa}
              >
                <Download size={14} />
                Install App (PWA)
              </button>
            )}
          </div>

          <div className="cache-toolbar">
            <p className="cache-helper">
              Deleting cached models frees browser storage immediately. The PWA app shell stays
              installed; models will simply re-download next time you load them online.
            </p>
            <div className="cache-toolbar-actions">
              <button
                type="button"
                className="icon-btn"
                onClick={onRefresh}
                disabled={loading}
                title="Refresh cache sizes"
                aria-label="Refresh cache sizes"
              >
                <RefreshCw size={15} className={loading ? 'spin' : ''} />
              </button>

              {totalFiles > 0 && (
                confirmClearAll ? (
                  <div className="confirm-group">
                    <button
                      type="button"
                      className="danger-btn"
                      onClick={() => {
                        setConfirmClearAll(false);
                        onClearAll();
                      }}
                    >
                      Confirm Delete All ({formatBytes(totalBytes)})
                    </button>
                    <button
                      type="button"
                      className="secondary-btn"
                      onClick={() => setConfirmClearAll(false)}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="danger-outline-btn"
                    onClick={() => setConfirmClearAll(true)}
                  >
                    <Trash2 size={14} />
                    Delete All Cached Models
                  </button>
                )
              )}
            </div>
          </div>

          {/* Cache Buckets */}
          <div className="cache-buckets">
            {buckets.map((bucket) => (
              <div key={bucket.cacheName} className="cache-bucket-card">
                <div className="cache-bucket-header">
                  <div className="cache-bucket-title-wrap">
                    <FolderArchive size={16} className="accent-icon" />
                    <div>
                      <h3>{bucket.title}</h3>
                      <p className="cache-bucket-desc">{bucket.description}</p>
                    </div>
                  </div>
                  <div className="cache-bucket-right">
                    <span className="cache-size-badge mono">
                      {bucket.fileCount > 0
                        ? `${formatBytes(bucket.totalBytes)} · ${bucket.fileCount} ${
                            bucket.fileCount === 1 ? 'file' : 'files'
                          }`
                        : 'Not cached'}
                    </span>
                    {bucket.fileCount > 0 && (
                      <button
                        type="button"
                        className="danger-mini-btn"
                        onClick={() => onDeleteBucket(bucket.cacheName, bucket.engine)}
                        title={`Delete all files in ${bucket.title}`}
                      >
                        <Trash2 size={13} />
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                {bucket.files.length > 0 && (
                  <ul className="cache-file-list">
                    {bucket.files.map((file) => (
                      <li key={file.url} className="cache-file-row">
                        <span className="cache-file-name" title={file.url}>
                          {file.label}
                        </span>
                        <div className="cache-file-actions">
                          <span className="cache-file-size mono">
                            {formatBytes(file.sizeBytes)}
                          </span>
                          <button
                            type="button"
                            className="icon-btn danger-hover small-icon-btn"
                            onClick={() =>
                              onDeleteFile(bucket.cacheName, file.url, bucket.engine)
                            }
                            title={`Delete ${file.label}`}
                            aria-label={`Delete ${file.label}`}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
