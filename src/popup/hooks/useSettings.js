/**
 * useSettings.js — Hook for managing extension settings
 * 
 * Loads settings from the service worker on mount and provides
 * a save method that persists to chrome.storage.local.
 */

import { useState, useEffect, useCallback } from 'react';
import { MSG, DEFAULT_SETTINGS } from '../../lib/constants.js';

export function useSettings() {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saved, setSaved] = useState(false);

  // Load settings on mount
  useEffect(() => {
    (async () => {
      try {
        const response = await chrome.runtime.sendMessage({
          type: MSG.GET_SETTINGS,
        });
        if (response && response.settings) {
          setSettings({ ...DEFAULT_SETTINGS, ...response.settings });
        }
      } catch (error) {
        console.error('[StreamGrab] Failed to load settings:', error);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // Save settings
  const saveSettings = useCallback(async (newSettings) => {
    const merged = { ...settings, ...newSettings };
    setSettings(merged);

    try {
      await chrome.runtime.sendMessage({
        type: MSG.SAVE_SETTINGS,
        settings: merged,
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (error) {
      console.error('[StreamGrab] Failed to save settings:', error);
    }
  }, [settings]);

  // Update a single setting
  const updateSetting = useCallback((key, value) => {
    saveSettings({ [key]: value });
  }, [saveSettings]);

  // Clear cache
  const clearCache = useCallback(async () => {
    try {
      await chrome.runtime.sendMessage({ type: MSG.CLEAR_CACHE });
    } catch (error) {
      console.error('[StreamGrab] Failed to clear cache:', error);
    }
  }, []);

  return {
    settings,
    loading,
    saved,
    saveSettings,
    updateSetting,
    clearCache,
  };
}
