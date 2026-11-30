import type { ClusterDef, GenreKey, TitleNode } from '../types';

export interface GenreMeta {
  key: GenreKey;
  name: string;
  short: string;
  color: string;
  blurb: string;
  /** TMDB movie genre ids that belong to this continent. */
  movieIds: number[];
  /** TMDB TV genre ids that belong to this continent. */
  tvIds: number[];
}

export const GENRES: GenreMeta[] = [
  {
    key: 'comedy',
    name: 'Comedy',
    short: 'Comedy',
    color: '#FFC857',
    blurb: 'Warm, chaotic, human — the brightest continent on the map.',
    movieIds: [35],
    tvIds: [35],
  },
  {
    key: 'action',
    name: 'Action',
    short: 'Action',
    color: '#FF6B6B',
    blurb: 'Momentum, spectacle and the physics of consequence.',
    movieIds: [28, 12, 10752, 37],
    tvIds: [10759],
  },
  {
    key: 'drama',
    name: 'Drama',
    short: 'Drama',
    color: '#8B9DFF',
    blurb: 'The largest landmass — every life, every quiet catastrophe.',
    movieIds: [18, 10751],
    tvIds: [18],
  },
  {
    key: 'scifi',
    name: 'Sci-Fi & Fantasy',
    short: 'Sci-Fi',
    color: '#4CE0D2',
    blurb: 'Futures, galaxies and the rules of imagined worlds.',
    movieIds: [878, 14],
    tvIds: [10765],
  },
  {
    key: 'thriller',
    name: 'Thriller',
    short: 'Thriller',
    color: '#B388FF',
    blurb: 'Tension as a language: clocks, secrets, narrowing rooms.',
    movieIds: [53],
    tvIds: [],
  },
  {
    key: 'horror',
    name: 'Horror',
    short: 'Horror',
    color: '#FF4D8D',
    blurb: 'The dark edge of the map, where the lights go out.',
    movieIds: [27],
    tvIds: [],
  },
  {
    key: 'romance',
    name: 'Romance',
    short: 'Romance',
    color: '#FF9BC0',
    blurb: 'A soft archipelago of longing, timing and near misses.',
    movieIds: [10749],
    tvIds: [10766],
  },
  {
    key: 'animation',
    name: 'Animation',
    short: 'Animation',
    color: '#6EE7A8',
    blurb: 'Hand-drawn worlds, cel light and impossible colour.',
    movieIds: [16],
    tvIds: [10762],
  },
  {
    key: 'crime',
    name: 'Crime',
    short: 'Crime',
    color: '#FFA45B',
    blurb: 'Families, heists and the long shadow of the deal.',
    movieIds: [80],
    tvIds: [80],
  },
  {
    key: 'documentary',
    name: 'Documentary',
    short: 'Docs',
    color: '#9ADFA0',
    blurb: 'True coordinates: the world as evidence.',
    movieIds: [99],
    tvIds: [99, 10763, 10764],
  },
  {
    key: 'martialarts',
    name: 'Martial Arts',
    short: 'Martial Arts',
    color: '#FF7A45',
    blurb: 'Choreography as storytelling — bodies in perfect argument.',
    movieIds: [],
    tvIds: [],
  },
  {
    key: 'mystery',
    name: 'Mystery',
    short: 'Mystery',
    color: '#63B3ED',
    blurb: 'Cases, codes and the pleasure of the unsolved.',
    movieIds: [9648],
    tvIds: [9648],
  },
];

export const GENRE_BY_KEY: Record<GenreKey, GenreMeta> = GENRES.reduce(
  (acc, genre) => {
    acc[genre.key] = genre;
    return acc;
  },
  {} as Record<GenreKey, GenreMeta>,
);

export function genreName(key: GenreKey): string {
  return GENRE_BY_KEY[key]?.name ?? key;
}

/** Priority order used when deciding a node's home continent. */
const CLUSTER_PRIORITY: GenreKey[] = [
  'animation',
  'documentary',
  'martialarts',
  'horror',
  'scifi',
  'crime',
  'mystery',
  'thriller',
  'romance',
  'action',
  'comedy',
  'drama',
];

export function pickCluster(genres: GenreKey[]): GenreKey {
  for (const key of CLUSTER_PRIORITY) {
    if (genres.includes(key)) return key;
  }
  return 'drama';
}

/** The continent layout: hand-placed organic landmasses with soft radii. */
export const CLUSTERS: ClusterDef[] = [
  {
    key: 'action',
    name: 'Action',
    color: '#FF6B6B',
    blurb: 'Momentum, spectacle and the physics of consequence.',
    x: -60,
    y: -1880,
    radius: 700,
    seed: 11,
  },
  {
    key: 'scifi',
    name: 'Sci-Fi & Fantasy',
    color: '#4CE0D2',
    blurb: 'Futures, galaxies and the rules of imagined worlds.',
    x: 1420,
    y: -1620,
    radius: 660,
    seed: 27,
  },
  {
    key: 'comedy',
    name: 'Comedy',
    color: '#FFC857',
    blurb: 'Warm, chaotic, human — the brightest continent on the map.',
    x: -1880,
    y: -1180,
    radius: 610,
    seed: 41,
  },
  {
    key: 'horror',
    name: 'Horror',
    color: '#FF4D8D',
    blurb: 'The dark edge of the map, where the lights go out.',
    x: -2860,
    y: -60,
    radius: 610,
    seed: 58,
  },
  {
    key: 'thriller',
    name: 'Thriller',
    color: '#B388FF',
    blurb: 'Tension as a language: clocks, secrets, narrowing rooms.',
    x: 560,
    y: -580,
    radius: 660,
    seed: 73,
  },
  {
    key: 'drama',
    name: 'Drama',
    color: '#8B9DFF',
    blurb: 'The largest landmass — every life, every quiet catastrophe.',
    x: -920,
    y: 300,
    radius: 830,
    seed: 89,
  },
  {
    key: 'crime',
    name: 'Crime',
    color: '#FFA45B',
    blurb: 'Families, heists and the long shadow of the deal.',
    x: -1900,
    y: 980,
    radius: 600,
    seed: 103,
  },
  {
    key: 'romance',
    name: 'Romance',
    color: '#FF9BC0',
    blurb: 'A soft archipelago of longing, timing and near misses.',
    x: -760,
    y: 1620,
    radius: 560,
    seed: 121,
  },
  {
    key: 'martialarts',
    name: 'Martial Arts',
    color: '#FF7A45',
    blurb: 'Choreography as storytelling — bodies in perfect argument.',
    x: 470,
    y: 1480,
    radius: 550,
    seed: 137,
  },
  {
    key: 'animation',
    name: 'Animation',
    color: '#6EE7A8',
    blurb: 'Hand-drawn worlds, cel light and impossible colour.',
    x: 1840,
    y: 620,
    radius: 620,
    seed: 151,
  },
  {
    key: 'mystery',
    name: 'Mystery',
    color: '#63B3ED',
    blurb: 'Cases, codes and the pleasure of the unsolved.',
    x: 1290,
    y: 1780,
    radius: 510,
    seed: 167,
  },
  {
    key: 'documentary',
    name: 'Documentary',
    color: '#9ADFA0',
    blurb: 'True coordinates: the world as evidence.',
    x: 2530,
    y: 1560,
    radius: 470,
    seed: 181,
  },
];

export const CLUSTER_BY_KEY = CLUSTERS.reduce(
  (acc, cluster) => {
    acc[cluster.key] = cluster;
    return acc;
  },
  {} as Record<GenreKey, ClusterDef>,
);

export const GENRE_CHIP_LABELS = GENRES.map((genre) => ({
  key: genre.key,
  label: genre.name,
  color: genre.color,
}));

/** TMDB genre ids → our continents. */
export function genresFromTmdbIds(movieIds: number[], tvIds: number[] = []): {
  genres: GenreKey[];
  names: string[];
} {
  const keys = new Set<GenreKey>();
  const names = new Set<string>();
  for (const genre of GENRES) {
    const movieHit = genre.movieIds.some((id) => movieIds.includes(id));
    const tvHit = genre.tvIds.some((id) => tvIds.includes(id));
    if (movieHit || tvHit) {
      keys.add(genre.key);
      names.add(genre.name);
    }
  }
  if (keys.size === 0) {
    keys.add('drama');
    names.add('Drama');
  }
  return { genres: [...keys], names: [...names] };
}

/** Build a synthetic node (used for live search results that are not indexed). */
export function clusterForNode(node: Pick<TitleNode, 'genres' | 'cluster'>): ClusterDef {
  return CLUSTER_BY_KEY[node.cluster] ?? CLUSTER_BY_KEY[pickCluster(node.genres)];
}
