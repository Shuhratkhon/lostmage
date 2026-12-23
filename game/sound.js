// All sounds are made on the spot from noise and tones (no files): fire, steps, beasts, weather, music.
let C = null, out, wet, music, nb; const ear = { x: 0, y: 0, z: 0, yaw: 0 }; const R = Math.random; export const levels = { sfx: 0.8, music: 0.35 };
export function startSound() {
  if (C) { C.resume(); return; } const A = window.AudioContext || window.webkitAudioContext; if (!A) return; C = new A(); const comp = C.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.connect(C.destination); out = C.createGain(); out.gain.value = levels.sfx; out.connect(comp); music = C.createGain(); music.gain.value = levels.music; music.connect(comp);
  nb = C.createBuffer(1, C.sampleRate * 3, C.sampleRate); const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1;
  // open-air echo
  const ir = C.createBuffer(2, C.sampleRate * 1.8, C.sampleRate); for (let c = 0; c < 2; c++) { const q = ir.getChannelData(c); for (let i = 0; i < q.length; i++) q[i] = (R() * 2 - 1) * Math.pow(1 - i / q.length, 3.2) * (i < 900 ? 0 : 1); } const cv = C.createConvolver(); cv.buffer = ir; wet = C.createGain(); wet.gain.value = 0.16; wet.connect(cv); cv.connect(out); ambience(); score();
}
export const setLevels = () => { if (C) { out.gain.setTargetAtTime(levels.sfx, C.currentTime, 0.05); music.gain.setTargetAtTime(levels.music, C.currentTime, 0.1); } };
export const duck = on => { if (C) { out.gain.setTargetAtTime(levels.sfx * (on ? 0.45 : 1), C.currentTime, 0.12); music.gain.setTargetAtTime(levels.music * (on ? 0.35 : 1), C.currentTime, 0.2); } };
export const listen = (p, yaw) => { ear.x = p.x; ear.y = p.y; ear.z = p.z; ear.yaw = yaw; };
// where it is heard: quieter with distance, left / right by direction
function place(pos, vol, reachM = 14) { const g = C.createGain(); let v = vol, pan = 0; if (pos) { const dx = pos.x - ear.x, dz = pos.z - ear.z, d = Math.hypot(dx, dz); v *= 1 / (1 + (d / reachM) ** 2); pan = d > 0.5 ? (dx * -Math.cos(ear.yaw) + dz * Math.sin(ear.yaw)) / d * Math.min(0.8, d / 8) : 0; } if (v < 0.004) return null; g.gain.value = v; const p = C.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(out); p.connect(wet); return g; }
function env(g, t, a, h, r, v = 1) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setValueAtTime(v, t + a + h); g.gain.exponentialRampToValueAtTime(0.0001, t + a + h + r); }
function noise(to, t, { type = 'lowpass', f0 = 800, f1 = f0, q = 0.8, a = 0.005, h = 0, r = 0.2, v = 1 }) { const s = C.createBufferSource(), f = C.createBiquadFilter(), g = C.createGain(), d = a + h + r; s.buffer = nb; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + d); env(g, t, a, h, r, v); s.connect(f); f.connect(g); g.connect(to); s.start(t, R() * 2); s.stop(t + d + 0.05); }
function tone(to, t, { type = 'sine', f0 = 200, f1 = f0, a = 0.005, h = 0, r = 0.2, v = 1 }) { const o = C.createOscillator(), g = C.createGain(), d = a + h + r; o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + d); env(g, t, a, h, r, v); o.connect(g); g.connect(to); o.start(t); o.stop(t + d + 0.05); }
// a throat: rough buzz + breath through two moving vowel filters
function growl(to, t, { f = 90, bend = 0.7, len = 0.7, rough = 28, v1 = 500, v2 = 1100, v = 1, breath = 0.4 }) {
  const o = C.createOscillator(), o2 = C.createOscillator(), am = C.createOscillator(), ag = C.createGain(), mix = C.createGain(), g = C.createGain(), dist = C.createWaveShaper(); o.type = 'sawtooth'; o2.type = 'square'; am.frequency.value = rough * (0.85 + R() * 0.3); ag.gain.value = 0.55; const cu = new Float32Array(257); for (let i = 0; i < 257; i++) { const x = i / 128 - 1; cu[i] = Math.tanh(x * 3); } dist.curve = cu;
  const p = f * (0.92 + R() * 0.16); for (const [q, k] of [[o, 1], [o2, 0.503]]) { q.frequency.setValueAtTime(p * k * 0.8, t); q.frequency.linearRampToValueAtTime(p * k * 1.15, t + len * 0.25); q.frequency.exponentialRampToValueAtTime(p * k * bend, t + len); q.connect(mix); q.start(t); q.stop(t + len + 0.1); } mix.gain.value = 0.35; const s = C.createBufferSource(), sg = C.createGain(); s.buffer = nb; s.loop = true; sg.gain.value = breath; s.connect(sg); sg.connect(mix); s.start(t, R()); s.stop(t + len + 0.1); const tr = C.createGain(); tr.gain.value = 0.6; am.connect(ag); ag.connect(tr.gain); am.start(t); am.stop(t + len + 0.1); mix.connect(tr); tr.connect(dist);
  for (const [F, k, Q] of [[v1, 1, 4], [v2, 0.55, 6], [v1 * 0.4, 0.7, 1.5]]) { const b = C.createBiquadFilter(), bg = C.createGain(); b.type = 'bandpass'; b.Q.value = Q; b.frequency.setValueAtTime(F * 0.8, t); b.frequency.linearRampToValueAtTime(F * 1.15, t + len * 0.35); b.frequency.linearRampToValueAtTime(F * 0.7, t + len); bg.gain.value = k; dist.connect(b); b.connect(bg); bg.connect(g); } env(g, t, len * 0.12, len * 0.4, len * 0.5, v); g.connect(to);
}
const THROAT = { goblin: { f: 210, len: 0.35, rough: 45, v1: 900, v2: 2200, v: 0.5 }, fairy: { f: 640, len: 0.3, rough: 60, v1: 1800, v2: 3600, v: 0.22, breath: 0.6 }, dwarf: { f: 118, len: 0.45, rough: 20, v1: 560, v2: 1000, v: 0.6 }, golem: { f: 42, len: 1, rough: 17, v1: 210, v2: 480, v: 1.1, breath: 1.2 }, orc: { f: 92, len: 0.65, rough: 30, v1: 480, v2: 1150, v: 0.85 }, troll: { f: 62, len: 1, rough: 23, v1: 360, v2: 800, v: 1.1 }, centaur: { f: 104, len: 1.2, rough: 24, v1: 520, v2: 1200, v: 1.6 }, hydra: { f: 120, len: 1.3, rough: 38, v1: 700, v2: 2100, v: 1.5, breath: 1.4 }, dragon: { f: 48, len: 2.2, rough: 21, v1: 330, v2: 900, v: 2.4, breath: 1.3 }, vex: { f: 480, len: 0.22, rough: 50, v1: 1300, v2: 2600, v: 0.2 }, lumi: { f: 720, len: 0.2, rough: 30, v1: 1700, v2: 3200, v: 0.16 }, mage: { f: 150, len: 0.24, rough: 12, v1: 700, v2: 1200, v: 0.4 } };
const S = {
  growl: (t, p, k, who) => { const w = THROAT[who] ?? THROAT.orc, g = place(p, 1, w.v > 1.2 ? 45 : 16); g && growl(g, t, { ...w, f: w.f * (k ?? 1) }); },
  pain: (t, p, k, who) => { const w = THROAT[who] ?? THROAT.orc, g = place(p, 0.9, 16); g && growl(g, t, { ...w, f: w.f * 1.35, len: Math.min(0.4, w.len * 0.55), bend: 0.6 }); },
  die: (t, p, k, who) => { const w = THROAT[who] ?? THROAT.orc, g = place(p, 1, 22); g && growl(g, t, { ...w, f: w.f * 1.1, len: w.len * 1.8, bend: 0.4 }); },
  screech: (t, p) => { const g = place(p, 1, 40); g && growl(g, t, { f: 300, len: 1.1, rough: 55, v1: 1300, v2: 2800, bend: 0.4, v: 1.1 }); },
  ignite: (t, p) => { const g = place(p, 0.35); g && noise(g, t, { type: 'bandpass', f0: 300, f1: 1400, a: 0.06, r: 0.3 }); },
  fireball: (t, p, k = 1) => { const g = place(p, 0.75); if (!g) return; noise(g, t, { type: 'bandpass', f0: 420, f1: 1500, q: 0.7, a: 0.03, h: 0.05, r: 0.5 }); noise(g, t, { f0: 900, f1: 90, a: 0.01, r: 0.45, v: 0.8 }); tone(g, t, { f0: 150, f1: 48, r: 0.3, v: 0.6 }); },
  boom: (t, p, k = 1) => { const g = place(p, Math.min(1.8, 0.8 + k * 0.4), 32); if (!g) return; tone(g, t, { f0: 120, f1: 28, a: 0.004, h: 0.05, r: 0.7, v: 1.2 }); noise(g, t, { f0: 2600, f1: 60, a: 0.003, h: 0.05, r: 1.1, v: 1 }); for (let i = 0; i < 7; i++) noise(g, t + 0.1 + R() * 0.6, { type: 'highpass', f0: 2500, r: 0.03, v: 0.25 }); },
  pop: (t, p) => { const g = place(p, 0.6, 18); if (!g) return; noise(g, t, { f0: 1800, f1: 120, r: 0.3 }); tone(g, t, { f0: 170, f1: 55, r: 0.18, v: 0.7 }); },
  sparks: (t, p) => { const g = place(p, 0.6); if (!g) return; tone(g, t, { type: 'triangle', f0: 1900, f1: 300, r: 0.12, v: 0.4 }); for (let i = 0; i < 14; i++) noise(g, t + R() * 0.4, { type: 'highpass', f0: 3000 + R() * 3000, r: 0.03, v: 0.4 * R() + 0.1 }); },
  step: (t, p, k = 1, sf) => { const g = place(p, 0.16 * k, 9); if (!g) return; if (sf === 'water') noise(g, t, { type: 'bandpass', f0: 500, f1: 1700, r: 0.16, v: 1.4 }); else if (sf === 'stone' || sf === 'wood') { tone(g, t, { f0: sf === 'wood' ? 170 : 240, f1: 80, r: 0.06, v: 1 }); noise(g, t, { type: 'bandpass', f0: 1900, r: 0.035, v: 0.8 }); } else { noise(g, t, { f0: 420, f1: 160, a: 0.008, r: 0.09, v: 1.5 }); noise(g, t + 0.015, { type: 'bandpass', f0: 3200, a: 0.02, r: 0.08, v: sf === 'snow' ? 0.9 : 0.35 }); } },
  hoof: (t, p, k = 0) => { const g = place(p, 0.7 + k * 0.5, 26); if (!g) return; tone(g, t, { f0: 135, f1: 44, r: 0.12, v: 1.3 }); noise(g, t, { f0: 900, f1: 200, r: 0.08, v: 0.8 }); },
  stomp: (t, p) => { const g = place(p, 1.1, 32); if (!g) return; tone(g, t, { f0: 74, f1: 26, r: 0.35, v: 1.4 }); noise(g, t, { f0: 380, f1: 70, r: 0.3, v: 0.9 }); }, thud: (t, p) => { const g = place(p, 1.6, 45); if (!g) return; tone(g, t, { f0: 88, f1: 22, h: 0.05, r: 0.8, v: 1.4 }); noise(g, t, { f0: 600, f1: 50, r: 0.9, v: 1.1 }); },
  wing: (t, p, k = 1) => { const g = place(p, 0.8 * k, 34); g && noise(g, t, { f0: 160, f1: 420, a: 0.16, h: 0.05, r: 0.35, v: 1.5 }); },
  breath: (t, p) => { const g = place(p, 1.3, 40); if (!g) return; noise(g, t, { f0: 500, f1: 900, a: 0.35, h: 1.2, r: 0.6, v: 1.3 }); noise(g, t, { type: 'bandpass', f0: 1700, f1: 1200, a: 0.3, h: 1.2, r: 0.5, v: 0.5 }); },
  splash: (t, p, k = 1) => { const g = place(p, 0.7 * k, 34); if (!g) return; noise(g, t, { f0: 700, f1: 2400, a: 0.03, h: 0.1, r: 0.9, v: 1.1 }); tone(g, t, { f0: 90, f1: 35, r: 0.4, v: 0.7 }); },
  swing: (t, p, k = 1) => { const g = place(p, 0.4 * k, 14); g && noise(g, t, { type: 'bandpass', f0: 380, f1: 1600, q: 1.6, a: 0.09, r: 0.16, v: 1.5 }); },
  hit: (t, p) => { const g = place(p, 0.7); if (!g) return; tone(g, t, { f0: 190, f1: 60, r: 0.14 }); noise(g, t, { f0: 1300, f1: 200, r: 0.12, v: 0.9 }); },
  bolt: (t, p) => { const g = place(p, 0.4, 20); if (!g) return; tone(g, t, { type: 'triangle', f0: 1300, f1: 420, r: 0.3, v: 0.6 }); tone(g, t, { f0: 1950, f1: 700, r: 0.25, v: 0.3 }); },
  roll: (t, p) => { const g = place(p, 0.35); g && noise(g, t, { f0: 300, f1: 900, a: 0.1, h: 0.1, r: 0.3, v: 1.4 }); },
  magic: (t, p) => { const g = place(p, 0.35, 20); if (g) [523, 659, 784, 1047].forEach((f, i) => tone(g, t + i * 0.07, { f0: f, a: 0.02, r: 0.7, v: 0.5 })); },
  win: t => { const g = place(null, 0.4); [[392, 494, 587], [440, 554, 659], [494, 622, 740, 988]].forEach((c, i) => c.forEach(f => tone(g, t + i * 0.35, { type: 'triangle', f0: f, a: 0.03, h: 0.2, r: i === 2 ? 2.2 : 0.4, v: 0.35 }))); },
  tick: t => { const g = place(null, 0.2); tone(g, t, { type: 'triangle', f0: 900, f1: 700, r: 0.06 }); },
};
const last = {};
export function sfx(name, pos, k, extra) { if (!C || C.state !== 'running') return; const t = C.currentTime, key = name + (extra ?? ''); if (t - (last[key] ?? -1) < 0.045) return; last[key] = t; try { S[name]?.(t + 0.005, pos, k, extra); } catch { } }

// ---------- steady sounds: wind, water, insects, held fire ----------
let bed = {};
function loop(type, f, q = 0.7) { const s = C.createBufferSource(), b = C.createBiquadFilter(), g = C.createGain(); s.buffer = nb; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b); b.connect(g); g.connect(out); s.start(0, R() * 2); return { g, b }; }
function ambience() { bed = { wind: loop('lowpass', 380), high: loop('bandpass', 900, 3), water: loop('bandpass', 650, 0.6), fire: loop('bandpass', 520, 0.6), beam: loop('lowpass', 1500) }; }
let birdT = 2;
export function scene(dt, s) { // s: { high 0..1, water 0..1, district, fire 0..1, beam 0..1, boss }
  if (!C || C.state !== 'running') return; const t = C.currentTime, set = (n, v, k = 0.4) => bed[n].g.gain.setTargetAtTime(v, t, k), gust = 0.6 + 0.4 * Math.sin(t * 0.37) * Math.sin(t * 0.91 + 1);
  set('wind', (0.045 + s.high * 0.13) * gust); set('high', s.high * 0.045 * gust); bed.high.b.frequency.setTargetAtTime(700 + 500 * gust, t, 0.5); set('water', s.water * 0.07 * (0.75 + 0.25 * Math.sin(t * 0.8))); set('fire', s.fire * 0.06 * (0.6 + R() * 0.8), 0.04); set('beam', s.beam * 0.3, 0.06);
  if (s.boss || (birdT -= dt) > 0) return; const p = { x: ear.x + (R() - 0.5) * 40, y: 0, z: ear.z + (R() - 0.5) * 40 };
  if (s.district === 'Swamps') { birdT = 0.5 + R() * 2.5; const g = place(p, 0.14, 30); if (g) { const f = 130 + R() * 90; for (let i = 0; i < 2 + R() * 3; i++) growl(g, t + i * 0.22, { f, len: 0.14, rough: 60, v1: 700, v2: 1500, v: 0.7, breath: 0.1 }); } }
  else if (s.high < 0.6) { birdT = 0.8 + R() * 4; const g = place(p, 0.07, 30); if (g) { const f = 2300 + R() * 1700, n = 2 + (R() * 5 | 0); for (let i = 0; i < n; i++) tone(g, t + i * (0.09 + R() * 0.05), { f0: f * (0.85 + R() * 0.4), f1: f * (0.8 + R() * 0.5), a: 0.015, r: 0.07, v: 0.8 }); } }
}
// ---------- music: slow warm chords, drums when a boss is awake ----------
let mode = 'calm'; export const setMusic = m => { mode = m; };
function score() {
  let next = C.currentTime + 1, bar = 0; const CH = { calm: [[146.8, 220, 277.2, 369.99], [123.5, 185, 246.9, 293.7], [98, 196, 246.9, 293.7], [110, 220, 277.2, 329.6]], boss: [[73.4, 110, 146.8, 174.6], [73.4, 116.5, 146.8, 174.6], [65.4, 98, 130.8, 155.6], [69.3, 110, 138.6, 164.8]] };
  setInterval(() => { if (C.state !== 'running') { next = C.currentTime + 0.3; return; } if (next > C.currentTime + 1.2) return; const boss = mode === 'boss', L = boss ? 2.4 : 6.4, ch = CH[mode][bar++ % 4]; if (next < C.currentTime) next = C.currentTime + 0.05;
    for (const f of ch) for (const det of [-3, 4]) { const o = C.createOscillator(), b = C.createBiquadFilter(), g = C.createGain(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det; b.type = 'lowpass'; b.frequency.setValueAtTime(260, next); b.frequency.linearRampToValueAtTime(boss ? 950 : 620, next + L * 0.5); b.frequency.linearRampToValueAtTime(260, next + L); g.gain.setValueAtTime(0.0001, next); g.gain.linearRampToValueAtTime(0.055, next + L * 0.3); g.gain.linearRampToValueAtTime(0.0001, next + L * 1.12); o.connect(b); b.connect(g); g.connect(music); o.start(next); o.stop(next + L * 1.15); }
    if (boss) for (let i = 0; i < 8; i++) { const v = [1, 0, 0.45, 0.3, 0.8, 0, 0.5, 0.6][i]; if (v) { const g = C.createGain(); g.gain.value = v * 0.8; g.connect(music); tone(g, next + i * L / 8, { f0: i % 4 ? 105 : 74, f1: 36, r: 0.24 }); noise(g, next + i * L / 8, { f0: 420, f1: 90, r: 0.12, v: 0.5 }); } }
    else if (bar % 2) for (let i = 0; i < 5; i++) { if (R() < 0.4) continue; const g = C.createGain(); g.gain.value = 0.11; g.connect(music); tone(g, next + i * L / 6 + 0.4, { type: 'triangle', f0: ch[(R() * 4) | 0] * 4, a: 0.01, r: 1.6 }); }
    next += L; }, 300);
}
// the wizard's own mumble, for browsers that have no speaking voice at all
export function mumble(text, onEnd) {
  if (!C) { onEnd(); return () => { }; } const t0 = C.currentTime + 0.05, g = C.createGain(); g.gain.value = 0.55; g.connect(out); g.connect(wet); let t = t0; const V = { a: [730, 1090], e: [530, 1840], i: [300, 2200], o: [570, 840], u: [320, 870], y: [310, 2000] };
  for (const w of text.toLowerCase().split(/\s+/)) { const vs = w.match(/[aeiouy]+/g) ?? ['a']; for (const x of vs) { const [a, b] = V[x[0]], len = 0.11 + R() * 0.05; growl(g, t, { f: 88 + R() * 16, len, rough: 9, v1: a, v2: b, bend: 0.92, breath: 0.12, v: 0.6 }); t += len * 0.9; } t += /[.,!?]$/.test(w) ? 0.28 : 0.05; } const id = setTimeout(onEnd, (t - C.currentTime) * 1000 + 100); return () => { clearTimeout(id); g.disconnect(); };
}
export const soundState = () => C?.state ?? 'off';

// ---------- recorded speech ----------
// plays one recorded line; onLevel gets its loudness (0..1) so the mouth can follow it
const clips = new Map();
const clip = url => { if (!clips.has(url)) clips.set(url, fetch(url).then(r => { if (!r.ok) throw new Error(url + ' ' + r.status); return r.arrayBuffer(); }).then(b => C.decodeAudioData(b))); return clips.get(url); };
export const speechReady = () => C?.state === 'running';
export function speech(url, onLevel, onEnd, onFail) {
  let src = null, stopped = false, timer = 0; const stop = () => { stopped = true; clearInterval(timer); try { src?.stop(); } catch { } };
  clip(url).then(buf => {
    if (stopped) return; const g = C.createGain(), an = C.createAnalyser(), d = new Float32Array(512); an.fftSize = 512; g.gain.value = 0.45 + levels.sfx * 0.75; src = C.createBufferSource(); src.buffer = buf; src.connect(g); g.connect(an); g.connect(C.destination); const w = C.createGain(); w.gain.value = 0.16; g.connect(w); w.connect(wet);
    timer = setInterval(() => { an.getFloatTimeDomainData(d); let e = 0; for (const x of d) e += x * x; onLevel(Math.min(1, Math.sqrt(e / d.length) * 6)); }, 33);
    src.onended = () => { if (stopped) return; stop(); onEnd(); }; src.start(C.currentTime + 0.03);
  }).catch(e => { clips.delete(url); if (!stopped) { stop(); console.warn('voice', e.message); onFail(); } });
  return stop;
}
