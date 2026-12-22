// Boss cutscenes: a few camera shots for each boss's entrance and death.
import * as THREE from 'three';
import { lerp, smoothstep } from './util.js';
import { makeThread } from './bossfx.js';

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
  kitsune: [ // blue fire gathers into a fox, tail by tail
    [2.6, 'boss', [1.9, 0.9, 0.1], [1.6, 0.6, 0.2], 0.3, 0.6, 48, [[0, 'rift'], [1.3, 'flame']]],
    [1.5, 'boss', [1.0, 0.32, 0.66], [0.9, -0.05, 0.64], 0.62, 0.62, 30, [[0.2, 'flame']]],
    [1.4, 'hero', [2.6, 0.8, 1.45], [2.0, 0.4, 1.6], 1.45, 1.55, 36, []],
    [3.3, 'boss', [2.3, -0.9, 0.08], [1.8, -0.4, 0.18], 0.6, 0.72, 52, [[0.25, 'roar']]],
  ],
  medusa: [ // first the tail between the statues, then the eyes
    [2.3, 'boss', [1.2, 0.7, 0.06], [1.0, 0.3, 0.08], 0.1, 0.14, 40, [[0, 'climb'], [0.3, 'crumble'], [1.5, 'crumble']]],
    [1.6, 'boss', [1.4, -0.5, 0.3], [1.2, -0.2, 0.7], 0.3, 0.8, 42, []],
    [1.4, 'boss', [0.62, 0.16, 0.86], [0.5, -0.04, 0.86], 0.86, 0.87, 28, [[0.3, 'crumble']]],
    [1.3, 'hero', [2.6, -0.8, 1.45], [2.0, -0.4, 1.6], 1.45, 1.55, 36, []],
    [3.2, 'boss', [1.9, 0.7, 0.1], [1.5, 0.35, 0.2], 0.62, 0.72, 48, [[0.25, 'roar']]],
  ],
  archmage: [ // steps out of a torn page of the sky
    [2.6, 'boss', [1.6, -0.5, 0.1], [1.4, -0.2, 0.3], 0.9, 0.7, 50, [[0, 'rift'], [1.2, 'flame']]],
    [1.6, 'boss', [0.7, 0.3, 0.8], [0.6, -0.06, 0.78], 0.77, 0.78, 32, []],
    [1.4, 'hero', [2.6, 0.8, 1.45], [2.0, 0.4, 1.6], 1.45, 1.55, 36, []],
    [3.3, 'boss', [1.8, 0.7, 0.06], [1.4, 0.3, 0.18], 0.6, 0.7, 50, [[0.25, 'roar']]],
  ],
  hydra: [ // it is still hungry
    [2.6, 'boss', [1.6, 0.9, 0.06], [1.45, 0.6, 0.1], 0.3, 0.7, 54, [[0, 'climb'], [0.2, 'crumble'], [1.2, 'crumble']]],
    [1.3, 'hero', [2.6, -0.8, 1.45], [2.0, -0.4, 1.6], 1.45, 1.55, 36, []],
    [3.0, 'boss', [1.9, -0.7, 0.05], [1.5, -0.35, 0.14], 0.55, 0.72, 58, [[0.25, 'roar']]],
  ],
  dragon: [ // a shadow, a landing, a roar
    [2.9, 'over', [-3.0, 1.6, 0.7], [-2.2, 1.2, 1.0], 0.6, 0.6, 56, [[0, 'drop'], [1.75, 'crumble']]],
    [1.6, 'boss', [1.7, 0.7, 0.9], [1.5, 0.3, 1.0], 1.02, 1.08, 34, []],
    [1.4, 'hero', [2.6, -0.8, 1.45], [2.0, -0.4, 1.6], 1.45, 1.55, 36, []],
    [3.5, 'boss', [2.2, -0.9, 0.06], [1.7, -0.45, 0.16], 0.62, 0.74, 54, [[0.25, 'roar']]],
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
  kitsune: [ // the tails go out one by one
    [2.0, 'boss', [1.3, 0.7, 0.5], [1.5, 0.4, 0.6], 0.6, 0.6, 42, [[0, 'blow']], 0.35],
    [2.1, 'boss', [1.9, -1.1, 0.35], [1.6, -0.9, 0.4], 0.45, 0.2, 46, [[0.7, 'fall'], [1.6, 'burst']]],
    [1.6, 'boss', [1.3, 0.8, 0.5], [1.7, 1.1, 0.9], 0.12, 0.2, 44, [[0.1, 'fallen'], [0.6, 'flame']]], HERO,
  ],
  medusa: [ // turns to the stone she made of others
    [2.0, 'boss', [0.75, 0.3, 0.85], [0.95, -0.15, 0.75], 0.82, 0.76, 36, [[0, 'blow']], 0.35],
    [2.1, 'boss', [1.6, 0.8, 0.3], [1.4, 0.6, 0.25], 0.5, 0.15, 46, [[0.7, 'fall'], [1.6, 'burst']]],
    [1.6, 'boss', [1.0, -0.6, 0.6], [1.4, -0.9, 1.0], 0.1, 0.1, 44, [[0.1, 'fallen'], [0.5, 'crumble']]], HERO,
  ],
  archmage: [ // five lights leave him
    [2.0, 'boss', [0.8, -0.3, 0.85], [1.0, 0.2, 0.75], 0.78, 0.72, 38, [[0, 'blow']], 0.35],
    [2.1, 'boss', [1.6, -0.8, 0.2], [1.4, -0.6, 0.25], 0.5, 0.15, 48, [[0.7, 'fall'], [1.6, 'burst']]],
    [1.6, 'boss', [1.0, 0.5, 0.9], [1.4, 0.7, 1.5], 0.1, 0.3, 46, [[0.1, 'fallen'], [0.5, 'flame']]], HERO,
  ],
  hydra: [ // five heads, one after another
    [2.4, 'boss', [1.3, 0.6, 0.5], [1.5, 0.3, 0.7], 0.75, 0.8, 46, [[0, 'blow'], [1.4, 'blow']], 0.35],
    [1.9, 'boss', [1.9, -1.0, 0.25], [1.6, -0.8, 0.3], 0.55, 0.15, 52, [[0.5, 'fall'], [1.0, 'fall'], [1.6, 'burst']], 0.8],
    [1.6, 'boss', [1.2, 0.9, 0.5], [1.7, 1.3, 1.1], 0.1, 0.15, 48, [[0.1, 'fallen'], [1.0, 'burst']]], HERO,
  ],
};
// The dragon's end: 'prey' shots measure from the dragon, 'boss' shots from what comes for it.
const FEAST = [
  [2.4, 'prey', [1.9, 0.8, 0.35], [1.6, 0.45, 0.45], 0.34, 0.4, 46, [[0, 'wounded'], [1.4, 'tremor']]],
  [1.3, 'hero', [2.7, 0.8, 1.45], [2.1, 0.5, 1.6], 1.45, 1.6, 38, [[0.1, 'tremor']]],
  [3.0, 'prey', [2.7, 1.2, 0.16], [2.4, 0.9, 0.2], 0.6, 1.5, 58, [[0, 'surface'], [0.9, 'tremor'], [1.8, 'tremor']]],
  [1.6, 'prey', [1.6, -1.2, 0.5], [1.4, -1.0, 0.6], 0.8, 0.95, 50, [[0.1, 'defy'], [0.5, 'spit'], [0.65, 'spit'], [0.8, 'spit'], [0.95, 'spit'], [1.1, 'spit'], [1.25, 'spit']]],
  [2.0, 'prey', [2.4, -1.4, 0.7], [2.1, -1.2, 0.95], 0.8, 1.5, 54, [[0, 'lunge']], 1],
  [1.9, 'boss', [1.25, 0.5, 0.75], [1.1, 0.2, 0.85], 0.85, 0.95, 44, [[0.45, 'gulp']]],
  [1.2, 'hero', [2.0, -0.6, 1.5], [1.6, -0.3, 1.6], 1.5, 1.6, 34, []],
  [3.8, 'boss', [1.9, -0.7, 0.05], [1.5, -0.35, 0.14], 0.55, 0.72, 58, [[0.3, 'roar']]],
];
const BREAK = { broodmother: 'enemy_death_big', mossking: 'stone_crumble', jotunn: 'ice_hit', warlord: 'explosion', scorpion: 'stone_crumble', nyxar: 'explosion', kitsune: 'nova', medusa: 'stone_crumble', archmage: 'explosion', hydra: 'enemy_death_big' };
const DROP = 1.7, CLIMB = 1.8, FX = { mossking: 'stone', jotunn: 'ice', warlord: 'fire', broodmother: 'dust', scorpion: 'stone', nyxar: 'magic', kitsune: 'magic', medusa: 'stone', archmage: 'magic', dragon: 'fire', hydra: 'ice' };

export function createCutscene(G) {
  const V = () => new THREE.Vector3(), from = V(), to = V(), look = V(), f = V(), s = V(), cam = V(), dir = V(), at = V();
  let boss = null, done = null, shots = null, n = 0, t = 0, cue = 0, drop = -1, fallH = 0, climb = 0, form = 0, dying = false, speed = 1, prey = null, bite = -1, silk = 0; // silk: how long the strand has been hanging
  const strand = makeThread(0xf4fbff, 0.14), tip = V(), knot = V(); G.scene.add(strand);

  const play3 = (name, o) => G.audio.play(name, { pos: boss.pos, ...o }), fx = (kind, scale, up = 0.2) => G.vfx.burst(kind, at.copy(boss.pos).setY(boss.pos.y + up), { scale });
  const CUES = {
    climb() { arrive(); climb = CLIMB; boss.model.play('spawn', 2.6); fx('dust', 2.5); play3('slam', { volume: 0.6 }); G.vfx.shake(0.25, 1.9); }, // up out of the ground
    rift() { arrive(); form = 1; boss.model.play('spawn', 2.6); boss.model.setDissolve(1); play3('nova', { volume: 0.7 }); fx('magic', 4, boss.height * 0.6); fx('nova', 2, boss.height * 0.5); G.vfx.shake(0.2, 1.2); }, // out of thin air
    thread() { arrive(); boss.model.play('spawn', 4.2); silk = 0.001; play3('growl_wraith', { volume: 0.7 }); },
    crumble() { play3('stone_crumble'); fx('stone', 1.4); },
    crack() { play3('ice_hit'); fx('ice', 1.6); },
    slam() { boss.model.play('slam', 1.4); drop = 0.7; fallH = 0; },
    drop() { arrive(); boss.model.play('slam', DROP * 2); drop = DROP; fallH = 22; },
    roar() { boss.model.play('roar', 2.6); play3('boss_roar'); fx('dust', 3); fx(FX[boss.type], 2.5, boss.height * 0.5); G.vfx.shake(0.45, 1.6); G.ui.boss(boss); },
    blow() { fx(FX[boss.type], 2, boss.height * 0.5); G.vfx.shake(0.5, 0.6); },
    fall() { play3('slam'); fx('dust', 3); G.vfx.shake(0.6, 0.8); },
    burst() { play3(BREAK[boss.type]); fx(FX[boss.type], 3, boss.height * 0.2); G.vfx.shake(0.3, 0.6); },
    triumph() { G.player.model.play('levelup', 1.8); },
    flame() { play3('fire_cast'); G.vfx.burst('nova', at.copy(boss.pos).setY(boss.pos.y + boss.height * 0.6), { scale: 1.6, color: boss.def.color }); G.vfx.burst('magic', at, { scale: 3, count: 60, color: boss.def.color }); },
    wounded() { prey.model.play('stagger', 2.4); play3('growl_brute'); },
    tremor() { play3('stone_crumble'); play3('slam', { volume: 0.5 }); G.vfx.shake(0.4, 1.1); G.vfx.burst('stone', at.copy(prey.pos), { scale: 2 }); },
    surface() { arrive(); climb = CLIMB; boss.model.play('spawn', 3.6); fx('stone', 3.5); fx('ice', 4); play3('explosion'); G.vfx.shake(0.6, 2.2); },
    defy() { prey.yaw = Math.atan2(boss.pos.x - prey.pos.x, boss.pos.z - prey.pos.z); prey.model.object.rotation.y = prey.yaw; prey.model.play('cast', 1.5); play3('fire_cast'); G.vfx.shake(0.3, 0.8); },
    spit() { const y0 = prey.pos.y + prey.height * 0.8, y1 = boss.pos.y + boss.height * 0.6; for (let i = 1; i < 7; i++) G.vfx.burst('fire', at.copy(prey.pos).lerp(boss.pos, 0.28 + i * 0.1).setY(y0 + (y1 - y0) * i / 6), { scale: 1 + i * 0.35, count: 16 }); G.vfx.burst('explosion', at.copy(boss.pos).addScaledVector(f, 1.5).setY(y1), { scale: 1.3 }); },
    lunge() { boss.model.play('attack1', 1.5); play3('growl_brute', { volume: 1 }); bite = 0; },
    gulp() { play3('enemy_death_big'); G.vfx.burst('fire', at.copy(boss.pos).addScaledVector(f, boss.height * 0.35).setY(boss.pos.y + boss.height * 0.8), { scale: 3, count: 50 }); G.vfx.shake(0.4, 0.6); boss.model.play('hit', 0.8); },
    fallen() { G.ui.banner(`${boss.name} has fallen`); },
  };

  const arrive = () => { boss.hidden = false; boss.model.object.visible = true; };
  /** Runs the entrance (or the death) of boss e, then calls fn. */
  function play(e, fn, death = false) {
    boss = e; done = fn; dying = death; shots = (death ? DEATHS : SHOTS)[e.type]; speed = 1; n = t = cue = 0; drop = -1; climb = form = 0;
    f.set(G.player.pos.x - e.pos.x, 0, G.player.pos.z - e.pos.z).normalize(); s.set(f.z, 0, -f.x); // boss to hero, and sideways
    if (!death) { e.yaw = Math.atan2(f.x, f.z); e.model.object.rotation.y = e.yaw; } G.ui.cinema(true); aim(0);
  }
  /** The dragon is eaten by its heir, which rises behind it and takes the fight over. */
  function feast(dragon, hydra, fn) {
    const p = G.player.pos, a = G.level.boss.arena.center; f.set(p.x - a.x, 0, p.z - a.z); if (f.lengthSq() < 1) f.set(0, 0, 1); f.normalize(); s.set(f.z, 0, -f.x);
    prey = dragon; boss = hydra; done = fn; dying = false; shots = FEAST; speed = 1; n = t = cue = 0; drop = bite = -1; climb = form = 0;
    dragon.pos.set(p.x, a.y, p.z).addScaledVector(f, -10); hydra.pos.set(p.x, a.y, p.z).addScaledVector(f, -20); for (const e of [dragon, hydra]) { e.vel.set(0, 0, 0); e.yaw = Math.atan2(f.x, f.z); e.model.object.position.copy(e.pos); e.model.object.rotation.set(0, e.yaw, 0); }
    G.ui.cinema(true); aim(0);
  }
  function end() {
    G.ui.cinema(false); speed = 1; silk = 0; bite = -1; strand.visible = false; // nothing of this scene may leak into the next one
    if (!dying) { arrive(); boss.model.setDissolve(0); boss.model.object.position.copy(boss.pos); boss.t = boss.stateDur - 2; G.player.takeCamera(boss); } // the boss waits until the camera has arrived
    const fn = done; boss = done = prey = null; fn();
  }
  function aim(k) {
    const [, on, a, b, h0, h1, fov] = shots[n], p = G.player.pos, own = on === 'boss' || on === 'prey', who = on === 'prey' ? prey : boss, m = own ? who.height : 1, base = own ? who.pos : p, side = own ? 1 : -1;
    const spot = (v, o) => v.copy(base).addScaledVector(f, o[0] * m * side).addScaledVector(s, o[1] * m).setY(base.y + o[2] * m);
    cam.lerpVectors(spot(from, a), spot(to, b), k); const h = lerp(h0, h1, k);
    if (on === 'hero') look.copy(p).setY(p.y + h); else { look.copy(dying || prey ? who.pos : boss.model.object.position); look.y = Math.max(look.y, who.pos.y) + h * who.height; }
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
    if (bite >= 0) { // caught at 0.75 s, lifted to the middle head, gone by 2.2 s
      bite += dt; const o = prey.model.object, k = Math.min(1, Math.max(0, (bite - 0.75) / 1.45)); o.position.copy(prey.pos).lerp(at.copy(boss.pos).addScaledVector(f, boss.height * 0.42).setY(boss.pos.y + boss.height * 0.78), smoothstep(0, 1, Math.min(1, k * 1.5))); o.scale.setScalar(1 - 0.75 * smoothstep(0.35, 1, k)); o.rotation.x = -1.3 * k; o.rotation.z = 0.5 * Math.sin(k * 14) * (1 - k);
      if (bite - dt < 0.75 && bite >= 0.75) { prey.model.play('die', 1.8); play3('hit_flesh'); play3('boss_roar', { volume: 0.7 }); G.vfx.burst('fire', at.copy(prey.pos).setY(prey.pos.y + 2.5), { scale: 3.5, count: 60 }); G.vfx.shake(0.8, 0.9); }
      if (k > 0.6) prey.model.setDissolve((k - 0.6) / 0.4);
    }
    if (climb > 0) { climb -= dt; boss.model.object.position.y = boss.pos.y - boss.height * 1.15 * Math.max(0, climb / CLIMB) ** 1.6; if (Math.random() < dt * 14) fx(FX[boss.type], 1.6); }
    if (silk > 0) { // she comes down on it; once she stands it snaps and is drawn back up
      silk += dt; const up = Math.max(0, silk - 3.1) ** 2 * 22; boss.model.muzzle.getWorldPosition(tip); if (up === 0) knot.copy(tip); tip.copy(knot).y += up; at.copy(knot).y += 45; strand.visible = up < 44; strand.userData.set(tip, at);
    }
    if (form > 0) { form = Math.max(0, form - dt / 1.7); boss.model.setDissolve(form); if (Math.random() < dt * 10) fx('magic', 1.6, boss.height * Math.random()); }
    G.player.hold(dt * speed, boss.pos); G.enemies.update(dt * speed); // only corpses move on during a cutscene
    for (const e of G.enemies.list) if (e.alive && !e.asleep) { e.model.setLocomotion(0); e.model.update(dt); }
    aim(smoothstep(0, 1, Math.min(1, t / shot[0])));
    if (t >= shot[0]) { n++; t = cue = 0; if (n >= shots.length) end(); }
  }
  return { play, feast, update, get speed() { return speed; } };
}
