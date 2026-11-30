import type { CuratedSeed } from './types';
import { ACTION_SCIFI } from './actionScifi';
import { DRAMA_COMEDY } from './dramaComedy';
import { DARK_AND_ROMANCE } from './darkAndRomance';
import { ANIMATION_DOCS } from './animationDocs';
import { MARTIAL_MYSTERY } from './martialMystery';

/** All curated, human-readable demo titles. */
export const CURATED_SEEDS: CuratedSeed[] = [
  ...ACTION_SCIFI,
  ...DRAMA_COMEDY,
  ...DARK_AND_ROMANCE,
  ...ANIMATION_DOCS,
  ...MARTIAL_MYSTERY,
];

export type { CuratedSeed } from './types';
