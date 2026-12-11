import { Clock, Download, Play, Trash2 } from 'lucide-react';
import { formatDuration } from '../utils/audio';
import type { GeneratedClip } from '../types/tts';

interface HistoryListProps {
  clips: GeneratedClip[];
  activeClipId: string | null;
  mp3Encoding: boolean;
  mp3Bitrate: 128 | 192 | 320;
  onSelectClip: (clip: GeneratedClip) => void;
  onDownloadMp3: (clip: GeneratedClip, bitrate: 128 | 192 | 320) => void;
  onDeleteClip: (clipId: string) => void;
}

export function HistoryList({
  clips,
  activeClipId,
  mp3Encoding,
  mp3Bitrate,
  onSelectClip,
  onDownloadMp3,
  onDeleteClip,
}: HistoryListProps) {
  if (clips.length === 0) {
    return null;
  }

  return (
    <section className="panel history-panel" aria-label="Session Takes">
      <div className="panel-header">
        <div className="panel-title-group">
          <Clock size={16} className="accent-icon" />
          <h2>Session Takes</h2>
        </div>
        <span className="count-pill">{clips.length} saved in tab</span>
      </div>

      <ul className="history-list">
        {clips.map((clip) => {
          const isActive = clip.id === activeClipId;
          return (
            <li key={clip.id} className={`history-item ${isActive ? 'active' : ''}`}>
              <button
                type="button"
                className="history-main"
                onClick={() => onSelectClip(clip)}
              >
                <span className="history-play-icon" aria-hidden="true">
                  <Play size={13} fill="currentColor" />
                </span>
                <div className="history-copy">
                  <p className="history-text" dir="auto">{clip.text}</p>
                  <div className="history-meta mono">
                    <span className="history-voice">{clip.voiceName}</span>
                    <span>·</span>
                    <span>{formatDuration(clip.durationSec)}</span>
                    <span>·</span>
                    <span>
                      {clip.backend.toUpperCase()} {clip.variantLabel}
                    </span>
                  </div>
                </div>
              </button>

              <div className="history-actions">
                <button
                  type="button"
                  className="icon-btn"
                  disabled={mp3Encoding}
                  title={`Download MP3 (${mp3Bitrate} kbps)`}
                  aria-label="Download take as MP3"
                  onClick={() => onDownloadMp3(clip, mp3Bitrate)}
                >
                  <Download size={15} />
                </button>
                <button
                  type="button"
                  className="icon-btn danger-hover"
                  title="Remove take"
                  aria-label="Remove take"
                  onClick={() => onDeleteClip(clip.id)}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
