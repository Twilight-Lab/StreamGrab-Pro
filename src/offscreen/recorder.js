import { MSG, LIVE_POLL_MULTIPLIER } from '../lib/constants.js';
import { parseMediaPlaylist, isM3U8 } from '../lib/parser.js';
import { decryptSegment } from '../lib/decryptor.js';
import { getSegment, putSegment, deleteDownloadSegments } from '../lib/db.js';
import { transmuxStreaming } from '../lib/muxer.js';
import { downloadControllers } from './controllers.js';

export async function handleRecordStart(message) {
  const { downloadId, playlistUrl, concurrency } = message;

  let isRecording = true;
  const knownSegments = new Set();
  const allSegments = [];
  const activeDownloads = new Set();
  let pollInterval;

  const controller = {
    cancel() {
      isRecording = false;
      if (pollInterval) clearInterval(pollInterval);
    },
    pause() {
      if (pollInterval) clearInterval(pollInterval);
    },
    resume() {
      if (isRecording) startPolling();
    },
    async stop() {
      isRecording = false;
      if (pollInterval) clearInterval(pollInterval);
      await Promise.all(Array.from(activeDownloads));
      return allSegments.length;
    }
  };

  downloadControllers.set(downloadId, controller);

  async function pollPlaylist() {
    if (!isRecording) return;
    try {
      const response = await fetch(playlistUrl, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const text = await response.text();
      if (!isM3U8(text)) return;
      const parsed = parseMediaPlaylist(text, playlistUrl);

      for (const segment of parsed.segments) {
        if (!knownSegments.has(segment.url)) {
          knownSegments.add(segment.url);
          const idx = allSegments.length;
          segment.index = idx;
          allSegments.push(segment);
          const promise = downloadSingleSegment(downloadId, segment, idx).finally(() => activeDownloads.delete(promise));
          activeDownloads.add(promise);
        }
      }
      chrome.runtime.sendMessage({
        type: MSG.DOWNLOAD_PROGRESS,
        downloadId, progress: 0, downloaded: allSegments.length,
        total: allSegments.length, speed: 0, eta: 0, recording: true,
      });
    } catch (error) {
      console.error('[StreamGrab OFF] Live poll error:', error.message);
    }
  }

  function startPolling() {
    const intervalMs = Math.max(2000, 5000 * LIVE_POLL_MULTIPLIER);
    pollPlaylist();
    pollInterval = setInterval(pollPlaylist, intervalMs);
  }

  startPolling();
}

async function downloadSingleSegment(downloadId, segment, index) {
  try {
    const response = await fetch(segment.url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.arrayBuffer();
    let finalData = data;
    if (segment.encryption && segment.encryption.method === 'AES-128') {
      finalData = await decryptSegment(data, segment.encryption.uri, segment.iv);
    }
    await putSegment(downloadId, index, finalData);
  } catch (error) {
    console.error(`[StreamGrab OFF] Failed to download live segment ${index}:`, error.message);
  }
}

export async function handleRecordStop(message) {
  const controller = downloadControllers.get(message.downloadId);
  let segmentCount = 0;
  if (controller && controller.stop) segmentCount = await controller.stop();
  else if (controller) controller.cancel();

  await muxRecording(message.downloadId, segmentCount);
}

async function muxRecording(downloadId, segmentCount) {
  try {
    if (!segmentCount || segmentCount === 0) {
      let count = 0;
      let hasMore = true;
      while (hasMore) {
        const data = await getSegment(downloadId, count);
        if (data && data.byteLength > 0) count++;
        else hasMore = false;
      }
      segmentCount = count;
    }

    if (segmentCount === 0) {
      chrome.runtime.sendMessage({ type: MSG.DOWNLOAD_ERROR, downloadId, error: 'No segments recorded' });
      return;
    }

    console.log(`[StreamGrab OFF] Muxing ${segmentCount} recorded segments...`);
    const { blob: mp4Blob, extension } = await transmuxStreaming(
      (index) => getSegment(downloadId, index),
      segmentCount,
      (current, total) => console.log(`[StreamGrab OFF] Muxing recording: ${current}/${total}`)
    );

    const blobUrl = URL.createObjectURL(mp4Blob);
    chrome.runtime.sendMessage({ type: MSG.DOWNLOAD_COMPLETE, downloadId, blobUrl, size: mp4Blob.size, extension });
    await deleteDownloadSegments(downloadId, segmentCount);
    downloadControllers.delete(downloadId);
  } catch (error) {
    console.error('[StreamGrab OFF] Recording mux failed:', error);
    chrome.runtime.sendMessage({ type: MSG.DOWNLOAD_ERROR, downloadId, error: `Recording mux failed: ${error.message}` });
  }
}
