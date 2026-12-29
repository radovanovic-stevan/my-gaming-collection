// Every PSN trophy on the owner's account, for the Trophies page.
//
//   npm run import:psn -- --login     # first time, or when the login has run out: takes the NPSSO code off the clipboard
//   npm run import:psn                # fetch what changed since last time
//   npm run import:psn -- --all       # fetch every set again (rarity drifts)
//   npm run import:psn -- --offline   # no PSN login: rebuild the files from the last fetch, after editing the matches
//
// For the NPSSO code: sign in at playstation.com, open https://ca.account.sony.com/api/v1/ssocookie in the same
// browser and copy what it shows. It's as good as the password, so it is never written down or printed. What it
// buys, a refresh token, is kept in private/psn-login.json (gitignored) and lasts until Sony says otherwise.
//
// Writes public/data/trophies.json (the sets, small: the site always loads it) and trophy-lists.json (every
// trophy, only loaded by the page). The pictures are copied from Sony, shrunk, to
// public/images/trophies/<set id>/<icon>.webp; one that can't be fetched keeps Sony's address until a later run
// gets it. Games hidden on the PSN account are left out: the site is public.
// Sets are matched to the collection by PSNProfiles link, then title. scripts/psn-matches.json overrides that:
// { "<set id>": [game ids] }, with [] for a set that's in no game here.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import * as psn from 'psn-api';
import sharp from 'sharp';

const LOGIN_FILE = 'private/psn-login.json';
const CACHE_FILE = 'private/psn-cache.json';
const MATCH_FILE = 'scripts/psn-matches.json';
const SETS_FILE = 'public/data/trophies.json';
const LISTS_FILE = 'public/data/trophy-lists.json';
const PICTURES = 'public/images/trophies';
/** Twice the size they're shown at, for sharp screens. */
const TROPHY_PX = 128;
const GAME_PX = 192;
/** Sony doesn't publish a limit; this stays slow enough to look like a person with the app open. */
const GAP_MS = 350;

const flag = (name) => process.argv.includes(`--${name}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readJson = (file, fallback) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback);
function writeJson(file, data, secret = false) {
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(data, null, 1)}\n`, secret ? { mode: 0o600 } : undefined);
  if (secret) chmodSync(tmp, 0o600);
  renameSync(tmp, file);
}
function stop(message) {
  console.error(message);
  process.exit(1);
}

// --- Signing in ---

let auth = null;

function keep(tokens) {
  if (!tokens.accessToken || !tokens.refreshToken) throw new Error('PSN gave no tokens back');
  auth = { accessToken: tokens.accessToken, until: Date.now() + (tokens.expiresIn - 120) * 1000 };
  writeJson(LOGIN_FILE, { refreshToken: tokens.refreshToken, expires: new Date(Date.now() + tokens.refreshTokenExpiresIn * 1000).toISOString() }, true);
}

async function login() {
  const copied = execFileSync('pbpaste', { encoding: 'utf8' }).trim();
  const npsso = copied.match(/"npsso"\s*:\s*"([^"]+)"/)?.[1] ?? copied;
  if (!/^[A-Za-z0-9]{64}$/.test(npsso)) stop("The clipboard doesn't hold an NPSSO code. Copy it from https://ca.account.sony.com/api/v1/ssocookie and run this again.");
  try {
    keep(await psn.exchangeCodeForAccessToken(await psn.exchangeNpssoForCode(npsso)));
  } catch {
    stop('PSN turned the code down. Sign in at playstation.com, copy a fresh one and run this again.');
  }
  // The code is as good as the password: don't leave it on the clipboard.
  execFileSync('pbcopy', { input: '' });
  console.log('Signed in to PSN.');
}

async function token() {
  if (auth && Date.now() < auth.until) return auth;
  const saved = readJson(LOGIN_FILE, null);
  if (!saved) stop('Not signed in to PSN yet: run npm run import:psn -- --login');
  try {
    keep(await psn.exchangeRefreshTokenForAuthTokens(saved.refreshToken));
  } catch (e) {
    if (e instanceof TypeError) stop(`Couldn't reach PSN: ${e.message}`);
    stop('The PSN login has run out: run npm run import:psn -- --login');
  }
  return auth;
}

// --- Fetching ---

/** One spaced-out call. psn-api hands errors back as if they were answers, so what's expected is checked for. */
async function ask(call, field) {
  for (let attempt = 1; ; attempt++) {
    const signedIn = await token();
    await sleep(GAP_MS);
    let problem;
    try {
      const r = await call(signedIn);
      if (Array.isArray(r?.[field])) return r;
      problem = r?.error?.message ?? r?.message ?? 'an answer without data';
    } catch (e) {
      problem = e.message;
    }
    if (attempt === 4) throw new Error(problem);
    await sleep(attempt * 5000);
  }
}

/** Every page of a list. */
async function everything(call, field, limit) {
  const all = [];
  for (let offset = 0; ; ) {
    const r = await ask((a) => call(a, { limit, offset }), field);
    all.push(...r[field]);
    if (!r.nextOffset || r.nextOffset <= offset) return all;
    offset = r.nextOffset;
  }
}

async function fetchTrophies(title) {
  const id = title.npCommunicationId;
  const service = { npServiceName: title.npServiceName };
  const english = { headerOverrides: { 'Accept-Language': 'en-US' } };
  const list = await everything((a, page) => psn.getTitleTrophies(a, id, 'all', { ...service, ...english, ...page }), 'trophies', 500);
  const mine = await everything((a, page) => psn.getUserTrophiesEarnedForTitle(a, 'me', id, 'all', { ...service, ...page }), 'trophies', 500);
  const status = new Map(mine.map((t) => [t.trophyId, t]));
  return list.map((t) => {
    const s = status.get(t.trophyId);
    return {
      name: t.trophyName ?? '',
      detail: t.trophyDetail ?? '',
      type: t.trophyType,
      icon: secure(t.trophyIconUrl),
      ...(t.trophyHidden && { secret: true }),
      ...(t.trophyGroupId && t.trophyGroupId !== 'default' && { dlc: true }),
      ...(s?.earned && { earned: s.earnedDateTime ?? 'unknown' }),
      ...(s?.trophyEarnedRate && { rate: Number(s.trophyEarnedRate) }),
    };
  });
}

/** The page is on https, where an http picture won't load. */
const secure = (url) => (url ?? '').replace(/^http:/, 'https:');

/** Changes when a trophy is earned or the set grows. */
const stamp = (t) => [t.lastUpdatedDateTime, t.trophySetVersion, JSON.stringify(t.earnedTrophies), JSON.stringify(t.definedTrophies)].join('|');

async function refresh(cache) {
  const titles = await everything((a, page) => psn.getUserTitles(a, 'me', { headerOverrides: { 'Accept-Language': 'en-US' }, ...page }), 'trophyTitles', 200);
  const shown = titles.filter((t) => !t.hiddenFlag);
  const due = shown.filter((t) => flag('all') || cache.lists[t.npCommunicationId]?.stamp !== stamp(t));
  console.log(`${shown.length} trophy sets on the account${titles.length > shown.length ? ` (${titles.length - shown.length} hidden ones left out)` : ''}, ${due.length} to fetch`);
  const failed = [];
  for (const [i, t] of due.entries()) {
    try {
      cache.lists[t.npCommunicationId] = { stamp: stamp(t), trophies: await fetchTrophies(t) };
    } catch (e) {
      failed.push(`${t.trophyTitleName}: ${e.message}`);
      if (failed.length >= 5 && failed.length === i + 1) stop(`PSN isn't answering, nothing written:\n  ${failed.join('\n  ')}`);
    }
    // Kept as it goes, so a run that's cut short picks up where it stopped.
    if ((i + 1) % 20 === 0) {
      writeJson(CACHE_FILE, cache, true);
      console.log(`  ${i + 1}/${due.length}`);
    }
  }
  cache.titles = shown;
  cache.updated = new Date().toISOString().slice(0, 10);
  writeJson(CACHE_FILE, cache, true);
  if (failed.length) console.log(`\nCouldn't fetch ${failed.length}; run this again for them:\n  ${failed.join('\n  ')}`);
}

// --- Matching to the collection ---

const PLATFORMS = { PSVITA: 'VITA', VITA: 'VITA' };
const platformsOf = (t) => t.trophyTitlePlatform.split(',').map((p) => PLATFORMS[p.trim().toUpperCase()] ?? p.trim().toUpperCase());
const ROMAN = { ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12, xiii: 13, xiv: 14, xv: 15 };
const words = (s) =>
  s
    .replace(/[™®©]/g, ' ')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && w !== 'the')
    .map((w) => String(ROMAN[w] ?? w));
const key = (s) => words(s).join('').replace(/(trophyset|trophies|trophy)$/, '');
const slug = (g) => g.trophies?.match(/\/trophies\/\d+-([^/?#]+)/)?.[1];

/** Set id -> the collection games it belongs to, and what to look at by hand. */
function match(titles, games, overrides) {
  const found = new Map();
  const unsure = [];
  for (const t of titles) {
    const id = t.npCommunicationId;
    const k = key(t.trophyTitleName);
    const here = games.filter((g) => platformsOf(t).includes(g.platform));
    const by = (test) => (k ? here.filter(test) : []);
    let hit = overrides[id] ? games.filter((g) => overrides[id].includes(g.id)) : null;
    if (!hit) hit = by((g) => slug(g) && key(slug(g)) === k);
    if (!hit.length && !overrides[id]) hit = by((g) => key(g.title) === k);
    if (!hit.length && !overrides[id]) hit = by((g) => g.includes?.some((x) => key(x) === k));
    found.set(id, hit.map((g) => g.id));
    if (!hit.length && !overrides[id]) {
      const near = by((g) => [g.title, slug(g) ?? ''].some((x) => key(x).length > 4 && (key(x).startsWith(k) || k.startsWith(key(x)))));
      unsure.push({ id, name: t.trophyTitleName, platform: t.trophyTitlePlatform, near });
    }
  }
  return { found, unsure };
}

// --- Pictures ---

/** Copies the pictures that aren't here yet, and gives back what each address is called on the site. */
async function savePictures(wanted) {
  sharp.concurrency(1);
  const names = new Map();
  const due = [];
  for (const { set, url, px } of wanted) {
    if (!url) continue;
    const name = createHash('sha1').update(url).digest('hex').slice(0, 12);
    const file = `${PICTURES}/${set}/${name}.webp`;
    if (existsSync(file)) names.set(url, name);
    else due.push({ set, url, px, name, file });
  }
  if (due.length) console.log(`${due.length} pictures to copy`);
  let done = 0;
  let failed = 0;
  const worker = async () => {
    for (let job = due.pop(); job; job = due.pop()) {
      try {
        const r = await fetch(job.url, { signal: AbortSignal.timeout(30_000) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const picture = await sharp(Buffer.from(await r.arrayBuffer())).resize(job.px, job.px, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
        mkdirSync(`${PICTURES}/${job.set}`, { recursive: true });
        writeFileSync(`${job.file}.tmp`, picture);
        renameSync(`${job.file}.tmp`, job.file);
        names.set(job.url, job.name);
      } catch {
        failed++;
      }
      if (++done % 1000 === 0) console.log(`  ${done} pictures`);
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  if (failed) console.log(`Couldn't copy ${failed} pictures; they stay on Sony's servers until the next run.`);
  return names;
}

/** Removes pictures nothing uses any more: redrawn icons, and games since hidden on PSN. */
function prunePictures(sets, lists) {
  if (!existsSync(PICTURES)) return;
  const used = new Map(sets.map((s) => [s.id, new Set([s.icon, ...lists[s.id].map((t) => t.icon)].map((i) => `${i}.webp`))]));
  for (const dir of readdirSync(PICTURES, { withFileTypes: true })) {
    if (!dir.isDirectory() || !/^NPWR\d+_\d+$/.test(dir.name)) continue;
    if (!used.has(dir.name)) rmSync(`${PICTURES}/${dir.name}`, { recursive: true });
    else for (const f of readdirSync(`${PICTURES}/${dir.name}`)) if (!used.get(dir.name).has(f)) rmSync(`${PICTURES}/${dir.name}/${f}`);
  }
}

const GRADES = ['bronze', 'silver', 'gold', 'platinum'];

async function build(cache) {
  const games = readJson('public/data/games.json');
  const titles = cache.titles.filter((t) => cache.lists[t.npCommunicationId]);
  const trophiesOf = (t) => cache.lists[t.npCommunicationId].trophies;
  const pictures = await savePictures(
    titles.flatMap((t) => [
      { set: t.npCommunicationId, url: secure(t.trophyTitleIconUrl), px: GAME_PX },
      ...trophiesOf(t).map((x) => ({ set: t.npCommunicationId, url: x.icon, px: TROPHY_PX })),
    ]),
  );
  const pictured = (url) => pictures.get(url) ?? url;
  const lists = Object.fromEntries(titles.map((t) => [t.npCommunicationId, trophiesOf(t).map((x) => ({ ...x, icon: pictured(x.icon) }))]));
  const { found, unsure } = match(titles, games, readJson(MATCH_FILE, {}));
  const sets = titles.map((t) => ({
    id: t.npCommunicationId,
    name: t.trophyTitleName.replace(/[™®©]/g, '').replace(/\s+/g, ' ').trim(),
    platforms: platformsOf(t),
    icon: pictured(secure(t.trophyTitleIconUrl)),
    last: t.lastUpdatedDateTime,
    progress: t.progress,
    /** Bronze, silver, gold, platinum. */
    earned: GRADES.map((g) => t.earnedTrophies[g]),
    total: GRADES.map((g) => t.definedTrophies[g]),
    games: found.get(t.npCommunicationId),
  }));
  writeJson(SETS_FILE, { updated: cache.updated, sets });
  // A set to a line: a third smaller than spread out, and a change still shows which game it was.
  writeFileSync(LISTS_FILE, `{\n${titles.map((t) => `${JSON.stringify(t.npCommunicationId)}:${JSON.stringify(lists[t.npCommunicationId])}`).join(',\n')}\n}\n`);
  prunePictures(sets, lists);

  const linked = new Set(sets.flatMap((s) => s.games));
  const sum = (i) => sets.reduce((n, s) => n + s.earned[i], 0);
  console.log(`\n${sets.length} sets · ${GRADES.map((g, i) => `${sum(i)} ${g}`).join(' · ')}`);
  console.log(`${sets.filter((s) => s.games.length).length} sets matched to ${linked.size} games in the collection`);
  const missing = games.filter((g) => g.trophies && !linked.has(g.id));
  if (missing.length) console.log(`\nGames with a PSNProfiles link but no set:\n${missing.map((g) => `  ${g.id}  ${g.title} (${g.platform})`).join('\n')}`);
  if (unsure.length) {
    console.log(`\nSets in no game here (possible games after the arrow; settle them in ${MATCH_FILE}):`);
    for (const u of unsure) console.log(`  ${u.id}  ${u.name} (${u.platform})${u.near.length ? ` → ${u.near.map((g) => `${g.id} ${g.title}`).join(', ')}` : ''}`);
  }
}

mkdirSync('private', { recursive: true });
const cache = readJson(CACHE_FILE, { titles: [], lists: {}, updated: null });
if (flag('offline')) {
  if (!cache.updated) stop('Nothing fetched yet, so there is nothing to rebuild.');
} else {
  if (flag('login')) await login();
  await refresh(cache);
}
await build(cache);
