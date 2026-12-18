// LostMage: the game. Webcam body = movement, hands = fire spells, voice = commands.
import * as THREE from 'three';
import { mixers, walkers, person, MALE, FEMALE, ELVES, MOBS, play } from './models.js';
import { buildWorld, heightAt, groundAt, districtAt, drawMapImage, BOSSES, SPAWN, EDGE, WATER, SIZE } from './world.js';
import { Tracker, sens } from './tracking.js';
import { Fire, makeBeam } from './fx.js';
import { setupEncounters } from './encounters.js';

const V3 = THREE.Vector3;
const $ = id => document.getElementById(id);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const rand = (a, b) => a + Math.random() * (b - a);

// ---------- save ----------
const SAVE_KEY = 'lostmage.save.v1';
const save = Object.assign({ gender: null, spell: null, x: SPAWN.x, z: SPAWN.z, yaw: Math.PI, bosses: [], seen: {}, settings: { walk: 1, turn: 1, jump: 1, roll: 1, dead: 1, camDist: 6.5, camHeight: 2.6, preview: true } }, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'));
// settings added later get their defaults on old saves too
save.settings = Object.assign({ flipTurn: false, wizVoice: true, pad: true }, save.settings);
Object.assign(sens, save.settings);
const store = () => localStorage.setItem(SAVE_KEY, JSON.stringify(save));

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$('game').appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 1500);
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
const world = buildWorld(scene);
const fire = new Fire(scene);
const beam = makeBeam(scene);
const mapImg = drawMapImage(400);

// ---------- player ----------
const player = {
  obj: null, pos: new V3(save.x, 0, save.z), yaw: save.yaw, vy: 0, onGround: true,
  hp: 100, maxHp: 100, lastHurt: -99, dead: false, rollT: -9, lockT: 0, speed: 0,
  fist: { L: null, R: null },
};
function makePlayer(gender) {
  if (player.obj) scene.remove(player.obj);
  player.obj = person(gender === 'female' ? FEMALE : MALE);
  player.fist.L = player.obj.getObjectByName('FistL'); player.fist.R = player.obj.getObjectByName('FistR');
  scene.add(player.obj);
}
const fwdOf = yaw => new V3(Math.sin(yaw), 0, Math.cos(yaw));
const rightOf = yaw => new V3(-Math.cos(yaw), 0, Math.sin(yaw));
const chest = () => player.pos.clone().add(new V3(0, 1.2, 0));
function fistPos(side) { const b = player.fist[side]; return b ? b.getWorldPosition(new V3()) : chest().add(rightOf(player.yaw).multiplyScalar(side === 'R' ? 0.3 : -0.3)); }

// ---------- mobs ----------
const STATS = {
  goblin: { hp: 40, speed: 4.6, dmg: 4, range: 1.7, cd: 1.5, sight: 24, h: 1.15 },
  fairy: { hp: 30, speed: 4.2, dmg: 7, range: 15, cd: 2.2, sight: 26, h: 1.0, ranged: 'bolt', fly: 0.9 },
  dwarf: { hp: 110, speed: 2.3, dmg: 10, range: 1.9, cd: 1.6, sight: 20, h: 1.25 },
  golem: { hp: 170, speed: 1.9, dmg: 18, range: 3.0, cd: 2.4, sight: 20, h: 2.4, slam: 3.5 },
  orc: { hp: 90, speed: 3.3, dmg: 12, range: 2.3, cd: 1.6, sight: 24, h: 2.05 },
  troll: { hp: 210, speed: 1.3, dmg: 20, range: 24, cd: 3.6, sight: 30, h: 3.1, ranged: 'rock' },
};
const CAMP_KINDS = { Swamps: [['goblin', 4, 6], ['fairy', 2, 3]], Mountains: [['dwarf', 2, 3], ['golem', 1, 2]], Valleys: [['orc', 2, 3], ['troll', 1, 1]] };
const camps = [];
{ // fixed camp spots (same every visit)
  let s = 99; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (const [district, kinds] of Object.entries(CAMP_KINDS)) {
    let made = 0, tries = 0;
    while (made < 14 && tries++ < 4000) {
      const x = (r() - 0.5) * 2 * EDGE, z = (r() - 0.5) * 2 * EDGE;
      if (districtAt(x, z) !== district || Math.hypot(x, z) > EDGE - 20) continue;
      const h = heightAt(x, z); if (h < 0.5 || h > 45) continue;
      if (BOSSES.some(b => Math.hypot(x - b.pos.x, z - b.pos.z) < b.r + 25)) continue;
      if (camps.some(c => Math.hypot(c.x - x, c.z - z) < 40)) continue;
      const [kind, a, b] = kinds[made % kinds.length];
      camps.push({ x, z, kind, count: a + Math.floor(r() * (b - a + 1)), mobs: [], active: false, clearedAt: -1e9 });
      made++;
    }
  }
}
const mobs = [];
function spawnCamp(c, t) {
  c.active = true;
  for (let i = 0; i < c.count; i++) {
    const st = STATS[c.kind], obj = MOBS[c.kind]();
    const a = i / c.count * Math.PI * 2, x = c.x + Math.cos(a) * 3, z = c.z + Math.sin(a) * 3;
    obj.position.set(x, groundAt(x, z) + (st.fly ?? 0), z);
    obj.rotation.y = Math.random() * 6;
    scene.add(obj);
    const bar = hpBar(); bar.position.y = st.h + (st.fly ? 0.2 : 0.35); obj.add(bar); bar.visible = false;
    const m = { kind: c.kind, st, obj, camp: c, hp: st.hp, state: 'idle', cdT: rand(0, 1), stunT: 0, deadT: 0, wander: null, bar, home: new V3(x, 0, z), strafe: rand(-1, 1) };
    mobs.push(m); c.mobs.push(m);
  }
}
function despawn(m) {
  scene.remove(m.obj);
  const mx = m.obj.userData.actions?.Idle?.getMixer(); const i = mixers.indexOf(mx); if (i >= 0) mixers.splice(i, 1);
  const w = walkers.indexOf(m.obj); if (w >= 0) walkers.splice(w, 1);
  mobs.splice(mobs.indexOf(m), 1); m.camp.mobs.splice(m.camp.mobs.indexOf(m), 1);
}
// floating health bar (always faces the camera)
function hpBar() {
  const g = new THREE.Group();
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.1), new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.6, depthTest: false }));
  const fg = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.1), new THREE.MeshBasicMaterial({ color: 0xff5a4a, depthTest: false }));
  fg.position.z = 0.001; g.add(bg, fg); g.userData.fg = fg; g.renderOrder = 10; bg.renderOrder = 10; fg.renderOrder = 11;
  return g;
}
function hurtMob(m, dmg, t, from) {
  if (m.state === 'dead') return;
  m.hp -= dmg; m.bar.visible = true;
  m.bar.userData.fg.scale.x = Math.max(0.001, m.hp / m.st.hp); m.bar.userData.fg.position.x = -(1 - Math.max(0, m.hp / m.st.hp)) / 2;
  if (m.state === 'idle') m.state = 'chase';
  if (m.hp <= 0) {
    m.state = 'dead'; m.deadT = t; m.bar.visible = false;
    play(m.obj, 'Death', 0.15, true);
    kills++; if (kills === 1 || Math.random() < 0.25) wizard(pick(LINES.kill));
    fire.burst(m.obj.position.clone().add(new V3(0, m.st.h * 0.5, 0)), 0.3, 30);
  } else {
    // flinch (not while it is mid-swing, so attacks never get cut off half way)
    if (!(m.attackAt > t)) { m.stunT = t + 0.35; play(m.obj, 'Hit', 0.12, true); m.lockT = t + 0.35; }
    // knock-back is a short slide that eases out, never a jump
    if (from) m.kb = m.obj.position.clone().sub(from).setY(0).normalize().multiplyScalar(4.5 / Math.sqrt(m.st.h));
  }
}
// everything spells can hit: mobs + boss body parts. { c: centre, r: radius, hurt(dmg, t, from) }
function targets() {
  const out = [];
  for (const m of mobs) if (m.state !== 'dead') out.push({ id: m, c: m.obj.position.clone().add(new V3(0, m.st.h * 0.5, 0)), r: Math.max(0.7, m.st.h * 0.38), hurt: (d, t, f) => hurtMob(m, d, t, f) });
  return out.concat(enc.targets());
}
let kills = 0;

// ---------- elves (friendly) ----------
const elves = [];
{
  let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const spots = [[20, 18], [-150, -40], [-190, 150], [160, -60], [190, 170], [-60, -170], [70, -190], [-40, 120], [110, 60]];
  spots.forEach(([x, z], i) => {
    const e = person(ELVES[i % 3]); e.position.set(x, groundAt(x, z), z); e.rotation.y = r() * 6; scene.add(e);
    elves.push({ obj: e, met: false });
  });
}

// ---------- spells ----------
const proj = [];   // player spells in flight
const foes = [];   // enemy projectiles
const CD = { fireball: 0.7, bomb: 0.9, sparks: 1.4 };
const cdUntil = { fireball: 0, bomb: 0, sparks: 0 };
// convert a hand direction (mirrored camera axes: x right, y down, z away from camera) to world
function handToWorld(d) {
  if (!d) return fwdOf(player.yaw);
  const f = fwdOf(player.yaw), r = rightOf(player.yaw);
  return f.multiplyScalar(-d.z).add(r.multiplyScalar(d.x)).add(new V3(0, -d.y, 0)).normalize();
}
// auto-aim: the nearest living mob within a cone of the given direction
function autoAim(from, dir, cone = 0.55, range = 50) {
  let best = null, bs = -1;
  for (const tg of targets()) {
    const c = tg.c.clone(), v = c.clone().sub(from), d = v.length() - tg.r;
    if (d > range) continue;
    const a = v.normalize().dot(dir.clone().setY(dir.y * 0.3).normalize());
    const score = a - d / range * 0.3;
    if (a > Math.cos(cone) && score > bs) { bs = score; best = c; }
  }
  return best ? best.sub(from).normalize() : dir;
}
function cast(kind, side, dir, power, t) {
  if (t < cdUntil[kind]) { toast('On cooldown'); return; }
  cdUntil[kind] = t + CD[kind];
  const from = fistPos(side);
  let d = handToWorld(dir);
  if (d.y < -0.3) d.y = -0.3;
  d = autoAim(from, d);
  if (kind === 'fireball') proj.push({ kind, pos: from.clone(), vel: d.multiplyScalar(30), life: 2.5, power, r: 0.35 * Math.sqrt(power), core: coreMesh(0.22 * Math.sqrt(power)) });
  if (kind === 'bomb') { const v = d.clone().multiplyScalar(17); v.y += 5; proj.push({ kind, pos: from.clone(), vel: v, life: 3, power, r: 0.3, core: coreMesh(0.18) }); }
  if (kind === 'sparks') { fire.sparks(chest(), 0.5, 80); const done = new Set(); for (const tg of targets()) if (!done.has(tg.id) && tg.c.distanceTo(chest()) < 4 + tg.r) { done.add(tg.id); tg.hurt(14 * power, t, player.pos); } }
  player.lockT = t + 0.45; play(player.obj, 'Attack', 0.08, true);
  if (!save.seen.firstCast) { save.seen.firstCast = true; store(); }
}
function explode(pos, power, t) {
  fire.burst(pos, 0.5 * power, 90);
  const done = new Set();
  for (const tg of targets()) { if (done.has(tg.id)) continue; const d = Math.max(0, tg.c.distanceTo(pos) - tg.r); if (d < 4.5 * Math.sqrt(power)) done.add(tg.id); if (d < 4.5 * Math.sqrt(power)) tg.hurt(45 * power * (1 - d / (5 * Math.sqrt(power))), t, pos); }
  shake = Math.min(1, shake + 0.4);
}
let shake = 0;

// ---------- player damage ----------
// cont = damage over time (dragon breath): no flinch or flash every frame
function hurtPlayer(dmg, t, src, cont) {
  if (player.dead || t - player.rollT < 0.6) return; // rolling dodges
  dmg = enc.absorb(dmg); // Lumi's shield takes it first
  player.lastHurt = t;
  if (dmg <= 0) return;
  player.hp -= dmg;
  if (!cont || t - (player.flashT ?? 0) > 0.4) {
    player.flashT = t; shake = Math.min(1, shake + (cont ? 0.1 : 0.25));
    $('hurt').style.opacity = 0.5; setTimeout(() => ($('hurt').style.opacity = 0), 120);
  }
  if (player.hp <= 0) { player.hp = 0; player.dead = true; player.deadT = t; play(player.obj, 'Death', 0.2, true); wizard(pick(LINES.death)); }
  else if (t > player.lockT && !cont) { play(player.obj, 'Hit', 0.12, true); player.lockT = t + 0.35; }
}

// ---------- old wizard ----------
const LINES = {
  intro: 'Stand straight, apprentice. Magic despises a slouch.',
  choose: 'Good. Now, which magic calls to you? Say its name.',
  fire: 'Fire it is. Make a fist to light it. Hold still, then punch to throw it.',
  move: 'Rock your shoulders to walk. Lean to turn. Lift up to jump, duck your head to roll.',
  kill: ['One less pest.', 'Clean cast!', 'Your teacher would be... mildly impressed.', 'Toasted. Well done.', 'Keep your fists warm, more are coming.'],
  death: ['Up you get. Even I died twice before breakfast once.', 'Dust yourself off. The world is still waiting.', 'Again. And this time, roll.'],
  elf: 'An elf. Friendly folk. Do not singe their hair.',
  Swamps: 'The Swamps. Goblins in packs, fairies in the air. Mind your boots.',
  Mountains: 'The Mountains. Dwarves and stone golems. Slow, but they hit hard.',
  Valleys: 'The Valleys. Orcs and trolls. Watch for flying rocks.',
  Meadow: 'The meadow. Safe ground, for now.',
  boss: 'Something huge sleeps here. Not yet, apprentice. Not yet.',
};
const pick = a => a[Math.floor(Math.random() * a.length)];
let wizQ = [], wizBusy = false;
function wizard(text) {
  wizQ.push(text); if (!wizBusy) nextWiz();
}
// the old wizard speaks his lines (browser speech, no server): low, slow, a little crackly
let wizVoiceObj = null, speakEnd = 0;
function pickVoice() {
  const vs = speechSynthesis.getVoices(); if (!vs.length) return null;
  const want = [/UK English Male/i, /George/i, /Daniel/i, /Ryan/i, /Guy/i, /David/i, /Male/i];
  for (const re of want) { const v = vs.find(v => re.test(v.name) && /^en/i.test(v.lang)); if (v) return v; }
  return vs.find(v => /^en-GB/i.test(v.lang)) ?? vs.find(v => /^en/i.test(v.lang)) ?? vs[0];
}
if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = () => { wizVoiceObj = pickVoice(); };
function speak(text, done) {
  if (!save.settings.wizVoice || !('speechSynthesis' in window)) { done(); return; }
  wizVoiceObj = wizVoiceObj ?? pickVoice();
  const u = new SpeechSynthesisUtterance(text);
  if (wizVoiceObj) u.voice = wizVoiceObj;
  u.pitch = 0.55; u.rate = 0.86; u.volume = 1;
  let fin = false; const end = () => { if (fin) return; fin = true; speakEnd = performance.now(); done(); };
  u.onend = end; u.onerror = end;
  setTimeout(end, 1500 + text.length * 110); // never wait forever if the browser stays silent
  // (Chrome can drop a line spoken right after cancel(), so wait a moment)
  if (speechSynthesis.speaking || speechSynthesis.pending) { speechSynthesis.cancel(); setTimeout(() => speechSynthesis.speak(u), 60); } else speechSynthesis.speak(u);
}
const wizSpeaking = () => ('speechSynthesis' in window && speechSynthesis.speaking) || performance.now() - speakEnd < 700;
function nextWiz() {
  const text = wizQ.shift(); if (!text) { wizBusy = false; return; }
  wizBusy = true;
  const w = $('wizard'); $('wizText').textContent = text;
  w.classList.remove('out'); w.classList.add('in');
  // the card stays until he has finished talking (and at least long enough to read)
  let read = false, said = false;
  const close = () => { if (!read || !said) return; w.classList.remove('in'); w.classList.add('out'); setTimeout(nextWiz, 700); };
  setTimeout(() => { read = true; close(); }, 2200 + text.length * 45);
  speak(text, () => { said = true; setTimeout(close, 300); });
}
function toast(text) { const e = $('toast'); e.textContent = text; e.classList.remove('show'); void e.offsetWidth; e.classList.add('show'); }
function banner(text) { const e = $('banner'); e.textContent = text; e.classList.remove('show'); void e.offsetWidth; e.classList.add('show'); }

// ---------- voice ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, voiceWant = false, onSpell = null;
function startVoice() {
  if (!SR) return false;
  rec = new SR(); rec.continuous = true; rec.interimResults = false; rec.lang = 'en-US';
  // while the wizard talks the microphone hears him too: ignore that
  rec.onresult = e => { if (wizSpeaking()) return; for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) command(e.results[i][0].transcript.toLowerCase()); };
  rec.onend = () => { if (voiceWant) try { rec.start(); } catch { } };
  rec.onerror = () => { };
  voiceWant = true; try { rec.start(); } catch { }
  return true;
}
function command(s) {
  $('heard').textContent = '"' + s.trim() + '"'; $('heard').classList.remove('show'); void $('heard').offsetWidth; $('heard').classList.add('show');
  if (onSpell && /\bfire\b|\bfier|\bfyre/.test(s)) { onSpell('fire'); return; }
  if (phase === 'play' && enc.command(s, clock.elapsedTime)) return; // "come Vex", "attack Lumi", ...
  if (/\bmap\b/.test(s)) toggleMap();
  else if (/\bpause\b|\bstop\b/.test(s)) setPause(true);
  else if (/\bresume\b|\bcontinue\b|\bplay\b|\bunpause\b/.test(s)) setPause(false);
}

// ---------- pause / map / settings ----------
let paused = false;
function setPause(p) { paused = p; $('pauseCard').hidden = !p; $('pauseBtn').textContent = p ? '▶' : '❚❚'; }
$('pauseBtn').onclick = () => setPause(!paused);
$('resumeBtn').onclick = () => setPause(false);
let mapOpen = false;
function toggleMap() { mapOpen = !mapOpen; $('bigmap').hidden = !mapOpen; }
$('bigmap').onclick = toggleMap;
$('gearBtn').onclick = () => { $('settings').hidden = !$('settings').hidden; };
$('closeSettings').onclick = () => { $('settings').hidden = true; };
for (const k of ['walk', 'turn', 'jump', 'roll', 'dead', 'camDist', 'camHeight']) {
  const el = $('s_' + k); el.value = save.settings[k];
  el.oninput = () => { save.settings[k] = +el.value; if (k in sens) sens[k] = +el.value; store(); };
}
$('s_preview').checked = save.settings.preview;
$('s_preview').onchange = () => { save.settings.preview = $('s_preview').checked; store(); };
for (const k of ['flipTurn', 'wizVoice', 'pad']) {
  const el = $('s_' + k); el.checked = save.settings[k];
  el.onchange = () => { save.settings[k] = el.checked; store(); if (k === 'pad') showPad(); if (k === 'wizVoice' && !el.checked && 'speechSynthesis' in window) speechSynthesis.cancel(); };
}

// ---------- on-screen buttons (play without camera, or alongside it) ----------
let playMode = 'buttons';
function showPad() {
  const on = phase !== 'menu' && (playMode === 'buttons' ? save.settings.pad : false);
  $('pad').hidden = !on;
  $('keysHelp').hidden = on || playMode !== 'buttons';
}
const sendKey = (type, code) => dispatchEvent(new KeyboardEvent(type, { code }));
document.querySelectorAll('#pad [data-key]').forEach(b => {
  const code = b.dataset.key;
  const up = e => { if (!b.classList.contains('down')) return; b.classList.remove('down'); sendKey('keyup', code); };
  b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { } b.classList.add('down'); sendKey('keydown', code); });
  b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
  b.addEventListener('contextmenu', e => e.preventDefault());
});
$('runBtn').addEventListener('pointerdown', e => { e.preventDefault(); const on = !keys.has('ShiftLeft'); if (on) keys.add('ShiftLeft'); else keys.delete('ShiftLeft'); $('runBtn').classList.toggle('on', on); });
$('recal').onclick = () => { $('settings').hidden = true; if (tracker) { tracker.recalibrate(); phase = 'calibrate'; $('calib').hidden = false; wizard(LINES.intro); } };

// ---------- keyboard (testing / no camera) ----------
const keys = new Set();
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  keys.add(e.code);
  if (phase !== 'play') return;
  const t = clock.elapsedTime;
  if (e.code === 'KeyF') cast('fireball', 'R', null, 1, t);
  if (e.code === 'KeyG') cast('bomb', 'L', null, 1, t);
  if (e.code === 'KeyV') cast('sparks', 'R', null, 1, t);
  if (e.code === 'KeyM') toggleMap();
  if (e.code === 'KeyP') setPause(!paused);
  if (e.code === 'KeyC') doRoll(t);
  if (e.code === 'Space') doJump();
  enc.key(e.code, t);
});
addEventListener('keyup', e => keys.delete(e.code));

// ---------- start flow ----------
const video = $('cam');
let tracker = null, phase = 'menu', gender = save.gender ?? 'male';
const pickG = g => { gender = g; document.querySelectorAll('.gcard').forEach(c => c.classList.toggle('on', c.dataset.g === g)); };
document.querySelectorAll('.gcard').forEach(c => c.onclick = () => pickG(c.dataset.g));
pickG(gender);
makePlayer(gender);
$('startBtn').disabled = false; $('startBtn').textContent = 'Play with camera';
$('kbBtn').disabled = false;

$('startBtn').onclick = async () => {
  const b = $('startBtn'); b.disabled = true; b.textContent = 'Starting camera...';
  try {
    // ask for the microphone first (voice commands need it), then the camera
    try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); s.getTracks().forEach(t => t.stop()); } catch { }
    tracker = new Tracker(video);
    b.textContent = 'Loading body tracking...';
    await tracker.start();
  } catch (err) {
    b.disabled = false; b.textContent = 'Try again';
    $('startErr').textContent = 'Could not start the camera: ' + err.message; return;
  }
  begin(true);
};
$('kbBtn').onclick = () => begin(false);

function begin(withCam) {
  save.gender = gender; store();
  makePlayer(gender);
  $('menu').hidden = true; $('hud').hidden = false;
  startVoice();
  if (withCam) { playMode = 'camera'; phase = 'calibrate'; $('calib').hidden = false; wizard(LINES.intro); }
  else { playMode = 'buttons'; afterCalib(); }
}
function afterCalib() {
  $('calib').hidden = true;
  if (save.spell) { startPlay(); return; }
  phase = 'spell'; $('spellPick').hidden = false; wizard(LINES.choose);
  if (!SR) $('spellFallback').hidden = false;
  onSpell = s => { save.spell = s; store(); onSpell = null; $('spellPick').hidden = true; wizard(LINES.fire); startPlay(); };
}
$('fireCard').onclick = () => { if (onSpell) onSpell('fire'); }; // clicking also works (no microphone / keyboard mode)
function startPlay() {
  phase = 'play'; showPad();
  if (!save.seen.move && tracker) { wizard(LINES.move); save.seen.move = true; store(); }
  lastDistrict = null;
}

// ---------- jump / roll ----------
function doJump() { if (player.onGround && !player.dead) { player.vy = 6.5; player.onGround = false; } }
function doRoll(t) { if (t - player.rollT > 0.9 && !player.dead && player.onGround) { player.rollT = t; player.lockT = t + 0.7; play(player.obj, 'Roll', 0.08, true); } }

// ---------- HUD ----------
const mini = $('mini').getContext('2d');
const prev = $('preview').getContext('2d');
const big = $('bigmapCanvas').getContext('2d');
function drawMini() {
  const S = 180, c = mini, mPerPx = 1.3, k = 400 / SIZE;
  c.clearRect(0, 0, S, S);
  c.save(); c.beginPath(); c.arc(S / 2, S / 2, S / 2 - 2, 0, 7); c.clip();
  // map image around the player, north up
  const px = (player.pos.x / SIZE + 0.5) * 400, pz = (player.pos.z / SIZE + 0.5) * 400, span = S * mPerPx * k;
  c.drawImage(mapImg, px - span / 2, pz - span / 2, span, span, 0, 0, S, S);
  const toS = (x, z) => [S / 2 + (x - player.pos.x) / mPerPx, S / 2 + (z - player.pos.z) / mPerPx];
  for (const m of mobs) { if (m.state === 'dead') continue; const [x, y] = toS(m.obj.position.x, m.obj.position.z); c.fillStyle = '#e8453c'; c.beginPath(); c.arc(x, y, 3, 0, 7); c.fill(); }
  for (const e of elves) { const [x, y] = toS(e.obj.position.x, e.obj.position.z); c.fillStyle = '#2fbf6a'; c.beginPath(); c.arc(x, y, 3, 0, 7); c.fill(); }
  c.restore();
  // player arrow
  c.save(); c.translate(S / 2, S / 2); c.rotate(-player.yaw + Math.PI);
  c.fillStyle = '#3b6fd6'; c.strokeStyle = '#fff'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(0, -8); c.lineTo(6, 7); c.lineTo(0, 3); c.lineTo(-6, 7); c.closePath(); c.fill(); c.stroke(); c.restore();
  c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 4; c.beginPath(); c.arc(S / 2, S / 2, S / 2 - 2, 0, 7); c.stroke();
  c.fillStyle = '#334'; c.font = '600 11px system-ui'; c.textAlign = 'center'; c.fillText('N', S / 2, 14);
}
function drawBig() {
  const c = big, W = c.canvas.width = Math.min(innerWidth, innerHeight) * 0.86, k = W / SIZE;
  c.canvas.height = W;
  c.drawImage(mapImg, 0, 0, W, W);
  const toS = (x, z) => [(x / SIZE + 0.5) * W, (z / SIZE + 0.5) * W];
  c.font = '700 16px system-ui'; c.textAlign = 'center';
  for (const [n, x, z] of [['Mountains', 0, -200], ['Swamps', -260, -60], ['Valleys', 260, -80], ['Meadow', 0, 70]]) { const [a, b] = toS(x, z); c.fillStyle = 'rgba(30,40,60,.75)'; c.fillText(n, a, b); }
  for (const b of BOSSES) {
    // boss spots are only shown as a 100 m circle
    const [a, y] = toS(b.pos.x + 20, b.pos.z - 15);
    c.strokeStyle = save.bosses.includes(b.key) ? 'rgba(60,170,90,.9)' : 'rgba(220,60,50,.85)'; c.lineWidth = 3; c.setLineDash([8, 6]);
    c.beginPath(); c.arc(a, y, 100 * k, 0, 7); c.stroke(); c.setLineDash([]);
  }
  const [x, y] = toS(player.pos.x, player.pos.z);
  c.save(); c.translate(x, y); c.rotate(-player.yaw + Math.PI); c.fillStyle = '#3b6fd6'; c.strokeStyle = '#fff'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(0, -11); c.lineTo(8, 9); c.lineTo(0, 4); c.lineTo(-8, 9); c.closePath(); c.fill(); c.stroke(); c.restore();
}
function drawHud() {
  if (!$('pad').hidden) { const v = !!save.pets?.vex, l = !!save.pets?.lumi; $('petPad').hidden = !v && !l; for (const id of ['pb_vex1', 'pb_vexQ']) $(id).hidden = !v; for (const id of ['pb_lumi2', 'pb_lumiE']) $(id).hidden = !l; }
  $('hpFill').style.width = (player.hp / player.maxHp * 100) + '%';
  $('hpText').textContent = Math.ceil(player.hp);
  document.querySelectorAll('.ms').forEach((e, i) => e.classList.toggle('done', save.bosses.includes(BOSSES[i].key)));
}

// ---------- main loop ----------
const clock = new THREE.Clock();
let lastDistrict = null, saveT = 0;
const camPos = new V3(), camLook = new V3();
let camBoss = 0;
function placeCamera(dt, snap) {
  // during a boss fight the camera eases back and up so the whole boss stays in view
  camBoss += ((window.__game?.enc.busy() ? 1 : 0) - camBoss) * (1 - Math.exp(-dt * 1.5));
  const f = fwdOf(player.yaw), dist = save.settings.camDist + camBoss * 9, hgt = save.settings.camHeight + camBoss * 4;
  const want = player.pos.clone().addScaledVector(f, -dist).add(new V3(0, hgt, 0));
  want.y = Math.max(want.y, groundAt(want.x, want.z) + 1.2);
  const look = player.pos.clone().add(new V3(0, 1.5 + camBoss * 5, 0)).addScaledVector(f, 2 + camBoss * 6);
  if (snap) { camPos.copy(want); camLook.copy(look); }
  camPos.lerp(want, 1 - Math.exp(-dt * 6)); camLook.lerp(look, 1 - Math.exp(-dt * 10));
  camera.position.copy(camPos);
  if (shake > 0) camera.position.add(new V3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(shake * shake * 0.35));
  camera.lookAt(camLook);
}
player.pos.y = groundAt(player.pos.x, player.pos.z);
placeCamera(0, true);

function loop() {
  requestAnimationFrame(loop); // first, so one bad frame never freezes the game
  const dt = Math.min(0.05, clock.getDelta()), t = clock.elapsedTime, nowMs = performance.now();
  const ctl = tracker ? tracker.update(nowMs) : { walk: 0, turn: 0, events: [] };

  if (phase === 'calibrate') {
    const p = tracker.calibrate(dt);
    $('calibRing').style.setProperty('--p', p);
    $('calibMsg').textContent = !tracker.out.seen ? 'Move back until your head and shoulders are in view' : p > 0 ? 'Hold still...' : 'Sit up straight and look at the screen';
    if (p >= 1) afterCalib();
  }
  if (tracker && save.settings.preview && phase !== 'menu') { $('preview').hidden = false; tracker.drawPreview(prev, 192, 108); } else $('preview').hidden = true;
  if (phase === 'calibrate') { tracker.drawPreview($('calibCam').getContext('2d'), 320, 180); }

  const live = phase === 'play' && !paused;
  if (live) step(dt, t, ctl);
  // animations keep running for the menu backdrop, freeze on pause
  if (!paused) { mixers.forEach(m => m.update(dt)); fire.update(dt); }
  if (phase === 'menu') { player.yaw += dt * 0.15; }
  player.obj.position.copy(player.pos); player.obj.rotation.y = player.yaw;
  placeCamera(dt, false);
  world.tick(t, player.pos);
  shake = Math.max(0, shake - dt * 2);
  for (const m of mobs) m.bar.quaternion.copy(camera.quaternion).premultiply(m.obj.quaternion.clone().invert());
  if (phase === 'play') { drawMini(); drawHud(); if (mapOpen) drawBig(); }
  renderer.render(scene, camera);
}

function step(dt, t, ctl) {
  // ---- movement ----
  let walk = ctl.walk, turn = ctl.turn * (save.settings.flipTurn ? -1 : 1);
  if (keys.has('KeyW') || keys.has('ArrowUp')) walk = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 2 : 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) turn = -1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) turn = 1;
  if (ctl.jump) doJump();
  if (ctl.roll) doRoll(t);
  if (player.dead) {
    walk = 0; turn = 0;
    if (t - player.deadT > 3.5) {
      // died in a boss fight: back up 100 m outside its area (the boss resets); else at the start
      const r = enc.respawnPoint();
      player.dead = false; player.hp = player.maxHp; player.shield = 0;
      if (r) { player.pos.set(r.pos.x, 0, r.pos.z); player.yaw = r.yaw; } else { player.pos.set(SPAWN.x, 0, SPAWN.z); player.yaw = Math.PI; }
      player.pos.y = groundAt(player.pos.x, player.pos.z);
      play(player.obj, 'Idle', 0.4); placeCamera(0, true);
    }
  }
  player.yaw -= turn * 1.9 * dt;
  const rolling = t - player.rollT < 0.6;
  const target = rolling ? 7.5 : walk === 2 ? 7.5 : walk === 1 ? 3.4 : 0;
  player.speed += (target - player.speed) * (1 - Math.exp(-dt * 8));
  const f = fwdOf(player.yaw);
  const next = player.pos.clone().addScaledVector(f, player.speed * dt);
  const gNext = groundAt(next.x, next.z);
  if (Math.hypot(next.x, next.z) < EDGE && gNext > WATER - 0.6) { player.pos.x = next.x; player.pos.z = next.z; }
  // gravity + ground
  const g = groundAt(player.pos.x, player.pos.z);
  player.vy -= 20 * dt; player.pos.y += player.vy * dt;
  if (player.pos.y <= g) { player.pos.y = g; player.vy = 0; player.onGround = true; }
  if (!player.dead && t > player.lockT) play(player.obj, !player.onGround ? 'Idle' : player.speed > 5 ? 'Run' : player.speed > 0.6 ? 'Walk' : 'Idle');
  if (t - player.lastHurt > 5 && !player.dead) player.hp = Math.min(player.maxHp, player.hp + 4 * dt);

  // ---- spells from hands ----
  const handFire = { L: false, R: false };
  if (tracker) {
    for (const h of tracker.hands.values()) {
      if (!h.ready || now(h)) continue;
      const side = h.side2 ?? 'R';
      if (h.lit) handFire[side] = h.fist ? 2 : 1;
      if (h.beam && h.lit && h.poseT > 0) beamFrom(side, h.dir, h.power, dt, t);
    }
    for (const e of ctl.events) {
      if (player.dead) break;
      if (e.type === 'fireball') cast('fireball', e.hand ?? 'R', e.dir, e.power, t);
      if (e.type === 'bomb') cast('bomb', e.hand ?? 'R', e.dir, e.power, t);
      if (e.type === 'snap') cast('sparks', e.hand ?? 'R', null, e.power, t);
    }
  } else { handFire.R = 1; }
  if (keys.has('KeyB')) beamFrom('R', null, 1, dt, t);
  if (!beamOn) beam.hide();
  beamOn = false;
  for (const s of ['L', 'R']) if (handFire[s]) fire.flame(fistPos(s), handFire[s] === 2 ? 0.2 : 0.14, dt, handFire[s] === 2 ? 110 : 60);

  // ---- projectiles ----
  for (let i = proj.length - 1; i >= 0; i--) {
    const p = proj[i]; p.life -= dt;
    if (p.kind === 'bomb') p.vel.y -= 14 * dt;
    p.pos.addScaledVector(p.vel, dt);
    fire.flame(p.pos, p.r * (p.kind === 'bomb' ? 0.8 : 1), dt, 400); p.core.position.copy(p.pos); p.core.scale.setScalar(1 + Math.sin(t * 30) * 0.12);
    let hit = p.life <= 0 || p.pos.y < groundAt(p.pos.x, p.pos.z);
    for (const tg of targets()) { if (tg.c.distanceTo(p.pos) < tg.r + p.r) { hit = true; if (p.kind === 'fireball') tg.hurt(30 * p.power, t, p.pos); break; } }
    if (hit) { if (p.kind === 'bomb') explode(p.pos, p.power, t); else fire.burst(p.pos, 0.25 * p.power, 40); scene.remove(p.core); proj.splice(i, 1); }
  }
  for (let i = foes.length - 1; i >= 0; i--) {
    const p = foes[i]; p.life -= dt;
    if (p.kind === 'rock') p.vel.y -= 14 * dt;
    p.pos.addScaledVector(p.vel, dt); p.mesh.position.copy(p.pos); if (p.spin) { p.mesh.rotation.x += p.spin.x * dt; p.mesh.rotation.y += p.spin.y * dt; p.mesh.rotation.z += p.spin.z * dt; } else p.mesh.rotation.x += dt * 5;
    if (p.kind === 'bolt') fire.flame(p.pos, 0.12, dt, 60, new THREE.Color(0xd06bff));
    let gone = p.life <= 0 || p.pos.y < groundAt(p.pos.x, p.pos.z) - 0.2;
    if (p.pos.distanceTo(chest()) < 0.9) { hurtPlayer(p.dmg, t); gone = true; }
    for (const pet of Object.values(enc.pets)) if (pet.state === "here" && pet.pos.distanceTo(p.pos) < 0.7) { enc.petHit(pet, p.dmg, t); gone = true; }
    if (gone) { scene.remove(p.mesh); foes.splice(i, 1); }
  }

  // ---- camps: spawn near, remove far ----
  for (const c of camps) {
    const d = Math.hypot(c.x - player.pos.x, c.z - player.pos.z);
    if (!c.active && d < 90 && t - c.clearedAt > 45) spawnCamp(c, t);
    if (c.active && d > 150) { [...c.mobs].forEach(despawn); c.active = false; }
    if (c.active && c.mobs.length === 0) { c.active = false; c.clearedAt = t; }
  }
  // ---- mob AI ----
  for (const m of [...mobs]) mobStep(m, dt, t);

  // ---- elves, districts, boss areas ----
  for (const e of elves) { if (!e.met && e.obj.position.distanceTo(player.pos) < 7) { e.met = true; if (!save.seen.elf) { save.seen.elf = true; store(); wizard(LINES.elf); } } e.obj.lookAt(player.pos.x, e.obj.position.y, player.pos.z); }
  const dName = districtAt(player.pos.x, player.pos.z);
  if (dName !== lastDistrict) { if (lastDistrict !== null || true) banner(dName); if (!save.seen['d_' + dName]) { save.seen['d_' + dName] = true; store(); wizard(LINES[dName]); } lastDistrict = dName; }
  enc.step(dt, t);
  for (const r of ripples) r.tick(dt);

  saveT += dt; if (saveT > 4 && !player.dead) { saveT = 0; save.x = player.pos.x; save.z = player.pos.z; save.yaw = player.yaw; store(); }
}
const now = h => performance.now() / 1000 - h.lastT > 0.15; // hand lost for a moment
let beamOn = false;
function beamFrom(side, dir, power, dt, t) {
  beamOn = true;
  const from = fistPos(side);
  let d = handToWorld(dir); d = autoAim(from, d, 0.35, 35);
  // the beam stops at the first thing it touches
  let len = 35, first = null;
  for (const tg of targets()) {
    const v = tg.c.clone().sub(from), along = v.dot(d);
    if (along < 0 || along > len + tg.r) continue;
    const side = v.clone().addScaledVector(d, -along).length();
    if (side < tg.r) { const a = Math.max(0, along - Math.sqrt(tg.r * tg.r - side * side)); if (a < len) { len = a; first = tg; } }
  }
  if (first) first.hurt(40 * power * dt, t, null);
  beam.set(from, d, len, 0.22 * Math.sqrt(power), t);
  for (let k = 0; k < 6; k++) fire.flame(from.clone().addScaledVector(d, Math.random() * len), 0.25, dt, 30);
  fire.flame(from.clone().addScaledVector(d, len), 0.3, dt, 120);
}

function mobStep(m, dt, t) {
  const o = m.obj, st = m.st, p = o.position;
  const ease = r => 1 - Math.exp(-r * dt);
  // death: the clip plays out, then the body sinks slowly into the ground
  if (m.state === 'dead') { const k = Math.max(0, t - m.deadT - 2.2); p.y -= dt * 0.9 * Math.min(1, k * 2); if (t - m.deadT > 4.2) despawn(m); return; }
  const toP = player.pos.clone().sub(p).setY(0), d = toP.length();
  const ground = groundAt(p.x, p.z) + (st.fly ? st.fly + Math.sin(t * 2.5 + p.x) * 0.15 : 0);
  m.v = m.v ?? 0;
  // knock-back slide (eases out over ~0.3 s)
  if (m.kb) { p.addScaledVector(m.kb, dt); m.kb.multiplyScalar(Math.exp(-9 * dt)); if (m.kb.lengthSq() < 0.01) m.kb = null; }
  if (t < m.stunT) { m.v *= Math.exp(-10 * dt); p.y += (ground - p.y) * ease(12); return; }
  if (m.state === 'idle' && d < st.sight && !player.dead) { m.state = 'chase'; }
  if (m.state !== 'idle' && (player.dead || d > st.sight * 2 || p.distanceTo(m.home.clone().setY(p.y)) > 70)) { m.state = 'idle'; m.wander = m.home.clone(); }
  let speed = 0, face = null;
  if (m.state === 'idle') {
    if (!m.wander || p.distanceTo(m.wander.clone().setY(p.y)) < 1) m.wander = Math.random() < 0.01 ? m.home.clone().add(new V3(rand(-8, 8), 0, rand(-8, 8))) : m.wander;
    if (m.wander) { const v = m.wander.clone().sub(p).setY(0); if (v.length() > 1) { speed = st.speed * 0.35; face = v.normalize(); } else m.wander = null; }
  } else {
    face = toP.clone().normalize();
    const want = st.ranged ? st.range * 0.7 : st.range * 0.8;
    if (d > want) speed = st.speed * Math.min(1, (d - want) / 1.5 + 0.3); // slows as it arrives
    else if (st.ranged && d < want * 0.5) { speed = -st.speed * 0.6; }
    if (m.kind === 'fairy') { m.side = (m.side ?? 0) + (Math.sin(t * 1.3 + m.strafe * 5) * 2.5 - (m.side ?? 0)) * ease(3); p.addScaledVector(new V3(-face.z, 0, face.x), m.side * dt); }
    // attack: the hit lands on the swing's impact frame (about 45% into the clip), not when it starts
    if (d < st.range && t > m.cdT && !(m.lockT > t)) {
      const dur = o.userData.actions?.Attack?.getClip().duration ?? 1;
      m.cdT = t + st.cd; m.attackAt = t + clamp(dur * 0.45, 0.35, 0.9);
      play(o, 'Attack', 0.18, true); m.lockT = t + clamp(dur * 0.92, 0.6, 1.6);
    }
  }
  if (m.attackAt && t >= m.attackAt) {
    m.attackAt = 0;
    if (st.ranged === 'bolt') { const from = p.clone().add(new V3(0, st.h * 0.5, 0)); foes.push({ kind: 'bolt', pos: from, vel: chest().sub(from).normalize().multiplyScalar(13), life: 3, dmg: st.dmg, mesh: boltMesh() }); }
    else if (st.ranged === 'rock') { const from = p.clone().add(new V3(0, st.h * 0.9, 0)), tgt = chest(), flat = tgt.clone().sub(from).setY(0), T = Math.max(0.6, flat.length() / 16); const vel = flat.divideScalar(T); vel.y = (tgt.y - from.y) / T + 0.5 * 14 * T; foes.push({ kind: 'rock', pos: from, vel, life: 4, dmg: st.dmg, mesh: rockMesh(), spin: new V3(rand(-4, 4), rand(-4, 4), rand(-4, 4)) }); }
    else if (st.slam) { fire.sparks(p.clone().addScaledVector(toP.clone().normalize(), 1.5).setY(groundAt(p.x, p.z) + 0.2), 0.6, 30); if (d < st.slam) hurtPlayer(st.dmg, t); shake = Math.min(1, shake + 0.3); }
    else if (d < st.range + 0.6) hurtPlayer(st.dmg, t);
  }
  // speed eases up and down (no instant starts / stops); frozen during a swing
  m.v += ((m.lockT > t ? 0 : speed) - m.v) * ease(m.lockT > t ? 10 : 5);
  if (Math.abs(m.v) > 0.01) {
    const dir = m.moveDir = (m.moveDir ?? fwdOf(o.rotation.y)).lerp(face ?? fwdOf(o.rotation.y), ease(6)).normalize();
    const nx = p.x + dir.x * m.v * dt, nz = p.z + dir.z * m.v * dt;
    if (groundAt(nx, nz) > WATER - 0.3 || st.fly) { p.x = nx; p.z = nz; }
  }
  // keep mobs off the player and from stacking on each other (soft push, not a snap)
  { const v = p.clone().sub(player.pos).setY(0), l = v.length(), want = 0.5 + st.h * 0.3; if (l < want && l > 1e-3) p.addScaledVector(v.normalize(), (want - l) * ease(14)); }
  for (const n of m.camp.mobs) { if (n === m || n.state === 'dead') continue; const v = p.clone().sub(n.obj.position).setY(0), l = v.length(), want = (st.h + n.st.h) * 0.3; if (l < want && l > 1e-3) p.addScaledVector(v.normalize(), (want - l) * 0.5 * ease(10)); }
  p.y += (ground - p.y) * ease(st.fly ? 6 : 20);
  if (face) { const a = Math.atan2(face.x, face.z); let da = a - o.rotation.y; da = Math.atan2(Math.sin(da), Math.cos(da)); o.rotation.y += da * ease(m.lockT > t ? 3 : 7); }
  const sp = Math.abs(m.v);
  if (!(m.lockT > t)) play(o, sp > st.speed * 0.6 ? (st.speed > 3 ? 'Run' : 'Walk') : sp > 0.25 ? 'Walk' : 'Idle', 0.3);
  // match walk cycle speed to how fast it really moves (no foot sliding)
  const cur = o.userData.cur; if (cur && !(m.lockT > t)) cur.timeScale = sp > 0.25 ? clamp(sp / (st.speed * (cur === o.userData.actions.Run ? 1 : 0.6)), 0.6, 1.4) : 1; else if (cur) cur.timeScale = 1;
}
const boltGeo = new THREE.SphereGeometry(0.18, 10, 8), boltMat = new THREE.MeshBasicMaterial({ color: 0xe9a8ff });
const rockGeo = new THREE.DodecahedronGeometry(0.45, 0), rockMat = new THREE.MeshLambertMaterial({ color: 0x8d8a80, flatShading: true });
const coreMat = new THREE.MeshBasicMaterial({ color: 0xffd27a }), coreGlow = new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.5, depthWrite: false });
function coreMesh(r) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), coreMat); m.add(new THREE.Mesh(new THREE.SphereGeometry(r * 1.7, 14, 10), coreGlow)); scene.add(m); return m; }
function boltMesh() { const m = new THREE.Mesh(boltGeo, boltMat); scene.add(m); return m; }
function rockMesh() { const m = new THREE.Mesh(rockGeo, rockMat); m.castShadow = true; scene.add(m); return m; }


// ---------- water ripples (hydra dives, splashes) ----------
const ripples = [];
const ripGeo = new THREE.RingGeometry(0.85, 1, 48);
function rippleAt(pos) {
  const m = new THREE.Mesh(ripGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(pos.x, WATER + 0.05, pos.z); scene.add(m);
  const r = { age: 0, tick(dt) { r.age += dt; const k = r.age / 1.8; m.scale.setScalar(1 + k * 7); m.material.opacity = 0.7 * (1 - k) * (1 - k); if (k >= 1) { scene.remove(m); m.material.dispose(); ripples.splice(ripples.indexOf(r), 1); } } };
  ripples.push(r);
}

// ---------- bosses + pets ----------
const enc = setupEncounters({
  scene, fire, player, save, store, fwdOf, chest, targets, hurtPlayer, wizard, banner, toast, rippleAt,
  shake: k => (shake = Math.min(1, shake + k)), now: () => clock.elapsedTime,
});
requestAnimationFrame(loop);
// test hook: run the game forward by `sec` seconds at 30 fps (works even when the tab is in the background)
function sim(sec, ctl = { walk: 0, turn: 0, events: [] }) {
  const dt = 1 / 30;
  for (let i = 0; i < sec * 30; i++) { clock.elapsedTime += dt; step(dt, clock.elapsedTime, ctl); mixers.forEach(m => m.update(dt)); fire.update(dt); player.obj.position.copy(player.pos); player.obj.rotation.y = player.yaw; placeCamera(dt, false); }
  renderer.render(scene, camera);
}
window.__game = { player, mobs, camps, save, scene, camera, enc, setPhase: p => (phase = p), clock, sim, keys, wizard };
