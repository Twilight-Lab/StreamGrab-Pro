/**
 * parser.js — M3U8 Master & Media Playlist Parser
 * 
 * Full HLS playlist parser supporting:
 * - Master playlists with variant streams (resolution, bandwidth, codecs)
 * - Media playlists with segments, durations, and encryption keys
 * - Live playlist detection (absence of #EXT-X-ENDLIST)
 * - Byte-range segments
 * - AES-128 key extraction with IV handling
 * - Relative URL resolution
 */

/**
 * Determines if the given text is a valid M3U8 playlist.
 * @param {string} text - Raw playlist text
 * @returns {boolean}
 */
export function isM3U8(text) {
  return typeof text === 'string' && text.trim().startsWith('#EXTM3U');
}

/**
 * Determines if the playlist is a master playlist (contains variant streams).
 * @param {string} text - Raw playlist text
 * @returns {boolean}
 */
export function isMasterPlaylist(text) {
  return text.includes('#EXT-X-STREAM-INF');
}

/**
 * Resolves a potentially relative URL against a base URL.
 * @param {string} url - The URL to resolve (may be relative)
 * @param {string} baseUrl - The base URL to resolve against
 * @returns {string} Absolute URL
 */
export function resolveUrl(url, baseUrl) {
  if (!url) return '';
  // Already absolute
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('//')) {
    return url.startsWith('//') ? 'https:' + url : url;
  }
  try {
    return new URL(url, baseUrl).href;
  } catch {
    // Fallback: manual resolution
    const base = baseUrl.substring(0, baseUrl.lastIndexOf('/') + 1);
    return base + url;
  }
}

/**
 * Parses a master playlist and extracts variant streams.
 * 
 * @param {string} text - Raw master playlist text
 * @param {string} baseUrl - Base URL for resolving relative URIs
 * @returns {Object} Parsed master playlist
 * @returns {Array} .variants - Array of variant stream objects
 * @returns {string} .variants[].url - Absolute URL of the variant playlist
 * @returns {number} .variants[].bandwidth - Bandwidth in bits/sec
 * @returns {string} .variants[].resolution - Resolution string (e.g., "1920x1080")
 * @returns {number} .variants[].width - Video width in pixels
 * @returns {number} .variants[].height - Video height in pixels
 * @returns {string} .variants[].codecs - Codec string
 * @returns {string} .variants[].name - Human-readable name (e.g., "1080p")
 * @returns {string} .variants[].label - Formatted label for UI display
 */
export function parseMasterPlaylist(text, baseUrl) {
  const lines = text.split('\n').map(l => l.trim()).filter(l => l);
  const variants = [];
  const audioTracks = {}; // Store audio tracks by GROUP-ID

  // Pass 1: Parse all audio media definitions first
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('#EXT-X-MEDIA:TYPE=AUDIO')) {
      const attrs = parseAttributes(line.substring('#EXT-X-MEDIA:'.length));
      if (attrs['GROUP-ID'] && attrs.URI) {
        const groupId = attrs['GROUP-ID'];
        const uri = resolveUrl(attrs.URI.replace(/"/g, ''), baseUrl);
        const isDefault = attrs.DEFAULT === 'YES';
        const isAutoSelect = attrs.AUTOSELECT === 'YES';

        if (!audioTracks[groupId]) {
          audioTracks[groupId] = [];
        }
        audioTracks[groupId].push({ uri, isDefault, isAutoSelect });
      }
    }
  }

  // Pass 2: Parse variants and associate audio tracks
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (line.startsWith('#EXT-X-STREAM-INF:')) {
      const attrs = parseAttributes(line.substring('#EXT-X-STREAM-INF:'.length));
      const url = lines[i + 1];

      if (url && !url.startsWith('#')) {
        const bandwidth = parseInt(attrs.BANDWIDTH || '0', 10);
        const resolution = attrs.RESOLUTION || '';
        const codecs = attrs.CODECS || '';
        const audioGroupId = attrs.AUDIO ? attrs.AUDIO.replace(/"/g, '') : null;
        const [width, height] = resolution
          ? resolution.split('x').map(Number)
          : [0, 0];

        // Generate human-readable name
        const name = height ? `${height}p` : `${Math.round(bandwidth / 1000)}kbps`;
        const bitrateLabel = bandwidth > 1000000
          ? `${(bandwidth / 1000000).toFixed(1)}Mbps`
          : `${Math.round(bandwidth / 1000)}kbps`;

        const variantObj = {
          url: resolveUrl(url, baseUrl),
          bandwidth,
          resolution,
          width,
          height,
          codecs,
          name,
          label: `${name} (${bitrateLabel})`,
        };

        // Attach audio URL if it exists
        if (audioGroupId && audioTracks[audioGroupId] && audioTracks[audioGroupId].length > 0) {
          const group = audioTracks[audioGroupId];
          // Prefer DEFAULT=YES, then AUTOSELECT=YES, then first
          const bestTrack = group.find(t => t.isDefault) || group.find(t => t.isAutoSelect) || group[0];
          variantObj.audioUrl = bestTrack.uri;
        }

        variants.push(variantObj);

        i++; // Skip the URL line
      }
    }
  }

  // Sort by bandwidth descending (highest quality first)
  variants.sort((a, b) => b.bandwidth - a.bandwidth);

  return { variants, audioTracks };
}

/**
 * Parses a media playlist and extracts segments with metadata.
 * 
 * @param {string} text - Raw media playlist text
 * @param {string} baseUrl - Base URL for resolving relative URIs
 * @returns {Object} Parsed media playlist
 * @returns {Array} .segments - Array of segment objects
 * @returns {boolean} .isLive - Whether this is a live stream (no ENDLIST)
 * @returns {number} .targetDuration - Target duration per segment in seconds
 * @returns {number} .totalDuration - Total estimated duration in seconds
 * @returns {number} .mediaSequence - Starting media sequence number
 * @returns {Object|null} .encryption - Current encryption info or null
 */
export function parseMediaPlaylist(text, baseUrl) {
  const lines = text.split('\n').map(l => l.trim()).filter(l => l);
  const segments = [];
  let currentDuration = 0;
  let currentKey = null;
  let targetDuration = 0;
  let mediaSequence = 0;
  let totalDuration = 0;
  let currentByteRange = null;
  let segmentIndex = 0;
  const isLive = !text.includes('#EXT-X-ENDLIST');

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Target duration
    if (line.startsWith('#EXT-X-TARGETDURATION:')) {
      targetDuration = parseFloat(line.split(':')[1]) || 0;
    }

    // Media sequence
    if (line.startsWith('#EXT-X-MEDIA-SEQUENCE:')) {
      mediaSequence = parseInt(line.split(':')[1], 10) || 0;
    }

    // Encryption key
    if (line.startsWith('#EXT-X-KEY:')) {
      const attrs = parseAttributes(line.substring('#EXT-X-KEY:'.length));
      if (attrs.METHOD === 'NONE') {
        currentKey = null;
      } else if (attrs.METHOD === 'AES-128') {
        const keyUri = attrs.URI ? attrs.URI.replace(/"/g, '') : '';
        const iv = attrs.IV || null;
        currentKey = {
          method: 'AES-128',
          uri: resolveUrl(keyUri, baseUrl),
          iv: iv,
        };
      }
    }

    // Byte range
    if (line.startsWith('#EXT-X-BYTERANGE:')) {
      const parts = line.substring('#EXT-X-BYTERANGE:'.length).split('@');
      currentByteRange = {
        length: parseInt(parts[0], 10),
        offset: parts[1] ? parseInt(parts[1], 10) : undefined,
      };
    }

    // EXT-X-MAP (Initialization Segment for fMP4)
    if (line.startsWith('#EXT-X-MAP:')) {
      const attrs = parseAttributes(line.substring('#EXT-X-MAP:'.length));
      if (attrs.URI) {
        const mapUri = attrs.URI.replace(/"/g, '');
        let mapByteRange = null;
        if (attrs.BYTERANGE) {
          const parts = attrs.BYTERANGE.replace(/"/g, '').split('@');
          mapByteRange = {
            length: parseInt(parts[0], 10),
            offset: parts[1] ? parseInt(parts[1], 10) : undefined,
          };
        }
        segments.push({
          index: -1, // Special index for init segment
          url: resolveUrl(mapUri, baseUrl),
          duration: 0,
          sequenceNumber: mediaSequence - 1,
          encryption: currentKey ? { ...currentKey } : null,
          byteRange: mapByteRange,
          iv: currentKey ? (currentKey.iv || sequenceNumberToIV(mediaSequence - 1)) : null,
          isInitSegment: true
        });
      }
    }

    // Segment duration
    if (line.startsWith('#EXTINF:')) {
      currentDuration = parseFloat(line.split(':')[1].split(',')[0]) || 0;
    }

    // Segment URL (any non-comment, non-empty line after EXTINF)
    if (!line.startsWith('#') && currentDuration > 0) {
      const segmentUrl = resolveUrl(line, baseUrl);
      const seqNum = mediaSequence + segmentIndex;

      segments.push({
        index: segmentIndex,
        url: segmentUrl,
        duration: currentDuration,
        sequenceNumber: seqNum,
        encryption: currentKey ? { ...currentKey } : null,
        byteRange: currentByteRange ? { ...currentByteRange } : null,
        // Derive IV from sequence number if not explicitly set
        iv: currentKey
          ? (currentKey.iv || sequenceNumberToIV(seqNum))
          : null,
      });

      totalDuration += currentDuration;
      segmentIndex++;
      currentDuration = 0;
      currentByteRange = null;
    }
  }

  return {
    segments,
    isLive,
    targetDuration,
    totalDuration,
    mediaSequence,
    segmentCount: segments.filter(s => s.index !== -1).length,
    encryption: currentKey,
  };
}

/**
 * Parses HLS attribute string into a key-value object.
 * Handles quoted values and comma-separated attributes.
 * 
 * @param {string} attrString - e.g., 'BANDWIDTH=1280000,RESOLUTION=1920x1080,CODECS="avc1.64001f"'
 * @returns {Object} Parsed attributes
 */
function parseAttributes(attrString) {
  const attrs = {};
  // Regex to match KEY=VALUE pairs, handling quoted values
  // Unquoted values can contain query params in real-world playlists
  const regex = /([A-Z0-9-]+)=(?:"([^"]*)"|([^\s,]+))/g;
  let match;

  while ((match = regex.exec(attrString)) !== null) {
    const key = match[1];
    const value = match[2] !== undefined ? match[2] : match[3];
    attrs[key] = value;
  }

  return attrs;
}

/**
 * Converts a media sequence number to a 16-byte IV (per HLS spec).
 * The sequence number is placed in the last 4 bytes of a 16-byte buffer.
 * 
 * @param {number} seqNum - Media sequence number
 * @returns {Uint8Array} 16-byte IV buffer
 */
function sequenceNumberToIV(seqNum) {
  // Create a 16-byte (128-bit) buffer initialized to zeros
  const iv = new Uint8Array(16);
  // Place the sequence number in the last 4 bytes (big-endian)
  iv[12] = (seqNum >>> 24) & 0xff;
  iv[13] = (seqNum >>> 16) & 0xff;
  iv[14] = (seqNum >>> 8) & 0xff;
  iv[15] = seqNum & 0xff;
  return iv;
}

/**
 * Extracts basic stream info from a URL for display purposes.
 * @param {string} url - The M3U8 URL
 * @returns {Object} Stream info with domain, path hints
 */
export function extractStreamInfo(url) {
  try {
    const parsed = new URL(url);
    return {
      domain: parsed.hostname,
      path: parsed.pathname,
      isSecure: parsed.protocol === 'https:',
    };
  } catch {
    return {
      domain: 'unknown',
      path: url,
      isSecure: false,
    };
  }
}
