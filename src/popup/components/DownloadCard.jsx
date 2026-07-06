/**
 * DownloadCard.jsx — Individual Download Item Card
 * 
 * Displays a single download with progress bar, speed/ETA stats,
 * chunk grid visualization, and control buttons (pause/resume/cancel).
 */

import React, { useState } from 'react';
import ProgressBar from './ProgressBar';
import ChunkGrid from './ChunkGrid';
import { DOWNLOAD_STATE } from '../../lib/constants.js';

export default function DownloadCard({ download, onPause, onResume, onCancel, onStopRecording, onOpenFile }) {
  const [showChunks, setShowChunks] = useState(false);

  const {
    id,
    filename,
    resolution,
    state,
    progress = 0,
    speed = 0,
    eta = 0,
    bytesDownloaded = 0,
    totalSegments = 0,
    segmentStates = [],
    isLive,
    error,
    chromeDownloadId,
    startedAt,
    completedAt,
    tabId,
  } = download;

  const isActive = state === DOWNLOAD_STATE.DOWNLOADING || state === DOWNLOAD_STATE.RECORDING;
  const isRecording = state === DOWNLOAD_STATE.RECORDING;
  const isMuxing = state === DOWNLOAD_STATE.MUXING;
  const isPaused = state === DOWNLOAD_STATE.PAUSED;
  const isComplete = state === DOWNLOAD_STATE.COMPLETE;
  const isError = state === DOWNLOAD_STATE.ERROR;

  return (
    <div className="glass-card p-3 animate-fade-in">
      {/* Header row */}
      <div className="flex items-start justify-between mb-2">
        <div className="flex-1 min-w-0 mr-2">
          {/* Filename */}
          <h4 className="text-[12px] font-semibold text-gray-200 truncate leading-tight">
            {filename || 'Untitled'}
          </h4>

          {/* Status & resolution */}
          <div className="flex items-center gap-2 mt-1">
            {/* Resolution badge */}
            {resolution && (
              <span className="badge-cyan">{resolution}</span>
            )}

            {/* State badge */}
            <StateBadge state={state} />

            {/* Live indicator */}
            {isLive && state === DOWNLOAD_STATE.RECORDING && (
              <span className="badge-rose">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-400 mr-1 animate-pulse" />
                REC
              </span>
            )}
          </div>
        </div>

        {/* Control buttons */}
        <div className="flex items-center gap-1 shrink-0">
          {isRecording && onStopRecording && (
            <button
              className="btn-ghost p-1.5 text-rose-400 hover:text-rose-300"
              onClick={() => onStopRecording(id)}
              title="Stop Recording & Save"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                <rect x="4" y="4" width="16" height="16" rx="2" />
              </svg>
            </button>
          )}

          {isActive && !isRecording && (
            <button
              className="btn-ghost p-1.5"
              onClick={() => onPause(id, tabId)}
              title="Pause"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                <rect x="6" y="4" width="4" height="16" />
                <rect x="14" y="4" width="4" height="16" />
              </svg>
            </button>
          )}

          {isPaused && (
            <button
              className="btn-ghost p-1.5 text-emerald-400 hover:text-emerald-300"
              onClick={() => onResume(id)}
              title="Resume"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                <polygon points="5,3 19,12 5,21" />
              </svg>
            </button>
          )}

          {isComplete && chromeDownloadId && (
            <button
              className="btn-ghost p-1.5 text-cyan-400 hover:text-cyan-300"
              onClick={() => onOpenFile(chromeDownloadId)}
              title="Open file location"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z" />
              </svg>
            </button>
          )}

          {!isComplete && (
            <button
              className="btn-ghost p-1.5 text-rose-400 hover:text-rose-300"
              onClick={() => onCancel(id, tabId)}
              title="Cancel"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* Progress bar */}
      {!isComplete && !isError && (
        <ProgressBar
          percent={progress}
          muxing={isMuxing}
          size={isActive || isMuxing ? 'lg' : 'md'}
        />
      )}

      {/* Complete bar */}
      {isComplete && (
        <ProgressBar percent={100} size="md" />
      )}

      {/* Stop Recording button */}
      {isRecording && onStopRecording && (
        <button
          className="w-full mt-2 py-2 rounded-lg font-medium text-sm transition-all duration-300 bg-gradient-to-r from-rose-600 to-rose-500 text-white hover:from-rose-500 hover:to-rose-400 active:scale-[0.97]"
          style={{ boxShadow: '0 0 20px rgba(251, 113, 133, 0.2)' }}
          onClick={() => onStopRecording(id)}
        >
          ⏹ Stop Recording & Save
        </button>
      )}

      {/* Stats row */}
      <div className="flex items-center justify-between mt-2">
        <div className="flex items-center gap-3">
          {/* Speed */}
          {isActive && speed > 0 && (
            <span className="text-[10px] font-mono text-cyan-400">
              {formatSpeed(speed)}
            </span>
          )}

          {/* ETA */}
          {isActive && eta > 0 && eta < Infinity && (
            <span className="text-[10px] text-gray-500">
              ETA {formatETA(eta)}
            </span>
          )}

          {/* Muxing label */}
          {isMuxing && (
            <span className="text-[10px] text-violet-400 font-medium">
              Converting to MP4...
            </span>
          )}

          {/* Error message */}
          {isError && (
            <span className="text-[10px] text-rose-400 truncate max-w-[200px]">
              {error || 'Download failed'}
            </span>
          )}

          {/* Complete stats */}
          {isComplete && (
            <span className="text-[10px] text-emerald-400 font-medium">
              ✓ Complete — {formatBytes(bytesDownloaded)}
            </span>
          )}
        </div>

        {/* Size & segment info */}
        <div className="flex items-center gap-2">
          {bytesDownloaded > 0 && !isComplete && (
            <span className="text-[10px] text-gray-600">
              {formatBytes(bytesDownloaded)}
            </span>
          )}

          {totalSegments > 0 && (
            <button
              className="text-[10px] text-gray-500 hover:text-gray-400 transition-colors"
              onClick={() => setShowChunks(!showChunks)}
            >
              {segmentStates.filter(s => s === 'done').length}/{totalSegments}
              <span className="ml-0.5">{showChunks ? '▲' : '▼'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Chunk grid (expandable) */}
      {showChunks && segmentStates.length > 0 && (
        <ChunkGrid segmentStates={segmentStates} />
      )}

      {/* Duration */}
      {isComplete && startedAt && completedAt && (
        <div className="mt-1.5 text-[10px] text-gray-600">
          Completed in {formatDuration((completedAt - startedAt) / 1000)}
        </div>
      )}
    </div>
  );
}

// ─── State Badge ──────────────────────────────────────────────────────────────

function StateBadge({ state }) {
  const config = {
    [DOWNLOAD_STATE.QUEUED]: { class: 'badge-cyan', label: 'Queued' },
    [DOWNLOAD_STATE.DOWNLOADING]: { class: 'badge-cyan', label: 'Downloading' },
    [DOWNLOAD_STATE.PAUSED]: { class: 'badge-amber', label: 'Paused' },
    [DOWNLOAD_STATE.MUXING]: { class: 'badge-violet', label: 'Muxing' },
    [DOWNLOAD_STATE.COMPLETE]: { class: 'badge-emerald', label: 'Complete' },
    [DOWNLOAD_STATE.ERROR]: { class: 'badge-rose', label: 'Error' },
    [DOWNLOAD_STATE.RECORDING]: { class: 'badge-rose', label: 'Recording' },
  };

  const c = config[state] || { class: 'badge-cyan', label: state };

  return <span className={c.class}>{c.label}</span>;
}

// ─── Formatters ───────────────────────────────────────────────────────────────

function formatSpeed(bytesPerSec) {
  if (bytesPerSec >= 1024 * 1024) {
    return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`;
  }
  if (bytesPerSec >= 1024) {
    return `${(bytesPerSec / 1024).toFixed(0)} KB/s`;
  }
  return `${bytesPerSec.toFixed(0)} B/s`;
}

function formatETA(seconds) {
  if (seconds < 60) return `${Math.round(seconds)}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m ${Math.round(seconds % 60)}s`;
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return `${h}h ${m}m`;
}

function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(i > 1 ? 1 : 0)} ${sizes[i]}`;
}

function formatDuration(seconds) {
  if (seconds < 60) return `${Math.round(seconds)}s`;
  if (seconds < 3600) {
    const m = Math.floor(seconds / 60);
    const s = Math.round(seconds % 60);
    return `${m}m ${s}s`;
  }
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return `${h}h ${m}m`;
}
