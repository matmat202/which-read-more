// node site/read-logic.test.mjs — the page's pure logic on made-up lists, then on one real
// day's captured responses against test/facts.json, which test/facts.py computes from the
// same capture by its own reading of the rules. Exit 1 on any failure.
//   test/plant.sh   # mutates a copy of the logic; each mutant must FAIL this suite
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
const L = await import(process.env.LOGIC ? pathToFileURL(process.env.LOGIC).href : './read-logic.js');
const here = (p) => fileURLToPath(new URL(p, import.meta.url));

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log(`FAIL ${name} ${extra}`); } };
const eq = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), `got ${JSON.stringify(a)} want ${JSON.stringify(b)}`);
const list = (arts) => ({ items: [{ articles: arts.map(([article, views], k) => ({ article, views, rank: k + 1 })) }] });

// --- small pieces ----------------------------------------------------------------------
eq('hash is FNV-1a', [L.hash(''), L.hash('a')], [0x811c9dc5, 0xe40c292c]);
const r1 = L.rng(1), r2 = L.rng(1);
eq('rng repeats for a seed', [r1(), r1(), r1()], [r2(), r2(), r2()]);
eq('views', [L.views(1), L.views(1234567)], ['1 view', '1,234,567 views']);
eq('times', [L.times(30, 10), L.times(11, 10), L.times(140, 10), L.times(19.4, 10), L.times(1003, 1000), L.times(5, 0)],
  ['3.0 times as many', '10% more', '14 times as many', '94% more', '1% more', '']);
eq('verdict names the higher first', L.verdict('Al Pacino', 9000, 'Brazil', 41654),
  'Brazil: 41,654 views. Al Pacino: 9,000 views. 4.6 times as many.');
eq('right and wrong picks', [L.isRight(3, 2, 0), L.isRight(3, 2, 1), L.isRight(2, 3, 1), L.isRight(2, 2, 1)], [true, false, true, true]);
eq('the day to try: yesterday in UTC, then the day before', [L.utcDay(Date.parse('2026-10-27T00:30:00Z')), L.utcDay(Date.parse('2026-10-27T23:59:00Z')),
  L.utcDay(Date.parse('2026-10-27T00:30:00Z'), 2)], ['2026-10-26', '2026-10-26', '2026-10-25']);
const NOW = Date.parse('2026-10-27T08:00:00Z');
eq('a day from the URL', [L.pickDay('2026-10-26', NOW), L.pickDay('2015-07-01', NOW), L.pickDay('2026-10-27', NOW), L.pickDay('2015-06-30', NOW),
  L.pickDay('2026-02-30', NOW), L.pickDay('2026-1-5', NOW), L.pickDay(null, NOW), L.pickDay('2026-10-26x', NOW)],
  ['2026-10-26', '2015-07-01', null, null, null, null, null, null]);
eq('long day', L.longDay('2026-10-26'), 'Monday, October 26');
eq('the day before: across a month, a year and a leap day; none before the first day', [L.dayBefore('2026-10-26'), L.dayBefore('2026-11-01'),
  L.dayBefore('2026-01-01'), L.dayBefore('2024-03-01'), L.dayBefore('2015-07-02'), L.dayBefore('2015-07-01')],
  ['2026-10-25', '2026-10-31', '2025-12-31', '2024-02-29', '2015-07-01', null]);
// NOW's yesterday is 2026-10-26 (pickDay above): the way forward stops the day before it.
eq('the day after: across a month, a year and a leap day; none at or past yesterday', [L.dayAfter('2026-10-31', Date.parse('2026-11-05T12:00:00Z')),
  L.dayAfter('2025-12-31', NOW), L.dayAfter('2024-02-28', NOW), L.dayAfter('2026-10-24', NOW), L.dayAfter('2026-10-25', NOW), L.dayAfter('2026-10-26', NOW)],
  ['2026-11-01', '2026-01-01', '2024-02-29', '2026-10-25', null, null]);
// NOW's yesterday is 2026-10-26. A day is earlier only if older than the ten the bare
// page plays: yesterday, or the day before while yesterday is not out.
eq('an earlier day, yesterday out', [L.isPast('2026-10-26', NOW, true), L.isPast('2026-10-25', NOW, true), L.isPast('2026-10-24', NOW, true)], [false, true, true]);
eq('an earlier day, yesterday not out', [L.isPast('2026-10-26', NOW, false), L.isPast('2026-10-25', NOW, false), L.isPast('2026-10-24', NOW, false)], [false, false, true]);
eq('the shared link names its day', L.shareURL('2026-10-26'), 'https://matmat202.github.io/which-read-more/?day=2026-10-26');
eq('top url', L.topURL('all-access', '2026-10-26'), 'https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/2026/10/26');
const du = new URL(L.descriptionURL(['Al_Pacino', 'A&B']));
eq('description url asks for CORS, descriptions and disambiguation', [du.origin, du.searchParams.get('origin'), du.searchParams.get('prop'), du.searchParams.get('titles')],
  ['https://en.wikipedia.org', '*', 'description|pageprops|pageimages', 'Al_Pacino|A&B']);
eq('description url asks for one thumbnail per title of a full batch', [du.searchParams.get('piprop'), du.searchParams.get('pilimit')], ['thumbnail', '50']);
eq('thumb: Wikimedia only, tracking query dropped', [
  L.thumb({ source: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f2/M.jpg/250px-M.jpg?utm_source=en.wikipedia.org' }),
  L.thumb({ source: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/X.png' }),
  L.thumb({ source: 'https://evil.example/x.jpg' }), L.thumb({ source: 'http://upload.wikimedia.org/x.jpg' }),
  L.thumb({ source: 'https://upload.wikimedia.org.evil.example/x.jpg' }), L.thumb(undefined), L.thumb({})],
  ['https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f2/M.jpg/250px-M.jpg', 'https://upload.wikimedia.org/wikipedia/commons/a/ab/X.png', '', '', '', '', '']);
eq('share', L.shareText('2026-10-26', [true, false, true]), 'Which Read More? 2026-10-26: 2/3\n🟩🟥🟩');
eq('streak', [L.streak(['2026-10-24', '2026-10-25', '2026-10-26'], '2026-10-26'), L.streak(['2026-10-24', '2026-10-25'], '2026-10-26'),
  L.streak(['2026-10-23', '2026-10-25'], '2026-10-26'), L.streak([], '2026-10-26'), L.streak(['2026-02-28', '2026-03-01'], '2026-03-01')], [3, 2, 1, 0, 2]);

// --- the filters ---------------------------------------------------------------------------
const C = L.candidates(
  list([['Main_Page', 9e6], ['Special:Search', 8e5], ['Wikipedia:Featured_pictures', 7e5], ['User_talk:X', 6e5], ['Talk:Y', 5e5],
    ['Bot_page', 400000], ['Phone_page', 300000], ['Fine', 200000], ['Mostly_phone', 100000], ['Steins;Gate', 50000],
    ['Mission:_Impossible', 40000], ['Mid', 40000], ['Desk_heavy', 30000]]),
  list([['Main_Page', 5e6], ['User_talk:X', 3e5], ['Talk:Y', 2e5], ['Bot_page', 399000], ['Fine', 60000], ['Phone_page', 9000], ['Mission:_Impossible', 9000], ['Desk_heavy', 27500], ['Mid', 9000]]),
);
const names = C.map((c) => c.t);
ok('no Main_Page or other namespaces', !names.some((t) => /Main_Page|:Search|^Wikipedia:|^User_talk:|^Talk:/.test(t)), names);
ok('a title with a colon is still an article', names.includes('Mission:_Impossible'), names);
ok('99.75% desktop is dropped, 91.7% too', !names.includes('Bot_page') && !names.includes('Desk_heavy'), names);
ok('3% desktop is dropped', !names.includes('Phone_page'), names);
ok('missing from the desktop list is not 0% desktop: kept while the floor allows 5%', names.includes('Mostly_phone') && names.includes('Steins;Gate'), names);
eq('most-read first, ties by title', names, ['Fine', 'Mostly_phone', 'Steins;Gate', 'Mid', 'Mission:_Impossible']);
eq('desktop share known or null', C.map((c) => c.desk), [0.3, null, null, 0.225, 0.225]);
eq('nothing from nothing', L.candidates(null, undefined), []);
ok('missing from desktop when the floor rules out 5%: dropped', !L.candidates(list([['Huge', 1e6]]), list([['Other', 20000]])).length);

const A = (d, extra = {}) => ({ d, dab: false, missing: false, ...extra });
eq('allowed: a plain article', L.allowed('Al_Pacino', A('American actor (born 1940)')), true);
eq('allowed: not without a description, not a disambiguation, not missing',
  [L.allowed('X', A('')), L.allowed('Sex', A('Topics referred to by the same term', { dab: true })), L.allowed('Gone', A('x', { missing: true })), L.allowed('Q', undefined)],
  [false, false, false, false]);
const blocked = [['Bonnie_Blue', 'English pornographic film actress (born 1999)'], ['Ted_Bundy', 'American serial killer (1946–1989)'],
  ['Aaron_Hernandez', 'American football player and murderer (1989–2017)'], ['XNXX', 'Czech-pornographic website'], ['.xxx', 'Internet top-level domain'],
  ['West_Nickel_Mines_School_shooting', '2006 mass shooting in Pennsylvania, U.S.'], ['Suicide_methods', 'Means by which a person dies by suicide'],
  ['September_11_attacks', '2001 terror attacks in the U.S.'], ['Jeffrey_Epstein', 'American financier and child sex offender (1953–2019)'],
  ['Coprophilia', 'Sexual paraphilia involving feces'], ['Deaths_in_2026', 'List'], ['Killing_of_the_Clancy_children', '2023 triple filicide'],
  ['Amiet_market_massacre', '2026 airstrike in Abyei'], ['Aberfan_disaster', '1966 Welsh colliery disaster'], ['Some_film', 'Erotic thriller'],
  ['Someone', 'American rapist'], ['A_model', 'Adult model'], ['Nude_beach', 'Beach'], ['Escort_(film)', '2026 film'], ['Death_of_X', '2026 event'],
  ['Assassination_of_Y', 'Killing of a politician'], ['Brasília_attack', 'Storming'], ['Canopy', 'Station canopy collapse'], ['Abuse', 'x'],
  // Each passed until 2026-12-05; the descriptions are Wikipedia's own. The bare title or the
  // bare description is enough for each, so every word has a case only it blocks.
  ['Execution_by_firing_squad', 'Execution by multiple shooters on command'], ['Execution_of_X', 'x'], ['Omagh_bombing', '1998 car bombing in Northern Ireland'],
  ['Duluth_lynchings', '1920 lynchings of African-Americans in Minnesota'], ['Lynching_of_Dipu_Chandra_Das', '2025 crime in Bangladesh'],
  ['Clayton_Lockett', '2014 botched execution in Oklahoma, U.S.'], ['Kenneth_Eugene_Smith', 'First execution via nitrogen hypoxia'],
  ['Public_execution', 'Capital punishment carried out in public view'], ['Erfan_Soltani', 'Death sentence issued by the government of Iran'],
  ['Death_row', 'Prisoners awaiting execution'], ['Ghost_Ship', '2016 California underground warehouse party inferno'],
  ['Grenfell', '2017 fatal fire in West London'], ['The_Station_nightclub_fire', '2003 fire in Rhode Island'], ['Some_tower_fire', 'x'],
  // Each passed until 2026-12-06, the first five in the live pools of 3-5 December.
  ['Olympic_Airways_Flight_411', '1978 aviation accident in Greece'], ['Some_flight', 'Aviation incident'],
  ['2018_Horizon_Air_Q400', 'Aircraft crash in United States'], ['Twilight_Zone_accident', '1982 helicopter crash in California, US'],
  ['Some_train', 'Train crash'], ['Some_bus', 'Bus crashes'], ['Some_plane', 'Plane crash'], ['Some_ferry', 'Ferry crash'], ['Some_airplane', 'Airplane crash'],
  ['Santiago_de_Compostela_derailment', 'x'], ['Seoul_Halloween_crowd_crush', 'x'],
  ['American_Airlines_Flight_11', '9/11 hijacked passenger flight'], ['Indian_Airlines_Flight_814', '1999 Indian aircraft hijacking'],
  ['1971_Kurchatov_Institute', 'Nuclear accidents in the Soviet Union'], ['Goiânia_accident', '1987 radioactive contamination incident in Brazil'],
  ['Some_reactor', 'Criticality incident'], ['Some_lab', 'Radiation accident'],
  ['2026_Namhkam_Township', 'Explosion in Myanmar'], ['Some_plant', 'Explosions at a chemical plant'],
  ['2026_Dhekunu_Kandu_cave', 'Diving incident in the Maldives'], ['Some_cave', 'Diving accidents'],
  // Each passed until 2026-12-07, the first in that day's live pool.
  ['Malaysia_Airlines_Flight_370', '2014 aircraft disappearance'], ['Some_jet', 'Airliner disappearances'],
  ['Some_cruise', 'Ship sinking'], ['Some_boat', 'Ferry sinkings'], ['Some_sub', 'Submarine disappearance'],
  ['Sinking_of_X', 'x'], ['Noelia_Castillo_euthanasia_case', 'x'], ['Noelia_Castillo', '2026 intentional death of Spanish woman']];
eq('blocked, by title or description', blocked.filter(([t, d]) => L.allowed(t, A(d))).map(([t]) => t), []);
const kept = [['Meghan,_Duchess_of_Sussex', 'American member of the British royal family (born 1981)'], ['Adultery_(TV_series)', 'British television series'],
  ['XXXTentacion', 'American rapper and singer-songwriter (1998–2018)'], ['XXXX_(beer)', 'Australian brand of beer'], ['World_War_II', 'Global conflict from 1939 to 1945'],
  ['Essex', 'County of England'], ['Grapefruit', 'Citrus fruit'], ['The_Rapture', 'Christian belief'],
  ['Jujutsu_Kaisen:_Execution', 'Japanese anime television series'], ['Death_Row_Records', 'American record label'],
  ['Inferno_(Dante)', "First part of Dante Alighieri's Divine Comedy"], ['The_Hunger_Games:_Catching_Fire', '2013 film by Francis Lawrence'],
  ['David_Lynch', 'American filmmaker (1946–2025)'], ['Jensen_Huang', 'Taiwanese-American business executive (born 1963)'],
  ['Brown_Bombers', 'Nickname of a football team'], ['Executive_order', 'Directive issued by a head of state'],
  ['Crash_Bandicoot', 'Video game franchise'], ['Air_Crash_Investigation', 'Canadian documentary television series'],
  ['Hijack_(TV_series)', 'Thriller television series'], ['Cambrian_explosion', 'Burst of evolutionary diversification'],
  ['Nuclear_power', 'Use of nuclear reactions to produce electricity'], ['Train_to_Busan', '2016 South Korean film'],
  ['Carolina_Hurricanes', 'Ice hockey team in North Carolina'], ['Diving_(sport)', 'Sport of jumping into water'],
  ['The_Sinking_City', 'Video game set in a flooded town'], ['Aircraft_carrier', 'Warship that serves as a seagoing airbase'],
  ['Disappearing_polymorph', 'Phenomenon in materials science'], ['Some_trick', 'Ship disappearing illusion'], ['Death_(personification)', 'Personification of death']];
eq('kept: near misses are not blocked', kept.filter(([t, d]) => !L.allowed(t, A(d))).map(([t]) => t), []);

const api = { query: { normalized: [{ from: 'Al_Pacino', to: 'Al Pacino' }, { from: 'USA', to: 'USA' }],
  redirects: [{ from: 'USA', to: 'United States' }],
  pages: [{ title: 'Al Pacino', description: 'American actor', thumbnail: { source: 'https://upload.wikimedia.org/a/Al.jpg?x=1', width: 160, height: 200 } },
    { title: 'United States', description: 'Country', pageprops: {} },
    { title: 'Sex', description: 'Topics', pageprops: { disambiguation: '' } }, { title: 'Nope', missing: true }] } };
eq('descriptions map back to the titles asked', L.readDescriptions(api), {
  Al_Pacino: { d: 'American actor', dab: false, missing: false, img: 'https://upload.wikimedia.org/a/Al.jpg' }, USA: { d: 'Country', dab: false, missing: false, img: '' },
  Sex: { d: 'Topics', dab: true, missing: false, img: '' }, Nope: { d: '', dab: false, missing: true, img: '' } });
eq('descriptions from nothing', L.readDescriptions(undefined), {});

// --- the day's ten on a made-up list ------------------------------------------------------
const fake = Array.from({ length: 900 }, (_, i) => ({ t: `T${i}`, v: Math.round(2e6 * Math.exp(-i / 120)) + 8000 }));
const day = L.roundsFor(fake, '2026-10-26');
eq('ten rounds', day.length, 10);
eq('the same day gives the same ten', L.roundsFor(fake, '2026-10-26'), day);
ok('another day gives another ten', JSON.stringify(L.roundsFor(fake, '2026-10-27')) !== JSON.stringify(day));
eq('nothing twice in a day', new Set(day.flat()).size, 20);
const ratio = ([i, j]) => Math.max(fake[i].v, fake[j].v) / Math.min(fake[i].v, fake[j].v);
eq('every pair is in its band', day.map((p, k) => ratio(p) >= L.BANDS[k][0] && ratio(p) <= L.BANDS[k][1]), Array(10).fill(true));
const banned = new Set(L.titlesOf(fake, day).slice(0, 5));
const again = L.roundsFor(fake, '2026-10-26', banned);
ok('banned titles never come back', !L.titlesOf(fake, again).some((t) => banned.has(t)) && again.length === 10, L.titlesOf(fake, again));
const many = Array.from({ length: 40 }, (_, k) => L.roundsFor(fake, `s${k}`)).flat();
const sides = many.map(([i, j]) => L.higherIndex(fake[i].v, fake[j].v));
ok('the more-read one is on either side', sides.filter((s) => s === 0).length > 120 && sides.filter((s) => s === 1).length > 120, sides.filter((s) => s === 0).length);
const at = many.flat(), median = at.slice().sort((a, b) => a - b)[at.length >> 1];
ok('picks lean to the most read (median in the top 40%)', median < 900 * 0.4, median);
ok('but reach the tail', Math.max(...at) > 900 * 0.8, Math.max(...at));
eq('fits refuses equal views', L.fits({ v: 5 }, { v: 5 }, [1, 9]), false);
eq('a list too small for ten gives what it can', L.roundsFor([{ t: 'a', v: 9 }, { t: 'b', v: 1 }, { t: 'c', v: 3 }], 'x').length, 1);

// --- exact edges and the widening path ------------------------------------------------------
eq('rng(1), pinned', (() => { const r = L.rng(1); return [r(), r(), r()]; })(), [0.6270739405881613, 0.002735721180215478, 0.5274470399599522]);
eq('fits: both band ends are inside', [L.fits({ v: 20 }, { v: 10 }, [2, 3]), L.fits({ v: 30 }, { v: 10 }, [2, 3]), L.fits({ v: 31 }, { v: 10 }, [2, 3]), L.fits({ v: 19 }, { v: 10 }, [2, 3])],
  [true, true, false, false]);
eq('a tie: the first named is "higher", so the verdict keeps the order given', [L.higherIndex(5, 5), L.verdict('A', 5, 'B', 5)], [0, 'A: 5 views. B: 5 views. 1% more.']);
eq('times: 1.95 is the first "times as many", and one view is not zero', [L.times(19.5, 10), L.times(19.49, 10), L.times(5, 1)], ['2.0 times as many', '95% more', '5.0 times as many']);
// The OTHER boundary in times(): at 10x the ratio drops its decimal. Both halves of
// `x >= 10 ? 0 : 1` were unpinned until 2026-11-24, because every earlier case sits well
// clear of 10 (14x, 2x, 5x) and the mutants only move inside [10, 11): `>= 10` -> `> 10`
// shows at exactly 10, and `10` -> `11` shows for the rest of that span. Note 9.99 and
// 10.00 both read "ten" and are formatted differently; that is the boundary, pinned, not
// a typo in the expectations.
eq('times: the decimal is dropped from exactly 10x, and 9.99x still carries it',
  [L.times(1000, 100), L.times(999, 100)], ['10 times as many', '10.0 times as many']);
eq('times: just past 10x it rounds whole, so 10.5x reads 11, not 10.5',
  [L.times(1050, 100), L.times(1099, 100)], ['11 times as many', '11 times as many']);
eq('utcDay at exactly midnight UTC', L.utcDay(Date.parse('2026-10-27T00:00:00Z')), '2026-10-26');
eq('candidates: one view counts, zero does not', L.candidates(list([['One', 1], ['Zero', 0]]), null).map((c) => c.t), ['One']);
eq('candidates: exactly 90% desktop and exactly 5% are kept', L.candidates(list([['Ninety', 10], ['Five', 20]]), list([['Ninety', 9], ['Five', 1]])).map((c) => c.desk), [0.05, 0.9]);
eq('a title both normalised and redirected maps back to what was asked', Object.keys(L.readDescriptions({ query: {
  normalized: [{ from: 'united_states', to: 'United states' }], redirects: [{ from: 'United states', to: 'United States' }],
  pages: [{ title: 'United States', description: 'Country' }] } })), ['united_states']);
eq('a redirect with no normalising maps back too', Object.keys(L.readDescriptions({ query: { redirects: [{ from: 'USA', to: 'United States' }],
  pages: [{ title: 'United States', description: 'Country' }] } })), ['USA']);
// One round only (round 2 has its own band). Two articles 1.07x apart need all six widenings of band 1 (5, 3, 2, 1.5, 1.25, 1.125): none
// is wide enough, so no round. 1.13x is found on the sixth and last.
eq('widening: six tries, from the band itself', [L.roundsFor([{ t: 'a', v: 107 }, { t: 'b', v: 100 }], 'x', new Set(), 1).length,
  L.roundsFor([{ t: 'a', v: 113 }, { t: 'b', v: 100 }], 'x', new Set(), 1).length, L.roundsFor([{ t: 'a', v: 126 }, { t: 'b', v: 100 }], 'x', new Set(), 1).length], [0, 1, 1]);
const narrow = Array.from({ length: 60 }, (_, i) => ({ t: `N${i}`, v: 1000 + i * 7 }));
eq('widening: a list too even for its bands, pinned', L.roundsFor(narrow, 'w'), [[5, 42], [6, 53], [54, 0], [4, 41], [56, 1], [59, 7], [46, 16], [2, 49], [9, 29], [15, 35]]);
// An exhausted try loop draws the same stream whatever the band, so a try more or less (or
// a wider hi) only changes the deal when the fitting draw sits on the boundary. These seeds
// were searched for: each one tells "3000 tries from 0, hi doubling" from its neighbours.
eq('widening: the try count and hi growth, pinned on searched seeds', [L.roundsFor(narrow, 's0'), L.roundsFor(narrow, 's3'),
  L.roundsFor(Array.from({ length: 12 }, (_, i) => ({ t: `S${i}`, v: 100 + i * i * 40 })), 's0')],
  [[[0, 47], [50, 4], [1, 59], [3, 46], [57, 2], [5, 45], [7, 35], [15, 51], [33, 9], [21, 11]],
   [[48, 5], [53, 6], [4, 36], [1, 40], [0, 54], [46, 3], [2, 57], [50, 14], [22, 55], [7, 24]],
   [[10, 0], [7, 3], [1, 4], [5, 8], [9, 6], [2, 11]]]);
// The bands are the design (README: five times first, a few percent last); "every pair is in
// its band" reads them from the module, so a changed bound passes it.
eq('the bands, as designed', L.BANDS, [[5, Infinity], [3.5, 9], [2.5, 6], [2, 4], [1.7, 3], [1.5, 2.4], [1.35, 1.9], [1.22, 1.6], [1.12, 1.4], [1.03, 1.2]]);
eq('more rounds than bands: the rest use the last band', L.roundsFor(fake, 'n', new Set(), 12).length, 12);

// --- one real day ---------------------------------------------------------------------------
// data/ sits beside site/ here and beside this file in the published copy.
const fix = existsSync(here('./data/2026-10-26/all.json')) ? here('./data/2026-10-26/') : here('../data/2026-10-26/'), factFile = existsSync(here('./facts.json')) ? here('./facts.json') : here('../test/facts.json');
if (existsSync(fix + 'all.json') && existsSync(factFile)) {
  const read = (f) => JSON.parse(readFileSync(fix + f, 'utf8'));
  const F = JSON.parse(readFileSync(factFile, 'utf8'));
  const D = read('desc.json');
  const real = L.candidates(read('all.json'), read('desktop.json'));
  eq('real: candidates as facts.py counts them', real.length, F.candidates);
  const shown = real.filter((c) => L.allowed(c.t, D[c.t])).map((c) => c.t);
  eq('real: the showable articles are exactly facts.py\'s, in order', shown, F.shown);
  ok('real: enough for a daily ten many times over', shown.length >= 200, shown.length);
  eq('real: views as the list has them', real.slice(0, 50).every((c) => F.views[c.t] === c.v), true);
  // Read off the capture by eye, 2026-10-27.
  for (const t of ['Limonene', 'JSON-LD', 'Neatsville,_Kentucky', '.xxx']) ok(`real: ${t} dropped on its desktop share`, F.dropped_share.includes(t) && !real.some((c) => c.t === t));
  for (const t of ['Bonnie_Blue', 'XNXX', 'Pornhub', 'Ted_Bundy', 'Main_Page', 'Special:Search']) ok(`real: ${t} never shown`, !shown.includes(t));
  for (const t of ['Brazil', 'World_War_II', 'Javier_Milei']) ok(`real: ${t} shown`, shown.includes(t));
  const pool = real.filter((c) => L.allowed(c.t, D[c.t]));
  const days = Array.from({ length: 60 }, (_, k) => L.roundsFor(pool, `2026-11-${k}`));
  eq('real: 60 seeds of full tens', days.every((d) => d.length === 10), true);
  eq('real: every pair in its band', days.every((d) => d.every(([i, j], k) => L.fits(pool[i], pool[j], L.BANDS[k]))), true);
  // The page's own loop: choose from every candidate, ban what fails, choose again.
  let ban = new Set(), rounds, tries = 0;
  for (; tries < 8; tries++) {
    rounds = L.roundsFor(real, '2026-10-26', ban);
    const bad = L.titlesOf(real, rounds).filter((t) => !L.allowed(t, D[t]));
    if (!bad.length) break;
    bad.forEach((t) => ban.add(t));
  }
  ok('real: the ban loop settles, on ten showable pairs', tries < 8 && rounds.length === 10 && L.titlesOf(real, rounds).every((t) => L.allowed(t, D[t])), tries);
  // The ten 2026-10-26 actually served, pinned by title and side. "The same day is the same
  // ten" compares a day with itself, which every rng, hash and band constant satisfies; a
  // stored pick is a side (0 or 1), so swapping a pair re-scores a finished day too.
  eq('real: 2026-10-26 is the ten that were served, each side as shown', L.titlesOf(real, rounds), ['You_Can_See_Everything', 'James_Blunt',
    'Backrooms_(film)', 'Clayface_(film)', 'Day_of_the_Dead', 'Brazil', 'Walter_Koenig', 'Alexia_Putellas', 'Justine_Lupe', 'Eric_Bruskotter',
    'Geraldo_Alckmin', 'Natalia_Grace', 'Sylvester_Stallone', 'War_(TV_series)', 'Anthony_Bourdain', 'Iliana_Iotova',
    '2026_FIFA_World_Cup', 'George_Washington', 'Pierce_Brosnan', 'Dakota_Johnson']);
  eq('real: it took two bans, of the two undescribed picks', [tries, [...ban]], [2, ['2026_Israeli_legislative_election', 'List_of_presidents_of_the_United_States']]);
} else ok('real: data/2026-10-26/ and test/facts.json exist (run capture.py, test/facts.py)', false);

// The end screen's week. Days of the latest ten end it; an earlier day gets up to three
// after it, stopping short of yesterday; 0 and 10 are scores, junk is not.
const WNOW = Date.parse('2026-10-27T12:00:00Z');
const wk = (w) => w.map((x) => `${x.day.slice(5)}:${x.score}`).join(' ');
eq('week: the latest ten ends it, each finished day scored',
  wk(L.week({ '2026-10-26': 7, '2026-10-22': 0, '2026-10-20': 10, '2026-10-19': 5, '2026-10-24': 11, '2026-10-23': 'a', '2026-10-21': -1 }, '2026-10-26', false, WNOW)),
  '10-20:10 10-21:null 10-22:0 10-23:null 10-24:null 10-25:null 10-26:7');
eq('week: an earlier day sits with the three days after it', wk(L.week({ '2026-10-10': 4, '2026-10-13': 2 }, '2026-10-10', true, WNOW)),
  '10-07:null 10-08:null 10-09:null 10-10:4 10-11:null 10-12:null 10-13:2');
eq('week: never reaches yesterday', [L.week({}, '2026-10-24', true, WNOW).at(-1).day, L.week({}, '2026-10-25', true, WNOW).at(-1).day,
  L.week({}, '2026-10-23', true, WNOW).at(-1).day], ['2026-10-25', '2026-10-25', '2026-10-25']);
eq('week: nothing before the first day', L.week({}, '2015-07-02', true, WNOW).map((x) => x.day),
  ['2015-07-01', '2015-07-02', '2015-07-03', '2015-07-04', '2015-07-05']);
eq('week: across a month end', L.week({}, '2026-03-02', false, WNOW).map((x) => x.day.slice(5)), ['02-24', '02-25', '02-26', '02-27', '02-28', '03-01', '03-02']);

// The record across days. Five days (three-element order traps a two-element bug).
eq('record', L.record({ '2026-10-24': 6, '2026-10-26': 9, '2026-10-25': 4, '2026-10-27': 7, '2026-10-28': 7 }), { played: 5, mean: 6.6, best: 9 });
eq('record: nothing yet', L.record({}), null);
eq('record: junk ignored, zero kept', L.record({ '2026-10-24': 0, '2026-10-25': 11, x: 5, '2026-10-26': 'a', '2026-10-27': 3 }), { played: 2, mean: 1.5, best: 3 });
// Mutation audit 2026-11-18: `n <= 10 -> n < 10` survived. The fixtures above test 0 and
// 11 -- one PAST the upper boundary, never the boundary -- so nothing noticed that the
// mutant drops every perfect day from the record: played, mean and best all wrong, and
// `best` could never read 10. Its `same` label meant only that the equiv sweep never
// reaches record() (bin/mutwatch blind which-read-more).
eq('record: a perfect 10 is kept, not filtered out',
   L.record({ '2026-10-24': 10, '2026-10-25': 8 }), { played: 2, mean: 9, best: 10 });
eq('record text', [L.recordText(null), L.recordText({ played: 1, mean: 6, best: 6 }), L.recordText({ played: 3, mean: 20 / 3, best: 9 }), L.recordText({ played: 2, mean: 7, best: 8 })],
  ['', 'Your first day on record.', '3 days played · 6.7 right on average · best 9 / 10', '2 days played · 7 right on average · best 8 / 10']);

// --- a usual day: the 30 days before, median, absent days as 0 -------------------------
const hist = (vs) => ({ items: vs.map((views, k) => ({ article: 'X', timestamp: `202610${String(k + 1).padStart(2, '0')}00`, views })) });
eq('history: the 30 days before the day, title encoded', [L.historyURL('AC/DC_(band)', '2026-10-26'), L.historyURL('X', '2026-03-01')],
  ['https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/AC%2FDC_(band)/daily/2026092600/2026102500',
   'https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/X/daily/2026013000/2026022800']);
// 30 values 1..30, misordered, one spike: median of 15 and 16, the spike not lifting it.
const month = Array.from({ length: 30 }, (_, k) => ((k * 7) % 30) + 1); month[3] = 500000;
eq('usual: the median of thirty, a spike ignored', [L.usual(hist(month)), L.usual(hist(Array(30).fill(177)))], [16, 177]);
eq('usual: odd counts and a lower median', [L.usual(hist([9, 1, 5]), 3), L.usual(hist([4, 2, 3, 1]), 4)], [5, 3]);
eq('usual: a new article\'s missing days count as 0', [L.usual(hist(Array(14).fill(900))), L.usual(hist(Array(15).fill(900))), L.usual({ items: [] }), L.usual(null)],
  [0, 450, 0, 0]);
eq('usual text', [L.usualText('Haloti Ngata', 454711, 177), L.usualText('Karen Carpenter', 15295, 9800), L.usualText('A', 1000, 980),
  L.usualText('B', 900, 1000), L.usualText('C', 5000, 0), L.usualText('D', 5000, null), L.usualText('E', 1049, 1000), L.usualText('F', 951, 1000), L.usualText('G', 1070, 1000)],
  ['Haloti Ngata: about 177 a day the month before, 2,569 times as many that day.',
   'Karen Carpenter: about 9,800 a day the month before, 56% more that day.',
   'A: about 980 a day the month before, about the same that day.',
   'B: about 1,000 a day the month before, fewer than usual that day.',
   'C: barely read the month before.', '',
   'E: about 1,000 a day the month before, about the same that day.',
   'F: about 1,000 a day the month before, about the same that day.',
   'G: about 1,000 a day the month before, 7% more that day.']);
// The edges themselves: the cases above sit one off each of them (1049 under 1050, 951 over 950),
// which left `>` -> `>=`, `<` -> `<=` and the `u < 1` guard's bound all alive (bin/mutwatch
// 2026-12-02). v EXACTLY on u * 1.05 and u * 0.95 is still "about the same"; u == 20 puts both
// edges on whole views (21 and 19); u == 1 is read once a day, not "barely read".
eq('usual text: v exactly on both edges is still about the same',
  [L.usualText('H', 1050, 1000), L.usualText('I', 950, 1000), L.usualText('N', 21, 20), L.usualText('O', 19, 20)],
  ['H: about 1,000 a day the month before, about the same that day.',
   'I: about 1,000 a day the month before, about the same that day.',
   'N: about 20 a day the month before, about the same that day.',
   'O: about 20 a day the month before, about the same that day.']);
eq('usual text: one a day is a real usual, not barely read',
  [L.usualText('J', 5000, 1), L.usualText('K', 1, 1), L.usualText('M', 0, 1), L.usualText('P', 5, 0)],
  ['J: about 1 a day the month before, 5,000 times as many that day.',
   'K: about 1 a day the month before, about the same that day.',
   'M: about 1 a day the month before, fewer than usual that day.',
   'P: barely read the month before.']);


// --- the anchors: ^ and $ are load-bearing, and only off-centre text shows it ------------
// mutwatch 2026-12-08: dropping ^ or $ from four regexes here survived the suite, because
// every example it had put the matched text at the start AND the end of the string. These
// put it in the middle instead.
{
  // NS: a namespace prefix only counts at the front, and Main_Page only as the whole title.
  const ns = list([['Real_Talk:_Season_2', 5000], ['Main_Page_2', 4000], ['Main_Page', 9000],
    ['Talk:Foo', 3000], ['Normal_Page', 2000]]);
  eq('ns: a colon mid-title is not a namespace, and Main_Page_2 is an article',
    L.candidates(ns, list([])).map((c) => c.t), ['Real_Talk:_Season_2', 'Main_Page_2', 'Normal_Page']);

  // thumb: the host must START the URL. A wikimedia URL inside somebody else's query is not one.
  eq('thumb: wikimedia inside another host\'s query is not a thumbnail',
    L.thumb({ source: 'https://x.test/?u=https://upload.wikimedia.org/a.png' }), '');
  eq('thumb: the real host still passes, tracking stripped',
    L.thumb({ source: 'https://upload.wikimedia.org/a.png?x=1' }), 'https://upload.wikimedia.org/a.png');

  // record(): a corrupted store key is not a day at either end.
  eq('record: junk either side of a date is not a day', L.record({ '2026-01-02x': 5, 'x2026-01-03': 9, '2026-01-04': 7 }),
    { played: 1, mean: 7, best: 7 });
  // The control: three well-formed days all count, so the line above is about the keys.
  eq('record: three real days all count', L.record({ '2026-01-02': 5, '2026-01-03': 9, '2026-01-04': 7 }).played, 3);
}

console.log(`${fail ? 'FAILED' : 'ok'}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
