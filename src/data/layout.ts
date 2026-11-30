import { CLUSTERS, CLUSTER_BY_KEY } from './genres';
import { hashString, mulberry32 } from '../utils/prng';
import type { ClusterDef, TitleNode } from '../types';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
export const MAP_PADDING = 380;

/** Soft polar radius for an organic "continent" silhouette. */
export function blobRadius(cluster: ClusterDef, angle: number): number {
  const seed = cluster.seed;
  return (
    cluster.radius *
    (0.84 +
      0.12 * Math.sin(angle * 3 + seed) +
      0.07 * Math.sin(angle * 5 - seed * 1.7) +
      0.045 * Math.sin(angle * 8 + seed * 2.3))
  );
}

function hashSort(a: TitleNode, b: TitleNode): number {
  return hashString(a.id) - hashString(b.id);
}

/**
 * Places every node inside its home continent using a golden-angle spiral with
 * organic radial noise, plus a short pull toward a secondary genre's continent
 * so domains bleed into one another like real embedding clusters.
 */
export function assignPositions(nodes: TitleNode[]): void {
  const byCluster = new Map<string, TitleNode[]>();
  for (const node of nodes) {
    const list = byCluster.get(node.cluster);
    if (list) list.push(node);
    else byCluster.set(node.cluster, [node]);
  }

  for (const cluster of CLUSTERS) {
    const list = byCluster.get(cluster.key) ?? [];
    list.sort(hashSort);
    const total = Math.max(list.length, 1);
    const rng = mulberry32(cluster.seed * 7919 + 17);

    list.forEach((node, index) => {
      const angle = index * GOLDEN_ANGLE + rng() * 0.9;
      const t = (index + 0.6) / total;
      const radial = 0.08 + Math.sqrt(t) * 0.86;
      const edge = blobRadius(cluster, angle);
      let x = cluster.x + Math.cos(angle) * edge * radial;
      let y = cluster.y + Math.sin(angle) * edge * radial * 0.94;

      const secondary = node.genres.find((genre) => genre !== cluster.key);
      if (secondary && CLUSTER_BY_KEY[secondary]) {
        const target = CLUSTER_BY_KEY[secondary];
        const pull = secondary === 'drama' || secondary === 'action' ? 0.07 : 0.1;
        x += (target.x - x) * pull;
        y += (target.y - y) * pull;
      }

      x += (rng() - 0.5) * 26;
      y += (rng() - 0.5) * 26;

      node.x = x;
      node.y = y;
    });
  }
}

/** Places a single node (e.g. a live TMDB search result) inside its continent. */
export function placeNode(node: TitleNode): void {
  const cluster = CLUSTER_BY_KEY[node.cluster] ?? CLUSTER_BY_KEY.drama;
  const rng = mulberry32(hashString(node.id) + 31);
  const angle = rng() * Math.PI * 2;
  const radial = 0.18 + Math.sqrt(rng()) * 0.72;
  const edge = blobRadius(cluster, angle);
  node.x = cluster.x + Math.cos(angle) * edge * radial;
  node.y = cluster.y + Math.sin(angle) * edge * radial * 0.94;
}

export interface WorldBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

export function computeWorldBounds(nodes: TitleNode[]): WorldBounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const cluster of CLUSTERS) {
    const edge = cluster.radius * 1.12;
    minX = Math.min(minX, cluster.x - edge);
    maxX = Math.max(maxX, cluster.x + edge);
    minY = Math.min(minY, cluster.y - edge);
    maxY = Math.max(maxY, cluster.y + edge);
  }

  for (const node of nodes) {
    if (node.x < minX) minX = node.x;
    if (node.x > maxX) maxX = node.x;
    if (node.y < minY) minY = node.y;
    if (node.y > maxY) maxY = node.y;
  }

  const pad = MAP_PADDING;
  minX -= pad;
  minY -= pad;
  maxX += pad;
  maxY += pad;

  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
  };
}

/** Scale that fits the whole world inside a viewport. */
export function fitScale(bounds: WorldBounds, viewportWidth: number, viewportHeight: number): number {
  const scale = Math.min(viewportWidth / bounds.width, viewportHeight / bounds.height);
  return Math.max(0.035, Math.min(scale * 0.94, 1.2));
}
