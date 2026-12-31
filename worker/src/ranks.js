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

async function getJson(u) {
  for (let i = 0; i < 2; i++) {   // Apple sometimes answers 403/429 when asked too fast: wait and try once more
    try {
      const r = await fetch(u, { headers: { 'User-Agent': 'violin-toolkit-rank-check' } });
      if (r.ok) return await r.json();
    } catch (e) {}
    await sleep(4000);
  }
  return null;
}

/* One data point per country (Analytics Engine samples many points written at once under one index, 2027-01-01:
   15 of 26 single-search points were kept): index = country, blobs [country, day, searches joined by |],
   doubles [ratings (-1 = no answer), rank of each search in that order (0 = not in the first 200, -1 = no answer)]. */
export async function checkRanks(env) {
  const day = new Date().toISOString().slice(0, 10), got = {}, todo = [];
  const ask = async (term, c) => {
    const j = await getJson('https://itunes.apple.com/search?' + new URLSearchParams({ term, country: c, entity: 'software', limit: '200' }));
    if (!j) return false;
    got[term + '|' + c] = (j.results || []).findIndex((x) => x.trackId === APP_ID) + 1; return true;
  };
  for (const [term, c] of TRACKS) { if (!(await ask(term, c))) todo.push([term, c]); await sleep(2500); }   // Apple refuses fast runs from Cloudflare (2027-01-01: 8 of 33 at 0.9 s)
  for (const [term, c] of todo) { await sleep(10000); await ask(term, c); }   // a second go for refused ones, slower
  const ratings = {};
  for (const c of COUNTRIES) {
    const j = await getJson(`https://itunes.apple.com/lookup?id=${APP_ID}&country=${c}`);
    const a = j && j.results && j.results[0]; ratings[c] = a ? +a.userRatingCount || 0 : j ? 0 : -1;
    await sleep(900);
  }
  const out = COUNTRIES.map((c) => {
    const terms = TRACKS.filter((t) => t[1] === c).map((t) => t[0]);
    return { indexes: [c], blobs: [c, day, terms.join('|')], doubles: [ratings[c], ...terms.map((t) => (t + '|' + c) in got ? got[t + '|' + c] : -1)] };
  });
  if (env.RANKS) out.forEach((p) => { try { env.RANKS.writeDataPoint(p); } catch (e) {} });
  return out;
}

/* SQL rows (blob1 c, blob2 day, blob3 terms, double1..double20) -> { day, term, c, rank, ratings }; the latest point of each day */
export function unpackRanks(rows) {
  const last = {};
  rows.forEach((r) => { const k = r.c + '|' + r.day; if (!last[k] || r.ts > last[k].ts) last[k] = r; });
  const out = [];
  Object.values(last).forEach((r) => {
    const terms = String(r.terms || '').split('|').filter(Boolean);
    if (+r.d1 >= 0) out.push({ day: r.day, term: '#ratings', c: r.c, rank: 0, ratings: +r.d1 });
    terms.forEach((t, i) => { const v = +r['d' + (i + 2)]; if (v >= 0) out.push({ day: r.day, term: t, c: r.c, rank: v, ratings: 0 }); });
  });
  return out;
}

const FLAG = { au: 'AU', us: 'US', gb: 'UK', tw: 'TW', hk: 'HK' };
/* rows: { day, term, c, rank, ratings } from SQL (latest run of each day) -> the section of the stats page */
export function renderRanks(rows, esc) {
  if (!rows.length) return '<h2>App Store search rank</h2><p class="note">No rank checks yet: the first runs at 20:00 UTC (7 am Sydney).</p>';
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
    '</table></div><p class="note">Place in Apple\'s public search list (first 200; – = not in it; blank = Apple did not answer that day). It roughly follows the App Store app\'s own search, which can differ a little per phone. Checked once a day at 20:00 UTC. 30 d = change since the first check in the last 30 days (▲ = higher). Google Play has no public search list, so it is not tracked.</p>';
}
