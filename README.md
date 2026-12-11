# MarkFlow

Add a text watermark to your videos, right in the browser. No uploads, no accounts, no server.

MarkFlow lets you style and place a text watermark on a live preview, then exports a new video with the watermark burned in. Everything runs locally, so your footage never leaves your device.

![MarkFlow: choose a video, write and style a watermark, then place it on the live preview](docs/screenshot.png)

## Features

- **Private by design.** Your video is processed on your device and never uploaded anywhere.
- **Drag to position.** Place the watermark anywhere on the preview with your mouse or finger. The export matches what you see, at any video resolution.
- **Preset positions.** Prefer a quick option? Pick a corner or the center.
- **Custom styling.** Set the text, size, color, and opacity, with a live preview as you adjust.
- **Clear progress.** A progress bar, a live view of the watermarked frames, and a Cancel button while it works.
- **Silent processing.** Audio is captured straight into the export, so nothing plays through your speakers.
- **Ready to try instantly.** The text field starts with "Watermark", so you can test it the moment you upload a video.

## How it works

MarkFlow plays your video into an HTML5 `<canvas>`, draws the watermark onto every frame, and records the result with the browser's `MediaRecorder` API. The original audio is routed through the Web Audio API directly into the recording, keeping it in sync with the picture. When playback ends, the recording is ready to download.

## Getting started

No build step or dependencies are needed.

```bash
git clone https://github.com/<your-username>/<your-repo>.git
cd <your-repo>
```

Open `index.html` in your browser, or serve the folder locally:

```bash
python -m http.server 8000
# then visit http://localhost:8000
```

## Usage

1. **Choose a video.** Click the preview area or the file button.
2. **Write your watermark.** Replace "Watermark" with your name or brand.
3. **Style it.** Adjust size, opacity, and color.
4. **Place it.** Drag the watermark on the preview, or pick a preset position.
5. Click **Add Watermark** and wait for the progress bar to finish.
6. Click **Download Video**.

## Project structure

```
├── index.html   # Layout and controls
├── style.css    # Interface design
└── script.js    # Preview, drag, and video processing
```

## Tech

Vanilla HTML, CSS, and JavaScript. Built on the Canvas API, MediaRecorder API, Web Audio API, and Pointer Events. No frameworks, no dependencies.

## Browser support

Works best in recent desktop versions of Chrome and Edge. Firefox and Safari may work, but `MediaRecorder` format support varies between browsers.

## Known limitations

- **Processing runs in real time.** A 2-minute video takes about 2 minutes, because the video has to play through while it is recorded.
- **Keep the tab open and visible** while processing. Browsers slow down background tabs, which can cause dropped frames.
- **Output is usually WebM.** The format depends on what your browser can record.
- **Fonts load from Google Fonts.** Offline, the interface falls back to your system font. Exports are unaffected.

## Roadmap

- Image and logo watermarks
- Faster-than-real-time export (WebCodecs or ffmpeg.wasm)
- MP4 export in every browser
- Repeating and tiled watermark patterns

## License

Copyright (c) 2026 Daniel Ramzy. All rights reserved.

You're welcome to use the tool and read the code, but please don't copy, redistribute or reuse it without permission.
