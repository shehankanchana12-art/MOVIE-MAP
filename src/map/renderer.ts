import { CLUSTERS, GENRE_BY_KEY } from '../data/genres';
import { blobRadius } from '../data/layout';
import { mulberry32 } from '../utils/prng';
import type { Camera, GenreKey, SimilarityLink, TitleNode, UniverseDef } from '../types';
import { nodeRadius } from './camera';
import { posterSprite } from './posters';

export interface UniverseGroup {
  universe: UniverseDef;
  members: TitleNode[];
}

export interface RenderState {
  nodes: TitleNode[];
  matches: Uint8Array;
  camera: Camera;
  width: number;
  height: number;
  focus: TitleNode | null;
  links: SimilarityLink[];
  hovered: TitleNode | null;
  showLabels: boolean;
  showScores: boolean;
  universeGroups: UniverseGroup[];
  universeMemberIds: Set<string>;
  time: number;
}

const TAU = Math.PI * 2;

function rgba(hex: string, alpha: number): string {
  const value = hex.replace('#', '');
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/* Deterministic star dust rendered beneath the continents. */
const STAR_FIELD = (() => {
  const rng = mulberry32(7919);
  return Array.from({ length: 900 }, () => ({
    x: -3800 + rng() * 7200,
    y: -2800 + rng() * 5600,
    r: 0.4 + rng() * 1.15,
    a: 0.08 + rng() * 0.35,
    phase: rng() * TAU,
  }));
})();

interface ClusterIndex {
  nodes: TitleNode[];
  byCluster: Map<GenreKey, number[]>;
  counts: Map<GenreKey, number>;
}

/**
 * Nodes are bucketed by continent once per dataset so the two node passes stay
 * O(n) instead of O(clusters × n) — important now that the live catalogue holds
 * thousands of titles.
 */
let clusterIndexCache: ClusterIndex | null = null;

function getClusterIndex(nodes: TitleNode[]): ClusterIndex {
  if (clusterIndexCache && clusterIndexCache.nodes === nodes) return clusterIndexCache;
  const byCluster = new Map<GenreKey, number[]>();
  const counts = new Map<GenreKey, number>();
  for (let i = 0; i < nodes.length; i += 1) {
    const key = nodes[i].cluster;
    const bucket = byCluster.get(key);
    if (bucket) bucket.push(i);
    else byCluster.set(key, [i]);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  clusterIndexCache = { nodes, byCluster, counts };
  return clusterIndexCache;
}

export function drawMap(ctx: CanvasRenderingContext2D, state: RenderState): void {
  const { width, height, camera, nodes, matches, focus, links, hovered } = state;
  const scale = camera.scale;
  const offsetX = width / 2 - camera.x * scale;
  const offsetY = height / 2 - camera.y * scale;
  const toScreenX = (x: number) => x * scale + offsetX;
  const toScreenY = (y: number) => y * scale + offsetY;

  // Background wash
  ctx.fillStyle = '#06080e';
  ctx.fillRect(0, 0, width, height);
  const wash = ctx.createRadialGradient(width * 0.48, height * 0.42, 30, width * 0.5, height * 0.5, Math.max(width, height) * 0.82);
  wash.addColorStop(0, 'rgba(24, 36, 62, 0.55)');
  wash.addColorStop(0.55, 'rgba(12, 18, 32, 0.28)');
  wash.addColorStop(1, 'rgba(4, 6, 11, 0)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, width, height);

  // Star dust
  for (const star of STAR_FIELD) {
    const sx = toScreenX(star.x);
    const sy = toScreenY(star.y);
    if (sx < -20 || sy < -20 || sx > width + 20 || sy > height + 20) continue;
    const twinkle = 0.75 + 0.25 * Math.sin(state.time * 0.0009 + star.phase);
    ctx.globalAlpha = star.a * twinkle;
    ctx.fillStyle = '#bcd2ff';
    ctx.beginPath();
    ctx.arc(sx, sy, star.r, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const focusCluster = focus?.cluster ?? null;
  const zoomPad = 120;

  // Continents
  for (const cluster of CLUSTERS) {
    const cx = toScreenX(cluster.x);
    const cy = toScreenY(cluster.y);
    const screenRadius = cluster.radius * scale;
    if (cx + screenRadius * 1.2 < -zoomPad || cy + screenRadius * 1.2 < -zoomPad) continue;
    if (cx - screenRadius * 1.2 > width + zoomPad || cy - screenRadius * 1.2 > height + zoomPad) continue;

    const emphasis = focusCluster === cluster.key ? 1.35 : 1;
    const glow = ctx.createRadialGradient(cx, cy, screenRadius * 0.05, cx, cy, screenRadius * 1.05);
    glow.addColorStop(0, rgba(cluster.color, 0.15 * emphasis));
    glow.addColorStop(0.55, rgba(cluster.color, 0.06 * emphasis));
    glow.addColorStop(1, rgba(cluster.color, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, screenRadius * 1.05, 0, TAU);
    ctx.fill();

    // Organic outline
    ctx.beginPath();
    const steps = 96;
    for (let i = 0; i <= steps; i += 1) {
      const angle = (i / steps) * TAU;
      const radius = blobRadius(cluster, angle) * scale;
      const px = cx + Math.cos(angle) * radius;
      const py = cy + Math.sin(angle) * radius * 0.94;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = rgba(cluster.color, 0.024 * emphasis);
    ctx.fill();
    ctx.strokeStyle = rgba(cluster.color, (focusCluster === cluster.key ? 0.34 : 0.14) * emphasis);
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Universe connection web
  for (const group of state.universeGroups) {
    const list = group.members;
    if (list.length < 2) continue;
    let hx = 0;
    let hy = 0;
    for (const node of list) {
      hx += node.x;
      hy += node.y;
    }
    hx /= list.length;
    hy /= list.length;
    const hubX = toScreenX(hx);
    const hubY = toScreenY(hy);
    ctx.strokeStyle = rgba(group.universe.color, 0.3);
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 6]);
    ctx.beginPath();
    for (const node of list) {
      const sx = toScreenX(node.x);
      const sy = toScreenY(node.y);
      ctx.moveTo(hubX, hubY);
      const mx = (hubX + sx) / 2 + (sy - hubY) * 0.12;
      const my = (hubY + sy) / 2 - (sx - hubX) * 0.12;
      ctx.quadraticCurveTo(mx, my, sx, sy);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = rgba(group.universe.color, 0.8);
    ctx.beginPath();
    ctx.arc(hubX, hubY, 3.4, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = rgba(group.universe.color, 0.35);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(hubX, hubY, 8, 0, TAU);
    ctx.stroke();

    ctx.font = '700 9.5px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = rgba(group.universe.color, 0.9);
    ctx.fillText(group.universe.short.toUpperCase(), hubX, hubY - 15);
  }

  // Similarity arcs
  if (focus) {
    const fx = toScreenX(focus.x);
    const fy = toScreenY(focus.y);
    const focusColor = GENRE_BY_KEY[focus.cluster]?.color ?? '#8B9DFF';
    const dashOffset = -((state.time * 0.028) % 14);

    for (const link of links) {
      const tx = toScreenX(link.node.x);
      const ty = toScreenY(link.node.y);
      const mx = (fx + tx) / 2;
      const my = (fy + ty) / 2;
      const dx = tx - fx;
      const dy = ty - fy;
      const dist = Math.hypot(dx, dy) || 1;
      const bend = Math.min(190, dist * 0.22) * (link.score % 2 === 0 ? 1 : -1);
      const cx = mx - (dy / dist) * bend;
      const cy = my + (dx / dist) * bend;

      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.quadraticCurveTo(cx, cy, tx, ty);
      ctx.strokeStyle = rgba(focusColor, 0.1);
      ctx.lineWidth = 5;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.quadraticCurveTo(cx, cy, tx, ty);
      ctx.strokeStyle = rgba(focusColor, 0.62);
      ctx.lineWidth = 1.15;
      ctx.setLineDash([4, 9]);
      ctx.lineDashOffset = dashOffset;
      ctx.stroke();
      ctx.setLineDash([]);

      // Endpoint ring
      const linkColor = GENRE_BY_KEY[link.node.cluster]?.color ?? '#ffffff';
      ctx.strokeStyle = rgba(linkColor, 0.7);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(tx, ty, nodeRadius(scale) + 3.4, 0, TAU);
      ctx.stroke();

      if (state.showScores) {
        const label = `${link.score}`;
        ctx.font = '600 9px "SF Mono", ui-monospace, monospace';
        const textWidth = ctx.measureText(label).width;
        const lx = (fx + 2 * cx + tx) / 4;
        const ly = (fy + 2 * cy + ty) / 4;
        ctx.fillStyle = 'rgba(6, 9, 15, 0.82)';
        roundRectPath(ctx, lx - textWidth / 2 - 4, ly - 7, textWidth + 8, 14, 7);
        ctx.fill();
        ctx.strokeStyle = rgba(focusColor, 0.34);
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = rgba(focusColor, 0.95);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, lx, ly + 0.5);
      }
    }

    // Draw a bright anchor at the origin of every arc once
    ctx.strokeStyle = rgba(focusColor, 0.5);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(fx, fy, 7, 0, TAU);
    ctx.stroke();
  }

  // Nodes — batched per continent, ghosted first so highlights paint over.
  const radius = nodeRadius(scale);
  const hoverId = hovered?.id;
  const linkIds = new Set(links.map((link) => link.node.id));
  const clusterIndex = getClusterIndex(nodes);

  const drawNodeGroup = (ghosted: boolean) => {
    for (const cluster of CLUSTERS) {
      const bucket = clusterIndex.byCluster.get(cluster.key);
      if (!bucket) continue;
      // Build a single path per continent for cheap fills.
      let hasNodes = false;
      ctx.beginPath();
      for (let b = 0; b < bucket.length; b += 1) {
        const i = bucket[b];
        const node = nodes[i];
        const matched = matches[i] === 1;
        const highlighted =
          node.id === hoverId ||
          node.id === focus?.id ||
          linkIds.has(node.id) ||
          state.universeMemberIds.has(node.id);
        if (ghosted && (matched || highlighted)) continue;
        if (!ghosted && (!matched && !highlighted)) continue;
        const sx = toScreenX(node.x);
        const sy = toScreenY(node.y);
        if (sx < -12 || sy < -12 || sx > width + 12 || sy > height + 12) continue;
        hasNodes = true;
        const r = highlighted ? radius * 1.35 : radius;
        ctx.moveTo(sx + r, sy);
        ctx.arc(sx, sy, r, 0, TAU);
      }
      if (hasNodes) {
        ctx.fillStyle = rgba(cluster.color, ghosted ? 0.16 : 0.88);
        ctx.fill();
      }
    }
  };

  drawNodeGroup(true);
  drawNodeGroup(false);

  // Highlighted nodes with a soft glow (few enough for shadowBlur)
  const glowTargets = nodes.filter(
    (node) => node.id === hoverId || node.id === focus?.id || linkIds.has(node.id),
  );
  for (const node of glowTargets) {
    const sx = toScreenX(node.x);
    const sy = toScreenY(node.y);
    if (sx < -40 || sy < -40 || sx > width + 40 || sy > height + 40) continue;
    const color = GENRE_BY_KEY[node.cluster]?.color ?? '#fff';
    ctx.save();
    ctx.shadowColor = rgba(color, 0.9);
    ctx.shadowBlur = node.id === focus?.id || node.id === hoverId ? 16 : 8;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(sx, sy, node.id === focus?.id ? radius * 2.1 : radius * 1.5, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // Poster wall — when zoomed in, matched titles become their own artwork.
  // One tile per screen cell keeps the mosaic readable at any density.
  if (scale >= 0.5) {
    const tileW = 34;
    const tileH = 51;
    let budget = 320;
    const occupied = new Set<string>();
    for (let i = 0; i < nodes.length && budget > 0; i += 1) {
      if (matches[i] !== 1) continue;
      const node = nodes[i];
      if (node.id === hoverId || node.id === focus?.id || linkIds.has(node.id)) continue;
      const sx = toScreenX(node.x);
      const sy = toScreenY(node.y);
      if (sx < -20 || sy < -20 || sx > width + 20 || sy > height + 20) continue;
      const cell = `${Math.floor(sx / tileW)}:${Math.floor(sy / tileH)}`;
      if (occupied.has(cell)) continue;
      const sprite = posterSprite(node.posterPath, 'tile');
      if (!sprite) continue;
      occupied.add(cell);
      ctx.drawImage(sprite, sx - tileW / 2, sy - tileH / 2, tileW, tileH);
      budget -= 1;
    }
  }

  // Selection pulse + title card
  if (focus) {
    const sx = toScreenX(focus.x);
    const sy = toScreenY(focus.y);
    const color = GENRE_BY_KEY[focus.cluster]?.color ?? '#fff';
    const pulse = (Math.sin(state.time * 0.0022) + 1) / 2;
    ctx.strokeStyle = rgba(color, 0.45 - pulse * 0.25);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(sx, sy, radius * 2.6 + pulse * 12, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = rgba('#ffffff', 0.75);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(sx, sy, radius * 2, 0, TAU);
    ctx.stroke();

    const posterCard = posterSprite(focus.posterPath, 'card');
    if (posterCard) {
      const cardW = 76;
      const cardH = 114;
      const cardX = Math.min(Math.max(sx - cardW / 2, 10), width - cardW - 10);
      const cardY = Math.max(sy - cardH - 34, 10);
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
      ctx.shadowBlur = 20;
      ctx.drawImage(posterCard, cardX, cardY, cardW, cardH);
      ctx.restore();
      ctx.strokeStyle = rgba(color, 0.6);
      ctx.lineWidth = 1;
      roundRectPath(ctx, cardX, cardY, cardW, cardH, 8);
      ctx.stroke();
    }

    const label = focus.title;
    ctx.font = '600 12px "Inter", system-ui, sans-serif';
    const textWidth = ctx.measureText(label).width;
    const cardW = textWidth + 22;
    const cardH = 26;
    const cardX = Math.min(Math.max(sx - cardW / 2, 10), width - cardW - 10);
    const cardY = sy + radius * 2.4 + 10;
    ctx.fillStyle = 'rgba(8, 12, 20, 0.92)';
    roundRectPath(ctx, cardX, cardY, cardW, cardH, 9);
    ctx.fill();
    ctx.strokeStyle = rgba(color, 0.5);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = 'rgba(245, 248, 255, 0.96)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cardX + cardW / 2, cardY + cardH / 2 + 0.5);
    ctx.textAlign = 'left';
  }

  // Cluster labels (drawn with simple collision avoidance at low zoom)
  if (state.showLabels) {
    const counts = clusterIndex.counts;

    const orderedClusters = [...CLUSTERS].sort((a, b) => {
      if (a.key === focusCluster) return -1;
      if (b.key === focusCluster) return 1;
      return (counts.get(b.key) ?? 0) - (counts.get(a.key) ?? 0);
    });
    const placedLabels: Array<{ left: number; right: number; top: number; bottom: number }> = [];

    for (const cluster of orderedClusters) {
      const cx = toScreenX(cluster.x);
      const cy = toScreenY(cluster.y) - cluster.radius * scale * 1.08;
      if (cx < -160 || cx > width + 160 || cy < -40 || cy > height + 40) continue;
      const active = focusCluster === cluster.key;
      const count = counts.get(cluster.key) ?? 0;

      ctx.font = '700 11.5px "Inter", system-ui, sans-serif';
      const titleWidth = ctx.measureText(cluster.name.toUpperCase()).width;
      const box = {
        left: cx - titleWidth / 2 - 12,
        right: cx + titleWidth / 2 + 12,
        top: cy - 9,
        bottom: cy + 24,
      };
      const collides = placedLabels.some(
        (other) =>
          box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top,
      );
      if (collides && !active) continue;
      placedLabels.push(box);

      ctx.globalAlpha = active ? 1 : 0.9;
      ctx.fillStyle = 'rgba(6, 9, 15, 0.6)';
      roundRectPath(ctx, cx - titleWidth / 2 - 10, cy - 9, titleWidth + 26, 27, 7);
      ctx.fill();

      ctx.fillStyle = active ? cluster.color : 'rgba(232, 241, 255, 0.86)';
      ctx.beginPath();
      ctx.arc(cx - 7, cy, 2.6, 0, TAU);
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = active ? cluster.color : 'rgba(232, 241, 255, 0.86)';
      ctx.fillText(cluster.name.toUpperCase(), cx + 4, cy);

      ctx.font = '500 9.5px "Inter", system-ui, sans-serif';
      ctx.fillStyle = 'rgba(196, 210, 236, 0.36)';
      ctx.fillText(`${count.toLocaleString()} titles`, cx + 5, cy + 14);
      ctx.globalAlpha = 1;
    }
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}
