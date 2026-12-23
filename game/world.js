// The LostMage island in 3D: textured ground, sky with drifting clouds, sea and lake, wind-blown
// grass, grown trees and the arenas. Shapes come from art/land.js, plants from art/plants.js.
import * as THREE from 'three';
import { run, groundA, groundN, groundReady } from './art/surface.js';
import { SIZE, N, EDGE, WATER, LAKE, ARENA, rawHeight, swampy, roadX } from './art/land.js';
import { fbm2, noise2, rng, clamp, mix, sstep } from './art/noise.js';

export { SIZE, EDGE, WATER };
export const LAKE_AT = LAKE;
const V3 = THREE.Vector3;
export const SPAWN = new V3(0, 0, 40);
const at = k => new V3(ARENA[k][0], 0, ARENA[k][1]);
export const BOSSES = [
  { key: 'centaur', name: 'Centaur', title: 'Warden of the Peaks', district: 'Mountains', pos: at('centaur'), r: 34 },
  { key: 'hydra', name: 'Hydra', title: 'Queen of the Drowned Lake', district: 'Swamps', pos: at('hydra'), r: 30 },
  { key: 'dragon', name: 'Dragon', title: 'The Last Flame', district: 'Valleys', pos: at('dragon'), r: 40 },
];
export const SUN = new V3(0.52, 0.6, 0.42).normalize();

// ---------- baked height map (every metre), made in the workers ----------
let H = null; const maps = {};
export const landReady = (async () => {
  const parts = 8, rows = await Promise.all(Array.from({ length: parts }, (_, p) => run('land', [Math.floor(N * p / parts), Math.floor(N * (p + 1) / parts)])));
  const h = new Float32Array(N * N); let o = 0; for (const r of rows) { h.set(r.H, o); o += r.H.length; } H = h;
  const s = await run('shade', { H: h, sun: SUN.toArray() }), tex = (d, f = THREE.RGBAFormat, ty = THREE.UnsignedByteType) => { const t = new THREE.DataTexture(d, N, N, f, ty); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  maps.shade = tex(s.A); maps.mask = tex(s.M); maps.M = s.M; const hf = new Uint16Array(N * N); for (let i = 0; i < hf.length; i++) hf[i] = THREE.DataUtils.toHalfFloat(h[i]); maps.height = tex(hf, THREE.RedFormat, THREE.HalfFloatType);
})();
export function heightAt(x, z) {
  if (!H) return rawHeight(x, z); const a = clamp(x + SIZE / 2, 0, N - 1.001), b = clamp(z + SIZE / 2, 0, N - 1.001), i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, k = j * N + i;
  return u + v < 1 ? H[k] + (H[k + 1] - H[k]) * u + (H[k + N] - H[k]) * v : H[k + N + 1] + (H[k + N] - H[k + N + 1]) * (1 - u) + (H[k + 1] - H[k + N + 1]) * (1 - v);
}
const maskAt = (x, z, c) => maps.M[(Math.round(clamp(z + SIZE / 2, 0, N - 1)) * N + Math.round(clamp(x + SIZE / 2, 0, N - 1))) * 4 + c] / 255;
export function districtAt(x, z) { if (z < -120 && Math.abs(x) < 260 + (z + 120) * -0.3) return 'Mountains'; if (x < -110) return 'Swamps'; if (x > 110) return 'Valleys'; return 'Meadow'; }
// round stone platform in the lake, and the pier to it
export function platformAt(x, z) { const b = BOSSES[1]; if (Math.hypot(x - b.pos.x, z - b.pos.z) < b.r) return 1.2; if (z > b.pos.z - 3 && z < b.pos.z + 3 && x > b.pos.x + b.r - 2 && x < LAKE.x + LAKE.r + 25) return 1.2; return null; }
// how steep the ground is, 1 = 45 degrees
export const steepAt = (x, z) => Math.hypot(heightAt(x + 1, z) - heightAt(x - 1, z), heightAt(x, z + 1) - heightAt(x, z - 1)) / 2;
export const STEEP = 0.8; // about 39 degrees: too steep to walk up
// Some hollows have steep ground all round. Find every place from which you can walk back to the start;
// everywhere else the climbing rule is off, so nobody is ever trapped.
let ways = null;
export function findWays() {
  const g = new Float32Array(N * N), free = new Uint8Array(N * N); ways = new Uint8Array(N * N);
  for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) { const x = i - SIZE / 2, z = j - SIZE / 2; g[k] = groundAt(x, z); free[k] = Math.hypot(x, z) >= EDGE || g[k] < WATER - 0.75 ? 0 : steepAt(x, z) < STEEP || platformAt(x, z) !== null ? 2 : 1; }
  const s = Math.round(SPAWN.z + SIZE / 2) * N + SIZE / 2, q = [s]; ways[s] = 1;
  while (q.length) { const k = q.pop(); for (let b = -N; b <= N; b += N) for (let a = -1; a <= 1; a++) { const n = k + a + b; if (ways[n] || !free[n] || (free[k] === 1 && g[k] > g[n] + 0.02)) continue; ways[n] = 1; q.push(n); } }
}
export const canReturn = (x, z) => !ways || ways[Math.round(clamp(z + SIZE / 2, 0, N - 1)) * N + Math.round(clamp(x + SIZE / 2, 0, N - 1))] === 1;
export function groundAt(x, z) { const p = platformAt(x, z), h = heightAt(x, z); return p === null ? h : Math.max(p, h); }

// ---------- things you cannot walk through (tree trunks, big rocks, standing stones) ----------
const solid = new Map(), cellOf = (x, z) => Math.floor(x / 8) * 1000 + Math.floor(z / 8);
const addSolid = (x, z, r, rock) => { const k = cellOf(x, z); if (!solid.has(k)) solid.set(k, []); solid.get(k).push([x, z, r, rock]); };
// Big rocks also have a top you can stand on. rockTops[k] = heights of rock shape k seen from above, in a TOP x TOP grid
const TOP = 48, WIDE = 1.15, rockTops = [], rockGrid = new Map(), NONE = -1e3;
function measureRock(k, g) {
  const H = new Float32Array(TOP * TOP).fill(-0.6), P = g.position, I = g.index, u = v => (v / WIDE + 1) * (TOP - 1) / 2;
  for (let i = 0; i < I.length; i += 3) {
    const [a, b, c] = [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3], ax = u(P[a]), az = u(P[a + 2]), bx = u(P[b]), bz = u(P[b + 2]), cx = u(P[c]), cz = u(P[c + 2]), D = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(D) < 1e-9) continue;
    for (let z = Math.max(0, Math.ceil(Math.min(az, bz, cz))); z <= Math.min(TOP - 1, Math.max(az, bz, cz)); z++) for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); x <= Math.min(TOP - 1, Math.max(ax, bx, cx)); x++) {
      const s = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / D, t = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / D; if (s < -1e-3 || t < -1e-3 || s + t > 1.001) continue;
      const y = s * P[a + 1] + t * P[b + 1] + (1 - s - t) * P[c + 1]; if (y > H[z * TOP + x]) H[z * TOP + x] = y;
    }
  }
  rockTops[k] = H;
}
const addRock = (t, k) => { const q = cellOf(t.x, t.z), e = { x: t.x, y: t.y - 0.04, z: t.z, s: t.s, k, c: Math.cos(t.ry), n: Math.sin(t.ry) }; if (!rockGrid.has(q)) rockGrid.set(q, []); rockGrid.get(q).push(e); };
function topOf(r, x, z) {
  const H = rockTops[r.k]; if (!H) return NONE; const dx = (x - r.x) / r.s, dz = (z - r.z) / r.s, u = ((dx * r.c - dz * r.n) / WIDE + 1) * (TOP - 1) / 2, v = ((dx * r.n + dz * r.c) / WIDE + 1) * (TOP - 1) / 2; if (u < 0 || v < 0 || u >= TOP - 1 || v >= TOP - 1) return NONE;
  const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * TOP + i; return r.y + r.s * ((H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + TOP] * (1 - a) + H[k + TOP + 1] * a) * b);
}
const nearRocks = (x, z) => { const out = []; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = rockGrid.get(cellOf(x + a * 8, z + b * 8)); if (l) out.push(...l); } return out; };
// highest rock surface at this spot (or far below the ground when there is none)
export function rockAt(x, z) { let h = NONE; for (const r of nearRocks(x, z)) h = Math.max(h, topOf(r, x, z)); return h; }
// the player: a rock is a wall while its side is higher than a step, and ground once you are above it
export function pushRocks(n, from, onGround, r = 0.35) {
  const mx = n.x - from.x, mz = n.z - from.z, l = Math.hypot(mx, mz), ux = l > 1e-5 ? mx / l : 0, uz = l > 1e-5 ? mz / l : 0;
  for (const s of nearRocks(n.x, n.z)) {
    const dx = n.x - s.x, dz = n.z - s.z, d = Math.hypot(dx, dz), w = s.s * 0.82 + r; if (d >= w || d < 1e-4) continue;
    const here = topOf(s, n.x, n.z), ahead = topOf(s, n.x + ux * 0.25, n.z + uz * 0.25); if (onGround ? Math.max(here, ahead) <= from.y + 0.3 : here <= from.y + 0.35 && ahead <= from.y + 0.6) continue;
    const was = Math.hypot(from.x - s.x, from.z - s.z); if (was >= w) { n.x = s.x + dx / d * w; n.z = s.z + dz / d * w; } // outside: slide round it
    else { const nx = dx / d, nz = dz / d, inn = Math.min(0, mx * nx + mz * nz); n.x -= nx * inn; n.z -= nz * inn; if (topOf(s, n.x, n.z) > from.y + 0.45) { n.x = from.x; n.z = from.z; } }
  }
}
export function pushOut(p, r = 0.35, noRocks = false) { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const s of solid.get(cellOf(p.x + a * 8, p.z + b * 8)) ?? []) { if (noRocks && s[3]) continue; const dx = p.x - s[0], dz = p.z - s[1], d = Math.hypot(dx, dz), w = s[2] + r; if (d < w && d > 1e-4) { p.x = s[0] + dx / d * w; p.z = s[1] + dz / d * w; } } }

// ---------- light and air, shared by every material ----------
const C = h => new THREE.Color(h), air = { uSun: { value: SUN }, uTime: { value: 0 }, uZenith: { value: C(0x1f5fb0) }, uHorizon: { value: C(0xb7d0e2) }, uGlow: { value: C(0xffd9a0) } };
const SKY = `uniform vec3 uSun, uZenith, uHorizon, uGlow; uniform float uTime;
  vec3 skyAt(vec3 d) { float y = max(d.y, 0.), s = max(dot(d, uSun), 0.); vec3 c = mix(uHorizon, uZenith, pow(y, .5)); c = mix(c, uGlow, (pow(s, 6.) * .28 + pow(s, 48.) * .35) * (1. - y * .5)); return c; }`;
// distance haze, warmer towards the sun, thicker low down
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth; varying vec3 vFogV;\n#endif';
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vFogDepth = length(mvPosition.xyz); vFogV = transpose(mat3(viewMatrix)) * mvPosition.xyz;\n#endif';
THREE.ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\n uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogV; uniform float fogDensity;\n#endif';
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  { vec3 fd = vFogV / max(vFogDepth, .001); float s = max(dot(fd, vec3(${SUN.x.toFixed(4)}, ${SUN.y.toFixed(4)}, ${SUN.z.toFixed(4)})), 0.); float y0 = cameraPosition.y, k = exp(-max(y0 + vFogV.y * .5, 0.) * .016); float f = 1. - exp(-pow(vFogDepth * fogDensity * mix(.55, 1.25, k), 2.)); vec3 fc = mix(fogColor, vec3(1., .74, .42), pow(s, 6.) * .3); gl_FragColor.rgb = mix(gl_FragColor.rgb, fc, f); }
#endif`;

// tiling noise for clouds, waves and wind: R fbm, G finer fbm, BA wave normal
const noiseTex = (() => { const S = 256, d = new Uint8Array(S * S * 4), h = new Float32Array(S * S); for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { h[j * S + i] = fbm2(i / S * 8, j / S * 8, 4, 8); d[(j * S + i) * 4] = clamp((fbm2(i / S * 4, j / S * 4, 5, 4) - 0.2) * 1.6) * 255; d[(j * S + i) * 4 + 1] = fbm2(i / S * 16 + 3, j / S * 16, 4, 16) * 255; } for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const k = (j * S + i) * 4, g = (a, b) => h[((b + S) % S) * S + (a + S) % S]; d[k + 2] = clamp(0.5 + (g(i - 1, j) - g(i + 1, j)) * 6) * 255; d[k + 3] = clamp(0.5 + (g(i, j - 1) - g(i, j + 1)) * 6) * 255; } const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; })();
const uNoise = { value: noiseTex }, uMe = { value: new V3() };

function skyMesh() {
  return new THREE.Mesh(new THREE.SphereGeometry(1300, 40, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { ...air, uNoise }, vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `${SKY} uniform sampler2D uNoise; varying vec3 vP;
    float cloud(vec2 p) { float a = texture2D(uNoise, p * .11 + uTime * .0011).r, b = texture2D(uNoise, p * .37 + uTime * .0019).g; return a * .74 + b * .34; }
    void main() { vec3 d = normalize(vP); vec3 c = skyAt(d); float s = max(dot(d, uSun), 0.); c += vec3(1., .86, .62) * (smoothstep(.99955, .9998, s) * 14. + pow(s, 900.) * 1.6);
      if (d.y > .015) { vec2 p = d.xz / (d.y + .12) * 1.05; float n = cloud(p), k = smoothstep(.56, .78, n), l = cloud(p + uSun.xz * .22); float thick = clamp((n - l) * 2.6 + .55, 0., 1.); vec3 cc = mix(vec3(.5, .57, .68), vec3(1.25, 1.14, 1.), thick); cc += vec3(1., .8, .5) * pow(s, 10.) * .5 * (1. - k * .5);
        vec2 q = d.xz / (d.y + .2) * vec2(.5, 1.6); float ci = smoothstep(.5, .95, texture2D(uNoise, q * .09 + uTime * .0006).r) * .35; float f = smoothstep(.015, .2, d.y); c = mix(c, vec3(1.05, 1.03, 1.), ci * f); c = mix(c, cc, k * f * .93); }
      gl_FragColor = vec4(c, 1.);
 #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` }));
}

// ---------- ground ----------
const uvMap = 'vec2((vW.x + 400.5) / 801., (vW.z + 400.5) / 801.)';
const GROUNDGLSL = `precision highp sampler2DArray; uniform sampler2DArray uA, uN; uniform sampler2D uNoise;
  void layer(float l, vec2 uv, vec2 dx, vec2 dy, float w, inout vec4 A, inout vec4 M, inout float W) { if (w < .01) return; vec4 a = textureGrad(uA, vec3(uv, l), dx, dy); float k = w * w * (.12 + a.a * a.a * 2.2); A += a * k; M += textureGrad(uN, vec3(uv, l), dx, dy) * k; W += k; }`;
function groundMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 0.9 });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uA: { value: groundA }, uN: { value: groundN }, uShade: { value: maps.shade }, uMask: { value: maps.mask }, uNoise, uMe });
    sh.vertexShader = 'varying vec3 vW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vW = (modelMatrix * vec4(position, 1.)).xyz;');
    sh.fragmentShader = `varying vec3 vW; uniform sampler2D uShade, uMask; uniform vec3 uMe; ${GROUNDGLSL} vec3 gN; vec4 gM; vec4 gS;\n` + sh.fragmentShader
      .replace('#include <map_fragment>', `vec2 mu = ${uvMap}; gS = texture2D(uShade, mu); vec4 k = texture2D(uMask, mu); vec3 nw; nw.xz = gS.xy * 2. - 1.; nw.y = sqrt(max(.02, 1. - dot(nw.xz, nw.xz)));
        vec4 n1 = texture2D(uNoise, vW.xz * .013), n2 = texture2D(uNoise, vW.xz * .09); float dist = length(vW - cameraPosition), h = vW.y, st = nw.y + (n2.g - .5) * .14;
        float rock = smoothstep(.86, .7, st), snow = smoothstep(43., 53., h + (n1.r - .5) * 22.) * smoothstep(.62, .8, st) * (1. - k.g * .85), wet = smoothstep(mix(1.0, 1.5, k.r), .4, h + (n2.r - .5) * .9);
        float mud = wet * k.r, sand = wet * (1. - k.r) * (1. - rock), dirt = max(k.g, k.b), forest = clamp(k.r * .8 + smoothstep(.5, .72, n1.r) * .75 + smoothstep(24., 36., h) * .5, 0., 1.);
        float g0 = 1. - rock; g0 *= 1. - snow; float lo = g0 * (1. - max(mud, sand)); float wG = lo * (1. - dirt) * (1. - forest), wF = lo * (1. - dirt) * forest, wD = lo * dirt;
        vec2 p = vW.xz; float far = smoothstep(18., 70., dist); vec4 A = vec4(0.), M = vec4(0.); float W = 0.;
        vec2 a = p * .42, b = p * .085 + 3.7; vec2 ax = dFdx(a), ay = dFdy(a), bx = dFdx(b), by = dFdy(b); vec2 u = far > .5 ? b : a, ux = far > .5 ? bx : ax, uy = far > .5 ? by : ay;
        layer(0., u, ux, uy, wG, A, M, W); layer(1., u * .9, ux * .9, uy * .9, wF, A, M, W); layer(2., u * .8, ux * .8, uy * .8, wD, A, M, W); layer(4., u * .6, ux * .6, uy * .6, snow * (1. - rock * .6), A, M, W); layer(5., u * .7, ux * .7, uy * .7, lo > 1.1 ? 0. : mud * g0, A, M, W); layer(6., u * .8, ux * .8, uy * .8, sand * g0, A, M, W);
        if (rock > .01) { vec3 w3 = pow(abs(nw), vec3(3.)); w3 /= w3.x + w3.y + w3.z; float sc = far > .5 ? .05 : .16; vec3 q = vW * sc, qx = dFdx(q), qy = dFdy(q); layer(3., q.zy, qx.zy, qy.zy, rock * w3.x, A, M, W); layer(3., q.xz, qx.xz, qy.xz, rock * w3.y, A, M, W); layer(3., q.xy, qx.xy, qy.xy, rock * w3.z, A, M, W); }
        A /= max(W, 1e-4); M /= max(W, 1e-4); vec3 alb = A.rgb;
        // big soft colour patches so nothing looks tiled
        alb *= .72 + .56 * n1.r; alb = mix(alb, alb * vec3(1.16, 1.02, .72), smoothstep(.45, .8, n1.g) * .6 * (1. - rock)); alb = mix(alb, vec3(.035, .026, .022) * (.6 + A.a), k.b * (.62 + .3 * n2.r)); float damp = wet * .55; alb *= 1. - damp * .55;
        gM = M; gM.z = mix(M.z, .25, damp * .8); gN = normalize(nw + vec3(M.x * 2. - 1., 0., M.y * 2. - 1.) * mix(1.25, .7, far)); diffuseColor.rgb = alb;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gM.z, .15, 1.);')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gN, 0.)).xyz);')
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= mix(.0, 1., gS.b);'))
      .replace('#include <aomap_fragment>', 'float ao = gS.a * gS.a * mix(.45, 1., gM.a); reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= ao * .8;');
  };
  return m;
}
// chunks of 50 m; near ones use every metre, far ones fewer points. Skirts hide the seams.
function terrain(scene, mat) {
  const CH = 50, K = SIZE / CH, chunks = [], idx = {};
  const index = n => idx[n] ??= (() => { const a = [], w = n + 1; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = j * w + i; a.push(o, o + w, o + 1, o + 1, o + w, o + w + 1); } const sk = w * w, ring = []; for (let i = 0; i <= n; i++) ring.push(i); for (let j = 1; j <= n; j++) ring.push(j * w + n); for (let i = n - 1; i >= 0; i--) ring.push(n * w + i); for (let j = n - 1; j >= 1; j--) ring.push(j * w); ring.forEach((v, q) => { const q2 = (q + 1) % ring.length; a.push(v, ring[q2], sk + q, ring[q2], sk + q2, sk + q); }); return { ring, attr: new THREE.BufferAttribute(new Uint16Array(a), 1) }; })();
  const make = (c, st) => { const n = CH / st, w = n + 1, { ring, attr } = index(n), p = new Float32Array((w * w + ring.length) * 3), nn = new Float32Array(p.length); let lo = 1e9, hi = -1e9; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = c.x + i * st, z = c.z + j * st, h = H[(z + 400) * N + x + 400], o = (j * w + i) * 3; p[o] = x; p[o + 1] = h; p[o + 2] = z; lo = Math.min(lo, h); hi = Math.max(hi, h); } ring.forEach((v, q) => { const o = (w * w + q) * 3; p[o] = p[v * 3]; p[o + 1] = p[v * 3 + 1] - st * 1.2; p[o + 2] = p[v * 3 + 2]; }); for (let i = 1; i < nn.length; i += 3) nn[i] = 1; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); g.setIndex(attr); g.boundingSphere = new THREE.Sphere(new V3(c.x + CH / 2, (lo + hi) / 2, c.z + CH / 2), Math.hypot(CH * 0.71, (hi - lo) / 2 + 1)); g.boundingBox = new THREE.Box3(new V3(c.x, lo - 1, c.z), new V3(c.x + CH, hi, c.z + CH)); return g; };
  for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) { const c = { x: i * CH - 400, z: j * CH - 400, lod: 5, g: {} }; c.g[5] = make(c, 5); c.mesh = new THREE.Mesh(c.g[5], mat); c.mesh.receiveShadow = true; scene.add(c.mesh); chunks.push(c); }
  return f => { let made = 0; for (const c of chunks) { const d = Math.hypot(Math.max(c.x - f.x, 0, f.x - c.x - CH), Math.max(c.z - f.z, 0, f.z - c.z - CH)), w = d < 30 ? 1 : d < 130 ? 2 : 5; if (w === c.lod) continue; if (!c.g[w]) { if (made++ > 1 && w === 2) continue; c.g[w] = make(c, w); } c.lod = w; c.mesh.geometry = c.g[w]; } };
}

// ---------- water ----------
function waterMaterial() {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...air, uNoise, uH: { value: maps.height }, uMask: { value: maps.mask }, uDense: { value: 0 } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `${SKY} uniform sampler2D uNoise, uH, uMask; varying vec3 vW;
    void main() { vec2 p = vW.xz, mu = ${uvMap}; vec3 V = cameraPosition - vW; float dist = length(V); V /= dist; bool in_ = all(greaterThan(mu, vec2(0.))) && all(lessThan(mu, vec2(1.))); float h = in_ ? texture2D(uH, mu).r : -7., dep = max(vW.y - h, 0.), swamp = in_ ? texture2D(uMask, mu).r : 0., t = uTime;
      vec2 a = texture2D(uNoise, p * .021 + t * vec2(.006, .004)).ba, b = texture2D(uNoise, p * .063 - t * vec2(.009, .012)).ba, c = texture2D(uNoise, p * .19 + t * vec2(.02, -.016)).ba; float cal = mix(1., .4, swamp); vec2 n = ((a - .5) * 1.1 + (b - .5) * .9 + (c - .5) * .55 * exp(-dist * .012)) * cal * mix(1., .35, smoothstep(80., 600., dist)); vec3 Nn = normalize(vec3(n.x, 1., n.y));
      float fr = .025 + .975 * pow(1. - max(dot(Nn, V), 0.), 5.); vec3 R = reflect(-V, Nn); R.y = abs(R.y); vec3 sky = skyAt(R); float s = max(dot(R, uSun), 0.); vec3 spec = vec3(1., .86, .6) * (pow(s, 700.) * 9. + pow(s, 90.) * .35);
      vec3 deep = mix(vec3(.006, .05, .085), vec3(.018, .034, .018), swamp), shal = mix(vec3(.05, .28, .27), vec3(.075, .085, .035), swamp); float k = 1. - exp(-dep * mix(.42, .9, swamp)); vec3 body = mix(shal, deep, k) * 1.15; body += shal * max(n.x + n.y, 0.) * .5;
      float wave = sin(dep * 5.5 - t * 1.5 + texture2D(uNoise, p * .05).r * 7.) * .5 + .5, fm = texture2D(uNoise, p * .33 + n * .12).g; float foam = smoothstep(.75, 0., dep) * smoothstep(.42, .7, fm + wave * .22) * mix(.95, .3, swamp) * step(.005, dep);
      vec3 col = mix(body, sky, fr) + spec; col = mix(col, vec3(.9, .95, .96), foam); float al = clamp(1. - exp(-dep * mix(1.7, 3.2, swamp)) + fr * .8 + foam, 0., .985);
      float f = 1. - exp(-pow(dist * .0024, 2.)); col = mix(col, mix(uHorizon, uGlow, pow(max(dot(-V, uSun), 0.), 6.) * .3), f); gl_FragColor = vec4(col, max(al, f));
 #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });
}

// ---------- plants ----------
const cv = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); f(g, rng(w + h * 3 + f.length)); const d = g.getImageData(0, 0, w, h); let r = 0, gg = 0, b = 0, n = 0; for (let i = 0; i < d.data.length; i += 4) if (d.data[i + 3] > 200) { r += d.data[i]; gg += d.data[i + 1]; b += d.data[i + 2]; n++; } for (let i = 0; i < d.data.length; i += 4) if (d.data[i + 3] < 128) { d.data[i] = r / n; d.data[i + 1] = gg / n; d.data[i + 2] = b / n; } const t = new THREE.DataTexture(new Uint8Array(d.data.buffer), w, h); t.colorSpace = THREE.SRGBColorSpace; t.flipY = true; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t; };
const leafShape = (g, x, y, a, l, w, c) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = c; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(w, -l * 0.3, w * 0.8, -l * 0.8, 0, -l); g.bezierCurveTo(-w * 0.8, -l * 0.8, -w, -l * 0.3, 0, 0); g.fill(); g.strokeStyle = 'rgba(210,225,150,.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -l * 0.92); g.stroke(); g.restore(); };
const green = (r, h0, h1, l0, l1, s = 45) => `hsl(${h0 + r() * (h1 - h0)},${s + r() * 12}%,${l0 + r() * (l1 - l0)}%)`;
const TEX = {
  leaf: () => cv(256, 256, (g, r) => { g.strokeStyle = '#4a3a22'; for (let i = 0; i < 9; i++) { g.lineWidth = 2; g.beginPath(); g.moveTo(128, 236); g.quadraticCurveTo(128 + (r() - 0.5) * 60, 150, 30 + r() * 196, 26 + r() * 150); g.stroke(); } for (let i = 0; i < 190; i++) { const a = r() * 6.28, q = Math.sqrt(r()) * 104; leafShape(g, 128 + Math.cos(a) * q, 132 + Math.sin(a) * q, a + 1.57 + (r() - 0.5) * 1.6, 21 + r() * 13, 7 + r() * 4, green(r, 78, 108, 20 + i * 0.06, 32 + i * 0.09)); } }),
  needle: () => cv(256, 256, (g, r) => { g.lineCap = 'round'; const spray = (x0, y0, x1, y1, n, l) => { g.strokeStyle = '#4a3622'; g.lineWidth = 3; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); const a = Math.atan2(y1 - y0, x1 - x0); for (let i = 0; i < n; i++) { const t = r(), x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, s = r() < 0.5 ? 1 : -1, b = a + s * (0.45 + r() * 0.6); g.strokeStyle = green(r, 95, 140, 13, 34, 32); g.lineWidth = 1.6 + r() * 1.2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(b) * l * (0.6 + r() * 0.6), y + Math.sin(b) * l * (0.6 + r() * 0.6)); g.stroke(); } }; for (let i = 0; i < 13; i++) for (const s of [1, -1]) { const y = 244 - i * 17.5, l = 112 * (1 - i / 15) * (0.75 + r() * 0.3); spray(128, y, 128 + s * l, y - l * 0.62, 70, 22); } spray(128, 254, 128, 14, 190, 24); }),
  moss: () => cv(128, 256, (g, r) => { for (let i = 0; i < 110; i++) { const x = 14 + r() * 100, l = 60 + r() * 180 * (1 - Math.abs(x - 64) / 80); g.strokeStyle = green(r, 60, 85, 28, 52, 18); g.lineWidth = 1.5 + r() * 2; g.beginPath(); g.moveTo(x, 0); g.quadraticCurveTo(x + (r() - 0.5) * 22, l * 0.6, x + (r() - 0.5) * 16, l); g.stroke(); } }),
  fern: () => cv(128, 256, (g, r) => { g.strokeStyle = '#4c5a24'; g.lineWidth = 3; g.beginPath(); g.moveTo(64, 254); g.lineTo(64, 8); g.stroke(); for (let i = 0; i < 26; i++) { const y = 236 - i * 8.6, l = 56 * Math.sin(Math.PI * (0.18 + i / 26 * 0.8)); for (const s of [1, -1]) leafShape(g, 64, y, s * 1.15, l, 2.9, green(r, 88, 112, 17, 30)); } }),
  reed: () => cv(128, 256, (g, r) => { for (let i = 0; i < 26; i++) { const x = 20 + r() * 88, h = 120 + r() * 126, b = (r() - 0.5) * 50; g.fillStyle = green(r, 74, 98, 16, 32, 30); g.beginPath(); g.moveTo(x - 2, 256); g.quadraticCurveTo(x - 1.4 + b * 0.3, 256 - h * 0.6, x + b, 256 - h); g.quadraticCurveTo(x + 1.4 + b * 0.3, 256 - h * 0.6, x + 2, 256); g.fill(); } for (let i = 0; i < 3; i++) { const x = 34 + i * 28 + r() * 8, y = 24 + r() * 40; g.strokeStyle = '#7c7a42'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x, 256); g.lineTo(x, y); g.stroke(); g.fillStyle = '#4d2e18'; g.beginPath(); g.ellipse(x, y + 28, 5.5, 24, 0, 0, 7); g.fill(); } }),
  flower: () => cv(128, 128, (g, r) => { for (let i = 0; i < 9; i++) { const x = 16 + r() * 96, y = 18 + r() * 58; g.strokeStyle = green(r, 80, 100, 24, 36); g.lineWidth = 2; g.beginPath(); g.moveTo(64 + (x - 64) * 0.4, 128); g.quadraticCurveTo(x, 100, x, y); g.stroke(); leafShape(g, (x + 64) / 2, 108, (x - 64) * 0.02, 22, 4, green(r, 80, 100, 24, 36)); for (let p = 0; p < 6; p++) { const a = p / 6 * 6.28; g.fillStyle = `hsl(0,0%,${82 + r() * 16}%)`; g.beginPath(); g.ellipse(x + Math.cos(a) * 6, y + Math.sin(a) * 5, 5, 3.2, a, 0, 7); g.fill(); } g.fillStyle = '#d8a020'; g.beginPath(); g.arc(x, y, 3.2, 0, 7); g.fill(); } }),
};
const WIND = `uniform float uTime; uniform vec3 uMe;
  vec3 blow(vec3 p, vec3 o, float k) { float g = sin(uTime * 1.1 + o.x * .07 + o.z * .05) * .5 + .6; p.x += (sin(uTime * 1.6 + o.x * .3 + p.y * .4) * .35 + .3) * g * k; p.z += cos(uTime * 1.3 + o.z * .3 + p.x * .5) * .22 * g * k; return p; }`;
// bark and leaves sway; leaves let light through
function plantMaterial(tex, o = {}) {
  const m = new THREE.MeshStandardMaterial({ map: tex ?? null, alphaTest: tex ? 0.42 : 0, side: tex ? THREE.DoubleSide : THREE.FrontSide, roughness: o.rough ?? 0.75, vertexColors: false, envMapIntensity: 0.7 });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uTime: air.uTime, uMe, uA: { value: groundA }, uN: { value: groundN } }); sh.vertexShader = `attribute vec3 aP; varying vec3 vP; ${WIND}\n` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vP = aP; { vec3 o = vec3(0.);
      #ifdef USE_INSTANCING
        o = instanceMatrix[3].xyz;
      #endif
      transformed = blow(transformed, o, aP.r); ${o.push ? 'vec3 w = o - uMe; float pd = length(w.xz); if (pd < 1.4) transformed.xz += w.xz / max(pd, .05) * (1.4 - pd) * aP.r * 1.6;' : ''} }`);
    const bark = !tex; sh.fragmentShader = `varying vec3 vP; ${bark ? 'precision highp sampler2DArray; uniform sampler2DArray uA, uN; varying vec2 vBark;' : ''}\n` + sh.fragmentShader;
    if (bark) { sh.vertexShader = 'varying vec2 vBark;\n' + sh.vertexShader.replace('#include <begin_vertex>', 'vBark = uv;\n#include <begin_vertex>'); sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', 'vec4 ba = texture(uA, vec3(vBark, 7.)), bn = texture(uN, vec3(vBark, 7.)); diffuseColor.rgb *= ba.rgb * (.5 + ba.a) * 1.2;').replace('#include <normal_fragment_maps>', 'normal = normalize(normal + normalize(vec3(bn.x * 2. - 1., bn.y * 2. - 1., .6)) * .55);'); }
    else sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n diffuseColor.rgb *= vP.g * mix(vec3(.82, .92, .8), vec3(1.22, 1.1, .8), vP.b);`).replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= mix(.55, 1., vP.g); { float bk = pow(max(dot(normalize(vViewPosition), -directLight.direction), 0.), 3.); reflectedLight.directDiffuse += diffuseColor.rgb * directLight.color * (.16 + bk * .4) * vec3(1.05, 1.1, .4) * vP.g; reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(.30, .36, .34) * (.4 + vP.g * .6); }');
  };
  m.customProgramCacheKey = () => 'plant' + (tex ? 'L' : 'B') + (o.push ? 'p' : ''); return m;
}
const geoOf = g => { const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.BufferAttribute(g.position, 3)); b.setAttribute('normal', new THREE.BufferAttribute(g.normal, 3)); if (g.uv) b.setAttribute('uv', new THREE.BufferAttribute(g.uv, 2)); if (g.color) b.setAttribute('aP', new THREE.BufferAttribute(g.color, 3)); b.setIndex(new THREE.BufferAttribute(g.index, 1)); return b; };
// stone with moss on top, textured from three sides in world space
function stoneMaterial(o = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, color: o.color ?? 0xffffff }); m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uA: { value: groundA }, uN: { value: groundN }, uNoise }); const inst = '#ifdef USE_INSTANCING\n mat4 wM = modelMatrix * instanceMatrix;\n#else\n mat4 wM = modelMatrix;\n#endif\n';
    sh.vertexShader = 'varying vec3 vW, vWN;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n ${inst} vW = (wM * vec4(position, 1.)).xyz; vWN = normalize(mat3(wM) * normal);`);
    sh.fragmentShader = `varying vec3 vW, vWN; ${GROUNDGLSL} vec3 gN; vec4 gM;\n` + sh.fragmentShader.replace('#include <map_fragment>', `vec3 nw = normalize(vWN), w3 = pow(abs(nw), vec3(4.)); w3 /= w3.x + w3.y + w3.z; vec3 q = vW * ${(o.scale ?? 0.38).toFixed(3)}, qx = dFdx(q), qy = dFdy(q); vec4 A = vec4(0.), M = vec4(0.); float W = 0.; const float L = ${(o.layer ?? 3).toFixed(1)}; vec4 a, b; vec3 pn = vec3(0.);
        a = textureGrad(uA, vec3(q.zy, L), qx.zy, qy.zy); b = textureGrad(uN, vec3(q.zy, L), qx.zy, qy.zy); A += a * w3.x; M += b * w3.x; pn += vec3(0., b.y * 2. - 1., b.x * 2. - 1.) * w3.x; a = textureGrad(uA, vec3(q.xz, L), qx.xz, qy.xz); b = textureGrad(uN, vec3(q.xz, L), qx.xz, qy.xz); A += a * w3.y; M += b * w3.y; pn += vec3(b.x * 2. - 1., 0., b.y * 2. - 1.) * w3.y; a = textureGrad(uA, vec3(q.xy, L), qx.xy, qy.xy); b = textureGrad(uN, vec3(q.xy, L), qx.xy, qy.xy); A += a * w3.z; M += b * w3.z; pn += vec3(b.x * 2. - 1., b.y * 2. - 1., 0.) * w3.z;
        vec4 nz = texture2D(uNoise, vW.xz * .23 + vW.y * .1); float moss = smoothstep(.35, .85, nw.y + (nz.g - .5) * 1.1 + (A.a - .5) * .5) * ${(o.moss ?? 0.8).toFixed(2)} * smoothstep(48., 36., vW.y), snow = smoothstep(52., 66., vW.y + (nz.g - .5) * 22.) * smoothstep(.3, .75, nw.y) * .9; vec3 al = A.rgb * diffuseColor.rgb; vec4 gr = texture(uA, vec3(vW.xz * .5, 0.)); al = mix(al, gr.rgb * vec3(.8, .95, .55), moss); al = mix(al, vec3(.82, .87, .93), snow); al *= .75 + .5 * nz.r; diffuseColor.rgb = al; gM = M; gN = normalize(nw + pn * mix(1.1, .5, moss));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gM.z + .05, .2, 1.);').replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gN, 0.)).xyz);').replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= mix(.45, 1., gM.a);');
  }; m.customProgramCacheKey = () => 'stone' + (o.layer ?? 3) + (o.scale ?? 0.38) + (o.moss ?? 0.8); return m;
}

export const quality = { grass: 1, trees: 62, shadow: 38 };
export async function buildWorld(scene, renderer) {
  await Promise.all([landReady, groundReady]); const rand = rng(12345), M4 = new THREE.Matrix4(), O = new THREE.Object3D();
  const sky = skyMesh(); sky.renderOrder = -10; scene.add(sky); scene.fog = new THREE.FogExp2(0xb7d0e2, 0.0021);
  // light from the whole sky, taken from the sky itself
  { const s = new THREE.Scene(), k = skyMesh(); k.scale.setScalar(0.05); s.add(k); const g = new THREE.Mesh(new THREE.CircleGeometry(60, 24), new THREE.MeshBasicMaterial({ color: 0x39402a })); g.rotation.x = -Math.PI / 2; g.position.y = -4; s.add(g); const tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping; scene.environment = new THREE.PMREMGenerator(renderer).fromScene(s, 0.03).texture; renderer.toneMapping = tm; }
  scene.add(new THREE.HemisphereLight(0xc4d6f2, 0x7d6a48, 0.55));
  const sun = new THREE.DirectionalLight(0xffe2b8, 3.7); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 1, far: 190 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04; scene.add(sun, sun.target);
  const lod = terrain(scene, groundMaterial());
  const sea = new THREE.Mesh(new THREE.CircleGeometry(1290, 72), waterMaterial()); sea.rotation.x = -Math.PI / 2; sea.position.y = WATER; sea.renderOrder = 1; scene.add(sea);

  // ---------- where things grow ----------
  const trees = [[], [], [], [], [], []], rocks = [[], [], []], low = { bush: [], fern: [], reed: [], flower: [] };
  const free = (x, z) => { for (const b of BOSSES) if (Math.hypot(x - b.pos.x, z - b.pos.z) < b.r + 7) return false; return Math.hypot(x - SPAWN.x, z - SPAWN.z) > 11 && !(z < -66 && z > -275 && Math.abs(x - roadX(z)) < 7) && platformAt(x, z) === null; };
  for (let i = 0; i < 26000; i++) {
    const x = (rand() - 0.5) * 2 * EDGE, z = (rand() - 0.5) * 2 * EDGE; if (Math.hypot(x, z) > EDGE - 4 || !free(x, z)) continue; const h = heightAt(x, z), d = districtAt(x, z), n = fbm2(x * 0.022 + 3, z * 0.022, 3), gr = maskAt(x, z, 3), r = rand(), slope = Math.hypot(heightAt(x + 1, z) - h, heightAt(x, z + 1) - h), item = s => ({ x, y: h, z, s, ry: rand() * 6.28, c: rand() });
    if (h < 0.55) { if (h > -0.75 && (d === 'Swamps' || r < 0.12) && r < 0.7) low.reed.push(item(0.75 + rand() * 0.7)); continue; }
    if (slope > 0.75 || h > 40) { if (r < 0.05) rocks[i % 3].push(item(0.7 + rand() ** 3 * 4.5)); else if (r < 0.1 && slope < 0.9 && h < 50) trees[3].push(item(0.55 + rand() * 0.4)); continue; }
    if (gr < 0.25) { if (r < 0.02) rocks[i % 3].push(item(0.3 + rand() * 0.6)); continue; }
    const wood = sstep(0.42, 0.62, n);
    if (d === 'Mountains' || h > 13) { if (r < 0.05 + wood * 0.17) trees[rand() < 0.6 ? 2 : 3].push(item(0.75 + rand() * 0.5)); else if (r < 0.26) rocks[i % 3].push(item(0.4 + rand() ** 3 * 2.6)); else if (r < 0.4) low.fern.push(item(0.7 + rand() * 0.5)); }
    else if (d === 'Swamps') { if (r < 0.02 + wood * 0.075) trees[rand() < 0.72 ? 4 : 5].push(item(0.8 + rand() * 0.45)); else if (r < 0.36) low.fern.push(item(0.8 + rand() * 0.8)); else if (r < 0.42) low.bush.push(item(0.6 + rand() * 0.7)); else if (r < 0.52) low.reed.push(item(0.6 + rand() * 0.5)); }
    else if (d === 'Valleys') { if (r < 0.012 + wood * 0.07) trees[rand() < 0.75 ? i % 2 : 5].push(item(0.8 + rand() * 0.45)); else if (r < 0.14) rocks[i % 3].push(item(0.35 + rand() ** 3 * 2.2)); else if (r < 0.2) low.bush.push(item(0.5 + rand() * 0.7)); else if (r < 0.24) low.flower.push(item(0.7 + rand() * 0.5)); }
    else { if (r < 0.012 + wood * 0.1) trees[i % 2].push(item(0.8 + rand() * 0.45)); else if (r < 0.17) low.bush.push(item(0.5 + rand() * 0.8)); else if (r < 0.2) rocks[i % 3].push(item(0.3 + rand() ** 3 * 1.7)); else if (r < 0.42) low.flower.push(item(0.7 + rand() * 0.6)); else if (r < 0.5) low.fern.push(item(0.5 + rand() * 0.4)); }
  }
  trees.forEach((l, k) => l.forEach(t => addSolid(t.x, t.z, [0.5, 0.42, 0.35, 0.3, 0.6, 0.45][k] * t.s))); rocks.forEach(l => l.forEach(t => { if (t.s > 0.75) addSolid(t.x, t.z, t.s * 0.82, true); })); rocks.forEach((l, k) => l.forEach(t => { if (t.s > 0.75) addRock(t, k); }));
  const [T, B, F, Rd, Fl, RK, SS] = await Promise.all([Promise.all([0, 1, 2, 3, 4, 5].map(k => run('plant', ['tree', k]))), run('plant', ['bush']), run('plant', ['tuft', 7, 0.95, 0.3, 0.75]), run('plant', ['tuft', 3, 2.1, 0.55, 0.06]), run('plant', ['tuft', 2, 0.5, 0.25, 0.05]), Promise.all([0, 1, 2].map(async k => [await run('plant', ['rock', k, 0, 3]), await run('plant', ['rock', k, 0, 1])])), run('plant', ['rock', 9, 1])]);
  const tex = Object.fromEntries(Object.entries(TEX).map(([k, f]) => [k, f()])), mBark = plantMaterial(null, { rough: 0.95 }), mDead = plantMaterial(null, { rough: 0.95 }); mDead.color.set(0xb0a89c); const mLeaf = plantMaterial(tex.leaf), mNeedle = plantMaterial(tex.needle, { rough: 0.85 }), mMoss = plantMaterial(tex.moss, { rough: 0.9 }), mSwamp = plantMaterial(tex.leaf); mSwamp.color.set(0x9aa57a);
  // sets that only draw what is near you
  const near = []; const field = (geo, mat, list, max, o = {}) => { const m = new THREE.InstancedMesh(geo, mat, max); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.castShadow = !!o.shadow; m.receiveShadow = true; m.frustumCulled = false; m.count = 0; if (o.tint) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); scene.add(m); near.push({ m, list, max, r: o.r, o }); if (o.shadow && mat.map) { m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: mat.map, alphaTest: 0.42 }); } return m; };
  const treeR = () => quality.trees, col = new THREE.Color();
  T.forEach((t, k) => { const tr = geoOf(t.trunk); field(tr, k === 5 ? mDead : mBark, trees[k], 130, { r: treeR, shadow: true }); if (t.leaves) field(geoOf(t.leaves), k === 4 ? mSwamp : t.leaf === 'needle' ? mNeedle : mLeaf, trees[k], 130, { r: treeR, shadow: true, tint: q => col.setHSL(0.2 + q.c * 0.09, 0.32, 0.72 + ((q.c * 7) % 1) * 0.16) }); if (t.moss) field(geoOf(t.moss), mMoss, trees[k], 130, { r: treeR }); });
  field(geoOf(B.leaves), mLeaf, low.bush, 420, { r: () => 58, shadow: true, tint: q => col.setHSL(0.2 + q.c * 0.1, 0.3, 0.6 + ((q.c * 7) % 1) * 0.2) }); field(geoOf(F.leaves), plantMaterial(tex.fern, { push: 1 }), low.fern, 700, { r: () => 42 }); field(geoOf(Rd.leaves), plantMaterial(tex.reed, { push: 1 }), low.reed, 900, { r: () => 72 }); field(geoOf(Fl.leaves), plantMaterial(tex.flower, { push: 1 }), low.flower, 500, { r: () => 40, tint: q => col.setHSL([0.93, 0.13, 0.76, 0.6, 0.02][Math.floor(q.c * 5)], q.c * 5 % 1 < 0.4 ? 0.1 : 0.75, 0.74) });
  const mStone = stoneMaterial(); RK.forEach((g, k) => { measureRock(k, g[0].trunk); field(geoOf(g[0].trunk), mStone, rocks[k], 120, { r: () => 38, shadow: true }); field(geoOf(g[1].trunk), mStone, rocks[k], 420, { r0: () => 38, r: () => 230 }); });
  // ---------- far trees: pictures of the real ones, always turned to you ----------
  { const S = 256, rt = new THREE.WebGLRenderTarget(S * 6, S, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), s = new THREE.Scene(), cam = new THREE.OrthographicCamera(), l = new THREE.DirectionalLight(0xffe2b8, 3.1); s.environment = scene.environment; l.position.set(0.55, 0.75, 0.75); s.add(l); renderer.setRenderTarget(rt); renderer.setClearColor(0x2c3a18, 0); renderer.clear(); renderer.setRenderTarget(null); const ac = renderer.autoClear; renderer.autoClear = false;
    mLeaf.color.setHSL(0.245, 0.32, 0.8); mNeedle.color.copy(mLeaf.color); T.forEach((t, k) => { const grp = new THREE.Group(); grp.add(new THREE.Mesh(geoOf(t.trunk), k === 5 ? mDead : mBark)); if (t.leaves) grp.add(new THREE.Mesh(geoOf(t.leaves), k === 4 ? mSwamp : t.leaf === 'needle' ? mNeedle : mLeaf)); if (t.moss) grp.add(new THREE.Mesh(geoOf(t.moss), mMoss)); s.add(grp); const h = t.h + 0.6, w = Math.max(t.w, h); Object.assign(cam, { left: -w / 2, right: w / 2, top: w - 0.4, bottom: -0.4, near: 0.1, far: 60 }); cam.position.set(0, 0, 30); cam.updateProjectionMatrix(); rt.viewport.set(k * S, 0, S, S); rt.scissor.set(k * S, 0, S, S); rt.scissorTest = true; renderer.setRenderTarget(rt); renderer.render(s, cam); s.remove(grp); t.bw = w; }); renderer.setRenderTarget(null); renderer.autoClear = ac; mLeaf.color.set(0xffffff); mNeedle.color.set(0xffffff);
    const all = trees.flatMap((l2, k) => l2.map(t => ({ ...t, k }))), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0]), 3)); g.setIndex([0, 1, 2, 1, 3, 2]); g.setAttribute('aI', new THREE.InstancedBufferAttribute(new Float32Array(all.flatMap(t => [t.x, t.y - 0.4 * t.s, t.z, T[t.k].bw * t.s])), 4)); g.setAttribute('aK', new THREE.InstancedBufferAttribute(new Float32Array(all.flatMap(t => [t.k, t.c])), 2)); g.instanceCount = all.length;
    const m = new THREE.ShaderMaterial({ uniforms: { uT: { value: rt.texture }, uR: { value: 60 }, uMe, uS: { value: maps.shade }, fogColor: { value: scene.fog.color }, fogDensity: { value: scene.fog.density } }, vertexShader: `attribute vec4 aI; attribute vec2 aK; uniform float uR; uniform vec3 uMe; uniform sampler2D uS; varying vec2 vU; varying vec3 vT; varying float vFogDepth; varying vec3 vFogV; void main() { vec2 d = cameraPosition.xz - aI.xz; float l = length(d), me = length(uMe.xz - aI.xz); d /= max(l, .01); vec3 r = vec3(d.y, 0., -d.x); float fl = aK.y > .5 ? 1. : -1.; vec3 w = aI.xyz + (r * position.x * fl + vec3(0., position.y, 0.)) * aI.w * step(uR, me); vec4 mvPosition = viewMatrix * vec4(w, 1.); vU = vec2((aK.x + (position.x + .5) * .98 + .01) / 6., position.y); float sh = texture2D(uS, (aI.xz + 400.5) / 801.).b; vT = mix(vec3(.4, .46, .58), vec3(1.), sh) * vec3(1.5, 1.38, .95) * (.82 + fract(aK.y * 7.) * .36); vFogDepth = length(mvPosition.xyz); vFogV = w - cameraPosition; gl_Position = projectionMatrix * mvPosition; }`,
      fragmentShader: `uniform sampler2D uT; varying vec2 vU; varying vec3 vT; uniform vec3 fogColor; uniform float fogDensity; varying float vFogDepth; varying vec3 vFogV; void main() { vec4 c = texture2D(uT, vU); if (c.a < .45) discard; gl_FragColor = vec4(c.rgb / max(c.a, .5) * vT, 1.);\n${THREE.ShaderChunk.fog_fragment.replace('#ifdef USE_FOG', '').replace('#endif', '')}\n #include <tonemapping_fragment>\n #include <colorspace_fragment>\n }`, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; scene.add(mesh); quality.board = m.uniforms.uR; }

  // ---------- grass blades round the player ----------
  const G = 34, blades = 26000, grass = (() => { const g = new THREE.InstancedBufferGeometry(), p = [], ix = []; for (let b = 0; b < 3; b++) { const a = b * 2.1 + 0.3, x = Math.cos(a), z = Math.sin(a), o = p.length / 3, bx = x * 0.09 * b, bz = z * 0.09 * b; for (const [s, y] of [[-1, 0], [1, 0], [-0.75, 0.5], [0.75, 0.5], [0, 1]]) p.push(bx + z * s * 0.016, y + b * 0.0001, bz - x * s * 0.016); ix.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4); } g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(p.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(ix); const I = new Float32Array(blades * 4); for (let i = 0; i < blades; i++) { I[i * 4] = rand() * G * 2; I[i * 4 + 1] = rand() * G * 2; I[i * 4 + 2] = rand() * 6.28; I[i * 4 + 3] = rand(); } g.setAttribute('aI', new THREE.InstancedBufferAttribute(I, 4)); g.instanceCount = blades;
    const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }); m.onBeforeCompile = sh => { Object.assign(sh.uniforms, { uTime: air.uTime, uMe, uH: { value: maps.height }, uMask: { value: maps.mask }, uS: { value: maps.shade }, uNoise }); sh.vertexShader = `attribute vec4 aI; uniform sampler2D uH, uMask, uS, uNoise; uniform float uTime; uniform vec3 uMe; varying vec3 vG; varying float vSh;\n` + sh.vertexShader.replace('#include <begin_vertex>', `vec2 q = aI.xy + floor((uMe.xz - aI.xy) / ${(G * 2).toFixed(1)} + .5) * ${(G * 2).toFixed(1)}; vec2 mu = (q + 400.5) / 801.; vec4 k = texture2D(uMask, mu), sd = texture2D(uS, mu); vec4 n1 = texture2D(uNoise, q * .013), n2 = texture2D(uNoise, q * .11); float dd = length(q - uMe.xz) / ${G.toFixed(1)}; float s = smoothstep(.3, .75, k.a + (n2.g - .5) * .5) * smoothstep(1., .72, dd) * (.55 + aI.w * .75) * (.55 + n2.r * .9); float hh = s * mix(.42, .62, k.r); float y = position.y; float ca = cos(aI.z), sa = sin(aI.z); vec3 pp = vec3(position.x * ca - position.z * sa, 0., position.x * sa + position.z * ca) * (.5 + s) * (1. + dd * 1.6); float gust = texture2D(uNoise, q * .012 - uTime * vec2(.028, .012)).r; vec2 bend = vec2(ca, sa) * .22 + vec2(.75, .3) * (gust * 1.1 - .2 + sin(uTime * 3. + aI.z + q.x) * .07); vec2 aw = q - uMe.xz; float pd = length(aw); bend += aw / max(pd, .05) * smoothstep(.95, .1, pd) * 1.8; pp.xz += bend * y * y * hh * .75; pp.y = y * hh * (1. - dot(bend, bend) * .1); float ty = texture2D(uH, mu).r; vec3 transformed = vec3(q.x, ty - .02, q.y) + pp; if (s < .03) transformed = vec3(0., -99., 0.);
      vec3 base = mix(vec3(.052, .088, .017), vec3(.05, .066, .02), k.r), tip = mix(vec3(.15, .25, .05), vec3(.29, .28, .09), clamp(n1.g * 1.5 - .45 + aI.w * .3, 0., 1.)); tip = mix(tip, vec3(.16, .2, .06), k.r * .7); vG = mix(base, tip, y) * (.72 + .56 * n1.r); vSh = sd.b;`).replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(vec3(sin(aI.z) * .35, 1., cos(aI.z) * .35));'); sh.fragmentShader = 'varying vec3 vG; varying float vSh;\n' + sh.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb = vG;').replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.;').replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;').replace('#include <aomap_fragment>', 'reflectedLight.directDiffuse *= vSh * 1.1; reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(.34, .42, .5);'); };
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.receiveShadow = true; scene.add(mesh); return mesh; })();

  // ---------- built things ----------
  const inst = (geo, mat, list, o = {}) => { const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((t, i) => { O.position.set(t.x, t.y, t.z); O.rotation.set(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0, 'YXZ'); O.scale.set(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1); O.updateMatrix(); m.setMatrixAt(i, O.matrix); }); m.castShadow = o.cast ?? true; m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); return m; };
  const bevel = (w, h, d, b) => { const s = new THREE.Shape(), x = w / 2 - b, y = d / 2 - b; s.moveTo(-x, -y); s.lineTo(x, -y); s.lineTo(x, y); s.lineTo(-x, y); s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: h - b * 2, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2 }); g.rotateX(-Math.PI / 2); g.translate(0, b - h, 0); g.computeVertexNormals(); return g; };
  const pave = stoneMaterial({ scale: 0.45, moss: 0.45, color: 0xd8d2c4 }), old = stoneMaterial({ scale: 0.3, moss: 0.85, color: 0xe0dacd }), plank = stoneMaterial({ layer: 7, scale: 0.7, moss: 0.25, color: 0xb59a7c });
  // lake platform: rings of worn flagstones on a stone drum
  { const b = BOSSES[1], L = [], unit = bevel(1, 0.5, 1, 0.045); for (let r = 1.2; r < b.r; r += 2.05) { const n = Math.max(5, Math.round(2 * Math.PI * r / 2.5)); for (let i = 0; i < n; i++) { const a = (i + (r % 2) * 0.3) / n * Math.PI * 2, w = 2 * Math.PI * r / n; L.push({ x: b.pos.x + Math.sin(a) * r, z: b.pos.z + Math.cos(a) * r, y: 1.2 + (rand() - 0.6) * 0.07, ry: a, rx: (rand() - 0.5) * 0.02, rz: (rand() - 0.5) * 0.02, sx: w - 0.06, sz: 1.98 }); } } inst(unit, pave, L, { cast: false }); const drum = new THREE.Mesh(new THREE.CylinderGeometry(b.r - 0.1, b.r + 1.6, 6.4, 64, 1), old); drum.position.set(b.pos.x, 0.82 - 3.2, b.pos.z); drum.receiveShadow = true; scene.add(drum);
    const E = [], n = 44; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; if (Math.abs(Math.sin(a) * b.r - b.r) < 1.2) continue; if (rand() < 0.16) continue; E.push({ x: b.pos.x + Math.sin(a) * (b.r + 0.35), z: b.pos.z + Math.cos(a) * (b.r + 0.35), y: 1.72 + rand() * 0.12, ry: a, rx: (rand() - 0.5) * 0.06, sx: 4.0, sy: 1.25, sz: 0.85 }); } inst(unit, old, E); const P = []; for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * Math.PI * 2; P.push([b.pos.x + Math.sin(a) * (b.r + 0.4), b.pos.z + Math.cos(a) * (b.r + 0.4), i % 3 === 0 ? 1.6 : i % 3 === 1 ? 5.4 : 3.4, 1.6]); } column(P);
    const x0 = b.pos.x + b.r - 1.2, x1 = LAKE.x + LAKE.r + 25, PL = []; for (let x = x0; x < x1; x += 0.46) PL.push({ x, z: b.pos.z + (rand() - 0.5) * 0.24, y: 1.2 + (rand() - 0.7) * 0.035, ry: (rand() - 0.5) * 0.03, rz: (rand() - 0.5) * 0.02, sx: 0.42, sy: 0.24, sz: 5.9 + rand() * 0.35 }); inst(unit, plank, PL); const post = new THREE.CylinderGeometry(0.17, 0.2, 6.6, 9), PO = [], BM = []; for (let x = x0 + 2; x < x1; x += 5) for (const s of [-1, 1]) { PO.push({ x, y: -1.0 + rand() * 0.15, z: b.pos.z + s * 2.95, rx: (rand() - 0.5) * 0.06, rz: (rand() - 0.5) * 0.06 }); addSolid(x, b.pos.z + s * 3.0, 0.1); } for (const s of [-1, 1]) BM.push({ x: (x0 + x1) / 2, y: 1.06, z: b.pos.z + s * 2.3, sx: x1 - x0, sy: 0.5, sz: 0.3 }); inst(post, plank, PO); inst(unit, plank, BM);
    // ropes between the posts
    const rp = new THREE.MeshStandardMaterial({ color: 0x8a744e, roughness: 1 }), curve = []; for (const s of [-1, 1]) { const q = []; for (let x = x0 + 2; x < x1 - 5; x += 5) for (let k = 0; k < 6; k++) q.push(new V3(x + k * 5 / 6, 2.05 - Math.sin(k / 6 * Math.PI) * 0.38, b.pos.z + s * 2.95)); const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(q), q.length * 2, 0.035, 5), rp); m.castShadow = true; scene.add(m); } }
  function column(P) { const g = new THREE.CylinderGeometry(0.56, 0.62, 1, 20, 1), cap = bevel(1.6, 0.4, 1.6, 0.08); { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 - 0.05 * Math.abs(Math.sin(a * 10)); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } g.computeVertexNormals(); } const S = [], K = []; for (const [x, z, h, y] of P) { const n = Math.ceil(h / 1.02); for (let i = 0; i < n; i++) S.push({ x: x + (rand() - 0.5) * 0.05, z: z + (rand() - 0.5) * 0.05, y: y + 0.4 + i * 1.02 + 0.5, ry: rand() * 6, rx: i === n - 1 ? (rand() - 0.5) * 0.12 : 0 }); K.push({ x, z, y: y + 0.4 }); if (h > 5) K.push({ x, z, y: y + 0.8 + n * 1.02 }); addSolid(x, z, 0.8); } inst(g, old, S); inst(cap, old, K); }
  // Centaur's peak: ring of standing stones, some with lintels, paving in the middle
  { const c = BOSSES[0], S = [], L = [], g = geoOf(SS.trunk), n = 16; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, x = c.pos.x + Math.sin(a) * c.r, z = c.pos.z + Math.cos(a) * c.r, h = 3.6 + (i * 7 % 4) * 0.75; if (Math.abs(x - roadX(z)) < 7 && z > c.pos.z) continue; S.push({ x, z, y: heightAt(x, z) + h * 0.72, ry: a, rx: (rand() - 0.5) * 0.12, rz: (rand() - 0.5) * 0.14, sx: h * 0.95, sy: h, sz: h * 0.95 }); addSolid(x, z, 1.5); } inst(g, old, S); const unit = bevel(1, 0.5, 1, 0.05); for (let r = 2; r < 15; r += 2.2) { const k = Math.round(2 * Math.PI * r / 2.4); for (let i = 0; i < k; i++) { if (rand() < 0.14 + r * 0.035) continue; const a = (i + r * 0.3) / k * Math.PI * 2, x = c.pos.x + Math.sin(a) * r, z = c.pos.z + Math.cos(a) * r; L.push({ x, z, y: heightAt(x, z) + 0.045 + (rand() - 0.5) * 0.05, ry: a + (rand() - 0.5) * 0.08, rx: (rand() - 0.5) * 0.04, rz: (rand() - 0.5) * 0.04, sx: 2.2 + rand() * 0.15, sz: 2.0 }); } } inst(unit, pave, L, { cast: false }); }
  // Dragon's nest: ribs of its prey and burnt trunks around the arena
  { const c = BOSSES[2], bone = new THREE.MeshStandardMaterial({ color: 0xcfc4a6, roughness: 0.75 }), R = [], q = [new V3(0, -0.5, 0), new V3(0.9, 1.6, 0), new V3(0.7, 3.3, 0), new V3(-0.5, 4.3, 0)], g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(q), 18, 0.13, 7); { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > 3.4) p.setZ(i, p.getZ(i) * (1 - (y - 3.4) * 0.9)); } g.computeVertexNormals(); } for (const [a, d, s0] of [[0.9, 44, 1], [2.7, 45, 0.75], [4.4, 46, 1.15]]) { const x = c.pos.x + Math.sin(a) * d, z = c.pos.z + Math.cos(a) * d; for (let i = 0; i < 6; i++) for (const s of [1, -1]) { const s2 = s0 * (1 - Math.abs(i - 2.2) * 0.12), px = x + Math.cos(a) * i * 1.3 * s0, pz = z - Math.sin(a) * i * 1.3 * s0; R.push({ x: px + Math.sin(a) * s * 1.3 * s0, z: pz + Math.cos(a) * s * 1.3 * s0, y: heightAt(px, pz) - 0.2, ry: a + (s > 0 ? -Math.PI / 2 : Math.PI / 2), rx: (rand() - 0.5) * 0.2, sx: s2, sy: s2, sz: s2 }); } } inst(g, bone, R); }
  // broken columns in the meadow: something stood here once
  { const P = []; for (const [cx, cz, r, n] of [[34, 8, 7, 7], [-52, 84, 6, 6], [120, -30, 7, 6], [-130, -60, 6, 5]]) for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r; P.push([x, z, [5.2, 1.1, 3.1, 5.2, 2.1, 0.9, 4][i % 7], heightAt(x, z) - 0.15]); } column(P); }

  // ---------- keep it alive ----------
  let last = new V3(1e9, 0, 0), sunAt = new V3();
  function scatter(f) { for (const s of near) { const r = s.o.r(), r2 = r * r, r1 = (s.o.r0?.() ?? -1), r3 = r1 < 0 ? -1 : r1 * r1; let c = 0; for (const t of s.list) { const dx = t.x - f.x, dz = t.z - f.z; const dd = dx * dx + dz * dz; if (dd > r2 || dd <= r3 || c >= s.max) continue; O.position.set(t.x, t.y - 0.04, t.z); O.rotation.set(0, t.ry, 0); O.scale.setScalar(t.s); O.updateMatrix(); O.matrix.toArray(s.m.instanceMatrix.array, c * 16); if (s.o.tint) { s.o.tint(t).toArray(s.m.instanceColor.array, c * 3); } c++; } s.m.count = c; s.m.instanceMatrix.needsUpdate = true; if (s.m.instanceColor) s.m.instanceColor.needsUpdate = true; } }
  return {
    sun, sky, grass, sea,
    tick(t, f, eye) {
      air.uTime.value = t; uMe.value.copy(f); quality.board.value = quality.trees; if (eye) sky.position.set(eye.x, 0, eye.z);
      if (Math.hypot(f.x - last.x, f.z - last.z) > 5 || quality.dirty) { quality.dirty = false; last.copy(f); scatter(f); lod(f); } else if ((t * 4 | 0) % 2 === 0) lod(f);
      grass.geometry.instanceCount = Math.round(blades * quality.grass); grass.visible = quality.grass > 0.02;
      // the shadow map follows you in whole-pixel steps, so shadow edges do not shimmer
      const R = quality.shadow, px = R * 2 / sun.shadow.mapSize.x; if (sun.shadow.camera.right !== R) { Object.assign(sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R }); sun.shadow.camera.updateProjectionMatrix(); }
      const rt = new V3().crossVectors(new V3(0, 1, 0), SUN).normalize(), up = new V3().crossVectors(SUN, rt), a = Math.round(f.dot(rt) / px) * px, b = Math.round(f.dot(up) / px) * px, c = f.dot(SUN); sunAt.copy(rt).multiplyScalar(a).addScaledVector(up, b).addScaledVector(SUN, c); sun.target.position.copy(sunAt); sun.position.copy(sunAt).addScaledVector(SUN, 95);
    },
  };
}

// ---------- map: painted from above with hill shading ----------
export function drawMapImage(px = 400) {
  const c = document.createElement('canvas'); c.width = c.height = px; const g = c.getContext('2d'), im = g.createImageData(px, px), L = [-0.6, 0.62, -0.5];
  for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) {
    const x = (i / px - 0.5) * SIZE, z = (j / px - 0.5) * SIZE, p = platformAt(x, z), h = heightAt(x, z), k = (j * px + i) * 4, e = 2, nx = heightAt(x - e, z) - heightAt(x + e, z), nz = heightAt(x, z - e) - heightAt(x, z + e), l = Math.hypot(nx, 2 * e, nz), s = clamp(0.35 + 0.85 * (nx * L[0] + 2 * e * L[1] + nz * L[2]) / l), n = noise2(x * 0.3, z * 0.3); let q;
    if (p !== null && h < p) q = [178, 160, 128]; else if (h < WATER) { const d = clamp(-h / 5), w = swampy(x, z) * sstep(LAKE.r + 45, LAKE.r + 5, Math.hypot(x - LAKE.x, z - LAKE.z)); q = [mix(mix(120, 96, w), mix(38, 44, w), d), mix(mix(178, 122, w), mix(84, 66, w), d), mix(mix(182, 92, w), mix(116, 52, w), d)]; }
    else { const w = swampy(x, z), hi = sstep(20, 42, h), sn = sstep(48, 58, h), bu = sstep(48, 26, Math.hypot(x - 260, z - 40)); q = [mix(118, 88, w), mix(132, 96, w), mix(68, 56, w)]; q = q.map((v, a) => mix(v, [138, 128, 114][a], hi)); q = q.map((v, a) => mix(v, [236, 240, 244][a], sn)); q = q.map((v, a) => mix(v, [62, 50, 44][a], bu)); if (z < -66 && z > -272 && Math.abs(x - roadX(z)) < 5) q = [196, 172, 128]; if (h < 1.1 && w < 0.5) q = [214, 196, 150]; q = q.map(v => v * (0.5 + s * 0.75) * (0.94 + n * 0.12)); }
    im.data[k] = q[0]; im.data[k + 1] = q[1]; im.data[k + 2] = q[2]; im.data[k + 3] = 255;
  }
  g.putImageData(im, 0, 0); return c;
}
