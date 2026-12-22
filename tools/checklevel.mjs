import fs from 'fs'; import { execFileSync } from 'child_process';
fs.mkdirSync('scratch', { recursive: true }); const n = process.argv[2]; const f = `scratch/_check${n}.js`;
const tex = fs.existsSync('src/textures.js') && !process.argv.includes('--notex');
fs.writeFileSync(f, `import * as THREE from 'three'; import {createLevel} from '../src/levels/level${n}.js'; import {runBot} from '../src/bot.js'; import {QUESTS} from '../src/quests.js'; import {createEvents} from '../src/events.js'; import {createPhysics} from '../src/physics.js';
const m=(n,o={})=>{const {repeat,scale,top,topAmount,base,slope,extra,...r}=o;return new THREE.MeshStandardMaterial()};
const tex={get:()=>({}),material:m,triplanar:m,terrain:()=>m(),sprite:()=>new THREE.Texture()};
const G={scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),events:createEvents(),physics:createPhysics(),tex,settings:{quality:'medium'},time:0,vfx:{beacon:()=>({setActive(){},dispose(){}})}};
/* every place a quest sends the hero to must be reachable on foot from the main path; the sealed wall itself is not needed for it */
function quest(l,q){if(!q)return 'none';const bad=[],bare={...l,spawns:[],checkpoints:[],chests:[],potions:[],update:null},ph=createPhysics();ph.setLevel(l);
const snap=([x,y,z])=>new THREE.Vector3(x,ph.groundAt(x,z,(y??l.heightAt(x,z))+0.9,0.2).y,z);
if(l.questRoute){const r=runBot({...bare,spawn:{pos:l.questRoute[0].pos.clone()},path:l.questRoute,boss:{pos:l.questRoute[0].pos}});bad.push(...r.problems);const e=l.questRoute.at(-1).pos;if(e.distanceTo(snap(q.spots[0]))>2.5)bad.push('the route ends '+e.distanceTo(snap(q.spots[0])).toFixed(1)+' m from the spot')}
const go=[['giver',q.giver],...(l.questRoute?[]:q.spots||[]).map((s,i)=>['spot '+i,s]),...(q.source?[['source',q.source]]:[])];
for(const [name,s] of go){const t=snap(s);if(s[1]!==null&&Math.abs(t.y-s[1])>0.6)bad.push(name+' floats: ground '+t.y.toFixed(2));const near=[...l.path].sort((a,b)=>a.pos.distanceTo(t)-b.pos.distanceTo(t)).slice(0,5);
if(!near.some((w)=>['walk','jump'].some((move)=>!runBot({...bare,spawn:{pos:w.pos.clone()},path:[{pos:t,move}],boss:{pos:w.pos}}).problems.some((p)=>p.startsWith('waypoint')))))bad.push(name+' at '+t.toArray().map((v)=>v.toFixed(1))+' cannot be reached')}
const w=l.climbs[q.climb],i=l.path.findIndex((p)=>p.move==='climb'&&Math.hypot(p.pos.x-w.center.x,p.pos.z-w.center.z)<5);if(i<0)bad.push('the sealed wall is not on the path');else{l.climbs.splice(q.climb,1);const r=runBot({...bare,spawn:{pos:l.path[i-1].pos.clone()},path:[l.path[i]],boss:{pos:l.path[0].pos}});if(!r.problems.some((p)=>p.startsWith('waypoint')))bad.push('the seal can be walked around')}
return bad}
(async()=>{const l=await createLevel(G);window.REPORT=runBot(l);window.REPORT.quest=quest(l,QUESTS[${n}-1]);window.READY=true})().catch(e=>{console.error(e.stack);window.REPORT={error:e.message};window.READY=true});`);
console.log(execFileSync('node', ['tools/shot.mjs', f, '-', '--wait', '0', '--eval', 'window.REPORT'], { encoding: 'utf8' }));
