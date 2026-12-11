import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  Square,
  Trash2,
  Gauge,
  AlertCircle,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import TtsWorker from './workers/tts.worker?worker';
import Mp3Worker from './workers/mp3.worker?worker';
import { Header } from './components/Header';
import { EnginePanel } from './components/EnginePanel';
import { VoicePicker } from './components/VoicePicker';
import { StudioPlayer } from './components/StudioPlayer';
import { HistoryList } from './components/HistoryList';
import { CompatibilityModal } from './components/CompatibilityModal';
import { probeDeviceCapabilities } from './utils/deviceCheck';
import {
  encodeWavBlob,
  extractWaveformPeaks,
  splitTextIntoChunks,
} from './utils/audio';
import { getVoiceById, SAMPLE_PROMPTS } from './utils/voices';
import type {
  ComputeBackend,
  DeviceCapabilities,
  EngineId,
  FileProgress,
  GeneratedClip,
  ModelDtype,
  ModelStatus,
  Mp3WorkerResponse,
  ResolvedBackend,
  SynthProgress,
  TtsWorkerResponse,
} from './types/tts';

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function makeFilename(voiceId: string, ext: 'mp3' | 'wav'): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  return `voxlocal-${voiceId}-${stamp}.${ext}`;
}

export default function App() {
  const [capabilities, setCapabilities] = useState<DeviceCapabilities | null>(null);
  const [selectedEngine, setSelectedEngine] = useState<EngineId>('kokoro');
  const [backend, setBackend] = useState<ComputeBackend>('auto');
  const [dtype, setDtype] = useState<ModelDtype>('q8');

  const [modelStatus, setModelStatus] = useState<ModelStatus>('idle');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [activeBackend, setActiveBackend] = useState<ResolvedBackend | null>(null);
  const [activeDtype, setActiveDtype] = useState<ModelDtype | null>(null);
  const [fallbackNote, setFallbackNote] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fileProgress, setFileProgress] = useState<Record<string, FileProgress>>({});

  const [text, setText] = useState<string>(SAMPLE_PROMPTS[0].text);
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>('af_heart');
  const [speed, setSpeed] = useState<number>(1.0);
  const [synthProgress, setSynthProgress] = useState<SynthProgress | null>(null);

  const [clips, setClips] = useState<GeneratedClip[]>([]);
  const [activeClipId, setActiveClipId] = useState<string | null>(null);

  const [mp3Encoding, setMp3Encoding] = useState(false);
  const [mp3Progress, setMp3Progress] = useState(0);
  const [mp3Bitrate, setMp3Bitrate] = useState<128 | 192 | 320>(192);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [compatOpen, setCompatOpen] = useState(false);

  const ttsWorkerRef = useRef<Worker | null>(null);
  const mp3WorkerRef = useRef<Worker | null>(null);
  const currentGenRef = useRef<{
    requestId: string;
    text: string;
    voiceId: string;
    speed: number;
    startedAt: number;
  } | null>(null);
  const pendingSynthAfterLoadRef = useRef<{
    text: string;
    voiceId: string;
    speed: number;
  } | null>(null);
  const mp3TargetMetaRef = useRef<{ requestId: string; voiceId: string } | null>(null);
  const activeBackendRef = useRef<ResolvedBackend>('wasm');
  const activeDtypeRef = useRef<ModelDtype>('q8');
  const clipsRef = useRef<GeneratedClip[]>([]);
  clipsRef.current = clips;

  const showToast = useCallback((kind: 'success' | 'error', message: string) => {
    setToast({ kind, text: message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Probe browser / hardware capabilities once on mount
  useEffect(() => {
    let active = true;
    void probeDeviceCapabilities().then((caps) => {
      if (!active) return;
      setCapabilities(caps);
    });
    return () => {
      active = false;
    };
  }, []);

  const dispatchGenerate = useCallback(
    (promptText: string, voiceId: string, rate: number) => {
      const worker = ttsWorkerRef.current;
      if (!worker) return;
      const requestId = `gen-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      currentGenRef.current = {
        requestId,
        text: promptText,
        voiceId,
        speed: rate,
        startedAt: performance.now(),
      };
      setModelStatus('generating');
      setErrorMessage(null);
      setSynthProgress({
        currentChunk: 1,
        totalChunks: Math.max(1, splitTextIntoChunks(promptText, 260).length),
        chunkText: promptText.slice(0, 80),
        elapsedMs: 0,
      });
      worker.postMessage({
        type: 'generate',
        requestId,
        text: promptText,
        voice: voiceId,
        speed: rate,
      });
    },
    []
  );

  // Initialize TTS & MP3 Web Workers
  useEffect(() => {
    const ttsWorker = new TtsWorker();
    const mp3Worker = new Mp3Worker();
    ttsWorkerRef.current = ttsWorker;
    mp3WorkerRef.current = mp3Worker;

    ttsWorker.onmessage = (event: MessageEvent<TtsWorkerResponse>) => {
      const msg = event.data;
      switch (msg.type) {
        case 'load-status':
          setStatusMessage(msg.message);
          break;
        case 'load-progress':
          setFileProgress((prev) => {
            const existing = prev[msg.file];
            const total = msg.total ?? existing?.total;
            const loaded =
              msg.loaded ??
              (msg.status === 'done' || msg.status === 'ready' ? total : existing?.loaded);
            return {
              ...prev,
              [msg.file]: {
                file: msg.file,
                status: msg.status,
                progress: msg.progress,
                loaded,
                total,
              },
            };
          });
          break;
        case 'ready': {
          setActiveBackend(msg.backend);
          setActiveDtype(msg.dtype);
          activeBackendRef.current = msg.backend;
          activeDtypeRef.current = msg.dtype;
          setFallbackNote(msg.fallbackNote ?? null);
          setErrorMessage(null);
          setStatusMessage('');
          setModelStatus('ready');

          const pending = pendingSynthAfterLoadRef.current;
          if (pending) {
            pendingSynthAfterLoadRef.current = null;
            dispatchGenerate(pending.text, pending.voiceId, pending.speed);
          } else {
            showToast(
              'success',
              `Kokoro-82M ready on ${msg.backend.toUpperCase()} (${msg.dtype.toUpperCase()})`
            );
          }
          break;
        }
        case 'generate-progress':
          if (currentGenRef.current?.requestId === msg.requestId) {
            setSynthProgress({
              currentChunk: msg.currentChunk,
              totalChunks: msg.totalChunks,
              chunkText: msg.chunkText,
              elapsedMs: Math.round(performance.now() - currentGenRef.current.startedAt),
            });
          }
          break;
        case 'generate-complete': {
          const meta = currentGenRef.current;
          if (!meta || meta.requestId !== msg.requestId) break;
          currentGenRef.current = null;
          setSynthProgress(null);
          setModelStatus('ready');

          const pcm = msg.audio;
          const sampleRate = msg.sampleRate || 24000;
          const wavBlob = encodeWavBlob(pcm, sampleRate);
          const wavUrl = URL.createObjectURL(wavBlob);
          const peaks = extractWaveformPeaks(pcm, 116);
          const voiceInfo = getVoiceById(meta.voiceId);

          const newClip: GeneratedClip = {
            id: msg.requestId,
            text: meta.text,
            voiceId: meta.voiceId,
            voiceName: voiceInfo.name,
            speed: meta.speed,
            createdAt: Date.now(),
            durationSec: pcm.length / sampleRate,
            sampleRate,
            pcm,
            wavUrl,
            peaks,
            synthesisMs: msg.synthesisMs,
            backend: activeBackendRef.current,
            dtype: activeDtypeRef.current,
          };

          setClips((prev) => [newClip, ...prev]);
          setActiveClipId(newClip.id);
          showToast(
            'success',
            `Synthesized ${newClip.durationSec.toFixed(1)}s of speech with ${voiceInfo.name}`
          );
          break;
        }
        case 'generate-cancelled':
          currentGenRef.current = null;
          setSynthProgress(null);
          setModelStatus('ready');
          break;
        case 'error':
          pendingSynthAfterLoadRef.current = null;
          currentGenRef.current = null;
          setSynthProgress(null);
          setErrorMessage(msg.message);
          setModelStatus(msg.phase === 'load' ? 'error' : 'ready');
          showToast('error', msg.message);
          break;
      }
    };

    ttsWorker.onerror = (err: ErrorEvent) => {
      pendingSynthAfterLoadRef.current = null;
      currentGenRef.current = null;
      setSynthProgress(null);
      const message = err.message || 'TTS Worker crashed unexpectedly.';
      setErrorMessage(message);
      setModelStatus('error');
      showToast('error', message);
    };

    mp3Worker.onmessage = (event: MessageEvent<Mp3WorkerResponse>) => {
      const msg = event.data;
      if (msg.type === 'progress') {
        setMp3Progress(msg.progress);
      } else if (msg.type === 'complete') {
        const meta = mp3TargetMetaRef.current;
        mp3TargetMetaRef.current = null;
        setMp3Encoding(false);
        setMp3Progress(0);

        const blob = new Blob([msg.mp3Buffer], { type: 'audio/mpeg' });
        const filename = makeFilename(meta?.voiceId ?? 'audio', 'mp3');
        triggerBlobDownload(blob, filename);
        showToast(
          'success',
          `Downloaded ${filename} (${msg.bitrateKbps} kbps · ${(blob.size / 1024).toFixed(0)} KB)`
        );
      } else if (msg.type === 'error') {
        mp3TargetMetaRef.current = null;
        setMp3Encoding(false);
        setMp3Progress(0);
        showToast('error', msg.message);
      }
    };

    mp3Worker.onerror = (err: ErrorEvent) => {
      mp3TargetMetaRef.current = null;
      setMp3Encoding(false);
      setMp3Progress(0);
      showToast('error', err.message || 'MP3 encoder worker error.');
    };

    return () => {
      ttsWorker.terminate();
      mp3Worker.terminate();
      for (const clip of clipsRef.current) {
        URL.revokeObjectURL(clip.wavUrl);
      }
    };
  }, [dispatchGenerate, showToast]);

  const handleLoadModel = useCallback(
    (overrideBackend?: ComputeBackend, overrideDtype?: ModelDtype) => {
      const worker = ttsWorkerRef.current;
      if (!worker) return;
      const targetBackend = overrideBackend ?? backend;
      const targetDtype = overrideDtype ?? dtype;

      setModelStatus('loading');
      setErrorMessage(null);
      setFallbackNote(null);
      setFileProgress({});
      setStatusMessage(
        `Initializing Kokoro-82M (${targetDtype.toUpperCase()})…`
      );

      worker.postMessage({
        type: 'load',
        backend: targetBackend,
        dtype: targetDtype,
      });
    },
    [backend, dtype]
  );

  const handleBackendChange = useCallback((nextBackend: ComputeBackend) => {
    setBackend(nextBackend);
    if (nextBackend === 'webgpu') {
      setDtype((curr) => (curr === 'q8' ? 'fp32' : curr));
    } else if (nextBackend === 'wasm') {
      setDtype((curr) => (curr === 'fp16' || curr === 'q4f16' ? 'q8' : curr));
    }
  }, []);

  const handleApplyRecommended = useCallback(
    (recBackend: ComputeBackend, recDtype: ModelDtype) => {
      setBackend(recBackend);
      setDtype(recDtype);
      showToast(
        'success',
        `Applied recommended settings: ${recBackend.toUpperCase()} + ${recDtype.toUpperCase()}`
      );
    },
    [showToast]
  );

  const handleSynthesize = useCallback(() => {
    const trimmed = text.trim();
    if (!trimmed) {
      showToast('error', 'Enter some text to synthesize first.');
      return;
    }

    if (selectedEngine !== 'kokoro') {
      setSelectedEngine('kokoro');
    }

    if (modelStatus === 'ready') {
      dispatchGenerate(trimmed, selectedVoiceId, speed);
      return;
    }

    if (modelStatus === 'idle' || modelStatus === 'error') {
      pendingSynthAfterLoadRef.current = {
        text: trimmed,
        voiceId: selectedVoiceId,
        speed,
      };
      handleLoadModel();
    }
  }, [
    dispatchGenerate,
    handleLoadModel,
    modelStatus,
    selectedEngine,
    selectedVoiceId,
    showToast,
    speed,
    text,
  ]);

  const handleCancelGeneration = useCallback(() => {
    const worker = ttsWorkerRef.current;
    const active = currentGenRef.current;
    if (worker && active) {
      worker.postMessage({ type: 'cancel', requestId: active.requestId });
    }
  }, []);

  const handleDownloadMp3 = useCallback(
    (clip: GeneratedClip, bitrate: 128 | 192 | 320) => {
      const worker = mp3WorkerRef.current;
      if (!worker || mp3Encoding) return;
      const requestId = `mp3-${Date.now()}`;
      mp3TargetMetaRef.current = { requestId, voiceId: clip.voiceId };
      setMp3Encoding(true);
      setMp3Progress(5);

      // Transfer a fresh copy so clip.pcm remains reusable for subsequent exports
      const pcmCopy = new Float32Array(clip.pcm);
      worker.postMessage(
        {
          requestId,
          pcm: pcmCopy,
          sampleRate: clip.sampleRate,
          bitrateKbps: bitrate,
        },
        [pcmCopy.buffer]
      );
    },
    [mp3Encoding]
  );

  const handleDownloadWav = useCallback(
    (clip: GeneratedClip) => {
      const wavBlob = encodeWavBlob(clip.pcm, clip.sampleRate);
      const filename = makeFilename(clip.voiceId, 'wav');
      triggerBlobDownload(wavBlob, filename);
      showToast(
        'success',
        `Downloaded ${filename} (24 kHz PCM · ${(wavBlob.size / 1024).toFixed(0)} KB)`
      );
    },
    [showToast]
  );

  const handleDeleteClip = useCallback((clipId: string) => {
    setClips((prev) => {
      const target = prev.find((c) => c.id === clipId);
      if (target) {
        URL.revokeObjectURL(target.wavUrl);
      }
      const next = prev.filter((c) => c.id !== clipId);
      setActiveClipId((curr) => (curr === clipId ? (next[0]?.id ?? null) : curr));
      return next;
    });
  }, []);

  const activeClip = useMemo(
    () => clips.find((c) => c.id === activeClipId) ?? null,
    [clips, activeClipId]
  );

  const selectedVoice = useMemo(() => getVoiceById(selectedVoiceId), [selectedVoiceId]);
  const estimatedChunks = useMemo(() => splitTextIntoChunks(text, 260).length, [text]);
  const wordCount = useMemo(() => {
    const t = text.trim();
    return t ? t.split(/\s+/).length : 0;
  }, [text]);

  return (
    <div className="app-shell">
      <Header
        modelStatus={modelStatus}
        activeBackend={activeBackend}
        activeDtype={activeDtype}
        capabilities={capabilities}
        onOpenCompatibility={() => setCompatOpen(true)}
      />

      <main className="studio-layout">
        {/* Left Primary Column: Composer + Studio Player + Session Takes */}
        <div className="primary-col">
          <section className="panel composer-panel" aria-label="Script Composer">
            <div className="panel-header">
              <div className="panel-title-group">
                <Sparkles size={16} className="accent-icon" />
                <h2>Script Composer</h2>
              </div>
              <div className="sample-chips" aria-label="Sample prompts">
                {SAMPLE_PROMPTS.map((sample) => (
                  <button
                    key={sample.label}
                    type="button"
                    className="sample-chip"
                    disabled={modelStatus === 'generating'}
                    onClick={() => {
                      setText(sample.text);
                      setSelectedVoiceId(sample.voice);
                    }}
                  >
                    {sample.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="textarea-wrap">
              <textarea
                id="tts-script-input"
                className="script-textarea"
                rows={6}
                placeholder="Type or paste any text to synthesize into natural neural speech directly inside your browser…"
                value={text}
                disabled={modelStatus === 'generating'}
                onChange={(e) => setText(e.target.value)}
              />
              <div className="textarea-footer">
                <div className="script-metrics mono">
                  <span>{text.length.toLocaleString()} chars</span>
                  <span>·</span>
                  <span>{wordCount} words</span>
                  <span>·</span>
                  <span>
                    {estimatedChunks} {estimatedChunks === 1 ? 'chunk' : 'chunks'}
                  </span>
                </div>
                {text.length > 0 && (
                  <button
                    type="button"
                    className="clear-btn"
                    disabled={modelStatus === 'generating'}
                    onClick={() => setText('')}
                  >
                    <Trash2 size={13} />
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="composer-controls">
              <div className="composer-meta-controls">
                <div className="active-voice-chip">
                  <span className="chip-label">Voice</span>
                  <strong>{selectedVoice.name}</strong>
                  <span className="chip-sub">
                    {selectedVoice.accent === 'American' ? 'US' : 'UK'} · {selectedVoice.gender}
                  </span>
                </div>

                <label className="speed-control">
                  <span className="speed-label">
                    <Gauge size={14} />
                    Speed <strong className="mono">{speed.toFixed(2)}x</strong>
                  </span>
                  <input
                    type="range"
                    min={0.6}
                    max={1.8}
                    step={0.05}
                    value={speed}
                    disabled={modelStatus === 'generating'}
                    onChange={(e) => setSpeed(parseFloat(e.target.value))}
                  />
                </label>
              </div>

              <div className="composer-cta-group">
                {modelStatus === 'generating' ? (
                  <button
                    type="button"
                    className="cancel-btn"
                    onClick={handleCancelGeneration}
                  >
                    <Square size={15} fill="currentColor" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="synthesize-btn"
                    disabled={modelStatus === 'loading' || text.trim().length === 0}
                    onClick={handleSynthesize}
                  >
                    {modelStatus === 'loading' ? (
                      <>
                        <Loader2 size={17} className="spin" />
                        <span>Loading Model…</span>
                      </>
                    ) : (
                      <>
                        <Sparkles size={17} />
                        <span>
                          {modelStatus === 'ready'
                            ? 'Synthesize Speech'
                            : 'Load & Synthesize'}
                        </span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {modelStatus === 'generating' && synthProgress && (
              <div className="synth-progress-bar" aria-live="polite">
                <div className="download-top">
                  <span>
                    Synthesizing chunk <strong>{synthProgress.currentChunk}</strong> of{' '}
                    <strong>{synthProgress.totalChunks}</strong>
                  </span>
                  <span className="mono">
                    {Math.round(
                      ((synthProgress.currentChunk - 0.5) / synthProgress.totalChunks) * 100
                    )}
                    %
                  </span>
                </div>
                <div className="progress-track">
                  <div
                    className="progress-fill progress-indeterminate"
                    style={{
                      width: `${Math.max(
                        12,
                        Math.round(
                          (synthProgress.currentChunk / synthProgress.totalChunks) * 100
                        )
                      )}%`,
                    }}
                  />
                </div>
                <p className="chunk-preview">“{synthProgress.chunkText}”</p>
              </div>
            )}
          </section>

          <StudioPlayer
            clip={activeClip}
            mp3Encoding={mp3Encoding}
            mp3Progress={mp3Progress}
            mp3Bitrate={mp3Bitrate}
            onChangeMp3Bitrate={setMp3Bitrate}
            onDownloadMp3={handleDownloadMp3}
            onDownloadWav={handleDownloadWav}
          />

          <HistoryList
            clips={clips}
            activeClipId={activeClipId}
            mp3Encoding={mp3Encoding}
            mp3Bitrate={mp3Bitrate}
            onSelectClip={(clip) => setActiveClipId(clip.id)}
            onDownloadMp3={handleDownloadMp3}
            onDeleteClip={handleDeleteClip}
          />
        </div>

        {/* Right Sidebar: Engine Config + Voice Library */}
        <aside className="sidebar-col">
          <EnginePanel
            selectedEngine={selectedEngine}
            onSelectEngine={setSelectedEngine}
            backend={backend}
            onChangeBackend={handleBackendChange}
            dtype={dtype}
            onChangeDtype={setDtype}
            modelStatus={modelStatus}
            statusMessage={statusMessage}
            activeBackend={activeBackend}
            activeDtype={activeDtype}
            fallbackNote={fallbackNote}
            errorMessage={errorMessage}
            fileProgress={fileProgress}
            capabilities={capabilities}
            onLoadModel={() => handleLoadModel()}
            onOpenCompatibility={() => setCompatOpen(true)}
          />

          <VoicePicker
            selectedVoiceId={selectedVoiceId}
            onSelectVoice={setSelectedVoiceId}
            disabled={modelStatus === 'generating'}
          />
        </aside>
      </main>

      <footer className="app-footer">
        <p>
          Runs <strong>Kokoro-82M</strong> via <code>kokoro-js</code> + ONNX Runtime Web
          (WebGPU / WASM) &amp; client-side LAME MP3 encoding. Audio never leaves your device.
        </p>
      </footer>

      <CompatibilityModal
        isOpen={compatOpen}
        capabilities={capabilities}
        onClose={() => setCompatOpen(false)}
        onApplyRecommended={handleApplyRecommended}
      />

      {toast && (
        <div className={`toast toast-${toast.kind}`} role="status" aria-live="polite">
          {toast.kind === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
}
