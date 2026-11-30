import { useEffect, useMemo, useRef } from 'react';
import { GENRE_BY_KEY } from '../data/genres';
import { countryLabel, languageLabel } from '../data/locales';
import { UNIVERSE_BY_ID } from '../data/universes';
import type { SimilarityLink, TitleNode } from '../types';
import { backdropUrl, posterUrl } from '../services/tmdb';
import type { DetailResult } from '../services/catalog';

interface InspectorProps {
  node: TitleNode | null;
  detail: DetailResult | null;
  detailLoading: boolean;
  links: SimilarityLink[];
  onClose: () => void;
  onOpenNode: (node: TitleNode) => void;
  onFocusOnMap: () => void;
  onOpenSettings: () => void;
  hasTmdbKey: boolean;
  hasOmdbKey: boolean;
}

function initials(title: string): string {
  return title
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('');
}

function formatRuntime(minutes: number | undefined): string | null {
  if (!minutes) return null;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours > 0 ? `${hours}h ${rest}m` : `${rest}m`;
}

function ratingTone(value: number): string {
  if (value >= 8) return 'is-great';
  if (value >= 6.5) return 'is-good';
  if (value >= 5) return 'is-mid';
  return 'is-low';
}

export default function Inspector({
  node,
  detail,
  detailLoading,
  links,
  onClose,
  onOpenNode,
  onFocusOnMap,
  onOpenSettings,
  hasTmdbKey,
  hasOmdbKey,
}: InspectorProps) {
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const view = useMemo<TitleNode | null>(() => (node ? { ...node, ...detail?.patch } : null), [node, detail]);

  useEffect(() => {
    if (node) closeRef.current?.focus({ preventScroll: true });
  }, [node?.id]);

  if (!view) return null;

  const clusterColor = GENRE_BY_KEY[view.cluster]?.color ?? '#8B9DFF';
  const poster = posterUrl(view.posterPath, 'w500');
  const backdrop = backdropUrl(view.backdropPath, 'w780');
  const universe = view.universeId ? UNIVERSE_BY_ID[view.universeId] : undefined;
  const yearLabel =
    view.mediaType === 'tv'
      ? view.endYear && view.endYear > view.year
        ? `${view.year}–${view.endYear}`
        : `${view.year}–`
      : `${view.year}`;
  const runtime = formatRuntime(view.runtime);
  const lengthLabel =
    view.mediaType === 'tv'
      ? [view.seasons ? `${view.seasons} season${view.seasons > 1 ? 's' : ''}` : null, view.episodes ? `${view.episodes} episodes` : null]
          .filter(Boolean)
          .join(' · ')
      : runtime ?? '';

  const recommended = (detail?.similar ?? []).filter(
    (candidate) => !links.some((link) => link.node.tmdbId && link.node.tmdbId === candidate.tmdbId),
  );

  return (
    <aside className="inspector" role="dialog" aria-label={`${view.title} details`} aria-modal="false">
      <div className="inspector__hero">
        {backdrop ? (
          <img className="inspector__backdrop" src={backdrop} alt="" loading="lazy" />
        ) : (
          <div
            className="inspector__backdrop inspector__backdrop--fallback"
            style={{ background: `radial-gradient(120% 120% at 20% 0%, ${clusterColor}66 0%, #070a11 70%)` }}
          />
        )}
        <div className="inspector__hero-fade" />
        <button ref={closeRef} type="button" className="inspector__close" onClick={onClose} aria-label="Close details">
          ×
        </button>
        <div className="inspector__poster">
          {poster ? (
            <img src={poster} alt={`${view.title} poster`} loading="lazy" />
          ) : (
            <div
              className="poster-fallback"
              style={{ background: `linear-gradient(150deg, ${clusterColor}3d, #0a0e18 60%, ${clusterColor}22)` }}
            >
              <span className="poster-fallback__initials" style={{ color: clusterColor }}>
                {initials(view.title)}
              </span>
              <span className="poster-fallback__genre">{GENRE_BY_KEY[view.cluster]?.name ?? view.cluster}</span>
            </div>
          )}
        </div>
      </div>

      <div className="inspector__body">
        <div className="inspector__eyebrow">
          <span className="pill pill--type">{view.mediaType === 'tv' ? 'TV Series' : 'Film'}</span>
          {view.isSample && <span className="pill pill--sample">Sample entry</span>}
          {universe && (
            <span className="pill pill--universe" style={{ borderColor: `${universe.color}66`, color: universe.color }}>
              {universe.short}
            </span>
          )}
          {detailLoading && <span className="pill pill--loading"><span className="spinner" /> Loading details</span>}
        </div>

        <h2 className="inspector__title">{view.title}</h2>
        {view.originalTitle && view.originalTitle !== view.title && (
          <p className="inspector__original">{view.originalTitle}</p>
        )}

        <div className="inspector__meta">
          <span>{yearLabel}</span>
          {lengthLabel && <><span className="dot-sep" /> <span>{lengthLabel}</span></>}
          <span className="dot-sep" />
          <span>{languageLabel(view.language)}</span>
          {view.country && (
            <>
              <span className="dot-sep" />
              <span>{countryLabel(view.country)}</span>
            </>
          )}
        </div>

        <div className="score-row">
          <div className={`score ${ratingTone(view.rating)}`}>
            <span className="score__label">TMDB</span>
            <span className="score__value">{view.rating ? view.rating.toFixed(1) : '—'}</span>
            <span className="score__max">/10</span>
          </div>
          {view.imdbRating ? (
            <a
              className={`score score--imdb ${ratingTone(view.imdbRating)}`}
              href={`https://www.imdb.com/title/${view.imdbId ?? ''}/`}
              target="_blank"
              rel="noreferrer noopener"
              onClick={(event) => {
                if (!view.imdbId) event.preventDefault();
              }}
              title={view.imdbId ? 'Open on IMDb' : 'IMDb rating (no title id available)'}
            >
              <span className="score__label">IMDb</span>
              <span className="score__value">{view.imdbRating.toFixed(1)}</span>
              <span className="score__max">/10</span>
            </a>
          ) : (
            <div className="score score--imdb is-muted">
              <span className="score__label">IMDb</span>
              <span className="score__value">—</span>
            </div>
          )}
          {view.votes ? (
            <div className="score score--votes">
              <span className="score__label">Votes</span>
              <span className="score__value">{(view.votes / 1000).toFixed(0)}k</span>
            </div>
          ) : null}
        </div>

        <div className="inspector__genres">
          {view.genres.map((genre) => (
            <span
              key={genre}
              className="genre-pill"
              style={{ '--genre-color': GENRE_BY_KEY[genre]?.color ?? '#8B9DFF' } as React.CSSProperties}
            >
              {GENRE_BY_KEY[genre]?.name ?? genre}
            </span>
          ))}
        </div>

        <p className="inspector__overview">{view.overview || 'No synopsis is available for this title yet.'}</p>

        {detail?.awards && (
          <div className="inspector__award">
            <span className="inspector__award-label">Awards</span>
            <span>{detail.awards}</span>
          </div>
        )}

        <dl className="detail-list">
          <div>
            <dt>{view.mediaType === 'tv' ? 'Creator' : 'Director'}</dt>
            <dd>{view.director || 'Not listed'}</dd>
          </div>
          <div>
            <dt>Cast</dt>
            <dd>{view.cast.length > 0 ? view.cast.slice(0, 5).join(', ') : 'Not listed'}</dd>
          </div>
          <div>
            <dt>Studio</dt>
            <dd>{view.studios.length > 0 ? view.studios.join(' · ') : 'Independent'}</dd>
          </div>
          {view.keywords.length > 0 && (
            <div>
              <dt>Themes</dt>
              <dd className="detail-list__keywords">
                {view.keywords.slice(0, 8).map((keyword) => (
                  <span key={keyword} className="keyword">{keyword}</span>
                ))}
              </dd>
            </div>
          )}
        </dl>

        <div className="inspector__actions">
          <button type="button" className="primary-button" onClick={onFocusOnMap}>
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="8" cy="8" r="3.2" />
              <path d="M8 1v2.4M8 12.6V15M1 8h2.4M12.6 8H15" />
            </svg>
            Center on map
          </button>
          {view.tmdbId ? (
            <a
              className="ghost-button"
              href={`https://www.themoviedb.org/${view.mediaType}/${view.tmdbId}`}
              target="_blank"
              rel="noreferrer noopener"
            >
              TMDB
            </a>
          ) : !hasTmdbKey ? (
            <button type="button" className="ghost-button" onClick={onOpenSettings}>
              Add API key
            </button>
          ) : null}
          {view.imdbId && (
            <a
              className="ghost-button"
              href={`https://www.imdb.com/title/${view.imdbId}/`}
              target="_blank"
              rel="noreferrer noopener"
            >
              IMDb
            </a>
          )}
        </div>

        <section className="connections">
          <div className="connections__head">
            <h3>Connected titles</h3>
            <span className="connections__hint">similarity across the whole map</span>
          </div>
          {links.length === 0 ? (
            <p className="connections__empty">
              No strong connections yet — try a title with more shared genres, themes or a franchise.
            </p>
          ) : (
            <ul className="connection-list">
              {links.map((link) => {
                const color = GENRE_BY_KEY[link.node.cluster]?.color ?? '#8B9DFF';
                return (
                  <li key={link.node.id}>
                    <button type="button" className="connection" onClick={() => onOpenNode(link.node)}>
                      <span className="connection__dot" style={{ background: color }} />
                      <span className="connection__body">
                        <span className="connection__title">
                          {link.node.title}
                          <span className="connection__year">{link.node.year}</span>
                        </span>
                        <span className="connection__reasons">{link.reasons.join(' · ')}</span>
                        <span className="connection__bar">
                          <span className="connection__fill" style={{ width: `${link.score}%`, background: color }} />
                        </span>
                      </span>
                      <span className="connection__score" style={{ color }}>
                        {link.score}
                        <span>%</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {recommended.length > 0 && (
          <section className="connections connections--recommended">
            <div className="connections__head">
              <h3>TMDB recommendations</h3>
              <span className="connections__hint">not yet on the map</span>
            </div>
            <div className="recommendation-row">
              {recommended.slice(0, 8).map((candidate) => (
                <button
                  key={`${candidate.mediaType}-${candidate.tmdbId}`}
                  type="button"
                  className="recommendation"
                  onClick={() => onOpenNode(candidate)}
                  title={`Add ${candidate.title} to the map`}
                >
                  {candidate.posterPath ? (
                    <img src={posterUrl(candidate.posterPath, 'w185')} alt="" loading="lazy" />
                  ) : (
                    <span className="recommendation__fallback">{initials(candidate.title)}</span>
                  )}
                  <span className="recommendation__title">{candidate.title}</span>
                  <span className="recommendation__year">{candidate.year || '—'}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        <div className="inspector__footnote">
          {view.isSample ? (
            <p>
              This is an illustrative demo entry. Connect a TMDB key in Settings to replace the demo catalogue
              with live titles, posters and credits.
            </p>
          ) : (
            <p>
              Metadata from TMDB{hasOmdbKey ? ' and OMDb' : ''}. Personal API keys stay in this browser only.
            </p>
          )}
        </div>
      </div>
    </aside>
  );
}
