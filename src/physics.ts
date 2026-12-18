import {N, V, PI, sin,cos,sat,mix,ease,unit,max,min,abs,sqrt,hypot,dot} from './base'
import {worldPoint} from './salon'
import type {Groom} from './groom'
export interface Frame {
 time:number; wind:number; stiffness:number; spin:number;tilt:number;power:number
 right:V;down:V;view:V
 mouse:V; motion:V; tool:number; grab:boolean; fresh:boolean; radius:number
}
export const weave=[-504,-72,-14,-2,2,14,72,504]
// Hair gives under load. Mass piled above, a tool pressing down and water all
// pack a strand; the spring of its shape weakens, the clump packs tighter and the
// strand sags, then it recovers over about two seconds. Compaction lives in the
// unused w of every node. Mirrored by the squash constants of compute.wgsl.
export const squash={weight:1.2,water:.3,hand:1,comb:.55,air:.25,dryer:.35,
 attack:.18,release:.004,spring:.3,pack:.35,sag:.07,squeeze:.1}
export const frame=():Frame=>({time:0,wind:0,stiffness:.51,spin:0,tilt:0,power:.7,
 right:[1,0,0],down:[0,1,0],view:[0,0,1],mouse:[5000,5000,0],motion:[0,0,0],tool:0,grab:false,fresh:false,radius:36})
export const dim=[48,64,48]
export const gridSize=dim[0]*dim[1]*dim[2]
export function cell(x:number,y:number,z:number){
 return sat(Math.floor(x/16+24),1,46)+48*(sat(Math.floor(y/16+4),1,62)+64*sat(Math.floor(z/16+24),1,46))
}
// Project onto a union of ellipsoids. Y down, +Z behind the shoulders.
export function collide(p:Float32Array,k:number,side:number,shell:Float32Array|null=null,cy=1,sy=0,ct=1,st=0){
 let x=p[k],y=p[k+1],z=p[k+2]
 // Test the skull and nose in the moving head frame, the torso in world space.
 if(y<244){
  const X=x*cy-z*sy,Z=z*cy+x*sy,Y=y-146
  x=X;y=146+Y*ct+Z*st;z=Z*ct-Y*st
  if(y<234){
   const u=x/82,v=(y-110)/112,w=(z-4)/90,r=u*u+v*v+w*w
  if(r<1){
   const f=1/sqrt(r+.00001);x*=f;y=110+(y-110)*f;z=4+(z-4)*f
  }
  if(y>126&&z<0&&abs(x)<21){
   z=min(z,-110+0.07*x*x+.027*(y-151)**2)
  }
  }
  // Near the ear a depth-only projection picks opposite faces on adjacent
  // nodes. Project out along the ear normal instead of crossing the cartilage.
  if(abs(x)>58&&y>112&&y<172){
   const f=((y-142)/30)**2+((z-20)/20)**2
   if(f<1)x=(x>0?1:-1)*max(abs(x),68+12*sqrt(1-f))
  }
  if(shell&&abs(x)<64&&y>95&&y<212){
   const r=4*(Math.round(x/5+48)+97*Math.round(y/5))
   if(shell[r+2]&&z>shell[r]&&z<shell[r+1]&&min(shell[r+1]-z,z-shell[r])<18)
    z=shell[r+1]-z<z-shell[r]?shell[r+1]:shell[r]
  }
  const zs=z*ct+(y-146)*st
  y=146+(y-146)*ct-z*st;z=zs*cy-x*sy;x=x*cy+zs*sy
 }
 if(y>195&&y<300){
  const d=x*x+(z-26)*(z-26)
  if(d<52*52){const r=52/sqrt(.0001+d);x*=r;z=26+(z-26)*r}
 }
 if(!shell&&y>245&&abs(x)<225){
  // Back and chest of the model, sloping from the shoulders to the bust.
  const w=ease(249+abs(x)*.25,317+abs(x)*.24,y)*sqrt(max(0,1-(x/225)**2))
  const back=(108+14*ease(290,400,y))*w,front=-(38+64*ease(300,480,y))*w
  if(z>front&&z<back)z=side>0?back:front
 }
 if(shell&&abs(x)<239&&y>=212&&y<955){
  const r=4*(Math.round(x/5+48)+97*Math.round(y/5))
  if(shell[r+2]&&z>shell[r]&&z<shell[r+1]){
   const front=shell[r],back=shell[r+1]
   if(y>245)z=z<front+12?front:z>back-12?back:side>0?back:front
   else if(min(back-z,z-front)<18)z=back-z<z-front?back:front
  }
 }
 p[k]=x;p[k+1]=y;p[k+2]=z
}
// WebGL and offline reference solver. Fixed 120 Hz, XPBD stretch, curvature,
// contact friction and a coarse particle-in-cell velocity field.
export class Dynamics{
 groom:Groom;pos:Float32Array;prev:Float32Array
 target:Float32Array;frozen:Float32Array;hit:Float32Array;lambda=new Float32Array(N)
 grid=new Float32Array(4*gridSize)
 occupied:Int32Array;used=0
 constructor(g:Groom){
  this.groom=g;this.target=g.rest.slice();this.frozen=g.rest.slice();this.pos=g.rest.slice();this.prev=g.rest.slice()
  this.hit=new Float32Array(g.count*4);this.occupied=new Int32Array(g.count*N)
  // pos and prev start as the rest shape, whose w is the segment length.
  for(let k=3;k<this.pos.length;k+=4)this.pos[k]=this.prev[k]=0
 }
 pick(f:Frame){
  let nearest=-9999
  const p=this.pos,w=f.right,u=f.down,v=f.view
  const hits=this.hit;hits.fill(0)
  for(let i=0;i<this.groom.count;i++){
   let best=f.radius*f.radius
   const last=min(N-1,Math.ceil(this.groom.cut[i]*(N-1)))
   for(let j=this.groom.tie?16:5;j<=last;j++){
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
  const {pos:p,prev:o,groom:{rest:R,count,attrs,cut,tie},grid:grid,hit:H,lambda}=this
  const e=f.stiffness, w=f.right,u=f.down,v=f.view
  for(let j=0;j<this.used;j++){const h=this.occupied[j];grid[h]=grid[h+1]=grid[h+2]=grid[h+3]=0}
  this.used=0
  for(let i=0;i<count;i++)for(let j=0;j<N;j++){
   if(j>cut[i]*63+1)break
   if(attrs[4*i]>1.5&&j%4||tie>2&&j%2)continue
   const k=(i*N+j)*4,h=cell(p[k],p[k+1],p[k+2])*4
   if(!grid[h+3])this.occupied[this.used++]=h
   grid[h]+=p[k]-o[k];grid[h+1]+=p[k+1]-o[k+1];grid[h+2]+=p[k+2]-o[k+2];grid[h+3]++
  }
  const scatter=9.36/count,sw=f.wind, time=f.time
  const pile=squash.weight/count,damp=squash.water,spring=squash.spring,pack=squash.pack,sag=squash.sag,squeeze=squash.squeeze
  this.frozen.set(p)
  const {wet,pins,shell}=this.groom,F=this.frozen,T=this.target,first=tie?16:4
  const turn=sin(f.spin),cosT=cos(f.spin),tilt=sin(f.tilt),ct=cos(f.tilt)
  const dryer=f.grab&&f.tool===6
  const airOn=f.grab&&f.tool===2
  const mouseForce=f.tool<=2||dryer
  const wind=sw*(.79+.18*sin(time*2.7)+.16*sin(time*4.06))
  const coeff=.008+.03*(1-e)
  // Goals first: braided guides compare their drift with that of their neighbours.
  const braid=tie>2
  for(let i=0,k=0;i<count*N;i++,k+=4){
   const anchor=attrs[4*(i/N|0)]>1.5?1:ease(33,15,i%N)
   const z0=(R[k+1]-146)*tilt+R[k+2]*ct,rootY=146+(R[k+1]-146)*ct-R[k+2]*tilt
   const rootX=R[k]*cosT+z0*turn,rootZ=z0*cosT-R[k]*turn
   T[k]=mix(R[k],rootX,anchor);T[k+1]=mix(R[k+1],rootY,anchor);T[k+2]=mix(R[k+2],rootZ,anchor)
  }
  for(let id=0;id<count;id++){
   const base=id*N*4,a=id*4
   const fringe=attrs[a]>1.5,compact=min(1,attrs[a]),phase=braid&&!fringe?0:attrs[a+2],sign=attrs[a+3]>0?1:-1
   const gust=wind*(.92+.19*sin(phase*1.7+time*2.2))
   const point=pins[a],pin=point?worldPoint([pins[a+1],pins[a+2],pins[a+3]],f):null
   const hold=f.grab&&f.tool===0?H[a]:0
   const lift=hold?.23+.77*ease(f.radius,0,hypot(H[a+1],H[a+2])):0
   for(let j=0;j<N;j++){
    const k=base+4*j,t=(j-15)/48
    const x=p[k],y=p[k+1],z=p[k+2],h=cell(x,y,z)*4
    const anchor=fringe?.45:ease(33,15,j),moist=wet[k>>2]
    const lock=ease(23,4,j)
    const rx=T[k],ry=T[k+1],rz=T[k+2]
    if(j<first){p[k]=o[k]=rx;p[k+1]=o[k+1]=ry;p[k+2]=o[k+2]=rz;continue}
    const give=p[k+3]
    const stiff=(.00055+.013*compact+.0027*e+.052*anchor*anchor+.46*lock*lock+.0025*(1-t)**2)*(1-spring*give)
    const drag=.976-.053*compact-.014*e-.013*moist-.46*lock,density=max(1,grid[h+3])
    const friction=density>1?.082+.09*moist:0
    const flow=(gust+.16*sw*sin(time*4.5-y*.022+phase))*(fringe?.3*t:ease(121,406,y))*(1-.46*moist)
    let vx=(x-o[k])*(drag-friction)+friction*grid[h]/density+stiff*(rx-x)+flow*.86+.004*sin(phase+time*2.1)
    let vy=(y-o[k+1])*(drag-friction)+friction*grid[h+1]/density+stiff*(ry-y)+(.072+.102*moist)*(1-.39*compact)+sag*give-.22*abs(flow)
    let vz=(z-o[k+2])*(drag-friction)+friction*grid[h+2]/density+stiff*(rz-z)+flow*.14
    // Packed hair settles against the head instead of standing off it. The body
    // axis is enough of a direction; collide keeps the node out of the skin.
    const inward=squeeze*give/sqrt(x*x+(z-10)**2+.0001)
    vx-=inward*x;vz-=inward*(z-10)
    if(!braid)vx+=sat((grid[h-1]-grid[h+7])*scatter,-.029,.029)
    if(!braid)vz+=sat((grid[h-12288+3]-grid[h+12288+3])*scatter,-.029,.029)
    // Repel the nearest sampled guides in each clump using the same snapshot.
    const spacing=(6.4-3.1*moist)*(1-pack*give)
    let sx=0,sy=0,sz=0
    if(braid&&!fringe){
     // A braid moves as one body. Every guide keeps its place among its neighbours,
     // in a frame that turns with the braid.
     const lo=base+4*max(0,j-3),hi=base+4*min(N-1,j+3)
     const a=unit(T[hi]-T[lo],T[hi+1]-T[lo+1],T[hi+2]-T[lo+2]),c=unit(F[hi]-F[lo],F[hi+1]-F[lo+1],F[hi+2]-F[lo+2])
     const qx=a[1]*c[2]-a[2]*c[1],qy=a[2]*c[0]-a[0]*c[2],qz=a[0]*c[1]-a[1]*c[0],q=1/(1.2+dot(a,c))
     for(const b of weave){
      const n=k+b*N*4
      if(n<0||n>=F.length||attrs[(n>>8)*4]>1.5)continue
      const ox=T[n]-rx,oy=T[n+1]-ry,oz=T[n+2]-rz
      const ux=qy*oz-qz*oy,uy=qz*ox-qx*oz,uz=qx*oy-qy*ox
      sx+=.118*(F[n]-x-ox-ux-q*(qy*uz-qz*uy));sy+=.118*(F[n+1]-y-oy-uy-q*(qz*ux-qx*uz));sz+=.118*(F[n+2]-z-oz-uz-q*(qx*uy-qy*ux))
     }
    }else for(let b=-1;b<=1;b+=2){
     const n=k+b*72*N*4
     if(n<0||n>=F.length)continue
     const ax=x-F[n],ay=y-F[n+1],az=z-F[n+2],d2=ax*ax+ay*ay+az*az
     if(d2>=spacing*spacing)continue
     const gain=.072*(spacing/sqrt(.04+d2)-1)
     vx+=gain*ax;vy+=gain*ay;vz+=gain*az
    }
    let press=0
    if(f.mouse[0]<4000&&mouseForce){
     const dx=x*w[0]+y*w[1]+z*w[2]-f.mouse[0],dy=x*u[0]+y*u[1]+z*u[2]-f.mouse[1]
     const air=airOn,comb=f.grab&&f.tool===1
     const along=dryer?sat(dx*f.motion[0]+dy*f.motion[1],0,187):0
     const radius=dryer?f.radius*1.42+along*.36:air?181:comb?f.radius*1.55:f.radius
     const d=(dx-along*f.motion[0])**2+(dy-along*f.motion[1])**2
     if(d<radius*radius){
      const f1=(1-d/(radius*radius))**2*(1-lock)
      if(f.grab)press=f1*(air?squash.air:comb?squash.comb:dryer?squash.dryer:squash.hand)
      let tx=f.motion[0]*(comb?.29:.12),ty=f.motion[1]*(comb?.29:.12)
      if(comb){
       // A row of gaps across the travel axis gathers neighbouring fibres.
       const len=hypot(f.motion[0],f.motion[1])
       if(len>.04){
        const nx=f.motion[1]/len,ny=-f.motion[0]/len,across=dx*nx+dy*ny
        const pitch=max(5,f.radius*.22)
        const pull=(Math.round(across/pitch)*pitch-across)*.145*min(1,len)
        tx+=pull*nx;ty+=pull*ny
       }
      }
      if(air){const m=1.5/sqrt(d+100);tx=f.motion[0]*1.65+dx*m;ty=f.motion[1]*1.65+dy*m-.52}
      if(dryer){
       const jet=f.power*1.38*(1-.59*along/187)*(1-.38*moist)
       tx=f.motion[0]*jet;ty=(f.motion[1]-.12)*jet
      }
      vx+=f1*(tx*w[0]+ty*u[0]);vy+=f1*(tx*w[1]+ty*u[1]);vz+=f1*(tx*w[2]+ty*u[2])
     }
    }
    // Weight presses from the cell above and the one over it. Y goes down, so a
    // row of cells is 48 away and a slot of the grid holds four numbers.
    const load=sat(pile*(grid[h-192+3]+grid[h-384+3])+press+damp*moist)
    p[k+3]=give+(load-give)*(load>give?squash.attack:squash.release)
    const s=min(1,(12-8*compact)/sqrt(vx*vx+vy*vy+vz*vz+.0001))
    o[k]=x+sx;o[k+1]=y+sy;o[k+2]=z+sz
    p[k]=x+vx*s+sx;p[k+1]=y+vy*s+sy;p[k+2]=z+vz*s+sz
   }
   lambda.fill(0)
   for(let pass=0;pass<5;pass++){
    if(pin){
     const q=base+point*4
     for(let c=0;c<3;c++)p[q+c]+=.82*(pin[c]-p[q+c])
    }
    if(hold>=first){
     const k=base+hold*4,x=f.mouse[0]+H[a+1],y=f.mouse[1]+H[a+2],z=H[a+3]+26
     const dx=w[0]*x+u[0]*y+v[0]*z-p[k],dy=w[1]*x+u[1]*y+v[1]*z-p[k+1],dz=w[2]*x+u[2]*y+v[2]*z-p[k+2]
     const amount=lift*ease(first-1,20,hold)*min(.56,5/sqrt(dx*dx+dy*dy+dz*dz+.01))
     p[k]+=dx*amount;p[k+1]+=dy*amount;p[k+2]+=dz*amount
    }
    for(let n=first;n<N;n++){
     const j=pass%2?N+first-1-n:n,k=base+j*4
     if(pass%2===0&&j<N-1){
      for(let m=k;m<k+3;m++){
       const q=(p[m-4]+p[m+4]-2*p[m]-T[m-4]-T[m+4]+2*T[m])*(.085+.123*e)
       p[m]+=q;if(j>first)p[m-4]-=.5*q;p[m+4]-=.5*q
      }
     }
     let x=p[k]-p[k-4],y=p[k+1]-p[k-3],z=p[k+2]-p[k-2]
     const r=sqrt(x*x+y*y+z*z+.0001)
     const dl=(r-R[k+3]-coeff*lambda[j])/((j===first?1:2)+coeff)
     lambda[j]+=dl
     const d=dl/r
     p[k]-=x*d;p[k+1]-=y*d;p[k+2]-=z*d
     if(j>first){p[k-4]+=x*d;p[k-3]+=y*d;p[k-2]+=z*d}
     if((pass===2||pass===4)&&T[k+1]>80)collide(p,k,sign,shell,cosT,turn,ct,tilt)
    }
   }
   for(let j=first;j<N;j++){
    const k=base+j*4,x=p[k]-p[k-4],y=p[k+1]-p[k-3],z=p[k+2]-p[k-2]
    const s=R[k+3]*1.028/sqrt(x*x+y*y+z*z+.0001)
    if(s<1){p[k]=p[k-4]+x*s;p[k+1]=p[k-3]+y*s;p[k+2]=p[k-2]+z*s}
   }
  }
 }
}
