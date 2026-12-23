// The sculpting engine. A creature is described as soft overlapping volumes (muscles,
// bones, cloth, armour) attached to a skeleton. This turns them into one smooth skinned
// surface: it samples the volume field, pulls a mesh out of it (surface nets), snaps every
// vertex onto the true surface, and works out normals, soft shadows in the creases (AO),
// colours and bone weights. Pure maths (no three.js), so it runs in background workers.
import { clamp, noise3 } from './noise.js';

export const hex = c => [(c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255];
// surface kinds: index into the detail texture (see textures.js)
export const L = { smooth: 0, skin: 1, cloth: 2, leather: 3, scales: 4, fur: 5, stone: 6, metal: 7, wood: 8, horn: 9 };
// a material: colour + surface kind + how shiny. s = detail tiles per metre, b = relief strength
export const mat = (c, layer = 'smooth', o = {}) => ({ c: hex(c), l: L[layer], r: o.r ?? 0.7, m: o.m ?? 0, e: o.e ?? 0, s: o.s ?? 4, b: o.b ?? 1, t: o.t ?? 0 });

// rotation matrix from euler XYZ (same order as three.js)
function rot3([x, y, z]) {
  const a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), e = Math.cos(z), f = Math.sin(z);
  return [c * e, -c * f, d, a * f + b * e * d, a * e - b * f * d, -b * c, b * f - a * e * d, b * e + a * f * d, a * c];
}

export class Sculpt {
  constructor(o = {}) { this.bones = []; this.bi = {}; this.parts = []; this.cards = []; this.furs = []; this.sheets = []; this.soft = o.soft ?? 0.07; this.aoR = o.aoR ?? 0.16; }
  bone(name, parent, p) { this.bi[name] = this.bones.length; this.bones.push({ name, parent: parent ? this.bi[parent] : -1, p }); return p; }
  pos(name) { return this.bones[this.bi[name]].p; }
  // a part is one continuous skin; different parts keep a hard edge between them
  part(res, o = {}) { this.cur = { res, prims: [], k: o.k ?? 0.03, cs: o.cs ?? 0.012, disp: o.disp, amp: o.amp ?? 0, paint: o.paint, name: o.name, ao: o.ao ?? true }; this.parts.push(this.cur); return this; }
  add(p) { p.bone = this.bi[p.bone]; if (p.bone === undefined) throw new Error('unknown bone'); p.k = p.k ?? this.cur.k; this.cur.prims.push(p); return this; }
  // limb-like volume from a to b
  cone(bone, a, b, r0, r1, m, o = {}) {
    const s = o.s ?? null, A = a, B = s ? [a[0] + (b[0] - a[0]) / s[0], a[1] + (b[1] - a[1]) / s[1], a[2] + (b[2] - a[2]) / s[2]] : b;
    const d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], l2 = Math.max(1e-9, d[0] * d[0] + d[1] * d[1] + d[2] * d[2]);
    if (Math.abs(r0 - r1) > Math.sqrt(l2) * 0.98) r1 = r0 - Math.sign(r0 - r1) * Math.sqrt(l2) * 0.98;
    return this.add({ t: 0, bone, a: A, d, l2, r0, r1, rr: r0 - r1, a2: l2 - (r0 - r1) * (r0 - r1), s, ms: s ? Math.min(...s) : 1, m, ...o, s });
  }
  // egg-like volume
  ell(bone, c, r, m, o = {}) { return this.add({ t: 1, bone, a: c, r, R: o.rot ? rot3(o.rot) : null, m, ...o }); }
  ball(bone, c, r, m, o) { return this.ell(bone, c, [r, r, r], m, o); }
  box(bone, c, h, round, m, o = {}) { return this.add({ t: 2, bone, a: c, h, rd: round, R: o.rot ? rot3(o.rot) : null, m, ...o }); }
  // ring (belts, rims): axis Y before rotation; rx, rz radii, tube th x tv
  ring(bone, c, rx, rz, th, tv, m, o = {}) { return this.add({ t: 3, bone, a: c, rx, rz, th, tv, R: o.rot ? rot3(o.rot) : null, m, ...o }); }
  // smooth path of cones through points with radii
  tube(bone, pts, rs, m, o = {}) { for (let i = 0; i < pts.length - 1; i++) this.cone(Array.isArray(bone) ? bone[Math.min(i, bone.length - 1)] : bone, pts[i], pts[i + 1], rs[i], rs[i + 1], m, o); return this; }
  // hair strip along a curve: alpha-textured ribbon. bones: name or one per point
  card(bone, pts, w0, w1, c0, c1, o = {}) { this.cards.push({ bone, pts, w0, w1, c0: hex(c0), c1: hex(c1), n: o.n, tile: o.tile ?? 0 }); return this; }
  // cloth / membrane sheet: f(u, v) -> [x, y, z]; bones(u, v) -> [[name, weight], ...]
  sheet(nu, nv, f, bones, m, o = {}) { this.sheets.push({ nu, nv, f, bones, m, closed: o.closed, paint: o.paint, thick: o.thick ?? 0 }); return this; }
  // fur tufts scattered over a part
  fur(o) { this.furs.push({ part: this.parts.length - 1, ...o }); return this; }
}

// ---------- distance to one volume ----------
function dist(p, x, y, z) {
  let X = x - p.a[0], Y = y - p.a[1], Z = z - p.a[2];
  if (p.t === 0) {
    const s = p.s; if (s) { X /= s[0]; Y /= s[1]; Z /= s[2]; }
    const d = p.d, l2 = p.l2, yy = X * d[0] + Y * d[1] + Z * d[2], zz = yy - l2;
    const qx = X * l2 - d[0] * yy, qy = Y * l2 - d[1] * yy, qz = Z * l2 - d[2] * yy, x2 = qx * qx + qy * qy + qz * qz;
    const y2 = yy * yy * l2, z2 = zz * zz * l2, k = (p.rr > 0 ? 1 : p.rr < 0 ? -1 : 0) * p.rr * p.rr * x2;
    let r;
    if ((zz > 0 ? 1 : -1) * p.a2 * z2 > k) r = Math.sqrt(x2 + z2) / l2 - p.r1;
    else if ((yy > 0 ? 1 : -1) * p.a2 * y2 < k) r = Math.sqrt(x2 + y2) / l2 - p.r0;
    else r = (Math.sqrt(x2 * p.a2 / l2) + yy * p.rr) / l2 - p.r0;
    return r * p.ms;
  }
  if (p.R) { const R = p.R, a = R[0] * X + R[3] * Y + R[6] * Z, b = R[1] * X + R[4] * Y + R[7] * Z, c = R[2] * X + R[5] * Y + R[8] * Z; X = a; Y = b; Z = c; }
  if (p.t === 1) {
    const r = p.r, a = X / r[0], b = Y / r[1], c = Z / r[2], k0 = Math.sqrt(a * a + b * b + c * c);
    if (k0 < 1e-6) return -Math.min(r[0], r[1], r[2]);
    const e = a / r[0], f = b / r[1], g = c / r[2];
    return k0 * (k0 - 1) / Math.sqrt(e * e + f * f + g * g);
  }
  if (p.t === 2) {
    const a = Math.abs(X) - p.h[0] + p.rd, b = Math.abs(Y) - p.h[1] + p.rd, c = Math.abs(Z) - p.h[2] + p.rd;
    return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - p.rd;
  }
  const q = Math.hypot(X / p.rx, Z / p.rz) || 1e-6, m = Math.min(p.rx, p.rz), dr = (q - 1) * (m + (Math.max(p.rx, p.rz) - m) * 0.5) / p.th, dy = Y / p.tv, k = Math.hypot(dr, dy);
  return (k - 1) * Math.min(p.th, p.tv);
}
// field of a list of volumes, blended softly
function field(list, x, y, z) {
  let f = 1e9;
  for (let i = 0; i < list.length; i++) {
    const p = list[i], d = dist(p, x, y, z), k = p.k;
    if (p.sub) { const g = -d, h = k - Math.abs(f - g); f = Math.max(f, g) + (h > 0 ? h * h / (4 * k) : 0); }
    else { const h = k - Math.abs(f - d); f = (f < d ? f : d) - (h > 0 && f < 1e8 ? h * h / (4 * k) : 0); }
  }
  return f;
}
function bounds(prims) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const p of prims) {
    if (p.sub) continue;
    const e = p.t === 0 ? 0 : p.t === 1 ? Math.max(...p.r) : p.t === 2 ? Math.hypot(...p.h) : Math.max(p.rx, p.rz) + p.th;
    for (let i = 0; i < 3; i++) {
      if (p.t === 0) { const s = p.s ? p.s[i] : 1, a = p.a[i], b = p.a[i] + p.d[i] * s; lo[i] = Math.min(lo[i], a - p.r0 * s, b - p.r1 * s); hi[i] = Math.max(hi[i], a + p.r0 * s, b + p.r1 * s); }
      else { lo[i] = Math.min(lo[i], p.a[i] - e); hi[i] = Math.max(hi[i], p.a[i] + e); }
    }
  }
  return [lo, hi];
}

const B = 8;
function meshPart(part, S, allPrims, out) {
  const { res, prims, disp } = part, [lo, hi] = bounds(prims);
  const pad = res * 2 + part.amp, o = lo.map(v => v - pad), nb = hi.map((v, i) => Math.ceil((v + pad - o[i]) / res / B));
  const R = B * res * 0.5 * Math.sqrt(3), blocks = new Map(), key = (i, j, k) => i + nb[0] * (j + nb[1] * k);
  const near = (list, cx, cy, cz, rad) => {
    const ds = list.map(p => dist(p, cx, cy, cz)); let m = 1e9; list.forEach((p, i) => { if (!p.sub && ds[i] < m) m = ds[i]; });
    return list.filter((p, i) => (p.sub ? ds[i] < rad * 1.3 + p.k : ds[i] < m + rad * 2.4 + p.k));
  };
  const V0 = out.pos.length / 3, n1 = B + 1, vals = new Float32Array(n1 * n1 * n1);
  const F = (list, x, y, z) => field(list, x, y, z) + (disp ? disp(x, y, z) : 0);
  const crossing = [];
  for (let bk = 0; bk < nb[2]; bk++) for (let bj = 0; bj < nb[1]; bj++) for (let bi = 0; bi < nb[0]; bi++) {
    const x0 = o[0] + bi * B * res, y0 = o[1] + bj * B * res, z0 = o[2] + bk * B * res, h = B * res / 2;
    const list = near(prims, x0 + h, y0 + h, z0 + h, R);
    if (Math.abs(field(list, x0 + h, y0 + h, z0 + h)) > R * 1.5 + part.amp) continue;
    let neg = false, posi = false, q = 0;
    for (let k = 0; k < n1; k++) for (let j = 0; j < n1; j++) for (let i = 0; i < n1; i++) { const v = F(list, x0 + i * res, y0 + j * res, z0 + k * res); vals[q++] = v; if (v < 0) neg = true; else posi = true; }
    if (!neg || !posi) continue;
    const cells = new Int32Array(B * B * B).fill(-1), blk = { list, cells }; blocks.set(key(bi, bj, bk), blk);
    const at = (i, j, k) => vals[i + n1 * (j + n1 * k)];
    for (let k = 0; k < B; k++) for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) {
      let mask = 0, sx = 0, sy = 0, sz = 0, c = 0;
      const g = [at(i, j, k), at(i + 1, j, k), at(i, j + 1, k), at(i + 1, j + 1, k), at(i, j, k + 1), at(i + 1, j, k + 1), at(i, j + 1, k + 1), at(i + 1, j + 1, k + 1)];
      for (let a = 0; a < 8; a++) if (g[a] < 0) mask |= 1 << a;
      if (mask === 0 || mask === 255) continue;
      for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) { const e = a | b; if ((g[a] < 0) !== (g[e] < 0)) { const t = g[a] / (g[a] - g[e]); sx += (a & 1) + (b === 1 ? t : 0); sy += (a >> 1 & 1) + (b === 2 ? t : 0); sz += (a >> 2 & 1) + (b === 4 ? t : 0); c++; } }
      cells[i + B * (j + B * k)] = out.pos.length / 3;
      out.pos.push(x0 + (i + sx / c) * res, y0 + (j + sy / c) * res, z0 + (k + sz / c) * res); out.blk.push(blk);
      // edges that start at this corner make faces
      const I = bi * B + i, J = bj * B + j, K = bk * B + k;
      for (let ax = 0; ax < 3; ax++) { const e = 1 << ax; if ((g[0] < 0) !== (g[e] < 0)) crossing.push(I, J, K, ax, g[0] < 0 ? 1 : 0); }
    }
  }
  const cell = (i, j, k) => { if (i < 0 || j < 0 || k < 0) return -1; const b = blocks.get(key(i >> 3, j >> 3, k >> 3)); return b ? b.cells[(i & 7) + B * ((j & 7) + B * (k & 7))] : -1; };
  for (let q = 0; q < crossing.length; q += 5) {
    const [i, j, k, ax, inside] = [crossing[q], crossing[q + 1], crossing[q + 2], crossing[q + 3], crossing[q + 4]];
    const u = [0, 0, 0], v = [0, 0, 0]; u[(ax + 1) % 3] = 1; v[(ax + 2) % 3] = 1;
    const a = cell(i, j, k), b = cell(i - u[0], j - u[1], k - u[2]), c = cell(i - u[0] - v[0], j - u[1] - v[1], k - u[2] - v[2]), d = cell(i - v[0], j - v[1], k - v[2]);
    if (a < 0 || b < 0 || c < 0 || d < 0) continue;
    if (inside) out.idx.push(a, b, c, a, c, d); else out.idx.push(a, c, b, a, d, c);
  }
  // snap to the surface, then normal, creases, colour, weights
  const V1 = out.pos.length / 3, e = res * 0.6, col = [0, 0, 0], aoLists = new Map(), aoR = S.aoR;
  for (let v = V0; v < V1; v++) {
    const bl = out.blk[v].list; let x = out.pos[v * 3], y = out.pos[v * 3 + 1], z = out.pos[v * 3 + 2], nx, ny, nz;
    for (let it = 0; it < 2; it++) {
      const a = F(bl, x + e, y - e, z - e), b = F(bl, x - e, y - e, z + e), c = F(bl, x - e, y + e, z - e), d = F(bl, x + e, y + e, z + e);
      nx = a - b - c + d; ny = -a - b + c + d; nz = -a + b - c + d;
      const l = Math.hypot(nx, ny, nz) || 1, f = clamp((a + b + c + d) / 4 / Math.max(0.35, l / (4 * e)), -res * 0.7, res * 0.7);
      nx /= l; ny /= l; nz /= l;
      if (it === 0) { x -= nx * f; y -= ny * f; z -= nz * f; }
    }
    out.pos[v * 3] = x; out.pos[v * 3 + 1] = y; out.pos[v * 3 + 2] = z; out.nor.push(nx, ny, nz);
    let ao = 1;
    if (part.ao) {
      const G = aoR * 2, kk = Math.floor(x / G) + 512 + 1024 * (Math.floor(y / G) + 512 + 1024 * (Math.floor(z / G) + 512)); let al = aoLists.get(kk);
      if (!al) { const cx = (Math.floor(x / G) + 0.5) * G, cy = (Math.floor(y / G) + 0.5) * G, cz = (Math.floor(z / G) + 0.5) * G; al = allPrims.filter(p => !p.sub && dist(p, cx, cy, cz) < G * 0.87 + aoR * 1.1); aoLists.set(kk, al); }
      let occ = 0, w = 0.5;
      for (const h of [0.12, 0.3, 0.6, 1]) { const D = h * aoR; let m = 1e9; for (let i = 0; i < al.length; i++) { const d = dist(al[i], x + nx * D, y + ny * D, z + nz * D); if (d < m) m = d; } occ += w * clamp((D - m) / D); w *= 0.75; }
      ao = clamp(1 - occ * 0.72, 0.12, 1);
    }
    // colour + weights from the volumes nearest to this point
    let m = 1e9; const ds = []; for (let i = 0; i < bl.length; i++) { const d = bl[i].sub ? 1e9 : dist(bl[i], x, y, z); ds.push(d); if (d < m) m = d; }
    const W = {}; let mw = 0, mt = null, cw = 0; col[0] = col[1] = col[2] = 0;
    for (let i = 0; i < bl.length; i++) {
      const p = bl[i]; if (p.sub) continue; const g = ds[i] - m;
      const so = p.soft ?? S.soft; if (g < so) { const w = (1 - g / so) ** 2; W[p.bone] = Math.max(W[p.bone] ?? 0, w); }
      const cs = p.cs ?? part.cs; if (g < cs) { const w = (1 - g / cs) ** 2; cw += w; for (let c = 0; c < 3; c++) col[c] += p.m.c[c] * w; if (w > mw) { mw = w; mt = p.m; } }
    }
    // hollows cut by a subtracting volume can carry their own colour (mouths, nostrils)
    for (const p of bl) if (p.sub && p.m) { const d = Math.abs(dist(p, x, y, z)); if (d < res * 1.5) { mt = p.m; col[0] = p.m.c[0]; col[1] = p.m.c[1]; col[2] = p.m.c[2]; cw = 1; } }
    const px = { c: [col[0] / cw, col[1] / cw, col[2] / cw], l: mt.l, r: mt.r, m: mt.m, e: mt.e, s: mt.s, b: mt.b, t: mt.t, ao };
    part.paint?.(px, x, y, z, nx, ny, nz);
    pushMat(out, px); pushW(out, Object.entries(W).map(([b, w]) => [+b, w]));
  }
}
function pushMat(out, p) {
  out.col.push(clamp(p.c[0]) * 255, clamp(p.c[1]) * 255, clamp(p.c[2]) * 255, clamp(p.ao) * 255);
  out.m0.push(p.l, clamp(p.r) * 255, clamp(p.m) * 255, clamp(p.e) * 255);
  out.m1.push(clamp(p.s * 4, 0, 255), clamp(p.b * 60, 0, 255), clamp(p.t) * 255, 0);
}
function pushW(out, w) {
  w.sort((a, b) => b[1] - a[1]); w.length = Math.min(4, w.length); let s = 0; for (const q of w) s += q[1];
  for (let i = 0; i < 4; i++) { out.si.push(w[i]?.[0] ?? 0); out.sw.push(w[i] ? w[i][1] / s : i ? 0 : 1); }
}

// build everything: returns typed arrays ready to become geometries
export function build(S, lod = 1) {
  if (lod > 1) { for (const p of S.parts) { p.res *= lod; p.prims = p.prims.filter(q => !q.fine); } for (const s of S.sheets) { s.nu = Math.max(4, Math.round(s.nu / lod)); s.nv = Math.max(3, Math.round(s.nv / lod)); } S.cards = S.cards.filter((c, i) => i % Math.round(lod) === 0).map(c => ({ ...c, w0: c.w0 * (1 + (lod - 1) * 0.6), w1: c.w1 * (1 + (lod - 1) * 0.6) })); for (const f of S.furs) { f.n = Math.round(f.n / lod); f.w *= 1 + (lod - 1) * 0.5; } }
  const out = { pos: [], nor: [], col: [], m0: [], m1: [], si: [], sw: [], idx: [], blk: [] };
  const all = S.parts.filter(p => p.ao !== 'none').flatMap(p => p.prims), ranges = [];
  for (const p of S.parts) { const i0 = out.idx.length; meshPart(p, S, all, out); ranges.push([i0, out.idx.length]); }
  // cloth and wing sheets
  for (const s of S.sheets) for (const side of s.thick ? [1, -1] : [1]) {
    const v0 = out.pos.length / 3, { nu, nv, f } = s, e = 1e-3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, p = f(u, v), a = f(u + e, v), b = f(u - e, v), c = f(u, v + e), d = f(u, v - e);
      const ux = a[0] - b[0], uy = a[1] - b[1], uz = a[2] - b[2], vx = c[0] - d[0], vy = c[1] - d[1], vz = c[2] - d[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l * side; ny /= l * side; nz /= l * side; if (s.thick) { const q = s.thick / 2; p[0] += nx * q; p[1] += ny * q; p[2] += nz * q; }
      out.pos.push(...p); out.nor.push(nx, ny, nz);
      let ao = 1, D = S.aoR * 0.5, m = 1e9; for (const q of all) if (!q.sub) m = Math.min(m, dist(q, p[0] + nx * D, p[1] + ny * D, p[2] + nz * D)); ao = clamp(0.45 + 0.55 * clamp(m / D), 0.3, 1);
      const px = { ...s.m, c: [...s.m.c], ao }; s.paint?.(px, u, v, p); pushMat(out, px);
      pushW(out, s.bones(u, v).map(([n, w]) => [S.bi[n], w]));
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = v0 + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; if (side > 0) out.idx.push(a, b, d, a, d, c); else out.idx.push(a, d, b, a, c, d); }
  }
  // hair: ribbons and scattered tufts
  const h = { pos: [], nor: [], col: [], uv: [], si: [], sw: [], idx: [] };
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const ribbon = (pts, w0, w1, c0, c1, nrm, weights, tile, seg) => {
    const v0 = h.pos.length / 3, n = pts.length;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], N = nrm;
      let sx = d[1] * N[2] - d[2] * N[1], sy = d[2] * N[0] - d[0] * N[2], sz = d[0] * N[1] - d[1] * N[0]; const l = Math.hypot(sx, sy, sz) || 1, w = (w0 + (w1 - w0) * t) / 2 / l; sx *= w; sy *= w; sz *= w;
      for (const k of [-1, 1]) { h.pos.push(pts[i][0] + sx * k, pts[i][1] + sy * k, pts[i][2] + sz * k); h.nor.push(...N); h.uv.push((tile + (k + 1) / 2 * 0.98 + 0.01) / 4, 1 - t); for (let c = 0; c < 3; c++) h.col.push(clamp(c0[c] + (c1[c] - c0[c]) * t) * 255); h.col.push(clamp(0.45 + t * 0.7) * 255); const W = weights(i); for (let q = 0; q < 4; q++) { h.si.push(W[q]?.[0] ?? 0); h.sw.push(W[q]?.[1] ?? 0); } }
      if (i) { const q = v0 + i * 2; h.idx.push(q - 2, q - 1, q + 1, q - 2, q + 1, q); }
    }
  };
  for (const c of S.cards) { const bs = Array.isArray(c.bone) ? c.bone.map(b => S.bi[b]) : null, b0 = S.bi[Array.isArray(c.bone) ? c.bone[0] : c.bone]; ribbon(c.pts, c.w0, c.w1, c.c0, c.c1, c.n ?? [0, 0, 1], i => [[bs ? bs[Math.min(i, bs.length - 1)] : b0, 1]], c.tile); }
  for (const f of S.furs) {
    const [i0, i1] = ranges[f.part], nt = (i1 - i0) / 3, c0 = hex(f.c0), c1 = hex(f.c1), P = out.pos, N = out.nor;
    for (let q = 0; q < f.n; q++) {
      const t = i0 + 3 * Math.floor(rnd() * nt), v = out.idx[t], x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2], n = [N[v * 3], N[v * 3 + 1], N[v * 3 + 2]];
      const g = f.where ? f.where(x, y, z, n) : 1; if (rnd() > g) continue;
      const len = f.len * (0.6 + rnd() * 0.8) * (f.lenAt ? f.lenAt(x, y, z) : 1), dir = f.dir ? f.dir(x, y, z, n) : [0, -1, 0], lift = f.lift ?? 0.35, jt = () => (rnd() - 0.5) * 0.5;
      const dn = dir[0] * n[0] + dir[1] * n[1] + dir[2] * n[2], T = [dir[0] - n[0] * dn + jt(), dir[1] - n[1] * dn + jt(), dir[2] - n[2] * dn + jt()], tl = Math.hypot(...T) || 1;
      const p = k => { const s = k * len, u = lift * s * (1 - 0.45 * k); return [x + T[0] / tl * s + n[0] * u - n[0] * len * 0.04, y + T[1] / tl * s + n[1] * u - k * k * len * 0.12, z + T[2] / tl * s + n[2] * u - n[2] * len * 0.04]; };
      const sh = 0.75 + rnd() * 0.5, own = f.tint ? f.tint(x, y, z) : null, a = own ? own.map(k => k * 0.62) : c0, b = own ?? c1, W = [0, 1, 2, 3].map(k => [out.si[v * 4 + k], out.sw[v * 4 + k]]);
      ribbon([p(0), p(0.5), p(1)], f.w, f.w * 0.7, a.map(k => k * sh), b.map(k => k * sh), n, () => W, Math.floor(rnd() * 4));
    }
  }
  const T = (A, C) => new C(A);
  return {
    bones: S.bones, info: S.info,
    body: { position: T(out.pos, Float32Array), normal: T(out.nor, Float32Array), color: T(out.col, Uint8Array), aM0: T(out.m0, Uint8Array), aM1: T(out.m1, Uint8Array), skinIndex: T(out.si, Uint16Array), skinWeight: T(out.sw, Float32Array), index: T(out.idx, Uint32Array) },
    hair: h.pos.length ? { position: T(h.pos, Float32Array), normal: T(h.nor, Float32Array), color: T(h.col, Uint8Array), uv: T(h.uv, Float32Array), skinIndex: T(h.si, Uint16Array), skinWeight: T(h.sw, Float32Array), index: T(h.idx, Uint32Array) } : null,
  };
}
export { noise3 };
