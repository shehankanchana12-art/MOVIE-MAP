import type { GenreKey } from '../../types';

/** Compact seed format for the curated demo catalogue. */
export interface CuratedSeed {
  t: string;
  y: number;
  k?: 'tv';
  g: GenreKey[];
  l: string;
  c: string;
  r: number;
  ir?: number;
  d?: string;
  ca?: string[];
  kw?: string[];
  u?: string;
  st?: string[];
  o: string;
  rt?: number;
  se?: number;
  ep?: number;
  ot?: string;
  im?: string;
}
