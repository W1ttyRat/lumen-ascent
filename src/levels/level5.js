// Level 5 - Shattered Firmament. Broken islands drifting over a sea of stars, winding up to the arena of the Hollow Star.
import * as THREE from 'three';
import { lerp } from '../util.js';
import { createHorror } from '../models/horror.js';
import { createWorms } from '../models/worms.js';
import { createKit, glowMat, V } from './kit.js';

// name: x, top, z, radius
const I = { a: [0, 0, 78, 13], b: [-22, 3, 52, 11], c: [-50, 6, 24, 12], d: [-30, 21, -24, 12], e: [8, 25, -44, 11], f: [44, 39, -16, 10], g: [50, 45, 24, 9.5], top: [0, 58, 0, 17] };
const DIR = V(50, 0, 24).normalize(), L = [DIR.x * 22.3, 49, DIR.z * 22.3, 6]; // last ledge under the arena
const FLOOR = -70;

export function createLevel(G) {
  const K = createKit(G, 505), { put, bb, block, drum, climb, rock, walk, jump, up, rr, R, mats, group, colliders } = K, tex = G.tex;
  const tri = (n, o) => tex.triplanar(n, { vertexColors: true, ...o });
  Object.assign(mats, {
    ground: tri('obsidian', { scale: 0.18, top: 'snow', topAmount: 0.75, color: 0x6654b4 }), belly: tri('cliff', { scale: 0.11, color: 0x6a5f9a }), slab: tri('stonebrick', { scale: 0.25, color: 0xa9a2d8 }), pale: tri('plaster', { scale: 0.3, color: 0xcfc8f0 }), silver: tri('metal', { scale: 0.5, color: 0xc8c8ee }),
    crystal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.15, emissive: new THREE.Color(0.16, 0.07, 0.42), flatShading: true }), grass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide, emissive: new THREE.Color(0.02, 0.05, 0.09) }),
    glyph: glowMat(1.1, 0.55, 2.6), star: glowMat(1.2, 2.0, 3.0),
  });
  const HUES = [0x7a4cff, 0x4c7dff, 0x9a5cf0, 0x3fb4ff], spike = new THREE.CylinderGeometry(0.62, 0.8, 1, 6).translate(0, 0.5, 0), tip = new THREE.ConeGeometry(0.62, 0.5, 6).translate(0, 1.25, 0);
  function crystals(x, y, z, s, n = 5, solid = true) { const tint = HUES[(R() * 4) | 0]; for (let i = 0; i < n; i++) { const a = R() * 6.283, l = i ? rr(0.35, 0.8) : 1, o = { ry: a, rx: i ? rr(0.25, 0.75) : 0.06, tint, vary: 0.25, s: [s * 0.34 * l, s * 2 * l, s * 0.34 * l] }; put('crystal', spike, x, y - 0.15, z, o); put('crystal', tip, x, y - 0.15, z, o); } if (solid) colliders.push(G.physics.makeCyl(x, y + s * 0.9, z, s * 0.42, s, { surface: 'stone' })); }
  const tuft = (() => { const p = [], ix = []; for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.05 + 0.03 * i, h = 0.35 + 0.05 * (i % 4), x = Math.sin(a) * r, z = Math.cos(a) * r, k = p.length / 3; p.push(x - 0.035, 0, z, x + 0.035, 0, z, x * 2.1, h, z * 2.1); ix.push(k, k + 1, k + 2); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(p.length / 3 * 2), 2)); g.setIndex(ix); g.computeVertexNormals(); return g; })();
  function bell(x, y, z, h) { put('grass', new THREE.CylinderGeometry(0.03, 0.05, h, 5), x, y + h / 2, z, { tint: 0x4a5a9a }); put('star', new THREE.SphereGeometry(0.14, 8, 6), x, y + h, z, { s: [1, 0.75, 1], tint: 0x88aaff }); }

  const keep = []; // spots that must stay clear of decoration
  const free = (x, z, r) => keep.every(([a, b, c]) => Math.hypot(x - a, z - b) > c + r);
  function island([x, y, z, r], { deco = 1, seed = 0 } = {}) {
    put('ground', new THREE.CylinderGeometry(r, r * 0.97, 1.2, 36), x, y - 0.6, z, { vary: 0.03 }); colliders.push(G.physics.makeCyl(x, y - 1.5, z, r, 1.5, { surface: 'grass' }));
    put('belly', rock(1, 3, 0.45, seed + x, (0.8 + 0.42 * r) / (0.62 * r)), x, y - 1.6 - r * 0.42, z, { s: [r * 0.93, r * 0.62, r * 0.93] }); for (let i = 0; i < 5; i++) { const a = R() * 6.28, d = r * rr(0.1, 0.55); put('belly', new THREE.ConeGeometry(r * rr(0.16, 0.34), r * rr(0.8, 1.6), 7), x + Math.sin(a) * d, y - r * 1.1, z + Math.cos(a) * d, { rx: Math.PI, ry: a }); }
    for (let i = 0; i < 20; i++) { const a = (i / 20) * 6.283 + rr(-0.1, 0.1), s = rr(0.5, 1.3); put('belly', rock(s, 1, 0.45, i + x), x + Math.sin(a) * (r - 0.1), y - 0.35 - s * 0.55, z + Math.cos(a) * (r - 0.1)); }
    for (let i = 0; i < 9 * deco; i++) { const a = R() * 6.283, d = r * rr(0.72, 0.93), px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d; if (free(px, pz, 1.2)) crystals(px, y, pz, rr(0.5, 1.7), 5); }
    for (let i = 0; i < r * 13 * deco; i++) { const a = R() * 6.283, d = r * Math.sqrt(R()) * 0.96; put('grass', tuft, x + Math.sin(a) * d, y, z + Math.cos(a) * d, { ry: a, s: rr(0.7, 1.5), tint: [0x3f4f9a, 0x5a45a8, 0x2f7a9a][i % 3], vary: 0.3 }); if (i % 13 === 0 && d > r * 0.55) bell(x + Math.sin(a) * d, y, z + Math.cos(a) * d, rr(0.5, 1.3)); }
    put('glyph', new THREE.TorusGeometry(r * 0.985, 0.05, 5, 48).rotateX(Math.PI / 2), x, y - 0.12, z, { vary: 0 });
  }
  /** stepping stones between two rims; returns nothing, adds the jumps to the route */
  function hop(a, b, bow = 1.2) {
    const A = V(a[0], a[1], a[2]), B = V(b[0], b[1], b[2]), d = V(B.x - A.x, 0, B.z - A.z), len = d.length(); d.normalize(); const s = V(-d.z, 0, d.x), from = a[3], to = len - b[3], n = Math.max(1, Math.ceil((to - from) / 4.3) - 1), out = [];
    for (let i = 1; i <= n; i++) { const t = i / (n + 1), k = lerp(from, to, t), w = Math.sin(t * Math.PI) * bow * (i % 2 ? 1 : -0.3), x = A.x + d.x * k + s.x * w, z = A.z + d.z * k + s.z * w, y = lerp(A.y, B.y, t); out.push([x, y, z]);
      drum('slab', x, y, z, 1.45, 0.7, { seg: 8, ry: R() * 3 }); put('belly', rock(1, 2, 0.5, x, 0.55), x, y - 1.3, z, { s: [1.2, 1.3, 1.2] }); put('glyph', new THREE.TorusGeometry(1.4, 0.045, 5, 24).rotateX(Math.PI / 2), x, y - 0.03, z, { vary: 0 }); keep.push([x, z, 1.5]); }
    walk([A.x + d.x * (from - 1.2), A.y, A.z + d.z * (from - 1.2)]); for (const p of out) jump(p); jump([A.x + d.x * (to + 1.2), B.y, A.z + d.z * (to + 1.2)]); keep.push([A.x + d.x * from, A.z + d.z * from, 3], [A.x + d.x * to, A.z + d.z * to, 3]);
  }
  /** crystal tower with a climbable face; f is the middle of the foot, yaw the way it faces */
  function tower(f, yaw, h, hx, hz) { const n = V(Math.sin(yaw), 0, Math.cos(yaw)), x = f[0] - n.x * hz, z = f[2] - n.z * hz, y = f[1] + h; block('slab', x, y, z, hx, h + 2, hz, { yaw, r: 0.2 }); put('belly', rock(1, 3, 0.45, x, 0.45), x, f[1] - 4, z, { s: [hx * 1.15, 6, hz * 1.15], ry: yaw }); put('silver', bb(hx * 2 + 0.3, 0.3, hz * 2 + 0.3), x, y - 0.3, z, { ry: yaw }); climb(...f, 4.6, h, yaw, 'pale', 'glyph'); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) crystals(x + n.z * s * (hx - 0.4) + n.x * rr(-hz, hz) * 0.7, y, z - n.x * s * (hx - 0.4) + n.z * rr(-hz, hz) * 0.7, rr(0.6, 1.3), 4); return [x, y, z, 6]; }
  function arch(x, y, z, ry, broken) { const c = Math.cos(ry), s = Math.sin(ry); for (const k of [-1, 1]) { block('pale', x + k * 2.6 * c, y + 4.4, z - k * 2.6 * s, 0.55, 4.4, 0.6, { yaw: ry }); put('silver', bb(1.4, 0.3, 1.5), x + k * 2.6 * c, y + 4.45, z - k * 2.6 * s, { ry }); } for (let i = 0; i < 9; i++) { const a = ((i + 0.5) / 9) * Math.PI, u = Math.cos(a) * 2.6, off = broken && i > 4 ? (i - 4) * 0.45 : 0; put('pale', bb(1.0, 0.95, 1.1), x + (u - off) * c, y + 4.6 + Math.sin(a) * 2.6 + off * 0.8, z - (u - off) * s, { ry, rz: a - Math.PI / 2 + off * 0.3 }); } put('star', new THREE.OctahedronGeometry(0.3), x, y + 6.3, z); }
  function pillar(x, y, z, h) { drum('pale', x, y + h, z, 0.6, h, { seg: 10 }); put('silver', new THREE.CylinderGeometry(0.75, 0.75, 0.22, 10), x, y + 0.3, z); for (let i = 1; i < 4; i++) put('pale', new THREE.CylinderGeometry(0.58, 0.6, 0.6, 10), x + rr(-0.3, 0.3), y + h + i * 1.0, z + rr(-0.3, 0.3), { rx: rr(-0.3, 0.3), rz: rr(-0.3, 0.3) }); }

  /* ---- route: the stones come first so that crystals keep clear of them ---- */
  const Y0 = Math.atan2(DIR.x, DIR.z), S1 = [-50, 6, 14], S2 = [18.2, 25, -44], S3 = [DIR.x * 17.4, 49, DIR.z * 17.4];
  walk([0, 0, 82]); hop(I.a, I.b); walk([-22, 3, 52]); hop(I.b, I.c); walk([-50, 6, 22], [-50, 6, 15.4]); up(-50, 17, 11.6); const t1 = tower(S1, 0, 11, 6.5, 6); hop(t1, I.d, 0.8); walk([-30, 21, -24]); hop(I.d, I.e); walk([8, 25, -44], [16.8, 25, -44]); up(20.6, 35, -44); const t2 = tower(S2, -Math.PI / 2, 10, 6.5, 6); hop(t2, I.f, 0.8); walk([44, 39, -16]); hop(I.f, I.g); walk([50, 45, 24]); hop(I.g, L, 0.8);
  walk([DIR.x * 19, 49, DIR.z * 19]); up(DIR.x * 14.8, 58, DIR.z * 14.8); walk([DIR.x * 8, 58, DIR.z * 8]); climb(...S3, 4.6, 9, Y0, 'pale', 'glyph'); block('slab', DIR.x * 15.4, 57.95, DIR.z * 15.4, 3.4, 11, 2, { yaw: Y0, r: 0.2 });
  keep.push([-50, 14, 5], [17, -44, 5], [L[0], L[2], 4], [I.top[0], I.top[2], 15.4], [0, 78, 5], [0, 88, 3]);
  const chests = [[-29, 3, 55.5, 2.1, 'rare'], [-59, 6, 27, 1.8, 'rare'], [-36, 21, -32, 0.7, 'epic'], [52, 39, -20, -1.1, 'epic']], potions = [[7, 0, 73], [-26, 3, 45], [-43, 6, 30], [-22, 21, -29], [3, 25, -51], [57, 45, 27]];
  for (const [x, , z] of [...chests, ...potions]) keep.push([x, z, 1.8]); keep.push([12.5, -38, 2.8]);
  // hidden islets with something shiny on them: two jumps off the road
  const islets = [[20, 0.4, 88, 3], [-44, 3.6, 56, 3], [-66, 5.4, 12, 3], [-46, 21.6, -34, 3], [4, 25.4, -61, 3], [62, 39.6, -20, 3], [66, 45.4, 32, 3]]; const route = K.path.length; // the bot does not need to visit them
  [I.a, I.b, I.c, I.d, I.e, I.f, I.g].forEach((p, i) => hop(p, islets[i], 0.4)); K.path.length = route;
  Object.values(I).forEach((p, i) => { if (p !== I.top) island(p, { seed: i * 7 }); }); island(L, { deco: 0.5, seed: 91 }); for (const p of islets) island(p, { deco: 0.6, seed: p[0] });
  arch(-6.5, 0, 70.4, -0.75, false); arch(-50, 6, 29.5, 0, true); arch(-26, 21, -13.6, -0.35, true); arch(8, 25, -34.6, 0.1, false); arch(50, 45, 16, 0.2, true); for (const [x, y, z, h] of [[8, 0, 84, 3], [10, 0, 76, 1.6], [-17, 3, 59, 3.4], [-58, 6, 19, 2.6], [-20.4, 21, -20, 3.2], [1, 25, -51.5, 2.2], [37, 39, -20, 3], [44, 45, 30, 2.4]]) pillar(x, y, z, h);
  // arena: polished disc with an orrery engraved in light
  { const [x, y, z, r] = I.top; drum('slab', x, y, z, r, 3, { seg: 48, vary: 0 }); put('silver', new THREE.TorusGeometry(r, 0.22, 8, 72).rotateX(Math.PI / 2), x, y - 0.25, z); put('belly', rock(1, 4, 0.4, 5, 0.6), x, y - 9, z, { s: [r * 0.95, 11, r * 0.95] }); for (const k of [3.2, 6.6, 10.4, 14.6]) put('glyph', new THREE.RingGeometry(k, k + 0.12, 80).rotateX(-Math.PI / 2), x, y + 0.03, z, { vary: 0 }); for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; put('glyph', new THREE.PlaneGeometry(0.1, 4).rotateX(-Math.PI / 2), x + Math.sin(a) * 12.5, y + 0.03, z + Math.cos(a) * 12.5, { ry: a }); put('star', new THREE.CircleGeometry(i % 3 ? 0.18 : 0.42, 20).rotateX(-Math.PI / 2), x + Math.sin(a * 2.7) * [3.26, 6.66, 10.46][i % 3], y + 0.04, z + Math.cos(a * 2.7) * [3.26, 6.66, 10.46][i % 3]); if (Math.abs(Math.atan2(Math.sin(a - Y0), Math.cos(a - Y0))) > 0.4) { crystals(x + Math.sin(a) * 16.2, y, z + Math.cos(a) * 16.2, i % 2 ? 1.1 : 2.3, 4); } } }
  // far away: more broken land
  for (let i = 0; i < 46; i++) { const a = R() * 6.283, d = rr(95, 190), s = rr(3, 13), y = rr(-35, 80), x = Math.sin(a) * d, z = Math.cos(a) * d; put('belly', rock(1, 2, 0.5, i), x, y, z, { s: [s, s * rr(0.5, 1.1), s] }); if (i % 2) crystals(x, y + s * 0.4, z, s * 0.5, 4, false); }
  // the broken stones behind the fifth island: small, uneven, and only the quest goes there
  const questRoute = [{ pos: V(4, 25.4, -61), move: 'walk' }], far = [-21, 31.8, -63, 2.4]; for (let i = 1; i <= 5; i++) { const x = lerp(1.6, -18.2, (i - 0.35) / 5.2), y = lerp(25.4, 31.8, i / 6), z = -62 - 2.4 * Math.sin(i * 1.5), r = i % 2 ? 0.95 : 1.1; drum('slab', x, y, z, r, 0.6, { seg: 7, ry: i }); put('belly', rock(1, 2, 0.5, i, 0.55), x, y - 1.1, z, { s: [r * 0.85, 1.2, r * 0.85] }); put('glyph', new THREE.TorusGeometry(r * 0.96, 0.045, 5, 20).rotateX(Math.PI / 2), x, y - 0.03, z, { vary: 0 }); questRoute.push({ pos: V(x, y, z), move: 'jump' }); }
  island(far, { deco: 0, seed: 77 }); questRoute.push({ pos: V(-20.2, 31.8, -63), move: 'jump' });
  K.finish(['glyph', 'star', 'grass']);

  /* ---- sky pieces ---- */
  const sea = K.sheet(new THREE.CircleGeometry(420, 64).rotateX(-Math.PI / 2).translate(0, FLOOR + 32, 0), 'vec2 p=(vU-.5)*22.; float r=length(p); float a=fb(p*.8+vec2(uT*.02,0.)+fb(p*.5-uT*.015)*2.2), b=fb(p*2.+a*2.-uT*.03); float st=step(.985,h(floor(p*26.)))*h(floor(p*26.)+7.); vec3 c=mix(vec3(.02,.01,.07),uCol,smoothstep(.35,.85,a))+vec3(.1,.3,.6)*smoothstep(.55,.9,b)*.5+st*vec3(.8,.9,1.2)*(1.-a); gl_FragColor=vec4(c*.75,smoothstep(11.,6.,r));', '#4a1c96');
  const eye = K.sheet(new THREE.PlaneGeometry(190, 190), 'vec2 p=vU*2.-1.; float r=length(p), a=atan(p.y,p.x); float rays=fb(vec2(a*3.,r*3.-uT*.08))*.6+fb(vec2(a*9.,r*5.-uT*.12))*.4; float ring=exp(-abs(r-.43)*34.)*2.2, cor=smoothstep(1.,.42,r)*pow(rays,1.6)*1.6*step(.42,r); vec3 c=uCol*(ring+cor)+vec3(.7,.6,1.)*exp(-abs(r-.425)*90.)*1.6; float disc=smoothstep(.43,.42,r); gl_FragColor=vec4(c,max(disc,clamp(ring+cor,0.,1.)));', '#6a3cff', { fog: false }); const eyeMesh = group.children[group.children.length - 1]; eyeMesh.position.set(-120, 150, -230); eyeMesh.lookAt(0, 30, 0); eyeMesh.renderOrder = 1;
  const horror = createHorror(); group.add(horror.mesh); K.disposables.push(horror); const worms = createWorms(), ear = V(0, 0, 0), dir = V(0, 0, 0); group.add(worms.group); K.disposables.push(worms);
  const drift = []; for (let i = 0; i < 26; i++) { const a = R() * 6.283, m = new THREE.Mesh(new THREE.OctahedronGeometry(rr(0.2, 0.7)), mats.crystalF ||= new THREE.MeshStandardMaterial({ color: '#7a5cff', emissive: '#3a18a8', roughness: 0.1 })); m.scale.y = 2.2; m.position.set(Math.sin(a) * rr(20, 26), 58 + rr(-4, 9), Math.cos(a) * rr(20, 26)); m.userData.y = m.position.y; drift.push(m); group.add(m); }
  K.disposables.push(mats.crystalF);
  const lights = [[-22, 6, 52, '#5a8cff'], [-50, 9.5, 18, '#9a5cff'], [10, 28.5, -42, '#5ab4ff'], [44, 42.5, -14, '#9a5cff']].map(([x, y, z, c]) => { const l = new THREE.PointLight(c, 45, 18, 1.8); l.position.set(x, y, z); group.add(l); return l; });

  const heightAt = () => FLOOR, S = K.spawn(heightAt), C = (x, y, z, r = 3.2) => ({ pos: V(x, y, z), radius: r }), P = ([x, y, z]) => ({ pos: V(x, y, z) });
  return {
    name: 'Shattered Firmament', subtitle: 'What was left when the sky came down', summit: 'the throne of the Hollow Star', group, heightAt, colliders, climbs: K.climbs, path: K.path, questRoute, music: 'abyss', fatality: true,
    spawn: { pos: V(0, 0, 85), yaw: Math.PI }, bounds: { minX: -108, maxX: 108, minZ: -108, maxZ: 108 }, killY: -16, hazards: [],
    spawns: [S('voidling', -2, 0, 72, 15, 2), S('voidling', 5, 0, 74, 15, 2), S('stalker', -22, 3, 50, 15, 3), S('stalker', -26, 3, 54, 15, 3), S('voidling', -18, 3, 48, 15, 2), S('riftknight', -53, 6, 24, 15, 3), S('voidling', -47, 6, 21, 16, 2), S('voidling', -56, 6, 22, 16, 2),
      S('stalker', -30, 21, -20, 16, 3), S('riftknight', -27, 21, -27, 16, 3), S('voidling', -35, 21, -24, 16, 2), S('riftknight', 8, 25, -46, 16, 3), S('voidling', 4, 25, -42, 16, 2), S('voidling', 12, 25, -48, 16, 2), S('stalker', 44, 39, -14, 17, 3), S('stalker', 47, 39, -18, 17, 3), S('voidling', 41, 39, -13, 17, 2), S('riftknight', 50, 45, 25, 17, 2.5), S('voidling', 47, 45, 22, 17, 2), S('voidling', 53, 45, 21, 17, 2)],
    boss: { type: 'nyxar', level: 19, pos: V(-DIR.x * 9, 58, -DIR.z * 9), trigger: { center: V(0, 58, 0), radius: 13 }, arena: { center: V(0, 58, 0), radius: 14.5 } },
    checkpoints: [C(-50, 6, 21), C(-26, 21, -17), C(13.5, 25, -44), C(L[0], L[1], L[2], 3)],
    chests: chests.map(([x, y, z, yaw, tier]) => ({ pos: V(x, y, z), yaw, tier })), potions: potions.map(P),
    merchant: { pos: V(12.5, 25, -38), yaw: -2.6 }, loot: islets.map(([x, y, z]) => V(x, y, z)),
    env: {
      sky: { top: '#070318', horizon: '#2c1150', bottom: '#080216', sunColor: '#cdb8ff', sunSize: 0.6, clouds: 0.12, cloudColor: '#5a3aa8', stars: 1, aurora: 0.4 }, sunDir: V(-0.42, 0.6, -0.55).normalize(), sunColor: '#c4b4ff', sunIntensity: 3.5, hemiSky: '#8a78e8', hemiGround: '#3a2a80', hemiIntensity: 1.7, envIntensity: 1.1,
      fogColor: '#1c0c42', fogDensity: 0.0045, heightFog: { y: -34, density: 0.02 }, exposure: 1.25, bloom: { strength: 0.6, radius: 0.7, threshold: 0.95 }, grade: { tint: '#f2eeff', saturation: 1.0, contrast: 1.1, vignette: 0.46 }, ambient: 'stardust',
    },
    update(dt, time, who) {
      if (horror.update(time)) { dir.copy(horror.mesh.position).sub(who).normalize(); G.audio?.play('horror_call', { pos: ear.copy(who).addScaledVector(dir, 30) }); G.vfx.shake?.(0.16, 3.5); } // it has noticed someone
      const hole = worms.update(time); if (hole && hole.distanceTo(who) < 95) { G.audio?.play('worm_hole', { pos: ear.copy(hole) }); G.audio?.play('worm_call', { pos: ear }); if (hole.distanceTo(who) < 45) G.vfx.shake?.(0.12, 1.4); }
      sea.uT.value = eye.uT.value = time; const p = 0.8 + 0.2 * Math.sin(time * 1.2); mats.glyph.color.setRGB(1.1 * p, 0.55 * p, 2.6 * p); drift.forEach((m, i) => { m.rotation.y = time * (0.3 + (i % 5) * 0.1); m.position.y = m.userData.y + Math.sin(time * 0.5 + i) * 0.5; }); lights.forEach((l, i) => { l.intensity = 45 * (0.85 + 0.15 * Math.sin(time * 0.9 + i * 2)); }); },
    dispose: K.dispose,
  };
}
