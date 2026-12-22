import esbuild from 'esbuild'; import fs from 'fs'; import path from 'path';
const stub={name:'stub',setup(b){b.onResolve({filter:/models\/(forest|frost|ember|desert|astral|brood|fox|gorgon|arcane|dragon)\.js$/},a=>({path:a.path,namespace:'stub'}));b.onLoad({filter:/.*/,namespace:'stub'},()=>({contents:'export const models={};',loader:'js'}));}};
const r=await esbuild.build({entryPoints:[process.argv[2] || 'tests/ai/test.js'],bundle:true,write:false,format:'esm',platform:'node',plugins:[stub],logLevel:'error'});
import { pathToFileURL } from 'url';
const f=path.resolve('tests/ai/.out.mjs'); fs.writeFileSync(f,r.outputFiles[0].text); try { await import(pathToFileURL(f)); } finally { fs.unlinkSync(f); }
