// Level 9 - Drowned Athenaeum. A flooded library that winds around its own tower: shelves like cliffs, books for bridges, a wizard on the roof.
import * as THREE from 'three';
import { createKit, glowMat, V } from './kit.js';

const TOP = V(0, 48, 0), R0 = 19, FLOOR = -30;
const at = (a, r) => [Math.sin(a) * r, Math.cos(a) * r];

export function createLevel(G) {
  const K = createKit(G, 909), { put, bb, block, drum, stairs, climb, rock, walk, jump, up, rr, R, mats, group, colliders } = K, tex = G.tex;
  const tri = (n, o) => tex.triplanar(n, { vertexColors: true, ...o });
  Object.assign(mats, {
    floor: tri('cobble', { scale: 0.25, color: 0x8a94b4 }), brick: tri('stonebrick', { scale: 0.16, color: 0x6c7598 }), trim: tri('plaster', { scale: 0.3, color: 0xb8bcd4 }), wood: tri('wood', { scale: 0.35, color: 0x7c5236 }), dark: tri('wood', { scale: 0.4, color: 0x4a3230 }), gold: tri('gold', { scale: 0.5, color: 0xffd890 }), rockm: tri('cliff', { scale: 0.1, color: 0x5a6284 }),
    page: tri('plaster', { scale: 1.2, color: 0xe8dcbc }), book: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), rune: glowMat(0.5, 1.0, 2.8), lamp: glowMat(2.6, 1.7, 0.7), glass: new THREE.MeshStandardMaterial({ color: 0x7a9cff, emissive: 0x1c3a9a, transparent: true, opacity: 0.55, roughness: 0.1 }),
  });
  const cyl = (a, b, h, n = 12) => new THREE.CylinderGeometry(a, b, h, n), solid = (x, y, z, r, h) => colliders.push(G.physics.makeCyl(x, y + h / 2, z, r, h / 2)), INK = [0x8a2a34, 0x2a4a8a, 0x2a6a54, 0x7a5a24, 0x5a3478, 0x8a6a4a, 0x384058];
  const lampAt = [];

  /* ---- parts ---- */
  /** shelf wall filled with books; faces +z before turning by ry */
  function shelf(x, y, z, ry, w, h, gap = 0.12) {
    const c = Math.cos(ry), s = Math.sin(ry), p = (m, g, a, b, d, o = {}) => put(m, g, x + a * c + d * s, y + b, z - a * s + d * c, { ...o, ry: ry + (o.ry || 0) }), rows = Math.max(2, Math.round(h / 1.15)), rh = h / rows; p('dark', bb(w, h, 0.2), 0, h / 2, -0.4); for (const q of [-1, 1]) { p('wood', bb(0.26, h + 0.3, 1.0), q * w / 2, h / 2, 0); p('gold', new THREE.SphereGeometry(0.16, 8, 6), q * w / 2, h + 0.35, 0.2); } p('wood', bb(w + 0.6, 0.32, 1.2), 0, h + 0.1, 0);
    for (let i = 0; i < rows; i++) { p('wood', bb(w, 0.12, 0.95), 0, i * rh + 0.06, 0); for (let a = -w / 2 + 0.25; a < w / 2 - 0.35;) { const bw = rr(0.14, 0.34), bh = rh * rr(0.55, 0.84); if (R() > gap) { const tint = INK[R() * INK.length | 0]; p('book', new THREE.BoxGeometry(bw * 0.92, bh, rr(0.5, 0.68)), a + bw / 2, i * rh + 0.12 + bh / 2, 0.02, { tint, vary: 0.3, rz: R() < 0.08 ? 0.18 : 0 }); if (R() < 0.3) p('gold', new THREE.BoxGeometry(bw * 0.95, 0.04, 0.02), a + bw / 2, i * rh + 0.12 + bh * 0.75, 0.37); } a += bw; } }
    colliders.push(G.physics.makeBox(x, y + h / 2, z, w / 2 + 0.1, h / 2 + 0.2, 0.55, ry));
  }
  /** a closed book large enough to stand on; top face at y */
  function tomeStep(x, y, z, hx, hz, yaw, tint) { put('book', bb(hx * 2 + 0.3, 0.2, hz * 2 + 0.3, 0.06), x, y - 0.1, z, { ry: yaw, tint }); put('page', bb(hx * 2, 0.8, hz * 2, 0.05), x, y - 0.6, z, { ry: yaw }); put('book', bb(hx * 2 + 0.3, 0.2, hz * 2 + 0.3, 0.06), x, y - 1.1, z, { ry: yaw, tint }); put('book', bb(0.24, 1.2, hz * 2 + 0.3, 0.1), x - Math.cos(yaw) * (hx + 0.1), y - 0.6, z + Math.sin(yaw) * (hx + 0.1), { ry: yaw, tint }); put('gold', new THREE.RingGeometry(hx * 0.42, hx * 0.5, 28).rotateX(-Math.PI / 2), x, y + 0.02, z, { ry: yaw }); put('rune', new THREE.CircleGeometry(hx * 0.2, 6).rotateX(-Math.PI / 2), x, y + 0.02, z, { ry: yaw }); colliders.push(G.physics.makeBox(x, y - 0.6, z, hx + 0.15, 0.6, hz + 0.15, yaw)); }
  function lamp(x, y, z, s = 1) { put('gold', cyl(0.3, 0.4, 0.2, 10), x, y + 0.1, z, { s }); put('gold', cyl(0.06, 0.08, 2.6, 8), x, y + 1.4 * s, z, { s }); put('lamp', new THREE.SphereGeometry(0.24, 12, 10), x, y + 2.9 * s, z, { s }); for (let i = 0; i < 3; i++) put('gold', new THREE.TorusGeometry(0.36, 0.025, 5, 20), x, y + 2.9 * s, z, { s, ry: i * 1.05 }); solid(x, y, z, 0.32 * s, 2.8 * s); lampAt.push([x, y + 2.9 * s, z]); }
  function pillar(x, y, z, h, r = 0.7) { put('trim', cyl(r * 1.3, r * 1.4, 0.5, 8), x, y + 0.25, z); put('brick', cyl(r, r, h, 12), x, y + h / 2, z); for (const k of [0.2, 0.8]) put('gold', new THREE.TorusGeometry(r + 0.02, 0.07, 6, 20).rotateX(Math.PI / 2), x, y + h * k, z); put('trim', cyl(r * 1.5, r * 1.1, 0.6, 8), x, y + h, z); solid(x, y, z, r * 1.1, h); }
  function pile(x, y, z, n) { for (let i = 0; i < n; i++) { const a = R() * 6.28, d = Math.sqrt(R()) * 1.1; put('book', bb(rr(0.5, 0.8), rr(0.12, 0.24), rr(0.35, 0.55), 0.03), x + Math.sin(a) * d, y + 0.1 + (1.1 - d) * R() * 0.8, z + Math.cos(a) * d, { ry: R() * 6, rx: rr(-0.2, 0.2), tint: INK[R() * INK.length | 0], vary: 0.3 }); } }
  function desk(x, y, z, ry) { put('wood', bb(2.6, 0.14, 1.2), x, y + 0.95, z, { ry }); for (const [a, b] of [[-1.1, -0.4], [1.1, -0.4], [-1.1, 0.4], [1.1, 0.4]]) put('dark', cyl(0.07, 0.05, 0.9, 8), x + a * Math.cos(ry) + b * Math.sin(ry), y + 0.45, z - a * Math.sin(ry) + b * Math.cos(ry)); put('page', bb(0.8, 0.05, 0.55), x, y + 1.05, z, { ry: ry + 0.2 }); put('lamp', cyl(0.04, 0.05, 0.22, 6), x + Math.cos(ry), y + 1.14, z - Math.sin(ry)); colliders.push(G.physics.makeBox(x, y + 0.5, z, 1.3, 0.55, 0.6, ry)); }
  function slab(x, y, z, hx, hz, yaw = 0) { block('floor', x, y, z, hx, 1.4, hz, { yaw, r: 0.12, vary: 0.02 }); put('gold', bb(hx * 2 + 0.12, 0.14, hz * 2 + 0.12), x, y - 0.45, z, { ry: yaw }); put('brick', bb(hx * 1.8, 1.6, hz * 1.8, 0.3), x, y - 2, z, { ry: yaw }); put('rockm', rock(1, 3, 0.35, x), x, y - 4.6, z, { s: [hx * 0.85, 4, hz * 0.85], ry: yaw }); }

  /* ---- the tower everything winds around ---- */
  drum('brick', 0, TOP.y - 0.8, 0, 13.2, TOP.y + 30, { seg: 40, vary: 0.03 }); for (let y = -2; y < 46; y += 8) { put('trim', new THREE.TorusGeometry(13.3, 0.4, 8, 60).rotateX(Math.PI / 2), 0, y, 0); for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6 + (y % 16 ? 0.26 : 0), [x, z] = at(a, 13.25); if (i % 3 !== 1) { put('lamp', bb(1.3, 3.2, 0.12), x, y + 4.2, z, { ry: a }); put('lamp', cyl(0.65, 0.65, 0.12, 16).rotateX(Math.PI / 2), x, y + 5.8, z, { ry: a }); for (const q of [-0.35, 0, 0.35]) put('dark', bb(0.07, 3.9, 0.2), x + Math.cos(a) * q, y + 4.4, z - Math.sin(a) * q, { ry: a }); put('trim', bb(2, 0.3, 0.5), x, y + 2.5, z, { ry: a }); } else put('gold', new THREE.TorusGeometry(1.1, 0.09, 6, 26), x, y + 4.4, z, { ry: a }); } }

  /* ---- route pieces: [x, y, z] ---- */
  // 1. reading hall
  slab(0, 0, 58, 15, 19); for (const s of [-1, 1]) for (let i = 0; i < (s > 0 ? 3 : 4); i++) shelf(s * 14, 0, 70 - i * 8, -s * Math.PI / 2, 6.6, rr(6.5, 10)); for (const s of [-1, 1]) for (const z of [74.5, 58, 42]) pillar(s * 9.5, 0, z, z === 58 ? 7 : 9); for (const [x, z, a] of [[-5.5, 64, 0.1], [5.5, 62, -0.1], [-6, 51, 0], [6, 50, 0.2]]) desk(x, 0, z, a); lamp(-3, 0, 72); lamp(3, 0, 72); lamp(-3, 0, 45); lamp(10, 0, 45); pile(4, 0, 56, 14); pile(-10, 0, 67, 12); put('rune', new THREE.RingGeometry(2.2, 2.36, 48).rotateX(-Math.PI / 2), 0, 0.03, 58); put('rune', new THREE.RingGeometry(1.2, 1.28, 6).rotateX(-Math.PI / 2), 0, 0.03, 58);
  // 2. flying books to the east stacks
  const A = [[17.6, 1.0, 45.4], [21.6, 2.0, 42.6], [25.6, 3.0, 39.6], [29.4, 4.0, 36]]; A.forEach(([x, y, z], i) => tomeStep(x, y, z, 1.7, 1.35, 0.75 + i * 0.1, INK[i]));
  slab(38, 5, 24, 9, 12.5); for (const z of [31, 23.4]) shelf(46.4, 5, z, -Math.PI / 2, 6.4, 8); shelf(34.5, 5, 25, Math.PI / 2, 6, 5); desk(41, 5, 21, 1.5); lamp(45.5, 5, 35); lamp(30.4, 5, 15); pile(43, 5, 17, 14);
  // 3. spiral stair around the tower: three flights
  stairs('floor', 38, 5, 12.4, Math.PI, 5, 7, 13); slab(38, 12, -7, 6.5, 6.6); lamp(43.4, 12, -2); shelf(38, 12, -13, 0, 9, 6); // landing
  const B = [[29.4, 13, -10], [25.8, 14, -13.6], [23.4, 15, -18]]; B.forEach(([x, y, z], i) => tomeStep(x, y, z, 1.6, 1.4, 2.2 - i * 0.3, INK[i + 2]));
  // 4. north reading room, climb the great shelf
  slab(9, 16, -28, 15, 8.4); for (const x of [-1.5, 19]) shelf(x, 16, -35.6, 0, 8.6, 9); pillar(22.6, 16, -21.4, 7); pillar(-4.6, 16, -21.4, 4); desk(14, 16, -31, 0.2); lamp(2, 16, -21); lamp(22, 16, -33); pile(17, 16, -23, 16); pile(1, 16, -32.8, 10);
  slab(-21, 25, -28, 13, 8.4); block('dark', -9.4, 24.96, -28, 1.5, 10.4, 5.4, { r: 0.1 }); climb(-7.86, 16, -28, 6, 9, Math.PI / 2, 'wood', 'rune'); for (let i = 0; i < 7; i++) for (let j = -5; j <= 5; j++) put('book', new THREE.BoxGeometry(0.3, 0.95, rr(0.75, 0.95)), Math.abs(j) > 3 ? -7.9 : -7.98, 17 + i * 1.15, -28 + j, { tint: INK[(i + j + 20) % 7], vary: 0.3 });
  shelf(-21, 25, -35.6, 0, 12, 8); desk(-18, 25, -31, -0.3); lamp(-13, 25, -21.4); lamp(-32.6, 25, -34.6); pile(-26, 25, -33, 14);
  // 5. turning folios to the west gallery
  const D = [[-36.8, 26, -24.6], [-40, 27, -21], [-41.4, 28, -16.4]]; D.forEach(([x, y, z], i) => tomeStep(x, y, z, 1.6, 1.4, 0.8 + i * 0.35, INK[i + 1]));
  slab(-40, 29, 0, 7.5, 12.6); for (const z of [-7.4, 0, 7.4]) shelf(-46.6, 29, z, Math.PI / 2, 6.4, 7.5); lamp(-34, 29, -10.6); lamp(-34, 29, 10.6); pile(-43, 29, 4, 14); pillar(-34.4, 29, 0, 6);
  // 6. up to the south balcony, then the last stair
  stairs('floor', -40, 29, 12.4, 0, 5, 8.6, 15); slab(-36, 37.6, 33.6, 9, 6.6); lamp(-43.6, 37.6, 38.6); shelf(-37, 37.6, 39.4, Math.PI, 9, 7); pile(-31, 37.6, 37.6, 10);
  const E0 = [[-23.8, 38.6, 32.2], [-19.4, 39.6, 32.8], [-15, 40.6, 32]]; E0.forEach(([x, y, z], i) => tomeStep(x, y, z, 1.6, 1.4, 1.5 + i * 0.12, INK[i + 3])); slab(-3, 41.4, 32.4, 8.4, 5); lamp(4.2, 41.4, 36.2); lamp(-10, 41.4, 36.2); pillar(4, 41.4, 28.6, 5);
  stairs('floor', 0, 41.4, 30, Math.PI, 6.4, 6.6, 11);
  // 7. roof
  drum('floor', TOP.x, TOP.y, TOP.z, R0, 2.4, { seg: 48, vary: 0.02 }); drum('brick', 0, TOP.y - 2.3, 0, 16.4, 3, { seg: 40 }); put('gold', new THREE.TorusGeometry(R0, 0.24, 8, 80).rotateX(Math.PI / 2), 0, TOP.y - 0.3, 0); K.rim('trim', 0, TOP.y, 0, R0 - 0.6, 1.0, [[0, 0.24]], { r: 0.1 });
  for (const r of [4, 9.6, 15.8]) put('rune', new THREE.RingGeometry(r, r + 0.13, 90).rotateX(-Math.PI / 2), 0, TOP.y + 0.04, 0); const COL = ['#ff7a2a', '#5ac8ff', '#ffe25a', '#8aff4a', '#b46aff']; COL.forEach((c, i) => { const a = Math.PI + (i - 2) * 1.2566, [x, z] = at(a, 12.7); mats['sig' + i] = glowMat(...new THREE.Color(c).multiplyScalar(1.9).toArray()); put('sig' + i, new THREE.RingGeometry(1.55, 1.75, 40).rotateX(-Math.PI / 2), x, TOP.y + 0.04, z); for (let k = 0; k < 3 + i; k++) put('sig' + i, new THREE.PlaneGeometry(0.1, 2.3).rotateX(-Math.PI / 2), x, TOP.y + 0.04, z, { ry: k * Math.PI / (3 + i) }); const [px, pz] = at(a, R0 + 1.8); drum('brick', px, TOP.y + 0.2, pz, 1.5, 6, { seg: 10 }); pillar(px, TOP.y, pz, 5, 0.6); put('sig' + i, new THREE.OctahedronGeometry(0.8, 0), px, TOP.y + 7, pz, { s: [1, 1.5, 1] }); });
  for (let i = 0; i < 20; i++) { const a = i * 0.314, [x, z] = at(a, 15.2); put('rune', new THREE.PlaneGeometry(0.09, 0.7).rotateX(-Math.PI / 2), x, TOP.y + 0.04, z, { ry: a }); }

  /* ---- what is left of the rest ---- */
  const nooks = [[-19, 0.4, 66, 3], [22, 0.4, 66, 3], [52, 5.4, 12, 3], [48, 12.4, -10, 3], [28, 16.4, -40, 3], [-38, 25.4, -38, 3], [-52, 29.4, 13, 3], [-49, 38, 30, 3]]; for (const [x, y, z, r] of nooks) { drum('floor', x, y, z, r, 1.2, { seg: 9 }); put('rockm', rock(1, 2, 0.4, x), x, y - 3, z, { s: [r * 0.9, 3, r * 0.9] }); pile(x - 1, y, z - 1.2, 8); }
  for (let i = 0; i < 60; i++) { const a = R() * 6.283, d = rr(70, 175), y = rr(-28, 60), [x, z] = at(a, d); if (i % 3 === 0) { const h = rr(16, 40); put('brick', bb(rr(5, 10), h, rr(5, 10)), x, y - 6, z, { ry: a, rz: rr(-0.1, 0.1) }); for (let k = 0; k < 5; k++) put('lamp', bb(0.9, 1.8, 0.1), x - Math.sin(a) * 5.2 + rr(-2, 2), y - 6 + rr(-h, h) * 0.4, z - Math.cos(a) * 5.2, { ry: a }); } else put('book', bb(rr(4, 9), rr(1, 2.4), rr(3, 6), 0.2), x, y, z, { ry: R() * 6, rx: rr(-0.5, 0.5), rz: rr(-0.5, 0.5), tint: INK[i % 7] }); }
  const sea = K.water(0, FLOOR + 14, 0, 700, 700, '#14286a', 0.3); K.finish(['rune', 'lamp', ...COL.map((_, i) => 'sig' + i)]);

  /* ---- loose pages and books in the air ---- */
  const flock = []; { const g = new THREE.PlaneGeometry(0.5, 0.7, 4, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, 0.12 * Math.sin(p.getX(i) * 6)); g.computeVertexNormals(); const m = new THREE.MeshStandardMaterial({ color: 0xf2e6c8, side: THREE.DoubleSide, emissive: 0x4a5a9a, emissiveIntensity: 0.4 }), n = 170, mesh = new THREE.InstancedMesh(g, m, n); mesh.frustumCulled = false; for (let i = 0; i < n; i++) flock.push([R() * 6.283, rr(15, 60), rr(-6, 58), rr(0.03, 0.12) * (R() < 0.5 ? -1 : 1), R() * 6]); K.disposables.push(g, m); group.add(mesh); flock.mesh = mesh; }
  const lights = [[0, 3.4, 70, '#ffc880'], [38, 9, 25, '#ffc880'], [8, 20, -27, '#8ab0ff'], [-40, 33, 0, '#ffc880'], [0, 54, 0, '#8a9cff']].map(([x, y, z, c]) => { const l = new THREE.PointLight(c, 48, 22, 1.7); l.position.set(x, y, z); group.add(l); return l; });

  /* ---- route ---- */
  walk([0, 0, 66], [2, 0, 46.5], [13.2, 0, 47]); for (const p of A) jump(p); jump([34.2, 5, 32.4]); walk([39, 5, 30], [38, 5, 14.5], [38, 12, -2], [33, 12, -7.6]); for (const p of B) jump(p); jump([20.2, 16, -23.8]); walk([8, 16, -26], [-6.4, 16, -28]); up(-9.6, 25, -28); walk([-20, 25, -26], [-32.8, 25, -26]); for (const p of D) jump(p); jump([-40, 29, -10.6]); walk([-40, 29, -3], [-40, 29, 10.5], [-40, 37.6, 29.4], [-28.4, 37.6, 32.6]); for (const p of E0) jump(p); jump([-9.6, 41.4, 32.4]); walk([0, 41.4, 32], [0, 48, 15]);
  const heightAt = () => FLOOR, S = K.spawn(heightAt), C = (x, y, z, r = 3.2) => ({ pos: V(x, y, z), radius: r }), P = (x, y, z) => ({ pos: V(x, y, z) }), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), EU = new THREE.Euler(), PP = new THREE.Vector3(), ONE = V(1, 1, 1);
  return {
    name: 'Drowned Athenaeum', subtitle: 'The books remember who drowned them', summit: 'the roof of the Drowned Archmage', group, heightAt, colliders, climbs: K.climbs, path: K.path, music: 'astral',
    spawn: { pos: V(0, 0, 74.5), yaw: Math.PI }, bounds: { minX: -110, maxX: 110, minZ: -110, maxZ: 110 }, killY: -13, hazards: [],
    spawns: [S('tome', -1, 0, 50, 28, 3), S('tome', 3, 0, 47, 28, 3), S('apprentice', 0, 0, 44, 28, 2.5), S('apprentice', 39, 5, 31, 28, 3), S('tome', 42, 5, 27, 28, 3), S('golem', 39, 5, 18, 28, 3), S('apprentice', 40, 12, -9, 28, 2), S('tome', 36, 12, -5, 28, 2), S('golem', 9, 16, -27, 29, 4), S('apprentice', 17, 16, -28, 29, 3), S('tome', 4, 16, -26, 29, 3), S('tome', -2, 16, -30, 29, 3),
      S('golem', -22, 25, -27, 29, 3), S('apprentice', -28, 25, -30, 29, 3), S('apprentice', -17, 25, -25, 29, 2), S('tome', -25, 25, -23, 29, 3), S('golem', -40, 29, 3, 30, 3), S('tome', -39, 29, -5, 30, 3), S('apprentice', -42, 29, 8, 30, 2), S('golem', -36, 37.6, 33, 30, 3), S('tome', -39, 37.6, 35, 30, 3), S('apprentice', -4, 41.4, 32, 30, 3)],
    boss: { type: 'archmage', level: 31, pos: V(0, TOP.y, -9), trigger: { center: TOP.clone(), radius: 13.8 }, arena: { center: TOP.clone(), radius: 16.6 } },
    checkpoints: [C(32.5, 5, 28), C(21, 16, -29), C(-14, 25, -32), C(-43.4, 37.6, 32), C(3.6, 41.4, 33.6, 3)],
    chests: [{ pos: V(-11.4, 0, 74), yaw: 0.6, tier: 'rare' }, { pos: V(44.5, 5, 14), yaw: -0.8, tier: 'epic' }, { pos: V(-4.6, 16, -33.8), yaw: 0.6, tier: 'rare' }, { pos: V(-44.6, 29, 10.6), yaw: 2.4, tier: 'epic' }],
    potions: [P(7, 0, 72), P(31, 5, 34), P(42, 12, -11), P(12, 16, -34), P(-31, 25, -22), P(-29, 37.6, 29), P(-9.6, 41.4, 29)],
    merchant: { pos: V(5.2, 16, -33.2), yaw: 0 }, loot: nooks.map(([x, y, z]) => V(x, y, z)),
    env: {
      sky: { top: '#060c2c', horizon: '#3a4e9c', bottom: '#0c1640', sunColor: '#d8e2ff', sunSize: 1.1, clouds: 0.35, cloudColor: '#4a5aa4', stars: 0.9, aurora: 0.35 }, sunDir: V(0.4, 0.62, 0.55).normalize(), sunColor: '#c8d4ff', sunIntensity: 3.8, hemiSky: '#8a9ce8', hemiGround: '#5a4a5c', hemiIntensity: 1.9, envIntensity: 1.0,
      fogColor: '#26346e', fogDensity: 0.0056, heightFog: { y: -14, density: 0.02 }, exposure: 1.15, bloom: { strength: 0.52, radius: 0.7, threshold: 0.96 }, grade: { tint: '#eef0ff', saturation: 1.08, contrast: 1.05, vignette: 0.34 }, ambient: 'stardust',
    },
    update(dt, time) {
      sea.uT.value = time; const p = 0.8 + 0.2 * Math.sin(time * 1.5); mats.rune.color.setRGB(0.5 * p, 1.0 * p, 2.8 * p); lights.forEach((l, i) => { l.intensity = 48 * (0.9 + 0.1 * Math.sin(time * 6 + i * 3)); });
      flock.forEach(([a, d, y, w, s], i) => { const b = a + time * w; PP.set(Math.sin(b) * d, y + Math.sin(time * 0.7 + s) * 1.4, Math.cos(b) * d); Q.setFromEuler(EU.set(time * 0.6 + s, b, Math.sin(time * 1.3 + s))); flock.mesh.setMatrixAt(i, M.compose(PP, Q, ONE)); }); flock.mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() { flock.mesh.dispose(); K.dispose(); },
  };
}
