import { MSG, KEEP_ALIVE_INTERVAL_MS } from '../lib/constants.js';
import { clearAllCache } from '../lib/db.js';
import { handleProcess, handleCancel } from './processor.js';
import { handleRecordStart, handleRecordStop } from './recorder.js';

// Ping the service worker every 20 seconds to prevent it from dying
setInterval(() => {
  try {
    chrome.runtime.sendMessage({ type: MSG.KEEP_ALIVE });
  } catch {
    // Service worker might be restarting
  }
}, KEEP_ALIVE_INTERVAL_MS);

const OFFSCREEN_HANDLED_TYPES = [
  MSG.OFFSCREEN_PROCESS,
  MSG.OFFSCREEN_CANCEL,
  MSG.OFFSCREEN_RECORD_START,
  MSG.OFFSCREEN_RECORD_STOP,
  'CLEAR_CACHE',
];

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !OFFSCREEN_HANDLED_TYPES.includes(message.type)) return false;

  const handle = async () => {
    try {
      switch (message.type) {
        case MSG.OFFSCREEN_PROCESS:
          await handleProcess(message);
          return { success: true };
        case MSG.OFFSCREEN_CANCEL:
          handleCancel(message);
          return { success: true };
        case MSG.OFFSCREEN_RECORD_START:
          await handleRecordStart(message);
          return { success: true };
        case MSG.OFFSCREEN_RECORD_STOP:
          await handleRecordStop(message);
          return { success: true };
        case 'CLEAR_CACHE':
          await clearAllCache();
          return { success: true };
        default: return {};
      }
    } catch (error) {
      console.error('[StreamGrab OFF] Error:', error);
      return { error: error.message };
    }
  };

  handle().then(sendResponse);
  return true;
});

console.log('[StreamGrab OFF] Offscreen document initialized modularly');
