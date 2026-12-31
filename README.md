# 3Desk Player (Tunicate) · `v0.0.1a1`

> **Swiss Rationalist Interactive 3D Desktop Music Player** — a local-first audio deck built with React, Three.js / React Three Fiber, and Electron.

3Desk Player is the first public milestone of **Tunicate**, a desktop music player that treats the listening surface as an architectural drafting table: a Light Rationalist & Swiss Grid visual language, a precise local audio engine, synced lyrics, and an empty CAD-style 3D stage prepared for upcoming 3D hardware models.

[Repository](https://github.com/liceses/3desk-player)

---

## What's in `0.0.1a1`

### Light Rationalism & Swiss Grid aesthetic
- Engineering-drafting layout: paper field `#F6F8EC`, signature lime `#F0F9C3`, ink plum `#554777`, hairline rules, crop marks, drafting grid strips, and uppercase technical typography.
- Register-frame chrome and instrument-grade spacing keep all controls subordinate to the stage.

### Local audio playback engine
- **Local-only import** — drag and drop audio files or `.lrc` files; nothing is uploaded.
- **Metadata extraction** with `music-metadata` v13 in the browser (`parseBlob`, `getCover`, `lyricsToLrc`): title, artist, album, duration, embedded cover art, and embedded lyrics.
- **Native `<audio>` element + Web Audio API** pipeline: `AnalyserNode` FFT telemetry (`fftSize = 256`) sampled on a `requestAnimationFrame` loop for the playback display.
- **SILENT null-sink monitor**: stream audio silently through gain `0` / `AudioContext.setSinkId({ type: 'none' })` while visuals and telemetry keep running.
- **OS output channel switching**: pick a real audio output device via `setSinkId` and/or `MediaDevices.selectAudioOutput` when supported, with graceful fallback.

### Headless playback controls
- Transport built on `media-chrome/react/media-store` (`useMediaSelector`), driving a custom Swiss-drafting control bar rather than stock web components: play/pause, scrubber, skip, volume, output device menu, and silent monitor toggle.
- Supporting tracks drawer with import queue, cover thumbnails, metadata badges, and a built-in demo track.

### Synced lyrics
- Parsing powered by `clrc` (standard and enhanced LRC) and rendering by `react-lrc`.
- Lyrics sources: **embedded** tags, **sidecar `.lrc`** files paired automatically by filename, and **manual `.lrc`** attachment/drop for the current track.
- Auto-scroll with recover control and **click-to-seek** on any lyric line.

### Empty 3D CAD drafting stage
- React Three Fiber / Three.js stage on `#F6F8EC` paper.
- Anti-aliased `fwidth` grid shader: minor `0.5m` / major `2.0m` orthographic grid rules in `#554777`, cardinal X/Z datum axes, origin fiducial crosshairs.
- Polar reference rings with **azimuth ticks** (15° minor / 45° major) around the `R = 1.65` datum.
- **Origin specimen bay** tinted `#F0F9C3` and reserved for the upcoming 3D hardware models — intentionally empty in `0.0.1a1`.

### Windows Electron desktop packaging
- `electron` + `electron-builder` with a privileged, secure **`app://tunicate`** protocol (`standard`, `secure`, `supportFetchAPI`, `corsEnabled`, `stream`) so ES modules, dynamic metadata chunks, storage, WebGL2, and audio sink selection work without opening a local HTTP port.
- Sandboxed renderer (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`), path-traversal guard on protocol resolution, trusted-origin permission allowlist, single-instance lock, and external-navigation blocking.
- Windows x64 targets (written to `release/`): portable executable `release/3desk-player-0.0.1a1-win-x64-portable.exe` plus the unpacked application directory `release/win-unpacked/Tunicate.exe`.

---

## Requirements

- Node.js 20+ (with npm)
- Windows 10/11 x64 for the Electron desktop packaging targets

## Getting started

```sh
npm install
```

Run the Vite dev server in the browser:

```sh
npm run dev
```

Type-check and produce the production web bundle in `dist/`:

```sh
npm run build
```

Build and launch the Electron desktop app from the built bundle:

```sh
npm run electron:start
```

Package Windows desktop artifacts with `electron-builder`, producing the portable executable `release/3desk-player-0.0.1a1-win-x64-portable.exe` and the unpacked build `release/win-unpacked/Tunicate.exe`:

```sh
npm run pack
```

Additional scripts:

```sh
npm run typecheck   # tsc -b --noEmit
npm run preview     # preview the production web build
npm run pack:dir    # unpacked Windows directory build only
```

---

## Project layout

```text
demos/
  pixel-dither-style-lab/  standalone WebGL2 1-bit patterned dither 3D visual exploration demo
electron/            Electron main process (app://tunicate protocol) and preload
src/
  audio/             metadataExtractor, webAudioEngine (Web Audio / FFT / sink routing), sampleTrack
  lyrics/            lrcParser (clrc), LyricsOverlay (react-lrc, click-to-seek)
  player/            PlayerContext, HeadlessTransportBar (media-chrome media-store), TrackDrawer
  scene/             StageCanvas, CdPlayerDeckAssembly, AcrylicCaseAssembly, LaserDiscMaterial, StudioBackdropAndEnv, acrylicTextures, microTextures
  types/             shared audio/player types
  App.tsx            workspace composition: stage, drawers, transport, drag-and-drop import
build/               application icons (icon.ico, icon.png) for electron-builder
index.html           Vite entry
```

### Standalone visual demos

Visual exploration prototypes live under `demos/` and do not affect the production app bundle. Open [demos/pixel-dither-style-lab/index.html](demos/pixel-dither-style-lab/index.html) directly in a browser (or visit `/demos/pixel-dither-style-lab/` during `npm run dev`) to test the real-time 1-bit `X/+` patterned dither 3D CD deck shader lab.

---

## Status & roadmap

`v0.0.1a1` is an early alpha. Local playback, metadata, synced lyrics, silent monitor / output routing, and the Electron shell are functional; the 3D stage is a finished drafting environment with an empty specimen bay.

Planned next: parametric 3D hardware models in the specimen bay, turntable/transport linkage to audio telemetry, and richer lyric presentation.

## License

No license has been declared for this repository yet. All rights reserved by the author until a license file is added.
