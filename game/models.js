// LostMage characters: everything the game and the model lab share.
// Loads the glTF models once, then builds people (mage, elves, dwarf), mobs and pets.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

export const V3 = THREE.Vector3;
// every AnimationMixer made here; the page calls mixer.update(dt) on all of them
export const mixers = [], walkers = [];
export const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });
export const metal = c => std(c, { metalness: 0.75, roughness: 0.3 });
export const shadows = o => o.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
// smooth tube through points, thick at the start and thin at the end
export function taperTube(pts, r0, r1, tub = 48, rad = 14) {
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, tub, 1, rad, false);
  const pos = geo.attributes.position, c = new V3(), p = new V3();
  for (let i = 0; i <= tub; i++) {
    curve.getPointAt(i / tub, c);
    const r = r0 + (r1 - r0) * (i / tub);
    for (let j = 0; j <= rad; j++) { const k = i * (rad + 1) + j; p.fromBufferAttribute(pos, k).sub(c).multiplyScalar(r).add(c); pos.setXYZ(k, p.x, p.y, p.z); }
  }
  geo.computeVertexNormals();
  return geo;
}
// ---------- generated surface textures (no image files): scales, fur, stone, skin, cloth, leather, veins, ridges ----------
export const rnd = (a, b) => a + Math.random() * (b - a);
const grey = (v, a = 1) => `rgba(${v | 0},${v | 0},${v | 0},${a})`;
// draw with wrap-around so the texture tiles without seams
const wrap = (S, x, y, f) => { for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) f(x + dx, y + dy); };
const PAT = {
  scales(x, S) {
    x.fillStyle = grey(130); x.fillRect(0, 0, S, S);
    const r = S / 16;
    for (let row = -2; row <= 16; row++) for (let col = -1; col <= 8; col++) {
      const cx = col * 2 * r + (row % 2 ? r : 0), cy = row * r;
      const g = x.createRadialGradient(cx, cy + r * 0.2, r * 0.1, cx, cy, r * 1.05);
      const v = rnd(215, 250); g.addColorStop(0, grey(v)); g.addColorStop(0.75, grey(v - 30)); g.addColorStop(1, grey(130));
      x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r * 1.04, 0, Math.PI); x.fill();
    }
  },
  fur(x, S) {
    x.fillStyle = grey(150); x.fillRect(0, 0, S, S);
    for (let i = 0; i < 6000; i++) { const px = rnd(0, S), py = rnd(0, S), l = rnd(6, 18), dx = rnd(-2, 2), v = rnd(80, 240); x.strokeStyle = grey(v, 0.55); x.lineWidth = rnd(0.6, 1.8); wrap(S, px, py, (a, b) => { if (a > -20 && a < S + 20 && b > -20 && b < S + 20) { x.beginPath(); x.moveTo(a, b); x.lineTo(a + dx, b + l); x.stroke(); } }); }
  },
  stone(x, S, glow) {
    x.fillStyle = grey(165); x.fillRect(0, 0, S, S);
    for (let i = 0; i < 700; i++) { const px = rnd(0, S), py = rnd(0, S), r = rnd(3, 40); x.fillStyle = grey(rnd(90, 230), 0.12); wrap(S, px, py, (a, b) => { x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); }); }
    for (let i = 0; i < 2500; i++) { x.fillStyle = grey(rnd(40, 255), 0.5); x.fillRect(rnd(0, S), rnd(0, S), 1.5, 1.5); }
    // cracks (also drawn bright on the glow canvas)
    for (let k = 0; k < 14; k++) {
      let px = rnd(0, S), py = rnd(0, S), ang = rnd(0, 7); const w = rnd(1.2, 3);
      for (let s = 0; s < 40; s++) {
        const nx = px + Math.cos(ang) * 6, ny = py + Math.sin(ang) * 6; ang += rnd(-0.6, 0.6);
        for (const [c, col] of [[x, grey(35)], [glow, '#fff']]) { if (!c) continue; c.strokeStyle = col; c.lineWidth = w; wrap(S, 0, 0, (a, b) => { c.beginPath(); c.moveTo(px + a, py + b); c.lineTo(nx + a, ny + b); c.stroke(); }); }
        px = nx; py = ny;
      }
    }
  },
  skin(x, S) {
    x.fillStyle = grey(240); x.fillRect(0, 0, S, S);
    for (let i = 0; i < 400; i++) { const px = rnd(0, S), py = rnd(0, S), r = rnd(8, 40); x.fillStyle = grey(rnd(200, 255), 0.12); wrap(S, px, py, (a, b) => { x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); }); }
    for (let i = 0; i < 5000; i++) { x.fillStyle = grey(rnd(185, 225), 0.5); x.beginPath(); x.arc(rnd(0, S), rnd(0, S), rnd(0.5, 1.4), 0, 7); x.fill(); }
    for (let i = 0; i < 90; i++) { const px = rnd(0, S), py = rnd(0, S), r = rnd(3, 9); wrap(S, px, py, (a, b) => { const g = x.createRadialGradient(a - r * 0.3, b - r * 0.3, 0, a, b, r); g.addColorStop(0, grey(255)); g.addColorStop(1, grey(220, 0)); x.fillStyle = g; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); }); }
  },
  cloth(x, S) {
    x.fillStyle = grey(228); x.fillRect(0, 0, S, S);
    for (let i = 0; i < S; i += 4) { x.fillStyle = grey(i % 8 ? 245 : 195, 0.6); x.fillRect(0, i, S, 2); x.fillStyle = grey(i % 8 ? 195 : 245, 0.35); x.fillRect(i, 0, 2, S); }
    for (let i = 0; i < 3000; i++) { x.fillStyle = grey(rnd(120, 255), 0.25); x.fillRect(rnd(0, S), rnd(0, S), 2, 2); }
  },
  leather(x, S) {
    x.fillStyle = grey(185); x.fillRect(0, 0, S, S);
    for (let i = 0; i < 900; i++) { const px = rnd(0, S), py = rnd(0, S), r = rnd(4, 30); x.fillStyle = grey(rnd(120, 240), 0.1); wrap(S, px, py, (a, b) => { x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); }); }
    x.lineWidth = 1; for (let i = 0; i < 260; i++) { const px = rnd(0, S), py = rnd(0, S); x.strokeStyle = grey(rnd(90, 140), 0.5); x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + rnd(-15, 15), py + rnd(-15, 15), px + rnd(-30, 30), py + rnd(-30, 30)); x.stroke(); }
  },
  veins(x, S) {
    x.fillStyle = grey(225); x.fillRect(0, 0, S, S);
    for (let i = 0; i < 60; i++) { x.fillStyle = grey(rnd(170, 250), 0.15); x.beginPath(); x.arc(rnd(0, S), rnd(0, S), rnd(20, 90), 0, 7); x.fill(); }
    const branch = (px, py, ang, w, d) => { if (d > 6 || w < 0.4) return; const l = rnd(30, 80), nx = px + Math.cos(ang) * l, ny = py + Math.sin(ang) * l; x.strokeStyle = grey(70, 0.8); x.lineWidth = w; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo((px + nx) / 2 + rnd(-10, 10), (py + ny) / 2 + rnd(-10, 10), nx, ny); x.stroke(); branch(nx, ny, ang + rnd(-0.5, -0.15), w * 0.7, d + 1); branch(nx, ny, ang + rnd(0.15, 0.5), w * 0.7, d + 1); };
    for (let i = 0; i < 5; i++) branch(0, rnd(0, S), rnd(-0.4, 0.4), 4, 0);
  },
  ridges(x, S) {
    for (let i = 0; i < S; i++) { x.fillStyle = grey(170 + Math.sin(i * 0.35) * 45 + rnd(-15, 15)); x.fillRect(i, 0, 1, S); }
    for (let i = 0; i < 1500; i++) { x.fillStyle = grey(rnd(100, 255), 0.3); x.fillRect(rnd(0, S), rnd(0, S), 2, 1); }
  },
};
const TEX = {};
function baseTex(kind) {
  if (TEX[kind]) return TEX[kind];
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
  let glowC = null;
  if (kind === 'stone') { glowC = document.createElement('canvas'); glowC.width = glowC.height = S; const gx = glowC.getContext('2d'); gx.fillStyle = '#000'; gx.fillRect(0, 0, S, S); PAT.stone(c.getContext('2d'), S, gx); }
  else PAT[kind](c.getContext('2d'), S);
  const mk = cv => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  TEX[kind] = mk(c); if (glowC) TEX.stoneGlow = mk(glowC);
  return TEX[kind];
}
export const texOf = (kind, rep = [2, 2]) => { const t = baseTex(kind).clone(); t.repeat.set(...rep); t.needsUpdate = true; return t; };
// textured material: map darkens the colour in the pattern, bumpMap gives it relief
// FLAT = clean flat colours like the Quaternius orc (the chosen style); false = textured look
export const FLAT = true;
export function real(color, kind, rep = [2, 2], o = {}) {
  if (FLAT) { const { bump, physical, ...rest } = o; return new (physical ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({ color, roughness: 0.65, ...rest }); }
  const { bump = 2, physical, ...rest } = o, t = texOf(kind, rep);
  const M = physical ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  return new M({ color, roughness: 0.65, map: t, bumpMap: t, bumpScale: bump, ...rest });
}
// add a texture to an existing (cloned) material
export function texturize(mt, kind, rep, bump = 2) { if (FLAT) return; const t = texOf(kind, rep); if (!mt.map) mt.map = t; mt.bumpMap = t; mt.bumpScale = bump; mt.needsUpdate = true; }

const loader = new GLTFLoader();
const NAMES = ['mage', 'vex', 'lumi', 'dragon_boss', 'goblin', 'orc', 'fairy', 'golem', 'troll'];
export const GLB = Object.fromEntries(NAMES.map((n, i) => [n, null]));
await Promise.all(NAMES.map(async n => { GLB[n] = await loader.loadAsync(`assets/models/${n}.glb`); }));
const mageG = GLB.mage;
export const clip = (g, n) => g.animations.find(a => a.name === n) || g.animations.find(a => a.name.endsWith('|' + n)) || g.animations[0];
// ---------- people (mage + elves) from the CC0 base character ----------
// colours by the model's material names
// surface detail per material of the base character
const PERSON_TEX = { Skin: ['skin', [4, 4], 0.6], Shirt: ['cloth', [8, 8], 0.8], UnderShirt: ['cloth', [8, 8], 0.8], Pants: ['cloth', [8, 8], 0.8], Boots: ['leather', [3, 3], 1.5], 'Material.006': ['leather', [3, 3], 1.5], Hair: ['fur', [4, 4], 2], Detail: ['ridges', [6, 6], 0.5] };
export function person(opts) {
  const root = new THREE.Group();
  const m = SkeletonUtils.clone(mageG.scene);
  root.add(m);
  const bone = n => m.getObjectByName(n);
  m.updateMatrixWorld(true);
  const head = bone('Head').getWorldPosition(new V3()), foot = bone('FootL').getWorldPosition(new V3());
  m.scale.multiplyScalar(1.75 * 0.82 / (head.y - foot.y));
  m.updateMatrixWorld(true);
  m.position.y -= bone('FootL').getWorldPosition(new V3()).y - 0.07;
  m.updateMatrixWorld(true);

  m.traverse(o => {
    if (!o.isMesh) return;
    o.material = [].concat(o.material).map(mt => { const c = mt.clone(); const col = opts.colors?.[mt.name]; if (col !== undefined) c.color.set(col); const tk = PERSON_TEX[mt.name]; if (tk) texturize(c, ...tk); return c; });
    if (o.material.length === 1) o.material = o.material[0];
  });

  const H = bone('Head').getWorldPosition(new V3());
  const hips = bone('Hips').getWorldPosition(new V3());
  const s = (head.y - foot.y) > 0 ? 1 : 1;
  const at = (boneName, mesh, pos, rot) => { mesh.position.copy(pos); if (rot) mesh.rotation.set(...rot); root.add(mesh); root.updateMatrixWorld(true); bone(boneName).attach(mesh); shadows(mesh); };

  // robe: open cone from the waist down
  if (opts.robe) {
    const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.33, opts.robeLen ?? 0.72, 24, 1, true), std(opts.robe, { side: THREE.DoubleSide }));
    at('Hips', robe, new V3(hips.x, hips.y - (opts.robeLen ?? 0.72) / 2 + 0.06, hips.z));
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.025, 8, 24), std(opts.belt ?? 0xe9c46a));
    at('Hips', belt, new V3(hips.x, hips.y + 0.05, hips.z), [Math.PI / 2, 0, 0]);
  }
  // wizard hat
  if (opts.hat) {
    const hat = new THREE.Group();
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.03, 32), std(opts.hat));
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.75, 24), std(opts.hat));
    cone.position.y = 0.38; cone.rotation.z = -0.14;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.275, 0.275, 0.07, 24), std(opts.hatBand ?? 0xe9c46a));
    band.position.y = 0.05;
    hat.add(brim, cone, band);
    at('Head', hat, new V3(H.x, H.y + (opts.hatY ?? 0.5), H.z));
  }
  // long hair (female)
  if (opts.longHair) {
    const hair = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.42, 6, 14), std(opts.colors?.Hair ?? 0x6b3e26));
    hair.scale.set(1.3, 1, 0.55);
    at('Head', hair, new V3(H.x, H.y + 0.1, H.z - 0.2));
  }
  // pointy elf ears
  if (opts.ears) {
    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.24, 8), std(opts.colors?.Skin ?? 0xe0b48c));
      at('Head', ear, new V3(H.x + sx * 0.3, H.y + 0.26, H.z - 0.02), [0, 0, -sx * 1.1]);
    }
  }
  // hood (ranger elf)
  if (opts.hood) {
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.33, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.6), std(opts.hood, { side: THREE.DoubleSide }));
    hood.scale.set(1.05, 1.1, 1.1);
    at('Head', hood, new V3(H.x, H.y + 0.24, H.z - 0.05), [-0.4, 0, 0]);
  }
  // cape
  if (opts.cape) {
    const cape = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.9, 1, 4), std(opts.cape, { side: THREE.DoubleSide }));
    const t = bone('Torso').getWorldPosition(new V3());
    at('Torso', cape, new V3(t.x, t.y - 0.25, t.z - 0.17), [0.12, 0, 0]);
  }
  // ---- extra detail pieces ----
  const wp = n => bone(n).getWorldPosition(new V3());
  const between = (mesh, a, b) => { mesh.position.copy(a).lerp(b, 0.5); mesh.quaternion.setFromUnitVectors(new V3(0, 1, 0), b.clone().sub(a).normalize()); return mesh; };
  const T = wp('Torso'), neck = wp('Neck');
  // shoulder pauldrons with trim
  if (opts.pauldrons) {
    for (const side of ['L', 'R']) {
      const sp = wp('UpperArm' + side), out = Math.sign(sp.x - T.x) || 1;
      const p = new THREE.Group();
      const shell = new THREE.Mesh(new THREE.SphereGeometry(0.13, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), std(opts.pauldrons, { metalness: 0.5, roughness: 0.35 }));
      shell.scale.set(1.15, 0.75, 1.1);
      const trim = new THREE.Mesh(new THREE.TorusGeometry(0.147, 0.014, 6, 24), std(opts.trim ?? 0xe9c46a, { metalness: 0.7, roughness: 0.3 }));
      trim.rotation.x = Math.PI / 2; trim.scale.set(1.15, 1.1, 1);
      p.add(shell, trim);
      p.rotation.z = -out * 0.35;
      at('UpperArm' + side, p, new V3(sp.x + out * 0.02, sp.y + 0.03, sp.z));
    }
  }
  // bracers on the forearms
  if (opts.bracers) {
    for (const side of ['L', 'R']) {
      const a = wp('LowerArm' + side), f = wp('Fist' + side);
      const br = between(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.048, a.distanceTo(f) * 0.55, 12), std(opts.bracers)), a.clone().lerp(f, 0.35), f.clone().lerp(a, 0.1));
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.009, 6, 16), std(opts.trim ?? 0xe9c46a, { metalness: 0.7, roughness: 0.3 }));
      band.rotation.x = Math.PI / 2; br.add(band);
      at('LowerArm' + side, br, br.position.clone());
    }
  }
  // cross-body satchel strap + bag
  if (opts.satchel) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.62, 0.02), std(opts.satchel));
    at('Torso', strap, new V3(T.x, T.y + 0.06, T.z + 0.135), [0, 0, 0.72]);
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 0.08), std(opts.satchel));
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.07, 0.085), std(opts.trim ?? 0xe9c46a, { metalness: 0.4 }));
    flap.position.y = 0.05; bag.add(flap);
    at('Hips', bag, new V3(hips.x - 0.2, hips.y - 0.02, hips.z + 0.06), [0, 0.5, 0]);
  }
  // leather belt with buckle and pouches (no robe)
  if (opts.beltPouch) {
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.028, 8, 28), std(opts.beltPouch));
    at('Hips', belt, new V3(hips.x, hips.y + 0.06, hips.z), [Math.PI / 2, 0, 0]);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.02), std(opts.trim ?? 0xe9c46a, { metalness: 0.8, roughness: 0.25 }));
    at('Hips', buckle, new V3(hips.x, hips.y + 0.06, hips.z + 0.18));
    for (const sx of [-1, 1]) { const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.06), std(opts.beltPouch)); at('Hips', pouch, new V3(hips.x + sx * 0.15, hips.y - 0.01, hips.z + 0.09), [0, sx * 0.6, 0]); }
  }
  // high collar / mantle around the neck
  if (opts.collar) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.11, 20, 1, true), std(opts.collar, { side: THREE.DoubleSide }));
    at('Torso', c, new V3(neck.x, neck.y - 0.01, neck.z - 0.02));
  }
  // short capelet over the shoulders
  if (opts.capelet) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.3, 0.2, 24, 1, true), std(opts.capelet, { side: THREE.DoubleSide }));
    const edge = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.014, 6, 32), std(opts.trim ?? 0xe9c46a, { metalness: 0.6, roughness: 0.3 }));
    edge.rotation.x = Math.PI / 2; edge.position.y = -0.1; c.add(edge);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.035), std(opts.gem ?? 0x7fd6ff, { emissive: opts.gem ?? 0x7fd6ff, emissiveIntensity: 0.6 }));
    gem.position.set(0, 0.02, 0.16); c.add(gem);
    at('Torso', c, new V3(neck.x, neck.y - 0.1, neck.z));
  }
  // second, shorter skirt layer over the robe
  if (opts.overskirt) {
    const o = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.29, 0.36, 24, 1, true), std(opts.overskirt, { side: THREE.DoubleSide }));
    const edge = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.012, 6, 32), std(opts.trim ?? 0xe9c46a, { metalness: 0.6, roughness: 0.3 }));
    edge.rotation.x = Math.PI / 2; edge.position.y = -0.18; o.add(edge);
    at('Hips', o, new V3(hips.x, hips.y - 0.13, hips.z));
  }
  // braid down the back with a ribbon
  if (opts.braid) {
    const hairMat = std(opts.colors?.Hair ?? 0x6b3e26);
    for (let i = 0; i < 7; i++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.075 - i * 0.006, 12, 10), hairMat);
      s.scale.set(1, 1.25, 1);
      at('Head', s, new V3(H.x, H.y + 0.12 - i * 0.1, H.z - 0.24 - Math.min(i, 2) * 0.02));
    }
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.015, 6, 12), std(opts.ribbon ?? 0xf2c6e0));
    at('Head', rib, new V3(H.x, H.y - 0.5, H.z - 0.27), [Math.PI / 2, 0, 0]);
  }
  // little gem hair clip
  if (opts.hairGem) {
    const g = new THREE.Mesh(new THREE.OctahedronGeometry(0.05), std(opts.hairGem, { emissive: opts.hairGem, emissiveIntensity: 0.5, metalness: 0.3 }));
    at('Head', g, new V3(H.x + 0.22, H.y + 0.32, H.z + 0.1));
  }

  // big beard + moustache (dwarf)
  if (opts.beard) {
    const bm = real(opts.beard, 'fur', [2, 3], { roughness: 0.9, bump: 2.5 });
    // full beard below the mouth: cheeks + chin mass + braided point, eyes and nose stay visible
    const by = H.y + (opts.beardY ?? 0.02), bz = H.z + 0.22;
    const mass = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 14), bm); mass.scale.set(1.2, 0.95, 0.62);
    at('Head', mass, new V3(H.x, by - 0.06, bz));
    for (const sx of [-1, 1]) {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), bm); cheek.scale.set(0.8, 1.3, 0.8);
      at('Head', cheek, new V3(H.x + sx * 0.22, by + 0.06, bz - 0.08));
      // moustache: curled tips
      const mo = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.12, 4, 8), bm);
      at('Head', mo, new V3(H.x + sx * 0.08, by + 0.11, bz + 0.1), [0, 0, sx * 1.25]);
    }
    const braid = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.3, 12), bm); braid.scale.z = 0.7;
    at('Head', braid, new V3(H.x, by - 0.32, bz + 0.03), [Math.PI, 0, 0]);
    for (let i = 0; i < 2; i++) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06 - i * 0.015, 0.013, 6, 14), metal(0xd9a441)); at('Head', ring, new V3(H.x, by - 0.27 - i * 0.09, bz + 0.03), [Math.PI / 2, 0, 0]); }
  }
  // horned helmet (dwarf) / plumed helmet (centaur)
  if (opts.helmet) {
    const hg = new THREE.Group();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.34, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), metal(opts.helmet));
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.03, 8, 28), metal(opts.trim ?? 0xd9a441)); rim.rotation.x = Math.PI / 2;
    hg.add(dome, rim);
    if (opts.horns) for (const sx of [-1, 1]) { const h = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.32, 10), std(0xf1e6cf)); h.position.set(sx * 0.33, 0.12, 0); h.rotation.z = -sx * 0.9; hg.add(h); }
    if (opts.plume) { for (let i = 0; i < 9; i++) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), std(opts.plume)); const a = -0.9 + i * 0.25; f.position.set(0, 0.34 + Math.cos(a) * 0.12, Math.sin(a) * 0.32); f.scale.set(0.6, 1.2, 1); hg.add(f); } }
    at('Head', hg, new V3(H.x, H.y + (opts.helmetY ?? 0.27), H.z));
  }
  // weapon in the right hand
  if (opts.weapon) {
    const f = wp('FistR'), w = new THREE.Group();
    const wood = std(0x6b4423);
    if (opts.weapon === 'axe') {
      const h = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.7, 8), wood); h.position.y = 0.15; w.add(h);
      const bl = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.03, 20, 1, false, 0, Math.PI), metal(0xb8c2cc)); bl.rotation.set(Math.PI / 2, 0, Math.PI / 2); bl.position.set(0, 0.42, 0.02); w.add(bl);
    } else if (opts.weapon === 'club') {
      const h = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.13, 0.9, 10), wood); h.position.y = 0.3; w.add(h);
      for (let i = 0; i < 5; i++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.1, 6), std(0xbfb6a3)); const a = i * 1.3; sp.position.set(Math.cos(a) * 0.12, 0.55 + (i % 2) * 0.12, Math.sin(a) * 0.12); sp.rotation.z = -Math.cos(a) * 1.5; sp.rotation.x = Math.sin(a) * 1.5; w.add(sp); }
    } else if (opts.weapon === 'spear') {
      const h = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.2, 8), wood); h.position.y = 0.5; w.add(h);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.3, 4), metal(0xd9dfe6)); tip.position.y = 1.75; w.add(tip);
      const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 8), std(0xc0392b)); tassel.position.y = 1.52; tassel.rotation.x = Math.PI; w.add(tassel);
    } else if (opts.weapon === 'wand') {
      const h = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.3, 6), std(0xf6e7b0)); h.position.y = 0.1; w.add(h);
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.04), std(0xfff3a0, { emissive: 0xfff3a0, emissiveIntensity: 1 })); star.position.y = 0.27; w.add(star);
    }
    w.scale.setScalar(opts.weaponScale ?? 1);
    at('FistR', w, f);
  }
  // troll face: big nose + tusks
  if (opts.tusks) {
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), real(opts.colors?.Skin ?? 0x7d9a6a, 'skin', [1, 1], { bump: 1 })); nose.scale.set(1, 0.8, 1.3);
    at('Head', nose, new V3(H.x, H.y + 0.2, H.z + 0.31));
    for (const sx of [-1, 1]) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.13, 8), std(0xf3ead2)); at('Head', t, new V3(H.x + sx * 0.1, H.y + 0.1, H.z + 0.27), [0, 0, sx * 0.25]); }
    // warts and coarse hair tufts (troll)
    const wartM = real(opts.colors?.Skin ?? 0x7d9a6a, 'skin', [1, 1], { roughness: 0.8, bump: 1 });
    for (let i = 0; i < 14; i++) { const w = new THREE.Mesh(new THREE.SphereGeometry(rnd(0.012, 0.03), 8, 6), wartM); const u = rnd(-1.2, 1.2), v = rnd(0.05, 0.45); at('Head', w, new V3(H.x + Math.sin(u) * 0.3, H.y + v, H.z + Math.cos(u) * 0.3)); }
    for (const side of ['L', 'R']) { const a = wp('UpperArm' + side), b = wp('LowerArm' + side); for (let i = 0; i < 6; i++) { const w = new THREE.Mesh(new THREE.SphereGeometry(rnd(0.015, 0.03), 8, 6), wartM); const p = a.clone().lerp(b, Math.random()).add(new V3(rnd(-0.07, 0.07), rnd(-0.03, 0.03), rnd(-0.07, 0.07))); at('UpperArm' + side, w, p); } }
    const tuftM = real(opts.colors?.Hair ?? 0x3a4a2a, 'fur', [1, 2], { roughness: 0.9 });
    for (let i = 0; i < 12; i++) { const sx = rnd(-0.18, 0.18); const p0 = new V3(H.x + sx, H.y + 0.48, H.z + rnd(-0.15, 0.05)); at('Head', new THREE.Mesh(taperTube([p0, p0.clone().add(new V3(sx * 0.4, 0.12, -0.05)), p0.clone().add(new V3(sx * 0.8, 0.14, -0.15))], 0.02, 0.003, 8, 5), tuftM), new V3(0, 0, 0)); }
  }
  // loincloth / tabard at the front
  if (opts.loincloth) {
    const lc = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.02), std(opts.loincloth));
    at('Hips', lc, new V3(hips.x, hips.y - 0.17, hips.z + 0.17), [0.1, 0, 0]);
  }
  // metal chest plate
  if (opts.chestplate) {
    const cp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 14, 0, Math.PI), metal(opts.chestplate)); cp.scale.set(1.15, 1.2, 0.6);
    at('Torso', cp, new V3(T.x, T.y + 0.02, T.z + 0.06));
  }
  // fairy wings (flap in update)
  if (opts.fairyWings) {
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.bezierCurveTo(0.15, 0.35, 0.45, 0.45, 0.5, 0.2); sh.bezierCurveTo(0.45, 0.05, 0.2, 0.02, 0, 0);
    const sh2 = new THREE.Shape(); sh2.moveTo(0, 0); sh2.bezierCurveTo(0.1, -0.15, 0.32, -0.3, 0.33, -0.12); sh2.bezierCurveTo(0.3, -0.02, 0.15, 0.0, 0, 0);
    const vt = texOf('veins', [2.2, 2.2]);
    const wm = new THREE.MeshPhysicalMaterial({ color: opts.fairyWings, map: vt, emissive: opts.fairyWings, emissiveIntensity: 0.35, transparent: true, opacity: 0.6, side: THREE.DoubleSide, roughness: 0.15, iridescence: 1, iridescenceIOR: 1.35, iridescenceThicknessRange: [200, 600] });
    const wings = [];
    for (const sx of [-1, 1]) {
      const pivot = new THREE.Group();
      const a = new THREE.Mesh(new THREE.ShapeGeometry(sh, 16), wm), b = new THREE.Mesh(new THREE.ShapeGeometry(sh2, 16), wm);
      pivot.add(a, b); pivot.scale.set(sx * 1.2, 1.2, 1.2);
      at('Torso', pivot, new V3(T.x, T.y + 0.1, T.z - 0.14));
      wings.push([pivot, sx]);
    }
    root.userData.update = t => wings.forEach(([p, sx]) => { p.rotation.y = sx * (0.5 + Math.sin(t * 22) * 0.5); });
  }
  // stone golem: boulders on shoulders, arms and fists, glowing crystals and eyes
  if (opts.rocks) {
    const st = texOf('stone', [1, 1]), glowT = TEX.stoneGlow.clone(); glowT.needsUpdate = true;
    const rm = new THREE.MeshStandardMaterial({ color: opts.rocks, map: st, bumpMap: st, bumpScale: 3, flatShading: true, roughness: 0.95, emissive: opts.crystal ?? 0xffb84a, emissiveMap: glowT, emissiveIntensity: 0.9 });
    const moss = real(0x5f8a3a, 'fur', [2, 2], { roughness: 1, bump: 2 });
    const cry = std(opts.crystal ?? 0xffb84a, { emissive: opts.crystal ?? 0xffb84a, emissiveIntensity: 1.2, flatShading: true });
    const rock = (r, sc) => { const k = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), rm); if (sc) k.scale.set(...sc); k.rotation.set(Math.random() * 3, Math.random() * 3, 0); return k; };
    for (const side of ['L', 'R']) {
      const sp = wp('UpperArm' + side), out = Math.sign(sp.x - T.x) || 1;
      at('UpperArm' + side, rock(0.19, [1.2, 0.9, 1.1]), new V3(sp.x + out * 0.04, sp.y + 0.08, sp.z));
      const m2 = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), moss); m2.scale.set(1.4, 0.5, 1.2); at('UpperArm' + side, m2, new V3(sp.x + out * 0.04, sp.y + 0.24, sp.z));
      const a = wp('LowerArm' + side), f = wp('Fist' + side);
      at('LowerArm' + side, rock(0.12), a.clone().lerp(f, 0.5));
      at('Fist' + side, rock(0.13), f.clone());
    }
    at('Torso', rock(0.22, [1.35, 1, 0.55]), new V3(T.x, T.y + 0.02, T.z + 0.1));
    for (const [x, y, rz] of [[-0.1, 0.12, 0.4], [0.05, 0.2, -0.2], [0.13, 0.02, -0.6]]) {
      const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.07, 0), cry); c.scale.set(0.6, 1.8, 0.6);
      at('Torso', c, new V3(T.x + x, T.y + y, T.z - 0.2), [-0.5, 0, rz]);
    }
    // beast head: heavy brow, snout, open lower jaw with stone fangs and tusks, eyes glowing under the brow
    const darkRock = real(0x6c7076, 'stone', [1, 1], { flatShading: true, roughness: 1, bump: 3 }), fang = real(0xe9e2cf, 'ridges', [1, 1], { flatShading: true, bump: 1 });
    at('Head', rock(0.31, [1.2, 0.85, 1.15]), new V3(H.x, H.y + 0.3, H.z));
    at('Head', rock(0.16, [1.9, 0.45, 0.8]), new V3(H.x, H.y + 0.38, H.z + 0.27));
    const snout = rock(0.17, [1.25, 0.6, 1.25]); at('Head', snout, new V3(H.x, H.y + 0.2, H.z + 0.34));
    const jaw = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), darkRock); jaw.scale.set(1.45, 0.45, 1.15); at('Head', jaw, new V3(H.x, H.y + 0.03, H.z + 0.3), [0.2, 0, 0]);
    for (const sx of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), cry); e.scale.set(1.4, 0.6, 0.5); at('Head', e, new V3(H.x + sx * 0.13, H.y + 0.31, H.z + 0.36));
      const f1 = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.12, 5), fang); at('Head', f1, new V3(H.x + sx * 0.08, H.y + 0.1, H.z + 0.44));
      const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.22, 6), fang); at('Head', tusk, new V3(H.x + sx * 0.2, H.y + 0.1, H.z + 0.36), [0.3, 0, -sx * 0.5]);
      const hc = new THREE.Mesh(new THREE.OctahedronGeometry(0.06, 0), cry); hc.scale.set(0.6, 2.2, 0.6); at('Head', hc, new V3(H.x + sx * 0.2, H.y + 0.56, H.z - 0.08), [-0.6, 0, -sx * 0.4]);
      // claws on the rock fists
      const f = wp('Fist' + (sx < 0 ? 'L' : 'R'));
      for (let k = -1; k <= 1; k++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.18, 5), fang); at('Fist' + (sx < 0 ? 'L' : 'R'), c, new V3(f.x + k * 0.06, f.y - 0.14, f.z + 0.06), [Math.PI - 0.4, 0, k * 0.2]); }
    }
    // rock spikes down the back
    for (let i = 0; i < 4; i++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.08 - i * 0.01, 0.3 - i * 0.03, 5), darkRock); at('Torso', sp, new V3(T.x, T.y + 0.22 - i * 0.14, T.z - 0.22), [-1.0, 0, 0]); }
    // stone tail
    for (let i = 0; i < 6; i++) at('Hips', rock(0.14 - i * 0.018), new V3(hips.x, hips.y - 0.05 - i * 0.06 + i * i * 0.004, hips.z - 0.22 - i * 0.16));
  }
  // animal fairy: fox-like head (big ears, muzzle, big eyes), glowing antennae, fluffy tail
  if (opts.foxHead) {
    const fur = real(opts.foxHead, 'fur', [3, 3], { roughness: 0.9, bump: 1.2, physical: true, sheen: 0.5, sheenColor: new THREE.Color(0xffd0a0) }), cream = real(0xfffaf0, 'fur', [3, 3], { roughness: 0.9, bump: 1.2 }), pink = real(0xffa8c8, 'skin', [1, 1], { bump: 0.5 });
    const acc = std(opts.foxAccent ?? 0x7fe0d0, { emissive: opts.foxAccent ?? 0x7fe0d0, emissiveIntensity: 0.6 });
    const blk = new THREE.MeshBasicMaterial({ color: 0x15151f }), wht = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const sk = new THREE.Mesh(new THREE.SphereGeometry(0.31, 22, 18), fur); sk.scale.set(1.08, 0.95, 1.05); at('Head', sk, new V3(H.x, H.y + 0.25, H.z + 0.02));
    const mz = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), cream); mz.scale.set(1, 0.75, 1.45); at('Head', mz, new V3(H.x, H.y + 0.15, H.z + 0.33));
    at('Head', new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), blk), new V3(H.x, H.y + 0.18, H.z + 0.52));
    for (const sx of [-1, 1]) {
      const ch = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), cream); ch.scale.set(1, 0.8, 0.8); at('Head', ch, new V3(H.x + sx * 0.2, H.y + 0.1, H.z + 0.18));
      at('Head', new THREE.Mesh(new THREE.SphereGeometry(0.058, 12, 10), blk), new V3(H.x + sx * 0.13, H.y + 0.29, H.z + 0.28));
      at('Head', new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), wht), new V3(H.x + sx * 0.12, H.y + 0.31, H.z + 0.335));
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.36, 4), fur); ear.scale.z = 0.5; at('Head', ear, new V3(H.x + sx * 0.2, H.y + 0.58, H.z - 0.02), [0, 0, -sx * 0.35]);
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.24, 4), pink); inner.scale.z = 0.4; at('Head', inner, new V3(H.x + sx * 0.195, H.y + 0.56, H.z + 0.02), [0, 0, -sx * 0.35]);
      for (const k of [-1, 1]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.003, 0.2, 4), wht); at('Head', w, new V3(H.x + sx * 0.14, H.y + 0.15 + k * 0.025, H.z + 0.42), [0, 0, sx * (1.45 + k * 0.15)]); }
      const an = new THREE.Mesh(taperTube([new V3(H.x + sx * 0.08, H.y + 0.5, H.z + 0.12), new V3(H.x + sx * 0.12, H.y + 0.68, H.z + 0.22), new V3(H.x + sx * 0.2, H.y + 0.78, H.z + 0.32)], 0.012, 0.006, 12, 6), fur);
      at('Head', an, new V3(0, 0, 0));
      at('Head', new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), acc), new V3(H.x + sx * 0.2, H.y + 0.79, H.z + 0.33));
    }
    const tail = new THREE.Group();
    tail.add(new THREE.Mesh(taperTube([new V3(0, 0, 0), new V3(0, -0.12, -0.22), new V3(0, 0.0, -0.45), new V3(0, 0.25, -0.55)], 0.06, 0.13, 24, 10), fur));
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), cream); tip.position.set(0, 0.3, -0.56); tip.scale.set(1, 1.2, 1); tail.add(tip);
    at('Hips', tail, new V3(hips.x, hips.y - 0.05, hips.z - 0.15));
  }
  // hide legs (centaur top half)
  if (opts.hideLegs) for (const n of ['UpperLegL', 'UpperLegR', 'FootL', 'FootR']) bone(n).scale.setScalar(0.001);
  // broader or narrower upper body (head keeps its size)
  if (opts.chest) {
    bone('Torso').scale.x *= opts.chest; bone('Torso').scale.z *= (1 + (opts.chest - 1) * 0.6);
    bone('Neck').scale.x /= opts.chest; bone('Neck').scale.z /= (1 + (opts.chest - 1) * 0.6);
  }
  shadows(m);
  const mixer = new THREE.AnimationMixer(m);
  const actions = {};
  for (const [k, n] of Object.entries({ Idle: 'Idle', Walk: 'Walk', Run: 'Run', Roll: 'Roll', Attack: opts.attack ?? 'Dagger_Attack', Hit: 'RecieveHit', Death: 'Death' })) actions[k] = mixer.clipAction(clip(mageG, n));
  actions.Death.setLoop(THREE.LoopOnce); actions.Death.clampWhenFinished = true;
  actions.Idle.play();
  mixers.push(mixer);
  root.userData.actions = actions;
  root.scale.setScalar((opts.height ?? 1.75) / 1.75);
  walkers.push(root);
  return root;
}
// scale a model so its biggest side = size, centred on the group origin
export function fitInto(model, size) {
  const g = new THREE.Group(); g.add(model); model.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(model, true), s = b.getSize(new V3()), c = b.getCenter(new V3());
  const k = size / Math.max(s.x, s.y, s.z); model.scale.multiplyScalar(k); model.position.sub(c.multiplyScalar(k));
  return g;
}
export const recolor = (obj, map) => obj.traverse(o => { if (!o.isMesh) return; o.material = [].concat(o.material).map(mt => { const c = mt.clone(); const v = map[mt.name]; if (v !== undefined) { if (typeof v === 'function') v(c); else c.color.set(v); } return c; }); if (o.material.length === 1) o.material = o.material[0]; });
// animated glTF creature scaled to a height; anims maps our names -> clip names
export function gltfCreature(g, height, anims, tint) {
  const root = new THREE.Group(), m = SkeletonUtils.clone(g.scene); root.add(m);
  g.scene.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(g.scene, true), k = height / (b.max.y - b.min.y);
  m.scale.setScalar(k); m.position.y = -b.min.y * k;
  if (tint) m.traverse(o => { if (o.isMesh) { o.material = [].concat(o.material).map(mt => { const c = mt.clone(); tint(c); return c; }); if (o.material.length === 1) o.material = o.material[0]; } });
  shadows(m);
  const mixer = new THREE.AnimationMixer(m), actions = {};
  for (const [kk, n] of Object.entries(anims)) { const c = clip(g, n); if (c) actions[kk] = mixer.clipAction(c); }
  if (actions.Death) { actions.Death.setLoop(THREE.LoopOnce); actions.Death.clampWhenFinished = true; }
  actions.Idle.play(); mixers.push(mixer);
  root.userData.actions = actions; walkers.push(root);
  return root;
}

// ---------- ready-made characters ----------
export const MALE = { height: 1.82, chest: 1.14, pauldrons: 0x2b3f6e, trim: 0xd9a441, bracers: 0x5a3a24, satchel: 0x6b4423, beltPouch: 0x4a2f1c, collar: 0x1e2c4f, cape: 0x8c1f2e,
  colors: { Shirt: 0x24365f, UnderShirt: 0x1b1f2a, Pants: 0x2a2a33, Boots: 0x3a2618, Detail: 0xd9a441, Hair: 0x241811, 'Material.006': 0x5a3a24 } };
export const FEMALE = { height: 1.7, chest: 0.94, robe: 0x5b2f86, robeLen: 0.7, overskirt: 0xb48ad8, trim: 0xe6c46a, capelet: 0xf3ecf8, gem: 0x7fd6ff, braid: true, ribbon: 0xe6c46a, hairGem: 0x7fd6ff, bracers: 0xf3ecf8, belt: 0xe6c46a,
  colors: { Shirt: 0x6d3aa0, UnderShirt: 0xf3ecf8, Pants: 0x3d1f5c, Boots: 0x3a2618, Detail: 0xe6c46a, Hair: 0x7a3b1e, 'Material.006': 0x5a3a24 } };
export const ELVES = [
  { ears: true, hood: 0x3f7a3a, cape: 0x3f7a3a, colors: { Shirt: 0x5c8a3c, UnderShirt: 0xd8c9a3, Pants: 0x5b4a33, Boots: 0x3e2f22, Detail: 0xc9a35a, Hair: 0xe8d9a0, Skin: 0xe8c39e } },
  { height: 1.7, ears: true, longHair: true, robe: 0xeaf2e3, colors: { Shirt: 0xa7d3a6, UnderShirt: 0xf4f1e8, Pants: 0x8aa37a, Boots: 0xc9b38a, Detail: 0xd9b45a, Hair: 0xf1e7c6, Skin: 0xf0cfae } },
  { height: 1.82, ears: true, longHair: true, robe: 0x2e5d4f, belt: 0xc0c0c0, colors: { Shirt: 0x2e5d4f, UnderShirt: 0xdfe6e0, Pants: 0x24463b, Boots: 0x2d2a26, Detail: 0xc0c0c0, Hair: 0xf3f3f3, Skin: 0xe6c3a2 } },
];
export const DWARF = { height: 1.25, chest: 1.35, beard: 0xb5651d, helmet: 0x8a9199, helmetY: 0.4, horns: true, trim: 0xd9a441, weapon: 'axe', pauldrons: 0x8a9199, beltPouch: 0x4a2f1c,
  colors: { Shirt: 0x7a2e1f, UnderShirt: 0x3a2a1e, Pants: 0x4a3b2a, Boots: 0x2e2218, Skin: 0xe0a07a, Hair: 0xb5651d, Detail: 0xd9a441, 'Material.006': 0x4a2f1c } };

const QUAT = { Idle: 'Idle', Walk: 'Walk', Run: 'Run', Attack: 'Attack', Hit: 'HitRecieve', Death: 'Death' };
const QUAT2 = { Idle: 'Idle', Walk: 'Walk', Run: 'Run', Attack: 'Weapon', Hit: 'HitReact', Death: 'Death' };
const FLY = { Idle: 'Flying_Idle', Walk: 'Fast_Flying', Run: 'Fast_Flying', Attack: 'Headbutt', Hit: 'HitReact', Death: 'Death' };
// mobs: kind -> builder. Each returns a Group with userData.actions; flyers have userData.fly = hover height
export const MOBS = {
  goblin: () => gltfCreature(GLB.goblin, 1.15, QUAT),
  fairy: () => { const f = gltfCreature(GLB.fairy, 1.0, FLY); f.userData.fly = 0.9; return f; },
  dwarf: () => person(DWARF),
  golem: () => gltfCreature(GLB.golem, 2.4, QUAT),
  orc: () => gltfCreature(GLB.orc, 2.05, QUAT2),
  troll: () => gltfCreature(GLB.troll, 3.1, QUAT2, c => { if (c.name === 'Yeti_Main') c.color.set(0x7f9a5c); if (c.name === 'Yeti_Secondary') c.color.set(0x4b5e34); }),
};

// crossfade a character to one of its actions (Idle, Walk, Run, Attack, Hit, Death, Roll)
export function play(obj, name, fade = 0.2, once = false) {
  const A = obj.userData.actions; if (!A) return;
  const a = A[name] ?? A.Idle;
  if (obj.userData.cur === a && !once) return a;
  if (once) { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; }
  for (const x of Object.values(A)) if (x !== a) x.fadeOut(fade);
  a.reset().fadeIn(fade).play();
  obj.userData.cur = a;
  return a;
}

// ---------- pets ----------
export const PET = 0.9; // both pets fit in a 0.9 m box
export function makeVex() {
  const v = SkeletonUtils.clone(GLB.vex.scene);
  recolor(v, { Dragon_Main: 0x8a4dff, Dragon_Secondary: 0x3d1f73, Dragon_Horn: 0xe6dcff });
  shadows(v);
  const g = fitInto(v, PET);
  const mixer = new THREE.AnimationMixer(v), actions = {};
  for (const [k, n] of Object.entries(FLY)) actions[k] = mixer.clipAction(clip(GLB.vex, n));
  actions.Death.setLoop(THREE.LoopOnce); actions.Death.clampWhenFinished = true;
  actions.Idle.play(); mixers.push(mixer); g.userData.actions = actions; walkers.push(g);
  { const pl = new THREE.PointLight(0x9b5cff, 1.5, 3); pl.position.set(0, 0.7, 0.4); g.add(pl); }
  g.userData.tick = () => {};
  return g;
}
export function makeLumi() {
  const l = GLB.lumi.scene.clone(true);
  recolor(l, { mat8: 0x1f9a58, mat21: 0x3cc97a, mat12: c => { c.color.set(0xfff7b0); c.emissive = new THREE.Color(0xfff07a); c.emissiveIntensity = 0.8; } });
  shadows(l);
  const g = fitInto(l, PET); // same box as Vex
  // wings on the back, just behind the head; span sideways, flap around the body line
  g.updateMatrixWorld(true);
  const eye = new V3(); l.traverse(o => { if (o.isMesh && o.material.name === 'mat12') new THREE.Box3().setFromObject(o).getCenter(eye); }); g.worldToLocal(eye);
  const ws = new THREE.Shape(); ws.moveTo(0, 0); ws.lineTo(0.12, 0.22); ws.lineTo(0.38, 0.3); ws.lineTo(0.31, 0.15); ws.lineTo(0.35, 0.02); ws.lineTo(0.21, 0.04); ws.lineTo(0.15, -0.06); ws.lineTo(0, 0);
  const memb = new THREE.MeshStandardMaterial({ color: 0x5fd88f, emissive: 0x1f8f4a, emissiveIntensity: 0.3, side: THREE.DoubleSide, flatShading: true, roughness: 0.6 });
  const boneM = new THREE.MeshStandardMaterial({ color: 0x1f8a4c, flatShading: true });
  const wings = [-1, 1].map(sx => {
    const p = new THREE.Group(); p.position.set(eye.x + sx * 0.04, eye.y - 0.06, eye.z - 0.22);
    const w = new THREE.Mesh(new THREE.ShapeGeometry(ws), memb); w.scale.x = sx; p.add(w);
    for (const [x, y] of [[0.12, 0.22], [0.38, 0.3]]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.013, Math.hypot(x, y), 5), boneM); b.position.set(sx * x / 2, y / 2, 0.003); b.rotation.z = -sx * (Math.PI / 2 - Math.atan2(y, x)); p.add(b); }
    p.rotation.x = -0.35; shadows(p); g.add(p); return [p, sx];
  });
  { const pl = new THREE.PointLight(0x5cff9a, 1.5, 3); pl.position.set(0, 0.7, 0.4); g.add(pl); }
  g.userData.tick = t => wings.forEach(([p, sx]) => { p.rotation.z = sx * Math.sin(t * 7) * 0.5; });
  return g;
}
