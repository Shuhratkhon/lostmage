// The three bosses in motion: Centaur (Mountains), Hydra (Swamps), Dragon (Valleys).
// Each make*() takes a state { name, t0 } and returns { obj, tick(t), set(name, t), ... }.
// Legs are solved every frame so feet and hooves plant on the ground; every move eases in
// and out of the next one.
import * as THREE from 'three';
import { creature, V3, clamp01, easeIn, easeOut, smooth, follow } from './models.js';
import { reach, setWorldQ, rotOf, frame } from './art/rig.js';
import { FING } from './art/bigs.js';
export { clamp01, easeIn, easeOut, smooth };

const Q = THREE.Quaternion, TAU = Math.PI * 2, mix = (a, b, t) => a + (b - a) * t, S = Math.sin, SD = [['L', 1], ['R', -1]];
// effects the game plugs in (dust, splashes, sounds)
export const bossFx = { dust() { }, splash() { }, sound() { }, shake() { } };
const vf = (cur, want, rate, dt) => cur.lerp(want, 1 - Math.exp(-rate * dt));

// one foot of a walking cycle. ph 0..1; returns z (steps), y (lift), p (toe roll), down
function step(ph, duty, stride, lift) {
  ph = ((ph % 1) + 1) % 1; if (ph < duty) { const u = ph / duty; return { z: stride * (0.5 - u), y: 0, p: 0.5 * smooth((u - 0.75) / 0.25), u }; }
  const u = (ph - duty) / (1 - duty); return { z: stride * (smooth(u) - 0.5), y: lift * S(Math.PI * u ** 0.85), p: u < 0.6 ? 0.5 + 0.7 * S(Math.PI * clamp01(u / 0.6)) - 0.5 * u / 0.6 : -0.15 * S(Math.PI * (u - 0.6) / 0.4), u: -1 };
}

// =================== Centaur ===================
// Moves: Idle, Walk, Run, Windup (rears, spear drawn back), Attack (straight thrust), Throw, Roar, Hit, Death.
export function makeCentaur(st) {
  const obj = creature('centaur', { cull: false, keepHair: true, hairShadow: true }), sp = creature('spear', { cull: false }), I = obj.userData.I, b = I.bones, R = I.root, rest = Object.fromEntries(I.art.bones.map(d => [d.name, new V3(...d.p)]));
  obj.scale.setScalar(5.6); obj.userData.near = 9; const spear = sp.userData.I.root; sp.removeFromParent(); R.add(spear);
  const legs = [['HD', 'L', 0, 0], ['HD', 'R', 0.5, 0.12], ['FC', 'L', 0.25, 0.42], ['FC', 'R', 0.75, 0.56]].map(([f, s, a, c]) => ({ front: f === 'FC', s, a, c, was: 0 }));
  const curl = I.art.info.curl, thumb = I.art.info.thumb, D = { L: new V3(0.64, -0.768, 0), R: new V3(-0.64, -0.768, 0) }, N = { L: new V3(-0.768, -0.64, 0), R: new V3(0.768, -0.64, 0) }, hk = 1.15 * 1.12, off = s => D[s].clone().multiplyScalar(0.088 * hk).addScaledVector(N[s], 0.028 * hk);
  // spear poses: where the right hand is (from the chest, in body space), where the spear points, left hand on it?
  const POSE = { Idle: [[-0.5, -0.16, 0.3], [0.04, 1, 0.1], 0], Run: [[-0.42, -0.12, 0.12], [0.1, 0.1, 1], 1], Windup: [[-0.44, 0.16, -0.26], [0.14, -0.02, 1], 1], Attack: [[-0.14, 0.12, 0.6], [0, -0.05, 1], 1], Throw: [[-0.3, 0.42, 0.5], [0, 0.0, 1], 0], Roar: [[-0.55, 0.55, 0.15], [-0.15, 1, 0.05], 0], Tired: [[-0.34, -0.12, 0.44], [0.05, 1, -0.12], 0] };
  const sm = { v: 0, wind: 0, lunge: 0, yaw: 0, pitch: 0, two: 0, look: new V3(0, 0, 1), pos: new V3(...POSE.Idle[0]), dir: new V3(...POSE.Idle[1]).normalize(), roar: 0, turn: 0, tired: 0 }; let last = 0, ph = 0, bp = 0, fell = false, lastYaw = 0;
  const rq = new Q(), W = (x, y, z) => R.localToWorld(new V3(x, y, z)), dirW = (x, y, z) => new V3(x, y, z).applyQuaternion(rq);
  const api = {
    obj, speed: 0, look: null, spearTip: () => spear.localToWorld(new V3(0, 2, 0)),
    tick(t) {
      const dt = Math.min(0.05, t - last || 0.016); last = t; const n = st.name, td = t - st.t0, dead = n === 'Death';
      R.getWorldQuaternion(rq); { const y = obj.rotation.y; let d = y - lastYaw; d = Math.atan2(S(d), Math.cos(d)); lastYaw = y; sm.turn = follow(sm.turn, dead ? 0 : d / dt, 5, dt); }
      sm.v = follow(sm.v, dead ? 0 : api.speed / 5.6, 8, dt); const v = sm.v, turning = Math.abs(sm.turn) * 0.45, gv = Math.max(v, turning > 0.15 ? turning * 0.6 : 0), g = smooth((v - 1.5) / 1.2), amp = smooth(gv / 0.35);
      const stride = mix(0.72, 1.45, g) * amp, duty = mix(0.64, 0.36, g); ph += Math.max(0.25, gv) * duty / mix(0.72, 1.45, g) * dt * amp;
      sm.wind = follow(sm.wind, n === 'Windup' || n === 'Roar' ? 1 : 0, 6, dt); sm.roar = follow(sm.roar, n === 'Roar' ? 1 : 0, 6, dt);
      const thrust = n === 'Attack' ? (td < 0.16 ? easeOut(td / 0.16) : 1 - smooth((td - 0.3) / 0.35)) : 0; sm.lunge = follow(sm.lunge, thrust, 24, dt);
      const hit = n === 'Hit' ? S(clamp01(td / 0.42) * Math.PI) : 0, buck = dead ? smooth((td - 0.15) / 0.65) : 0, fr = dead ? clamp01((td - 0.75) / 0.7) : 0, fall = easeIn(fr), bounce = dead && td > 1.45 ? Math.exp(-(td - 1.45) * 5) * S((td - 1.45) * 17) * 0.05 : 0;
      if (dead && td > 1.42 && !fell) { fell = true; bossFx.dust(W(0.5, 0.05, -0.2), 5); bossFx.shake(0.6); bossFx.sound('thud', obj.position); } if (!dead) fell = false;
      sm.tired = follow(sm.tired, n === 'Tired' ? 1 : 0, 3, dt); bp += dt * (1.6 + sm.tired * 2.8); const c1 = ph * TAU, br = S(bp) * (1 + sm.tired * 3.5); // out of breath: deep, quick breaths
      // ---- horse body: rears on the wind-up, rocks in the gallop, topples on death ----
      const rear = sm.wind * 0.36, rock = g * amp * S(c1 - 0.6) * 0.085;
      b.Body.position.set(rest.Body.x - fall * 0.35, rest.Body.y + 0.008 * br + S(c1 * 2) * 0.012 * amp * (1 - g) + g * amp * S(c1 + 0.9) * 0.05 + rear * 0.42 - buck * 0.42 * (1 - fall) - fall * 0.88 + Math.abs(bounce) - sm.lunge * 0.05, rest.Body.z - rear * 0.2 + sm.lunge * 0.22 - hit * 0.07);
      b.Body.rotation.set(-rear + rock + sm.lunge * 0.1 + buck * 0.3 * (1 - fall) - hit * 0.08, 0, 1.42 * fall + bounce - sm.turn * 0.05 * clamp01(v), 'YXZ');
      b.Chest.rotation.set(-rock * 0.5, sm.turn * 0.1, 0); b.Rump.rotation.set(rock * 0.9 + rear * 0.25, -sm.turn * 0.1, S(c1) * 0.035 * amp * (1 - g));
      R.updateWorldMatrix(true, true);
      // ---- legs ----
      for (const L of legs) {
        const p = ph + mix(L.a, L.c, g), f = step(p, duty, stride, (L.front ? 0.2 : 0.17) * amp * (1 + g * 0.6)), x = L.s, k = L.front ? 'FC' : 'HD', r0 = rest[k + x];
        if (amp > 0.5 && f.u >= 0 && L.was < 0 && v > 0.4) { bossFx.dust(W(r0.x, 0.02, r0.z + f.z), 0.7 + g); bossFx.sound('hoof', obj.position, g); } L.was = f.u;
        const T = new V3(r0.x, r0.y + f.y, r0.z + f.z + (L.front ? 0 : -0.02)); let pit = f.p;
        if (L.front) { const w = sm.wind, sd = x === 'L' ? 0 : 0.6, pw = S(t * 5 + sd * 3) * 0.05; T.y += w * (0.52 + pw); T.z += w * (0.1 - pw) + sm.lunge * (x === 'L' ? 0.4 : 0.12); pit += w * 1.1; T.lerp(new V3(r0.x * 1.1, 0.12, r0.z - 0.42), buck * (1 - fall)); pit += buck * 1.5; } else { T.z += sm.wind * 0.12 + buck * 0.15 * (1 - fall); T.z -= sm.lunge * 0.1; }
        T.applyMatrix4(R.matrixWorld);
        if (fall > 0) { const by = b.Body, o = new V3(r0.x, r0.y + 0.16 + S(t * 9 + L.a * 9) * 0.03 * Math.exp(-(td - 1.4) * 2) * (td > 1.4 ? 1 : 0), r0.z + (L.front ? 0.12 : -0.1)).sub(rest.Body).applyMatrix4(by.matrixWorld); T.lerp(o, fall); pit = mix(pit, 0.6, fall); }
        if (L.front) { reach(b['FA' + x], b['FB' + x], b['FC' + x], T, dirW(0, 0, 1), new V3(0, 0, 1)); }
        else { b['HA' + x].rotation.x = -(f.z * 0.42) - sm.wind * 0.3 + buck * 0.1; b['HA' + x].updateWorldMatrix(false, true); reach(b['HB' + x], b['HC' + x], b['HD' + x], T, dirW(0, 0.1, -1), new V3(0, 0, -1)); }
        const hq = fall > 0.5 ? b.Body.getWorldQuaternion(new Q()) : rq.clone(), a1 = L.front ? 'FC' : 'HD', a2 = L.front ? 'FD' : 'HE'; setWorldQ(b[a1 + x], hq.clone().multiply(rotOf([pit * 0.6, 0, 0]))); setWorldQ(b[a2 + x], hq.multiply(rotOf([pit, 0, 0])));
      }
      // ---- tail ----
      const tl = 0.12 + g * 0.75 + sm.wind * 0.35 + sm.lunge * 0.3; for (let i = 0; i < 4; i++) b['Tail' + i].rotation.set((i ? 0.12 : 1) * tl + S(c1 * 2 - i * 0.8) * 0.07 * amp + S(t * 1.3 - i * 0.5) * 0.03, 0, S(t * 1.25 - i * 0.7) * (0.07 + i * 0.03) * (1 - fall) - sm.turn * 0.06);
      // ---- warrior: stays upright while the horse moves, twists into the thrust ----
      const key = POSE[n] ? n : n === 'Walk' ? 'Idle' : n === 'Hit' ? 'Run' : 'Idle', P = POSE[key], rate = n === 'Attack' ? 26 : n === 'Throw' ? 18 : 7;
      vf(sm.pos, new V3(...P[0]), rate, dt); vf(sm.dir, new V3(...P[1]).normalize(), rate, dt).normalize(); sm.two = follow(sm.two, st.spearOut === false ? 0 : P[2], 10, dt);
      sm.yaw = follow(sm.yaw, n === 'Windup' ? -0.75 : n === 'Attack' || n === 'Throw' ? 0.6 : n === 'Run' ? -0.3 : 0, n === 'Attack' || n === 'Throw' ? 22 : 7, dt); sm.pitch = follow(sm.pitch, n === 'Attack' ? 0.38 : n === 'Throw' ? 0.3 : n === 'Windup' ? -0.12 : n === 'Run' ? 0.28 : n === 'Roar' ? -0.3 : n === 'Tired' ? 0.5 : 0.02, n === 'Attack' ? 20 : n === 'Tired' ? 3 : 7, dt);
      const up = -b.Body.rotation.x * 0.85 * (1 - fall), limp = buck * 0.55 * (1 - fall * 0.7);
      b.Hips.rotation.set(up * 0.5 + sm.pitch * 0.25 + limp * 0.4, sm.yaw * 0.2, 0); b.Spine.rotation.set(up * 0.3 + sm.pitch * 0.35 + limp - hit * 0.15 + br * 0.012, sm.yaw * 0.35, S(c1) * 0.03 * amp + fall * 0.15); b.Torso.rotation.set(up * 0.2 + sm.pitch * 0.4 + limp - hit * 0.12 - br * 0.018, sm.yaw * 0.45 + hit * 0.25, -S(c1) * 0.03 * amp + fall * 0.12);
      R.updateWorldMatrix(true, true);
      // head follows the player
      { const hp = b.Head.getWorldPosition(new V3()), w = api.look && !dead ? api.look.clone().sub(hp).applyQuaternion(rq.clone().invert()).normalize() : new V3(0, dead ? -0.5 : 0, 1); if (w.z < 0.25) w.z = 0.25; vf(sm.look, w, 5, dt); const yaw = Math.atan2(sm.look.x, sm.look.z), pit = -Math.atan2(sm.look.y, Math.hypot(sm.look.x, sm.look.z)); const q = rq.clone().multiply(rotOf([pit * 0.6 - sm.roar * 0.35 + sm.tired * (0.4 + S(bp) * 0.06), yaw * (1 - sm.tired * 0.7), 0])); if (fall > 0) q.slerp(b.Torso.getWorldQuaternion(new Q()).multiply(rotOf([0.3, 0.2, 0.4])), fall); const nq = b.Torso.getWorldQuaternion(new Q()).slerp(q, 0.5); setWorldQ(b.Neck, nq); setWorldQ(b.Head, q); b.Jaw.rotation.x = 0.03 + sm.roar * 0.4 + sm.lunge * 0.3 + hit * 0.3 + buck * 0.25 + sm.tired * (0.2 + S(bp) * 0.1); }
      // spear, then both arms reach for it
      spear.visible = st.spearOut !== false; const ch = R.worldToLocal(b.Torso.getWorldPosition(new V3())), gp = sm.pos.clone().add(ch), gd = sm.dir.clone(); gp.y += S(c1 * 2) * 0.01 * amp;
      if (dead) { const k = easeIn(clamp01((td - 0.35) / 0.65)); gp.lerp(new V3(-0.95, 0.04, 0.6), k); gd.lerp(new V3(-0.35, 0.01, 1).normalize(), k).normalize(); }
      spear.position.copy(gp); spear.quaternion.setFromUnitVectors(new V3(0, 1, 0), gd); spear.updateWorldMatrix(true, true);
      const loose = dead ? smooth((td - 0.3) / 0.2) : 0, gw = gd.clone().applyQuaternion(rq);
      for (const [s, x] of SD) {
        const u = b['UpperArm' + s], l = b['LowerArm' + s], f = b['Fist' + s], hold = (s === 'R' ? (st.spearOut === false ? 0 : 1) : sm.two) * (1 - loose), grip = W(...gp.clone().addScaledVector(gd, s === 'R' ? 0 : 0.56).toArray());
        const free = s === 'L' ? new V3(0.46 + sm.roar * 0.15, -0.34 + 0.01 * br + sm.roar * 0.55, 0.16 + S(c1) * 0.05 * amp + sm.roar * 0.1) : new V3(-0.34, 0.05, 0.6); if (dead) free.set(0.5 * x, -0.35 - fall * 0.1, 0.25); if (n === 'Throw' && s === 'L') free.set(0.4, -0.1, -0.35);
        const fw = b.Torso.localToWorld(free.clone()); if (!dead) { fw.copy(W(...free.clone().add(ch).toArray())); } else if (fall > 0) { const o = R.worldToLocal(fw.clone()); o.y = mix(o.y, 0.1, fall); fw.copy(R.localToWorld(o)); }
        const fd = l.getWorldPosition(new V3()).sub(f.getWorldPosition(new V3())).negate().normalize(), gq = frame(gw, fd, new Q()).multiply(frame(new V3(0, 0, 1), D[s], new Q()).invert()), wr = grip.sub(off(s).applyQuaternion(gq).multiplyScalar(5.6));
        reach(u, l, f, fw.lerp(wr, hold), dirW(x * 0.8, -0.55, -0.7), new V3(0, 0, -1)); const lq = l.getWorldQuaternion(new Q()); setWorldQ(f, lq.slerp(gq, hold * 0.92));
        const cg = mix(0.35, 1, hold); for (const [fn, k] of [['FingA', 1], ['FingB', 1.15]]) b[fn + s].quaternion.setFromAxisAngle(new V3(...curl[s]), cg * 1.45 * k); b['Thumb' + s].quaternion.setFromAxisAngle(new V3(...thumb[s]), cg * 0.75);
      }
    },
    set(name, t) { if (st.name === name) return; st.name = name; st.t0 = t; },
  };
  return api;
}

// =================== Hydra ===================
// Five heads. Moves: Idle, Attack (chosen heads strike), Roar, Hit, Death. dive 0..1 sinks it.
export function makeHydra(st) {
  const g = new THREE.Group(), B = new THREE.Group(); g.add(B); const body = creature('hydraBody', { cull: false }), bb = body.userData.I.bones; body.userData.near = 5; B.add(body);
  const NN = 5, SEG = 14, necks = []; for (let n = 0; n < NN; n++) { const c = creature('hydraNeck', { cull: false }), q = c.userData.I; c.userData.near = 4; B.add(c); necks.push({ a: (n - 2) * 0.42, ph: n * 1.3, c, b: q.bones, head: q.bones.Head, jaw: q.bones.Jaw, deadAt: -1, lunge: 0, f: 0, mat: q.mats[0], sc: 0.94 + (n % 3) * 0.05, look: new V3(0, -0.3, 1) }); }
  const order = [2, 0, 4, 1, 3], sm = { roar: 0, hit: 0, tired: 0 }, _x = new V3(), _y = new V3(), _z = new V3(), m4 = new THREE.Matrix4(); let splashed = [];
  // orientation with +z along the neck and the spines on the back
  const along = (dir, ref, q) => { _z.copy(dir).normalize(); _y.copy(ref).addScaledVector(_z, -ref.dot(_z)); if (_y.lengthSq() < 1e-6) _y.set(0, 1, 0); _y.normalize(); _x.crossVectors(_y, _z); return q.setFromRotationMatrix(m4.makeBasis(_x, _y, _z)); };
  const api = {
    obj: g, B, necks, dive: 0, attackHeads: [0, 2, 4], look: null,
    alive: () => necks.filter(k => k.deadAt < 0).length,
    killHead(n, t) { if (necks[n].deadAt < 0) { necks[n].deadAt = t; bossFx.sound('screech', api.headPos(n)); } },
    headPos: n => necks[n].head.getWorldPosition(new V3()), mouthPos: n => necks[n].head.localToWorld(new V3(0, -0.15, 1.15)),
    revive() { necks.forEach(k => { k.deadAt = -1; k.f = 0; k.mat.userData.u.uTint.value.setRGB(1, 1, 1); k.mat.userData.u.uGlow.value = 1; }); splashed = []; },
    tick(t) {
      const dt = Math.min(0.05, t - (api._t ?? t) || 0.016); api._t = t; const n = st.name, td = t - st.t0, hd = n === 'Death' ? td : -1;
      if (n === 'Death') necks.forEach((k, i) => { if (k.deadAt < 0) k.deadAt = st.t0 + 0.3 + order.indexOf(i) * 0.4; });
      const alive = 1 - (hd < 0 ? 0 : clamp01(hd / 0.6)); sm.hit = follow(sm.hit, n === 'Hit' ? S(clamp01(td / 0.5) * Math.PI) : 0, 16, dt); sm.roar = follow(sm.roar, n === 'Roar' ? 1 : 0, 4, dt); sm.tired = follow(sm.tired, n === 'Tired' ? 1 : 0, 2.2, dt);
      B.updateWorldMatrix(true, false); const lookL = api.look ? B.worldToLocal(api.look.clone()) : null;
      necks.forEach((k, i) => {
        const since = k.deadAt < 0 ? -1 : t - k.deadAt; k.f = since < 0 ? 0 : easeIn(clamp01(since / 1.05)); const f = k.f, jolt = since < 0 ? 0 : S(clamp01(since / 0.35) * Math.PI) * 0.9;
        const atk = n === 'Attack' && api.attackHeads.includes(i), want = atk ? (td < 0.5 ? -0.75 * smooth(td / 0.5) : td < 0.72 ? mix(-0.75, 1, easeOut((td - 0.5) / 0.22)) : 1 - smooth((td - 0.78) / 0.6)) : 0; k.lunge = follow(k.lunge, want * (1 - f), 20, dt);
        const pts = [], sa = S(k.a), ca = Math.cos(k.a);
        for (let q = 0; q < SEG; q++) {
          const u = q / (SEG - 1), lv = 1 - f, wv = S(t * 0.95 + k.ph - u * 2.6), w2 = S(t * 0.6 + k.ph * 2 - u * 3.4);
          // an S-shaped neck: up and back first, then over and forward
          const s1 = S(u * Math.PI * 0.95), back = S(u * Math.PI * 1.35) * 1.5 * (1 - Math.max(0, k.lunge) * 0.8), live = new V3(sa * (1.3 + u * 4.4) + wv * 0.95 * u * lv, 3.1 + S(Math.min(1, u * 1.2) * Math.PI / 2) * 5.1 + [-0.5, 0.9, 1.9, 0.5, -0.7][i] * u - u ** 4 * 1.9 + s1 * 0.5 + w2 * 0.6 * u * alive + jolt * u * 1.5 + sm.roar * u * 1.1 - k.lunge * u * u * (k.lunge > 0 ? 4.4 : 1.4) - sm.hit * u * 0.8 - sm.tired * u * u * (3.6 + S(t * 3.4 + k.ph) * 0.35), 1.6 + ca * u * 3.5 - back * ca + k.lunge * u * u * (k.lunge > 0 ? 5.2 : 1.6) - sm.hit * u * 1.2 - sm.roar * u * 0.8);
          const lie = new V3(sa * (1.3 + u * 7.4) + S(u * 5 + k.ph) * 0.8 * u, 3.1 * (1 - u) ** 1.4 + 0.35 * u + S(u * Math.PI) * 0.9 + Math.exp(-Math.max(0, since - 1.05) * 4) * S(Math.max(0, since - 1.05) * 14) * 0.25 * u * (since > 1.05 ? 1 : 0), 1.6 + ca * u * 6.8); pts.push(live.lerp(lie, f));
        }
        const ref = new V3(-sa * 0.9, 0.55, -ca * 0.9); for (let q = 0; q < SEG; q++) { const bn = k.b['N' + q], d = pts[Math.min(SEG - 1, q + 1)].clone().sub(pts[Math.max(0, q - 1)]); bn.position.copy(pts[q]); along(d, ref, bn.quaternion); bn.scale.setScalar(k.sc); }
        const end = pts[SEG - 1], d = end.clone().sub(pts[SEG - 2]).normalize(), h = k.head; h.position.copy(end).addScaledVector(d, 0.42); h.scale.setScalar(k.sc * 1.12);
        const lk = lookL && f < 0.9 ? lookL.clone().sub(h.position).normalize() : new V3(sa * 0.5, -0.3, 1).normalize(); lk.x += S(t * 0.8 + k.ph) * 0.12; lk.y += S(t * 1.1 + k.ph * 2) * 0.08 + sm.roar * 0.9 - sm.tired * 0.5; if (f > 0) lk.lerp(new V3(sa, -0.15, ca), f); vf(k.look, lk.normalize(), 6, dt).normalize();
        along(k.look, new V3(0, 1, 0), h.quaternion); if (f > 0) h.quaternion.multiply(new Q().setFromAxisAngle(new V3(0, 0, 1), f * (i % 2 ? 1 : -1) * 1.1));
        // jaws: a slow breath, wide open on a strike or a roar
        k.jaw.rotation.x = (0.05 + Math.max(0, S(t * 1.3 + k.ph) - 0.55) * 0.5 + (atk ? clamp01(td / 0.45) * 0.55 * (1 - smooth((td - 0.8) / 0.4)) : 0) + sm.roar * (0.65 + S(t * 26) * 0.03) + sm.tired * (0.24 + S(t * 3.4 + k.ph) * 0.12)) * (1 - f) + 0.42 * f;
        if (since >= 0) { const m = k.mat.userData.u, c = clamp01(since / 1.6); m.uTint.value.setRGB(mix(1, 0.32, c), mix(1, 0.27, c), mix(1, 0.24, c)); m.uGlow.value = Math.max(0, 1 - since * 0.8); if (since > 1 && !splashed[i]) { splashed[i] = true; bossFx.splash(h.getWorldPosition(new V3()).setY(0.1), 1.3); } }
      });
      const sk = hd < 0 ? 0 : smooth((hd - 2.8) / 3.4); if (hd > 3.2 && !splashed[9]) { splashed[9] = true; bossFx.splash(g.position.clone().setY(0.1), 2.4); bossFx.shake(0.5); }
      bb.Body.position.y = 1.2 + S(t * 1.1) * 0.1 * alive; bb.Body.rotation.set(S(t * 0.8) * 0.02 - sm.roar * 0.1, 0, S(t * 0.6) * 0.025); for (let i = 0; i < 5; i++) bb['Tail' + i].rotation.y = S(t * 1.05 - i * 0.7) * (0.12 + i * 0.05) * alive; for (const [s, x] of SD) bb['Arm' + s].rotation.set(S(t * 0.9 + x) * 0.05 * alive, 0, 0);
      B.position.y = -5.5 * sk - 11.5 * smooth(api.dive); B.rotation.z = 0.24 * sk; B.rotation.x = -0.1 * sk;
    },
    set(name, t) { if (st.name === name) return; st.name = name; st.t0 = t; },
  };
  return api;
}

// =================== Dragon ===================
// Walks on four legs with folded wings, or flies (api.fly). Moves: Idle, Walk, Run, Attack (bite),
// Breath (rears its neck, then breathes), Roar, Hit, Death.
export function makeDragon(st) {
  const obj = creature('dragon', { cull: false }), I = obj.userData.I, b = I.bones, R = I.root, rest = Object.fromEntries(I.art.bones.map(d => [d.name, new V3(...d.p)])); obj.userData.near = 4;
  
  const legs = [['H', 'L', 0], ['F', 'L', 0.25], ['H', 'R', 0.5], ['F', 'R', 0.75]].map(([k, s, a]) => ({ k, s, a, was: 0 })), gu = I.mats[0].userData.u.uGlow;
  const sm = { v: 0, air: 0, fold: 0, bite: 0, back: 0, breath: 0, roar: 0, hit: 0, tilt: 0, amp: 0, rate: 4, look: new V3(0, -0.2, 1), turn: 0, legs: 0, tired: 0 }; let last = 0, ph = 0, fp = 0, y0 = 0, crash = -1, lastYaw = 0;
  // wing bones: a spread pose (as sculpted) and a folded pose, given as directions
  const dirs = {}; for (const [s, x] of SD) { const w = [0, 1, 2].map(i => rest['Wing' + i + s]), set = (n, from, to, fold, face) => { const r0 = to.clone().sub(from).normalize(), up = new V3(0, 1, 0), m = v => new V3(v[0] * x, v[1], v[2]); dirs[n + s] = frame(m(fold).normalize(), m(face), new Q()).multiply(frame(r0, up, new Q()).invert()); };
    set('Wing0', w[0], w[1], [0.42, 0.42, -1], [1, 0.25, 0.3]); set('Wing1', w[1], w[2], [-0.02, 0.38, 1], [1, 0.1, 0]); FING.forEach((f, i) => { const tip = new V3(f[0] * x, f[1], f[2]); set('WF' + i, w[2], tip, [0.12 - i * 0.05, -0.16 - i * 0.12, -1], [1, 0.2, 0]); }); }
  const rq = new Q(), qi = new Q(), dirW = (x, y, z) => new V3(x, y, z).applyQuaternion(rq), rz = a => new Q().setFromAxisAngle(new V3(0, 0, 1), a), ry = a => new Q().setFromAxisAngle(new V3(0, 1, 0), a), rx = a => new Q().setFromAxisAngle(new V3(1, 0, 0), a);
  const api = {
    obj, inner: obj, speed: 0, fly: false, alt: 0, look: null, beat: 0,
    mouth: () => b.Head.localToWorld(new V3(0, -0.2, 2.15)),
    tick(t, ground = 0) {
      const dt = Math.min(0.05, t - last || 0.016); last = t; const n = st.name, td = t - st.t0, dead = n === 'Death';
      if (dead) { if (td < 0.05) { y0 = obj.position.y; crash = y0 - ground < 1 ? 0 : -1; } const ft = Math.max(0, td - 0.2), y = y0 - 4.9 * ft * ft; if (crash < 0 && y <= ground) { crash = td; bossFx.dust(obj.position.clone().setY(ground + 0.3), 9); bossFx.shake(1); bossFx.sound('thud', obj.position); } obj.position.y = Math.max(ground, y); }
      const it = dead && crash >= 0 ? td - crash : 0, lie = dead ? smooth(it / 1.3) : 0;
      R.getWorldQuaternion(rq); qi.copy(rq).invert(); { let d = obj.rotation.y - lastYaw; d = Math.atan2(S(d), Math.cos(d)); lastYaw = obj.rotation.y; sm.turn = follow(sm.turn, dead ? 0 : d / dt, 4, dt); }
      sm.v = follow(sm.v, dead ? 0 : api.speed, 6, dt); sm.air = follow(sm.air, dead ? (crash < 0 ? 1 : 0) : api.fly ? 1 : 0, 2.2, dt); const air = sm.air, onG = 1 - air;
      sm.roar = follow(sm.roar, n === 'Roar' ? 1 : 0, 4, dt); sm.tired = follow(sm.tired, n === 'Tired' && !api.fly ? 1 : 0, 2.4, dt); sm.fold = follow(sm.fold, dead ? (crash < 0 ? 0.25 : 0.42) : api.fly ? 0 : n === 'Roar' ? 0.05 : n === 'Breath' ? 0.55 : n === 'Attack' ? 0.7 : n === 'Tired' ? 0.72 : 0.97, 2.6, dt);
      const bite = n === 'Attack' ? (td < 0.45 ? -0.8 * smooth(td / 0.45) : td < 0.75 ? mix(-0.8, 1, easeOut((td - 0.45) / 0.3)) : 1 - smooth((td - 0.8) / 0.45)) : 0; sm.bite = follow(sm.bite, bite, 18, dt);
      sm.back = follow(sm.back, n === 'Breath' ? (td < 0.7 ? smooth(td / 0.6) : 0.25) : 0, 7, dt); sm.breath = follow(sm.breath, n === 'Breath' && td > 0.6 && td < 2.6 ? 1 : 0, 9, dt); sm.hit = follow(sm.hit, n === 'Hit' ? Math.exp(-td * 4) : 0, 20, dt);
      // ---- wing beat ----
      const fast = n === 'Run' || n === 'Walk'; sm.rate = follow(sm.rate, dead ? 1.5 : fast ? 5.4 : 4.6, 3, dt); sm.amp = follow(sm.amp, dead ? 0.1 : air * (fast ? 0.55 : 0.62), 3, dt); const p0 = fp; fp += sm.rate * dt; if (air > 0.6 && !dead && Math.floor((fp + 1.2) / TAU) !== Math.floor((p0 + 1.2) / TAU)) { bossFx.sound('wing', obj.position); if (obj.position.y - ground < 9) bossFx.dust(obj.position.clone().setY(ground + 0.3), 4); }
      const bob = -S(fp - 0.9) * 0.55 * air * (dead ? 0 : 1), breathe = S(t * 1.3) * 0.03 * (1 - sm.tired) + S(t * 3.6) * 0.09 * sm.tired;
      // ---- walking ----
      const tv = Math.abs(sm.turn) * 2.2, gv = Math.max(sm.v, tv > 0.6 ? tv : 0) * onG, amp = smooth(gv / 1.5), stride = 2.5 * amp, duty = 0.64; ph += Math.max(1.2, gv) * duty / 2.5 * dt * amp; const c1 = ph * TAU;
      b.Hips.position.set(rest.Hips.x + S(c1) * 0.1 * amp, rest.Hips.y + bob + breathe + S(c1 * 2) * 0.07 * amp - lie * 1.55 - sm.bite * 0.25 * onG - sm.roar * 0.1 * onG - sm.tired * 0.55 + (dead ? Math.abs(S(it * 8)) * Math.exp(-it * 5) * 0.35 : 0), rest.Hips.z + sm.bite * 1.5 - sm.back * 0.5 - sm.hit * 0.6);
      sm.tilt = follow(sm.tilt, air * (fast ? 0.1 : -0.12), 3, dt); b.Hips.rotation.set(sm.tilt + sm.bite * 0.06 - sm.back * 0.1 - sm.roar * 0.12 + (dead && crash < 0 ? td * 0.25 : 0) * (1 - lie), 0, S(c1) * 0.035 * amp - sm.turn * 0.22 * air + (dead ? (crash < 0 ? td * 0.35 : lie * 0.32) : 0), 'YXZ');
      b.Spine.rotation.set(0, sm.turn * 0.07 + S(c1) * 0.035 * amp, 0); b.Chest.rotation.set(breathe * 0.4 - sm.roar * 0.1, sm.turn * 0.08 - S(c1) * 0.05 * amp, -S(c1) * 0.03 * amp); R.updateWorldMatrix(true, true);
      // ---- neck and head: aim at the player ----
      const hp = b.Neck0.getWorldPosition(new V3()), lk = api.look && !dead ? api.look.clone().sub(hp).applyQuaternion(qi).normalize() : new V3(0, -0.2, 1); if (lk.z < 0.1) lk.z = 0.1; vf(sm.look, lk, 3.5, dt); const yaw = Math.max(-1.1, Math.min(1.1, Math.atan2(sm.look.x, sm.look.z))), ln = Math.max(0, sm.bite), pull = Math.max(0, -sm.bite) + sm.back;
      const flat = air * 0.55 * (n === 'Breath' ? 0.3 : 1); for (let i = 0; i < 5; i++) { const u = i / 4, sway = S(t * 1.1 - i * 0.6) * 0.035 * (1 - lie), pit = 0.03 + ln * mix(0.26, 0.14, u) + flat * 0.22 - pull * (i < 2 ? 0.3 : -0.2) - sm.roar * (i < 2 ? 0.05 : 0.12) + sm.breath * 0.1 + lie * [0.62, 0.32, 0.1, -0.1, -0.1][i] - sm.tilt * 0.15 + sm.tired * [0.3, 0.2, 0.06, -0.04, -0.06][i]; b['Neck' + i].rotation.set(pit + sway * 0.5, yaw * 0.17 + sway + lie * 0.14, lie * 0.05); }
      b.Neck0.updateWorldMatrix(false, true);
      { const h = b.Head.getWorldPosition(new V3()), w = api.look && !dead ? api.look.clone().sub(h).applyQuaternion(qi) : new V3(0, -0.1, 1), y2 = Math.max(-1.5, Math.min(1.5, Math.atan2(w.x, Math.max(0.2, w.z)))), p2 = -Math.atan2(w.y, Math.hypot(w.x, w.z)); const q = rq.clone().multiply(rotOf([Math.max(-0.5, Math.min(1.0, p2 * (n === 'Breath' || n === 'Attack' ? 1 : 0.65))) - pull * 0.35 - sm.roar * 0.75 + sm.tired * (0.2 + S(t * 3.6) * 0.05), y2 * (1 - sm.tired * 0.6), S(t * 0.7) * 0.05])); const inh = b.Neck4.getWorldQuaternion(new Q()); if (dead) q.copy(rq).multiply(rotOf([0.02 + (1 - lie) * 0.3, 0.45 * lie, 0.5 * lie])); q.slerp(inh, 0.12); sm.hq = sm.hq ? sm.hq.slerp(q, 1 - Math.exp(-10 * dt)) : q.clone(); setWorldQ(b.Head, sm.hq); }
      b.Jaw.rotation.x = 0.04 + Math.max(0, S(t * 1.1)) * 0.04 + pull * 0.2 + (n === 'Attack' && td < 0.72 ? smooth(td / 0.5) * 0.7 : 0) + sm.breath * 0.62 + sm.tired * (0.26 + S(t * 3.6) * 0.12) + sm.roar * (0.72 + S(t * 30) * 0.02) + lie * 0.3;
      gu.value = dead ? Math.max(0, 1 - td * 0.45) : 1 + sm.back * 1.8 + sm.breath * 1.5 + sm.roar;
      // ---- tail ----
      for (let i = 0; i < 7; i++) b['Tail' + i].rotation.set((i === 0 ? 0.05 : 0.0) + S(fp - 1 - i * 0.5) * 0.06 * air - air * 0.03 - lie * (i < 2 ? 0.02 : -0.03) - sm.roar * 0.05, S(t * 0.9 - i * 0.55) * (0.05 + i * 0.022) * (1 - lie) + S(c1 - i * 0.5) * 0.06 * amp - sm.turn * 0.1 + lie * 0.12, 0);
      // ---- legs ----
      const gy = dead ? ground : obj.position.y - api.alt; for (const L of legs) {
        const f = step(ph + L.a, duty, stride, 0.75 * amp), fr = L.k === 'F', s = L.s, x = s === 'L' ? 1 : -1, r0 = rest[L.k + 'C' + s];
        if (amp > 0.5 && f.u >= 0 && L.was < 0 && onG > 0.7) { bossFx.dust(R.localToWorld(new V3(r0.x, 0.1, r0.z + f.z)), 1.6); bossFx.sound('stomp', obj.position); bossFx.shake(0.06); } L.was = f.u;
        const T = R.localToWorld(new V3(r0.x + lie * x * 1.2, r0.y + f.y - lie * (fr ? 0.2 : 0.3), r0.z + f.z + (fr ? sm.bite * 0.5 + lie * 1.1 : -lie * 0.3))); T.y += (gy - obj.position.y) * onG; let pit = f.p;
        const k = Math.max(air, 0); if (k > 0.001) { const base = fr ? b.Chest : b.Hips, tuck = new V3(r0.x * 0.85, r0.y + (fr ? 1.75 : 1.35), r0.z + (fr ? -0.9 : -2.2) + S(t * 1.6 + L.a * 6) * 0.12).sub(fr ? rest.Chest : rest.Hips).applyMatrix4(base.matrixWorld); T.lerp(tuck, k); pit = mix(pit, 1.15, k); }
        reach(b[L.k + 'A' + s], b[L.k + 'B' + s], b[L.k + 'C' + s], T, dirW(x * 0.25, 0, fr ? -1 : 1), new V3(x * 0.1, 0, fr ? -1 : 1)); const q = rq.clone().multiply(rotOf([pit, x * 0.08 + lie * x * 0.4, 0])); setWorldQ(b[L.k + 'C' + s], q); setWorldQ(b[L.k + 'D' + s], rq.clone().multiply(rotOf([pit * (k > 0.5 ? 1.2 : 0.25), x * 0.08 + lie * x * 0.4, 0])));
      }
      // ---- wings ----
      const A = sm.amp, glide = 0.1 * air, fo = smooth(sm.fold), un = S(t * 0.8) * 0.03, dn = Math.cos(fp); for (const [s, x] of SD) {
        const fl = d => x * (glide + S(fp - d) * A + (dead ? (crash < 0 ? 0.6 : -0.18 * lie) : 0)), bend = Math.max(0, dn) * A * 0.55; // the wing bends back while it is lifted
        const q0 = rz(fl(0) + x * (sm.roar * 0.55)).multiply(ry(x * (0.1 * air))).slerp(dirs['Wing0' + s].clone().premultiply(rz(x * un)), fo), q1 = rz(fl(0.55) * 1.15 + x * sm.roar * 0.4).multiply(ry(x * bend * 0.9)).slerp(dirs['Wing1' + s], fo);
        b['Wing0' + s].quaternion.copy(q0); b['Wing1' + s].quaternion.copy(q0.clone().invert().multiply(q1)); const inv = q1.clone().invert();
        for (let i = 0; i < 4; i++) { const qf = rz(fl(1.0 + i * 0.06) * 1.3 + x * sm.roar * 0.25).multiply(ry(x * (bend * (1.5 - i * 0.3)))).multiply(rx(-dn * A * 0.12)).slerp(dirs['WF' + i + s], fo); b['WF' + i + s].quaternion.copy(inv.clone().multiply(qf)); b['WG' + i + s].quaternion.copy(rz(x * (S(fp - 1.7) * A * 0.4 - 0.08 * (1 - fo)))); }
      }
    },
    set(name, t) { if (st.name === name) return; st.name = name; st.t0 = t; },
  };
  return api;
}
