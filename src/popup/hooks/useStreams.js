/**
 * useStreams.js — Hook for managing detected M3U8 streams
 * 
 * Polls the service worker for detected streams on the active tab
 * and provides reactive state for the popup UI.
 */

import { useState, useEffect, useCallback } from 'react';
import { MSG } from '../../lib/constants.js';

export function useStreams() {
  const [streams, setStreams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTabId, setActiveTabId] = useState(null);

  // Get the active tab ID
  useEffect(() => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]) {
        setActiveTabId(tabs[0].id);
      }
    });
  }, []);

  // Fetch streams from service worker
  const fetchStreams = useCallback(async () => {
    if (activeTabId === null) return;
    try {
      const response = await chrome.runtime.sendMessage({ type: 'GET_STATE' });
      if (response && response.streams) {
        const tabData = response.streams.find(s => s.tabId === activeTabId);
        setStreams(tabData ? tabData.streams : []);
      }
    } catch (error) {
      console.error('[StreamGrab] Failed to fetch streams:', error);
    } finally {
      setLoading(false);
    }
  }, [activeTabId]);

  useEffect(() => {
    if (activeTabId === null) return;
    fetchStreams();

    const handleMessage = (msg) => {
      if (msg.type === 'STATE_SYNC' && msg.streams) {
        const tabData = msg.streams.find(s => s.tabId === activeTabId);
        setStreams(tabData ? tabData.streams : []);
        setLoading(false);
      }
    };

    chrome.runtime.onMessage.addListener(handleMessage);
    return () => chrome.runtime.onMessage.removeListener(handleMessage);
  }, [activeTabId, fetchStreams]);

  return {
    streams,
    loading,
    activeTabId,
    refresh: fetchStreams,
  };
}
