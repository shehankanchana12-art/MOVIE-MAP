import type { UniverseDef } from '../types';

export const UNIVERSES: UniverseDef[] = [
  {
    id: 'mcu',
    name: 'Marvel Cinematic Universe',
    short: 'MCU',
    color: '#E23636',
    companyId: 420,
    kind: 'universe',
    description: 'Earth-616 heroes, Infinity Stones and the multiverse saga.',
  },
  {
    id: 'dc',
    name: 'DC Universe',
    short: 'DC',
    color: '#3B82F6',
    companyId: 9993,
    kind: 'universe',
    description: 'Gotham, Metropolis and the Justice League pantheon.',
  },
  {
    id: 'starwars',
    name: 'Star Wars',
    short: 'Star Wars',
    color: '#FFD166',
    companyId: 1,
    kind: 'universe',
    description: 'A galaxy far, far away — Jedi, Sith and the Force.',
  },
  {
    id: 'wizarding',
    name: 'Wizarding World',
    short: 'Wizarding World',
    color: '#C9A227',
    companyId: 437,
    collectionId: 1241,
    kind: 'universe',
    description: 'Hogwarts, wand lore and the darker branches of magic.',
  },
  {
    id: 'ghibli',
    name: 'Studio Ghibli',
    short: 'Ghibli',
    color: '#43AA8B',
    companyId: 10342,
    kind: 'studio',
    description: 'Hand-painted wonder, wind, food and quiet courage.',
  },
  {
    id: 'pixar',
    name: 'Pixar Animation Studios',
    short: 'Pixar',
    color: '#4CC9F0',
    companyId: 3,
    kind: 'studio',
    description: 'Computational warmth — toys, feelings and the sea.',
  },
  {
    id: 'a24',
    name: 'A24',
    short: 'A24',
    color: '#A78BFA',
    companyId: 41077,
    kind: 'studio',
    description: 'The taste-making indie label of the 2010s and 2020s.',
  },
  {
    id: 'middleearth',
    name: 'Middle-earth',
    short: 'Middle-earth',
    color: '#9DBF7A',
    kind: 'universe',
    // The Lord of the Rings and The Hobbit collections.
    collectionIds: [119, 121938],
    description: 'Tolkien’s ages of Arda: hobbits, rings and ruin.',
  },
  {
    id: 'sinhala-new-wave',
    name: 'Sinhala New Wave',
    short: 'Sinhala New Wave',
    color: '#F5B971',
    kind: 'movement',
    language: 'si',
    description: 'Contemporary Sri Lankan cinema — quiet, political, precise.',
  },
];

export const UNIVERSE_BY_ID: Record<string, UniverseDef> = UNIVERSES.reduce(
  (acc, universe) => {
    acc[universe.id] = universe;
    return acc;
  },
  {} as Record<string, UniverseDef>,
);

export function universeName(id: string | undefined): string | undefined {
  if (!id) return undefined;
  return UNIVERSE_BY_ID[id]?.name;
}
