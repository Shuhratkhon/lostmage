// The LostMage world: one connected island with three districts.
//   Mountains (north)  - Centaur arena on a flat peak
//   Swamps    (west)   - big lake, Hydra arena in its centre, pier from the east shore
//   Valleys   (east)   - five hills around low ground, Dragon arena in the middle
// Everything is generated in code: height, colours, trees, rocks, reeds, clouds.
import * as THREE from 'three';

export const SIZE = 800, EDGE = 370;               // world is 800 x 800 m, walkable radius 370
export const WATER = 0;                             // water level
export const SPAWN = new THREE.Vector3(0, 0, 40);
export const BOSSES = [
  { key: 'centaur', name: 'Centaur', title: 'Warden of the Peaks', district: 'Mountains', pos: new THREE.Vector3(0, 0, -290), r: 34 },
  { key: 'hydra', name: 'Hydra', title: 'Queen of the Drowned Lake', district: 'Swamps', pos: new THREE.Vector3(-260, 0, 40), r: 30 },
  { key: 'dragon', name: 'Dragon', title: 'The Last Flame', district: 'Valleys', pos: new THREE.Vector3(260, 0, 40), r: 40 },
];
const LAKE = { x: -260, z: 40, r: 95 };
const HILLS = [0, 1, 2, 3, 4].map(i => { const a = -Math.PI / 2 + i * Math.PI * 2 / 5 + 0.3; return { x: 260 + Math.cos(a) * 95, z: 40 + Math.sin(a) * 95 }; });

// ---------- smooth value noise ----------
const P = new Uint8Array(512); { const p = [...Array(256).keys()]; let s = 7; for (let i = 255; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) P[i] = p[i & 255]; }
const fade = t => t * t * (3 - 2 * t);
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const h = (a, b) => P[(P[a & 255] + b) & 255] / 255;
  const a = h(xi, zi), b = h(xi + 1, zi), c = h(xi, zi + 1), d = h(xi + 1, zi + 1);
  const u = fade(xf), v = fade(zf);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}
const fbm = (x, z, o = 4) => { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += vnoise(x * f, z * f) * a; a *= 0.5; f *= 2; } return s; };
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------- which district a point is in ----------
export function districtAt(x, z) {
  if (z < -120 && Math.abs(x) < 260 + (z + 120) * -0.3) return 'Mountains';
  if (x < -110) return 'Swamps';
  if (x > 110) return 'Valleys';
  return 'Meadow';
}

// how swampy the ground looks (soft edge, 0..1)
const swampW = (x, z, n) => sstep(-90, -140, x + (n - 0.5) * 40) * (1 - sstep(-110, -200, z));

// ---------- ground height ----------
export function heightAt(x, z) {
  let h = (fbm(x * 0.012, z * 0.012) - 0.5) * 8 + 2;
  // mountains: a long ridge in the north, highest at the arena peak
  const mz = sstep(-110, -230, z);
  const ridge = mz * (35 + fbm(x * 0.02 + 9, z * 0.02) * 45) * sstep(330, 150, Math.abs(x));
  h += ridge;
  // flat arena on the centaur peak, with a ramp of terraces up the south side
  const c = BOSSES[0].pos, dc = Math.hypot(x - c.x, z - c.z);
  const peak = 62;
  h = h * (1 - sstep(70, 34, dc)) + peak * sstep(70, 34, dc);
  // the path: a winding walkable road from the meadow to the peak
  const pathX = Math.sin(z * 0.03) * 18;
  if (z < -80 && z > -260 && Math.abs(x - pathX) < 10) { const t = sstep(-80, -255, z); h = h * 0.3 + (t * peak) * 0.7; }
  // swamps: low wet ground, lake bowl
  const sw = sstep(-90, -170, x) * (1 - mz);
  h = h * (1 - sw * 0.85) + sw * (0.6 + fbm(x * 0.05, z * 0.05) * 1.2);
  const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
  if (dl < LAKE.r + 20) h = Math.min(h, -4 + sstep(LAKE.r - 25, LAKE.r + 20, dl) * 5.5);
  // valleys: five round hills, low flat ground in the middle
  const vw = sstep(90, 170, x) * (1 - mz);
  for (const k of HILLS) { const d = Math.hypot(x - k.x, z - k.z); h += vw * 30 * Math.exp(-(d * d) / (2 * 30 * 30)); }
  const dv = Math.hypot(x - BOSSES[2].pos.x, z - BOSSES[2].pos.z);
  h = h * (1 - sstep(70, 40, dv) * vw) + 1 * sstep(70, 40, dv) * vw;
  // the island edge drops to the sea
  const r = Math.hypot(x, z);
  h = h * (1 - sstep(360, 400, r)) - 6 * sstep(370, 400, r);
  return h;
}

// lake arena: a round stone platform in the middle of the lake, and a pier to it
export function platformAt(x, z) {
  const b = BOSSES[1].pos;
  if (Math.hypot(x - b.x, z - b.z) < b.r) return 1.2;
  if (z > b.z - 3 && z < b.z + 3 && x > b.x + b.r - 2 && x < LAKE.x + LAKE.r + 25) return 1.2;
  return null;
}
// where you stand: ground, platform or pier
export function groundAt(x, z) { const p = platformAt(x, z); return p ?? heightAt(x, z); }

export function buildWorld(scene) {
  // sky: soft gradient dome
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { top: { value: new THREE.Color(0x6fb6ff) }, bottom: { value: new THREE.Color(0xe8f4ff) } },
    vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 p; void main(){ float t = clamp(normalize(p).y * 1.6, 0., 1.); gl_FragColor = vec4(mix(bottom, top, t), 1.); }',
  }));
  scene.add(sky);
  scene.fog = new THREE.Fog(0xdcefff, 140, 520);

  // light
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9fbf80, 1.25));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 200 });
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.05;
  scene.add(sun, sun.target);

  // terrain with painted vertex colours
  const N = 320, geo = new THREE.PlaneGeometry(SIZE, SIZE, N, N);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
  const grass = [new THREE.Color(0x8ccf5e), new THREE.Color(0x76bd4f), new THREE.Color(0xa3d96e)];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = heightAt(x, z);
    pos.setY(i, h);
    const n = fbm(x * 0.05, z * 0.05);
    const d = districtAt(x, z);
    c.copy(grass[0]).lerp(grass[n < 0.45 ? 1 : 2], Math.abs(n - 0.5) * 2);
    c.lerp(new THREE.Color(n > 0.5 ? 0x6f8c45 : 0x5e7a3e), 0.75 * swampW(x, z, n));
    if (h > 18) c.lerp(new THREE.Color(0x9b9a8e), sstep(18, 34, h));                 // rock
    if (h > 52) c.lerp(new THREE.Color(0xf4f7fb), sstep(52, 60, h) * (0.6 + n * 0.4)); // snow
    if (h < 1.2) c.lerp(new THREE.Color(d === 'Swamps' ? 0x6b5a3c : 0xe6d7a3), sstep(1.2, -0.2, h)); // mud / sand
    const px = Math.sin(z * 0.03) * 18;
    if (z < -80 && z > -260 && Math.abs(x - px) < 4) c.lerp(new THREE.Color(0xc9b48a), 0.7);       // mountain road
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  ground.receiveShadow = true;
  scene.add(ground);

  // water: sea around the island + the lake
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x4fb3d9, transparent: true, opacity: 0.82, roughness: 0.15, metalness: 0.1 });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), waterMat); sea.rotation.x = -Math.PI / 2; sea.position.y = WATER - 0.2; scene.add(sea);
  const lakeMat = waterMat.clone(); lakeMat.color.set(0x5c9e8a);
  const lake = new THREE.Mesh(new THREE.CircleGeometry(LAKE.r + 30, 64), lakeMat); lake.rotation.x = -Math.PI / 2; lake.position.set(LAKE.x, WATER, LAKE.z); scene.add(lake);

  // lake arena platform + pier
  const stone = new THREE.MeshStandardMaterial({ color: 0xb9b2a2, roughness: 0.9, flatShading: true });
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a6a45, roughness: 0.9 });
  const b = BOSSES[1].pos;
  const plat = new THREE.Mesh(new THREE.CylinderGeometry(BOSSES[1].r, BOSSES[1].r + 2, 6, 40), stone); plat.position.set(b.x, 1.2 - 3, b.z); plat.receiveShadow = true; scene.add(plat);
  const pierLen = LAKE.x + LAKE.r + 25 - (b.x + BOSSES[1].r - 2);
  const pier = new THREE.Mesh(new THREE.BoxGeometry(pierLen, 0.4, 6), wood); pier.position.set(b.x + BOSSES[1].r - 2 + pierLen / 2, 1.0, b.z); pier.receiveShadow = true; pier.castShadow = true; scene.add(pier);
  for (let x = b.x + BOSSES[1].r; x < b.x + BOSSES[1].r + pierLen; x += 6) for (const s of [-1, 1]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 6, 6), wood); post.position.set(x, -1.5, b.z + s * 2.8); scene.add(post); }
  // centaur arena: ring of standing stones
  const cp = BOSSES[0].pos;
  for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, x = cp.x + Math.cos(a) * BOSSES[0].r, z = cp.z + Math.sin(a) * BOSSES[0].r; const s = new THREE.Mesh(new THREE.BoxGeometry(2, 6 + (i % 3), 1.4), stone); s.position.set(x, heightAt(x, z) + 2.5, z); s.rotation.y = -a; s.castShadow = true; scene.add(s); }
  // dragon arena: scorched ring
  const dp = BOSSES[2].pos;
  const scorch = new THREE.Mesh(new THREE.RingGeometry(BOSSES[2].r - 3, BOSSES[2].r, 48), new THREE.MeshBasicMaterial({ color: 0x5b4a3a, transparent: true, opacity: 0.35, depthWrite: false })); scorch.rotation.x = -Math.PI / 2; scorch.position.set(dp.x, heightAt(dp.x, dp.z) + 0.15, dp.z); scene.add(scorch);

  // ---------- scattered nature (instanced, low-poly, flat shaded) ----------
  const rand = (() => { let s = 12345; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const put = (geo, mat, list) => {
    const m = new THREE.InstancedMesh(geo, mat, list.length), o = new THREE.Object3D();
    list.forEach((t, i) => { o.position.set(t.x, t.y, t.z); o.rotation.set(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0); o.scale.setScalar(t.s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); if (t.c) m.setColorAt(i, t.c); });
    m.castShadow = true; m.receiveShadow = true; scene.add(m); return m;
  };
  const trunks = [], crowns = [], pines = [], rocks = [], reeds = [], bushes = [], flowers = [];
  const freeSpot = (x, z) => { for (const bb of BOSSES) if (Math.hypot(x - bb.pos.x, z - bb.pos.z) < bb.r + 8) return false; if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < 14) return false; return true; };
  for (let i = 0; i < 9000; i++) {
    const x = (rand() - 0.5) * 2 * EDGE, z = (rand() - 0.5) * 2 * EDGE;
    if (Math.hypot(x, z) > EDGE - 5 || !freeSpot(x, z)) continue;
    const h = heightAt(x, z), d = districtAt(x, z), n = fbm(x * 0.02 + 3, z * 0.02);
    if (h < 0.4) { if (d === 'Swamps' && h > -1.5 && rand() < 0.5) reeds.push({ x, y: Math.max(h, -0.5), z, s: 0.8 + rand() * 0.8, ry: rand() * 6 }); continue; }
    const r = rand();
    if (h > 24) { if (r < 0.12) rocks.push({ x, y: h, z, s: 1 + rand() * 3, rx: rand() * 3, ry: rand() * 3, c: new THREE.Color().setHSL(0.1, 0.05, 0.55 + rand() * 0.15) }); continue; }
    if (d === 'Mountains' || h > 12) { if (r < 0.22 && n > 0.4) pines.push({ x, y: h, z, s: 0.8 + rand() * 0.9, ry: rand() * 6 }); else if (r < 0.3) rocks.push({ x, y: h, z, s: 0.6 + rand() * 1.6, rx: rand() * 3, ry: rand() * 3, c: new THREE.Color().setHSL(0.1, 0.05, 0.55 + rand() * 0.15) }); continue; }
    if (d === 'Swamps') {
      if (r < 0.16 && n > 0.45) { trunks.push({ x, y: h, z, s: 0.9 + rand() * 0.6 }); crowns.push({ x, y: h + 5.2 * (trunks.at(-1).s), z, s: trunks.at(-1).s * 1.2, ry: rand() * 6, c: new THREE.Color().setHSL(0.22 + rand() * 0.04, 0.4, 0.28 + rand() * 0.08) }); }
      else if (r < 0.3) bushes.push({ x, y: h, z, s: 0.7 + rand() * 0.8, c: new THREE.Color().setHSL(0.24, 0.35, 0.3 + rand() * 0.1) });
      continue;
    }
    if (r < 0.1 && n > 0.5) { const s = 0.8 + rand() * 0.7; trunks.push({ x, y: h, z, s }); crowns.push({ x, y: h + 5.2 * s, z, s: s * 1.3, ry: rand() * 6, c: new THREE.Color().setHSL(0.25 + rand() * 0.07, 0.55, 0.38 + rand() * 0.12) }); }
    else if (r < 0.16) bushes.push({ x, y: h, z, s: 0.6 + rand() * 0.8, c: new THREE.Color().setHSL(0.27, 0.5, 0.38 + rand() * 0.1) });
    else if (r < 0.3) flowers.push({ x, y: h + 0.15, z, s: 0.7 + rand() * 0.6, c: new THREE.Color().setHSL([0.95, 0.13, 0.75, 0.58, 0.0][i % 5], 0.75, 0.68) });
  }
  const flat = (color, o = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...o });
  const tg = new THREE.CylinderGeometry(0.25, 0.4, 5.2, 6); tg.translate(0, 2.6, 0);
  put(tg, flat(0x7a5a3a), trunks);
  put(new THREE.IcosahedronGeometry(2.6, 0), flat(0xffffff), crowns);
  const pg = new THREE.ConeGeometry(2.2, 8, 7); pg.translate(0, 5, 0); const ptr = new THREE.CylinderGeometry(0.3, 0.4, 1.5, 5); ptr.translate(0, 0.75, 0);
  put(pg, flat(0x3f7a4a), pines); put(ptr, flat(0x6b4c30), pines);
  put(new THREE.DodecahedronGeometry(1, 0), flat(0xffffff), rocks);
  const rg = new THREE.ConeGeometry(0.12, 2.2, 4); rg.translate(0, 1.1, 0); put(rg, flat(0x7d8f4a), reeds);
  const bg = new THREE.IcosahedronGeometry(1, 0); bg.scale(1.2, 0.8, 1.2); bg.translate(0, 0.5, 0); put(bg, flat(0xffffff), bushes);
  const fg = new THREE.OctahedronGeometry(0.18, 0); const fl = put(fg, flat(0xffffff, { emissive: 0x222222 }), flowers); fl.castShadow = false;

  // clouds
  const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, flatShading: true });
  const clouds = new THREE.Group();
  for (let i = 0; i < 26; i++) {
    const cl = new THREE.Group(); const n = 3 + (i % 4);
    for (let k = 0; k < n; k++) { const s = new THREE.Mesh(new THREE.IcosahedronGeometry(8 + rand() * 8, 1), cloudMat); s.position.set(k * 10 - n * 5, rand() * 4, rand() * 8); s.scale.y = 0.55; cl.add(s); }
    cl.position.set((rand() - 0.5) * 900, 110 + rand() * 50, (rand() - 0.5) * 900); clouds.add(cl);
  }
  scene.add(clouds);

  return {
    sun,
    tick(t, focus) {
      sun.position.set(focus.x + 30, focus.y + 60, focus.z + 25); sun.target.position.copy(focus);
      clouds.position.x = Math.sin(t * 0.01) * 40;
      lake.position.y = WATER + Math.sin(t * 0.8) * 0.05;
    },
  };
}

// minimap colours: draw the island once to a canvas (top = north = -z)
export function drawMapImage(px = 400) {
  const c = document.createElement('canvas'); c.width = c.height = px;
  const g = c.getContext('2d'), img = g.createImageData(px, px);
  for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) {
    const x = (i / px - 0.5) * SIZE, z = (j / px - 0.5) * SIZE, h = groundAt(x, z), k = (j * px + i) * 4;
    let col;
    const lakeHere = Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 30 && h < WATER;
    if (h < WATER) col = lakeHere ? [92, 158, 138] : [120, 190, 225];
    else if (h > 52) col = [245, 247, 250];
    else if (h > 20) col = [165, 163, 150];
    else { const w = swampW(x, z, fbm(x * 0.05, z * 0.05)); col = [140 - h * 1.5 - w * 28, 200 - h * 1.5 - w * 60, 100 - w * 25]; }

    img.data[k] = col[0]; img.data[k + 1] = col[1]; img.data[k + 2] = col[2]; img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}
