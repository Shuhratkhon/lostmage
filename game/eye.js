// Background worker: finds one thing (the body or the hands) in camera pictures, so the game never waits for it.
const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14', MODELS = 'https://storage.googleapis.com/mediapipe-models/';
const POSE = n => MODELS + `pose_landmarker/pose_landmarker_${n}/float16/1/pose_landmarker_${n}.task`, HAND = MODELS + 'hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
// name, ways to run it (best first: [model, processor or graphics chip]), settings
const KIND = {
  body: ['PoseLandmarker', [[POSE('full'), 'CPU'], [POSE('lite'), 'CPU'], [POSE('full'), 'GPU']], { numPoses: 1, minPoseDetectionConfidence: 0.4, minPosePresenceConfidence: 0.45, minTrackingConfidence: 0.45 }],
  hands: ['HandLandmarker', [[HAND, 'GPU'], [HAND, 'CPU']], { numHands: 2, minHandDetectionConfidence: 0.35, minHandPresenceConfidence: 0.4, minTrackingConfidence: 0.4 }],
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
// The hand finder was made for open palms: a fist that comes up is often never found, above all a small one. But the finger reader itself reads a
// fist very well, it only has to know where to look, and the body reader knows where your wrist is. So when a raised wrist has no hand yet, a drawn
// open hand is put on that place for one look (the reader locks on it) and right after that it looks at the real picture there.
const glove = (() => {
  const c = new OffscreenCanvas(256, 256), g = c.getContext('2d'); g.lineCap = g.lineJoin = 'round'; const line = (p, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); p.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](...q)); g.stroke(); }, F = [[[104, 150], [92, 100], [86, 62]], [[122, 146], [118, 90], [116, 48]], [[140, 148], [143, 94], [146, 56]], [[156, 156], [166, 112], [172, 80]]];
  g.fillStyle = '#5a6470'; g.beginPath(); g.ellipse(120, 140, 108, 126, 0, 0, 7); g.fill();
  for (const [w, col] of [[25, '#a8745a'], [20, '#e0ac8c']]) { const e = (w - 20) / 2; line([[132, 206], [132, 250]], 44 + e * 2, col); g.fillStyle = col; g.beginPath(); g.ellipse(131, 176, 34 + e, 38 + e, 0, 0, 7); g.fill(); for (const f of F) line(f, w * 0.92, col); line([[112, 196], [80, 172], [56, 140]], w, col); }
  g.strokeStyle = 'rgba(150,95,70,.55)'; g.lineWidth = 2; for (const [, a, b] of F) for (const [x, y] of [[a[0], a[1] + 4], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]]) { g.beginPath(); g.moveTo(x - 8, y); g.lineTo(x + 8, y); g.stroke(); } g.beginPath(); g.moveTo(104, 166); g.quadraticCurveTo(130, 176, 160, 164); g.moveTo(106, 160); g.quadraticCurveTo(128, 196, 122, 208); g.stroke(); return c;
})(), four = paper(), tries = {}; let held = []; // held: where hands were a picture ago
// The body reader puts the wrist a bit outside and below the fist, always about the same (measured). [to the middle of the body, down, size] in
// shoulder widths, tried one after the other
const AIM = [[0.13, -0.21, 0.97], [0.13, -0.13, 0.79], [0.04, -0.21, 0.9], [0.24, -0.19, 0.9], [0.13, -0.38, 0.9], [0, -0.05, 0.9], [0.13, -0.18, 0.62], [0.13, -0.24, 1.2]];
function point(src, f, aim, sw, mid) { // aim: [[x, y, name], ...] raised wrists (0-1), sw: shoulder width in pixels of f, mid: middle of the body
  const W = f.width, H = f.height, a = aim.find(([x, y]) => !held.some(h => Math.hypot((h[0] - x) * W, (h[1] - y) * H) < sw * 0.45)); for (const k in tries) if (!aim.some(q => q[2] === k)) delete tries[k]; if (!a) return; const [dx, dy, s] = AIM[(tries[a[2]] = (tries[a[2]] ?? -1) + 1) % AIM.length], z = s * sw;
  sheet(four, f); four.fillStyle = '#5a6470'; four.fillRect(0, 0, W, H); for (const h of held) { const q = sw * 0.6, x = clamp(h[0] * W - q, 0, W - 2), y = clamp(h[1] * H - q, 0, H - 2), w = Math.min(q * 2, W - x), v = Math.min(q * 2, H - y); four.drawImage(src, x, y, w, v, x, y, w, v); } /* an empty picture with only the other hand in it, so that one is not lost */ four.drawImage(glove, a[0] * W + (a[0] < mid ? dx : -dx) * sw - z / 2, a[1] * H + dy * sw - z / 2, z, z); const g = find.detectForVideo(four.canvas, ++last); point.did = [tries[a[2]], g.landmarks.length];
}
const blank = new OffscreenCanvas(320, 240); blank.getContext('2d').fillRect(0, 0, 320, 240);
let kind, lib, files, find, way, last = 0;
// Which way is the fastest depends on the computer, and on how busy the game keeps the graphics chip. When this one is slow, the next one is
// tried for a moment in the real game, and the faster one stays.
const SLOW = 36; let race = { ms: [], skip: 8 }, races = 0, best = 0, old = null, raced = '';
async function compare(ms) {
  if (race.wait || race.skip-- > 0) return; race.ms.push(ms); if (race.ms.length < 16) return; const now = race.ms.sort((a, b) => a - b)[8]; race = { ms: [], skip: 6 };
  if (old) { raced = [old.ms, now].map(Math.round).join('>'); if (now > old.ms * 0.8) { const f = find; find = old.find; way = old.way; f.close(); best = old.ms; } else { old.find.close(); best = now; } old = null; fresh = true; race.skip = 3; return; }
  const next = KIND[kind][1].slice(0, 2).find(w => w !== way); if (now < SLOW || races > 3 || now < best * 1.35) { race.skip = 30; return; } races++; // again only when it has become much slower than after the last race
  race.wait = true; try { const f = await build(next); for (let i = 1; i < 4; i++) f.detectForVideo(blank, ++last); old = { find, way, ms: now }; find = f; way = next; } catch { /* stay with this one */ } race = { ms: [], skip: 6 };
}
const build = ([modelAssetPath, delegate]) => { const [cls, , opt] = KIND[kind]; return lib[cls].createFromOptions(files, { baseOptions: { modelAssetPath, delegate }, runningMode: 'VIDEO', ...opt }); };
// The camera itself, without the page in between: pictures come straight here, so a busy game never makes them wait. Only the newest one is
// read. hint: what the page knows from the other reader (face, hand, raised wrists), gap: rest between two looks, in seconds
let hint = {}, newest = null, due = false, lastAt = -9, off = Infinity; const bell = new MessageChannel(), room = paper(), clock = () => (performance.timeOrigin + performance.now()) / 1000;
async function watch(stream) { const rd = stream.getReader(); for (;;) { const { value: v, done } = await rd.read(); if (done) return; newest?.close(); newest = v; if (!due) { due = true; bell.port2.postMessage(0); } } }
bell.port1.onmessage = () => {
  due = false; const v = newest; newest = null; if (!v) return; const now = clock(), stamp = v.timestamp / 1e6; off = Math.min(off + 1e-5, now - stamp); const t = stamp + off; /* when it was taken: the quickest picture so far shows how the two clocks differ */ if (now - lastAt < (hint.gap ?? 0)) { v.close(); return; } lastAt = now;
  const k = Math.min(1, (kind === 'body' ? 480 : 640) / v.displayWidth), w = Math.round(v.displayWidth * k), h = Math.round(v.displayHeight * k); sheet(room, { width: w, height: h }); room.drawImage(v, 0, 0, w, h); v.close(); look({ f: room.canvas, abs: t, t: t % 1e6, ...hint });
};
onmessage = async ({ data: m }) => {
  if (m.hint) { hint = m.hint; return; } if (m.stream) { watch(m.stream).catch(e => postMessage({ warn: String(e) })); return; }
  if (m.kind) {
    kind = m.kind; try { lib = await import(CDN + '/vision_bundle.mjs'); files = await lib.FilesetResolver.forVisionTasks(CDN + '/wasm'); for (const w of KIND[kind][1]) try { find = await build(w); way = w; break; } catch (e) { if (w === KIND[kind][1].at(-1)) throw e; } for (let i = 1; i < 4; i++) find.detectForVideo(blank, last = i); /* the first look is slow: do it now */ postMessage({ ready: true }); } catch (e) { postMessage({ fail: String(e?.message ?? e) }); } return;
  }
  look(m); m.f.close();
};
function look(m) {
  const t0 = performance.now(); let r = null; try { last = Math.max(last + 1, Math.round(m.t * 1000)); point.did = null; const src = correct(m.f, m.face, m.spot); if (m.aim?.length) point(src, m.f, m.aim, m.sw * m.f.width, m.mid); r = find.detectForVideo(src, ++last); if (kind === 'hands') held = r.landmarks.map(h => [(h[0].x + h[9].x) / 2, (h[0].y + h[9].y) / 2]); if (kind === 'body' && r.landmarks[0] && !person(r.landmarks[0], m.f)) { r = { landmarks: [] }; find.detectForVideo(blank, ++last); /* it follows something that is no person: let go and look again */ } if (r.landmarks.length) { good = correct.i; miss = 0; found = true; } else if (++miss > 12) found = false; if (kind === 'hands') { const h = r.landmarks[0]; if (h) { const x = h.map(p => p.x), y = h.map(p => p.y), u = Math.min(...x), v = Math.min(...y), w = Math.max(...x) - u, q = Math.max(...y) - v; own = [u + w * 0.2, v + q * 0.2, w * 0.6, q * 0.6]; } else if (miss > 4) { own = null; delete lights.own; } } } catch (e) { postMessage({ warn: String(e?.message ?? e) }); }
  const ms = performance.now() - t0; compare(ms);
  postMessage({ t: m.t, abs: m.abs, ms, way: way[0].match(/([a-z]+)\.task/)[1] + ' ' + way[1] + (raced && ' ' + raced), did: point.did, look: correct.i, light, r: r && (kind === 'body' ? { landmarks: r.landmarks?.[0]?.slice(0, 21) ?? null } : { landmarks: r.landmarks, worldLandmarks: r.worldLandmarks, handedness: r.handedness.map(h => h[0]?.categoryName) }) });
}
