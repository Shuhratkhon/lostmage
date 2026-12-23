// Webcam -> game controls. MediaPipe Pose (body) and Hands (spells) on the same video.
// The video never leaves the device.
//
// Body, measured against the calibration pose:
//   walk / run : rock your shoulders left-right in a steady rhythm (faster = run)
//   turn       : lean to a side, or turn your shoulders and HOLD them there
//   casting    : while a hand is raised the body is ignored, so throwing never moves you
//   jump       : lift up quickly          roll : duck your head, then come back up
// Hands: fist, punch, fling, beam and snap (src/gestures.js).
import { Hand } from '../src/gestures.js';

const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14', MODELS = 'https://storage.googleapis.com/mediapipe-models/';
const POSE = MODELS + 'pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task', HANDS = MODELS + 'hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
export const sens = { walk: 1, turn: 1, jump: 1, roll: 1, dead: 1 }; // settings sliders (1 = normal)
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// One-Euro filter: steady when you hold still, quick when you move
class Euro { constructor(cut = 1.5, beta = 0.02) { this.c = cut; this.b = beta; this.x = null; this.d = 0; } a(f, dt) { const r = 6.2832 * f * dt; return r / (r + 1); } at(v, dt) { if (this.x === null) { this.x = v; return v; } const dv = (v - this.x) / dt; this.d += (dv - this.d) * this.a(1, dt); this.x += (v - this.x) * this.a(this.c + this.b * Math.abs(this.d), dt); return this.x; } }

export class Tracker {
  constructor(video) {
    this.video = video; this.ready = false; this.base = null; this.body = null; this.hands = new Map(); this.handId = 0; this.lastVT = -1; this.frame = 0; this.lm = null;
    this.out = { walk: 0, turn: 0, jump: false, roll: false, events: [], seen: false, info: { casting: false, swing: 0, turn: 0, state: '' } }; this.resetMotion();
  }
  resetMotion() { this.f = { yaw: new Euro(2.2, 0.02), tilt: new Euro(2.2, 0.03), cx: new Euro(1.8, 0.6), cy: new Euro(2.6, 1.2), neck: new Euro(2.6, 1.2) }; this.slow = null; this.flips = []; this.sign = 0; this.turnS = 0; this.heldT = 0; this.handUpT = -9; this.punchT = -9; this.jumpArm = this.rollArm = true; this.bT = 0; this.calm = 0; }

  async start() {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } }, audio: false }); this.video.srcObject = stream; await this.video.play();
    const { FilesetResolver, PoseLandmarker, HandLandmarker } = await import(CDN + '/vision_bundle.mjs'), files = await FilesetResolver.forVisionTasks(CDN + '/wasm');
    const make = async (Cls, path, extra) => { const o = { baseOptions: { modelAssetPath: path, delegate: 'GPU' }, runningMode: 'VIDEO', ...extra }; try { return await Cls.createFromOptions(files, o); } catch { o.baseOptions.delegate = 'CPU'; return Cls.createFromOptions(files, o); } };
    [this.poser, this.handr] = await Promise.all([make(PoseLandmarker, POSE, { numPoses: 1, minPoseDetectionConfidence: 0.55, minPosePresenceConfidence: 0.55, minTrackingConfidence: 0.6 }), make(HandLandmarker, HANDS, { numHands: 2, minHandDetectionConfidence: 0.6, minHandPresenceConfidence: 0.6, minTrackingConfidence: 0.55 })]); this.ready = true;
  }

  // call every animation frame
  update(nowMs) {
    const o = this.out, v = this.video; o.jump = o.roll = false; o.events = []; if (!this.ready || v.readyState < 2 || v.currentTime === this.lastVT) return o; this.lastVT = v.currentTime; const now = nowMs / 1000, W = v.videoWidth, H = v.videoHeight;
    // share the graphics chip: hands get every camera frame while they are up, the body every second one (and the other way round)
    this.frame++; const busy = this.hands.size > 0, calib = !this.base, doBody = calib || !busy || this.frame % 2 === 0, doHands = !calib && (busy || this.frame % 2 === 1);
    if (doBody) { const r = this.poser.detectForVideo(v, nowMs), lm = r.landmarks?.[0]; this.lm = lm; o.seen = !!(lm && lm[11].visibility > 0.5 && lm[12].visibility > 0.5);
      if (o.seen) { const A = W / H, X = i => (1 - lm[i].x) * A, L = [X(11), lm[11].y], R = [X(12), lm[12].y]; this.feed({ yaw: -Math.atan2(lm[11].z - lm[12].z, Math.max(0.04, lm[11].x - lm[12].x)) * 57.3, tilt: Math.atan2(R[1] - L[1], Math.abs(R[0] - L[0]) || 1e-3) * 57.3, cx: (L[0] + R[0]) / 2, cy: (L[1] + R[1]) / 2, neck: (L[1] + R[1]) / 2 - lm[0].y, sw: Math.hypot(L[0] - R[0], L[1] - R[1]), up: [15, 16].some(i => lm[i].visibility > 0.6 && lm[i].y < (lm[11].y + lm[12].y) / 2 + Math.hypot(L[0] - R[0], L[1] - R[1]) * 0.62) }, now); } else { o.walk = 0; o.turn = 0; o.info.state = 'Step back into view'; this.slow = null; this.flips = []; } }
    if (doHands) this.readHands(this.handr.detectForVideo(v, nowMs + 0.01), now, W, H); return o;
  }

  readHands(hr, now, W, H) {
    const o = this.out, seen = new Set(); hr.landmarks.forEach((lmk, i) => {
      const w = hr.worldLandmarks?.[i]; if (!w) return; const pts = lmk.map(q => ({ x: (1 - q.x) * W, y: q.y * H })), c = { x: (pts[0].x + pts[9].x) / 2, y: (pts[0].y + pts[9].y) / 2 }; let best = null, bd = Infinity;
      for (const h of this.hands.values()) { if (seen.has(h)) continue; const d = Math.hypot(h.palm.x - c.x, h.palm.y - c.y); if (d < Math.max(3 * h.size, H * 0.25) && d < bd) { bd = d; best = h; } } if (!best) { best = new Hand('hand' + (++this.handId)); this.hands.set(best.key, best); }
      seen.add(best); const n0 = o.events.length; best.update(pts, w, hr.handedness[i]?.[0]?.categoryName, now, o.events); const mid = this.body ? this.body.cx * H : W / 2; // which hand: by the side of your body, and it sticks
      if (!best.side2 || Math.abs(best.palm.x - mid) > W * 0.12) best.side2 = best.palm.x < mid ? 'L' : 'R'; for (let k = n0; k < o.events.length; k++) o.events[k].hand = best.side2;
    });
    for (const [k, h] of [...this.hands]) if (!seen.has(h) && now - h.lastT > 0.3) this.hands.delete(k); const chestY = this.body ? (this.body.cy + this.body.sw * 0.75) * H : H * 0.75;
    for (const h of this.hands.values()) { if (h.speed > 6 * h.size) this.punchT = now; if (now - h.lastT < 0.2 && h.palm.y < chestY + (h.lit || h.fist ? 0.3 * (this.body?.sw ?? 0) * H : 0)) this.handUpT = now; }
  }

  // one body reading -> walk / turn / jump / roll. (No camera needed: also used by the self-test.)
  feed(raw, now) {
    const o = this.out, F = this.f, dt = clamp(now - this.bT, 0.005, 0.2); this.bT = now; const b = this.body = { ...raw }; for (const k of ['yaw', 'tilt', 'cx', 'cy', 'neck']) b[k] = F[k].at(raw[k], dt); b.vy = this.prevCy === undefined ? 0 : (this.prevCy - b.cy) / dt / raw.sw; this.prevCy = b.cy; const B = this.base; if (!B) return; if (raw.up) this.handUpT = now;
    const I = o.info, casting = now - this.handUpT < 0.6 || now - this.punchT < 0.5; I.casting = casting;
    if (!this.slow) this.slow = { yaw: b.yaw, tilt: b.tilt, cx: b.cx, qy: b.yaw, qt: b.tilt }; const S = this.slow, ease = tau => 1 - Math.exp(-dt / tau); S.yaw += (b.yaw - S.yaw) * ease(0.75); S.tilt += (b.tilt - S.tilt) * ease(0.75); S.cx += (b.cx - S.cx) * ease(0.6); S.qy += (b.yaw - S.qy) * ease(0.22); S.qt += (b.tilt - S.qt) * ease(0.2);
    if (casting) { this.flips = []; this.sign = 0; this.turnS *= Math.exp(-dt * 10); this.heldT = 0; S.yaw = b.yaw; S.tilt = b.tilt; o.walk = 0; o.turn = 0; I.swing = 0; I.turn = 0; I.state = 'Casting'; return; }
    // ---- walk: the shoulders swing to and fro around their slow average (twisting or rocking) ----
    const sy = (b.yaw - S.yaw) / (7.5 / sens.walk), st = (b.tilt - S.tilt) / (3.4 / sens.walk), eY = S.eY = (S.eY ?? 0) + (sy * sy - (S.eY ?? 0)) * ease(0.6), eT = S.eT = (S.eT ?? 0) + (st * st - (S.eT ?? 0)) * ease(0.6), s = eT > eY * 0.7 ? st : sy; I.swing += (Math.min(1, Math.abs(s)) - I.swing) * ease(0.18);
    const sg = s > 0.85 ? 1 : s < -0.85 ? -1 : 0; if (sg && sg !== this.sign) { const g = this.flips.length ? now - this.flips[this.flips.length - 1] : 9; if (g < 0.13) { /* a twitch, not a swing */ } else { if (g > 1.05) this.flips = []; this.flips.push(now); if (this.flips.length > 6) this.flips.shift(); } this.sign = sg; }
    const n = this.flips.length, gaps = this.flips.slice(1).map((t, i) => t - this.flips[i]), mean = gaps.reduce((a, x) => a + x, 0) / (gaps.length || 1), since = n ? now - this.flips[n - 1] : 9, even = gaps.length > 1 && Math.max(...gaps) < 2.7 * Math.min(...gaps);
    if (o.walk) { if (since > clamp(mean * 1.9, 0.5, 1.05)) { o.walk = 0; this.flips = []; this.sign = 0; } else { const rate = 1 / Math.max(0.1, mean); o.walk = rate > (o.walk === 2 ? 3.2 : 3.75) ? 2 : 1; } } else if (n >= 3 && even && since < 0.6) o.walk = 1;
    // ---- turn: a lean counts at once; turned shoulders must be HELD (so one walking swing is not a turn) ----
    const dead = 0.34 * sens.dead * (o.walk ? 1.35 : 1), lean = ((o.walk ? S.tilt : S.qt) - B.tilt) / 11 + (S.cx - B.cx) / B.sw / 0.42, tw = ((o.walk ? S.yaw : S.qy) - B.yaw) / 24; this.heldT = Math.abs(tw) > dead && Math.sign(tw) === (this.heldS ?? 0) ? this.heldT + dt : 0; this.heldS = Math.sign(tw); const rhythm = !o.walk && n >= 1 && since < 0.5;
    this.leanT = Math.abs(lean) > dead ? (this.leanT ?? 0) + dt : 0; const L = this.leanT > (rhythm ? 0.4 : 0.1) || o.walk ? lean : 0, T = this.heldT > 0.38 || o.walk ? tw : 0, want = Math.abs(L) > Math.abs(T) ? L : T, mag = Math.max(0, Math.abs(want) - dead); const tgt = Math.sign(want) * Math.min(1, mag * 1.5 * sens.turn) ** 0.85; this.turnS += (tgt - this.turnS) * ease(0.11); o.turn = Math.abs(this.turnS) < 0.04 ? 0 : this.turnS; I.turn = o.turn;
    // ---- jump and roll: quick moves only, slow slouching does nothing ----
    const lift = (B.cy - b.cy) / B.sw; if (this.jumpArm && lift > 0.2 / sens.jump && b.vy > 0.7) { o.jump = true; this.jumpArm = false; } if (lift < 0.08) this.jumpArm = true;
    const drop = 1 - b.neck / B.neck; if (this.rollArm && drop > 0.5 / sens.roll) { o.roll = true; this.rollArm = false; } if (drop < 0.22) this.rollArm = true;
    // ---- you slowly settle in your chair: the centre follows while you rest ----
    this.calm = o.walk || Math.abs(want) > dead * 0.9 || I.swing > 0.45 ? 0 : this.calm + dt; if (this.calm > 2) for (const k of ['yaw', 'tilt', 'cx', 'cy', 'neck']) B[k] += (b[k] - B[k]) * ease(9);
    I.state = o.roll ? 'Roll' : o.jump ? 'Jump' : o.walk === 2 ? 'Running' : o.walk ? 'Walking' : o.turn ? (o.turn > 0 ? 'Turning right' : 'Turning left') : I.swing > 0.7 ? 'Keep rocking...' : 'Ready';
  }

  // sit straight and still for two seconds; returns 0..1
  calibrate(dt) {
    if (!this.body || !this.out.seen) { this.cal = null; return 0; } const b = this.body, c = this.cal ??= { t: 0, n: 0, s: {}, p: { ...b } }, moved = Math.abs(b.yaw - c.p.yaw) / 8 + Math.abs(b.cx - c.p.cx) / b.sw * 4 + Math.abs(b.cy - c.p.cy) / b.sw * 4; for (const k of ['yaw', 'cx', 'cy']) c.p[k] += (b[k] - c.p[k]) * 0.2; this.calMsg = Math.abs(b.tilt) > 11 ? 'Level your shoulders' : b.sw < 0.17 ? 'Come a little closer' : b.sw > 0.95 ? 'Move back a little' : moved > 0.9 ? 'Hold still...' : 'Perfect, stay like that';
    if (this.calMsg !== 'Perfect, stay like that') { c.t = Math.max(0, c.t - dt * 1.5); if (!c.t) { c.n = 0; c.s = {}; } return c.t / 2; } c.t += dt; c.n++; for (const k of ['sw', 'cx', 'cy', 'tilt', 'neck', 'yaw']) c.s[k] = (c.s[k] ?? 0) + b[k]; if (c.t < 2) return c.t / 2; this.base = Object.fromEntries(Object.entries(c.s).map(([k, x]) => [k, x / c.n])); this.cal = null; const keep = this.body; this.resetMotion(); this.body = keep; return 1;
  }
  recalibrate() { this.base = null; this.cal = null; this.out.walk = 0; this.out.turn = 0; }

  drawPreview(g, w, h) {
    const v = this.video, I = this.out.info; g.save(); g.clearRect(0, 0, w, h); g.translate(w, 0); g.scale(-1, 1); if (v.readyState >= 2) { const s = Math.max(w / v.videoWidth, h / v.videoHeight); this.pv = [s, (w - v.videoWidth * s) / 2, (h - v.videoHeight * s) / 2]; g.drawImage(v, this.pv[1], this.pv[2], v.videoWidth * s, v.videoHeight * s); } g.restore(); if (!this.pv) return; g.fillStyle = 'rgba(12,16,24,.28)'; g.fillRect(0, 0, w, h); const [s, ox, oy] = this.pv, lm = this.lm, P = (x, y) => [w - (x * v.videoWidth * s + ox), y * v.videoHeight * s + oy];
    if (lm) { g.lineCap = 'round'; g.lineWidth = 3; g.strokeStyle = this.out.seen ? 'rgba(232,196,120,.95)' : 'rgba(255,90,70,.9)'; g.beginPath(); for (const [a, b] of [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16]]) if (lm[a].visibility > 0.4 && lm[b].visibility > 0.4) { g.moveTo(...P(lm[a].x, lm[a].y)); g.lineTo(...P(lm[b].x, lm[b].y)); } g.stroke(); const [hx, hy] = P(lm[0].x, lm[0].y); g.beginPath(); g.arc(hx, hy, h * 0.1, 0, 7); g.stroke(); }
    for (const q of this.hands.values()) { const x = q.palm.x * s - ox * 0 + (w - v.videoWidth * s) / 2, y = q.palm.y * s + oy, r = h * 0.075; g.fillStyle = q.lit ? 'rgba(255,130,40,.55)' : 'rgba(255,255,255,.25)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.strokeStyle = '#ffb35a'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, r, -1.57, -1.57 + 6.283 * Math.min(1, q.fist ? q.charge / 0.5 : q.lit ? 1 : 0)); g.stroke(); }
    // turn gauge along the bottom
    g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(w * 0.2, h - 7, w * 0.6, 3); g.fillStyle = '#ffce7a'; const k = I.turn * w * 0.3; g.fillRect(w / 2 + Math.min(0, k), h - 8, Math.abs(k) + 2, 5);
  }
}
