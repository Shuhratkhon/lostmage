// Turns worker output into three.js textures, materials and skinned creatures.
import * as THREE from 'three';
import { DETAIL_SIZE, DETAIL_LAYERS, GROUND, GROUND_SIZE } from './texgen.js';

// ---------- worker pool ----------
const N = Math.max(2, Math.min(6, (navigator.hardwareConcurrency || 4) - 2)), pool = [], queue = [], waiting = new Map();
let nid = 0;
export const progress = { done: 0, total: 0, on: null };
function pump() { for (const w of pool) if (!w.busy && queue.length) { const j = queue.shift(); w.busy = true; w.postMessage(j); } }
// finished work is kept in the browser, so the second visit loads almost at once
const VERSION = 'art-9' + new URL(import.meta.url).search, noCache = /nocache/.test(location.search);
const db = noCache ? Promise.resolve(null) : new Promise(ok => { try { const q = indexedDB.open('lostmage-art', 1); q.onupgradeneeded = () => q.result.createObjectStore('a'); q.onsuccess = () => { const d = q.result; try { const st = d.transaction('a', 'readwrite').objectStore('a'), v = st.get('version'); v.onsuccess = () => { if (v.result !== VERSION) { st.clear(); st.put(VERSION, 'version'); } }; } catch { } ok(d); }; q.onerror = q.onblocked = () => ok(null); setTimeout(() => ok(null), 2500); } catch { ok(null); } });
const ask = (d, f, mode) => new Promise(ok => { try { const q = f(d.transaction('a', mode).objectStore('a')); q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); } catch { ok(null); } });
const bump = () => { progress.done++; progress.on?.(progress.done / progress.total); };
export async function run(job, name) {
  progress.total++; const key = job + ':' + (typeof name === 'object' && name?.H ? 'all' : JSON.stringify(name ?? 0)), d = await db, old = d && await ask(d, s => s.get(key), 'readonly'); if (old) { bump(); return old; }
  const r = await work(job, name); bump(); if (d) ask(d, s => s.put(r, key), 'readwrite'); return r;
}
function work(job, name) {
  if (!pool.length) for (let i = 0; i < N; i++) {
    const w = new Worker(new URL('./worker.js' + new URL(import.meta.url).search, import.meta.url), { type: 'module' });
    w.onmessage = e => { w.busy = false; const [ok, no] = waiting.get(e.data.id); waiting.delete(e.data.id); e.data.error ? no(new Error(e.data.error)) : ok(e.data.r); pump(); };
    w.onerror = e => { console.error('art worker', e.message, e.filename, e.lineno); };
    pool.push(w);
  }
  return new Promise((ok, no) => { const id = ++nid; waiting.set(id, [ok, no]); queue.push({ id, job, name }); pump(); });
}
export const freeWorkers = () => { pool.forEach(w => w.terminate()); pool.length = 0; };

// ---------- textures ----------
function arrayTex(data, S, layers, srgb) {
  const t = new THREE.DataArrayTexture(data, S, S, layers);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true; return t;
}
export const detailTex = arrayTex(new Uint8Array(DETAIL_SIZE * DETAIL_SIZE * 4 * DETAIL_LAYERS).fill(128), DETAIL_SIZE, DETAIL_LAYERS);
export const detailReady = run('detail').then(r => { detailTex.image.data = r.data; detailTex.needsUpdate = true; });
const gA = new Uint8Array(GROUND_SIZE * GROUND_SIZE * 4 * GROUND.length), gN = new Uint8Array(gA.length);
export const groundA = arrayTex(gA, GROUND_SIZE, GROUND.length, true), groundN = arrayTex(gN, GROUND_SIZE, GROUND.length);
export const groundReady = Promise.all(GROUND.map((_, i) => run('ground', i).then(r => { gA.set(r.A, i * r.A.length); gN.set(r.N, i * r.N.length); }))).then(() => { groundA.needsUpdate = groundN.needsUpdate = true; });

// hair strands: 4 strips side by side, alpha at the tips
export const hairTex = (() => {
  const W = 512, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.clearRect(0, 0, W, H);
  let s = 3; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 4; k++) for (let i = 0; i < 70; i++) {
    const x0 = k * 128 + 10 + r() * 108, x1 = k * 128 + 14 + (x0 - k * 128 - 10) * 0.75 + r() * 26, L = H * (0.55 + r() * 0.45), v = 130 + r() * 125;
    g.strokeStyle = `rgba(${v},${v},${v},1)`; g.lineWidth = 1.2 + r() * 3.2; g.beginPath(); g.moveTo(x0, 0); g.quadraticCurveTo(x0 + (r() - 0.5) * 14, L * 0.6, Math.min(k * 128 + 122, x1), L); g.stroke();
  }
  // fill colour under transparent pixels so edges do not go dark
  const d = g.getImageData(0, 0, W, H); for (let i = 0; i < d.data.length; i += 4) if (d.data[i + 3] < 255) { const a = d.data[i + 3] / 255; for (let q = 0; q < 3; q++) d.data[i + q] = d.data[i + q] * a + 170 * (1 - a); }
  const t = new THREE.DataTexture(new Uint8Array(d.data.buffer), W, H); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.flipY = true; t.anisotropy = 4; t.needsUpdate = true; return t;
})();

// ---------- materials ----------
// One material for every sculpted surface. Colour, shine and surface kind come from the
// mesh; fine relief (pores, weave, scales...) is projected from three sides in rest pose,
// so it sticks to the body while it moves.
export function bodyMaterial(o = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, side: o.side ?? THREE.FrontSide, transparent: !!o.transparent, envMapIntensity: 1 });
  m.userData.u = { uDetail: { value: detailTex }, uGlow: { value: o.glow ?? 1 }, uTint: { value: new THREE.Color(1, 1, 1) }, uHit: { value: 0 }, uScale: { value: o.scale ?? 1 }, uFade: { value: 1 } };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, m.userData.u);
    sh.vertexShader = `attribute vec4 aCol; attribute vec4 aM0; attribute vec4 aM1;
      varying vec4 vCol; flat varying vec4 vM0; varying vec4 vM1; varying vec3 vR, vRN; varying mat3 vToView;
      ` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vCol = vec4(pow(aCol.rgb, vec3(2.2)), aCol.a); vM0 = aM0; vM1 = aM1; vR = position; vRN = normal;`)
      .replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>
      #ifdef USE_SKINNING
        vToView = normalMatrix * mat3(skinMatrix);
      #else
        vToView = normalMatrix;
      #endif`);
    sh.fragmentShader = `precision highp sampler2DArray; uniform sampler2DArray uDetail; uniform float uGlow, uHit, uScale, uFade; uniform vec3 uTint;
      varying vec4 vCol; flat varying vec4 vM0; varying vec4 vM1; varying vec3 vR, vRN; varying mat3 vToView;
      vec4 gD; vec3 gPert;
      void detailAt() {
        float s = vM1.x / 4. * uScale, l = floor(vM0.x + .5); vec3 w = pow(abs(vRN), vec3(4.)); w /= w.x + w.y + w.z; vec3 p = vR * s;
        vec4 a = texture(uDetail, vec3(p.zy, l)), b = texture(uDetail, vec3(p.xz, l)), c = texture(uDetail, vec3(p.xy, l));
        gD = a * w.x + b * w.y + c * w.z;
        a.xy = a.xy * 2. - 1.; b.xy = b.xy * 2. - 1.; c.xy = c.xy * 2. - 1.;
        gPert = (vec3(0., a.y, a.x) * w.x + vec3(b.x, 0., b.y) * w.y + vec3(c.x, c.y, 0.) * w.z) * vM1.y / 60.;
      }
      ` + sh.fragmentShader
      .replace('#include <map_fragment>', `detailAt(); diffuseColor.rgb = vCol.rgb * uTint * (0.62 + 0.62 * gD.z); diffuseColor.a = uFade;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = clamp(vM0.y / 255. + (.5 - gD.w) * .35, .06, 1.);`)
      .replace('#include <metalnessmap_fragment>', `float metalnessFactor = vM0.z / 255.;`)
      .replace('#include <normal_fragment_maps>', `normal = normalize(normal + (vToView * gPert) * (gl_FrontFacing ? 1. : -1.));`)
      .replace('#include <aomap_fragment>', `
        float ao = vCol.a; reflectedLight.indirectDiffuse *= ao * mix(vec3(1.), vec3(1.12, .98, .92), (1. - ao)); reflectedLight.indirectSpecular *= ao * ao; reflectedLight.directDiffuse *= mix(.55, 1., ao); reflectedLight.directSpecular *= ao;
        // light glowing through thin parts (ears, wings, noses)
        reflectedLight.directDiffuse += diffuseColor.rgb * vM1.z / 255. * vec3(1., .55, .4) * directLight.color * .16 * (.4 + .6 * pow(1. - abs(dot(normal, normalize(vViewPosition))), 2.));`)
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += vCol.rgb * vM0.w / 255. * 5. * uGlow + vec3(1., .12, .04) * uHit;`);
    if (o.flash) o.flash(sh);
  };
  m.customProgramCacheKey = () => 'body';
  m.defines = { ...m.defines };
  return m;
}
export function hairMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.68, metalness: 0, side: THREE.DoubleSide, alphaTest: 0.35 });
  m.userData.u = { uHair: { value: hairTex }, uTint: { value: new THREE.Color(1, 1, 1) }, uHit: { value: 0 } };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, m.userData.u);
    sh.vertexShader = 'attribute vec4 aCol; varying vec4 vCol; varying vec2 vHuv;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vCol = vec4(pow(aCol.rgb, vec3(2.2)), aCol.a); vHuv = uv;');
    sh.fragmentShader = 'uniform sampler2D uHair; uniform vec3 uTint; uniform float uHit; varying vec4 vCol; varying vec2 vHuv;\n' + sh.fragmentShader
      .replace('#include <map_fragment>', 'vec4 hx = texture2D(uHair, vHuv); diffuseColor = vec4(vCol.rgb * uTint * hx.r * 1.25, hx.a);')
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vCol.a; reflectedLight.directDiffuse *= mix(.5, 1., vCol.a); reflectedLight.indirectSpecular *= vCol.a * .3; reflectedLight.directSpecular *= vCol.a * .6;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(1., .12, .04) * uHit;');
  };
  m.customProgramCacheKey = () => 'hair';
  return m;
}

// ---------- creatures ----------
function geo(g) {
  const b = new THREE.BufferGeometry();
  b.setAttribute('position', new THREE.BufferAttribute(g.position, 3)); b.setAttribute('normal', new THREE.BufferAttribute(g.normal, 3));
  b.setAttribute('aCol', new THREE.BufferAttribute(g.color, 4, true));
  if (g.aM0) { b.setAttribute('aM0', new THREE.BufferAttribute(g.aM0, 4)); b.setAttribute('aM1', new THREE.BufferAttribute(g.aM1, 4)); }
  if (g.uv) b.setAttribute('uv', new THREE.BufferAttribute(g.uv, 2));
  b.setAttribute('skinIndex', new THREE.BufferAttribute(g.skinIndex, 4)); b.setAttribute('skinWeight', new THREE.BufferAttribute(g.skinWeight, 4));
  b.setIndex(new THREE.BufferAttribute(g.index, 1)); b.computeBoundingSphere(); b.computeBoundingBox(); return b;
}
const cache = new Map();
export function sculpt(name) {
  if (!cache.has(name)) cache.set(name, run('sculpt', name).then(r => ({ name, bones: r.bones, info: r.info ?? {}, body: geo(r.body), hair: r.hair && geo(r.hair), ms: r.ms })));
  return cache.get(name);
}
// bones rest with no rotation, so poses are simple angles around the body axes
export function makeBones(defs) {
  const bones = defs.map(d => { const b = new THREE.Bone(); b.name = d.name; return b; });
  defs.forEach((d, i) => { const p = d.parent >= 0 ? defs[d.parent].p : [0, 0, 0]; bones[i].position.set(d.p[0] - p[0], d.p[1] - p[1], d.p[2] - p[2]); if (d.parent >= 0) bones[d.parent].add(bones[i]); });
  return bones;
}
// one living copy of a sculpt: { root, bones: {name: Bone}, body, hair, mats }
export function instance(art, o = {}) {
  const root = new THREE.Group(), list = makeBones(art.bones), by = {}; list.forEach(b => (by[b.name] = b)); list.forEach((b, i) => { if (art.bones[i].parent < 0) root.add(b); });
  root.updateMatrixWorld(true);
  const sk = new THREE.Skeleton(list), mats = [];
  const mk = (g, m) => { const s = new THREE.SkinnedMesh(g, m); s.bind(sk, new THREE.Matrix4()); s.castShadow = s.receiveShadow = true; s.frustumCulled = o.cull ?? true; if (o.pad) { const b = g.boundingSphere.clone(); b.radius *= o.pad; s.boundingSphere = b; } else { s.boundingSphere = g.boundingSphere.clone(); s.boundingSphere.radius *= 1.6; } root.add(s); mats.push(m); return s; };
  const body = mk(art.body, bodyMaterial(o)), hair = art.hair ? mk(art.hair, hairMaterial()) : null;
  const I = { root, bones: by, list, body, hair, mats, art, far: false };
  if (o.lo) { // the simple mesh casts the shadow, and stands in for the detailed one far away
    const lo = new THREE.SkinnedMesh(o.lo.body, mats[0]); lo.bind(sk, new THREE.Matrix4()); lo.castShadow = lo.receiveShadow = true; lo.boundingSphere = body.boundingSphere.clone(); lo.frustumCulled = o.cull ?? true; root.add(lo); I.lo = lo;
    lo.onBeforeShadow = () => { lo.geometry.setDrawRange(0, Infinity); }; lo.onBeforeRender = () => { lo.geometry.setDrawRange(0, I.far ? Infinity : 0); };
    body.castShadow = false; if (hair) hair.castShadow = !!o.hairShadow;
    I.setFar = f => { I.far = f; body.visible = !f; if (hair) hair.visible = !f || !!o.keepHair; };
  }
  return I;
}
