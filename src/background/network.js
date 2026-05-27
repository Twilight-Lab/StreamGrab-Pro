import { extractStreamInfo, isM3U8, isMasterPlaylist, parseMasterPlaylist, parseMediaPlaylist } from '../lib/parser.js';
import { cleanPageTitle } from '../lib/filename.js';
import { detectedStreams, broadcastState } from './state.js';
import { updateIcon, updateBadge } from './icon.js';
import { ICON_STATE } from '../lib/constants.js';

export function isM3U8Url(url) {
  if (!url || typeof url !== 'string') return false;
  const lowerUrl = url.toLowerCase();
  if (lowerUrl.includes('.m3u8')) return true;
  if (lowerUrl.includes('m3u8') && (lowerUrl.includes('?') || lowerUrl.includes('&'))) return true;
  
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    return pathname.endsWith('.m3u8');
  } catch {
    return false;
  }
}

// Per-tab caches to prevent re-detecting audio/variant URIs as standalone streams
// Map<tabId, Set<url>>
const knownAudioUris = new Map();
const knownVariantUris = new Map();

/**
 * Clears URL caches for a tab. Call when a tab is removed or navigates.
 * @param {number} tabId
 */
export function clearTabUrlCache(tabId) {
  knownAudioUris.delete(tabId);
  knownVariantUris.delete(tabId);
}

function getTabAudioUris(tabId) {
  if (!knownAudioUris.has(tabId)) knownAudioUris.set(tabId, new Set());
  return knownAudioUris.get(tabId);
}

function getTabVariantUris(tabId) {
  if (!knownVariantUris.has(tabId)) knownVariantUris.set(tabId, new Set());
  return knownVariantUris.get(tabId);
}

export async function handleDetectedM3U8(tabId, url) {
  if (!detectedStreams.has(tabId)) {
    detectedStreams.set(tabId, new Map());
  }

  const tabStreams = detectedStreams.get(tabId);
  if (tabStreams.has(url)) return;

  // Do not add known audio or video variant URIs as independent VOD streams
  const audioUris = getTabAudioUris(tabId);
  const variantUris = getTabVariantUris(tabId);
  if (audioUris.has(url) || variantUris.has(url)) return;

  console.log(`[StreamGrab SW] M3U8 detected on tab ${tabId}: ${url}`);

  try {
    const response = await fetch(url);
    const text = await response.text();

    if (!isM3U8(text)) return;

    const streamInfo = {
      url,
      detectedAt: Date.now(),
      tabId,
      ...extractStreamInfo(url),
    };

    if (isMasterPlaylist(text)) {
      const master = parseMasterPlaylist(text, url);
      
      // Add all discovered audio URIs to the ignore list
      if (master.audioTracks) {
        for (const group of Object.values(master.audioTracks)) {
          for (const track of group) {
            audioUris.add(track.uri);
            if (tabStreams.has(track.uri)) {
              tabStreams.delete(track.uri);
            }
          }
        }
      }

      // Add all variant video URIs to the ignore list
      for (const variant of master.variants) {
        variantUris.add(variant.url);
        if (tabStreams.has(variant.url)) {
          tabStreams.delete(variant.url);
        }
      }

      streamInfo.type = 'master';
      streamInfo.variants = master.variants;
      streamInfo.qualities = master.variants.map(v => ({
        name: v.name,
        label: v.label,
        url: v.url,
        resolution: v.resolution,
        bandwidth: v.bandwidth,
        height: v.height,
        audioUrl: v.audioUrl || null,
      }));
    } else {
      const media = parseMediaPlaylist(text, url);
      streamInfo.type = 'media';
      streamInfo.isLive = media.isLive;
      streamInfo.segmentCount = media.segmentCount;
      streamInfo.totalDuration = media.totalDuration;
      streamInfo.encryption = media.encryption;
      streamInfo.qualities = [{
        name: 'Default',
        label: 'Default Quality',
        url: url,
        resolution: '',
        bandwidth: 0,
        height: 0,
      }];
    }

    try {
      const tab = await chrome.tabs.get(tabId);
      streamInfo.pageTitle = cleanPageTitle(tab.title);
    } catch {
      streamInfo.pageTitle = 'Untitled';
    }

    tabStreams.set(url, streamInfo);

    updateIcon(tabId, ICON_STATE.DETECTED);
    updateBadge(tabId);
    broadcastState();

    console.log(`[StreamGrab SW] Parsed stream: ${streamInfo.type}`);
  } catch (error) {
    console.error(`[StreamGrab SW] Failed to parse M3U8 at ${url}:`, error.message);
  }
}
