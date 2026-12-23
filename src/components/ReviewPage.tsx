import { useEffect, useMemo, useState } from 'react';
import type { Game, GameConsole, GotcData } from '../types';
import { createLinker } from '../lib/links';
import { reviewPath } from '../lib/review';
import { YearReview } from './YearReview';

const load = <T,>(file: string): Promise<T> =>
  fetch(`${import.meta.env.BASE_URL}data/${file}`, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))));

const openYear = (year: number) => location.assign(`${import.meta.env.BASE_URL}${reviewPath(year)}`);

/** One year's review on a page of its own (/review/<year>/), for sharing: nothing around it but a way into the collection. */
export default function ReviewPage({ year: yearNo }: { year: number }) {
  const [data, setData] = useState<{ games: Game[]; gotc: GotcData; consoles: GameConsole[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    document.title = `${yearNo} in review · Game Collection`;
    Promise.all([load<Game[]>('games.json'), load<GotcData>('gotc.json'), load<GameConsole[]>('consoles.json')])
      .then(([games, gotc, consoles]) => setData({ games, gotc, consoles }))
      .catch((e) => setError(String(e)));
  }, [yearNo]);
  const link = useMemo(() => createLinker(data?.games ?? []), [data]);

  const year = data?.gotc.years.find((y) => y.year === yearNo);
  if (data && year) {
    return (
      <YearReview
        year={year}
        previous={data.gotc.years.find((y) => y.year < yearNo) ?? null}
        link={link}
        consoles={data.consoles}
        collectionUrl={import.meta.env.BASE_URL}
        onOpenYear={openYear}
      />
    );
  }
  return (
    <div className="yr-backdrop yr-page">
      <p className="yr-page-note">{error ? `Couldn't load the review: ${error}` : data ? `There's no review for ${yearNo}.` : 'Loading…'}</p>
      <a className="yr-button yr-visit" href={import.meta.env.BASE_URL}>
        Open the collection
      </a>
    </div>
  );
}
