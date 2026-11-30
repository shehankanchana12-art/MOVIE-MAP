import { cached, cachedVolatile, TTL } from './cache';
import type { MediaType } from '../types';

export const TMDB_BASE = 'https://api.themoviedb.org/3';
export const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/';

export function posterUrl(path: string | undefined, size = 'w500'): string | undefined {
  return path ? `${TMDB_IMAGE_BASE}${size}${path}` : undefined;
}

export function backdropUrl(path: string | undefined, size = 'w1280'): string | undefined {
  return path ? `${TMDB_IMAGE_BASE}${size}${path}` : undefined;
}

export class TmdbError extends Error {
  status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = 'TmdbError';
    this.status = status;
  }
}

/** Normalised summary used to build map nodes from any TMDB list endpoint. */
export interface RemoteTitle {
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  originalTitle: string;
  year: number;
  genreIds: number[];
  language: string;
  country?: string;
  overview: string;
  rating: number;
  votes: number;
  popularity: number;
  posterPath?: string;
  backdropPath?: string;
}

export interface RemoteDetail {
  node: RemoteTitle;
  runtime?: number;
  seasons?: number;
  episodes?: number;
  director?: string;
  cast: string[];
  keywords: string[];
  studios: string[];
  imdbId?: string;
  status?: string;
  tagline?: string;
  similar: RemoteTitle[];
}

interface TmdbListResult {
  id: number;
  genre_ids?: number[];
  original_language?: string;
  origin_country?: string[];
  overview?: string;
  vote_average?: number;
  vote_count?: number;
  popularity?: number;
  poster_path?: string | null;
  backdrop_path?: string | null;
  adult?: boolean;
  title?: string;
  original_title?: string;
  release_date?: string;
  name?: string;
  original_name?: string;
  first_air_date?: string;
}

interface TmdbListResponse {
  page: number;
  results: TmdbListResult[];
  total_pages: number;
}

interface TmdbDetailResponse extends TmdbListResult {
  runtime?: number;
  number_of_seasons?: number;
  number_of_episodes?: number;
  imdb_id?: string;
  tagline?: string;
  status?: string;
  production_companies?: Array<{ name: string }>;
  created_by?: Array<{ name: string }>;
  episode_run_time?: number[];
  credits?: {
    cast?: Array<{ name: string }>;
    crew?: Array<{ job?: string; name: string }>;
  };
  keywords?: {
    keywords?: Array<{ name: string }>;
    results?: Array<{ name: string }>;
  };
  external_ids?: { imdb_id?: string | null };
  similar?: { results?: TmdbListResult[] };
  recommendations?: { results?: TmdbListResult[] };
}

/* ------------------------------------------------------------------ */
/* Rate-limited fetch                                                   */
/* ------------------------------------------------------------------ */

let gate: Promise<void> = Promise.resolve();
let lastCallAt = 0;
const MIN_GAP_MS = 32;

function schedule<T>(task: () => Promise<T>): Promise<T> {
  const run = gate.then(async () => {
    const waitFor = Math.max(0, MIN_GAP_MS - (Date.now() - lastCallAt));
    if (waitFor > 0) await new Promise((resolve) => setTimeout(resolve, waitFor));
    lastCallAt = Date.now();
    return task();
  });
  gate = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function request<T>(apiKey: string, path: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  if (!apiKey.trim()) throw new TmdbError('A TMDB API key is required for live data.', 401);

  const url = new URL(`${TMDB_BASE}${path}`);
  url.searchParams.set('api_key', apiKey.trim());
  url.searchParams.set('language', 'en-US');
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') url.searchParams.set(key, String(value));
  }

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await schedule(() =>
        fetch(url.toString(), { headers: { Accept: 'application/json' } }),
      );
      if (response.status === 429) {
        const retryAfter = Number(response.headers.get('retry-after') ?? '1');
        await sleep(Math.min(8000, (Number.isFinite(retryAfter) ? retryAfter : 1) * 1000 + 250));
        continue;
      }
      if (response.status === 401) {
        throw new TmdbError('TMDB rejected this API key (401).', 401);
      }
      if (!response.ok) {
        throw new TmdbError(`TMDB request failed (${response.status}).`, response.status);
      }
      return (await response.json()) as T;
    } catch (error) {
      lastError = error;
      if (error instanceof TmdbError && error.status === 401) throw error;
      await sleep(300 * (attempt + 1));
    }
  }
  if (lastError instanceof TmdbError) throw lastError;
  throw new TmdbError('Could not reach TMDB. Check your connection and key.', 0);
}

/* ------------------------------------------------------------------ */
/* Mappers                                                              */
/* ------------------------------------------------------------------ */

function yearFrom(date: string | undefined): number {
  if (!date) return 0;
  const year = Number(date.slice(0, 4));
  return Number.isFinite(year) ? year : 0;
}

function mapSummary(raw: TmdbListResult, mediaType: MediaType): RemoteTitle {
  const isTv = mediaType === 'tv';
  return {
    tmdbId: raw.id,
    mediaType,
    title: (isTv ? raw.name : raw.title) ?? 'Untitled',
    originalTitle: (isTv ? raw.original_name : raw.original_title) ?? (isTv ? raw.name : raw.title) ?? 'Untitled',
    year: yearFrom(isTv ? raw.first_air_date : raw.release_date),
    genreIds: raw.genre_ids ?? [],
    language: raw.original_language ?? 'en',
    country: raw.origin_country?.[0],
    overview: raw.overview ?? '',
    rating: Math.round((raw.vote_average ?? 0) * 10) / 10,
    votes: raw.vote_count ?? 0,
    popularity: raw.popularity ?? 0,
    posterPath: raw.poster_path ?? undefined,
    backdropPath: raw.backdrop_path ?? undefined,
  };
}

function detailToRemote(raw: TmdbDetailResponse, mediaType: MediaType): RemoteDetail {
  const cast = (raw.credits?.cast ?? []).slice(0, 8).map((member) => member.name);
  const seenSimilar = new Set<number>();
  const similar: RemoteTitle[] = [];
  for (const item of [...(raw.recommendations?.results ?? []), ...(raw.similar?.results ?? [])]) {
    if (seenSimilar.has(item.id)) continue;
    seenSimilar.add(item.id);
    similar.push(mapSummary(item, mediaType));
    if (similar.length >= 16) break;
  }
  const crewDirector = raw.credits?.crew?.find((member) => member.job === 'Director')?.name;
  const keywordsSource = raw.keywords?.keywords ?? raw.keywords?.results ?? [];
  const runtime = raw.runtime ?? raw.episode_run_time?.[0];
  return {
    node: mapSummary(raw, mediaType),
    runtime: runtime || undefined,
    seasons: raw.number_of_seasons,
    episodes: raw.number_of_episodes,
    director: crewDirector ?? raw.created_by?.map((person) => person.name).join(', '),
    cast,
    keywords: keywordsSource.map((keyword) => keyword.name).slice(0, 14),
    studios: (raw.production_companies ?? []).map((company) => company.name).slice(0, 5),
    imdbId: raw.imdb_id ?? raw.external_ids?.imdb_id ?? undefined,
    status: raw.status,
    tagline: raw.tagline,
    similar,
  };
}

/* ------------------------------------------------------------------ */
/* Public API                                                           */
/* ------------------------------------------------------------------ */

export async function testKey(apiKey: string): Promise<boolean> {
  const result = await request<{ images?: unknown }>(apiKey, '/configuration');
  return Boolean(result.images);
}

export function searchMulti(apiKey: string, query: string): Promise<RemoteTitle[]> {
  const normalized = query.trim();
  if (normalized.length < 2) return Promise.resolve([]);
  return cached(`search:${normalized.toLowerCase()}`, TTL.medium, async () => {
    const params = { query: normalized, include_adult: 'false', page: 1 };
    const empty: TmdbListResponse = { page: 1, results: [], total_pages: 0 };
    const [movies, shows] = await Promise.all([
      request<TmdbListResponse>(apiKey, '/search/movie', params).catch(() => empty),
      request<TmdbListResponse>(apiKey, '/search/tv', params).catch(() => empty),
    ]);
    const merged = [
      ...(movies.results ?? []).map((item) => mapSummary(item, 'movie')),
      ...(shows.results ?? []).map((item) => mapSummary(item, 'tv')),
    ];
    const seen = new Set<string>();
    return merged
      .filter((item) => item.votes > 0)
      .sort((a, b) => b.popularity - a.popularity)
      .filter((item) => {
        const key = `${item.mediaType}-${item.tmdbId}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 12);
  });
}

export function searchCompanies(apiKey: string, query: string): Promise<Array<{ id: number; name: string; logoPath?: string; originCountry?: string }>> {
  const normalized = query.trim();
  if (normalized.length < 2) return Promise.resolve([]);
  return cached(`companies:${normalized.toLowerCase()}`, TTL.long, async () => {
    const data = await request<{ results: Array<{ id: number; name: string; logo_path?: string | null; origin_country?: string }> }>(
      apiKey,
      '/search/company',
      { query: normalized, page: 1 },
    );
    return data.results.slice(0, 8).map((company) => ({
      id: company.id,
      name: company.name,
      logoPath: company.logo_path ?? undefined,
      originCountry: company.origin_country,
    }));
  });
}

export function searchCollections(apiKey: string, query: string): Promise<Array<{ id: number; name: string }>> {
  const normalized = query.trim();
  if (normalized.length < 2) return Promise.resolve([]);
  return cached(`collections:${normalized.toLowerCase()}`, TTL.long, async () => {
    const data = await request<{ results: Array<{ id: number; name: string }> }>(apiKey, '/search/collection', {
      query: normalized,
      page: 1,
    });
    return data.results.slice(0, 6).map((collection) => ({ id: collection.id, name: collection.name }));
  });
}

export function discoverByGenre(
  apiKey: string,
  mediaType: MediaType,
  genreId: number,
  page: number,
): Promise<RemoteTitle[]> {
  return cached(`discover:${mediaType}:${genreId}:${page}`, TTL.medium, async () => {
    const path = mediaType === 'movie' ? '/discover/movie' : '/discover/tv';
    const params: Record<string, string | number> = {
      with_genres: genreId,
      sort_by: 'popularity.desc',
      page,
      include_adult: 'false',
      'vote_count.gte': mediaType === 'movie' ? 120 : 40,
    };
    const data = await request<TmdbListResponse>(apiKey, path, params);
    return data.results.map((item) => mapSummary(item, mediaType));
  });
}

/**
 * One page of a bulk discover sweep, kept in memory only (see cachedVolatile).
 * Returns `totalPages` so a sweep can stop early on sparse filters.
 */
export function discoverSweepPage(
  apiKey: string,
  mediaType: MediaType,
  params: Record<string, string | number>,
  page: number,
): Promise<{ results: RemoteTitle[]; totalPages: number }> {
  const key = `sweep:${mediaType}:${JSON.stringify(params)}:${page}`;
  return cachedVolatile(key, async () => {
    const path = mediaType === 'movie' ? '/discover/movie' : '/discover/tv';
    const data = await request<TmdbListResponse>(apiKey, path, {
      ...params,
      page,
      include_adult: 'false',
    });
    return {
      results: data.results.map((item) => mapSummary(item, mediaType)),
      totalPages: data.total_pages ?? 0,
    };
  });
}

export function discoverByCompany(
  apiKey: string,
  mediaType: MediaType,
  companyId: number,
  page = 1,
): Promise<RemoteTitle[]> {
  return cached(`company:${mediaType}:${companyId}:${page}`, TTL.long, async () => {
    if (mediaType === 'movie') {
      // Dedicated company filmography endpoint.
      const data = await request<TmdbListResponse>(apiKey, `/company/${companyId}/movies`, { page });
      return data.results.map((item) => mapSummary(item, 'movie'));
    }
    const data = await request<TmdbListResponse>(apiKey, '/discover/tv', {
      with_companies: companyId,
      sort_by: 'popularity.desc',
      page,
      include_adult: 'false',
    });
    return data.results.map((item) => mapSummary(item, 'tv'));
  });
}

export function collectionItems(apiKey: string, collectionId: number): Promise<RemoteTitle[]> {
  return cached(`collection:${collectionId}`, TTL.long, async () => {
    const data = await request<{ parts: TmdbListResult[] }>(apiKey, `/collection/${collectionId}`);
    return (data.parts ?? []).map((part) => mapSummary(part, 'movie'));
  });
}

export function titleDetail(apiKey: string, mediaType: MediaType, tmdbId: number): Promise<RemoteDetail> {
  return cached(`detail:${mediaType}:${tmdbId}`, TTL.long, async () => {
    const data = await request<TmdbDetailResponse>(apiKey, `/${mediaType}/${tmdbId}`, {
      append_to_response: 'credits,keywords,external_ids,similar,recommendations',
    });
    return detailToRemote(data, mediaType);
  });
}

export function keywordTitles(apiKey: string, keywordId: number, page = 1): Promise<RemoteTitle[]> {
  return cached(`keyword:${keywordId}:${page}`, TTL.long, async () => {
    const data = await request<TmdbListResponse>(apiKey, `/keyword/${keywordId}/movies`, {
      include_adult: 'false',
      page,
    });
    return data.results.map((item) => mapSummary(item, 'movie'));
  });
}

/** Popular wall used as a fallback when discover calls fail. */
export function popularTitles(apiKey: string, mediaType: MediaType): Promise<RemoteTitle[]> {
  return cached(`popular:${mediaType}`, TTL.short, async () => {
    const data = await request<TmdbListResponse>(apiKey, `/trending/${mediaType}/week`, { page: 1 });
    return data.results.map((item) => mapSummary(item, mediaType));
  });
}
