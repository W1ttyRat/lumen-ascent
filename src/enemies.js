import * as THREE from 'three';
import { clamp, damp, dampAngle, wrapAngle, rng, lerp } from './util.js';
import { GRAVITY } from './physics.js';
import { models as forestModels } from './models/forest.js';
import { models as frostModels } from './models/frost.js';
import { models as emberModels } from './models/ember.js';

const FACTORIES = { ...forestModels, ...frostModels, ...emberModels };
const V3 = THREE.Vector3;
const SLEEP_DIST = 60, HIDE_DIST = 110;
const MAX_MELEE = 2, MAX_RANGED = 2;
const DEG = Math.PI / 180;
const PLAYER_R = 0.4, PLAYER_H = 1.8;
const MAX_BARS = 32, MAX_WAVES = 6;

// ───────────────────────────── attack definitions (regular enemies) ─────────────────────────────
// Every strike happens at 50% of `dur`, matching the model animation contract.
const melee = (name, action, dur, reach, arc, mult, o = {}) => ({ kind: 'melee', name, action, dur, reach, arc: arc * DEG, mult, min: 0, max: reach * 0.85 + (o.lunge || 0) * dur * 0.2, w: 1, cd: 0, ...o });
const leap = (name, action, dur, min, max, reach, mult, o = {}) => ({ kind: 'leap', name, action, dur, min, max, reach, arc: 120 * DEG, mult, w: 1, cd: 4, ...o });
const shoot = (name, action, dur, proj, speed, mult, o = {}) => ({ kind: 'shoot', name, action, dur, proj, speed, mult, min: 0, max: 20, count: 1, spread: 0, gravity: 0, w: 1, cd: 0, ranged: true, ...o });
const charge = (name, dur, min, max, speed, mult, o = {}) => ({ kind: 'charge', name, action: 'charge', dur, min, max, speed, mult, w: 1, cd: 7, ...o });
const slam = (name, action, dur, ahead, radius, mult, o = {}) => ({ kind: 'slam', name, action, dur, ahead, radius, mult, min: 0, max: ahead + radius * 0.7, w: 1, cd: 3, heavy: true, ...o });

const TYPES = {
  goblin: { name: 'Goblin Raider', walk: 1.6, run: 4.6, sight: 18, leash: 32, poise: 34, circle: 4, cool: [0.9, 1.7], color: 0x9ad36a, attacks: [
    melee('slash', 'attack1', 0.95, 1.75, 110, 1, { lunge: 2.5, w: 3 }), melee('stab', 'attack2', 1.15, 2.1, 70, 1.25, { lunge: 5, w: 2, knockback: 3 })] },
  archer: { name: 'Goblin Archer', walk: 1.6, run: 4.2, sight: 25, leash: 34, poise: 28, circle: 11, keep: [8, 15], cool: [1.3, 2.2], color: 0xd6c06a, attacks: [
    shoot('arrow', 'attack1', 1.5, 'arrow', 25, 0.9, { min: 3, max: 22, gravity: 4 }), melee('kick', 'attack2', 0.9, 1.6, 100, 0.55, { knockback: 7, cd: 3 })] },
  brute: { name: 'Mire Brute', elite: true, walk: 1.3, run: 3.5, sight: 18, leash: 32, poise: 110, circle: 5, cool: [1.2, 2.0], color: 0xd98a4a, attacks: [
    melee('club', 'attack1', 1.35, 2.7, 150, 1, { w: 2, knockback: 6, lunge: 1.5 }), slam('smash', 'slam', 1.7, 1.9, 2.5, 1.5, { w: 2, knockback: 8 }), charge('bull', 1.7, 6, 14, 10, 1.3, { knockback: 10, heavy: true })] },
  wolf: { name: 'Frost Wolf', walk: 1.8, run: 6.4, sight: 22, leash: 38, poise: 26, circle: 5, circleSpeed: 0.6, cool: [0.9, 1.8], color: 0xa8d8ff, attacks: [
    melee('bite', 'attack1', 0.8, 1.7, 90, 0.9, { lunge: 3.5, w: 2 }), leap('pounce', 'attack2', 1.15, 3, 7.5, 1.9, 1.25, { w: 3, knockback: 5, cd: 3 })] },
  wraith: { name: 'Rime Wraith', walk: 1.4, run: 4, sight: 24, leash: 32, poise: 34, circle: 10, keep: [7, 14], cool: [1.5, 2.4], color: 0x7fe6ff, blink: true, attacks: [
    shoot('shards', 'cast', 1.6, 'iceshard', 17, 0.75, { min: 2, max: 22, count: 3, spread: 0.16, w: 2 }), shoot('lance', 'cast', 1.9, 'iceshard', 25, 1.4, { min: 6, max: 24, w: 1, cd: 5, scale: 1.5 }), melee('claw', 'attack1', 1.0, 2.0, 120, 0.9, { knockback: 5, cd: 2 })] },
  frostguard: { name: 'Frostguard', elite: true, walk: 1.4, run: 3.8, sight: 18, leash: 32, poise: 100, circle: 4.5, cool: [1.0, 1.9], color: 0x8cc6ff, attacks: [
    melee('cleave', 'attack1', 1.25, 2.7, 130, 1, { w: 2, knockback: 5, lunge: 2.5 }), melee('thrust', 'attack2', 1.3, 3.3, 45, 1.25, { w: 2, knockback: 5, lunge: 4 }), slam('icebreaker', 'slam', 1.75, 2.1, 2.6, 1.5, { w: 1, cd: 6, knockback: 8, fx: 'ice', color: 0xff5a48 })] },
  imp: { name: 'Cinder Imp', walk: 2, run: 5, sight: 24, leash: 34, poise: 20, circle: 8, keep: [6, 12], hover: 1.3, cool: [1.4, 2.4], color: 0xff8a3a, attacks: [
    shoot('fireball', 'cast', 1.45, 'fireball', 15, 0.95, { min: 2.5, max: 20, splash: 1.5, w: 3 }), melee('swipe', 'attack1', 0.9, 1.8, 110, 0.8, { cd: 2, lunge: 3 })] },
  emberknight: { name: 'Ember Knight', elite: true, walk: 1.4, run: 3.7, sight: 18, leash: 32, poise: 100, circle: 3.8, cool: [0.9, 1.7], shield: true, color: 0xff6a2a, attacks: [
    melee('cut', 'attack1', 1.15, 2.4, 120, 1, { w: 3, knockback: 4, lunge: 2.5 }), melee('overhead', 'attack2', 1.45, 2.7, 70, 1.45, { w: 2, knockback: 6, lunge: 3.5, heavy: true }), charge('shieldrush', 1.5, 5, 11, 9.5, 1.1, { knockback: 9 })] },
  hellhound: { name: 'Hellhound', walk: 1.8, run: 6.8, sight: 22, leash: 38, poise: 32, circle: 5.5, circleSpeed: 0.6, cool: [0.8, 1.6], color: 0xff5a1a, attacks: [
    melee('bite', 'attack1', 0.8, 1.8, 90, 0.9, { lunge: 3.5, w: 2 }), leap('pounce', 'attack2', 1.15, 3, 8, 2.0, 1.25, { w: 3, knockback: 6, cd: 3, fx: 'fire' })] },
  mossking: { name: 'The Moss King', boss: true, walk: 2.4, run: 3.4, poise: 190, thresholds: [0.6, 0.25], color: 0x8fe06a, tele: 0xff7a1e, adds: 'goblin', fx: 'stone' },
  jotunn: { name: 'Jötunn, the Pale Giant', boss: true, walk: 2.6, run: 3.8, poise: 220, thresholds: [0.66, 0.33], color: 0x4aa8ff, tele: 0xff3348, adds: 'wolf', fx: 'ice' },
  warlord: { name: 'Vharok, Infernal Warlord', boss: true, walk: 3.0, run: 4.6, poise: 220, thresholds: [0.7, 0.35], color: 0xff5a20, tele: 0xff3a10, adds: 'imp', fx: 'fire' },
};

// Fallback numbers when rpg.enemyStats is missing or returns something unusable.
const BASE = {
  goblin: [46, 16, 2, 14, 6], archer: [36, 15, 1, 15, 7], brute: [130, 24, 8, 36, 18], wolf: [42, 15, 2, 15, 5], wraith: [48, 17, 2, 20, 9], frostguard: [120, 22, 12, 36, 18],
  imp: [36, 15, 1, 16, 7], emberknight: [125, 22, 14, 40, 20], hellhound: [54, 17, 3, 18, 7], mossking: [1250, 25, 8, 320, 160], jotunn: [1500, 27, 12, 460, 240], warlord: [1700, 29, 14, 700, 400],
};

export function createEnemies(G) {
  const rand = rng(90210);
  const rnd = (a, b) => a + (b - a) * rand();
  const list = [];
  const projectiles = [], zones = [], waves = [];
  const reserve = new Map();
  let level = null, boss = null, bars = null, waveMeshes = [], offs = [], time = 0, attackGap = 0, playerDied = false, nextId = 1;
  const _a = new V3(), _b = new V3(), _c = new V3(), _p = new V3(), _dir = new V3();

  // ───────── safe wrappers: a cosmetic failure must never break the fight ─────────
  const warned = new Set();
  const guard = (what, fn) => { try { return fn(); } catch (err) { if (!warned.has(what)) { warned.add(what); console.warn('enemies:', what, err && err.message); } return undefined; } };
  const burst = (kind, pos, opts) => { if (G.vfx) guard('burst ' + kind, () => G.vfx.burst(kind, pos, opts || {})); };
  const shake = (a, d) => { if (G.vfx) guard('shake', () => G.vfx.shake(a, d)); };
  const sound = (name, pos, o) => { if (G.audio) guard('sound ' + name, () => G.audio.play(name, { pos, ...o })); };
  const telegraph = (o) => (G.vfx ? guard('telegraph', () => G.vfx.telegraph(o)) : null) || null;
  const anim = (e, action, dur) => guard('anim ' + e.type, () => e.model.play(action, dur));
  const emit = (n, p) => G.events && G.events.emit(n, p);
  const playerOk = () => !!(G.player && G.player.alive !== false && G.player.pos);

  // ───────────────────────────── models ─────────────────────────────
  function placeholder(type) {
    const d = TYPES[type], h = d.boss ? 5 : 1.7, r = d.boss ? 1.4 : 0.45;
    const object = new THREE.Group(), geo = new THREE.CapsuleGeometry(r, h - 2 * r, 6, 14), mat = new THREE.MeshStandardMaterial({ color: d.color, roughness: 0.7, transparent: true });
    const m = new THREE.Mesh(geo, mat); m.position.y = h / 2; m.castShadow = true; object.add(m);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, h * 0.7, r + 0.2); object.add(muzzle);
    let act = 0, dur = 1;
    return { object, height: h, radius: r, muzzle, play(_, du = 0.6) { act = dur = du; }, setLocomotion() {}, update(dt) { act = Math.max(0, act - dt); m.rotation.x = Math.sin((1 - act / dur) * Math.PI) * 0.35 * (act > 0 ? 1 : 0); }, hitFlash() {}, setDissolve(k) { mat.opacity = 1 - k; }, dispose() { geo.dispose(); mat.dispose(); } };
  }
  function buildModel(type) {
    const f = FACTORIES[type];
    let m = null;
    if (f) m = guard('model ' + type, () => f(G));
    return m && m.object ? m : placeholder(type);
  }

  function readStats(type, lvl) {
    const b = BASE[type], k = 1 + (lvl - 1) * 0.17;
    const s = { maxHp: b[0] * k, damage: b[1] * k, armor: b[2] * k, xp: b[3] * k, gold: b[4] * k };
    const r = G.rpg && G.rpg.enemyStats ? guard('enemyStats', () => G.rpg.enemyStats(type, lvl)) : null;
    if (r) for (const key in s) if (Number.isFinite(r[key]) && r[key] >= 0 && !(key === 'maxHp' && r[key] < 1)) s[key] = r[key];
    if (TYPES[type].boss) s.damage *= 0.8; // bosses strike far more often than anything else
    s.maxHp = Math.round(s.maxHp); s.xp = Math.round(s.xp); s.gold = Math.round(s.gold);
    return s;
  }

  // ───────────────────────────── spawning ─────────────────────────────
  function makeEnemy(type, pos, lvl, o = {}) {
    const def = TYPES[type];
    if (!def) { console.warn('enemies: unknown type', type); return null; }
    const pool = reserve.get(type);
    const model = (o.summoned && pool && pool.length && pool.pop()) || buildModel(type);
    const s = readStats(type, lvl);
    const e = {
      id: nextId++, type, name: def.name, def, model, level: lvl, pos: new V3().copy(pos), vel: new V3(), yaw: o.yaw ?? rnd(-Math.PI, Math.PI),
      hp: s.maxHp, maxHp: s.maxHp, damage: s.damage, armor: s.armor, xp: s.xp, gold: s.gold,
      alive: true, isBoss: !!def.boss, isElite: !!def.elite, state: 'idle', phase: 1,
      height: model.height || 1.7, radius: clamp(model.radius || 0.45, 0.3, def.boss ? 1.8 : 0.9),
      home: new V3().copy(pos), homeYaw: 0, patrol: o.patrol ?? 4, spawnIndex: o.spawnIndex ?? -1, summoned: !!o.summoned,
      onGround: false, ground: null, flying: !!def.hover,
      mv: new V3(), kb: new V3(), t: 0, stateDur: 0, cool: rnd(0.2, 0.9), cds: {}, atk: null, last: null, token: null,
      poise: def.poise, maxPoise: def.poise, poiseT: 0, vulnerable: 1, los: false, losT: rnd(0, 0.25), side: rand() < 0.5 ? -1 : 1, sideT: 0, detour: 0, detourT: 0,
      blocked: 0, wander: new V3().copy(pos), wanderT: rnd(0.5, 4), barT: 0, barHp: 1, dead: 0, asleep: false, bob: rnd(0, 6), blinkCd: 2, guardUp: !!def.shield, blockFx: 0, rest: 1, wait: 0, pendingPhase: false, active: false, stepT: 0, lodT: 0, away: 0,
      px: 0, pz: 0, speed: 0, plan: null, planT: 0, hitWall: false,
    };
    if (G.physics) { const g = G.physics.groundAt(pos.x, pos.z, pos.y + 1.5, 0.2); e.pos.y = g.y + (def.hover || 0); e.home.y = e.pos.y; }
    e.px = e.pos.x; e.pz = e.pos.z; e.homeYaw = e.yaw;
    if (!model.object.parent) G.scene.add(model.object);
    model.object.visible = true;
    guard('dissolve', () => model.setDissolve(0));
    sync(e);
    list.push(e);
    return e;
  }
  function sync(e) { e.model.object.position.copy(e.pos); e.model.object.rotation.y = e.yaw; }
  function removeEnemy(e) {
    cancelAttack(e); e.alive = false; releaseToken(e);
    G.scene.remove(e.model.object); guard('dispose', () => e.model.dispose());
    const i = list.indexOf(e); if (i >= 0) list.splice(i, 1);
    if (boss === e) boss = null;
  }
  function spawnRegular(i) {
    const s = level.spawns[i];
    return makeEnemy(s.type, s.pos, s.level || 1, { patrol: s.patrol, spawnIndex: i });
  }
  function fillReserve() {
    if (!boss) return;
    const t = boss.def.adds; let a = reserve.get(t); if (!a) reserve.set(t, (a = []));
    while (a.length < 2) { const m = buildModel(t); m.object.visible = false; G.scene.add(m.object); a.push(m); }
  }
  function spawnLevel(lv) {
    clear();
    level = lv;
    (lv.spawns || []).forEach((_, i) => spawnRegular(i));
    if (lv.boss) {
      const c = lv.boss.arena.center;
      boss = makeEnemy(lv.boss.type, lv.boss.pos, lv.boss.level || 1, { patrol: 0 });
      if (boss) {
        boss.state = 'dormant';
        const tc = lv.boss.trigger?.center || c;
        boss.yaw = boss.homeYaw = Math.atan2(tc.x - boss.pos.x, tc.z - boss.pos.z) || 0; sync(boss);
        fillReserve();
      }
    }
    makeBars(); makeWaves();
    if (G.events) offs.push(G.events.on('player:death', () => { playerDied = true; clearHazards(); }));
  }
  function clearHazards() {
    for (const p of projectiles) guard('proj dispose', () => p.fx && p.fx.dispose());
    projectiles.length = 0;
    for (const z of zones) if (z.tele) guard('tele cancel', () => z.tele.cancel());
    zones.length = 0;
    for (const w of waves) w.mesh.visible = false;
    waves.length = 0;
  }
  function clear() {
    clearHazards();
    while (list.length) removeEnemy(list[list.length - 1]);
    for (const a of reserve.values()) for (const m of a) { G.scene.remove(m.object); guard('dispose', () => m.dispose()); }
    reserve.clear();
    if (bars) { G.scene.remove(bars.mesh); bars.mesh.geometry.dispose(); bars.mesh.material.dispose(); bars = null; }
    if (waveMeshes.length) { waveMeshes[0].geometry.dispose(); for (const m of waveMeshes) { G.scene.remove(m); m.material.dispose(); } }
    waveMeshes = [];
    for (const off of offs) off(); offs = [];
    level = null; boss = null; playerDied = false; attackGap = 0;
  }
  function hardReset(e) {
    cancelAttack(e); releaseToken(e);
    e.pos.copy(e.home); e.vel.set(0, 0, 0); e.mv.set(0, 0, 0); e.kb.set(0, 0, 0); e.yaw = e.homeYaw; e.hp = e.maxHp; e.barHp = 1; e.barT = 0; e.poise = e.maxPoise = e.def.poise;
    e.vulnerable = 1; e.flying = !!e.def.hover; e.state = e.isBoss ? 'dormant' : 'idle'; e.t = 0; e.blocked = 0; e.phase = 1; e.pendingPhase = false; e.active = false; e.last = null; e.plan = null; e.cds = {}; e.wait = 0; e.away = 0; e.guardUp = !!e.def.shield; e.onGround = false; e.ground = null;
    e.px = e.pos.x; e.pz = e.pos.z; e.wander.copy(e.home); e.wanderT = rnd(1, 4);
    anim(e, 'spawn', 0.6); sync(e);
  }
  function removeSummons() { for (let i = list.length - 1; i >= 0; i--) if (list[i].summoned) removeEnemy(list[i]); }
  function respawnNonBoss() {
    if (!level) return;
    for (let i = list.length - 1; i >= 0; i--) { const e = list[i]; if (!e.isBoss && (e.summoned || !e.alive)) removeEnemy(e); }
    const have = new Set();
    for (const e of list) if (!e.isBoss) { have.add(e.spawnIndex); hardReset(e); }
    (level.spawns || []).forEach((_, i) => { if (!have.has(i)) spawnRegular(i); });
  }
  function resetBoss() {
    playerDied = false;
    clearHazards();
    if (!boss || !boss.alive) return;
    const was = boss.active;
    removeSummons(); hardReset(boss); fillReserve();
    if (was) {
      if (G.ui && G.ui.boss) guard('ui.boss', () => G.ui.boss(null));
      if (G.audio && G.audio.music && level && level.music) guard('music', () => G.audio.music(level.music));
    }
  }

  // ───────────────────────────── tokens / attacks ─────────────────────────────
  function tokensUsed(kind) { let n = 0; for (const e of list) if (e.token === kind) n++; return n; }
  function takeToken(e, ranged) {
    const kind = ranged ? 'ranged' : 'melee';
    const cap = ranged ? MAX_RANGED : boss && boss.active ? 1 : MAX_MELEE;
    if (tokensUsed(kind) >= cap) return false;
    e.token = kind; return true;
  }
  function releaseToken(e) { e.token = null; }
  function cancelAttack(e) {
    if (!e.atk) return;
    const a = e.atk; e.atk = null;
    for (let i = zones.length - 1; i >= 0; i--) if (zones[i].atk === a) { const z = zones[i]; if (z.tele) guard('tele cancel', () => z.tele.cancel()); zones.splice(i, 1); }
    if (a.tele) guard('tele cancel', () => a.tele.cancel());
    if (e.isBoss) e.flying = false;
  }
  function begin(e, def, cues, dur, tick) {
    e.atk = { def, t: 0, i: 0, cues, dur, tick, hit: false, yaw: e.yaw, turn: true, data: {}, tele: null };
    e.state = 'attack'; e.t = 0; e.last = def.name; e.cds[def.name] = time + (def.cd || 0) + dur;
    return e.atk;
  }
  function setState(e, s, dur = 0) { e.state = s; e.t = 0; e.stateDur = dur; }

  // ───────────────────────────── hitting the player ─────────────────────────────
  function toPlayer(e) { const p = G.player.pos; _dir.set(p.x - e.pos.x, 0, p.z - e.pos.z); const l = _dir.length(); if (l > 1e-4) _dir.multiplyScalar(1 / l); else _dir.set(Math.sin(e.yaw), 0, Math.cos(e.yaw)); return l; }
  function hurtPlayer(e, mult, o = {}, dir) {
    if (!playerOk()) return 'dodged';
    let d = dir;
    if (!d) { toPlayer(e); d = _dir; }
    const r = G.player.takeDamage(e.damage * mult, { attacker: e, dir: new V3(d.x, 0, d.z).normalize(), knockback: o.knockback ?? 3, heavy: !!o.heavy, unblockable: !!o.unblockable });
    if (r === 'parried' && !o.remote) onParried(e);
    if (r === 'hit' && o.heavy) shake(0.35, 0.25);
    return r;
  }
  function onParried(e) {
    if (!e.alive) return;
    if (e.isBoss) { e.poise -= e.maxPoise * 0.4; if (e.poise <= 0) breakPoise(e); } else { e.vulnerable = 1.5; stagger(e, 1.9); }
  }
  /** Is the player inside the strike arc of e right now? */
  function inArc(e, reach, arc) {
    const p = G.player.pos, l = toPlayer(e);
    if (l - PLAYER_R > reach + e.radius * 0.5) return false;
    if (p.y > e.pos.y + Math.max(e.height, 1.6) || p.y + PLAYER_H < e.pos.y - 0.4) return false;
    if (l > e.radius + 0.35 && Math.abs(wrapAngle(Math.atan2(_dir.x, _dir.z) - e.yaw)) > arc / 2) return false;
    _a.set(e.pos.x, e.pos.y + 1, e.pos.z); _b.set(p.x, p.y + 1, p.z);
    return l < 1.2 || G.physics.lineOfSight(_a, _b);
  }

  // ───────── ground zones: telegraphed strikes (circle, cone, line) ─────────
  function zone(e, o) {
    const z = { e, atk: null, t: 0, shape: 'circle', radius: 2, angle: Math.PI / 2, length: 0, yaw: 0, mult: 1, color: e.def.tele || e.def.color, fx: e.def.fx || 'stone', ...o, pos: new V3().copy(o.pos) };
    z.pos.y = groundY(z.pos.x, z.pos.z, z.pos.y + 1);
    z.tele = z.silent ? null : telegraph({ pos: z.pos.clone().setY(z.pos.y + 0.05), radius: z.radius, duration: z.delay, color: z.color, shape: z.shape, yaw: z.yaw, angle: z.angle, length: z.shape === 'line' ? z.length : z.radius });
    zones.push(z); return z;
  }
  function inZone(z) {
    const p = G.player.pos, dx = p.x - z.pos.x, dz = p.z - z.pos.z, d = Math.hypot(dx, dz), pad = PLAYER_R * 0.6;
    if (p.y > z.pos.y + (z.low ? 0.6 : 2.4) || p.y < z.pos.y - 2) return false;
    if (z.shape === 'line') { const f = dx * Math.sin(z.yaw) + dz * Math.cos(z.yaw), s = Math.abs(dx * Math.cos(z.yaw) - dz * Math.sin(z.yaw)); return f > -pad && f < z.length + pad && s < z.radius + pad; }
    if (d > z.radius + pad) return false;
    return z.shape !== 'cone' || d < 0.8 || Math.abs(wrapAngle(Math.atan2(dx, dz) - z.yaw)) <= z.angle / 2 + 0.05;
  }
  function strikeZone(z) {
    const e = z.e;
    if (z.shape === 'line') { for (let f = 1; f < z.length; f += 2.2) { _c.set(z.pos.x + Math.sin(z.yaw) * f, z.pos.y + 0.1, z.pos.z + Math.cos(z.yaw) * f); burst(z.fx, _c, { count: 10, scale: 1.2 }); } }
    else if (z.shape === 'cone') { for (let k = -1; k <= 1; k++) { const a = z.yaw + k * z.angle * 0.3; _c.set(z.pos.x + Math.sin(a) * z.radius * 0.65, z.pos.y + 0.3, z.pos.z + Math.cos(a) * z.radius * 0.65); burst(z.fx, _c, { count: 8 }); } }
    else { _c.set(z.pos.x, z.pos.y + 0.1, z.pos.z); burst(z.big ? 'slam' : z.fx, _c, { count: z.big ? 26 : 12, scale: clamp(z.radius / 2.2, 0.7, 2.2), color: e.def.color }); if (z.big) burst(z.fx, _c, { count: 16, scale: 1.4 }); }
    if (z.shake) shake(z.shake, 0.35);
    if (z.sound !== null) sound(z.sound || 'slam', z.pos);
    if (z.onStrike) z.onStrike(z);
    if (playerOk() && inZone(z)) {
      _p.set(G.player.pos.x - z.pos.x, 0, G.player.pos.z - z.pos.z); if (_p.lengthSq() < 0.01 || z.shape !== 'circle') { toPlayer(e); _p.copy(_dir); }
      hurtPlayer(e, z.mult, { knockback: z.knockback ?? 7, heavy: z.heavy !== false, unblockable: !!z.unblockable, remote: !!z.remote }, _p);
    }
  }
  function updateZones(dt) {
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i]; z.t += dt;
      if (z.t < z.delay) continue;
      zones.splice(i--, 1); z.done = true;
      if (z.e.alive) strikeZone(z);
      if (!zones.length) break;
    }
  }

  // ───────── expanding shockwave rings: jump or dodge through ─────────
  function makeWaves() {
    const g = new THREE.CylinderGeometry(1, 1, 1, 72, 3, true); g.translate(0, 0.5, 0);
    const c = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < c.length / 3; i++) { const k = Math.pow(1 - g.attributes.position.getY(i), 1.8); c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = k; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    for (let i = 0; i < MAX_WAVES; i++) {
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      m.visible = false; m.frustumCulled = false; m.name = 'shockwave'; G.scene.add(m); waveMeshes.push(m);
    }
  }
  function wave(e, pos, o = {}) {
    const mesh = waveMeshes.find((m) => !m.visible); if (!mesh) return;
    const w = { e, mesh, pos: new V3(pos.x, groundY(pos.x, pos.z, pos.y + 1), pos.z), r: o.start ?? 1, speed: o.speed ?? 9, max: o.max ?? 16, mult: o.mult ?? 0.8, color: o.color ?? e.def.color, done: false };
    mesh.visible = true; mesh.position.copy(w.pos); mesh.material.color.set(w.color); mesh.scale.set(w.r, 0.8, w.r);
    waves.push(w); burst('dust', w.pos, { count: 14, scale: 1.5 });
  }
  function updateWaves(dt) {
    for (let i = waves.length - 1; i >= 0; i--) {
      const w = waves[i], r0 = w.r; w.r += w.speed * dt;
      const fade = clamp((w.max - w.r) / 3);
      w.mesh.scale.set(w.r, 0.35 + 0.5 * fade, w.r); w.mesh.material.color.set(w.color).multiplyScalar(2.2 * fade);
      if (!w.done && playerOk()) {
        const p = G.player.pos, d = Math.hypot(p.x - w.pos.x, p.z - w.pos.z);
        if (d >= r0 - 0.35 && d <= w.r + 0.35 && p.y - w.pos.y < 0.55 && p.y - w.pos.y > -1.5) {
          w.done = true; _p.set(p.x - w.pos.x, 0, p.z - w.pos.z); if (_p.lengthSq() < 1e-4) _p.set(0, 0, 1);
          hurtPlayer(w.e, w.mult, { knockback: 7, heavy: true, remote: true }, _p);
        }
      }
      if (w.r >= w.max || !w.e.alive) { w.mesh.visible = false; waves.splice(waves.indexOf(w), 1); }
      if (!waves.length) break;
    }
  }

  // ───────────────────────────── projectiles ─────────────────────────────
  function muzzleOf(e, out) {
    const m = e.model.muzzle;
    if (m && m.getWorldPosition) { sync(e); m.updateWorldMatrix(true, false); m.getWorldPosition(out); if (Number.isFinite(out.x) && out.distanceTo(e.pos) < e.height * 1.8 + 2) return out; }
    return out.set(e.pos.x + Math.sin(e.yaw) * (e.radius + 0.3), e.pos.y + e.height * 0.7, e.pos.z + Math.cos(e.yaw) * (e.radius + 0.3));
  }
  /** Aim point with target leading for a projectile of the given speed. */
  function aim(from, speed, gravity, lead, out) {
    const p = G.player.pos, v = G.player.vel;
    out.set(p.x, p.y + 1.05, p.z);
    let t = from.distanceTo(out) / speed;
    for (let k = 0; k < 2; k++) { out.set(p.x + (v ? v.x : 0) * t * lead, p.y + 1.05, p.z + (v ? v.z : 0) * t * lead); t = from.distanceTo(out) / speed; }
    out.sub(from).normalize().multiplyScalar(speed); out.y += 0.5 * gravity * t;
    return out;
  }
  const Z = new V3(0, 0, 1);
  function spawnProjectile(e, kind, from, vel, o = {}) {
    // a muzzle poking through a wall must not shoot through it
    const v0 = vel.clone(); // callers pass scratch vectors
    _a.set(e.pos.x, from.y, e.pos.z); _b.subVectors(from, _a); const l = _b.length();
    let start = from;
    if (l > 0.05) { const h = G.physics.raycast(_a, _b.multiplyScalar(1 / l), l); if (h) start = _a.addScaledVector(_b, Math.max(0, h.dist - 0.1)); }
    const p = { e, kind, pos: new V3().copy(start), vel: v0, g: o.gravity || 0, life: o.life ?? 5, mult: o.mult ?? 1, r: o.radius ?? 0.18, splash: o.splash || 0, knockback: o.knockback ?? 3, heavy: !!o.heavy, reflected: false, passed: false, fx: null, big: o.big };
    p.fx = G.vfx ? guard('projectile', () => G.vfx.projectile(kind, { color: o.color, scale: o.scale || 1, dir: v0.clone().normalize() })) : null;
    place(p); projectiles.push(p); return p;
  }
  function place(p) {
    if (!p.fx) return;
    guard('proj move', () => { p.fx.setPosition(p.pos); if (p.fx.object) p.fx.object.quaternion.setFromUnitVectors(Z, _c.copy(p.vel).normalize()); });
  }
  function endProjectile(i, impact) {
    const p = projectiles[i]; projectiles.splice(i, 1);
    if (p.fx) guard('proj dispose', () => p.fx.dispose());
    if (!impact) return;
    if (p.splash) { burst('explosion', p.pos, { scale: p.splash / 1.8 }); sound('explosion', p.pos); } else burst(p.kind === 'iceshard' ? 'ice' : p.kind === 'rock' ? 'stone' : p.kind === 'fireball' ? 'fire' : 'spark', p.pos, { count: 8 });
  }
  function splashHit(p) {
    if (!p.splash) return;
    if (p.reflected) { damageInRadius({ pos: p.pos, radius: p.splash, mult: 0.8, knockback: 4, kind: 'reflect' }); return; }
    if (playerOk() && G.player.pos.distanceTo(p.pos) < p.splash + PLAYER_R) hurtPlayer(p.e, p.mult * 0.6, { knockback: p.knockback, remote: true }, _p.subVectors(G.player.pos, p.pos).setY(0).lengthSq() > 1e-4 ? _p : _p.copy(p.vel));
  }
  function updateProjectiles(dt) {
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i]; if (!p) continue;
      p.life -= dt; p.vel.y -= p.g * dt;
      const sp = p.vel.length(), step = sp * dt;
      if (p.life <= 0 || step < 1e-6) { endProjectile(i, false); continue; }
      _dir.copy(p.vel).multiplyScalar(1 / sp);
      const h = G.physics.raycast(p.pos, _dir, step + p.r); // colliders (and coarse terrain)
      let travel = h ? Math.max(0, Math.min(step, h.dist - p.r)) : step, stopped = !!h;
      // character hits inside this step
      if (!p.reflected && !p.passed && playerOk()) {
        const q = G.player.pos, t = segCapsule(p.pos, _dir, travel, q, PLAYER_R + p.r, PLAYER_H);
        if (t >= 0) {
          p.pos.addScaledVector(_dir, t);
          _p.set(p.vel.x, 0, p.vel.z); if (_p.lengthSq() < 0.01) _p.set(0, 0, 1);
          const res = hurtPlayer(p.e, p.mult, { knockback: p.knockback, heavy: p.heavy, remote: true }, _p);
          if (projectiles[i] !== p) continue; // the hit killed the player and hazards were cleared
          if (res === 'parried') {
            p.reflected = true; p.life = 4; p.g = 0;
            if (p.e.alive) _c.set(p.e.pos.x, p.e.pos.y + p.e.height * 0.55, p.e.pos.z).sub(p.pos); else _c.copy(p.vel).negate();
            p.vel.copy(_c.normalize()).multiplyScalar(Math.max(sp * 1.4, 18)); place(p); continue;
          }
          if (res === 'dodged') { p.passed = true; travel -= t; } else { endProjectile(i, true); continue; }
        }
      } else if (p.reflected) {
        let hitE = null;
        for (const e of list) if (e.alive && segCapsule(p.pos, _dir, travel, e.pos, e.radius + p.r + 0.1, e.height) >= 0) { hitE = e; break; }
        if (hitE) { const d = _dir.clone(); if (p.splash) splashHit(p); damage(hitE, 1.6, { knockback: 5, dir: d, kind: 'reflect', stagger: 60 }); const k = projectiles.indexOf(p); if (k >= 0) endProjectile(k, true); continue; }
      }
      p.pos.addScaledVector(_dir, travel);
      const gy = G.physics.heightAt(p.pos.x, p.pos.z);
      if (p.pos.y < gy + 0.03) { p.pos.y = gy + 0.05; stopped = true; }
      if (stopped) { splashHit(p); const k = projectiles.indexOf(p); if (k >= 0) endProjectile(k, true); continue; }
      place(p);
    }
  }
  /** Distance along a horizontal-ish segment at which it enters a vertical capsule/cylinder, or -1. */
  function segCapsule(o, d, len, feet, r, h) {
    const dx = o.x - feet.x, dz = o.z - feet.z, A = d.x * d.x + d.z * d.z, B = dx * d.x + dz * d.z, C = dx * dx + dz * dz - r * r;
    let t = 0;
    if (C > 0) { if (A < 1e-8) return -1; const D = B * B - A * C; if (D < 0) return -1; t = (-B - Math.sqrt(D)) / A; if (t < 0 || t > len) return -1; }
    const y = o.y + d.y * t;
    if (y < feet.y - 0.15 || y > feet.y + h + 0.15) { // steep shots: enter through the top
      if (d.y < -0.2 && y > feet.y + h) { const t2 = (feet.y + h - o.y) / d.y; if (t2 > len || t2 < t) return -1; const ex = dx + d.x * t2, ez = dz + d.z * t2; return ex * ex + ez * ez <= r * r ? t2 : -1; }
      return -1;
    }
    return t;
  }

  // ───────────────────────────── movement ─────────────────────────────
  function groundY(x, z, maxY) { return G.physics.groundAt(x, z, maxY, 0.2).y; }
  function hazardAt(x, y, z) {
    const hs = level && level.hazards; if (!hs || !hs.length) return null;
    _c.set(x, y, z); for (const h of hs) if (h.test(_c)) return h;
    return null;
  }
  function inBounds(e, x, z, pad = 0.5) {
    const b = level && level.bounds; if (b && (x < b.minX + pad || x > b.maxX - pad || z < b.minZ + pad || z > b.maxZ - pad)) return false;
    if (e.isBoss || e.summoned) { const a = level.boss.arena; return Math.hypot(x - a.center.x, z - a.center.z) < a.radius - e.radius * 0.8; }
    return true;
  }
  /** Walks sample points ahead: refuses ledges, cliffs, hazards and the edge of the arena. */
  function pathSafe(e, nx, nz, dist) {
    const hov = e.def.hover || 0; let y = e.pos.y - (e.flying ? hov : 0);
    const st = 0.4, n = Math.ceil(dist / st);
    for (let i = 1; i <= n; i++) {
      const d = Math.min(dist, i * st), x = e.pos.x + nx * d, z = e.pos.z + nz * d;
      if (!inBounds(e, x, z)) return false;
      const g = groundY(x, z, y + 0.55);
      if (e.flying) { if (y - g > 7 || g - y > 3) return false; if (g < y - 1.5) continue; } else { if (y - g > 0.8 || g - y > 0.75) return false; if (hazardAt(x, g + 0.05, z)) return false; }
      y = g;
    }
    return true;
  }
  /** Like pathSafe, but also keeps the shoulders clear of ledges when walking along an edge. */
  function clearWay(e, nx, nz, dist) {
    if (!pathSafe(e, nx, nz, dist)) return false;
    if (e.flying) return true;
    for (const s of SIDES) {
      const x = e.pos.x + (nx * 0.64 + nz * s) * 0.7, z = e.pos.z + (nz * 0.64 - nx * s) * 0.7, g = groundY(x, z, e.pos.y + 0.55);
      if (e.pos.y - g > 1.05 || hazardAt(x, g + 0.05, z)) return false;
    }
    return true;
  }
  const SIDES = [0.77, -0.77];
  const TRY = [0, 0.6, 1.2, 1.9];
  function steer(e, dx, dz, speed, dt) {
    const l = Math.hypot(dx, dz);
    if (l < 1e-4 || speed <= 0) { stop(e, dt); return false; }
    const base = Math.atan2(dx, dz), look = e.radius + 0.7 + speed * 0.06;
    if (e.detourT > 0) e.detourT -= dt; else e.detour = 0;
    let found = false, ang = 0;
    if (e.detour && clearWay(e, Math.sin(base + e.detour), Math.cos(base + e.detour), look)) { ang = e.detour; found = true; }
    for (let k = 0; k < TRY.length && !found; k++) for (const s of k ? [e.side, -e.side] : [1]) {
      const a = base + TRY[k] * s;
      if (clearWay(e, Math.sin(a), Math.cos(a), look)) { ang = TRY[k] * s; found = true; if (k) { e.detour = ang; e.detourT = 0.35; } break; }
    }
    if (!found) { stop(e, dt); e.blocked += dt; return false; }
    // pressed against a collider: slide sideways for a moment
    if (e.hitWall && e.speed < speed * 0.45 && e.detourT <= 0) { e.side = -e.side; e.detour = 1.25 * e.side; e.detourT = 0.8; e.blocked += 0.5; }
    const a = base + ang;
    e.mv.x = damp(e.mv.x, Math.sin(a) * speed, 9, dt); e.mv.z = damp(e.mv.z, Math.cos(a) * speed, 9, dt);
    if (ang === 0) e.blocked = Math.max(0, e.blocked - dt * 0.5);
    return true;
  }
  function stop(e, dt, k = 12) { e.mv.x = damp(e.mv.x, 0, k, dt); e.mv.z = damp(e.mv.z, 0, k, dt); }
  function face(e, yaw, dt, rate = 9) { e.yaw = wrapAngle(dampAngle(e.yaw, yaw, rate, dt)); }
  function facePlayer(e, dt, rate) { const p = G.player.pos; face(e, Math.atan2(p.x - e.pos.x, p.z - e.pos.z), dt, rate); }

  function physicsStep(e, dt) {
    const airborne = e.atk && e.atk.data.air;
    if (!airborne && e.mv.x * e.mv.x + e.mv.z * e.mv.z > 0.01 && (e.onGround || e.flying)) { // last line of defence against ledges
      const s = Math.hypot(e.mv.x, e.mv.z); if (!clearWay(e, e.mv.x / s, e.mv.z / s, e.radius * 0.5 + 0.35 + s * dt)) { e.mv.x = 0; e.mv.z = 0; }
    }
    e.vel.x = e.mv.x + e.kb.x; e.vel.z = e.mv.z + e.kb.z;
    if (e.alive && !e.isBoss) for (const o of list) { // separation
      if (o === e || !o.alive || o.asleep) continue;
      const dx = e.pos.x - o.pos.x, dz = e.pos.z - o.pos.z, m = e.radius + o.radius + 0.35, q = dx * dx + dz * dz;
      if (q < m * m && Math.abs(e.pos.y - o.pos.y) < 2.5) { const d = Math.sqrt(q) || 0.01, f = (m - d) * 9 / d; const sx = (q ? dx : e.side * 0.01) * f, sz = (q ? dz : 0.01) * f; const sl = Math.hypot(sx, sz); if (sl > 0.01 && (airborne || clearWay(e, sx / sl, sz / sl, e.radius + 0.4))) { e.vel.x += sx; e.vel.z += sz; } }
    }
    if (e.alive && !e.isBoss && playerOk() && Math.abs(G.player.pos.y - e.pos.y) < Math.max(e.height, 1.5)) {
      const p = G.player.pos, dx = e.pos.x - p.x, dz = e.pos.z - p.z, m = e.radius + PLAYER_R, d = Math.hypot(dx, dz) || 0.01;
      if (d < m) {
        e.vel.x += (dx / d) * (m - d) * 9; e.vel.z += (dz / d) * (m - d) * 9;
      }
    }
    if (e.flying && !(e.atk && e.atk.data.fly)) {
      e.bob += dt * 2.4; const g = groundY(e.pos.x, e.pos.z, e.pos.y + 0.5), want = g + (e.def.hover || 0) + Math.sin(e.bob) * 0.18;
      e.vel.y = clamp((want - e.pos.y) * 4, -5, 5);
    }
    G.physics.moveCharacter(e, dt);
    e.kb.multiplyScalar(Math.exp(-(e.onGround || e.flying ? 6 : 1.5) * dt));
    if (e.isBoss && level) { // never leaves the arena
      const a = level.boss.arena, dx = e.pos.x - a.center.x, dz = e.pos.z - a.center.z, d = Math.hypot(dx, dz), m = Math.max(1, a.radius - e.radius * 0.8);
      if (d > m) { e.pos.x = a.center.x + dx / d * m; e.pos.z = a.center.z + dz / d * m; }
    }
    if (!Number.isFinite(e.pos.x + e.pos.y + e.pos.z)) { e.pos.copy(e.home); e.vel.set(0, 0, 0); e.mv.set(0, 0, 0); e.kb.set(0, 0, 0); }
    const sp = Math.hypot(e.pos.x - e.px, e.pos.z - e.pz) / Math.max(dt, 1e-4); e.speed = damp(e.speed, Math.min(sp, 16), 12, dt); e.px = e.pos.x; e.pz = e.pos.z;
    if (e.alive && !e.flying) {
      if (level && level.killY !== undefined && e.pos.y < level.killY) { if (e.isBoss) hardReset(e); else die(e); return; }
      if (e.onGround && !e.isBoss) { const hz = hazardAt(e.pos.x, e.pos.y + 0.05, e.pos.z); if (hz) { e.hp -= hz.instakill ? e.maxHp : e.maxHp * 0.4 * dt; e.barT = 3; if (e.hp <= 0) die(e); } }
    }
  }

  // ───────────────────────────── regular attacks ─────────────────────────────
  function strikeMelee(e, d) {
    if (d.fx) { _c.set(e.pos.x + Math.sin(e.yaw) * 1.2, e.pos.y + 0.6, e.pos.z + Math.cos(e.yaw) * 1.2); burst(d.fx, _c, { count: 8 }); }
    if (!playerOk() || !inArc(e, d.reach, d.arc)) return;
    hurtPlayer(e, d.mult, d);
  }
  function startAttack(e, d) {
    const S = d.dur * 0.5;
    anim(e, d.action, d.dur);
    attackGap = 0.3;
    if (d.kind === 'melee') {
      begin(e, d, [[S, () => strikeMelee(e, d)]], d.dur, (a) => {
        if (d.lunge && a.t > S * 0.55 && a.t < S) { const l = toPlayer(e); const k = l > e.radius + PLAYER_R + 0.5 ? d.lunge : 0; e.mv.set(Math.sin(e.yaw) * k, 0, Math.cos(e.yaw) * k); } else if (a.t >= S) e.mv.multiplyScalar(0.8);
      });
    } else if (d.kind === 'leap') {
      const a = begin(e, d, [
        [d.dur * 0.2, (at) => {
          const l = toPlayer(e), T = d.dur * 0.36; let dist = clamp(l - e.radius - 0.5, 0, d.max);
          e.yaw = Math.atan2(_dir.x, _dir.z); const nx = _dir.x, nz = _dir.z;
          while (dist > 0.5 && !pathSafe(e, nx, nz, dist + 0.6)) dist -= 1;
          at.turn = false; if (dist <= 0.5) return;
          at.data.air = true; at.data.T = T; e.mv.set(nx * dist / T, 0, nz * dist / T); e.vel.y = GRAVITY * T * 0.5; e.onGround = false;
        }],
        [S, () => strikeMelee(e, d)],
      ], d.dur, (at, dt) => { if (at.data.air) { if (at.t > S && (e.onGround || at.t > d.dur * 0.85)) { at.data.air = false; e.mv.multiplyScalar(0.12); } } else if (at.t > d.dur * 0.2) stop(e, dt, 10); });
      a.data.air = false;
    } else if (d.kind === 'shoot') {
      begin(e, d, [[S, () => {
        if (!playerOk()) return;
        muzzleOf(e, _p); const from = _p.clone(); const v = aim(from, d.speed, d.gravity, 0.75, _b).clone();
        for (let i = 0; i < d.count; i++) {
          const o = (i - (d.count - 1) / 2) * d.spread, c = Math.cos(o), s = Math.sin(o);
          spawnProjectile(e, d.proj, from, _b.set(v.x * c + v.z * s, v.y, -v.x * s + v.z * c), d);
        }
        sound(d.proj, e.pos);
      }]], d.dur);
    } else if (d.kind === 'slam') {
      const a = begin(e, d, [], d.dur); a.turn = false;
      const l = toPlayer(e); e.yaw = Math.atan2(_dir.x, _dir.z); const k = Math.min(d.ahead, Math.max(l, e.radius + 0.4));
      zone(e, { pos: _p.set(e.pos.x + _dir.x * k, e.pos.y, e.pos.z + _dir.z * k), radius: d.radius, delay: S, mult: d.mult, knockback: d.knockback, atk: a, big: true, shake: 0.2, fx: d.fx || 'stone', color: d.color ?? 0xff7a30 });
    } else if (d.kind === 'charge') startCharge(e, d, e.radius + 0.35);
  }
  /** Wind-up with a line telegraph, then a rush that ends at walls, ledges, range or on contact. */
  function startCharge(e, d, half) {
    const S = d.dur * 0.5; toPlayer(e); const yaw = Math.atan2(_dir.x, _dir.z), nx = _dir.x, nz = _dir.z;
    let len = d.length || d.max + 2; while (len > 1 && !pathSafe(e, nx, nz, len)) len -= 1;
    e.yaw = yaw;
    const T = S + len / d.speed;
    const a = begin(e, d, [[S, (at) => { at.data.rush = true; sound('charge', e.pos); }]], T + 0.45, (at, dt) => {
      if (!at.data.rush) { stop(e, dt); return; }
      if (at.t > T || at.data.end) { at.data.rush = false; at.data.end = true; stop(e, dt); return; }
      if (!pathSafe(e, nx, nz, e.radius + 0.4 + d.speed * dt) || (e.hitWall && at.t > S + 0.1)) { at.data.end = true; at.data.crash = true; e.mv.set(0, 0, 0); if (d.onCrash) d.onCrash(e, at); return; }
      e.mv.set(nx * d.speed, 0, nz * d.speed);
      if (d.trail && (at.data.tr = (at.data.tr || 0) - dt) <= 0) { at.data.tr = 0.12; d.trail(e); }
      if (!at.hit && playerOk()) {
        const l = toPlayer(e);
        if (l < half + PLAYER_R + 0.5 && _dir.x * nx + _dir.z * nz > -0.2 && Math.abs(G.player.pos.y - e.pos.y) < Math.max(2, e.height * 0.7)) { at.hit = true; const r = hurtPlayer(e, d.mult, d); if (r === 'parried' || !e.isBoss) at.data.end = true; }
      }
    });
    a.turn = false;
    a.tele = telegraph({ pos: new V3(e.pos.x, groundY(e.pos.x, e.pos.z, e.pos.y + 0.5) + 0.05, e.pos.z), radius: half, duration: S, color: d.color ?? e.def.tele ?? 0xff5a30, shape: 'line', yaw, angle: 0.5, length: len + 1 });
    return a;
  }
  function runAttack(e, dt) {
    const a = e.atk; if (!a) { setState(e, e.isBoss ? 'fight' : 'chase'); return; }
    a.t += dt;
    if (a.turn && a.t < (a.def.dur || 1) * 0.36 && playerOk()) facePlayer(e, dt, e.isBoss ? 5 : 10);
    if (!a.tick) stop(e, dt); else a.tick(a, dt);
    while (e.atk === a && a.i < a.cues.length && a.t >= a.cues[a.i][0]) a.cues[a.i++][1](a);
    if (e.atk !== a) return; // interrupted by a parry, death or reset
    if (a.t >= a.dur) finishAttack(e);
  }
  function finishAttack(e) {
    const a = e.atk; e.atk = null; e.mv.multiplyScalar(0.3); if (e.isBoss) e.flying = false;
    setState(e, 'recover', a.def.recover ?? (e.isBoss ? 1.2 : rnd(0.35, 0.6)));
    e.cool = rnd(e.def.cool ? e.def.cool[0] : 0, e.def.cool ? e.def.cool[1] : 0);
  }
  const pool = [];
  function pickAttack(e, d) {
    pool.length = 0; let sum = 0;
    for (const a of e.def.attacks) if (d >= a.min && d <= a.max + e.radius + 2 && !(e.cds[a.name] > time)) { const w = a.w * (e.last === a.name ? 0.5 : 1); pool.push(a, w); sum += w; }
    let r = rand() * sum; for (let i = 0; i < pool.length; i += 2) { r -= pool[i + 1]; if (r <= 0) return pool[i]; }
    return null;
  }
  function tryAttack(e, d, dy) {
    if (e.cool > 0 || attackGap > 0) return false;
    if (!e.plan || time > e.planT || d < e.plan.min) { e.plan = pickAttack(e, d); e.planT = time + 1.6; } // commit to one attack, then close in for it
    const a = e.plan; if (!a || d > a.max + e.radius) return false;
    if (!a.ranged && (Math.abs(dy) > 1.7 + (e.def.hover || 0) || !e.los)) return false;
    if (a.ranged && !e.los) return false;
    if ((a.kind === 'leap' || a.kind === 'charge')) { toPlayer(e); if (!pathSafe(e, _dir.x, _dir.z, Math.max(1, d - 1))) return false; }
    if (!takeToken(e, a.ranged)) return false;
    e.plan = null; startAttack(e, a); return true;
  }

  // ───────────────────────────── regular AI ─────────────────────────────
  function alert(e) {
    if (!e.alive || e.isBoss || !(e.state === 'idle' || e.state === 'return')) return;
    setState(e, 'notice', rnd(0.45, 0.7)); anim(e, 'roar', 0.8); sound('alert', e.pos, { volume: 0.6 }); e.blocked = 0;
  }
  function think(e, dt) {
    const p = G.player.pos, alive = playerOk(), dx = p.x - e.pos.x, dz = p.z - e.pos.z, d = Math.hypot(dx, dz), dy = p.y - e.pos.y, def = e.def;
    e.t += dt; if (e.cool > 0) e.cool -= dt; if (e.blinkCd > 0) e.blinkCd -= dt;
    if ((e.losT -= dt) <= 0) { e.losT = 0.22; e.los = d < def.sight * 2 && G.physics.lineOfSight(_a.set(e.pos.x, e.pos.y + e.height * 0.8, e.pos.z), _b.set(p.x, p.y + 1.4, p.z)); }
    const homeD = Math.hypot(e.pos.x - e.home.x, e.pos.z - e.home.z);
    const engaged = e.state === 'chase' || e.state === 'circle' || e.state === 'recover' || e.state === 'notice';
    if (engaged && (!alive || (!e.summoned && homeD > def.leash) || d > def.sight * 2 || e.blocked > 6)) { releaseToken(e); setState(e, 'return'); e.blocked = 0; }
    switch (e.state) {
      case 'spawning': stop(e, dt); if (alive) facePlayer(e, dt); if (e.t > e.stateDur) setState(e, 'chase'); break;
      case 'idle': {
        if (alive && d < def.sight && Math.abs(dy) < 9 && e.los) {
          const front = Math.abs(wrapAngle(Math.atan2(dx, dz) - e.yaw)) < 1.25;
          if (front || d < def.sight * 0.5) { alert(e); for (const o of list) if (o !== e && !o.isBoss && o.state === 'idle' && o.pos.distanceToSquared(e.pos) < 100) alert(o); break; }
        }
        const wx = e.wander.x - e.pos.x, wz = e.wander.z - e.pos.z, wl = Math.hypot(wx, wz);
        if (wl > 0.5 && e.wanderT > -6 && steer(e, wx, wz, def.walk, dt)) { face(e, Math.atan2(e.mv.x, e.mv.z), dt, 5); e.wanderT -= dt; if (e.wanderT <= -6) e.wander.copy(e.pos); } else {
          stop(e, dt); if (wl > 0.5) e.wander.copy(e.pos);
          if (e.wanderT < 0) e.wanderT = rnd(1.5, 5);
          if ((e.wanderT -= dt) <= 0) { e.wanderT = 0; const a = rnd(0, 6.283), r = Math.sqrt(rand()) * (e.patrol || 0); if (r > 0.7) e.wander.set(e.home.x + Math.sin(a) * r, e.home.y, e.home.z + Math.cos(a) * r); else e.wanderT = rnd(1.5, 5); }
        }
        break;
      }
      case 'notice': stop(e, dt); facePlayer(e, dt); if (e.t > e.stateDur) setState(e, 'chase'); break;
      case 'chase': {
        if (tryAttack(e, d, dy)) break;
        const keep = def.keep;
        if (keep) {
          if (def.blink && d < 4.5 && e.blinkCd <= 0 && blink(e)) break;
          if (d < keep[0] && steer(e, -dx, -dz, def.run * 0.8, dt)) { facePlayer(e, dt); break; }
          if (d <= keep[1] && e.los) { setState(e, 'circle', rnd(1.2, 2.6)); break; }
        } else if (d < def.circle && (e.cool > 0 || tokensUsed('melee') >= MAX_MELEE)) { setState(e, 'circle', rnd(0.8, 2)); e.side = rand() < 0.5 ? -1 : 1; break; }
        if (!keep && d < e.radius + PLAYER_R + 0.45) { stop(e, dt); facePlayer(e, dt); break; }
        const moving = steer(e, dx, dz, def.run, dt);
        if (moving && e.detour === 0) facePlayer(e, dt); else if (moving) face(e, Math.atan2(e.mv.x, e.mv.z), dt, 7); else facePlayer(e, dt);
        break;
      }
      case 'circle': {
        if (tryAttack(e, d, dy)) break;
        const R = def.keep ? (def.keep[0] + def.keep[1]) / 2 : def.circle, k = clamp((d - R) / 2, -1, 1), l = d || 1;
        const tx = dx / l * k + -dz / l * e.side, tz = dz / l * k + dx / l * e.side;
        if (def.blink && d < 4 && e.blinkCd <= 0 && blink(e)) break;
        if (!steer(e, tx, tz, def.run * (def.circleSpeed || 0.42), dt)) e.side = -e.side;
        facePlayer(e, dt);
        if (e.t > e.stateDur || d > R + (def.keep ? 8 : 3.5) || (def.keep && !e.los)) { if (rand() < 0.4) e.side = -e.side; setState(e, 'chase'); }
        break;
      }
      case 'attack': runAttack(e, dt); break;
      case 'recover': stop(e, dt); if (e.t > 0.2) facePlayer(e, dt, 5); if (e.t > e.stateDur) { releaseToken(e); setState(e, 'chase'); } break;
      case 'stagger': stop(e, dt); if (e.t > e.stateDur) { e.vulnerable = 1; e.poise = e.maxPoise; e.guardUp = !!def.shield; e.cool = Math.max(e.cool, 0.25); setState(e, 'chase'); } break;
      case 'return': {
        const hx = e.home.x - e.pos.x, hz = e.home.z - e.pos.z, hl = Math.hypot(hx, hz);
        e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.2 * dt);
        if (hl < 1) { setState(e, 'idle'); e.wander.copy(e.home); e.hp = e.maxHp; break; }
        if (alive && d < 7 && homeD < def.leash * 0.6 && e.los && e.t > 1.5) { setState(e, 'chase'); e.blocked = 0; break; }
        steer(e, hx, hz, def.run * 0.85, dt); if (Math.hypot(e.mv.x, e.mv.z) > 0.3) face(e, Math.atan2(e.mv.x, e.mv.z), dt, 7);
        if (e.t > 9 && (d > 22 || !e.los)) hardReset(e); else if (e.t > 25) { burst('dust', e.pos, { count: 12 }); hardReset(e); }
        break;
      }
    }
  }
  function blink(e) {
    const p = G.player.pos;
    for (let k = 0; k < 8; k++) {
      const a = Math.atan2(e.pos.x - p.x, e.pos.z - p.z) + rnd(-1.4, 1.4), r = rnd(6, 9), x = e.pos.x + Math.sin(a) * r, z = e.pos.z + Math.cos(a) * r, y = groundY(x, z, e.pos.y + 1.2);
      if (!inBounds(e, x, z, 1) || Math.abs(y - e.pos.y) > 1.5 || hazardAt(x, y + 0.05, z) || Math.hypot(x - e.home.x, z - e.home.z) > e.def.leash * 0.8) continue;
      _a.set(e.pos.x, e.pos.y + 1, e.pos.z); _b.set(x, y + 1, z); if (!G.physics.lineOfSight(_a, _b)) continue;
      burst('magic', _a.clone(), { color: e.def.color, count: 20 }); e.pos.set(x, y, z); e.px = x; e.pz = z; e.vel.set(0, 0, 0); e.mv.set(0, 0, 0); burst('magic', _b.clone(), { color: e.def.color, count: 20 });
      sound('blink', e.pos); e.blinkCd = 7; e.cool = Math.min(e.cool, 0.4); return true;
    }
    e.blinkCd = 1; return false;
  }

  // ───────────────────────────── bosses ─────────────────────────────
  const fwd = (e, k, out) => out.set(e.pos.x + Math.sin(e.yaw) * k, e.pos.y, e.pos.z + Math.cos(e.yaw) * k);
  const inArena = (e, v, pad = 1) => { const a = level.boss.arena, dx = v.x - a.center.x, dz = v.z - a.center.z, d = Math.hypot(dx, dz), m = a.radius - pad; if (d > m) { v.x = a.center.x + dx / d * m; v.z = a.center.z + dz / d * m; } return v; };
  function turnNow(e) { toPlayer(e); e.yaw = Math.atan2(_dir.x, _dir.z); }
  function fan(e, kind, n, spread, speed, mult, o = {}) {
    if (!playerOk()) return;
    muzzleOf(e, _p); const from = _p.clone(), v = aim(from, speed, o.gravity || 0, o.lead ?? 0.5, _b).clone();
    for (let i = 0; i < n; i++) { const a = n > 1 ? (i / (n - 1) - 0.5) * spread : 0, c = Math.cos(a), s = Math.sin(a); spawnProjectile(e, kind, from, _b.set(v.x * c + v.z * s, v.y, -v.x * s + v.z * c), { mult, knockback: 4, scale: 1.6, radius: 0.3, ...o }); }
    sound(kind, e.pos);
  }
  /** Throws a boulder on an arc that lands on a telegraphed circle. */
  function lob(e, kind, target, T, radius, mult, atk) {
    muzzleOf(e, _p); const from = _p.clone(), y = groundY(target.x, target.z, e.pos.y + 1.5);
    const g = 16, v = new V3((target.x - from.x) / T, (y - from.y + 0.5 * g * T * T) / T, (target.z - from.z) / T);
    const p = spawnProjectile(e, kind, from, v, { mult: 0, gravity: g, scale: 2.2, radius: 0.35, life: T + 0.05 }); p.passed = true;
    zone(e, { pos: target, radius, delay: T, mult, remote: true, big: true, shake: 0.15, atk: null, knockback: 6 });
  }
  function rain(e, n, gap, delay, radius, mult, o = {}) {
    const cues = [];
    for (let i = 0; i < n; i++) cues.push([(o.from ?? 0.5) + i * gap, () => {
      if (!playerOk()) return; const p = G.player.pos, v = G.player.vel; const near = i % 2 === 0;
      _p.set(p.x + (near ? (v ? v.x : 0) * delay * 0.45 : rnd(-6, 6)), p.y, p.z + (near ? (v ? v.z : 0) * delay * 0.45 : rnd(-6, 6))); inArena(e, _p); _p.y = e.pos.y;
      zone(e, { pos: _p, radius, delay, mult, remote: true, big: true, shake: 0.08, knockback: 4, heavy: false, ...o.zone });
    }]);
    return cues;
  }
  function summon(e, n) {
    let live = 0; for (const o of list) if (o.summoned && o.alive) live++;
    for (let i = 0; i < n && live < 3; i++) for (let k = 0; k < 10; k++) {
      const a = rnd(0, 6.283), r = rnd(4, 7); _p.set(e.pos.x + Math.sin(a) * r, e.pos.y, e.pos.z + Math.cos(a) * r); inArena(e, _p, 2);
      const y = groundY(_p.x, _p.z, e.pos.y + 1); if (Math.abs(y - e.pos.y) > 1.2 || hazardAt(_p.x, y + 0.05, _p.z)) continue;
      _p.y = y; const m = makeEnemy(e.def.adds, _p, Math.max(1, e.level - 1), { summoned: true, patrol: 3 });
      if (m) { m.maxHp = m.hp = Math.round(m.maxHp * 0.7); m.xp = Math.round(m.xp * 0.4); m.gold = 0; m.state = 'spawning'; m.stateDur = 1.1; m.cool = 1.2; anim(m, 'spawn', 1.0); burst(e.def.fx === 'fire' ? 'fire' : 'magic', m.pos, { color: e.def.color, count: 18 }); live++; }
      break;
    }
  }
  const liveAdds = () => { let n = 0; for (const o of list) if (o.summoned && o.alive) n++; return n; };
  // helpers that build one pattern
  const P = {
    slam: (name, dur, ahead, radius, mult, o = {}) => ({ name, min: 0, max: ahead + radius * 0.8, dur, recover: 1.3, w: 3, ...o, run(e, def) {
      turnNow(e); anim(e, o.action || 'slam', dur); const a = begin(e, def, [], dur + 0.1); a.turn = false;
      const target = fwd(e, ahead, new V3());
      zone(e, { pos: target, radius, delay: dur / 2, mult, atk: a, big: true, shake: 0.4, onStrike: (z) => o.after && o.after(e, z) });
    } }),
    sweep: (name, dur, reach, arc, mult, o = {}) => ({ name, min: 0, max: reach * 0.9, dur, recover: 1.0, w: 3, ...o, run(e, def) {
      turnNow(e); anim(e, o.action || 'attack1', dur); const a = begin(e, def, [], dur + 0.05); a.turn = false;
      zone(e, { pos: e.pos, shape: 'cone', radius: reach, angle: arc * DEG, yaw: e.yaw, delay: dur / 2, mult, atk: a, knockback: 8, shake: 0.15, sound: 'swing', onStrike: (z) => o.after && o.after(e, z) });
    } }),
    rings: (name, n, gap, o = {}) => ({ name, min: 0, max: 18, dur: 1.4, recover: 1.2, w: 2, cd: 9, ...o, run(e, def) {
      const cues = []; for (let i = 0; i < n + (e.phase > 2 ? 1 : 0); i++) { const t = i * gap; cues.push([t, () => { anim(e, 'slam', 1.4); telegraph({ pos: e.pos.clone().setY(e.pos.y + 0.05), radius: 2.6, duration: 0.7, color: e.def.tele, shape: 'circle', yaw: 0, angle: 6.28, length: 2.6 }); }], [t + 0.7, () => { shake(0.35, 0.3); burst('slam', e.pos, { count: 24, scale: 1.8, color: e.def.color }); sound('slam', e.pos); wave(e, e.pos, { speed: o.speed ?? 9, max: level.boss.arena.radius * 1.3, mult: 0.8 }); }]); }
      cues.sort((x, y) => x[0] - y[0]); begin(e, def, cues, cues[cues.length - 1][0] + 0.7);
    } }),
    leap: (name, o = {}) => ({ name, min: 3.5, max: 22, dur: 1.9, recover: 1.6, w: 3, cd: 7, ...o, run(e, def) {
      anim(e, 'slam', 2.2); const T = 0.75, S = 1.1; const target = new V3();
      const a = begin(e, def, [[S - T, (at) => {
        const p = G.player.pos, v = G.player.vel; target.set(p.x + (v ? v.x : 0) * 0.35, e.pos.y, p.z + (v ? v.z : 0) * 0.35); inArena(e, target, e.radius + 0.4);
        target.y = groundY(target.x, target.z, e.pos.y + 1.5); if (hazardAt(target.x, target.y + 0.05, target.z)) target.copy(e.home);
        e.yaw = Math.atan2(target.x - e.pos.x, target.z - e.pos.z); at.turn = false; at.data.air = true; at.data.fly = false;
        e.mv.set((target.x - e.pos.x) / T, 0, (target.z - e.pos.z) / T); e.vel.y = GRAVITY * T * 0.5 + (target.y - e.pos.y) / T; e.onGround = false;
        zone(e, { pos: target, radius: o.radius ?? 3.6, delay: T, mult: 1.35, atk: at, big: true, shake: 0.5, onStrike: () => { at.data.air = false; e.mv.set(0, 0, 0); if (e.phase > 1) wave(e, target, { speed: 9, max: 14, mult: 0.7 }); } });
      }]], 2.2, (at, dt) => { if (!at.data.air) stop(e, dt); });
      a.turn = true;
    } }),
    charge: (name, o = {}) => ({ name, kind: 'charge', min: 3.5, max: 20, dur: 1.9, speed: 13, mult: 1.3, knockback: 12, heavy: true, recover: 1.4, w: 3, cd: 8, ...o, run(e, def) { anim(e, 'charge', 1.9); def.length = level.boss.arena.radius * 1.6; startCharge(e, def, e.radius * 0.9 + 0.3); } }),
    summon: (name, n, o = {}) => ({ name, min: 0, max: 40, dur: 1.8, recover: 0.9, w: 3, cd: 24, phase: 2, when: () => liveAdds() === 0, ...o, run(e, def) { anim(e, 'roar', 1.8); begin(e, def, [[0.9, () => { shake(0.2, 0.4); sound('roar', e.pos); summon(e, n + (e.phase > 2 ? 1 : 0)); }]], 1.8); } }),
  };
  const PATTERNS = {
    mossking: [
      P.slam('fistfall', 2.0, 3.0, 3.4, 1.3, { after: (e, z) => { if (e.phase > 1) wave(e, z.pos, { max: 14, mult: 0.7 }); } }),
      P.sweep('rootsweep', 1.8, 6.0, 165, 1.05),
      { name: 'boulders', min: 2.5, max: 40, dur: 1.8, recover: 1.0, w: 3, cd: 4, run(e, def) {
        const n = e.phase, gap = 0.55, cues = [];
        for (let i = 0; i < n; i++) { cues.push([i * gap + (i ? 0.45 : 0), () => anim(e, 'cast', i ? 1.0 : 1.9)], [0.95 + i * (gap + 0.45), () => { if (!playerOk()) return; const p = G.player.pos, v = G.player.vel; _c.set(p.x + (v ? v.x : 0) * 0.5, e.pos.y, p.z + (v ? v.z : 0) * 0.5); lob(e, 'rock', inArena(e, _c).clone(), 1.0, 2.6, 1.1); }]); }
        cues.sort((x, y) => x[0] - y[0]); begin(e, def, cues, 1.4 + n * 0.7).turn = true;
      } },
      P.charge('stampede', { onCrash: (e, at) => { shake(0.5, 0.4); burst('stone', e.pos, { count: 30, scale: 2 }); at.def = { ...at.def, recover: 2.6 }; anim(e, 'stagger', 2.4); at.dur = at.t + 0.1; } }),
      P.rings('quake', 2, 1.15),
      { name: 'eruption', min: 1, max: 40, dur: 1.6, recover: 1.0, w: 2, cd: 9, phase: 2, run(e, def) { anim(e, 'slam', 1.4); begin(e, def, rain(e, 4 + e.phase * 2, 0.33, 0.95, 1.9, 0.8, { from: 0.7 }), 1.6 + (4 + e.phase * 2) * 0.33); } },
      P.summon('callraiders', 2),
    ],
    jotunn: [
      P.sweep('axecleave', 1.7, 6.6, 150, 1.05, { after: (e) => { if (e.phase > 1 && e.atk) { const a = e.atk; a.dur += 1.25; anim(e, 'attack2', 1.3); turnNow(e); zone(e, { pos: e.pos, shape: 'cone', radius: 6.6, angle: 150 * DEG, yaw: e.yaw, delay: 0.65, mult: 0.95, atk: a, knockback: 8, sound: 'swing' }); } } }),
      { name: 'fissure', min: 1.5, max: 22, dur: 2.0, recover: 1.4, w: 3, cd: 4, run(e, def) {
        turnNow(e); anim(e, 'slam', 2.0); const a = begin(e, def, [], 2.1); a.turn = false; const n = e.phase > 1 ? 3 : 1, L = level.boss.arena.radius * 1.4;
        for (let i = 0; i < n; i++) zone(e, { pos: e.pos, shape: 'line', radius: 1.2, length: L, yaw: e.yaw + (i - (n - 1) / 2) * 0.42, delay: 1.0, mult: 1.25, atk: a, knockback: 7, shake: i ? 0 : 0.4, remote: true, sound: i ? null : 'slam' });
      } },
      { name: 'icicles', min: 2.5, max: 40, dur: 1.6, recover: 1.0, w: 3, cd: 4, run(e, def) { const n = e.phase > 1 ? 3 : 2, cues = []; for (let i = 0; i < n; i++) cues.push([i * 1.0, () => anim(e, 'cast', 1.4)], [i * 1.0 + 0.7, () => fan(e, 'iceshard', 5 + (i % 2) * 2 - (i % 2), 0.9, 17, 0.7)]); cues.sort((x, y) => x[0] - y[0]); const a = begin(e, def, cues, n + 0.6, (at, dt) => { stop(e, dt); if (playerOk()) facePlayer(e, dt, 4); }); a.turn = false; } },
      P.leap('avalanche'),
      { name: 'icefall', min: 0, max: 40, dur: 1.8, recover: 1.0, w: 2, cd: 11, phase: 2, run(e, def) { anim(e, 'roar', 1.8); begin(e, def, rain(e, 6 + e.phase * 2, 0.3, 1.05, 2.0, 0.8, { from: 0.8 }), 1.7 + (6 + e.phase * 2) * 0.3); } },
      { name: 'frostbreath', min: 2, max: 9, dur: 4.2, recover: 1.5, w: 2, cd: 11, run(e, def) {
        turnNow(e); anim(e, 'cast', 2.0); const a = begin(e, def, [], 4.0, (at, dt) => {
          stop(e, dt); if (at.t < 1) return; if (at.t > 3.4) return;
          if (playerOk()) { const w = wrapAngle(Math.atan2(G.player.pos.x - e.pos.x, G.player.pos.z - e.pos.z) - e.yaw); e.yaw = wrapAngle(e.yaw + clamp(w, -0.85 * dt, 0.85 * dt)); }
          if ((at.data.fx = (at.data.fx || 0) - dt) <= 0) { at.data.fx = 0.07; const k = rnd(2, 9), o = rnd(-0.3, 0.3); _c.set(e.pos.x + Math.sin(e.yaw + o) * k, e.pos.y + lerp(e.height * 0.6, 0.6, k / 9), e.pos.z + Math.cos(e.yaw + o) * k); burst('ice', _c, { count: 5, dir: _dir.set(Math.sin(e.yaw), 0, Math.cos(e.yaw)).clone() }); }
          if ((at.data.hit = (at.data.hit ?? 0) - dt) <= 0 && playerOk() && inArc(e, 9.5, 48 * DEG)) { at.data.hit = 0.45; hurtPlayer(e, 0.32, { knockback: 1.5, remote: true }); }
        }); a.turn = false;
        a.tele = telegraph({ pos: e.pos.clone().setY(e.pos.y + 0.05), radius: 9.5, duration: 1.0, color: e.def.tele, shape: 'cone', yaw: e.yaw, angle: 48 * DEG, length: 9.5 });
      } },
      P.rings('permafrost', 2, 1.2, { phase: 2 }),
      P.summon('howl', 2, { phase: 2 }),
    ],
    warlord: [
      { name: 'combo', min: 0, max: 5.5, dur: 1.3, recover: 1.4, w: 4, run(e, def) {
        turnNow(e); const n = e.phase > 1 ? 3 : 2, a = begin(e, def, [], n * 0.95 + 0.4, (at, dt) => { const k = (at.t % 0.95); const l = playerOk() ? toPlayer(e) : 0; if (k > 0.3 && k < 0.55 && at.t < n * 0.95 && l > e.radius + 1.5) e.mv.set(Math.sin(e.yaw) * 6, 0, Math.cos(e.yaw) * 6); else stop(e, dt); }); a.turn = false;
        const hit = (i) => { if (i) turnNow(e); anim(e, i % 2 ? 'attack2' : 'attack1', 1.2); zone(e, { pos: fwd(e, 1, _p), shape: 'cone', radius: 5.4, angle: (i === 2 ? 220 : 130) * DEG, yaw: e.yaw, delay: 0.6, mult: i === 2 ? 1.25 : 0.85, atk: a, knockback: i === 2 ? 9 : 4, sound: 'swing' }); };
        hit(0); for (let i = 1; i < n; i++) a.cues.push([i * 0.95, () => hit(i)]);
      } },
      { name: 'hellfire', min: 2.5, max: 40, dur: 1.5, recover: 0.9, w: 3, cd: 4, run(e, def) { const n = 1 + e.phase, cues = []; for (let i = 0; i < n; i++) cues.push([i * 0.85, () => anim(e, 'cast', 1.3)], [i * 0.85 + 0.65, () => fan(e, 'fireball', 3 + (i % 2) * 2, 0.7, 16, 0.7, { splash: 1.6 })]); cues.sort((x, y) => x[0] - y[0]); const a = begin(e, def, cues, n * 0.85 + 0.7, (at, dt) => { stop(e, dt); if (playerOk()) facePlayer(e, dt, 5); }); a.turn = false; } },
      P.charge('infernaldash', { speed: 17, cd: 6, mult: 1.2, trail: (e) => zone(e, { pos: e.pos, radius: 1.3, delay: 0.75, mult: 0.5, remote: true, heavy: false, knockback: 3, sound: null }) }),
      { name: 'skyfall', min: 0, max: 40, dur: 6, recover: 2.0, w: 6, cd: 15, phase: 2, run(e, def) { flight(e, def, e.phase > 2 ? 3 : 2); } },
      P.rings('emberrings', 2, 1.0, { speed: 10 }),
      { name: 'meteors', min: 0, max: 40, dur: 1.8, recover: 1.0, w: 2, cd: 11, phase: 2, run(e, def) { anim(e, 'roar', 1.8); begin(e, def, rain(e, 7 + e.phase * 2, 0.28, 1.0, 2.1, 0.85, { from: 0.8 }), 1.7 + (7 + e.phase * 2) * 0.28); } },
      P.slam('cataclysm', 2.2, 0, 6.2, 1.4, { max: 6, cd: 8, w: 2, recover: 1.7, after: (e) => { if (e.phase > 2) wave(e, e.pos, { start: 6, max: 18, mult: 0.7 }); } }),
      P.summon('legion', 2, { phase: 2, cd: 26 }),
    ],
  };
  /** Take off, hang above the player, dive onto a telegraphed circle; repeated n times. */
  function flight(e, def, n) {
    anim(e, 'roar', 1.4); sound('roar', e.pos, { volume: 0.5 });
    const target = new V3(); const a = begin(e, def, [], 1e9, (at, dt) => {
      const D = at.data; D.t += dt;
      const go = (x, y, z, k) => { e.mv.set(clamp((x - e.pos.x) * k, -16, 16), 0, clamp((z - e.pos.z) * k, -16, 16)); e.vel.y = clamp((y - e.pos.y) * k, -30, 14); };
      if (D.s === 'up') {
        const p = playerOk() ? G.player.pos : e.pos; go(lerp(e.pos.x, p.x, 0.4), D.y0 + 8, lerp(e.pos.z, p.z, 0.4), 2.6); if (playerOk()) facePlayer(e, dt, 5);
        if (D.t > (D.n === 0 ? 1.5 : 1.1)) { D.s = 'aim'; D.t = 0; target.set(p.x, D.y0, p.z); inArena(e, target, e.radius + 0.4); target.y = groundY(target.x, target.z, D.y0 + 1.5); if (hazardAt(target.x, target.y + 0.05, target.z)) target.copy(e.home); D.from = null; anim(e, 'slam', 2.0);
          zone(e, { pos: target, radius: 3.5, delay: 1.0, mult: 1.4, atk: at, big: true, shake: 0.5, knockback: 10, onStrike: () => { e.pos.copy(target); e.mv.set(0, 0, 0); e.vel.set(0, 0, 0); wave(e, target, { speed: 10, max: 15, mult: 0.7 }); D.s = 'land'; D.t = 0; D.n++; if (D.n >= n) { e.flying = false; D.fly = D.air = false; at.dur = at.t + 0.5; } } }); }
      } else if (D.s === 'aim') {
        if (D.t < 0.7) { e.mv.multiplyScalar(0.85); e.vel.y = Math.sin(D.t * 9) * 0.4; } else { const left = Math.max(1.0 - D.t, dt); e.mv.set((target.x - e.pos.x) / left, 0, (target.z - e.pos.z) / left); e.vel.y = (target.y + 0.1 - e.pos.y) / left; e.yaw = Math.atan2(target.x - e.pos.x, target.z - e.pos.z) || e.yaw; }
      } else { stop(e, dt); if (D.n < n && D.t > 0.55) { D.s = 'up'; D.t = 0; } }
    });
    a.turn = false; Object.assign(a.data, { fly: true, air: true, s: 'up', t: 0, n: 0, y0: e.pos.y }); e.flying = true; e.vel.y = 6; burst('dust', e.pos, { count: 24, scale: 2 });
  }

  function startBoss(e) {
    if (e.active || !e.alive) return;
    e.active = true; e.away = 0; setState(e, 'intro', 2.4); turnNow(e);
    emit('boss:start', { boss: e });
    if (G.state !== 'cutscene') { anim(e, 'roar', 2.4); sound('roar', e.pos); shake(0.4, 1.2); } // the cutscene roars at its own moment
  }
  function thinkBoss(e, dt) {
    const p = G.player.pos, alive = playerOk(), arena = level.boss.arena;
    e.t += dt;
    if (e.state === 'dormant') {
      stop(e, dt); const t = level.boss.trigger;
      if (alive && !G.player.climbing && G.player.body?.onGround !== false && t && Math.hypot(p.x - t.center.x, p.z - t.center.z) < t.radius && Math.abs(p.y - t.center.y) < 8) startBoss(e);
      return;
    }
    const d = toPlayer(e);
    // the player ran away: give up and reset
    e.away = Math.hypot(p.x - arena.center.x, p.z - arena.center.z) > arena.radius * 1.4 + 4 || Math.abs(p.y - e.home.y) > 14 ? e.away + dt : 0;
    if (e.away > 7) { resetBoss(); return; }
    if (e.pendingPhase && !(e.atk && e.atk.data.air)) {
      e.pendingPhase = false; e.phase++; cancelAttack(e); e.vulnerable = 1; setState(e, 'phase', 1.9); anim(e, 'roar', 1.9); sound('roar', e.pos); shake(0.5, 0.9);
      burst('nova', _c.set(e.pos.x, e.pos.y + 1, e.pos.z), { color: e.def.color, scale: 2 }); emit('boss:phase', { boss: e, phase: e.phase });
      checkPhase(e); return;
    }
    switch (e.state) {
      case 'intro': stop(e, dt); if (alive) facePlayer(e, dt, 4); if (e.t > e.stateDur) { setState(e, 'fight'); e.rest = 0.4; } break;
      case 'phase': stop(e, dt); if (alive) facePlayer(e, dt, 4); if (e.t > e.stateDur) { setState(e, 'fight'); e.rest = 0.3; e.last = null; } break;
      case 'stagger': stop(e, dt); if (e.t > e.stateDur) { e.vulnerable = 1; e.poise = e.maxPoise; setState(e, 'fight'); e.rest = 0.3; } break;
      case 'attack': runAttack(e, dt); break;
      case 'recover': stop(e, dt); if (e.t > e.stateDur * (1.27 - 0.12 * e.phase)) { setState(e, 'fight'); e.rest = rnd(0.1, 0.5); e.wait = 0; } break;
      default: { // fight: close in and pick the next pattern
        if (!alive) { stop(e, dt); break; }
        e.rest -= dt; e.wait += dt; facePlayer(e, dt, 5);
        if (d > e.radius + 1.8) steer(e, _dir.x, _dir.z, d > 9 ? e.def.run : e.def.walk, dt); else stop(e, dt);
        if (e.rest <= 0) { const a = pickPattern(e, toPlayer(e)); if (a) { e.mv.set(0, 0, 0); a.run(e, a); } }
      }
    }
  }
  function pickPattern(e, d) {
    pool.length = 0; let sum = 0;
    for (const a of PATTERNS[e.type]) {
      if ((a.phase || 1) > e.phase || a.name === e.last || e.cds[a.name] > time || d < a.min || d > a.max + e.radius * 0.5 || (a.when && !a.when())) continue;
      const w = a.w * (e.cds[a.name] ? 1 : 1.8); pool.push(a, w); sum += w; // favour what has not been seen yet
    }
    let r = rand() * sum; for (let i = 0; i < pool.length; i += 2) { r -= pool[i + 1]; if (r <= 0) return pool[i]; }
    return null;
  }
  function checkPhase(e) { const th = e.def.thresholds; if (e.alive && e.phase <= th.length && e.hp / e.maxHp <= th[e.phase - 1]) e.pendingPhase = true; }

  // ───────────────────────────── taking damage ─────────────────────────────
  function stagger(e, dur) { cancelAttack(e); releaseToken(e); setState(e, 'stagger', dur); anim(e, 'stagger', dur); e.guardUp = false; e.mv.set(0, 0, 0); }
  function breakPoise(e) {
    if (e.atk && e.atk.data.air) { e.poise = e.maxPoise * 0.3; return; }
    if (e.isBoss) { if (!e.active || e.state === 'intro' || e.state === 'phase') { e.poise = 1; return; } e.maxPoise *= 1.15; e.poise = e.maxPoise; e.vulnerable = 1.35; stagger(e, 2.6); burst('parry', _c.set(e.pos.x, e.pos.y + e.height * 0.6, e.pos.z), { scale: 2 }); shake(0.3, 0.3); } else stagger(e, e.isElite ? 1.25 : 0.85);
  }
  /** mult scales rpg.playerDamage. Returns {amount, crit, blocked, killed}, or null when nothing was hit. */
  function damage(e, mult = 1, o = {}) {
    if (!e || !e.alive || !list.includes(e)) return null;
    let r = G.rpg && G.rpg.playerDamage ? G.rpg.playerDamage(mult) : { amount: 14 * mult, crit: false };
    const base = r.amount * e.vulnerable;
    let amount = G.rpg && G.rpg.enemyMitigate ? G.rpg.enemyMitigate(base, e.armor, e.level) : base * (100 / (100 + e.armor)), crit = !!r.crit, blocked = false;
    if (!Number.isFinite(amount) || amount < 0) amount = 0;
    const kind = o.kind || 'light', dir = _dir;
    if (o.dir) dir.set(o.dir.x, 0, o.dir.z); else if (G.player && G.player.pos) dir.set(e.pos.x - G.player.pos.x, 0, e.pos.z - G.player.pos.z);
    if (dir.lengthSq() < 1e-6) dir.set(Math.sin(e.yaw), 0, Math.cos(e.yaw)); dir.normalize(); const dx = dir.x, dz = dir.z;
    // stagger <= 5 is the player module's 0..1 strength; larger numbers are raw poise damage
    const st = o.stagger, poiseHit = typeof st === 'number' ? (st <= 5 ? st * 60 : st) : st ? 100 : 18 * mult;
    const pos = new V3(e.pos.x - dx * e.radius * 0.8, e.pos.y + Math.min(e.height * 0.6, 2.2), e.pos.z - dz * e.radius * 0.8);
    if (e.guardUp && !e.atk && !e.isBoss && e.state !== 'idle' && -(dx * Math.sin(e.yaw) + dz * Math.cos(e.yaw)) > 0.35) {
      if (kind === 'heavy' || kind === 'nova' || kind === 'reflect' || poiseHit >= 45) { e.vulnerable = 1.25; stagger(e, 2.2); burst('parry', pos, {}); sound('shieldbreak', pos); } else {
        blocked = true; amount *= 0.12; crit = false; burst('spark', pos, { count: 12 }); sound('block', pos); anim(e, 'hit', 0.3); e.kb.x += dx * 1.5; e.kb.z += dz * 1.5; e.cool = Math.min(e.cool, 0.35);
      }
    }
    if (e.isBoss && (e.state === 'dormant' || e.state === 'intro' || e.state === 'phase')) amount *= 0.4;
    amount = Math.max(1, Math.round(amount));
    e.hp = Math.max(0, e.hp - amount); e.barT = 5;
    guard('flash', () => e.model.hitFlash());
    if (!blocked) burst(crit ? 'crit' : 'hit', pos, { dir: new V3(dx, 0.3, dz) });
    if (G.vfx && G.vfx.damageNumber) guard('damageNumber', () => G.vfx.damageNumber(new V3(pos.x, e.pos.y + Math.min(e.height, 3.2) + 0.2, pos.z), amount, { crit, kind: 'enemy' }));
    emit('enemy:hit', { enemy: e, amount, crit, pos, blocked, kind });
    if (!e.alive || !list.includes(e)) return { amount, crit, blocked, killed: true }; // a listener finished it
    if (e.hp <= 0) { if (o.knockback) { e.kb.x += dx * o.knockback; e.kb.z += dz * o.knockback; } die(e); return { amount, crit, blocked, killed: true }; }
    if (e.isBoss) {
      if (e.state === 'dormant') startBoss(e);
      checkPhase(e); e.poise -= poiseHit * 0.6; e.poiseT = 4; if (e.poise <= 0 && e.state !== 'stagger') breakPoise(e);
      return { amount, crit, blocked, killed: false };
    }
    if (e.state === 'idle' || e.state === 'return' || e.state === 'notice') { setState(e, 'chase'); e.blocked = 0; for (const q of list) if (q !== e && q.state === 'idle' && q.pos.distanceToSquared(e.pos) < 100) alert(q); }
    if (!blocked) {
      const kb = (o.knockback ?? 2.5) * (e.isElite ? 0.45 : 1); e.kb.x += dx * kb; e.kb.z += dz * kb;
      if (e.state !== 'stagger') {
        e.poise -= poiseHit; e.poiseT = 3;
        if (e.poise <= 0) breakPoise(e); else if (!e.atk && e.state !== 'spawning') anim(e, 'hit', 0.35);
      } else if (e.stateDur < 1.5) anim(e, 'hit', 0.35);
    }
    return { amount, crit, blocked, killed: false };
  }
  function die(e, silent = false) {
    if (!e.alive) return;
    e.alive = false; e.hp = 0; cancelAttack(e); releaseToken(e); setState(e, 'dead'); e.dead = 0; e.flying = false; e.mv.set(0, 0, 0); e.vulnerable = 1;
    for (let i = zones.length - 1; i >= 0; i--) if (zones[i].e === e) { const z = zones[i]; if (z.tele) guard('tele cancel', () => z.tele.cancel()); zones.splice(i, 1); }
    anim(e, 'die', e.isBoss ? 2.4 : 1.1);
    const pos = e.pos.clone();
    if (silent) return;
    if (e.isBoss) { for (let i = projectiles.length - 1; i >= 0; i--) endProjectile(i, false); for (const o of [...list]) if (o.summoned && o.alive) die(o, true); shake(0.6, 1); }
    emit('enemy:death', { enemy: e, xp: e.xp, gold: e.gold, pos });
    if (e.isBoss) emit('boss:death', { boss: e }); // main.js drives the boss bar and music from these events
    if (G.rpg) {
      guard('rewards', () => {
        if (e.gold) G.rpg.addGold(e.gold);
        const tier = e.isBoss ? 'boss' : e.isElite ? 'elite' : 'common';
        if (!e.summoned) for (let k = 0; k < (e.isBoss ? 2 : 1); k++) { const item = G.rpg.rollLoot({ level: e.level, tier }); if (item) G.rpg.addItem(item); }
        G.rpg.addXp(e.xp);
      });
    }
  }
  function updateCorpse(e, dt) {
    e.dead += dt; const t0 = e.isBoss ? 2.4 : 1.5, T = e.isBoss ? 1.8 : 1.2;
    if (e.dead - dt < t0 && e.dead >= t0) burst('death', _c.set(e.pos.x, e.pos.y + e.height * 0.3, e.pos.z), { color: e.def.color, scale: e.isBoss ? 3 : 1 });
    if (e.dead > t0) guard('dissolve', () => e.model.setDissolve(clamp((e.dead - t0) / T)));
    if (e.dead > t0 + T) { const wasBoss = e === boss; removeEnemy(e); if (wasBoss) boss = null; }
  }

  function damageInArc({ pos, yaw = 0, range = 2, angle = Math.PI / 2, mult = 1, knockback, stagger: st, kind } = {}) {
    const hits = [];
    for (const e of [...list]) {
      if (!e.alive) continue;
      const dx = e.pos.x - pos.x, dz = e.pos.z - pos.z, d = Math.hypot(dx, dz);
      if (d - e.radius > range || e.pos.y > pos.y + 2.7 || e.pos.y + e.height < pos.y - 0.9) continue;
      // widen by the target's angular size so big bodies are hit by grazing swings
      if (d > e.radius + 0.2 && Math.abs(wrapAngle(Math.atan2(dx, dz) - yaw)) > angle / 2 + Math.asin(Math.min(1, e.radius / d)) * 0.8) continue;
      if (d - e.radius > 0.8 && !G.physics.lineOfSight(_a.set(pos.x, pos.y + 1.1, pos.z), _b.set(e.pos.x, e.pos.y + Math.min(1.1, e.height * 0.6), e.pos.z))) continue;
      const r = damage(e, mult, { knockback, stagger: st, kind, dir: new V3(dx, 0, dz) }); if (r) hits.push(e);
    }
    return hits;
  }
  function damageInRadius({ pos, radius = 3, mult = 1, knockback, stagger: st, kind } = {}) {
    const hits = [];
    for (const e of [...list]) {
      if (!e.alive) continue;
      const dx = e.pos.x - pos.x, dz = e.pos.z - pos.z;
      if (Math.hypot(dx, dz) - e.radius > radius || e.pos.y > pos.y + radius || e.pos.y + e.height < pos.y - radius) continue;
      const r = damage(e, mult, { knockback, stagger: st, kind, dir: new V3(dx, 0, dz) }); if (r) hits.push(e);
    }
    return hits;
  }
  /** Closest living enemy, optionally limited to a cone (full angle) around yaw. */
  function nearest(pos, maxDist = 20, yaw, angle) {
    let best = null, bd = maxDist;
    for (const e of list) {
      if (!e.alive) continue;
      const dx = e.pos.x - pos.x, dz = e.pos.z - pos.z, d = Math.max(0, Math.hypot(dx, dz, (e.pos.y - pos.y) * 0.7) - e.radius);
      if (d >= bd || (yaw !== undefined && angle !== undefined && Math.abs(wrapAngle(Math.atan2(dx, dz) - yaw)) > angle / 2)) continue;
      bd = d; best = e;
    }
    return best;
  }

  // ───────────────────────────── floating health bars (one draw call) ─────────────────────────────
  function makeBars() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const iPos = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BARS * 3), 3), iData = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BARS * 4), 4);
    iPos.setUsage(THREE.DynamicDrawUsage); iData.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iPos', iPos); g.setAttribute('iData', iData); g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false,
      vertexShader: 'attribute vec3 iPos; attribute vec4 iData; varying vec2 vUv; varying vec4 vD; varying vec2 vS; void main(){ vUv=position.xy+.5; vD=iData; vS=vec2(iData.w>.5?1.35:1.,.13); vec4 mv=viewMatrix*vec4(iPos,1.); float k=clamp(-mv.z/11.,.85,1.9); mv.xy+=position.xy*vS*k; mv.z+=.35; gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'varying vec2 vUv; varying vec4 vD; varying vec2 vS; void main(){ vec2 p=vUv*vS, q=min(p,vS-p); float b=.02; float a=vD.z; vec3 c; if(min(q.x,q.y)<b){ c=vD.w>.5?vec3(.55,.36,.08):vec3(.01); } else { float x=(p.x-b)/(vS.x-2.*b); float sh=.65+.5*smoothstep(.0,.13,p.y); c=x<vD.x?vec3(.62,.035,.03)*sh:(x<vD.y?vec3(.9,.62,.3):vec3(.025,.02,.02)); } gl_FragColor=vec4(c,a*.92); }',
    });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 20; mesh.name = 'enemyBars'; G.scene.add(mesh); bars = { mesh, iPos, iData };
  }
  function updateBars(dt) {
    if (!bars) return; let n = 0;
    for (const e of list) {
      const f = e.hp / e.maxHp; e.barHp = e.barHp > f ? Math.max(f, e.barHp - dt * 0.55) : f;
      if (e.barT > 0) e.barT -= dt;
      if (e.isBoss || e.barT <= 0 || n >= MAX_BARS || e.asleep || (!e.alive && e.dead > 0.7)) continue;
      bars.iPos.setXYZ(n, e.pos.x, e.pos.y + e.height + 0.35, e.pos.z); bars.iData.setXYZW(n, f, e.barHp, Math.min(1, e.barT * 1.5) * (e.alive ? 1 : 1 - e.dead / 0.7), e.isElite ? 1 : 0); n++;
    }
    bars.mesh.geometry.instanceCount = n; bars.mesh.visible = n > 0; if (n) { bars.iPos.needsUpdate = true; bars.iData.needsUpdate = true; }
  }

  // ───────────────────────────── main loop ─────────────────────────────
  function update(dt) {
    if (!level || !G.player || !G.player.pos || !(dt > 0)) return;
    dt = Math.min(dt, 0.05); time += dt; if (attackGap > 0) attackGap -= dt;
    if (playerDied && playerOk()) resetBoss();
    const lv = level;
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i]; if (!e) continue;
      const d = e.pos.distanceTo(G.player.pos);
      e.model.object.visible = d < HIDE_DIST;
      if (!e.alive) { updateCorpse(e, dt); if (list[i] === e && d < SLEEP_DIST) { physicsStep(e, dt); sync(e); guard('model update', () => e.model.update(dt)); } continue; }
      if (G.state === 'cutscene') continue; // the living hold still
      if (d > SLEEP_DIST && !e.active) { if (!e.asleep) { e.asleep = true; if (e.state !== 'idle' && e.state !== 'dormant') hardReset(e); } continue; }
      e.asleep = false;
      if (e.poiseT > 0) e.poiseT -= dt; else if (e.poise < e.maxPoise && e.state !== 'stagger') e.poise = Math.min(e.maxPoise, e.poise + e.maxPoise * 0.35 * dt);
      if (e.isBoss) thinkBoss(e, dt); else think(e, dt);
      if (level !== lv) return; // an event handler tore the level down
      if (!list.includes(e)) continue;
      if (e.alive) physicsStep(e, dt);
      if (!list.includes(e)) continue;
      sync(e);
      e.lodT += dt; if (d < 40 || e.lodT > 0.045) { const step = e.lodT; e.lodT = 0; guard('model update', () => { e.model.setLocomotion(e.atk || e.state === 'stagger' ? 0 : e.speed); e.model.update(step); }); }
    }
    if (G.state !== 'cutscene') { updateZones(dt); updateWaves(dt); updateProjectiles(dt); }
    updateBars(dt);
  }

  return {
    list, spawnLevel, update, clear, damageInArc, damageInRadius, damage, nearest, respawnNonBoss, resetBoss,
    get boss() { return boss; },
    /** read-only internals for tests and debugging */
    debug: { projectiles, zones, waves, TYPES, PATTERNS, tokensUsed, startBoss: () => boss && startBoss(boss), force: (name) => { const a = PATTERNS[boss.type].find((x) => x.name === name); cancelAttack(boss); a.run(boss, a); }, spawnProjectile },
  };
}
export const ENEMY_TYPES = TYPES;
