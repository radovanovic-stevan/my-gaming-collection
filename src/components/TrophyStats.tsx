import { useMemo, type ReactNode } from 'react';
import { formatDate } from '../lib/format';
import { hourOf, type Earned, type TrophySet } from '../lib/trophies';
import { Trophy } from './Trophy';

const DAY = 86_400_000;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const STEP = 500;
const number = (n: number) => n.toLocaleString('en');
const stamp = (day: string) => Date.parse(`${day}T00:00:00Z`);

function Columns({ title, counts, labels }: { title: string; counts: number[]; labels: string[] }) {
  const top = Math.max(1, ...counts);
  return (
    <div className="tr-chart">
      <h3 className="section-title">{title}</h3>
      <ul>
        {counts.map((n, i) => (
          <li key={i} title={`${labels[i]}: ${number(n)}`}>
            <span className="small">{n}</span>
            <span className="tr-column" style={{ height: `${(n / top) * 110}px` }} />
            <b className="small">{labels[i]}</b>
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
      weekdays[(new Date(stamp(e.day)).getUTCDay() + 6) % 7]++;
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

  const tiles: [string, ReactNode, ReactNode][] = [
    ['Next milestone', number(s.next), `${number(s.next - earned.length)} to go`],
    ['Longest streak', `${s.streak.length} days`, `from ${formatDate(s.streak.from)}`],
    ['Longest break', `${s.gap.length} days`, `${formatDate(s.gap.from)} to ${formatDate(s.gap.to)}`],
    ['Best day', `${s.best.count} trophies`, <>{formatDate(s.best.day)}{s.best.sets.map((x) => <span key={x.id}>{setLink(x)}</span>)}</>],
    ['Days with a trophy', number(s.days), `${(earned.length / s.days).toFixed(1)} trophies on each`],
    ['Average rarity', `${s.rate.toFixed(1)}%`, 'of players have them'],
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
        <Columns title="By hour" counts={s.hours} labels={s.hours.map((_, h) => String(h))} />
        <Columns title="By weekday" counts={s.weekdays} labels={WEEKDAYS} />
      </div>
      <h3 className="section-title">Milestones</h3>
      <ul className="tr-list">
        {s.milestones.map(({ n, e }) => (
          <Trophy key={n} set={e.set} trophy={e.trophy} from={<span className="small">No. {number(n)} · {setLink(e.set)}</span>} />
        ))}
      </ul>
    </>
  );
}
