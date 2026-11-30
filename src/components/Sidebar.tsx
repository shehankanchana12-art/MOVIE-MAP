import { useEffect, useRef, useState } from 'react';
import { GENRES } from '../data/genres';
import { COUNTRIES, LANGUAGES } from '../data/locales';
import type { CompanySearchResult, Filters, MediaMode, UniverseDef } from '../types';
import { searchCollections, searchCompanies } from '../services/tmdb';

interface SidebarProps {
  mode: MediaMode;
  onModeChange: (mode: MediaMode) => void;
  filters: Filters;
  onFiltersChange: (next: Filters) => void;
  matchCount: number;
  totalCount: number;
  universes: UniverseDef[];
  universeCounts: Record<string, number>;
  selectedUniverseIds: string[];
  onToggleUniverse: (id: string) => void;
  onClearUniverses: () => void;
  tmdbKey: string;
  onSelectCompany: (company: CompanySearchResult) => void;
  onSelectCollection: (collection: { id: number; name: string }) => void;
  onOpenSettings: () => void;
  isOpen: boolean;
  onClose: () => void;
  datasetSource: 'demo' | 'tmdb';
}

const MODES: Array<{ id: MediaMode; label: string; hint: string }> = [
  { id: 'movies', label: 'Movies', hint: 'Feature films' },
  { id: 'tv', label: 'TV Series', hint: 'Episodic series' },
  { id: 'universes', label: 'Universes', hint: 'Shared worlds & studios' },
];

export default function Sidebar({
  mode,
  onModeChange,
  filters,
  onFiltersChange,
  matchCount,
  totalCount,
  universes,
  universeCounts,
  selectedUniverseIds,
  onToggleUniverse,
  onClearUniverses,
  tmdbKey,
  onSelectCompany,
  onSelectCollection,
  onOpenSettings,
  isOpen,
  onClose,
  datasetSource,
}: SidebarProps) {
  const [studioQuery, setStudioQuery] = useState('');
  const [studioResults, setStudioResults] = useState<CompanySearchResult[]>([]);
  const [collectionResults, setCollectionResults] = useState<Array<{ id: number; name: string }>>([]);
  const [studioLoading, setStudioLoading] = useState(false);
  const requestSeq = useRef(0);

  useEffect(() => {
    if (!tmdbKey.trim() || studioQuery.trim().length < 2) {
      setStudioResults([]);
      setCollectionResults([]);
      setStudioLoading(false);
      return;
    }
    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    setStudioLoading(true);
    const timer = window.setTimeout(() => {
      Promise.all([
        searchCompanies(tmdbKey, studioQuery).catch(() => []),
        searchCollections(tmdbKey, studioQuery).catch(() => []),
      ])
        .then(([companies, collections]) => {
          if (requestSeq.current !== seq) return;
          setStudioResults(companies);
          setCollectionResults(collections.slice(0, 3));
        })
        .finally(() => {
          if (requestSeq.current === seq) setStudioLoading(false);
        });
    }, 320);
    return () => window.clearTimeout(timer);
  }, [studioQuery, tmdbKey]);

  const toggleGenre = (key: Filters['genres'][number]) => {
    const exists = filters.genres.includes(key);
    const genres = exists ? filters.genres.filter((genre) => genre !== key) : [...filters.genres, key];
    onFiltersChange({ ...filters, genres });
  };

  return (
    <aside className={`sidebar${isOpen ? ' is-open' : ''}`} aria-label="Map filters">
      <div className="sidebar__scroll">
        <div className="sidebar__mobile-head">
          <span>Filters</span>
          <button type="button" className="icon-button" aria-label="Close filters" onClick={onClose}>
            ×
          </button>
        </div>

        <section className="panel-section">
          <div className="section-label">
            <span>Media</span>
            <span className={`dataset-pill dataset-pill--${datasetSource}`}>
              {datasetSource === 'tmdb' ? 'Live' : 'Demo'}
            </span>
          </div>
          <div className="mode-tabs" role="tablist" aria-label="Media mode">
            {MODES.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={mode === item.id}
                className={`mode-tab${mode === item.id ? ' is-active' : ''}`}
                onClick={() => onModeChange(item.id)}
                title={item.hint}
              >
                {item.label}
              </button>
            ))}
          </div>
        </section>

        <section className="panel-section">
          <div className="section-label">
            <span>Genres</span>
            {filters.genres.length > 0 && (
              <button
                type="button"
                className="text-button"
                onClick={() => onFiltersChange({ ...filters, genres: [] })}
              >
                Clear
              </button>
            )}
          </div>
          <div className="genre-chips">
            {GENRES.map((genre) => {
              const active = filters.genres.includes(genre.key);
              return (
                <button
                  key={genre.key}
                  type="button"
                  aria-pressed={active}
                  className={`genre-chip${active ? ' is-active' : ''}`}
                  style={{ '--genre-color': genre.color } as React.CSSProperties}
                  onClick={() => toggleGenre(genre.key)}
                >
                  <span className="genre-chip__dot" />
                  {genre.name}
                </button>
              );
            })}
          </div>

          {filters.genres.length > 1 && (
            <div className="match-mode">
              <span className="match-mode__label">Match</span>
              <div className="segmented" role="group" aria-label="Genre match mode">
                <button
                  type="button"
                  className={filters.genreMode === 'or' ? 'is-active' : ''}
                  onClick={() => onFiltersChange({ ...filters, genreMode: 'or' })}
                >
                  Any (OR)
                </button>
                <button
                  type="button"
                  className={filters.genreMode === 'and' ? 'is-active' : ''}
                  onClick={() => onFiltersChange({ ...filters, genreMode: 'and' })}
                >
                  All (AND)
                </button>
              </div>
            </div>
          )}

          <div className="match-count">
            <strong>{matchCount.toLocaleString()}</strong>
            <span>of {totalCount.toLocaleString()} titles match</span>
          </div>
        </section>

        <section className="panel-section">
          <div className="section-label">
            <span>Language &amp; country</span>
          </div>
          <label className="select-field">
            <span>Original language</span>
            <select
              value={filters.language}
              onChange={(event) => onFiltersChange({ ...filters, language: event.target.value })}
            >
              <option value="all">All languages</option>
              {LANGUAGES.map((language) => (
                <option key={language.code} value={language.code}>
                  {language.label}
                </option>
              ))}
            </select>
          </label>
          <label className="select-field">
            <span>Country / region</span>
            <select
              value={filters.country}
              onChange={(event) => onFiltersChange({ ...filters, country: event.target.value })}
            >
              <option value="all">All countries</option>
              {COUNTRIES.map((country) => (
                <option key={country.code} value={country.code}>
                  {country.label}
                </option>
              ))}
            </select>
          </label>
        </section>

        <section className="panel-section">
          <div className="section-label">
            <span>Universes &amp; studios</span>
            {selectedUniverseIds.length > 0 && (
              <button type="button" className="text-button" onClick={onClearUniverses}>
                Clear
              </button>
            )}
          </div>
          <div className="universe-chips">
            {universes.map((universe) => {
              const active = selectedUniverseIds.includes(universe.id);
              return (
                <button
                  key={universe.id}
                  type="button"
                  className={`universe-chip${active ? ' is-active' : ''}`}
                  style={{ '--universe-color': universe.color } as React.CSSProperties}
                  onClick={() => onToggleUniverse(universe.id)}
                  aria-pressed={active}
                  title={universe.description}
                >
                  <span className="universe-chip__mark">{universe.short.slice(0, 2).toUpperCase()}</span>
                  <span className="universe-chip__name">{universe.name}</span>
                  <span className="universe-chip__count">{universeCounts[universe.id] ?? 0}</span>
                </button>
              );
            })}
          </div>

          <div className="studio-search">
            <div className="section-label section-label--small">
              <span>Custom studio / collection</span>
            </div>
            {tmdbKey ? (
              <>
                <input
                  type="search"
                  value={studioQuery}
                  placeholder="Search TMDB companies…"
                  onChange={(event) => setStudioQuery(event.target.value)}
                  aria-label="Search TMDB companies and collections"
                />
                {(studioResults.length > 0 || collectionResults.length > 0 || studioLoading) && (
                  <div className="studio-results">
                    {studioLoading && (
                      <div className="studio-results__loading">
                        <span className="spinner" /> Searching…
                      </div>
                    )}
                    {studioResults.map((company) => (
                      <button
                        key={`c-${company.id}`}
                        type="button"
                        className="studio-result"
                        onClick={() => {
                          onSelectCompany(company);
                          setStudioQuery('');
                        }}
                      >
                        <span className="studio-result__name">{company.name}</span>
                        <span className="studio-result__meta">Company{company.originCountry ? ` · ${company.originCountry}` : ''}</span>
                      </button>
                    ))}
                    {collectionResults.map((collection) => (
                      <button
                        key={`col-${collection.id}`}
                        type="button"
                        className="studio-result"
                        onClick={() => {
                          onSelectCollection(collection);
                          setStudioQuery('');
                        }}
                      >
                        <span className="studio-result__name">{collection.name}</span>
                        <span className="studio-result__meta">Collection</span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <button type="button" className="key-hint" onClick={onOpenSettings}>
                <span className="key-hint__dot" />
                Add a TMDB key to search any studio or collection
              </button>
            )}
          </div>
        </section>

        <section className="panel-section panel-section--legend">
          <div className="section-label">
            <span>Map legend</span>
          </div>
          <div className="legend">
            {GENRES.map((genre) => (
              <span key={genre.key} className="legend__item">
                <span className="legend__dot" style={{ background: genre.color }} />
                {genre.short}
              </span>
            ))}
          </div>
          <p className="sidebar__note">
            Each dot is a title placed by the strength of its genre, theme and studio signals. Distances are
            illustrative — similarity lines are computed from shared metadata.
          </p>
        </section>
      </div>
    </aside>
  );
}
