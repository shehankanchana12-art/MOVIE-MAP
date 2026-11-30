import { useCallback, useEffect, useState } from 'react';
import type { Settings } from '../types';

const STORAGE_KEY = 'cineverse.settings.v1';

const DEFAULTS: Settings = { tmdbKey: '', omdbKey: '' };

function read(): Settings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return {
      tmdbKey: typeof parsed.tmdbKey === 'string' ? parsed.tmdbKey : '',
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
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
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

  const clearKeys = useCallback(() => setSettings(DEFAULTS), []);

  return { settings, save, clearKeys };
}
