import {N, V, PI, sin,cos,sat,mix,ease,unit,max,min,abs,sqrt,hypot,dot} from './base'
import type {Groom} from './groom'
export interface Frame {
 time:number; wind:number; stiffness:number; spin:number
 right:V;down:V;view:V
 mouse:V; motion:V; tool:number; grab:boolean; fresh:boolean; radius:number
}
export const frame=():Frame=>({time:0,wind:0,stiffness:.51,spin:0,
 right:[1,0,0],down:[0,1,0],view:[0,0,1],mouse:[5000,5000,0],motion:[0,0,0],tool:0,grab:false,fresh:false,radius:36})
export const dim=[48,64,48]
export const gridSize=dim[0]*dim[1]*dim[2]
export function cell(x:number,y:number,z:number){
 return sat(Math.floor(x/16+24),1,46)+48*(sat(Math.floor(y/16+4),1,62)+64*sat(Math.floor(z/16+24),1,46))
}
// Project onto a union of ellipsoids. Y down, +Z behind the shoulders.
export function collide(p:Float32Array,k:number,side:number){
 let x=p[k],y=p[k+1],z=p[k+2]
 if(y<234){
  const u=x/82,v=(y-110)/112,w=(z-4)/90,r=u*u+v*v+w*w
  if(r<1){
   const f=1/sqrt(r+.00001);x*=f;y=110+(y-110)*f;z=4+(z-4)*f
  }
  if(y>126&&z<0&&abs(x)<21){
   z=min(z,-110+0.07*x*x+.027*(y-151)**2)
  }
 }
 if(y>195&&y<300){
  const d=x*x+(z-26)*(z-26)
  if(d<52*52){const r=52/sqrt(.0001+d);x*=r;z=26+(z-26)*r}
 }
 if(y>245&&abs(x)<225){
  // Back and chest of the model, sloping from the shoulders to the bust.
  const w=ease(249+abs(x)*.25,317+abs(x)*.24,y)*sqrt(max(0,1-(x/225)**2))
  const back=(108+14*ease(290,400,y))*w,front=-(38+64*ease(300,480,y))*w
  if(z>front&&z<back)z=side>0?back:front
 }
 p[k]=x;p[k+1]=y;p[k+2]=z
}
// WebGL and offline reference solver. Fixed 120 Hz, XPBD stretch, curvature,
// contact friction and a coarse particle-in-cell velocity field.
export class Dynamics{
 groom:Groom;pos:Float32Array;prev:Float32Array
 hit:Float32Array;lambda=new Float32Array(N)
 grid=new Float32Array(4*gridSize)
 occupied:Int32Array;used=0
 constructor(g:Groom){
  this.groom=g;this.pos=g.rest.slice();this.prev=g.rest.slice()
  this.hit=new Float32Array(g.count*4);this.occupied=new Int32Array(g.count*N)
 }
 pick(f:Frame){
  let nearest=-9999
  const p=this.pos,w=f.right,u=f.down,v=f.view
  const hits=this.hit;hits.fill(0)
  for(let i=0;i<this.groom.count;i++){
   let best=f.radius*f.radius
   for(let j=5;j<N;j++){
    const k=(i*N+j)*4,x=p[k],y=p[k+1],z=p[k+2]
    const dx=x*w[0]+y*w[1]+z*w[2]-f.mouse[0],dy=x*u[0]+y*u[1]+z*u[2]-f.mouse[1]
    const d=dx*dx+dy*dy
    if(d>=best)continue
    best=d
    const depth=x*v[0]+y*v[1]+z*v[2]
    hits[i*4]=j;hits[i*4+1]=dx;hits[i*4+2]=dy;hits[i*4+3]=depth
    nearest=max(nearest,depth)
   }
  }
  for(let i=0;i<hits.length;i+=4)if(hits[i+3]<nearest-50)hits[i]=0
 }
 step(f:Frame){
  if(f.fresh&&f.grab&&f.tool===0)this.pick(f)
  const {pos:p,prev:o,groom:{rest:R,count,attrs},grid:grid,hit:H,lambda}=this
  const e=f.stiffness, w=f.right,u=f.down,v=f.view
  for(let j=0;j<this.used;j++){const h=this.occupied[j];grid[h]=grid[h+1]=grid[h+2]=grid[h+3]=0}
  this.used=0
  for(let i=0;i<count;i++)for(let j=0;j<N;j++){
   const k=(i*N+j)*4,h=cell(p[k],p[k+1],p[k+2])*4
   if(!grid[h+3])this.occupied[this.used++]=h
   grid[h]+=p[k]-o[k];grid[h+1]+=p[k+1]-o[k+1];grid[h+2]+=p[k+2]-o[k+2];grid[h+3]++
  }
  const scatter=9.36/count,sw=f.wind, time=f.time
  const turn=sin(f.spin),cosT=cos(f.spin)
  const wind=sw*(.79+.18*sin(time*2.7)+.16*sin(time*4.06))
  const coeff=.008+.03*(1-e)
  for(let id=0;id<count;id++){
   const base=id*N*4,a=id*4
   const phase=attrs[a+2],sign=attrs[a+3]>0?1:-1
   const gust=wind*(.92+.19*sin(phase*1.7+time*2.2))
   const hold=f.grab&&f.tool===0?H[a]:0
   const lift=hold?.23+.77*ease(f.radius,0,hypot(H[a+1],H[a+2])):0
   for(let j=0;j<N;j++){
    const k=base+4*j,t=(j-15)/48
    const x=p[k],y=p[k+1],z=p[k+2],h=cell(x,y,z)*4
    const anchor=ease(30,10,j),rx=mix(R[k],R[k]*cosT+R[k+2]*turn,anchor),rz=mix(R[k+2],R[k+2]*cosT-R[k]*turn,anchor)
    if(j<=15){
     const rootX=R[k]*cosT+R[k+2]*turn,rootZ=R[k+2]*cosT-R[k]*turn
     if(j<4){p[k]=o[k]=rootX;p[k+1]=o[k+1]=R[k+1];p[k+2]=o[k+2]=rootZ;continue}
     // Short elastic travel over the scalp, pinning the first four samples.
     const r=f.tool===2?140:f.radius*1.65
     const m=x*w[0]+y*w[1]+z*w[2]-f.mouse[0],n=x*u[0]+y*u[1]+z*u[2]-f.mouse[1]
     const a1=sat(1-(m*m+n*n)/(r*r))**2*(f.tool===2?.62:.18)
     const grip=hold&&hold<16?lift*ease(7,0,abs(hold-j))*.16:0
     const dx=f.motion[0]*a1+sat(-m+H[a+1],-29,29)*grip
     const dy=f.motion[1]*a1+sat(-n+H[a+2],-29,29)*grip
     const ax=.7*(x-rootX)+.66*(x-o[k])+dx*w[0]+dy*u[0]
     const ay=.7*(y-R[k+1])+.66*(y-o[k+1])+dy*u[1]
     const az=.7*(z-rootZ)+.66*(z-o[k+2])+dx*w[2]+dy*u[2]
     const amount=min(1,(j-3)*.95/sqrt(.00001+ax*ax+ay*ay+az*az))
     o[k]=x;o[k+1]=y;o[k+2]=z
     p[k]=rootX+ax*amount;p[k+1]=R[k+1]+ay*amount;p[k+2]=rootZ+az*amount
     continue
    }
    const stiff=.00055+.0027*e+.065*anchor*anchor+.0025*(1-t)**2
    const drag=.974-.014*e,density=max(1,grid[h+3])
    const friction=density>1?.064:0
    const flow=(gust+.16*sw*sin(time*4.5-y*.022+phase))*ease(121,406,y)
    let vx=(x-o[k])*(drag-friction)+friction*grid[h]/density+stiff*(rx-x)+flow*.86+.004*sin(phase+time*2.1)
    let vy=(y-o[k+1])*(drag-friction)+friction*grid[h+1]/density+stiff*(R[k+1]-y)+.072-.22*abs(flow)
    let vz=(z-o[k+2])*(drag-friction)+friction*grid[h+2]/density+stiff*(rz-z)+flow*.14
    vx+=sat((grid[h-1]-grid[h+7])*scatter,-.029,.029)
    vz+=sat((grid[h-12288+3]-grid[h+12288+3])*scatter,-.029,.029)
    if(f.mouse[0]<4000){
     const dx=x*w[0]+y*w[1]+z*w[2]-f.mouse[0],dy=x*u[0]+y*u[1]+z*u[2]-f.mouse[1]
     const air=f.grab&&f.tool===2,comb=f.grab&&f.tool===1
     const radius=air?181:comb?f.radius*1.7:f.radius
     const d=dx*dx+dy*dy
     if(d<radius*radius){
      const f1=(1-d/(radius*radius))**2
      let tx=f.motion[0]*(comb?.39:.12),ty=f.motion[1]*(comb?.39:.12)
      if(comb){tx+=sat(dx*.025,-.55,.55);ty+=.12}
      if(air){const m=1.5/sqrt(d+100);tx=f.motion[0]*1.65+dx*m;ty=f.motion[1]*1.65+dy*m-.52}
      vx+=f1*(tx*w[0]+ty*u[0]);vy+=f1*(tx*w[1]+ty*u[1]);vz+=f1*(tx*w[2]+ty*u[2])
     }
    }
    const s=min(1,12/sqrt(vx*vx+vy*vy+vz*vz+.0001))
    o[k]=x;o[k+1]=y;o[k+2]=z
    p[k]=x+vx*s;p[k+1]=y+vy*s;p[k+2]=z+vz*s
   }
   lambda.fill(0)
   for(let pass=0;pass<5;pass++){
    if(hold>=16){
     const k=base+hold*4,x=f.mouse[0]+H[a+1],y=f.mouse[1]+H[a+2],z=H[a+3]+26
     const dx=w[0]*x+u[0]*y+v[0]*z-p[k],dy=w[1]*x+u[1]*y+v[1]*z-p[k+1],dz=w[2]*x+u[2]*y+v[2]*z-p[k+2]
     const amount=lift*min(.56,5/sqrt(dx*dx+dy*dy+dz*dz+.01))
     p[k]+=dx*amount;p[k+1]+=dy*amount;p[k+2]+=dz*amount
    }
    for(let n=16;n<N;n++){
     const j=pass%2?N+15-n:n,k=base+j*4
     if(pass%2===0&&j<N-1){
      for(let m=k;m<k+3;m++){
       const q=(p[m-4]+p[m+4]-2*p[m]-R[m-4]-R[m+4]+2*R[m])*(.085+.123*e)
       p[m]+=q;if(j>16)p[m-4]-=.5*q;p[m+4]-=.5*q
      }
     }
     let x=p[k]-p[k-4],y=p[k+1]-p[k-3],z=p[k+2]-p[k-2]
     const r=sqrt(x*x+y*y+z*z+.0001)
     const dl=(r-R[k+3]-coeff*lambda[j])/((j===16?1:2)+coeff)
     lambda[j]+=dl
     const d=dl/r
     p[k]-=x*d;p[k+1]-=y*d;p[k+2]-=z*d
     if(j>16){p[k-4]+=x*d;p[k-3]+=y*d;p[k-2]+=z*d}
     if(pass===2||pass===4)collide(p,k,sign)
    }
   }
   for(let j=16;j<N;j++){
    const k=base+j*4,x=p[k]-p[k-4],y=p[k+1]-p[k-3],z=p[k+2]-p[k-2]
    const s=R[k+3]*1.028/sqrt(x*x+y*y+z*z+.0001)
    if(s<1){p[k]=p[k-4]+x*s;p[k+1]=p[k-3]+y*s;p[k+2]=p[k-2]+z*s}
   }
  }
 }
}
