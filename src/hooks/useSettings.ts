import { useCallback, useEffect, useState } from 'react';
import type { Settings } from '../types';

/** v2 ignores settings saved by builds that shipped a shared key. */
const STORAGE_KEY = 'cineverse.settings.v2';

interface StoredSettings {
  tmdbKey?: unknown;
  omdbKey?: unknown;
}

const EMPTY: Settings = { tmdbKey: '', omdbKey: '' };

/**
 * No key is shipped with the site: the build carries no credential, so the only
 * TMDB key the app ever uses is one the visitor pasted, kept in their browser.
 */
function read(): Settings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as StoredSettings) : {};
    return {
      tmdbKey: typeof parsed.tmdbKey === 'string' ? parsed.tmdbKey.trim() : '',
      omdbKey: typeof parsed.omdbKey === 'string' ? parsed.omdbKey : '',
    };
  } catch {
    return EMPTY;
  }
}

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(read);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ tmdbKey: settings.tmdbKey, omdbKey: settings.omdbKey }),
      );
    } catch {
      /* storage may be unavailable; keys stay in memory for this session */
    }
  }, [settings]);

  const save = useCallback((next: Settings) => {
    // An empty key is the visitor's choice to stay on the demo catalogue.
    setSettings({ tmdbKey: next.tmdbKey.trim(), omdbKey: next.omdbKey.trim() });
  }, []);

  const clearKeys = useCallback(() => {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
    setSettings(EMPTY);
  }, []);

  return { settings, save, clearKeys };
}
