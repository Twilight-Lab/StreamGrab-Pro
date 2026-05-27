/**
 * db.js — IndexedDB Wrapper for Segment Caching
 * 
 * Provides a clean async API over IndexedDB for storing and retrieving
 * downloaded TS segments during multi-gigabyte downloads. Using IndexedDB
 * avoids memory pressure from holding all segments in RAM.
 * 
 * Database: streamgrab_segments
 * Stores:
 *   - segments: Individual TS segment data (key: downloadId_index)
 *   - blobs: Assembled final file blobs (key: downloadId)
 */

import { DB_NAME, DB_VERSION, STORE_SEGMENTS, STORE_BLOBS } from './constants.js';

let dbInstance = null;

/**
 * Opens or returns the existing IndexedDB connection.
 * @returns {Promise<IDBDatabase>}
 */
export async function getDB() {
  if (dbInstance) return dbInstance;

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;

      // Store for individual segments
      if (!db.objectStoreNames.contains(STORE_SEGMENTS)) {
        db.createObjectStore(STORE_SEGMENTS);
      }

      // Store for assembled blobs
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS);
      }
    };

    request.onsuccess = (event) => {
      dbInstance = event.target.result;

      // Handle unexpected close (e.g., browser clearing data)
      dbInstance.onclose = () => {
        dbInstance = null;
      };

      resolve(dbInstance);
    };

    request.onerror = (event) => {
      console.error('[StreamGrab DB] Failed to open IndexedDB:', event.target.error);
      reject(event.target.error);
    };
  });
}

/**
 * Stores a downloaded segment in IndexedDB.
 * @param {string} downloadId - Unique download identifier
 * @param {number} index - Segment index
 * @param {ArrayBuffer} data - Segment data (decrypted if applicable)
 * @returns {Promise<void>}
 */
export async function putSegment(downloadId, index, data) {
  const db = await getDB();
  const key = `${downloadId}_${index}`;

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SEGMENTS, 'readwrite');
    const store = tx.objectStore(STORE_SEGMENTS);

    store.put(data, key);

    tx.oncomplete = () => resolve();
    tx.onerror = (event) => {
      console.error(`[StreamGrab DB] Failed to store segment ${key}:`, event.target.error);
      reject(event.target.error);
    };
  });
}

/**
 * Retrieves a single segment from IndexedDB.
 * @param {string} downloadId - Unique download identifier
 * @param {number} index - Segment index
 * @returns {Promise<ArrayBuffer|null>}
 */
export async function getSegment(downloadId, index) {
  const db = await getDB();
  const key = `${downloadId}_${index}`;

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SEGMENTS, 'readonly');
    const store = tx.objectStore(STORE_SEGMENTS);
    const request = store.get(key);

    request.onsuccess = () => resolve(request.result || null);
    request.onerror = (event) => reject(event.target.error);
  });
}

/**
 * Retrieves all segments for a download, in order.
 * @param {string} downloadId - Unique download identifier
 * @param {number} totalSegments - Total number of segments
 * @returns {Promise<ArrayBuffer[]>} Array of segment data in order
 */
export async function getAllSegments(downloadId, totalSegments) {
  const segments = [];
  for (let i = 0; i < totalSegments; i++) {
    const data = await getSegment(downloadId, i);
    if (data) {
      segments.push(data);
    } else {
      console.warn(`[StreamGrab DB] Missing segment ${downloadId}_${i}`);
      segments.push(new ArrayBuffer(0));
    }
  }
  return segments;
}

/**
 * Deletes all segments associated with a download.
 * Call after successful muxing to free disk space.
 * @param {string} downloadId - Unique download identifier
 * @param {number} totalSegments - Total number of segments to delete
 * @returns {Promise<void>}
 */
export async function deleteDownloadSegments(downloadId, totalSegments) {
  const db = await getDB();

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SEGMENTS, 'readwrite');
    const store = tx.objectStore(STORE_SEGMENTS);

    // Delete init segment (index -1) if it exists
    store.delete(`${downloadId}_-1`);

    for (let i = 0; i < totalSegments; i++) {
      store.delete(`${downloadId}_${i}`);
    }

    tx.oncomplete = () => {
      console.log(`[StreamGrab DB] Cleaned up ${totalSegments} segments for ${downloadId}`);
      resolve();
    };
    tx.onerror = (event) => reject(event.target.error);
  });
}

/**
 * Stores the final assembled blob.
 * @param {string} downloadId - Unique download identifier
 * @param {Blob} blob - The final MP4 blob
 * @returns {Promise<void>}
 */
export async function putBlob(downloadId, blob) {
  const db = await getDB();

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, 'readwrite');
    const store = tx.objectStore(STORE_BLOBS);

    store.put(blob, downloadId);

    tx.oncomplete = () => resolve();
    tx.onerror = (event) => reject(event.target.error);
  });
}

/**
 * Retrieves the final assembled blob.
 * @param {string} downloadId - Unique download identifier
 * @returns {Promise<Blob|null>}
 */
export async function getBlob(downloadId) {
  const db = await getDB();

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, 'readonly');
    const store = tx.objectStore(STORE_BLOBS);
    const request = store.get(downloadId);

    request.onsuccess = () => resolve(request.result || null);
    request.onerror = (event) => reject(event.target.error);
  });
}

/**
 * Deletes the assembled blob.
 * @param {string} downloadId - Unique download identifier
 * @returns {Promise<void>}
 */
export async function deleteBlob(downloadId) {
  const db = await getDB();

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, 'readwrite');
    const store = tx.objectStore(STORE_BLOBS);

    store.delete(downloadId);

    tx.oncomplete = () => resolve();
    tx.onerror = (event) => reject(event.target.error);
  });
}

/**
 * Estimates total size of cached segments for a download.
 * @param {string} downloadId - Unique download identifier
 * @param {number} totalSegments - Total number of segments
 * @returns {Promise<number>} Size in bytes
 */
export async function getDownloadCacheSize(downloadId, totalSegments) {
  let total = 0;
  for (let i = 0; i < totalSegments; i++) {
    const data = await getSegment(downloadId, i);
    if (data) {
      total += data.byteLength;
    }
  }
  return total;
}

/**
 * Estimates total size of ALL cached data in IndexedDB.
 * @returns {Promise<number>} Size in bytes
 */
export async function getTotalCacheSize() {
  const db = await getDB();

  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_SEGMENTS, STORE_BLOBS], 'readonly');
    let totalSize = 0;

    const segStore = tx.objectStore(STORE_SEGMENTS);
    const segCursor = segStore.openCursor();

    segCursor.onsuccess = (event) => {
      const cursor = event.target.result;
      if (cursor) {
        if (cursor.value && cursor.value.byteLength) {
          totalSize += cursor.value.byteLength;
        }
        cursor.continue();
      } else {
        // Segments done — now iterate blobs store
        const blobStore = tx.objectStore(STORE_BLOBS);
        const blobCursor = blobStore.openCursor();

        blobCursor.onsuccess = (event) => {
          const cursor = event.target.result;
          if (cursor) {
            if (cursor.value) {
              totalSize += cursor.value.size || cursor.value.byteLength || 0;
            }
            cursor.continue();
          }
        };
      }
    };

    tx.oncomplete = () => resolve(totalSize);
    tx.onerror = (event) => reject(event.target.error);
  });
}

/**
 * Clears ALL data from both stores.
 * @returns {Promise<void>}
 */
export async function clearAllCache() {
  const db = await getDB();

  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_SEGMENTS, STORE_BLOBS], 'readwrite');

    tx.objectStore(STORE_SEGMENTS).clear();
    tx.objectStore(STORE_BLOBS).clear();

    tx.oncomplete = () => {
      console.log('[StreamGrab DB] All cache cleared');
      resolve();
    };
    tx.onerror = (event) => reject(event.target.error);
  });
}
