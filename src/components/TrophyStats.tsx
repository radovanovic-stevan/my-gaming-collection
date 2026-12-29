import { useMemo, useState, type ReactNode } from 'react';
import { formatDate } from '../lib/format';
import { hourOf, type Earned, type TrophySet } from '../lib/trophies';
import { Trophy } from './Trophy';

const DAY = 86_400_000;
const weekdayOf = (day: string) => (new Date(stamp(day)).getUTCDay() + 6) % 7;
const WEEKDAY_NAMES = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const STEP = 500;
const number = (n: number) => n.toLocaleString('en');
const stamp = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** Bars that open the trophies they stand for. */
function Columns({ title, counts, labels, picked, onPick }: { title: string; counts: number[]; labels: string[]; picked: number | null; onPick: (i: number) => void }) {
  const top = Math.max(1, ...counts);
  return (
    <div className="tr-chart">
      <h3 className="section-title">{title}</h3>
      <ul>
        {counts.map((n, i) => (
          <li key={i}>
            <button disabled={!n} aria-pressed={picked === i} aria-label={`${labels[i]}: ${number(n)} trophies`} title={`${labels[i]}: ${number(n)}`} onClick={() => onPick(i)}>
              <span className="small">{n}</span>
              <span className="tr-column" style={{ height: `${(n / top) * 110}px` }} />
              <b className="small">{labels[i]}</b>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function TrophyStats({ earned, setLink }: { earned: Earned[]; setLink: (s: TrophySet) => ReactNode }) {
  const s = useMemo(() => {
    const first = [...earned].reverse();
    const byDay = new Map<string, Earned[]>();
    for (const e of first) byDay.set(e.day, [...(byDay.get(e.day) ?? []), e]);
    const days = [...byDay.keys()];

    let run = { from: days[0], length: 1 };
    let streak = run;
    let gap = { from: days[0], to: days[0], length: 0 };
    for (let i = 1; i < days.length; i++) {
      const apart = Math.round((stamp(days[i]) - stamp(days[i - 1])) / DAY);
      run = apart === 1 ? { from: run.from, length: run.length + 1 } : { from: days[i], length: 1 };
      if (run.length > streak.length) streak = run;
      if (apart > gap.length) gap = { from: days[i - 1], to: days[i], length: apart };
    }
    const best = [...byDay].reduce((a, b) => (b[1].length > a[1].length ? b : a));

    const hours = Array<number>(24).fill(0);
    const weekdays = Array<number>(7).fill(0);
    for (const e of first) {
      hours[hourOf(e.trophy.earned!)]++;
      weekdays[weekdayOf(e.day)]++;
    }
    const marks = [1, 100, ...Array.from({ length: Math.floor(first.length / STEP) }, (_, i) => (i + 1) * STEP)].filter((n) => n <= first.length);
    return {
      days: days.length,
      streak,
      gap,
      best: { day: best[0], count: best[1].length, sets: [...new Set(best[1].map((e) => e.set))] },
      hours,
      weekdays,
      milestones: marks.map((n) => ({ n, e: first[n - 1] })).reverse(),
      next: (Math.floor(first.length / STEP) + 1) * STEP,
      rate: first.reduce((n, e) => n + (e.trophy.rate ?? 0), 0) / first.length,
    };
  }, [earned]);

  const [picked, setPicked] = useState<{ by: 'hour' | 'weekday'; i: number } | null>(null);
  const pick = (by: 'hour' | 'weekday') => (i: number) => setPicked(picked?.by === by && picked.i === i ? null : { by, i });
  const list = useMemo(() => (picked ? earned.filter((e) => (picked.by === 'hour' ? hourOf(e.trophy.earned!) : weekdayOf(e.day)) === picked.i) : []), [earned, picked]);

  const tiles: [string, ReactNode, ReactNode][] = [
    ['Next Milestone', number(s.next), `${number(s.next - earned.length)} to go`],
    ['Longest Streak', `${s.streak.length} days`, `from ${formatDate(s.streak.from)}`],
    ['Longest Break', `${s.gap.length} days`, `${formatDate(s.gap.from)} to ${formatDate(s.gap.to)}`],
    ['Best Day', `${s.best.count} trophies`, <>{formatDate(s.best.day)}{s.best.sets.map((x) => <span key={x.id}>{setLink(x)}</span>)}</>],
    ['Days With a Trophy', number(s.days), `${(earned.length / s.days).toFixed(1)} trophies on each`],
    ['Average Rarity', `${s.rate.toFixed(1)}%`, 'of players have them'],
  ];

  return (
    <>
      <div className="tr-tiles">
        {tiles.map(([label, value, note]) => (
          <div key={label}>
            <span className="muted small">{label}</span>
            <b>{value}</b>
            <span className="muted small">{note}</span>
          </div>
        ))}
      </div>
      <div className="tr-charts">
        <Columns title="By Hour" counts={s.hours} labels={s.hours.map((_, h) => String(h))} picked={picked?.by === 'hour' ? picked.i : null} onPick={pick('hour')} />
        <Columns title="By Weekday" counts={s.weekdays} labels={WEEKDAYS} picked={picked?.by === 'weekday' ? picked.i : null} onPick={pick('weekday')} />
      </div>
      {picked && (
        <>
          <div className="tr-picked">
            <h3 className="section-title">
              {picked.by === 'hour' ? `${String(picked.i).padStart(2, '0')}:00 to ${String(picked.i).padStart(2, '0')}:59` : WEEKDAY_NAMES[picked.i]} · {number(list.length)}
            </h3>
            <button className="btn" onClick={() => setPicked(null)}>
              Close
            </button>
          </div>
          <ul className="tr-list">
            {list.map((e) => (
              <Trophy key={`${e.set.id}|${e.trophy.icon}`} set={e.set} trophy={e.trophy} from={setLink(e.set)} />
            ))}
          </ul>
        </>
      )}
      <h3 className="section-title">Milestones</h3>
      <ul className="tr-list">
        {s.milestones.map(({ n, e }) => (
          <Trophy key={n} set={e.set} trophy={e.trophy} from={<span className="small">No. {number(n)} · {setLink(e.set)}</span>} />
        ))}
      </ul>
    </>
  );
}
