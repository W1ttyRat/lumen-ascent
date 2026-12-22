# LUMEN ASCENT — architecture contract
Third-person 3D action RPG. Three.js r170 (`import * as THREE from 'three'`, addons from `three/addons/...`), ES modules, bundled by esbuild to ONE offline HTML.
Hard rules: NO network fetches, NO external assets: all textures/models/audio are procedural. No eval. No alert/confirm. Units metres, Y up, seconds. Deterministic world layout (seeded rng, never Math.random for layout).
Models/heroes face **+Z** at yaw 0; `rotation.y = yaw`, forward = (sin yaw, 0, cos yaw).
Quality: photoreal-leaning dark-fantasy. PBR MeshStandard/PhysicalMaterial, normal+roughness detail, good silhouettes, layered detail. Avoid toy/low-poly look: bevels, smooth normals, broken-up edges, noise displacement, lathe/extrude/tube shapes, weathering colour variation through vertex colours.
Perf target: 60fps on a mid laptop GPU at 1080p. Merge static geometry (BufferGeometryUtils.mergeGeometries), InstancedMesh for repeats, no per-frame allocations in hot paths, at most 4 PointLights alive per level (no shadows on them); only the sun casts shadows (owned by render.js). Set castShadow/receiveShadow on your meshes. Never add/remove lights at runtime (forces shader recompiles): change intensity instead.

## G — the shared context (built in main.js, passed to every factory)
G = { scene, camera, renderer, events, input, physics, tex, render, vfx, audio, ui, rpg, player, enemies, level, levelIndex, time, dt, state, settings }
- state: 'menu'|'loading'|'playing'|'paused'|'panel'|'dead'|'levelcomplete'|'victory'. Gameplay updates only run in 'playing'.
- settings: {quality:'low'|'medium'|'high', master, music, sfx (0..1), sensitivity (default 1), invertY:false, shake:true}
- events (src/events.js): on(name,fn)->off fn, emit(name,payload)

## Events (payloads)
'enemy:hit' {enemy, amount, crit, pos}  | 'enemy:death' {enemy, xp, gold, pos}  | 'player:hit' {amount, blocked, from} | 'player:death' {} | 'player:heal' {amount}
'player:attack' {kind} | 'player:jump' | 'player:land' {speed} | 'player:dodge' | 'player:step' {surface} | 'player:parry' {pos} | 'player:ability' {id}
'xp' {amount} | 'levelup' {level} | 'loot' {item} | 'gold' {amount} | 'equip' {item, slot} | 'inventory:change' {} | 'checkpoint' {index} | 'boss:start' {boss} | 'boss:phase' {boss, phase} | 'boss:down' {boss} | 'boss:finish' {boss} | 'boss:death' {boss} | 'chest:open' {chest} | 'toast' {text, kind}
'ui:newgame' {} | 'ui:continue' {} | 'ui:startlevel' {index} | 'ui:resume' {} | 'ui:pause' {} | 'ui:respawn' {} | 'ui:nextlevel' {} | 'ui:quit' {} | 'ui:settings' {settings} | 'ui:closepanel' {}

## src/physics.js (DONE, read it) and src/util.js (DONE: rng, noise, clamp, damp ...)
Colliders: box {type:'box', center:Vector3, half:Vector3, yaw} | cylinder {type:'cyl', center, radius, halfH}. `physics.makeBox(...)`/`makeCyl(...)` helpers. Optional `velocity:Vector3` + `dynamic:true` for moving platforms (level mutates center and sets velocity each update). Optional `surface:'stone'|'grass'|'snow'|'wood'|'metal'`, `noCamera:true`.
Characters auto-step up to 0.5 m, so stairs = boxes with rise <= 0.35. Terrain steeper than ~50deg blocks and slides.
Player numbers every level must respect: radius 0.4, height 1.8, run 6.5 m/s, sprint 9, jump apex 1.8 m, (double jump exists as margin, don't require it). Mandatory jumps: rise <= 1.3 m, gap <= 3.2 m edge-to-edge. Platforms at least 2.5 m wide.

## src/textures.js — `createTextures(renderer) -> tex`
tex.get(name) -> cached {map, normalMap, roughnessMap, aoMap?} tileable CanvasTexture/DataTexture sets (512, high-quality 1024), wrap repeat, anisotropy 8. map is SRGBColorSpace.
names: 'rock','mossrock','cliff','grass','forestfloor','dirt','bark','leaf'(alpha),'grassblade'(alpha),'stonebrick','mossbrick','cobble','plaster','wood','snow','ice','snowrock','frostbrick','basalt','lavacrust'(also emissiveMap),'obsidian','darkbrick','metal','darkmetal','gold','leather','cloth','fur','scale','bone','skin'
tex.material(name, opts) -> new MeshStandardMaterial configured (opts: repeat, color, metalness, roughness, normalScale, vertexColors, ... passed through). Texture repeat: maps are cloned when repeat is not 1.
tex.triplanar(name, opts) -> MeshStandardMaterial with world-space triplanar albedo+normal+roughness via onBeforeCompile (opts.scale = tiles per metre; opts.top = second texture name blended on upward faces (moss/snow), opts.topAmount; optional vertexColors). Works with InstancedMesh, shadows, fog. THIS is what levels use for terrain/cliffs/rocks.
tex.terrain({base, slope, extra, scale, ...}) -> terrain material: base on flat, slope texture on steep, `extra` masked by vertex attribute `aMask` (float; paths), with macro-variation to hide tiling.
tex.sprite(name) -> radial/alpha sprites: 'glow','smoke','spark','snowflake','flame','ring','leafp','star','slash'

## src/render.js — `createRender(G) -> render`
render.applyEnv(env) (sky dome, clouds, stars/aurora, sun DirectionalLight w/ shadows following player, hemisphere, fog, PMREM scene.environment, exposure, bloom, grading) ; render.update(dt) ; render.draw() ; render.resize() ; render.setQuality(q) ; render.pulse(kind, amount) for screen effects: 'damage','levelup','heal','shockwave'. render.sun.
## src/vfx.js — `createVfx(G) -> vfx` (GPU-friendly pooled particles)
vfx.update(dt); vfx.clear(); vfx.ambient(kind|null) 'fireflies'|'snow'|'embers' following camera;
vfx.burst(kind, pos, opts) kinds: 'hit','crit','blood','stone','ice','fire','spark','dust','levelup','heal','nova','death','parry','slam','pickup','explosion','magic' opts {color, count, scale, dir}
vfx.trail(baseObj3D, tipObj3D, opts{color,width,life}) -> {start(), stop(), setColor(c), dispose()} ribbon weapon trail
vfx.projectile(kind, opts) -> {object, setPosition(v), dispose()} kinds 'arrow','iceshard','fireball','lumenwave','dawnarrow','planet','rock'
vfx.telegraph({pos, radius, duration, color, shape:'circle'|'cone'|'line', yaw, angle, length}) -> {cancel()} ground warning that fills up
vfx.damageNumber(pos, amount, {crit, kind:'enemy'|'player'|'heal'}); vfx.shake(amount, duration); vfx.shakeOffset (Vector3 the camera adds); vfx.beacon(pos,color)->{setActive(b),dispose()}
## src/audio.js — `createAudio(G) -> audio` WebAudio synth only
audio.unlock() (on first gesture); audio.play(name, {pos, volume, rate}); audio.music('menu'|'forest'|'frost'|'ember'|'boss'|'victory'|null); audio.ambience(same level keys|null); audio.setVolumes({master,music,sfx}); audio.update(dt). It subscribes to events itself for gameplay sounds. Safe when AudioContext missing.
## src/rpg.js — `createRpg(G) -> rpg` (pure logic, no DOM/three)
rpg.level,xp,xpNext,gold,points(attribute),skillPoints,potions,maxPotions ; rpg.attrs {might,vitality,spirit,agility} ; rpg.spendPoint(attr) ; rpg.stats -> cached derived {maxHp,maxEnergy,maxStamina,attack,armor,critChance,critDamage,speed,lifesteal,energyRegen,staminaRegen}
rpg.equipment {weapon,helm,chest,gloves,boots,amulet} ; rpg.inventory [] (max 30) ; rpg.equip(item) ; rpg.unequip(slot) ; rpg.sell(item) ; rpg.compare(item)->[{stat,delta}] ; rpg.rollLoot({level, tier:'common'|'elite'|'boss'|'chest'}) -> item|null ; rpg.addItem(item) ; rpg.addXp(n) ; rpg.addGold(n) ; rpg.usePotion()->healFraction|0 ; rpg.addPotion()
item {id,name,slot,rarity:'common'|'uncommon'|'rare'|'epic'|'legendary'|'mythic',level,stats:{attack?,armor?,maxHp?,critChance?...},visualTier:0..4,desc,value}
rpg.skills [{id,name,desc,maxRank,rank,requires,icon,branch}] ; rpg.learn(id)->bool ; rpg.skillRank(id)
Abilities: 'wave' (key 1: Lumen Wave projectile), 'nova' (key 2: AoE knockback), 'aegis' (key 3: shield + heal), unlocked at start / level 2 / level 4. rpg.abilities {id:{id,name,desc,key,cost,cooldown,unlocked,unlockLevel,mult}} (skills modify them)
Damage: rpg.playerDamage(mult)->{amount,crit} ; rpg.mitigate(rawDamage, attackerLevel)->number ; rpg.enemyStats(type base, level) -> {maxHp,damage,armor,xp,gold}
rpg.skins [{id,name,color,unlocked,desc}] ; rpg.skin ; rpg.setSkin(id) (emits 'skin' {id}) ids: 'aurora'(cyan-teal), 'solar'(gold), 'void'(violet), and the ones in SKINS that carry `clear` (level index), `chest` (first level index that may hide it) or `gold` (price in the vault). What they wear on top (wings, horns, halo) is LOOKS in regalia.js.
Boss arena: arena.js, G.arena {closed, hold(pos, vel), hides(a, b), strike(pos, radius)}. A ring rises at boss.arena.radius while the boss is active and holds the hero in; rocks inside stop projectiles, cones, lines and shock waves, and break after three heavy blows or a charge. They stand up again with each stage.
Quests: the stranger stands near level.spawn and gives the task there, then waits at the sealed wall. QUESTS in quests.js, one entry per level index. The quest takes one climb out of level.climbs and puts it back when done. G.world.quest {text, target, state, skip()}. checklevel.mjs also proves that every quest spot can be reached and that the seal holds.
rpg.progress {unlockedLevel:0..5, cleared:[]} ; rpg.save() ; rpg.load()->bool ; rpg.hasSave() ; rpg.reset() localStorage in try/catch. Autosaves on major changes.
## src/ui.js + src/ui.css — `createUi(G) -> ui`, DOM overlay in #ui
ui.show(screen) 'title'|'levelselect'|'loading'|'hud'|'pause'|'inventory'|'skills'|'settings'|'death'|'levelcomplete'|'victory'|null ; ui.current ; ui.setLoading(frac,text) ; ui.update(dt) ; ui.boss(enemy|null) ; ui.prompt(text|null) ; ui.toast(text,kind) ; ui.banner(title, subtitle) ; ui.objective(text) ; ui.levelSummary({name,time,kills,xp,gold})
Reads G.player.{hp,energy,stamina,shield,cooldowns{id:secondsLeft}} and G.rpg. Damage numbers are vfx's.
## src/input.js — `createInput(domElement, G) -> input`
input.down(action), input.pressed(action) (edge, this frame), input.released(action), input.look {x,y} accumulated mouse radians this frame, input.wheel, input.move {x,y} (-1..1), input.endFrame(), input.lock(), input.unlock(), input.locked, input.enabled. Actions: forward,back,left,right,jump,sprint,dodge,attack,heavy,block,ability1,ability2,ability3,potion,interact,inventory,skills,pause,lockon.
Keys: WASD/arrows, Space jump, Shift (hold sprint, tap <0.2s = dodge) and C dodge, LMB attack, RMB heavy, F block, 1/2/3, Q potion, E interact, I/Tab inventory, K skills, Esc/P pause, T or MMB lock-on. No Ctrl bindings. Pointer lock with drag-to-look fallback if refused. Gamepad supported. Contextmenu suppressed. Clear keys on blur.

## Character model interface (hero + all enemies)
{ object:Object3D (origin at feet), height, radius, muzzle:Object3D|null, play(action, duration), setLocomotion(speed, air?) (m/s, drives idle/walk/run blending & stride rate; air 1 = off the ground: legs still, the dragon flies on its wings), update(dt), hitFlash(), setDissolve(k 0..1), dispose() }
play(): one-shot over `duration` seconds blended over locomotion. **Strike lands at 50% of duration** (first half = readable wind-up, second = follow-through). 'die' holds its last pose. Unknown action -> graceful generic attack.
Enemy actions: attack1, attack2, cast, slam, charge, roar, hit, stagger, spawn, die.
## src/hero.js — `createHero(G)` same interface plus:
setSkin(id), setArmorTier(0..4), setWeaponTier(0..4, kind='sword'|'axe'|'spear'|'hammer', element=null|'fire'|'ice'|'lightning'), weaponBase, weaponTip (Object3D), setPose({grounded, vy, climbing, climbPhase, blocking, sprinting}); actions attack1, attack2, attack3, heavy, cast, nova, dodge, hit, die, land, mantle, parry, drink, levelup; preview(): used standalone in title menu too. setGlow(0..1) intensity.
## src/models/forest.js|frost.js|ember.js — `export const models = { type: (G) => model }`
forest: goblin, archer, brute, boss 'mossking' (stone+root golem ~5m) | frost: wolf, wraith (floating caster), frostguard, boss 'jotunn' (ice giant ~6m) | ember: imp (flying caster), emberknight (shielded), hellhound, boss 'warlord' (winged infernal lord ~5.5m)
## src/enemies.js — `createEnemies(G) -> enemies`
enemies.list ; enemies.spawnLevel(level) ; enemies.update(dt) ; enemies.clear() ; enemies.damageInArc({pos, yaw, range, angle, mult, knockback, stagger, kind}) -> hits ; enemies.damageInRadius({pos, radius, mult, knockback, kind}) ; enemies.damage(enemy, mult, {knockback, dir, kind, stagger}) ; enemies.nearest(pos, maxDist, yaw?, angle?) ; enemies.respawnNonBoss() ; enemies.resetBoss()
enemy {type,name,model,pos,yaw,vel,hp,maxHp,level,alive,isBoss,state,height,radius,phase}
Enemies damage the player only through G.player.takeDamage(rawAmount, {attacker, dir:Vector3, knockback, heavy, unblockable}) -> 'hit'|'blocked'|'parried'|'dodged'
## src/player.js — `createPlayer(G) -> player`
player {pos (feet Vector3), vel, yaw, hp, energy, stamina, shield, alive, model, cooldowns, body} ; spawn(pos,yaw) ; update(dt) ; updateCamera(dt) ; takeDamage(...) ; heal(n) ; kill() ; restore()
## src/levels/level1.js ... level10.js — `export function createLevel(G) -> level` (may be async)
level { name, subtitle, group:Object3D, heightAt(x,z)->y, colliders[], climbs[], spawn:{pos,yaw}, bounds:{minX,maxX,minZ,maxZ}, killY, hazards:[{type:'lava'|'water'|'spikes', test(pos)->bool, dps, instakill?}],
 spawns:[{type,pos,level,patrol?:radius}], boss:{type,pos,level,trigger:{center:Vector3,radius}, arena:{center,radius}}, checkpoints:[{pos,radius}], chests:[{pos,yaw,tier}], potions:[{pos}],
 path:[{pos:Vector3, move:'walk'|'jump'|'climb'}] ordered route spawn->boss (used for objective marker AND by the automatic completability bot: a straight line between consecutive points must be traversable; 'jump' = jump at the previous point toward this one; 'climb' = previous point is at the wall's foot facing it, this one is ~1.2 m past the top edge),
 env (below), music, update(dt,time,playerPos), dispose() }
climbs: {center:Vector3 (centre of the wall face at its BOTTOM), width, height, normal:Vector3 (horizontal unit, pointing out of the wall toward the climber)}. Solid collider behind the face, standable floor at the top (y = center.y+height), nothing blocking within 1.2 m past the edge. Make climbable faces visually obvious (vines / ice axe-holds & ropes / glowing chains).
Levels do NOT add a sun, sky, hemisphere, fog: they give env:
env { sky:{top,horizon,bottom colors, sunColor, sunSize, clouds:0..1, cloudColor, stars:0..1, aurora:0..1}, sunDir:Vector3 (toward the sun), sunColor, sunIntensity, hemiSky, hemiGround, hemiIntensity, envIntensity, fogColor, fogDensity (exp2), heightFog?:{y,density}, exposure, bloom:{strength,radius,threshold}, grade:{tint,saturation,contrast,vignette}, ambient:'fireflies'|'snow'|'embers' }
Terrain heightfield about 200-260 m square; the level is a real ascent of 45-70 m vertical from spawn to boss, by slopes, stairs, jumps AND at least 3 climb walls (6-12 m each), spectacular vistas from the top. 14-20 regular enemies, 3+ checkpoints, 3-4 chests, 5 potions. Spawns must be on open standable ground.

## Testing
`node tools/shot.mjs <entry.js> <out.png> [--w 960 --h 540 --wait ms --eval "js"]` bundles entry (an ES module that builds its own scene) and screenshots it in Chromium with software WebGL; prints console errors. Your page sets `window.READY=true` when drawn. Put test entries in scratch/.
`node tools/checklevel.mjs <1|2|3>` runs the completability bot over your level.

## textures.js is DONE. Extra notes
tex.preload(names,onProgress) async. material opts: physical:true; color/roughness multiply maps; cloth & skin neutral for tinting. triplanar opts: topScale, macro, normalStrength, sharpness, wet, ao; **local:true on moving/rotating objects**. terrain opts: slopeScale, extraScale, slopeStart .82, slopeEnd .6 (normal.y), wet. lavacrust glows as triplanar base or terrain `extra` only. leaf/grassblade are clamped cards, stem at v=0. Wrap an existing onBeforeCompile, don't replace it.

## render.js is DONE. Extra notes
Ready-tuned env objects: the `env` in each level file. Never replace scene.fog/scene.environment or renderer.toneMapping. Keep lava emissiveIntensity ~1.6 (4 blows out). Additive materials: fog:false. Custom ShaderMaterial with fog:true works. Distant mountains come from env.sky.ridges (0 disables). render.pulse(kind, amount, worldPos?).
