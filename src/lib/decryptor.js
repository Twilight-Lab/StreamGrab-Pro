/**
 * decryptor.js — AES-128 CBC Decryption for HLS Segments
 * 
 * Uses the Web Crypto API (crypto.subtle) to decrypt AES-128 encrypted
 * HLS segments. Caches imported CryptoKey objects to avoid re-importing
 * the same key for every segment.
 * 
 * HLS AES-128 uses:
 * - Algorithm: AES-CBC
 * - Key length: 128 bits (16 bytes)
 * - IV: Either explicit from playlist or derived from media sequence number
 */

// Cache for imported CryptoKey objects (keyUri → CryptoKey)
const keyCache = new Map();

// Cache for raw key data (keyUri → ArrayBuffer)
const rawKeyCache = new Map();

/**
 * Fetches and imports an AES-128 key, with caching.
 * 
 * @param {string} keyUri - URI to fetch the raw key from
 * @returns {Promise<CryptoKey>} Imported CryptoKey ready for decryption
 */
export async function getDecryptionKey(keyUri) {
  // Return cached key if available
  if (keyCache.has(keyUri)) {
    return keyCache.get(keyUri);
  }

  // Fetch the raw key bytes
  let rawKey = rawKeyCache.get(keyUri);
  if (!rawKey) {
    const response = await fetch(keyUri, { credentials: 'include' });
    if (!response.ok) {
      throw new Error(`Failed to fetch decryption key from ${keyUri}: ${response.status}`);
    }
    rawKey = await response.arrayBuffer();

    // Validate key length (must be exactly 16 bytes for AES-128)
    if (rawKey.byteLength !== 16) {
      throw new Error(`Invalid key length: expected 16 bytes, got ${rawKey.byteLength}`);
    }

    rawKeyCache.set(keyUri, rawKey);
  }

  // Import the raw key into a CryptoKey object
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    rawKey,
    { name: 'AES-CBC' },
    false, // Not extractable
    ['decrypt']
  );

  keyCache.set(keyUri, cryptoKey);
  return cryptoKey;
}

/**
 * Parses an IV value from the playlist into a Uint8Array.
 * Handles both hex string format (0x...) and pre-parsed Uint8Array.
 * 
 * @param {string|Uint8Array} iv - The IV value
 * @returns {Uint8Array} 16-byte IV buffer
 */
export function parseIV(iv) {
  if (iv instanceof Uint8Array) {
    return iv;
  }

  if (typeof iv === 'string') {
    // Remove '0x' prefix if present
    let hex = iv.startsWith('0x') || iv.startsWith('0X')
      ? iv.substring(2)
      : iv;

    // Pad to 32 hex chars (16 bytes)
    hex = hex.padStart(32, '0');

    const bytes = new Uint8Array(16);
    for (let i = 0; i < 16; i++) {
      bytes[i] = parseInt(hex.substring(i * 2, i * 2 + 2), 16);
    }
    return bytes;
  }

  // If IV is a number (sequence number), convert to 16-byte buffer
  if (typeof iv === 'number') {
    const bytes = new Uint8Array(16);
    bytes[12] = (iv >>> 24) & 0xff;
    bytes[13] = (iv >>> 16) & 0xff;
    bytes[14] = (iv >>> 8) & 0xff;
    bytes[15] = iv & 0xff;
    return bytes;
  }

  throw new Error(`Unsupported IV format: ${typeof iv}`);
}

/**
 * Decrypts a single AES-128 encrypted HLS segment.
 * 
 * @param {ArrayBuffer} encryptedData - The encrypted segment data
 * @param {string} keyUri - URI to fetch the decryption key
 * @param {string|Uint8Array} iv - Initialization vector (hex string or Uint8Array)
 * @returns {Promise<ArrayBuffer>} Decrypted segment data
 */
export async function decryptSegment(encryptedData, keyUri, iv) {
  // Import/cache the key
  const cryptoKey = await getDecryptionKey(keyUri);

  // Parse the IV
  const ivBuffer = parseIV(iv);

  // Decrypt using AES-CBC
  try {
    const decryptedData = await crypto.subtle.decrypt(
      {
        name: 'AES-CBC',
        iv: ivBuffer,
      },
      cryptoKey,
      encryptedData
    );

    return decryptedData;
  } catch (error) {
    throw new Error(`Decryption failed: ${error.message}. This may indicate a key/IV mismatch.`);
  }
}

/**
 * Checks if a segment requires decryption based on its metadata.
 * @param {Object} segment - Segment object from parser
 * @returns {boolean}
 */
export function needsDecryption(segment) {
  return !!(
    segment.encryption &&
    segment.encryption.method === 'AES-128' &&
    segment.encryption.uri
  );
}

/**
 * Clears the key cache. Call when switching between streams
 * or when a download completes to free memory.
 */
export function clearKeyCache() {
  keyCache.clear();
  rawKeyCache.clear();
}
