/**
 * downloader.js — Concurrent Segment Download Pool
 * 
 * Manages parallel fetching of HLS segments with configurable concurrency,
 * exponential backoff retry, network resilience (auto-pause on offline),
 * and real-time progress reporting.
 */

import { SEGMENT_STATE, SPEED_WINDOW_SIZE } from './constants.js';
import { decryptSegment, needsDecryption, clearKeyCache } from './decryptor.js';
import { putSegment } from './db.js';

/**
 * Creates a concurrent download pool for fetching HLS segments.
 * 
 * @param {Object} options
 * @param {string} options.downloadId - Unique download identifier
 * @param {Array} options.segments - Array of segment objects from parser
 * @param {number} options.concurrency - Number of concurrent fetch workers
 * @param {Function} options.onSegmentComplete - Callback: (index, state, bytesDownloaded) => void
 * @param {Function} options.onProgress - Callback: (progress) => void with {downloaded, total, speed, eta}
 * @param {Function} options.onComplete - Callback: () => void when all segments downloaded
 * @param {Function} options.onError - Callback: (error) => void on fatal error
 * @returns {Object} Controller with pause(), resume(), cancel() methods
 */
export function createDownloadPool(options) {
  const {
    downloadId,
    segments,
    concurrency = 6,
    maxRetries = 0, // 0 = unlimited
    onSegmentComplete,
    onProgress,
    onComplete,
    onError,
  } = options;

  // ─── State ──────────────────────────────────────────────────────────────────
  const segmentStates = new Array(segments.length).fill(SEGMENT_STATE.PENDING);
  let downloadedCount = 0;
  let totalBytesDownloaded = 0;
  let isPaused = false;
  let isCancelled = false;
  let activeWorkers = 0;
  let currentIndex = 0; // Next segment to pick up

  // Speed & ETA tracking
  const speedSamples = []; // { timestamp, bytes }
  let lastSpeedUpdate = Date.now();

  // Network monitoring
  let isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  const handleOnline = () => {
    isOnline = true;
    console.log('[StreamGrab DL] Network restored, resuming...');
    if (!isPaused && !isCancelled) {
      spawnWorkers();
    }
  };
  const handleOffline = () => {
    isOnline = false;
    console.log('[StreamGrab DL] Network lost, pausing...');
  };

  if (typeof self !== 'undefined') {
    self.addEventListener('online', handleOnline);
    self.addEventListener('offline', handleOffline);
  }

  // AbortController for cancellation
  let abortController = new AbortController();

  // ─── Speed Calculation ──────────────────────────────────────────────────────
  function recordSpeed(bytes) {
    const now = Date.now();
    speedSamples.push({ timestamp: now, bytes });

    // Keep only recent samples
    while (speedSamples.length > SPEED_WINDOW_SIZE) {
      speedSamples.shift();
    }
  }

  function calculateSpeed() {
    if (speedSamples.length < 2) return 0;

    const first = speedSamples[0];
    const last = speedSamples[speedSamples.length - 1];
    const timeDiff = (last.timestamp - first.timestamp) / 1000; // seconds

    if (timeDiff < 0.1) return 0; // Need at least 100ms of data for meaningful speed

    let totalBytes = 0;
    for (const sample of speedSamples) {
      totalBytes += sample.bytes;
    }

    return totalBytes / timeDiff; // bytes per second
  }

  function calculateETA() {
    const speed = calculateSpeed();
    if (speed === 0) return Infinity;

    const remainingSegments = segments.length - downloadedCount;
    if (remainingSegments <= 0) return 0;

    // Estimate remaining bytes based on average segment size
    const avgSegmentSize = downloadedCount > 0
      ? totalBytesDownloaded / downloadedCount
      : 0;
    const remainingBytes = avgSegmentSize * remainingSegments;

    return remainingBytes / speed; // seconds
  }

  // ─── Progress Reporting ─────────────────────────────────────────────────────
  function reportProgress() {
    if (onProgress) {
      const speed = calculateSpeed();
      const eta = calculateETA();

      onProgress({
        downloadId,
        downloaded: downloadedCount,
        total: segments.length,
        percent: segments.length > 0
          ? Math.round((downloadedCount / segments.length) * 100)
          : 0,
        bytesDownloaded: totalBytesDownloaded,
        speed, // bytes/sec
        eta, // seconds
        segmentStates: [...segmentStates],
      });
    }
  }

  // ─── Segment Fetch Worker ───────────────────────────────────────────────────
  async function fetchSegment(segment, index) {
    let retryCount = 0;
    const maxBackoff = 30000; // 30 seconds max

    while (!isCancelled) {
      // Wait if paused or offline
      while ((isPaused || !isOnline) && !isCancelled) {
        await sleep(500);
      }

      if (isCancelled) return;

      try {
        segmentStates[index] = SEGMENT_STATE.DOWNLOADING;
        if (onSegmentComplete) {
          onSegmentComplete(index, SEGMENT_STATE.DOWNLOADING, 0);
        }

        // Build fetch options
        const fetchOptions = {
          signal: abortController.signal,
          credentials: 'include',
        };

        // Handle byte-range requests
        if (segment.byteRange) {
          const start = segment.byteRange.offset || 0;
          const end = start + segment.byteRange.length - 1;
          fetchOptions.headers = {
            Range: `bytes=${start}-${end}`,
          };
        }

        // Fetch the segment
        const response = await fetch(segment.url, fetchOptions);

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        let segmentData = await response.arrayBuffer();

        // Decrypt if needed
        if (needsDecryption(segment)) {
          segmentStates[index] = SEGMENT_STATE.DECRYPTING;
          segmentData = await decryptSegment(
            segmentData,
            segment.encryption.uri,
            segment.iv
          );
        }

        // Store in IndexedDB
        await putSegment(downloadId, index, segmentData);

        // Update state
        segmentStates[index] = SEGMENT_STATE.DONE;
        downloadedCount++;
        totalBytesDownloaded += segmentData.byteLength;
        recordSpeed(segmentData.byteLength);

        if (onSegmentComplete) {
          onSegmentComplete(index, SEGMENT_STATE.DONE, segmentData.byteLength);
        }

        reportProgress();
        return; // Success — exit retry loop

      } catch (error) {
        if (isCancelled || error.name === 'AbortError') {
          return;
        }

        retryCount++;
        segmentStates[index] = SEGMENT_STATE.ERROR;

        if (onSegmentComplete) {
          onSegmentComplete(index, SEGMENT_STATE.ERROR, 0);
        }

        // Check retry limit (0 = unlimited)
        if (maxRetries > 0 && retryCount >= maxRetries) {
          console.error(
            `[StreamGrab DL] Segment ${index} permanently failed after ${retryCount} attempts: ${error.message}`
          );
          segmentStates[index] = SEGMENT_STATE.ERROR;
          if (onError) {
            onError(new Error(`Segment ${index} failed after ${retryCount} retries: ${error.message}`));
          }
          return;
        }

        // Exponential backoff
        const backoff = Math.min(1000 * Math.pow(2, retryCount - 1), maxBackoff);
        console.warn(
          `[StreamGrab DL] Segment ${index} failed (attempt ${retryCount}): ${error.message}. Retrying in ${backoff}ms...`
        );

        await sleep(backoff);

        // Reset state back to pending for retry
        segmentStates[index] = SEGMENT_STATE.PENDING;
      }
    }
  }

  // ─── Worker Pool ────────────────────────────────────────────────────────────
  function spawnWorkers() {
    while (activeWorkers < concurrency && currentIndex < segments.length) {
      if (isPaused || isCancelled || !isOnline) break;

      const idx = currentIndex++;
      activeWorkers++;

      fetchSegment(segments[idx], idx).then(() => {
        activeWorkers--;

        // Check if all segments are done
        if (downloadedCount >= segments.length) {
          cleanup();
          if (onComplete) onComplete();
        } else {
          // Spawn next worker
          spawnWorkers();
        }
      });
    }
  }

  // ─── Cleanup ────────────────────────────────────────────────────────────────
  function cleanup() {
    if (typeof self !== 'undefined') {
      self.removeEventListener('online', handleOnline);
      self.removeEventListener('offline', handleOffline);
    }
    clearKeyCache();
  }

  // ─── Controller API ─────────────────────────────────────────────────────────
  const controller = {
    /**
     * Start the download pool.
     */
    start() {
      console.log(
        `[StreamGrab DL] Starting download: ${segments.length} segments, ${concurrency} threads`
      );
      spawnWorkers();
    },

    /**
     * Pause all downloads. Active fetches will complete but no new ones start.
     */
    pause() {
      isPaused = true;
      console.log('[StreamGrab DL] Download paused');
    },

    /**
     * Resume paused downloads.
     */
    resume() {
      isPaused = false;
      console.log('[StreamGrab DL] Download resumed');
      spawnWorkers();
    },

    /**
     * Cancel all downloads and abort active fetches.
     */
    cancel() {
      isCancelled = true;
      abortController.abort();
      cleanup();
      console.log('[StreamGrab DL] Download cancelled');
    },

    /**
     * Get current download state.
     */
    getState() {
      return {
        downloadedCount,
        totalSegments: segments.length,
        isPaused,
        isCancelled,
        isOnline,
        segmentStates: [...segmentStates],
        speed: calculateSpeed(),
        eta: calculateETA(),
        totalBytesDownloaded,
      };
    },
  };

  return controller;
}

/**
 * Utility: sleep for a given number of milliseconds.
 * @param {number} ms
 * @returns {Promise<void>}
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
