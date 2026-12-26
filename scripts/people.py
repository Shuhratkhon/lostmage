# Builds LostMage's people from real human bodies (Blender 4.5 + the MPFB add-on + the CC0 MakeHuman asset pack).
# Run: blender --background --python scripts/people.py -- <person> <what> [output folder]
#   what = look   : render close-ups to check the face
#   what = export : write the head and hands, fitted to the game skeleton, to assets/people/<person>.bin + textures
import bpy, sys, os, math, addon_utils
from mathutils import Vector
ASSETS = os.environ.get('LM_ASSETS', r'D:\LostMage-art\assets')
OUT = r'D:\LostMage-art\out'
addon_utils.enable('bl_ext.blender_org.mpfb', default_set=True)
from bl_ext.blender_org.mpfb.services.humanservice import HumanService
from bl_ext.blender_org.mpfb.services.targetservice import TargetService

def both(d):  # 'eye-x' for the left and right side
    return {**{'l-' + k: v for k, v in d.items()}, **{'r-' + k: v for k, v in d.items()}}

PEOPLE = {
    'mageMale': dict(
        macro=dict(gender=1.0, age=0.55, muscle=0.72, weight=0.5, proportions=0.75, height=0.55, cupsize=0.5, firmness=0.5, race=dict(asian=0.0, caucasian=1.0, african=0.0)),
        targets={'head-square': 0.35, 'head-fat-decr': 0.25, 'chin-width-incr': 0.35, 'chin-prominent-incr': 0.3, 'chin-bones-incr': 0.4, 'eyebrows-trans-down': 0.35, 'eyebrows-trans-forward': 0.3, 'nose-hump-incr': 0.2, 'nose-scale-horiz-decr': 0.15, 'neck-scale-horiz-incr': 0.4, 'neck-scale-depth-incr': 0.25, **both({'cheek-bones-incr': 0.35, 'cheek-volume-decr': 0.3})},
        skin='young_caucasian_male2', eyes='blue', hair='short02', brows='eyebrow008', lashes='eyelashes01', teeth='teeth_base'),
    # an auburn sorceress: soft jaw, full lips, big green eyes
    'mageFemale': dict(
        macro=dict(gender=0.0, age=0.5, muscle=0.45, weight=0.42, proportions=0.9, height=0.5, cupsize=0.5, firmness=0.6, race=dict(asian=0.12, caucasian=0.88, african=0.0)),
        targets={'head-oval': 0.4, 'nose-scale-horiz-decr': 0.3, 'nose-scale-vert-decr': 0.1, 'mouth-upperlip-volume-incr': 0.35, 'mouth-lowerlip-volume-incr': 0.35, 'chin-width-decr': 0.25, **both({'eye-scale-incr': 0.25, 'cheek-bones-incr': 0.4, 'cheek-volume-decr': 0.15})},
        skin='young_caucasian_female2', eyes='green', hair='long01', brows='eyebrow001', lashes='eyelashes02', teeth='teeth_base'),
    'elf0': dict(
        macro=dict(gender=0.85, age=0.5, muscle=0.55, weight=0.36, proportions=0.9, height=0.6, cupsize=0.5, firmness=0.5, race=dict(asian=0.15, caucasian=0.85, african=0.0)),
        targets={'head-oval': 0.4, 'chin-width-decr': 0.15, 'nose-scale-horiz-decr': 0.3, 'eyebrows-angle-up': 0.4, **both({'ear-shape-pointed': 1.0, 'ear-scale-vert-incr': 0.6, 'cheek-bones-incr': 0.6, 'cheek-volume-decr': 0.4, 'eye-corner2-up': 0.35})},
        skin='young_caucasian_male', eyes='green', hair='short01', brows='eyebrow002', lashes='eyelashes01', teeth='teeth_base'),
    'elf1': dict(
        macro=dict(gender=0.0, age=0.48, muscle=0.45, weight=0.36, proportions=0.95, height=0.55, cupsize=0.4, firmness=0.6, race=dict(asian=0.3, caucasian=0.7, african=0.0)),
        targets={'head-oval': 0.5, 'chin-width-decr': 0.3, 'nose-scale-horiz-decr': 0.35, 'eyebrows-angle-up': 0.4, 'mouth-lowerlip-volume-incr': 0.25, **both({'ear-shape-pointed': 1.0, 'ear-scale-vert-incr': 0.6, 'eye-scale-incr': 0.25, 'cheek-bones-incr': 0.5, 'eye-corner2-up': 0.4})},
        skin='young_caucasian_female', eyes='lightblue', hair='ponytail01', brows='eyebrow001', lashes='eyelashes02', teeth='teeth_base'),
    'elf2': dict(
        macro=dict(gender=0.9, age=0.62, muscle=0.55, weight=0.38, proportions=0.85, height=0.7, cupsize=0.5, firmness=0.5, race=dict(asian=0.0, caucasian=1.0, african=0.0)),
        targets={'head-rectangular': 0.35, 'chin-prominent-incr': 0.2, 'nose-hump-incr': 0.25, 'nose-scale-horiz-decr': 0.25, 'eyebrows-angle-up': 0.45, **both({'ear-shape-pointed': 1.0, 'ear-scale-vert-incr': 0.8, 'ear-wing-incr': 0.9, 'ear-scale-incr': 0.4, 'cheek-bones-incr': 0.7, 'cheek-volume-decr': 0.5, 'eye-corner2-up': 0.25})},
        skin='young_caucasian_male2', eyes='grey', hair='long01', brows='eyebrow002', lashes='eyelashes01', teeth='teeth_base'),
    'wizard': dict(
        macro=dict(gender=1.0, age=0.93, muscle=0.4, weight=0.42, proportions=0.6, height=0.5, cupsize=0.5, firmness=0.5, race=dict(asian=0.0, caucasian=1.0, african=0.0)),
        targets={'nose-scale-vert-incr': 0.3, 'nose-hump-incr': 0.45, 'nose-point-down': 0.25, 'eyebrows-trans-forward': 0.4, **both({'cheek-bones-incr': 0.4, 'cheek-volume-decr': 0.3, 'ear-scale-incr': 0.3})},
        skin='old_caucasian_male', eyes='lightblue', talk=True, hair=None, brows='eyebrow010', lashes='eyelashes01', teeth='teeth_base'),
    'dwarf': dict(
        macro=dict(gender=1.0, age=0.7, muscle=0.85, weight=0.72, proportions=0.35, height=0.3, cupsize=0.5, firmness=0.5, race=dict(asian=0.0, caucasian=1.0, african=0.0)),
        targets={'head-square': 0.5, 'nose-scale-horiz-incr': 0.6, 'nose-scale-vert-incr': 0.15, 'nose-volume-incr': 0.6, 'eyebrows-trans-forward': 0.5, 'eyebrows-trans-down': 0.3, 'neck-scale-horiz-incr': 0.6, **both({'cheek-volume-incr': 0.4, 'cheek-bones-incr': 0.3, 'ear-scale-incr': 0.4})},
        skin='middleage_caucasian_male', eyes='blue', hair=None, brows='eyebrow010', lashes='eyelashes01', teeth='teeth_base'),
}

def asset(kind, name, ext='mhclo'):
    return os.path.join(ASSETS, kind, name, name + '.' + ext)

def build(name, **over):
    p = {**PEOPLE[name], **over}
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete()
    body = HumanService.create_human(macro_detail_dict=p['macro'])
    for t, v in p['targets'].items():
        path = TargetService.target_full_path(t)
        if not path: print('NO TARGET', t); continue
        TargetService.load_target(body, path, weight=v, name=t)
    HumanService.set_character_skin(asset('skins', p['skin'], 'mhmat'), body, skin_type='GAMEENGINE')
    parts = {'body': body}
    def add(kind, n, key):
        if n: parts[key] = HumanService.add_mhclo_asset(asset(kind, n), body, asset_type=kind.capitalize(), subdiv_levels=0, material_type='MAKESKIN')
    eye = next(f for f in ('high-poly', 'low-poly') if os.path.isdir(os.path.join(ASSETS, 'eyes', f)))
    add('eyes', eye, 'eyes'); add('eyebrows', p.get('brows'), 'brows'); add('eyelashes', p.get('lashes'), 'lashes'); add('hair', p.get('hair'), 'hair'); add('teeth', p.get('teeth'), 'teeth')
    # iris colour
    img = os.path.join(ASSETS, 'eyes', 'materials', p['eyes'] + '_eye.png')
    for m in parts['eyes'].data.materials:
        for n in m.node_tree.nodes:
            if n.type == 'TEX_IMAGE': n.image = bpy.data.images.load(img)
            if n.type == 'GROUP':
                for k in n.node_tree.nodes:
                    if k.type == 'TEX_IMAGE': k.image = bpy.data.images.load(img)
    return parts

def stage(size=440):
    s = bpy.context.scene; s.render.engine = 'BLENDER_EEVEE_NEXT'; s.render.resolution_x = s.render.resolution_y = size; s.eevee.taa_render_samples = 12
    s.view_settings.view_transform = 'AgX'
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.5, 0.58, 0.68, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.6
    for loc, e, sz in (((1.5, -2.2, 3.0), 130, 0.8), ((-2.2, -1.2, 1.8), 35, 1.5), ((0.4, 2.2, 2.6), 60, 1.0)):
        l = bpy.data.lights.new('l', 'AREA'); l.energy = e; l.size = sz; o = bpy.data.objects.new('l', l); o.location = loc; s.collection.objects.link(o); o.rotation_euler = (Vector((0, 0, 1.6)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    c = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', c); s.collection.objects.link(o); s.camera = o; return o

def shot(cam, at, yaw, dist, lens, path, up=0.0):
    at = Vector(at); cam.data.lens = lens; cam.location = at + Vector((math.sin(yaw) * dist, -math.cos(yaw) * dist, up)); cam.rotation_euler = (at - cam.location).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.render.filepath = path; bpy.ops.render.render(write_still=True)

def look(name):
    parts = build(name); eye = parts['eyes']; z = sum((eye.matrix_world @ v.co).z for v in eye.data.vertices) / len(eye.data.vertices)
    print('EYE HEIGHT', z, {k: (len(o.data.vertices), [m.name for m in o.data.materials]) for k, o in parts.items()}); cam = stage(); os.makedirs(OUT, exist_ok=True)
    for i, (yaw, d, l, h) in enumerate(((0.05, 0.95, 85, -0.02), (0.75, 0.95, 85, -0.02), (1.57, 0.95, 70, -0.05))): shot(cam, (0, -0.02, z + h), yaw, d, l, os.path.join(OUT, f'{name}_{i}.png'))

# ---------- export to the game ----------
import json, struct
import numpy as np
UNITS = os.path.join(os.path.dirname(sys.modules['bl_ext.blender_org.mpfb'].__file__), 'data', 'targets', 'expression', 'units', 'caucasian')
HERE = os.path.dirname(os.path.abspath(__file__)); GAME = os.path.join(HERE, '..', 'assets', 'people')
toGame = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)  # Blender is z-up and faces -y, the game is y-up and faces +z
unit = lambda x: x / np.linalg.norm(x)
# joints of the game skeleton (game/art/people.js): neck, wrist, first knuckles, middle of the eyes
FIT = {'mageMale': dict(eye=(0.0315, 1.6953, 0.0875), wrist=(0.5472, 1.0238, -0.0169), knuckle=(0.608, 0.9508, -0.0129), cut=1.48, half=0.073),
       'mageFemale': dict(eye=(0.0296, 1.6023, 0.081), wrist=(0.4736, 0.9875, -0.0163), knuckle=(0.5284, 0.9218, -0.0123), cut=1.375, half=0.075, neck=1.4175, back=0.08, tuck=True),
       'elf0': dict(eye=(0.0306, 1.6953, 0.0852), wrist=(0.5272, 1.0288, -0.0169), knuckle=(0.5862, 0.958, -0.0129), cut=1.46, half=0.078, neck=1.5, tuck=True),
       'elf1': dict(eye=(0.029, 1.6103, 0.081), wrist=(0.4875, 0.9773, -0.0161), knuckle=(0.5423, 0.9117, -0.0121), cut=1.385, half=0.075, neck=1.425, tuck=True),
       'elf2': dict(eye=(0.0318, 1.7631, 0.0887), wrist=(0.5483, 1.0699, -0.0176), knuckle=(0.6073, 0.9991, -0.0136), cut=1.52, half=0.08, neck=1.56, back=0.05, ears=0.034, tuck=True),
       'wizard': dict(eye=(0.0315, 1.6953, 0.1055), wrist=(0.5202, 0.9938, -0.0249), knuckle=(0.581, 0.9208, -0.0209), cut=1.48, half=0.073),
       'dwarf': dict(eye=(0.0334, 1.0853, 0.115), wrist=(0.4648, 0.6016, -0.0113), knuckle=(0.5365, 0.5155, -0.0073), cut=0.9, half=0.09, tuck=True, cap=(1.135, 0.02, 0.094, 0.098, 0.112))}
FINGER = {'1': ('Thumb', 'Thumb', 'Thumb'), **{str(i): ('FingA', 'FingB', 'FingB') for i in range(2, 6)}}
def boneFor(g):  # MakeHuman bone -> game bone
    S = 'L' if g.endswith('.L') else 'R'
    if g.startswith('finger'): return FINGER[g[6]][int(g[8]) - 1] + S
    if g.startswith(('wrist', 'metacarpal')): return 'Fist' + S
    if g.startswith('lowerarm'): return 'LowerArm' + S
    if g.startswith('neck'): return 'Neck'
    if g.startswith(('head', 'jaw', 'eye', 'orbicularis', 'levator', 'temporalis', 'oculi', 'risorius', 'oris', 'special', 'tongue')): return 'Head'
    return None if g.startswith(('upperarm', 'upperleg', 'lowerleg', 'foot', 'toe', 'root', 'pelvis', 'shoulder', 'clavicle')) else 'Torso'

def coords(o):
    a = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', a); return a.reshape(-1, 3)
def pack(o, keep, pos, nor, weights, blink=None, talk=None):  # split vertices where the texture has a seam
    me = o.data; uv = me.uv_layers.active.data; seen = {}; V = []; I = []
    for p in me.polygons:
        if not all(keep[v] for v in p.vertices): continue
        c = []
        for li in p.loop_indices:
            v = me.loops[li].vertex_index; u = uv[li].uv; k = (v, round(u[0], 5), round(u[1], 5))
            if k not in seen: seen[k] = len(V); V.append(k)
            c.append(seen[k])
        for i in range(1, len(c) - 1): I += [c[0], c[i], c[i + 1]]
    ids = np.array([k[0] for k in V]); bones = sorted({b for i in ids for b in weights[i]}); bi = {b: i for i, b in enumerate(bones)}
    si = np.zeros((len(V), 4), np.uint8); sw = np.zeros((len(V), 4), np.float32)
    for n, i in enumerate(ids):
        w = sorted(weights[i].items(), key=lambda q: -q[1])[:4]; t = sum(q[1] for q in w) or 1
        for j, (b, x) in enumerate(w): si[n, j] = bi[b]; sw[n, j] = x / t
    r = dict(bones=bones, pos=pos[ids].astype(np.float32), nor=nor[ids].astype(np.float32), uv=np.array([[k[1], 1 - k[2]] for k in V], np.float32), si=si, sw=sw, idx=np.array(I, np.uint32))
    if blink is not None: r['blink'] = blink[ids].astype(np.float32)
    if talk is not None: r['talk'] = talk[ids].astype(np.float32)
    return r

def export(name):
    p = PEOPLE[name]; f = FIT[name]; parts = build(name, **{'teeth': None}); body = parts['body']
    TargetService.bake_targets(body); rig = HumanService.add_builtin_rig(body, 'default'); J = {b.name: toGame(np.array([rig.matrix_world @ b.head_local]))[0] for b in rig.data.bones}
    me = body.data; raw = coords(body); base = toGame(raw)
    # closed eyelids, for blinking
    lid = np.zeros_like(raw); lashes0 = coords(parts['lashes'])
    for t in ('eye-left-closure', 'eye-right-closure'):
        path = os.path.join(UNITS, t + '.target.gz')
        if path:
            TargetService.load_target(body, path, weight=0.0, name=t); k = me.shape_keys.key_blocks[-1]; a = np.empty(len(k.data) * 3); k.data.foreach_get('co', a); lid += a.reshape(-1, 3) - raw
    # weights on the game's bones
    gn = {g.index: g.name for g in body.vertex_groups}; W = []; bodyV = np.zeros(len(raw), bool)
    for v in me.vertices:
        w = {}
        for g in v.groups:
            n = gn[g.group]
            if n == 'body': bodyV[v.index] = True
            if n in J and g.weight > 0.01:
                b = boneFor(n)
                if b: w[b] = w.get(b, 0) + g.weight
        W.append(w)
    N = np.empty(len(raw) * 3); me.vertices.foreach_get('normal', N); N = toGame(N.reshape(-1, 3))
    eyeV = toGame(coords(parts['eyes'])); eyeL = eyeV[eyeV[:, 0] > 0]; eyeC = (eyeL.max(0) + eyeL.min(0)) / 2
    s = f['eye'][0] / eyeC[0]; off = np.array(f['eye']) - eyeC * s; print('HEAD scale', s, 'neck joint', J['neck01'] * s + off, 'head joint', J['head'] * s + off)
    toHead = lambda a: a * s + off
    P = toHead(base); ax = np.hypot(P[:, 0], P[:, 2] - f['eye'][2] + 0.1095); keep = bodyV & (P[:, 1] > f['cut']) & ((P[:, 1] > f['cut'] + np.where(P[:, 2] > 0.02, 0.062, 0.1)) | (ax < f['half'] - 0.004))  # below the collar only the neck itself
    if f.get('ears'):  # ear tips reach out through long hair
        q = np.clip((np.abs(P[:, 0]) - 0.084) / 0.01, 0, 1) * np.clip((P[:, 1] - f['eye'][1] + 0.025) / 0.05, 0, 1) * (P[:, 2] < f['eye'][2] - 0.05) * (P[:, 1] < f['eye'][1] + 0.07); P[:, 0] += np.sign(P[:, 0]) * f['ears'] * q
    if f.get('cap'):  # the skull must fit in the helmet
        cy, cz, rx, ry, rz = f['cap']; d = (P - [0, cy, cz]) / [rx * 0.95, ry * 0.95, rz * 0.95]; l = np.linalg.norm(d, axis=1); t = np.clip((P[:, 1] - cy + 0.012) / 0.022, 0, 1) * (l > 1); P += ((d / np.maximum(l, 1)[:, None]) * [rx * 0.95, ry * 0.95, rz * 0.95] + [0, cy, cz] - P) * t[:, None]
    if f.get('tuck'):  # the cut edge goes down inside the clothes
        from collections import Counter
        E = Counter(tuple(sorted(e)) for q in me.polygons if all(keep[i] for i in q.vertices) for e in q.edge_keys); rim = {i for e, n in E.items() if n == 1 for i in e if P[i, 1] < f['cut'] + 0.13}; print('RIM', len(rim)); rim = np.array(sorted(rim)); ac = f['eye'][2] - 0.1095
        P[rim, 1] -= 0.035; P[rim, 0] *= 0.86; P[rim, 2] = ac + (P[rim, 2] - ac) * 0.86
    HW = [({k: v for k, v in w.items() if k in ('Neck', 'Head', 'Torso')} or {'Torso': 1}) for w in W]
    blink = toGame(lid) * s; blink[np.abs(blink).sum(1) < 1e-6] = 0
    talk = None
    if p.get('talk'):  # open mouth, for speaking
        TargetService.load_target(body, os.path.join(UNITS, 'mouth-open.target.gz'), weight=0.0, name='open'); k = me.shape_keys.key_blocks[-1]; a = np.empty(len(k.data) * 3); k.data.foreach_get('co', a); talk = toGame(a.reshape(-1, 3) - raw) * s; print('TALK', np.abs(talk).max())
    out = {'skinHead': pack(body, keep, P, N, HW, blink, talk)}
    for S, x in (('L', 1), ('R', -1)):
        k = [J[f'finger{i}-1.{S}'] for i in range(2, 6)]; w = J[f'wrist.{S}']; mid = sum(k) / 4; d = unit(mid - w); side = unit((k[0] - k[3]) - d * np.dot(k[0] - k[3], d)); n = np.cross(d, side)
        tw = np.array(f['wrist']) * [x, 1, 1]; tk = np.array(f['knuckle']) * [x, 1, 1]; D = unit(tk - tw); Z = unit(np.array([0, 0, 1.0]) - D * D[2]); T = np.stack([D, Z, np.cross(D, Z)], 1); R = T @ np.stack([d, side, n], 1).T
        hs = np.linalg.norm(tk - tw) / np.linalg.norm(mid - w); print('HAND', S, 'scale', hs, 'det', np.linalg.det(R))
        Q = (base - w) @ R.T * hs + tw; along = (Q - tw) @ D
        kp = bodyV & (along > -0.06) & (np.linalg.norm(Q - tw, axis=1) < 0.26); hw = [({k: v for k, v in q.items() if k[-1] == S and k[:4] in ('Fist', 'Fing', 'Thum', 'Lowe')} or {'Fist' + S: 1}) for q in W]
        out['skinHand' + S] = pack(body, kp, Q, N @ R.T, hw)
        print('  joints', {b: ((J[m] - w) @ R.T * hs + tw).round(4).tolist() for b, m in (('FingA', f'finger3-1.{S}'), ('FingB', f'finger3-2.{S}'), ('Thumb', f'finger1-1.{S}'))})
    def hang(y):  # long hair: the top follows the head, the ends lie on the back
        t = np.clip((y - f['neck'] + 0.06) / 0.14, 0, 1); return {'Head': t * t, 'Neck': 2 * t * (1 - t), 'Torso': (1 - t) ** 2}
    for key in ('eyes', 'brows', 'lashes', 'hair'):
        o = parts.get(key)
        if not o: continue
        a = toGame(coords(o)); n = np.empty(len(a) * 3); o.data.vertices.foreach_get('normal', n); n = toGame(n.reshape(-1, 3)); b = None
        a = toHead(a)
        if key == 'hair' and f.get('back'): a[:, 2] -= f['back'] * np.clip((f['neck'] + 0.1 - a[:, 1]) / 0.1, 0, 1) * (a[:, 2] < f['eye'][2] - 0.09)  # lies outside the collar
        if key == 'lashes':  # upper lashes follow the lid
            from mathutils.kdtree import KDTree
            kd = KDTree(len(base)); [kd.insert(q, i) for i, q in enumerate(base)]; kd.balance(); b = np.array([np.mean([blink[j[1]] for j in kd.find_n(q, 3)], 0) for q in toGame(coords(o))])
        out[key] = pack(o, np.ones(len(a), bool), a, n, [hang(y) for y in a[:, 1]] if key == 'hair' and 'neck' in f else [{'Head': 1}] * len(a), b)
    os.makedirs(GAME, exist_ok=True); head = {}; blob = b''
    for k, g in out.items():
        h = head[k] = {'bones': g.pop('bones'), 'n': len(g['pos']), 'tri': len(g['idx']) // 3, 'at': {}}
        g['sw'] = np.round(g['sw'] * 255).astype(np.uint8); g['nor'] = np.concatenate([np.round(g['nor'] * 127), np.zeros((len(g['nor']), 1))], 1).astype(np.int8)
        for a, x in g.items(): h['at'][a] = [len(blob), x.size, str(x.dtype)]; blob += x.tobytes(); blob += b'\0' * (-len(blob) % 4)
        print('PART', k, h['n'], 'points', h['tri'], 'triangles')
    j = json.dumps(head).encode(); j += b' ' * (-len(j) % 4)
    with open(os.path.join(GAME, name + '.bin'), 'wb') as o: o.write(struct.pack('<I', len(j)) + j + blob)
    # textures, as webp
    def tex(src, dst, size, q=82):
        im = bpy.data.images.load(src); im.scale(size[0], size[1]); st = bpy.context.scene.render.image_settings; st.file_format = 'WEBP'; st.quality = q; st.color_mode = 'RGBA' if im.channels == 4 else 'RGB'; bpy.context.scene.view_settings.view_transform = 'Standard'; im.save_render(os.path.join(GAME, dst + '.webp')); print('TEX', dst, size, os.path.getsize(os.path.join(GAME, dst + '.webp')) // 1024, 'KB')
    find = lambda kind, n: next(os.path.join(ASSETS, kind, n, x) for x in sorted(os.listdir(os.path.join(ASSETS, kind, n))) if x.endswith('.png') and 'normal' not in x)
    tex(find('skins', p['skin']), 'skin_' + p['skin'], (2048, 2048)); tex(os.path.join(ASSETS, 'eyes', 'materials', p['eyes'] + '_eye.png'), 'eye_' + p['eyes'], (512, 512))
    tex(find('eyebrows', p['brows']), p['brows'], (512, 512)); tex(find('eyelashes', p['lashes']), p['lashes'], (512, 512))
    if p.get('hair'): tex(find('hair', p['hair']), 'hair_' + p['hair'], (1024, 1024))
    for kind, n in (('hair', p.get('hair')), ('eyebrows', p['brows'])):  # how bright the hair picture is, so the game can colour it
        if n: im = bpy.data.images.load(find(kind, n)); im.scale(128, 128); q = np.array(im.pixels[:]).reshape(-1, im.channels); q = q[q[:, -1] > 0.6] if im.channels == 4 else q; print('LUM', n, round(float((q[:, :3].mean(1) ** 2.2).mean()), 4))

if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]
    {'look': look, 'export': export}[a[1]](a[0])
