import { TMDB_IMAGE_BASE } from '../services/tmdb';

/**
 * Canvas poster sprites.
 *
 * The map draws thumbnails every frame, so posters are pre-rendered once into a
 * small offscreen canvas with rounded corners. Requests return `null` until the
 * image has decoded; the map's animation loop picks the sprite up next frame.
 */

export type PosterKind = 'tile' | 'card';

const SIZES: Record<PosterKind, { w: number; h: number; r: number; source: string }> = {
  tile: { w: 60, h: 90, r: 6, source: 'w185' },
  card: { w: 152, h: 228, r: 14, source: 'w342' },
};

const sprites = new Map<string, HTMLCanvasElement | null>();
const images = new Map<string, HTMLImageElement | null>();
const loading = new Set<string>();

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function buildSprite(image: HTMLImageElement, kind: PosterKind): HTMLCanvasElement | null {
  const spec = SIZES[kind];
  const canvas = document.createElement('canvas');
  canvas.width = spec.w;
  canvas.height = spec.h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.save();
  roundRect(ctx, 0, 0, spec.w, spec.h, spec.r);
  ctx.clip();
  // Cover-fit the poster inside the card.
  const ratio = Math.max(spec.w / image.width, spec.h / image.height);
  const dw = image.width * ratio;
  const dh = image.height * ratio;
  ctx.drawImage(image, (spec.w - dw) / 2, (spec.h - dh) / 2, dw, dh);
  ctx.restore();
  return canvas;
}

function trimCache(): void {
  if (sprites.size <= 600) return;
  const keys = [...sprites.keys()];
  for (let i = 0; i < keys.length - 400; i += 1) sprites.delete(keys[i]);
}

/** Returns a ready sprite, or null while the poster is still loading. */
export function posterSprite(path: string | undefined, kind: PosterKind): HTMLCanvasElement | null {
  if (!path) return null;
  const key = `${kind}:${path}`;
  const cached = sprites.get(key);
  if (cached !== undefined) {
    return cached;
  }

  const source = SIZES[kind].source;
  const imageKey = `${source}${path}`;
  const image = images.get(imageKey);
  if (image) {
    const sprite = buildSprite(image, kind);
    sprites.set(key, sprite);
    trimCache();
    return sprite;
  }

  if (!loading.has(imageKey)) {
    loading.add(imageKey);
    const img = new Image();
    img.decoding = 'async';
    img.src = `${TMDB_IMAGE_BASE}${source}${path}`;
    img.onload = () => {
      images.set(imageKey, img);
      loading.delete(imageKey);
    };
    img.onerror = () => {
      images.set(imageKey, null);
      loading.delete(imageKey);
      sprites.set(key, null);
    };
    store.push(img);
  }

  return null;
}

/** Keep loading images referenced while they decode. */
const store: HTMLImageElement[] = [];
