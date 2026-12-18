// Webcam -> game controls. Runs MediaPipe Pose (body) and Hands (spells) on the same video.
// The video never leaves the device.
//
// Body (sitting at the desk), all measured against the calibration pose:
//   walk / run : shoulders twist back and forth (left forward while right goes back),
//                at least ~2 swings; faster swings = run
//   turn       : lean the upper body left / right (shoulder line tilt + sideways shift)
//   jump       : lift the body up quickly
//   roll       : lower the head to show its top, then come back up
// Hands: the Fire prototype's gesture reader (fist, punch, fling, beam, snap).
import { FilesetResolver, PoseLandmarker, HandLandmarker } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs';
import { Hand } from '../src/gestures.js';

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const POSE = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const HANDS = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export const sens = { walk: 1, turn: 1, jump: 1, roll: 1, dead: 1 }; // settings sliders (1 = normal)

export class Tracker {
  constructor(video) {
    this.video = video;
    this.ready = false;
    this.body = null;          // latest body reading (normalised, mirrored)
    this.base = null;          // calibration
    this.hands = new Map(); this.handId = 0;
    this.out = { walk: 0, turn: 0, jump: false, roll: false, events: [], seen: false };
    this.twist = []; this.swings = []; this.lastSwingSign = 0; this.punchT = -9;
    this.jumpArm = true; this.rollArm = true; this.lastVT = -1;
    this.pose = null; this.lm = null;
  }

  async start() {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 540 } }, audio: false });
    this.video.srcObject = stream; await this.video.play();
    const files = await FilesetResolver.forVisionTasks(WASM);
    const make = async (Cls, path, extra) => {
      const o = { baseOptions: { modelAssetPath: path, delegate: 'GPU' }, runningMode: 'VIDEO', ...extra };
      try { return await Cls.createFromOptions(files, o); } catch { o.baseOptions.delegate = 'CPU'; return Cls.createFromOptions(files, o); }
    };
    [this.poser, this.handr] = await Promise.all([
      make(PoseLandmarker, POSE, { numPoses: 1, minPoseDetectionConfidence: 0.6, minTrackingConfidence: 0.6 }),
      make(HandLandmarker, HANDS, { numHands: 2, minHandDetectionConfidence: 0.7, minHandPresenceConfidence: 0.7, minTrackingConfidence: 0.6 }),
    ]);
    this.ready = true;
  }

  // call every animation frame; returns this.out
  update(nowMs) {
    const o = this.out; o.jump = false; o.roll = false; o.events = [];
    const v = this.video;
    if (!this.ready || v.readyState < 2 || v.currentTime === this.lastVT) return o;
    this.lastVT = v.currentTime;
    const now = nowMs / 1000;
    const W = v.videoWidth, H = v.videoHeight;

    // ---- body ----
    const pr = this.poser.detectForVideo(v, nowMs);
    const lm = pr.landmarks?.[0], wl = pr.worldLandmarks?.[0];
    this.lm = lm;
    o.seen = !!(lm && lm[11].visibility > 0.5 && lm[12].visibility > 0.5);
    if (o.seen) {
      // mirrored so "left" on screen is the player's left
      const m = i => ({ x: 1 - lm[i].x, y: lm[i].y, z: lm[i].z });
      const Ls = m(11), Rs = m(12), nose = m(0);
      const sw = Math.hypot(Ls.x - Rs.x, Ls.y - Rs.y);
      const cx = (Ls.x + Rs.x) / 2, cy = (Ls.y + Rs.y) / 2;
      // tilt: positive = leaning to the player's right (right shoulder lower)
      const tilt = Math.atan2(Rs.y - Ls.y, Math.abs(Rs.x - Ls.x) || 1e-3) * 57.3 * Math.sign(Ls.x - Rs.x || 1);
      // twist from the 3D world points (metres): which shoulder is closer to the camera
      const twist = wl ? (wl[11].z - wl[12].z) : (lm[11].z - lm[12].z);
      this.body = { sw, cx, cy, tilt, twist, neck: cy - nose.y, t: now };
    }
    if (this.body && this.base) this.readBody(now);

    // ---- hands ----
    const hr = this.handr.detectForVideo(v, nowMs);
    const seen = new Set();
    hr.landmarks.forEach((lmk, i) => {
      const w = hr.worldLandmarks?.[i]; if (!w) return;
      const pts = lmk.map(q => ({ x: (1 - q.x) * W, y: q.y * H }));
      const c = { x: (pts[0].x + pts[9].x) / 2, y: (pts[0].y + pts[9].y) / 2 };
      let best = null, bd = Infinity;
      for (const h of this.hands.values()) { if (seen.has(h)) continue; const d = Math.hypot(h.palm.x - c.x, h.palm.y - c.y); if (d < Math.max(3 * h.size, H * 0.25) && d < bd) { bd = d; best = h; } }
      if (!best) { best = new Hand('hand' + (++this.handId)); this.hands.set(best.key, best); }
      seen.add(best);
      const n0 = o.events.length;
      best.update(pts, w, hr.handedness[i]?.[0]?.categoryName, now, o.events);
      best.side2 = best.palm.x < W / 2 ? "L" : "R";
      for (let k = n0; k < o.events.length; k++) o.events[k].hand = best.side2;
    });
    for (const [k, h] of [...this.hands]) if (!seen.has(h) && now - h.lastT > 0.3) this.hands.delete(k);
    // a fast arm move is a punch: shoulder sway around it is ignored
    for (const h of this.hands.values()) if (h.speed > 6 * h.size) this.punchT = now;
    return o;
  }

  readBody(now) {
    const b = this.body, B = this.base, o = this.out;
    const dz = sens.dead;
    // turn: lean angle and sideways shift, both against calibration
    const lean = (b.tilt - B.tilt) / 14 + ((b.cx - B.cx) / B.sw) / 0.45;
    const dead = 0.25 * dz;
    o.turn = Math.abs(lean) < dead ? 0 : Math.max(-1, Math.min(1, (lean - Math.sign(lean) * dead) * 1.4 * sens.turn));

    // walk: count twist swings (sign changes of the twist around its recent mean, big enough)
    this.twist.push({ t: now, v: b.twist });
    while (this.twist.length && now - this.twist[0].t > 1.6) this.twist.shift();
    const vals = this.twist.map(s => s.v), mean = vals.reduce((a, c) => a + c, 0) / vals.length;
    const amp = Math.max(...vals) - Math.min(...vals);
    const need = 0.05 * B.swM / sens.walk; // metres of shoulder depth change
    const d = b.twist - mean;
    if (now - this.punchT > 0.4 && Math.abs(d) > need * 0.35) {
      const sg = Math.sign(d);
      if (sg !== this.lastSwingSign) { this.lastSwingSign = sg; if (amp > need) this.swings.push(now); }
    }
    this.swings = this.swings.filter(t => now - t < 1.6);
    const n = this.swings.length;
    const lastGap = n ? now - this.swings[n - 1] : 9;
    if (n >= 2 && lastGap < 0.9) {
      const rate = (n - 1) / Math.max(0.2, this.swings[n - 1] - this.swings[0]); // swings per second
      o.walk = rate > 2.6 ? 2 : 1;
    } else o.walk = 0;

    // jump: body lifted quickly
    const lift = (B.cy - b.cy) / B.sw;
    if (this.jumpArm && lift > 0.22 / sens.jump) { o.jump = true; this.jumpArm = false; }
    if (lift < 0.08) this.jumpArm = true;
    // roll: head lowered (nose drops toward the shoulder line), then back up
    const drop = 1 - b.neck / B.neck;
    if (this.rollArm && drop > 0.55 / sens.roll) { o.roll = true; this.rollArm = false; }
    if (drop < 0.25) this.rollArm = true;
  }

  // sit straight: average the body for a while; returns progress 0..1, true when done
  calibrate(dt) {
    if (!this.body) return 0;
    this.cal = this.cal ?? { n: 0, t: 0, s: { sw: 0, cx: 0, cy: 0, tilt: 0, neck: 0, swM: 0 } };
    const c = this.cal, b = this.body;
    if (!this.out.seen || Math.abs(b.tilt) > 10) { c.t = Math.max(0, c.t - dt); return c.t / 3; }
    c.t += dt; c.n++;
    for (const k of ['sw', 'cx', 'cy', 'tilt', 'neck']) c.s[k] += b[k];
    if (c.t >= 3) {
      const s = c.s; this.base = { sw: s.sw / c.n, cx: s.cx / c.n, cy: s.cy / c.n, tilt: s.tilt / c.n, neck: s.neck / c.n, swM: 1 };
      this.cal = null; return 1;
    }
    return c.t / 3;
  }
  recalibrate() { this.base = null; this.cal = null; }

  // small mirrored preview with the body points
  drawPreview(ctx, w, h) {
    const v = this.video;
    ctx.save(); ctx.clearRect(0, 0, w, h);
    ctx.translate(w, 0); ctx.scale(-1, 1);
    if (v.readyState >= 2) ctx.drawImage(v, 0, 0, w, h);
    ctx.restore();
    const lm = this.lm; if (!lm) return;
    ctx.fillStyle = '#5fb0ff'; ctx.strokeStyle = 'rgba(95,176,255,.8)'; ctx.lineWidth = 2;
    const P = i => [(1 - lm[i].x) * w, lm[i].y * h];
    ctx.beginPath(); for (const [a, b] of [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24]]) { if (lm[a].visibility < 0.4 || lm[b].visibility < 0.4) continue; ctx.moveTo(...P(a)); ctx.lineTo(...P(b)); } ctx.stroke();
    for (const i of [0, 11, 12, 13, 14, 15, 16]) { const [x, y] = P(i); ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#ff8a3a';
    for (const hd of this.hands.values()) { const x = hd.palm.x / v.videoWidth * w, y = hd.palm.y / v.videoHeight * h; ctx.beginPath(); ctx.arc(x, y, hd.fist ? 6 : 4, 0, 7); ctx.fill(); }
  }
}
