// Attack patterns of the last bosses: Kitsune, Medusa, the Archmage, the dragon and the hydra.
// x carries the helpers of enemies.js, so every strike uses the same telegraphs, projectiles and hit rules as the older bosses.
import * as THREE from 'three';
import { clamp, lerp } from './util.js';

const V3 = THREE.Vector3, DEG = Math.PI / 180, TAU = Math.PI * 2;
/** what each element looks like and what it does to the hero */
const EL = {
  fire: { fx: 'fire', color: 0xff6a1a, status: 'fire', proj: 'fireball', sound: 'fire_cast', spikeFx: 'ember' }, ice: { fx: 'ice', color: 0x6fd8ff, status: 'ice', proj: 'iceshard', sound: 'ice_hit', spikeFx: 'ice' },
  shock: { fx: 'magic', color: 0xc9a8ff, status: 'shock', proj: 'fireball', sound: 'nova', spikeFx: 'star' }, poison: { fx: 'magic', color: 0x7dff3a, status: 'poison', proj: 'fireball', sound: 'enemy_spawn', spikeFx: 'sting' }, void: { fx: 'magic', color: 0x9a3cff, status: 'void', proj: 'fireball', sound: 'blink', spikeFx: 'star' },
};
const KINDS = Object.keys(EL);

export function summitPatterns(x) {
  const { G, P, rnd, rand, begin, string, zone, wave, ringOf, rain, lob, fan, puddle, riftstep, flight, aim, muzzleOf, inArena, advance, turnNow, facePlayer, steer, stop, toPlayer, dir, anim, sound, burst, shake, playerOk, spawnProjectile, bolt, phantoms, groundY, telegraph, now, beat } = x;
  const c = new V3(), v = new V3(), hero = () => G.player.pos, arena = () => x.level().boss.arena, fx = () => x.fx();
  /** zone options of an element; shock also draws its lightning */
  const el = (k, o = {}) => { const e = EL[k]; return { fx: e.fx, color: e.color, tint: e.color, status: e.status, sound: e.sound, heavy: false, knockback: 3, onStrike: k === 'shock' ? (z) => bolt(new V3(z.pos.x + rnd(-2, 2), z.pos.y + 13, z.pos.z + rnd(-2, 2)), z.pos.clone()) : undefined, ...o }; };
  /** where the hero will be in d seconds if they keep running, k = how sure she is */
  const ahead = (e, d, k = 0.5, out = c) => { const p = hero(), u = G.player.vel; return inArena(e, out.set(p.x + (u ? u.x * d * k : 0), e.pos.y, p.z + (u ? u.z * d * k : 0)), 0.6); };
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const cone = (e, r, a, d, mult, o = {}) => zone(e, { pos: e.pos, shape: 'cone', radius: r, angle: a * DEG, yaw: e.yaw, delay: d, mult, sound: 'swing', ...o });
  const line = (e, L, w, d, mult, o = {}) => zone(e, { pos: e.pos, shape: 'line', radius: w, length: L, yaw: e.yaw, delay: d, mult, knockback: 7, ...o });
  /** straight dash along a marked line; use with the tick below */
  const dash = (e, at, d, w, mult, o = {}) => { const speed = o.speed ?? 28, L = Math.min(arena().radius * 1.25, 6 + toPlayer(e)); line(e, L, w, d, mult, { atk: at, sound: 'charge', step: 2.6, ...o, onStrike: (z) => { at.data.dash = L / speed; at.data.v = speed; o.onStrike?.(z); } }); return d + L / speed + 0.08; };
  const dashing = (e, at, dt) => { const D = at.data; if ((D.dash = (D.dash || 0) - dt) > 0) { e.mv.set(Math.sin(e.yaw) * D.v, 0, Math.cos(e.yaw) * D.v); return true; } D.dash = 0; e.mv.multiplyScalar(0.5); return false; };
  /** breath that sweeps across the front: a cloud from the mouth and cones that burn one after another */
  function breath(e, def, o) {
    const m = fx().breath[0], n = o.steps, step = o.gap, side = rand() < 0.5 ? -1 : 1, T0 = 0.75, y0 = e.yaw, y = (t) => y0 + side * (o.arc * DEG) * (clamp((t - T0) / (n * step)) - 0.5); anim(e, 'cast', T0 * 2 + 0.4); sound('fire_cast', e.pos); const cues = []; m.userData.tint(el(o.kind).color);
    for (let i = 0; i < n; i++) cues.push([i * step, (at) => zone(e, { pos: e.pos, shape: 'cone', radius: o.reach, angle: ((o.arc / n) * 1.25 + 7) * DEG, yaw: y(T0 + (i + 0.5) * step), delay: T0, mult: o.mult, atk: at, ...el(o.kind, { sound: i % 2 ? null : 'fire_cast', shake: 0.12, ...o.zone }) })]);
    const T = T0 + n * step, a = begin(e, def, cues, T + 0.35, (at, dt) => { stop(e, dt); e.yaw = y(at.t); if (at.t > T0 && !at.data.held) { at.data.held = true; anim(e, 'cast', 0.01); anim(e, 'cast', (T - T0) * 2.6); } const k = clamp((at.t - T0 + 0.2) / 0.25) * clamp((T + 0.2 - at.t) / 0.3); m.visible = k > 0; if (k > 0) { muzzleOf(e, v); m.position.copy(v); m.rotation.y = e.yaw; m.userData.set(now(), k * 0.7, v.y - e.pos.y); } }); a.turn = false;
  }

  const FOX = 0x4ab8ff, UP = new V3(0, 1, 0);
  /** the tip of her tail i, in the world */
  const tail = (e, i, out) => { const o = e.model.object; e.tips ??= Array.from({ length: 9 }, (_, k) => o.getObjectByName(`t${k}e`)); return e.tips[i] ? e.tips[i].getWorldPosition(out) : out.copy(e.pos).setY(e.pos.y + 4); };

  const SETS = {
    /* ------------------------------------------------ Kitsune: quick, never where she was */
    kitsune: [
      { name: 'tailwhirl', min: 0, max: 9, dur: 1.3, recover: 1.0, w: 5, run(e, def) { // the body only carries the tails: a full turn that sweeps the ground, then all nine come down over her head
        string(e, def, 2 + e.phase, (i, d, at) => { const D = at.data; D.spin = 0; if (i % 2 === 0) { D.spin = Math.PI / d; anim(e, 'attack2', d * 2); zone(e, { pos: e.pos, radius: 6.4, delay: d, mult: 0.85, atk: at, knockback: 8, shake: 0.2, sound: 'swing_heavy', onStrike: () => { for (let k = 0; k < 9; k++) burst('magic', tail(e, k, v), { color: FOX, count: 5 }); } }); return; } turnNow(e); anim(e, 'slam', d * 2); const l = clamp(toPlayer(e), 3, 9); zone(e, { pos: c.set(e.pos.x + dir.x * l, e.pos.y, e.pos.z + dir.z * l), radius: 2.9, delay: d, mult: 1.0, atk: at, big: true, spike: 2.4, spikeFx: 'fox', shake: 0.3, knockback: 6 }); },
          (at, dt) => { stop(e, dt); if (at.data.spin) e.yaw += dt * at.data.spin; else if (at.data.w > 0.4 && playerOk()) facePlayer(e, dt, 3); });
      } },
      { name: 'ninetails', min: 0, max: 15, dur: 1.4, recover: 1.2, w: 4, cd: 6, run(e, def) { // nine tails strike the ground one after another, first as a fan, then in no order at all
        const S = 0.21, idx = Array.from({ length: 9 }, (_, i) => i), order = e.phase > 1 ? shuffle(idx) : rand() < 0.5 ? idx : idx.reverse(); turnNow(e); anim(e, 'slam', 1.7); const y0 = e.yaw;
        const cues = order.map((k, i) => [0.1 + i * S, (at) => { if (i % 3 === 2) anim(e, 'slam', 1.1); zone(e, { pos: e.pos, shape: 'line', radius: 0.95, length: 15, yaw: y0 + (k - 4) * 0.27, delay: 0.85, mult: 0.75, atk: at, knockback: 6, spike: 1.6, spikeFx: 'fox', step: 2.4, shake: 0.12, sound: i % 2 ? null : 'slam' }); }]);
        begin(e, def, cues, 0.1 + 9 * S + 0.9).turn = false;
      } },
      { name: 'nineflames', min: 0, max: 40, dur: 3, recover: 1.0, w: 8, cd: 8, run(e, def) { // a blue flame lights up on the tip of every tail, and every tail throws its own
        const held = [], T0 = 1.25, gap = 0.24 - e.phase * 0.03, order = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8]); turnNow(e); anim(e, 'float', 3.6); sound('fire_cast', e.pos); const cues = [];
        for (let i = 0; i < 9; i++) cues.push([0.15 + i * 0.1, () => { const p = spawnProjectile(e, 'fireball', tail(e, i, v), c.set(0, -0.01, 0), { mult: 0.5, scale: 1.5, radius: 0.34, color: FOX, knockback: 3, life: 5, status: 'fire' }); p.passed = true; held[i] = p; burst('magic', p.pos, { color: FOX, count: 8, scale: 0.7 }); }]);
        order.forEach((k, i) => cues.push([T0 + i * gap, () => { const p = held[k]; held[k] = null; if (!p || !playerOk()) return; if (i % 3 === 0) sound('fire_cast', p.pos, { volume: 0.7 }); p.vel.copy(aim(p.pos, 15 + e.phase, 0, i % 3 === 2 ? 0.75 : 0.15, v)); p.passed = false; p.life = 3; p.home = i % 3 === 1 ? 1.1 : 0; burst('magic', p.pos, { color: FOX, count: 10 }); }]));
        begin(e, def, cues, T0 + 9 * gap + 0.4, (at, dt) => { stop(e, dt); if (playerOk()) facePlayer(e, dt, 4); held.forEach((p, i) => p && p.pos.copy(tail(e, i, v))); }).turn = false;
      } },
      { name: 'foxtrail', min: 0, max: 40, dur: 3, recover: 1.1, w: 4, cd: 11, run(e, def) { // runs a circle of blue fire around the hero, then the circle falls inward
        const o = playerOk() ? hero().clone() : e.pos.clone(), A = arena(), R = 7, lim = Math.max(0, A.radius - R - 1.2), l = Math.hypot(o.x - A.center.x, o.z - A.center.z), k = l > lim ? lim / l : 1; o.set(A.center.x + (o.x - A.center.x) * k, e.pos.y, A.center.z + (o.z - A.center.z) * k); const side = rand() < 0.5 ? -1 : 1, T = 2.7; let drop = 0; sound('blink', e.pos);
        const at = begin(e, def, [[1.5, (a) => { zone(e, { pos: o, radius: 5.4, delay: T - 1.5, mult: 1.15, atk: a, big: true, remote: true, shake: 0.5, knockback: 9, sound: 'explosion', status: 'fire', onStrike: () => burst('nova', o, { color: FOX, scale: 2.2 }) }); }]], T + 0.25, (a, dt) => {
          if (a.t > T - 0.35) { stop(e, dt); if (playerOk()) facePlayer(e, dt, 8); return; } const x = e.pos.x - o.x, z = e.pos.z - o.z, d = Math.hypot(x, z) || 1, r = clamp((d - R) / 2.5, -1, 1), tx = z / d * side - x / d * r, tz = -x / d * side - z / d * r, tl = Math.hypot(tx, tz) || 1, sp = 17 * clamp(a.t / 0.3); e.mv.set(tx / tl * sp, 0, tz / tl * sp); e.yaw = Math.atan2(tx, tz);
          if ((drop -= dt) <= 0 && Math.abs(d - R) < 2) { drop = 0.13; zone(e, { pos: e.pos, radius: 1.35, delay: 0.55, mult: 0.45, remote: true, heavy: false, knockback: 2, status: 'fire', color: FOX, fx: 'magic', sound: null, shake: 0, spike: 1.7, spikeFx: 'fox' }); }
        }); at.turn = false; at.data.air = false;
      } },
      { name: 'mirage', copies: true, min: 0, max: 40, dur: 1.4, recover: 1.2, w: 4, cd: 12, run(e, def) { // one fox becomes five; each lights its tails and spits a fan of flame
        const n = Math.min(phantoms.length, 1 + e.phase) + 1, a0 = rnd(0, TAU), real = Math.floor(rand() * n), set = []; sound('blink', e.pos); burst('magic', e.pos, { color: e.def.color, count: 40, scale: 2.4 });
        for (let i = 0; i < n && playerOk(); i++) { const y = a0 + (i / n) * TAU, q = inArena(e, new V3(hero().x + Math.sin(y) * 9, e.pos.y, hero().z + Math.cos(y) * 9), 1.8); burst('magic', c.copy(q).setY(q.y + 1.5), { color: e.def.color, count: 20 }); if (i === real) { e.pos.copy(q); e.px = q.x; e.pz = q.z; e.vel.set(0, 0, 0); set.push(null); continue; } const g = phantoms[set.filter(Boolean).length]; g.pos = q; g.t = 0; g.life = 30; g.go = 0; g.m.object.visible = true; g.m.object.position.copy(q); g.m.object.rotation.y = y + Math.PI; g.m.play('roar', 0.8); set.push(g); }
        const order = shuffle(set.map((_, i) => i)); turnNow(e); e.vyaw = e.yaw; string(e, def, n + 1, (i, d, at) => { if (!i) return 0.55; const g = set[order[i - 1]], who = g ? g.pos : e.pos; if (!playerOk() || g === undefined) return; const y = Math.atan2(hero().x - who.x, hero().z - who.z); if (g) { g.m.object.rotation.y = g.yaw = y; g.m.play('cast', d * 2); } else { turnNow(e); anim(e, 'cast', d * 2); }
          at.cues.push([at.t + d, () => { const from = v.set(who.x + Math.sin(y) * 2.2, who.y + 2.6, who.z + Math.cos(y) * 2.2).clone(), u = aim(from, 16, 0, 0.35, c).clone(); for (const s of [-0.3, -0.1, 0.1, 0.3]) spawnProjectile(e, 'fireball', from, u.clone().applyAxisAngle(UP, s), { mult: 0.55, scale: 1.4, radius: 0.32, color: FOX, knockback: 3, life: 3, status: 'fire' }); burst('magic', from, { color: FOX, count: 16 }); sound('fire_cast', from); if (g) g.life = g.t + 0.4; }]); return d * 0.85; }, (at, dt) => stop(e, dt));
      } },
      { name: 'ninthmoon', min: 0, max: 40, dur: 5, recover: 1.8, w: 7, cd: 26, phase: 2, run(e, def) { // rises on her own fire while nine streams feed a blue star, then lets it fall
        const orb = fx().orb[0], y0 = e.pos.y, up = 4.6, T = 3.0, n = e.phase - 1, to = new V3(), from = new V3(); let mote = 0, shot = null; anim(e, 'float', 3 + n * 2.4); sound('roar', e.pos, { volume: 0.8 }); burst('nova', e.pos, { color: FOX, scale: 1.6 }); shake(0.25, 1.2);
        const cues = []; for (let i = 0; i < n; i++) cues.push([T + i * 2.2, (a) => { if (!playerOk()) return; ahead(e, 1.4, 0.35, to); to.y = groundY(to.x, to.z, y0 + 1.5); from.copy(orb.position); shot = 0; sound('nova', from); shake(0.3, 0.4); zone(e, { pos: to, radius: 6.8, delay: 1.45, mult: 1.6, atk: a, big: true, remote: true, shake: 0.9, knockback: 14, sound: 'explosion', status: 'fire', onStrike: () => { burst('explosion', to, { scale: 2.4, color: FOX }); burst('nova', to, { color: FOX, scale: 3.4 }); wave(e, to, { speed: 10, max: arena().radius * 1.6, mult: 0.7 }); ringOf(e, to, 8.6, 9, { spikeFx: 'fox', status: 'fire', color: FOX }, 2); shot = null; if (i === n - 1) orb.visible = false; a.grow = a.t; } }); }]);
        const at = begin(e, def, cues, T + (n - 1) * 2.2 + 1.9, (a, dt) => {
          const last = a.t > T + (n - 1) * 2.2 + 1.45, k = clamp((a.t - (a.grow || 0.4)) / (a.grow ? 0.75 : T - 0.6)); e.mv.set(0, 0, 0); e.vel.y = clamp(((last ? y0 : y0 + up + Math.sin(a.t * 2.2) * 0.25) - e.pos.y) * 2.6, -9, 7); if (playerOk()) facePlayer(e, dt, 3); if (last) return;
          orb.visible = a.t > 0.5; orb.userData.set(now()); if (shot === null) { orb.position.set(e.pos.x, e.pos.y + 6.6, e.pos.z); orb.scale.setScalar(0.15 + 1.75 * k); } else { shot = Math.min(1, shot + dt / 1.45); orb.position.lerpVectors(from, to, shot * shot); }
          if ((mote -= dt) <= 0 && k < 1) { mote = 0.05; const i = Math.floor(rand() * 9); tail(e, i, v); for (const q of [0.15, 0.5, 0.85]) burst('magic', c.copy(v).lerp(orb.position, q), { color: FOX, count: 2, scale: 0.6 }); }
        }); at.turn = false; at.data.fly = at.data.air = true; e.flying = true;
      } },
      P.leap('moonleap', { radius: 3.7, cd: 5, land: (e, t) => { ringOf(e, t, 5.4, 10, { spikeFx: 'fox', status: 'fire' }, 2); } }),
      { name: 'spiritgates', min: 0, max: 40, dur: 1.6, recover: 1.0, w: 4, cd: 13, phase: 2, run(e, def) { // the arena is cut into lanes: every second one burns, then the others, then crossways
        anim(e, 'roar', 1.4); const A = arena(), R = A.radius, y0 = rnd(0, TAU), n = 1 + e.phase; string(e, def, n, (i, d) => { const y = y0 + (i > 1 ? Math.PI / 2 : 0), sx = Math.cos(y), sz = -Math.sin(y), T = Math.max(0.75, d); anim(e, i % 2 ? 'slam' : 'cast', T * 2); for (let k = -4; k <= 4; k++) if ((k + i) % 2 === 0) { const o = k * R / 4.5; zone(e, { pos: c.set(A.center.x + sx * o - Math.sin(y) * R, e.pos.y, A.center.z + sz * o - Math.cos(y) * R), shape: 'line', radius: R / 9.6, length: R * 2, yaw: y, delay: T, mult: 0.8, remote: true, knockback: 3, step: 4.5, shake: k ? 0 : 0.2, sound: k > -3 ? null : 'nova', status: 'fire' }); } return T; });
      } },
      P.summon('pack', 2, { cd: 26 }),
    ],

    /* ------------------------------------------------ Medusa: stone, venom, and a spear that comes twice */
    medusa: [
      { name: 'trident', min: 0, max: 9, dur: 1.3, recover: 1.1, w: 5, run(e, def) { // thrust, thrust, sweep; the last thrust is thrown out far
        const n = 3 + e.phase; string(e, def, n, (i, d, at) => { turnNow(e); const last = i === n - 1, sw = i % 3 === 2; anim(e, last ? 'charge' : sw ? 'attack2' : 'attack1', d * 2); if (last) return dash(e, at, d, 1.4, 1.2, { heavy: true }); if (sw) cone(e, 6.6, 165, d, 0.9, { atk: at, knockback: 5 }); else line(e, 9.5, 1.0, d, 0.8, { atk: at, knockback: 4, sound: 'swing' }); }, (at, dt) => dashing(e, at, dt) || advance(e, dt, 5.5));
      } },
      { name: 'gaze', min: 1.5, max: 40, dur: 1.6, recover: 0.9, w: 5, cd: 11, run(e, def) { // her eyes follow the hero, hold still for a heartbeat, and turn what they see to stone
        string(e, def, e.phase, (i, d, at) => { const T = Math.max(0.5, d), track = 0.85, half = 21; anim(e, 'roar', (track + T) * 1.6); sound('alert', e.pos); at.data.track = track; at.data.glow = track + T; at.cues.push([at.t + track, () => { if (!playerOk()) return; zone(e, { pos: e.pos, shape: 'cone', radius: 17, angle: half * 2 * DEG, yaw: e.yaw, delay: T, mult: 0.5, atk: at, heavy: false, knockback: 0, remote: true, status: 'stone', fx: 'stone', shake: 0.3, sound: 'stone_crumble', tint: e.def.color }); }]); return track + T + 0.1; },
          (at, dt) => { stop(e, dt); const D = at.data; if ((D.track -= dt) > 0 && playerOk()) facePlayer(e, dt, 9); if ((D.glow = (D.glow || 0) - dt) > 0 && rand() < dt * 30) { muzzleOf(e, v); burst('magic', v, { color: 0x9dff4a, scale: 0.5, count: 4 }); } });
      } },
      { name: 'snakestorm', min: 2, max: 40, dur: 1.4, recover: 0.9, w: 3, cd: 8, run(e, def) { // the snakes in her hair spit at will
        string(e, def, 3 + e.phase * 2, (i, d) => { if (!playerOk()) return; if (i % 2 === 0) anim(e, 'cast', 0.9); turnNow(e); if (i % 4 === 3) fan(e, 'fireball', 5, 0.95, 14, 0.5, { color: 0x7dff3a, scale: 1.1, status: 'poison' }); else { muzzleOf(e, v); const from = v.clone(), u = aim(from, 11, 0, 0.2, v).clone().applyAxisAngle(c.set(0, 1, 0), rnd(-0.6, 0.6)); spawnProjectile(e, 'fireball', from, u, { mult: 0.5, scale: 1.2, radius: 0.28, color: 0x7dff3a, home: 2, knockback: 2, life: 3, status: 'poison' }); sound('enemy_spawn', from, { volume: 0.5 }); } return d * 0.5; }, (at, dt) => advance(e, dt, 4));
      } },
      { name: 'coil', min: 0, max: 7, dur: 1.3, recover: 1.0, w: 4, cd: 6, run(e, def) { // the tail comes round, and round again wider or tighter
        string(e, def, 1 + e.phase, (i, d, at) => { anim(e, i % 2 ? 'attack2' : 'slam', d * 2); at.data.spin = 1 / d; const outer = i % 2 === 1; if (outer) { for (let k = 0; k < 10; k++) { const a = k / 10 * TAU; zone(e, { pos: c.set(e.pos.x + Math.sin(a) * 7.4, e.pos.y, e.pos.z + Math.cos(a) * 7.4), radius: 2.5, delay: d, mult: 0.9, atk: at, knockback: 6, shake: k ? 0 : 0.25, sound: k ? null : 'swing_heavy' }); } } else zone(e, { pos: e.pos, radius: 5.4, delay: d, mult: 0.95, atk: at, big: true, knockback: 8, shake: 0.25, sound: 'swing_heavy' }); }, (at, dt) => { stop(e, dt); e.yaw += dt * 5 * (at.data.spin || 1); });
      } },
      { name: 'venompools', min: 0, max: 40, dur: 1.5, recover: 0.8, w: 3, cd: 11, run(e, def) { // venom rains down and stays
        anim(e, 'cast', 1.5); const n = 4 + e.phase; begin(e, def, [[0.7, () => { for (let i = 0; i < n && playerOk(); i++) { const a = rnd(0, TAU), r = i ? rnd(2.8, 8) : 0; inArena(e, c.set(hero().x + Math.sin(a) * r, e.pos.y, hero().z + Math.cos(a) * r), 1); lob(e, 'fireball', c.clone(), 0.85 + i * 0.09, 1.6, 0.35, { color: 0x7dff3a, size: 1.2, big: false, heavy: false, knockback: 1, fx: 'magic', shake: 0.05, sound: i ? null : 'slam', status: 'poison', onStrike: (z) => venom(e, z.pos, 1.8, 6) }); } }]], 1.5);
      } },
      { name: 'gallery', min: 0, max: 40, dur: 1.6, recover: 1.0, w: 4, cd: 13, phase: 2, run(e, def) { // rings of stone close in on the hero; the way out is always somewhere else
        anim(e, 'slam', 1.6); sound('stone_crumble', e.pos); const n = 2 + e.phase; string(e, def, n, (i, d) => { if (!playerOk()) return; if (i % 2) anim(e, 'cast', d * 2); const p = hero(), a0 = rnd(0, TAU), m = 12, T = Math.max(0.65, d); for (const R of [2.2, 5.0]) for (let k = 0; k < m; k++) { const a = a0 + (k / m) * TAU; if (k < 3) continue; inArena(e, c.set(p.x + Math.sin(a) * R, e.pos.y, p.z + Math.cos(a) * R), 0); if (R < 3 && k % 2) continue; zone(e, { pos: c, radius: R < 3 ? 1.5 : 1.45, delay: T, mult: 0.75, remote: true, heavy: false, knockback: 3, spike: 2.6, spikeFx: 'marble', shake: 0.04, sound: k === 4 ? 'stone_crumble' : null }); } return T; });
      } },
      P.summon('brood', 2, { cd: 25 }),
    ],

    /* ------------------------------------------------ Archmage: five elements, five ways to suffer */
    archmage: [
      { name: 'staffwork', min: 0, max: 8, dur: 1.3, recover: 1.0, w: 4, run(e, def) { // steps through space and swings a staff that is never the same element twice
        const kinds = shuffle([...KINDS]); string(e, def, 2 + e.phase, (i, d, at) => { if (!playerOk()) return; const k = kinds[i % 5]; if (toPlayer(e) > 5) riftstep(e, e.radius + 2.6); turnNow(e); anim(e, i % 3 === 2 ? 'slam' : i % 2 ? 'attack2' : 'attack1', d * 2); if (i % 3 === 2) zone(e, { pos: e.pos, radius: 5, delay: d, mult: 1.0, atk: at, big: true, ...el(k, { knockback: 9, shake: 0.3 }) }); else cone(e, 6, 130, d, 0.75, { atk: at, ...el(k, { sound: 'swing' }) }); });
      } },
      { name: 'pyre', min: 0, max: 40, dur: 1.5, recover: 0.8, w: 3, cd: 8, run(e, def) { // fire: a volley, and a wall of flame behind it
        string(e, def, 2 + e.phase, (i, d) => { if (!playerOk()) return; turnNow(e); anim(e, 'cast', d * 2); const y = e.yaw, L = arena().radius * 1.5; for (const s of [-1, 0, 1]) zone(e, { pos: e.pos, shape: 'line', radius: 0.8, length: L, yaw: y + s * (i % 2 ? 0.55 : 0.28), delay: d, mult: 0.75, remote: true, ...el('fire', { spike: 1.6, spikeFx: 'fire', step: 2.4, shake: s ? 0 : 0.15, sound: s ? null : 'explosion' }) }); if (e.phase > 1) fan(e, 'fireball', 3, 0.4, 13, 0.45, { status: 'fire', scale: 1.2 }); }, (at, dt) => { stop(e, dt); if (playerOk()) facePlayer(e, dt, 6); });
      } },
      { name: 'glacier', min: 0, max: 40, dur: 1.5, recover: 0.9, w: 3, cd: 9, run(e, def) { // ice: spears grow out of the ground along the hero's path and freeze what they touch
        const n = 3 + e.phase; string(e, def, n, (i, d) => { if (!playerOk()) return; anim(e, 'slam', d * 2); turnNow(e); ahead(e, d, i % 2 ? 0.95 : 0.3); const q = c.clone(); zone(e, { pos: q, radius: 2.5, delay: d, mult: 0.8, remote: true, ...el('ice', { spike: 3.4, big: true, shake: 0.2 }) }); for (let k = 0; k < 4; k++) { const a = rnd(0, TAU); zone(e, { pos: inArena(e, c.set(q.x + Math.sin(a) * 4.2, q.y, q.z + Math.cos(a) * 4.2), 0), radius: 1.3, delay: d + 0.2, mult: 0.6, remote: true, ...el('ice', { spike: 2.2, sound: null }) }); } return d * 0.85; });
      } },
      { name: 'tempest', min: 0, max: 40, dur: 1.5, recover: 0.8, w: 3, cd: 9, run(e, def) { // lightning: strikes that hardly wait
        anim(e, 'roar', 1.6); const n = 7 + e.phase * 3; begin(e, def, rain(e, n, 0.2, 0.62, 1.75, 0.6, { from: 0.7, zone: el('shock', { shake: 0.1 }) }), 0.7 + n * 0.2 + 0.6, (at, dt) => advance(e, dt, 3));
      } },
      { name: 'miasma', min: 0, max: 40, dur: 1.4, recover: 0.8, w: 3, cd: 12, run(e, def) { // poison: seekers that burst into standing clouds
        string(e, def, 2 + e.phase, (i, d) => { if (!playerOk()) return; anim(e, 'cast', d * 1.8); turnNow(e); ahead(e, 0.9, i % 2 ? 0.8 : 0.1); lob(e, 'fireball', c.clone(), d + 0.35, 2.2, 0.55, { color: 0x7dff3a, size: 2, fx: 'magic', heavy: false, knockback: 1, status: 'poison', onStrike: (z) => venom(e, z.pos, 2.5, 7) }); return d * 0.8; }, (at, dt) => advance(e, dt, 3.5));
      } },
      { name: 'voidrift', min: 0, max: 40, dur: 1.6, recover: 0.9, w: 4, cd: 14, run(e, def) { // void: a hole that drinks light, energy and anyone too slow; he keeps casting beside it
        anim(e, 'slam', 1.6); const T = 3.1, m = fx().hole[0], q = playerOk() ? new V3(lerp(arena().center.x, hero().x, 0.6), e.pos.y, lerp(arena().center.z, hero().z, 0.6)) : e.pos.clone(); inArena(e, q, 3); m.position.copy(q); m.visible = true; sound('blink', q);
        const z = zone(e, { pos: q, radius: 4.2, delay: T, mult: 1.1, remote: true, big: true, ...el('void', { knockback: 10, shake: 0.6, sound: 'explosion' }) }), n = 2 + e.phase, kinds = shuffle(['fire', 'ice', 'poison']); z.atk = string(e, def, n, (i, d, at) => { turnNow(e); anim(e, 'cast', d * 2); const k = kinds[i % 3]; if (i) fan(e, EL[k].proj, 3, 0.5, 16, 0.45, { color: EL[k].color, status: k, scale: 1.3 }); return i === n - 1 ? Math.max(d, T + 0.3 - at.t) : d; }, (at, dt) => { stop(e, dt); const t = at.t; m.visible = t < T; if (!m.visible) return; m.userData.set(now(), clamp(t / 0.5) * clamp((T - t) / 0.15), 13); if (t > 0.5 && playerOk()) { const X = q.x - hero().x, Z = q.z - hero().z, l = Math.hypot(X, Z); if (l > 0.4 && l < 13) { const f = (2.8 + 2.4 * t / T) * (1 - l / 26); G.player.pull?.(X / l * f, Z / l * f); } } });
      } },
      { name: 'wheel', min: 0, max: 40, dur: 1.6, recover: 1.2, w: 5, cd: 15, phase: 2, run(e, def) { // all five at once: a wheel of elements around him that turns, stops and turns back
        anim(e, 'roar', 1.4); const n = 3 + e.phase, y0 = rnd(0, TAU), R = arena().radius * 1.3, kinds = shuffle([...KINDS]); string(e, def, n, (i, d, at) => { const T = Math.max(0.7, d), y = y0 + (at.data.y = (at.data.y || 0) + (rand() < 0.5 ? -1 : 1) * TAU / 10); anim(e, i % 2 ? 'slam' : 'cast', T * 2); kinds.forEach((k, j) => zone(e, { pos: e.pos, shape: 'cone', radius: R, angle: 34 * DEG, yaw: y + j * TAU / 5, delay: T, mult: 0.75, remote: true, ...el(k, { shake: j ? 0 : 0.2, sound: j > 1 ? null : EL[k].sound }) })); return T; });
      } },
    ],

    /* ------------------------------------------------ Vharoth: the dragon everyone expected */
    dragon: [
      { name: 'jaws', min: 0, max: 9, dur: 1.3, recover: 1.1, w: 5, run(e, def) { // bite, claw, claw, then the whole weight of him
        const n = 3 + e.phase; string(e, def, n, (i, d, at) => { turnNow(e); const last = i === n - 1; anim(e, last ? 'slam' : i % 2 ? 'attack2' : 'attack1', d * 2); if (last) zone(e, { pos: c.set(e.pos.x + dir.x * 4, e.pos.y, e.pos.z + dir.z * 4), radius: 4.2, delay: d, mult: 1.25, atk: at, big: true, shake: 0.45, knockback: 10, onStrike: (z) => ringOf(e, z.pos, 6, 9, { spikeFx: 'ember', status: 'fire' }, 3) }); else if (i % 2) cone(e, 7, 135, d, 0.8, { atk: at, knockback: 5 }); else line(e, 8.5, 1.5, d, 0.95, { atk: at, sound: 'swing_heavy' }); }, (at, dt) => advance(e, dt, 6));
      } },
      { name: 'firebreath', min: 1, max: 40, dur: 2, recover: 1.1, w: 5, cd: 8, run(e, def) { turnNow(e); breath(e, def, { kind: 'fire', arc: 130, steps: 7, gap: 0.2 - e.phase * 0.015, reach: 17, mult: 0.85 }); } },
      { name: 'tailsweep', min: 0, max: 7, dur: 1.2, recover: 0.8, w: 4, cd: 6, run(e, def) { string(e, def, e.phase, (i, d, at) => { anim(e, 'attack2', d * 2); at.data.spin = 1 / d; zone(e, { pos: e.pos, radius: 7.2, delay: d, mult: 1.0, atk: at, big: true, knockback: 11, shake: 0.35, sound: 'swing_heavy' }); }, (at, dt) => { stop(e, dt); e.yaw += dt * 4.5 * (at.data.spin || 1); }); } },
      { name: 'skydive', min: 0, max: 40, dur: 6, recover: 1.4, w: 5, cd: 14, run(e, def) { flight(e, def, 1 + e.phase); } },
      { name: 'wingbeat', min: 0, max: 40, dur: 1.5, recover: 0.9, w: 3, cd: 11, run(e, def) { // gusts to jump over, and embers blown along with them
        string(e, def, 1 + e.phase, (i, d) => { anim(e, 'roar', d * 2); turnNow(e); telegraph({ pos: e.pos.clone().setY(e.pos.y + 0.05), radius: 3, duration: d, color: e.def.tele, shape: 'circle', yaw: 0, angle: 6.28, length: 3 }); if (i) { wave(e, e.pos, { speed: 13, max: arena().radius * 1.4, mult: 0.75 }); shake(0.35, 0.3); sound('slam', e.pos); fan(e, 'fireball', 3, 0.8, 15, 0.45, { status: 'fire', scale: 1.4 }); } return d; });
      } },
      { name: 'emberrain', min: 0, max: 40, dur: 1.8, recover: 0.9, w: 3, cd: 13, phase: 2, run(e, def) { anim(e, 'roar', 1.8); sound('roar', e.pos, { volume: 0.7 }); const n = 12 + e.phase * 2; begin(e, def, rain(e, n, 0.2, 0.95, 2.0, 0.75, { from: 0.7, zone: { fx: 'fire', status: 'fire', onStrike: (z) => { if (rand() < 0.45) puddle(e, z.pos, 1.5); } } }), 1.6 + n * 0.2, (at, dt) => { if (at.t > 1.4) advance(e, dt, 4); }); } },
    ],

    /* ------------------------------------------------ Ouranys: five heads, five breaths, no rest */
    hydra: [
      { name: 'fivejaws', min: 0, max: 14, dur: 1.2, recover: 0.8, w: 6, run(e, def) { // one head after another, each guessing where the hero runs; the last one does not guess
        const n = 4 + e.phase; string(e, def, n, (i, d, at) => { if (!playerOk()) return; turnNow(e); const last = i === n - 1; anim(e, last ? 'slam' : i % 2 ? 'attack2' : 'attack1', d * 2); ahead(e, d, last ? 0 : [0.2, 0.9, 0.5][i % 3]); const l = clamp(Math.hypot(c.x - e.pos.x, c.z - e.pos.z), 3, 12), a = Math.atan2(c.x - e.pos.x, c.z - e.pos.z); c.set(e.pos.x + Math.sin(a) * l, e.pos.y, e.pos.z + Math.cos(a) * l); zone(e, { pos: c, radius: last ? 4.0 : 2.4, delay: d, mult: last ? 1.3 : 0.85, atk: at, big: last, heavy: last, shake: last ? 0.5 : 0.18, knockback: last ? 11 : 4, sound: last ? 'slam' : 'swing_heavy', onStrike: last ? (z) => ringOf(e, z.pos, 6.2, 10, { delay: 0.6 }, 3) : undefined }); return d * 0.92; }, (at, dt) => advance(e, dt, 6));
      } },
      { name: 'fivebreaths', min: 0, max: 40, dur: 2, recover: 0.9, w: 5, cd: 9, run(e, def) { // the heads breathe in no order; every slice is another element
        turnNow(e); const y0 = e.yaw, W = 31, rounds = e.phase, order = []; for (let r = 0; r < rounds; r++) order.push(...shuffle([0, 1, 2, 3, 4])); anim(e, 'cast', 1.6); const cues = order.map((h, i) => [0.15 + i * 0.3, (at) => { if (i % 5 === 3) anim(e, 'cast', 1.4); zone(e, { pos: e.pos, shape: 'cone', radius: arena().radius * 1.5, angle: W * DEG, yaw: y0 + (h - 2) * W * DEG, delay: 0.72, mult: 0.85, atk: at, remote: true, ...el(KINDS[h], { shake: 0.12 }) }); }]); begin(e, def, cues, 0.15 + order.length * 0.3 + 0.8).turn = false;
      } },
      { name: 'deluge', min: 0, max: 40, dur: 2, recover: 1.0, w: 4, cd: 10, run(e, def) { turnNow(e); breath(e, def, { kind: KINDS[Math.floor(rand() * 5)], arc: 200, steps: 9, gap: 0.17 - e.phase * 0.012, reach: 20, mult: 0.9 }); } },
      { name: 'quake', min: 0, max: 40, dur: 1.4, recover: 0.8, w: 4, cd: 10, run(e, def) { // rolling waves at an uneven pace, spears from the ground between them
        string(e, def, 2 + e.phase, (i, d) => { anim(e, 'slam', d * 2); telegraph({ pos: e.pos.clone().setY(e.pos.y + 0.05), radius: 3.4, duration: d, color: e.def.tele, shape: 'circle', yaw: 0, angle: 6.28, length: 3.4 }); if (i) { wave(e, e.pos, { speed: i % 2 ? 16 : 10, max: arena().radius * 1.4, mult: 0.8 }); shake(0.4, 0.3); sound('slam', e.pos); if (playerOk()) { ahead(e, 0.7, 0.7); zone(e, { pos: c, radius: 1.9, delay: 0.7, mult: 0.7, remote: true, heavy: false, knockback: 3, spike: 3, spikeFx: 'ice' }); } } return d; });
      } },
      { name: 'stampede', min: 2.5, max: 40, dur: 1.4, recover: 1.0, w: 4, cd: 8, run(e, def) { // runs the hero down, turns, and does it again
        string(e, def, 1 + e.phase, (i, d, at) => { turnNow(e); anim(e, 'charge', d + 0.7); return dash(e, at, d, 2.5, 1.1, { heavy: true, knockback: 12, speed: 25, shake: 0.35, onStrike: () => sound('roar', e.pos, { volume: 0.5 }) }); }, (at, dt) => dashing(e, at, dt));
      } },
      { name: 'depths', min: 0, max: 40, dur: 1.4, recover: 1.1, w: 4, cd: 16, run(e, def) { // sinks into the black water; heads break the floor, and then all of her does
        anim(e, 'charge', 1.1); sound('stone_crumble', e.pos); const deep = e.height * 1.2, n = 3 + e.phase;
        const a = begin(e, def, [], 1e9, (at, dt) => { const D = at.data; D.t += dt;
          if (D.s === 'dive') { stop(e, dt); e.sink = deep * clamp((D.t - 0.35) / 0.6) ** 2; if ((D.fx -= dt) < 0) { D.fx = 0.12; burst('dust', e.pos, { count: 14, scale: 2.4 }); } if (D.t > 0.95) { D.s = 'hunt'; D.t = 0; D.air = true; D.w = 0.1; D.i = 0; } }
          else if (D.s === 'hunt') { const l = playerOk() ? toPlayer(e) : 0; if (l > 0.6) { const s = Math.min(12, l * 4); e.mv.set(dir.x * s, 0, dir.z * s); } else e.mv.set(0, 0, 0);
            if ((D.w -= dt) <= 0) { if (D.i < n) { const d = beat(e) * 0.85; if (playerOk()) { ahead(e, d, D.i % 2 ? 0.8 : 0.1); zone(e, { pos: c, radius: 2.2, delay: d, mult: 0.8, atk: at, remote: true, heavy: false, knockback: 5, shake: 0.2, spike: 4.2, spikeFx: 'ice', sound: 'stone_crumble' }); } D.i++; D.w = d * 0.7; }
              else { D.s = 'rise'; D.t = 0; D.d = Math.max(0.75, beat(e)); e.mv.set(0, 0, 0); zone(e, { pos: e.pos, radius: 5.2, delay: D.d, mult: 1.4, atk: at, big: true, shake: 0.7, knockback: 13, onStrike: () => { D.s = 'out'; D.t = 0; anim(e, 'roar', 1.3); sound('explosion', e.pos); burst('stone', e.pos, { count: 40, scale: 2.6 }); ringOf(e, e.pos, 7.6, 14, { spikeFx: 'ice', delay: 0.6 }, 4); } }); } } }
          else if (D.s === 'rise') e.mv.set(0, 0, 0); else { stop(e, dt); e.sink = deep * (1 - clamp(D.t / 0.22)); if (D.t > 0.22) { e.sink = 0; D.air = false; } if (D.t > 0.9) at.dur = at.t; }
        }); a.turn = false; Object.assign(a.data, { s: 'dive', t: 0, fx: 0 }); e.cds[def.name] = now() + 20;
      } },
      { name: 'elementstorm', min: 0, max: 40, dur: 1.8, recover: 0.8, w: 4, cd: 13, phase: 2, run(e, def) { // everything falls at once while she keeps walking
        anim(e, 'roar', 1.8); sound('roar', e.pos, { volume: 0.7 }); const n = 14 + e.phase * 3, cues = rain(e, n, 0.17, 0.85, 2.0, 0.65, { from: 0.6 }); const plain = cues.map((q) => q[1]); cues.forEach((q, i) => { q[1] = () => { x.tune(el(KINDS[i % 5], { shake: 0.06, sound: i % 2 ? null : EL[KINDS[i % 5]].sound })); plain[i](); x.tune(null); }; }); begin(e, def, cues, 1.4 + n * 0.17, (at, dt) => { if (at.t > 1.2) advance(e, dt, 5); });
      } },
      { name: 'lastlight', min: 0, max: 40, dur: 2, recover: 1.4, w: 7, cd: 19, phase: 2, run(e, def) { // the whole arena dies except for small rounds of light; get into one, now
        const A = arena(), n = e.phase; anim(e, 'roar', 1.6); sound('boss_roar', e.pos, { volume: 0.6 }); string(e, def, n, (i, d, at) => { const T = Math.max(1.25, 1.75 - i * 0.2), safe = [], m = 3; const base = playerOk() ? Math.atan2(hero().x - A.center.x, hero().z - A.center.z) : 0; for (let k = 0; k < m; k++) { const a = base + 0.7 + (k / m) * TAU + rnd(-0.3, 0.3), r = A.radius * rnd(0.3, 0.62); const q = new V3(A.center.x + Math.sin(a) * r, e.pos.y, A.center.z + Math.cos(a) * r); safe.push(q); telegraph({ pos: q.clone().setY(q.y + 0.08), radius: 2.5, duration: T, color: 0xfff0a8, shape: 'circle', yaw: 0, angle: 6.28, length: 2.5 }); burst('heal', q, { count: 24, scale: 1.4 }); }
          anim(e, i % 2 ? 'cast' : 'slam', T * 2); zone(e, { pos: A.center, radius: A.radius + 3, delay: T, mult: 1.15, remote: true, big: true, shake: 0.7, knockback: 6, sound: 'explosion', silent: true, spare: () => safe.some((q) => Math.hypot(q.x - hero().x, q.z - hero().z) < 2.6), onStrike: () => { for (let k = 0; k < 14; k++) { const a = k * 2.4, r = A.radius * Math.sqrt((k + 0.5) / 14); c.set(A.center.x + Math.sin(a) * r, e.pos.y, A.center.z + Math.cos(a) * r); if (safe.some((q) => q.distanceTo(c) < 3.4)) continue; burst('explosion', c, { color: e.def.color, scale: 1.5, count: 14 }); x.spike(c, 'star', 3.2); } } }); return T + 0.15; });
      } },
    ],

    /* ------------------------------------------------ the hydra reborn: everything it was, everything it ate, and wings */
    unbound: [
      { name: 'sevenjaws', min: 0, max: 14, dur: 1.2, recover: 0.7, w: 6, run(e, def) { // heads strike in pairs left and right of the hero, then all of them where the hero stands
        string(e, def, 3 + e.phase, (i, d, at) => { if (!playerOk()) return; turnNow(e); const all = i % 3 === 2, l = clamp(toPlayer(e), 4, 13), sx = dir.z, sz = -dir.x; anim(e, all ? 'slam' : i % 2 ? 'attack2' : 'attack1', d * 2); for (const k of all ? [0] : [-1, 1]) { c.set(e.pos.x + dir.x * l + sx * k * 2.6, e.pos.y, e.pos.z + dir.z * l + sz * k * 2.6); zone(e, { pos: c, radius: all ? 4.6 : 2.5, delay: d, mult: all ? 1.25 : 0.85, atk: at, big: all, heavy: all, fx: 'fire', shake: all ? 0.5 : 0.18, knockback: all ? 11 : 4, sound: all ? 'slam' : 'swing_heavy', onStrike: all ? (z) => { ringOf(e, z.pos, 6.8, 11, { delay: 0.6, spikeFx: 'ember' }, 3); puddle(e, z.pos, 2); } : undefined }); } return d * 0.95; }, (at, dt) => advance(e, dt, 7));
      } },
      { name: 'crossfire', min: 0, max: 40, dur: 1.6, recover: 0.8, w: 5, cd: 9, run(e, def) { // seven lines of fire, one from each mouth, and again in the gaps
        turnNow(e); const y0 = e.yaw; string(e, def, 2 + e.phase, (i, d, at) => { anim(e, 'cast', d * 2); for (let k = 0; k < 7; k++) zone(e, { pos: e.pos, shape: 'line', length: arena().radius * 1.6, radius: 1.15, yaw: y0 + (k + (i % 2) / 2) * TAU / 7, delay: d, mult: 0.9, atk: at, remote: true, ...el(i % 2 ? 'void' : 'fire', { sound: k ? null : 'fire_cast', shake: k ? 0 : 0.25 }) }); return d; }).turn = false;
      } },
      { name: 'worldfire', min: 0, max: 40, dur: 9, recover: 1.5, w: 7, cd: 24, phase: 2, run(e, def) { // over the arena on its wings, turning beams of fire below it, and then all of its weight
        const A = arena().center, T = 5.6 + e.phase * 0.6, turn = rand() < 0.5 ? 1 : -1, y0 = rnd(0, TAU), up = 9; anim(e, 'charge', 1.2); sound('roar', e.pos); burst('dust', e.pos, { count: 40, scale: 3 }); let next = 1.3, k = 0, fell = false;
        const a = begin(e, def, [], T + 2.6, (at, dt) => { const l = Math.hypot(A.x - e.pos.x, A.z - e.pos.z); if (l > 0.3) { const v = Math.min(14, l * 3); e.mv.set((A.x - e.pos.x) / l * v, 0, (A.z - e.pos.z) / l * v); } else e.mv.set(0, 0, 0);
          at.data.air = at.t < T + 1.1; e.sink = at.t < T + 0.85 ? -up * clamp(at.t / 1.2) ** 0.7 : -up * (1 - clamp((at.t - T - 0.85) / 0.25) ** 2); if (playerOk() && !fell) facePlayer(e, dt, 2);
          if (at.t > next && at.t < T - 0.6) { next += 0.34; if (k % 4 === 0) { anim(e, 'cast', 1.3); if (playerOk()) { ahead(e, 0.9, 0.5); zone(e, { pos: c, radius: 2.3, delay: 0.9, mult: 0.85, remote: true, ...el('fire', { shake: 0.2 }) }); } } for (let q = 0; q < 3; q++) zone(e, { pos: A, shape: 'line', length: arena().radius + 1, radius: 1.3, yaw: y0 + turn * k * 0.17 + q * TAU / 3, delay: 0.75, mult: 0.8, remote: true, ...el('fire', { sound: q || k % 2 ? null : 'fire_cast', shake: 0 }) }); k++; }
          if (at.t > T && !fell) { fell = true; anim(e, 'slam', 2.2); zone(e, { pos: A, radius: 8, delay: 1.1, mult: 1.4, big: true, shake: 0.9, knockback: 14, sound: 'explosion', onStrike: () => { e.sink = 0; wave(e, A, { speed: 12, max: arena().radius * 1.4, mult: 0.8 }); ringOf(e, A, 11, 16, { delay: 0.7, spikeFx: 'ember' }, 4); } }); } }); a.turn = false;
      } },
    ],
  };
  // it has forgotten nothing: moves of the hydra and of the dragon it swallowed
  const from = (t, ...names) => SETS[t].filter((a) => names.includes(a.name)); SETS.unbound.push(...from('hydra', 'deluge', 'stampede', 'elementstorm', 'lastlight'), ...from('dragon', 'skydive', 'wingbeat', 'tailsweep'));
  return SETS;
  /** a puddle of venom that stays for t seconds */
  function venom(e, pos, r, t) { const m = fx().venom?.find((q) => !q.visible); if (!m) return; m.visible = true; m.position.set(pos.x, groundY(pos.x, pos.z, pos.y + 1) + 0.05, pos.z); m.scale.setScalar(r); m.userData.u = { e, t: 0, r, L: t }; }
}
