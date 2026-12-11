import type { NabraVariant, VoiceInfo } from '../types/tts';

/**
 * Complete catalog of all 28 voices supported by kokoro-js v1.2.1
 * (onnx-community/Kokoro-82M-v1.0-ONNX).
 */
export const KOKORO_VOICES: VoiceInfo[] = [
  // American English — Female
  { id: 'af_heart', name: 'Heart', language: 'en-us', accent: 'American', gender: 'Female', grade: 'A', traits: 'Warm, expressive flagship voice' },
  { id: 'af_bella', name: 'Bella', language: 'en-us', accent: 'American', gender: 'Female', grade: 'A-', traits: 'Rich, natural narration' },
  { id: 'af_nicole', name: 'Nicole', language: 'en-us', accent: 'American', gender: 'Female', grade: 'B-', traits: 'Calm, studio headphone tone' },
  { id: 'af_aoede', name: 'Aoede', language: 'en-us', accent: 'American', gender: 'Female', grade: 'C+', traits: 'Clear, lyrical delivery' },
  { id: 'af_kore', name: 'Kore', language: 'en-us', accent: 'American', gender: 'Female', grade: 'C+', traits: 'Crisp, balanced voice' },
  { id: 'af_sarah', name: 'Sarah', language: 'en-us', accent: 'American', gender: 'Female', grade: 'C+', traits: 'Conversational, friendly' },
  { id: 'af_alloy', name: 'Alloy', language: 'en-us', accent: 'American', gender: 'Female', grade: 'C', traits: 'Neutral, steady pacing' },
  { id: 'af_nova', name: 'Nova', language: 'en-us', accent: 'American', gender: 'Female', grade: 'C', traits: 'Bright, articulate' },
  { id: 'af_sky', name: 'Sky', language: 'en-us', accent: 'American', gender: 'Female', grade: 'C-', traits: 'Light, airy tone' },
  { id: 'af_jessica', name: 'Jessica', language: 'en-us', accent: 'American', gender: 'Female', grade: 'D', traits: 'Casual American voice' },
  { id: 'af_river', name: 'River', language: 'en-us', accent: 'American', gender: 'Female', grade: 'D', traits: 'Soft, relaxed' },

  // American English — Male
  { id: 'am_fenrir', name: 'Fenrir', language: 'en-us', accent: 'American', gender: 'Male', grade: 'C+', traits: 'Deep, grounded narrator' },
  { id: 'am_michael', name: 'Michael', language: 'en-us', accent: 'American', gender: 'Male', grade: 'C+', traits: 'Clear, versatile male voice' },
  { id: 'am_puck', name: 'Puck', language: 'en-us', accent: 'American', gender: 'Male', grade: 'C+', traits: 'Energetic, upbeat' },
  { id: 'am_echo', name: 'Echo', language: 'en-us', accent: 'American', gender: 'Male', grade: 'D', traits: 'Resonant, calm' },
  { id: 'am_eric', name: 'Eric', language: 'en-us', accent: 'American', gender: 'Male', grade: 'D', traits: 'Conversational male' },
  { id: 'am_liam', name: 'Liam', language: 'en-us', accent: 'American', gender: 'Male', grade: 'D', traits: 'Warm, relaxed' },
  { id: 'am_onyx', name: 'Onyx', language: 'en-us', accent: 'American', gender: 'Male', grade: 'D', traits: 'Low, composed' },
  { id: 'am_santa', name: 'Santa', language: 'en-us', accent: 'American', gender: 'Male', grade: 'D-', traits: 'Jolly character voice' },
  { id: 'am_adam', name: 'Adam', language: 'en-us', accent: 'American', gender: 'Male', grade: 'F+', traits: 'Classic synthetic narrator' },

  // British English — Female
  { id: 'bf_emma', name: 'Emma', language: 'en-gb', accent: 'British', gender: 'Female', grade: 'B-', traits: 'Polished British narration' },
  { id: 'bf_isabella', name: 'Isabella', language: 'en-gb', accent: 'British', gender: 'Female', grade: 'C', traits: 'Refined, steady cadence' },
  { id: 'bf_alice', name: 'Alice', language: 'en-gb', accent: 'British', gender: 'Female', grade: 'D', traits: 'Bright British accent' },
  { id: 'bf_lily', name: 'Lily', language: 'en-gb', accent: 'British', gender: 'Female', grade: 'D', traits: 'Gentle British delivery' },

  // British English — Male
  { id: 'bm_george', name: 'George', language: 'en-gb', accent: 'British', gender: 'Male', grade: 'C', traits: 'Warm British documentary tone' },
  { id: 'bm_fable', name: 'Fable', language: 'en-gb', accent: 'British', gender: 'Male', grade: 'C', traits: 'Storyteller cadence' },
  { id: 'bm_lewis', name: 'Lewis', language: 'en-gb', accent: 'British', gender: 'Male', grade: 'D+', traits: 'Crisp British voice' },
  { id: 'bm_daniel', name: 'Daniel', language: 'en-gb', accent: 'British', gender: 'Male', grade: 'D', traits: 'Calm British speaker' },
];

export const NABRA_VOICE: VoiceInfo = {
  id: 'af_msa',
  name: 'Nabra MSA (نبرة)',
  language: 'ar',
  accent: 'Arabic (MSA)',
  gender: 'Female',
  grade: 'MSA',
  traits: 'Modern Standard Arabic · 24 kHz Kokoro-based voicepack',
};

export interface NabraModelMeta {
  id: NabraVariant;
  label: string;
  shortLabel: string;
  size: string;
  note: string;
  modelUrl: string;
  voiceUrl: string;
  preferWasm?: boolean;
}

const NABRA_VOICE_URL =
  'https://huggingface.co/oddadmix/Nabra-7M-Distill-ONNX/resolve/main/voices/af_msa.bin';

export const NABRA_MODELS: Record<NabraVariant, NabraModelMeta> = {
  'nabra-82m-int8': {
    id: 'nabra-82m-int8',
    label: 'Nabra-82M (INT8)',
    shortLabel: '82M INT8',
    size: '~83 MB',
    note: 'Full 82M Arabic model (from oddadmix/Nabra-82M-v0.1), ear-validated INT8 — best quality',
    modelUrl:
      'https://huggingface.co/marwanelamami/nabra-82m-int8-onnx/resolve/main/nabra_int8.onnx',
    voiceUrl: NABRA_VOICE_URL,
    preferWasm: true,
  },
  'nabra-82m-fp16': {
    id: 'nabra-82m-fp16',
    label: 'Nabra-82M (FP16)',
    shortLabel: '82M FP16',
    size: '~163 MB',
    note: 'Full 82M Arabic model in half-precision FP16 (runs on WASM for clean audio)',
    modelUrl:
      'https://huggingface.co/marwanelamami/nabra-82m-fp16-onnx/resolve/main/nabra_fp16.onnx',
    voiceUrl: NABRA_VOICE_URL,
    preferWasm: true,
  },
  'nabra-7m-fp16': {
    id: 'nabra-7m-fp16',
    label: 'Nabra-7M Distill (FP16)',
    shortLabel: '7M FP16',
    size: '~16 MB',
    note: 'Official oddadmix distilled Arabic model — smallest download & ultra-fast on WASM/mobile',
    modelUrl:
      'https://huggingface.co/oddadmix/Nabra-7M-Distill-ONNX/resolve/main/onnx/model_fp16.onnx',
    voiceUrl: NABRA_VOICE_URL,
    preferWasm: true,
  },
  'nabra-7m-fp32': {
    id: 'nabra-7m-fp32',
    label: 'Nabra-7M Distill (FP32)',
    shortLabel: '7M FP32',
    size: '~30 MB',
    note: 'Official oddadmix distilled Arabic model in full FP32 — fast on WebGPU & WASM',
    modelUrl:
      'https://huggingface.co/oddadmix/Nabra-7M-Distill-ONNX/resolve/main/onnx/model.onnx',
    voiceUrl: NABRA_VOICE_URL,
  },
};

export const SAMPLE_PROMPTS: Array<{ label: string; text: string; voice: string }> = [
  {
    label: 'Studio Intro',
    voice: 'af_heart',
    text: 'Welcome to VoxLocal. Every word you are hearing right now was synthesized completely inside your web browser using Kokoro 82M, with zero servers and complete privacy.',
  },
  {
    label: 'Documentary',
    voice: 'bm_george',
    text: 'Beneath the quiet surface of the Atlantic, vast underwater mountain ranges stretch for thousands of miles. For centuries, they remained unseen — until sound itself mapped the ocean floor.',
  },
  {
    label: 'Podcast Ad Read',
    voice: 'am_michael',
    text: 'Quick tip before we dive into today’s episode: you can drag anywhere on the waveform below to scrub, adjust playback speed, or export a crisp MP3 right from this tab.',
  },
  {
    label: 'British Story',
    voice: 'bf_emma',
    text: 'Rain tapped gently against the observatory glass as the clock struck midnight. On the desk lay a brass compass whose needle refused to point north.',
  },
];

export const ARABIC_SAMPLE_PROMPTS: Array<{ label: string; text: string }> = [
  {
    label: 'ترحيب (مشكّل)',
    text: 'مَرْحَبًا بِكُمْ فِي نَبْرَة. الطَّقْسُ الْيَوْمَ مُشْمِسٌ وَالسَّمَاءُ صَافِيَةٌ تَمَامًا.',
  },
  {
    label: 'الذكاء الاصطناعي',
    text: 'اِجْتَمَعَ الْعُلَمَاءُ لِمُنَاقَشَةِ أَحْدَثِ الِاكْتِشَافَاتِ فِي مَجَالِ الذَّكَاءِ الِاصْطِنَاعِيِّ.',
  },
  {
    label: 'حضارة عربية',
    text: 'قَرَأْتُ كِتَابًا رَائِعًا عَنْ تَارِيخِ الْحَضَارَةِ الْعَرَبِيَّةِ وَإِسْهَامَاتِهَا فِي الْعُلُومِ.',
  },
  {
    label: 'بدون تشكيل',
    text: 'ما هي عاصمة جمهورية مصر العربية؟ يبلغ عدد سكان العالم حوالي ثمانية مليارات نسمة.',
  },
];

export function getVoiceById(id: string): VoiceInfo {
  if (id === NABRA_VOICE.id) return NABRA_VOICE;
  return KOKORO_VOICES.find((v) => v.id === id) ?? KOKORO_VOICES[0];
}
