/**
 * ChunkGrid.jsx — Segment Download Status Grid
 * 
 * Visual grid of tiny squares representing each segment.
 * Color-coded by download status for at-a-glance monitoring.
 */

import React, { useMemo } from 'react';
import { SEGMENT_STATE } from '../../lib/constants.js';

const STATE_COLORS = {
  [SEGMENT_STATE.PENDING]: 'bg-surface-600',
  [SEGMENT_STATE.DOWNLOADING]: 'bg-blue-500 animate-pulse',
  [SEGMENT_STATE.DECRYPTING]: 'bg-amber-500 animate-pulse',
  [SEGMENT_STATE.DONE]: 'bg-emerald-500',
  [SEGMENT_STATE.ERROR]: 'bg-rose-500',
};

export default function ChunkGrid({ segmentStates = [], maxDisplay = 200 }) {
  // Limit display count for performance
  const displayStates = useMemo(() => {
    if (segmentStates.length <= maxDisplay) return segmentStates;

    // Compress: group segments into buckets
    const bucketSize = Math.ceil(segmentStates.length / maxDisplay);
    const compressed = [];

    for (let i = 0; i < segmentStates.length; i += bucketSize) {
      const bucket = segmentStates.slice(i, i + bucketSize);
      // Use the most "active" state in the bucket
      const priority = [
        SEGMENT_STATE.ERROR,
        SEGMENT_STATE.DOWNLOADING,
        SEGMENT_STATE.DECRYPTING,
        SEGMENT_STATE.DONE,
        SEGMENT_STATE.PENDING,
      ];
      const state = priority.find(s => bucket.includes(s)) || SEGMENT_STATE.PENDING;
      compressed.push(state);
    }

    return compressed;
  }, [segmentStates, maxDisplay]);

  if (displayStates.length === 0) return null;

  return (
    <div className="mt-2">
      {/* Grid */}
      <div className="flex flex-wrap gap-[2px]">
        {displayStates.map((state, idx) => (
          <div
            key={idx}
            className={`w-[5px] h-[5px] rounded-[1px] transition-colors duration-300 ${
              STATE_COLORS[state] || 'bg-surface-600'
            }`}
            title={`Segment ${idx + 1}: ${state}`}
          />
        ))}
      </div>

      {/* Legend */}
      <div className="flex items-center gap-3 mt-1.5">
        <LegendItem color="bg-surface-600" label="Pending" />
        <LegendItem color="bg-blue-500" label="Active" />
        <LegendItem color="bg-emerald-500" label="Done" />
        <LegendItem color="bg-rose-500" label="Error" />
      </div>
    </div>
  );
}

function LegendItem({ color, label }) {
  return (
    <div className="flex items-center gap-1">
      <div className={`w-2 h-2 rounded-sm ${color}`} />
      <span className="text-[9px] text-gray-600">{label}</span>
    </div>
  );
}
