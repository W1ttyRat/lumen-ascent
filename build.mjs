import esbuild from 'esbuild'; import fs from 'fs';
const OUT = process.env.OUT || 'dist/lumen-ascent.html'; // set OUT for a private test build
const opts = { bundle: true, write: false, format: 'iife', minify: true, target: 'es2022', logLevel: 'warning' };
const worker = (await esbuild.build({ ...opts, entryPoints: ['src/audioworker.js'] })).outputFiles[0].text; console.log('audio worker', (worker.length / 1024).toFixed(0) + ' KB');
const r = await esbuild.build({ ...opts, entryPoints: ['src/main.js'], loader: { '.css': 'text' }, define: { AUDIO_WORKER: JSON.stringify(worker) } });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync(OUT, fs.readFileSync('src/shell.html', 'utf8').replace('/*BUNDLE*/', () => js));
console.log(OUT, (fs.statSync(OUT).size / 1024).toFixed(0) + ' KB');
