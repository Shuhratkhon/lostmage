// One hand, read from every camera picture. It looks at the SHAPE of the hand, never at how fast it moves,
// because fast hands are blurry for a webcam.
//   raise a fist          : fire lights and grows
//   open the fist         : the fire flies (short hold = fireball, long hold = fire-bomb)
//   raise a straight hand : beam, at once
//   finger snap           : sparks (tracking.js also makes sparks when both fists open together)
// Finger bends come from MediaPipe's 3D points (metres), so a shape reads the same from every side.
const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }), dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }), norm = v => { const l = Math.hypot(v.x, v.y, v.z) || 1; return { x: v.x / l, y: v.y / l, z: v.z / l }; }, ang = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(norm(a), norm(b))))) * 57.2958;
const mirror = v => ({ x: -v.x, y: v.y, z: v.z }), FINGERS = [[5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
const SHAPES = ['none', 'fist', 'open', 'straight']; // same order as in learn.js
export const BOMB = 0.9; // seconds of fist until the fireball becomes a fire-bomb

export class SpellHand {
  constructor(key, watch = null) { Object.assign(this, { key, watch, ruleN: 0, bends: [], x: null, hist: [], rev: [], vx: 0, vy: 0, lastVx: 0, lastVy: 0, speed: 0, size: 0, age: 0, lastT: 0, shape: 'none', fistN: 0, openN: 0, halfT: 0, straightT: 0, offT: 0, charge: 0, lit: false, beam: false, raised: true, shake: 0, power: 1, thrownT: -9, relaxed: true, fistT: -9, pinch: null, palm: null, dir: null, side: 0 }); }
  get fist() { return this.fistN >= 2; }
  get ready() { return this.age >= 0.06; }
  // p: 21 screen points, w: 21 world points, label: MediaPipe left/right, now: time the picture was taken
  update(p, w, label, now, events) {
    const dt = this.lastT ? Math.min(0.15, Math.max(0.001, now - this.lastT)) : 0.03; this.lastT = now; this.age += dt;
    // ---- where it is, how big, how fast ----
    let pxm = 0; for (const [a, b] of [[0, 5], [0, 17], [5, 17], [0, 9]]) pxm = Math.max(pxm, d2(p[a], p[b]) / Math.max(d3(w[a], w[b]), 0.005)); const size = Math.max(10, pxm * 0.09), palm = { x: 0, y: 0 }; for (const i of [0, 5, 9, 13, 17]) { palm.x += p[i].x / 5; palm.y += p[i].y / 5; }
    if (!this.palm) { this.palm = palm; this.size = size; } else { this.palm.x += (palm.x - this.palm.x) * 0.8; this.palm.y += (palm.y - this.palm.y) * 0.8; this.size += (size - this.size) * 0.5; }
    const H = this.hist; H.push({ t: now, x: this.palm.x, y: this.palm.y }); while (now - H[0].t > 0.22) H.shift(); const h0 = H[Math.max(0, H.length - 3)], span = Math.max(0.016, now - h0.t); this.vx = (this.palm.x - h0.x) / span; this.vy = (this.palm.y - h0.y) / span; this.speed = Math.hypot(this.vx, this.vy); let moved = 0; for (const h of H) moved = Math.max(moved, Math.hypot(this.palm.x - h.x, this.palm.y - h.y)); const steady = moved < this.size * 0.9;
    // ---- shape: fist, straight, open or something between ----
    const knuckle = FINGERS.map(([m, q]) => ang(sub(w[m], w[0]), sub(w[q], w[m]))), bend = FINGERS.map(([m, q, d, t]) => ang(sub(w[q], w[m]), sub(w[d], w[q])) + ang(sub(w[d], w[q]), sub(w[t], w[d]))), flex = bend.map((b, i) => b + knuckle[i]), avg = flex.reduce((a, b) => a + b, 0) / 4, curled = flex.filter(f => f > 135).length, long = Math.max(d3(w[0], w[9]), 0.02), tip = FINGERS.reduce((s, [, , , t]) => s + d3(w[t], w[0]), 0) / 4 / long, folded = FINGERS.filter(([, q, , t]) => d3(w[t], w[0]) < d3(w[q], w[0])).length, thumb = ang(sub(w[2], w[1]), sub(w[3], w[2])) + ang(sub(w[3], w[2]), sub(w[4], w[3]));
    const mean = a => (a[0] + a[1] + a[2] + a[3]) / 4, straight = mean(bend) < (this.beam ? 62 : 45) && Math.max(...bend) < (this.beam ? 95 : 72) && mean(knuckle) < (this.beam ? 65 : 52); this.avg = avg;
    // a blurry or dim picture shows a fist only half closed (bend 100-140), but its fingertips are still near the wrist, unlike a raised open hand. Such a soft fist has to stay a moment
    const half = !straight && avg > 100 && tip < 1.38, clear = curled >= 3 && avg > 145 || folded >= 3 && avg > 118, calm = half && !clear && !this.lit && this.watch?.loose(this.x); this.softT = half && !calm && this.raised && steady ? (this.softT ?? 0) + dt : 0; this.soft = !clear && half;
    const rule = clear || this.ruleN && (curled >= 3 && avg > 128 || half && !calm) || this.softT > 0.2 ? 'fist' : straight && thumb < 95 ? 'straight' : avg < 112 && curled === 0 && !half ? 'open' : 'none'; this.ruleN = rule === 'fist' ? this.ruleN + 1 : 0;
    // ---- the learning AI (learn.js) sees the same hand. It may know the shape earlier, or know YOUR fist when the rule is not sure ----
    let s = rule, quick = false; if (this.watch) { const B = this.bends, pl = Math.max(d3(w[0], w[9]), 0.02); B.push([now, avg]); while (now - B[0][0] > 0.22) B.shift(); const ago = q => B.find(b => now - b[0] <= q)[1], lo = Math.min(...B.map(b => b[1])), hi = Math.max(...B.map(b => b[1]));
      this.x = [...flex.map(f => f / 130 - 1), ...knuckle.map(k => k / 60 - 0.5), thumb / 80 - 0.7, ...FINGERS.map(([, , , t]) => d3(w[t], w[0]) / pl - 1.4), d3(w[4], w[9]) / pl - 0.7, (avg - ago(0.08)) / 50, (avg - ago(0.2)) / 90, avg / 90 - 1].map(q => Math.max(-3, Math.min(3, q))); this.rule = SHAPES.indexOf(rule); this.fresh = true;
      const act = this.watch.step(this.x, this.rule, now, { rise: avg - lo, fall: hi - avg }, this.learn); if (act !== null && act !== this.rule) { s = SHAPES[act]; quick = true; } else quick = this.watch.agree; } this.shape = s;
    if (s === 'fist') { this.fistN += quick ? 2 : 1; this.fistT = now; this.openN = 0; } else { this.fistN = 0; this.openN = s === 'none' ? 0 : this.openN + (quick ? 2 : 1); }
    // ---- where a beam goes: the palm or the fingers, whichever points more at the screen ----
    const n = norm(cross(sub(w[5], w[0]), sub(w[17], w[0]))); if (avg > 60) { let e = 0; FINGERS.forEach(([m, , , t], i) => { e += dot(sub(w[t], w[m]), n) * Math.min(1, flex[i] / 120); }); this.side = Math.max(-1, Math.min(1, this.side * 0.96 + Math.sign(e) * 0.08)); }
    const sg = Math.abs(this.side) > 0.2 ? Math.sign(this.side) : label === 'Right' ? 1 : -1, face = mirror({ x: n.x * sg, y: n.y * sg, z: n.z * sg }), tips = mirror(norm(sub(w[12], w[0]))), to = face.z < tips.z ? face : tips; this.dir = this.dir ? norm({ x: this.dir.x * 0.5 + to.x * 0.5, y: this.dir.y * 0.5 + to.y * 0.5, z: this.dir.z * 0.5 + to.z * 0.5 }) : to;
    // ---- shaking the hand makes the beam stronger ----
    if (this.speed > 3 * this.size) { if (this.vx * this.lastVx + this.vy * this.lastVy < 0) this.rev.push(now); this.lastVx = this.vx; this.lastVy = this.vy; } this.rev = this.rev.filter(t => now - t < 0.8); this.shake = Math.max(Math.min(1, this.rev.length / 4), this.shake - dt * 0.7); this.power = 1 + this.shake * 1.5;
    // ---- fire: a raised, steady fist lights it; it keeps growing while the fist is closed ----
    if (this.fist) { this.beam = false; this.halfT = 0; if (this.lit) { this.charge += dt; this.lowT = this.raised ? 0 : (this.lowT ?? 0) + dt; if (this.lowT > 0.35) { this.lit = false; this.charge = 0; } /* hand down: the fire goes out */ } else if (this.raised && steady) { this.lit = true; this.charge = 0.03; } }
    else if (this.lit && !this.beam) {
      // two pictures of an open hand, or one that is clearly wide open
      if (this.openN >= 2 || (this.openN === 1 && avg < 75)) { if (this.charge >= 0.05) { const bomb = this.charge >= BOMB; events.push({ type: bomb ? 'bomb' : 'fireball', dir: null, power: bomb ? Math.min(1.7, 1 + (this.charge - BOMB) * 0.45) : 1 + this.charge * 0.35 }); this.thrownT = now; } this.lit = false; this.charge = 0; this.relaxed = false; this.straightT = 0; }
      else if (s === 'none' && (this.halfT += dt) > 0.6) { this.lit = false; this.charge = 0; }
    }
    // ---- beam: a raised straight hand, no fist needed first ----
    if (s === 'straight') { this.offT = 0; if (steady && this.raised) this.straightT += dt; else if (!this.beam) this.straightT = 0; if (!this.lit && !this.beam && this.straightT >= 0.1 && (this.relaxed || now - this.thrownT > 1)) this.beam = this.lit = true; }
    else { this.offT += dt; if (this.offT > 0.12) { if (this.beam) this.beam = this.lit = false; this.straightT = 0; if (now - this.thrownT > 0.4) this.relaxed = true; /* the hand that just threw is still opening: no beam yet */ } }
    if (this.beam && !this.raised) this.beam = this.lit = false;
    // ---- snap: the thumb touches a fingertip, then they fly apart ----
    if (s !== 'fist' && !this.lit && now - this.fistT > 0.45) { FINGERS.forEach(([, , , t], i) => { if (flex[i] < 130 && d3(w[4], w[t]) < 0.022) this.pinch = { t, time: now }; }); if (this.pinch && now - this.pinch.time > 0.2) this.pinch = null; else if (this.pinch && d3(w[4], w[this.pinch.t]) > 0.06) { events.push({ type: 'snap', dir: null, power: 1 }); this.pinch = null; } } else this.pinch = null;
  }
}
