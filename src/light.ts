import {N,V,unit,max,min,exp,sin,cos,ease,sqrt,sat,abs} from './base'
import {Groom} from './groom'
import {cell,gridSize} from './physics'
// Build an optical density volume. March toward the softbox for transmittance.
export class Lighting{
 volume=new Float32Array(gridSize);data:Float32Array
 constructor(n:number){this.data=new Float32Array(n*N*8)}
 update(g:Groom,p:Float32Array,L:V,V:V){
  const grid=this.volume,D=this.data
  grid.fill(0)
  const factor=32/g.count
  for(let k=0;k<p.length;k+=4)if((k>>2)%N<=g.cut[k>>8]*63+1&&!(g.attrs[4*(k>>8)]>1.5&&(k>>2)%4||g.tie>2&&(k>>2)%2))grid[cell(p[k],p[k+1],p[k+2])]+=factor
  const [a,b,c]=unit(V[0]+L[0],V[1]+L[1],V[2]+L[2])
  const [A,B,C]=unit(V[0]*.37-L[0],V[1]*.37-.26,V[2]*.37-L[2])
  for(let k=0;k<p.length;k+=4){
   const j=(k>>2)%N,r=k*2
   const l=j?k-4:k,h=j===N-1?k:k+4
   const weight=j===0||j===63||(j===15&&g.tie)?0:.186
   const x=p[k]+weight*(p[h]+p[l]-2*p[k])
   const y=p[k+1]+weight*(p[h+1]+p[l+1]-2*p[k+1])
   const z=p[k+2]+weight*(p[h+2]+p[l+2]-2*p[k+2])
   const lo=k-4*min(2,j),hi=k+4*min(2,63-j)
   let dx=.628*(p[h]-p[l])+.186*(p[hi]-p[lo])
   let dy=.628*(p[h+1]-p[l+1])+.186*(p[hi+1]-p[lo+1])
   let dz=.628*(p[h+2]-p[l+2])+.186*(p[hi+2]-p[lo+2])
   const inv=1/sqrt(dx*dx+dy*dy+dz*dz+.0001);dx*=inv;dy*=inv;dz*=inv
   let depth=0
   // Sample at voxel centres to avoid a stair step when a highlight moves.
   for(let d=11;d<151;d+=16){
    let u=sat((x+L[0]*d)/16+23.5,0,46.999),v=sat((y+L[1]*d)/16+3.5,0,62.999),w=sat((z+L[2]*d)/16+23.5,0,46.999)
    const h=(u|0)+48*((v|0)+64*(w|0)),j=h+3072
    u-=u|0;v-=v|0;w-=w|0
    const near=(grid[h]*(1-u)+grid[h+1]*u)*(1-v)+(grid[h+48]*(1-u)+grid[h+49]*u)*v
    const far=(grid[j]*(1-u)+grid[j+1]*u)*(1-v)+(grid[j+48]*(1-u)+grid[j+49]*u)*v
    depth+=near*(1-w)+far*w
   }
   const key=exp(-depth*.63)
   const f=dx*a+dy*b+dz*c, r2=dx*A+dy*B+dz*C
   const wet=g.wet[k/4]
   const n=(x*L[0]+z*L[2]-max(108-y,0)*L[1])/148
   const root=.65+.35*ease(0,13,j),rim=ease(.63,1.0,abs(x*V[2]-z*V[0])/146)
   const lit=key*(.76+.24*sat(n+.26))
   const glow=exp(-10*(f+.18)**2)
   D[r]=x;D[r+1]=y;D[r+2]=z;D[r+3]=wet
   D[r+4]=dx;D[r+5]=dy
   D[r+6]=root*(1-.36*wet)*(.28+.62*lit+.24*glow*lit+.17*rim+.14*exp(-r2*r2*9))
   D[r+7]=root*(1+.44*wet)*((.32*exp(-(49+48*wet)*(f-.075)**2)+.07*glow)*lit+(.039+.15*rim)*exp(-22*(r2+.1)**2)+.028*rim*rim)
  }
  return D
 }
}
