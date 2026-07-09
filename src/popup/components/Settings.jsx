/**
 * Settings.jsx — Configuration Panel
 * 
 * Premium settings panel with:
 * - Download subfolder configuration
 * - Concurrent threads slider
 * - Filename template with variable chips
 * - Toggle switches for auto-download, keep-awake, theme
 * - Cache management with size display
 */

import React, { useState, useEffect } from 'react';
import { FILENAME_VARS, MAX_CONCURRENT_THREADS, MIN_CONCURRENT_THREADS, MAX_ACTIVE_DOWNLOADS, MIN_ACTIVE_DOWNLOADS } from '../../lib/constants.js';

export default function Settings({ hook }) {
  const { settings, updateSetting, clearCache, saved } = hook;

  const [folderDraft, setFolderDraft] = useState(settings.downloadSubfolder);
  const [filenameDraft, setFilenameDraft] = useState(settings.filenameTemplate);

  useEffect(() => {
    setFolderDraft(settings.downloadSubfolder);
    setFilenameDraft(settings.filenameTemplate);
  }, [settings.downloadSubfolder, settings.filenameTemplate]);

  return (
    <div className="pt-3 space-y-3 animate-fade-in">
      {/* Saved indicator */}
      {saved && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 animate-slide-down">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-emerald-400">
            <polyline points="20 6 9 17 4 12" />
          </svg>
          <span className="text-xs text-emerald-400 font-medium">Settings saved</span>
        </div>
      )}

      {/* ─── Download Path ─────────────────────────────────────────────────── */}
      <SettingGroup title="Download Folder" icon="📁">
        <p className="text-[10px] text-gray-600 mb-1.5">
          Subfolder within your Downloads directory
        </p>
        <div className="flex gap-2">
          <input
            type="text"
            className="input-field font-mono text-[12px] flex-1"
            value={folderDraft}
            onChange={(e) => setFolderDraft(e.target.value)}
            placeholder="StreamGrab"
          />
          <button
            className="btn-ghost bg-surface-600 px-3 py-1.5 text-xs rounded-lg text-gray-200"
            onClick={() => updateSetting('downloadSubfolder', folderDraft)}
          >
            Save
          </button>
        </div>
        <p className="text-[10px] text-gray-600 mt-1">
          Files save to: <span className="text-gray-400 font-mono">Downloads/{folderDraft || 'StreamGrab'}/</span>
        </p>
      </SettingGroup>

      {/* ─── Filename Template ─────────────────────────────────────────────── */}
      <SettingGroup title="Filename Template" icon="📝">
        <div className="flex gap-2">
          <input
            type="text"
            className="input-field font-mono text-[12px] flex-1"
            value={filenameDraft}
            onChange={(e) => setFilenameDraft(e.target.value)}
            placeholder="[page_title]_[resolution]_[date]"
          />
          <button
            className="btn-ghost bg-surface-600 px-3 py-1.5 text-xs rounded-lg text-gray-200"
            onClick={() => updateSetting('filenameTemplate', filenameDraft)}
          >
            Save
          </button>
        </div>

        {/* Variable chips */}
        <div className="flex flex-wrap gap-1 mt-2">
          {FILENAME_VARS.map((v) => (
            <button
              key={v.key}
              className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-surface-700 text-gray-400 hover:text-cyan-300 hover:bg-cyan-500/10 transition-colors border border-white/[0.04]"
              onClick={() => {
                const template = filenameDraft + `[${v.key}]`;
                setFilenameDraft(template);
              }}
              title={`Example: ${v.example}`}
            >
              [{v.key}]
            </button>
          ))}
        </div>
      </SettingGroup>

      {/* ─── Max Active Downloads ──────────────────────────────────────────── */}
      <SettingGroup title="Max Active Downloads" icon="📊">
        <div className="flex items-center gap-3">
          <input
            type="range"
            className="slider-track flex-1"
            min={MIN_ACTIVE_DOWNLOADS}
            max={MAX_ACTIVE_DOWNLOADS}
            value={settings.maxActiveDownloads}
            onChange={(e) => updateSetting('maxActiveDownloads', parseInt(e.target.value))}
          />
          <span className="w-6 text-center text-sm font-bold text-cyan-300">
            {settings.maxActiveDownloads}
          </span>
        </div>
        <p className="text-[10px] text-gray-600 mt-1">
          Downloads beyond this limit will be queued and started automatically
        </p>
      </SettingGroup>

      {/* ─── Concurrent Threads ────────────────────────────────────────────── */}
      <SettingGroup title="Threads Per Download" icon="⚡">
        <div className="flex items-center gap-3">
          <input
            type="range"
            className="slider-track flex-1"
            min={MIN_CONCURRENT_THREADS}
            max={MAX_CONCURRENT_THREADS}
            value={settings.concurrentThreads}
            onChange={(e) => updateSetting('concurrentThreads', parseInt(e.target.value))}
          />
          <span className="w-6 text-center text-sm font-bold text-cyan-300">
            {settings.concurrentThreads}
          </span>
        </div>
        <p className="text-[10px] text-gray-600 mt-1">
          Segments fetched in parallel per download — more = faster, but may trigger rate limiting
        </p>
      </SettingGroup>

      {/* ─── Toggles ──────────────────────────────────────────────────────── */}
      <SettingGroup title="Preferences" icon="🎛">
        <div className="space-y-3">
          <ToggleRow
            label="Show VOD Streams"
            description="Display standalone single-quality streams"
            active={settings.showVodStreams}
            onChange={(v) => updateSetting('showVodStreams', v)}
          />
          <ToggleRow
            label="Show Live Streams"
            description="Display detected live streams"
            active={settings.showLiveStreams}
            onChange={(v) => updateSetting('showLiveStreams', v)}
          />
          <ToggleRow
            label="Keep system awake"
            description="Prevent sleep during downloads"
            active={settings.keepAwake}
            onChange={(v) => updateSetting('keepAwake', v)}
          />

          <ToggleRow
            label="Auto-download"
            description="Download best quality automatically when detected"
            active={settings.autoDownload}
            onChange={(v) => updateSetting('autoDownload', v)}
          />
        </div>
      </SettingGroup>

      {/* ─── Cache Management ──────────────────────────────────────────────── */}
      <SettingGroup title="Storage" icon="💾">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-gray-300">Segment Cache</p>
            <p className="text-[10px] text-gray-600">Cached data from incomplete downloads</p>
          </div>
          <button
            className="btn-danger text-[11px]"
            onClick={clearCache}
          >
            Clear Cache
          </button>
        </div>
      </SettingGroup>

      {/* ─── About ─────────────────────────────────────────────────────────── */}
      <div className="pt-2 pb-4 text-center">
        <p className="text-[10px] text-gray-600">
          StreamGrab Pro v1.0.0
        </p>
        <p className="text-[10px] text-gray-700 mt-0.5">
          &copy; 2026 Twilight Lab
        </p>
      </div>
    </div>
  );
}

// ─── Setting Group ────────────────────────────────────────────────────────────

function SettingGroup({ title, icon, children }) {
  return (
    <div className="glass-card p-3">
      <div className="flex items-center gap-2 mb-2">
        <span className="text-xs">{icon}</span>
        <h3 className="text-[12px] font-semibold text-gray-300">{title}</h3>
      </div>
      {children}
    </div>
  );
}

// ─── Toggle Row ───────────────────────────────────────────────────────────────

function ToggleRow({ label, description, active, onChange }) {
  return (
    <div className="flex items-center justify-between">
      <div>
        <p className="text-xs text-gray-300">{label}</p>
        {description && (
          <p className="text-[10px] text-gray-600">{description}</p>
        )}
      </div>

      <button
        className="toggle-switch"
        data-active={active ? 'true' : 'false'}
        onClick={() => onChange(!active)}
      >
        <span className="toggle-dot" />
      </button>
    </div>
  );
}
