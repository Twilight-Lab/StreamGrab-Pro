import { DEFAULT_SETTINGS } from '../lib/constants.js';

// Detected M3U8 streams per tab: Map<tabId, Map<url, streamInfo>>
export const detectedStreams = new Map();

// Active downloads: Map<downloadId, downloadInfo>
export const activeDownloads = new Map();

// Active chrome downloads: Set<chromeDownloadId>
export const activeChromeDownloads = new Set();

// Settings cache
export const state = {
  settings: { ...DEFAULT_SETTINGS }
};

// Initialize settings
chrome.storage.local.get('settings', (result) => {
  if (result.settings) {
    state.settings = { ...DEFAULT_SETTINGS, ...result.settings };
  }
});

/**
 * Broadcasts current state to the popup.
 * Connects to a long-lived port or sends a broadcast message.
 */
export function broadcastState() {
  const streamsPayload = Array.from(detectedStreams.entries()).map(([tabId, tabStreams]) => ({
    tabId,
    streams: Array.from(tabStreams.values())
  }));

  const downloadsPayload = Array.from(activeDownloads.values()).map(d => ({
    ...d,
    segments: undefined // Don't send huge segment arrays
  }));

  // Send message to any active UI listeners
  chrome.runtime.sendMessage({
    type: 'STATE_SYNC',
    streams: streamsPayload,
    downloads: downloadsPayload,
    settings: state.settings
  }).catch(() => {
    // Ignore error when popup is closed
  });
}
