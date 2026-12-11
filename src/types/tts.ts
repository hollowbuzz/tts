export type ComputeBackend = 'auto' | 'webgpu' | 'wasm';
export type ResolvedBackend = 'webgpu' | 'wasm';
export type ModelDtype = 'q8' | 'q4f16' | 'fp16' | 'fp32';
export type NabraVariant =
  | 'nabra-82m-int8'
  | 'nabra-82m-fp16'
  | 'nabra-7m-fp16'
  | 'nabra-7m-fp32';
export type EngineId = 'kokoro' | 'nabra';

export type ModelStatus =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'generating'
  | 'error';

export interface VoiceInfo {
  id: string;
  name: string;
  language: string;
  accent: 'American' | 'British' | 'Arabic (MSA)';
  gender: 'Female' | 'Male';
  grade: string;
  traits?: string;
}

export interface DeviceCapabilities {
  webgpu: boolean;
  webgpuAdapterName: string | null;
  webgpuFp16: boolean;
  wasm: boolean;
  wasmSimd: boolean;
  sharedArrayBuffer: boolean;
  crossOriginIsolated: boolean;
  cores: number;
  memoryGB: number | null;
  storageQuotaMB: number | null;
  storageUsageMB: number | null;
  isMobile: boolean;
  isIOS: boolean;
  isSafari: boolean;
  browserLabel: string;
  recommendedBackend: ResolvedBackend;
  recommendedDtype: ModelDtype;
  supportTier: 'optimal' | 'good' | 'limited' | 'unsupported';
  notes: string[];
}

export interface FileProgress {
  file: string;
  status: 'initiate' | 'download' | 'progress' | 'done' | 'ready';
  progress: number;
  loaded?: number;
  total?: number;
}

export interface ChunkTiming {
  text: string;
  startSec: number;
  endSec: number;
}

export interface WordCue {
  id: number;
  text: string;
  startSec: number;
  endSec: number;
  isRtl: boolean;
}

export interface GeneratedClip {
  id: string;
  engine: EngineId;
  text: string;
  phonemes?: string;
  voiceId: string;
  voiceName: string;
  speed: number;
  createdAt: number;
  durationSec: number;
  sampleRate: number;
  pcm: Float32Array;
  wavUrl: string;
  peaks: number[];
  chunkTimings: ChunkTiming[];
  synthesisMs: number;
  backend: ResolvedBackend;
  variantLabel: string;
}

export interface SynthProgress {
  currentChunk: number;
  totalChunks: number;
  chunkText: string;
  elapsedMs: number;
}

export type TtsWorkerRequest =
  | {
      type: 'load';
      backend: ComputeBackend;
      dtype: ModelDtype;
    }
  | {
      type: 'generate';
      requestId: string;
      text: string;
      voice: string;
      speed: number;
    }
  | {
      type: 'cancel';
      requestId: string;
    }
  | {
      type: 'unload';
    };

export type TtsWorkerResponse =
  | {
      type: 'load-progress';
      file: string;
      status: FileProgress['status'];
      progress: number;
      loaded?: number;
      total?: number;
    }
  | {
      type: 'load-status';
      message: string;
    }
  | {
      type: 'ready';
      backend: ResolvedBackend;
      dtype: ModelDtype;
      fallbackNote?: string;
      voices: Array<{
        id: string;
        name: string;
        language: string;
        gender: string;
        overallGrade?: string;
        traits?: string;
      }>;
    }
  | {
      type: 'unloaded';
    }
  | {
      type: 'generate-progress';
      requestId: string;
      currentChunk: number;
      totalChunks: number;
      chunkText: string;
    }
  | {
      type: 'generate-complete';
      requestId: string;
      audio: Float32Array;
      sampleRate: number;
      synthesisMs: number;
      chunkTimings: ChunkTiming[];
    }
  | {
      type: 'generate-cancelled';
      requestId: string;
    }
  | {
      type: 'error';
      requestId?: string;
      phase: 'load' | 'generate';
      message: string;
    };

export type NabraWorkerRequest =
  | {
      type: 'load';
      backend: ComputeBackend;
      variant: NabraVariant;
    }
  | {
      type: 'generate';
      requestId: string;
      text: string;
      speed: number;
      normalize: boolean;
    }
  | {
      type: 'cancel';
      requestId: string;
    }
  | {
      type: 'unload';
    };

export type NabraWorkerResponse =
  | {
      type: 'load-progress';
      file: string;
      status: FileProgress['status'];
      progress: number;
      loaded?: number;
      total?: number;
    }
  | {
      type: 'load-status';
      message: string;
    }
  | {
      type: 'ready';
      backend: ResolvedBackend;
      variant: NabraVariant;
      fallbackNote?: string;
    }
  | {
      type: 'unloaded';
    }
  | {
      type: 'generate-progress';
      requestId: string;
      currentChunk: number;
      totalChunks: number;
      chunkText: string;
    }
  | {
      type: 'generate-complete';
      requestId: string;
      audio: Float32Array;
      sampleRate: number;
      synthesisMs: number;
      phonemes: string;
      chunkTimings: ChunkTiming[];
    }
  | {
      type: 'generate-cancelled';
      requestId: string;
    }
  | {
      type: 'error';
      requestId?: string;
      phase: 'load' | 'generate';
      message: string;
    };

export type Mp3WorkerRequest = {
  requestId: string;
  pcm: Float32Array;
  sampleRate: number;
  bitrateKbps: 128 | 192 | 320;
};

export type Mp3WorkerResponse =
  | {
      type: 'progress';
      requestId: string;
      progress: number;
    }
  | {
      type: 'complete';
      requestId: string;
      mp3Buffer: ArrayBuffer;
      outputSampleRate: number;
      bitrateKbps: number;
    }
  | {
      type: 'error';
      requestId: string;
      message: string;
    };
