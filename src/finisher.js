// The execution: a special move on a boss that has been brought to its knees. One of four is picked at random, never the same twice in a row.
import * as THREE from 'three';
import { smoothstep, lerp } from './util.js';
import { ELEMENTS } from './rpg.js';

const HALF = { // right half of each weapon, business end at y = 0, total length 1
  sword: [[0, 0], [0.026, 0.12], [0.03, 0.4], [0.036, 0.74], [0.06, 0.755], [0.15, 0.73], [0.16, 0.755], [0.05, 0.79], [0.012, 0.8], [0.012, 0.94], [0.028, 0.965], [0, 1]],
  axe: [[0, 0.02], [0.03, 0.06], [0.13, 0.05], [0.24, -0.02], [0.29, 0.15], [0.24, 0.32], [0.13, 0.25], [0.03, 0.24], [0.018, 0.27], [0.018, 0.97], [0, 1]],
  spear: [[0, 0], [0.06, 0.15], [0.03, 0.25], [0.09, 0.3], [0.02, 0.32], [0.014, 0.35], [0.014, 0.97], [0, 1]],
  hammer: [[0, 0], [0.17, 0], [0.2, 0.03], [0.2, 0.19], [0.17, 0.22], [0.04, 0.22], [0.02, 0.25], [0.02, 0.96], [0, 1]],
};
const N = 18, CUTS = 11, T = { leap: 1.15, apex: 1.85, rain: 3.1, dive: 4.15, hit: 4.45 };

export function createFinisher(G) {
  const V = () => new THREE.Vector3(), group = new THREE.Group(), u = { uT: { value: 0 }, uC: { value: new THREE.Color() }, uK: { value: 1 } };
  const mat = (vary, frag, o) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: u.uT, uC: u.uC, uK: { value: 0 } }, vertexShader: `varying vec3 vO,vN,vV; void main(){ vO=position; ${vary} vN=normalMatrix*normal; vec4 mv=modelViewMatrix*vec4(position,1.); vV=-mv.xyz; gl_Position=projectionMatrix*mv; }`, fragmentShader: `uniform float uT,uK; uniform vec3 uC; varying vec3 vO,vN,vV; void main(){ ${frag} }`, ...o });
  const blade = 'float rim=pow(1.-abs(dot(normalize(vN),normalize(vV))),1.6), pulse=exp(-40.*pow(fract(vO.y*.7+uT*.9)-.5,2.)), core=smoothstep(.03,.0,abs(vO.x)); vec3 c=uC*(1.6+2.*rim)+mix(uC,vec3(1.),.6)*(core*2.6+pulse*2.5)+(1.-vO.y)*uC; gl_FragColor=vec4(c,uK*(.8+.2*rim));';
  const geos = {}; for (const k in HALF) { const p = HALF[k], s = new THREE.Shape([...p, ...p.slice(1, -1).reverse().map(([x, y]) => [-x, y])].map((q) => new THREE.Vector2(...q))); geos[k] = new THREE.ExtrudeGeometry(s, { depth: 0.004, bevelThickness: 0.012, bevelSize: 0.008, bevelSegments: 1, steps: 1 }).translate(0, 0, -0.002); }
  const big = new THREE.Mesh(geos.sword, mat('', blade)), smallMat = mat('', blade), small = Array.from({ length: N }, () => new THREE.Mesh(geos.sword, smallMat));
  const runes = Array.from({ length: 5 }, () => new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), mat('', `float r=length(vO.xz), a=atan(vO.z,vO.x), w=.008; if(r>1.) discard; float k=smoothstep(w*2.,w,abs(r-.96))+smoothstep(w*2.,w,abs(r-.8))+smoothstep(w*2.,w,abs(r-.42));
    float b=a+uT*.6; k+=step(.83,r)*step(r,.93)*step(.45,fract(b*30./6.2832))*step(.3,fract(b*7./6.2832))*.8; for(int i=0;i<2;i++){ float m=mod(a-uT*(i==0?.4:-.4),2.0944)-1.0472; k+=smoothstep(w*2.,w,abs(r*cos(m)-.4))*step(r,.8); }
    gl_FragColor=vec4(uC*(k*2.4+pow(1.-r,2.)*.8)*uK,1.);`, { blending: THREE.AdditiveBlending }))), rune = runes[0];
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 48, 1, true).translate(0, 0.5, 0), mat('', 'float f=pow(abs(dot(normalize(vN),normalize(vV))),1.5), s=.7+.3*sin(atan(vO.z,vO.x)*9.+vO.y*20.-uT*16.); gl_FragColor=vec4(mix(uC,vec3(1.),f*.6)*f*s*(1.-vO.y)*2.2*uK,1.);', { blending: THREE.AdditiveBlending }));
  const waves = [0, 1, 2].map(() => new THREE.Mesh(new THREE.RingGeometry(0.7, 1, 72).rotateX(-Math.PI / 2), mat('', 'float r=length(vO.xz); gl_FragColor=vec4(mix(uC,vec3(1.),.35)*smoothstep(.7,1.,r)*2.*uK,1.);', { blending: THREE.AdditiveBlending })));
  const cutG = new THREE.PlaneGeometry(0.026, 1).translate(0, 0.5, 0), cuts = Array.from({ length: CUTS }, () => new THREE.Mesh(cutG, mat('', 'float y=vO.y*2.-1., w=(1.-y*y)*.013, d=abs(vO.x)/max(w,.0001); float a=smoothstep(1.,.2,d); gl_FragColor=vec4(mix(uC,vec3(1.),smoothstep(.55,.1,d))*a*3.*uK,1.);', { blending: THREE.AdditiveBlending })));
  group.add(big, ...small, ...runes, pillar, ...waves, ...cuts); for (const m of group.children) { m.frustumCulled = false; m.renderOrder = 12; } group.visible = false; G.scene.add(group);

  const p0 = V(), top = V(), c = V(), f = V(), s = V(), hero = V(), cam = V(), look = V(), x = V(), from = Array.from({ length: N }, V), to = Array.from({ length: N }, V);
  let e = null, done = null, t = 0, hit = false, cue = 0, fallen = 0, H = 10, D = 6, S = null, last = -1, yaw = 0, slow = 1, lift = 0, ground = 0;
  const path = Array.from({ length: CUTS + 1 }, V);
  const at = (o, a, b, y) => o.copy(c).addScaledVector(f, a).addScaledVector(s, b).setY(c.y + y); // measured from the boss: toward the hero's side, sideways, up
  const sfx = (n, volume = 1) => G.audio.play(n, { pos: c, volume }), burst = (k, p, scale, count) => G.vfx.burst(k, p, { scale, count, color: k === 'explosion' || k === 'stone' || k === 'dust' ? undefined : u.uC.value.clone() });
  const k = (a, b) => smoothstep(0, 1, Math.min(1, Math.max(0, (t - a) / (b - a)))), pose = (name, dur) => G.player.model.play(name, dur), tell = () => { sfx('nova'); G.vfx.shake(0.15, 0.6); };
  const crouch = [[0, () => { pose('charge', 30); sfx('aegis'); burst('levelup', p0, 1); }], [0.7, () => { burst('magic', p0, 2.4, 60); sfx('levelup', 0.7); }]];
  const setRune = (i, y, size, on, from = c) => { const m = runes[i]; m.visible = on > 0; m.position.copy(from).y += y; m.scale.setScalar(size); m.rotation.y = t * (i % 2 ? -0.7 : 0.7); m.material.uniforms.uK.value = on; };
  const beam = (from, r, h, on) => { pillar.visible = on > 0; pillar.position.copy(from); pillar.scale.set(r, h, r); pillar.material.uniforms.uK.value = on; };
  /** The wind-up all of them share: a circle on the ground, a column of light, the camera close to the hero. */
  function windup(until) { setRune(0, 0.08, 0.1 + 4 * k(0, 0.7), 1 - k(until + 0.4, until + 1.4), p0); beam(p0, 1.5 * k(0.3, 1.1) + 0.01, 16, 0.35 * k(0.3, 1.1) * (1 - k(until + 0.3, until + 0.9))); }
  function closeup(until, side = 1) { const q = k(0, until); at(cam, D - lerp(2.9, 2.2, q), side * lerp(1.7, -0.5, q), lerp(0.4, 1.0, q)); look.copy(p0).y += 1.25; return 40; }
  function walkOff(a, b, side = 1) { const q = k(a, b); at(cam, D + lerp(3.2, 4.4, q), side * lerp(1.1, 0.5, q), 0.75); look.copy(p0).y += lerp(1.5, 1.7, q); return 50; }

  function second() { burst('explosion', x.copy(c).setY(c.y + 2.5), 3.4); sfx('explosion', 0.7); }
  const STYLES = [
    { // Dawnfall: up into the sky, a rain of blades, then the great one
      hit: T.hit, end: 6.5, slow: [T.apex, T.rain], cues: [...crouch,
        [T.leap, () => { burst('nova', p0, 1.5); burst('slam', p0, 2); sfx('jump'); sfx('slam'); G.vfx.shake(0.4, 0.4); }],
        [T.apex, () => { sfx('nova'); burst('magic', top, 4, 70); }], [2.5, () => { sfx('wave'); G.vfx.shake(0.15, 0.8); }],
        [T.dive, () => { pose('heavy', 0.7); sfx('swing_heavy'); sfx('boss_roar', 0.5); }], [T.hit, strike], [T.hit + 0.35, second], [T.hit + 0.5, () => pose('land', 0.9)], [T.hit + 1.35, () => pose('flourish', 1.6)]],
      frame() {
        if (t < T.hit) windup(T.leap);
        if (t >= T.leap && t < T.dive) { const q = k(T.leap, T.apex + 0.25); hero.lerpVectors(p0, top, 1 - (1 - q) ** 2); hero.y += k(T.apex, T.dive) * 1.2; slow = t > T.apex ? 0.4 : 1; }
        else if (t >= T.dive && t < T.hit) { const q = (t - T.dive) / (T.hit - T.dive); at(x, 1.4, 0, 1.2); hero.copy(top).setY(top.y + 1.2).lerp(x, q * q); }
        else if (t >= T.hit + 0.5) yaw += Math.PI; // walks out of the blast without looking back
        else if (t >= T.hit) at(hero, 1.4, 0, 0.2);
        const form = k(T.apex, 2.7); if (form > 0 && t < T.hit) for (let i = 0; i < N; i++) { // the blades form at the top and rain down one by one
          const q = Math.min(1, Math.max(0, (t - T.rain - i * 0.05) / 0.17)); x.copy(from[i]).lerp(to[i], q * q); if (!q) x.y += Math.sin(t * 5 + i) * 0.12;
          look.subVectors(to[i], from[i]); aimBlade(small[i], x.clone(), look.clone(), 3.2 * Math.min(1, Math.max(0, form * 2 - (i % 9) / 9)) + 0.001, Math.sin(i * 7) * 0.7);
          if (q === 1 && fallen === i) { fallen++; burst('crit', to[i], 1.2); burst('spark', to[i], 1.6); if (i % 2 === 0) sfx('hit_metal', 0.7); G.vfx.shake(0.28, 0.15); e.model.hitFlash(); }
        }
        const gone = k(T.hit, T.hit + 0.9); if (t < 2 || gone >= 1) return;
        big.material.uniforms.uK.value = k(2, 2.6) * (1 - gone); at(look, -0.35, 0, -1); look.setY(0).normalize().setY(-1.6);
        x.copy(hero).addScaledVector(look.clone().normalize(), t < T.dive ? 1.5 - 5.5 * (1 - k(2, 3)) : 5); if (t >= T.hit) at(x, 0.3, 0, -1.2); if (t < T.dive) x.y += 3; aimBlade(big, x.clone(), look.clone(), 13 * k(2, 3) + 0.001, 0.25);
      },
      shot() {
        if (t < T.leap) return closeup(T.leap);
        if (t < T.apex) { at(cam, D + 4, 3, lerp(0.7, H * 0.55, k(T.leap, T.apex))); look.copy(hero).y += 1; return 58; }
        if (t < T.rain) { const q = k(T.apex, T.rain); at(cam, lerp(-0.4, -3.2, q), lerp(1.6, 0.6, q), H - lerp(0.5, 3, q)); at(look, 3, 0, H + lerp(1.4, 2.7, q)); return lerp(56, 78, q); }
        if (t < T.dive - 0.1) { const q = k(T.rain, T.dive); at(cam, lerp(7, 5.5, q) + e.radius, lerp(-8, -6.5, q), 2.2); at(look, 0, 0, e.height * 0.45 + 0.8); return 58; }
        if (t < T.hit + 0.75) { at(cam, 6, 13 + e.radius, 3); at(look, 0.5, 0, lerp(H * 0.62, 4, k(T.dive, T.hit))); return 66; }
        return walkOff(T.hit + 0.75, 6.5);
      },
    },
    { // Thousand Cuts: a dozen dashes too fast to follow, a breath of silence, then every cut opens at once
      hit: 4.3, end: 6.1, slow: [3.1, 4.3], cues: [...crouch,
        ...Array.from({ length: CUTS }, (_, i) => [1.05 + i * 0.17, () => { pose('attack' + (1 + (i % 3)), 0.26); sfx(i % 2 ? 'swing' : 'swing_heavy', 0.8); sfx('hit_metal', 0.5); at(x, 0, 0, 1.2 + (i % 3) * 0.6); burst('crit', x, 1.3); burst('spark', x, 1.8); e.model.hitFlash(); G.vfx.shake(0.3, 0.14); }]),
        [3.0, () => { pose('land', 0.8); sfx('land'); burst('dust', p0, 1.4); }], [3.6, () => { pose('flourish', 1.4); sfx('swing', 0.4); }], [4.3, () => { sfx('shield_break'); strike(); }], [4.65, second]],
      frame() {
        const first = 1.05, step = 0.17, i = Math.min(CUTS - 1, Math.floor((t - first) / step)); if (t < first + 0.4) windup(first);
        if (t >= first && t < 3.0) { const q = Math.min(1, (t - first - i * step) / 0.11); hero.lerpVectors(path[i], path[i + 1], q); yaw = Math.atan2(path[i + 1].x - path[i].x, path[i + 1].z - path[i].z); }
        else if (t >= 3.0) yaw += Math.PI; // back turned to the boss
        for (let n = 0; n <= i && t < 5; n++) { const age = t - first - n * step; look.subVectors(path[n + 1], path[n]); const len = look.length() * 1.25; x.copy(path[n + 1]).addScaledVector(look, 0.12); x.y += 1; const open = t < S.hit ? 0 : 1 - k(S.hit, S.hit + 0.6); cuts[n].material.uniforms.uK.value = t < S.hit ? 0.22 + 0.8 * Math.exp(-age * 7) + 0.25 * k(3.9, 4.3) : 2 * open; aimBlade(cuts[n], x.clone(), look.clone(), len); }
      },
      shot() {
        if (t < 1.0) return closeup(1.0, -1);
        if (t < 3.05) { const a = lerp(0.7, 2.3, k(0.9, 3.05)), r = e.radius + 8.5; at(cam, Math.cos(a) * r, Math.sin(a) * r, 2.6); at(look, 0, 0, 1.6); return 62; }
        if (t < S.hit + 0.02) { const q = k(3.05, S.hit); at(cam, D + lerp(2.4, 3.1, q), lerp(-0.9, -0.5, q), lerp(0.5, 0.9, q)); look.copy(p0).y += 1.25; return 48; }
        if (t < S.hit + 0.7) { at(cam, D + 3, -9, 2.4); at(look, 1, 0, 2.4); return 64; }
        return walkOff(S.hit + 0.7, S.end, -1);
      },
    },
    { // Judgement: five seals open above the boss and the sky comes down through them
      hit: 3.75, end: 6.5, slow: [2.5, 3.3], hold: 1.3, cues: [[0, () => { pose('levelup', 3.4); sfx('aegis'); burst('levelup', p0, 1); }], [0.8, () => { burst('magic', p0, 2.4, 60); sfx('levelup', 0.7); }],
        ...[0, 1, 2, 3, 4].map((i) => [1.05 + i * 0.27, () => { sfx(i === 4 ? 'nova' : 'wave', 0.6 + i * 0.1); burst('magic', at(x, 0, 0, 5 + i * 4.5), 2 + i * 0.4, 24); G.vfx.shake(0.12 + i * 0.05, 0.25); }]),
        [3.3, () => { pose('cast', 1.1); sfx('fire_cast'); }], [3.75, strike], ...[0.25, 0.5, 0.75, 1.0].map((d, i) => [3.75 + d, () => { second(); burst('crit', at(x, Math.cos(i * 2.4) * 2, Math.sin(i * 2.4) * 2, 1), 3); G.vfx.shake(0.8, 0.35); e.model.hitFlash(); }]), [5.3, () => pose('flourish', 1.2)]],
      frame() {
        if (t < 1.8) windup(1.0); const out = 1 - k(5.0, 5.7);
        for (let i = 0; i < 5; i++) setRune(i, i ? 0.5 + i * 5 : t < 1.8 ? 0.08 : 0.5, i || t >= 1.8 ? 2.6 + i * 1.7 + 1.2 * k(3.75, 4.1) : 0.1 + 4 * k(0, 0.7), i || t >= 1.8 ? k(1.05 + i * 0.27, 1.4 + i * 0.27) * out * (1 + 0.8 * k(3.3, 3.75)) : 1, i || t >= 1.8 ? c : p0);
        if (t >= 3.3 && t < S.hit) beam(c, 0.18 + 0.1 * Math.sin(t * 60), 70, 2); // the line it will follow
        if (t > 5.3) yaw += Math.PI;
      },
      shot() {
        if (t < 1.0) return closeup(1.0);
        if (t < 2.5) { const q = k(1.0, 2.5); at(cam, D + 1, lerp(3.5, 5.5, q), 0.7); at(look, 0, 0, lerp(3, 13, q)); return lerp(55, 76, q); }
        if (t < 3.3) { const q = k(2.5, 3.3); at(cam, 2.5, 1, lerp(36, 31, q)); at(look, 0, 0, 0); return 58; }
        if (t < 5.3) { const q = k(3.3, 5.3); at(cam, 8, lerp(-14, -11, q) - e.radius, 2.8); at(look, 2, 0, lerp(5, 6.5, q)); return 72; }
        return walkOff(5.3, S.end);
      },
    },
    { // Maelstrom: a wheel of blades lifts the boss off its feet, closes on it and throws it down
      hit: 4.55, end: 6.6, slow: [3.35, 3.65], cues: [...crouch, [1.0, () => { pose('nova', 1.2); tell(); burst('nova', p0, 1.5); }], [1.5, () => sfx('howl', 0.5)],
        ...Array.from({ length: 9 }, (_, i) => [1.9 + i * 0.16, () => { at(x, 0, 0, lift + 1.5); burst('crit', x, 1.2); burst('spark', x, 1.6); sfx(i % 2 ? 'swing' : 'hit_metal', 0.6); e.model.hitFlash(); G.vfx.shake(0.2, 0.15); }]),
        [3.55, () => pose('cast', 1.0)], [3.7, () => { at(x, 0, 0, lift + 1.5); burst('crit', x, 4); burst('magic', x, 3, 60); sfx('crit'); sfx('hit_metal'); e.model.hitFlash(); G.vfx.shake(0.6, 0.3); }],
        [4.25, () => { pose('heavy', 0.7); sfx('swing_heavy'); }], [4.55, strike], [4.9, second], [5.6, () => pose('flourish', 1.4)]],
      frame() {
        if (t < 2) windup(1.0); const up = 1.2 + e.height * 0.5; lift = 4.5 * k(1.3, 3.0) + Math.sin(t * 9) * 0.12 * k(1.3, 2) * (1 - k(3.3, 3.6)); if (t > 4.3) lift = Math.max(0, 4.5 * (1 - ((t - 4.3) / (S.hit - 4.3)) ** 2));
        const inn = Math.min(1, Math.max(0, (t - 3.6) / 0.1)), rise = k(1.05, 1.7), turn = 1.2 * t + 7 * Math.max(0, Math.min(t, 3.6) - 1.4) ** 1.6; setRune(1, 0.1, 1 + (e.radius + 5) * rise, t < S.hit ? rise : 0);
        if (rise > 0 && t < S.hit) for (let i = 0; i < N; i++) {
          const row = i % 3, a = (i / N) * 6.283 * 3 + row * 0.35 + turn * (row === 1 ? -1 : 1), r = lerp(e.radius + 3.4 - row * 0.5, 0.35, inn), y = c.y + lift + lerp(-2, up + (row - 1) * 1.3, rise);
          x.set(c.x + Math.sin(a) * r, y, c.z + Math.cos(a) * r); look.set(c.x - x.x, 0, c.z - x.z).normalize(); if (!inn) look.lerp(ax.set(Math.cos(a), 0, -Math.sin(a)).multiplyScalar(row === 1 ? 1 : -1), 0.55); look.y = (1 - row) * 0.25; aimBlade(small[i], x.clone(), look.clone(), 3 * rise + 0.001, 0.4);
        }
        if (t > S.hit + 0.9) yaw += Math.PI;
      },
      shot() {
        if (t < 1.0) return closeup(1.0, -1);
        if (t < 3.35) { const q = k(1.0, 3.35), a = lerp(-0.5, -2.6, q), r = e.radius + lerp(10, 8, q); at(cam, Math.cos(a) * r, Math.sin(a) * r, lerp(1.4, 3.4, q)); at(look, 0, 0, lift + 1.2 + e.height * 0.3); return 62; }
        if (t < 4.25) { const q = k(3.35, 4.25); at(cam, D + 2.6, lerp(1.5, 1.1, q), 1.0); at(look, 0, 0, lerp(4.6, 5.2, q)); return 58; }
        if (t < S.hit + 0.9) { at(cam, 7, 12 + e.radius, 1.6); at(look, 0.5, 0, 3.4); return 62; }
        return walkOff(S.hit + 0.9, S.end, -1);
      },
    },
  ];
  function strike() {
    if (hit) return; hit = true; burst('explosion', x.copy(c).setY(c.y + 1), 4); burst('nova', c, 4); burst('slam', c, 4); burst('stone', c, 3, 80); burst('crit', x, 4); for (const n of ['explosion', 'slam', 'nova', 'crit']) sfx(n);
    G.vfx.shake(1.1, 1.1); G.enemies.finish(e);
  }
  function play(boss, fn) {
    last = last < 0 ? Math.floor(Math.random() * STYLES.length) : (last + 1 + Math.floor(Math.random() * (STYLES.length - 1))) % STYLES.length; S = STYLES[last];
    e = boss; lift = 0; ground = e.model.object.position.y; D = e.radius + 5; done = fn; t = cue = fallen = 0; hit = false; c.copy(e.pos); f.subVectors(G.player.pos, c).setY(0); if (f.lengthSq() < 0.1) f.set(0, 0, 1); f.normalize();
    const A = G.level.boss.arena; if (Math.hypot(c.x + f.x * D - A.center.x, c.z + f.z * D - A.center.z) > A.radius - 1) f.subVectors(A.center, c).setY(0).normalize(); // land inside the arena
    s.set(f.z, 0, -f.x); at(p0, D, 0, 0); p0.y = G.physics.groundAt(p0.x, p0.z, c.y + 1.5, 0.3).y; H = Math.max(11, e.height * 1.5 + 6); at(top, 3, 0, H); hero.copy(p0);
    const st = G.player.model.state, el = ELEMENTS[st.element]; if (el) u.uC.value.set(el.color); else u.uC.value.copy(G.player.model.uniforms.uA.value); const m = Math.max(u.uC.value.r, u.uC.value.g, u.uC.value.b, 0.01); u.uC.value.multiplyScalar(1.1 / m);
    big.geometry = geos[st.kind] || geos.sword; for (let i = 0; i < N; i++) { // a fan of blades behind the hero, each with its own mark around the boss
      const a = lerp(-1.75, 1.75, (i % 9) / 8), r = i < 9 ? 5 : 7.2; at(from[i], 5.5 + (i < 9 ? 0 : 1.5), Math.sin(a) * r, H + Math.cos(a) * r * 0.8 + 1.5); const b = i * 2.4, q = Math.sqrt((i + 0.5) / N) * (e.radius + 3); at(to[i], Math.cos(b) * q, Math.sin(b) * q, 0.4);
      small[i].geometry = big.geometry;
    }
    for (let i = 0; i <= CUTS; i++) { const a = i * 2.72, r = i && i < CUTS ? e.radius + 4 : D; at(path[i], Math.cos(a) * r, Math.sin(a) * r, i % 2 ? Math.min(3.2, e.height * 0.6) * Math.abs(Math.sin(i * 1.7)) : 0.1); } path[0].copy(p0); path[CUTS].copy(p0);
    big.material.uniforms.uK.value = smallMat.uniforms.uK.value = 1;
    group.visible = true; G.ui.cinema(true); update(0);
  }
  const M = new THREE.Matrix4(), ax = V(), ay = V(), az = V(); // blades always show the camera their flat side, give or take the roll
  const aimBlade = (m, tip, dir, len, roll = 0) => { ay.copy(dir).negate().normalize(); az.subVectors(G.camera.position, tip); ax.crossVectors(ay, az).normalize(); az.crossVectors(ax, ay); m.position.copy(tip); m.quaternion.setFromRotationMatrix(M.makeBasis(ax, ay, az)); m.rotateY(roll); m.scale.setScalar(len); m.visible = true; };
  function end() { strike(); group.visible = false; e.model.object.position.y = ground; G.render.dim(0); G.ui.cinema(false); G.player.puppet(0, p0, Math.atan2(-f.x, -f.z)); G.player.takeCamera(e); const fn = done; done = null; fn(); }
  function update(dt) {
    if (t > 0.3 && (G.input.pressed('jump') || G.input.pressed('pause'))) { end(); return; }
    t += dt * (t > S.hit + 0.02 && t < S.hit + 0.12 ? 0.35 : 1); u.uT.value = t; while (cue < S.cues.length && t >= S.cues[cue][0]) S.cues[cue++][1]();
    for (const m of group.children) m.visible = false; hero.copy(p0); yaw = Math.atan2(-f.x, -f.z); slow = 1; S.frame();
    if (t >= S.hit) { // the blow itself looks the same whichever way it comes
      const kb = k(S.hit, S.hit + 0.9), wide = 1 + 4.5 * k(S.hit, S.hit + 0.3), hold = S.hold || 0.3; setRune(0, 0.08, 2 + 9 * kb, 1 - k(S.hit, S.end)); beam(c, wide, 60, 1.1 * (1 - k(S.hit + hold, S.hit + hold + 1)));
      waves.forEach((w, i) => { const q = Math.min(1, Math.max(0, (t - S.hit - i * 0.16) / 0.9)); w.visible = q > 0 && q < 1; w.position.copy(c).y += 0.3 + i * 0.7; w.scale.setScalar(1 + 26 * (1 - (1 - q) ** 2)); w.material.uniforms.uK.value = 1 - q; });
    }
    G.player.puppet(dt * slow, hero, yaw); G.render.dim(t < S.hit ? 0.74 * k(0.1, 1) : 0.74 * (1 - k(S.hit, S.hit + 0.5)));
    e.model.setLocomotion(0); e.model.update(dt * slow); e.model.object.position.y = ground + lift;
    camera(S.shot()); if (t >= S.end) end();
  }
  function camera(fov) {
    const d = x.subVectors(cam, look).length(), wall = G.physics.raycast(look, x.divideScalar(d), d + 0.3, true); if (wall) cam.copy(look).addScaledVector(x, Math.max(1.2, wall.dist - 0.3)); cam.y = Math.max(cam.y, G.physics.heightAt(cam.x, cam.z) + 0.3);
    const C = G.camera; C.position.copy(cam); if (G.settings.shake !== false) C.position.add(G.vfx.shakeOffset); C.up.set(0, 1, 0); C.lookAt(look); C.fov = fov; C.updateProjectionMatrix(); C.updateMatrixWorld();
  }
  return { play, update, get on() { return !!done; }, get speed() { return S && t > S.slow[0] && t < S.slow[1] ? 0.5 : 1; } };
}
