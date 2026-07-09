/**
 * Dashboard.jsx — Detected Streams Dashboard
 * 
 * Displays all M3U8 streams detected on the current tab.
 * Each stream shows available qualities with download buttons.
 * Includes an animated empty state when no streams are found.
 */

import React, { useState, useEffect } from 'react';

export default function Dashboard({ streams, downloads, settings }) {
  const { streams: streamList, loading, activeTabId } = streams;
  const { startDownload, startRecording } = downloads;

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-16 animate-fade-in">
        <div className="w-10 h-10 rounded-full border-2 border-cyan-500/30 border-t-cyan-400 animate-spin" />
        <p className="mt-4 text-sm text-gray-500">Loading...</p>
      </div>
    );
  }

  const visibleStreams = streamList.filter(s => s.type === 'master' || (s.type === 'media' && (s.isLive ? settings?.showLiveStreams !== false : settings?.showVodStreams)));

  if (visibleStreams.length === 0) {
    return <EmptyState />;
  }

  return (
    <div className="space-y-2.5 pt-3 animate-fade-in">
      {visibleStreams.map((stream, idx) => (
        <StreamCard
          key={stream.url}
          stream={stream}
          index={idx}
          activeTabId={activeTabId}
          onDownload={startDownload}
          onRecord={startRecording}
        />
      ))}
    </div>
  );
}

// ─── Empty State ──────────────────────────────────────────────────────────────

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-14 animate-fade-in">
      <div className="text-4xl mb-4 animate-pulse">📡</div>
      <h3 className="text-sm font-semibold text-gray-400 mb-1">
        No Streams Detected
      </h3>
      <p className="text-xs text-gray-600 text-center max-w-[240px] leading-relaxed">
        Navigate to a page with HLS/M3U8 video content. 
        Streams will appear here automatically.
      </p>
    </div>
  );
}

// ─── Stream Card ──────────────────────────────────────────────────────────────

function StreamCard({ stream, index, activeTabId, onDownload, onRecord }) {
  const [expanded, setExpanded] = useState(false);
  const [downloading, setDownloading] = useState(null);
  const [customTitle, setCustomTitle] = useState(stream.pageTitle || 'Untitled Stream');

  useEffect(() => {
    if (stream.pageTitle && stream.pageTitle !== 'Untitled Stream' && stream.pageTitle !== 'Untitled') {
      setCustomTitle((prev) => (prev === 'Untitled Stream' || prev === 'Untitled') ? stream.pageTitle : prev);
    }
  }, [stream.pageTitle]);

  const handleDownload = async (quality) => {
    setDownloading(quality.name);

    await onDownload({
      tabId: activeTabId,
      streamUrl: stream.url,
      qualityUrl: quality.url,
      audioUrl: quality.audioUrl || null,
      resolution: quality.name,
      quality: quality.label,
      bitrate: quality.bandwidth
        ? `${Math.round(quality.bandwidth / 1000)}kbps`
        : '',
      pageTitle: customTitle,
      domain: stream.domain,
    });

    setTimeout(() => setDownloading(null), 1500);
  };

  const handleRecord = async (quality) => {
    await onRecord({
      tabId: activeTabId,
      streamUrl: stream.url,
      qualityUrl: quality?.url || stream.url,
      resolution: quality?.name || 'live',
      pageTitle: customTitle,
      domain: stream.domain,
    });
  };

  return (
    <div
      className="glass-card-hover p-3 animate-slide-up"
      style={{ animationDelay: `${index * 60}ms` }}
    >
      {/* Stream Header */}
      <div className="flex items-start justify-between mb-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 mb-0.5">
            {/* Type badge */}
            {stream.isLive ? (
              <span className="badge-rose">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-400 mr-1 animate-pulse" />
                LIVE
              </span>
            ) : stream.type === 'master' ? (
              <span className="badge-violet">MULTI</span>
            ) : (
              <span className="badge-cyan">VOD</span>
            )}

            {/* Encryption badge */}
            {stream.encryption && (
              <span className="badge-amber">
                🔒 AES-128
              </span>
            )}
          </div>

          {/* Title */}
          <input
            type="text"
            value={customTitle}
            onChange={(e) => setCustomTitle(e.target.value)}
            className="w-full bg-surface-800 border border-white/[0.1] rounded text-[13px] font-semibold text-gray-200 leading-tight focus:outline-none focus:border-cyan-500/50 truncate px-2 py-1 my-1"
            placeholder="Stream Name"
            title="Edit stream name"
          />

          {/* Domain */}
          <p className="text-[11px] text-gray-500 truncate mt-0.5">
            {stream.domain}
          </p>
        </div>
      </div>

      {/* Quality Selector */}
      {stream.qualities && stream.qualities.length > 1 ? (
        <>
          {/* Toggle quality list */}
          <button
            className="w-full flex items-center justify-between py-1.5 px-2 rounded-lg bg-surface-800/50 hover:bg-surface-800/80 transition-colors mb-2"
            onClick={() => setExpanded(!expanded)}
          >
            <span className="text-xs text-gray-400">
              {stream.qualities.length} qualities available
            </span>
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className={`text-gray-500 transition-transform duration-200 ${
                expanded ? 'rotate-180' : ''
              }`}
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>

          {/* Quality list */}
          {expanded && (
            <div className="space-y-1 mb-2 animate-slide-down">
              {stream.qualities.map((q) => (
                <QualityRow
                  key={q.url}
                  quality={q}
                  isDownloading={downloading === q.name}
                  isLive={stream.isLive}
                  onDownload={() => handleDownload(q)}
                  onRecord={() => handleRecord(q)}
                />
              ))}
            </div>
          )}

          {/* Quick download best quality */}
          {!expanded && (
            <button
              className="btn-neon w-full text-xs py-2"
              onClick={() => handleDownload(stream.qualities[0])}
              disabled={downloading !== null}
            >
              {downloading ? (
                <span className="flex items-center justify-center gap-2">
                  <div className="w-3 h-3 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                  Starting...
                </span>
              ) : (
                `Download Best (${stream.qualities[0].name})`
              )}
            </button>
          )}
        </>
      ) : (
        /* Single quality — direct download */
        <div className="flex gap-2">
          <button
            className="btn-neon flex-1 text-xs py-2"
            onClick={() => handleDownload(stream.qualities[0])}
            disabled={downloading !== null}
          >
            {downloading ? (
              <span className="flex items-center justify-center gap-2">
                <div className="w-3 h-3 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                Starting...
              </span>
            ) : (
              'Download'
            )}
          </button>

          {stream.isLive && (
            <button
              className="btn-ghost border border-rose-500/20 text-rose-400 hover:text-rose-300 text-xs px-3"
              onClick={() => handleRecord(stream.qualities[0])}
            >
              🔴 Record
            </button>
          )}
        </div>
      )}

      {/* Stream info footer */}
      {stream.totalDuration > 0 && (
        <div className="flex items-center gap-3 mt-2 pt-2 border-t border-white/[0.04]">
          <span className="text-[10px] text-gray-600">
            ⏱ {formatDuration(stream.totalDuration)}
          </span>
          {stream.segmentCount > 0 && (
            <span className="text-[10px] text-gray-600">
              📦 {stream.segmentCount} segments
            </span>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Quality Row ──────────────────────────────────────────────────────────────

function QualityRow({ quality, isDownloading, isLive, onDownload, onRecord }) {
  return (
    <div 
      className={`flex items-center justify-between py-1.5 px-2 rounded-lg transition-colors ${
        isDownloading ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:bg-surface-800/80'
      }`}
      onClick={() => {
        if (!isDownloading) onDownload();
      }}
    >
      <div className="flex items-center gap-2">
        {/* Resolution indicator */}
        <div className="flex items-center justify-center w-12 h-5 rounded bg-surface-800 text-[10px] font-mono font-semibold text-gray-300">
          {quality.name}
        </div>

        {/* Bandwidth */}
        {quality.bandwidth > 0 && (
          <span className="text-[10px] text-gray-500">
            {quality.bandwidth > 1000000
              ? `${(quality.bandwidth / 1000000).toFixed(1)} Mbps`
              : `${Math.round(quality.bandwidth / 1000)} kbps`}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1">
        {isLive && (
          <button
            className="text-[10px] text-rose-400 hover:text-rose-300 px-1.5 py-0.5 rounded hover:bg-rose-500/10 transition-colors"
            onClick={(e) => {
              e.stopPropagation();
              if (!isDownloading) onRecord();
            }}
            disabled={isDownloading}
          >
            REC
          </button>
        )}
        <div className="text-[12px] text-cyan-400 px-2 py-0.5">
          {isDownloading ? '⏳' : '⬇️'}
        </div>
      </div>
    </div>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDuration(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);

  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  return `${m}:${s.toString().padStart(2, '0')}`;
}
