// Measure the 3D violin's head for the drawn (2D) player's view: node tools/pv3d/head.js [src/pv3d/violin.vtv]
// Parts (pegbox, scroll, each peg's shaft, collar and thumbpiece) as their extreme points in 110 directions, rounded to
// 0.5 mm: the drawing projects them and fills their outline (convex hull), so its head matches the model's from any angle.
const fs = require('fs'), b = fs.readFileSync(process.argv[2] || 'src/pv3d/violin.vtv'); const jl = b.readUInt32LE(4), m = JSON.parse(b.slice(8, 8 + jl));
const pos = new Int16Array(b.buffer.slice(b.byteOffset + m.at.pos[0], b.byteOffset + m.at.pos[0] + m.at.pos[1]));
const idx = new Uint16Array(b.buffer.slice(b.byteOffset + m.at.idx[0], b.byteOffset + m.at.idx[0] + m.at.idx[1]));
const P = (k) => [0, 1, 2].map((c) => m.pmin[c] + (pos[k * 3 + c] + 32767) * m.psc[c]);
/* connected parts (vertices at one place joined): the body with its head, four pegs, four strings */
const par = new Int32Array(m.nv).map((_, i) => i), f = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
const seen = new Map(); for (let k = 0; k < m.nv; k++) { const s = pos[k * 3] + ',' + pos[k * 3 + 1] + ',' + pos[k * 3 + 2]; if (seen.has(s)) par[f(k)] = f(seen.get(s)); else seen.set(s, k); }
for (let t = 0; t < idx.length; t += 3) { const a = f(idx[t]); par[f(idx[t + 1])] = a; par[f(idx[t + 2])] = a; }
const C = new Map(); for (let k = 0; k < m.nv; k++) { const r = f(k); if (!C.has(r)) C.set(r, []); C.get(r).push(P(k)); }
const comps = [...C.values()].sort((a, b) => b.length - a.length);
const body = comps[0].filter((p) => p[2] < 1), pegC = comps.filter((c) => c.length > 1000 && c !== comps[0] && Math.max(...c.map((p) => p[2])) < 0);
const ND = 110, dirs = []; for (let i = 0; i < ND; i++) { const y = 1 - 2 * (i + 0.5) / ND, r = Math.sqrt(1 - y * y), t = i * 2.39996; dirs.push([Math.cos(t) * r, y, Math.sin(t) * r]); }
const ext = (pts) => { const out = new Set(); dirs.forEach((d) => { let best = null, bv = -1e9; pts.forEach((p) => { const v = p[0] * d[0] + p[1] * d[1] + p[2] * d[2]; if (v > bv) { bv = v; best = p; } }); out.add(best.map((v) => Math.round(v * 2) / 2).join(',')); }); return [...out].map((s) => s.split(',').map(Number)); };
const cen = (pts) => [0, 1, 2].map((c) => +(pts.reduce((s, p) => s + p[c], 0) / pts.length).toFixed(1));
const parts = {};
const box = body.filter((p) => p[2] > -56 && p[2] < 0.8); parts.box = ext(box);
const scroll = body.filter((p) => p[2] <= -54); parts.scroll = ext(scroll);
/* each peg along its own axis: thumbpiece the outer 12 mm, collar 4 mm before it, the shaft the rest */
parts.pegs = pegC.map((g) => { const sd = Math.sign(cen(g)[0]), out = Math.max(...g.map((p) => sd * p[0])), ax = (p) => out - sd * p[0];
  return { shaft: ext(g.filter((p) => ax(p) > 16)), collar: ext(g.filter((p) => ax(p) > 11 && ax(p) <= 16)), head: ext(g.filter((p) => ax(p) <= 12)) }; }).sort((a, b) => b.head[0][2] - a.head[0][2]);
parts.volute = cen(scroll.filter((p) => p[0] > 14));
/* the pegbox's open top: its inner edge, where the strings go in */
const top = box.filter((p) => p[1] > -12 && Math.abs(p[0]) < 8 && p[2] < -4);
parts.top = ext(top);
console.error('pegs', pegC.length, 'box', box.length, 'scroll', scroll.length, 'volute', parts.volute, 'size', JSON.stringify(parts).length);
process.stdout.write(JSON.stringify(parts));
