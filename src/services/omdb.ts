import { cached, TTL } from './cache';

const OMDB_BASE = 'https://www.omdbapi.com/';

export interface OmdbEnrichment {
  imdbId?: string;
  imdbRating?: number;
  imdbVotes?: string;
  awards?: string;
  plot?: string;
  rated?: string;
  metascore?: string;
}

interface OmdbResponse {
  Response: 'True' | 'False';
  Error?: string;
  imdbID?: string;
  imdbRating?: string;
  imdbVotes?: string;
  Awards?: string;
  Plot?: string;
  Rated?: string;
  Metascore?: string;
}

/**
 * Optional OMDb lookup by IMDb id (preferred) or title. Errors are swallowed
 * because enrichment should never block the inspector.
 */
export async function enrichWithOmdb(
  apiKey: string,
  params: { imdbId?: string; title?: string; year?: number },
): Promise<OmdbEnrichment | null> {
  if (!apiKey.trim()) return null;
  const query = new URLSearchParams({ apikey: apiKey.trim() });
  if (params.imdbId) query.set('i', params.imdbId);
  else if (params.title) {
    query.set('t', params.title);
    if (params.year) query.set('y', String(params.year));
  } else return null;

  const cacheKey = `omdb:${params.imdbId ?? `${params.title}:${params.year ?? ''}`}`;
  try {
    return await cached(cacheKey, TTL.long, async () => {
      const response = await fetch(`${OMDB_BASE}?${query.toString()}`);
      if (!response.ok) return null;
      const data = (await response.json()) as OmdbResponse;
      if (data.Response !== 'True') return null;
      const rating = Number(data.imdbRating);
      return {
        imdbId: data.imdbID,
        imdbRating: Number.isFinite(rating) && rating > 0 ? rating : undefined,
        imdbVotes: data.imdbVotes,
        awards: data.Awards && data.Awards !== 'N/A' ? data.Awards : undefined,
        plot: data.Plot && data.Plot !== 'N/A' ? data.Plot : undefined,
        rated: data.Rated && data.Rated !== 'N/A' ? data.Rated : undefined,
        metascore: data.Metascore && data.Metascore !== 'N/A' ? data.Metascore : undefined,
      } satisfies OmdbEnrichment;
    });
  } catch {
    return null;
  }
}

export function imdbTitleUrl(imdbId: string | undefined): string | undefined {
  return imdbId ? `https://www.imdb.com/title/${imdbId}/` : undefined;
}
