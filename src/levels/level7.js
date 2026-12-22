// Level 7 - Vermilion Vale. An autumn mountain shrine: a road of red gates, koi pond, pagoda terraces and the court of the Nine-Tailed.
import * as THREE from 'three';
import { lerp, noise2, fbm2, smoothstep } from '../util.js';
import { createKit, glowMat, V } from './kit.js';

const TOP = V(0, 40, -99), R0 = 19;
function heightAt(x, z) {
  const road = lerp(0, 6, smoothstep(88, 40, z)), hill = z > 20 ? road : lerp(6, 24, smoothstep(20, -98, z)) - 2 * smoothstep(20, 6, z), side = smoothstep(5, 26, Math.abs(x)) * (z > 20 ? 1 : 0.4), far = smoothstep(58, 112, Math.hypot(x, (z + 5) * 0.86));
  const h = hill + side * (3.2 * fbm2(x * 0.04 + 7, z * 0.04, 3) + 1.4) + far * (14 + 30 * (0.5 + 0.5 * noise2(x * 0.021, z * 0.021))), d = Math.hypot(x - TOP.x, z - TOP.z);
  return Math.min(h, 34 + 40 * smoothstep(R0 + 4, R0 + 24, d)); // the court stands clear of the slope
}

export function createLevel(G) {
  const K = createKit(G, 707), { put, bb, block, drum, stairs, climb, rock, walk, jump, up, rr, R, mats, group, colliders } = K, tex = G.tex;
  const tri = (n, o) => tex.triplanar(n, { vertexColors: true, ...o });
  Object.assign(mats, {
    red: tri('wood', { scale: 0.5, color: 0xe03a20 }), black: tri('wood', { scale: 0.5, color: 0x3a3034 }), wood: tri('wood', { scale: 0.4, color: 0xa87a50 }), stone: tri('cobble', { scale: 0.28, color: 0xb4aea4 }), wall: tri('stonebrick', { scale: 0.2, color: 0xa29c92 }),
    plaster: tri('plaster', { scale: 0.3, color: 0xf2e8d4 }), tile: tri('stonebrick', { scale: 0.7, color: 0x454c5a }), gold: tri('gold', { scale: 0.5, color: 0xffd890 }), rockm: tri('cliff', { scale: 0.12, color: 0x9c9084 }), bark: tri('bark', { scale: 0.6, color: 0x7a6250 }),
    leaf: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, emissive: 0x3a0a02, emissiveIntensity: 0.35 }), lamp: glowMat(2.6, 1.35, 0.45), fox: glowMat(0.35, 1.2, 2.6),
  });
  K.terrain(heightAt, 135, 190, tex.terrain({ base: 'forestfloor', slope: 'cliff', scale: 0.2, slopeScale: 0.09, vertexColors: true, color: new THREE.Color(1.05, 0.72, 0.46) }), (x, z) => { const k = 0.85 + 0.25 * noise2(x * 0.08, z * 0.08); return [k, k * 0.94, k * 0.88]; });

  /* ---- parts ---- */
  const cyl = (a, b, h, n = 12) => new THREE.CylinderGeometry(a, b, h, n), solid = (x, y, z, r, h) => colliders.push(G.physics.makeCyl(x, y + h / 2, z, r, h / 2));
  const local = (x, y, z, ry, s = 1) => (m, g, a, b, c, o = {}) => put(m, g, x + (a * Math.cos(ry) + c * Math.sin(ry)) * s, y + b * s, z + (-a * Math.sin(ry) + c * Math.cos(ry)) * s, { s, ...o, ry: ry + (o.ry || 0) });
  /** red gate; w = half the way between the posts */
  function torii(x, y, z, ry, s = 1, w = 2.7) {
    const p = local(x, y, z, ry, s); for (const q of [-1, 1]) { p('red', cyl(0.24, 0.29, 5.2), q * w, 2.6, 0, { rz: q * 0.035, vary: 0.06 }); p('black', cyl(0.34, 0.36, 0.7), q * (w + 0.08), 0.3, 0); solid(x + q * w * Math.cos(ry) * s, y, z - q * w * Math.sin(ry) * s, 0.32 * s, 5 * s); }
    for (const [b, hx, hy] of [[4.05, w + 0.55, 0.17], [5.2, w + 1.5, 0.3]]) colliders.push(G.physics.makeBox(x, y + b * s, z, hx * s, hy * s, 0.3 * s, ry, { noCamera: true, surface: 'wood' })); // both beams carry a hero
    p('red', bb(w * 2 + 1.1, 0.34, 0.26), 0, 4.05, 0); p('red', bb(0.4, 0.75, 0.2), 0, 4.55, 0); p('gold', bb(0.5, 0.62, 0.1), 0, 4.55, 0.12); for (let i = -2; i <= 2; i++) { p('red', bb((w * 2 + 2.4) / 5 + 0.06, 0.32, 0.4), i * (w * 2 + 2.4) / 5, 5.0 + 0.055 * i * i, 0, { rz: i * 0.045 }); p('black', bb((w * 2 + 3) / 5 + 0.06, 0.24, 0.62), i * (w * 2 + 3) / 5, 5.28 + 0.065 * i * i, 0, { rz: i * 0.05 }); }
  }
  const lamps = [];
  function lantern(x, y, z, s = 1) { put('stone', cyl(0.36, 0.46, 0.3, 6), x, y + 0.15 * s, z, { s }); put('stone', cyl(0.16, 0.2, 1.2, 8), x, y + 0.85 * s, z, { s }); put('stone', cyl(0.42, 0.24, 0.24, 6), x, y + 1.55 * s, z, { s }); put('lamp', cyl(0.24, 0.24, 0.42, 6), x, y + 1.88 * s, z, { s }); for (let i = 0; i < 6; i++) { const a = i * 1.047; put('stone', bb(0.08, 0.44, 0.08), x + Math.sin(a) * 0.28 * s, y + 1.88 * s, z + Math.cos(a) * 0.28 * s, { s }); } put('stone', new THREE.ConeGeometry(0.62, 0.42, 6), x, y + 2.3 * s, z, { s }); put('stone', new THREE.SphereGeometry(0.11, 8, 6), x, y + 2.56 * s, z, { s }); solid(x, y, z, 0.42 * s, 2.4 * s); lamps.push([x, y + 1.9 * s, z]); }
  function maple(x, z, h, y = heightAt(x, z)) { // crooked trunk and flat clouds of leaves
    const lx = rr(-1, 1) * h * 0.13, lz = rr(-1, 1) * h * 0.13; for (let i = 0; i < 6; i++) { const t = i / 5; put('bark', cyl(lerp(0.3, 0.1, t) * h / 7, lerp(0.42, 0.14, t) * h / 7, h / 5 + 0.15, 8), x + lx * t * t, y - 0.3 + h * t * 0.86, z + lz * t * t, { rz: -lx * t * 0.24, rx: lz * t * 0.24 }); } solid(x, y - 1, z, 0.36 * h / 7, h);
    const tint = [0xd8401c, 0xe86a1e, 0xb82418, 0xf09a2c][R() * 4 | 0]; for (let i = 0; i < 9; i++) { const a = i * 2.4, r = Math.sqrt(i / 9) * h * 0.36, cy = y + h * (0.98 - (i / 9) * 0.34) + rr(-0.3, 0.3); if (i % 2) put('bark', cyl(0.04, 0.09, r * 1.15, 5), x + lx + Math.sin(a) * r * 0.5, cy - 0.45, z + lz + Math.cos(a) * r * 0.5, { rx: Math.PI / 2 - 0.3, ry: a }); put('leaf', rock(1, 2, 0.55, i + x), x + lx + Math.sin(a) * r, cy, z + lz + Math.cos(a) * r, { s: [h * 0.21, h * 0.1, h * 0.21], tint, vary: 0.25, ry: a }); }
    for (let i = 0; i < 16; i++) { const a = R() * 6.28, r = rr(0.5, h * 0.45); put('leaf', new THREE.CircleGeometry(rr(0.1, 0.24), 5).rotateX(-Math.PI / 2), x + Math.sin(a) * r, y + 0.05, z + Math.cos(a) * r, { tint, vary: 0.3, ry: a }); }
  }
  /** curved tile roof, half width w, half depth d */
  function roof(x, y, z, w, d, h, ry = 0) { const g = new THREE.CylinderGeometry(0.16, 1, 1, 4, 5).rotateY(Math.PI / 4), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = 0.5 - p.getY(i), k = Math.SQRT2 * lerp(0.12, 1, Math.pow(t, 1.35)), l = Math.hypot(p.getX(i), p.getZ(i)) || 1, c = Math.max(0, Math.abs(p.getX(i) * p.getZ(i)) / (l * l) * 2 - 0.55); p.setXYZ(i, p.getX(i) / l * k, p.getY(i) + c * t * t * 0.55, p.getZ(i) / l * k); } g.computeVertexNormals(); put('tile', g, x, y + h / 2, z, { s: [w, h, d], ry }); put('red', bb(w * 1.72, 0.22, d * 1.72), x, y + 0.02, z, { ry });
    for (const [t, k] of [[0.02, 0.86], [0.24, 0.62], [0.5, 0.42], [0.76, 0.24]]) colliders.push(G.physics.makeBox(x, y + h * t, z, w * k, h * 0.13 + 0.1, d * k, ry, { noCamera: true, surface: 'stone' })); } // stepped like the tiles, so it can be walked
  function pagoda(x, y, z, w, floors) { for (let i = 0; i < floors; i++) { const k = w * (1 - i * 0.14), b = y + i * 4.1; put('plaster', bb(k * 2 - 0.5, 3.0, k * 2 - 0.5), x, b + 1.5, z); for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) put('red', cyl(0.2, 0.22, 3.0, 8), x + sx * (k - 0.25), b + 1.5, z + sz * (k - 0.25)); for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ry = sx ? Math.PI / 2 : 0; put('red', bb(k * 2, 0.22, 0.2), x + sx * (k - 0.22), b + 2.2, z + sz * (k - 0.22), { ry }); put('lamp', bb(k * 0.7, 1.3, 0.06), x + sx * (k - 0.2), b + 1.3, z + sz * (k - 0.2), { ry }); for (let q = -2; q <= 2; q++) put('black', bb(0.06, 1.34, 0.1), x + sx * (k - 0.18) + (sz ? q * k * 0.14 : 0), b + 1.3, z + sz * (k - 0.18) + (sx ? q * k * 0.14 : 0), { ry }); } roof(x, b + 3.0, z, k * 1.55, k * 1.55, 1.5); } const t = y + floors * 4.1; put('gold', cyl(0.07, 0.12, 4, 8), x, t + 1.6, z); for (let i = 0; i < 5; i++) put('gold', new THREE.TorusGeometry(0.42 - i * 0.05, 0.05, 6, 16).rotateX(Math.PI / 2), x, t + 1.2 + i * 0.4, z); for (let i = 0; i < floors; i++) { const k = w * (1 - i * 0.14) - 0.2; colliders.push(G.physics.makeBox(x, y + i * 4.1 + 1.5, z, k, 1.6, k)); } }
  function foxStatue(x, y, z, ry, s = 1) { const p = local(x, y, z, ry, s); p('stone', bb(1.3, 0.9, 1.8), 0, 0.45, 0); p('plaster', rock(1, 2, 0.1, 3), 0, 1.35, -0.25, { s: [0.36, 0.55, 0.5] }); p('plaster', cyl(0.2, 0.33, 0.9, 10), 0, 1.75, 0.18, { rx: 0.15 }); p('plaster', rock(1, 2, 0.08, 5), 0, 2.32, 0.32, { s: [0.24, 0.23, 0.28] }); p('plaster', new THREE.ConeGeometry(0.13, 0.42, 8), 0, 2.26, 0.66, { rx: Math.PI / 2 }); for (const q of [-1, 1]) { p('plaster', new THREE.ConeGeometry(0.1, 0.36, 5), q * 0.14, 2.62, 0.24); p('plaster', cyl(0.08, 0.1, 0.8, 8), q * 0.16, 1.25, 0.45); p('fox', new THREE.SphereGeometry(0.035, 6, 5), q * 0.12, 2.36, 0.53); } p('red', cyl(0.27, 0.32, 0.26, 12), 0, 2.02, 0.22); p('plaster', cyl(0.05, 0.22, 1.3, 9), 0, 1.75, -0.75, { rx: -0.35 }); colliders.push(G.physics.makeBox(x, y + 1.3 * s, z, 0.65 * s, 1.3 * s, 0.9 * s, ry)); }

  /* ---- the road of gates ---- */
  for (let i = 0; i < 13; i++) { const z = 84 - i * 3.6; torii(0, heightAt(0, z), z, 0, 1); if (i % 3 === 1) for (const s of [-1, 1]) lantern(s * 4.2, heightAt(s * 4.2, z - 1.8), z - 1.8); }
  for (let z = 92; z > 37; z -= 1.5) put('stone', bb(rr(2.6, 3.4), 0.2, 1.2), rr(-0.2, 0.2), heightAt(0, z) + 0.02, z, { ry: rr(-0.05, 0.05), rx: 0.08 });
  for (const s of [-1, 1]) foxStatue(s * 3.4, heightAt(s * 3.4, 89), 89, 0, 1.1);
  /* ---- shrine garden ---- */
  stairs('stone', 0, 6, 37, Math.PI, 7, 6, 11); for (const s of [-1, 1]) { block('wall', s * 4.2, 7.6, 33.6, 0.6, 3, 3.6); block('wall', s * 4.2, 10.4, 28.6, 0.6, 6, 2.2); lantern(s * 4.2, 12, 24.6); }
  block('wall', 0, 12, 7, 24, 12, 19, { r: 0.1, vary: 0.02 }); block('wall', -37, 11, 7, 13, 11, 19, { vary: 0.02 }); torii(0, 12, 22, 0, 1.5);
  for (let i = 0; i < 40; i++) put('stone', bb(rr(1.2, 1.9), 0.12, rr(1.2, 1.9)), rr(-3, 3) + (i > 24 ? -rr(2, 17) : 0), 12.01, i > 24 ? rr(4, 8) : 22 - i * 0.75, { ry: R() });
  for (let i = -5; i <= 5; i++) for (const [x, z] of [[24, 7 + i * 3.4], [i * 4.2, -12]]) if (Math.abs(x) > 5 || z > -11) { put('red', cyl(0.12, 0.12, 1.1, 8), x, 12.55, z); put('red', bb(x === 24 ? 0.12 : 4.2, 0.12, x === 24 ? 3.4 : 0.12), x, 12.95, z); }
  { roof(13, 17.1, -4, 8.2, 6.4, 3.4); put('plaster', bb(10.6, 4, 7.4), 13, 14, -4.6); for (const x of [7.6, 11.2, 14.8, 18.4]) { put('red', cyl(0.22, 0.24, 5.1, 10), x, 14.55, 0.8); solid(x, 12, 0.8, 0.25, 5); } put('black', bb(12.4, 0.5, 9.4), 13, 12.2, -3.8); put('lamp', bb(5, 2, 0.1), 13, 14, -0.86); for (let q = -3; q <= 3; q++) put('black', bb(0.1, 2.1, 0.14), 13 + q * 0.8, 14, -0.82); put('gold', bb(1.4, 0.7, 0.2), 13, 16.6, 1.0); colliders.push(G.physics.makeBox(13, 14, -4.6, 5.4, 2.2, 3.8)); put('gold', new THREE.SphereGeometry(0.38, 12, 10), 13, 15.7, 1.0); put('wood', bb(2.4, 1.0, 1.0), 13, 12.7, 2.6); colliders.push(G.physics.makeBox(13, 12.7, 2.6, 1.2, 0.6, 0.5)); }
  const water = K.water(-37, 11.32, 7, 26, 38, '#1f5a58', 0.35);
  for (let i = 0; i < 22; i++) { const x = rr(-49, -25), z = rr(-11, 25); if (Math.abs(z - 5) < 3) continue; put('leaf', new THREE.CircleGeometry(rr(0.3, 0.7), 9, 0.4, 5.6).rotateX(-Math.PI / 2), x, 11.36, z, { tint: i % 3 ? 0x5c8a3a : 0xe86a9a, ry: R() * 6 }); } for (const [x, z] of [[-29, 18], [-44, 21], [-30, -7]]) put('rockm', rock(1.3, 1, 0.4, x), x, 11.3, z, { s: [1, 0.8, 1] });
  const stones = [[-26.9, 12.4, 6, 1.5], [-31, 13, 3.6, 1.4], [-35, 13.7, 6.6, 1.4], [-38.8, 14.3, 3.4, 1.4]]; for (const [x, y, z, r] of stones) { drum('stone', x, y, z, r, y - 10.5, { seg: 9, taper: 0.9 }); put('leaf', new THREE.CircleGeometry(r * 0.8, 9).rotateX(-Math.PI / 2), x, y + 0.02, z, { tint: 0x6a8a3c, vary: 0.3 }); }
  block('wall', -46, 14.8, 0, 4, 6, 9, { vary: 0.03 }); lantern(-49, 14.8, 7); lantern(-43, 14.8, -7.6);
  /* ---- pagoda terrace, bridge ---- */
  stairs('stone', -46, 14.8, -9, Math.PI, 4.4, 8, 14); block('wall', -26, 22.8, -34, 27, 20, 11, { vary: 0.02 }); block('wall', -50.6, 24, -30, 0.5, 2, 7); pagoda(-31, 22.8, -38, 4.6, 5); for (const x of [-40, -22, -10]) lantern(x, 22.8, -25); torii(-43, 22.8, -27, Math.PI / 2, 1.05);
  for (let i = 0; i < 13; i++) { const t = (i + 0.5) / 13, y = 22.8 + Math.sin(t * Math.PI) * 1.9, x = lerp(0.8, 22.2, t), a = Math.cos(t * Math.PI) * 1.9 * Math.PI / 21.4; block('red', x, y, -33, 0.86, 0.35, 2, { rz: a, vary: 0.05 }); for (const s of [-1, 1]) { put('red', cyl(0.09, 0.09, 1.1, 8), x, y + 0.5, -33 + s * 1.85); put('red', bb(1.7, 0.13, 0.13), x, y + 1.05, -33 + s * 1.85, { rz: a }); } if (i % 6 === 0) for (const s of [-1, 1]) put('gold', new THREE.SphereGeometry(0.17, 10, 8), x, y + 1.2, -33 + s * 1.85); }
  block('wall', 35, 22.8, -33, 13, 20, 13, { vary: 0.02 }); climb(34, 22.8, -45.9, 5, 9, 0, 'wood', 'fox'); lantern(29.6, 22.8, -44.4); lantern(38.4, 22.8, -44.4); lantern(45, 22.8, -23);
  /* ---- upper walk ---- */
  block('wall', 13, 31.8, -56, 34, 26, 10.1, { vary: 0.02 }); for (let i = 0; i < 7; i++) torii(26 - i * 3.6, 31.8, -56, Math.PI / 2, 0.95); for (const [x, z] of [[42, -62], [-16, -50], [-16, -62]]) lantern(x, 31.8, z); foxStatue(-4.6, 31.8, -63.6, 0, 1.1); foxStatue(4.6, 31.8, -63.6, 0, 1.1);
  stairs('stone', 0, 31.8, -66, Math.PI, 7, 8.2, 14.5);
  /* ---- the court of the Nine-Tailed ---- */
  drum('wall', TOP.x, TOP.y, TOP.z, R0, 22, { seg: 40, vary: 0.02 }); drum('stone', TOP.x, TOP.y + 0.02, TOP.z, R0 - 1.4, 0.3, { seg: 40, vary: 0.02 }); K.rim('red', TOP.x, TOP.y, TOP.z, R0 - 0.6, 0.9, [[0, 0.24]], { r: 0.12 });
  for (let i = 0; i < 9; i++) { const a = Math.PI + (i - 4) * 0.42, x = TOP.x + Math.sin(a) * 15.4, z = TOP.z + Math.cos(a) * 15.4; for (let k = 0; k < 7; k++) { const t = k / 6; put('fox', new THREE.PlaneGeometry(0.16 + 0.2 * Math.sin(t * 3.1), 1.6).rotateX(-Math.PI / 2), TOP.x + Math.sin(a) * (4.2 + k * 1.5), TOP.y + 0.05, TOP.z + Math.cos(a) * (4.2 + k * 1.5), { ry: a + Math.sin(k * 0.9 + i) * 0.16 }); } if (i % 2 === 0) lantern(x + Math.sin(a) * 1.9, TOP.y, z + Math.cos(a) * 1.9, 1.2); } put('fox', new THREE.RingGeometry(3.4, 3.6, 60).rotateX(-Math.PI / 2), TOP.x, TOP.y + 0.05, TOP.z);
  torii(0, TOP.y, TOP.z + R0 - 0.9, 0, 1.75, 2.5); torii(0, TOP.y - 4, TOP.z - R0 - 5, 0, 4.2, 3.4); maple(-17, -120, 17, 30); maple(18, -119, 15, 30); drum('wall', -17, 32, -120, 5, 14); drum('wall', 18, 32, -119, 5, 14);

  /* ---- autumn ---- */
  const clear = (x, z) => (Math.abs(x) > 7 || z < 20) && !(z < 28 && z > -80 && Math.abs(x) < 53) && Math.hypot(x - TOP.x, z - TOP.z) > R0 + 5;
  for (const [x, z, h] of [[-9, 80, 9], [10, 70, 8], [-10, 60, 10], [9.5, 52, 9], [-9, 44, 8], [14, 88, 8]]) maple(x, z, h); for (const [x, z, y, h] of [[18, 18, 12, 8], [-15, 16, 12, 9], [-18, -8, 12, 7], [-6, -40, 22.8, 7], [42, -40, 22.8, 7], [40, -58, 31.8, 7]]) maple(x, z, h, y);
  for (let i = 0, n = 0; i < 260 && n < 52; i++) { const a = R() * 6.283, r = rr(14, 104), x = Math.sin(a) * r, z = Math.cos(a) * r - 5; if (!clear(x, z)) continue; n++; maple(x, z, rr(7, 13)); } for (let i = 0; i < 40; i++) { const a = R() * 6.283, r = rr(20, 100), x = Math.sin(a) * r, z = Math.cos(a) * r; if (!clear(x, z)) continue; const s = rr(0.6, 2.6); put('rockm', rock(s, 1, 0.45, i), x, heightAt(x, z), z, { s: [1, 0.75, 1] }); solid(x, heightAt(x, z), z, s * 0.8, s * 0.6); }
  const wisps = []; for (let i = 0; i < 14; i++) { const [x, y, z] = [[-4, 9, 74], [5, 9, 60], [-6, 11, 46], [-30, 14, 0], [-40, 14, 14], [-20, 25, -30], [11, 27, -33], [35, 25, -30], [20, 34, -50], [-10, 34, -60], [-14, 43, -92], [14, 43, -94], [-9, 43, -112], [10, 43, -112]][i]; wisps.push([x, y, z, 0.6]); } const uFox = K.flames(wisps, '#bfeaff', '#1a5cff');
  // beams on the front of the pagoda, back and forth up to the stolen mask
  const questRoute = [{ pos: V(-37.6, 22.8, -30.8), move: 'walk' }]; for (let i = 0; i < 16; i++) { const y = 24.1 + i * 1.3, k = i % 6, left = k > 3 || (k === 0 && i > 0), x = -31 + ((k > 3 ? 6 - k : k) - 1.5) * 2.7, z = -38 + 1.4 * 4.6 * (1 - 0.14 * Math.max(0, (y - 24.6) / 4.1)) + (left ? 2.65 : 0.75), last = i === 15; block('red', x, y, z, last ? 1.3 : 0.8, 0.3, last ? 1 : 0.75, { vary: 0.05, col: { noCamera: true, surface: 'wood' } }); put('black', cyl(0.07, 0.07, 3.4, 6), x, y - 0.35, z - (left ? 2.4 : 1.2), { rx: Math.PI / 2, s: [1, left ? 1.5 : 1, 1] }); if (k === 3) put('lamp', cyl(0.12, 0.12, 0.3, 6), x + 0.6, y - 0.5, z + 0.5); questRoute.push({ pos: V(x, y, z), move: 'jump' }); }
  K.finish(['lamp', 'fox']);
  const lights = [[0, 9.5, 66, '#ffb060'], [13, 15.5, 3.4, '#ffb060'], [-31, 26, -31, '#ffb060'], [0, 43.5, -103, '#5ab8ff']].map(([x, y, z, c]) => { const l = new THREE.PointLight(c, 42, 18, 1.8); l.position.set(x, y, z); group.add(l); return l; });

  /* ---- route ---- */
  walk([0, heightAt(0, 78), 78], [0, heightAt(0, 60), 60], [0, 6, 42], [0, 6, 38], [0, 12, 24.5], [0, 12, 14], [-6, 12, 6], [-21.5, 12, 6]); for (const [x, y, z] of stones) jump([x, y, z]); jump([-44.4, 14.8, 1.6]);
  walk([-46, 14.8, -7.4], [-46, 22.8, -24.6], [-38, 22.8, -28], [-22, 22.8, -30], [-3, 22.8, -33], [11.5, 24.7, -33], [25, 22.8, -33], [34, 22.8, -44]); up(34, 31.8, -47.5); walk([32, 31.8, -56], [6, 31.8, -56], [0, 31.8, -64], [0, 40, -82]);
  const S = K.spawn(heightAt), C = (x, y, z, r = 3.2) => ({ pos: V(x, y ?? heightAt(x, z), z), radius: r }), P = (x, y, z) => ({ pos: V(x, y ?? heightAt(x, z), z) });
  return {
    name: 'Vermilion Vale', subtitle: 'A thousand gates, and something that counts them', summit: 'the court of the Nine-Tailed', group, heightAt, colliders, climbs: K.climbs, path: K.path, questRoute, music: 'forest',
    spawn: { pos: V(0, heightAt(0, 94), 94), yaw: Math.PI }, bounds: { minX: -108, maxX: 108, minZ: -122, maxZ: 108 }, killY: -20, hazards: [],
    spawns: [S('fox', 1, null, 66, 22, 3), S('fox', -2, null, 63, 22, 3), S('foxwisp', 0, null, 56, 22, 2), S('fox', 2, null, 50, 22, 3), S('foxblade', 0, null, 45, 22, 2), S('foxwisp', -12, 12, 12, 22, 3), S('foxwisp', 14, 12, 12, 22, 3), S('twintail', -4, 12, 0, 22, 3), S('fox', -15, 12, -2, 22, 3), S('foxwisp', -46, 14.8, -3, 23, 1.5),
      S('fox', -42, 22.8, -30, 23, 2), S('fox', -38, 22.8, -28, 23, 2), S('foxblade', -18, 22.8, -30, 23, 3), S('foxwisp', -12, 22.8, -38, 23, 3), S('twintail', 34, 22.8, -30, 23, 3), S('foxwisp', 40, 22.8, -34, 23, 2), S('fox', 29, 22.8, -36, 23, 2), S('foxblade', 22, 31.8, -56, 24, 3), S('fox', 12, 31.8, -54, 24, 2), S('fox', 9, 31.8, -58, 24, 2), S('foxblade', -8, 31.8, -56, 24, 3), S('foxwisp', -12, 31.8, -54, 24, 2)],
    boss: { type: 'kitsune', level: 25, pos: V(0, TOP.y, TOP.z - 9), trigger: { center: V(0, TOP.y, TOP.z), radius: 13.5 }, arena: { center: TOP.clone(), radius: 16.5 } },
    checkpoints: [C(4, 12, 20), C(-49, 14.8, 3), C(27, 22.8, -27), C(3.5, 31.8, -61.5)],
    chests: [{ pos: V(20.5, 12, 8), yaw: -Math.PI / 2, tier: 'rare' }, { pos: V(-14, 22.8, -42.6), yaw: 0, tier: 'epic' }, { pos: V(45.5, 22.8, -36), yaw: -Math.PI / 2, tier: 'rare' }, { pos: V(-18.5, 31.8, -56), yaw: Math.PI / 2, tier: 'epic' }],
    potions: [P(5, null, 72), P(-20, 12, 14), P(-49, 14.8, -5), P(-6, 22.8, -28), P(45, 22.8, -28), P(44, 31.8, -54)],
    merchant: { pos: V(6, 12, -8), yaw: 0 }, loot: [[20, null, 76], [-22, null, 66], [-46.5, 11, 20], [21, 12, -9], [-48, 22.8, -42], [44, 31.8, -64], [-60, null, 30], [62, null, 10], [-26, null, 90]].map(([x, y, z]) => P(x, y, z).pos),
    env: {
      sky: { top: '#3a4a8c', horizon: '#ffb27a', bottom: '#8c4a40', sunColor: '#ffd9a0', sunSize: 1.4, clouds: 0.42, cloudColor: '#ffc9a0', stars: 0.1, aurora: 0 }, sunDir: V(-0.5, 0.42, 0.62).normalize(), sunColor: '#ffc68c', sunIntensity: 4.6, hemiSky: '#c0a8d8', hemiGround: '#a8603c', hemiIntensity: 1.55, envIntensity: 0.9,
      fogColor: '#e0987a', fogDensity: 0.0056, heightFog: { y: 4, density: 0.01 }, exposure: 1.02, bloom: { strength: 0.42, radius: 0.6, threshold: 0.98 }, grade: { tint: '#fff2e6', saturation: 1.12, contrast: 1.06, vignette: 0.3 }, ambient: 'fireflies',
    },
    update(dt, time) { water.uT.value = uFox.uT.value = time; const p = 0.8 + 0.2 * Math.sin(time * 1.6); mats.fox.color.setRGB(0.35 * p, 1.2 * p, 2.6 * p); lights.forEach((l, i) => { l.intensity = 42 * (0.88 + 0.12 * Math.sin(time * 7 + i * 3) * Math.sin(time * 3.1 + i)); }); },
    dispose: K.dispose,
  };
}
