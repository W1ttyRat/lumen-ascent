// Quests inside a level: a stranger keeps the way up sealed until a task is done. Every level asks for something else.
// The stranger waits where the hero arrives, says what to look for, and then goes ahead to the sealed wall.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { dampAngle } from './util.js';

const HUES = [['red', '#ff4a3a'], ['gold', '#ffc23a'], ['green', '#5aff7a'], ['blue', '#4aa8ff']];
/**
 * One quest per level index. climb: the wall that stays sealed, giver: where the stranger waits at that wall [x, y, z], spots: [x, y, z] (y null = on the terrain).
 * kind: collect (walk into the spots), relay (carry a flame to each spot before it dies), hunt (kill the marked enemies), order (touch the
 * stones in the order you were told), nests (clear them), rite (hold a circle), chase (the thing flees from spot to spot).
 * A level may bring its own questRoute: the jumps to a spot off the main path, checked by tools/checklevel.mjs.
 */
export const QUESTS = [
  { kind: 'collect', climb: 0, giver: [7.6, 8, -1.5], name: 'Old Hermit', robe: '#4a5a34', color: '#b8ff9a', item: 'petal', things: 'moonpetals', spots: [[-9, null, -64], [19, null, -46], [-13, null, -36], [22, null, -14]],
    ask: 'The roots have closed the wall on the way up, and they only listen to flowers. Four moonpetals bloom in this hollow. Pick them as you go. I will wait by the wall.', end: 'Ah, they still smell of moonlight. Up you go, and mind the king. He was a kinder man once.' },
  { kind: 'relay', climb: 0, giver: [41.5, 8, 47.5], name: 'Snowblind Warden', robe: '#5a6f8a', color: '#ffa23a', things: 'braziers', source: [24, null, 57.5], time: 15, spots: [[-10, null, 70], [46, null, 63], [57, null, 47]],
    ask: 'The first wall is ice to the core. There is a fire pit on the way there. Take a flame from it and light my three braziers. The wind kills it in fifteen breaths, so run.', end: 'I can feel my hands again. Look, the ice is letting go.' },
  { kind: 'hunt', climb: 1, giver: [-6, 22, -47], name: 'Chained Smith', robe: '#5a2c1c', color: '#ff5a2a', things: 'key bearers', prey: [2, 7, 8],
    ask: 'I forged the lock on the second wall, and they broke the key in three. Three of the Warlord\u2019s brutes carry the pieces. They wear a red light, and they are not small.', end: 'Still warm. Hold the pieces together, so. There. The lock knows its maker.' },
  { kind: 'order', climb: 0, giver: [47.5, 9, -17], name: 'Keeper of Hours', robe: '#7a6434', color: '#ffd27a', things: 'stones', spots: [[-17, 9, 16.5], [20, 9, 18], [49, 9, 2], [7, null, 48]],
    ask: 'The wall ahead opens to four stones, touched in one order. The dead wake if you get it wrong.', end: 'Every hour in its place. Go on, before the sand counts again.' },
  { kind: 'collect', climb: 1, giver: [14.5, 25, -40.5], name: 'The Last Astronomer', robe: '#2c2450', color: '#c8a0ff', item: 'shard', things: 'the star shard', spots: [[-21, 31.8, -63]],
    ask: 'The second gate runs on starlight and I have none left. A shard drifts at the end of the broken stones, behind the island where the gate stands. Do not look down. Down looks back.', end: 'It is beating. Do you hear that? No matter. The way is lit.' },
  { kind: 'nests', climb: 1, giver: [30.6, 19, -35.5], name: 'The Unspun', robe: '#6a6a64', color: '#ffb04a', things: 'nests', count: 8,
    ask: 'The silk on the second wall is alive, and it feeds on the brood. Burst eight nests, anywhere in the abyss, and it will starve.', end: 'It is going slack. She will have felt that. She is awake now.' },
  { kind: 'collect', climb: 0, giver: [30.2, 22.8, -41.5], name: 'Shrine Keeper', robe: '#8a2a1c', color: '#7fd0ff', item: 'mask', things: 'the fox mask', spots: [[-26.95, 43.6, -35]],
    ask: 'No mask, no audience. The foxes stole mine and hung it from the top of the pagoda, where I am far too old to climb. Look for the beams on its front side. I will be at the wall.', end: 'Not a scratch on it. She will let you pass now. She will not let you leave, but that was never my part.' },
  { kind: 'rite', climb: 0, giver: [-42, 22, -35], name: 'Petrified Sage', robe: '#8a8f94', stone: true, color: '#8affd0', things: 'the rite', radius: 5.2, time: 32, foes: ['viper', 'gorgon'],
    ask: 'This is only my echo. I am stone, up by the sealed wall. Come and stand in my circle until the light has thawed me. The garden will hate it. Do not let them drive you out.', end: 'Two hundred years, and the first thing I see is you. Fine. The wall is open. Do not look her in the eyes.' },
  { kind: 'chase', climb: 0, giver: [-3.5, 16, -31.5], name: 'Drowned Librarian', robe: '#2a4a5a', color: '#ffe6a0', item: 'page', things: 'the runaway page', spots: [[-3, 16, -24], [14, 16, -29], [36, 12, -6], [23, 15, -18]],
    ask: 'A page has torn itself out, and the way up is written on it. It flutters about below the first wall. It will tire if you keep after it. I will wait there.', end: 'Hold still, you. Page four hundred and six, how to open a wall. There we are.' },
];

const cyl = (a, b, h, n = 12) => new THREE.CylinderGeometry(a, b, h, n), ball = (r) => new THREE.SphereGeometry(r, 14, 10);
function paint(g, hex, x = 0, y = 0, z = 0) { g = (g.index ? g.toNonIndexed() : g).translate(x, y, z); g.deleteAttribute('uv'); const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
/** the hooded stranger; returns [cloth, light] */
function stranger(robe, glow) {
  const lathe = new THREE.LatheGeometry([[0.44, 0], [0.38, 0.3], [0.3, 0.8], [0.25, 1.08], [0.3, 1.32], [0.24, 1.46], [0.08, 1.54]].map((q) => new THREE.Vector2(...q)), 40), p = lathe.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getX(i), p.getZ(i)), k = 1 + 0.12 * Math.sin(a * 8) * Math.max(0, 1 - p.getY(i) / 1.1); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } lathe.computeVertexNormals();
  const dark = new THREE.Color(robe).multiplyScalar(0.55), body = [paint(lathe, robe), paint(cyl(0.29, 0.29, 0.07, 20), '#a8823a', 0, 1.08), paint(new THREE.SphereGeometry(0.21, 22, 16, 0.55, Math.PI * 2 - 1.1).rotateY(Math.PI / 2).scale(1, 1.2, 1.12), robe, 0, 1.68, -0.02), paint(cyl(0.01, 0.15, 0.36).rotateX(-1.1), robe, 0, 1.83, -0.2), paint(ball(0.15), '#0a0a0e', 0, 1.67, 0.01), paint(new THREE.ConeGeometry(0.09, 0.42, 9).rotateX(Math.PI), '#c8c4bc', 0, 1.4, 0.15), paint(new THREE.TorusGeometry(0.27, 0.06, 8, 24).rotateX(1.45).scale(1, 0.8, 1), dark, 0, 1.45)];
  for (const s of [-1, 1]) body.push(paint(cyl(0.07, 0.13, 0.46).rotateX(0.85).rotateZ(s * 0.3), robe, s * 0.31, 1.2, 0.14), paint(ball(0.052), '#b8967a', s * 0.26, 1.05, 0.34)); body.push(paint(cyl(0.022, 0.03, 2.1, 8), '#4a3420', 0.3, 1.05, 0.38)); for (let i = 0; i < 3; i++) body.push(paint(cyl(0.008, 0.02, 0.3, 6).rotateX(-0.35).translate(0, 0.1, 0.08).rotateY(i * 2.1), '#4a3420', 0.3, 2.08, 0.38));
  return [mergeGeometries(body), mergeGeometries([...[-0.05, 0.05].map((x) => paint(ball(0.016), glow, x, 1.7, 0.15)), paint(new THREE.OctahedronGeometry(0.085, 0).scale(1, 1.5, 1), glow, 0.3, 2.27, 0.38)])];
}
/** the thing that was asked for */
function thing(kind, hex) {
  const white = '#fff6e8'; if (kind === 'petal') return mergeGeometries([...Array.from({ length: 6 }, (_, i) => paint(ball(0.16).scale(0.5, 0.16, 1).translate(0, 0, 0.16).rotateX(-0.5).rotateY(i * 1.047), white)), paint(ball(0.06), '#ffd23a', 0, 0.03), paint(cyl(0.012, 0.016, 0.5, 6), '#3a7a3a', 0, -0.27)]);
  if (kind === 'mask') return mergeGeometries([paint(ball(0.24).scale(1, 1.15, 0.5), white), paint(new THREE.ConeGeometry(0.1, 0.26, 8).rotateX(1.5), white, 0, -0.08, 0.18), ...[-1, 1].flatMap((s) => [paint(new THREE.ConeGeometry(0.09, 0.28, 4), '#d8301c', s * 0.16, 0.32), paint(ball(0.04).scale(1.5, 0.5, 0.6), '#d8301c', s * 0.1, 0.04, 0.12)])]);
  if (kind === 'page') return mergeGeometries([-1, 1].map((s) => { const g = new THREE.PlaneGeometry(0.34, 0.5, 6, 1).toNonIndexed(), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, 0.06 * Math.cos(p.getX(i) * 9) + 0.004 * s); g.computeVertexNormals(); return paint(g, white); }));
  return mergeGeometries([0, 1, 2].map((i) => paint(new THREE.OctahedronGeometry(0.2 - i * 0.05, 0).scale(1, 2.1, 1).rotateZ(i * 0.7), hex, i * 0.12, -i * 0.1)));
}

export function createQuest(G) {
  const v = new THREE.Vector3(), group = new THREE.Group(); G.scene.add(group);
  let q = null; const own = [], keep = (o) => { own.push(o); return o; };
  const mesh = (g, m, parent = group) => { keep(g); keep(m); const o = new THREE.Mesh(g, m); parent.add(o); return o; }, cloth = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }), bright = (k = 2) => new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(k, k, k), side: THREE.DoubleSide });
  const sheet = (g, hex, frag) => mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uK: { value: 1 }, uCol: { value: new THREE.Color(hex) } }, vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `uniform float uT,uK; uniform vec3 uCol; varying vec2 vU; void main(){ ${frag} }` }));
  const beam = (pos, hex) => { const m = sheet(cyl(0.1, 0.22, 16, 16).translate(0, 8, 0), hex, 'float a=pow(1.-vU.y,1.6)*(.75+.25*sin(vU.y*40.-uT*4.)); gl_FragColor=vec4(uCol,a*.3*uK);'); m.position.copy(pos); return m; };
  const say = (text) => G.ui.speak(q.name, text), sound = (n, pos) => G.audio.play(n, pos ? { pos } : undefined), near = (pos, r) => v.subVectors(pos, G.player.pos).length() < r;
  const place = ([x, y, z]) => { const top = y ?? G.level.heightAt(x, z); return new THREE.Vector3(x, G.physics.groundAt(x, z, top + 0.9, 0.2).y, z); };

  function clear() { group.clear(); for (const o of own) o.dispose(); own.length = 0; q = null; }
  /** the level is thrown away after use, so its sealed wall need not be put back */
  function load(level) {
    clear(); const d = QUESTS[G.levelIndex]; if (!d) return;
    q = { ...d, state: 'new', told: false, open: false, n: 0, t: 0, fade: 1, marks: [], pos: place(d.giver), climbs: level.climbs, wall: level.climbs.splice(d.climb, 1)[0] };
    const c = q.wall, yaw = Math.atan2(c.normal.x, c.normal.z); q.gate = sheet(new THREE.PlaneGeometry(c.width + 1.4, c.height + 1.2, 1, 1), d.color, `vec2 p=vU*vec2(${(c.width + 1.4).toFixed(1)},${(c.height + 1.2).toFixed(1)}); float w=0.; for(int i=0;i<4;i++){ float f=float(i); vec2 r=p*(.8+f*.35)+vec2(sin(p.y*1.1+uT*.3+f*2.),cos(p.x*1.3-uT*.25+f))*.5; vec2 g=abs(fract(r)-.5); w+=smoothstep(.085,.0,min(g.x,g.y))*(.55-.1*f); } vec2 e=min(vU,1.-vU)*vec2(5.,8.); float edge=clamp(min(e.x,e.y),0.,1.); gl_FragColor=vec4(uCol*(w*1.5+.18),edge*uK*(.55+.15*sin(uT*1.6)));`);
    q.gate.position.set(c.center.x + c.normal.x * 0.45, c.center.y + c.height / 2, c.center.z + c.normal.z * 0.45); q.gate.rotation.y = yaw;
    const [g, l] = stranger(d.robe, d.color), man = new THREE.Group(); group.add(man); q.man = man; q.yaw = yaw; q.cloth = mesh(g, d.stone ? new THREE.MeshStandardMaterial({ color: 0x8c9196, roughness: 0.9 }) : cloth(), man); q.cloth.castShadow = true; mesh(l, bright(), man); q.lamp = beam(q.pos, d.color); q.lamp.scale.set(0.6, 0.5, 0.6);
    q.block = G.physics.addCollider(G.physics.makeCyl(q.pos.x, q.pos.y + 0.9, q.pos.z, 0.45, 0.9, { noCamera: true })); q.block.disabled = true; greet(level);
    const mark = (pos, hex = d.color, o = {}) => { const m = { pos, done: false, beam: beam(pos, hex), ...o }; q.marks.push(m); return m; };
    if (d.kind === 'collect' || d.kind === 'chase') for (const s of d.kind === 'chase' ? [d.spots[0]] : d.spots) { const m = mark(place(s)); m.object = mesh(thing(d.item, d.color), bright(1.15)); m.object.position.copy(m.pos).y += 1; }
    if (d.kind === 'relay') { for (const s of d.spots) { const m = mark(place(s)); m.object = brazier(m.pos, 0.8); m.fire = fire(m.pos, 1.5, 0.95); m.fire.visible = false; } q.src = place(d.source); brazier(q.src, 1.3); fire(q.src, 2.4, 1.4); q.srcBeam = beam(q.src, '#ff6a1a'); q.torch = fire(new THREE.Vector3(), 0.9, 0); q.torch.visible = false; q.hold = 0; }
    if (d.kind === 'order') { d.spots.forEach((s, i) => { const m = mark(place(s), HUES[i][1], { hue: i }), o = new THREE.Group(); o.position.copy(m.pos); group.add(o); mesh(paint(cyl(0.28, 0.42, 2.2, 4), '#a8987a', 0, 1.1), cloth(), o).castShadow = true; m.object = mesh(paint(new THREE.OctahedronGeometry(0.3).scale(1, 1.4, 1), HUES[i][1], 0, 2.7), bright(0.5), o); G.physics.addCollider(G.physics.makeCyl(m.pos.x, m.pos.y + 1.1, m.pos.z, 0.4, 1.1, { noCamera: true })); }); q.order = d.spots.map((_, i) => i); for (let i = q.order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [q.order[i], q.order[j]] = [q.order[j], q.order[i]]; } q.ask = `${d.ask} ${q.order.map((i, k) => (k ? HUES[i][0] : HUES[i][0][0].toUpperCase() + HUES[i][0].slice(1))).join(', then ')}.`; }
    if (d.kind === 'hunt') for (const i of d.prey) mark(new THREE.Vector3(...level.spawns[i].pos.toArray()), d.color, { spawn: i });
    if (d.kind === 'rite') { q.ring = sheet(new THREE.RingGeometry(d.radius - 0.9, d.radius, 72, 1).rotateX(-Math.PI / 2), d.color, 'float r=.5+.5*sin(uT*2.); gl_FragColor=vec4(uCol*(1.+r*.4),.75*uK);'); q.ring.position.copy(q.pos).y += 0.08; q.foe = []; }
    q.need = d.count || q.marks.length || 1; if (d.kind === 'chase') q.need = 1;
  }
  const brazier = (pos, s) => { const o = mesh(mergeGeometries([paint(cyl(0.42, 0.24, 0.3, 14), '#3a3a40', 0, 0.8), paint(cyl(0.08, 0.1, 0.7, 8), '#3a3a40', 0, 0.35), paint(cyl(0.3, 0.38, 0.1, 14), '#3a3a40', 0, 0.05)]), cloth()); o.position.copy(pos); o.scale.setScalar(s); return o; };
  const fire = (pos, s, y) => { const m = sheet(mergeGeometries([0, 1, 2].map((k) => new THREE.PlaneGeometry(s * 0.7, s).translate(0, s / 2, 0).rotateY(k * 1.047))), '#ff8a2a', 'float x=vU.x*2.-1., f=sin(vU.y*9.-uT*11.+x*3.)*.12+sin(vU.y*17.-uT*17.)*.06; float a=smoothstep(0.,.45,(1.-vU.y)*sqrt(clamp(vU.y*7.,0.,1.))*.95-abs(x+f*vU.y*2.)); gl_FragColor=vec4(mix(uCol,vec3(1.,.85,.5),a)*2.,a*uK);'); m.position.copy(pos).y += y; return m; };

  /** the stranger stands a few steps ahead of where the hero arrives, off to one side */
  function greet(level) {
    const { pos, yaw = 0 } = level.spawn, y = pos.y; let best = null;
    for (const [f, s] of [[4.2, 1.8], [4.2, -1.8], [3, 1.6], [3, -1.6], [5.5, 1.4], [5.5, -1.4], [2, 2.4], [2, -2.4], [0.5, 2.6], [0.5, -2.6]]) { const x = pos.x + Math.sin(yaw) * f + Math.cos(yaw) * s, z = pos.z + Math.cos(yaw) * f - Math.sin(yaw) * s, p = new THREE.Vector3(x, G.physics.groundAt(x, z, y + 1.2, 0.2).y, z); if (Math.abs(p.y - y) < 1.3 && !G.physics.blocked(x, z, p.y, 0.6)) { best = p; break; } }
    q.here = best; q.wait = 2.6; q.man.position.copy(best || q.pos); q.man.rotation.y = best ? Math.atan2(pos.x - best.x, pos.z - best.z) : q.yaw; if (!best) q.block.disabled = false;
  }
  /** the task, told at the start of the level */
  function tell() { q.told = true; if (q.state === 'new' && q.kind !== 'rite') q.state = 'on'; say(q.ask); sound('ui_open'); }
  /** out of sight he goes ahead and waits at the sealed wall */
  function leave() { G.vfx.burst('magic', v.copy(q.here).setY(q.here.y + 1), { color: q.color, count: 30 }); q.here = null; q.man.position.copy(q.pos); q.man.rotation.y = q.yaw; q.block.disabled = false; }
  const begun = () => q.told || q.state !== 'new' || q.n > 0;
  function count(m, text) { m.done = true; m.beam.visible = false; q.n++; G.vfx.burst('pickup', v.copy(m.pos).setY(m.pos.y + 1), { color: q.color }); sound('loot_rare', m.pos); if (q.n >= q.need) finish(); else G.ui.toast(text || `${q.n} of ${q.need} ${q.things}`, 'good'); }
  /** the task is done; the reward waits with the stranger, except when they stand in the middle of it */
  function finish() { q.state = 'back'; if (q.kind === 'rite') open(); else { sound('skill_learn'); G.ui.banner('Task done', `Return to the ${q.name.replace(/^The /, '')}`); } }
  function open() {
    q.open = true; q.state = 'done'; q.climbs.push(q.wall); say(q.end); sound('stone_crumble', q.gate.position); sound('checkpoint'); G.vfx.burst('explosion', q.gate.position, { color: q.color, scale: 1.6 }); G.vfx.shake(0.12, 0.5); G.ui.banner('The way is open', 'Climb on');
    G.rpg.addGold(60 + 14 * G.rpg.level); G.rpg.addPotion(); const it = G.rpg.rollLoot({ level: G.rpg.level, tier: 'chest', force: true }); if (it) G.rpg.addItem(it); if (q.stone) { q.cloth.material.vertexColors = true; q.cloth.material.color.set('#ffffff'); q.cloth.material.needsUpdate = true; }
  }

  const KINDS = {
    collect() { for (const m of q.marks) if (!m.done && near(m.pos, 1.8)) { m.object.visible = false; count(m); } },
    chase(dt) {
      const m = q.marks[0]; if (m.done) return; if (m.fly !== undefined) { m.fly = Math.min(1, m.fly + dt / 1.7); m.pos.lerpVectors(m.a, m.b, m.fly); m.pos.y += 5 * Math.sin(m.fly * Math.PI); m.object.rotation.z = m.fly * 12; if (m.fly === 1) { m.fly = undefined; m.object.rotation.z = 0; } return; }
      if (q.t < q.spots.length - 1) { if (near(m.pos, 4.2)) { q.t++; m.a = m.pos.clone(); m.b = place(q.spots[q.t]); m.fly = 0; sound('dodge', m.pos); G.ui.toast(q.t < q.spots.length - 1 ? 'It got away' : 'It is getting tired', 'info'); if (q.state === 'new') q.state = 'on'; } } else if (near(m.pos, 1.8)) { m.object.visible = false; count(m); }
    },
    relay(dt) {
      if (q.state === 'back') return null; if (q.hold > 0) { q.hold -= dt; q.torch.position.copy(G.player.pos).y += 2.05; if (q.hold <= 0) { G.ui.toast('The flame died', 'warn'); sound('hit_ice', G.player.pos); } }
      q.torch.visible = q.hold > 0; for (const m of q.marks) if (!m.done && q.hold > 0 && near(m.pos, 2.4)) { m.fire.visible = true; q.hold = 0; q.torch.visible = false; count(m); }
      q.srcBeam.visible = q.hold <= 0; return q.hold <= 0 && near(q.src, 3) ? { text: 'Take the flame', run() { q.hold = q.time; if (q.state === 'new') q.state = 'on'; sound('fire_cast', q.src); } } : null;
    },
    hunt() {
      for (const m of q.marks) { if (m.done) continue; const e = G.enemies.list.find((x) => x.spawnIndex === m.spawn && x.alive); m.beam.visible = !!e; if (!e) continue; m.pos = e.pos; m.e = e; if (!e.champion) { e.champion = true; e.maxHp = e.hp = Math.round(e.maxHp * 1.9); e.model.object.scale.multiplyScalar(1.3); } }
    },
    order() {
      if (q.state === 'back') return null; const m = q.marks.find((x) => !x.done && near(x.pos, 2.4)); if (!m) return null;
      return { text: `Touch the ${HUES[m.hue][0]} stone`, run() {
        if (q.order[q.n] === m.hue) { m.object.material.color.setScalar(2.6); count(m); return; }
        for (const x of q.marks) { x.done = false; x.beam.visible = true; x.object.material.color.setScalar(0.5); } q.n = 0; if (q.state === 'new') q.state = 'on'; sound('alert', m.pos); G.ui.toast('Wrong stone. Something stirs in the sand', 'warn'); for (const s of [-1, 1]) G.enemies.questFoe('scarab', place([m.pos.x + s * 2.2, m.pos.y, m.pos.z + 1.5]), 12);
      } };
    },
    nests() { const n = G.level.nests.filter((x) => x.gone).length; if (n > q.n && q.state !== 'back') { q.n = n; if (n >= q.need) finish(); else G.ui.toast(`${n} of ${q.need} nests`, 'good'); } },
    rite(dt) {
      q.ring.visible = q.state !== 'done'; if (q.state !== 'on') return null; const inside = near(q.pos, q.radius); q.t = Math.max(0, q.t + (inside ? dt : -dt * 0.6)); q.wave = (q.wave ?? 1.5) - dt; q.foe = q.foe.filter((e) => e.alive);
      if (q.wave <= 0) { q.wave = 6.5; const r = q.radius + 2.5; for (let i = 0, a = Math.random() * 6.28; i < 6 && q.foe.length < 5; i++, a += 1.7) { const p = place([q.pos.x + Math.sin(a) * r, q.pos.y, q.pos.z + Math.cos(a) * r]); if (Math.abs(p.y - q.pos.y) > 0.8) continue; const e = G.enemies.questFoe(q.foes[i % 3 === 2 ? 1 : 0], p, 26); if (e) q.foe.push(e); if (i > 1) break; } }
      if (q.t >= q.time) finish(); return null;
    },
  };
  /** @returns {{text:string, run:Function}|null} what E does here */
  function update(dt) {
    if (!q) return null; const T = G.time; for (const o of group.children) if (o.material?.uniforms) o.material.uniforms.uT.value = T;
    if (!q.told && (q.wait -= dt) <= 0) tell(); if (q.here && (!near(q.here, 16) || near(q.pos, 12))) leave(); const stands = q.here || q.pos;
    q.man.scale.y = q.stone && !q.open ? 1 : 1 + 0.008 * Math.sin(T * 1.6); if (near(stands, 9) && (!q.stone || q.open)) { q.man.rotation.y = dampAngle(q.man.rotation.y, Math.atan2(G.player.pos.x - stands.x, G.player.pos.z - stands.z), 4, dt); }
    q.lamp.position.copy(stands); q.lamp.visible = !!q.here || q.state === 'back' || (q.kind === 'rite' && q.state === 'new'); if (q.open) { q.fade = Math.max(0, q.fade - dt / 1.6); q.gate.material.uniforms.uK.value = q.fade; q.gate.visible = q.fade > 0; return null; }
    for (const m of q.marks) { if (!m.done) m.beam.position.copy(m.pos); if (m.object && q.item && !m.done) { m.object.position.copy(m.pos).y += 1 + 0.12 * Math.sin(T * 2 + m.pos.x); m.object.rotation.y = T * 1.3; } }
    const act = KINDS[q.kind](dt); if (q.open) return null; if (act) return act;
    if (q.here && near(q.here, 2.9)) return { text: `Talk to the ${q.name.replace(/^The /, '')}`, run: tell };
    if (near(q.pos, 2.9)) {
      if (q.state === 'back') return { text: 'Hand it over', run: open }; if (q.kind === 'rite' && q.state === 'on') return null;
      return { text: q.kind === 'rite' ? 'Begin the rite' : `Talk to the ${q.name.replace(/^The /, '')}`, run() { q.told = true; q.state = 'on'; say(q.kind === 'rite' ? 'S t a y . . . inside the circle.' : q.ask); sound('ui_open'); } };
    }
    return null;
  }
  G.events.on('enemy:death', ({ enemy }) => { if (q?.kind !== 'hunt' || q.open) return; const m = q.marks.find((x) => !x.done && x.spawn === enemy.spawnIndex); if (m) { m.pos = enemy.pos.clone(); count(m); } });
  G.events.on('player:death', () => { if (!q || q.open) return; if (q.kind === 'relay') q.hold = 0; if (q.kind === 'rite' && q.state === 'on') { q.state = 'new'; q.t = 0; q.wave = undefined; } });

  return {
    load, clear, update,
    /** opens the way without the task, for the autopilot */
    skip() { if (q && !q.open) { q.open = true; q.state = 'done'; q.climbs.push(q.wall); } },
    /** the line under the compass while the way is sealed, or null */
    get text() {
      if (!q || q.open || !begun()) return null; if (q.state === 'back') return `Return to the ${q.name.replace(/^The /, '')}`; const n = `${q.n} of ${q.need}`;
      return { collect: q.need > 1 ? `Find the ${q.things}: ${n}` : `Find ${q.things}`, chase: 'Catch the runaway page', relay: q.hold > 0 ? `Light a brazier: ${Math.ceil(q.hold)} s left` : `Carry the flame to the braziers: ${n}`, hunt: `Kill the key bearers: ${n}`, order: `Touch the stones: ${(q.order || []).slice(q.n).map((i) => HUES[i][0]).join(', ')}`, nests: `Burst the nests: ${n}`, rite: q.state === 'on' ? `Hold the circle: ${Math.floor(q.t / q.time * 100)}%` : `Find the ${q.name}` }[q.kind];
    },
    /** where the compass star should point, or null */
    get target() {
      if (!q || q.open || !begun()) return null; if (q.state === 'back' || q.kind === 'rite') return q.pos; if (q.kind === 'relay' && q.hold <= 0) return q.src; if (q.kind === 'order') return q.marks[q.order[q.n]].pos;
      const all = q.kind === 'nests' ? G.level.nests.filter((x) => !x.gone && !x.still) : q.marks.filter((x) => !x.done && (q.kind !== 'hunt' || x.beam.visible)); let best = null, bd = 1e9; for (const m of all) { const d = m.pos.distanceTo(G.player.pos) + 2 * Math.abs(m.pos.y - G.player.pos.y); if (d < bd) { bd = d; best = m.pos; } } return best;
    },
    get wall() { return q?.wall; },
    get state() { return q && { kind: q.kind, state: q.state, n: q.n, need: q.need, open: q.open, marks: q.marks, pos: q.pos, order: q.order, src: q.src, here: q.here, man: q.man }; },
  };
}
