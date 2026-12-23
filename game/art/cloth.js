// Swinging cloth: capes, coats and robes. Each cloth is a net of points joined by links;
// gravity, wind and the wearer's movement pull on it and it slides over the body.
import * as THREE from 'three';
const V3 = THREE.Vector3, Q = THREE.Quaternion;
const _a = new V3(), _b = new V3(), _c = new V3(), _d = new V3(), _m = new THREE.Matrix4();
export const wind = new V3(0.6, 0, 0.25);

export class Cloth {
  constructor(I) {
    this.root = I.root; this.bones = I.bones; this.list = I.list; this.t = Math.random() * 9;
    const P = i => new V3(...I.art.bones[i].p);
    this.sheets = I.art.info.cloth.map(c => {
      const n = c.nu * c.nv, rest = [], links = [];
      for (let i = 0; i < n; i++) rest.push(P(c.first + i));
      const id = (i, j) => i + j * c.nu, link = (a, b, k) => links.push([a, b, rest[a].distanceTo(rest[b]), k]);
      for (let j = 0; j < c.nv; j++) for (let i = 0; i < c.nu; i++) {
        const i1 = c.closed ? (i + 1) % c.nu : i + 1, i2 = c.closed ? (i + 2) % c.nu : i + 2;
        if (i1 < c.nu) { link(id(i, j), id(i1, j), 1); if (j + 1 < c.nv) { link(id(i, j), id(i1, j + 1), 0.5); link(id(i1, j), id(i, j + 1), 0.5); } }
        if (i2 < c.nu) link(id(i, j), id(i2, j), 0.25);
        if (j + 1 < c.nv) link(id(i, j), id(i, j + 1), 1); if (j + 2 < c.nv) link(id(i, j), id(i, j + 2), 0.3);
      }
      // rest frames, to turn the cloth's normals with it
      const fr = rest.map((_, k) => { const i = k % c.nu, j = (k / c.nu) | 0; return this.frame(rest, c, i, j, new Q()).invert(); });
      return { c, n, rest, links, fr, x: rest.map(p => p.clone()), o: rest.map(p => p.clone()), bones: Array.from({ length: n }, (_, i) => this.list[c.first + i]), pins: c.pin.map((b, i) => ({ bone: this.bones[b], off: rest[i].clone().sub(P(this.list.indexOf(this.bones[b]))) })) };
    });
    // in a roll the cloth wraps round the curled up body and turns with it: every point knows which part of the body carries it (back, hips, thighs)
    { const at = n => P(this.list.indexOf(this.bones[n])), T = at('Torso'), H = at('Hips'), U = at('UpperLegL'), mid = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, top = H.y + (T.y - H.y) * 0.9;
      for (const sh of this.sheets) sh.hold = sh.rest.map(p => { const back = mid(H.y - 0.02, top + 0.08, p.y), leg = (1 - back) * (1 - mid(U.y - 0.22, U.y + 0.04, p.y)), l = mid(-0.1, 0.1, p.x * Math.sign(U.x || 1)); return [['Torso', back], ['Hips', 1 - back - leg], ['UpperLegL', leg * l], ['UpperLegR', leg * (1 - l)]].filter(q => q[1] > 0.01).map(([n, w]) => { const off = p.clone(); if (n[0] === 'U') { off.y = Math.max(off.y, U.y - 0.36 - (U.y - off.y) * 0.1); off.x *= 0.78; } /* the long lower end is gathered at the knees */ return { n, w, off: off.sub(at(n)) }; }); }); }
    this.carry = 0; this.rolling = false;
    this.caps = {
      legs: ['L', 'R'].flatMap(S => [['UpperLeg' + S, 'LowerLeg' + S, 0.118, 0.088], ['LowerLeg' + S, 'Foot' + S, 0.088, 0.08]]),
      back: [['Hips', 'Torso', 0.17, 0.168], ['Torso', 'Neck', 0.165, 0.1], ...['L', 'R'].flatMap(S => [['UpperLeg' + S, 'LowerLeg' + S, 0.16, 0.13], ['LowerLeg' + S, 'Foot' + S, 0.09, 0.08], ['UpperArm' + S, 'LowerArm' + S, 0.075, 0.06]])],
    };
    this.scale = (P(this.list.indexOf(this.bones.UpperLegL)).y - P(this.list.indexOf(this.bones.FootL)).y) / 0.852;
    this.prev = new V3(); this.prevQ = new Q(); this.acc = 0; this.first = true;
  }
  frame(x, c, i, j, q) {
    const id = (a, b) => (c.closed ? (a + c.nu) % c.nu : Math.max(0, Math.min(c.nu - 1, a))) + Math.max(0, Math.min(c.nv - 1, b)) * c.nu;
    _a.copy(x[id(i + 1, j)]).sub(x[id(i - 1, j)]).normalize(); _b.copy(x[id(i, j + 1)]).sub(x[id(i, j - 1)]).normalize(); _c.crossVectors(_a, _b); if (_c.lengthSq() < 1e-8) _c.set(0, 0, 1); _c.normalize(); _b.crossVectors(_c, _a);
    return q.setFromRotationMatrix(_m.makeBasis(_a, _b, _c));
  }
  reset() { this.first = true; }
  step(dt) {
    if (dt <= 0) return; this.t += dt;
    const root = this.root; root.updateWorldMatrix(true, true);
    // how the wearer moved since last time, seen from the wearer (this is what makes cloth trail behind)
    const s = root.getWorldScale(_d).x, wp = root.getWorldPosition(new V3()), wq = root.getWorldQuaternion(new Q()), iq = wq.clone().invert();
    const move = wp.clone().sub(this.prev).applyQuaternion(iq).divideScalar(s), turn = iq.clone().multiply(this.prevQ);
    if (this.first || move.length() > 1.5) { move.set(0, 0, 0); turn.identity(); }
    // a quick start or stop takes most of the cloth along at once, or a cape would shoot up flat
    const vel = move.clone().divideScalar(dt), dv = this.first || !this.vel ? new V3() : vel.clone().sub(this.vel.applyQuaternion(turn)); this.vel = vel; dv.multiplyScalar(0.72 / 60);
    this.prev.copy(wp); this.prevQ.copy(wq);
    const inv = root.matrixWorld.clone().invert(), loc = (b, o) => b.getWorldPosition(o).applyMatrix4(inv), k = this.scale, H = 1 / 60, w = wind.clone().applyQuaternion(iq);
    { const a = loc(this.bones.Hips, new V3()), b = loc(this.bones.Neck, new V3()).sub(a); this.upright = b.y > b.length() * 0.75; } // not while rolling or lying down
    const caps = {}; for (const sh of this.sheets) if (sh.c.cols && !caps[sh.c.cols]) caps[sh.c.cols] = this.caps[sh.c.cols].map(([a, b, r0, r1]) => [loc(this.bones[a], new V3()), loc(this.bones[b], new V3()), r0 * k, r1 * k]);
    this.carry += ((this.rolling ? 1 : 0) - this.carry) * (1 - Math.exp(-dt / (this.rolling ? 0.05 : 0.09))); if (this.carry < 0.01) this.carry = 0; const held = {}; if (this.carry) for (const b of ['Torso', 'Hips', 'UpperLegL', 'UpperLegR']) held[b] = [loc(this.bones[b], new V3()), iq.clone().multiply(this.bones[b].getWorldQuaternion(new Q()))];
    this.acc = Math.min(this.acc + dt, H * 3); const steps = Math.max(1, Math.floor(this.acc / H)); this.acc -= steps * H; if (this.acc < 0) this.acc = 0;
    for (const sh of this.sheets) {
      const { x, o, n, c } = sh;
      const pin = sh.pins.map(p => p.off.clone().applyQuaternion(iq.clone().multiply(p.bone.getWorldQuaternion(new Q()))).add(loc(p.bone, new V3())));
      if (this.first) for (let i = 0; i < n; i++) { const top = pin[i % c.nu]; x[i].copy(sh.rest[i]).sub(sh.rest[i % c.nu]).add(top); o[i].copy(x[i]); }
      // world movement: free points stay behind (90%), so they lag and swing
      for (let i = c.nu; i < n; i++) { for (const a of [x[i], o[i]]) { a.applyQuaternion(turn).sub(move); } o[i].sub(dv); }
      const goal = this.carry ? sh.hold.map(l => { const p = new V3(); for (const { n, w, off } of l) p.addScaledVector(_a.copy(off).applyQuaternion(held[n][1]).add(held[n][0]), w); return p; }) : null;
      for (let q = 0; q < steps; q++) {
        const g = -9.8 * H * H * 0.9;
        for (let i = 0; i < c.nu; i++) { x[i].copy(pin[i]); o[i].copy(pin[i]); }
        for (let i = c.nu; i < n; i++) { const p = x[i], z = o[i], gu = Math.sin(this.t * 1.7 + p.x * 3 + p.y * 2) * 0.5 + 0.7, d = 0.965; _a.copy(p); p.x += (p.x - z.x) * d + w.x * gu * H * H * 1.6; p.y += (p.y - z.y) * d + g; p.z += (p.z - z.z) * d + w.z * gu * H * H * 1.6; z.copy(_a); if (goal) { const f = this.carry * 0.55; p.lerp(goal[i], f); z.lerp(p, f * 0.7); } }
        for (let it = 0; it < 5; it++) {
          for (const [a, b, L, st] of sh.links) { _a.copy(x[b]).sub(x[a]); const l = _a.length() || 1e-6, f = (l - L) / l * st * (l < L ? 0.35 : 1), pa = a < c.nu, pb = b < c.nu; if (pa && pb) continue; if (pa) x[b].addScaledVector(_a, -f); else if (pb) x[a].addScaledVector(_a, f); else { x[a].addScaledVector(_a, f * 0.5); x[b].addScaledVector(_a, -f * 0.5); } }
          if (it % 2 === 0) for (let i = c.nu; i < n; i++) { const p = x[i];
            for (const [A, B, r0, r1] of caps[c.cols] ?? []) { _b.copy(B).sub(A); const t = Math.max(0, Math.min(1, _a.copy(p).sub(A).dot(_b) / _b.lengthSq())), r = r0 + (r1 - r0) * t; _c.copy(A).addScaledVector(_b, t); _a.copy(p).sub(_c); const d = _a.length(); if (d < r) { if (c.out === -1 && _a.z > -r * 0.5) { p.z -= (r - d) * 0.6 + 0.002; } else p.addScaledVector(_a, (r - d) / (d || 1)); } }
            if (c.out === -1) { const lim = -0.1 * k * (1 - ((i / c.nu) | 0) / c.nv * 0.6); if (p.z > lim && this.upright) p.z += (lim - p.z) * 0.4; }
            if (p.y < 0.015) p.y = 0.015; }
        }
        // a cape hangs outside the coat: wherever coat tails swing back, they push the cape along
        const under = c.out === -1 && this.upright && this.sheets.find(s => s !== sh && s.c.out === 1); if (under) for (let i = c.nu; i < n; i++) { const p = x[i]; let lim = 9; for (const m of under.x) { const dx = Math.abs(m.x - p.x), dy = Math.abs(m.y - p.y), R = 0.13 * k; if (m.z < 0 && dx < R && dy < R) lim = Math.min(lim, m.z - 0.028 * k + Math.max(dx, dy) * 0.12); } if (p.z > lim) { p.z = lim; o[i].z = Math.min(o[i].z, lim + 0.004); } }
      }
      for (let i = 0; i < n; i++) { sh.bones[i].position.copy(x[i]); this.frame(x, c, i % c.nu, (i / c.nu) | 0, sh.bones[i].quaternion).multiply(sh.fr[i]); }
    }
    this.first = false;
  }
}
