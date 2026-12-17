// Low detail reference renderer for devices that expose neither GPU API.
import {N,sat,unit,ease,V,sin,cos} from './base'
import {Lighting} from './light'
import {Groom,fibers} from './groom'
import {Frame,Dynamics} from './physics'
import {deform,Pose} from './life'
const {abs,min,max,sqrt,exp,pow}=Math
export function draw(model:any,G:Groom,S:Dynamics,viewer:Frame,options:any,lighting:Lighting,F:Float32Array){
 const {right:R,down:U,view:V}=viewer
 const {w,h,s,Y,per,L,C,bg,exposure}=options
 const H=unit(L[0]+V[0],L[1]+V[1],L[2]+V[2])
 const X=w/2,Y0=h/2
 const output=new Uint8ClampedArray(w*h*3),Z=new Float32Array(w*h).fill(-1000)
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const m=exp(-(((x/w-.42)*1.95)**2+((y/h-.36)*1.5)**2)*1.64)
  const o=(y*w+x)*3;output[o]=bg===0?27+85*m:bg===1?20+82*m:59+110*m;output[o+1]=bg===0?25+75*m:bg===1?21+93*m:46+82*m;output[o+2]=bg===0?27+69*m:bg===1?31+106*m:48+66*m
 }
 const {vertices:M,indices:I}=model,vert=new Float32Array(M.length)
 for(let k=0;k<M.length;k+=10){
  const wgt=ease(255,205,M[k+1]),a=viewer.spin*wgt,c=cos(a),b=sin(a),st=sin(viewer.tilt*wgt),ct=cos(viewer.tilt*wgt)
  const y=146+(M[k+1]-146)*ct-M[k+2]*st,z0=(M[k+1]-146)*st+M[k+2]*ct,nz0=M[k+4]*st+M[k+5]*ct
  const x=M[k]*c+z0*b,z=z0*c-M[k]*b,nx=M[k+3]*c+nz0*b,ny=M[k+4]*ct-M[k+5]*st,nz=nz0*c-M[k+3]*b,mat=M[k+9]
  const nd=nx*L[0]+ny*L[1]+nz*L[2],nh=nx*H[0]+ny*H[1]+nz*H[2],nv=nx*V[0]+ny*V[1]+nz*V[2]
  let d=.456+.61*max(0,(nd+.31)/1.31)-.08*ny,spec=pow(max(0,nh),36)*.125
  const rim=pow(1-sat(nv),3)
  if(mat===0){
   d*=.98-.2*ease(214,236,y)*(1-.75*ease(250,320,y))
   spec=.06*pow(max(0,nh),24)+.1*rim
  }else if(mat===1){d=.57;spec=.007}
  else if(mat===2){d=.45+.58*nd+.82*rim;spec=pow(abs(nh),12)}
  else if(mat===4){spec=pow(max(0,nh),94)*.77+.047*rim}
  else if(mat===6){d=.51+.6*max(0,nd)+.49*rim;spec=.84*pow(abs(nh),22)}
  else{d= .59+.57*max(0,nd)-.47*ny;spec=.10*rim+.10*pow(max(0,nh),10)}
  vert[k]=X+s*(x*R[0]+(y-Y)*R[1]+z*R[2]);vert[k+1]=Y0+s*(x*U[0]+(y-Y)*U[1]+z*U[2]);vert[k+2]=x*V[0]+(y-Y)*V[1]+z*V[2]
  const a0=k/10*4,roots=G.tie&&mat===0&&model.anim&&model.anim[a0+3]===0?model.anim[a0]:0
  for(let j=0;j<3;j++){
   const lit=255*(d*M[k+6+j]*(mat===4?(j===1?.71:.81):1)+spec)*exposure
   vert[k+3+j]=lit*(1-roots)+C[j]*(.43+.17*d*exposure)*roots
  }
 }
 for(let k=0;k<I.length;k+=3){
  let a=I[k]*10,b=I[k+1]*10,c=I[k+2]*10
  if(M[a+9]===1)continue
  let x=vert[a],y=vert[a+1],bx=vert[b],by=vert[b+1],cx=vert[c],cy=vert[c+1]
  const xa=max(0,Math.ceil(min(x,bx,cx))),xb=min(w-1,Math.floor(max(x,bx,cx))),ya=max(0,Math.ceil(min(y,by,cy))),yb=min(h-1,Math.floor(max(y,by,cy)))
  const det=(bx-x)*(cy-y)-(cx-x)*(by-y)
  if(abs(det)<.00001)continue
  for(let i=ya;i<=yb;i++)for(let j=xa;j<=xb;j++){
   const l=((j-x)*(cy-y)-(i-y)*(cx-x))/det,m=((i-y)*(bx-x)-(j-x)*(by-y))/det
   if(m<0||l<0||l+m>1)continue
   const at=i*w+j,z=vert[a+2]*(1-l-m)+vert[b+2]*l+vert[c+2]*m
   if(z<Z[at])continue
   Z[at]=z
   for(let ch=0;ch<3;ch++)output[at*3+ch]=vert[a+3+ch]*(1-l-m)+vert[b+3+ch]*l+vert[c+3+ch]*m
  }
 }
 
 const D=lighting.update(G,S.pos,L,V)
 for(let i=0;i<G.count*per;i++){
  const id=i/per|0,n=id*4,q=i*8
  const ax=F[q],az=F[q+1],lum=F[q+2]*G.attrs[n+1],tip=F[q+3],phase=F[q+4],freq=F[q+5],amp=F[q+6],skew=F[q+7]
  const cut=G.cut[id],end=cut<1?cut*(1-(1-tip)*.3):tip,fringe=G.attrs[n]>1.5,band=fringe?0:G.band,tied=G.tie&&!fringe
  let px=0,py=0,pz=0,ld=0,ls=0;
  for(let j=0;j<N;j++){
   let k=(id*N+j)*8,t=j/(N-1),m=sin(phase+t*freq*5.7),v=cos(phase+t*freq*4.3)
   const tight=band&&!fringe?(1-.5*ease(.2,.3,t))*(.35+.65*ease(.02,.07,abs(t-band))):fringe?.8:1
   const f=ease(0,.27,t),wet=D[k+3],frizz=1-.85*wet,spread=(1-.61*wet)*(2.7+4.4*f)*(1-.59*ease(.69,1,t))*tight
   const width=tied?.57+.50*ease(0,.048,t):.28+.72*ease(0,.079,t)
   const x=D[k]+width*(ax*spread+frizz*amp*m*(.25+f*.75)+frizz*skew*6*t*t)
   const y=D[k+1]-Y+width*(skew*1.35-az*2*(1-ease(.17,.28,t)))
   const z=D[k+2]+width*(az*spread+frizz*amp*v*(.25+f*.75))
   const dx=X+s*(x*R[0]+y*R[1]+z*R[2]),dy=Y0+s*(x*U[0]+y*U[1]+z*U[2]),dz=x*V[0]+y*V[1]+z*V[2]
   const sh=G.shade[id*N+j],dif=lum*D[k+6]*(1+.045*m)*sh,spec=lum*D[k+7]*sh*sh,a0=(id*N+j)*4,mark=band&&abs(t-band)<.029
   const dyed=G.tint[a0+3]/255,Cr=mark?212:C[0]+(G.tint[a0]-C[0])*dyed,Cg=mark?153:C[1]+(G.tint[a0+1]-C[1])*dyed,Cb=mark?79:C[2]+(G.tint[a0+2]-C[2])*dyed
   if(j){
    const vert=abs(dy-py)>abs(dx-px),start=vert?py:px,delta=vert?dy-py:dx-px
    const l=max(0,Math.ceil(min(start,start+delta))),r=min(vert?h:w,Math.ceil(max(start,start+delta)))
    const op=sat((end-t+.015)*29)*min(1.05,1.12*sqrt(8600/(G.count*per)))
    for(let b=l;b<r;b++){
     const a=(b-start)/delta,u=vert?px+(dx-px)*a:py+(dy-py)*a
     if(u<0||u>=(vert?w:h)-1)continue
     const z=pz+(dz-pz)*a
     let m=vert?b*w+(u|0):(u|0)*w+b
     const alpha=u-(u|0)
     for(let c=0;c<2;c++,m+=vert?1:w){
      if(z<Z[m])continue
      const aa=(c?alpha:1-alpha)*op*(tied&&j===1?.5*a:tied&&j===2?.5+.5*a:1)
      if(aa>.16)Z[m]=z
      const cd=ld+(dif-ld)*a,cs=ls+(spec-ls)*a,tint=ease(0,.7,t)
      for(let j=0;j<3;j++){
       const old=output[m*3+j],v=((j===0?Cr:j===1?Cg:Cb)*cd*(j===0?.94+.10*tint:j===1?.88+.14*tint:.86+.14*tint)+(263-19*j)*cs)*exposure
       output[m*3+j]=old+(v-old)*aa
      }
     }
    }
   }
   px=dx;py=dy;pz=dz;ld=dif;ls=spec
   if(t>end)break
  }
 }
 return output
}
export class SilkCPU{
 name='Canvas';canvas:HTMLCanvasElement;ctx:CanvasRenderingContext2D;model:any
 image:ImageData;count:number;posed:{skirt:Float32Array,pose:Pose}|null=null;per:number;sim:Dynamics;light:Lighting;fibers:Float32Array
 constructor(c:HTMLCanvasElement){this.canvas=c;this.ctx=c.getContext('2d',{alpha:false})!}
 init(mesh:any){this.model=mesh}
 resize(){this.image=this.ctx.createImageData(this.canvas.width,this.canvas.height)}
 load(g:Groom,per:number){
  this.sim=new Dynamics(g);this.light=new Lighting(g.count)
  this.count=g.count;this.per=per;this.fibers=fibers(g.count,per)
 }
 step(_:Float32Array,f:Frame){this.sim.step(f)}
 // The picture reads the haircut and dye straight from the groom; falling ends are skipped.
 style(_:Groom){}
 fall(_:unknown,__:Float32Array|null){}
 pose(skirt:Float32Array,pose:Pose){this.posed={skirt,pose}}
 render(values:Float32Array,f:Frame){
  const model=this.posed?deform(this.model,this.posed.pose,this.posed.skirt):this.model
  const rgb=draw(model,this.sim.groom,this.sim,f,{
   w:this.canvas.width,h:this.canvas.height,s:values[21],Y:values[11],per:this.per,L:values.slice(12,15),C:values.slice(16,19).map(x=>x*255),bg:values[38],exposure:values[15]
  },this.light,this.fibers)
  for(let i=0,k=0;i<rgb.length;i+=3,k+=4){
   this.image.data[k]=rgb[i];this.image.data[k+1]=rgb[i+1];this.image.data[k+2]=rgb[i+2];this.image.data[k+3]=255
  }
  this.ctx.putImageData(this.image,0,0)
 }
}
