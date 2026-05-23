# M3U8 Downloader & Converter (Brave/Chrome Extension)

A highly premium, robust, and feature-rich browser extension that detects, downloads, and merges HLS/M3U8 streams into standard MP4 files directly in your browser.

## ⚠️ Important: How to Install (Fixes Blank Box Error)

Because this extension uses React and Tailwind CSS, it **must** be compiled before Chrome can understand it. If you try to load the source folder directly into Chrome, you will get a tiny blank white box because Chrome does not understand `.jsx` files.

**Follow these exact steps to load the extension properly:**

1. Open your terminal in this project folder.
2. Run `npm install` to install dependencies.
3. Run `npm run build` to compile the extension.
4. **Crucial Step**: Open your browser's extensions page (`chrome://extensions/` or `brave://extensions/`).
5. Enable **Developer Mode** in the top right corner.
6. Click **Load unpacked**.
7. In the folder selection dialog, select the **`dist`** folder inside this project directory (NOT the root folder).

If you select the `dist` folder, the extension will run perfectly. If you select the root folder, it will crash.

## Development

- Run `npm run dev` to start a live-reloading development server (Vite).
- The Vite CRX plugin will automatically update the unpacked extension as you edit files.

## Features

- **Automatic Stream Detection**: Sniffs M3U8 network requests without injecting scripts into pages.
- **Concurrent Downloading**: Uses an offscreen document and IndexedDB to rapidly fetch segment files in parallel.
- **Hardware-Accelerated Muxing**: Uses `mux.js` in a true DOM context (offscreen document) to rapidly transmux TS streams to MP4 without an external CLI tool.
- **Push-Based State Syncing**: The React UI uses long-lived connections for zero-lag updates directly from the background scripts.
- **Live Stream Recording**: Continuously polls sliding-window playlists and builds MP4 files infinitely.
