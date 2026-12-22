// The two long scenes of the last fight: the dragon against the hydra (fifty seconds, on the ground and in the air) and the hydra's rebirth.
import * as THREE from 'three';
import { smoothstep } from './util.js';
import { makeMist } from './bossfx.js';

// Everything is measured from the middle of the arena: [toward the hero, sideways, up]. The hero watches from the edge, 20 m out.
// Tracks: [second, toward, sideways, up, heading (0 faces the hero), pitch, roll]; the body glides through the points and rests where two are equal.
// Shots: [until second, camera from, camera to, look at (d dragon, h hydra, m between them, p hero), height there from, to, field of view, ride along with (d or h)]
const PI = Math.PI, SEAT = 20;
const DUEL = {
  end: 52,
  d: [[0, 0, 0, 0, 0], [5.6, 0, 0, 0, 0], [7, 1.5, 0, 0, PI], [15.2, 1.5, 0, 0, PI], [16.2, 7, 3, 6, PI, -0.5], [17.6, 11, 12, 13, PI * 1.5, -0.2, 0.5], [19, 0, 20, 15, PI * 2, 0, 0.6], [20.6, -20, 14, 15, PI * 2.4, 0, 0.6], [22, -26, -4, 14, PI * 2.85, 0, 0.6], [23.4, -14, -20, 14, PI * 3.4, 0, 0.6], [24.6, 6, -16, 17, PI * 3.75, 0, 0.6], [25.6, 12, -4, 17, PI * 4.5, 0.2, 0.4], [26.8, -2, 0, 4.5, PI * 5, 0.5], [27.6, -4.5, 0, 5, PI * 5, 0], [29, -4, 0, 12, PI * 5.3, -0.2], [31.5, 0, 0, 23, PI * 6.4, -0.3], [33, 1, 0, 25, PI * 7, -0.3], [34.2, 0, 0, 14, PI * 7, 0.3, 2.6], [34.8, 0, 0, 1.4, PI * 7, 0, 3.1], [37, 0, 0, 1.4, PI * 7, 0, 3.1], [38, 1, 0, 0, PI * 7, 0, PI * 2], [40.2, 1, 0, 0, PI * 7, 0, PI * 2],
    [40.9, 0, 0, 6, PI * 7, -0.9, PI * 2], [41.3, 2, 9, 0.5, PI * 7, 0, PI * 2 + 1.3], [41.8, 2, 9, 0.5, PI * 7, 0, PI * 2 + 1.3], [42.3, 0, 0, 9, PI * 7, -0.9, PI * 2], [42.7, 2, -9, 0.5, PI * 7, 0, PI * 2 - 1.3], [43.2, 2, -9, 0.5, PI * 7, 0, PI * 2 - 1.3], [44.2, -0.5, 0, 7.5, PI * 7, -1.2, PI * 2], [46.6, -1.5, 0, 9, PI * 7, -1.35, PI * 2], [48, -4, 0, 12, PI * 7, -1.5, PI * 2]],
  h: [[0, -14, 0, -17, 0], [4.4, -14, 0, -17, 0], [6.8, -14, 0, 0, 0], [14.6, -14, 0, 0, 0], [15.4, -9, 0, 0, 0], [16.4, -9, 0, 0, 0], [18, -6, 0, 0, 0.7], [20.6, -6, 0, 0, 2.2], [22, -6, 0, 0, 3.3], [24, -6, 0, 0, 4.4], [25.6, -8, 0, 0, PI * 2], [26.7, -8, 0, 0, PI * 2], [27.6, -13, 0, 0, PI * 2, -0.25], [29, -12, 0, 6, PI * 2 + 0.94, -0.3], [31.5, -8, 0, 15, PI * 2 + 4.4, -0.35], [33, -7, 0, 17, PI * 3 + 3.14, -0.3], [34.2, -5, 0, 11, PI * 4, 0.35], [34.8, -5, 0, 0, PI * 4, 0], [36.5, -10, 0, 0, PI * 4], [39, -10, 0, 0, PI * 4], [39.6, -8, 0, 0, PI * 4], [51, -8, 0, 0, PI * 4]],
  shots: [
    [2.6, [13, 6, 2.2], [11, 4, 2.8], 'd', 1.8, 2.6, 44], [4.2, [16.8, 1.1, 1.5], [17.6, 0.7, 1.6], 'p', 1.45, 1.6, 38], [7.4, [11, 6, 1.3], [9.5, 8, 2.4], 'd', 3, 8, 62], [10.6, [-3, 24, 3.5], [-4, 21, 5], 'm', 5, 5.5, 58], [13, [6, -8.5, 6.2], [5, -7, 6.6], 'h', 7, 8, 52], [15.2, [-7, 19, 6], [-6, 16, 5], 'm', 5, 5, 54],
    [17, [12, -12, 1.6], [14, -10, 1.6], 'd', 2, 3, 60], [20.4, [0, 6, 4.2], [0, -5, 4.6], 'h', 5, 7, 64, 'd'], [22.8, [8, 8, 1.6], [6, 5, 1.8], 'd', 2, 2, 62], [25, [-24, 10, 19], [-22, 4, 20], 'm', 2, 0, 60], [26.7, [-19, -9, 2.2], [-17, -10, 2.6], 'd', 2, 3, 62], [29.2, [6, 21, 2], [5, 22, 5], 'm', 5, 5, 58], [33.2, [15, 13, 18], [-20, 12, 26], 'm', 4, 4, 58], [34.7, [16, -9, 1.6], [15, -9, 1.6], 'd', 2, 1, 64], [37.2, [17, 11, 7], [14, 13, 4], 'm', 3, 4, 52],
    [39.2, [8, 7, 1.4], [6.5, 6, 1.8], 'd', 1.5, 3, 54], [40.7, [7, -9, 3], [6, -10, 3.4], 'm', 5, 5, 54], [44, [15, 3, 2], [16, -3, 2.6], 'm', 4, 4.5, 62], [46.8, [7, 7.5, 6], [6, 9, 8], 'd', 3, 2, 50], [48.4, [10, -7, 9], [9, -5, 11], 'h', 10, 11, 48], [49.4, [17.6, -0.8, 1.6], [18.2, -0.4, 1.6], 'p', 1.5, 1.6, 34], [52, [13, -5, 1.0], [10, -3, 1.6], 'h', 8, 9.5, 74],
  ],
  cues: [
    [0, 'wounded'], [1.4, 'tremor'], [3, 'tremor'], [4.4, 'surface'], [5.2, 'tremor'], [6.2, 'tremor'], [7.6, 'dRoar'], [8.6, 'music'], [8.7, 'hRoar'], [10.6, 'dBreath', 2.4], [12.4, 'hBreath', 2.4], [13, 'clash'], [13.7, 'clash'], [14.4, 'clash'], [14.5, 'hBite'], [15.4, 'snap'], [16.2, 'takeoff'], [18.2, 'dBreath', 2.2], [18.8, 'burn'], [19.4, 'burn'], [20, 'burn'], [20.4, 'hRoar'], [21, 'spit'], [21.5, 'spit'], [22, 'spit'], [22.5, 'spit'], [23, 'dBreath', 1.4], [23.5, 'burn'], [24, 'burn'], [25.4, 'dRoar'], [26.75, 'ram'],
    [27.6, 'grip'], [28.4, 'takeoff'], [29.4, 'hBite'], [30, 'wound'], [30.7, 'hBite'], [31.2, 'wound'], [32, 'hBite'], [32.5, 'wound'], [33, 'hRoar'], [34.75, 'crash'], [35.6, 'tremor'], [37.6, 'dRise'], [39.2, 'hBite'], [39.75, 'wing'], [40.3, 'wound'], [41.25, 'slam'], [42, 'wound'], [42.65, 'slam'], [43.9, 'hBite'], [44.4, 'tear'], [44.8, 'tear'], [45.15, 'tear'], [45.5, 'tear'], [45.8, 'tear'], [46.1, 'tear'], [46.7, 'hRoar'], [47.8, 'gulp'], [49.8, 'hRoar'], [50, 'name'],
  ],
};
const REBIRTH = {
  end: 19,
  d: [[0, 0, 0, 0, 0], [19, 0, 0, 0, 0]],
  h: [[0, 0, 0, 0, 0], [7.4, 0, 0, 0, 0], [10.4, 0, 0, 13, 0, -0.25], [11.2, 0, 0, 14, 0.4], [12.6, -9, 9, 18, 1.4, 0, 0.5], [13.7, -4, -9, 19, -0.6, 0, -0.5], [14.6, 0, 0, 15, 0, 0.5], [15.2, 0, 0, 0, 0], [19, 0, 0, 0, 0]],
  shots: [[2.6, [15, 8, 3], [14, 6, 3.4], 'd', 6, 2.5, 52], [4.4, [16.9, 1.3, 1.5], [17.4, 0.9, 1.6], 'p', 1.45, 1.5, 36], [7.2, [12, -7, 2], [9.5, -5, 2.6], 'd', 2.5, 3.5, 50], [10.2, [21, 8, 1.2], [23, 4, 1.4], 'h', 8, 9, 74], [12.2, [20, -8, 12], [21, 2, 14], 'h', 9, 10, 68], [14.7, [22, 6, 1.8], [22.5, 3, 2], 'h', 5, 5, 62], [16, [21, -9, 1.5], [20, -8, 1.8], 'h', 6, 7, 70], [19, [21, 7, 1.2], [18.5, 4, 1.8], 'h', 8, 9, 72]],
  cues: [[0, 'fallen'], [0.9, 'tremor'], [1.4, 'thud'], [4.5, 'ember'], [5, 'ember'], [5.4, 'crack'], [5.9, 'ember'], [6.2, 'crack'], [6.6, 'ember'], [6.9, 'crack'], [7.1, 'reborn'], [8.2, 'music'], [10.3, 'hRoar'], [12.6, 'hWings'], [15.15, 'crash'], [15.9, 'hRoar'], [16.2, 'name']],
};

export function createDuel(G) {
  const V = () => new THREE.Vector3(), mid = V(), f = V(), s = V(), cam = V(), look = V(), a = V(), b = V(), hero = V(), fire = makeMist(0xff7a22, 24, 0.16), frost = makeMist(0x2affd8, 24, 0.2), DUST = 0xff9a5a;
  let S = null, d = null, h = null, done = null, t = 0, cue = 0, burn = 0, chill = 0, gone = 0, wings = null; for (const m of [fire, frost]) { m.visible = false; m.rotation.order = 'YXZ'; G.scene.add(m); }
  const at = (o, p, up = 0) => o.copy(mid).addScaledVector(f, p[0]).addScaledVector(s, p[1]).setY(mid.y + p[2] + up), sfx = (n, e, volume = 1, rate = 1) => G.audio.play(n, { pos: e.pos, volume, rate }), burst = (k, p, scale = 1, count, color) => G.vfx.burst(k, p, { scale, count, color }), shake = (k, n) => G.vfx.shake(k, n);
  const place = (e) => e.model.object.position, core = (e, k = 0.45, o = a) => o.copy(place(e)).setY(place(e).y + e.height * k), flesh = (n) => { const p = core(d, 0.35); burst('crit', p, n); burst('fire', p, n * 1.3, 26); burst('hit', p, n * 1.4); burst('death', p, n, 22, 0x8a1008); d.model.hitFlash(); sfx('hit_flesh', d); shake(0.22 * n, 0.3); };
  const ground = (e, n) => { const p = b.copy(place(e)).setY(mid.y + 0.2); burst('slam', p, n); burst('dust', p, n * 1.3, 40, DUST); burst('stone', p, n); sfx('slam', e); shake(0.3 * n, 0.7); };
  const CUES = {
    music() { G.audio.music('boss'); }, wounded() { d.model.play('stagger', 3); sfx('growl_brute', d); }, tremor() { sfx('stone_crumble', d); sfx('slam', d, 0.5); shake(0.4, 1.1); burst('stone', b.copy(mid), 2); },
    surface() { h.hidden = false; h.model.object.visible = true; h.model.play('spawn', 3.4); const p = at(b, [-14, 0, 0]); burst('stone', p, 4); burst('ice', p, 4); burst('slam', p, 3); sfx('explosion', d); shake(0.7, 2.4); },
    dRoar() { d.model.play('roar', 1.8); sfx('roar', d); shake(0.3, 1); }, hRoar() { h.model.play('roar', 2.4); sfx('boss_roar', h); shake(0.5, 1.5); burst(h.def.fx, core(h, 0.7), 2.5); }, hWings() { h.model.play('roar', 1.6); sfx('roar', h); },
    dBreath(n) { d.model.play('cast', n * 1.5); sfx('fire_cast', d); burn = n; }, hBreath(n) { h.model.play('cast', n * 1.5); sfx('ice_hit', h); chill = n; },
    clash() { core(d, 0.8, a).lerp(core(h, 0.7, b), 0.45); burst('explosion', a, 1.8); burst('nova', a, 1, undefined, 0xfff0c0); burst('ice', a, 2); sfx('explosion', d, 0.7); shake(0.35, 0.4); }, snap() { h.model.play('attack2', 1); sfx('swing_heavy', h); ground(h, 1); },
    hBite() { h.model.play('attack1', 1.1); sfx('growl_brute', h); }, takeoff() { sfx('swing_heavy', d, 1, 0.7); burst('dust', b.copy(place(d)).setY(mid.y), 3, 40, DUST); burst('slam', b, 1.4); }, burn() { const p = core(h, 0.6); burst('explosion', p, 2); burst('fire', p, 3, 30); burst('fire', b.copy(p).setY(mid.y), 2.4, 24); h.model.hitFlash(); sfx('explosion', h, 0.6); shake(0.25, 0.4); },
    spit() { const p = core(h, 0.8), q = core(d, 0.4, b); h.model.play('attack2', 0.5); sfx('ice_hit', h); for (let i = 1; i < 9; i++) burst('ice', look2.copy(p).lerp(q, i / 9), 1.3, 9); burst('ice', q, 2); },
    ram() { d.model.play('slam', 0.9); h.model.play('stagger', 1.6); const p = core(d, 0.4); burst('explosion', p, 3); burst('crit', p, 2.5); burst('stone', p, 2); sfx('explosion', d); sfx('hit_stone', d); ground(h, 2.2); }, grip() { d.model.play('attack2', 1.6); sfx('growl_brute', d); h.model.hitFlash(); burst('hit', core(h, 0.4), 2.5); },
    wound() { flesh(1.3); d.model.play('hit', 0.6); }, crash() { ground(h, 3.6); burst('nova', b, 3, undefined, h.def.color); burst('explosion', b, 3); sfx('explosion', h); shake(1, 1.4); h.model.play('land', 0.8); if (S === DUEL) { d.model.play('die', 1.6); flesh(1.8); } }, dRise() { d.model.play('spawn', 1.6); sfx('growl_brute', d, 0.8, 0.8); },
    wing() { flesh(2.4); wings = d.model.object.getObjectByName('waL'); if (wings) burst('fire', wings.getWorldPosition(b), 3, 50); sfx('enemy_death_big', d); sfx('roar', d, 1, 1.25); d.model.play('stagger', 1.2); shake(0.6, 0.6); }, // it will not fly again
    slam() { ground(d, 2.6); flesh(1.6); d.model.play('hit', 0.5); h.model.play('attack2', 1.2); sfx('explosion', d, 0.6); }, tear() { flesh(1.5); h.model.play(t * 10 % 2 < 1 ? 'attack1' : 'attack2', 0.5); sfx('growl_brute', h, 0.8, 0.8 + Math.random() * 0.4); d.model.play('stagger', 0.8); },
    gulp() { burst('fire', core(d, 0.2), 4, 60); burst('explosion', a, 2); sfx('enemy_death_big', h); shake(0.5, 0.7); h.model.play('hit', 0.8); }, name() { G.ui.boss(h); },
    fallen() { d.model.play('die', 2.6); sfx('boss_death', d); burst('ice', core(d, 0.6), 4); }, thud() { ground(d, 2.4); }, ember() { sfx('fire_cast', d, 0.8, 0.7); burst('fire', core(d, 0.2 + Math.random() * 0.2), 2.6, 34); d.model.hitFlash(); shake(0.3, 0.6); }, crack() { sfx('stone_crumble', d); burst('explosion', core(d, 0.25), 1.4); d.model.play('hit', 0.4); shake(0.4, 0.4); }, // something inside is still alive
    reborn() { h.hidden = false; h.model.object.visible = true; h.model.play('spawn', 2.6); const p = core(d, 0.3); burst('explosion', p, 5); burst('nova', p, 4, undefined, h.def.color); burst('fire', p, 6, 90); burst('slam', b.copy(mid), 4); sfx('explosion', d); sfx('boss_roar', d, 1, 0.7); shake(1, 2); gone = 0.001; },
  };
  const look2 = V();

  /** where a track is at second t: smooth through moving points, still between equal ones */
  function track(K, t, out) {
    let i = 0; while (i < K.length - 2 && t >= K[i + 1][0]) i++; const p = K[i], q = K[i + 1], w = q[0] - p[0], u = Math.min(1, Math.max(0, (t - p[0]) / w)), u2 = u * u, u3 = u2 * u, g = (k, n) => K[k]?.[n] ?? 0;
    const slope = (k, n) => { if (k <= 0 || k >= K.length - 1) return 0; const l = g(k, n) - g(k - 1, n), r = g(k + 1, n) - g(k, n); return l === 0 || r === 0 ? 0 : (l + r) / (K[k + 1][0] - K[k - 1][0]); };
    for (let n = 1; n < 7; n++) out[n - 1] = (2 * u3 - 3 * u2 + 1) * g(i, n) + (u3 - 2 * u2 + u) * w * slope(i, n) + (3 * u2 - 2 * u3) * g(i + 1, n) + (u3 - u2) * w * slope(i + 1, n); return out;
  }
  const P = [0, 0, 0, 0, 0, 0], Q = [0, 0, 0, 0, 0, 0], yaw0 = () => Math.atan2(f.x, f.z);
  function move(e, K, dt) {
    track(K, t, P); track(K, t + 0.05, Q); const o = e.model.object, v = Math.hypot(Q[0] - P[0], Q[1] - P[1]) / 0.05; at(o.position, P); o.rotation.order = 'YXZ'; o.rotation.set(P[4], yaw0() + P[3], P[5]); const up = P[2] > 1.2 && e.type !== 'hydra'; e.model.setLocomotion(!up && v > 0.6 ? v : 0, +up); e.model.update(dt);
  }
  function breath(m, e, foe, left) { m.visible = left > 0; if (!m.visible) return; e.model.muzzle.getWorldPosition(a); core(foe, 0.55, b); m.position.copy(a); b.sub(a); m.rotation.set(-Math.atan2(b.y, Math.hypot(b.x, b.z)), Math.atan2(b.x, b.z), 0); m.userData.set(G.time * 1.8, Math.min(1, left * 3), 0.4); if (Math.random() < 0.3) burst(m === fire ? 'fire' : 'ice', a.addScaledVector(b, 0.2 + Math.random() * 0.8), 1.8, 8); }

  /** old is the boss that goes, next the one that takes over; fn runs when the scene ends or is skipped. */
  function play(old, next, fn) {
    S = old.type === 'dragon' ? DUEL : REBIRTH; d = old; h = next; done = fn; t = cue = burn = chill = gone = 0; wings = null; mid.copy(G.level.boss.arena.center); f.subVectors(G.player.pos, mid).setY(0); if (f.lengthSq() < 1) f.set(0, 0, 1); f.normalize(); s.set(f.z, 0, -f.x);
    at(hero, [SEAT, 0, 0]); hero.y = G.physics.groundAt(hero.x, hero.z, mid.y + 2, 0.3).y; for (const e of [d, h]) e.vel.set(0, 0, 0); if (S === REBIRTH) h.model.object.visible = false; G.player.restore(); G.ui.cinema(true); update(0);
  }
  function end() {
    for (const e of [d, h]) { e.model.object.rotation.set(0, 0, 0, 'XYZ'); e.model.setDissolve(0); } if (wings) wings.scale.setScalar(1); d.model.object.scale.setScalar(size); fire.visible = frost.visible = false;
    track(S.h, S.end, P); at(h.pos, P); h.pos.y = mid.y; h.yaw = yaw0(); h.hidden = false; h.model.object.visible = true; h.model.object.position.copy(h.pos); h.model.object.rotation.y = h.yaw; h.t = h.stateDur - 2; size = 0; G.player.puppet(0, hero, yaw0() + PI); G.player.takeCamera(h); G.ui.cinema(false); G.audio.music('boss'); const fn = done; done = null; fn();
  }
  let size = 0;
  function shot() {
    let i = 0; while (i < S.shots.length - 1 && t >= S.shots[i][0]) i++; const [until, from, to, on, h0, h1, fov, ride] = S.shots[i], t0 = i ? S.shots[i - 1][0] : 0, k = smoothstep(0, 1, Math.min(1, (t - t0) / (until - t0))), C = G.camera, u = h0 + (h1 - h0) * k;
    if (ride) { const e = ride === 'd' ? d : h, y = e.model.object.rotation.y; a.set(from[0] + (to[0] - from[0]) * k, from[2] + (to[2] - from[2]) * k, from[1] + (to[1] - from[1]) * k); cam.copy(place(e)); cam.x += Math.cos(y) * a.z - Math.sin(y) * 9; cam.z += -Math.sin(y) * a.z - Math.cos(y) * 9; cam.y += a.y; } else at(cam, from).lerp(at(b, to), k);
    if (on === 'p') look.copy(hero); else if (on === 'm') look.copy(place(d)).lerp(place(h), 0.5); else look.copy(place(on === 'd' ? d : h)); look.y = Math.max(look.y, mid.y) + u; cam.y = Math.max(cam.y, mid.y + 0.4); C.position.copy(cam); if (G.settings.shake !== false) C.position.add(G.vfx.shakeOffset); C.up.set(0, 1, 0); C.lookAt(look); C.fov = fov; C.updateProjectionMatrix(); C.updateMatrixWorld();
  }
  function update(dt) {
    if (t > 0.3 && (G.input.pressed('jump') || G.input.pressed('pause'))) { end(); return; }
    size ||= d.model.object.scale.x; t += dt; while (cue < S.cues.length && t >= S.cues[cue][0]) { const c = S.cues[cue++]; CUES[c[1]](c[2]); }
    move(d, S.d, dt); if (h.model.object.visible) move(h, S.h, dt); if (wings) wings.scale.setScalar(0.001);
    if (S === DUEL && t > 44) { const o = d.model.object, k = smoothstep(46.6, 48, t); o.rotation.z += Math.sin(t * 34) * 0.16 * (1 - k); o.position.x += Math.sin(t * 41) * 0.25 * (1 - k); o.scale.setScalar(size * (1 - 0.8 * k)); if (t > 47.4) d.model.setDissolve(Math.min(1, (t - 47.4) / 0.6)); if (t > 48) o.visible = false; }
    if (S === REBIRTH) { if (t > 4.5 && !gone) { const o = d.model.object, k = (t - 4.5) / 2.6; o.position.x += Math.sin(t * 60) * 0.12 * k; o.scale.setScalar(size * (1 + 0.05 * k * Math.sin(t * 9))); } if (gone) { gone += dt; d.model.setDissolve(Math.min(1, gone / 1.1)); if (gone > 1.1) d.model.object.visible = false; h.model.setDissolve(Math.max(0, 1 - gone / 2.4)); if (gone < 3 && Math.random() < dt * 24) burst('fire', b.copy(place(h)).setY(place(h).y + Math.random() * h.height * 0.6), 2.4, 16); } }
    burn -= dt; chill -= dt; breath(fire, d, h, burn); breath(frost, h, d, chill); G.player.puppet(dt, hero, yaw0() + PI); G.enemies.update(dt); shot(); if (t >= S.end) end();
  }
  return { play, update, get on() { return !!done; }, speed: 1 };
}
