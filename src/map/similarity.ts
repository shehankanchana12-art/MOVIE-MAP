import { GENRE_BY_KEY } from '../data/genres';
import { languageLabel } from '../data/locales';
import { UNIVERSE_BY_ID } from '../data/universes';
import type { SimilarityLink, TitleNode } from '../types';

function sharedGenres(a: TitleNode, b: TitleNode): string[] {
  return a.genres.filter((genre) => b.genres.includes(genre)).map((genre) => GENRE_BY_KEY[genre]?.name ?? genre);
}

function sharedKeywords(a: TitleNode, b: TitleNode): string[] {
  const set = new Set(b.keywords.map((keyword) => keyword.toLowerCase()));
  return a.keywords.filter((keyword) => set.has(keyword.toLowerCase()));
}

function eraLabel(year: number): string {
  if (!year) return 'unknown era';
  const decade = Math.floor(year / 10) * 10;
  return `${decade}s`;
}

/** Raw affinity score plus the human-readable reasons behind it. */
export function scorePair(focus: TitleNode, candidate: TitleNode): SimilarityLink | null {
  if (focus.id === candidate.id) return null;

  const genres = sharedGenres(focus, candidate);
  const keywords = sharedKeywords(focus, candidate);
  const sameUniverse = Boolean(focus.universeId && focus.universeId === candidate.universeId);
  const sameDirector = Boolean(focus.director && candidate.director && focus.director === candidate.director);
  const sameLanguage = Boolean(focus.language && focus.language === candidate.language);
  const sameCountry = Boolean(focus.country && focus.country === candidate.country);
  const yearGap = focus.year && candidate.year ? Math.abs(focus.year - candidate.year) : 99;
  const ratingGap = Math.abs((focus.rating || 0) - (candidate.rating || 0));

  let raw = 0;
  raw += genres.length * 3.1;
  raw += Math.min(keywords.length, 4) * 1.7;
  if (sameUniverse) raw += 9.5;
  if (sameDirector) raw += 4.2;
  if (sameLanguage) raw += 0.9;
  if (sameCountry) raw += 0.6;
  if (yearGap <= 2) raw += 1.5;
  else if (yearGap <= 6) raw += 1;
  else if (yearGap <= 15) raw += 0.4;
  if (ratingGap <= 0.4) raw += 0.9;
  else if (ratingGap <= 1.2) raw += 0.3;

  if (raw < 5.4) return null;

  const reasons: string[] = [];
  if (genres.length > 0) reasons.push(genres.slice(0, 2).join(' + '));
  if (keywords.length > 0) reasons.push(`“${keywords[0]}” theme`);
  if (sameUniverse) reasons.push(UNIVERSE_BY_ID[focus.universeId ?? '']?.short ?? 'Shared universe');
  if (sameDirector) reasons.push(`Directed by ${candidate.director}`);
  if (!sameLanguage && genres.length > 0) reasons.push(`${languageLabel(candidate.language)} title`);
  else if (sameLanguage && candidate.language !== 'en') reasons.push(`Same language · ${languageLabel(candidate.language)}`);
  if (yearGap <= 6) reasons.push(`Both ${eraLabel(candidate.year)}`);
  if (reasons.length === 0) reasons.push('Similar audience rating');

  const score = Math.max(24, Math.min(99, Math.round(26 + raw * 4.4)));
  return { node: candidate, score, reasons: reasons.slice(0, 3) };
}

/**
 * Selects similar titles across all continents and languages: the best match
 * per genre cluster first, then the strongest remaining candidates.
 */
export function computeSimilarLinks(
  nodes: TitleNode[],
  focus: TitleNode,
  limit = 14,
): SimilarityLink[] {
  const scored: SimilarityLink[] = [];
  for (const node of nodes) {
    const link = scorePair(focus, node);
    if (link) scored.push(link);
  }
  // Curated titles carry richer keywords, so they rank slightly above the
  // illustrative sample layer when scores are otherwise close.
  const ranked = scored
    .map((link) => ({ link, rank: link.score + (link.node.isSample ? 0 : 5) }))
    .sort((a, b) => b.rank - a.rank)
    .map((entry) => entry.link);

  const picks: SimilarityLink[] = [];
  const perCluster = new Map<string, number>();
  const usedLanguages = new Set<string>();

  // Pass 1: one strong match per continent, preferring languages not yet used.
  for (const link of ranked) {
    if (picks.length >= limit) break;
    const cluster = link.node.cluster;
    if (perCluster.get(cluster)) continue;
    if (usedLanguages.has(link.node.language) && picks.length > 6) continue;
    picks.push(link);
    perCluster.set(cluster, 1);
    usedLanguages.add(link.node.language);
  }

  // Pass 2: fill the rest, capping two per continent.
  for (const link of ranked) {
    if (picks.length >= limit) break;
    if (picks.some((pick) => pick.node.id === link.node.id)) continue;
    const count = perCluster.get(link.node.cluster) ?? 0;
    if (count >= 2) continue;
    picks.push(link);
    perCluster.set(link.node.cluster, count + 1);
  }

  return picks.sort((a, b) => b.score - a.score);
}

/** Member nodes of the active universes (for highlighting + connecting lines). */
export function universeMembers(nodes: TitleNode[], universeIds: string[]): TitleNode[] {
  if (universeIds.length === 0) return [];
  return nodes.filter((node) => node.universeId && universeIds.includes(node.universeId));
}
