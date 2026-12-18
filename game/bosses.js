// LostMage bosses: Centaur (Mountains), Hydra (Swamps), Dragon (Valleys).
// Shared by the game and the model lab. Each make*() takes an animation state
// { name, t0 } (Idle, Walk, Run, Attack, Hit, Death, plus boss moves) and returns
// { obj, tick(t, dt, ...) }. All motion is eased: moves blend in and out over time,
// never snap.
import * as THREE from 'three';
import { V3, std, metal, shadows, taperTube, rnd, texOf, real, clip, person, fitInto, GLB, play } from './models.js';

export const clamp01 = x => Math.min(1, Math.max(0, x));
export const easeIn = x => x * x, easeOut = x => 1 - (1 - x) * (1 - x), smooth = x => x * x * (3 - 2 * x);
// value that follows a target smoothly (frame-rate independent)
const follow = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
// dust cloud: call update(age) each frame; hidden when age < 0
export function dustCloud(parent, pos, size, color = 0xcdbb9a) {
  const grp = new THREE.Group(); grp.position.copy(pos); parent.add(grp);
  const mat = new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0, roughness: 1, depthWrite: false });
  const puffs = [];
  for (let i = 0; i < 18; i++) { const p = new THREE.Mesh(new THREE.SphereGeometry(size * (0.14 + Math.random() * 0.1), 10, 8), mat); const a = i / 18 * Math.PI * 2; p.userData.dir = new V3(Math.cos(a), 0.15 + Math.random() * 0.35, Math.sin(a)); grp.add(p); puffs.push(p); }
  return age => {
    grp.visible = age >= 0 && age < 2.5; if (!grp.visible) return;
    const k = clamp01(age / 2.5), r = easeOut(k) * size * 2.2;
    puffs.forEach(p => { p.position.copy(p.userData.dir).multiplyScalar(r); p.scale.setScalar(1 + k * 1.5); });
    mat.opacity = 0.3 * (1 - k) * Math.min(1, age * 4);
  };
}
// water ripple ring
export function ripple(parent, pos, size) {
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
  const r = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 40), mat); r.rotation.x = -Math.PI / 2; r.position.copy(pos); parent.add(r);
  return age => { r.visible = age >= 0 && age < 2; if (!r.visible) return; const k = age / 2; r.scale.setScalar(size * (0.3 + easeOut(k) * 2.5)); mat.opacity = 0.7 * (1 - k); };
}

// =================== Centaur ===================
// Beast-headed warrior on a horse body. Moves: Idle, Walk, Run, Attack (spear thrust),
// Windup (spear drawn back, before a thrust or a dash), Throw (spear throw), Hit, Death.
export function makeCentaur(st) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const coatC = 0x6b3f22, pointsC = 0x241912;
  const coat = real(coatC, 'fur', [10, 10], { roughness: 0.85, bump: 0.5, physical: true, sheen: 0.35, sheenRoughness: 0.8, sheenColor: new THREE.Color(0xb07a4a) }), dark = real(pointsC, 'fur', [8, 8], { roughness: 0.9, bump: 0.8 }), nose = real(0x2e211a, 'skin', [2, 2], { roughness: 0.3, bump: 1 });
  const ivory = real(0xd9ccb0, 'ridges', [1, 1], { roughness: 0.45, bump: 1.5 }), hoofM = real(0x1f1a17, 'ridges', [1, 1], { roughness: 0.35, bump: 1 }), gold = metal(0xd4a843), leather = real(0x4a2c1a, 'leather', [2, 2], { roughness: 0.7 });
  const eyeM = new THREE.MeshStandardMaterial({ color: 0xffc24a, emissive: 0xffa21a, emissiveIntensity: 1.6 });
  // cylinder between two points (parent-local)
  const seg = (parent, a, b, r0, r1, mat, rs = 12) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, a.distanceTo(b), rs), mat); m.position.copy(a).lerp(b, 0.5); m.quaternion.setFromUnitVectors(new V3(0, 1, 0), b.clone().sub(a).normalize()); parent.add(m); return m; };
  const ball = (parent, p, r, mat, sc) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat); m.position.copy(p); if (sc) m.scale.set(...sc); parent.add(m); return m; };
  // upper body: beast-skinned warrior, gold armour
  const top = person({ chest: 1.35, hideLegs: true, chestplate: 0xd4a843, pauldrons: 0xd4a843, trim: 0xffe08a, bracers: 0x4a2c1a, attack: 'Punch',
    colors: { Skin: coatC, Shirt: coatC, UnderShirt: coatC, Pants: coatC, Hair: pointsC, Detail: 0xffe08a, 'Material.006': 0x4a2c1a } });
  body.add(top); g.updateMatrixWorld(true);
  const tb = n => top.getObjectByName(n);
  const hipsY = tb('Hips').getWorldPosition(new V3()).y;
  top.position.set(0, 1.5 - hipsY, 0.45); g.updateMatrixWorld(true);
  const onBone = (n, mesh, local, rot, sc) => { const H = tb(n).getWorldPosition(new V3()); mesh.position.copy(H).add(local); if (rot) mesh.rotation.set(...rot); if (sc) mesh.scale.set(...sc); body.add(mesh); body.updateMatrixWorld(true); tb(n).attach(mesh); return mesh; };
  // head: long wolf-like skull, swept-back horns, slanted brows, fangs, glowing eyes
  onBone('Head', new THREE.Mesh(new THREE.SphereGeometry(0.29, 22, 18), coat), new V3(0, 0.27, -0.02), null, [1, 0.95, 1.05]);
  const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.17, 0.38, 16), coat); onBone('Head', snout, new V3(0, 0.18, 0.36), [Math.PI / 2 + 0.15, 0, 0]);
  const jaw = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, 0.3, 12), coat); onBone('Head', jaw, new V3(0, 0.06, 0.32), [Math.PI / 2 + 0.35, 0, 0]);
  // rounded muzzle tip + lower jaw tip, nose pad on top-front (wolf-like, not a flat pig snout)
  onBone('Head', new THREE.Mesh(new THREE.SphereGeometry(0.087, 16, 12), coat), new V3(0, 0.152, 0.548));
  onBone('Head', new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), coat), new V3(0, 0.009, 0.461));
  onBone('Head', new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), nose), new V3(0, 0.2, 0.6), null, [1.25, 0.7, 0.8]);
  const beard = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.22, 8), dark); onBone('Head', beard, new V3(0, -0.06, 0.28), [Math.PI - 0.3, 0, 0]);
  for (const sx of [-1, 1]) {
    onBone('Head', new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), eyeM), new V3(sx * 0.12, 0.31, 0.26), null, [1.3, 0.55, 0.6]);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.045, 0.09), dark); onBone('Head', brow, new V3(sx * 0.11, 0.36, 0.26), [0, 0, -sx * 0.35]);
    const fang = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.1, 6), ivory); onBone('Head', fang, new V3(sx * 0.07, 0.07, 0.47), [Math.PI, 0, 0]);
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.26, 8), coat); onBone('Head', ear, new V3(sx * 0.26, 0.42, -0.1), [-0.6, 0, -sx * 0.95]);
    onBone('Head', new THREE.Mesh(taperTube([new V3(sx * 0.12, 0.47, 0.12), new V3(sx * 0.18, 0.66, -0.02), new V3(sx * 0.24, 0.76, -0.28), new V3(sx * 0.26, 0.72, -0.56), new V3(sx * 0.22, 0.6, -0.74)], 0.07, 0.012, 30, 10), ivory), new V3(0, 0, 0));
  }
  // mane: dozens of hair strands from the crown down the back of the neck
  const hairM = real(pointsC, 'fur', [1, 3], { roughness: 0.8, bump: 1.5 });
  for (let i = 0; i < 26; i++) {
    const u = i / 25, sx = (i % 2 ? 1 : -1) * rnd(0.02, 0.12), len = rnd(0.35, 0.6);
    const p0 = new V3(sx, 0.52 - u * 0.5, -0.12 - u * 0.2), p1 = p0.clone().add(new V3(sx * 0.6, -len * 0.4, -0.16)), p2 = p0.clone().add(new V3(sx * 1.2, -len, -0.12 - rnd(0, 0.08)));
    onBone('Head', new THREE.Mesh(taperTube([p0, p1, p2], rnd(0.025, 0.04), 0.004, 12, 6), hairM), new V3(0, 0, 0));
  }
  // nostrils and slit pupils
  for (const sx of [-1, 1]) {
    onBone('Head', new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), new THREE.MeshBasicMaterial({ color: 0x0a0605 })), new V3(sx * 0.035, 0.18, 0.64), null, [1, 1.4, 0.6]);
    onBone('Head', new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), new THREE.MeshBasicMaterial({ color: 0x120800 })), new V3(sx * 0.125, 0.31, 0.3), null, [0.35, 1.2, 0.4]);
  }
  for (const side of ['L', 'R']) for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.14, 6), ivory); onBone('UpperArm' + side, s, new V3((side === 'L' ? 1 : -1) * (0.02 + i * 0.03), 0.16, -0.06 + i * 0.07)); }
  // waist: human torso blends into the horse chest, leather belt with gold buckle
  ball(body, new V3(0, 1.4, 0.43), 0.33, coat, [1.05, 1.3, 0.95]);
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.035, 8, 28), leather); belt.rotation.x = Math.PI / 2; belt.position.set(0, 1.56, 0.45); body.add(belt);
  ball(body, new V3(0, 1.56, 0.7), 0.045, gold, [1.3, 1, 0.5]);
  // horse body with real proportions: deep chest, barrel, round hindquarters, muscle at shoulders and haunches
  ball(body, new V3(0, 1.2, 0.35), 0.44, coat, [0.95, 1.1, 1]);
  const barrel = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.9, 8, 20), coat); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 1.18, -0.33); body.add(barrel);
  ball(body, new V3(0, 1.23, -0.95), 0.45, coat, [1, 0.95, 1.1]);
  for (const sx of [-1, 1]) { ball(body, new V3(sx * 0.26, 1.13, 0.38), 0.22, coat, [0.6, 1.3, 0.9]); ball(body, new V3(sx * 0.25, 1.13, -0.98), 0.27, coat, [0.6, 1.2, 1.1]); }
  // saddle cloth with gold edge + girth strap
  const cloth = new THREE.Mesh(new THREE.CylinderGeometry(0.445, 0.445, 0.7, 24, 1, true, -Math.PI * 0.42, Math.PI * 0.84), std(0x7a1e24, { side: THREE.DoubleSide })); cloth.rotation.x = Math.PI / 2; cloth.position.set(0, 1.19, -0.4); body.add(cloth);
  for (const z of [-0.75, -0.05]) { const tr = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.018, 6, 24, Math.PI * 0.84), gold); tr.position.set(0, 1.19, z); tr.rotation.z = Math.PI * 0.08; body.add(tr); }
  const girth = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.03, 6, 28), leather); girth.position.set(0, 1.18, 0.0); body.add(girth);
  // legs: front = forearm / knee / cannon / fetlock / hoof; hind = thigh / gaskin / hock / cannon / fetlock / hoof
  const lower = (j, k) => { // cannon + fetlock + pastern + hoof, hanging from joint j
    seg(j, new V3(0, 0, 0), new V3(0, -0.36, 0.01), 0.06, 0.052, dark);
    const f = new THREE.Group(); f.position.set(0, -0.36, 0.01); j.add(f);
    ball(f, new V3(0, 0, 0.01), 0.068, dark, [1, 1, 1.1]);
    seg(f, new V3(0, 0, 0.01), new V3(0, -0.09, 0.05), 0.05, 0.048, dark);
    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.092, 0.1, 14), hoofM); hoof.position.set(0, -0.13, 0.06); f.add(hoof);
    const feather = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.12, 10, 1, true), std(pointsC, { side: THREE.DoubleSide })); feather.position.set(0, -0.06, 0.02); f.add(feather);
  };
  const legs = [];
  for (const [x, z, ph, front] of [[-0.22, 0.42, 0, 1], [0.22, 0.42, Math.PI, 1], [-0.22, -0.98, Math.PI, 0], [0.22, -0.98, 0, 0]]) {
    const hip = new THREE.Group(), knee = new THREE.Group();
    if (front) {
      hip.position.set(x, 1.12, z);
      ball(hip, new V3(0, -0.12, 0), 0.13, coat, [0.8, 1.4, 1]);
      seg(hip, new V3(0, 0, 0), new V3(0, -0.5, 0.04), 0.12, 0.075, coat);
      knee.position.set(0, -0.5, 0.04); hip.add(knee); ball(knee, new V3(0, 0, 0.01), 0.075, coat);
    } else {
      hip.position.set(x, 1.17, z);
      ball(hip, new V3(0, -0.12, 0.04), 0.17, coat, [0.75, 1.3, 1.1]);
      seg(hip, new V3(0, 0, 0), new V3(0, -0.38, 0.12), 0.16, 0.1, coat);
      const gaskin = seg(hip, new V3(0, -0.38, 0.12), new V3(0, -0.68, -0.08), 0.1, 0.07, coat);
      knee.position.set(0, -0.68, -0.08); hip.add(knee); ball(knee, new V3(0, 0, -0.02), 0.07, coat, [1, 1, 1.3]);
    }
    lower(knee);
    body.add(hip); legs.push({ hip, knee, ph, front, x, k: front ? 1 : -1 });
  }
  // tail: short dock, then long flowing hair
  const tail = new THREE.Group(); tail.position.set(0, 1.36, -1.35); body.add(tail);
  seg(tail, new V3(0, 0, 0), new V3(0, -0.06, -0.16), 0.09, 0.07, coat);
  for (let i = 0; i < 24; i++) { const dx = rnd(-0.12, 0.12), dz = rnd(-0.05, 0.05), L = rnd(0.75, 1.0); tail.add(new THREE.Mesh(taperTube([new V3(dx * 0.3, -0.05, -0.14), new V3(dx * 0.9, -0.25 * L, -0.3 + dz), new V3(dx * 1.7, -0.6 * L, -0.38 + dz), new V3(dx * 2.3, -0.95 * L, -0.3 + dz * 2)], rnd(0.025, 0.04), 0.006, 24, 6), dark)); }
  // spear: held in the right fist, but aimed by code so the thrust is dead straight
  const spear = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.6, 8), std(0x5a3a22)); shaft.position.y = 0.3; spear.add(shaft);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.36, 4), metal(0xdfe5ea)); tip.position.y = 1.78; spear.add(tip);
  const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 8), std(0xc0392b)); tassel.position.y = 1.5; tassel.rotation.x = Math.PI; spear.add(tassel);
  body.add(spear);
  shadows(g);
  g.scale.setScalar(5.6);
  { const A = top.userData.actions, mx = A.Idle.getMixer(); A.Death = mx.clipAction(clip(GLB.mage, 'RecieveHit')); A.Death.setLoop(THREE.LoopOnce); A.Death.clampWhenFinished = true; }
  const dust = dustCloud(g, new V3(-0.9, 0.1, 0), 0.62);
  const fist = new V3(), up = new V3(0, 1, 0), idleDir = new V3(0, 1, 0.22).normalize(), thrustDir = new V3(0, -0.04, 1).normalize(), backDir = new V3(0, 0.55, -1).normalize(), dir = new V3();
  // smoothed pose values, so every move blends
  const sm = { amp: 0.04, speed: 1.2, atk: 0, wind: 0, lunge: 0, lean: 0 };
  let lastT = 0;
  return {
    obj: g, top, spearTip: () => tip.getWorldPosition(new V3()),
    tick(t) {
      const dt = Math.min(0.05, t - lastT || 0.016); lastT = t;
      const n = st.name, td = t - st.t0;
      sm.amp = follow(sm.amp, { Idle: 0.04, Walk: 0.35, Run: 0.6, Attack: 0.08, Windup: 0.03, Throw: 0.05, Hit: 0.02, Death: 0 }[n] ?? 0.04, 6, dt);
      sm.speed = follow(sm.speed, { Run: 4.2, Walk: 2.2 }[n] ?? 1.2, 4, dt);
      // wind-up: rear back on the hind legs, spear drawn back; thrust: lunge forward, spear straight
      sm.wind = follow(sm.wind, n === 'Windup' ? 1 : 0, 7, dt);
      sm.atk = follow(sm.atk, n === 'Attack' ? 1 : 0, 18, dt);
      const thrust = n === 'Attack' ? Math.sin(clamp01(td / 0.55) * Math.PI) : 0;
      sm.lunge = follow(sm.lunge, thrust, 20, dt);
      sm.lean = follow(sm.lean, n === 'Run' ? 1 : 0, 3, dt);
      const buckle = n === 'Death' ? smooth(clamp01((td - 0.35) / 0.7)) : 0;
      const fallRaw = n === 'Death' ? clamp01((td - 0.9) / 0.75) : 0, fall = easeIn(fallRaw);
      const bounce = n === 'Death' && td > 1.65 ? Math.exp(-(td - 1.65) * 5) * Math.sin((td - 1.65) * 18) * 0.05 : 0;
      const hit = n === 'Hit' ? Math.sin(clamp01(td / 0.4) * Math.PI) : 0;
      for (const L of legs) {
        const s = Math.sin(t * sm.speed * 2 + L.ph);
        const rear = sm.wind * (L.front ? -0.35 : 0.3);
        L.hip.rotation.x = s * sm.amp * (1 - buckle) + (L.front ? -0.5 : 0.25) * buckle + rear;
        L.knee.rotation.x = L.k * (Math.max(0, -Math.cos(t * sm.speed * 2 + L.ph)) * sm.amp * 2 * (1 - buckle) + (L.front ? 1.9 : 0.9) * buckle + 0.5 * fall + sm.wind * (L.front ? 0.6 : 0.2));
        L.hip.rotation.z = L.x * 1.2 * fall;
      }
      body.position.y = -0.38 * buckle - 0.12 * fall + sm.wind * 0.12 + Math.abs(Math.sin(t * sm.speed * 2)) * sm.amp * 0.08;
      body.rotation.x = 0.16 * buckle - 0.1 * fall - sm.wind * 0.2 + sm.lunge * 0.08 + sm.lean * 0.06 - hit * 0.12;
      body.rotation.z = 1.28 * fall + bounce;
      body.position.x = -0.55 * fall;
      body.position.z = sm.lunge * 0.3 - hit * 0.1;
      tail.rotation.x = n === 'Death' ? 0.5 * fall : 0.1 + Math.sin(t * 1.5) * 0.06 + sm.lean * 0.5; tail.rotation.z = n === 'Death' ? 0 : Math.sin(t * 1.1) * 0.12;
      eyeM.emissiveIntensity = n === 'Death' ? 1.6 * (1 - clamp01((td - 1.8) / 1.2)) : 1.6 + sm.wind * 1.5;
      dust(n === 'Death' ? td - 1.6 : -1);
      // spear follows the fist: up at rest, drawn back on wind-up, dead straight on the thrust
      body.updateMatrixWorld(true);
      top.getObjectByName('FistR').getWorldPosition(fist); body.worldToLocal(fist);
      spear.position.copy(fist).addScaledVector(thrustDir, sm.lunge * 0.25);
      spear.visible = st.spearOut !== false;
      dir.copy(idleDir).lerp(backDir, sm.wind).normalize().lerp(thrustDir, sm.atk).normalize();
      if (n === 'Death') dir.lerp(new V3(-0.35, -0.25, 1), fall).normalize();
      spear.quaternion.setFromUnitVectors(up, dir);
    },
    set(name, t) {
      if (st.name === name) return; st.name = name; st.t0 = t;
      const top_ = { Windup: 'Idle', Throw: 'Attack' }[name] ?? name;
      play(top, top_, 0.25, ['Attack', 'Hit', 'Death'].includes(top_));
    },
  };
}

// =================== Hydra ===================
// Five-headed water beast. Moves: Idle, Attack (chosen heads lunge and spit), Hit, Death.
// Extra controls: h.dive (0..1, sinks under the water), h.killHead(n, t) (a head burns and goes limp).
export function makeHydra(st) {
  const g = new THREE.Group();
  // scaled reptile skin: deep blue scales on top, pale ridged belly plates underneath
  const skin = real(0x245a9c, 'scales', [4, 3], { roughness: 0.42, physical: true, clearcoat: 0.6, clearcoatRoughness: 0.35, bump: 3 });
  const neckSkin = real(0x245a9c, 'scales', [10, 3], { roughness: 0.42, physical: true, clearcoat: 0.6, clearcoatRoughness: 0.35, bump: 3 });
  const headSkin = real(0x245a9c, 'scales', [2, 2], { roughness: 0.42, physical: true, clearcoat: 0.6, clearcoatRoughness: 0.35, bump: 2.5 });
  const dark = real(0x15305a, 'skin', [3, 3], { roughness: 0.6, bump: 1.5 });
  const pale = real(0x9ccbe8, 'ridges', [1, 8], { roughness: 0.5, bump: 2 });
  const spikeM = real(0xdbeaf3, 'ridges', [1, 1], { roughness: 0.35, bump: 1.2 });
  const tooth = std(0xf5f1e4, { roughness: 0.3 }), gum = std(0x5a1f2e, { roughness: 0.5 }), slit = new THREE.MeshBasicMaterial({ color: 0x050a10 });
  const eyeM = new THREE.MeshBasicMaterial({ color: 0x7ff6ff });
  // lake
  const B = new THREE.Group(); g.add(B); // everything but the lake (sinks on death)
  // body: heavy torso with shoulder masses where the necks join, belly plates, bumpy back (tubercles), dorsal crest
  const torso = new THREE.Mesh(new THREE.SphereGeometry(3, 48, 32), skin); torso.scale.set(1.15, 0.85, 1.3); torso.position.y = 1.2; B.add(torso);
  const chest = new THREE.Mesh(new THREE.SphereGeometry(2.2, 32, 24), pale); chest.scale.set(1, 0.9, 0.6); chest.position.set(0, 1.6, 2); B.add(chest);
  const shoulder = new THREE.Mesh(new THREE.SphereGeometry(2.1, 32, 24), skin); shoulder.scale.set(1.5, 0.8, 0.9); shoulder.position.set(0, 2.6, 1.1); B.add(shoulder);
  for (let i = 0; i < 40; i++) { const u = Math.random() * Math.PI * 2, v = Math.random() * 0.9; const p = new V3(Math.cos(u) * Math.sin(v) * 3.4, 1.2 + Math.cos(v) * 2.5, Math.sin(u) * Math.sin(v) * 3.8 - 0.5); const t = new THREE.Mesh(new THREE.SphereGeometry(rnd(0.08, 0.2), 8, 6), dark); t.position.copy(p); B.add(t); }
  for (let i = 0; i < 9; i++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.2 - i * 0.06, 10), spikeM); sp.position.set(0, 3.65 - i * 0.12, 1.0 - i * 0.7); sp.rotation.x = -0.6; B.add(sp); }
  // tail: one smooth tapering tube curling through the water, spikes along the top
  const tailPts = [new V3(0, 1.0, -3.2), new V3(0.8, 0.7, -5.5), new V3(-0.6, 0.55, -8), new V3(1.2, 0.5, -10.5), new V3(2.6, 0.5, -11.8)];
  B.add(new THREE.Mesh(taperTube(tailPts, 1.4, 0.12, 60, 20), neckSkin));
  const tc = new THREE.CatmullRomCurve3(tailPts);
  for (let i = 1; i < 9; i++) { const p = tc.getPointAt(i / 10), s = new THREE.Mesh(new THREE.ConeGeometry(0.22 - i * 0.02, 0.8 - i * 0.06, 8), spikeM); s.position.copy(p).add(new V3(0, 1.3 * (1 - i / 10) + 0.1, 0)); s.rotation.x = -0.5; B.add(s); }
  // bat-like wings: veined membrane, jointed finger bones, a claw at the wrist
  const ws = new THREE.Shape();
  ws.moveTo(0, 0); ws.lineTo(2.5, 3.2); ws.lineTo(6.5, 4.2); ws.lineTo(8.5, 2.4);
  ws.quadraticCurveTo(7.2, 1.6, 7.4, 0.4); ws.quadraticCurveTo(6, 0.2, 5.6, -0.8); ws.quadraticCurveTo(4.4, -0.4, 3.6, -1.6); ws.quadraticCurveTo(1.8, -0.8, 0, 0);
  const vt = texOf('veins', [0.13, 0.17]);
  const memb = new THREE.MeshPhysicalMaterial({ color: 0x3a74b8, map: vt, bumpMap: vt, bumpScale: 2, emissive: 0x0b2a55, emissiveIntensity: 0.35, transparent: true, opacity: 0.9, side: THREE.DoubleSide, roughness: 0.6, sheen: 0.5, sheenColor: new THREE.Color(0x9fd0ff) });
  const wings = [-1, 1].map(sx => {
    const pivot = new THREE.Group(); pivot.position.set(sx * 2.2, 3, -0.4);
    const w = new THREE.Mesh(new THREE.ShapeGeometry(ws, 32), memb); w.scale.x = sx; w.rotation.x = -0.2;
    // arm bone to the wrist, then three long fingers spreading from the wrist (like a bat)
    for (const [x0, y0, x, y] of [[0, 0, 2.5, 3.2], [2.5, 3.2, 6.5, 4.2], [2.5, 3.2, 8.5, 2.4], [2.5, 3.2, 5.6, -0.8]]) {
      const len = Math.hypot(x - x0, y - y0), b = new THREE.Mesh(new THREE.CylinderGeometry(0.05, x0 ? 0.09 : 0.16, len, 10), dark);
      b.position.set((x0 + x) / 2, (y0 + y) / 2, 0.03); b.rotation.z = Math.atan2(y - y0, x - x0) - Math.PI / 2; w.add(b);
      const knuckle = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), dark); knuckle.position.set(x, y, 0.03); w.add(knuckle);
    }
    const claw = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.5, 8), tooth); claw.position.set(2.5, 3.5, 0.05); claw.rotation.z = -0.4; w.add(claw);
    pivot.add(w); B.add(pivot); return pivot;
  });
  // five necks: scaled tube + pale belly plates underneath + a row of spines on top
  const necks = [];
  const NN = 5, SEG = 14;
  for (let n = 0; n < NN; n++) {
    const a = (n - (NN - 1) / 2) * 0.42;
    const segs = [];
    for (let i = 0; i < SEG; i++) {
      const r = 0.7 - i * 0.025;
      const s = new THREE.Object3D();
      if (i % 2 === 0 && i > 0) { const sp = new THREE.Mesh(new THREE.ConeGeometry(r * 0.28, r * 0.95, 8), spikeM); sp.position.y = r * 0.9; sp.rotation.x = -0.7; s.add(sp); }
      if (i > 0) { const pl = new THREE.Mesh(new THREE.SphereGeometry(r * 0.75, 16, 8), pale); pl.scale.set(1, 0.22, 1.35); pl.position.y = -r * 0.66; s.add(pl); }
      segs.push(s); B.add(s);
    }
    const tube = new THREE.Mesh(new THREE.BufferGeometry(), neckSkin); B.add(tube);
    // head: long reptile skull, brow ridges, nostrils, slit-pupil eyes, hinged jaw with rows of teeth, frill of spines
    const head = new THREE.Group();
    const cran = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 18), headSkin); cran.scale.set(1, 0.72, 1.1); cran.position.set(0, 0.06, -0.12); head.add(cran);
    const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.42, 1.1, 20), headSkin); snout.rotation.x = Math.PI / 2; snout.scale.set(1.1, 1, 0.6); snout.position.set(0, 0.02, 0.55); head.add(snout);
    const lip = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.38, 1.0, 20, 1, true), gum); lip.rotation.x = Math.PI / 2; lip.scale.set(1.05, 1, 0.25); lip.position.set(0, -0.12, 0.55); head.add(lip);
    for (const sx of [-1, 1]) {
      const brow = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), headSkin); brow.scale.set(0.55, 0.28, 1.2); brow.position.set(sx * 0.27, 0.25, 0.22); brow.rotation.y = sx * 0.25; head.add(brow);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), eyeM); eye.position.set(sx * 0.33, 0.16, 0.32); head.add(eye);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), slit); pupil.scale.set(0.22, 1, 0.3); pupil.position.set(sx * 0.39, 0.16, 0.39); pupil.rotation.y = sx * 0.6; head.add(pupil);
      const nos = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), slit); nos.scale.set(1.4, 0.6, 1); nos.position.set(sx * 0.11, 0.13, 1.06); head.add(nos);
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.1, 1.0, 12), spikeM); horn.position.set(sx * 0.3, 0.35, -0.5); horn.rotation.set(-1.15, 0, sx * 0.3); head.add(horn);
      for (let k = 0; k < 3; k++) { const fr = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.55 - k * 0.1, 8), spikeM); fr.position.set(sx * (0.42 + k * 0.04), 0.05 - k * 0.12, -0.35 - k * 0.05); fr.rotation.set(-1.3, 0, sx * (0.9 + k * 0.25)); head.add(fr); }
      for (let k = 0; k < 8; k++) { const z = 0.2 + k * 0.11; const t = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.13 + (k === 1 ? 0.08 : 0), 6), tooth); t.position.set(sx * (0.35 - (z - 0.2) * 0.2), -0.16, z); t.rotation.x = Math.PI; head.add(t); }
    }
    // lower jaw on a hinge (the group rotates when it roars)
    const jaw = new THREE.Group(); jaw.position.set(0, -0.15, -0.1); head.add(jaw);
    const jb = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.35, 1.05, 18), dark); jb.rotation.x = Math.PI / 2; jb.scale.set(1.05, 1, 0.42); jb.position.set(0, -0.08, 0.6); jaw.add(jb);
    const tongue = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.6, 4, 8), gum); tongue.rotation.x = Math.PI / 2; tongue.scale.x = 1.6; tongue.position.set(0, 0.0, 0.55); jaw.add(tongue);
    for (const sx of [-1, 1]) for (let k = 0; k < 7; k++) { const z = 0.25 + k * 0.11; const t = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.12, 6), tooth); t.position.set(sx * (0.3 - (z - 0.25) * 0.2), 0.04, z + 0.05); jaw.add(t); }
    B.add(head);
    necks.push({ a, segs, head, jaw, tube, ph: n * 1.3 });
  }
  shadows(g);
  const order = [2, 0, 4, 1, 3], eyeLive = new THREE.Color(0x7ff6ff), eyeDead = new THREE.Color(0x1c3550);
  const rips = necks.map(nk => ripple(g, new V3(Math.sin(nk.a) * 8.6, 0.06, 1.6 + Math.cos(nk.a) * 7.6), 2.2));
  const bigRip = [ripple(g, new V3(0, 0.06, 0), 7), ripple(g, new V3(0, 0.06, 0), 5)];
  necks.forEach(nk => { nk.deadAt = -1; nk.lunge = 0; nk.f = 0; });
  const api = {
    obj: g, B, necks, dive: 0, attackHeads: [0, 2, 4],
    alive: () => necks.filter(nk => nk.deadAt < 0).length,
    killHead(n, t) { if (necks[n].deadAt < 0) necks[n].deadAt = t; },
    headPos: n => necks[n].head.getWorldPosition(new V3()),
    mouthPos: n => necks[n].head.localToWorld(new V3(0, -0.1, 1.1)),
    tick(t) {
      const dt = Math.min(0.05, t - (api._t ?? t) || 0.016); api._t = t;
      const n = st.name, hd = n === 'Death' ? t - st.t0 : -1, td = t - st.t0;
      // on death every head still up falls in order
      if (n === 'Death') necks.forEach((nk, i) => { if (nk.deadAt < 0) nk.deadAt = st.t0 + 0.3 + order.indexOf(i) * 0.35; });
      const alive = 1 - (hd < 0 ? 0 : clamp01(hd / 0.6));
      const hit = n === 'Hit' ? Math.sin(clamp01(td / 0.5) * Math.PI) : 0;
      necks.forEach((nk, i) => {
        const since = nk.deadAt < 0 ? -1 : t - nk.deadAt;
        nk.f = since < 0 ? 0 : easeIn(clamp01(since / 0.9));
        const f = nk.f;
        const jolt = since < 0 ? 0 : Math.sin(clamp01((since + 0.3) / 0.3) * Math.PI) * 0.6;
        // attack: chosen heads rear back, then strike forward (smooth in and out)
        const want = n === 'Attack' && api.attackHeads.includes(i) ? (td < 0.5 ? -0.5 * smooth(td / 0.5) : Math.sin(clamp01((td - 0.5) / 0.6) * Math.PI)) : 0;
        nk.lunge = follow(nk.lunge, want * (1 - f), 12, dt);
        const pts = [];
        for (let k = 0; k < SEG; k++) {
          const u = k / (SEG - 1);
          const sway = Math.sin(t * 0.9 + nk.ph + u * 2) * 0.6 * u * (1 - f);
          const live = new V3(Math.sin(nk.a) * (1.2 + u * 4.2) + sway, 3.2 + Math.sin(u * Math.PI * 0.85) * 4.8 + u * 1.2 + Math.sin(t * 1.3 + nk.ph) * 0.3 * u * alive + jolt * u - nk.lunge * u * u * 2.2 - hit * u * 0.6, 1.6 + Math.cos(nk.a) * u * 3.6 + nk.lunge * u * u * 4.5 - hit * u * 0.8);
          const dead = new V3(Math.sin(nk.a) * (1.5 + u * 7), 3.2 * (1 - u) + 0.75 * u + Math.sin(u * Math.PI) * 1.1, 1.6 + Math.cos(nk.a) * u * 6.5);
          pts.push(live.lerp(dead, f));
        }
        pts.forEach((p, k) => { nk.segs[k].position.copy(p); if (k) nk.segs[k].lookAt(B.localToWorld(pts[k - 1].clone())); });
        nk.tube.geometry.dispose();
        nk.tube.geometry = taperTube(pts, 0.75, 0.38, 48, 16);
        nk.tube.castShadow = true;
        const end = pts[SEG - 1], prev = pts[SEG - 2];
        nk.head.position.copy(end).add(end.clone().sub(prev).normalize().multiplyScalar(0.5));
        const look = new V3(Math.sin(nk.a) * 2, -1.2 - nk.lunge * 1.5, 4).lerp(new V3(Math.sin(nk.a) * 3, -0.6, Math.cos(nk.a) * 2), f);
        nk.head.lookAt(B.localToWorld(end.clone().add(look)));
        nk.head.rotation.z += f * (i % 2 ? 0.9 : -0.9);
        nk.jaw.rotation.x = (0.15 + Math.max(0, Math.sin(t * 1.7 + nk.ph)) * 0.45 + Math.max(0, nk.lunge) * 0.6) * (1 - f) + 0.55 * f;
        rips[i](since < 0 ? -1 : since - 0.9);
      });
      const wf = hd < 0 ? 0 : smooth(clamp01((hd - 0.8) / 1.4));
      wings.forEach((w, j) => { const s = j ? 1 : -1; w.rotation.z = s * ((0.25 + Math.sin(t * 1.1) * 0.25) * (1 - wf) - 0.85 * wf); w.rotation.y = -s * (0.5 * (1 - wf) + 0.1 * wf); });
      torso.position.y = 1.2 + Math.sin(t * 1.1) * 0.15 * alive;
      eyeM.color.copy(eyeLive).lerp(eyeDead, hd < 0 ? 0 : clamp01((hd - 0.4) / 2));
      const sk = hd < 0 ? 0 : smooth(clamp01((hd - 2.8) / 3.2));
      B.position.y = -5 * sk - 11 * smooth(api.dive); B.rotation.z = 0.22 * sk; B.rotation.x = -0.08 * sk;
      bigRip[0](hd < 0 ? -1 : hd - 3.2); bigRip[1](hd < 0 ? -1 : hd - 4.4);
    },
    set(name, t) { if (st.name === name) return; st.name = name; st.t0 = t; },
  };
  return api;
}

// =================== Dragon ===================
// "Red Dragon" by Tomek Zamojski (CC-BY). No bones: the wings flap through a vertex-shader
// bend, the body moves by code. obj = outer group (the game moves it); moves: Idle, Walk/Run
// (fast flight), Attack (bite lunge), Breath (rears up, fire from the mouth), Hit, Death.
export function makeDragon(st) {
  const flap = { value: 0 };
  const model = GLB.dragon_boss.scene.clone(true);
  model.traverse(o => {
    if (!o.isMesh) return;
    o.material = o.material.clone(); o.material.flatShading = true; o.material.roughness = 0.7;
    o.material.onBeforeCompile = sh => {
      sh.uniforms.uFlap = flap;
      sh.vertexShader = 'uniform float uFlap;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        { float ax = abs(transformed.x) - 1.3;
          if (ax > 0.0) { float s = sign(transformed.x), a = uFlap * smoothstep(0.0, 1.5, ax);
            vec2 p = vec2(ax, transformed.y - 3.0); float c = cos(a), n = sin(a);
            p = vec2(c * p.x - n * p.y, n * p.x + c * p.y);
            transformed.x = s * (p.x + 1.3); transformed.y = p.y + 3.0; } }`);
    };
    o.castShadow = true;
  });
  const d = fitInto(model, 26); // wingspan about 26 m
  { d.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(model, true); model.position.y -= b.min.y - d.position.y; } // feet at y = 0
  const root = new THREE.Group(); root.add(d);
  const glow = new THREE.PointLight(0xff6a1a, 60, 25); glow.position.set(0, 6, 6); d.add(glow);
  // mouth: centre of the nose mesh, in the dragon's own space
  // mouth = the front-most vertex of the model (the snout tip), in the dragon group space
  const noseC = new V3(0, 0, -1e9); d.updateMatrixWorld(true);
  model.traverse(o => { if (!o.isMesh) return; const pa = o.geometry.attributes.position, v = new V3(); for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld); d.worldToLocal(v); if (Math.abs(v.x) < 1 && v.z > noseC.z) noseC.copy(v); } });
  const dust = dustCloud(root, new V3(0, 0.6, 0), 5);
  const sm = { flapRate: 3.5, flapAmp: 0.5, phase: 0, lunge: 0, rear: 0, tilt: 0 };
  let fallY0 = 0, impact = -1, lastT = 0;
  return {
    obj: root, inner: d,
    mouth: () => d.localToWorld(noseC.clone()),
    // ground = ground height under the dragon (used while it falls on death)
    tick(t, ground = 0) {
      const dt = Math.min(0.05, t - lastT || 0.016); lastT = t;
      const n = st.name, td = t - st.t0;
      if (n !== 'Death') {
        const fast = n === 'Walk' || n === 'Run';
        sm.flapRate = follow(sm.flapRate, fast ? 6.5 : n === 'Breath' ? 2.2 : 3.5, 3, dt);
        sm.flapAmp = follow(sm.flapAmp, fast ? 0.7 : n === 'Breath' ? 0.35 : 0.5, 3, dt);
        sm.phase += sm.flapRate * dt;
        flap.value = Math.sin(sm.phase) * sm.flapAmp;
        // body bobs with each wing beat (down-stroke lifts it)
        d.position.y = Math.sin(sm.phase - 1) * 0.5;
        sm.tilt = follow(sm.tilt, fast ? 0.12 : 0, 3, dt);
        // bite: draw back, then lunge; breath: rear up and hold, head forward
        const bite = n === 'Attack' ? (td < 0.45 ? -0.35 * smooth(td / 0.45) : Math.sin(clamp01((td - 0.45) / 0.65) * Math.PI)) : 0;
        sm.lunge = follow(sm.lunge, bite, 14, dt);
        sm.rear = follow(sm.rear, n === 'Breath' ? (td < 0.7 ? smooth(td / 0.7) : 0.6) : 0, 6, dt);
        const hit = n === 'Hit' ? Math.exp(-td * 4) : 0;
        d.position.z = sm.lunge * 4 - hit * 1.5;
        d.rotation.set(sm.tilt + sm.lunge * 0.35 - sm.rear * 0.25, 0, Math.sin(td * 30) * 0.08 * hit);
        glow.intensity = 60 + sm.rear * 80; impact = -1; fallY0 = root.position.y; dust(-1);
        return;
      }
      // death: wings go stiff, free fall, crash, bounce, roll over, light dies
      flap.value = Math.max(-0.4, 0.5 * Math.cos(td * 2));
      const ft = Math.max(0, td - 0.25), y = fallY0 - 0.5 * 9.8 * ft * ft;
      if (y <= ground && impact < 0) impact = td;
      const it = impact < 0 ? 0 : td - impact;
      if (impact >= 0) flap.value = -0.25 * smooth(clamp01(it / 0.6));
      root.position.y = Math.max(ground, y);
      d.position.y = impact < 0 ? 0 : Math.abs(Math.sin(it * 9)) * Math.exp(-it * 6) * 0.6;
      d.position.z = 0;
      d.rotation.z = impact < 0 ? ft * 0.15 : 0.2 + smooth(clamp01(it / 1.2)) * 0.35;
      d.rotation.x = impact < 0 ? -ft * 0.1 : smooth(clamp01(it / 1.2)) * 0.08;
      glow.intensity = 60 * (1 - clamp01((td - 1.2) / 2));
      dust(impact < 0 ? -1 : it);
    },
    set(name, t) { if (st.name === name) return; st.name = name; st.t0 = t; },
  };
}
