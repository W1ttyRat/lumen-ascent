import css from './ui.css';
import { STAT_INFO, SLOTS, RARITIES, BRANCHES, MAX_LEVEL, MAX_TEMPER, BOX, WAGER, RED_DAMAGE, WEAPONS, ELEMENTS, UPGRADES } from './rpg.js';
import { SETS } from './sets.js';
import { gearIcon } from './icons.js';
import { clamp, rng } from './util.js';

/*
 * DOM overlay in #ui. Panels are built from strings (every dynamic text goes through esc()), the HUD is built once and
 * only touched when a displayed value changes.
 * Keys: while any screen except the HUD is open this module handles the keyboard itself (capture phase, propagation
 * stopped), so Esc / I / K never reach the game input as well. Leaving a screen is announced with ui:* events only.
 */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/* two-tone icons on a 24 grid: .45 opacity parts are the shaded side */
const I = {
  arrow: '<path d="M21.500 2.500 19.200 10l-2.300-2.300L9 15.600 8.400 15 16.300 7.100 14 4.800z"/><path opacity=".55" d="M8.200 12.900 11.100 15.800 6.500 20.400 6.200 17.800 3.600 17.500z"/><path opacity=".4" d="M3 9.500 8 4.500 7 8.500zM14.500 21 19.500 16 15.500 17z"/>',
  axe: '<path d="M10.300 5.500 12.200 3.600 5.300 21.300 3.200 20.500z" opacity=".55"/><path d="M10.500 4.200C13.500 1.500 18.500 1.500 21.800 4.800c.4 4.700-1.800 8.700-5.600 10.200.2-3-2.700-5.500-7.300-6z"/>',
  spear: '<path d="M21.800 2.200 19.600 9.200 14.800 4.400z"/><path opacity=".55" d="M15.800 6.700 17.300 8.200 3.700 21.800 2.200 20.300z"/><path d="M12.200 6.200 17.800 11.800 16.600 13 11 7.400z"/>',
  hammer: '<path opacity=".55" d="M11.200 9.800 13.400 12 5 21.400 2.600 19z"/><path d="M9.300 4.800 13 1.500 22.500 11 19.200 14.700z"/><path opacity=".6" d="M8.300 6 9.300 4.800 19.200 14.700 18 15.700z"/>',
  sword: '<path d="M21.2 2.8 20.300 6.500 10.800 16 8 13.200 17.500 3.700z"/><path opacity=".5" d="M5.500 11.700 6.800 10.400 13.600 17.200 12.300 18.500zM8 14.700 9.300 16 5.600 19.700 4.300 18.400z"/><circle cx="4.100" cy="19.900" r="1.700"/>',
  helm: '<path fill-rule="evenodd" d="M12 2.300c-5.200 0-8.200 3.600-8.200 8.600v7.200l5 3.700v-7L6 13.200v-2.400h12v2.400l-2.800 1.600v7l5-3.700v-7.200c0-5-3-8.600-8.200-8.600z"/><path opacity=".55" d="M10.900 10.800h2.200v7.400L12 19.600l-1.100-1.400zM11.300 2.300h1.400v7h-1.400z"/>',
  chest: '<path d="M8 2.600 3.600 4.800 2.300 10.200l3.200 1.300v8.700l6.500 1.900V5.700C10 5.600 8.600 4.400 8 2.600z"/><path opacity=".55" d="M16 2.600l4.400 2.200 1.300 5.400-3.200 1.300v8.700L12 22.100V5.700c2-.1 3.400-1.300 4-3.100z"/>',
  gloves: '<path d="M7.200 15.800 4 11.600c-.9-1.300.8-2.700 1.900-1.600l1.500 1.500V4.700c0-1.500 2.200-1.500 2.200 0V3.400c0-1.500 2.300-1.500 2.300 0v1c0-1.500 2.300-1.500 2.300 0v1.500c0-1.400 2.200-1.400 2.200 0v6.600l-1.200 3.300z"/><path opacity=".55" d="M6.300 16.900h9.800l1 4.900H5.300z"/>',
  boots: '<path d="M7.200 2.500h7.600v8.900l4.600 3c1.600 1 2.100 2.200 2.100 4.100H6.300l.9-5.600z"/><path opacity=".55" d="M6 19.500h15.500v2H6zM5.800 5.200h2v3h-2z"/>',
  amulet: '<path d="M4.600 2.400c.2 5.600 3 8.800 7.400 9.200 4.400-.4 7.200-3.600 7.400-9.200" fill="none" stroke="currentColor" stroke-width="1.300" opacity=".7"/><path d="M12 10.800 8 15.300l4 6.700z"/><path opacity=".55" d="M12 10.800l4 4.500-4 6.700z"/>',
  potion: '<path opacity=".55" d="M9.300 2h5.400v2.200h-.9v4.200l4.700 7.400c1.700 2.900.2 6-3.200 6H8.700c-3.400 0-4.900-3.100-3.200-6l4.700-7.400V4.200h-.9z"/><path d="M8.300 12.700h7.400l1.500 2.700c1.200 2.200.2 4.700-2.400 4.700H9.200c-2.600 0-3.600-2.500-2.400-4.700z"/>',
  eye: '<path opacity=".5" d="M12 4.800C6.800 4.800 3.300 8.500 1.500 12c1.800 3.500 5.300 7.200 10.500 7.200S20.700 15.500 22.500 12C20.700 8.500 17.200 4.800 12 4.800z"/><circle cx="12" cy="12" r="4"/>',
  drop: '<path d="M12 1.800S5 10.200 5 15a7 7 0 0 0 7 7z"/><path opacity=".55" d="M12 1.800S19 10.200 19 15a7 7 0 0 1-7 7z"/>',
  claw: '<path d="M4.500 21C3.500 13.500 5.800 6.500 10.500 2.500 8.200 9 7.700 14.500 4.500 21z"/><path opacity=".75" d="M10.300 21.800c-.7-6.800 1-12.500 5.200-16.800-1.700 6.300-2.200 11-5.200 16.800z"/><path opacity=".5" d="M16.200 21.800c-.4-5 .8-9.200 4-12.600-1.200 4.800-1.700 8.400-4 12.600z"/>',
  flame: '<path opacity=".55" d="M12.500 1.500c.8 4.500 6.500 7 6.500 13a7 7 0 0 1-14 0c0-3.300 1.900-5 2.900-7.500.9 1 1.300 1.900 1.500 3 2-2.400 3.200-5 3.100-8.500z"/><path d="M12.300 11c.3 2.300 2.900 3.300 2.900 6.300a3.200 3.200 0 0 1-6.400 0c0-2.500 2.700-3.200 3.500-6.300z"/>',
  wave: '<path d="M7 2.500c8.500 1 13 6.500 13 9.500s-4.500 8.500-13 9.500c5-2.500 7.500-6 7.500-9.500S12 5 7 2.500z"/><path opacity=".5" d="M3.500 6.500c4.300 1 6.800 3.500 6.800 5.500s-2.500 4.500-6.800 5.500c2-1.700 3-3.500 3-5.500s-1-3.800-3-5.500z"/>',
  bolt: '<path d="M14 1.500 4.500 13.500H11z"/><path opacity=".6" d="M10 22.500 19.500 10H13z"/><path d="M4.500 13.500H11l-1 9L19.500 10H13l1-8.500z" opacity=".5"/>',
  nova: '<path d="M12 1l1.900 7.200L19.800 4.200 15.800 10.100 23 12l-7.200 1.900 4 5.900-5.900-4L12 23l-1.900-7.200-5.900 4 4-5.900L1 12l7.200-1.900-4-5.900 5.900 4z" opacity=".6"/><circle cx="12" cy="12" r="3.600"/>',
  soul: '<path opacity=".5" d="M12 2a8 8 0 0 1 8 8v11.500l-2.700-2-2.600 2-2.700-2-2.700 2-2.600-2-2.700 2V10a8 8 0 0 1 8-8z"/><circle cx="9.200" cy="10.500" r="1.700"/><circle cx="14.800" cy="10.500" r="1.700"/>',
  sun: '<circle cx="12" cy="12" r="5"/><path opacity=".6" d="M11 1h2l.4 4.300h-2.800zM11 23h2l.4-4.300h-2.800zM1 11v2l4.300.4v-2.800zM23 11v2l-4.300.4v-2.800zM3.500 5 5 3.500l3.300 2.800-2 2zM20.500 5 19 3.500l-3.300 2.800 2 2zM3.500 19 5 20.500l3.300-2.800-2-2zM20.500 19 19 20.500l-3.300-2.800 2-2z"/>',
  heart: '<path d="M12 21.500C4.500 16 1.800 12 1.800 8.200 1.800 3.500 8.700 1.200 12 6.200z"/><path opacity=".6" d="M12 21.500c7.500-5.500 10.200-9.500 10.200-13.300C22.200 3.500 15.300 1.200 12 6.200z"/>',
  shield: '<path d="M12 1.800 3.500 4.500v7.200c0 5 3.500 8.500 8.500 10.500z"/><path opacity=".55" d="M12 1.800l8.500 2.700v7.200c0 5-3.500 8.500-8.500 10.500z"/>',
  wind: '<path fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" d="M2 9.500h12a3.300 3.300 0 1 0-3.300-3.300M2 14h16.500a3 3 0 1 1-3 3"/><path fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" opacity=".5" d="M4 18.500h6.500"/>',
  coin: '<circle cx="12" cy="12" r="10" opacity=".55"/><path d="M12 4.500l2 5.500 5.500 2-5.500 2-2 5.500-2-5.500-5.500-2 5.500-2z"/>',
  lock: '<path fill="none" stroke="currentColor" stroke-width="2.200" d="M7.500 11V7.500a4.500 4.500 0 0 1 9 0V11"/><path d="M4.500 10.500h15V21h-15z"/>',
  star: '<path d="M12 1l2.300 8.700L23 12l-8.700 2.300L12 23l-2.300-8.700L1 12l8.700-2.300z"/>',
  up: '<path d="M12 3l8 9h-5v9H9v-9H4z"/>',
  close: '<path fill="none" stroke="currentColor" stroke-width="2.400" d="M4 4l16 16M20 4 4 20"/>',
  flag: '<path d="M5 2h2v20H5z"/><path opacity=".7" d="M8 3h12l-3.500 4.500L20 12H8z"/>',
  warn: '<path fill-rule="evenodd" d="M12 2 23 21H1zM11 9v6h2V9zm0 7.500V19h2v-2.500z"/>',
  skull: '<path fill-rule="evenodd" d="M12 2C6.500 2 3 5.800 3 10.700c0 3 1.300 4.900 3.300 6.200V21h11.400v-4.100c2-1.300 3.300-3.200 3.300-6.200C21 5.800 17.500 2 12 2zM8.300 9a2.300 2.300 0 1 1 0 4.600 2.300 2.300 0 0 1 0-4.600zm7.400 0a2.300 2.300 0 1 1 0 4.600 2.300 2.300 0 0 1 0-4.600zM12 13.500l1.300 2.800h-2.600z"/>',
};
const svg = (n) => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${I[n] || I.star}</svg>`;
const ic = (n, cls = 'ic') => `<i class="${cls}">${svg(n)}</i>`;
const slotIcon = (s) => (s === 'weapon' ? 'sword' : s);
/** The picture of an item; pieces of a set are drawn in the colour of their set. */
const gearIc = (it) => `<i class="ic" ${it.set ? `style="color:${SETS[it.set].color}"` : ''}><svg viewBox="0 0 24 24" fill="currentColor" overflow="visible" aria-hidden="true">${gearIcon(it)}</svg></i>`;
const SLOT_NAME = { weapon: 'Weapon', helm: 'Helm', chest: 'Chest', gloves: 'Gloves', boots: 'Boots', amulet: 'Amulet' };
const RULE = '<svg class="rule" preserveAspectRatio="xMidYMid" viewBox="0 0 512 20" fill="currentColor" aria-hidden="true"><path opacity=".75" d="M0 9.500 236 9 236 11 0 10.500zM512 9.500 276 9 276 11 512 10.500z"/><path d="M256 0l3 7 7 3-7 3-3 7-3-7-7-3 7-3z"/></svg>';
const ATTR_INFO = [
  ['might', 'Might', 'Raises attack'], ['vitality', 'Vitality', 'Raises life and armour'],
  ['spirit', 'Spirit', 'Raises energy and ability power'], ['agility', 'Agility', 'Raises criticals, stamina and speed'],
];
const LEVELS = [
  { name: 'Verdant Hollow', sub: 'Where the old kings sleep beneath the roots', art: 'forest' },
  { name: 'Frostspire', sub: 'The Shattered Citadel', art: 'frost' },
  { name: 'Cinder Citadel', sub: 'Where the mountain burns and the Warlord waits', art: 'ember' },
  { name: 'Sunken Necropolis', sub: 'Where the sun was buried with its queen', art: 'desert' },
  { name: 'Shattered Firmament', sub: 'What was left when the sky came down', art: 'astral' },
  { name: 'Silken Abyss', sub: 'Nothing that falls in here is wasted', art: 'silk' },
  { name: 'Vermilion Vale', sub: 'A thousand gates, and something that counts them', art: 'shrine' },
  { name: 'Gorgon Gardens', sub: 'Every statue here once came to win', art: 'garden' },
  { name: 'Drowned Athenaeum', sub: 'The books remember who drowned them', art: 'arcane' },
  { name: 'Worldcrown', sub: 'There is nothing above this', art: 'crown' },
];
const TIPS = [
  'Block at the last moment to parry. A parried enemy is open to a heavy strike.',
  'Tap Shift or press C to dodge. You cannot be hurt in the first part of the roll.',
  'Vines, ice holds and glowing chains mark the walls you can climb. Walk into them.',
  'Light a beacon to save your place and refill your life.',
  'Every level gives three attribute points and one skill point. Press I and K to spend them.',
  'Lumen Wave cuts through every enemy in its path. Line them up first.',
  'Spare gold can temper your gear up to ten times. A fortune buys red gear, skins and lasting strength in the merchant\u2019s vault.',
  'A marked circle on the ground shows where a blow will land. Leave it before it fills.',
  'Press T to lock on to an enemy. It helps most against a single strong foe.',
  'Something glints away from the road. Leave the path now and then.',
  'Every level hides a merchant. His boxes can hold a legend, or nothing at all.',
  'The Empress, the Hollow Star and the Broodmother change their rhythm after they hit you. Wait for the blow, not the beat.',
  'Trample an egg sac before it hatches. Stay out of the webs, they slow you down.',
  'Hold the right mouse button to charge a heavy blow. You cannot move while you gather the light.',
  'Spears reach far, axes cut wide, hammers break guards. Fire burns, ice slows, lightning leaps.',
  'Not every chest is a chest. Watch the lid for a moment before you reach for it.',
  'Better armour changes how you look as well as how you fight.',
];
const CONTROLS = [
  ['Move', 'W A S D'], ['Look', '@Mouse'], ['Jump', 'Space'], ['Sprint', '@Hold|Shift'], ['Dodge', 'C|@or tap|Shift'], ['Climb', '@Walk into a marked wall'],
  ['Light attack', '@Left mouse'], ['Heavy attack', '@Right mouse'], ['Charged attack', '@Hold right mouse'], ['Block, parry', 'F'], ['Lock on', 'T|@or middle mouse'],
  ['Lumen Wave', '1'], ['Radiant Nova', '2'], ['Aegis', '3'], ['Dawn Arrow', '4'], ['Drink potion', 'Q'], ['Interact', 'E'], ['Inventory', 'I|Tab'], ['Skills', 'K'], ['Pause', 'Esc|P'],
];
const BOSS_TITLE = { mossking: 'Root and stone of the old forest', jotunn: 'Last giant of the ice', warlord: 'Lord of the burning crown', scorpion: 'She who sleeps beneath the sand', nyxar: 'The light that ate the sky', broodmother: 'Mother of the thousand threads', kitsune: 'She has worn a hundred faces', medusa: 'Do not meet her eyes', archmage: 'Master of the five ruins', dragon: 'The fire at the top of the world', hydra: 'The hunger under the top of the world', unbound: 'Seven mouths, and the fire of the one it ate' };

const fmt = (n) => Math.round(n).toLocaleString('en-US');
function statText(k, v, sign = false) {
  const s = STAT_INFO[k] || {}, a = Math.abs(v);
  const t = s.pct ? `${+(a * 100).toFixed(1)}%` : s.dec ? a.toFixed(s.dec) : fmt(a);
  return (sign ? (v < 0 ? '\u2212' : '+') : '') + t;
}
const clock = (t) => { t = Math.max(0, Math.round(t || 0)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };

/** Layered mountain painting used on the level cards and loading screens. */
function landscape(kind, w, h) {
  const P = {
    forest: { sky: ['#0d2a2c', '#4e7f6c', '#d8c78c'], r: ['#5f8d78', '#3a6a58', '#21493d', '#122d27', '#081814'], orb: ['#fff3c4', 0.68, 0.36, 0.05], tree: 1 },
    frost: { sky: ['#081430', '#224a7a', '#8fb8d4'], r: ['#86abc8', '#567fa6', '#345a82', '#1c395a', '#0c1c30'], orb: ['#eaf4ff', 0.26, 0.2, 0.035], aurora: 1 },
    ember: { sky: ['#12060a', '#5c1812', '#f0843a'], r: ['#8c3420', '#5a1f17', '#371311', '#1e0b0c', '#0d0506'], orb: ['#ffd08a', 0.5, 0.45, 0.075], lava: 1 },
    desert: { sky: ['#1d5a90', '#7fb0c8', '#f6d79c'], r: ['#d8b078', '#c08a50', '#94602f', '#5c381c', '#2c1a0e'], orb: ['#fff6d8', 0.62, 0.24, 0.05], pyramid: 1 },
    astral: { sky: ['#07031c', '#2c1468', '#8a4fd0'], r: ['#6a48b8', '#452c8c', '#2c1a62', '#190e3e', '#0b0620'], orb: ['#d8c0ff', 0.7, 0.24, 0.07], aurora: 1, isles: 1 },
    silk: { sky: ['#03090f', '#0d3238', '#4f9a94'], r: ['#2f6e6c', '#1f4f50', '#143638', '#0c2325', '#051112'], orb: ['#e6fbff', 0.5, 0.17, 0.05], web: 1 },
    shrine: { sky: ['#2a1a3a', '#a8485a', '#ffc27a'], r: ['#c0705a', '#94443c', '#652c30', '#3a1a20', '#1c0d12'], orb: ['#fff0d0', 0.5, 0.3, 0.09], tree: 1, gate: '#d8402a' },
    garden: { sky: ['#123c46', '#4a9484', '#e8e2a8'], r: ['#9cc0a0', '#6a9880', '#3f6e5c', '#214239', '#0f211d'], orb: ['#fffbd8', 0.7, 0.26, 0.06], tree: 1, temple: '#dcd8c0' },
    arcane: { sky: ['#050a24', '#1c2a74', '#5a7ae0'], r: ['#4a5cb0', '#303e88', '#1e2860', '#11183c', '#080b1e'], orb: ['#d8e0ff', 0.28, 0.22, 0.05], aurora: 1, isles: 1 },
    crown: { sky: ['#050306', '#3a0d14', '#c8402a'], r: ['#6a2420', '#421618', '#270e12', '#14080b', '#080405'], orb: ['#ff8a4a', 0.5, 0.4, 0.12], lava: 1, heads: 1 },
  }[kind], R = rng(kind.length * 7919 + kind.charCodeAt(0)), id = kind + w;
  let s = `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="s${id}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${P.sky[0]}"/><stop offset=".42" stop-color="${P.sky[1]}"/><stop offset=".72" stop-color="${P.sky[2]}"/></linearGradient><radialGradient id="o${id}"><stop stop-color="${P.orb[0]}"/><stop offset=".22" stop-color="${P.orb[0]}" stop-opacity=".5"/><stop offset="1" stop-color="${P.orb[0]}" stop-opacity="0"/></radialGradient><linearGradient id="m${id}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${P.sky[2]}" stop-opacity="0"/><stop offset="1" stop-color="${P.sky[2]}" stop-opacity=".34"/></linearGradient><filter id="b${id}" x="-20%" y="-120%" width="140%" height="340%"><feGaussianBlur stdDeviation="${h / 45}"/></filter></defs><rect width="${w}" height="${h}" fill="url(#s${id})"/>`;
  for (let i = 0; i < 60; i++) s += `<circle cx="${(R() * w).toFixed(0)}" cy="${(R() * h * 0.4).toFixed(0)}" r="${(0.4 + R() * 0.9).toFixed(1)}" fill="#fff" opacity="${(0.15 + R() * 0.6).toFixed(2)}"/>`;
  if (P.aurora) for (let i = 0; i < 3; i++) s += `<path d="M${-w * 0.1} ${h * (0.3 - i * 0.07)}C${w * 0.25} ${h * (0.05 + i * 0.05)} ${w * 0.55} ${h * (0.42 - i * 0.08)} ${w * 1.1} ${h * (0.1 + i * 0.03)}" fill="none" stroke="${['#58ffc0', '#4fd8ff', '#a98bff'][i]}" stroke-width="${h * 0.06}" opacity=".42" filter="url(#b${id})"/>`;
  s += `<circle cx="${w * P.orb[1]}" cy="${h * P.orb[2]}" r="${h * P.orb[3] * 5}" fill="url(#o${id})"/><circle cx="${w * P.orb[1]}" cy="${h * P.orb[2]}" r="${h * P.orb[3]}" fill="${P.orb[0]}" opacity=".9"/>`;
  P.r.forEach((c, l) => {
    const base = h * (0.52 + l * 0.095), amp = h * (0.24 - l * 0.035), peak = w * (0.5 + (R() - 0.5) * 0.5), pts = [];
    let y0 = 0, jag = 0; const n = Math.round(w > h ? 90 : 46), ph = R() * 6;
    for (let i = 0; i <= n; i++) {
      const x = (i / n) * w; jag = jag * 0.62 + (R() - 0.5) * 0.3;
      y0 = base - amp * (Math.exp(-(((x - peak) / (Math.min(w, h * 1.3) * (0.17 + l * 0.05))) ** 2)) * (l < 3 ? 1.05 : 0.35) + 0.22 * Math.sin(x / (w * 0.09) + ph) + jag * (P.pyramid ? 0.08 : P.tree && l > 1 ? 0.3 : 0.75));
      pts.push([x, y0]);
    }
    let d = `M0 ${h}L` + pts.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L') + `L${w} ${h}z`;
    if (P.tree && l > 1) for (let i = 0; i < n * (l === 4 ? 1.1 : 2.2); i++) {
      const k = R() * n, a = pts[Math.floor(k)], b = pts[Math.min(n, Math.floor(k) + 1)], x = a[0] + (b[0] - a[0]) * (k % 1), y = a[1] + (b[1] - a[1]) * (k % 1) + 4, t = h * (0.018 + l * 0.011) * (0.6 + R() * 0.8);
      d += `M${(x - t * 0.24).toFixed(1)} ${y.toFixed(1)}L${(x - t * 0.09).toFixed(1)} ${(y - t * 0.55).toFixed(1)}L${(x - t * 0.14).toFixed(1)} ${(y - t * 0.55).toFixed(1)}L${x.toFixed(1)} ${(y - t * 1.25).toFixed(1)}L${(x + t * 0.14).toFixed(1)} ${(y - t * 0.55).toFixed(1)}L${(x + t * 0.09).toFixed(1)} ${(y - t * 0.55).toFixed(1)}L${(x + t * 0.24).toFixed(1)} ${y.toFixed(1)}z`;
    }
    s += `<path d="${d}" fill="${c}"/>`;
    if (P.lava && l === 2) s += `<path d="M${peak} ${(base - amp * 0.8).toFixed(0)}l${w * 0.012} ${h * 0.07}l${-w * 0.03} ${h * 0.07}l${w * 0.035} ${h * 0.09}l${-w * 0.02} ${h * 0.1}" fill="none" stroke="#ff8a36" stroke-width="${h * 0.006}" stroke-linejoin="round" opacity=".95"/>`;
    if (P.pyramid && l === 1) { const a = Math.min(w, h) * 0.36, X = w * 0.45, Y = h * 0.74; for (let i = 0; i < 5; i++) { const q = a * (1 - i * 0.19), y = Y - i * h * 0.075; s += `<path d="M${X - q} ${y}h${q * 2}v${-h * 0.076}h${-q * 2}z" fill="#b98448"/><path d="M${X + q * 0.35} ${y}h${q * 0.65}v${-h * 0.076}h${-q * 0.65}z" fill="#8a5a30"/>`; } s += `<path d="M${X} ${Y - h * 0.5}l${h * 0.045} ${h * 0.075}h${-h * 0.09}z" fill="#ffe08a"/>`; }
    if (P.web && l === 1) { const X = w * 0.5, Y = h * 0.4, q = Math.min(w, h) * 0.36, pt = (i, r) => { const a = i / 14 * 6.2832; return `${(X + Math.cos(a) * r).toFixed(1)} ${(Y + Math.sin(a) * r * 0.86).toFixed(1)}`; }; let d = ''; for (let i = 0; i < 14; i++) d += `M${X} ${Y}L${pt(i, q * (i % 2 ? 1.5 : 2.2))}`; for (let k = 1; k < 9; k++) for (let i = 0; i < 14; i++) d += `M${pt(i, q * k / 8)}Q${pt(i + 0.5, q * k / 8 * 0.86)} ${pt(i + 1, q * k / 8)}`; s += `<path d="${d}" fill="none" stroke="#dff4f6" stroke-width="${Math.min(w, h) / 420}" opacity=".6"/>`;
      let legs = ''; for (const m of [-1, 1]) for (let i = 0; i < 4; i++) { const a = -0.95 + i * 0.62, u = Math.cos(a) * m, v = Math.sin(a); legs += `M${X} ${Y}Q${X + u * q * 0.42} ${Y + v * q * 0.42 - q * 0.2} ${X + u * q * 0.62} ${Y + v * q * 0.7 + q * 0.06}`; } s += `<path d="${legs}" fill="none" stroke="#050a0c" stroke-width="${q * 0.055}" stroke-linecap="round"/><ellipse cx="${X}" cy="${Y - q * 0.2}" rx="${q * 0.2}" ry="${q * 0.25}" fill="#070c0f"/><circle cx="${X}" cy="${Y + q * 0.09}" r="${q * 0.115}" fill="#070c0f"/><path d="M${X - q * 0.07} ${Y - q * 0.32}h${q * 0.14}l${-q * 0.1} ${q * 0.12}l${q * 0.1} ${q * 0.12}h${-q * 0.14}l${q * 0.1} ${-q * 0.12}z" fill="#ff3a48"/>`; for (const x of [-0.055, -0.018, 0.018, 0.055]) s += `<circle cx="${X + x * q}" cy="${Y + q * 0.14}" r="${q * 0.013}" fill="#ff5a60"/>`; }
    if (P.gate && l === 2) for (const [k, q] of [[0.5, 1], [0.32, 0.55], [0.69, 0.45]]) { const X = w * k, Y = h * 0.78, u = Math.min(w, h) * 0.34 * q; s += `<path d="M${X - u * 0.62} ${Y}l${u * 0.08} ${-u * 1.25}h${u * 0.12}l${-u * 0.06} ${u * 1.25}zM${X + u * 0.62} ${Y}l${-u * 0.08} ${-u * 1.25}h${-u * 0.12}l${u * 0.06} ${u * 1.25}zM${X - u * 0.7} ${Y - u * 0.98}h${u * 1.4}v${u * 0.1}h${-u * 1.4}z" fill="${P.gate}"/><path d="M${X - u * 0.95} ${Y - u * 1.42}q${u * 0.95} ${u * 0.16} ${u * 1.9} 0l${-u * 0.08} ${u * 0.17}q${-u * 0.87} ${u * 0.12} ${-u * 1.74} 0z" fill="#3a1216"/>`; }
    if (P.temple && l === 2) { const X = w * 0.5, Y = h * 0.76, u = Math.min(w, h) * 0.3; for (let i = 0; i < 6; i++) s += `<path d="M${X - u + i * u * 0.36} ${Y}h${u * 0.2}v${-u * (i === 4 ? 0.55 : 0.95)}h${-u * 0.2}z" fill="${P.temple}"/>`; s += `<path d="M${X - u * 1.15} ${Y}h${u * 2.3}v${u * 0.12}h${-u * 2.3}zM${X - u * 1.1} ${Y - u * 0.95}h${u * 1.5}v${-u * 0.13}h${-u * 1.5}zM${X - u * 1.1} ${Y - u * 1.1}h${u * 1.45}l${-u * 0.36} ${-u * 0.42}z" fill="${P.temple}"/>`; }
    if (P.heads && l === 2) for (let i = -2; i <= 2; i++) { const X = w * 0.5, Y = h * 0.8, u = Math.min(w, h) * 0.5, tx = X + i * u * 0.3, ty = Y - u * (0.98 - Math.abs(i) * 0.14), m = i < 0 ? -1 : 1; s += `<path d="M${X + i * u * 0.05} ${Y}C${X + i * u * 0.36} ${Y - u * 0.3} ${tx - m * u * 0.16} ${ty + u * 0.34} ${tx} ${ty}" fill="none" stroke="#0a0607" stroke-width="${u * 0.085}" stroke-linecap="round"/><path d="M${tx - m * u * 0.09} ${ty - u * 0.05}l${m * u * 0.13} ${-u * 0.03}l${m * u * 0.17} ${u * 0.08}l${-m * u * 0.12} ${u * 0.02}l${m * u * 0.1} ${u * 0.05}l${-m * u * 0.2} ${u * 0.02}zM${tx - m * u * 0.02} ${ty - u * 0.05}l${-m * u * 0.15} ${-u * 0.09}l${m * u * 0.04} ${u * 0.1}z" fill="#0a0607"/><circle cx="${tx + m * u * 0.05}" cy="${ty - u * 0.03}" r="${u * 0.012}" fill="#5affe0"/>`; }
    if (P.isles && l === 1) for (let i = 0; i < 6; i++) { const x = w * (0.14 + i * 0.15), y = h * (0.62 - i * 0.075), q = Math.min(w, h) * (0.13 - i * 0.008); s += `<path d="M${x - q} ${y}L${x + q} ${y}L${x + q * 0.35} ${y + q * 0.8}L${x} ${y + q * 1.5}L${x - q * 0.45} ${y + q * 0.7}z" fill="#22124e"/><path d="M${x - q * 0.5} ${y}l${q * 0.14} ${-q * 0.8}l${q * 0.2} ${q * 0.8}zM${x + q * 0.1} ${y}l${q * 0.22} ${-q * 0.5}l${q * 0.16} ${q * 0.5}z" fill="#b48aff"/>`; }
    if (l < 4) s += `<rect y="${base - amp * 0.4}" width="${w}" height="${h}" fill="url(#m${id})" opacity="${0.75 - l * 0.17}"/>`;
  });
  if (P.lava) for (let i = 0; i < 46; i++) s += `<circle cx="${(R() * w).toFixed(0)}" cy="${(h * (0.35 + R() * 0.6)).toFixed(0)}" r="${(0.6 + R() * 1.8).toFixed(1)}" fill="#ffb060" opacity="${(0.3 + R() * 0.6).toFixed(2)}"/>`;
  return s + '</svg>';
}

export function createUi(G) {
  const root = document.getElementById('ui') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'ui' }));
  const style = document.createElement('style'); style.textContent = css; document.head.append(style);
  const { events: E, rpg } = G;
  root.innerHTML = '';
  const add = (cls, parent = root) => { const d = document.createElement('div'); d.className = cls; parent.append(d); return d; };

  /* ================================================================ HUD */
  add('letterbox').innerHTML = '<p><kbd>Space</kbd> Skip</p>';
  const hud = add('hud'); hud.hidden = true;
  const abHtml = (id) => { const a = rpg.abilities[id]; return `<div class="ab" data-ab="${id}"><span class="need">Level ${a.unlockLevel}</span><div class="bx">${ic(a.icon || 'star')}<div class="cd"></div><div class="sec"></div><div class="ct"></div></div><kbd>${esc(a.key)}</kbd></div>`; };
  const bearings = []; const DIR = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }, DEG = 30 / 150; // rem per degree
  for (let d = -180; d <= 540; d += 15) { const n = DIR[((d % 360) + 360) % 360]; bearings.push(`<span class="${n ? '' : 't'}" style="left:${(d * DEG).toFixed(2)}rem">${n || ''}</span>`); }
  hud.innerHTML = `
    <div class="danger"></div>
    <svg class="hitdir" viewBox="0 0 200 200" fill="currentColor" aria-hidden="true"><path d="M58 22A88 88 0 0 1 142 22L134 34A74 74 0 0 0 66 34z"/></svg>
    <div class="cross"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.600"><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/></svg></div>
    <div class="top">
      <div class="compass"><div class="strip">${bearings.join('')}</div><i class="mk obj">${svg('star')}</i><i class="mk bss">${svg('skull')}</i></div>
      <div class="objective"><span></span><b></b></div>
      <div class="bossbar" hidden><h3></h3><div class="bar"><i class="ghost"></i><i class="fill"></i></div></div>
      <div class="target" hidden><span></span><div class="bar"><i class="fill"></i></div></div>
    </div>
    <div class="points" hidden></div>
    <div class="vitals"><div class="lvl"><svg viewBox="0 0 40 40"><path d="M20 2 38 20 20 38 2 20z" fill="#0b1015" fill-opacity=".85" stroke="#96825a" stroke-opacity=".6"/><path class="xpring" pathLength="100" d="M20 2 38 20 20 38 2 20z"/></svg><b></b></div>
      <div class="bars"><div class="bar hp"><i class="ghost"></i><i class="fill"></i><i class="shield"></i><span class="val"></span></div><div class="bar en"><i class="fill"></i></div><div class="bar st"><i class="fill"></i></div></div></div>
    <div class="belt"><div class="ab pot"><div class="bx">${ic('potion')}<div class="ct"></div></div><kbd>Q</kbd></div>${['wave', 'nova', 'aegis', 'arrow'].map(abHtml).join('')}</div>
    <div class="prompt" hidden><kbd>E</kbd><span></span></div>`;
  const $ = (s, p = hud) => p.querySelector(s);
  const H = {
    danger: $('.danger'), hitdir: $('.hitdir'), cross: $('.cross'), strip: $('.strip'), obj: $('.mk.obj'), bss: $('.mk.bss'), objective: $('.objective span'), dist: $('.objective b'),
    boss: $('.bossbar'), bossName: $('.bossbar h3'), bossFill: $('.bossbar .fill'), bossGhost: $('.bossbar .ghost'), bossBar: $('.bossbar .bar'), target: $('.target'), targetName: $('.target span'), targetFill: $('.target .fill'),
    points: $('.points'), lvl: $('.lvl b'), ring: $('.xpring'), hp: $('.hp .fill'), ghost: $('.hp .ghost'), shield: $('.hp .shield'), hpVal: $('.hp .val'), en: $('.en .fill'), enBar: $('.bar.en'), st: $('.st .fill'),
    pot: $('.pot'), potN: $('.pot .ct'), prompt: $('.prompt'), promptText: $('.prompt span'), promptKey: $('.prompt kbd'),
    ab: Object.fromEntries(['wave', 'nova', 'aegis', 'arrow'].map((id) => { const e = $(`[data-ab=${id}]`); return [id, { el: e, cd: $('.cd', e), sec: $('.sec', e), ct: $('.ct', e), need: $('.need', e) }]; })),
  };
  const shown = new Map(); // key -> last value written to the DOM
  const put = (key, v, fn) => { if (shown.get(key) !== v) { shown.set(key, v); fn(v); } };
  const scale = (key, el, f) => put(key, Math.round(clamp(f || 0) * 500) / 500, (v) => { el.style.transform = `scaleX(${v})`; });
  const text = (key, el, t) => put(key, t, (v) => { el.textContent = v; });
  const hide = (key, el, h) => put(key, !!h, (v) => { el.hidden = v; });
  const replay = (el, cls) => { el.classList.remove(cls); void el.getBoundingClientRect(); el.classList.add(cls); clearTimeout(el.done); el.done = setTimeout(() => el.classList.remove(cls), 950); }; // left on, it would play again each time the hud comes back

  let rem = 16, boss = null, target = null, targetT = 0, slow = 0, wayPos = null, bossPos = null;
  const measure = () => { rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16; };
  addEventListener('resize', measure); measure();

  function updateNav() {
    const p = G.player?.pos, path = G.level?.path; wayPos = bossPos = null;
    if (!p || !path) return;
    const b = G.enemies?.list?.find?.((e) => e.isBoss); bossPos = b ? (b.alive ? b.pos : null) : G.level.boss?.pos || null;
    let best = 1e9, at = 0;
    for (let i = 0; i + 1 < path.length; i++) {
      const a = path[i].pos, c = path[i + 1].pos, dx = c.x - a.x, dy = c.y - a.y, dz = c.z - a.z, l = dx * dx + dy * dy + dz * dz || 1;
      const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy + (p.z - a.z) * dz) / l), ex = a.x + dx * t - p.x, ey = (a.y + dy * t - p.y) * 1.6, ez = a.z + dz * t - p.z, d = ex * ex + ey * ey + ez * ez;
      if (d < best) { best = d; at = i; }
    }
    let n = Math.min(at + 1, path.length - 1);
    if (n < path.length - 1 && Math.hypot(path[n].pos.x - p.x, path[n].pos.z - p.z) < 3) n++;
    let left = p.distanceTo(path[n].pos);
    for (let i = n; i + 1 < path.length; i++) left += path[i].pos.distanceTo(path[i + 1].pos);
    wayPos = bossPos ? path[n].pos : null;
    const goal = G.world?.quest.target; if (goal) { wayPos = goal; left = p.distanceTo(goal); }
    text('dist', H.dist, bossPos ? `${left < 100 ? Math.round(left) : Math.round(left / 10) * 10} m` : '');
  }
  // compass bearing in degrees: north = +Z, clockwise seen from above (east = -X)
  const bearing = (x, z) => ((Math.atan2(-x, z) * 180) / Math.PI + 360) % 360;
  function marker(key, el, pos, cam) {
    hide(key + 'h', el, !pos); if (!pos) return;
    const p = G.player.pos; let d = bearing(pos.x - p.x, pos.z - p.z) - cam; d = ((d + 540) % 360) - 180;
    put(key, Math.round(clamp(d, -58, 58) * 4) / 4, (v) => { el.style.transform = `translateX(${(v * DEG * rem).toFixed(1)}px)`; });
  }
  function updateHud(dt) {
    const p = G.player, s = rpg.stats; if (!p) return;
    const hp = Math.max(0, p.hp || 0), sh = Math.max(0, p.shield || 0);
    scale('hp', H.hp, hp / s.maxHp); scale('ghost', H.ghost, hp / s.maxHp); scale('sh', H.shield, sh / s.maxHp);
    text('hpv', H.hpVal, `${Math.ceil(hp)} / ${s.maxHp}${sh >= 1 ? `  +${Math.ceil(sh)}` : ''}`);
    scale('en', H.en, p.energy / s.maxEnergy); scale('st', H.st, p.stamina / s.maxStamina);
    put('low', hp > 0 && hp / s.maxHp < 0.3, (v) => H.danger.classList.toggle('on', v));
    text('lvl', H.lvl, String(rpg.level));
    put('xp', rpg.level >= MAX_LEVEL ? 100 : Math.round((rpg.xp / rpg.xpNext) * 200) / 2, (v) => { H.ring.style.strokeDashoffset = 100 - v; });
    put('pts', rpg.points * 100 + rpg.skillPoints, () => {
      const a = rpg.points, k = rpg.skillPoints; H.points.hidden = !a && !k;
      H.points.innerHTML = (a ? `<kbd>I</kbd> ${a} attribute point${a > 1 ? 's' : ''}` : '') + (a && k ? '&ensp;' : '') + (k ? `<kbd>K</kbd> ${k} skill point${k > 1 ? 's' : ''}` : '');
    });
    text('pot', H.potN, String(rpg.potions)); put('potE', rpg.potions < 1, (v) => H.pot.classList.toggle('empty', v));
    for (const id in H.ab) {
      const a = rpg.abilities[id], h = H.ab[id], n = id === 'wave' && p.waveMax > 1 ? p.waveCharges : 0, left = Math.max(0, p.cooldowns?.[id] || 0);
      put(id + 'l', !a.unlocked, (v) => { h.el.classList.toggle('locked', v); h.need.hidden = !v; });
      put(id + 'p', a.unlocked && p.energy < a.cost, (v) => h.el.classList.toggle('poor', v));
      put(id + 'c', Math.ceil(clamp(left / a.cooldown) * 90) * (n ? 0 : 4), (v) => { h.cd.style.setProperty('--cd', v + 'deg'); });
      text(id + 'n', h.ct, n ? String(n) : ''); const t = !n && left > 0.05 ? (left < 1 ? left.toFixed(1) : String(Math.ceil(left))) : '';
      if (!t && shown.get(id + 't') && a.unlocked) replay(h.el, 'ready');
      text(id + 't', h.sec, t);
    }
    if (boss && boss.state === 'dormant') ui.boss(null); // it gave up the chase and reset
    if (boss) { const f = clamp(boss.hp / boss.maxHp); scale('bh', H.bossFill, f); scale('bg', H.bossGhost, f); }
    if (target) {
      targetT -= dt; if (targetT <= 0 || (!target.alive && targetT > 0.8)) targetT = Math.min(targetT, 0.8);
      scale('th', H.targetFill, target.hp / target.maxHp); if (targetT <= 0) { target = null; hide('tg', H.target, true); }
    }
    if ((slow -= dt) <= 0) { slow = 0.3; updateNav(); }
    const m = G.camera?.matrixWorld?.elements;
    if (m) {
      const cam = bearing(-m[8], -m[10]);
      put('cam', Math.round(cam * 4) / 4, (v) => { H.strip.style.transform = `translateX(${(-v * DEG * rem).toFixed(1)}px)`; });
      marker('mo', H.obj, wayPos, cam); marker('mb', H.bss, bossPos, cam);
    }
  }

  /* ================================================================ toasts and banners */
  const toasts = add('toasts'); toasts.setAttribute('role', 'status');
  const live = [];
  const ICON = { gold: 'coin', good: 'star', warn: 'warn', epic: 'star', info: 'flag' };
  const KIND = { error: 'warn', bad: 'warn', danger: 'warn', success: 'good', legendary: 'epic', reward: 'epic', heal: 'good', checkpoint: 'good' };
  function pushToast(html, cls, life, key) {
    const old = key && live.find((t) => t.key === key && !t.dead);
    let t = old;
    if (!t) { t = { el: add('toast', toasts), key }; live.push(t); }
    t.el.className = 'toast ' + cls; t.el.innerHTML = html;
    clearTimeout(t.timer); t.timer = setTimeout(() => dropToast(t), life);
    while (live.length > 5) dropToast(live[0], true);
    return t;
  }
  function dropToast(t, now) {
    const i = live.indexOf(t); if (i >= 0) live.splice(i, 1);
    if (t.dead) return; t.dead = true; clearTimeout(t.timer);
    if (now) t.el.remove(); else { t.el.classList.add('out'); setTimeout(() => t.el.remove(), 380); }
  }
  function toast(txt, kind = 'info') {
    if (!txt) return; kind = KIND[kind] || (ICON[kind] ? kind : 'info');
    pushToast(`${ic(ICON[kind])}<b>${esc(txt)}</b>`, kind, 3200, 't:' + txt);
  }
  let goldSum = 0, goldAt = 0;
  function goldToast(n) { const now = performance.now(); goldSum = now - goldAt < 2000 ? goldSum + n : n; goldAt = now; pushToast(`${ic('coin')}<b>+${fmt(goldSum)} gold</b>`, 'gold', 2000, 'gold'); }
  const seenLoot = new Set();
  function lootToast(item) {
    if (!item || seenLoot.has(item.id + item.name)) return; seenLoot.add(item.id + item.name);
    if (seenLoot.size > 200) seenLoot.clear();
    pushToast(`${gearIc(item)}<span><b>${esc(item.name)}</b><small>${esc(cap(kindText(item)))}, level ${item.level}</small></span>`, `loot r-${esc(item.rarity)}`, 4600);
  }
  let ban = null, banTimer = 0;
  function banner(title, sub = '') {
    ban?.remove(); clearTimeout(banTimer);
    const b = (ban = add('banner'));
    b.innerHTML = `<h2>${esc(title)}</h2>${RULE}${sub ? `<p>${esc(sub)}</p>` : ''}`;
    banTimer = setTimeout(() => { b.classList.add('out'); banTimer = setTimeout(() => { b.remove(); if (ban === b) ban = null; }, 650); }, 3400);
  }

  let talk = null, talkTimer = 0;
  /** somebody speaks: a line of text at the bottom, long enough to read */
  function speak(name, line) { talk?.remove(); clearTimeout(talkTimer); const b = (talk = add('talk')); b.setAttribute('role', 'status'); b.innerHTML = `<b>${esc(name)}</b><p>${esc(line)}</p>`; talkTimer = setTimeout(() => { b.classList.add('out'); talkTimer = setTimeout(() => b.remove(), 500); }, 3000 + 55 * line.length); }

  /* ================================================================ screens */
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  let screenEl = null, current = null, stack = [], picked = null, focusSkill = null, summary = { name: '', time: 0, kills: 0, xp: 0, gold: 0 }, dialog = null, tipEl = null, kbd = false, tip = 0;
  const gem = (it) => (it.element ? `<b class="el" style="--e:${ELEMENTS[it.element].color}" title="${ELEMENTS[it.element].name}"></b>` : '');
  /** 'epic lightning axe', 'rare helm' */
  const kindText = (it) => `${it.rarity} ${it.slot === 'weapon' ? `${it.element ? ELEMENTS[it.element].name.toLowerCase() + ' ' : ''}${WEAPONS[it.kind].name.toLowerCase()}` : SLOT_NAME[it.slot].toLowerCase()}`;
  const btn = (act, label, cls = '', extra = '') => `<button class="btn ${cls}" data-act="${act}" ${extra}>${label}</button>`;
  const head = (title, right = '') => `<div class="head"><h2>${title}</h2>${right}<button class="close" data-act="back" aria-label="Close">${svg('close')}</button></div>`;
  const purse = () => `<span class="purse"><i>${svg('coin')}</i>${fmt(rpg.gold)}</span>`;
  const preview = () => (rpg.active ? { level: rpg.level, progress: rpg.progress } : rpg.savePreview?.()) || null;
  const levelInfo = (i) => ({ ...LEVELS[i], ...(G.level && G.levelIndex === i ? { name: G.level.name || LEVELS[i].name } : {}) });

  const VIEW = {
    title() {
      const s = rpg.savePreview?.(), menu = (act, label, note = '') => `<button data-act="${act}">${label}${note ? `<small>${esc(note)}</small>` : ''}</button>`;
      return `<div class="screen title"><h1 class="logo"><span>LUMEN</span><span>ASCENT</span></h1>${RULE}<nav class="menu">
        ${s ? menu('continue', 'Continue', `Level ${s.level}, ${LEVELS[s.progress.unlockedLevel].name}`) : ''}${menu('newgame', 'New game')}${s ? menu('go:levelselect', 'Level select') : ''}${menu('go:settings', 'Settings')}${menu('go:controls', 'Controls')}</nav></div>`;
    },
    levelselect() {
      const p = preview()?.progress || { unlockedLevel: 0, cleared: [] };
      return `<div class="screen scrim"><div class="frame">${head('Level select')}<div class="stages">${LEVELS.map((l, i) => {
        const open = i <= p.unlockedLevel, done = p.cleared.includes(i);
        return `<button class="stage" data-act="level:${i}" ${open ? '' : 'disabled'}><span class="art">${landscape(l.art, 400, 500)}</span>${open ? '' : `<span class="lock">${svg('lock')}</span>`}<span class="txt"><h3>${esc(l.name)}</h3><p>${esc(l.sub)}</p><p class="${done ? 'done' : 'muted'}">${done ? 'Cleared' : open ? 'Open' : `Clear level ${i} to unlock`}</p></span></button>`;
      }).join('')}</div></div></div>`;
    },
    loading() {
      const l = levelInfo(G.levelIndex || 0);
      return `<div class="screen loading"><div class="art">${landscape(l.art, 1600, 900)}</div><div class="txt"><h2>${esc(l.name)}</h2><p class="sub">${esc(l.sub)}</p><p class="tip">${esc(TIPS[tip])}</p><div class="loadbar" role="progressbar" aria-valuemin="0" aria-valuemax="100"><i></i></div><p class="muted load"></p></div></div>`;
    },
    pause: () => `<div class="screen scrim"><div class="frame"><div class="column"><h2>Paused</h2>${btn('resume', 'Resume', 'main')}${btn('go:inventory', 'Inventory')}${btn('go:skills', 'Skills')}${btn('go:settings', 'Settings')}${btn('go:controls', 'Controls')}${btn('beacon', 'Return to last beacon')}${btn('quit', 'Quit to title')}</div></div></div>`,
    settings() {
      const s = G.settings, range = (k, label, min, max, step, f) => `<label class="set"><span>${label}</span><input type="range" data-set="${k}" min="${min}" max="${max}" step="${step}" value="${+s[k]}" style="--v:${((s[k] - min) / (max - min)) * 100}%"><output>${f(s[k])}</output></label>`;
      const seg = (k, label, opts) => `<div class="set" role="radiogroup" aria-label="${label}"><span>${label}</span><div class="seg">${opts.map(([v, t]) => `<button role="radio" aria-checked="${s[k] === v}" data-act="set:${k}:${v}">${t}</button>`).join('')}</div></div>`;
      return `<div class="screen scrim"><div class="frame settings">${head('Settings')}
        ${seg('quality', 'Graphics quality', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']])}
        ${range('master', 'Master volume', 0, 1, 0.05, pct)}${range('music', 'Music', 0, 1, 0.05, pct)}${range('sfx', 'Effects', 0, 1, 0.05, pct)}
        ${range('sensitivity', 'Look sensitivity', 0.2, 3, 0.1, (v) => (+v).toFixed(1))}
        ${seg('invertY', 'Invert vertical look', [[false, 'Off'], [true, 'On']])}${seg('shake', 'Screen shake', [[false, 'Off'], [true, 'On']])}
        <div class="foot">${btn('back', 'Done', 'main')}</div></div></div>`;
    },
    controls: () => `<div class="screen scrim"><div class="frame">${head('Controls')}<div class="keys">${CONTROLS.map(([n, k]) => `<div><span>${n}</span><span>${k.split('|').map((x) => (x[0] === '@' ? `<span class="muted">${x.slice(1)}</span>` : x.split(' ').map((y) => `<kbd>${y}</kbd>`).join(''))).join('')}</span></div>`).join('')}</div><p class="muted" style="margin-top:1rem">A gamepad works too. If the browser does not capture the mouse, drag to look around.</p></div></div>`,
    inventory() {
      const s = rpg.stats, pos = { helm: 'left:0;top:0', chest: 'left:0;top:11.4rem', boots: 'left:0;top:22.8rem', amulet: 'right:0;top:0', gloves: 'right:0;top:11.4rem', weapon: 'right:0;top:22.8rem' };
      const skin = rpg.skins.find((k) => k.id === rpg.skin), junk = rpg.inventory.filter((i) => i.rarity === 'common');
      const row = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
      return `<div class="screen scrim"><div class="frame">${head('Inventory', `${btn('swap:skills', 'Skills', 'small')}${purse()}`)}<div class="inv">
        <section><div class="doll"><div class="figure"></div>${SLOTS.map((k) => { const it = rpg.equipment[k]; return `<button class="slot ${it ? `has r-${it.rarity}` : ''} ${it && it.id === picked ? 'picked' : ''}" style="${pos[k]}" data-slot="${k}" data-key="s${k}" data-act="item" ${it ? `data-item="${esc(it.id)}"` : ''} aria-label="${SLOT_NAME[k]}: ${it ? esc(it.name) : 'empty'}">${it ? gearIc(it) + gem(it) : ic(slotIcon(k), 'ghost')}</button>`; }).join('')}</div>
          <h3 style="margin-top:1rem">Light</h3><div class="skins" role="radiogroup" aria-label="Skin">${rpg.skins.map((k) => `<button class="swatch ${k.id}" style="--c:${esc(k.color)}" role="radio" aria-checked="${k.id === rpg.skin}" aria-disabled="${!k.unlocked}" data-key="k${k.id}" data-act="skin:${k.id}" aria-label="${esc(k.name)}">${k.unlocked ? '' : ic('lock', 'lk')}</button>`).join('')}</div><p class="skinnote muted">${esc(skin.name)}. ${esc(skin.desc)}</p></section>
        <section><div class="between"><h3>Pack</h3><span class="muted">${rpg.inventory.length} of ${rpg.maxInventory}</span></div><div class="grid">${Array.from({ length: rpg.maxInventory }, (_, i) => {
          const it = rpg.inventory[i]; if (!it) return '<div class="pk"><div class="cell"></div></div>';
          const cur = rpg.equipment[it.slot], up = better(it, cur);
          return `<div class="pk"><button class="cell has r-${it.rarity} ${it.id === picked ? 'picked' : ''}" data-key="c${i}" data-act="item" data-item="${esc(it.id)}" aria-label="${esc(it.name)}">${gearIc(it)}${gem(it)}${up ? ic('up', 'up') : ''}${it.fresh ? '<span class="new"></span>' : ''}<span class="lv">${it.level}</span></button><button class="sellb" data-key="v${i}" data-act="sellnow:${esc(it.id)}" aria-label="Sell ${esc(it.name)} for ${it.value} gold" title="Sell">${svg('coin')}${fmt(it.value)}</button></div>`;
        }).join('')}</div>
          <div class="packhint"><p class="muted">Double-click or drag an item onto its slot to wear it.</p>${rpg.inventory.length ? btn('sellall', 'Sell all', 'small') : ''}</div>
          <div class="packfoot"><i class="flask">${svg('potion')}</i><span>${rpg.potions} of ${rpg.maxPotions} potions</span>${btn('potion', `Buy one<i class="coin">${svg('coin')}</i>${rpg.potionCost()}`, 'small', rpg.gold < rpg.potionCost() || rpg.potions >= rpg.maxPotions ? 'disabled' : '')}${junk.length ? btn('junk', `Sell ${junk.length} common`, 'small') : ''}</div></section>
        <section><div class="between"><h3>Level ${rpg.level}</h3><span class="muted">${rpg.level >= MAX_LEVEL ? 'Highest level' : `${fmt(rpg.xp)} of ${fmt(rpg.xpNext)} XP`}</span></div><div class="xprow"><i style="width:${rpg.level >= MAX_LEVEL ? 100 : (rpg.xp / rpg.xpNext) * 100}%"></i></div>
          <div class="between"><h3>Attributes</h3><span class="${rpg.points ? 'pts' : 'muted'}">${rpg.points} to spend</span></div>
          ${ATTR_INFO.map(([k, n, d]) => `<div class="attr"><div><b>${n}</b><small>${d}</small></div><span>${rpg.attrs[k]}</span><button class="plus" data-key="a${k}" data-act="attr:${k}" aria-label="Raise ${n}" ${rpg.points ? '' : 'disabled'}>+</button></div>`).join('')}
          <dl class="stats">${row('Attack', fmt(s.attack))}${row('Life', fmt(s.maxHp))}${row('Armour', `${fmt(s.armor)} (${Math.round(rpg.reduction * 100)}% less damage)`)}${row('Critical chance', pct1(s.critChance))}${row('Critical damage', `${Math.round(s.critDamage * 100)}%`)}${row('Life steal', pct1(s.lifesteal))}${row('Energy', `${fmt(s.maxEnergy)}, ${s.energyRegen.toFixed(1)} per second`)}${row('Stamina', `${fmt(s.maxStamina)}, ${s.staminaRegen.toFixed(1)} per second`)}${row('Move speed', `${Math.round(s.speed * 100)}%`)}</dl>${Object.keys(SETS).filter((id) => rpg.setCount(id) > 1).map((id) => { const t = SETS[id], n = rpg.setCount(id); return `<p class="setline" style="--s:${t.color}"><b>${t.name} ${n} of 6</b> ${t.tiers.filter((q) => n >= q.n).map((q) => esc(q.text.split(':')[0])).join(', ')}</p>`; }).join('')}</section>
      </div></div></div>`;
    },
    skills() {
      const X = (s) => 6.4 + s.col * 10.2, Y = (s) => [4.2, 13, 21.5][s.row];
      return `<div class="screen scrim"><div class="frame">${head('Skills', `${btn('swap:inventory', 'Inventory', 'small')}<span class="${rpg.skillPoints ? 'pts' : 'muted'}">${rpg.skillPoints} skill point${rpg.skillPoints === 1 ? '' : 's'}</span>${purse()}`)}<div class="trees">${BRANCHES.map((b) => {
        const list = rpg.skills.filter((s) => s.branch === b.id);
        const line = (a, s) => `<path d="M${X(a)} ${Y(a) + 6.7}L${X(s)} ${Y(s) + 0.15}" stroke="${a.rank ? 'var(--lumen)' : '#47525c'}" stroke-width="${a.rank ? 0.14 : 0.09}"/>`;
        return `<section class="tree"><div class="tname"><h3>${b.name}</h3><p class="muted">${rpg.branchPoints(b.id)} spent</p></div><svg class="lines" viewBox="0 0 23 29" fill="none">${list.filter((s) => s.requires).map((s) => line(rpg.skills.find((q) => q.id === s.requires), s)).join('')}</svg>${list.map((s) => `<button class="node ${s.rank ? 'own' : ''} ${rpg.canLearn(s.id).ok ? 'can' : ''} ${s.branchPoints ? 'cap' : ''}" style="left:${X(s)}rem;top:${Y(s)}rem" data-key="n${s.id}" data-act="learn:${s.id}" data-skill="${s.id}"><span class="gem">${ic(s.icon, '')}</span><span class="nm">${esc(s.name)}</span><span class="pips">${Array.from({ length: s.maxRank }, (_, i) => `<i class="${i < s.rank ? 'on' : ''}"></i>`).join('')}</span></button>`).join('')}</section>`;
      }).join('')}</div><div class="abil3">${Object.values(rpg.abilities).map((a) => { const cost = rpg.upgradeCost(a.id), next = UPGRADES[a.id][a.rank];
        return `<div class="abcard ${a.unlocked ? '' : 'off'}" data-ability="${a.id}"><span class="gem">${ic(a.icon)}</span><div><b>${esc(a.name)}</b><span class="pips">${UPGRADES[a.id].map((_, i) => `<i class="${i < a.rank ? 'on' : ''}"></i>`).join('')}</span><p class="muted">${a.unlocked ? (a.id === 'aegis' ? `Absorbs ${a.shield}` : `${Math.round(a.mult * 100)}% damage`) + `, ${a.cost} energy, ${a.cooldown} s` : `Unlocks at level ${a.unlockLevel}`}</p><p>${next ? `Next: ${esc(next)}` : 'Fully upgraded.'}</p></div>${next ? btn(`upgrade:${a.id}`, `Upgrade<i class="coin">${svg('coin')}</i>${fmt(cost)}`, 'small', `data-key="u${a.id}" aria-label="Upgrade ${esc(a.name)} for ${cost} gold" ${a.unlocked && rpg.gold >= cost ? '' : 'disabled'}`) : ''}</div>`; }).join('')}</div><div class="skillfoot">${skillFoot()}</div></div></div>`;
    },
    merchant() {
      const stakes = [...new Set([25, 100, 500].filter((n) => n < rpg.gold))], pc = (n) => `${Math.round(n * 100)}%`, cost = rpg.boxCost(), empty = 1 - BOX.reduce((n, [, p]) => n + p, 0);
      const tabs = `<div class="seg tabs" role="tablist">${[['shop', 'Shop'], ['gamble', 'Gamble'], ['vault', 'Vault']].map(([k, t]) => `<button role="tab" aria-checked="${counter === k}" aria-selected="${counter === k}" data-key="t${k}" data-act="counter:${k}">${t}</button>`).join('')}</div>`;
      const top = `<div class="screen scrim"><div class="frame">${head('Wandering merchant', tabs + purse())}<p class="deal ${deal.kind || ''}" role="status" data-n="${deal.n || 0}">${esc(deal.text || (counter === 'shop' ? 'Everything here is honestly found. New goods on every mountain.' : counter === 'vault' ? 'You look like someone with more gold than sense. Come closer.' : 'Gold for wonders, traveller. No promises, no refunds.'))}</p>`;
      if (counter === 'shop') return `${top}<div class="wares">${rpg.stock.map((it) => { const price = rpg.price(it), main = it.stats.attack && it.slot === 'weapon' ? 'attack' : it.stats.armor ? 'armor' : Object.keys(it.stats)[0], up = better(it, rpg.equipment[it.slot]);
        return `<section class="ware r-${it.rarity}"><div class="cell has r-${it.rarity}" data-item="${esc(it.id)}">${gearIc(it)}${gem(it)}${up ? ic('up', 'up') : ''}</div><div><h3>${esc(it.name)}</h3><p class="muted">${cap(kindText(it))}, level ${it.level}</p><p>${STAT_INFO[main].label} ${statText(main, it.stats[main])}${it.element ? `. ${ELEMENTS[it.element].note}` : it.kind ? `. ${WEAPONS[it.kind].note}` : ''}</p>${it.set ? `<p style="color:${SETS[it.set].color}">${SETS[it.set].name} set, you wear ${rpg.setCount(it.set)} of 6</p>` : ''}</div>${btn(`buy:${esc(it.id)}`, `Buy<i class="coin">${svg('coin')}</i>${fmt(price)}`, 'small', `data-key="b${esc(it.id)}" ${rpg.gold < price ? 'disabled' : ''}`)}</section>`; }).join('') || '<p class="muted">Sold out. You have a good eye.</p>'}</div>
        <div class="packfoot"><i class="flask">${svg('potion')}</i><span>${rpg.potions} of ${rpg.maxPotions} potions</span>${btn('potion', `Buy one<i class="coin">${svg('coin')}</i>${rpg.potionCost()}`, 'small', rpg.gold < rpg.potionCost() || rpg.potions >= rpg.maxPotions ? 'disabled' : '')}<span class="muted">Pack ${rpg.inventory.length} of ${rpg.maxInventory}</span></div></div></div>`;
      if (counter === 'vault') { const price = (act, label, n, cls = '') => btn(act, `${label}<i class="coin">${svg('coin')}</i>${fmt(n)}`, cls, rpg.gold < n ? 'disabled' : ''), oc = rpg.offeringCost();
        return `${top}<div class="trade vault">
        <section><h3 class="r-mythic">Blood forge</h3><p class="muted">A red piece for a slot that has none, five affixes and the strongest there is.</p><dl class="stats"><dt>Every red piece worn</dt><dd>+${pc(RED_DAMAGE)} damage</dd><dt>You wear</dt><dd>${rpg.reds} of 6</dd></dl>${price('forge', 'Forge one', rpg.forgeCost(), 'main')}</section>
        <section><h3>Offering to the light</h3><p class="muted">The gold is gone. The strength stays, whatever you wear.</p><dl class="stats"><dt>Each offering</dt><dd>+1% attack and life</dd><dt>Offered so far</dt><dd>${rpg.offerings} of 25</dd></dl>${oc ? price('offer', 'Burn gold', oc) : '<p>The light is satisfied.</p>'}</section>
        ${rpg.skins.filter((k) => k.gold).map((k) => `<section><div class="between"><h3>${esc(k.name)}</h3><span class="swatch" style="--c:${esc(k.color)}"></span></div><p class="muted">${esc(k.desc)}</p>${k.unlocked ? '<p>Yours. Wear it from the inventory.</p>' : price(`skinbuy:${k.id}`, 'Buy the skin', k.gold)}</section>`).join('')}</div></div></div>`; }
      return `${top}<div class="trade">
        <section><h3>Mystery box</h3><p class="muted">Could be a legend. Could be dust.</p><dl class="stats">${BOX.map(([k, p]) => `<dt class="r-${k}">${{ potion: 'Two potions', gold: 'Some gold' }[k] || `${k[0].toUpperCase()}${k.slice(1)} item`}</dt><dd>${pc(p)}</dd>`).join('')}<dt>Nothing</dt><dd>${pc(empty)}</dd></dl>${btn('box', `Open one<i class="coin">${svg('coin')}</i>${fmt(cost)}`, 'main', rpg.gold < cost ? 'disabled' : '')}</section>
        <section><h3>Double or nothing</h3><p class="muted">Offer gold and he throws a coin.</p><dl class="stats"><dt>Twice your gold</dt><dd>${pc(WAGER.double)}</dd><dt>Five times your gold</dt><dd>${pc(WAGER.jackpot)}</dd><dt>You lose it</dt><dd>${pc(1 - WAGER.double - WAGER.jackpot)}</dd></dl>${stakes.map((n) => btn(`wager:${n}`, `Offer ${fmt(n)}`)).join('')}${btn('allin', `Offer everything, ${fmt(rpg.gold)}`, '', rpg.gold < 1 ? 'disabled' : '')}</section></div></div></div>`;
    },
    death: () => `<div class="screen death"><h2>Your light fades</h2><div class="column">${btn('respawn', 'Rise at the last beacon', 'main')}${btn('quit', 'Quit to title')}</div></div>`,
    levelcomplete: () => won(summary.name || levelInfo(G.levelIndex || 0).name, 'The guardian has fallen. The way up is open.', `${btn('next', 'Climb on', 'main')}${btn('go:inventory', 'Inventory')}${btn('go:skills', 'Skills')}${btn('quit', 'Quit to title')}`),
    victory: () => won('The summit is yours', 'The devourer of dragons is dead, and the first light burns all the way down to the bottom of the world. Return to any level with your gear, your skills and the Prism skin.', btn('quit', 'Return to title', 'main')),
  };
  const pct = (v) => `${Math.round(v * 100)}%`, pct1 = (v) => `${+(v * 100).toFixed(1)}%`;
  function won(title, sub, buttons) {
    const s = summary, notes = [];
    if (rpg.points) notes.push(`${rpg.points} attribute points to spend`); if (rpg.skillPoints) notes.push(`${rpg.skillPoints} skill point${rpg.skillPoints > 1 ? 's' : ''} to spend`);
    const cell = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
    return `<div class="screen won"><h2>${esc(title)}</h2><p class="sub">${esc(sub)}</p>${RULE}<dl class="tally">${cell('Time', clock(s.time))}${cell('Enemies slain', fmt(s.kills || 0))}${cell('Experience', fmt(s.xp || 0))}${cell('Gold', fmt(s.gold || 0))}${cell('Level', rpg.level)}</dl>${notes.length && current !== 'victory' ? `<p class="notes">${notes.join(', ')}</p>` : ''}<div class="row">${buttons}</div></div>`;
  }
  function skillFoot() {
    const s = rpg.skills.find((k) => k.id === focusSkill);
    const spent = rpg.skills.some((k) => k.rank) || Object.values(rpg.attrs).some((v) => v > 5);
    const reset = btn('respec', `Reset all points<i class="coin">${svg('coin')}</i>${rpg.respecCost()}`, 'small', !spent || rpg.gold < rpg.respecCost() ? 'disabled' : '');
    if (!s) return `<p class="muted">Skill points come with every level. Gold makes your four abilities stronger.</p>${reset}`;
    const c = rpg.canLearn(s.id);
    return `<div><h3>${esc(s.name)} <span class="muted" style="font:1rem var(--body)">rank ${s.rank} of ${s.maxRank}</span></h3><p>${esc(s.desc)}</p><p class="${c.ok ? 'up-c' : 'muted'}">${c.ok ? 'Select to learn for 1 skill point' : esc(c.why)}</p></div>${reset}`;
  }
  /** rough usefulness, only for the green arrow in the pack */
  const W = { attack: 3, armor: 1, maxHp: 0.35, critChance: 250, critDamage: 25, speed: 60, lifesteal: 500, maxEnergy: 0.15, energyRegen: 2, maxStamina: 0.1, staminaRegen: 0.5 };
  const score = (it) => { let n = it.element ? 8 + it.level : 0; for (const k in it.stats) n += it.stats[k] * (W[k] || 0); return n; };
  const better = (it, cur) => !cur || score(it) > score(cur) * 1.02;

  /* ---------- item tooltip ---------- */
  const setInfo = (id) => { const s = SETS[id], n = rpg.setCount(id); return `<div class="set" style="--s:${s.color}"><b>${s.name} set, ${n} of 6 worn</b>${s.tiers.map((t) => `<p class="${n >= t.n ? 'on' : ''}"><i>${t.n}</i>${esc(t.text)}</p>`).join('')}</div>`; };
  const findItem = (id) => rpg.inventory.find((i) => i.id === id) || rpg.stock.find((i) => i.id === id) || SLOTS.map((s) => rpg.equipment[s]).find((i) => i && i.id === id);
  function showTip(id, anchor, pinned) {
    const it = findItem(id); hideTip(); if (!it || !anchor || !screenEl) return;
    const worn = rpg.equipment[it.slot]?.id === it.id, cur = worn ? null : rpg.equipment[it.slot];
    if (it.fresh) { it.fresh = false; $('.new', anchor)?.remove(); }
    const main = { weapon: 'attack' }[it.slot] || (it.stats.armor ? 'armor' : null), keys = Object.keys(it.stats).sort((a, b) => (b === main) - (a === main));
    const diff = worn ? [] : rpg.compare(it), cost = rpg.temperCost(it);
    tipEl = add(`tip-pop r-${it.rarity} ${pinned ? 'pinned' : ''}`, screenEl);
    tipEl.innerHTML = `<h3>${esc(it.name)}${it.plus ? ` +${it.plus}` : ''}</h3><p class="kind">${cap(kindText(it))}, level ${it.level}</p>${it.kind ? `<p class="trait">${WEAPONS[it.kind].note}.${it.element ? ` <span style="color:${ELEMENTS[it.element].color}">${ELEMENTS[it.element].note}.</span>` : ''}</p>` : ''}
      <ul>${keys.map((k) => `<li class="${k === main ? 'big' : ''}"><span>${STAT_INFO[k].label}</span><span>${statText(k, it.stats[k], k !== main)}</span></li>`).join('')}</ul>
      ${worn ? '' : `<div class="vs"><p class="muted">${cur ? `Compared with ${esc(cur.name)}` : 'Nothing worn in this slot'}</p><ul>${!cur ? '' : diff.map((d) => `<li><span>${STAT_INFO[d.stat].label}</span><span class="${d.delta > 0 ? 'up-c' : 'down-c'}">${statText(d.stat, d.delta, true)}</span></li>`).join('') || '<li class="muted">No difference</li>'}</ul></div>`}
      ${it.set ? setInfo(it.set) : ''}<p class="lore">${esc(it.desc)}</p>
      ${pinned ? `<div class="acts">${btn(worn ? 'unequip' : 'equip', worn ? 'Unequip' : 'Equip', 'small main', 'data-key="tEquip"')}${it.plus < MAX_TEMPER ? btn('temper', `Temper<i class="coin">${svg('coin')}</i>${cost}`, 'small', `data-key="tTemper" ${rpg.gold < cost ? 'disabled' : ''}`) : ''}${worn ? '' : btn('sell', `Sell<i class="coin">${svg('coin')}</i>${it.value}`, 'small', 'data-key="tSell"')}</div>` : current === 'merchant' ? '' : `<p class="hint">${worn ? 'Click for options' : 'Click for options, double-click to equip'}</p>`}`;
    const a = anchor.getBoundingClientRect(), t = tipEl.getBoundingClientRect(), m = rem * 0.6;
    let x = a.right + m; if (x + t.width > innerWidth - m) x = a.left - m - t.width;
    tipEl.style.left = clamp(x, m, Math.max(m, innerWidth - t.width - m)) + 'px'; tipEl.style.top = clamp(a.top - m, m, Math.max(m, innerHeight - t.height - m)) + 'px';
  }
  function hideTip() { tipEl?.remove(); tipEl = null; }
  const anchorOf = (id) => id && screenEl?.querySelector(`[data-item="${CSS.escape(id)}"]`);

  /* ---------- rendering ---------- */
  function render(keepFocus) {
    const key = keepFocus && document.activeElement?.dataset?.key;
    hideTip(); screenEl?.remove(); screenEl = null;
    if (!VIEW[current]) return;
    const t = document.createElement('template'); t.innerHTML = VIEW[current]().trim(); screenEl = t.content.firstElementChild;
    if (keepFocus) screenEl.style.animation = 'none';
    root.insertBefore(screenEl, toasts);
    if (current === 'inventory') $('.figure', screenEl).append(portrait);
    if (current === 'inventory' && picked) { if (findItem(picked)) showTip(picked, anchorOf(picked), true); else picked = null; }
    const f = (key && screenEl.querySelector(`[data-key="${CSS.escape(key)}"]:not(:disabled)`)) || (!keepFocus && first());
    if (f) f.focus({ preventScroll: true });
  }
  const portrait = document.createElement('canvas'); portrait.setAttribute('role', 'img'); portrait.setAttribute('aria-label', 'Your hero. Drag to turn.'); // outlives the redraws, so it never blinks
  const first = () => { for (const q of ['.menu button', '.seg [aria-checked=true]', '.btn.main', '.stage:not(:disabled)', '.cell.has', '.slot', '.node.can', '.node', '.btn', '.close']) { const f = screenEl?.querySelector(q); if (f) return f; } return null; };
  function open(name) { // navigation inside the menus, remembers the way back
    stack.push(current); set(name);
  }
  function set(name) {
    closeDialog(); endShow(); if (name === 'inventory') G.preview?.face(); current = name; picked = null; focusSkill = null; const isHud = name === 'hud';
    if (name === 'loading') tip = (tip + 1 + Math.floor(Math.random() * (TIPS.length - 1))) % TIPS.length;
    hud.hidden = !isHud; toasts.classList.toggle('menu', !isHud);
    if (!isHud) for (const t of [...live]) if (t.el.classList.contains('loot') || t.key === 'gold') dropToast(t, true);
    if (isHud) { shown.delete('cam'); document.activeElement?.blur?.(); }
    if (!isHud && ban && name !== null) { ban.remove(); ban = null; }
    render(false);
  }
  function show(name) { stack = []; if (name === 'title') { target = null; hide('tg', H.target, true); } set(name === undefined ? null : name); }
  function leave(event, was = current) { // tell the game; if it resumed play without showing the HUD, do it here
    E.emit(event, {}); if (current === was && G.state === 'playing') show('hud');
  }
  function back() {
    if (show3d) return skipShow();
    if (dialog) return closeDialog();
    if (current === 'inventory' && picked) { const k = anchorOf(picked); picked = null; hideTip(); k?.classList.remove('picked'); k?.focus(); return; }
    if (stack.length) return set(stack.pop());
    if (current === 'pause') leave('ui:resume'); else if (current === 'inventory' || current === 'skills' || current === 'settings' || current === 'controls' || current === 'merchant') leave('ui:closepanel'); else if (current === 'levelselect') set('title');
  }
  function confirm(title, body, yes, fn) {
    closeDialog(); const from = document.activeElement; dialog = add('dialog'); dialog.fn = fn; dialog.from = from;
    dialog.innerHTML = `<div class="frame" role="alertdialog" aria-label="${esc(title)}"><div class="column"><h2>${esc(title)}</h2><p>${esc(body)}</p><div class="row">${btn('no', 'Cancel')}${btn('yes', yes, 'main')}</div></div></div>`;
    $('[data-act=no]', dialog).focus();
  }
  function closeDialog() { if (!dialog) return; const d = dialog; dialog = null; d.remove(); d.from?.isConnected && d.from.focus(); }

  /* ---------- actions ---------- */
  const click = () => G.audio?.play?.('ui_click');
  function setSetting(k, v) { G.settings[k] = v; E.emit('ui:settings', { settings: G.settings }); }
  function act(name, el) {
    const [a, b, c] = name.split(':');
    switch (a) {
      case 'go': open(b); break;
      case 'swap': set(b); break;
      case 'back': deal = {}; back(); break;
      case 'resume': leave('ui:resume'); break;
      case 'continue': E.emit('ui:continue', {}); break;
      case 'newgame': if (rpg.hasSave()) confirm('Start over?', 'A new game replaces your saved hero. Skins you have unlocked are kept.', 'Start over', () => E.emit('ui:newgame', {})); else E.emit('ui:newgame', {}); break;
      case 'level': if (!rpg.active) rpg.load(); E.emit('ui:startlevel', { index: +b }); break;
      case 'quit': E.emit('ui:quit', {}); break;
      case 'respawn': leave('ui:respawn'); break;
      case 'beacon': confirm('Return to the beacon?', 'Fallen enemies on this level will rise again.', 'Return', () => leave('ui:respawn')); break;
      case 'next': E.emit('ui:nextlevel', {}); break;
      case 'yes': { const f = dialog?.fn; closeDialog(); f?.(); break; }
      case 'no': closeDialog(); break;
      case 'set': { const v = b === 'quality' ? c : c === 'true'; setSetting(b, v); for (const o of el.parentElement.children) o.setAttribute('aria-checked', o === el); break; }
      case 'attr': rpg.spendPoint(b); break;
      case 'skin': if (!rpg.setSkin(b)) { const s = rpg.skins.find((k) => k.id === b); $('.skinnote', screenEl).textContent = `${s.name}. ${s.lock || 'Locked'}.`; } else render(true); break;
      case 'learn': focusSkill = b; if (rpg.learn(b)) queueMicrotask(() => shine(`.node[data-skill=${b}]`)); else skillHover(b); break; // after the redraw that learning queues
      case 'respec': confirm('Reset all points?', `Every attribute and skill point is returned for ${rpg.respecCost()} gold.`, 'Reset', () => rpg.respec()); break;
      case 'potion': rpg.buyPotion(); break;
      case 'counter': counter = b; deal = {}; render(true); break;
      case 'buy': { const it = rpg.stock.find((i) => i.id === b); if (it && rpg.buy(b)) say(`${it.name} is yours.`, 'win'); else if (it) say('Your pack is full.', 'lose'); break; }
      case 'upgrade': if (rpg.upgradeAbility(b)) queueMicrotask(() => shine(`[data-ability=${b}]`)); break;
      case 'box': { const r = rpg.openBox(); if (r) openBox(r, () => say(r.kind === 'empty' ? 'Dust and an old button. Better luck next time.' : r.kind === 'gold' ? `${fmt(r.gold)} gold was inside.` : r.kind === 'potion' ? 'Two potions, still warm.' : `${r.item.name}, ${r.item.rarity}.`, r.kind === 'empty' ? 'lose' : 'win')); break; }
      case 'wager': wager(+b); break;
      case 'forge': { const it = rpg.forge(); if (it) { ping('loot_legendary'); say(`${it.name}. It is still hot.`, 'win'); } else say('Your pack is full.', 'lose'); break; }
      case 'offer': if (rpg.offer()) { ping('skill_learn'); say(`The light takes it. ${rpg.offerings}% stronger, for good.`, 'win'); } break;
      case 'skinbuy': if (rpg.buySkin(b)) { ping('loot_legendary'); say('It fits as if it had been waiting.', 'win'); } break;
      case 'allin': confirm('Offer all your gold?', `If the coin falls wrong, all ${fmt(rpg.gold)} gold is gone.`, 'Offer it', () => wager(rpg.gold)); break;
      case 'sellall': { const all = [...rpg.inventory]; confirm('Sell everything in the pack?', `${all.length} item${all.length === 1 ? '' : 's'} for ${fmt(all.reduce((n, it) => n + it.value, 0))} gold. What you wear stays on.`, 'Sell all', () => { picked = null; for (const it of all) rpg.sell(it); render(true); }); break; }
      case 'junk': for (const i of rpg.inventory.filter((q) => q.rarity === 'common')) rpg.sell(i); break;
      case 'item': {
        const id = el.dataset.item, twice = id && id === lastPick.id && performance.now() - lastPick.t < 420; lastPick = { id, t: performance.now() };
        if (twice) { lastPick = {}; picked = null; swap(id); break; }
        if (picked) { anchorOf(picked)?.classList.remove('picked'); }
        if (!id || id === picked) { picked = null; hideTip(); break; }
        picked = id; el.classList.add('picked'); showTip(id, el, true); if (kbd) $('.btn', tipEl)?.focus(); break;
      }
      case 'equip': case 'unequip': { const id = picked; picked = null; swap(id); break; }
      case 'temper': { const it = findItem(picked); if (it) rpg.temper(it); break; }
      case 'sellnow': { const it = findItem(b); if (!it) break; picked = null; if (RARITIES.indexOf(it.rarity) > 2) confirm('Sell it?', `${it.name} is ${it.rarity}. The merchant pays ${fmt(it.value)} gold.`, 'Sell', () => rpg.sell(it)); else rpg.sell(it); break; }
      case 'sell': { const it = findItem(picked); picked = null; if (it) rpg.sell(it); break; }
    }
  }
  /** Wear an item from the pack, or take off a worn one. */
  function swap(id) {
    const it = findItem(id); if (!it) return;
    if (rpg.equipment[it.slot]?.id !== id) rpg.equip(it); else if (!rpg.unequip(it.slot)) toast('Your pack is full.', 'warn');
    render(true);
  }
  let lastPick = {}, counter = 'shop';
  let deal = {}; // the merchant's last answer
  function say(text, kind) { deal = { text, kind, n: (deal.n || 0) + 1 }; if (current === 'merchant') render(true); }
  /** A short show over the screen: plays for T ms, then onEnd reveals the result. Any key or click skips ahead, another one closes it. */
  let show3d = null;
  function play3d(cls, html, T, onEnd, done) {
    endShow(); if (matchMedia('(prefers-reduced-motion: reduce)').matches) T = 200;
    const el = add('show3d ' + cls), s = (show3d = { el, done, ended: false, timer: 0 }); el.innerHTML = html; el.setAttribute('role', 'status'); root.classList.add('busy');
    s.end = () => { s.ended = true; el.classList.add('done'); onEnd(); clearTimeout(s.timer); s.timer = setTimeout(endShow, 2100); }; s.timer = setTimeout(s.end, T);
  }
  function endShow() { const s = show3d; if (!s) return; show3d = null; clearTimeout(s.timer); s.el.remove(); root.classList.remove('busy'); s.done(); }
  function skipShow() { if (!show3d) return; if (show3d.ended) endShow(); else show3d.end(); }
  const ping = (name, o) => G.audio?.play?.(name, o);
  const flecks = (n) => Array.from({ length: n }, (_, i) => `<b style="--a:${(i * 360 / n + Math.random() * 12).toFixed(0)}deg;--d:${(9 + Math.random() * 11).toFixed(1)}rem;--w:${(Math.random() * 0.18).toFixed(2)}s"></b>`).join('');
  function flipCoin(m, stake, done) {
    const rim = Array.from({ length: 13 }, (_, i) => `<i style="transform:translateZ(${(i - 6) * 0.075}rem)"></i>`).join(''), ray = Array.from({ length: 16 }, (_, i) => `<path d="M50 9 53 24H47z" transform="rotate(${i * 22.5} 50 50)"/>`).join('');
    const face = (cls, art) => `<div class="face ${cls}"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" fill="none" stroke="#7a4e12" stroke-width="1.6" stroke-dasharray="2.2 2.2"/><g fill="#7d5212">${art}</g></svg></div>`;
    play3d(`toss ${m === 5 ? 'edge' : m ? 'win' : 'lose'}`, `<div class="glow"></div><div class="flecks">${flecks(26)}</div><div class="air"><div class="coin3">${rim}${face('sun', `<circle cx="50" cy="50" r="17"/><circle cx="50" cy="50" r="12" fill="#f3cd72"/><path d="M50 40l3 7 7 3-7 3-3 7-3-7-7-3 7-3z"/>${ray}`)}${face('skull', '<path fill-rule="evenodd" d="M50 20c-17 0-27 11-27 25 0 9 4 15 10 19v12h34V64c6-4 10-10 10-19 0-14-10-25-27-25zM39 41a7.500 7.500 0 1 1 0 15 7.500 7.500 0 0 1 0-15zm22 0a7.500 7.500 0 1 1 0 15 7.500 7.500 0 0 1 0-15zM50 56l4 8h-8z"/><path d="M36 79h6v7h-6zM47 79h6v7h-6zM58 79h6v7h-6z"/>')}</div></div><div class="shade"></div><p class="verdict"><strong>${m === 5 ? 'On its edge!' : m ? 'Light side up' : 'Skull side up'}</strong><span>${m ? `+${fmt(stake * m)} gold` : `${fmt(stake)} gold lost`}</span></p>`,
      2500, () => { ping(m ? (m === 5 ? 'loot_legendary' : 'loot_rare') : 'ui_error'); if (m) ping('gold'); }, done);
    ping('gold', { volume: 0.5 }); ping('swing', { volume: 0.5 });
  }
  function openBox(r, done) {
    const rare = r.item?.rarity || { gold: 'legendary', potion: 'uncommon', empty: 'common' }[r.kind], wall = (n) => `<div class="w ${n}"><i>?</i></div>`;
    play3d(`crate r-${rare} ${r.kind}`, `<div class="glow"></div><div class="flecks">${flecks(r.kind === 'empty' ? 8 : 30)}</div><div class="prize">${r.item ? gearIc(r.item) : r.kind === 'empty' ? '' : ic(r.kind === 'gold' ? 'coin' : 'potion')}</div><div class="hop"><div class="cube">${['fr', 'bk', 'lf', 'rt', 'bt'].map(wall).join('')}<div class="lid"><div class="w tp"><i>?</i></div>${['lfr', 'lbk', 'llf', 'lrt'].map((n) => `<div class="w ${n}"></div>`).join('')}</div></div></div><p class="verdict"><strong>${r.item ? esc(r.item.name) : { gold: `${fmt(r.gold)} gold`, potion: 'Two potions', empty: 'Dust' }[r.kind]}</strong><span>${r.item ? `${cap(kindText(r.item))}, level ${r.item.level}` : { gold: 'Coins, still warm', potion: 'Red and shining', empty: 'And an old button' }[r.kind]}</span></p>`,
      1900, () => ping(r.item ? 'loot_' + r.item.rarity : r.kind === 'gold' ? 'gold' : r.kind === 'potion' ? 'potion' : 'ui_error'), done);
    ping('chest', { volume: 0.7 });
  }
  function wager(n) { const m = rpg.wager(n); if (m >= 0) flipCoin(m, n, () => say(m === 5 ? `The coin lands on its edge. ${fmt(n * 5)} gold!` : m ? `It falls your way. ${fmt(n * 2)} gold.` : `Wrong side up. ${fmt(n)} gold lost.`, m ? 'win' : 'lose')); }
  /** Burst of light on a skill that was just learned: rays, rings, a glint across the gem and flying sparks. */
  function shine(sel) {
    const n = screenEl?.querySelector(sel); if (!n) return;
    const N = 16, sparks = Array.from({ length: N }, (_, i) => `<b style="--a:${(i * 360 / N + Math.random() * 14).toFixed(0)}deg;--d:${(3.2 + Math.random() * 2.8).toFixed(1)}rem;--w:${(Math.random() * 0.15).toFixed(2)}s"></b>`).join('');
    n.querySelector('.gem').insertAdjacentHTML('beforeend', `<span class="shine"><u></u><em></em><em></em><s></s>${sparks}</span>`); n.classList.add('learned');
  }
  function skillHover(id) { focusSkill = id; const f = screenEl && $('.skillfoot', screenEl); if (f) f.innerHTML = skillFoot(); }

  root.addEventListener('click', (e) => { if (show3d) return skipShow(); if (drag.done) { drag.done = false; return; } const b = e.target.closest?.('[data-act]'); if (!b || b.disabled || (dialog && !dialog.contains(b))) { if (!b && picked && !e.target.closest?.('.tip-pop')) back(); return; } click(); act(b.dataset.act, b); });
  /* drag an item from the pack onto its slot, or a worn one back into the pack; drag the hero to turn it */
  let drag = {};
  root.addEventListener('pointerdown', (e) => {
    drag = {}; if (current !== 'inventory' || dialog || e.button) return;
    if (e.target === portrait) drag = { hero: true, x: e.clientX }; else { const el = e.target.closest?.('.cell[data-item], .slot[data-item]'); if (el) drag = { id: el.dataset.item, el, x: e.clientX, y: e.clientY }; }
  });
  const dropAt = (e) => { const it = findItem(drag.id); return it && document.elementFromPoint(e.clientX, e.clientY)?.closest?.(rpg.equipment[it.slot]?.id === it.id ? '.grid' : `.slot[data-slot=${it.slot}], .figure`); };
  addEventListener('pointermove', (e) => {
    if (drag.hero) { G.preview?.turn((e.clientX - drag.x) * 0.012); drag.x = e.clientX; return; }
    if (!drag.id) return;
    if (!drag.ghost) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 7) return; const it = findItem(drag.id); if (!it) { drag = {}; return; }
      picked = null; hideTip(); drag.ghost = add(`ghostitem cell has r-${it.rarity}`); drag.ghost.innerHTML = gearIc(it) + gem(it); drag.el.classList.add('lifted');
      (rpg.equipment[it.slot]?.id === it.id ? $('.grid', screenEl) : $(`.slot[data-slot=${it.slot}]`, screenEl))?.classList.add('target');
    }
    drag.ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`; screenEl?.querySelector('.target')?.classList.toggle('over', !!dropAt(e));
  });
  const release = (e) => {
    const d = drag; if (!d.ghost) { drag = {}; return; }
    const hit = e.type === 'pointerup' && dropAt(e); d.ghost.remove(); d.el.classList.remove('lifted'); screenEl?.querySelector('.target')?.classList.remove('target', 'over'); drag = { done: true }; setTimeout(() => { drag.done = false; }, 0); // swallows the click that follows
    if (hit) swap(d.id); else ping('ui_click');
  };
  addEventListener('pointerup', release); addEventListener('pointercancel', release);
  root.addEventListener('contextmenu', (e) => e.preventDefault());
  const hover = (e) => {
    const t = e.target.closest?.('[data-item],[data-skill]'); if (!t || drag.ghost) return;
    if (t.dataset.skill) { if (focusSkill !== t.dataset.skill) skillHover(t.dataset.skill); } else if (!picked && (e.type === 'pointerover' || kbd)) showTip(t.dataset.item, t, false);
  };
  root.addEventListener('pointerover', hover); root.addEventListener('focusin', hover);
  root.addEventListener('pointerout', (e) => { const t = e.target.closest?.('[data-item]'); if (t && !picked && !t.contains(e.relatedTarget)) hideTip(); });
  root.addEventListener('pointerdown', () => { kbd = false; root.classList.remove('kbd'); });
  root.addEventListener('input', (e) => {
    const k = e.target.dataset?.set; if (!k) return; const v = +e.target.value; e.target.style.setProperty('--v', ((v - e.target.min) / (e.target.max - e.target.min)) * 100 + '%');
    e.target.nextElementSibling.textContent = k === 'sensitivity' ? v.toFixed(1) : pct(v); setSetting(k, v);
  });

  /* ---------- keyboard and gamepad navigation ---------- */
  const focusables = () => [...(dialog || screenEl)?.querySelectorAll('button:not(:disabled), input') || []].filter((b) => b.offsetParent);
  function move(dx, dy) {
    kbd = true; root.classList.add('kbd');
    const all = focusables(), from = all.includes(document.activeElement) ? document.activeElement : null;
    if (!from) { (dialog ? all[0] : first())?.focus(); return; }
    const c = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, [fx, fy] = c(from);
    let best = null, bd = Infinity;
    for (const el of all) { if (el === from) continue; const [x, y] = c(el), along = (x - fx) * dx + (y - fy) * dy, off = Math.abs((x - fx) * dy) + Math.abs((y - fy) * dx); if (along < 3) continue; const d = along + off * 2.2; if (d < bd) { bd = d; best = el; } }
    best?.focus();
  }
  addEventListener('keydown', (e) => {
    if (!VIEW[current] && !dialog) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const c = e.code; if (/^F\d+$/.test(c)) return;
    e.stopImmediatePropagation(); G.audio?.unlock?.();
    if (current === 'loading') { e.preventDefault(); return; }
    kbd = true; root.classList.add('kbd');
    const range = e.target.type === 'range', bag = !dialog && (current === 'inventory' || current === 'skills'), tab = bag && c === 'Tab' && !e.shiftKey; // Tab opens and closes the inventory; arrows and Shift+Tab move the focus
    if (show3d) { e.preventDefault(); if (!e.repeat) skipShow(); return; }
    if (c === 'Escape' || (c === 'KeyP' && current === 'pause')) { e.preventDefault(); if (!e.repeat) back(); }
    else if (c.startsWith('Arrow')) { if (range && (c === 'ArrowLeft' || c === 'ArrowRight')) return; e.preventDefault(); move(c === 'ArrowRight' ? 1 : c === 'ArrowLeft' ? -1 : 0, c === 'ArrowDown' ? 1 : c === 'ArrowUp' ? -1 : 0); }
    else if (tab && e.repeat) e.preventDefault();
    else if (c === 'Tab' && !tab) {
      e.preventDefault(); const f = focusables(), i = f.indexOf(document.activeElement);
      f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length]?.focus();
    } else if (bag && !e.repeat && (tab || c === 'KeyI' || c === 'KeyK')) {
      e.preventDefault();
      const want = c === 'KeyK' ? 'skills' : 'inventory'; if (current === want) { picked = null; back(); } else set(want);
    } else if ((c === 'Enter' || c === 'Space') && !focusables().includes(document.activeElement)) { e.preventDefault(); move(0, 0); }
  }, true);
  let pad = 0, padAt = 0;
  function pollPad() {
    let g = null; try { g = [...(navigator.getGamepads?.() || [])].find((q) => q?.connected && q.mapping === 'standard'); } catch { /* blocked */ }
    if (!g) return;
    const b = (i) => (g.buttons[i]?.pressed ? 1 : 0), x = g.axes[0] || 0, y = g.axes[1] || 0;
    const bits = b(0) | (b(1) << 1) | ((b(12) || y < -0.6 ? 1 : 0) << 2) | ((b(13) || y > 0.6 ? 1 : 0) << 3) | ((b(14) || x < -0.6 ? 1 : 0) << 4) | ((b(15) || x > 0.6 ? 1 : 0) << 5);
    const now = performance.now(); let hit = bits & ~pad; if (bits & 60 && now - padAt > 320) hit |= bits & 60; pad = bits; if (!hit) return; padAt = now;
    if (current === 'hud' || !VIEW[current] || current === 'loading') return;
    if (show3d) { if (hit & 3) skipShow(); return; }
    if (hit & 4) move(0, -1); if (hit & 8) move(0, 1);
    const r = document.activeElement?.type === 'range' && document.activeElement;
    if (hit & 48) { const d = hit & 32 ? 1 : -1; if (r) { r.value = +r.value + d * r.step; r.dispatchEvent(new Event('input', { bubbles: true })); } else move(d, 0); }
    if (hit & 1) { kbd = true; if (focusables().includes(document.activeElement)) document.activeElement.click(); else move(0, 0); } else if (hit & 2) back();
  }

  /* ================================================================ public API */
  const COLORS = {}; for (const s of rpg.skins) COLORS[s.id] = s.color;
  function tint() { let c = COLORS[rpg.skin] || '#3fe0d0'; if (rpg.skin === 'prism') c = '#d9e4ff'; if (!/^#[0-9a-f]{6}$/i.test(c)) c = '#3fe0d0'; root.style.setProperty('--lumen', c); root.style.setProperty('--lumen-rgb', [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).join(' ')); }
  const ui = {
    show, back,
    get current() { return current; },
    setLoading(frac, t) { if (current !== 'loading') show('loading'); $('.loadbar i', screenEl).style.transform = `scaleX(${clamp(frac || 0)})`; $('.loadbar', screenEl).setAttribute('aria-valuenow', Math.round(clamp(frac || 0) * 100)); if (t != null) $('.load', screenEl).textContent = t; },
    update(dt) { if (current === 'hud') updateHud(dt); else if (current === 'inventory' && portrait.isConnected) G.preview?.draw(portrait, dt); pollPad(); },
    boss(e) {
      if (e === boss) return; boss = e || null; hide('bb', H.boss, !boss); if (!boss) return;
      target = null; hide('tg', H.target, true); H.bossName.textContent = boss.name || 'Guardian'; H.boss.classList.remove('enraged');
      H.bossBar.querySelectorAll('.notch').forEach((n) => n.remove());
      for (const f of Array.isArray(boss.def?.thresholds) ? boss.def.thresholds : [2 / 3, 1 / 3]) { const n = document.createElement('i'); n.className = 'notch'; n.style.cssText = `left:${f * 100}%;right:auto`; H.bossBar.append(n); }
      banner(boss.name || 'Guardian', BOSS_TITLE[boss.type] || '');
    },
    prompt(t, key = 'E') { hide('pr', H.prompt, !t); if (t) { text('prt', H.promptText, t); text('prk', H.promptKey, key); } },
    toast, banner, hush() { ban?.remove(); ban = null; },
    /** Black bars and a skip hint while a cutscene plays. */
    cinema(on) { root.classList.toggle('cinema', on); },
    speak, objective(t) { text('objt', H.objective, t || ''); },
    levelSummary(s) { summary = { ...summary, ...s }; if (current === 'levelcomplete' || current === 'victory') render(false); },
  };

  E.on('toast', ({ text: t, kind }) => toast(t, kind));
  E.on('gold', ({ amount }) => { if (current === 'hud') goldToast(amount); });
  E.on('loot', ({ item }) => lootToast(item));
  E.on('levelup', ({ level }) => { const a = Object.values(rpg.abilities).find((q) => q.unlockLevel === level); banner(`Level ${level}`, a ? `${a.name} unlocked. Press ${a.key} to use it.` : 'Life, energy and attack increased'); });
  E.on('checkpoint', () => toast('Beacon lit. Progress saved.', 'good'));
  E.on('boss:phase', ({ phase }) => { H.boss.classList.toggle('enraged', phase >= 3); replay(H.boss, 'pulse'); });
  E.on('boss:death', () => ui.boss(null));
  E.on('enemy:hit', ({ enemy }) => {
    replay(H.cross, 'hit'); if (!enemy || enemy.isBoss || boss) return;
    if (enemy !== target) { target = enemy; H.targetName.textContent = `${enemy.name || cap(enemy.type || 'enemy')}, level ${enemy.level || 1}`; hide('tg', H.target, false); }
    targetT = 4;
  });
  E.on('player:hit', ({ from }) => {
    const f = from?.pos || from, p = G.player?.pos, m = G.camera?.matrixWorld?.elements; if (!p || !m || !Number.isFinite(f?.x)) return;
    const d = bearing(f.x - p.x, f.z - p.z) - bearing(-m[8], -m[10]); H.hitdir.style.transform = `rotate(${d.toFixed(0)}deg)`; replay(H.hitdir, 'on');
  });
  E.on('skin', tint); tint();
  let queued = false;
  E.on('inventory:change', () => {
    if ((current !== 'inventory' && current !== 'skills') || queued) return; queued = true;
    queueMicrotask(() => { queued = false; if (current === 'inventory' || current === 'skills') render(true); });
  });
  return ui;
}
