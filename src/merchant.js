// The wandering merchant: a hooded trader with a pack, a lantern and a mystery box on a rug.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

let kit = null;
function getKit() {
  if (kit) return kit;
  const list = [], glow = [];
  const add = (g, hex, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, to = list) => { g = g.index ? g.toNonIndexed() : g; g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z); const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const k = 0.86 + 0.14 * Math.sin(i * 7.3); a[i * 3] = c.r * k; a[i * 3 + 1] = c.g * k; a[i * 3 + 2] = c.b * k; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); to.push(g); };
  const lathe = (p, s = 22) => new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), s), box = (w, h, d) => new THREE.BoxGeometry(w, h, d), cyl = (a, b, h, s = 10) => new THREE.CylinderGeometry(a, b, h, s), ball = (r) => new THREE.SphereGeometry(r, 16, 12);
  // robe with folds
  const robe = lathe([[0.46, 0], [0.4, 0.25], [0.31, 0.75], [0.27, 1.05], [0.31, 1.3], [0.25, 1.45], [0.1, 1.53]], 40), p = robe.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getX(i), p.getZ(i)), k = 1 + 0.1 * Math.sin(a * 9) * Math.max(0, 1 - p.getY(i) / 1.1); p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k * 0.88); } robe.computeVertexNormals(); add(robe, '#43305c');
  add(lathe([[0.3, 1.05], [0.32, 1.12], [0.29, 1.17]]), '#a87a30'); add(box(0.14, 0.62, 0.03), '#8a3b34', 0, 0.78, 0.29, -0.1);
  // hood, shadowed face, grey beard
  add(new THREE.SphereGeometry(0.215, 22, 16, 0.55, Math.PI * 2 - 1.1).rotateY(Math.PI / 2).scale(1, 1.18, 1.1), '#4c3769', 0, 1.68, -0.02); add(cyl(0.02, 0.16, 0.34), '#4c3769', 0, 1.84, -0.2, -1.05); add(ball(0.155), '#0b0810', 0, 1.67, 0.01); add(new THREE.ConeGeometry(0.1, 0.32, 9), '#b8b2a8', 0, 1.47, 0.16, Math.PI - 0.18); add(lathe([[0.36, 1.32], [0.33, 1.44], [0.2, 1.56]]), '#5a4180');
  for (const x of [-0.055, 0.055]) add(ball(0.017), '#ffd27a', x, 1.7, 0.155, 0, 0, 0, glow);
  // arms held out over the wares, one with a coin
  for (const s of [-1, 1]) { add(cyl(0.075, 0.12, 0.42), '#4c3769', s * 0.33, 1.2, 0.13, 0.75, 0, s * 0.28); add(ball(0.055), '#c69a78', s * 0.28, 1.06, 0.33); } add(cyl(0.045, 0.045, 0.012, 16), '#ffce5a', 0.28, 1.13, 0.35, 1.3, 0, 0, glow);
  // towering backpack
  add(box(0.62, 0.8, 0.34), '#6b4a2c', 0, 1.2, -0.42); add(box(0.66, 0.1, 0.38), '#3f2a1a', 0, 1.35, -0.42); add(cyl(0.13, 0.13, 0.74, 14), '#7d6a45', 0, 1.72, -0.42, 0, 0, Math.PI / 2); add(cyl(0.1, 0.1, 0.66, 14), '#7a3640', 0.02, 1.93, -0.44, 0, 0, Math.PI / 2); add(cyl(0.02, 0.02, 1.5, 6), '#5b3820', 0.38, 1.75, -0.4, 0, 0, -0.18); add(box(0.05, 0.6, 0.12), '#8c8f98', -0.36, 1.35, -0.42, 0, 0, 0.15);
  // rug and wares
  add(box(2.3, 0.025, 1.25), '#7a2f38', 0, 0.02, 1.02); add(box(2.12, 0.03, 1.07), '#c49a45', 0, 0.022, 1.02); add(box(2.02, 0.035, 0.97), '#57263f', 0, 0.024, 1.02);
  for (const [x, z, c] of [[-0.78, 0.92, '#d23848'], [-0.6, 1.14, '#3a7fd8'], [-0.88, 1.22, '#4bb06a']]) { add(lathe([[0, 0], [0.075, 0.01], [0.09, 0.07], [0.035, 0.15], [0.032, 0.21]], 12), c, x, 0.04, z); add(cyl(0.028, 0.028, 0.05), '#8a6238', x, 0.27, z); }
  add(cyl(0.13, 0.15, 0.13, 12), '#5b3820', 0.78, 0.1, 1.15); for (let i = 0; i < 7; i++) add(cyl(0.05, 0.05, 0.014, 12), '#e0b24a', 0.78 + Math.sin(i * 2.4) * 0.07, 0.17 + i * 0.006, 1.15 + Math.cos(i * 2.4) * 0.07, 0.25 * Math.sin(i)); add(box(0.24, 0.05, 0.32), '#3b5a6a', 0.72, 0.07, 0.78, 0, 0.4); add(box(0.2, 0.05, 0.27), '#7a5a30', 0.72, 0.12, 0.78, 0, 0.1);
  // the mystery box
  const boxes = []; add(box(0.46, 0.36, 0.46), '#3a2470', 0, 0.18, 0, 0, 0, 0, boxes); for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) add(box(0.06, 0.38, 0.06), '#d8a840', a * 0.215, 0.19, b * 0.215, 0, 0, 0, boxes); for (const y of [0.02, 0.36]) add(box(0.5, 0.05, 0.5), '#d8a840', 0, y, 0, 0, 0, 0, boxes);
  const signs = []; for (let i = 0; i < 4; i++) { const parts = []; add(new THREE.TorusGeometry(0.055, 0.016, 6, 14, Math.PI * 1.35).rotateZ(-0.7), '#ffd27a', 0, 0.235, 0.238, 0, 0, 0, parts); add(box(0.03, 0.05, 0.02), '#ffd27a', 0.005, 0.155, 0.238, 0, 0, 0, parts); add(ball(0.019), '#ffd27a', 0.005, 0.1, 0.238, 0, 0, 0, parts); for (const g of parts) signs.push(g.rotateY((i * Math.PI) / 2)); }
  const lamp = []; add(cyl(0.07, 0.07, 0.15, 6), '#ffc060', 0, 0, 0, 0, 0, 0, lamp); const cage = []; for (const y of [-0.09, 0.09]) add(cyl(0.09, 0.09, 0.025, 6), '#3a3d42', 0, y, 0, 0, 0, 0, cage); add(new THREE.TorusGeometry(0.05, 0.01, 5, 12), '#3a3d42', 0, 0.14, 0, 0, 0, 0, cage);
  const strip = (l) => mergeGeometries(l.map((g) => { g.deleteAttribute('uv'); return g; }));
  return (kit = { body: strip(list), glow: strip(glow), box: strip(boxes), sign: strip(signs), lamp: strip(lamp), cage: strip(cage), mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.08, side: THREE.DoubleSide }), glowMat: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.9, 1.7, 1.4) }) });
}

export function createMerchant({ pos, yaw = 0 }) {
  const k = getKit(), o = new THREE.Group(), m = (g, mat = k.mat) => { const q = new THREE.Mesh(g, mat); q.castShadow = mat === k.mat; q.receiveShadow = true; return q; };
  const man = new THREE.Group(), box = new THREE.Group(), lamp = new THREE.Group(); man.add(m(k.body), m(k.glow, k.glowMat)); box.add(m(k.box), m(k.sign, k.glowMat)); lamp.add(m(k.lamp, k.glowMat), m(k.cage)); lamp.position.set(0.54, 2.2, -0.4); box.position.set(0, 0.05, 1.05); man.add(lamp); o.add(man, box); o.position.copy(pos); o.rotation.y = yaw;
  return { object: o, pos, update(t) { man.scale.y = 1 + 0.008 * Math.sin(t * 1.7); man.rotation.y = 0.06 * Math.sin(t * 0.6); lamp.rotation.z = 0.12 * Math.sin(t * 1.3); box.position.y = 0.16 + 0.07 * Math.sin(t * 1.8); box.rotation.y = t * 0.7; } };
}
