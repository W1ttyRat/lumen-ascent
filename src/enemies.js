import * as THREE from 'three';
import { clamp, damp, dampAngle, wrapAngle, rng, lerp } from './util.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GRAVITY } from './physics.js';
import { models as forestModels } from './models/forest.js';
import { models as frostModels } from './models/frost.js';
import { models as emberModels } from './models/ember.js';
import { models as desertModels } from './models/desert.js';
import { models as astralModels } from './models/astral.js';
import { models as broodModels } from './models/brood.js';
import { models as foxModels } from './models/fox.js';
import { models as gorgonModels } from './models/gorgon.js';
import { models as arcaneModels } from './models/arcane.js';
import { models as dragonModels } from './models/dragon.js';
import { summitPatterns } from './summitbosses.js';
import { makeVenom, makeBolt, makeMist, makeTwister, makeBeam, makeHole, makeMound, makeWeb, makeThread, makeShadow, makeEgg, makePlanet, makeOrb, disposeFx } from './bossfx.js';

const FACTORIES = { alphahound: (G) => emberModels.hellhound(G), ...forestModels, ...frostModels, ...emberModels, ...desertModels, ...astralModels, ...broodModels, ...foxModels, ...gorgonModels, ...arcaneModels, ...dragonModels };
const V3 = THREE.Vector3;
const SLEEP_DIST = 60, HIDE_DIST = 110;
const MAX_MELEE = 2, MAX_RANGED = 2;
const DEG = Math.PI / 180;
const PLAYER_R = 0.4, PLAYER_H = 1.8;
const MAX_BARS = 32, MAX_WAVES = 6, MAX_SPIKES = 44, ROOT_TIME = 1.5, LEASH = 18, DOWN_TIME = 8, MAX_PUDDLES = 14, PUDDLE_LIFE = 10;

// ───────────────────────────── attack definitions (regular enemies) ─────────────────────────────
// Every strike happens at 50% of `dur`, matching the model animation contract.
const melee = (name, action, dur, reach, arc, mult, o = {}) => ({ kind: 'melee', name, action, dur, reach, arc: arc * DEG, mult, min: 0, max: reach * 0.85 + (o.lunge || 0) * dur * 0.2, w: 1, cd: 0, ...o });
const leap = (name, action, dur, min, max, reach, mult, o = {}) => ({ kind: 'leap', name, action, dur, min, max, reach, arc: 120 * DEG, mult, w: 1, cd: 4, ...o });
const shoot = (name, action, dur, proj, speed, mult, o = {}) => ({ kind: 'shoot', name, action, dur, proj, speed, mult, min: 0, max: 20, count: 1, spread: 0, gravity: 0, w: 1, cd: 0, ranged: true, ...o });
const charge = (name, dur, min, max, speed, mult, o = {}) => ({ kind: 'charge', name, action: 'charge', dur, min, max, speed, mult, w: 1, cd: 7, ...o });
const slam = (name, action, dur, ahead, radius, mult, o = {}) => ({ kind: 'slam', name, action, dur, ahead, radius, mult, min: 0, max: ahead + radius * 0.7, w: 1, cd: 3, heavy: true, ...o });

const TYPES = {
  goblin: { name: 'Goblin Raider', walk: 1.6, run: 4.6, sight: 18, poise: 34, circle: 4, cool: [0.9, 1.7], color: 0x9ad36a, attacks: [
    melee('slash', 'attack1', 0.95, 1.75, 110, 1, { lunge: 2.5, w: 3 }), melee('stab', 'attack2', 1.15, 2.1, 70, 1.25, { lunge: 5, w: 2, knockback: 3 })] },
  archer: { name: 'Goblin Archer', walk: 1.6, run: 4.2, sight: 25, poise: 28, circle: 11, keep: [8, 15], cool: [1.3, 2.2], color: 0xd6c06a, attacks: [
    shoot('arrow', 'attack1', 1.5, 'arrow', 25, 0.9, { min: 3, max: 22, gravity: 4 }), melee('kick', 'attack2', 0.9, 1.6, 100, 0.55, { knockback: 7, cd: 3 })] },
  brute: { name: 'Mire Brute', elite: true, walk: 1.3, run: 3.5, sight: 18, poise: 110, circle: 5, cool: [1.2, 2.0], color: 0xd98a4a, attacks: [
    melee('club', 'attack1', 1.35, 2.7, 150, 1, { w: 2, knockback: 6, lunge: 1.5 }), slam('smash', 'slam', 1.7, 1.9, 2.5, 1.5, { w: 2, knockback: 8 }), charge('bull', 1.7, 6, 14, 10, 1.3, { knockback: 10, heavy: true })] },
  wolf: { name: 'Frost Wolf', beast: true, walk: 1.8, run: 6.4, sight: 22, poise: 26, circle: 5, circleSpeed: 0.6, cool: [0.9, 1.8], color: 0xa8d8ff, attacks: [
    melee('bite', 'attack1', 0.8, 1.7, 90, 0.9, { lunge: 3.5, w: 2 }), leap('pounce', 'attack2', 1.15, 3, 7.5, 1.9, 1.25, { w: 3, knockback: 5, cd: 3 })] },
  wraith: { name: 'Rime Wraith', walk: 1.4, run: 4, sight: 24, poise: 34, circle: 10, keep: [7, 14], cool: [1.5, 2.4], color: 0x7fe6ff, blink: true, attacks: [
    shoot('shards', 'cast', 1.6, 'iceshard', 17, 0.75, { min: 2, max: 22, count: 3, spread: 0.16, w: 2 }), shoot('lance', 'cast', 1.9, 'iceshard', 25, 1.4, { min: 6, max: 24, w: 1, cd: 5, scale: 1.5 }), melee('claw', 'attack1', 1.0, 2.0, 120, 0.9, { knockback: 5, cd: 2 })] },
  frostguard: { name: 'Frostguard', elite: true, walk: 1.4, run: 3.8, sight: 18, poise: 100, circle: 4.5, cool: [1.0, 1.9], color: 0x8cc6ff, attacks: [
    melee('cleave', 'attack1', 1.25, 2.7, 130, 1, { w: 2, knockback: 5, lunge: 2.5 }), melee('thrust', 'attack2', 1.3, 3.3, 45, 1.25, { w: 2, knockback: 5, lunge: 4 }), slam('icebreaker', 'slam', 1.75, 2.1, 2.6, 1.5, { w: 1, cd: 6, knockback: 8, fx: 'ice', color: 0xff5a48 })] },
  imp: { name: 'Cinder Imp', walk: 2, run: 5, sight: 24, poise: 20, circle: 8, keep: [6, 12], hover: 1.3, cool: [1.4, 2.4], color: 0xff8a3a, attacks: [
    shoot('fireball', 'cast', 1.45, 'fireball', 15, 0.95, { min: 2.5, max: 20, splash: 1.5, w: 3 }), melee('swipe', 'attack1', 0.9, 1.8, 110, 0.8, { cd: 2, lunge: 3 })] },
  emberknight: { name: 'Ember Knight', elite: true, walk: 1.4, run: 3.7, sight: 18, poise: 100, circle: 3.8, cool: [0.9, 1.7], shield: true, color: 0xff6a2a, attacks: [
    melee('cut', 'attack1', 1.15, 2.4, 120, 1, { w: 3, knockback: 4, lunge: 2.5 }), melee('overhead', 'attack2', 1.45, 2.7, 70, 1.45, { w: 2, knockback: 6, lunge: 3.5, heavy: true }), charge('shieldrush', 1.5, 5, 11, 9.5, 1.1, { knockback: 9 })] },
  hellhound: { name: 'Hellhound', beast: true, walk: 1.8, run: 6.8, sight: 22, poise: 32, circle: 5.5, circleSpeed: 0.6, cool: [0.8, 1.6], color: 0xff5a1a, attacks: [
    melee('bite', 'attack1', 0.8, 1.8, 90, 0.9, { lunge: 3.5, w: 2 }), leap('pounce', 'attack2', 1.15, 3, 8, 2.0, 1.25, { w: 3, knockback: 6, cd: 3, fx: 'fire' })] },
  alphahound: { name: 'Cinder Alpha', beast: true, elite: true, scale: 1.65, walk: 1.7, run: 6.2, sight: 24, poise: 95, circle: 6, circleSpeed: 0.5, cool: [0.8, 1.6], color: 0xff5a1a, attacks: [
    melee('bite', 'attack1', 0.9, 2.7, 100, 0.95, { lunge: 4, w: 2 }), leap('pounce', 'attack2', 1.25, 3.5, 10, 2.9, 1.3, { w: 3, knockback: 9, cd: 4, fx: 'fire' }), slam('stomp', 'attack2', 1.1, 0.8, 3.4, 1.1, { w: 2, cd: 6, max: 4, fx: 'fire' })] },
  scarab: { name: 'Dune Scarab', walk: 1.8, run: 5.6, sight: 20, poise: 20, circle: 3.5, circleSpeed: 0.7, cool: [0.7, 1.5], color: 0xffc24a, attacks: [
    melee('bite', 'attack1', 0.75, 1.5, 100, 0.85, { lunge: 3, w: 2 }), leap('pounce', 'attack2', 1.05, 2.5, 6.5, 1.6, 1.1, { w: 2, knockback: 4, cd: 4 })] },
  acolyte: { name: 'Tomb Acolyte', walk: 1.3, run: 3.8, sight: 25, poise: 34, circle: 9, keep: [6, 12], cool: [1.2, 2.0], color: 0xffd23a, attacks: [
    shoot('sunbolt', 'cast', 1.6, 'fireball', 21, 0.9, { min: 3, max: 22, home: 2.2, splash: 1.3, color: 0xffd23a, w: 3 }), shoot('sunfan', 'cast', 2.0, 'fireball', 13, 0.65, { min: 3, max: 16, count: 3, spread: 0.3, color: 0xffd23a, w: 1, cd: 6 }), melee('staff', 'attack1', 1.05, 2.2, 110, 0.9, { knockback: 6, cd: 2 })] },
  jackal: { name: 'Jackal Sentinel', elite: true, walk: 1.5, run: 4.4, sight: 20, poise: 105, circle: 4.5, cool: [0.9, 1.8], color: 0x3affd0, attacks: [
    melee('reap', 'attack2', 1.2, 2.9, 150, 1, { w: 2, knockback: 5, lunge: 2.5 }), melee('thrust', 'attack1', 1.25, 3.6, 40, 1.3, { w: 2, knockback: 6, lunge: 5 }), slam('judgement', 'slam', 1.7, 2.2, 2.6, 1.5, { w: 1, cd: 6, knockback: 8 }), charge('hunt', 1.4, 5, 12, 12, 1.2, { knockback: 9, cd: 8 })] },
  voidling: { name: 'Voidling', walk: 1.8, run: 4.6, sight: 26, poise: 26, circle: 9, keep: [7, 14], hover: 1.1, blink: true, cool: [1.5, 2.5], color: 0xa45cff, attacks: [
    shoot('seeker', 'cast', 1.5, 'fireball', 11, 0.9, { min: 3, max: 22, home: 2.4, splash: 1.3, color: 0xa45cff, scale: 1.3, w: 3 }), melee('rake', 'attack1', 0.95, 1.9, 120, 0.85, { cd: 2, lunge: 3 })] },
  stalker: { name: 'Shard Stalker', beast: true, walk: 1.8, run: 6.8, sight: 24, poise: 34, circle: 5.5, circleSpeed: 0.65, cool: [0.8, 1.6], color: 0x4adfff, attacks: [
    melee('bite', 'attack1', 0.8, 1.8, 90, 0.9, { lunge: 3.5, w: 2 }), leap('pounce', 'attack2', 1.1, 3, 8.5, 2.0, 1.25, { w: 3, knockback: 6, cd: 3, fx: 'ice' }), slam('shatter', 'slam', 1.4, 1.2, 2.3, 1.2, { cd: 7, fx: 'ice', knockback: 6, heavy: false })] },
  riftknight: { name: 'Rift Knight', elite: true, walk: 1.4, run: 4.0, sight: 20, poise: 115, circle: 4.2, cool: [0.9, 1.7], color: 0xb35cff, attacks: [
    melee('rend', 'attack2', 1.3, 3.0, 160, 1.1, { w: 3, knockback: 6, lunge: 2.5 }), melee('cleaver', 'attack1', 1.45, 3.1, 70, 1.5, { w: 2, knockback: 7, lunge: 3.5, heavy: true }), slam('starfall', 'slam', 1.75, 2.2, 2.9, 1.5, { w: 1, cd: 6, knockback: 9 }), shoot('riftwave', 'cast', 1.7, 'fireball', 14, 0.9, { min: 6, max: 18, color: 0xb35cff, scale: 1.5, cd: 6 })] },
  spiderling: { name: 'Spiderling', walk: 2, run: 6.4, sight: 22, poise: 18, circle: 4, circleSpeed: 0.8, cool: [0.6, 1.5], color: 0xff4a50, attacks: [
    melee('bite', 'attack1', 0.75, 1.5, 100, 0.85, { lunge: 3.5, w: 2 }), leap('pounce', 'attack2', 1.05, 2.5, 8, 1.6, 1.1, { w: 3, knockback: 4, cd: 3 })] },
  hornet: { name: 'Dusk Hornet', walk: 2, run: 5.6, sight: 26, poise: 22, circle: 8, circleSpeed: 0.7, keep: [5, 11], hover: 0.9, cool: [1.1, 2.0], color: 0xffa020, attacks: [
    shoot('dart', 'cast', 1.3, 'iceshard', 22, 0.85, { min: 3, max: 20, color: 0xb8ff3a, w: 3, status: 'poison' }), shoot('swarm', 'cast', 1.7, 'iceshard', 15, 0.55, { min: 3, max: 15, count: 3, spread: 0.24, color: 0xb8ff3a, w: 1, cd: 5, status: 'poison' }), melee('sting', 'attack1', 0.85, 1.9, 90, 1.0, { cd: 1.5, lunge: 5, status: 'poison' })] },
  mantis: { name: 'Pale Mantis', elite: true, walk: 1.5, run: 4.8, sight: 20, poise: 105, circle: 4.6, cool: [0.8, 1.6], color: 0xff5a9a, attacks: [
    melee('scythe', 'attack1', 1.1, 3.0, 130, 1, { w: 3, knockback: 4, lunge: 3.5 }), melee('backhand', 'attack2', 1.3, 3.1, 130, 1.15, { w: 2, knockback: 5, lunge: 4 }), slam('guillotine', 'slam', 1.6, 2.4, 2.6, 1.55, { w: 1, cd: 5, knockback: 8 }), leap('ambush', 'slam', 1.5, 5, 11, 2.8, 1.3, { w: 2, cd: 7, knockback: 7 })] },
  mimic: { name: 'Mimic', elite: true, loot: 'chest', walk: 1.8, run: 5.2, sight: 24, poise: 90, circle: 3, cool: [0.6, 1.3], color: 0xffb030, attacks: [
    melee('chomp', 'attack1', 0.9, 2.0, 110, 1, { w: 3, lunge: 4.5 }), leap('lunge', 'attack2', 1.15, 3, 9, 2.0, 1.25, { w: 3, knockback: 6, cd: 3 }), melee('tongue', 'cast', 1.2, 3.6, 40, 0.8, { w: 2, knockback: 7, cd: 3 })] },
  mimicling: { name: 'Mimicling', model: 'mimic', scale: 0.4, walk: 2, run: 6.2, sight: 22, poise: 14, circle: 3, circleSpeed: 0.8, cool: [0.5, 1.3], color: 0xffb030, attacks: [
    melee('nip', 'attack1', 0.7, 1.3, 110, 0.7, { lunge: 4, w: 3 }), leap('hop', 'attack2', 1.0, 2.5, 7, 1.4, 0.85, { w: 2, knockback: 3, cd: 3 })] },
  fox: { name: 'Ember Fox', beast: true, walk: 2, run: 7.2, sight: 23, poise: 28, circle: 5, circleSpeed: 0.75, cool: [0.6, 1.4], color: 0x4ab8ff, attacks: [
    melee('bite', 'attack1', 0.75, 1.8, 95, 0.9, { lunge: 4, w: 2 }), leap('pounce', 'attack2', 1.0, 3, 9, 1.9, 1.15, { w: 3, knockback: 4, cd: 3 }), shoot('foxfire', 'cast', 1.3, 'fireball', 15, 0.7, { min: 4, max: 15, home: 1.2, color: 0x4ab8ff, w: 1, cd: 6, status: 'fire' })] },
  twintail: { name: 'Shadow Vixen', beast: true, elite: true, walk: 1.8, run: 6.6, sight: 24, poise: 110, circle: 6, circleSpeed: 0.6, cool: [0.7, 1.5], color: 0x4a90ff, attacks: [
    melee('bite', 'attack1', 0.85, 2.8, 100, 1, { lunge: 4.5, w: 3 }), melee('rake', 'attack2', 1.0, 3.0, 140, 1.05, { w: 2, knockback: 5, lunge: 3 }), leap('pounce', 'slam', 1.2, 4, 11, 3.0, 1.35, { w: 3, knockback: 8, cd: 4 }), shoot('foxfan', 'cast', 1.5, 'fireball', 15, 0.6, { min: 4, max: 17, count: 5, spread: 0.7, color: 0x4a90ff, cd: 7, status: 'fire' })] },
  foxwisp: { name: 'Mask Spirit', walk: 1.8, run: 4.8, sight: 27, poise: 26, circle: 10, keep: [7, 14], hover: 0.6, blink: true, cool: [1.2, 2.1], color: 0x4ab8ff, attacks: [
    shoot('wisp', 'cast', 1.4, 'fireball', 12, 0.85, { min: 3, max: 22, home: 2.6, splash: 1.2, color: 0x4ab8ff, w: 3, status: 'fire' }), shoot('charm', 'cast', 1.7, 'fireball', 17, 0.55, { min: 3, max: 18, count: 3, spread: 0.34, color: 0xff4a5a, cd: 5 }), melee('ram', 'attack1', 0.9, 1.9, 100, 0.8, { cd: 2, lunge: 4 })] },
  foxblade: { name: 'Shrine Ronin', elite: true, walk: 1.6, run: 5.2, sight: 21, poise: 115, circle: 4.4, cool: [0.7, 1.5], color: 0x4ab8ff, attacks: [
    melee('draw', 'attack1', 0.95, 3.1, 140, 1.1, { w: 3, knockback: 5, lunge: 5 }), melee('return', 'attack2', 1.1, 3.0, 140, 1.05, { w: 3, knockback: 5, lunge: 3.5 }), slam('mooncut', 'slam', 1.5, 2.4, 2.7, 1.5, { cd: 5, knockback: 8 }), charge('ghoststep', 1.25, 5, 13, 15, 1.2, { knockback: 7, cd: 6 })] },
  viper: { name: 'Garden Viper', walk: 1.7, run: 5.8, sight: 22, poise: 24, circle: 4, circleSpeed: 0.7, cool: [0.7, 1.6], color: 0x7dff3a, attacks: [
    melee('fangs', 'attack1', 0.7, 1.9, 80, 0.85, { lunge: 4, w: 3, status: 'poison' }), leap('spring', 'attack2', 1.0, 2.5, 7.5, 1.7, 1.05, { w: 2, knockback: 3, cd: 4, status: 'poison' }), shoot('spit', 'cast', 1.3, 'fireball', 16, 0.6, { min: 4, max: 15, color: 0x7dff3a, gravity: 4, cd: 4, status: 'poison' })] },
  gorgon: { name: 'Gorgon Archer', walk: 1.6, run: 4.8, sight: 28, poise: 40, circle: 11, keep: [8, 16], cool: [1.0, 1.9], color: 0xb8ff5a, attacks: [
    shoot('arrow', 'cast', 1.4, 'arrow', 29, 1.0, { min: 3, max: 25, gravity: 3, w: 3 }), shoot('stonearrow', 'cast', 1.9, 'arrow', 23, 0.6, { min: 5, max: 24, w: 1, cd: 9, scale: 1.6, status: 'stone', color: 0xc8c8b8 }), melee('lash', 'attack2', 0.95, 2.4, 130, 0.8, { knockback: 7, cd: 2 })] },
  sentinel: { name: 'Marble Sentinel', elite: true, walk: 1.3, run: 3.9, sight: 19, poise: 130, circle: 4, cool: [0.9, 1.7], shield: true, color: 0xd8d4c4, attacks: [
    melee('spear', 'attack1', 1.15, 3.6, 50, 1.15, { w: 3, knockback: 6, lunge: 4 }), melee('bash', 'attack2', 1.25, 2.5, 110, 1.1, { w: 2, knockback: 9, lunge: 3, heavy: true }), slam('toppling', 'slam', 1.7, 2.1, 3.0, 1.5, { cd: 6, knockback: 9, fx: 'stone' }), charge('phalanx', 1.5, 5, 12, 10.5, 1.2, { knockback: 10 })] },
  apprentice: { name: 'Drowned Apprentice', walk: 1.4, run: 4.2, sight: 27, poise: 38, circle: 10, keep: [7, 14], blink: true, cool: [1.0, 1.9], color: 0x8a8aff, attacks: [
    shoot('firebolt', 'cast', 1.4, 'fireball', 19, 0.8, { min: 3, max: 22, splash: 1.3, w: 2, status: 'fire' }), shoot('frostbolt', 'cast', 1.5, 'iceshard', 21, 0.6, { min: 3, max: 22, count: 3, spread: 0.2, w: 2, cd: 4 }), shoot('spark', 'cast', 1.3, 'fireball', 26, 0.7, { min: 4, max: 22, color: 0xc9a8ff, w: 1, cd: 5, status: 'shock' }), melee('staff', 'attack1', 1.0, 2.4, 110, 0.85, { knockback: 7, cd: 2 })] },
  tome: { name: 'Hungry Grimoire', walk: 1.9, run: 5.8, sight: 24, poise: 22, circle: 5, circleSpeed: 0.8, hover: 0.5, cool: [0.7, 1.5], color: 0x8a6aff, attacks: [
    melee('bite', 'attack1', 0.8, 1.8, 95, 0.95, { lunge: 5, w: 3 }), shoot('curse', 'cast', 1.4, 'fireball', 13, 0.65, { min: 4, max: 17, home: 2, color: 0x9a3cff, cd: 4, status: 'void' })] },
  golem: { name: 'Rune Golem', elite: true, walk: 1.2, run: 3.7, sight: 19, poise: 150, circle: 4.6, cool: [1.0, 1.8], color: 0x8a8aff, attacks: [
    melee('fist', 'attack1', 1.25, 3.0, 130, 1.1, { w: 3, knockback: 8, lunge: 3 }), slam('hammer', 'slam', 1.65, 2.2, 3.3, 1.6, { w: 2, cd: 4, knockback: 10 }), charge('boulder', 1.6, 6, 14, 11, 1.3, { knockback: 12, heavy: true, cd: 7 }), shoot('runes', 'cast', 1.7, 'fireball', 15, 0.6, { min: 5, max: 17, count: 5, spread: 0.8, color: 0x8a8aff, cd: 8 })] },
  mossking: { name: 'The Moss King', boss: true, walk: 3.0, run: 5.0, stalk: 1.4, poise: 190, thresholds: [0.6, 0.25], color: 0x8fe06a, tele: 0xff7a1e, adds: 'goblin', fx: 'stone' },
  jotunn: { name: 'Jötunn, the Pale Giant', boss: true, walk: 3.2, run: 5.6, stalk: 1.3, poise: 220, thresholds: [0.66, 0.33], color: 0x4aa8ff, tele: 0xff3348, fx: 'ice' },
  warlord: { name: 'Vharok, Infernal Warlord', boss: true, walk: 4.2, run: 7.0, stalk: 1.1, poise: 250, thresholds: [0.7, 0.35], color: 0xff5a20, tele: 0xff3a10, fx: 'fire' },
  // tempo: strikes of these three never keep one rhythm, see beat()
  scorpion: { name: 'Sahkra, the Dune Empress', boss: true, tempo: true, walk: 3.6, run: 8.2, stalk: 0.8, haste: 0.84, poise: 300, thresholds: [0.72, 0.4], color: 0xffb030, tele: 0xff5a1a, fx: 'stone' },
  nyxar: { name: 'Nyxar, the Hollow Star', boss: true, tempo: true, walk: 5.4, run: 9.2, stalk: 0.7, haste: 0.8, poise: 305, thresholds: [0.72, 0.4], color: 0xa45cff, tele: 0xff4ad0, fx: 'magic' },
  broodmother: { name: 'Ysmera, the Broodmother', boss: true, tempo: true, walk: 4.2, run: 8.8, stalk: 0.6, haste: 0.79, poise: 310, thresholds: [0.72, 0.4], color: 0xff3a48, tele: 0xff2a3c, adds: 'spiderling', fx: 'dust' },
  kitsune: { name: 'Tamazusa, the Nine-Tailed', boss: true, beast: true, tempo: true, walk: 5.6, run: 10.5, stalk: 0.5, haste: 0.78, poise: 320, thresholds: [0.72, 0.4], color: 0x4ab8ff, tele: 0x2a9aff, adds: 'fox', fx: 'magic' },
  medusa: { name: 'Euryale, the Gorgon Queen', boss: true, tempo: true, walk: 5.0, run: 9.0, stalk: 0.45, haste: 0.77, poise: 330, thresholds: [0.72, 0.4], color: 0x9dff4a, tele: 0x8aff2a, adds: 'viper', fx: 'stone' },
  archmage: { name: 'Veyra, the Drowned Archmage', boss: true, tempo: true, walk: 5.2, run: 9.0, stalk: 0.4, haste: 0.76, poise: 340, thresholds: [0.72, 0.4], color: 0x8a8aff, tele: 0xb08aff, fx: 'magic' },
  // the dragon does not live to see its last phase: at the second threshold its heir takes over
  dragon: { name: 'Vharoth, the Last Dragon', boss: true, tempo: true, heir: 'hydra', girth: 2.1, walk: 5.0, run: 9.5, stalk: 0.35, haste: 0.75, poise: 360, thresholds: [0.7, 0.35], color: 0xff5a1a, tele: 0xff3a10, fx: 'fire' },
  hydra: { name: 'Ouranys, Devourer of Dragons', boss: true, tempo: true, girth: 2.7, walk: 5.8, run: 10.5, stalk: 0.3, haste: 0.74, poise: 420, thresholds: [0.75, 0.45], heir: 'unbound', color: 0x2affd8, tele: 0x20e8ff, fx: 'ice' },
  unbound: { name: 'Ouranys Unbound', boss: true, tempo: true, girth: 2.6, walk: 6.0, run: 12, stalk: 0.2, haste: 0.68, poise: 480, thresholds: [0.68, 0.34], color: 0xff3a6a, tele: 0xff2a50, fx: 'fire' },
};

// Fallback numbers when rpg.enemyStats is missing or returns something unusable.
const BASE = {
  goblin: [46, 16, 2, 14, 6], archer: [36, 15, 1, 15, 7], brute: [130, 24, 8, 36, 18], wolf: [42, 15, 2, 15, 5], wraith: [48, 17, 2, 20, 9], frostguard: [120, 22, 12, 36, 18],
  imp: [36, 15, 1, 16, 7], emberknight: [125, 22, 14, 40, 20], hellhound: [54, 17, 3, 18, 7], alphahound: [150, 25, 9, 46, 18], mossking: [1250, 25, 8, 320, 160], jotunn: [1500, 27, 12, 460, 240], warlord: [1550, 29, 14, 700, 400],
  scarab: [40, 16, 4, 17, 6], acolyte: [50, 18, 2, 21, 9], jackal: [130, 23, 13, 42, 20], voidling: [46, 18, 1, 21, 9], stalker: [62, 19, 5, 22, 8], riftknight: [140, 24, 15, 44, 22], scorpion: [1600, 29, 14, 850, 500], nyxar: [1650, 30, 14, 1000, 600],
  fox: [50, 19, 2, 19, 7], twintail: [165, 28, 9, 50, 22], foxwisp: [48, 20, 1, 22, 9], foxblade: [155, 28, 12, 50, 23], viper: [48, 19, 2, 20, 7], gorgon: [58, 21, 3, 24, 10], sentinel: [175, 28, 18, 52, 24], apprentice: [54, 21, 1, 24, 10], tome: [50, 20, 2, 22, 8], golem: [190, 30, 16, 55, 25], kitsune: [1750, 33, 14, 1400, 800], medusa: [1800, 34, 15, 1600, 900], archmage: [1800, 35, 14, 1800, 1000], dragon: [1500, 35, 16, 900, 500], hydra: [3300, 46, 19, 900, 500], unbound: [3000, 50, 20, 3600, 2400],
  spiderling: [44, 18, 2, 18, 6], hornet: [44, 19, 1, 21, 9], mantis: [150, 27, 12, 48, 22], mimic: [130, 24, 10, 45, 60], mimicling: [30, 15, 1, 8, 10], broodmother: [1700, 32, 14, 1200, 700],
};

export function createEnemies(G) {
  const rand = rng(90210);
  const rnd = (a, b) => a + (b - a) * rand();
  const list = [];
  const projectiles = [], zones = [], waves = [];
  const reserve = new Map();
  let level = null, boss = null, bars = null, waveMeshes = [], spikes = [], puddles = [], fx = {}, phantoms = [], offs = [], time = 0, attackGap = 0, playerDied = false, nextId = 1;
  const _a = new V3(), _b = new V3(), _c = new V3(), _p = new V3(), _dir = new V3();

  // ───────── safe wrappers: a cosmetic failure must never break the fight ─────────
  const warned = new Set();
  const guard = (what, fn) => { try { return fn(); } catch (err) { if (!warned.has(what)) { warned.add(what); console.warn('enemies:', what, err && err.message); } return undefined; } };
  const burst = (kind, pos, opts) => { if (G.vfx) guard('burst ' + kind, () => G.vfx.burst(kind, pos, opts || {})); };
  const shake = (a, d) => { if (G.vfx) guard('shake', () => G.vfx.shake(a, d)); };
  const sound = (name, pos, o) => { if (G.audio) guard('sound ' + name, () => G.audio.play(name, { pos, ...o })); };
  const telegraph = (o) => (G.vfx ? guard('telegraph', () => G.vfx.telegraph(o)) : null) || null;
  const anim = (e, action, dur) => guard('anim ' + e.type, () => e.model.play(action, dur));
  const emit = (n, p) => G.events && G.events.emit(n, p);
  const playerOk = () => !!(G.player && G.player.alive !== false && G.player.pos);

  // ───────────────────────────── models ─────────────────────────────
  function placeholder(type) {
    const d = TYPES[type], h = d.boss ? 5 : 1.7, r = d.boss ? 1.4 : 0.45;
    const object = new THREE.Group(), geo = new THREE.CapsuleGeometry(r, h - 2 * r, 6, 14), mat = new THREE.MeshStandardMaterial({ color: d.color, roughness: 0.7, transparent: true });
    const m = new THREE.Mesh(geo, mat); m.position.y = h / 2; m.castShadow = true; object.add(m);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, h * 0.7, r + 0.2); object.add(muzzle);
    let act = 0, dur = 1;
    return { object, height: h, radius: r, muzzle, play(_, du = 0.6) { act = dur = du; }, setLocomotion() {}, update(dt) { act = Math.max(0, act - dt); m.rotation.x = Math.sin((1 - act / dur) * Math.PI) * 0.35 * (act > 0 ? 1 : 0); }, hitFlash() {}, setDissolve(k) { mat.opacity = 1 - k; }, dispose() { geo.dispose(); mat.dispose(); } };
  }
  function buildModel(type) {
    const f = FACTORIES[TYPES[type].model || type];
    let m = null;
    if (f) m = guard('model ' + type, () => f(G));
    if (!m || !m.object) return placeholder(type);
    const s = TYPES[type].scale; if (s) { m.object.scale.setScalar(s); m.height *= s; m.radius *= s; }
    return m;
  }

  function readStats(type, lvl) {
    const b = BASE[type], k = 1 + (lvl - 1) * 0.17;
    const s = { maxHp: b[0] * k, damage: b[1] * k, armor: b[2] * k, xp: b[3] * k, gold: b[4] * k };
    const r = G.rpg && G.rpg.enemyStats ? guard('enemyStats', () => G.rpg.enemyStats(type, lvl)) : null;
    if (r) for (const key in s) if (Number.isFinite(r[key]) && r[key] >= 0 && !(key === 'maxHp' && r[key] < 1)) s[key] = r[key];
    if (TYPES[type].boss) s.damage *= 0.8; // bosses strike far more often than anything else
    s.maxHp = Math.round(s.maxHp); s.xp = Math.round(s.xp); s.gold = Math.round(s.gold);
    return s;
  }

  // ───────────────────────────── spawning ─────────────────────────────
  function makeEnemy(type, pos, lvl, o = {}) {
    const def = TYPES[type];
    if (!def) { console.warn('enemies: unknown type', type); return null; }
    const pool = reserve.get(type);
    const model = ((o.summoned || o.heir || type.startsWith('mimic')) && pool && pool.length && pool.pop()) || buildModel(type);
    const s = readStats(type, lvl);
    const e = {
      id: nextId++, type, name: def.name, def, model, level: lvl, pos: new V3().copy(pos), vel: new V3(), yaw: o.yaw ?? rnd(-Math.PI, Math.PI),
      hp: s.maxHp, maxHp: s.maxHp, damage: s.damage, armor: s.armor, xp: s.xp, gold: s.gold,
      alive: true, isBoss: !!def.boss, isElite: !!def.elite, state: 'idle', phase: 1,
      height: model.height || 1.7, radius: clamp(model.radius || 0.45, 0.3, def.girth || (def.boss ? 1.8 : 0.9)),
      home: new V3().copy(pos), homeYaw: 0, patrol: o.patrol ?? 4, spawnIndex: o.spawnIndex ?? -1, summoned: !!o.summoned,
      onGround: false, ground: null, flying: !!def.hover,
      mv: new V3(), kb: new V3(), t: 0, stateDur: 0, cool: rnd(0.2, 0.9), cds: {}, atk: null, last: null, token: null,
      poise: def.poise, maxPoise: def.poise, poiseT: 0, vulnerable: 1, los: false, losT: rnd(0, 0.25), side: rand() < 0.5 ? -1 : 1, sideT: 0, detour: 0, detourT: 0,
      blocked: 0, wander: new V3().copy(pos), wanderT: rnd(0.5, 4), barT: 0, barHp: 1, dead: 0, asleep: false, bob: rnd(0, 6), blinkCd: 2, guardUp: !!def.shield, blockFx: 0, rest: 1, wait: 0, pendingPhase: false, active: false, stepT: 0, lodT: 0, away: 0,
      burnT: 0, burnD: 0, burnN: 0, chillT: 0, iceT: 0, drops: 1, // elemental weapons; how many items it leaves
      px: 0, pz: 0, speed: 0, plan: null, planT: 0, hitWall: false,
      vyaw: 0, lean: 0, bank: 0, hop: 0, fwd: 0, step: 0, // how the body carries itself, see sway()
    };
    if (G.physics) { const g = G.physics.groundAt(pos.x, pos.z, pos.y + 1.5, 0.2); e.pos.y = g.y + (def.hover || 0); e.home.y = e.pos.y; }
    e.px = e.pos.x; e.pz = e.pos.z; e.homeYaw = e.yaw;
    if (!model.object.parent) G.scene.add(model.object);
    model.object.visible = true;
    guard('dissolve', () => model.setDissolve(0));
    model.object.rotation.order = 'YXZ'; settle(e);
    list.push(e);
    return e;
  }
  function sync(e) { const o = e.model.object; o.position.copy(e.pos); o.position.y += e.hop - (e.sink || 0); o.rotation.set(e.lean, e.vyaw, e.bank); }
  function settle(e) { e.vyaw = e.yaw; e.lean = e.bank = e.hop = e.fwd = 0; sync(e); }
  /** The body follows the mind: turns take a moment, speed tips it forward, curves tip it inward, a rush bounds. Movement and hits never read these. */
  function sway(e, dt) {
    const at = e.atk, D = at?.data, rush = !!D && (D.rush || D.dash > 0), air = !!D?.air, vx = e.mv.x, vz = e.mv.z, v = Math.hypot(vx, vz), size = Math.min(1, e.height / (e.radius * 4)) * (e.def.beast ? 0.5 : 1);
    let want = e.yaw; if (!at && v > 1 && !e.flying && e.state !== 'stagger') { const off = wrapAngle(Math.atan2(vx, vz) - e.yaw); if (e.def.beast) want += off; else if (Math.abs(off) < 2.2) want += clamp(off, -0.75, 0.75); } // feet go where the body goes
    const y0 = e.vyaw; e.vyaw = wrapAngle(dampAngle(e.vyaw, want, e.isBoss ? 10 : 13, dt)); const turn = clamp(wrapAngle(e.vyaw - y0) / dt, -5, 5);
    const f = vx * Math.sin(e.vyaw) + vz * Math.cos(e.vyaw), acc = clamp((f - e.fwd) / dt, -40, 40); e.fwd = f;
    const wind = D?.wind > 0 ? Math.min(1, D.wind) : 0, lean = air ? 0 : clamp(f * 0.013 + acc * 0.003, -0.14, 0.2) + (rush ? 0.1 : 0) - wind * 0.13;
    e.lean = damp(e.lean, lean * size, 9, dt); e.bank = damp(e.bank, clamp(-turn * (0.02 + Math.abs(f) * 0.006), -0.2, 0.2) * size, 7, dt);
    if (rush && !e.flying && e.onGround) { e.step += dt * (e.isBoss ? 9 : 13); e.hop = Math.abs(Math.sin(e.step)) * Math.min(0.3, e.height * 0.06); if ((e.stepT -= dt) <= 0) { e.stepT = 0.09; burst('dust', e.pos, { count: e.isBoss ? 8 : 4, scale: e.isBoss ? 1.6 : 0.8 }); } } else { e.step = 0; e.hop = damp(e.hop, 0, 14, dt); }
  }
  function removeEnemy(e) {
    cancelAttack(e); e.alive = false; releaseToken(e);
    G.scene.remove(e.model.object); guard('dispose', () => e.model.dispose());
    const i = list.indexOf(e); if (i >= 0) list.splice(i, 1);
    if (boss === e) boss = null;
  }
  function spawnRegular(i) {
    const s = level.spawns[i];
    return makeEnemy(s.type, s.pos, s.level || 1, { patrol: s.patrol, spawnIndex: i });
  }
  function fillReserve() {
    if (level.chests?.length) stock('mimic', 1); // built with the level, so opening the wrong chest does not stutter
    if (boss?.def.adds) stock(boss.def.adds, 2); for (let t = boss?.def.heir; t; t = TYPES[t].heir) stock(t, 1);
  }
  function stock(t, n) {
    let a = reserve.get(t); if (!a) reserve.set(t, (a = []));
    while (a.length < n) { const m = buildModel(t); m.object.visible = false; G.scene.add(m.object); a.push(m); }
  }
  let calmT = 0, calmAt = null;
  function spawnLevel(lv) {
    clear();
    level = lv;
    (lv.spawns || []).forEach((_, i) => spawnRegular(i));
    if (lv.boss) {
      const c = lv.boss.arena.center;
      boss = makeEnemy(lv.boss.type, lv.boss.pos, lv.boss.level || 1, { patrol: 0 });
      if (boss) {
        boss.state = 'dormant'; boss.hidden = true;
        const tc = lv.boss.trigger?.center || c;
        boss.yaw = boss.homeYaw = Math.atan2(tc.x - boss.pos.x, tc.z - boss.pos.z) || 0; settle(boss);
      }
    }
    fillReserve(); makeBars(); makeWaves(); if (boss) makeSpikes(); if (['warlord', 'dragon', 'unbound'].includes(boss?.type)) makePuddles();
    const own = { kitsune: { orb: [makeOrb(0x4ab8ff)] }, jotunn: { mist: [makeMist(0xd8efff, 9.8, 26 * DEG)] }, scorpion: { mound: [makeMound(0xc99a5a)], twister: [0, 1, 2, 3, 4].map(() => makeTwister(0xe0b070)) }, nyxar: { hole: [makeHole(0xa45cff)], planet: Array.from({ length: 7 }, (_, i) => makePlanet(i)), beam: [0, 1, 2, 3].map(() => makeBeam(0xa45cff, 26)) }, broodmother: { web: Array.from({ length: 12 }, (_, i) => makeWeb(0xdfeef2, i * 2.4)), thread: [makeThread(0xeaf6ff, 0.12)], shade: [makeShadow()], egg: [0, 1, 2, 3, 4].map(makeEgg) },
      medusa: { venom: Array.from({ length: 10 }, (_, i) => makeVenom(i)) }, archmage: { venom: Array.from({ length: 6 }, (_, i) => makeVenom(i)), hole: [makeHole(0x9a3cff)] }, dragon: { breath: [makeMist(0xff7a22, 17, 13 * DEG)] } }[['hydra', 'unbound'].includes(boss?.type) ? 'dragon' : boss?.type] || {};
    fx = own; for (const o of Object.values(fx).flat()) G.scene.add(o);
    if (boss?.type === 'nyxar' || boss?.type === 'kitsune') for (let i = 0; i < 4; i++) { const m = buildModel(boss.type); m.setDissolve(0.4); m.object.visible = false; G.scene.add(m.object); phantoms.push({ m, t: 0, life: 0 }); }
    if (G.events) offs.push(G.events.on('player:death', () => { playerDied = true; clearHazards(); }));
  }
  function clearHazards() {
    for (const p of projectiles) guard('proj dispose', () => p.fx && p.fx.dispose());
    projectiles.length = 0;
    for (const z of zones) if (z.tele) guard('tele cancel', () => z.tele.cancel());
    zones.length = 0;
    for (const w of waves) w.mesh.visible = false;
    waves.length = 0;
    for (const s of [...spikes, ...puddles, ...Object.values(fx).flat()]) s.visible = false;
    for (const p of phantoms) p.m.object.visible = false;
  }
  function clear() {
    clearHazards();
    while (list.length) removeEnemy(list[list.length - 1]);
    for (const a of reserve.values()) for (const m of a) { G.scene.remove(m.object); guard('dispose', () => m.dispose()); }
    reserve.clear();
    if (bars) { G.scene.remove(bars.mesh); bars.mesh.geometry.dispose(); bars.mesh.material.dispose(); bars = null; }
    if (waveMeshes.length) { waveMeshes[0].geometry.dispose(); for (const m of waveMeshes) { G.scene.remove(m); m.material.dispose(); } }
    waveMeshes = [];
    if (spikes.length) { spikes[0].geometry.dispose(); for (const m of new Set(spikes.map((s) => s.material))) m.dispose(); for (const s of spikes) G.scene.remove(s); }
    spikes = [];
    if (puddles.length) { puddles[0].geometry.dispose(); for (const m of puddles) { G.scene.remove(m); m.material.dispose(); } }
    puddles = [];
    for (const o of Object.values(fx).flat()) disposeFx(o); fx = {}; for (const p of phantoms) { G.scene.remove(p.m.object); guard('dispose', () => p.m.dispose()); } phantoms = [];
    for (const off of offs) off(); offs = [];
    level = null; boss = null; playerDied = false; attackGap = 0;
  }
  function hardReset(e) {
    cancelAttack(e); releaseToken(e);
    e.pos.copy(e.home); e.vel.set(0, 0, 0); e.mv.set(0, 0, 0); e.kb.set(0, 0, 0); e.yaw = e.homeYaw; e.hp = e.maxHp; e.barHp = 1; e.barT = 0; e.poise = e.maxPoise = e.def.poise;
    e.vulnerable = 1; e.flying = !!e.def.hover; e.state = e.isBoss ? 'dormant' : 'idle'; e.hidden = e.isBoss; e.t = 0; e.blocked = 0; e.phase = 1; e.pendingPhase = false; e.active = false; e.last = null; e.plan = null; e.cds = {}; e.spared = false; e.wait = 0; e.away = 0; e.guardUp = !!e.def.shield; e.onGround = false; e.ground = null;
    e.px = e.pos.x; e.pz = e.pos.z; e.wander.copy(e.home); e.wanderT = rnd(1, 4);
    anim(e, 'spawn', 0.6); settle(e);
  }
  function removeSummons() { for (let i = list.length - 1; i >= 0; i--) if (list[i].summoned) removeEnemy(list[i]); }
  function respawnNonBoss() {
    if (!level) return;
    for (let i = list.length - 1; i >= 0; i--) { const e = list[i]; if (!e.isBoss && (e.summoned || !e.alive)) removeEnemy(e); }
    const have = new Set();
    for (const e of list) if (!e.isBoss) { have.add(e.spawnIndex); hardReset(e); }
    (level.spawns || []).forEach((_, i) => { if (!have.has(i)) spawnRegular(i); });
  }
  function resetBoss() {
    playerDied = false;
    clearHazards();
    if (!boss || !boss.alive) return;
    const was = boss.active;
    removeSummons(); hardReset(boss); fillReserve();
    if (was) {
      if (G.ui && G.ui.boss) guard('ui.boss', () => G.ui.boss(null));
      if (G.audio && G.audio.music && level && level.music) guard('music', () => G.audio.music(level.music));
    }
  }

  // ───────────────────────────── tokens / attacks ─────────────────────────────
  function tokensUsed(kind) { let n = 0; for (const e of list) if (e.token === kind) n++; return n; }
  function takeToken(e, ranged) {
    const kind = ranged ? 'ranged' : 'melee';
    const cap = ranged ? MAX_RANGED : boss && boss.active ? 1 : MAX_MELEE;
    if (tokensUsed(kind) >= cap) return false;
    e.token = kind; return true;
  }
  function releaseToken(e) { e.token = null; }
  function cancelAttack(e) {
    if (!e.atk) return;
    const a = e.atk; e.atk = null;
    for (let i = zones.length - 1; i >= 0; i--) if (zones[i].atk === a) { const z = zones[i]; if (z.tele) guard('tele cancel', () => z.tele.cancel()); zones.splice(i, 1); }
    if (a.tele) guard('tele cancel', () => a.tele.cancel());
    e.sink = 0; if (fx.mound) fx.mound[0].visible = false; for (const o of [...(fx.beam || []), ...(fx.planet || []), ...(fx.hole || []), ...(fx.mist || []), ...(fx.breath || []), ...(fx.thread || []), ...(fx.shade || []), ...(fx.orb || [])]) o.visible = false;
    if (e.isBoss) e.flying = false;
  }
  function begin(e, def, cues, dur, tick) {
    e.atk = { def, t: 0, i: 0, cues, dur, tick, hit: false, yaw: e.yaw, turn: true, data: {}, tele: null };
    e.state = 'attack'; e.t = 0; e.last = def.name; e.cds[def.name] = time + (def.cd || 0) + dur;
    return e.atk;
  }
  function setState(e, s, dur = 0) { e.state = s; e.t = 0; e.stateDur = dur; }

  // ───────────────────────────── hitting the player ─────────────────────────────
  function toPlayer(e) { const p = G.player.pos; _dir.set(p.x - e.pos.x, 0, p.z - e.pos.z); const l = _dir.length(); if (l > 1e-4) _dir.multiplyScalar(1 / l); else _dir.set(Math.sin(e.yaw), 0, Math.cos(e.yaw)); return l; }
  function hurtPlayer(e, mult, o = {}, dir) {
    if (!playerOk()) return 'dodged';
    let d = dir;
    if (!d) { toPlayer(e); d = _dir; }
    const r = G.player.takeDamage(e.damage * mult, { attacker: e, dir: new V3(d.x, 0, d.z).normalize(), knockback: o.knockback ?? 3, heavy: !!o.heavy, unblockable: !!o.unblockable, root: o.root });
    if (r === 'parried' && !o.remote) onParried(e);
    if (r === 'hit' && o.heavy) shake(0.35, 0.25);
    if (r === 'hit') { e.landed = true; if (o.status) G.player.afflict?.(o.status); }
    return r;
  }
  function onParried(e) {
    if (!e.alive) return;
    if (e.isBoss) { e.poise -= e.maxPoise * 0.4; if (e.poise <= 0) breakPoise(e); } else { e.vulnerable = 1.5; stagger(e, 1.9); }
  }
  /** Is the player inside the strike arc of e right now? */
  function inArc(e, reach, arc) {
    const p = G.player.pos, l = toPlayer(e);
    if (l - PLAYER_R > reach + e.radius * 0.5) return false;
    if (p.y > e.pos.y + Math.max(e.height, 1.6) || p.y + PLAYER_H < e.pos.y - 0.4) return false;
    if (l > e.radius + 0.35 && Math.abs(wrapAngle(Math.atan2(_dir.x, _dir.z) - e.yaw)) > arc / 2) return false;
    _a.set(e.pos.x, e.pos.y + 1, e.pos.z); _b.set(p.x, p.y + 1, p.z);
    return l < 1.2 || G.physics.lineOfSight(_a, _b);
  }

  // ───────── ground zones: telegraphed strikes (circle, cone, line) ─────────
  let tuned = null; // extra options for zones laid by a shared helper
  function zone(e, o) {
    if (tuned) o = { ...o, ...tuned };
    const z = { e, atk: null, t: 0, shape: 'circle', radius: 2, angle: Math.PI / 2, length: 0, yaw: 0, mult: 1, color: e.def.tele || e.def.color, fx: e.def.fx || 'stone', ...o, pos: new V3().copy(o.pos) };
    z.pos.y = groundY(z.pos.x, z.pos.z, z.pos.y + 1);
    z.tele = z.silent ? null : telegraph({ pos: z.pos.clone().setY(z.pos.y + 0.05), radius: z.radius, duration: z.delay, color: z.color, shape: z.shape, yaw: z.yaw, angle: z.angle, length: z.shape === 'line' ? z.length : z.radius });
    zones.push(z); return z;
  }
  function inZone(z) {
    const p = G.player.pos, dx = p.x - z.pos.x, dz = p.z - z.pos.z, d = Math.hypot(dx, dz), pad = PLAYER_R * 0.6;
    if (p.y > z.pos.y + (z.low ? 0.6 : 2.4) || p.y < z.pos.y - 2) return false;
    if (z.shape === 'line') { const f = dx * Math.sin(z.yaw) + dz * Math.cos(z.yaw), s = Math.abs(dx * Math.cos(z.yaw) - dz * Math.sin(z.yaw)); return f > -pad && f < z.length + pad && s < z.radius + pad; }
    if (d > z.radius + pad) return false;
    return z.shape !== 'cone' || d < 0.8 || Math.abs(wrapAngle(Math.atan2(dx, dz) - z.yaw)) <= z.angle / 2 + 0.05;
  }
  function strikeZone(z) {
    const e = z.e;
    if (z.shape === 'line') { for (let f = 1; f < z.length; f += z.step || 2.2) { _c.set(z.pos.x + Math.sin(z.yaw) * f, z.pos.y + 0.1, z.pos.z + Math.cos(z.yaw) * f); burst(z.fx, _c, { count: 10, scale: 1.2, color: z.tint }); if (z.spike) spike(_c, z.spikeFx || z.fx, z.spike); } }
    else if (z.shape === 'cone') { for (let k = -1; k <= 1; k++) { const a = z.yaw + k * z.angle * 0.3; _c.set(z.pos.x + Math.sin(a) * z.radius * 0.65, z.pos.y + 0.3, z.pos.z + Math.cos(a) * z.radius * 0.65); burst(z.fx, _c, { count: 8, color: z.tint }); if (z.radius > 11) burst(z.fx, _c.set(z.pos.x + Math.sin(a) * z.radius * 0.35, z.pos.y + 0.3, z.pos.z + Math.cos(a) * z.radius * 0.35), { count: 8, color: z.tint }); } }
    else { _c.set(z.pos.x, z.pos.y + 0.1, z.pos.z); burst(z.big ? 'slam' : z.fx, _c, { count: z.big ? 26 : 12, scale: clamp(z.radius / 2.2, 0.7, 2.2), color: z.tint ?? e.def.color }); if (z.big) burst(z.fx, _c, { count: 16, scale: 1.4, color: z.tint }); if (z.spike && !(z.chase && inZone(z))) spike(z.pos, z.spikeFx || z.fx, z.spike); }
    if (z.shake) shake(z.shake, 0.35);
    if (z.sound !== null) sound(z.sound || 'slam', z.pos);
    if (z.onStrike) z.onStrike(z);
    if (z.big && z.shape === 'circle') G.arena?.strike(z.pos, z.radius);
    if (playerOk() && inZone(z) && !z.chase?.caught && !z.spare?.() && !(z.shape !== 'circle' && G.arena?.hides(z.pos, G.player.pos))) {
      _p.set(G.player.pos.x - z.pos.x, 0, G.player.pos.z - z.pos.z); if (_p.lengthSq() < 0.01 || z.shape !== 'circle') { toPlayer(e); _p.copy(_dir); }
      const r = hurtPlayer(e, z.mult, { knockback: z.knockback ?? 7, heavy: z.heavy !== false, unblockable: !!z.unblockable, remote: !!z.remote, root: z.root || (z.chase && ROOT_TIME), status: z.status }, _p);
      if (r === 'hit') z.onHit?.();
      if (z.chase && r === 'hit') { // caught: roots close around the player and the rest of the line lets go
        z.chase.caught = true; const p = G.player.pos; for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283; spike(_c.set(p.x + Math.sin(a) * 1.05, z.pos.y, p.z + Math.cos(a) * 1.05), 'stone', 1.45); } sound('stone_crumble', p);
      }
    }
  }
  function updateZones(dt) {
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i]; z.t += dt;
      if (z.t < z.delay) continue;
      zones.splice(i--, 1); z.done = true;
      if (z.e.alive) strikeZone(z);
      if (!zones.length) break;
    }
  }

  // ───────── expanding shockwave rings: jump or dodge through ─────────
  function makeWaves() {
    const g = new THREE.CylinderGeometry(1, 1, 1, 72, 3, true); g.translate(0, 0.5, 0);
    const c = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < c.length / 3; i++) { const k = Math.pow(1 - g.attributes.position.getY(i), 1.8); c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = k; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    for (let i = 0; i < MAX_WAVES; i++) {
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      m.visible = false; m.frustumCulled = false; m.name = 'shockwave'; G.scene.add(m); waveMeshes.push(m);
    }
  }
  const SPIKE = { stone: [0x5b3d22, 0x24400c, 0.6], ice: [0xcdeeff, 0x3aa4f0, 0.9], fire: [0x2b1712, 0xff4708, 1.1], sting: [0x24150a, 0x6fc01a, 0.035], star: [0x2a1450, 0xa45cff, 1.6], web: [0x14090c, 0xff2030, 0.25], fox: [0x0c2448, 0x2a8cff, 0.55], ember: [0x2b1712, 0xff4708, 0.4], marble: [0x9a9a8c, 0x2a4a20, 0.15] }; // colour, glow, glow strength
  function makeSpikes() { // one shared shape: a tall cone with smaller ones leaning out of its foot
      const g = mergeGeometries([[0, 0, 1, 0.3, 0], [0.24, 0.1, 0.62, 0.2, -0.4], [-0.2, 0.18, 0.7, 0.2, 0.36], [0.02, -0.26, 0.5, 0.18, 0.1]].map(([x, z, l, r, a]) => new THREE.ConeGeometry(r, l, 6).toNonIndexed().translate(0, l / 2, 0).rotateZ(a).translate(x, -0.04, z))); g.computeVertexNormals();
      const mats = {}; for (const k in SPIKE) mats[k] = new THREE.MeshStandardMaterial({ color: SPIKE[k][0], emissive: SPIKE[k][1], emissiveIntensity: SPIKE[k][2], roughness: k === 'ice' ? 0.12 : 0.85 });
      for (let i = 0; i < MAX_SPIKES; i++) { const m = new THREE.Mesh(g, mats.stone); m.visible = false; m.castShadow = true; m.name = 'spike'; m.userData = { mats, t: 0, h: 1 }; G.scene.add(m); spikes.push(m); }
  }
  function spike(pos, fx, h) {
    const m = spikes.find((s) => !s.visible); if (!m) return;
    m.visible = true; m.material = m.userData.mats[fx] || m.userData.mats.stone; m.position.copy(pos); m.rotation.y = rnd(0, 6.283); m.userData.t = 0; m.userData.h = h * rnd(0.85, 1.15); m.scale.set(h * 0.8, 0.01, h * 0.8);
  }
  /** Lava puddles: stay on the ground for a while and set the player on fire when touched. */
  function makePuddles() {
    const g = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_PUDDLES; i++) {
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: { uT: { value: 0 }, uK: { value: 0 }, uSeed: { value: i * 7.3 } },
        vertexShader: 'varying vec2 vP; void main(){ vP=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: `uniform float uT,uK,uSeed; varying vec2 vP;
          float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f*=f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
          void main(){ vec2 q=vP*3.+uSeed; float r=length(vP)+(n(q*.8)-.5)*.34, a=smoothstep(uK*.86,uK*.8,r); if(a<.01) discard;
            float c=n(q*1.4+vec2(uT*.35,-uT*.2)+n(q*2.+uT*.25)*1.6), rim=smoothstep(uK*.55,uK*.82,r), hot=smoothstep(.3,.75,c)*(1.-rim*.85);
            vec3 col=mix(vec3(.025,.006,.003),mix(vec3(.42,.035,.002),vec3(1.0,.27,.02),hot*hot),clamp(hot+.28*(1.-rim),0.,1.)); gl_FragColor=vec4(col*(.9+.15*sin(uT*3.+uSeed)),a); }` }));
      m.visible = false; m.renderOrder = 2; m.name = 'puddle'; G.scene.add(m); puddles.push(m);
    }
  }
  function puddle(e, pos, r) { const m = puddles.find((x) => !x.visible); if (!m) return; m.visible = true; m.position.set(pos.x, groundY(pos.x, pos.z, pos.y + 1) + 0.04, pos.z); m.scale.setScalar(r); m.userData = { e, t: 0, r }; }
  function updatePuddles(dt) {
    for (const m of puddles) if (m.visible) {
      const u = m.userData, k = Math.min(clamp(u.t / 0.4), clamp(PUDDLE_LIFE - u.t)); u.t += dt; if (!u.e.alive) u.t = Math.max(u.t, PUDDLE_LIFE - 1);
      m.material.uniforms.uT.value = u.t; m.material.uniforms.uK.value = k; if (u.t >= PUDDLE_LIFE) { m.visible = false; continue; }
      if (rand() < dt * 1.5) burst('fire', _c.set(m.position.x + rnd(-0.5, 0.5) * u.r, m.position.y + 0.1, m.position.z + rnd(-0.5, 0.5) * u.r), { scale: 0.25, count: 4 });
      const p = G.player.pos; if (k > 0.5 && playerOk() && Math.abs(p.y - m.position.y) < 0.4 && Math.hypot(p.x - m.position.x, p.z - m.position.z) < u.r * 0.85) G.player.burn?.(3);
    }
  }
  function updateSpikes(dt) { for (const m of spikes) if (m.visible) { const u = m.userData; u.t += dt; const k = u.t < 0.12 ? u.t / 0.12 : clamp((1.5 - u.t) / 0.5); m.scale.y = Math.max(0.01, u.h * k); if (u.t > 1.5) m.visible = false; } }
  function wave(e, pos, o = {}) {
    const mesh = waveMeshes.find((m) => !m.visible); if (!mesh) return;
    const w = { e, mesh, pos: new V3(pos.x, groundY(pos.x, pos.z, pos.y + 1), pos.z), r: o.start ?? 1, speed: o.speed ?? 9, max: o.max ?? 16, mult: o.mult ?? 0.8, color: o.color ?? e.def.color, done: false };
    mesh.visible = true; mesh.position.copy(w.pos); mesh.material.color.set(w.color); mesh.scale.set(w.r, 0.8, w.r);
    waves.push(w); burst('dust', w.pos, { count: 14, scale: 1.5 });
  }
  function updateWaves(dt) {
    for (let i = waves.length - 1; i >= 0; i--) {
      const w = waves[i], r0 = w.r; w.r += w.speed * dt;
      const fade = clamp((w.max - w.r) / 3);
      w.mesh.scale.set(w.r, 0.35 + 0.5 * fade, w.r); w.mesh.material.color.set(w.color).multiplyScalar(2.2 * fade);
      if (!w.done && playerOk()) {
        const p = G.player.pos, d = Math.hypot(p.x - w.pos.x, p.z - w.pos.z);
        if (d >= r0 - 0.35 && d <= w.r + 0.35 && p.y - w.pos.y < 0.55 && p.y - w.pos.y > -1.5) {
          w.done = true; if (G.arena?.hides(w.pos, p)) continue; _p.set(p.x - w.pos.x, 0, p.z - w.pos.z); if (_p.lengthSq() < 1e-4) _p.set(0, 0, 1);
          hurtPlayer(w.e, w.mult, { knockback: 7, heavy: true, remote: true }, _p);
        }
      }
      if (w.r >= w.max || !w.e.alive) { w.mesh.visible = false; waves.splice(waves.indexOf(w), 1); }
      if (!waves.length) break;
    }
  }

  // ───────────────────────────── projectiles ─────────────────────────────
  function muzzleOf(e, out) {
    const m = e.model.muzzle;
    if (m && m.getWorldPosition) { sync(e); m.updateWorldMatrix(true, false); m.getWorldPosition(out); if (Number.isFinite(out.x) && out.distanceTo(e.pos) < e.height * 1.8 + 2) return out; }
    return out.set(e.pos.x + Math.sin(e.yaw) * (e.radius + 0.3), e.pos.y + e.height * 0.7, e.pos.z + Math.cos(e.yaw) * (e.radius + 0.3));
  }
  /** Aim point with target leading for a projectile of the given speed. */
  function aim(from, speed, gravity, lead, out) {
    const p = G.player.pos, v = G.player.vel;
    out.set(p.x, p.y + 1.05, p.z);
    let t = from.distanceTo(out) / speed;
    for (let k = 0; k < 2; k++) { out.set(p.x + (v ? v.x : 0) * t * lead, p.y + 1.05, p.z + (v ? v.z : 0) * t * lead); t = from.distanceTo(out) / speed; }
    out.sub(from).normalize().multiplyScalar(speed); out.y += 0.5 * gravity * t;
    return out;
  }
  const Z = new V3(0, 0, 1);
  function spawnProjectile(e, kind, from, vel, o = {}) {
    // a muzzle poking through a wall must not shoot through it
    const v0 = vel.clone(); // callers pass scratch vectors
    _a.set(e.pos.x, from.y, e.pos.z); _b.subVectors(from, _a); const l = _b.length();
    let start = from;
    if (l > 0.05) { const h = G.physics.raycast(_a, _b.multiplyScalar(1 / l), l); if (h) start = _a.addScaledVector(_b, Math.max(0, h.dist - 0.1)); }
    const p = { e, kind, pos: new V3().copy(start), vel: v0, g: o.gravity || 0, life: o.life ?? 5, mult: o.mult ?? 1, r: o.radius ?? 0.18, splash: o.splash || 0, knockback: o.knockback ?? 3, heavy: !!o.heavy, reflected: false, passed: false, fx: null, big: o.big, home: o.home || 0, status: o.status, onEnd: o.onEnd };
    p.fx = G.vfx ? guard('projectile', () => G.vfx.projectile(kind, { color: o.color, scale: o.scale || 1, dir: v0.clone().normalize() })) : null;
    place(p); projectiles.push(p); return p;
  }
  function place(p) {
    if (!p.fx) return;
    guard('proj move', () => { p.fx.setPosition(p.pos); if (p.fx.object) p.fx.object.quaternion.setFromUnitVectors(Z, _c.copy(p.vel).normalize()); });
  }
  function endProjectile(i, impact) {
    const p = projectiles[i]; projectiles.splice(i, 1);
    if (p.fx) guard('proj dispose', () => p.fx.dispose());
    if (!impact) return;
    p.onEnd?.(p); if (p.kind === 'web') { burst('dust', p.pos, { color: 0xe8f2f5, scale: 0.6 }); return; }
    if (p.splash) { burst('explosion', p.pos, { scale: p.splash / 1.8 }); sound('explosion', p.pos); } else burst(p.kind === 'iceshard' ? 'ice' : p.kind === 'rock' ? 'stone' : p.kind === 'planet' ? 'magic' : p.kind === 'fireball' ? 'fire' : 'spark', p.pos, { count: 8 });
  }
  function splashHit(p) {
    if (!p.splash) return;
    if (p.reflected) { damageInRadius({ pos: p.pos, radius: p.splash, mult: 0.8, knockback: 4, kind: 'reflect' }); return; }
    if (playerOk() && G.player.pos.distanceTo(p.pos) < p.splash + PLAYER_R) hurtPlayer(p.e, p.mult * 0.6, { knockback: p.knockback, status: p.status, remote: true }, _p.subVectors(G.player.pos, p.pos).setY(0).lengthSq() > 1e-4 ? _p : _p.copy(p.vel));
  }
  function updateProjectiles(dt) {
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i]; if (!p) continue;
      p.life -= dt; p.vel.y -= p.g * dt;
      if (p.home && !p.reflected && playerOk()) { // steers at the player, but flies straight for the last metres so it can be dodged
        const v = p.vel.length(); _c.copy(G.player.pos).sub(p.pos); _c.y += 1; if (_c.length() < 2.6) p.home = 0; else p.vel.normalize().lerp(_c.normalize(), Math.min(1, p.home * dt)).normalize().multiplyScalar(v);
      }
      const sp = p.vel.length(), step = sp * dt;
      if (p.life <= 0 || step < 1e-6) { endProjectile(i, false); continue; }
      _dir.copy(p.vel).multiplyScalar(1 / sp);
      const h = G.physics.raycast(p.pos, _dir, step + p.r); // colliders (and coarse terrain)
      let travel = h ? Math.max(0, Math.min(step, h.dist - p.r)) : step, stopped = !!h;
      // character hits inside this step
      if (!p.reflected && !p.passed && playerOk()) {
        const q = G.player.pos, t = segCapsule(p.pos, _dir, travel, q, PLAYER_R + p.r, PLAYER_H);
        if (t >= 0) {
          p.pos.addScaledVector(_dir, t);
          _p.set(p.vel.x, 0, p.vel.z); if (_p.lengthSq() < 0.01) _p.set(0, 0, 1);
          const res = hurtPlayer(p.e, p.mult, { knockback: p.knockback, heavy: p.heavy, remote: true, status: p.status }, _p);
          if (projectiles[i] !== p) continue; // the hit killed the player and hazards were cleared
          if (res === 'parried') {
            p.reflected = true; p.life = 4; p.g = 0;
            if (p.e.alive) _c.set(p.e.pos.x, p.e.pos.y + p.e.height * 0.55, p.e.pos.z).sub(p.pos); else _c.copy(p.vel).negate();
            p.vel.copy(_c.normalize()).multiplyScalar(Math.max(sp * 1.4, 18)); place(p); continue;
          }
          if (res === 'dodged') { p.passed = true; travel -= t; } else { endProjectile(i, true); continue; }
        }
      } else if (p.reflected) {
        let hitE = null;
        for (const e of list) if (e.alive && (closest(e, p.pos), segCapsule(p.pos, _dir, travel, _c.set(spot.x, e.pos.y, spot.z), spot.r + p.r + 0.1, e.height)) >= 0) { hitE = e; break; }
        if (hitE) { const d = _dir.clone(); if (p.splash) splashHit(p); damage(hitE, 1.6, { knockback: 5, dir: d, kind: 'reflect', stagger: 60 }); const k = projectiles.indexOf(p); if (k >= 0) endProjectile(k, true); continue; }
      }
      p.pos.addScaledVector(_dir, travel);
      const gy = G.physics.heightAt(p.pos.x, p.pos.z);
      if (p.pos.y < gy + 0.03) { p.pos.y = gy + 0.05; stopped = true; }
      if (stopped) { splashHit(p); const k = projectiles.indexOf(p); if (k >= 0) endProjectile(k, true); continue; }
      place(p);
    }
  }
  /** Distance along a horizontal-ish segment at which it enters a vertical capsule/cylinder, or -1. */
  function segCapsule(o, d, len, feet, r, h) {
    const dx = o.x - feet.x, dz = o.z - feet.z, A = d.x * d.x + d.z * d.z, B = dx * d.x + dz * d.z, C = dx * dx + dz * dz - r * r;
    let t = 0;
    if (C > 0) { if (A < 1e-8) return -1; const D = B * B - A * C; if (D < 0) return -1; t = (-B - Math.sqrt(D)) / A; if (t < 0 || t > len) return -1; }
    const y = o.y + d.y * t;
    if (y < feet.y - 0.15 || y > feet.y + h + 0.15) { // steep shots: enter through the top
      if (d.y < -0.2 && y > feet.y + h) { const t2 = (feet.y + h - o.y) / d.y; if (t2 > len || t2 < t) return -1; const ex = dx + d.x * t2, ez = dz + d.z * t2; return ex * ex + ez * ez <= r * r ? t2 : -1; }
      return -1;
    }
    return t;
  }

  // ───────────────────────────── movement ─────────────────────────────
  function groundY(x, z, maxY) { return G.physics.groundAt(x, z, maxY, 0.2).y; }
  function hazardAt(x, y, z) {
    const hs = level && level.hazards; if (!hs || !hs.length) return null;
    _c.set(x, y, z); for (const h of hs) if (h.test(_c)) return h;
    return null;
  }
  function inBounds(e, x, z, pad = 0.5) {
    const b = level && level.bounds; if (b && (x < b.minX + pad || x > b.maxX - pad || z < b.minZ + pad || z > b.maxZ - pad)) return false;
    if (e.isBoss || e.summoned) { const a = level.boss.arena; return Math.hypot(x - a.center.x, z - a.center.z) < a.radius - e.radius * 0.8; }
    return true;
  }
  /** Walks sample points ahead: refuses ledges, cliffs, hazards and the edge of the arena. */
  function pathSafe(e, nx, nz, dist) {
    const hov = e.def.hover || 0; let y = e.pos.y - (e.flying ? hov : 0);
    const st = 0.4, n = Math.ceil(dist / st);
    for (let i = 1; i <= n; i++) {
      const d = Math.min(dist, i * st), x = e.pos.x + nx * d, z = e.pos.z + nz * d;
      if (!inBounds(e, x, z)) return false;
      const g = groundY(x, z, y + 0.55);
      if (e.flying) { if (y - g > 7 || g - y > 3) return false; if (g < y - 1.5) continue; } else { if (y - g > 0.8 || g - y > 0.75) return false; if (hazardAt(x, g + 0.05, z)) return false; }
      y = g;
    }
    return true;
  }
  /** Like pathSafe, but also keeps the shoulders clear of ledges when walking along an edge. */
  function clearWay(e, nx, nz, dist) {
    if (!pathSafe(e, nx, nz, dist)) return false;
    if (e.flying) return true;
    for (const s of SIDES) {
      const x = e.pos.x + (nx * 0.64 + nz * s) * 0.7, z = e.pos.z + (nz * 0.64 - nx * s) * 0.7, g = groundY(x, z, e.pos.y + 0.55);
      if (e.pos.y - g > 1.05 || hazardAt(x, g + 0.05, z)) return false;
    }
    return true;
  }
  const SIDES = [0.77, -0.77];
  const TRY = [0, 0.6, 1.2, 1.9];
  function steer(e, dx, dz, speed, dt) {
    const l = Math.hypot(dx, dz);
    if (l < 1e-4 || speed <= 0) { stop(e, dt); return false; }
    if (e.chillT > 0) speed *= e.isBoss ? 0.75 : 0.5;
    const base = Math.atan2(dx, dz), look = e.radius + 0.7 + speed * 0.06;
    if (e.detourT > 0) e.detourT -= dt; else e.detour = 0;
    let found = false, ang = 0;
    if (e.detour && clearWay(e, Math.sin(base + e.detour), Math.cos(base + e.detour), look)) { ang = e.detour; found = true; }
    for (let k = 0; k < TRY.length && !found; k++) for (const s of k ? [e.side, -e.side] : [1]) {
      const a = base + TRY[k] * s;
      if (clearWay(e, Math.sin(a), Math.cos(a), look)) { ang = TRY[k] * s; found = true; if (k) { e.detour = ang; e.detourT = 0.35; } break; }
    }
    if (!found) { stop(e, dt); e.blocked += dt; return false; }
    // pressed against a collider: slide sideways for a moment
    if (e.hitWall && e.speed < speed * 0.45 && e.detourT <= 0) { e.side = -e.side; e.detour = 1.25 * e.side; e.detourT = 0.8; e.blocked += 0.5; }
    const a = base + ang;
    e.mv.x = damp(e.mv.x, Math.sin(a) * speed, 9, dt); e.mv.z = damp(e.mv.z, Math.cos(a) * speed, 9, dt);
    if (ang === 0) e.blocked = Math.max(0, e.blocked - dt * 0.5);
    return true;
  }
  function stop(e, dt, k = 12) { e.mv.x = damp(e.mv.x, 0, k, dt); e.mv.z = damp(e.mv.z, 0, k, dt); }
  function face(e, yaw, dt, rate = 9) { e.yaw = wrapAngle(dampAngle(e.yaw, yaw, rate, dt)); }
  function facePlayer(e, dt, rate) { const p = G.player.pos; face(e, Math.atan2(p.x - e.pos.x, p.z - e.pos.z), dt, rate); }

  function physicsStep(e, dt) {
    const airborne = e.atk && e.atk.data.air;
    if (!airborne && e.mv.x * e.mv.x + e.mv.z * e.mv.z > 0.01 && (e.onGround || e.flying)) { // last line of defence against ledges
      const s = Math.hypot(e.mv.x, e.mv.z); if (!clearWay(e, e.mv.x / s, e.mv.z / s, e.radius * 0.5 + 0.35 + s * dt)) { e.mv.x = 0; e.mv.z = 0; }
    }
    e.vel.x = e.mv.x + e.kb.x; e.vel.z = e.mv.z + e.kb.z;
    if (e.alive && !e.isBoss) for (const o of list) { // separation
      if (o === e || !o.alive || o.asleep) continue;
      const dx = e.pos.x - o.pos.x, dz = e.pos.z - o.pos.z, m = e.radius + o.radius + 0.35, q = dx * dx + dz * dz;
      if (q < m * m && Math.abs(e.pos.y - o.pos.y) < 2.5) { const d = Math.sqrt(q) || 0.01, f = (m - d) * 9 / d; const sx = (q ? dx : e.side * 0.01) * f, sz = (q ? dz : 0.01) * f; const sl = Math.hypot(sx, sz); if (sl > 0.01 && (airborne || clearWay(e, sx / sl, sz / sl, e.radius + 0.4))) { e.vel.x += sx; e.vel.z += sz; } }
    }
    if (e.alive && !e.isBoss && playerOk() && Math.abs(G.player.pos.y - e.pos.y) < Math.max(e.height, 1.5)) {
      const p = G.player.pos, dx = e.pos.x - p.x, dz = e.pos.z - p.z, m = e.radius + PLAYER_R, d = Math.hypot(dx, dz) || 0.01;
      if (d < m) {
        e.vel.x += (dx / d) * (m - d) * 9; e.vel.z += (dz / d) * (m - d) * 9;
      }
    }
    if (e.flying && !(e.atk && e.atk.data.fly)) {
      e.bob += dt * 2.4; const g = groundY(e.pos.x, e.pos.z, e.pos.y + 0.5), want = g + (e.def.hover || 0) + Math.sin(e.bob) * 0.18;
      e.vel.y = clamp((want - e.pos.y) * 4, -5, 5);
    }
    G.physics.moveCharacter(e, dt);
    e.kb.multiplyScalar(Math.exp(-(e.onGround || e.flying ? 6 : 1.5) * dt));
    if (e.isBoss && level) { // never leaves the arena
      const a = level.boss.arena, dx = e.pos.x - a.center.x, dz = e.pos.z - a.center.z, d = Math.hypot(dx, dz), m = Math.max(1, a.radius - e.radius * 0.8);
      if (d > m) { e.pos.x = a.center.x + dx / d * m; e.pos.z = a.center.z + dz / d * m; }
    }
    if (!Number.isFinite(e.pos.x + e.pos.y + e.pos.z)) { e.pos.copy(e.home); e.vel.set(0, 0, 0); e.mv.set(0, 0, 0); e.kb.set(0, 0, 0); }
    const sp = Math.hypot(e.pos.x - e.px, e.pos.z - e.pz) / Math.max(dt, 1e-4); e.speed = damp(e.speed, Math.min(sp, 16), 12, dt); e.px = e.pos.x; e.pz = e.pos.z;
    if (e.alive && !e.flying) {
      if (level && level.killY !== undefined && e.pos.y < level.killY) { if (e.isBoss) hardReset(e); else die(e); return; }
      if (e.onGround && !e.isBoss) { const hz = hazardAt(e.pos.x, e.pos.y + 0.05, e.pos.z); if (hz) { e.hp -= hz.instakill ? e.maxHp : e.maxHp * 0.4 * dt; e.barT = 3; if (e.hp <= 0) die(e); } }
    }
  }

  // ───────────────────────────── regular attacks ─────────────────────────────
  function strikeMelee(e, d) {
    if (d.fx) { _c.set(e.pos.x + Math.sin(e.yaw) * 1.2, e.pos.y + 0.6, e.pos.z + Math.cos(e.yaw) * 1.2); burst(d.fx, _c, { count: 8 }); }
    if (!playerOk() || !inArc(e, d.reach, d.arc)) return;
    hurtPlayer(e, d.mult, d);
  }
  function startAttack(e, d) {
    const S = d.dur * 0.5;
    anim(e, d.action, d.dur);
    attackGap = 0.3;
    if (d.kind === 'melee') {
      begin(e, d, [[S, () => strikeMelee(e, d)]], d.dur, (a) => {
        if (d.lunge && a.t > S * 0.55 && a.t < S) { const l = toPlayer(e); const k = l > e.radius + PLAYER_R + 0.5 ? d.lunge : 0; e.mv.set(Math.sin(e.yaw) * k, 0, Math.cos(e.yaw) * k); } else if (a.t >= S) e.mv.multiplyScalar(0.8);
      });
    } else if (d.kind === 'leap') {
      const a = begin(e, d, [
        [d.dur * 0.2, (at) => {
          const l = toPlayer(e), T = d.dur * 0.36; let dist = clamp(l - e.radius - 0.5, 0, d.max);
          e.yaw = Math.atan2(_dir.x, _dir.z); const nx = _dir.x, nz = _dir.z;
          while (dist > 0.5 && !pathSafe(e, nx, nz, dist + 0.6)) dist -= 1;
          at.turn = false; if (dist <= 0.5) return;
          at.data.air = true; at.data.T = T; e.mv.set(nx * dist / T, 0, nz * dist / T); e.vel.y = GRAVITY * T * 0.5; e.onGround = false;
        }],
        [S, () => strikeMelee(e, d)],
      ], d.dur, (at, dt) => { if (at.data.air) { if (at.t > S && (e.onGround || at.t > d.dur * 0.85)) { at.data.air = false; e.mv.multiplyScalar(0.12); } } else if (at.t > d.dur * 0.2) stop(e, dt, 10); });
      a.data.air = false;
    } else if (d.kind === 'shoot') {
      begin(e, d, [[S, () => {
        if (!playerOk()) return;
        muzzleOf(e, _p); const from = _p.clone(); const v = aim(from, d.speed, d.gravity, 0.75, _b).clone();
        for (let i = 0; i < d.count; i++) {
          const o = (i - (d.count - 1) / 2) * d.spread, c = Math.cos(o), s = Math.sin(o);
          spawnProjectile(e, d.proj, from, _b.set(v.x * c + v.z * s, v.y, -v.x * s + v.z * c), d);
        }
        sound(d.proj, e.pos);
      }]], d.dur);
    } else if (d.kind === 'slam') {
      const a = begin(e, d, [], d.dur); a.turn = false;
      const l = toPlayer(e); e.yaw = Math.atan2(_dir.x, _dir.z); const k = Math.min(d.ahead, Math.max(l, e.radius + 0.4));
      zone(e, { pos: _p.set(e.pos.x + _dir.x * k, e.pos.y, e.pos.z + _dir.z * k), radius: d.radius, delay: S, mult: d.mult, knockback: d.knockback, atk: a, big: true, shake: 0.2, fx: d.fx || 'stone', color: d.color ?? 0xff7a30 });
    } else if (d.kind === 'charge') startCharge(e, d, e.radius + 0.35);
  }
  /** Wind-up with a line telegraph, then a rush that ends at walls, ledges, range or on contact. */
  function startCharge(e, d, half) {
    const S = d.dur * 0.5; toPlayer(e); const yaw = Math.atan2(_dir.x, _dir.z), nx = _dir.x, nz = _dir.z;
    let len = d.length || d.max + 2; while (len > 1 && !pathSafe(e, nx, nz, len)) len -= 1;
    e.yaw = yaw;
    const T = S + len / d.speed + 0.12; let puff = 0;
    const a = begin(e, d, [[S, (at) => { at.data.rush = true; sound('charge', e.pos); }]], T + 0.45, (at, dt) => {
      if (!at.data.rush) { const k = at.t / S; at.data.wind = at.data.end ? 0 : Math.sin(Math.min(1, k) * Math.PI * 0.5); if (!at.data.end && k > 0.15 && k < 0.8) e.mv.set(-nx * 1.1, 0, -nz * 1.1); else stop(e, dt, at.data.end ? 7 : 12); return; } // gathers itself backwards, skids to a halt afterwards
      if (at.t > T || at.data.end) { at.data.rush = false; at.data.end = true; stop(e, dt); return; }
      if (!pathSafe(e, nx, nz, e.radius + 0.4 + d.speed * dt) || (e.hitWall && at.t > S + 0.1)) { at.data.end = true; at.data.crash = true; e.mv.set(0, 0, 0); if (d.onCrash) d.onCrash(e, at); return; }
      at.data.wind = 0; { const k = Math.min(1, 0.25 + (at.t - S) / 0.24 * 0.75); e.mv.set(nx * d.speed * k, 0, nz * d.speed * k); }
      if (!at.hit && playerOk()) {
        const l = toPlayer(e);
        if (l < half + PLAYER_R + 0.5 && _dir.x * nx + _dir.z * nz > -0.2 && Math.abs(G.player.pos.y - e.pos.y) < Math.max(2, e.height * 0.7)) { at.hit = true; const r = hurtPlayer(e, d.mult, d); if (r === 'parried' || !e.isBoss) at.data.end = true; }
      }
    });
    a.turn = false;
    a.tele = telegraph({ pos: new V3(e.pos.x, groundY(e.pos.x, e.pos.z, e.pos.y + 0.5) + 0.05, e.pos.z), radius: half, duration: S, color: d.color ?? e.def.tele ?? 0xff5a30, shape: 'line', yaw, angle: 0.5, length: len + 1 });
    return a;
  }
  function runAttack(e, dt) {
    const a = e.atk; if (!a) { setState(e, e.isBoss ? 'fight' : 'chase'); return; }
    a.t += dt;
    if (a.turn && a.t < (a.def.dur || 1) * 0.36 && playerOk()) facePlayer(e, dt, e.isBoss ? 5 : 10);
    if (!a.tick) stop(e, dt); else a.tick(a, dt);
    while (e.atk === a && a.i < a.cues.length && a.t >= a.cues[a.i][0]) a.cues[a.i++][1](a);
    if (e.atk !== a) return; // interrupted by a parry, death or reset
    if (a.t >= a.dur) finishAttack(e);
  }
  /** Seconds until the next strike of a tempo boss: fast and slow come at random, and a strike that lands always changes the pace. */
  function beat(e) {
    const quick = e.landed || e.same > 1 ? !e.quick : rand() < 0.5;
    e.same = quick === e.quick ? (e.same || 0) + 1 : 0; e.quick = quick; e.landed = false;
    return (quick ? rnd(0.42, 0.56) : rnd(1.0, 1.5)) * (e.def.haste || 1);
  }
  /** n strikes in an uneven rhythm. hit(i, d) starts strike i, which lands after d seconds; it may return its own length. */
  function string(e, def, n, hit, tick) {
    const a = begin(e, def, [], 1e9, (at, dt) => {
      const D = at.data; if (tick) tick(at, dt); else stop(e, dt); if ((D.w -= dt) > 0) return;
      if (D.i >= n) { at.dur = at.t; return; } const d = D.i ? beat(e) : rnd(0.65, 0.85); D.w = (hit(D.i++, d, at) ?? d) + 0.1;
    });
    a.turn = false; a.data.w = 0; a.data.i = 0; e.cds[def.name] = time + (def.cd || 0) + n; return a;
  }
  function finishAttack(e) {
    const a = e.atk; e.atk = null; e.mv.multiplyScalar(0.3); if (e.isBoss) e.flying = false;
    const rec = a.def.recover ?? (e.isBoss ? 1.2 : rnd(0.35, 0.6)); setState(e, 'recover', e.def.tempo ? rec * (beat(e) < 0.6 ? 0.35 : 1.3) : rec);
    e.cool = rnd(e.def.cool ? e.def.cool[0] : 0, e.def.cool ? e.def.cool[1] : 0);
  }
  const picks = [];
  function pickAttack(e, d) {
    picks.length = 0; let sum = 0;
    for (const a of e.def.attacks) if (d >= a.min && d <= a.max + e.radius + 2 && !(e.cds[a.name] > time)) { const w = a.w * (e.last === a.name ? 0.5 : 1); picks.push(a, w); sum += w; }
    let r = rand() * sum; for (let i = 0; i < picks.length; i += 2) { r -= picks[i + 1]; if (r <= 0) return picks[i]; }
    return null;
  }
  function tryAttack(e, d, dy) {
    if (e.cool > 0 || attackGap > 0) return false;
    if (!e.plan || time > e.planT || d < e.plan.min) { e.plan = pickAttack(e, d); e.planT = time + 1.6; } // commit to one attack, then close in for it
    const a = e.plan; if (!a || d > a.max + e.radius) return false;
    if (!a.ranged && (Math.abs(dy) > 1.7 + (e.def.hover || 0) || !e.los)) return false;
    if (a.ranged && !e.los) return false;
    if ((a.kind === 'leap' || a.kind === 'charge')) { toPlayer(e); if (!pathSafe(e, _dir.x, _dir.z, Math.max(1, d - 1))) return false; }
    if (!takeToken(e, a.ranged)) return false;
    e.plan = null; if (e.brood) spitBrood(e); else startAttack(e, a); return true;
  }

  // ───────────────────────────── regular AI ─────────────────────────────
  function alert(e) {
    if (!e.alive || e.isBoss || !(e.state === 'idle' || e.state === 'return')) return;
    setState(e, 'notice', rnd(0.45, 0.7)); anim(e, 'roar', 0.8); sound('alert', e.pos, { volume: 0.6 }); e.blocked = 0;
  }
  function think(e, dt) {
    const p = G.player.pos, alive = playerOk(), dx = p.x - e.pos.x, dz = p.z - e.pos.z, d = Math.hypot(dx, dz), dy = p.y - e.pos.y, def = e.def;
    e.t += dt; if (e.cool > 0) e.cool -= dt; if (e.blinkCd > 0) e.blinkCd -= dt;
    if ((e.losT -= dt) <= 0) { e.losT = 0.22; e.los = d < def.sight * 2 && G.physics.lineOfSight(_a.set(e.pos.x, e.pos.y + e.height * 0.8, e.pos.z), _b.set(p.x, p.y + 1.4, p.z)); }
    const homeD = Math.hypot(e.pos.x - e.home.x, e.pos.z - e.home.z);
    const engaged = e.state === 'chase' || e.state === 'circle' || e.state === 'recover' || e.state === 'notice';
    if (engaged && (!alive || (!e.summoned && homeD > LEASH) || d > def.sight * 2 || e.blocked > 6)) { releaseToken(e); setState(e, 'return'); e.blocked = 0; }
    switch (e.state) {
      case 'spawning': stop(e, dt); if (alive) facePlayer(e, dt); if (e.t > e.stateDur) setState(e, 'chase'); break;
      case 'idle': {
        if (alive && !calmAt && d < def.sight && Math.abs(dy) < 9 && e.los) {
          const front = Math.abs(wrapAngle(Math.atan2(dx, dz) - e.yaw)) < 1.25;
          if (front || d < def.sight * 0.5) { alert(e); for (const o of list) if (o !== e && !o.isBoss && o.state === 'idle' && o.pos.distanceToSquared(e.pos) < 100) alert(o); break; }
        }
        const wx = e.wander.x - e.pos.x, wz = e.wander.z - e.pos.z, wl = Math.hypot(wx, wz);
        if (wl > 0.5 && e.wanderT > -6 && steer(e, wx, wz, def.walk, dt)) { face(e, Math.atan2(e.mv.x, e.mv.z), dt, 5); e.wanderT -= dt; if (e.wanderT <= -6) e.wander.copy(e.pos); } else {
          stop(e, dt); if (wl > 0.5) e.wander.copy(e.pos);
          if (e.wanderT < 0) e.wanderT = rnd(1.5, 5);
          if ((e.wanderT -= dt) <= 0) { e.wanderT = 0; const a = rnd(0, 6.283), r = Math.sqrt(rand()) * (e.patrol || 0); if (r > 0.7) e.wander.set(e.home.x + Math.sin(a) * r, e.home.y, e.home.z + Math.cos(a) * r); else e.wanderT = rnd(1.5, 5); }
        }
        break;
      }
      case 'notice': stop(e, dt); facePlayer(e, dt); if (e.t > e.stateDur) setState(e, 'chase'); break;
      case 'chase': {
        if (tryAttack(e, d, dy)) break;
        const keep = def.keep;
        if (keep) {
          if (def.blink && d < 4.5 && e.blinkCd <= 0 && blink(e)) break;
          if (d < keep[0] && steer(e, -dx, -dz, def.run * 0.8, dt)) { facePlayer(e, dt); break; }
          if (d <= keep[1] && e.los) { setState(e, 'circle', rnd(1.2, 2.6)); break; }
        } else if (d < def.circle && (e.cool > 0 || tokensUsed('melee') >= MAX_MELEE)) { setState(e, 'circle', rnd(0.8, 2)); e.side = rand() < 0.5 ? -1 : 1; break; }
        if (!keep && d < e.radius + PLAYER_R + 0.45) { stop(e, dt); facePlayer(e, dt); break; }
        const moving = steer(e, dx, dz, def.run, dt);
        if (moving && e.detour === 0) facePlayer(e, dt); else if (moving) face(e, Math.atan2(e.mv.x, e.mv.z), dt, 7); else facePlayer(e, dt);
        break;
      }
      case 'circle': {
        if (tryAttack(e, d, dy)) break;
        const R = def.keep ? (def.keep[0] + def.keep[1]) / 2 : def.circle, k = clamp((d - R) / 2, -1, 1), l = d || 1;
        const tx = dx / l * k + -dz / l * e.side, tz = dz / l * k + dx / l * e.side;
        if (def.blink && d < 4 && e.blinkCd <= 0 && blink(e)) break;
        if (!steer(e, tx, tz, def.run * (def.circleSpeed || 0.42), dt)) e.side = -e.side;
        facePlayer(e, dt);
        if (e.t > e.stateDur || d > R + (def.keep ? 8 : 3.5) || (def.keep && !e.los)) { if (rand() < 0.4) e.side = -e.side; setState(e, 'chase'); }
        break;
      }
      case 'attack': runAttack(e, dt); break;
      case 'recover': stop(e, dt); if (e.t > 0.2) facePlayer(e, dt, 5); if (e.t > e.stateDur) { releaseToken(e); setState(e, 'chase'); } break;
      case 'stagger': stop(e, dt); if (e.t > e.stateDur) { e.vulnerable = 1; e.poise = e.maxPoise; e.guardUp = !!def.shield; e.cool = Math.max(e.cool, 0.25); setState(e, 'chase'); } break;
      case 'dazed': stop(e, dt); if ((e.dazeT -= dt) <= 0) { e.dazeT = 1.5; anim(e, 'stagger', 1.6); burst('magic', _c.set(e.pos.x, e.pos.y + e.height + 0.3, e.pos.z), { color: 0xffd27a, scale: 0.6, count: 7 }); }
        if (e.t > e.stateDur) { e.spared = true; e.hp = Math.round(e.maxHp * 0.3); e.poise = e.maxPoise; setState(e, 'chase'); e.cool = 0.4; anim(e, 'spawn', 0.7); sound('roar', e.pos, { volume: 0.6 }); } break;
      case 'return': {
        const hx = e.home.x - e.pos.x, hz = e.home.z - e.pos.z, hl = Math.hypot(hx, hz);
        e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.2 * dt);
        if (hl < 1) { setState(e, 'idle'); e.wander.copy(e.home); e.hp = e.maxHp; break; }
        if (alive && d < 7 && homeD < LEASH * 0.6 && e.los && e.t > 1.5) { setState(e, 'chase'); e.blocked = 0; break; }
        steer(e, hx, hz, def.run * 0.85, dt); if (Math.hypot(e.mv.x, e.mv.z) > 0.3) face(e, Math.atan2(e.mv.x, e.mv.z), dt, 7);
        if (e.t > 9 && (d > 22 || !e.los)) hardReset(e); else if (e.t > 25) { burst('dust', e.pos, { count: 12 }); hardReset(e); }
        break;
      }
    }
  }
  function blink(e) {
    const p = G.player.pos;
    for (let k = 0; k < 8; k++) {
      const a = Math.atan2(e.pos.x - p.x, e.pos.z - p.z) + rnd(-1.4, 1.4), r = rnd(6, 9), x = e.pos.x + Math.sin(a) * r, z = e.pos.z + Math.cos(a) * r, y = groundY(x, z, e.pos.y + 1.2);
      if (!inBounds(e, x, z, 1) || Math.abs(y - e.pos.y) > 1.5 || hazardAt(x, y + 0.05, z) || Math.hypot(x - e.home.x, z - e.home.z) > e.LEASH * 0.8) continue;
      _a.set(e.pos.x, e.pos.y + 1, e.pos.z); _b.set(x, y + 1, z); if (!G.physics.lineOfSight(_a, _b)) continue;
      burst('magic', _a.clone(), { color: e.def.color, count: 20 }); e.pos.set(x, y, z); e.px = x; e.pz = z; e.vel.set(0, 0, 0); e.mv.set(0, 0, 0); burst('magic', _b.clone(), { color: e.def.color, count: 20 });
      sound('blink', e.pos); e.blinkCd = 7; e.cool = Math.min(e.cool, 0.4); return true;
    }
    e.blinkCd = 1; return false;
  }

  // ───────────────────────────── bosses ─────────────────────────────
  const fwd = (e, k, out) => out.set(e.pos.x + Math.sin(e.yaw) * k, e.pos.y, e.pos.z + Math.cos(e.yaw) * k);
  const inArena = (e, v, pad = 1) => { const a = level.boss.arena, dx = v.x - a.center.x, dz = v.z - a.center.z, d = Math.hypot(dx, dz), m = a.radius - pad; if (d > m) { v.x = a.center.x + dx / d * m; v.z = a.center.z + dz / d * m; } return v; };
  function turnNow(e) { toPlayer(e); e.yaw = Math.atan2(_dir.x, _dir.z); }
  function fan(e, kind, n, spread, speed, mult, o = {}) {
    if (!playerOk()) return;
    muzzleOf(e, _p); const from = _p.clone(), v = aim(from, speed, o.gravity || 0, o.lead ?? 0.5, _b).clone();
    for (let i = 0; i < n; i++) { const a = n > 1 ? (i / (n - 1) - 0.5) * spread : 0, c = Math.cos(a), s = Math.sin(a); spawnProjectile(e, kind, from, _b.set(v.x * c + v.z * s, v.y, -v.x * s + v.z * c), { mult, knockback: 4, scale: 1.6, radius: 0.3, ...o }); }
    if (kind === 'iceshard') burst('ice', from, { scale: 1.6 }); sound(kind === 'web' ? 'arrow_shoot' : kind, e.pos);
  }
  /** Throws something on an arc that lands on a telegraphed circle. */
  function lob(e, kind, target, T, radius, mult, o = {}) {
    muzzleOf(e, _p); const from = _p.clone(), y = groundY(target.x, target.z, e.pos.y + 1.5);
    const g = 16, v = new V3((target.x - from.x) / T, (y - from.y + 0.5 * g * T * T) / T, (target.z - from.z) / T);
    const p = spawnProjectile(e, kind, from, v, { mult: 0, gravity: g, scale: o.size ?? 2.2, radius: 0.35, life: T + 0.05, color: o.color }); p.passed = true;
    zone(e, { pos: target, radius, delay: T, mult, remote: true, big: true, shake: 0.15, atk: null, knockback: 6, ...o });
  }
  /** Ground that keeps hurting whoever stands on it. */
  function pool(e, pos, radius, ticks, mult) { zone(e, { pos, radius, delay: 0.75, mult, remote: true, heavy: false, knockback: 0, sound: null, fx: 'magic', color: 0x6dff3a, onStrike: (z) => { if (ticks > 1) pool(e, z.pos, radius, ticks - 1, mult); } }); }
  /** A circle of small eruptions around a point; skip leaves out that many as a way through. */
  function ringOf(e, pos, R, n, o = {}, skip = 0) { const a0 = rnd(0, 6.283); for (let i = 0; i < n - skip; i++) { const a = a0 + (i / n) * 6.283; _p.set(pos.x + Math.sin(a) * R, pos.y, pos.z + Math.cos(a) * R); zone(e, { pos: _p, radius: 1.3, delay: 0.8, mult: 0.7, remote: true, heavy: false, knockback: 4, sound: null, spike: 2.2, ...o }); } }
  function rain(e, n, gap, delay, radius, mult, o = {}) {
    const cues = [];
    for (let i = 0; i < n; i++) cues.push([(o.from ?? 0.5) + i * gap, () => {
      if (!playerOk()) return; const p = G.player.pos, v = G.player.vel; const near = i % 2 === 0;
      _p.set(p.x + (near ? (v ? v.x : 0) * delay * 0.45 : rnd(-6, 6)), p.y, p.z + (near ? (v ? v.z : 0) * delay * 0.45 : rnd(-6, 6))); inArena(e, _p); _p.y = e.pos.y;
      zone(e, { pos: _p, radius, delay, mult, remote: true, big: true, shake: 0.08, knockback: 4, heavy: false, ...o.zone });
    }]);
    return cues;
  }
  function summon(e, n) {
    let live = 0; for (const o of list) if (o.summoned && o.alive) live++;
    for (let i = 0; i < n && live < 3; i++) for (let k = 0; k < 10; k++) { // looks for a free spot
      const a = rnd(0, 6.283), r = rnd(4, 7); _p.set(e.pos.x + Math.sin(a) * r, e.pos.y, e.pos.z + Math.cos(a) * r); inArena(e, _p, 2);
      const y = groundY(_p.x, _p.z, e.pos.y + 1); if (Math.abs(y - e.pos.y) > 1.2 || hazardAt(_p.x, y + 0.05, _p.z)) continue;
      _p.y = y; hatch(e, _p); live++;
      break;
    }
  }
  function hatch(e, pos) {
      const m = makeEnemy(e.def.adds, pos, Math.max(1, e.level - 1), { summoned: true, patrol: 3 });
      if (m) { m.maxHp = m.hp = Math.round(m.maxHp * 0.7); m.xp = Math.round(m.xp * 0.4); m.gold = 0; m.state = 'spawning'; m.stateDur = 1.1; m.cool = 1.2; anim(m, 'spawn', 1.0); burst(e.def.fx === 'fire' ? 'fire' : 'magic', m.pos, { color: e.def.color, count: 18 }); }
  }
  /** A chest that was no chest: wakes up where it stood. */
  function mimic(pos, yaw, lvl, drops = 1, brood = rand() < 0.5) { const m = makeEnemy('mimic', pos, lvl, { yaw, patrol: 2 }); m.brood = brood; if (brood) stock('mimicling', 3); m.drops = drops; m.state = 'spawning'; m.stateDur = 1.0; m.cool = 0.1; anim(m, 'spawn', 1.0); sound('roar', m.pos); shake(0.15, 0.3); return m; }
  /** Some mimics are mothers: before the first bite three little ones jump out of the mouth. */
  function spitBrood(e) {
    e.brood = false; anim(e, 'cast', 1.7); sound('roar', e.pos, { volume: 0.7 });
    begin(e, { name: 'brood', dur: 1.7 }, [0, 1, 2].map((i) => [0.7 + i * 0.16, () => {
      const a = e.yaw + (i - 1) * 0.75, m = makeEnemy('mimicling', _p.set(e.pos.x + Math.sin(a) * 0.5, e.pos.y, e.pos.z + Math.cos(a) * 0.5), e.level, { yaw: a, patrol: 2 }); if (!m) return;
      m.gold = m.drops = 0; m.pos.y = e.pos.y + e.height * 0.55; m.onGround = false; m.vel.y = 6.5; m.kb.set(Math.sin(a) * 4.5, 0, Math.cos(a) * 4.5); m.state = 'spawning'; m.stateDur = 0.95; m.cool = 0.3 + i * 0.25; anim(m, 'attack2', 0.9); sync(m);
      burst('magic', bodyPoint(e, _c), { color: 0xffb030, count: 14 }); sound('jump', e.pos);
    }]), 1.7);
  }
  /** Half-grown spider from a nest that was left alone too long. */
  /** something a quest calls up: worth little, so it cannot be farmed */
  function questFoe(type, pos, lvl) { const m = makeEnemy(type, pos, lvl, { patrol: 3 }); if (!m) return null; m.xp = Math.round(m.xp * 0.3); m.gold = m.drops = 0; m.state = 'spawning'; m.stateDur = 0.8; m.cool = 0.8; anim(m, 'spawn', 0.8); return m; }
  function nestling(pos, lvl) { const m = makeEnemy('spiderling', pos, lvl, { patrol: 3 }); m.maxHp = m.hp = Math.round(m.maxHp * 0.5); m.xp = Math.round(m.xp * 0.3); m.gold = m.drops = 0; m.model.object.scale.multiplyScalar(0.7); m.state = 'spawning'; m.stateDur = 0.8; m.cool = 0.8; anim(m, 'spawn', 0.8); return m; }
  const liveAdds = () => { let n = 0; for (const o of list) if (o.summoned && o.alive) n++; return n; };
  // helpers that build one pattern
  const P = {
    slam: (name, dur, ahead, radius, mult, o = {}) => ({ name, min: 0, max: ahead + radius * 0.8, dur, recover: 1.3, w: 3, ...o, run(e, def) {
      turnNow(e); anim(e, o.action || 'slam', dur); const a = begin(e, def, [], dur + 0.1); a.turn = false;
      const target = fwd(e, ahead, new V3());
      zone(e, { pos: target, radius, delay: dur / 2, mult, atk: a, big: true, shake: 0.4, onStrike: (z) => o.after && o.after(e, z) });
    } }),
    sweep: (name, dur, reach, arc, mult, o = {}) => ({ name, min: 0, max: reach * 0.9, dur, recover: 1.0, w: 3, ...o, run(e, def) {
      turnNow(e); anim(e, o.action || 'attack1', dur); const a = begin(e, def, [], dur + 0.05); a.turn = false;
      zone(e, { pos: e.pos, shape: 'cone', radius: reach, angle: arc * DEG, yaw: e.yaw, delay: dur / 2, mult, atk: a, knockback: 8, shake: 0.15, sound: 'swing', onStrike: (z) => o.after && o.after(e, z) });
    } }),
    rings: (name, n, gap, o = {}) => ({ name, min: 0, max: 18, dur: 1.4, recover: 1.2, w: 2, cd: 9, ...o, run(e, def) {
      const cues = []; for (let i = 0; i < n + (e.phase > 2 ? 1 : 0); i++) { const t = i * gap; cues.push([t, () => { anim(e, 'slam', 1.4); telegraph({ pos: e.pos.clone().setY(e.pos.y + 0.05), radius: 2.6, duration: 0.7, color: e.def.tele, shape: 'circle', yaw: 0, angle: 6.28, length: 2.6 }); }], [t + 0.7, () => { shake(0.35, 0.3); burst('slam', e.pos, { count: 24, scale: 1.8, color: e.def.color }); sound('slam', e.pos); wave(e, e.pos, { speed: o.speed ?? 9, max: level.boss.arena.radius * 1.3, mult: 0.8 }); }]); }
      cues.sort((x, y) => x[0] - y[0]); begin(e, def, cues, cues[cues.length - 1][0] + 0.7);
    } }),
    leap: (name, o = {}) => ({ name, min: 3.5, max: 22, dur: 1.9, recover: 1.6, w: 3, cd: 7, ...o, run(e, def) {
      anim(e, 'slam', 2.2); const T = 0.75, S = 1.1; const target = new V3();
      const a = begin(e, def, [[S - T, (at) => {
        const p = G.player.pos, v = G.player.vel; target.set(p.x + (v ? v.x : 0) * 0.35, e.pos.y, p.z + (v ? v.z : 0) * 0.35); inArena(e, target, e.radius + 0.4);
        target.y = groundY(target.x, target.z, e.pos.y + 1.5); if (hazardAt(target.x, target.y + 0.05, target.z)) target.copy(e.home);
        e.yaw = Math.atan2(target.x - e.pos.x, target.z - e.pos.z); at.turn = false; at.data.air = true; at.data.fly = false;
        e.mv.set((target.x - e.pos.x) / T, 0, (target.z - e.pos.z) / T); e.vel.y = GRAVITY * T * 0.5 + (target.y - e.pos.y) / T; e.onGround = false;
        zone(e, { pos: target, radius: o.radius ?? 3.6, delay: T, mult: 1.35, atk: at, big: true, shake: 0.5, onStrike: () => { at.data.air = false; e.mv.set(0, 0, 0); if (e.phase > 1) o.land(e, target); } });
      }]], 2.2, (at, dt) => { if (!at.data.air) stop(e, dt); });
      a.turn = true;
    } }),
    charge: (name, o = {}) => ({ name, kind: 'charge', min: 3.5, max: 20, dur: 1.9, speed: 13, mult: 1.3, knockback: 12, heavy: true, recover: 1.4, w: 3, cd: 8, ...o, run(e, def) { anim(e, 'charge', 1.9); def.length = level.boss.arena.radius * 1.6; startCharge(e, def, e.radius * 0.9 + 0.3); } }),
    summon: (name, n, o = {}) => ({ name, min: 0, max: 40, dur: 1.8, recover: 0.9, w: 3, cd: 24, phase: 2, when: () => liveAdds() === 0, ...o, run(e, def) { anim(e, 'roar', 1.8); begin(e, def, [[0.9, () => { shake(0.2, 0.4); sound('roar', e.pos); summon(e, n + (e.phase > 2 ? 1 : 0)); }]], 1.8); } }),
  };
  const PATTERNS = {
    mossking: [
      { name: 'swings', min: 0, max: 5.5, dur: 1.4, recover: 0.8, w: 7, run(e, def) { // plain fists, left and right, stepping in as he swings
        const n = 2 + (e.phase > 1 ? 1 : 0), gap = 0.95, cues = [], a = begin(e, def, cues, n * gap + 0.35, (at, dt) => { const k = at.t % gap; if (k < 0.5 && at.t < n * gap && playerOk() && toPlayer(e) > e.radius + 1.6) e.mv.set(Math.sin(e.yaw) * 4.5, 0, Math.cos(e.yaw) * 4.5); else stop(e, dt); }); a.turn = false;
        for (let i = 0; i < n; i++) cues.push([i * gap, () => { turnNow(e); anim(e, i % 2 ? 'attack2' : 'attack1', 1.1); zone(e, { pos: e.pos, shape: 'cone', radius: 5.2, angle: 120 * DEG, yaw: e.yaw, delay: 0.55, mult: i === 2 ? 0.85 : 0.6, atk: a, heavy: false, knockback: i === 2 ? 7 : 3, sound: 'swing_heavy', silent: true }); }]);
      } },
      P.slam('fistfall', 2.0, 3.0, 3.4, 1.3, { after: (e, z) => { if (e.phase > 1) wave(e, z.pos, { max: 14, mult: 0.7 }); } }),
      P.sweep('rootsweep', 1.8, 6.0, 165, 1.05),
      { name: 'boulders', min: 2.5, max: 40, dur: 1.8, recover: 1.0, w: 3, cd: 4, run(e, def) {
        const n = e.phase, gap = 0.55, cues = [];
        for (let i = 0; i < n; i++) { cues.push([i * gap + (i ? 0.45 : 0), () => anim(e, 'cast', i ? 1.0 : 1.9)], [0.95 + i * (gap + 0.45), () => { if (!playerOk()) return; const p = G.player.pos, v = G.player.vel; _c.set(p.x + (v ? v.x : 0) * 0.5, e.pos.y, p.z + (v ? v.z : 0) * 0.5); lob(e, 'rock', inArena(e, _c).clone(), 1.0, 2.6, 1.1); }]); }
        cues.sort((x, y) => x[0] - y[0]); begin(e, def, cues, 1.4 + n * 0.7).turn = true;
      } },
      P.charge('stampede', { onCrash: (e, at) => { shake(0.5, 0.4); burst('stone', e.pos, { count: 30, scale: 2 }); at.def = { ...at.def, recover: 2.6 }; anim(e, 'stagger', 2.4); at.dur = at.t + 0.1; } }),
      P.rings('quake', 2, 1.15),
      { name: 'rootchase', min: 3, max: 40, dur: 1.6, recover: 1.0, w: 5, cd: 8, run(e, def) { // roots sprout one after another, crawl after the player and hold whoever they catch
        turnNow(e); anim(e, 'slam', 1.4); const at0 = fwd(e, 1.5, new V3()), n = 9 + e.phase * 2, cues = [], chase = { caught: false }; let yaw = e.yaw;
        for (let i = 0; i < n; i++) cues.push([0.6 + i * 0.24, () => {
          if (chase.caught) return; if (playerOk()) { const p = G.player.pos; yaw += clamp(wrapAngle(Math.atan2(p.x - at0.x, p.z - at0.z) - yaw), -0.5, 0.5); }
          at0.x += Math.sin(yaw) * 1.7; at0.z += Math.cos(yaw) * 1.7; inArena(e, at0, 0.5); zone(e, { pos: at0, radius: 1.5, delay: 0.6, mult: 0.75, remote: true, heavy: false, knockback: 0, chase, shake: 0.08, spike: 2.4, sound: i % 3 ? null : 'stone_crumble' });
        }]);
        begin(e, def, cues, 0.9 + n * 0.24);
      } },
      { name: 'spores', min: 2, max: 40, dur: 1.6, recover: 1.0, w: 2, cd: 12, run(e, def) { // sacs that leave poison on the ground
        anim(e, 'cast', 1.7); const n = 2 + e.phase; begin(e, def, [[0.85, () => { for (let i = 0; i < n && playerOk(); i++) { const p = G.player.pos, a = rnd(0, 6.283), r = i ? rnd(3, 6) : 0; _c.set(p.x + Math.sin(a) * r, e.pos.y, p.z + Math.cos(a) * r); lob(e, 'fireball', inArena(e, _c).clone(), 1.0 + i * 0.12, 2.4, 0.6, { color: 0x6dff3a, shake: 0, fx: 'magic', big: false, onStrike: (z) => pool(e, z.pos, 2.4, 6, 0.3) }); } }]], 1.7);
      } },
      P.summon('callraiders', 2),
    ],
    jotunn: [
      P.sweep('axecleave', 1.7, 6.6, 150, 1.05, { after: (e) => { if (e.phase > 1 && e.atk) { const a = e.atk; a.dur += 1.25; anim(e, 'attack2', 1.3); turnNow(e); zone(e, { pos: e.pos, shape: 'cone', radius: 6.6, angle: 150 * DEG, yaw: e.yaw, delay: 0.65, mult: 0.95, atk: a, knockback: 8, sound: 'swing' }); } } }),
      { name: 'fissure', min: 1.5, max: 22, dur: 2.0, recover: 1.4, w: 3, cd: 4, run(e, def) {
        turnNow(e); anim(e, 'slam', 2.0); const a = begin(e, def, [], 2.1); a.turn = false; const n = e.phase > 1 ? 3 : 1, L = level.boss.arena.radius * 1.4;
        for (let i = 0; i < n; i++) zone(e, { pos: e.pos, shape: 'line', radius: 1.2, length: L, yaw: e.yaw + (i - (n - 1) / 2) * 0.42, delay: 1.0, mult: 1.25, atk: a, knockback: 7, shake: i ? 0 : 0.4, remote: true, spike: 1.9, sound: i ? null : 'slam' });
      } },
      { name: 'icicles', min: 2.5, max: 40, dur: 1.6, recover: 1.0, w: 3, cd: 4, run(e, def) { const n = e.phase > 1 ? 3 : 2, cues = []; for (let i = 0; i < n; i++) cues.push([i * 1.0, () => anim(e, 'cast', 1.4)], [i * 1.0 + 0.7, () => fan(e, 'iceshard', 5 + (i % 2) * 2 - (i % 2), 0.9, 14, 0.7)]); cues.sort((x, y) => x[0] - y[0]); const a = begin(e, def, cues, n + 0.6, (at, dt) => { advance(e, dt, 2.2); if (playerOk()) facePlayer(e, dt, 4); }); a.turn = false; } },
      P.leap('avalanche', { land: (e, t) => { _a.set(t.x, t.y + 1.1, t.z); const from = _a.clone(); for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283; spawnProjectile(e, 'iceshard', from, _b.set(Math.sin(a) * 11, 0, Math.cos(a) * 11), { mult: 0.5, scale: 1.3, radius: 0.25, life: 2 }); } sound('ice_hit', t); } }),
      { name: 'iceprison', min: 0, max: 40, dur: 1.8, recover: 1.1, w: 3, cd: 10, phase: 2, run(e, def) { // walls of ice around the player with one gap, then the middle bursts
        anim(e, 'slam', 1.9); begin(e, def, [[0.4, () => { if (!playerOk()) return; const c = inArena(e, new V3(G.player.pos.x, e.pos.y, G.player.pos.z), 2); ringOf(e, c, 3.7, 11, { delay: 0.7, spike: 2.8 }, 2); zone(e, { pos: c, radius: 3.1, delay: 2.0, mult: 1.2, remote: true, big: true, shake: 0.35, spike: 3.4 }); sound('ice_cast', c); }]], 2.4);
      } },
      { name: 'blizzard', min: 0, max: 40, dur: 3.8, recover: 1.4, w: 2, cd: 14, phase: 2, run(e, def) { // turning spiral of shards
        anim(e, 'cast', 1.4); const a = begin(e, def, [[0.9, () => { anim(e, 'roar', 2.8); sound('ice_cast', e.pos); }]], 3.8, (at, dt) => {
          if (at.t < 1) stop(e, dt); else advance(e, dt, 2.4); if (at.t < 1 || at.t > 3.5 || (at.data.next = (at.data.next || 0) - dt) > 0) return; at.data.next = 0.17; const k = at.data.k = (at.data.k || 0) + 1, arms = e.phase; if (k % 4 === 0) sound('ice_hit', e.pos, { volume: 0.5 });
          for (let i = 0; i < arms; i++) { const y = e.yaw + k * 0.36 + (i / arms) * 6.283; _a.set(e.pos.x + Math.sin(y) * 1.7, e.pos.y + 1.15, e.pos.z + Math.cos(y) * 1.7); spawnProjectile(e, 'iceshard', _a.clone(), _b.set(Math.sin(y) * 8.5, 0, Math.cos(y) * 8.5), { mult: 0.5, scale: 1.3, radius: 0.25, life: 2.6 }); }
        }); a.turn = false; a.tele = telegraph({ pos: e.pos.clone().setY(e.pos.y + 0.05), radius: 3, duration: 1.0, color: e.def.tele, shape: 'circle', yaw: 0, angle: 6.28, length: 3 });
      } },
      { name: 'frostbreath', min: 2, max: 9, dur: 4.2, recover: 1.5, w: 2, cd: 11, run(e, def) {
        turnNow(e); anim(e, 'cast', 1.1); const a = begin(e, def, [[1.0, () => { anim(e, 'roar', 2.6); sound('ice_cast', e.pos); }], [2.2, () => sound('ice_cast', e.pos)]], 4.0, (at, dt) => {
          const mist = fx.mist[0], k = clamp((at.t - 0.8) / 0.5) * clamp((4.0 - at.t) / 0.6); mist.visible = k > 0; if (mist.visible) { const y = e.height * 0.66; mist.position.set(e.pos.x + Math.sin(e.yaw) * e.radius, e.pos.y + y, e.pos.z + Math.cos(e.yaw) * e.radius); mist.rotation.y = e.yaw; mist.userData.set(time, k, y); }
          if (at.t < 1 || at.t > 3.4) { stop(e, dt); return; } advance(e, dt, 1.5);
          if (playerOk()) { const w = wrapAngle(Math.atan2(G.player.pos.x - e.pos.x, G.player.pos.z - e.pos.z) - e.yaw); e.yaw = wrapAngle(e.yaw + clamp(w, -0.85 * dt, 0.85 * dt)); }
          if ((at.data.fx = (at.data.fx || 0) - dt) <= 0) { // a solid stream from the mouth to the ground, as wide as the area that hurts
            at.data.fx = 0.05; const sx = Math.sin(e.yaw), sz = Math.cos(e.yaw); _c.set(e.pos.x + sx * (e.radius + 0.4), e.pos.y + e.height * 0.66, e.pos.z + sz * (e.radius + 0.4)); const l = clamp(toPlayer(e) - e.radius - 0.4, 2, 7), y = G.player.pos.y + 0.8 - _c.y; // aimed at the chest, so it is seen coming
            for (const o of [-0.26, 0, 0.26]) burst('frostbreath', _c, { count: 8, dir: _dir.set(Math.sin(e.yaw + o) * l, y, Math.cos(e.yaw + o) * l).clone() });
            if ((at.data.k = (at.data.k || 0) + 1) % 5 === 0) { const y = e.yaw + rnd(-0.36, 0.36), k = rnd(3, 9); spike(_a.set(e.pos.x + Math.sin(y) * k, groundY(e.pos.x + Math.sin(y) * k, e.pos.z + Math.cos(y) * k, e.pos.y + 1), e.pos.z + Math.cos(y) * k), 'ice', rnd(0.5, 0.9)); }
          }
          if ((at.data.hit = (at.data.hit ?? 0) - dt) <= 0 && playerOk() && inArc(e, 9.5, 48 * DEG)) { at.data.hit = 0.45; hurtPlayer(e, 0.32, { knockback: 1.5, remote: true }); }
        }); a.turn = false;
        a.tele = telegraph({ pos: e.pos.clone().setY(e.pos.y + 0.05), radius: 9.5, duration: 1.0, color: e.def.tele, shape: 'cone', yaw: e.yaw, angle: 48 * DEG, length: 9.5 });
      } },
    ],
    warlord: [
      { name: 'combo', min: 0, max: 5.5, dur: 1.3, recover: 1.4, w: 4, run(e, def) {
        turnNow(e); const n = e.phase > 1 ? 3 : 2, a = begin(e, def, [], n * 0.95 + 0.4, (at, dt) => { const k = (at.t % 0.95); const l = playerOk() ? toPlayer(e) : 0; if (k > 0.3 && k < 0.55 && at.t < n * 0.95 && l > e.radius + 1.5) e.mv.set(Math.sin(e.yaw) * 6, 0, Math.cos(e.yaw) * 6); else stop(e, dt); }); a.turn = false;
        const hit = (i) => { if (i) turnNow(e); anim(e, i % 2 ? 'attack2' : 'attack1', 1.2); zone(e, { pos: fwd(e, 1, _p), shape: 'cone', radius: 5.4, angle: (i === 2 ? 220 : 130) * DEG, yaw: e.yaw, delay: 0.6, mult: i === 2 ? 1.25 : 0.85, atk: a, knockback: i === 2 ? 9 : 4, sound: 'swing' }); };
        hit(0); for (let i = 1; i < n; i++) a.cues.push([i * 0.95, () => hit(i)]);
      } },
      { name: 'hellfire', min: 3, max: 40, dur: 1.5, recover: 0.9, w: 3, cd: 6, run(e, def) { // slow fireballs that hunt the player
        const n = 2 + e.phase, cues = []; for (let i = 0; i < n; i++) cues.push([i * 0.6, () => anim(e, 'cast', 1.0)], [i * 0.6 + 0.5, () => { if (!playerOk()) return; muzzleOf(e, _p); const from = _p.clone(), v = aim(from, 9.5, 0, 0, _b).clone(); v.applyAxisAngle(_a.set(0, 1, 0), i % 2 ? 0.7 : -0.7); spawnProjectile(e, 'fireball', from, v, { mult: 0.75, knockback: 4, scale: 1.7, radius: 0.32, splash: 1.6, home: 2.2, life: 4.5 }); sound('fire_cast', e.pos); }]);
        cues.sort((x, y) => x[0] - y[0]); const a = begin(e, def, cues, n * 0.6 + 0.6, (at, dt) => { advance(e, dt, 3); if (playerOk()) facePlayer(e, dt, 5); }); a.turn = false;
      } },
      { name: 'emberstep', min: 0, max: 40, dur: 1.3, recover: 1.5, w: 4, cd: 8, run(e, def) { // vanishes in fire, appears beside the player and cuts
        const n = e.phase > 1 ? 3 : 2, cues = [[0.1, () => anim(e, 'roar', 0.6)]], a = begin(e, def, cues, 0.5 + n * 1.35, (at, dt) => stop(e, dt)); a.turn = false;
        for (let i = 0; i < n; i++) cues.push([0.5 + i * 1.35, () => {
          if (!playerOk()) return; const p = G.player.pos, side = Math.atan2(e.pos.x - p.x, e.pos.z - p.z) + (rand() < 0.5 ? -1 : 1) * rnd(1.0, 1.7), r = e.radius + 2.4;
          const to = inArena(e, new V3(p.x + Math.sin(side) * r, e.pos.y, p.z + Math.cos(side) * r), e.radius + 0.4); to.y = groundY(to.x, to.z, e.pos.y + 1.5); if (Math.abs(to.y - e.pos.y) > 1.5 || hazardAt(to.x, to.y + 0.05, to.z)) to.copy(e.pos);
          _c.set(e.pos.x, e.pos.y + 1.5, e.pos.z); burst('explosion', _c, { scale: 1.3 }); e.pos.copy(to); e.px = to.x; e.pz = to.z; e.vel.set(0, 0, 0); e.mv.set(0, 0, 0); _c.set(to.x, to.y + 1.5, to.z); burst('fire', _c, { scale: 2.5, count: 40 }); sound('blink', e.pos);
          turnNow(e); anim(e, i % 2 ? 'attack2' : 'attack1', 1.5); zone(e, { pos: e.pos, shape: 'cone', radius: 5.2, angle: 130 * DEG, yaw: e.yaw, delay: 0.75, mult: 0.95, atk: a, knockback: 5, sound: 'swing' });
        }]);
      } },
      { name: 'skyfall', min: 0, max: 40, dur: 6, recover: 2.0, w: 6, cd: 15, phase: 2, run(e, def) { flight(e, def, e.phase > 2 ? 3 : 2); } },
      { name: 'hellwheel', min: 0, max: 40, dur: 3.4, recover: 1.3, w: 2, cd: 11, run(e, def) { // a burning cross that turns around him
        turnNow(e); anim(e, 'slam', 1.6); const n = 3 + e.phase, dir = rand() < 0.5 ? -1 : 1, y0 = e.yaw, L = level.boss.arena.radius * 1.4, cues = [];
        for (let i = 0; i < n; i++) cues.push([i * 0.6, () => { if (i % 2) anim(e, 'cast', 1.2); for (let k = 0; k < 4; k++) zone(e, { pos: e.pos, shape: 'line', radius: 0.85, length: L, yaw: y0 + k * Math.PI / 2 + dir * i * 0.3, delay: 0.85, mult: 0.8, remote: true, knockback: 4, step: 3.2, sound: k ? null : 'explosion', shake: k ? 0 : 0.12 }); }]);
        const a = begin(e, def, cues, n * 0.6 + 0.6); a.turn = false;
      } },
      { name: 'lavapools', min: 0, max: 40, dur: 1.6, recover: 0.8, w: 5, cd: 9, run(e, def) { // globs of lava that leave burning puddles all over the arena
        anim(e, 'cast', 1.5); const n = 4 + e.phase; begin(e, def, [[0.7, () => { for (let i = 0; i < n && playerOk(); i++) { const p = G.player.pos, a = rnd(0, 6.283), r = i ? rnd(2.5, 8) : 0; _c.set(p.x + Math.sin(a) * r, e.pos.y, p.z + Math.cos(a) * r); lob(e, 'fireball', inArena(e, _c, 1).clone(), 0.9 + i * 0.1, 1.5, 0.25, { size: 1.1, shake: 0.05, big: false, heavy: false, knockback: 2, onStrike: (z) => puddle(e, z.pos, rnd(1.5, 2)) }); } }]], 1.5);
      } },
      { name: 'meteors', min: 0, max: 40, dur: 1.8, recover: 1.0, w: 2, cd: 11, phase: 2, run(e, def) { anim(e, 'roar', 1.8); begin(e, def, rain(e, 7 + e.phase * 2, 0.28, 1.0, 2.1, 0.85, { from: 0.8 }), 1.7 + (7 + e.phase * 2) * 0.28); } },
      P.slam('cataclysm', 2.2, 0, 6.2, 1.4, { max: 6, cd: 8, w: 2, recover: 1.7, after: (e) => { if (e.phase > 2) ringOf(e, e.pos, 8.5, 12); } }),
    ],
    scorpion: [
      { name: 'pincers', min: 0, max: 6.5, dur: 1.4, recover: 1.3, w: 4, run(e, def) { // claws left and right, then the tail comes over the top
        const n = 2 + e.phase; string(e, def, n, (i, d, at) => { turnNow(e); const last = i === n - 1; anim(e, last ? 'slam' : i % 2 ? 'attack2' : 'attack1', d * 2);
          if (last) zone(e, { pos: fwd(e, 4.2, _p), radius: 2.6, delay: d, mult: 1.2, atk: at, big: true, shake: 0.3, spike: 1.6, spikeFx: 'sting' }); else zone(e, { pos: e.pos, shape: 'cone', radius: 6, angle: 125 * DEG, yaw: e.yaw, delay: d, mult: 0.75, atk: at, knockback: 3, sound: 'swing' }); }, (at, dt) => advance(e, dt, 4));
      } },
      { name: 'tailstab', min: 2, max: 40, dur: 1.4, recover: 1.1, w: 3, cd: 5, run(e, def) { // the stinger dives into the sand and comes up under the player
        string(e, def, 2 + e.phase, (i, d) => { if (!playerOk()) return; turnNow(e); anim(e, 'slam', d * 2); const p = G.player.pos, v = G.player.vel; _c.set(p.x + (v ? v.x : 0) * d * 0.35, e.pos.y, p.z + (v ? v.z : 0) * d * 0.35); zone(e, { pos: inArena(e, _c), radius: 1.7, delay: d, mult: 0.85, remote: true, heavy: false, knockback: 4, shake: 0.15, spike: 3.4, spikeFx: 'sting' }); });
      } },
      { name: 'burrow', min: 0, max: 40, dur: 1.4, recover: 1.5, w: 4, cd: 11, run(e, def) { // hunts below the sand and breaks out from under the player
        anim(e, 'charge', 1.2); sound('stone_crumble', e.pos); const n = e.phase > 1 ? 2 : 1, deep = e.height * 1.15, m = fx.mound[0];
        const a = begin(e, def, [], 1e9, (at, dt) => { const D = at.data; D.t += dt;
          if (D.s === 'dig') { stop(e, dt); e.sink = deep * clamp((D.t - 0.3) / 0.5) ** 2; if ((D.fx = (D.fx || 0) - dt) < 0) { D.fx = 0.12; burst('dust', e.pos, { count: 14, scale: 2 }); } if (D.t > 0.8) { D.s = 'hunt'; D.t = 0; D.hunt = beat(e) + 0.8; at.data.air = true; } } else if (D.s === 'hunt') {
            m.visible = true; m.position.set(e.pos.x, e.pos.y, e.pos.z); m.rotation.y = e.yaw; m.scale.set(1.5, 1.2 + 0.2 * Math.sin(D.t * 17), 1.8); const l = playerOk() ? toPlayer(e) : 0; if (l > 0.8) { e.yaw = Math.atan2(_dir.x, _dir.z); const v = Math.min(8.5, l * 4); e.mv.set(_dir.x * v, 0, _dir.z * v); } else stop(e, dt);
            if ((D.fx -= dt) < 0) { D.fx = 0.07; burst('dust', e.pos, { count: 6, scale: 1.2 }); } if (D.t > D.hunt) { D.s = 'wait'; D.t = 0; D.d = beat(e); stop(e, 1); e.mv.set(0, 0, 0); zone(e, { pos: e.pos, radius: 3.3, delay: D.d, mult: 1.3, atk: at, big: true, shake: 0.5, knockback: 10, onStrike: () => { D.s = 'out'; D.t = 0; D.n++; m.visible = false; anim(e, 'roar', 1.0); if (e.phase > 1) ringOf(e, e.pos, 5.2, 9); sound('explosion', e.pos); burst('stone', e.pos, { count: 30, scale: 2.2 }); } }); }
          } else if (D.s === 'wait') { e.mv.set(0, 0, 0); m.scale.set(1.5 + D.t, 1.3 + D.t * 1.6, 1.8 + D.t); m.rotation.y += Math.sin(time * 60) * 0.05; } else { stop(e, dt); e.sink = deep * (1 - clamp(D.t / 0.22)); if (D.t > 0.22) { e.sink = 0; D.air = false; } if (D.t > 0.75) { if (D.n >= n) at.dur = at.t; else { D.s = 'dig'; D.t = 0.2; anim(e, 'charge', 0.9); } } }
        }); a.turn = false; Object.assign(a.data, { s: 'dig', t: 0, n: 0 }); e.cds[def.name] = time + 14;
      } },
      { name: 'tailwhip', min: 0, max: 5, dur: 1.2, recover: 0.8, w: 4, cd: 7, run(e, def) { // hug her and the whole tail comes around, twice when she is angry
        string(e, def, e.phase > 1 ? 2 : 1, (i, d, at) => { anim(e, 'attack2', d * 2); at.data.spin = d; zone(e, { pos: e.pos, radius: 5.6, delay: d, mult: 1.0, atk: at, big: true, knockback: 10, sound: 'swing', shake: 0.25, onStrike: () => burst('dust', e.pos, { count: 40, scale: 2.6 }) }); }, (at, dt) => { e.yaw += dt * 5 * (at.data.spin || 1); });
      } },
      { name: 'sandspiral', min: 0, max: 40, dur: 1.6, recover: 1.4, w: 5, cd: 13, phase: 2, run(e, def) { // she drives her tail into the ground and stingers climb out of the sand in turning arms
        anim(e, 'slam', 1.6); sound('roar', e.pos, { volume: 0.7 }); const arms = e.phase + 1, rings = 7, y0 = rnd(0, 6.283), dir = rand() < 0.5 ? 1 : -1, c = e.pos.clone(), beats = [];
        for (let k = 0; k < rings; k++) beats.push([0.35 + k * 0.17, () => { for (let i = 0; i < arms; i++) { const a = y0 + (i / arms) * 6.283 + dir * k * 0.42, r = 2.6 + k * 2; _c.set(c.x + Math.sin(a) * r, c.y, c.z + Math.cos(a) * r); if (_c.distanceTo(level.boss.arena.center) < level.boss.arena.radius + 1) zone(e, { pos: _c, radius: 1.45, delay: 0.75, mult: 0.8, remote: true, heavy: false, knockback: 5, shake: 0.08, spike: 2.6 + k * 0.15, spikeFx: 'sting' }); } }]);
        const a = begin(e, def, beats, 0.35 + rings * 0.17 + 0.8); a.turn = false;
      } },
      { name: 'dustdevils', min: 0, max: 40, dur: 1.7, recover: 0.7, w: 5, cd: 15, run(e, def) { anim(e, 'roar', 1.7); sound('roar', e.pos, { volume: 0.6 }); const n = 2 + e.phase; begin(e, def, [[0.8, () => { let k = 0; for (const m of fx.twister) if (!m.visible && k < n) { const a = (k++ / n) * 6.283 + e.yaw; m.visible = true; m.position.copy(inArena(e, _c.set(e.pos.x + Math.sin(a) * 4, e.pos.y, e.pos.z + Math.cos(a) * 4), 1)); m.userData.u = { e, t: 0, a, hit: 0, w: rnd(-1, 1) }; } }]], 1.7); } },
      { name: 'venomarc', min: 1.5, max: 40, dur: 1.4, recover: 1.0, w: 3, cd: 7, run(e, def) { // rows of venom: across the player, then along the way out
        string(e, def, 1 + e.phase, (i, d) => { if (!playerOk()) return; turnNow(e); anim(e, 'cast', d * 1.6); const p = G.player.pos, y = e.yaw + (i % 2 ? 0 : Math.PI / 2), c = new V3(p.x, e.pos.y, p.z); sound('fire_cast', e.pos); for (let k = -2; k <= 2; k++) { _c.set(c.x + Math.sin(y) * k * 2.3, c.y, c.z + Math.cos(y) * k * 2.3); lob(e, 'fireball', inArena(e, _c, 0.5).clone(), d + 0.35 + Math.abs(k) * 0.07, 1.35, 0.65, { color: 0x9dff3a, size: 1.3, shake: 0, fx: 'magic', big: false, heavy: false, knockback: 2 }); } return d + 0.4; });
      } },
      { name: 'skitter', min: 1.5, max: 24, dur: 1.4, recover: 1.2, w: 3, cd: 6, run(e, def) { // straight dashes with a pause nobody can count
        string(e, def, 1 + e.phase, (i, d, at) => { turnNow(e); anim(e, 'charge', d + 0.5); const L = Math.min(level.boss.arena.radius * 1.2, 6 + toPlayer(e)); at.data.L = L; zone(e, { pos: e.pos, shape: 'line', radius: 1.6, length: L, yaw: e.yaw, delay: d, mult: 0.95, atk: at, knockback: 8, sound: 'charge', step: 2.6, onStrike: () => { at.data.dash = L / 26; } }); return d + L / 26 + 0.1; }, (at, dt) => { if ((at.data.dash = (at.data.dash || 0) - dt) > 0) e.mv.set(Math.sin(e.yaw) * 26, 0, Math.cos(e.yaw) * 26); else { at.data.dash = 0; e.mv.multiplyScalar(0.5); } });
      } },
    ],
    nyxar: [
      { name: 'starblades', min: 0, max: 14, dur: 1.4, recover: 1.3, w: 4, run(e, def) { // steps through space, then cuts and thrusts out of time
        string(e, def, 2 + e.phase, (i, d, at) => { if (!playerOk()) return; if (toPlayer(e) > 5.5) riftstep(e, e.radius + 2.6); turnNow(e); const thrust = i % 3 === 2; anim(e, thrust ? 'cast' : i % 2 ? 'attack2' : 'attack1', d * 2); if (thrust) zone(e, { pos: e.pos, shape: 'line', radius: 1.1, length: 11, yaw: e.yaw, delay: d, mult: 1.0, atk: at, knockback: 7, spike: 1.5, spikeFx: 'star' }); else zone(e, { pos: e.pos, shape: 'cone', radius: 5.8, angle: 140 * DEG, yaw: e.yaw, delay: d, mult: 0.8, atk: at, knockback: 3, sound: 'swing' }); });
      } },
      { name: 'singularity', min: 0, max: 40, dur: 1.6, recover: 1.0, w: 4, cd: 14, run(e, def) { // a black hole drags everything in and then collapses
        anim(e, 'slam', 1.6); const T = 3.4, m = fx.hole[0], a = level.boss.arena, c = playerOk() ? new V3(lerp(a.center.x, G.player.pos.x, 0.5), e.pos.y, lerp(a.center.z, G.player.pos.z, 0.5)) : e.pos.clone(); inArena(e, c, 3); c.y = groundY(c.x, c.z, e.pos.y + 1); m.position.copy(c); m.visible = true; sound('blink', c);
        const z = zone(e, { pos: c, radius: 4.0, delay: T, mult: 1.35, remote: true, big: true, shake: 0.6, knockback: 11, sound: 'explosion' }); const n = 2 + e.phase; z.atk = string(e, def, n, (i, d, at) => { anim(e, 'cast', d * 2); return i === n - 1 ? Math.max(d, T + 0.3 - at.t) : d; }, (at, dt) => { stop(e, dt); if (playerOk()) facePlayer(e, dt, 5); const t = at.t; m.visible = t < T; if (m.visible) { m.userData.set(time, clamp(t / 0.5) * (1 + 0.15 * t / T) * clamp((T - t) / 0.15), 13); if (t > 0.5 && playerOk()) { const p = G.player.pos, x = c.x - p.x, zz = c.z - p.z, l = Math.hypot(x, zz); if (l > 0.4 && l < 13) { const f = (2.6 + 2.4 * t / T) * (1 - l / 26); G.player.pull?.(x / l * f, zz / l * f); } } }
          const D = at.data; if (D.i > 0 && D.shot !== D.i && D.w <= 0.1) { D.shot = D.i; fan(e, 'planet', 3, 0.6, 15, 0.6, { color: e.def.color, scale: 1.4, radius: 0.4 }); } });
      } },
      { name: 'starbeams', min: 0, max: 40, dur: 1.4, recover: 1.2, w: 3, cd: 13, run(e, def) { // turning bars of light that change direction without warning
        const n = e.phase > 2 ? 3 : 2, y0 = e.yaw + rnd(0.6, 1.2); anim(e, 'roar', 1.2); const a = begin(e, def, [[1.0, () => { anim(e, 'cast', 9); sound('nova', e.pos); shake(0.2, 0.4); }]], 6.2, (at, dt) => {
          const D = at.data; stop(e, dt); if (at.t < 1) return; if ((D.flip -= dt) <= 0) { D.flip = beat(e) * 1.6; D.v = -D.v; } D.now = lerp(D.now, D.v, 1 - Math.exp(-dt * 5)); D.y += D.now * dt; const k = clamp((at.t - 1) / 0.15) * clamp((6.1 - at.t) / 0.3);
          D.hit -= dt; for (let i = 0; i < n; i++) { const m = fx.beam[i], y = D.y + (i / n) * 6.283; m.visible = k > 0; m.position.set(e.pos.x, e.pos.y + 1.1, e.pos.z); m.rotation.y = y; m.userData.set(time, k);
            if (D.hit > 0 || k < 0.5 || !playerOk()) continue; const p = G.player.pos, x = p.x - e.pos.x, z = p.z - e.pos.z, f = x * Math.sin(y) + z * Math.cos(y), s = x * Math.cos(y) - z * Math.sin(y); if (f > 0.5 && Math.abs(s) < 0.75 && Math.abs(p.y - e.pos.y) < 1.4) { D.hit = 0.6; hurtPlayer(e, 0.6, { knockback: 3, remote: true, heavy: false }, _p.set(Math.cos(y) * Math.sign(s || 1), 0, -Math.sin(y) * Math.sign(s || 1))); } }
        }); a.turn = false; Object.assign(a.data, { y: y0, v: (rand() < 0.5 ? -1 : 1) * (0.42 + 0.08 * e.phase), now: 0, flip: 1.6, hit: 0 });
        for (let i = 0; i < n; i++) telegraph({ pos: e.pos.clone().setY(e.pos.y + 0.05), radius: 0.7, duration: 1.0, color: e.def.tele, shape: 'line', yaw: y0 + (i / n) * 6.283, angle: 0.5, length: level.boss.arena.radius * 1.5 });
      } },
      { name: 'mirrors', copies: true, min: 0, max: 40, dur: 1.4, recover: 1.3, w: 3, cd: 10, run(e, def) { // false stars surround the player and strike one after another
        anim(e, 'roar', 1.0); const n = Math.min(4, 2 + e.phase), a0 = rnd(0, 6.283), set = []; for (let i = 0; i < n && playerOk(); i++) { const g = phantoms[i], y = a0 + (i / n) * 6.283, c = inArena(e, new V3(G.player.pos.x + Math.sin(y) * 6.5, e.pos.y, G.player.pos.z + Math.cos(y) * 6.5), 1); g.pos = c; g.t = 0; g.life = 30; g.go = 0; g.m.object.visible = true; g.m.object.position.copy(c); g.m.object.rotation.y = y + Math.PI; g.m.play('spawn', 0.7); burst('magic', _c.copy(c).setY(c.y + 1.5), { color: e.def.color, count: 20 }); set.push(g); }
        sound('blink', e.pos); string(e, def, n + 1, (i, d) => { const g = set[i - 1]; if (!g || !playerOk()) return; const p = G.player.pos, y = Math.atan2(p.x - g.pos.x, p.z - g.pos.z); g.m.object.rotation.y = y; g.yaw = y; g.m.play('charge', d * 2); zone(e, { pos: g.pos, shape: 'line', radius: 1.2, length: 13, yaw: y, delay: d, mult: 0.85, remote: true, knockback: 6, step: 2.6, sound: 'blink', onStrike: () => { g.go = 1; g.life = g.t + 0.45; } }); });
      } },
      { name: 'constellation', min: 0, max: 40, dur: 1.4, recover: 1.0, w: 3, cd: 10, phase: 2, run(e, def) { // stars light up around the player, then the lines between them burn
        anim(e, 'cast', 1.6); const n = 4 + e.phase, P0 = [], p = playerOk() ? G.player.pos : e.pos; for (let i = 0; i < n; i++) { const y = i * 2.4 + rnd(-0.3, 0.3), q = inArena(e, new V3(p.x + Math.sin(y) * rnd(4, 7.5), e.pos.y, p.z + Math.cos(y) * rnd(4, 7.5)), 0.5); P0.push(q); telegraph({ pos: q.clone().setY(q.y + 0.05), radius: 0.8, duration: 0.8 + i * 0.5, color: 0xc08cff, shape: 'circle', yaw: 0, angle: 6.28, length: 0.8 }); burst('magic', q, { color: e.def.color, count: 10 }); }
        string(e, def, n, (i, d) => { if (!i) return; const a = P0[i - 1], b = P0[i], x = b.x - a.x, z = b.z - a.z; if (i % 2) anim(e, 'cast', d * 2); zone(e, { pos: a, shape: 'line', radius: 1.0, length: Math.hypot(x, z), yaw: Math.atan2(x, z), delay: d, mult: 0.8, remote: true, heavy: false, knockback: 4, spike: 1.8, spikeFx: 'star', step: 1.6, shake: 0.1, sound: 'blink' }); }, (at, dt) => { stop(e, dt); if (playerOk()) facePlayer(e, dt, 5); });
      } },
      { name: 'orrery', min: 0, max: 40, dur: 1.4, recover: 0.8, w: 5, cd: 11, run(e, def) { // worlds circle him on widening paths, then he slings them one by one
        anim(e, 'roar', 1.1); sound('enemy_spawn', e.pos); const n = 4 + e.phase, P0 = fx.planet.slice(0, n); let out = 0;
        string(e, def, n + 1, (i, d) => { if (!i) return 1.7; const m = P0[i - 1]; out = i; if (i % 2) anim(e, 'cast', 0.8); if (!m.visible || !playerOk()) return 0.1; const from = m.position.clone(); m.visible = false; const v = aim(from, 20 + e.phase * 2, 0, 0.45, _b).clone(); spawnProjectile(e, 'planet', from, v, { mult: 0.7, scale: 1.7, radius: 0.45, knockback: 6, color: e.def.color }); sound('blink', from); return d * 0.5; }, (at, dt) => {
          advance(e, dt, 3); if (playerOk()) facePlayer(e, dt, 5); const D = at.data, g = clamp((at.t - 0.2) / 0.9); D.hit = (D.hit || 0) - dt;
          for (let k = out; k < n; k++) { const m = P0[k], a = at.t * (3.1 - k * 0.22) + (k / n) * 6.283, r = (1.8 + (k % 3) * 1.1) * g + Math.sin(at.t * 1.5 + k) * 0.35; m.visible = g > 0; m.scale.setScalar(0.5 * g + 0.001); m.position.set(e.pos.x + Math.sin(a) * r, e.pos.y + 1.3 + Math.sin(a + k) * 0.45, e.pos.z + Math.cos(a) * r); m.userData.set(time + k);
            if (g < 1 || D.hit > 0 || !playerOk()) continue; const p = G.player.pos; if (Math.hypot(p.x - m.position.x, p.z - m.position.z) < 0.85 && Math.abs(p.y + 0.9 - m.position.y) < 1.4) { D.hit = 0.8; hurtPlayer(e, 0.5, { knockback: 6, remote: true, heavy: false }, _p.set(p.x - e.pos.x, 0, p.z - e.pos.z).normalize()); } }
        });
      } },
      { name: 'worldfall', min: 0, max: 40, dur: 1.6, recover: 1.1, w: 5, cd: 13, phase: 2, run(e, def) { // a whole planet comes down where the player stands
        const n = e.phase - 1, T = 1.55, falls = []; anim(e, 'roar', 1.4); sound('roar', e.pos, { volume: 0.7 }); const beats = [];
        for (let i = 0; i < n; i++) beats.push([0.35 + i * 1.15, () => { if (!playerOk()) return; if (i) anim(e, 'slam', 1.2); const m = fx.planet[i], c = inArena(e, new V3(G.player.pos.x, e.pos.y, G.player.pos.z), 1); c.y = groundY(c.x, c.z, e.pos.y + 1); falls.push({ m, c, t: 0 }); m.visible = true;
          zone(e, { pos: c, radius: 4.4, delay: T, mult: 1.4, remote: true, big: true, shake: 0.7, knockback: 12, sound: 'explosion', onStrike: () => { m.visible = false; burst('explosion', _c.copy(c).setY(c.y + 0.6), { scale: 2.6 }); burst('stone', c, { count: 40, scale: 2.4 }); ringOf(e, c, 6.4, 8, { spikeFx: 'star', delay: 0.6 }); } }); }]);
        const a = begin(e, def, beats, 0.35 + n * 1.15 + 1.0, (at, dt) => { stop(e, dt); if (playerOk()) facePlayer(e, dt, 5); for (const f of falls) { f.t += dt; const k = clamp(f.t / T); f.m.position.set(f.c.x + (1 - k) * 7, f.c.y + 1.4 + 22 * (1 - k * k), f.c.z - (1 - k) * 7); f.m.scale.setScalar(2.3 * clamp(f.t / 0.3) + 0.001); f.m.userData.set(time * 1.5); } }); a.turn = false;
      } },
    ],
  };
  Object.assign(PATTERNS, { broodmother: [
      { name: 'legstabs', min: 0, max: 7, dur: 1.4, recover: 1.2, w: 4, run(e, def) { // front legs left and right, then both together
        const n = 2 + e.phase; string(e, def, n, (i, d, at) => { turnNow(e); const last = i === n - 1, l = clamp(toPlayer(e), 2.8, 6.4), s = last ? 0 : i % 2 ? -0.7 : 0.7; anim(e, last ? 'slam' : i % 2 ? 'attack2' : 'attack1', d * 2);
          zone(e, { pos: _p.set(e.pos.x + _dir.x * l + _dir.z * s, e.pos.y, e.pos.z + _dir.z * l - _dir.x * s), radius: last ? 3.0 : 1.9, delay: d, mult: last ? 1.25 : 0.8, atk: at, big: last, heavy: last, shake: last ? 0.35 : 0.1, knockback: last ? 9 : 3, sound: last ? 'slam' : 'swing', spike: last ? 0 : 1.2, spikeFx: 'web' }); }, (at, dt) => advance(e, dt, 5));
      } },
      { name: 'websnare', min: 1.5, max: 40, dur: 1.4, recover: 0.8, w: 3, cd: 10, run(e, def) { // balls of silk that wrap whoever they hit and leave sticky webs behind
        string(e, def, 1 + e.phase, (i, d) => { if (!playerOk()) return; turnNow(e); anim(e, 'cast', d * 1.6); sound('swing', e.pos); const p = G.player.pos, v = G.player.vel; for (let k = 0; k < 2; k++) { const a = rnd(0, 6.283), r = k ? rnd(3, 5) : 0; _c.set(p.x + (v && !k ? v.x * 0.4 : 0) + Math.sin(a) * r, e.pos.y, p.z + (v && !k ? v.z * 0.4 : 0) + Math.cos(a) * r);
          lob(e, 'web', inArena(e, _c, 0.5).clone(), d + 0.4, 1.9, 0.45, { size: 2.4, shake: 0, big: false, heavy: false, knockback: 0, status: 'web', onStrike: (z) => web(e, z.pos, 2.7) }); } return d + 0.35; }, (at, dt) => { advance(e, dt, 3); if (playerOk()) facePlayer(e, dt, 5); });
      } },
      { name: 'silkdrop', min: 0, max: 40, dur: 1.4, recover: 1.4, w: 4, cd: 24, run(e, def) { // climbs out of sight on a thread; only the shadow tells where she comes down
        anim(e, 'charge', 1.0); const n = e.phase, up = 19, T = fx.thread[0], S = fx.shade[0];
        const a = begin(e, def, [], 1e9, (at, dt) => { const D = at.data; D.t += dt; stop(e, dt); T.visible = e.sink < -0.3; if (T.visible) { muzzleOf(e, silk); T.userData.set(silk, silkEnd.set(silk.x, e.pos.y + 42, silk.z)); }
          if (D.s === 'up') { const k = clamp((D.t - 0.35) / 0.85); if (k > 0 && !D.go) { D.go = D.air = true; anim(e, 'hang', 3); sound('jump', e.pos); burst('dust', e.pos, { count: 18, scale: 1.8 }); } e.sink = -up * k * k; if (D.t > 1.25) { D.s = 'hunt'; D.t = 0; D.hunt = beat(e) + 0.7; } }
          else if (D.s === 'hunt') { S.visible = true; S.position.set(e.pos.x, e.pos.y + 0.06, e.pos.z); S.scale.setScalar(3.9); S.userData.set(clamp(D.t / 0.4) * 0.6); const l = playerOk() ? toPlayer(e) : 0; if (l > 0.3) { const v = Math.min(9, l * 5); e.mv.set(_dir.x * v, 0, _dir.z * v); }
            if (D.t > D.hunt) { D.s = 'wait'; D.t = 0; D.d = Math.max(0.55, beat(e)); e.mv.set(0, 0, 0); zone(e, { pos: e.pos, radius: 3.6, delay: D.d, mult: 1.35, atk: at, big: true, shake: 0.55, knockback: 10, onStrike: () => { D.s = 'land'; D.t = 0; D.n++; e.sink = 0; S.visible = false; anim(e, 'slam', 0.9); for (let k = 0; k < 3 && e.phase > 1; k++) { const y = e.yaw + k * 2.1 + rnd(-0.4, 0.4); web(e, _p.set(e.pos.x + Math.sin(y) * 4.4, e.pos.y, e.pos.z + Math.cos(y) * 4.4), 2.2); } } }); } }
          else if (D.s === 'wait') { e.mv.set(0, 0, 0); S.userData.set(0.6 + 0.35 * clamp(D.t / D.d)); e.sink = -up * (1 - clamp((D.t - D.d + 0.22) / 0.22)); }
          else if (D.t > 0.7) { if (D.n >= n) { D.air = false; at.dur = at.t; } else { D.s = 'up'; D.t = 0.2; D.go = false; } } else D.air = false;
        }); a.turn = false; Object.assign(a.data, { s: 'up', t: 0, n: 0 }); e.cds[def.name] = time + 24;
      } },
      { name: 'reel', min: 1.5, max: 40, dur: 1.4, recover: 1.1, w: 3, cd: 9, run(e, def) { // a line of silk; whoever it sticks to is hauled in and bitten
        const T = fx.thread[0]; string(e, def, 2 + e.phase, (i, d, at) => { const D = at.data; turnNow(e);
          if (D.caught) { D.caught = false; anim(e, 'charge', 1.0); zone(e, { pos: e.pos, shape: 'cone', radius: 6, angle: 110 * DEG, yaw: e.yaw, delay: 0.75, mult: 1.1, atk: at, knockback: 8, sound: 'swing' }); return 0.8; }
          anim(e, 'cast', d * 2); const y = e.yaw; zone(e, { pos: e.pos, shape: 'line', radius: 0.85, length: 17, yaw: y, delay: d, mult: 0.4, remote: true, heavy: false, knockback: 0, root: 0.9, step: 4, sound: 'swing', onStrike: () => { D.line = 0.35; D.end = new V3(e.pos.x + Math.sin(y) * 17, e.pos.y + 0.8, e.pos.z + Math.cos(y) * 17); }, onHit: () => { D.caught = true; D.line = 0.75; sound('arrow_hit', e.pos); } }); return d + 0.55; },
        (at, dt) => { const D = at.data; stop(e, dt); if (D.caught && playerOk()) facePlayer(e, dt, 8); T.visible = (D.line = (D.line || 0) - dt) > 0; if (!T.visible) return; muzzleOf(e, silk); const p = G.player.pos;
          if (D.caught && playerOk()) { silkEnd.set(p.x, p.y + 1, p.z); const l = toPlayer(e); if (l > e.radius + 1.8) G.player.pull?.(-_dir.x * Math.min(17, l * 4), -_dir.z * Math.min(17, l * 4)); } else silkEnd.copy(silk).lerp(D.end, clamp(D.line / 0.3)); T.userData.set(silk, silkEnd); });
      } },
      { name: 'orbit', min: 1.5, max: 40, dur: 1.4, recover: 0.9, w: 3, cd: 8, run(e, def) { // runs rings around the player and flings webs whenever it suits her
        anim(e, 'charge', 1.0); const dir = rand() < 0.5 ? 1 : -1; string(e, def, 3 + e.phase, (i, d) => { if (!i) return 0.7; anim(e, 'cast', 0.8); fan(e, 'web', i % 3 === 0 ? 5 : 3, i % 3 === 0 ? 0.9 : 0.36, 18, 0.45, { knockback: 1, scale: 1.8, status: 'web' }); return d * 0.9; },
          (at, dt) => { if (!playerOk()) return stop(e, dt); const l = toPlayer(e), x = _dir.x, z = _dir.z, k = clamp((l - 7.5) / 3, -1, 1); facePlayer(e, dt, 8); if (!steer(e, x * k - z * dir, z * k + x * dir, 8, dt)) steer(e, x, z, 5, dt); });
      } },
      { name: 'pluck', min: 0, max: 40, dur: 1.4, recover: 1.1, w: 3, cd: 13, run(e, def) { // strums the great web: every second slice of the arena snaps, then the others
        const c = level.boss.arena.center, y0 = rnd(0, 6.283), n = 2 + e.phase; string(e, def, n, (i, d, at) => { const o = y0 + (i % 2) * Math.PI / 4; anim(e, i % 2 ? 'attack1' : 'slam', d * 2); for (let k = 0; k < 4; k++) zone(e, { pos: c, shape: 'cone', radius: level.boss.arena.radius + 2, angle: 44 * DEG, yaw: o + k * Math.PI / 2, delay: d, mult: 0.8, remote: true, atk: at, heavy: false, knockback: 5, shake: k ? 0 : 0.2, sound: k ? null : 'arrow_shoot', low: false, onStrike: k ? null : () => level.pluck?.(o) }); });
      } },
      { name: 'eggs', min: 0, max: 40, dur: 1.6, recover: 0.8, w: 4, cd: 22, phase: 2, when: () => liveAdds() === 0 && !fx.egg.some((m) => m.visible), run(e, def) { // sacs that hatch unless they are trampled in time
        anim(e, 'cast', 1.6); begin(e, def, [[0.8, () => { const n = Math.min(fx.egg.length, 1 + e.phase), a0 = rnd(0, 6.283); sound('enemy_spawn', e.pos); for (let i = 0; i < n; i++) { const a = a0 + (i / n) * 6.283, m = fx.egg[i]; m.position.copy(inArena(e, _c.set(e.pos.x + Math.sin(a) * rnd(5, 8), e.pos.y, e.pos.z + Math.cos(a) * rnd(5, 8)), 1.5)); m.visible = true; m.userData.u = { e, t: rnd(-0.5, 0), w: i * 2 }; m.userData.set(time, 0); } }]], 1.6);
      } },
  ] });
  Object.assign(PATTERNS, summitPatterns({ G, P, rnd, rand, begin, string, zone, wave, ringOf, rain, lob, fan, puddle, riftstep, flight, aim, muzzleOf, inArena, advance, turnNow, facePlayer, steer, stop, toPlayer, dir: _dir, anim, sound, burst, shake, playerOk, spawnProjectile, bolt, phantoms, groundY, telegraph, beat, spike, now: () => time, fx: () => fx, level: () => level, tune: (o) => { tuned = o; } }));
  /** Vanishes and appears r metres from the player. */
  function riftstep(e, r) {
    const p = G.player.pos, y = Math.atan2(e.pos.x - p.x, e.pos.z - p.z) + rnd(-1.2, 1.2), to = inArena(e, new V3(p.x + Math.sin(y) * r, e.pos.y, p.z + Math.cos(y) * r), e.radius + 0.4); to.y = groundY(to.x, to.z, e.pos.y + 1.5); if (Math.abs(to.y - e.pos.y) > 1.5) return;
    burst('magic', _c.set(e.pos.x, e.pos.y + 1.8, e.pos.z), { color: e.def.color, count: 40, scale: 2 }); e.pos.copy(to); e.px = to.x; e.pz = to.z; e.vel.set(0, 0, 0); e.mv.set(0, 0, 0); burst('magic', _c.set(to.x, to.y + 1.8, to.z), { color: e.def.color, count: 40, scale: 2 }); sound('blink', e.pos);
  }
  const silk = new V3(), silkEnd = new V3();
  function web(e, pos, r) { const m = fx.web?.find((x) => !x.visible); if (!m) return; m.visible = true; m.position.copy(inArena(e, _c.copy(pos), 0)); m.position.y = groundY(pos.x, pos.z, pos.y + 1) + 0.05; m.scale.setScalar(r); m.rotation.y = rnd(0, 6.283); m.userData.u = { e, t: 0, r }; }
  /** Dust devils hunt on their own; phantoms rush once and fade; webs hold on to feet; eggs hatch unless they are trampled. */
  function updateFx(dt) {
    if (boss?.type === 'scorpion' && boss.alive && boss.active && boss.phase > 1 && !boss.sink && (boss.stormT = (boss.stormT || 0) - dt) < 0) { // from the second phase the sand never settles around her
      boss.stormT = 0.14; const a = time * 5, r = 2.6 + Math.sin(time * 3) * 0.6; for (const s of [0, Math.PI]) burst('dust', _c.set(boss.pos.x + Math.sin(a + s) * r, boss.pos.y + 0.2, boss.pos.z + Math.cos(a + s) * r), { count: 5, scale: 1.3 });
      if (boss.phase > 2) burst('fire', bodyPoint(boss, _c).setY(boss.pos.y + boss.height * 0.8), { color: 0x9dff3a, scale: 0.4, count: 4 });
    }
    for (const m of fx.web || []) if (m.visible) {
      const u = m.userData.u, L = 11; u.t += dt; if (!u.e.alive) u.t = Math.max(u.t, L - 1); if (u.t >= L) { m.visible = false; continue; } m.userData.set(Math.min(clamp(u.t / 0.25), clamp(L - u.t)));
      const p = G.player.pos; if (playerOk() && Math.abs(p.y - m.position.y) < 0.4 && Math.hypot(p.x - m.position.x, p.z - m.position.z) < u.r * 0.9) G.player.mire?.();
    }
    for (const m of fx.venom || []) if (m.visible) {
      const u = m.userData.u; u.t += dt; if (!u.e.alive) u.t = Math.max(u.t, u.L - 1); if (u.t >= u.L) { m.visible = false; continue; } m.userData.set(time, Math.min(clamp(u.t / 0.3), clamp(u.L - u.t)));
      const p = G.player.pos; if (u.t > 0.3 && playerOk() && Math.abs(p.y - m.position.y) < 0.4 && Math.hypot(p.x - m.position.x, p.z - m.position.z) < u.r * 0.85 && !G.player.poisoned) G.player.afflict?.('poison');
    }
    for (const m of fx.egg || []) if (m.visible) {
      const u = m.userData.u, L = 3.4, p = G.player.pos; u.t += dt; m.userData.set(time + u.w, clamp(u.t / L));
      const crushed = u.t > 0.6 && Math.hypot(p.x - m.position.x, p.z - m.position.z) < 1.15 && Math.abs(p.y - m.position.y) < 1.2; if (u.t < L && !crushed && u.e.alive) continue;
      m.visible = false; burst('magic', _c.copy(m.position).setY(m.position.y + 0.5), { color: crushed ? 0xffc060 : 0xff3a48, count: 24 }); sound(crushed ? 'loot_common' : 'enemy_spawn', m.position); if (!crushed && u.e.alive) hatch(u.e, m.position);
    }
    for (const m of fx.twister || []) if (m.visible) {
      const u = m.userData.u, L = 8.5, k = Math.min(clamp(u.t / 0.6), clamp((L - u.t) / 0.8)); u.t += dt; if (!u.e.alive) u.t = Math.max(u.t, L - 0.6); if (u.t >= L) { m.visible = false; continue; }
      if (playerOk()) { const p = G.player.pos; u.a += clamp(wrapAngle(Math.atan2(p.x - m.position.x, p.z - m.position.z) + Math.sin(u.t * 1.3 + u.w * 5) * 0.9 - u.a), -1.6 * dt, 1.6 * dt); }
      m.position.x += Math.sin(u.a) * 3.9 * dt; m.position.z += Math.cos(u.a) * 3.9 * dt; inArena(u.e, m.position, 0.8); m.scale.setScalar(0.4 + 0.6 * k); m.userData.set(time + u.w * 9, k); if (rand() < dt * 8) burst('dust', m.position, { count: 4, scale: 0.8 });
      u.hit -= dt; if (u.hit <= 0 && k > 0.7 && playerOk()) { const p = G.player.pos, x = p.x - m.position.x, z = p.z - m.position.z; if (Math.hypot(x, z) < 1.25 && Math.abs(p.y - m.position.y) < 2.5) { u.hit = 0.9; hurtPlayer(u.e, 0.45, { knockback: 6, remote: true }, _p.set(x || 0.1, 0, z)); } }
    }
    for (const g of phantoms) if (g.m.object.visible) {
      g.t += dt; if (g.go) { g.pos.x += Math.sin(g.yaw) * 28 * dt; g.pos.z += Math.cos(g.yaw) * 28 * dt; g.m.object.position.copy(g.pos); }
      if (g.t > g.life || (!g.go && !boss?.atk?.def.copies)) { g.m.object.visible = false; burst('magic', _c.copy(g.pos).setY(g.pos.y + 1.5), { color: boss?.def.color, count: 16 }); continue; } guard('phantom', () => g.m.update(dt));
    }
  }
  /** Take off, hang above the player, dive onto a telegraphed circle; repeated n times. */
  function flight(e, def, n) {
    anim(e, 'roar', 1.4); sound('roar', e.pos, { volume: 0.5 });
    const target = new V3(); const a = begin(e, def, [], 1e9, (at, dt) => {
      const D = at.data; D.t += dt;
      const go = (x, y, z, k) => { e.mv.set(clamp((x - e.pos.x) * k, -16, 16), 0, clamp((z - e.pos.z) * k, -16, 16)); e.vel.y = clamp((y - e.pos.y) * k, -30, 14); };
      if (D.s === 'up') {
        const p = playerOk() ? G.player.pos : e.pos; go(lerp(e.pos.x, p.x, 0.4), D.y0 + 8, lerp(e.pos.z, p.z, 0.4), 2.6); if (playerOk()) facePlayer(e, dt, 5);
        if (D.t > (D.n === 0 ? 1.5 : 1.1)) { D.s = 'aim'; D.t = 0; target.set(p.x, D.y0, p.z); inArena(e, target, e.radius + 0.4); target.y = groundY(target.x, target.z, D.y0 + 1.5); if (hazardAt(target.x, target.y + 0.05, target.z)) target.copy(e.home); D.from = null; anim(e, 'slam', 2.0);
          zone(e, { pos: target, radius: 3.5, delay: 1.0, mult: 1.4, atk: at, big: true, shake: 0.5, knockback: 10, onStrike: () => { e.pos.copy(target); e.mv.set(0, 0, 0); e.vel.set(0, 0, 0); ringOf(e, target, 4.6, 8); D.s = 'land'; D.t = 0; D.n++; if (D.n >= n) { e.flying = false; D.fly = D.air = false; at.dur = at.t + 0.5; } } }); }
      } else if (D.s === 'aim') {
        if (D.t < 0.7) { e.mv.multiplyScalar(0.85); e.vel.y = Math.sin(D.t * 9) * 0.4; } else { const left = Math.max(1.0 - D.t, dt); e.mv.set((target.x - e.pos.x) / left, 0, (target.z - e.pos.z) / left); e.vel.y = (target.y + 0.1 - e.pos.y) / left; e.yaw = Math.atan2(target.x - e.pos.x, target.z - e.pos.z) || e.yaw; }
      } else { stop(e, dt); if (D.n < n && D.t > 0.55) { D.s = 'up'; D.t = 0; } }
    });
    a.turn = false; Object.assign(a.data, { fly: true, air: true, s: 'up', t: 0, n: 0, y0: e.pos.y }); e.flying = true; e.vel.y = 6; burst('dust', e.pos, { count: 24, scale: 2 });
  }

  function startBoss(e) {
    if (e.active || !e.alive) return;
    e.active = true; e.away = 0; setState(e, 'intro', 2.4); turnNow(e);
    emit('boss:start', { boss: e });
    if (G.state !== 'cutscene') { e.hidden = false; burst(e.def.fx, e.pos, { scale: 3, count: 50 }); burst('nova', e.pos, { color: e.def.color, scale: 2 }); anim(e, 'roar', 2.4); sound('roar', e.pos); shake(0.4, 1.2); } // the cutscene roars at its own moment
  }
  /** Beaten to its knees between two phases; gets up angrier, sooner if the finisher has already struck. */
  function rise(e) {
    if (e.state !== 'downed') return; e.vulnerable = 1; setState(e, 'phase', 2.4); anim(e, 'spawn', 1.4); e.roarT = 1.3; e.poise = e.maxPoise;
    emit('boss:phase', { boss: e, phase: e.phase }); checkPhase(e);
  }
  /** The execution takes 7% of the boss's life, whatever the hero wears, and never kills. */
  function finish(e) {
    const amount = Math.round(e.maxHp * 0.07); e.hp = Math.max(1, e.hp - amount);
    guard('flash', () => e.model.hitFlash()); if (G.vfx?.damageNumber) guard('damageNumber', () => G.vfx.damageNumber(_c.set(e.pos.x, e.pos.y + Math.min(e.height, 3.2) + 0.6, e.pos.z), amount, { crit: true, kind: 'enemy' }));
    emit('enemy:hit', { enemy: e, amount, crit: true, pos: e.pos.clone(), blocked: false, kind: 'finisher' }); return amount;
  }
  /** The heir of a doomed boss, hidden until its cutscene wants it. It fights in its place from now on. */
  function heir(e) {
    const h = makeEnemy(e.def.heir, level.boss.arena.center, e.level + 1, { patrol: 0, heir: true }); h.home.copy(e.home); h.state = 'dormant'; h.hidden = true; h.model.object.visible = false;
    h.pos.copy(e.pos); h.yaw = h.homeYaw = e.yaw; h.active = true; setState(h, 'intro', 2.4); settle(h); return h;
  }
  /** The old boss is gone, without loot or death cry; h is the boss now. */
  function succeed(e, h) { removeEnemy(e); boss = h; }
  /** Bosses never just stand there: they run the player down, and circle once they are close. */
  function prowl(e, dt, k = 1) {
    const d = toPlayer(e), near = e.radius + 2.2, x = _dir.x, z = _dir.z; if (!e.def.beast) facePlayer(e, dt, 5); else if (Math.hypot(e.mv.x, e.mv.z) > 0.8) face(e, Math.atan2(e.mv.x, e.mv.z), dt, 8);
    if (d > near + 1.5) { steer(e, x, z, (d > 5.5 ? e.def.run : e.def.walk) * k, dt); return; }
    const inward = clamp((d - near) / 1.5, -1, 1); if (!steer(e, x * inward - z * e.side, z * inward + x * e.side, e.def.walk * 0.75 * k, dt)) e.side = -e.side;
  }
  function advance(e, dt, speed) { if (playerOk() && toPlayer(e) > e.radius + 2.5) steer(e, _dir.x, _dir.z, speed, dt); else stop(e, dt); } // keeps coming while casting
  function thinkBoss(e, dt) {
    const p = G.player.pos, alive = playerOk(), arena = level.boss.arena;
    e.t += dt;
    if (e.state === 'dormant') {
      stop(e, dt); const t = level.boss.trigger;
      if (alive && !G.player.climbing && G.player.body?.onGround !== false && t && Math.hypot(p.x - t.center.x, p.z - t.center.z) < t.radius && Math.abs(p.y - t.center.y) < 8) startBoss(e);
      return;
    }
    const d = toPlayer(e);
    // the player ran away: give up and reset
    e.away = Math.hypot(p.x - arena.center.x, p.z - arena.center.z) > arena.radius * 1.4 + 4 || Math.abs(p.y - e.home.y) > 14 ? e.away + dt : 0;
    if (e.away > 7) { resetBoss(); return; }
    if (e.pendingPhase && e.def.heir && e.phase === e.def.thresholds.length && !(e.atk && e.atk.data.air)) { // its last phase belongs to something bigger
      e.pendingPhase = false; cancelAttack(e); clearHazards(); setState(e, 'doomed'); e.vulnerable = 0; anim(e, 'stagger', 3); emit('boss:heir', { boss: e }); return;
    }
    if (e.pendingPhase && !(e.atk && e.atk.data.air)) {
      e.pendingPhase = false; e.phase++; cancelAttack(e); clearHazards(); setState(e, 'downed', DOWN_TIME); anim(e, 'die', 1.6); sound('roar', e.pos, { volume: 0.7 }); shake(0.5, 0.9);
      burst('parry', _c.set(e.pos.x, e.pos.y + e.height * 0.6, e.pos.z), { scale: 3 }); emit('boss:down', { boss: e }); return;
    }
    switch (e.state) {
      case 'intro': stop(e, dt); if (alive) facePlayer(e, dt, 4); if (e.t > e.stateDur) { setState(e, 'fight'); e.rest = 0.4; } break;
      case 'doomed': stop(e, dt); break;
      case 'downed': stop(e, dt); if (e.t > e.stateDur) rise(e); break;
      case 'phase': stop(e, dt); if (alive) facePlayer(e, dt, 4); if (e.roarT > 0 && (e.roarT -= dt) <= 0) { anim(e, 'roar', 1.4); sound('roar', e.pos); shake(0.5, 0.9); burst('nova', _c.set(e.pos.x, e.pos.y + 1, e.pos.z), { color: e.def.color, scale: 2 }); } if (e.t > e.stateDur) { setState(e, 'fight'); e.rest = 0.3; e.last = null; } break;
      case 'stagger': stop(e, dt); if (e.t > e.stateDur) { e.vulnerable = 1; e.poise = e.maxPoise; setState(e, 'fight'); e.rest = 0.3; } break;
      case 'attack': runAttack(e, dt); break;
      case 'recover': { // a short opening to hit back, then on the move again
        const T = e.stateDur * (1.27 - 0.12 * e.phase); if (e.t > T * 0.55 && alive) prowl(e, dt, 0.8); else stop(e, dt);
        if (e.t > T) { setState(e, 'fight'); e.rest = e.def.tempo ? (e.quick ? 0.05 : rnd(0.3, 0.9)) : rnd(0.1, 0.5); e.wait = 0; e.stalk = e.def.stalk * rnd(0.6, 1.4); if (rand() < 0.5) e.side = -e.side; } break;
      }
      default: { // fight: close in and pick the next pattern
        if (!alive) { stop(e, dt); break; }
        e.rest -= dt; e.wait += dt; prowl(e, dt);
        if (e.rest <= 0 && (d < e.radius + 3.5 || e.wait > (e.stalk || 0))) { // closes in first, attacks from afar only when that takes too long
          const a = pickPattern(e, toPlayer(e)); if (a) { e.mv.set(0, 0, 0); a.run(e, a); } }
      }
    }
  }
  function pickPattern(e, d) {
    picks.length = 0; let sum = 0;
    for (const a of PATTERNS[e.type]) {
      if ((a.phase || 1) > e.phase || a.name === e.last || e.cds[a.name] > time || d < a.min || d > a.max + e.radius * 0.5 || (a.when && !a.when())) continue;
      const w = a.w * (e.cds[a.name] ? 1 : 1.8); picks.push(a, w); sum += w; // favour what has not been seen yet
    }
    let r = rand() * sum; for (let i = 0; i < picks.length; i += 2) { r -= picks[i + 1]; if (r <= 0) return picks[i]; }
    return null;
  }
  function checkPhase(e) { const th = e.def.thresholds; if (e.alive && e.phase <= th.length && e.hp / e.maxHp <= th[e.phase - 1]) e.pendingPhase = true; }

  // ───────────────────────────── taking damage ─────────────────────────────
  function stagger(e, dur) { cancelAttack(e); releaseToken(e); setState(e, 'stagger', dur); anim(e, 'stagger', dur); e.guardUp = false; e.mv.set(0, 0, 0); }
  function breakPoise(e) {
    if (e.atk && e.atk.data.air) { e.poise = e.maxPoise * 0.3; return; }
    if (e.isBoss) { if (!e.active || e.state === 'intro' || e.state === 'phase' || e.state === 'downed' || e.state === 'doomed') { e.poise = 1; return; } e.maxPoise *= 1.15; e.poise = e.maxPoise; e.vulnerable = 1.35; stagger(e, 2.6); burst('parry', _c.set(e.pos.x, e.pos.y + e.height * 0.6, e.pos.z), { scale: 2 }); shake(0.3, 0.3); } else stagger(e, e.isElite ? 1.25 : 0.85);
  }
  /** mult scales rpg.playerDamage. Returns {amount, crit, blocked, killed}, or null when nothing was hit. */
  function damage(e, mult = 1, o = {}) {
    if (!e || !e.alive || e.hidden || e.state === 'dazed' || Math.abs(e.sink) > 1 || !list.includes(e)) return null; // nothing to hit while it is under the sand or up on its thread
    let r = G.rpg && G.rpg.playerDamage ? G.rpg.playerDamage(mult) : { amount: 14 * mult, crit: false };
    const base = r.amount * e.vulnerable;
    let amount = G.rpg && G.rpg.enemyMitigate ? G.rpg.enemyMitigate(base, e.armor, e.level) : base * (100 / (100 + e.armor)), crit = !!r.crit, blocked = false;
    if (!Number.isFinite(amount) || amount < 0) amount = 0;
    const kind = o.kind || 'light', dir = _dir;
    if (o.dir) dir.set(o.dir.x, 0, o.dir.z); else if (G.player && G.player.pos) dir.set(e.pos.x - G.player.pos.x, 0, e.pos.z - G.player.pos.z);
    if (dir.lengthSq() < 1e-6) dir.set(Math.sin(e.yaw), 0, Math.cos(e.yaw)); dir.normalize(); const dx = dir.x, dz = dir.z;
    // stagger <= 5 is the player module's 0..1 strength; larger numbers are raw poise damage
    const st = o.stagger, poiseHit = typeof st === 'number' ? (st <= 5 ? st * 60 : st) : st ? 100 : 18 * mult;
    const pos = new V3(e.pos.x - dx * e.radius * 0.8, e.pos.y + Math.min(e.height * 0.6, 2.2), e.pos.z - dz * e.radius * 0.8);
    if (e.guardUp && !e.atk && !e.isBoss && e.state !== 'idle' && -(dx * Math.sin(e.yaw) + dz * Math.cos(e.yaw)) > 0.35) {
      if (kind === 'heavy' || kind === 'nova' || kind === 'reflect' || poiseHit >= 45) { e.vulnerable = 1.25; stagger(e, 2.2); burst('parry', pos, {}); sound('shieldbreak', pos); } else {
        blocked = true; amount *= 0.12; crit = false; burst('spark', pos, { count: 12 }); sound('block', pos); anim(e, 'hit', 0.3); e.kb.x += dx * 1.5; e.kb.z += dz * 1.5; e.cool = Math.min(e.cool, 0.35);
      }
    }
    if (e.isBoss && (e.state === 'intro' || e.state === 'phase')) amount *= 0.4; else if (e.isBoss && e.state === 'downed') amount *= 0.01; // stunned: only the execution counts
    amount = Math.max(1, Math.round(amount));
    e.hp = Math.max(e.def.heir ? 1 : 0, e.hp - amount); e.barT = 5; // a boss with an heir is not the hero's to kill
    guard('flash', () => e.model.hitFlash());
    if (!blocked) burst(crit ? 'crit' : 'hit', pos, { dir: new V3(dx, 0.3, dz) });
    if (G.vfx && G.vfx.damageNumber) guard('damageNumber', () => G.vfx.damageNumber(new V3(pos.x, e.pos.y + Math.min(e.height, 3.2) + 0.2, pos.z), amount, { crit, kind: 'enemy' }));
    emit('enemy:hit', { enemy: e, amount, crit, pos, blocked, kind });
    if (!e.alive || !list.includes(e)) return { amount, crit, blocked, killed: true }; // a listener finished it
    if (e.hp <= 0) { if (o.knockback) { e.kb.x += dx * o.knockback; e.kb.z += dz * o.knockback; } if (daze(e)) return { amount, crit, blocked, killed: false }; die(e); return { amount, crit, blocked, killed: true }; }
    if (e.isBoss) {
      if (e.state === 'downed') return { amount, crit, blocked, killed: false };
      checkPhase(e); e.poise -= poiseHit * 0.6; e.poiseT = 4; if (e.poise <= 0 && e.state !== 'stagger') breakPoise(e);
      return { amount, crit, blocked, killed: false };
    }
    if (e.state === 'idle' || e.state === 'return' || e.state === 'notice') { setState(e, 'chase'); e.blocked = 0; for (const q of list) if (q !== e && q.state === 'idle' && q.pos.distanceToSquared(e.pos) < 100) alert(q); }
    if (!blocked) {
      const kb = (o.knockback ?? 2.5) * (e.isElite ? 0.45 : 1); e.kb.x += dx * kb; e.kb.z += dz * kb;
      if (e.state !== 'stagger') {
        e.poise -= poiseHit; e.poiseT = 3;
        if (e.poise <= 0) breakPoise(e); else if (!e.atk && e.state !== 'spawning') anim(e, 'hit', 0.35);
      } else if (e.stateDur < 1.5) anim(e, 'hit', 0.35);
    }
    return { amount, crit, blocked, killed: false };
  }
  /** Where the level asks for it, nobody falls over: they stagger on the spot until the hero ends it by hand, or get back up once. */
  const DAZE = 7;
  function daze(e) {
    if (!level.fatality || e.isBoss || e.summoned || e.spared) return false;
    cancelAttack(e); releaseToken(e); e.hp = 0; e.burnT = e.chillT = 0; e.guardUp = false; e.vulnerable = 1; e.dazeT = 0; e.barT = 0; setState(e, 'dazed', DAZE); burst('parry', bodyPoint(e, _c).setY(e.pos.y + e.height), { scale: 1.2 }); sound('shield_break', e.pos, { volume: 0.5 }); emit('enemy:dazed', { enemy: e }); return true;
  }
  /** The finishing move is over: rewards, but no body left behind. */
  function execute(e) { if (!e.alive) return; die(e); e.dead = 9; e.model.object.visible = false; }
  function die(e, silent = false) {
    if (!e.alive) return;
    e.alive = false; e.hp = 0; cancelAttack(e); releaseToken(e); setState(e, 'dead'); e.dead = 0; e.flying = false; e.mv.set(0, 0, 0); e.vulnerable = 1;
    for (let i = zones.length - 1; i >= 0; i--) if (zones[i].e === e) { const z = zones[i]; if (z.tele) guard('tele cancel', () => z.tele.cancel()); zones.splice(i, 1); }
    anim(e, 'die', e.isBoss ? 2.4 : 1.1);
    const pos = e.pos.clone();
    if (silent) return;
    if (e.isBoss) { for (let i = projectiles.length - 1; i >= 0; i--) endProjectile(i, false); for (const o of [...list]) if (o.summoned && o.alive) die(o, true); shake(0.6, 1); }
    emit('enemy:death', { enemy: e, xp: e.xp, gold: e.gold, pos });
    if (e.isBoss) emit('boss:death', { boss: e }); // main.js drives the boss bar and music from these events
    if (G.rpg) {
      guard('rewards', () => {
        if (e.gold) G.rpg.addGold(e.gold);
        const tier = e.def.loot || e.isBoss ? e.def.loot || 'boss' : e.isElite ? 'elite' : 'common';
        if (!e.summoned) for (let k = 0; k < (e.isBoss ? 2 : Math.min(1, e.drops)); k++) { const item = e.isBoss ? G.rpg.rollSet({ level: e.level, boss: k ? undefined : e.type }) : G.rpg.rollLoot({ level: e.level, tier }); if (item) G.rpg.addItem(item); }
        G.rpg.addXp(e.xp);
      });
    }
  }
  function updateCorpse(e, dt) {
    e.dead += dt; const t0 = e.isBoss ? 2.4 : 1.5, T = e.isBoss ? 1.8 : 1.2;
    if (e.dead - dt < t0 && e.dead >= t0) burst('death', _c.set(e.pos.x, e.pos.y + e.height * 0.3, e.pos.z), { color: e.def.color, scale: e.isBoss ? 3 : 1 });
    if (e.dead > t0) guard('dissolve', () => e.model.setDissolve(clamp((e.dead - t0) / T)));
    if (e.dead > t0 + T) { const wasBoss = e === boss; removeEnemy(e); if (wasBoss) boss = null; }
  }

  /** What an elemental weapon does on top of its hit: fire burns, ice slows and its finishers freeze, lightning leaps on. */
  function afflict(e, element, r, mult, finisher) {
    if (element === 'fire') { if (e.alive) { e.burnD = Math.max(e.burnT > 0 ? e.burnD : 0, r.amount * 0.12); e.burnT = 3; } burst('fire', bodyPoint(e, _c), { scale: 0.5, count: 10 }); }
    else if (element === 'ice') {
      burst('ice', bodyPoint(e, _c), { scale: 0.45, count: 10 }); if (!e.alive) return; e.chillT = finisher ? 3.5 : 2.5;
      if (finisher && !e.isBoss && e.state !== 'spawning' && !(e.atk && e.atk.data.air)) { stagger(e, e.isElite ? 1 : 1.8); sound('ice_hit', e.pos, { volume: 0.6 }); }
    } else {
      const near = list.filter((o) => o !== e && o.alive && Math.abs(o.sink) < 1 && o.pos.distanceTo(e.pos) < 7).sort((a, b) => a.pos.distanceToSquared(e.pos) - b.pos.distanceToSquared(e.pos)).slice(0, finisher ? 4 : 2);
      const from = bodyPoint(e, new V3()); let hop = from;
      for (const o of near) { const to = bodyPoint(o, new V3()); bolt(hop, to); hop = to; damage(o, mult * 0.4, { kind: 'shock', knockback: 1, stagger: 0.2 }); }
      if (e.alive) { bolt(_c.copy(from).setY(from.y + 4).add(_a.set(rnd(-1, 1), 0, rnd(-1, 1))), from); damage(e, mult * 0.16, { kind: 'shock', knockback: 0, stagger: 0.05 }); }
    }
  }
  const bodyPoint = (e, out) => out.set(e.pos.x, e.pos.y + Math.min(e.height * 0.55, 2), e.pos.z);
  function bolt(a, b) { // a jagged spark that lives for a fifth of a second
    const N = 6, m = (fx.bolt ??= []).find((q) => !q.visible) || fx.bolt[fx.bolt.push(makeBolt(0xb9a2ff, N)) - 1]; if (!m.parent) G.scene.add(m);
    m.userData.set(a, b, rand); m.visible = true; m.userData.t = 0.2; burst('spark', b, { color: 0xb9a2ff, count: 12 });
  }
  function updateAfflictions(dt) {
    for (const m of fx.bolt || []) if (m.visible) { m.userData.t -= dt; m.userData.fade(Math.max(0, m.userData.t / 0.2)); if (m.userData.t <= 0) m.visible = false; }
    for (const e of [...list]) {
      if (!e.alive || e.state === 'dazed') continue;
      if (e.chillT > 0) { e.chillT -= dt; if ((e.iceT -= dt) <= 0) { e.iceT = 0.25; burst('ice', bodyPoint(e, _c), { scale: 0.18, count: 3 }); } }
      if (e.burnT > 0 && e.state !== 'intro' && e.state !== 'phase' && e.state !== 'downed') {
        e.burnT -= dt; if ((e.burnN -= dt) > 0) continue; e.burnN = 0.5; burst('fire', bodyPoint(e, _c), { scale: 0.4, count: 7 });
        const n = Math.max(1, Math.round(e.burnD)); e.hp = Math.max(0, e.hp - n); e.barT = 5; if (G.vfx && G.vfx.damageNumber) guard('damageNumber', () => G.vfx.damageNumber(_c.setY(e.pos.y + Math.min(e.height, 3.2)), n, { kind: 'enemy', color: 0xff8a3a }));
        if (e.hp <= 0) { if (!daze(e)) die(e); } else if (e.isBoss) checkPhase(e);
      }
    }
  }
  /** The part of e closest to p: long bodies are three rounds along the spine, everything else is one. Returns the distance to its surface. */
  const spot = { x: 0, z: 0, r: 0 };
  function closest(e, p) {
    spot.x = e.pos.x; spot.z = e.pos.z; spot.r = e.radius; let best = Math.hypot(p.x - spot.x, p.z - spot.z) - spot.r; if (!e.def.beast) return best;
    const S = e.height / 1.6, sx = Math.sin(e.vyaw) * S, sz = Math.cos(e.vyaw) * S; best = 1e9;
    for (const [k, r] of LONG) { const x = e.pos.x + sx * k, z = e.pos.z + sz * k, d = Math.hypot(p.x - x, p.z - z) - r * S; if (d < best) { best = d; spot.x = x; spot.z = z; spot.r = r * S; } } return best;
  }
  const LONG = [[0.78, 0.36], [0, 0.42], [-0.62, 0.38]];
  function damageInArc({ pos, yaw = 0, range = 2, angle = Math.PI / 2, mult = 1, knockback, stagger: st, kind, element, finisher } = {}) {
    const hits = []; level?.smash?.(pos, range, yaw, angle);
    for (const e of [...list]) {
      if (!e.alive) continue;
      closest(e, pos); const R = spot.r, tx = spot.x, tz = spot.z, dx = tx - pos.x, dz = tz - pos.z, d = Math.hypot(dx, dz);
      if (d - R > range || e.pos.y > pos.y + 2.7 || e.pos.y + e.height < pos.y - 0.9) continue;
      // widen by the target's angular size so big bodies are hit by grazing swings
      if (d > R + 0.2 && Math.abs(wrapAngle(Math.atan2(dx, dz) - yaw)) > angle / 2 + Math.asin(Math.min(1, R / d)) * 0.8) continue;
      if (d - R > 0.8 && !G.physics.lineOfSight(_a.set(pos.x, pos.y + 1.1, pos.z), _b.set(tx, e.pos.y + Math.min(1.1, e.height * 0.6), tz))) continue;
      const r = damage(e, mult, { knockback, stagger: st, kind, dir: new V3(dx, 0, dz) }); if (r) { hits.push(e); if (element && !r.blocked) afflict(e, element, r, mult, finisher); }
    }
    return hits;
  }
  function damageInRadius({ pos, radius = 3, mult = 1, knockback, stagger: st, kind } = {}) {
    const hits = []; level?.smash?.(pos, radius);
    for (const e of [...list]) {
      if (!e.alive) continue;
      const dx = e.pos.x - pos.x, dz = e.pos.z - pos.z;
      if (closest(e, pos) > radius || e.pos.y > pos.y + radius || e.pos.y + e.height < pos.y - radius) continue;
      const r = damage(e, mult, { knockback, stagger: st, kind, dir: new V3(dx, 0, dz) }); if (r) hits.push(e);
    }
    return hits;
  }
  /** Closest living enemy, optionally limited to a cone (full angle) around yaw. */
  function nearest(pos, maxDist = 20, yaw, angle) {
    let best = null, bd = maxDist;
    for (const e of list) {
      if (!e.alive) continue;
      const dx = e.pos.x - pos.x, dz = e.pos.z - pos.z, d = Math.max(0, Math.hypot(dx, dz, (e.pos.y - pos.y) * 0.7) - e.radius);
      if (d >= bd || (yaw !== undefined && angle !== undefined && Math.abs(wrapAngle(Math.atan2(dx, dz) - yaw)) > angle / 2)) continue;
      bd = d; best = e;
    }
    return best;
  }

  // ───────────────────────────── floating health bars (one draw call) ─────────────────────────────
  function makeBars() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const iPos = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BARS * 3), 3), iData = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BARS * 4), 4);
    iPos.setUsage(THREE.DynamicDrawUsage); iData.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iPos', iPos); g.setAttribute('iData', iData); g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false,
      vertexShader: 'attribute vec3 iPos; attribute vec4 iData; varying vec2 vUv; varying vec4 vD; varying vec2 vS; void main(){ vUv=position.xy+.5; vD=iData; vS=vec2(iData.w>.5?1.35:1.,.13); vec4 mv=viewMatrix*vec4(iPos,1.); float k=clamp(-mv.z/11.,.85,1.9); mv.xy+=position.xy*vS*k; mv.z+=.35; gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'varying vec2 vUv; varying vec4 vD; varying vec2 vS; void main(){ vec2 p=vUv*vS, q=min(p,vS-p); float b=.02; float a=vD.z; vec3 c; if(min(q.x,q.y)<b){ c=vD.w>.5?vec3(.55,.36,.08):vec3(.01); } else { float x=(p.x-b)/(vS.x-2.*b); float sh=.65+.5*smoothstep(.0,.13,p.y); c=x<vD.x?vec3(.62,.035,.03)*sh:(x<vD.y?vec3(.9,.62,.3):vec3(.025,.02,.02)); } gl_FragColor=vec4(c,a*.92); }',
    });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 20; mesh.name = 'enemyBars'; G.scene.add(mesh); bars = { mesh, iPos, iData };
  }
  function updateBars(dt) {
    if (!bars) return; let n = 0;
    for (const e of list) {
      const f = e.hp / e.maxHp; e.barHp = e.barHp > f ? Math.max(f, e.barHp - dt * 0.55) : f;
      if (e.barT > 0) e.barT -= dt;
      if (e.isBoss || e.barT <= 0 || n >= MAX_BARS || e.asleep || (!e.alive && e.dead > 0.7)) continue;
      bars.iPos.setXYZ(n, e.pos.x, e.pos.y + e.height + 0.35, e.pos.z); bars.iData.setXYZW(n, f, e.barHp, Math.min(1, e.barT * 1.5) * (e.alive ? 1 : 1 - e.dead / 0.7), e.isElite ? 1 : 0); n++;
    }
    bars.mesh.geometry.instanceCount = n; bars.mesh.visible = n > 0; if (n) { bars.iPos.needsUpdate = true; bars.iData.needsUpdate = true; }
  }

  // ───────────────────────────── main loop ─────────────────────────────
  function update(dt) {
    if (!level || !G.player || !G.player.pos || !(dt > 0)) return;
    dt = Math.min(dt, 0.05); time += dt; if (attackGap > 0) attackGap -= dt;
    if (playerDied && playerOk()) resetBoss();
    if (calmAt && time > calmT && calmAt.distanceTo(G.player.pos) > 5) calmAt = null;
    const lv = level;
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i]; if (!e) continue;
      const d = e.pos.distanceTo(G.player.pos);
      e.model.object.visible = d < HIDE_DIST && !e.hidden;
      if (!e.alive) { updateCorpse(e, dt); if (list[i] === e && d < SLEEP_DIST) { physicsStep(e, dt); sync(e); guard('model update', () => e.model.update(dt)); } continue; }
      if (G.state === 'cutscene') continue; // the living hold still
      if (d > SLEEP_DIST && !e.active) { if (!e.asleep) { e.asleep = true; if (e.state !== 'idle' && e.state !== 'dormant') hardReset(e); } continue; }
      e.asleep = false;
      if (e.poiseT > 0) e.poiseT -= dt; else if (e.poise < e.maxPoise && e.state !== 'stagger') e.poise = Math.min(e.maxPoise, e.poise + e.maxPoise * 0.35 * dt);
      if (e.isBoss) thinkBoss(e, dt); else think(e, dt);
      if (level !== lv) return; // an event handler tore the level down
      if (!list.includes(e)) continue;
      if (e.alive) physicsStep(e, dt);
      if (!list.includes(e)) continue;
      sway(e, dt); sync(e);
      e.lodT += dt; if (d < 40 || e.lodT > 0.045) { const step = e.lodT; e.lodT = 0; guard('model update', () => { const up = !!e.atk?.data.air && (!e.onGround || e.sink < -0.3); e.model.setLocomotion(up || (e.atk?.data.air && !e.isBoss) || e.state === 'stagger' ? 0 : e.fwd < -0.6 ? -e.speed : e.speed, +up); e.model.update(step); }); }
    }
    if (G.state !== 'cutscene') { updateZones(dt); updateWaves(dt); updateProjectiles(dt); updateSpikes(dt); updatePuddles(dt); updateFx(dt); updateAfflictions(dt); if (level !== lv) return; }
    updateBars(dt);
  }

  return {
    list, spawnLevel, update, clear, closest, damageInArc, damageInRadius, damage, nearest, mimic, nestling, questFoe, respawnNonBoss, resetBoss, finish, execute, rise, heir, succeed,
    /** The nearest staggering enemy within reach of a finishing move. */
    get dazed() { let best = null, bd = 3.4; if (playerOk()) for (const e of list) if (e.state === 'dazed') { const d = e.pos.distanceTo(G.player.pos) - e.radius; if (d < bd) { bd = d; best = e; } } return best; },
    /** Nobody notices the hero for this many seconds, or before the first steps away from here, unless attacked. */
    calm(seconds) { calmT = time + seconds; calmAt = G.player.pos.clone(); },
    /** The boss, while it is down and the hero is close enough for the finisher. */
    get finishable() { return boss?.state === 'downed' && playerOk() && boss.pos.distanceTo(G.player.pos) < boss.radius + 7 ? boss : null; },
    get boss() { return boss; },
    /** read-only internals for tests and debugging */
    debug: { projectiles, zones, waves, TYPES, PATTERNS, tokensUsed, startBoss: () => boss && startBoss(boss), beat, force: (name) => { const a = PATTERNS[boss.type].find((x) => x.name === name); cancelAttack(boss); a.run(boss, a); }, spawnProjectile },
  };
}
export const ENEMY_TYPES = TYPES;
