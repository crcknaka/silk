import type {Mesh} from './model'
import {min,max,abs,ease,cos,sin} from './base'
// Orthographic depth envelope of the actual MPFB mesh. Each XY cell holds
// the two surfaces along Z. Model units are mm. Rows cover 0 to 960 mm.
export const COLS_X=97,ROWS_Y=193
export function bodyShell(mesh:Mesh){
 const M=mesh.vertices,I=mesh.indices,grid=new Float32Array(COLS_X*ROWS_Y*4)
 for(let t=0;t<I.length;t+=3){
  const a=10*I[t],b=10*I[t+1],c=10*I[t+2]
  if(M[a+9]===1||M[a+9]===4||M[a+9]===6)continue
  const x=M[a]/5+48,y=M[a+1]/5,bx=M[b]/5+48,by=M[b+1]/5,cx=M[c]/5+48,cy=M[c+1]/5
  const det=(by-cy)*(x-cx)+(cx-bx)*(y-cy)
  if(abs(det)<1e-6)continue
  const x0=max(0,Math.ceil(min(x,bx,cx))),x1=min(96,Math.floor(max(x,bx,cx)))
  const y0=max(0,Math.ceil(min(y,by,cy))),y1=min(192,Math.floor(max(y,by,cy)))
  for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++){
   const l=((by-cy)*(i-cx)+(cx-bx)*(j-cy))/det
   const m=((cy-y)*(i-cx)+(x-cx)*(j-cy))/det
   if(l<0||m<0||l+m>1.00001)continue
   const z=l*M[a+2]+m*M[b+2]+(1-l-m)*M[c+2],k=(j*COLS_X+i)*4
   if(!grid[k+2]){grid[k]=z-4;grid[k+1]=z+4}
   else{grid[k]=min(grid[k],z-4);grid[k+1]=max(grid[k+1],z+4)}
   grid[k+2]=1
  }
 }
 return grid
}

// Radial fit in the portrait's bind pose. Resample the actual skin triangles
// once, then interpolate in azimuth and polar angle for every new hairstyle.
export type Scalp=(x:number,y:number,z:number)=>number
export function scalpFit(mesh:Mesh):Scalp{
 const M=mesh.vertices,I=mesh.indices,W=128,H=68
 const sum=new Float32Array(W*H),weights=new Float32Array(sum.length)
 const cell=(i:number,j:number)=>((i+W)%W)+W*max(0,min(H-1,j))
 function splat(x:number,y:number,z:number){
  const u=x/75,v=(y-115)/110,w=(z-10)/95
  const r=Math.hypot(u,v,w)
  if(r<.71||r>1.17)return
  const a=(Math.atan2(u,w)/Math.PI+1)*W*.5,b=Math.acos(-v/r)*(H-1)/Math.PI
  const i=a|0,j=b|0
  for(let n=0;n<2;n++)for(let m=0;m<2;m++){
   const k=cell(i+m,j+n),l=(1-abs(a-i-m))*(1-abs(b-j-n))
   sum[k]+=l*r;weights[k]+=l
  }
 }
 for(let t=0;t<I.length;t+=3){
  const a=10*I[t],b=10*I[t+1],c=10*I[t+2]
  if(M[a+9]!==0||M[a+1]>222)continue
  const dist=(i:number,j:number)=>Math.hypot(M[i]-M[j],M[i+1]-M[j+1],M[i+2]-M[j+2])
  const h=min(18,Math.ceil(max(dist(a,b),dist(b,c),dist(c,a))/1.55))
  if(!h)continue
  for(let n=0;n<=h;n++)for(let m=0;m<=h-n;m++){
   const p=n/h,q=m/h,r=1-p-q
   splat(p*M[a]+q*M[b]+r*M[c],p*M[a+1]+q*M[b+1]+r*M[c+1],p*M[a+2]+q*M[b+2]+r*M[c+2])
  }
 }
 const samples=sum.map((s,k)=>weights[k]?s/weights[k]:1)
 // Smooth the 5 mm neighbourhood of each sample. Keep the top pole continuous.
 const temp=samples.slice()
 for(let n=0;n<4;n++){
  for(let j=0;j<H;j++)for(let i=0;i<W;i++){
   const k=cell(i,j)
   temp[k]=.4*samples[k]+.15*(samples[cell(i-1,j)]+samples[cell(i+1,j)]+samples[cell(i,j-1)]+samples[cell(i,j+1)])
  }
  samples.set(temp)
 }
 return (x,y,z)=>{
  const a=(Math.atan2(x,z)/Math.PI+1)*W*.5,b=Math.acos(max(-1,min(1,-y)))*(H-1)/Math.PI
  const i=a|0,j=b|0,v=b-j,u=a-i
  const row=(k:number)=>samples[cell(i,k)]*(1-u)+samples[cell(i+1,k)]*u
  const r=row(j)*(1-v)+row(j+1)*v
  return 1+(r-1)*min(1,b*.28)
 }
}


// Shared growth line. Beta is measured away from the forehead, in radians.
// A rounded forehead, hair over the temples, a short sideburn before the ear, and
// the line behind the ear down to the nape.
export function hairline(beta:number){
 return .945+.11*ease(.1,.75,beta)+.45*ease(.55,1.18,beta)+.13*Math.exp(-(((beta-1.3)/.13)**2))
  +.72*ease(1.84,2.2,beta)+.006*sin(13*beta)+.004*cos(29*beta)
}
export function rootShade(x:number,y:number,z:number){
 if(y>206)return 0
 const u=x/75,v=(y-115)/110,w=(z-10)/95
 const beta=Math.atan2(abs(u),-w),angle=Math.atan2(Math.hypot(u,w),-v)
 const depth=hairline(beta)-angle
 const ear=((y-142)/29)**2+((z-20)/18)**2
 return ease(-.048,.084,depth)*(abs(x)>62?ease(.93,1.22,ear):1)
}
