// Live hero for the inventory: the same model as in the game, lit and breathing, painted onto a small 2D canvas.
import * as THREE from 'three';
import { createHero } from './hero.js';

export function createPreview(G) {
  let S = null, spin = 0, idle = 5, look = '';
  function build() {
    const scene = new THREE.Scene(), hero = createHero(G), camera = new THREE.PerspectiveCamera(25, 0.8, 0.1, 40), rim = new THREE.DirectionalLight(0x46f0e0, 5), back = new THREE.DirectionalLight(0x7fb0ff, 2.6), key = new THREE.DirectionalLight(0xffe6c4, 3.6);
    key.position.set(2.2, 3.2, 3.4); rim.position.set(-3, 2.2, -2.4); back.position.set(3.2, 1.6, -2.8); hero.object.traverse((o) => { o.castShadow = o.receiveShadow = false; });
    const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d'), a = g.createRadialGradient(64, 110, 6, 64, 120, 150); a.addColorStop(0, '#2b4350'); a.addColorStop(0.45, '#16222b'); a.addColorStop(1, '#0c1116'); g.fillStyle = a; g.fillRect(0, 0, 128, 256);
    scene.background = new THREE.CanvasTexture(c); scene.background.colorSpace = THREE.SRGBColorSpace;
    const floor = new THREE.Mesh(new THREE.CircleGeometry(0.95, 48).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uC: { value: new THREE.Color() }, uT: { value: 0 } }, vertexShader: 'varying vec2 vP; void main(){ vP=position.xz/.95; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform vec3 uC; uniform float uT; varying vec2 vP; void main(){ float r=length(vP), a=atan(vP.y,vP.x)+uT*.15; float ring=smoothstep(.03,0.,abs(r-.9))+smoothstep(.015,0.,abs(r-.78))*.6+smoothstep(.05,0.,abs(r-.84))*step(.6,fract(a*24./6.2832)); float shade=smoothstep(.75,.05,r)*.75; gl_FragColor=vec4(uC*ring*(.75+.25*sin(uT*1.6)),max(ring*.8,shade)); }' }));
    floor.position.y = 0.01; scene.add(hero.object, key, rim, back, new THREE.HemisphereLight(0x9fc4d8, 0x2a2018, 1.1), floor);
    return { scene, hero, camera, rim, floor };
  }
  /** Draws one frame. Must run before the main scene is drawn: it borrows a corner of the same canvas. */
  function draw(canvas, dt) {
    const R = G.renderer, ctx = canvas.getContext('2d'), box = canvas.getBoundingClientRect(); if (!box.width) return;
    S ||= build(); const { hero, scene, camera } = S, st = G.player.model.state, now = [st.skin, st.armor, st.weapon, st.kind, st.element].join();
    if (now !== look) { hero.setSkin(st.skin); hero.setArmorTier(st.armor); hero.setWeaponTier(st.weapon, st.kind, st.element); if (look) idle = 0.15; look = now; }
    if ((idle -= dt) <= 0) { idle = 9 + Math.random() * 5; hero.play('flourish', 3.4); } // looks its weapon over now and then, and after every change
    hero.object.rotation.y = 0.32 + spin; hero.setLocomotion(0); hero.update(dt);
    S.rim.color.copy(hero.uniforms.uA.value); S.floor.material.uniforms.uC.value.copy(hero.uniforms.uA.value).multiplyScalar(1.4); S.floor.material.uniforms.uT.value += dt;
    const buf = R.getDrawingBufferSize(new THREE.Vector2()), k = Math.min(2 * Math.min(devicePixelRatio || 1, 1.5), buf.x / box.width, buf.y / box.height), w = Math.floor(box.width * k), h = Math.floor(box.height * k), pr = R.getPixelRatio();
    const W = Math.round(box.width * Math.min(devicePixelRatio || 1, 1.5)), H = Math.round(box.height * Math.min(devicePixelRatio || 1, 1.5)); if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    camera.aspect = w / h; camera.position.set(0, 1.25, 5.6); camera.lookAt(0, 1.06, 0); camera.updateProjectionMatrix(); scene.environment = G.scene.environment; scene.environmentIntensity = 0.7;
    const view = R.getViewport(new THREE.Vector4()), tone = R.toneMapping, exp = R.toneMappingExposure, target = R.getRenderTarget(), auto = R.autoClear;
    try {
      R.setRenderTarget(null); R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.15; R.autoClear = true; R.setViewport(0, 0, w / pr, h / pr); R.setScissor(0, 0, w / pr, h / pr); R.setScissorTest(true);
      R.render(scene, camera);
      ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none'; ctx.drawImage(R.domElement, 0, buf.y - h, w, h, 0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.55; ctx.filter = `brightness(.75) contrast(2.6) blur(${Math.max(2, W / 60)}px)`; ctx.drawImage(R.domElement, 0, buf.y - h, w, h, 0, 0, W, H); ctx.globalAlpha = 1; ctx.filter = 'none'; // the glow the game gets from its bloom pass
    } finally { R.setScissorTest(false); R.setViewport(view); R.toneMapping = tone; R.toneMappingExposure = exp; R.autoClear = auto; R.setRenderTarget(target); }
  }
  return { draw, turn(a) { spin += a; }, face() { spin = 0; } };
}
