// Level 6 - Silken Abyss. A sinkhole full of webs, climbed along its walls up to the great web the Broodmother hangs in its throat.
import * as THREE from 'three';
import { lerp, noise2, noise3, smoothstep } from '../util.js';
import { createKit, glowMat, V } from './kit.js';

// shelves on the cave wall: x, top, z, radius
const I = { a: [-42, 10, -26, 11], b: [-11, 14, -49, 10], c: [30, 19, -40, 10], d: [50, 32, 4, 10], e: [28, 37, 42, 10], f: [-18, 41, 46, 10] };
const TOP = [0, 52, 0, 17], WALL = 59.5, FOOT = [-30.6, 0, -19];
const DIR = V(-18, 0, 46).normalize(), L = [DIR.x * 22.3, 43, DIR.z * 22.3, 6]; // last ledge under the great web

/** Round web drawn on a canvas; gum is the skin between the threads (0 leaves holes), bare the radius where the skin ends. */
function webTexture(size, spokes, rings, gum, bare = 1) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'), m = size / 2, R0 = m * 0.98; g.translate(m, m);
  const at = (i, r) => { const a = (i / spokes) * 6.2832 + 0.05 * Math.sin(i * 7.7); return [Math.cos(a) * r, Math.sin(a) * r]; };
  if (gum) { g.fillStyle = gum; g.beginPath(); for (let i = 0; i <= spokes * 2; i++) { const [x, y] = at(i / 2, R0 * bare * (i % 2 ? 0.95 : 1)); g[i ? 'lineTo' : 'moveTo'](x, y); } g.fill(); for (let i = 0; i < 2600; i++) { const a = i * 2.4, r = R0 * bare * 0.94 * Math.sqrt((i * 0.618) % 1), l = size * 0.02; g.strokeStyle = `rgba(190,215,222,${0.05 + 0.1 * ((i * 0.37) % 1)})`; g.lineWidth = size / 900; g.beginPath(); g.moveTo(Math.cos(a) * r, Math.sin(a) * r); g.lineTo(Math.cos(a) * r + Math.sin(i * 5.1) * l, Math.sin(a) * r + Math.cos(i * 3.3) * l); g.stroke(); } }
  g.strokeStyle = '#e9f3f6'; g.lineCap = 'round'; g.shadowColor = '#e9f3f6'; g.shadowBlur = size / 256;
  g.lineWidth = size / 230; for (let i = 0; i < spokes; i++) { g.beginPath(); g.moveTo(0, 0); g.lineTo(...at(i, R0)); g.stroke(); }
  g.lineWidth = size / 420; for (let k = 1; k <= rings; k++) for (let i = 0; i < spokes; i++) { if (gum === null && (i * 7 + k * 13) % 11 === 0) continue; const r = R0 * 0.96 * (k / rings) ** 0.9, [x, y] = at(i, r), [u, v] = at(i + 1, r * (1 + 0.012 * Math.sin(i + k))), [p, q] = at(i + 0.5, r * 0.9); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(p, q, u, v); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export function createLevel(G) {
  const K = createKit(G, 606), { put, bb, block, drum, climb, rock, walk, jump, up, rr, R, mats, group, colliders } = K, tex = G.tex;
  const tri = (n, o) => tex.triplanar(n, { vertexColors: true, ...o }), webTex = webTexture(1024, 18, 15, null), floorTex = webTexture(2048, 24, 22, '#25343a', 0.84); K.disposables.push(webTex, floorTex);
  Object.assign(mats, {
    ground: tri('mossrock', { scale: 0.2, color: 0x7fa39c }), belly: tri('cliff', { scale: 0.12, color: 0x6c8a8c }), slab: tri('rock', { scale: 0.28, color: 0x86a3a4 }), pale: tri('bone', { scale: 0.5, color: 0xd9d6c4 }),
    silk: new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xdfeaec, roughness: 0.55, emissive: new THREE.Color(0.05, 0.075, 0.08) }), web: new THREE.MeshStandardMaterial({ vertexColors: true, map: webTex, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.6, emissive: new THREE.Color(0.06, 0.09, 0.1) }),
    stem: new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xa8b6a4, roughness: 0.8, emissive: new THREE.Color(0.012, 0.04, 0.035) }), cap: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, emissive: new THREE.Color(0.01, 0.09, 0.08) }),
    glow: glowMat(0.35, 2.0, 1.5), egg: glowMat(2.0, 0.75, 0.18),
  });
  const keep = [], free = (x, z, r) => keep.every(([a, b, c]) => Math.hypot(x - a, z - b) > c + r), flat = [[0, 46, 9], [FOOT[0] + 2, FOOT[2] + 1, 8]];
  const heightAt = (x, z) => { let k = 1; for (const [a, b, r] of flat) k *= smoothstep(r * 0.6, r * 1.5, Math.hypot(x - a, z - b)); const d = Math.hypot(x, z); return k * (noise2(x * 0.07, z * 0.07) * 0.9 + noise2(x * 0.21 + 9, z * 0.21) * 0.25) + Math.max(0, d - 50) ** 2 * 0.03; };

  /* ---- things that grow and hang here ---- */
  const capG = new THREE.LatheGeometry([[0, 0.42], [0.45, 0.36], [0.82, 0.18], [1, -0.05], [0.93, -0.12], [0.5, -0.02], [0.16, 0.0]].map(([r, y]) => new THREE.Vector2(r, y)), 22), dot = new THREE.SphereGeometry(1, 8, 6), HUES = [0x2f8f86, 0x3a6fa0, 0x5a4f9a, 0x2f9a6a];
  function shroom(x, y, z, r, h, tint = HUES[(R() * 4) | 0]) { const a = R() * 6.28, lx = Math.sin(a) * h * 0.12, lz = Math.cos(a) * h * 0.12; put('stem', new THREE.CylinderGeometry(r * 0.13, r * 0.22, h, 8).translate(0, h / 2, 0), x, y - 0.1, z, { rx: Math.cos(a) * 0.12, rz: -Math.sin(a) * 0.12 }); put('cap', capG, x + lx, y + h, z + lz, { s: [r, r * 0.9, r], tint, ry: a }); put('glow', new THREE.CylinderGeometry(r * 0.88, r * 0.3, r * 0.12, 18, 1, true), x + lx, y + h - r * 0.08, z + lz, { vary: 0.1 }); for (let i = 0; i < 6; i++) { const b = i * 2.4 + a, d = r * (0.25 + 0.1 * i); put('glow', dot, x + lx + Math.sin(b) * d, y + h + r * (0.36 - 0.38 * (d / r) ** 2.2), z + lz + Math.cos(b) * d, { s: [r * 0.07, r * 0.03, r * 0.07] }); } }
  function line(a, b, r = 0.05, sag = 0) { const m = V((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - sag, (a[2] + b[2]) / 2); put('silk', new THREE.TubeGeometry(sag ? new THREE.QuadraticBezierCurve3(V(...a), m, V(...b)) : new THREE.LineCurve3(V(...a), V(...b)), sag ? 14 : 1, r, 5), 0, 0, 0, { vary: 0.1 }); }
  function cocoon(x, y, z, s, len) { const p = [[0.02, 1.25], [0.18, 1.0], [0.42, 0.55], [0.5, 0.05], [0.42, -0.5], [0.2, -0.95], [0, -1.05]].map(([r, h]) => new THREE.Vector2(r, h)), g = new THREE.LatheGeometry(p.reverse(), 14), q = g.attributes.position; for (let i = 0; i < q.count; i++) { const k = 1 + 0.1 * Math.sin(q.getY(i) * 16 + Math.atan2(q.getX(i), q.getZ(i)) * 2) + 0.08 * noise3(q.getX(i) * 3 + x, q.getY(i) * 3, q.getZ(i) * 3); q.setXYZ(i, q.getX(i) * k, q.getY(i), q.getZ(i) * k); } g.computeVertexNormals(); put('silk', g, x, y, z, { s, rz: rr(-0.1, 0.1), tint: 0xc9d2cf }); if (len) line([x, y + s * 1.2, z], [x + rr(-0.6, 0.6), y + s + len, z + rr(-0.6, 0.6)], 0.04); }
  const nests = [], eggAt = []; // egg sacs are instanced so that each nest can shake and burst on its own
  function eggs(x, y, z, n, s = 0.35, still = false) {
    const nest = { pos: V(x, y, z), r: s * 1.6, from: eggAt.length, n, k: 0, gone: false, still }; nests.push(nest);
    for (let i = 0; i < n; i++) { const a = i * 2.4, d = s * 0.75 * Math.sqrt(i), r = s * rr(0.7, 1.2); eggAt.push({ x: x + Math.sin(a) * d, y, z: z + Math.cos(a) * d, r, tint: 1 + (R() - 0.5) * 0.6 }); R(); }
  }
  function hangWeb(x, y, z, s, ry, rx = 0, rz = 0) { put('web', new THREE.PlaneGeometry(2, 2), x, y, z, { s, ry, rx, rz, vary: 0.05 }); }

  function shelf([x, y, z, r], { deco = 1, wall = true } = {}) {
    put('ground', new THREE.CylinderGeometry(r, r * 0.96, 1.2, 36), x, y - 0.6, z, { vary: 0.03 }); colliders.push(G.physics.makeCyl(x, y - 1.5, z, r, 1.5, { surface: 'stone' }));
    const b = wall ? r * 0.3 : 0, ux = x / Math.hypot(x, z) * b, uz = z / Math.hypot(x, z) * b; put('belly', rock(1, 3, 0.45, x, (0.8 + 0.42 * r) / (0.62 * r)), x + ux, y - 1.6 - r * 0.42, z + uz, { s: [r * 0.95, r * 0.62, r * 0.95] });
    for (let i = 0; i < 7; i++) { const a = R() * 6.28, d = r * rr(0.1, 0.65), h = r * rr(0.5, 1.3); put('belly', new THREE.ConeGeometry(r * rr(0.08, 0.22), h, 7), x + ux + Math.sin(a) * d, y - r * 0.75 - h * 0.3, z + uz + Math.cos(a) * d, { rx: Math.PI, ry: a }); }
    for (let i = 0; i < r * 2; i++) { const a = (i / (r * 2)) * 6.283 + rr(-0.1, 0.1), s = rr(0.4, 1.1); put('belly', rock(s, 1, 0.45, i + x), x + Math.sin(a) * (r - 0.1), y - 0.3 - s * 0.55, z + Math.cos(a) * (r - 0.1)); }
    const out = Math.atan2(x, z); for (let i = 0; i < 16 * deco; i++) { const a = wall ? out + rr(-1.5, 1.5) : R() * 6.283, d = r * rr(0.68, 0.94), px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d; if (!free(px, pz, 0.9)) continue; if (i % 4 === 3) eggs(px, y, pz, 5, rr(0.25, 0.45)); else shroom(px, y, pz, rr(0.25, 0.8), rr(0.4, 1.9)); }
    for (let i = 0; i < 4 * deco; i++) { const a = R() * 6.283, d = r * rr(0.7, 0.95), px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d, s = rr(0.5, 0.9); cocoon(px, y - rr(2.5, 6), pz, s, 3); }
  }
  /** stepping stones between two rims: giant mushrooms while the floor is near, boulders on threads higher up */
  function hop(a, b, bow = 1.1) {
    const A = V(a[0], a[1], a[2]), B = V(b[0], b[1], b[2]), d = V(B.x - A.x, 0, B.z - A.z), len = d.length(); d.normalize(); const s = V(-d.z, 0, d.x), from = a[3], to = len - b[3], n = Math.max(1, Math.ceil((to - from) / 4.3) - 1), out = [];
    for (let i = 1; i <= n; i++) { const t = i / (n + 1), k = lerp(from, to, t), w = Math.sin(t * Math.PI) * bow * (i % 2 ? 1 : -0.3), x = A.x + d.x * k + s.x * w, z = A.z + d.z * k + s.z * w, y = lerp(A.y, B.y, t); out.push([x, y, z]);
      colliders.push(G.physics.makeCyl(x, y - 0.35, z, 1.45, 0.35, { surface: 'grass' }));
      if (y < 26) { put('cap', new THREE.LatheGeometry([[0, 0], [1.2, -0.02], [1.6, -0.2], [1.75, -0.55], [1.55, -0.7], [0.4, -0.45]].map(([r, h]) => new THREE.Vector2(r, h)).reverse(), 26), x, y, z, { tint: HUES[i % 4] }); put('glow', new THREE.CylinderGeometry(1.55, 0.5, 0.25, 24, 1, true), x, y - 0.68, z, { vary: 0 }); put('stem', new THREE.CylinderGeometry(0.32, 0.75, y + 1, 10).translate(0, -(y + 1) / 2, 0), x, y - 0.4, z); for (let q = 0; q < 7; q++) { const e = q * 2.4; put('glow', dot, x + Math.sin(e) * (0.4 + q * 0.14), y + 0.0, z + Math.cos(e) * (0.4 + q * 0.14), { s: [0.09, 0.02, 0.09] }); } }
      else { drum('slab', x, y, z, 1.45, 0.7, { seg: 9, ry: R() * 3 }); put('belly', rock(1, 2, 0.5, x, 0.55), x, y - 1.2, z, { s: [1.25, 1.2, 1.25] }); for (let q = 0; q < 3; q++) { const e = q * 2.09 + 0.6; line([x + Math.sin(e) * 1.4, y - 0.2, z + Math.cos(e) * 1.4], [x + Math.sin(e) * 0.2, y + 24, z + Math.cos(e) * 0.2], 0.045); } put('silk', new THREE.TorusGeometry(1.42, 0.06, 5, 20).rotateX(Math.PI / 2 + 0.12), x, y - 0.35, z); }
      keep.push([x, z, 1.6]); }
    walk([A.x + d.x * (from - 1.2), A.y, A.z + d.z * (from - 1.2)]); for (const p of out) jump(p); jump([A.x + d.x * (to + 1.2), B.y, A.z + d.z * (to + 1.2)]); keep.push([A.x + d.x * from, A.z + d.z * from, 3], [A.x + d.x * to, A.z + d.z * to, 3]);
  }
  /** hanging bridge of silk: a sagging ribbon with rungs over small flat colliders */
  function bridge(a, b, sag = 0.9) {
    const d = V(b[0] - a[0], 0, b[2] - a[2]), len = d.length(); d.normalize(); const s = V(-d.z, 0, d.x), from = a[3] - 0.5, to = len - b[3] + 0.5, n = Math.ceil((to - from) / 0.8), yaw = Math.atan2(d.x, d.z);
    const at = (t, w = 0, h = 0) => { const k = lerp(from, to, t); return [a[0] + d.x * k + s.x * w, lerp(a[1], b[1], t) - sag * 4 * t * (1 - t) + h, a[2] + d.z * k + s.z * w]; };
    for (let i = 0; i < n; i++) { const [x, y, z] = at((i + 0.5) / n); colliders.push(G.physics.makeBox(x, y - 0.2, z, 1.25, 0.2, (to - from) / n / 2 + 0.05, yaw, { surface: 'grass' })); }
    const strip = new THREE.PlaneGeometry(2.4, 1, 6, n * 2), p = strip.attributes.position, u = strip.attributes.uv; for (let i = 0; i < p.count; i++) { const w = p.getX(i), t = p.getY(i) + 0.5, q = at(t, w, -0.02 + 0.03 * noise2(w * 4, t * 40)); p.setXYZ(i, ...q); u.setXY(i, u.getX(i), t * len / 3); } strip.computeVertexNormals(); put('mat', strip, 0, 0, 0, { vary: 0 });
    for (const [w, h, r] of [[-1.2, 0, 0.07], [1.2, 0, 0.07], [-1.45, 1.05, 0.055], [1.45, 1.05, 0.055], [-0.4, 0, 0.035], [0.4, 0, 0.035]]) put('silk', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => V(...at(i / 8, w, h)))), 24, r, 5), 0, 0, 0);
    for (let i = 0; i <= n * 1.6; i++) { const t = i / (n * 1.6), h = (i % 3) * 0.004; line(at(t, -1.22, h), at(Math.min(1, t + 0.012 * ((i % 3) - 1)), 1.22, h), 0.028); if (i % 2 === 0) for (const w of [-1, 1]) line(at(t, 1.2 * w), at(Math.min(1, t + 0.02 * ((i % 4) - 1)), 1.45 * w, 1.05), 0.022); }
    walk([a[0] + d.x * (from - 1), a[1], a[2] + d.z * (from - 1)], at(0.33), at(0.66), [a[0] + d.x * (to + 1.2), b[1], a[2] + d.z * (to + 1.2)]); keep.push([a[0] + d.x * from, a[2] + d.z * from, 3], [a[0] + d.x * to, a[2] + d.z * to, 3]);
  }
  mats.mat = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x93a8ac, roughness: 0.75, side: THREE.DoubleSide, emissive: new THREE.Color(0.015, 0.025, 0.028) });
  /** pillar with a climbable face; f is the middle of the foot, yaw the way it faces */
  function tower(f, yaw, h, hx, hz) { const nx = Math.sin(yaw), nz = Math.cos(yaw), x = f[0] - nx * hz, z = f[2] - nz * hz, y = f[1] + h; block('slab', x, y, z, hx, h + 2, hz, { yaw, r: 0.25 }); climb(...f, 4.6, h, yaw, 'pale', 'glow'); return [x, y, z, Math.min(hx, hz)]; }

  /* ---- route first, so that decoration keeps clear of it ---- */
  const chests = [[20, heightAt(20, 31), 31, 'rare'], [-49, 10, -31, 'epic'], [34, 19, -47, 'epic'], [32, 37, 49, 'rare']], potions = [[-14, heightAt(-14, 22) , 22], [-38, 10, -33], [-15, 14, -43], [38, 29, -26], [55, 32, 0], [-23, 41, 51]], merchant = [-4.5, 14, -54];
  for (const [x, , z] of [...chests, ...potions]) keep.push([x, z, 1.8]); keep.push([merchant[0], merchant[2], 3], [0, 47, 7], [FOOT[0], FOOT[2], 5], [L[0], L[2], 4]);
  const inA = V(42, 0, 26).normalize(), Ya = Math.atan2(inA.x, inA.z), inC = V(-0.414, 0, -0.91).normalize(), FC = [30 - inC.x * 9, 19, -40 - inC.z * 9], Yl = Math.atan2(DIR.x, DIR.z);
  walk([0, 0, 45], [-6, heightAt(-6, 18), 18], [FOOT[0] + inA.x * 1.4, 0, FOOT[2] + inA.z * 1.4]); up(FOOT[0] - inA.x * 2.6, 10, FOOT[2] - inA.z * 2.6); tower(FOOT, Ya, 10, 3.7, 2.2); walk([-42, 10, -26]); bridge(I.a, I.b); walk([-11, 14, -49]); hop(I.b, I.c); walk([30, 19, -40], [FC[0] + inC.x * 1.4, 19, FC[2] + inC.z * 1.4]); up(FC[0] - inC.x * 2.6, 29, FC[2] - inC.z * 2.6);
  const t2 = tower(FC, Math.atan2(inC.x, inC.z), 10, 4.6, 5); put('belly', rock(1, 3, 0.45, 8, 0.45), t2[0], 17, t2[2], { s: [5.4, 7, 5.8] }); walk([t2[0], 29, t2[2]]); bridge(t2, I.d); walk([50, 32, 4]); hop(I.d, I.e); walk([28, 37, 42]); bridge(I.e, I.f); walk([-18, 41, 46]); hop(I.f, L, 0.7); walk([DIR.x * 19, 43, DIR.z * 19]); up(DIR.x * 14.8, 52, DIR.z * 14.8); walk([DIR.x * 8, 52, DIR.z * 8]);
  climb(DIR.x * 17.4, 43, DIR.z * 17.4, 4.6, 9, Yl, 'pale', 'glow'); block('slab', DIR.x * 15.4, 51.95, DIR.z * 15.4, 3.4, 11, 2, { yaw: Yl, r: 0.3 }); put('belly', rock(1, 3, 0.4, 3, 0.5), DIR.x * 15, 42, DIR.z * 15, { s: [4, 5, 3.2], ry: Yl });
  // hidden spots off the road, each with something shiny
  const islets = [[-52, 10.4, -5, 2.6], [14, 19.6, -30, 2.6], [36, 32.4, 14, 2.6], [14, 37.4, 30, 2.6], [-36, 41.4, 34, 2.6]], road = K.path.length; // the bot does not need to visit them
  [I.a, I.c, I.d, I.e, I.f].forEach((p, i) => hop(p, islets[i], 0.4)); K.path.length = road;
  Object.values(I).forEach((p) => shelf(p)); shelf(L, { deco: 0.4, wall: false }); for (const p of islets) shelf(p, { deco: 0.4, wall: false });

  /* ---- the great web ---- */
  { const [x, y, z, r] = TOP; colliders.push(G.physics.makeCyl(x, y - 0.4, z, r, 0.4, { surface: 'grass' }));
    for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.2832 + 0.05 * Math.sin(i * 7.7), sx = Math.cos(a), sz = Math.sin(a), h = y + (i % 3 === 0 ? rr(8, 22) : rr(-7, 7)); line([sx * 1, y - 0.12, sz * 1], [sx * 20.4, y - 0.1, sz * 20.4], 0.1); line([sx * 20.3, y - 0.1, sz * 20.3], [sx * 61, h, sz * 61], i % 3 ? 0.13 : 0.2, 2.5); if (i % 2) line([sx * 14, y - 0.3, sz * 14], [sx * 60, y - rr(12, 26), sz * 60], 0.08, 1.5); }
    for (let i = 0; i < 11; i++) { const a = Yl + 0.55 + (i / 10) * (6.283 - 1.1), d = 16.4; if (i % 3 === 1) eggs(Math.sin(a) * d, y, Math.cos(a) * d, 7, 0.5, true); else if (i % 3 === 2) cocoon(Math.sin(a) * d, y + 1.1, Math.cos(a) * d, 1.0, 0); }
    for (let i = 0; i < 16; i++) { const a = R() * 6.283, d = rr(5, 19); cocoon(Math.sin(a) * d, y - rr(4, 11), Math.cos(a) * d, rr(0.7, 1.5), 3 + rr(0, 5)); } }
  const net = new THREE.Mesh(new THREE.CircleGeometry(21, 72).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x4c585e, map: floorTex, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.6, emissive: 0xffffff, emissiveMap: floorTex, emissiveIntensity: 0.04 })); net.position.y = TOP[1]; net.receiveShadow = true; group.add(net); K.disposables.push(net.material);

  /* ---- the cave itself ---- */
  { const g = new THREE.CylinderGeometry(1, 1, 1, 128, 44, true), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getX(i), p.getZ(i)), t = p.getY(i) + 0.5, y = -7 + t * 106, n = noise3(Math.sin(a) * 4, y * 0.07, Math.cos(a) * 4) * 0.6 + noise3(Math.sin(a) * 11, y * 0.2, Math.cos(a) * 11) * 0.4, r = lerp(62.2, 27, smoothstep(70, 99, y) ** 1.3) + n * 2.6; p.setXYZ(i, Math.sin(a) * r, y + n * 1.5, Math.cos(a) * r); } g.computeVertexNormals(); const m = tex.triplanar('cliff', { scale: 0.09, color: 0x5f7f82 }); m.side = THREE.DoubleSide; K.disposables.push(m); const w = new THREE.Mesh(g, m); w.receiveShadow = true; group.add(w);
    const f = new THREE.PlaneGeometry(132, 132, 110, 110).rotateX(-Math.PI / 2), q = f.attributes.position; for (let i = 0; i < q.count; i++) q.setY(i, heightAt(q.getX(i), q.getZ(i))); f.computeVertexNormals(); const fm = tex.triplanar('forestfloor', { scale: 0.22, color: 0x6f9a90 }); K.disposables.push(fm); const fl = new THREE.Mesh(f, fm); fl.receiveShadow = true; group.add(fl); }
  for (let i = 0; i < 48; i++) { const a = (i / 48) * 6.2832; colliders.push(G.physics.makeBox(Math.sin(a) * (WALL + 2), 50, Math.cos(a) * (WALL + 2), 4.2, 62, 2, a, { surface: 'stone' })); }
  // floor: mushroom woods, stalagmites, bones and webs between them
  const lane = (x, z) => free(x, z, 1.6) && distToRoute(x, z) > 3.2;
  function distToRoute(x, z) { const P = [[0, 45], [-6, 18], [FOOT[0], FOOT[2]]]; let m = 99; for (let i = 0; i < 2; i++) { const [ax, az] = P[i], [bx, bz] = P[i + 1], dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); m = Math.min(m, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return m; }
  for (let i = 0; i < 260; i++) { const a = R() * 6.283, d = 57 * Math.sqrt(R()), x = Math.sin(a) * d, z = Math.cos(a) * d; if (!lane(x, z)) continue; const y = heightAt(x, z);
    if (i % 9 === 0) { const h = rr(2.5, 7), r = rr(0.8, 1.8); put('belly', new THREE.ConeGeometry(r, h, 9).translate(0, h / 2, 0), x, y - 0.4, z, { rx: rr(-0.08, 0.08), ry: a }); colliders.push(G.physics.makeCyl(x, y + h * 0.3, z, r * 0.7, h * 0.3 + 0.4, { surface: 'stone' })); if (i % 2) hangWeb(x + rr(-1.5, 1.5), y + h * 0.5, z + rr(-1.5, 1.5), h * 0.5, R() * 6, 0, R()); }
    else if (i % 13 === 0) { const h = rr(5, 11), r = rr(1.8, 3.4); shroom(x, y, z, r, h); colliders.push(G.physics.makeCyl(x, y + h / 2, z, r * 0.24, h / 2, { surface: 'grass' })); }
    else if (i % 7 === 0) eggs(x, y, z, 6, rr(0.3, 0.6)); else if (i % 11 === 0) for (let q = 0; q < 6; q++) put('pale', new THREE.TorusGeometry(rr(0.5, 0.7), 0.05, 5, 12, 2.6), x + Math.sin(a) * q * 0.35, y + 0.15, z + Math.cos(a) * q * 0.35, { ry: a, rz: 0.3 }); else for (let q = 0; q < 3; q++) shroom(x + rr(-1, 1), y, z + rr(-1, 1), rr(0.2, 0.7), rr(0.3, 1.6)); }
  // webs and cocoons along the wall
  for (let i = 0; i < 54; i++) { const a = i * 2.4, y = 5 + (i / 54) * 78, r = lerp(58, 32, smoothstep(72, 96, y)), s = rr(4, 9); hangWeb(Math.sin(a) * r, y, Math.cos(a) * r, s, a + rr(-0.5, 0.5), rr(-0.4, 0.4), R() * 6); const b = a + rr(0.3, 0.7), e = r + 2; for (let q = 0; q < 2; q++) line([Math.sin(a + q * 0.05) * e, y + rr(-3, 3), Math.cos(a + q * 0.05) * e], [Math.sin(b + 0.2) * e, y + rr(-6, 6), Math.cos(b + 0.2) * e], 0.06, 2); if (i % 2) cocoon(Math.sin(b) * (r - rr(1, 6)), y - 2, Math.cos(b) * (r - rr(1, 6)), rr(0.8, 1.8), rr(8, 20)); for (let q = 0; q < 2; q++) { const c = a + q, h = rr(3, 50); shroom(Math.sin(c) * 59.6, h, Math.cos(c) * 59.6, rr(0.7, 2.2), 0.4); } }
  K.finish(['glow', 'web', 'silk']);
  const sac = (g, m) => { g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3)); const o = new THREE.InstancedMesh(g, m, eggAt.length); o.frustumCulled = false; group.add(o); K.disposables.push(g, o); return o; };
  const yolks = sac(new THREE.SphereGeometry(1, 8, 6), mats.egg), husks = sac(new THREE.IcosahedronGeometry(1, 1), mats.silk), em = new THREE.Matrix4(), eq = new THREE.Quaternion(), ee = new THREE.Euler(), ep = V(), es = V(), ec = new THREE.Color();
  /** Poses one nest: k is how close it is to hatching, 0 to 1. */
  function poseNest(nest, time) {
    const k = nest.k; for (let i = nest.from; i < nest.from + nest.n; i++) {
      const g = eggAt[i], r = nest.gone ? 0 : g.r * (1 + 0.3 * k + 0.1 * k * Math.sin(time * 17 + i * 2)), w = Math.min(1, k * 5) * (0.1 + 0.22 * k), f = 24 + 20 * k; eq.setFromEuler(ee.set(Math.sin(time * f + i * 1.7) * w, 0, Math.cos(time * f * 0.9 + i * 2.3) * w));
      const jx = Math.sin(time * f * 1.1 + i) * w * 0.12, jz = Math.cos(time * f + i * 3) * w * 0.12;
      yolks.setMatrixAt(i, em.compose(ep.set(g.x + jx, g.y + r * 0.7, g.z + jz), eq, es.set(r * 0.7, r * 0.85, r * 0.7))); husks.setMatrixAt(i, em.compose(ep.set(g.x + jx, g.y + r * 0.5, g.z + jz), eq, es.set(r * 0.85, r * 0.7 * (1 - 0.35 * k), r * 0.85))); yolks.setColorAt(i, ec.setScalar(g.tint * (1 + 1.6 * k)));
    }
    yolks.instanceMatrix.needsUpdate = husks.instanceMatrix.needsUpdate = yolks.instanceColor.needsUpdate = true;
  }
  for (const nest of nests) poseNest(nest, 0);
  const HATCH = 3.3, WAKE = 4.5, CROWD = 6; let brood = []; // seconds from the first shake to hatching, how near wakes a nest, most hatchlings alive at once
  function burstNest(nest, color) { nest.gone = true; poseNest(nest, 0); G.vfx?.burst?.('magic', ep.copy(nest.pos).setY(nest.pos.y + 0.5), { color, count: 40, scale: 1.4 }); }
  /** Weapons and abilities break nests: a circle, or a cone when an angle is given. */
  function smash(pos, range, yaw = 0, angle = 7) {
    for (const nest of nests) { if (nest.gone || nest.still) continue; const dx = nest.pos.x - pos.x, dz = nest.pos.z - pos.z, d = Math.hypot(dx, dz); if (d - nest.r > range || Math.abs(nest.pos.y - pos.y) > 2.5) continue;
      if (d > nest.r + 0.3 && Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - yaw), Math.cos(Math.atan2(dx, dz) - yaw))) > angle / 2 + Math.asin(nest.r / d)) continue;
      burstNest(nest, 0xffc060); G.audio?.play?.('loot_common', { pos: nest.pos }); }
  }
  function updateNests(dt, time, p) {
    for (const nest of nests) {
      if (nest.gone || nest.still) continue; const d = Math.hypot(nest.pos.x - p.x, nest.pos.z - p.z), near = d < 14 && Math.abs(nest.pos.y - p.y) < 3;
      if (!nest.k && !(near && d < WAKE)) continue;
      if (!nest.k) G.audio?.play?.('alert', { pos: nest.pos, volume: 0.5 }); // once woken it goes on, unless the hero is long gone
      nest.k = Math.max(0, Math.min(1, nest.k + (near ? dt : -dt) / HATCH));
      if (nest.k === 1 && (brood = brood.filter((e) => e.alive)).length < CROWD) { const y = nest.pos.y; burstNest(nest, 0xff3a48); G.audio?.play?.('enemy_spawn', { pos: nest.pos }); for (const s of [-1, 1]) { const m = G.enemies?.nestling?.(V(nest.pos.x + s * 0.4, y + 0.05, nest.pos.z), 18 + (y > 15) + (y > 30)); if (m) brood.push(m); } }
      else poseNest(nest, time);
    }
  }

  /* ---- light ---- */
  const shaft = K.sheet(new THREE.CylinderGeometry(20, 30, 96, 48, 1, true).translate(4, 48, 3), 'float a=vU.x*6.2832; vec2 q=vec2(cos(a),sin(a)); float r=fb(q*2.6+vec2(uT*.02,0.))*fb(q*7.+uT*.03); float k=smoothstep(.12,.5,r)*smoothstep(0.,.5,vU.y)*smoothstep(1.,.86,vU.y)*smoothstep(4.,26.,vD); gl_FragColor=vec4(uCol*k,k*.16);', '#bfe8f0', { blending: THREE.AdditiveBlending });
  const strum = { value: 0 }, slice = { value: 0 }, strings = K.sheet(new THREE.CircleGeometry(17.5, 64).rotateX(-Math.PI / 2).translate(0, TOP[1] + 0.05, 0), 'vec2 p=vU*2.-1.; float r=length(p), a=atan(p.x,-p.y)-uSlice; float s=smoothstep(-.02,.02,cos(a*4.)-.72); float w=smoothstep(.55,1.,sin(r*90.-uT*60.))+smoothstep(.96,1.,cos(a*32.)); gl_FragColor=vec4(uCol*(w*.7+.25),s*uK*smoothstep(1.,.9,r));', '#ff8a90', { blending: THREE.AdditiveBlending });
  { const m = group.children[group.children.length - 1].material; m.uniforms.uK = strum; m.uniforms.uSlice = slice; m.fragmentShader = 'uniform float uK,uSlice; ' + m.fragmentShader; }
  const lights = [[-38, 14, -22, '#38ffc8'], [32, 23, -36, '#38ffc8'], [30, 41, 38, '#ff9a3a'], [-8, 47, 22, '#ffb060']].map(([x, y, z, c]) => { const l = new THREE.PointLight(c, 60, 24, 1.7); l.position.set(x, y, z); group.add(l); return l; });

  const S = K.spawn(heightAt), C = (x, y, z, r = 3.2) => ({ pos: V(x, y, z), radius: r }), P = ([x, y, z]) => ({ pos: V(x, y, z) }), sack = (x, z) => V(x, heightAt(x, z), z);
  let peak = 0; // highest ground reached: a long fall goes back to the beacon instead of all the way down
  const level = {
    name: 'Silken Abyss', subtitle: 'Nothing that falls in here is wasted', summit: 'the great web', group, heightAt, colliders, climbs: K.climbs, path: K.path, music: 'silk',
    spawn: { pos: V(0, 0.1, 48), yaw: Math.PI }, bounds: { minX: -58, maxX: 58, minZ: -58, maxZ: 58 }, killY: -20,
    hazards: [{ type: 'spikes', instakill: true, test(p) { if (p !== G.player?.pos || peak < 13 || p.y > 3) return false; peak = 0; return true; } }],
    spawns: [S('spiderling', -4, null, 26, 18, 3), S('spiderling', 3, null, 22, 18, 3), S('spiderling', -9, null, 14, 18, 3), S('hornet', 4, null, 10, 18, 3), S('mantis', -22, null, -8, 18, 3), S('spiderling', -25, null, -14, 18, 2), S('hornet', -16, null, -2, 18, 3),
      S('hornet', -45, 10, -22, 18, 2), S('spiderling', -40, 10, -29, 18, 2), S('spiderling', -44, 10, -30, 18, 2), S('mantis', -13, 14, -50, 19, 2.5), S('spiderling', -8, 14, -46, 19, 2), S('spiderling', -14, 14, -54, 19, 2), S('hornet', 27, 19, -42, 19, 2), S('hornet', 34, 19, -42, 19, 2), S('spiderling', 30, 19, -37, 19, 2),
      S('hornet', 36, 29, -27, 19, 1.5), S('mantis', 51, 32, 5, 20, 2.5), S('hornet', 47, 32, 1, 20, 2), S('hornet', 53, 32, 8, 20, 2), S('mantis', 28, 37, 44, 20, 2.5), S('spiderling', 25, 37, 40, 20, 2), S('spiderling', 32, 37, 40, 20, 2), S('spiderling', 25, 37, 46, 20, 2), S('mantis', -19, 41, 47, 20, 2.5), S('hornet', -14, 41, 44, 20, 2), S('hornet', -22, 41, 42, 20, 2), S('spiderling', -17, 41, 51, 20, 2)],
    boss: { type: 'broodmother', level: 22, pos: V(-DIR.x * 8, 52, -DIR.z * 8), trigger: { center: V(0, 52, 0), radius: 12.5 }, arena: { center: V(0, 52, 0), radius: 15 } },
    checkpoints: [C(-25.5, 0, -14.5), C(-13, 14, -46), C(47, 32, 0), C(L[0] + DIR.x * 2, L[1], L[2] + DIR.z * 2, 3)],
    chests: chests.map(([x, y, z, tier]) => ({ pos: V(x, y, z), yaw: Math.atan2(-x, -z), tier })), potions: potions.map(P),
    merchant: { pos: V(...merchant), yaw: -0.9 }, loot: [...islets.map(([x, y, z]) => V(x, y, z)), sack(44, -6), sack(-42, 26), sack(6, -44)],
    env: {
      sky: { top: '#030b14', horizon: '#123a44', bottom: '#050d10', sunColor: '#d8f2ff', sunSize: 1.3, clouds: 0.25, cloudColor: '#4f7f8a', stars: 1, aurora: 0.2 }, sunDir: V(0.16, 1, 0.12).normalize(), sunColor: '#c8ecf4', sunIntensity: 3.4, hemiSky: '#6fb6bc', hemiGround: '#1f4a44', hemiIntensity: 1.5, envIntensity: 0.8,
      fogColor: '#0d2c30', fogDensity: 0.0085, heightFog: { y: 0, density: 0.03 }, exposure: 1.25, bloom: { strength: 0.6, radius: 0.7, threshold: 0.95 }, grade: { tint: '#eefcff', saturation: 1.1, contrast: 1.06, vignette: 0.38 }, ambient: 'spores',
    },
    pluck(yaw) { slice.value = yaw; strum.value = 1; }, // the boss strums every second slice of her web
    nests, smash,
    update(dt, time, p) { updateNests(dt, time, p); shaft.uT.value = strings.uT.value = time; strum.value = Math.max(0, strum.value - dt * 2.2); const k = 0.85 + 0.15 * Math.sin(time * 1.4); mats.glow.color.setRGB(0.35 * k, 2.0 * k, 1.5 * k); const e = 0.8 + 0.2 * Math.sin(time * 2.6) ** 3; mats.egg.color.setRGB(2.0 * e, 0.75 * e, 0.18 * e); lights.forEach((l, i) => { l.intensity = 60 * (0.88 + 0.12 * Math.sin(time * 1.4 + i * 2)); }); if (p && G.player?.body?.onGround) peak = Math.max(peak, p.y); },
    dispose: K.dispose,
  };
  return level;
}
