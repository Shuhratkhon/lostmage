import { FilesetResolver, HandLandmarker } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs';
import { Hand } from './gestures.js';
import { Fx, cam } from './fire.js';

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');
const video = document.getElementById('cam');
const hud = document.getElementById('hud');
const help = document.getElementById('help');
const goBtn = document.getElementById('go');

let W = 0, H = 0, debug = false, flip = 1;
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  W = canvas.width = Math.round(innerWidth * dpr);
  H = canvas.height = Math.round(innerHeight * dpr);
  cam.set(W, H);
}
addEventListener('resize', resize); resize();
addEventListener('keydown', e => {
  if (e.key === 'd' || e.key === 'D') debug = !debug;
  if (e.key === 'f' || e.key === 'F') flip = -flip; // beam comes out of the back of the hand? flip it
  if (e.key === 'h' || e.key === 'H') help.style.display = help.style.display === 'none' ? '' : 'none';
});

const fx = new Fx();
const hands = new Map();
let landmarker, lastVT = -1, results = null;
let clash = { d: 0, cd: 0, t: 0 }, handId = 0;
// points a fist burns from: knuckles, finger joints, thumb, back of hand
const FIST_PTS = [5, 9, 13, 17, 6, 10, 14, 18, 3, 4, 0];

goBtn.onclick = async () => {
  goBtn.disabled = true; goBtn.textContent = 'Loading...';
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    video.srcObject = stream; await video.play();
    const files = await FilesetResolver.forVisionTasks(WASM);
    const opts = { baseOptions: { modelAssetPath: MODEL, delegate: 'GPU' }, runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: 0.7, minHandPresenceConfidence: 0.7, minTrackingConfidence: 0.6 };
    try { landmarker = await HandLandmarker.createFromOptions(files, opts); }
    catch { opts.baseOptions.delegate = 'CPU'; landmarker = await HandLandmarker.createFromOptions(files, opts); }
    document.getElementById('start').remove();
  } catch (err) {
    goBtn.disabled = false; goBtn.textContent = 'Try again';
    alert('Could not start: ' + err.message);
  }
};

// camera frame -> screen ("cover" fit, mirrored)
function layout() {
  const vw = video.videoWidth || 1280, vh = video.videoHeight || 720;
  const s = Math.max(W / vw, H / vh), dw = vw * s, dh = vh * s;
  return { ox: (W - dw) / 2, oy: (H - dh) / 2, dw, dh };
}

let last = performance.now(), fpsAvg = 60;
function frame(nowMs) {
  const dt = Math.min(0.05, (nowMs - last) / 1000); last = nowMs;
  fpsAvg += (1 / Math.max(dt, 1e-3) - fpsAvg) * 0.05;
  const now = nowMs / 1000;
  const L = layout();

  // shake the whole picture after explosions
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  const sh = fx.shake * fx.shake * 30, shx = (Math.random() - 0.5) * sh, shy = (Math.random() - 0.5) * sh;
  ctx.translate(shx, shy);

  if (video.readyState >= 2) {
    ctx.save(); ctx.translate(W, 0); ctx.scale(-1, 1);
    ctx.drawImage(video, L.ox, L.oy, L.dw, L.dh);
    ctx.restore();
    ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(0, 0, W, H); // darker so fire pops
  }

  // hand tracking (only when the camera has a new frame)
  const events = [];
  if (landmarker && video.readyState >= 2 && video.currentTime !== lastVT) {
    lastVT = video.currentTime;
    results = landmarker.detectForVideo(video, nowMs);
    // match each detected hand to the nearest tracked hand (labels can flicker, positions don't)
    const seen = new Set();
    results.landmarks.forEach((lm, i) => {
      const wl = results.worldLandmarks?.[i];
      if (!wl) return;
      const pts = lm.map(q => ({ x: W - (L.ox + q.x * L.dw), y: L.oy + q.y * L.dh }));
      const c = { x: (pts[0].x + pts[9].x) / 2, y: (pts[0].y + pts[9].y) / 2 };
      let best = null, bd = Infinity;
      for (const h of hands.values()) {
        if (seen.has(h)) continue;
        const d = Math.hypot(h.palm.x - c.x, h.palm.y - c.y);
        if (d < Math.max(3 * h.size, H * 0.25) && d < bd) { bd = d; best = h; }
      }
      if (!best) { best = new Hand('hand' + (++handId)); hands.set(best.key, best); }
      seen.add(best);
      best.update(pts, wl, results.handedness[i]?.[0]?.categoryName, now, events, flip);
    });
    for (const [k, h] of [...hands]) if (!seen.has(h) && now - h.lastT > 0.3) hands.delete(k);
    checkClash(now);
  }

  for (const e of events) {
    if (e.type === 'snap') fx.snap(e.x, e.y, e.size, e.power);
    if (e.type === 'bomb') fx.launch(e, 'bomb');
    if (e.type === 'fireball') fx.launch(e, 'ball');
  }

  // continuous fire on each hand
  const list = [...hands.values()];
  for (const h of list) {
    if (now - h.lastT > 0.15 || !h.ready) continue; // hand briefly lost / just appeared
    const { x, y } = h.palm, s = h.size;
    if (h.beam && h.poseT > 0 && h.dir) {
      // beam in 3D: starts just in front of the palm, goes where the palm faces
      const z = cam.depth(s), P = cam.world(x, y, z), k = s * z / cam.f;
      const P0 = { x: P.x + h.dir.x * k * 0.3, y: P.y + h.dir.y * k * 0.3, z: P.z + h.dir.z * k * 0.3 };
      const b = fx.beam(P0, h.dir, k * 0.32 * Math.sqrt(h.power), h.power, dt);
      fx.flame(x, y - s * 0.1, s * 0.5, h.power, 160, dt);
      // beam feeds the other hand's fire and flying fireballs
      for (const o of list) {
        if (o === h || o.beam) continue;
        const oz = cam.depth(o.size);
        if (near3(b, cam.world(o.palm.x, o.palm.y, oz), o.size * oz / cam.f)) o.feed = Math.min(2, o.feed + dt * 1.5);
      }
      for (const p of fx.proj) if (near3(b, p, p.rw * 1.5)) { p.power = Math.min(4, p.power + dt * 2); p.rw *= 1 + dt * 0.6; }
    } else if (h.fist && h.lit) {
      // the whole fist burns: small flames from every knuckle and joint
      const c = Math.min(1, h.charge / 0.5), k = 1 + c * 0.35;
      for (const i of FIST_PTS) fx.flame(h.p[i].x, h.p[i].y, s * 0.42 * k, h.power, 75, dt);
      fx.flame(x, y - s * 0.3, s * 0.8 * k, h.power, 200, dt);
      fx.glow(x, y, s * (1.3 + c * 0.6), 0.16 + c * 0.25);
      if (c >= 1 && Math.random() < dt * 25) fx.sparkBurst(x, y - s * 0.3, s * 0.5, 1, { vmin: 0.5, vmax: 1.5, g: -s * 2, wig: s * 2 });
    } else if (h.pose === 'open' && h.flame > 0.05) {
      fx.flame(x, y - s * 0.25, s * 0.8 * h.flame, h.power, 360, dt);
      fx.glow(x, y, s * 1.1 * h.flame, 0.14);
    }
  }

  fx.update(dt);
  fx.draw(ctx, shx, shy);

  if (debug && results) drawDebug(list);
  hud.textContent = `${fpsAvg.toFixed(0)} fps   particles ${fx.count}` + (debug ? '\n' + list.map(h =>
    `${h.key}: ${h.pose.toUpperCase()}${h.lit ? ' (lit)' : ''}  bend ${h.flex.map(f => f.toFixed(0)).join('/')}  joints ${h.bendPD.map(f => f.toFixed(0)).join('/')}  knuckles ${h.knuckle.map(f => f.toFixed(0)).join('/')} thumb ${h.thumbFlex.toFixed(0)}  palmSide ${h.side.toFixed(1)}  dir ${h.dir ? [h.dir.x, h.dir.y, h.dir.z].map(v => v.toFixed(1)).join(',') : '-'}  speed ${(h.speed / h.size).toFixed(1)}  power ${h.power.toFixed(2)}  charge ${h.charge.toFixed(2)}`).join('\n') : '');
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// is 3D point p within r of beam b?
function near3(b, p, r) {
  const v = { x: p.x - b.P.x, y: p.y - b.P.y, z: p.z - b.P.z }, t = v.x * b.d.x + v.y * b.d.y + v.z * b.d.z;
  if (t < 0 || t > b.L) return false;
  return Math.hypot(v.x - b.d.x * t, v.y - b.d.y * t, v.z - b.d.z * t) < r + b.w;
}

// two fists hitting each other -> explosion
function checkClash(now) {
  const hs = [...hands.values()];
  const dt = clash.t ? now - clash.t : 0.033; clash.t = now;
  clash.cd = Math.max(0, clash.cd - dt);
  if (hs.length !== 2 || !hs[0].fist || !hs[1].fist) { clash.d = 0; return; }
  const [a, b] = hs, d = Math.hypot(a.palm.x - b.palm.x, a.palm.y - b.palm.y), s = (a.size + b.size) / 2;
  const closing = clash.d ? (clash.d - d) / Math.max(dt, 0.016) : 0;
  clash.d = d;
  if (clash.cd <= 0 && d < 1.5 * s && closing > 5 * s) {
    fx.explode((a.palm.x + b.palm.x) / 2, (a.palm.y + b.palm.y) / 2, s * 1.1, (a.power + b.power) / 2);
    clash.cd = 0.5;
  }
}

const BONES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
function drawDebug(list) {
  ctx.strokeStyle = 'rgba(0,255,200,0.7)'; ctx.fillStyle = '#0fc'; ctx.lineWidth = 2;
  for (const h of list) {
    ctx.beginPath();
    for (const [a, b] of BONES) { ctx.moveTo(h.p[a].x, h.p[a].y); ctx.lineTo(h.p[b].x, h.p[b].y); }
    ctx.stroke();
    for (const q of h.p) ctx.fillRect(q.x - 3, q.y - 3, 6, 6);
  }
}
