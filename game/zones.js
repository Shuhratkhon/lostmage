// Grey warning areas on the ground: they show exactly where a boss attack will hurt.
// The shader uses the same maths as the damage checks in encounters.js, so what you see is what hits.
import * as THREE from 'three';
import { groundAt, WATER } from './world.js';
const SEG = 44, vs = 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }', fs = `
  uniform int uKind; uniform vec3 uA, uD; uniform vec4 uS; uniform float uO, uK; varying vec3 vP;
  void main() {
    float d; // metres to the edge, negative inside
    if (uKind == 0) d = length(vP.xz - uA.xz) - uS.x; // circle
    else if (uKind == 1) { vec2 v = vP.xz - uA.xz; float al = dot(v, uD.xz), si = abs(dot(v, vec2(uD.z, -uD.x))); d = max(si - uS.y, max(-al, al - uS.x)); } // box: length, half width
    else if (uKind == 2) { vec2 v = vP.xz - uA.xz; d = length(v - uD.xz * clamp(dot(v, uD.xz), 0., uS.x)) - uS.y; } // a run: length, radius
    else { vec3 v = vP + vec3(0., uS.w, 0.) - uA; float al = dot(v, uD); d = max(length(v - uD * al) - uS.y - al * uS.z, max(-al, al - uS.x)); } // a stream through the air: length, radius, widening, body height
    float inside = smoothstep(.08, -.3, d), line = smoothstep(-.42, -.2, d) * inside;
    gl_FragColor = vec4(mix(vec3(.04, .04, .045), vec3(.3, .3, .32), line * .75), inside * (.38 + .16 * uK) * uO);
    if (gl_FragColor.a < .004) discard;
  }`;
export function makeZones(scene) {
  const pool = [], live = new Map();
  function build() {
    const g = new THREE.PlaneGeometry(1, 1, SEG, SEG), m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, uniforms: { uKind: { value: 0 }, uA: { value: new THREE.Vector3() }, uD: { value: new THREE.Vector3() }, uS: { value: new THREE.Vector4() }, uO: { value: 0 }, uK: { value: 0 } } }));
    m.frustumCulled = false; m.renderOrder = 2; m.visible = false; scene.add(m); return m;
  }
  function drape(m, x0, z0, x1, z1) { // lay the sheet over the ground
    x0 = Math.floor(x0); z0 = Math.floor(z0); x1 = Math.ceil(x1); z1 = Math.ceil(z1); const id = [x0, z0, x1, z1].join(); if (m.userData.id === id) return; m.userData.id = id;
    const p = m.geometry.attributes.position; for (let j = 0, k = 0; j <= SEG; j++) for (let i = 0; i <= SEG; i++, k++) { const x = x0 + (x1 - x0) * i / SEG, z = z0 + (z1 - z0) * j / SEG; p.setXYZ(k, x, Math.max(WATER, groundAt(x, z)) + 0.07, z); } p.needsUpdate = true;
  }
  // call every frame while the danger lasts; when the calls stop, the area fades away. soon: 0 (just started) .. 1 (hits now)
  function mark(key, kind, a, dir, size, soon) {
    let m = live.get(key); if (!m) { m = pool.pop() ?? build(); live.set(key, m); m.visible = true; m.material.uniforms.uO.value = 0; m.userData.id = ''; } m.userData.on = true;
    const u = m.material.uniforms; u.uKind.value = kind; u.uA.value.copy(a); if (dir) u.uD.value.copy(dir); u.uS.value.set(size[0], size[1] ?? 0, size[2] ?? 0, size[3] ?? 0); u.uK.value = Math.min(1, Math.max(0, soon));
    if (kind === 0) drape(m, a.x - size[0] - 1, a.z - size[0] - 1, a.x + size[0] + 1, a.z + size[0] + 1);
    else { const L = size[0], w = size[1] + L * (size[2] ?? 0) + 1.5, bx = a.x + dir.x * L, bz = a.z + dir.z * L; drape(m, Math.min(a.x, bx) - w, Math.min(a.z, bz) - w, Math.max(a.x, bx) + w, Math.max(a.z, bz) + w); }
  }
  return {
    live,
    circle: (key, c, r, soon = 1) => mark(key, 0, c, null, [r], soon),
    box: (key, from, dir, len, half, soon = 1) => mark(key, 1, from, dir, [len, half], soon),
    run: (key, from, dir, len, r, soon = 1) => mark(key, 2, from, dir, [len, r], soon),
    stream: (key, from, dir, len, r, widen, body, soon = 1) => mark(key, 3, from, dir, [len, r, widen, body], soon),
    tick(dt) { for (const [k, m] of live) { const o = m.material.uniforms.uO; o.value += ((m.userData.on ? 1 : 0) - o.value) * (1 - Math.exp(-(m.userData.on ? 12 : 9) * dt)); if (!m.userData.on && o.value < 0.02) { m.visible = false; live.delete(k); pool.push(m); } m.userData.on = false; } },
  };
}
