// Webcam -> game controls. MediaPipe Pose (body) and Hands (spells) on the same video, each in its own
// background worker (eye.js), so the camera never slows the game and the game never slows the camera.
// The video never leaves the device.
//
// Body, measured against the calibration pose:
//   walk / run : jog on your chair: both shoulders and both hands go up and down (faster = run)
//   turn       : tilt your shoulder line (lean to a side); a level line never turns you, wherever you sit
//   jump       : lift up quickly          roll : duck your head, then come back up
// Hands: see hand.js. Casting with one hand does not stop a walk that the other hand keeps going.
import { SpellHand, BOMB } from './hand.js';

export const sens = { walk: 1, turn: 1, jump: 1, roll: 1, dead: 1 }; // settings sliders (1 = normal)
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// One-Euro filter: steady when you hold still, quick when you move
class Euro { constructor(cut = 1.5, beta = 0.02) { this.c = cut; this.b = beta; this.x = null; this.d = 0; } a(f, dt) { const r = 6.2832 * f * dt; return r / (r + 1); } at(v, dt) { if (this.x === null) { this.x = v; return v; } const dv = (v - this.x) / dt; this.d += (dv - this.d) * this.a(1, dt); this.x += (v - this.x) * this.a(this.c + this.b * Math.abs(this.d), dt); return this.x; } }

// Follows one point going up and down: how fast it goes, and each time it turns round after a real move
class Pump {
  constructor() { this.clear(); }
  clear() { this.x = null; this.pace = 0; this.dir = 0; this.turns = []; this.hist = []; }
  at(v, t, dt, step) {
    if (v === null) { if (t - (this.seenT ?? -9) > 0.5) this.clear(); else this.pace *= Math.exp(-dt / 0.3); return; } this.seenT = t; if (this.x !== null) v = this.x + (v - this.x) * (1 - Math.exp(-dt / 0.045)); // a blurred hand may vanish for a moment
    if (this.x === null) { this.x = this.ext = this.low = this.high = v; this.extT = t; return; } this.pace += (Math.abs(v - this.x) / dt - this.pace) * (1 - Math.exp(-dt / 0.12)); this.x = v; this.hist.push([t, v]); while (t - this.hist[0][0] > 0.24) this.hist.shift(); while (this.turns.length && t - this.turns[0] > 1.6) this.turns.shift();
    if (!this.dir) { this.low = Math.min(this.low, v); this.high = Math.max(this.high, v); if (v - this.low > step) { this.dir = 1; this.ext = v; } else if (this.high - v > step) { this.dir = -1; this.ext = v; } else if (this.hist.length > 5) { this.low += (v - this.low) * dt; this.high += (v - this.high) * dt; } if (this.dir) this.extT = t; return; }
    if ((v - this.ext) * this.dir > 0) { this.ext = v; this.extT = t; } else if ((this.ext - v) * this.dir > step) { this.turns.push(t); this.dir = -this.dir; this.ext = v; this.extT = t; } else if (t - this.extT > 1) { this.dir = 0; this.low = this.high = v; }
  }
  // turns per second, from the last few turns
  rate(t) { const T = this.turns.filter(q => t - q < 1.4); return T.length < 2 ? 0 : (T.length - 1) / Math.max(T.at(-1) - T[0], t - T.at(-1)); }
  get drift() { return this.hist.length ? this.x - this.hist[0][1] : 0; }
}

// one background worker. It always gets the newest picture; old ones are skipped, never queued
class Eye {
  static open(kind, onResult) {
    return new Promise((ok, no) => { const w = new Worker(new URL('./eye.js', import.meta.url)), e = new Eye(); Object.assign(e, { w, kind, busy: false, ms: 0, n: 0, sent: 0, every: 0.05 }); const late = setTimeout(() => no(new Error('The camera reader did not load. Check your internet.')), 60000);
      w.onerror = ev => { clearTimeout(late); no(new Error(ev.message || 'camera reader')); };
      w.onmessage = ({ data: m }) => { if (m.ready) { clearTimeout(late); ok(e); } else if (m.fail) { clearTimeout(late); no(new Error(m.fail)); } else if (m.warn) { if (!e.warned) console.warn(kind, m.warn); e.warned = true; } else { e.busy = false; e.n++; e.used = m.look; e.way = m.way; e.light = m.light; e.ms += (m.ms - e.ms) * 0.1; const t = m.abs ? m.abs - performance.timeOrigin / 1000 : m.t; e.lag = performance.now() / 1000 - t; if (e.t) e.every += (Math.min(1, t - e.t) - e.every) * 0.1; e.t = t; if (m.r) onResult(m.r, t); e.done?.(); if (e.next) { const n = e.next; e.next = null; e.look(...n); } } }; w.postMessage({ kind }); });
  }
  // give it the camera itself (Chrome and Edge). Other browsers: the page hands over every picture (look)
  watch(track) { if (!track || !window.MediaStreamTrackProcessor) return false; try { const { readable } = new MediaStreamTrackProcessor({ track: track.clone(), maxBufferSize: 1 }); this.w.postMessage({ stream: readable }, [readable]); return this.direct = true; } catch { return false; } }
  hint(h) { if (this.direct) this.w.postMessage({ hint: h }); }
  async look(src, t, size, face, spot, aim) { if (this.busy) { this.next = [src, t, size, face, spot, aim]; return false; } this.busy = true; try { const f = await createImageBitmap(src, size ? { resizeWidth: size[0], resizeHeight: size[1], resizeQuality: 'low' } : undefined); this.w.postMessage({ f, t, face, spot, ...aim }, [f]); this.sent++; } catch { this.busy = false; } return true; }
}

export class Tracker {
  constructor(video, mind = null) { // mind: the AI that learns your moves (learn.js); without it only the fixed rules decide
    this.video = video; this.mind = mind; this.watch = mind?.watchBody(); this.rw = 0; this.ready = false; this.base = null; this.body = null; this.hands = new Map(); this.handId = 0; this.lm = null; this.bodyT = -9; this.q = { jump: false, roll: false, events: [] };
    this.out = { walk: 0, turn: 0, jump: false, roll: false, events: [], seen: false, info: { casting: false, swing: 0, turn: 0, state: '' } }; this.resetMotion();
  }
  resetMotion() { this.f = { yaw: new Euro(3, 0.03), tilt: new Euro(3, 0.04), cx: new Euro(3.5, 1), cy: new Euro(4.5, 2), nx: new Euro(3.5, 1), ny: new Euro(4.5, 2) }; this.pump = { L: new Pump(), R: new Pump(), sL: new Pump(), sR: new Pump(), bL: new Pump(), bR: new Pump() }; this.slow = null; this.rw = 0; this.turnS = 0; this.leanT = 0; this.lean = null; this.stillT = 0; this.hop = false; this.jumpArm = this.rollArm = true; this.bT = 0; this.calm = 0; this.prevCy = this.prevNy = undefined; }

  async start() {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 60, min: 15 } }, audio: false }).catch(e => { if (e.name === 'OverconstrainedError') return navigator.mediaDevices.getUserMedia({ video: true, audio: false }); throw e; }); this.video.srcObject = stream; await this.video.play();
    [this.eyeB, this.eyeH] = await Promise.all([Eye.open('body', (r, t) => { this.readBody(r.landmarks, t); this.tell(); }), Eye.open('hands', (r, t) => this.base && this.readHands(r, t))]); this.ready = true; const track = stream?.getVideoTracks?.()[0]; if (!window.noDirect && this.eyeB.watch(track) && this.eyeH.watch(track)) { this.live = this.direct = true; return; }
    if (this.video.requestVideoFrameCallback) { const on = () => { this.picture(performance.now() / 1000); this.video.requestVideoFrameCallback(on); }; this.video.requestVideoFrameCallback(on); this.live = true; } else this.lastVT = -1;
  }
  // the readers look by themselves; they only need to know what the other one found, and who may rest
  tell() { if (!this.direct) return; const g = this.rest(performance.now() / 1000); this.eyeB.hint({ face: this.face, gap: g.body }); this.eyeH.hint({ face: this.face, spot: this.spot, ...this.aim, gap: g.hands }); }
  // on a slow computer the reader you need now goes first and the other one looks a little less often
  rest(t) { const up = [...this.hands.values()].some(h => t - h.lastT < 0.3 && h.raised && h.speed < 5 * h.size), jog = this.out.walk || this.out.turn || this.out.info.swing > 0.5, slow = this.eyeB.ms + this.eyeH.ms > 45; return { body: slow && up && !jog ? 0.055 : 0, hands: slow && jog && !up ? 0.055 : 0 }; }
  // a new camera picture: give it to whoever is free. Whichever you are using now goes first, the other one looks a little less often
  picture(t) {
    const g = this.rest(t); if (t - (this.tB ?? 0) >= g.body) { this.tB = t; this.eyeB.look(this.video, t, this.small(), this.face); } if (t - (this.tH ?? 0) >= g.hands) { this.tH = t; this.eyeH.look(this.video, t, null, this.face, this.spot, this.aim); }
  }
  small() { return [480, Math.round(480 * this.video.videoHeight / this.video.videoWidth) || 360]; }
  // how long the slower of the two readers takes, in milliseconds (the game draws less when this gets high)
  get wait() { return this.ready && this.eyeH.n > 60 ? this.eyeH.ms : 0; }
  // how old a hand reading may be, in seconds: on a slow computer the next one takes longer
  get keep() { return 0.4 + Math.min(0.8, 2 * (this.eyeH?.lag ?? 0)); }
  // for tests: read this picture with both and wait for the answers
  async once(t) { await Promise.all([[this.eyeH], [this.eyeB, this.small()]].map(([e, size]) => new Promise(ok => { e.done = () => { e.done = null; ok(); }; e.look(this.video, t, size, this.face, this.spot, this.aim); }))); return this.update(t * 1000); }

  // call every animation frame: gives everything that happened since the last call
  update(nowMs) {
    const o = this.out, now = nowMs / 1000; if (this.ready && !this.live && this.video.readyState >= 2 && this.video.currentTime !== this.lastVT && this.lastVT !== undefined) { this.lastVT = this.video.currentTime; this.picture(now); }
    o.jump = this.q.jump; o.roll = this.q.roll; o.events = this.q.events; this.q = { jump: false, roll: false, events: [] }; if (now - this.bodyT > 0.6) { o.walk = this.rw = 0; o.turn = 0; } this.mind?.think(now); for (const [k, h] of this.hands) if (now - h.lastT > this.keep) { this.hands.delete(k); if (h.lit && !h.beam && h.charge > 0.15) this.ember = { t: now, charge: h.charge, x: h.palm.x, y: h.palm.y }; } return o;
  }

  // raised wrists, for the hand reader: a fist there is hard to find, so it is told where to look (eye.js)
  static wrists(lm, W, H) { const sw = Math.hypot(lm[11].x - lm[12].x, (lm[11].y - lm[12].y) * H / W), low = (lm[11].y + lm[12].y) / 2 + sw * 0.72 * W / H; return { sw, mid: (lm[11].x + lm[12].x) / 2, aim: [['a', 15, 17, 19], ['b', 16, 18, 20]].filter(q => lm[q[1]].visibility > 0.35).map(([n, ...q]) => [q.reduce((s, i) => s + lm[i].x, 0) / 3, q.reduce((s, i) => s + lm[i].y, 0) / 3, n]).filter(([x, y]) => x > 0 && x < 1 && y > 0 && y < Math.min(1.02, low)) }; }

  // now and then the reader is wrong for a single picture (your head is at your waist, then back). No body moves that fast, so such a jump only counts when the next picture says the same
  slip(lm, t) { const A = this.video.videoHeight / this.video.videoWidth || 0.75, p = this.sure, q = [0, 11, 12].map(i => [lm[i].x, lm[i].y * A]), sw = Math.hypot(q[1][0] - q[2][0], q[1][1] - q[2][1]); if (p && !this.slipped && t - p.t < 0.3) { const d = Math.max(...q.map((a, i) => Math.hypot(a[0] - p.q[i][0], a[1] - p.q[i][1]))) / Math.max(0.05, Math.min(sw, p.sw) || p.sw); if (d > 0.45 && d / Math.max(0.02, t - p.t) > 7) return this.slipped = true; } this.slipped = false; this.sure = { q, sw, t }; return false; }

  readBody(lm, t) {
    if (lm && this.slip(lm, t)) return;
    const o = this.out, W = this.video.videoWidth, H = this.video.videoHeight; this.lm = lm; this.bodyT = t; o.seen = !!(lm && lm[11].visibility > 0.5 && lm[12].visibility > 0.5); if (!o.seen) { this.face = this.spot = this.aim = null; o.walk = this.rw = 0; o.turn = 0; o.info.state = { dark: 'Too dark: turn on a light', bright: 'Too bright: less light', good: 'Step back into view' }[this.lightState]; for (const p of Object.values(this.pump)) p.clear(); return; }
    { const x = lm.slice(0, 11).map(p => p.x), y = lm.slice(0, 11).map(p => p.y), l = Math.min(...x), u = Math.min(...y), w = Math.max(...x) - l, h = Math.max(...y) - u; this.face = w > 0.02 ? [l - w * 0.05, u - h * 0.1, w * 1.1, h * 1.2] : null;
      // the higher hand, as the body reader sees it (wrist, little finger, pointing finger)
      const hs = [[15, 17, 19], [16, 18, 20]].map(q => ({ v: lm[q[0]].visibility, x: q.reduce((s, i) => s + lm[i].x, 0) / 3, y: q.reduce((s, i) => s + lm[i].y, 0) / 3 })).filter(q => q.v > 0.4 && q.x > 0.02 && q.x < 0.98 && q.y > 0 && q.y < 0.97).sort((p, q) => p.y - q.y)[0], r = Math.abs(lm[11].x - lm[12].x) * 0.09; this.spot = hs ? [hs.x - r, hs.y - r * W / H, r * 2, r * 2 * W / H] : null; } // where the light is measured
    this.aim = o.walk ? null : Tracker.wrists(lm, W, H); // hands that jog are not spells
    const A = W / H, X = i => (1 - lm[i].x) * A, L = [X(11), lm[11].y], R = [X(12), lm[12].y], hand = i => (lm[i].visibility > 0.2 && lm[i].y < 1.2 ? lm[i].y : null), guess = i => lm[i].visibility < 0.6 || lm[i].y > 0.98; // guess: not really seen, only guessed
    this.feed({ yaw: -Math.atan2(lm[11].z - lm[12].z, Math.max(0.04, lm[11].x - lm[12].x)) * 57.3, tilt: Math.atan2(R[1] - L[1], Math.abs(R[0] - L[0]) || 1e-3) * 57.3, cx: (L[0] + R[0]) / 2, cy: (L[1] + R[1]) / 2, nx: X(0), ny: lm[0].y, sw: Math.hypot(L[0] - R[0], L[1] - R[1]), sL: L[1], sR: R[1], hL: hand(15), hR: hand(16), gL: guess(15), gR: guess(16) }, t);
  }

  readHands(hr, now) {
    const W = this.video.videoWidth, H = this.video.videoHeight, seen = new Set(), B = this.base, ev = [], mids = [], low = lit => (this.body?.cy ?? 0.5) + (B?.sw ?? 0.4) * (lit ? 1 : 0.72); hr.landmarks.forEach((lmk, i) => {
      const w = hr.worldLandmarks?.[i]; if (!w) return; const pts = lmk.map(q => ({ x: (1 - q.x) * W, y: q.y * H })), c = { x: (pts[0].x + pts[9].x) / 2, y: (pts[0].y + pts[9].y) / 2 }; const long = Math.hypot(pts[0].x - pts[9].x, pts[0].y - pts[9].y); if (mids.some(m => Math.hypot(m.x - c.x, m.y - c.y) < 0.5 * Math.max(m.long, long))) return; /* the same hand found twice */ mids.push({ ...c, long }); let best = null, bd = Infinity;
      for (const h of this.hands.values()) { if (seen.has(h)) continue; const d = Math.hypot(h.palm.x - c.x, h.palm.y - c.y); if (d < Math.max(3 * h.size, H * 0.3) && d < bd) { bd = d; best = h; } } if (!best) { best = new SpellHand('hand' + (++this.handId), this.mind?.on ? this.mind.watchHand() : null); this.hands.set(best.key, best); const e = this.ember; if (e && now - e.t < 0.8 && Math.hypot(e.x - c.x, e.y - c.y) < H * 0.45) { best.lit = true; best.charge = e.charge; } /* an opening hand is blurry and may vanish for a moment: its fire waits for it */ this.ember = null; }
      seen.add(best); const P = this.pump, beat = Math.min(P.L.turns.at(-1) ?? -9, P.R.turns.at(-1) ?? -9), swing = P.L.pace > 0.5 && P.R.pace > 0.5 && now - beat < 0.6 || this.out.walk && P[best.side2 ?? 'L'].pace > 0.6; /* raising one hand while the other shakes a little is no jog */ best.raised = c.y < low(best.lit) * H && (!swing || c.y < (this.body?.cy ?? 0) * H && !this.out.walk); /* a fist that jogs is not a spell */ const n0 = ev.length; best.learn = this.mind?.learning && best.raised; best.update(pts, w, hr.handedness[i], now, ev); const mid = this.body ? this.body.cx * H : W / 2; // which hand: by the side of your body, and it sticks
      if (!best.side2 || Math.abs(best.palm.x - mid) > W * 0.12) best.side2 = best.palm.x < mid ? 'L' : 'R'; for (let k = n0; k < ev.length; k++) ev[k].hand = best.side2;
    });
    // both fists opened together: sparks instead of a second fireball
    for (const e of ev) { if (e.type === 'snap') { this.q.events.push(e); continue; } if (now - (this.threw?.t ?? -9) < 0.28 && this.threw.hand !== e.hand) { this.q.events.push({ type: 'snap', hand: e.hand, dir: null, power: 1, both: true }); this.threw = null; } else { this.q.events.push(e); this.threw = { t: now, hand: e.hand }; } }
  }

  // one body reading -> walk / turn / jump / roll. (No camera needed: also used by the self-test.)
  feed(raw, now) {
    const o = this.out, F = this.f, dt = clamp(now - this.bT, 0.005, 0.2); this.bT = now; const b = this.body = { ...raw }; for (const k of ['yaw', 'tilt', 'cx', 'cy', 'nx', 'ny']) b[k] = F[k].at(raw[k], dt); const vy = this.prevCy === undefined ? 0 : (this.prevCy - b.cy) / dt / raw.sw, vn = this.prevNy === undefined ? 0 : (b.ny - this.prevNy) / dt / raw.sw; this.prevCy = b.cy; this.prevNy = b.ny; const B = this.base; if (!B) return;
    const I = o.info, S = this.slow ??= { tilt: b.tilt }, ease = tau => 1 - Math.exp(-dt / tau), P = this.pump;
    // the shoulder line: small wobbles (camera noise, the shoulders of a jog) are smoothed, a real lean goes through at once. wob: how much your shoulders tilt with every step
    { const e = Math.abs(raw.tilt - S.tilt), wob = this.wob = o.walk ? (this.wob ?? 3.5) + (clamp(e * 1.6, 1.5, 6.5) - (this.wob ?? 3.5)) * ease(0.9) : 3.5, [calm, from, to] = o.walk ? [0.26, wob + 0.2, wob + 2.5] : [0.09, 1.5, 5], k = clamp((e - from) / (to - from), 0, 1); S.tilt += (raw.tilt - S.tilt) * ease(calm + (0.015 - calm) * k * k * (3 - 2 * k)); }
    const busy = {}; for (const h of this.hands.values()) if (now - h.lastT < 0.25 && (h.lit || h.beam)) busy[h.side2] = true; I.casting = !!(busy.L || busy.R);

    // ---- walk: both hands and both shoulders go up and down ----
    const step = 0.09 / sens.walk; for (const [k, v] of [['L', b.hL], ['R', b.hR]]) P[k].at(v === null ? null : (v - b.cy) / B.sw, now, dt, step); /* measured from the shoulders, so a jump is not a step */ P.sL.at(b.sL / B.sw, now, dt, step * 0.2); P.sR.at(b.sR / B.sw, now, dt, step * 0.2);
    const pL = P.L.pace * sens.walk, pR = P.R.pace * sens.walk, sh = Math.max(P.sL.pace, P.sR.pace) * sens.walk, both = Math.min(pL, pR), pace = (pL + pR) / 2, last = Math.max(-9, P.L.turns.at(-1) ?? -9, P.R.turns.at(-1) ?? -9), rate = busy.L ? P.R.rate(now) : busy.R ? P.L.rate(now) : Math.max(P.L.rate(now), P.R.rate(now)); I.swing = Math.min(1, both / 0.5);
    // hands out of the picture (you sit close to the camera): the bounce of your shoulders alone keeps the rhythm
    const blind = b.hL === null || b.hR === null, bob = 0.05 / sens.walk; P.bL.at(b.sL / B.sw, now, dt, bob); P.bR.at(b.sR / B.sw, now, dt, bob); const beat = [P.bL, P.bR].map(p => p.turns.filter(t => now - t < 1.3)).sort((x, y) => y.length - x.length)[0], beatRate = Math.max(P.bL.rate(now), P.bR.rate(now)), bounce = blind && beat.length >= 2 && now - beat.at(-1) < 0.45 && beatRate > 1.6 && now - (this.jumpT ?? -9) > 0.8 && now - (this.duckT ?? -9) > 0.8;
    // a raised hand: the shoulders shake a little when it opens or closes. A walk may go on, but only the other hand, really swinging, can start one
    const upH = [...this.hands.values()].find(h => h.raised && now - h.lastT < 0.35); if (upH) { this.upT = now; this.upS = upH.side2; } const spell = now - (this.upT ?? -9) < 0.5, free = P[this.upS === 'L' ? 'R' : 'L'], may = !spell || !(this.upS === 'L' ? b.gR : b.gL) && free.pace > 0.6 && free.turns.filter(t => now - t < 1.3).length >= 2;
    if (bounce && !this.hop && !spell) { this.hop = true; this.rw ||= 1; }
    if (this.hop) {
      if (!blind && both > 0.38) { this.hop = false; this.goT = now; this.runT = now; } else if (now - Math.max(P.bL.turns.at(-1) ?? -9, P.bR.turns.at(-1) ?? -9) > 0.5) { this.hop = false; this.rw = 0; P.bL.clear(); P.bR.clear(); } else this.rw = beatRate > (this.rw === 2 ? 2.4 : beat.length > 3 ? 3.35 : 3.9) ? 2 : 1;
    } else if (!this.rw) {
      const dL = P.L.drift, dR = P.R.drift, apart = dL * dR < 0 && Math.min(Math.abs(dL), Math.abs(dR)) > 0.07 / sens.walk, again = now - last < 0.3 && P.L.dir && P.R.dir; // hands crossing = a jog for sure; hands together need one turn, so raising both arms is not a step
      if (may && both > 0.45 && sh > 0.05 && (apart || again) && now - (this.jumpT ?? -9) > 0.6 && (B.cy - b.cy) / B.sw < 0.12 && (b.ny - B.ny) / B.sw < 0.2) { this.rw = 1; this.stillT = 0; this.goT = now; }
    } else {
      const top = Math.max(pL, pR); this.stillT = top < 0.38 ? this.stillT + dt : 0; if (this.stillT > 0.1 || now - Math.max(last, this.goT) > 0.7) { this.rw = 0; this.stillT = 0; for (const k of ['L', 'R']) P[k].clear(); } else { const p = busy.L ? pR : busy.R ? pL : pace; if (this.rw === 1 ? (may || p > 1.5) && rate > 3.15 && p > 0.7 || rate > 2.9 && p > 3 || p > 5.5 && rate > 2.65 : rate < 2.25 && p < 3.2 || now - this.runT < 1.1 && rate > 0 && rate < 2.65) { this.rw = 3 - this.rw; this.runT = now; } /* the first swings can look like a run: for a second it must prove it */ /* a short quick start makes you run, then an easy swing keeps it going */ }
    }

    // ---- the learning AI: starts and stops your walk, jump and roll a little before the rules are sure ----
    const lift = (B.cy - b.cy) / B.sw, drop = (b.ny - B.ny) / B.sw, want = S.tilt - clamp(B.tilt, -3, 3); let act = null; if (this.mind?.on) {
      const c1 = v => clamp(v, -2.5, 2.5), rel = v => (v === null ? 0 : c1((v - b.cy) / B.sw - 0.6)), dL = P.L.drift, dR = P.R.drift, swing = blind ? sh * 2.5 : Math.min(P.L.pace, P.R.pace), x = [rel(b.hL), rel(b.hR), blind ? 1 : 0, c1(dL * 5), c1(dR * 5), c1(Math.sign(dL * dR) * Math.sqrt(Math.abs(dL * dR)) * 5), c1(P.L.pace), c1(P.R.pace), c1(P.sL.pace * 6), c1(P.sR.pace * 6), c1(lift * 6), c1(drop * 5), c1(vy), c1(vn), c1(clamp(now - last, 0, 1)), I.casting ? 1 : 0, c1(want / 10)], e = { swing, lift, drop, vy, vn, air: now - (this.jumpT ?? -9) < 1.1 || now - (this.rollT ?? -9) < 1.1 };
      const rule = now - (this.jumpR ?? -9) < 0.25 ? 2 : now - (this.rollR ?? -9) < 0.25 ? 3 : this.rw ? 1 : 0; act = this.watch.step(x, rule, now, e, this.mind.learning); this.bodyView = { x, e, fresh: true };
      const out = Math.abs(want); if (out > 6.5) { this.leanMax = Math.max(this.leanMax ?? 0, out); this.leanFor = (this.leanFor ?? 0) + dt; } else { if (this.leanFor > 0.6 && this.mind.learning) this.mind.leaned(this.leanMax); this.leanFor = this.leanMax = 0; }
    } this.want = want; o.walk = act === 1 && !this.rw && may ? 1 : act === 0 ? 0 : this.rw;

    // ---- turn: only the tilt of the shoulder line, in degrees. Where you sit and how twisted you look do not count (the camera only guesses depth) ----
    const dead = 4.5 * sens.dead * (o.walk || I.casting ? 1.25 : 1); this.leanT = Math.abs(want) > dead ? this.leanT + dt : 0;
    // you come back towards level: the turn ends right then, not when you have arrived. Leaning out again, or staying there, turns again
    const far = Math.abs(want), T = this.lean ??= { side: 0, peak: 0, back: false, low: 0, t: 0 }; if (Math.sign(want) !== T.side || far < dead * 0.8) Object.assign(T, { side: Math.sign(want), peak: far, back: false }); else if (!T.back) { T.peak = Math.max(far, T.peak - dt * 2); if (T.peak - far > Math.max(o.walk ? 4 : 2.5, T.peak * 0.25)) { T.back = true; T.low = far; T.t = now; } } else { if (far < T.low - 0.4) { T.low = far; T.t = now; } if (far > T.low + 2.5 || now - T.t > 0.22) { T.back = false; T.peak = far; } }
    const mag = !T.back && this.leanT > (o.walk || far > dead + 2.5 ? 0 : 0.05) ? far - dead : 0, tgt = Math.sign(want) * Math.min(1, Math.max(0, mag) / (this.mind?.turnSpan(dead) ?? 7.5) * sens.turn) ** 0.85; this.turnS += (tgt - this.turnS) * ease(T.back ? 0.01 : 0.035); o.turn = Math.abs(this.turnS) < 0.04 ? 0 : this.turnS; I.turn = o.turn;

    // ---- jump and roll: quick moves only, slow slouching does nothing ----
    const jr = this.jumpArm && lift > (this.rw ? 0.19 : 0.16) / sens.jump && vy > 0.5; if (jr) { this.jumpArm = false; this.jumpR = now; if (now - (this.jumpE ?? -9) <= 0.6) this.jumpT = now; } if (jr && now - (this.jumpE ?? -9) > 0.6 || act === 2 && now - (this.jumpT ?? -9) > 0.7) { o.jump = this.q.jump = true; this.jumpT = now; if (!jr) this.jumpE = now; } if (lift < 0.08) this.jumpArm = true;
    if (vn > 0.7) this.duckT = now; const rr = this.rollArm && drop > 0.36 / sens.roll && now - (this.duckT ?? -9) < 0.35; if (rr) { this.rollArm = false; this.rollR = now; } if (rr && now - (this.rollE ?? -9) > 0.7 || act === 3 && now - (this.rollT ?? -9) > 0.8) { this.q.roll = true; this.rollT = now; if (!rr) this.rollE = now; } if (drop < 0.18) this.rollArm = true;

    // ---- you slowly settle in your chair: the centre follows while you rest ----
    this.calm = o.walk || I.casting || Math.abs(want) > dead * 0.9 || I.swing > 0.5 ? 0 : this.calm + dt; if (this.calm > 1.5) for (const k of ['yaw', 'tilt', 'cx', 'cy', 'nx', 'ny']) B[k] += (b[k] - B[k]) * ease(9);
    const lit = [...this.hands.values()].find(h => h.lit); I.state = this.q.roll ? 'Roll' : this.q.jump ? 'Jump' : lit?.beam ? 'Beam' : lit ? (lit.charge >= BOMB ? 'Fire-bomb ready: open your hand' : 'Fire grows: open your hand') : o.walk === 2 ? 'Running' : o.walk ? 'Walking' : o.turn ? (o.turn > 0 ? 'Turning right' : 'Turning left') : this.seenHand(now) ?? (b.hL === null || b.hR === null ? 'Ready (move back so I see your hands)' : 'Ready');
  }

  // tells you what the hand reader sees, so you know why a spell does not come
  seenHand(now) { const h = [...this.hands.values()].find(q => q.raised && now - q.lastT < this.keep); this.lostT = h || !this.aim?.aim.some(a => a[1] < (this.lm[11].y + this.lm[12].y) / 2) ? now : this.lostT ?? now; return h ? { fist: 'I see your fist', open: 'I see an open hand', straight: 'I see a flat hand', none: 'I see your hand' }[h.shape] : now - this.lostT > 0.7 ? 'Your hand is not clear: turn it to the camera' : null; }

  // is there enough light on you? Only very dark or very bright is a problem, the rest is corrected (eye.js)
  get lightState() { const l = this.eyeB?.light; const was = this.lit; return this.lit = !l ? 'good' : l.mid < (was === 'dark' ? 46 : 40) ? 'dark' : l.mid > (was === 'bright' ? 219 : 225) ? 'bright' : 'good'; } // the small difference keeps the text from flickering
  // sit straight and still for a moment, in usable light; returns 0..1
  calibrate(dt) {
    const light = this.lightState; this.badT = light === 'good' ? 0 : (this.badT ?? 0) + dt; const stop = light !== 'good' && this.badT < 15, tip = light === 'dark' ? 'Too dark. Turn on a light in front of you' : 'Too bright. Turn the light down, or away from your face'; // after 15 s you may go on anyway
    this.calMsg = light !== 'good' ? tip : 'Move back until your head and shoulders are in view';
    if (!this.body || !this.out.seen) { this.cal = null; return 0; } const b = this.body, c = this.cal ??= { t: 0, n: 0, s: {}, p: { ...b } }, now = Math.abs(b.yaw - c.p.yaw) / 30 + Math.abs(b.cx - c.p.cx) / b.sw * 4 + Math.abs(b.cy - c.p.cy) / b.sw * 4, moved = c.m = (c.m ?? 0) + (now - (c.m ?? 0)) * 0.3; /* smoothed, so camera noise in a dim room does not count as moving */ for (const k of ['yaw', 'cx', 'cy']) c.p[k] += (b[k] - c.p[k]) * 0.2; this.calMsg = stop ? tip : Math.abs(b.tilt) > 11 ? 'Level your shoulders' : b.sw < 0.17 ? 'Come a little closer' : b.sw > 0.95 ? 'Move back a little' : moved > 0.9 ? 'Hold still...' : b.cy > 0.76 ? 'Good. Next time sit further back, so I see your hands' : 'Perfect, stay like that';
    if (!/^(Perfect|Good)/.test(this.calMsg)) { c.t = Math.max(0, c.t - dt * 1.5); if (!c.t) { c.n = 0; c.s = {}; } return c.t / 1.3; } c.t += dt; c.n++; for (const k of ['sw', 'cx', 'cy', 'tilt', 'nx', 'ny', 'yaw']) c.s[k] = (c.s[k] ?? 0) + b[k]; if (c.t < 1.3) return c.t / 1.3; this.base = Object.fromEntries(Object.entries(c.s).map(([k, x]) => [k, x / c.n])); this.cal = null; const keep = this.body; this.resetMotion(); this.body = keep; return 1;
  }
  // what the lesson needs: your raised hand, your body and your lean, right now
  lessonView(now) { const h = [...this.hands.values()].filter(q => q.x && q.raised && now - q.lastT < 0.25).sort((a, b) => a.palm.y - b.palm.y)[0], b = this.bodyView, v = { hand: h && { x: h.x, rule: h.rule, soft: h.soft, fresh: h.fresh }, body: b && this.out.seen && { ...b }, tilt: this.want ?? 0 }; if (h) h.fresh = false; if (b) b.fresh = false; return v; }
  recalibrate() { this.base = null; this.cal = null; this.out.walk = 0; this.out.turn = 0; this.hands.clear(); }

  drawPreview(g, w, h) {
    const v = this.video, I = this.out.info; g.save(); g.clearRect(0, 0, w, h); g.translate(w, 0); g.scale(-1, 1); if (v.readyState >= 2) { const s = Math.max(w / v.videoWidth, h / v.videoHeight); this.pv = [s, (w - v.videoWidth * s) / 2, (h - v.videoHeight * s) / 2]; g.drawImage(v, this.pv[1], this.pv[2], v.videoWidth * s, v.videoHeight * s); } g.restore(); if (!this.pv) return; g.fillStyle = 'rgba(12,16,24,.12)'; g.fillRect(0, 0, w, h); const [s, ox, oy] = this.pv, lm = this.lm, P = (x, y) => [w - (x * v.videoWidth * s + ox), y * v.videoHeight * s + oy];
    if (lm) { g.lineCap = 'round'; g.lineWidth = 3; g.strokeStyle = this.out.seen ? 'rgba(232,196,120,.95)' : 'rgba(255,90,70,.9)'; g.beginPath(); for (const [a, b] of [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16]]) if (lm[a].visibility > 0.4 && lm[b].visibility > 0.4) { g.moveTo(...P(lm[a].x, lm[a].y)); g.lineTo(...P(lm[b].x, lm[b].y)); } g.stroke(); const [hx, hy] = P(lm[0].x, lm[0].y); g.beginPath(); g.arc(hx, hy, h * 0.1, 0, 7); g.stroke(); }
    for (const q of this.hands.values()) { const x = q.palm.x * s - ox * 0 + (w - v.videoWidth * s) / 2, y = q.palm.y * s + oy, r = h * 0.075; g.fillStyle = q.lit ? 'rgba(255,130,40,.55)' : 'rgba(255,255,255,.25)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.strokeStyle = '#ffb35a'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, r, -1.57, -1.57 + 6.283 * Math.min(1, q.fist ? q.charge / BOMB : q.lit ? 1 : 0)); g.stroke(); }
    // turn gauge along the bottom
    g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(w * 0.2, h - 7, w * 0.6, 3); g.fillStyle = '#ffce7a'; const k = I.turn * w * 0.3; g.fillRect(w / 2 + Math.min(0, k), h - 8, Math.abs(k) + 2, 5);
  }
}
