import {buildSync} from 'esbuild'
import {strict as assert} from 'node:assert'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
const here=fileURLToPath(new URL('.',import.meta.url))
const src=['base','model','groom','physics','light','software'].map(s=>'export * from "./src/'+s+'"').join('\n')
const bundled=buildSync({stdin:{contents:src,resolveDir:here},bundle:true,format:'cjs',write:false})
const lib={exports:{}}
new Function('module',bundled.outputFiles[0].text)(lib)
const {N,signature,groom,frame,Dynamics,camera,Lighting,fibers,ease,portrait,levels,draw,unit}=lib.exports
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
