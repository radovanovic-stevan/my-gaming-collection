/** How the yearly award categories are told apart; shared by the Awards tab and the Year in Review. */

/** The top three Game of the Year places, first to third. */
export const PODIUM = ['Game of the Year Winner', 'Game of the Year Runner-Up', 'Game of the Year Third Place'];

export const PLATFORM_WORDS = /^(PS1|PS Classic|PS2|PS3|PS4|Wii|3DS|DS|GBA|GCN|SNES Classic|G&W|PSP|VITA|Atari FB|Evercade)\b/;

/** Won by a console from the Consoles tab, not a game. */
export const CONSOLE_AWARD = 'Console of the Year';

export const isQuarter = (c: string) => /^Best Game of Q\d/.test(c);
export const isPlatformAward = (c: string) => PLATFORM_WORDS.test(c) && c.endsWith('GOTY');
/** Under Highlights, though they end in GOTY. "Portable" covers every handheld: PSP, VITA, GBA, DS, 3DS, G&W and Evercade. */
const HIGHLIGHT_WORDS = /^(Games from|Co-op|Casting a Dream|Portable)/;

export const isGenreAward = (c: string) => c.endsWith('GOTY') && !PLATFORM_WORDS.test(c) && !HIGHLIGHT_WORDS.test(c);
