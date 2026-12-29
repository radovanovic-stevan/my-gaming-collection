import { useState } from 'react';
import type { ChecklistCollection, ChecklistItem, ChecklistSeries, IssueCatalogue, IssueInfo } from '../types';
import { api } from '../lib/api';
import { EditionFilter } from './EditionFilter';
import { SeriesEditor } from './SeriesEditor';
import { useFocus } from '../lib/focus';
import { imageUrl } from '../lib/format';
import { IssueDetail, issueCover, smallCover } from './IssueDetail';

interface Props {
  /** File and API name of the collection, e.g. "dylan-dog". */
  slug: string;
  data: ChecklistCollection;
  /** Covers and story details; null until they've loaded. */
  issues: IssueCatalogue | null;
  /** Local editing (dev server only). */
  editable: boolean;
  onChange: (data: ChecklistCollection) => void;
  /** An item picked in the What's new pop-up, to show once. */
  focus?: number;
  onFocused?: () => void;
}

type Show = 'all' | 'owned' | 'missing';
type Look = 'covers' | 'numbers';
const LOOK_KEY = 'checklist-look';

type FilterKey = 'writer' | 'artist' | 'coverArtist' | 'year';
const FILTERS: { key: FilterKey; label: string }[] = [
  { key: 'writer', label: 'Story' },
  { key: 'artist', label: 'Art' },
  { key: 'coverArtist', label: 'Cover' },
  { key: 'year', label: 'Year' },
];
const NO_FILTERS: Record<FilterKey, string> = { writer: '', artist: '', coverArtist: '', year: '' };
const byName = new Intl.Collator('sr-Latn').compare;

/** What an issue has for a filter: its year, or everyone credited. */
const valuesOf = (info: IssueInfo | undefined, key: FilterKey): string[] => (key === 'year' ? (info?.date ? [info.date.slice(0, 4)] : []) : (info?.[key]?.split(', ') ?? []));

export function ChecklistView({ slug, data, issues, editable, onChange, focus, onFocused }: Props) {
  const [show, setShow] = useState<Show>('all');
  const [look, setLook] = useState<Look>(() => (localStorage.getItem(LOOK_KEY) === 'numbers' ? 'numbers' : 'covers'));
  const [filters, setFilters] = useState(NO_FILTERS);
  // Ids of the series to show; none means all of them.
  const [editions, setEditions] = useState<number[]>([]);
  const [open, setOpen] = useState<{ series: number; label: string } | null>(null);
  // In ticking mode a click on an issue marks it owned or missing and saves straight away.
  const [ticking, setTicking] = useState(false);
  // undefined: closed; null: adding a series; otherwise the series being edited.
  const [editing, setEditing] = useState<ChecklistSeries | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const clearFilters = () => {
    setFilters(NO_FILTERS);
    setEditions([]);
  };
  useFocus(focus, onFocused, (id) => {
    setShow('all');
    clearFilters();
    return `series-${id}`;
  });

  const replace = (saved: ChecklistSeries, position?: number) => {
    const rest = data.series.filter((s) => s.id !== saved.id);
    const at = position ?? data.series.findIndex((s) => s.id === saved.id);
    rest.splice(at < 0 ? rest.length : at, 0, saved);
    onChange({ ...data, series: rest });
  };

  /** Shows the change at once and puts the old state back if saving fails. */
  const save = async (next: ChecklistSeries, position?: number) => {
    const before = data;
    replace(next, position);
    setError(null);
    try {
      await api.updateSeries(slug, next.id, { name: next.name, kind: next.kind, items: next.items, position });
    } catch (e) {
      onChange(before);
      setError(`Couldn't save ${next.name}: ${e instanceof Error ? e.message : e}`);
    }
  };

  const toggle = (series: ChecklistSeries, label: string) =>
    save({ ...series, items: series.items.map((i) => (i.label === label ? { ...i, owned: !i.owned } : i)) });

  const addNext = (series: ChecklistSeries) => {
    const next = Math.max(0, ...series.items.map((i) => Number(i.label))) + 1;
    save({ ...series, items: [...series.items, { label: String(next), owned: true }] });
  };

  const move = (series: ChecklistSeries, d: number) => save(series, data.series.findIndex((s) => s.id === series.id) + d);

  const pickLook = (next: Look) => {
    setLook(next);
    localStorage.setItem(LOOK_KEY, next);
  };

  const filtering = FILTERS.some(({ key }) => filters[key]);
  /** Whether an issue fits the filters, leaving one out when counting that one's own choices. */
  const fits = (s: ChecklistSeries, i: ChecklistItem, except?: FilterKey) =>
    FILTERS.every(({ key }) => key === except || !filters[key] || valuesOf(issues?.[s.id]?.[i.label], key).includes(filters[key]));
  const inShow = (i: ChecklistItem) => show === 'all' || i.owned === (show === 'owned');
  const shown = (s: ChecklistSeries) => s.items.filter((i) => inShow(i) && fits(s, i));
  const inEditions = editions.length ? data.series.filter((s) => editions.includes(s.id)) : data.series;
  const visible = filtering ? inEditions.filter((s) => shown(s).length) : inEditions;

  const choices = (key: FilterKey): [string, number][] => {
    const counts = new Map<string, number>(filters[key] ? [[filters[key], 0]] : []);
    for (const s of inEditions) {
      for (const i of s.items) {
        if (inShow(i) && fits(s, i, key)) for (const v of valuesOf(issues?.[s.id]?.[i.label], key)) counts.set(v, (counts.get(v) ?? 0) + 1);
      }
    }
    return [...counts].sort(([a], [b]) => (key === 'year' ? b.localeCompare(a) : byName(a, b)));
  };
  const hint = (s: ChecklistSeries, i: ChecklistItem) => {
    const title = s.kind === 'numbers' ? issues?.[s.id]?.[i.label]?.title : undefined;
    return `${title ? `${title} · ` : ''}${i.owned ? 'Owned' : 'Missing'}`;
  };

  const openSeries = open && data.series.find((s) => s.id === open.series);
  const openItem = openSeries && openSeries.items.find((i) => i.label === open.label);
  // Prev and next follow what's on screen; an item just marked can drop out of the filter, so fall back to all of them.
  const around = openSeries && openItem ? (shown(openSeries).includes(openItem) ? shown(openSeries) : openSeries.items) : [];
  const at = openItem ? around.indexOf(openItem) : -1;
  const goTo = (i: number) => (openSeries && around[i] ? () => setOpen({ series: openSeries.id, label: around[i].label }) : undefined);

  const onSaved = (saved: ChecklistSeries) => {
    replace(saved);
    setEditing(undefined);
  };
  const onDeleted = (id: number) => {
    onChange({ ...data, series: data.series.filter((s) => s.id !== id) });
    setEditing(undefined);
  };

  return (
    <section className="awards checklist">
      <div className="awards-head">
        <p className="legend muted">
          <span>
            <span className="issue owned swatch">1</span> owned
          </span>
          <span>
            <span className="issue swatch">1</span> missing
          </span>
        </p>
        <div className="awards-actions">
          <div className="segmented" role="group" aria-label="View">
            {(['covers', 'numbers'] as const).map((l) => (
              <button key={l} className={look === l ? 'on' : ''} aria-pressed={look === l} onClick={() => pickLook(l)}>
                {l === 'covers' ? 'Covers' : 'Numbers'}
              </button>
            ))}
          </div>
          <div className="segmented" role="group" aria-label="Show">
            {(['all', 'owned', 'missing'] as const).map((s) => (
              <button key={s} className={show === s ? 'on' : ''} aria-pressed={show === s} onClick={() => setShow(s)}>
                {s === 'all' ? 'All' : s === 'owned' ? 'Owned' : 'Missing'}
              </button>
            ))}
          </div>
          {editable && (
            <>
              <button className={`btn ${ticking ? 'on' : ''}`} aria-pressed={ticking} onClick={() => setTicking(!ticking)} title="Click issues to mark them owned or missing">
                {ticking ? 'Done' : 'Tick off issues'}
              </button>
              <button className="btn primary" onClick={() => setEditing(null)}>
                + Add series
              </button>
            </>
          )}
        </div>
      </div>

      {error && <p className="error">{error}</p>}
      {ticking && <p className="legend muted">Click an issue to switch it between owned and missing, or + to add the next number. Changes are saved as you go.</p>}

      <div className="issue-filters" role="group" aria-label="Filters">
        <EditionFilter options={data.series.map((s) => ({ id: s.id, name: s.name, count: shown(s).length }))} picked={editions} onChange={setEditions} />
        {issues &&
          FILTERS.map(({ key, label }) => (
            <select key={key} className={filters[key] ? 'on' : ''} aria-label={label} value={filters[key]} onChange={(e) => setFilters({ ...filters, [key]: e.target.value })}>
              <option value="">{label}: All</option>
              {choices(key).map(([value, n]) => (
                <option key={value} value={value}>
                  {value} ({n})
                </option>
              ))}
            </select>
          ))}
        {(filtering || editions.length > 0) && (
          <button className="link" onClick={clearFilters}>
            Clear
          </button>
        )}
      </div>

      {filtering && visible.length === 0 && <p className="empty">No issues match.</p>}

      {look === 'covers' && visible.length > 1 && (
        <nav className="series-jump" aria-label="Series">
          {visible.map((s) => (
            <button key={s.id} className="chip" onClick={() => document.getElementById(`series-${s.id}`)?.scrollIntoView({ block: 'start' })}>
              {s.name}
            </button>
          ))}
        </nav>
      )}

      <ul className={`series-grid ${look === 'covers' ? 'with-covers' : ''}`}>
        {visible.map((s) => {
          const index = data.series.indexOf(s);
          // With a filter on, the count and the bar are for what it matches.
          const counted = s.items.filter((i) => fits(s, i));
          const owned = counted.filter((i) => i.owned).length;
          const items = shown(s);
          const pct = counted.length ? (owned / counted.length) * 100 : 0;
          return (
            <li key={s.id} id={`series-${s.id}`} className="series-card">
              <header className="series-head">
                <h3>{s.name}</h3>
                <span className="muted nowrap">
                  <b>{owned}</b> / {counted.length}
                </span>
                {editable && (
                  <span className="series-tools">
                    {ticking && (
                      <>
                        <button className="icon-btn" disabled={index === 0} onClick={() => move(s, -1)} title="Move up">
                          ⌃
                        </button>
                        <button className="icon-btn" disabled={index === data.series.length - 1} onClick={() => move(s, 1)} title="Move down">
                          ⌄
                        </button>
                      </>
                    )}
                    <button className="link" onClick={() => setEditing(s)}>
                      Edit
                    </button>
                  </span>
                )}
              </header>
              <div className="series-progress" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`${s.name} progress`}>
                <span style={{ width: `${pct}%` }} />
              </div>

              {items.length === 0 && !(ticking && s.kind === 'numbers') ? (
                <p className="muted small">{show === 'missing' ? 'Nothing missing.' : show === 'owned' ? 'None yet.' : 'No issues yet.'}</p>
              ) : look === 'covers' ? (
                <ol className="cover-wall">
                  {items.map((i) => {
                    const cover = issues?.[s.id]?.[i.label]?.covers[0];
                    return (
                      <li key={i.label}>
                        <button
                          className={`wall-issue ${i.owned ? 'owned' : ''}`}
                          aria-label={`${s.name} ${i.label}, ${hint(s, i)}`}
                          aria-pressed={ticking ? i.owned : undefined}
                          title={hint(s, i)}
                          onClick={() => (ticking ? toggle(s, i.label) : setOpen({ series: s.id, label: i.label }))}
                        >
                          {cover ? <img src={imageUrl(issueCover(smallCover(cover)))} alt="" loading="lazy" decoding="async" /> : <span className="issue-blank">{s.kind === 'numbers' ? i.label : ''}</span>}
                          <span className="wall-label">{i.label}</span>
                        </button>
                      </li>
                    );
                  })}
                  {ticking && !filtering && s.kind === 'numbers' && (
                    <li>
                      <button className="wall-issue add" onClick={() => addNext(s)} title="Add the next issue as owned">
                        <span className="issue-blank">+</span>
                      </button>
                    </li>
                  )}
                </ol>
              ) : s.kind === 'numbers' ? (
                <ol className="issue-grid">
                  {items.map((i) =>
                    ticking ? (
                      <li key={i.label}>
                        <button className={`issue ${i.owned ? 'owned' : ''}`} aria-pressed={i.owned} onClick={() => toggle(s, i.label)}>
                          {i.label}
                        </button>
                      </li>
                    ) : (
                      <li key={i.label} className={`issue ${i.owned ? 'owned' : ''}`} title={hint(s, i)}>
                        {i.label}
                      </li>
                    ),
                  )}
                  {ticking && !filtering && (
                    <li>
                      <button className="issue add" onClick={() => addNext(s)} title="Add the next issue as owned">
                        +
                      </button>
                    </li>
                  )}
                </ol>
              ) : (
                <ul className="title-list">
                  {items.map((i) => (
                    <li key={i.label} className={i.owned ? 'owned' : ''}>
                      {ticking ? (
                        <button className="title-toggle" aria-pressed={i.owned} onClick={() => toggle(s, i.label)}>
                          <span className="tick">{i.owned ? '✓' : ''}</span>
                          {i.label}
                        </button>
                      ) : (
                        <>
                          <span className="tick">{i.owned ? '✓' : ''}</span>
                          {i.label}
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>

      {openSeries && openItem && (
        <IssueDetail
          series={openSeries}
          item={openItem}
          info={issues?.[openSeries.id]?.[openItem.label]}
          onClose={() => setOpen(null)}
          onPrev={goTo(at - 1)}
          onNext={goTo(at + 1)}
          onToggle={editable ? () => toggle(openSeries, openItem.label) : undefined}
        />
      )}

      {editing !== undefined && (
        <SeriesEditor slug={slug} series={editing} onSaved={onSaved} onAdded={(s) => (onChange({ ...data, series: [...data.series, s] }), setEditing(undefined))} onDeleted={onDeleted} onClose={() => setEditing(undefined)} />
      )}
    </section>
  );
}
