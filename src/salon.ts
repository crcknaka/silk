import {N,V,abs,cos,dot,ease,hypot,max,min,mix,sat,sin,sqrt} from './base'
import type {Groom} from './groom'
import type {Frame} from './physics'
export type Clip={centre:V,normal:V,along:V,indices:number[]}
export type Settings={hold:number;heat:number;power:number}
export const defaults:Settings={hold:.78,heat:.68,power:.7}
export function localPoint(p:V,f:Frame):V{
 const r=ease(255,205,p[1]),a=-f.spin*r,x=cos(a)*p[0]+sin(a)*p[2],z=cos(a)*p[2]-sin(a)*p[0]
 const b=-r*f.tilt
 return [x,146+cos(b)*(p[1]-146)-sin(b)*z,cos(b)*z+sin(b)*(p[1]-146)]
}
export function worldPoint(p:V,f:Frame):V{
 const r=ease(255,205,p[1]),b=r*f.tilt,a=f.spin*r
 const y=(p[1]-146)*cos(b)-p[2]*sin(b)+146,z=p[2]*cos(b)+(p[1]-146)*sin(b)
 return [p[0]*cos(a)+z*sin(a),y,z*cos(a)-p[0]*sin(a)]
}
// Each sampled point has three independent properties: original shape, persistent
// comb displacement and saturation. Wetting never changes segment lengths.
export class Salon{
 // Bounded stroke history. Dynamic velocities continue to settle after undo.
 history:{memory:Float32Array,wet:Float32Array}[]=[]
 checkpoint(){
  if(this.history.length>=6)this.history.shift()
  this.history.push({memory:this.memory.slice(),wet:this.g.wet.slice()})
 }
 undo(){
  const item=this.history.pop()
  if(!item)return false
  this.memory.set(item.memory);this.g.wet.set(item.wet);this.elapsed=0;this.sync()
  return true
 }
 base:Float32Array;memory:Float32Array;damp:Float32Array
 clips:Clip[]=[];wetness=0;elapsed=0
 constructor(public g:Groom){
  this.base=g.rest.slice()
  this.memory=new Float32Array(g.rest.length)
  this.damp=new Float32Array(g.rest.length)
  const R=this.base
  // Bundle targets share the centre of their lock, retaining some natural wave.
  const mean=new Float32Array(72*N*4)
  for(let k=0;k<R.length;k+=4){
   const q=k%mean.length
   mean[q]+=R[k];mean[q+2]+=R[k+2];mean[q+3]++
  }
  for(let k=0;k<R.length;k+=4){
   const q=k%mean.length,r=k-k%(N*4),j=(k/4)%64
   // Wetness can straighten free lengths without dragging short locks
   // through the ear toward a target on the other side of the shoulder.
   const drop=R[k+1]-R[r+61],t=ease(15,35,j)*ease(0,104,drop),mx=mean[q]/mean[q+3],mz=mean[q+2]/mean[q+3]
   const x0=g.tie?0:R[r+60]*.89
   const z0=g.tie?(g.tie===2?162:148):(g.attrs[(r/N)+3]<0?-53-57*ease(248,462,R[k+1]):121)
   const settle=ease(60,230,drop)
   this.damp[k]=(mix(mx,x0,.54*settle)-R[k])*t
   this.damp[k+1]=t*min((j-15)*.25,max(0,drop*.043))
   this.damp[k+2]=(mix(mz,z0,.48*settle)-R[k+2])*t
  }
 }
 sync(){
  const {rest,wet}=this.g
  let sum=0
  for(let i=0,k=0;i<wet.length;i++,k+=4){
   const m=wet[i];sum+=m
   for(let c=k;c<k+3;c++)rest[c]=this.base[c]+this.memory[c]*(1-.42*m)+m*this.damp[c]
  }
  this.wetness=sum/wet.length
 }
 transfer(prev:Salon,keepShape:boolean){
  for(let i=0;i<this.g.count;i++){
   const source=i%prev.g.count
   this.g.wet.set(prev.g.wet.subarray(source*N,(source+1)*N),i*N)
   if(keepShape)this.memory.set(prev.memory.subarray(source*N*4,(source+1)*N*4),i*N*4)
  }
  if(keepShape)for(const clip of prev.clips){
   const indices:number[]=[]
   for(const i of clip.indices){
    for(let n=i;n<this.g.count;n+=prev.g.count){
     this.g.pins.set(prev.g.pins.subarray(4*i,4*i+4),4*n);indices.push(n)
    }
   }
   if(indices.length)this.clips.push({...clip,indices})
  }
  this.sync()
 }
 soak(wet:number){this.elapsed=0;this.g.wet.fill(wet);this.sync()}
 unstyle(){this.memory.fill(0);this.sync()}
 clear(){this.clips=[];this.g.pins.fill(0)}
 detach(index:number){
  const [clip]=this.clips.splice(index,1)
  if(clip)for(const i of clip.indices)this.g.pins.fill(0,i*4,i*4+4)
 }
 pin(p:Float32Array,f:Frame){
  const {right:R,down:U,view:V,mouse:m}=f
  const remove=this.clips.findIndex(clip=>{
   const c=worldPoint(clip.centre,f)
   return hypot(dot(c,R)-m[0],dot(c,U)-m[1])<28
  })
  if(remove>=0){this.detach(remove);return 'Заколка снята'}
  if(this.clips.length>=5)return 'Сначала снимите одну из пяти заколок'
  const candidates:number[]=[]
  let nearest=-Infinity,closest=Infinity,k0=-1
  for(let id=0;id<this.g.count;id++){
   if(this.g.pins[4*id])continue
   let d=32*32,chosen=-1,depth=0
   for(let j=16;j<N;j++){
    const k=(id*N+j)*4,x=p[k],y=p[k+1],z=p[k+2]
    const du=x*R[0]+z*R[2]-m[0],dv=x*U[0]+y*U[1]+z*U[2]-m[1],q=du*du+dv*dv
    if(q<d){d=q;chosen=k;depth=x*V[0]+y*V[1]+z*V[2]}
   }
   if(chosen<0)continue
   candidates.push(chosen)
   if(d<closest){k0=chosen;closest=d}
   if(d<18*18)nearest=max(nearest,depth)
  }
  if(k0<0||closest>22*22)return 'Нажмите на прядь ниже виска'
  if(!Number.isFinite(nearest))nearest=dot([p[k0],p[k0+1],p[k0+2]],V)
  const pos=(k:number):V=>[p[k],p[k+1],p[k+2]]
  const centre:V=[0,0,0],indices:number[]=[]
  for(let c=0;c<3;c++)centre[c]=R[c]*m[0]+U[c]*m[1]+V[c]*(nearest+7)
  const fixed=localPoint(centre,f)
  const dir=(v:V):V=>{
   const b=localPoint([centre[0]+v[0],centre[1]+v[1],centre[2]+v[2]],f)
   return [b[0]-fixed[0],b[1]-fixed[1],b[2]-fixed[2]]
  }
  for(const k of candidates){
   const P=pos(k),z=dot(P,V),x=dot(P,R)-m[0],y=dot(P,U)-m[1]
   if(z<nearest-48||z>nearest+12||abs(y)>.56*32||abs(x)>29)continue
   const id=Math.floor(k/256),j=(k/4)%64
   const target:V=[0,0,0]
   for(let c=0;c<3;c++)target[c]=centre[c]+R[c]*x*.59+U[c]*y*.32-V[c]*(10+.19*(nearest-z))
   this.g.pins.set([j,...localPoint(target,f)],4*id)
   indices.push(id)
  }
  if(!indices.length)return 'Выберите более густую прядь'
  this.clips.push({centre:fixed,normal:dir(V),along:dir(R),indices})
  return 'Прядь закреплена · нажмите ещё раз, чтобы снять'
 }
 // Paint at most once per display frame. The position sample is asynchronous
 // on GPU. Each stroke accumulates a bounded displacement in world coordinates.
 paint(p:Float32Array,f:Frame,dt:number,settings:Settings){
  const {tool,grab,mouse:M,motion:D,right:R,down:U,view:V}=f
  const comb=grab&&tool===1,spray=grab&&tool===5,fan=grab&&tool===6
  this.elapsed+=dt
  if(!comb&&!spray&&!fan){
   if(this.wetness<=0){this.elapsed=0;return false}
   if(this.elapsed<.20)return false
   const loss=this.elapsed*(.006+f.wind*.024)
   const wet=this.g.wet
   for(let h=0;h<wet.length;h++)wet[h]=max(0,wet[h]-loss)
   this.sync();this.elapsed=0;return true
  }
  this.elapsed=0
  const {wet}=this.g,mem=this.memory
  const radius=f.radius*(fan?1.42:spray?1.62:1.55)
  const speed=hypot(D[0],D[1]),sx=D[0]/(speed||1),sy=D[1]/(speed||1)
  let depth=-1e5
  if(!fan)for(let k=0;k<p.length;k+=8){
   const x=p[k],y=p[k+1],z=p[k+2]
   const dx=x*R[0]+z*R[2]-M[0],dy=x*U[0]+y*U[1]+z*U[2]-M[1]
   if(dx*dx+dy*dy<radius*radius*.65)depth=max(depth,x*V[0]+y*V[1]+z*V[2])
  }
  for(let k=0,i=0;k<p.length;k+=4,i++){
   const x=p[k],y=p[k+1],z=p[k+2],j=i%N
   const dx=x*R[0]+z*R[2]-M[0],dy=x*U[0]+y*U[1]+z*U[2]-M[1]
   const along=fan?sat(dx*sx+dy*sy,0,187):0
   const rr=radius+along*.36
   const dist=((dx-sx*along)**2+(dy-sy*along)**2)/(rr*rr)
   if(dist>1)continue
   const depthMask=fan?1:ease(spray?142:97,18,depth-x*V[0]-y*V[1]-z*V[2])
   const impact=(1-dist)**2*depthMask*(1-.59*along/187)
   const gain=dt*impact
   if(spray){wet[i]=min(1,wet[i]+gain*3.5);continue}
   const was=wet[i]
   if(fan)wet[i]=max(0,was-gain*(.26+2.35*settings.heat)*settings.power)
   if(j<16)continue
   const root=ease(15,27,j)
   const combing=comb?min(15,speed*1.25)*impact*settings.hold*root:0
   const set=fan?(was-wet[i])*settings.heat*.73*root:0
   for(let c=0;c<3;c++){
    const a=k+c,limit=(c===1?29:128)*root
    const direction=(sx*R[c]+sy*U[c])*(c===1?.17:1)
    const drag=combing*(direction+.006*(p[a]-this.g.rest[a]))
    const style=set*(p[a]-this.base[a]-mem[a])
    mem[a]=sat(mem[a]+drag+style,-limit,limit)
   }
  }
  // Diffuse the deformation along, never across, a guide to avoid sharp kinks.
  if(comb||fan)for(let i=0;i<mem.length;i+=256)for(let k=i+64;k<i+252;k+=4){
   for(let c=k;c<k+3;c++)mem[c]+=.17*(mem[c-4]+mem[c+4]-2*mem[c])
  }
  this.sync();return true
 }
}
