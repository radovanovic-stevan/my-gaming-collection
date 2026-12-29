// The covers and story details of every Dylan Dog issue on the checklist, from the publisher's shop (Veseli četvrtak).
//
//   npm run import:dylan-dog            # add what's new: run it after adding issues to the list
//   npm run import:dylan-dog -- --all   # download every cover again
//
// Reads public/data/dylan-dog.json, never writes it. Writes public/data/dylan-dog-issues.json
// ({ "<series id>": { "<label>": issue } }) and public/images/dylan-dog/<file>.webp with a small <file>-s.webp.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const SHOP = 'https://veselicetvrtak.com/wp-json/wc/store/v1/products';
const OUT = 'public/data/dylan-dog-issues.json';
const PICTURES = 'public/images/dylan-dog';
const LARGE_PX = 520;
const SMALL_PX = 220;
/** A few at a time with a pause between, to go easy on the shop. */
const WORKERS = 4;
const GAP_MS = 150;

/** The shop's category for each series on the checklist, by series id. */
const SERIES = {
  1: 'dilan-dog-redovna-serija',
  2: 'dilan-dog-super-book',
  3: 'biblioteka-dilan-dog',
  4: 'dilan-dog-predstavlja-price-iz-nekog-drugog-sutra',
  5: 'dilan-dog-planeta-mrtvih',
  6: 'lunov-magnus-strip',
  7: 'lunov-magnus-strip-na-bis',
  8: 'zlatna-serija',
  9: 'zlatna-serija-specijalni-broj',
  10: 'biblioteka-obojeni-program',
  11: 'posebna-izdanja',
};

const all = process.argv.includes('--all');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ENTITIES = { amp: '&', quot: '"', nbsp: ' ', lt: '<', gt: '>', hellip: '…', ndash: '–', mdash: '—' };
const text = (html) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&(\w+);/g, (m, n) => ENTITIES[n] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function get(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
      if (!res.ok) throw new Error(`${res.status} for ${url}`);
      return res;
    } catch (e) {
      if (attempt === 3) throw e;
      await sleep(1500 * attempt);
    }
  }
}

async function products(query) {
  const found = [];
  for (let page = 1, pages = 1; page <= pages; page++) {
    const res = await get(`${SHOP}?${query}&per_page=100&page=${page}`);
    pages = Number(res.headers.get('x-wp-totalpages')) || 1;
    found.push(...(await res.json()));
  }
  return found;
}

/** The shop's other spellings of a name, so the filters list each person once. Small and capital letters don't matter. */
const SAME_PERSON = Object.fromEntries(
  Object.entries({
    'Klaudio Vila': [],
    'Fabricio De Tomazo': [],
    'Mauricio Di Vinčenco': [],
    'Đovani Di Gregorio': [],
    'Đuzepe De Nardo': [],
    'Davide La Roza': [],
    'Karlo Ambrozini': ['Karlo Ambozini'],
    'Bepi Vinja': ['Bepi Vigna'],
    'Lorenco De Feliči': ['Lorendo de Feliči'],
    'Luka Vancela': ['Luka Vencela'],
    'Pjero Dalanjol': ['Pjetro Dalanjol', 'Pjetro Dalanjoj', 'Pjero dal’Anjol'],
    'Renato Ričo': ['Renato Ričio'],
    'Silvija Merikone': ['Silvija Morikone'],
    'Valentina Romeo': ['Val Romeo'],
    'Đorđo Santuči': ['Đorđio Santuči'],
    'Đovani Masi': ['Đovani Mazi'],
    'Đulio Antonio Gvaltijeri': ['Đulio Antonio Gvaltieri'],
    // The brothers, credited together as "Đanluka i Raul Čestaro".
    'Đanluka Čestaro': ['Đanluka'],
    'Raul Čestaro': ['Raul'],
  }).flatMap(([name, others]) => [name, ...others].map((n) => [n.toLowerCase(), name])),
);

/** What the shop's description says after "tekst:", "crtež:" and so on; books with several stories repeat them. */
function credit(lines, names) {
  const people = [];
  for (const line of lines) {
    const m = line.match(/^([^:]{3,25}):\s*(.+)$/);
    if (m && names.includes(m[1].toLowerCase().trim())) people.push(...m[2].split(/\s*(?:,|\/|&|\si\s)\s*/).filter(Boolean));
  }
  return [...new Set(people.map((n) => SAME_PERSON[n.toLowerCase()] ?? n))].join(', ') || undefined;
}

function details(product) {
  const lines = product.short_description.split(/<br\s*\/?>|<\/p>|<\/div>/).map(text);
  const date = lines.join('\n').match(/d?atum objavljivanja:\s*(\d+)\.\s*(\d+)\.\s*(\d{4})/i);
  return {
    date: date ? `${date[3]}-${date[2].padStart(2, '0')}-${date[1].padStart(2, '0')}` : undefined,
    writer: credit(lines, ['tekst', 'scenario', 'scenarij']),
    artist: credit(lines, ['crtež', 'crtez', 'crteži']),
    coverArtist: credit(lines, ['naslovna strana', 'naslovne strane']),
  };
}

const VARIANT = /\s*\(korica\s+(\w+)\)\s*/i;

const list = JSON.parse(readFileSync('public/data/dylan-dog.json', 'utf8'));
const old = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {};
// The search misses "Priče iz nekog drugog sutra", whose books don't say Dilan Dog in their names.
const categories = await (await get(`${SHOP}/categories?per_page=100`)).json();
const tales = categories.find((c) => c.slug === SERIES[4]);
const shop = new Map([...(await products('search=dilan%20dog')), ...(await products(`category=${tales.id}`))].map((p) => [p.id, p]));

mkdirSync(PICTURES, { recursive: true });
const out = {};
const jobs = [];
const missing = [];
for (const series of list.series) {
  const inSeries = [...shop.values()]
    .filter((p) => p.images.length && p.categories.some((c) => c.slug === SERIES[series.id]))
    .map((p) => {
      const parts = p.name.split(/<br\s*\/?>/i).map(text);
      const variant = parts.join(' ').match(VARIANT)?.[1];
      return { p, variant, parts: parts.map((x) => x.replace(VARIANT, ' ').trim()).filter(Boolean) };
    });
  out[series.id] = {};
  for (const { label } of series.items) {
    const editions = inSeries
      .filter(({ parts }) =>
        series.kind === 'numbers'
          ? Number((parts[0].match(/\d+/) ?? parts.join(' ').match(/(?<=knjiga )\d+/i))?.[0]) === Number(label)
          : [parts.join(' '), parts.slice(1).join(' ')].some((n) => plain(n).replace(/^dilan-dog-/, '') === plain(label).replace(/^dilan-dog-/, '')),
      )
      .sort((a, b) => (a.variant ?? '').localeCompare(b.variant ?? ''));
    if (!editions.length) {
      missing.push(`${series.name} ${label}`);
      continue;
    }
    const { p, parts } = editions[0];
    const title = parts.slice(1).filter((x) => x !== 'Dilan Dog' && !/^knjiga \d+$/i.test(x)).join(' · ');
    const covers = editions.map(({ p: e, variant }) => {
      const file = `${series.id}-${plain(label)}${variant ? `-${variant.toLowerCase()}` : ''}`;
      if (all || !existsSync(`${PICTURES}/${file}.webp`) || !existsSync(`${PICTURES}/${file}-s.webp`)) jobs.push({ file, url: e.images[0].src });
      return file;
    });
    out[series.id][label] = { title: series.kind === 'numbers' && title ? title : undefined, ...details(p), covers, url: p.permalink };
  }
}

console.log(`${jobs.length} covers to download`);
let done = 0;
const failed = [];
await Promise.all(
  Array.from({ length: WORKERS }, async () => {
    for (let job; (job = jobs.shift()); await sleep(GAP_MS)) {
      try {
        const picture = Buffer.from(await (await get(encodeURI(decodeURI(job.url)))).arrayBuffer());
        // The small one first: a cover only counts as downloaded once both are there.
        await sharp(picture).resize({ width: SMALL_PX }).webp({ quality: 66, effort: 6 }).toFile(`${PICTURES}/${job.file}-s.webp`);
        await sharp(picture).resize({ width: LARGE_PX, withoutEnlargement: true }).webp({ quality: 68, effort: 6 }).toFile(`${PICTURES}/${job.file}.webp`);
        if (++done % 50 === 0) console.log(`  ${done}`);
      } catch (e) {
        failed.push(`${job.file}: ${e.message}`);
      }
    }
  }),
);

// An issue whose cover didn't come through keeps what it had before, and is tried again next time.
const have = (file) => existsSync(`${PICTURES}/${file}.webp`) && existsSync(`${PICTURES}/${file}-s.webp`);
for (const [id, issues] of Object.entries(out)) {
  for (const issue of Object.values(issues)) issue.covers = issue.covers.filter(have);
  for (const label of list.series.find((s) => String(s.id) === id).items.map((i) => i.label)) {
    if (!issues[label] && old[id]?.[label]) issues[label] = old[id][label];
  }
}
writeFileSync(`${OUT}.tmp`, JSON.stringify(out, null, 1) + '\n');
renameSync(`${OUT}.tmp`, OUT);
console.log(`${done} covers downloaded; ${Object.values(out).reduce((n, s) => n + Object.keys(s).length, 0)} issues written`);
if (missing.length) console.log(`Not in the shop: ${missing.join(', ')}`);
if (failed.length) console.log(`Failed:\n  ${failed.join('\n  ')}`);
