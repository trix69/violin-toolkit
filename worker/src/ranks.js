/* App Store search ranks, once a day (Trix, 2027-01-01: "add store ranking daily track to stat").
   Asks Apple's public Search API (itunes.apple.com/search, the same list the App Store's own search roughly follows)
   where Violin Toolkit comes for a few searches in a few countries, and Apple's Lookup API for its rating count there.
   Nothing about any user is involved. Written to the RANKS Analytics Engine dataset, one point per country (see
   checkRanks). Google Play has no public search API, so only the App Store is tracked. */
export const APP_ID = 6840964711;
export const TRACKS = [
  ...['violin', 'violin tuner', 'violin practice', 'violin fingering', 'violin metronome', 'violin sheet music', 'fiddle', 'learn violin']
    .flatMap((t) => ['au', 'us', 'gb'].map((c) => [t, c])),
  ...['小提琴', '小提琴 調音器'].flatMap((t) => ['tw', 'hk'].map((c) => [t, c])),
];
export const COUNTRIES = ['au', 'us', 'gb', 'tw', 'hk'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const fails = {};   // why Apple did not answer in this run (HTTP status or "net"), kept with the points for the stats page
async function getJson(u) {
  for (let i = 0; i < 2; i++) {   // a network error: once more after a pause. A refusal (429/403): no retry now, the next hourly run asks again (retrying adds to Apple's count)
    try {
      const r = await fetch(u, { headers: { 'User-Agent': 'violin-toolkit-rank-check' } });
      if (r.ok) return await r.json();
      fails[r.status] = (fails[r.status] || 0) + 1; return null;
    } catch (e) { fails.net = (fails.net || 0) + 1; }
    await sleep(GAP);
  }
  return null;
}

/* One data point per country (Analytics Engine samples many points written at once under one index, 2027-01-01:
   15 of 26 single-search points were kept): index = country, blobs [country, day, searches joined by |, why some had
   no answer], doubles [ratings (-1 = no answer), rank of each search in that order (0 = not in the first 200, -1 = no answer)].
   Apple refuses many searches from Cloudflare's shared addresses (2027-01-01 cron: 3 of 33 answered), so the check runs
   every hour and each run asks only what today has no answer for yet, a few at a time (PER_RUN); once all are in, a run
   asks nothing. answered(day) gives the set of "term|c" already answered today ('#ratings|c' for ratings). */
const PER_RUN = 4, GAP = 20000;   // 4 asks an hour, 20 s apart (2027-01-02: 8 asks 4 s apart -> 16 x 429); 24 runs a day cover the 33 with room to spare
export async function checkRanks(env, answered = async () => new Set(), all = false) {
  const day = new Date().toISOString().slice(0, 10), got = {}, ratings = {};
  for (const k in fails) delete fails[k];
  let have; try { have = await answered(day); } catch (e) { have = new Set(); }
  const todo = [...TRACKS.filter(([t, c]) => !have.has(t + '|' + c)).map(([t, c]) => ['s', t, c]),
    ...COUNTRIES.filter((c) => !have.has('#ratings|' + c)).map((c) => ['r', '#ratings', c])];
  const now = all ? todo : todo.slice(0, PER_RUN);
  for (const x of now) {
    const [kind, term, c] = x;
    if (kind === 's') {
      const j = await getJson('https://itunes.apple.com/search?' + new URLSearchParams({ term, country: c, entity: 'software', limit: '200' }));
      if (j) got[term + '|' + c] = (j.results || []).findIndex((x) => x.trackId === APP_ID) + 1;
    } else {
      const j = await getJson(`https://itunes.apple.com/lookup?id=${APP_ID}&country=${c}`);
      const a = j && j.results && j.results[0]; if (j) ratings[c] = a ? +a.userRatingCount || 0 : 0;
    }
    if (now.indexOf(x) < now.length - 1) await sleep(GAP);
  }
  const why = Object.entries(fails).map(([k, v]) => k + 'x' + v).join(',');
  const out = COUNTRIES.filter((c) => now.some((x) => x[2] === c)).map((c) => {
    const terms = TRACKS.filter((t) => t[1] === c).map((t) => t[0]);
    return { indexes: [c], blobs: [c, day, terms.join('|'), why], doubles: [c in ratings ? ratings[c] : -1, ...terms.map((t) => (t + '|' + c) in got ? got[t + '|' + c] : -1)] };
  });
  if (env.RANKS) out.forEach((p) => { try { env.RANKS.writeDataPoint(p); } catch (e) {} });
  return { asked: now.length, answered: Object.keys(got).length + Object.keys(ratings).length, left: todo.length - now.length, why, points: out };
}

/* SQL rows (blob1 c, blob2 day, blob3 terms, double1..double20) -> { day, term, c, rank, ratings }; the latest point of each day */
export function unpackRanks(rows) {   // each search's latest answer that day (a run that got no answer leaves the earlier one)
  const last = {};
  const put = (r, term, v) => { const k = term + '|' + r.c + '|' + r.day; if (!last[k] || r.ts > last[k].ts) last[k] = { ts: +r.ts, v }; };
  rows.forEach((r) => {
    const terms = String(r.terms || '').split('|').filter(Boolean);
    if (+r.d1 >= 0) put(r, '#ratings', +r.d1);
    terms.forEach((t, i) => { const v = +r['d' + (i + 2)]; if (v >= 0) put(r, t, v); });
  });
  return Object.entries(last).map(([k, x]) => { const [term, c, day] = k.split('|');
    return term === '#ratings' ? { day, term, c, rank: 0, ratings: x.v } : { day, term, c, rank: x.v, ratings: 0 }; });
}
export function answeredFrom(rows) { return new Set(unpackRanks(rows).map((r) => r.term + '|' + r.c)); }   // rows of one day

const FLAG = { au: 'AU', us: 'US', gb: 'UK', tw: 'TW', hk: 'HK' };
/* rows: { day, term, c, rank, ratings } from SQL (latest run of each day) -> the section of the stats page */
export function renderRanks(rows, esc) {
  if (!rows.length) return '<h2>App Store search rank</h2><p class="note">No rank checks yet: they run every hour.</p>';
  const days = [...new Set(rows.map((r) => r.day))].sort().reverse().slice(0, 7);   // latest first
  const at = {}; rows.forEach((r) => { at[r.term + '|' + r.c + '|' + r.day] = r; });
  const cell = (term, c, d) => { const r = at[term + '|' + c + '|' + d]; return !r ? '' : term === '#ratings' ? String(r.ratings) : r.rank ? String(r.rank) : '–'; };
  const allDays = [...new Set(rows.map((r) => r.day))].sort();
  const change = (term, c) => {   // first recorded rank in the last 30 days against the latest: up is better
    const hits = allDays.map((d) => at[term + '|' + c + '|' + d]).filter(Boolean);
    if (hits.length < 2) return '';
    const a = hits[0].rank, b = hits[hits.length - 1].rank;
    if (!a && !b) return '';
    if (!a) return '<span style="color:#3F8F7A">new</span>'; if (!b) return '<span style="color:#B5566B">out</span>';
    const d = a - b; return d > 0 ? `<span style="color:#3F8F7A">▲${d}</span>` : d < 0 ? `<span style="color:#B5566B">▼${-d}</span>` : '=';
  };
  const lines = TRACKS.map(([t, c]) => `<tr><td>${esc(t)} <span class="note">${FLAG[c]}</span></td>` + days.map((d) => `<td>${cell(t, c, d)}</td>`).join('') + `<td>${change(t, c)}</td></tr>`).join('');
  const rat = COUNTRIES.map((c) => `<tr class="noid"><td>Ratings <span class="note">${FLAG[c]}</span></td>` + days.map((d) => `<td>${cell('#ratings', c, d)}</td>`).join('') + '<td></td></tr>').join('');
  return `<h2>App Store search rank (daily, latest first)</h2><div class="wrap"><table><tr><th>Search</th>` + days.map((d) => `<th>${esc(d.slice(5))}</th>`).join('') + `<th>30 d</th></tr>` + lines + rat +
    '</table></div><p class="note">Place in Apple\'s public search list (first 200; – = not in it; blank = Apple has not answered yet that day). It roughly follows the App Store app\'s own search, which can differ a little per phone. Asked every hour, a few searches at a time, until each has an answer for the day (UTC); Apple refuses many asks from Cloudflare\'s servers. 30 d = change since the first check in the last 30 days (▲ = higher). Google Play has no public search list, so it is not tracked.</p>';
}
