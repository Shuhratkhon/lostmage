// Boss fights and pets.
// Bosses: wake when you step into their arena, fight in two phases (phase 2 at 50% HP),
// get tired after a few attacks, vanish and heal the moment you leave their area, and stay beaten once beaten. Every attack has a clear,
// smooth wind-up you can read and dodge (roll), and all movement is eased.
// Pets: Vex (from the Centaur) and Lumi (from the Hydra), called by voice.
import * as THREE from 'three';
import { makeCentaur, makeHydra, makeDragon, bossFx, clamp01, smooth, easeOut } from './bosses.js';
import { makeVex, makeLumi, play, creature, dispose, flash } from './models.js';
import { coreMesh, noiseTex } from './fx.js';
import { sfx } from './sound.js';
import { makeZones } from './zones.js';
import { BOSSES, groundAt, WATER } from './world.js';

const V3 = THREE.Vector3;
const $ = id => document.getElementById(id);
const follow = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
const angTo = (cur, target, rate, dt) => { let d = target - cur; d = Math.atan2(Math.sin(d), Math.cos(d)); return cur + d * (1 - Math.exp(-rate * dt)); };
const rand = (a, b) => a + Math.random() * (b - a);
const flat = v => new V3(v.x, 0, v.z);

export function setupEncounters(G) {
  const { scene, fire, player } = G;
  const save = G.save;
  save.pets = save.pets ?? {};
  const projs = [], zones = makeZones(scene); // zones: grey areas where the next hit will land
  bossFx.dust = (p, s) => fire.dust(p, s); bossFx.splash = (p, s) => splash(p, s); bossFx.sound = (n, p, k) => sfx(n, p.clone(), k, n === 'screech' ? undefined : undefined); bossFx.shake = k => G.shake(k);
  // Bosses live on their own clock, a little slower than the real one: every move, wind-up and
  // step slows down together. After ATTACKS attacks they are tired and stand still for a while.
  const SLOW = 0.93, ATTACKS = 3, REST = 5, HITS = new Set(['thrust', 'throw', 'dash', 'spit', 'slam', 'dive', 'bite', 'breath', 'volley']);
  const hurtMage = (dmg, src, cont) => G.hurtPlayer(dmg, G.now(), src, cont);
  const eye = () => player.pos.clone().add(new V3(0, 1.3, 0)), glow = (b, k) => b.skins.forEach(o => flash(o, k));

  // ---------- generic boss shell ----------
  function shell(def, model, extra) {
    const b = {
      def, model, st: model.st, hp: 1, maxHp: extra.hp, phase: 1, state: 'dormant', t0: 0, act: null, actT: 0, next: 0,
      speed: 0, yaw: 0, hitCd: 0, clock: 0, used: 0, tired: 0, away: 0, skins: model.necks ? [model.B.children[0], ...model.necks.map(n => n.c)] : [model.obj], ...extra,
    };
    b.hp = b.maxHp;
    model.obj.visible = false;
    scene.add(model.obj);
    return b;
  }
  const bosses = [];

  // ====== Centaur ======
  {
    const def = BOSSES[0], st = { name: 'Idle', t0: 0 }, m = makeCentaur(st); m.st = st;
    const S = m.obj.scale.x; // 5.6, set in makeCentaur
    const b = shell(def, m, { hp: 1800, key: 'centaur', reach: 15.5 });
    b.home = def.pos.clone();
    b.reset = () => { b.pos = def.pos.clone().add(new V3(0, 0, -12)); b.yaw = 0; b.speed = 0; b.act = null; m.set('Idle', 0); st.spearOut = true; };
    b.reset();
    b.spheres = () => {
      const f = new V3(Math.sin(b.yaw), 0, Math.cos(b.yaw)), p = m.obj.position;
      return [{ c: p.clone().add(new V3(0, 1.2 * S, 0)).addScaledVector(f, -0.3 * S), r: 0.75 * S }, { c: p.clone().add(new V3(0, 2.1 * S, 0)).addScaledVector(f, 0.45 * S), r: 0.5 * S }];
    };
    b.think = (t, dt, toP, d) => {
      const fast = b.phase === 2 ? 0.82 : 1;
      if (b.act) return;
      if (t < b.next) return;
      if (d < 13.5) b.act = { kind: 'thrust', t0: t };
      else if (b.phase === 2 && Math.random() < 0.35) b.act = { kind: 'throw', t0: t };
      else if (d > 16 && Math.random() < 0.55) b.act = { kind: 'dash', t0: t };
      else b.act = { kind: 'approach', t0: t };
      b.actFast = fast;
    };
    // the strip a charge will cover: he can hurt until he has almost stopped, and he never leaves the arena
    const dashWay = (a, d) => { const from = a.from ?? b.pos, dir = a.dir ?? flat(player.pos).sub(flat(b.pos)).normalize(), R = def.r - 5, q = flat(from).sub(flat(def.pos)), k = q.dot(dir), out = -k + Math.sqrt(Math.max(0, k * k - q.lengthSq() + R * R)); return { from, dir, len: Math.max(0, Math.min((a.len ?? Math.min(d + 10, 2 * def.r - 8)) - (b.phase === 2 ? 1 : 2), out)) }; };
    b.run = (t, dt, toP, d) => {
      const a = b.act, f = b.actFast ?? 1;
      let want = 0, face = Math.atan2(toP.x, toP.z), turn = 3;
      if (b.tired) { m.set('Tired', t); turn = 0.8; }
      else if (!a) { m.set(d > 14 ? 'Walk' : 'Idle', t); want = d > 14 ? 4 : 0; }
      else if (a.kind === 'approach') {
        want = b.phase === 2 ? 7 : 5; m.set(want > 6 ? 'Run' : 'Walk', t);
        if (d < 13 || t - a.t0 > 3) { b.act = null; b.next = t + 0.2; }
      } else if (a.kind === 'thrust') {
        const wind = 0.75 * f, el = t - a.t0; if (!a.hit) zones.box('thrust', b.pos, new V3(Math.sin(b.yaw), 0, Math.cos(b.yaw)), b.reach + (el < wind ? 0.5 : 0), 2.5, el / wind);
        if (el < wind) { m.set('Windup', t); turn = 4; }
        else if (el < wind + 0.55) { m.set('Attack', t); turn = 0; want = el < wind + 0.22 ? 9 : 0; if (!a.hit && el > wind + 0.18) { a.hit = true; sfx('swing', b.pos, 2.4); G.shake(0.15); const fw = new V3(Math.sin(b.yaw), 0, Math.cos(b.yaw)), v = flat(player.pos).sub(flat(b.pos)); const along = v.dot(fw), side = v.clone().addScaledVector(fw, -along).length(); if (along > 0 && along < b.reach && side < 2.5) hurtMage(30, 'spear'); hurtPets(b.pos.clone().addScaledVector(fw, 8), 4, 15, t); } }
        else if (el < wind + 1.2) { m.set('Idle', t); turn = 1.5; }
        else { b.act = null; b.next = t + 1.1 * f; }
      } else if (a.kind === 'dash') {
        const wind = 0.95 * f, el = t - a.t0; if (!a.hit && (el < wind || !a.dir || b.speed > 8 || b.pos.distanceTo(a.from) < 4)) { const w = dashWay(a, d); zones.run('dash', w.from, w.dir, w.len, 5, el / wind); }
        if (el < wind) { m.set('Windup', t); turn = 5; if (Math.random() < dt * 5) fire.dust(b.pos.clone().add(new V3(rand(-2, 2), 0.2, rand(-2, 2))), 1.2); }
        else {
          if (!a.dir) { a.dir = flat(player.pos).sub(flat(b.pos)).normalize(); a.len = Math.min(d + 10, 2 * def.r - 8); a.from = b.pos.clone(); }
          face = Math.atan2(a.dir.x, a.dir.z); turn = 8;
          const gone = b.pos.distanceTo(a.from);
          want = gone < a.len - 6 ? (b.phase === 2 ? 26 : 22) : 0; // eases down near the end
          m.set(b.speed > 3 ? 'Run' : 'Idle', t);
          if (!a.hit) { const v = flat(player.pos).sub(flat(b.pos)); if (v.length() < 5 && b.speed > 8) { a.hit = true; hurtMage(40, 'dash'); } }
          hurtPets(b.pos, 5, 20, t);
          if ((gone >= a.len - 6 && b.speed < 1) || el > wind + 3.5) { b.act = null; b.next = t + 1.5 * f; }
          if (Math.random() < dt * 9) fire.dust(b.pos.clone().add(new V3(rand(-1.5, 1.5), 0.2, rand(-1.5, 1.5))), 1.6);
        }
      } else if (a.kind === 'throw') {
        const wind = 0.7 * f, el = t - a.t0; if (!a.thrown) { const s = m.spearTip(); zones.stream('spear', s, player.pos.clone().add(new V3(0, 1, 0)).addScaledVector(G.fwdOf(player.yaw), player.speed * 0.5).sub(s).normalize(), 60, 1.7, 0, 1.2, el / (wind + 0.2)); }
        if (el < wind) { m.set('Windup', t); turn = 5; }
        else if (el < wind + 0.6) {
          m.set('Throw', t); turn = 0;
          if (!a.thrown && el > wind + 0.2) {
            a.thrown = true; st.spearOut = false;
            const from = m.spearTip(), lead = player.pos.clone().add(new V3(0, 1, 0)).addScaledVector(G.fwdOf(player.yaw), player.speed * 0.5);
            const vel = lead.sub(from).normalize().multiplyScalar(30);
            const sp = creature('spear', { cull: false }); sp.scale.setScalar(5.6); sfx('swing', from, 3);
            scene.add(sp);
            projs.push({ kind: 'spear', pos: from, vel, life: 2.5, dmg: 27, r: 1.2, mesh: sp, align: true, zone: { key: 'spear', from: from.clone(), dir: vel.clone().normalize() } });
          }
        } else if (el < wind + 1.6) { m.set('Idle', t); }
        else { st.spearOut = true; b.act = null; b.next = t + 1.1 * f; }
      }
      b.speed = follow(b.speed, want, a?.kind === 'dash' ? 3.5 : 4, dt);
      b.yaw = angTo(b.yaw, face, turn, dt);
      const fw = new V3(Math.sin(b.yaw), 0, Math.cos(b.yaw));
      if (a?.kind === 'dash' && a.dir) fw.copy(a.dir);
      const np = b.pos.clone().addScaledVector(fw, b.speed * dt);
      if (flat(np).distanceTo(flat(def.pos)) < def.r - 5) b.pos.copy(np); else b.speed *= 0.9;
      b.pos.y = groundAt(b.pos.x, b.pos.z);
      m.obj.position.copy(b.pos); m.obj.rotation.y = b.yaw; m.speed = b.speed; m.look = eye();
      m.tick(t);
    };
    b.lines = { wake: 'The Centaur! Beware his spear. When he rears back... roll!', phase2: 'Now his blood is up! He is swifter, and he will cast that spear at thee.', win: 'The Centaur is fallen! A purple spirit, bound to him by dark magic, is free at last. Vex is thine now. Say, "come Vex".' };
    bosses.push(b);
  }

  // ====== Hydra ======
  {
    const def = BOSSES[1], st = { name: 'Idle', t0: 0 }, m = makeHydra(st); m.st = st;
    const S = 1.6; m.obj.scale.setScalar(S);
    const b = shell(def, m, { hp: 2100, key: 'hydra' });
    const ring = () => def.r + 8 + (b.out ?? 0); // out: pushed back into the lake by Sparks
    b.reset = () => { b.ang = 0; b.out = 0; b.dive = 0; b.act = null; b.headsLost = 0; m.revive(); m.set('Idle', 0); place(); };
    const place = () => { b.pos = def.pos.clone().add(new V3(Math.sin(b.ang) * ring(), -0.6, Math.cos(b.ang) * ring())); b.yaw = b.ang + Math.PI; };
    b.reset();
    b.spheres = () => {
      if (m.dive > 0.4) return [];
      const out = [{ c: m.obj.localToWorld(new V3(0, 2.4, 0.5)), r: 3.6 * S }];
      m.necks.forEach((nk, i) => { if (nk.deadAt < 0) out.push({ c: m.headPos(i), r: 1.1 * S, head: i }); });
      return out;
    };
    b.onHurt = (t) => {
      // every 20% of health lost burns one head away (burned heads never regrow)
      const lost = Math.floor((1 - b.hp / b.maxHp) * 5);
      while (b.headsLost < Math.min(4, lost)) {
        const order = [2, 0, 4, 1, 3], n = order[b.headsLost++];
        m.killHead(n, t); fire.burst(m.headPos(n), 0.8, 80);
        if (b.headsLost === 1) G.wizard('Burned! A severed head grows back. But a burned one... never.');
      }
    };
    b.think = (t, dt, toP, d) => {
      if (b.act || t < b.next) return;
      const sinceDive = t - (b.lastDive ?? t);
      if (b.lastDive === undefined) b.lastDive = t;
      const distH = player.pos.distanceTo(b.pos);
      if (sinceDive > (b.phase === 2 ? 9 : 14)) b.act = { kind: 'dive', t0: t };
      else if (distH < 17) b.act = { kind: 'slam', t0: t };
      else b.act = { kind: 'spit', t0: t };
    };
    b.run = (t, dt) => {
      const a = b.act, f = b.phase === 2 ? 0.85 : 1;
      const alive = m.necks.map((nk, i) => i).filter(i => m.necks[i].deadAt < 0);
      if (!a) m.set(b.tired ? 'Tired' : 'Idle', t);
      else if (a.kind === 'spit') {
        if (!a.heads) { a.heads = alive.sort(() => Math.random() - 0.5).slice(0, b.phase === 2 ? 3 : 2); m.attackHeads = a.heads; m.set('Idle', t); }
        const el = t - a.t0;
        if (el > 0.05 && st.name !== 'Attack' && !a.started) { a.started = true; m.set('Attack', t); }
        // bolts leave the mouths at the top of the strike, a little apart
        a.heads.forEach((h, k) => {
          a.shot = a.shot ?? {};
          if (!a.shot[h]) { const s = m.mouthPos(h); zones.stream('spit' + h, s, player.pos.clone().add(new V3(0, 1, 0)).addScaledVector(G.fwdOf(player.yaw), player.speed * 0.4).sub(s).normalize(), 60, 1.4, 0, 1.2, el / 0.8); }
          if (!a.shot[h] && el > 0.8 + k * 0.12) {
            a.shot[h] = true;
            const from = m.mouthPos(h), to = player.pos.clone().add(new V3(0, 1, 0)).addScaledVector(G.fwdOf(player.yaw), player.speed * 0.4);
            const mesh = coreMesh(0.42, 0x3f9fc0); scene.add(mesh); sfx('splash', from, 0.6);
            projs.push({ kind: 'water', pos: from, vel: to.sub(from).normalize().multiplyScalar(17), life: 3.3, dmg: 15, r: 0.9, mesh, color: new THREE.Color(0x9fdcff), zone: { key: 'spit' + h, from: from.clone(), dir: to.clone().normalize() } });
          }
        });
        if (el > 1.5) { m.set('Idle', t); b.act = null; b.next = t + 1.7 * f; }
      } else if (a.kind === 'slam') {
        const el = t - a.t0;
        if (!a.started) { a.started = true; m.attackHeads = alive; m.set('Attack', t); sfx('growl', b.pos, 1, 'hydra'); }
        const front = b.pos.clone().addScaledVector(new V3(Math.sin(b.yaw), 0, Math.cos(b.yaw)), 9 * S).setY(1.2); if (!a.hit) zones.circle('slam', front, 9, el / 0.85);
        if (!a.hit && el > 0.85) {
          a.hit = true; G.shake(0.5);
          splash(front, 1.6);
          if (player.pos.distanceTo(front) < 9) hurtMage(32, 'slam');
          hurtPets(front, 9, 18, t);
        }
        if (el > 1.6) { m.set('Idle', t); b.act = null; b.next = t + 1.6 * f; }
      } else if (a.kind === 'dive') {
        const el = t - a.t0;
        if (!a.to) { a.to = b.ang + (Math.random() < 0.5 ? 1 : -1) * rand(1.6, 2.6); a.from = b.ang; splash(b.pos.clone().setY(0.2), 1.3); }
        if (!a.hit) zones.circle('wave', def.pos.clone().add(new V3(Math.sin(a.to) * ring(), 0, Math.cos(a.to) * ring())), 22, el / 3.7); // where she will burst out
        if (el < 1.3) m.dive = smooth(el / 1.3);
        else if (el < 3.3) { m.dive = 1; b.ang = a.from + (a.to - a.from) * smooth((el - 1.3) / 2); place(); if (Math.random() < dt * 10) G.rippleAt(b.pos.clone().setY(0.1)); }
        else if (el < 4.5) {
          if (!a.up) { a.up = true; splash(b.pos.clone().setY(0.2), 2.2); }
          m.dive = 1 - smooth((el - 3.3) / 1.2);
          // the wave as it bursts out of the water
          if (!a.hit && el > 3.7) { a.hit = true; const d = flat(player.pos).distanceTo(flat(b.pos)); if (d < 22) hurtMage(24, 'wave'); hurtPets(b.pos, 22, 12, t); G.shake(0.4); }
        } else { m.dive = 0; b.act = null; b.lastDive = t; b.next = t + 1.4; }
      }
      b.yaw = angTo(b.yaw, b.ang + Math.PI, 3, dt); if (b.out) { b.out = b.out < 0.02 ? 0 : b.out - Math.min(b.out, 1.6 * dt); const y = b.yaw; place(); b.yaw = y; }
      m.obj.position.copy(b.pos); m.obj.rotation.y = b.yaw; m.look = eye();
      m.tick(t);
    };
    b.lines = { wake: 'The Hydra! When she dives beneath the water, flee from the edge!', phase2: 'Half her heads are ash! Now she fights in despair. Stand fast!', win: 'The Hydra sinks into the deep! And lo, a green spirit rises from the lake. Lumi is thine now. Say, "come Lumi".' };
    bosses.push(b);
  }

  // ====== Dragon ======
  {
    const def = BOSSES[2], st = { name: 'Idle', t0: 0 }, m = makeDragon(st); m.st = st;
    const b = shell(def, m, { hp: 2850, key: 'dragon' });
    b.reset = () => { b.pos = def.pos.clone().add(new V3(0, 0, -15)); b.alt = 0; b.yaw = 0; b.vel = new V3(); b.act = null; b.orbit = 0; m.set('Idle', 0); };
    b.reset();
    b.locked = () => !(save.bosses.includes('centaur') && save.bosses.includes('hydra'));
    b.spheres = () => [{ c: m.inner.localToWorld(new V3(0, 3.8, 1)), r: 2.7 }, { c: m.inner.localToWorld(new V3(0, 3.5, -2)), r: 2.2 }, { c: m.mouth(), r: 1.7 }];
    b.think = (t, dt, toP, d) => {
      if (b.act || t < b.next) return;
      if (b.phase === 1) b.act = d < 13 ? { kind: 'bite', t0: t } : Math.random() < 0.6 ? { kind: 'breath', t0: t } : { kind: 'close', t0: t };
      else b.act = Math.random() < 0.5 ? { kind: 'circle', t0: t } : Math.random() < 0.5 ? { kind: 'breath', t0: t, air: true } : { kind: 'volley', t0: t };
    };
    const breathDir = new V3(0, -0.3, 1);
    b.run = (t, dt, toP, d) => {
      const a = b.act;
      const g0 = groundAt(b.pos.x, b.pos.z);
      let wantPos = null, face = Math.atan2(toP.x, toP.z), altWant = b.phase === 2 ? 14 : 0, turn = 2.5;
      if (b.tired) { m.set('Tired', t); altWant = 0; turn = 0.8; } // out of breath: it even has to land
      else if (!a) { m.set(b.vel.length() > 1 ? 'Walk' : 'Idle', t); wantPos = player.pos.clone().addScaledVector(toP.clone().normalize(), -20); }
      else if (a.kind === 'close') { m.set('Walk', t); wantPos = player.pos.clone().addScaledVector(toP.clone().normalize(), -11); if (d < 12 || t - a.t0 > 4) { b.act = null; b.next = t + 0.2; } }
      else if (a.kind === 'bite') {
        const el = t - a.t0; m.set('Attack', t); turn = el < 0.45 ? 3 : 0; if (!a.hit) zones.box('bite', b.pos, new V3(Math.sin(b.yaw), 0, Math.cos(b.yaw)), 13, 4.5, el / 0.68); if (el < 0.7 && d > 9) wantPos = player.pos.clone().addScaledVector(toP.clone().normalize(), -8);
        if (!a.hit && el > 0.68) { a.hit = true; sfx('swing', m.mouth(), 3); sfx('growl', m.mouth(), 1.4, 'dragon'); const fw = new V3(Math.sin(b.yaw), 0, Math.cos(b.yaw)), v = flat(player.pos).sub(flat(b.pos)), along = v.dot(fw); if (along > 0 && along < 13 && v.clone().addScaledVector(fw, -along).length() < 4.5) hurtMage(35, 'bite'); hurtPets(m.mouth(), 5, 18, t); }
        if (el > 1.3) { m.set('Idle', t); b.act = null; b.next = t + 1.3; }
      } else if (a.kind === 'breath') {
        // rears up (0.7 s), then a stream of fire that sweeps after you slowly: outrun or roll through it
        const el = t - a.t0; m.set('Breath', t); turn = el < 0.7 ? 3 : 0.6;
        if (a.air) altWant = 15;
        const mouth = m.mouth();
        if (el < 0.7) breathDir.copy(player.pos.clone().add(new V3(0, 0.8, 0)).sub(mouth).normalize()); if (el < 2.6) zones.stream('breath', mouth, breathDir, 28, 1.2, 0.12, 1, el / 0.7);
        if (el >= 0.7 && el < 2.6) { if (!a.snd) { a.snd = true; sfx('breath', mouth); } fire.light(mouth.clone().addScaledVector(breathDir, 5), 260);
          const want = player.pos.clone().add(new V3(0, 0.8, 0)).sub(mouth).normalize();
          breathDir.lerp(want, 1 - Math.exp(-1.3 * dt)).normalize();
          // the stream widens as it travels; particles keep their speed (kind 4)
          const ramp = smooth(clamp01((el - 0.7) / 0.35)) * (1 - smooth(clamp01((el - 2.25) / 0.35))); // grows in and dies down, never pops
          for (let k = 0; k < 7 * ramp; k++) { const s = rand(22, 28), sp = 0.09; fire.add(mouth.x, mouth.y, mouth.z, (breathDir.x + rand(-sp, sp)) * s, (breathDir.y + rand(-sp, sp)) * s, (breathDir.z + rand(-sp, sp)) * s, rand(0.85, 1.05), rand(1.0, 2.0), 4); }
          // damage while you stand in the stream
          const v = player.pos.clone().add(new V3(0, 1, 0)).sub(mouth), along = v.dot(breathDir);
          if (along > 0 && along < 28 && v.clone().addScaledVector(breathDir, -along).length() < 1.2 + along * 0.12) hurtMage(22 * dt, 'breath', true);
          hurtPetsLine(mouth, breathDir, 28, 22 * dt, t);
        } else if (el > 3.1) { m.set('Idle', t); b.act = null; b.next = t + 1.5; }
      } else if (a.kind === 'circle') {
        m.set('Run', t); b.orbit += dt * 0.45;
        wantPos = def.pos.clone().add(new V3(Math.sin(b.orbit) * 26, 0, Math.cos(b.orbit) * 26));
        face = Math.atan2(wantPos.x - b.pos.x, wantPos.z - b.pos.z);
        if (t - a.t0 > 5) { b.act = null; b.next = t + 0.3; }
      } else if (a.kind === 'volley') {
        const el = t - a.t0; m.set('Breath', t); turn = 2;
        a.n = a.n ?? 0; a.off = a.off ?? [0, 1, 2].map(() => new V3(rand(-4, 4), 0, rand(-4, 4))); if (a.n < 3) zones.circle('ball' + a.n, player.pos.clone().add(a.off[a.n]), 5, (el - a.n * 0.45) / 0.8);
        if (el > 0.8 + a.n * 0.45 && a.n < 3) {
          const from = m.mouth(), tgt = player.pos.clone().add(a.off[a.n]), T = 1.5; a.n++;
          const vel = tgt.clone().sub(from).divideScalar(T); vel.y += 0.5 * 18 * T;
          const mesh = coreMesh(0.6); scene.add(mesh); sfx('fireball', from);
          projs.push({ kind: 'fireball', pos: from, vel, g: 18, life: 4, dmg: 24, r: 1.2, mesh, aoe: 5, color: null, flame: 0.8, zone: { key: 'ball' + (a.n - 1), at: tgt.clone() } });
        }
        if (el > 2.8) { m.set('Idle', t); b.act = null; b.next = t + 1.4; }
      }
      // smooth flight: velocity follows the wanted point, altitude eases
      if (wantPos) { const v = flat(wantPos).sub(flat(b.pos)); const sp = Math.min(v.length() * 1.2, b.phase === 2 ? 16 : 6.5); b.vel.lerp(v.normalize().multiplyScalar(sp), 1 - Math.exp(-2 * dt)); }
      else b.vel.multiplyScalar(Math.exp(-3 * dt));
      b.pos.addScaledVector(b.vel, dt);
      if (flat(b.pos).distanceTo(flat(def.pos)) > def.r + 15) b.pos.lerp(def.pos.clone().setY(b.pos.y), dt);
      b.alt = follow(b.alt, altWant, 0.8, dt);
      b.yaw = angTo(b.yaw, face, turn, dt);
      m.obj.position.set(b.pos.x, g0 + b.alt, b.pos.z); m.obj.rotation.y = b.yaw; m.alt = b.alt; m.fly = b.phase === 2 && !(b.tired && b.alt < 2.5); m.speed = b.vel.length(); m.look = eye();
      m.tick(t, g0);
    };
    b.lines = { wake: 'The Dragon... the last flame of the old world. When it rears up, flee from its breath!', phase2: 'It taketh to the sky! Keep moving, for fire shall rain from above!', win: 'The Dragon is slain! Thou hast done it, my apprentice. Thou art lost... no more.' };
    bosses.push(b);
  }

  // ---------- boss flow ----------
  const bar = $('bossBar');
  let active = null;
  function wake(b, t) {
    active = b; b.state = 'intro'; b.t0 = t; b.hp = b.maxHp; b.phase = 1; b.push = null; b.used = b.tired = b.away = 0; b.last = null; b.roarT = b.hitUntil = b.hitCd = 0; b.lastDive = undefined; b.reset();
    b.model.obj.visible = true;
    b.model.obj.position.copy(b.pos);
    $('bossName').textContent = b.def.name; $('bossTitle').textContent = b.def.title; bar.hidden = false; bar.classList.remove('tired');
    G.banner(b.def.name, b.def.title); G.wizard(b.lines.wake); setTimeout(() => { sfx('growl', b.pos, 1, b.key); G.shake(0.5); }, 500);
  }
  function sleep(b) { b.state = 'dormant'; b.hp = b.maxHp; b.phase = 1; b.act = null; b.model.obj.visible = false; if (active === b) { active = null; bar.hidden = true; } }
  const outside = b => flat(player.pos).distanceTo(flat(b.def.pos)) > b.def.r + 2;
  function hurtBoss(b, dmg) {
    if ((b.state !== 'fight' && b.state !== 'intro') || outside(b)) return; const t = b.clock; // no hits from outside its area
    b.hp = Math.max(0, b.hp - dmg); if (dmg > 3) { glow(b, Math.min(0.5, 0.12 + dmg * 0.006)); if (Math.random() < 0.4) sfx('pain', b.pos, 1, b.key); } else glow(b, 0.12);
    b.onHurt?.(t);
    if (b.phase === 1 && b.hp <= b.maxHp / 2) { b.phase = 2; G.wizard(b.lines.phase2); G.shake(0.6); sfx('growl', b.pos, 0.9, b.key); b.roarT = t + 1.5; b.act = null; }
    if (b.hp <= 0) {
      b.state = 'dead'; b.t0 = t; b.act = null; b.model.set('Death', t); sfx('die', b.pos, 1, b.key);
      if (!save.bosses.includes(b.key)) save.bosses.push(b.key);
      const pet = { centaur: 'vex', hydra: 'lumi' }[b.key]; if (pet) save.pets[pet] = true;
      G.store();
      setTimeout(() => { G.banner(b.def.name + ' defeated'); G.wizard(b.lines.win); sfx('win'); if (pet) summon(pets[pet], G.now()); }, 3500);
      return;
    }
    // a flinch only when it is not in the middle of an attack (attacks are never cut off)
    if (!b.act && t > b.hitCd) { b.hitCd = t + 1.5; b.model.set('Hit', t); b.hitUntil = t + 0.45; }
  }
  // Sparks throws a boss back about `dist` metres (it stops a charge, other attacks go on)
  function pushBoss(b, from, dist) {
    if (b.state !== 'fight' || outside(b)) return; const t = b.clock; const v = flat(b.pos).sub(flat(from)); if (v.lengthSq() < 1e-4) v.set(0, 0, 1);
    b.push = v.normalize().multiplyScalar(dist * 4); if (b.act?.kind === 'dash') { b.act = null; b.speed = 0; b.next = t + 0.9; }
  }
  function stepPush(b, dt) {
    const s = b.push; if (b.key === 'hydra') b.out = Math.min(8, (b.out ?? 0) + s.length() * dt);
    else { const np = b.pos.clone().addScaledVector(s, dt), R = b.def.r - 5, q = flat(np).sub(flat(b.def.pos)), was = flat(b.pos).distanceTo(flat(b.def.pos)); if (q.length() > R && q.length() > was) np.copy(b.def.pos).add(q.setLength(Math.max(R, was))).setY(b.pos.y); b.pos.copy(np); if (Math.random() < dt * 20) fire.dust(b.pos.clone().setY(groundAt(b.pos.x, b.pos.z) + 0.2), 1.4); }
    s.multiplyScalar(Math.exp(-4 * dt)); if (s.lengthSq() < 0.05) b.push = null;
  }
  // the boss turns to smoke and is gone, healed, until the mage comes back
  function vanish(b) { const p = b.model.obj.position; for (let i = 0; i < 5; i++) fire.dust(p.clone().add(new V3(rand(-3, 3), 1 + i * 1.6, rand(-3, 3))), 4); if (b.key === 'hydra') splash(p.clone().setY(0.2), 2); sfx('growl', p.clone(), 0.6, b.key); sleep(b); G.toast(b.def.name + ' is gone, and healed. Stay inside its area to beat it.'); }
  function tire(b, t) { // counts attacks; after a few the boss must rest
    if (b.act) { b.last = b.act.kind; return; }
    if (b.last) { if (HITS.has(b.last)) b.used++; b.last = null; if (b.used >= ATTACKS) { b.used = 0; b.tired = t + REST + (b.key === 'dragon' && b.phase === 2 ? 2.5 : 0); sfx('growl', b.pos, 0.5, b.key); } }
    if (b.tired && t > b.tired) { b.tired = 0; b.next = t + 0.7; }
  }
  function stepBosses(real) {
    for (const b of bosses) {
      const dt = real * SLOW, t = b.clock += dt;
      const dIn = flat(player.pos).distanceTo(flat(b.def.pos));
      if (b.state === 'dormant') {
        if (save.bosses.includes(b.key)) continue;
        if (dIn < b.def.r && !player.dead) {
          if (b.locked?.()) { if (!b.warned) { b.warned = true; G.wizard('Something ancient sleepeth here. First, best the Centaur and the Hydra.'); } continue; }
          wake(b, t);
        } else if (dIn > b.def.r + 30) b.warned = false;
        continue;
      }
      if (b.state === 'dead') {
        b.model.tick(t, groundAt(b.pos.x, b.pos.z));
        if (t - b.t0 > 7) { b.model.obj.visible = false; b.state = 'done'; if (active === b) { active = null; bar.hidden = true; } }
        continue;
      }
      if (b.state === 'done') continue;
      // leaving the area: the boss vanishes and heals
      b.away = dIn > b.def.r + 2 && !player.dead ? b.away + real : 0; if (b.away > 1) { vanish(b); continue; }
      if (b.push) stepPush(b, dt); const toP = flat(player.pos).sub(flat(b.pos)), d = toP.length();
      if (b.state === 'intro' || t < (b.roarT ?? 0)) { // a roar before the fight, and again when it gets angry
        if (b.state === 'intro' && t - b.t0 > 2.6) { b.state = 'fight'; b.next = t + 0.4; } const m = b.model; b.act = b.last = null; b.used = b.tired = 0; b.speed = 0; if (b.vel) b.vel.set(0, 0, 0); m.set('Roar', t); m.speed = 0; m.look = eye(); b.yaw = angTo(b.yaw, m.necks ? b.ang + Math.PI : Math.atan2(toP.x, toP.z), 2, dt); if (m.necks) m.dive = b.state === 'intro' ? 1 - smooth((t - b.t0) / 1.6) : 0; const g = groundAt(b.pos.x, b.pos.z); m.obj.position.set(b.pos.x, b.alt === undefined ? (m.necks ? b.pos.y : g) : g + b.alt, b.pos.z); if (b.alt !== undefined) { m.alt = b.alt; m.fly = b.phase === 2; } m.obj.rotation.y = b.yaw; m.tick(t, g); continue;
      }
      if (player.dead) { b.act = null; b.run(t, dt, toP, d); continue; }
      if (b.hitUntil && t < b.hitUntil) { b.model.speed = 0; if (b.push && b.key !== 'hydra') { const g = groundAt(b.pos.x, b.pos.z); b.model.obj.position.set(b.pos.x, g + (b.alt ?? 0), b.pos.z); } b.model.tick(t, groundAt(b.pos.x, b.pos.z)); continue; }
      if (!b.tired) b.think(t, dt, toP, d);
      b.run(t, dt, toP, d); tire(b, t);
      { // solid body: you cannot stand inside a boss
        const w = b.key === 'centaur' ? 4.4 : b.key === 'dragon' && b.alt < 3 ? 5.8 : 0, v = flat(player.pos).sub(flat(b.pos)), l = v.length();
        if (l < w && l > 1e-3 && !player.dead) { player.pos.addScaledVector(v.divideScalar(l), (w - l) * (1 - Math.exp(-dt * 12))); player.pos.y = Math.max(player.pos.y, groundAt(player.pos.x, player.pos.z)); }
      }
    }
    if (active) {
      $('bossFill').style.width = (active.hp / active.maxHp * 100) + '%';
      $('bossFill').classList.toggle('p2', active.phase === 2);
      if (bar.classList.contains('tired') !== !!active.tired) { bar.classList.toggle('tired', !!active.tired); $('bossTitle').textContent = active.tired ? 'Tired! Attack now' : active.def.title; }
    }
  }
  // spells can hit bosses through these spheres
  function bossTargets() {
    const out = [];
    for (const b of bosses) if (b.state === 'fight' || b.state === 'intro') for (const s of b.spheres()) out.push({ id: b, c: s.c, r: s.r, boss: true, hurt: dmg => hurtBoss(b, dmg), push: (from, dist) => pushBoss(b, from, dist) });
    return out;
  }
  // after dying near a boss: back 100 m outside its area
  function respawnPoint() {
    for (const b of bosses) {
      if (b.state !== 'fight' && b.state !== 'intro') continue;
      const out = flat(new V3(0, 0, 40)).sub(flat(b.def.pos)).normalize();
      const p = b.def.pos.clone().addScaledVector(out, b.def.r + 100);
      sleep(b);
      return { pos: p, yaw: Math.atan2(-out.x, -out.z) };
    }
    return null;
  }

  // ---------- splash + ripples (water) ----------
  function splash(pos, size) { fire.splash(pos, size); sfx('splash', pos, size); G.rippleAt(pos, size); }

  // ====================== pets ======================
  const pets = {
    vex: { key: 'vex', name: 'Vex', color: new THREE.Color(0xb27bff), make: makeVex, side: 1, maxHp: 60, ultFull: 30 },
    lumi: { key: 'lumi', name: 'Lumi', color: new THREE.Color(0x6dffa8), make: makeLumi, side: -1, maxHp: 60, ultFull: 40 },
  };
  for (const p of Object.values(pets)) {
    p.obj = p.make(); p.obj.visible = false; scene.add(p.obj);
    p.state = 'away'; p.hp = p.maxHp; p.ult = 0; p.cd = 0; p.deadUntil = 0; p.pos = new V3(); p.s = 0;
  }
  const shieldMax = 23, PET_HEAL = 1.5; // health a pet gets back each second, out of battle
  player.shield = 0;
  const bubble = new THREE.Mesh(new THREE.SphereGeometry(1.25, 40, 28), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uA: { value: 0 }, uT: { value: 0 }, uN: { value: noiseTex } }, vertexShader: 'varying vec3 vN, vV, vP; void main() { vP = position; vN = normalMatrix * normal; vec4 m = modelViewMatrix * vec4(position, 1.); vV = -m.xyz; gl_Position = projectionMatrix * m; }', fragmentShader: 'uniform float uA, uT; uniform sampler2D uN; varying vec3 vN, vV, vP; void main() { float f = pow(1. - abs(dot(normalize(vN), normalize(vV))), 2.6), n = texture2D(uN, vP.xy * .35 + vec2(uT * .04, uT * .1)).r; gl_FragColor = vec4(vec3(.16, .95, .48) * (f * (.5 + n) + smoothstep(.62, .8, n) * .07) * uA, 1.); }' }));
  bubble.renderOrder = 4; scene.add(bubble);

  function shoulder(p, t) {
    const f = G.fwdOf(player.yaw), r = new V3(-f.z, 0, f.x);
    return player.pos.clone().addScaledVector(r, -p.side * 0.95).addScaledVector(f, -0.35).add(new V3(0, 2.15 + Math.sin(t * 2.2 + p.side) * 0.12, 0));
  }
  function summonText(text) { const e = $('summon'); e.textContent = text; e.classList.remove('show'); void e.offsetWidth; e.classList.add('show'); }
  function summon(p, t) {
    if (!save.pets[p.key]) { G.toast(p.name + ' is not with you yet'); return; }
    if (t < p.deadUntil) { const s = Math.ceil(p.deadUntil - t); G.toast(`${p.name} returns in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`); return; }
    if (p.state === 'here' || p.state === 'coming') return;
    p.state = 'coming'; p.t0 = t; p.obj.visible = true; p.pos.copy(shoulder(p, t)).add(new V3(0, 3, 0));
    summonText(p.name + ' summoning');
    swirl(p.pos, p.color, 60); sfx('magic', p.pos);
  }
  function dismiss(p, t) { if (p.state !== 'here' && p.state !== 'coming') return; p.state = 'leaving'; p.t0 = t; play(p.obj, 'Walk', 0.3); }
  function swirl(pos, col, n) { for (let i = 0; i < n; i++) { const a = Math.random() * 7, r = rand(0.2, 1.2); fire.add(pos.x + Math.cos(a) * r, pos.y + rand(-0.5, 0.5), pos.z + Math.sin(a) * r, -Math.sin(a) * 3, rand(0.5, 2), Math.cos(a) * 3, rand(0.6, 1.1), rand(0.15, 0.35), 3, col); } }
  function nearestTarget(from, range) {
    let best = null, bd = range;
    for (const tg of G.targets()) { const d = tg.c.distanceTo(from); if (d < bd) { bd = d; best = tg; } }
    return best;
  }
  function petShoot(p, t, big = false) {
    const from = p.pos.clone(), tg = nearestTarget(from, big ? 45 : 28);
    if (!tg) return false;
    play(p.obj, "Attack", 0.15, true); p.lockT = t + 0.7; p.aim = tg.c.clone();
    const r = big ? 0.75 : 0.17, mesh = coreMesh(r, p.color.getHex()); scene.add(mesh); sfx(big ? 'boom' : 'bolt', from, 0.5);
    projs.push({ kind: big ? 'orb' : 'petbolt', friendly: true, pos: from, vel: tg.c.clone().sub(from).normalize().multiplyScalar(big ? 13 : 24), life: big ? 6 : 2.5, dmg: big ? 123 : (p.key === 'vex' ? 9 : 6), r, mesh, color: p.color, homing: tg, aoe: big ? 6 : 0 });
    return true;
  }
  function ultimate(p, t) {
    if (p.state !== 'here') { G.toast(p.name + ' is not here'); return; }
    if (p.ult < 1) { G.toast(p.name + ' ultimate is charging (' + Math.floor(p.ult * 100) + '%)'); return `is charging, ${Math.floor(p.ult * 100)}%`; }
    if (p.key === 'vex') { if (!petShoot(p, t, true)) { G.toast('No enemy in sight'); return 'sees no enemy'; } summonText('Vex: Void Orb'); }
    else {
      // big heal: green rings rise around you, health and shield fill
      player.hp = player.maxHp; player.shield = shieldMax; summonText('Lumi: Bloom');
      for (let k = 0; k < 3; k++) setTimeout(() => { const c = player.pos.clone(); for (let i = 0; i < 80; i++) { const a = i / 80 * Math.PI * 2; fire.add(c.x + Math.cos(a) * 1.4, c.y + 0.1, c.z + Math.sin(a) * 1.4, Math.cos(a) * 0.6, 3.5, Math.sin(a) * 0.6, 1.1, 0.3, 3, p.color); } }, k * 220);
    }
    p.ult = 0;
  }
  function petHit(p, dmg) { const t = G.now();
    if (p.state !== 'here') return;
    p.hp -= dmg; p.hitT = t; flash(p.obj, 0.5); sfx('pain', p.pos, 1, p.key);
    if (p.hp <= 0) {
      p.hp = 0; p.state = 'dying'; p.t0 = t; play(p.obj, 'Death', 0.2, true);
      p.deadUntil = t + 300;
      G.toast(p.name + ' is hurt and flies home. Back in 5 minutes.');
    }
  }
  function stepPets(dt, t) {
    if (pets.lumi.state !== 'here') player.shield = 0; // the shield is hers: it goes when she goes
    const calm = !active && !G.fighting() && t - player.lastHurt > 5;
    for (const p of Object.values(pets)) {
      if (!save.pets[p.key]) continue;
      if (calm && p.hp > 0 && t - (p.hitT ?? -99) > 5) p.hp = Math.min(p.maxHp, p.hp + PET_HEAL * dt);
      if (p.state === 'away') { if (t >= p.deadUntil && p.hp <= 0) p.hp = p.maxHp; continue; }
      const want = shoulder(p, t);
      if (p.state === 'coming') {
        const k = clamp01((t - p.t0) / 0.9);
        p.s = easeOut(k); p.pos.lerp(want, 1 - Math.exp(-6 * dt));
        if (Math.random() < dt * 40) swirl(p.pos, p.color, 2);
        if (k >= 1) { p.state = 'here'; play(p.obj, 'Idle', 0.3); if (p.todo) { const q = p.todo; p.todo = null; order(p.key, q, t); } }
      } else if (p.state === 'here') {
        p.pos.lerp(want, 1 - Math.exp(-5 * dt));
        p.ult = Math.min(1, p.ult + dt / p.ultFull);
        p.cd -= dt;
        if (p.key === 'vex' && p.cd <= 0) { p.cd = petShoot(p, t) ? 1.6 : 0.4; }
        if (p.key === 'lumi' && t - player.lastHurt > 2.5) player.shield = Math.min(shieldMax, player.shield + 2.3 * dt);
        if (!(p.lockT > t)) play(p.obj, 'Idle', 0.3);
      } else if (p.state === 'leaving' || p.state === 'dying') {
        const k = clamp01((t - p.t0) / 1.3);
        p.pos.y += dt * (p.state === 'dying' ? 2 : 6) * k;
        p.s = 1 - smooth(k);
        if (k >= 1) { p.state = 'away'; p.obj.visible = false; }
      }
      p.obj.position.copy(p.pos); p.obj.scale.setScalar(Math.max(0.001, p.s));
      // face where you face, or the enemy it is shooting at
      const look = p.lockT > t && p.aim ? p.aim : player.pos.clone().addScaledVector(G.fwdOf(player.yaw), 10).setY(p.pos.y);
      p.obj.rotation.y = angTo(p.obj.rotation.y, Math.atan2(look.x - p.pos.x, look.z - p.pos.z), 5, dt);
    }
    // Lumi's shield bubble glows faintly while it holds
    bubble.position.copy(player.pos).add(new V3(0, 1, 0));
    const bu = bubble.material.uniforms; bu.uT.value = t; bu.uA.value = follow(bu.uA.value, player.shield > 0.5 ? 0.35 + 0.65 * (player.shield / shieldMax) : 0, 6, dt);
    bubble.visible = bu.uA.value > 0.01;
  }

  // ---------- projectiles (boss + pet) ----------
  function stepProjs(dt, t) {
    for (let i = projs.length - 1; i >= 0; i--) {
      const p = projs[i], z = p.zone; p.life -= dt; if (z) { if (z.at) zones.circle(z.key, z.at, p.aoe); else zones.stream(z.key, z.from, z.dir, 60, p.r + 0.5, 0, 1.2); }
      if (p.homing) { const want = p.homing.c.clone().sub(p.pos).normalize().multiplyScalar(p.vel.length()); p.vel.lerp(want, 1 - Math.exp(-(p.kind === 'orb' ? 3 : 5) * dt)); }
      if (p.g) p.vel.y -= p.g * dt;
      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);
      if (p.align) p.mesh.quaternion.setFromUnitVectors(new V3(0, 1, 0), p.vel.clone().normalize());
      if (p.color) fire.flame(p.pos, p.r * 0.8, dt, p.kind === 'orb' ? 220 : 90, p.color);
      else if (p.flame) fire.flame(p.pos, p.flame, dt, 200);
      let hit = p.life <= 0 || p.pos.y < groundAt(p.pos.x, p.pos.z) - 0.1 || (p.kind === 'water' && p.pos.y < WATER + 0.1 && groundAt(p.pos.x, p.pos.z) < WATER);
      if (p.friendly) {
        for (const tg of G.targets()) if (tg.c.distanceTo(p.pos) < tg.r + p.r) { hit = true; break; }
        if (hit) {
          for (const tg of G.targets()) { const d = tg.c.distanceTo(p.pos); if (d < tg.r + p.r + (p.aoe || 0)) tg.hurt(p.dmg * (p.aoe ? 1 - 0.5 * d / (p.aoe + tg.r) : 1), t, p.pos); }
          if (p.kind === 'orb') { swirl(p.pos, p.color, 160); G.shake(0.5); } else swirl(p.pos, p.color, 14);
        }
      } else {
        if (p.pos.distanceTo(G.chest()) < p.r + 0.5) { hurtMage(p.dmg, p.kind); hit = true; }
        for (const pet of Object.values(pets)) if (pet.state === 'here' && pet.pos.distanceTo(p.pos) < p.r + 0.5) { petHit(pet, p.dmg, t); hit = true; }
        if (hit && p.aoe) { fire.burst(p.pos, 0.7, 70); fire.ring(p.pos.clone().setY(Math.max(p.pos.y, groundAt(p.pos.x, p.pos.z) + 0.2)), 5); sfx('boom', p.pos); if (player.pos.distanceTo(p.pos) < p.aoe) hurtMage(p.dmg, 'blast'); hurtPets(p.pos, p.aoe, p.dmg, t); G.shake(0.3); }
        else if (hit && p.kind === 'water') splash(p.pos, 0.4);
      }
      if (hit) { if (p.kind === 'spear') { fire.dust(p.pos, 1.5); sfx('thud', p.pos); dispose(p.mesh); } else scene.remove(p.mesh); projs.splice(i, 1); }
    }
  }

  // ---------- voice / keys ----------
  // an order you gave by voice (see intent.js). A pet that is away comes first and then does it
  const WORD = { ult: 'ultimate', attack: 'attack', come: 'comes', leave: 'flies away' };
  function order(key, what, t, times = 1) {
    const p = pets[key]; if (what === 'come') summon(p, t); else if (what === 'leave') { p.todo = null; dismiss(p, t); }
    else if (p.state === 'here') { if (what === 'ult') { const no = ultimate(p, t); if (no) return p.name + ' ' + no; } else for (let i = 0; i < times; i++) setTimeout(() => attack(p, G.now()), i * 700); } else { summon(p, t); if (p.state !== 'coming') return p.name + ' cannot come now'; p.todo = what; }
    return p.name + ' ' + WORD[what];
  }
  function attack(p, t) { if (p.state !== 'here') { G.toast(p.name + ' is not here'); return; } for (let i = 0; i < (p.key === 'vex' ? 3 : 1); i++) setTimeout(() => petShoot(p, G.now()), i * 220); }
  function key(code, t) {
    const toggle = p => (p.state === 'here' || p.state === 'coming' ? dismiss(p, t) : summon(p, t));
    if (code === 'Digit1') toggle(pets.vex);
    else if (code === 'Digit2') toggle(pets.lumi);
    else if (code === 'KeyQ') ultimate(pets.vex, t);
    else if (code === 'KeyE') ultimate(pets.lumi, t);
    else if (code === 'KeyZ') attack(pets.vex, t);
    else if (code === 'KeyX') attack(pets.lumi, t);
  }

  function hurtPets(pos, r, dmg, t) { for (const p of Object.values(pets)) if (p.state === "here" && p.pos.distanceTo(pos) < r) petHit(p, dmg, t); }
  function hurtPetsLine(from, dir, len, dmg, t) { for (const p of Object.values(pets)) { if (p.state !== "here") continue; const v = p.pos.clone().sub(from), a = v.dot(dir); if (a > 0 && a < len && v.addScaledVector(dir, -a).length() < 1.5 + a * 0.12) petHit(p, dmg, t); } }

  // ---------- HUD ----------
  function hud(t) {
    $('shieldFill').style.width = (player.shield / shieldMax * 100) + '%';
    for (const p of Object.values(pets)) {
      const row = $('pet_' + p.key); row.hidden = !save.pets[p.key];
      const dead = t < p.deadUntil;
      row.classList.toggle('off', p.state !== 'here');
      $('petHp_' + p.key).style.width = (dead ? 0 : p.hp / p.maxHp * 100) + '%';
      const s = Math.ceil(p.deadUntil - t);
      $('petNote_' + p.key).textContent = dead ? `back in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : p.state === 'here' ? (p.ult >= 1 ? 'ultimate ready' : '') : 'say “come ' + p.name + '”';
    }
  }

  return {
    step(dt, t) { stepBosses(dt); stepPets(dt, t); stepProjs(dt, t); zones.tick(dt); hud(t); },
    targets: bossTargets, respawnPoint, order, key,
    absorb(dmg) { const a = Math.min(player.shield, dmg); player.shield -= a; return dmg - a; },
    petHit, pets, bosses, zones,
    hurtPets, hurtPetsLine,
    busy: () => !!active, active: () => active,
  };
}
