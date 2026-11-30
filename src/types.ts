/** Core domain types for the CineVerse Atlas map. */

export type MediaType = 'movie' | 'tv';

export type GenreKey =
  | 'comedy'
  | 'action'
  | 'drama'
  | 'scifi'
  | 'thriller'
  | 'horror'
  | 'romance'
  | 'animation'
  | 'crime'
  | 'documentary'
  | 'martialarts'
  | 'mystery';

/** A single movie or TV series plotted on the map. */
export interface TitleNode {
  id: string;
  tmdbId?: number;
  imdbId?: string;
  mediaType: MediaType;
  title: string;
  originalTitle?: string;
  year: number;
  endYear?: number;
  genres: GenreKey[];
  genreNames: string[];
  language: string;
  country: string;
  rating: number;
  imdbRating?: number;
  votes?: number;
  overview: string;
  director?: string;
  cast: string[];
  runtime?: number;
  seasons?: number;
  episodes?: number;
  keywords: string[];
  universeId?: string;
  studios: string[];
  posterPath?: string;
  backdropPath?: string;
  cluster: GenreKey;
  /** World coordinates on the map plane. */
  x: number;
  y: number;
  popularity?: number;
  isSample: boolean;
}

export interface ClusterDef {
  key: GenreKey;
  name: string;
  color: string;
  blurb: string;
  x: number;
  y: number;
  radius: number;
  seed: number;
}

export interface SimilarityLink {
  node: TitleNode;
  score: number;
  reasons: string[];
}

export interface Filters {
  genres: GenreKey[];
  genreMode: 'or' | 'and';
  language: string;
  country: string;
}

export interface Settings {
  tmdbKey: string;
  omdbKey: string;
}

export type MediaMode = 'movies' | 'tv' | 'universes';

export interface MapData {
  nodes: TitleNode[];
  source: 'demo' | 'tmdb';
  label: string;
}

export interface Camera {
  x: number;
  y: number;
  scale: number;
}

export interface UniverseDef {
  id: string;
  name: string;
  short: string;
  color: string;
  description: string;
  kind: 'universe' | 'studio' | 'movement';
  companyId?: number;
  collectionId?: number;
  /** Extra TMDB collections that belong to the same universe. */
  collectionIds?: number[];
  /** Original language that defines the movement, e.g. Sinhala cinema. */
  language?: string;
}

export interface RemoteSearchResult {
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  year: number;
  overview: string;
  popularity: number;
  voteAverage: number;
  posterPath?: string;
  backdropPath?: string;
  language: string;
  genreIds: number[];
}

export interface CompanySearchResult {
  id: number;
  name: string;
  logoPath?: string;
  originCountry?: string;
}
