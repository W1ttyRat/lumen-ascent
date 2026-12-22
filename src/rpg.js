/**
 * RPG rules: pure logic, no DOM, no three.
 *
 * UNITS  stats.speed is a multiplier (1 = base run speed). critChance, lifesteal are fractions (0.05 = 5 %).
 *        critDamage is the crit multiplier (1.6). energyRegen / staminaRegen are points per second.
 * WHO CALLS WHAT  The killer of an enemy (enemies.js or main.js, exactly one of them) calls addXp / addGold /
 *        addItem(rollLoot()). addXp emits 'xp' and 'levelup', addGold emits 'gold', addItem emits 'loot'.
 *        This module itself listens to enemy:death / player:hit / boss:death ONLY for skill procs and level unlocks.
 * ENEMY ARMOUR  use rpg.enemyMitigate(amount, enemy.armor, enemy.level) when hurting enemies.
 * ABILITIES  wave.mult / nova.mult go into the damage mult; aegis.mult scales the shield: aegis.shield is the
 *        ready-made shield amount and aegis.heal the heal as a fraction of max life.
 */
import { SETS, PIECES } from './sets.js';

export const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'];
export const SLOTS = ['weapon', 'helm', 'chest', 'gloves', 'boots', 'amulet'];
export const ATTRS = ['might', 'vitality', 'spirit', 'agility'];
export const MAX_LEVEL = 30;
export const MAX_INVENTORY = 30;
export const MAX_TEMPER = 10; // the last five steps are for the very rich
export const STAT_INFO = {
  attack: { label: 'Attack', pct: false }, armor: { label: 'Armour', pct: false },
  maxHp: { label: 'Life', pct: false }, maxEnergy: { label: 'Energy', pct: false }, maxStamina: { label: 'Stamina', pct: false },
  critChance: { label: 'Critical chance', pct: true }, critDamage: { label: 'Critical damage', pct: true },
  speed: { label: 'Move speed', pct: true }, lifesteal: { label: 'Life steal', pct: true },
  energyRegen: { label: 'Energy per second', pct: false, dec: 1 }, staminaRegen: { label: 'Stamina per second', pct: false, dec: 1 },
};
const STAT_KEYS = Object.keys(STAT_INFO);
const SAVE_KEY = 'lumen-ascent-save-v1';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const num = (v, a, b, d) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, a, b) : d);
const int = (v, a, b, d) => Math.round(num(v, a, b, d));

/** XP needed to go from `level` to the next one. */
export const xpForLevel = (level) => 160 + 20 * level ** 2; // two or three levels per mountain

/* ------------------------------------------------------------------ enemies */
/** mystery box odds; whatever is left over is an empty box */
export const BOX = [['legendary', 0.04], ['epic', 0.1], ['rare', 0.18], ['potion', 0.17], ['gold', 0.26]];
export const WAGER = { double: 0.42, jackpot: 0.02 };
const LAST_LEVEL = 9; // index of the final level
const ENEMIES = {
  goblin: { hp: 46, dmg: 18, armor: 2, xp: 14, gold: 4 },
  archer: { hp: 34, dmg: 16, armor: 0, xp: 15, gold: 5 },
  brute: { hp: 150, dmg: 32, armor: 8, xp: 38, gold: 12 },
  wolf: { hp: 44, dmg: 17, armor: 1, xp: 14, gold: 3 },
  wraith: { hp: 52, dmg: 20, armor: 0, xp: 20, gold: 8 },
  frostguard: { hp: 130, dmg: 28, armor: 12, xp: 34, gold: 12 },
  imp: { hp: 36, dmg: 17, armor: 0, xp: 15, gold: 5 },
  emberknight: { hp: 140, dmg: 30, armor: 14, xp: 38, gold: 14 },
  hellhound: { hp: 62, dmg: 21, armor: 2, xp: 19, gold: 4 },
  scarab: { hp: 40, dmg: 18, armor: 3, xp: 14, gold: 4 },
  acolyte: { hp: 46, dmg: 20, armor: 0, xp: 18, gold: 8 },
  jackal: { hp: 145, dmg: 30, armor: 13, xp: 38, gold: 14 },
  voidling: { hp: 42, dmg: 19, armor: 0, xp: 17, gold: 6 },
  stalker: { hp: 64, dmg: 21, armor: 3, xp: 20, gold: 5 },
  riftknight: { hp: 150, dmg: 31, armor: 14, xp: 40, gold: 15 },
  alphahound: { hp: 170, dmg: 30, armor: 8, xp: 48, gold: 16 },
  spiderling: { hp: 42, dmg: 20, armor: 2, xp: 16, gold: 4 },
  hornet: { hp: 40, dmg: 20, armor: 0, xp: 18, gold: 6 },
  mantis: { hp: 150, dmg: 32, armor: 12, xp: 42, gold: 16 },
  fox: { hp: 46, dmg: 21, armor: 2, xp: 18, gold: 5 },
  twintail: { hp: 175, dmg: 32, armor: 9, xp: 48, gold: 18 },
  foxwisp: { hp: 42, dmg: 21, armor: 0, xp: 19, gold: 7 },
  foxblade: { hp: 160, dmg: 33, armor: 12, xp: 48, gold: 18 },
  viper: { hp: 46, dmg: 21, armor: 2, xp: 19, gold: 5 },
  gorgon: { hp: 54, dmg: 22, armor: 3, xp: 23, gold: 8 },
  sentinel: { hp: 185, dmg: 33, armor: 17, xp: 52, gold: 20 },
  apprentice: { hp: 50, dmg: 22, armor: 0, xp: 23, gold: 9 },
  tome: { hp: 46, dmg: 21, armor: 2, xp: 20, gold: 6 },
  golem: { hp: 200, dmg: 34, armor: 16, xp: 55, gold: 20 },
  mimicling: { hp: 30, dmg: 15, armor: 0, xp: 8, gold: 0 },
  mimic: { hp: 120, dmg: 26, armor: 8, xp: 45, gold: 30 },
  mossking: { hp: 1600, dmg: 32, armor: 8, xp: 150, gold: 120, boss: true },
  jotunn: { hp: 1980, dmg: 36, armor: 10, xp: 230, gold: 150, boss: true },
  warlord: { hp: 2050, dmg: 35, armor: 12, xp: 430, gold: 200, boss: true },
  scorpion: { hp: 2030, dmg: 45, armor: 17, xp: 620, gold: 300, boss: true },
  nyxar: { hp: 2060, dmg: 48, armor: 16, xp: 700, gold: 320, boss: true },
  broodmother: { hp: 2220, dmg: 60, armor: 16, xp: 900, gold: 420, boss: true },
  kitsune: { hp: 2380, dmg: 61, armor: 15, xp: 1050, gold: 460, boss: true },
  medusa: { hp: 2650, dmg: 62, armor: 16, xp: 1200, gold: 500, boss: true },
  archmage: { hp: 2850, dmg: 63, armor: 15, xp: 1350, gold: 540, boss: true },
  dragon: { hp: 1300, dmg: 64, armor: 17, xp: 700, gold: 300, boss: true },
  hydra: { hp: 2600, dmg: 68, armor: 19, xp: 900, gold: 500, boss: true }, unbound: { hp: 2650, dmg: 74, armor: 20, xp: 2600, gold: 1800, boss: true },
};
export const hpGrowth = (l) => 1 + 0.31 * (l - 1) + 0.003 * (l - 1) ** 2;
export const damageGrowth = (l) => 1 + 0.175 * (l - 1) + 0.004 * (l - 1) ** 2;
export const xpGrowth = (l) => 1 + 0.27 * (l - 1);

/* ------------------------------------------------------------------ skills */
// effects are read by derive()/abilities()/procs below: each rank has a real mechanical consequence.
const SKILLS = [
  { id: 'edge', name: 'Honed Edge', branch: 'blade', icon: 'sword', maxRank: 3, requires: null, row: 0, col: 0, desc: '+7% attack per rank.' },
  { id: 'precision', name: 'Precision', branch: 'blade', icon: 'eye', maxRank: 3, requires: null, row: 0, col: 1, desc: '+4% critical chance per rank.' },
  { id: 'bloodlight', name: 'Bloodlight', branch: 'blade', icon: 'drop', maxRank: 2, requires: 'edge', row: 1, col: 0, desc: 'Your strikes return 2% of the damage dealt as life, per rank.' },
  { id: 'savage', name: 'Savage Light', branch: 'blade', icon: 'claw', maxRank: 3, requires: 'precision', row: 1, col: 1, desc: '+20% critical damage per rank.' },
  { id: 'trance', name: 'Battle Trance', branch: 'blade', icon: 'flame', maxRank: 1, requires: 'savage', branchPoints: 5, row: 2, col: 0.5, desc: 'Each kill grants +8% damage for 8 seconds. Stacks three times.' },

  { id: 'wavemastery', name: 'Focused Light', branch: 'radiance', icon: 'wave', maxRank: 3, requires: null, row: 0, col: 0, desc: 'Lumen Wave and Dawn Arrow deal 20% more damage per rank.' },
  { id: 'conduit', name: 'Conduit', branch: 'radiance', icon: 'bolt', maxRank: 3, requires: null, row: 0, col: 1, desc: '+10% energy and +15% energy regeneration per rank.' },
  { id: 'starburst', name: 'Starburst', branch: 'radiance', icon: 'nova', maxRank: 3, requires: 'wavemastery', row: 1, col: 0, desc: 'Radiant Nova deals 20% more damage and recovers 8% faster per rank.' },
  { id: 'siphon', name: 'Soul Siphon', branch: 'radiance', icon: 'soul', maxRank: 2, requires: 'conduit', row: 1, col: 1, desc: 'Each kill restores 8 energy per rank.' },
  { id: 'overflow', name: 'Overflowing Light', branch: 'radiance', icon: 'sun', maxRank: 1, requires: 'starburst', branchPoints: 5, row: 2, col: 0.5, desc: 'All abilities cost 25% less energy and recover 15% faster.' },

  { id: 'vigor', name: 'Vigour', branch: 'warden', icon: 'heart', maxRank: 3, requires: null, row: 0, col: 0, desc: '+8% maximum life per rank.' },
  { id: 'plate', name: 'Tempered Plate', branch: 'warden', icon: 'chest', maxRank: 3, requires: null, row: 0, col: 1, desc: '+12% armour per rank.' },
  { id: 'alchemist', name: 'Alchemist', branch: 'warden', icon: 'potion', maxRank: 2, requires: 'vigor', row: 1, col: 0, desc: 'Potions heal 20% more and you can carry one more, per rank.' },
  { id: 'bulwark', name: 'Lumen Bulwark', branch: 'warden', icon: 'shield', maxRank: 3, requires: 'plate', row: 1, col: 1, desc: 'Aegis absorbs 20% more and recovers 8% faster per rank.' },
  { id: 'secondwind', name: 'Second Wind', branch: 'warden', icon: 'wind', maxRank: 1, requires: 'bulwark', branchPoints: 5, row: 2, col: 0.5, desc: 'Falling below 30% life heals 25% of your maximum. Once every 60 seconds.' },
];
export const BRANCHES = [
  { id: 'blade', name: 'Blade', desc: 'Attack, criticals and life steal' },
  { id: 'radiance', name: 'Radiance', desc: 'Abilities and energy' },
  { id: 'warden', name: 'Warden', desc: 'Life, armour and potions' },
];
const ABILITIES = [
  { id: 'wave', name: 'Lumen Wave', key: '1', icon: 'wave', cost: 24, cooldown: 6, unlockLevel: 1, mult: 0.7, desc: 'Hurl a crescent of light at the first enemy in its path.' },
  { id: 'nova', name: 'Radiant Nova', key: '2', icon: 'nova', cost: 35, cooldown: 11, unlockLevel: 2, mult: 2.6, desc: 'Burst with light, wounding all nearby enemies and throwing them back.' },
  { id: 'aegis', name: 'Aegis', key: '3', icon: 'shield', cost: 40, cooldown: 20, unlockLevel: 4, mult: 1, desc: 'Raise a shield of light that absorbs damage and restores some life.' },
  { id: 'arrow', name: 'Dawn Arrow', key: '4', icon: 'arrow', cost: 35, cooldown: 32, unlockLevel: 3, mult: 1.9, desc: 'Loose one great arrow of light that strikes hard from far away.' },
];
/** Gold upgrades of the three abilities, ranks 1 to 3. player.js reads abilities[id].rank. */
export const UPGRADES = {
  wave: ['Holds two charges, so you can throw a second wave right away. They refill one at a time.', 'A far wider wave that cuts straight through everyone in its path.', 'The wave turns around and cuts again on its way back.'],
  nova: ['A second, weaker burst follows the first.', 'Every burst reaches a third further.', 'A third burst follows the second.'],
  aegis: ['The shield bursts when it ends and wounds everything close by.', 'A 40% stronger shield that heals twice as much.', 'Whoever hits the shield is hurt in return.'],
  arrow: ['The arrow flies on through everyone it hits.', 'Looses three arrows at once. The outer two are weaker.', 'Every arrow explodes where it strikes.'],
};
const MAX_OFFERINGS = 25;
const UPGRADE_COST = [150, 500, 1200];
const SKINS = [
  { id: 'aurora', name: 'Aurora', color: '#3fe0d0', desc: 'The first light. Cold teal, steady as a star.' },
  { id: 'solar', name: 'Solar', color: '#ffb52e', desc: 'Molten gold, carried down from the noon sky.' },
  { id: 'void', name: 'Void', color: '#9a5cff', desc: 'Violet light from the dark between stars.' },
  { id: 'crimson', name: 'Crimson', color: '#ff3b4a', desc: 'A heart that burns red.', clear: 1 },
  { id: 'wild', name: 'Wildheart', color: '#7dff4a', desc: 'Antlers of living wood. Something still grows in there.', chest: 2 },
  { id: 'rime', name: 'Rimecrown', color: '#bff2ff', desc: 'A crown and shoulders of ice that never melts.', clear: 3 },
  { id: 'widow', name: 'Widow', color: '#ff2a50', desc: 'Six legs of red light on your back. They twitch when you sleep.', chest: 5 },
  { id: 'foxfire', name: 'Foxfire', color: '#4ab8ff', desc: 'Five burning tails, taken from one who had nine.', clear: 6 },
  { id: 'seraph', name: 'Seraph', color: '#fff0b8', desc: 'Wings of white and gold, and a halo that hums.', clear: 8 },
  { id: 'dragon', name: 'Dragonlord', color: '#ff6a14', desc: 'Horns and wings of a dragon that did not need them any more.', gold: 25000 },
  { id: 'blood', name: 'Bloodlord', color: '#ff0a28', desc: 'Red wings, a black crown and a red halo. Nobody asks how you paid for it.', gold: 60000 },
  { id: 'prism', name: 'Prism', color: '#ffffff', desc: 'Armour as black as the first night, six wings of loose crystal, and a sun that turns behind your back.', clear: LAST_LEVEL },
];

/* ------------------------------------------------------------------ items */
const BASES = {
  helm: ['Leather Hood', 'Iron Cap', 'Sallet', 'Barbute', 'Greathelm'],
  chest: ['Padded Jack', 'Ringmail', 'Brigandine', 'Half-Plate', 'Full Plate'],
  gloves: ['Hide Gloves', 'Studded Gloves', 'Chain Mitts', 'Gauntlets', 'Plated Gauntlets'],
  boots: ['Hide Boots', 'Marching Boots', 'Ringmail Boots', 'Greaves', 'Plated Greaves'],
  amulet: ['Bone Charm', 'Copper Pendant', 'Silver Talisman', 'Runed Amulet', 'Star Sapphire'],
};
/** Weapon kinds. dur, mult, range, angle, stagger and knock scale the swings in player.js, so every kind does about the same damage over time. */
export const WEAPONS = {
  sword: { name: 'Sword', note: 'Quick and even', dur: 1, mult: 1, range: 0, angle: 1, stagger: 1, knock: 1, bases: ['Shortsword', 'Broadsword', 'Falchion', 'Longsword', 'Greatblade'] },
  axe: { name: 'Axe', note: 'Wide, heavy cuts', dur: 1.16, mult: 1.22, range: 0.1, angle: 1.15, stagger: 1.4, knock: 1.2, bases: ['Hatchet', 'Hand Axe', 'War Axe', 'Bearded Axe', 'Twinblade Axe'] },
  spear: { name: 'Spear', note: 'Long reach, narrow thrusts', dur: 0.94, mult: 0.92, range: 1.4, angle: 0.5, stagger: 0.8, knock: 0.8, bases: ['Boar Spear', 'Winged Spear', 'Partisan', 'War Pike', 'Glaive'] },
  hammer: { name: 'Hammer', note: 'Slow, breaks guards and shakes the ground', dur: 1.38, mult: 1.5, range: 0.1, angle: 0.95, stagger: 2.2, knock: 1.7, bases: ['Mallet', 'Iron Maul', 'Warhammer', 'Great Maul', 'Earthbreaker'] },
};
export const ELEMENTS = {
  fire: { name: 'Fire', color: '#ff6a1e', note: 'Sets enemies on fire', pre: ['Flaming', 'Smouldering', 'Hellforged'] },
  ice: { name: 'Ice', color: '#7fd8ff', note: 'Slows enemies, finishers freeze them', pre: ['Frozen', 'Rimebound', 'Glacial'] },
  lightning: { name: 'Lightning', color: '#b9a2ff', note: 'Bolts leap to nearby enemies', pre: ['Crackling', 'Stormcalled', 'Thunderous'] },
};
const ELEMENT_CHANCE = [0, 0.3, 0.5, 0.8, 1, 1]; // by rarity
const QUALITY = ['Worn', 'Sturdy', 'Fine', 'Masterwork'];
// value(level) of one affix roll at strength 1
const AFFIX = {
  attack: { v: (l) => 1.5 + 0.45 * l, pre: ['Brutal', 'Wrathful', 'Cruel'], suf: ['of the Bear', 'of Ruin'] },
  armor: { v: (l) => 2 + 0.75 * l, pre: ['Stalwart', 'Ironbound', 'Unbroken'], suf: ['of the Bastion', 'of Stone'] },
  maxHp: { v: (l) => 7 + 1.7 * l, pre: ['Hale', 'Vital', 'Oaken'], suf: ['of the Ox', 'of Long Winters'] },
  critChance: { v: (l) => 0.018 + 0.0008 * l, pre: ['Keen', 'Hawk-eyed', 'Deadly'], suf: ['of the Falcon', 'of Precision'] },
  critDamage: { v: (l) => 0.07 + 0.004 * l, pre: ['Savage', 'Merciless', 'Vicious'], suf: ['of Slaughter', 'of the Reaver'] },
  maxEnergy: { v: (l) => 5 + 0.7 * l, pre: ['Luminous', 'Gleaming', 'Arcane'], suf: ['of the Star', 'of Clear Skies'] },
  energyRegen: { v: (l) => 0.5 + 0.05 * l, pre: ['Flowing', 'Attuned', 'Radiant'], suf: ['of the Spring', 'of Dawn'] },
  maxStamina: { v: (l) => 6 + 0.6 * l, pre: ['Tireless', 'Hardy', 'Dogged'], suf: ['of the Stag', 'of the March'] },
  staminaRegen: { v: (l) => 1 + 0.08 * l, pre: ['Restless', 'Limber', 'Swift-breathed'], suf: ['of Second Breath', 'of the Hunt'] },
  speed: { v: (l) => 0.022 + 0.0006 * l, pre: ['Fleet', 'Windborne', 'Swift'], suf: ['of the Wolf', 'of Haste'] },
  lifesteal: { v: (l) => 0.009 + 0.0003 * l, pre: ['Thirsting', 'Sanguine', 'Hungering'], suf: ['of the Leech', 'of Red Rain'] },
};
const SLOT_AFFIXES = {
  weapon: ['critChance', 'critDamage', 'lifesteal', 'maxEnergy', 'attack'],
  helm: ['maxHp', 'maxEnergy', 'energyRegen', 'critChance', 'armor'],
  chest: ['maxHp', 'armor', 'maxStamina', 'energyRegen', 'staminaRegen'],
  gloves: ['attack', 'critChance', 'critDamage', 'lifesteal', 'armor'],
  boots: ['speed', 'maxStamina', 'staminaRegen', 'maxHp', 'armor'],
  amulet: ['maxEnergy', 'energyRegen', 'critDamage', 'lifesteal', 'attack', 'maxHp', 'critChance'],
};
const MAIN = {
  weapon: (l) => ({ attack: 3.6 + 1.6 * l }),
  helm: (l) => ({ armor: 2.5 + 1.0 * l, maxHp: 3 + 0.8 * l }),
  chest: (l) => ({ armor: 4.5 + 1.7 * l, maxHp: 5 + 1.4 * l }),
  gloves: (l) => ({ armor: 1.8 + 0.8 * l, attack: 0.8 + 0.25 * l }),
  boots: (l) => ({ armor: 1.8 + 0.8 * l, speed: 0.015 + 0.0005 * l }),
  amulet: (l) => ({ maxEnergy: 6 + 0.7 * l, energyRegen: 0.4 + 0.04 * l }),
};
const UNIQUES = {
  weapon: [['Dawnbreaker', 'The first sword raised against the dark. It has never cast a shadow.', 'sword', 'fire'], ['Oathkeeper', 'Every king who swore on it is dead. The blade still remembers the words.', 'sword', 'lightning'], ['Winter\u2019s Last Word', 'It was drawn once, and the river has not moved since.', 'sword', 'ice'],
    ['Emberwake', 'Quenched in the blood of a mountain.', 'axe', 'fire'], ['Skysplitter', 'The storm followed it home.', 'axe', 'lightning'], ['Frostfang', 'The wound closes. The cold stays.', 'axe', 'ice'],
    ['The Long Icicle', 'It drips in summer, but it never gets shorter.', 'spear', 'ice'], ['Stormneedle', 'It threads the sky to the ground.', 'spear', 'lightning'], ['Sunlance', 'Thrown at noon. It came back at dusk, still warm.', 'spear', 'fire'],
    ['Anvil of Heaven', 'Every blow is answered from above.', 'hammer', 'lightning'], ['Cinderfall', 'They built the forge around it.', 'hammer', 'fire'], ['Avalanche', 'You hear it before you see it. Then you hear nothing.', 'hammer', 'ice']],
  helm: [['Crown of the Quiet King', 'He ruled for a hundred years and spoke once.'], ['Stormwatch Visor', 'Lightning looks away first.']],
  chest: [['Heart of the Glacier', 'Cold on the outside. Colder within.'], ['The Last Bastion', 'The wall fell. The one who wore this did not.']],
  gloves: [['Hands of the Forgemother', 'She shaped the peaks, then went looking for something harder.'], ['Starcatchers', 'Scorched at the fingertips.']],
  boots: [['Skywalkers', 'The mountain is only a suggestion.'], ['Pilgrim\u2019s Last Mile', 'Worn through twice, mended once.']],
  amulet: [['Tear of the Aurora', 'Hold it to your ear and the northern lights hum.'], ['Eye of the Ascent', 'It only ever looks up.']],
};
/** Which of `n` icons fits an item: plain gear by its base type, sets and named items by their name. */
export function itemLook(it, n) {
  const bases = it.slot === 'weapon' ? WEAPONS[it.kind]?.bases || [] : BASES[it.slot] || [], i = bases.findLastIndex((b) => it.name.includes(b));
  if (it.set) return n > 3 ? 3 + (Object.keys(SETS).indexOf(it.set) % 3) : 2;
  if (i >= 0) return n > 3 ? i : i >> 1;
  if (it.rarity === 'common') return 0;
  let h = 7; for (const c of it.name) h = (h * 31 + c.charCodeAt(0)) >>> 0; return n > 3 ? 3 + (h % (n - 3)) : 1 + (h % 2);
}
const FLAVOUR = {
  weapon: ['A plain edge, kept sharp by worried hands.', 'The fuller still holds a trace of old light.', 'Balanced for a taller warrior, but it will serve.', 'Notched along one side. It has won before.'],
  helm: ['Smells of rain and lamp oil.', 'The dent on the brow saved someone once.', 'Lined with wool from the low valleys.'],
  chest: ['Mended more than once, and well.', 'Heavy enough to remind you it is there.', 'A pilgrim\u2019s mark is scratched inside the collar.'],
  gloves: ['The grip is worn smooth.', 'Supple at the wrist, hard at the knuckle.', 'Stitched with waxed sinew.'],
  boots: ['Hobnails for ice, soft soles for stone.', 'They know the way up.', 'Dry inside, which is a small miracle.'],
  amulet: ['Warm to the touch, even in snow.', 'The cord is newer than the stone.', 'Something inside it is still turning.'],
};
const RARITY_POWER = [1, 1.12, 1.26, 1.42, 1.62, 1.95];
const RARITY_VALUE = [1, 1.8, 3.2, 6, 12, 36];
/** Red gear, the rarest there is. Every piece you wear also adds to all damage you deal. */
const MYTHIC = { weapon: ['Godsbane', 'Red Verdict', 'The Last Argument'], helm: ['Gaze of the Red Moon', 'Tyrant\u2019s Brow'], chest: ['Heart of the Slaughter', 'Bloodforged Aegis'], gloves: ['Hands That Took the Throne', 'Red Right Hands'], boots: ['March of Ruin', 'Where No Grass Grows'], amulet: ['A Drop of the First Blood', 'The Beating Stone'] };
export const RED_DAMAGE = 0.03;
const TIER = {
  common: { drop: 0.07, w: [30, 45, 21, 3.6, 0.4, 0] },
  elite: { drop: 0.25, w: [0, 50, 36, 12, 2, 0.06] },
  chest: { drop: 1, w: [0, 48, 36, 13, 3, 0.25] },
  boss: { drop: 1, w: [0, 0, 52, 36, 12, 1.5] },
};
const ROUND = { critChance: 1000, critDamage: 100, speed: 1000, lifesteal: 1000, energyRegen: 10, staminaRegen: 10 };
const roundStat = (k, v) => { const r = ROUND[k] || 1; return Math.max(1, Math.round(v * r)) / r; };

const storage = () => { try { return globalThis.localStorage || null; } catch { return null; } };

export function createRpg(G = {}, { random = Math.random } = {}) {
  const emit = (n, p) => G.events?.emit(n, p);
  const now = () => (Number.isFinite(G.time) ? G.time : 0);
  let nextId = 1, saveTimer = null, dirty = true, cachedStats = null;
  let tranceUntil = -1, tranceStacks = 0, windReady = -1;
  const pick = (a) => a[Math.min(a.length - 1, Math.floor(random() * a.length))];

  const rpg = {
    level: 1, xp: 0, gold: 0, points: 0, skillPoints: 0, potions: 3,
    attrs: null, equipment: null, inventory: [], skin: 'aurora', progress: null,
    maxLevel: MAX_LEVEL, maxInventory: MAX_INVENTORY,
    /** true once a run was started or loaded in this page */
    active: false,
    skills: SKILLS.map((s) => ({ ...s, rank: 0 })), ranks: { wave: 0, nova: 0, aegis: 0, arrow: 0 }, stock: [], boost: 1, offerings: 0,
    skins: SKINS.map((s) => { const lock = s.clear !== undefined ? (s.clear === LAST_LEVEL ? 'Finish the game to unlock' : `Clear level ${s.clear + 1} to unlock`) : s.chest !== undefined ? `Hidden in a chest, from level ${s.chest + 1} on` : s.gold ? `Sold in the merchant\u2019s vault for ${s.gold.toLocaleString('en')} gold` : null; return { ...s, lock, unlocked: !lock }; }),
    abilities: Object.fromEntries(ABILITIES.map((a) => [a.id, { ...a, unlocked: a.unlockLevel <= 1 }])),

    get xpNext() { return xpForLevel(rpg.level); },
    get maxPotions() { return 5 + rpg.skillRank('alchemist'); },
    get potionHeal() { return 0.4 * (1 + 0.2 * rpg.skillRank('alchemist')); },
    get stats() { if (dirty) derive(); return cachedStats; },
    /** damage reduction shown on the character sheet, versus an attacker of your own level */
    get reduction() { return reduction(rpg.stats.armor, rpg.level); },

    skillRank(id) { return skillById[id]?.rank || 0; },
    canLearn(id) {
      const s = skillById[id];
      if (!s) return { ok: false, why: 'Unknown skill' };
      if (s.rank >= s.maxRank) return { ok: false, why: 'Mastered' };
      if (s.requires && !skillById[s.requires].rank) return { ok: false, why: `Requires ${skillById[s.requires].name}` };
      if (s.branchPoints && rpg.branchPoints(s.branch) < s.branchPoints) return { ok: false, why: `Requires ${s.branchPoints} points in ${BRANCHES.find((b) => b.id === s.branch).name}` };
      if (rpg.skillPoints < 1) return { ok: false, why: 'No skill points' };
      return { ok: true, why: '' };
    },
    branchPoints(branch) { let n = 0; for (const s of rpg.skills) if (s.branch === branch) n += s.rank; return n; },
    learn(id) {
      if (!rpg.canLearn(id).ok) return false;
      skillById[id].rank++; rpg.skillPoints--;
      changed(); return true;
    },
    /** Gold for the next rank of an ability, 0 when it is complete. */
    upgradeCost(id) { return UPGRADE_COST[rpg.ranks[id]] || 0; },
    upgradeAbility(id) {
      const cost = rpg.upgradeCost(id); if (!cost || !rpg.abilities[id]?.unlocked || rpg.gold < cost) return false;
      rpg.gold -= cost; rpg.ranks[id]++; changed(); return true;
    },
    respecCost() { return 40 + 20 * rpg.level; },
    /** Refund every skill and attribute point for gold. */
    respec() {
      const spent = rpg.skills.reduce((n, s) => n + s.rank, 0) + ATTRS.reduce((n, a) => n + rpg.attrs[a] - 5, 0);
      if (!spent || rpg.gold < rpg.respecCost()) return false;
      rpg.gold -= rpg.respecCost();
      for (const s of rpg.skills) s.rank = 0;
      rpg.attrs = { might: 5, vitality: 5, spirit: 5, agility: 5 };
      rpg.points = 3 * (rpg.level - 1); rpg.skillPoints = rpg.level - 1;
      rpg.potions = Math.min(rpg.potions, rpg.maxPotions);
      changed(); return true;
    },
    spendPoint(attr) {
      if (!ATTRS.includes(attr) || rpg.points < 1) return false;
      rpg.points--; rpg.attrs[attr]++; changed(); return true;
    },

    addXp(n) {
      n = Math.round(num(n, 0, 1e6, 0));
      if (!n || rpg.level >= MAX_LEVEL) return 0;
      rpg.xp += n; emit('xp', { amount: n });
      let ups = 0;
      while (rpg.level < MAX_LEVEL && rpg.xp >= rpg.xpNext) {
        rpg.xp -= rpg.xpNext; rpg.level++; rpg.points += 3; rpg.skillPoints++; ups++;
        dirty = true; refreshAbilities();
        emit('levelup', { level: rpg.level });
      }
      if (rpg.level >= MAX_LEVEL) rpg.xp = 0;
      if (ups) changed(); else queueSave();
      return ups;
    },
    addGold(n) { n = Math.round(num(n, 0, 1e6, 0)); if (!n) return; rpg.gold = Math.min(9999999, rpg.gold + n); emit('gold', { amount: n }); queueSave(); },

    /** Returns true when it went into the pack; a full pack salvages the item for gold and returns false. */
    addItem(item, quiet = false) {
      const it = cleanItem(item);
      if (!it) return false;
      if (rpg.inventory.some((x) => x.id === it.id) || SLOTS.some((s) => rpg.equipment[s]?.id === it.id)) it.id = newId();
      if (rpg.inventory.length >= MAX_INVENTORY) {
        emit('toast', { text: `Pack full. ${it.name} salvaged for ${it.value} gold.`, kind: 'warn' });
        rpg.addGold(it.value); return false;
      }
      it.fresh = true;
      rpg.inventory.push(it); if (!quiet) emit('loot', { item: it }); emit('inventory:change', {}); queueSave();
      return true;
    },
    equip(item) {
      const i = rpg.inventory.findIndex((x) => x.id === item?.id);
      if (i < 0) return false;
      const it = rpg.inventory[i], old = rpg.equipment[it.slot];
      it.fresh = false;
      if (old) rpg.inventory[i] = old; else rpg.inventory.splice(i, 1);
      rpg.equipment[it.slot] = it;
      dirty = true; emit('equip', { item: it, slot: it.slot }); changed(); return true;
    },
    unequip(slot) {
      const it = rpg.equipment[slot];
      if (!it || rpg.inventory.length >= MAX_INVENTORY) return false;
      rpg.equipment[slot] = null; rpg.inventory.push(it);
      dirty = true; emit('equip', { item: null, slot }); changed(); return true;
    },
    sell(item) {
      const i = rpg.inventory.findIndex((x) => x.id === item?.id);
      if (i < 0) return 0;
      const [it] = rpg.inventory.splice(i, 1);
      rpg.addGold(it.value); changed(); return it.value;
    },
    /** What changes, item stat by item stat, if `item` replaces what is worn in its slot. */
    compare(item) {
      const cur = rpg.equipment[item.slot]?.stats || {}, out = [];
      for (const k of STAT_KEYS) { const d = (item.stats[k] || 0) - (cur[k] || 0); if (Math.abs(d) > 1e-6) out.push({ stat: k, delta: d }); }
      return out;
    },
    temperCost(item) { return (item.plus || 0) >= MAX_TEMPER ? 0 : Math.round((14 + 6 * item.level) * (1 + 0.6 * (item.plus || 0)) * (1 + 0.2 * RARITIES.indexOf(item.rarity)) * ((item.plus || 0) >= 5 ? 6 * (item.plus - 3) : 1)); },
    /** Improve an owned item for gold: about 8 % a step up to +5, then 4 % a step at a far higher price. */
    temper(item) {
      const it = rpg.inventory.find((x) => x.id === item?.id) || SLOTS.map((s) => rpg.equipment[s]).find((x) => x && x.id === item?.id);
      if (!it || it.plus >= MAX_TEMPER || rpg.gold < rpg.temperCost(it)) return false;
      rpg.gold -= rpg.temperCost(it); it.plus++;
      for (const k in it.stats) { const r = ROUND[k] || 1, v = it.stats[k]; it.stats[k] = Math.max(roundStat(k, v * (it.plus > 5 ? 1.04 : 1.08)), it.plus > 5 ? v : Math.round(v * r + 1) / r); }
      it.value = Math.round(it.value * 1.12) + 2;
      changed(); return true;
    },

    rollLoot({ level = rpg.level, tier = 'common', slot, rarity, force = false, kind, element } = {}) {
      const t = TIER[tier] || TIER.common;
      if (!force && random() > t.drop) return null;
      level = int(level, 1, MAX_LEVEL, 1);
      let r = RARITIES.indexOf(rarity);
      if (r < 0) {
        const w = t.w.map((x, i) => (i >= 3 ? x * (1 + level * 0.06) : x));
        let roll = random() * w.reduce((a, b) => a + b, 0);
        for (r = 0; r < w.length - 1; r++) { roll -= w[r]; if (roll < 0) break; }
        if (!w[r]) r = w.findIndex((x) => x > 0);
      }
      if (r > 2 && r < 5 && !slot && !kind && !element && random() < 0.4) return rpg.rollSet({ level, r });
      if (!SLOTS.includes(slot)) {
        // lean towards slots that are empty or have fallen behind, so drops stay useful
        const w = SLOTS.map((s) => { const e = rpg.equipment[s]; return !e ? 2.6 : e.level + 2 < level ? 1.7 : 1; });
        let roll = random() * w.reduce((a, b) => a + b, 0), i = 0;
        for (; i < 5; i++) { roll -= w[i]; if (roll < 0) break; }
        slot = SLOTS[i];
      }
      return makeItem(slot, r, level, kind, element);
    },

    /** A piece of a set, a slot you still miss when there is one. Without a boss it leans towards the set you own most of. */
    rollSet({ level = rpg.level, boss, r = random() < 0.15 ? 4 : 3 } = {}) {
      const ids = Object.keys(SETS), owned = [...rpg.inventory, ...Object.values(rpg.equipment)].filter((x) => x?.set), most = ids.map((id) => [id, owned.filter((x) => x.set === id).length]).sort((a, b) => b[1] - a[1])[0];
      const id = ids.find((k) => SETS[k].boss === boss) || (most[1] && random() < 0.7 ? most[0] : ids[int(G.levelIndex, 0, LAST_LEVEL, 0) % ids.length]);
      const missing = SLOTS.filter((s) => !owned.some((x) => x.set === id && x.slot === s));
      return makeItem(pick(missing.length ? missing : SLOTS), r, int(level, 1, MAX_LEVEL, 1), SETS[id].kind, SETS[id].element, id);
    },
    setCount(id) { return SLOTS.filter((s) => rpg.equipment[s]?.set === id).length; },
    /** The set worn in full, or null. */
    get setPower() { const id = rpg.equipment.weapon?.set; return id && rpg.setCount(id) === 6 ? id : null; },

    addPotion(n = 1) { if (rpg.potions >= rpg.maxPotions) return false; rpg.potions = Math.min(rpg.maxPotions, rpg.potions + n); emit('inventory:change', {}); queueSave(); return true; },
    usePotion() { if (rpg.potions < 1) return 0; rpg.potions--; queueSave(); return rpg.potionHeal; },
    potionCost() { return 20 + 6 * rpg.level; },
    buyPotion() {
      if (rpg.gold < rpg.potionCost() || rpg.potions >= rpg.maxPotions) return false;
      rpg.gold -= rpg.potionCost(); rpg.potions++; changed(); return true;
    },

    /** New goods for the merchant: one weapon of every kind, at least two of them elemental, a piece of armour and a piece of a set. */
    restock() {
      const kinds = Object.keys(WEAPONS), els = Object.keys(ELEMENTS), first = Math.floor(random() * 4), level = Math.min(MAX_LEVEL, rpg.level + 1);
      rpg.stock = kinds.map((kind, i) => rpg.rollLoot({ level, tier: 'chest', slot: 'weapon', force: true, kind, element: (i + first) % 2 ? undefined : pick(els), rarity: i === first ? 'epic' : undefined }));
      rpg.stock.push(rpg.rollLoot({ level, tier: 'chest', slot: SLOTS[1 + Math.floor(random() * 5)], force: true }), rpg.rollSet({ level, r: 3 }));
    },
    price(item) { return item.value * 4; },
    /** Buy one of the merchant's goods. False when it is gone, too expensive or the pack is full. */
    buy(id) {
      const i = rpg.stock.findIndex((x) => x.id === id), it = rpg.stock[i];
      if (!it || rpg.gold < rpg.price(it) || rpg.inventory.length >= MAX_INVENTORY) return false;
      rpg.gold -= rpg.price(it); rpg.stock.splice(i, 1); rpg.addItem(it); changed(); return true;
    },

    /* the wandering merchant; the shop screen shows these same odds */
    boxCost() { return 40 + 15 * rpg.level; },
    /** Mystery box: returns { kind: 'empty'|'gold'|'potion'|'item', gold, item } or null when it cannot be paid. */
    openBox() {
      const cost = rpg.boxCost(); if (rpg.gold < cost) return null;
      rpg.gold -= cost; let roll = random(), out = { kind: 'empty' };
      const hit = BOX.find(([, p]) => (roll -= p) < 0)?.[0] || 'empty';
      if (hit === 'gold') { out = { kind: 'gold', gold: Math.round(cost * (0.8 + 1.4 * random())) }; rpg.gold += out.gold; }
      else if (hit === 'potion' && rpg.addPotion(2)) out = { kind: 'potion' };
      else if (hit !== 'empty') { const item = rpg.rollLoot({ level: Math.min(MAX_LEVEL, rpg.level + 1), rarity: hit === 'potion' ? 'uncommon' : hit, force: true }); out = { kind: 'item', item }; rpg.addItem(item, true); } // quiet: the screen shows the result first
      changed(); return out;
    },
    /** Double or nothing. Returns how many times the stake came back (0, 2 or 5), or -1 when it cannot be paid. */
    wager(stake) {
      stake = Math.floor(num(stake, 0, 9999999, 0)); if (stake < 1 || rpg.gold < stake) return -1;
      rpg.gold -= stake; const r = random(), mult = r < WAGER.jackpot ? 5 : r < WAGER.jackpot + WAGER.double ? 2 : 0;
      rpg.gold = Math.min(9999999, rpg.gold + stake * mult); changed(); return mult;
    },

    /* the vault: what a fortune is good for */
    forgeCost() { return 6000 + 300 * rpg.level; },
    /** A red piece for a slot that has none yet. Null when it cannot be paid or carried. */
    forge() {
      if (rpg.gold < rpg.forgeCost() || rpg.inventory.length >= MAX_INVENTORY) return null;
      const own = [...rpg.inventory, ...Object.values(rpg.equipment)].filter((x) => x?.rarity === 'mythic').map((x) => x.slot), free = SLOTS.filter((s) => !own.includes(s)); rpg.gold -= rpg.forgeCost();
      const it = makeItem(pick(free.length ? free : SLOTS), 5, Math.min(MAX_LEVEL, rpg.level + 1)); rpg.addItem(it, true); changed(); return it;
    },
    offeringCost() { return rpg.offerings >= MAX_OFFERINGS ? 0 : Math.round(2500 * 1.18 ** rpg.offerings / 50) * 50; },
    /** Gold burned for good: +1% attack and life each time, kept forever. */
    offer() { const c = rpg.offeringCost(); if (!c || rpg.gold < c) return false; rpg.gold -= c; rpg.offerings++; changed(); return true; },
    buySkin(id) { const s = rpg.skins.find((x) => x.id === id); if (!s?.gold || s.unlocked || rpg.gold < s.gold) return false; rpg.gold -= s.gold; rpg.unlockSkin(id); rpg.setSkin(id); changed(); return true; },
    /** A chest may hide a skin. Returns it, or null. */
    chestSkin(chance) { const s = rpg.skins.find((x) => !x.unlocked && x.chest <= (G.levelIndex || 0)); return s && random() < chance && rpg.unlockSkin(s.id) ? s : null; },
    get reds() { return SLOTS.filter((s) => rpg.equipment[s]?.rarity === 'mythic').length; },

    playerDamage(mult = 1) {
      const s = rpg.stats, crit = random() < s.critChance;
      let a = s.attack * num(mult, 0, 100, 1) * (0.93 + 0.14 * random());
      if (rpg.buffStacks() > 0) a *= 1 + 0.08 * tranceStacks;
      if (crit) a *= s.critDamage; a *= rpg.boost * (1 + RED_DAMAGE * rpg.reds);
      return { amount: Math.max(1, Math.round(a)), crit };
    },
    /** live Battle Trance stacks */
    buffStacks() { const left = tranceUntil - now(); return tranceStacks && left > 0 && left <= 8.01 ? tranceStacks : 0; },
    mitigate(raw, attackerLevel = rpg.level) {
      return Math.max(1, Math.round(num(raw, 0, 1e6, 0) * (1 - reduction(rpg.stats.armor, num(attackerLevel, 1, 99, 1)))));
    },
    enemyMitigate(amount, armor = 0) {
      return Math.max(1, Math.round(amount * (1 - Math.min(0.6, armor / (armor + 40 + 16 * rpg.level)))));
    },
    enemyStats(type, level = 1) {
      const b = ENEMIES[type] || ENEMIES.goblin; level = int(level, 1, 40, 1);
      const over = rpg.level - level - 3; // farming far below your level pays less
      const xpScale = over > 0 ? Math.max(0.15, 1 - 0.14 * over) : 1;
      return {
        maxHp: Math.round(b.hp * hpGrowth(level)), damage: Math.round(b.dmg * damageGrowth(level)),
        armor: Math.round(b.armor * (1 + 0.3 * (level - 1))),
        xp: Math.max(1, Math.round(b.xp * xpGrowth(level) * xpScale)), gold: Math.round(b.gold * (1 + 0.14 * (level - 1))),
      };
    },

    setSkin(id) {
      const s = rpg.skins.find((x) => x.id === id);
      if (!s || !s.unlocked) return false;
      rpg.skin = id; emit('skin', { id }); queueSave(); return true;
    },
    unlockSkin(id) {
      const s = rpg.skins.find((x) => x.id === id);
      if (!s || s.unlocked) return false;
      s.unlocked = true; emit('toast', { text: `New skin unlocked: ${s.name}`, kind: 'epic' }); return true;
    },
    /** Idempotent. Called automatically on 'boss:death' with G.levelIndex. */
    completeLevel(index) {
      index = int(index, 0, LAST_LEVEL, 0);
      if (!rpg.progress.cleared.includes(index)) rpg.progress.cleared.push(index);
      rpg.progress.unlockedLevel = Math.max(rpg.progress.unlockedLevel, Math.min(LAST_LEVEL, index + 1));
      for (const s of rpg.skins) if (s.clear <= index) rpg.unlockSkin(s.id);
      rpg.save();
    },

    save() {
      clearTimeout(saveTimer); saveTimer = null; rpg.active = true;
      try {
        const st = storage(); if (!st) return false;
        st.setItem(SAVE_KEY, JSON.stringify({
          v: 1, level: rpg.level, xp: rpg.xp, gold: rpg.gold, points: rpg.points, skillPoints: rpg.skillPoints, potions: rpg.potions,
          attrs: rpg.attrs, equipment: rpg.equipment, inventory: rpg.inventory,
          skills: Object.fromEntries(rpg.skills.filter((s) => s.rank).map((s) => [s.id, s.rank])),
          ranks: rpg.ranks, skin: rpg.skin, skins: rpg.skins.filter((s) => s.unlocked).map((s) => s.id), progress: rpg.progress, offerings: rpg.offerings,
        }));
        return true;
      } catch { return false; }
    },
    load() {
      const d = readSave(); if (!d) return false;
      clearTimeout(saveTimer); saveTimer = null;
      apply(d); rpg.active = true;
      emit('skin', { id: rpg.skin }); emit('inventory:change', {});
      return true;
    },
    hasSave() { return !!readSave(); },
    /** Summary for the title screen without touching the live run. */
    savePreview() { const d = readSave(); return d && { level: d.level, gold: d.gold, skin: d.skin, progress: d.progress }; },
    /** Fresh character. Unlocked skins are kept: they are a reward for the player, not the run. */
    reset() {
      clearTimeout(saveTimer); saveTimer = null;
      const kept = new Set([...rpg.skins.filter((s) => s.unlocked).map((s) => s.id), ...(readSave()?.skins || [])]);
      const skin = rpg.active || !readSave() ? rpg.skin : readSave().skin;
      apply(fresh(kept, skin));
      try { storage()?.removeItem(SAVE_KEY); } catch { /* private mode */ }
      emit('skin', { id: rpg.skin }); emit('inventory:change', {});
    },
  };
  const skillById = Object.fromEntries(rpg.skills.map((s) => [s.id, s]));

  function reduction(armor, attackerLevel) { return Math.min(0.7, armor / (armor + 62 + 15 * attackerLevel)); }
  function newId() { return 'i' + nextId++; }

  function derive() {
    const a = rpg.attrs, L = rpg.level - 1, g = {}, k = (id) => skillById[id].rank;
    for (const s of STAT_KEYS) g[s] = 0;
    for (const s of SLOTS) { const it = rpg.equipment[s]; if (it) for (const q in it.stats) g[q] += it.stats[q]; }
    const m = { attack: 1, armor: 1, maxHp: 1, maxEnergy: 1, spellPower: 1 }; // set bonuses: percentages of the whole, or added to chances
    for (const id in SETS) { const n = rpg.setCount(id); for (const t of SETS[id].tiers) if (t.stat && n >= t.n) { if (t.stat in m) m[t.stat] += t.v; else g[t.stat] += t.v; } }
    cachedStats = {
      maxHp: Math.round((56.5 + 7 * L + 7.5 * a.vitality + g.maxHp) * (1 + 0.08 * k('vigor')) * m.maxHp * (1 + 0.01 * rpg.offerings)),
      maxEnergy: Math.round((80 + 1.5 * L + 4 * a.spirit + g.maxEnergy) * (1 + 0.1 * k('conduit')) * m.maxEnergy),
      maxStamina: Math.round(88 + L + 2.4 * a.agility + g.maxStamina),
      attack: Math.round((5.5 + 0.8 * L + 0.9 * a.might + g.attack) * (1 + 0.07 * k('edge')) * m.attack * (1 + 0.01 * rpg.offerings) * 10) / 10,
      armor: Math.round((L + 0.5 * a.vitality + g.armor) * (1 + 0.12 * k('plate')) * m.armor),
      critChance: Math.min(0.6, 0.02 + 0.006 * a.agility + g.critChance + 0.04 * k('precision')),
      critDamage: 1.6 + g.critDamage + 0.2 * k('savage'),
      speed: Math.min(1.35, 1 + 0.004 * (a.agility - 5) + g.speed),
      lifesteal: Math.min(0.15, g.lifesteal + 0.02 * k('bloodlight')),
      energyRegen: Math.round((3 + 0.2 * a.spirit + g.energyRegen) * (1 + 0.15 * k('conduit')) * 100) / 100,
      staminaRegen: Math.round((21 + 0.5 * a.agility + g.staminaRegen) * 100) / 100,
      spellPower: (1 + 0.02 * (a.spirit - 5)) * m.spellPower,
    };
    dirty = false; refreshAbilities();
  }
  function refreshAbilities() {
    if (dirty) { derive(); return; }
    const k = (id) => skillById[id].rank, over = k('overflow'), sp = cachedStats.spellPower;
    for (const b of ABILITIES) {
      const a = rpg.abilities[b.id];
      let mult = b.mult * sp, cd = b.cooldown, cost = b.cost;
      if (b.id === 'wave' || b.id === 'arrow') mult *= 1 + 0.2 * k('wavemastery');
      if (b.id === 'nova') { mult *= 1 + 0.2 * k('starburst'); cd *= 1 - 0.08 * k('starburst'); }
      if (b.id === 'aegis') { mult *= 1 + 0.2 * k('bulwark'); cd *= 1 - 0.08 * k('bulwark'); }
      if (over) { cost *= 0.75; cd *= 0.85; }
      if (rpg.setPower === 'void') { cost *= 0.7; cd *= 0.75; }
      a.mult = Math.round(mult * 100) / 100; a.cooldown = Math.round(cd * 10) / 10; a.cost = Math.round(cost);
      a.unlocked = rpg.level >= b.unlockLevel; a.rank = rpg.ranks[b.id];
      if (b.id === 'aegis') { a.shield = Math.round(cachedStats.maxHp * 0.35 * a.mult * (a.rank > 1 ? 1.4 : 1)); a.heal = a.rank > 1 ? 0.24 : 0.12; }
    }
  }
  function changed() { dirty = true; derive(); emit('inventory:change', {}); queueSave(); }
  function queueSave() {
    rpg.active = true;
    if (saveTimer) return;
    saveTimer = setTimeout(() => rpg.save(), 400);
    saveTimer?.unref?.();
  }

  function makeItem(slot, r, level, kind, element, set) {
    const lvl = clamp(level + (random() < 0.3 ? 1 : 0) - (random() < 0.25 ? 1 : 0), 1, MAX_LEVEL);
    const pow = RARITY_POWER[r], stats = {}, used = [];
    const main = MAIN[slot](lvl);
    for (const k in main) stats[k] = main[k] * pow * (0.92 + 0.16 * random());
    const pool = SLOT_AFFIXES[slot].slice();
    for (let i = 0; i < r && pool.length; i++) {
      const k = pool.splice(Math.floor(random() * pool.length), 1)[0];
      stats[k] = (stats[k] || 0) + AFFIX[k].v(lvl) * (0.85 + 0.12 * r) * (0.85 + 0.3 * random()); used.push(k);
    }
    for (const k in stats) stats[k] = roundStat(k, stats[k]);
    const weapon = slot === 'weapon', unique = r === 5 ? [pick(MYTHIC[slot]), 'Red all the way through. It is warm, and it is not finished.', kind || pick(Object.keys(WEAPONS)), element || pick(Object.keys(ELEMENTS))] : r === 4 && !set && pick(weapon ? UNIQUES.weapon.filter((u) => (!kind || u[2] === kind) && (!element || u[3] === element)) : UNIQUES[slot]);
    if (weapon) { kind = unique ? unique[2] : kind || (random() < 0.4 ? 'sword' : pick(['axe', 'spear', 'hammer'])); element = set ? element : unique ? unique[3] : element || (random() < ELEMENT_CHANCE[r] ? pick(Object.keys(ELEMENTS)) : null); }
    const base = (weapon ? WEAPONS[kind].bases : BASES[slot])[clamp(Math.floor((lvl - 1) / 3.2) + (random() < 0.3 ? 1 : 0), 0, 4)];
    let name, desc = pick(FLAVOUR[slot]);
    if (unique) [name, desc] = unique;
    else if (set) { name = `${SETS[set].name} ${weapon ? WEAPONS[kind].name : PIECES[slot]}`; desc = SETS[set].desc; }
    else if (element) name = `${pick(ELEMENTS[element].pre)} ${base}${r > 1 ? ` ${pick(AFFIX[used[0]].suf)}` : ''}`;
    else if (r === 0) name = `${QUALITY[clamp(Math.floor(lvl / 4), 0, 3)]} ${base}`;
    else if (r === 1) name = random() < 0.5 ? `${pick(AFFIX[used[0]].pre)} ${base}` : `${base} ${pick(AFFIX[used[0]].suf)}`;
    else name = `${pick(AFFIX[used[0]].pre)} ${base} ${pick(AFFIX[used[1]].suf)}`;
    return {
      id: newId(), name, slot, rarity: RARITIES[r], level: lvl, stats, plus: 0, desc, fresh: false,
      visualTier: clamp(Math.max(r, Math.floor((lvl - 1) / 4)), 0, 4), value: Math.round((5 + 2.2 * lvl) * RARITY_VALUE[r] * (element ? 1.3 : 1)), ...(set && { set }),
      ...(weapon && { kind, element }),
    };
  }

  /** Untrusted (save file) -> item | null */
  function cleanItem(x) {
    if (!x || typeof x !== 'object' || !SLOTS.includes(x.slot) || !RARITIES.includes(x.rarity)) return null;
    const stats = {};
    if (x.stats && typeof x.stats === 'object') for (const k of STAT_KEYS) { const v = num(x.stats[k], 0, STAT_INFO[k].pct ? 2 : 999, 0); if (v > 0) stats[k] = v; }
    if (!Object.keys(stats).length) return null;
    const id = typeof x.id === 'string' && /^i\d{1,9}$/.test(x.id) ? x.id : newId();
    nextId = Math.max(nextId, +id.slice(1) + 1);
    return {
      id, slot: x.slot, rarity: x.rarity, stats, name: String(x.name || 'Unknown relic').slice(0, 60), desc: String(x.desc || '').slice(0, 200),
      level: int(x.level, 1, MAX_LEVEL, 1), plus: int(x.plus, 0, MAX_TEMPER, 0), visualTier: int(x.visualTier, 0, 4, 0), value: int(x.value, 0, 99999, 1), fresh: !!x.fresh, ...(typeof x.set === 'string' && Object.hasOwn(SETS, x.set) && { set: x.set }),
      ...(x.slot === 'weapon' && { kind: Object.hasOwn(WEAPONS, x.kind) ? x.kind : 'sword', element: Object.hasOwn(ELEMENTS, x.element) ? x.element : null }),
    };
  }
  function starter(slot, name, stats, desc) { return { id: newId(), name, slot, rarity: 'common', level: 1, stats, plus: 0, visualTier: 0, desc, value: 3, fresh: false, ...(slot === 'weapon' && { kind: 'sword', element: null }) }; }
  function fresh(skins = new Set(), skin = 'aurora') {
    return {
      level: 1, xp: 0, gold: 0, points: 0, skillPoints: 0, potions: 3, attrs: { might: 5, vitality: 5, spirit: 5, agility: 5 },
      equipment: {
        weapon: starter('weapon', 'Pilgrim\u2019s Sword', { attack: 5 }, 'Given at the foot of the mountain. Few are returned.'), helm: null,
        chest: starter('chest', 'Traveller\u2019s Jerkin', { armor: 5, maxHp: 6 }, 'Good wool under old leather.'), gloves: null, boots: null, amulet: null,
      },
      inventory: [], skills: {}, ranks: { wave: 0, nova: 0, aegis: 0, arrow: 0 }, skin, skins: [...skins], offerings: 0, progress: { unlockedLevel: 0, cleared: [] },
    };
  }

  /** Parse and sanitise the save. Anything unusable is dropped piece by piece, never thrown. */
  function readSave() {
    let raw; try { raw = storage()?.getItem(SAVE_KEY); } catch { return null; }
    if (!raw) return null;
    let d; try { d = JSON.parse(raw); } catch { return null; }
    if (!d || typeof d !== 'object' || Array.isArray(d) || typeof d.level !== 'number') return null;
    const level = int(d.level, 1, MAX_LEVEL, 1), out = fresh();
    out.level = level; out.xp = level >= MAX_LEVEL ? 0 : int(d.xp, 0, xpForLevel(level) - 1, 0); out.gold = int(d.gold, 0, 9999999, 0);
    const cap = 3 * (level - 1);
    let spent = 0;
    for (const a of ATTRS) { const v = Math.min(int(d.attrs?.[a], 5, 5 + cap, 5), 5 + cap - spent); out.attrs[a] = v; spent += v - 5; }
    out.points = cap - spent;
    let sp = level - 1;
    // walk the tree in order so requirements and the point budget always hold
    for (const s of SKILLS) {
      if (s.requires && !out.skills[s.requires]) continue;
      if (s.branchPoints && SKILLS.reduce((n, q) => n + (q.branch === s.branch ? out.skills[q.id] || 0 : 0), 0) < s.branchPoints) continue;
      const r = Math.min(int(d.skills?.[s.id], 0, s.maxRank, 0), sp);
      if (r) { out.skills[s.id] = r; sp -= r; }
    }
    out.skillPoints = sp; for (const k in out.ranks) out.ranks[k] = int(d.ranks?.[k], 0, UPGRADE_COST.length, 0);
    out.potions = int(d.potions, 0, 5 + (out.skills.alchemist || 0), 3);
    const seen = new Set(), item = (x) => { const it = cleanItem(x); if (it && seen.has(it.id)) it.id = newId(); if (it) seen.add(it.id); return it; };
    if (d.equipment && typeof d.equipment === 'object') for (const s of SLOTS) { const it = item(d.equipment[s]); out.equipment[s] = it && it.slot === s ? it : null; }
    out.inventory = Array.isArray(d.inventory) ? d.inventory.slice(0, MAX_INVENTORY).map(item).filter(Boolean) : [];
    const cleared = Array.isArray(d.progress?.cleared) ? [...new Set(d.progress.cleared)].filter((i) => Number.isInteger(i) && i >= 0 && i <= LAST_LEVEL) : [];
    out.progress = { unlockedLevel: Math.max(int(d.progress?.unlockedLevel, 0, LAST_LEVEL, 0), ...cleared.map((i) => Math.min(LAST_LEVEL, i + 1)), 0), cleared };
    out.skins = Array.isArray(d.skins) ? d.skins.filter((i) => SKINS.some((s) => s.id === i)) : [];
    for (const s of SKINS) if (cleared.some((i) => s.clear <= i)) out.skins.push(s.id);
    out.offerings = int(d.offerings, 0, MAX_OFFERINGS, 0);
    const sk = SKINS.find((s) => s.id === d.skin);
    out.skin = sk && (rpg.skins.some((s) => s.id === sk.id && !s.lock) || out.skins.includes(sk.id)) ? sk.id : 'aurora';
    return out;
  }
  function apply(d) {
    for (const k of ['level', 'xp', 'gold', 'points', 'skillPoints', 'potions', 'attrs', 'equipment', 'inventory', 'ranks', 'skin', 'progress', 'offerings']) rpg[k] = d[k];
    for (const s of rpg.skills) s.rank = d.skills[s.id] || 0;
    for (const s of rpg.skins) s.unlocked = !s.lock || d.skins.includes(s.id);
    tranceStacks = 0; tranceUntil = windReady = -1;
    dirty = true; derive();
  }

  /* skill procs that need the world */
  G.events?.on('enemy:death', () => {
    if (rpg.skillRank('trance')) { tranceStacks = Math.min(3, rpg.buffStacks() + 1); tranceUntil = now() + 8; }
    const s = rpg.skillRank('siphon'), p = G.player;
    if (s && p?.alive) p.energy = Math.min(rpg.stats.maxEnergy, (p.energy || 0) + 8 * s);
  });
  G.events?.on('player:hit', () => {
    if (!rpg.skillRank('secondwind')) return;
    queueMicrotask(() => { // after takeDamage has finished applying the hit
      const p = G.player, t = now();
      if (!p?.alive || p.hp <= 0 || p.hp >= rpg.stats.maxHp * 0.3) return;
      if (t < windReady && windReady - t <= 60) return;
      windReady = t + 60; p.heal?.(Math.round(rpg.stats.maxHp * 0.25)); emit('toast', { text: 'Second Wind', kind: 'good' });
    });
  });
  G.events?.on('boss:death', () => { if (Number.isInteger(G.levelIndex)) rpg.completeLevel(G.levelIndex); });
  try { globalThis.addEventListener?.('pagehide', () => { if (saveTimer) rpg.save(); }); } catch { /* not a browser */ }

  apply(fresh());
  return rpg;
}
