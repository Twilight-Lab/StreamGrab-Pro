/**
 * filename.js — Dynamic Filename Template Engine
 * 
 * Allows users to define filename patterns using variables like
 * [page_title], [resolution], [date], etc. Sanitizes the output
 * to remove characters that are invalid in file systems.
 */

/**
 * Generates a filename from a template string and variable values.
 * 
 * @param {string} template - Filename template, e.g., "[page_title]_[resolution]_[date]"
 * @param {Object} values - Variable values to substitute
 * @param {string} [values.page_title] - Title of the source page
 * @param {string} [values.resolution] - Video resolution (e.g., "1080p")
 * @param {string} [values.domain] - Source domain
 * @param {string} [values.quality] - Quality label
 * @param {string} [values.bitrate] - Bitrate string
 * @param {string} [extension='.mp4'] - File extension
 * @returns {string} Sanitized filename with extension
 */
export function generateFilename(template, values, extension = '.mp4') {
  if (!template) {
    template = '[page_title]_[resolution]_[date]';
  }

  // Current date/time values
  const now = new Date();
  const dateStr = now.toISOString().split('T')[0]; // 2026-05-21
  const timeStr = now.toTimeString().split(' ')[0].replace(/:/g, '-'); // 14-30-00

  // Build the substitution map
  const vars = {
    page_title: values.page_title || 'Untitled',
    resolution: values.resolution || 'unknown',
    date: dateStr,
    time: timeStr,
    domain: values.domain || 'unknown',
    quality: values.quality || '',
    bitrate: values.bitrate || '',
  };

  // Replace each [variable] in the template
  let filename = template;
  for (const [key, value] of Object.entries(vars)) {
    filename = filename.replace(
      new RegExp(`\\[${key}\\]`, 'gi'),
      value
    );
  }

  // Remove any remaining unreplaced variables
  filename = filename.replace(/\[[a-z_]+\]/gi, '');

  // Sanitize: remove characters invalid in file systems
  filename = sanitizeFilename(filename);

  // Trim trailing underscores, dashes, dots
  filename = filename.replace(/[_\-. ]+$/, '').replace(/^[_\-. ]+/, '');

  // Ensure the filename isn't empty
  if (!filename) {
    filename = `download_${Date.now()}`;
  }

  // Ensure max length (255 chars including extension is the typical FS limit)
  const maxNameLength = 200;
  if (filename.length > maxNameLength) {
    filename = filename.substring(0, maxNameLength);
  }

  return filename + extension;
}

/**
 * Sanitizes a filename by removing or replacing invalid characters.
 * Works for Windows, macOS, and Linux file systems.
 * 
 * @param {string} name - Raw filename
 * @returns {string} Sanitized filename
 */
export function sanitizeFilename(name) {
  // Replace characters that are invalid on Windows/macOS/Linux
  // Invalid chars: \ / : * ? " < > |
  let sanitized = name.replace(/[\\/:*?"<>|]/g, '');

  // Replace multiple spaces/underscores with single
  sanitized = sanitized.replace(/\s+/g, ' ').trim();

  // Replace spaces with underscores for cleaner filenames
  sanitized = sanitized.replace(/\s/g, '_');

  // Remove control characters
  sanitized = sanitized.replace(/[\x00-\x1f\x7f]/g, '');

  return sanitized;
}

/**
 * Builds a full download path relative to the Downloads directory.
 * 
 * @param {string} subfolder - Subfolder within Downloads (e.g., "StreamGrab")
 * @param {string} filename - The sanitized filename
 * @returns {string} Relative path (e.g., "StreamGrab/My_Video_1080p_2026-05-21.mp4")
 */
export function buildDownloadPath(subfolder, filename) {
  if (!subfolder) {
    return filename;
  }

  // Sanitize subfolder too
  const cleanSubfolder = subfolder
    .replace(/[\\:*?"<>|]/g, '')
    .replace(/^\/+|\/+$/g, '');

  return `${cleanSubfolder}/${filename}`;
}

/**
 * Extracts a readable page title from a document title string.
 * Cleans up common patterns like " - YouTube" or " | Site Name".
 * 
 * @param {string} rawTitle - Raw document title
 * @returns {string} Cleaned title
 */
export function cleanPageTitle(rawTitle) {
  if (!rawTitle) return 'Untitled';

  let title = rawTitle;

  // Remove common site name suffixes
  title = title
    .replace(/\s*[-|–—]\s*(YouTube|Vimeo|Twitch|Netflix|Dailymotion|Facebook|Twitter).*$/i, '')
    .replace(/\s*[-|–—]\s*Watch.*$/i, '')
    .trim();

  return title || 'Untitled';
}
