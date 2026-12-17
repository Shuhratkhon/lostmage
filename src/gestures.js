// Reads one hand each camera frame.
// Poses come from MediaPipe's 3D "world" points (metres), so a fist or a straight
// hand reads the same from the front, back or side. Screen points are only used
// for where things are drawn and for hand speed.
//
// Rules (made strict on purpose so effects don't pop up by accident):
//  - a hand must be seen for 0.3 s before it does anything
//  - each pose must be held a moment before it counts (fist 0.15 s, open 0.15 s, beam 0.3 s)
//  - fire LIGHTS by holding a fist 0.3 s; it stays lit through open hand / beam,
//    and goes out when the hand is lost or stays half-closed ("none") for 0.4 s

const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const norm = v => { const l = Math.hypot(v.x, v.y, v.z) || 1; return { x: v.x / l, y: v.y / l, z: v.z / l }; };
const ang = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(norm(a), norm(b))))) * 57.2958;
// camera-raw world vector -> our mirrored 3D (x flipped; y down; z away from camera)
const mirror = v => ({ x: -v.x, y: v.y, z: v.z });

// [mcp, pip, dip, tip] for index, middle, ring, pinky
const FINGERS = [[5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
const HOLD = { fist: 0.15, open: 0.15, beam: 0.3, none: 0.4 };

// total bend of a finger in degrees: ~0-30 straight, ~60-130 relaxed, 180+ fist
function flex(w, [m, p, d, t]) {
  return ang(sub(w[m], w[0]), sub(w[p], w[m])) + ang(sub(w[p], w[m]), sub(w[d], w[p])) + ang(sub(w[d], w[p]), sub(w[t], w[d]));
}

export class Hand {
  constructor(key) {
    this.key = key;
    this.hist = []; this.rev = [];
    this.lastVx = 0; this.lastVy = 0; this.vx = 0; this.vy = 0; this.speed = 0;
    this.size = 0; this.sizeRate = 0;
    this.age = 0;                         // seconds seen
    this.pose = 'none'; this.poseT = 0;   // stable pose and how long held
    this.cand = 'none'; this.candT = 0;   // pose waiting to become stable
    this.lit = false;
    this.charge = 0; this.flame = 0; this.cd = 0;
    this.shake = 0; this.feed = 0; this.power = 1;
    this.side = 0;                        // learned: +1/-1 which side of the hand is the palm
    this.pinch = null; this.lastT = 0;
    this.flex = [0, 0, 0, 0]; this.thumbFlex = 0;
  }

  get fist() { return this.pose === 'fist'; }
  get beam() { return this.pose === 'beam'; }
  get ready() { return this.age >= 0.3; }

  // p: 21 screen points, w: 21 world points (metres, raw camera axes), label: MediaPipe handedness
  update(p, w, label, now, events, flip = 1) {
    const dt = this.lastT ? Math.min(0.1, Math.max(0.001, now - this.lastT)) : 0.033;
    this.lastT = now; this.p = p; this.age += dt;

    // ---- size in pixels: pixels-per-metre from the least foreshortened bone ----
    let pxm = 0;
    for (const [a, b] of [[0, 5], [0, 17], [5, 17], [0, 9], [9, 13]]) pxm = Math.max(pxm, d2(p[a], p[b]) / Math.max(d3(w[a], w[b]), 0.005));
    const size = Math.max(10, pxm * 0.09); // ~ wrist to middle knuckle
    const palm = { x: 0, y: 0 };
    for (const i of [0, 5, 9, 13, 17]) { palm.x += p[i].x / 5; palm.y += p[i].y / 5; }
    if (!this.palm) { this.palm = palm; this.size = size; }
    else {
      this.palm.x += (palm.x - this.palm.x) * 0.65; this.palm.y += (palm.y - this.palm.y) * 0.65;
      const ns = this.size + (size - this.size) * 0.5;
      this.sizeRate = this.sizeRate * 0.5 + ((ns - this.size) / (this.size * dt)) * 0.5;
      this.size = ns;
    }

    // ---- motion ----
    this.hist.push({ t: now, x: this.palm.x, y: this.palm.y });
    while (this.hist.length && now - this.hist[0].t > 0.3) this.hist.shift();
    const back = s => { for (let i = this.hist.length - 1; i >= 0; i--) if (now - this.hist[i].t >= s) return this.hist[i]; return this.hist[0]; };
    const h1 = back(0.06), h2 = back(0.15), span = Math.max(0.016, now - h1.t);
    this.vx = (this.palm.x - h1.x) / span; this.vy = (this.palm.y - h1.y) / span;
    this.speed = Math.hypot(this.vx, this.vy);
    const disp = Math.hypot(this.palm.x - h2.x, this.palm.y - h2.y);

    // ---- pose from 3D finger bend ----
    this.flex = FINGERS.map(f => flex(w, f));
    this.thumbFlex = ang(sub(w[2], w[1]), sub(w[3], w[2])) + ang(sub(w[3], w[2]), sub(w[4], w[3]));
    const avg = this.flex.reduce((a, b) => a + b, 0) / 4;
    const curled = this.flex.filter(f => f > 150).length;
    // "straight" = middle and end joints nearly flat (knuckle angle varies a lot between people)
    this.bendPD = FINGERS.map(([m, p, d, t]) => ang(sub(w[p], w[m]), sub(w[d], w[p])) + ang(sub(w[d], w[p]), sub(w[t], w[d])));
    this.knuckle = FINGERS.map(([m, p]) => ang(sub(w[m], w[0]), sub(w[p], w[m])));
    const beamLimit = this.pose === 'beam' ? 70 : 50; // easier to keep than to start
    const straight = FINGERS.filter((_, i) => this.bendPD[i] < beamLimit && this.knuckle[i] < 55).length;
    let raw = 'none';
    if (curled >= 3 && avg > 150) raw = 'fist';
    else if (straight === 4 && this.thumbFlex < 90) raw = 'beam';
    else if (avg < 120 && curled === 0) raw = 'open';
    if (raw === this.cand) this.candT += dt; else { this.cand = raw; this.candT = 0; }
    if (this.cand !== this.pose && this.candT >= HOLD[this.cand]) { this.pose = this.cand; this.poseT = 0; }
    else this.poseT += dt;

    // ---- which side is the palm: curled fingertips always bend toward it ----
    const n = norm(cross(sub(w[5], w[0]), sub(w[17], w[0])));
    if (avg > 60) {
      let e = 0;
      FINGERS.forEach(([m, , , t], i) => { e += dot(sub(w[t], w[m]), n) * Math.min(1, this.flex[i] / 120); });
      this.side = Math.max(-1, Math.min(1, this.side * 0.96 + Math.sign(e) * 0.08));
    }
    const sgn = (Math.abs(this.side) > 0.2 ? Math.sign(this.side) : (label === 'Right' ? 1 : -1)) * flip;
    let pd = mirror({ x: n.x * sgn, y: n.y * sgn, z: n.z * sgn });
    if (this.dir) pd = norm({ x: this.dir.x * 0.4 + pd.x * 0.6, y: this.dir.y * 0.4 + pd.y * 0.6, z: this.dir.z * 0.4 + pd.z * 0.6 });
    this.dir = pd;                                  // where the palm faces
    this.fwd = mirror(norm(sub(w[9], w[0])));        // where the knuckles point (punch direction)

    // ---- lit / out ----
    if (!this.ready) { this.lit = false; }
    else if (this.pose === 'fist' && this.poseT >= 0.3) this.lit = true;
    else if (this.pose === 'none') this.lit = false;

    // ---- shake = power ----
    if (this.speed > 3 * this.size) {
      if (this.vx * this.lastVx + this.vy * this.lastVy < 0) this.rev.push(now);
      this.lastVx = this.vx; this.lastVy = this.vy;
    }
    this.rev = this.rev.filter(t => now - t < 0.8);
    this.shake = Math.max(Math.min(1, this.rev.length / 4), this.shake - dt * 0.7);
    this.feed = Math.max(0, this.feed - dt * 0.5);
    this.power = 1 + this.shake * 1.5 + this.feed;

    // ---- throws ----
    this.cd = Math.max(0, this.cd - dt);
    this.flame = this.cd > 0 || !this.lit ? 0 : Math.min(1, this.flame + dt * 2.5);
    const fling = this.speed > 8 * this.size && disp > 1.2 * this.size; // far + fast: not a shake
    const towardCam = this.sizeRate > 1.8;
    const base = { x: this.palm.x, y: this.palm.y, vx: this.vx, vy: this.vy, sizeRate: Math.max(0, this.sizeRate), size: this.size, power: this.power };
    if (this.ready && this.fist && this.lit) {
      if (this.speed < 2.5 * this.size) this.charge += dt;
      const punch = fling || towardCam;
      if (punch && this.charge >= 0.5 && this.cd <= 0) { events.push({ ...base, type: 'fireball', dir: this.fwd }); this.cd = 0.6; }
      if (punch) this.charge = 0; // uncharged punch = shadow boxing
    } else {
      this.charge = 0;
      if (this.pose === 'open' && this.lit && (fling || towardCam) && this.flame >= 1 && this.cd <= 0) {
        events.push({ ...base, type: 'bomb', dir: this.dir }); this.cd = 0.7;
      }
    }

    // ---- snap (3D distances): thumb touches a fingertip, then they fly apart ----
    if (this.ready && !this.fist) {
      FINGERS.forEach(([, , , t], i) => {
        if (this.flex[i] < 130 && d3(w[4], w[t]) < 0.025) this.pinch = { t, time: now, x: (p[4].x + p[t].x) / 2, y: (p[4].y + p[t].y) / 2 };
      });
    }
    if (this.pinch) {
      if (now - this.pinch.time > 0.3) this.pinch = null;
      else if (d3(w[4], w[this.pinch.t]) > 0.06) {
        events.push({ type: 'snap', x: this.pinch.x, y: this.pinch.y, size: this.size, power: this.power });
        this.pinch = null;
      }
    }
  }
}
