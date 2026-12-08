// Which Read More? — the page's pure logic. No DOM, no fetch; imported by app.js and the test.
//
// The page fetches two Wikimedia lists for one day — the top 1,000 English Wikipedia
// articles across all access, and the top 1,000 on desktop — plus each shown article's
// short description. Everything here works on those responses as they arrive.

export const ROUNDS = 10;
export const TOP = 'https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia';
export const API = 'https://en.wikipedia.org/w/api.php';

// How far apart the two articles' views are, as a ratio [lo, hi]: one read five times as
// much first, within a few percent of each other last.
export const BANDS = [
  [5, Infinity], [3.5, 9], [2.5, 6], [2, 4], [1.7, 3], [1.5, 2.4], [1.35, 1.9], [1.22, 1.6], [1.12, 1.4], [1.03, 1.2],
];

// Not articles: the Main Page and every non-article namespace.
const NS = /^(Main_Page$|(Special|Wikipedia|File|Portal|Talk|User|Template|Help|Category|Draft|Module|MediaWiki|TimedText|Book|Education_Program|Gadget|Topic)(_talk)?:)/;

// Wikimedia's own Top-25 Report drops pages whose traffic is nearly all desktop or nearly
// all mobile, because people do not read like that and scripts do. Desktop share is known
// for a page in the desktop top 1,000; for one that is not, its desktop views are below
// that list's last entry, which bounds the share from above. Drop only on evidence:
// a measured share over 90%, or a share (measured or bounded) under 5%.
export const DESK_MAX = 0.9, DESK_MIN = 0.05;

// A light game about what people read is no place to guess at victims or at porn. Matched
// against the title and the article's own short description, both lowercased, so the
// description does most of the work ("American serial killer", "pornographic film actress").
const BLOCK = new RegExp([
  'porn', 'sexual', '\\bsex\\b', 'sex offender', 'erotic', 'paraphilia', 'fetish', 'nud(e|ity)', '\\badult (film|model|entertain)',
  '\\bxxx\\b', 'xnxx', 'xhamster', 'xvideos', 'onlyfans', 'hentai', 'escort',
  'murder', 'killer', '\\bkilling', 'massacre', 'shooting', 'stabbing', 'suicide', 'terror', '\\battacks?\\b', 'genocide',
  '\\brap(e|ist)\\b', 'filicide', 'abuse', 'disaster', 'collapse', 'airstrike', 'assassinat', '^deaths in', '^death of',
  // Found live on 2026-12-04, when "Execution by firing squad" was in the day's ten: over the
  // year's top lists 17 bombings, executions, lynchings and deadly fires passed the words above
  // ("Omagh bombing: 1998 car bombing", "Grenfell Tower fire: 2017 fatal fire in West London").
  // Narrow on purpose: "Jujutsu Kaisen: Execution", Death Row Records and Single's Inferno stay.
  '\\bbombings?\\b', '\\blynchings?\\b', '\\bexecution (by|of|via)\\b', 'botched execution', 'capital punishment',
  'death sentence', '\\bdeath row\\b(?! records)', '\\b(warehouse|tower|nightclub|club|building|hotel|factory|party|school) (fire|inferno)\\b', 'fatal fire',
  // Found live on 2026-12-06: "1978 aviation accident in Greece", "Nuclear accidents in the
  // Soviet Union" and a Maldives cave-diving incident in three days' pools, and over the year's
  // pool 17 more (nine air crashes, the 9/11 flights, a derailment, the Seoul crowd crush).
  // 20 dropped and nothing else; Crash Bandicoot, Air Crash Investigation, Hijack (TV series) and the Cambrian explosion stay.
  '\\baviation (accidents?|incidents?)\\b', '\\b(aircraft|airplane|plane|helicopter|train|bus|ferry) crash(es)?\\b',
  '\\bderailments?\\b', 'crowd crush', '\\bhijack(ed|ing)\\b', '\\b(nuclear|criticality|radiation|radioactive) (accidents?|incidents?|contamination)\\b',
  '\\bexplosions? (in|at)\\b', '\\bdiving (accidents?|incidents?)\\b',
  // Found live on 2026-12-07: "Malaysia Airlines Flight 370: 2014 aircraft disappearance". The
  // euthanasia case left as a gray area on 12-06 ("2026 intentional death of Spanish woman") is
  // a death chosen, which the footer's "suicide" covers. Over the year's pool these two drop and
  // nothing else; the Costa Concordia and Sewol sinkings were already out on "disaster".
  '\\b(aircraft|airliner|ship|ferry|submarine) (disappearances?|sinkings?)\\b', '^sinking of\\b', 'euthanasia', 'intentional death',
].join('|'));

export const nice = (t) => t.replace(/_/g, ' ');

// The day's candidates from the two top lists: [{t, v, desk}] most-read first.
// `desk` is the desktop share, or null when only its upper bound is known.
export function candidates(all, desktop) {
  const items = (x) => (x && x.items && x.items[0] && x.items[0].articles) || [];
  const dv = new Map(items(desktop).map((a) => [a.article, a.views]));
  const floor = dv.size ? Math.min(...dv.values()) : Infinity;
  const out = [];
  for (const a of items(all)) {
    if (NS.test(a.article) || !(a.views > 0)) continue;
    const d = dv.get(a.article);
    const desk = d == null ? null : d / a.views;
    const bound = d == null ? floor / a.views : desk;
    if ((desk != null && desk > DESK_MAX) || bound < DESK_MIN) continue;
    out.push({ t: a.article, v: a.views, desk });
  }
  return out.sort((x, y) => y.v - x.v || (x.t < y.t ? -1 : 1));
}

// Whether an article may be shown, given what the action API said about it
// ({d: description, dab: disambiguation page, missing}). Undescribed pages go too:
// there is nothing to put under the name, and they skew toward the obscure and the odd.
export function allowed(t, info) {
  if (!info || info.missing || info.dab || !info.d) return false;
  return !BLOCK.test(nice(t).toLowerCase()) && !BLOCK.test(info.d.toLowerCase());
}

// The action API's answer for a batch -> {asked title: {d, dab, missing}}. It normalises
// "Al_Pacino" to "Al Pacino" and follows redirects; both are mapped back to what was asked.
export function readDescriptions(json) {
  const q = (json && json.query) || {};
  const back = new Map();
  for (const n of q.normalized || []) back.set(n.to, n.from);
  for (const n of q.redirects || []) back.set(n.to, back.get(n.from) || n.from);
  const out = {};
  for (const p of q.pages || []) {
    out[back.get(p.title) || p.title] = { d: p.description || '', dab: !!(p.pageprops && 'disambiguation' in p.pageprops), missing: !!p.missing,
      img: thumb(p.thumbnail) };
  }
  return out;
}

// The article's lead image, when it is a free one (pageimages' default): a film's poster is
// not, so about half the cards have none. Only Wikimedia's own image server is trusted, and
// the tracking query it appends is dropped.
export function thumb(t) {
  const src = t && typeof t.source === 'string' ? t.source : '';
  return /^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(src) ? src.split('?')[0] : '';
}

export function descriptionURL(titles) {
  const q = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', origin: '*', redirects: '1',
    prop: 'description|pageprops|pageimages', ppprop: 'disambiguation', piprop: 'thumbnail', pithumbsize: '160', pilimit: '50',
    titles: titles.join('|') });
  return `${API}?${q}`;
}

export function topURL(access, ymd) { return `${TOP}/${access}/${ymd.replace(/-/g, '/')}`; }

// FNV-1a: a string to a 32-bit seed.
export function hash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

// mulberry32: small, fast, and the same sequence in every browser.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function fits(a, b, [lo, hi]) {
  const x = Math.max(a.v, b.v) / Math.min(a.v, b.v);
  return a.v !== b.v && x >= lo && x <= hi;
}

// Squaring a uniform draw leans toward the most-read without ruling out the rest.
const draw = (r, n) => Math.floor(r() * r() * n);

// The day's rounds: [[i, j]] indexes into `cands`, in the order shown. `banned` is the set
// of titles found unshowable so far; the page re-runs this with a growing set until every
// chosen title is allowed, so everyone with the same lists gets the same ten.
export function roundsFor(cands, seedStr, banned = new Set(), n = ROUNDS) {
  const r = rng(hash(seedStr));
  const N = cands.length;
  const used = new Set();
  const out = [];
  for (let k = 0; k < n; k++) {
    let [lo, hi] = BANDS[Math.min(k, BANDS.length - 1)];
    let pair = null;
    for (let widen = 0; !pair && widen < 6; widen++) {
      for (let t = 0; t < 3000 && !pair; t++) {
        const i = draw(r, N), j = draw(r, N);
        if (i === j || used.has(i) || used.has(j) || banned.has(cands[i].t) || banned.has(cands[j].t)) continue;
        if (fits(cands[i], cands[j], [lo, hi])) pair = [i, j]; // two independent draws: either may be the more read
      }
      lo = 1 + (lo - 1) / 2; hi = hi * 2;
    }
    if (!pair) continue;
    used.add(pair[0]); used.add(pair[1]);
    out.push(pair);
  }
  return out;
}

export function titlesOf(cands, rounds) { return rounds.flat().map((i) => cands[i].t); }

export function higherIndex(va, vb) { return va >= vb ? 0 : 1; }
export function isRight(va, vb, pick) { return va === vb || higherIndex(va, vb) === pick; }

const num = (v, d = 0) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
export const views = (v) => `${num(v)} view${v === 1 ? '' : 's'}`;

export function times(hi, lo) {
  if (lo <= 0) return '';
  const x = hi / lo;
  if (x >= 1.95) return `${num(x, x >= 10 ? 0 : 1)} times as many`;
  return `${num(Math.max(1, Math.round((x - 1) * 100)))}% more`;
}

export function verdict(an, av, bn, bv) {
  const [hn, hv, ln, lv] = higherIndex(av, bv) === 0 ? [an, av, bn, bv] : [bn, bv, an, av];
  const t = times(hv, lv);
  return `${hn}: ${views(hv)}. ${ln}: ${views(lv)}.${t ? ` ${t[0].toUpperCase()}${t.slice(1)}.` : ''}`;
}

// What an article is read on a usual day: the median of its daily views over the 30 days
// before the day played. A loser at 454,711 is a death or a game, not a famous name, and
// "usually 177 a day" is what says so. A day with no views, or before the article existed,
// is absent from the API's answer and counts as 0, so a new article reads as barely read
// rather than as its few busy days. The median, so one spike in the month does not lift it.
export const USUAL_DAYS = 30;
const PER = 'https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user';
const compact = (ms) => new Date(ms).toISOString().slice(0, 10).replace(/-/g, '');
export function historyURL(t, ymd) {
  const d = Date.parse(ymd + 'T00:00:00Z');
  return `${PER}/${encodeURIComponent(t)}/daily/${compact(d - USUAL_DAYS * 86400000)}00/${compact(d - 86400000)}00`;
}
export function usual(json, n = USUAL_DAYS) {
  const v = ((json && json.items) || []).map((i) => i.views).filter((x) => typeof x === 'number').slice(0, n);
  while (v.length < n) v.push(0);
  v.sort((x, y) => x - y);
  return Math.round(n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2);
}
export function usualText(name, v, u) {
  if (u == null) return '';
  if (u < 1) return `${name}: barely read the month before.`;
  const how = v > u * 1.05 ? `${times(v, u)} that day` : v < u * 0.95 ? 'fewer than usual that day' : 'about the same that day';
  return `${name}: about ${num(u)} a day the month before, ${how}.`;
}

// Wikimedia publishes a UTC day some hours after it ends. The day to try first is
// yesterday in UTC; the page falls back one more day while that one is not out yet.
export function utcDay(ms, back = 1) { return new Date(ms - back * 86400000).toISOString().slice(0, 10); }

// A day asked for in the URL (?day=2026-10-26): a real calendar date, no earlier than the
// pageviews API's first day and no later than yesterday in UTC. Anything else is ignored.
export const FIRST_DAY = '2015-07-01';
export function pickDay(param, ms) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(param || '')) return null;
  const t = Date.parse(param + 'T00:00:00Z');
  if (!(t >= 0) || new Date(t).toISOString().slice(0, 10) !== param) return null;
  return param >= FIRST_DAY && param <= utcDay(ms) ? param : null;
}

// Whether a day from the URL is an EARLIER day: older than the ten the bare page plays,
// which is yesterday, or the day before while yesterday's lists are not out. A shared link
// names its day, so a friend who opens it the same day is playing today's ten, and it
// must count toward their streak like the bare page would.
export function isPast(day, ms, yesterdayOut) {
  return day < utcDay(ms, yesterdayOut ? 1 : 2);
}

// The link a result is shared with. It names the day, so whoever opens it plays the same
// ten; the bare address had moved on to the next day's ten by the time a friend looked.
export const shareURL = (day) => `https://matmat202.github.io/which-read-more/?day=${day}`;

// The day before a day, for the end screen's way back; null before the API's first day.
export function dayBefore(ymd) {
  const d = new Date(Date.parse(ymd + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10);
  return d >= FIRST_DAY ? d : null;
}

// The day after an earlier day, for the end screen's way forward. Only a day before
// yesterday: yesterday's lists may not be out yet, and an asked-for day does not fall back,
// so that last step is the "latest ten" link, which does.
export function dayAfter(ymd, ms) {
  const d = new Date(Date.parse(ymd + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
  return d < utcDay(ms) ? d : null;
}

export function longDay(ymd) {
  const d = new Date(ymd + 'T12:00:00Z');
  return d.toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
}

export function shareText(day, marks) {
  const score = marks.filter(Boolean).length;
  return `Which Read More? ${day}: ${score}/${marks.length}\n${marks.map((m) => (m ? '🟩' : '🟥')).join('')}`;
}

// Your record over every finished day (practice never counts): days played, mean right
// out of ten, best. `scores` is { 'YYYY-MM-DD': right }; anything not 0..10 is ignored, so
// a corrupted store shows fewer days, never a wrong average.
export function record(scores) {
  const v = Object.entries(scores || {}).filter(([d, n]) => /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isInteger(n) && n >= 0 && n <= 10).map(([, n]) => n);
  if (!v.length) return null;
  return { played: v.length, mean: v.reduce((a, b) => a + b, 0) / v.length, best: Math.max(...v) };
}

export function recordText(r) {
  if (!r) return '';
  if (r.played === 1) return 'Your first day on record.';
  const mean = (Math.round(r.mean * 10) / 10).toString();
  return `${r.played} days played · ${mean} right on average · best ${r.best} / 10`;
}

// The end screen's week: seven days, oldest first, each with the player's score or null
// for a day not finished. The ten just played is always in it. A latest ten ends the week; an
// earlier day sits with up to three days after it, never past the day before yesterday,
// the last day `dayAfter` will link. Nothing before the API's first day.
export const WEEK = 7;
export function week(scores, day, past, ms) {
  const step = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  let last = day;
  if (past) for (let k = 0; k < 3 && step(last, 1) < utcDay(ms); k++) last = step(last, 1);
  const out = [];
  for (let k = WEEK - 1; k >= 0; k--) {
    const d = step(last, -k);
    if (d < FIRST_DAY) continue;
    const n = scores && scores[d];
    out.push({ day: d, score: Number.isInteger(n) && n >= 0 && n <= 10 ? n : null });
  }
  return out;
}

// Consecutive data days played, ending at `today` or the day before.
export function streak(days, today) {
  const have = new Set(days);
  let d = Date.parse(today + 'T12:00:00Z');
  if (!have.has(today)) d -= 86400000;
  let n = 0;
  while (have.has(new Date(d).toISOString().slice(0, 10))) { n++; d -= 86400000; }
  return n;
}
