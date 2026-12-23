// Background worker: finds one thing (the body or the hands) in camera pictures, so the game never waits for it.
// The body runs on the processor and the hands on the graphics chip, so they do not wait for each other.
const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14', MODELS = 'https://storage.googleapis.com/mediapipe-models/';
const KIND = {
  body: ['PoseLandmarker', MODELS + 'pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task', { numPoses: 1, minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5 }],
  hands: ['HandLandmarker', MODELS + 'hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task', { numHands: 2, minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.45, minTrackingConfidence: 0.4 }],
};
let kind, lib, files, find, last = 0;
const build = delegate => { const [cls, modelAssetPath, opt] = KIND[kind]; return lib[cls].createFromOptions(files, { baseOptions: { modelAssetPath, delegate }, runningMode: 'VIDEO', ...opt }); };
onmessage = async ({ data: m }) => {
  if (m.kind) {
    kind = m.kind; try { lib = await import(CDN + '/vision_bundle.mjs'); files = await lib.FilesetResolver.forVisionTasks(CDN + '/wasm'); const way = kind === 'body' ? ['CPU', 'GPU'] : ['GPU', 'CPU']; try { find = await build(way[0]); } catch { find = await build(way[1]); } const c = new OffscreenCanvas(320, 240); c.getContext('2d').fillRect(0, 0, 320, 240); for (let i = 1; i < 4; i++) find.detectForVideo(c, last = i); /* the first look is slow: do it now */ postMessage({ ready: true }); } catch (e) { postMessage({ fail: String(e?.message ?? e) }); } return;
  }
  const t0 = performance.now(); let r = null; try { last = Math.max(last + 1, Math.round(m.t * 1000)); r = find.detectForVideo(m.f, last); } catch (e) { postMessage({ warn: String(e?.message ?? e) }); }
  m.f.close(); const ms = performance.now() - t0;
  postMessage({ t: m.t, ms, r: r && (kind === 'body' ? { landmarks: r.landmarks?.[0]?.slice(0, 17) ?? null } : { landmarks: r.landmarks, worldLandmarks: r.worldLandmarks, handedness: r.handedness.map(h => h[0]?.categoryName) }) });
};
