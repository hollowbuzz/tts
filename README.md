# VoxLocal — In-Browser Neural Speech Studio (Kokoro-82M)

A 100% static, privacy-first web application (ready for **GitHub Pages**) that synthesizes natural neural speech directly inside the browser using **Kokoro-82M** (`kokoro-js` + ONNX Runtime Web via **WebGPU** or **WebAssembly**), complete with an interactive Canvas waveform studio player and off-thread **MP3** + **WAV** export.

## Features

- **100% On-Device Synthesis**: Runs `onnx-community/Kokoro-82M-v1.0-ONNX` inside a background Web Worker — no text or audio leaves your device, and weights are cached automatically in the browser Cache API.
- **WebGPU & WebAssembly (WASM)**: Automatically uses WebGPU when supported or falls back cleanly to WASM (`q8` ~93 MB), including automatic single-thread WASM handling for GitHub Pages (where COOP/COEP headers are unavailable).
- **28 Built-in Voices**: Searchable, filterable American & British English female and male voices with speaking-speed control (`0.6x–1.8x`) and automatic long-text sentence chunking.
- **Studio Waveform Player**: High-DPI interactive Canvas waveform with click/drag scrubbing, hover timestamp preview, ±5s skip, playback speed (`0.75x–2x`), loop, volume, and session history.
- **Client-Side MP3 Export**: Off-thread MP3 encoding via `@breezystack/lamejs` (resampled cleanly from 24 kHz to standard 44.1 kHz MPEG-1 Layer III at `128`, `192`, or `320 kbps`) plus lossless 24 kHz WAV export.
- **Live Device Compatibility Checker**: Probes WebGPU, WASM SIMD, CPU cores, memory, and storage quota in real time.

## Quick Start

```bash
npm install
npm run dev
```

Build the static bundle for GitHub Pages:

```bash
npm run build
npm run preview
```

## Deploying to GitHub Pages

1. Push this repository to GitHub with default branch `main`.
2. In your repository **Settings → Pages**, set **Source** to **GitHub Actions**.
3. The included `.github/workflows/deploy.yml` workflow builds `./dist` (with `base: './'`) and publishes it automatically.

## Device Support & Requirements

| Platform | Backend | Recommended Precision | Requirements |
| :--- | :--- | :--- | :--- |
| **macOS (Apple Silicon)** | WebGPU / WASM | `fp32` (WebGPU) or `q8` (WASM) | Chrome 113+, Edge, or Safari 26+; 8 GB+ RAM |
| **Windows / Linux Desktop** | WebGPU / WASM | `fp32` / `q4f16` (GPU) or `q8` (CPU) | Chrome/Edge 113+ or Firefox 141+; 4 GB+ free RAM |
| **Android (Modern Phones)** | WASM (or WebGPU) | `q8` (~93 MB) | Chrome 121+; 6 GB+ device RAM |
| **iPhone / iPad (iOS)** | WASM (RAM-capped) | `q8` (~93 MB) | Safari 16.4+; avoid `fp32` due to WebKit tab memory caps |

### Note on Qwen3-TTS

**Qwen3-TTS** (0.6B / 1.7B) is a multi-stage autoregressive speech LLM + 16-codebook predictor + 12Hz neural vocoder totaling ~1.5–2.2 GB of ONNX graphs and 4–8 GB+ VRAM/RAM, with no standard `transformers.js` / WASM browser runtime yet. For reliable zero-server static hosting on GitHub Pages, **Kokoro-82M** is the recommended in-browser model.
