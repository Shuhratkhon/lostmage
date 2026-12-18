// Boss fights and pets.
// Bosses: wake when you step into their arena, fight in two phases (phase 2 at 50% HP),
// vanish and heal if you leave, and stay beaten once beaten. Every attack has a clear,
// smooth wind-up you can read and dodge (roll), and all movement is eased.
// Pets: Vex (from the Centaur) and Lumi (from the Hydra), called by voice.
import * as THREE from 'three';
import { makeCentaur, makeHydra, makeDragon, clamp01, smooth, easeOut } from './bosses.js';
import { makeVex, makeLumi, play } from './models.js';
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
  const projs = []; // boss + pet projectiles owned here

  // ---------- generic boss shell ----------
  function shell(def, model, extra) {
    const b = {
      def, model, st: model.st, hp: 1, maxHp: extra.hp, phase: 1, state: 'dormant', t0: 0, act: null, actT: 0, next: 0,
      speed: 0, yaw: 0, hitCd: 0, ...extra,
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
    const b = shell(def, m, { hp: 1200, key: 'centaur', reach: 15.5 });
    b.home = def.pos.clone();
    b.reset = () => { b.pos = def.pos.clone().add(new V3(0, 0, -12)); b.yaw = 0; b.speed = 0; b.act = null; m.set('Idle', 0); st.spearOut = true; };
    b.reset();
    b.spheres = () => {
      const f = new V3(Math.sin(b.yaw), 0, Math.cos(b.yaw)), p = m.obj.position;
      return [{ c: p.clone().add(new V3(0, 1.2 * S, 0)).addScaledVector(f, -0.3 * S), r: 0.75 * S }, { c: p.clone().add(new V3(0, 2.1 * S, 0)).addScaledVector(f, 0.45 * S), r: 0.5 * S }];
    };
    b.think = (t, dt, toP, d) => {
      const fast = b.phase === 2 ? 0.7 : 1;
      if (b.act) return;
      if (t < b.next) return;
      if (d < 14.5) b.act = { kind: 'thrust', t0: t };
      else if (b.phase === 2 && Math.random() < 0.35) b.act = { kind: 'throw', t0: t };
      else if (d > 16 && Math.random() < 0.55) b.act = { kind: 'dash', t0: t };
      else b.act = { kind: 'approach', t0: t };
      b.actFast = fast;
    };
    b.run = (t, dt, toP, d) => {
      const a = b.act, f = b.actFast ?? 1;
      let want = 0, face = Math.atan2(toP.x, toP.z), turn = 3;
      if (!a) { m.set(d > 14 ? 'Walk' : 'Idle', t); want = d > 14 ? 4 : 0; }
      else if (a.kind === 'approach') {
        want = b.phase === 2 ? 7 : 5; m.set(want > 6 ? 'Run' : 'Walk', t);
        if (d < 13 || t - a.t0 > 3) { b.act = null; b.next = t + 0.2; }
      } else if (a.kind === 'thrust') {
        const wind = 0.75 * f, el = t - a.t0;
        if (el < wind) { m.set('Windup', t); turn = 4; }
        else if (el < wind + 0.55) { m.set('Attack', t); turn = 0; if (!a.hit && el > wind + 0.18) { a.hit = true; const fw = new V3(Math.sin(b.yaw), 0, Math.cos(b.yaw)), v = flat(player.pos).sub(flat(b.pos)); const along = v.dot(fw), side = v.clone().addScaledVector(fw, -along).length(); if (along > 0 && along < b.reach && side < 2.5) G.hurtPlayer(22, t, 'spear'); hurtPets(b.pos.clone().addScaledVector(fw, 8), 4, 15, t); } }
        else if (el < wind + 1.2) { m.set('Idle', t); turn = 1.5; }
        else { b.act = null; b.next = t + 0.5 * f; }
      } else if (a.kind === 'dash') {
        const wind = 0.95 * f, el = t - a.t0;
        if (el < wind) { m.set('Windup', t); turn = 5; if (Math.random() < dt * 12) fire.add(b.pos.x + rand(-3, 3), b.pos.y + 0.3, b.pos.z + rand(-3, 3), 0, 1.5, 0, 0.8, 1.5, 2); }
        else {
          if (!a.dir) { a.dir = flat(player.pos).sub(flat(b.pos)).normalize(); a.len = Math.min(d + 10, 2 * def.r - 8); a.from = b.pos.clone(); }
          face = Math.atan2(a.dir.x, a.dir.z); turn = 8;
          const gone = b.pos.distanceTo(a.from);
          want = gone < a.len - 6 ? (b.phase === 2 ? 26 : 22) : 0; // eases down near the end
          m.set(b.speed > 3 ? 'Run' : 'Idle', t);
          if (!a.hit) { const v = flat(player.pos).sub(flat(b.pos)); if (v.length() < 5 && b.speed > 8) { a.hit = true; G.hurtPlayer(30, t, 'dash'); } }
          hurtPets(b.pos, 5, 20, t);
          if ((gone >= a.len - 6 && b.speed < 1) || el > wind + 3.5) { b.act = null; b.next = t + 0.9 * f; }
          if (Math.random() < dt * 30) fire.add(b.pos.x + rand(-2, 2), b.pos.y + 0.3, b.pos.z + rand(-2, 2), 0, 1, 0, 1, 2.5, 2);
        }
      } else if (a.kind === 'throw') {
        const wind = 0.7 * f, el = t - a.t0;
        if (el < wind) { m.set('Windup', t); turn = 5; }
        else if (el < wind + 0.6) {
          m.set('Throw', t); turn = 0;
          if (!a.thrown && el > wind + 0.2) {
            a.thrown = true; st.spearOut = false;
            const from = m.spearTip(), lead = player.pos.clone().add(new V3(0, 1, 0)).addScaledVector(G.fwdOf(player.yaw), player.speed * 0.5);
            const vel = lead.sub(from).normalize().multiplyScalar(34);
            const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 9, 6), new THREE.MeshStandardMaterial({ color: 0x5a3a22 }));
            const tipM = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.4, 4), new THREE.MeshStandardMaterial({ color: 0xdfe5ea, metalness: 0.8, roughness: 0.3 })); tipM.position.y = 5.1; sp.add(tipM);
            scene.add(sp);
            projs.push({ kind: 'spear', pos: from, vel, life: 2.5, dmg: 20, r: 1.2, mesh: sp, align: true });
          }
        } else if (el < wind + 1.6) { m.set('Idle', t); }
        else { st.spearOut = true; b.act = null; b.next = t + 0.6 * f; }
      }
      b.speed = follow(b.speed, want, a?.kind === 'dash' ? 3.5 : 4, dt);
      b.yaw = angTo(b.yaw, face, turn, dt);
      const fw = new V3(Math.sin(b.yaw), 0, Math.cos(b.yaw));
      if (a?.kind === 'dash' && a.dir) fw.copy(a.dir);
      const np = b.pos.clone().addScaledVector(fw, b.speed * dt);
      if (flat(np).distanceTo(flat(def.pos)) < def.r - 5) b.pos.copy(np); else b.speed *= 0.9;
      b.pos.y = groundAt(b.pos.x, b.pos.z);
      m.obj.position.copy(b.pos); m.obj.rotation.y = b.yaw;
      m.tick(t);
    };
    b.lines = { wake: 'The Centaur! Watch the spear: when he rears back, roll.', phase2: 'He is angry now. Faster, and he throws that spear.', win: 'The Centaur falls! A purple spirit-dragon was bound to him. Vex is yours now. Say "come Vex".' };
    bosses.push(b);
  }

  // ====== Hydra ======
  {
    const def = BOSSES[1], st = { name: 'Idle', t0: 0 }, m = makeHydra(st); m.st = st;
    const S = 1.6; m.obj.scale.setScalar(S);
    const b = shell(def, m, { hp: 1400, key: 'hydra' });
    const ring = def.r + 8;
    b.reset = () => { b.ang = 0; b.dive = 0; b.act = null; b.headsLost = 0; m.necks.forEach(nk => (nk.deadAt = -1)); m.set('Idle', 0); place(); };
    const place = () => { b.pos = def.pos.clone().add(new V3(Math.sin(b.ang) * ring, -0.6, Math.cos(b.ang) * ring)); b.yaw = b.ang + Math.PI; };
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
        if (b.headsLost === 1) G.wizard('Burned! A cut head grows back, but a burned one does not.');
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
      const a = b.act, f = b.phase === 2 ? 0.75 : 1;
      const alive = m.necks.map((nk, i) => i).filter(i => m.necks[i].deadAt < 0);
      if (!a) m.set('Idle', t);
      else if (a.kind === 'spit') {
        if (!a.heads) { a.heads = alive.sort(() => Math.random() - 0.5).slice(0, b.phase === 2 ? 3 : 2); m.attackHeads = a.heads; m.set('Idle', t); }
        const el = t - a.t0;
        if (el > 0.05 && st.name !== 'Attack' && !a.started) { a.started = true; m.set('Attack', t); }
        // bolts leave the mouths at the top of the strike, a little apart
        a.heads.forEach((h, k) => {
          a.shot = a.shot ?? {};
          if (!a.shot[h] && el > 0.8 + k * 0.12) {
            a.shot[h] = true;
            const from = m.mouthPos(h), to = player.pos.clone().add(new V3(0, 1, 0)).addScaledVector(G.fwdOf(player.yaw), player.speed * 0.4);
            const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 10), new THREE.MeshStandardMaterial({ color: 0x8fd6ff, emissive: 0x2a7fd6, emissiveIntensity: 0.6, transparent: true, opacity: 0.9 }));
            scene.add(mesh);
            projs.push({ kind: 'water', pos: from, vel: to.sub(from).normalize().multiplyScalar(19), life: 3, dmg: 11, r: 0.9, mesh, color: new THREE.Color(0x9fdcff) });
          }
        });
        if (el > 1.5) { m.set('Idle', t); b.act = null; b.next = t + 1.3 * f; }
      } else if (a.kind === 'slam') {
        const el = t - a.t0;
        if (!a.started) { a.started = true; m.attackHeads = alive; m.set('Attack', t); }
        if (!a.hit && el > 0.85) {
          a.hit = true; G.shake(0.5);
          const front = b.pos.clone().addScaledVector(new V3(Math.sin(b.yaw), 0, Math.cos(b.yaw)), 9 * S).setY(1.2);
          splash(front, 1.6);
          if (player.pos.distanceTo(front) < 9) G.hurtPlayer(24, t, 'slam');
          hurtPets(front, 9, 18, t);
        }
        if (el > 1.6) { m.set('Idle', t); b.act = null; b.next = t + 1.1 * f; }
      } else if (a.kind === 'dive') {
        const el = t - a.t0;
        if (!a.to) { a.to = b.ang + (Math.random() < 0.5 ? 1 : -1) * rand(1.6, 2.6); a.from = b.ang; splash(b.pos.clone().setY(0.2), 1.3); }
        if (el < 1.3) m.dive = smooth(el / 1.3);
        else if (el < 3.3) { m.dive = 1; b.ang = a.from + (a.to - a.from) * smooth((el - 1.3) / 2); place(); if (Math.random() < dt * 10) G.rippleAt(b.pos.clone().setY(0.1)); }
        else if (el < 4.5) {
          if (!a.up) { a.up = true; splash(b.pos.clone().setY(0.2), 2.2); }
          m.dive = 1 - smooth((el - 3.3) / 1.2);
          // the wave as it bursts out of the water
          if (!a.hit && el > 3.7) { a.hit = true; const d = flat(player.pos).distanceTo(flat(b.pos)); if (d < 22) G.hurtPlayer(18, t, 'wave'); hurtPets(b.pos, 22, 12, t); G.shake(0.4); }
        } else { m.dive = 0; b.act = null; b.lastDive = t; b.next = t + 0.6; }
      }
      b.yaw = angTo(b.yaw, b.ang + Math.PI, 3, dt);
      m.obj.position.copy(b.pos); m.obj.rotation.y = b.yaw;
      m.tick(t);
    };
    b.lines = { wake: 'The Hydra! When she dives, get away from the edge.', phase2: 'Half her heads are ash. She is getting desperate.', win: 'The Hydra sinks! A green spirit-dragon rises from the lake. Lumi is yours now. Say "come Lumi".' };
    bosses.push(b);
  }

  // ====== Dragon ======
  {
    const def = BOSSES[2], st = { name: 'Idle', t0: 0 }, m = makeDragon(st); m.st = st;
    const b = shell(def, m, { hp: 1900, key: 'dragon' });
    b.reset = () => { b.pos = def.pos.clone().add(new V3(0, 0, -15)); b.alt = 4; b.yaw = 0; b.vel = new V3(); b.act = null; b.orbit = 0; m.set('Idle', 0); };
    b.reset();
    b.locked = () => !(save.bosses.includes('centaur') && save.bosses.includes('hydra'));
    b.spheres = () => [{ c: m.inner.localToWorld(new V3(0, 4.2, 1)), r: 4.2 }, { c: m.mouth(), r: 2 }];
    b.think = (t, dt, toP, d) => {
      if (b.act || t < b.next) return;
      if (b.phase === 1) b.act = d < 15 ? { kind: 'bite', t0: t } : Math.random() < 0.6 ? { kind: 'breath', t0: t } : { kind: 'close', t0: t };
      else b.act = Math.random() < 0.5 ? { kind: 'circle', t0: t } : Math.random() < 0.5 ? { kind: 'breath', t0: t, air: true } : { kind: 'volley', t0: t };
    };
    const breathDir = new V3(0, -0.3, 1);
    b.run = (t, dt, toP, d) => {
      const a = b.act;
      const g0 = groundAt(b.pos.x, b.pos.z);
      let wantPos = null, face = Math.atan2(toP.x, toP.z), altWant = b.phase === 2 ? 15 : 4, turn = 2.5;
      if (!a) { m.set('Idle', t); wantPos = player.pos.clone().addScaledVector(toP.clone().normalize(), -20); }
      else if (a.kind === 'close') { m.set('Walk', t); wantPos = player.pos.clone().addScaledVector(toP.clone().normalize(), -11); if (d < 14 || t - a.t0 > 3) { b.act = null; b.next = t + 0.2; } }
      else if (a.kind === 'bite') {
        const el = t - a.t0; m.set('Attack', t); turn = el < 0.45 ? 3 : 0;
        if (!a.hit && el > 0.75) { a.hit = true; const fw = new V3(Math.sin(b.yaw), 0, Math.cos(b.yaw)), v = flat(player.pos).sub(flat(b.pos)), along = v.dot(fw); if (along > 0 && along < 15 && v.clone().addScaledVector(fw, -along).length() < 4.5) G.hurtPlayer(26, t, 'bite'); hurtPets(m.mouth(), 5, 18, t); }
        if (el > 1.3) { m.set('Idle', t); b.act = null; b.next = t + 0.8; }
      } else if (a.kind === 'breath') {
        // rears up (0.7 s), then a stream of fire that sweeps after you slowly: outrun or roll through it
        const el = t - a.t0; m.set('Breath', t); turn = el < 0.7 ? 3 : 0.6;
        if (a.air) altWant = 15;
        const mouth = m.mouth();
        if (el < 0.7) breathDir.copy(player.pos.clone().add(new V3(0, 0.8, 0)).sub(mouth).normalize());
        else if (el < 2.6) {
          const want = player.pos.clone().add(new V3(0, 0.8, 0)).sub(mouth).normalize();
          breathDir.lerp(want, 1 - Math.exp(-1.3 * dt)).normalize();
          // the stream widens as it travels; particles keep their speed (kind 4)
          const ramp = smooth(clamp01((el - 0.7) / 0.35)) * (1 - smooth(clamp01((el - 2.25) / 0.35))); // grows in and dies down, never pops
          for (let k = 0; k < 12 * ramp; k++) { const s = rand(22, 28), sp = 0.09; fire.add(mouth.x, mouth.y, mouth.z, (breathDir.x + rand(-sp, sp)) * s, (breathDir.y + rand(-sp, sp)) * s, (breathDir.z + rand(-sp, sp)) * s, rand(0.85, 1.05), rand(0.7, 1.6), 4); }
          // damage while you stand in the stream
          const v = player.pos.clone().add(new V3(0, 1, 0)).sub(mouth), along = v.dot(breathDir);
          if (along > 0 && along < 28 && v.clone().addScaledVector(breathDir, -along).length() < 1.2 + along * 0.12) G.hurtPlayer(16 * dt, t, 'breath', true);
          hurtPetsLine(mouth, breathDir, 28, 22 * dt, t);
        } else if (el > 3.1) { m.set('Idle', t); b.act = null; b.next = t + 1; }
      } else if (a.kind === 'circle') {
        m.set('Run', t); b.orbit += dt * 0.45;
        wantPos = def.pos.clone().add(new V3(Math.sin(b.orbit) * 26, 0, Math.cos(b.orbit) * 26));
        face = Math.atan2(wantPos.x - b.pos.x, wantPos.z - b.pos.z);
        if (t - a.t0 > 5) { b.act = null; b.next = t + 0.3; }
      } else if (a.kind === 'volley') {
        const el = t - a.t0; m.set('Breath', t); turn = 2;
        a.n = a.n ?? 0;
        if (el > 0.8 + a.n * 0.45 && a.n < 3) {
          a.n++;
          const from = m.mouth(), tgt = player.pos.clone().add(new V3(rand(-4, 4), 0, rand(-4, 4))), T = 1.3;
          const vel = tgt.clone().sub(from).divideScalar(T); vel.y += 0.5 * 18 * T;
          const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.7, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffb347 }));
          scene.add(mesh);
          projs.push({ kind: 'fireball', pos: from, vel, g: 18, life: 4, dmg: 18, r: 1.2, mesh, aoe: 5, color: null, flame: 0.8 });
        }
        if (el > 2.8) { m.set('Idle', t); b.act = null; b.next = t + 0.8; }
      }
      // smooth flight: velocity follows the wanted point, altitude eases
      if (wantPos) { const v = flat(wantPos).sub(flat(b.pos)); const sp = Math.min(v.length() * 1.2, b.phase === 2 ? 16 : 9); b.vel.lerp(v.normalize().multiplyScalar(sp), 1 - Math.exp(-2 * dt)); }
      else b.vel.multiplyScalar(Math.exp(-3 * dt));
      b.pos.addScaledVector(b.vel, dt);
      if (flat(b.pos).distanceTo(flat(def.pos)) > def.r + 15) b.pos.lerp(def.pos.clone().setY(b.pos.y), dt);
      b.alt = follow(b.alt, altWant, 0.8, dt);
      b.yaw = angTo(b.yaw, face, turn, dt);
      m.obj.position.set(b.pos.x, g0 + b.alt, b.pos.z); m.obj.rotation.y = b.yaw;
      m.tick(t, g0);
    };
    b.lines = { wake: 'The Dragon. The last flame. When it rears up, get out of the way of its breath.', phase2: 'It takes to the sky! Keep moving, fire rains from above.', win: 'The Dragon is down! You did it, apprentice. You are not lost any more.' };
    bosses.push(b);
  }

  // ---------- boss flow ----------
  const bar = $('bossBar');
  let active = null;
  function wake(b, t) {
    active = b; b.state = 'intro'; b.t0 = t; b.hp = b.maxHp; b.phase = 1; b.reset();
    b.model.obj.visible = true;
    b.model.obj.position.copy(b.pos);
    $('bossName').textContent = b.def.name; $('bossTitle').textContent = b.def.title; bar.hidden = false;
    G.banner(b.def.name); G.wizard(b.lines.wake);
  }
  function sleep(b) { b.state = 'dormant'; b.model.obj.visible = false; if (active === b) { active = null; bar.hidden = true; } }
  function hurtBoss(b, dmg, t) {
    if (b.state !== 'fight' && b.state !== 'intro') return;
    b.hp = Math.max(0, b.hp - dmg);
    b.onHurt?.(t);
    if (b.phase === 1 && b.hp <= b.maxHp / 2) { b.phase = 2; G.wizard(b.lines.phase2); G.shake(0.5); }
    if (b.hp <= 0) {
      b.state = 'dead'; b.t0 = t; b.act = null; b.model.set('Death', t);
      if (!save.bosses.includes(b.key)) save.bosses.push(b.key);
      const pet = { centaur: 'vex', hydra: 'lumi' }[b.key]; if (pet) save.pets[pet] = true;
      G.store();
      setTimeout(() => { G.banner(b.def.name + ' defeated'); G.wizard(b.lines.win); if (pet) summon(pets[pet], G.now()); }, 3500);
      return;
    }
    // a flinch only when it is not in the middle of an attack (attacks are never cut off)
    if (!b.act && t > b.hitCd) { b.hitCd = t + 1.5; b.model.set('Hit', t); b.hitUntil = t + 0.45; }
  }
  function stepBosses(dt, t) {
    for (const b of bosses) {
      const dIn = flat(player.pos).distanceTo(flat(b.def.pos));
      if (b.state === 'dormant') {
        if (save.bosses.includes(b.key)) continue;
        if (dIn < b.def.r && !player.dead) {
          if (b.locked?.()) { if (!b.warned) { b.warned = true; G.wizard('Something ancient sleeps here. Beat the Centaur and the Hydra first.'); } continue; }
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
      if (dIn > b.def.r + 25) { sleep(b); G.toast(b.def.name + ' lost interest'); continue; }
      const toP = flat(player.pos).sub(flat(b.pos)), d = toP.length();
      if (b.state === 'intro') { if (t - b.t0 > 2) b.state = 'fight'; b.act = null; b.run(t, dt, toP, d); continue; }
      if (player.dead) { b.act = null; b.run(t, dt, toP, d); continue; }
      if (b.hitUntil && t < b.hitUntil) { b.model.tick(t, groundAt(b.pos.x, b.pos.z)); continue; }
      b.think(t, dt, toP, d);
      b.run(t, dt, toP, d);
    }
    if (active) {
      $('bossFill').style.width = (active.hp / active.maxHp * 100) + '%';
      $('bossFill').classList.toggle('p2', active.phase === 2);
    }
  }
  // spells can hit bosses through these spheres
  function bossTargets() {
    const out = [];
    for (const b of bosses) if (b.state === 'fight' || b.state === 'intro') for (const s of b.spheres()) out.push({ id: b, c: s.c, r: s.r, boss: true, hurt: (dmg, t) => hurtBoss(b, dmg, t) });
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
  function splash(pos, size) {
    for (let i = 0; i < 70 * size; i++) { const a = Math.random() * 7, u = Math.random(); fire.add(pos.x + Math.cos(a) * size, pos.y, pos.z + Math.sin(a) * size, Math.cos(a) * u * 5 * size, rand(4, 11) * size * 0.7, Math.sin(a) * u * 5 * size, rand(0.7, 1.3), rand(0.4, 0.9) * size, 3, new THREE.Color(0xcfeeff)); }
    G.rippleAt(pos);
  }

  // ====================== pets ======================
  const pets = {
    vex: { key: 'vex', name: 'Vex', color: new THREE.Color(0xb27bff), make: makeVex, side: 1, maxHp: 60, ultFull: 30 },
    lumi: { key: 'lumi', name: 'Lumi', color: new THREE.Color(0x6dffa8), make: makeLumi, side: -1, maxHp: 60, ultFull: 40 },
  };
  for (const p of Object.values(pets)) {
    p.obj = p.make(); p.obj.visible = false; scene.add(p.obj);
    p.state = 'away'; p.hp = p.maxHp; p.ult = 0; p.cd = 0; p.deadUntil = 0; p.pos = new V3(); p.s = 0;
  }
  const shieldMax = 30;
  player.shield = 0;
  const bubble = new THREE.Mesh(new THREE.SphereGeometry(1.15, 24, 16), new THREE.MeshBasicMaterial({ color: 0x6dffa8, transparent: true, opacity: 0, depthWrite: false }));
  scene.add(bubble);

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
    swirl(p.pos, p.color, 60);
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
    const r = big ? 0.75 : 0.18;
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), new THREE.MeshBasicMaterial({ color: p.color.clone().lerp(new THREE.Color(0xffffff), 0.35) }));
    mesh.add(new THREE.Mesh(new THREE.SphereGeometry(r * 1.8, 14, 10), new THREE.MeshBasicMaterial({ color: p.color, transparent: true, opacity: 0.35, depthWrite: false })));
    scene.add(mesh);
    projs.push({ kind: big ? 'orb' : 'petbolt', friendly: true, pos: from, vel: tg.c.clone().sub(from).normalize().multiplyScalar(big ? 13 : 24), life: big ? 6 : 2.5, dmg: big ? 160 : (p.key === 'vex' ? 9 : 6), r, mesh, color: p.color, homing: tg, aoe: big ? 6 : 0 });
    return true;
  }
  function ultimate(p, t) {
    if (p.state !== 'here') { G.toast(p.name + ' is not here'); return; }
    if (p.ult < 1) { G.toast(p.name + ' ultimate is charging (' + Math.floor(p.ult * 100) + '%)'); return; }
    if (p.key === 'vex') { if (!petShoot(p, t, true)) { G.toast('No enemy in sight'); return; } summonText('Vex: Void Orb'); }
    else {
      // big heal: green rings rise around you, health and shield fill
      player.hp = player.maxHp; player.shield = shieldMax; summonText('Lumi: Bloom');
      for (let k = 0; k < 3; k++) setTimeout(() => { const c = player.pos.clone(); for (let i = 0; i < 80; i++) { const a = i / 80 * Math.PI * 2; fire.add(c.x + Math.cos(a) * 1.4, c.y + 0.1, c.z + Math.sin(a) * 1.4, Math.cos(a) * 0.6, 3.5, Math.sin(a) * 0.6, 1.1, 0.3, 3, p.color); } }, k * 220);
    }
    p.ult = 0;
  }
  function petHit(p, dmg, t) {
    if (p.state !== 'here') return;
    p.hp -= dmg; p.flash = t;
    if (p.hp <= 0) {
      p.hp = 0; p.state = 'dying'; p.t0 = t; play(p.obj, 'Death', 0.2, true);
      p.deadUntil = t + 300;
      G.toast(p.name + ' is hurt and flies home. Back in 5 minutes.');
    }
  }
  function stepPets(dt, t) {
    for (const p of Object.values(pets)) {
      if (!save.pets[p.key]) continue;
      if (p.state === 'away') { if (t >= p.deadUntil && p.hp <= 0) p.hp = p.maxHp; continue; }
      const want = shoulder(p, t);
      if (p.state === 'coming') {
        const k = clamp01((t - p.t0) / 0.9);
        p.s = easeOut(k); p.pos.lerp(want, 1 - Math.exp(-6 * dt));
        if (Math.random() < dt * 40) swirl(p.pos, p.color, 2);
        if (k >= 1) { p.state = 'here'; play(p.obj, 'Idle', 0.3); }
      } else if (p.state === 'here') {
        p.pos.lerp(want, 1 - Math.exp(-5 * dt));
        p.ult = Math.min(1, p.ult + dt / p.ultFull);
        p.cd -= dt;
        if (p.key === 'vex' && p.cd <= 0) { p.cd = petShoot(p, t) ? 1.6 : 0.4; }
        if (p.key === 'lumi' && t - player.lastHurt > 2.5) player.shield = Math.min(shieldMax, player.shield + 3 * dt);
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
      p.obj.userData.tick?.(t);
    }
    // Lumi's shield bubble glows faintly while it holds
    bubble.position.copy(player.pos).add(new V3(0, 1, 0));
    bubble.material.opacity = follow(bubble.material.opacity, player.shield > 0.5 ? 0.06 + 0.1 * (player.shield / shieldMax) : 0, 6, dt);
    bubble.visible = bubble.material.opacity > 0.005;
  }

  // ---------- projectiles (boss + pet) ----------
  function stepProjs(dt, t) {
    for (let i = projs.length - 1; i >= 0; i--) {
      const p = projs[i]; p.life -= dt;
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
        if (p.pos.distanceTo(G.chest()) < p.r + 0.5) { G.hurtPlayer(p.dmg, t, p.kind); hit = true; }
        for (const pet of Object.values(pets)) if (pet.state === 'here' && pet.pos.distanceTo(p.pos) < p.r + 0.5) { petHit(pet, p.dmg, t); hit = true; }
        if (hit && p.aoe) { fire.burst(p.pos, 0.7, 90); if (player.pos.distanceTo(p.pos) < p.aoe) G.hurtPlayer(p.dmg, t, 'blast'); hurtPets(p.pos, p.aoe, p.dmg, t); G.shake(0.3); }
        else if (hit && p.kind === 'water') splash(p.pos, 0.4);
      }
      if (hit) { scene.remove(p.mesh); projs.splice(i, 1); }
    }
  }

  // ---------- voice / keys ----------
  const PET_WORDS = { vex: /\b(vex|vax|vecs|vix|vicks|vexx|wex|flex|vegas)\b/, lumi: /\b(lumi|lumy|loomy|lumie|lomi|loomie|looney|lume|lummy|lumen)\b/ };
  function command(s, t) {
    for (const [k, re] of Object.entries(PET_WORDS)) {
      if (!re.test(s)) continue;
      const p = pets[k];
      if (/\b(ultimate|ultra|ulti)/.test(s)) ultimate(p, t);
      else if (/\b(attack|attach|tack|go)\b/.test(s)) { if (p.state === 'here') { if (p.key === 'vex') { for (let i = 0; i < 3; i++) setTimeout(() => petShoot(p, G.now()), i * 220); } else petShoot(p, t); } else G.toast(p.name + ' is not here'); }
      else if (/\b(fly|flight|away|leave|bye)\b/.test(s)) dismiss(p, t);
      else if (/\b(come|calm|cum|here|summon)\b/.test(s)) summon(p, t);
      return true;
    }
    return false;
  }
  function key(code, t) {
    const toggle = p => (p.state === 'here' || p.state === 'coming' ? dismiss(p, t) : summon(p, t));
    if (code === 'Digit1') toggle(pets.vex);
    else if (code === 'Digit2') toggle(pets.lumi);
    else if (code === 'KeyQ') ultimate(pets.vex, t);
    else if (code === 'KeyE') ultimate(pets.lumi, t);
    else if (code === 'KeyZ') command('attack vex', t);
    else if (code === 'KeyX') command('attack lumi', t);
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
      $('petUlt_' + p.key).style.width = (p.ult * 100) + '%';
      $('petUlt_' + p.key).classList.toggle('ready', p.ult >= 1);
      const s = Math.ceil(p.deadUntil - t);
      $('petNote_' + p.key).textContent = dead ? `back in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : p.state === 'here' ? (p.ult >= 1 ? 'ultimate ready' : '') : 'say "come ' + p.name + '"';
    }
  }

  return {
    step(dt, t) { stepBosses(dt, t); stepPets(dt, t); stepProjs(dt, t); hud(t); },
    targets: bossTargets, respawnPoint, command, key,
    absorb(dmg) { const a = Math.min(player.shield, dmg); player.shield -= a; return dmg - a; },
    petHit, pets, bosses,
    hurtPets, hurtPetsLine,
    busy: () => !!active,
  };
}
