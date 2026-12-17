import {N,PI,sin,cos,sqrt,hypot,abs,min,max,exp,sat,mix,ease,rng} from './base'
import {hairline,type Scalp} from './contact'
// tie: 1 low tail, 2 high tail, 3 one braid, 4 two braids. bang: 1 straight, 2 curtain, 3 side-swept.
export interface Cut {cm:number;volume:number;curl:number;layers:number;tie?:number;part?:number;bang?:number}
// Nodes of the elastic band at the end of a braid sit close together, for a crisp edge.
export const BAND=54,BAND_T=55.5/63
export const signature:Cut={cm:56,volume:.64,curl:.72,layers:.32}
// Centre line of a braid: clear of the body by its own thickness, smoothed along Y.
function axis(shell:Float32Array|null,x:number,out:number,clear:number){
 const rows=193,raw=new Float32Array(rows).fill(NaN)
 if(shell)for(let j=0;j<rows;j++)for(let i=-5;i<=5;i++){
  const k=4*(Math.round(x/5+48)+i+97*j)
  if(shell[k+2]){const z=out*shell[k+(out>0?1:0)]+clear;if(!(raw[j]>z))raw[j]=z}
 }
 for(let j=0;j<rows;j++)if(Number.isNaN(raw[j]))raw[j]=j?raw[j-1]:out>0?110:60
 const line=raw.map((_,j)=>{
  let s=0,w=0,top=-1e3
  for(let d=-9;d<=9;d++){const k=sat(j+d,0,rows-1),g=1-abs(d)/10;s+=raw[k]*g;w+=g;if(abs(d)<5)top=max(top,raw[k])}
  return .4*s/w+.6*top
 })
 return (y:number)=>{const t=sat(y/5,0,rows-1.01),j=Math.floor(t);return out*mix(line[j],line[j+1],t-j)}
}
// Two tiers of major locks, then independently simulated guides within each lock.
// The part line follows the sagittal arc. Side sections fall either side of the clavicle.
export function groom(count:number,cut:Cut,skull?:Scalp,shell:Float32Array|null=null){
 const rest=new Float32Array(count*N*4),attrs=new Float32Array(count*4)
 const limit=new Float32Array(N),path=new Float32Array(N)
 const {cm,volume,curl,layers,tie=0,part:parting=0,bang=0}=cut
 const shade=new Float32Array(count*N).fill(1),braid=tie>2
 const A=13+volume*4,B=6.5,tube=10+volume*3.5,pitch=100
 const line=braid?axis(shell,tie===4?84:0,tie===4?-1:1,B+tube*.75+3):null
 for(let i=0;i<count;i++){
  const group=i%72,main=rng(2507+group*23989),small=rng(i*225517+106)
  const R=()=>main()*2-1,D=()=>small()*2-1
  const side=group%2?1:-1,band=group<36?1:0
  const index=(group%36)>>1
  const a=(index+.5+.16*R()+D()*.38)/18
  const angle=a*2.29,fore=index>=12
  const phi=angle+R()*.017, shellNoise=R()*3+D()*2
  const sag=mix(-.51,.959,a)
  const part=D()*.039+R()*.019, ph=R()*1.04+side*1.7*sin(angle)+.8*band+.36*D()
  const waveLength=(304-87*curl-73*ease(.73,1,curl)+R()*28+D()*7)
  const tendril=index===17&&!tie
  const amp=(2.1+curl*33-10*ease(.75,1,curl))*(1+R()*.26+D()*.10)*(tendril?.55:1)
  const len=cm*10
  const fall=max(218,len*(1-.115*sin(angle)**2-.032*Number(fore)-.124*Number(tendril)-layers*(.08+band*.10+.08*R())+.056*R()+D()*.031))
  const bow=R()*9, drift=R()*16+D()*3,phase=R()*1.6
  const fly=small()<.055
  const frizz=(fly?8:1.55)*(1+D()*.47)
  const tx=sin(phi),tz=cos(phi)
  const yawNoise=R()*.008
  const fuzz=small(),loose=!tie&&fuzz<.065
  const sidePart=(parting*.375-.032)+.012*sin(8*(sag+part))+.007*D()
  // Stagger roots inside each sector as density increases.
  const sector=(Math.floor(i/72)*.618034+.31+.12*D())%1
  const b=2*PI*(group+sector)/72,ring=5+9*small()
  // Front locks turn into a fringe. A tail takes them evenly, so no gap shows in it.
  const pick=rng(i*7919+31),chosen=pick()
  const fringe=bang>0&&(tie&&tie!==4?chosen<.17:index>=13&&chosen<.66)
  const knot=tie===2?82:184, back=tie===2?127:103
  const tailPhase=main()*PI*2
  // Different release heights avoid a common horizontal boundary at the temples.
  const level=113+13*tz+7*R()+D()*5+(fore?5:0)
  const lift=7+band*(9+volume*9)+volume*5+shellNoise
  const lateral=75+lift,depth=95+lift
  const beta=Math.acos(cos(b))
  const edge=hairline(beta)+yawNoise+.018*D()+.008*sin(41*b)
  const alpha=min(.962+.02*D(),sag+part)
  const startAngle=sidePart+side*(.012+.004*D())
  const sx=tie?sin(b)*sin(edge):sin(startAngle)*cos(alpha)
  const sy=tie?-cos(edge):-cos(startAngle)*cos(alpha)
  const sz=tie?-cos(b)*sin(edge):-sin(alpha)
  const releaseX=side*tx*lateral,releaseZ=10+tz*depth
  // A strand grows just below the skin, follows the local scalp and lifts gradually.
  function scalp(a:number,b:number,c:number,offset:number){
   const inv=1/hypot(a,b,c),u=a*inv,v=b*inv,w=c*inv
   const radius=skull?skull(u,v,w):1
   return [u*(75*radius+offset),115+v*(110*radius+offset),10+w*(95*radius+offset)]
  }
  // The same 48 samples cover all lengths. Shorter locks need stronger
  // bending resistance and damping at the fixed 120 Hz step.
  const shortness=1-ease(112,302,fall-(tie?knot:level))
  attrs.set([shortness,.94+R()*.124+D()*.074+(fly?.09:0),ph,(fore&&!tie||tie===4?-1:1)*(fly?1.32:1)],i*4)
  if(fringe){
   bangs(i,pick,fly)
   continue
  }
  // One lock in three goes to each strand of the braid.
  const strand=(group>>1)%3,psi=2*PI*small(),spot=sqrt(small())
  for(let j=0;j<N;j++){
   const h=sat(j/15), u=sat((j-15)/(N-16)),t=h*PI*.5
   const k=i*N*4+j*4
   let x:number,y:number,z:number
   if(braid&&j>14||tie===4){
    const out=tie===4?-1:1,kx=tie===4?side*70:0,ky=tie===4?190:knot,kz=tie===4?20:94
    const lock=max(60,(len-95)*.80-50),end=BAND-15
    const L=j<=BAND?lock*sat((j-15)/end):lock+min(j-BAND,3)*2.6+max(0,j-BAND-3)*9.5
    if(j<=14){
     // Two braids: the parting runs from the forehead to the nape, each half
     // is combed to its own side.
     const alpha=mix(-2.2,.955,a)+.02*D(),f=j/14,turn=ease(0,1,f),sweep=sin(PI*f),front=ease(.1,.95,alpha)
     const px=side*(.02+.012*small()),py=-cos(alpha),pz=-sin(alpha)
     const pos=scalp(mix(px,side*.84,turn)+side*sweep*mix(.34,.12,front),mix(py,.48,turn)-sweep*.21*front,mix(pz,.16,turn)+sweep*.02*front,
      -.45+(5+volume*5+3*band+1.5*sin(9*alpha))*ease(0,.35,f))
     const gather=ease(.72,1,f)
     x=mix(pos[0],kx+cos(psi)*spot*9,gather);y=mix(pos[1],ky-6,gather);z=mix(pos[2],kz+sin(psi)*spot*9,gather)
    }else{
     const grow=ease(0,44,L),loose=sat((j-BAND-3)/6),pinch=1-.86*ease(lock-34,lock-2,L)
     const W=grow*(1-.3*sat(L/lock))*pinch
     const turn=2*PI*(L/pitch+strand/3),r=j>BAND?mix(2.4,11,sqrt(loose)):mix(8,tube*(1-.3*sat(L/lock))*pinch,grow)
     const ox=cos(psi)*spot*r,oz=sin(psi)*spot*r*.75
     const cx=kx+side*(tie===4?14*ease(0,120,L):0),cz=mix(kz,line!(ky+L),ease(0,tie===4?95:60,L))
     x=cx+A*W*sin(turn)+ox;y=ky+L;z=cz+B*W*sin(2*turn)+oz
     // Ambient shadow where a strand dives under the next one.
     const top=out*(B*W*sin(2*turn)+oz)/((B+tube*.7)*max(W,.2))
     shade[i*N+j]=mix(1,(.34+.72*ease(-.5,.8,top))*(1-.3*(cos(psi)*spot)**2),grow*(j>BAND?0:1))
    }
   }else if(tie){
    // Comb along the head meridians. The last scalp ring sits inside the band.
    const A=cos(b),B=sin(b)
    if(j<=14){
     const frac=j/14,ang=frac*PI/2
     // Route the frontal roots over the crown, and the lateral roots around the ears.
     const sweep=sin(PI*frac),front=ease(2.28,0,beta)
     const ax=sx*cos(ang)+sin(b)*sweep*.23
     const ay=sy*cos(ang)+(tie!==2?.44:-.26)*sin(ang)-front*sweep*1.35
     const az=sz*cos(ang)+sin(ang)
     const height=-.48+3.1*ease(0,.1,frac)+(4.5+volume*5+2.7*band+1.5*sin(3*b))*ease(0,.39,frac)
      // Segments are long over the back of the head: keep their chords off the skin.
      +(tie===2?0:8)*ease(0,.3,frac)*ease(.1,.8,az/hypot(ax,ay,az))*ease(1.1,.1,abs(ax)/hypot(ax,ay,az))
     const pos=scalp(ax,ay,az,height)
     const gather=ease(.74,1,frac)
     x=mix(pos[0],B*ring,gather)
     y=mix(pos[1],knot-A*ring,gather)
     z=mix(pos[2],back-9,gather)
    }else{
     const s=ease(0,.30,u),v=u*(len-90)*2*PI/waveLength
     const width=ring+s*(14+volume*40+bow)*(1-.55*u)
     const flick=amp*s
     x=width*B+flick*(sin(v+tailPhase)*.75+.55*sin(v*.84+.42))+u*drift
     y=knot-A*ring*(1-s)+(max(100,fall-knot)+.03*len)*(u*.86+.14*u*u)-sin(PI*min(1,u/.22))*(tie===2?24:11)
     z=back+(tie===2?60:54)*(1-exp(-u*15))+s*(width*A*.54+flick*.7*cos(v+tailPhase))
     z+=u*bow*.48
    }
   }else if(j<=15){
    const S=sin(t),C=cos(t),sweep=sin(PI*h)
    // Behind the crown the two halves meet without a parting: no sideways sweep there.
    const ax=sx*C+side*S*tx+side*sweep*(.094+.085*ease(1.5,2.4,phi))*ease(.08,.62,phi)
    const ay=sy*C+S*(level-115)/(110+lift)
    const az=sz*C+S*tz+.24*sweep*ease(1.7,2.29,phi)*ease(.7,.1,h)
    const off=-.45+2.9*ease(0,.13,h)+(lift-2.45)*ease(0,.78,h)+sweep*(2.3+2.6*band)
    const pos=scalp(ax,ay,az,off)
    // Hermite blend into the temple tangent; the rest of the lock uses the
    // same physical coordinates on either side of the free-motion region.
    const blend=ease(.58,1,h)
    x=mix(pos[0],releaseX,blend)
    y=mix(pos[1],level-(1-h)*(129+10*band),blend)
    z=mix(pos[2],releaseZ,blend)
   }else{
    y=mix(level,fall,u)
    const q=y-level,on=ease(-2,117,q)
    const short=ease(115,270,fall-level)
    const v=q*2*PI/waveLength+ph+.21*sin(q*.021+phase)
    const wave=amp*on*(.56+.44*short)
    const sway=wave*(sin(v)+.2*sin(1.81*v+phase))
    const curlZ=wave*(.72*cos(v)+.14*cos(1.43*v))
    const spread=(5+volume*13+bow)*sin(PI*u*.91)*ease(0,55,q)
    const drape=ease(34,194,q)
    const tip=ease(.36,1,u)
    let width=tx*(lateral+spread)+(drift*.7-(6+17*short)*tx)*tip
    if(fore){
     // Face framing locks fall past the cheek and sweep gently onto the chest.
     const chest=ease(266,465,y)
     const target=-36-65*chest-9*band-8*volume+(tz+.5)*22
     z=mix(releaseZ,target,drape)
     width+=on*(tendril?-2:3)+sway*(tendril?.43:.68)
     z+=curlZ*.80-10*on*(1-chest)
    }else{
     // Shoulder locks follow the trapezius before falling down the back.
     const slope=ease(238,358,y),upper=ease(136,291,y)
     const reach=(107+19*slope-14*ease(434,575,y))+band*13+volume*8
     const flank=ease(.83,1.57,phi)
     z=mix(releaseZ,reach-28*flank+bow*.42,upper)
     z+=curlZ*.83
     width+=sway*side*.84+flank*(11+volume*14)*ease(110,223,q)*(1-tip)
    }
    x=side*width
    x+=on*frizz*sin(5.28*PI*u+2.9*part+phase)
    z+=on*frizz*sin(4*PI*u+part)
   }
   if(!tie){
    const q=y-level
    // Low amplitude irregularity crosses the join, including the first bend.
    const bend=ease(0,5,j)*ease(-95,8,q)*ease(109,5,q)
    x+=side*bend*(1.9+curl*4.8)*sin(q*.025+ph)
    z+=bend*(1.45+curl*3.35)*cos(q*.028+ph)
    if(loose&&j>15){
     x+=side*(sin(PI*u)*4+sin(u*18+ph)*4*ease(0,.12,u))
     z+=sin(PI*u*2)*4
     y-=u*u*(index>=15?.24:.12)*(fall-level)
    }
   }
   rest[k]=x;rest[k+1]=y;rest[k+2]=z
  }
  // Fit the rest curve before deriving segment lengths. Starting inside a
  // shoulder would otherwise turn the first projection into a large impulse.
  const base=i*N*4,sign=fore&&!tie?-1:1
  if(shell&&!braid){
   for(let j=15;j<N;j++){
    const k=base+4*j,x=rest[k],y=rest[k+1]
    let edge=-1e3
    if(y>=230&&y<950&&abs(x)<232){
     const idx=4*(Math.round(x/5+48)+97*Math.round(y/5))
     for(let q=-4;q<=4;q+=4){
      if(shell[idx+q+2])edge=max(edge,sign*shell[idx+q+(sign>0?1:0)]+3.3)
     }
    }
    limit[j]=edge;path[j]=max(sign*rest[k+2],edge)
   }
   // A tensioned lock clears contact in a smooth arc. Diffuse only the
   // correction, so that styled waves are preserved away from contact.
   for(let n=0;n<10;n++){
    for(let i=16;i<N-1;i++){
     const j=n%2?78-i:i,k=base+j*4
     const sm=.5*(path[j-1]+path[j+1])
     path[j]=max(limit[j],sign*rest[k+2],sm)
    }
   }
   for(let j=16;j<N;j++)rest[base+j*4+2]=sign*path[j]
  }
  measure(i)
 }
 function measure(i:number){
  for(let j=1;j<N;j++){
   const k=(i*N+j)*4
   rest[k+3]=max(.01,hypot(rest[k]-rest[k-4],rest[k+1]-rest[k-3],rest[k+2]-rest[k-2]))
  }
 }
 // A fringe grows from a triangle above the forehead and follows the brow.
 // attrs.x of 2 marks guides that belong to the head along their whole length.
 function bangs(i:number,r:()=>number,fly:boolean){
  const v=r()*2-1,h=r(),n=r()*2-1,m=r()*2-1,w=(v+1)/2,s=abs(v),side=v<0?-1:1
  const centre=parting*.3
  const b0=bang===1?v*.6:bang===2?centre+side*(.02+.3*s):-.5+.6*w
  const b1=bang===1?v*.84:bang===2?.3*centre+side*(.80+.30*s):.02+.98*w
  const tip=bang===1?108+22*s**3+3*n:bang===2?140+24*s+7*n:bang===3?103+46*w**2.4+4*n:0
  const root=mix(.40,.84,h),lift=7+volume*3+7*(1-h)+1.5*m,ph=r()*6.28
  attrs.set([2,.96+.1*n+.05*m+(fly?.08:0),ph,-1],i*4)
  const point=(beta:number,polar:number,off:number)=>{
   const x=sin(beta)*sin(polar),y=-cos(polar),z=-cos(beta)*sin(polar),q=skull?skull(x,y,z):1
   return [x*(75*q+off),115+y*(110*q+off),10+z*(95*q+off),110*q+off]
  }
  let start=0
  for(let j=0;j<N;j++){
   const k=(i*N+j)*4,u=sat((j-15)/48),go=j<=15?.22*j/15:.22+.78*(bang===1?u:sin(u*PI/2))
   const beta=mix(b0,b1,go)
   let polar:number,off:number
   if(j<=15){
    const f=j/15;polar=mix(root,hairline(abs(beta))-.03,f);off=-.45+(lift+.45)*ease(0,.7,f)
    if(j===15)start=point(beta,polar,off)[1]
   }else{
    off=lift*(1-.28*u)+3*sin(PI*u)+(bang===2?9*ease(.55,1,u):0)
    polar=1.2
    const y=mix(start,tip,u)
    for(let n=0;n<4;n++){const q=point(beta,polar,off);polar=Math.acos(sat((115-y)/q[3],-.9,.99))}
   }
   const p=point(beta,polar,off),wave=curl*4*u*sin(u*5+ph)
   rest[k]=p[0]+wave*cos(beta);rest[k+1]=p[1];rest[k+2]=p[2]+wave*sin(beta)
  }
  measure(i)
 }
 return {rest,attrs,count,tie,wet:new Float32Array(count*N),pins:new Float32Array(count*4),shell,shade,
  // Haircut: the visible share of every guide. Dye: r, g, b and strength per node.
  cut:new Float32Array(count).fill(1),tint:new Uint8Array(count*N*4),band:braid?BAND_T:0}
}
export type Groom=ReturnType<typeof groom>
export function fibers(count:number,per:number){
 const rand=rng(40244),r=()=>rand()*2-1
 const a=new Float32Array(count*per*8)
 for(let i=0;i<count*per;i++){
  const theta=rand()*2*PI,d=sqrt(rand()),fly=rand()<.042
  a.set([cos(theta)*d,sin(theta)*d,.79+.44*rand(),.93+.07*rand(),
   rand()*6.28,1.3+rand()*2.75,fly?3.5+rand()*10.5:.33+rand()*1.12,r()],i*8)
 }
 return a
}
