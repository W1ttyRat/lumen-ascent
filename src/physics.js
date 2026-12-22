import * as THREE from 'three';
export const GRAVITY = 22;
const CELL = 8;
const STEP = 0.5;
const MIN_NY = 0.62; // terrain steeper than this is not walkable
const EPS = 1e-4;

export function makeBox(cx, cy, cz, hx, hy, hz, yaw = 0, extra = {}) {
  return { type: 'box', center: new THREE.Vector3(cx, cy, cz), half: new THREE.Vector3(hx, hy, hz), yaw, ...extra };
}
export function makeCyl(cx, cy, cz, radius, halfH, extra = {}) {
  return { type: 'cyl', center: new THREE.Vector3(cx, cy, cz), radius, halfH, ...extra };
}

export function createPhysics() {
  let heightAt = () => 0, colliders = [], climbs = [], bounds = null;
  let grid = new Map();
  let dynamics = [];
  let stamp = 1;
  const near = [];
  const key = (i, j) => i * 73856 + j;
  const reach = (c) => (c.type === 'box' ? Math.hypot(c.half.x, c.half.z) : c.radius);
  const top = (c) => c.center.y + (c.type === 'box' ? c.half.y : c.halfH);
  const bottom = (c) => c.center.y - (c.type === 'box' ? c.half.y : c.halfH);

  function insert(c) {
    c._cos = Math.cos(c.yaw || 0); c._sin = Math.sin(c.yaw || 0); c._stamp = 0;
    if (c.dynamic) { dynamics.push(c); return; }
    const r = reach(c);
    for (let i = Math.floor((c.center.x - r) / CELL); i <= Math.floor((c.center.x + r) / CELL); i++)
      for (let j = Math.floor((c.center.z - r) / CELL); j <= Math.floor((c.center.z + r) / CELL); j++) {
        const k = key(i, j);
        let a = grid.get(k); if (!a) grid.set(k, (a = []));
        a.push(c);
      }
  }
  function query(x, z, r) {
    near.length = 0; stamp++;
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
        const a = grid.get(key(i, j)); if (!a) continue;
        for (const c of a) if (c._stamp !== stamp && !c.disabled) { c._stamp = stamp; near.push(c); }
      }
    for (const c of dynamics) if (!c.disabled) near.push(c);
    return near;
  }
  // Signed horizontal separation. out: nx,nz (push direction), d (distance from surface, <0 inside)
  const sep = { nx: 0, nz: 0, d: 0 };
  function separation(c, x, z) {
    const dx = x - c.center.x, dz = z - c.center.z;
    if (c.type === 'cyl') {
      const l = Math.hypot(dx, dz);
      sep.d = l - c.radius; sep.nx = l > EPS ? dx / l : 1; sep.nz = l > EPS ? dz / l : 0;
      return sep;
    }
    // world -> local (inverse of rotation.y = yaw)
    const lx = dx * c._cos - dz * c._sin, lz = dx * c._sin + dz * c._cos;
    const qx = Math.abs(lx) - c.half.x, qz = Math.abs(lz) - c.half.z;
    let nx, nz;
    if (qx > 0 || qz > 0) {
      const ox = Math.max(qx, 0), oz = Math.max(qz, 0), l = Math.hypot(ox, oz);
      sep.d = l; nx = (ox / l) * Math.sign(lx || 1); nz = (oz / l) * Math.sign(lz || 1);
    } else if (qx > qz) { sep.d = qx; nx = Math.sign(lx || 1); nz = 0; } else { sep.d = qz; nx = 0; nz = Math.sign(lz || 1); }
    sep.nx = nx * c._cos + nz * c._sin; sep.nz = -nx * c._sin + nz * c._cos;
    return sep;
  }
  function terrainNormal(x, z, out) {
    const e = 0.35;
    out.set(heightAt(x - e, z) - heightAt(x + e, z), 2 * e, heightAt(x, z - e) - heightAt(x, z + e));
    return out.normalize();
  }
  const ground = { y: 0, collider: null };
  /** Highest standable surface at (x,z) whose top is <= maxY. */
  function groundAt(x, z, maxY, radius = 0.2) {
    ground.y = heightAt(x, z); ground.collider = null;
    for (const c of query(x, z, radius + 0.1)) {
      const t = top(c);
      if (t > maxY || t <= ground.y) continue;
      if (separation(c, x, z).d < radius) { ground.y = t; ground.collider = c; }
    }
    return ground;
  }
  const tn = new THREE.Vector3();

  /** body {pos(feet), vel, radius, height, onGround, ground, flying?} */
  function moveCharacter(b, dt) {
    const p = b.pos, v = b.vel;
    if (b.onGround && b.ground && b.ground.velocity) { p.x += b.ground.velocity.x * dt; p.z += b.ground.velocity.z * dt; p.y += b.ground.velocity.y * dt; }
    if (!b.flying) v.y = Math.max(v.y - GRAVITY * dt, -45);
    const dist = Math.hypot(v.x, v.y, v.z) * dt;
    const n = Math.min(12, Math.max(1, Math.ceil(dist / (b.radius * 0.5))));
    const h = dt / n;
    const wasGround = b.onGround;
    b.onGround = false; b.hitWall = false; b.landSpeed = 0;
    let grounded = wasGround;
    for (let s = 0; s < n; s++) {
      const ox = p.x, oz = p.z;
      p.x += v.x * h; p.z += v.z * h;
      if (bounds) { p.x = Math.min(Math.max(p.x, bounds.minX), bounds.maxX); p.z = Math.min(Math.max(p.z, bounds.minZ), bounds.maxZ); }
      const step = grounded ? STEP : 0.25;
      // walls
      for (let it = 0; it < 3; it++) {
        let any = false;
        for (const c of query(p.x, p.z, b.radius + 0.1)) {
          if (top(c) <= p.y + step || bottom(c) >= p.y + b.height) continue;
          const q = separation(c, p.x, p.z);
          if (q.d < b.radius - EPS) {
            const push = b.radius - q.d; p.x += q.nx * push; p.z += q.nz * push;
            const vn = v.x * q.nx + v.z * q.nz;
            if (vn < 0) { v.x -= vn * q.nx; v.z -= vn * q.nz; }
            any = true; b.hitWall = true;
          }
        }
        if (!any) break;
      }
      // steep terrain
      if (!b.flying) {
        const th = heightAt(p.x, p.z);
        if (th > p.y + 0.02) {
          terrainNormal(p.x, p.z, tn);
          if (tn.y < MIN_NY && groundAt(p.x, p.z, p.y + step, b.radius * 0.6).collider === null) {
            const l = Math.hypot(tn.x, tn.z) || 1, nx = tn.x / l, nz = tn.z / l;
            const mv = (p.x - ox) * nx + (p.z - oz) * nz;
            if (mv < 0) { p.x -= mv * nx; p.z -= mv * nz; }
            if (heightAt(p.x, p.z) > p.y + 0.3) { p.x = ox; p.z = oz; }
            const vn = v.x * nx + v.z * nz; if (vn < 0) { v.x -= vn * nx; v.z -= vn * nz; }
            b.hitWall = true;
          }
        }
      }
      // vertical
      const prevY = p.y;
      p.y += v.y * h;
      if (v.y > 0) {
        for (const c of query(p.x, p.z, b.radius)) {
          const bt = bottom(c);
          if (bt >= prevY + b.height - 0.15 && bt < p.y + b.height && separation(c, p.x, p.z).d < b.radius * 0.7) { p.y = bt - b.height; v.y = 0; }
        }
      }
      const g = groundAt(p.x, p.z, Math.max(prevY, p.y) + step, b.radius * 0.6);
      const snap = grounded && v.y <= 0 ? 0.4 : 0;
      if (p.y <= g.y + snap && v.y <= 0.01) {
        if (!wasGround && !b.onGround) b.landSpeed = -v.y;
        p.y = g.y; b.ground = g.collider; b.onGround = true; grounded = true;
        if (!g.collider && !b.flying && terrainNormal(p.x, p.z, tn).y < MIN_NY - 0.07) { // slide off cliffs
          p.x += tn.x * 5 * h; p.z += tn.z * 5 * h; p.y = Math.max(heightAt(p.x, p.z), p.y - 9 * h); b.onGround = false; grounded = false; v.y = -4;
        } else v.y = b.flying ? Math.max(v.y, 0) : -1;
      } else { if (p.y < g.y) { p.y = g.y; } grounded = false; b.onGround = false; b.ground = null; }
    }
    b.coyote = b.onGround ? 0.12 : Math.max(0, (b.coyote || 0) - dt);
    return b;
  }

  /** Ray vs colliders + terrain. dir normalized. Returns {dist, collider} or null. */
  function raycast(o, d, maxDist, forCamera = false) {
    let best = maxDist, hit = null, found = false;
    const seen = ++stamp;
    const test = (c) => {
      if (c.disabled || (forCamera && c.noCamera)) return;
      let t0 = 0, t1 = best;
      const ty = top(c), by = bottom(c);
      if (Math.abs(d.y) < 1e-6) { if (o.y < by || o.y > ty) return; } else {
        let a = (by - o.y) / d.y, b = (ty - o.y) / d.y; if (a > b) { const q = a; a = b; b = q; }
        t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) return;
      }
      const dx = o.x - c.center.x, dz = o.z - c.center.z;
      if (c.type === 'cyl') {
        const A = d.x * d.x + d.z * d.z, B = dx * d.x + dz * d.z, C = dx * dx + dz * dz - c.radius * c.radius;
        if (A < 1e-9) { if (C > 0) return; } else { const D = B * B - A * C; if (D < 0) return; const q = Math.sqrt(D); t0 = Math.max(t0, (-B - q) / A); t1 = Math.min(t1, (-B + q) / A); }
      } else {
        const lx = dx * c._cos - dz * c._sin, lz = dx * c._sin + dz * c._cos, rx = d.x * c._cos - d.z * c._sin, rz = d.x * c._sin + d.z * c._cos;
        for (const [p, r, e] of [[lx, rx, c.half.x], [lz, rz, c.half.z]]) {
          if (Math.abs(r) < 1e-6) { if (Math.abs(p) > e) return; } else { let a = (-e - p) / r, b = (e - p) / r; if (a > b) { const q = a; a = b; b = q; } t0 = Math.max(t0, a); t1 = Math.min(t1, b); }
        }
      }
      if (t0 > t1 || t0 <= 0) return; // rays that start inside are ignored
      if (t0 < best) { best = t0; hit = c; found = true; }
    };
    const steps = Math.ceil(maxDist / (CELL * 0.45));
    for (let s = 0; s <= steps; s++) {
      const t = Math.min(maxDist, s * CELL * 0.45), i = Math.floor((o.x + d.x * t) / CELL), j = Math.floor((o.z + d.z * t) / CELL);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const arr = grid.get(key(i + a, j + b)); if (!arr) continue;
        for (const c of arr) if (c._stamp !== seen) { c._stamp = seen; test(c); }
      }
    }
    for (const c of dynamics) test(c);
    const st = 0.4;
    for (let t = st; t < best; t += st) if (o.y + d.y * t < heightAt(o.x + d.x * t, o.z + d.z * t)) { best = t - st * 0.5; hit = null; found = true; break; }
    return found ? { dist: best, collider: hit } : null;
  }
  const lineDir = new THREE.Vector3();
  function lineOfSight(a, b) {
    lineDir.subVectors(b, a); const l = lineDir.length(); if (l < 0.01) return true;
    return !raycast(a, lineDir.multiplyScalar(1 / l), l - 0.1);
  }
  /** Climb face the character touches while moving along dir, or null. */
  function findClimb(pos, dir, radius = 0.4, reachDist = 0.45) {
    for (const c of climbs) {
      const dx = pos.x - c.center.x, dz = pos.z - c.center.z;
      const out = dx * c.normal.x + dz * c.normal.z, side = dx * -c.normal.z + dz * c.normal.x;
      if (out < -0.2 || out > radius + reachDist || Math.abs(side) > c.width / 2) continue;
      if (pos.y < c.center.y - 0.8 || pos.y > c.center.y + c.height - 0.3) continue;
      if (dir.x * c.normal.x + dir.z * c.normal.z > -0.35) continue;
      return c;
    }
    return null;
  }
  return {
    makeBox, makeCyl,
    setLevel(level) {
      heightAt = level.heightAt; colliders = level.colliders || []; climbs = level.climbs || []; bounds = level.bounds || null;
      grid = new Map(); dynamics = []; for (const c of colliders) insert(c);
    },
    addCollider(c) { colliders.push(c); insert(c); return c; },
    heightAt: (x, z) => heightAt(x, z),
    /** is something solid in the way of a thing r wide, standing at height y? */
    blocked: (x, z, y, r) => query(x, z, r).some((c) => { const h = c.type === 'box' ? c.half.y : c.halfH; return c.center.y + h > y + 0.6 && c.center.y - h < y + 3 && separation(c, x, z).d < r; }),
    groundAt, moveCharacter, raycast, lineOfSight, findClimb, terrainNormal, query,
    get climbs() { return climbs; },
  };
}
