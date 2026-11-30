import { GENRES, genresFromTmdbIds, pickCluster } from '../data/genres';
import { assignPositions } from '../data/layout';
import { UNIVERSES } from '../data/universes';
import type { MapData, RemoteSearchResult, Settings, TitleNode, UniverseDef } from '../types';
import {
  collectionItems,
  discoverByCompany,
  discoverSweepPage,
  popularTitles,
  posterUrl,
  searchMulti,
  titleDetail,
  type RemoteDetail,
  type RemoteTitle,
} from './tmdb';
import { enrichWithOmdb } from './omdb';
import { loadSnapshot, saveSnapshot } from './datasetStore';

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
  /** Ignore any saved snapshot and crawl TMDB again. */
  force?: boolean;
}

const SNAPSHOT_TTL = 1000 * 60 * 60 * 24;

interface Sweep {
  mediaType: 'movie' | 'tv';
  params: Record<string, string | number>;
  pages: number;
}

/**
 * The catalogue sweep: three passes per media type.
 *  1. most-voted titles of all time (the widely known canon),
 *  2. current popularity (fresh releases and trending series),
 *  3. every year since 1940 plus every genre, so each continent is populated
 *     and older / niche titles still make it onto the map.
 *
 * TMDB caps every discover query at 500 pages of 20 results, so this is a
 * broad crawl of everything notable rather than the full ~1M-title database.
 * Any title outside the crawl stays reachable through live TMDB search.
 */
function buildSweeps(): Sweep[] {
  const currentYear = new Date().getFullYear();
  const sweeps: Sweep[] = [];
  for (const mediaType of ['movie', 'tv'] as const) {
    sweeps.push({
      mediaType,
      params: { sort_by: 'vote_count.desc', 'vote_count.gte': 200 },
      pages: 60,
    });
    sweeps.push({
      mediaType,
      params: { sort_by: 'popularity.desc', 'vote_count.gte': 20 },
      pages: 50,
    });
    for (const genre of GENRES) {
      const genreId = mediaType === 'movie' ? genre.movieIds[0] : genre.tvIds[0];
      if (!genreId) continue;
      sweeps.push({
        mediaType,
        params: { with_genres: genreId, sort_by: 'vote_count.desc', 'vote_count.gte': 50 },
        pages: 8,
      });
    }
    const yearKey = mediaType === 'movie' ? 'primary_release_year' : 'first_air_date_year';
    // Movies are far denser than series, so they get the deeper yearly sweep.
    const yearPages = mediaType === 'movie' ? 20 : 14;
    for (let year = 1940; year <= currentYear; year += 1) {
      sweeps.push({
        mediaType,
        params: { [yearKey]: year, sort_by: 'vote_count.desc', 'vote_count.gte': 20 },
        pages: yearPages,
      });
    }
  }
  return sweeps;
}

/** Trims the bulk payload; the inspector fetches the full synopsis on demand. */
function nodeFromSweep(title: RemoteTitle): TitleNode {
  const node = nodeFromRemote(title);
  if (node.overview.length > 480) node.overview = `${node.overview.slice(0, 477).trimEnd()}…`;
  return node;
}

/**
 * The bulk sweep only carries genre and language, so universe membership is
 * looked up separately from each universe's company / collections. Titles that
 * the sweep already indexed are tagged in place; missing ones are added.
 */
async function tagUniverseMembers(apiKey: string, nodes: Map<string, TitleNode>): Promise<void> {
  const tag = (title: RemoteTitle, universeId: string, minVotes = 5) => {
    const key = `tmdb-${title.mediaType}-${title.tmdbId}`;
    const existing = nodes.get(key);
    if (existing) {
      existing.universeId = universeId;
      return;
    }
    if (title.votes < minVotes) return;
    const node = nodeFromSweep(title);
    node.universeId = universeId;
    nodes.set(key, node);
  };

  await Promise.all(
    UNIVERSES.map(async (universe) => {
      const collections = [
        ...(universe.collectionId ? [universe.collectionId] : []),
        ...(universe.collectionIds ?? []),
      ];
      for (const collectionId of collections) {
        const parts = await collectionItems(apiKey, collectionId).catch(() => []);
        parts.forEach((part) => tag(part, universe.id));
      }
      // Movements are defined by original language, e.g. Sinhala cinema.
      if (universe.language) {
        for (const mediaType of ['movie', 'tv'] as const) {
          for (let page = 1; page <= 5; page += 1) {
            const { results } = await discoverSweepPage(
              apiKey,
              mediaType,
              { with_original_language: universe.language, sort_by: 'vote_count.desc' },
              page,
            ).catch(() => ({ results: [], totalPages: 0 }));
            if (results.length === 0) break;
            results.forEach((title) => tag(title, universe.id, 0));
          }
        }
      }
      if (!universe.companyId) return;
      for (const mediaType of ['movie', 'tv'] as const) {
        for (let page = 1; page <= 6; page += 1) {
          const titles = await discoverByCompany(apiKey, mediaType, universe.companyId, page).catch(() => []);
          if (titles.length === 0) break;
          titles.forEach((title) => tag(title, universe.id));
        }
      }
    }),
  );
}

/**
 * Builds the live map: a cached IndexedDB snapshot when one is fresh, otherwise
 * a full TMDB sweep with progress reporting. Failed pages are tolerated.
 */
export async function buildRemoteDataset(apiKey: string, options: BuildOptions = {}): Promise<MapData> {
  if (!options.force) {
    const snapshot = await loadSnapshot();
    if (snapshot && Date.now() - snapshot.savedAt < SNAPSHOT_TTL) {
      options.onProgress?.(1, snapshot.nodes.length);
      return { nodes: snapshot.nodes, source: 'tmdb', label: snapshot.label };
    }
  }

  const tasks: Array<{ sweep: Sweep; page: number }> = [];
  for (const sweep of buildSweeps()) {
    for (let page = 1; page <= sweep.pages; page += 1) tasks.push({ sweep, page });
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
      let progress: number | null = null;
      try {
        const { results, totalPages } = await discoverSweepPage(
          apiKey,
          task.sweep.mediaType,
          task.sweep.params,
          task.page,
        );
        progress = totalPages;
        for (const result of results) {
          if (result.votes < 10) continue;
          const node = nodeFromSweep(result);
          if (!nodes.has(node.id)) nodes.set(node.id, node);
        }
      } catch (error) {
        if (error instanceof Error && /401/.test(error.message)) throw error;
        failures += 1;
      } finally {
        finished += 1;
        // Stop paging a sweep once TMDB reports fewer pages than requested.
        const availablePages = progress;
        if (availablePages !== null && availablePages < task.sweep.pages) {
          for (let i = queue.length - 1; i >= 0; i -= 1) {
            const entry = queue[i];
            if (entry.sweep === task.sweep && entry.page > availablePages) queue.splice(i, 1);
          }
        }
        options.onProgress?.(Math.min(1, finished / total), nodes.size);
      }
    }
  };

  await Promise.all(Array.from({ length: 8 }, () => worker()));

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

  await tagUniverseMembers(apiKey, nodes);

  const list = [...nodes.values()];
  assignPositions(list);
  const label = `${list.length.toLocaleString()} titles · live TMDB`;
  void saveSnapshot({ savedAt: Date.now(), label, nodes: list });

  return { nodes: list, source: 'tmdb', label };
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
