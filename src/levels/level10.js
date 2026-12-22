// Level 10 - Worldcrown. No road and no servants: one black crown of rock in a burning sea, and the last fight.
import * as THREE from 'three';
import { noise2 } from '../util.js';
import { createKit, glowMat, V } from './kit.js';

const R0 = 27, FLOOR = -14;

export function createLevel(G) {
  const K = createKit(G, 1010), { put, bb, block, drum, stairs, rock, walk, rr, R, mats, group, colliders } = K, tex = G.tex;
  const tri = (n, o) => tex.triplanar(n, { vertexColors: true, ...o });
  Object.assign(mats, { ob: tri('cliff', { scale: 0.09, color: 0x4a4048 }), slab: tri('stonebrick', { scale: 0.13, color: 0x6a5c60 }), bone: tri('plaster', { scale: 0.4, color: 0xc8b89c }), iron: tri('gold', { scale: 0.4, color: 0x7a5a48 }), vein: glowMat(3.0, 0.7, 0.12), deep: glowMat(0.2, 1.7, 1.5) });
  const cyl = (a, b, h, n = 12) => new THREE.CylinderGeometry(a, b, h, n), solid = (x, y, z, r, h) => colliders.push(G.physics.makeCyl(x, y + h / 2, z, r, h / 2)), at = (a, r) => [Math.sin(a) * r, Math.cos(a) * r], fires = [];
  function brazier(x, y, z, s = 1) { put('iron', cyl(0.7, 0.3, 0.7, 8), x, y + 1.5 * s, z, { s }); for (let i = 0; i < 3; i++) { const a = i * 2.094; put('iron', cyl(0.05, 0.08, 1.7, 6), x + Math.sin(a) * 0.4 * s, y + 0.75 * s, z + Math.cos(a) * 0.4 * s, { s, rx: -Math.cos(a) * 0.25, rz: Math.sin(a) * 0.25 }); } put('vein', new THREE.SphereGeometry(0.55, 10, 6), x, y + 1.8 * s, z, { s: [s, 0.35 * s, s] }); solid(x, y, z, 0.6 * s, 2 * s); fires.push([x, y + 1.7 * s, z, 1.3 * s]); }
  /** curved spike that leans over the arena: a claw of the crown */
  function claw(a, r, h, w) { for (let i = 0; i < 17; i++) { const t = i / 16, [x, z] = at(a, r - 7 * t * t * (h / 26)), k = w * (1 - t * 0.9); put('ob', rock(1, 1, 0.3, i + a * 9), x, -4 + h * t, z, { s: [k, h / 16, k], ry: a + i, vary: 0.12 }); if (i % 2 && i < 13) { const [gx, gz] = at(a + rr(-0.02, 0.02), r - 7 * t * t * (h / 26) - k * 0.86); put('vein', bb(0.16, h / 9, 0.3, 0.05), gx, -4 + h * t, gz, { ry: a, rz: rr(-0.3, 0.3) }); } } }
  /** ribs of something that lost here */
  function ribs(x, y, z, ry, s) { const c = Math.cos(ry), n = Math.sin(ry); for (let i = 0; i < 7; i++) { const d = i * 1.5 * s, k = s * (1 - Math.abs(i - 2.5) * 0.12); put('bone', rock(0.5, 1, 0.3, i), x + n * d, y + 0.35 * s, z + c * d, { s }); for (const q of [-1, 1]) put('bone', new THREE.TorusGeometry(1.7, 0.13, 6, 12, 2.1).rotateZ(0.35), x + n * d + q * c * 0.05, y + 0.2 * s, z + c * d - q * n * 0.05, { s: k, ry: ry + (q < 0 ? Math.PI : 0), rz: 0 }); } }

  /* ---- the last camp and the causeway ---- */
  drum('ob', 0, -4, 74, 11, 14, { seg: 12, taper: 0.9 }); drum('slab', 0, -3.9, 74, 9, 0.4, { seg: 30, vary: 0.03 }); K.rim('ob', 0, -4, 74, 10.2, 1.2, [[Math.PI, 0.36]], { ruin: true }); brazier(-4.5, -3.9, 66.8); brazier(4.5, -3.9, 66.8); ribs(-7.4, -4, 71, 0.2, 0.75);
  for (let i = 0; i < 5; i++) { const [x, z] = at(Math.PI + (i - 2) * 0.32 + Math.PI, 8.2); put('iron', cyl(0.05, 0.05, 2.2, 6), x, -2.9, 74 + z, { rx: rr(-0.25, 0.25), rz: rr(-0.25, 0.25) }); put('iron', bb(0.7, 0.09, 0.14), x, -2.3, 74 + z, { ry: rr(0, 3) }); } // swords of those who came before
  block('slab', 0, -4, 50, 3.6, 3, 15, { vary: 0.04 }); for (let i = 0; i < 5; i++) for (const s of [-1, 1]) { const z = 62 - i * 6; put('ob', rock(1, 1, 0.4, i * s), s * 4.1, -5.2, z, { s: [1.3, 1.6, 2.6] }); if (i % 2) { put('ob', cyl(0.4, 0.7, 5, 5), s * 4, -2, z, { rz: s * -0.1 }); put('vein', bb(0.1, 2.6, 0.1), s * 3.52, -1.8, z); solid(s * 4, -4, z, 0.6, 5); } } for (let i = 0; i < 4; i++) drum('ob', rr(-0.5, 0.5), -6.6, 40 + i * 8, 3, 12, { seg: 8, taper: 1.25 });
  stairs('slab', 0, -4, 35.6, Math.PI, 7, 4, 8.8);
  /* ---- the crown ---- */
  drum('ob', 0, -0.2, 0, R0 + 1.2, 18, { seg: 26, taper: 1.08, vary: 0.03 }); drum('slab', 0, 0, 0, R0, 0.6, { seg: 60, vary: 0.02 }); K.rim('ob', 0, 0, 0, R0 - 0.2, 1.3, [[0, 0.17]], { ruin: true });
  for (let i = 0; i < 11; i++) { const a = (i + 1) * Math.PI / 6; claw(a, R0 + 5, i === 5 ? 34 : 22 + (i % 2) * 6, 2.9); } for (const a of [0.24, -0.24]) { const [x, z] = at(a, R0 - 1.4); brazier(x, 0, z, 1.25); }
  for (const r of [5, 12.4, 21.6]) put('vein', new THREE.RingGeometry(r, r + 0.16, 90).rotateX(-Math.PI / 2), 0, 0.04, 0); put('deep', new THREE.RingGeometry(4.3, 4.44, 60).rotateX(-Math.PI / 2), 0, 0.04, 0);
  for (let i = 0; i < 22; i++) { let a = R() * 6.283, r = rr(5, 9); for (let k = 0; k < 9 && r < 25; k++) { const [x, z] = at(a, r), l = rr(1.2, 2.3), w = 0.1 * (1 - k * 0.07), y = a + rr(-0.6, 0.6); put('vein', new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2), x + Math.sin(y) * l / 2, 0.035, z + Math.cos(y) * l / 2, { ry: y }); const nx = x + Math.sin(y) * l, nz = z + Math.cos(y) * l; a = Math.atan2(nx, nz); r = Math.hypot(nx, nz); } }
  for (let k = 0; k < 5; k++) for (let i = 0; i < 12; i++) { const t = i / 11, a = Math.PI + (k - 2) * 0.5 + Math.sin(t * 5 + k) * 0.13, [x, z] = at(a, 5 + t * 14.5); put('deep', new THREE.CircleGeometry(0.34 - t * 0.16, 6).rotateX(-Math.PI / 2), x, 0.045, z); } // five necks drawn in the floor, older than the dragon
  /* ---- the burning sea ---- */
  for (let i = 0; i < 70; i++) { const a = R() * 6.283, d = rr(48, 190); if (Math.abs(Math.sin(a) * d) < 14 && Math.cos(a) > 0 && d < 100) continue; const [x, z] = at(a, d), h = rr(5, 16) * (d > 110 ? 2.6 : 1), w = rr(3, 8) * (d > 110 ? 1.8 : 1); put('ob', rock(1, 2, 0.45, i), x, FLOOR + h * 0.25, z, { s: [w, h, w], rz: rr(-0.2, 0.2) }); if (i % 3 === 0) put('vein', bb(0.3, h * 0.9, 0.3, 0.1), x - Math.sin(a) * w * 0.9, FLOOR + h * 0.5, z - Math.cos(a) * w * 0.9); }
  const sea = K.sheet(new THREE.CircleGeometry(420, 72).rotateX(-Math.PI / 2).translate(0, FLOOR + 2, 0), 'vec2 p=(vU-.5)*110.; float a=fb(p*.5+vec2(uT*.03,uT*.02)+fb(p*.35-uT*.02)*1.8), c=fb(p*1.4+a*2.+uT*.04); float k=smoothstep(.5,.58,a)*smoothstep(.75,.4,c); vec3 col=mix(vec3(.018,.012,.018),uCol,k)+vec3(1.,.75,.3)*pow(k,3.)*.7; gl_FragColor=vec4(col,1.);', '#d8420c');
  const storm = K.sheet(new THREE.PlaneGeometry(520, 260), 'vec2 p=vU*2.-1.; float r=length(p*vec2(1.,1.15)), a=atan(p.y,p.x); float s=fb(vec2(cos(a+r*3.-uT*.05),sin(a+r*3.-uT*.05))*2.2+vec2(0.,r*4.-uT*.1)); float eye=smoothstep(.16,.24,r)*smoothstep(1.,.3,r); vec3 c=uCol*pow(s,1.5)*2.2*eye+vec3(1.,.8,.5)*exp(-abs(r-.2)*26.)*.7; float fl=step(.93,h(vec2(floor(uT*3.),3.)))*smoothstep(.55,.75,s)*.8; gl_FragColor=vec4(c+fl*vec3(.7,.75,1.)*eye,clamp(eye*(.25+s),0.,1.));', '#b8301a', { fog: false }); const eye = group.children[group.children.length - 1]; eye.position.set(0, 105, -260); eye.lookAt(0, 20, 0); eye.renderOrder = 1;
  const uFire = K.flames(fires, '#ffc46a', '#d03a08'); K.finish(['vein', 'deep']);
  const lights = [[0, 0.5, 64, '#ff7a30'], [6.2, 4, 25, '#ff7a30'], [0, 9, -22, '#ff5a28']].map(([x, y, z, c]) => { const l = new THREE.PointLight(c, 60, 26, 1.6); l.position.set(x, y, z); group.add(l); return l; });

  walk([0, -3.9, 74], [0, -4, 60], [0, -4, 37.5], [0, 0, 23]);
  const heightAt = () => FLOOR - 6;
  return {
    name: 'Worldcrown', subtitle: 'There is nothing above this', summit: 'the crown of the world', group, heightAt, colliders, climbs: K.climbs, path: K.path, music: 'ember',
    spawn: { pos: V(0, -3.9, 78), yaw: Math.PI }, bounds: { minX: -60, maxX: 60, minZ: -60, maxZ: 90 }, killY: -11, hazards: [], spawns: [],
    boss: { type: 'dragon', level: 34, pos: V(0, 0, -13), trigger: { center: V(0, 0, 0), radius: 21 }, arena: { center: V(0, 0, 0), radius: 24 } },
    checkpoints: [{ pos: V(0, -4, 42), radius: 3.6 }], chests: [{ pos: V(-3.4, -3.9, 81), yaw: Math.PI, tier: 'epic' }], potions: [{ pos: V(6.5, -3.9, 74) }, { pos: V(-6, -3.9, 78) }, { pos: V(1.8, -4, 46) }],
    merchant: { pos: V(4.6, -3.9, 79.6), yaw: Math.PI + 0.5 }, loot: [],
    env: {
      sky: { top: '#0a0508', horizon: '#6a1c14', bottom: '#1a0806', sunColor: '#ffb070', sunSize: 0.8, clouds: 0.75, cloudColor: '#5a1c18', stars: 0.15, aurora: 0 }, sunDir: V(0.35, 0.6, 0.5).normalize(), sunColor: '#ffb890', sunIntensity: 5.2, hemiSky: '#c08a90', hemiGround: '#b04a24', hemiIntensity: 2.6, envIntensity: 1.2,
      fogColor: '#3c100e', fogDensity: 0.0052, heightFog: { y: -9, density: 0.014 }, exposure: 1.3, bloom: { strength: 0.55, radius: 0.7, threshold: 0.95 }, grade: { tint: '#fff0ea', saturation: 1.1, contrast: 1.1, vignette: 0.38 }, ambient: 'embers',
    },
    update(dt, time) { sea.uT.value = storm.uT.value = uFire.uT.value = time; const p = 0.75 + 0.25 * Math.sin(time * 1.7) + 0.06 * noise2(time * 5, 1); mats.vein.color.setRGB(3.0 * p, 0.7 * p, 0.12 * p); lights.forEach((l, i) => { l.intensity = 60 * (0.88 + 0.12 * Math.sin(time * 9 + i * 3) * Math.sin(time * 3.7)); }); },
    dispose: K.dispose,
  };
}
