import esbuild from 'esbuild'; import fs from 'fs';
const OUT = process.env.OUT || 'dist/lumen-ascent.html'; // set OUT for a private test build
const r = await esbuild.build({ entryPoints: ['src/main.js'], bundle: true, write: false, format: 'iife', minify: true, target: 'es2022', loader: { '.css': 'text' }, logLevel: 'warning' });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync(OUT, fs.readFileSync('src/shell.html', 'utf8').replace('/*BUNDLE*/', () => js));
console.log(OUT, (fs.statSync(OUT).size / 1024).toFixed(0) + ' KB');
