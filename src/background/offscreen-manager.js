let creating = null;

export async function ensureOffscreen() {
  const existingContexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [chrome.runtime.getURL('src/offscreen/offscreen.html')],
  });

  if (existingContexts.length > 0) return;

  if (creating) {
    await creating;
    return;
  }

  creating = chrome.offscreen.createDocument({
    url: 'src/offscreen/offscreen.html',
    reasons: ['WORKERS'],
    justification: 'Process M3U8 segments and mux to MP4 using FFmpeg.wasm',
  });

  await creating;
  creating = null;
  
  // Wait a tiny bit for the document's scripts to initialize
  await new Promise(r => setTimeout(r, 500));
}

export async function sendToOffscreen(message) {
  try {
    const response = await chrome.runtime.sendMessage(message);
    return response;
  } catch (error) {
    console.error('[StreamGrab SW] Error sending to offscreen:', error);
    throw error;
  }
}

export async function closeOffscreen() {
  try {
    await chrome.offscreen.closeDocument();
  } catch (e) {
    // Already closed or other error
  }
}
