// The boss arena: a ring of stone that rises when the fight starts and lets nobody out, and rocks inside it to hide behind.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { noise3 } from './util.js';

/** One look per level index: shape, surface, its colour and the light between the posts. */
const LOOKS = [
  ['stone', 'mossrock', 0xaab89c, '#a8ff8a'], ['crystal', 'snowrock', 0xb8dcf4, '#8ad4ff'], ['basalt', 'rock', 0x5a4a46, '#ff6a2a'], ['ruin', 'stonebrick', 0xf2c88a, '#ffc05a'], ['crystal', 'obsidian', 0x8a74d8, '#c07aff'],
  ['cocoon', 'bone', 0xd4dcd8, '#ff6a70'], ['lantern', 'cobble', 0xb4aea4, '#5ac0ff'], ['column', 'plaster', 0xe8e6da, '#a8ff6a'], ['books', 'wood', 0xa8785a, '#9a9aff'], ['claw', 'cliff', 0x6a5a62, '#ff5a2a'],
];
const H = 3.2, R = 1.3; // height and radius of a rock
const at = (g, x, y, z, ry = 0, rx = 0, rz = 0) => { g = g.index ? g.toNonIndexed() : g; return g.rotateX(rx).rotateZ(rz).rotateY(ry).translate(x, y, z); };
const box = (w, h, d, ...p) => at(new THREE.BoxGeometry(w, h, d), ...p), cyl = (a, b, h, n, ...p) => at(new THREE.CylinderGeometry(a, b, h, n), ...p);
function lump(w, h, seed, amp = 0.4) { const g = new THREE.IcosahedronGeometry(1, 4), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + amp * noise3(x * 1.7 + seed, y * 1.7, z * 1.7); p.setXYZ(i, x * k * w, y * k * h * 0.55 + h * 0.42, z * k * w); } g.computeVertexNormals(); return g; }
const SHAPES = {
  stone: () => [lump(R * 1.05, H, 3), at(lump(R * 0.5, 1.3, 8), 1.1, 0, 0.5)],
  cocoon: () => [lump(R * 0.95, H, 5, 0.16), at(lump(0.6, 1.7, 9, 0.16), -1, 0, 0.6), ...[0.5, 1.1, 1.7, 2.3].map((y, i) => at(new THREE.TorusGeometry(R * (1.02 - Math.abs(y - 1.3) * 0.22), 0.05, 5, 24).rotateX(Math.PI / 2), 0, y, 0, 0, 0.2 * (i % 2 ? 1 : -1)))],
  crystal: () => [[0, 0, 0.72, H, 0, 0], [0.75, 0.2, 0.5, 2.3, -0.22, 0.1], [-0.7, 0.35, 0.52, 2.6, 0.2, 0.12], [0.1, -0.75, 0.5, 2.0, 0, -0.25], [-0.35, 0.95, 0.34, 1.4, 0.2, 0.4]].flatMap(([x, z, r, h, rz, rx]) => [mergeGeometries([cyl(r, r * 0.8, h * 0.7, 6, 0, h * 0.35, 0), cyl(0.02, r, h * 0.3, 6, 0, h * 0.85, 0)]).rotateX(rx).rotateZ(rz).translate(x, -0.1, z)]),
  basalt: () => Array.from({ length: 12 }, (_, i) => { const a = i * 2.4, d = 0.36 * Math.sqrt(i), h = H - 0.42 * d * d - 0.35 * ((i * 7) % 3) * (i ? 1 : 0); return cyl(0.4, 0.4, h, 6, Math.sin(a) * d, h / 2 - 0.05, Math.cos(a) * d, 0.3); }),
  ruin: () => [box(2.5, 0.9, 1.7, 0, 0.4, 0, 0.08), box(2.1, 0.85, 1.5, 0.12, 1.26, 0, -0.06), box(2.2, 0.8, 1.45, -0.1, 2.08, 0.04, 0.1), box(1.2, 0.8, 1.35, -0.45, 2.86, 0, -0.05), box(0.9, 0.6, 0.8, 1.35, 0.25, 0.9, 0.7, 0, 0.2)],
  lantern: () => [box(2.3, 0.4, 2.3, 0, 0.18, 0), cyl(0.8, 0.95, 1.1, 8, 0, 0.92, 0), box(2.0, 0.28, 2.0, 0, 1.6, 0), box(1.45, 0.75, 1.45, 0, 2.1, 0), cyl(0.3, 1.75, 0.65, 4, 0, 2.8, 0, Math.PI / 4), cyl(0.05, 0.22, 0.4, 8, 0, 3.3, 0)],
  column: () => [cyl(1.4, 1.5, 0.35, 28, 0, 0.16, 0), ...[0, 1, 2].map((i) => { const g = new THREE.CylinderGeometry(1.1, 1.14, 0.92, 40), p = g.attributes.position; for (let k = 0; k < p.count; k++) { const a = Math.atan2(p.getX(k), p.getZ(k)), f = 1 - 0.07 * Math.abs(Math.sin(a * 10)); p.setX(k, p.getX(k) * f); p.setZ(k, p.getZ(k) * f); if (i === 2 && p.getY(k) > 0) p.setY(k, 0.3 + 0.35 * noise3(p.getX(k) * 1.5, 0, p.getZ(k) * 1.5)); } g.computeVertexNormals(); return at(g, (i - 1) * 0.07, 0.8 + i * 0.93, 0, i); })],
  books: () => Array.from({ length: 16 }, (_, i) => { const s = i % 2 ? 1 : -1, h = 0.3 + 0.08 * ((i * 5) % 3); return box(1.5 - 0.02 * i, h, 1.9, s * 0.62 + 0.08 * Math.sin(i * 3), 0.18 + Math.floor(i / 2) * 0.4, 0.06 * Math.cos(i * 5), 0.25 * Math.sin(i * 2.3)); }),
  claw: () => [[0, 0, 0.85, H, 0.9], [0.8, 0.3, 0.55, 2.4, 0.7], [-0.75, 0.25, 0.6, 2.7, -0.6], [0.1, -0.8, 0.55, 2.2, 0.2]].map(([x, z, r, h, lean]) => { const g = new THREE.CylinderGeometry(0.06, r, h, 9, 8).translate(0, h / 2 - 0.1, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = p.getY(i) / h; p.setX(i, p.getX(i) + lean * k * k); } g.computeVertexNormals(); return at(g, x, 0, z); }),
};
/** Does a rock at c stand between a and b? Looked at from above. */
export function between(a, b, c, r = R) { const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz; if (l2 < 1e-6) return false; const t = ((c.x - a.x) * dx + (c.z - a.z) * dz) / l2; return t > 0 && t < 1 && Math.hypot(a.x + dx * t - c.x, a.z + dz * t - c.z) < r * 0.85; }

export function createArena(G) {
  const group = new THREE.Group(); G.scene.add(group); const m4 = new THREE.Matrix4(), v = new THREE.Vector3();
  let A = null, rocks = [], ring = null, veil = null, own = [], size = 1, k = 0, closed = false, phase = 0, who = null;

  function clear() { for (const r of rocks) r.collider.disabled = true; group.clear(); for (const o of own) o.dispose(); own = []; rocks = []; A = ring = veil = who = null; k = 0; closed = false; }
  function load(level) {
    clear(); if (!level.boss) return; A = level.boss.arena; const [shape, tex, color, light] = LOOKS[G.levelIndex] || LOOKS[0], c = A.center; size = A.radius > 20 ? 1.35 : 1;
    const parts = SHAPES[shape]().map((g) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); return g; }), g = mergeGeometries(parts); for (const p of parts) p.dispose(); const n = g.attributes.position.count; g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => 1.5 + 0.45 * g.attributes.position.getY((i / 3) | 0)), 3)); // lighter towards the top, so they stand out from the floor
    const mat = G.tex.triplanar(tex, { scale: 0.35, color, vertexColors: true }); if (shape === 'crystal') mat.emissive = new THREE.Color(light).multiplyScalar(0.18); own.push(g, mat);
    // rocks stand off the line on which hero and boss meet, on level ground and clear of what is already there
    const count = A.radius > 20 ? 5 : 4, face = Math.atan2(level.boss.pos.x - c.x, level.boss.pos.z - c.z), d = A.radius * 0.6, rad = R * size;
    const free = (x, z) => [[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]].every(([a, b]) => Math.abs(G.physics.groundAt(x + a, z + b, c.y + 1.2, 0.2).y - c.y) < 0.7) && !G.physics.blocked(x, z, c.y, rad + 1.2);
    for (let i = 0; i < count; i++) for (const off of [0, 0.2, -0.2, 0.4, -0.4]) {
      const a = face + ((i + 0.5) / count) * Math.PI * 2 + off, x = c.x + Math.sin(a) * d, z = c.z + Math.cos(a) * d; if (!free(x, z)) continue;
      const y = G.physics.groundAt(x, z, c.y + 1.2, 0.2).y, o = new THREE.Mesh(g, mat); o.position.set(x, y, z); o.rotation.y = a * 3; o.scale.setScalar(size); o.castShadow = o.receiveShadow = true; group.add(o);
      rocks.push({ object: o, pos: o.position.clone(), hp: 3, press: 0, up: 1, collider: G.physics.addCollider(G.physics.makeCyl(x, y + H * size / 2 - 0.1, z, rad, H * size / 2, { surface: 'stone' })) }); break;
    }
    const F = A.radius + 0.6, N = Math.round(F * 2.9); ring = new THREE.InstancedMesh(g, mat, N); ring.castShadow = true; ring.frustumCulled = false;
    for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2, x = c.x + Math.sin(a) * F, z = c.z + Math.cos(a) * F, y = Math.max(c.y - 0.3, G.physics.groundAt(x, z, c.y + 0.8, 0.2).y - 0.1), w = 0.55 + 0.12 * Math.sin(i * 5.1); ring.setMatrixAt(i, m4.makeRotationY(i * 2.4).scale(v.set(w, 0.9 + 0.22 * Math.sin(i * 3.7), w)).setPosition(x, y, z)); }
    const vg = new THREE.CylinderGeometry(F, F, 7, 96, 1, true), vm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uK: { value: 0 }, uCol: { value: new THREE.Color(light) } }, vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform float uT,uK; uniform vec3 uCol; varying vec2 vU; void main(){ float x=vU.x*6.2832; float w=.5+.25*sin(x*23.+uT*.9)+.25*sin(x*41.-uT*1.3+vU.y*4.); float a=pow(1.-vU.y,1.8)*(.12+.38*w); gl_FragColor=vec4(uCol,a*uK); }' });
    veil = new THREE.Mesh(vg, vm); veil.position.set(c.x, c.y + 3.3, c.z); veil.frustumCulled = false; group.add(ring, veil); own.push(vg, vm, ring); ring.visible = veil.visible = false;
  }
  function crush(r) { r.hp = 0; r.collider.disabled = true; r.object.visible = false; v.copy(r.pos).y += 1.4; G.vfx.burst('stone', v, { count: 40, scale: 2.6 }); G.vfx.burst('dust', v, { count: 26, scale: 2.4 }); G.audio.play('stone_crumble', { pos: r.pos }); G.vfx.shake(0.25, 0.3); }
  function restore() { for (const r of rocks) { if (!r.hp) { r.up = 0; r.object.visible = true; } r.hp = 3; r.press = 0; } }

  function update(dt) {
    if (!A) return; const boss = G.enemies.boss, on = !!boss?.alive && boss.active && boss.state !== 'dormant', show = G.state !== 'cutscene'; group.visible = show;
    if (!show) return; // the ring comes up when the entrance scene is over
    const stage = on ? boss.phase : 0; if (stage !== phase || who !== boss) { restore(); phase = stage; who = boss; } // what was broken stands again with every stage
    if (on && !closed) { G.audio.play('stone_crumble', { pos: A.center }); G.vfx.shake(0.2, 0.9); } closed = on; k = Math.min(1, Math.max(0, k + (on ? dt : -dt) / 1.1));
    ring.visible = veil.visible = k > 0; const e = 1 - (1 - k) ** 3; ring.position.y = -H * 1.2 * (1 - e); veil.material.uniforms.uK.value = e; veil.material.uniforms.uT.value = G.time;
    for (const r of rocks) {
      if (!r.hp) continue; const p = G.player.pos;
      if (r.up < 1) { if (r.up > 0 || Math.hypot(p.x - r.pos.x, p.z - r.pos.z) > R * size + 1) r.up = Math.min(1, r.up + dt / 0.9); r.object.position.y = r.pos.y - H * size * (1 - r.up) ** 2; if (r.up > 0.3) r.collider.disabled = false; if (r.up < 1) continue; }
      if (!on || boss.pos.y > r.pos.y + H) continue; const near = Math.hypot(boss.pos.x - r.pos.x, boss.pos.z - r.pos.z) < boss.radius + R * size + 0.25; // a charge goes straight through, a stubborn boss breaks it down
      if (!near) r.press = 0; else if (boss.atk?.data.rush || boss.atk?.data.dash > 0 || (r.press += dt) > 0.8) crush(r);
    }
  }
  return {
    load, clear, update,
    /** Keeps the hero inside while the fight lasts. */
    hold(pos, vel) {
      if (!closed || pos.y < A.center.y - 4 || pos.y > A.center.y + 20) return; const dx = pos.x - A.center.x, dz = pos.z - A.center.z, d = Math.hypot(dx, dz), m = A.radius - 0.3; if (d <= m || d > m + 5) return;
      pos.x = A.center.x + dx / d * m; pos.z = A.center.z + dz / d * m; const out = (vel.x * dx + vel.z * dz) / d; if (out > 0) { vel.x -= out * dx / d; vel.z -= out * dz / d; }
    },
    /** Is there a standing rock between a and b? */
    hides: (a, b) => rocks.some((r) => r.hp && r.up === 1 && between(a, b, r.pos, R * size)),
    /** A heavy blow on the ground: every rock it touches takes one of three hits. */
    strike(pos, radius) { for (const r of rocks) if (r.hp && r.up === 1 && Math.hypot(pos.x - r.pos.x, pos.z - r.pos.z) < radius + R * size && --r.hp < 1) crush(r); },
    get closed() { return closed; }, get rocks() { return rocks; },
  };
}
