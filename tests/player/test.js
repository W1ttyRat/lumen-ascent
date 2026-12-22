import * as THREE from 'three';
import { createPlayer } from '../../src/player.js';
import { createEvents } from '../../src/events.js';
import { createPhysics, makeBox } from '../../src/physics.js';
import { createRpg } from '../../src/rpg.js';
import { createDial, TURN, ARC } from '../../src/timing.js';
import { createQuest, QUESTS } from '../../src/quests.js';
import { ENEMY_TYPES } from '../../src/enemies.js';
import { createArena } from '../../src/arena.js';
const DT = 1 / 60; let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('FAIL', m); } };
const near = (a, b, e, m) => ok(Math.abs(a - b) <= e, `${m}: ${a} vs ${b}`);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function mk(opt = {}) {
  const held = new Set(), pr = new Set(), log = [];
  const input = { down: (a) => held.has(a), pressed: (a) => pr.has(a), released: () => false, look: { x: 0, y: 0 }, wheel: 0,
    get move() { let x = held.has('right') - held.has('left'), y = held.has('forward') - held.has('back'); const l = Math.hypot(x, y) || 1; return { x: x / Math.max(1, l), y: y / Math.max(1, l) }; } };
  const level = { heightAt: opt.heightAt || (() => 0), colliders: opt.colliders || [], climbs: opt.climbs || [], bounds: { minX: -90, maxX: 90, minZ: -90, maxZ: 90 }, killY: -20, hazards: opt.hazards || [], spawn: { pos: opt.spawn || V(0, 0, 0), yaw: 0 }, checkpoints: opt.checkpoints || [], spawns: [] };
  const events = createEvents(), physics = createPhysics(); physics.setLevel(level);
  const G = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(60, 1.7, 0.1, 500), events, physics, input, level, levelIndex: 0, state: 'playing', settings: {}, time: 0 };
  G.rpg = createRpg(G);
  const E = G.enemies = { list: [], arcs: [], dmg: [], rad: [],
    damageInArc(o) { E.arcs.push({ ...o, t: G.time }); return E.list.filter((e) => e.pos.distanceTo(o.pos) < o.range + e.radius).length; }, damageInRadius(o) { E.rad.push(o); return 0; }, damage(e, m, o) { E.dmg.push([e, m, o]); } };
  for (const k of ['player:hit', 'player:death', 'player:jump', 'player:land', 'player:dodge', 'player:parry', 'player:attack', 'player:heal', 'toast', 'player:ability']) events.on(k, (p) => log.push([k, p, G.time]));
  const p = G.player = createPlayer(G); p.spawn(opt.spawn || V(0, 0, 0), opt.yaw || 0);
  const S = { G, p, E, held, log, press: (a) => pr.add(a), count: (k) => log.filter((l) => l[0] === k).length,
    step(sec, fn) { for (let i = 0, m = Math.round(sec / DT); i < m; i++) { G.time += DT; opt.tick?.(DT, G); p.update(DT); p.updateCamera(DT); pr.clear(); ok2(p, G); fn?.(i * DT); } } };
  S.step(opt.settle ?? 1.1); return S;
}
function ok2(p, G) { const c = G.camera; if (!Number.isFinite(p.pos.x + p.pos.y + p.pos.z + p.yaw + p.hp + p.energy + p.stamina + c.position.x + c.position.y + c.position.z + c.quaternion.x + c.fov)) throw new Error('NaN'); if (c.position.y < G.physics.heightAt(c.position.x, c.position.z) + 0.25) { fails++; console.log('FAIL camera under terrain'); } }
const enemy = (x, y, z, o = {}) => ({ pos: V(x, y, z), radius: 0.5, height: 1.8, hp: 50, alive: true, level: 1, ...o });

{ // movement
  const s = mk(); s.held.add('forward'); s.step(1); near(s.p.vel.z, 6.5, 0.1, 'run speed'); ok(s.p.pos.z > 5.5, 'moved'); 
  s.held.delete('forward'); s.step(0.25); near(s.p.vel.length(), 1, 0.1, 'stops (only ground stick)');
  s.held.add('right'); s.step(0.6); ok(s.p.pos.x < -2, 'right is screen right (-X at yaw 0)'); near(s.p.yaw, -Math.PI / 2, 0.05, 'turned');
  const r = V(1, 0, 0).applyQuaternion(s.G.camera.quaternion); ok(r.x < -0.9, 'camera right');
  s.held.clear(); s.step(0.5); s.held.add('forward'); s.held.add('sprint'); const st = s.p.stamina; s.step(1); near(Math.hypot(s.p.vel.x, s.p.vel.z), 9, 0.15, 'sprint'); ok(s.p.stamina < st - 8, 'sprint drains'); ok(s.G.camera.fov > 64, 'fov kick');
  s.step(12); s.held.delete('sprint'); s.held.clear(); s.step(6); near(s.p.stamina, s.G.rpg.stats.maxStamina, 0.1, 'stamina back'); near(s.G.camera.fov, 60, 0.1, 'fov back');
}
{ // jumps
  const s = mk(); s.press('jump'); let top = 0; s.step(1.2, () => (top = Math.max(top, s.p.pos.y))); near(top, 1.8, 0.1, 'apex'); ok(s.p.body.onGround, 'landed'); ok(s.count('player:land') === 1, 'land event once');
  s.press('jump'); s.step(0.4); s.press('jump'); top = 0; s.step(1.4, () => (top = Math.max(top, s.p.pos.y))); ok(top > 2.8, 'double ' + top); ok(s.count('player:jump') === 3, 'jump count');
  // buffered: press just before landing gives ground jump, double jump remains
  s.press('jump'); s.step(0.3); while (!(s.p.vel.y < 0 && s.p.pos.y < 0.75)) s.step(DT); s.press('jump'); top = 0; s.step(0.5, () => (top = Math.max(top, s.p.pos.y))); near(top, 1.8, 0.12, 'buffered jump full height');
  // coyote
  const c = mk({ colliders: [makeBox(0, 1, 0, 2, 1, 2)], spawn: V(0, 2, 0) }); c.held.add('forward'); while (c.p.body.onGround) c.step(DT); c.step(0.05); c.press('jump'); c.step(DT * 2); ok(c.p.vel.y > 8, 'coyote ' + c.p.vel.y);
}
{ // moving platform
  const plat = makeBox(0, 1, 0, 2, 0.25, 2, 0, { dynamic: true, velocity: V(2, 0, 0) });
  const s = mk({ colliders: [plat], spawn: V(0, 1.25, 0), settle: 0.1, tick: (dt) => { plat.center.x += 2 * dt; } }); s.step(3); near(s.p.pos.x, plat.center.x, 0.15, 'platform carries'); ok(s.p.pos.y > 1.2, 'on platform');
}
const wall = () => ({ colliders: [makeBox(0, 4, 8, 6, 4, 3)], climbs: [{ center: V(0, 0, 5), width: 4, height: 8, normal: V(0, 0, -1) }] });
{ // climb + mantle
  const s = mk(wall()); s.held.add('forward'); let wasClimb = false; s.step(1.2, () => (wasClimb ||= s.p.climbing)); ok(wasClimb, 'attached'); ok(s.p.model.pose.climbing, 'pose');
  const st = s.p.stamina; s.held.clear(); s.step(3); const y = s.p.pos.y; ok(s.p.climbing && y > 0.5, 'hangs without draining'); near(s.p.stamina, st, 5, 'no stamina drain'); s.step(1); near(s.p.pos.y, y, 0.001, 'hang still');
  s.held.add('right'); s.step(2.5); near(s.p.pos.x, -(2 - 0.32), 0.02, 'clamped to width'); s.held.clear(); s.held.add('back'); s.step(0.3); ok(s.p.pos.y < y, 'down'); s.held.clear(); s.held.add('forward');
  let below = 0; s.step(4, () => { if (s.G.camera.position.y < s.p.pos.y) below++; if (s.p.pos.y > 7.9 && !s.p.climbing) s.held.clear(); }); near(s.p.pos.y, 8, 0.05, 'mantled'); ok(s.p.pos.z > 5.4, 'past the edge'); ok(s.p.model.log.includes('mantle'), 'mantle anim'); ok(below > 20, 'camera looks up while climbing');
  const l = mk(wall()); l.held.add('forward'); l.step(2); l.held.clear(); l.press('jump'); l.step(0.4); ok(!l.p.climbing && l.p.pos.z < 3.5, 'leaps off ' + l.p.pos.z); 
  // side key into wall with sideways camera
  const q = mk({ ...wall(), yaw: Math.PI / 2 }); q.held.add('right'); q.step(2.2); ok(q.p.pos.y > 3 || q.p.climbing, 'climb with any key into the wall ' + q.p.pos.y); q.held.clear();
  // descend to ground
  const g = mk(wall()); g.held.add('forward'); g.step(1.4); g.held.clear(); g.held.add('back'); g.step(1.5); ok(!g.p.climbing && g.p.body.onGround, 'climb down');
}
{ // combo
  const s = mk(); s.E.list.push(enemy(0, 0, 2)); const t0 = s.G.time; s.press('attack'); s.step(DT); s.step(0.35); s.press('attack'); s.step(0.45); s.press('attack'); s.step(1.2);
  ok(s.E.arcs.length === 3, 'three strikes ' + s.E.arcs.length); near(s.E.arcs[0].t - t0, 0.22, 0.03, 'strike at 50%'); ok(s.p.model.log.join().includes('attack1,attack2,attack3'), s.p.model.log.join()); near(s.E.arcs[0].yaw, 0, 0.1, 'yaw'); ok(s.E.arcs[2].mult > 1.5, 'finisher');
  s.step(1); s.press('attack'); s.step(0.6); ok(s.p.model.log.at(-1) === 'attack1', 'combo resets'); s.press('heavy'); const st = s.p.stamina; s.step(1.2); ok(s.E.arcs.at(-1).kind === 'heavy' && s.p.model.log.at(-1) === 'heavy', 'heavy');
  const a = mk(); a.E.list.push(enemy(3, 0, 3.0)); a.press('attack'); a.step(0.3); near(a.E.arcs[0].yaw, Math.PI / 4, 0.15, 'auto-aim'); ok(a.p.pos.distanceTo(a.E.list[0].pos) < 3, 'lunge closes in');
  const e = mk({ colliders: [makeBox(0, 2.5, 0, 2, 2.5, 2)], spawn: V(0, 5, 1.8) }); for (let i = 0; i < 6; i++) { e.press('attack'); e.step(0.4); } ok(e.p.pos.y > 4.9, 'no lunge off a ledge');
  const k = mk(); const k1 = enemy(0, 0, 9); k.E.list.push(k1); k.press('lockon'); k.step(0.1); ok(k.p.lockTarget === k1, 'lock'); k1.pos.set(8, 0, 0); k.step(1); near(k.p.camYaw, Math.PI / 2, 0.1, 'camera follows lock'); k1.alive = false; k.step(0.1); ok(!k.p.lockTarget, 'lock drops on death');
}
{ // dodge, block, parry
  const s = mk(); const at = enemy(0, 0, 1.5), hit = (o = {}) => s.p.takeDamage(20, { attacker: at, dir: V(0, 0, -1), knockback: 2, ...o });
  s.held.add('forward'); s.press('dodge'); s.step(DT); s.held.clear(); ok(hit() === 'dodged', 'i-frame'); s.step(0.28); ok(hit() === 'dodged', 'i-frame .3'); s.step(0.1); ok(hit() === 'hit', 'i-frames over'); ok(s.p.pos.z > 3, 'dodge distance'); ok(hit() === 'dodged', 'hurt i-frames'); s.step(1.5);
  s.p.restore(); const hp = s.p.hp; s.held.add('block'); s.press('block'); s.step(0.1); s.p.yaw = 0; ok(hit() === 'parried', 'parry'); ok(s.p.hp === hp && s.count('player:parry') === 1, 'no damage'); s.step(1);
  ok(s.p.blocking, 'blocks again'); s.p.yaw = 0; const st = s.p.stamina; ok(hit() === 'blocked', 'held block is no parry'); ok(s.p.stamina < st && s.p.hp < hp && s.p.hp > hp - 20, 'block cost'); s.step(0.5);
  ok(hit({ dir: V(0, 0, 1) }) === 'hit', 'from behind'); s.step(1.5); s.p.yaw = 0; ok(hit({ unblockable: true }) === 'hit', 'unblockable'); s.step(1.5); s.p.restore(); s.p.stamina = 3; s.step(DT); s.p.yaw = 0; s.p.stamina = 3; const h2 = s.p.hp; ok(hit({ heavy: true }) === 'blocked' && h2 - s.p.hp > 5, 'guard break'); s.held.clear(); s.step(2);
  s.p.takeDamage(NaN, {}); s.step(0.5); ok(Number.isFinite(s.p.hp), 'NaN damage safe');
}
{ // death and respawn
  const s = mk(); s.p.takeDamage(9999, { dir: V(0, 0, -1) }); ok(!s.p.alive && s.p.hp === 0, 'dead'); s.p.takeDamage(10, {}); s.p.kill(); ok(s.count('player:death') === 1, 'one death'); s.G.state = 'dead'; s.step(2); ok(s.p.model.log.at(-1) === 'die', 'holds die'); s.G.state = 'playing'; s.p.spawn(V(5, 0, 5), 1); ok(s.p.alive && s.p.hp === s.p.maxHp, 'revived'); s.held.add('forward'); s.step(1); ok(s.p.pos.distanceTo(V(5, 0, 5)) > 4, 'moves again');
}
{ // void, checkpoint, hazards
  const o = { heightAt: (x) => (x > 5 ? -60 : 0), checkpoints: [{ pos: V(-20, 0, 3), radius: 3 }], hazards: [{ type: 'lava', dps: 20, test: (q) => q.z < -5 }] };
  const s = mk(o); s.G.events.emit('checkpoint', { index: 0 }); const hp = s.p.hp; s.p.pos.set(10, 0, 0); s.step(3); ok(s.p.pos.distanceTo(V(-20, 0, 3)) < 0.2, 'back at checkpoint'); near(s.p.hp, hp * 0.75, 1, '25% damage'); s.step(1);
  s.p.restore(); s.p.pos.set(0, 0, -8); s.step(1); near(s.p.maxHp - s.p.hp, 24, 8.1, 'lava dps'); s.p.pos.set(0, 0, 0); s.G.level.hazards = [{ type: 'lava', instakill: true, test: () => true }]; s.step(0.02); ok(s.p.alive && s.p.hp < s.p.maxHp * 0.8, 'instakill lava costs 25% and respawns'); s.G.level.hazards = [];
  const n0 = mk(); n0.p.pos.x = NaN; n0.p.update(DT); ok(Number.isFinite(n0.p.pos.x), 'NaN recovery');
}
{ // abilities
  const s = mk({ colliders: [makeBox(0, 3, 15, 5, 3, 0.5)] }); const e1 = enemy(0, 0, 6), e2 = enemy(0.4, 0, 10), e3 = enemy(0, 0, 19); s.E.list.push(e1, e2, e3); const en = s.p.energy; s.press('ability1'); s.step(DT * 2); ok(s.p.energy < en - 10 && s.p.cooldowns.wave > 3, 'cost, cooldown'); s.press('ability1'); s.step(2);
  ok(s.E.dmg.length === 1 && s.E.dmg[0][0] === e1, 'the plain wave stops at the first enemy ' + s.E.dmg.length); s.press('ability2'); s.step(1); ok(!s.E.rad.length && s.count('toast') >= 1, 'nova locked');
  s.G.rpg.addXp(3000); s.step(DT); ok(s.p.hp === s.p.maxHp && s.G.rpg.level > 4, 'levelup restores'); s.p.restore(); s.press('ability2'); s.step(1); ok(s.E.rad.length === 1, 'nova'); s.p.restore(); s.p.hp = 20; s.press('ability3'); s.step(0.6); ok(s.p.shield > 20 && s.p.hp > 20, 'aegis'); const h = s.p.hp; s.p.takeDamage(8, { dir: V(0, 0, -1) }); near(s.p.hp, h, 0.5, 'shield absorbs'); s.step(11); ok(s.p.shield === 0, 'shield expires');
  s.p.hp = 20; const k = s.G.rpg.potions; s.press('potion'); s.step(0.1); ok(s.p.hp > 25 && s.G.rpg.potions === k - 1, 'potion');
  const sl = mk({ heightAt: (x, z) => Math.max(0, z - 4) * 0.5 }); const u = enemy(0, 8, 20); sl.E.list.push(u); sl.p.camYaw = 0; sl.press('ability1'); sl.step(2); ok(sl.E.dmg.length === 1, 'wave climbs a slope');
}
{ // roots hold the player in place for their duration, a dodge avoids them
  const s = mk(), root = () => s.p.takeDamage(1, { dir: V(0, 0, -1), knockback: 0, root: 1.5 }); s.held.add('forward'); s.step(0.5); ok(root() === 'hit' && s.p.rooted, 'rooted'); const x = s.p.pos.x, z = s.p.pos.z; s.step(0.5); s.press('dodge'); s.step(0.4); s.press('jump'); s.step(0.4);
  ok(Math.hypot(s.p.pos.x - x, s.p.pos.z - z) < 0.05 && s.p.pos.y < 0.1, 'cannot move, dodge or jump'); s.step(0.8); ok(!s.p.rooted && Math.hypot(s.p.pos.x - x, s.p.pos.z - z) > 1, 'free again'); s.press('dodge'); s.step(0.05); ok(root() === 'dodged' && !s.p.rooted, 'dodge avoids roots');
}
{ // silk, stone and ice hold the hero until left clicks tear them open; a dodged hit wraps nobody
  const s = mk(); s.held.add('forward'); s.step(0.5); s.p.afflict('web'); s.step(0.1); const n = s.p.wrapped, z = s.p.pos.z; ok(n === 4, 'wrapped ' + n); s.press('dodge'); s.press('jump'); s.press('ability1'); s.step(0.5); ok(s.p.wrapped === 4 && Math.abs(s.p.pos.z - z) < 0.3 && s.p.pos.y < 0.1, 'held');
  const swings = s.E.arcs.length; for (let i = 0; i < 4; i++) { s.press('attack'); s.step(0.1); } ok(!s.p.wrapped, 'torn open'); s.step(0.6); ok(s.p.pos.z > z + 1 && s.E.arcs.length === swings, 'walks on, the last tear is no swing'); s.p.afflict('stone'); ok(!s.p.wrapped, 'not again right away'); s.step(5); s.p.afflict('stone'); ok(s.p.wrapped === 5, 'later it is'); s.step(6.5); ok(!s.p.wrapped, 'lets go by itself in the end');
  const e0 = s.p.energy; s.p.afflict('void'); ok(s.p.energy < e0, 'drained'); const h = s.p.hp; s.p.afflict('poison'); s.step(3.2); ok(s.p.hp < h && s.p.poisoned, 'poison bites');
}
{ // burning: one tick of 4-6 health a second for 3 seconds, restarted but never stacked by touching fire again
  const s = mk(), h0 = s.p.hp; s.p.burn(3); s.step(0.5); ok(s.p.hp === h0, 'no tick yet'); s.step(0.6); const h1 = s.p.hp; ok(h0 - h1 >= 4 && h0 - h1 <= 6, 'one tick ' + (h0 - h1)); s.step(4); const all = h0 - s.p.hp; ok(all >= 12 && all <= 18, 'three ticks ' + all);
  const u = mk(), k0 = u.p.hp; for (let i = 0; i < 10; i++) { u.p.burn(3); u.step(0.1); } u.step(5); ok(k0 - u.p.hp <= 24, 'does not stack ' + (k0 - u.p.hp));
}
{ // camera: wall behind, noisy walk
  const s = mk({ colliders: [makeBox(0, 3, -2, 8, 3, 0.5)] }); ok(s.G.camera.position.z > -1.5, 'camera in front of the wall ' + s.G.camera.position.z);
  const w = mk({ heightAt: (x, z) => Math.sin(x * 0.3) * 2 + Math.cos(z * 0.27) * 2, ...{ colliders: [makeBox(6, 2, 6, 2, 3, 2), makeBox(-7, 2, 9, 1, 4, 3, 0.7)] } }); let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647, acts = ['forward', 'back', 'left', 'right', 'sprint', 'block', 'attack'];
  for (let i = 0; i < 5; i++) w.E.list.push(enemy(rnd() * 10, 0, rnd() * 10));
  for (let i = 0; i < 1500; i++) { const a = acts[Math.floor(rnd() * 7)]; if (w.held.has(a)) w.held.delete(a); else w.held.add(a); w.press(['jump', 'dodge', 'attack', 'heavy', 'lockon', 'ability1'][Math.floor(rnd() * 6)]); w.G.input.look.x = (rnd() - 0.5) * 0.4; w.G.input.look.y = (rnd() - 0.5) * 0.4; if (rnd() < 0.1) w.p.takeDamage(rnd() * 20, { attacker: w.E.list[0], heavy: rnd() < 0.3, knockback: 6 }); if (!w.p.alive) w.p.spawn(V(0, 0, 0), 0); w.step(0.1); }
}
{ // ability upgrades: more waves, an arrow, bursts, a shield that ends with a bang
  const s = mk(), A = s.G.rpg; A.gold = 1e5; A.level = 10; A.addGold(0); A.upgradeAbility('wave'); const use = (k, sec = 1) => { s.p.restore(); s.press(k); s.step(sec); }; const e = enemy(0, 0, 9); s.E.list.push(e);
  A.level = 9; A.addXp(1e5); use('ability1', 2); ok(A.abilities.wave.rank === 1 && s.E.dmg.length === 1 && s.p.waveCharges === 1, 'rank 1: one wave per cast, a charge left');
  s.press('ability1'); s.step(0.7); s.press('ability1'); s.step(0.7); ok(s.p.waveCharges === 0 && s.count('player:ability') === 2, 'two charges, no third'); s.step(A.abilities.wave.cooldown); ok(s.p.waveCharges === 1, 'refills one at a time'); s.step(A.abilities.wave.cooldown); ok(s.p.waveCharges === 2, 'full again');
  const far = enemy(0, 0, 13); s.E.list.push(far); s.E.dmg.length = 0; use('ability1', 2); ok(s.E.dmg.length === 1, 'rank 1 still stops at the first'); A.upgradeAbility('wave'); s.E.dmg.length = 0; use('ability1', 2); ok(A.abilities.wave.rank === 2 && s.E.dmg.length === 2, 'rank 2 cuts through ' + s.E.dmg.length); s.E.list.splice(s.E.list.indexOf(far), 1);
  A.upgradeAbility('wave'); s.E.dmg.length = 0; use('ability1', 4); ok(A.abilities.wave.rank === 3 && s.E.dmg.length === 2, 'it comes back ' + s.E.dmg.length); ok(!A.upgradeAbility('wave'), 'three ranks at most');
  s.E.dmg.length = 0; use('ability4', 1.5); ok(s.E.dmg.length === 1 && s.p.cooldowns.arrow > 10, 'arrow hits once, long cooldown');
  A.upgradeAbility('nova'); s.E.rad.length = 0; use('ability2', 2); ok(s.E.rad.length === 2, 'two bursts'); A.upgradeAbility('aegis'); s.E.rad.length = 0; use('ability3', 0.6); ok(s.p.shield > 0 && !s.E.rad.length, 'shield up'); s.step(14); ok(s.E.rad.length === 1, 'shield ends with a burst ' + s.E.rad.length);
}
{ // heavy attack: a click is the plain blow, holding charges it and pins the hero
  const s = mk(); s.press('heavy'); s.step(1.2); const plain = s.E.arcs.at(-1); ok(plain.kind === 'heavy', 'click');
  s.held.add('heavy'); s.held.add('forward'); s.press('heavy'); s.step(0.3); const z = s.p.pos.z; s.step(1.5); ok(s.E.arcs.length === 1 && s.p.pos.z - z < 0.02, 'holding: no blow and no movement ' + (s.p.pos.z - z)); s.held.clear(); s.step(1); ok(s.E.arcs.length === 2 && s.E.arcs[1].mult > plain.mult * 2, 'charged blow ' + s.E.arcs[1]?.mult);
}
{ // weapon kinds and elements reach the hit
  const s = mk(), r = s.G.rpg, it = r.rollLoot({ level: 1, slot: 'weapon', kind: 'spear', element: 'ice', rarity: 'rare', force: true }); ok(it.kind === 'spear' && it.element === 'ice', 'roll'); r.addItem(it); r.equip(r.inventory[0]); s.press('attack'); s.step(0.6); const a = s.E.arcs[0]; ok(a.range > 3.9 && a.angle < 1.3 && a.element === 'ice' && !a.finisher, 'spear hit');
  r.restock(); ok(r.stock.length === 6 && r.stock.filter((i) => i.element).length >= 2, 'stock'); r.gold = 0; ok(!r.buy(r.stock[0].id), 'too poor'); r.gold = 1e6; const id = r.stock[0].id; ok(r.buy(id) && r.stock.length === 5 && !r.buy(id), 'bought once');
}
{ // sets: bonuses at 2, 4 and 6 pieces, kept in the save, smart drops
  const r = mk().G.rpg, base = r.stats.maxHp; r.addXp(20000); r.rollSet({ boss: 'mossking' }); const wear = () => { const it = r.rollSet({ boss: 'mossking', level: 5 }); r.addItem(it); r.equip(r.inventory.at(-1)); return it; };
  const seen = new Set(); for (let i = 0; i < 6; i++) seen.add(wear().slot); ok(seen.size === 6, 'six pieces fill six slots'); ok(r.setPower === 'root' && r.setCount('root') === 6, 'full set'); ok(r.stats.maxHp > base, 'life');
  const full = r.stats.armor; const bare = { ...r.equipment.amulet }; r.unequip('amulet'); r.unequip('gloves'); r.unequip('boots'); ok(!r.setPower && r.setCount('root') === 3 && r.stats.armor < full, 'broken set');
  ok(r.rollSet({ boss: 'nyxar' }).set === 'void' && r.rollSet({ boss: 'nyxar', level: 9 }).name.startsWith('Voidwalker'), 'boss drops its own set'); r.addItem({ ...bare, id: 'i77777', set: 'constructor' }); ok(!r.inventory.at(-1).set, 'unknown set dropped');
  r.completeLevel(4); ok(r.progress.unlockedLevel === 5, 'later levels unlock');
}
{ // the vault: red gear, offerings, skins for gold and skins hidden in chests
  const r = mk().G.rpg, a = r.stats.attack; r.gold = 0; ok(!r.forge() && !r.offer() && !r.buySkin('blood') && r.gold === 0, 'nothing for free'); r.gold = 200000; const s = new Set(); for (let i = 0; i < 6; i++) { const it = r.forge(); ok(it.rarity === 'mythic' && Object.keys(it.stats).length >= 5, 'red ' + it.name); s.add(it.slot); r.equip(it); } ok(s.size === 6 && r.reds === 6, 'a red piece for every slot');
  ok(r.offer() && r.offerings === 1 && r.stats.attack > a, 'offering'); const g = r.gold; ok(r.buySkin('blood') && r.skin === 'blood' && g - r.gold === 60000 && !r.buySkin('blood') && !r.buySkin('wild'), 'skin for gold');
  ok(!r.chestSkin(1), 'no chest skin on the first level'); r.completeLevel(3); const has = (id) => r.skins.find((k) => k.id === id).unlocked; ok(has('crimson') && has('rime') && !has('foxfire') && !has('prism'), 'skins follow the levels');
  const w = r.equipment.weapon, v = w.stats.attack; for (let i = 0; i < 12; i++) r.temper(w); ok(w.plus <= 10 && w.stats.attack > v, 'temper stops at ten');
}
{ // quests: the wall is sealed until the task is done and handed in
  const run = (index) => { const s = mk({ climbs: [0, 1].map((i) => ({ center: V(i * 9, 0, 9), width: 5, height: 9, normal: V(0, 0, -1) })) }), said = [], G = s.G; Object.assign(G, { levelIndex: index, vfx: { burst() {}, shake() {} }, audio: { play() {} }, ui: { speak: (n, t) => said.push(t), toast() {}, banner() {} } }); G.enemies.questFoe = () => null; const q = createQuest(G); q.load(G.level); return { G, q, said, at(p) { s.p.pos.copy(p); return q.update(0.1); } }; };
  { const { G, q, at, said } = run(3), st = () => q.state; ok(G.level.climbs.length === 1 && !q.text, 'sealed, nothing asked yet'); at(st().pos).run(); ok(said.length === 1 && q.text, 'asked'); const m = (h) => st().marks.find((x) => x.hue === h).pos, o = st().order; at(m(o[0])).run(); at(m(o[2])).run(); ok(st().n === 0, 'a wrong stone starts over'); for (const h of o) at(m(h)).run(); ok(st().state === 'back' && !st().open && q.target === st().pos, 'done, still sealed'); at(st().pos).run(); ok(st().open && G.level.climbs.length === 2 && G.rpg.gold > 0 && !q.text, 'handed in, open'); }
  { const { G, q, said, at } = run(3), st = () => q.state, wait = (n) => { let p; for (let i = 0; i < n; i++) p = at(G.level.spawn.pos); return p; }; ok(st().here && st().here.distanceTo(G.level.spawn.pos) < 6 && !q.text, 'the stranger waits at the start'); const p = wait(40); ok(said.length === 1 && q.text && q.target && st().state === 'on', 'asks by himself'); at(st().here).run(); ok(said.length === 2, 'and repeats it when asked'); at(V(40, 0, 40)); ok(!st().here && st().man.position.distanceTo(st().pos) < 0.1, 'then waits at the wall'); }
  for (let i = 0; i < 9; i++) if (!['nests', 'hunt'].includes(QUESTS[i].kind)) { const { G, q, said, at } = run(i); for (let k = 0; k < 40; k++) at(G.level.spawn.pos); ok(said.length === 1 && q.text && q.target, `level ${i + 1} tells its task at the start: ${q.text}`); }
  { const { q, at } = run(1), st = () => q.state; at(st().src).run(); for (let i = 0; i < 160; i++) at(V(80, 0, -80)); at(st().marks[0].pos); ok(st().n === 0, 'the flame dies on the way'); at(st().src).run(); at(st().marks[0].pos); ok(st().n === 1, 'one brazier per flame'); at(st().marks[1].pos); ok(st().n === 1, 'the flame is spent'); }
  { const { q, at } = run(0); for (const m of q.state.marks) at(m.pos); ok(q.state.state === 'back', 'collected before anyone asked'); } { const { q } = run(9); ok(!q.state && !QUESTS[9], 'no quest on the last mountain'); }
}
{ // the timing ring: only a press inside the arc counts, and there is one turn
  const run = (when) => { const d = createDial(200); let t = 0; while (d.state === 'run' && t < 5) { t += 0.01; d.step(0.01, when !== null && t >= when); } return d.state; }, deg = TURN / 360;
  ok(run(210 * deg) === 'hit', 'inside'); ok(run(150 * deg) === 'miss', 'early'); ok(run((205 + ARC) * deg) === 'miss', 'late'); ok(run(null) === 'miss', 'never pressed');
}
{ // the boss arena: closed while the fight lasts, rocks give cover and break
  const s = mk(), G = s.G, a = createArena(G), c = V(0, 0, 0), boss = { alive: true, active: true, state: 'fight', phase: 1, pos: V(0, 0, 10), radius: 1.4 }; Object.assign(G, { levelIndex: 0, tex: { triplanar: () => new THREE.MeshBasicMaterial() }, vfx: { burst() {}, shake() {} }, audio: { play() {} } }); G.enemies.boss = null; G.level.boss = { pos: V(0, 0, 10), arena: { center: c, radius: 14.5 } }; a.load(G.level);
  const p = V(0, 0, 18), v = V(0, 0, 5); a.update(0.1); a.hold(p, v); ok(p.z === 18 && a.rocks.length === 4, 'open before the fight, four rocks'); G.enemies.boss = boss; p.set(0, 0, 14.4); a.update(0.1); a.hold(p, v); ok(a.closed && p.z < 14.3 && v.z === 0, 'nobody walks out');
  const r = a.rocks[0], out = r.pos.clone().multiplyScalar(1.5); ok(a.hides(c, out) && !a.hides(c, out.clone().negate().applyAxisAngle(V(0, 1, 0), 0.8)), 'hidden only behind a rock'); for (let i = 0; i < 3; i++) a.strike(r.pos, 3); ok(!r.hp && r.collider.disabled && !a.hides(c, out), 'three heavy blows break it');
  s.p.pos.set(0, 0, 0); boss.phase = 2; for (let i = 0; i < 15; i++) a.update(0.1); ok(r.hp === 3 && !r.collider.disabled && a.hides(c, out), 'stands again in the next stage'); boss.alive = false; a.update(0.1); p.set(0, 0, 15); a.hold(p, v); ok(!a.closed && p.z === 15, 'open after the fight');
}
{ // every boss asks for more than the one before it: more blows to bring down (for a hero of that level), harder hits, less rest
  const r = createRpg({ events: createEvents() }), levels = { mossking: 4, jotunn: 8, warlord: 13, scorpion: 16, nyxar: 19, broodmother: 22, kitsune: 25, medusa: 28, archmage: 31, dragon: 34, hydra: 35, unbound: 36 }; let last = null;
  for (const [t, L] of Object.entries(levels)) { const e = r.enemyStats(t, L), d = ENEMY_TYPES[t], now = { hp: e.maxHp, blows: e.maxHp / (12 + 3.5 * L), damage: e.damage, haste: -(d.haste ?? 1), poise: d.poise, stalk: -d.stalk }; if (t === 'dragon') now.hp = last.hp; if (t === 'dragon' || t === 'hydra') now.blows = last.blows; /* the last three are one fight; the first two leave it early */ if (t === 'unbound') now.blows += (0.65 * r.enemyStats('dragon', 34).maxHp + 0.55 * r.enemyStats('hydra', 35).maxHp) / 134; /* one fight in three stages */ if (last) for (const k in now) ok(now[k] >= last[k], `${t} ${k} ${now[k]} after ${last[k]}`); last = now; }
  const hits = r.enemyStats('wolf', 4).maxHp / (r.stats.attack * r.abilities.wave.mult); ok(hits > 3, 'a wolf of world 2 lives through several waves ' + hits.toFixed(1));
}
console.log(`${n - fails}/${n} assertions passed`); process.exitCode = fails ? 1 : 0;
