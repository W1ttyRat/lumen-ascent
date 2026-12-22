import * as THREE from 'three';
import { createEvents } from './events.js';
import { createPhysics } from './physics.js';
import { createTextures } from './textures.js';
import { createRender } from './render.js';
import { createVfx } from './vfx.js';
import { createAudio } from './audio.js';
import { createRpg } from './rpg.js';
import { createSetPowers } from './sets.js';
import { createUi } from './ui.js';
import { createInput } from './input.js';
import { createEnemies } from './enemies.js';
import { createPlayer } from './player.js';
import { createHero } from './hero.js';
import { createWorld } from './world.js';
import { createArena } from './arena.js';
import { createPreview } from './preview.js';
import { createFinisher } from './finisher.js';
import { createTiming } from './timing.js';
import { createFatality } from './fatality.js';
import { createDuel } from './duel.js';
import { scatter } from './scatter.js';
import { createCutscene } from './cutscene.js';
import { createLevel as level1 } from './levels/level1.js';
import { createLevel as level2 } from './levels/level2.js';
import { createLevel as level3 } from './levels/level3.js';
import { createLevel as level4 } from './levels/level4.js';
import { createLevel as level5 } from './levels/level5.js';
import { createLevel as level6 } from './levels/level6.js';
import { createLevel as level7 } from './levels/level7.js';
import { createLevel as level8 } from './levels/level8.js';
import { createLevel as level9 } from './levels/level9.js';
import { createLevel as level10 } from './levels/level10.js';
import { clamp, noise2 } from './util.js';

const LEVELS = [level1, level2, level3, level4, level5, level6, level7, level8, level9, level10];
const SETTINGS_KEY = 'lumen-ascent-settings';
const frame = () => new Promise((r) => { const t = setTimeout(r, 120); requestAnimationFrame(() => { clearTimeout(t); setTimeout(r, 0); }); });

function loadSettings() {
  const d = { quality: 'medium', master: 0.8, music: 0.55, sfx: 0.85, sensitivity: 1, invertY: false, shake: true };
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
    for (const k in d) if (typeof s[k] === typeof d[k]) d[k] = s[k];
  } catch { /* storage unavailable */ }
  if (!['low', 'medium', 'high'].includes(d.quality)) d.quality = 'medium';
  return d;
}

async function boot() {
  const canvas = document.createElement('canvas'); canvas.id = 'game'; canvas.tabIndex = -1; document.body.prepend(canvas);
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); } catch {
    document.getElementById('boot').textContent = 'This game needs WebGL 2. Turn on hardware acceleration in the browser settings, then reload.'; return;
  }
  renderer.setSize(innerWidth, innerHeight);
  const G = window.__G = {
    scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 1200), renderer,
    events: createEvents(), physics: createPhysics(), settings: loadSettings(), state: 'menu', time: 0, dt: 0, level: null, levelIndex: 0, timeScale: 1,
  };
  G.scene.add(G.camera);
  G.tex = createTextures(renderer);
  G.render = createRender(G);
  G.rpg = createRpg(G);
  G.vfx = createVfx(G);
  G.audio = createAudio(G);
  G.input = createInput(canvas, G);
  G.ui = createUi(G);
  G.preview = createPreview(G);
  G.enemies = createEnemies(G);
  G.player = createPlayer(G);
  const arena = G.arena = createArena(G), world = G.world = createWorld(G), cutscene = createCutscene(G), finisher = createFinisher(G), timing = createTiming(G), fatality = createFatality(G), duel = createDuel(G), powers = createSetPowers(G);
  const run = { time: 0, kills: 0, xp: 0, gold: 0 };
  let menu = null, loading = false, panel = null, bossDead = 0, deadT = 0;

  /* ---------- title scene ---------- */
  function buildMenu() {
    const group = new THREE.Group(), g = new THREE.PlaneGeometry(260, 260, 130, 130).rotateX(-Math.PI / 2), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const wx = p.getX(i) / 130, wz = p.getZ(i) / 130, x = wx * (0.12 + 0.88 * wx * wx) * 130, z = wz * (0.12 + 0.88 * wz * wz) * 130, r = Math.hypot(x, z); // dense near the hero
      p.setX(i, x); p.setZ(i, z);
      p.setY(i, -(clamp((r - 3) / 7) ** 1.5) * 7 + noise2(x * 0.7, z * 0.7) * 0.12 * clamp((r - 0.8) / 2) + noise2(x * 0.09, z * 0.09) * 3 * clamp((r - 4) / 8) + clamp((r - 45) / 70) * (22 + 26 * Math.abs(noise2(x * 0.03 + 5, z * 0.03))));
    }
    g.computeVertexNormals();
    const ground = new THREE.Mesh(g, G.tex.terrain({ base: 'snow', slope: 'snowrock', scale: 0.2 })); ground.receiveShadow = true; group.add(ground);
    const hero = createHero(G); hero.setSkin(G.rpg.skin); hero.object.rotation.y = 0.35; group.add(hero.object);
    return { group, hero };
  }
  function toMenu() {
    unloadLevel();
    G.state = 'menu'; menu ??= buildMenu(); if (!menu.group.parent) G.scene.add(menu.group);
    menu.hero.setSkin(G.rpg.skin); G.player.model.object.visible = false;
    G.render.applyEnv({
      sky: { top: '#071433', horizon: '#3d6d8f', bottom: '#0c1626', sunColor: '#cfe2ff', sunSize: 0.6, clouds: 0.35, cloudColor: '#7f9cc4', stars: 1, aurora: 1 },
      sunDir: new THREE.Vector3(0.5, 0.45, 0.7).normalize(), sunColor: '#b9d4ff', sunIntensity: 2.4, hemiSky: '#5d86c4', hemiGround: '#26344a', hemiIntensity: 0.8, envIntensity: 0.7,
      fogColor: '#24425e', fogDensity: 0.009, exposure: 1.05, bloom: { strength: 0.5, radius: 0.6, threshold: 0.95 }, grade: { tint: '#ffffff', saturation: 1.08, contrast: 1.05, vignette: 0.35 }, ambient: 'snow',
    });
    G.vfx.ambient('snow'); G.audio.music('menu'); G.audio.ambience(null); G.input.enabled = false; G.input.unlock();
    G.ui.boss(null); G.ui.show('title');
  }

  /* ---------- levels ---------- */
  function unloadLevel() {
    G.enemies.clear(); G.vfx.clear(); world.clear(); arena.clear(); G.ui.boss(null); G.ui.prompt(null);
    const l = G.level; if (!l) return;
    G.scene.remove(l.group); l.dispose?.(); l.group.traverse((o) => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); });
    G.level = null;
  }
  async function startLevel(index) {
    if (loading) return; loading = true;
    try {
      G.state = 'loading'; panel = null; G.audio.music(null); G.ui.show('loading'); G.ui.setLoading(0.05, 'Clearing the path'); await frame(); await frame();
      unloadLevel(); if (menu?.group.parent) G.scene.remove(menu.group);
      G.levelIndex = clamp(index | 0, 0, LEVELS.length - 1);
      G.ui.setLoading(0.15, 'Raising mountains'); await frame();
      const level = await LEVELS[G.levelIndex](G); G.level = level;
      G.scene.add(level.group); G.physics.setLevel(level); scatter(G, level);
      G.ui.setLoading(0.6, 'Lighting the sky'); await frame();
      G.render.applyEnv(level.env); world.load(level); arena.load(level);
      G.ui.setLoading(0.7, 'Waking the enemy'); await frame();
      G.enemies.spawnLevel(level); G.player.model.object.visible = true; G.player.spawn(level.spawn.pos, level.spawn.yaw); G.player.restore(); G.player.updateCamera(0.016);
      G.vfx.ambient(level.env.ambient || null);
      G.ui.setLoading(0.85, 'Forging light'); await frame();
      level.update?.(0.016, G.time, G.player.pos);
      try { await Promise.race([G.render.compile(), new Promise((r) => setTimeout(r, 15000))]); } catch (e) { console.warn('precompile skipped', e); }
      G.render.update(0.016); G.render.draw();
      G.ui.setLoading(1, 'Ready'); await frame();
      Object.assign(run, { time: 0, kills: 0, xp: 0, gold: 0 }); bossDead = 0; deadT = 0;
      G.audio.music(level.music); G.audio.ambience(level.music);
      G.state = 'playing'; G.input.enabled = true; G.ui.show('hud'); G.ui.banner(level.name, level.subtitle); G.enemies.calm(6); G.input.lock();
    } catch (e) {
      console.error('level failed to load', e); G.ui.toast('This level failed to load. Try again from the menu.', 'error'); loading = false; toMenu(); return;
    }
    loading = false;
  }

  /* ---------- state changes ---------- */
  function resume() { if (!G.level || G.state === 'dead') return; panel = null; G.state = 'playing'; G.input.enabled = true; G.ui.show('hud'); G.input.lock(); }
  function pause() { if (G.state !== 'playing') return; G.state = 'paused'; G.input.unlock(); G.ui.show('pause'); }
  function togglePanel(name) {
    if (G.state === 'panel' && panel === name) return resume();
    if (G.state !== 'playing' && G.state !== 'panel') return;
    panel = name; G.state = 'panel'; G.input.unlock(); G.ui.show(name);
  }
  const E = G.events;
  E.on('ui:newgame', () => { G.rpg.reset(); startLevel(0); });
  E.on('ui:continue', () => { G.rpg.load(); startLevel(G.rpg.progress.unlockedLevel); });
  E.on('ui:startlevel', ({ index }) => { if (index <= G.rpg.progress.unlockedLevel) startLevel(index); });
  E.on('ui:resume', resume); E.on('ui:closepanel', resume); E.on('ui:pause', pause);
  E.on('ui:quit', () => { G.rpg.save(); toMenu(); });
  E.on('ui:merchant', () => togglePanel('merchant'));
  E.on('ui:nextlevel', () => (G.levelIndex + 1 < LEVELS.length ? startLevel(G.levelIndex + 1) : toMenu()));
  E.on('ui:respawn', () => {
    if (!G.level) return;
    const c = world.checkpoint; G.enemies.resetBoss(); G.enemies.respawnNonBoss(); G.enemies.calm(3); G.vfx.clear(); G.vfx.ambient(G.level.env.ambient || null);
    G.ui.boss(null); G.audio.music(G.level.music); G.player.spawn(c ? c.pos : G.level.spawn.pos, G.level.spawn.yaw); G.player.restore(); deadT = 0; G.state = 'paused'; resume();
  });
  E.on('ui:settings', ({ settings }) => {
    Object.assign(G.settings, settings); G.audio.setVolumes(G.settings); G.render.setQuality(G.settings.quality);
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(G.settings)); } catch { /* storage unavailable */ }
  });
  E.on('skin', () => menu?.hero.setSkin(G.rpg.skin));
  E.on('enemy:death', ({ xp = 0, gold = 0 }) => { run.kills++; run.xp += xp; run.gold += gold; });
  E.on('player:death', () => { G.state = 'dead'; deadT = 1.8; });
  let bossSeen = null; // the level whose entrance has been shown: a retry goes straight to the fight
  E.on('boss:start', ({ boss }) => {
    G.audio.music('boss'); if (bossSeen === G.level || G.state !== 'playing') { G.ui.boss(boss); return; }
    bossSeen = G.level; G.state = 'cutscene'; G.ui.show(null);
    cutscene.play(boss, () => { G.state = 'playing'; G.ui.show('hud'); G.ui.boss(boss); });
  });
  E.on('enemy:finish', ({ enemy }) => {
    if (G.state !== 'playing') return; G.state = 'cutscene'; G.ui.show(null); fatality.play(enemy, () => { G.state = 'playing'; G.ui.show('hud'); });
  });
  E.on('boss:finish', ({ boss }) => {
    if (G.state !== 'playing') return; G.state = 'timing';
    timing.play(boss, (hit) => { // one try: miss it and the boss gets back up
      if (!hit) { G.state = 'playing'; G.ui.banner('Missed', `${boss.name} gets back up`); G.enemies.rise(boss); return; }
      G.state = 'cutscene'; G.ui.show(null); finisher.play(boss, () => { G.state = 'playing'; G.ui.show('hud'); G.ui.boss(boss); G.enemies.rise(boss); });
    });
  });
  E.on('boss:heir', ({ boss }) => { // something bigger eats the boss and takes its place
    const h = G.enemies.heir(boss), go = () => { G.enemies.succeed(boss, h); G.audio.music('boss'); G.ui.boss(h); };
    if (G.state !== 'playing') { h.hidden = false; go(); return; }
    G.audio.music(null); G.ui.boss(null); G.state = 'cutscene'; G.ui.show(null); duel.play(boss, h, () => { G.state = 'playing'; G.ui.show('hud'); go(); });
  });
  E.on('boss:down', () => G.ui.banner('Brought to its knees', 'Get close and finish it'));
  E.on('boss:death', ({ boss }) => {
    G.ui.boss(null); G.audio.music(null); if (G.state !== 'playing') { bossDead = 4.5; return; } // both fell at once: no cutscene
    G.state = 'cutscene'; G.ui.show(null); cutscene.play(boss, completeLevel, true);
  });
  function completeLevel() {
    const pr = G.rpg.progress, i = G.levelIndex, last = i === LEVELS.length - 1;
    if (!pr.cleared.includes(i)) pr.cleared.push(i);
    pr.unlockedLevel = Math.max(pr.unlockedLevel, Math.min(i + 1, LEVELS.length - 1));
    for (const s of G.rpg.skins) if (s.clear <= i) G.rpg.unlockSkin(s.id);
    G.rpg.save(); G.input.unlock(); G.ui.levelSummary({ name: G.level.name, ...run });
    G.state = last ? 'victory' : 'levelcomplete'; G.ui.show(G.state); G.audio.music('victory');
  }

  /* ---------- objective ---------- */
  let wp = 0, objT = 0;
  function objective(dt) {
    objT -= dt; if (objT > 0) return; objT = 0.5;
    const b = G.enemies.list.find((e) => e.isBoss);
    G.ui.objective(world.quest.text ? world.quest.text : !b || !b.alive ? 'The summit is yours' : G.player.pos.distanceTo(b.pos) < 45 ? `Defeat ${b.name}` : `Climb to ${G.level.summit || 'the summit'}`);
  }

  /* ---------- loop ---------- */
  function step(dt) {
    G.dt = dt; const s = G.state; if (s !== 'paused' && s !== 'panel') G.time += dt; // moving platforms run on this clock, so it stops with the hero
    if (G.input.enabled || s === 'panel' || s === 'paused') {
      if (G.input.pressed('pause')) { if (s === 'playing') pause(); else if (s === 'paused' || s === 'panel') resume(); }
      else if (G.input.pressed('inventory')) togglePanel('inventory');
      else if (G.input.pressed('skills')) togglePanel('skills');
    }
    if (G.state === 'playing' || G.state === 'dead') {
      if (G.state === 'playing') run.time += dt;
      G.level.update?.(dt, G.time, G.player.pos);
      G.player.update(dt); G.enemies.update(dt);
      if (G.state === 'playing') { world.update(dt); powers.update(dt); objective(dt); }
      G.vfx.update(dt); if (G.state !== 'cutscene') G.player.updateCamera(dt);
      if (deadT > 0 && (deadT -= dt) <= 0) { G.input.unlock(); G.ui.show('death'); }
      if (bossDead > 0 && G.state === 'playing' && (bossDead -= dt) <= 0) completeLevel();
    } else if (s === 'timing') { timing.update(dt); G.vfx.update(dt * 0.3); if (G.state === 'timing') G.player.updateCamera(dt);
    } else if (G.state === 'cutscene') {
      G.level.update?.(dt, G.time, G.player.pos); const show = duel.on ? duel : fatality.on ? fatality : finisher.on ? finisher : cutscene; show.update(dt); G.vfx.update(dt * show.speed);
    } else if (s === 'menu' && menu) {
      const a = Math.sin(G.time * 0.12) * 0.35 + 0.25, wide = innerWidth > 900;
      G.camera.fov = 38; G.camera.updateProjectionMatrix();
      G.camera.position.set(Math.sin(a) * 4.3, 1.1, Math.cos(a) * 4.3); G.camera.lookAt(0, 1.05, 0);
      if (wide) G.camera.translateX(-0.95);
      menu.hero.setLocomotion(0); menu.hero.update(dt); G.vfx.update(dt);
    } else if (s === 'levelcomplete' || s === 'victory') { G.player.model.update(dt); G.vfx.update(dt); }
    if (G.level && s !== 'paused' && s !== 'panel') arena.update(dt); G.render.update(dt); G.audio.update(dt); G.ui.update(dt);
  }
  let last = performance.now();
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = clamp((now - last) / 1000, 0.001, 0.05); last = now;
    if (loading || G.manual) return;
    try { step(dt); G.render.draw(); } catch (e) { if (!loop.err) { loop.err = 1; console.error('frame failed', e); setTimeout(() => (loop.err = 0), 2000); } }
    G.input.endFrame();
  }
  addEventListener('resize', () => { G.camera.aspect = innerWidth / innerHeight; G.camera.updateProjectionMatrix(); G.render.resize(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => G.audio.unlock(), { once: true });
  Object.assign(G, { startLevel, toMenu, step, completeLevel, run });
  G.audio.setVolumes(G.settings); G.render.setQuality(G.settings.quality);
  await frame(); toMenu(); document.getElementById('boot')?.remove();
  requestAnimationFrame(loop); window.READY = true;
}
boot().catch((e) => { console.error(e); const b = document.getElementById('boot'); if (b) b.textContent = 'The game could not start: ' + e.message; });
