import * as THREE from 'three';
import { createPhysics } from './physics.js';
/** Walks level.path with real physics (no double jump). Returns a report. */
export function runBot(level) {
  const ph = createPhysics(); ph.setLevel(level);
  const b = { pos: level.spawn.pos.clone(), vel: new THREE.Vector3(), radius: 0.4, height: 1.8, onGround: false };
  const dt = 1 / 60, log = [], problems = [];
  const fmt = (v) => `(${v.x.toFixed(1)}, ${v.y.toFixed(1)}, ${v.z.toFixed(1)})`;
  for (let i = 0; i < 40; i++) ph.moveCharacter(b, dt);
  let t = 0;
  const upd = () => { t += dt; try { level.update?.(dt, t, b.pos); } catch (e) { problems.push('update threw ' + e.message); } };
  for (let i = 0; i < level.path.length; i++) {
    const w = level.path[i], target = w.pos; let ok = false, jumped = false, climbed = false; const start = b.pos.clone();
    for (let k = 0; k < 60 * 45; k++) {
      upd();
      const dx = target.x - b.pos.x, dz = target.z - b.pos.z, d = Math.hypot(dx, dz) || 1e-6;
      if (d < 0.7 && Math.abs(target.y - b.pos.y) < 1.6 && b.onGround) { ok = true; break; }
      const sp = Math.min(6.5, d * 8);
      b.vel.x = (dx / d) * sp; b.vel.z = (dz / d) * sp;
      if (w.move === 'climb') {
        const c = ph.findClimb(b.pos, { x: dx / d, z: dz / d });
        if (c) {
          climbed = true;
          b.pos.y += 2.6 * dt; b.vel.set(0, 0, 0);
          if (b.pos.y >= c.center.y + c.height - 0.35) { b.pos.y = c.center.y + c.height + 0.05; b.pos.x -= c.normal.x * 1.3; b.pos.z -= c.normal.z * 1.3; b.onGround = false; }
          continue;
        }
      }
      if (w.move === 'jump' && b.onGround && !jumped) {
        // run to the edge: jump when no support 0.5 m ahead or wall hit
        const g = ph.groundAt(b.pos.x + (dx / d) * 0.6, b.pos.z + (dz / d) * 0.6, b.pos.y + 0.5, 0.1);
        if (g.y < b.pos.y - 0.6 || b.hitWall || d < 2.2) { b.vel.y = 8.9; b.onGround = false; jumped = true; }
      } else if (w.move === 'jump' && b.onGround && jumped && b.hitWall) { b.vel.y = 8.9; b.onGround = false; }
      ph.moveCharacter(b, dt);
      if (b.pos.y < (level.killY ?? -50)) { problems.push(`waypoint ${i}: fell below killY`); break; }
      for (const hz of level.hazards || []) if (hz.test(b.pos)) { problems.push(`waypoint ${i} (${w.move}) target ${fmt(target)}: touched hazard ${hz.type} at ${fmt(b.pos)}`); k = 1e9; break; }
    }
    if (w.move === 'climb' && !climbed) problems.push(`waypoint ${i}: never attached to a climb face`);
    if (!ok) { problems.push(`waypoint ${i} (${w.move}) from ${fmt(start)} to ${fmt(target)} FAILED, stuck at ${fmt(b.pos)}`); b.pos.copy(target); b.pos.y += 0.3; b.vel.set(0, 0, 0); }
    log.push(ok);
  }
  // placement checks
  const place = (label, p) => {
    const g = ph.groundAt(p.x, p.z, p.y + 0.6, 0.3); if (Math.abs(g.y - p.y) > 0.6) problems.push(`${label} at ${fmt(p)} is not on ground (ground ${g.y.toFixed(2)})`);
    const body = { pos: p.clone(), vel: new THREE.Vector3(), radius: 0.45, height: 1.8, onGround: false }; body.pos.y = g.y + 0.05;
    for (let i = 0; i < 60; i++) ph.moveCharacter(body, dt);
    if (Math.hypot(body.pos.x - p.x, body.pos.z - p.z) > 0.8) problems.push(`${label} at ${fmt(p)} slides/pushed to ${fmt(body.pos)}`);
  };
  level.spawns.forEach((s, i) => place(`spawn ${i} ${s.type}`, s.pos)); place('boss', level.boss.pos);
  level.checkpoints.forEach((s, i) => place('checkpoint ' + i, s.pos)); (level.chests || []).forEach((s, i) => place('chest ' + i, s.pos)); (level.potions || []).forEach((s, i) => place('potion ' + i, s.pos));
  let meshes = 0, tris = 0, lights = 0;
  level.group.traverse((o) => { if (o.isMesh) { meshes++; const g = o.geometry; tris += ((g.index ? g.index.count : g.attributes.position.count) / 3) * (o.isInstancedMesh ? o.count : 1); } if (o.isLight) lights++; });
  return { waypoints: level.path.length, passed: log.filter(Boolean).length, seconds: Math.round(t), climbM: Math.round(level.boss.pos.y - level.spawn.pos.y), climbs: level.climbs.length, enemies: level.spawns.length, meshes, tris: Math.round(tris), lights, colliders: level.colliders.length, problems };
}
