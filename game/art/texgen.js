// Generated surface textures (no image files). Pure maths, runs in a worker.
import { noise2, fbm2, worley2, clamp, mix, sstep, rng } from './noise.js';

// height field (0..1) -> normal map + height + extra channel
function pack(S, H, X, strength, out, off) {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, l = H[y * S + (x + S - 1) % S], r = H[y * S + (x + 1) % S], u = H[((y + S - 1) % S) * S + x], d = H[((y + 1) % S) * S + x];
    const nx = (l - r) * strength, ny = (u - d) * strength, k = 1 / Math.sqrt(nx * nx + ny * ny + 1), o = off + i * 4;
    out[o] = (nx * k * 0.5 + 0.5) * 255; out[o + 1] = (ny * k * 0.5 + 0.5) * 255; out[o + 2] = clamp(H[i]) * 255; out[o + 3] = clamp(X[i]) * 255;
  }
}
// scratches and hairs drawn into a height field, wrapping at the edges
function strokes(S, H, n, len, w, amp, ang, spread, r) {
  for (let q = 0; q < n; q++) {
    let x = r() * S, y = r() * S; const a = ang + (r() - 0.5) * spread, dx = Math.cos(a), dy = Math.sin(a), L = len * (0.5 + r()), v = amp * (r() - 0.35); let cv = (r() - 0.5) * 0.02, aa = a;
    for (let s = 0; s < L; s++) { aa += cv; x += Math.cos(aa); y += Math.sin(aa); const f = Math.sin(Math.PI * s / L); for (let k = -w; k <= w; k++) { const px = ((Math.round(x - dy * k) % S) + S) % S, py = ((Math.round(y + dx * k) % S) + S) % S; H[py * S + px] += v * f * (1 - Math.abs(k) / (w + 1)); } }
  }
}
// ---- creature surfaces: normal.xy, height, gloss change ----
export const DETAIL_SIZE = 256, DETAIL_LAYERS = 10;
export function detail() {
  const S = DETAIL_SIZE, out = new Uint8Array(S * S * 4 * DETAIL_LAYERS), r = rng(5);
  const each = f => { const H = new Float32Array(S * S), X = new Float32Array(S * S); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const q = f(x / S, y / S); H[y * S + x] = q[0]; X[y * S + x] = q[1]; } return [H, X]; };
  const put = (i, [H, X], st) => pack(S, H, X, st, out, i * S * S * 4);
  put(0, each((u, v) => [0.5 + (fbm2(u * 8, v * 8, 3, 8) - 0.5) * 0.2, 0.5]), 2);
  // skin: pores inside a fine net of lines
  put(1, each((u, v) => { const w = worley2(u * 34, v * 34, 34), n = fbm2(u * 6, v * 6, 4, 6), p = worley2(u * 15 + 3, v * 15, 15); const line = sstep(0, 0.16, w[1] - w[0]); return [0.35 + line * 0.35 + n * 0.3 - sstep(0.2, 0.05, p[0]) * 0.25, 0.4 + n * 0.3]; }), 2.2);
  // cloth: woven threads
  put(2, each((u, v) => { const N = 32, a = u * N, b = v * N, ov = (Math.floor(a) + Math.floor(b)) % 2, fa = a % 1, fb = b % 1, t = ov ? Math.sin(fa * Math.PI) * (0.75 + 0.25 * Math.sin(fb * Math.PI)) : Math.sin(fb * Math.PI) * (0.75 + 0.25 * Math.sin(fa * Math.PI)); return [t * 0.6 + fbm2(u * 16, v * 16, 3, 16) * 0.4, 0.5]; }), 2.4);
  // leather: soft wrinkled cells
  { const q = each((u, v) => { const wx = fbm2(u * 5, v * 5, 3, 5) * 0.5, w = worley2(u * 18 + wx, v * 18 + wx, 18), n = fbm2(u * 4, v * 4, 4, 4); return [sstep(0, 0.32, w[1] - w[0]) * 0.55 + n * 0.45, 0.35 + n * 0.5]; }); strokes(S, q[0], 60, 60, 1, -0.3, 0, 7, r); put(3, q, 2.6); }
  // scales: overlapping rows with a ridge and dark gaps
  put(4, each((u, v) => {
    const N = 10; let best = 0, g = 0;
    for (let row = -1; row <= 1; row++) { const yy = v * N, ry = Math.floor(yy) + row, off = ((ry % 2) + 2) % 2 * 0.5, cx = Math.round(u * N - off) + off, dx = (u * N - cx), dy = (yy - ry - 0.25) / 1.05, d = Math.hypot(dx * 1.75, dy); if (d < 1) { const h = (1 - d * d) * 0.45 + (0.55 - 0.42 * dy) * 0.55 - Math.abs(dx) * 0.12; if (h > best) { best = h; g = sstep(1, 0.72, d); } } }
    return [clamp(best * (0.4 + 0.6 * g) + fbm2(u * 32, v * 32, 2, 32) * 0.08), 0.3 + g * 0.45];
  }), 5);
  // fur: combed hairs
  { const q = each((u, v) => [0.45 + (fbm2(u * 24, v * 4, 3, 4) - 0.5) * 0.5, 0.4]); strokes(S, q[0], 2600, 46, 1, 0.34, Math.PI / 2, 0.5, r); put(5, q, 2.4); }
  // stone: rough grain, chips and cracks
  { const q = each((u, v) => { const a = fbm2(u * 6, v * 6, 5, 6), w = worley2(u * 5 + a, v * 5 + a, 5), c = 1 - sstep(0.0, 0.045, Math.abs(fbm2(u * 4 + 9, v * 4, 4, 4) - 0.5)); return [a * 0.6 + w[0] * 0.35 - c * 0.3 + noise2(u * 90, v * 90, 90) * 0.12, 0.3 + a * 0.4]; }); put(6, q, 5); }
  // metal: hammered, scratched
  { const q = each((u, v) => { const w = worley2(u * 9, v * 9, 9), n = fbm2(u * 7, v * 7, 5, 7); return [0.6 + w[0] * 0.18 + n * 0.12, clamp(0.15 + sstep(0.45, 0.7, n) * 0.8)]; }); strokes(S, q[0], 160, 70, 0, -0.18, 0.4, 3, r); put(7, q, 2); }
  // wood: long grain
  put(8, each((u, v) => { const n = fbm2(u * 4, v * 2, 3, 2), g = Math.sin((u * 14 + n * 3.2) * Math.PI * 2) * 0.5 + 0.5; return [g * 0.45 + fbm2(u * 60, v * 5, 3, 5) * 0.55, 0.35]; }), 3);
  // horn: rings and fine grooves
  put(9, each((u, v) => [0.5 + 0.25 * Math.sin(v * Math.PI * 2 * 7 + fbm2(u * 4, v * 4, 3, 4) * 5) + (fbm2(u * 40, v * 5, 3, 5) - 0.5) * 0.5, 0.6]), 2.6);
  return out;
}

// ---- ground surfaces: colour + height, and normal + rough + shade ----
export const GROUND_SIZE = 512, GROUND = ['grass', 'forest', 'dirt', 'rock', 'snow', 'mud', 'sand', 'bark'];
export function ground(i) {
  const S = GROUND_SIZE, A = new Uint8Array(S * S * 4), N = new Uint8Array(S * S * 4), H = new Float32Array(S * S), X = new Float32Array(S * S), C = new Float32Array(S * S * 3), r = rng(31 + i * 17);
  const kind = GROUND[i], lerp3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
  const set = (k, h, rough, c) => { H[k] = h; X[k] = rough; C[k * 3] = c[0]; C[k * 3 + 1] = c[1]; C[k * 3 + 2] = c[2]; };
  // blades, leaves and needles stamped on top of the base
  const stamp = (n, len, wid, pal, hAdd, curve = 0.03) => {
    for (let q = 0; q < n; q++) {
      let x = r() * S, y = r() * S, a = r() * 7; const L = len * (0.5 + r() * 0.9), c = pal[Math.floor(r() * pal.length)], sh = 0.75 + r() * 0.5, cv = (r() - 0.5) * curve, h0 = hAdd * (0.4 + r() * 0.6);
      for (let s = 0; s < L; s++) {
        const t = s / L, w = wid * Math.sin(Math.PI * (0.12 + t * 0.88)); a += cv; x += Math.cos(a); y += Math.sin(a);
        for (let k = -Math.ceil(w); k <= Math.ceil(w); k++) { if (Math.abs(k) > w + 0.5) continue; const px = ((Math.round(x - Math.sin(a) * k) % S) + S) % S, py = ((Math.round(y + Math.cos(a) * k) % S) + S) % S, i = py * S + px, e = 1 - Math.abs(k) / (w + 1), h = h0 * (0.5 + 0.5 * e) + 0.35; if (h > H[i] - 0.06) { H[i] = Math.max(H[i], h); const g = sh * (0.72 + 0.4 * e) * (0.8 + 0.3 * t); C[i * 3] = c[0] * g; C[i * 3 + 1] = c[1] * g; C[i * 3 + 2] = c[2] * g; } }
      }
    }
  };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, k = y * S + x, n = fbm2(u * 6, v * 6, 5, 6), f = fbm2(u * 40, v * 40, 3, 40);
    if (kind === 'grass') set(k, 0.12 + n * 0.25, 0.92, lerp3([46, 52, 24], [74, 82, 36], n * 0.7 + f * 0.3));
    else if (kind === 'forest') set(k, 0.15 + n * 0.3, 0.95, lerp3([48, 36, 24], [84, 66, 42], n * 0.6 + f * 0.4));
    else if (kind === 'dirt') { const w = worley2(u * 16, v * 16, 16), st = sstep(0.36, 0.2, w[0]) * (w[2] > 0.45 ? 1 : 0); set(k, 0.25 + n * 0.3 + f * 0.12 + st * 0.35, 0.93 - st * 0.12, lerp3(lerp3([96, 74, 50], [138, 111, 78], n * 0.7 + f * 0.4), lerp3([112, 104, 94], [150, 142, 130], w[2]), st)); }
    else if (kind === 'rock') { const wx = fbm2(u * 4 + 3, v * 4, 4, 4), st = fbm2(u * 3 + wx * 0.6, v * 14 + wx * 2, 5, 1 * 14) , w = worley2(u * 6 + wx * 1.2, v * 6 + wx * 1.2, 6), cr = 1 - sstep(0, 0.07, w[1] - w[0]), cc = 1 - sstep(0, 0.03, Math.abs(fbm2(u * 5 + 4, v * 5 + 8, 4, 5) - 0.5)); const h = clamp(n * 0.45 + st * 0.3 + w[0] * 0.3 + f * 0.1 - cr * 0.22 - cc * 0.12); const li = sstep(0.56, 0.7, fbm2(u * 9 + 2, v * 9 + 5, 4, 9)); set(k, h, 0.86, lerp3(lerp3([82, 79, 75], [158, 152, 142], h * 0.9 + f * 0.25), [132, 134, 98], li * 0.45)); }
    else if (kind === 'snow') set(k, 0.4 + n * 0.35 + f * 0.05, 0.55 + f * 0.25, lerp3([214, 224, 238], [250, 252, 255], n * 0.6 + f * 0.4));
    else if (kind === 'mud') { const wet = sstep(0.5, 0.38, n); set(k, wet ? mix(0.2 + n * 0.5 + f * 0.1, 0.36, wet) : 0.2 + n * 0.5 + f * 0.1, mix(0.8, 0.14, wet), lerp3(lerp3([58, 46, 31], [92, 76, 52], n + f * 0.2), [38, 34, 24], wet * 0.8)); }
    else if (kind === 'sand') { const rp = Math.sin((v * 13 + fbm2(u * 4, v * 4, 3, 4) * 2.2) * Math.PI * 2) * 0.5 + 0.5; set(k, 0.3 + rp * 0.25 + n * 0.25 + f * 0.05, 0.9, lerp3([176, 152, 112], [216, 196, 154], n * 0.5 + f * 0.35 + rp * 0.2)); }
    else { const wx = fbm2(u * 5, v * 3, 3, 1) , g = worley2(u * 11 + fbm2(u * 6, v * 6, 3, 6) * 0.8, v * 3 + wx * 0.0, 33), rg = 1 - Math.abs(fbm2(u * 16, v * 4, 4, 4) * 2 - 1); const h = clamp(sstep(0, 0.35, g[1] - g[0]) * 0.5 + rg * 0.35 + f * 0.15); set(k, h, 0.92, lerp3([48, 37, 28], [132, 110, 88], h * 0.9 + n * 0.15)); }
  }
  if (kind === 'grass') { stamp(5200, 34, 1.5, [[78, 104, 36], [92, 116, 42], [66, 92, 32], [112, 126, 54], [128, 126, 66]], 0.55); }
  if (kind === 'forest') { stamp(900, 26, 5, [[122, 84, 40], [98, 66, 34], [140, 104, 52], [84, 74, 36]], 0.5, 0.05); stamp(1500, 40, 0.8, [[110, 84, 52], [70, 52, 34], [86, 98, 44]], 0.5); }
  if (kind === 'mud') stamp(260, 22, 1, [[88, 82, 46], [66, 72, 36]], 0.3);
  const lin = S, box = new Float32Array(S * S);
  // soft shading in the hollows
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let s = 0; for (const [a, b] of [[-5, 0], [5, 0], [0, -5], [0, 5], [-3, -3], [3, 3], [-3, 3], [3, -3]]) s += H[((y + b + S) % S) * S + (x + a + S) % S]; box[y * S + x] = s / 8; }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = y * S + x, o = k * 4, l = H[y * S + (x + S - 1) % S], rr = H[y * S + (x + 1) % S], up = H[((y + S - 1) % S) * S + x], d = H[((y + 1) % S) * S + x], st = { snow: 2, sand: 2.4, mud: 3 }[kind] ?? 4.5;
    const nx = (l - rr) * st, ny = (up - d) * st, q = 1 / Math.sqrt(nx * nx + ny * ny + 1), ao = clamp(1 - Math.max(0, box[k] - H[k]) * 3, 0.25, 1);
    for (let c = 0; c < 3; c++) A[o + c] = clamp(C[k * 3 + c] * (0.55 + 0.45 * ao), 0, 255);
    A[o + 3] = clamp(H[k]) * 255; N[o] = (nx * q * 0.5 + 0.5) * 255; N[o + 1] = (ny * q * 0.5 + 0.5) * 255; N[o + 2] = clamp(X[k]) * 255; N[o + 3] = ao * 255;
  }
  return { A, N };
}
