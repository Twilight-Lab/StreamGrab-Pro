/**
 * detector.js — Content Script (MAIN World)
 * 
 * Injected into the MAIN world at document_start to intercept
 * fetch() and XMLHttpRequest calls that load M3U8 playlists.
 * This catches programmatic requests that chrome.webRequest may miss.
 * 
 * Communication flow:
 * detector.js (MAIN world) → window.postMessage → relay.js (ISOLATED world) → chrome.runtime.sendMessage
 */

(function () {
  'use strict';

  // Avoid double-injection
  if (window.__streamgrab_detector_injected) return;
  window.__streamgrab_detector_injected = true;

  const DETECTED_URLS = new Set();
  const MSG_PREFIX = '__STREAMGRAB__';

  /**
   * Posts a detected M3U8 URL to the relay content script.
   */
  function reportM3U8(url) {
    if (!url || DETECTED_URLS.has(url)) return;
    DETECTED_URLS.add(url);

    window.postMessage({
      source: MSG_PREFIX,
      type: 'M3U8_DETECTED',
      url: url,
    }, '*');
  }

  /**
   * Checks if a URL is an M3U8 playlist URL.
   */
  function isM3U8Url(url) {
    if (!url || typeof url !== 'string') return false;
    const lowerUrl = url.toLowerCase();
    if (lowerUrl.includes('.m3u8')) return true;
    if (lowerUrl.includes('m3u8') && (lowerUrl.includes('?') || lowerUrl.includes('&'))) return true;
    
    try {
      const pathname = new URL(url, location.href).pathname.toLowerCase();
      return pathname.endsWith('.m3u8');
    } catch {
      return false;
    }
  }

  // ─── Intercept fetch() ──────────────────────────────────────────────────────
  const originalFetch = window.fetch;
  window.fetch = function (...args) {
    const url = args[0] instanceof Request ? args[0].url : String(args[0]);

    if (isM3U8Url(url)) {
      reportM3U8(url);
    }

    return originalFetch.apply(this, args);
  };

  // ─── Intercept XMLHttpRequest ───────────────────────────────────────────────
  const originalXHROpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    const resolvedUrl = typeof url === 'string' ? url : String(url);

    if (isM3U8Url(resolvedUrl)) {
      reportM3U8(resolvedUrl);
    }

    return originalXHROpen.call(this, method, url, ...rest);
  };

  // ─── Report Page Info ───────────────────────────────────────────────────────
  // Send page title once DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', reportPageInfo);
  } else {
    reportPageInfo();
  }

  function reportPageInfo() {
    window.postMessage({
      source: MSG_PREFIX,
      type: 'PAGE_INFO',
      title: document.title,
    }, '*');
  }

  // Also report when title changes (e.g., SPAs)
  const titleObserver = new MutationObserver(() => {
    window.postMessage({
      source: MSG_PREFIX,
      type: 'PAGE_INFO',
      title: document.title,
    }, '*');
  });

  const titleElement = document.querySelector('title');
  if (titleElement) {
    titleObserver.observe(titleElement, { childList: true, characterData: true, subtree: true });
  } else {
    // Wait for title to appear
    const rootObserver = new MutationObserver((mutations, obs) => {
      const title = document.querySelector('title');
      if (title) {
        titleObserver.observe(title, { childList: true, characterData: true, subtree: true });
        reportPageInfo();
        obs.disconnect();
      }
    });
    rootObserver.observe(document.documentElement, { childList: true, subtree: true });
  }
})();
