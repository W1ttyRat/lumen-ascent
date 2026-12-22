// Makes every run different: moves and swaps the enemies and chests of a freshly built level, each within reach of its own area.
import * as THREE from 'three';
import { ENEMY_TYPES } from './enemies.js';

export function scatter(G, level, random = Math.random) {
  const P = G.physics, a = new THREE.Vector3(), b = new THREE.Vector3(), boss = level.boss, B = level.bounds;
  const far = (p, list, d) => list.every((q) => Math.hypot(p.x - q.x, p.z - q.z) > d || Math.abs(p.y - q.y) > 6);
  const hazard = (p) => (level.hazards || []).some((h) => h.test(p));
  /** Walks from p over even ground in one direction; null when a wall, a drop, a hazard or the arena is in the way. */
  function wander(p, yaw, r) {
    const q = p.clone(), dx = Math.sin(yaw), dz = Math.cos(yaw); q.y = P.groundAt(p.x, p.z, p.y + 0.6, 0.2).y; if (Math.abs(q.y - p.y) > 0.8) return null;
    for (const h of [0.5, 1.3]) if (!P.lineOfSight(a.copy(q).setY(q.y + h), b.set(p.x + dx * (r + 0.8), q.y + h + 0.4, p.z + dz * (r + 0.8)))) return null;
    for (let d = 0.5; d <= r + 1; d += 0.5) { const x = p.x + dx * d, z = p.z + dz * d, y = P.groundAt(x, z, q.y + 0.6, 0.2).y; if (Math.abs(y - q.y) > 0.45 || hazard(a.set(x, y + 0.05, z))) return null; if (d <= r) q.set(x, y, z); }
    if (B && (q.x < B.minX + 2 || q.x > B.maxX - 2 || q.z < B.minZ + 2 || q.z > B.maxZ - 2)) return null;
    if (boss && Math.hypot(q.x - boss.arena.center.x, q.z - boss.arena.center.z) < boss.arena.radius + 2 && Math.abs(q.y - boss.arena.center.y) < 8) return null;
    for (let i = 0; i < 8; i++) { // room to stand on all sides
      const s = Math.sin(i * 0.785), c = Math.cos(i * 0.785); if (Math.abs(P.groundAt(q.x + s * 0.8, q.z + c * 0.8, q.y + 0.6, 0.1).y - q.y) > 0.35) return null;
      if (P.raycast(a.copy(q).setY(q.y + 0.5), b.set(s, 0, c), 0.9)) return null;
    }
    return q;
  }
  function near(p, min, max, ok) { for (let i = 0; i < 16; i++) { const q = wander(p, random() * 6.283, min + (max - min) * Math.sqrt(random())); if (q && ok(q)) return q; } return null; }

  const old = level.spawns || [], kinds = [false, true].map((elite) => [...new Set(old.map((s) => s.type).filter((t) => !!ENEMY_TYPES[t].elite === elite))]), taken = [], spawns = [];
  // Nobody waits right at the start: who would, joins another group.
  const safe = old.filter((s) => far(s.pos, [level.spawn.pos], 27));
  const add = (s) => { const pool = kinds[+!!ENEMY_TYPES[s.type].elite], start = [level.spawn.pos], pos = near(s.pos, 0, 9, (q) => far(q, taken, 1.8) && far(q, start, 24)) || (!far(s.pos, start, 24) && (safe.length || null) && near(safe[Math.floor(random() * safe.length)].pos, 0, 9, (q) => far(q, taken, 1.8) && far(q, start, 24))) || s.pos.clone(); taken.push(pos); spawns.push({ ...s, pos, type: random() < 0.5 ? s.type : pool[Math.floor(random() * pool.length)] }); };
  for (const s of old) { const elite = ENEMY_TYPES[s.type].elite, r = random(); if (elite || r > 0.1) add(s); if (!elite && r > 0.82) add(s); }
  level.spawns = spawns;

  const chests = level.chests || [], spots = chests.map((c) => c.pos), keep = [level.spawn.pos, ...(level.checkpoints || []).map((c) => c.pos), ...(level.climbs || []).map((c) => c.center), ...(level.potions || []).map((p) => p.pos), ...(level.loot || []), ...(level.merchant ? [level.merchant.pos || level.merchant] : [])];
  const road = (level.path || []).filter((w) => w.move === 'walk').map((w) => w.pos), anchors = [...spots, ...spots, ...road, ...old.map((s) => s.pos)], placed = [];
  level.chests = chests.map((c) => {
    for (let i = 0; i < 40; i++) {
      const o = anchors[Math.floor(random() * anchors.length)], q = near(o, 2.5, 9, (p) => far(p, placed, 16) && far(p, keep, 2.6) && far(p, road, 2) && far(p, taken, 1.6)); if (!q) continue;
      placed.push(q); return { ...c, pos: q, yaw: Math.atan2(o.x - q.x, o.z - q.z) };
    }
    placed.push(c.pos); return c;
  });
}
