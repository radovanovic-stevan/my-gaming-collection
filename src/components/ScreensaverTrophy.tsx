import { useEffect, useMemo, useState } from 'react';
import type { Game } from '../types';
import { formatDate } from '../lib/format';
import { allEarned, dayOf, picture, type Earned, type Grade, type PsnTrophies, type TrophyLists } from '../lib/trophies';
import { Cup } from './Trophy';
import '../trophies.css';

interface Props {
  psn: { sets: PsnTrophies; lists: TrophyLists };
  games: Game[];
  /** False while the channel is paused or nobody's looking: no new one comes up. */
  running: boolean;
}

/** Quiet time before the first pop-up, and between one and the next. */
const FIRST = 7000;
const GAP = 24000;
/** How often each grade comes up. Drawn evenly, four in five would be bronze and a platinum would take hours. */
const ODDS: [Grade, number][] = [['platinum', 0.12], ['gold', 0.26], ['silver', 0.28], ['bronze', 0.34]];

const pick = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

/** Trophies earned on this day in other years, every other time until they've all been, and any of them in between. */
function createDraw(earned: Earned[]) {
  const today = dayOf(new Date().toISOString());
  const anniversaries = earned.filter((e) => e.day.slice(5) === today.slice(5) && e.day !== today).sort(() => Math.random() - 0.5);
  const grades = ODDS.map(([grade, odds]) => ({ odds, list: earned.filter((e) => e.trophy.type === grade) })).filter((g) => g.list.length);
  const all = grades.reduce((n, g) => n + g.odds, 0);
  let turn = 0;
  return (): Earned => {
    if (turn++ % 2 === 0 && anniversaries.length) return anniversaries.pop()!;
    let at = Math.random() * all;
    return pick((grades.find((g) => (at -= g.odds) < 0) ?? grades[grades.length - 1]).list);
  };
}

/** An old trophy, earned again in the corner of the screensaver the way a PS3 would announce it. */
export default function ScreensaverTrophy({ psn, games, running }: Props) {
  const earned = useMemo(() => allEarned(psn.sets.sets, psn.lists), [psn]);
  const draw = useMemo(() => createDraw(earned), [earned]);
  const titles = useMemo(() => new Map(games.map((g) => [g.id, g.title])), [games]);
  const [shown, setShown] = useState<Earned | null>(null);
  const [seen, setSeen] = useState(0);

  useEffect(() => {
    if (!running || shown || !earned.length) return;
    let dropped = false;
    const t = window.setTimeout(() => {
      const next = draw();
      // Its picture first, so it never slides in with a hole.
      const img = new Image();
      img.src = picture(next.set, next.trophy.icon);
      const show = () => !dropped && setShown(next);
      img.decode().then(show, show);
    }, seen ? GAP : FIRST);
    return () => {
      dropped = true;
      window.clearTimeout(t);
    };
  }, [running, shown, seen, earned, draw]);

  if (!shown) return null;
  const { trophy, set, day } = shown;
  const title = set.games.map((id) => titles.get(id)).find(Boolean) ?? set.name;
  return (
    <div className="ss-trophy" onAnimationEnd={() => (setShown(null), setSeen((n) => n + 1))}>
      <img src={picture(set, trophy.icon)} alt="" />
      <div>
        <span>Trophy earned · {formatDate(day)}</span>
        <strong>
          <Cup grade={trophy.type} /> {trophy.name}
        </strong>
        <span>{title}</span>
      </div>
    </div>
  );
}
