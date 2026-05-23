/**
 * relay.js — Content Script (ISOLATED World)
 * 
 * Bridges messages from the MAIN world detector.js to the extension
 * service worker. Runs in the ISOLATED world so it has access to
 * chrome.runtime.sendMessage.
 * 
 * Communication flow:
 * detector.js (MAIN) → window.postMessage → relay.js (ISOLATED) → chrome.runtime.sendMessage
 */

(function () {
  'use strict';

  const MSG_PREFIX = '__STREAMGRAB__';

  // Listen for messages from the MAIN world detector
  window.addEventListener('message', (event) => {
    // Only accept messages from our detector
    if (event.source !== window) return;
    if (!event.data || event.data.source !== MSG_PREFIX) return;

    const { type, url, title } = event.data;

    try {
      if (type === 'M3U8_DETECTED' && url) {
        chrome.runtime.sendMessage({
          type: 'M3U8_DETECTED',
          url: url,
        });
      }

      if (type === 'PAGE_INFO' && title) {
        chrome.runtime.sendMessage({
          type: 'PAGE_INFO',
          title: title,
        });
      }
    } catch (error) {
      // Extension context may be invalidated (e.g., extension reloaded)
      // Silently ignore
    }
  });
})();
