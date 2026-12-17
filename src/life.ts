import {PI,sin,cos,sqrt,abs,min,max,sat,ease,mix,hypot,rng} from './base'
import type {Frame} from './physics'
import type {Mesh} from './model'
// Idle life of the model: blinking, breathing, gaze and a slight head sway.
// Everything follows simulation time, so pausing the scene freezes it too.
export interface Pose {blink:number;breath:number;yaw:number;pitch:number;sway:number;smile:number;brow:number;shift:number;wind:number;time:number;hem:number
 part:number;purse:number;turn:number;nod:number}
// Steps of 1/120 s between a movement of the pointer and the eyes.
const REACTION=32
export class Life{
 pose:Pose
 constructor(hem=0){this.pose={blink:0,breath:0,yaw:0,pitch:0,sway:0,smile:0,brow:0,shift:0,wind:0,time:0,hem,part:0,purse:0,turn:0,nod:0}}
 // Where the pointer is, in millimetres of the view plane. Set by the app.
 watch={x:0,y:0,on:false};queue:number[][]=[];seen=[0,0];noticed=-9;interest=0
 lips=0;lipsNext=1.5;shock=0
 mood=0;moodNext=4;squint=0;next=2.2;start=-1;double=false;look=0;dart=[0,0];random=rng(4127)
 step(f:Frame,dt:number){
  const t=f.time,p=this.pose,r=this.random
  if(t>=this.next){this.start=t;this.double=r()<.18;this.next=t+2.4+r()*4.2}
  const u=(t-this.start)/.19,v=(t-this.start-.27)/.19
  p.blink=this.start<0?0:max(lid(u),this.double?lid(v):0)
  p.breath=sin(2*PI*t/4.6)
  p.sway=.045*sin(t*.41)+.025*sin(t*.97+1.3)
  // Weight shift between the feet, in millimetres at the hips.
  p.shift=7*sin(2*PI*t/11)+2.5*sin(t*.53+1)
  p.wind=f.wind;p.time=t
  // She looks at the camera, or at the pointer once she has noticed it: the eyes react
  // after a quarter of a second, the head follows them slowly and only part of the way.
  if(t>=this.look){this.look=t+.8+r()*2.6;this.dart=[(r()-.5)*.11,(r()-.5)*.06]}
  const c=cos(-f.spin),s=sin(-f.spin),vz=f.view[2]*c-f.view[0]*s
  const front=ease(-.15,-.55,vz),w=this.watch,q=this.queue
  if(w.on&&hypot(w.x-this.seen[0],w.y-this.seen[1])>3){this.seen=[w.x,w.y];this.noticed=t}
  // Nothing moves for a while: the glance drifts back to the camera.
  const alert=w.on&&t-this.noticed<5?1:0
  q.push([w.x,w.y,alert]);if(q.length>REACTION)q.shift()
  const [qx,qy,qon]=q[0]
  this.interest+=(qon-this.interest)*min(1,dt*(qon?7:2.2))
  const aim=(reach:number,x:number,y:number)=>{
   const dx=f.view[0]*reach+f.right[0]*x+f.down[0]*y,dy=f.view[1]*reach+f.right[1]*x+f.down[1]*y,dz=f.view[2]*reach+f.right[2]*x+f.down[2]*y
   return [-Math.atan2(dx,-dz),Math.atan2(dy,hypot(dx,dz))]
  }
  const camera=aim(1,0,0),spot=aim(430,qx,qy-122)
  const there=[0,1].map(i=>camera[i]+(i?spot[i]-camera[i]:Math.atan2(sin(spot[i]-camera[i]),cos(spot[i]-camera[i])))*this.interest)
  // While a hand works on the hair the head keeps still.
  const free=front*(f.grab?0:1),slow=min(1,dt*(f.grab?1.2:2.1))
  p.turn+=(sat((there[0]-camera[0])*.42,-.2,.2)*free-p.turn)*slow
  p.nod+=(sat((there[1]-camera[1])*.34,-.09,.11)*free-p.nod)*slow
  const blowing=f.grab&&(f.tool===2||f.tool===6||f.tool===5)
  const close=blowing?front*ease(210,30,hypot(f.mouse[0],f.mouse[1]-122))*(f.tool===6?f.power*.7:.62):0
  this.squint+=(max(close,.19*ease(.53,1,f.wind))-this.squint)*min(1,dt*14)
  // Relaxed lids rest a little over the iris.
  p.blink=max(p.blink,this.squint,.13)
  const still=1-.7*this.interest
  const yaw=sat(Math.atan2(sin(there[0]-f.spin),cos(there[0]-f.spin)),-.4,.4)*front+this.dart[0]*still
  const pitch=sat(there[1]-f.tilt,-.24,.27)*front+this.dart[1]*still
  const k=min(1,dt*10)
  p.yaw+=(yaw-p.yaw)*k;p.pitch+=(pitch-p.pitch)*k
  // A light smile now and then while she looks at the camera. Wind and air
  // blown at the face lift the brows and take the smile away.
  if(t>=this.moodNext){this.moodNext=t+3+r()*6;this.mood=r()<.6?.35+r()*.5:0}
  const startled=max(close*1.4,ease(.45,1,f.wind)*.6)
  const smile=this.mood*front*(1-sat(startled*1.5)),brow=sat(startled+.25*this.mood*front+.4*this.shock*front)
  const m=min(1,dt*2.2)
  // Small movements of the mouth: the lips part on a breath, press together, or
  // purse in a stream of air. A snip of the scissors surprises her a little.
  if(t>=this.lipsNext){
   this.lips=this.lips?0:r()<.58?.45+r()*.4:-(.25+r()*.3)
   this.lipsNext=t+(this.lips?.7+r()*1.1:1.6+r()*3.6)
  }
  this.shock=max(0,this.shock-dt*1.4)
  const calm=1-.6*p.smile
  const part=max(max(0,this.lips)*calm,.14*max(0,p.breath),.75*this.shock*front)*(1-sat(close*2))
  const purse=max(max(0,-this.lips)*calm,sat(close*1.5)*.55)
  const speed=min(1,dt*(this.shock>0?9:4.2))
  p.part+=(part-p.part)*speed;p.purse+=(purse-p.purse)*speed
  p.smile+=(smile-p.smile)*m;p.brow+=(brow-p.brow)*min(1,dt*(brow>p.brow?7:2))
 }
}
function lid(u:number){return u<0||u>1?0:u<.38?ease(0,.38,u):1-ease(.38,1,u)}
// The skirt hangs from the waistband as a ring of particles. Rows below the band
// keep their length, return to the rest shape and stay outside the hips and legs.
export const COLS=32,ROWS=10
export class Skirt{
 rest=new Float32Array(COLS*ROWS*3);pos:Float32Array;old:Float32Array;radius=new Float32Array(COLS*ROWS)
 disp=new Float32Array(COLS*ROWS*4);top=0;hem=0;cz=0;held=-1
 // Lowest hanging hair in front and behind: there the pointer takes the hair first.
 hairFront=0;hairBack=0
 constructor(mesh:Mesh){
  const M=mesh.vertices,n=M.length/10,ids:number[]=[]
  let lo=1e9,hi=-1e9,zl=1e9,zh=-1e9
  for(let i=0;i<n;i++)if(M[i*10+9]===5){ids.push(i);lo=min(lo,M[i*10+1]);hi=max(hi,M[i*10+1]);zl=min(zl,M[i*10+2]);zh=max(zh,M[i*10+2])}
  this.top=lo;this.hem=hi;this.cz=(zl+zh)/2
  const sum=new Float32Array(COLS*ROWS),cnt=new Float32Array(COLS*ROWS)
  for(const i of ids){
   const x=M[i*10],y=M[i*10+1],z=M[i*10+2]-this.cz
   const gu=(Math.atan2(x,z)+PI)/(2*PI)*COLS,gv=(y-lo)/max(1,hi-lo)*(ROWS-1)
   mesh.anim.set([gu,gv,0,3],i*4)
   const c=Math.round(gu)%COLS,r=Math.round(gv)
   sum[r*COLS+c]+=hypot(x,z);cnt[r*COLS+c]++
  }
  // Fill empty cells from their neighbours.
  for(let pass=0;pass<40;pass++)for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
   const k=r*COLS+c;if(cnt[k])continue
   let s=0,m=0
   for(const [dr,dc] of [[0,1],[0,-1],[1,0],[-1,0]]){
    const rr=r+dr,cc=(c+dc+COLS)%COLS;if(rr<0||rr>=ROWS)continue
    const q=rr*COLS+cc;if(cnt[q]>0){s+=sum[q]/cnt[q];m++}
   }
   if(m){sum[k]=s/m;cnt[k]=1}
  }
  for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
   const k=r*COLS+c,a=(c/COLS)*2*PI-PI,rad=cnt[k]?sum[k]/cnt[k]:150
   this.radius[k]=rad
   this.rest.set([sin(a)*rad,lo+(hi-lo)*r/(ROWS-1),this.cz+cos(a)*rad],k*3)
  }
  this.pos=this.rest.slice();this.old=this.rest.slice()
 }
 cover(rest:Float32Array){
  this.hairFront=this.hairBack=0
  for(let i=0;i<rest.length;i+=4){
   if(rest[i+2]>this.cz)this.hairBack=max(this.hairBack,rest[i+1]);else this.hairFront=max(this.hairFront,rest[i+1])
  }
 }
 reset(){this.pos=this.rest.slice();this.old=this.rest.slice();this.disp.fill(0);this.held=-1}
 step(f:Frame){
  const p=this.pos,o=this.old,R=this.rest,w=f.right,u=f.down,t=f.time
  const flow=f.wind*(.79+.18*sin(t*2.7)+.16*sin(t*4.06))
  const active=f.mouse[0]<4000,air=f.grab&&f.tool===2,comb=f.grab&&f.tool===1
  if(!f.grab)this.held=-1
  if(f.grab&&f.fresh&&f.tool===0){
   // Pick the nearest visible particle under the pointer.
   let best=(f.radius*1.3)**2;this.held=-1
   for(let k=COLS*2;k<COLS*ROWS;k++){
    const x=p[k*3],y=p[k*3+1],z=p[k*3+2]
    const facing=(x*f.view[0]+(z-this.cz)*f.view[2])/max(1,hypot(x,z-this.cz))
    if(facing<-.15||y<(z>this.cz?this.hairBack:this.hairFront)+10)continue
    const dx=x*w[0]+y*w[1]+z*w[2]-f.mouse[0],dy=x*u[0]+y*u[1]+z*u[2]-f.mouse[1],d=dx*dx+dy*dy
    if(d<best){best=d;this.held=k}
   }
  }
  for(let k=COLS;k<COLS*ROWS;k++){
   const i=k*3,row=Math.floor(k/COLS)/(ROWS-1),x=p[i],y=p[i+1],z=p[i+2]
   const spring=.006+.03*(1-row)**2
   let vx=(x-o[i])*.955+spring*(R[i]-x)+flow*.22*row+.04*flow*sin(t*3.1+k*.7)
   let vy=(y-o[i+1])*.955+spring*(R[i+1]-y)+.004
   let vz=(z-o[i+2])*.955+spring*(R[i+2]-z)+flow*.05*row
   if(active&&(air||comb||(f.grab&&this.held<0&&f.tool===0))){
    const dx=x*w[0]+y*w[1]+z*w[2]-f.mouse[0],dy=x*u[0]+y*u[1]+z*u[2]-f.mouse[1]
    const radius=air?181:f.radius*1.8,d=dx*dx+dy*dy
    if(d<radius*radius){
     const s=(1-d/(radius*radius))**2*row*(air?.9:.45)
     let tx=f.motion[0]*s,ty=f.motion[1]*s
     if(air){const m=s*1.2/sqrt(d+100);tx+=dx*m;ty+=dy*m}
     vx+=tx*w[0]+ty*u[0];vy+=tx*w[1]+ty*u[1];vz+=tx*w[2]+ty*u[2]
    }
   }
   if(k===this.held){
    // A fitted skirt only lifts so far: the target stays near the rest shape.
    const dx=f.mouse[0]-(x*w[0]+y*w[1]+z*w[2]),dy=f.mouse[1]-(x*u[0]+y*u[1]+z*u[2])
    let gx=x+dx*w[0]+dy*u[0]-R[i],gy=y+dx*w[1]+dy*u[1]-R[i+1],gz=z+dx*w[2]+dy*u[2]-R[i+2]
    const reach=.6*(this.hem-this.top)*row,g=hypot(gx,gy,gz)
    if(g>reach){gx*=reach/g;gy*=reach/g;gz*=reach/g}
    vx=(R[i]+gx-x)*.35;vy=(R[i+1]+gy-y)*.35;vz=(R[i+2]+gz-z)*.35
   }
   const s=min(1,14/sqrt(vx*vx+vy*vy+vz*vz+.0001))
   o[i]=x;o[i+1]=y;o[i+2]=z;p[i]=x+vx*s;p[i+1]=y+vy*s;p[i+2]=z+vz*s
  }
  const step=(this.hem-this.top)/(ROWS-1)
  for(let pass=0;pass<6;pass++){
   for(let r=1;r<ROWS;r++)for(let c=0;c<COLS;c++){
    const k=r*COLS+c,i=k*3
    // Keep the length to the particle above and to the side.
    for(const q of [(r-1)*COLS+c,r*COLS+(c+1)%COLS]){
     const j=q*3,rest=hypot(R[i]-R[j],R[i+1]-R[j+1],R[i+2]-R[j+2])||step
     const dx=p[i]-p[j],dy=p[i+1]-p[j+1],dz=p[i+2]-p[j+2],d=sqrt(dx*dx+dy*dy+dz*dz)+1e-6
     const e=(d-rest)/d*(q<COLS?1:.5)
     // The waistband and a held particle do not yield; the other side takes the correction.
     const mine=k===this.held?0:q<COLS||q===this.held?1:.5,theirs=1-mine
     p[i]-=dx*e*mine;p[i+1]-=dy*e*mine;p[i+2]-=dz*e*mine
     if(q>=COLS){p[j]+=dx*e*theirs;p[j+1]+=dy*e*theirs;p[j+2]+=dz*e*theirs}
    }
    // The cloth never ends up longer than its rest length from the waistband.
    {const j=c*3,l=1.04*hypot(R[i]-R[j],R[i+1]-R[j+1],R[i+2]-R[j+2]),dx=p[i]-p[j],dy=p[i+1]-p[j+1],dz=p[i+2]-p[j+2],d=hypot(dx,dy,dz)
     if(d>l){const s=l/d;p[i]=p[j]+dx*s;p[i+1]=p[j+1]+dy*s;p[i+2]=p[j+2]+dz*s}}
    // Hips and legs: a pencil skirt never moves inside its rest shape.
    const x=p[i],z=p[i+2]-this.cz,d=hypot(x,z),m=this.radius[k]+.25*hypot(p[i]-R[i],p[i+1]-R[i+1],p[i+2]-R[i+2])
    if(d<m){const s=m/max(d,1e-3);p[i]=x*s;p[i+2]=this.cz+z*s}
   }
  }
  for(let k=0;k<COLS*ROWS;k++)for(let c=0;c<3;c++)this.disp[k*4+c]=k<COLS?0:p[k*3+c]-R[k*3+c]
 }
}
// Lower edge of the blouse front and back, below the arms.
export function blouseHem(mesh:Mesh){
 const M=mesh.vertices;let hem=0
 for(let k=0;k<M.length;k+=10)if(M[k+9]===3&&abs(M[k])<130)hem=max(hem,M[k+1])
 return hem
}
// CPU version of the vertex animation, for the Canvas renderer.
export function deform(mesh:Mesh,pose:Pose,skirt:Float32Array){
 const M=mesh.vertices,A=mesh.anim,L=mesh.talk,out=M.slice()
 const cy=cos(pose.yaw),sy=sin(pose.yaw),cp=cos(pose.pitch),sp=sin(pose.pitch)
 for(let i=0,k=0;k<M.length;i+=4,k+=10){
  if(M[k+9]===6)continue
  const kind=A[i+3]
  let x=M[k],y=M[k+1],z=M[k+2]
  const q=i/4*6
  x+=L[q]*pose.part+L[q+3]*pose.purse;y+=L[q+1]*pose.part+L[q+4]*pose.purse;z+=L[q+2]*pose.part+L[q+5]*pose.purse
  if(kind===1){x+=A[i]*pose.blink;y+=A[i+1]*pose.blink;z+=A[i+2]*pose.blink}
  else if(kind===2){
   let dx=x-A[i],dy=y-A[i+1],dz=z-A[i+2]
   const rx=dx*cy+dz*sy;dz=dz*cy-dx*sy;dx=rx
   const ry=dy*cp-dz*sp;dz=dy*sp+dz*cp;dy=ry
   x=A[i]+dx;y=A[i+1]+dy;z=A[i+2]+dz
  }else if(kind===3){const d=skirtAt(skirt,A[i],A[i+1]);x+=d[0];y+=d[1];z+=d[2]}
  else if(kind===4){x+=A[i]*pose.smile;y+=A[i+1]*pose.smile;z+=A[i+2]*pose.smile}
  else if(kind===5){x+=A[i]*pose.brow;y+=A[i+1]*pose.brow;z+=A[i+2]*pose.brow}
  if(M[k+9]===3){
   const t=pose.time,w=max(ease(pose.hem-150,pose.hem,y)*(y<=pose.hem+6?1:0),abs(x)>=150?.35*ease(800,960,y):0)*pose.wind
   const x0=x,o=w*(2.6+2.2*sin(t*5.1+x0*.05+z*.03))
   x+=M[k+3]*o+1.2*w*(1+sin(t*4.3+x0*.06));y+=M[k+4]*o-w*(.6+.6*sin(t*3.7+x0*.08));z+=M[k+5]*o
  }
  x+=pose.shift*ease(380,800,y)*(1-ease(800,1688,y))
  const b=breathAt(y),swell=b[0]*pose.breath,rise=b[1]*pose.breath
  x+=M[k+3]*swell;y+=M[k+4]*swell-rise;z+=M[k+5]*swell
  out[k]=x;out[k+1]=y;out[k+2]=z
 }
 return {...mesh,vertices:out}
}
// Breathing: the chest swells along its normal and the shoulders rise a little.
export function breathAt(y:number){
 return [1.4*ease(250,320,y)*(1-ease(470,610,y)),1.2*ease(236,300,y)*(1-ease(560,690,y))]
}
export function skirtAt(D:Float32Array,gu:number,gv:number){
 const c0=Math.floor(gu),r0=min(Math.floor(gv),ROWS-2),fc=gu-c0,fr=sat(gv-r0)
 const a=(c0%COLS+COLS)%COLS,b=(a+1)%COLS,out=[0,0,0]
 for(let c=0;c<3;c++){
  const top=mix(D[(r0*COLS+a)*4+c],D[(r0*COLS+b)*4+c],fc),bottom=mix(D[((r0+1)*COLS+a)*4+c],D[((r0+1)*COLS+b)*4+c],fc)
  out[c]=mix(top,bottom,fr)
 }
 return out
}
