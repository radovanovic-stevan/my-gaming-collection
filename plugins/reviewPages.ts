// Build step: writes a page per year to dist/review/<year>/index.html, so a shared Year in Review has its own
// title, description and picture in link previews. The page is the site's index.html with a <base> pointing back
// at the root; src/main.tsx shows only the review there. The picture is a wall of that year's winners, without
// the top three, so the preview doesn't give the ending away.
import type { Plugin } from 'vite';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import type { Game, GameRef, GotcData, GotcYear } from '../src/types';
import { PODIUM } from '../src/lib/awards';
import { createLinker, isGameRef } from '../src/lib/links';
import { SITE, reviewPath } from '../src/lib/review';

const W = 1200;
const H = 630;
const GAP = 20;
const COLUMNS = 5;
const BACKGROUND = '#2b1d5c';

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Up to ten covers, five to a row; null when there are too few to fill one row. */
async function wall(year: GotcYear, link: (ref: GameRef) => Game | null, images: string): Promise<Buffer | null> {
  const game = (v: unknown) => (isGameRef(v) ? link(v) : null);
  const top = new Set(year.awards.filter((a) => PODIUM.includes(a.category)).map((a) => game(a.winner)));
  const winners = new Set(year.awards.map((a) => game(a.winner)).filter((g): g is Game => !!g && !top.has(g)));
  const files = [...winners].flatMap((g) => (g.cover && existsSync(path.join(images, g.cover)) ? [path.join(images, g.cover)] : []));
  const rows = Math.min(2, Math.floor(files.length / COLUMNS));
  if (!rows) return null;
  const h = rows === 2 ? (H - GAP * 3) / 2 : 300;
  const w = Math.round((h * 5) / 7);
  const left = Math.round((W - COLUMNS * w - (COLUMNS - 1) * GAP) / 2);
  const y0 = Math.round((H - rows * h - (rows - 1) * GAP) / 2);
  const corners = Buffer.from(`<svg width="${w}" height="${Math.round(h)}"><rect width="100%" height="100%" rx="10"/></svg>`);
  const covers = await Promise.all(
    files.slice(0, rows * COLUMNS).map(async (file, i) => ({
      input: await sharp(file).rotate().resize(w, Math.round(h), { fit: 'cover' }).composite([{ input: corners, blend: 'dest-in' }]).png().toBuffer(),
      left: left + (i % COLUMNS) * (w + GAP),
      top: Math.round(y0 + Math.floor(i / COLUMNS) * (h + GAP)),
    })),
  );
  return sharp({ create: { width: W, height: H, channels: 3, background: BACKGROUND } }).composite(covers).jpeg({ quality: 82 }).toBuffer();
}

function describe({ year, stats: s }: GotcYear): string {
  const numbers = [s.gamesCompleted !== undefined && `${s.gamesCompleted} games completed`, s.gamesBought !== undefined && `${s.gamesBought} bought`].filter(Boolean);
  return `My ${year} in games: ${[...numbers, 'the awards, and a countdown to the Game of the Year'].join(', ')}.`;
}

export function reviewPages(): Plugin {
  let outDir = '';
  return {
    name: 'review-pages',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      const index = path.join(outDir, 'index.html');
      if (!existsSync(index)) return; // The build failed; it says why itself.
      const read = <T>(file: string): T => JSON.parse(readFileSync(path.join(outDir, 'data', file), 'utf8'));
      const html = readFileSync(index, 'utf8');
      const link = createLinker(read<Game[]>('games.json'));
      for (const year of read<GotcData>('gotc.json').years) {
        const dir = path.join(outDir, reviewPath(year.year));
        mkdirSync(dir, { recursive: true });
        const url = `${SITE}${reviewPath(year.year)}`;
        const title = `${year.year} in review`;
        const text = escape(describe(year));
        const picture = await wall(year, link, path.join(outDir, 'images'));
        if (picture) writeFileSync(path.join(dir, 'preview.jpg'), picture);

        const swap = (page: string, from: RegExp, to: string) => {
          if (!from.test(page)) throw new Error(`review-pages: index.html no longer has ${from}`);
          return page.replace(from, () => to);
        };
        let page = swap(html, /<head>/, '<head>\n    <base href="../../" />');
        page = swap(page, /<title>.*?<\/title>/, `<title>${title} · Game Collection</title>`);
        page = swap(page, /<meta name="description"[^>]*>/, `<meta name="description" content="${text}">`);
        page = swap(page, /<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${title}">`);
        page = swap(page, /<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${text}">`);
        page = swap(page, /<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${url}">`);
        if (picture) {
          page = swap(page, /<meta property="og:image"[^>]*>/, `<meta property="og:image" content="${url}preview.jpg">`);
          page = swap(page, /<meta property="og:image:alt"[^>]*>/, `<meta property="og:image:alt" content="Covers of games that won an award in ${year.year}">`);
        }
        writeFileSync(path.join(dir, 'index.html'), page);
      }
    },
  };
}
