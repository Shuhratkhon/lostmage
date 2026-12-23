// Model lab: look at every sculpt and animation. ?m=mageMale picks one.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { sculpt, instance, detailReady } from './surface.js';
import { bipedClips } from './rig.js';
import { Cloth } from './cloth.js';
import { loadReal, wear } from './real.js';
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); renderer.setSize(innerWidth, innerHeight); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.02, 400), ctl = new OrbitControls(camera, renderer.domElement);
{ const s = new THREE.Scene(), g = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 p; void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 p; void main(){vec3 d=normalize(p);vec3 c=mix(vec3(.75,.85,1.),vec3(.25,.45,.85),clamp(d.y,0.,1.));c=mix(c,vec3(.22,.24,.14),smoothstep(.02,-.1,d.y));gl_FragColor=vec4(c,1.);}' })); s.add(g); scene.environment = new THREE.PMREMGenerator(renderer).fromScene(s, 0.02).texture; scene.background = new THREE.Color(0xb9c4cc); }
const sun = new THREE.DirectionalLight(0xfff0d8, 3.2); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.01; scene.add(sun, sun.target);
const ground = new THREE.Mesh(new THREE.CircleGeometry(200, 48), new THREE.MeshStandardMaterial({ color: 0x6f7560, roughness: 1 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
const ui = document.getElementById('ui'), info = document.getElementById('info'), clock = new THREE.Clock();
let cur = null, name = new URLSearchParams(location.search).get('m') || 'mageMale';
const { DEFS } = await import('./defs.js');
let STY = {}, MAKE = {}; try { ({ STYLES: STY } = await import('./styles.js')); } catch (e) { console.warn('styles', e.message); }
async function show(n, anim = 'Idle') {
  await detailReady; const art = await sculpt(n);
  if (cur) scene.remove(cur.root);
  const real = await loadReal(n), I = instance(art, { cull: false }); if (real) wear(I, real, { cull: false }); cur = I; name = n; scene.add(I.root);
  if (art.bones.some(b => b.name === 'UpperLegL')) { I.clips = bipedClips(art, STY[n]); I.mixer = new THREE.AnimationMixer(I.root); I.actions = Object.fromEntries(Object.entries(I.clips).map(([k, c]) => [k, I.mixer.clipAction(c)])); }
  if (art.info.cloth) I.cloth = new Cloth(I);
  play(anim); const b = art.body.boundingBox, h = real ? 1.84 : b.max.y - b.min.y; I.h = h;
  sun.position.set(h * 1.2, h * 2, h * 1.6); Object.assign(sun.shadow.camera, { left: -h * 1.2, right: h * 1.2, top: h * 1.2, bottom: -h * 1.2, near: 0.01, far: h * 8 }); sun.shadow.camera.updateProjectionMatrix();
  info.textContent = `${n}: ${art.body.attributes.position.count} points, ${art.body.index.count / 3 | 0} triangles, ${art.hair ? art.hair.index.count / 3 : 0} hair, ${art.ms} ms`;
  ui.querySelectorAll('.m').forEach(e => e.classList.toggle('on', e.textContent === n));
}
let frozen = null;
function play(n) { if (!cur?.actions) return; for (const a of Object.values(cur.actions)) a.stop(); const a = cur.actions[n]; a?.reset().play(); cur.playing = n; }
function view(yaw = 0.5, dist = 2.6, h = 0.55, ty = 0.5, fov = 35) { const H = cur.h; camera.fov = fov; camera.updateProjectionMatrix(); ctl.target.set(0, H * ty, 0); camera.position.set(Math.sin(yaw) * dist * H, H * h, Math.cos(yaw) * dist * H); ctl.update(); renderer.render(scene, camera); }
for (const n of Object.keys(DEFS)) { const b = document.createElement('button'); b.className = 'm'; b.textContent = n; b.onclick = () => show(n).then(() => view()); ui.append(b); }
for (const n of ['Idle', 'Walk', 'Run', 'Attack', 'Hit', 'Death', 'Roll', 'Jump']) { const b = document.createElement('button'); b.textContent = n; b.style.background = '#345'; b.onclick = () => play(n); ui.append(b); }
await show(name); view();
function step(dt) { cur.mixer?.update(dt); cur.cloth?.step(dt); cur.tick?.(dt); cur.blink?.(dt); }
renderer.setAnimationLoop(() => { const dt = Math.min(0.05, clock.getDelta()); if (!frozen) step(dt); ctl.update(); renderer.render(scene, camera); });
// draw a contact sheet: several moments / angles in one picture
window.__lab = { show, play, view, step, THREE, scene, camera, renderer, get cur() { return cur; }, freeze: v => (frozen = v),
  at(n, t) { play(n); frozen = true; const a = cur.actions[n]; cur.mixer.setTime(0); const d = a.getClip().duration; for (let i = 0; i < 20; i++) { cur.mixer.update(d * t / 20); cur.cloth?.step(1 / 60); } },
};
window.__ready = true;
// contact sheet: list of [anim, time 0..1, yaw, dist, height, targetY, fov] drawn side by side
window.__sheet = async (n, list, cols = 4, W = 1200) => {
  if (name !== n || !cur) await show(n); const w = W / cols | 0, h = w * 1.25 | 0, c = document.createElement('canvas'); c.width = w * cols; c.height = h * Math.ceil(list.length / cols); const g = c.getContext('2d');
  renderer.setPixelRatio(1); renderer.setSize(w, h); camera.aspect = w / h;
  list.forEach(([a, t, y, d, ht, ty, f], i) => { if (a) __lab.at(a, t); view(y ?? 0.5, d ?? 2.6, ht ?? 0.55, ty ?? 0.5, f ?? 35); g.drawImage(renderer.domElement, (i % cols) * w, (i / cols | 0) * h); });
  let im = document.getElementById('sheet'); if (!im) { im = document.createElement('div'); im.id = 'sheet'; im.style.cssText = 'position:fixed;inset:0;background:#222;z-index:9'; document.body.append(im); } im.innerHTML = ''; c.style.cssText = 'max-width:100%;max-height:100%'; im.append(c); return info.textContent;
};
// several creatures in one picture: [name, anim, time, yaw, dist, height, targetY, fov]
window.__multi = async (shots, cols, W = 1200) => {
  const w = W / cols | 0, h = w * 1.2 | 0, c = document.createElement('canvas'), log = []; c.width = W; c.height = h * Math.ceil(shots.length / cols); const g = c.getContext('2d'); renderer.setPixelRatio(1); let last = '';
  for (let i = 0; i < shots.length; i++) { const [n, a, t, y, d, ht, ty, f] = shots[i]; try { if (n !== last) { await show(n); last = n; log.push(info.textContent); } renderer.setSize(w, h); camera.aspect = w / h; if (a && cur.actions) __lab.at(a, t); view(y ?? 0.5, d ?? 2.6, ht ?? 0.55, ty ?? 0.5, f ?? 35); g.drawImage(renderer.domElement, (i % cols) * w, (i / cols | 0) * h); } catch (e) { log.push(n + ': ' + (e.stack || e).toString().slice(0, 400)); } }
  let e = document.getElementById('sheet'); if (!e) { e = document.createElement('div'); e.id = 'sheet'; e.style.cssText = 'position:fixed;inset:0;background:#222;z-index:9'; document.body.append(e); } e.innerHTML = ''; c.style.cssText = 'max-width:100%;max-height:100%'; e.append(c); return log;
};
// bosses and pets move by code: ?b=centaur shows them
window.__boss = async (n, moves, o = {}) => {
  const M = await import('../models.js'), BB = await import('../bosses.js'); await M.need(...({ centaur: ['centaur', 'spear'], hydra: ['hydraBody', 'hydraNeck'], dragon: ['dragon'], vex: ['vex'], lumi: ['lumi'], fairy: ['fairy'] }[n]));
  if (cur) { scene.remove(cur.root ?? cur.obj); } const st = { name: 'Idle', t0: 0 }, m = { centaur: BB.makeCentaur, hydra: BB.makeHydra, dragon: BB.makeDragon }[n]?.(st) ?? { obj: { vex: M.makeVex, lumi: M.makeLumi }[n]?.() ?? M.creature(n) };
  scene.add(m.obj); cur = { obj: m.obj, root: m.obj, h: o.h ?? 10 }; const H = cur.h; sun.position.set(H * 1.2, H * 2, H * 1.6); Object.assign(sun.shadow.camera, { left: -H * 2, right: H * 2, top: H * 2, bottom: -H * 2, near: 0.1, far: H * 8 }); sun.shadow.camera.updateProjectionMatrix();
  const cols = o.cols ?? 4, W = 1200, w = W / cols | 0, h = w * (o.asp ?? 0.9) | 0, c = document.createElement('canvas'), g = c.getContext('2d'); c.width = W; c.height = h * Math.ceil(moves.length / cols); renderer.setPixelRatio(1); renderer.setSize(w, h); camera.aspect = w / h; camera.far = 900; let t = 1;
  moves.forEach(([name, sec, yaw = 0.8, dist = 2.6, ht = 0.6, ty = 0.5, ex = {}], i) => { m.speed = ex.speed ?? 0; m.fly = ex.fly ?? false; m.alt = ex.alt ?? 0; m.dive = 0; m.obj.position.y = m.alt; if (ex.pre) { m.set?.(ex.pre, t); for (let q = 0; q < 45; q++) { t += 1 / 30; m.tick?.(t, 0); } } if (m.set) { st.name = '-'; m.set(name, t); } else M.play(m.obj, name, 0.1, true); m.look = ex.look ? new THREE.Vector3(...ex.look) : null; for (let q = 0; q < sec * 30; q++) { t += 1 / 30; m.tick?.(t, 0); M.animate(1 / 30, new THREE.Vector3()); } view(yaw, dist, ht, ty, 35); g.drawImage(renderer.domElement, (i % cols) * w, (i / cols | 0) * h); });
  let e = document.getElementById('sheet'); if (!e) { e = document.createElement('div'); e.id = 'sheet'; e.style.cssText = 'position:fixed;inset:0;background:#222;z-index:9'; document.body.append(e); } e.innerHTML = ''; c.style.cssText = 'max-width:100%;max-height:100%'; e.append(c); return 'ok';
};
