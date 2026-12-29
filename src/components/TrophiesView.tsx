import { useMemo, useState } from 'react';
import type { Game } from '../types';
import { useFocus } from '../lib/focus';
import { formatDate, formatMonthYear } from '../lib/format';
import { GRADES, allEarned, dayOf, picture, sum, type Earned, type Grade, type PsnTrophies, type TrophyLists, type TrophySet } from '../lib/trophies';
import { Cup, Trophy } from './Trophy';
import TrophyStats from './TrophyStats';
import '../trophies.css';

interface Props {
  data: PsnTrophies;
  lists: TrophyLists;
  games: Game[];
  onOpen: (game: Game) => void;
  /** A collection game id whose trophies to open. */
  focus?: number;
  onFocused?: () => void;
}

type View = 'games' | 'hunt' | 'easiest' | 'rarest' | 'timeline' | 'stats';
type Sort = 'last' | 'progress' | 'earned' | 'title';
type Show = 'all' | 'earned' | 'missing';

const VIEWS: [View, string][] = [['games', 'Games'], ['hunt', 'Platinum Hunt'], ['easiest', 'Easiest Missing'], ['rarest', 'Rarest'], ['timeline', 'Timeline'], ['stats', 'Stats']];
const SHOWS: [Show, string][] = [['all', 'All'], ['earned', 'Earned'], ['missing', 'Missing']];
/** Trophies listed under Rarest and Easiest missing. */
const LISTED = 100;
/** The most trophies a platinum can be away from to be worth hunting. */
const HUNT = 10;
const SECRETS_KEY = 'trophies-secrets';
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '');
const setId = (s: TrophySet) => `trophies-${s.id}`;

function Segments<T extends string>({ label, options, value, onChange }: { label: string; options: [T, string][]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([id, name]) => (
        <button key={id} className={value === id ? 'on' : ''} aria-pressed={value === id} onClick={() => onChange(id)}>
          {name}
        </button>
      ))}
    </div>
  );
}

export default function TrophiesView({ data, lists, games, onOpen, focus, onFocused }: Props) {
  const [view, setView] = useState<View>('games');
  const [search, setSearch] = useState('');
  const [platform, setPlatform] = useState('');
  const [sort, setSort] = useState<Sort>('last');
  const [open, setOpen] = useState<string | null>(null);
  const [show, setShow] = useState<Show>('all');
  const [secrets, setSecrets] = useState(() => localStorage.getItem(SECRETS_KEY) === 'shown');
  const [year, setYear] = useState<string | null>(null);

  const byId = useMemo(() => new Map(games.map((g) => [g.id, g])), [games]);
  const gameOf = (s: TrophySet) => s.games.map((id) => byId.get(id)).find(Boolean);
  /** The collection's name for it where there is one: PSN's can be "AC Brotherhood", or in Japanese. */
  const titleOf = (s: TrophySet) => gameOf(s)?.title ?? s.name;
  const earned = useMemo(() => allEarned(data.sets, lists), [data, lists]);
  /** When each set's last trophy was earned; sets without one aren't in it. */
  const lastEarned = useMemo(() => new Map([...earned].reverse().map((e) => [e.set.id, e.trophy.earned!])), [earned]);
  const platinums = earned.filter((e) => e.trophy.type === 'platinum');
  const rarest = useMemo(() => [...earned].sort((a, b) => (a.trophy.rate ?? 100) - (b.trophy.rate ?? 100)).slice(0, LISTED), [earned]);
  /** Platinums within reach, nearest first. DLC trophies don't count towards one. */
  const hunt = useMemo(
    () =>
      data.sets
        .flatMap((set) => {
          const list = lists[set.id] ?? [];
          const platinum = list.find((t) => t.type === 'platinum');
          const left = list.filter((t) => !t.earned && !t.dlc && t !== platinum);
          return platinum && !platinum.earned && left.length <= HUNT ? [{ set, platinum, left }] : [];
        })
        .sort((a, b) => a.left.length - b.left.length || (b.platinum.rate ?? 0) - (a.platinum.rate ?? 0)),
    [data, lists],
  );
  /** The trophy most players have and the owner doesn't, one for each game they've got going. */
  const easiest = useMemo(
    () =>
      data.sets
        .filter((s) => s.progress > 0)
        .flatMap((set) => {
          const missing = (lists[set.id] ?? []).filter((t) => !t.earned);
          return missing.length ? [{ set, trophy: missing.reduce((a, b) => ((b.rate ?? 0) > (a.rate ?? 0) ? b : a)) }] : [];
        })
        .sort((a, b) => (b.trophy.rate ?? 0) - (a.trophy.rate ?? 0))
        .slice(0, LISTED),
    [data, lists],
  );
  const platforms = [...new Set(data.sets.flatMap((s) => s.platforms))].sort();

  const years = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of earned) counts.set(e.day.slice(0, 4), (counts.get(e.day.slice(0, 4)) ?? 0) + 1);
    return [...counts].sort(([a], [b]) => a.localeCompare(b));
  }, [earned]);
  const busiest = Math.max(1, ...years.map(([, n]) => n));
  const shownYear = year ?? years.at(-1)?.[0];

  /** The year's months, each a list of days in one game. */
  const months = useMemo(() => {
    const out = new Map<string, { count: number; days: Map<string, Earned[]> }>();
    for (const e of earned) {
      if (e.day.slice(0, 4) !== shownYear) continue;
      const key = e.day.slice(0, 7);
      const month = out.get(key) ?? { count: 0, days: new Map<string, Earned[]>() };
      const entry = `${e.day}|${e.set.id}`;
      month.count++;
      month.days.set(entry, [...(month.days.get(entry) ?? []), e]);
      out.set(key, month);
    }
    return [...out];
  }, [earned, shownYear]);

  const sets = useMemo(() => {
    const wanted = plain(search);
    const list = data.sets.filter((s) => (!platform || s.platforms.includes(platform)) && (!wanted || plain(titleOf(s)).includes(wanted) || plain(s.name).includes(wanted)));
    const by: Record<Sort, (a: TrophySet, b: TrophySet) => number> = {
      last: (a, b) => (lastEarned.get(b.id) ?? '').localeCompare(lastEarned.get(a.id) ?? '') || b.last.localeCompare(a.last),
      progress: (a, b) => b.progress - a.progress || sum(b.earned) - sum(a.earned),
      earned: (a, b) => sum(b.earned) - sum(a.earned),
      title: (a, b) => titleOf(a).localeCompare(titleOf(b)),
    };
    return list.sort(by[sort]);
  }, [data, search, platform, sort, byId, lastEarned]);

  /** Opens a set in the games list, whatever the filters were. */
  const openSet = (s: TrophySet) => {
    setView('games');
    setSearch('');
    setPlatform('');
    setShow('all');
    setOpen(s.id);
    return setId(s);
  };
  const [jump, setJump] = useState<string>();
  useFocus(focus, onFocused, (id) => {
    const s = data.sets.find((x) => x.games.includes(id));
    return s && openSet(s);
  });
  useFocus(jump, () => setJump(undefined), (id) => {
    const s = data.sets.find((x) => x.id === id);
    return s && openSet(s);
  });
  const setLink = (s: TrophySet) => (
    <button className="link" onClick={() => setJump(s.id)}>
      {titleOf(s)}
    </button>
  );

  const totals: [string, number, Grade?][] = [
    ['Trophies', earned.length],
    ...[...GRADES].reverse().map((g): [string, number, Grade] => [g[0].toUpperCase() + g.slice(1), data.sets.reduce((n, s) => n + s.earned[GRADES.indexOf(g)], 0), g]),
    ['At 100%', data.sets.filter((s) => s.progress === 100).length],
  ];

  return (
    <section className="trophies">
      <div className="year-totals">
        {totals.map(([label, n, grade]) => (
          <div key={label}>
            <b>{n.toLocaleString('en')}</b>
            <span>
              {grade && <Cup grade={grade} />} {label}
            </span>
          </div>
        ))}
      </div>

      <h3 className="section-title">Platinums</h3>
      <ul className="tr-platinums">
        {platinums.map((e) => (
          <li key={e.set.id}>
            <button onClick={() => setJump(e.set.id)} title={`${e.trophy.name}: ${e.trophy.detail}`}>
              <img src={picture(e.set, e.trophy.icon)} alt="" width={64} height={64} loading="lazy" decoding="async" />
              <b>{titleOf(e.set)}</b>
              <span className="muted small">{formatDate(e.day)}</span>
            </button>
          </li>
        ))}
      </ul>

      <div className="tr-bar">
        <Segments label="View" options={VIEWS} value={view} onChange={setView} />
        {view === 'games' && (
          <>
            <input className="search" type="search" placeholder="Search Games" aria-label="Search games" value={search} onChange={(e) => setSearch(e.target.value)} />
            <select aria-label="Platform" value={platform} onChange={(e) => setPlatform(e.target.value)}>
              <option value="">All Platforms</option>
              {platforms.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
            <select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              <option value="last">Latest Trophy</option>
              <option value="progress">Progress</option>
              <option value="earned">Most Trophies</option>
              <option value="title">Title</option>
            </select>
          </>
        )}
        {(view === 'games' || view === 'hunt' || view === 'easiest') && (
          <button className="btn" onClick={() => (setSecrets(!secrets), localStorage.setItem(SECRETS_KEY, secrets ? 'hidden' : 'shown'))}>
            {secrets ? 'Hide' : 'Show'} Secret Trophies
          </button>
        )}
      </div>

      {view === 'games' && (
        <ul className="tr-sets">
          {sets.map((s) => {
            const game = gameOf(s);
            const isOpen = open === s.id;
            const list = isOpen ? (lists[s.id] ?? []).filter((t) => show === 'all' || (show === 'earned') === Boolean(t.earned)) : [];
            return (
              <li key={s.id} id={setId(s)} className={isOpen ? 'open' : undefined}>
                <button className="tr-set" aria-expanded={isOpen} onClick={() => (setOpen(isOpen ? null : s.id), setShow('all'))}>
                  <img src={picture(s, s.icon)} alt="" loading="lazy" decoding="async" />
                  <span className="tr-set-name">
                    <b>{titleOf(s)}</b>
                    <span className="muted small">
                      {s.platforms.join(', ')}
                      {lastEarned.has(s.id) && ` · ${formatDate(dayOf(lastEarned.get(s.id)!))}`}
                    </span>
                  </span>
                  <span className="tr-grades small">
                    {[3, 2, 1, 0].map((i) =>
                      s.total[i] ? (
                        <span key={i} className={s.earned[i] ? undefined : 'none'}>
                          <Cup grade={GRADES[i]} /> {s.earned[i]}/{s.total[i]}
                        </span>
                      ) : (
                        <span key={i} />
                      ),
                    )}
                  </span>
                  <span className="tr-progress">
                    <span className="tr-track">
                      <span style={{ width: `${s.progress}%` }} />
                    </span>
                    <b>{s.progress}%</b>
                  </span>
                </button>
                {isOpen && (
                  <div className="tr-open">
                    <div className="tr-bar">
                      <Segments label="Trophies" options={SHOWS} value={show} onChange={setShow} />
                      {game && (
                        <button className="link tr-game" onClick={() => onOpen(game)}>
                          View Game →
                        </button>
                      )}
                    </div>
                    {list.length ? (
                      <ul className="tr-list">
                        {list.map((t, i) => (
                          <Trophy key={i} set={s} trophy={t} secrets={secrets} />
                        ))}
                      </ul>
                    ) : (
                      <p className="muted">None.</p>
                    )}
                  </div>
                )}
              </li>
            );
          })}
          {!sets.length && <li className="empty">No games match.</li>}
        </ul>
      )}

      {view === 'timeline' && (
        <>
          <div className="tr-years" role="group" aria-label="Year">
            {years.map(([y, n]) => (
              <button key={y} className={y === shownYear ? 'on' : ''} aria-pressed={y === shownYear} onClick={() => setYear(y)}>
                <span className="small">{n}</span>
                <span className="tr-column" style={{ height: `${(n / busiest) * 80}px` }} />
                <b>{y}</b>
              </button>
            ))}
          </div>
          {months.map(([month, { count, days }]) => (
            <div key={month} className="tr-month">
              <h3 className="section-title">
                {formatMonthYear(month)} · {count}
              </h3>
              <ul>
                {[...days].map(([key, list]) => (
                  <li key={key}>
                    <span className="muted small">{formatDate(list[0].day)}</span>
                    <div>
                      {setLink(list[0].set)}
                      <ul>
                        {list.map((e, i) => (
                          <li key={i} title={e.trophy.detail}>
                            <Cup grade={e.trophy.type} /> {e.trophy.name}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </>
      )}

      {view === 'hunt' &&
        hunt.map(({ set, platinum, left }) => (
          <div key={set.id} className="tr-hunt">
            <div className="tr-hunt-head">
              <img src={picture(set, set.icon)} alt="" loading="lazy" decoding="async" />
              <div>
                {setLink(set)}
                <span className="muted small">
                  {set.platforms.join(', ')} · {platinum.rate}% have the platinum
                </span>
              </div>
              <b>{left.length} left</b>
            </div>
            <ul className="tr-list">
              {left.map((t, i) => (
                <Trophy key={i} set={set} trophy={t} secrets={secrets} />
              ))}
            </ul>
          </div>
        ))}
      {view === 'hunt' && !hunt.length && <p className="muted">No platinum is within {HUNT} trophies.</p>}

      {view === 'easiest' && (
        <ul className="tr-list">
          {easiest.map(({ set, trophy }, i) => (
            <Trophy key={i} set={set} trophy={trophy} secrets={secrets} from={setLink(set)} />
          ))}
        </ul>
      )}

      {view === 'stats' && <TrophyStats earned={earned} setLink={setLink} />}

      {view === 'rarest' && (
        <ul className="tr-list">
          {rarest.map((e, i) => (
            <Trophy key={i} set={e.set} trophy={e.trophy} from={setLink(e.set)} />
          ))}
        </ul>
      )}
    </section>
  );
}
