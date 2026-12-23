// Background worker: finds one thing (the body or the hands) in camera pictures, so the game never waits for it.
// The body runs on the processor and the hands on the graphics chip, so they do not wait for each other.
const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14', MODELS = 'https://storage.googleapis.com/mediapipe-models/';
const KIND = {
  body: ['PoseLandmarker', MODELS + 'pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task', { numPoses: 1, minPoseDetectionConfidence: 0.4, minPosePresenceConfidence: 0.45, minTrackingConfidence: 0.45 }],
  hands: ['HandLandmarker', MODELS + 'hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task', { numHands: 2, minHandDetectionConfidence: 0.35, minHandPresenceConfidence: 0.4, minTrackingConfidence: 0.4 }],
};
// Every camera and every room is different, so the light on you is measured all the time and each picture gets the brightness, contrast and
// colour it needs before it is read (like the face light meter in a phone camera). A well lit picture stays as it is: that reads best.
// While nothing is found the other settings are tried in turn, and the one that works is kept.
// A setting: [brightness the skin should have (0-255), spread from its dark to its light parts, blur against camera noise, 'face' = measured
// on the face, else on the hand]; null = the plain picture. Chosen by testing on 11 kinds of cameras, for finding hands and for reading a fist
// as a fist: too much blur finds the hand but loses the fingers.
const LOOKS = { hands: [[190, 210, 0, 'face'], [130, 80, 1], null, [165, 210, 0.8, 'face']], body: [[185, 180, 0, 'face'], null, [150, 60, 2, 'face'], [165, 180, 0, 'face']] };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), paper = () => { const c = new OffscreenCanvas(4, 4); return c.getContext('2d', { alpha: false }); }, sheet = (g, f) => { if (g.canvas.width !== f.width || g.canvas.height !== f.height) { g.canvas.width = f.width; g.canvas.height = f.height; return true; } };
const tiny = new OffscreenCanvas(20, 20).getContext('2d', { willReadFrequently: true }), one = paper(), two = paper(), three = paper(), lights = {}; let good = 0, miss = 0, count = 0, own = null, light = null, fresh = true, lit = null, found = false; // found: this setting read a hand just now, so a few missed pictures do not change it
function measure(name, f, [x, y, w, h]) { // light on one spot: dark, middle and light parts, and its colour
  const W = f.width, H = f.height; tiny.clearRect(0, 0, 20, 20); tiny.drawImage(f, clamp(x, 0, 0.95) * W, clamp(y, 0, 0.95) * H, Math.max(4, w * W), Math.max(4, h * H), 0, 0, 20, 20); const d = tiny.getImageData(0, 0, 20, 20).data, a = [], c = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { a.push(d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11); for (let q = 0; q < 3; q++) c[q] += d[i + q]; } if (a.length < 40) return; a.sort((p, q) => p - q);
  const at = q => a[a.length * q | 0], n = { lo: at(0.1), mid: at(0.5), hi: at(0.9), r: c[0] / a.length, g: c[1] / a.length, b: c[2] / a.length }, l = lights[name]; if (!l) lights[name] = n; else { const e = name === 'own' || name === 'spot' || Math.abs(n.mid - l.mid) > 40 ? 0.5 : 0.12; for (const k in n) l[k] += (n[k] - l[k]) * e; } /* steady for the body: a correction that jumps looks like a movement */ lights[name].at = count;
}
function correct(f, face, spot) {
  const spots = { own, spot, face, middle: face ? null : [0.25, 0.2, 0.5, 0.7] }; if (count % 6 === 0 || (own && !lights.own) || (spot && !lights.spot)) for (const k in spots) if (spots[k]) measure(k, f, spots[k]); else delete lights[k]; count++;
  // a well lit person needs no change (that reads moves and finger shapes most exactly); in any other light the correction is used at once
  if (lights.face) { const m = lights.face.mid, now = m > (lit ? 116 : 124) && m < (lit ? 212 : 204); if (now !== lit) { lit = now; good = lit ? LOOKS[kind].indexOf(null) : 0; miss = 0; found = false; } }
  const L = LOOKS[kind], step = kind === 'hands' ? (found ? Math.max(0, miss - 3) : miss) : miss >> 1, i = (good + step) % L.length, list = kind === 'hands' ? ['own', 'spot', 'face', 'middle'] : ['face', 'middle'], have = list.filter(k => lights[k]); correct.i = i; light = lights.face ?? lights.middle; if (!have.length || !L[i]) { fresh = true; return f; }
  const [want, spread, blur, where] = L[i], l = where === 'face' ? light ?? lights[have[0]] : lights[have[(step / L.length | 0) % have.length]]; // a full round without success: measure somewhere else
  // in dim light a few pictures are blended while a hand is searched: less noise
  if (sheet(one, f)) fresh = true; one.globalAlpha = kind !== 'hands' || fresh || l.mid > 125 ? 1 : miss ? 0.4 : 0.75; one.drawImage(f, 0, 0); one.globalAlpha = 1; fresh = false; let src = one.canvas, k = 1;
  // colour: skin is a little red. Under a very blue or orange lamp it is not, so the lamp is taken out
  const rg = l.r / Math.max(1, l.g), bg = l.b / Math.max(1, l.g), R = clamp(rg, 1.15, 1.45) / Math.max(0.1, rg), B = clamp(bg, 0.7, 1) / Math.max(0.1, bg), top = Math.max(R, 1, B); if (top / Math.min(R, 1, B) > 1.04) { sheet(three, f); three.globalCompositeOperation = 'copy'; three.drawImage(src, 0, 0); three.globalCompositeOperation = 'multiply'; three.fillStyle = `rgb(${[R, 1, B].map(v => Math.round(v / top * 255)).join(',')})`; three.fillRect(0, 0, f.width, f.height); src = three.canvas; k = (0.3 * l.r * R + 0.59 * l.g + 0.11 * l.b * B) / Math.max(1, 0.3 * l.r + 0.59 * l.g + 0.11 * l.b) / top; }
  const slope = clamp(spread / Math.max(4, (l.hi - l.lo) * k), 0.8, 6), b = want / 255 - slope * l.mid * k / 255, c = Math.max(0.1, 1 - 2 * b); sheet(two, f); two.filter = `blur(${(blur * f.width / 640).toFixed(2)}px) brightness(${(slope / c).toFixed(3)}) contrast(${c.toFixed(3)})`; two.drawImage(src, 0, 0); return two.canvas;
}
// shoulders wide enough and about level, head above them
const person = (l, f) => { const w = Math.abs(l[11].x - l[12].x) * f.width, h = Math.abs(l[11].y - l[12].y) * f.height; return w > f.width * 0.09 && h < w && l[0].y < Math.max(l[11].y, l[12].y); };
const blank = new OffscreenCanvas(320, 240); blank.getContext('2d').fillRect(0, 0, 320, 240);
let kind, lib, files, find, last = 0;
const build = delegate => { const [cls, modelAssetPath, opt] = KIND[kind]; return lib[cls].createFromOptions(files, { baseOptions: { modelAssetPath, delegate }, runningMode: 'VIDEO', ...opt }); };
onmessage = async ({ data: m }) => {
  if (m.kind) {
    kind = m.kind; try { lib = await import(CDN + '/vision_bundle.mjs'); files = await lib.FilesetResolver.forVisionTasks(CDN + '/wasm'); const way = kind === 'body' ? ['CPU', 'GPU'] : ['GPU', 'CPU']; try { find = await build(way[0]); } catch { find = await build(way[1]); } for (let i = 1; i < 4; i++) find.detectForVideo(blank, last = i); /* the first look is slow: do it now */ postMessage({ ready: true }); } catch (e) { postMessage({ fail: String(e?.message ?? e) }); } return;
  }
  const t0 = performance.now(); let r = null; try { last = Math.max(last + 1, Math.round(m.t * 1000)); r = find.detectForVideo(correct(m.f, m.face, m.spot), last); if (kind === 'body' && r.landmarks[0] && !person(r.landmarks[0], m.f)) { r = { landmarks: [] }; find.detectForVideo(blank, ++last); /* it follows something that is no person: let go and look again */ } if (r.landmarks.length) { good = correct.i; miss = 0; found = true; } else if (++miss > 12) found = false; if (kind === 'hands') { const h = r.landmarks[0]; if (h) { const x = h.map(p => p.x), y = h.map(p => p.y), u = Math.min(...x), v = Math.min(...y), w = Math.max(...x) - u, q = Math.max(...y) - v; own = [u + w * 0.2, v + q * 0.2, w * 0.6, q * 0.6]; } else if (miss > 4) { own = null; delete lights.own; } } } catch (e) { postMessage({ warn: String(e?.message ?? e) }); }
  m.f.close(); const ms = performance.now() - t0;
  postMessage({ t: m.t, ms, look: correct.i, light, r: r && (kind === 'body' ? { landmarks: r.landmarks?.[0]?.slice(0, 21) ?? null } : { landmarks: r.landmarks, worldLandmarks: r.worldLandmarks, handedness: r.handedness.map(h => h[0]?.categoryName) }) });
};
