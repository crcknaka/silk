import {N,PI,sin,cos,sqrt,hypot,abs,min,max,exp,sat,mix,ease,rng} from './base'
export interface Cut {cm:number;volume:number;curl:number;layers:number}
export const signature:Cut={cm:56,volume:.64,curl:.72,layers:.32}
// Two tiers of major locks, then independently simulated guides within each lock.
// The part line follows the sagittal arc. Side sections fall either side of the clavicle.
export function groom(count:number,cut:Cut){
 const rest=new Float32Array(count*N*4),attrs=new Float32Array(count*4)
 const {cm,volume,curl,layers}=cut
 for(let i=0;i<count;i++){
  const group=i%72,main=rng(2507+group*23989),small=rng(i*225517+106)
  const R=()=>main()*2-1,D=()=>small()*2-1
  const side=group%2?1:-1,band=group<36?1:0
  const index=(group%36)>>1
  const a=(index+.5+.16*R()+D()*.38)/18
  const angle=a*2.52,fore=index>=12
  const phi=angle+R()*.017, r=86+band*(12+volume*8)+R()*4+D()*3.2
  const sag=ease(.85,2.52,phi)*1.035
  const part=D()*.085+R()*.045, ph=R()*1.04+side*1.7*sin(angle)+.8*band+.36*D()
  const waveLength=(304-87*curl-73*ease(.73,1,curl)+R()*28+D()*7)
  const tendril=index===17
  const amp=(2.1+curl*33-10*ease(.75,1,curl))*(1+R()*.26+D()*.10)*(tendril?.55:1)
  const len=cm*10
  const fall=max(218,len*(1-.115*sin(angle)**2-.032*Number(fore)-.124*Number(tendril)-layers*(.08+band*.10+.08*R())+.056*R()+D()*.031))
  const bow=R()*9, drift=R()*16+D()*3,phase=R()*1.6
  const fly=small()<.055
  const frizz=(fly?8:1.55)*(1+D()*.47)
  const tx=sin(phi),tz=cos(phi)
  const azimuth=side*(phi+R()*.08)
  attrs.set([azimuth,.94+R()*.124+D()*.074+(fly?.09:0),ph,(fore?-1:1)*(fly?1.32:1)],i*4)
  for(let j=0;j<N;j++){
   const h=sat(j/15), u=sat((j-15)/(N-16)),t=h*PI*.5
   const k=i*N*4+j*4
   let x:number,y:number,z:number
   if(j<=15){
    // Interpolate on an ellipsoidal scalp from a narrow, slightly irregular part.
    const S=sin(t),C=cos(t),alpha=sag+part
    let px=S*tx,py=-C*(1-(1-cos(alpha))*C*C),pz=S*tz-C*C*sin(alpha)
    const d=1/hypot(px,py,pz)
    const lift=(r-81)*(.14+.86*ease(-.12,.8,h))+3.3*sin(PI*h)
    x=side*px*d*(81+lift)-C*(5+sin(7*alpha))+side*C*(.53+abs(part)*6)
    y=112+py*d*(105+.74*lift)-sin(t*2)*4
    z=4+pz*d*(90+lift)
   }else{
    y=mix(112,fall,u)
    const q=y-112, on=ease(-15,124,q), out=ease(0,139,q)
    const wrap=ease(105,208,q)
    const v=q*2*PI/waveLength+ph+.26*sin(q*.021+phase)
    const sway=amp*(sin(v)+.23*sin(1.81*v+phase))*on
    const depth=amp*(.88*cos(v)+.168*cos(1.43*v))*on
    const spread=(5+volume*17+bow)*sin(PI*u*.91)
    x=tx*(r+spread)+(drift-30*tx)*ease(.31,1,u)
    z=4+(r+9)*tz
    if(fore){
     x+=out*(tendril?0:8)
     z-=out*(16+5*band)
     z=mix(z,-112-21*band+(tz+.58)*38,wrap)
     x+=sway*(tendril?.66:.86)
     z+=depth
    }else{
     z+=on*(9-6*tz)
     z=mix(z,106+18*band+22*tz+bow*.55,wrap)
     x+=sway*side
     z+=depth
    }
    // Let the ends of the top layers tuck around the edge of the shoulder.
    const outer=(!fore&&index>=9)||(fore&&index===12)
    if(outer){
     const reach=ease(68,191,q)*ease(1,.46,u)
     x+=reach*(31+volume*26)*(index===9?.56:1)
     z*=1-reach*(.26+.2*tx)
    }
    x*=side
    x+=on*frizz*sin(5.28*PI*u+2.9*part+phase)
    z+=on*frizz*sin(4*PI*u+part)
   }
   rest[k]=x;rest[k+1]=y;rest[k+2]=z
   rest[k+3]=j?max(.01,hypot(x-rest[k-4],y-rest[k-3],z-rest[k-2])):0
  }
 }
 return {rest,attrs,count}
}
export type Groom=ReturnType<typeof groom>
export function fibers(count:number,per:number){
 const rand=rng(40244),r=()=>rand()*2-1
 const a=new Float32Array(count*per*8)
 for(let i=0;i<count*per;i++){
  const theta=rand()*2*PI,d=sqrt(rand()),fly=rand()<.027
  a.set([cos(theta)*d,sin(theta)*d,.79+.44*rand(),.93+.07*rand(),
   rand()*6.28,1.3+rand()*2.75,fly?3.5+rand()*6.5:.33+rand()*1.12,r()],i*8)
 }
 return a
}
