import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { GENRE_BY_KEY } from '../data/genres';
import { computeWorldBounds } from '../data/layout';
import { posterUrl } from '../services/tmdb';
import { languageLabel } from '../data/locales';
import type { SimilarityLink, TitleNode } from '../types';
import {
  clampScale,
  defaultCamera,
  easeCamera,
  nodeRadius,
  screenToWorld,
} from './camera';
import { drawMap, type UniverseGroup } from './renderer';

export interface MapHandle {
  focusOnNode: (node: TitleNode, options?: { zoom?: number; shiftRightPx?: number }) => void;
  focusNetwork: (
    focus: TitleNode,
    peers: TitleNode[],
    options?: { shiftRightPx?: number; minZoom?: number; maxZoom?: number },
  ) => void;
  flyToCamera: (x: number, y: number, scale: number) => void;
  zoomBy: (factor: number) => void;
  reset: () => void;
  fitNodes: (nodes: TitleNode[]) => void;
  getScale: () => number;
}

interface MapCanvasProps {
  nodes: TitleNode[];
  matches: Uint8Array;
  focus: TitleNode | null;
  links: SimilarityLink[];
  showLabels: boolean;
  showScores: boolean;
  universeGroups: UniverseGroup[];
  universeMemberIds: Set<string>;
  datasetKey: string;
  onSelect: (node: TitleNode) => void;
  onClearFocus: () => void;
}

interface HoverState {
  node: TitleNode;
  x: number;
  y: number;
}

const DRAG_THRESHOLD = 4;
const MAX_DPR = 2;

const MapCanvas = forwardRef<MapHandle, MapCanvasProps>(function MapCanvas(props, ref) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  const cameraRef = useRef({ x: 0, y: 0, scale: 0.15 });
  const targetRef = useRef({ x: 0, y: 0, scale: 0.15 });
  const viewportRef = useRef({ width: 0, height: 0 });
  const fittedKeyRef = useRef<string | null>(null);
  const zoomBadgeRef = useRef<HTMLSpanElement | null>(null);
  const hoverRef = useRef<TitleNode | null>(null);
  const draggingRef = useRef(false);
  const movedRef = useRef(false);
  const pointerStartRef = useRef({ x: 0, y: 0, camX: 0, camY: 0 });
  const activePointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{ distance: number; scale: number } | null>(null);

  const [hover, setHover] = useState<HoverState | null>(null);
  const [dragging, setDragging] = useState(false);

  const applyCamera = useCallback((camera: { x: number; y: number; scale: number }) => {
    cameraRef.current = camera;
    targetRef.current = { ...camera };
  }, []);

  const resetToFit = useCallback((nodes: TitleNode[]) => {
    const { width, height } = viewportRef.current;
    if (width === 0 || height === 0) return;
    const camera = defaultCamera(nodes, width, height);
    applyCamera(camera);
  }, [applyCamera]);

  useImperativeHandle(
    ref,
    () => ({
      focusOnNode(target, options) {
        const { width } = viewportRef.current;
        const zoom = options?.zoom ?? 1.05;
        const shift = options?.shiftRightPx ?? 0;
        const desiredScale = clampScale(Math.max(zoom, 0.5));
        const worldShift = shift > 0 ? shift / desiredScale / 2 : 0;
        targetRef.current = {
          x: target.x + worldShift,
          y: target.y,
          scale: desiredScale,
        };
        if (width === 0) targetRef.current.scale = desiredScale;
      },
      focusNetwork(target, peers, options) {
        const { width, height } = viewportRef.current;
        if (width === 0 || height === 0) return;
        const shift = options?.shiftRightPx ?? 0;
        const availableWidth = Math.max(360, width - shift);
        let minX = target.x;
        let maxX = target.x;
        let minY = target.y;
        let maxY = target.y;
        for (const peer of peers) {
          minX = Math.min(minX, peer.x);
          maxX = Math.max(maxX, peer.x);
          minY = Math.min(minY, peer.y);
          maxY = Math.max(maxY, peer.y);
        }
        const pad = 240;
        const spanX = Math.max(maxX - minX + pad * 2, 1200);
        const spanY = Math.max(maxY - minY + pad * 2, 760);
        const fitted = Math.min(availableWidth / spanX, height / spanY, options?.maxZoom ?? 1.05);
        const scale = Math.max(options?.minZoom ?? 0.16, Math.min(fitted, options?.maxZoom ?? 1.05));
        const centerX = (minX + maxX) / 2 * 0.58 + target.x * 0.42;
        const centerY = (minY + maxY) / 2 * 0.58 + target.y * 0.42;
        targetRef.current = {
          x: centerX + (shift > 0 ? shift / (2 * scale) : 0),
          y: centerY,
          scale: clampScale(scale),
        };
      },
      flyToCamera(x, y, scale) {
        targetRef.current = { x, y, scale: clampScale(scale) };
      },
      zoomBy(factor) {
        const cam = targetRef.current;
        targetRef.current = { ...cam, scale: clampScale(cam.scale * factor) };
      },
      reset() {
        resetToFit(propsRef.current.nodes);
      },
      fitNodes(nodes) {
        const { width, height } = viewportRef.current;
        if (width === 0 || height === 0) return;
        if (nodes.length === 0) {
          resetToFit(propsRef.current.nodes);
          return;
        }
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const node of nodes) {
          minX = Math.min(minX, node.x);
          maxX = Math.max(maxX, node.x);
          minY = Math.min(minY, node.y);
          maxY = Math.max(maxY, node.y);
        }
        const pad = 260;
        const widthWorld = Math.max(maxX - minX + pad * 2, 700);
        const heightWorld = Math.max(maxY - minY + pad * 2, 500);
        const bounds = computeWorldBounds(propsRef.current.nodes);
        const scale = Math.min(width / widthWorld, height / heightWorld, 1.4);
        targetRef.current = {
          x: (minX + maxX) / 2 || bounds.centerX,
          y: (minY + maxY) / 2 || bounds.centerY,
          scale: clampScale(scale),
        };
      },
      getScale() {
        return cameraRef.current.scale;
      },
    }),
    [resetToFit],
  );

  /* ---------------- resize ---------------- */
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      viewportRef.current = { width, height };
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // If the first fit ran before the container had a size, fit here instead.
      if (fittedKeyRef.current !== propsRef.current.datasetKey) {
        fittedKeyRef.current = propsRef.current.datasetKey;
        resetToFit(propsRef.current.nodes);
      }
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    return () => observer.disconnect();
  }, [resetToFit]);

  /* ---------------- fit when the dataset changes ---------------- */
  useEffect(() => {
    if (fittedKeyRef.current === props.datasetKey) return;
    const { width, height } = viewportRef.current;
    if (width === 0 || height === 0) return;
    fittedKeyRef.current = props.datasetKey;
    resetToFit(props.nodes);
  }, [props.datasetKey, props.nodes, resetToFit]);

  /* ---------------- render loop ---------------- */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let lastZoomText = '';

    const frame = (time: number) => {
      const current = cameraRef.current;
      const target = targetRef.current;
      const dx = target.x - current.x;
      const dy = target.y - current.y;
      const dScale = Math.abs(Math.log(target.scale / current.scale));
      if (Math.abs(dx) > 0.35 || Math.abs(dy) > 0.35 || dScale > 0.0008) {
        cameraRef.current = easeCamera(current, target, 0.16);
      } else {
        cameraRef.current = { ...target };
      }

      const { width, height } = viewportRef.current;
      const zoomText = `${Math.round(cameraRef.current.scale * 100)}%`;
      if (zoomBadgeRef.current && zoomText !== lastZoomText) {
        zoomBadgeRef.current.textContent = zoomText;
        lastZoomText = zoomText;
      }

      if (width > 0 && height > 0) {
        const p = propsRef.current;
        drawMap(ctx, {
          nodes: p.nodes,
          matches: p.matches,
          camera: cameraRef.current,
          width,
          height,
          focus: p.focus,
          links: p.links,
          hovered: hoverRef.current,
          showLabels: p.showLabels,
          showScores: p.showScores,
          universeGroups: p.universeGroups,
          universeMemberIds: p.universeMemberIds,
          time,
        });
      }
      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  /* ---------------- pointer interactions ---------------- */
  const setHoveredNode = useCallback((node: TitleNode | null, x: number, y: number) => {
    hoverRef.current = node;
    setHover((prev) => {
      if (!node) return prev === null ? prev : null;
      if (prev && prev.node.id === node.id && Math.abs(prev.x - x) < 1 && Math.abs(prev.y - y) < 1) return prev;
      return { node, x, y };
    });
    const canvas = canvasRef.current;
    if (canvas) {
      canvas.style.cursor = draggingRef.current ? 'grabbing' : node ? 'pointer' : 'grab';
    }
  }, []);

  const hitTest = useCallback((clientX: number, clientY: number, width: number, height: number): TitleNode | null => {
    const { nodes } = propsRef.current;
    const cam = cameraRef.current;
    const world = screenToWorld(cam, width, height, clientX, clientY);
    const screenThreshold = Math.max(11, nodeRadius(cam.scale) * 2.2);
    const thresholdWorld = screenThreshold / cam.scale;
    const thresholdSq = thresholdWorld * thresholdWorld;
    let best: TitleNode | null = null;
    let bestDist = Infinity;
    for (let i = 0; i < nodes.length; i += 1) {
      const node = nodes[i];
      const ddx = node.x - world.x;
      const ddy = node.y - world.y;
      const distSq = ddx * ddx + ddy * ddy;
      if (distSq < thresholdSq && distSq < bestDist) {
        best = node;
        bestDist = distSq;
      }
    }
    return best;
  }, []);

  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(event.pointerId);
    activePointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    draggingRef.current = true;
    movedRef.current = false;
    setDragging(true);
    pointerStartRef.current = {
      x: event.clientX,
      y: event.clientY,
      camX: targetRef.current.x,
      camY: targetRef.current.y,
    };
    if (activePointersRef.current.size === 2) {
      const [a, b] = [...activePointersRef.current.values()];
      pinchRef.current = {
        distance: Math.hypot(a.x - b.x, a.y - b.y),
        scale: cameraRef.current.scale,
      };
    }
    canvas.style.cursor = 'grabbing';
  };

  const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const rect = container.getBoundingClientRect();
    const localX = event.clientX - rect.left;
    const localY = event.clientY - rect.top;

    if (activePointersRef.current.has(event.pointerId)) {
      activePointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }

    // Pinch zoom
    if (activePointersRef.current.size === 2 && pinchRef.current) {
      const [a, b] = [...activePointersRef.current.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      const ratio = distance / Math.max(pinchRef.current.distance, 1);
      const scale = clampScale(pinchRef.current.scale * ratio);
      cameraRef.current = { ...cameraRef.current, scale };
      targetRef.current = { ...targetRef.current, scale };
      movedRef.current = true;
      return;
    }

    if (draggingRef.current && activePointersRef.current.size === 1) {
      const dx = event.clientX - pointerStartRef.current.x;
      const dy = event.clientY - pointerStartRef.current.y;
      if (Math.abs(dx) > DRAG_THRESHOLD || Math.abs(dy) > DRAG_THRESHOLD) movedRef.current = true;
      if (movedRef.current) {
        const scale = cameraRef.current.scale;
        const next = {
          x: pointerStartRef.current.camX - dx / scale,
          y: pointerStartRef.current.camY - dy / scale,
          scale,
        };
        cameraRef.current = next;
        targetRef.current = { ...next };
        setHoveredNode(null, localX, localY);
      }
      return;
    }

    const node = hitTest(localX, localY, rect.width, rect.height);
    setHoveredNode(node, localX, localY);
  };

  const endPointer = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    activePointersRef.current.delete(event.pointerId);
    if (activePointersRef.current.size < 2) pinchRef.current = null;

    if (draggingRef.current && !movedRef.current && canvas && activePointersRef.current.size === 0) {
      const container = containerRef.current;
      if (container) {
        const rect = container.getBoundingClientRect();
        const node = hitTest(event.clientX - rect.left, event.clientY - rect.top, rect.width, rect.height);
        if (node) propsRef.current.onSelect(node);
        else propsRef.current.onClearFocus();
      }
    }

    if (activePointersRef.current.size === 0) {
      draggingRef.current = false;
      setDragging(false);
      if (canvas) canvas.style.cursor = hoverRef.current ? 'pointer' : 'grab';
    }
  };

  const onWheel = (event: React.WheelEvent<HTMLCanvasElement>) => {
    // The page-scroll default is cancelled by the native non-passive listener below.
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    const cam = cameraRef.current;
    const factor = Math.exp(-event.deltaY * 0.0016);
    const nextScale = clampScale(cam.scale * factor);
    if (nextScale === cam.scale) return;
    const world = screenToWorld(cam, rect.width, rect.height, px, py);
    const next = {
      x: world.x - (px - rect.width / 2) / nextScale,
      y: world.y - (py - rect.height / 2) / nextScale,
      scale: nextScale,
    };
    cameraRef.current = next;
    targetRef.current = { ...next };
  };

  /* Native wheel listener so the page never scrolls while zooming. */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const handler = (event: WheelEvent) => event.preventDefault();
    canvas.addEventListener('wheel', handler, { passive: false });
    return () => canvas.removeEventListener('wheel', handler);
  }, []);

  const stopNative = (event: React.MouseEvent) => event.stopPropagation();

  return (
    <div className={`map-canvas-wrap${dragging ? ' is-dragging' : ''}`} ref={containerRef}>
      <canvas
        ref={canvasRef}
        className="map-canvas"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onPointerLeave={(event) => {
          if (!draggingRef.current) setHoveredNode(null, 0, 0);
          endPointer(event);
        }}
        onWheel={onWheel}
        onDoubleClick={(event) => {
          const container = containerRef.current;
          if (!container) return;
          const rect = container.getBoundingClientRect();
          const cam = cameraRef.current;
          const world = screenToWorld(cam, rect.width, rect.height, event.clientX - rect.left, event.clientY - rect.top);
          targetRef.current = {
            x: world.x,
            y: world.y,
            scale: clampScale(cam.scale * 1.8),
          };
        }}
        role="application"
        aria-label="Interactive movie and TV similarity map. Drag to pan, scroll to zoom, click a node for details."
      />

      {hover && (
        <div
          className="map-tooltip"
          style={{
            left: Math.min(Math.max(hover.x + 18, 12), Math.max(12, (viewportRef.current.width || 320) - 268)),
            top: Math.min(Math.max(hover.y + 16, 12), Math.max(12, (viewportRef.current.height || 240) - 150)),
          }}
        >
          <div className="map-tooltip__top">
            {hover.node.posterPath && (
              <img
                className="map-tooltip__poster"
                src={posterUrl(hover.node.posterPath, 'w185')}
                alt=""
                loading="lazy"
              />
            )}
            <div className="map-tooltip__text">
              <div className="map-tooltip__title">{hover.node.title}</div>
              <div className="map-tooltip__meta">
                <span>{hover.node.year || '—'}</span>
                <span className="map-tooltip__dot" />
                <span>{hover.node.mediaType === 'tv' ? 'TV Series' : 'Film'}</span>
                <span className="map-tooltip__dot" />
                <span>{languageLabel(hover.node.language)}</span>
              </div>
              <div className="map-tooltip__footer">
                <span
                  className="map-tooltip__genre"
                  style={{ color: GENRE_BY_KEY[hover.node.cluster]?.color ?? '#fff' }}
                >
                  {GENRE_BY_KEY[hover.node.cluster]?.name ?? hover.node.cluster}
                </span>
                <span className="map-tooltip__rating">★ {hover.node.rating.toFixed(1)}</span>
              </div>
            </div>
          </div>
          <div className="map-tooltip__hint">Click to explore connections</div>
        </div>
      )}

      <div className="map-controls" onMouseDown={stopNative} onDoubleClick={stopNative}>
        <button
          type="button"
          className="map-control"
          aria-label="Zoom in"
          onClick={() => {
            targetRef.current = {
              ...targetRef.current,
              scale: clampScale(targetRef.current.scale * 1.45),
            };
          }}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg>
        </button>
        <button
          type="button"
          className="map-control"
          aria-label="Zoom out"
          onClick={() => {
            targetRef.current = {
              ...targetRef.current,
              scale: clampScale(targetRef.current.scale / 1.45),
            };
          }}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10" /></svg>
        </button>
        <button
          type="button"
          className="map-control"
          aria-label="Reset view to fit all continents"
          onClick={() => resetToFit(propsRef.current.nodes)}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" />
          </svg>
        </button>
      </div>

      <div className="map-zoom-badge">
        <span ref={zoomBadgeRef}>15%</span>
        <span className="map-zoom-badge__label">zoom</span>
      </div>

      <div className="map-hint">
        <span>Drag to pan</span>
        <span>Scroll to zoom</span>
        <span>Click a title</span>
      </div>
    </div>
  );
});

export default MapCanvas;
