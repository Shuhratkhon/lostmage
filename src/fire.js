// Fire drawing. Two kinds of particles:
//  - flat (screen) particles: flames on hands, trails, sparks, smoke
//  - 3D particles: beams and flying fireballs, projected with perspective so they
//    can come straight at the camera or fly away into the room.
// Additive blending ('lighter') makes overlapping flame glow white-hot.

const rnd = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, t) => a + (b - a) * t;

function sprite(r, g, b, soft = 0.35) {
  const s = 64, c = document.createElement('canvas');
  c.width = c.height = s;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  gr.addColorStop(0, `rgba(${r},${g},${b},1)`);
  gr.addColorStop(soft, `rgba(${r},${g},${b},0.55)`);
  gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = gr; x.fillRect(0, 0, s, s);
  return c;
}
// colour ramp over a flame particle's life: white core -> yellow -> orange -> deep red
const STOPS = [[255, 252, 240], [255, 226, 130], [255, 170, 50], [255, 105, 20], [220, 55, 8], [140, 25, 5]];
const RAMP = [];
for (let i = 0; i < 12; i++) {
  const t = i / 11 * (STOPS.length - 1), k = Math.min(STOPS.length - 2, t | 0), f = t - k;
  RAMP.push(sprite(...STOPS[k].map((v, j) => Math.round(lerp(v, STOPS[k + 1][j], f)))));
}
const S = { smoke: sprite(70, 62, 60, 0.5), spark: sprite(255, 235, 170, 0.2), glow: sprite(255, 120, 30, 0.2) };
const MAX_P = 4000;

function compact(arr, keep) { let j = 0; for (let i = 0; i < arr.length; i++) if (keep(arr[i])) arr[j++] = arr[i]; arr.length = j; }

// simple pinhole camera: screen centre, focal length in pixels
export const cam = {
  W: 1, H: 1, f: 1,
  set(W, H) { this.W = W; this.H = H; this.f = Math.max(W, H) * 0.9; },
  depth(sizePx) { return this.f * (0.16 * this.H) / Math.max(sizePx, 1); }, // hand size -> distance
  world(sx, sy, z) { return { x: (sx - this.W / 2) * z / this.f, y: (sy - this.H / 2) * z / this.f, z }; },
  project(p) { const k = this.f / p.z; return { x: this.W / 2 + p.x * k, y: this.H / 2 + p.y * k, k }; },
};
const NEAR = () => cam.f * 0.12;

export class Fx {
  constructor() { this.ps = []; this.p3 = []; this.smoke = []; this.sparks = []; this.proj = []; this.beams = []; this.glows = []; this.shake = 0; }
  get count() { return this.ps.length + this.p3.length + this.smoke.length + this.sparks.length; }

  // a flame of height ~ size*2 rising from (x,y), always up the screen, thin tongues
  flame(x, y, size, power, rate, dt) {
    const sp = Math.sqrt(power);
    let n = rate * dt * power; n = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
    for (let i = 0; i < n && this.ps.length < MAX_P; i++) {
      const ox = rnd(-0.2, 0.2) * size;
      this.ps.push({
        x: x + ox, y: y + rnd(-0.06, 0.06) * size, ax: x + ox * 0.3,
        vx: rnd(-0.2, 0.2) * size, vy: -size * rnd(1.4, 2.4) * sp,
        life: 0, max: rnd(0.3, 0.65), r: size * rnd(0.08, 0.17) * sp,
        buoy: -size * 3.2 * sp, pull: 5, wob: size * 2.5, seed: Math.random() * 6.3,
      });
    }
    // embers: tiny bright dots that drift up and wiggle
    if (Math.random() < dt * 7 * power) this.sparks.push({ x: x + rnd(-0.2, 0.2) * size, y: y - size * 0.3, vx: rnd(-0.5, 0.5) * size, vy: -size * rnd(1.5, 3), life: 0, max: rnd(0.7, 1.5), r: Math.min(4, size * rnd(0.015, 0.03)), g: -size * 0.5, drag: 1.2, seed: Math.random() * 10, wig: size * 4 });
    if (Math.random() < dt * 5 * sp) this.smoke.push({ x, y: y - size * 2 * sp, vx: rnd(-0.2, 0.2) * size, vy: -size * 1.1, life: 0, max: rnd(1.2, 1.8), r: size * 0.25 * sp, grow: size * 0.8 });
  }

  glow(x, y, r, a) { this.glows.push({ x, y, r, a }); }

  sparkBurst(x, y, size, n, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = size * rnd(o.vmin ?? 1, o.vmax ?? 4);
      this.sparks.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: rnd(o.lmin ?? 0.5, o.lmax ?? 1.1),
        r: Math.min(5, size * rnd(0.02, 0.05)), g: o.g ?? size * 4, drag: o.drag ?? 1.5, seed: Math.random() * 10, wig: o.wig ?? 20,
      });
    }
  }

  // snap: sparks that hang in the air for ~3-3.5 s
  snap(x, y, size, power) {
    this.sparkBurst(x, y, size, Math.round(45 * Math.sqrt(power)), { vmin: 0.4, vmax: 2.2 * Math.sqrt(power), lmin: 3, lmax: 3.5, g: -size * 0.12, drag: 3, wig: size * 0.6 });
    this.flame(x, y, size * 0.3, power, 900, 0.05);
  }

  explode(x, y, size, power = 1) {
    const sp = Math.sqrt(power);
    for (let i = 0; i < 140 * sp && this.ps.length < MAX_P; i++) {
      const a = Math.random() * Math.PI * 2, v = size * rnd(1, 4.5) * sp;
      this.ps.push({ x, y, ax: x, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: rnd(0.35, 0.8), r: size * rnd(0.12, 0.28) * sp, buoy: -size * 1.5, pull: 0, wob: size, seed: Math.random() * 6.3 });
    }
    this.sparkBurst(x, y, size, Math.round(70 * sp), { vmin: 2, vmax: 7 * sp });
    for (let i = 0; i < 6; i++) this.smoke.push({ x: x + rnd(-1, 1) * size * 0.6, y: y + rnd(-1, 1) * size * 0.6, vx: rnd(-0.5, 0.5) * size, vy: -size * 0.8, life: 0, max: rnd(1.2, 2), r: size * 0.5, grow: size * 1.4 });
    this.shake = Math.min(1, this.shake + 0.3 * sp);
  }

  // e: event with screen pos/velocity, hand size and sizeRate (growth = moving at camera)
  launch(e, kind) {
    const z = cam.depth(e.size), P = cam.world(e.x, e.y, z), s = z / cam.f;
    let v = { x: e.vx * s, y: e.vy * s, z: -e.sizeRate * z * 1.2 };
    let sp = Math.hypot(v.x, v.y, v.z) || 1;
    // aim = hand motion mixed with where the hand points (knuckles / palm) in 3D
    if (e.dir) {
      const m = { x: v.x / sp + e.dir.x, y: v.y / sp + e.dir.y, z: v.z / sp + e.dir.z }, l = Math.hypot(m.x, m.y, m.z) || 1;
      v = { x: m.x / l * sp, y: m.y / l * sp, z: m.z / l * sp };
    }
    const min = e.size * 12 * s, k = Math.max(1.3, min / sp);
    v = { x: v.x * k, y: v.y * k, z: v.z * k };
    this.proj.push({ ...P, v, rw: e.size * s * (kind === 'ball' ? 0.45 : 0.35) * Math.sqrt(e.power), power: e.power, kind, age: 0, z0: z });
  }

  // beam from 3D point P along 3D unit dir d. w = width in world units
  beam(P, d, w, power, dt) {
    w *= rnd(0.9, 1.1);
    const L = P.z * 6, b = { P, d, w, L };
    this.beams.push(b);
    const n = Math.round(320 * dt * Math.sqrt(power));
    for (let i = 0; i < n; i++) {
      const t = Math.random() ** 1.5 * L, s = rnd(0.6, 1.1) * P.z * 1.8, j = w * 0.35;
      this.p3.push({ x: P.x + d.x * t + rnd(-j, j), y: P.y + d.y * t + rnd(-j, j), z: P.z + d.z * t + rnd(-j, j), vx: d.x * s, vy: d.y * s, vz: d.z * s, life: 0, max: rnd(0.12, 0.28), r: w * rnd(0.35, 0.7) });
    }
    return b;
  }

  update(dt) {
    for (const p of this.proj) {
      p.age += dt;
      if (p.kind === 'bomb') p.v.y += p.z0 * 0.9 * dt;
      p.x += p.v.x * dt; p.y += p.v.y * dt; p.z += p.v.z * dt;
      const q = cam.project(p), m = 0.15;
      const off = q.x < -cam.W * m || q.x > cam.W * (1 + m) || q.y < -cam.H * m || q.y > cam.H * (1 + m);
      if (p.z < NEAR() * 1.6 || p.z > p.z0 * 5 || off || p.age > 1.8) p.dead = true;
      const rs = p.rw * q.k;
      this.flame(q.x, q.y, rs * 1.2, p.power, 360, dt);
      this.glow(q.x, q.y, rs * 3, 0.35);
      if (p.dead) {
        const x = Math.min(cam.W, Math.max(0, q.x)), y = Math.min(cam.H, Math.max(0, q.y));
        this.explode(x, y, Math.min(cam.H * 0.4, rs * (p.kind === 'bomb' ? 2.2 : 1.8)), p.power);
        if (p.z < NEAR() * 1.6) this.shake = 1; // hit the camera
      }
    }
    compact(this.proj, p => !p.dead);

    for (const p of this.ps) {
      p.life += dt;
      p.vx += (p.ax - p.x) * p.pull * dt + Math.sin(p.life * 14 + p.seed) * p.wob * dt;
      p.vx *= 1 - 1.5 * dt;
      p.vy += p.buoy * dt; p.vy *= 1 - 1.0 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    compact(this.ps, p => p.life < p.max);
    for (const p of this.p3) { p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; }
    compact(this.p3, p => p.life < p.max && p.z > NEAR());
    for (const s of this.smoke) { s.life += dt; s.x += s.vx * dt; s.y += s.vy * dt; }
    compact(this.smoke, s => s.life < s.max);
    for (const s of this.sparks) {
      s.life += dt; s.vx *= 1 - s.drag * dt; s.vy *= 1 - s.drag * dt; s.vy += s.g * dt;
      s.vx += Math.sin(s.life * 9 + s.seed) * s.wig * dt; s.x += s.vx * dt; s.y += s.vy * dt;
    }
    compact(this.sparks, s => s.life < s.max);
    this.shake = Math.max(0, this.shake - dt * 2.5);
  }

  draw(ctx, ox = 0, oy = 0) {
    ctx.globalCompositeOperation = 'source-over';
    for (const s of this.smoke) {
      const t = s.life / s.max, r = s.r + s.grow * t;
      ctx.globalAlpha = 0.13 * Math.sin(Math.PI * t);
      ctx.drawImage(S.smoke, s.x - r, s.y - r, r * 2, r * 2);
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const g of this.glows) {
      ctx.globalAlpha = g.a;
      ctx.drawImage(S.glow, g.x - g.r, g.y - g.r, g.r * 2, g.r * 2);
    }
    for (const b of this.beams) this.drawBeam(ctx, b);

    // flame tongues: stretched along their motion
    for (const p of this.ps) {
      const t = p.life / p.max, r = p.r * (1 - t * 0.55);
      const sp = Math.hypot(p.vx, p.vy), e = 1 + Math.min(2.2, sp * 0.05 / Math.max(r, 1));
      const c = p.vy / (sp || 1), s = -p.vx / (sp || 1); // rotate sprite's y-axis onto velocity
      ctx.globalAlpha = (t < 0.12 ? t / 0.12 : 1 - t) * 0.42;
      ctx.setTransform(c, s, -s * e, c * e, p.x + ox, p.y + oy);
      ctx.drawImage(RAMP[Math.min(11, (t * 12) | 0)], -r, -r, r * 2, r * 2);
    }
    ctx.setTransform(1, 0, 0, 1, ox, oy);

    for (const p of this.p3) {
      const q = cam.project(p), t = p.life / p.max, r = Math.min(cam.H, p.r * q.k);
      ctx.globalAlpha = (1 - t) * 0.35;
      ctx.drawImage(RAMP[Math.min(11, 1 + (t * 10) | 0)], q.x - r, q.y - r, r * 2, r * 2);
    }
    for (const s of this.sparks) {
      const left = s.max - s.life, fade = Math.min(1, left / 0.6);
      ctx.globalAlpha = fade * (0.55 + 0.45 * Math.sin(s.life * 18 + s.seed));
      const r = s.r * 3;
      ctx.drawImage(S.spark, s.x - r, s.y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    this.glows.length = 0; this.beams.length = 0;
  }

  // beam as a tapered 3D tube: far end thin, near end wide (perspective)
  drawBeam(ctx, b) {
    const N = 28, pts = [];
    for (let i = 0; i <= N; i++) {
      const t = (i / N) ** 1.6 * b.L;
      const p = { x: b.P.x + b.d.x * t, y: b.P.y + b.d.y * t, z: b.P.z + b.d.z * t };
      if (p.z < NEAR()) break;
      const q = cam.project(p); q.w = Math.min(cam.H * 1.2, b.w * q.k); q.f = i / N;
      pts.push(q);
    }
    if (pts.length < 2) { const q = cam.project(b.P); this.glow(q.x, q.y, b.w * q.k * 3, 0.8); return; }
    ctx.lineCap = 'round';
    for (const [col, wk, a] of [['#ff3a00', 1.8, 0.22], ['#ff8c1a', 1.05, 0.45], ['#ffd58a', 0.55, 0.7], ['#fffdf2', 0.22, 0.95]]) {
      ctx.strokeStyle = col;
      for (let i = 0; i < pts.length - 1; i++) {
        const A = pts[i], B = pts[i + 1];
        ctx.globalAlpha = a * (1 - A.f * 0.7) * rnd(0.85, 1);
        ctx.lineWidth = (A.w + B.w) / 2 * wk;
        ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke();
      }
    }
    // flare where the beam leaves the hand and where it comes closest to us
    const first = pts[0], near = pts.reduce((m, q) => q.w > m.w ? q : m, pts[0]);
    ctx.globalAlpha = 0.6; ctx.drawImage(S.glow, first.x - first.w * 2, first.y - first.w * 2, first.w * 4, first.w * 4);
    if (near !== first) { ctx.globalAlpha = 0.5; ctx.drawImage(S.glow, near.x - near.w * 1.5, near.y - near.w * 1.5, near.w * 3, near.w * 3); }
  }
}
