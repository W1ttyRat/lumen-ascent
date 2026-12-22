// Chests, potions, hidden loot, the merchant and checkpoints placed by the level data.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createMerchant } from './merchant.js';
import { createQuest } from './quests.js';

function paint(g, hex) {
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const k = 0.85 + 0.15 * Math.sin(i * 12.9); a[i * 3] = c.r * k; a[i * 3 + 1] = c.g * k; a[i * 3 + 2] = c.b * k; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g.index ? g.toNonIndexed() : g;
}
const box = (w, h, d, x, y, z, hex) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
function halfBarrel(r, len, hex, a0 = 0, a1 = Math.PI) {
  return paint(new THREE.CylinderGeometry(r, r, len, 20, 1, false, a0, a1 - a0).rotateZ(Math.PI / 2), hex);
}
let kit = null;
function getKit() {
  if (kit) return kit;
  const wood = '#5b3820', iron = '#3a3d42', gold = '#c49a45';
  const base = [box(1.1, 0.5, 0.7, 0, 0.25, 0, wood)];
  for (const x of [-0.45, 0, 0.45]) base.push(box(0.09, 0.54, 0.75, x, 0.26, 0, iron));
  base.push(box(1.16, 0.07, 0.76, 0, 0.04, 0, iron), box(1.16, 0.06, 0.76, 0, 0.5, 0, gold));
  const lid = [halfBarrel(0.35, 1.1, wood)];
  for (const x of [-0.45, 0, 0.45]) lid.push(halfBarrel(0.375, 0.09, iron).translate(x, 0, 0));
  lid.push(box(0.16, 0.2, 0.07, 0, -0.02, 0.37, gold));
  const lidG = mergeGeometries(lid); lidG.rotateX(0); lidG.translate(0, 0, 0.35);
  const flask = paint(new THREE.LatheGeometry([[0, 0], [0.13, 0.01], [0.17, 0.09], [0.15, 0.19], [0.06, 0.27], [0.055, 0.36], [0.08, 0.37]].map((p) => new THREE.Vector2(...p)), 20), '#ff4a5c');
  const cork = paint(new THREE.CylinderGeometry(0.05, 0.045, 0.09, 10).translate(0, 0.4, 0), '#8a6238');
  kit = {
    base: mergeGeometries(base), lid: lidG, flask: mergeGeometries([flask, cork]),
    sack: mergeGeometries([paint(new THREE.LatheGeometry([[0, 0], [0.17, 0.02], [0.21, 0.12], [0.13, 0.25], [0.05, 0.29], [0.1, 0.35]].map((p) => new THREE.Vector2(...p)), 16), '#8a5a30'), paint(new THREE.TorusGeometry(0.065, 0.02, 6, 14).rotateX(Math.PI / 2).translate(0, 0.285, 0), '#ffce5a')]),
    glow: new THREE.PlaneGeometry(0.95, 0.55).rotateX(-Math.PI / 2),
    chestMat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.35 }),
    flaskMat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.15, metalness: 0, emissive: '#ff2038', emissiveIntensity: 0.9 }),
  };
  return kit;
}

export function createWorld(G) {
  const group = new THREE.Group(); G.scene.add(group);
  let chests = [], potions = [], points = [], loot = [], merchant = null, active = -1;
  const tmp = new THREE.Vector3(), quest = createQuest(G);

  function clear() {
    quest.clear(); group.clear();
    for (const c of chests) c.glowMat.dispose();
    for (const p of points) p.beacon?.dispose?.();
    chests = []; potions = []; points = []; active = -1;
    for (const l of loot) l.glint.material.dispose(); loot = []; merchant = null;
  }
  function load(level) {
    clear(); const k = getKit();
    for (const c of level.chests || []) {
      const o = new THREE.Group(); o.position.copy(c.pos); o.rotation.y = c.yaw || 0;
      const base = new THREE.Mesh(k.base, k.chestMat), hinge = new THREE.Group(), lid = new THREE.Mesh(k.lid, k.chestMat);
      hinge.position.set(0, 0.52, -0.35); hinge.add(lid); lid.castShadow = base.castShadow = base.receiveShadow = true;
      const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.5, 0.5), transparent: true, opacity: 0, depthWrite: false });
      const glow = new THREE.Mesh(k.glow, glowMat); glow.position.y = 0.535; glow.visible = false;
      o.add(base, hinge, glow); group.add(o);
      const collider = G.physics.addCollider(G.physics.makeBox(c.pos.x, c.pos.y + 0.4, c.pos.z, 0.6, 0.42, 0.42, c.yaw || 0, { noCamera: true, surface: 'wood' }));
      chests.push({ ...c, object: o, hinge, glow, glowMat, collider, open: false, t: 0 });
    }
    pickMimics();
    for (const p of level.potions || []) {
      const o = new THREE.Mesh(k.flask, k.flaskMat); o.position.copy(p.pos); group.add(o);
      potions.push({ pos: p.pos, object: o, taken: false });
    }
    for (const pos of level.loot || []) {
      const o = new THREE.Mesh(k.sack, k.chestMat), glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: G.tex.sprite('star'), color: new THREE.Color(2.4, 1.8, 0.8), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      o.position.copy(pos); o.castShadow = true; glint.position.y = 0.45; o.add(glint); group.add(o); loot.push({ pos, object: o, glint, taken: false });
    }
    if (level.merchant) { G.rpg.restock(); merchant = createMerchant(level.merchant); group.add(merchant.object); G.physics.addCollider(G.physics.makeCyl(merchant.pos.x, merchant.pos.y + 0.9, merchant.pos.z, 0.5, 0.9, { noCamera: true })); }
    points = (level.checkpoints || []).map((c) => ({ ...c, beacon: G.vfx.beacon(c.pos, '#5ff2e0') })); quest.load(level);
  }
  /** Which chests are mimics is rolled anew each time a level loads: one or two, up to three on the later levels. Watch the lid: now and then it twitches. */
  function pickMimics() {
    const pool = [...chests]; for (let n = ((G.levelIndex || 0) > 2 ? 2 : 1) + (Math.random() < 0.35); n > 0 && pool.length > 1; n--) pool.splice(Math.floor(Math.random() * pool.length), 1)[0].mimic = true;
  }
  function nearestChest() {
    let best = null, bd = 2.4;
    for (const c of chests) { if (c.open) continue; const d = tmp.subVectors(c.pos, G.player.pos).length(); if (d < bd) { bd = d; best = c; } }
    return best;
  }
  function openChest(c) {
    if (c.mimic) { c.open = true; c.t = 1; c.object.visible = false; c.collider.disabled = true; G.enemies.mimic(c.pos, c.yaw || 0, Math.max(1, G.rpg.level), c.tier === 'epic' ? 2 : 1); return; }
    c.open = true; G.events.emit('chest:open', { chest: c });
    G.vfx.burst('pickup', tmp.copy(c.pos).setY(c.pos.y + 0.8), { color: '#ffd27a' });
    const count = c.tier === 'epic' || c.tier === 'boss' ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const item = G.rpg.rollLoot({ level: Math.max(G.rpg.level, 1), tier: 'chest' });
      if (item) G.rpg.addItem(item);
    }
    G.rpg.chestSkin(c.tier === 'epic' ? 0.35 : 0.12);
    G.rpg.addGold(20 + Math.round(Math.random() * 20) + G.rpg.level * 6);
  }
  /** a forgotten sack: gold, a potion or a piece of gear */
  function takeLoot(l) {
    l.taken = true; l.object.visible = false; const r = Math.random(), item = r < 0.3 && G.rpg.rollLoot({ level: G.rpg.level, tier: 'chest', force: true });
    if (item) G.rpg.addItem(item); else if (r > 0.65 || !G.rpg.addPotion()) G.rpg.addGold(15 + Math.round(Math.random() * 20) + G.rpg.level * 5);
    G.vfx.burst('pickup', tmp.copy(l.pos).setY(l.pos.y + 0.3), { color: '#ffd27a' }); G.audio.play('pickup', { pos: l.pos });
  }
  function update(dt) {
    const p = G.player.pos;
    for (const c of chests) if (c.open && c.t < 1) {
      c.t = Math.min(1, c.t + dt * 1.6); const e = 1 - (1 - c.t) ** 3;
      c.hinge.rotation.x = -1.9 * e; c.glow.visible = true; c.glowMat.opacity = 0.85 * e;
    }
    for (const c of chests) if (c.mimic && !c.open) { const k = (G.time * 0.45 + c.pos.x) % 1; c.hinge.rotation.x = k < 0.12 ? -0.09 * Math.abs(Math.sin(k * 52)) : 0; }
    for (const q of potions) {
      if (q.taken) continue;
      q.object.position.y = q.pos.y + 0.35 + Math.sin(G.time * 2.2 + q.pos.x) * 0.1; q.object.rotation.y += dt * 1.5;
      if (tmp.subVectors(q.pos, p).length() < 1.5 && G.rpg.potions < G.rpg.maxPotions) {
        q.taken = true; q.object.visible = false; G.rpg.addPotion();
        G.vfx.burst('pickup', q.object.position, { color: '#ff6a78' }); G.audio.play('pickup', { pos: q.pos });
      }
    }
    for (const l of loot) if (!l.taken) {
      const k = Math.max(0, Math.sin(G.time * 1.6 + l.pos.x)) ** 12; l.glint.scale.setScalar(0.25 + 0.9 * k); l.glint.material.opacity = 0.25 + 0.75 * k; l.glint.material.rotation = G.time * 0.5;
      if (tmp.subVectors(l.pos, p).length() < 1.4) takeLoot(l);
    }
    merchant?.update(G.time);
    for (let i = active + 1; i < points.length; i++) {
      const c = points[i];
      if (tmp.subVectors(c.pos, p).length() < (c.radius || 3)) {
        points[active]?.beacon?.setActive(false); active = i; c.beacon?.setActive(true);
        G.events.emit('checkpoint', { index: i }); G.player.restore(); G.rpg.save(); break;
      }
    }
    const task = quest.update(dt), c = nearestChest();
    const trade = !c && !task && merchant && tmp.subVectors(merchant.pos, p).length() < 2.8;
    if (G.player.wrapped) { G.ui.prompt({ web: 'Tear the cocoon open', stone: 'Break out of the stone', ice: 'Smash the ice' }[G.player.wrapKind], 'Left click'); return; }
    const down = G.enemies.finishable; if (down) { G.ui.prompt('Execute'); if (G.input.pressed('interact')) G.events.emit('boss:finish', { boss: down }); return; }
    const weak = G.enemies.dazed; if (weak) { G.ui.prompt('Finish it'); if (G.input.pressed('interact')) G.events.emit('enemy:finish', { enemy: weak }); return; }
    G.ui.prompt(c ? 'Open chest' : task ? task.text : trade ? 'Trade with the merchant' : null);
    if ((c || task || trade) && G.input.pressed('interact')) { if (c) openChest(c); else if (task) task.run(); else G.events.emit('ui:merchant', {}); }
  }
  return { load, clear, update, quest, get checkpoint() { return active >= 0 ? points[active] : null }, get chests() { return chests; } };
}
