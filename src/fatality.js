// The finishing moves on ordinary enemies that stagger at the end of their life (world 5). Four short scenes, never the same twice in a row.
import * as THREE from 'three';
import { lerp, smoothstep } from './util.js';
import { makeHole } from './bossfx.js';

export function createFatality(G) {
  const V = () => new THREE.Vector3(), hero = V(), cam = V(), look = V(), x = V(), f = V(), s = V(), c = V(), away = V(), hole = makeHole(0xa45cff); G.scene.add(hole);
  let e = null, done = null, t = 0, cue = 0, S = null, last = -1, scale = 1, killed = false, up = 0, out = 0, spin = 0, size = 1, tilt = 0, yaw = 0, side = 1;
  const at = (o, a, b, y) => o.copy(c).addScaledVector(f, a).addScaledVector(s, b).setY(c.y + y), k = (a, b) => smoothstep(0, 1, Math.min(1, Math.max(0, (t - a) / (b - a)))); // measured from the victim: toward the hero, sideways, up
  const sfx = (n, volume = 1, rate = 1) => G.audio.play(n, { pos: c, volume, rate }), burst = (n, p, scale = 1, count, color) => G.vfx.burst(n, p, { scale, count, color }), pose = (n, d) => G.player.model.play(n, d), chest = (y = 0) => at(x, -out, 0, up + e.height * 0.5 + y);
  const wound = (n) => { const p = chest(); burst('crit', p, n); burst('spark', p, n); burst('hit', p, n); e.model.hitFlash(); sfx('hit_flesh'); G.vfx.shake(0.16 * n, 0.2); };
  const gone = () => { const p = chest().clone(); burst('explosion', p, 1.5, undefined, e.def.color); burst('death', p, 1.8, undefined, e.def.color); burst('crit', p, 3); sfx('explosion', 0.8); sfx('crit'); G.vfx.shake(0.6, 0.5); kill(); };
  function kill() { if (killed) return; killed = true; e.model.object.visible = false; G.enemies.execute(e); }
  const STYLES = [
    { name: 'Cut in two', end: 2.7, slow: [0.85, 1.75], cues: [[0, () => { pose('charge', 5); sfx('aegis', 0.6); }], [0.62, () => { pose('heavy', 0.42); sfx('swing_heavy'); }], [0.8, () => { sfx('hit_metal'); wound(1.6); }], [1.25, () => pose('flourish', 1.3)], [1.75, () => { sfx('shield_break'); gone(); }]], // runs through it, stands, and then it falls apart
      frame() { const q = k(0.62, 0.82); at(hero, lerp(D(), -D() - 0.6, q), 0, 0); tilt = 0.25 * k(0.8, 1.7); if (t > 0.82 && t < 1.75) out = Math.sin(t * 60) * 0.03; },
      shot() { if (t < 0.6) { at(cam, D() + 1.7, 0.8, 1.2); at(look, 0, 0, 1.2); return 44; } const q = k(0.6, 2.7); at(cam, -D() - 3.4 + q * 0.5, -1.5 * side, 0.7 + q * 0.4); at(look, -1, 0, 1.25); return 46; } },
    { name: 'Down to earth', end: 2.9, slow: [0.75, 1.2], cues: [[0, () => pose('attack3', 0.6)], [0.28, () => { wound(1.5); sfx('swing_heavy'); burst('slam', c, 1.2); }], [0.6, () => { pose('jump', 0.6); sfx('jump'); burst('dust', x.copy(hero), 1.4); }], [1.15, () => { pose('heavy', 0.5); sfx('swing_heavy'); }], [1.42, () => { wound(2); }], [1.62, () => { burst('slam', c, 2.6); burst('nova', c, 1.6, undefined, 0x9a5cff); sfx('slam'); gone(); }], [1.95, () => pose('land', 0.5)]], // thrown up, followed, and nailed into the ground
      frame() { up = t < 1.42 ? 5 * k(0.28, 1.0) : 5 * (1 - ((Math.min(t, 1.62) - 1.42) / 0.2) ** 2); spin = 9 * k(0.28, 1.42); const h = t < 1.42 ? 5.6 * k(0.6, 1.1) : 5.6 * (1 - k(1.45, 1.7)); at(hero, lerp(D(), 1.0, k(0.6, 1.1)), 0, h); },
      shot() { at(cam, 3.2, 5.6 * side, lerp(1.1, 3.4, k(0.3, 1.1)) - 2.2 * k(1.42, 1.7)); at(look, 0.4, 0, t < 1.42 ? lerp(1.1, 4.6, k(0.3, 1.1)) : 4.6 - 3.6 * k(1.42, 1.65)); return 52; } },
    { name: 'Hollowed out', end: 3.1, slow: [9, 9], cues: [[0, () => { pose('cast', 3.0); sfx('nova', 0.5); }], [0.4, () => { sfx('howl', 0.5, 0.6); burst('magic', chest(), 1.4, 20, 0xb48cff); }], ...Array.from({ length: 14 }, (_, i) => [0.6 + i * 0.1, () => { const p = chest().clone(); for (const q of [0.15, 0.45, 0.75]) burst('magic', look2.copy(p).lerp(at(x, D(), 0, 1.4), q), 0.4, 5, 0xc9a8ff); if (i % 4 === 0) { e.model.hitFlash(); G.vfx.shake(0.1, 0.15); } }]), [2.05, () => { sfx('levelup', 0.4); burst('nova', at(x, D(), 0, 1), 0.8, undefined, 0xc9a8ff); gone(); }]], // its light is drawn out of it
      frame() { up = 1.3 * k(0.3, 1.5); tilt = -0.45 * k(0.3, 1.2); out = Math.sin(t * 47) * 0.05 * k(0.5, 1.8); if (!killed) e.model.setDissolve(0.62 * k(0.9, 2.05)); at(hero, D(), 0, 0); },
      shot() { const q = k(0, 3), a = lerp(0.9, 2.1, q), r = lerp(4.6, 3.6, q); at(cam, D() * 0.5 + Math.cos(a) * r, Math.sin(a) * r * side, 1.3); at(look, D() * 0.45, 0, 1.35); return 48; } },
    { name: 'Lost in the void', end: 3.1, slow: [1.0, 1.25], cues: [[0, () => { sfx('worm_hole'); pose('cast', 0.7); }], [0.75, () => { pose('attack2', 0.5); sfx('swing_heavy'); }], [0.98, () => { wound(2); sfx('hit_stone'); burst('slam', c, 1); }], [1.95, () => { const p = at(x, -5.4, 0, 1.9); burst('magic', p, 3, 50, 0xa45cff); burst('nova', p, 1.2, undefined, 0xa45cff); sfx('blink'); sfx('explosion', 0.4); G.vfx.shake(0.4, 0.4); kill(); }], [2.1, () => pose('flourish', 1.2)]], // kicked into a wormhole that closes behind it
      frame() { const q = Math.max(0, Math.min(1, (t - 0.98) / 0.97)), g = k(0.1, 0.8) * (1 - k(2.0, 2.4)); out = 5.4 * q * q; up = 1.6 * q; spin = 16 * q * q; size = 1 - 0.9 * q ** 3; at(hole.position, -5.6, 0, -0.5); hole.visible = g > 0.01; hole.userData.set(G.time, g, 3.6); at(hero, lerp(D(), D() - 0.5, k(0.75, 0.98)), 0, 0); },
      shot() { const q = k(0, 3); at(cam, D() + 2.2, 2.6 * side, 1.7); at(look, -2.6 - 1.2 * q, 0, 1.4); return 56; } },
  ];
  const look2 = V(), D = () => e.radius + 1.35;
  /** a circle on uneven, narrow ground: the hero only stands where there is ground */
  const solid = (a) => Math.abs(G.physics.groundAt(c.x + f.x * a, c.z + f.z * a, c.y + 1, 0.2).y - c.y) < 0.8;
  function play(victim, fn) {
    e = victim; done = fn; t = cue = up = out = spin = tilt = 0; size = 1; killed = false; c.copy(e.pos); f.subVectors(G.player.pos, c).setY(0); if (f.lengthSq() < 0.05) f.set(0, 0, 1); f.normalize(); s.set(f.z, 0, -f.x); side = Math.random() < 0.5 ? -1 : 1;
    let pool = STYLES.map((_, i) => i).filter((i) => i !== last && (i || solid(-D() - 0.6))); last = pool[Math.floor(Math.random() * pool.length)]; S = STYLES[last]; scale = e.model.object.scale.x; yaw = Math.atan2(f.x, f.z); e.model.play('stagger', 4); G.ui.prompt(null); G.ui.cinema(true); update(0);
  }
  function end() {
    kill(); hole.visible = false; e.model.object.scale.setScalar(scale); G.ui.cinema(false); at(hero, last ? D() : -D() - 0.6, 0, 0); hero.y = G.physics.groundAt(hero.x, hero.z, c.y + 1, 0.3).y; if (Math.abs(hero.y - c.y) > 1) hero.copy(c); G.player.puppet(0, hero, Math.atan2(-f.x, -f.z)); G.player.takeCamera(e, 0.7); G.ui.banner('Fatality', S.name); const fn = done; done = null; fn();
  }
  function update(dt) {
    if (t > 0.25 && (G.input.pressed('jump') || G.input.pressed('pause'))) { end(); return; }
    t += dt * (t > S.slow[0] && t < S.slow[1] ? 0.45 : 1); while (cue < S.cues.length && t >= S.cues[cue][0]) S.cues[cue++][1]();
    S.frame(); const o = e.model.object; at(o.position, -out, 0, up); o.rotation.set(tilt, yaw + spin, 0); o.scale.setScalar(scale * size); if (!killed) e.model.update(dt * 0.7);
    G.player.puppet(dt, hero, Math.atan2(-f.x, -f.z)); const fov = S.shot(), d = x.subVectors(cam, look).length(), wall = G.physics.raycast(look, x.divideScalar(d), d + 0.3, true); if (wall) cam.copy(look).addScaledVector(x, Math.max(1.2, wall.dist - 0.3));
    const C = G.camera; C.position.copy(cam); if (G.settings.shake !== false) C.position.add(G.vfx.shakeOffset); C.up.set(0, 1, 0); C.lookAt(look); C.fov = fov; C.updateProjectionMatrix(); C.updateMatrixWorld(); if (t >= S.end) end();
  }
  return { play, update, get on() { return !!done; }, speed: 1 };
}
