import { DOWNLOAD_STATE } from '../lib/constants.js';
import { isMasterPlaylist, parseMasterPlaylist, parseMediaPlaylist } from '../lib/parser.js';
import { generateFilename, buildDownloadPath } from '../lib/filename.js';
import { activeDownloads, activeChromeDownloads, state, broadcastState } from './state.js';
import { updateIcon, updateIconForDownloads } from './icon.js';
import { ensureOffscreen, sendToOffscreen } from './offscreen-manager.js';

export async function startDownload(message) {
  const downloadId = `dl_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;

  // Fetch and parse the selected quality's playlist
  const playlistUrl = message.qualityUrl || message.streamUrl;
  let playlistText;

  try {
    const response = await fetch(playlistUrl);
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    playlistText = await response.text();
  } catch (error) {
    return { error: `Failed to fetch playlist: ${error.message}` };
  }

  let mediaPlaylistUrl = playlistUrl;
  let mediaPlaylistText = playlistText;
  let audioSegments = [];

  // If this is a master playlist (user clicked the master URL directly), resolve the variant
  if (isMasterPlaylist(playlistText)) {
    const master = parseMasterPlaylist(playlistText, playlistUrl);
    if (master.variants.length > 0) {
      const variant = master.variants.find(v => v.url === message.qualityUrl) || master.variants[0];
      mediaPlaylistUrl = variant.url;
      try {
        const response = await fetch(mediaPlaylistUrl);
        if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        mediaPlaylistText = await response.text();
      } catch (error) {
        return { error: `Failed to fetch variant playlist: ${error.message}` };
      }

      // Use audio URL from the variant if not already provided in the message
      if (!message.audioUrl && variant.audioUrl) {
        message.audioUrl = variant.audioUrl;
      }
    }
  }

  // Fetch the demuxed audio playlist if we have an audio URL
  if (message.audioUrl) {
    try {
      console.log(`[StreamGrab SW] Fetching audio playlist: ${message.audioUrl}`);
      const audioRes = await fetch(message.audioUrl);
      if (!audioRes.ok) throw new Error(`HTTP ${audioRes.status}: ${audioRes.statusText}`);
      const audioText = await audioRes.text();
      const audioParsed = parseMediaPlaylist(audioText, message.audioUrl);
      audioSegments = audioParsed.segments;
      console.log(`[StreamGrab SW] Audio playlist parsed: ${audioSegments.length} segments`);
    } catch (e) {
      console.warn('[StreamGrab SW] Failed to fetch audio playlist, proceeding without audio:', e);
    }
  }

  const parsed = parseMediaPlaylist(mediaPlaylistText, mediaPlaylistUrl);
  const totalSegments = parsed.segmentCount + audioSegments.length;

  const filename = generateFilename(state.settings.filenameTemplate, {
    page_title: message.pageTitle || 'Untitled',
    resolution: message.resolution || 'unknown',
    domain: message.domain || 'unknown',
    quality: message.quality || '',
    bitrate: message.bitrate || '',
  });

  const downloadInfo = {
    id: downloadId,
    filename,
    streamUrl: message.streamUrl,
    qualityUrl: playlistUrl,
    resolution: message.resolution || 'unknown',
    quality: message.quality || '',
    pageTitle: message.pageTitle || 'Untitled',
    domain: message.domain || 'unknown',
    state: DOWNLOAD_STATE.DOWNLOADING,
    progress: 0,
    speed: 0,
    eta: 0,
    bytesDownloaded: 0,
    totalSegments: totalSegments,
    segmentStates: [],
    isLive: parsed.isLive,
    startedAt: Date.now(),
    tabId: message.tabId,
    error: null,
    chromeDownloadId: null,
  };

  activeDownloads.set(downloadId, downloadInfo);
  updateIcon(message.tabId, 'downloading');
  broadcastState();

  if (state.settings.keepAwake) chrome.power.requestKeepAwake('display');

  await ensureOffscreen();
  await sendToOffscreen({
    type: 'OFFSCREEN_PROCESS',
    downloadId,
    segments: parsed.segments,
    audioSegments: audioSegments,
    concurrency: state.settings.concurrentThreads,
    mediaPlaylistUrl,
    isLive: parsed.isLive,
    targetDuration: parsed.targetDuration,
  });

  console.log(`[StreamGrab SW] Download started: ${downloadId} — ${filename}`);
  return { success: true, downloadId };
}

export async function startRecording(message) {
  const downloadId = `rec_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
  const filename = generateFilename(state.settings.filenameTemplate, {
    page_title: message.pageTitle || 'Live Recording',
    resolution: message.resolution || 'live',
    domain: message.domain || 'unknown',
  });

  const downloadInfo = {
    id: downloadId,
    filename,
    streamUrl: message.streamUrl,
    qualityUrl: message.qualityUrl,
    resolution: message.resolution || 'live',
    pageTitle: message.pageTitle || 'Live Recording',
    domain: message.domain || 'unknown',
    state: DOWNLOAD_STATE.RECORDING,
    progress: 0,
    speed: 0,
    eta: 0,
    bytesDownloaded: 0,
    totalSegments: 0,
    segmentStates: [],
    isLive: true,
    startedAt: Date.now(),
    tabId: message.tabId,
    error: null,
  };

  activeDownloads.set(downloadId, downloadInfo);
  broadcastState();

  await ensureOffscreen();
  await sendToOffscreen({
    type: 'OFFSCREEN_RECORD_START',
    downloadId,
    playlistUrl: message.qualityUrl || message.streamUrl,
    concurrency: state.settings.concurrentThreads,
  });

  if (state.settings.keepAwake) chrome.power.requestKeepAwake('display');
  updateIcon(message.tabId, 'downloading');

  return { success: true, downloadId };
}

export async function handleDownloadComplete(message) {
  const dl = activeDownloads.get(message.downloadId);
  if (!dl) return;

  dl.state = DOWNLOAD_STATE.COMPLETE;
  dl.progress = 100;
  dl.completedAt = Date.now();
  broadcastState();

  if (message.blobUrl) {
    try {
      let finalFilename = dl.filename;
      if (message.extension && message.extension !== 'mp4' && finalFilename.endsWith('.mp4')) {
        finalFilename = finalFilename.replace(/\.mp4$/, `.${message.extension}`);
        dl.filename = finalFilename; // update the state
      }

      const downloadPath = buildDownloadPath(state.settings.downloadSubfolder, finalFilename);
      const chromeDownloadId = await chrome.downloads.download({
        url: message.blobUrl,
        filename: downloadPath,
        conflictAction: 'uniquify',
      });
      dl.chromeDownloadId = chromeDownloadId;
      activeChromeDownloads.add(chromeDownloadId);
      broadcastState();
      console.log(`[StreamGrab SW] File saved: ${downloadPath}`);
    } catch (error) {
      console.error('[StreamGrab SW] Failed to save file:', error);
      dl.error = error.message;
      dl.state = DOWNLOAD_STATE.ERROR;
      broadcastState();
    }
  }

  updateIconForDownloads();
}
