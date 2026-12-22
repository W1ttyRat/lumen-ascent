// Item sets, one per boss: what the pieces are called, the bonuses for wearing 2, 4 or all 6, and the powers of a full set.

export const SETS = {
  root: { boss: 'mossking', name: 'Rootbound', color: '#7fe06a', kind: 'hammer', element: null, desc: 'Cut from living wood. It has not stopped growing.', tiers: [
    { n: 2, stat: 'maxHp', v: 0.1, text: '+10% life' }, { n: 4, stat: 'armor', v: 0.15, text: '+15% armour' }, { n: 6, text: 'Living Bark: you regrow 1% of your life every second.' }] },
  frost: { boss: 'jotunn', name: 'Winterborn', color: '#8fdcff', kind: 'axe', element: 'ice', desc: 'Broken from the heart of the glacier. It never melts.', tiers: [
    { n: 2, stat: 'armor', v: 0.12, text: '+12% armour' }, { n: 4, stat: 'maxHp', v: 0.1, text: '+10% life' }, { n: 6, text: 'Frost Armour: when you are hit, ice bursts out and slows everyone near you. Every 4 seconds.' }] },
  ember: { boss: 'warlord', name: 'Cinderborn', color: '#ff8a3c', kind: 'sword', element: 'fire', desc: 'Worn by the last captain of the burning host.', tiers: [
    { n: 2, stat: 'attack', v: 0.06, text: '+6% attack' }, { n: 4, stat: 'critDamage', v: 0.25, text: '+25% critical damage' }, { n: 6, text: 'Detonation: critical hits explode and hurt everyone near. Every 1.5 seconds.' }] },
  sun: { boss: 'scorpion', name: 'Sunscourge', color: '#ffd04a', kind: 'spear', element: 'lightning', desc: 'Dug out of the dunes, still hot.', tiers: [
    { n: 2, stat: 'speed', v: 0.05, text: '+5% move speed' }, { n: 4, stat: 'critChance', v: 0.06, text: '+6% critical chance' }, { n: 6, text: 'Mirage: after a dodge, your next hit within 3 seconds deals double damage.' }] },
  void: { boss: 'nyxar', name: 'Voidwalker', color: '#b98cff', kind: 'sword', element: 'lightning', desc: 'The stars in it are not the ones overhead.', tiers: [
    { n: 2, stat: 'maxEnergy', v: 0.15, text: '+15% energy' }, { n: 4, stat: 'spellPower', v: 0.12, text: '+12% ability damage' }, { n: 6, text: 'Event Horizon: abilities cost 30% less energy and recover 25% faster.' }] },
  widow: { boss: 'broodmother', name: 'Widowfang', color: '#ff5f74', kind: 'axe', element: null, desc: 'Silk on the inside, teeth on the outside.', tiers: [
    { n: 2, stat: 'lifesteal', v: 0.02, text: '+2% life steal' }, { n: 4, stat: 'attack', v: 0.09, text: '+9% attack' }, { n: 6, text: 'Cornered: below half your life you deal 30% more damage.' }] },
};
export const PIECES = { helm: 'Helm', chest: 'Cuirass', gloves: 'Gauntlets', boots: 'Greaves', amulet: 'Talisman' };

/** Runs the power of a full set. rpg.boost multiplies every hit the hero lands. */
export function createSetPowers(G) {
  const E = G.events, at = (x, y, z) => ({ x, y, z }); let ready = 0, dodge = 0, spent = false, wisp = 0, todo = null;
  E.on('enemy:hit', ({ enemy, crit, kind }) => {
    const p = G.rpg.setPower; if (kind === 'set') return;
    if (p === 'sun' && dodge > 0) spent = true;
    if (p === 'ember' && crit && ready <= 0) { ready = 1.5; todo = { pos: enemy.pos.clone(), radius: 3.5, mult: 0.7, fx: 'explosion', sound: 'explosion' }; }
  });
  E.on('player:hit', () => { if (G.rpg.setPower === 'frost' && ready <= 0) { ready = 4; todo = { pos: G.player.pos.clone(), radius: 5, mult: 0.8, chill: 3, fx: 'nova', sound: 'ice_hit' }; } });
  E.on('player:dodge', () => { if (G.rpg.setPower === 'sun') dodge = 3; });
  E.on('equip', ({ item }) => {
    const s = SETS[item?.set], n = s && G.rpg.setCount(item.set), tier = s?.tiers.find((q) => q.n === n); if (!tier) return;
    E.emit('toast', { text: `${s.name} ${n === 6 ? 'set complete' : `set, ${n} pieces`}. ${tier.text}`, kind: 'epic' }); G.audio?.play?.(n === 6 ? 'loot_legendary' : 'skill_learn');
  });
  return {
    update(dt) {
      const r = G.rpg, p = G.player, id = r.setPower; ready -= dt; r.boost = 1;
      if (spent) { spent = false; dodge = 0; }
      if (todo) { // struck here, outside the loops that caused it
        const q = todo; todo = null; for (const e of G.enemies.damageInRadius({ pos: q.pos, radius: q.radius, mult: q.mult, knockback: 3, kind: 'set' })) if (q.chill && e.alive) e.chillT = q.chill;
        G.vfx.burst(q.fx, at(q.pos.x, q.pos.y + 1, q.pos.z), { scale: q.radius / 5, color: q.chill ? SETS.frost.color : undefined }); G.audio.play(q.sound, { pos: q.pos, volume: 0.6 });
      }
      if (!id || !p.alive) return;
      if (id === 'root') p.regen(r.stats.maxHp * 0.01 * dt);
      if (id === 'sun' && dodge > 0) { dodge -= dt; r.boost = 2; }
      if (id === 'widow' && p.hp < r.stats.maxHp / 2) r.boost = 1.3;
      if ((wisp -= dt) <= 0) { wisp = r.boost > 1 ? 0.12 : 0.4; const a = Math.random() * 6.283; G.vfx.burst('spark', at(p.pos.x + Math.sin(a) * 0.5, p.pos.y + 0.2 + Math.random() * 1.2, p.pos.z + Math.cos(a) * 0.5), { color: SETS[id].color, scale: 0.35, count: 3 }); }
    },
  };
}
