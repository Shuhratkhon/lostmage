// 3D fire: one pooled particle system (glowing points) plus helpers for flames,
// bursts, trails and the beam. All additive, so overlapping fire gets brighter.
import * as THREE from 'three';

const MAX = 7000;
export class Fire {
  constructor(scene) {
    this.n = 0;
    this.p = new Float32Array(MAX * 3); this.v = new Float32Array(MAX * 3);
    this.life = new Float32Array(MAX); this.max = new Float32Array(MAX); this.size = new Float32Array(MAX);
    this.kind = new Uint8Array(MAX); // 0 fire, 1 spark, 2 smoke, 3 magic (purple/green tint via colour)
    this.col = new Float32Array(MAX * 3);
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(new Float32Array(MAX), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos); g.setAttribute('color', this.aCol); g.setAttribute('size', this.aSize);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.NormalBlending, // normal blending reads well in bright daylight
      uniforms: { scale: { value: innerHeight * 0.96 } }, // pixels per metre at 1 m (fov 55)
      vertexShader: `attribute float size; attribute vec4 color; varying vec4 vC; uniform float scale;
        void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec4 vC; void main(){ vec2 d = gl_PointCoord - .5; float r = length(d); if (r > .5) discard; float a = smoothstep(.5, .1, r); gl_FragColor = vec4(mix(vC.rgb, vec3(1., 1., .85), smoothstep(.25, 0., r) * vC.a * .6), vC.a * a); }`,
    });
    this.mat = mat;
    this.points = new THREE.Points(g, mat); this.points.frustumCulled = false;
    scene.add(this.points);
    addEventListener('resize', () => { mat.uniforms.scale.value = innerHeight * 0.96; });
  }
  add(x, y, z, vx, vy, vz, life, size, kind = 0, col = null) {
    if (this.n >= MAX) return;
    const i = this.n++;
    this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3);
    this.life[i] = this.max[i] = life; this.size[i] = size; this.kind[i] = kind;
    if (col) this.col.set([col.r, col.g, col.b], i * 3);
  }
  // a burning flame at a point (call every frame)
  flame(pos, size, dt, rate = 120, col = null) {
    let k = rate * dt; while (k > 0) { if (Math.random() < k) this.add(pos.x + (Math.random() - 0.5) * size * 0.5, pos.y + (Math.random() - 0.5) * size * 0.3, pos.z + (Math.random() - 0.5) * size * 0.5, (Math.random() - 0.5) * 0.4, size * (1.5 + Math.random() * 1.5), (Math.random() - 0.5) * 0.4, 0.35 + Math.random() * 0.3, size * (0.6 + Math.random() * 0.6), col ? 3 : 0, col); k--; }
  }
  burst(pos, size, count = 60, col = null) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, b = Math.acos(Math.random() * 2 - 1), s = size * (2 + Math.random() * 6);
      this.add(pos.x, pos.y, pos.z, Math.sin(b) * Math.cos(a) * s, Math.cos(b) * s * 0.7 + size * 2, Math.sin(b) * Math.sin(a) * s, 0.4 + Math.random() * 0.5, size * (0.8 + Math.random()), col ? 3 : 0, col);
    }
    for (let i = 0; i < count / 3; i++) this.add(pos.x, pos.y, pos.z, (Math.random() - 0.5) * size * 3, size * (1 + Math.random() * 2), (Math.random() - 0.5) * size * 3, 1 + Math.random(), size * 2, 2);
    for (let i = 0; i < count / 2; i++) { const a = Math.random() * 7; this.add(pos.x, pos.y, pos.z, Math.cos(a) * size * 10 * Math.random(), size * 8 * Math.random(), Math.sin(a) * size * 10 * Math.random(), 0.6 + Math.random() * 0.8, size * 0.25, 1); }
  }
  sparks(pos, size, count = 40) {
    for (let i = 0; i < count; i++) { const a = Math.random() * 7, u = Math.random(); this.add(pos.x, pos.y, pos.z, Math.cos(a) * size * 4 * u, size * (1 + Math.random() * 4), Math.sin(a) * size * 4 * u, 1.5 + Math.random() * 1.5, size * 0.2, 1); }
  }
  update(dt) {
    const p = this.p, v = this.v, ap = this.aPos.array, ac = this.aCol.array, as = this.aSize.array;
    let j = 0;
    for (let i = 0; i < this.n; i++) {
      this.life[i] -= dt; if (this.life[i] <= 0) continue;
      const k = this.kind[i];
      if (k === 1) v[i * 3 + 1] -= 6 * dt; // sparks fall
      const drag = k === 2 ? 0.9 : k === 4 ? 0.995 : 0.97; // 4 = breath fire: keeps its speed
      for (let a = 0; a < 3; a++) { v[i * 3 + a] *= Math.pow(drag, dt * 60); p[i * 3 + a] += v[i * 3 + a] * dt; }
      // keep alive particle at slot j
      if (j !== i) { p.copyWithin(j * 3, i * 3, i * 3 + 3); v.copyWithin(j * 3, i * 3, i * 3 + 3); this.col.copyWithin(j * 3, i * 3, i * 3 + 3); this.life[j] = this.life[i]; this.max[j] = this.max[i]; this.size[j] = this.size[i]; this.kind[j] = k; }
      const t = 1 - this.life[j] / this.max[j]; // 0 new -> 1 dead
      ap[j * 3] = p[j * 3]; ap[j * 3 + 1] = p[j * 3 + 1]; ap[j * 3 + 2] = p[j * 3 + 2];
      let r, g, b, al, s = this.size[j];
      if (k === 0 || k === 4) { r = 1; g = 0.78 - t * 0.6; b = 0.25 - t * 0.25; al = 0.95 * (1 - t * t); s *= 1 - t * 0.4; }
      else if (k === 1) { r = 1; g = 0.85; b = 0.4; al = 1 - t * t; }
      else if (k === 2) { r = g = b = 0.12; al = 0.5 * (1 - t); s *= 1 + t * 2; }
      else { r = this.col[j * 3]; g = this.col[j * 3 + 1]; b = this.col[j * 3 + 2]; al = 1 - t; s *= 1 - t * 0.5; }
      ac[j * 4] = r; ac[j * 4 + 1] = Math.max(0, g); ac[j * 4 + 2] = Math.max(0, b); ac[j * 4 + 3] = al; as[j] = s;
      j++;
    }
    this.n = j;
    this.points.geometry.setDrawRange(0, j);
    this.aPos.needsUpdate = this.aCol.needsUpdate = this.aSize.needsUpdate = true;
  }
}

// the beam: a glowing tapered cylinder pointing along a direction
export function makeBeam(scene) {
  const g = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true); g.translate(0, 0.5, 0); g.rotateX(Math.PI / 2);
  const outer = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.6, depthWrite: false }));
  const inner = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffe9a0 }));
  const grp = new THREE.Group(); grp.add(outer, inner); grp.visible = false; scene.add(grp);
  return {
    set(from, dir, len, w, t) {
      grp.visible = true; grp.position.copy(from);
      grp.lookAt(from.clone().add(dir));
      const f = 1 + Math.sin(t * 40) * 0.12;
      outer.scale.set(w * f, w * f, len); inner.scale.set(w * 0.4, w * 0.4, len);
    },
    hide() { grp.visible = false; },
  };
}
