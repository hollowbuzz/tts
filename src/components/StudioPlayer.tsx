import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Repeat,
  Volume2,
  VolumeX,
  Download,
  FileAudio,
  Loader2,
  AudioLines,
  Zap,
  Maximize2,
} from 'lucide-react';
import { buildWordCues, formatDuration } from '../utils/audio';
import { AdhdReader } from './AdhdReader';
import type { GeneratedClip } from '../types/tts';

interface StudioPlayerProps {
  clip: GeneratedClip | null;
  mp3Encoding: boolean;
  mp3Progress: number;
  mp3Bitrate: 128 | 192 | 320;
  onChangeMp3Bitrate: (bitrate: 128 | 192 | 320) => void;
  onDownloadMp3: (clip: GeneratedClip, bitrate: 128 | 192 | 320) => void;
  onDownloadWav: (clip: GeneratedClip) => void;
}

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2] as const;

export function StudioPlayer({
  clip,
  mp3Encoding,
  mp3Progress,
  mp3Bitrate,
  onChangeMp3Bitrate,
  onDownloadMp3,
  onDownloadWav,
}: StudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.95);
  const [isMuted, setIsMuted] = useState(false);
  const [isLooping, setIsLooping] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [canvasSize, setCanvasSize] = useState({ width: 640, height: 96 });
  const [adhdOpen, setAdhdOpen] = useState(false);
  const [adhdFullscreen, setAdhdFullscreen] = useState(false);

  const wordCues = useMemo(() => {
    if (!clip) return [];
    return buildWordCues(clip.pcm, clip.sampleRate, clip.chunkTimings, clip.text);
  }, [clip]);

  // Reset player state when active clip changes
  useEffect(() => {
    const audio = audioRef.current;
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(clip?.durationSec ?? 0);
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
      audio.playbackRate = playbackRate;
      audio.volume = isMuted ? 0 : volume;
      audio.loop = isLooping;
    }
  }, [clip?.id]);

  // Sync audio element attributes
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = isMuted ? 0 : volume;
  }, [volume, isMuted]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.loop = isLooping;
  }, [isLooping]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = playbackRate;
  }, [playbackRate]);

  // Smooth 60fps playhead tracking while playing
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    const tick = () => {
      const audio = audioRef.current;
      if (audio) {
        setCurrentTime(audio.currentTime);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  // Keep canvas crisp on resize
  useEffect(() => {
    const wrap = canvasWrapRef.current;
    if (!wrap) return;
    const updateSize = () => {
      const rect = wrap.getBoundingClientRect();
      if (rect.width > 0) {
        setCanvasSize({ width: Math.floor(rect.width), height: 96 });
      }
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [clip?.id]);

  // Render high-DPI waveform canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const { width, height } = canvasSize;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.clearRect(0, 0, width, height);

    const peaks = clip?.peaks ?? new Array(96).fill(0.08);
    const barCount = peaks.length;
    const gap = Math.max(1.5, Math.min(3, width / (barCount * 3.5)));
    const barWidth = Math.max(2, (width - gap * (barCount - 1)) / barCount);
    const totalW = barCount * barWidth + (barCount - 1) * gap;
    const startX = (width - totalW) / 2;
    const centerY = height / 2;
    const maxBarH = height * 0.84;

    const progress = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;

    // Subtle center axis line
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.fillRect(0, centerY - 0.5, width, 1);

    // Draw amplitude bars
    for (let i = 0; i < barCount; i++) {
      const barCenterRatio = (i + 0.5) / barCount;
      const x = startX + i * (barWidth + gap);
      const amp = peaks[i];
      const barH = Math.max(4, amp * maxBarH);
      const y = centerY - barH / 2;
      const radius = Math.min(barWidth / 2, 3);

      const isPlayed = clip !== null && barCenterRatio <= progress;
      const isHovered =
        clip !== null && hoverRatio !== null && barCenterRatio <= hoverRatio && !isPlayed;

      if (!clip) {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
      } else if (isPlayed) {
        const grad = ctx.createLinearGradient(0, y, 0, y + barH);
        grad.addColorStop(0, '#fcd34d');
        grad.addColorStop(0.5, '#f59e0b');
        grad.addColorStop(1, '#d97706');
        ctx.fillStyle = grad;
      } else if (isHovered) {
        ctx.fillStyle = 'rgba(245, 158, 11, 0.42)';
      } else {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.30)';
      }

      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, barH, radius);
      ctx.fill();
    }

    // Playhead cursor
    if (clip && duration > 0) {
      const px = Math.max(1, Math.min(width - 1, progress * width));
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(px - 1, 4, 2, height - 8);
    }

    // Hover hairline
    if (clip && hoverRatio !== null) {
      const hx = Math.max(0, Math.min(width, hoverRatio * width));
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.fillRect(hx - 0.5, 4, 1, height - 8);
    }
  }, [clip, canvasSize, currentTime, duration, hoverRatio]);

  const seekByClientX = useCallback(
    (clientX: number) => {
      const wrap = canvasWrapRef.current;
      const audio = audioRef.current;
      if (!wrap || !audio || !clip || duration <= 0) return;
      const rect = wrap.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const nextTime = ratio * duration;
      audio.currentTime = nextTime;
      setCurrentTime(nextTime);
    },
    [clip, duration]
  );

  const togglePlay = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || !clip) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      try {
        if (audio.ended || (duration > 0 && audio.currentTime >= duration - 0.02)) {
          audio.currentTime = 0;
          setCurrentTime(0);
        }
        await audio.play();
        setIsPlaying(true);
      } catch (err) {
        console.error('Playback error:', err);
        setIsPlaying(false);
      }
    }
  }, [clip, duration, isPlaying]);

  const skipBy = useCallback(
    (deltaSeconds: number) => {
      const audio = audioRef.current;
      if (!audio || !clip || duration <= 0) return;
      const next = Math.max(0, Math.min(duration, audio.currentTime + deltaSeconds));
      audio.currentTime = next;
      setCurrentTime(next);
    },
    [clip, duration]
  );

  const seekToTime = useCallback(
    (timeSec: number) => {
      const audio = audioRef.current;
      if (!audio || !clip || duration <= 0) return;
      const clamped = Math.max(0, Math.min(duration, timeSec));
      audio.currentTime = clamped;
      setCurrentTime(clamped);
    },
    [clip, duration]
  );

  const realtimeFactor =
    clip && clip.synthesisMs > 0
      ? (clip.durationSec / (clip.synthesisMs / 1000)).toFixed(1)
      : null;

  return (
    <section
      className={`panel studio-player ${clip ? 'has-clip' : 'is-empty'}`}
      aria-label="Audio Studio Player"
    >
      <audio
        ref={audioRef}
        src={clip?.wavUrl}
        preload="auto"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onEnded={() => {
          if (!isLooping) {
            setIsPlaying(false);
            setCurrentTime(duration);
          }
        }}
        onPause={() => setIsPlaying(false)}
        onPlay={() => setIsPlaying(true)}
      />

      <div className="player-header">
        <div className="panel-title-group">
          <AudioLines size={17} className="accent-icon" />
          <h2>Studio Player</h2>
          {clip && (
            <span className="player-voice-badge">
              {clip.voiceName} · {clip.speed.toFixed(2).replace(/\.00$/, '')}x
            </span>
          )}
        </div>

        <div className="player-header-right">
          {clip && (
            <div className="adhd-header-actions">
              <button
                type="button"
                className={`adhd-launch-btn ${adhdOpen ? 'active' : ''}`}
                onClick={() => {
                  if (adhdOpen) {
                    setAdhdFullscreen(false);
                    setAdhdOpen(false);
                  } else {
                    setAdhdOpen(true);
                  }
                }}
                aria-pressed={adhdOpen}
                title="Listen + Read with flashing words or synced subtitles"
              >
                <Zap size={13} />
                <span>ADHD Mode</span>
              </button>

              <button
                type="button"
                className="icon-btn small-icon-btn"
                onClick={() => {
                  setAdhdOpen(true);
                  setAdhdFullscreen(true);
                }}
                title="Open ADHD Mode in Fullscreen"
                aria-label="Open ADHD Mode in Fullscreen"
              >
                <Maximize2 size={13} />
              </button>
            </div>
          )}

          {clip && (
            <div className="player-stats mono">
              <span>{(clip.synthesisMs / 1000).toFixed(2)}s gen</span>
              {realtimeFactor && (
                <>
                  <span>·</span>
                  <span className="rt-badge">{realtimeFactor}x RT</span>
                </>
              )}
              <span>·</span>
              <span>
                {clip.backend.toUpperCase()} {clip.variantLabel}
              </span>
            </div>
          )}
        </div>
      </div>

      {clip && adhdOpen && (
        <AdhdReader
          clip={clip}
          cues={wordCues}
          currentTime={currentTime}
          duration={duration}
          isPlaying={isPlaying}
          playbackRate={playbackRate}
          isFullscreen={adhdFullscreen}
          onToggleFullscreen={() => setAdhdFullscreen((prev) => !prev)}
          onExitFullscreen={() => setAdhdFullscreen(false)}
          onClose={() => {
            setAdhdFullscreen(false);
            setAdhdOpen(false);
          }}
          onTogglePlay={() => void togglePlay()}
          onSeek={seekToTime}
          onSkip={skipBy}
          onChangePlaybackRate={setPlaybackRate}
        />
      )}

      {clip ? (
        <>
          {!adhdOpen && (
            <p className="player-snippet" dir="auto" title={clip.text}>
              “{clip.text}”
            </p>
          )}
          {clip.phonemes && (
            <div className="phoneme-readout mono" title="IPA phonemes fed to Nabra">
              <span className="phoneme-tag">IPA</span>
              <span className="phoneme-text">{clip.phonemes}</span>
            </div>
          )}
        </>
      ) : (
        <p className="player-empty-copy">
          Synthesize a script above to inspect its waveform, play it back with speed &amp; scrub
          controls, and export an MP3.
        </p>
      )}

      {/* Interactive Waveform Scrub Timeline */}
      <div
        ref={canvasWrapRef}
        className={`waveform-stage ${clip ? 'interactive' : ''}`}
        role="slider"
        aria-label="Audio playback timeline"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(currentTime)}
        tabIndex={clip ? 0 : -1}
        onPointerDown={(e) => {
          if (!clip) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setIsDragging(true);
          seekByClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (!clip) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          setHoverRatio(ratio);
          if (isDragging) {
            seekByClientX(e.clientX);
          }
        }}
        onPointerUp={(e) => {
          if (isDragging) {
            e.currentTarget.releasePointerCapture(e.pointerId);
            setIsDragging(false);
          }
        }}
        onPointerLeave={() => {
          setHoverRatio(null);
          setIsDragging(false);
        }}
        onKeyDown={(e) => {
          if (!clip) return;
          if (e.key === ' ') {
            e.preventDefault();
            void togglePlay();
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            skipBy(-5);
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            skipBy(5);
          }
        }}
      >
        <canvas ref={canvasRef} className="waveform-canvas" />
        {clip && hoverRatio !== null && duration > 0 && (
          <div
            className="waveform-tooltip mono"
            style={{ left: `${Math.max(5, Math.min(95, hoverRatio * 100))}%` }}
          >
            {formatDuration(hoverRatio * duration)}
          </div>
        )}
      </div>

      {/* Transport & Controls */}
      <div className="player-controls-row">
        <div className="transport-group">
          <button
            type="button"
            className="icon-btn"
            disabled={!clip}
            onClick={() => skipBy(-5)}
            title="Rewind 5 seconds"
            aria-label="Rewind 5 seconds"
          >
            <RotateCcw size={17} />
          </button>

          <button
            type="button"
            className="play-btn"
            disabled={!clip}
            onClick={() => void togglePlay()}
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
          </button>

          <button
            type="button"
            className="icon-btn"
            disabled={!clip}
            onClick={() => skipBy(5)}
            title="Forward 5 seconds"
            aria-label="Forward 5 seconds"
          >
            <RotateCw size={17} />
          </button>

          <button
            type="button"
            className={`icon-btn ${isLooping ? 'is-active' : ''}`}
            disabled={!clip}
            onClick={() => setIsLooping((prev) => !prev)}
            title={isLooping ? 'Disable loop' : 'Loop playback'}
            aria-label="Toggle loop"
            aria-pressed={isLooping}
          >
            <Repeat size={16} />
          </button>

          <div className="time-readout mono">
            <span className="time-current">{formatDuration(currentTime)}</span>
            <span className="time-sep">/</span>
            <span className="time-total">{formatDuration(duration)}</span>
          </div>
        </div>

        <div className="secondary-controls">
          <div className="rate-pills" role="group" aria-label="Playback speed">
            {PLAYBACK_RATES.map((rate) => (
              <button
                key={rate}
                type="button"
                disabled={!clip}
                className={`rate-pill ${playbackRate === rate ? 'active' : ''}`}
                onClick={() => setPlaybackRate(rate)}
              >
                {rate}x
              </button>
            ))}
          </div>

          <div className="volume-control">
            <button
              type="button"
              className="icon-btn"
              disabled={!clip}
              onClick={() => setIsMuted((m) => !m)}
              aria-label={isMuted ? 'Unmute' : 'Mute'}
            >
              {isMuted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={isMuted ? 0 : volume}
              disabled={!clip}
              aria-label="Volume"
              className="volume-slider"
              onChange={(e) => {
                const next = parseFloat(e.target.value);
                setVolume(next);
                if (next > 0 && isMuted) setIsMuted(false);
              }}
            />
          </div>
        </div>
      </div>

      {/* Export Bar (MP3 + WAV) */}
      <div className="export-bar">
        <div className="bitrate-group">
          <span className="export-label">MP3 Quality</span>
          <div className="pill-group" role="group" aria-label="MP3 bitrate">
            {([128, 192, 320] as const).map((kbps) => (
              <button
                key={kbps}
                type="button"
                disabled={!clip || mp3Encoding}
                className={`filter-pill ${mp3Bitrate === kbps ? 'active' : ''}`}
                onClick={() => onChangeMp3Bitrate(kbps)}
              >
                {kbps}k
              </button>
            ))}
          </div>
        </div>

        <div className="export-actions">
          <button
            type="button"
            className="download-wav-btn"
            disabled={!clip}
            onClick={() => clip && onDownloadWav(clip)}
            title="Download lossless 24 kHz PCM WAV"
          >
            <FileAudio size={15} />
            <span>WAV</span>
          </button>

          <button
            type="button"
            className="download-mp3-btn"
            disabled={!clip || mp3Encoding}
            onClick={() => clip && onDownloadMp3(clip, mp3Bitrate)}
          >
            {mp3Encoding ? (
              <>
                <Loader2 size={16} className="spin" />
                <span>Encoding MP3… {mp3Progress}%</span>
              </>
            ) : (
              <>
                <Download size={16} />
                <span>Download MP3 ({mp3Bitrate} kbps)</span>
              </>
            )}
          </button>
        </div>
      </div>
    </section>
  );
}
