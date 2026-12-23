// Developer helper: contact sheets of the running game (open index.html, then import('./game/check.js') in the console).
import * as THREE from 'three';
import { animate } from './models.js';
const G = window.__game, V = THREE.Vector3;
// list of [seconds to run, look-at point (or function), distance, yaw around it, height, before()]
export async function sheet(list, cols = 3, W = 1200, asp = 1.33) {
  document.getElementById('sheet')?.remove(); const c = document.createElement('canvas'), w = W / cols | 0, h = w / asp | 0; c.id = 'sheet'; c.width = W; c.height = h * Math.ceil(list.length / cols); c.style.cssText = 'position:fixed;left:0;top:0;z-index:99;max-width:100vw;max-height:100vh'; document.body.append(c); const g = c.getContext('2d'), cam = G.camera, el = G.renderer.domElement; const k0 = cam.aspect;
  for (let i = 0; i < list.length; i++) { const l = list[i], [sec, at] = l; l[5]?.(); if (sec) G.sim(sec, undefined, false); const dist = l[2], yaw = l[3], up = l[4]; if (l.game) G.placeCamera(0, true); else { const p = (typeof at === 'function' ? at() : at).clone(); cam.position.set(p.x + Math.sin(yaw) * dist, p.y + up, p.z + Math.cos(yaw) * dist); cam.lookAt(p); cam.fov = 45; } cam.updateProjectionMatrix(); cam.updateMatrixWorld(); animate(1e-4, cam.position); G.scene.updateMatrixWorld(); G.look.render(G.clock.elapsedTime); const sw = Math.min(el.width, el.height * asp); g.drawImage(el, (el.width - sw) / 2, 0, sw, el.height, (i % cols) * w, (i / cols | 0) * h, w, h); }
  cam.aspect = k0; cam.updateProjectionMatrix(); return list.length;
}
export const me = (up = 1) => () => G.player.pos.clone().add(new V(0, up, 0));
// put a mob of this kind in front of the mage
export function mob(kind, dist = 5) { const p = G.player, c = { x: p.pos.x + Math.sin(p.yaw) * dist, z: p.pos.z + Math.cos(p.yaw) * dist, kind, count: 1, mobs: [], active: true, clearedAt: 1e9 }; G.spawnCamp(c, G.clock.elapsedTime); c.mobs[0].obj.position.x = c.x; c.mobs[0].obj.position.z = c.z; return c.mobs[0]; }
export { V };
// every mob: running, attack wind-up, attack hit, falling, dead
export async function mobs(kinds) {
  const L = []; let m; const at = () => m.obj.position.clone().add(new V(0, m.st.h * 0.5, 0)), t = () => G.clock.elapsedTime, line = o => { const a = { 0: o.t, 1: at, 5: o.do, [Symbol.iterator]: function* () { yield o.t; yield at; } }; Object.defineProperty(a, 2, { get: () => m.st.h * 1.7 + 0.9 }); Object.defineProperty(a, 3, { get: () => m.obj.rotation.y + 0.8 }); Object.defineProperty(a, 4, { get: () => m.st.h * 0.2 }); L.push(a); };
  const until = f => { for (let i = 0; i < 300 && !f(); i++) G.sim(1 / 30, undefined, false); };
  for (const k of kinds) { const far = k === 'fairy' || k === 'troll';
    line({ t: 0.5, do: () => { [...G.mobs].forEach(q => { q.obj.removeFromParent(); G.mobs.splice(G.mobs.indexOf(q), 1); }); G.player.hp = 100; G.player.dead = false; m = mob(k, far ? 20 : 9); m.cdT = t() + 0.5; } });
    line({ t: 0, do: () => { until(() => m.attackAt); until(() => m.attackAt - t() < 0.2); } }); line({ t: 0, do: () => until(() => !m.attackAt) }); line({ t: 0.45, do: () => { G.player.hp = 100; G.sim(0.9, undefined, false); G.hurtMob(m, 999, t(), G.player.pos); } }); line({ t: 1.2 }); }
  return sheet(L, 5);
}
// a boss fight, frame by frame: stand at its arena and film it every `gap` seconds
export async function boss(i, { gap = 0.5, n = 16, d = 22, up = 5, game = false, hp = null, side = 0.9, cols = 4, god = true } = {}) {
  const b = G.enc.bosses[i], r = b.pos.clone(); const P = G.player; if (hp !== null) b.hp = b.maxHp * hp; const L = []; for (let k = 0; k < n; k++) { const a = { 0: gap, 1: () => { const q = b.model.obj.position.clone(); return q.lerp(P.pos, 0.35).add(new V(0, 3, 0)); }, 5: () => { if (god) P.hp = 100; }, [Symbol.iterator]: function* () { yield gap; yield a[1]; } }; Object.defineProperty(a, 2, { get: () => d }); Object.defineProperty(a, 3, { get: () => Math.atan2(P.pos.x - b.model.obj.position.x, P.pos.z - b.model.obj.position.z) + side }); a[4] = up; a.game = game; L.push(a); } return sheet(L, cols);
}
export function goto(i, dist) { const b = G.enc.bosses[i], P = G.player, q = b.home ?? b.pos, l = Math.hypot(q.x, q.z), k = 1 - dist / l; P.pos.set(q.x * k, 0, q.z * k); P.yaw = Math.atan2(q.x - P.pos.x, q.z - P.pos.z); G.sim(0.1, undefined, false); return [b.state, P.pos.toArray()]; }
// film the 3D mage as if by a webcam and run the real body detector on it (tests the camera controls without a camera)
export async function webcam(log = false) {
  const { Tracker } = await import('./tracking.js'), cv = document.createElement('canvas'), g = cv.getContext('2d'); cv.width = 640; cv.height = 480; Object.assign(cv, { videoWidth: 640, videoHeight: 480, readyState: 4, currentTime: 0, play: async () => {} }); if (!navigator.mediaDevices) Object.defineProperty(navigator, 'mediaDevices', { value: {}, configurable: true }); navigator.mediaDevices.getUserMedia = async () => null;
  const tr = new Tracker(cv), o = G.player.obj, P = G.player.pos, el = G.renderer.domElement, cam = G.camera, face = Math.atan2(0.52, 0.42), res = {}; await tr.start(); let ms = 5000;
  const film = (turn = 0, lean = 0, up = 0) => { G.fire.n = 0; G.fire.update(1e-3); o.position.set(P.x, P.y + up, P.z); o.rotation.set(0, face - turn, 0); o.rotateZ(lean); o.updateMatrixWorld(true); cam.position.set(P.x + Math.sin(face) * 1.7, P.y + 1.5, P.z + Math.cos(face) * 1.7); cam.lookAt(P.x, P.y + 1.42, P.z); cam.fov = 45; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); G.look.render(1); const w = Math.min(el.height * 4 / 3, el.width); g.drawImage(el, (el.width - w) / 2, 0, w, w * 0.75, 0, 0, 640, 480); cv.currentTime += 0.05; ms += 50; return tr.update(ms); };
  let c = 0, n = 0; for (; n < 120 && c < 1; n++) { film(); c = tr.calibrate(0.05); } res.calibrated = c >= 1 ? n + ' frames' : tr.calMsg; if (c < 1) return res;
  const go = (name, f, N = 60) => { let walk = 0, turn = 0, j = 0, r = 0, cast = 0, tr_ = []; for (let i = 0; i < N; i++) { const q = film(...f(i * 0.05)); if (i > 18) { walk += q.walk > 0; turn += q.turn; cast += q.info.casting; } j += q.jump; r += q.roll; if (log && i % 4 === 0) tr_.push([+(tr.body.yaw - tr.base.yaw).toFixed(1), +(tr.body.tilt - tr.base.tilt).toFixed(1)]); } res[name] = `turn ${(turn / (N - 19)).toFixed(2)} walk ${Math.round(walk / (N - 19) * 100)}% jump ${j} roll ${r} cast ${cast}` + (log ? ' ' + JSON.stringify(tr_) : ''); for (let i = 0; i < 30; i++) film(); };
  const k = t => Math.min(1, t * 3); go('still', () => []); go('turn right', t => [k(t) * 0.5]); go('turn left', t => [-k(t) * 0.5]); go('lean right', t => [0, k(t) * 0.2]); go('lean left', t => [0, -k(t) * 0.2]); go('rock', t => [0, 0.11 * Math.sin(t * 8.5)], 90); go('twist', t => [0.3 * Math.sin(t * 8.5)], 90); go('jump', t => [0, 0, t > 1 && t < 1.5 ? 0.17 * Math.sin((t - 1) / 0.5 * 3.14) : 0]); return res;
}
