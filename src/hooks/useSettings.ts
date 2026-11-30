import { useCallback, useEffect, useState } from 'react';
import { BUILT_IN_TMDB_KEY } from '../config';
import type { Settings } from '../types';

const STORAGE_KEY = 'cineverse.settings.v1';

/** The deployment key is the default, so the live catalogue works out of the box. */
const DEFAULTS: Settings = { tmdbKey: BUILT_IN_TMDB_KEY, omdbKey: '' };

interface StoredSettings extends Partial<Settings> {
  /** `false` once the visitor explicitly removed the built-in key. */
  builtIn?: boolean;
}

function read(): Settings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw) as StoredSettings;
    const custom = typeof parsed.tmdbKey === 'string' ? parsed.tmdbKey.trim() : '';
    const keepBuiltIn = parsed.builtIn !== false;
    return {
      tmdbKey: custom || (keepBuiltIn ? BUILT_IN_TMDB_KEY : ''),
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
      const payload: StoredSettings = {
        tmdbKey: settings.tmdbKey,
        omdbKey: settings.omdbKey,
        // An empty key can mean "demo mode" or "built-in key not configured".
        builtIn: Boolean(settings.tmdbKey.trim()),
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      /* storage may be unavailable; keys stay in memory for this session */
    }
  }, [settings]);

  const save = useCallback((next: Settings) => {
    setSettings({
      tmdbKey: next.tmdbKey.trim(),
      omdbKey: next.omdbKey.trim(),
    });
  }, []);

  const clearKeys = useCallback(() => setSettings({ tmdbKey: '', omdbKey: '' }), []);

  return { settings, save, clearKeys };
}
