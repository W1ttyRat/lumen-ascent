// node tools/play.mjs <script.mjs> : opens the built game and runs default export (page, shot)
import { createRequire } from 'module'; import path from 'path'; import fs from 'fs'; import { pathToFileURL } from 'url';
const SHOTS = process.env.SHOTS || 'scratch/main'; fs.mkdirSync(SHOTS, { recursive: true });
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch({ executablePath: process.env.EXE, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const p = await b.newPage({ viewport: { width: 960, height: 540 } }); p.setDefaultTimeout(240000); let n = 0;
  p.on('console', (m) => { if (!/GPU stall|GL Driver|swiftshader/i.test(m.text()) && n++ < 60) console.log(m.type(), m.text().slice(0, 900)); }); p.on('pageerror', (e) => console.log('PAGEERROR', e.stack));
  await p.goto(pathToFileURL(path.resolve(process.env.OUT || 'dist/lumen-ascent.html')).href); await p.waitForFunction('window.READY===true');
  const shot = (name) => p.screenshot({ path: `${SHOTS}/${name}.png`, timeout: 200000 });
  await (await import(pathToFileURL(path.resolve(process.argv[2])))).default(p, shot);
} catch (e) { console.log('FAILED', e.message.slice(0, 800)); process.exitCode = 1; } finally { await b.close(); }
