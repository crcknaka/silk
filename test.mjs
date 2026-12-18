import {buildSync} from 'esbuild'
import {strict as assert} from 'node:assert'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
const here=fileURLToPath(new URL('.',import.meta.url))
const src=['embedded','base','model','groom','physics','light','software','life','salon','contact','jewels','trim','look'].map(s=>'export * from "./src/'+s+'"').join('\n')
const bundled=buildSync({stdin:{contents:src,resolveDir:here},bundle:true,format:'cjs',target:'es2022',write:false,loader:{'.bin':'binary','.webp':'binary'}})
const lib={exports:{}}
new Function('module',bundled.outputFiles[0].text)(lib)
const {N,signature,groom,frame,Dynamics,camera,Lighting,fibers,ease,portrait,levels,draw,unit,Skirt,Life,COLS,ROWS,deform}=lib.exports
const mesh=portrait()
assert.equal(mesh.vertices.length%10,0)
assert(mesh.vertices.every(Number.isFinite))
assert(mesh.indices.every(n=>n<mesh.vertices.length/10))
console.log('Mesh', mesh.vertices.length/10, 'vertices',mesh.indices.length/3,'triangles')
for(const {g,f} of levels){
 const set=groom(g,signature)
 assert.equal(set.rest.length,g*N*4)
 assert.equal(set.attrs.length,g*4)
 assert.equal(fibers(g,f).length,g*f*8)
 assert(set.rest.every(Number.isFinite))
}
assert.equal(levels.at(-1).g*levels.at(-1).f,122400)
const wgsl=readFileSync(here+'src/compute.wgsl','utf8')
for(const entry of ['gather','selectHair','integrate','constrain','illuminate'])assert(wgsl.includes('fn '+entry+'('))
const count=144
let maxStretch=0
function check(S){
 const p=S.pos,R=S.groom.rest
 assert(p.every(Number.isFinite))
 for(let i=0;i<count;i++){
  const h=i*N*4
  assert(Math.abs(Math.hypot(p[h],p[h+2])-Math.hypot(R[h],R[h+2]))<.001)
  assert.equal(p[h+1],R[h+1])
  for(let j=16;j<N;j++){
   const k=h+j*4
   const distance=Math.hypot(p[k]-p[k-4],p[k+1]-p[k-3],p[k+2]-p[k-2])
   maxStretch=Math.max(maxStretch,distance/R[k+3])
  }
 }
 assert(maxStretch<=1.0281)
}
for(const [cm,curl,stiffness,volume] of [[26,0,1,0],[56,.72,.51,.64],[86,1,0,1]]){
 const G=groom(count,{...signature,cm,curl,volume}),S=new Dynamics(G),f=frame()
 f.stiffness=stiffness
 for(let tick=0;tick<330;tick++){
  f.time+=1/120
  f.wind=tick>=130&&tick<255?1:0
  if(tick===46){
   const k=4*44
   f.mouse=[S.pos[k],S.pos[k+1],0]
   f.grab=f.fresh=true
  }
  if(tick===47)assert(S.hit.some((x,i)=>i%4===0&&x>0))
  if(tick>46&&tick<102){f.mouse[0]-=2.2;f.mouse[1]-=1.6}
  if(tick===102){f.mouse=[5000,5000,0];f.grab=false}
  if(tick>=111&&tick<248)f.spin=.56*Math.sin((tick-111)*.082)
  else f.spin=0
  if(tick===250){Object.assign(f,camera(Math.PI,.15));f.mouse=[44,172,0];f.grab=true;f.tool=1}
  if(tick>=250){f.motion=[-1.6,2,0];f.mouse[1]+=2}
  if(tick===291)f.tool=2
  S.step(f);f.fresh=false
  if(tick%9===0||tick===329)check(S)
 }
 console.log(cm,'cm tested under drag, wind, comb and head rotation')
}
const G=groom(count,signature),S=new Dynamics(G),f=frame()
for(let n=0;n<125;n++){f.time+=1/120;S.step(f)}
const base=S.pos.slice()
f.grab=true;f.fresh=true;f.mouse=[-51,367,0];S.step(f);f.fresh=false
const grabs=[]
for(let i=0;i<count;i++)if(S.hit[i*4]>=16)grabs.push(4*(i*N+S.hit[i*4]))
assert(grabs.length>1)
for(let n=0;n<100;n++){f.time+=1/120;f.mouse[0]-=1.35;f.mouse[1]-=.95;S.step(f)}
const delta=()=>grabs.reduce((d,k)=>d+Math.abs(S.pos[k]-base[k]),0)/grabs.length
const held=delta()
assert(held>40)
f.mouse=[5000,5000,0];f.grab=false
for(let n=0;n<245;n++){f.time+=1/120;S.step(f)}
assert(delta()<held*.33)
console.log('Grab test',grabs.length,'guides. Mean lateral shift',held.toFixed(2),'mm. Residual after release',delta().toFixed(2),'mm')
const F=fibers(count,16),li=new Lighting(count)
function sample(yaw){
 Object.assign(f,camera(yaw,.09))
 const pixels=draw(mesh,G,S,f,{w:256,h:320,s:.47,Y:280,per:16,L:unit(-.73,-.84,.72),C:[115,64,39],bg:0,exposure:1},li,F)
 assert.equal(pixels.length,256*320*3)
 assert(li.data.every(Number.isFinite))
 assert(pixels.some(v=>v>140))
 return createHash('sha256').update(pixels).digest('hex')
}
const first=sample(0)
assert.equal(first,sample(0))
assert.notEqual(first,sample(Math.PI))
console.log('Deterministic software rendering and 180 degree turn OK')
console.log('Max dynamic segment expansion',((maxStretch-1)*100).toFixed(3)+'%')

// Idle life and the skirt.
{
 const body=portrait(),kinds=[0,0,0,0]
 for(let i=3;i<body.anim.length;i+=4)kinds[body.anim[i]]++
 assert(kinds[1]>100,'blink morph');assert(kinds[2]>50,'eye pivots')
 const skirt=new Skirt(body)
 for(let i=3;i<body.anim.length;i+=4)if(body.anim[i]===3)kinds[3]++
 assert(kinds[3]>500,'skirt vertices')
 const g=frame();Object.assign(g,camera(Math.PI,.05))
 const radial=k=>Math.hypot(skirt.pos[k*3],skirt.pos[k*3+2]-skirt.cz)
 let moved=0,inside=0
 g.wind=1
 for(let n=0;n<360;n++){g.time+=1/120;skirt.step(g)}
 for(let k=COLS;k<COLS*ROWS;k++){
  moved=Math.max(moved,Math.hypot(skirt.disp[k*4],skirt.disp[k*4+1],skirt.disp[k*4+2]))
  if(radial(k)<skirt.radius[k]*.999)inside++
 }
 assert(skirt.disp.every(Number.isFinite));assert(moved>8,'wind moves the skirt');assert.equal(inside,0)
 g.wind=0
 for(let n=0;n<1200;n++){g.time+=1/120;skirt.step(g)}
 const settled=Math.max(...Array.from(skirt.disp).map(Math.abs))
 assert(settled<4,'skirt settles: '+settled)
 // Grab the hem in front and pull it sideways.
 const k=(ROWS-1)*COLS+COLS/2,x=skirt.pos[k*3],y=skirt.pos[k*3+1],z=skirt.pos[k*3+2]
 Object.assign(g,{grab:true,fresh:true,tool:0,mouse:[x*g.right[0]+y*g.right[1]+z*g.right[2],x*g.down[0]+y*g.down[1]+z*g.down[2],0],radius:36})
 skirt.step(g);g.fresh=false;assert(skirt.held>=0,'hem picked')
 g.mouse[0]+=60
 for(let n=0;n<120;n++){g.time+=1/120;skirt.step(g)}
 const pulled=Math.hypot(...[0,1,2].map(c=>skirt.disp[skirt.held*4+c]))
 assert(pulled>25,'hem follows the pointer: '+pulled)
 // The gaze reacts to the pointer late, turns the head a little and lets go later.
 {
  const look=new Life(),q={...frame(),...camera(Math.PI,0)},run=s=>{for(let n=0;n<s*120;n++){q.time+=1/120;look.step(q,1/120)}}
  run(1.5);const before=look.pose.yaw
  look.watch={x:200,y:122,on:true};run(.2);assert(Math.abs(look.pose.yaw-before)<.07,'no instant reaction')
  run(1.1);const eyes=look.pose.yaw-before,head=look.pose.turn
  assert(Math.abs(eyes)>.15,'eyes follow: '+eyes);assert(Math.abs(head)>.06&&Math.abs(head)<.21&&Math.sign(head)===Math.sign(eyes),'head follows: '+head)
  look.watch.x=-200;run(1.5);assert(Math.sign(look.pose.yaw)===-Math.sign(eyes),'other side')
  run(9);assert(Math.abs(look.pose.turn)<.03,'the glance returns to the camera')
  let part=0,purse=0;for(let n=0;n<40;n++){run(.5);part=Math.max(part,look.pose.part);purse=Math.max(purse,look.pose.purse);assert(look.pose.part>=0&&look.pose.part<=1&&look.pose.purse<=.6)}
  assert(part>.3&&purse>.15,'the mouth moves: '+part+' '+purse)
  assert(body.talk.some(v=>Math.abs(v)>1),'mouth morphs')
 }
 const life=new Life(),h=frame();let closed=0
 for(let n=0;n<120*10;n++){h.time+=1/120;life.step(h,1/120);closed=Math.max(closed,life.pose.blink)}
 assert(closed>.95,'blinks')
 const posed=deform(body,{...life.pose,blink:1},skirt.disp)
 assert(posed.vertices.every(Number.isFinite))
 console.log('Life: blink',kinds[1],'vertices, skirt',kinds[3],'vertices, wind',moved.toFixed(1),'mm, settles to',settled.toFixed(2),'mm, pulled',pulled.toFixed(1),'mm')
}

// A complete salon pass on the same live guides, using the actual body geometry.
{
 const {Salon,defaults,bodyShell,Jewels,localPoint,worldPoint}=lib.exports
 const body=portrait(),shell=bodyShell(body),jewels=new Jewels(body)
 assert(shell.every(Number.isFinite));assert(shell.filter((x,i)=>i%4===2&&x>0).length>3000)
 const g=groom(144,signature);g.shell=shell
 const salon=new Salon(g),sim=new Dynamics(g),f=frame()
 const step=n=>{for(let i=0;i<n;i++){f.time+=1/120;sim.step(f);f.fresh=false}}
 step(95)
 const free=sim.pos.slice(),base=g.rest.slice()
 // Idle time on dry hair must never be subtracted from the next stroke.
 salon.paint(sim.pos,f,300,defaults);salon.soak(1);salon.paint(sim.pos,f,.25,defaults)
 assert(salon.wetness>.99&&salon.wetness<1)
 salon.soak(0);salon.checkpoint()
 Object.assign(f,{tool:5,grab:true,radius:50,mouse:[-70,302,0]})
 for(let i=0;i<36;i++)salon.paint(sim.pos,f,1/60,defaults)
 assert(salon.wetness>.001&&salon.wetness<.22)
 assert(g.wet.some(x=>x>.95))
 assert(g.wet.every((x,k)=>sim.pos[k*4]<25||x===0),'mist stays on the left')
 assert(g.rest.every((x,i)=>i%4!==3||x===base[i]),'rest lengths remain unchanged')
 const mist=salon.wetness
 assert(salon.undo());assert.equal(salon.wetness,0);assert.deepEqual(g.rest,base)
 Object.assign(f,{tool:1,motion:[5,.35,0]})
 for(let i=0;i<30;i++){f.mouse[0]+=4;salon.paint(sim.pos,f,1/60,defaults);step(2)}
 f.grab=false;f.motion=[0,0,0];step(195)
 const shift=sim.pos.reduce((max,x,i)=>i%4===0?Math.max(max,Math.abs(x-free[i])):max,0)
 assert(shift>9,'comb persists at rest '+shift)
 assert(salon.memory.some(x=>x>15));salon.unstyle();assert.deepEqual(g.rest,base)
 step(130)
 f.mouse=[-46,274,0];f.tool=7
 salon.pin(sim.pos,f)
 assert.equal(salon.clips.length,1);assert(salon.clips[0].indices.length>1)
 const gold=jewels.update(0,salon.clips)
 assert(gold.some(x=>x===6));assert(gold.every(Number.isFinite))
 step(70)
 const up=new Salon(groom(288,signature));up.transfer(salon,true)
 assert.equal(up.clips.length,1);up.clear();assert(up.g.pins.every(x=>x===0))
 salon.pin(sim.pos,f);assert.equal(salon.clips.length,0);assert(g.pins.every(x=>x===0))
 const rates=[]
 Object.assign(f,{tool:6,grab:true,motion:[1,0,0],mouse:[-85,303,0],radius:64})
 for(const heat of [0,1]){
  salon.soak(1)
  for(let i=0;i<28;i++)salon.paint(sim.pos,f,1/60,{...defaults,heat})
  rates.push(1-salon.wetness)
 }
 assert(rates[1]>rates[0]*2,'heat accelerates drying')
 assert(salon.memory.some(x=>x!==0))
 console.log('Salon: local mist', (mist*100).toFixed(2)+'%, max comb shift',shift.toFixed(1)+' mm, hot/cold drying ratio',(rates[1]/rates[0]).toFixed(1))
 for(const tie of [1,2]){
  const h=groom(count,{...signature,tie});h.shell=shell
  const look=new Salon(h);look.transfer(salon,false)
  assert.equal(look.wetness,salon.wetness);assert(look.memory.every(x=>x===0))
  const tail=new Dynamics(h)
  assert(jewels.update(tie,[]).every(Number.isFinite))
  Object.assign(f,{grab:false,tool:4,motion:[0,0,0],wind:.26,spin:.62,tilt:-.224})
  const q=[20,114,64]
  assert(worldPoint(localPoint(q,f),f).every((x,i)=>Math.abs(x-q[i])<.001))
  for(let i=0;i<115;i++){
   f.spin=.68*Math.sin(i/15);f.tilt=-.256*Math.cos(i/17);tail.step(f)
  }
  assert(tail.pos.every(Number.isFinite))
  let deepest=0
  for(let i=0;i<count;i++){
   const k=i*N*4+60
   assert(Math.hypot(h.rest[k],h.rest[k+1]-(tie===1?184:82))<=14.001)
   deepest=Math.max(deepest,tail.pos[(i*N+63)*4+1])
   for(let j=16;j<N;j++){
    const at=i*N*4+j*4,p=tail.pos
    assert(Math.hypot(p[at]-p[at-4],p[at+1]-p[at-3],p[at+2]-p[at-2])<h.rest[at+3]*1.029)
   }
  }
  assert(deepest>395,'tail reaches below the shoulders at 56 cm')
  console.log(tie===1?'Low tie':'High tie',deepest.toFixed(1)+' mm, tilt & stretch OK')
 }
}

// Regression: no horizontal release seam, floating forehead or inverted wet bob.
{
 const {scalpFit,bodyShell,Salon,worldPoint}=lib.exports
 const skull=scalpFit(mesh),body=bodyShell(mesh)
 for(const tie of [0,1,2]){
  const g=groom(288,{...signature,tie},skull,body),r=g.rest,heights=[]
  let maxLift=0
  for(let i=0;i<g.count;i++){
   const k=i*256
   const x=r[k]/75,y=(r[k+1]-115)/110,z=(r[k+2]-10)/95
   const dist=Math.hypot(x,y,z),radius=skull(x/dist,y/dist,z/dist)
   maxLift=Math.max(maxLift,Math.abs((dist-radius)*110))
   heights.push(r[k+61])
   for(let j=16;j<64;j++){
    const a=k+4*j
    if(r[a+1]<256||r[a+1]>590||Math.abs(r[a])>220)continue
    const h=4*(Math.round(r[a]/5+48)+97*Math.round(r[a+1]/5))
    if(body[h+2])assert(r[a+2]<=body[h]||r[a+2]>=body[h+1],'initial shoulder penetration')
   }
  }
  assert(maxLift<.8,'roots fit the sampled skin: '+maxLift)
  if(!tie){
   assert(Math.max(...heights)-Math.min(...heights)>24,'all guides released on one plane')
   assert(new Set(heights.map(Math.round)).size>22)
  }
  const sim=new Dynamics(g),f=frame()
  let distortion=0
  for(let it=0;it<82;it++){
   f.time+=1/120;sim.step(f)
   for(let k=0;k<sim.pos.length;k+=4)
    distortion=Math.max(distortion,Math.hypot(sim.pos[k]-r[k],sim.pos[k+1]-r[k+1],sim.pos[k+2]-r[k+2]))
  }
  assert(distortion<96,'unstable bind pose: '+distortion)
  f.spin=.62;f.tilt=-.22
  sim.step(f)
  for(let k=0;k<sim.pos.length;k+=256){
   const q=worldPoint([r[k],r[k+1],r[k+2]],f)
   assert(q.every((x,j)=>Math.abs(x-sim.pos[k+j])<.001),'root detached from turning head')
  }
  console.log('Scalp fit',tie,'max radial offset',maxLift.toFixed(2)+' mm, idle travel',distortion.toFixed(1)+' mm')
 }
 const bob=groom(144,{...signature,cm:26,curl:1,volume:1,part:1},skull,body)
 const f=frame(),sim=new Dynamics(bob),style=new Salon(bob)
 style.soak(1)
 for(let n=0;n<245;n++){
  f.wind=n>120&&n<166?.7:0
  f.spin=n>120&&n<166?.45*Math.sin(Math.PI*(n-120)/46):0
  f.time+=1/120;sim.step(f)
  if(n===100||n===244){
   let down=0
   for(let i=0;i<bob.count;i++){
    const k=256*i
    if(sim.pos[k+253]-sim.pos[k+61]>54)down++
   }
   assert(down/bob.count>.97,'short wet locks curled back toward the eyes')
  }
 }
 console.log('Wet bob settles below the temples before and after head motion')
}

// Fringe, scissors, dye and braids on the real head.
{
 const {scalpFit,bodyShell,Salon,Trim,POOL,packTint,packStyle,STYLE_W,BAND}=lib.exports
 const skull=scalpFit(mesh),body=bodyShell(mesh),make=(o,n=288)=>groom(n,{...signature,...o},skull,body)
 for(const bang of [1,2,3])for(const tie of [0,1,4]){
  const g=make({bang,tie}),r=g.rest;let n=0,low=0
  for(let i=0;i<g.count;i++){
   if(g.attrs[4*i]<1.5)continue
   const k=i*256;n++;low=Math.max(low,r[k+253])
   assert(r[k+62]<-40,'a fringe falls over the forehead')
   for(let j=16;j<N;j++)assert(r[k+4*j+1]>=r[k+4*j-3]-.5,'a fringe hangs down')
  }
  assert(n>g.count*.06&&n<g.count*.3,'fringe share '+n/g.count)
  assert(r.every(Number.isFinite))
  if(bang!==2)assert(low<172,'the fringe leaves the mouth open: '+low)
 }
 // The fringe follows a turning head as a whole.
 {
  const g=make({bang:1}),sim=new Dynamics(g),f=frame(),i=[...Array(g.count).keys()].find(i=>g.attrs[4*i]>1.5),k=i*256+252
  for(let n=0;n<160;n++){f.time+=1/120;f.spin=Math.min(.6,n*.01);sim.step(f)}
  const a=Math.atan2(sim.pos[k],-sim.pos[k+2])-Math.atan2(g.rest[k],-g.rest[k+2])
  assert(Math.abs(Math.abs(a)-.6)<.16,'fringe turn '+a)
 }
 // Scissors: only the near layer is cut, ends fall and leave, undo and regrow restore.
 const g=make({}),salon=new Salon(g),f={...frame(),...camera(0,0)}
 salon.checkpoint()
 const ends=[]
 for(let x=-200;x<200;x+=20)ends.push(...salon.snip(g.rest,f,[x,380],[x+20,380]))
 const cut=g.cut.filter(v=>v<1).length
 assert(cut>g.count*.4&&ends.length>cut*.8,'cut '+cut)
 for(let i=0;i<g.count;i++){
  const k=i*256
  if(g.cut[i]===1){for(let j=18;j<N;j++)assert(!(g.rest[k+4*j+2]>60&&g.rest[k+4*j-3]<375&&g.rest[k+4*j+1]>385),'missed strand '+i);continue}
  const at=g.cut[i]*63,j=Math.floor(at),y=g.rest[k+4*j+1]+(at-j)*(g.rest[k+4*Math.min(63,j+1)+1]-g.rest[k+4*j+1])
  assert(Math.abs(y-380)<1.5,'cut line '+y)
 }
 assert.equal(salon.snip(g.rest,f,[-200,420],[200,420]).length,0,'nothing left below the cut')
 const trim=new Trim();trim.add(ends,g.count);assert(trim.count>20&&trim.count<=POOL)
 const top=trim.pos[1];for(let n=0;n<60;n++)trim.step(body)
 assert(trim.pos[1]>top+20,'ends fall');assert(trim.pos.every(Number.isFinite));assert(trim.light(f.right,f.down,f.view,[0,-1,0]).every(Number.isFinite))
 for(let n=0;n<700;n++)trim.step(body)
 assert.equal(trim.count,0,'ends leave the scene')
 // A haircut keeps its length when the shape changes.
 const next=new Salon(make({tie:1,curl:.2}));next.transfer(salon,false);assert(next.trimmed)
 const restored=new Salon(make({},576));restored.transfer(salon,true);assert.equal(restored.g.cut[5+288],g.cut[5])
 assert(salon.undo());assert(!salon.trimmed)
 // The brush dyes what it touches, the eraser washes it out.
 Object.assign(f,{mouse:[-40,300,0],radius:24})
 salon.checkpoint()
 for(let n=0;n<30;n++)salon.dye(g.rest,f,1/60,[234,112,152])
 let full=0
 for(let k=0;k<g.count*N;k++)if(g.tint[4*k+3]>200){
  full++;assert(Math.hypot(g.rest[4*k]+40,g.rest[4*k+1]-300)<24);assert(Math.abs(g.tint[4*k]-234)<4)
 }
 assert(full>10);const packed=packTint(g.tint,new Float32Array(g.count*N))
 assert(packed.every(v=>Number.isInteger(v)&&v<2**24));assert.equal(packStyle(g,g.count).length,g.count*STYLE_W*4)
 for(let n=0;n<240;n++)salon.dye(g.rest,f,1/60,null)
 assert(g.tint.filter((v,i)=>i%4===3&&v>60).length<full*.3,'washed out')
 assert(salon.undo());assert(!salon.dyed)
 salon.tone('ends',[40,90,200])
 for(let i=0;i<g.count;i++){assert.equal(g.tint[(i*N+3)*4+3],0);assert(g.tint[(i*N+63)*4+3]>200)}
 salon.tone(null,null);assert(!salon.dyed)
 console.log('Fringe, scissors and dye:',cut,'guides cut,',ends.length,'ends,',full,'nodes dyed')
 // A clip below the cut falls with the ends it held; undo brings it back.
 {
  const h=make({}),art=new Salon(h),q={...frame(),...camera(0,0)}
  Object.assign(q,{mouse:[20,470,0]})
  assert.match(art.pin(h.rest,q),/закреплена/);assert.equal(art.clips.length,1)
  const below=art.clips[0].indices.length;art.checkpoint()
  const ends=[];let dropped=0
  for(let x=-200;x<200;x+=20){ends.push(...art.snip(h.rest,q,[x,400],[x+20,400]));dropped+=art.dropped}
  assert.equal(art.clips.length,0,'the clip lets go');assert.equal(dropped,1)
  assert(h.pins.every(v=>v===0),'no pin is left in the air')
  const carrier=ends.filter(e=>e.clip);assert.equal(carrier.length,1)
  const air=new Trim();air.add(ends,h.count);assert.equal(air.clips.length,1)
  const start=air.carried()[0].centre[1];for(let n=0;n<80;n++)air.step(body)
  assert(air.carried()[0].centre[1]>start+20,'the clip falls');for(let n=0;n<700;n++)air.step(body)
  assert.equal(air.clips.length,0,'and leaves with its end')
  assert(art.undo());assert.equal(art.clips.length,1);assert(h.pins.some(v=>v>0))
  console.log('Clip falls with the cut ends:',below,'strands held')
 }
 // The curling iron winds a lock and shortens it, the flat iron smooths it; segment
 // lengths of the rest shape never change, so the solver can hold it.
 {
  const h=make({curl:.5}),art=new Salon(h),q={...frame(),...camera(0,0),radius:30,mouse:[0,420,0]}
  const span=(a,i)=>Math.hypot(a[i*256+252]-a[i*256+64],a[i*256+253]-a[i*256+65],a[i*256+254]-a[i*256+66])
  const wiggle=(a,i)=>{let w=0;for(let j=24;j<60;j++){if(art.twist[i*N+j]>-.5)continue;const k=i*256+4*j;w+=Math.abs(a[k-4]+a[k+4]-2*a[k])+Math.abs(a[k-2]+a[k+6]-2*a[k+2])}return w}
  const before=h.rest.slice();art.checkpoint()
  for(let n=0;n<60;n++)art.iron(h.rest.slice(),q,1/60,1)
  const hot=[...Array(h.count).keys()].filter(i=>art.ironed[i]);assert(hot.length>8,'ironed '+hot.length)
  for(const i of hot){
   for(let j=17;j<N;j++){const k=i*256+4*j;assert(Math.abs(Math.hypot(h.rest[k]-h.rest[k-4],h.rest[k+1]-h.rest[k-3],h.rest[k+2]-h.rest[k-2])-h.rest[k+3])<.01,'length kept')}
  }
  const shorter=hot.filter(i=>span(h.rest,i)<span(before,i)-15).length;assert(shorter>hot.length*.5,'curls shorten '+shorter)
  art.undo();assert(!art.curled);assert(h.rest.every((v,k)=>Math.abs(v-before[k])<1e-3))
  // A stroke down the lock, as with a real flat iron.
  for(let n=0;n<3;n++)for(let y=330;y<700;y+=6){q.mouse=[0,y,0];art.iron(h.rest.slice(),q,1/60,-1)}
  const flat=[...Array(h.count).keys()].filter(i=>wiggle(before,i)>1),smooth=flat.filter(i=>wiggle(h.rest,i)<wiggle(before,i)*.7).length;assert(flat.length>8&&smooth>flat.length*.6,'flat iron smooths '+smooth+' of '+flat.length)
  art.unstyle();assert(!art.curled)
  console.log('Iron:',hot.length,'guides curled,',shorter,'shorter,',smooth,'smoothed')
 }
 // The share link carries the haircut and the dye, from any density to any other.
 {
  const {capture,encode,decode,restore}=lib.exports
  const src=make({bang:2},1008),art=new Salon(src),q={...frame(),...camera(0,0)}
  for(let x=-200;x<200;x+=20)art.snip(src.rest,q,[x,400],[x+20,400])
  art.tone('roots',[44,90,194]);Object.assign(q,{mouse:[30,330,0],radius:30})
  for(let n=0;n<30;n++)art.dye(src.rest,q,1/60,[234,112,152])
  const text=await encode(capture(src)),hair=await decode(text)
  assert(text.length>20&&text.length<6000&&/^[\w-]+$/.test(text),'link '+text.length)
  assert.equal(await decode('garbage!'),null)
  for(const n of [360,1008,1296]){
   const dst=make({bang:2},n);restore(dst,hair)
   for(let i=0;i<Math.min(n,1008);i++)assert(Math.abs(dst.cut[i]-src.cut[i])<.005,'cut '+i)
   if(n>1008)for(let i=1008;i<n;i++)assert(Math.abs(dst.cut[i]-src.cut[i-1008])<.005)
   // Roots stay blue on every lock, the pink stroke shows where it was laid.
   for(let i=0;i<n;i+=7){const k=(i*N+2)*4;assert(dst.tint[k+3]>150&&Math.abs(dst.tint[k+2]-194)<12,'roots '+i)}
   let pink=0;for(let i=0;i<Math.min(n,1008);i++)for(let j=0;j<N;j++){const k=(i*N+j)*4;if(src.tint[k]>200&&src.tint[k+3]>200&&dst.tint[k]>180&&dst.tint[k+3]>120)pink++}
   assert(pink>20,'pink '+pink)
  }
  const raw=lib.exports.encode,withoutStreams=globalThis.CompressionStream;globalThis.CompressionStream=undefined
  const plain=await raw(capture(src));globalThis.CompressionStream=withoutStreams
  assert((await decode(plain)).cut.length===1008)
  console.log('Share link with cut and dye:',text.length,'characters, uncompressed',plain.length)
 }
 // Braids keep their weave while the head turns, the wind blows and a hand pulls.
 for(const tie of [3,4]){
  const h=make({tie}),sim=new Dynamics(h),q={...frame(),...camera(tie===3?0:Math.PI,0)},side=i=>tie===4&&i%2?1:0
  const width=p=>{
   let worst=0
   for(const s of tie===4?[0,1]:[0])for(const j of [30,42,BAND+1]){
    const m=[0,0,0];let n=0
    for(let i=0;i<h.count;i++)if(side(i)===s){for(let c=0;c<3;c++)m[c]+=p[(i*N+j)*4+c];n++}
    let d=0
    for(let i=0;i<h.count;i++)if(side(i)===s)d+=Math.hypot(...[0,1,2].map(c=>p[(i*N+j)*4+c]-m[c]/n))
    worst=Math.max(worst,d/n)
   }
   return worst
  }
  const calm=width(h.rest);let loosest=0,sway=0
  for(let n=0;n<420;n++){
   q.time+=1/120;q.wind=n<200?1:0;q.spin=.6*Math.sin(n/22)
   if(n===220)Object.assign(q,{grab:true,fresh:true,tool:0,mouse:[tie===3?0:80,430,0],radius:40})
   if(n>220&&n<300){q.mouse[0]+=1;q.mouse[1]-=.8}
   if(n===330)q.grab=false
   sim.step(q);q.fresh=false
   loosest=Math.max(loosest,width(sim.pos));sway=Math.max(sway,Math.abs(sim.pos[252]-h.rest[252]))
  }
  assert(sim.pos.every(Number.isFinite));assert(sway>15,'the braid moves: '+sway);assert(loosest<calm*2.2+4,'the braid holds together: '+calm+' -> '+loosest)
  console.log(tie===3?'Braid':'Two braids','mean radius',calm.toFixed(1),'mm, at most',loosest.toFixed(1),'mm under load, sway',sway.toFixed(0),'mm')
 }
}

// Compressible volume: the mass gives under load and springs back in about two seconds.
{
 const {squash,scalpFit,bodyShell}=lib.exports
 // The shader carries its own copy of the constants. Both solvers must agree.
 for(const [name,value] of Object.entries(squash)){
  const m=wgsl.match(new RegExp('const squash'+name[0].toUpperCase()+name.slice(1)+'=(-?[\\d.]+);'))
  assert(m,'compute.wgsl is missing squash'+name)
  assert.equal(Number(m[1]),value,'squash.'+name+' differs from the shader')
 }
 const stock={...squash}
 // Compaction switched off reproduces the solver of 3.9.
 const rigid={weight:0,water:0,hand:0,comb:0,air:0,dryer:0,spring:0,pack:0,sag:0,squeeze:0}
 const skull=scalpFit(mesh),body=bodyShell(mesh),guides=192,reach=68,at=250
 let outside=0,inSkin=0
 function solve(mode,wet,press,marks){
  Object.assign(squash,stock,mode)
  const g=groom(guides,{...signature,volume:1},skull,body);g.shell=body
  if(wet)g.wet.fill(wet)
  const S=new Dynamics(g),f={...frame(),...camera(0,0)},shots=[]
  let tick=0
  const run=n=>{for(let i=0;i<n;i++){
   f.time+=1/120;S.step(f)
   for(let k=3;k<S.pos.length;k+=4)if(!(S.pos[k]>=0&&S.pos[k]<=1))outside++
   // The weakened spring must not let a node through the scalp.
   if(tick++%10===0)for(let q=0;q<guides;q++)for(let j=4;j<N;j++){
    const k=(q*N+j)*4
    if(S.pos[k+1]>=234||g.rest[k+1]<=80)continue
    inSkin=Math.max(inSkin,(1-Math.hypot(S.pos[k]/82,(S.pos[k+1]-110)/112,(S.pos[k+2]-4)/90))*110)
   }
  }}
  run(360);shots.push(S.pos.slice())
  if(!marks)return shots[0]
  if(press)Object.assign(f,{tool:0,grab:true,radius:reach,mouse:[0,at,0]})
  run(6);shots.push(S.pos.slice())
  run(234);shots.push(S.pos.slice())
  Object.assign(f,{grab:false,mouse:[5000,5000,0]})
  for(let n=0;n<3;n++){run(240);shots.push(S.pos.slice())}
  return shots
 }
 const held=solve(stock,0,true,true),loose=solve(stock,0,false,true)
 // Guides the palm covers, picked on the untouched run so the choice is neutral.
 const under=[]
 for(let i=0;i<guides;i++)for(let j=4;j<N;j++){
  const k=(i*N+j)*4
  if(loose[0][k]**2+(loose[0][k+1]-at)**2<reach*reach)under.push(k)
 }
 assert(under.length>300,'the palm covers a part of the mass: '+under.length)
 const grip=p=>{let s=0;for(const k of under)s+=Math.hypot(p[k],p[k+2]-10);return s/under.length}
 const packed=i=>{let m=0;for(const k of under)m=Math.max(m,held[i][k+3]);return m}
 const dent=i=>grip(loose[i])-grip(held[i])
 assert.equal(outside,0,'compaction stays between 0 and 1')
 assert(packed(0)<.4&&packed(1)>.6&&packed(2)>.95,'the palm packs the mass within 0.05 s: '+packed(1))
 assert(dent(0)<.05&&dent(2)>2,'the mass sinks toward the head under the palm: '+dent(2))
 assert(dent(3)<dent(2)*.8&&dent(4)<dent(2)*.7&&dent(4)>.05,'the volume returns over seconds, not at once: '+dent(3)+' '+dent(4))
 assert(dent(5)<.9,'the volume comes back: '+dent(5))
 // Water is a load of its own: wet hair loses more of its width than in 3.9.
 const dry39=solve(rigid,0),wet39=solve(rigid,1),dryNow=solve(stock,0),wetNow=solve(stock,1)
 const width=p=>{let m=0;for(let i=0;i<guides;i++)for(let j=4;j<N;j++)m=Math.max(m,Math.abs(p[(i*N+j)*4]));return m}
 const was=width(dry39)-width(wet39),now=width(dryNow)-width(wetNow)
 assert(was>5&&now>was+4,'wet hair sits closer to the head than in 3.9: '+was+' -> '+now)
 assert(Math.abs(width(dryNow)-width(dry39))<3,'dry hair keeps the silhouette of 3.9')
 assert(inSkin<.25,'no node is pushed through the scalp: '+inSkin)
 Object.assign(squash,stock)
 console.log('Compaction: palm packs to',packed(2).toFixed(2),'in 2 s, mass sinks',dent(2).toFixed(2),
  'mm, back to',dent(4).toFixed(2),'mm after 2 s and',dent(5).toFixed(2),'mm after 6 s')
 console.log('Wet hair narrows by',was.toFixed(1),'mm in 3.9 and',now.toFixed(1),'mm now; deepest reach into the scalp',inSkin.toFixed(2),'mm')
}
