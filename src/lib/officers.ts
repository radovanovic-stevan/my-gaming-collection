import { imageUrl } from './format';
import { OFFICERS, type Faction, type Officer } from './officerRoster';

/** One set of levels: an entry of public/data/officers.json. */
export interface OfficerGame {
  /** Ids in the collection. A game and its Xtreme Legends share their levels, so they're one entry, main game first. */
  games: number[];
  /** The ids of everyone playable in any of them. */
  roster: string[];
  levels: Record<string, number>;
  /**
   * For a game with ranks that count down to 1 (MAX): the rank everyone starts at. `levels` still counts up,
   * so with 16 ranks, rank 16 is stored as 1 and MAX as 16.
   */
  ranks?: number;
  /** The highest level in the game (`ranks` says it for a game with ranks). Without one, the game is left out of the weighted score. */
  max?: number;
}

/** How far through a game's levels someone is: 0 where everyone starts, 100 at the top. */
export function progress(g: OfficerGame, level: number | null): number {
  const max = g.ranks ?? g.max;
  return max && level ? Math.min(100, ((level - 1) / (max - 1)) * 100) : 0;
}
/** What each levelled game after the first adds to the weighted score. */
export const EXTRA_GAME = 0.25;

/** A level as its game shows it: the number, or the rank it stands for. */
export const showLevel = (g: OfficerGame, level: number) => (!g.ranks ? String(level) : level === g.ranks ? 'MAX' : String(g.ranks + 1 - level));

/** The level for what was typed, as the game shows it; throws if the game has no such level. */
export function readLevel(g: OfficerGame, typed: string): number {
  const text = typed.trim();
  if (!g.ranks) {
    if (!/^[1-9]\d*$/.test(text)) throw new Error('A level is a whole number from 1 up.');
    if (g.max && Number(text) > g.max) throw new Error(`The highest level is ${g.max}.`);
    return Number(text);
  }
  const rank = /^max$/i.test(text) ? 1 : /^\d+$/.test(text) ? Number(text) : 0;
  if (rank < 1 || rank > g.ranks) throw new Error(`A rank is ${g.ranks} down to 1, or MAX.`);
  return g.ranks + 1 - rank;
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
  /** Over the games they have a level in, to one decimal. */
  average: number;
  /** Progress in every game added up, then a bonus for each levelled game after the first. */
  weighted: number;
  /** 1 is the highest by the chosen sort; null before any level is in. */
  rank: number | null;
  games: { game: OfficerGame; level: number | null }[];
  played: number;
  /** Games where they're past the level (or rank) everyone starts at. */
  raised: number;
}

export type SortBy = 'total' | 'average' | 'weighted';

/** Everyone, highest first. */
export function standings(data: OfficerGame[], by: SortBy = 'total'): Standing[] {
  const list = OFFICERS.map((officer): Standing => {
    const games = data.filter((g) => g.roster.includes(officer.id)).map((game) => ({ game, level: game.levels[officer.id] ?? null }));
    const total = games.reduce((n, g) => n + (g.level ?? 0), 0);
    const played = games.filter((g) => g.level).length;
    const raised = games.filter((g) => (g.level ?? 0) > 1).length;
    const points = games.map((g) => progress(g.game, g.level)).filter((p) => p > 0);
    const weighted = Math.round(points.reduce((n, p) => n + p, 0) * (1 + EXTRA_GAME * Math.max(0, points.length - 1)));
    return { officer, total, weighted, average: played ? Math.round((total / played) * 10) / 10 : 0, rank: null, games, played, raised };
  });
  list.sort((a, b) => b[by] - a[by] || b.total - a.total);
  list.forEach((s, i) => {
    if (s.total) s.rank = i && list[i - 1][by] === s[by] ? list[i - 1].rank : i + 1;
  });
  return list;
}
