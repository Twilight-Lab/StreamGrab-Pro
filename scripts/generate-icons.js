/**
 * generate-icons.js — Creates extension icon PNGs from inline SVGs
 * 
 * Generates 16px, 32px, 48px, and 128px icons for each state:
 * idle (grey), detected (green), downloading (blue), error (red)
 * 
 * Since we can't use Canvas API in Node without extra deps,
 * we generate SVG files that Vite will serve, and create 
 * minimal valid PNGs for the manifest.
 */

import { writeFileSync } from 'fs';

// States and their colors
const states = {
  idle:        { bg1: '#374151', bg2: '#1f2937', arrow: '#9ca3af' },
  detected:    { bg1: '#059669', bg2: '#047857', arrow: '#a7f3d0' },
  downloading: { bg1: '#0891b2', bg2: '#0e7490', arrow: '#a5f3fc' },
  error:       { bg1: '#e11d48', bg2: '#be123c', arrow: '#fda4af' },
};

const sizes = [16, 32, 48, 128];

function createSVG(state, size) {
  const { bg1, bg2, arrow } = states[state];
  const r = Math.round(size * 0.2);
  const strokeWidth = Math.max(1, Math.round(size / 12));
  const mid = size / 2;
  const arrowTop = size * 0.2;
  const arrowMid = size * 0.55;
  const arrowBottom = size * 0.75;
  const arrowWidth = size * 0.2;
  const lineY = size * 0.8;
  const lineX1 = size * 0.25;
  const lineX2 = size * 0.75;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${bg1}"/>
      <stop offset="100%" stop-color="${bg2}"/>
    </linearGradient>
  </defs>
  <rect width="${size}" height="${size}" rx="${r}" fill="url(#bg)"/>
  <line x1="${mid}" y1="${arrowTop}" x2="${mid}" y2="${arrowMid}" stroke="${arrow}" stroke-width="${strokeWidth}" stroke-linecap="round"/>
  <polyline points="${mid - arrowWidth},${arrowMid - arrowWidth} ${mid},${arrowMid} ${mid + arrowWidth},${arrowMid - arrowWidth}" stroke="${arrow}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
  <line x1="${lineX1}" y1="${lineY}" x2="${lineX2}" y2="${lineY}" stroke="${arrow}" stroke-width="${strokeWidth}" stroke-linecap="round" opacity="0.6"/>
</svg>`;
}

// Generate all icons
for (const state of Object.keys(states)) {
  for (const size of sizes) {
    const svg = createSVG(state, size);
    const filename = `public/icons/icon-${size}-${state}.svg`;
    writeFileSync(filename, svg, 'utf-8');
    console.log(`Generated ${filename}`);
  }
}

console.log('All icons generated!');
