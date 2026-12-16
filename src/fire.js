// Fire particles, smoke, sparks, flying fireballs and beams. Drawn on a 2D canvas
// with additive blending ('lighter') so overlapping flames glow white-hot.

function sprite(r, g, b) {
  const s = 64, c = document.createElement('canvas');
  c.width = c.height = s;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  gr.addColorStop(0, `rgba(${r},${g},${b},1)`);
  gr.addColorStop(0.35, `rgba(${r},${g},${b},0.6)`);
  gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = gr; x.fillRect(0, 0, s, s);
  return c;
}
const S = {
  white: sprite(255, 250, 225), yellow: sprite(255, 196, 70), orange: sprite(255, 115, 25),
  red: sprite(180, 35, 8), smoke: sprite(55, 50, 50), spark: sprite(255, 225, 150),
};
const RAMP = [S.white, S.yellow, S.orange, S.red];
const MAX_P = 3500;
const rnd = (a, b) => a + Math.random() * (b - a);

function compact(arr, keep) { let j = 0; for (let i = 0; i < arr.length; i++) if (keep(arr[i])) arr[j++] = arr[i]; arr.length = j; }

export class Fx {
  constructor() { this.ps = []; this.smoke = []; this.sparks = []; this.proj = []; this.beams = []; this.glows = []; this.shake = 0; }
  get count() { return this.ps.length + this.smoke.length + this.sparks.length; }

  // a flame rising from (x,y); always goes up the screen
  flame(x, y, size, power, rate, dt) {
    const sp = Math.sqrt(power);
    let n = rate * dt * power; n = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
    for (let i = 0; i < n && this.ps.length < MAX_P; i++) {
      const a = Math.random() * Math.PI * 2, rr = Math.random() * size * 0.3;
      this.ps.push({
        x: x + Math.cos(a) * rr, y: y + Math.sin(a) * rr * 0.4,
        vx: rnd(-0.3, 0.3) * size, vy: -size * rnd(0.8, 2) * sp,
        life: 0, max: rnd(0.45, 0.9), r: size * rnd(0.28, 0.52) * sp,
        buoy: -size * 2.2 * sp, turb: size * 6,
      });
    }
    if (Math.random() < dt * 10 * sp) this.smoke.push({ x, y: y - size * 1.6 * sp, vx: rnd(-0.2, 0.2) * size, vy: -size * 1.2, life: 0, max: rnd(1.4, 2), r: size * 0.4 * sp, grow: size * 0.9 });
  }

  glow(x, y, r, a) { this.glows.push({ x, y, r, a }); }

  sparkBurst(x, y, size, n, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = size * rnd(o.vmin ?? 1, o.vmax ?? 4);
      this.sparks.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: rnd(o.lmin ?? 0.5, o.lmax ?? 1.1),
        r: size * rnd(0.04, 0.1), g: o.g ?? size * 4, drag: o.drag ?? 1.5, seed: Math.random() * 10,
      });
    }
  }

  // snap: sparks that hang in the air for ~3-3.5 s
  snap(x, y, size, power) {
    this.sparkBurst(x, y, size, Math.round(35 * Math.sqrt(power)), { vmin: 0.5, vmax: 2.5 * Math.sqrt(power), lmin: 3, lmax: 3.5, g: -size * 0.15, drag: 3 });
    this.flame(x, y, size * 0.4, power, 600, 0.05);
  }

  explode(x, y, size, power = 1) {
    const sp = Math.sqrt(power);
    for (let i = 0; i < 90 * sp && this.ps.length < MAX_P; i++) {
      const a = Math.random() * Math.PI * 2, v = size * rnd(1.5, 5) * sp;
      this.ps.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: rnd(0.4, 0.9), r: size * rnd(0.3, 0.6) * sp, buoy: -size * 1.5, turb: size * 4 });
    }
    this.sparkBurst(x, y, size, Math.round(50 * sp), { vmin: 2, vmax: 7 * sp });
    for (let i = 0; i < 6; i++) this.smoke.push({ x: x + rnd(-1, 1) * size, y: y + rnd(-1, 1) * size, vx: rnd(-0.5, 0.5) * size, vy: -size * 0.8, life: 0, max: rnd(1.2, 2), r: size * 0.7, grow: size * 1.5 });
    this.shake = Math.min(1, this.shake + 0.35 * sp);
  }

  launch(e, kind) {
    let { vx, vy } = e; const sp = Math.hypot(vx, vy) || 1, min = e.size * 12;
    if (sp < min) { vx = vx / sp * min; vy = vy / sp * min; }
    this.proj.push({ x: e.x, y: e.y, vx: vx * 1.2, vy: vy * 1.2, r: e.size * (kind === 'ball' ? 0.75 : 0.55) * Math.sqrt(e.power), power: e.power, kind, toward: !!e.toward, age: 0, size: e.size });
  }

  // beam from (x,y) along (dx,dy) to the screen edge; returns the beam for hit tests
  beam(x, y, dx, dy, size, power, dt, W, H) {
    const len = Math.hypot(W, H), w = size * 0.42 * Math.sqrt(power) * rnd(0.9, 1.1);
    const b = { x, y, dx, dy, len, w };
    this.beams.push(b);
    const n = Math.round(260 * dt * Math.sqrt(power));
    for (let i = 0; i < n && this.ps.length < MAX_P; i++) {
      const d = Math.random() * len * 0.6, s = size * rnd(6, 10);
      this.ps.push({ x: x + dx * d + rnd(-0.5, 0.5) * w, y: y + dy * d + rnd(-0.5, 0.5) * w, vx: dx * s, vy: dy * s, life: 0, max: rnd(0.15, 0.3), r: w * rnd(0.6, 1.1), buoy: -size, turb: size * 3 });
    }
    this.flame(x, y, size * 0.8, power, 250, dt);
    return b;
  }

  update(dt, W, H) {
    // projectiles
    for (const p of this.proj) {
      p.age += dt;
      if (p.toward) { p.r *= 1 + 2.2 * dt; if (p.r > Math.min(W, H) * 0.3) p.dead = true; }
      else {
        if (p.kind === 'bomb') p.vy += p.size * 14 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        const m = p.r * 0.5;
        if (p.x < m || p.x > W - m || p.y < m || p.y > H - m || p.age > 1.6) {
          p.x = Math.min(W - m, Math.max(m, p.x)); p.y = Math.min(H - m, Math.max(m, p.y)); p.dead = true;
        }
      }
      this.flame(p.x, p.y, p.r * 0.9, p.power, 300, dt);
      this.glow(p.x, p.y, p.r * 2.5, 0.5);
      if (p.dead) this.explode(p.x, p.y, p.r * (p.kind === 'bomb' ? 1.5 : 1.2), p.power);
    }
    compact(this.proj, p => !p.dead);

    for (const p of this.ps) {
      p.life += dt;
      p.vx += (Math.random() - 0.5) * p.turb * dt; p.vx *= 1 - 2 * dt;
      p.vy += p.buoy * dt; p.vy *= 1 - 1.2 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    compact(this.ps, p => p.life < p.max);
    for (const s of this.smoke) { s.life += dt; s.x += s.vx * dt; s.y += s.vy * dt; }
    compact(this.smoke, s => s.life < s.max);
    for (const s of this.sparks) {
      s.life += dt; s.vx *= 1 - s.drag * dt; s.vy *= 1 - s.drag * dt; s.vy += s.g * dt;
      s.vx += (Math.random() - 0.5) * 20 * dt; s.x += s.vx * dt; s.y += s.vy * dt;
    }
    compact(this.sparks, s => s.life < s.max);
    this.shake = Math.max(0, this.shake - dt * 2.5);
  }

  draw(ctx) {
    ctx.globalCompositeOperation = 'source-over';
    for (const s of this.smoke) {
      const t = s.life / s.max, r = s.r + s.grow * t;
      ctx.globalAlpha = 0.22 * Math.sin(Math.PI * t);
      ctx.drawImage(S.smoke, s.x - r, s.y - r, r * 2, r * 2);
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const g of this.glows) {
      ctx.globalAlpha = g.a;
      ctx.drawImage(S.orange, g.x - g.r, g.y - g.r, g.r * 2, g.r * 2);
    }
    for (const b of this.beams) {
      const ex = b.x + b.dx * b.len, ey = b.y + b.dy * b.len;
      ctx.lineCap = 'round';
      for (const [col, wk, a] of [['#ff3c00', 2.2, 0.35], ['#ff8a1e', 1.3, 0.6], ['#ffd27a', 0.7, 0.8], ['#fffbe8', 0.3, 1]]) {
        ctx.globalAlpha = a; ctx.strokeStyle = col; ctx.lineWidth = b.w * wk;
        ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(ex, ey); ctx.stroke();
      }
    }
    for (const p of this.ps) {
      const t = p.life / p.max, r = p.r * (1 - t * 0.6);
      ctx.globalAlpha = (t < 0.1 ? t / 0.1 : 1 - t) * 0.5;
      ctx.drawImage(RAMP[Math.min(3, (t * 4) | 0)], p.x - r, p.y - r, r * 2, r * 2);
    }
    for (const s of this.sparks) {
      const left = s.max - s.life, fade = Math.min(1, left / 0.6);
      ctx.globalAlpha = fade * (0.6 + 0.4 * Math.sin(s.life * 18 + s.seed));
      const r = s.r * 3;
      ctx.drawImage(S.spark, s.x - r, s.y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    this.glows.length = 0; this.beams.length = 0;
  }
}
