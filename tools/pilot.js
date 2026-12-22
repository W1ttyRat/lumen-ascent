// Injected into the built game. Plays the current level with real inputs at accelerated speed, no drawing.
// PILOT({ skill:'careful'|'sloppy'|'passive', seed, maxSeconds, camOffset, seconds, noBoss }) -> report
window.PILOT = async function (o = {}) {
  const PROFILES = {
    //         reaction, chance to answer a melee / zone / projectile, timing noise, rest between combos, low-hp potion, parry share, detours, ability use
    careful: { react: 0.22, melee: 0.8, zone: 0.92, proj: 0.6, noise: 0.05, rest: 0.25, potion: 0.5, parry: 0.3, explore: 1, abil: 0.03, sprint: 0.3, smart: true },
    sloppy: { react: 0.35, melee: 0.4, zone: 0.6, proj: 0.25, noise: 0.13, rest: 0.6, potion: 0.33, parry: 0.12, explore: 0.3, abil: 0.008, sprint: 0.1, smart: false },
    passive: { react: 9, melee: 0, zone: 0, proj: 0, noise: 0, rest: 0.3, potion: 0, parry: 0, explore: 0, abil: 0, sprint: 0, smart: true },
  };
  const S = PROFILES[o.skill || 'careful'], G = __G, inp = G.input, P = G.player, EN = G.enemies;
  const rep = { level: G.levelIndex, skill: o.skill || 'careful', seed: o.seed || 1, deaths: 0, deathAt: [], falls: 0, fallAt: [], stuck: [], skipped: [], errors: [], bossTime: 0, bossTries: 0, potionsUsed: 0, dmg: {}, offscreen: 0, hits: 0, blocked: 0, parried: 0, dodges: 0, burst: 0, burstBy: '' };
  const CE = console.error, MR = Math.random; console.error = (...a) => { if (rep.errors.length < 8) rep.errors.push(a.map((x) => x?.stack || String(x)).join(' ').slice(0, 500)); CE(...a); };
  let rnd = ((o.seed || 1) * 7919 + G.levelIndex * 104729) % 2147483647, rnd2 = rnd + 77;
  const rand = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647; Math.random = () => (rnd2 = (rnd2 * 16807) % 2147483647) / 2147483647;
  G.manual = true; inp.enabled = true; const dt = 1 / 60, path = G.level.path, f1 = (v) => v.toArray().map((n) => +n.toFixed(1));
  let wp = 0, stuckT = 0, best = 1e9, t = 0, atkCd = 0, combo = 0, jumped = 0, boss0 = 0, evade = null, blockUntil = 0, foe = null, foeT = 0, foeHp = 0, side = 1, detour = null, deadT = 0;
  const held = {}, seen = new Map(), ignore = new Map(), tried = new Set(), recent = [];
  const hold = (a, on) => { if (on && !held[a]) inp.press(a); if (!on && held[a]) inp.release(a); held[a] = on; };
  const relAll = () => Object.keys(held).forEach((a) => hold(a, false));
  const near = () => EN.list.filter((e) => e.alive && e.pos.distanceTo(P.pos) < 14).map((e) => e.type).join('+');
  const offs = [
    G.events.on('player:death', () => { rep.deaths++; rep.deathAt.push([wp, Math.round(t), near()]); if (EN.boss?.active) rep.deathAt.at(-1).push(`boss ${Math.round(EN.boss.hp / EN.boss.maxHp * 100)}% after ${Math.round(t - boss0)}s`); }),
    G.events.on('boss:start', () => { boss0 = t; rep.bossTries++; }), G.events.on('boss:death', () => (rep.bossTime = Math.round(t - boss0))),
    G.events.on('player:hit', ({ amount, blocked, from }) => {
      const k = from ? from.type + (from.last ? ':' + from.last : '') : 'fall/hazard', f = amount / P.maxHp; rep.dmg[k] = (rep.dmg[k] || 0) + f; rep.hits++; if (blocked) rep.blocked++;
      if (from && from.alive) { const a = Math.abs(((Math.atan2(from.pos.x - P.pos.x, from.pos.z - P.pos.z) - P.camYaw + 9.42478) % 6.28319) - 3.14159); if (a > 1.2 && from.pos.distanceTo(P.pos) > 2.5) rep.offscreen++; }
      recent.push([t, f, k]); while (recent.length && t - recent[0][0] > 1.5) recent.shift(); const s = recent.reduce((q, x) => q + x[1], 0); if (s > rep.burst) { rep.burst = s; rep.burstBy = recent.map((x) => x[2]).join(' '); }
    }),
    G.events.on('player:parry', () => rep.parried++), G.events.on('player:dodge', () => rep.dodges++),
  ];
  const manage = () => {
    const R = G.rpg; for (const it of [...R.inventory]) { const s = R.compare(it).reduce((a, d) => a + d.delta * ({ attack: 3, armor: 1, maxHp: 0.5, critChance: 150, critDamage: 30, lifesteal: 300 }[d.stat] ?? 0.3), 0); if (s > 0) R.equip(it); else if (R.inventory.length > 20) R.sell(it); }
    let n = 0; while (R.points > 0 && n++ < 50) R.spendPoint(S.smart ? ['might', 'vitality', 'might', 'agility'][n % 4] : ['might', 'vitality', 'agility', 'spirit'][Math.floor(rand() * 4)]);
    for (let k = 0; k < 40 && R.skillPoints > 0; k++) R.learn(S.smart ? ['edge', 'vigor', 'bloodlight', 'plate', 'precision', 'savage'][k % 6] : R.skills[Math.floor(rand() * R.skills.length)].id);
  };
  /** Nearest waypoint at our height: used after a death, a fall or a fight that moved us off the route. */
  const relocate = (maxI) => { let bi = -1, bd = 1e9; path.forEach((w, i) => { if (i > maxI || Math.abs(w.pos.y - P.pos.y) > 2) return; const d = w.pos.distanceTo(P.pos) - i * 0.05; if (d < bd) { bd = d; bi = i; } }); if (bi >= 0) wp = bi; best = 1e9; stuckT = 0; };
  /** One decision per threat, after the reaction time: answer it or not, and when. */
  const decide = (key, chance, impact, kind) => {
    let s = seen.get(key); if (!s) { s = { born: t, go: rand() < chance, lead: 0.17 + (rand() - 0.5) * 2 * S.noise, parry: kind === 'melee' && rand() < S.parry }; seen.set(key, s); if (seen.size > 400) seen.delete(seen.keys().next().value); }
    if (!s.go || s.done || t - s.born < S.react) return null; if (impact > s.lead) return null; s.done = true; return s.parry ? 'parry' : 'dodge';
  };
  function threats() {
    const p = P.pos;
    for (const z of EN.debug.zones) { const d = Math.hypot(p.x - z.pos.x, p.z - z.pos.z); if (d < (z.shape === 'line' ? z.length : z.radius) + 0.4) { const r = decide(z, S.zone, z.delay - z.t, 'zone'); if (r) return r; if (z.shape === 'circle' && S.zone > 0.8 && z.delay - z.t > 0.4 && d > 0.3) evade = { until: t + 0.05, x: p.x - z.pos.x, z: p.z - z.pos.z }; } }
    for (const w of EN.debug.waves) { const d = Math.hypot(p.x - w.pos.x, p.z - w.pos.z); if (!w.done && d > w.r && decide(w, S.zone, (d - w.r) / w.speed - 0.05, 'wave')) return 'jump'; }
    for (const q of EN.debug.projectiles) { if (q.passed || q.reflected) continue; const d = q.pos.distanceTo(p); if (d < 9 && decide(q.e.atk || q, S.proj, d / q.vel.length(), 'proj')) return 'dodge'; }
    for (const e of EN.list) { const a = e.alive && e.atk; if (!a || !['melee', 'leap', 'charge'].includes(a.def.kind)) continue; const d = e.pos.distanceTo(p); if (d > 9) continue; const imp = a.data.rush ? d / a.def.speed - 0.1 : a.def.kind === 'charge' ? 9 : a.def.dur * 0.5 - a.t; if (imp < -0.05) continue; const r = decide(a, S.melee, imp, a.def.kind === 'charge' ? 'charge' : 'melee'); if (r) return r; }
    return null;
  }
  const canFight = (x) => x.alive && x.hp > 0 && !((ignore.get(x) || 0) > t) && Math.abs(x.pos.y - P.pos.y) < 3 && x.pos.distanceTo(P.pos) < (x.isBoss ? (x.active ? 40 : 6) : x.state === 'idle' ? 9 : 13);
  const max = o.maxSeconds || 1500;
  while (t < max && !['levelcomplete', 'victory'].includes(G.state)) {
    t += dt; if (Math.round(t * 60) % 900 === 0) { manage(); await new Promise((r) => setTimeout(r, 0)); }
    if (G.state === 'dead') { relAll(); G.step(dt); if ((deadT += dt) > 3) { deadT = 0; if (rep.deaths >= (o.maxDeaths || 10)) break; G.events.emit('ui:respawn'); relocate(path.length - 1); ignore.clear(); detour = foe = evade = null; } continue; }
    if (G.state === 'cutscene' || G.state === 'timing') { relAll(); G.step(dt); inp.endFrame(); continue; }
    if (G.state !== 'playing') { rep.errors.push('unexpected state ' + G.state); break; }
    const e = P.climbing || !P.body.onGround ? null : EN.list.filter(canFight).sort((a, b) => a.pos.distanceTo(P.pos) - b.pos.distanceTo(P.pos))[0];
    let tx, tz; const w = path[wp]; atkCd -= dt; let fwd = false, keys = { left: false, right: false, back: false };
    if (EN.dazed) inp.tap('interact');
    const danger = P.climbing ? null : threats();
    if (danger === 'dodge') { side = rand() < 0.5 ? -1 : 1; evade = { until: t + 0.1, side }; inp.tap('dodge'); } else if (danger === 'parry') blockUntil = t + 0.4; else if (danger === 'jump') inp.tap('jump');
    hold('block', t < blockUntil);
    if (e) {
      if (foe !== e) { foe = e; foeT = 0; foeHp = e.hp; } foeT = e.hp < foeHp ? 0 : foeT + dt; foeHp = e.hp;
      if (foeT > (e.isBoss ? 40 : 9)) { rep.skipped.push({ enemy: e.type, i: e.spawnIndex, state: e.state, foe: f1(e.pos), at: f1(P.pos), los: G.physics.lineOfSight(P.pos.clone().setY(P.pos.y + 1), e.pos.clone().setY(e.pos.y + 1)) }); ignore.set(e, t + 15); foeT = 0; if (!e.isBoss) relocate(wp); }
      tx = e.pos.x; tz = e.pos.z; const d = Math.hypot(tx - P.pos.x, tz - P.pos.z) - e.radius; fwd = d > 1.2;
      if (d < 2.1 && atkCd <= 0) { const heavy = (e.guardUp && S.smart) || rand() < 0.15; inp.tap(heavy ? 'heavy' : 'attack'); combo++; atkCd = heavy ? 0.75 : 0.36; if (combo % 3 === 0) atkCd += rand() * 2 * S.rest; }
      if (rand() < S.abil && d < 14) inp.tap('ability1'); if (d < 5 && rand() < S.abil) inp.tap('ability2'); if (P.hp < P.maxHp * 0.7 && rand() < S.abil) inp.tap('ability3');
    } else {
      if (foe) { foe = null; if (w && w.pos.distanceTo(P.pos) > 9) relocate(wp); }
      if (!detour && P.body.onGround && !P.climbing) for (const c of [...G.world.chests.filter((c) => !c.open), ...(G.rpg.potions < G.rpg.maxPotions ? G.level.potions : [])]) if (!tried.has(c) && Math.abs(c.pos.y - P.pos.y) < 1.2 && c.pos.distanceTo(P.pos) < 14) { tried.add(c); if (rand() < S.explore) detour = { c, until: t + 7 }; }
      if (detour && (t > detour.until || detour.c.open || (!detour.c.object && detour.c.pos.distanceTo(P.pos) < 1.3))) { detour = null; best = 1e9; }
      if (detour) { tx = detour.c.pos.x; tz = detour.c.pos.z; const d = detour.c.pos.distanceTo(P.pos); fwd = d > 1.1; if (d < 2.2) inp.tap('interact'); const g = G.physics.groundAt(P.pos.x + (tx - P.pos.x) / d * 0.9, P.pos.z + (tz - P.pos.z) / d * 0.9, P.pos.y + 0.5, 0.1); if (d > 1.3 && g.y < P.pos.y - 1.2) { detour = null; fwd = false; } } else if (w) {
        tx = w.pos.x; tz = w.pos.z; const d = Math.hypot(tx - P.pos.x, tz - P.pos.z); fwd = true;
        if (d < 1.0 && Math.abs(w.pos.y - P.pos.y) < 1.7 && P.body.onGround && !P.climbing) { wp++; best = 1e9; stuckT = 0; jumped = 0; } else {
          if (w.move === 'jump' && P.body.onGround && t - jumped > 1) { const l = d || 1, g = G.physics.groundAt(P.pos.x + (tx - P.pos.x) / l * 0.7, P.pos.z + (tz - P.pos.z) / l * 0.7, P.pos.y + 0.5, 0.1); if (g.y < P.pos.y - 0.6 || P.body.hitWall || d < 2.2) { inp.tap('jump'); jumped = t; } }
          const m = d + Math.abs(w.pos.y - P.pos.y); if (m < best - 0.05) { best = m; stuckT = 0; } else stuckT += dt;
        }
      } else { const b = EN.boss; fwd = !!b?.alive; tx = b?.pos.x ?? P.pos.x; tz = b?.pos.z ?? P.pos.z + 1; }
    }
    if (evade && t < evade.until) { if (evade.side) { keys[evade.side < 0 ? 'left' : 'right'] = true; fwd = false; } else { const c = P.camYaw, l = Math.hypot(evade.x, evade.z), x = evade.x / l, z = evade.z / l, fr = x * Math.sin(c) + z * Math.cos(c), ri = -x * Math.cos(c) + z * Math.sin(c); fwd = fr > 0.35; keys = { back: fr < -0.35, left: ri < -0.35, right: ri > 0.35 }; } } else evade = null;
    hold('forward', fwd); for (const k in keys) hold(k, keys[k]);
    if (P.hp < P.maxHp * S.potion && P.alive && G.rpg.potions > 0 && rand() < 0.05 * (S.smart ? 2 : 1)) { const n = G.rpg.potions; inp.tap('potion'); rep.potionsUsed++; void n; }
    if (stuckT > 4 && !P._rl) { P._rl = true; const k = stuckT; relocate(wp); stuckT = k; } if (stuckT < 0.1) P._rl = false;
    if (stuckT > 12) { rep.stuck.push({ wp, move: w?.move, at: f1(P.pos), target: w && f1(w.pos) }); stuckT = 0; best = 1e9; if (w) { P.pos.copy(w.pos); P.vel.set(0, 0, 0); wp++; } if (rep.stuck.length > 10) break; }
    if (tx !== undefined) P.camYaw = Math.atan2(tx - P.pos.x, tz - P.pos.z) + (o.camOffset || 0);
    const y0 = P.pos.y, g0 = P.invulnerable; G.step(dt); inp.endFrame();
    if (P.pos.distanceTo(P.respawnPoint.pos) < 0.6 && P.invulnerable && !g0 && G.state === 'playing') { rep.falls++; rep.fallAt.push([wp, +y0.toFixed(1)]); relocate(path.length - 1); }
    if (![P.pos.x, P.pos.y, P.pos.z, P.hp].every(Number.isFinite)) { rep.errors.push('NaN player'); break; }
    for (const q of EN.list) if (!Number.isFinite(q.pos.x + q.pos.y + q.pos.z)) { rep.errors.push('NaN ' + q.type); break; }
  }
  relAll(); offs.forEach((f) => f()); console.error = CE; Math.random = MR; G.manual = false; manage();
  const R = G.rpg, r2 = (x) => Math.round(x * 100) / 100; for (const k in rep.dmg) rep.dmg[k] = r2(rep.dmg[k]); rep.dmg = Object.fromEntries(Object.entries(rep.dmg).sort((a, b) => b[1] - a[1])); rep.burst = r2(rep.burst);
  return { ...rep, state: G.state, wp: `${wp}/${path.length}`, time: Math.round(t), kills: G.run.kills, of: G.level.spawns.length + 1, playerLevel: R.level, gold: R.gold, potions: R.potions, hp: Math.round(P.maxHp), stats: { attack: R.stats.attack, armor: R.stats.armor }, gear: Object.values(R.equipment).filter(Boolean).map((i) => i.rarity[0] + i.level).join(',') };
};
