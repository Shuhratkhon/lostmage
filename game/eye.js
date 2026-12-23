// Background worker: finds one thing (the body or the hands) in camera pictures, so the game never waits for it.
// The body runs on the processor and the hands on the graphics chip, so they do not wait for each other.
const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14', MODELS = 'https://storage.googleapis.com/mediapipe-models/';
const KIND = {
  body: ['PoseLandmarker', MODELS + 'pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task', { numPoses: 1, minPoseDetectionConfidence: 0.4, minPosePresenceConfidence: 0.45, minTrackingConfidence: 0.45 }],
  hands: ['HandLandmarker', MODELS + 'hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task', { numHands: 2, minHandDetectionConfidence: 0.35, minHandPresenceConfidence: 0.4, minTrackingConfidence: 0.4 }],
};
// In a dark room or in front of a bright window, bodies and hands are often not found in the plain picture. So it is brightened first, like a
// phone camera does: the dark parts (you) are lifted to a fixed brightness. While nothing is found, a bit less, a bit more and the plain
// picture are tried in turn, and what works is kept. In dim light the last pictures are blended while searching for a hand (less noise).
const LOOKS = [1, 0.82, 1.15, 0]; let mix = null, mg = null, fresh = true; let good = 0, miss = 0, seenN = 0, dark = 0, cv = null, pen = null; const tiny = new OffscreenCanvas(32, 24), tg = tiny.getContext('2d', { willReadFrequently: true });
const measure = f => { tg.drawImage(f, 0, 0, 32, 24); const d = tg.getImageData(0, 0, 32, 24).data, a = []; for (let i = 0; i < d.length; i += 4) a.push(d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11); a.sort((x, y) => x - y); let s = 0; const n = a.length * 0.3 | 0; for (let i = n >> 2; i < n; i++) s += a[i]; s /= n - (n >> 2); dark = dark ? dark + (s - dark) * 0.5 : s; };
const brighten = f => {
  if (seenN++ % 12 === 0) measure(f); const k = miss / 3 | 0, i = k % 2 ? (good + 1 + (k >> 1) % (LOOKS.length - 1)) % LOOKS.length : good; brighten.i = i; if (!LOOKS[i]) return f; if (cv?.width !== f.width || cv.height !== f.height) { cv = new OffscreenCanvas(f.width, f.height); pen = cv.getContext('2d', { alpha: false }); }
  let from = f; if (kind === 'hands' && dark < 100) { if (mix?.width !== f.width || mix.height !== f.height) { mix = new OffscreenCanvas(f.width, f.height); mg = mix.getContext('2d', { alpha: false }); fresh = true; } mg.globalAlpha = fresh ? 1 : miss ? 0.36 : 0.75; mg.drawImage(f, 0, 0); fresh = false; from = mix; }
  const up = Math.min(3.2, Math.max(1, 115 / Math.max(8, dark)) * LOOKS[i]); pen.filter = `brightness(${up.toFixed(2)}) contrast(${up > 1.15 ? 1.45 : 1.15})`; pen.drawImage(from, 0, 0); return cv;
};
// shoulders wide enough and about level, head above them
const person = (l, f) => { const w = Math.abs(l[11].x - l[12].x) * f.width, h = Math.abs(l[11].y - l[12].y) * f.height; return w > f.width * 0.09 && h < w && l[0].y < Math.max(l[11].y, l[12].y); };
const blank = new OffscreenCanvas(320, 240); blank.getContext('2d').fillRect(0, 0, 320, 240);
let kind, lib, files, find, last = 0;
const build = delegate => { const [cls, modelAssetPath, opt] = KIND[kind]; return lib[cls].createFromOptions(files, { baseOptions: { modelAssetPath, delegate }, runningMode: 'VIDEO', ...opt }); };
onmessage = async ({ data: m }) => {
  if (m.kind) {
    kind = m.kind; try { lib = await import(CDN + '/vision_bundle.mjs'); files = await lib.FilesetResolver.forVisionTasks(CDN + '/wasm'); const way = kind === 'body' ? ['CPU', 'GPU'] : ['GPU', 'CPU']; try { find = await build(way[0]); } catch { find = await build(way[1]); } for (let i = 1; i < 4; i++) find.detectForVideo(blank, last = i); /* the first look is slow: do it now */ postMessage({ ready: true }); } catch (e) { postMessage({ fail: String(e?.message ?? e) }); } return;
  }
  const t0 = performance.now(); let r = null; try { last = Math.max(last + 1, Math.round(m.t * 1000)); r = find.detectForVideo(brighten(m.f), last); if (kind === 'body' && r.landmarks[0] && !person(r.landmarks[0], m.f)) { r = { landmarks: [] }; find.detectForVideo(blank, ++last); /* it follows something that is no person: let go and look again */ } if (r.landmarks.length) { good = brighten.i; miss = 0; } else miss++; } catch (e) { postMessage({ warn: String(e?.message ?? e) }); }
  m.f.close(); const ms = performance.now() - t0;
  postMessage({ t: m.t, ms, look: brighten.i, dark, r: r && (kind === 'body' ? { landmarks: r.landmarks?.[0]?.slice(0, 17) ?? null } : { landmarks: r.landmarks, worldLandmarks: r.worldLandmarks, handedness: r.handedness.map(h => h[0]?.categoryName) }) });
};
