# VoxLocal — Offline Neural Speech Studio (Kokoro-82M & Nabra Arabic)

A 100% static, **offline-first installable PWA** (hosted on **GitHub Pages**) that synthesizes natural **English (Kokoro-82M)** and **Arabic MSA (Nabra-82M & Nabra-7M)** neural speech directly inside the browser via **WebGPU** or **WebAssembly**, complete with an interactive waveform studio player, client-side **MP3** + **WAV** export, and an in-app **Offline Cache Manager**.

**Live Demo:** https://hollowbuzz.github.io/tts/

## Features

- **English TTS — Kokoro-82M**: Runs `onnx-community/Kokoro-82M-v1.0-ONNX` with 28 American & British English voices (`q8`, `q4f16`, `fp16`, `fp32`) in a background Web Worker.
- **Arabic TTS (MSA) — Nabra (نبرة)**: Runs **Nabra-82M** (INT8 ~83 MB / FP16 ~163 MB, fine-tuned Kokoro-82M from [`oddadmix/Nabra-82M-v0.1`](https://huggingface.co/oddadmix/Nabra-82M-v0.1)) and **Nabra-7M Distill** (FP16 ~16 MB / FP32 ~30 MB from [`oddadmix/Nabra-7M-Distill-ONNX`](https://huggingface.co/oddadmix/Nabra-7M-Distill-ONNX)) locally in the browser using `espeak-ng 1.52` Arabic WASM G2P with RTL Arabic composer and IPA readout.
- **Offline & Installable PWA**: Built with `vite-plugin-pwa` (Workbox Service Worker + Web App Manifest + PNG icons). Precaches the app shell, Web Workers, and Arabic phonemizer, and caches ONNX Runtime WASM + model weights in Cache Storage so it works completely offline once models are loaded.
- **Cached Models Manager**: Inspect exact cached sizes per model/voice/runtime and delete individual cached files or wipe all cached models at any time.
- **Studio Waveform Player & MP3 Export**: High-DPI interactive Canvas waveform with click/drag scrubbing, speed control, session history, off-thread LAME MP3 encoding (`128` / `192` / `320 kbps` at 44.1 kHz), and 24 kHz WAV export.

## Quick Start

```bash
npm install
npm run dev
```

Build the static PWA bundle:

```bash
npm run build
npm run preview
```

## License & Third-Party Notices

App code is MIT/Apache-2.0 compatible. The bundled Arabic `espeak-ng` WASM phonemizer is **GPL-3.0-or-later** (see [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)).
