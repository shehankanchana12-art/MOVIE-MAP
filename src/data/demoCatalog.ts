import { CURATED_SEEDS, type CuratedSeed } from './curated';
import { GENRE_BY_KEY, pickCluster } from './genres';
import { assignPositions } from './layout';
import { hashString, mulberry32, pick, rangeInt } from '../utils/prng';
import type { GenreKey, MapData, TitleNode } from '../types';

const CLUSTER_SAMPLE_COUNTS: Record<GenreKey, number> = {
  drama: 520,
  action: 300,
  comedy: 280,
  thriller: 250,
  scifi: 250,
  horror: 230,
  crime: 210,
  romance: 190,
  animation: 170,
  martialarts: 130,
  mystery: 150,
  documentary: 130,
};

const TITLE_WORDS: Record<GenreKey, { a: string[]; b: string[] }> = {
  comedy: {
    a: ['Summer', 'Office', 'Wedding', 'Family', 'Weekend', 'Neighbour', 'Perfect', 'Terrible', 'Little', 'Lucky', 'Accidental', 'Royal', 'Holiday', 'Dinner', 'Sideways'],
    b: ['Disaster', 'Reunion', 'Proposal', 'Vacation', 'Wedding', 'Bakery', 'Roommates', 'Alibi', 'Getaway', 'Cousins', 'Road Trip', 'Bet', 'Curse', 'Plan'],
  },
  action: {
    a: ['Iron', 'Final', 'Last', 'Steel', 'Broken', 'Shadow', 'Midnight', 'Zero', 'Crimson', 'Thunder', 'Rogue', 'Blind', 'Cold', 'Hard'],
    b: ['Protocol', 'Strike', 'Run', 'Vengeance', 'Siege', 'Extraction', 'Hour', 'Target', 'Line', 'Unit', 'Fury', 'Stand', 'Zone'],
  },
  drama: {
    a: ['Quiet', 'Long', 'Borrowed', 'Small', 'Winter', 'Paper', 'Distant', 'Half-Light', 'Second', 'Bitter', 'Still', 'Open', 'Slow', 'Gentle'],
    b: ['Years', 'House', 'Letter', 'River', 'Morning', 'Promise', 'Silence', 'Season', 'Country', 'Room', 'Water', 'Field', 'Table', 'Orchard'],
  },
  scifi: {
    a: ['Orbital', 'Neon', 'Signal', 'Deep', 'Parallel', 'Echo', 'Solar', 'Cold', 'Terminal', 'Lucid', 'Outer', 'Static', 'Hollow', 'Binary'],
    b: ['Drift', 'Protocol', 'Horizon', 'Station', 'Machine', 'Expanse', 'Contact', 'Loop', 'Colony', 'Vector', 'Meridian', 'Cascade', 'Array'],
  },
  thriller: {
    a: ['Silent', 'Hollow', 'Cold', 'Twelve', 'Burning', 'Last', 'Hidden', 'Seventh', 'Narrow', 'Black', 'Patient', 'Closing', 'Fault'],
    b: ['Witness', 'Hours', 'Room', 'Passenger', 'Night', 'Signal', 'Alibi', 'Debt', 'Shift', 'Call', 'Evidence', 'Window', 'Arrangement'],
  },
  horror: {
    a: ['Hollow', 'Rotting', 'Weeping', 'Night', 'Red', 'Quiet', 'Bone', 'Ash', 'Screaming', 'Drowned', 'Pale', 'Thirteenth', 'Bitter'],
    b: ['House', 'Hymn', 'Harvest', 'Below', 'Door', 'Children', 'Chapel', 'Orchard', 'Choir', 'Sleep', 'Tenant', 'Well', 'Rite'],
  },
  romance: {
    a: ['Summer', 'Almost', 'Slow', 'Paris', 'One', 'Last', 'Little', 'First', 'Moonlit', 'Sunday', 'Warm', 'Nearly', 'Late'],
    b: ['Kiss', 'Letters', 'Summer', 'Goodbye', 'Wedding', 'Window', 'Train', 'Promise', 'Postcard', 'Year', 'Departure', 'Rain'],
  },
  animation: {
    a: ['Cloud', 'Tiny', 'Star', 'Little', 'Paper', 'Moon', 'Sky', 'Brave', 'Lantern', 'Wonder', 'Painted', 'Singing', 'Copper'],
    b: ['Kingdom', 'Robot', 'Adventure', 'Garden', 'Balloon', 'Island', 'Song', 'Workshop', 'Comet', 'Train', 'Forest', 'Fortress'],
  },
  crime: {
    a: ['Dead', 'Quiet', 'Last', 'Blue', 'Broken', 'Copper', 'Dirty', 'Sweet', 'King', 'Cold', 'Crooked', 'Long', 'Small'],
    b: ['Deal', 'Heist', 'Money', 'Job', 'Alibi', 'Wife', 'Detective', 'City', 'Hand', 'Corner', 'Favour', 'Ledger', 'Empire'],
  },
  documentary: {
    a: ['Inside', 'Beyond', 'Last', 'Hidden', 'Deep', 'Green', 'Broken', 'Living', 'Silent', 'Open', 'Unfinished', 'First'],
    b: ['Planet', 'Archive', 'Frontier', 'Sea', 'Forest', 'City', 'Truth', 'Season', 'Record', 'World', 'Machine', 'Decade'],
  },
  martialarts: {
    a: ['Iron', 'Silent', 'Dragon', 'Twin', 'Hidden', 'Fist', 'Red', 'Golden', 'Broken', 'Last', 'White', 'Fallen'],
    b: ['Fist', 'Temple', 'Blade', 'Master', 'Crane', 'Palm', 'Path', 'Mantis', 'Sword', 'Duel', 'Stance', 'Gate'],
  },
  mystery: {
    a: ['Missing', 'Seventh', 'Blue', 'Locked', 'Quiet', 'Glass', 'Last', 'Cold', 'Twelfth', 'Painted', 'Empty', 'Unlisted'],
    b: ['Key', 'Room', 'Case', 'Witness', 'Hour', 'Cipher', 'Door', 'Portrait', 'Guest', 'Letter', 'House', 'Testament'],
  },
};

const THEMES: Record<GenreKey, string[]> = {
  drama: ['family', 'grief', 'memory', 'class', 'homecoming', 'migration', 'faith', 'forgiveness'],
  comedy: ['misunderstanding', 'friendship', 'small town', 'wedding', 'rivalry', 'improvisation', 'neighbours'],
  action: ['heist', 'chase', 'revenge', 'mercenaries', 'escape', 'surveillance', 'rescue'],
  scifi: ['artificial intelligence', 'space travel', 'time', 'simulation', 'first contact', 'dystopia', 'memory'],
  thriller: ['conspiracy', 'surveillance', 'paranoia', 'deception', 'hostage', 'investigation'],
  horror: ['haunting', 'folklore', 'possession', 'grief', 'isolation', 'ritual', 'curse'],
  romance: ['long distance', 'second chance', 'timing', 'letters', 'summer', 'marriage', 'first love'],
  animation: ['found family', 'coming of age', 'magic', 'music', 'friendship', 'wonder'],
  crime: ['heist', 'corruption', 'family business', 'debt', 'loyalty', 'undercover', 'greed'],
  documentary: ['nature', 'archive', 'climate', 'craft', 'history', 'protest', 'science'],
  martialarts: ['discipline', 'revenge', 'school rivalry', 'honour', 'tournament', 'mentor'],
  mystery: ['cold case', 'cipher', 'small town', 'disappearance', 'alibi', 'locked room'],
};

const LANG_COUNTRY: Array<[string, string]> = [
  ['en', 'US'], ['en', 'US'], ['en', 'GB'], ['en', 'US'], ['en', 'GB'], ['en', 'AU'], ['en', 'CA'],
  ['ja', 'JP'], ['ko', 'KR'], ['hi', 'IN'], ['si', 'LK'], ['ta', 'IN'], ['ml', 'IN'], ['bn', 'BD'],
  ['es', 'ES'], ['es', 'MX'], ['es', 'AR'], ['fr', 'FR'], ['de', 'DE'], ['it', 'IT'], ['pt', 'BR'],
  ['zh', 'CN'], ['cn', 'HK'], ['th', 'TH'], ['id', 'ID'], ['tr', 'TR'], ['fa', 'IR'], ['ar', 'EG'],
  ['sv', 'SE'], ['da', 'DK'], ['no', 'NO'], ['fi', 'FI'], ['pl', 'PL'], ['ru', 'RU'], ['nl', 'NL'],
  ['he', 'IL'], ['vi', 'VN'], ['el', 'GR'], ['uk', 'UA'],
];

const FIRST_NAMES = ['Mara', 'Ilya', 'Noor', 'Tomas', 'Sena', 'Ravi', 'Jun', 'Elif', 'Owen', 'Lina', 'Kwame', 'Yuki', 'Ana', 'Dario', 'Mila', 'Farid', 'Esme', 'Kian', 'Rosa', 'Theo', 'Amara', 'Soren', 'Ishani', 'Pavel'];
const LAST_NAMES = ['Vance', 'Okoro', 'Lindqvist', 'Moreau', 'Sato', 'Haddad', 'Ferreira', 'Novak', 'Silva', 'Kaur', 'Bekker', 'Osei', 'Marchetti', 'Ibrahim', 'Vega', 'Nakamura', 'Adeyemi', 'Kovacs', 'Reyes', 'Duarte'];

const OPENERS = ['A quiet', 'A stubborn', 'An exhausted', 'A hopeful', 'A restless', 'A guarded', 'A brilliant', 'A broken'];
const ROLES = ['archivist', 'bus driver', 'surgeon', 'translator', 'cartographer', 'sound engineer', 'schoolteacher', 'detective', 'dancer', 'mechanic', 'biologist', 'novelist'];
const SETTINGS = ['a coastal town', 'a flooded city', 'a mountain village', 'a night-shift radio station', 'a half-finished housing estate', 'a border crossing', 'a family hotel', 'the last cinema on the street'];

function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function studiosFor(seed: CuratedSeed): string[] {
  if (seed.st && seed.st.length > 0) return seed.st;
  switch (seed.u) {
    case 'mcu':
      return ['Marvel Studios'];
    case 'dc':
      return ['DC Studios'];
    case 'starwars':
      return ['Lucasfilm'];
    case 'wizarding':
      return ['Warner Bros.'];
    case 'ghibli':
      return ['Studio Ghibli'];
    case 'pixar':
      return ['Pixar'];
    case 'a24':
      return ['A24'];
    default:
      return [seed.c === 'US' ? 'Independent' : 'Local production'];
  }
}

function fromCurated(seed: CuratedSeed, index: number): TitleNode {
  const genres = [...new Set(seed.g)];
  return {
    id: `demo-${slugify(seed.t)}-${seed.y}${seed.k === 'tv' ? '-tv' : ''}`,
    imdbId: seed.im,
    mediaType: seed.k === 'tv' ? 'tv' : 'movie',
    title: seed.t,
    originalTitle: seed.ot ?? seed.t,
    year: seed.y,
    endYear: seed.k === 'tv' && seed.se ? seed.y + seed.se - 1 : undefined,
    genres,
    genreNames: genres.map((key) => GENRE_BY_KEY[key]?.name ?? key),
    language: seed.l,
    country: seed.c,
    rating: seed.r,
    imdbRating: seed.ir,
    votes: 4000 + ((index * 7919) % 900000),
    overview: seed.o,
    director: seed.d,
    cast: seed.ca ?? [],
    runtime: seed.rt,
    seasons: seed.se,
    episodes: seed.ep,
    keywords: seed.kw ?? [],
    universeId: seed.u,
    studios: studiosFor(seed),
    cluster: pickCluster(genres),
    x: 0,
    y: 0,
    popularity: 30 + ((seed.r * 17 + index * 13) % 90),
    isSample: false,
  };
}

function buildSampleNode(cluster: GenreKey, rng: () => number, usedTitles: Set<string>, index: number): TitleNode {
  const words = TITLE_WORDS[cluster];
  let title = '';
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const a = pick(rng, words.a);
    const b = pick(rng, words.b);
    const pattern = Math.floor(rng() * 5);
    const candidate =
      pattern === 0
        ? `${a} ${b}`
        : pattern === 1
          ? `The ${a} ${b}`
          : pattern === 2
            ? `${a} of the ${b}`
            : pattern === 3
              ? `${b} and ${a}`
              : `A ${a} ${b}`;
    if (!usedTitles.has(candidate)) {
      title = candidate;
      break;
    }
  }
  if (!title) title = `${pick(rng, words.a)} ${pick(rng, words.b)} ${Math.floor(rng() * 90) + 10}`;
  usedTitles.add(title);

  const mediaType = rng() < 0.24 ? 'tv' : 'movie';
  const [language, country] = pick(rng, LANG_COUNTRY);
  const extraPool = (['drama', 'thriller', 'action', 'comedy', 'romance', 'mystery', 'crime'] as GenreKey[]).filter(
    (key) => key !== cluster,
  );
  const extraCount = rng() < 0.32 ? 2 : 1;
  const extras: GenreKey[] = [];
  while (extras.length < extraCount) {
    const candidate = pick(rng, extraPool);
    if (!extras.includes(candidate)) extras.push(candidate);
  }
  const genres: GenreKey[] = [cluster, ...extras.filter((key) => key !== cluster)];
  const rating = Math.round((4.4 + rng() * 4.4) * 10) / 10;
  const imdbRating = Math.min(9.4, Math.max(3.1, Math.round((rating + (rng() - 0.45) * 1.2) * 10) / 10));
  const year = rng() < 0.55 ? rangeInt(rng, 1995, 2025) : rangeInt(rng, 1950, 1994);
  const opener = pick(rng, OPENERS);
  const role = pick(rng, ROLES);
  const setting = pick(rng, SETTINGS);
  const themeA = pick(rng, THEMES[cluster]);
  const themeB = pick(rng, THEMES[extras[0] ?? 'drama']);
  const overview =
    `${opener} ${role} arrives in ${setting} with one obligation and no plan. ` +
    `What begins as a story about ${themeA} slowly turns into an argument about ${themeB}, told across ${mediaType === 'tv' ? 'a single season' : 'one long year'}.`;
  const keywordPool = [...THEMES[cluster], ...THEMES[extras[0] ?? 'drama'], 'slow burn', 'ensemble', 'character study'];
  const keywords: string[] = [];
  while (keywords.length < 3) {
    const candidate = pick(rng, keywordPool);
    if (!keywords.includes(candidate)) keywords.push(candidate);
  }
  const cast = [0, 1, 2].map(() => `${pick(rng, FIRST_NAMES)} ${pick(rng, LAST_NAMES)}`);
  const director = `${pick(rng, FIRST_NAMES)} ${pick(rng, LAST_NAMES)}`;

  return {
    id: `sample-${slugify(title)}-${year}-${index}`,
    mediaType,
    title,
    originalTitle: title,
    year,
    endYear: mediaType === 'tv' ? year + rangeInt(rng, 1, 4) : undefined,
    genres,
    genreNames: genres.map((key) => GENRE_BY_KEY[key]?.name ?? key),
    language,
    country,
    rating,
    imdbRating,
    votes: Math.floor(2000 + rng() * 400000),
    overview,
    director,
    cast,
    runtime: mediaType === 'tv' ? undefined : rangeInt(rng, 84, 168),
    seasons: mediaType === 'tv' ? rangeInt(rng, 1, 6) : undefined,
    episodes: mediaType === 'tv' ? rangeInt(rng, 6, 24) : undefined,
    keywords,
    studios: ['Sample catalog'],
    cluster,
    x: 0,
    y: 0,
    popularity: Math.floor(5 + rng() * 95),
    isSample: true,
  };
}

export function buildDemoDataset(): MapData {
  const nodes: TitleNode[] = CURATED_SEEDS.map(fromCurated);
  const usedTitles = new Set(nodes.map((node) => node.title.toLowerCase()));
  const rng = mulberry32(20261130);

  (Object.keys(CLUSTER_SAMPLE_COUNTS) as GenreKey[]).forEach((cluster, clusterIndex) => {
    const count = CLUSTER_SAMPLE_COUNTS[cluster];
    for (let i = 0; i < count; i += 1) {
      nodes.push(buildSampleNode(cluster, rng, usedTitles, clusterIndex * 10000 + i));
    }
  });

  assignPositions(nodes);

  return {
    nodes,
    source: 'demo',
    label: `${nodes.length.toLocaleString()} titles · demo catalog`,
  };
}

export function titleNodeForSample(
  title: string,
  year: number,
  genres: GenreKey[],
): TitleNode {
  const cluster = pickCluster(genres);
  const node = buildSampleNode(cluster, mulberry32(hashString(title)), new Set(), 0);
  node.title = title;
  node.originalTitle = title;
  node.year = year;
  node.isSample = true;
  return node;
}
