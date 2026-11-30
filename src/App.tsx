import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Inspector from './components/Inspector';
import SearchBox from './components/SearchBox';
import SettingsModal from './components/SettingsModal';
import Sidebar from './components/Sidebar';
import TopBar from './components/TopBar';
import { buildDemoDataset } from './data/demoCatalog';
import { placeNode } from './data/layout';
import { UNIVERSES } from './data/universes';
import { useSettings } from './hooks/useSettings';
import { clearSnapshot } from './services/datasetStore';
import MapCanvas, { type MapHandle } from './map/MapCanvas';
import { computeSimilarLinks } from './map/similarity';
import type { UniverseGroup } from './map/renderer';
import {
  buildRemoteDataset,
  fetchUniverseTitles,
  loadNodeDetail,
  nodeFromRemote,
  type DetailResult,
} from './services/catalog';
import type {
  CompanySearchResult,
  Filters,
  MapData,
  MediaMode,
  RemoteSearchResult,
  TitleNode,
  UniverseDef,
} from './types';

interface ToastState {
  id: number;
  message: string;
  tone: 'info' | 'error';
}

const INITIAL_FILTERS: Filters = {
  genres: [],
  genreMode: 'or',
  language: 'all',
  country: 'all',
};

function matchesUniverse(node: TitleNode, universe: UniverseDef): boolean {
  if (universe.id.startsWith('studio:')) return node.studios.includes(universe.name);
  if (node.universeId === universe.id) return true;
  // Movements are defined by original language rather than a company or collection.
  return Boolean(universe.language) && node.language === universe.language;
}

export default function App() {
  const demoRef = useRef<MapData | null>(null);
  if (!demoRef.current) demoRef.current = buildDemoDataset();

  const { settings, save, clearKeys } = useSettings();
  const [catalog, setCatalog] = useState<MapData>(demoRef.current);
  const [mode, setMode] = useState<MediaMode>('movies');
  const [filters, setFilters] = useState<Filters>(INITIAL_FILTERS);
  const [selectedUniverseIds, setSelectedUniverseIds] = useState<string[]>([]);
  const [customUniverses, setCustomUniverses] = useState<UniverseDef[]>([]);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DetailResult | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [showScores, setShowScores] = useState(true);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [indexing, setIndexing] = useState({ active: false, progress: 0, count: 0 });
  /** Bumped when the view should refit; streaming updates do not move the camera. */
  const [fitToken, setFitToken] = useState(0);
  /** Bumped when the saved catalogue should be discarded and recrawled. */
  const [catalogVersion, setCatalogVersion] = useState(0);
  const [universeLoading, setUniverseLoading] = useState(false);
  const mapRef = useRef<MapHandle | null>(null);
  const nodesRef = useRef<TitleNode[]>(catalog.nodes);
  nodesRef.current = catalog.nodes;
  const toastTimer = useRef<number | null>(null);
  const detailRequest = useRef(0);

  const pushToast = useCallback((message: string, tone: 'info' | 'error' = 'info') => {
    setToast({ id: Date.now(), message, tone });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4400);
  }, []);

  useEffect(
    () => () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    },
    [],
  );

  const allUniverses = useMemo<UniverseDef[]>(
    () => [...UNIVERSES, ...customUniverses],
    [customUniverses],
  );

  const focusNode = useMemo(
    () => (focusId ? catalog.nodes.find((node) => node.id === focusId) ?? null : null),
    [focusId, catalog.nodes],
  );

  const selectedUniverseDefs = useMemo(
    () => allUniverses.filter((universe) => selectedUniverseIds.includes(universe.id)),
    [allUniverses, selectedUniverseIds],
  );

  /** Media-mode scope, so universe counts agree with what the map draws. */
  const inMode = useCallback(
    (node: TitleNode): boolean => {
      if (mode === 'movies') return node.mediaType === 'movie';
      if (mode === 'tv') return node.mediaType === 'tv';
      return true;
    },
    [mode],
  );

  const isMatch = useCallback(
    (node: TitleNode): boolean => {
      if (mode === 'movies' && node.mediaType !== 'movie') return false;
      if (mode === 'tv' && node.mediaType !== 'tv') return false;

      if (mode === 'universes') {
        const inUniverse =
          selectedUniverseIds.length > 0
            ? selectedUniverseDefs.some((universe) => matchesUniverse(node, universe))
            : allUniverses.some((universe) => matchesUniverse(node, universe));
        if (!inUniverse) return false;
      }

      if (selectedUniverseIds.length > 0) {
        const inSelection = selectedUniverseDefs.some((universe) => matchesUniverse(node, universe));
        if (!inSelection) return false;
      }

      if (filters.genres.length > 0) {
        const hit =
          filters.genreMode === 'and'
            ? filters.genres.every((genre) => node.genres.includes(genre))
            : filters.genres.some((genre) => node.genres.includes(genre));
        if (!hit) return false;
      }

      if (filters.language !== 'all' && node.language !== filters.language) return false;
      if (filters.country !== 'all' && node.country !== filters.country) return false;

      return true;
    },
    [mode, selectedUniverseIds, selectedUniverseDefs, allUniverses, filters],
  );

  const matches = useMemo(() => {
    const flags = new Uint8Array(catalog.nodes.length);
    for (let i = 0; i < catalog.nodes.length; i += 1) {
      flags[i] = isMatch(catalog.nodes[i]) ? 1 : 0;
    }
    return flags;
  }, [catalog.nodes, isMatch]);

  const matchCount = useMemo(() => {
    let count = 0;
    for (let i = 0; i < matches.length; i += 1) count += matches[i];
    return count;
  }, [matches]);

  const links = useMemo(
    () => (focusNode ? computeSimilarLinks(catalog.nodes, focusNode, 14) : []),
    [catalog.nodes, focusNode],
  );

  const universeGroupData = useMemo<UniverseGroup[]>(
    () =>
      selectedUniverseDefs
        .map((universe) => ({
          universe,
          members: catalog.nodes.filter((node) => matchesUniverse(node, universe)),
        }))
        .filter((group) => group.members.length > 0),
    [selectedUniverseDefs, catalog.nodes],
  );

  const universeMemberIds = useMemo(() => {
    const ids = new Set<string>();
    for (const group of universeGroupData) {
      for (const member of group.members) ids.add(member.id);
    }
    return ids;
  }, [universeGroupData]);

  const universeCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const universe of allUniverses) {
      counts[universe.id] = catalog.nodes.filter(
        (node) => inMode(node) && matchesUniverse(node, universe),
      ).length;
    }
    return counts;
  }, [allUniverses, catalog.nodes, inMode]);

  /* ---------------- catalogue mutations ---------------- */

  const applyPatch = useCallback((nodeId: string, patch: Partial<TitleNode>) => {
    setCatalog((prev) => ({
      ...prev,
      nodes: prev.nodes.map((node) => (node.id === nodeId ? { ...node, ...patch } : node)),
    }));
  }, []);

  const addNodes = useCallback((incoming: TitleNode[]) => {
    setCatalog((prev) => {
      const existing = new Set(prev.nodes.map((node) => node.id));
      const fresh = incoming.filter((node) => !existing.has(node.id));
      if (fresh.length === 0) return prev;
      fresh.forEach((node) => {
        if (node.x === 0 && node.y === 0) placeNode(node);
      });
      return { ...prev, nodes: [...prev.nodes, ...fresh] };
    });
  }, []);

  const openNode = useCallback(
    (node: TitleNode) => {
      let target = nodesRef.current.find((candidate) => candidate.id === node.id) ?? node;
      if (!nodesRef.current.some((candidate) => candidate.id === node.id)) {
        target = { ...node };
        placeNode(target);
        addNodes([target]);
      }
      setFocusId(target.id);
      const narrow = typeof window !== 'undefined' && window.innerWidth <= 980;
      const peers = computeSimilarLinks(nodesRef.current, target, 14).map((link) => link.node);
      mapRef.current?.focusNetwork(target, peers, {
        shiftRightPx: narrow ? 0 : 330,
        minZoom: 0.16,
        maxZoom: 1.05,
      });
    },
    [addNodes],
  );

  const selectNodeFromSearch = useCallback(
    (node: TitleNode) => {
      if (mode !== 'universes') {
        const nextMode: MediaMode = node.mediaType === 'tv' ? 'tv' : 'movies';
        if (nextMode !== mode) {
          setMode(nextMode);
          setSelectedUniverseIds([]);
        }
      }
      openNode(node);
    },
    [mode, openNode],
  );

  /* ---------------- live data ---------------- */

  useEffect(() => {
    const key = settings.tmdbKey.trim();
    if (!key) {
      setCatalog(demoRef.current as MapData);
      setIndexing({ active: false, progress: 0, count: 0 });
      setSelectedUniverseIds((prev) => prev.filter((id) => UNIVERSES.some((universe) => universe.id === id)));
      return;
    }

    let cancelled = false;
    setIndexing({ active: true, progress: 0, count: 0 });
    /** Paints whatever is cached the moment the page opens. */
    const showCached = (nodes: TitleNode[], label: string) => {
      if (cancelled || nodes.length === 0) return;
      setCatalog({ nodes, source: 'tmdb', label });
      setIndexing({ active: true, progress: 0, count: nodes.length });
      setFitToken((token) => token + 1);
    };
    buildRemoteDataset(key, {
      force: catalogVersion > 0,
      onSeed: showCached,
      onPartial: (nodes: TitleNode[], fraction: number, count: number) => {
        if (cancelled) return;
        // Streaming slices keep the camera still; the final set refits once.
        setCatalog({ nodes, source: 'tmdb', label: `${count.toLocaleString()} titles · live TMDB` });
        setIndexing({ active: true, progress: fraction, count });
      },
      onProgress: (fraction: number, count: number) => {
        if (!cancelled) setIndexing({ active: true, progress: fraction, count });
      },
    })
      .then((data) => {
        if (cancelled) return;
        setCatalog(data);
        setIndexing({ active: false, progress: 1, count: data.nodes.length });
        setFocusId(null);
        setDetail(null);
        setFitToken((token) => token + 1);
        pushToast(`Indexed ${data.nodes.length.toLocaleString()} titles from TMDB`);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setIndexing({ active: false, progress: 0, count: 0 });
        pushToast(
          error instanceof Error ? error.message : 'TMDB indexing failed — staying in demo mode',
          'error',
        );
      });

    return () => {
      cancelled = true;
    };
  }, [settings.tmdbKey, catalogVersion, pushToast]);

  /* ---------------- details ---------------- */

  useEffect(() => {
    const node = focusNode;
    if (!node) {
      setDetail(null);
      setDetailLoading(false);
      return;
    }
    if (!node.tmdbId || !settings.tmdbKey.trim()) {
      setDetail(null);
      return;
    }
    const requestId = detailRequest.current + 1;
    detailRequest.current = requestId;
    setDetail(null);
    setDetailLoading(true);
    loadNodeDetail(node, settings)
      .then((result) => {
        if (detailRequest.current !== requestId) return;
        setDetail(result);
        if (Object.keys(result.patch).length > 0) applyPatch(node.id, result.patch);
      })
      .catch((error: unknown) => {
        if (detailRequest.current !== requestId) return;
        pushToast(error instanceof Error ? error.message : 'Could not load title details', 'error');
      })
      .finally(() => {
        if (detailRequest.current === requestId) setDetailLoading(false);
      });
    // focusNode is intentionally tracked by id only to avoid refetch loops after patching.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId, settings.tmdbKey, settings.omdbKey, applyPatch, pushToast]);

  /* ---------------- universes ---------------- */

  const fitMembers = useCallback((members: TitleNode[]) => {
    if (members.length === 0) return;
    setFocusId(null);
    window.setTimeout(() => mapRef.current?.fitNodes(members), 40);
  }, []);

  const toggleUniverse = useCallback(
    (universeId: string) => {
      const universe = allUniverses.find((entry) => entry.id === universeId);
      const selecting = !selectedUniverseIds.includes(universeId);
      setSelectedUniverseIds((prev) =>
        prev.includes(universeId) ? prev.filter((id) => id !== universeId) : [...prev, universeId],
      );
      if (!universe || !selecting) return;

      const members = nodesRef.current.filter(
        (node) => inMode(node) && matchesUniverse(node, universe),
      );
      if (members.length > 0) {
        fitMembers(members);
        return;
      }

      const key = settings.tmdbKey.trim();
      if (!key || (!universe.companyId && !universe.collectionId)) return;

      setUniverseLoading(true);
      fetchUniverseTitles(key, universe)
        .then((titles) => {
          const placed = titles.map((title) => ({ ...title }));
          placed.forEach(placeNode);
          addNodes(placed);
          if (placed.length > 0) {
            pushToast(`${universe.name}: ${placed.length} titles indexed`);
            fitMembers(placed);
          } else {
            pushToast(`No indexed titles found for ${universe.name}`, 'error');
          }
        })
        .catch((error: unknown) => {
          pushToast(error instanceof Error ? error.message : 'Could not load this universe', 'error');
        })
        .finally(() => setUniverseLoading(false));
    },
    [
      allUniverses,
      selectedUniverseIds,
      fitMembers,
      settings.tmdbKey,
      addNodes,
      pushToast,
      inMode,
    ],
  );

  const selectUniverseFromSearch = useCallback(
    (universe: UniverseDef) => {
      setMode('universes');
      if (!allUniverses.some((entry) => entry.id === universe.id)) {
        setCustomUniverses((prev) => [...prev, universe]);
      }
      if (!selectedUniverseIds.includes(universe.id)) {
        setSelectedUniverseIds((prev) => [...prev, universe.id]);
      }
      const members = nodesRef.current.filter(
        (node) => inMode(node) && matchesUniverse(node, universe),
      );
      if (members.length > 0) fitMembers(members);
    },
    [allUniverses, selectedUniverseIds, fitMembers, inMode],
  );

  const selectStudioFromSearch = useCallback(
    (studio: string) => {
      const pseudo: UniverseDef = {
        id: `studio:${studio}`,
        name: studio,
        short: studio,
        color: '#8FD3FF',
        description: `Production studio · ${studio}`,
        kind: 'studio',
      };
      setCustomUniverses((prev) => (prev.some((entry) => entry.id === pseudo.id) ? prev : [...prev, pseudo]));
      setSelectedUniverseIds((prev) => (prev.includes(pseudo.id) ? prev : [...prev, pseudo.id]));
      const members = nodesRef.current.filter((node) => node.studios.includes(studio));
      pushToast(`${studio}: ${members.length} titles highlighted`);
      fitMembers(members);
    },
    [fitMembers, pushToast],
  );

  const selectCompany = useCallback(
    (company: CompanySearchResult) => {
      const key = settings.tmdbKey.trim();
      if (!key) {
        setSettingsOpen(true);
        return;
      }
      const universe: UniverseDef = {
        id: `company-${company.id}`,
        name: company.name,
        short: company.name,
        color: '#8FD3FF',
        description: `TMDB production company #${company.id}`,
        kind: 'studio',
        companyId: company.id,
      };
      setCustomUniverses((prev) => (prev.some((entry) => entry.id === universe.id) ? prev : [...prev, universe]));
      setSelectedUniverseIds((prev) => (prev.includes(universe.id) ? prev : [...prev, universe.id]));
      setMode('universes');
      setUniverseLoading(true);
      fetchUniverseTitles(key, universe)
        .then((titles) => {
          const placed = titles.map((title) => ({ ...title }));
          placed.forEach(placeNode);
          addNodes(placed);
          pushToast(`${company.name}: ${placed.length} titles indexed`);
          fitMembers(placed);
        })
        .catch((error: unknown) => {
          pushToast(error instanceof Error ? error.message : 'Company lookup failed', 'error');
        })
        .finally(() => setUniverseLoading(false));
    },
    [settings.tmdbKey, addNodes, fitMembers, pushToast],
  );

  const selectCollection = useCallback(
    (collection: { id: number; name: string }) => {
      const key = settings.tmdbKey.trim();
      if (!key) {
        setSettingsOpen(true);
        return;
      }
      const universe: UniverseDef = {
        id: `collection-${collection.id}`,
        name: collection.name,
        short: collection.name,
        color: '#F5B971',
        description: `TMDB collection #${collection.id}`,
        kind: 'universe',
        collectionId: collection.id,
      };
      setCustomUniverses((prev) => (prev.some((entry) => entry.id === universe.id) ? prev : [...prev, universe]));
      setSelectedUniverseIds((prev) => (prev.includes(universe.id) ? prev : [...prev, universe.id]));
      setMode('universes');
      setUniverseLoading(true);
      fetchUniverseTitles(key, universe)
        .then((titles) => {
          const placed = titles.map((title) => ({ ...title }));
          placed.forEach(placeNode);
          addNodes(placed);
          pushToast(`${collection.name}: ${placed.length} titles indexed`);
          fitMembers(placed);
        })
        .catch((error: unknown) => {
          pushToast(error instanceof Error ? error.message : 'Collection lookup failed', 'error');
        })
        .finally(() => setUniverseLoading(false));
    },
    [settings.tmdbKey, addNodes, fitMembers, pushToast],
  );

  /* ---------------- search: remote ---------------- */

  const selectRemoteResult = useCallback(
    (result: RemoteSearchResult) => {
      const node = nodeFromRemote({
        tmdbId: result.tmdbId,
        mediaType: result.mediaType,
        title: result.title,
        originalTitle: result.title,
        year: result.year,
        genreIds: result.genreIds,
        language: result.language,
        overview: result.overview,
        rating: result.voteAverage,
        votes: 0,
        popularity: result.popularity,
        posterPath: result.posterPath,
        backdropPath: result.backdropPath,
      });
      placeNode(node);
      addNodes([node]);
      openNode(node);
      pushToast(`Added “${node.title}” to the map`);
    },
    [addNodes, openNode, pushToast],
  );

  /* ---------------- mode & keyboard ---------------- */

  const changeMode = useCallback((next: MediaMode) => {
    setMode(next);
    setFocusId(null);
    if (next !== 'universes') setSelectedUniverseIds([]);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;

      if (event.key === 'Escape') {
        if (settingsOpen) setSettingsOpen(false);
        else if (sidebarOpen) setSidebarOpen(false);
        else if (focusId) setFocusId(null);
        return;
      }
      if (typing) return;

      if (event.key === 'l' || event.key === 'L') {
        event.preventDefault();
        setShowLabels((value) => !value);
      } else if (event.key === '/') {
        event.preventDefault();
        document.querySelector<HTMLInputElement>('.search input')?.focus();
      } else if (event.key === '+' || event.key === '=') {
        mapRef.current?.zoomBy(1.35);
      } else if (event.key === '-' || event.key === '_') {
        mapRef.current?.zoomBy(1 / 1.35);
      } else if (event.key === '0') {
        mapRef.current?.reset();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focusId, settingsOpen, sidebarOpen]);

  /* ---------------- render ---------------- */

  const hasTmdbKey = Boolean(settings.tmdbKey.trim());
  const hasOmdbKey = Boolean(settings.omdbKey.trim());
  const datasetKey = `${catalog.source}:${fitToken}`;

  return (
    <div className={`app-shell${focusNode ? ' has-inspector' : ''}`}>
      <TopBar
        search={
          <SearchBox
            nodes={catalog.nodes}
            universes={allUniverses}
            tmdbKey={settings.tmdbKey}
            onSelectNode={selectNodeFromSearch}
            onSelectUniverse={selectUniverseFromSearch}
            onSelectStudio={selectStudioFromSearch}
            onRemoteSelect={selectRemoteResult}
          />
        }
        showLabels={showLabels}
        showScores={showScores}
        onToggleLabels={() => setShowLabels((value) => !value)}
        onToggleScores={() => setShowScores((value) => !value)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenSidebar={() => setSidebarOpen(true)}
        liveConnected={hasTmdbKey && catalog.source === 'tmdb'}
        matchCount={matchCount}
      />

      <div className="app-body">
        <Sidebar
          mode={mode}
          onModeChange={changeMode}
          filters={filters}
          onFiltersChange={setFilters}
          matchCount={matchCount}
          totalCount={catalog.nodes.length}
          universes={allUniverses}
          universeCounts={universeCounts}
          selectedUniverseIds={selectedUniverseIds}
          onToggleUniverse={toggleUniverse}
          onClearUniverses={() => setSelectedUniverseIds([])}
          tmdbKey={settings.tmdbKey}
          onSelectCompany={selectCompany}
          onSelectCollection={selectCollection}
          onOpenSettings={() => setSettingsOpen(true)}
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          datasetSource={catalog.source}
        />

        {sidebarOpen && <button type="button" className="sidebar-scrim" aria-label="Close filters" onClick={() => setSidebarOpen(false)} />}

        <main className="map-stage">
          <MapCanvas
            ref={mapRef}
            nodes={catalog.nodes}
            matches={matches}
            focus={focusNode}
            links={links}
            showLabels={showLabels}
            showScores={showScores}
            universeGroups={universeGroupData}
            universeMemberIds={universeMemberIds}
            datasetKey={datasetKey}
            onSelect={openNode}
            onClearFocus={() => setFocusId(null)}
          />

          <div className="stage-top">
            {selectedUniverseDefs.length > 0 && (
              <div className="stage-chips">
                {selectedUniverseDefs.map((universe) => (
                  <button
                    key={universe.id}
                    type="button"
                    className="stage-chip"
                    style={{ '--chip-color': universe.color } as React.CSSProperties}
                    onClick={() => toggleUniverse(universe.id)}
                    title={`Remove ${universe.name}`}
                  >
                    <span className="stage-chip__dot" />
                    {universe.short}
                    <span className="stage-chip__count">{universeCounts[universe.id] ?? 0}</span>
                    <span aria-hidden="true">×</span>
                  </button>
                ))}
              </div>
            )}
            {(filters.genres.length > 0 ||
              filters.language !== 'all' ||
              filters.country !== 'all' ||
              mode !== 'movies') && (
              <button
                type="button"
                className="stage-clear-filters"
                onClick={() => {
                  setFilters(INITIAL_FILTERS);
                  setMode('movies');
                  setSelectedUniverseIds([]);
                }}
              >
                Reset filters
              </button>
            )}
          </div>

          {indexing.active && (
            <div className="indexing-pill">
              <span className="spinner" />
              <div>
                <strong>Indexing TMDB</strong>
                <span>{indexing.count.toLocaleString()} titles · {Math.round(indexing.progress * 100)}%</span>
              </div>
              <span className="indexing-pill__bar">
                <span style={{ width: `${Math.max(4, indexing.progress * 100)}%` }} />
              </span>
            </div>
          )}

          {universeLoading && (
            <div className="indexing-pill indexing-pill--small">
              <span className="spinner" />
              <strong>Loading universe…</strong>
            </div>
          )}

          {matchCount === 0 && !indexing.active && (
            <div className="empty-state">
              <h2>No titles in this corner of the map</h2>
              <p>Loosen the genre match mode, clear the language or country filter, or reset the view.</p>
              <button
                type="button"
                className="primary-button"
                onClick={() => {
                  setFilters(INITIAL_FILTERS);
                  setSelectedUniverseIds([]);
                  setMode('movies');
                }}
              >
                Reset all filters
              </button>
            </div>
          )}
        </main>
      </div>

      <footer className="statusbar">
        <div className="statusbar__left">
          <span className={`dataset-pill dataset-pill--${catalog.source}`}>
            {catalog.source === 'tmdb' ? 'Live TMDB' : 'Demo catalogue'}
          </span>
          <span className="statusbar__label">{catalog.label}</span>
          {!hasTmdbKey && (
            <button type="button" className="statusbar__link" onClick={() => setSettingsOpen(true)}>
              Add a TMDB key
            </button>
          )}
        </div>
        <div className="statusbar__center">
          <span className="statusbar__hint">Drag to pan · Scroll to zoom · Click a node · L labels · / search</span>
        </div>
        <div className="statusbar__right">
          <span>This product uses the TMDB API but is not endorsed or certified by TMDB.</span>
        </div>
      </footer>

      {focusNode && (
        <>
          <button
            type="button"
            className="inspector-scrim"
            aria-label="Close details"
            onClick={() => setFocusId(null)}
          />
          <Inspector
            node={focusNode}
            detail={detail}
            detailLoading={detailLoading}
            links={links}
            onClose={() => setFocusId(null)}
            onOpenNode={openNode}
            onFocusOnMap={() => mapRef.current?.focusOnNode(focusNode, { zoom: 1.15, shiftRightPx: 330 })}
            onOpenSettings={() => setSettingsOpen(true)}
            hasTmdbKey={hasTmdbKey}
            hasOmdbKey={hasOmdbKey}
          />
        </>
      )}

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        datasetLabel={catalog.label}
        onClose={() => setSettingsOpen(false)}
        onSave={save}
        onClearKeys={clearKeys}
        onClearData={() => {
          void clearSnapshot();
          setCatalogVersion((version) => version + 1);
          pushToast('Cached catalogue cleared — rebuilding from TMDB');
        }}
      />

      {toast && (
        <div className={`toast${toast.tone === 'error' ? ' toast--error' : ''}`} role="status" key={toast.id}>
          {toast.message}
        </div>
      )}
    </div>
  );
}
