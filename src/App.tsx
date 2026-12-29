import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BlogPost, CastingADream, ChecklistCollection, Game, GalleryEntry, GotcData, GameConsole, GotmMonth, Query, ShrineCatalogue, SortKey, Vinyl } from './types';
import { DEFAULT_QUERY, SORT_LABELS, applyQuery, matchedIncludes, sortPreset, lastPlayedKeys, paramsToQuery, queryToParams } from './lib/query';
import { Filters } from './components/Filters';
import { SortBuilder } from './components/SortBuilder';
import { TimeMachine } from './components/TimeMachine';
import { GridView } from './components/GridView';
import { TableView } from './components/TableView';
import { ShelfView, shelfOrder } from './components/ShelfView';
import { GameDetail } from './components/GameDetail';
import { GameForm } from './components/GameForm';
import { ImageManager, type ImageOps } from './components/ImageManager';
import { GotmView } from './components/GotmView';
import { GotcView } from './components/GotcView';
import { GalleryView } from './components/GalleryView';
import { ChecklistView } from './components/ChecklistView';
import { VinylView } from './components/VinylView';
import { ConsolesView } from './components/ConsolesView';
import { BlogView } from './components/BlogView';
import { CastingADreamView } from './components/CastingADreamView';
import { Rules } from './components/Rules';
import { WhatsNew } from './components/WhatsNew';
import { Snow } from './components/Snow';
import { EffectsMenu, useEffectChoice } from './components/EffectsMenu';
import { Rain, Storm } from './components/effects/Rain';
import { Sakura } from './components/effects/Sakura';
import { Leaves } from './components/effects/Leaves';
import { Fireworks } from './components/effects/Fireworks';
import { Fireflies } from './components/effects/Fireflies';
import { Crt } from './components/effects/Crt';
// The map carries the world's country shapes, so it's only loaded when opened.
const MapView = lazy(() => import('./components/MapView'));
const StatsView = lazy(() => import('./components/StatsView'));
const TimelineView = lazy(() => import('./components/TimelineView'));
const PlayView = lazy(() => import('./components/PlayView'));
const BacklogView = lazy(() => import('./components/BacklogView'));
// A shrine page and its catalogue are both only fetched when the tab is opened.
const ShrineView = lazy(() => import('./components/ShrineView'));
const OfficersView = lazy(() => import('./components/OfficersView'));
const TrophiesView = lazy(() => import('./components/TrophiesView'));
// The room builds a 3D scene and pulls in three.js, so it only loads when you walk into it.
const RoomView = lazy(() => import('./components/RoomView'));
// The screensaver runs pictures continuously, so it's only fetched when the channel is turned on.
const ScreensaverView = lazy(() => import('./components/ScreensaverView'));
// The browser is a room of its own, loaded when the card goes in.
const MemoryCardView = lazy(() => import('./components/MemoryCardView'));
import { api, detectEditing } from './lib/api';
import type { OfficerGame } from './lib/officers';
import type { PsnTrophies, TrophyLists } from './lib/trophies';
import { createLinker } from './lib/links';
import { formatMonthYear } from './lib/format';
import { matchLauncherGames, withLauncherPlaytime } from './lib/castingADream';
import { findChanges, loadSnapshot, saveSnapshot, type ChangeGroup, type ChangeTab } from './lib/whatsNew';

type GameTab = 'collection' | 'backlog' | 'gotm' | 'gotc' | 'stats' | 'timeline' | 'trophies' | 'gallery' | 'map' | 'consoles' | 'blog' | 'casting-a-dream' | 'warriors' | 'officers' | 'pantheon' | 'room' | 'screensaver' | 'memory-card' | 'guess';
/** Collections that aren't games. Each one is public/data/<id>.json. */
/** The owner's PriceCharting collection, linked from the header. */
const CONTRIBUTE_URL = 'https://www.paypal.me/StevanRadovanovic';
const PRICECHARTING_URL = 'https://www.pricecharting.com/offers?seller=dv636ks6lcmgdlb7pcyszkqvi4&status=collection';

const OTHER_COLLECTIONS = [
  { id: 'dylan-dog', label: 'Dylan Dog' },
  { id: 'vinyl', label: 'Vinyl' },
] as const;
type OtherTab = (typeof OTHER_COLLECTIONS)[number]['id'];
type Tab = GameTab | OtherTab;
const isOther = (t: Tab): t is OtherTab => OTHER_COLLECTIONS.some((c) => c.id === t);
const TABS: { id: GameTab; label: string }[] = [
  { id: 'collection', label: 'Collection' },
  { id: 'gotm', label: 'Game of the Month' },
  { id: 'gotc', label: 'Awards' },
  { id: 'stats', label: 'Stats' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'trophies', label: 'Trophies' },
  { id: 'gallery', label: 'Gallery' },
  { id: 'map', label: 'Map' },
  { id: 'consoles', label: 'Consoles' },
  { id: 'blog', label: 'Blog' },
  { id: 'backlog', label: 'Backlog' },
  { id: 'casting-a-dream', label: 'Casting a Dream' },
  { id: 'warriors', label: 'Musou Shrine' },
  { id: 'officers', label: 'Musou Officers' },
  { id: 'pantheon', label: 'The Pantheon' },
  { id: 'room', label: '3D Room Tour' },
  { id: 'screensaver', label: 'Screensaver' },
  { id: 'memory-card', label: 'Memory Card' },
  { id: 'guess', label: 'Play' },
];
/** Desktop: how many sections stay in the tab row before the first measurement. After that, as many as fit; the rest live in the More menu. */
const PINNED = 6;

/** This month, the point the time machine opens at before you drag it back. */
const thisMonth = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;

const tabLabel = (t: Tab) => [...TABS, ...OTHER_COLLECTIONS].find((x) => x.id === t)!.label;
const tabFromUrl = (): Tab => {
  const t = new URLSearchParams(location.search).get('tab');
  return TABS.some((x) => x.id === t) || OTHER_COLLECTIONS.some((c) => c.id === t) ? (t as Tab) : 'collection';
};

/** Fetches a JSON file from public/data the first time it's needed. */
function useDataFile<T>(file: string, needed: boolean): { data: T | null; error: string | null; setData: (data: T) => void } {
  const [state, setState] = useState<{ data: T | null; error: string | null }>({ data: null, error: null });
  const [started, setStarted] = useState(false);
  useEffect(() => {
    if (!needed || started) return;
    setStarted(true);
    fetch(`${import.meta.env.BASE_URL}data/${file}`, { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((data) => setState({ data, error: null }))
      .catch((e) => setState({ data: null, error: String(e) }));
  }, [file, needed, started]);
  const setData = useCallback((data: T) => setState({ data, error: null }), []);
  return { ...state, setData };
}

const GAME_IMAGE_OPS: ImageOps<Game> = { add: api.addImage, remove: api.removeImage, setCover: api.setCover };

type Modal = { kind: 'detail' | 'edit' | 'images'; id: number } | { kind: 'new' } | null;

export default function App() {
  const [storedGames, setGames] = useState<Game[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState<Query>(() => paramsToQuery(location.search));
  const [effect, setEffect] = useEffectChoice();
  const [modal, setModal] = useState<Modal>(null);
  const [editable, setEditable] = useState(false);
  const [editingChecked, setEditingChecked] = useState(false);
  const [whatsNew, setWhatsNew] = useState<ChangeGroup[] | null>(null);
  // An item picked in the What's new pop-up, for its tab to open or scroll to.
  const [focus, setFocus] = useState<{ tab: Tab; id: number | string } | null>(null);
  const clearFocus = useCallback(() => setFocus(null), []);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [tab, setTab] = useState<Tab>(tabFromUrl);
  const [menuOpen, setMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const publish = async () => {
    setPublishing(true);
    try {
      const { committed } = await api.publish();
      alert(committed ? 'Committed and pushed. The site will update in a few minutes.' : 'Nothing new to commit; pushed anything pending.');
    } catch (e) {
      alert(`Couldn't publish: ${e instanceof Error ? e.message : e}`);
    } finally {
      setPublishing(false);
    }
  };
  const menuRef = useRef<HTMLElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  // Desktop tab row: every label is measured once in a hidden copy, then the row keeps as many as its width holds.
  // A callback ref: the row only appears once the collection has loaded.
  const measureRef = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(PINNED);
  const tabsObserver = useRef<ResizeObserver | null>(null);
  const tabsRef = useCallback((row: HTMLDivElement | null) => {
    tabsObserver.current?.disconnect();
    tabsObserver.current = null;
    const measure = measureRef.current;
    if (!row || !measure) return;
    const fit = () => {
      const widths = [...measure.children].map((b) => (b as HTMLElement).offsetWidth);
      if (!widths[0]) return; // Hidden (the phone layout): keep what we have.
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
      let used = 0;
      let n = 0;
      while (n < widths.length && used + widths[n] <= row.clientWidth) used += widths[n++] + gap;
      setPinned(Math.max(1, n));
    };
    fit();
    tabsObserver.current = new ResizeObserver(fit);
    tabsObserver.current.observe(row);
    document.fonts?.ready.then(fit);
  }, []);
  const PINNED_TABS = TABS.slice(0, pinned);
  const MORE_TABS = TABS.slice(pinned);
  // On the published site everything is loaded, to tell visitors what changed since their last visit.
  const checkChanges = editingChecked && !editable;
  // Always loaded: a game's Last played comes from Game of the Month, and the year editor fills stats from it.
  const gotm = useDataFile<GotmMonth[]>('gotm.json', true);
  // The timeline is built from awards, pictures and posts as well.
  const gotc = useDataFile<GotcData>('gotc.json', tab === 'gotc' || tab === 'timeline' || checkChanges);
  const gallery = useDataFile<GalleryEntry[]>('gallery.json', tab === 'gallery' || tab === 'timeline' || checkChanges);
  const dylanDog = useDataFile<ChecklistCollection>('dylan-dog.json', tab === 'dylan-dog' || checkChanges);
  const vinyl = useDataFile<Vinyl[]>('vinyl.json', tab === 'vinyl' || checkChanges);
  const consoles = useDataFile<GameConsole[]>('consoles.json', tab === 'consoles' || tab === 'gotc' || checkChanges);
  const blog = useDataFile<BlogPost[]>('blog.json', tab === 'blog' || tab === 'timeline' || checkChanges);
  // Always loaded: the launcher's play time replaces the recorded one for the games it plays.
  const castingADream = useDataFile<CastingADream>('casting-a-dream.json', true);
  // Only the shrine pages need their catalogues, and they're long lists.
  const warriors = useDataFile<ShrineCatalogue>('warriors.json', tab === 'warriors');
  const officers = useDataFile<OfficerGame[]>('officers.json', tab === 'officers');
  // The sets wait for the first opened game, which links to its trophies; the trophies themselves for the pages that show them.
  const trophies = useDataFile<PsnTrophies>('trophies.json', tab === 'trophies' || tab === 'timeline' || tab === 'screensaver' || modal !== null);
  const trophyLists = useDataFile<TrophyLists>('trophy-lists.json', tab === 'trophies' || tab === 'timeline' || tab === 'screensaver');
  const pantheon = useDataFile<ShrineCatalogue>('pantheon.json', tab === 'pantheon');
  const games = useMemo(() => storedGames && withLauncherPlaytime(storedGames, castingADream.data), [storedGames, castingADream.data]);
  /** Collection games with trophies in the launcher. */
  const launcherTrophies = useMemo(() => {
    if (!games || !castingADream.data) return new Set<number>();
    return new Set([...matchLauncherGames(castingADream.data, games)].filter(([lg]) => lg.trophies?.length).map(([, g]) => g.id));
  }, [games, castingADream.data]);
  const psn = useMemo(() => trophies.data && trophyLists.data && { sets: trophies.data, lists: trophyLists.data }, [trophies.data, trophyLists.data]);
  /** Collection games with trophies on PSN. */
  const psnTrophies = useMemo(() => new Set(trophies.data?.sets.flatMap((s) => s.games)), [trophies.data]);

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/games.json`, { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(setGames)
      .catch((e) => setError(String(e)));
    detectEditing().then((on) => (setEditable(on), setEditingChecked(true)));
  }, []);

  // Compares the collection with the visitor's last visit. A first visit only saves it.
  const changesChecked = useRef(false);
  useEffect(() => {
    if (!checkChanges || changesChecked.current) return;
    if (!games || !gotm.data || !gotc.data || !gallery.data || !dylanDog.data || !vinyl.data || !consoles.data || !blog.data) return;
    changesChecked.current = true;
    const now = {
      games,
      gotm: gotm.data,
      gotc: gotc.data,
      gallery: gallery.data,
      dylanDog: dylanDog.data,
      vinyl: vinyl.data,
      consoles: consoles.data,
      blog: blog.data.filter((p) => !p.draft),
    };
    const before = loadSnapshot();
    saveSnapshot(now);
    if (!before) return;
    const groups = findChanges(before, now);
    if (groups.length) setWhatsNew(groups);
  }, [checkChanges, games, gotm.data, gotc.data, gallery.data, dylanDog.data, vinyl.data, consoles.data, blog.data]);

  // The sort menu is a <details>, which only closes on its own summary: shut it on an
  // outside click or Escape like any other pop-over.
  const sortMenu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      const el = sortMenu.current;
      if (el?.open && !el.contains(e.target as Node)) el.open = false;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !sortMenu.current?.open) return;
      sortMenu.current.open = false;
      sortMenu.current.querySelector('summary')?.focus();
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('focusin', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('focusin', close);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  // Switching tabs adds a history entry, so Back and Forward move between tabs.
  // Filter, sort and search changes only update the current entry.
  const pushNext = useRef(false);
  const goTo = (next: Tab) => {
    setMenuOpen(false);
    setMoreOpen(false);
    if (next !== tab) pushNext.current = true;
    setTab(next);
    scrollTo(0, 0);
  };

  useEffect(() => {
    // A review playing on the Awards tab (see GotcView) stays in the link.
    const review = tab === 'gotc' ? new URLSearchParams(location.search).get('review') : null;
    const params = tab === 'collection' ? queryToParams(query) : `tab=${tab}${review ? `&review=${review}` : ''}`;
    const push = pushNext.current;
    pushNext.current = false;
    if (location.search === (params ? `?${params}` : '')) return;
    history[push ? 'pushState' : 'replaceState'](null, '', params ? `?${params}` : location.pathname);
  }, [query, tab]);

  // The phone menu and the desktop More menu close on a tap outside them or Escape.
  useEffect(() => {
    if (!menuOpen && !moreOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
      if (!moreRef.current?.contains(e.target as Node)) setMoreOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setMenuOpen(false);
      setMoreOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen, moreOpen]);

  // Back and Forward: show the tab (and, for the collection, the filters) the URL describes.
  useEffect(() => {
    const onPop = () => {
      const next = tabFromUrl();
      setTab(next);
      setMenuOpen(false);
      if (next === 'collection') setQuery(paramsToQuery(location.search));
      setModal(null);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const link = useMemo(() => createLinker(games ?? []), [games]);

  const lastPlayed = useMemo(() => lastPlayedKeys(gotm.data ?? [], link), [gotm.data, link]);

  const patch = useCallback((p: Partial<Query>) => setQuery((q) => ({ ...q, ...p })), []);

  const filtered = useMemo(() => (games ? applyQuery(games, query, lastPlayed) : []), [games, query, lastPlayed]);
  // In the order they're shown, so a game's Previous and Next follow the view.
  const results = useMemo(() => (query.view === 'shelf' && games ? shelfOrder(filtered, games) : filtered), [filtered, games, query.view]);

  const stats = useMemo(() => {
    if (!games) return null;
    const rated = games.filter((g) => g.rating !== null);
    return {
      total: games.length,
      // Rated means played.
      played: rated.length,
      completed: games.filter((g) => g.status === 'Completed').length,
      platforms: new Set(games.map((g) => g.platform)).size,
      avg: rated.reduce((s, g) => s + g.rating!, 0) / rated.length,
    };
  }, [games]);

  /** The header's stats line for the open other collection, as [number, label] pairs. */
  const otherStats = useMemo((): [number, string][] | null => {
    if (tab === 'dylan-dog' && dylanDog.data) {
      const { series } = dylanDog.data;
      const items = series.flatMap((s) => s.items);
      const owned = items.filter((i) => i.owned).length;
      const complete = series.filter((s) => s.items.length && s.items.every((i) => i.owned)).length;
      return [[owned, 'owned'], [items.length - owned, 'missing'], [series.length, 'series'], [complete, 'complete']];
    }
    if (tab === 'vinyl' && vinyl.data) {
      const records = vinyl.data;
      return [[records.length, 'records'], [new Set(records.map((r) => r.artist)).size, 'artists'], [records.reduce((n, r) => n + r.listens.length, 0), 'sides played']];
    }
    return null;
  }, [tab, dylanDog.data, vinyl.data]);

  const onSortClick = (key: SortKey, additive: boolean) => {
    setQuery((q) => {
      const existing = q.sort.find((s) => s.key === key);
      if (additive) {
        return existing
          ? { ...q, sort: q.sort.map((s) => (s.key === key ? { ...s, dir: s.dir === 'asc' ? 'desc' : 'asc' } : s)) }
          : { ...q, sort: [...q.sort, { key, dir: 'asc' }] };
      }
      const primary = q.sort[0];
      const dir = primary.key === key ? (primary.dir === 'asc' ? 'desc' : 'asc') : key === 'rating' ? 'desc' : 'asc';
      return { ...q, sort: [{ key, dir }, ...q.sort.filter((s) => s.key !== key).slice(0, 1)] };
    });
  };

  /** Opens the collection with only these filters. */
  const showGames = (filters: Partial<Query>) => {
    setQuery({ ...DEFAULT_QUERY, view: query.view, ...filters });
    goTo('collection');
  };
  /** Opens the collection showing only one platform's games. */
  const showPlatform = (platform: string) => showGames({ platforms: [platform] });

  /** The open section sits in the More menu, so the button names it instead of saying "More". */
  const inMoreMenu = MORE_TABS.some((t) => t.id === tab);

  const openId = modal && modal.kind !== 'new' ? modal.id : null;
  const openIndex = openId === null ? -1 : results.findIndex((g) => g.id === openId);
  const openGame = openId === null ? null : (games?.find((g) => g.id === openId) ?? null);
  const showDetail = (id: number) => setModal({ kind: 'detail', id });
  const openChange = (tab: ChangeTab, id: number | string) => {
    if (tab === 'collection') return showDetail(id as number);
    goTo(tab);
    setFocus({ tab, id });
  };
  const focusOn = <T,>(t: Tab) => (focus?.tab === t ? (focus.id as T) : undefined);
  const [rulesOpen, setRulesOpen] = useState(false);
  const closeRules = useCallback(() => setRulesOpen(false), []);
  const closeModal = useCallback(() => setModal(null), []);
  const backToDetail = useCallback(() => setModal((m) => (m && m.kind !== 'new' ? { kind: 'detail', id: m.id } : null)), []);

  const upsert = (saved: Game) =>
    setGames((gs) => (gs!.some((g) => g.id === saved.id) ? gs!.map((g) => (g.id === saved.id ? saved : g)) : [...gs!, saved]));

  const deleteGame = async (game: Game) => {
    if (!confirm(`Delete "${game.title}" (#${game.id}) from the collection? This can't be undone.`)) return;
    try {
      await api.remove(game.id);
      setGames((gs) => gs!.filter((g) => g.id !== game.id));
      setModal(null);
    } catch (e) {
      alert(`Delete failed: ${e instanceof Error ? e.message : e}`);
    }
  };

  const activeFilterCount =
    query.platforms.length + query.statuses.length + query.genres.length + query.conditions.length + query.playsVia.length + query.acquiredYears.length + query.completedYears.length +
    (query.ratingMin !== null ? 1 : 0) + (query.ratingMax !== null ? 1 : 0) + (query.cover !== 'any' ? 1 : 0);

  if (error) return <div className="empty">Couldn't load the collection: {error}</div>;
  if (!games || !stats) return <div className="empty">Loading collection…</div>;

  return (
    <div className="app" data-collection={isOther(tab) ? tab : undefined}>
      <header className="header">
        {isOther(tab) ? (
          <div className="brand">
            <h1>{OTHER_COLLECTIONS.find((c) => c.id === tab)!.label}</h1>
            <p className="stats">
              {otherStats ? (
                otherStats.map(([n, label]) => (
                  <span key={label}>
                    <b>{n}</b> {label}
                  </span>
                ))
              ) : (
                <span>&nbsp;</span>
              )}
            </p>
          </div>
        ) : (
          <div className="brand">
            <h1>Game Collection</h1>
            <p className="stats">
              <span><b>{stats.total}</b> games</span>
              <span><b>{stats.played}</b> played</span>
              <span><b>{stats.completed}</b> completed</span>
              <span><b>{stats.platforms}</b> platforms</span>
              <span><b>{stats.avg.toFixed(1)}</b> avg rating</span>
              <a className="stats-link" href={PRICECHARTING_URL} target="_blank" rel="noreferrer">
                PriceCharting ↗
              </a>
            </p>
          </div>
        )}
        <div className="header-actions">
          {editable && (
            <span className="edit-pill" title="Changes are written to public/data and public/images">Local editing on</span>
          )}
          <EffectsMenu effect={effect} onChange={setEffect} />
          {!import.meta.env.DEV && (
            <a className="btn contribute" href={CONTRIBUTE_URL} target="_blank" rel="noopener noreferrer" title="Contribute to the collection with PayPal (opens in a new tab)">
              <span aria-hidden="true">♥</span>
              Contribute
            </a>
          )}
          {editable && (
            <button className="btn" onClick={publish} disabled={publishing} title='Commit public/data and public/images as "Regular Updates" and push to GitHub'>
              {publishing ? 'Publishing…' : 'Publish'}
            </button>
          )}
          {editable && tab === 'collection' && (
            <button className="btn primary" onClick={() => setModal({ kind: 'new' })}>
              + Add game
            </button>
          )}
        </div>
      </header>
      {effect === 'snow' && <Snow />}
      {effect === 'rain' && <Rain />}
      {effect === 'storm' && <Storm />}
      {effect === 'sakura' && <Sakura />}
      {effect === 'leaves' && <Leaves />}
      {effect === 'fireworks' && <Fireworks />}
      {effect === 'fireflies' && <Fireflies />}
      {effect === 'crt' && <Crt />}

      {/* Desktop: the game sections that fit, then More for the rest of them. The other collections stay pinned. */}
      <nav className="tabs-bar" aria-label="Sections">
        <div className="tabs tabs-measure" ref={measureRef} aria-hidden="true">
          {TABS.map((t) => (
            <button key={t.id} tabIndex={-1}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="tabs" ref={tabsRef}>
          {PINNED_TABS.map((t) => (
            <button key={t.id} className={tab === t.id ? 'on' : ''} aria-current={tab === t.id ? 'page' : undefined} onClick={() => goTo(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
        {MORE_TABS.length > 0 && <div className="tabs-more" ref={moreRef}>
          <button
            className={`tabs-more-toggle ${inMoreMenu ? 'on' : ''}`}
            aria-expanded={moreOpen}
            aria-controls="tabs-more-menu"
            onClick={() => setMoreOpen(!moreOpen)}
          >
            <span className="tabs-more-current">{inMoreMenu ? tabLabel(tab) : 'More'}</span>
            <svg className="tabs-mobile-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
            <span className="visually-hidden">{moreOpen ? 'Close menu' : 'More sections'}</span>
          </button>
          {moreOpen && (
            <div className="tabs-menu" id="tabs-more-menu">
              {MORE_TABS.map((t) => (
                <button key={t.id} className={tab === t.id ? 'on' : ''} aria-current={tab === t.id ? 'page' : undefined} onClick={() => goTo(t.id)}>
                  {t.label}
                </button>
              ))}
            </div>
          )}
        </div>}
        <span className="tabs-divider" aria-hidden="true" />
        <span className="tabs-group-label">Other</span>
        <div className="tabs-other">
          {OTHER_COLLECTIONS.map((c) => (
            <button key={c.id} className={`other-tab tab-${c.id} ${tab === c.id ? 'on' : ''}`} aria-current={tab === c.id ? 'page' : undefined} onClick={() => goTo(c.id)}>
              {c.label}
            </button>
          ))}
        </div>
      </nav>

      {/* Phones: the current section and a menu with all of them, instead of the tab row. */}
      <nav className={`tabs-mobile ${menuOpen ? 'open' : ''}`} aria-label="Sections" ref={menuRef}>
        <button className="tabs-mobile-toggle" aria-expanded={menuOpen} aria-controls="tabs-menu" onClick={() => setMenuOpen(!menuOpen)}>
          <span className={`tabs-mobile-current ${isOther(tab) ? `tab-${tab}` : ''}`}>{tabLabel(tab)}</span>
          <svg className="tabs-mobile-icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            {menuOpen ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
          <span className="visually-hidden">{menuOpen ? 'Close menu' : 'Open menu'}</span>
        </button>
        {menuOpen && (
          <div className="tabs-menu" id="tabs-menu">
            {TABS.map((t) => (
              <button key={t.id} className={tab === t.id ? 'on' : ''} aria-current={tab === t.id ? 'page' : undefined} onClick={() => goTo(t.id)}>
                {t.label}
              </button>
            ))}
            <span className="tabs-menu-label">Other</span>
            {OTHER_COLLECTIONS.map((c) => (
              <button key={c.id} className={`other-tab tab-${c.id} ${tab === c.id ? 'on' : ''}`} aria-current={tab === c.id ? 'page' : undefined} onClick={() => goTo(c.id)}>
                {c.label}
              </button>
            ))}
          </div>
        )}
      </nav>

      {tab === 'dylan-dog' &&
        (dylanDog.data ? (
          <ChecklistView slug={tab} data={dylanDog.data} editable={editable} onChange={dylanDog.setData} focus={focusOn<number>('dylan-dog')} onFocused={clearFocus} />
        ) : (
          <div className="empty">{dylanDog.error ? `Couldn't load the collection: ${dylanDog.error}` : 'Loading…'}</div>
        ))}
      {tab === 'vinyl' &&
        (vinyl.data ? (
          <VinylView records={vinyl.data} editable={editable} onChange={vinyl.setData} focus={focusOn<number>('vinyl')} onFocused={clearFocus} />
        ) : (
          <div className="empty">{vinyl.error ? `Couldn't load the records: ${vinyl.error}` : 'Loading…'}</div>
        ))}

      {tab === 'gotm' &&
        (gotm.data ? (
          <GotmView months={gotm.data} link={link} onOpen={(g) => showDetail(g.id)} editable={editable} games={games} onChange={gotm.setData} focus={focusOn<string>('gotm')} onFocused={clearFocus} />
        ) : (
          <div className="empty">{gotm.error ? `Couldn't load Game of the Month: ${gotm.error}` : 'Loading…'}</div>
        ))}
      {tab === 'gotc' &&
        (gotc.data ? (
          <GotcView
            data={gotc.data}
            link={link}
            onOpen={(g) => showDetail(g.id)}
            editable={editable}
            games={games}
            months={gotm.data}
            consoles={consoles.data}
            onOpenConsole={(id) => (goTo('consoles'), setFocus({ tab: 'consoles', id }))}
            onChange={gotc.setData}
            focus={focusOn<number>('gotc')}
            onFocused={clearFocus}
          />
        ) : (
          <div className="empty">{gotc.error ? `Couldn't load the awards: ${gotc.error}` : 'Loading…'}</div>
        ))}
      {tab === 'gallery' &&
        (gallery.data ? (
          <GalleryView entries={gallery.data} link={link} onOpen={(g) => showDetail(g.id)} editable={editable} games={games} onChange={gallery.setData} focus={focusOn<number>('gallery')} onFocused={clearFocus} />
        ) : (
          <div className="empty">{gallery.error ? `Couldn't load the gallery: ${gallery.error}` : 'Loading…'}</div>
        ))}

      {tab === 'consoles' &&
        (consoles.data ? (
          <ConsolesView consoles={consoles.data} games={games} editable={editable} onChange={consoles.setData} onShowGames={showPlatform} focus={focusOn<number>('consoles')} onFocused={clearFocus} />
        ) : (
          <div className="empty">{consoles.error ? `Couldn't load the consoles: ${consoles.error}` : 'Loading…'}</div>
        ))}
      {tab === 'blog' &&
        (blog.data ? (
          <BlogView posts={blog.data} editable={editable} onChange={blog.setData} focus={focusOn<number>('blog')} onFocused={clearFocus} />
        ) : (
          <div className="empty">{blog.error ? `Couldn't load the blog: ${blog.error}` : 'Loading…'}</div>
        ))}

      {tab === 'casting-a-dream' &&
        (castingADream.data ? (
          <CastingADreamView data={castingADream.data} games={games} onOpen={(g) => showDetail(g.id)} focus={focusOn<number>('casting-a-dream')} onFocused={clearFocus} />
        ) : (
          <div className="empty">{castingADream.error ? `Couldn't load Casting a Dream: ${castingADream.error}` : 'Loading…'}</div>
        ))}

      {tab === 'backlog' &&
        (gotm.data ? (
          <Suspense fallback={<div className="empty">Loading backlog…</div>}>
            <BacklogView games={games} months={gotm.data} link={link} onOpen={(g) => showDetail(g.id)} onShowGames={showGames} />
          </Suspense>
        ) : (
          <div className="empty">{gotm.error ? `Couldn't load Game of the Month: ${gotm.error}` : 'Loading…'}</div>
        ))}

      {tab === 'warriors' &&
        (warriors.data ? (
          <Suspense fallback={<div className="empty">Loading the shrine…</div>}>
            <ShrineView catalogue={warriors.data} games={games} onOpen={(g) => showDetail(g.id)} />
          </Suspense>
        ) : (
          <div className="empty">{warriors.error ? `Couldn't load the shrine: ${warriors.error}` : 'Loading…'}</div>
        ))}

      {tab === 'officers' &&
        (officers.data ? (
          <Suspense fallback={<div className="empty">Loading officers…</div>}>
            <OfficersView data={officers.data} games={games} editable={editable} onChange={officers.setData} />
          </Suspense>
        ) : (
          <div className="empty">{officers.error ? `Couldn't load the officers: ${officers.error}` : 'Loading…'}</div>
        ))}

      {tab === 'pantheon' &&
        (pantheon.data ? (
          <Suspense fallback={<div className="empty">Loading the Pantheon…</div>}>
            <ShrineView catalogue={pantheon.data} games={games} onOpen={(g) => showDetail(g.id)} />
          </Suspense>
        ) : (
          <div className="empty">{pantheon.error ? `Couldn't load the Pantheon: ${pantheon.error}` : 'Loading…'}</div>
        ))}

      {tab === 'room' && (
        <Suspense fallback={<div className="empty">Opening the room…</div>}>
          <RoomView games={games} onOpen={(g) => showDetail(g.id)} />
        </Suspense>
      )}

      {tab === 'screensaver' && (
        <Suspense fallback={<div className="empty">Tuning in…</div>}>
          <ScreensaverView games={games} months={gotm.data ?? []} link={link} psn={psn} />
        </Suspense>
      )}

      {tab === 'memory-card' && (
        <Suspense fallback={<div className="empty">Reading memory card…</div>}>
          <MemoryCardView games={games} onOpen={(g) => showDetail(g.id)} />
        </Suspense>
      )}

      {tab === 'stats' && (
        <Suspense fallback={<div className="empty">Loading stats…</div>}>
          <StatsView games={games} onShowGames={showGames} onOpen={(g) => showDetail(g.id)} />
        </Suspense>
      )}

      {tab === 'timeline' &&
        (gotm.data && gotc.data && gallery.data && blog.data ? (
          <Suspense fallback={<div className="empty">Loading timeline…</div>}>
            <TimelineView
              games={games}
              months={gotm.data}
              awards={gotc.data}
              gallery={gallery.data}
              blog={blog.data}
              launcher={castingADream.data}
              psn={psn}
              link={link}
              onOpen={(g) => showDetail(g.id)}
              onOpenIn={(t, id) => (goTo(t), setFocus({ tab: t, id }))}
            />
          </Suspense>
        ) : (
          <div className="empty">
            {(gotm.error ?? gotc.error ?? gallery.error ?? blog.error) ? `Couldn't load the timeline: ${gotm.error ?? gotc.error ?? gallery.error ?? blog.error}` : 'Loading…'}
          </div>
        ))}

      {tab === 'trophies' &&
        (trophies.data && trophyLists.data ? (
          <Suspense fallback={<div className="empty">Loading trophies…</div>}>
            <TrophiesView data={trophies.data} lists={trophyLists.data} games={games} onOpen={(g) => showDetail(g.id)} focus={focusOn<number>('trophies')} onFocused={clearFocus} />
          </Suspense>
        ) : (
          <div className="empty">{(trophies.error ?? trophyLists.error) ? `Couldn't load the trophies: ${trophies.error ?? trophyLists.error}` : 'Loading trophies…'}</div>
        ))}

      {tab === 'guess' && (
        <Suspense fallback={<div className="empty">Loading…</div>}>
          <PlayView games={games} onOpen={(g) => showDetail(g.id)} />
        </Suspense>
      )}

      {tab === 'map' && (
        <Suspense fallback={<div className="empty">Loading map…</div>}>
          <MapView games={games} onOpen={(g) => showDetail(g.id)} />
        </Suspense>
      )}

      {tab === 'collection' && (
        <>
          <div className="toolbar">
            <input
              className="search"
              type="search"
              placeholder="Search titles, platforms, editions…"
              value={query.search}
              onChange={(e) => patch({ search: e.target.value })}
              autoFocus
            />
            <button className="btn" onClick={() => setRulesOpen(true)}>
              Rules?
            </button>
            <button className={`btn filters-toggle ${activeFilterCount ? 'on' : ''}`} onClick={() => setFiltersOpen(!filtersOpen)}>
              Filters{activeFilterCount ? ` (${activeFilterCount})` : ''}
            </button>
            <details className="sort-menu" ref={sortMenu}>
              <summary className="btn">
                Sort:{' '}
                {sortPreset(query.sort)?.label ?? query.sort.map((s) => `${SORT_LABELS[s.key]} ${s.dir === 'asc' ? '↑' : '↓'}`).join(', ')}
              </summary>
              <div className="popover">
                <SortBuilder sort={query.sort} onChange={(sort) => patch({ sort })} />
              </div>
            </details>
            <button
              className={`btn ${query.asOf ? 'on' : ''}`}
              onClick={() => patch({ asOf: query.asOf ? null : thisMonth })}
              aria-pressed={Boolean(query.asOf)}
            >
              Time machine
            </button>
            <div className="segmented view-toggle" role="group" aria-label="View">
              <button className={query.view === 'grid' ? 'on' : ''} onClick={() => patch({ view: 'grid' })}>
                Covers
              </button>
              <button className={query.view === 'table' ? 'on' : ''} onClick={() => patch({ view: 'table' })}>
                Table
              </button>
              <button className={query.view === 'shelf' ? 'on' : ''} onClick={() => patch({ view: 'shelf' })}>
                Shelf
              </button>
            </div>
          </div>

          {query.asOf && <TimeMachine games={games} value={query.asOf} onChange={(asOf) => patch({ asOf })} onClose={() => patch({ asOf: null })} />}

          <div className={`layout ${filtersOpen ? 'filters-open' : ''}`}>
            <Filters
              games={games}
              query={query}
              onChange={patch}
              onReset={() => setQuery({ ...DEFAULT_QUERY, view: query.view })}
              resultCount={results.length}
              onDone={() => setFiltersOpen(false)}
            />
            <main className="results">
              <p className="result-count">
                Showing <b>{results.length}</b> of {games.length}
                {query.asOf && <span className="muted"> · as it stood in {formatMonthYear(query.asOf)}</span>}
              </p>
              {results.length === 0 ? (
                <div className="empty">No games match these filters.</div>
              ) : query.view === 'grid' ? (
                <GridView games={results} search={query.search} onOpen={(g) => showDetail(g.id)} />
              ) : query.view === 'shelf' ? (
                <ShelfView games={results} all={games} onOpen={(g) => showDetail(g.id)} />
              ) : (
                <TableView games={results} sort={query.sort} onSortClick={onSortClick} onOpen={(g) => showDetail(g.id)} />
              )}
            </main>
          </div>
        </>
      )}

      {rulesOpen && <Rules onClose={closeRules} />}
      {whatsNew && <WhatsNew groups={whatsNew} onClose={() => setWhatsNew(null)} onOpenItem={openChange} />}
      {modal?.kind === 'detail' && openGame && (
        <GameDetail
          game={openGame}
          lastPlayed={lastPlayed.get(openGame.id)?.slice(0, 7)}
          foundIncludes={tab === 'collection' ? matchedIncludes(openGame, query.search) : undefined}
          onClose={closeModal}
          onShowTrophies={
            psnTrophies.has(openGame.id)
              ? () => {
                  setModal(null);
                  goTo('trophies');
                  setFocus({ tab: 'trophies', id: openGame.id });
                }
              : undefined
          }
          onShowLauncherTrophies={
            launcherTrophies.has(openGame.id)
              ? () => {
                  setModal(null);
                  goTo('casting-a-dream');
                  setFocus({ tab: 'casting-a-dream', id: openGame.id });
                }
              : undefined
          }
          onPrev={tab === 'collection' && openIndex > 0 ? () => showDetail(results[openIndex - 1].id) : undefined}
          onNext={tab === 'collection' && openIndex >= 0 && openIndex < results.length - 1 ? () => showDetail(results[openIndex + 1].id) : undefined}
          actions={
            editable && (
              <div className="detail-nav">
                <button className="btn" onClick={() => setModal({ kind: 'images', id: openGame.id })}>
                  Images{openGame.images.length ? ` (${openGame.images.length})` : ''}
                </button>
                <button className="btn" onClick={() => setModal({ kind: 'edit', id: openGame.id })}>
                  Edit
                </button>
                <button className="btn danger" onClick={() => deleteGame(openGame)}>
                  Delete
                </button>
              </div>
            )
          }
        />
      )}
      {modal?.kind === 'edit' && openGame && (
        <GameForm game={openGame} allGames={games} onClose={backToDetail} onSaved={(g) => (upsert(g), showDetail(g.id))} />
      )}
      {modal?.kind === 'new' && (
        <GameForm game={null} allGames={games} onClose={closeModal} onSaved={(g) => (upsert(g), setModal({ kind: 'images', id: g.id }))} />
      )}
      {modal?.kind === 'images' && openGame && (
        <ImageManager
          item={openGame}
          title={openGame.title}
          ops={GAME_IMAGE_OPS}
          findLinks={
            <>
              <a href={`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(`${openGame.title} ${openGame.platform} cover`)}`} target="_blank" rel="noreferrer">
                Google Images
              </a>{' '}
              ·{' '}
              <a href={`https://www.mobygames.com/search/?q=${encodeURIComponent(openGame.title)}`} target="_blank" rel="noreferrer">
                MobyGames
              </a>
            </>
          }
          onClose={backToDetail}
          onSaved={upsert}
        />
      )}
    </div>
  );
}
