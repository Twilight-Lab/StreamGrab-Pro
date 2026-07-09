/**
 * mp4-duration-fix.js — Fix MP4 Duration Metadata for Mobile Compatibility
 * 
 * mux.js produces fragmented MP4 (fMP4) where the mvhd duration is set to
 * 0xFFFFFFFF. PC players compute duration dynamically, but mobile players
 * (iOS, Android gallery, WhatsApp, etc.) read mvhd/tkhd duration as the
 * canonical value, showing absurd durations for live recordings.
 * 
 * This module scans the fMP4 binary to:
 * 1. Find all moof→traf→tfdt boxes to get baseMediaDecodeTime values
 * 2. Find all moof→traf→trun boxes to compute sample durations per fragment
 * 3. Patch moov→mvhd and moov→trak→tkhd duration fields with the real duration
 */

/**
 * Read a big-endian uint32 from a Uint8Array at the given offset.
 * @param {Uint8Array} data
 * @param {number} offset
 * @returns {number}
 */
function readUint32(data, offset) {
  return (
    (data[offset] << 24) |
    (data[offset + 1] << 16) |
    (data[offset + 2] << 8) |
    data[offset + 3]
  ) >>> 0;
}

/**
 * Write a big-endian uint32 to a Uint8Array at the given offset.
 * @param {Uint8Array} data
 * @param {number} offset
 * @param {number} value
 */
function writeUint32(data, offset, value) {
  data[offset] = (value >>> 24) & 0xff;
  data[offset + 1] = (value >>> 16) & 0xff;
  data[offset + 2] = (value >>> 8) & 0xff;
  data[offset + 3] = value & 0xff;
}

/**
 * Read a big-endian uint64 from a Uint8Array at the given offset.
 * Returns as a Number (safe for values < 2^53).
 * @param {Uint8Array} data
 * @param {number} offset
 * @returns {number}
 */
function readUint64(data, offset) {
  const hi = readUint32(data, offset);
  const lo = readUint32(data, offset + 4);
  return hi * 0x100000000 + lo;
}

/**
 * Write a big-endian uint64 to a Uint8Array at the given offset.
 * @param {Uint8Array} data
 * @param {number} offset
 * @param {number} value
 */
function writeUint64(data, offset, value) {
  const hi = Math.floor(value / 0x100000000);
  const lo = value % 0x100000000;
  writeUint32(data, offset, hi);
  writeUint32(data, offset + 4, lo);
}

/**
 * Get the 4-character box type at the given offset.
 * @param {Uint8Array} data
 * @param {number} offset
 * @returns {string}
 */
function getBoxType(data, offset) {
  return String.fromCharCode(
    data[offset], data[offset + 1], data[offset + 2], data[offset + 3]
  );
}

/**
 * Find all top-level boxes of a given type within a data range.
 * Returns an array of { offset, size } for each match.
 * 
 * @param {Uint8Array} data - The MP4 data
 * @param {string} type - 4-character box type (e.g., 'moov', 'moof')
 * @param {number} [start=0] - Start offset to search from
 * @param {number} [end] - End offset to search to
 * @returns {Array<{offset: number, size: number}>}
 */
function findBoxes(data, type, start = 0, end = undefined) {
  const limit = end !== undefined ? end : data.byteLength;
  const results = [];
  let offset = start;

  while (offset + 8 <= limit) {
    let size = readUint32(data, offset);
    const boxType = getBoxType(data, offset + 4);

    // Handle size == 1 (extended size in next 8 bytes)
    if (size === 1 && offset + 16 <= limit) {
      size = readUint64(data, offset + 8);
    } else if (size === 0) {
      // size 0 means box extends to end of file
      size = limit - offset;
    }

    if (size < 8 || offset + size > limit) break;

    if (boxType === type) {
      results.push({ offset, size });
    }

    offset += size;
  }

  return results;
}

/**
 * Find the first box of a given type within a data range.
 * @param {Uint8Array} data
 * @param {string} type
 * @param {number} [start=0]
 * @param {number} [end]
 * @returns {{offset: number, size: number}|null}
 */
function findBox(data, type, start = 0, end = undefined) {
  const results = findBoxes(data, type, start, end);
  return results.length > 0 ? results[0] : null;
}

/**
 * Get the content start offset (after the header) for a box.
 * Container boxes (moov, trak, mdia, minf, stbl, moof, traf) have 
 * content starting right after the 8-byte header.
 * @param {number} boxOffset
 * @param {Uint8Array} data
 * @returns {number}
 */
function boxContentStart(boxOffset, data) {
  const size = readUint32(data, boxOffset);
  // Extended size box has 16-byte header
  if (size === 1) return boxOffset + 16;
  return boxOffset + 8;
}

/**
 * Extract timing information from all moof boxes in the fMP4.
 * 
 * Scans each moof→traf for:
 * - tfdt: baseMediaDecodeTime (the decode timestamp of the first sample)
 * - trun: sample count and sample durations (to compute fragment duration)
 * - tfhd: default sample duration (fallback when trun doesn't have per-sample durations)
 * 
 * @param {Uint8Array} data
 * @returns {{firstDecodeTime: number, lastDecodeTime: number, lastFragmentDuration: number, timescale: number|null}}
 */
function extractTimingInfo(data) {
  const moofs = findBoxes(data, 'moof');

  if (moofs.length === 0) {
    return { firstDecodeTime: 0, lastDecodeTime: 0, lastFragmentDuration: 0, timescale: null };
  }

  let firstDecodeTime = Infinity;
  let lastDecodeTime = 0;
  let lastFragmentDuration = 0;

  for (const moof of moofs) {
    const moofStart = boxContentStart(moof.offset, data);
    const moofEnd = moof.offset + moof.size;

    // Find traf inside moof
    const trafs = findBoxes(data, 'traf', moofStart, moofEnd);

    for (const traf of trafs) {
      const trafStart = boxContentStart(traf.offset, data);
      const trafEnd = traf.offset + traf.size;

      // Read tfdt (Track Fragment Decode Time)
      const tfdt = findBox(data, 'tfdt', trafStart, trafEnd);
      if (!tfdt) continue;

      const tfdtContentStart = boxContentStart(tfdt.offset, data);
      const tfdtVersion = data[tfdtContentStart]; // version byte

      let baseMediaDecodeTime;
      if (tfdtVersion === 1) {
        // 64-bit baseMediaDecodeTime
        baseMediaDecodeTime = readUint64(data, tfdtContentStart + 4);
      } else {
        // 32-bit baseMediaDecodeTime
        baseMediaDecodeTime = readUint32(data, tfdtContentStart + 4);
      }

      // Read tfhd for default_sample_duration
      let defaultSampleDuration = 0;
      const tfhd = findBox(data, 'tfhd', trafStart, trafEnd);
      if (tfhd) {
        const tfhdContentStart = boxContentStart(tfhd.offset, data);
        const tfhdFlags =
          (data[tfhdContentStart + 1] << 16) |
          (data[tfhdContentStart + 2] << 8) |
          data[tfhdContentStart + 3];

        // Parse tfhd fields to find default-sample-duration
        let tfhdOffset = tfhdContentStart + 4; // skip version+flags
        tfhdOffset += 4; // skip track_ID

        // 0x000001: base-data-offset-present
        if (tfhdFlags & 0x000001) tfhdOffset += 8;
        // 0x000002: sample-description-index-present
        if (tfhdFlags & 0x000002) tfhdOffset += 4;
        // 0x000008: default-sample-duration-present
        if (tfhdFlags & 0x000008) {
          defaultSampleDuration = readUint32(data, tfhdOffset);
        }
      }

      // Read trun for sample durations
      let fragmentDuration = 0;
      const trun = findBox(data, 'trun', trafStart, trafEnd);
      if (trun) {
        const trunContentStart = boxContentStart(trun.offset, data);
        const trunFlags =
          (data[trunContentStart + 1] << 16) |
          (data[trunContentStart + 2] << 8) |
          data[trunContentStart + 3];

        const sampleCount = readUint32(data, trunContentStart + 4);

        // Check if per-sample durations are present (flag 0x000100)
        if (trunFlags & 0x000100) {
          let sampleOffset = trunContentStart + 8; // after version+flags + sample_count

          // 0x000001: data-offset-present
          if (trunFlags & 0x000001) sampleOffset += 4;
          // 0x000004: first-sample-flags-present
          if (trunFlags & 0x000004) sampleOffset += 4;

          for (let s = 0; s < sampleCount; s++) {
            // sample_duration (0x000100)
            const sampleDuration = readUint32(data, sampleOffset);
            fragmentDuration += sampleDuration;
            sampleOffset += 4;

            // sample_size (0x000200)
            if (trunFlags & 0x000200) sampleOffset += 4;
            // sample_flags (0x000400)
            if (trunFlags & 0x000400) sampleOffset += 4;
            // sample_composition_time_offset (0x000800)
            if (trunFlags & 0x000800) sampleOffset += 4;
          }
        } else {
          // No per-sample durations, use default from tfhd
          fragmentDuration = sampleCount * defaultSampleDuration;
        }
      }

      if (baseMediaDecodeTime < firstDecodeTime) {
        firstDecodeTime = baseMediaDecodeTime;
      }

      if (baseMediaDecodeTime >= lastDecodeTime) {
        lastDecodeTime = baseMediaDecodeTime;
        lastFragmentDuration = fragmentDuration;
      }
    }
  }

  if (firstDecodeTime === Infinity) firstDecodeTime = 0;

  return { firstDecodeTime, lastDecodeTime, lastFragmentDuration };
}

/**
 * Extract the timescale from moov→trak→mdia→mdhd box.
 * Falls back to mvhd timescale if mdhd is not found.
 * 
 * @param {Uint8Array} data
 * @returns {number} timescale (default 90000 if not found)
 */
function extractTimescale(data) {
  const moov = findBox(data, 'moov');
  if (!moov) return 90000;

  const moovStart = boxContentStart(moov.offset, data);
  const moovEnd = moov.offset + moov.size;

  // Try moov→trak→mdia→mdhd first (track-level timescale, most accurate)
  const trak = findBox(data, 'trak', moovStart, moovEnd);
  if (trak) {
    const trakStart = boxContentStart(trak.offset, data);
    const trakEnd = trak.offset + trak.size;
    const mdia = findBox(data, 'mdia', trakStart, trakEnd);
    if (mdia) {
      const mdiaStart = boxContentStart(mdia.offset, data);
      const mdiaEnd = mdia.offset + mdia.size;
      const mdhd = findBox(data, 'mdhd', mdiaStart, mdiaEnd);
      if (mdhd) {
        const mdhdContentStart = boxContentStart(mdhd.offset, data);
        const version = data[mdhdContentStart];
        if (version === 1) {
          return readUint32(data, mdhdContentStart + 20);
        } else {
          return readUint32(data, mdhdContentStart + 12);
        }
      }
    }
  }

  // Fallback to moov→mvhd timescale
  const mvhd = findBox(data, 'mvhd', moovStart, moovEnd);
  if (mvhd) {
    const mvhdContentStart = boxContentStart(mvhd.offset, data);
    const version = data[mvhdContentStart];
    if (version === 1) {
      return readUint32(data, mvhdContentStart + 20);
    } else {
      return readUint32(data, mvhdContentStart + 12);
    }
  }

  return 90000; // Default HLS timescale
}

/**
 * Fix the duration metadata in an fMP4 file.
 * 
 * Patches:
 * - moov→mvhd: duration field
 * - moov→trak→tkhd: duration field
 * - moov→trak→mdia→mdhd: duration field
 * 
 * The actual duration is computed from moof→traf→tfdt (baseMediaDecodeTime)
 * and moof→traf→trun (sample durations) across all fragments.
 * 
 * @param {Uint8Array} data - The fMP4 file data (will be modified in-place)
 * @returns {Uint8Array} The patched data (same reference, modified in-place)
 */
export function fixMp4Duration(data) {
  try {
    const moov = findBox(data, 'moov');
    if (!moov) {
      console.warn('[StreamGrab MP4Fix] No moov box found, skipping duration fix');
      return data;
    }

    const timescale = extractTimescale(data);
    const timing = extractTimingInfo(data);

    // Compute actual duration in the first track's timescale units
    const actualDuration = (timing.lastDecodeTime + timing.lastFragmentDuration) - timing.firstDecodeTime;

    if (actualDuration <= 0) {
      console.warn('[StreamGrab MP4Fix] Could not compute valid duration, skipping fix');
      return data;
    }

    // Convert to seconds — this is the ground truth we'll use for all boxes
    const durationSeconds = actualDuration / timescale;
    console.log(
      `[StreamGrab MP4Fix] Computed duration: ${durationSeconds.toFixed(2)}s ` +
      `(${actualDuration} units @ ${timescale}Hz, ` +
      `firstPTS=${timing.firstDecodeTime}, lastPTS=${timing.lastDecodeTime}, lastFragDur=${timing.lastFragmentDuration})`
    );

    const moovStart = boxContentStart(moov.offset, data);
    const moovEnd = moov.offset + moov.size;

    // ── Patch mvhd ──────────────────────────────────────────────────────
    // Read the existing mvhd timescale (don't overwrite it) and compute
    // the duration in mvhd's own timescale units.
    const mvhd = findBox(data, 'mvhd', moovStart, moovEnd);
    let mvhdTimescale = 90000; // fallback
    if (mvhd) {
      const mvhdContentStart = boxContentStart(mvhd.offset, data);
      const version = data[mvhdContentStart];

      if (version === 1) {
        mvhdTimescale = readUint32(data, mvhdContentStart + 20);
        const mvhdDuration = Math.round(durationSeconds * mvhdTimescale);
        writeUint64(data, mvhdContentStart + 24, mvhdDuration);
      } else {
        mvhdTimescale = readUint32(data, mvhdContentStart + 12);
        const mvhdDuration = Math.round(durationSeconds * mvhdTimescale);
        writeUint32(data, mvhdContentStart + 16, Math.min(mvhdDuration, 0xFFFFFFFE));
      }
      console.log(`[StreamGrab MP4Fix] Patched mvhd duration (timescale=${mvhdTimescale})`);
    }

    // ── Patch each track ────────────────────────────────────────────────
    const traks = findBoxes(data, 'trak', moovStart, moovEnd);
    for (const trak of traks) {
      const trakStart = boxContentStart(trak.offset, data);
      const trakEnd = trak.offset + trak.size;

      // tkhd duration is expressed in mvhd timescale (per ISO BMFF spec)
      const tkhd = findBox(data, 'tkhd', trakStart, trakEnd);
      if (tkhd) {
        const tkhdContentStart = boxContentStart(tkhd.offset, data);
        const version = data[tkhdContentStart];
        const tkhdDuration = Math.round(durationSeconds * mvhdTimescale);

        if (version === 1) {
          writeUint64(data, tkhdContentStart + 28, tkhdDuration);
        } else {
          writeUint32(data, tkhdContentStart + 20, Math.min(tkhdDuration, 0xFFFFFFFE));
        }
        console.log(`[StreamGrab MP4Fix] Patched tkhd duration (mvhdTimescale=${mvhdTimescale})`);
      }

      // mdhd duration is expressed in the track's OWN timescale
      const mdia = findBox(data, 'mdia', trakStart, trakEnd);
      if (mdia) {
        const mdiaStart = boxContentStart(mdia.offset, data);
        const mdiaEnd = mdia.offset + mdia.size;

        const mdhd = findBox(data, 'mdhd', mdiaStart, mdiaEnd);
        if (mdhd) {
          const mdhdContentStart = boxContentStart(mdhd.offset, data);
          const version = data[mdhdContentStart];

          // Read this track's own timescale (e.g., 90000 for video, 48000 for audio)
          let mdhdTimescale;
          if (version === 1) {
            mdhdTimescale = readUint32(data, mdhdContentStart + 20);
            const mdhdDuration = Math.round(durationSeconds * mdhdTimescale);
            writeUint64(data, mdhdContentStart + 24, mdhdDuration);
          } else {
            mdhdTimescale = readUint32(data, mdhdContentStart + 12);
            const mdhdDuration = Math.round(durationSeconds * mdhdTimescale);
            writeUint32(data, mdhdContentStart + 16, Math.min(mdhdDuration, 0xFFFFFFFE));
          }
          console.log(`[StreamGrab MP4Fix] Patched mdhd duration (trackTimescale=${mdhdTimescale})`);
        }
      }
    }

    console.log(`[StreamGrab MP4Fix] Duration fix complete: ${durationSeconds.toFixed(2)}s`);
    return data;

  } catch (error) {
    console.error('[StreamGrab MP4Fix] Error fixing duration, returning original data:', error);
    return data;
  }
}
