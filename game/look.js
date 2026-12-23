// The film look: bright things glow, colours are graded like film, edges darken a little.
// Also watches the frame rate and trades sharpness and grass for smoothness on slow laptops.
import * as THREE from 'three';
import { quality } from './world.js';
import { detail } from './models.js';

// no material may ever output a broken value: the glow would smear one bad pixel into a big blot
THREE.ShaderChunk.opaque_fragment = 'outgoingLight = clamp(outgoingLight, vec3(0.), vec3(60.));\n' + THREE.ShaderChunk.opaque_fragment;
const VS = 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0., 1.); }';
export class Look {
  constructor(renderer, scene, camera) {
    Object.assign(this, { r: renderer, scene, camera, scale: 0.85, mode: 'auto', hurt: 0, grey: 0, dread: 0, times: [], level: 1, top: 1 });
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(this.quad);
    const M = (f, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: f, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false });
    this.down = M(`uniform sampler2D t; uniform vec2 px; uniform float first; varying vec2 u; vec3 s(vec2 o) { return clamp(texture2D(t, u + o * px).rgb, vec3(0.), vec3(24.)); } void main() { vec3 c = s(vec2(0.)) * 4. + s(vec2(-1.)) + s(vec2(1.)) + s(vec2(1., -1.)) + s(vec2(-1., 1.)); c /= 8.; if (first > .5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(1.05, 2.4, l); } gl_FragColor = vec4(c, 1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.up = M(`uniform sampler2D t; uniform vec2 px; varying vec2 u; vec3 s(vec2 o) { return texture2D(t, u + o * px).rgb; } void main() { vec3 c = s(vec2(-1., 0.)) + s(vec2(1., 0.)) + s(vec2(0., 1.)) + s(vec2(0., -1.)); c += 2. * (s(vec2(-.5, .5)) + s(vec2(.5, .5)) + s(vec2(.5, -.5)) + s(vec2(-.5, -.5))); gl_FragColor = vec4(c / 12., 1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() } }); this.up.blending = THREE.AdditiveBlending; this.up.transparent = true;
    this.final = M(`uniform sampler2D t, b; uniform vec2 px; uniform float uT, uHurt, uGrey, uDread, uSharp, uExp; varying vec2 u;
      vec3 aces(vec3 c) { const mat3 A = mat3(.59719, .076, .0284, .35458, .90834, .13383, .04823, .01566, .83777), B = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602); c = A * c; vec3 a = c * (c + .0245786) - .000090537, d = c * (.983729 * c + .432951) + .238081; return clamp(B * (a / d), 0., 1.); }
      void main() { vec2 q = u - .5; float v = dot(q, q); vec3 c = max(texture2D(t, u).rgb, 0.); vec3 n = texture2D(t, u + vec2(px.x, 0.)).rgb + texture2D(t, u - vec2(px.x, 0.)).rgb + texture2D(t, u + vec2(0., px.y)).rgb + texture2D(t, u - vec2(0., px.y)).rgb; vec3 sh = c - min(n * .25, vec3(2.)); c = max(c + clamp(sh, -.12, .12) * uSharp, 0.); c += texture2D(b, u).rgb * .11; c = aces(c * uExp); { float gr = max(0., c.g - max(c.r, c.b)); c.r += gr * .3; c.g -= gr * .12; c.b += gr * .06; }
        float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(l), c, mix(1.06, .25, uGrey)); c = mix(c, c * c * (3. - 2. * c), .06); c += mix(vec3(-.004, .004, .014), vec3(.018, .008, -.014), smoothstep(.1, .8, l)) * (1. - l * .5); c *= 1. - v * mix(.5, 1.15, uDread); c = mix(c, c * vec3(1.06, .93, .92), uDread * .6);
        c = mix(c, vec3(.42, .01, .0), smoothstep(.1, .62, v) * uHurt); c = pow(max(c, 0.), vec3(1. / 2.2)); c += (fract(sin(dot(u * 917. + uT, vec2(12.98, 78.23))) * 43758.5) - .5) * .018; gl_FragColor = vec4(c, 1.); }`, { t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() }, uT: { value: 0 }, uHurt: { value: 0 }, uGrey: { value: 0 }, uDread: { value: 0 }, uSharp: { value: 0.35 }, uExp: { value: 1.12 / 0.6 * 0.98 } });
    this.setLevel(1); this.size();
  }
  size() {
    const r = this.r, W = innerWidth, H = innerHeight, dpr = Math.min(devicePixelRatio, this.mode === 'high' ? 1.5 : 1.25); r.setPixelRatio(dpr); r.setSize(W, H); const w = this.w = Math.max(320, Math.round(W * dpr * this.scale)), h = this.h = Math.max(180, Math.round(H * dpr * this.scale)); this.rt?.dispose(); this.mips?.forEach(m => m.dispose());
    const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }; this.rt = new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: true, samples: this.mode === 'high' ? 4 : 2 }); this.mips = []; for (let i = 1; i <= 5; i++) this.mips.push(new THREE.WebGLRenderTarget(Math.max(4, w >> i), Math.max(4, h >> i), o)); this.camera.aspect = W / H; this.camera.updateProjectionMatrix();
  }
  // 0 low, 1 medium, 2 high
  setLevel(l) { this.level = l; quality.grass = [0.3, 0.65, 1][l]; quality.trees = [34, 46, 62][l]; quality.shadow = [24, 30, 38][l]; detail.near = [7, 11, 14][l]; detail.cloth = [9, 14, 22][l]; quality.dirty = true; }
  setMode(m) { this.mode = m; if (m !== 'auto') { const l = { low: 0, medium: 1, high: 2 }[m]; this.scale = [0.6, 0.8, 1][l]; this.setLevel(l); this.size(); } }
  watch(ms, eyes = 0) { // keep it fast: 60 frames a second if the laptop can. Sharpness goes first, then grass and trees
    if (this.mode !== 'auto' || document.hidden || ms > 300) return; const T = this.times; T.push(ms); if (T.length < 40) return; const m = T.reduce((a, b) => a + b, 0) / T.length; T.length = 0; const s = this.scale;
    if (m > 18.5 || eyes > 38 && s > 0.68) { this.good = 0; this.top = Math.max(0.55, s - 0.02); if (this.level > 0 && s <= 0.6 && m > 21) this.setLevel(this.level - 1); this.scale = Math.max(0.55, s - (m > 30 ? 0.12 : 0.06)); } else if (m < 17.3 && eyes < 30 && s < 1) { this.good = (this.good ?? 0) + 1; if (this.good > 6) { this.good = 0; this.top = Math.min(1, this.top + 0.01); this.scale = Math.min(this.top, s + 0.05); } } if (Math.abs(this.scale - s) > 0.001) this.size();
  }
  pass(mat, to, clear = true) { this.quad.material = mat; this.r.setRenderTarget(to); const a = this.r.autoClear; this.r.autoClear = clear; this.r.render(this.qs, this.cam); this.r.autoClear = a; }
  render(t) {
    const { r, rt, mips: M, down: D, up: U, final: F } = this; r.setRenderTarget(rt); this.odd = !this.odd; r.shadowMap.autoUpdate = this.level > 1 || this.odd; /* shadows every 2nd picture */ r.render(this.scene, this.camera); r.shadowMap.autoUpdate = true; this.info = { tri: r.info.render.triangles, calls: r.info.render.calls }; const sm = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    let src = rt; M.forEach((m, i) => { D.uniforms.t.value = src.texture; D.uniforms.px.value.set(1 / src.width, 1 / src.height); D.uniforms.first.value = i ? 0 : 1; this.pass(D, m); src = m; });
    for (let i = M.length - 1; i > 0; i--) { U.uniforms.t.value = M[i].texture; U.uniforms.px.value.set(1 / M[i].width, 1 / M[i].height); this.pass(U, M[i - 1], false); }
    const u = F.uniforms; u.t.value = rt.texture; u.b.value = M[0].texture; u.px.value.set(1 / rt.width, 1 / rt.height); u.uT.value = t % 10; u.uHurt.value = this.hurt; u.uGrey.value = this.grey; u.uDread.value = this.dread; this.pass(F, null); r.shadowMap.autoUpdate = sm;
  }
}
