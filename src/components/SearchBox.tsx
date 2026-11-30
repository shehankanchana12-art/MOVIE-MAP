import { useEffect, useMemo, useRef, useState } from 'react';
import { GENRE_BY_KEY } from '../data/genres';
import { languageShort } from '../data/locales';
import type { RemoteSearchResult, TitleNode, UniverseDef } from '../types';
import { searchRemote } from '../services/catalog';
import { posterUrl } from '../services/tmdb';

interface SearchBoxProps {
  nodes: TitleNode[];
  universes: UniverseDef[];
  tmdbKey: string;
  onSelectNode: (node: TitleNode) => void;
  onSelectUniverse: (universe: UniverseDef) => void;
  onSelectStudio: (studio: string) => void;
  onRemoteSelect: (result: RemoteSearchResult) => void;
}

type HitKind = 'title' | 'universe' | 'keyword' | 'studio' | 'remote';

interface Hit {
  key: string;
  kind: HitKind;
  label: string;
  meta: string;
  color?: string;
  node?: TitleNode;
  universe?: UniverseDef;
  remote?: RemoteSearchResult;
  studio?: string;
  poster?: string;
}

function matchRank(node: TitleNode, query: string): number {
  const title = node.title.toLowerCase();
  if (title.startsWith(query)) return 0;
  if (title.includes(query)) return 1;
  if (node.originalTitle && node.originalTitle.toLowerCase().includes(query)) return 2;
  return 3;
}

export default function SearchBox({
  nodes,
  universes,
  tmdbKey,
  onSelectNode,
  onSelectUniverse,
  onSelectStudio,
  onRemoteSelect,
}: SearchBoxProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [remote, setRemote] = useState<RemoteSearchResult[]>([]);
  const [remoteLoading, setRemoteLoading] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const keywordIndex = useMemo(() => {
    const map = new Map<string, { node: TitleNode; count: number }>();
    for (const node of nodes) {
      for (const keyword of node.keywords) {
        const key = keyword.toLowerCase();
        const existing = map.get(key);
        if (!existing) map.set(key, { node, count: 1 });
        else {
          existing.count += 1;
          if (node.popularity && (existing.node.popularity ?? 0) < node.popularity) existing.node = node;
        }
      }
    }
    return map;
  }, [nodes]);

  const studioIndex = useMemo(() => {
    const map = new Map<string, { node: TitleNode; count: number }>();
    for (const node of nodes) {
      for (const studio of node.studios) {
        if (!studio || studio === 'Independent' || studio === 'Sample catalog') continue;
        const key = studio.toLowerCase();
        const existing = map.get(key);
        if (!existing) map.set(key, { node, count: 1 });
        else {
          existing.count += 1;
          if ((node.popularity ?? 0) > (existing.node.popularity ?? 0)) existing.node = node;
        }
      }
    }
    return map;
  }, [nodes]);

  const trimmed = query.trim().toLowerCase();

  const { titles, keywords, studios, universeHits } = useMemo(() => {
    if (trimmed.length === 0) {
      return { titles: [] as TitleNode[], keywords: [] as string[], studios: [] as string[], universeHits: [] as UniverseDef[] };
    }
    const scored = nodes
      .map((node) => ({ node, rank: matchRank(node, trimmed) }))
      .filter((entry) => entry.rank < 3 || entry.node.keywords.some((keyword) => keyword.toLowerCase().includes(trimmed)))
      .sort((a, b) => a.rank - b.rank || (b.node.popularity ?? 0) - (a.node.popularity ?? 0))
      .slice(0, 9)
      .map((entry) => entry.node);

    const keywordMatches = [...keywordIndex.entries()]
      .filter(([key]) => key.includes(trimmed))
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 3)
      .map(([key]) => key);

    const studioMatches = [...studioIndex.entries()]
      .filter(([key]) => key.includes(trimmed))
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 3)
      .map(([key]) => key);

    const universeMatches = universes.filter(
      (universe) =>
        universe.name.toLowerCase().includes(trimmed) || universe.short.toLowerCase().includes(trimmed),
    );

    return { titles: scored, keywords: keywordMatches, studios: studioMatches, universeHits: universeMatches };
  }, [trimmed, nodes, keywordIndex, studioIndex, universes]);

  useEffect(() => {
    if (!tmdbKey.trim() || trimmed.length < 2) {
      setRemote([]);
      setRemoteLoading(false);
      return;
    }
    let cancelled = false;
    setRemoteLoading(true);
    const timer = window.setTimeout(() => {
      searchRemote(tmdbKey, trimmed)
        .then((results) => {
          if (!cancelled) setRemote(results.slice(0, 5));
        })
        .catch(() => {
          if (!cancelled) setRemote([]);
        })
        .finally(() => {
          if (!cancelled) setRemoteLoading(false);
        });
    }, 340);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [trimmed, tmdbKey]);

  const hits = useMemo<Hit[]>(() => {
    const list: Hit[] = [];
    universeHits.forEach((universe) =>
      list.push({
        key: `u-${universe.id}`,
        kind: 'universe',
        label: universe.name,
        meta: universe.kind === 'studio' ? 'Studio' : universe.kind === 'movement' ? 'Movement' : 'Shared universe',
        color: universe.color,
        universe,
      }),
    );
    titles.forEach((node) =>
      list.push({
        key: `t-${node.id}`,
        kind: 'title',
        label: node.title,
        meta: `${node.year || '—'} · ${node.genreNames[0] ?? 'Title'} · ${languageShort(node.language)}`,
        color: GENRE_BY_KEY[node.cluster]?.color,
        node,
        poster: node.posterPath ? posterUrl(node.posterPath, 'w92') : undefined,
      }),
    );
    keywords.forEach((keyword) => {
      const entry = keywordIndex.get(keyword);
      if (!entry) return;
      list.push({
        key: `k-${keyword}`,
        kind: 'keyword',
        label: `“${keyword}”`,
        meta: `Theme · ${entry.count.toLocaleString()} titles`,
        color: GENRE_BY_KEY[entry.node.cluster]?.color,
        node: entry.node,
      });
    });
    studios.forEach((studio) => {
      const entry = studioIndex.get(studio);
      list.push({
        key: `s-${studio}`,
        kind: 'studio',
        label: studio,
        meta: `Studio · ${entry?.count ?? 0} titles`,
        color: '#8FD3FF',
        studio,
        node: entry?.node,
      });
    });
    remote.forEach((result) =>
      list.push({
        key: `r-${result.mediaType}-${result.tmdbId}`,
        kind: 'remote',
        label: result.title,
        meta: `${result.year || '—'} · ${result.mediaType === 'tv' ? 'TV' : 'Film'} · TMDB ${result.voteAverage.toFixed(1)}`,
        remote: result,
        poster: posterUrl(result.posterPath, 'w92'),
      }),
    );
    return list;
  }, [universeHits, titles, keywords, studios, keywordIndex, studioIndex, remote]);

  useEffect(() => {
    setActiveIndex(0);
  }, [trimmed]);

  useEffect(() => {
    const onClickOutside = (event: MouseEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const activate = (hit: Hit) => {
    setOpen(false);
    setQuery('');
    inputRef.current?.blur();
    if (hit.kind === 'universe' && hit.universe) onSelectUniverse(hit.universe);
    else if (hit.kind === 'studio' && hit.studio) onSelectStudio(hit.studio);
    else if (hit.kind === 'remote' && hit.remote) onRemoteSelect(hit.remote);
    else if (hit.node) onSelectNode(hit.node);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      setOpen(false);
      inputRef.current?.blur();
      return;
    }
    if (!open) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => Math.min(prev + 1, hits.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => Math.max(prev - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const hit = hits[activeIndex] ?? hits[0];
      if (hit) activate(hit);
    }
  };

  const showPanel = open;
  const suggestions = ['Dune', 'time travel', 'Studio Ghibli', 'Sinhala', 'Marvel'];

  const groupStart = (kind: HitKind) => hits.findIndex((hit) => hit.kind === kind);
  const renderGroup = (kind: HitKind, title: string, icon: string) => {
    const items = hits.filter((hit) => hit.kind === kind);
    if (items.length === 0) return null;
    const start = groupStart(kind);
    return (
      <div className="search-group" key={kind}>
        <div className="search-group__label">
          <span>{title}</span>
          <span className="search-group__count">{items.length}</span>
        </div>
        {items.map((hit, index) => {
          const flatIndex = start + index;
          return (
            <button
              type="button"
              key={hit.key}
              className={`search-item${flatIndex === activeIndex ? ' is-active' : ''}`}
              onMouseEnter={() => setActiveIndex(flatIndex)}
              onClick={() => activate(hit)}
            >
              {hit.poster ? (
                <img className="search-item__poster" src={hit.poster} alt="" loading="lazy" />
              ) : (
                <span
                  className="search-item__badge"
                  style={{ color: hit.color ?? '#9db4d8', borderColor: `${hit.color ?? '#9db4d8'}55` }}
                >
                  {icon}
                </span>
              )}
              <span className="search-item__body">
                <span className="search-item__label">{hit.label}</span>
                <span className="search-item__meta">{hit.meta}</span>
              </span>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="search" ref={wrapperRef}>
      <div className="search__field">
        <svg className="search__icon" viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="8.8" cy="8.8" r="5.4" />
          <path d="m13 13 4 4" />
        </svg>
        <input
          ref={inputRef}
          type="search"
          value={query}
          placeholder="Search titles, themes, studios, universes…"
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          aria-label="Search movies, TV series, keywords, studios and universes"
          aria-expanded={showPanel}
          role="combobox"
          aria-controls="search-results"
        />
        {query ? (
          <button
            type="button"
            className="search__clear"
            aria-label="Clear search"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
          >
            ×
          </button>
        ) : (
          <kbd className="search__kbd">/</kbd>
        )}
      </div>

      {showPanel && (
        <div className="search__panel" id="search-results" role="listbox">
          {trimmed.length === 0 ? (
            <div className="search-empty">
              <p className="search-empty__title">Search the atlas</p>
              <p className="search-empty__hint">
                Titles, themes, studios and universes — try:
              </p>
              <div className="search-empty__chips">
                {suggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    className="search-empty__chip"
                    onClick={() => {
                      setQuery(suggestion);
                      setOpen(true);
                      inputRef.current?.focus();
                    }}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {hits.length === 0 && !remoteLoading && (
                <div className="search-empty">
                  <p className="search-empty__title">No matches in the current map</p>
                  <p className="search-empty__hint">
                    {tmdbKey ? 'Try a different spelling — live TMDB results appear here too.' : 'Add a TMDB key in Settings to search the full catalogue.'}
                  </p>
                </div>
              )}
              {renderGroup('universe', 'Universes & studios', '◎')}
              {renderGroup('title', 'Titles', '●')}
              {renderGroup('keyword', 'Themes & keywords', '#')}
              {renderGroup('studio', 'Production studios', '▣')}
              {renderGroup('remote', 'From TMDB (live)', '+')}
              {remoteLoading && (
                <div className="search-loading">
                  <span className="spinner" /> Searching TMDB…
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
