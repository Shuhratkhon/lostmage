// Every living thing in the game: loads the sculpts, makes copies of them, and keeps their
// animation, cloth, wings and level of detail up to date.
import * as THREE from 'three';
import { sculpt, instance } from './art/surface.js';
import { bipedClips } from './art/rig.js';
import { loadReal, wear } from './art/real.js';
import { Cloth } from './art/cloth.js';
import { STYLES } from './art/styles.js';

export const V3 = THREE.Vector3;
export const clamp01 = x => Math.min(1, Math.max(0, x)), easeIn = x => x * x, easeOut = x => 1 - (1 - x) * (1 - x), smooth = x => { x = clamp01(x); return x * x * (3 - 2 * x); };
export const follow = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

// ---------- loading ----------
// [close-up detail, far-away detail]: bigger number = fewer triangles
const LEVEL = { mageMale: [1.15, 2.6], mageFemale: [1.15, 2.6], elf0: [1.5, 3.2], elf1: [1.5, 3.2], elf2: [1.5, 3.2], wizard: [1.3], goblin: [1.5, 3], fairy: [1.25, 2.4], dwarf: [1.5, 3.2], golem: [1.45, 3], orc: [1.6, 3.3], troll: [1.4, 2.8], vex: [1.2, 2.4], lumi: [1.2, 2.4], centaur: [1.35, 3], spear: [1.3], hydraBody: [1.3, 2.6], hydraNeck: [1.5, 3], dragon: [1.3, 2.8] };
const SCALE = { goblin: 1.12, fairy: 1.12, dwarf: 1.06, golem: 1.1, orc: 1.06, troll: 1.13, vex: 0.86, lumi: 0.86 };
const arts = new Map(), pending = new Map();
export function need(...names) {
  return Promise.all(names.map(n => {
    if (!pending.has(n)) pending.set(n, Promise.all([loadReal(n), ...LEVEL[n].map(q => sculpt(n + '@' + q))]).then(([real, hi, lo]) => { arts.set(n, { hi, lo, real, clips: hi.bones.some(b => b.name === 'UpperLegL') && !hi.bones.some(b => b.name === 'Tail0' && n === 'centaur') ? bipedClips(hi, STYLES[n]) : null }); }));
    return pending.get(n);
  }));
}
export const loaded = n => arts.has(n);

// ---------- creatures ----------
const living = new Set();
export function creature(name, o = {}) {
  const A = arts.get(name), I = instance(A.hi, { lo: A.lo, pad: o.pad, cull: o.cull, keepHair: o.keepHair, hairShadow: o.hairShadow }), g = new THREE.Group(), k = SCALE[name] ?? 1; if (A.real) wear(I, A.real, o);
  I.root.scale.setScalar(k); g.add(I.root); g.name = name;
  const u = g.userData; Object.assign(u, { I, kind: name, cur: null, t: Math.random() * 20, k });
  if (A.clips) { const mx = u.mixer = new THREE.AnimationMixer(I.root); u.actions = Object.fromEntries(Object.entries(A.clips).map(([n, c]) => [n, mx.clipAction(name.startsWith('mage') && SPLIT.has(n) ? half(A, n, false) : c)])); if (name.startsWith('mage')) { u.ups = []; for (const n of SPLIT) { const q = u.actions[n].up = mx.clipAction(half(A, n, true)); u.ups.push(q); } } u.v = { Walk: (A.clips.Walk.v ?? 1.5) * k, Run: (A.clips.Run.v ?? 5) * k }; }
  if (A.hi.info.cloth && !o.noCloth) u.cloth = new Cloth(I);
  if (name === 'fairy') u.extra = fairyWings(I);
  living.add(g); if (u.actions) play(g, 'Idle', 0);
  return g;
}
export function dispose(g) { living.delete(g); g.removeFromParent(); g.userData.I.mats.forEach(m => m.dispose()); g.userData.I.body.skeleton.dispose(); }

// start a move, blending from the current one. once = play to the end and hold
export function play(obj, name, fade = 0.22, once = false) {
  const u = obj.userData; if (u.pose) { u.pose(name, once); return; }
  const a = u.actions?.[name]; if (!a || (u.cur === a && !once)) return;
  const old = u.cur; a.reset(); a.timeScale = 1; a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat); a.clampWhenFinished = once; a.setEffectiveWeight(1); a.play(); if (a.up) { a.up.reset().play(); }
  // keep the feet in step when changing between walking and running
  if (old && /Walk|Run/.test(name) && /Walk|Run/.test(u.name)) { a.time = old.time / old.getClip().duration * a.getClip().duration; if (a.up) a.up.time = a.time; }
  if (old && old !== a) { if (fade > 0) { for (const q of [a, a.up]) q?.fadeIn(fade); for (const q of [old, old.up]) q?.fadeOut(fade); } else { old.stop(); old.up?.stop(); } }
  u.cur = a; u.name = name;
}
// mages: Idle, walk, run and jump are split at the waist, so arms can cast while legs keep moving
const SPLIT = new Set(['Idle', 'Walk', 'Run', 'Jump']), UPPER = /^(Spine|Torso|Neck|Head|Jaw|UpperArm|LowerArm|Fist|Finger|Thumb)/;
function half(A, n, up) { const h = (A.halves ??= {}), k = n + up; return h[k] ??= new THREE.AnimationClip(k, A.clips[n].duration, A.clips[n].tracks.filter(t => UPPER.test(t.name) === up)); }
export function castPose(obj, name, { speed = 1, from = 0, moving = false, loop = false } = {}) {
  const u = obj.userData; if (loop && u.overName === name && u.over) return;
  if (!moving && !loop) { play(obj, name, 0.09, true); u.cur.time = from; u.cur.timeScale = speed; return; }
  const A = arts.get(u.kind), a = u.mixer.clipAction(half(A, name, true)); if (u.overA && u.overA !== a) u.overA.stop(); a.reset(); a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce); a.clampWhenFinished = true; a.time = from; a.timeScale = speed; a.weight = u.ov ?? 0; a.play(); u.overA = a; u.over = true; u.overLoop = loop; u.overName = name;
}
export const castEnd = obj => { const u = obj.userData; if (u.overLoop) { u.over = false; u.overLoop = false; } };
// match the step rate to how fast the creature really moves, so feet never slide
export function pace(obj, speed) { const u = obj.userData, v = u.v?.[u.name]; if (v) { u.cur.timeScale = Math.sign(speed || 1) * Math.min(1.8, Math.max(0.35, Math.abs(speed) / v)); /* backwards: the walk plays in reverse */ if (u.cur.up) u.cur.up.timeScale = u.cur.timeScale; } }
export function flash(obj, k) { for (const m of obj.userData.I.mats) m.userData.u.uHit.value = k; obj.userData.hit = k; }

const _p = new V3();
export const detail = { near: 14, cloth: 22, anim: 70 };
export function animate(dt, eye) {
  for (const g of living) {
    if (!g.visible || !g.parent || g.userData.solo) continue;
    const u = g.userData, d = g.getWorldPosition(_p).distanceTo(eye);
    u.I.setFar?.(d > detail.near * Math.max(1, u.near ?? 1));
    // far creatures animate at half rate
    u.lag = (u.lag ?? 0) + dt; if (d > detail.anim && u.lag < 0.05) continue; const h = u.lag; u.lag = 0; u.t += h;
    if (u.ups) { u.ov = follow(u.ov ?? 0, u.over ? 1 : 0, 16, h); for (const q of u.ups) q.weight = 1 - u.ov; if (u.overA) { u.overA.weight = u.ov; if (u.over && !u.overLoop && u.overA.time > u.overA.getClip().duration * 0.86) u.over = false; if (!u.over && u.ov < 0.02) { u.overA.stop(); u.overA = null; } } } u.mixer?.update(h); u.extra?.(h, u); u.I.blink?.(h); u.tick?.(u.t, h);
    if (u.cloth) u.cloth.rolling = u.name === 'Roll' && u.cur && u.cur.time > 0.03 && u.cur.time < u.cur.getClip().duration * 0.8; if (u.cloth && d < detail.cloth) u.cloth.step(Math.min(h, 0.05)); else if (u.cloth) u.cloth.reset();
    if (u.hit > 0) flash(g, Math.max(0, u.hit - h * 3.2));
  }
}

// one creature that is drawn on its own (the wizard's portrait), always at full rate
export function animateOne(g, dt) { const u = g.userData; u.t += dt; u.mixer?.update(dt); u.I.blink?.(dt); }

function fairyWings(I) {
  const b = I.bones; let p = Math.random() * 6;
  return (h, u) => {
    const dead = u.name === 'Death', fast = u.name === 'Attack' ? 34 : u.name === 'Run' ? 30 : 22; p += h * (dead ? 6 : fast); u.w = follow(u.w ?? 1, dead ? 0.25 : 1, 3, h);
    for (const [S, x] of [['L', 1], ['R', -1]]) { b['w_A' + S].rotation.set(0.12 * Math.cos(p), x * (0.25 + Math.sin(p) * 0.72 * u.w), 0); b['w_B' + S].rotation.set(0.1 * Math.cos(p - 0.5), x * (0.2 + Math.sin(p - 0.55) * 0.55 * u.w), 0); b['w_ant' + S].rotation.set(0.12 * Math.sin(u.t * 2.3 + x), 0, x * 0.1 * Math.sin(u.t * 1.7)); }
  };
}

// ---------- who is who ----------
export const MALE = 'mageMale', FEMALE = 'mageFemale', ELVES = ['elf0', 'elf1', 'elf2'];
export const person = n => creature(n, { pad: 1.8, keepHair: n !== 'elf0' });
export const MOBS = Object.fromEntries(['goblin', 'fairy', 'dwarf', 'golem', 'orc', 'troll'].map(n => [n, () => creature(n)]));

// ---------- the two spirit-dragons: flying, looking round, spitting ----------
function pet(name, o) {
  const g = creature(name, { cull: false }), u = g.userData, b = u.I.bones, st = { name: 'Idle', t0: 0 }; let ph = Math.random() * 6, sm = { atk: 0, fast: 0, dead: 0, blink: 0 };
  u.pose = (n, once) => { if (st.name !== n || once) { st.name = n; st.t0 = u.t; } };
  u.extra = (h) => {
    const t = u.t, td = t - st.t0, S = Math.sin; if (st.name === 'Attack' && td > 0.75) st.name = 'Idle';
    sm.fast = follow(sm.fast, st.name === 'Walk' ? 1 : 0, 4, h); sm.dead = follow(sm.dead, st.name === 'Death' ? 1 : 0, 3, h);
    const want = st.name === 'Attack' ? (td < 0.2 ? -0.6 * smooth(td / 0.2) : S(clamp01((td - 0.2) / 0.5) * Math.PI)) : 0; sm.atk = follow(sm.atk, want, 18, h);
    ph += h * (o.beat + sm.fast * 5) * (1 - sm.dead * 0.6); const f = S(ph), lag = S(ph - 0.7), lag2 = S(ph - 1.3), A = o.amp * (1 - sm.dead * 0.5);
    // the body lifts as the wings press down
    b.Body.position.set(0, -S(ph - 1.2) * o.bob, sm.atk * 0.04); b.Body.rotation.set(0.12 + sm.fast * 0.35 - sm.atk * 0.12 + S(t * 1.1) * 0.04, S(t * 0.7) * 0.08, S(t * 0.9) * 0.06 + sm.dead * 0.6);
    b.Chest.rotation.set(-0.05 + f * 0.03, 0, 0);
    for (const [Q, x] of [['L', 1], ['R', -1]]) { b['Wing1' + Q].rotation.set(0.1 * Math.cos(ph), x * 0.12, x * (0.1 + f * A)); b['Wing2' + Q].rotation.set(0, x * (0.18 - lag * 0.18), x * lag * A * 0.55); b['Wing3' + Q].rotation.set(0, x * (0.12 - lag2 * 0.22), x * lag2 * A * 0.65);
      b['Arm' + Q].rotation.set(0.5 + S(t * 1.8 + x) * 0.12 - sm.atk * 0.5, 0, x * 0.1); b['Hand' + Q].rotation.set(-0.7, 0, 0); b['Leg' + Q].rotation.set(0.55 + S(t * 1.6 + x * 2) * 0.12 + sm.fast * 0.5, 0, x * 0.08); b['Shin' + Q].rotation.set(0.35, 0, 0); b['Paw' + Q].rotation.set(0.6, 0, 0); }
    const lx = S(t * 0.63) * 0.5 * (S(t * 0.21) > 0 ? 1 : 0.3), ly = S(t * 0.9 + 1) * 0.1;
    b.Neck1.rotation.set(0.1 + sm.atk * 0.45 - b.Body.rotation.x * 0.4, lx * 0.3, 0); b.Neck2.rotation.set(ly * 0.5 + sm.atk * 0.25, lx * 0.35, 0); b.Head.rotation.set(-0.12 - sm.atk * 0.55 + ly - b.Body.rotation.x * 0.5, lx * 0.4, S(t * 0.8) * o.tilt); b.Jaw.rotation.set(0.04 + Math.max(0, sm.atk) * 0.75 + Math.max(0, S(t * 0.37) - 0.93) * 4, 0, 0);
    for (let i = 0; i < 4; i++) b['Tail' + i].rotation.set(0.05 + S(ph * 0.5 - i * 0.6) * 0.1 - sm.fast * 0.08, S(t * 1.7 - i * 0.75) * (0.14 + i * 0.05), 0);
  };
  return g;
}
export const makeVex = () => pet('vex', { beat: 8.5, amp: 0.62, bob: 0.03, tilt: 0.06 });
export const makeLumi = () => pet('lumi', { beat: 11, amp: 0.7, bob: 0.024, tilt: 0.16 });
