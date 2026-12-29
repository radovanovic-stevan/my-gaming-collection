export const STATUSES = ['Completed', 'Not Completed', 'Null', 'Unplayable', 'Unrateable'] as const;
export type Status = (typeof STATUSES)[number];

/** Anything with pictures: a list of files in public/images, one of them the cover. */
export interface WithImages {
  id: number;
  images: string[];
  cover: string | null;
}

export interface Game {
  id: number;
  title: string;
  platform: string;
  /** ISO date (yyyy-mm-dd) or free text such as "Late 2013 - Early 2014". */
  acquired: string | null;
  /** ISO date, free text ("Not Registered"), or null. */
  completed: string | null;
  status: Status;
  rating: number | null;
  timesCompleted: number | null;
  percent: number | null;
  /** Minutes played. */
  playtime: number | null;
  genres: string[];
  condition: string[];
  edition: string;
  /** Link to this game's trophy list on PSNProfiles. Not shown: scripts/import-psn.mjs matches trophies by it. */
  trophies?: string | null;
  /** Country the copy was bought in (or, for a gift, where the giver got it). Named as on the world map. */
  boughtIn?: string | null;
  /** How the game is played when the original copy can't be, e.g. "Emulator" or "Modded PS2"; null when it isn't needed. */
  playsVia?: string | null;
  /** Games inside a compilation, listed and searchable but not entries of their own. */
  includes?: string[];
  /** File names inside public/images. */
  images: string[];
  /** The image shown as the game's cover; always one of `images`. */
  cover: string | null;
}

export type SortKey =
  | 'title'
  | 'platform'
  | 'rating'
  | 'status'
  | 'acquired'
  | 'completed'
  | 'playtime'
  | 'timesCompleted'
  | 'percent'
  | 'lastPlayed'
  | 'id';

export interface SortLevel {
  key: SortKey;
  dir: 'asc' | 'desc';
}

export type View = 'grid' | 'table' | 'shelf';

export interface Query {
  search: string;
  platforms: string[];
  statuses: string[];
  genres: string[];
  conditions: string[];
  boughtIn: string[];
  playsVia: string[];
  /** Keys of `FLAGS` in lib/query; a game must pass every one selected. */
  flags: string[];
  acquiredYears: string[];
  completedYears: string[];
  ratingMin: number | null;
  ratingMax: number | null;
  /** 'no' keeps only games with no rating at all; the min/max above don't apply then. */
  rated: 'any' | 'yes' | 'no';
  /** Time machine: yyyy-mm, showing the collection as it stood at the end of that month. */
  asOf: string | null;
  cover: 'any' | 'with' | 'without';
  sort: SortLevel[];
  view: View;
}

// --- Game of the Month / Game of the Category (imported from the sheets) ----

export type PlayStatus = 'completed' | 'in-progress' | 'played' | 'post-completion';

/** A game as the award sheets name it; linked to the collection by title + platform. */
export interface GameRef {
  title: string;
  platform: string;
}

export interface PlayedGame extends GameRef {
  status: PlayStatus | null;
}

export interface GotmMonth {
  /** yyyy-mm */
  month: string;
  gameOfTheMonth: PlayedGame | null;
  /** Games completed that month, including the Game of the Month. */
  completed: number | null;
  bought: number | null;
  /**
   * The games played that month, in order. From October 2026 the Game of the Month is listed here as well,
   * where it falls in the month; before that it was left out. Read it through `monthPlayed` in `lib/gotm`.
   */
  played: PlayedGame[];
}

/** A category winner: a game, a console from the Consoles tab (by its id), or free text. */
export type AwardValue = GameRef | { console: number } | { text: string };

export interface GotcYear {
  year: number;
  awards: { category: string; winner: AwardValue | null }[];
  stats: {
    gamesCompleted?: number;
    gamesBought?: number;
    consolesBought?: string[];
    multipleGotmWinners?: GameRef[];
    honorableMentions?: string[];
    ratingChanges?: { title: string; from: number; to: number }[];
  };
}

export interface GotcData {
  about: string;
  years: GotcYear[];
  /**
   * Moments worth an award, written down as the year goes, by year ("2026"). Only ever shown while local
   * editing is on: the published site never renders them.
   */
  notes?: Record<string, string[]>;
}

// --- Gallery -----------------------------------------------------------------

export interface GalleryEntry {
  id: number;
  /** File name inside public/images. */
  image: string;
  /** When the picture was taken (yyyy-mm-dd), if known. */
  date: string | null;
  description: string;
  /** Games shown in the picture; linked to the collection by title + platform. */
  games: GameRef[];
}

/** A non-game collection (e.g. comics), kept as a checklist per series. */
export interface ChecklistItem {
  /** An issue number, or a title for series without numbers. */
  label: string;
  owned: boolean;
}

export interface ChecklistSeries {
  id: number;
  name: string;
  /** "numbers" shows a grid of issue numbers; "titles" a list of named books. */
  kind: 'numbers' | 'titles';
  items: ChecklistItem[];
}

export interface ChecklistCollection {
  title: string;
  series: ChecklistSeries[];
}

/** An issue as the publisher lists it (public/data/dylan-dog-issues.json, written by scripts/import-dylan-dog.mjs). */
export interface IssueInfo {
  /** The story's title; books on a "titles" list have it as their label. */
  title?: string;
  /** yyyy-mm-dd */
  date?: string;
  writer?: string;
  artist?: string;
  coverArtist?: string;
  /** Files in public/images/dylan-dog, without the ending: <name>.webp, and <name>-s.webp for the grid. */
  covers: string[];
  url: string;
}

/** By series id, then by the item's label. */
export type IssueCatalogue = Record<string, Record<string, IssueInfo>>;

// --- Shrines -------------------------------------------------------------------

/** One game in a shrine catalogue (public/data/warriors.json, pantheon.json), owned or not. */
export interface ShrineEntry {
  title: string;
  /** Year of the first release anywhere. */
  year: number;
  /** Every platform it came out on, named as the collection names platforms. */
  platforms: string[];
  /** Other titles the same game is in the collection under. */
  aliases?: string[];
  /** Never released outside Japan. */
  jp?: boolean;
  note?: string;
}

export interface ShrineSeriesData {
  id: string;
  name: string;
  /** The series' name in Japanese, shown on its banner. */
  kanji?: string;
  note?: string;
  games: ShrineEntry[];
}

export interface ShrineCatalogue {
  title: string;
  note: string;
  /** The small line above the title; without one it counts the series. */
  eyebrow?: string;
  /** The watermark behind the title. */
  kanji?: string;
  /** The glyph in an empty niche; without one the niche shows the game's year. */
  mark?: string;
  /** 'marble' for the cool stone palette; the warm lacquer one is the default. */
  theme?: 'lacquer' | 'marble';
  series: ShrineSeriesData[];
}

// --- Vinyl ---------------------------------------------------------------------

/** One play of one side of a record. */
export interface VinylListen {
  /** The side as it's labelled on the record: 1, 2, A, B, … */
  side: string;
  /** yyyy-mm-dd, or null when it isn't known yet. */
  date: string | null;
}

export interface Vinyl extends WithImages {
  artist: string;
  title: string;
  /** yyyy-mm-dd, or null when it isn't known. */
  acquired: string | null;
  /** The Discogs release id of this exact pressing, which is what makes a price mean anything. */
  discogsId?: number | null;
  /** Oldest first. */
  listens: VinylListen[];
}

// --- Consoles ------------------------------------------------------------------------

/** One model of a console that's owned, e.g. PS2 Slim (Silver). */
export interface ConsoleModel {
  name: string;
  /** Its picture; one of the console's `images`, or null. */
  image: string | null;
}

export interface GameConsole extends WithImages {
  name: string;
  maker: string;
  /** The platform its games are filed under in the collection (e.g. PS2). */
  platform: string | null;
  /** ISO date (yyyy-mm-dd) or free text, like a game's `acquired`. */
  acquired: string | null;
  notes: string;
  /** The models owned, when it's worth naming them; empty otherwise. */
  models: ConsoleModel[];
}

// --- Blog ---------------------------------------------------------------------------

export interface BlogPost {
  id: number;
  title: string;
  /** yyyy-mm-dd */
  date: string;
  /** Plain text; blank lines separate paragraphs. */
  body: string;
  /** File name inside public/images, or null. */
  cover: string | null;
  /** A draft is only shown while editing locally, not on the published site. */
  draft?: boolean;
}

// --- Casting a Dream ----------------------------------------------------------------

/**
 * public/data/casting-a-dream.json, written by the Casting a Dream launcher (my Mac emulator launcher)
 * whenever its library, play time or trophies change.
 */
export interface CastingADream {
  repository: string;
  /** Every system the launcher plays, with the platform name used in the collection. */
  systems: { name: string; platform: string; emulator: string }[];
  games: LauncherGame[];
}

export interface LauncherTrophy {
  /** Missing for a secret trophy that isn't unlocked yet. */
  title?: string;
  detail?: string;
  secret?: boolean;
  /** yyyy-mm-dd, or missing while locked. */
  unlocked?: string;
}

export interface LauncherGame {
  /** As the launcher names it (its folder name without region tags). */
  title: string;
  platform: string;
  /** Search that finds the game in the collection; the launcher's collection link uses it too. */
  search: string;
  /** Minutes played through the launcher; missing when none have been tracked. */
  minutes?: number;
  /** yyyy-mm-dd */
  lastPlayed?: string;
  trophies?: LauncherTrophy[];
}
