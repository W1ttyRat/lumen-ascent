// Boss cutscenes: a few camera shots for each boss's entrance and death.
import * as THREE from 'three';
import { lerp, smoothstep } from './util.js';

// Shot: [seconds, subject, camera from, camera to, look height from, to, field of view, [[time, cue]...], speed of the world (1)]
// 'boss' shots measure in boss heights: [toward the hero, sideways, up]. 'hero' and 'over' shots measure in metres: [toward the boss, sideways, up].
// 'boss' and 'over' look at the boss (height as a share of its own), 'hero' looks at the hero (metres).
const SHOTS = {
  mossking: [ // the ruin wakes up
    [2.8, 'boss', [0.8, 0.45, 0.08], [1.15, 0.25, 0.3], 0.2, 0.65, 40, [[0, 'climb'], [0.1, 'crumble'], [1.4, 'crumble']]],
    [1.7, 'hero', [2.7, 0.8, 1.45], [2.0, 0.45, 1.6], 1.45, 1.55, 36, []],
    [3.3, 'boss', [1.7, -0.6, 0.1], [1.35, -0.35, 0.15], 0.6, 0.72, 48, [[0.25, 'roar']]],
  ],
  jotunn: [ // leaps down through the blizzard, then the ground breaks
    [2.9, 'over', [-2.6, -1.3, 0.8], [-1.9, -1.0, 1.1], 0.5, 0.6, 50, [[0, 'drop'], [1.75, 'crack']]],
    [1.5, 'boss', [0.8, 0.35, 0.95], [0.7, -0.1, 0.92], 0.86, 0.86, 34, []],
    [1.5, 'hero', [2.6, -0.8, 1.45], [2.0, -0.4, 1.6], 1.45, 1.55, 36, []],
    [3.9, 'over', [-2.8, 1.1, 1.0], [-2.1, 0.9, 1.3], 0.5, 0.6, 38, [[0.1, 'slam'], [1.5, 'roar']]],
  ],
  warlord: [ // falls out of the burning sky
    [2.9, 'over', [-2.4, 1.2, 0.8], [-1.7, 1.0, 1.1], 0.6, 0.6, 52, [[0, 'drop']]],
    [1.5, 'boss', [0.85, 0.4, 0.8], [0.75, -0.1, 0.85], 0.82, 0.82, 34, []],
    [1.5, 'hero', [2.6, 0.8, 1.45], [2.0, 0.4, 1.6], 1.45, 1.55, 36, []],
    [3.3, 'boss', [1.6, -0.6, 0.1], [1.3, -0.3, 0.16], 0.6, 0.72, 48, [[0.25, 'roar']]],
  ],
  scorpion: [ // the sand heaves and she climbs out of it
    [1.5, 'over', [-2.2, 0.9, 0.8], [-1.9, 0.8, 0.9], 0.1, 0.25, 46, [[0, 'climb'], [0.1, 'crumble'], [0.8, 'crumble']]],
    [1.8, 'boss', [1.7, 0.7, 0.12], [1.5, 0.35, 0.3], 0.35, 0.75, 46, [[0.3, 'crumble']]],
    [1.4, 'hero', [2.7, 0.8, 1.45], [2.0, 0.45, 1.6], 1.45, 1.55, 36, []],
    [3.3, 'boss', [2.0, -0.8, 0.14], [1.6, -0.45, 0.2], 0.5, 0.62, 48, [[0.25, 'roar']]],
  ],
  nyxar: [ // comes down out of the dead star
    [2.7, 'boss', [1.5, 0.3, 0.05], [1.3, 0.1, 0.25], 1.1, 0.75, 52, [[0, 'rift']]],
    [1.6, 'boss', [0.6, 0.3, 0.85], [0.5, -0.08, 0.84], 0.84, 0.84, 32, []],
    [1.4, 'hero', [2.6, -0.8, 1.45], [2.0, -0.4, 1.6], 1.45, 1.55, 36, []],
    [3.4, 'boss', [1.7, -0.6, 0.08], [1.3, -0.25, 0.2], 0.6, 0.72, 50, [[0.25, 'roar']]],
  ],
  broodmother: [ // an empty web, a thread, and then eight eyes
    [2.2, 'over', [-2.6, 0.9, 0.9], [-2.2, 0.6, 1.0], 0.9, 2.4, 50, [[0, 'thread'], [0.4, 'crumble']]],
    [1.5, 'boss', [1.5, 0.5, 0.35], [1.3, 0.2, 0.3], 0.9, 0.4, 50, []],
    [1.5, 'hero', [2.6, 0.8, 1.45], [2.0, 0.4, 1.6], 1.45, 1.55, 36, []],
    [1.3, 'boss', [0.95, 0.3, 0.28], [0.85, -0.05, 0.27], 0.27, 0.27, 32, []],
    [3.2, 'boss', [2.0, -0.7, 0.08], [1.7, -0.35, 0.16], 0.42, 0.5, 52, [[0.25, 'roar']]],
  ],
};
// The body hits the ground 1.4 s after the final blow and starts to dissolve at 2.4 s, both in world time.
const HERO = [2.8, 'hero', [2.0, 0.9, 0.7], [2.7, 0.5, 1.2], 1.2, 1.35, 40, [[0.3, 'triumph']]];
const DEATHS = {
  mossking: [ // falls apart into rubble
    [2.0, 'boss', [0.85, 0.5, 0.7], [1.0, 0.25, 0.6], 0.78, 0.7, 38, [[0, 'blow']], 0.35],
    [2.1, 'boss', [1.6, -0.7, 0.12], [1.4, -0.5, 0.2], 0.45, 0.2, 48, [[0.7, 'fall'], [1.6, 'burst']]],
    [1.6, 'boss', [1.1, 0.7, 0.4], [1.5, 1.0, 0.9], 0.15, 0.15, 44, [[0.1, 'fallen']]], HERO,
  ],
  jotunn: [ // seen from the ice below, then shatters
    [2.0, 'boss', [0.8, -0.35, 0.1], [1.0, -0.2, 0.2], 0.7, 0.75, 46, [[0, 'blow']], 0.35],
    [2.1, 'boss', [1.5, 0.9, 0.9], [1.3, 0.8, 0.5], 0.5, 0.2, 44, [[0.7, 'fall'], [1.6, 'burst']]],
    [1.6, 'boss', [1.2, -0.6, 0.15], [1.5, -0.9, 0.35], 0.15, 0.2, 46, [[0.1, 'fallen']]], HERO,
  ],
  warlord: [ // his fire goes out
    [2.0, 'boss', [0.9, 0.2, 0.95], [0.8, -0.2, 0.85], 0.82, 0.78, 36, [[0, 'blow']], 0.35],
    [2.1, 'boss', [1.7, 0.6, 0.1], [1.4, 0.45, 0.15], 0.5, 0.2, 50, [[0.7, 'fall'], [1.6, 'burst']]],
    [1.6, 'boss', [0.9, -0.3, 0.8], [1.3, -0.5, 1.4], 0.12, 0.12, 46, [[0.1, 'fallen']]], HERO,
  ],
  scorpion: [ // the tail comes down last
    [2.0, 'boss', [1.1, 0.5, 0.3], [1.2, 0.2, 0.4], 0.5, 0.55, 44, [[0, 'blow']], 0.35],
    [2.1, 'boss', [1.9, -0.9, 0.3], [1.6, -0.7, 0.35], 0.5, 0.2, 48, [[0.7, 'fall'], [1.6, 'burst']]],
    [1.6, 'boss', [1.3, 0.8, 0.6], [1.7, 1.1, 1.0], 0.12, 0.12, 44, [[0.1, 'fallen']]], HERO,
  ],
  nyxar: [ // the star goes out
    [2.0, 'boss', [0.8, 0.25, 0.8], [0.95, -0.2, 0.7], 0.75, 0.7, 40, [[0, 'blow']], 0.35],
    [2.1, 'boss', [1.6, 0.8, 0.5], [1.4, 0.6, 0.3], 0.55, 0.15, 48, [[0.7, 'fall'], [1.6, 'burst']]],
    [1.6, 'boss', [1.0, -0.5, 0.9], [1.4, -0.7, 1.5], 0.1, 0.1, 46, [[0.1, 'fallen']]], HERO,
  ],
  broodmother: [ // over on her back, legs drawing in
    [1.8, 'boss', [1.0, 0.4, 0.3], [1.15, 0.15, 0.4], 0.35, 0.5, 44, [[0, 'blow']], 0.35],
    [2.6, 'boss', [1.9, -1.0, 0.45], [1.6, -0.8, 0.6], 0.35, 0.25, 48, [[0.6, 'fall']], 0.6],
    [1.7, 'boss', [1.3, 0.7, 0.9], [1.6, 1.0, 1.3], 0.2, 0.2, 44, [[0.1, 'fallen'], [0.9, 'burst']]], HERO,
  ],
};
const BREAK = { broodmother: 'enemy_death_big', mossking: 'stone_crumble', jotunn: 'ice_hit', warlord: 'explosion', scorpion: 'stone_crumble', nyxar: 'explosion' };
const DROP = 1.7, CLIMB = 1.8, FX = { mossking: 'stone', jotunn: 'ice', warlord: 'fire', broodmother: 'dust', scorpion: 'stone', nyxar: 'magic' };

export function createCutscene(G) {
  const V = () => new THREE.Vector3(), from = V(), to = V(), look = V(), f = V(), s = V(), cam = V(), dir = V(), at = V();
  let boss = null, done = null, shots = null, n = 0, t = 0, cue = 0, drop = -1, fallH = 0, climb = 0, form = 0, dying = false, speed = 1;

  const play3 = (name, o) => G.audio.play(name, { pos: boss.pos, ...o }), fx = (kind, scale, up = 0.2) => G.vfx.burst(kind, at.copy(boss.pos).setY(boss.pos.y + up), { scale });
  const CUES = {
    climb() { arrive(); climb = CLIMB; boss.model.play('spawn', 2.6); fx('dust', 2.5); play3('slam', { volume: 0.6 }); G.vfx.shake(0.25, 1.9); }, // up out of the ground
    rift() { arrive(); form = 1; boss.model.play('spawn', 2.6); boss.model.setDissolve(1); play3('nova', { volume: 0.7 }); fx('magic', 4, boss.height * 0.6); fx('nova', 2, boss.height * 0.5); G.vfx.shake(0.2, 1.2); }, // out of thin air
    thread() { arrive(); boss.model.play('spawn', 4.2); play3('growl_wraith', { volume: 0.7 }); },
    crumble() { play3('stone_crumble'); fx('stone', 1.4); },
    crack() { play3('ice_hit'); fx('ice', 1.6); },
    slam() { boss.model.play('slam', 1.4); drop = 0.7; fallH = 0; },
    drop() { arrive(); boss.model.play('slam', DROP * 2); drop = DROP; fallH = 22; },
    roar() { boss.model.play('roar', 2.6); play3('boss_roar'); fx('dust', 3); fx(FX[boss.type], 2.5, boss.height * 0.5); G.vfx.shake(0.45, 1.6); G.ui.boss(boss); },
    blow() { fx(FX[boss.type], 2, boss.height * 0.5); G.vfx.shake(0.5, 0.6); },
    fall() { play3('slam'); fx('dust', 3); G.vfx.shake(0.6, 0.8); },
    burst() { play3(BREAK[boss.type]); fx(FX[boss.type], 3, boss.height * 0.2); G.vfx.shake(0.3, 0.6); },
    triumph() { G.player.model.play('levelup', 1.8); },
    fallen() { G.ui.banner(`${boss.name} has fallen`); },
  };

  const arrive = () => { boss.hidden = false; boss.model.object.visible = true; };
  /** Runs the entrance (or the death) of boss e, then calls fn. */
  function play(e, fn, death = false) {
    boss = e; done = fn; dying = death; shots = (death ? DEATHS : SHOTS)[e.type]; speed = 1; n = t = cue = 0; drop = -1; climb = form = 0;
    f.set(G.player.pos.x - e.pos.x, 0, G.player.pos.z - e.pos.z).normalize(); s.set(f.z, 0, -f.x); // boss to hero, and sideways
    if (!death) { e.yaw = Math.atan2(f.x, f.z); e.model.object.rotation.y = e.yaw; } G.ui.cinema(true); aim(0);
  }
  function end() {
    G.ui.cinema(false); speed = 1;
    if (!dying) { arrive(); boss.model.setDissolve(0); boss.model.object.position.copy(boss.pos); boss.t = boss.stateDur - 2; G.player.takeCamera(boss); } // the boss waits until the camera has arrived
    const fn = done; boss = done = null; fn();
  }
  function aim(k) {
    const [, on, a, b, h0, h1, fov] = shots[n], p = G.player.pos, own = on === 'boss', m = own ? boss.height : 1, base = own ? boss.pos : p, side = own ? 1 : -1;
    const spot = (v, o) => v.copy(base).addScaledVector(f, o[0] * m * side).addScaledVector(s, o[1] * m).setY(base.y + o[2] * m);
    cam.lerpVectors(spot(from, a), spot(to, b), k); const h = lerp(h0, h1, k);
    if (on === 'hero') look.copy(p).setY(p.y + h); else { look.copy(dying ? boss.pos : boss.model.object.position); look.y = Math.max(look.y, boss.pos.y) + h * boss.height; }
    dir.copy(cam).sub(look); const d = dir.length(), hit = G.physics.raycast(look, dir.divideScalar(d), d + 0.3, true); if (hit) cam.copy(look).addScaledVector(dir, Math.max(0.8, hit.dist - 0.3)); // walls never hide the subject
    cam.y = Math.max(cam.y, G.physics.heightAt(cam.x, cam.z) + 0.25);
    const c = G.camera; c.position.copy(cam); if (G.settings.shake !== false) c.position.add(G.vfx.shakeOffset); c.up.set(0, 1, 0); c.lookAt(look); c.fov = fov; c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
  function update(dt) {
    if (G.input.pressed('jump') || G.input.pressed('pause')) { end(); return; }
    t += dt; const shot = shots[n]; speed = shot[8] ?? 1; while (cue < shot[7].length && t >= shot[7][cue][0]) CUES[shot[7][cue++][1]]();
    if (drop > 0) { // counts down to the moment the boss hits the ground
      drop -= dt; { const u = Math.max(0, drop / DROP); boss.model.object.position.y = boss.pos.y + fallH * u * (2 - u); }
      if (drop <= 0) { boss.model.object.position.copy(boss.pos); play3('slam'); play3('explosion'); fx('dust', 3); fx(FX[boss.type], 2.5); G.vfx.shake(0.7, 0.8); }
    }
    if (climb > 0) { climb -= dt; boss.model.object.position.y = boss.pos.y - boss.height * 1.15 * Math.max(0, climb / CLIMB) ** 1.6; if (Math.random() < dt * 14) fx(FX[boss.type], 1.6); }
    if (form > 0) { form = Math.max(0, form - dt / 1.7); boss.model.setDissolve(form); if (Math.random() < dt * 10) fx('magic', 1.6, boss.height * Math.random()); }
    G.player.hold(dt * speed, boss.pos); G.enemies.update(dt * speed); // only corpses move on during a cutscene
    for (const e of G.enemies.list) if (e.alive && !e.asleep) { e.model.setLocomotion(0); e.model.update(dt); }
    aim(smoothstep(0, 1, Math.min(1, t / shot[0])));
    if (t >= shot[0]) { n++; t = cue = 0; if (n >= shots.length) end(); }
  }
  return { play, update, get speed() { return speed; } };
}
