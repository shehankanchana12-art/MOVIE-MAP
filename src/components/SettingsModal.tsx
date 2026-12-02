import { useEffect, useState } from 'react';
import type { Settings } from '../types';
import { testKey } from '../services/tmdb';
import { clearCache } from '../services/cache';

interface SettingsModalProps {
  open: boolean;
  settings: Settings;
  datasetLabel: string;
  onClose: () => void;
  onSave: (settings: Settings) => void;
  onClearKeys: () => void;
  onClearData: () => void;
}

export default function SettingsModal({
  open,
  settings,
  datasetLabel,
  onClose,
  onSave,
  onClearKeys,
  onClearData,
}: SettingsModalProps) {
  const [draft, setDraft] = useState<Settings>(settings);
  const [showTmdb, setShowTmdb] = useState(false);
  const [showOmdb, setShowOmdb] = useState(false);
  const [status, setStatus] = useState<{ tone: 'idle' | 'ok' | 'error' | 'busy'; message: string }>({
    tone: 'idle',
    message: '',
  });
  const [cacheCleared, setCacheCleared] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(settings);
      setStatus({ tone: 'idle', message: '' });
      setCacheCleared(false);
    }
  }, [open, settings]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleTest = async () => {
    if (!draft.tmdbKey.trim()) {
      setStatus({ tone: 'error', message: 'Paste a TMDB API key first.' });
      return;
    }
    setStatus({ tone: 'busy', message: 'Contacting TMDB…' });
    try {
      const ok = await testKey(draft.tmdbKey.trim());
      setStatus(
        ok
          ? { tone: 'ok', message: 'Key works. Save to index the live catalogue.' }
          : { tone: 'error', message: 'TMDB answered, but the response looked unexpected.' },
      );
    } catch (error) {
      setStatus({
        tone: 'error',
        message: error instanceof Error ? error.message : 'Could not reach TMDB with that key.',
      });
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <div className="modal__head">
          <div>
            <h2 id="settings-title">Data &amp; API keys</h2>
            <p className="modal__subtitle">Bring your own TMDB and OMDb keys. Nothing leaves this browser.</p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close settings">
            ×
          </button>
        </div>

        <div className="modal__body">
          <div className="modal__status-card">
            <div>
              <span className="modal__status-label">Current catalogue</span>
              <span className="modal__status-value">{datasetLabel}</span>
            </div>
            <span className={`dataset-pill dataset-pill--${settings.tmdbKey ? 'tmdb' : 'demo'}`}>
              {settings.tmdbKey ? 'Live' : 'Demo'}
            </span>
          </div>

          <label className="field">
            <span className="field__label">
              TMDB API key <span className="field__optional">required for live data</span>
            </span>
            <span className="field__row">
              <input
                type={showTmdb ? 'text' : 'password'}
                value={draft.tmdbKey}
                onChange={(event) => setDraft({ ...draft, tmdbKey: event.target.value })}
                placeholder="Paste your v3 API key"
                autoComplete="off"
                spellCheck={false}
              />
              <button type="button" className="field__reveal" onClick={() => setShowTmdb((value) => !value)}>
                {showTmdb ? 'Hide' : 'Show'}
              </button>
            </span>
            <span className="field__help">
              This site ships with no key: nothing is baked into the page, so only a key you paste here is ever
              used, and it is kept in this browser. Get one from{' '}
              <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noreferrer noopener">
                TMDB account settings
              </a>
              . It is used for search, discover, details, similar titles, companies and collections. Without a
              key the curated demo catalogue loads.
            </span>
          </label>

          <label className="field">
            <span className="field__label">
              OMDb API key <span className="field__optional">optional enrichment</span>
            </span>
            <span className="field__row">
              <input
                type={showOmdb ? 'text' : 'password'}
                value={draft.omdbKey}
                onChange={(event) => setDraft({ ...draft, omdbKey: event.target.value })}
                placeholder="Paste an OMDb key"
                autoComplete="off"
                spellCheck={false}
              />
              <button type="button" className="field__reveal" onClick={() => setShowOmdb((value) => !value)}>
                {showOmdb ? 'Hide' : 'Show'}
              </button>
            </span>
            <span className="field__help">
              Adds IMDb rating, awards and extended plot by IMDb id or title. Get one at{' '}
              <a href="https://www.omdbapi.com/apikey.aspx" target="_blank" rel="noreferrer noopener">
                omdbapi.com
              </a>
              .
            </span>
          </label>

          {status.message && (
            <div className={`status-message status-message--${status.tone}`}>
              {status.tone === 'busy' && <span className="spinner" />}
              {status.message}
            </div>
          )}

          <div className="modal__actions">
            <button type="button" className="ghost-button" onClick={handleTest} disabled={status.tone === 'busy'}>
              Test TMDB key
            </button>
            <button
              type="button"
              className="primary-button"
              onClick={() => {
                onSave(draft);
                onClose();
              }}
            >
              Save &amp; use keys
            </button>
          </div>

          <div className="modal__divider" />

          <div className="modal__utility">
            <div>
              <span className="modal__status-label">Demo catalogue</span>
              <p className="modal__note">
                Works immediately without keys. Curated real titles are paired with a clearly-labelled sample layer
                so the map can show thousands of nodes. Add your own TMDB key to swap in live metadata.
              </p>
            </div>
            <button
              type="button"
              className="ghost-button ghost-button--danger"
              onClick={() => {
                onClearKeys();
                setDraft({ tmdbKey: '', omdbKey: '' });
                setStatus({ tone: 'idle', message: 'Keys removed from this browser.' });
              }}
            >
              Remove keys
            </button>
          </div>

          <div className="modal__utility">
            <div>
              <span className="modal__status-label">Cache</span>
              <p className="modal__note">
                Responses are cached in memory and localStorage for up to 24 hours to stay inside API rate limits.
              </p>
            </div>
            <button
              type="button"
              className="ghost-button"
              onClick={() => {
                clearCache();
                setCacheCleared(true);
                onClearData();
              }}
            >
              {cacheCleared ? 'Cache cleared' : 'Clear cached data'}
            </button>
          </div>

          <p className="modal__attribution">
            This product uses the TMDB API but is not endorsed or certified by TMDB.
          </p>
        </div>
      </div>
    </div>
  );
}
