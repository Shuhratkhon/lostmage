// Pure maths: value noise, fbm, ridged noise. No three.js here, so workers can use it too.
const P = new Uint8Array(512);
{ const p = [...Array(256).keys()]; let s = 7; for (let i = 255; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) P[i] = p[i & 255]; }
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
// seeded random numbers: same art every visit
export const rng = seed => { let s = seed % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

export function noise2(x, y, per = 0) {
  let xi = Math.floor(x), yi = Math.floor(y); const xf = x - xi, yf = y - yi;
  let x1 = xi + 1, y1 = yi + 1;
  if (per) { xi = ((xi % per) + per) % per; yi = ((yi % per) + per) % per; x1 = ((x1 % per) + per) % per; y1 = ((y1 % per) + per) % per; }
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  const a = P[P[xi & 255] + (yi & 255)], b = P[P[x1 & 255] + (yi & 255)], c = P[P[xi & 255] + (y1 & 255)], d = P[P[x1 & 255] + (y1 & 255)];
  return ((a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v) / 255;
}
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const X = xi & 255, Y = yi & 255, Z = zi & 255, X1 = (X + 1) & 255, Y1 = (Y + 1) & 255, Z1 = (Z + 1) & 255;
  const A = P[P[P[X] + Y] + Z], B = P[P[P[X1] + Y] + Z], C = P[P[P[X] + Y1] + Z], D = P[P[P[X1] + Y1] + Z];
  const E = P[P[P[X] + Y] + Z1], F = P[P[P[X1] + Y] + Z1], G = P[P[P[X] + Y1] + Z1], H = P[P[P[X1] + Y1] + Z1];
  const a = A + (B - A) * u, b = C + (D - C) * u, c = E + (F - E) * u, d = G + (H - G) * u;
  const e = a + (b - a) * v, f = c + (d - c) * v;
  return (e + (f - e) * w) / 255;
}
export const fbm2 = (x, y, o = 4, per = 0) => { let s = 0, a = 0.5, n = 0; for (let i = 0; i < o; i++) { s += noise2(x, y, per) * a; n += a; a *= 0.5; x *= 2; y *= 2; per *= 2; } return s / n; };
export const fbm3 = (x, y, z, o = 3) => { let s = 0, a = 0.5, n = 0; for (let i = 0; i < o; i++) { s += noise3(x, y, z) * a; n += a; a *= 0.5; x = x * 2 + 5.2; y = y * 2 + 1.3; z = z * 2 + 9.1; } return s / n; };
// sharp crests, like eroded mountain ridges
export const ridged2 = (x, y, o = 5) => { let s = 0, a = 0.5, w = 1; for (let i = 0; i < o; i++) { let n = 1 - Math.abs(noise2(x, y) * 2 - 1); n *= n * w; w = clamp(n * 1.8); s += n * a; a *= 0.5; x = x * 2.03 + 3.1; y = y * 2.03 + 7.7; } return s; };
// cells: distance to nearest and second nearest feature point (tileable)
export function worley2(x, y, per) {
  const xi = Math.floor(x), yi = Math.floor(y); let f1 = 9, f2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = xi + i, cy = yi + j, wx = ((cx % per) + per) % per, wy = ((cy % per) + per) % per;
    const h = P[P[wx & 255] + (wy & 255)], k = P[h + 37];
    const dx = cx + 0.15 + 0.7 * h / 255 - x, dy = cy + 0.15 + 0.7 * k / 255 - y, d = dx * dx + dy * dy;
    if (d < f1) { f2 = f1; f1 = d; id = h; } else if (d < f2) f2 = d;
  }
  return [Math.sqrt(f1), Math.sqrt(f2), id / 255];
}
