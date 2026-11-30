import type { Camera, TitleNode } from '../types';
import { computeWorldBounds, fitScale } from '../data/layout';

export const MIN_SCALE = 0.04;
export const MAX_SCALE = 6;

export function clampScale(scale: number): number {
  return Math.max(MIN_SCALE, Math.min(MAX_SCALE, scale));
}

export function clampCamera(camera: Camera): Camera {
  return {
    x: Math.max(-9000, Math.min(9000, camera.x)),
    y: Math.max(-7000, Math.min(7000, camera.y)),
    scale: clampScale(camera.scale),
  };
}

export function screenToWorld(camera: Camera, width: number, height: number, sx: number, sy: number): { x: number; y: number } {
  return {
    x: (sx - width / 2) / camera.scale + camera.x,
    y: (sy - height / 2) / camera.scale + camera.y,
  };
}

export function worldToScreen(camera: Camera, width: number, height: number, x: number, y: number): { x: number; y: number } {
  return {
    x: (x - camera.x) * camera.scale + width / 2,
    y: (y - camera.y) * camera.scale + height / 2,
  };
}

export function nodeRadius(scale: number): number {
  const factor = Math.pow(scale / 0.17, 0.32);
  return Math.max(1.5, Math.min(6.4, 2.05 * factor));
}

export function defaultCamera(nodes: TitleNode[], width: number, height: number): Camera {
  const bounds = computeWorldBounds(nodes);
  return {
    x: bounds.centerX,
    y: bounds.centerY,
    scale: fitScale(bounds, width, height),
  };
}

export function easeCamera(current: Camera, target: Camera, t: number): Camera {
  // Zoom eases in log space so every zoom step feels the same.
  const logScale = Math.log(current.scale) + (Math.log(target.scale) - Math.log(current.scale)) * t;
  return {
    x: current.x + (target.x - current.x) * t,
    y: current.y + (target.y - current.y) * t,
    scale: Math.exp(logScale),
  };
}

export function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
