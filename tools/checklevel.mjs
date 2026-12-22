import fs from 'fs'; import { execFileSync } from 'child_process';
fs.mkdirSync('scratch', { recursive: true }); const n = process.argv[2]; const f = `scratch/_check${n}.js`;
const tex = fs.existsSync('src/textures.js') && !process.argv.includes('--notex');
fs.writeFileSync(f, `import * as THREE from 'three'; import {createLevel} from '../src/levels/level${n}.js'; import {runBot} from '../src/bot.js'; import {createEvents} from '../src/events.js'; import {createPhysics} from '../src/physics.js';
const m=(n,o={})=>{const {repeat,scale,top,topAmount,base,slope,extra,...r}=o;return new THREE.MeshStandardMaterial()};
const tex={get:()=>({}),material:m,triplanar:m,terrain:()=>m(),sprite:()=>new THREE.Texture()};
const G={scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),events:createEvents(),physics:createPhysics(),tex,settings:{quality:'medium'},time:0,vfx:{beacon:()=>({setActive(){},dispose(){}})}};
(async()=>{const l=await createLevel(G);window.REPORT=runBot(l);window.READY=true})().catch(e=>{console.error(e.stack);window.REPORT={error:e.message};window.READY=true});`);
console.log(execFileSync('node', ['tools/shot.mjs', f, '-', '--wait', '0', '--eval', 'window.REPORT'], { encoding: 'utf8' }));
