/**
 * App.jsx — Root Application Component
 * 
 * Premium popup dashboard with three tabs:
 * 1. Streams — Detected M3U8 streams on current tab
 * 2. Queue — Active/paused/completed downloads
 * 3. Settings — Configuration panel
 */

import React, { useState, useEffect } from 'react';
import Header from './components/Header';
import TabNav from './components/TabNav';
import Dashboard from './components/Dashboard';
import QueueManager from './components/QueueManager';
import Settings from './components/Settings';
import { useStreams } from './hooks/useStreams';
import { useDownloads } from './hooks/useDownloads';
import { useSettings } from './hooks/useSettings';

const TABS = [
  { id: 'streams', label: 'Streams', icon: '📡' },
  { id: 'queue', label: 'Queue', icon: '📥' },
  { id: 'settings', label: 'Settings', icon: '⚙️' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('streams');
  const streams = useStreams();
  const downloads = useDownloads();
  const settingsHook = useSettings();

  // Keep-alive: maintain a port connection to the service worker
  // while the popup is open
  useEffect(() => {
    let port;
    try {
      port = chrome.runtime.connect({ name: 'keepAlive' });
    } catch {
      // Extension context may not be ready
    }
    return () => {
      if (port) {
        try { port.disconnect(); } catch {}
      }
    };
  }, []);

  // Calculate badge counts
  const streamCount = streams.streams.length;
  const activeDownloadCount = downloads.downloads.filter(
    d => d.state === 'downloading' || d.state === 'recording' || d.state === 'muxing'
  ).length;

  return (
    <div className="flex flex-col h-full min-h-[520px]">
      {/* Header */}
      <Header streamCount={streamCount} />

      {/* Tab Navigation */}
      <TabNav
        tabs={TABS}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        badges={{
          streams: streamCount || null,
          queue: activeDownloadCount || null,
        }}
      />

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto px-3 pb-3">
        {activeTab === 'streams' && (
          <Dashboard
            streams={streams}
            downloads={downloads}
            settings={settingsHook.settings}
          />
        )}

        {activeTab === 'queue' && (
          <QueueManager downloads={downloads} />
        )}

        {activeTab === 'settings' && (
          <Settings hook={settingsHook} />
        )}
      </div>
    </div>
  );
}
