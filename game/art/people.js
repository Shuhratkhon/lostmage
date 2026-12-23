// The people of LostMage: two mages, three elves, the dwarf and the old wizard.
import { Sculpt, mat, hex } from './sculpt.js';
import { noise3, fbm3, clamp, mix, sstep, rng } from './noise.js';
import { SIDES, v, tintTo, skeleton, ADULT, scaled, hand, head, hairdo, cloth, folds } from './human.js';

const TAU = Math.PI * 2;
const gold = mat(0xc99a45, 'metal', { r: 0.34, m: 0.95, s: 6, b: 0.7 }), steel = mat(0x9aa3ad, 'metal', { r: 0.36, m: 0.95, s: 5, b: 0.8 }), darkSteel = mat(0x4b525c, 'metal', { r: 0.42, m: 0.9, s: 5, b: 0.9 });
const leather = (c, o) => mat(c, 'leather', { r: 0.62, s: 5, b: 1.1, ...o }), wool = (c, o) => mat(c, 'cloth', { r: 0.92, s: 9, b: 0.7, ...o });
const wear = (edge = 0.5) => (p, x, y, z) => { const n = fbm3(x * 14, y * 14, z * 14); const g = (n - 0.5) * edge; for (let i = 0; i < 3; i++) p.c[i] *= 1 + g; p.r = clamp(p.r + (0.5 - n) * 0.25); };

// arm and leg points of the finished skeleton
function joints(s) { const g = n => s.pos(n), o = {}; for (const [S] of SIDES) o[S] = { sh: g('UpperArm' + S), el: g('LowerArm' + S), wr: g('Fist' + S), hip: g('UpperLeg' + S), kn: g('LowerLeg' + S), an: g('Foot' + S), to: g('Toe' + S) }; return o; }

// soft clothed body: shirt with sleeves
function shirt(s, J, m, o = {}) {
  const w = o.w ?? 1, d = o.d ?? 1, t = s.pos('Torso'), sp = s.pos('Spine'), hp = s.pos('Hips'), a = o.arm ?? 1, k = o.k ?? 1;
  const fl = []; for (const [S] of SIDES) fl.push([J[S].el, 0.11 * k, 1.3], [J[S].sh, 0.12 * k, 0.8], [v.mix(J[S].el, J[S].wr, 0.75), 0.09 * k, 1]); fl.push([sp, 0.16 * k, 0.9]);
  s.part(o.res ?? 0.0105 * k, { k: 0.045 * k, cs: 0.006, amp: 0.012 * k, disp: folds(0.0052 * k, fl, k), paint: o.paint ?? wear(0.35) });
  s.ell('Torso', [0, t[1] + 0.075 * k, t[2] + 0.01 * k], [0.158 * w * k, 0.16 * k, 0.108 * d * k], m); s.ell('Spine', [0, sp[1] + 0.015 * k, 0], [0.136 * (o.waist ?? w) * k, 0.135 * k, 0.098 * (o.belly ?? d) * k], m); s.ell('Hips', [0, hp[1] - 0.005 * k, -0.008 * k], [0.15 * (o.hip ?? 1) * k, 0.1 * k, 0.108 * k], m);
  if (o.bust) for (const x of [1, -1]) s.ell('Torso', [0.062 * x * k, t[1] + 0.06 * k, t[2] + 0.085 * k], [0.06 * k, 0.062 * k, 0.05 * k], m, { k: 0.04 * k });
  else for (const x of [1, -1]) s.ell('Torso', [0.066 * x * w * k, t[1] + 0.1 * k, t[2] + 0.07 * k], [0.078 * w * k, 0.058 * k, 0.045 * k], m, { k: 0.05 * k });
  for (const [S, x] of SIDES) {
    const { sh, el, wr } = J[S]; s.cone('Clav' + S, [0.03 * x * k, sh[1] + 0.03 * k, sh[2]], v.add(sh, [-0.01 * x * k, 0.004 * k, 0]), 0.05 * k, 0.056 * k * a, m); s.ell('UpperArm' + S, v.add(sh, [0.016 * x * k, -0.022 * k, 0]), [0.064 * a * k, 0.07 * a * k, 0.064 * a * k], m, { k: 0.05 * k });
    s.cone('UpperArm' + S, sh, el, 0.054 * a * k, 0.044 * a * k, m); s.cone('LowerArm' + S, el, v.mix(el, wr, o.sleeve ?? 0.92), 0.045 * a * k, (o.cuff ?? 0.036) * a * k, m);
  }
}
function trousers(s, J, m, o = {}) {
  const k = o.k ?? 1, w = o.w ?? 1, hp = s.pos('Hips'), fl = []; for (const [S] of SIDES) fl.push([J[S].kn, 0.14 * k, 1.1], [J[S].hip, 0.15 * k, 0.7]);
  s.part(0.0115 * k, { k: 0.04 * k, amp: 0.012 * k, disp: folds(0.005 * k, fl, k), paint: wear(0.4) });
  s.ell('Hips', [0, hp[1] - 0.03 * k, -0.012 * k], [0.148 * w * k, 0.105 * k, 0.108 * k], m);
  for (const [S, x] of SIDES) { const { hip, kn, an } = J[S]; s.ell('Hips', [0.066 * x * k, hp[1] - 0.075 * k, -0.055 * k], [0.078 * k, 0.08 * k, 0.07 * k], m); s.cone('UpperLeg' + S, v.add(hip, [0, -0.02 * k, 0]), kn, 0.088 * w * k, 0.06 * w * k, m); s.ell('UpperLeg' + S, v.add(v.mix(hip, kn, 0.35), [0.008 * x * k, 0, 0.022 * k]), [0.068 * w * k, 0.15 * k, 0.068 * w * k], m, { k: 0.05 * k }); s.cone('LowerLeg' + S, kn, v.mix(kn, an, 0.7), 0.06 * w * k, 0.05 * w * k, m); s.ell('LowerLeg' + S, v.add(v.mix(kn, an, 0.3), [0.004 * x * k, 0, -0.022 * k]), [0.05 * w * k, 0.1 * k, 0.052 * w * k], m, { k: 0.05 * k }); }
}
function boots(s, J, m, o = {}) {
  const k = o.k ?? 1, sole = leather(0x1a120c, { r: 0.8 }), top = o.top ?? 0.4, w = o.w ?? 1;
  s.part(0.0085 * k, { k: 0.03 * k, cs: 0.003, amp: 0.008 * k, disp: folds(0.003 * k, [[J.L.an, 0.13 * k, 1.6], [J.R.an, 0.13 * k, 1.6]], k), paint: (p, x, y, z) => { wear(0.6)(p, x, y, z); const mud = sstep(0.13 * k, 0.0, y) * fbm3(x * 20, y * 20, z * 20); tintTo(p.c, 0x4a3a28, mud * 0.8); p.r = mix(p.r, 0.95, mud * 0.7); } });
  for (const [S, x] of SIDES) {
    const { kn, an, to } = J[S], tp = v.mix(an, kn, 1 - top), F = 'Foot' + S, dx = (to[0] - an[0]);
    s.cone('LowerLeg' + S, tp, v.add(an, [0, 0.03 * k, 0]), 0.064 * w * k, 0.048 * w * k, m); s.ell('LowerLeg' + S, v.add(v.mix(tp, an, 0.25), [0, 0, -0.012 * k]), [0.06 * w * k, 0.09 * k, 0.062 * w * k], m);
    s.ell(F, [an[0], 0.05 * k, an[2] - 0.02 * k], [0.044 * w * k, 0.05 * k, 0.05 * k], m); s.cone(F, [an[0], 0.075 * k, an[2] + 0.01 * k], [to[0], 0.042 * k, to[2]], 0.05 * w * k, 0.042 * w * k, m, { s: [1, 1, 1] }); s.ell('Toe' + S, [to[0] + dx * 0.5, 0.036 * k, to[2] + 0.035 * k], [0.046 * w * k, 0.034 * k, 0.062 * k], m);
    // sole, heel, cuff, straps
    s.box(F, [an[0], 0.012 * k, an[2] - 0.022 * k], [0.04 * w * k, 0.014 * k, 0.042 * k], 0.01 * k, sole, { k: 0.004 * k }); s.ell('Toe' + S, [to[0], 0.012 * k, to[2] + 0.018 * k], [0.052 * w * k, 0.013 * k, 0.088 * k], sole, { k: 0.004 * k });
    s.ring('LowerLeg' + S, v.add(tp, [0, -0.012 * k, 0]), 0.066 * w * k, 0.066 * w * k, 0.01 * k, 0.026 * k, o.cuffM ?? m, { k: 0.006 * k });
    s.ring(F, [an[0], 0.115 * k, an[2] + 0.004 * k], 0.053 * w * k, 0.056 * w * k, 0.006 * k, 0.011 * k, o.cuffM ?? sole, { k: 0.003 * k }); s.box(F, [an[0] + 0.056 * w * x * k, 0.115 * k, an[2] + 0.01 * k], [0.004 * k, 0.014 * k, 0.014 * k], 0.003 * k, gold, { k: 0.002 });
  }
}
// wide belt with buckle and pouches
function belt(s, y, rx, rz, m, o = {}) {
  s.part(0.006, { k: 0.004, cs: 0.002, paint: wear(0.6) }); s.ring('Hips', [0, y, o.z ?? -0.006], rx, rz, 0.0085, o.h ?? 0.026, m); s.ring('Hips', [0, y, (o.z ?? -0.006) + rz + 0.008], 0.026, 0.003, 0.0045, 0.006, gold, { rot: [Math.PI / 2, 0, 0] }); s.box('Hips', [0, y, (o.z ?? -0.006) + rz + 0.012], [0.004, 0.026, 0.004], 0.003, gold);
  for (const [a, w, h] of o.pouches ?? []) { const x = Math.sin(a), z = Math.cos(a), c = [x * (rx + 0.03), y - 0.035, (o.z ?? 0) + z * (rz + 0.03)], r = [0, a, 0]; s.box('Hips', c, [w, h, 0.024], 0.014, m, { rot: r }); s.box('Hips', v.add(c, [x * 0.006, h * 0.42, z * 0.006]), [w * 1.06, h * 0.55, 0.026], 0.012, leather(0x2e1b10), { rot: r }); s.ball('Hips', v.add(c, [x * 0.034, -h * 0.02, z * 0.034]), 0.006, gold); }
}
function bracers(s, J, m, trim, k = 1) {
  s.part(0.0062 * k, { k: 0.004, cs: 0.002, paint: wear(0.6) });
  for (const [S, x] of SIDES) { const { el, wr } = J[S], a = v.mix(el, wr, 0.38), b = v.mix(el, wr, 0.93), L = 'LowerArm' + S, d = v.norm(v.sub(wr, el)), z = [0, 0, Math.atan2(-d[0], d[1]) + Math.PI]; s.cone(L, a, b, 0.048 * k, 0.037 * k, m); for (const t of [0.4, 0.92]) s.ring(L, v.mix(el, wr, t), (0.0485 - t * 0.011) * k, (0.0485 - t * 0.011) * k, 0.005 * k, 0.008 * k, trim, { rot: z }); for (const t of [0.55, 0.68, 0.8]) s.ring(L, v.mix(el, wr, t), (0.0465 - t * 0.0095) * k, (0.0465 - t * 0.0095) * k, 0.0035 * k, 0.005 * k, leather(0x24150c), { rot: z }); s.ell(L, v.add(v.mix(a, b, 0.42), [0.03 * x * k, 0.028 * k, 0]), [0.018 * k, 0.03 * k, 0.018 * k], trim, { rot: z, k: 0.004 }); }
}
// layered shoulder plates
function pauldrons(s, J, m, trim, k = 1, n = 3) {
  s.part(0.0072 * k, { k: 0.004 * k, cs: 0.003, paint: wear(0.5) });
  for (const [S, x] of SIDES) { const { sh, el } = J[S], U = 'UpperArm' + S; for (let i = 0; i < n; i++) { const c = v.add(v.mix(sh, el, i * 0.13), [0.016 * x * k, 0.012 * k, 0]), r = (0.093 - i * 0.008) * k, rot = [0, 0, x * -0.55]; s.ell(U, c, [r, r * 0.86, r * 1.05], m, { rot }); s.ell(U, v.add(c, [-0.006 * x * k, -0.012 * k, 0]), [r * 0.86, r * 0.74, r * 0.9], m, { rot, sub: 1 }); s.box(U, v.add(c, [-0.045 * x * k, -0.085 * k, 0]), [0.14 * k, 0.07 * k, 0.2 * k], 0.004, m, { rot: [0, 0, x * -0.5], sub: 1 }); }
    for (const z of [-0.055, 0, 0.055]) { const n = v.norm([0.62 * x, 0.52, z * 9]), r = 0.093 * k; s.ball(U, v.add(v.add(sh, [0.016 * x * k, 0.012 * k, 0]), [n[0] * r, n[1] * r * 0.9, n[2] * r * 1.04]), 0.0065 * k, trim); } }
}
// ring of cloth round a point of the body, with folds that open towards the hem
const drape = (y0, y1, r0, r1, z0, n, amp, o = {}) => (a, b) => { const t = (o.a0 ?? 0) + a * ((o.a1 ?? TAU) - (o.a0 ?? 0)), w = b * b * 0.35 + b * 0.65, fo = amp * w * (Math.sin(t * n + 1.3) + 0.45 * Math.sin(t * n * 2.3 + b * 2)), R = mix(r0[0], r1[0], w) + fo, Z = mix(r0[1], r1[1], w) + fo; return [Math.sin(t) * R, mix(y0, y1, b) + (o.hem ? o.hem(t) * b * b : 0), z0 + Math.cos(t) * Z]; };
const legCols = ['UpperLegL', 'LowerLegL', 0.088, 0.062, 'UpperLegR', 'LowerLegR', 0.088, 0.062];
// cape: hangs from the shoulders, wraps a little round them
const capeShape = (y, w0, w1, L, z0, amp) => (a, b) => { const u = a * 2 - 1, w = mix(w0, w1, Math.pow(Math.max(b, 0), 0.6)), f = amp * (0.25 + b) * Math.sin(a * Math.PI * 7 + 0.6) + amp * 0.4 * b * Math.sin(a * 41 + b * 3); return [u * w, y - b * L - Math.abs(u) ** 3 * 0.03 * (1 - b), z0 - 0.035 * (1 - u * u) - 0.05 * b + (u * u) * 0.07 * (1 - b) + f]; };
const hemPaint = (hexc, at = 0.93, bandM = 0.35) => (p, a, b) => { const e = Math.min(1, Math.max(sstep(at, at + 0.012, b), sstep(0.03, 0.018, a), sstep(0.97, 0.982, a))); const n = noise3(a * 60, b * 90, 4); if (e > 0.5) { tintTo(p.c, hexc, 1); p.m = bandM; p.r = 0.45; const z = Math.abs(((a * 46) % 1) - 0.5); if (z < 0.12) tintTo(p.c, 0x3a2410, 0.6); } for (let i = 0; i < 3; i++) p.c[i] *= 0.8 + n * 0.4; };

// =================== male mage: battle-mage in navy, leather and steel, with a red cape ===================
export function mageMale() {
  const s = skeleton(new Sculpt(), { ...ADULT, sh: [0.192, 1.45, -0.022] }), J = joints(s), navy = wool(0x263a63), under = wool(0x20222b), brown = leather(0x5a3820), dk = leather(0x34200f);
  const HC = [0, 1.695, 0.012];
  head(s, { at: HC, skin: 0xd9a685, eye: 0x4f7696, hair: 0x2b1b12, stubble: 0x4a372c, nose: 1.02 });
  hairdo(s, { at: HC, c0: 0x1f130c, c1: 0x5a3a24, n: 620, w: 0.022, tip: 0.6, vol: 0.007, hairline: 0.058, fall: 1.3, lift: 0.075, seg: 7, wave: 0.05, len: (d, r) => (0.085 + 0.03 * Math.max(0, -d[2]) + 0.06 * Math.max(0, d[1])) * (0.8 + r() * 0.4), comb: (d, r) => [d[0] * 0.9 + (r() - 0.5) * 0.4, 0.45 * Math.max(0, d[2]) - 0.35, -0.9], avoid: [[[0, 1.55, -0.03], 0.066]] });
  shirt(s, J, navy, { w: 1.1, d: 1.05, waist: 0.98 }); trousers(s, J, wool(0x33302f)); boots(s, J, leather(0x3b2415), { cuffM: leather(0x5f3d22) });
  for (const [S, x] of SIDES) s.part(0.0058, { paint: (p) => { p.r += 0.02; } }) && hand(s, S, x, mat(0xd09a79, 'skin', { r: 0.55, s: 9, b: 0.6, t: 0.4 }));
  // back of the collar and stand-up collar
  s.part(0.0052, { k: 0.012, paint: wear(0.4) }); s.ell('Torso', [0, 1.475, -0.06], [0.1, 0.055, 0.045], navy); s.ring('Torso', [0, 1.525, -0.02], 0.078, 0.076, 0.011, 0.04, navy, { rot: [0.22, 0, 0] }); s.ring('Torso', [0, 1.562, -0.014], 0.083, 0.081, 0.006, 0.005, gold, { rot: [0.22, 0, 0] });
  // leather cuirass: one broad, flat breastplate that runs straight down to the belt
  const hide = leather(0x55351f, { s: 10, b: 0.55 });
  s.part(0.0078, { k: 0.05, cs: 0.004, amp: 0.004, disp: (x, y, z) => -0.0024 * sstep(0.004, 0, Math.abs(Math.abs(x) - 0.092 - (y - 1.2) * 0.08)) * (z > 0 ? 1 : 0) - 0.0024 * (sstep(0.004, 0, Math.abs(y - 1.215 - x * x * 0.8)) + sstep(0.004, 0, Math.abs(y - 1.125 - x * x * 0.8))) - 0.0016 * sstep(0.003, 0, Math.abs(x)) * (z > 0 ? 1 : 0), paint: wear(0.6) });
  s.box('Torso', [0, 1.335, 0.002], [0.18, 0.13, 0.119], 0.085, hide); s.box('Spine', [0, 1.125, 0.003], [0.157, 0.135, 0.119], 0.085, hide, { k: 0.09 }); s.ell('Torso', [0, 1.375, 0.036], [0.155, 0.075, 0.083], hide, { k: 0.06 });
  for (const x of [1, -1]) s.ell('Torso', [0.222 * x, 1.42, -0.02], [0.075, 0.105, 0.11], hide, { sub: 1, k: 0.02 }); s.ell('Torso', [0, 1.56, 0.02], [0.1, 0.085, 0.1], hide, { sub: 1, k: 0.02 });
  s.part(0.0062, { k: 0.003, cs: 0.002, paint: wear(0.5) }); for (const x of [1, -1]) { s.box('Torso', [0.128 * x, 1.43, 0.084], [0.017, 0.05, 0.006], 0.004, dk, { rot: [-0.42, 0, x * 0.12] }); s.box('Torso', [0.13 * x, 1.405, 0.103], [0.013, 0.012, 0.005], 0.004, steel, { rot: [-0.3, 0, 0] }); }
  belt(s, 1.02, 0.152, 0.118, dk, { h: 0.028, pouches: [[1.15, 0.036, 0.04], [-1.0, 0.03, 0.036], [-1.65, 0.042, 0.05], [2.4, 0.034, 0.04]] });
  bracers(s, J, brown, steel); pauldrons(s, J, darkSteel, gold);
  cloth(s, 'coat', 11, 5, drape(1.03, 0.52, [0.152, 0.118], [0.215, 0.2], -0.006, 9, 0.011, { a0: 0.42, a1: TAU - 0.42 }), wool(0x2a4069, { b: 0.8 }), { su: 66, sv: 24, pin: () => 'Hips', paint: hemPaint(0xb58a3e, 0.945), out: 1, cols: 'legs' });
  cloth(s, 'cape', 7, 7, capeShape(1.485, 0.165, 0.36, 1.12, -0.146, 0.016), wool(0x7d1722, { r: 0.85, b: 0.9 }), { su: 56, sv: 40, pin: () => 'Torso', paint: hemPaint(0xc29a4a, 0.955, 0.6), out: -1, cols: 'back' });
  // clasps and chain that hold the cape
  s.part(0.005, { k: 0.003, cs: 0.002 }); for (const x of [1, -1]) { s.ell('Torso', [0.118 * x, 1.47, 0.072], [0.022, 0.022, 0.009], gold); s.ball('Torso', [0.118 * x, 1.47, 0.08], 0.009, mat(0x8a1420, 'smooth', { r: 0.08, e: 0.12 })); } for (let i = 0; i <= 14; i++) { const t = i / 14, x = mix(-0.1, 0.1, t); s.ball('Torso', [x, 1.462 - 0.03 * (1 - (2 * t - 1) ** 2), 0.09 + 0.026 * (1 - (2 * t - 1) ** 2)], 0.0055, gold, { k: 0.001 }); }
  return s;
}

// =================== female mage: sorceress in layered violet robes ===================
export function mageFemale() {
  const Q = scaled({ ...ADULT, sh: [0.162, 1.452, -0.022], ua: 0.28, la: 0.25, hand: 0.9, hipX: 0.09 }, 0.945), s = skeleton(new Sculpt(), Q), J = joints(s), vio = wool(0x4d2b78, { r: 0.7 }), pale = wool(0xe4dbe8, { r: 0.75 }), silver = mat(0xd6cfc0, 'metal', { r: 0.3, m: 0.9 }), HC = [0, 1.602, 0.01];
  head(s, { at: HC, k: 0.94, fem: 1, skin: 0xe3b598, lip: 0xb4545a, eye: 0x4c8a6a, hair: 0x4a2414, neckW: 0.95 });
  const down = (t, d) => (t < 0.45 ? 'Head' : t < 0.62 ? 'Neck' : 'Torso');
  hairdo(s, { at: HC, k: 0.94, c0: 0x3a160a, c1: 0x9a4c22, n: 380, w: 0.042, tip: 0.8, vol: 0.01, fall: 1.5, lift: 0.03, wave: 0.07, seg: 9, bones: down, len: (d, r) => (d[2] > 0.3 ? 0.34 : 0.46) * (0.8 + r() * 0.35), comb: (d, r) => [d[0] * 0.55 + (r() - 0.5) * 0.25, -0.25 + 0.3 * Math.max(0, d[2]), -0.6], avoid: [[[0, 1.44, -0.035], 0.1], [[0, 1.33, -0.025], 0.135], [[0, 1.2, -0.02], 0.135]] });
  // circlet
  s.part(0.004, { k: 0.002 }); s.ring('Head', v.add(HC, [0, 0.062, -0.014]), 0.0785, 0.096, 0.0028, 0.005, gold, { rot: [0.16, 0, 0] }); s.ell('Head', v.add(HC, [0, 0.052, 0.086]), [0.008, 0.012, 0.005], mat(0x3fa8ff, 'smooth', { r: 0.05, e: 0.35 }));
  shirt(s, J, vio, { k: 0.945, w: 0.92, d: 0.92, waist: 0.78, belly: 0.85, hip: 1.02, bust: 1, arm: 0.86, sleeve: 0.62, cuff: 0.043 }); trousers(s, J, wool(0x2c1c40), { k: 0.945, w: 0.92 }); boots(s, J, leather(0x3a2430), { k: 0.93, w: 0.88, top: 0.55, cuffM: leather(0x5a3a48) });
  for (const [S, x] of SIDES) { s.part(0.0054); hand(s, S, x, mat(0xdcac8f, 'skin', { r: 0.5, s: 10, b: 0.45, t: 0.45 }), { size: 0.9, thick: 0.88 }); }
  // bodice, corset lacing, sash
  s.part(0.0075, { k: 0.025, cs: 0.004, amp: 0.003, disp: (x, y, z) => (z > 0 ? -0.0025 * sstep(0.004, 0, Math.abs(Math.abs(x) - 0.03)) : 0), paint: (p, x, y, z) => { wear(0.4)(p, x, y, z); const f = noise3(Math.abs(x) * 55, y * 55, 2); if (Math.abs(f - 0.5) < 0.05 && Math.abs(x) > 0.034) { tintTo(p.c, 0xd9b45e, 0.85); p.m = 0.7; p.r = 0.4; } } });
  s.ell('Spine', [0, 1.045, -0.002], [0.108, 0.13, 0.088], leather(0x31184f, { r: 0.5 })); s.ell('Torso', [0, 1.2, -0.004], [0.138, 0.075, 0.106], leather(0x31184f, { r: 0.5 }));
  s.part(0.0052, { k: 0.002, cs: 0.002 }); for (let i = 0; i < 6; i++) { const y = 0.97 + i * 0.035; for (const x of [1, -1]) s.cone('Spine', [-0.02 * x, y, 0.09 + i * 0.0035], [0.02 * x, y + 0.03, 0.0935 + i * 0.0035], 0.0028, 0.0028, gold); }
  belt(s, 0.955, 0.138, 0.112, leather(0x6b4a1e), { h: 0.02, pouches: [[1.2, 0.03, 0.034], [-1.35, 0.028, 0.04]] });
  bracers(s, J, pale, gold, 0.86);
  cloth(s, 'robe', 14, 6, drape(0.965, 0.075, [0.135, 0.108], [0.315, 0.3], -0.008, 11, 0.013, { a0: 0.16, a1: TAU - 0.16 }), vio, { su: 98, sv: 34, pin: () => 'Hips', paint: hemPaint(0xd9b45e, 0.955, 0.6), out: 1, cols: 'legs' });
  // hooded mantle over the shoulders
  s.part(0.0085, { k: 0.03, amp: 0.008, disp: folds(0.0045, [[[0, 1.38, 0.05], 0.3, 1]], 1), paint: (p, x, y, z) => { wear(0.3)(p, x, y, z); } }); for (const [S, x] of SIDES) { const h = J[S].sh; s.ell('Clav' + S, v.add(h, [0.004 * x, -0.012, 0]), [0.085, 0.082, 0.088], pale); s.cone('Clav' + S, [0.05 * x, 1.41, -0.02], h, 0.062, 0.07, pale); } s.ell('Torso', [0, 1.33, -0.012], [0.165, 0.09, 0.115], pale); s.ell('Torso', [0, 1.41, -0.075], [0.105, 0.06, 0.06], pale, { k: 0.04 });
  s.ell('Torso', [0, 1.45, 0.045], [0.075, 0.105, 0.085], pale, { sub: 1, k: 0.02 }); s.box('Torso', [0, 1.19, 0], [0.3, 0.075, 0.3], 0.01, pale, { sub: 1, k: 0.01 });
  s.part(0.005, { k: 0.002 }); s.ell('Torso', [0, 1.335, 0.108], [0.026, 0.026, 0.01], gold); s.ell('Torso', [0, 1.335, 0.116], [0.015, 0.015, 0.009], mat(0x3fa8ff, 'smooth', { r: 0.05, e: 0.45 }));
  cloth(s, 'cape', 6, 6, capeShape(1.4, 0.15, 0.34, 1.15, -0.115, 0.018), wool(0x3c2160, { r: 0.72, b: 0.8 }), { su: 48, sv: 36, pin: () => 'Torso', paint: hemPaint(0xd9b45e, 0.955, 0.6), out: -1, cols: 'back' });
  return s;
}

// =================== elves ===================
function elf(kind) {
  const fem = kind === 1, Q = scaled({ ...ADULT, sh: [fem ? 0.158 : 0.172, 1.455, -0.022], hand: fem ? 0.9 : 0.97 }, [1.0, 0.95, 1.04][kind]), k = [1, 0.95, 1.04][kind], s = skeleton(new Sculpt(), Q), J = joints(s), HC = [0, 1.695 * k, 0.012 * k], sk = [0xd8ab86, 0xe9c3a4, 0xdcb496][kind];
  const hair = [[0x6a5028, 0xd6b26a], [0x8a7448, 0xf0dca0], [0x9a9a9c, 0xf2f1ec]][kind], main = wool([0x4b6230, 0x7fa07e, 0x23483d][kind]), pale = wool([0xb09a6c, 0xe6e4d2, 0xc7d0c8][kind]);
  head(s, { at: HC, k: k * 0.97, fem, ears: 'elf', skin: sk, eye: [0x5a8a3a, 0x4a92b8, 0x7a94a8][kind], hair: hair[0], lash: true, nose: 0.92 });
  hairdo(s, { at: HC, k: k * 0.97, c0: hair[0], c1: hair[1], n: 340, w: 0.038, tip: 0.8, fall: 1.5, vol: 0.006, lift: 0.02, seg: 8, seed: 7 + kind, bones: t => (t < 0.45 ? 'Head' : t < 0.65 ? 'Neck' : 'Torso'), len: (d, r) => (kind ? 0.46 : 0.3) * (0.85 + r() * 0.3), comb: (d, r) => [d[0] * 0.45 + (r() - 0.5) * 0.15, -0.3 + 0.3 * Math.max(0, d[2]), -0.7], avoid: [[[0, 1.52 * k, -0.03], 0.1], [[0, 1.41 * k, -0.025], 0.14], [[0, 1.27 * k, -0.02], 0.14]] });
  shirt(s, J, kind === 0 ? pale : main, { k, w: fem ? 0.9 : 0.98, d: 0.95, waist: fem ? 0.8 : 0.9, bust: fem, arm: 0.88 }); trousers(s, J, wool([0x4a3d2a, 0x7c8a68, 0x1f382f][kind]), { k, w: 0.92 }); boots(s, J, leather([0x4a3420, 0x8c7452, 0x2c2a26][kind]), { k: k * 0.97, w: 0.9, top: 0.55 });
  for (const [S, x] of SIDES) { s.part(0.0056 * k); hand(s, S, x, mat(sk, 'skin', { r: 0.52, s: 9, b: 0.5, t: 0.45 }), { size: fem ? 0.88 : 0.96, thick: 0.9 }); }
  bracers(s, J, leather([0x5a3a20, 0x9a8560, 0x35524a][kind]), kind === 0 ? leather(0x2a1a0e) : mat(0xcfd4d6, 'metal', { r: 0.28, m: 0.95 }), k * 0.88);
  if (kind === 0) { // ranger: leather jerkin, quiver, green hooded cloak
    s.part(0.0085, { k: 0.03, cs: 0.004, paint: wear(0.7) }); s.ell('Torso', [0, 1.32, -0.008], [0.166, 0.158, 0.119], leather(0x5b4426)); s.ell('Spine', [0, 1.12, 0], [0.135, 0.14, 0.105], leather(0x5b4426)); for (const x of [1, -1]) s.ell('Torso', [0.2 * x, 1.42, -0.02], [0.075, 0.1, 0.1], leather(0x5b4426), { sub: 1, k: 0.02 }); s.ell('Torso', [0, 1.55, 0.03], [0.095, 0.11, 0.1], leather(0x5b4426), { sub: 1, k: 0.02 });
    s.part(0.0085, { k: 0.03, amp: 0.008, disp: folds(0.005, [[[0, 1.45, -0.05], 0.3, 1.3]]), paint: wear(0.4) }); for (const [S, x] of SIDES) { s.cone('Clav' + S, [0.04 * x, 1.5, -0.03], J[S].sh, 0.056, 0.074, main); } s.ell('Torso', [0, 1.5, -0.095], [0.12, 0.085, 0.07], main); s.ring('Torso', [0, 1.505, -0.015], 0.1, 0.09, 0.028, 0.03, main, { rot: [0.35, 0, 0] });
    s.part(0.007, { k: 0.004, cs: 0.002, paint: wear(0.6) }); s.cone('Torso', [-0.1, 1.05, -0.2], [0.09, 1.5, -0.2], 0.045, 0.052, leather(0x3f2a16)); for (let i = 0; i < 7; i++) { const a = i * 0.9, c = [0.09 + Math.cos(a) * 0.026, 1.5, -0.2 + Math.sin(a) * 0.026]; s.cone('Torso', c, v.add(c, [0.06, 0.14, 0]), 0.0045, 0.0045, mat(0x9a7a4c, 'wood')); s.box('Torso', v.add(c, [0.055, 0.125, 0]), [0.003, 0.034, 0.015], 0.002, mat(0xe0dccb, 'fur'), { rot: [0, a, -0.4] }); }
  } else { // robed: embroidered tabard and mantle
    s.part(0.008, { k: 0.025, amp: 0.006, disp: folds(0.004, [[[0, 1.4 * k, 0], 0.3, 1]]), paint: (p, x, y, z) => { wear(0.3)(p, x, y, z); } }); for (const [S, x] of SIDES) { s.cone('Clav' + S, [0.04 * x, 1.48 * k, -0.02], J[S].sh, 0.055, 0.078, pale); s.ell('UpperArm' + S, v.add(J[S].sh, [0.012 * x, -0.012, 0]), [0.072, 0.07, 0.074], pale); } s.ell('Torso', [0, 1.39 * k, -0.012], [0.165, 0.075, 0.118], pale); s.ell('Torso', [0, 1.53 * k, 0.03], [0.08, 0.1, 0.09], pale, { sub: 1, k: 0.02 });
  }
  const metalC = kind === 0 ? 0x8a6a34 : 0xcfd4d6;
  belt(s, 1.02 * k, 0.146 * k * (fem ? 0.95 : 1), 0.114 * k, leather([0x3a2614, 0xb09a6a, 0x9aa4a2][kind]), { h: 0.022, pouches: kind ? [[1.4, 0.03, 0.036]] : [[1.2, 0.036, 0.04], [-1.3, 0.036, 0.045]] });
  if (kind) cloth(s, 'robe', 13, 6, drape(1.03 * k, 0.07, [0.142, 0.112], [0.3, 0.285], -0.008, 10, 0.012, { a0: 0.2, a1: TAU - 0.2 }), main, { su: 90, sv: 32, pin: () => 'Hips', paint: hemPaint(metalC, 0.955, 0.6), out: 1, cols: 'legs' });
  else cloth(s, 'coat', 10, 4, drape(1.03, 0.66, [0.146, 0.114], [0.215, 0.195], -0.006, 8, 0.01, { a0: 0.5, a1: TAU - 0.5 }), leather(0x5b4426), { su: 60, sv: 18, pin: () => 'Hips', out: 1, cols: 'legs', paint: hemPaint(0x7a8a42, 0.93, 0) });
  cloth(s, 'cape', 6, 6, capeShape(1.475 * k, 0.155, 0.34, [1.05, 1.15, 1.25][kind] * k, -0.12, 0.018), wool([0x3f5a2a, 0xb8cbb0, 0x1d3a32][kind], { r: 0.8 }), { su: 48, sv: 36, pin: () => 'Torso', paint: hemPaint([0x7a8a42, 0xd8c070, 0xcfd4d6][kind], 0.955, kind ? 0.6 : 0), out: -1, cols: 'back' });
  return s;
}

// =================== dwarf: broad, bearded, plate and mail, axe in hand ===================
export function dwarf() {
  const Q = { hips: [0, 0.52, 0], spine: [0, 0.61, -0.01], torso: [0, 0.74, -0.02], neck: [0, 0.955, -0.02], head: [0, 1.0, 0], sh: [0.212, 0.905, -0.015], ua: 0.205, la: 0.19, hand: 1.18, hipX: 0.1, hipY: 0.5, kneeX: 0.118, kneeY: 0.29, ankX: 0.125, ankY: 0.085, foot: 0.13 };
  const s = skeleton(new Sculpt(), Q), J = joints(s), red = wool(0x6c2a1c), HC = [0, 1.085, 0.035], mail = mat(0x767d86, 'scales', { r: 0.4, m: 0.9, s: 16, b: 1.6 });
  head(s, { at: HC, k: 1.06, skin: 0xcf8d68, blush: 0xc0452e, eye: 0x4a6a8a, hair: 0x7a3a14, old: true, nose: 1.4, neckW: 1.35 });
  shirt(s, J, mail, { k: 0.82, w: 1.5, d: 1.55, waist: 1.55, belly: 1.6, hip: 1.35, arm: 1.5, sleeve: 0.45, cuff: 0.05, res: 0.0095 }); trousers(s, J, wool(0x3f3226), { k: 0.82, w: 1.35 }); boots(s, J, leather(0x38230f), { k: 0.95, w: 1.15, top: 0.55, cuffM: mat(0x7a6248, 'fur', { r: 0.95 }) });
  for (const [S, x] of SIDES) { s.part(0.0066); hand(s, S, x, mat(0xc6855f, 'skin', { r: 0.6, s: 8, b: 0.8, t: 0.35 }), { size: 1.12, thick: 1.35 }); }
  // chest plate with a raised centre and gold edge
  s.part(0.008, { k: 0.02, cs: 0.004, amp: 0.004, disp: (x, y) => -0.003 * sstep(0.006, 0, Math.abs(Math.hypot(x, y - 0.8) - 0.07)), paint: (p, x, y, z) => { wear(0.6)(p, x, y, z); if (Math.abs(Math.hypot(x, y - 0.8) - 0.07) < 0.012) { tintTo(p.c, 0xc99a45, 0.9); } } });
  s.ell('Torso', [0, 0.78, 0.0], [0.205, 0.155, 0.168], steel); for (const x of [1, -1]) { s.ell('Torso', [0.225 * x, 0.88, -0.02], [0.08, 0.095, 0.11], steel, { sub: 1, k: 0.012 }); } s.ell('Torso', [0, 0.98, 0.03], [0.11, 0.09, 0.12], steel, { sub: 1, k: 0.012 }); s.box('Torso', [0, 0.58, 0], [0.4, 0.09, 0.4], 0.01, steel, { sub: 1, k: 0.006 });
  pauldrons(s, J, steel, gold, 1.05, 3); bracers(s, J, leather(0x4a2f1a), steel, 1.12);
  belt(s, 0.6, 0.196, 0.172, leather(0x2f1d10), { h: 0.034, pouches: [[1.3, 0.04, 0.045], [-1.4, 0.044, 0.05]] });
  // helmet: riveted dome, nose guard, brass band, curved horns
  s.part(0.0062, { k: 0.004, cs: 0.002, paint: wear(0.7) }); const hc = v.add(HC, [0, 0.05, -0.015]);
  s.ell('Head', hc, [0.094, 0.098, 0.112], steel); s.ell('Head', v.add(hc, [0, -0.008, 0]), [0.088, 0.092, 0.106], steel, { sub: 1 }); s.box('Head', v.add(hc, [0, -0.1, 0]), [0.2, 0.082, 0.2], 0.002, steel, { sub: 1, rot: [-0.1, 0, 0] });
  s.ring('Head', v.add(hc, [0, -0.012, 0]), 0.0955, 0.1135, 0.0055, 0.015, gold, { rot: [-0.1, 0, 0] }); s.box('Head', v.add(hc, [0, 0.03, 0]), [0.009, 0.075, 0.118], 0.006, gold); s.box('Head', v.add(hc, [0, -0.035, 0.112]), [0.0085, 0.038, 0.005], 0.004, gold, { rot: [-0.12, 0, 0] });
  for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + 0.3; s.ball('Head', v.add(hc, [Math.sin(a) * 0.1, -0.012 + Math.cos(a) * -0.011, Math.cos(a) * 0.119]), 0.0055, steel); }
  const ivory = mat(0xcdbb95, 'horn', { r: 0.42, s: 7, b: 1.2 }); for (const x of [1, -1]) s.tube('Head', [[0.085 * x, 1.14, 0], [0.135 * x, 1.155, 0.01], [0.17 * x, 1.2, 0.03], [0.178 * x, 1.255, 0.06]].map(p => p), [0.026, 0.022, 0.014, 0.003], ivory, { k: 0.008 });
  // beard: thick strands from the jaw, gathered into braids with rings
  const r = rng(9), b0 = hex(0x5a2408), b1 = hex(0xc4712c); s.part(0.0075, { k: 0.02, amp: 0.008, disp: (x, y, z) => 0.005 * Math.sin(x * 210 + noise3(x * 30, y * 16, z * 30) * 7), paint: (p, x, y, z) => { const n = noise3(x * 90, y * 12, z * 60); for (let i = 0; i < 3; i++) p.c[i] = mix(b0[i], b1[i], n * 0.7); } });
  const bm = mat(0x8a4418, 'fur', { r: 0.7, s: 6, b: 1.5 }); s.ell('Head', v.add(HC, [0, -0.115, 0.055]), [0.082, 0.062, 0.05], bm); s.cone('Torso', v.add(HC, [0, -0.15, 0.075]), [0, 0.79, 0.19], 0.062, 0.028, bm); for (const x of [1, -1]) { s.cone('Head', v.add(HC, [0.072 * x, -0.04, 0.018]), v.add(HC, [0.045 * x, -0.11, 0.055]), 0.02, 0.032, bm); s.cone('Head', v.add(HC, [0.008 * x, -0.054, 0.112]), v.add(HC, [0.07 * x, -0.095, 0.1]), 0.017, 0.008, bm, { k: 0.006 }); s.tube('Torso', [v.add(HC, [0.05 * x, -0.13, 0.08]), [0.075 * x, 0.88, 0.17], [0.07 * x, 0.77, 0.19]], [0.026, 0.021, 0.012], bm); }
  for (let i = 0; i < 150; i++) { const a = (r() - 0.5) * 2.5, y = -0.04 - r() * 0.075 - (1 - Math.abs(a) / 1.25) * 0.03, p0 = v.add(HC, [Math.sin(a) * 0.088, y, 0.012 + Math.cos(a) * 0.092]), L = 0.13 + r() * 0.13, sh = 0.7 + r() * 0.6, p1 = v.add(p0, [Math.sin(a) * 0.015 - p0[0] * 0.15, -L * 0.45, 0.035]), p2 = v.add(p0, [-p0[0] * 0.45, -L, 0.035 - r() * 0.02]); s.cards.push({ bone: ['Head', 'Head', 'Torso'], pts: [p0, p1, p2], w0: 0.03, w1: 0.018, c0: b0.map(c => c * sh), c1: b1.map(c => c * sh), n: v.norm([Math.sin(a), 0.1, Math.cos(a)]), tile: i % 4 }); }
  s.part(0.0052, { k: 0.002 }); s.ring('Torso', [0, 0.835, 0.182], 0.037, 0.034, 0.006, 0.012, gold, { rot: [-0.3, 0, 0] }); for (const x of [1, -1]) s.ring('Torso', [0.072 * x, 0.8, 0.186], 0.02, 0.019, 0.005, 0.011, gold);
  cloth(s, 'tab', 8, 3, drape(0.6, 0.27, [0.19, 0.166], [0.225, 0.205], 0, 7, 0.007), red, { closed: true, su: 72, sv: 14, pin: () => 'Hips', out: 1, cols: 'legs', paint: hemPaint(0xc99a45, 0.9, 0.6) });
  axe(s, J); return s;
}
// weapon frame at the right fist: G(along the grip, forward, side)
export function grip(s, J) { const w = J.R.wr, D = [-0.64, -0.768, 0], N = [0.768, -0.64, 0], c = v.add(w, v.add(v.mul(D, 0.085), v.mul(N, 0.028))); return (a, f, sd = 0) => v.add(c, v.add([0, 0, a], v.add(v.mul(D, f), v.mul(N, sd)))); }
function axe(s, J) {
  const G = grip(s, J), wood = mat(0x5d3d22, 'wood', { r: 0.7, s: 5 });
  s.part(0.0075, { k: 0.004, cs: 0.003, amp: 0.002, paint: wear(0.6) }); s.tube('FistR', [G(-0.22, 0.01), G(0.1, 0), G(0.5, 0.01)], [0.0155, 0.014, 0.016], wood); for (const a of [-0.05, -0.02, 0.01, 0.04]) s.ball('FistR', G(a, 0), 0.0175, leather(0x2a180c), { k: 0.003 }); s.ball('FistR', G(-0.23, 0.01), 0.022, steel);
  const ax = v.norm(v.sub(G(0, 1), G(0, 0))), rot = [0, 0, Math.atan2(ax[1], ax[0])]; // blade: two thin crescents
  s.box('FistR', G(0.44, 0), [0.032, 0.02, 0.04], 0.008, steel, { rot }); for (const f of [1, -0.85]) { const c = G(0.44, 0.095 * f), R = 0.125; s.ell('FistR', c, [R * 0.78, 0.0105, R * 1.05], steel, { rot, k: 0.01 }); for (const z of [1, -1]) s.ball('FistR', G(0.44 + z * 0.125, 0.045 * f), 0.074, steel, { sub: 1, k: 0.003 }); }
  s.cone('FistR', G(0.48, 0), G(0.6, 0), 0.016, 0.002, steel);
}

// =================== the old wizard (portrait: head, beard, hat, shoulders) ===================
export function wizard() {
  const s = skeleton(new Sculpt(), { ...ADULT, sh: [0.165, 1.42, -0.03], jaw: [0, 1.68, 0.0] }), J = joints(s), HC = [0, 1.695, 0.03], robe = wool(0x3b3f6b, { r: 0.8 }), felt = mat(0x33375f, 'cloth', { r: 0.95, s: 7, b: 0.9 });
  head(s, { at: HC, skin: 0xd6a184, eye: 0x6f9cc4, hair: 0xc9c6c0, old: true, nose: 1.28, blush: 0xb8503c });
  shirt(s, J, robe, { w: 1.0, arm: 1.15 }); for (const [S, x] of SIDES) { s.part(0.0062); hand(s, S, x, mat(0xc99a80, 'skin', { r: 0.6, s: 9, b: 1, t: 0.4 })); }
  // pointed hat: wide floppy brim, crumpled cone that folds over
  const bump = (x, y, z) => 0.006 * (noise3(x * 16, y * 16, z * 16) - 0.5) + 0.0045 * Math.sin(y * 85 + noise3(x * 12, y * 8, z * 12) * 6) * sstep(1.78, 1.86, y);
  s.part(0.0072, { k: 0.02, amp: 0.012, disp: bump, paint: (p, x, y, z) => { const n = fbm3(x * 12, y * 12, z * 12); for (let i = 0; i < 3; i++) p.c[i] *= 0.7 + n * 0.6; } });
  s.ell('Head', [0, 1.768, 0.0], [0.225, 0.014, 0.235], felt, { rot: [-0.1, 0, 0.05] }); s.ring('Head', [0, 1.765, 0], 0.215, 0.225, 0.014, 0.009, felt, { rot: [-0.1, 0, 0.05] }); s.tube('Head', [[0, 1.775, -0.012], [0.004, 1.88, -0.025], [0.012, 1.98, -0.06], [0.05, 2.05, -0.12], [0.11, 2.06, -0.18], [0.16, 2.02, -0.2]], [0.103, 0.082, 0.056, 0.036, 0.021, 0.008], felt);
  s.part(0.0052, { k: 0.003, cs: 0.002, paint: wear(0.5) }); s.ring('Head', [0, 1.8, -0.014], 0.104, 0.108, 0.006, 0.017, leather(0x4a2f1a), { rot: [-0.1, 0, 0.03] }); s.ring('Head', [0.0, 1.803, 0.096], 0.019, 0.003, 0.0045, 0.0055, gold, { rot: [Math.PI / 2 - 0.1, 0, 0] });
  const r = rng(21), w0 = hex(0x8e8a84), w1 = hex(0xf4f1ea), card = (bone, pts, n, w = 0.026) => { const sh = 0.8 + r() * 0.35; s.cards.push({ bone, pts, w0: w, w1: w * 0.55, c0: w0.map(c => c * sh), c1: w1.map(c => c * sh), n, tile: Math.floor(r() * 4) }); };
  const wm = mat(0xcfcac2, 'fur', { r: 0.75, s: 6, b: 1.4 }); s.part(0.008, { k: 0.03, amp: 0.008, disp: (x, y, z) => 0.0045 * Math.sin(x * 190 + noise3(x * 25, y * 14, z * 25) * 7) }); s.ell('Head', v.add(HC, [0, -0.11, 0.048]), [0.064, 0.05, 0.04], wm); s.tube(['Neck', 'Torso', 'Torso'], [v.add(HC, [0, -0.14, 0.06]), [0, 1.42, 0.125], [0.005, 1.26, 0.135], [0, 1.12, 0.125]], [0.058, 0.066, 0.045, 0.012], wm); s.ell('Head', v.add(HC, [0, -0.01, -0.05]), [0.082, 0.1, 0.07], wm);
  for (let i = 0; i < 260; i++) { const a = (r() - 0.5) * 2.7, e = 1 - Math.abs(a) / 1.35, y = -0.035 - r() * 0.05 - e * 0.045, p0 = v.add(HC, [Math.sin(a) * 0.075, y, 0.008 + Math.cos(a) * 0.082]), L = 0.2 + r() * 0.26 * e + e * 0.1, sx = (r() - 0.5) * 0.05; card(['Head', 'Neck', 'Torso', 'Torso'], [p0, v.add(p0, [Math.sin(a) * 0.022, -L * 0.3, 0.03]), v.add(p0, [Math.sin(a) * 0.012 + sx, -L * 0.66, 0.055]), v.add(p0, [-p0[0] * 0.35 + sx * 1.6, -L, 0.045])], v.norm([Math.sin(a), 0.1, Math.cos(a)])); }
  for (const x of [1, -1]) { for (let i = 0; i < 22; i++) { const t = r(), p0 = v.add(HC, [(0.004 + t * 0.022) * x, -0.047 - t * 0.004, 0.1 - t * 0.008]); card('Head', [p0, v.add(p0, [0.028 * x, -0.012, 0.012]), v.add(p0, [0.05 * x, -0.055 - r() * 0.04, 0.004])], [0.2 * x, 0.2, 1], 0.014); } for (let i = 0; i < 16; i++) { const t = i / 15, p0 = v.add(HC, [(0.012 + t * 0.04) * x, 0.021 + Math.sin(t * 2.4) * 0.006, 0.094 - t * 0.018]); card('Head', [p0, v.add(p0, [0.01 * x, 0.009, 0.011]), v.add(p0, [0.024 * x, 0.004 - t * 0.01, 0.012])], [0, 0.4, 1], 0.012); } for (let i = 0; i < 46; i++) { const a = 1.35 + r() * 1.6, p0 = v.add(HC, [Math.sin(a) * 0.08 * x, 0.035 - r() * 0.05, -0.012 + Math.cos(a) * 0.085]); card(['Head', 'Neck', 'Torso'], [p0, v.add(p0, [0.028 * x, -0.13, -0.012]), v.add(p0, [0.04 * x, -0.28 - r() * 0.08, -0.01])], v.norm([Math.sin(a) * x, 0.1, Math.cos(a)]), 0.03); } }
  s.part(0.009, { k: 0.035, amp: 0.01, disp: folds(0.006, [[[0, 1.42, 0], 0.35, 1.2]]), paint: (p, x, y, z) => { wear(0.35)(p, x, y, z); const st = noise3(x * 42, y * 42, z * 42); if (st > 0.86) { tintTo(p.c, 0xe0c070, 0.9); p.m = 0.6; p.r = 0.4; } } }); for (const [S, x] of SIDES) s.cone('Clav' + S, [0.05 * x, 1.49, -0.03], v.add(J[S].sh, [0.01 * x, 0, 0]), 0.07, 0.088, robe); s.ell('Torso', [0, 1.35, -0.02], [0.2, 0.14, 0.14], robe);
  return s;
}
export const PEOPLE = { mageMale, mageFemale, elf0: () => elf(0), elf1: () => elf(1), elf2: () => elf(2), dwarf, wizard };
