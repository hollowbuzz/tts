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
import { registerSW } from 'virtual:pwa-register';
import TtsWorker from './workers/tts.worker?worker';
import NabraWorker from './workers/nabra.worker?worker';
import Mp3Worker from './workers/mp3.worker?worker';
import { Header } from './components/Header';
import { EnginePanel } from './components/EnginePanel';
import { VoicePicker } from './components/VoicePicker';
import { StudioPlayer } from './components/StudioPlayer';
import { HistoryList } from './components/HistoryList';
import { CompatibilityModal } from './components/CompatibilityModal';
import { CacheManagerModal } from './components/CacheManagerModal';
import { probeDeviceCapabilities } from './utils/deviceCheck';
import {
  clearAllModelCaches,
  deleteCacheBucket,
  deleteCachedFile,
  inspectModelCaches,
  type CacheBucketSummary,
} from './utils/cacheManager';
import {
  encodeWavBlob,
  extractWaveformPeaks,
  splitTextIntoChunks,
} from './utils/audio';
import {
  ARABIC_SAMPLE_PROMPTS,
  getVoiceById,
  NABRA_MODELS,
  NABRA_VOICE,
  SAMPLE_PROMPTS,
} from './utils/voices';
import type {
  ComputeBackend,
  DeviceCapabilities,
  EngineId,
  FileProgress,
  GeneratedClip,
  ModelDtype,
  ModelStatus,
  Mp3WorkerResponse,
  NabraVariant,
  NabraWorkerResponse,
  ResolvedBackend,
  SynthProgress,
  TtsWorkerResponse,
} from './types/tts';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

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

  // Kokoro-82M (English) state
  const [kokoroBackend, setKokoroBackend] = useState<ComputeBackend>('auto');
  const [kokoroDtype, setKokoroDtype] = useState<ModelDtype>('q8');
  const [kokoroStatus, setKokoroStatus] = useState<ModelStatus>('idle');
  const [kokoroStatusMessage, setKokoroStatusMessage] = useState<string>('');
  const [kokoroActiveBackend, setKokoroActiveBackend] = useState<ResolvedBackend | null>(null);
  const [kokoroActiveDtype, setKokoroActiveDtype] = useState<ModelDtype | null>(null);
  const [kokoroFallbackNote, setKokoroFallbackNote] = useState<string | null>(null);
  const [kokoroError, setKokoroError] = useState<string | null>(null);
  const [kokoroFileProgress, setKokoroFileProgress] = useState<Record<string, FileProgress>>({});

  // Nabra (Arabic MSA) state
  const [nabraBackend, setNabraBackend] = useState<ComputeBackend>('auto');
  const [nabraVariant, setNabraVariant] = useState<NabraVariant>('nabra-82m-int8');
  const [nabraNormalize, setNabraNormalize] = useState<boolean>(true);
  const [nabraStatus, setNabraStatus] = useState<ModelStatus>('idle');
  const [nabraStatusMessage, setNabraStatusMessage] = useState<string>('');
  const [nabraActiveBackend, setNabraActiveBackend] = useState<ResolvedBackend | null>(null);
  const [nabraActiveVariant, setNabraActiveVariant] = useState<NabraVariant | null>(null);
  const [nabraFallbackNote, setNabraFallbackNote] = useState<string | null>(null);
  const [nabraError, setNabraError] = useState<string | null>(null);
  const [nabraFileProgress, setNabraFileProgress] = useState<Record<string, FileProgress>>({});

  // Separate English & Arabic composer scripts so switching tabs never loses work
  const [englishText, setEnglishText] = useState<string>(SAMPLE_PROMPTS[0].text);
  const [arabicText, setArabicText] = useState<string>(ARABIC_SAMPLE_PROMPTS[0].text);
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>('af_heart');
  const [speed, setSpeed] = useState<number>(1.0);
  const [synthProgress, setSynthProgress] = useState<SynthProgress | null>(null);

  // Audio clips & export
  const [clips, setClips] = useState<GeneratedClip[]>([]);
  const [activeClipId, setActiveClipId] = useState<string | null>(null);
  const [mp3Encoding, setMp3Encoding] = useState(false);
  const [mp3Progress, setMp3Progress] = useState(0);
  const [mp3Bitrate, setMp3Bitrate] = useState<128 | 192 | 320>(192);

  // PWA, Offline & Cache Manager state
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pwaReady, setPwaReady] = useState<boolean>(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(false);
  const [cacheBuckets, setCacheBuckets] = useState<CacheBucketSummary[]>([]);
  const [cacheLoading, setCacheLoading] = useState<boolean>(false);

  const [toast, setToast] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [compatOpen, setCompatOpen] = useState(false);
  const [cacheModalOpen, setCacheModalOpen] = useState(false);

  // Worker refs
  const ttsWorkerRef = useRef<Worker | null>(null);
  const nabraWorkerRef = useRef<Worker | null>(null);
  const mp3WorkerRef = useRef<Worker | null>(null);

  const currentKokoroGenRef = useRef<{
    requestId: string;
    text: string;
    voiceId: string;
    speed: number;
    startedAt: number;
  } | null>(null);
  const currentNabraGenRef = useRef<{
    requestId: string;
    text: string;
    speed: number;
    startedAt: number;
  } | null>(null);

  const pendingKokoroAfterLoadRef = useRef<{
    text: string;
    voiceId: string;
    speed: number;
  } | null>(null);
  const pendingNabraAfterLoadRef = useRef<{
    text: string;
    speed: number;
    normalize: boolean;
  } | null>(null);

  const mp3TargetMetaRef = useRef<{ requestId: string; voiceId: string } | null>(null);
  const kokoroBackendRef = useRef<ResolvedBackend>('wasm');
  const kokoroDtypeRef = useRef<ModelDtype>('q8');
  const nabraBackendRef = useRef<ResolvedBackend>('wasm');
  const nabraVariantRef = useRef<NabraVariant>('nabra-82m-int8');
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

  const refreshCacheSummary = useCallback(async () => {
    setCacheLoading(true);
    try {
      const buckets = await inspectModelCaches();
      setCacheBuckets(buckets);
    } finally {
      setCacheLoading(false);
    }
  }, []);

  // Register PWA Service Worker, install prompt listener, and online/offline status
  useEffect(() => {
    const checkStandalone = () => {
      const standalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
      setIsStandalone(standalone);
    };
    checkStandalone();

    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallPrompt(null);
      setIsStandalone(true);
      showToast('success', 'VoxLocal installed as an offline app!');
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);

    try {
      registerSW({
        immediate: true,
        onOfflineReady() {
          setPwaReady(true);
        },
        onRegisteredSW(_swUrl, registration) {
          if (registration?.active) {
            setPwaReady(true);
          }
        },
      });
    } catch {
      // Service worker unavailable (e.g. unsupported browser or private mode)
    }

    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.ready.then(() => setPwaReady(true)).catch(() => {});
    }

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, [showToast]);

  // Probe hardware capabilities and inspect local caches once on mount
  useEffect(() => {
    let active = true;
    void probeDeviceCapabilities().then((caps) => {
      if (active) setCapabilities(caps);
    });
    void refreshCacheSummary();
    return () => {
      active = false;
    };
  }, [refreshCacheSummary]);

  const dispatchKokoroGenerate = useCallback(
    (promptText: string, voiceId: string, rate: number) => {
      const worker = ttsWorkerRef.current;
      if (!worker) return;
      const requestId = `kokoro-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      currentKokoroGenRef.current = {
        requestId,
        text: promptText,
        voiceId,
        speed: rate,
        startedAt: performance.now(),
      };
      setKokoroStatus('generating');
      setKokoroError(null);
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

  const dispatchNabraGenerate = useCallback(
    (promptText: string, rate: number, normalize: boolean) => {
      const worker = nabraWorkerRef.current;
      if (!worker) return;
      const requestId = `nabra-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      currentNabraGenRef.current = {
        requestId,
        text: promptText,
        speed: rate,
        startedAt: performance.now(),
      };
      setNabraStatus('generating');
      setNabraError(null);
      setSynthProgress({
        currentChunk: 1,
        totalChunks: Math.max(1, promptText.trim().split(/\n+/).filter(Boolean).length),
        chunkText: promptText.slice(0, 80),
        elapsedMs: 0,
      });
      worker.postMessage({
        type: 'generate',
        requestId,
        text: promptText,
        speed: rate,
        normalize,
      });
    },
    []
  );

  // Initialize Kokoro, Nabra & MP3 Web Workers
  useEffect(() => {
    const ttsWorker = new TtsWorker();
    const nabraWorker = new NabraWorker();
    const mp3Worker = new Mp3Worker();
    ttsWorkerRef.current = ttsWorker;
    nabraWorkerRef.current = nabraWorker;
    mp3WorkerRef.current = mp3Worker;

    // Kokoro-82M worker messages
    ttsWorker.onmessage = (event: MessageEvent<TtsWorkerResponse>) => {
      const msg = event.data;
      switch (msg.type) {
        case 'load-status':
          setKokoroStatusMessage(msg.message);
          break;
        case 'load-progress':
          setKokoroFileProgress((prev) => {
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
          setKokoroActiveBackend(msg.backend);
          setKokoroActiveDtype(msg.dtype);
          kokoroBackendRef.current = msg.backend;
          kokoroDtypeRef.current = msg.dtype;
          setKokoroFallbackNote(msg.fallbackNote ?? null);
          setKokoroError(null);
          setKokoroStatusMessage('');
          setKokoroStatus('ready');
          void refreshCacheSummary();

          const pending = pendingKokoroAfterLoadRef.current;
          if (pending) {
            pendingKokoroAfterLoadRef.current = null;
            dispatchKokoroGenerate(pending.text, pending.voiceId, pending.speed);
          } else {
            showToast(
              'success',
              `Kokoro-82M ready on ${msg.backend.toUpperCase()} (${msg.dtype.toUpperCase()})`
            );
          }
          break;
        }
        case 'unloaded':
          setKokoroStatus('idle');
          setKokoroActiveBackend(null);
          setKokoroActiveDtype(null);
          setKokoroFallbackNote(null);
          setKokoroFileProgress({});
          break;
        case 'generate-progress':
          if (currentKokoroGenRef.current?.requestId === msg.requestId) {
            setSynthProgress({
              currentChunk: msg.currentChunk,
              totalChunks: msg.totalChunks,
              chunkText: msg.chunkText,
              elapsedMs: Math.round(performance.now() - currentKokoroGenRef.current.startedAt),
            });
          }
          break;
        case 'generate-complete': {
          const meta = currentKokoroGenRef.current;
          if (!meta || meta.requestId !== msg.requestId) break;
          currentKokoroGenRef.current = null;
          setSynthProgress(null);
          setKokoroStatus('ready');
          void refreshCacheSummary();

          const pcm = msg.audio;
          const sampleRate = msg.sampleRate || 24000;
          const wavBlob = encodeWavBlob(pcm, sampleRate);
          const wavUrl = URL.createObjectURL(wavBlob);
          const peaks = extractWaveformPeaks(pcm, 116);
          const voiceInfo = getVoiceById(meta.voiceId);

          const newClip: GeneratedClip = {
            id: msg.requestId,
            engine: 'kokoro',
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
            chunkTimings: msg.chunkTimings ?? [],
            synthesisMs: msg.synthesisMs,
            backend: kokoroBackendRef.current,
            variantLabel: kokoroDtypeRef.current.toUpperCase(),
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
          currentKokoroGenRef.current = null;
          setSynthProgress(null);
          setKokoroStatus('ready');
          break;
        case 'error':
          pendingKokoroAfterLoadRef.current = null;
          currentKokoroGenRef.current = null;
          setSynthProgress(null);
          setKokoroError(msg.message);
          setKokoroStatus(msg.phase === 'load' ? 'error' : 'ready');
          showToast('error', msg.message);
          break;
      }
    };

    ttsWorker.onerror = (err: ErrorEvent) => {
      pendingKokoroAfterLoadRef.current = null;
      currentKokoroGenRef.current = null;
      setSynthProgress(null);
      const message = err.message || 'Kokoro TTS Worker crashed unexpectedly.';
      setKokoroError(message);
      setKokoroStatus('error');
      showToast('error', message);
    };

    // Nabra Arabic worker messages
    nabraWorker.onmessage = (event: MessageEvent<NabraWorkerResponse>) => {
      const msg = event.data;
      switch (msg.type) {
        case 'load-status':
          setNabraStatusMessage(msg.message);
          break;
        case 'load-progress':
          setNabraFileProgress((prev) => {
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
          setNabraActiveBackend(msg.backend);
          setNabraActiveVariant(msg.variant);
          nabraBackendRef.current = msg.backend;
          nabraVariantRef.current = msg.variant;
          setNabraFallbackNote(msg.fallbackNote ?? null);
          setNabraError(null);
          setNabraStatusMessage('');
          setNabraStatus('ready');
          void refreshCacheSummary();

          const pending = pendingNabraAfterLoadRef.current;
          if (pending) {
            pendingNabraAfterLoadRef.current = null;
            dispatchNabraGenerate(pending.text, pending.speed, pending.normalize);
          } else {
            showToast(
              'success',
              `${NABRA_MODELS[msg.variant].label} ready on ${msg.backend.toUpperCase()}`
            );
          }
          break;
        }
        case 'unloaded':
          setNabraStatus('idle');
          setNabraActiveBackend(null);
          setNabraActiveVariant(null);
          setNabraFallbackNote(null);
          setNabraFileProgress({});
          break;
        case 'generate-progress':
          if (currentNabraGenRef.current?.requestId === msg.requestId) {
            setSynthProgress({
              currentChunk: msg.currentChunk,
              totalChunks: msg.totalChunks,
              chunkText: msg.chunkText,
              elapsedMs: Math.round(performance.now() - currentNabraGenRef.current.startedAt),
            });
          }
          break;
        case 'generate-complete': {
          const meta = currentNabraGenRef.current;
          if (!meta || meta.requestId !== msg.requestId) break;
          currentNabraGenRef.current = null;
          setSynthProgress(null);
          setNabraStatus('ready');
          void refreshCacheSummary();

          const pcm = msg.audio;
          const sampleRate = msg.sampleRate || 24000;
          const wavBlob = encodeWavBlob(pcm, sampleRate);
          const wavUrl = URL.createObjectURL(wavBlob);
          const peaks = extractWaveformPeaks(pcm, 116);
          const variantMeta = NABRA_MODELS[nabraVariantRef.current];

          const newClip: GeneratedClip = {
            id: msg.requestId,
            engine: 'nabra',
            text: meta.text,
            phonemes: msg.phonemes,
            voiceId: NABRA_VOICE.id,
            voiceName: NABRA_VOICE.name,
            speed: meta.speed,
            createdAt: Date.now(),
            durationSec: pcm.length / sampleRate,
            sampleRate,
            pcm,
            wavUrl,
            peaks,
            chunkTimings: msg.chunkTimings ?? [],
            synthesisMs: msg.synthesisMs,
            backend: nabraBackendRef.current,
            variantLabel: variantMeta.shortLabel,
          };

          setClips((prev) => [newClip, ...prev]);
          setActiveClipId(newClip.id);
          showToast(
            'success',
            `Synthesized ${newClip.durationSec.toFixed(1)}s of Arabic speech (${variantMeta.shortLabel})`
          );
          break;
        }
        case 'generate-cancelled':
          currentNabraGenRef.current = null;
          setSynthProgress(null);
          setNabraStatus('ready');
          break;
        case 'error':
          pendingNabraAfterLoadRef.current = null;
          currentNabraGenRef.current = null;
          setSynthProgress(null);
          setNabraError(msg.message);
          setNabraStatus(msg.phase === 'load' ? 'error' : 'ready');
          showToast('error', msg.message);
          break;
      }
    };

    nabraWorker.onerror = (err: ErrorEvent) => {
      pendingNabraAfterLoadRef.current = null;
      currentNabraGenRef.current = null;
      setSynthProgress(null);
      const message = err.message || 'Nabra Arabic Worker crashed unexpectedly.';
      setNabraError(message);
      setNabraStatus('error');
      showToast('error', message);
    };

    // MP3 encoder worker messages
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
      nabraWorker.terminate();
      mp3Worker.terminate();
      for (const clip of clipsRef.current) {
        URL.revokeObjectURL(clip.wavUrl);
      }
    };
  }, [dispatchKokoroGenerate, dispatchNabraGenerate, refreshCacheSummary, showToast]);

  const handleLoadKokoro = useCallback(
    (overrideBackend?: ComputeBackend, overrideDtype?: ModelDtype) => {
      const worker = ttsWorkerRef.current;
      if (!worker) return;
      const targetBackend = overrideBackend ?? kokoroBackend;
      const targetDtype = overrideDtype ?? kokoroDtype;

      setKokoroStatus('loading');
      setKokoroError(null);
      setKokoroFallbackNote(null);
      setKokoroFileProgress({});
      setKokoroStatusMessage(`Initializing Kokoro-82M (${targetDtype.toUpperCase()})…`);

      worker.postMessage({
        type: 'load',
        backend: targetBackend,
        dtype: targetDtype,
      });
    },
    [kokoroBackend, kokoroDtype]
  );

  const handleLoadNabra = useCallback(
    (overrideBackend?: ComputeBackend, overrideVariant?: NabraVariant) => {
      const worker = nabraWorkerRef.current;
      if (!worker) return;
      const targetBackend = overrideBackend ?? nabraBackend;
      const targetVariant = overrideVariant ?? nabraVariant;

      setNabraStatus('loading');
      setNabraError(null);
      setNabraFallbackNote(null);
      setNabraFileProgress({});
      setNabraStatusMessage(`Initializing ${NABRA_MODELS[targetVariant].label}…`);

      worker.postMessage({
        type: 'load',
        backend: targetBackend,
        variant: targetVariant,
      });
    },
    [nabraBackend, nabraVariant]
  );

  const handleKokoroBackendChange = useCallback((nextBackend: ComputeBackend) => {
    setKokoroBackend(nextBackend);
    if (nextBackend === 'webgpu') {
      setKokoroDtype((curr) => (curr === 'q8' ? 'fp32' : curr));
    } else if (nextBackend === 'wasm') {
      setKokoroDtype((curr) => (curr === 'fp16' || curr === 'q4f16' ? 'q8' : curr));
    }
  }, []);

  const handleApplyRecommended = useCallback(
    (recBackend: ComputeBackend, recDtype: ModelDtype) => {
      setKokoroBackend(recBackend);
      setKokoroDtype(recDtype);
      showToast(
        'success',
        `Applied recommended Kokoro settings: ${recBackend.toUpperCase()} + ${recDtype.toUpperCase()}`
      );
    },
    [showToast]
  );

  const isArabic = selectedEngine === 'nabra';
  const activeText = isArabic ? arabicText : englishText;
  const setActiveText = isArabic ? setArabicText : setEnglishText;
  const currentStatus = isArabic ? nabraStatus : kokoroStatus;

  const handleSynthesize = useCallback(() => {
    const trimmed = activeText.trim();
    if (!trimmed) {
      showToast('error', isArabic ? 'أدخل نصاً عربياً أولاً.' : 'Enter some text to synthesize first.');
      return;
    }

    if (isArabic) {
      if (nabraStatus === 'ready') {
        dispatchNabraGenerate(trimmed, speed, nabraNormalize);
      } else if (nabraStatus === 'idle' || nabraStatus === 'error') {
        pendingNabraAfterLoadRef.current = {
          text: trimmed,
          speed,
          normalize: nabraNormalize,
        };
        handleLoadNabra();
      }
      return;
    }

    if (kokoroStatus === 'ready') {
      dispatchKokoroGenerate(trimmed, selectedVoiceId, speed);
    } else if (kokoroStatus === 'idle' || kokoroStatus === 'error') {
      pendingKokoroAfterLoadRef.current = {
        text: trimmed,
        voiceId: selectedVoiceId,
        speed,
      };
      handleLoadKokoro();
    }
  }, [
    activeText,
    dispatchKokoroGenerate,
    dispatchNabraGenerate,
    handleLoadKokoro,
    handleLoadNabra,
    isArabic,
    kokoroStatus,
    nabraNormalize,
    nabraStatus,
    selectedVoiceId,
    showToast,
    speed,
  ]);

  const handleCancelGeneration = useCallback(() => {
    if (isArabic) {
      const active = currentNabraGenRef.current;
      if (nabraWorkerRef.current && active) {
        nabraWorkerRef.current.postMessage({ type: 'cancel', requestId: active.requestId });
      }
    } else {
      const active = currentKokoroGenRef.current;
      if (ttsWorkerRef.current && active) {
        ttsWorkerRef.current.postMessage({ type: 'cancel', requestId: active.requestId });
      }
    }
  }, [isArabic]);

  const handleDownloadMp3 = useCallback(
    (clip: GeneratedClip, bitrate: 128 | 192 | 320) => {
      const worker = mp3WorkerRef.current;
      if (!worker || mp3Encoding) return;
      const requestId = `mp3-${Date.now()}`;
      mp3TargetMetaRef.current = { requestId, voiceId: clip.voiceId };
      setMp3Encoding(true);
      setMp3Progress(5);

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

  // Cache deletion handlers — also unload in-memory worker session when clearing its cache
  const unloadAffectedWorker = useCallback((engine: 'kokoro' | 'nabra' | 'runtime') => {
    if (engine === 'kokoro' || engine === 'runtime') {
      ttsWorkerRef.current?.postMessage({ type: 'unload' });
    }
    if (engine === 'nabra' || engine === 'runtime') {
      nabraWorkerRef.current?.postMessage({ type: 'unload' });
    }
  }, []);

  const handleDeleteCachedFile = useCallback(
    async (cacheName: string, url: string, engine: 'kokoro' | 'nabra' | 'runtime') => {
      await deleteCachedFile(cacheName, url);
      unloadAffectedWorker(engine);
      await refreshCacheSummary();
      showToast('success', 'Removed cached model file.');
    },
    [refreshCacheSummary, showToast, unloadAffectedWorker]
  );

  const handleDeleteCacheBucket = useCallback(
    async (cacheName: string, engine: 'kokoro' | 'nabra' | 'runtime') => {
      await deleteCacheBucket(cacheName);
      unloadAffectedWorker(engine);
      await refreshCacheSummary();
      showToast('success', `Cleared cache "${cacheName}".`);
    },
    [refreshCacheSummary, showToast, unloadAffectedWorker]
  );

  const handleClearAllCaches = useCallback(async () => {
    await clearAllModelCaches();
    ttsWorkerRef.current?.postMessage({ type: 'unload' });
    nabraWorkerRef.current?.postMessage({ type: 'unload' });
    await refreshCacheSummary();
    showToast('success', 'Deleted all cached models & voices from browser storage.');
  }, [refreshCacheSummary, showToast]);

  const handleInstallPwa = useCallback(async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null);
    }
  }, [installPrompt]);

  const activeClip = useMemo(
    () => clips.find((c) => c.id === activeClipId) ?? null,
    [clips, activeClipId]
  );

  const activeVoice = useMemo(
    () => (isArabic ? NABRA_VOICE : getVoiceById(selectedVoiceId)),
    [isArabic, selectedVoiceId]
  );

  const totalCachedBytes = useMemo(
    () => cacheBuckets.reduce((sum, b) => sum + b.totalBytes, 0),
    [cacheBuckets]
  );

  const estimatedChunks = useMemo(
    () => splitTextIntoChunks(activeText, isArabic ? 360 : 260).length,
    [activeText, isArabic]
  );

  const wordCount = useMemo(() => {
    const t = activeText.trim();
    return t ? t.split(/\s+/).length : 0;
  }, [activeText]);

  const headerActiveBackend = isArabic ? nabraActiveBackend : kokoroActiveBackend;
  const headerActiveVariantLabel = isArabic
    ? nabraActiveVariant
      ? NABRA_MODELS[nabraActiveVariant].shortLabel
      : null
    : kokoroActiveDtype?.toUpperCase() ?? null;

  return (
    <div className="app-shell">
      <Header
        selectedEngine={selectedEngine}
        modelStatus={currentStatus}
        activeBackend={headerActiveBackend}
        activeVariantLabel={headerActiveVariantLabel}
        capabilities={capabilities}
        totalCachedBytes={totalCachedBytes}
        isOnline={isOnline}
        pwaReady={pwaReady}
        canInstallPwa={Boolean(installPrompt)}
        isStandalone={isStandalone}
        onInstallPwa={() => void handleInstallPwa()}
        onOpenCacheManager={() => {
          void refreshCacheSummary();
          setCacheModalOpen(true);
        }}
        onOpenCompatibility={() => setCompatOpen(true)}
      />

      <main className="studio-layout">
        {/* Left Primary Column: Composer + Studio Player + Session Takes */}
        <div className="primary-col">
          <section className="panel composer-panel" aria-label="Script Composer">
            <div className="panel-header">
              <div className="panel-title-group">
                <Sparkles size={16} className="accent-icon" />
                <h2>{isArabic ? 'Arabic Script Composer · نبرة' : 'Script Composer'}</h2>
              </div>
              <div className="sample-chips" aria-label="Sample prompts">
                {isArabic
                  ? ARABIC_SAMPLE_PROMPTS.map((sample) => (
                      <button
                        key={sample.label}
                        type="button"
                        className="sample-chip"
                        dir="rtl"
                        disabled={currentStatus === 'generating'}
                        onClick={() => setArabicText(sample.text)}
                      >
                        {sample.label}
                      </button>
                    ))
                  : SAMPLE_PROMPTS.map((sample) => (
                      <button
                        key={sample.label}
                        type="button"
                        className="sample-chip"
                        disabled={currentStatus === 'generating'}
                        onClick={() => {
                          setEnglishText(sample.text);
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
                className={`script-textarea ${isArabic ? 'is-rtl' : ''}`}
                dir={isArabic ? 'rtl' : 'ltr'}
                lang={isArabic ? 'ar' : 'en'}
                rows={6}
                placeholder={
                  isArabic
                    ? 'اكتب نصاً باللغة العربية هنا (التشكيل اختياري ويُحسّن النطق)...'
                    : 'Type or paste any text to synthesize into natural neural speech directly inside your browser…'
                }
                value={activeText}
                disabled={currentStatus === 'generating'}
                onChange={(e) => setActiveText(e.target.value)}
              />
              <div className="textarea-footer">
                <div className="script-metrics mono">
                  <span>{activeText.length.toLocaleString()} chars</span>
                  <span>·</span>
                  <span>{wordCount} words</span>
                  <span>·</span>
                  <span>
                    {estimatedChunks} {estimatedChunks === 1 ? 'chunk' : 'chunks'}
                  </span>
                </div>
                {activeText.length > 0 && (
                  <button
                    type="button"
                    className="clear-btn"
                    disabled={currentStatus === 'generating'}
                    onClick={() => setActiveText('')}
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
                  <strong>{activeVoice.name}</strong>
                  <span className="chip-sub">
                    {activeVoice.accent === 'American'
                      ? 'US'
                      : activeVoice.accent === 'British'
                        ? 'UK'
                        : 'AR'}
                    {' · '}
                    {activeVoice.gender}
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
                    disabled={currentStatus === 'generating'}
                    onChange={(e) => setSpeed(parseFloat(e.target.value))}
                  />
                </label>
              </div>

              <div className="composer-cta-group">
                {currentStatus === 'generating' ? (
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
                    disabled={currentStatus === 'loading' || activeText.trim().length === 0}
                    onClick={handleSynthesize}
                  >
                    {currentStatus === 'loading' ? (
                      <>
                        <Loader2 size={17} className="spin" />
                        <span>Loading Model…</span>
                      </>
                    ) : (
                      <>
                        <Sparkles size={17} />
                        <span>
                          {currentStatus === 'ready'
                            ? isArabic
                              ? 'Synthesize Arabic'
                              : 'Synthesize Speech'
                            : isArabic
                              ? 'Load & Synthesize Arabic'
                              : 'Load & Synthesize'}
                        </span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {currentStatus === 'generating' && synthProgress && (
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
                    className="progress-fill"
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
                <p className="chunk-preview" dir="auto">
                  “{synthProgress.chunkText}”
                </p>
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
            kokoroBackend={kokoroBackend}
            onChangeKokoroBackend={handleKokoroBackendChange}
            kokoroDtype={kokoroDtype}
            onChangeKokoroDtype={setKokoroDtype}
            kokoroStatus={kokoroStatus}
            kokoroActiveBackend={kokoroActiveBackend}
            kokoroActiveDtype={kokoroActiveDtype}
            nabraBackend={nabraBackend}
            onChangeNabraBackend={setNabraBackend}
            nabraVariant={nabraVariant}
            onChangeNabraVariant={setNabraVariant}
            nabraNormalize={nabraNormalize}
            onChangeNabraNormalize={setNabraNormalize}
            nabraStatus={nabraStatus}
            nabraActiveBackend={nabraActiveBackend}
            nabraActiveVariant={nabraActiveVariant}
            statusMessage={isArabic ? nabraStatusMessage : kokoroStatusMessage}
            fallbackNote={isArabic ? nabraFallbackNote : kokoroFallbackNote}
            errorMessage={isArabic ? nabraError : kokoroError}
            fileProgress={isArabic ? nabraFileProgress : kokoroFileProgress}
            capabilities={capabilities}
            totalCachedBytes={totalCachedBytes}
            onLoadCurrentModel={() =>
              isArabic ? handleLoadNabra() : handleLoadKokoro()
            }
            onOpenCacheManager={() => {
              void refreshCacheSummary();
              setCacheModalOpen(true);
            }}
            onOpenCompatibility={() => setCompatOpen(true)}
          />

          <VoicePicker
            selectedEngine={selectedEngine}
            selectedVoiceId={selectedVoiceId}
            onSelectVoice={setSelectedVoiceId}
            disabled={currentStatus === 'generating'}
          />
        </aside>
      </main>

      <footer className="app-footer">
        <p>
          Runs <strong>Kokoro-82M</strong> (English) &amp; <strong>Nabra</strong> (Arabic MSA by{' '}
          <code>oddadmix</code>) 100% offline in your browser via ONNX Runtime Web &amp; LAME MP3.
        </p>
      </footer>

      <CompatibilityModal
        isOpen={compatOpen}
        capabilities={capabilities}
        onClose={() => setCompatOpen(false)}
        onApplyRecommended={handleApplyRecommended}
      />

      <CacheManagerModal
        isOpen={cacheModalOpen}
        buckets={cacheBuckets}
        loading={cacheLoading}
        isOnline={isOnline}
        pwaReady={pwaReady}
        canInstallPwa={Boolean(installPrompt)}
        isStandalone={isStandalone}
        storageQuotaMB={capabilities?.storageQuotaMB ?? null}
        onClose={() => setCacheModalOpen(false)}
        onRefresh={() => void refreshCacheSummary()}
        onDeleteFile={(cacheName, url, engine) =>
          void handleDeleteCachedFile(cacheName, url, engine)
        }
        onDeleteBucket={(cacheName, engine) =>
          void handleDeleteCacheBucket(cacheName, engine)
        }
        onClearAll={() => void handleClearAllCaches()}
        onInstallPwa={() => void handleInstallPwa()}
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
