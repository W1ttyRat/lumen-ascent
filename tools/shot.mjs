import { createRequire } from 'module'; import esbuild from 'esbuild'; import fs from 'fs'; import path from 'path'; import os from 'os';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const [entry, out, ...rest] = process.argv.slice(2);
const o = { w: 960, h: 540, wait: 300, eval: '', timeout: 150000 };
for (let i = 0; i < rest.length; i += 2) o[rest[i].slice(2)] = isNaN(rest[i + 1]) ? rest[i + 1] : +rest[i + 1];
const r = await esbuild.build({ entryPoints: [entry], bundle: true, write: false, format: 'iife', loader: { '.css': 'text', '.glsl': 'text' }, logLevel: 'error' });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shot-')); const file = path.join(dir, 'i.html');
fs.writeFileSync(file, '<!doctype html><meta charset=utf8><body style="margin:0;background:#000;overflow:hidden"><div id="ui"></div><script>' + r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script') + '</script>');
const b = await chromium.launch({ executablePath: process.env.EXE, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const p = await b.newPage({ viewport: { width: o.w, height: o.h } }); p.setDefaultTimeout(o.timeout);
  let n = 0; p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text()) && n++ < 15) console.log(m.type(), m.text().slice(0, 1500)); else if (m.type() === 'log' && n++ < 40) console.log('log', m.text().slice(0, 1500)); }); p.on('pageerror', (e) => console.log('PAGEERROR', e.stack));
  await p.goto('file://' + file); await p.waitForFunction('window.READY===true', null, { timeout: o.timeout });
  if (o.eval) { const v = await p.evaluate(o.eval); if (v !== undefined) console.log('eval:', JSON.stringify(v, null, 1)); }
  await p.waitForTimeout(o.wait); if (out && out !== '-') await p.screenshot({ path: out, timeout: o.timeout });
} catch (e) { console.log('FAILED', e.message.slice(0, 600)); process.exitCode = 1; } finally { await b.close(); fs.rmSync(dir, { recursive: true, force: true }); }
