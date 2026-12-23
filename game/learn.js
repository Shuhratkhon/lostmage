// The AI that learns how YOU move. It runs in the browser, needs no server, and keeps numbers only (never pictures).
//
// Teacher: the fixed rules in hand.js and tracking.js. They are safe but slow, because they wait until a move is clear.
// Pupil:   two small neural networks (hand shapes, body moves). They learn to say NOW what the rules say a moment later,
//          and they learn from the short lesson which shapes you mean when the rules are not sure.
// Trust:   the pupil first guesses silently. Every guess is checked against what really happened next. Only a move it
//          guesses right (9 of 10) may act early, and it loses that right again when it starts to be wrong.
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), r2 = x => Math.round(x * 100) / 100, r4 = x => Math.round(x * 1e4) / 1e4;

// one hidden layer, trained with momentum
export class Net {
  constructor(I, H, O, rnd = Math.random) { Object.assign(this, { I, H, O }); this.a = Float32Array.from({ length: (I + 1) * H }, () => (rnd() - 0.5) * 1.2 / Math.sqrt(I / 6)); this.b = Float32Array.from({ length: (H + 1) * O }, () => (rnd() - 0.5) * 0.6); this.va = new Float32Array(this.a.length); this.vb = new Float32Array(this.b.length); this.h = new Float32Array(H); }
  run(x) {
    const { I, H, O, a, b, h } = this, p = new Array(O); let top = -1e9, sum = 0;
    for (let j = 0; j < H; j++) { let s = a[j * (I + 1) + I]; for (let i = 0; i < I; i++) s += a[j * (I + 1) + i] * x[i]; h[j] = Math.tanh(s); }
    for (let k = 0; k < O; k++) { let s = b[k * (H + 1) + H]; for (let j = 0; j < H; j++) s += b[k * (H + 1) + j] * h[j]; p[k] = s; top = Math.max(top, s); }
    for (let k = 0; k < O; k++) sum += p[k] = Math.exp(p[k] - top); for (let k = 0; k < O; k++) p[k] /= sum; return p;
  }
  learn(x, c, rate) {
    const { I, H, O, a, b, va, vb, h } = this, p = this.run(x), back = new Float32Array(H);
    for (let k = 0; k < O; k++) { const e = p[k] - (k === c ? 0.97 : 0.03 / (O - 1)), q = k * (H + 1); for (let j = 0; j <= H; j++) { if (j < H) back[j] += e * b[q + j]; vb[q + j] = 0.9 * vb[q + j] - rate * (e * (j < H ? h[j] : 1) + 2e-4 * b[q + j]); } }
    for (let i = 0; i < b.length; i++) b[i] += vb[i];
    for (let j = 0; j < H; j++) { const e = back[j] * (1 - h[j] * h[j]), q = j * (I + 1); for (let i = 0; i <= I; i++) { va[q + i] = 0.9 * va[q + i] - rate * (e * (i < I ? x[i] : 1) + 2e-4 * a[q + i]); a[q + i] += va[q + i]; } }
  }
  get weights() { return [Array.from(this.a, r4), Array.from(this.b, r4)]; }
  set weights([a, b]) { this.a.set(a); this.b.set(b); this.va.fill(0); this.vb.fill(0); }
}

// One thing to learn (hand shapes or body moves): the network, the moments it remembers and how far each move can be trusted
const ROOM = 130, TAUGHT = 40, TEST = 24;
export class Skill {
  constructor(names, inputs, hidden) { this.names = names; this.inputs = inputs; this.hidden = hidden; this.clear(); }
  clear() { this.net = new Net(this.inputs, this.hidden, this.names.length); this.mem = this.names.map(() => ({ taught: [], seen: [], test: [], n: 0 })); this.trust = this.names.map(() => ({ right: 0, all: 0, n: 0, sooner: 0 })); this.knows = this.names.map(() => false); this.best = null; this.steps = 0; }
  // every 8th moment is kept apart, to test the network on something it never practised
  add(x, c, taught = false) {
    const m = this.mem[c]; m.n++; x = x.map(r2); if (m.n % 8 === 0) { if (m.test.length < TEST) m.test.push(x); else m.test[Math.random() * TEST | 0] = x; return; }
    const list = taught ? m.taught : m.seen, room = taught ? TAUGHT : ROOM; if (list.length < room) list.push(x); else list[Math.random() * room | 0] = x; // old moments fade out slowly, new ones come in
  }
  get ready() { return this.mem.filter(m => m.taught.length + m.seen.length >= 8).length >= 2; }
  train(n = 24) {
    if (!this.ready) return; const full = this.mem.map((m, c) => c).filter(c => this.mem[c].taught.length + this.mem[c].seen.length >= 4); // every move is practised equally often, also the rare ones
    const rate = 0.03 / (1 + this.steps / 40000) + 0.004; for (let i = 0; i < n; i++) { const c = full[Math.random() * full.length | 0], m = this.mem[c], k = Math.random() * (m.taught.length + m.seen.length) | 0; this.net.learn(k < m.taught.length ? m.taught[k] : m.seen[k - m.taught.length], c, rate); this.steps++; }
  }
  // share of right answers on the moments it never practised, each move counted equally
  score() { let s = 0, n = 0; this.mem.forEach((m, c) => { if (m.test.length < 3) return; n++; s += m.test.filter(x => this.top(this.net.run(x)) === c).length / m.test.length; }); return n > 1 ? s / n : 0; }
  top(p) { let k = 0; for (let i = 1; i < p.length; i++) if (p[i] > p[k]) k = i; return k; }
  // a network can also get worse: then the last good one comes back
  guard() { const s = this.score(); if (!s) return; if (!this.best || s >= this.best.s - 0.02) this.best = { s, w: this.net.weights }; else if (s < this.best.s - 0.1) { this.net.weights = this.best.w; this.best.s -= 0.03; } else this.best.s -= 0.002; }
  judge(c, ok, sooner = 0) { const q = this.trust[c]; q.right = q.right * 0.96 + (ok ? 1 : 0); q.all = q.all * 0.96 + 1; q.n++; if (ok) q.sooner += (sooner - q.sooner) * (q.n < 10 ? 0.3 : 0.08); }
  sure(c) { const q = this.trust[c]; return q.all >= 6.5 && q.right / q.all >= 0.9; }
  // how certain it must be: strict in the beginning, less strict the longer it has been right
  need(c) { const q = this.trust[c]; return this.sure(c) ? 0.93 - 0.13 * Math.min(1, q.n / 60) * clamp((q.right / q.all - 0.9) / 0.08, 0, 1) : 0.93; }
  get data() { return { w: this.net.weights, mem: this.mem, trust: this.trust, knows: this.knows, steps: this.steps }; }
  set data(d) { if (d?.mem?.length !== this.names.length || d.w?.[0].length !== this.net.a.length) return; this.net.weights = d.w; this.mem = d.mem; this.trust = d.trust; this.knows = d.knows; this.steps = d.steps; }
}

// Watches one hand (or the body) over time: labels what it saw a moment ago, makes guesses and checks them.
//   begun(c, e): does moment e already look like the first part of move c? (so nothing is learned from pictures where nothing moved yet)
export class Watch {
  constructor(skill, lag, limit, begun) { Object.assign(this, { skill, lag, limit, begun, log: [], hunch: null, rest: 0 }); }
  // is this hand just loose, the way you showed it in the lesson?
  loose(x) { const S = this.skill; if (!x || !S.knows[1]) return false; const p = S.net.run(x); return S.top(p) === 0 && p[0] > 0.75; }
  // x: what is seen now, rule: what the rules say now, e: extra numbers for begun(). Returns the move to act on, or null
  step(x, rule, now, e, learning) {
    const S = this.skill, log = this.log; if (log.length && now - log.at(-1).t > 0.35) { log.length = 0; this.hunch = null; } log.push({ t: now, x, rule, e });
    while (log.length > 1 && now - log[0].t > this.lag) { const q = log.shift(); if (!learning) continue; let c = q.rule; for (let i = 0; i + 1 < log.length; i++) if (log[i].rule !== q.rule && log[i + 1].rule === log[i].rule) { c = log[i].rule; if (c !== S.quiet) break; } if (c !== q.rule && !this.begun(c, q.e)) c = q.rule; if (c === S.quiet && q.mine) continue; /* the rules read nothing, but it looks like a shape you taught: do not unlearn it */ if (c === q.rule && c === this.same && ++this.many % 6) continue; /* long holds are all alike: a few are enough */ if (c !== this.same) { this.same = c; this.many = 0; } S.add(q.x, c); }
    this.agree = false; if (!S.ready || S.steps < 1500) return null; let h = this.hunch; const p = S.net.run(x), any = S.twins && (rule === 1 || h?.any); if (any) { p[2] += p[3]; p[3] = 0; } /* opening a fist: open or flat, both throw */ const c = S.top(p); log.at(-1).mine = S.knows.some((k, i) => k && p[i] > 0.4); this.agree = c === rule && p[c] > 0.9 && (S.knows[c] || S.sure(c)); // both say the same: no need to wait for a second picture
    if (h) {
      if (rule === S.quiet && S.knows[h.c]) h.from = rule; // on the way there the hand passes 'nothing special'
      if (rule === h.c || h.any && rule > 1) { S.judge(h.c, true, now - h.t); this.hunch = h = null; }
      else if (p[h.c] < 0.35 || rule !== h.from) { if (!h.mine) S.judge(h.c, false); this.hunch = h = null; this.rest = now + 0.3; }
      else if (now - h.t > this.limit) { if (S.knows[h.c] && h.from === S.quiet) h.mine = true; else { S.judge(h.c, false); this.hunch = h = null; this.rest = now + 0.5; } }
    }
    if (!h && c !== rule && c !== S.quiet && now > this.rest && (p[c] > S.need(c) && this.begun(c, e) || p[c] > 0.88 && S.knows[c] && rule === S.quiet)) this.hunch = h = { c, t: now, from: rule, act: S.sure(c), any };
    if (!h) return null; if (S.knows[h.c] && h.from === S.quiet && now - h.t > 0.06) return h.c; return h.act ? h.c : null;
  }
}

export const SHAPES = ['none', 'fist', 'open', 'straight'], MOVES = ['still', 'walk', 'jump', 'roll'], KEY = 'lostmage.mind.v1';
export class Mind {
  constructor(store = globalThis.localStorage) { this.store = store; this.hands = new Skill(SHAPES, 17, 16); this.hands.quiet = 0; this.hands.twins = true; /* 'nothing special' is no reason to act */ this.body = new Skill(MOVES, 17, 16); this.on = true; this.learning = false; this.reset(); try { this.load(JSON.parse(store?.getItem(KEY) ?? 'null')); } catch { /* damaged: start fresh */ } }
  reset() { this.hands.clear(); this.body.clear(); this.lean = 0; this.leans = 0; this.taught = false; this.told = []; this.time = 0; this.t = 0; this.saveT = 0; }
  load(d) { if (d?.v !== 1) return; this.hands.data = d.hands; this.body.data = d.body; Object.assign(this, { lean: d.lean, leans: d.leans, taught: d.taught, time: d.time, told: d.told ?? [] }); }
  save() { try { this.store?.setItem(KEY, JSON.stringify({ v: 1, hands: this.hands.data, body: this.body.data, lean: this.lean, leans: this.leans, taught: this.taught, told: this.told, time: Math.round(this.time) })); } catch { /* full or blocked: it still learns until you leave */ } }
  forget() { this.reset(); try { this.store?.removeItem(KEY); } catch { } }
  watchHand() { return new Watch(this.hands, 0.24, 0.35, (c, e) => (c === 1 ? e.rise > 14 : c === 0 ? true : e.fall > 14)); }
  watchBody() { return new Watch(this.body, 0.34, 0.6, (c, e) => (c === 1 ? e.swing > 0.12 && e.lift < 0.08 && e.drop < 0.12 && Math.abs(e.vy) < 0.8 && !e.air : c === 2 ? e.lift > 0.04 && e.vy > 0.2 : c === 3 ? e.drop > 0.08 && e.vn > 0.25 : e.swing < 0.5)); }
  // practise a little, many times: called every picture of the game, costs far less than a millisecond
  think(now) { if (!this.learning || now - this.t < 0.1) return; const dt = Math.min(0.5, now - this.t); this.t = now; this.time += dt; this.hands.train(20); this.body.train(20); if (now - this.saveT > 20) { this.saveT = now; this.hands.guard(); this.body.guard(); this.save(); } }
  // how far you usually lean: a full turn then fits your lean, not somebody else's
  leaned(deg) { this.leans++; this.lean += (deg - this.lean) * (this.leans < 6 ? 1 / this.leans : 0.12); }
  turnSpan(dead) { return this.on && this.leans >= 2 ? clamp(this.lean * 0.9 - dead, 4, 9) : 7.5; }
  // a move it can do early now, told once
  news() { const f = this.report.fast.find(q => !this.told.includes(q.name)); if (f) this.told.push(f.name); return f?.name; }
  // for the settings card: which moves it does early, and how much sooner on average (measured, in ms)
  get report() { const all = [[this.hands, [1, 'fist'], [2, 'open hand'], [3, 'flat hand']], [this.body, [1, 'walk'], [0, 'stop'], [2, 'jump'], [3, 'roll']]], fast = [], late = []; for (const [s, ...list] of all) for (const [c, name] of list) (s.sure(c) ? fast : late).push({ name, ms: Math.round(s.trust[c].sooner * 1000) }); const seen = [this.hands, this.body].reduce((n, s) => n + s.mem.reduce((a, m) => a + m.n, 0), 0); return { fast, late, known: [[1, 'your fist'], [3, 'your flat hand']].filter(q => this.hands.knows[q[0]]).map(q => q[1]), seen, level: fast.length, ms: fast.length ? Math.round(fast.reduce((a, f) => a + f.ms, 0) / fast.length) : 0 }; }
}

// ---- the lesson after the posture check: about 25 seconds ----
export const LESSON = [
  { say: 'Raise one hand, relaxed', sub: 'Fingers loose, near your shoulder', sec: 2.5, hand: 0 }, { say: 'Make a fist', sub: 'Hold it up', sec: 2.5, hand: 1 }, { say: 'Open your hand, flat', sub: 'Fingers straight, hold it up', sec: 2.5, hand: 3 },
  { say: 'Rest', sub: 'Hands down, sit still', sec: 2, body: 0 }, { say: 'Walk', sub: 'Swing both hands and shoulders up and down', sec: 4, body: 1 }, { say: 'Lean left', sub: 'As far as you like to turn', sec: 1.6, lean: -1 }, { say: 'Lean right', sub: 'As far as you like to turn', sec: 1.6, lean: 1 },
];
export class Lesson {
  constructor(mind) { this.mind = mind; this.i = 0; this.t = 0; this.wait = 0; this.got = LESSON.map(() => []); this.done = false; }
  get step() { return LESSON[this.i]; }
  get progress() { return (this.i + clamp(this.t / (this.step?.sec ?? 1), 0, 1)) / LESSON.length; }
  // seen: { hand: {x, rule}, body: {x, e}, tilt }. The first moments of every step are skipped: you are still reading
  feed(dt, seen) {
    if (this.done) return; const s = this.step; this.wait += dt; let ok = false;
    if (this.wait > 0.9) {
      if (s.hand !== undefined) { const h = seen.hand; ok = !!h && (s.hand === 1 ? h.rule < 2 : s.hand === 0 ? h.rule !== 3 && (h.rule !== 1 || h.soft) : h.rule !== 1); this.blind = !h; /* clearly another shape: wait for the right one */ if (ok && h.fresh) this.got[this.i].push([h.x, h.rule]); }
      else if (s.body !== undefined) { const b = seen.body; ok = !!b && (s.body ? b.e.swing > 0.25 : b.e.swing < 0.25); if (ok && b.fresh) this.got[this.i].push([b.x, 0]); }
      else { ok = seen.tilt * s.lean > 4.5; if (ok) this.got[this.i].push(Math.abs(seen.tilt)); }
      if (ok) this.t += dt;
    }
    this.ok = ok; if (this.t >= s.sec || this.wait > s.sec + 7) { this.i++; this.t = 0; this.wait = 0; if (this.i >= LESSON.length) this.finish(); } // a step that does not work is left out
  }
  finish() {
    this.done = true; const M = this.mind; LESSON.forEach((s, i) => { const g = this.got[i]; if (g.length < 8) return; if (s.lean) { g.sort((a, b) => a - b); M.leaned(g[g.length * 0.7 | 0]); return; } const S = s.hand !== undefined ? M.hands : M.body, c = s.hand ?? s.body; for (const [x, rule] of g) S.add(x, c === 0 && rule === 2 ? 2 : c, true); /* a loose hand may already count as open */ });
    for (const S of [M.hands, M.body]) for (let k = 0; k < 100 && S.ready; k++) S.train(60); // practise the lesson: about 20 ms
    M.hands.mem.forEach((m, c) => { M.hands.knows[c] = c > 0 && m.taught.length >= 8 && M.hands.mem[0].taught.length + M.hands.mem[2].taught.length >= 8 && m.test.length > 0 && [...m.test, ...m.taught.slice(0, 20)].filter(x => M.hands.top(M.hands.net.run(x)) === c).length / (m.test.length + Math.min(20, m.taught.length)) > 0.9; });
    M.taught = true; M.save();
  }
}
