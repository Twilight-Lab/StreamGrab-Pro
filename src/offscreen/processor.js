import { MSG } from '../lib/constants.js';
import { createDownloadPool } from '../lib/downloader.js';
import { transmuxStreaming, concatenateStreaming } from '../lib/muxer.js';
import { getSegment, deleteDownloadSegments } from '../lib/db.js';
import { downloadControllers } from './controllers.js';
import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile } from '@ffmpeg/util';

export async function handleProcess(message) {
  const { downloadId, segments, audioSegments, concurrency, maxRetries, action } = message;

  if (action === 'resume') {
    const controller = downloadControllers.get(downloadId);
    if (controller) controller.resume();
    return;
  }

  const allSegments = segments.concat(audioSegments || []);
  console.log(`[StreamGrab OFF] Processing download ${downloadId}: ${allSegments.length} segments, ${concurrency} threads`);

  const pool = createDownloadPool({
    downloadId,
    segments: allSegments,
    concurrency,
    maxRetries: maxRetries || 0,
    onSegmentComplete: (index, state, bytes) => {
      chrome.runtime.sendMessage({ type: MSG.SEGMENT_STATUS, downloadId, index, state, bytes });
    },
    onProgress: (progress) => {
      chrome.runtime.sendMessage({
        type: MSG.DOWNLOAD_PROGRESS,
        downloadId,
        progress: progress.percent,
        downloaded: progress.downloaded,
        total: progress.total,
        speed: progress.speed,
        eta: progress.eta,
        segmentStates: progress.segmentStates,
        bytesDownloaded: progress.bytesDownloaded,
      });
    },
    onComplete: async () => {
      console.log(`[StreamGrab OFF] All segments downloaded for ${downloadId}. Starting transmux...`);
      chrome.runtime.sendMessage({ type: MSG.DOWNLOAD_PROGRESS, downloadId, progress: 100, muxing: true });

      try {
        let videoResult;
        try {
          videoResult = await transmuxStreaming(
            (index) => getSegment(downloadId, index),
            segments.length,
            (current, total) => console.log(`[StreamGrab OFF] Video Muxing: ${current}/${total}`)
          );
        } catch (muxError) {
          console.warn(`[StreamGrab OFF] Video Transmuxing failed, falling back to concatenation:`, muxError);
          videoResult = await concatenateStreaming(
            (index) => getSegment(downloadId, index),
            segments.length,
            (current, total) => console.log(`[StreamGrab OFF] Video Concatenating: ${current}/${total}`)
          );
        }

        let finalBlob = videoResult.blob;
        let finalExtension = videoResult.extension;

        if (audioSegments && audioSegments.length > 0) {
          let audioResult;
          try {
            audioResult = await transmuxStreaming(
              (index) => getSegment(downloadId, segments.length + index),
              audioSegments.length,
              (current, total) => console.log(`[StreamGrab OFF] Audio Muxing: ${current}/${total}`)
            );
          } catch (muxError) {
            console.warn(`[StreamGrab OFF] Audio Transmuxing failed, falling back:`, muxError);
            audioResult = await concatenateStreaming(
              (index) => getSegment(downloadId, segments.length + index),
              audioSegments.length,
              (current, total) => console.log(`[StreamGrab OFF] Audio Concatenating: ${current}/${total}`)
            );
          }

          console.log(`[StreamGrab OFF] Merging audio and video with FFmpeg...`);
          try {
            const ffmpeg = new FFmpeg();
            ffmpeg.on('log', ({ message }) => console.log('[FFmpeg]', message));
            await ffmpeg.load({
              coreURL: chrome.runtime.getURL('ffmpeg/ffmpeg-core.js'),
              wasmURL: chrome.runtime.getURL('ffmpeg/ffmpeg-core.wasm'),
            });
            
            const vidExt = videoResult.extension || 'mp4';
            const audExt = audioResult.extension || 'mp4';
            
            await ffmpeg.writeFile(`video.${vidExt}`, await fetchFile(videoResult.blob));
            await ffmpeg.writeFile(`audio.${audExt}`, await fetchFile(audioResult.blob));
            
            // Mux them without re-encoding, explicitly mapping video from file 0, audio from file 1
            await ffmpeg.exec([
              '-i', `video.${vidExt}`, 
              '-i', `audio.${audExt}`, 
              '-map', '0:v:0?', 
              '-map', '1:a:0?', 
              '-c', 'copy', 
              '-shortest', 
              `output.mp4`
            ]);
            
            const outputData = await ffmpeg.readFile(`output.mp4`);
            finalBlob = new Blob([outputData.buffer], { type: 'video/mp4' });
            finalExtension = 'mp4';
          } catch (err) {
            console.error(`[StreamGrab OFF] FFmpeg merging failed!`, err);
            // Fallback to just returning video if merging fails
          }
        }

        const blobUrl = URL.createObjectURL(finalBlob);

        chrome.runtime.sendMessage({ type: MSG.DOWNLOAD_COMPLETE, downloadId, blobUrl, size: finalBlob.size, extension: finalExtension });
        await deleteDownloadSegments(downloadId, allSegments.length);
        downloadControllers.delete(downloadId);

        console.log(`[StreamGrab OFF] Process complete for ${downloadId}: ${finalBlob.size} bytes`);
      } catch (error) {
        console.error(`[StreamGrab OFF] Process failed for ${downloadId}:`, error);
        
        // Ensure we don't duplicate "Transmuxing failed" if the error message already has it
        let errorMsg = error.message || 'Unknown error';
        if (errorMsg.startsWith('Transmuxing failed:')) {
          errorMsg = errorMsg.replace('Transmuxing failed:', '').trim();
        }
        
        chrome.runtime.sendMessage({ type: MSG.DOWNLOAD_ERROR, downloadId, error: `Processing failed: ${errorMsg}` });
      }
    },
    onError: (error) => {
      chrome.runtime.sendMessage({ type: MSG.DOWNLOAD_ERROR, downloadId, error: error.message });
    },
  });

  downloadControllers.set(downloadId, pool);
  pool.start();
}

export function handleCancel(message) {
  const controller = downloadControllers.get(message.downloadId);
  if (!controller) return;

  if (message.action === 'pause') {
    controller.pause();
  } else {
    controller.cancel();
    downloadControllers.delete(message.downloadId);
  }
}
