/**
 * ProgressBar.jsx — Animated Progress Bar
 * 
 * Premium progress bar with gradient fill, animated shimmer,
 * percentage overlay, and smooth width transitions.
 * Color shifts from blue→cyan→emerald as progress increases.
 */

import React from 'react';

export default function ProgressBar({ percent = 0, muxing = false, size = 'md' }) {
  const clampedPercent = Math.max(0, Math.min(100, percent));

  // Dynamic gradient based on progress
  const getGradient = () => {
    if (muxing) {
      return 'bg-gradient-to-r from-violet-500 via-fuchsia-500 to-violet-500';
    }
    if (clampedPercent < 33) {
      return 'bg-gradient-to-r from-blue-500 to-cyan-500';
    }
    if (clampedPercent < 66) {
      return 'bg-gradient-to-r from-cyan-500 to-teal-400';
    }
    return 'bg-gradient-to-r from-teal-400 to-emerald-400';
  };

  // Dynamic glow based on progress
  const getGlow = () => {
    if (muxing) return '0 0 12px rgba(167, 139, 250, 0.3)';
    if (clampedPercent < 33) return '0 0 12px rgba(59, 130, 246, 0.3)';
    if (clampedPercent < 66) return '0 0 12px rgba(34, 211, 238, 0.3)';
    return '0 0 12px rgba(52, 211, 153, 0.3)';
  };

  const heights = {
    sm: 'h-1',
    md: 'h-1.5',
    lg: 'h-2.5',
  };

  return (
    <div className="relative w-full">
      {/* Track */}
      <div className={`w-full ${heights[size]} rounded-full bg-surface-700/80 overflow-hidden`}>
        {/* Fill */}
        <div
          className={`${heights[size]} rounded-full transition-all duration-500 ease-out relative ${getGradient()}`}
          style={{
            width: `${muxing ? 100 : clampedPercent}%`,
            boxShadow: getGlow(),
          }}
        >
          {/* Shimmer effect */}
          {(clampedPercent > 0 || muxing) && clampedPercent < 100 && (
            <div className="shimmer-overlay" />
          )}
        </div>
      </div>

      {/* Percentage label for large bars */}
      {size === 'lg' && (
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-[9px] font-bold text-white/80 drop-shadow-sm">
            {muxing ? 'Muxing...' : `${clampedPercent}%`}
          </span>
        </div>
      )}
    </div>
  );
}
