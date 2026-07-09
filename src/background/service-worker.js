import { MSG, DOWNLOAD_STATE, ICON_STATE, DEFAULT_SETTINGS } from '../lib/constants.js';
import { cleanPageTitle } from '../lib/filename.js';
import { detectedStreams, activeDownloads, activeChromeDownloads, state, broadcastState } from './state.js';
import { updateIcon, updateBadge, updateIconForDownloads } from './icon.js';
import { ensureOffscreen, sendToOffscreen, closeOffscreen } from './offscreen-manager.js';
import { startDownload, startRecording, handleDownloadComplete, processQueue } from './downloads.js';
import { isM3U8Url, handleDetectedM3U8, clearTabUrlCache } from './network.js';

let keepAlivePort = null;

// ─── Network Interception ─────────────────────────────────────────────────────
chrome.webRequest.onBeforeRequest.addListener(
  (details) => {
    if (details.tabId < 0) return;
    if (isM3U8Url(details.url)) handleDetectedM3U8(details.tabId, details.url);
  },
  { urls: ['<all_urls>'] }
);

chrome.webRequest.onHeadersReceived.addListener(
  (details) => {
    if (details.tabId < 0) return;
    const contentType = details.responseHeaders?.find(h => h.name.toLowerCase() === 'content-type');
    if (contentType && contentType.value) {
      const ct = contentType.value.toLowerCase();
      if (ct.includes('mpegurl') || ct.includes('x-mpegurl') || ct.includes('vnd.apple.mpegurl')) {
        handleDetectedM3U8(details.tabId, details.url);
      }
    }
  },
  { urls: ['<all_urls>'] },
  ['responseHeaders']
);

// ─── Tab Cleanup ──────────────────────────────────────────────────────────────
chrome.tabs.onRemoved.addListener((tabId) => {
  detectedStreams.delete(tabId);
  clearTabUrlCache(tabId);
  broadcastState();
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'loading' && changeInfo.url) {
    detectedStreams.delete(tabId);
    clearTabUrlCache(tabId);
    updateIcon(tabId, ICON_STATE.IDLE);
    updateBadge(tabId);
    broadcastState();
  }
});

// ─── Message Handler ──────────────────────────────────────────────────────────
const SW_HANDLED_TYPES = [
  MSG.M3U8_DETECTED, MSG.PAGE_INFO, MSG.GET_STREAMS, MSG.GET_DOWNLOADS,
  MSG.GET_SETTINGS, MSG.SAVE_SETTINGS, MSG.START_DOWNLOAD, MSG.PAUSE_DOWNLOAD,
  MSG.RESUME_DOWNLOAD, MSG.CANCEL_DOWNLOAD, MSG.START_RECORDING, MSG.STOP_RECORDING,
  MSG.CLEAR_COMPLETED, MSG.CLEAR_CACHE, MSG.OPEN_FILE, MSG.DOWNLOAD_PROGRESS,
  MSG.DOWNLOAD_COMPLETE, MSG.DOWNLOAD_ERROR, MSG.KEEP_ALIVE, 'GET_STATE'
];

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !SW_HANDLED_TYPES.includes(message.type)) return false;

  const handle = async () => {
    try {
      switch (message.type) {
        case 'GET_STATE': {
          const streamsPayload = Array.from(detectedStreams.entries()).map(([tId, tabStreams]) => ({
            tabId: tId, streams: Array.from(tabStreams.values())
          }));
          const downloadsPayload = Array.from(activeDownloads.values()).map(d => ({ ...d, segments: undefined }));
          return { streams: streamsPayload, downloads: downloadsPayload, settings: state.settings };
        }
        case MSG.M3U8_DETECTED: {
          const tabId = sender.tab?.id;
          if (tabId !== undefined && message.url) handleDetectedM3U8(tabId, message.url);
          return { success: true };
        }
        case MSG.PAGE_INFO: {
          const tabId = sender.tab?.id;
          if (tabId !== undefined && detectedStreams.has(tabId)) {
            const tabStreams = detectedStreams.get(tabId);
            for (const [, stream] of tabStreams) {
              if (!stream.pageTitle || stream.pageTitle === 'Untitled') {
                stream.pageTitle = cleanPageTitle(message.title);
              }
            }
            broadcastState();
          }
          return { success: true };
        }
        case MSG.GET_STREAMS: {
          const tabId = message.tabId;
          const tabStreams = detectedStreams.get(tabId);
          return { streams: tabStreams ? Array.from(tabStreams.values()) : [] };
        }
        case MSG.GET_DOWNLOADS: {
          return { downloads: Array.from(activeDownloads.values()).map(d => ({ ...d, segments: undefined })) };
        }
        case MSG.GET_SETTINGS: {
          return { settings: { ...state.settings } };
        }
        case MSG.SAVE_SETTINGS: {
          state.settings = { ...DEFAULT_SETTINGS, ...message.settings };
          await chrome.storage.local.set({ settings: state.settings });
          broadcastState();
          return { success: true };
        }
        case MSG.START_DOWNLOAD: {
          return await startDownload(message);
        }
        case MSG.PAUSE_DOWNLOAD: {
          await sendToOffscreen({ type: MSG.OFFSCREEN_CANCEL, downloadId: message.downloadId, action: 'pause' }).catch(() => {});
          const dl = activeDownloads.get(message.downloadId);
          if (dl) dl.state = DOWNLOAD_STATE.PAUSED;
          broadcastState();
          return { success: true };
        }
        case MSG.RESUME_DOWNLOAD: {
          await ensureOffscreen();
          await sendToOffscreen({ type: MSG.OFFSCREEN_PROCESS, downloadId: message.downloadId, action: 'resume' });
          const dl2 = activeDownloads.get(message.downloadId);
          if (dl2) dl2.state = DOWNLOAD_STATE.DOWNLOADING;
          broadcastState();
          return { success: true };
        }
        case MSG.CANCEL_DOWNLOAD: {
          await sendToOffscreen({ type: MSG.OFFSCREEN_CANCEL, downloadId: message.downloadId, action: 'cancel' }).catch(() => {});
          activeDownloads.delete(message.downloadId);
          if (activeDownloads.size === 0 && message.tabId) {
            const hasStreams = detectedStreams.has(message.tabId) && detectedStreams.get(message.tabId).size > 0;
            updateIcon(message.tabId, hasStreams ? ICON_STATE.DETECTED : ICON_STATE.IDLE);
          }
          broadcastState();
          checkAndCloseOffscreen();
          await processQueue();
          return { success: true };
        }
        case MSG.START_RECORDING: {
          return await startRecording(message);
        }
        case MSG.STOP_RECORDING: {
          const dl = activeDownloads.get(message.downloadId);
          if (dl) {
            dl.state = DOWNLOAD_STATE.MUXING;
            broadcastState();
          }
          await sendToOffscreen({ type: MSG.OFFSCREEN_RECORD_STOP, downloadId: message.downloadId }).catch(() => {});
          return { success: true };
        }
        case MSG.CLEAR_COMPLETED: {
          for (const [id, dl] of activeDownloads) {
            if (dl.state === DOWNLOAD_STATE.COMPLETE || dl.state === DOWNLOAD_STATE.ERROR) {
              activeDownloads.delete(id);
            }
          }
          broadcastState();
          return { success: true };
        }
        case MSG.CLEAR_CACHE: {
          await sendToOffscreen({ type: 'CLEAR_CACHE' });
          return { success: true };
        }
        case MSG.OPEN_FILE: {
          if (message.chromeDownloadId) chrome.downloads.show(message.chromeDownloadId);
          return { success: true };
        }
        case MSG.DOWNLOAD_PROGRESS: {
          const dl3 = activeDownloads.get(message.downloadId);
          if (dl3) {
            dl3.progress = message.progress;
            dl3.speed = message.speed;
            dl3.eta = message.eta;
            dl3.segmentStates = message.segmentStates;
            dl3.bytesDownloaded = message.bytesDownloaded;
            if (message.downloaded !== undefined) dl3.downloaded = message.downloaded;
            if (message.total !== undefined) dl3.totalSegments = message.total;
            if (message.progress % 5 === 0 || message.progress === 100 || Date.now() - (dl3._lastBroadcast || 0) > 500) {
              dl3._lastBroadcast = Date.now();
              broadcastState();
            }
          }
          return { success: true };
        }
        case MSG.DOWNLOAD_COMPLETE: {
          await handleDownloadComplete(message);
          checkAndCloseOffscreen();
          return { success: true };
        }
        case MSG.DOWNLOAD_ERROR: {
          const dl4 = activeDownloads.get(message.downloadId);
          if (dl4) {
            dl4.state = DOWNLOAD_STATE.ERROR;
            dl4.error = message.error;
          }
          updateIconForDownloads();
          broadcastState();
          checkAndCloseOffscreen();
          await processQueue();
          return { success: true };
        }
        case MSG.KEEP_ALIVE: {
          return { alive: true };
        }
        default: return { error: `Unknown message type: ${message.type}` };
      }
    } catch (error) {
      console.error(`[StreamGrab SW] Error handling ${message.type}:`, error);
      return { error: error.message };
    }
  };

  handle().then(sendResponse);
  return true;
});

// ─── Keep-Alive ───────────────────────────────────────────────────────────────
chrome.runtime.onConnect.addListener((port) => {
  if (port.name === 'keepAlive') {
    keepAlivePort = port;
    port.onDisconnect.addListener(() => { keepAlivePort = null; });
  }
});

// ─── Chrome Downloads Tracker ──────────────────────────────────────────────────
export function checkAndCloseOffscreen() {
  const hasActiveInternal = Array.from(activeDownloads.values()).some(
    d => d.state === DOWNLOAD_STATE.DOWNLOADING || d.state === DOWNLOAD_STATE.RECORDING || d.state === DOWNLOAD_STATE.MUXING
  );
  if (!hasActiveInternal && activeChromeDownloads.size === 0) {
    console.log('[StreamGrab SW] All downloads complete. Closing offscreen document.');
    closeOffscreen();
    if (state.settings.keepAwake) {
      chrome.power.releaseKeepAwake();
    }
  }
}

chrome.downloads.onChanged.addListener((delta) => {
  if (activeChromeDownloads.has(delta.id)) {
    if (delta.state && (delta.state.current === 'complete' || delta.state.current === 'interrupted')) {
      activeChromeDownloads.delete(delta.id);
      checkAndCloseOffscreen();
    }
  }
});

console.log('[StreamGrab SW] Service worker initialized modularly');
