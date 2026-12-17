import {N,V,abs,dot,hypot,max,min,mix,sat,sqrt,unit,exp} from './base'
import type {Groom} from './groom'
// Ends cut off with the scissors: free chains that drop past the body. They are
// drawn with the same fibres as the hair on the head.
export const POOL=300
export type Carried={node:number;offset:V;along:V;normal:V}
export type Piece={points:Float32Array;tint:Uint8Array;shade:Float32Array;value:number;clip?:Carried}
// A clip in the air: its piece, the node it holds and its place relative to that node.
export type Falling=Carried&{piece:number;age:number}
export class Trim{
 pos=new Float32Array(POOL*N*3);old=new Float32Array(POOL*N*3);len=new Float32Array(POOL);age=new Float32Array(POOL);rate=new Float32Array(POOL)
 nodes=new Float32Array(POOL*N*8)
 tint=new Uint8Array(POOL*N*4);shade=new Float32Array(POOL*N);attrs=new Float32Array(POOL*4);cut=new Float32Array(POOL).fill(1)
 count=0;changed=false;clips:Falling[]=[]
 clear(){this.count=0;this.clips=[]}
 add(list:Piece[],guides:number){
  // Not every end needs to fall: keep an even sample that fits the pool. Ends that
  // carry a clip always fall.
  const limit=min(POOL,guides),stride=max(guides>500?3:1,list.length/max(1,limit-this.count))
  const order=[...list.filter(p=>p.clip),...list.filter((p,q)=>!p.clip&&Math.floor(q/stride)!==Math.floor((q-1)/stride))]
  for(let q=0;q<order.length&&this.count<limit;q++){
   const {points,tint,shade,value,clip}=order[q],i=this.count++,m=points.length/3
   if(clip)this.clips.push({...clip,node:Math.round(clip.node*(N-1)/max(1,m-1)),piece:i,age:0})
   let total=0
   for(let j=1;j<m;j++)total+=hypot(points[j*3]-points[j*3-3],points[j*3+1]-points[j*3-2],points[j*3+2]-points[j*3-1])
   const mx=points[0],mz=points[2]-20,r=(hypot(mx,mz)||1)/(.5+.9*Math.random())
   for(let j=0;j<N;j++){
    const at=j/(N-1)*(m-1),a=min(m-2,at|0),u=at-a,k=(i*N+j)*3
    for(let c=0;c<3;c++)this.pos[k+c]=mix(points[a*3+c],points[a*3+3+c],u)
    this.old[k]=this.pos[k]-.30*mx/r;this.old[k+1]=this.pos[k+1];this.old[k+2]=this.pos[k+2]-.30*mz/r
    const near=min(m-1,Math.round(at))
    this.tint.set(tint.subarray(near*4,near*4+4),(i*N+j)*4);this.shade[i*N+j]=shade[near]
   }
   this.len[i]=max(.05,total/(N-1));this.age[i]=0;this.rate[i]=.06+.15*Math.random();this.attrs.set([0,value*(.72+.5*Math.random()),0,1],i*4)
  }
  this.changed=true
 }
 step(shell:Float32Array|null){
  const p=this.pos,o=this.old
  for(let i=this.count-1;i>=0;i--){
   this.age[i]++
   let top=1e9
   for(let j=0;j<N;j++){
    const k=(i*N+j)*3,drag=.965,x=p[k],y=p[k+1],z=p[k+2]
    const sway=.026*Math.sin(this.age[i]*.045+i*1.7+j*.06)
    p[k]+=(x-o[k])*drag+sway;p[k+1]+=(y-o[k+1])*drag+this.rate[i];p[k+2]+=(z-o[k+2])*drag
    o[k]=x;o[k+1]=y;o[k+2]=z;top=min(top,y)
   }
   for(let n=0;n<3;n++)for(let j=1;j<N;j++){
    const k=(i*N+j)*3,dx=p[k]-p[k-3],dy=p[k+1]-p[k-2],dz=p[k+2]-p[k-1]
    const s=.5*(1-this.len[i]/(sqrt(dx*dx+dy*dy+dz*dz)+1e-5))
    p[k]-=dx*s;p[k+1]-=dy*s;p[k+2]-=dz*s;p[k-3]+=dx*s;p[k-2]+=dy*s;p[k-1]+=dz*s
   }
   if(shell)for(let j=0;j<N;j++){
    const k=(i*N+j)*3,x=p[k],y=p[k+1]
    if(y<212||y>950||abs(x)>235)continue
    const r=4*(Math.round(x/5+48)+97*Math.round(y/5))
    if(shell[r+2]&&p[k+2]>shell[r]&&p[k+2]<shell[r+1])p[k+2]=p[k+2]-shell[r]<shell[r+1]-p[k+2]?shell[r]-1:shell[r+1]+1
   }
   if(top>1500||this.age[i]>600)this.drop(i)
  }
 }
 // The last piece takes the free slot.
 drop(i:number){
  const n=--this.count;this.changed=true
  this.clips=this.clips.filter(c=>c.piece!==i)
  for(const c of this.clips)if(c.piece===n)c.piece=i
  if(i===n)return
  for(const a of [this.pos,this.old])a.copyWithin(i*N*3,n*N*3,(n+1)*N*3)
  this.tint.copyWithin(i*N*4,n*N*4,(n+1)*N*4);this.shade.copyWithin(i*N,n*N,(n+1)*N)
  this.attrs.copyWithin(i*4,n*4,n*4+4);this.len[i]=this.len[n];this.age[i]=this.age[n];this.rate[i]=this.rate[n]
 }
 // Clips in the air, in world space: they follow their node and turn a little as they fall.
 carried(){
  return this.clips.map(c=>{
   c.age++
   const k=(c.piece*N+c.node)*3,a=c.age*.035,co=Math.cos(a),si=Math.sin(a)
   const turn=(v:V):V=>[v[0]*co-v[1]*si,v[0]*si+v[1]*co,v[2]]
   return {centre:[this.pos[k]+c.offset[0],this.pos[k+1]+c.offset[1],this.pos[k+2]+c.offset[2]] as V,along:turn(c.along),normal:turn(c.normal)}
  })
 }
 // Same layout as the lit guide nodes: position and wetness, screen tangent and light.
 light(R:V,U:V,view:V,sun:V){
  const p=this.pos,D=this.nodes,H=unit(sun[0]+view[0],sun[1]+view[1],sun[2]+view[2])
  for(let i=0;i<this.count;i++)for(let j=0;j<N;j++){
   const k=(i*N+j)*3,a=j?k-3:k,b=j<N-1?k+3:k,r=(i*N+j)*8
   const t=unit(p[b]-p[a],p[b+1]-p[a+1],p[b+2]-p[a+2]),f=dot(t,H)
   D[r]=p[k];D[r+1]=p[k+1];D[r+2]=p[k+2];D[r+3]=0
   D[r+4]=dot(t,R);D[r+5]=dot(t,U);D[r+6]=.66+.3*sqrt(max(0,1-dot(t,sun)**2));D[r+7]=.34*exp(-30*(f-.075)**2)+.03
  }
  return D
 }
}
// 6 bits per channel: a 24-bit integer survives in a float exactly.
export function packTint(t:Uint8Array,out:Float32Array){
 for(let i=0,k=0;i<out.length;i++,k+=4)out[i]=(t[k]>>2)*262144+(t[k+1]>>2)*4096+(t[k+2]>>2)*64+(t[k+3]>>2)
 return out
}
export type Styled=Pick<Groom,'tint'|'shade'|'cut'|'attrs'>&{band:number}
// WebGL keeps the same data in one byte texture: dye, then shade, then cut and band.
export const STYLE_W=2*N+1
export function packStyle(g:Styled,count:number,out=new Uint8Array(count*STYLE_W*4)){
 for(let i=0;i<count;i++){
  const row=i*STYLE_W*4;out.set(g.tint.subarray(i*N*4,(i+1)*N*4),row)
  for(let j=0;j<N;j++)out[row+(N+j)*4]=sat(g.shade[i*N+j]*200,0,255)
  const c=Math.round(sat(g.cut[i])*65535),last=row+2*N*4
  out[last]=c>>8;out[last+1]=c&255;out[last+2]=Math.round((g.attrs[i*4]>1.5?0:g.band)*255);out[last+3]=g.attrs[i*4]>1.5?255:0
 }
 return out
}
