import { useCallback, useEffect, useState } from 'react';
import { BUILT_IN_TMDB_KEY } from '../config';
import type { Settings } from '../types';

const STORAGE_KEY = 'cineverse.settings.v1';
/** Set only when a visitor explicitly removes keys; otherwise the build key applies. */
const OPTOUT_KEY = 'cineverse.built-in-key-off.v1';

/** The deployment key is the default, so the live catalogue works out of the box. */
const DEFAULTS: Settings = { tmdbKey: BUILT_IN_TMDB_KEY, omdbKey: '' };

interface StoredSettings {
  tmdbKey?: unknown;
  omdbKey?: unknown;
}

function readFlag(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeFlag(key: string, value: boolean): void {
  try {
    if (value) window.localStorage.setItem(key, '1');
    else window.localStorage.removeItem(key);
  } catch {
    /* storage unavailable */
  }
}

function read(): Settings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as StoredSettings) : {};
    const custom = typeof parsed.tmdbKey === 'string' ? parsed.tmdbKey.trim() : '';
    const optedOut = readFlag(OPTOUT_KEY);
    return {
      tmdbKey: custom || (optedOut ? '' : BUILT_IN_TMDB_KEY),
      omdbKey: typeof parsed.omdbKey === 'string' ? parsed.omdbKey : '',
    };
  } catch {
    return DEFAULTS;
  }
}

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(() => read());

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
    const tmdbKey = next.tmdbKey.trim();
    // Saving an empty key is the visitor's choice to stay on the demo catalogue.
    writeFlag(OPTOUT_KEY, tmdbKey === '');
    setSettings({ tmdbKey, omdbKey: next.omdbKey.trim() });
  }, []);

  const clearKeys = useCallback(() => {
    writeFlag(OPTOUT_KEY, true);
    setSettings({ tmdbKey: '', omdbKey: '' });
  }, []);

  return { settings, save, clearKeys };
}
