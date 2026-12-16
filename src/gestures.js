// Reads one hand's 21 points (screen pixels) each camera frame and turns them into
// poses (open, fist, beam), motion (speed, shake) and one-shot events (throws, snaps).

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const norm = v => { const l = Math.hypot(v.x, v.y, v.z) || 1; return { x: v.x / l, y: v.y / l, z: v.z / l }; };
// [mcp, pip, dip, tip] for index, middle, ring, pinky
const FINGERS = [[5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];

export class Hand {
  constructor(key) {
    this.key = key;
    this.hist = [];     // recent palm positions {t,x,y}
    this.rev = [];      // times of fast direction changes (shake)
    this.lastVx = 0; this.lastVy = 0;
    this.vx = 0; this.vy = 0; this.speed = 0;
    this.size = 0; this.sizeRate = 0;
    this.charge = 0;    // fist hold-still time
    this.flame = 0;     // open-hand flame size 0..1 (regrows after a throw)
    this.cd = 0;        // throw cooldown
    this.shake = 0; this.feed = 0; this.power = 1;
    this.pinch = null;
    this.fist = false; this.open = false; this.beam = false;
    this.lastT = 0;
  }

  // p: 21 screen points; wl: 21 MediaPipe world points (metres, raw camera image axes)
  update(p, wl, now, events, flip = 1) {
    const dt = this.lastT ? Math.min(0.1, Math.max(0.001, now - this.lastT)) : 0.033;
    this.lastT = now;
    this.p = p;

    // palm centre and hand size
    const ids = [0, 5, 9, 13, 17];
    const palm = { x: 0, y: 0 };
    for (const i of ids) { palm.x += p[i].x / 5; palm.y += p[i].y / 5; }
    const size = Math.max(dist(p[0], p[9]), dist(p[5], p[17]) * 1.4, 10);
    if (!this.palm) { this.palm = palm; this.size = size; }
    else {
      this.palm.x += (palm.x - this.palm.x) * 0.65;
      this.palm.y += (palm.y - this.palm.y) * 0.65;
      const ns = this.size + (size - this.size) * 0.5;
      const rate = (ns - this.size) / (this.size * dt);
      this.sizeRate = this.sizeRate * 0.5 + rate * 0.5;
      this.size = ns;
    }

    // velocity over ~60 ms, displacement over ~150 ms
    this.hist.push({ t: now, x: this.palm.x, y: this.palm.y });
    while (this.hist.length && now - this.hist[0].t > 0.3) this.hist.shift();
    const back = (sec) => { for (let i = this.hist.length - 1; i >= 0; i--) if (now - this.hist[i].t >= sec) return this.hist[i]; return this.hist[0]; };
    const h1 = back(0.06), h2 = back(0.15);
    const span = Math.max(0.016, now - h1.t);
    this.vx = (this.palm.x - h1.x) / span;
    this.vy = (this.palm.y - h1.y) / span;
    this.speed = Math.hypot(this.vx, this.vy);
    const disp = Math.hypot(this.palm.x - h2.x, this.palm.y - h2.y);

    // pose
    let curled = 0; const straight = [];
    for (const [m, pp, dd, t] of FINGERS) {
      if (dist(p[0], p[t]) < dist(p[0], p[pp])) curled++;
      straight.push(dist(p[m], p[t]) / (dist(p[m], p[pp]) + dist(p[pp], p[dd]) + dist(p[dd], p[t])));
    }
    const minStraight = Math.min(...straight);
    this.fist = curled >= 3;
    this.open = !this.fist;
    this.beam = this.open && curled === 0 && (this.beam ? minStraight > 0.9 : minStraight > 0.955);
    // 3D palm direction (where the palm faces). Raw camera frames: MediaPipe's
    // "Left" label is the user's real right hand. x is flipped for the mirrored view.
    if (wl) {
      const a = sub(wl[5], wl[0]), b = sub(wl[17], wl[0]);
      const n = cross(a, b), sgn = (this.key === 'Left' ? 1 : -1) * flip;
      let d = norm({ x: -n.x * sgn, y: n.y * sgn, z: n.z * sgn });
      if (this.dir) d = norm({ x: this.dir.x * 0.4 + d.x * 0.6, y: this.dir.y * 0.4 + d.y * 0.6, z: this.dir.z * 0.4 + d.z * 0.6 });
      this.dir = d;
    }

    // shake: fast direction reversals
    if (this.speed > 3 * this.size) {
      if (this.vx * this.lastVx + this.vy * this.lastVy < 0) this.rev.push(now);
      this.lastVx = this.vx; this.lastVy = this.vy;
    }
    this.rev = this.rev.filter(t => now - t < 0.8);
    this.shake = Math.max(Math.min(1, this.rev.length / 4), this.shake - dt * 0.7);
    this.feed = Math.max(0, this.feed - dt * 0.5);
    this.power = 1 + this.shake * 1.5 + this.feed;

    // throws: fast AND travelled far (so shaking doesn't throw)
    this.cd = Math.max(0, this.cd - dt);
    this.flame = this.cd > 0 ? 0 : Math.min(1, this.flame + dt * 2.5);
    const fling = this.speed > 9 * this.size && disp > 1.3 * this.size;
    const towardCam = this.sizeRate > 2.2;
    const base = { x: this.palm.x, y: this.palm.y, vx: this.vx, vy: this.vy, sizeRate: Math.max(0, this.sizeRate), size: this.size, power: this.power, hand: this };
    if (this.fist) {
      if (this.speed < 2.5 * this.size) this.charge += dt;
      const punch = fling || towardCam;
      if (punch && this.charge >= 0.5 && this.cd <= 0) {
        events.push({ ...base, type: 'fireball' });
        this.cd = 0.6;
      }
      if (punch) this.charge = 0; // uncharged punch = shadow boxing, no throw
    } else {
      this.charge = 0;
      if (!this.beam && (fling || towardCam) && this.flame >= 1 && this.cd <= 0) {
        events.push({ ...base, type: 'bomb' });
        this.cd = 0.7;
      }
    }

    // snap: thumb touches a straight-ish fingertip, then they fly apart fast
    if (!this.fist) {
      for (const [m, , , t] of FINGERS) {
        const notCurled = dist(p[0], p[t]) > dist(p[0], p[m]) * 1.1;
        if (notCurled && dist(p[4], p[t]) < 0.25 * this.size) this.pinch = { t, time: now, x: (p[4].x + p[t].x) / 2, y: (p[4].y + p[t].y) / 2 };
      }
    }
    if (this.pinch) {
      if (now - this.pinch.time > 0.3) this.pinch = null;
      else if (dist(p[4], p[this.pinch.t]) > 0.6 * this.size) {
        events.push({ type: 'snap', x: this.pinch.x, y: this.pinch.y, size: this.size, power: this.power });
        this.pinch = null;
      }
    }
  }
}
