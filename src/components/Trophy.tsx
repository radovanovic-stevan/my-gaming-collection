import { formatDate } from '../lib/format';
import { dayOf, picture, type Grade, type PsnTrophy, type TrophySet } from '../lib/trophies';

export function Cup({ grade }: { grade: Grade }) {
  return (
    <svg className={`tr-cup ${grade}`} viewBox="0 0 16 16" role="img" aria-label={grade}>
      <path d="M4 1h8v1.5h2.5V5A3.5 3.5 0 0 1 11.4 8.4 4 4 0 0 1 9 10.3V12h2.5v2h-7v-2H7v-1.7a4 4 0 0 1-2.4-1.9A3.5 3.5 0 0 1 1.5 5V2.5H4zm0 3H3v1c0 .7.4 1.3 1 1.7zm8 0v2.7c.6-.4 1-1 1-1.7V4z" />
    </svg>
  );
}

/** One trophy; `from` names the game where it isn't clear from the page. */
export function Trophy({ set, trophy, secrets, from }: { set: TrophySet; trophy: PsnTrophy; /** Names the secret ones not earned yet. */ secrets?: boolean; from?: React.ReactNode }) {
  const hidden = trophy.secret && !trophy.earned && !secrets;
  return (
    <li className={trophy.earned ? 'earned' : undefined}>
      <img src={picture(set, trophy.icon)} alt="" width={48} height={48} loading="lazy" decoding="async" />
      <div>
        <b>
          <Cup grade={trophy.type} /> {hidden ? 'Secret trophy' : trophy.name}
        </b>
        {from}
        {!hidden && <span className="muted small">{trophy.detail}</span>}
      </div>
      <span className="tr-side small">
        {trophy.earned && <span>{formatDate(dayOf(trophy.earned))}</span>}
        {trophy.rate !== undefined && <span className="muted">{trophy.rate}%</span>}
      </span>
    </li>
  );
}
