// Real human heads and hands (made in Blender by scripts/people.py) worn by the sculpted, clothed bodies.
import * as THREE from 'three';
const ROOT = new URL('../../assets/people/', import.meta.url).href;
export const REAL = {
  mageMale: { skin: 'skin_young_caucasian_male2', eye: 'eye_blue', brows: 'eyebrow008', lashes: 'eyelashes01', hair: 'hair_short02', hairTint: 0xc49a78, browTint: 0xb08c70, skinTint: 0xeccfbd, stubble: 1.1 },
  mageFemale: { skin: 'skin_young_caucasian_female2', eye: 'eye_green', brows: 'eyebrow001', lashes: 'eyelashes02', hair: 'hair_long01', hairColor: 0x55200f, browColor: 0x4a2212, skinTint: 0xf4dccd },
  elf0: { skin: 'skin_young_caucasian_male', eye: 'eye_green', brows: 'eyebrow002', lashes: 'eyelashes01', hair: 'hair_short01', hairColor: 0x8a6430, browColor: 0x5e4220, skinTint: 0xeed3bd },
  elf1: { skin: 'skin_young_caucasian_female', eye: 'eye_lightblue', brows: 'eyebrow001', lashes: 'eyelashes02', hair: 'hair_ponytail01', hairColor: 0xb8935a, browColor: 0x6e5230, skinTint: 0xf6e2d4 },
  elf2: { skin: 'skin_young_caucasian_male2', eye: 'eye_grey', brows: 'eyebrow002', lashes: 'eyelashes01', hair: 'hair_long01', hairColor: 0xa9a7a0, browColor: 0x77756f, skinTint: 0xf0dccb },
  wizard: { skin: 'skin_old_caucasian_male', eye: 'eye_lightblue', brows: 'eyebrow010', lashes: 'eyelashes01', browColor: 0xd8d5cd, skinTint: 0xf0d6c6 },
  dwarf: { skin: 'skin_middleage_caucasian_male', eye: 'eye_blue', brows: 'eyebrow010', lashes: 'eyelashes01', browColor: 0x7a3512, skinTint: 0xe9bfa6 },
};
const T = new Map(), loader = new THREE.TextureLoader();
const tex = (n, srgb = true) => { if (!T.has(n)) { const t = loader.load(ROOT + n + '.webp'); t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; T.set(n, t); } return T.get(n); };
const TYPES = { float32: Float32Array, uint32: Uint32Array, uint8: Uint8Array, int8: Int8Array }, files = new Map();
export function loadReal(name) {
  if (!REAL[name]) return Promise.resolve(null);
  if (!files.has(name)) files.set(name, fetch(ROOT + name + '.bin').then(r => { if (!r.ok) throw new Error(`${name}.bin ${r.status}`); return r.arrayBuffer(); }).then(b => {
    const n = new DataView(b).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), parts = {};
    for (const [k, h] of Object.entries(head)) { const a = q => { const [o, l, t] = h.at[q]; return new TYPES[t](b, 4 + n + o, l); }; parts[k] = { bones: h.bones, pos: a('pos'), nor: a('nor'), uv: a('uv'), si: a('si'), sw: a('sw'), idx: a('idx'), blink: h.at.blink && a('blink'), talk: h.at.talk && a('talk') }; }
    return { name, look: REAL[name], parts };
  }).catch(e => { files.delete(name); throw e; }));
  return files.get(name);
}

// ---------- materials ----------
const LUM = { hair_long01: 0.0184, hair_short01: 0.0077, hair_ponytail01: 0.0527, eyebrow001: 0.0006, eyebrow002: 0.0012, eyebrow010: 0.0004 }; // how bright each hair picture is
function mat({ lum, ...o }, kind, L = {}) {
  const m = new THREE.MeshStandardMaterial({ metalness: 0, ...o }); m.userData.u = { uTint: { value: new THREE.Color(1, 1, 1) }, uHit: { value: 0 }, uStub: { value: L.stubble ?? 0 }, uLum: { value: lum ?? 0 } };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, m.userData.u);
    sh.fragmentShader = 'uniform vec3 uTint; uniform float uHit;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(1., .12, .04) * uHit;');
    if (kind === 'skin') sh.vertexShader = 'attribute float aBeard; varying float vBeard; varying vec2 vSk;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vBeard = aBeard; vSk = uv;');
    // light sinks into skin: it wraps softly round the face and comes back red where the shadow begins
    if (kind === 'skin') sh.fragmentShader = ('uniform float uStub; varying float vBeard; varying vec2 vSk;\n' + sh.fragmentShader)
      // short beard hairs: little dark dots
      .replace('#include <map_fragment>', `#include <map_fragment>
        { vec2 q = vSk * 900.; vec2 c = floor(q); float h = fract(sin(dot(c, vec2(12.99, 78.23))) * 43758.5); float dotk = smoothstep(.55, .1, length(fract(q) - .5 + (h - .5) * .5)) * step(.25, h); float far = clamp(fwidth(q.x) + fwidth(q.y), 0., 1.); float b = vBeard * uStub; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.42, .4, .42), b * mix(.35 + .65 * dotk, .55, far)); }`)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );\n\t}\n\t#pragma unroll_loop_end\n#endif\n#if ( NUM_RECT', `{ float nl = dot(geometryNormal, directLight.direction); vec3 w = vec3(.38, .16, .1); vec3 soft = max((vec3(nl) + w) / (1. + w), 0.) - vec3(max(nl, 0.)); reflectedLight.directDiffuse += max(soft, 0.) * directLight.color * BRDF_Lambert(material.diffuseColor); }
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );\n\t}\n\t#pragma unroll_loop_end\n#endif\n#if ( NUM_RECT`))
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness; { float l = dot(diffuseColor.rgb, vec3(.33)); roughnessFactor = clamp(roughness + (.32 - l) * .25, .3, .8); }');
    if (kind === 'hair') sh.fragmentShader = 'uniform float uLum;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n if (uLum > 0.) { vec4 hc = texture2D(map, vMapUv); diffuseColor.rgb = diffuse * min(1.9, pow(max(dot(hc.rgb, vec3(.333)), .0004) / uLum, .8)); }').replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  m.customProgramCacheKey = () => 'real-' + kind; return m;
}
function materials(L) {
  const skin = tex(L.skin);
  return {
    skin: mat({ map: skin, bumpMap: skin, bumpScale: 0.9, roughness: 0.5, color: L.skinTint ?? 0xffffff }, 'skin', L),
    eyes: mat({ map: tex(L.eye), roughness: 0.06, alphaTest: 0.5, color: 0xd8d4d0 }, 'eye'),
    brows: mat({ map: tex(L.brows), roughness: 0.8, transparent: true, depthWrite: false, side: THREE.DoubleSide, color: L.browColor ?? L.browTint ?? 0xffffff, lum: L.browColor !== undefined ? LUM[L.brows] : 0 }, 'hair'),
    lashes: mat({ map: tex(L.lashes), roughness: 0.8, transparent: true, depthWrite: false, side: THREE.DoubleSide, color: 0x221814 }, 'hair'),
    ...(L.hair && {
      hair: mat({ map: tex(L.hair), bumpMap: tex(L.hair), bumpScale: 2.5, roughness: 0.55, alphaTest: 0.6, side: THREE.DoubleSide, color: L.hairColor ?? L.hairTint ?? 0xffffff, lum: L.hairColor !== undefined ? LUM[L.hair] : 0 }, 'hair'),
      soft: mat({ map: tex(L.hair), roughness: 0.6, transparent: true, depthWrite: false, alphaTest: 0.02, side: THREE.DoubleSide, color: L.hairColor ?? L.hairTint ?? 0xffffff, lum: L.hairColor !== undefined ? LUM[L.hair] : 0 }, 'hair'), // the thin see-through ends of the hair
    }),
  };
}

// ---------- putting them on ----------
const geos = new Map();
function geo(real, k, list) { // geometry with the bone numbers of this skeleton
  const id = real.name + k; if (geos.has(id)) return geos.get(id);
  const p = real.parts[k], g = new THREE.BufferGeometry(), at = p.bones.map(b => list.findIndex(q => q.name === b)); if (at.includes(-1)) throw new Error('no bone for ' + p.bones);
  g.setAttribute('position', new THREE.BufferAttribute(p.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(p.nor, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(p.uv, 2)); g.setAttribute('skinIndex', new THREE.BufferAttribute(p.si.map(i => at[i]), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(p.sw, 4, true)); g.setIndex(new THREE.BufferAttribute(p.idx, 1));
  if (k === 'skinHead') { const E = 1.6953 * real.look.high || 1.6953, st = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, B = new Float32Array(p.pos.length / 3); for (let i = 0; i < B.length; i++) { const x = Math.abs(p.pos[i * 3]), y = p.pos[i * 3 + 1] - E, z = p.pos[i * 3 + 2]; B[i] = Math.max(st(-0.045, -0.07, y - x * 0.35), st(0.034, 0.024, x) * st(-0.045, -0.052, y) * st(0.07, 0.09, z)) * st(-0.165, -0.13, y) * st(-0.005, 0.03, z) * st(1, 1.45, Math.hypot(x / 0.029, (y + 0.0725) / 0.0115)); } g.setAttribute('aBeard', new THREE.BufferAttribute(B, 1)); }
  else if (k.startsWith('skin')) g.setAttribute('aBeard', new THREE.BufferAttribute(new Float32Array(p.pos.length / 3), 1));
  if (p.blink) { g.morphAttributes.position = [p.blink, p.talk].filter(Boolean).map(q => new THREE.BufferAttribute(q, 3)); g.morphTargetsRelative = true; }
  g.computeBoundingSphere(); geos.set(id, g); return g;
}
export function wear(I, real, o = {}) {
  const M = materials(real.look), lids = []; I.real = [];
  for (const k of Object.keys(real.parts)) {
    const m = new THREE.SkinnedMesh(geo(real, k, I.list), k.startsWith('skin') ? M.skin : M[k]); m.bind(I.body.skeleton, new THREE.Matrix4()); m.name = k;
    m.castShadow = k.startsWith('skin') || k === 'hair'; m.receiveShadow = k !== 'eyes'; m.frustumCulled = o.cull ?? true; m.boundingSphere = I.body.boundingSphere.clone(); I.root.add(m); I.real.push(m); if (real.parts[k].blink) lids.push(m); if (k === 'hair') { const f = new THREE.SkinnedMesh(m.geometry, M.soft); f.bind(I.body.skeleton, new THREE.Matrix4()); f.name = 'soft'; f.boundingSphere = m.boundingSphere; f.frustumCulled = m.frustumCulled; f.renderOrder = 1; I.root.add(f); I.real.push(f); }
  }
  I.mats.push(...Object.values(M));
  for (const m of lids) if (m.morphTargetInfluences.length > 1) m.onBeforeRender = () => { m.morphTargetInfluences[1] = Math.min(1, Math.max(0, I.bones.Jaw.rotation.x * 2.4)); }; // the wizard's mouth opens when he speaks
  // tiny parts are left out far away
  const setFar = I.setFar; I.setFar = f => { setFar?.(f); for (const m of I.real) if (m.name === 'lashes' || m.name === 'soft' || m.name === 'brows') m.visible = !f; };
  // eyes close for a moment every few seconds
  let next = 1 + Math.random() * 3, t = 0; I.blink = dt => { t += dt; const q = (t - next) / 0.2; if (q > 1) { t = 0; next = Math.random() < 0.15 ? 0.25 : 2 + Math.random() * 4; } const v = q < 0 || q > 1 ? 0 : Math.sin(Math.PI * Math.min(1, q)) ** 0.6; for (const m of lids) m.morphTargetInfluences[0] = v; };
  return I;
}
