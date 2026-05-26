/**
 * LiveRecorder.jsx — Live Stream Recording Interface
 * 
 * Shows recording duration timer, segment counter,
 * and a stop button for live stream recordings.
 * 
 * Note: This component is rendered inline within DownloadCard
 * when the download state is 'recording'. This file provides
 * a standalone recording widget if needed.
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';

export default function LiveRecorder({ download, onStop }) {
  const [elapsed, setElapsed] = useState(0);
  const startTimeRef = useRef(download?.startedAt || Date.now());

  // Stable random bar styles — computed once on mount
  const barStyles = useMemo(() =>
    Array.from({ length: 12 }, (_, i) => ({
      height: `${8 + Math.random() * 16}px`,
      animation: `scan ${0.5 + Math.random() * 0.5}s ease-in-out infinite alternate`,
      animationDelay: `${i * 0.05}s`,
    })),
  []);

  // Update elapsed time every second
  useEffect(() => {
    const interval = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startTimeRef.current) / 1000));
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  const formatElapsed = (seconds) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;

    if (h > 0) {
      return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="glass-card p-4 animate-fade-in">
      {/* Recording indicator */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <div className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
          <span className="text-sm font-semibold text-rose-300">Recording Live</span>
        </div>

        <span className="badge-rose">LIVE</span>
      </div>

      {/* Timer display */}
      <div className="text-center py-3">
        <span className="text-3xl font-mono font-bold text-gradient-cyan">
          {formatElapsed(elapsed)}
        </span>
      </div>

      {/* Stats */}
      <div className="flex items-center justify-center gap-6 mb-4">
        {download?.downloaded > 0 && (
          <div className="text-center">
            <span className="text-lg font-bold text-gray-200">
              {download.downloaded}
            </span>
            <p className="text-[10px] text-gray-500">Segments</p>
          </div>
        )}

        {download?.bytesDownloaded > 0 && (
          <div className="text-center">
            <span className="text-lg font-bold text-gray-200">
              {formatBytes(download.bytesDownloaded)}
            </span>
            <p className="text-[10px] text-gray-500">Recorded</p>
          </div>
        )}
      </div>

      {/* Visual activity indicator */}
      <div className="flex items-center justify-center gap-1 mb-4">
        {barStyles.map((style, i) => (
          <div
            key={i}
            className="w-1 rounded-full bg-gradient-to-t from-rose-500/60 to-rose-400"
            style={style}
          />
        ))}
      </div>

      {/* Stop button */}
      <button
        className="w-full py-2.5 rounded-lg font-medium text-sm transition-all duration-300 bg-gradient-to-r from-rose-600 to-rose-500 text-white hover:from-rose-500 hover:to-rose-400 active:scale-[0.97]"
        style={{ boxShadow: '0 0 20px rgba(251, 113, 133, 0.2)' }}
        onClick={() => onStop(download.id)}
      >
        ⏹ Stop Recording & Save
      </button>
    </div>
  );
}

function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
}
