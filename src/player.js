import * as THREE from 'three';
import { ELEMENTS, WEAPONS } from './rpg.js';
import { createHero } from './hero.js';
import { makeCocoon } from './bossfx.js';
import { GRAVITY } from './physics.js';
import { clamp, damp, dampAngle, wrapAngle, smoothstep, lerp } from './util.js';

const RADIUS = 0.4, HEIGHT = 1.8;
const RUN = 6.5, SPRINT = 9, JUMP_V = 8.95, JUMP2_V = 8.2;
const COST = { dodge: 22, sprint: 13, heavy: 18, block: 14, blockHeavy: 30 };
const DODGE = { time: 0.46, iframes: 0.35, speed: 12.5 };
const PARRY_WINDOW = 0.2;
const MAX_FALL_GRACE = 1.5;
// angle = full cone in radians
const ATTACKS = {
  attack1: { dur: 0.44, mult: 1, range: 2.7, angle: 2.3, knockback: 2.5, stagger: 0.25, next: 'attack2', shake: 0.08, stop: 0.045 },
  attack2: { dur: 0.44, mult: 1.1, range: 2.7, angle: 2.3, knockback: 2.5, stagger: 0.25, next: 'attack3', shake: 0.08, stop: 0.045 },
  attack3: { dur: 0.64, mult: 1.7, range: 3.0, angle: 2.7, knockback: 6, stagger: 0.6, next: 'attack1', shake: 0.18, stop: 0.08 },
  heavy: { dur: 0.9, mult: 2.5, range: 3.2, angle: 2.0, knockback: 9, stagger: 1, next: 'attack1', shake: 0.28, stop: 0.11 },
};
const CHARGE = { tap: 0.2, full: 1.1 }; // s: a shorter press is a plain heavy attack, longer than full adds nothing
const COMBO_WINDOW = 0.65; // s after an attack ends in which the chain continues
const WAVE = { speed: 24, range: 30, radius: 1.15, knock: 5, stagger: 0.5 };
const ARROW = { speed: 48, range: 60, radius: 0.75, knock: 9, stagger: 1.2 };
const SHIELD_TIME = 8;
const WRAP = { web: 'arrow_hit', stone: 'stone_crumble', ice: 'ice_hit' }; // what can shut the hero in, and its sound
const SURFACES = ['grass', 'snow', 'stone', 'snow', 'grass', 'grass', 'grass', 'stone', 'stone', 'stone'];

export function createPlayer(G) {
  const { events, physics, camera } = G;
  const V = () => new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const model = createHero(G);
  G.scene.add(model.object);

  const body = { pos: V(), vel: V(), radius: RADIUS, height: HEIGHT, onGround: false, ground: null, coyote: 0, flying: false, hitWall: false, landSpeed: 0 };
  const { pos, vel } = body;
  const respawnPoint = { pos: V(), yaw: 0 };
  const cooldowns = { wave: 0, nova: 0, aegis: 0, arrow: 0 }; let waveUsed = 0; // spent wave charges; the cooldown brings them back one at a time
  const waveMax = () => (G.rpg.abilities?.wave?.rank > 0 ? 2 : 1);

  // ---- state
  let yaw = 0, hp = 100, energy = 50, stamina = 100, shield = 0, alive = true;
  let maxHpSeen = 0;
  let action = null; // {name, t, dur, hit, kind, yaw, target}
  const act = { name: '', kind: '', t: 0, dur: 1, hit: false, yaw: 0, target: null, id: '', power: 0, atk: null };
  let comboNext = 'attack1', comboT = 0, attackBuf = 0, heavyBuf = 0, jumpBuf = 0, dodgeBuf = 0, abilityBuf = 0, abilityId = '';
  let airJumps = 1, airDodge = 1, iframes = 0, grace = 0, stun = 0, stunImmune = 0, rootT = 0, burnN = 0, burnT = 0, pullX = 0, pullZ = 0, pushT = 0, hitStop = 0;
  let blocking = false, blockT = 0, pressGap = 9, freshBlock = false, parryReady = false;
  let sprinting = false, exhausted = false, staminaDelay = 0, combatT = 99, shieldT = 0, shieldUp = false, potionCd = 0, slowT = 0;
  let climb = null, latch = null, climbCd = 0, climbPush = 0, climbPhase = 0, climbing = false;
  let wrapN = 0, wrapMax = 1, wrapT = 0, wrapKind = 'web', wrapFree = 0, wrapHit = 0, shell = null, poisonN = 0, poisonT = 0; // held by silk, stone or ice until torn open
  const mantle = { t: 0, dur: 0.55, from: V(), to: V(), top: 0, on: false };
  let hazardT = 0, stepDist = 0, healAcc = 0, airT = 0, time = 0;
  let lock = null;
  const wish = V(), dodgeDir = V(), a = V(), b = V(), c = V(), d = V(), aim = V(), aim2 = V();

  const stats = () => G.rpg.stats;
  const num = (v, f) => (Number.isFinite(v) ? v : f);
  const maxHp = () => num(stats().maxHp, 100), maxEnergy = () => num(stats().maxEnergy, 50), maxStamina = () => num(stats().maxStamina, 100);
  const speedMul = () => { const s = num(stats().speed, 1); return clamp(s > 3 ? s / RUN : s, 0.5, 1.6); };
  const lifesteal = () => { const s = num(stats().lifesteal, 0); return s > 1 ? s / 100 : s; };
  const popup = (n, kind) => { center(c); G.vfx?.damageNumber?.(c, n, { kind }); };
  const say = (text) => events.emit('toast', { text, kind: 'warn' });

  // ---- visuals from equipment / skin
  let trail = null, trailOn = false, shownSkin = null, shownArmor = -1, shownWeapon = '', color = new THREE.Color(0x46f0e0), kind = WEAPONS.sword, kindId = 'sword', element = null, moteT = 0;
  function refreshVisuals() {
    const r = G.rpg, eq = r.equipment || {};
    const w = eq.weapon?.visualTier ?? 0;
    // chest dominates the silhouette, a full set still reads better than one piece
    let sum = 0; for (const s of ['helm', 'chest', 'gloves', 'boots']) sum += eq[s]?.visualTier ?? 0;
    const ar = clamp(Math.max(eq.chest?.visualTier ?? 0, Math.round(sum / 4)), 0, 4);
    const k = eq.weapon?.kind || 'sword', el = eq.weapon?.element || null, look = `${w}${k}${el}`;
    if (look !== shownWeapon) { shownWeapon = look; kindId = k; kind = WEAPONS[k]; element = el; model.setWeaponTier?.(w, k, el); trail?.setColor?.(el ? ELEMENTS[el].color : color); }
    if (ar !== shownArmor) { shownArmor = ar; model.setArmorTier?.(ar); }
    if (r.skin !== shownSkin) {
      shownSkin = r.skin; model.setSkin?.(r.skin);
      const s = (r.skins || []).find((k) => k.id === r.skin);
      if (s?.color !== undefined) try { color.set(s.color); } catch { /* keep the previous colour */ }
      if (!element) trail?.setColor?.(color);
    }
  }
  function startTrail() {
    if (!trail && G.vfx?.trail && model.weaponBase && model.weaponTip) trail = G.vfx.trail(model.weaponBase, model.weaponTip, { color: element ? ELEMENTS[element].color : color, width: 1, life: 0.18 });
    if (!trailOn) { trailOn = true; trail?.start(); }
  }
  function stopTrail() { if (trailOn) { trailOn = false; trail?.stop(); } }

  let marker = null;
  function updateMarker() {
    if (!marker && lock) {
      let map = null; try { map = G.tex?.sprite?.('ring') || null; } catch { /* optional */ }
      marker = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: 0xffffff, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false }));
      marker.renderOrder = 50; G.scene.add(marker);
    }
    if (!marker) return;
    marker.visible = !!lock;
    if (lock) {
      marker.material.color.copy(color);
      marker.position.copy(lock.pos); marker.position.y += lock.height * 0.6;
      marker.scale.setScalar(clamp(marker.position.distanceTo(camera.position) * 0.045, 0.25, 1.4) * (1 + 0.08 * Math.sin(time * 6)));
    }
  }

  // ---- helpers
  const enemyList = () => G.enemies?.list || [];
  const valid = (e) => !!e && e.alive !== false && e.hp > 0 && !e.hidden;
  const setYaw = (v) => { yaw = wrapAngle(v); };
  const surface = () => body.ground?.surface || (body.ground ? 'stone' : SURFACES[G.levelIndex] || 'stone');
  const spend = (n) => { stamina = Math.max(0, stamina - n); staminaDelay = 0.7; if (stamina <= 0) exhausted = true; };
  const canSpend = () => stamina > 1 && !exhausted; // souls-like: any stamina left allows one more action
  const center = (out) => out.copy(pos).setY(pos.y + 1.05);

  function begin(name, kind, dur, tYaw = yaw, target = null) {
    act.name = name; act.kind = kind; act.t = 0; act.dur = dur; act.hit = false; act.yaw = tYaw; act.target = target; act.id = ''; act.power = 0;
    action = act; model.play(name, dur); stopTrail(); return act;
  }
  function cancel() { action = null; stopTrail(); }

  /** Best target for an attack toward `dirYaw`. */
  function findTarget(range, dirYaw, cone) {
    if (valid(lock) && lock.pos.distanceTo(pos) - (lock.radius || 0.5) < range + 2) return lock;
    let best = null, bs = Infinity;
    for (const e of enemyList()) {
      if (!valid(e)) continue;
      const dx = e.pos.x - pos.x, dz = e.pos.z - pos.z, dist = Math.hypot(dx, dz) - (e.radius || 0.5);
      if (dist > range || Math.abs(e.pos.y - pos.y) > Math.max(3.5, dist * 0.8)) continue;
      const off = Math.abs(wrapAngle(Math.atan2(dx, dz) - dirYaw));
      if (off > cone / 2 && dist > 0.8) continue;
      const s = dist + off * range * 0.45; if (s < bs) { bs = s; best = e; }
    }
    return best;
  }
  const yawTo = (e) => Math.atan2(e.pos.x - pos.x, e.pos.z - pos.z);
  function aimYaw(range, cone) {
    const base = wish.lengthSq() > 0.05 ? Math.atan2(wish.x, wish.z) : camYaw;
    let t = findTarget(range, base, cone);
    if (!t && wish.lengthSq() <= 0.05) t = findTarget(range, yaw, cone);
    act.target = t;
    return t ? yawTo(t) : base;
  }

  /** power 0..1 is how long a heavy attack was charged */
  function startAttack(type, power = 0) {
    const name = type === 'heavy' ? 'heavy' : comboNext, s = ATTACKS[name];
    const y = aimYaw((type === 'heavy' ? 5.5 : 5) + kind.range, 2.4), t = act.target;
    if (type === 'heavy') { if (!canSpend()) return false; spend(COST.heavy * (1 + power * 0.5)); }
    begin(name, 'attack', s.dur * kind.dur * (power ? 0.7 : 1), y, t); act.power = power; // a charged blow is already wound up
    attackBuf = heavyBuf = 0; blocking = false; combatT = 0;
    events.emit('player:attack', { kind: name });
    return true;
  }

  /** Right mouse held down: the hero stands still and gathers light until the button is let go. */
  function startCharge() {
    const y = aimYaw(5.5 + kind.range, 2.4), t = act.target;
    begin('charge', 'charge', 30, y, t); heavyBuf = attackBuf = 0; blocking = false; combatT = 0; act.sparkT = 0;
  }
  function updateCharge(dt, inp) {
    const power = clamp((act.t - CHARGE.tap) / (CHARGE.full - CHARGE.tap)); act.yaw = valid(act.target) ? yawTo(act.target) : camYaw; setYaw(dampAngle(yaw, act.yaw, 14, dt)); combatT = 0;
    if (!inp.down('heavy')) { if (!startAttack('heavy', power)) cancel(); return; }
    if (power > 0 && (act.sparkT -= dt) <= 0) { act.sparkT = 0.09; bladePoint(c, 1); G.vfx?.burst?.('magic', c, { color: element ? ELEMENTS[element].color : color, scale: 0.12 + 0.2 * power, count: 5 }); if (power < 1) G.vfx?.shake?.(0.03 * power, 0.1); }
    if (power >= 1 && !act.hit) { act.hit = true; model.hitFlash?.(); bladePoint(c, 1); G.vfx?.burst?.('parry', c, { color }); G.audio?.play?.('crit', { pos, volume: 0.6 }); }
  }
  /** World position on the weapon, 0 at the guard and 1 at the tip. */
  function bladePoint(out, k) { model.weaponBase.getWorldPosition(out); return out.lerp(model.weaponTip.getWorldPosition(aim2), k); }

  function strike() {
    const s = ATTACKS[act.name], power = act.power, finisher = act.name === 'heavy' || act.name === 'attack3';
    a.copy(pos);
    const hits = G.enemies?.damageInArc?.({ pos: a, yaw, range: s.range + kind.range + power, angle: s.angle * kind.angle, mult: s.mult * kind.mult * (1 + 1.3 * power), knockback: s.knockback * kind.knock * (1 + power * 0.6), stagger: s.stagger * kind.stagger * (1 + power), kind: act.name === 'heavy' ? 'heavy' : 'melee', element, finisher });
    if (finisher && (element || kindId === 'hammer' || power > 0.5)) {
      b.set(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(1.6 + kind.range).add(pos);
      if (kindId === 'hammer' || power > 0.5) { G.vfx?.burst?.('slam', b, { color: element ? ELEMENTS[element].color : color, scale: 0.45 + 0.4 * power }); G.vfx?.shake?.(0.15 + 0.25 * power, 0.25); }
      if (element) { b.y += 0.8; G.vfx?.burst?.({ fire: 'explosion', ice: 'ice', lightning: 'nova' }[element], b, { color: ELEMENTS[element].color, scale: (element === 'ice' ? 1.2 : 0.4) + 0.4 * power }); G.audio?.play?.({ fire: 'fire_cast', ice: 'ice_hit', lightning: 'wave' }[element], { pos: b, volume: 0.5 }); }
      if (power >= 1) G.render?.pulse?.('shockwave', 0.7);
    }
    const n = Array.isArray(hits) ? hits.length : +hits || 0;
    if (n > 0) {
      hitStop = s.stop; G.vfx?.shake?.(s.shake, 0.16);
      energy = Math.min(maxEnergy(), energy + Math.min(3, n) * (act.name === 'heavy' ? 5 : 3));
    } else if (act.name === 'heavy' && body.onGround) {
      G.vfx?.shake?.(0.1, 0.15); b.set(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(1.7).add(pos); G.vfx?.burst?.('dust', b, {});
    }
  }

  // ---- abilities
  const waves = [], later = []; // later: parts of an ability that follow after a moment
  const after = (t, fn) => later.push({ t, fn });
  function updateLater(dt) { for (let i = later.length - 1; i >= 0; i--) { const q = later[i]; if ((q.t -= dt) <= 0) { later.splice(i, 1); q.fn(); } } }
  function tryAbility(id) {
    const ab = G.rpg.abilities?.[id]; if (!ab) return false;
    if (!ab.unlocked) { say(`${ab.name} unlocks at level ${ab.unlockLevel}`); return true; }
    if (id === 'wave' ? waveUsed >= waveMax() : cooldowns[id] > 0) return false;
    if (energy < ab.cost) { say('Not enough energy'); return true; }
    const aims = id === 'wave' || id === 'arrow', target = aims ? aimYaw(id === 'arrow' ? 42 : 24, 1.1) : yaw, t = aims ? act.target : null;
    energy -= ab.cost; if (id !== 'wave' || !waveUsed++) cooldowns[id] = ab.cooldown;
    begin(id === 'nova' ? 'nova' : 'cast', 'ability', id === 'nova' ? 0.7 : id === 'arrow' ? 0.75 : 0.5, target, t);
    act.id = id; blocking = false; combatT = 0;
    events.emit('player:ability', { id });
    return true;
  }
  function fireAbility(id) {
    const ab = G.rpg.abilities[id], mult = num(ab.mult, 1), r = ab.rank | 0, t = act.target;
    if (id === 'wave') {
      launch(id, t, 0, mult, r > 2);
    } else if (id === 'arrow') {
      for (const off of r > 1 ? [0, -0.14, 0.14] : [0]) launch(id, t, off, mult * (off ? 0.45 : 1));
      G.vfx?.shake?.(0.2, 0.2);
    } else if (id === 'nova') {
      const rad = r > 1 ? 8.7 : 6.5, blast = (m) => { G.enemies?.damageInRadius?.({ pos: a.copy(pos), radius: rad, mult: mult * m, knockback: 10 * m, kind: 'nova' }); G.vfx?.burst?.('nova', center(b), { color, scale: rad / 6.5 }); G.vfx?.shake?.(0.35 * m, 0.35); G.render?.pulse?.('shockwave', m); };
      blast(1); if (r > 0) after(0.45, () => blast(0.55)); if (r > 2) after(0.9, () => blast(0.55));
    } else {
      const m = maxHp();
      shield = Math.max(shield, num(ab.shield, m * 0.35 * mult)); shieldT = SHIELD_TIME; shieldUp = true; api.heal(m * num(ab.heal, 0.12));
      G.vfx?.burst?.('magic', center(b), { color });
    }
  }
  /** The shield is gone, broken or run out: from rank 1 it takes everything close by with it. */
  function endShield() {
    if (!shieldUp) return; shieldUp = false; if (!(G.rpg.abilities.aegis?.rank > 0)) return;
    G.enemies?.damageInRadius?.({ pos: V().copy(pos), radius: 5, mult: 1.8, knockback: 9, kind: 'nova' }); G.vfx?.burst?.('nova', center(V()), { color, scale: 0.75 }); G.audio?.play?.('shield_break', { pos }); G.vfx?.shake?.(0.25, 0.25);
  }
  /** Sends a wave or an arrow toward the target, turned aside by off radians. Waves thrown aside curve back in on it. */
  function launch(id, t, off, mult, back = false) {
      const arrow = id === 'arrow', rank = G.rpg.abilities[id].rank | 0;
      const w = { id, ...(arrow ? ARROW : WAVE), pos: center(V()), dir: V(), dist: 0, mult, hit: new Set(), aimed: arrow, back, returning: false, pierce: rank > (arrow ? 0 : 1), blast: arrow && rank > 2, fx: G.vfx?.projectile?.(arrow ? 'dawnarrow' : 'lumenwave', { color }) };
      if (valid(t)) { w.dir.copy(t.pos).setY(t.pos.y + t.height * 0.5).sub(w.pos).normalize(); w.aimed = arrow || Math.abs(w.dir.y) > 0.12; if (!w.aimed) w.dir.setY(0).normalize(); } else w.dir.set(Math.sin(yaw), 0, Math.cos(yaw));
      if (!Number.isFinite(w.dir.x) || w.dir.lengthSq() < 0.5) w.dir.set(Math.sin(yaw), 0, Math.cos(yaw));
      if (off) w.dir.applyAxisAngle(UP, off);
      if (!arrow && rank > 1) { w.radius *= 1.7; w.fx?.object?.scale.multiplyScalar(1.7); }
      face(w); w.fx?.setPosition(w.pos); waves.push(w);
  }
  function face(w) { if (w.fx?.object) { w.fx.object.rotation.order = 'YXZ'; w.fx.object.rotation.set(-Math.asin(clamp(w.dir.y, -1, 1)), Math.atan2(w.dir.x, w.dir.z), 0); } }
  function endWave(i, boom) {
    const w = waves[i];
    if (w.back && !w.returning) { w.returning = true; w.hit.clear(); w.dist = 0; w.mult *= 0.6; w.aimed = true; return; } // rank 3: turns around
    if (boom) G.vfx?.burst?.('magic', w.pos, { color, dir: w.dir });
    if (w.blast) { G.enemies?.damageInRadius?.({ pos: w.pos, radius: 3.4, mult: w.mult * 0.45, knockback: 7, kind: 'nova' }); G.vfx?.burst?.('nova', w.pos, { color, scale: 0.6 }); G.audio?.play?.('explosion', { pos: w.pos, volume: 0.5 }); }
    w.fx?.dispose?.(); waves.splice(i, 1);
  }
  function clearWaves() { for (const w of waves) w.fx?.dispose?.(); waves.length = 0; }
  function updateWaves(dt) {
    updateLater(dt);
    outer: for (let i = waves.length - 1; i >= 0; i--) {
      const w = waves[i]; let left = w.speed * dt;
      if (w.returning) { center(d).sub(w.pos); if (d.length() < 1.2) { w.back = false; w.blast = false; endWave(i, false); continue; } w.dir.copy(d).normalize(); face(w); }
      while (left > 1e-6) {
        const s = Math.min(left, 0.45); left -= s;
        const hit = !w.returning && physics.raycast(w.pos, w.dir, s + 0.35);
        if (hit && hit.collider) { w.pos.addScaledVector(w.dir, Math.max(0, hit.dist - 0.1)); endWave(i, true); continue outer; }
        w.pos.addScaledVector(w.dir, s); w.dist += s;
        const g = physics.groundAt(w.pos.x, w.pos.z, w.pos.y + 0.1, 0.1).y;
        if (g > w.pos.y + 0.25 && !w.returning) { endWave(i, true); continue outer; } // ran into a cliff
        if (w.aimed) { if (w.pos.y < g + 0.4) w.pos.y = Math.min(g + 0.4, w.pos.y + s); } else w.pos.y += clamp(g + 1.05 - w.pos.y, w.pos.y - g > 4 ? 0 : -0.7 * s, 1.1 * s); // hug the ground
        G.level?.smash?.(w.pos, w.radius);
        for (const e of enemyList()) {
          if (!valid(e) || w.hit.has(e)) continue;
          if ((G.enemies.closest ? G.enemies.closest(e, w.pos) : Math.hypot(e.pos.x - w.pos.x, e.pos.z - w.pos.z) - (e.radius || 0.5)) > w.radius) continue;
          if (w.pos.y < e.pos.y - 0.9 || w.pos.y > e.pos.y + (e.height || 1.8) + 0.9) continue;
          w.hit.add(e); G.enemies.damage(e, w.mult, { knockback: w.knock, dir: w.dir.clone(), kind: 'wave', stagger: w.stagger }); G.vfx?.shake?.(w.id === 'arrow' ? 0.22 : 0.08, 0.12);
          if (!w.pierce) { endWave(i, true); continue outer; } if (w.blast) { G.vfx?.burst?.('nova', w.pos, { color, scale: 0.6 }); G.enemies.damageInRadius?.({ pos: w.pos, radius: 3.4, mult: w.mult * 0.45, knockback: 7, kind: 'nova' }); }
        }
        if (w.dist >= w.range) { endWave(i, false); continue outer; }
      }
      w.fx?.setPosition(w.pos);
    }
  }

  function tryPotion() {
    if (potionCd > 0 || climbing || mantle.on || action?.kind === 'dodge') return;
    if (hp >= maxHp() - 0.5) { say('Health is already full'); return; }
    const f = num(G.rpg.usePotion(), 0);
    if (f <= 0) { say('No potions left'); return; }
    potionCd = 1; begin('drink', 'drink', 0.75); api.heal(maxHp() * f);
  }

  // ---- damage
  function interrupt(dur, name = 'hit') { cancel(); climb = null; climbing = false; blocking = false; stun = dur; stunImmune = dur + 1; attackBuf = heavyBuf = abilityBuf = jumpBuf = dodgeBuf = 0; model.play(name, dur); }
  function loseHp(amount, info) {
    amount = Math.max(0, num(amount, 0));
    if (shield > 0) { const s = Math.min(shield, amount); shield -= s; amount -= s; if (G.rpg.abilities.aegis?.rank > 2 && valid(info?.attacker)) G.enemies.damage(info.attacker, 0.6, { kind: 'reflect', knockback: 0, stagger: 0.1 }); if (shield <= 0) endShield(); }
    hp = Math.max(0, hp - amount); combatT = 0;
    if (hp <= 0) die();
    if (info !== false) events.emit('player:hit', { amount, blocked: !!info?.blocked, from: info?.attacker || null });
  }
  function die() {
    if (!alive) return;
    alive = false; hp = 0; unwrap(true); burnN = poisonN = 0; shield = 0; shieldUp = false; later.length = 0; cancel(); climb = null; climbing = false; mantle.on = false; blocking = false; sprinting = false; stun = 0; lock = null; hitStop = 0;
    model.setPose?.({ grounded: true, vy: 0, climbing: false, climbPhase: 0, blocking: false, sprinting: false });
    model.play('die', 1.5); events.emit('player:death', {});
  }
  /** Sets the player on fire: 4-6 health a second for the given seconds. Touching fire again starts the count over, it never stacks. */
  function burn(secs = 3) { if (!alive || iframes > 0 || grace > 0 || mantle.on) return; if (!burnN) { burnT = 1; G.vfx?.burst?.('fire', c.copy(pos).setY(pos.y + 0.3), { scale: 0.35, count: 6 }); } burnN = secs; }
  function updateBurn(dt) {
    if (!burnN || (burnT -= dt) > 0) return;
    burnT += 1; burnN--; const n = 4 + Math.floor(Math.random() * 3); popup(n, 'player'); G.render?.pulse?.('damage', 0.25); G.vfx?.burst?.('fire', c.copy(pos).setY(pos.y + 0.3), { scale: 0.35, count: 6 }); loseHp(n, {});
  }
  /** Shuts the hero in; each press of the attack button tears at it. */
  function wrap(kind, n) {
    if (!alive || wrapN || wrapFree > 0 || mantle.on) return; cancel(); climb = null; climbing = blocking = false; rootT = 0; wrapKind = kind; wrapN = wrapMax = n; wrapT = 6; attackBuf = heavyBuf = abilityBuf = jumpBuf = dodgeBuf = 0;
    if (!shell) { shell = makeCocoon(); G.scene?.add(shell); } shell.visible = true; G.audio?.play?.(WRAP[kind], { pos }); events.emit('player:wrapped', { kind, n });
  }
  function unwrap(quiet) { if (!wrapN && !shell?.visible) return; wrapN = 0; if (shell) shell.visible = false; if (quiet) return; wrapFree = 4; iframes = Math.max(iframes, 0.6); stun = 0; center(c); G.vfx?.burst?.(wrapKind === 'web' ? 'dust' : wrapKind, c, { color: wrapKind === 'web' ? 0xe8f2f5 : undefined, count: 26, scale: 1.4 }); G.vfx?.shake?.(0.2, 0.2); events.emit('player:unwrapped', {}); }
  function updateWrap(dt, inp) {
    wrapFree = tick(wrapFree, dt); wrapHit = tick(wrapHit, dt); if (!wrapN) return;
    const tear = inp.pressed('attack'); wrapT -= dt; stun = Math.max(stun, dt * 2); attackBuf = heavyBuf = abilityBuf = jumpBuf = dodgeBuf = 0;
    if (tear) { wrapN--; wrapHit = 0.16; G.audio?.play?.(WRAP[wrapKind], { pos, volume: 0.6 }); center(c); G.vfx?.burst?.(wrapKind === 'web' ? 'dust' : wrapKind, c, { color: wrapKind === 'web' ? 0xe8f2f5 : undefined, count: 8, scale: 0.6 }); }
    if (!wrapN || wrapT <= 0) { unwrap(); attackBuf = 0; return; }
    if (shell) { shell.position.copy(pos); shell.position.x += Math.sin(time * 90) * wrapHit * 0.4; shell.rotation.set(Math.sin(time * 70) * wrapHit * 0.5, yaw, Math.cos(time * 60) * wrapHit * 0.5); shell.userData.set(wrapN / wrapMax, wrapKind); }
  }
  /** What an attack leaves behind when it lands. */
  function afflict(kind) {
    if (!alive) return;
    if (WRAP[kind]) wrap(kind, kind === 'stone' ? 5 : kind === 'web' ? 4 : 3);
    else if (kind === 'fire') { if (!burnN) burnT = 1; burnN = Math.max(burnN, 4); say('Burning'); }
    else if (kind === 'poison') { if (!poisonN) poisonT = 1; poisonN = 6; say('Poisoned: slower and losing life'); }
    else if (kind === 'shock') { if (!wrapN) interrupt(0.75); G.vfx?.burst?.('spark', center(c), { color: 0xb9a2ff, count: 20 }); say('Shocked'); }
    else if (kind === 'void') { energy = Math.max(0, energy - maxEnergy() * 0.5); slowT = Math.max(slowT, 1.5); say('Drained of energy'); }
  }
  function updatePoison(dt) {
    if (!poisonN) return; slowT = Math.max(slowT, 0.1); if ((poisonT -= dt) > 0) return;
    poisonT += 1; poisonN--; const n = Math.max(1, Math.round(maxHp() * 0.012)); popup(n, 'player'); G.vfx?.burst?.('fire', c.copy(pos).setY(pos.y + 0.8), { color: 0x7dff3a, scale: 0.3, count: 5 }); loseHp(n, {});
  }
  function takeDamage(raw, o = {}) {
    if (!alive || (G.state && G.state !== 'playing')) return 'dodged';
    if (iframes > 0 || grace > 0 || mantle.on) return 'dodged';
    raw = Math.max(0, num(raw, 0));
    const at = o.attacker;
    if (o.dir && Number.isFinite(o.dir.x + o.dir.z)) d.copy(o.dir).setY(0); else if (at?.pos) d.subVectors(pos, at.pos).setY(0); else d.set(0, 0, 0);
    if (d.lengthSq() > 1e-6) d.normalize();
    const frontal = d.lengthSq() < 0.5 || -(d.x * Math.sin(yaw) + d.z * Math.cos(yaw)) > 0.1;
    let dmg = num(G.rpg.mitigate(raw, at?.level ?? G.rpg.level), raw), kb = num(o.knockback, o.heavy ? 8 : 3), blocked = false;
    combatT = 0;
    if (blocking && frontal && !o.unblockable) {
      if (parryReady && blockT <= PARRY_WINDOW) {
        iframes = Math.max(iframes, 0.25); hitStop = 0.09; energy = Math.min(maxEnergy(), energy + 12); stamina = Math.min(maxStamina(), stamina + 15); exhausted = false;
        begin('parry', 'parry', 0.35, Math.atan2(-d.x, -d.z)); attackBuf = 0;
        c.copy(pos).addScaledVector(d, -0.7).setY(pos.y + 1.25);
        G.vfx?.burst?.('parry', c, { color }); G.vfx?.shake?.(0.15, 0.15);
        events.emit('player:parry', { pos: c.clone(), attacker: at || null });
        return 'parried';
      }
      const cost = o.heavy ? COST.blockHeavy : COST.block;
      const held = stamina >= cost * 0.5; spend(cost); blocked = true;
      if (held) { dmg *= o.heavy ? 0.6 : 0.4; kb *= 0.4; } else { dmg *= 0.8; exhausted = true; }
      c.copy(pos).addScaledVector(d, -0.6).setY(pos.y + 1.2); G.vfx?.burst?.('spark', c, {});
      if (!held) interrupt(0.8, 'hit'); // guard break
    }
    vel.x += d.x * kb; vel.z += d.z * kb; pushT = 0.18;
    iframes = blocked ? 0.12 : 0.4;
    loseHp(dmg, { blocked, attacker: at });
    if (!blocked && dmg >= 1) { model.hitFlash?.(); G.render?.pulse?.('damage', clamp(dmg / maxHp() * 3, 0.25, 1)); popup(dmg, 'player'); G.vfx?.shake?.(o.heavy ? 0.4 : 0.16, 0.2); }
    if (alive && !blocked) {
      if (o.root) rootT = o.root; // held in place: can still turn, attack, block and cast
      const armored = action?.kind === 'charge' || (action?.kind === 'attack' && action.name === 'heavy');
      if (o.heavy || (dmg > maxHp() * 0.2 && stunImmune <= 0 && !armored)) { climbCd = 0.4; interrupt(o.heavy ? 0.55 : 0.32); } else if (!action && !climbing) model.play('hit', 0.28);
    }
    return blocked ? 'blocked' : 'hit';
  }
  function fallRespawn() {
    const y = respawnPoint.yaw; place(respawnPoint.pos, y); grace = MAX_FALL_GRACE;
    G.render?.pulse?.('damage', 0.7); loseHp(maxHp() * 0.25);
  }

  // ---- placement
  function place(p, y) {
    pos.copy(p); const g = physics.groundAt(p.x, p.z, p.y + 0.8, 0.25).y; if (p.y < g || p.y - g < 1.5) pos.y = g + 0.02;
    vel.set(0, 0, 0); body.onGround = true; body.ground = null; body.coyote = 0; body.landSpeed = 0; // grounded: snaps instead of a landing thud
    cancel(); climb = null; climbing = false; mantle.on = false; unwrap(true); stun = rootT = burnN = poisonN = 0; blocking = false; lock = null; pushT = 0; airT = 0; airJumps = 1; airDodge = 1; jumpBuf = dodgeBuf = attackBuf = heavyBuf = abilityBuf = 0; hitStop = 0; hazardT = 0;
    setYaw(num(y, 0)); camYaw = yaw; camPitch = 0.22; snapCam = true;
    syncModel(0); model.resetCape?.();
  }
  function syncModel(dt) {
    model.object.position.copy(pos); model.object.rotation.y = yaw;
    if (alive) {
      const p = syncModel.p || (syncModel.p = {});
      p.grounded = body.onGround || airT < 0.08; p.vy = vel.y; p.climbing = climbing; p.climbPhase = climbPhase; p.blocking = blocking; p.sprinting = sprinting;
      model.setPose?.(p);
      const sp = climbing || mantle.on ? 0 : Math.hypot(vel.x, vel.z);
      // second argument: travel direction relative to the facing, for strafing while locked on or blocking
      model.setLocomotion(body.onGround && action?.kind !== 'dodge' ? sp : 0, sp > 0.3 ? wrapAngle(Math.atan2(vel.x, vel.z) - yaw) : 0);
    } else model.setLocomotion(0);
    model.update(dt);
  }

  // ---- climbing
  const latchMv = { x: 0, y: 0 };
  function startClimb(cl, mv) {
    // grabbed with a key other than W (camera not behind the hero): that key keeps meaning "up" until it changes
    latch = mv.y < 0.5 ? latchMv : null; latchMv.x = mv.x; latchMv.y = mv.y;
    climb = cl; climbing = true; cancel(); blocking = false; sprinting = false; vel.set(0, 0, 0); body.onGround = false; body.ground = null; body.coyote = 0; climbPush = 0; airJumps = 1; airDodge = 1; jumpBuf = 0;
  }
  function stopClimb(cd = 0.35) { climb = null; climbing = false; climbCd = cd; airT = 0; }
  const UPWARD = { x: 0, y: 1 };
  function updateClimb(dt, mv, inp) {
    if (latch) { if (mv.x * latch.x + mv.y * latch.y > 0.8 * Math.hypot(latch.x, latch.y)) mv = UPWARD; else latch = null; }
    const n = climb.normal, top = climb.center.y + climb.height;
    const sx = n.z, sz = -n.x; // climber's right
    let side = (pos.x - climb.center.x) * sx + (pos.z - climb.center.z) * sz;
    let out = (pos.x - climb.center.x) * n.x + (pos.z - climb.center.z) * n.z;
    const sp = (inp.down('sprint') ? 4.3 : 3.1) * Math.min(1.25, speedMul());
    const lim = Math.max(0, climb.width / 2 - RADIUS * 0.8);
    const ox = side;
    side = clamp(side + mv.x * sp * 0.8 * dt, -lim, lim); out = damp(out, RADIUS + 0.04, 16, dt);
    const dy = mv.y * sp * dt; pos.y += dy;
    climbPhase += (Math.abs(dy) + Math.abs(side - ox)) * (dy < 0 ? -1 : 1); // hero: one hand-over-hand cycle per metre
    pos.x = climb.center.x + sx * side + n.x * out; pos.z = climb.center.z + sz * side + n.z * out;
    setYaw(dampAngle(yaw, Math.atan2(-n.x, -n.z), 16, dt));
    vel.set(0, dt > 0 ? dy / dt : 0, 0);
    stepDist += Math.abs(dy); if (stepDist > 1.1) { stepDist = 0; events.emit('player:step', { surface: 'climb' }); }
    const g = physics.groundAt(pos.x, pos.z, pos.y + 0.35, 0.15);
    if (pos.y >= top - 1.0) { startMantle(top); return; }
    if (g.y >= pos.y - 0.02) { pos.y = g.y; if (mv.y <= 0) { stopClimb(0.2); body.onGround = true; vel.set(0, 0, 0); return; } }
    if (jumpBuf > 0) {
      jumpBuf = 0; stopClimb(0.4); vel.set(n.x * 6.2, 7.2, n.z * 6.2); pushT = 0.25; setYaw(Math.atan2(n.x, n.z)); events.emit('player:jump', {});
    } else if (inp.pressed('dodge') || inp.pressed('block')) { dodgeBuf = 0; stopClimb(0.5); vel.set(n.x * 1.5, 0, n.z * 1.5); }
  }
  function startMantle(top) {
    const n = climb.normal; mantle.on = true; mantle.t = 0; mantle.from.copy(pos);
    // land where there is floor: 1.1 m past the edge, nearer if that is missing
    for (const f of [1.1, 0.8, 0.55]) {
      mantle.to.copy(pos).addScaledVector(n, -(f + RADIUS));
      const y = physics.groundAt(mantle.to.x, mantle.to.z, top + 0.7, 0.2).y; mantle.to.y = Math.max(top, y);
      if (Math.abs(y - top) < 0.7) { mantle.to.y = y; break; }
    }
    climb = null; climbing = false; model.play('mantle', mantle.dur); climbCd = 0.4;
  }
  function updateMantle(dt) {
    mantle.t = Math.min(1, mantle.t + dt / mantle.dur); const t = mantle.t, { from, to } = mantle;
    pos.y = lerp(from.y, to.y + 0.03, smoothstep(0, 0.68, t));
    const k = smoothstep(0.42, 1, t); pos.x = lerp(from.x, to.x, k); pos.z = lerp(from.z, to.z, k); vel.set(0, 0, 0);
    if (t >= 1) { mantle.on = false; body.onGround = true; body.ground = null; body.coyote = 0.1; }
  }

  function jump() {
    if (body.coyote > 0 || body.onGround) {
      const g = body.ground; if (g?.velocity) { vel.x += g.velocity.x; vel.z += g.velocity.z; vel.y = JUMP_V + Math.max(0, g.velocity.y); } else vel.y = JUMP_V;
    } else if (airJumps > 0) {
      // about to touch down: keep the press buffered for a real jump instead of burning the double jump
      const g = physics.groundAt(pos.x, pos.z, pos.y + 0.3, 0.25).y;
      if (vel.y < 0 && pos.y - g < -vel.y * Math.min(jumpBuf, 0.13)) return;
      airJumps--; vel.y = JUMP2_V;
      if (wish.lengthSq() > 0.05) { const s = Math.max(Math.hypot(vel.x, vel.z), RUN * 0.8); vel.x = wish.x * s; vel.z = wish.z * s; }
      G.vfx?.burst?.('magic', pos, { color, count: 10, scale: 0.6 });
    } else return;
    jumpBuf = 0; body.coyote = 0; body.onGround = false; body.ground = null; airT = 1;
    if (action && action.kind !== 'attack') cancel();
    events.emit('player:jump', {});
  }
  function dodge() {
    if (!canSpend() || (!body.onGround && body.coyote <= 0 && airDodge-- <= 0)) { dodgeBuf = 0; return; }
    dodgeBuf = 0; spend(COST.dodge); blocking = false;
    if (wish.lengthSq() > 0.05) dodgeDir.copy(wish).normalize(); else dodgeDir.set(Math.sin(yaw), 0, Math.cos(yaw));
    setYaw(Math.atan2(dodgeDir.x, dodgeDir.z)); begin('dodge', 'dodge', DODGE.time, yaw); iframes = Math.max(iframes, DODGE.iframes);
    if (vel.y < 0) vel.y = 0; if (body.onGround) G.vfx?.burst?.('dust', pos, { scale: 0.7, count: 8 });
    events.emit('player:dodge', {});
  }

  function approach(tx, tz, rate, dt) {
    const dx = tx - vel.x, dz = tz - vel.z, l = Math.hypot(dx, dz), m = rate * dt;
    if (l <= m) { vel.x = tx; vel.z = tz; } else { vel.x += (dx / l) * m; vel.z += (dz / l) * m; }
  }
  const tick = (v, dt) => (v > 0 ? Math.max(0, v - dt) : 0);

  function updateLock(inp) {
    if (lock && (!valid(lock) || lock.pos.distanceTo(pos) > 34)) {
      const dead = !valid(lock); lock = null;
      if (dead) lock = findTarget(13, camYaw, Math.PI * 2);
    }
    if (inp.pressed('lockon')) lock = lock ? null : findTarget(26, camYaw, 1.8);
  }

  // ---- main update
  function update(dt) {
    dt = clamp(num(dt, 0), 0, 0.1); time += dt;
    if (!alive) { // keeps the body falling / animating behind the death screen
      vel.x = damp(vel.x, 0, 6, dt); vel.z = damp(vel.z, 0, 6, dt);
      if (dt > 0 && pos.y > num(G.level?.killY, -50)) physics.moveCharacter(body, dt);
      updateWaves(dt); syncModel(dt); updateMarker(); return;
    }
    const inp = G.input, mv = inp.move;
    // stat changes: keep the ratio (re-equipping must not heal); levelup restores through its event
    const mh = maxHp(); if (maxHpSeen && mh !== maxHpSeen) hp = clamp(hp / maxHpSeen, 0, 1) * mh; maxHpSeen = mh;
    if (hp <= 0) hp = 1;
    energy = clamp(energy, 0, maxEnergy()); stamina = clamp(stamina, 0, maxStamina());

    // timers
    iframes = tick(iframes, dt); grace = tick(grace, dt); stun = tick(stun, dt); stunImmune = tick(stunImmune, dt); rootT = tick(rootT, dt); updateBurn(dt); updatePoison(dt); if (!alive) return; pushT = tick(pushT, dt); climbCd = tick(climbCd, dt); potionCd = tick(potionCd, dt); slowT = tick(slowT, dt); staminaDelay = tick(staminaDelay, dt);
    attackBuf = tick(attackBuf, dt); heavyBuf = tick(heavyBuf, dt); jumpBuf = tick(jumpBuf, dt); dodgeBuf = tick(dodgeBuf, dt); abilityBuf = tick(abilityBuf, dt); combatT += dt;
    for (const id in cooldowns) cooldowns[id] = tick(cooldowns[id], dt);
    if (waveUsed && !cooldowns.wave && --waveUsed) cooldowns.wave = G.rpg.abilities.wave.cooldown;
    if (shield > 0) { shieldT -= dt; if (shieldT <= 0) { endShield(); shield = Math.max(0, shield - maxHp() * 0.5 * dt); } }
    energy = Math.min(maxEnergy(), energy + num(stats().energyRegen, 3) * dt);
    if (staminaDelay <= 0) stamina = Math.min(maxStamina(), stamina + num(stats().staminaRegen, 25) * (blocking ? 0.35 : 1) * dt);
    if (exhausted && stamina > maxStamina() * 0.22) exhausted = false;
    if (combatT > 6 && hp < maxHp()) hp = Math.min(maxHp(), hp + maxHp() * 0.02 * dt);

    // camera-relative wish direction (length = stick deflection)
    const sy = Math.sin(camYaw), cy = Math.cos(camYaw);
    wish.set(sy * mv.y - cy * mv.x, 0, cy * mv.y + sy * mv.x);

    if (inp.pressed('attack')) attackBuf = 0.38;
    if (inp.pressed('heavy')) heavyBuf = 0.38;
    if (inp.pressed('jump')) jumpBuf = 0.15;
    if (inp.pressed('dodge')) dodgeBuf = 0.22;
    for (let i = 1; i < 5; i++) if (inp.pressed('ability' + i)) { abilityBuf = 0.35; abilityId = ['wave', 'nova', 'aegis', 'arrow'][i - 1]; }
    pressGap += dt; if (inp.pressed('block')) { freshBlock = pressGap > 0.35; pressGap = 0; } // holding or mashing F gives no free parries
    updateWrap(dt, inp); updateLock(inp);
    if (inp.pressed('potion') && stun <= 0) tryPotion();

    // hit-stop slows only the hero's animation clock, never the physics
    let adt = dt; if (hitStop > 0) { hitStop = tick(hitStop, dt); adt = dt * 0.08; }

    if (mantle.on) updateMantle(dt);
    else if (climbing) updateClimb(dt, mv, inp);
    else updateFree(dt, adt, inp);

    // hazards and the void
    const lv = G.level;
    if (alive && lv) {
      if (!Number.isFinite(pos.x + pos.y + pos.z + vel.x + vel.y + vel.z + yaw)) { place(respawnPoint.pos, respawnPoint.yaw); grace = 1; } else if (pos.y < num(lv.killY, -50)) fallRespawn();
      else if (grace <= 0) hazards(lv, dt);
    }
    if (alive) G.arena?.hold(pos, vel); updateWaves(dt);
    syncModel(adt); updateMarker();
  }

  function hazards(lv, dt) {
    let dps = 0, kill = false;
    if (!mantle.on) for (const h of lv.hazards || []) if (h.test(pos)) { if (h.instakill) kill = true; dps = Math.max(dps, num(h.dps, 20)); }
    if (kill) { if (lv.hazards.some((h) => h.type === 'lava')) G.vfx?.burst?.('fire', center(c), { scale: 1.6 }); fallRespawn(); return; } // costs 25% health, back to the checkpoint
    if (dps <= 0) { hazardT = 0; return; }
    hazardT -= dt;
    if (hazardT <= 0) { hazardT = 0.4; const n = dps * 0.4; loseHp(n, {}); popup(n, 'player'); G.render?.pulse?.('damage', 0.35); if (alive) model.hitFlash?.(); }
  }

  function updateFree(dt, adt, inp) {
    comboT = action?.kind === 'attack' ? COMBO_WINDOW : tick(comboT, dt); if (comboT <= 0) comboNext = 'attack1';
    const free = stun <= 0;

    // --- advance the current action
    if (action) {
      act.t += adt; const k = act.t / act.dur;
      if (act.kind === 'attack') {
        if (k > 0.24 && k < 0.8) startTrail(); else stopTrail();
        if (valid(act.target) && k < 0.45) act.yaw = yawTo(act.target);
        setYaw(dampAngle(yaw, act.yaw, 22, dt));
        if (!act.hit && k >= 0.5) { act.hit = true; comboNext = ATTACKS[act.name].next; strike(); }
      } else if (act.kind === 'ability') {
        if (act.id === 'wave' || act.id === 'arrow') { if (valid(act.target) && k < 0.5) act.yaw = yawTo(act.target); setYaw(dampAngle(yaw, act.yaw, 24, dt)); }
        if (!act.hit && k >= 0.5) { act.hit = true; fireAbility(act.id); }
      } else if (act.kind === 'parry') setYaw(dampAngle(yaw, act.yaw, 20, dt));
      if (act.kind === 'charge') updateCharge(dt, inp); else if (k >= 1 && alive) cancel();
    }

    // --- start new actions
    const kind = action?.kind, k = action ? act.t / act.dur : 1;
    if (free) {
      const chain = !action || (kind === 'attack' && act.hit && k > 0.68) || (kind === 'ability' && act.hit && k > 0.7) || (kind === 'dodge' && k > 0.7) || (kind === 'parry' && k > 0.25);
      if (dodgeBuf > 0 && kind !== 'dodge' && rootT <= 0) dodge();
      else if (chain) {
        const holdAttack = inp.down('attack') && kind === 'attack' && k > 0.85;
        if (abilityBuf > 0 && tryAbility(abilityId)) abilityBuf = 0;
        else if (heavyBuf > 0) { if (inp.down('heavy') && canSpend()) startCharge(); else if (!startAttack('heavy')) heavyBuf = 0; } else if (attackBuf > 0 || holdAttack) startAttack('light');
      }
      if (jumpBuf > 0 && rootT <= 0 && (!action || (action.kind !== 'dodge' && action.kind !== 'charge')) && !(action?.kind === 'attack' && !act.hit)) jump();
    }

    // --- block
    const wantBlock = free && inp.down('block') && body.onGround && (!action || (action.kind === 'attack' && act.hit && act.t / act.dur > 0.7)) && !exhausted;
    if (wantBlock) {
      if (!blocking) { cancel(); blocking = true; blockT = 0; parryReady = freshBlock; freshBlock = false; } else blockT += dt;
    } else blocking = false;

    // --- horizontal velocity
    const wl = Math.min(1, wish.length()), moving = wl > 0.05 && free && rootT <= 0 && action?.kind !== 'charge', mul = speedMul();
    const busy = action?.kind;
    const canSprint = moving && inp.down('sprint') && !busy && !blocking && !exhausted && stamina > 0;
    if (canSprint && body.onGround) { spend(COST.sprint * dt); staminaDelay = 0.35; }
    sprinting = canSprint && (body.onGround || sprinting);
    let sp = (sprinting ? SPRINT : RUN) * mul * wl, rate = body.onGround ? (moving ? 46 : 58) : 17;
    if (blocking) sp *= 0.42; if (slowT > 0) sp *= 0.5; if (busy === 'drink') sp *= 0.55; if (busy === 'ability' || busy === 'parry') sp *= 0.25;
    if (!free) sp = 0;
    if (pushT > 0) rate = 14;
    if (busy === 'dodge') {
      const q = act.t / act.dur, s = DODGE.speed * mul * (1 - smoothstep(0.45, 1, q) * 0.5);
      vel.x = dodgeDir.x * s; vel.z = dodgeDir.z * s;
    } else if (busy === 'attack' && pushT <= 0) {
      let lx = 0, lz = 0; const q = act.t / act.dur;
      if (q < 0.55) {
        let s = 2.4 * (0.4 + wl);
        if (valid(act.target)) { const gap = Math.hypot(act.target.pos.x - pos.x, act.target.pos.z - pos.z) - (act.target.radius || 0.5) - RADIUS - 0.75; s = clamp(gap / Math.max(0.08, (0.5 - q) * act.dur), 0, 9); }
        lx = Math.sin(act.yaw) * s; lz = Math.cos(act.yaw) * s;
        if (body.onGround && physics.groundAt(pos.x + Math.sin(act.yaw) * 0.8, pos.z + Math.cos(act.yaw) * 0.8, pos.y + 0.5, 0.2).y < pos.y - 1) lx = lz = 0; // never lunge off a ledge
      }
      approach(lx, lz, body.onGround ? 60 : 17, dt);
    } else approach(moving ? (wish.x / wl) * sp : 0, moving ? (wish.z / wl) * sp : 0, rate, dt);

    // --- facing
    if (!busy || busy === 'drink') {
      if (valid(lock) && !sprinting && body.onGround) setYaw(dampAngle(yaw, yawTo(lock), 14, dt));
      else if (blocking) { const t = findTarget(6, camYaw, 2.6); setYaw(dampAngle(yaw, t ? yawTo(t) : camYaw, 14, dt)); }
      else if (moving) setYaw(dampAngle(yaw, Math.atan2(wish.x, wish.z), body.onGround ? 15 : 8, dt));
    }

    // --- grab a climbable face
    if (moving && climbCd <= 0 && (!busy || (busy === 'dodge' && !body.onGround))) {
      const f = a.copy(wish).normalize(), cl = physics.findClimb(pos, f, RADIUS, body.onGround ? 0.3 : 0.5);
      const push = cl ? -(f.x * cl.normal.x + f.z * cl.normal.z) : 0;
      if (cl && push > 0.5 && vel.y < 7.5) { climbPush += dt; if (climbPush > (body.onGround ? 0.07 : 0)) { startClimb(cl, inp.move); return; } } else climbPush = 0;
    } else climbPush = 0;

    // --- bodies push each other apart (dodge passes through)
    if (busy !== 'dodge') for (const e of enemyList()) {
      if (!valid(e) || Math.abs(e.sink) > 1) continue;
      const dx = pos.x - e.pos.x, dz = pos.z - e.pos.z, min = RADIUS + (e.radius || 0.5) * 0.9, l2 = dx * dx + dz * dz;
      if (l2 >= min * min || pos.y > e.pos.y + (e.height || 1.8) || pos.y + HEIGHT < e.pos.y) continue;
      const l = Math.sqrt(l2), nx = l > 1e-3 ? dx / l : Math.sin(yaw + 1), nz = l > 1e-3 ? dz / l : Math.cos(yaw + 1);
      const vn = vel.x * nx + vel.z * nz, want = Math.min(6, (min - l) * 14);
      if (vn < want) { vel.x += (want - vn) * nx; vel.z += (want - vn) * nz; }
    }

    // --- integrate
    const wasGround = body.onGround, vy = vel.y;
    if (busy === 'dodge' && !wasGround && vel.y < 0) vel.y += GRAVITY * dt * 0.6;
    if (rootT > 0) { vel.x = vel.z = 0; vel.y = Math.min(vel.y, 0); }
    if (dt > 0) { vel.x += pullX; vel.z += pullZ; physics.moveCharacter(body, dt); vel.x -= pullX; vel.z -= pullZ; pullX = pullZ = 0; }
    if (body.onGround) {
      if (!wasGround && airT > 0.12) {
        const s = Math.max(body.landSpeed || 0, -vy);
        events.emit('player:land', { speed: s });
        if (s > 6 && !action) model.play('land', s > 15 ? 0.4 : 0.22);
        if (s > 13) { G.vfx?.burst?.('dust', pos, { scale: 1.2 }); G.vfx?.shake?.(clamp(s * 0.012, 0.1, 0.4), 0.2); slowT = 0.22; }
      }
      airT = 0; airJumps = 1; airDodge = 1;
      const v = Math.hypot(vel.x, vel.z);
      if (v > 1 && busy !== 'dodge') { stepDist += v * dt; if (stepDist > (sprinting ? 2.7 : 1.9)) { stepDist = 0; events.emit('player:step', { surface: surface() }); if (sprinting) G.vfx?.burst?.('dust', pos, { count: 3, scale: 0.35 }); } }
    } else airT += dt;
  }

  // ---- camera
  let camYaw = 0, camPitch = 0.22, zoom = 4.7, zoomT = 4.7, dist = 4.7, snapCam = true, fovBase = camera.fov || 60, fovNow = fovBase, idleLook = 9, shoulder = 0.5;
  let cutT = 0, cutDur = 1; // time left of the move out of a cutscene
  const eye = V(), cutPos = V(), cutRot = new THREE.Quaternion(), eyeRot = new THREE.Quaternion();
  const follow = V(), head = V(), pivot = V(), view = V(), ray = V(), side = V();
  /** Free distance from `from` along unit `dir`, with a margin. */
  function sweep(from, dir, len, margin) {
    const h = physics.raycast(from, dir, len + margin, true); if (!h) return len;
    let t = h.dist;
    if (!h.collider) { // terrain is sampled coarsely by the raycast: refine so the camera does not jitter
      let lo = Math.max(0, h.dist - 0.25), hi = h.dist + 0.25;
      for (let i = 0; i < 5; i++) { const m = (lo + hi) / 2; if (from.y + dir.y * m < physics.heightAt(from.x + dir.x * m, from.z + dir.z * m)) hi = m; else lo = m; }
      t = lo;
    }
    return clamp(t - margin, 0, len);
  }
  function updateCamera(dt) {
    dt = clamp(num(dt, 0), 0, 0.1);
    const inp = G.input, L = inp?.look, playing = !G.state || G.state === 'playing';
    const lx = playing && L ? num(L.x, 0) : 0, ly = playing && L ? num(L.y, 0) : 0;
    idleLook = lx || ly ? 0 : idleLook + dt;
    const fight = alive && !climbing && !mantle.on && !!G.enemies?.boss?.active && G.enemies.boss.alive;
    if (playing && inp?.wheel) zoomT = clamp(zoomT + inp.wheel * 0.7, 2.6, 9);
    zoom = damp(zoom, zoomT, 10, dt);
    let want = zoom; if (fight && !valid(lock)) want += 1.4; // room to see the boss
    if (valid(lock) && alive) {
      const dx = lock.pos.x - pos.x, dz = lock.pos.z - pos.z, h = Math.hypot(dx, dz), dy = lock.pos.y + (lock.height || 1.8) * 0.5 - (pos.y + 1.4);
      if (h > 0.6) camYaw = dampAngle(camYaw, Math.atan2(dx, dz), 7, dt);
      camPitch = damp(camPitch, clamp(0.24 - Math.atan2(dy, Math.max(h, 2)) * 0.55, -0.5, 0.75), 5, dt);
      want += clamp(((lock.height || 1.8) - 2) * 0.55, 0, 2.4);
    } else {
      camYaw = wrapAngle(camYaw - lx); camPitch = clamp(camPitch + ly, -1.0, 1.3);
      if (climbing) {
        want += 0.9;
        if (idleLook > 0.6) { camYaw = dampAngle(camYaw, Math.atan2(-climb.normal.x, -climb.normal.z), 2.6, dt); camPitch = damp(camPitch, -0.28, 2.2, dt); }
      } else if (mantle.on && idleLook > 0.6) camPitch = damp(camPitch, 0.2, 4, dt);
      else if (!alive) { camYaw = wrapAngle(camYaw + dt * 0.18); camPitch = damp(camPitch, 0.5, 1.2, dt); }
    }
    // follow point: tight horizontally, softer vertically so steps and stairs do not shake the view
    if (snapCam) follow.copy(pos);
    else {
      follow.x = damp(follow.x, pos.x, 20, dt); follow.z = damp(follow.z, pos.z, 20, dt); follow.y = damp(follow.y, pos.y, body.onGround || climbing ? 11 : 15, dt);
      follow.y = clamp(follow.y, pos.y - 1.3, pos.y + 1.3);
      const ex = follow.x - pos.x, ez = follow.z - pos.z, e = Math.hypot(ex, ez); if (e > 1) { follow.x = pos.x + ex / e; follow.z = pos.z + ez / e; }
    }
    const cp = Math.cos(camPitch); view.set(Math.sin(camYaw) * cp, -Math.sin(camPitch), Math.cos(camYaw) * cp);
    side.set(-Math.cos(camYaw), 0, Math.sin(camYaw)); // screen right
    head.copy(follow); head.y += 1.55;
    const under = physics.heightAt(head.x, head.z) + 0.4; if (head.y < under) head.y = under;
    shoulder = damp(shoulder, sweep(head, side, climbing ? 0.2 : 0.5, 0.25), 12, dt);
    pivot.copy(head).addScaledVector(side, shoulder);
    ray.copy(view).negate();
    const freeD = Math.max(0.35, sweep(pivot, ray, want, 0.28));
    if (snapCam) dist = freeD; else dist = freeD < dist ? damp(dist, freeD, 30, dt) : damp(dist, freeD, 5, dt);
    if (dist > freeD + 0.25) dist = freeD + 0.25;
    camera.position.copy(pivot).addScaledVector(ray, dist);
    const floor = physics.heightAt(camera.position.x, camera.position.z) + 0.3; if (camera.position.y < floor) camera.position.y = floor;
    aim.copy(pivot).addScaledVector(view, 6); // look past the hero so the clamp above never flips the view
    camera.up.copy(UP); camera.lookAt(aim);
    cutT = snapCam ? 0 : Math.max(0, cutT - dt);
    if (cutT > 0) { const k = smoothstep(0, 1, 1 - cutT / cutDur); camera.position.lerpVectors(cutPos, eye.copy(camera.position), k); camera.position.y += Math.sin(Math.PI * k) * 1.2; camera.quaternion.slerpQuaternions(cutRot, eyeRot.copy(camera.quaternion), k); }
    const sh = G.vfx?.shakeOffset; if (sh && G.settings?.shake !== false && Number.isFinite(sh.x + sh.y + sh.z)) camera.position.add(sh);
    const fov = fovBase + (sprinting && Math.hypot(vel.x, vel.z) > RUN ? 7 : action?.kind === 'dodge' ? 3 : 0);
    fovNow = snapCam ? fovBase : damp(fovNow, fov, 6, dt);
    if (Math.abs(camera.fov - fovNow) > 0.01) { camera.fov = fovNow; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    model.object.visible = dist > 0.75; // never look through the inside of the hero
    snapCam = false;
  }

  // ---- events
  const offs = [
    events.on('equip', refreshVisuals), events.on('skin', refreshVisuals), events.on('inventory:change', refreshVisuals),
    events.on('levelup', () => { if (!alive) return; maxHpSeen = maxHp(); hp = maxHpSeen; energy = maxEnergy(); stamina = maxStamina(); exhausted = false; G.vfx?.burst?.('levelup', pos, {}); G.render?.pulse?.('levelup', 1); if (!action && !climbing && !mantle.on && body.onGround && !blocking) model.play('levelup', 0.9); }),
    events.on('checkpoint', ({ index }) => { const cp = G.level?.checkpoints?.[index]; if (cp) { respawnPoint.pos.copy(cp.pos); respawnPoint.yaw = num(cp.yaw, yaw); } }),
    events.on('enemy:hit', ({ amount }) => {
      const ls = lifesteal(); if (!alive || ls <= 0 || hp >= maxHp()) return;
      const n = Math.min(num(amount, 0) * ls, maxHp() * 0.08); hp = Math.min(maxHp(), hp + n); healAcc += n;
      if (healAcc >= Math.max(5, maxHp() * 0.04)) { popup(healAcc, 'heal'); healAcc = 0; }
    }),
  ];

  const api = {
    get waveCharges() { return waveMax() - waveUsed; }, get waveMax() { return waveMax(); },
    pos, vel, body, model, cooldowns, respawnPoint, radius: RADIUS, height: HEIGHT,
    get yaw() { return yaw; }, set yaw(v) { setYaw(num(v, yaw)); },
    get hp() { return hp; }, set hp(v) { hp = clamp(num(v, hp), 0, maxHp()); }, get maxHp() { return maxHp(); },
    get energy() { return energy; }, set energy(v) { energy = clamp(num(v, energy), 0, maxEnergy()); },
    get stamina() { return stamina; }, set stamina(v) { stamina = clamp(num(v, stamina), 0, maxStamina()); },
    get shield() { return shield; }, get alive() { return alive; },
    get camYaw() { return camYaw; }, set camYaw(v) { camYaw = wrapAngle(num(v, camYaw)); },
    get camPitch() { return camPitch; }, set camPitch(v) { camPitch = clamp(num(v, camPitch), -1, 1.3); },
    get lockTarget() { return lock; }, get blocking() { return blocking; }, get sprinting() { return sprinting; }, get climbing() { return climbing || mantle.on; },
    get rooted() { return rootT > 0; }, get dodging() { return action?.kind === 'dodge'; }, get invulnerable() { return iframes > 0 || grace > 0 || mantle.on; }, get action() { return action ? act.name : null; },
    /** Places the hero (also the fall-respawn point until a checkpoint is reached) and revives with full vitals if dead. */
    spawn(p, y = 0) {
      const revive = !alive || !maxHpSeen; respawnPoint.pos.copy(p); respawnPoint.yaw = y;
      clearWaves(); later.length = 0; shieldUp = false;
      refreshVisuals(); alive = true; if (revive) api.restore();
      place(p, y); grace = 1; model.setDissolve?.(0); model.object.visible = true;
      if (revive) model.play('land', 0.25); // leaves the held death pose
    },
    update, updateCamera, takeDamage, burn, afflict,
    /** Presses left until the hero is free of the silk, stone or ice, or 0. */
    get wrapped() { return wrapN; }, get wrapKind() { return wrapKind; }, get poisoned() { return poisonN > 0; }, mire() { slowT = Math.max(slowT, 0.25); }, pull(x, z) { pullX += x; pullZ += z; },
    /** Cutscenes: the hero stops what they are doing, stands still and faces p. */
    hold(dt, p) { cancel(); stopTrail(); blocking = sprinting = false; lock = null; vel.x = vel.z = 0; physics.moveCharacter(body, dt); setYaw(dampAngle(yaw, Math.atan2(p.x - pos.x, p.z - pos.z), 8, dt)); syncModel(dt); model.object.visible = true; },
    /** The finisher moves the hero by hand. */
    puppet(dt, at, y) { action = null; stopTrail(); blocking = sprinting = false; lock = null; pos.copy(at); vel.set(0, 0, 0); body.onGround = true; airT = 0; setYaw(y); syncModel(dt); model.object.visible = true; },
    /** Moves the camera from where a cutscene left it to behind the hero, looking at enemy e. */
    takeCamera(e, seconds = 1.3) {
      const dx = e.pos.x - pos.x, dz = e.pos.z - pos.z; cutPos.copy(camera.position); cutRot.copy(camera.quaternion); cutT = cutDur = seconds; follow.copy(pos); dist = zoom; fovNow = camera.fov;
      setYaw(Math.atan2(dx, dz)); camYaw = yaw; camPitch = clamp(-Math.atan2(e.height * 0.5 - 1.6, Math.hypot(dx, dz)), -0.45, 0.1);
    },
    /** Quiet healing, a little every frame. */
    regen(n) { if (alive) hp = Math.min(maxHp(), hp + n); },
    heal(n) {
      n = Math.min(maxHp() - hp, Math.max(0, num(n, 0))); if (!alive || n <= 0) return 0;
      hp += n; events.emit('player:heal', { amount: n }); G.vfx?.burst?.('heal', center(c), {}); popup(n, 'heal'); G.render?.pulse?.('heal', 0.6); return n;
    },
    kill: die,
    /** Full hp / energy / stamina, cooldowns cleared; does not move the hero. */
    restore() { maxHpSeen = maxHp(); hp = maxHpSeen; energy = maxEnergy(); stamina = maxStamina(); shield = 0; exhausted = false; for (const k in cooldowns) cooldowns[k] = 0; waveUsed = 0; alive = true; },
    refreshVisuals,
    dispose() { for (const f of offs) f(); clearWaves(); trail?.dispose?.(); G.scene.remove(model.object); if (marker) { G.scene.remove(marker); marker.material.dispose(); } model.dispose?.(); },
  };
  return api;
}
