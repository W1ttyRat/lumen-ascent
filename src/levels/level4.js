// Level 4 - Sunken Necropolis. A stepped pyramid rising out of the dunes; the way up winds once around it.
import * as THREE from 'three';
import { fbm2, noise2, ridged2, lerp, smoothstep } from '../util.js';
import { createKit, glowMat, V } from './kit.js';

const CZ = -30, H = [9, 18, 27, 36, 45], W = [52, 43, 34, 26, 18]; // pyramid: middle, tier tops, half widths
const EXT = 135, N = 200;
const pyr = (x, z) => Math.max(Math.abs(x), Math.abs(z - CZ)); // square distance from the axis
function heightAt(x, z) {
  const flat = Math.max(smoothstep(66, 53, pyr(x, z)), smoothstep(9, 5, Math.abs(x)) * smoothstep(-10, 10, z) * smoothstep(100, 92, z)), r = Math.hypot(x, z);
  const dune = 3.2 * (0.5 + 0.5 * Math.sin(x * 0.09 + z * 0.05 + 2 * noise2(x * 0.02, z * 0.02))) * (0.6 + 0.6 * fbm2(x * 0.03, z * 0.03, 3)) + fbm2(x * 0.09, z * 0.09, 3) * 0.7;
  return lerp(Math.max(dune, -0.5), 0, flat) + smoothstep(98, 128, r) * (10 + 26 * ridged2(x * 0.024 + 3, z * 0.024, 4));
}

export function createLevel(G) {
  const K = createKit(G, 404), { put, bb, block, drum, stairs, climb, rock, walk, jump, up, rr, R, mats, group, colliders } = K, tex = G.tex;
  const tri = (n, o) => tex.triplanar(n, { vertexColors: true, ...o });
  Object.assign(mats, {
    stone: tri('stonebrick', { scale: 0.16, color: 0xf2c88a }), pale: tri('plaster', { scale: 0.22, color: 0xf0cf98 }), dark: tri('cobble', { scale: 0.3, color: 0xc79a62 }),
    rockm: tri('cliff', { scale: 0.1, color: 0xe0a868 }), gold: tri('gold', { scale: 0.5, color: 0xffd890 }), teal: tri('plaster', { scale: 0.4, color: 0x2f9a94 }), wood: tri('wood', { scale: 0.5, color: 0x9a7a55 }),
    leaf: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), glyph: glowMat(1.9, 1.15, 0.3), sun: glowMat(3.2, 2.0, 0.6),
  });

  /* ---- dunes ---- */
  {
    const p = [], uv = [], idx = [], col = []; for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const x = (i / N * 2 - 1) * EXT, z = (j / N * 2 - 1) * EXT, h = heightAt(x, z), k = 0.92 + 0.14 * noise2(x * 0.06, z * 0.06); p.push(x, h, z); uv.push(x / 4, z / 4); col.push(k, k * 0.98, k * 0.94); }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; idx.push(a, b, b + 1, a, b + 1, a + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = tex.terrain({ base: 'snow', slope: 'cliff', scale: 0.16, slopeScale: 0.08, vertexColors: true, color: new THREE.Color(0.8, 0.44, 0.17) }); K.disposables.push(m); const mesh = new THREE.Mesh(g, m); mesh.name = 'terrain'; mesh.receiveShadow = true; group.add(mesh);
  }

  /* ---- pyramid ---- */
  H.forEach((top, i) => {
    const w = W[i], y0 = i ? H[i - 1] : -3; block('stone', 0, top, CZ, w, top - y0, w, { r: 0.12, vary: 0.03 });
    for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { // cornice, base course and a band of glowing signs
      const ry = sx ? Math.PI / 2 : 0, px = sx * w, pz = CZ + sz * w; put('pale', bb(w * 2 + 0.7, 0.55, 0.7), px, top - 0.24, pz, { ry }); put('dark', bb(w * 2 + 0.5, 0.8, 0.5), px, Math.max(y0, 0) + 0.38, pz, { ry }); put('gold', bb(w * 2 + 0.24, 0.14, 0.24), px, top - 2.0, pz, { ry }); put('gold', bb(w * 2 + 0.24, 0.14, 0.24), px, top - 3.5, pz, { ry });
      for (let k = -w + 2; k < w - 1; k += 1.7) if (R() < 0.72) { const x = px + (sx ? sx * 0.06 : k), z = pz + (sz ? sz * 0.06 : k), t = Math.floor(R() * 5), Yc = top - 2.75, a = { ry, vary: 0.3 }; // simple picture signs: bar, eye, wave, ankh, step
        if (t === 0) for (const d of [-0.2, 0.1, 0.4]) put('glyph', new THREE.BoxGeometry(0.62, 0.09, 0.08), x, Yc + d, z, a); else if (t === 1) { put('glyph', new THREE.TorusGeometry(0.28, 0.05, 5, 14), x, Yc, z, { ...a, s: [1.3, 0.8, 1] }); put('glyph', new THREE.SphereGeometry(0.11, 8, 6), x, Yc, z, a); } else if (t === 2) for (const d of [-0.25, 0, 0.25]) put('glyph', new THREE.BoxGeometry(0.09, 0.62, 0.08), x + (sz ? d : 0), Yc, z + (sx ? d : 0), a); else if (t === 3) { put('glyph', new THREE.TorusGeometry(0.16, 0.05, 5, 12), x, Yc + 0.22, z, { ...a, s: [0.85, 1.25, 1] }); put('glyph', new THREE.BoxGeometry(0.09, 0.5, 0.08), x, Yc - 0.18, z, a); put('glyph', new THREE.BoxGeometry(0.45, 0.09, 0.08), x, Yc - 0.02, z, a); } else for (let s = 0; s < 3; s++) put('glyph', new THREE.BoxGeometry(0.22, 0.12 + s * 0.17, 0.08), x + (sz ? (s - 1) * 0.24 : 0), Yc - 0.25 + s * 0.085, z + (sx ? (s - 1) * 0.24 : 0), a); }
    }
    for (let k = 0; k < 26; k++) { const a = R() * 4 | 0, d = rr(-w, w), out = w + rr(0.4, 1.6), x = a < 2 ? (a ? out : -out) : d, z = CZ + (a < 2 ? d : a === 2 ? out : -out), s = rr(0.25, 0.8), ground = i ? H[i - 1] : 0; if (Math.abs(x) < 7 && z > CZ) continue; put('stone', bb(s * 2, s * 1.3, s * 1.6), x, ground + s * 0.45, z, { ry: R() * 6, rx: rr(-0.3, 0.3) }); }
  });

  /* ---- parts ---- */
  const lathe = (pts, seg = 14) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  const lotus = lathe([[0.55, 0], [0.6, 0.3], [0.75, 0.9], [1.15, 1.35], [1.2, 1.5], [0.9, 1.55], [0, 1.55]], 16);
  function column(x, y, z, h, broken) { drum('pale', x, y + 0.45, z, 0.95, 0.45 + 0.3); put('pale', new THREE.CylinderGeometry(0.56, 0.68, h, 16), x, y + 0.45 + h / 2, z); colliders.push(G.physics.makeCyl(x, y + h / 2, z, 0.7, h / 2 + 0.4, { surface: 'stone' })); for (const t of [0.12, 0.8]) put('teal', new THREE.CylinderGeometry(0.66, 0.68, 0.3, 16), x, y + 0.45 + h * t, z); put('gold', new THREE.CylinderGeometry(0.67, 0.67, 0.1, 16), x, y + 0.45 + h * 0.85, z); if (!broken) { put('pale', lotus, x, y + 0.4 + h, z); put('gold', new THREE.CylinderGeometry(1.0, 1.0, 0.18, 16), x, y + h + 2.0, z); } else put('stone', rock(0.55, 1, 0.4, x), x, y + 0.4 + h, z); }
  function obelisk(x, y, z, h, tilt = 0) { put('dark', bb(2.6, 0.8, 2.6), x, y + 0.4, z); put('pale', new THREE.CylinderGeometry(0.62, 1.1, h, 4), x, y + 0.8 + h / 2, z, { ry: Math.PI / 4, rz: tilt }); put('gold', new THREE.ConeGeometry(0.92, 1.5, 4), x - Math.sin(tilt) * h * 0.55, y + 1.5 + h * Math.cos(tilt), z, { ry: Math.PI / 4, rz: tilt }); colliders.push(G.physics.makeBox(x, y + h / 2, z, 0.95, h / 2 + 0.8, 0.95)); for (let k = 0; k < h - 2.5; k += 0.75) if (R() < 0.8) for (const s of [-1, 1]) put('glyph', new THREE.BoxGeometry(rr(0.2, 0.5), rr(0.12, 0.35), 0.06), x, y + 1.8 + k, z + s * lerp(0.78, 0.46, k / h), { vary: 0.3 }); }
  function jackal(x, y, z, ry, s = 1) { // seated guardian on a plinth
    const at = (a, b, c) => [x + (a * Math.cos(ry) + c * Math.sin(ry)) * s, y + b * s, z + (-a * Math.sin(ry) + c * Math.cos(ry)) * s], p = (m, g, a, b, c, o = {}) => put(m, g, ...at(a, b, c), { ry, s, ...o }), T = 0x3c3a40; p('dark', bb(2.4, 1.1, 4.2), 0, 0.55, 0); colliders.push(G.physics.makeBox(x, y + 1.9 * s, z, 1.2 * s, 1.9 * s, 2.1 * s, ry));
    p('pale', bb(1.3, 1.5, 2.2, 0.5), 0, 1.85, -0.5, { tint: T }); p('pale', bb(1.15, 2.4, 1.0, 0.45), 0, 2.6, 0.5, { tint: T, rx: -0.12 }); for (const q of [-0.36, 0.36]) { p('pale', bb(0.36, 1.9, 0.42, 0.15), q, 2.0, 1.1, { tint: T }); p('pale', bb(0.4, 0.28, 0.9, 0.12), q, 1.22, 1.45, { tint: T }); p('pale', new THREE.ConeGeometry(0.2, 1.05, 5), q * 0.75, 5.05, 0.45, { tint: T }); } p('pale', bb(0.75, 0.8, 0.9, 0.3), 0, 4.2, 0.6, { tint: T }); p('pale', bb(0.36, 0.34, 1.0, 0.14), 0, 4.06, 1.3, { tint: T }); p('gold', new THREE.CylinderGeometry(0.62, 0.8, 0.5, 14), 0, 3.45, 0.55); p('teal', new THREE.CylinderGeometry(0.72, 0.86, 0.22, 14), 0, 3.2, 0.55); for (const q of [-0.2, 0.2]) p('glyph', new THREE.SphereGeometry(0.07, 8, 6), q, 4.32, 1.02);
  }
  function palm(x, z, h) { const y = heightAt(x, z), lx = rr(-1.4, 1.4), lz = rr(-1.4, 1.4); for (let i = 0; i < 8; i++) { const t = i / 7; put('wood', new THREE.CylinderGeometry(lerp(0.24, 0.15, t), lerp(0.33, 0.2, t), h / 7 + 0.1, 8), x + lx * t * t, y + h * t, z + lz * t * t, { rz: -lx * t * 0.16, rx: lz * t * 0.16 }); } colliders.push(G.physics.makeCyl(x, y + h / 2, z, 0.3, h / 2)); for (let i = 0; i < 11; i++) { const g = new THREE.PlaneGeometry(0.75, 3.6, 2, 7).translate(0, 1.8, 0), p = g.attributes.position; for (let k = 0; k < p.count; k++) { const v = p.getY(k) / 3.6, u = p.getX(k); p.setXYZ(k, u * Math.sin(Math.min(1, v * 1.4 + 0.12) * Math.PI) * 1.2, 0.7 * v - 2.4 * v * v - Math.abs(u) * 0.5, 3.4 * v); } g.computeVertexNormals(); put('leaf', g, x + lx, y + h + 0.5, z + lz, { ry: i * 2.399, rx: (i % 3) * -0.2, tint: [0x5f7a2c, 0x74893a, 0x4b6a2a][i % 3], vary: 0.2 }); } }
  const fires = []; function brazier(x, y, z) { put('dark', lathe([[0.4, 0], [0.22, 0.2], [0.18, 0.9], [0.5, 1.15], [0.62, 1.4], [0.5, 1.42], [0, 1.3]]), x, y, z); put('sun', new THREE.SphereGeometry(0.42, 10, 6), x, y + 1.36, z, { s: [1, 0.35, 1] }); colliders.push(G.physics.makeCyl(x, y + 0.7, z, 0.45, 0.7)); fires.push([x, y + 1.35, z]); }
  function stall(x, y, z, ry) { for (const [a, c] of [[-1.6, -1.1], [1.6, -1.1], [-1.6, 1.1], [1.6, 1.1]]) put('wood', new THREE.CylinderGeometry(0.07, 0.09, 2.7, 7), x + a * Math.cos(ry) + c * Math.sin(ry), y + 1.35, z - a * Math.sin(ry) + c * Math.cos(ry)); for (let i = 0; i < 5; i++) put(i % 2 ? 'teal' : 'pale', bb(0.76, 0.06, 2.8), x + (i - 2) * 0.76 * Math.cos(ry), y + 2.75, z - (i - 2) * 0.76 * Math.sin(ry), { ry, rx: 0.12 }); }

  /* ---- approach: avenue of guardians ---- */
  for (let z = 90; z > 30; z -= 2.1) for (const x of [-2.1, 0, 2.1]) if (R() < 0.86) put('dark', bb(1.98, 0.3, 1.98), x + rr(-0.05, 0.05), -0.08 + rr(-0.05, 0.03), z, { ry: rr(-0.03, 0.03) });
  for (const z of [82, 66, 50]) for (const s of [-1, 1]) jackal(s * 8, heightAt(s * 8, z), z, -s * Math.PI / 2, z === 66 ? 1.1 : 1);
  for (const [x, z, h, t] of [[-7.5, 74, 11, 0], [7.5, 74, 11, 0.05], [-7.5, 57.5, 13, 0], [7.5, 57.5, 13, 0], [-9, 41, 15, 0], [9, 41, 15, 0]]) obelisk(x, heightAt(x, z), z, h, t);
  for (const [x, z, h] of [[-16, 84, 7], [-20, 79, 8.5], [-14, 77, 6], [22, 72, 8], [27, 76, 7], [24, 66, 6.5], [-42, 60, 8], [-47, 56, 7], [55, 46, 8.5], [60, 50, 7], [30, 88, 7]]) palm(x, z, h);
  // fallen colossus and a sunken temple with something in it
  { const y = heightAt(-32, 66); put('pale', bb(6, 7, 6, 1.6), -32, y + 1.6, 66, { ry: 0.6, rz: 0.35 }); for (const s of [-1, 1]) put('teal', bb(1.4, 6.5, 5, 0.5), -32 + s * 3.4, y + 1 - s * 1.2, 66 - s * 2.2, { ry: 0.6, rz: 0.35 }); put('gold', bb(6.4, 1.0, 6.4, 0.3), -33.2, y + 4.6, 66, { ry: 0.6, rz: 0.35 }); colliders.push(G.physics.makeCyl(-32, y + 2, 66, 4.6, 4)); }
  { const y = heightAt(50, 70); block('pale', 50, y + 0.3, 70, 6, 2.5, 5); for (const [x, z] of [[45, 66], [50, 66], [55, 66], [45, 74], [55, 74]]) column(x, y + 0.3, z, x === 50 ? 2.2 : 4.6, x === 50); put('stone', bb(12.4, 0.9, 1.6), 50, y + 7.4, 74); block('stone', 50, y + 4, 75.2, 6, 4, 0.5); brazier(46.5, y + 0.3, 71.5); }
  // tier 1: grand stairs
  stairs('pale', 0, 0, 37, Math.PI, 9, 9, 15); for (const s of [-1, 1]) for (let i = 0; i < 5; i++) block('stone', s * 5.4, 1.6 + i * 1.8, 35.5 - i * 3, 0.9, 2.6 + i * 1.8, 1.5, {}); brazier(-5.4, 9.0, 23.4); brazier(5.4, 9.0, 23.4); brazier(-5.4, 1.6, 35.5); brazier(5.4, 1.6, 35.5);
  for (let i = 0; i < 9; i++) { const x = -36 + i * 9; if (Math.abs(x) < 6) continue; column(x, 9, 20, 5, i === 1 || i === 6); } for (const [a, b] of [[-36, -9], [9, 18]]) put('stone', bb(b - a + 2, 0.9, 1.7), (a + b) / 2, 16.45, 20);
  for (let i = 0; i < 6; i++) column(49.6, 9, 8 - i * 12, 5, i === 2 || i === 4); block('stone', 47.5, 12.2, -8.2, 1.4, 1.2, 3.8, { yaw: 0.2 }); block('stone', 48, 10.1, -12.5, 1.6, 1.1, 1.6);
  climb(43, 9, -22, 5, 9, Math.PI / 2, 'dark', 'glyph');
  // tier 2 to 3: a causeway in ruins along the north side
  for (let i = 0; i < 5; i++) column(41.4, 18, -34 - i * 7, 4.4, i % 2 === 1); jackal(38.5, 18, -5, 0, 0.8); brazier(41.6, 18, -20);
  const hop = []; for (let i = 0; i < 8; i++) hop.push([18 - i * 4.4, 19.1 + i * 1.1, i === 7 ? -66.7 : -69.6]); hop.forEach(([x, y, z], i) => { block('pale', x, y, z, 1.45, y - 18 + 0.3, 1.45, { yaw: 0 }); put('gold', bb(3.1, 0.16, 3.1), x, y - 0.35, z); if (i % 2) put('glyph', new THREE.BoxGeometry(1.2, 0.12, 0.05), x, y - 0.8, z + 1.48); });
  // tier 3 to 4: stairs against the west wall
  for (let i = 0; i < 4; i++) column(-32.4, 27, -58 + i * 13, 4.2, i === 1); stairs('pale', -28.2, 27, -46, 0, 3.8, 9, 16); block('pale', -28.2, 36, -28.4, 1.9, 9, 1.7); brazier(-32.4, 27, -40); jackal(-30, 27, -8, Math.PI, 0.7);
  // tier 4: last terrace
  for (const x of [-22, -12, 12, 22]) column(x, 36, -5.2, 4, x === 12); brazier(-5, 36, -10.8); brazier(5, 36, -10.8); climb(0, 36, CZ + 18, 5, 9, 0, 'dark', 'glyph');
  // summit: ring of columns, four obelisks, the capstone floats above
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2 + 0.22; if (Math.abs(wrap(a)) < 0.3) continue; column(Math.sin(a) * 16.6, 45, CZ + Math.cos(a) * 16.6, i % 3 ? 3.6 : 1.6, i % 3 === 0 || i % 4 === 1); } for (const [x, z] of [[-16, -16], [16, -16], [-16, 16], [16, 16]]) obelisk(x, 45, CZ + z, 9);
  for (let r = 0; r < 3; r++) put('glyph', new THREE.RingGeometry(4 + r * 4.6, 4.14 + r * 4.6, 72).rotateX(-Math.PI / 2), 0, 45.03, CZ); for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; put('glyph', new THREE.PlaneGeometry(0.16, i % 2 ? 1.2 : 3.6).rotateX(-Math.PI / 2), Math.sin(a) * 10.9, 45.03, CZ + Math.cos(a) * 10.9, { ry: a }); }
  const cap = new THREE.Group(), capMat = tex.triplanar('gold', { scale: 0.3, local: true }), capRing = glowMat(2.6, 1.6, 0.45); K.disposables.push(capMat, capRing); { const a = new THREE.Mesh(new THREE.ConeGeometry(4.2, 5, 4), capMat), b = new THREE.Mesh(new THREE.TorusGeometry(5.6, 0.09, 6, 64).rotateX(Math.PI / 2), capRing); b.geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(b.geometry.attributes.position.count * 3).fill(1), 3)); a.castShadow = true; cap.add(a, b); cap.position.set(0, 63, CZ); group.add(cap); }

  /* ---- falling sand, flames, light ---- */
  const falls = []; for (const [x, z, w, y, h, ry] of [[-22, 22.4, 7, 9, 9, 0], [28, 13.4, 5, 18, 9, 0], [-16, 4.4, 6, 27, 9, 0], [43.4, -52, 6, 18, 9, Math.PI / 2], [-34.4, -20, 6, 27, 9, Math.PI / 2], [-14, -3.6, 4, 36, 9, 0]]) falls.push(new THREE.PlaneGeometry(w, h).rotateY(ry).translate(x, y - h / 2, z));
  const uFall = K.sheet(mergeAll(falls), 'float f=fb(vec2(vU.x*9.,vU.y*2.5+uT*1.9)), e=smoothstep(0.,.18,vU.x)*smoothstep(1.,.82,vU.x); float a=smoothstep(.32,.7,f)*e*.85; if(a<.01) discard; gl_FragColor=vec4(uCol*(.75+.5*f),a);', '#d79a55');
  const fl = []; for (const [x, y, z] of fires) for (let k = 0; k < 3; k++) fl.push(new THREE.PlaneGeometry(1.0, 1.7).translate(0, 0.8, 0).rotateY(k * 1.047).translate(x, y, z)); const uFire = K.sheet(mergeAll(fl), 'float x=vU.x*2.-1., f=fb(vec2(vU.x*3.,vU.y*2.2-uT*1.8)); float w=(1.-vU.y)*.75*sqrt(clamp(vU.y*6.,0.,1.)); float a=smoothstep(0.,.5,w-abs(x+(f-.5)*.9*vU.y)+f*.25-.1)*(1.-vU.y); gl_FragColor=vec4(mix(vec3(1.,.28,.03),vec3(1.,.75,.3),a)*a*2.2,1.);', '#ffffff', { blending: THREE.AdditiveBlending });
  const lights = [[0, 11.5, 24], [44.5, 11.5, -22], [-31, 29.5, -42], [0, 38.5, -9.5]].map((p) => { const l = new THREE.PointLight('#ff9a40', 40, 17, 1.8); l.position.set(...p); group.add(l); return l; });
  stall(-9, 9, 17.6, Math.PI);
  for (let i = 0; i < 46; i++) { const a = R() * 6.283, r = rr(62, 100), x = Math.sin(a) * r, z = Math.cos(a) * r; if (Math.abs(x) < 12 || pyr(x, z) < 56) continue; const s = rr(0.5, 2.4); put('rockm', rock(s, 1, 0.5, i), x, heightAt(x, z) + s * 0.1, z, { s: [1, 0.7, 1] }); if (s > 1.2) colliders.push(G.physics.makeCyl(x, heightAt(x, z), z, s * 0.85, s * 0.75)); }
  K.finish(['glyph', 'sun']);

  /* ---- route ---- */
  walk([0, 0, 76], [0, 0, 60], [0, 0, 42], [0, 0, 37.6], [0, 9, 20], [3.5, 9, 16.6], [40, 9, 16.6], [46, 9, 12], [45.4, 9, -4], [44.4, 9, -13], [45, 9, -22]); up(41.6, 18, -22);
  walk([38.5, 18, -26], [38.5, 18, -60], [37, 18, -68.5], [22, 18, -69.6]); for (const h of hop) jump(h); jump([-13.5, 27, -61.5]);
  walk([-24, 27, -60], [-28.2, 27, -57], [-28.2, 27, -47], [-28.2, 36, -28.4], [-23.4, 36, -28.4], [-22.5, 36, -12], [-14, 36, -8.4], [0, 36, -8.6]); up(0, 45, -14); walk([0, 45, -20]);
  const S = K.spawn(heightAt), C = (x, y, z, r = 3.2) => ({ pos: V(x, y, z), radius: r }), P = (x, y, z) => ({ pos: V(x, y ?? heightAt(x, z), z) });
  const spawns = [S('scarab', 3, null, 72, 12, 3), S('scarab', -3, null, 70, 12, 3), S('scarab', 0, null, 62, 12, 4), S('acolyte', 4, null, 47, 12, 3), S('jackal', -2, null, 45, 12, 3), S('scarab', 48, null, 60, 13, 4), S('scarab', 53, null, 59, 13, 4),
    S('acolyte', 22, 9, 16.5, 13, 3), S('jackal', 32, 9, 17, 13, 3), S('scarab', 46, 9, 4, 13, 2), S('scarab', 45, 9, 0, 13, 2), S('scarab', 47, 9, -14, 13, 2), S('jackal', -20, 9, 16.6, 13, 4),
    S('acolyte', 38.5, 18, -46, 13, 2), S('jackal', 37.5, 18, -56, 14, 2), S('acolyte', 0, 27, -60, 14, 2), S('scarab', -24, 27, -60, 14, 2), S('scarab', -27, 27, -60, 14, 2), S('jackal', -30.4, 27, -14, 14, 2), S('jackal', -22, 36, -18, 14, 1.5), S('acolyte', -14, 36, -8, 14, 2)];
  return {
    name: 'Sunken Necropolis', subtitle: 'Where the sun was buried with its queen', summit: 'the crown of the great pyramid', group, heightAt, colliders, climbs: K.climbs, path: K.path, music: 'desert',
    spawn: { pos: V(0, heightAt(0, 91), 91), yaw: Math.PI }, bounds: { minX: -108, maxX: 108, minZ: -108, maxZ: 108 }, killY: -20, hazards: [], spawns,
    boss: { type: 'scorpion', level: 16, pos: V(0, 45, -39), trigger: { center: V(0, 45, CZ), radius: 13 }, arena: { center: V(0, 45, CZ), radius: 15 } },
    checkpoints: [C(0, 9, 19), C(38.5, 18, -25), C(-20, 27, -60), C(-5, 36, -7.8)],
    chests: [{ pos: V(50, heightAt(50, 70) + 0.3, 72.8), yaw: Math.PI, tier: 'epic' }, { pos: V(-40, 9, 16.4), yaw: Math.PI / 2, tier: 'rare' }, { pos: V(38.5, 18, -9.5), yaw: Math.PI, tier: 'rare' }, { pos: V(24, 36, -52), yaw: -2.4, tier: 'epic' }],
    potions: [P(-6, null, 64), P(30, 9, 19), P(47.5, 9, -30), P(39, 18, -66), P(-30, 27, -52), P(8, 36, -7)],
    merchant: { pos: V(-9, 9, 17.0), yaw: 0 },
    loot: [[-32, null, 59.5], [0, null, -92], [-47.5, 9, -50], [47.5, 9, -66], [-38.5, 18, 6], [-12, 18, 8.5], [30, 27, -30], [22, 36, -40], [70, null, 20], [-70, null, 10], [16, null, 84]].map(([x, y, z]) => P(x, y, z).pos),
    env: {
      sky: { top: '#2f6fb0', horizon: '#f3c98c', bottom: '#b9854e', sunColor: '#fff0c8', sunSize: 1.5, clouds: 0.18, cloudColor: '#fff0d8', stars: 0, aurora: 0 }, sunDir: V(0.55, 0.62, 0.5).normalize(), sunColor: '#ffe2ac', sunIntensity: 5.2, hemiSky: '#a8ccf0', hemiGround: '#c08a52', hemiIntensity: 1.5, envIntensity: 0.9,
      fogColor: '#e6bd86', fogDensity: 0.0042, heightFog: { y: 1, density: 0.006 }, exposure: 0.98, bloom: { strength: 0.42, radius: 0.6, threshold: 0.98 }, grade: { tint: '#fff6e6', saturation: 1.08, contrast: 1.06, vignette: 0.28 }, ambient: 'sand',
    },
    update(dt, time) { uFall.uT.value = uFire.uT.value = time; cap.rotation.y = time * 0.18; cap.position.y = 63 + Math.sin(time * 0.6) * 0.5; const p = 0.75 + 0.25 * Math.sin(time * 1.4); mats.glyph.color.setRGB(1.9 * p, 1.15 * p, 0.3 * p); lights.forEach((l, i) => { l.intensity = 40 * (0.9 + 0.08 * Math.sin(time * 11 + i * 3) + 0.06 * Math.sin(time * 17.3 + i)); }); },
    dispose: K.dispose,
  };
}
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function mergeAll(list) { let n = 0; const p = [], u = [], ix = []; for (const g of list) { p.push(...g.attributes.position.array); u.push(...g.attributes.uv.array); for (const i of g.index.array) ix.push(i + n); n += g.attributes.position.count; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); return g; }
