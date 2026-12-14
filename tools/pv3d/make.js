/* Packs the Player's view 3D violin (Trix, 2026-12-14) into src/pv3d/violin.vtv, the one file the app downloads.
   Source: "Violin" by Voldepreuss (https://sketchfab.com/3d-models/violin-0162dea1b1044cd281c57af5e5fc2046), CC BY 4.0,
   Sketchfab's glTF download, unzipped into a folder of its own (scene.gltf, scene.bin, textures/).
   Run: NODE_PATH=~/tools/playwright/node_modules node tools/pv3d/make.js <folder> [src/pv3d/violin.vtv]
   The model is moved into the Player's view's own frame (mm; nut at z 0 on the board's surface, the board flat along +z,
   G at -x, 328 mm nut to bridge; landmarks probed by hand, see NUT / BRIDGE / TILT) and quantised:
   positions int16 over the box, normals int8, uv uint16, indices uint16. Textures: colour 1024 JPEG with the ambient
   occlusion multiplied in; roughness (R) and metal (G) in a 512 PNG. File: 'VTV1', u32 JSON length, JSON, then the
   parts at the offsets the JSON gives (each 4-byte aligned). */
const fs = require('fs'), path = require('path'), pw = require('playwright');
const IN = process.argv[2], OUT = process.argv[3] || path.join(__dirname, '../../src/pv3d/violin.vtv');
const NUT = [-209, 3.2], BRIDGE = 135, TILT = Math.atan(0.1258);   /* in the normalised model frame (centred, 600 mm long) */
const g = JSON.parse(fs.readFileSync(path.join(IN, 'scene.gltf'), 'utf8')), bin = fs.readFileSync(path.join(IN, 'scene.bin'));
function acc(i) {
  const a = g.accessors[i], v = g.bufferViews[a.bufferView], n = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type], st = v.byteStride || 0, o = (v.byteOffset || 0) + (a.byteOffset || 0);
  const T = a.componentType === 5126 ? Float32Array : Uint32Array, out = new T(a.count * n), sz = 4;
  for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = a.componentType === 5126 ? bin.readFloatLE(o + k * (st || n * sz) + c * sz) : bin.readUInt32LE(o + k * (st || n * sz) + c * sz);
  return out;
}
/* node matrices (column-major), root to the mesh */
const mul = (A, B) => { const C = new Array(16).fill(0); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) C[j * 4 + i] += A[k * 4 + i] * B[j * 4 + k]; return C; };
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const parent = {}; g.nodes.forEach((n, i) => (n.children || []).forEach((c) => { parent[c] = i; }));
const mi = g.nodes.findIndex((n) => n.mesh !== undefined); let M = I;
for (let i = mi; i !== undefined; i = parent[i]) M = mul(g.nodes[i].matrix || I, M);
const prim = g.meshes[g.nodes[mi].mesh].primitives[0], P = acc(prim.attributes.POSITION), N = acc(prim.attributes.NORMAL), UV = acc(prim.attributes.TEXCOORD_0), IDX = acc(prim.indices);
const nv = P.length / 3, W = new Float32Array(nv * 3), WN = new Float32Array(nv * 3);
const tp = (m, x, y, z, w) => [m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w];
let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
for (let k = 0; k < nv; k++) { const p = tp(M, P[k * 3], P[k * 3 + 1], P[k * 3 + 2], 1); for (let c = 0; c < 3; c++) { W[k * 3 + c] = p[c]; mn[c] = Math.min(mn[c], p[c]); mx[c] = Math.max(mx[c], p[c]); } }
const c0 = [0, 1, 2].map((c) => (mn[c] + mx[c]) / 2), K = 600 / Math.max(...[0, 1, 2].map((c) => mx[c] - mn[c]));
const S = 328 / ((BRIDGE - NUT[0]) / Math.cos(TILT)), ct = Math.cos(TILT), st = Math.sin(TILT);
const frame = (x, y, z) => { y -= NUT[1]; z -= NUT[0]; return [x * S, (y * ct - z * st) * S, (y * st + z * ct) * S]; };   /* translate, tilt about x, scale */
/* normals: by the inverse transpose of the node matrices' linear part (L[r][c] = M[c * 4 + r]) */
const L3 = [[M[0], M[4], M[8]], [M[1], M[5], M[9]], [M[2], M[6], M[10]]];
const det = L3[0][0] * (L3[1][1] * L3[2][2] - L3[1][2] * L3[2][1]) - L3[0][1] * (L3[1][0] * L3[2][2] - L3[1][2] * L3[2][0]) + L3[0][2] * (L3[1][0] * L3[2][1] - L3[1][1] * L3[2][0]);
const cof = (r, c) => { const rs = [0, 1, 2].filter((i) => i !== r), cs = [0, 1, 2].filter((i) => i !== c); return ((r + c) % 2 ? -1 : 1) * (L3[rs[0]][cs[0]] * L3[rs[1]][cs[1]] - L3[rs[0]][cs[1]] * L3[rs[1]][cs[0]]); };
const NT = [0, 1, 2].map((r) => [0, 1, 2].map((c) => cof(r, c) / det));   /* (L^-1)^T = cofactor matrix / det */
let bmn = [1e9, 1e9, 1e9], bmx = [-1e9, -1e9, -1e9];
for (let k = 0; k < nv; k++) {
  const p = frame((W[k * 3] - c0[0]) * K, (W[k * 3 + 1] - c0[1]) * K, (W[k * 3 + 2] - c0[2]) * K);
  for (let c = 0; c < 3; c++) { W[k * 3 + c] = p[c]; bmn[c] = Math.min(bmn[c], p[c]); bmx[c] = Math.max(bmx[c], p[c]); }
  const x = N[k * 3], y = N[k * 3 + 1], z = N[k * 3 + 2];
  let n = [0, 1, 2].map((r) => NT[r][0] * x + NT[r][1] * y + NT[r][2] * z);
  n = [n[0], n[1] * ct - n[2] * st, n[1] * st + n[2] * ct]; const l = Math.hypot(...n) || 1;
  for (let c = 0; c < 3; c++) WN[k * 3 + c] = n[c] / l;
}
if (det < 0) for (let t = 0; t < IDX.length; t += 3) { const a = IDX[t + 1]; IDX[t + 1] = IDX[t + 2]; IDX[t + 2] = a; }
if (nv > 65535) throw new Error('too many vertices for uint16 indices');
const pos = new Int16Array(nv * 3), nor = new Int8Array(nv * 4), uv = new Uint16Array(nv * 2), idx = Uint16Array.from(IDX);
const psc = [0, 1, 2].map((c) => (bmx[c] - bmn[c]) / 65534);
for (let k = 0; k < nv; k++) {
  for (let c = 0; c < 3; c++) { pos[k * 3 + c] = Math.round((W[k * 3 + c] - bmn[c]) / psc[c]) - 32767; nor[k * 4 + c] = Math.round(WN[k * 3 + c] * 127); }
  for (let c = 0; c < 2; c++) uv[k * 2 + c] = Math.round(Math.min(1, Math.max(0, UV[k * 2 + c])) * 65535);
}
(async () => {
  const b = await pw.chromium.launch(), p = await b.newPage();
  const img = (f) => 'data:image/' + (f.endsWith('.png') ? 'png' : 'jpeg') + ';base64,' + fs.readFileSync(path.join(IN, 'textures', f)).toString('base64');
  const [col, mr] = await p.evaluate(async ([c, m]) => {
    const load = async (s) => { const im = new Image(); im.src = s; await im.decode(); return im; };
    const ci = await load(c), mi = await load(m);
    const cv = (n) => { const e = document.createElement('canvas'); e.width = e.height = n; return e; };
    const a = cv(1024), ax = a.getContext('2d'); ax.drawImage(ci, 0, 0, 1024, 1024);
    const o = cv(1024), ox = o.getContext('2d'); ox.drawImage(mi, 0, 0, 1024, 1024);
    const A = ax.getImageData(0, 0, 1024, 1024), O = ox.getImageData(0, 0, 1024, 1024).data;
    for (let i = 0; i < A.data.length; i += 4) { const k = 0.4 + 0.6 * O[i] / 255; A.data[i] *= k; A.data[i + 1] *= k; A.data[i + 2] *= k; }   /* occlusion, softened */
    ax.putImageData(A, 0, 0);
    const r = cv(512), rx = r.getContext('2d'); rx.drawImage(mi, 0, 0, 512, 512); const R = rx.getImageData(0, 0, 512, 512);
    for (let i = 0; i < R.data.length; i += 4) { R.data[i] = R.data[i + 1]; R.data[i + 1] = R.data[i + 2]; R.data[i + 2] = 0; R.data[i + 3] = 255; }   /* R roughness, G metal */
    rx.putImageData(R, 0, 0);
    const bytes = async (e, t, q) => { const bl = await new Promise((ok) => e.toBlob(ok, t, q)); return Array.from(new Uint8Array(await bl.arrayBuffer())); };
    return [await bytes(a, 'image/jpeg', 0.86), await bytes(r, 'image/png')];
  }, [img('Body_baseColor.jpeg'), img('Body_metallicRoughness.png')]);
  await b.close();
  const parts = [Buffer.from(pos.buffer), Buffer.from(nor.buffer), Buffer.from(uv.buffer), Buffer.from(idx.buffer), Buffer.from(col), Buffer.from(mr)];
  const names = ['pos', 'nor', 'uv', 'idx', 'col', 'mr'], meta = { v: 1, nv, ni: idx.length, pmin: bmn, psc, credit: '"Violin" by Voldepreuss (https://sketchfab.com/3d-models/violin-0162dea1b1044cd281c57af5e5fc2046), CC BY 4.0; moved, scaled, quantised and textures reduced by Violin Toolkit', at: {} };
  let off = 0; const pad = (n) => (n + 3) & ~3;
  const draft = () => Buffer.from(JSON.stringify(meta));
  for (let pass = 0; pass < 2; pass++) { let o = pad(8 + draft().length + 64); names.forEach((n, i) => { meta.at[n] = [o, parts[i].length]; o = pad(o + parts[i].length); }); off = o; }
  const js = draft(), head = pad(8 + js.length + 64), out = Buffer.alloc(off);
  out.write('VTV1', 0, 'ascii'); out.writeUInt32LE(js.length, 4); js.copy(out, 8);
  names.forEach((n, i) => parts[i].copy(out, meta.at[n][0]));
  if (meta.at.pos[0] < 8 + js.length) throw new Error('header overlaps');
  fs.writeFileSync(OUT, out);
  console.log('wrote', OUT, out.length, 'bytes; parts', names.map((n, i) => n + ' ' + parts[i].length).join(', '), '; box', bmn.map((v) => v.toFixed(1)), bmx.map((v) => v.toFixed(1)), 'det', det.toExponential(2), 'head', head);
})();
