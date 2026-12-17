import {N,PI,sin,cos,sqrt,hypot,abs,min,max,exp,sat,mix,ease,rng} from './base'
export interface Cut {cm:number;volume:number;curl:number;layers:number;tie?:number;part?:number}
export const signature:Cut={cm:56,volume:.64,curl:.72,layers:.32}
// Two tiers of major locks, then independently simulated guides within each lock.
// The part line follows the sagittal arc. Side sections fall either side of the clavicle.
export function groom(count:number,cut:Cut){
 const rest=new Float32Array(count*N*4),attrs=new Float32Array(count*4)
 const {cm,volume,curl,layers,tie=0,part:parting=0}=cut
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
  const tendril=index===17&&!tie
  const amp=(2.1+curl*33-10*ease(.75,1,curl))*(1+R()*.26+D()*.10)*(tendril?.55:1)
  const len=cm*10
  const fall=max(218,len*(1-.115*sin(angle)**2-.032*Number(fore)-.124*Number(tendril)-layers*(.08+band*.10+.08*R())+.056*R()+D()*.031))
  const bow=R()*9, drift=R()*16+D()*3,phase=R()*1.6
  const fly=small()<.055
  const frizz=(fly?8:1.55)*(1+D()*.47)
  const tx=sin(phi),tz=cos(phi)
  const azimuth=side*(phi+R()*.08)
  const fuzz=small(),loose=!tie&&fuzz<.065
  const sidePart=(parting*29-4.1)+1.4*sin(8*(sag+part))+.8*D()
  const b=2*PI*((group+.5)/72+.0075*D()),ring=5+9*small()
  const knot=tie===1?184:82, back=tie===1?103:127
  const tilt=tie===1?.60:-.32
  const tailPhase=main()*PI*2
  const crown=cos(b)
  const edge=min(3.045,1.84+(.81+tilt)*crown-.43*exp(-((crown+.08)**2)/.085))+.035*D()+.018*sin(13*b)
  attrs.set([azimuth,.94+R()*.124+D()*.074+(fly?.09:0),ph,(fore&&!tie?-1:1)*(fly?1.32:1)],i*4)
  for(let j=0;j<N;j++){
   const h=sat(j/15), u=sat((j-15)/(N-16)),t=h*PI*.5
   const k=i*N*4+j*4
   let x:number,y:number,z:number
   if(tie){
    // Comb along the head meridians. The last scalp ring sits inside the band.
    const A=cos(b),B=sin(b)
    if(j<=14){
     const u=j/14,theta=mix(edge,.17+.05*D(),u),sn=sin(theta),cs=cos(theta)
     const lift=(2.3+volume*8+5*band+4*sin(PI*u)+.9*D())*(.22+.78*ease(0,.28,u))
     x=(82+lift)*B*sn
     y=110+(110+lift)*(-A*sn*cos(tilt)+cs*sin(tilt))
     z=4+(93+lift)*(A*sn*sin(tilt)+cs*cos(tilt))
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
    // Interpolate on an ellipsoidal scalp from a narrow, slightly irregular part.
    const S=sin(t),C=cos(t),alpha=sag+part
    let px=S*tx,py=-C*(1-(1-cos(alpha))*C*C),pz=S*tz-C*C*sin(alpha)
    const d=1/hypot(px,py,pz)
    const lift=(r-81)*(.14+.86*ease(-.12,.8,h))+3.3*sin(PI*h)
    x=side*px*d*(81+lift)+C*C*sidePart+side*C*(1.15+abs(part)*7)
    if(loose)x+=side*sin(PI*h)*3.1
    y=112+py*d*(105+.74*lift)-sin(t*2)*4
    z=4+pz*d*(90+lift)
    // Break up the front edge and lay short, soft strands along the temples.
    if(index>=15){
     const edgeSoft=sin(PI*h)*ease(1.9,2.52,phi)
     y+=edgeSoft*(5.4*sin(ph*2.7)+part*26+(loose?6:0))
     z+=edgeSoft*(4+4.4*cos(ph*3.1))
    }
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
   if(!tie&&loose&&j>15){
    x+=side*(sin(PI*u)*4+sin(u*18+ph)*4*ease(0,.12,u))
    z+=sin(PI*u*2)*4
    y-=u*u*(index>=15?.24:.12)*(fall-112)
   }
   rest[k]=x;rest[k+1]=y;rest[k+2]=z
   rest[k+3]=j?max(.01,hypot(x-rest[k-4],y-rest[k-3],z-rest[k-2])):0
  }
 }
 return {rest,attrs,count,tie,wet:new Float32Array(count*N),pins:new Float32Array(count*4),shell:null as Float32Array|null}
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
