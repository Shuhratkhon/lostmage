// Fire, smoke, sparks, dust and water spray: one pooled particle system drawn by one shader,
// plus the beam, glowing cores, shock rings and the light that fire throws on the world.
import * as THREE from 'three';
import { fbm2 } from './art/noise.js';

const MAX = 6000, R = Math.random;
export const noiseTex = (() => { const S = 128, d = new Uint8Array(S * S * 4); for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const k = (j * S + i) * 4; d[k] = Math.min(255, Math.max(0, (fbm2(i / S * 4, j / S * 4, 4, 4) - 0.2) * 425)); d[k + 1] = fbm2(i / S * 8 + 5, j / S * 8, 4, 8) * 255; d[k + 3] = 255; } const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; })();
const uTime = { value: 0 };
// kinds: 0 fire, 1 spark, 2 smoke, 3 coloured magic, 4 breath fire (keeps its speed), 5 dust, 6 water
export class Fire {
  constructor(scene) {
    this.scene = scene; this.n = 0; const F = k => new Float32Array(MAX * k);
    this.p = F(3); this.v = F(3); this.col = F(3); this.life = F(1); this.max = F(1); this.size = F(1); this.seed = F(1); this.kind = new Uint8Array(MAX);
    const g = this.geo = new THREE.BufferGeometry(), at = (n, k) => { const a = new THREE.BufferAttribute(F(k), k).setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
    this.aP = at('position', 3); this.aC = at('aC', 3); this.aS = at('aS', 4);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { scale: { value: 800 }, uN: { value: noiseTex } },
      vertexShader: `attribute vec3 aC; attribute vec4 aS; varying vec3 vC; varying vec4 vS; uniform float scale; void main() { vC = aC; vS = aS; vec4 mv = modelViewMatrix * vec4(position, 1.); gl_PointSize = min(aS.x * scale / max(-mv.z, .05), 900.); gl_Position = projectionMatrix * mv; if (-mv.z < .4) gl_PointSize = 0.; }`,
      fragmentShader: `uniform sampler2D uN; varying vec3 vC; varying vec4 vS;
      void main() { float age = vS.y, seed = vS.z, k = floor(vS.w + .5); vec2 d = gl_PointCoord - .5; float r = length(d) * 2.; if (r > 1.) discard; float a = seed * 6.28 + age * (seed - .5) * 3.; mat2 m = mat2(cos(a), -sin(a), sin(a), cos(a)); vec2 q = m * d; vec2 n = texture2D(uN, q * .55 + seed * 7. + vec2(0., age * .35)).rg; float nn = n.r * .65 + n.g * .35; vec3 c; float al, em;
        if (k < .5 || k > 3.5 && k < 4.5) { float b = (1. - r) * 1.55 + (nn - .5) * 1.9 - age * 1.15; al = smoothstep(0., .42, b); float h = clamp(b * 1.05 + .12 - age * .55, 0., 1.); c = mix(vec3(.55, .035, .004), vec3(2.6, .62, .06), smoothstep(0., .45, h)); c = mix(c, vec3(5.2, 2.7, .85), smoothstep(.45, 1., h)); em = .62 * al; c *= al; }
        else if (k < 1.5) { al = smoothstep(1., .1, r); c = mix(vec3(7., 3.6, 1.1), vec3(3., .5, .05), age) * al * (1. - age * age); em = al * .4; }
        else if (k < 2.5) { al = smoothstep(.0, .75, (1. - r) * 1.3 + (nn - .5) * 1.4) * .5 * (1. - age) * smoothstep(0., .12, age); c = mix(vec3(.07, .06, .055), vec3(.2, .2, .21), age + (d.y < 0. ? .2 : 0.)) * al; em = al; }
        else if (k < 3.5) { float b = (1. - r) * 1.5 + (nn - .5) * 1.5 - age * 1.; al = smoothstep(0., .45, b); c = mix(vC * 1.1, vC * 1.9 + .55, smoothstep(.6, 1.4, b)) * al; em = al * .5; }
        else if (k < 5.5) { al = smoothstep(.05, .8, (1. - r) * 1.2 + (nn - .5) * 1.5) * .42 * (1. - age) * smoothstep(0., .1, age); c = vC * (.75 + .5 * nn - d.y * .5) * al; em = al; }
        else { float b = (1. - r) * 1.3 + (nn - .5) * 2.2 - age * .5; al = smoothstep(.2, .6, b) * .8 * (1. - age * age); c = vec3(.72, .82, .86) * (.8 + nn * .5) * al; em = al; }
        gl_FragColor = vec4(c, em); }`,
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 5; scene.add(this.points);
    // two real lights that follow the brightest flames
    this.lamps = [0, 1].map(() => { const l = new THREE.PointLight(0xff8a3a, 0, 26, 1.7); scene.add(l); return l; }); this.asks = []; this.rings = [];
  }
  add(x, y, z, vx, vy, vz, life, size, kind = 0, col = null) {
    if (this.n >= MAX) return; const i = this.n++, j = i * 3; this.p[j] = x; this.p[j + 1] = y; this.p[j + 2] = z; this.v[j] = vx; this.v[j + 1] = vy; this.v[j + 2] = vz; this.life[i] = this.max[i] = life; this.size[i] = size; this.kind[i] = kind; this.seed[i] = R();
    if (col) { this.col[j] = col.r; this.col[j + 1] = col.g; this.col[j + 2] = col.b; }
  }
  light(pos, power, color = 0xff8a3a) { this.asks.push([pos.x, pos.y, pos.z, power, color]); }
  // a burning flame at a point (call every frame)
  flame(pos, size, dt, rate = 120, col = null, vel = null) {
    let k = rate * dt * 0.55; for (; k > 0; k--) if (R() < k) this.add(pos.x + (R() - 0.5) * size * 0.7, pos.y + (R() - 0.5) * size * 0.5, pos.z + (R() - 0.5) * size * 0.7, (R() - 0.5) * 0.5 + (vel?.x ?? 0), size * (2 + R() * 3) + (vel?.y ?? 0), (R() - 0.5) * 0.5 + (vel?.z ?? 0), 0.28 + R() * 0.35, size * (1.7 + R() * 1.5), col ? 3 : 0, col);
    if (!col && R() < dt * 9) this.add(pos.x, pos.y, pos.z, (R() - 0.5) * 1.6, 1 + R() * 2.2, (R() - 0.5) * 1.6, 0.6 + R() * 0.7, 0.045, 1);
  }
  burst(pos, size, count = 60, col = null) {
    for (let i = 0; i < count; i++) { const a = R() * 6.28, b = Math.acos(R() * 2 - 1), s = size * (2 + R() * 8), sx = Math.sin(b); this.add(pos.x, pos.y, pos.z, sx * Math.cos(a) * s, Math.cos(b) * s * 0.7 + size * 2, sx * Math.sin(a) * s, 0.35 + R() * 0.55, size * (1.5 + R() * 2.4), col ? 3 : 0, col); }
    if (!col) for (let i = 0; i < count / 3; i++) this.add(pos.x, pos.y + size * 0.5, pos.z, (R() - 0.5) * size * 6, size * (2 + R() * 4), (R() - 0.5) * size * 6, 1.3 + R() * 1.5, size * (2.5 + R() * 2.5), 2);
    for (let i = 0; i < count / 2; i++) { const a = R() * 7, u = R(); this.add(pos.x, pos.y, pos.z, Math.cos(a) * size * 18 * u, size * 14 * R(), Math.sin(a) * size * 18 * u, 0.5 + R() * 0.9, 0.05 + size * 0.05, 1); }
    this.flash(pos, 60 * size, col ? col.getHex() : 0xff8a3a);
  }
  sparks(pos, size, count = 40) { for (let i = 0; i < count; i++) { const a = R() * 7, u = 0.3 + R() * 0.7; this.add(pos.x, pos.y, pos.z, Math.cos(a) * size * 13 * u, size * (1 + R() * 9), Math.sin(a) * size * 13 * u, 0.5 + R() * 0.9, 0.05 + R() * 0.05, 1); } for (let i = 0; i < count / 3; i++) { const a = R() * 7; this.add(pos.x, pos.y, pos.z, Math.cos(a) * size * 9, (R() - 0.3) * 2, Math.sin(a) * size * 9, 0.3 + R() * 0.25, size * (1 + R()), 0); } this.flash(pos, 30, 0xffa040); }
  dust(pos, size, col = DUST) { const n = Math.min(40, 6 + size * 5); for (let i = 0; i < n; i++) { const a = R() * 7, u = 0.4 + R(); this.add(pos.x + Math.cos(a) * size * 0.25, pos.y + R() * 0.2 * size, pos.z + Math.sin(a) * size * 0.25, Math.cos(a) * u * (1 + size * 0.7), 0.4 + R() * 0.5 * size, Math.sin(a) * u * (1 + size * 0.7), 0.8 + R() * 1.2, size * (0.5 + R() * 0.6), 5, col); } }
  splash(pos, size) { for (let i = 0; i < 60 * size; i++) { const a = R() * 7, u = R(); this.add(pos.x + Math.cos(a) * size * u, pos.y, pos.z + Math.sin(a) * size * u, Math.cos(a) * u * 5 * size, (3 + R() * 8) * size ** 0.6, Math.sin(a) * u * 5 * size, 0.6 + R() * 0.9, (0.25 + R() * 0.6) * size ** 0.6, 6); } }
  flash(pos, power, color = 0xff8a3a) { this.fl = { x: pos.x, y: pos.y + 0.4, z: pos.z, p: power, c: color, a: 1 }; }
  // a shock ring that spreads and fades
  ring(pos, r, color = 0xff8a3a, dur = 0.55) { const m = new THREE.Mesh(RING, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uC: { value: new THREE.Color(color) }, uA: { value: 1 }, uN: { value: noiseTex } }, vertexShader: 'varying vec2 vU; void main() { vU = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 vU; uniform vec3 uC; uniform float uA; uniform sampler2D uN; void main() { float r = length(vU), n = texture2D(uN, vU * .7).r; float a = smoothstep(.55, .95, r) * smoothstep(1., .93, r) * (.4 + n); gl_FragColor = vec4(uC * 2.6 * a * uA, 1.); }' })); m.rotation.x = -Math.PI / 2; m.position.set(pos.x, pos.y, pos.z); m.renderOrder = 4; this.scene.add(m); this.rings.push({ m, r, t: 0, dur }); }
  update(dt) {
    uTime.value += dt; const { p, v, col } = this, P = this.aP.array, C = this.aC.array, S = this.aS.array, dr = [0.94, 0.985, 0.95, 0.96, 0.995, 0.93, 0.99].map(d => Math.pow(d, dt * 60)), gr = [1.5, -7, 0.8, 0, 0.6, 0.1, -10], sh = [0.5, -0.5, 1.6, -0.35, 2.3, 1.9, 0.5]; let j = 0;
    for (let i = 0; i < this.n; i++) {
      const l = this.life[i] - dt; if (l <= 0) continue; const k = this.kind[i], a = i * 3, b = j * 3, d = dr[k];
      const vx = v[a] * d, vy = v[a + 1] * d + gr[k] * dt, vz = v[a + 2] * d; v[b] = vx; v[b + 1] = vy; v[b + 2] = vz; P[b] = p[b] = p[a] + vx * dt; P[b + 1] = p[b + 1] = p[a + 1] + vy * dt; P[b + 2] = p[b + 2] = p[a + 2] + vz * dt; C[b] = col[b] = col[a]; C[b + 1] = col[b + 1] = col[a + 1]; C[b + 2] = col[b + 2] = col[a + 2];
      this.life[j] = l; const m = this.max[j] = this.max[i], z = this.size[j] = this.size[i]; this.kind[j] = k; this.seed[j] = this.seed[i]; const t = 1 - l / m, q = j * 4; S[q] = z * (1 + sh[k] * t); S[q + 1] = t; S[q + 2] = this.seed[j]; S[q + 3] = k; j++;
    }
    this.n = j; this.geo.setDrawRange(0, j); this.aP.needsUpdate = this.aC.needsUpdate = this.aS.needsUpdate = true;
    if (this.fl) { this.fl.a *= Math.exp(-dt * 9); this.asks.push([this.fl.x, this.fl.y, this.fl.z, this.fl.p * this.fl.a, this.fl.c]); if (this.fl.a < 0.02) this.fl = null; }
    this.asks.sort((a, b) => b[3] - a[3]); this.lamps.forEach((L, i) => { const a = this.asks[i]; if (a) { L.position.set(a[0], a[1], a[2]); L.color.set(a[4]); L.intensity = a[3] * (0.85 + R() * 0.3); } else L.intensity *= Math.exp(-dt * 14); }); this.asks.length = 0;
    for (let i = this.rings.length - 1; i >= 0; i--) { const r = this.rings[i]; r.t += dt / r.dur; const e = 1 - (1 - Math.min(1, r.t)) ** 3; r.m.scale.setScalar(Math.max(0.01, r.r * e)); r.m.material.uniforms.uA.value = (1 - r.t) ** 1.5; if (r.t >= 1) { this.scene.remove(r.m); r.m.material.dispose(); this.rings.splice(i, 1); } }
  }
}
const DUST = new THREE.Color(0x9a8468), RING = new THREE.RingGeometry(0.5, 1, 56, 1);

// burning ball: molten core with moving cracks, for thrown fire and pet shots
const CORE = `uniform float uTime; uniform vec3 uC; uniform sampler2D uN; varying vec3 vP, vN, vV; void main() { vec3 p = normalize(vP); float n = texture2D(uN, p.xy * .6 + p.z * .3 + uTime * vec2(.25, .5)).r * .6 + texture2D(uN, p.yz * 1.1 - uTime * .4).g * .55; float f = pow(1. - abs(dot(normalize(vN), normalize(vV))), 2.); vec3 c = mix(uC * .8, uC * 2.5 + vec3(2.2, 1.6, .8), smoothstep(.35, .8, n)); gl_FragColor = vec4(c + uC * f * 2., 1.); }`;
const coreGeo = new THREE.IcosahedronGeometry(1, 3), cores = new Map();
export function coreMesh(r, color = 0xff6a14) { if (!cores.has(color)) cores.set(color, new THREE.ShaderMaterial({ uniforms: { uTime, uC: { value: new THREE.Color(color) }, uN: { value: noiseTex } }, vertexShader: 'varying vec3 vP, vN, vV; void main() { vP = position; vN = normalMatrix * normal; vec4 m = modelViewMatrix * vec4(position, 1.); vV = -m.xyz; gl_Position = projectionMatrix * m; }', fragmentShader: CORE })); const m = new THREE.Mesh(coreGeo, cores.get(color)); m.scale.setScalar(r); return m; }

// the beam: a twisting jet of white-hot fire inside a wider orange sheath
export function makeBeam(scene) {
  const g = new THREE.CylinderGeometry(1, 1, 1, 20, 24, true); g.translate(0, 0.5, 0); g.rotateX(Math.PI / 2);
  const mat = (w, c0, c1, gain) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uTime, uL: { value: 10 }, uW: { value: w }, uN: { value: noiseTex }, uA: { value: 1 } }, vertexShader: 'uniform float uTime, uL, uW; varying vec3 vN, vV; varying vec2 vU; void main() { vec3 p = position; float z = p.z * uL, a = atan(p.y, p.x); float w = uW * (.35 + .65 * smoothstep(0., .9, z)) * (1. + .22 * sin(z * 2.6 - uTime * 26. + a * 2.) + .12 * sin(z * 6.1 - uTime * 41.)) * (1. + p.z * .35); vU = vec2(a / 6.283, z); vec4 m = modelViewMatrix * vec4(p.xy * w, z, 1.); vN = normalMatrix * vec3(normal.xy, 0.); vV = -m.xyz; gl_Position = projectionMatrix * m; }', fragmentShader: `uniform float uTime, uL, uA; uniform sampler2D uN; varying vec3 vN, vV; varying vec2 vU; void main() { float f = abs(dot(normalize(vN), normalize(vV))), n = texture2D(uN, vec2(vU.x * 2. + vU.y * .15, vU.y * .22 - uTime * 2.6)).r; float a = smoothstep(.08, .8, f * (.45 + n)) * smoothstep(uL, uL - .8, vU.y) * uA; vec3 c = mix(vec3(${c0}), vec3(${c1}), smoothstep(.35, 1., f * .6 + n * .55)); gl_FragColor = vec4(c * a * ${gain}, a * .55); }` });
  const outer = new THREE.Mesh(g, mat(1, '1.6, .22, .02', '3.4, 1.1, .15', '1.')), inner = new THREE.Mesh(g, mat(0.42, '4., 1.7, .4', '7., 5.2, 2.6', '1.')), grp = new THREE.Group(); outer.renderOrder = 6; inner.renderOrder = 7; outer.frustumCulled = inner.frustumCulled = false; grp.add(outer, inner); grp.visible = false; scene.add(grp); let a = 0, live = false;
  return {
    set(from, dir, len, w) { live = true; grp.visible = true; grp.position.copy(from); grp.lookAt(from.clone().add(dir)); for (const m of [outer, inner]) m.material.uniforms.uL.value = len; outer.material.uniforms.uW.value = w * 1.25 * a; inner.material.uniforms.uW.value = w * 0.5 * a; },
    tick(dt) { a += ((live ? 1 : 0) - a) * (1 - Math.exp(-dt * 14)); if (a < 0.03) grp.visible = false; for (const m of [outer, inner]) m.material.uniforms.uA.value = a; live = false; },
    hide() { },
  };
}
