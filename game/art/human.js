// People: anatomy, faces, hands, hair and clothes, as sculpt descriptions (pure data, runs in workers).
import { Sculpt, mat, hex } from './sculpt.js';
import { noise3, fbm3, clamp, mix, sstep, rng } from './noise.js';

export const SIDES = [['L', 1], ['R', -1]];
export const v = { add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k], mix: (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)], len: a => Math.hypot(...a), norm: a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] };
export const tintTo = (c, h, t) => { const q = typeof h === 'number' ? hex(h) : h; for (let i = 0; i < 3; i++) c[i] = mix(c[i], q[i], t); };

// ---------- skeleton ----------
// q: joint positions of a standing figure, arms held 50 degrees below horizontal
export function skeleton(s, q) {
  const D = [0.64, -0.768, 0];
  s.bone('Hips', q.parent ?? null, q.hips); s.bone('Spine', 'Hips', q.spine); s.bone('Torso', 'Spine', q.torso); s.bone('Neck', 'Torso', q.neck); s.bone('Head', 'Neck', q.head);
  if (q.jaw) s.bone('Jaw', 'Head', q.jaw);
  s.info = { curl: { L: [0, 0, -1], R: [0, 0, 1] }, thumb: { L: [0.77, 0.64, 0], R: [0.77, -0.64, 0] } };
  for (const [S, x] of SIDES) {
    const sh = [q.sh[0] * x, q.sh[1], q.sh[2]], el = v.add(sh, [D[0] * q.ua * x, D[1] * q.ua, -0.01 * q.ua]), wr = v.add(el, [D[0] * q.la * x, D[1] * q.la, 0.03 * q.la]), h = q.hand;
    s.bone('Clav' + S, 'Torso', [sh[0] * 0.25, sh[1] - 0.01, sh[2] + 0.02]);
    s.bone('UpperArm' + S, 'Clav' + S, sh); s.bone('LowerArm' + S, 'UpperArm' + S, el); s.bone('Fist' + S, 'LowerArm' + S, wr);
    const k = v.add(wr, [D[0] * 0.095 * h * x, D[1] * 0.095 * h, 0.004]), k2 = v.add(k, [D[0] * 0.042 * h * x, D[1] * 0.042 * h, 0]);
    s.bone('FingA' + S, 'Fist' + S, k); s.bone('FingB' + S, 'FingA' + S, k2); s.bone('Thumb' + S, 'Fist' + S, v.add(wr, [D[0] * 0.03 * h * x, D[1] * 0.03 * h, 0.03 * h]));
    if (q.hipX) { s.bone('UpperLeg' + S, 'Hips', [q.hipX * x, q.hipY, 0]); s.bone('LowerLeg' + S, 'UpperLeg' + S, [q.kneeX * x, q.kneeY, q.kneeZ ?? 0.012]); s.bone('Foot' + S, 'LowerLeg' + S, [q.ankX * x, q.ankY, q.ankZ ?? -0.03]); s.bone('Toe' + S, 'Foot' + S, [q.ankX * x * 1.08, q.toeY ?? 0.028, (q.ankZ ?? -0.03) + q.foot]); }
  }
  return s;
}
export const ADULT = { hips: [0, 0.97, 0], spine: [0, 1.09, -0.012], torso: [0, 1.25, -0.02], neck: [0, 1.5, -0.028], head: [0, 1.585, -0.012], sh: [0.182, 1.45, -0.022], ua: 0.29, la: 0.265, hand: 1, hipX: 0.092, hipY: 0.94, kneeX: 0.1, kneeY: 0.505, ankX: 0.106, ankY: 0.088, foot: 0.145 };
export const scaled = (q, k) => Object.fromEntries(Object.entries(q).map(([n, x]) => [n, n === 'hand' ? x : Array.isArray(x) ? x.map(a => a * k) : x * k]));

// ---------- hands ----------
export function hand(s, S, x, m, o = {}) {
  const F = 'Fist' + S, w = s.pos(F), h = o.size ?? 1, D = [0.64 * x, -0.768, 0], N = [-0.768 * x, -0.64, 0], thick = o.thick ?? 1; // D along the fingers, N out of the palm
  const at = (a, n, z) => [w[0] + (D[0] * a + N[0] * n) * h, w[1] + (D[1] * a + N[1] * n) * h, w[2] + z * h];
  s.cone(F, at(-0.035, 0, 0), at(0.012, 0, 0), 0.026 * h * thick, 0.024 * h * thick, m);
  for (let i = 0; i < 4; i++) { const z = 0.03 - i * 0.02, z2 = 0.034 - i * 0.0225; s.cone(F, at(0.012, 0, z * 0.6), at(0.092 - Math.abs(i - 1) * 0.004, -0.002, z2), 0.0165 * h * thick, 0.0135 * h * thick, m, { k: 0.016 * h }); }
  s.ell(F, at(0.035, 0.012, 0.028), [0.022 * h, 0.026 * h, 0.016 * h], m, { k: 0.015 * h });
  const fl = [0.072, 0.08, 0.074, 0.058], n = o.fingers ?? 4;
  for (let i = 0; i < n; i++) {
    const z = n === 4 ? 0.034 - i * 0.0225 : 0.03 - i * 0.03, L = fl[i] * (o.len ?? 1), k0 = 0.094 - Math.abs(i - 1) * 0.004, r = 0.0098 * thick * (i === 3 ? 0.86 : 1) * h * (n < 4 ? 1.35 : 1), sp = (1.5 - i) * 0.004 * (o.len ?? 1);
    const a = at(k0, 0, z), b = at(k0 + L * 0.46, 0.003, z + sp * 0.5), c = at(k0 + L * 0.76, 0.009, z + sp * 0.8), e = at(k0 + L, 0.017, z + sp);
    s.cone('FingA' + S, a, b, r * 1.08, r * 0.98, m, { k: 0.006 * h, soft: 0.012 * h }); s.cone('FingB' + S, b, c, r * 0.98, r * 0.9, m, { k: 0.005 * h, soft: 0.012 * h }); s.cone('FingB' + S, c, e, r * 0.9, r * 0.72, m, { k: 0.005 * h, soft: 0.012 * h });
    if (o.claw) s.cone('FingB' + S, e, at(k0 + L + 0.032 * o.claw, 0.034 * o.claw, z + sp * 1.1), r * 0.62, 0.001, o.clawM, { k: 0.002, cs: 0.003 });
  }
  const t0 = at(0.022, 0.006, 0.03), t1 = at(0.062, 0.012, 0.058), t2 = at(0.092, 0.018, 0.066);
  s.cone('Thumb' + S, t0, t1, 0.0165 * h * thick, 0.0118 * h * thick, m, { k: 0.012 * h, soft: 0.02 * h }); s.cone('Thumb' + S, t1, t2, 0.0118 * h * thick, 0.0088 * h * thick, m, { k: 0.005 * h, soft: 0.02 * h });
  if (o.claw) s.cone('Thumb' + S, t2, at(0.115, 0.036, 0.068), 0.007 * h * thick, 0.001, o.clawM, { k: 0.002, cs: 0.003 });
}

// ---------- head ----------
// everything in adult head units; o.at = centre of the head (eye height), o.k = size
export function head(s, o) {
  const k = o.k ?? 1, C = o.at, P = p => [C[0] + p[0] * k, C[1] + p[1] * k, C[2] + p[2] * k], R = r => r.map(a => a * k), H = 'Head', f = o.fem ? 1 : 0, old = o.old ? 1 : 0;
  const skin = mat(o.skin, 'skin', { r: 0.52, s: 11 / k, b: 0.22, t: 0.5 }), lip = mat(o.lip ?? 0xa8675a, 'skin', { r: 0.4, s: 12, b: 0.35, t: 0.4 }), dark = mat(0x2a100c, 'smooth', { r: 0.9 });
  s.part((o.res ?? 0.0044) * k, {
    k: 0.02 * k, cs: 0.006 * k, amp: 0.002 * k,
    disp: old ? (x, y, z) => { const a = (y - C[1]) / k; return 0.0011 * k * Math.sin(a * 420 + noise3(x * 60, y * 20, z * 60) * 5) * sstep(0.02, 0.06, a) * sstep(0.0, 0.05, z - C[2]); } : null,
    paint(p, x, y, z, nx, ny, nz) {
      const a = (x - C[0]) / k, b = (y - C[1]) / k, c = (z - C[2]) / k, ax = Math.abs(a);
      if (p.l === 1) {
        const n = fbm3(x * 34 / k, y * 34 / k, z * 34 / k, 3); tintTo(p.c, [p.c[0] * 0.86, p.c[1] * 0.74, p.c[2] * 0.7], (n - 0.3) * 0.55);
        const red = Math.max(sstep(0.03, 0.008, Math.hypot(a, b + 0.03, (c - 0.105) * 1)) * 0.6, sstep(0.035, 0.01, Math.hypot(ax - 0.045, b + 0.03, (c - 0.07))) * 0.45, sstep(0.07, 0.08, ax) * 0.5); tintTo(p.c, o.blush ?? 0xc4614a, red * 0.42);
        const eye = sstep(0.022, 0.011, Math.hypot((ax - 0.031) * 0.85, (b - 0.001) * 1.25)) * sstep(0.05, 0.07, c); tintTo(p.c, o.liner ?? 0x7a4a3a, eye * (f ? 0.5 : 0.3)); p.r -= eye * 0.1;
        if (o.stubble) { const j = sstep(-0.024, -0.062, b + (ax > 0.05 ? 0 : 0) - ax * 0.25) * sstep(-0.13, -0.11, b) * sstep(-0.02, 0.02, c) * (1 - sstep(0.026, 0.02, Math.hypot(a, (b + 0.062) * 1.6)) * 0.9); tintTo(p.c, o.stubble, j * (0.2 + n * 0.3)); }
        // brow hair underpaint
        const bl = 0.0205 + 0.006 * Math.sin(clamp((ax - 0.012) / 0.042) * 2.4) - (ax > 0.045 ? (ax - 0.045) * 0.5 : 0), br = sstep(0.0052, 0.002, Math.abs(b - bl)) * sstep(0.009, 0.014, ax) * sstep(0.056, 0.048, ax) * sstep(0.03, 0.05, c); tintTo(p.c, o.hair, br * 0.85); if (br > 0.4) { p.l = 5; p.b = 1.2; }
        { const m = sstep(0.0022, 0.0004, Math.abs(b + 0.0618 + a * a * 1.2)) * sstep(0.025, 0.02, ax) * sstep(0.07, 0.08, c); tintTo(p.c, 0x4a1a16, m * 0.75); }
        p.r = clamp(p.r - 0.08 * sstep(0.02, 0.0, Math.hypot(a, b + 0.02, c - 0.105)));
      }
    },
  });
  // skull, cheeks, jaw
  s.ell(H, P([0, 0.032, -0.02]), R([0.0755 - f * 0.002, 0.086, 0.094]), skin); s.ell(H, P([0, 0.047, 0.03]), R([0.062, 0.05, 0.053]), skin); s.ell(H, P([0, -0.025, 0.03]), R([0.057 - f * 0.002, 0.066, 0.056]), skin);
  for (const x of [1, -1]) {
    const X = (a, b, c) => P([a * x, b, c]);
    s.ell(H, X(0.043, -0.012, 0.052), R([0.02 + f * 0.002, 0.0145 + f * 0.0055, 0.019 + f * 0.001]), skin, { k: 0.018 * k });
    s.cone(H, X(0.0545 - f * 0.004, -0.045, 0.004), X(0.021, -0.099 + f * 0.004, 0.062), (0.0195 - f * 0.002) * k, (0.0165 - f * 0.001) * k, skin, { k: 0.025 * k });
    s.cone(H, X(0.011, 0.0245, 0.0845 - f * 0.003), X(0.05, 0.022, 0.064), (0.0098 - f * 0.002) * k, 0.0085 * k, skin, { k: 0.014 * k });
    if (old) s.ell(H, X(0.036, -0.045, 0.075), R([0.014, 0.012, 0.01]), skin, { k: 0.01 * k });
  }
  s.ell(H, P([0, -0.099 + f * 0.003, 0.072]), R([0.0215 - f * 0.003, 0.016, 0.016]), skin, { k: 0.018 * k });
  // neck
  if (o.neck !== false) { const n = s.pos('Neck'); s.cone('Neck', v.add(n, [0, -0.02 * k, 0]), P([0, -0.055, -0.022]), (0.062 - f * 0.011) * k * (o.neckW ?? 1), (0.055 - f * 0.009) * k * (o.neckW ?? 1), skin, { k: 0.03 * k }); for (const x of [1, -1]) s.cone('Neck', v.add(n, [0.012 * x * k, -0.005 * k, 0.05 * k]), P([0.053 * x, -0.045, -0.022]), 0.011 * k, 0.012 * k, skin, { k: 0.022 * k }); if (!f) s.ell('Neck', v.add(n, [0, 0.045 * k, 0.05 * k]), R([0.012, 0.016, 0.013]), skin, { k: 0.016 * k }); }
  // eye sockets, lids
  for (const x of [1, -1]) {
    const X = (a, b, c) => P([a * x, b, c]);
    s.ell(H, X(0.0315, 0.0, 0.0955), R([0.0175, 0.0095, 0.0145]), skin, { sub: 1, k: 0.012 * k });
    const eo = f ? 0.0008 : 0, up = [X(0.0155, -0.001, 0.0855), X(0.0245, 0.0046 + eo, 0.0889), X(0.0355, 0.005 + eo, 0.0879), X(0.0475, 0.0012 + eo, 0.0785)], lo = [X(0.0165, -0.0028, 0.0845), X(0.0275, -0.0062, 0.0859), X(0.0375, -0.0057, 0.0843), X(0.0472, 0.0, 0.0775)], r = [0.0024, 0.0034, 0.0035, 0.0025].map(q => q * k);
    s.tube(H, up, r, skin, { k: 0.0035 * k }); s.tube(H, lo, r.map(q => q * 0.85), skin, { k: 0.0035 * k });
  }
  // nose
  const nw = o.nose ?? 1;
  s.cone(H, P([0, 0.016, 0.083]), P([0, -0.02, 0.1045 + (nw - 1) * 0.012]), 0.0072 * k, (0.0098 - f * 0.0015) * k * nw, skin, { k: 0.011 * k }); s.ball(H, P([0, -0.0245, 0.1065 + (nw - 1) * 0.014]), (0.0112 - f * 0.0018) * k * nw, skin, { k: 0.007 * k });
  for (const x of [1, -1]) { s.ell(H, P([0.0115 * x * nw, -0.0285, 0.0965]), R([0.0078 * nw, 0.0075, 0.0098]), skin, { k: 0.0055 * k }); s.ell(H, P([0.006 * x * nw, -0.0365, 0.1025]), R([0.0034, 0.004, 0.0058]), dark, { sub: 1, fine: 1, k: 0.003 * k }); }
  // mouth
  s.ell(H, P([0, -0.06, 0.0665 + f * 0.001]), R([0.036 - f * 0.003, 0.026, 0.0195 + f * 0.001]), skin, { k: 0.016 * k });
  for (const x of [1, -1]) { s.cone(H, P([0.005 * x, -0.0578, 0.0868 + f * 0.002]), P([(0.0285 - f * 0.005) * x, -0.0612, 0.0735 + f * 0.004]), (0.0027 + f * 0.0017) * k, 0.0014 * k, lip, { k: 0.005 * k, cs: 0.0025 * k }); s.cone(H, P([0.009 * x, -0.0662, 0.0843 + f * 0.0015]), P([(0.0265 - f * 0.005) * x, -0.0625, 0.0745 + f * 0.004]), (0.0029 + f * 0.0011) * k, 0.0014 * k, lip, { k: 0.007 * k, cs: 0.0025 * k }); }
  s.cone(H, P([-0.0095, -0.0668, 0.0845 + f * 0.0017]), P([0.0095, -0.0668, 0.0845 + f * 0.0017]), (0.0032 + f * 0.0014) * k, (0.0032 + f * 0.0014) * k, lip, { k: 0.007 * k, cs: 0.0025 * k });
  s.ell(H, P([0, -0.0618, 0.0945]), R([0.022, 0.0009, 0.0075]), null, { sub: 1, k: 0.003 * k });
  // ears
  if (o.ears !== 'none') for (const x of [1, -1]) {
    if (o.ears === 'elf') { s.cone(H, P([0.073 * x, -0.018, -0.004]), P([0.09 * x, 0.02, -0.02]), 0.013 * k, 0.015 * k, skin, { k: 0.01 * k, s: [0.5, 1, 1] }); s.cone(H, P([0.086 * x, 0.012, -0.02]), P([0.128 * x, 0.075, -0.06]), 0.0155 * k, 0.0025 * k, skin, { k: 0.01 * k, s: [0.55, 1, 1] }); s.cone(H, P([0.092 * x, 0.004, -0.006]), P([0.12 * x, 0.058, -0.043]), 0.008 * k, 0.002 * k, skin, { sub: 1, k: 0.006 * k }); }
    else { s.ell(H, P([0.0795 * x, -0.004, -0.012]), R([0.0085, 0.031, 0.0185]), skin, { rot: [0.2, x * 0.35, x * -0.12], k: 0.008 * k }); s.ell(H, P([0.088 * x, -0.001, -0.007]), R([0.006, 0.02, 0.0105]), skin, { sub: 1, k: 0.006 * k, rot: [0.2, x * 0.35, 0] }); s.ball(H, P([0.077 * x, -0.03, -0.004]), 0.0068 * k, skin, { k: 0.006 * k }); }
  }
  eyes(s, H, P, k, { x: 0.0315, y: 0.0003, z: 0.0755, r: 0.0128, iris: o.eye ?? 0x4a6b8a });
  if (f || o.lash) for (const x of [1, -1]) for (let i = 0; i < 6; i++) { const t = i / 5, a = P([(0.02 + t * 0.027) * x, 0.0088 - Math.abs(t - 0.45) * 0.009, 0.0915 - t * t * 0.011]); s.card(H, [a, v.add(a, [x * 0.0015 * k * t, 0.0006 * k, 0.0022 * k]), v.add(a, [x * 0.003 * k * t, 0.0022 * k, 0.0036 * k])], 0.0055 * k, 0.004 * k, 0x100a08, 0x100a08, { n: [0, 0.6, 0.8], tile: i % 4 }); }
}
// glossy eyeballs with iris and pupil painted by direction
export function eyes(s, bone, P, k, o) {
  const white = mat(o.white ?? 0xcdc0b2, 'smooth', { r: 0.12, s: 2, b: 0, e: o.glowAll ?? 0 }), I = hex(o.iris), cs = [1, -1].map(x => P([o.x * x, o.y, o.z])), rr = o.r * k, fw = [1, -1].map(x => v.norm([(o.turn ?? 0.06) * x, o.down ?? -0.03, 1])), ir = o.ir ?? 0.56, pu = o.pu ?? 0.24;
  s.part(Math.min(rr / 8, 0.05), { k: 0, ao: true, cs: 0.001, paint(p, x, y, z, nx, ny, nz) {
    const i = x > cs[0][0] * 0.5 + cs[1][0] * 0.5 ? 0 : 1, d = v.norm(v.sub([x, y, z], cs[i])), c = Math.acos(clamp(v.dot(d, fw[i]), -1, 1)); const q = o.slit ? Math.hypot((d[0] - fw[i][0]) * 3.4, (d[1] - fw[i][1]) * 0.8) : c;
    if (c < ir) { const t = c / ir, ray = noise3(Math.atan2(d[1], d[0] - fw[i][0]) * 5, 2, 3); for (let a = 0; a < 3; a++) p.c[a] = I[a] * mix(1.25, 0.45, t) * (0.7 + ray * 0.6); if (o.glow) p.e = o.glow; if (t > 0.86) tintTo(p.c, 0x0c0806, (t - 0.86) * 5); }
    else tintTo(p.c, 0xb06a5a, sstep(0.7, 1.4, c) * 0.5);
    if (q < pu) { p.c[0] = p.c[1] = p.c[2] = 0.008; p.e = 0; }
    { const sh = 1 - 0.55 * sstep(-0.05, 0.42, d[1]); for (let a = 0; a < 3; a++) p.c[a] *= sh; } p.r = 0.06; p.ao = Math.max(p.ao, 0.55);
  } });
  for (const c of cs) s.ball(bone, c, rr, white);
}

// ---------- hair ----------
// strands start on the skull, are combed along `dir`, and slide over the head and shoulders
export function hairdo(s, o) {
  const k = o.k ?? 1, C = o.at, r = rng(o.seed ?? 5), c0 = hex(o.c0), c1 = hex(o.c1), SK = [0.0755, 0.086, 0.094].map(a => a * k * 1.03), S0 = v.add(C, [0, 0.032 * k, -0.02 * k]);
  const hairM = mat(o.c0, 'fur', { r: 0.62, s: 6 / k, b: 1.4 });
  // cap under the strands so no scalp shows
  s.part(0.006 * k, { k: 0.012 * k, amp: 0.003 * k, disp: (x, y, z) => 0.0016 * k * Math.sin(Math.atan2(x - C[0], z - C[2] + 0.05) * 26 + noise3(x * 30 / k, y * 14 / k, z * 30 / k) * 6), paint(p, x, y, z) { const n = noise3(x * 80 / k, y * 16 / k, z * 80 / k); for (let i = 0; i < 3; i++) p.c[i] = mix(c0[i], c1[i], n * 0.55) * 0.75; } });
  const hl = o.hairline ?? 0.075;
  s.ell('Head', v.add(S0, [0, 0.004 * k, -0.004 * k]), SK.map(a => a * 1.035 + (o.vol ?? 0.006) * k), hairM);
  s.ell('Head', v.add(C, [0, -0.034 * k + (hl - 0.075) * k, 0.082 * k]), [0.071 * k, 0.108 * k, 0.074 * k], hairM, { sub: 1, k: 0.01 * k });
  s.box('Head', v.add(C, [0, -0.15 * k, 0]), [0.2 * k, 0.095 * k, 0.2 * k], 0.01 * k, hairM, { sub: 1, k: 0.02 * k, rot: [-0.25, 0, 0] });
  for (const x of [1, -1]) s.ell('Head', v.add(C, [0.092 * x * k, -0.012 * k, 0.012 * k]), [0.03 * k, 0.042 * k, 0.034 * k], hairM, { sub: 1, k: 0.01 * k });
  for (let i = 0; i < o.n; i++) {
    // even spread over the scalp
    const u = (i + 0.5) / o.n, th = Math.acos(1 - 1.42 * u), ph = i * 2.39996 + r() * 0.4, d = [Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph)];
    if (d[2] > 0.2 && d[1] < 0.3 + d[2] * 0.52 - (hl - 0.075) * 2) continue; if (Math.abs(d[0]) > 0.8 && d[1] < 0.05 && d[2] > -0.35) continue;
    let p = v.add(S0, [d[0] * SK[0] * 0.98, d[1] * SK[1] * 0.98, d[2] * SK[2] * 0.98]); const L = o.len(d, r) * k, seg = o.seg ?? 6, pts = [p], c = o.comb(d, r); let q = v.norm(c);
    for (let j = 1; j <= seg; j++) {
      const t = j / seg; q = v.norm(v.add(q, [0, -(o.fall ?? 0.35) * t, 0])); if (o.wave) q = v.norm(v.add(q, [Math.sin(t * 9 + i) * o.wave, 0, Math.cos(t * 7 + i * 2) * o.wave]));
      p = v.add(p, v.mul(q, L / seg));
      // stay outside the skull, neck and shoulders
      let e = v.sub(p, S0), g = Math.hypot(e[0] / SK[0], e[1] / SK[1], e[2] / SK[2]); const lift = 1.05 + (o.lift ?? 0.05) * Math.sin(Math.PI * t) + r() * 0.03; if (g < lift) p = v.add(S0, v.mul(e, lift / g));
      for (const [c0, rr] of o.avoid ?? []) { e = v.sub(p, c0); g = v.len(e); if (g < rr) p = v.add(c0, v.mul(e, rr / g)); }
      pts.push(p);
    }
    const n = v.norm([d[0], d[1] * 0.7, d[2]]), sh = 0.7 + r() * 0.6, bn = o.bones ? pts.map((_, j) => o.bones(j / seg, d)) : 'Head';
    s.cards.push({ bone: bn, pts, w0: (o.w ?? 0.03) * k * 0.8, w1: (o.w ?? 0.03) * k * (o.tip ?? 0.7), c0: c0.map(a => a * sh * 0.8), c1: c1.map(a => a * sh), n, tile: i % 4 });
  }
}

// ---------- cloth that swings (nodes are moved by cloth.js, the sheet follows them) ----------
export function cloth(s, name, nu, nv, f, m, o = {}) {
  const nodes = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i < nu + (o.closed ? 0 : 1); i++) { const n = `c_${name}_${i}_${j}`; s.bone(n, null, f(i / nu, j / nv)); nodes.push(n); }
  const W = nu + (o.closed ? 0 : 1);
  (s.info.cloth ??= []).push({ name, nu: W, nv: nv + 1, closed: !!o.closed, first: s.bi[nodes[0]], pin: Array.from({ length: W }, (_, i) => o.pin(i / nu)), stiff: o.stiff ?? 0.9, out: o.out ?? 0, drag: o.drag ?? 1, cols: o.cols });
  s.sheet(o.su ?? nu * 5, o.sv ?? nv * 5, f, (u, w) => {
    const a = clamp(u) * nu, b = clamp(w) * nv, i = Math.min(nu - 1, Math.floor(a)), j = Math.min(nv - 1, Math.floor(b)), x = a - i, y = b - j, N = (p, q) => `c_${name}_${o.closed ? p % nu : p}_${q}`;
    return [[N(i, j), (1 - x) * (1 - y)], [N(i + 1, j), x * (1 - y)], [N(i, j + 1), (1 - x) * y], [N(i + 1, j + 1), x * y]];
  }, m, { paint: o.paint, thick: o.thick ?? 0.005 });
}
// wrinkles around bent joints and pulled cloth
export const folds = (amp, list, k = 1) => (x, y, z) => {
  let a = 0; for (const [c, r, g] of list) { const d = Math.hypot(x - c[0], y - c[1], z - c[2]); if (d < r) { const w = 1 - d / r; a = Math.max(a, w * w * (3 - 2 * w) * g); } }
  const n = noise3(x * 9 / k, y * 26 / k, z * 9 / k), m = noise3(x * 21 / k + 9, y * 50 / k, z * 21 / k); return amp * (0.35 + a) * ((1 - Math.abs(n * 2 - 1)) * -1.3 + 0.6 + (m - 0.5) * 0.4);
};
