import { ICON_STATE } from '../lib/constants.js';
import { detectedStreams, activeDownloads } from './state.js';

/**
 * Maps an ICON_STATE enum value to the icon filename suffix.
 */
function iconSuffix(state) {
  return {
    [ICON_STATE.IDLE]: 'idle',
    [ICON_STATE.DETECTED]: 'detected',
    [ICON_STATE.DOWNLOADING]: 'downloading',
    [ICON_STATE.ERROR]: 'error',
  }[state] || 'idle';
}

function iconPaths(suffix) {
  return {
    16: `public/icons/icon-16-${suffix}.png`,
    32: `public/icons/icon-32-${suffix}.png`,
    48: `public/icons/icon-48-${suffix}.png`,
    128: `public/icons/icon-128-${suffix}.png`,
  };
}

export function updateIcon(tabId, state) {
  const suffix = iconSuffix(state);

  try {
    const promise = chrome.action.setIcon({
      tabId,
      path: iconPaths(suffix),
    });
    
    if (promise && promise.catch) {
      promise.catch(err => console.debug('[StreamGrab SW] Icon update failed:', err));
    }
  } catch (e) {
    // Tab might be closed
  }
}

export function updateBadge(tabId) {
  const tabStreams = detectedStreams.get(tabId);
  const count = tabStreams ? tabStreams.size : 0;

  try {
    const p1 = chrome.action.setBadgeText({
      tabId,
      text: count > 0 ? String(count) : '',
    });
    if (p1 && p1.catch) p1.catch(() => {});

    const p2 = chrome.action.setBadgeBackgroundColor({
      tabId,
      color: '#22d3ee', // accent cyan
    });
    if (p2 && p2.catch) p2.catch(() => {});
  } catch (e) {
    // Tab might be closed
  }
}

export function updateIconForDownloads() {
  let hasActive = false;
  let hasError = false;

  for (const dl of activeDownloads.values()) {
    if (dl.state === 'downloading' || dl.state === 'muxing' || dl.state === 'recording') {
      hasActive = true;
    } else if (dl.state === 'error') {
      hasError = true;
    }
  }

  let iconState;
  if (hasActive) {
    iconState = ICON_STATE.DOWNLOADING;
  } else if (hasError) {
    iconState = ICON_STATE.ERROR;
  } else {
    // Check if any tab has detected streams — show DETECTED instead of IDLE
    let hasDetected = false;
    for (const tabStreams of detectedStreams.values()) {
      if (tabStreams.size > 0) {
        hasDetected = true;
        break;
      }
    }
    iconState = hasDetected ? ICON_STATE.DETECTED : ICON_STATE.IDLE;
  }

  try {
    const promise = chrome.action.setIcon({
      path: iconPaths(iconSuffix(iconState)),
    });
    if (promise && promise.catch) promise.catch(() => {});
  } catch (e) {
    // Ignore
  }
}
