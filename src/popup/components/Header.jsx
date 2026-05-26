/**
 * Header.jsx — Branded Extension Header
 * 
 * Premium gradient header with logo matching the extension icon,
 * warm orange-to-cyan gradient, and subtle animated effects.
 */

import React from 'react';

export default function Header({ streamCount }) {
  return (
    <div className="relative px-4 pt-4 pb-3">
      {/* Background gradient accent — matches icon's warm palette */}
      <div className="absolute inset-0 bg-gradient-to-br from-orange-500/[0.06] via-transparent to-cyan-500/[0.04]" />

      <div className="relative flex items-center justify-between">
        {/* Logo & Name */}
        <div className="flex items-center gap-2.5">
          {/* Logo icon — using the actual extension icon */}
          <div className="relative flex items-center justify-center">
            <img 
              src="/public/icons/icon-48-idle.png" 
              alt="StreamGrab Pro" 
              className="w-9 h-9 drop-shadow-lg"
            />
            {/* Glow ring when streams detected */}
            {streamCount > 0 && (
              <div className="absolute -inset-1 rounded-xl bg-gradient-to-br from-orange-400/30 to-cyan-400/30 animate-pulse-slow blur-md -z-10" />
            )}
          </div>

          <div>
            <h1 className="text-sm font-bold leading-tight"
              style={{
                background: 'linear-gradient(135deg, #fb923c, #fbbf24, #22d3ee)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
              }}>
              StreamGrab Pro
            </h1>
            <p className="text-[10px] text-gray-500 font-medium tracking-widest">
              HLS / M3U8 DOWNLOADER
            </p>
          </div>
        </div>

        {/* Status indicator */}
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full"
          style={{ background: streamCount > 0 ? 'rgba(52, 211, 153, 0.08)' : 'rgba(255,255,255,0.02)' }}>
          {streamCount > 0 ? (
            <>
              <div className="pulse-dot bg-emerald-400" />
              <span className="text-[11px] text-emerald-400 font-medium">
                {streamCount} found
              </span>
            </>
          ) : (
            <>
              <div className="w-1.5 h-1.5 rounded-full bg-gray-600" />
              <span className="text-[11px] text-gray-500 font-medium">
                Scanning
              </span>
            </>
          )}
        </div>
      </div>

      {/* Bottom border gradient — warm accent */}
      <div className="absolute bottom-0 left-4 right-4 h-px bg-gradient-to-r from-transparent via-orange-500/10 to-transparent" />
    </div>
  );
}
