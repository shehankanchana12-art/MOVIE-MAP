import { GENRES, genresFromTmdbIds, pickCluster } from '../data/genres';
import { assignPositions } from '../data/layout';
import type { MapData, RemoteSearchResult, Settings, TitleNode, UniverseDef } from '../types';
import {
  collectionItems,
  discoverByCompany,
  discoverByGenre,
  popularTitles,
  posterUrl,
  searchMulti,
  titleDetail,
  type RemoteDetail,
  type RemoteTitle,
} from './tmdb';
import { enrichWithOmdb } from './omdb';

export function tmdbWebUrl(node: TitleNode): string | undefined {
  if (!node.tmdbId) return undefined;
  return `https://www.themoviedb.org/${node.mediaType}/${node.tmdbId}`;
}

/** Convert a TMDB summary into a map node (no position yet). */
export function nodeFromRemote(title: RemoteTitle, universeId?: string): TitleNode {
  const isMovie = title.mediaType === 'movie';
  const { genres, names } = genresFromTmdbIds(
    isMovie ? title.genreIds : [],
    isMovie ? [] : title.genreIds,
  );
  return {
    id: `tmdb-${title.mediaType}-${title.tmdbId}`,
    tmdbId: title.tmdbId,
    mediaType: title.mediaType,
    title: title.title,
    originalTitle: title.originalTitle,
    year: title.year || 0,
    genres,
    genreNames: names,
    language: title.language,
    country: title.country ?? (title.language === 'en' ? 'US' : ''),
    rating: title.rating,
    votes: title.votes,
    overview: title.overview,
    cast: [],
    keywords: [],
    studios: [],
    universeId,
    posterPath: title.posterPath,
    backdropPath: title.backdropPath,
    cluster: pickCluster(genres),
    x: 0,
    y: 0,
    popularity: title.popularity,
    isSample: false,
  };
}

interface BuildOptions {
  onProgress?: (fraction: number, count: number) => void;
}

/**
 * Builds a live map from TMDB discover endpoints: two pages of movies and TV
 * per genre, rate-limited and independently cached. Failed calls are tolerated.
 */
export async function buildRemoteDataset(apiKey: string, options: BuildOptions = {}): Promise<MapData> {
  const tasks: Array<{ mediaType: 'movie' | 'tv'; genreId: number; page: number }> = [];
  for (const genre of GENRES) {
    if (genre.movieIds[0]) {
      tasks.push({ mediaType: 'movie', genreId: genre.movieIds[0], page: 1 });
      tasks.push({ mediaType: 'movie', genreId: genre.movieIds[0], page: 2 });
    }
    if (genre.tvIds[0]) {
      tasks.push({ mediaType: 'tv', genreId: genre.tvIds[0], page: 1 });
      tasks.push({ mediaType: 'tv', genreId: genre.tvIds[0], page: 2 });
    }
  }

  const nodes = new Map<string, TitleNode>();
  let finished = 0;
  let failures = 0;
  const queue = tasks.slice();
  const total = Math.max(tasks.length, 1);

  const worker = async () => {
    for (;;) {
      const task = queue.shift();
      if (!task) return;
      try {
        const results = await discoverByGenre(apiKey, task.mediaType, task.genreId, task.page);
        for (const result of results) {
          if (result.votes < 20) continue;
          const node = nodeFromRemote(result);
          if (!nodes.has(node.id)) nodes.set(node.id, node);
        }
      } catch {
        failures += 1;
      } finally {
        finished += 1;
        options.onProgress?.(finished / total, nodes.size);
      }
    }
  };

  await Promise.all(Array.from({ length: 4 }, () => worker()));

  if (nodes.size === 0) {
    // Everything failed; try a single lightweight fallback before giving up.
    for (const mediaType of ['movie', 'tv'] as const) {
      try {
        const results = await popularTitles(apiKey, mediaType);
        for (const result of results) {
          const node = nodeFromRemote(result);
          if (!nodes.has(node.id)) nodes.set(node.id, node);
        }
      } catch {
        /* ignore */
      }
    }
    if (nodes.size === 0) {
      throw new Error(
        failures > 0
          ? 'TMDB could not be reached for the catalogue build. Check your key or try again.'
          : 'TMDB returned no titles for this key.',
      );
    }
  }

  const list = [...nodes.values()];
  assignPositions(list);

  return {
    nodes: list,
    source: 'tmdb',
    label: `${list.length.toLocaleString()} titles · live TMDB`,
  };
}

export interface DetailResult {
  patch: Partial<TitleNode>;
  similar: TitleNode[];
  awards?: string;
  rated?: string;
  omdbPlot?: string;
}

/** Loads extended details (TMDB + optional OMDb) for an inspector panel. */
export async function loadNodeDetail(node: TitleNode, settings: Settings): Promise<DetailResult> {
  if (!node.tmdbId || !settings.tmdbKey.trim()) {
    return { patch: {}, similar: [] };
  }

  const detail: RemoteDetail = await titleDetail(settings.tmdbKey.trim(), node.mediaType, node.tmdbId);
  const similarNodes = detail.similar.map((similar) => nodeFromRemote(similar));

  const patch: Partial<TitleNode> = {
    title: detail.node.title,
    originalTitle: detail.node.originalTitle,
    year: detail.node.year || node.year,
    rating: detail.node.rating || node.rating,
    votes: detail.node.votes || node.votes,
    overview: detail.node.overview || node.overview,
    runtime: detail.runtime,
    seasons: detail.seasons,
    episodes: detail.episodes,
    director: detail.director,
    cast: detail.cast,
    keywords: detail.keywords,
    studios: detail.studios,
    imdbId: detail.imdbId,
    posterPath: detail.node.posterPath ?? node.posterPath,
    backdropPath: detail.node.backdropPath ?? node.backdropPath,
    language: detail.node.language || node.language,
    country: detail.node.country || node.country,
    genreNames: detail.node.tmdbId
      ? genresFromTmdbIds(
          node.mediaType === 'movie' ? detail.node.genreIds : [],
          node.mediaType === 'tv' ? detail.node.genreIds : [],
        ).names
      : node.genreNames,
  };

  const omdb = await enrichWithOmdb(settings.omdbKey, {
    imdbId: detail.imdbId,
    title: detail.imdbId ? undefined : node.title,
    year: node.year || undefined,
  });

  if (omdb) {
    patch.imdbId = omdb.imdbId ?? patch.imdbId;
    patch.imdbRating = omdb.imdbRating ?? node.imdbRating;
    patch.overview = omdb.plot && omdb.plot.length > node.overview.length ? omdb.plot : patch.overview;
  }

  return {
    patch,
    similar: similarNodes,
    awards: omdb?.awards,
    rated: omdb?.rated,
    omdbPlot: omdb?.plot,
  };
}

/** Live search for the search dropdown. */
export async function searchRemote(apiKey: string, query: string): Promise<RemoteSearchResult[]> {
  const results = await searchMulti(apiKey, query);
  return results.map((result) => ({
    tmdbId: result.tmdbId,
    mediaType: result.mediaType,
    title: result.title,
    year: result.year,
    overview: result.overview,
    popularity: result.popularity,
    voteAverage: result.rating,
    posterPath: result.posterPath,
    backdropPath: result.backdropPath,
    language: result.language,
    genreIds: result.genreIds,
  }));
}

/** Fetch the indexed titles for a universe / studio, for live highlighting. */
export async function fetchUniverseTitles(apiKey: string, universe: UniverseDef): Promise<TitleNode[]> {
  if (universe.collectionId) {
    const parts = await collectionItems(apiKey, universe.collectionId);
    return parts.map((part) => nodeFromRemote(part, universe.id));
  }
  if (universe.companyId) {
    const [movies, shows] = await Promise.all([
      discoverByCompany(apiKey, 'movie', universe.companyId, 1).catch(() => []),
      discoverByCompany(apiKey, 'tv', universe.companyId, 1).catch(() => []),
    ]);
    return [...movies, ...shows].map((item) => nodeFromRemote(item, universe.id));
  }
  return [];
}

export { posterUrl };
