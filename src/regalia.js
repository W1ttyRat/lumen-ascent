// What the rarer skins wear on top of the armour: wings, halos, horns, tails, legs of light and a sun of crystal. Hung on the hero's chest and head.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), { sin, cos, PI } = Math;
const colour = (g, a, b, k) => { const n = g.attributes.position.count, c = new Float32Array(n * 3), A = new THREE.Color(a), B = new THREE.Color(b), q = new THREE.Color(); for (let i = 0; i < n; i++) { q.lerpColors(A, B, k(i)); q.toArray(c, i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
/** a tapered horn, tail or bone through the points */
function spine(P, r0, r1, a, b, seg = 7) { const c = new THREE.CatmullRomCurve3(P), N = 14, g = new THREE.TubeGeometry(c, N, 1, seg), p = g.attributes.position; for (let i = 0; i <= N; i++) { const o = c.getPointAt(i / N), r = r0 + (r1 - r0) * i / N; for (let j = 0; j <= seg; j++) { const q = i * (seg + 1) + j; p.setXYZ(q, o.x + (p.getX(q) - o.x) * r, o.y + (p.getY(q) - o.y) * r, o.z + (p.getZ(q) - o.z) * r); } } g.computeVertexNormals(); g.deleteAttribute('uv'); return colour(g, a, b, (q) => Math.floor(q / (seg + 1)) / N); }
/** one feather from p along angle t (0 = outward, -90 degrees = down) */
function feather(p, t, l, w, z, a, b) { const N = 7, v = [], n = [], ix = [], d = [cos(t), sin(t)]; for (let i = 0; i <= N; i++) { const u = i / N, h = w * Math.sin(PI * Math.min(1, 0.12 + u * 0.88)) ** 0.55 * (1 - 0.25 * u), bow = 0.1 * l * u * u; for (const s of [-1, 0, 1]) { v.push(p[0] + d[0] * l * u - d[1] * h * s, p[1] + d[1] * l * u + d[0] * h * s, z - bow + (s ? 0 : 0.012)); n.push(-d[1] * s * 0.4, d[0] * s * 0.4, 1); } if (i < N) for (const s of [0, 1]) { const q = i * 3 + s; ix.push(q, q + 3, q + 1, q + 1, q + 3, q + 4); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(ix); return colour(g, a, b, (i) => Math.floor(i / 3) / N); }
/** [near the body, beyond the wrist]: two halves so that the wing can fold */
function feathers([a, b, c]) {
  const inner = [spine([V(0, 0, 0), V(0.2, 0.2, 0), V(0.42, 0.3, 0)], 0.034, 0.026, c, c)], outer = [spine([V(0, 0, 0), V(0.22, 0.05, 0), V(0.46, -0.04, 0)], 0.027, 0.01, c, c)];
  for (let i = 0; i < 9; i++) { const u = i / 8, p = [0.03 + 0.39 * u, 0.02 + 0.28 * u]; inner.push(feather(p, -1.75 + 0.35 * u, 0.44 + 0.22 * u, 0.045, -0.012, a, b)); if (i % 2 === 0) inner.push(feather(p, -1.7 + 0.35 * u, 0.24 + 0.08 * u, 0.045, 0.006, c, a)); }
  for (let i = 0; i < 10; i++) { const u = i / 9, p = [0.46 * u, 0.05 * sin(u * PI) - 0.04 * u * u]; outer.push(feather(p, -1.4 + 1.12 * u, 0.7 + 0.18 * sin(u * 2.6), 0.045, -0.012 - i * 0.002, a, b)); if (i < 8) outer.push(feather(p, -1.35 + 1.05 * u, 0.32, 0.042, 0.006, c, a)); }
  return [mergeGeometries(inner), mergeGeometries(outer)];
}
function membrane([a, b, c]) {
  const T = [[-0.02, -0.42], [0.3, -0.5], [0.66, -0.34], [0.86, 0.0], [0.72, 0.36]], sheet = (O, P, Q) => { const N = 8, v = [], ix = []; for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { const u = i / N, w = j / N, s = u * (1 - 0.2 * sin(w * PI) * u); v.push(O[0] + (P[0] + (Q[0] - P[0]) * w - O[0]) * s, O[1] + (P[1] + (Q[1] - P[1]) * w - O[1]) * s, -0.05 * sin(w * PI) * u - 0.06 * u); if (i < N && j < N) { const q = i * (N + 1) + j; ix.push(q, q + 1, q + N + 1, q + 1, q + N + 2, q + N + 1); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix); g.computeVertexNormals(); return colour(g, a, b, (q) => Math.floor(q / (N + 1)) / N); };
  const bone = (P, Q, r = 0.017) => spine([V(...P, 0), V((P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2 + 0.05, 0.01), V(...Q, -0.06)], r, 0.004, c, c), inner = [spine([V(0, 0, 0), V(0.18, 0.24, 0), V(0.42, 0.34, 0)], 0.04, 0.026, c, c), sheet([0, 0], [-0.04, -0.46], [0.4, -0.34]), sheet([0.42, 0.34], [0, 0], [0.4, -0.34])], outer = [spine([V(0, 0, 0), V(0.03, 0.08, 0.03), V(0.0, 0.17, 0.06)], 0.02, 0.002, c, c)];
  for (let i = 0; i < T.length; i++) { outer.push(bone([0, 0], i ? T[i] : [-0.02, -0.68])); if (i) outer.push(sheet([0, 0], i > 1 ? T[i - 1] : [-0.02, -0.68], T[i])); } return [mergeGeometries(inner), mergeGeometries(outer)];
}
/** a long crystal blade from p along angle t */
function shard(p, t, l, w, a, b) { const g = new THREE.OctahedronGeometry(1, 0), q = g.attributes.position; g.deleteAttribute('uv'); for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i); q.setXYZ(i, x * w, y > 0 ? y * l * 0.72 : y * l * 0.28, q.getZ(i) * w * 0.35); } g.computeVertexNormals(); const o = new Float32Array(q.count); for (let i = 0; i < q.count; i++) o[i] = q.getY(i) / l + 0.28; g.rotateZ(t - PI / 2).translate(p[0], p[1], p[2] || 0); return colour(g, a, b, (i) => o[i]); }
/** a wing of loose blades that never touch: [near the body, beyond the wrist] */
function blades([a, b]) {
  const inner = [], outer = []; for (let i = 0; i < 5; i++) { const u = i / 4; inner.push(shard([0.08 + 0.34 * u, 0.02 + 0.2 * u - 0.12, -0.01 * i], -1.75 + 0.3 * u, 0.36 + 0.16 * u, 0.042, a, b)); } for (let i = 0; i < 3; i++) inner.push(shard([0.1 + 0.14 * i, 0.12 + 0.09 * i, 0.02], 0.62, 0.2, 0.034, b, a));
  for (let i = 0; i < 7; i++) { const u = i / 6, t = -1.35 + 1.75 * u, l = 0.62 + 0.3 * sin(u * 2.7); outer.push(shard([0.06 + cos(t) * l * 0.38, 0.02 + sin(t) * l * 0.38, -0.012 * i], t, l, 0.05, a, b)); } return [mergeGeometries(inner), mergeGeometries(outer)];
}
/** the sun behind the back: two rings of rays that turn against each other */
function rays(n, r, l, w, a, b) { return mergeGeometries(Array.from({ length: n }, (_, i) => { const t = i / n * 2 * PI, k = i % 2 ? 0.55 : 1; return shard([cos(t) * r, sin(t) * r, 0], t, l * k, w, a, b); })); }
const both = (fn) => [1, -1].flatMap((s) => fn(s));
const HORNS = {
  antler: (a, b) => both((s) => { const m = [V(0.07 * s, 0.2, 0.02), V(0.16 * s, 0.34, -0.03), V(0.2 * s, 0.48, -0.02), V(0.14 * s, 0.62, 0.02)], arm = (p, q) => spine([p, p.clone().lerp(q, 0.5).add(V(0.02 * s, -0.02, 0)), q], 0.013, 0.002, a, b, 5); return [spine(m, 0.021, 0.003, a, b), arm(m[1], V(0.27 * s, 0.42, 0.08)), arm(m[2], V(0.32 * s, 0.56, 0.0)), arm(m[1], V(0.09 * s, 0.42, 0.1)), arm(m[2], V(0.27 * s, 0.63, -0.1))]; }),
  dragon: (a, b) => both((s) => [spine([V(0.08 * s, 0.2, 0.0), V(0.16 * s, 0.27, -0.08), V(0.17 * s, 0.33, -0.22), V(0.12 * s, 0.42, -0.34)], 0.032, 0.002, a, b), spine([V(0.1 * s, 0.13, -0.03), V(0.16 * s, 0.13, -0.12), V(0.17 * s, 0.17, -0.23)], 0.02, 0.002, a, b)]),
  fox: (a, b) => both((s) => [spine([V(0.075 * s, 0.17, -0.01), V(0.105 * s, 0.28, -0.015), V(0.12 * s, 0.4, -0.03)], 0.05, 0.002, a, b, 5)]),
  crown: (a, b) => Array.from({ length: 9 }, (_, i) => { const t = i / 9 * 2 * PI, k = i % 2 ? 0.1 : 0.17; return spine([V(sin(t) * 0.125, 0.17, cos(t) * 0.14), V(sin(t) * 0.15, 0.17 + k * 0.6, cos(t) * 0.165), V(sin(t) * 0.155, 0.17 + k, cos(t) * 0.17)], 0.018, 0.001, a, b, 4); }),
};
const crystals = (a, b) => both((s) => [0, 1, 2, 3].map((i) => spine([V((0.13 + i * 0.045) * s, 0.24, -0.03 - i * 0.012), V((0.17 + i * 0.07) * s, 0.36 - i * 0.02, -0.07), V((0.2 + i * 0.09) * s, 0.5 - i * 0.055, -0.11)], 0.034, 0.001, a, b, 5)));

/** skin -> its parts; pairs: how many wings on each side, sun: the crystal sun, orbit: loose stones that circle the hero, prism: every colour, moving. c: feathers or membrane from root to rim and the bones. glow multiplies the light. */
const LOOKS = {
  wild: { horns: 'antler', c: [0x3a2412, 0x9dff6a], glow: 0.5, wings: null },
  rime: { horns: 'crown', shards: true, c: [0x2a6a9a, 0xdff8ff], glow: 0.9 },
  seraph: { wings: 'feather', c: [0xfff2d0, 0xffc860, 0xffffff], glow: 0.45, halo: 0xffd98a },
  widow: { legs: true, horns: 'fox', c: [0x12060c, 0xff2a50], glow: 0.7 },
  foxfire: { tails: 5, horns: 'fox', c: [0x0a2a6a, 0x7fe4ff], glow: 1.3 },
  dragon: { wings: 'bat', horns: 'dragon', c: [0x3a0a04, 0xff5a14, 0x1c1010], glow: 0.55 },
  blood: { wings: 'bat', horns: 'crown', c: [0x16000a, 0xff0a28, 0x3a0008], glow: 0.9, halo: 0xff1a30 },
  prism: { wings: 'blade', pairs: 3, sun: true, orbit: 9, prism: true, c: [0xffffff, 0xffffff, 0xffffff], glow: 1.5 },
};

/** B: the hero's bones. */
export function createRegalia(B) {
  const built = {}, hue = { value: 0 }; let now = null, t = 0, beat = 0.2, fold = 1;
  function build(id) {
    const L = LOOKS[id], back = new THREE.Group(), head = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.1, side: THREE.DoubleSide }), out = { back, head, mat, geos: [], wings: [], tails: [], legs: [], halo: null, suns: [], orbit: [] }; if (L.prism) { mat.roughness = 0.12; mat.metalness = 0.25; } mat.onBeforeCompile = (s) => { if (L.prism) { s.uniforms.uT = hue; s.vertexShader = 'varying vec3 vL;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vL = position;'); s.fragmentShader = 'uniform float uT; varying vec3 vL;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = .12 + .88 * (.5 + .5 * cos(6.2832 * (length(vL.xy) * .95 - uT * .16 + vec3(0., .33, .67))));').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * diffuseColor.rgb * (${L.glow.toFixed(2)} * (.55 + .45 * sin(uT * 2.2 - length(vL.xy) * 7.)) + 1.6 * pow(1. - abs(dot(normalize(vNormal), normalize(vViewPosition))), 3.));`); return; } s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n totalEmissiveRadiance += vColor.rgb * vColor.rgb * ${L.glow.toFixed(2)};`); }; mat.customProgramCacheKey = () => 'regalia' + L.glow + !!L.prism;
    const mesh = (g, parent) => { const m = new THREE.Mesh(g, mat); m.castShadow = true; m.frustumCulled = false; parent.add(m); out.geos.push(g); return m; }, hinge = (parent, x, y, z) => { const o = new THREE.Group(); o.position.set(x, y, z); parent.add(o); return o; };
    if (L.wings) { const [g1, g2] = ({ feather: feathers, bat: membrane, blade: blades })[L.wings](L.c); for (let w = 0; w < (L.pairs || 1); w++) for (const s of [1, -1]) { const flip = hinge(back, 0.075 * s, 0.17 - w * 0.17, -0.17 - w * 0.03), z = [1, 0.85, 0.62][w]; flip.scale.set(s * z, z, z); flip.rotation.z = s * [0.3, -0.35, -0.95][w] * (L.pairs ? 1 : 0); const a = hinge(flip, 0, 0, 0), b = hinge(a, 0.42, L.wings === 'feather' ? 0.3 : 0.34, 0); mesh(g1, a); mesh(g2, b); out.wings.push([a, b]); } }
    if (L.horns) mesh(mergeGeometries(HORNS[L.horns](L.c[0], L.c[1]).flat()), head); if (L.shards) mesh(mergeGeometries(crystals(L.c[0], L.c[1]).flat()), back);
    if (L.halo) { const g = new THREE.TorusGeometry(0.21, 0.009, 8, 48), m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(L.halo).multiplyScalar(2.2) })); m.position.set(0, 0.26, -0.17); m.rotation.x = -0.15; head.add(m); out.geos.push(g); out.halo = m; }
    if (L.sun) for (const [n, r, l, w, z, sp] of [[24, 0.42, 0.24, 0.022, -0.3, 0.22], [12, 0.27, 0.13, 0.026, -0.27, -0.4]]) { const o = hinge(back, 0, 0.16, z); mesh(rays(n, r, l, w, L.c[0], L.c[1]), o); mesh(new THREE.TorusGeometry(r - 0.05, 0.007, 6, 64).toNonIndexed(), o); out.suns.push([o, sp]); }
    if (L.orbit) { const g = shard([0, 0, 0], PI / 2, 0.2, 0.035, L.c[0], L.c[1]); for (let i = 0; i < L.orbit; i++) { const o = hinge(back, 0, 0, 0); mesh(g, o); out.orbit.push(o); } mesh(mergeGeometries(Array.from({ length: 7 }, (_, i) => { const t = (i - 3) * 0.5; return shard([sin(t) * 0.15, 0.27 + 0.05 * cos(t * 1.4), cos(t) * 0.15 - 0.02], PI / 2 - t * 0.35, i === 3 ? 0.3 : 0.2 - Math.abs(i - 3) * 0.025, 0.022, L.c[0], L.c[1]); })), head); }
    if (L.tails) { const g = spine([V(0, 0, 0), V(0, -0.12, -0.2), V(0, 0.02, -0.46), V(0, 0.3, -0.6), V(0, 0.52, -0.52)], 0.03, 0.012, L.c[0], L.c[1], 9), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = Math.floor(i / 10) / 14; const f = 1 + 2.6 * sin(PI * Math.min(1, k * 1.05)) ** 1.4; p.setX(i, p.getX(i) * f); } g.computeVertexNormals(); for (let i = 0; i < L.tails; i++) { const o = hinge(back, 0, -0.24, -0.1); mesh(g, o); out.tails.push([o, (i - (L.tails - 1) / 2) * 0.42]); } }
    if (L.legs) { const g = spine([V(0, 0, 0), V(0.22, 0.28, -0.1), V(0.4, 0.42, -0.08), V(0.6, 0.18, 0.02), V(0.72, -0.2, 0.12)], 0.03, 0.003, L.c[0], L.c[1]); for (const s of [1, -1]) for (let i = 0; i < 3; i++) { const o = hinge(back, 0.05 * s, 0.14 - i * 0.07, -0.16); o.scale.set(s * (1 - i * 0.08), 1 - i * 0.12, 1); mesh(g, o); out.legs.push([o, i, s]); } }
    return out;
  }
  return {
    set(id) { if (now) { now.back.removeFromParent(); now.head.removeFromParent(); } now = LOOKS[id] ? (built[id] ||= build(id)) : null; if (now) { B.chest.add(now.back); B.head.add(now.head); } },
    /** air 0..1 spreads the wings, speed streams them back, shown = false while the hero dissolves */
    update(dt, { air, speed, shown }) {
      if (!now) return; now.back.visible = now.head.visible = shown; beat += ((air > 0.3 ? 9 : 1.6) - beat) * Math.min(1, dt * 5); fold += (((air > 0.3 ? 0 : speed > 5 ? 0.75 : 0.45)) - fold) * Math.min(1, dt * 6); t += dt * beat; const f = sin(t) * (air > 0.3 ? 0.42 : 0.06);
      for (const [a, b] of now.wings) { a.rotation.set(0, 0.35 + fold * 0.55 + f * 0.7, 0.12 - fold * 0.18 + f); b.rotation.set(0, fold * 0.35 + sin(t - 0.8) * (air > 0.3 ? 0.35 : 0.05), -fold * 0.75 + sin(t - 0.7) * (air > 0.3 ? 0.3 : 0.04)); }
      hue.value += dt; for (const [o, s] of now.suns) o.rotation.z += dt * s; now.orbit.forEach((o, i) => { const q = hue.value * 0.8 + i / now.orbit.length * 2 * PI; o.position.set(sin(q) * 0.85, -0.25 + 0.3 * sin(q * 2 + i), cos(q) * 0.85); o.rotation.y = q * 3; });
      now.tails.forEach(([o, y], i) => o.rotation.set(0.15 * sin(t * 0.9 + i) - Math.min(0.5, speed * 0.06), y + 0.16 * sin(t * 0.8 + i * 1.4), 0.1 * sin(t + i * 2))); now.legs.forEach(([o, i, s], k) => o.rotation.set(0.1 * sin(t * 1.3 + k * 1.1), s * (0.1 + 0.28 * i) + 0.07 * sin(t + k), s * (0.25 - i * 0.45 + 0.08 * sin(t * 1.1 + k * 2)))); if (now.halo) now.halo.position.y = 0.26 + 0.01 * sin(t);
    },
    dispose() { for (const o of Object.values(built)) { for (const g of new Set(o.geos)) g.dispose(); o.mat.dispose(); o.halo?.material.dispose(); } },
  };
}
