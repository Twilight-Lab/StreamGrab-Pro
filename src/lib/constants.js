/**
 * constants.js — Shared constants & message types
 * 
 * Central definition of all message types, default settings, and enums
 * used across the extension's service worker, offscreen doc, popup, and content scripts.
 */

// ─── Message Types ──────────────────────────────────────────────────────────────
// Communication protocol between extension components
export const MSG = {
  // Content Script → Service Worker
  M3U8_DETECTED: 'M3U8_DETECTED',
  PAGE_INFO: 'PAGE_INFO',

  // Popup → Service Worker
  GET_STREAMS: 'GET_STREAMS',
  GET_DOWNLOADS: 'GET_DOWNLOADS',
  GET_SETTINGS: 'GET_SETTINGS',
  SAVE_SETTINGS: 'SAVE_SETTINGS',
  START_DOWNLOAD: 'START_DOWNLOAD',
  PAUSE_DOWNLOAD: 'PAUSE_DOWNLOAD',
  RESUME_DOWNLOAD: 'RESUME_DOWNLOAD',
  CANCEL_DOWNLOAD: 'CANCEL_DOWNLOAD',
  START_RECORDING: 'START_RECORDING',
  STOP_RECORDING: 'STOP_RECORDING',
  CLEAR_COMPLETED: 'CLEAR_COMPLETED',
  CLEAR_CACHE: 'CLEAR_CACHE',
  OPEN_FILE: 'OPEN_FILE',

  // Service Worker → Offscreen
  OFFSCREEN_PROCESS: 'OFFSCREEN_PROCESS',
  OFFSCREEN_CANCEL: 'OFFSCREEN_CANCEL',
  OFFSCREEN_RECORD_START: 'OFFSCREEN_RECORD_START',
  OFFSCREEN_RECORD_STOP: 'OFFSCREEN_RECORD_STOP',

  // Offscreen → Service Worker
  DOWNLOAD_PROGRESS: 'DOWNLOAD_PROGRESS',
  DOWNLOAD_COMPLETE: 'DOWNLOAD_COMPLETE',
  DOWNLOAD_ERROR: 'DOWNLOAD_ERROR',
  SEGMENT_STATUS: 'SEGMENT_STATUS',

  // Keep-alive
  KEEP_ALIVE: 'KEEP_ALIVE',
};

// ─── Download States ────────────────────────────────────────────────────────────
export const DOWNLOAD_STATE = {
  QUEUED: 'queued',
  DOWNLOADING: 'downloading',
  PAUSED: 'paused',
  MUXING: 'muxing',
  COMPLETE: 'complete',
  ERROR: 'error',
  RECORDING: 'recording',
};

// ─── Segment States ─────────────────────────────────────────────────────────────
export const SEGMENT_STATE = {
  PENDING: 'pending',
  DOWNLOADING: 'downloading',
  DONE: 'done',
  ERROR: 'error',
  DECRYPTING: 'decrypting',
};

// ─── Icon States ────────────────────────────────────────────────────────────────
export const ICON_STATE = {
  IDLE: 'idle',
  DETECTED: 'detected',
  DOWNLOADING: 'downloading',
  ERROR: 'error',
};

// ─── Default Settings ───────────────────────────────────────────────────────────
export const DEFAULT_SETTINGS = {
  downloadSubfolder: 'StreamGrab',
  filenameTemplate: '[page_title]_[resolution]_[date]',
  concurrentThreads: 6,
  maxActiveDownloads: 1, // max downloads running simultaneously (others queue)
  maxRetries: 3, // max retries per segment (0 = unlimited)
  autoDownload: false, // TODO: implement auto-download on stream detection in network.js
  keepAwake: true,
  theme: 'dark', // TODO: implement light/dark theme switching in popup
  showVodStreams: false,
  showLiveStreams: true,
};

// ─── Filename Template Variables ────────────────────────────────────────────────
export const FILENAME_VARS = [
  { key: 'page_title', label: 'Page Title', example: 'My Video' },
  { key: 'resolution', label: 'Resolution', example: '1080p' },
  { key: 'date', label: 'Date', example: '2026-05-21' },
  { key: 'time', label: 'Time', example: '14-30-00' },
  { key: 'domain', label: 'Domain', example: 'example.com' },
  { key: 'quality', label: 'Quality Label', example: 'HD' },
  { key: 'bitrate', label: 'Bitrate', example: '5000kbps' },
];

// ─── IndexedDB Config ───────────────────────────────────────────────────────────
export const DB_NAME = 'streamgrab_segments';
export const DB_VERSION = 1;
export const STORE_SEGMENTS = 'segments';
export const STORE_BLOBS = 'blobs';

// ─── Misc Constants ─────────────────────────────────────────────────────────────
export const EXTENSION_NAME = 'StreamGrab Pro';
export const MAX_CONCURRENT_THREADS = 10;
export const MIN_CONCURRENT_THREADS = 1;
export const MAX_ACTIVE_DOWNLOADS = 5;
export const MIN_ACTIVE_DOWNLOADS = 1;
export const KEEP_ALIVE_INTERVAL_MS = 20000; // 20 seconds
export const SPEED_WINDOW_SIZE = 10; // Rolling average window for speed calculation
export const LIVE_POLL_MULTIPLIER = 0.5; // Poll at 50% of target duration for live streams
