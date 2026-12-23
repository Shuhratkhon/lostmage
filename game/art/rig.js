// Skeleton posing and animation. Movements are described as body poses (where the hips,
// hands and feet are, how the spine bends); the solver bends knees and elbows to match, so
// feet really plant on the ground. Poses are sampled into smooth clips for the mixer.
import * as THREE from 'three';
import { makeBones } from './surface.js';

const V3 = THREE.Vector3, Q = THREE.Quaternion, E = THREE.Euler;
export const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smooth = x => { x = clamp01(x); return x * x * (3 - 2 * x); };
const TAU = Math.PI * 2, mix = (a, b, t) => a + (b - a) * t;
const _m = new THREE.Matrix4(), _q = new Q(), _q2 = new Q(), _x = new V3(), _y = new V3(), _z = new V3();

export function frame(dir, pole, out) {
  _x.copy(dir).normalize(); _z.copy(pole).addScaledVector(_x, -pole.dot(_x));
  if (_z.lengthSq() < 1e-8) _z.set(0, 0, 1).addScaledVector(_x, -_x.z);
  _z.normalize(); _y.crossVectors(_z, _x);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}
// two-bone reach: bends the middle joint towards `pole` so that `e` lands on `target`
export function reach(u, l, e, target, pole, restPole) {
  const A = u.getWorldPosition(new V3()), pq = u.parent.getWorldQuaternion(new Q());
  const s = u.getWorldScale(_z).x, a0 = l.position, b0 = e.position, la = a0.length() * s, lb = b0.length() * s;
  const T = target.clone().sub(A); let d = T.length(); const dir = d > 1e-6 ? T.divideScalar(d) : new V3(0, -1, 0); d = Math.min(Math.max(d, Math.abs(la - lb) + 1e-3), (la + lb) * 0.9995);
  const ca = (la * la + d * d - lb * lb) / (2 * la * d), sa = Math.sqrt(Math.max(0, 1 - ca * ca));
  const po = pole.clone().addScaledVector(dir, -pole.dot(dir)); if (po.lengthSq() < 1e-8) po.set(0, 0, 1); po.normalize();
  const K = dir.clone().multiplyScalar(ca * la).addScaledVector(po, sa * la), end = dir.clone().multiplyScalar(d).sub(K);
  const F0 = frame(a0, restPole, new Q()), F1 = frame(K, pole, new Q()), qa = F1.multiply(F0.invert());
  const G0 = frame(b0, restPole, new Q()), G1 = frame(end, pole, new Q()), qb = G1.multiply(G0.invert());
  u.quaternion.copy(pq.invert().multiply(qa)); l.quaternion.copy(qa.clone().invert().multiply(qb));
  u.updateWorldMatrix(false, true);
}
export const setWorldQ = (b, q) => { b.quaternion.copy(b.parent.getWorldQuaternion(_q2).invert().multiply(q)); b.updateWorldMatrix(false, true); };
export const rotOf = (r, order = 'YXZ') => new Q().setFromEuler(new E(r[0], r[1], r[2], order));

// ---------- pose blending ----------
const lerpV = (a, b, t) => (Array.isArray(a) ? a.map((v, i) => mix(v, b[i], t)) : mix(a, b, t));
// keys: [[time 0..1, pose, ease?], ...]; values glide between keys (ease in and out)
export function keyed(base, keys) {
  return t => {
    let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
    const [t0, p0] = keys[i], [t1, p1, ez] = keys[i + 1], u = clamp01((t - t0) / (t1 - t0)), k = ez === 'in' ? u * u : ez === 'out' ? 1 - (1 - u) * (1 - u) : ez === 'lin' ? u : smooth(u);
    const out = {}; for (const n of new Set([...Object.keys(base), ...Object.keys(p0), ...Object.keys(p1)])) { const a = p0[n] ?? base[n], b = p1[n] ?? base[n]; if (a === undefined || b === undefined) { out[n] = a ?? b; continue; } out[n] = lerpV(a, b, k); }
    return out;
  };
}

// ---------- two-legged bodies ----------
export class Biped {
  constructor(art) {
    this.list = makeBones(art.bones); this.b = {}; this.list.forEach(x => (this.b[x.name] = x));
    this.root = new THREE.Group(); this.list.forEach((x, i) => { if (art.bones[i].parent < 0) this.root.add(x); });
    this.root.updateMatrixWorld(true);
    this.rest = {}; art.bones.forEach(d => (this.rest[d.name] = new V3(...d.p)));
    const r = this.rest; this.LL = r.UpperLegL.y - r.FootL.y; this.AL = r.UpperArmL.distanceTo(r.LowerArmL) + r.LowerArmL.distanceTo(r.FistL);
    this.FL = r.ToeL ? r.ToeL.z - r.FootL.z : 0.14; this.info = art.info;
  }
  solve(p) {
    const b = this.b, r = this.rest, LL = this.LL, AL = this.AL;
    for (const x of this.list) { x.quaternion.identity(); }
    b.Hips.position.set(r.Hips.x + p.hip[0] * LL, r.Hips.y + p.hip[1] * LL, r.Hips.z + p.hip[2] * LL);
    b.Hips.quaternion.copy(rotOf(p.hr));
    const s = p.sp; b.Spine.quaternion.copy(rotOf([s[0] * 0.45, s[1] * 0.4, s[2] * 0.5])); b.Torso.quaternion.copy(rotOf([s[0] * 0.55, s[1] * 0.6, s[2] * 0.5]));
    b.Neck.quaternion.copy(rotOf([p.nk[0] * 0.5, p.nk[1] * 0.4, p.nk[2] * 0.4])); b.Head.quaternion.copy(rotOf([p.nk[0] * 0.5, p.nk[1] * 0.6, p.nk[2] * 0.6]));
    if (b.Jaw) b.Jaw.quaternion.copy(rotOf([p.jaw ?? 0, 0, 0]));
    this.root.updateMatrixWorld(true);
    const cq = b.Torso.getWorldQuaternion(new Q());
    for (const [S, x] of [['L', 1], ['R', -1]]) {
      const c = p['cl' + S]; if (b['Clav' + S]) { b['Clav' + S].quaternion.copy(rotOf(c ?? [0, 0, 0])); b['Clav' + S].updateWorldMatrix(false, true); }
      const u = b['UpperArm' + S], l = b['LowerArm' + S], f = b['Fist' + S], h = p['h' + S], el = p['e' + S];
      const T = new V3(...h).multiplyScalar(AL).applyQuaternion(cq).add(u.getWorldPosition(new V3()));
      reach(u, l, f, T, new V3(...el).applyQuaternion(cq), new V3(0, 0, -1));
      f.quaternion.copy(rotOf(p['w' + S])); const g = p['g' + S];
      for (const [n, k] of [['FingA', 1], ['FingB', 1.15]]) if (b[n + S]) b[n + S].quaternion.setFromAxisAngle(new V3(...this.info.curl[S]), g * 1.45 * k);
      if (b['Thumb' + S]) b['Thumb' + S].quaternion.setFromAxisAngle(new V3(...this.info.thumb[S]).normalize(), g * 0.75);
      f.updateWorldMatrix(false, true);
    }
    for (const [S, x] of [['L', 1], ['R', -1]]) {
      const u = b['UpperLeg' + S], l = b['LowerLeg' + S], f = b['Foot' + S], q = p['f' + S], fp = p['p' + S], yaw = p['y' + S], ft = p['t' + S];
      // rolling over the toe lifts the ankle; rolling on the heel keeps it low
      const up = fp > 0 ? Math.sin(fp) * this.FL : 0, fw = fp > 0 ? (1 - Math.cos(fp)) * this.FL : 0;
      const T = new V3(r['Foot' + S].x + q[0] * LL, r['Foot' + S].y + q[1] * LL + up, r['Foot' + S].z + q[2] * LL + fw);
      const pole = new V3(x * (p.kn ?? 0.12) + Math.sin(yaw) * 0.6, 0.15, 1);
      if (p.lay) { const hq = b.Hips.getWorldQuaternion(new Q()), rel = new V3(r['Foot' + S].x + q[0] * LL, r['Foot' + S].y + q[1] * LL, r['Foot' + S].z + q[2] * LL).sub(r.Hips).applyQuaternion(hq).add(b.Hips.position); T.lerp(rel, p.lay); pole.lerp(new V3(x * 0.15, 0.1, 1).applyQuaternion(hq), p.lay); }
      reach(u, l, f, T, pole, new V3(0, 0, 1));
      const fq = rotOf([fp, yaw, 0]); if (p.lay) fq.slerp(b.Hips.getWorldQuaternion(new Q()).multiply(rotOf([0.6, x * 0.4, 0])), p.lay); setWorldQ(f, fq);
      if (b['Toe' + S]) b['Toe' + S].quaternion.copy(rotOf([ft ?? (fp > 0 ? -fp * 0.85 : 0), 0, 0]));
    }
    this.extra?.(this, p);
  }
  clip(name, dur, pose, fps = 30) {
    const n = Math.max(2, Math.round(dur * fps)), times = new Float32Array(n + 1), qs = this.list.map(() => new Float32Array((n + 1) * 4)), hp = new Float32Array((n + 1) * 3), last = this.list.map(() => new Q());
    for (let i = 0; i <= n; i++) {
      times[i] = i / n * dur; this.solve(pose(i / n));
      this.list.forEach((b, k) => { const q = b.quaternion; if (i && q.dot(last[k]) < 0) q.set(-q.x, -q.y, -q.z, -q.w); last[k].copy(q); q.toArray(qs[k], i * 4); });
      this.b.Hips.position.toArray(hp, i * 3);
    }
    const tr = this.list.filter(b => !/^[cw]_/.test(b.name)).map(b => new THREE.QuaternionKeyframeTrack(b.name + '.quaternion', times, qs[this.list.indexOf(b)]));
    tr.push(new THREE.VectorKeyframeTrack('Hips.position', times, hp));
    return new THREE.AnimationClip(name, dur, tr);
  }
}

// ---------- the walk / run cycle ----------
// v speed (m/s), duty = share of the cycle a foot is on the ground, stride in leg lengths
function gait(rig, base, g) {
  const LL = rig.LL, S = g.stride, d = g.duty, T = S * LL / (d * g.v);
  // a real runner's free leg: the heel folds up behind, the knee drives through, the shin swings out and drops
  // [part of the swing, forward, up, foot pitch], in leg lengths
  const h = S / 2, up = g.fold ?? 0.5, SW = g.sprint && [[0, -h, 0, g.toe], [0.14, -h - 0.1, up * 0.42, g.toe + 0.35], [0.34, -h * 0.72, up, g.toe + 0.55], [0.54, 0.02, up * 0.86, 1.0], [0.72, h * 0.95, up * 0.52, 0.3], [0.88, h * 1.12, up * 0.17, -0.1], [1, h, 0, -g.heel]];
  const along = (u, k) => { // smooth curve through the points
    let i = 0; while (i < SW.length - 2 && u > SW[i + 1][0]) i++; const A = SW[i], B = SW[i + 1], w = B[0] - A[0], x = (u - A[0]) / w;
    const sl = j => (j === 0 || j === SW.length - 1 ? (k === 1 ? -1.6 : k === 2 ? (j ? -1.2 : 1.2) : 0) : (SW[j + 1][k] - SW[j - 1][k]) / (SW[j + 1][0] - SW[j - 1][0])), x2 = x * x, x3 = x2 * x;
    return A[k] * (2 * x3 - 3 * x2 + 1) + sl(i) * w * (x3 - 2 * x2 + x) + B[k] * (3 * x2 - 2 * x3) + sl(i + 1) * w * (x3 - x2);
  };
  const foot = ph => {
    ph = ((ph % 1) + 1) % 1;
    if (ph < d) { // on the ground: heel lands, foot rolls, heel lifts
      const u = ph / d, strike = -g.heel * (1 - smooth(u / 0.18)), off = g.toe * smooth((u - 0.55) / 0.45);
      return { z: S * (0.5 - u) + (g.ahead ?? 0), y: 0, p: strike + off };
    }
    if (SW) { const u = (ph - d) / (1 - d); return { z: along(u, 1) + (g.ahead ?? 0), y: Math.max(0, along(u, 2)), p: along(u, 3), t: -g.toe * 0.85 * (1 - smooth(u / 0.22)) }; }
    const u = (ph - d) / (1 - d), z = -S / 2 + S * (u * u * (3 - 2 * u) * 0.75 + u * 0.25) + (g.ahead ?? 0);
    return { z, y: g.lift * Math.sin(Math.PI * Math.pow(u, 0.8)) ** 1.2, p: mix(g.toe, -g.heel, smooth(u * 1.15)) + (g.kick ?? 0) * Math.sin(Math.PI * clamp01(u * 1.6)) };
  };
  return [T, t => {
    const a = foot(t), b = foot(t + 0.5), s = Math.sin(t * TAU), mid = t + d / 2, c = Math.cos(mid * TAU), out = { ...base };
    const w = g.width ?? 0; // feet land closer to the middle line when running
    out.fL = [-w, a.y, a.z]; out.fR = [w, b.y, b.z]; out.pL = a.p; out.pR = b.p; if (SW) { out.tL = a.t; out.tR = b.t; }
    // the body is lowest just after a foot lands and highest between steps
    const two = Math.cos((t - (g.dip ?? 0.08)) * TAU * 2);
    const sway = Math.cos((t - d / 2) * TAU);
    out.hip = [base.hip[0] + sway * g.sway, base.hip[1] - g.crouch - two * g.bob, base.hip[2]];
    out.hr = [base.hr[0] + g.lean * 0.45, base.hr[1] - Math.cos(t * TAU) * g.twist, sway * g.roll];
    out.sp = [base.sp[0] + g.lean * 0.55 + two * 0.02, base.sp[1] + Math.cos(t * TAU) * g.twist * 1.9, -sway * g.roll * 1.3];
    out.nk = [base.nk[0] - g.lean * 0.8 - two * 0.02, base.nk[1] - Math.cos(t * TAU) * g.twist * 0.9, -sway * g.roll * 0.3];
    const arm = (x, sw) => { // sw 1 = hand forward
      const f = sw * 0.5 + 0.5, h = base[x > 0 ? 'hL' : 'hR'];
      if (g.sprint) return [x * mix(0.2, 0.02, f), mix(-0.6, -0.2, f * f * 0.6 + f * 0.4), mix(-0.3, 0.56, f)]; // elbows bent at a right angle, hand from hip to chest
      return [h[0] + x * g.armOut + (g.armIn ?? 0) * -x * f, mix(h[1] + g.elbow * 0.35, h[1] + g.elbow * 0.95, f), h[2] + g.elbow * 0.28 + sw * g.arm];
    };
    const k = Math.cos((t - 0.03) * TAU); out.hL = arm(1, -k); out.hR = arm(-1, k);
    if (g.hold) for (const n of g.hold) { const h = base[n], q = n === 'hR' ? k : -k; out[n] = [h[0], h[1] + Math.abs(two) * 0.03, h[2] + q * g.arm * 0.35]; }
    out.gL = base.gL + g.elbow * 0.25; out.gR = Math.max(base.gR, base.gR + g.elbow * 0.25);
    out.step = t; out.go = g.v; return out;
  }];
}

// ---------- everyday clips for any two-legged creature ----------
// st: { base pose changes, walk, run, attack: [seconds, keys], ... }
export function bipedClips(art, st = {}) {
  const rig = new Biped(art); rig.extra = st.extra;
  const base = { hip: [0, -0.015, 0], hr: [0, 0, 0], sp: [0, 0, 0], nk: [0, 0, 0], hL: [0.16, -0.93, 0.06], hR: [-0.16, -0.93, 0.06], eL: [0.35, -0.1, -1], eR: [-0.35, -0.1, -1], wL: [0, 0, 0], wR: [0, 0, 0], gL: 0.35, gR: 0.35, fL: [0.02, 0, 0.03], fR: [-0.02, 0, -0.03], pL: 0, pR: 0, yL: 0.18, yR: -0.18, jaw: 0, lay: 0, step: 0, go: 0, ...st.base };
  const C = {}, add = (n, dur, f) => (C[n] = rig.clip(n, dur, f));
  const B = base, W = { stride: 0.95, duty: 0.6, heel: 0.35, toe: 0.75, lift: 0.1, crouch: 0.045, bob: 0.018, sway: 0.03, twist: 0.12, roll: 0.05, lean: 0.06, arm: 0.42, armOut: 0.02, elbow: 0.12, v: 1.6, ...st.walk };
  const R = { stride: 1.25, duty: 0.36, heel: 0.12, toe: 0.95, lift: 0.3, kick: 0.55, crouch: 0.085, bob: 0.04, sway: 0.015, twist: 0.2, roll: 0.05, lean: 0.24, arm: 0.5, armOut: 0.05, armIn: 0.16, elbow: 0.62, width: 0.06, dip: 0.14, v: 5, ...st.run };
  add('Idle', st.idleT ?? 4.2, t => {
    const br = Math.sin(t * TAU * 1), w = Math.sin(t * TAU), k = st.breath ?? 1, o = { ...B };
    o.hip = [B.hip[0] + w * 0.022, B.hip[1] - 0.006 * Math.abs(w), B.hip[2]]; o.hr = [B.hr[0], B.hr[1] + w * 0.03, B.hr[2] + w * 0.02];
    o.sp = [B.sp[0] - 0.03 * br * k, B.sp[1] - w * 0.04, B.sp[2] - w * 0.025]; o.nk = [B.nk[0] + 0.02 * br, B.nk[1] + 0.12 * Math.sin(t * TAU + 1.4) * (st.look ?? 1), B.nk[2]];
    o.hL = [B.hL[0] + 0.012 * br * k, B.hL[1] + 0.012 * br * k, B.hL[2] + 0.012 * w]; o.hR = [B.hR[0] - 0.012 * br * k, B.hR[1] + 0.012 * br * k, B.hR[2] - 0.012 * w];
    o.gL = B.gL + 0.06 * Math.sin(t * TAU + 2); o.idle = t; return o;
  });
  { const [T, f] = gait(rig, B, W); add('Walk', T, f); C.Walk.v = W.v; }
  { const [T, f] = gait(rig, B, R); add('Run', T, f); C.Run.v = R.v; }
  add('Hit', 0.55, keyed(B, [[0, {}], [0.22, { hip: [0, -0.05, -0.05], sp: [-0.28, 0.3, 0.08], nk: [0.35, -0.2, 0.15], hL: [0.35, -0.6, 0.35], hR: [-0.35, -0.55, 0.3], fR: [-0.04, 0, -0.16], jaw: 0.35 }, 'out'], [1, {}]]));
  // death: knees give way, the body turns and drops, settles with a small bounce
  add('Death', 1.9, keyed(B, st.death ?? [[0, {}],
    [0.12, { hip: [0, -0.04, -0.03], sp: [-0.3, 0.25, 0.1], nk: [-0.3, 0.2, 0.1], hL: [0.5, -0.4, 0.4], hR: [-0.45, -0.5, 0.35], jaw: 0.5 }, 'out'],
    [0.34, { hip: [0.03, -0.42, -0.02], hr: [0.05, 0.3, 0.05], sp: [0.35, 0.2, 0.1], nk: [0.5, 0.1, 0.2], hL: [0.3, -0.85, 0.2], hR: [-0.25, -0.9, 0.15], pL: 0.7, pR: 0.8, fL: [0.03, 0, -0.1], fR: [-0.03, 0, -0.2], kn: 0.25, jaw: 0.4, lay: 0 }, 'in'],
    [0.62, { hip: [0.1, st.lie ?? -0.86, 0.12], hr: [1.5, 0.35, 0.25], sp: [0.06, 0.12, 0.06], nk: [-0.1, 0.8, 0], hL: [0.75, 0.25, 0.15], hR: [-0.6, -0.55, 0.18], lay: 1, fL: [0.06, 0.12, -0.06], fR: [-0.05, 0.02, 0], gL: 0.2, gR: 0.2, jaw: 0.25, kn: 0.2 }, 'in'],
    [0.72, { hip: [0.1, (st.lie ?? -0.86) + 0.03, 0.12], hr: [1.46, 0.35, 0.22], sp: [0.02, 0.1, 0.04], nk: [-0.14, 0.75, 0], hL: [0.72, 0.28, 0.15], hR: [-0.6, -0.52, 0.18], lay: 1, fL: [0.06, 0.12, -0.03], fR: [-0.05, 0.03, 0], gL: 0.2, gR: 0.2, jaw: 0.25 }, 'out'],
    [1, { hip: [0.1, st.lie ?? -0.86, 0.12], hr: [1.52, 0.35, 0.25], sp: [0.06, 0.12, 0.06], nk: [-0.1, 0.85, 0], hL: [0.78, 0.22, 0.15], hR: [-0.62, -0.58, 0.18], lay: 1, fL: [0.06, 0.12, -0.06], fR: [-0.05, 0.02, 0], gL: 0.15, gR: 0.15, jaw: 0.25 }]]));
  { const tuck = { hL: [-0.05, -0.55, 0.55], hR: [0.05, -0.55, 0.55], sp: [0.95, 0, 0], nk: [0.8, 0, 0], lay: 1, fL: [0, 0.5, 0.3], fR: [0, 0.46, 0.26], gL: 0.7, gR: 0.7 };
    add('Roll', 0.72, keyed(B, [[0, {}], [0.16, { ...tuck, lay: 0.2, hip: [0, -0.4, 0.05], hr: [0.7, 0, 0], fL: [0, 0, 0.05], fR: [0, 0, -0.2], pR: 0.8, pL: 0.2, hL: [0.1, -0.7, 0.6], hR: [-0.1, -0.7, 0.6] }], [0.4, { ...tuck, hip: [0, -0.56, 0.02], hr: [3.2, 0, 0] }, 'lin'], [0.66, { ...tuck, hip: [0, -0.62, 0], hr: [5.4, 0, 0], lay: 0.7 }, 'lin'], [0.82, { ...tuck, hip: [0, -0.42, 0], hr: [6.55, 0, 0], sp: [0.5, 0, 0], nk: [0, 0, 0], lay: 0, fL: [0, 0, 0.18], fR: [0, 0, -0.15], pR: 0.5 }], [1, { hr: [TAU, 0, 0] }]])); }
  add('Jump', 0.8, keyed(B, [[0, { hip: [0, -0.16, 0], sp: [0.25, 0, 0], hL: [0.25, -0.75, -0.35], hR: [-0.25, -0.75, -0.35] }], [0.25, { hip: [0, 0.02, 0], sp: [-0.05, 0, 0], hL: [0.45, -0.45, 0.45], hR: [-0.45, -0.45, 0.45], fL: [0, 0.03, -0.12], fR: [0, 0.2, 0.22], pL: 0.9, pR: 0.4 }], [1, { hip: [0, -0.03, 0], sp: [0.1, 0, 0], hL: [0.6, -0.4, 0.2], hR: [-0.6, -0.4, 0.2], fL: [0, 0.1, 0.12], fR: [0, 0.16, -0.05], pL: 0.35, pR: 0.6 }]]));
  for (const [n, [dur, keys]] of Object.entries({ Attack: st.attack ?? [0.9, CAST], ...st.more })) add(n, dur, keyed(B, keys));
  return C;
}
// ---------- attack moves (hand targets are in arm lengths from the shoulder) ----------
export const CAST = [[0, {}], [0.2, { hip: [0, -0.06, -0.06], hr: [0, -0.35, 0], sp: [-0.06, -0.55, 0], nk: [0, 0.7, 0], hR: [-0.35, -0.12, -0.25], eR: [-0.6, -0.5, -0.6], gR: 1, hL: [0.1, -0.35, 0.6], gL: 0.1, fL: [0.03, 0, 0.18], fR: [-0.03, 0, -0.16] }],
  [0.42, { hip: [0, -0.1, 0.12], hr: [0.05, 0.3, 0], sp: [0.14, 0.6, 0], nk: [-0.05, -0.75, 0], hR: [0.12, -0.02, 0.98], eR: [-0.7, -0.7, 0], gR: 0.05, wR: [-0.5, 0, 0], hL: [0.3, -0.6, -0.3], gL: 0.5, fL: [0.03, 0, 0.26], fR: [-0.03, 0, -0.24], pR: 0.45 }, 'in'],
  [0.6, { hip: [0, -0.09, 0.11], hr: [0.05, 0.25, 0], sp: [0.12, 0.5, 0], nk: [-0.05, -0.65, 0], hR: [0.1, 0.02, 0.94], eR: [-0.7, -0.7, 0], gR: 0.05, wR: [-0.5, 0, 0], hL: [0.3, -0.6, -0.25], gL: 0.5, fL: [0.03, 0, 0.26], fR: [-0.03, 0, -0.24], pR: 0.45 }], [1, {}]];
// overhead chop (axe, club): raise, drop with the whole body, recover
export const CHOP = [[0, {}], [0.3, { hip: [0, 0, -0.06], hr: [0, -0.25, 0], sp: [-0.32, -0.45, -0.1], nk: [0.2, 0.55, 0], hR: [-0.15, 0.62, -0.25], eR: [-0.8, 0.2, -0.3], wR: [-0.5, 0, 0], hL: [0.25, -0.35, 0.55], fL: [0.03, 0, 0.16], fR: [-0.05, 0, -0.18], jaw: 0.15 }],
  [0.46, { hip: [0, -0.16, 0.12], hr: [0.15, 0.2, 0], sp: [0.55, 0.4, 0.08], nk: [-0.45, -0.4, 0], hR: [0.18, -0.35, 0.86], eR: [-0.8, -0.3, -0.2], wR: [0.5, 0, 0], hL: [0.4, -0.7, -0.2], fL: [0.03, 0, 0.3], fR: [-0.05, 0, -0.24], pR: 0.5, jaw: 0.5 }, 'in'],
  [0.62, { hip: [0, -0.17, 0.12], hr: [0.15, 0.2, 0], sp: [0.6, 0.45, 0.08], nk: [-0.45, -0.4, 0], hR: [0.22, -0.48, 0.78], eR: [-0.8, -0.3, -0.2], wR: [0.6, 0, 0], hL: [0.4, -0.7, -0.15], fL: [0.03, 0, 0.3], fR: [-0.05, 0, -0.24], pR: 0.5, jaw: 0.3 }], [1, {}]];
// quick leaping slash (goblin)
export const SLASH = [[0, {}], [0.28, { hip: [0, -0.18, -0.08], hr: [0.1, -0.5, 0], sp: [0.15, -0.6, 0], nk: [-0.2, 0.9, 0], hR: [-0.7, 0.05, -0.3], eR: [-0.4, -0.6, -0.8], hL: [0.35, -0.2, 0.6], fL: [0.05, 0, 0.12], fR: [-0.05, 0, -0.2], jaw: 0.4 }],
  [0.46, { hip: [0, -0.1, 0.2], hr: [0.2, 0.5, 0], sp: [0.3, 0.75, 0.1], nk: [-0.3, -0.9, 0], hR: [0.45, -0.3, 0.8], eR: [-0.8, 0.1, -0.3], wR: [0, 0.6, 0], hL: [0.5, -0.4, -0.5], fL: [0.05, 0, 0.42], fR: [-0.05, 0.02, -0.3], pR: 0.8, jaw: 0.6 }, 'in'], [0.66, { hip: [0, -0.16, 0.18], hr: [0.2, 0.55, 0], sp: [0.35, 0.85, 0.1], nk: [-0.3, -0.95, 0], hR: [0.6, -0.55, 0.45], eR: [-0.8, 0.1, -0.3], wR: [0, 0.6, 0], hL: [0.5, -0.5, -0.4], fL: [0.05, 0, 0.4], fR: [-0.05, 0, -0.26], pR: 0.6, jaw: 0.3 }], [1, {}]];
// two fists into the ground (golem)
export const SLAM = [[0, {}], [0.32, { hip: [0, 0.01, -0.1], hr: [-0.12, 0, 0], sp: [-0.4, 0, 0], nk: [0.2, 0, 0], hL: [0.05, 0.75, 0.05], hR: [-0.05, 0.75, 0.05], eL: [0.9, 0.2, 0], eR: [-0.9, 0.2, 0], gL: 1, gR: 1, jaw: 0.5 }],
  [0.46, { hip: [0, -0.32, 0.1], hr: [0.45, 0, 0], sp: [0.75, 0, 0], nk: [-0.8, 0, 0], hL: [-0.15, -0.55, 0.8], hR: [0.15, -0.55, 0.8], eL: [0.9, 0.1, -0.2], eR: [-0.9, 0.1, -0.2], gL: 1, gR: 1, kn: 0.4, jaw: 0.7 }, 'in'], [0.66, { hip: [0, -0.34, 0.1], hr: [0.45, 0, 0], sp: [0.78, 0, 0], nk: [-0.75, 0, 0], hL: [-0.12, -0.6, 0.76], hR: [0.12, -0.6, 0.76], eL: [0.9, 0.1, -0.2], eR: [-0.9, 0.1, -0.2], gL: 1, gR: 1, kn: 0.4, jaw: 0.3 }], [1, {}]];
// scoop a rock, wind up, hurl it (troll)
export const HURL = [[0, {}], [0.2, { hip: [0, -0.24, 0], hr: [0.3, -0.35, 0], sp: [0.6, -0.5, 0], nk: [-0.4, 0.3, 0], hR: [-0.05, -0.92, 0.35], gR: 0.6, hL: [0.35, -0.8, -0.1], kn: 0.35 }], [0.36, { hip: [0, -0.02, -0.12], hr: [-0.05, -0.55, 0], sp: [-0.35, -0.7, -0.12], nk: [0.1, 1.0, 0], hR: [-0.35, 0.55, -0.45], eR: [-0.8, 0, -0.5], gR: 0.8, hL: [0.35, -0.05, 0.75], fL: [0.03, 0, 0.2], fR: [-0.05, 0, -0.2], jaw: 0.3 }],
  [0.47, { hip: [0, -0.1, 0.14], hr: [0.15, 0.4, 0], sp: [0.45, 0.65, 0.05], nk: [-0.4, -0.8, 0], hR: [0.1, 0.35, 0.85], eR: [-0.8, 0.2, 0], gR: 0, wR: [0.4, 0, 0], hL: [0.45, -0.6, -0.3], fL: [0.03, 0, 0.28], fR: [-0.05, 0, -0.26], pR: 0.6, jaw: 0.8 }, 'in'], [0.62, { hip: [0, -0.14, 0.14], hr: [0.2, 0.5, 0], sp: [0.6, 0.8, 0.05], nk: [-0.5, -0.9, 0], hR: [0.35, -0.5, 0.6], eR: [-0.8, 0.2, 0], gR: 0.1, hL: [0.45, -0.6, -0.3], fL: [0.03, 0, 0.28], fR: [-0.05, 0, -0.26], pR: 0.6, jaw: 0.4 }], [1, {}]];
