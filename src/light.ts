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
  for(let k=0;k<p.length;k+=4)grid[cell(p[k],p[k+1],p[k+2])]+=factor
  const [a,b,c]=unit(V[0]+L[0],V[1]+L[1],V[2]+L[2])
  const [A,B,C]=unit(V[0]*.37-L[0],V[1]*.37-.26,V[2]*.37-L[2])
  for(let k=0;k<p.length;k+=4){
   const j=(k>>2)%N,x=p[k],y=p[k+1],z=p[k+2],r=k*2
   const l=j?k-4:k,h=j===N-1?k:k+4
   let dx=p[h]-p[l],dy=p[h+1]-p[l+1],dz=p[h+2]-p[l+2]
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
   const eye=dx*V[0]+dy*V[1]+dz*V[2]
   const n=(x*L[0]+z*L[2]-max(108-y,0)*L[1])/148
   const root=.71+.29*ease(0,10,j),rim=ease(.63,1.0,abs(x*V[2]-z*V[0])/146)
   const lit=key*(.76+.24*sat(n+.26))
   const glow=exp(-10*(f+.18)**2)
   D[r]=x;D[r+1]=y;D[r+2]=z;D[r+3]=j/(N-1)
   D[r+4]=dx;D[r+5]=dy
   D[r+6]=root*(.29+.63*lit+.23*glow*lit+.11*rim+.12*exp(-r2*r2*9))
   D[r+7]=root*((.31*exp(-42*(f-.075)**2)+.07*glow)*lit+(.029+.11*rim)*exp(-17*(r2+.1)**2)+.028*rim*rim)
  }
  return D
 }
}
