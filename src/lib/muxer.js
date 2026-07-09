/**
 * muxer.js — mux.js Wrapper for TS → MP4 Transmuxing
 * 
 * Wraps the mux.js Transmuxer to convert MPEG-2 Transport Stream segments
 * into a single playable fragmented MP4 (fMP4) file. Processes segments
 * sequentially and assembles the final output with proper init segment.
 */

import muxjs from 'mux.js';
import { fixMp4Duration } from './mp4-duration-fix.js';

/**
 * Transmuxes an array of TS segment ArrayBuffers into a single MP4 Blob.
 * 
 * Process:
 * 1. Initialize mux.js Transmuxer
 * 2. Feed each TS segment sequentially
 * 3. Collect fMP4 fragments (init segment + data)
 * 4. Concatenate all fragments into a single Blob
 * 
 * @param {ArrayBuffer[]} segments - Array of TS segment data, in order
 * @param {Function} [onProgress] - Progress callback: (currentIndex, totalSegments) => void
 * @returns {Promise<Blob>} The final MP4 file as a Blob
 */
export async function transmuxSegments(segments, onProgress) {
  return new Promise((resolve, reject) => {
    try {
      const transmuxer = new muxjs.mp4.Transmuxer({
        keepOriginalTimestamps: false,
        remux: true,
      });

      let initSegment = null;
      const dataSegments = [];
      let doneCount = 0;   // Segments completed by transmuxer 'done' event
      let skippedCount = 0; // Empty segments skipped without transmuxing

      // Collect output from the transmuxer
      transmuxer.on('data', (segment) => {
        // First segment contains the init segment (ftyp + moov boxes)
        if (!initSegment) {
          initSegment = new Uint8Array(segment.initSegment);
        }

        // Collect the muxed data (moof + mdat boxes)
        dataSegments.push(new Uint8Array(segment.data));
      });

      transmuxer.on('done', () => {
        doneCount++;
        const totalProcessed = doneCount + skippedCount;

        // Report progress
        if (onProgress) {
          onProgress(totalProcessed, segments.length);
        }

        // If all segments have been processed, assemble the final blob
        if (totalProcessed >= segments.length) {
          if (!initSegment) {
            reject(new Error('Transmuxing failed: no output generated. The segments may be corrupted or in an unsupported format.'));
            return;
          }

          // Calculate total size for the final buffer
          let totalDataSize = 0;
          for (const seg of dataSegments) {
            totalDataSize += seg.byteLength;
          }

          // Assemble: [initSegment][data1][data2]...[dataN]
          const totalSize = initSegment.byteLength + totalDataSize;
          const outputBuffer = new Uint8Array(totalSize);

          let offset = 0;
          outputBuffer.set(initSegment, offset);
          offset += initSegment.byteLength;

          for (const seg of dataSegments) {
            outputBuffer.set(seg, offset);
            offset += seg.byteLength;
          }

          // Fix duration metadata for mobile player compatibility
          fixMp4Duration(outputBuffer);

          // Create the final MP4 blob
          const blob = new Blob([outputBuffer], { type: 'video/mp4' });

          console.log(
            `[StreamGrab Muxer] Transmuxing complete: ${segments.length} segments → ${formatBytes(blob.size)} MP4`
          );

          resolve(blob);
        }
      });

      transmuxer.on('error', (error) => {
        console.error('[StreamGrab Muxer] Transmuxer error:', error);
        // Don't reject immediately — some errors are recoverable
      });

      // Feed each segment into the transmuxer
      for (let i = 0; i < segments.length; i++) {
        const segmentData = new Uint8Array(segments[i]);

        if (segmentData.byteLength === 0) {
          console.warn(`[StreamGrab Muxer] Skipping empty segment ${i}`);
          skippedCount++;
          if (onProgress) onProgress(doneCount + skippedCount, segments.length);
          continue;
        }

        transmuxer.push(segmentData);
        transmuxer.flush();
      }

      // If we had no actual segments to process
      if (segments.length === 0 || segments.every(s => s.byteLength === 0)) {
        reject(new Error('No valid segments to transmux'));
      }
    } catch (error) {
      reject(new Error(`Transmuxer initialization failed: ${error.message}`));
    }
  });
}

/**
 * Transmuxes segments in streaming fashion, processing one at a time
 * to minimize memory usage for large downloads.
 * 
 * Instead of loading all segments into memory, this function reads
 * segments from IndexedDB one at a time, transmuxes each, and
 * collects only the output.
 * 
 * @param {Function} getSegment - Async function: (index) => ArrayBuffer
 * @param {number} totalSegments - Total number of segments
 * @param {Function} [onProgress] - Progress callback
 * @returns {Promise<Blob>} The final MP4 file as a Blob
 */
export async function transmuxStreaming(getSegment, totalSegments, onProgress) {
  return new Promise((resolve, reject) => {
    try {
      const transmuxer = new muxjs.mp4.Transmuxer({
        keepOriginalTimestamps: false,
        remux: true,
      });

      let initSegment = null;
      const dataSegments = [];

      transmuxer.on('data', (segment) => {
        if (!initSegment) {
          initSegment = new Uint8Array(segment.initSegment);
        }
        dataSegments.push(new Uint8Array(segment.data));
      });

      // Process segments one at a time
      let currentIndex = 0;
      let doneCount = 0;

      transmuxer.on('done', () => {
        doneCount++;
        if (onProgress) {
          onProgress(doneCount, totalSegments);
        }

        // Process next segment or finalize
        if (currentIndex < totalSegments) {
          processNext();
        } else if (doneCount >= totalSegments) {
          finalize();
        }
      });

      transmuxer.on('error', (error) => {
        console.error('[StreamGrab Muxer] Error at segment', currentIndex - 1, ':', error);
      });

      async function processNext() {
        if (currentIndex >= totalSegments) return;

        try {
          const segData = await getSegment(currentIndex);
          currentIndex++;

          if (!segData || segData.byteLength === 0) {
            console.warn(`[StreamGrab Muxer] Skipping empty segment ${currentIndex - 1}`);
            doneCount++;
            if (onProgress) onProgress(doneCount, totalSegments);

            if (currentIndex < totalSegments) {
              processNext();
            } else if (doneCount >= totalSegments) {
              finalize();
            }
            return;
          }

          transmuxer.push(new Uint8Array(segData));
          transmuxer.flush();
        } catch (error) {
          reject(new Error(`Failed to read segment ${currentIndex}: ${error.message}`));
        }
      }

      function finalize() {
        if (!initSegment) {
          reject(new Error('Transmuxing failed: no output generated'));
          return;
        }

        let totalDataSize = 0;
        for (const seg of dataSegments) {
          totalDataSize += seg.byteLength;
        }

        const totalSize = initSegment.byteLength + totalDataSize;
        const output = new Uint8Array(totalSize);

        let offset = 0;
        output.set(initSegment, offset);
        offset += initSegment.byteLength;

        for (const seg of dataSegments) {
          output.set(seg, offset);
          offset += seg.byteLength;
        }

        // Fix duration metadata for mobile player compatibility
        fixMp4Duration(output);

        const blob = new Blob([output], { type: 'video/mp4' });
        console.log(
          `[StreamGrab Muxer] Streaming transmux complete: ${totalSegments} segments → ${formatBytes(blob.size)}`
        );
        resolve({ blob, extension: 'mp4' });
      }

      // Start processing
      processNext();
    } catch (error) {
      reject(error);
    }
  });
}

/**
 * Concatenates segments directly without transmuxing.
 * Used as a fallback when transmuxing fails (e.g., if segments are already MP4).
 * 
 * @param {Function} getSegment - Async function: (index) => ArrayBuffer
 * @param {number} totalSegments - Total number of segments
 * @param {Function} [onProgress] - Progress callback
 * @returns {Promise<Blob>} The concatenated file as a Blob
 */
export async function concatenateStreaming(getSegment, totalSegments, onProgress) {
  let totalSize = 0;
  const buffers = [];

  for (let i = 0; i < totalSegments; i++) {
    const segData = await getSegment(i);
    if (segData && segData.byteLength > 0) {
      buffers.push(new Uint8Array(segData));
      totalSize += segData.byteLength;
    }
    if (onProgress) {
      onProgress(i + 1, totalSegments);
    }
  }

  if (buffers.length === 0) {
    throw new Error('Concatenation failed: no valid segments found');
  }

  let extension = 'ts'; // Default to TS for raw concatenated segments
  if (buffers.length > 0) {
    const firstBuf = buffers[0];
    // Check for ftyp box (MP4)
    if (firstBuf.length >= 8 && firstBuf[4] === 0x66 && firstBuf[5] === 0x74 && firstBuf[6] === 0x79 && firstBuf[7] === 0x70) {
      extension = 'mp4';
    }
  }

  const output = new Uint8Array(totalSize);
  let offset = 0;
  for (const buf of buffers) {
    output.set(buf, offset);
    offset += buf.byteLength;
  }

  const mimeType = extension === 'mp4' ? 'video/mp4' : 'video/mp2t';
  const blob = new Blob([output], { type: mimeType });
  return { blob, extension };
}

/**
 * Formats byte count into human-readable string.
 * @param {number} bytes
 * @returns {string}
 */
function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}
