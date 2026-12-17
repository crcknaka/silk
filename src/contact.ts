import type {Mesh} from './model'
import {min,max,abs} from './base'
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
