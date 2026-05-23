/**
 * useDownloads.js — Hook for managing download state
 * 
 * Polls the service worker for active/completed downloads and
 * provides action methods for pause/resume/cancel.
 */

import { useState, useEffect, useCallback } from 'react';
import { MSG } from '../../lib/constants.js';

export function useDownloads() {
  const [downloads, setDownloads] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchDownloads = useCallback(async () => {
    try {
      const response = await chrome.runtime.sendMessage({ type: 'GET_STATE' });
      if (response && response.downloads) {
        setDownloads(response.downloads);
      }
    } catch (error) {
      console.error('[StreamGrab] Failed to fetch downloads:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDownloads();

    const handleMessage = (msg) => {
      if (msg.type === 'STATE_SYNC' && msg.downloads) {
        setDownloads(msg.downloads);
        setLoading(false);
      }
    };

    chrome.runtime.onMessage.addListener(handleMessage);
    return () => chrome.runtime.onMessage.removeListener(handleMessage);
  }, [fetchDownloads]);

  // ─── Actions ────────────────────────────────────────────────────────────────

  const startDownload = useCallback(async (streamInfo) => {
    try {
      const response = await chrome.runtime.sendMessage({
        type: MSG.START_DOWNLOAD,
        ...streamInfo,
      });
      fetchDownloads();
      return response;
    } catch (error) {
      console.error('[StreamGrab] Failed to start download:', error);
      return { error: error.message };
    }
  }, [fetchDownloads]);

  const pauseDownload = useCallback(async (downloadId, tabId) => {
    await chrome.runtime.sendMessage({
      type: MSG.PAUSE_DOWNLOAD,
      downloadId,
      tabId,
    });
    fetchDownloads();
  }, [fetchDownloads]);

  const resumeDownload = useCallback(async (downloadId) => {
    await chrome.runtime.sendMessage({
      type: MSG.RESUME_DOWNLOAD,
      downloadId,
    });
    fetchDownloads();
  }, [fetchDownloads]);

  const cancelDownload = useCallback(async (downloadId, tabId) => {
    await chrome.runtime.sendMessage({
      type: MSG.CANCEL_DOWNLOAD,
      downloadId,
      tabId,
    });
    fetchDownloads();
  }, [fetchDownloads]);

  const startRecording = useCallback(async (streamInfo) => {
    try {
      const response = await chrome.runtime.sendMessage({
        type: MSG.START_RECORDING,
        ...streamInfo,
      });
      fetchDownloads();
      return response;
    } catch (error) {
      console.error('[StreamGrab] Failed to start recording:', error);
      return { error: error.message };
    }
  }, [fetchDownloads]);

  const stopRecording = useCallback(async (downloadId) => {
    await chrome.runtime.sendMessage({
      type: MSG.STOP_RECORDING,
      downloadId,
    });
    fetchDownloads();
  }, [fetchDownloads]);

  const clearCompleted = useCallback(async () => {
    await chrome.runtime.sendMessage({
      type: MSG.CLEAR_COMPLETED,
    });
    fetchDownloads();
  }, [fetchDownloads]);

  const openFile = useCallback(async (chromeDownloadId) => {
    await chrome.runtime.sendMessage({
      type: MSG.OPEN_FILE,
      chromeDownloadId,
    });
  }, []);

  return {
    downloads,
    loading,
    startDownload,
    pauseDownload,
    resumeDownload,
    cancelDownload,
    startRecording,
    stopRecording,
    clearCompleted,
    openFile,
    refresh: fetchDownloads,
  };
}
