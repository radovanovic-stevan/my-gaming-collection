import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Game } from '../types';
import { api } from '../lib/api';
import { EXTRA_GAME, FACTIONS, HONOURS, honour, keyOf, portrait, progress, readLevel, showLevel, standings, type OfficerGame, type SortBy, type Standing } from '../lib/officers';
import type { Hour } from '../lib/officerField';
import { OFFICERS, type Faction, type Officer } from '../lib/officerRoster';
import '../officers.css';

const OfficersField = lazy(() => import('./OfficersField'));

interface Props {
  data: OfficerGame[];
  games: Game[];
  editable: boolean;
  onChange: (data: OfficerGame[]) => void;
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** An officer's war banner: their name, brushed on their side's colours. */
function Banner({ officer, total }: { officer: Officer; total: number }) {
  const seal = FACTIONS.find((f) => f.id === officer.faction)!.kanji;
  const art = portrait(officer);
  return (
    <span className={`ofc-flag f-${officer.faction} h${honour(total)} ${art ? 'art' : ''}`} aria-hidden="true">
      {art && <img src={art} alt="" loading="lazy" decoding="async" />}
      <span className="ofc-seal">{seal}</span>
      <span className={`ofc-kanji n${Math.min(6, [...officer.kanji].length)}`}>{officer.kanji}</span>
    </span>
  );
}

/** A level that's typed over in place. Enter saves and goes to the next game, leaving the box saves too, Escape puts it back. */
function LevelBox({ game, level, label, onSave }: { game: OfficerGame; level: number | null; label: string; onSave: (level: number | null) => Promise<void> }) {
  const was = level ? showLevel(game, level) : '';
  const [text, setText] = useState(was);
  const [error, setError] = useState<string | null>(null);
  const dropped = useRef(false);
  useEffect(() => setText(was), [was]);

  const save = async () => {
    if (dropped.current) return void (dropped.current = false);
    const typed = text.trim();
    if (typed === was) return setError(null);
    setError(null);
    try {
      await onSave(typed ? readLevel(game, typed) : null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <>
      <input
        className="ofc-lv"
        inputMode={game.ranks ? 'text' : 'numeric'}
        placeholder="—"
        aria-label={label}
        aria-invalid={!!error}
        value={text}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            dropped.current = true;
            setText(was);
            setError(null);
            e.currentTarget.blur();
          } else if (e.key === 'Enter') {
            const all = [...e.currentTarget.closest('.ofc-games')!.querySelectorAll('input')];
            (all[all.indexOf(e.currentTarget) + 1] ?? e.currentTarget).focus();
            if (document.activeElement === e.currentTarget) e.currentTarget.blur();
          }
        }}
      />
      {error && <span className="ofc-error" role="alert">{error}</span>}
    </>
  );
}

/** One officer: total, rank, and their level in each game they're in. */
function Sheet({ standing, by, art, name, onLevel, onClose, onStep }: { standing: Standing; by: SortBy; art: string | null; name: (g: OfficerGame) => string; onLevel?: (g: OfficerGame, level: number | null) => Promise<void>; onClose: () => void; onStep: (by: number) => void }) {
  const { officer, total, average, weighted, rank, games, played } = standing;
  const best = Math.max(1, ...games.map((g) => g.level ?? 0));
  const next = HONOURS.find((h) => h > total);
  const prev = HONOURS.filter((h) => h <= total).pop() ?? 0;
  return (
    <aside className={`ofc-sheet f-${officer.faction}`} aria-label={officer.name}>
      {art && <img className="ofc-art" key={art} src={art} alt="" />}
      <div className="ofc-sheet-tools">
        <button onClick={() => onStep(-1)} aria-label="Previous officer">‹</button>
        <button onClick={() => onStep(1)} aria-label="Next officer">›</button>
        <button onClick={onClose} aria-label="Close">×</button>
      </div>
      <p className="ofc-side">{FACTIONS.find((f) => f.id === officer.faction)!.name}</p>
      <h2>{officer.name}</h2>
      <p className="ofc-big" key={officer.id}>
        <b>{standing[by]}</b>
        <span>
          {by === 'weighted' ? 'weighted score' : `${by} level`}{rank ? `, #${rank}` : ''}
          <br />
          {rank ? `${by === 'total' ? `average ${average}` : `total ${total}`}${by === 'weighted' ? `, average ${average}` : `, weighted ${weighted}`}, ${played} ${played === 1 ? 'game' : 'games'}` : 'no levels yet'}
        </span>
      </p>
      <div className="ofc-honours" title={next ? `Next gold at ${next}` : undefined}>
        {HONOURS.map((h) => (
          <i key={h} className={total >= h ? 'on' : ''}>
            {h === next && prev > 0 && <span style={{ width: `${((total - prev) / (h - prev)) * 100}%` }} />}
          </i>
        ))}
      </div>
      <ul className="ofc-games" key={`${officer.id}-games`}>
        {games.map(({ game, level }, i) => (
          <li key={keyOf(game)} className={level ? '' : 'none'} style={{ '--i': i } as React.CSSProperties}>
            <span className="ofc-game-name">{name(game)}{game.ranks && <small> rank</small>}</span>
            {onLevel ? <LevelBox game={game} level={level} label={`${game.ranks ? 'Rank' : 'Level'} in ${name(game)}`} onSave={(l) => onLevel(game, l)} /> : <span className="ofc-lv">{level ? showLevel(game, level) : '—'}</span>}
            <span className="ofc-bar">
              <span style={{ width: `${by === 'weighted' ? progress(game, level) : ((level ?? 0) / best) * 100}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </aside>
  );
}

/** A game's levels as text for the boxes. */
const drafted = (g: OfficerGame) => Object.fromEntries(Object.entries(g.levels).map(([k, v]) => [k, showLevel(g, v)]));

/** Every officer of one game with a box for the level: type, Enter, next. */
function LevelEditor({ data, start, name, onSaved, onClose }: { data: OfficerGame[]; start: number; name: (g: OfficerGame) => string; onSaved: (g: OfficerGame) => void; onClose: () => void }) {
  const [id, setId] = useState(start);
  const game = data.find((g) => keyOf(g) === id)!;
  const [draft, setDraft] = useState<Record<string, string>>(() => drafted(game));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = (next: number) => {
    if (dirty && !confirm('Discard the levels you haven\'t saved?')) return;
    const g = data.find((x) => keyOf(x) === next)!;
    setId(next);
    setDraft(drafted(g));
    setDirty(false);
    setError(null);
  };
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const levelOf = (officer: string, typed: string) => {
        try {
          return readLevel(game, typed);
        } catch (e) {
          throw new Error(`${OFFICERS.find((o) => o.id === officer)!.name}: ${(e as Error).message}`);
        }
      };
      const levels = Object.fromEntries(Object.entries(draft).filter(([, v]) => v.trim()).map(([k, v]) => [k, levelOf(k, v)]));
      onSaved(await api.saveOfficers(id, levels));
      setDirty(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  const next = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const all = [...e.currentTarget.closest('.ofc-entry')!.querySelectorAll('input')];
    all[all.indexOf(e.currentTarget) + 1]?.focus();
  };

  return (
    <dialog
      className="ofc-dialog ofc-editor"
      aria-label="Enter levels"
      ref={dialog}
      onClose={onClose}
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        if (dirty && !confirm('Discard the levels you haven\'t saved?')) e.preventDefault();
      }}
    >
      <header>
        <select value={id} onChange={(e) => pick(Number(e.target.value))} aria-label="Game">
          {data.map((g) => (
            <option key={keyOf(g)} value={keyOf(g)}>
              {name(g)}
            </option>
          ))}
        </select>
      </header>
      <div className="ofc-entry">
        {FACTIONS.map((f) => {
          const list = OFFICERS.filter((o) => o.faction === f.id && game.roster.includes(o.id));
          return list.length ? (
            <fieldset key={f.id} className={`f-${f.id}`}>
              <legend>{f.name}</legend>
              {list.map((o) => (
                <label key={o.id}>
                  {o.name}
                  <input inputMode={game.ranks ? 'text' : 'numeric'} value={draft[o.id] ?? ''} onKeyDown={next} onChange={(e) => (setDraft({ ...draft, [o.id]: e.target.value }), setDirty(true))} />
                </label>
              ))}
            </fieldset>
          ) : null;
        })}
      </div>
      <footer>
        {error && <span className="ofc-error" role="alert">{error}</span>}
        <button onClick={() => (!dirty || confirm('Discard the levels you haven\'t saved?')) && onClose()}>Close</button>
        <button className="primary" disabled={busy || !dirty} onClick={save}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      </footer>
    </dialog>
  );
}

const HOURS: { id: Hour; name: string }[] = [
  { id: 'dawn', name: 'Dawn' },
  { id: 'day', name: 'Day' },
  { id: 'dusk', name: 'Dusk' },
  { id: 'night', name: 'Night' },
];
const hourNow = (): Hour => {
  const h = new Date().getHours();
  return h < 5 || h >= 21 ? 'night' : h < 10 ? 'dawn' : h < 17 ? 'day' : 'dusk';
};
const VIEW_KEY = 'officers-look';
const SORT_KEY = 'officers-sort-by';
const UNIT: Record<SortBy, string> = { total: 'Lv', average: 'Avg', weighted: 'Score' };

export default function OfficersView({ data: recorded, games, editable, onChange }: Props) {
  const [faction, setFaction] = useState<Faction | 'all'>('all');
  const [gameId, setGameId] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  /** Only people past the starting level in at least this many games; 0 is everyone. */
  const [raised, setRaised] = useState(0);
  const [by, setBy] = useState<SortBy>(() => {
    const saved = localStorage.getItem(SORT_KEY);
    return saved === 'total' || saved === 'average' ? saved : 'weighted';
  });
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [hour, setHour] = useState<Hour>(hourNow);
  const [reset, setReset] = useState(0);
  const [view, setView] = useState<'field' | 'wall'>(() => (localStorage.getItem(VIEW_KEY) === 'field' ? 'field' : 'wall'));
  const page = useRef<HTMLElement>(null);
  const show = (v: 'field' | 'wall') => (setView(v), localStorage.setItem(VIEW_KEY, v));

  const owned = useMemo(() => new Map(games.map((g) => [g.id, g])), [games]);
  // Only games still in the collection count, and only people who are in one of them are listed.
  const data = useMemo(() => recorded.filter((g) => g.games.some((id) => owned.has(id))), [recorded, owned]);
  const all = useMemo(() => standings(data, by).filter((s) => s.games.length), [data, by]);
  const game = data.find((g) => keyOf(g) === gameId);
  const name = (g: OfficerGame) => {
    const [main, ...more] = g.games.flatMap((id) => owned.get(id) ?? []);
    return `${main.title}${more.length ? ' + Xtreme Legends' : ''} (${main.platform})`;
  };

  const inGame = useMemo(() => (game ? all.filter((s) => game.roster.includes(s.officer.id)) : all), [all, game]);
  const roster = useMemo(() => inGame.filter((s) => s.raised >= raised), [inGame, raised]);
  const mostRaised = Math.max(raised, ...all.map((s) => s.raised));
  const list = useMemo(
    () => roster.filter((s) => (faction === 'all' || s.officer.faction === faction) && (!search.trim() || plain(s.officer.name).includes(plain(search) || '\0') || s.officer.kanji.includes(search.trim()))),
    [roster, faction, search],
  );
  const banners = useMemo(() => {
    const here = new Set(list);
    return all.map((s) => ({ officer: s.officer, total: s.total, level: s[by], shown: here.has(s) }));
  }, [all, list, by]);
  const top = Math.max(1, all[0]?.[by] ?? 0);
  const opened = list.find((s) => s.officer.id === open);
  const fail = useCallback(() => setView('wall'), []);

  // One at a time, each on top of the one before, so quick typing can't lose a level.
  const latest = useRef(recorded);
  latest.current = recorded;
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const put = (g: OfficerGame) => onChange((latest.current = latest.current.map((x) => (keyOf(x) === keyOf(g) ? g : x))));
  const saveLevel = (officer: string, g: OfficerGame, level: number | null) => {
    const saving = queue.current.then(async () => {
      const levels = { ...latest.current.find((x) => keyOf(x) === keyOf(g))!.levels };
      if (level) levels[officer] = level;
      else delete levels[officer];
      put(await api.saveOfficers(keyOf(g), levels));
    });
    queue.current = saving.catch(() => {});
    return saving;
  };

  const step = useCallback(
    (by: number) => {
      if (!list.length) return;
      const i = list.findIndex((s) => s.officer.id === open);
      setOpen(list[i < 0 ? 0 : (i + by + list.length) % list.length].officer.id);
    },
    [list, open],
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editing || document.querySelector('dialog[open]') || (e.target as HTMLElement).closest?.('input, select, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape' && open) setOpen(null);
      else if (e.key === 'ArrowRight' && (open || view === 'field')) step(1);
      else if (e.key === 'ArrowLeft' && (open || view === 'field')) step(-1);
      else return;
      e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [editing, open, view, step]);

  return (
    <section className={`ofc-page ${view} ${opened ? 'opened' : ''}`} ref={page}>
      {view === 'field' && (
        <Suspense fallback={null}>
          <OfficersField banners={banners} unit={UNIT[by]} open={opened?.officer.id ?? null} hour={hour} reset={reset} onOpen={setOpen} onFail={fail} />
        </Suspense>
      )}

      <div className="ofc-controls">
        <div className="ofc-bar-top">
          <h2>Musou Officers</h2>
          <input type="search" placeholder="Search" aria-label="Search officers" value={search} onChange={(e) => (setSearch(e.target.value), setOpen(null))} />
          <select aria-label="Game" value={gameId ?? ''} onChange={(e) => (setGameId(e.target.value ? Number(e.target.value) : null), setOpen(null))}>
            <option value="">All games</option>
            {data.map((g) => (
              <option key={keyOf(g)} value={keyOf(g)}>
                {name(g)}
              </option>
            ))}
          </select>
          <select className="ofc-raised" aria-label="Levelled up in at least" value={raised} onChange={(e) => (setRaised(Number(e.target.value)), setOpen(null))}>
            <option value={0}>Levelled: any</option>
            {Array.from({ length: mostRaised }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}+ {n === 1 ? 'game' : 'games'} levelled ({inGame.filter((s) => s.raised >= n).length})
              </option>
            ))}
          </select>
          <select className="ofc-sort" aria-label="Sort by" value={by} onChange={(e) => (setBy(e.target.value as SortBy), localStorage.setItem(SORT_KEY, e.target.value))}>
            <option value="weighted">Weighted score</option>
            <option value="total">Total level</option>
            <option value="average">Average level</option>
          </select>
          <button className="ofc-help" aria-label="How the weighted score works" aria-describedby="ofc-formula">?</button>
          <div className="ofc-formula" id="ofc-formula" role="tooltip">
            <b>Weighted score</b>
            <p>Each game gives 0 to 100 points, from its starting level to its highest:</p>
            <code>points = (level − 1) ÷ (max − 1) × 100</code>
            <p>The points are added up, plus {EXTRA_GAME * 100}% for every levelled game after the first:</p>
            <code>score = sum of points × (1 + {EXTRA_GAME} × (games − 1))</code>
          </div>
          {editable && <button onClick={() => setEditing(true)}>Enter levels</button>}
        </div>
        <div className="ofc-factions" role="group" aria-label="Faction">
          <button aria-pressed={faction === 'all'} onClick={() => (setFaction('all'), setOpen(null))}>
            All <i>{roster.length}</i>
          </button>
          {FACTIONS.filter((f) => f.id === faction || roster.some((s) => s.officer.faction === f.id)).map((f) => (
            <button key={f.id} className={`f-${f.id}`} aria-pressed={faction === f.id} onClick={() => (setFaction(f.id), setOpen(null))}>
              <span aria-hidden="true">{f.kanji}</span> {f.name} <i>{roster.filter((s) => s.officer.faction === f.id).length}</i>
            </button>
          ))}
        </div>
      </div>

      {view === 'wall' && (
        <ul className="ofc-wall">
          {list.map((s) => (
            <li key={s.officer.id}>
              <button className={`ofc-card f-${s.officer.faction} ${s.total ? '' : 'none'}`} aria-pressed={open === s.officer.id} onClick={() => setOpen(s.officer.id)}>
                <Banner officer={s.officer} total={s.total} />
                <span className="ofc-name">{s.officer.name}</span>
                <span className="ofc-level">{s.total ? <><small>{UNIT[by]}</small> {s[by]}</> : '—'}</span>
                <span className="ofc-bar">
                  <span style={{ width: `${(s[by] / top) * 100}%` }} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {!list.length && <div className="ofc-nobody">Nobody matches.</div>}

      {opened && <Sheet standing={opened} by={by} art={view === 'wall' ? portrait(opened.officer) : null} name={name} onLevel={editable ? (g, l) => saveLevel(opened.officer.id, g, l) : undefined} onClose={() => setOpen(null)} onStep={step} />}

      <div className="ofc-corner">
        <span role="group" aria-label="View">
          <button aria-pressed={view === 'wall'} onClick={() => show('wall')}>Wall</button>
          <button aria-pressed={view === 'field'} onClick={() => show('field')}>Field</button>
        </span>
        {view === 'field' && (
          <>
            <span role="group" aria-label="Time of day">
              {HOURS.map((h) => (
                <button key={h.id} aria-pressed={hour === h.id} onClick={() => setHour(h.id)}>
                  {h.name}
                </button>
              ))}
            </span>
            <span>
              <button onClick={() => (setOpen(null), setReset(reset + 1))}>Reset view</button>
              {document.fullscreenEnabled && <button onClick={() => (document.fullscreenElement ? document.exitFullscreen() : page.current?.requestFullscreen())}>Full screen</button>}
            </span>
          </>
        )}
      </div>

      {editing && (
        <LevelEditor
          data={data}
          start={gameId ?? 659}
          name={name}
          onSaved={put}
          onClose={() => setEditing(false)}
        />
      )}
    </section>
  );
}
