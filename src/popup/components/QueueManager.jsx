/**
 * QueueManager.jsx — Download Queue Management Tab
 * 
 * Manages all downloads organized by state:
 * Active/Recording → Paused → Completed/Error
 * With bulk actions and empty state.
 */

import React from 'react';
import DownloadCard from './DownloadCard';
import { DOWNLOAD_STATE } from '../../lib/constants.js';

export default function QueueManager({ downloads }) {
  const {
    downloads: downloadList,
    loading,
    pauseDownload,
    resumeDownload,
    cancelDownload,
    stopRecording,
    clearCompleted,
    openFile,
  } = downloads;

  // Group downloads by state
  const active = downloadList.filter(
    d => d.state === DOWNLOAD_STATE.DOWNLOADING ||
         d.state === DOWNLOAD_STATE.MUXING ||
         d.state === DOWNLOAD_STATE.RECORDING
  );
  const paused = downloadList.filter(d => d.state === DOWNLOAD_STATE.PAUSED);
  const queued = downloadList.filter(d => d.state === DOWNLOAD_STATE.QUEUED);
  const completed = downloadList.filter(
    d => d.state === DOWNLOAD_STATE.COMPLETE || d.state === DOWNLOAD_STATE.ERROR
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="w-8 h-8 rounded-full border-2 border-cyan-500/30 border-t-cyan-400 animate-spin" />
      </div>
    );
  }

  if (downloadList.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-14 animate-fade-in">
        <div className="text-4xl mb-4">📥</div>
        <h3 className="text-sm font-semibold text-gray-400 mb-1">No Downloads Yet</h3>
        <p className="text-xs text-gray-600 text-center max-w-[220px] leading-relaxed">
          Start downloading from the Streams tab to see your queue here.
        </p>
      </div>
    );
  }

  return (
    <div className="pt-3 space-y-4 animate-fade-in">
      {/* Active downloads */}
      {active.length > 0 && (
        <Section title="Active" count={active.length} color="cyan">
          {active.map(dl => (
            <DownloadCard
              key={dl.id}
              download={dl}
              onPause={pauseDownload}
              onResume={resumeDownload}
              onCancel={cancelDownload}
              onStopRecording={stopRecording}
              onOpenFile={openFile}
            />
          ))}
        </Section>
      )}

      {/* Queued downloads */}
      {queued.length > 0 && (
        <Section title="Queued" count={queued.length} color="violet">
          {queued.map(dl => (
            <DownloadCard
              key={dl.id}
              download={dl}
              onPause={pauseDownload}
              onResume={resumeDownload}
              onCancel={cancelDownload}
              onStopRecording={stopRecording}
              onOpenFile={openFile}
            />
          ))}
        </Section>
      )}

      {/* Paused downloads */}
      {paused.length > 0 && (
        <Section title="Paused" count={paused.length} color="amber">
          {paused.map(dl => (
            <DownloadCard
              key={dl.id}
              download={dl}
              onPause={pauseDownload}
              onResume={resumeDownload}
              onCancel={cancelDownload}
              onStopRecording={stopRecording}
              onOpenFile={openFile}
            />
          ))}
        </Section>
      )}

      {/* Completed / Error */}
      {completed.length > 0 && (
        <Section
          title="Completed"
          count={completed.length}
          color="emerald"
          action={
            <button
              className="text-[10px] text-gray-500 hover:text-gray-400 transition-colors"
              onClick={clearCompleted}
            >
              Clear all
            </button>
          }
        >
          {completed.map(dl => (
            <DownloadCard
              key={dl.id}
              download={dl}
              onPause={pauseDownload}
              onResume={resumeDownload}
              onCancel={cancelDownload}
              onStopRecording={stopRecording}
              onOpenFile={openFile}
            />
          ))}
        </Section>
      )}
    </div>
  );
}

// ─── Section Component ────────────────────────────────────────────────────────

function Section({ title, count, color, action, children }) {
  const dotColors = {
    cyan: 'bg-cyan-400',
    amber: 'bg-amber-400',
    emerald: 'bg-emerald-400',
    rose: 'bg-rose-400',
    violet: 'bg-violet-400',
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <div className={`w-1.5 h-1.5 rounded-full ${dotColors[color] || 'bg-gray-400'}`} />
          <span className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
            {title}
          </span>
          <span className="text-[10px] text-gray-600">({count})</span>
        </div>
        {action}
      </div>

      <div className="space-y-2">
        {children}
      </div>
    </div>
  );
}
