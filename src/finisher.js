// Dawnfall: the special move on a boss that has been brought to its knees. The hero leaps, blades of light rain down, and one gigantic weapon follows.
import * as THREE from 'three';
import { smoothstep, lerp } from './util.js';
import { ELEMENTS } from './rpg.js';

const HALF = { // right half of each weapon, business end at y = 0, total length 1
  sword: [[0, 0], [0.026, 0.12], [0.03, 0.4], [0.036, 0.74], [0.06, 0.755], [0.15, 0.73], [0.16, 0.755], [0.05, 0.79], [0.012, 0.8], [0.012, 0.94], [0.028, 0.965], [0, 1]],
  axe: [[0, 0.02], [0.03, 0.06], [0.13, 0.05], [0.24, -0.02], [0.29, 0.15], [0.24, 0.32], [0.13, 0.25], [0.03, 0.24], [0.018, 0.27], [0.018, 0.97], [0, 1]],
  spear: [[0, 0], [0.06, 0.15], [0.03, 0.25], [0.09, 0.3], [0.02, 0.32], [0.014, 0.35], [0.014, 0.97], [0, 1]],
  hammer: [[0, 0], [0.17, 0], [0.2, 0.03], [0.2, 0.19], [0.17, 0.22], [0.04, 0.22], [0.02, 0.25], [0.02, 0.96], [0, 1]],
};
const N = 18, T = { leap: 1.15, apex: 1.85, rain: 3.1, dive: 4.15, hit: 4.45, end: 6.5 };

export function createFinisher(G) {
  const V = () => new THREE.Vector3(), group = new THREE.Group(), u = { uT: { value: 0 }, uC: { value: new THREE.Color() }, uK: { value: 1 } };
  const mat = (vary, frag, o) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: u.uT, uC: u.uC, uK: { value: 0 } }, vertexShader: `varying vec3 vO,vN,vV; void main(){ vO=position; ${vary} vN=normalMatrix*normal; vec4 mv=modelViewMatrix*vec4(position,1.); vV=-mv.xyz; gl_Position=projectionMatrix*mv; }`, fragmentShader: `uniform float uT,uK; uniform vec3 uC; varying vec3 vO,vN,vV; void main(){ ${frag} }`, ...o });
  const blade = 'float rim=pow(1.-abs(dot(normalize(vN),normalize(vV))),1.6), pulse=exp(-40.*pow(fract(vO.y*.7+uT*.9)-.5,2.)), core=smoothstep(.03,.0,abs(vO.x)); vec3 c=uC*(1.6+2.*rim)+mix(uC,vec3(1.),.6)*(core*2.6+pulse*2.5)+(1.-vO.y)*uC; gl_FragColor=vec4(c,uK*(.8+.2*rim));';
  const geos = {}; for (const k in HALF) { const p = HALF[k], s = new THREE.Shape([...p, ...p.slice(1, -1).reverse().map(([x, y]) => [-x, y])].map((q) => new THREE.Vector2(...q))); geos[k] = new THREE.ExtrudeGeometry(s, { depth: 0.004, bevelThickness: 0.012, bevelSize: 0.008, bevelSegments: 1, steps: 1 }).translate(0, 0, -0.002); }
  const big = new THREE.Mesh(geos.sword, mat('', blade)), smallMat = mat('', blade), small = Array.from({ length: N }, () => new THREE.Mesh(geos.sword, smallMat));
  const rune = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), mat('', `float r=length(vO.xz), a=atan(vO.z,vO.x), w=.008; if(r>1.) discard; float k=smoothstep(w*2.,w,abs(r-.96))+smoothstep(w*2.,w,abs(r-.8))+smoothstep(w*2.,w,abs(r-.42));
    float b=a+uT*.6; k+=step(.83,r)*step(r,.93)*step(.45,fract(b*30./6.2832))*step(.3,fract(b*7./6.2832))*.8; for(int i=0;i<2;i++){ float m=mod(a-uT*(i==0?.4:-.4),2.0944)-1.0472; k+=smoothstep(w*2.,w,abs(r*cos(m)-.4))*step(r,.8); }
    gl_FragColor=vec4(uC*(k*2.4+pow(1.-r,2.)*.8)*uK,1.);`, { blending: THREE.AdditiveBlending }));
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 48, 1, true).translate(0, 0.5, 0), mat('', 'float f=pow(abs(dot(normalize(vN),normalize(vV))),1.5), s=.7+.3*sin(atan(vO.z,vO.x)*9.+vO.y*20.-uT*16.); gl_FragColor=vec4(mix(uC,vec3(1.),f*.6)*f*s*(1.-vO.y)*2.2*uK,1.);', { blending: THREE.AdditiveBlending }));
  const waves = [0, 1, 2].map(() => new THREE.Mesh(new THREE.RingGeometry(0.7, 1, 72).rotateX(-Math.PI / 2), mat('', 'float r=length(vO.xz); gl_FragColor=vec4(mix(uC,vec3(1.),.35)*smoothstep(.7,1.,r)*2.*uK,1.);', { blending: THREE.AdditiveBlending })));
  group.add(big, ...small, rune, pillar, ...waves); for (const m of group.children) { m.frustumCulled = false; m.renderOrder = 12; } group.visible = false; G.scene.add(group);

  const p0 = V(), top = V(), c = V(), f = V(), s = V(), hero = V(), cam = V(), look = V(), x = V(), from = Array.from({ length: N }, V), to = Array.from({ length: N }, V);
  let e = null, done = null, t = 0, hit = false, cue = 0, fallen = 0, H = 10;
  const at = (o, a, b, y) => o.copy(c).addScaledVector(f, a).addScaledVector(s, b).setY(c.y + y); // measured from the boss: toward the hero's side, sideways, up
  const sfx = (n, volume = 1) => G.audio.play(n, { pos: c, volume }), burst = (k, p, scale, count) => G.vfx.burst(k, p, { scale, count, color: k === 'explosion' || k === 'stone' || k === 'dust' ? undefined : u.uC.value.clone() });
  const CUES = [
    [0, () => { G.player.model.play('charge', 30); sfx('aegis'); burst('levelup', p0, 1); }], [0.7, () => { burst('magic', p0, 2.4, 60); sfx('levelup', 0.7); }],
    [T.leap, () => { burst('nova', p0, 1.5); burst('slam', p0, 2); sfx('jump'); sfx('slam'); G.vfx.shake(0.4, 0.4); }],
    [T.apex, () => { sfx('nova'); burst('magic', top, 4, 70); }], [2.5, () => { sfx('wave'); G.vfx.shake(0.15, 0.8); }],
    [T.dive, () => { G.player.model.play('heavy', 0.7); sfx('swing_heavy'); sfx('boss_roar', 0.5); }],
    [T.hit, strike], [T.hit + 0.35, () => { burst('explosion', x.copy(c).setY(c.y + 2.5), 3.4); sfx('explosion', 0.7); }],
    [T.hit + 0.5, () => { at(hero, 0, 0, 0); G.player.model.play('land', 0.9); }], [T.hit + 1.35, () => G.player.model.play('flourish', 1.6)],
  ];
  function strike() {
    if (hit) return; hit = true; burst('explosion', x.copy(c).setY(c.y + 1), 4); burst('nova', c, 4); burst('slam', c, 4); burst('stone', c, 3, 80); burst('crit', x, 4); for (const n of ['explosion', 'slam', 'nova', 'crit']) sfx(n);
    G.vfx.shake(1.1, 1.1); G.enemies.finish(e);
  }
  function play(boss, fn) {
    e = boss; done = fn; t = cue = fallen = 0; hit = false; c.copy(e.pos); f.subVectors(G.player.pos, c).setY(0); if (f.lengthSq() < 0.1) f.set(0, 0, 1); f.normalize();
    const A = G.level.boss.arena, D = e.radius + 5; if (Math.hypot(c.x + f.x * D - A.center.x, c.z + f.z * D - A.center.z) > A.radius - 1) f.subVectors(A.center, c).setY(0).normalize(); // land inside the arena
    s.set(f.z, 0, -f.x); at(p0, D, 0, 0); p0.y = G.physics.groundAt(p0.x, p0.z, c.y + 1.5, 0.3).y; H = Math.max(11, e.height * 1.5 + 6); at(top, 3, 0, H); hero.copy(p0);
    const st = G.player.model.state, el = ELEMENTS[st.element]; if (el) u.uC.value.set(el.color); else u.uC.value.copy(G.player.model.uniforms.uA.value); const m = Math.max(u.uC.value.r, u.uC.value.g, u.uC.value.b, 0.01); u.uC.value.multiplyScalar(1.1 / m);
    big.geometry = geos[st.kind] || geos.sword; for (let i = 0; i < N; i++) { // a fan of blades behind the hero, each with its own mark around the boss
      const a = lerp(-1.75, 1.75, (i % 9) / 8), r = i < 9 ? 5 : 7.2; at(from[i], 5.5 + (i < 9 ? 0 : 1.5), Math.sin(a) * r, H + Math.cos(a) * r * 0.8 + 1.5); const b = i * 2.4, q = Math.sqrt((i + 0.5) / N) * (e.radius + 3); at(to[i], Math.cos(b) * q, Math.sin(b) * q, 0.4);
      small[i].geometry = big.geometry;
    }
    group.visible = true; G.ui.cinema(true); update(0);
  }
  const M = new THREE.Matrix4(), ax = V(), ay = V(), az = V(); // blades always show the camera their flat side, give or take the roll
  const aimBlade = (m, tip, dir, len, roll = 0) => { ay.copy(dir).negate().normalize(); az.subVectors(G.camera.position, tip); ax.crossVectors(ay, az).normalize(); az.crossVectors(ax, ay); m.position.copy(tip); m.quaternion.setFromRotationMatrix(M.makeBasis(ax, ay, az)); m.rotateY(roll); m.scale.setScalar(len); };
  function end() { strike(); group.visible = false; G.render.dim(0); G.ui.cinema(false); G.player.puppet(0, p0, Math.atan2(-f.x, -f.z)); G.player.takeCamera(e); const fn = done; done = null; fn(); }
  function update(dt) {
    if (t > 0.3 && (G.input.pressed('jump') || G.input.pressed('pause'))) { end(); return; }
    const freeze = t > T.hit + 0.02 && t < T.hit + 0.12 ? 0.35 : 1; t += dt * freeze; u.uT.value = t; while (cue < CUES.length && t >= CUES[cue][0]) CUES[cue++][1]();
    const k = (a, b) => smoothstep(0, 1, Math.min(1, Math.max(0, (t - a) / (b - a)))), kb = k(T.hit, T.hit + 0.9), over = k(T.hit, T.end); let yaw = Math.atan2(-f.x, -f.z), slow = 1;
    if (t >= T.leap && t < T.dive) { const q = k(T.leap, T.apex + 0.25); hero.lerpVectors(p0, top, 1 - (1 - q) ** 2); hero.y += k(T.apex, T.dive) * 1.2; slow = t > T.apex ? 0.4 : 1; }
    else if (t >= T.dive && t < T.hit) { const q = (t - T.dive) / (T.hit - T.dive); at(x, 1.4, 0, 1.2); hero.copy(top).setY(top.y + 1.2).lerp(x, q * q); }
    else if (t >= T.hit + 0.5) { hero.copy(p0); yaw += Math.PI; } // walks out of the blast without looking back
    else if (t >= T.hit) at(hero, 1.4, 0, 0.2);
    G.player.puppet(dt * slow, hero, yaw);
    // the blades: they form at the top, rain down one by one, then the great one follows
    const form = k(T.apex, 2.7); smallMat.uniforms.uK.value = 1; for (let i = 0; i < N; i++) {
      const go = T.rain + i * 0.05, q = Math.min(1, Math.max(0, (t - go) / 0.17)), m = small[i]; m.visible = form > 0 && t < T.hit; if (!m.visible) continue;
      x.copy(from[i]).lerp(to[i], q * q); if (!q) x.y += Math.sin(t * 5 + i) * 0.12; look.subVectors(to[i], from[i]); const len = 3.2 * Math.min(1, Math.max(0, form * 2 - (i % 9) / 9)) + 0.001; aimBlade(m, x.clone(), look.clone(), len, Math.sin(i * 7) * 0.7);
      if (q === 1 && fallen === i) { fallen++; burst('crit', to[i], 1.2); burst('spark', to[i], 1.6); if (i % 2 === 0) sfx('hit_metal', 0.7); G.vfx.shake(0.28, 0.15); e.model.hitFlash(); }
    }
    big.visible = t > 2 && kb < 1; big.material.uniforms.uK.value = k(2, 2.6) * (1 - kb); at(look, -0.35, 0, -1); look.setY(0).normalize().setY(-1.6);
    const len = 13 * k(2, 3) + 0.001; x.copy(hero).addScaledVector(look.clone().normalize(), t < T.dive ? 1.5 - 5.5 * (1 - k(2, 3)) : 5); if (t >= T.hit) at(x, 0.3, 0, -1.2); if (t < T.dive) x.y += 3; aimBlade(big, x.clone(), look.clone(), len, 0.25);
    // light on the ground, the pillar and the rings
    const first = t < T.hit; rune.position.copy(first ? p0 : c).y += 0.08; rune.scale.setScalar(first ? 0.1 + 4 * k(0, 0.7) : 2 + 9 * kb); rune.material.uniforms.uK.value = first ? 1 - k(1.6, 2.6) : 1 - over;
    pillar.position.copy(first ? p0 : c); pillar.scale.set(first ? 1.5 * k(0.3, 1.1) + 0.01 : 1 + 4.5 * k(T.hit, T.hit + 0.3), first ? 16 : 60, first ? 1.5 * k(0.3, 1.1) + 0.01 : 1 + 4.5 * k(T.hit, T.hit + 0.3)); pillar.material.uniforms.uK.value = first ? 0.35 * k(0.3, 1.1) * (1 - k(1.5, 2.1)) : 1.1 * (1 - k(T.hit + 0.3, T.hit + 1.3));
    waves.forEach((w, i) => { const q = Math.min(1, Math.max(0, (t - T.hit - i * 0.16) / 0.9)); w.visible = q > 0 && q < 1; w.position.copy(c).y += 0.3 + i * 0.7; w.scale.setScalar(1 + 26 * (1 - (1 - q) ** 2)); w.material.uniforms.uK.value = 1 - q; });
    G.render.dim(first ? 0.74 * k(0.1, 1) : 0.74 * (1 - k(T.hit, T.hit + 0.5)));
    e.model.setLocomotion(0); e.model.update(dt * slow);
    shot(k); if (t >= T.end) end();
  }
  function shot(k) {
    const D = e.radius + 5; let fov = 45;
    if (t < T.leap) { const q = k(0, T.leap); at(cam, D - lerp(2.9, 2.2, q), lerp(1.7, -0.5, q), lerp(0.4, 1.0, q)); look.copy(p0).y += 1.25; fov = 40; }
    else if (t < T.apex) { at(cam, D + 4, 3, lerp(0.7, H * 0.55, k(T.leap, T.apex))); look.copy(hero).y += 1; fov = 58; }
    else if (t < T.rain) { const q = k(T.apex, T.rain); at(cam, lerp(-0.4, -3.2, q), lerp(1.6, 0.6, q), H - lerp(0.5, 3, q)); at(look, 3, 0, H + lerp(1.4, 2.7, q)); fov = lerp(56, 78, q); }
    else if (t < T.dive - 0.1) { const q = k(T.rain, T.dive); at(cam, lerp(7, 5.5, q) + e.radius, lerp(-8, -6.5, q), 2.2); at(look, 0, 0, e.height * 0.45 + 0.8); fov = 58; }
    else if (t < T.hit + 0.75) { at(cam, 6, 13 + e.radius, 3); at(look, 0.5, 0, lerp(H * 0.62, 4, k(T.dive, T.hit))); fov = 66; }
    else { const q = k(T.hit + 0.75, T.end); at(cam, D + lerp(3.2, 4.4, q), lerp(1.1, 0.5, q), 0.75); look.copy(p0).y += lerp(1.5, 1.7, q); fov = 50; }
    const d = x.subVectors(cam, look).length(), wall = G.physics.raycast(look, x.divideScalar(d), d + 0.3, true); if (wall) cam.copy(look).addScaledVector(x, Math.max(1.2, wall.dist - 0.3)); cam.y = Math.max(cam.y, G.physics.heightAt(cam.x, cam.z) + 0.3);
    const C = G.camera; C.position.copy(cam); if (G.settings.shake !== false) C.position.add(G.vfx.shakeOffset); C.up.set(0, 1, 0); C.lookAt(look); C.fov = fov; C.updateProjectionMatrix(); C.updateMatrixWorld();
  }
  return { play, update, get on() { return !!done; }, get speed() { return t > T.apex && t < T.rain ? 0.5 : 1; } };
}
