import { ICON_STATE } from '../lib/constants.js';
import { detectedStreams, activeDownloads } from './state.js';

export function updateIcon(tabId, state) {
  const iconBase = {
    [ICON_STATE.IDLE]: 'idle',
    [ICON_STATE.DETECTED]: 'detected',
    [ICON_STATE.DOWNLOADING]: 'downloading',
    [ICON_STATE.ERROR]: 'error',
  }[state] || 'idle';

  try {
    const promise = chrome.action.setIcon({
      tabId,
      path: {
        16: `public/icons/icon-16-${iconBase}.png`,
        32: `public/icons/icon-32-${iconBase}.png`,
        48: `public/icons/icon-48-${iconBase}.png`,
        128: `public/icons/icon-128-${iconBase}.png`,
      },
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

  const state = hasActive
    ? ICON_STATE.DOWNLOADING
    : hasError
      ? ICON_STATE.ERROR
      : ICON_STATE.IDLE;

  try {
    const promise = chrome.action.setIcon({
      path: {
        16: `public/icons/icon-16-${state === ICON_STATE.DOWNLOADING ? 'downloading' : state === ICON_STATE.ERROR ? 'error' : 'idle'}.png`,
        32: `public/icons/icon-32-${state === ICON_STATE.DOWNLOADING ? 'downloading' : state === ICON_STATE.ERROR ? 'error' : 'idle'}.png`,
        48: `public/icons/icon-48-${state === ICON_STATE.DOWNLOADING ? 'downloading' : state === ICON_STATE.ERROR ? 'error' : 'idle'}.png`,
        128: `public/icons/icon-128-${state === ICON_STATE.DOWNLOADING ? 'downloading' : state === ICON_STATE.ERROR ? 'error' : 'idle'}.png`,
      },
    });
    if (promise && promise.catch) promise.catch(() => {});
  } catch (e) {
    // Ignore
  }
}
