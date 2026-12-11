import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Zap,
  Subtitles,
  Maximize2,
  Minimize2,
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  X,
  Eye,
  Type,
} from 'lucide-react';
import {
  findActiveWordIndex,
  formatDuration,
  splitWordForOrp,
  type WordCueItem,
} from '../utils/audio';
import type { GeneratedClip } from '../types/tts';

export type AdhdDisplayMode = 'flash' | 'subtitles';
type FontScale = 'sm' | 'md' | 'lg' | 'xl';

interface AdhdReaderProps {
  clip: GeneratedClip;
  cues: WordCueItem[];
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  playbackRate: number;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onExitFullscreen: () => void;
  onClose: () => void;
  onTogglePlay: () => void;
  onSeek: (timeSec: number) => void;
  onSkip: (deltaSec: number) => void;
  onChangePlaybackRate: (rate: number) => void;
}

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2] as const;

function renderBionicWord(word: string, enabled: boolean, isRtl: boolean) {
  if (!enabled || isRtl) return word;
  const match = word.match(/^([^A-Za-z0-9]*)([A-Za-z0-9'’-]+)(.*)$/);
  if (!match) return word;
  const [, leading, core, trailing] = match;
  if (core.length <= 1) return word;
  const splitAt = Math.max(1, Math.ceil(core.length * 0.45));
  return (
    <>
      {leading}
      <strong className="bionic-head">{core.slice(0, splitAt)}</strong>
      <span className="bionic-tail">{core.slice(splitAt)}</span>
      {trailing}
    </>
  );
}

export function AdhdReader({
  clip,
  cues,
  currentTime,
  duration,
  isPlaying,
  playbackRate,
  isFullscreen,
  onToggleFullscreen,
  onExitFullscreen,
  onClose,
  onTogglePlay,
  onSeek,
  onSkip,
  onChangePlaybackRate,
}: AdhdReaderProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const activeWordElRef = useRef<HTMLButtonElement | null>(null);
  const subtitleScrollRef = useRef<HTMLDivElement | null>(null);

  const [displayMode, setDisplayMode] = useState<AdhdDisplayMode>('flash');
  const [wordsPerFlash, setWordsPerFlash] = useState<1 | 2 | 3>(1);
  const [fontScale, setFontScale] = useState<FontScale>('lg');
  const [showContextLine, setShowContextLine] = useState(true);
  const [bionicBold, setBionicBold] = useState(true);
  const [syncOffsetMs, setSyncOffsetMs] = useState(0);

  const isClipRtl = useMemo(
    () => clip.engine === 'nabra' || cues.some((c) => c.isRtl),
    [clip.engine, cues]
  );

  // Sync browser Fullscreen API with isFullscreen prop (with clean CSS fallback if unavailable)
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    if (isFullscreen) {
      if (document.fullscreenElement !== el && typeof el.requestFullscreen === 'function') {
        void el.requestFullscreen().catch(() => {
          // Fallback to CSS fixed-viewport fullscreen (e.g. iOS Safari or headless browser)
        });
      }
    } else if (document.fullscreenElement === el && typeof document.exitFullscreen === 'function') {
      void document.exitFullscreen().catch(() => {});
    }
  }, [isFullscreen]);

  // Listen for native Escape / browser fullscreen exit
  useEffect(() => {
    const handleFsChange = () => {
      if (!document.fullscreenElement && isFullscreen) {
        onExitFullscreen();
      }
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, [isFullscreen, onExitFullscreen]);

  // Keyboard shortcuts when in Fullscreen Focus Mode
  useEffect(() => {
    if (!isFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onExitFullscreen();
      } else if (e.key === ' ') {
        e.preventDefault();
        onTogglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        onSkip(-5);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        onSkip(5);
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        onExitFullscreen();
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setDisplayMode((prev) => (prev === 'flash' ? 'subtitles' : 'flash'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen, onExitFullscreen, onSkip, onTogglePlay]);

  const effectiveTime = Math.max(0, currentTime + syncOffsetMs / 1000);
  const activeIdx = useMemo(
    () => findActiveWordIndex(cues, effectiveTime),
    [cues, effectiveTime]
  );

  // Smoothly keep the active word centered inside the Subtitles scroll container
  useEffect(() => {
    if (displayMode !== 'subtitles') return;
    const wordEl = activeWordElRef.current;
    const container = subtitleScrollRef.current;
    if (!wordEl || !container) return;

    const targetScrollTop =
      wordEl.offsetTop - container.clientHeight / 2 + wordEl.clientHeight / 2;
    container.scrollTo({
      top: Math.max(0, targetScrollTop),
      behavior: isPlaying ? 'smooth' : 'auto',
    });
  }, [activeIdx, displayMode, isPlaying, isFullscreen]);

  // Compute current RSVP flash group (1, 2, or 3 words)
  const flashGroup = useMemo(() => {
    if (cues.length === 0 || activeIdx < 0) return null;
    const groupStart = Math.floor(activeIdx / wordsPerFlash) * wordsPerFlash;
    const groupEnd = Math.min(cues.length, groupStart + wordsPerFlash);
    const activeWords = cues.slice(groupStart, groupEnd);
    const prevWords = cues.slice(Math.max(0, groupStart - 4), groupStart);
    const nextWords = cues.slice(groupEnd, Math.min(cues.length, groupEnd + 5));
    return {
      key: `${clip.id}-${groupStart}-${wordsPerFlash}`,
      activeWords,
      prevWords,
      nextWords,
    };
  }, [activeIdx, clip.id, cues, wordsPerFlash]);

  const handleProgressBarClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (duration <= 0) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      onSeek(ratio * duration);
    },
    [duration, onSeek]
  );

  const progressPct = duration > 0 ? Math.max(0, Math.min(100, (currentTime / duration) * 100)) : 0;

  return (
    <div
      ref={stageRef}
      className={`adhd-stage scale-${fontScale} ${isFullscreen ? 'is-fullscreen' : ''}`}
      role="region"
      aria-label="ADHD Listen and Read Focus Mode"
    >
      {/* Top Control Ribbon */}
      <div className="adhd-toolbar">
        <div className="adhd-toolbar-left">
          <span className="adhd-badge">
            <Zap size={13} />
            ADHD Focus
          </span>

          <div className="pill-group" role="group" aria-label="Reading style">
            <button
              type="button"
              className={`filter-pill ${displayMode === 'flash' ? 'active' : ''}`}
              onClick={() => setDisplayMode('flash')}
            >
              <Zap size={12} />
              Word Flash
            </button>
            <button
              type="button"
              className={`filter-pill ${displayMode === 'subtitles' ? 'active' : ''}`}
              onClick={() => setDisplayMode('subtitles')}
            >
              <Subtitles size={12} />
              Subtitles
            </button>
          </div>

          {displayMode === 'flash' ? (
            <div className="pill-group" role="group" aria-label="Words per flash">
              {([1, 2, 3] as const).map((count) => (
                <button
                  key={count}
                  type="button"
                  className={`filter-pill ${wordsPerFlash === count ? 'active' : ''}`}
                  onClick={() => setWordsPerFlash(count)}
                  title={`Show ${count} ${count === 1 ? 'word' : 'words'} at a time`}
                >
                  {count}w
                </button>
              ))}
            </div>
          ) : (
            !isClipRtl && (
              <button
                type="button"
                className={`adhd-toggle-chip ${bionicBold ? 'active' : ''}`}
                onClick={() => setBionicBold((v) => !v)}
                title="Bold opening letters of words to anchor eye tracking"
              >
                <Type size={12} />
                Bionic
              </button>
            )
          )}

          {displayMode === 'flash' && (
            <button
              type="button"
              className={`adhd-toggle-chip ${showContextLine ? 'active' : ''}`}
              onClick={() => setShowContextLine((v) => !v)}
              title="Toggle surrounding context preview line"
            >
              <Eye size={12} />
              Context
            </button>
          )}
        </div>

        <div className="adhd-toolbar-right">
          <div className="pill-group" role="group" aria-label="Text size">
            {(['sm', 'md', 'lg', 'xl'] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                className={`filter-pill ${fontScale === sz ? 'active' : ''}`}
                onClick={() => setFontScale(sz)}
              >
                {sz.toUpperCase()}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="adhd-fs-btn"
            onClick={onToggleFullscreen}
            title={isFullscreen ? 'Exit Fullscreen (Esc)' : 'Fullscreen Focus Mode (F)'}
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            <span>{isFullscreen ? 'Exit' : 'Fullscreen'}</span>
          </button>

          {!isFullscreen && (
            <button
              type="button"
              className="icon-btn small-icon-btn"
              onClick={onClose}
              title="Close ADHD Focus Mode"
              aria-label="Close ADHD Focus Mode"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Center Stage: Word Flash OR Synced Subtitles */}
      {displayMode === 'flash' ? (
        <div
          className="adhd-flash-arena"
          dir={isClipRtl ? 'rtl' : 'ltr'}
          onClick={onTogglePlay}
          title="Click stage to Play / Pause"
        >
          <div className="adhd-reticle-top" aria-hidden="true" />

          {flashGroup ? (
            <div key={flashGroup.key} className="adhd-flash-word" aria-live="off">
              {wordsPerFlash === 1 && !flashGroup.activeWords[0].isRtl ? (
                (() => {
                  const orp = splitWordForOrp(flashGroup.activeWords[0].text);
                  if (!orp) return flashGroup.activeWords[0].text;
                  return (
                    <span className="orp-word">
                      <span className="orp-prefix">{orp.prefix}</span>
                      <span className="orp-focus">{orp.focus}</span>
                      <span className="orp-suffix">{orp.suffix}</span>
                    </span>
                  );
                })()
              ) : (
                <span className="flash-multi-word">
                  {flashGroup.activeWords.map((w) => w.text).join(' ')}
                </span>
              )}
            </div>
          ) : (
            <div className="adhd-flash-word adhd-placeholder">Press Play</div>
          )}

          <div className="adhd-reticle-bottom" aria-hidden="true" />

          {showContextLine && flashGroup && (
            <div className="adhd-context-line" dir={isClipRtl ? 'rtl' : 'ltr'}>
              <span className="ctx-past">
                {flashGroup.prevWords.map((w) => w.text).join(' ')}
              </span>
              <span className="ctx-current">
                {flashGroup.activeWords.map((w) => w.text).join(' ')}
              </span>
              <span className="ctx-next">
                {flashGroup.nextWords.map((w) => w.text).join(' ')}
              </span>
            </div>
          )}

          {!isPlaying && (
            <span className="adhd-hint-pill">
              Click anywhere or press Space to {currentTime > 0.05 ? 'resume' : 'play'}
            </span>
          )}
        </div>
      ) : (
        <div
          ref={subtitleScrollRef}
          className="adhd-subtitles-arena"
          dir={isClipRtl ? 'rtl' : 'ltr'}
        >
          <div className="adhd-subtitles-flow">
            {cues.map((cue, idx) => {
              const stateClass =
                idx === activeIdx
                  ? 'word-active'
                  : idx < activeIdx
                    ? 'word-past'
                    : 'word-upcoming';
              return (
                <button
                  key={cue.id}
                  ref={idx === activeIdx ? activeWordElRef : null}
                  type="button"
                  className={`subtitle-word ${stateClass}`}
                  onClick={() => onSeek(cue.startSec)}
                  title={`Jump to ${formatDuration(cue.startSec)}`}
                >
                  {renderBionicWord(cue.text, bionicBold, cue.isRtl)}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Compact Word Counter & Timing Nudge (Inline) or Full Transport HUD (Fullscreen) */}
      {isFullscreen ? (
        <div className="adhd-fs-hud">
          <div
            className="adhd-fs-progress"
            role="slider"
            aria-label="Playback progress"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(currentTime)}
            onClick={handleProgressBarClick}
          >
            <div className="adhd-fs-progress-fill" style={{ width: `${progressPct}%` }} />
          </div>

          <div className="adhd-fs-controls">
            <div className="transport-group">
              <button
                type="button"
                className="icon-btn"
                onClick={() => onSkip(-5)}
                aria-label="Rewind 5 seconds"
              >
                <RotateCcw size={17} />
              </button>
              <button
                type="button"
                className="play-btn"
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? (
                  <Pause size={20} fill="currentColor" />
                ) : (
                  <Play size={20} fill="currentColor" />
                )}
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => onSkip(5)}
                aria-label="Forward 5 seconds"
              >
                <RotateCw size={17} />
              </button>

              <div className="time-readout mono">
                <span className="time-current">{formatDuration(currentTime)}</span>
                <span className="time-sep">/</span>
                <span className="time-total">{formatDuration(duration)}</span>
              </div>
            </div>

            <div className="adhd-fs-right">
              <span className="adhd-word-counter mono">
                Word {Math.max(1, activeIdx + 1)} / {cues.length}
              </span>

              <div className="rate-pills" role="group" aria-label="Playback speed">
                {PLAYBACK_RATES.map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    className={`rate-pill ${playbackRate === rate ? 'active' : ''}`}
                    onClick={() => onChangePlaybackRate(rate)}
                  >
                    {rate}x
                  </button>
                ))}
              </div>

              <span className="adhd-shortcuts-hint mono">
                Space · ←/→ · M mode · Esc exit
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="adhd-inline-footer">
          <span className="adhd-word-counter mono">
            Word {Math.max(1, activeIdx + 1)} / {cues.length} ·{' '}
            {displayMode === 'subtitles'
              ? 'Click any word to jump'
              : 'Click word stage to play/pause'}
          </span>

          <label className="adhd-sync-control mono" title="Fine-tune subtitle sync offset">
            <span>Sync {syncOffsetMs >= 0 ? `+${syncOffsetMs}` : syncOffsetMs}ms</span>
            <input
              type="range"
              min={-300}
              max={300}
              step={25}
              value={syncOffsetMs}
              onChange={(e) => setSyncOffsetMs(Number(e.target.value))}
            />
          </label>
        </div>
      )}
    </div>
  );
}
