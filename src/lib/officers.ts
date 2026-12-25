import { imageUrl } from './format';
import { OFFICERS, type Faction, type Officer } from './officerRoster';

/** One set of levels: an entry of public/data/officers.json. */
export interface OfficerGame {
  /** Ids in the collection. A game and its Xtreme Legends share their levels, so they're one entry, main game first. */
  games: number[];
  /** The ids of everyone playable in any of them. */
  roster: string[];
  levels: Record<string, number>;
}

/** What an entry is known by, in the API and in the page. */
export const keyOf = (g: OfficerGame) => g.games[0];

export const FACTIONS: { id: Faction; name: string; kanji: string }[] = [
  { id: 'wei', name: 'Wei', kanji: '魏' },
  { id: 'wu', name: 'Wu', kanji: '呉' },
  { id: 'shu', name: 'Shu', kanji: '蜀' },
  { id: 'jin', name: 'Jin', kanji: '晋' },
  { id: 'han', name: 'Other', kanji: '漢' },
  { id: 'sengoku', name: 'Samurai', kanji: '戦' },
  { id: 'myth', name: 'Orochi', kanji: '蛇' },
];

/** Koei's own art, cut out on a 538x460 sheet. The Orochi 4 site has everyone but Loki, whom it keeps a secret. */
export const portrait = (o: Officer) => (o.id === 'loki' ? null : imageUrl(`officer-${o.id}.webp`));

/** Total levels at which a banner gets its next bit of gold. */
export const HONOURS = [1, 50, 150, 300, 500];
export const honour = (total: number) => HONOURS.filter((h) => total >= h).length;

export interface Standing {
  officer: Officer;
  /** Their levels in every game, added up. */
  total: number;
  /** 1 is the highest total; null before any level is in. */
  rank: number | null;
  games: { game: OfficerGame; level: number | null }[];
  played: number;
}

/** Everyone, highest total first. */
export function standings(data: OfficerGame[]): Standing[] {
  const list = OFFICERS.map((officer): Standing => {
    const games = data.filter((g) => g.roster.includes(officer.id)).map((game) => ({ game, level: game.levels[officer.id] ?? null }));
    const total = games.reduce((n, g) => n + (g.level ?? 0), 0);
    return { officer, total, rank: null, games, played: games.filter((g) => g.level).length };
  });
  list.sort((a, b) => b.total - a.total);
  list.forEach((s, i) => {
    if (s.total) s.rank = i && list[i - 1].total === s.total ? list[i - 1].rank : i + 1;
  });
  return list;
}

/** Made-up levels, the same every time, to see the page filled in. Never saved. */
export function sampleLevels(data: OfficerGame[]): OfficerGame[] {
  // The final mixing matters: without it, similar ids get similar numbers.
  const hash = (s: string) => {
    let h = [...s].reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
  };
  return data.map((g) => ({
    ...g,
    levels: Object.fromEntries(
      OFFICERS.filter((o) => g.roster.includes(o.id) && hash(`${keyOf(g)}/${o.id}`) < 0.2 + 0.75 * hash(o.id)).map((o) => [o.id, Math.max(1, Math.round(99 * hash(`${o.id}/${keyOf(g)}`) * (0.3 + 0.7 * hash(o.id))))]),
    ),
  }));
}
