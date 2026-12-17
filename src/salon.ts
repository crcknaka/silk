import {N,V,abs,cos,dot,ease,exp,hypot,max,min,mix,sat,sin} from './base'
import type {Groom} from './groom'
import type {Piece} from './trim'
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
 history:{memory:Float32Array,wet:Float32Array,cut:Float32Array,tint:Uint8Array,pins:Float32Array,clips:Clip[],twist:Float32Array}[]=[]
 checkpoint(){
  if(this.history.length>=6)this.history.shift()
  this.history.push({memory:this.memory.slice(),wet:this.g.wet.slice(),cut:this.g.cut.slice(),tint:this.g.tint.slice(),pins:this.g.pins.slice(),clips:this.clips.slice(),twist:this.twist.slice()})
 }
 undo(){
  const item=this.history.pop()
  if(!item)return false
  this.memory.set(item.memory);this.g.wet.set(item.wet);this.g.cut.set(item.cut);this.g.tint.set(item.tint)
  this.g.pins.set(item.pins);this.clips=item.clips;this.twist.set(item.twist)
  for(let i=0;i<this.g.count;i++)this.ironed[i]=this.twist.subarray(i*N,(i+1)*N).some(v=>v!==0)?1:0
  this.elapsed=0;this.sync()
  return true
 }
 // Clips that lost their hold in the last cut: they fall with the ends.
 dropped=0
 base:Float32Array;memory:Float32Array;damp:Float32Array
 // Curling iron and flat iron, per node: toward 1 a ringlet, toward -1 a straight lock.
 twist:Float32Array;ironed:Uint8Array
 clips:Clip[]=[];wetness=0;elapsed=0
 constructor(public g:Groom){
  this.base=g.rest.slice()
  this.memory=new Float32Array(g.rest.length)
  this.damp=new Float32Array(g.rest.length)
  this.twist=new Float32Array(g.count*N);this.ironed=new Uint8Array(g.count)
  const R=this.base
  // Bundle targets share the centre of their lock, retaining some natural wave.
  const mean=new Float32Array(72*N*4)
  for(let k=0;k<R.length;k+=4){
   if(g.attrs[4*(k/256|0)]>1.5)continue
   const q=k%mean.length
   mean[q]+=R[k];mean[q+2]+=R[k+2];mean[q+3]++
  }
  // A braid keeps its weave and a fringe its line: water only clumps their fibres.
  for(let k=0;k<R.length;k+=4){
   if(g.attrs[4*(k/256|0)]>1.5||g.tie>2)continue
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
  for(let i=0;i<this.g.count;i++)if(this.ironed[i])this.shape(i)
 }
 // An ironed guide is rebuilt from the scalp down with its own segment lengths, so the
 // solver finds a rest shape it can keep: a flat iron follows the smoothed direction of
 // the lock, a curling iron winds it around that direction. Water loosens the curls.
 private shape(i:number){
  const {rest,wet}=this.g,T=this.twist,o=i*N*4,B=rest.slice(o,o+N*4)
  const at=(j:number)=>4*sat(j,15,N-1)
  // The strands of one lock wind together, as around a real barrel.
  let x=B[60],y=B[61],z=B[62],phase=(i%72)*2.399
  const R=15,A=1.12,sa=sin(A),ca=cos(A)
  for(let j=16;j<N;j++){
   const k=o+4*j,h=4*j,L=B[h+3],q=i*N+j
   let bx=B[h]-B[h-4],by=B[h+1]-B[h-3],bz=B[h+2]-B[h-2]
   const bl=hypot(bx,by,bz)||1;bx/=bl;by/=bl;bz/=bl
   const a=at(j-8),b=at(j+8)
   let sx=B[b]-B[a],sy=B[b+1]-B[a+1],sz=B[b+2]-B[a+2]
   const sl=hypot(sx,sy,sz)||1;sx/=sl;sy/=sl;sz/=sl
   const flat=max(0,-T[q]),curl=max(0,T[q])*(1-.55*wet[q])
   let dx=mix(bx,sx,flat),dy=mix(by,sy,flat),dz=mix(bz,sz,flat)
   if(curl>0){
    phase+=curl*L*sa/R
    // Two directions across the lock: one horizontal, one completing the frame.
    let px=sz,pz=-sx;const pl=hypot(px,pz)||1;px/=pl;pz/=pl
    const qx=sy*pz,qy=sz*px-sx*pz,qz=-sy*px
    const c=cos(phase),s=sin(phase)
    dx=mix(dx,sx*ca+(px*c+qx*s)*sa,curl);dy=mix(dy,sy*ca+qy*s*sa,curl);dz=mix(dz,sz*ca+(pz*c+qz*s)*sa,curl)
   }
   const dl=hypot(dx,dy,dz)||1
   x+=dx/dl*L;y+=dy/dl*L;z+=dz/dl*L
   rest[k]=x;rest[k+1]=y;rest[k+2]=z
  }
 }
 // The hot iron along the hair. mode 1 curls, -1 straightens. Only the layer that faces
 // the camera is reached, as with the brush.
 iron(p:Float32Array,f:Frame,dt:number,mode:number){
  const {mouse:M,right:R,down:U,view:V,radius}=f,g=this.g
  let depth=-1e5
  const seen:[number,number,number][]=[]
  for(let k=0,i=0;k<p.length;k+=4,i++){
   const j=i%N;if(j<18||g.tie>2&&!(g.attrs[4*(i/N|0)]>1.5))continue
   const x=p[k],y=p[k+1],z=p[k+2],dx=x*R[0]+z*R[2]-M[0],dy=x*U[0]+y*U[1]+z*U[2]-M[1],d=(dx*dx+dy*dy)/(radius*radius)
   if(d>1||j/(N-1)>g.cut[i/N|0])continue
   if(this.hidden(x,y,z,V))continue
   const q=x*V[0]+y*V[1]+z*V[2];seen.push([i,d,q]);depth=max(depth,q)
  }
  for(const [i,d,q] of seen){
   const k=dt*9*(1-d)*ease(60,14,depth-q)
   this.twist[i]+=(mode-this.twist[i])*min(1,k);this.ironed[i/N|0]=1
  }
  if(seen.length)this.sync()
  return seen.length>0
 }
 // Lengths from the root to every node, for a haircut that outlives a new shape.
 private reach(i:number,cut:number){
  let s=0;const at=cut*(N-1)
  for(let j=1;j<N;j++)s+=this.g.rest[(i*N+j)*4+3]*sat(at-j+1)
  return s
 }
 private share(i:number,length:number){
  let s=0
  for(let j=1;j<N;j++){
   const d=this.g.rest[(i*N+j)*4+3]
   if(s+d>length)return max(18,j-1+(length-s)/d)/(N-1)
   s+=d
  }
  return 1
 }
 get trimmed(){return this.g.cut.some(v=>v<1)}
 get dyed(){for(let k=3;k<this.g.tint.length;k+=4)if(this.g.tint[k])return true;return false}
 // True when the body stands between the point and the camera.
 private hidden(x:number,y:number,z:number,V:V){
  const S=this.g.shell
  if(S)for(let d=18;d<420;d+=12){
   const a=x+V[0]*d,b=y+V[1]*d,c=z+V[2]*d
   if(abs(a)>236||b<0||b>955)break
   const k=4*(Math.round(a/5+48)+97*Math.round(b/5))
   if(S[k+2]&&c>S[k]+6&&c<S[k+1]-6)return true
  }
  return false
 }
 regrow(){this.g.cut.fill(1)}
 // A stroke of the scissors from one screen point to another. It takes the layer
 // that faces the camera, and returns the ends that fall.
 snip(p:Float32Array,f:Frame,from:number[],to:number[]):Piece[]{
  const {right:R,down:U,view:V}=f,g=this.g,hits:[number,number,number][]=[]
  // Strokes overlap by a few millimetres: the hair sways between two events.
  const l=hypot(to[0]-from[0],to[1]-from[1])||1,ex=(to[0]-from[0])*5/l,ey=(to[1]-from[1])*5/l
  const a=[from[0]-ex,from[1]-ey],b=[to[0]+ex,to[1]+ey]
  const sx=b[0]-a[0],sy=b[1]-a[1]
  let nearest=-Infinity
  for(let i=0;i<g.count;i++){
   const last=min(N-1,Math.ceil(g.cut[i]*(N-1)))
   let k=(i*N+17)*4,px=p[k]*R[0]+p[k+2]*R[2],py=p[k]*U[0]+p[k+1]*U[1]+p[k+2]*U[2]
   for(let j=18;j<=last;j++){
    k=(i*N+j)*4
    const x=p[k]*R[0]+p[k+2]*R[2],y=p[k]*U[0]+p[k+1]*U[1]+p[k+2]*U[2],dx=x-px,dy=y-py
    const det=dx*sy-dy*sx
    if(abs(det)>1e-6){
     const t=((a[0]-px)*sy-(a[1]-py)*sx)/det,u=((a[0]-px)*dy-(a[1]-py)*dx)/det
     if(t>=0&&t<=1&&u>=0&&u<=1&&(j-1+t)/(N-1)<g.cut[i]-.004){
      if(this.hidden(p[k],p[k+1],p[k+2],V))break
      const depth=p[k]*V[0]+p[k+1]*V[1]+p[k+2]*V[2]
      hits.push([i,(j-1+t)/(N-1),depth]);nearest=max(nearest,depth);break
     }
    }
    px=x;py=y
   }
  }
  const out:Piece[]=[],piece=new Map<number,Piece>()
  for(const [i,t,depth] of hits){
   if(depth<nearest-95)continue
   const from=t*(N-1),to=g.cut[i]*(N-1),first=Math.ceil(from),n=Math.floor(to)-first+2
   g.cut[i]=t
   if(n<2)continue
   const points=new Float32Array(n*3),tint=new Uint8Array(n*4),shade=new Float32Array(n)
   for(let m=0;m<n;m++){
    const at=m?first+m-1:from,j=min(N-2,at|0),u=at-j,k=(i*N+j)*4
    for(let c=0;c<3;c++)points[m*3+c]=mix(p[k+c],p[k+4+c],u)
    tint.set(g.tint.subarray(k,k+4),m*4);shade[m]=g.shade[i*N+j]
   }
   const p_={points,tint,shade,value:g.attrs[4*i+1]};out.push(p_);piece.set(i,p_)
  }
  // A clip holds a node of every strand it gathered. Once most of those nodes are cut
  // off, it lets go of the rest and falls with one of the ends.
  this.dropped=0
  for(let c=this.clips.length-1;c>=0;c--){
   const clip=this.clips[c];let held=0,carrier:Piece|undefined,node=0,lost=0
   for(const i of clip.indices){
    const j=g.pins[4*i];if(!j)continue
    if(g.cut[i]*(N-1)>=j){held++;continue}
    lost++;g.pins.fill(0,4*i,4*i+4)
    const p_=piece.get(i)
    if(p_&&!carrier){carrier=p_;node=j-Math.ceil(g.cut[i]*(N-1))+1}
   }
   if(!lost||held>lost*.5)continue
   for(const i of clip.indices)g.pins.fill(0,4*i,4*i+4)
   this.clips.splice(c,1);this.dropped++
   if(carrier){
    const m=carrier.points.length/3,at=Math.min(m-1,Math.max(0,node)),P:V=[carrier.points[at*3],carrier.points[at*3+1],carrier.points[at*3+2]]
    const centre=worldPoint(clip.centre,f),dir=(v:V):V=>{const b=worldPoint([clip.centre[0]+v[0],clip.centre[1]+v[1],clip.centre[2]+v[2]],f);return [b[0]-centre[0],b[1]-centre[1],b[2]-centre[2]]}
    carrier.clip={node:at,offset:[centre[0]-P[0],centre[1]-P[1],centre[2]-P[2]],along:dir(clip.along),normal:dir(clip.normal)}
   }
  }
  return out
 }
 // Lays dye over the node. Strength 0 in the colour washes it out instead.
 private lay(i:number,colour:readonly number[]|null,k:number){
  const t=this.g.tint,q=i*4,a=t[q+3]/255
  if(!colour){t[q+3]=Math.floor(255*a*(1-k));return}
  const next=a+(1-a)*k,w=next>0?min(1,k/next):0
  for(let c=0;c<3;c++)t[q+c]=Math.round(mix(t[q+c],colour[c],w))
  t[q+3]=Math.min(255,Math.ceil(255*next))
 }
 // Whole-head dye: 'roots', 'ends' or null to wash everything out.
 tone(part:'roots'|'ends'|null,colour:readonly number[]|null){
  const g=this.g
  if(!part){g.tint.fill(0);return}
  for(let i=0;i<g.count;i++){
   // Every lock starts at its own height: a soft melt instead of a ruled line.
   const shift=.09*Math.sin(i*2.399)+.05*Math.sin(i*5.13),fringe=g.attrs[4*i]>1.5
   for(let j=0;j<N;j++){
    const t=j/(N-1)/g.cut[i]
    const k=part==='roots'?ease(fringe?.55:.40+shift,fringe?.2:.16+shift*.5,t):ease(fringe?.5:.42+shift,fringe?1:.86+shift*.5,t)
    if(k>.01)this.lay(i*N+j,colour,k*.94)
   }
  }
 }
 dye(p:Float32Array,f:Frame,dt:number,colour:readonly number[]|null){
  const {mouse:M,right:R,down:U,view:V,radius}=f,g=this.g
  let depth=-1e5
  const seen:[number,number,number][]=[]
  for(let k=0,i=0;k<p.length;k+=4,i++){
   const x=p[k],y=p[k+1],z=p[k+2],dx=x*R[0]+z*R[2]-M[0],dy=x*U[0]+y*U[1]+z*U[2]-M[1],d=(dx*dx+dy*dy)/(radius*radius)
   if(d>1||(i%N)/(N-1)>g.cut[i/N|0]+.02)continue
   if(this.hidden(x,y,z,V))continue
   const q=x*V[0]+y*V[1]+z*V[2];seen.push([i,d,q]);depth=max(depth,q)
  }
  for(const [i,d,q] of seen)this.lay(i,colour,1-exp(-dt*11*(1-d)*ease(60,14,depth-q)))
  return seen.length>0
 }
 get curled(){return this.ironed.some(v=>v>0)}
 transfer(prev:Salon,keepShape:boolean){
  for(let i=0;i<this.g.count;i++){
   const source=i%prev.g.count,old=prev.g.cut[source],same=(prev.g.attrs[4*source]>1.5)===(this.g.attrs[4*i]>1.5)
   if(old<1&&same)this.g.cut[i]=keepShape?old:this.share(i,prev.reach(source,old))
   this.g.tint.set(prev.g.tint.subarray(source*N*4,(source+1)*N*4),i*N*4)
  }
  for(let i=0;i<this.g.count;i++){
   const source=i%prev.g.count
   this.g.wet.set(prev.g.wet.subarray(source*N,(source+1)*N),i*N)
   if(keepShape){
    this.memory.set(prev.memory.subarray(source*N*4,(source+1)*N*4),i*N*4)
    this.twist.set(prev.twist.subarray(source*N,(source+1)*N),i*N);this.ironed[i]=prev.ironed[source]
   }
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
 unstyle(){this.memory.fill(0);this.twist.fill(0);this.ironed.fill(0);this.sync()}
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
   if(this.g.pins[4*id]||this.g.attrs[4*id]>1.5)continue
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
   const root=ease(15,27,j)*(this.g.tie>2?.2:this.g.attrs[4*(i/N|0)]>1.5?.3:1)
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
