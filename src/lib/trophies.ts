/** What scripts/import-psn.mjs writes: public/data/trophies.json and trophy-lists.json. */
export type Grade = 'bronze' | 'silver' | 'gold' | 'platinum';
/** In the order the counts are stored. */
export const GRADES: Grade[] = ['bronze', 'silver', 'gold', 'platinum'];

export interface TrophySet {
  id: string;
  /** As PSN has it, which can be shortened or in Japanese. */
  name: string;
  platforms: string[];
  /** See `picture`. */
  icon: string;
  /** When PSN last touched the set. That can be a sync, days after the last trophy or without one. */
  last: string;
  /** PSN's own percentage, which weighs the grades. */
  progress: number;
  /** Bronze, silver, gold, platinum. */
  earned: number[];
  total: number[];
  /** Collection game ids. */
  games: number[];
}

export interface PsnTrophies {
  updated: string;
  sets: TrophySet[];
}

export interface PsnTrophy {
  name: string;
  detail: string;
  type: Grade;
  /** See `picture`. */
  icon: string;
  secret?: boolean;
  dlc?: boolean;
  /** When it was earned; missing if it wasn't. */
  earned?: string;
  /** The share of players who have it, in percent. */
  rate?: number;
}

export type TrophyLists = Record<string, PsnTrophy[]>;

export interface Earned {
  trophy: PsnTrophy;
  set: TrophySet;
  /** The day it was earned at home, yyyy-mm-dd. */
  day: string;
}

export const sum = (counts: number[]) => counts.reduce((a, b) => a + b, 0);

const homeDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Belgrade', year: 'numeric', month: '2-digit', day: '2-digit' });
/** PSN keeps UTC; a trophy earned after midnight belongs to the new day. */
export const dayOf = (iso: string) => homeDay.format(new Date(iso));

const homeHour = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Belgrade', hour: '2-digit', hourCycle: 'h23' });
export const hourOf = (iso: string) => Number(homeHour.format(new Date(iso)));

/** Every trophy earned, newest first. */
export function allEarned(sets: TrophySet[], lists: TrophyLists): Earned[] {
  return sets
    .flatMap((set) => (lists[set.id] ?? []).flatMap((trophy) => (trophy.earned ? [{ trophy, set, day: dayOf(trophy.earned) }] : [])))
    .sort((a, b) => b.trophy.earned!.localeCompare(a.trophy.earned!));
}

/** A set's or trophy's picture: our copy, or Sony's own (a whole address) where the importer couldn't get one. */
export const picture = (set: TrophySet, icon: string) => (icon.startsWith('https:') ? icon : `${import.meta.env.BASE_URL}images/trophies/${set.id}/${icon}.webp`);
