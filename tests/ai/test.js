import * as THREE from 'three';
import { createPhysics, makeBox } from '../../src/physics.js';
import { createEvents } from '../../src/events.js';
import { createRpg } from '../../src/rpg.js';
import { createEnemies } from '../../src/enemies.js';
const V=(x,y,z)=>new THREE.Vector3(x,y,z);
let fails=0,n=0; const ok=(c,m)=>{n++; if(!c){fails++;console.log('FAIL',m);} else console.log('  ok',m);};
const warn=console.warn; console.warn=(...a)=>{ if(!/model /.test(a.join(' '))){fails++; warn('WARN',...a);} }; const err=console.error; console.error=(...a)=>{fails++;err('ERR',...a);};
function world({spawns=[],boss=null,colliders=[],heightAt=()=>0,hazards=[]}={}){
  const G={scene:new THREE.Scene(),events:createEvents(),physics:createPhysics(),state:'playing',time:0,settings:{}};
  G.rpg=createRpg(G);
  const live={tele:0,proj:0}; G.live=live;
  G.vfx={burst(){},shake(){},damageNumber(){},telegraph(o){ if(!Number.isFinite(o.pos.x+o.pos.y+o.pos.z+o.radius+o.duration+(o.yaw??0)+(o.length??0))) ok(false,'telegraph NaN '+JSON.stringify(o)); live.tele++; return {cancel(){}};},projectile(k){live.proj++;let d=false;return{object:new THREE.Object3D(),setPosition(v){if(!Number.isFinite(v.x+v.y+v.z))ok(false,'proj NaN');},dispose(){if(!d){d=true;live.proj--;}}};}};
  G.log=[]; for(const k of ['enemy:hit','enemy:death','boss:start','boss:phase','boss:death','xp','gold','loot'])G.events.on(k,p=>G.log.push([k,p]));
  const P=G.player={pos:V(0,0,0),vel:V(0,0,0),yaw:0,hp:100,alive:true,hits:[],mode:'hit',takeDamage(raw,o){ if(!P.alive)return 'dodged'; if(!Number.isFinite(raw)||!Number.isFinite(o.dir.x+o.dir.z))ok(false,'raw NaN'); const m=typeof P.mode==='function'?P.mode(raw,o):P.mode; P.hits.push({raw,o,t:G.time,r:m,name:o.attacker.last}); return m;}};
  const level={heightAt,colliders,climbs:[],bounds:{minX:-100,maxX:100,minZ:-100,maxZ:100},killY:-30,hazards,spawns,boss,music:'forest'};
  G.physics.setLevel(level); G.level=level; const E=G.enemies=createEnemies(G); E.spawnLevel(level);
  G.step=(s,f)=>{const dt=1/60;for(let i=0;i<Math.round(s*60);i++){G.time+=dt; f&&f(dt); E.update(dt); for(const e of E.list) if(!Number.isFinite(e.pos.x+e.pos.y+e.pos.z+e.yaw+e.hp+e.vel.x+e.vel.y+e.vel.z)){ok(false,'NaN '+e.type);return;}}};
  G.count=(k)=>G.log.filter(x=>x[0]===k).length; return G;
}
const S=(type,x,z,o={})=>({type,pos:V(x,0,z),level:1,...o});
const ARENA=(type,o={})=>({type,pos:V(0,0,40),level:{mossking:4,jotunn:7,warlord:10}[type],trigger:{center:V(0,0,40),radius:14},arena:{center:V(0,0,40),radius:18},...o});

{ console.log('# aggro + hit timing');
  const G=world({spawns:[S('goblin',0,8)]}); const e=G.enemies.list[0]; e.yaw=Math.PI; let start=null; const delays=[]; let seen=new Set();
  G.step(12,()=>{ if(e.atk&&e.atk!==start){start=e.atk;start.at=G.time;} });
  ok(G.player.hits.length>=3,'goblin hits '+G.player.hits.length);
  const G2=world({spawns:[S('goblin',0,3)]}); const g=G2.enemies.list[0]; let a=null,miss=0; G2.step(20,()=>{ if(g.atk&&g.atk!==a){a=g.atk; a.at=G2.time; } if(a&&g.atk===a&&a.t>a.def.dur*0.4) G2.player.pos.set(g.pos.x-Math.sin(g.yaw)*9,0,g.pos.z-Math.cos(g.yaw)*9); if(a&&g.atk!==a){a=null;miss++;G2.player.pos.set(g.pos.x+Math.sin(g.yaw)*1.5,0,g.pos.z+Math.cos(g.yaw)*1.5);} });
  ok(miss>=3&&G2.player.hits.length===0,'moving out before strike avoids every hit, attacks='+miss+' hits='+G2.player.hits.length);
  const G3=world({spawns:[S('goblin',0,2)]}); const q=G3.enemies.list[0]; let at=0,cur=null,bad=0,c=0; const td=G3.player.takeDamage; G3.player.takeDamage=(r,o)=>{c++; const u=q.atk.t/q.atk.def.dur; if(u<0.5||u>0.54)bad++; return td(r,o);}; G3.step(15); ok(c>2&&!bad,'strike lands at 50% ('+c+' hits)');
  // balance
  const lv1=G3.rpg.enemyStats('goblin',1); const dmg=G3.rpg.mitigate(lv1.damage,1); console.log('  goblin dmg',dmg,'player hp',G3.rpg.stats.maxHp,'=> hits',G3.rpg.stats.maxHp/dmg);
}
{ console.log('# death once, rewards, dissolve, kills');
  let sum=0; for(let k=0;k<20;k++){ const G=world({spawns:[S('goblin',0,2)]}); const e=G.enemies.list[0]; let h=0; while(e.alive&&h<50){G.enemies.damageInArc({pos:G.player.pos,yaw:0,range:2.7,angle:2.3,mult:1,stagger:.25});h++;} sum+=h; if(k===0){ G.enemies.damage(e,5); G.enemies.damage(e,5); ok(G.count('enemy:death')===1&&G.count('xp')===1&&G.count('gold')===1,'one death/xp/gold'); const before=G.scene.children.length; G.step(4); ok(G.enemies.list.length===0&&G.scene.children.length<before,'corpse removed'); } }
  ok(sum/20>=2.8&&sum/20<=4.2,'avg light hits to kill goblin '+sum/20);
}
{ console.log('# leash'); const G=world({spawns:[S('goblin',0,0)]}); const e=G.enemies.list[0]; G.player.pos.set(0,0,6); e.yaw=0; let max=0; G.step(25,(dt)=>{ if(e.state!=='idle'&&G.player.pos.z<70)G.player.pos.z+=4.3*dt; max=Math.max(max,e.pos.length()); });
  ok(max>20&&max<36,'leash max '+max.toFixed(1)); G.step(20); ok(e.pos.length()<6&&e.state==='idle'&&e.hp===e.maxHp,'home '+e.state+' '+e.pos.length().toFixed(1)); }
{ console.log('# tokens + separation'); const G=world({spawns:[0,1,2,3,4,5,6,7].map(i=>S(['goblin','wolf','hellhound','brute'][i%4],Math.sin(i)*6,Math.cos(i)*6))}); let mx=0,minD=9,ranged=0; G.step(30,()=>{ const l=G.enemies.list; mx=Math.max(mx,l.filter(e=>e.atk).length); if(G.time>4)for(let i=0;i<l.length;i++)for(let j=0;j<i;j++)minD=Math.min(minD,l[i].pos.distanceTo(l[j].pos)-l[i].radius-l[j].radius); });
  ok(mx<=2&&mx>0,'max simultaneous '+mx); ok(minD>-0.45,'min gap '+minD.toFixed(2)); ok(G.player.hits.length>8,'pressure hits/30s '+G.player.hits.length); }
{ console.log('# projectiles');
  let G=world({spawns:[S('archer',0,12)]}); G.enemies.list[0].yaw=Math.PI; G.step(15); ok(G.player.hits.length>=3,'arrows hit '+G.player.hits.length);
  G=world({spawns:[S('archer',0,12)]}); const e=G.enemies.list[0]; e.yaw=Math.PI; G.step(15,()=>{G.player.vel.set(5*Math.sign(Math.sin(G.time*0.7)),0,0);G.player.pos.x+=G.player.vel.x/60;}); console.log('  strafing hits',G.player.hits.length);
  for(const [k,v] of [['arrow',25],['fireball',16],['iceshard',60]]){ G=world({spawns:[S('archer',0,30)],colliders:[makeBox(0,2,6,4,2,0.15)]}); const E=G.enemies,s=E.list[0]; G.player.pos.set(0,0,0); s.pos.set(0,0,12); E.debug.spawnProjectile(s,k,V(0,1.2,11),V(0,0,-v),{}); let min=99; const p=E.debug.projectiles[0]; s.state='spawning'; s.stateDur=99; G.step(2,()=>{min=Math.min(min,p.pos.z);}); ok(G.player.hits.length===0&&min>6.1&&E.debug.projectiles.length===0,k+' stops at wall z='+min.toFixed(2)); ok(G.live.proj===0,'fx disposed'); }
  G=world({spawns:[S('archer',0,12)],heightAt:(x,z)=>z>4&&z<8?4:0}); { const E=G.enemies,s=E.list[0]; s.state='spawning';s.stateDur=99; E.debug.spawnProjectile(s,'arrow',V(0,1.2,11),V(0,0,-25),{}); G.step(2); ok(!G.player.hits.length,'terrain stops arrow'); }
  G=world({spawns:[S('archer',0,12)]}); { const s=G.enemies.list[0]; s.yaw=Math.PI; G.player.mode='parried'; G.step(8); ok(G.log.some(x=>x[0]==='enemy:hit'&&x[1].kind==='reflect'),'parried arrow reflects, count '+G.count('enemy:hit')); }
  G=world({spawns:[S('archer',0,12)],colliders:[makeBox(0,2,6,20,3,0.3)]}); G.enemies.list[0].yaw=Math.PI; G.step(6); ok(G.live.proj===0&&!G.enemies.list[0].atk,'no shot without LOS'); }
{ console.log('# ledges & hazards');
  const G=world({heightAt:(x,z)=>Math.hypot(x,z)<9?10:0,spawns:['goblin','wolf','brute','archer','frostguard','emberknight'].map((t,i)=>({type:t,pos:V(Math.sin(i)*4,10,Math.cos(i)*4),level:1,patrol:8}))}); G.player.pos.set(0,10,14); let low=99; G.step(20,()=>{G.player.pos.set(14*Math.sin(G.time*.5),10,14*Math.cos(G.time*.5));for(const e of G.enemies.list){if(e.pos.y<9.5&&!e.fell){e.fell=1;console.log('  fell',e.type,e.state,e.last,e.atk&&e.atk.t);}low=Math.min(low,e.pos.y);}}); ok(low>9.5,'nobody walks off a mesa, min y '+low.toFixed(2));
  const H=world({hazards:[{type:'lava',test:p=>Math.abs(p.z)<3&&p.y<1,dps:20}],spawns:['goblin','hellhound','brute','emberknight'].map((t,i)=>S(t,i*3-4,8))}); H.player.pos.set(0,0,-6); let inn=0; H.step(20,()=>{for(const e of H.enemies.list)if(Math.abs(e.pos.z)<3)inn++;}); ok(inn===0,'nobody enters lava '+inn); }
{ console.log('# guard'); const G=world({spawns:[S('emberknight',0,3)]}); const e=G.enemies.list[0]; e.yaw=Math.PI; e.state='chase'; e.cool=99; let r=G.enemies.damage(e,1,{stagger:.25,kind:'melee'}); ok(r.blocked,'front blocked '+r.amount); r=G.enemies.damage(e,1,{dir:V(0,0,-1),kind:'melee',stagger:.25}); ok(!r.blocked,'flank hits '+r.amount); r=G.enemies.damage(e,2.5,{kind:'heavy',stagger:1}); ok(!r.blocked&&e.state==='stagger','heavy breaks guard');
  const H=world({spawns:[S('emberknight',0,2)]}); H.player.mode='parried'; H.step(6); ok(H.player.hits.length&&H.enemies.list[0].state!=='x','parry count '+H.player.hits.length); }
{ console.log('# every regular attacks'); for(const t of ['goblin','archer','brute','wolf','wraith','frostguard','imp','emberknight','hellhound']){ const G=world({spawns:[S(t,0,10)]}); const e=G.enemies.list[0]; e.yaw=Math.PI; const names={}; let last,hy=[0,0]; G.step(60,()=>{ if(e.atk&&e.atk!==last){last=e.atk;names[last.def.name]=(names[last.def.name]||0)+1;} hy[1]=Math.max(hy[1],e.pos.y); G.player.pos.x=Math.sin(G.time*.4)*8;}); console.log('  ',t,JSON.stringify(names),'hits',G.player.hits.length,'maxY',hy[1].toFixed(2)); ok(G.player.hits.length>=5,t+' lands hits'); } }
{ console.log('# sleep/hide'); const G=world({spawns:[S('goblin',0,70),S('goblin',90,90)]}); G.step(1); ok(G.enemies.list[0].asleep&&G.enemies.list[0].model.object.visible&&!G.enemies.list[1].model.object.visible,'sleep & hide'); }
for(const type of ['mossking','jotunn','warlord']){ console.log('# boss '+type);
  const G=world({spawns:[S('goblin',60,-60)],boss:ARENA(type)}); const E=G.enemies,b=E.boss; const base=G.scene.children.length;
  G.step(3); ok(b.state==='dormant'&&!G.count('boss:start'),'dormant'); G.player.pos.set(0,0,30); const names={}; let last,out=0,air=0;
  // simulated fighter: circles, attacks when close, dodges 65%
  let cd=0,dead=0; G.player.mode=()=>Math.random()<0.5?'dodged':'hit'; let tFight=0; {const L={mossking:[4,4],jotunn:[7,7],warlord:[10,10]}[type]; while(G.rpg.level<L[0]){G.rpg.addXp(G.rpg.xpNext-G.rpg.xp);} while(G.rpg.points>0){G.rpg.spendPoint(['might','vitality','agility'][G.rpg.points%3]);} for(const slot of ['weapon','chest','helm','amulet']){const it=G.rpg.rollLoot({level:L[0]-1,tier:'elite',slot,rarity:'uncommon',force:true}); G.rpg.addItem(it); G.rpg.equip(it);} } G.log.length=0; G.player.maxHp=G.rpg.stats.maxHp;
  G.step(240,(dt)=>{ if(!b.alive)return; tFight+=dt; const p=G.player.pos,dx=b.pos.x-p.x,dz=b.pos.z-p.z,d=Math.hypot(dx,dz); const want=b.atk&&Math.sin(G.time*.8)>-.5?7:2.6; const s=(d>want?1:-1)*5*(Math.abs(d-want)>.2?1:0); G.player.vel.set(dx/d*s-dz/d*2,0,dz/d*s+dx/d*2); p.addScaledVector(G.player.vel,dt); const r=Math.hypot(p.x,p.z-40); if(r>17){p.x*=17/r;p.z=40+(p.z-40)*17/r;}
    if((cd-=dt)<=0&&d<b.radius+2.6&&b.pos.y<1.5){cd=.52;E.damage(b,1.25,{stagger:.35,kind:'melee'});}
    if(b.atk&&b.atk!==last){last=b.atk;names[last.def.name]=(names[last.def.name]||0)+1;} if(Math.hypot(b.pos.x,b.pos.z-40)>18)out++; air=Math.max(air,b.pos.y); });
  console.log('   time',tFight.toFixed(0),JSON.stringify(names),'bossHP',b.maxHp,'atk',G.rpg.stats.attack.toFixed(0),'dmg taken/hp',(G.player.hits.filter(h=>h.r==='hit').reduce((q,h)=>q+G.rpg.mitigate(h.raw,b.level),0)/G.rpg.stats.maxHp).toFixed(1),'player hits',G.player.hits.filter(h=>h.r==='hit').length,'air',air.toFixed(1));
  ok(!b.alive,'boss killed'); ok(tFight>50&&tFight<140,'fight length '+tFight.toFixed(0)); ok(Object.keys(names).length>=5,'patterns '+Object.keys(names).length); ok(!out,'stays in arena'); ok(G.count('boss:start')===1&&G.count('boss:phase')===2&&G.count('boss:death')===1,'events once '+G.count('boss:phase')); ok(E.list.length===1,'adds gone '+E.list.length); 
  E.resetBoss(); E.respawnNonBoss(); ok(!E.boss,'dead boss stays dead');
  // each pattern forced
  const H=world({boss:ARENA(type)}); const hb=H.enemies.boss; H.player.pos.set(0,0,34); H.enemies.debug.startBoss(); H.step(2.6); for(const p of H.enemies.debug.PATTERNS[type]){ hb.phase=3; hb.hp=hb.maxHp*.3; H.player.hits.length=0; hb.flying=false; hb.pos.copy(hb.home); H.player.pos.set(hb.pos.x,0,hb.pos.z-(p.min?p.min+2:3)); H.enemies.debug.force(p.name); let first=null; const t0=H.time; const a=hb.atk; H.step(9,()=>{if(first===null&&H.player.hits.length)first=H.time-t0;}); if(p.name.match(/call|howl|legion/)){ok(H.enemies.list.length>1,'summon adds '+(H.enemies.list.length-1));} else ok(H.player.hits.length>0,p.name+' hits standing player, first at '+(first||0).toFixed(2)); }
  // ring can be jumped
  // reset on player death
  H.player.hits.length=0; hb.phase=2; H.player.alive=false; H.events.emit('player:death',{}); H.step(1); ok(H.enemies.debug.projectiles.length===0,'cleared on death'); H.player.alive=true; H.player.pos.set(0,0,0); H.step(.5); ok(hb.state==='dormant'&&hb.hp===hb.maxHp&&hb.phase===1&&H.enemies.list.length===1&&hb.pos.distanceTo(hb.home)<.5,'reset '+hb.state); H.player.pos.set(0,0,34); H.step(1); ok(H.count('boss:start')===2,'restarts');
  H.step(20); H.enemies.clear(); ok(H.scene.children.length===0&&H.live.proj===0,'scene empty '+H.scene.children.length); G.enemies.clear(); ok(G.scene.children.length===0,'scene empty'); H.enemies.update(.016); }
{ console.log('# listeners & wave jump'); const G=world({boss:ARENA('mossking'),spawns:[S('goblin',0,5)]}); const on=G.events.on; let c=0; G.events.on=(a,f)=>{const o=on(a,f);c++;return()=>{c--;o();};}; for(let i=0;i<3;i++)G.enemies.spawnLevel(G.level); ok(c===1,'listeners '+c); G.enemies.clear(); ok(c===0,'after clear '+c); ok(G.scene.children.length===0,'no objects');
  const H=world({boss:ARENA('mossking')}); H.player.pos.set(0,0,34); H.enemies.debug.startBoss(); H.step(2.6); H.enemies.debug.force('quake'); H.step(3.5,()=>{H.player.pos.y=H.enemies.debug.waves.some(w=>!w.done&&Math.abs(w.r-Math.hypot(H.player.pos.x-w.pos.x,H.player.pos.z-w.pos.z))<1)?1.2:0;}); ok(!H.player.hits.length,'rings can be jumped'); }
{ console.log('# respawn'); const G=world({spawns:[S('goblin',0,5),S('wolf',4,5)]}); G.enemies.damage(G.enemies.list[0],99); G.step(.5); G.enemies.respawnNonBoss(); ok(G.enemies.list.length===2&&G.enemies.list.every(e=>e.alive&&e.hp===e.maxHp),'respawn'); }
{ const G=world({spawns:Array.from({length:18},(_,i)=>S(['goblin','archer','wolf','imp','wraith'][i%5],Math.sin(i)*15,Math.cos(i)*15))}); const t=performance.now(); G.step(20); console.log('  perf ms/frame',((performance.now()-t)/1200).toFixed(3)); }
console.log(fails?`${fails} FAILED of ${n}`:`ALL ${n} PASSED`); setTimeout(()=>process.exit(fails?1:0),10);
