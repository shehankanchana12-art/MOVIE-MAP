import { GENRES, genresFromTmdbIds, pickCluster } from '../data/genres';
import { assignPositions, placeNode } from '../data/layout';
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
  /** Whatever is already cached, handed over before the crawl resumes. */
  onSeed?: (nodes: TitleNode[], label: string) => void;
  /** A live slice of the catalogue, so the map draws while pages arrive. */
  onPartial?: (nodes: TitleNode[], fraction: number, count: number) => void;
  /** Ignore any saved snapshot and crawl TMDB again. */
  force?: boolean;
}

const SNAPSHOT_TTL = 1000 * 60 * 60 * 24;
/** How often the growing catalogue is painted onto the map. */
const FLUSH_MS = 900;
/** How often a half-finished crawl is written to IndexedDB. */
const CHECKPOINT_MS = 12000;
const CHECKPOINT_MIN_NEW = 800;

interface Sweep {
  id: string;
  mediaType: 'movie' | 'tv';
  params: Record<string, string | number>;
  pages: number;
  /** Lower tiers crawl first, so the famous canon streams in immediately. */
  tier: number;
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
  const add = (mediaType: Sweep['mediaType'], params: Sweep['params'], pages: number, tier: number) => {
    sweeps.push({ id: `${mediaType}:${JSON.stringify(params)}`, mediaType, params, pages, tier });
  };

  // Tier 0-1: the widely known canon, first for films and series alike so the
  // map is recognisable seconds after the first pages land.
  for (const mediaType of ['movie', 'tv'] as const) {
    add(mediaType, { sort_by: 'vote_count.desc', 'vote_count.gte': 200 }, 60, 0);
  }
  for (const mediaType of ['movie', 'tv'] as const) {
    add(mediaType, { sort_by: 'popularity.desc', 'vote_count.gte': 20 }, 50, 1);
  }

  // Tier 2-3: per-genre breadth, then every year since 1940, so each continent
  // fills out and older / niche titles still make it onto the map.
  for (const mediaType of ['movie', 'tv'] as const) {
    for (const genre of GENRES) {
      const genreId = mediaType === 'movie' ? genre.movieIds[0] : genre.tvIds[0];
      if (!genreId) continue;
      add(mediaType, { with_genres: genreId, sort_by: 'vote_count.desc', 'vote_count.gte': 50 }, 8, 2);
    }
  }
  for (const mediaType of ['movie', 'tv'] as const) {
    const yearKey = mediaType === 'movie' ? 'primary_release_year' : 'first_air_date_year';
    // Movies are far denser than series, so they get the deeper yearly sweep.
    const yearPages = mediaType === 'movie' ? 20 : 14;
    for (let year = 1940; year <= currentYear; year += 1) {
      add(mediaType, { [yearKey]: year, sort_by: 'vote_count.desc', 'vote_count.gte': 20 }, yearPages, 3);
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
 * Builds the live map from a cached snapshot when one is fresh, otherwise from
 * a TMDB sweep that is painted onto the map page by page and checkpointed to
 * IndexedDB, so a reload continues where the previous visit stopped.
 * Failed pages are tolerated.
 */
export async function buildRemoteDataset(apiKey: string, options: BuildOptions = {}): Promise<MapData> {
  const cached = options.force ? null : await loadSnapshot();
  const cachedIsComplete = Boolean(cached && !cached.partial);
  if (cached && cachedIsComplete && Date.now() - cached.savedAt < SNAPSHOT_TTL) {
    options.onProgress?.(1, cached.nodes.length);
    return { nodes: cached.nodes, source: 'tmdb', label: cached.label };
  }

  const nodes = new Map<string, TitleNode>();
  const doneSweepIds = new Set<string>();
  if (cached) {
    // Anything on the device is shown straight away; a half-finished crawl is
    // resumed (its finished sweeps are skipped), a stale one is refreshed.
    options.onSeed?.(cached.nodes, cached.label);
    for (const node of cached.nodes) nodes.set(node.id, node);
    if (cached.partial) {
      for (const id of cached.doneSweepIds ?? []) doneSweepIds.add(id);
    }
  }

  const sweeps = buildSweeps().sort((a, b) => a.tier - b.tier);
  const tasks: Array<{ sweep: Sweep; page: number }> = [];
  for (const sweep of sweeps) {
    if (doneSweepIds.has(sweep.id)) continue;
    for (let page = 1; page <= sweep.pages; page += 1) tasks.push({ sweep, page });
  }

  const remaining = new Map<string, number>();
  for (const task of tasks) remaining.set(task.sweep.id, (remaining.get(task.sweep.id) ?? 0) + 1);

  let finished = 0;
  let failures = 0;
  const queue = tasks.slice();
  const total = Math.max(tasks.length, 1);
  let lastFlushAt = 0;
  let flushDone = false;
  let lastCheckpointAt = Date.now();
  let lastCheckpointCount = nodes.size;
  let partial: TitleNode[] = [...nodes.values()];

  /**
   * Repaints the map with the titles indexed so far. Nodes are placed as they
   * arrive, so a flush only copies the list: no reshuffling mid-crawl and no
   * repeated full layout passes. The organic spiral is laid out once at the end.
   */
  const flush = (force: boolean) => {
    const now = Date.now();
    if (force) {
      if (flushDone) return;
      flushDone = true;
    } else if (now - lastFlushAt < FLUSH_MS) {
      return;
    }
    lastFlushAt = now;
    partial = [...nodes.values()];
    const fraction = Math.min(1, finished / total);
    options.onPartial?.(partial, fraction, partial.length);
  };

  /** Keeps a half-finished crawl, so the next visit starts closer to done. */
  const checkpoint = () => {
    const now = Date.now();
    if (now - lastCheckpointAt < CHECKPOINT_MS) return;
    if (nodes.size - lastCheckpointCount < CHECKPOINT_MIN_NEW) return;
    lastCheckpointAt = now;
    lastCheckpointCount = nodes.size;
    // Record finished sweeps first, then lay out the titles: a sweep saved as
    // done is always backed by its titles (re-crawling one is merely slow).
    const done = [...doneSweepIds];
    partial = [...nodes.values()];
    const label = `${nodes.size.toLocaleString()} titles · live TMDB`;
    void saveSnapshot({
      savedAt: now,
      label,
      nodes: partial,
      partial: true,
      doneSweepIds: done,
    });
  };

  const worker = async () => {
    for (;;) {
      const task = queue.shift();
      if (!task) {
        flush(true);
        return;
      }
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
          if (!nodes.has(node.id)) {
            placeNode(node);
            nodes.set(node.id, node);
          }
        }
      } catch (error) {
        if (error instanceof Error && /401/.test(error.message)) throw error;
        failures += 1;
      } finally {
        finished += 1;
        remaining.set(task.sweep.id, (remaining.get(task.sweep.id) ?? 1) - 1);
        // Stop paging a sweep once TMDB reports fewer pages than requested.
        const availablePages = progress;
        if (availablePages !== null && availablePages < task.sweep.pages) {
          for (let i = queue.length - 1; i >= 0; i -= 1) {
            const entry = queue[i];
            if (entry.sweep === task.sweep && entry.page > availablePages) {
              queue.splice(i, 1);
              remaining.set(task.sweep.id, (remaining.get(task.sweep.id) ?? 1) - 1);
            }
          }
        }
        if ((remaining.get(task.sweep.id) ?? 0) <= 0) doneSweepIds.add(task.sweep.id);
        options.onProgress?.(Math.min(1, finished / total), nodes.size);
        flush(false);
        checkpoint();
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
  await saveSnapshot({ savedAt: Date.now(), label, nodes: list });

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
