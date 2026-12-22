import fs from 'fs';
export default async (p) => {
  await p.evaluate(fs.readFileSync('tools/pilot.js', 'utf8')); await p.evaluate(() => { __G.render.draw = () => {}; __G.rpg.reset(); });
  const levels = (process.env.LEVELS || '0,1,2,3,4,5,6,7,8,9').split(',').map(Number);
  if (process.env.XP) await p.evaluate((x) => { __G.rpg.addXp(x); }, +process.env.XP);
  for (const i of levels) { await p.evaluate(async (i) => { await __G.startLevel(i); __G.world.quest.skip(); }, i); const t = Date.now(); console.log(JSON.stringify(await p.evaluate(() => PILOT()), null, 0), `wall ${((Date.now() - t) / 1000).toFixed(0)}s`); }
};
