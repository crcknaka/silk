import {N,PI,sin,cos,sqrt,hypot,abs,min,max,exp,sat,mix,ease,rng} from './base'
import {hairline,type Scalp} from './contact'
export interface Cut {cm:number;volume:number;curl:number;layers:number;tie?:number;part?:number}
export const signature:Cut={cm:56,volume:.64,curl:.72,layers:.32}
// Two tiers of major locks, then independently simulated guides within each lock.
// The part line follows the sagittal arc. Side sections fall either side of the clavicle.
export function groom(count:number,cut:Cut,skull?:Scalp,shell:Float32Array|null=null){
 const rest=new Float32Array(count*N*4),attrs=new Float32Array(count*4)
 const limit=new Float32Array(N),path=new Float32Array(N)
 const {cm,volume,curl,layers,tie=0,part:parting=0}=cut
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
  const knot=tie===1?184:82, back=tie===1?103:127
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
  attrs.set([shortness,.94+R()*.124+D()*.074+(fly?.09:0),ph,(fore&&!tie?-1:1)*(fly?1.32:1)],i*4)
  for(let j=0;j<N;j++){
   const h=sat(j/15), u=sat((j-15)/(N-16)),t=h*PI*.5
   const k=i*N*4+j*4
   let x:number,y:number,z:number
   if(tie){
    // Comb along the head meridians. The last scalp ring sits inside the band.
    const A=cos(b),B=sin(b)
    if(j<=14){
     const frac=j/14,ang=frac*PI/2
     // Route the frontal roots over the crown, and the lateral roots around the ears.
     const sweep=sin(PI*frac),front=ease(2.28,0,beta)
     const ax=sx*cos(ang)+sin(b)*sweep*.23
     const ay=sy*cos(ang)+(tie===1?.44:-.26)*sin(ang)-front*sweep*1.35
     const az=sz*cos(ang)+sin(ang)
     const height=-.48+3.1*ease(0,.1,frac)+(4.5+volume*5+2.7*band+1.5*sin(3*b))*ease(0,.39,frac)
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
    const ax=sx*C+side*S*tx+side*sweep*(.094+.085*ease(1.5,2.4,phi))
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
  if(shell){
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
  for(let j=1;j<N;j++){
   const k=base+4*j
   rest[k+3]=max(.01,hypot(rest[k]-rest[k-4],rest[k+1]-rest[k-3],rest[k+2]-rest[k-2]))
  }
 }
 return {rest,attrs,count,tie,wet:new Float32Array(count*N),pins:new Float32Array(count*4),shell}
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
