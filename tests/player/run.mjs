import { resolve } from 'path';
import esbuild from 'esbuild'; import { pathToFileURL } from 'url'; import fs from 'fs';
const stub = { name: 'stub', setup(b) { b.onResolve({ filter: /\.\/hero\.js$/ }, () => ({ path: resolve('tests/player/hero-stub.js') })); } };
await esbuild.build({ entryPoints: [resolve('tests/player/test.js')], bundle: true, platform: 'node', format: 'esm', outfile: resolve('tests/player/out.mjs'), plugins: [stub], logLevel: 'error' });
await import(pathToFileURL(resolve('tests/player/out.mjs'))); fs.unlinkSync(resolve('tests/player/out.mjs'));
