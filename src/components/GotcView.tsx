import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AwardValue, Game, GameConsole, GameRef, GotcData, GotcYear, GotmMonth } from '../types';
import { isConsoleRef, isGameRef } from '../lib/links';
import { ConsoleCover } from './ConsolesView';
import { RefCover, RefTitle } from './GameRefView';
import { MomentNotes } from './MomentNotes';
import { YearEditor } from './YearEditor';
import { YearReview } from './YearReview';
import { buildAllTime } from '../lib/allTime';
import { useFocus } from '../lib/focus';
import { PODIUM, isGenreAward, isPlatformAward, isQuarter } from '../lib/awards';

interface Props {
  data: GotcData;
  link: (ref: GameRef) => Game | null;
  onOpen: (game: Game) => void;
  /** Local editing (dev server only). */
  editable: boolean;
  games: Game[];
  /** Game of the Month data, used to fill in a year's stats while editing. */
  months: GotmMonth[] | null;
  /** For the Console of the Year; null until loaded. */
  consoles: GameConsole[] | null;
  onOpenConsole: (id: number) => void;
  onChange: (data: GotcData) => void;
  /** An item picked in the What's new pop-up, to show once. */
  focus?: number;
  onFocused?: () => void;
}

type Group = { title: string; test: (category: string) => boolean };

// Yearly categories, in display order. The top three GOTY places get a podium instead.
const YEAR_GROUPS: Group[] = [
  { title: 'Quarters', test: isQuarter },
  { title: 'Platforms', test: isPlatformAward },
  { title: 'Genres', test: isGenreAward },
  { title: 'Highlights', test: () => true },
];

/** Puts each item into the first group whose test it passes. */
function groupBy<T>(items: T[], groups: Group[], category: (item: T) => string) {
  const out = groups.map((g) => ({ title: g.title, items: [] as T[] }));
  for (const item of items) out[groups.findIndex((g) => g.test(category(item)))].items.push(item);
  return out.filter((g) => g.items.length);
}

function Award({ value, link, onOpen, size = 'small' }: { value: AwardValue | null; link: Props['link']; onOpen: Props['onOpen']; size?: 'small' | 'large' }) {
  if (!value) return <span className="muted">No winner</span>;
  if (isConsoleRef(value)) return null; // Shown by ConsoleAward.
  if (!isGameRef(value)) return <span className="award-text">{value.text}</span>;
  const game = link(value);
  return (
    <div className={`award-game award-${size}`}>
      <button className="award-cover" onClick={() => game && onOpen(game)} disabled={!game} aria-label={value.title}>
        <RefCover entry={value} game={game} />
      </button>
      <RefTitle entry={value} game={game} onOpen={onOpen} />
    </div>
  );
}

/** A console that won, with its picture; opens it in the Consoles tab. */
function ConsoleAward({ id, consoles, onOpen }: { id: number; consoles: GameConsole[] | null; onOpen: (id: number) => void }) {
  const item = consoles?.find((c) => c.id === id);
  if (!item) return <span className="muted">{consoles ? 'Not in the consoles any more' : 'Loading…'}</span>;
  return (
    <div className="award-game award-small award-console">
      <button className="award-cover" onClick={() => onOpen(id)} aria-label={item.name}>
        <ConsoleCover item={item} />
      </button>
      <button className="ref-link" onClick={() => onOpen(id)} title="Open in Consoles">
        <span className="ref-title">{item.name}</span>
      </button>
    </div>
  );
}

function YearStats({ year, link, onOpen, children }: { year: GotcYear; link: Props['link']; onOpen: Props['onOpen']; children?: ReactNode }) {
  const s = year.stats;
  return (
    <aside className="year-stats">
      <div className="year-totals">
        {s.gamesCompleted !== undefined && (
          <div>
            <b>{s.gamesCompleted}</b>
            <span>completed</span>
          </div>
        )}
        {s.gamesBought !== undefined && (
          <div>
            <b>{s.gamesBought}</b>
            <span>bought</span>
          </div>
        )}
      </div>
      {s.consolesBought?.length ? (
        <div className="stat-block">
          <h4>Consoles bought</h4>
          <div className="chips">
            {s.consolesBought.map((c) => (
              <span key={c} className="chip static">
                {c}
              </span>
            ))}
          </div>
        </div>
      ) : null}
      {s.multipleGotmWinners?.length ? (
        <div className="stat-block">
          <h4>Game of the Month more than once</h4>
          <ul className="plain-list">
            {s.multipleGotmWinners.map((g) => (
              <li key={g.title}>
                <RefTitle entry={g} game={link(g)} onOpen={onOpen} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {s.ratingChanges?.length ? (
        <div className="stat-block">
          <h4>Rating changes</h4>
          <ul className="plain-list">
            {s.ratingChanges.map((r) => (
              <li key={r.title}>
                {r.title}{' '}
                <span className="muted">
                  {r.from} → <b className={r.to < r.from ? 'down' : 'up'}>{r.to}</b>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {s.honorableMentions?.length ? (
        <div className="stat-block">
          <h4>Moment of the Year: honourable mentions</h4>
          <ul className="plain-list">
            {s.honorableMentions.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {children}
    </aside>
  );
}

export function GotcView({ data, link, onOpen, editable, games, months, consoles, onOpenConsole, onChange, focus, onFocused }: Props) {
  const [mode, setMode] = useState<'yearly' | 'all-time'>('yearly');
  const [yearNo, setYearNo] = useState<number | undefined>(data.years[0]?.year);
  const year: GotcYear | undefined = data.years.find((y) => y.year === yearNo) ?? data.years[0];
  // undefined: closed; null: adding; otherwise what's being edited.
  const [editingYear, setEditingYear] = useState<GotcYear | null | undefined>(undefined);
  // The year whose review is playing; a link with ?review=<year> starts it.
  const [reviewing, setReviewing] = useState<number | null>(() => {
    const y = Number(new URLSearchParams(location.search).get('review'));
    return data.years.some((x) => x.year === y) ? y : null;
  });
  useEffect(() => {
    const p = new URLSearchParams(location.search);
    if (reviewing === null) p.delete('review');
    else p.set('review', String(reviewing));
    const next = `?${p}`;
    if (next !== location.search) history.replaceState(null, '', next);
  }, [reviewing]);
  const reviewYear = data.years.find((y) => y.year === reviewing);
  const closeReview = useCallback(() => {
    if (reviewYear) setYearNo(reviewYear.year);
    setMode('yearly');
    setReviewing(null);
  }, [reviewYear]);
  useFocus(focus, onFocused, (year) => {
    setMode('yearly');
    setYearNo(year);
  });
  const allTime = useMemo(() => buildAllTime(games), [games]);
  // Moments are written down for the year that's still going, which has no awards entry yet.
  const notesYear = new Date().getFullYear();
  const notes = data.notes?.[String(notesYear)] ?? [];

  const podium = year ? PODIUM.map((c) => year.awards.find((a) => a.category === c)) : [];
  const rest = year ? year.awards.filter((a) => !PODIUM.includes(a.category)) : [];

  const onYearSaved = (saved: GotcYear, previousKey: number | null) => {
    const others = data.years.filter((y) => y.year !== saved.year && y.year !== previousKey);
    onChange({ ...data, years: [...others, saved].sort((a, b) => b.year - a.year) });
    setYearNo(saved.year);
    setEditingYear(undefined);
  };
  const onYearDeleted = (key: number) => {
    onChange({ ...data, years: data.years.filter((y) => y.year !== key) });
    setYearNo(undefined);
    setEditingYear(undefined);
  };

  return (
    <section className="awards">
      <div className="awards-head">
        <div>
          <h2>Awards</h2>
          <p className="muted">
            Favourite games per year and per category.
          </p>
        </div>
        <div className="segmented" role="group" aria-label="View">
          <button className={mode === 'yearly' ? 'on' : ''} onClick={() => setMode('yearly')}>
            Yearly awards
          </button>
          <button className={mode === 'all-time' ? 'on' : ''} onClick={() => setMode('all-time')}>
            All-time top 5
          </button>
        </div>
      </div>

      {mode === 'yearly' ? (
        <>
          <div className="awards-actions">
            <div className="year-picker" role="group" aria-label="Year">
              {data.years.map((y) => (
                <button key={y.year} className={`chip ${y.year === year?.year ? 'on' : ''}`} aria-pressed={y.year === year?.year} onClick={() => setYearNo(y.year)}>
                  {y.year}
                </button>
              ))}
            </div>
            <div className="detail-nav awards-buttons">
              {year && (
                <button className="btn primary" onClick={() => setReviewing(year.year)} aria-label={`${year.year} in review`}>
                  {/* Drawn, since the ▶ character shows as an emoji and makes the button taller. */}
                  <svg className="play-icon" viewBox="0 0 10 12" width="9" height="11" aria-hidden="true">
                    <path d="M0 0v12l10-6z" fill="currentColor" />
                  </svg>
                  {/* Phones show the short label; the year is picked just above. */}
                  <span className="label-long">{year.year} in review</span>
                  <span className="label-short">Review</span>
                </button>
              )}
              {editable && year && (
                <button className="btn" onClick={() => setEditingYear(year)}>
                  Edit {year.year}
                </button>
              )}
              {editable && (
                <button className="btn primary" onClick={() => setEditingYear(null)}>
                  + Add year
                </button>
              )}
            </div>
          </div>

          {!year ? (
            <div className="empty">No years yet.</div>
          ) : (
            <div className="gotc-year">
              <div>
                <h3 className="section-title">Game of the Year {year.year}</h3>
                <ol className="podium">
                  {podium.map((a, i) =>
                    a ? (
                      <li key={a.category} className={`podium-${i + 1}`}>
                        <span className="podium-place">{['🥇 Winner', '🥈 Runner-up', '🥉 Third place'][i]}</span>
                        <Award value={a.winner} link={link} onOpen={onOpen} size="large" />
                      </li>
                    ) : null,
                  )}
                </ol>

                {groupBy(rest, YEAR_GROUPS, (a) => a.category).map((group) => (
                  <div key={group.title} className="award-group">
                    <h3 className="section-title">{group.title}</h3>
                    <ul className="award-grid">
                      {group.items.map((a) => (
                        <li key={a.category} className="award-card">
                          <span className="award-category">{a.category}</span>
                          {isConsoleRef(a.winner) ? (
                            <ConsoleAward id={a.winner.console} consoles={consoles} onOpen={onOpenConsole} />
                          ) : (
                            <Award value={a.winner} link={link} onOpen={onOpen} />
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              <YearStats year={year} link={link} onOpen={onOpen}>
                {editable && (
                  <MomentNotes
                    year={notesYear}
                    notes={notes}
                    onSaved={(saved) => onChange({ ...data, notes: { ...data.notes, [String(notesYear)]: saved } })}
                  />
                )}
              </YearStats>
            </div>
          )}
        </>
      ) : (
        <>
          <p className="all-time-note muted small">Worked out from the collection: the highest rated games, and on a tie the one completed most recently.</p>
          {(['Overall', 'By year', 'Platforms', 'Genres'] as const).map((group) => (
            <div key={group} className="award-group">
              <h3 className="section-title">{group}</h3>
              <ul className="ranking-grid">
                {allTime
                  .filter((c) => c.group === group)
                  .map((c) => (
                    <li key={c.category} className="ranking-card">
                      <div className="ranking-head">
                        <h4>{c.category}</h4>
                      </div>
                      <ol>
                        {c.ranking.map((g, i) => (
                          <li key={g.id}>
                            <span className="rank">{i + 1}</span>
                            <span className="rank-thumb">
                              <RefCover entry={g} game={g} />
                            </span>
                            <RefTitle entry={g} game={g} onOpen={onOpen} />
                            <span className="rank-rating">{g.rating}</span>
                          </li>
                        ))}
                      </ol>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </>
      )}

      {reviewYear && (
        <YearReview
          year={reviewYear}
          // Years are newest first, so the one before is next in the list.
          previous={data.years.find((y) => y.year < reviewYear.year) ?? null}
          link={link}
          consoles={consoles}
          onClose={closeReview}
          onOpenYear={setReviewing}
        />
      )}

      {editingYear !== undefined && (
        <YearEditor
          year={editingYear}
          years={data.years}
          notes={data.notes}
          months={months}
          games={games}
          consoles={consoles ?? []}
          link={link}
          onSaved={onYearSaved}
          onDeleted={onYearDeleted}
          onClose={() => setEditingYear(undefined)}
        />
      )}
    </section>
  );
}
