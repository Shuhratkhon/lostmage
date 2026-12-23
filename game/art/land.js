// The shape of the island, as pure maths (workers bake it into grids).
//   Mountains (north) - Centaur arena on a flat peak, a winding road up to it
//   Swamps    (west)  - big lake with the Hydra's stone platform and a pier
//   Valleys   (east)  - five hills around low ground, the Dragon's burnt arena in the middle
import { noise2, fbm2, ridged2, sstep, clamp, mix } from './noise.js';
export const SIZE = 800, N = 801, EDGE = 370, WATER = 0, PEAK = 62;
export const LAKE = { x: -260, z: 40, r: 95 }, ARENA = { centaur: [0, -290, 34], hydra: [-260, 40, 30], dragon: [260, 40, 40] };
const HILLS = [0, 1, 2, 3, 4].map(i => { const a = -Math.PI / 2 + i * Math.PI * 2 / 5 + 0.3; return { x: 260 + Math.cos(a) * 95, z: 40 + Math.sin(a) * 95 }; });
export const roadX = z => Math.sin(z * 0.03) * 18;
export function rawHeight(x, z) {
  const n = fbm2(x * 0.012, z * 0.012, 5); let h = (n - 0.5) * 9 + 3.5 + (fbm2(x * 0.07 + 4, z * 0.07, 3) - 0.5) * 1.1;
  // mountains: sharp eroded ridges in the north
  const mz = sstep(-110, -225, z), wx = x + (fbm2(x * 0.02, z * 0.02 + 7, 3) - 0.5) * 34, wz = z + (fbm2(x * 0.02 + 3, z * 0.02, 3) - 0.5) * 34;
  if (mz > 0) { const r = ridged2(wx * 0.0095 + 9, wz * 0.0095, 5); h += mz * (20 + r * 78 + (fbm2(x * 0.055, z * 0.055, 3) - 0.5) * 9) * sstep(335, 170, Math.abs(x)); }
  // the Centaur's flat peak
  const [cx, cz] = ARENA.centaur, dc = Math.hypot(x - cx, z - cz), pk = sstep(76, 36, dc); h = mix(h, PEAK + (fbm2(x * 0.1, z * 0.1, 2) - 0.5) * 0.5 * sstep(20, 40, dc), pk);
  // the road up: smooth shoulders, steady slope
  if (z < -70 && z > -268) { const d = Math.abs(x - roadX(z)), t = sstep(-80, -255, z), w = sstep(15 + t * 26, 5, d) * sstep(-70, -92, z); h = mix(h, h * 0.12 * (1 - w) + t * PEAK + 2.2 * (1 - t), w * 0.97); }
  // swamps: low wet ground with pools, and the lake bowl
  const sw = sstep(-90, -170, x) * (1 - mz); h = mix(h, 0.35 + fbm2(x * 0.045, z * 0.045, 4) * 1.9, sw * 0.88); const dl = Math.hypot(x - LAKE.x, z - LAKE.z), sh = dl + (fbm2(x * 0.04, z * 0.04, 3) - 0.5) * 16; if (dl < LAKE.r + 34) h = Math.min(h, -4.6 + sstep(LAKE.r - 34, LAKE.r + 22, sh) * 6.2);
  // valleys: hills with small gullies, flat burnt ground in the middle
  const vw = sstep(90, 170, x) * (1 - mz); if (vw > 0) { for (const k of HILLS) { const d = Math.hypot(x - k.x, z - k.z), g = Math.exp(-(d * d) / 1800); h += vw * g * (27 + ridged2(x * 0.022 + 5, z * 0.022, 4) * 9); } const [dx, dz] = ARENA.dragon, dv = sstep(72, 42, Math.hypot(x - dx, z - dz)) * vw; h = mix(h, 2.6 + (fbm2(x * 0.08, z * 0.08, 3) - 0.5) * 0.5, dv); }
  // coast: beaches, with cliffs under the mountains
  const r = Math.hypot(x, z) + (fbm2(x * 0.02 + 11, z * 0.02, 3) - 0.5) * 18; return h * (1 - sstep(358, 398, r)) - 7 * sstep(368, 402, r);
}
// how swampy the ground looks (soft edge, 0..1)
export const swampy = (x, z) => sstep(-90, -140, x + (fbm2(x * 0.05, z * 0.05, 3) - 0.5) * 46) * (1 - sstep(-110, -200, z));
export function bakeRows(j0, j1) { const H = new Float32Array((j1 - j0) * N); for (let j = j0; j < j1; j++) for (let i = 0; i < N; i++) H[(j - j0) * N + i] = rawHeight(i - SIZE / 2, j - SIZE / 2); return { H }; }
// normals + masks: A = normal.x, normal.z, sun shadow, sky visibility; B = swamp, road, burnt, grass
export function shade(H, sun) {
  const A = new Uint8Array(N * N * 4), M = new Uint8Array(N * N * 4), at = (i, j) => H[clamp(j, 0, N - 1) * N + clamp(i, 0, N - 1)], hq = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j; return mix(mix(at(i, j), at(i + 1, j), u), mix(at(i, j + 1), at(i + 1, j + 1), u), v); }, sl = Math.hypot(sun[0], sun[2]), sx = sun[0] / sl, sz = sun[2] / sl, sy = sun[1] / sl;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = (j * N + i) * 4, h = at(i, j), nx = at(i - 1, j) - at(i + 1, j), nz = at(i, j - 1) - at(i, j + 1), l = Math.hypot(nx, 2, nz), x = i - SIZE / 2, z = j - SIZE / 2, ny = 2 / l;
    let s = 1; if (h > -2) for (let q = 3; q < 190; q *= 1.22) { const d = h + 0.6 + sy * q - hq(i + sx * q, j + sz * q); s = Math.min(s, 0.5 + d / (q * 0.14)); if (s <= 0) break; }
    let sky = 0; for (let a = 0; a < 6; a++) { const c = Math.cos(a * 1.047), e = Math.sin(a * 1.047); let m = 0; for (const q of [3, 9, 24]) m = Math.max(m, (hq(i + c * q, j + e * q) - h) / q); sky += 1 / (1 + m * m); } sky /= 6;
    A[k] = (nx / l * 0.5 + 0.5) * 255; A[k + 1] = (nz / l * 0.5 + 0.5) * 255; A[k + 2] = clamp(s) * 255; A[k + 3] = sky * 255;
    const nn = fbm2(x * 0.09 + 3, z * 0.09, 3), sw = swampy(x, z), road = z < -66 && z > -272 ? sstep(7.5, 2.5, Math.abs(x - roadX(z)) + (nn - 0.5) * 6) : 0, [dx, dz] = ARENA.dragon, dd = Math.hypot(x - dx, z - dz), burnt = sstep(50, 26, dd + (nn - 0.5) * 34), [cx, cz] = ARENA.centaur, arena = sstep(32, 24, Math.hypot(x - cx, z - cz) + (nn - 0.5) * 8) * 0.75, meadow = sstep(16, 8, Math.hypot(x, z - 40) + (nn - 0.5) * 12) * 0.3;
    const dirt = Math.max(road, arena, meadow), grass = sstep(0.75, 0.88, ny) * sstep(0.7, 1.4, h) * sstep(46, 34, h + (nn - 0.5) * 14) * (1 - dirt) * (1 - burnt);
    M[k] = sw * 255; M[k + 1] = dirt * 255; M[k + 2] = burnt * 255; M[k + 3] = grass * 255;
  }
  return { A, M };
}
