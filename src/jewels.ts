import {PI,V,cos,sin,unit} from './base'
import type {Mesh} from './model'
import type {Clip} from './salon'
// Accessory geometry uses the same depth and transform as the portrait.
// Fixed-size slots allow the body vertex buffer to be updated in place.
const A=40,B=10,S=(A+1)*(B+1),slots=3+2*8
const gold:V=[.90,.62,.32],trim:V=[.26,.105,.065],pearl:V=[.98,.93,.81]
export class Jewels{
 start:number
 constructor(public mesh:Mesh){
  const n=this.start=mesh.vertices.length/10
  const count=n+slots*S
  const expand=(v:Float32Array,k:number)=>{const a=new Float32Array(count*k);a.set(v);return a}
  mesh.vertices=expand(mesh.vertices,10);mesh.uvs=expand(mesh.uvs,2);mesh.anim=expand(mesh.anim,4);mesh.talk=expand(mesh.talk,6)
  const I=new Uint32Array(mesh.indices.length+slots*A*B*6)
  I.set(mesh.indices);let k=mesh.indices.length
  for(let id=0;id<slots;id++)for(let i=0;i<A;i++)for(let j=0;j<B;j++){
   const h=n+id*S+i*(B+1)+j
   I.set([h,h+1,h+B+2,h,h+B+2,h+B+1],k);k+=6
  }
  mesh.indices=I
 }
 // Falling clips come in the portrait's own space (see localPoint), at most three.
 update(tie:number,clips:Clip[],falling:Pick<Clip,'centre'|'along'|'normal'>[]=[]){
  const M=this.mesh.vertices
  M.fill(0,this.start*10)
  function ring(id:number,c:V,U:V,V:V,normal:V,rx:number,ry:number,width:number,colour:V,start:number){
   for(let i=0;i<=A;i++)for(let j=0;j<=B;j++){
    const a=PI*2*i/A,b=PI*2*j/B,co=cos(a),si=sin(a),cc=cos(b),ss=sin(b)
    const k=10*(start+S*id+i*(B+1)+j)
    for(let d=0;d<3;d++){
     const n=cc*(co*U[d]+si*V[d])+ss*normal[d]
     M[k+d]=c[d]+rx*co*U[d]+ry*si*V[d]+width*n
     M[k+d+3]=n;M[k+d+6]=colour[d]
    }
    M[k+9]=6
   }
  }
  if(tie===1||tie===2){
   for(let n=0;n<3;n++)ring(n,[0,tie===1?184:82,(tie===1?103:127)+6*(n-1)],[1,0,0],[0,1,0],[0,0,1],19,19,n===1?5.4:2.9,n===1?trim:gold,this.start)
  }
  ;[...clips,...falling.slice(0,3)].forEach((v,i)=>{
   const a=v.along,b=v.normal,u=unit(a[0],a[1],a[2]),n=unit(b[0],b[1],b[2])
   const y=unit(n[1]*u[2]-n[2]*u[1],n[2]*u[0]-n[0]*u[2],n[0]*u[1]-n[1]*u[0])
   ring(3+2*i,v.centre,u,y,n,23,5.8,2.1,gold,this.start)
   const knot:V=[0,0,0]
   for(let c=0;c<3;c++)knot[c]=v.centre[c]+2*n[c]-12*u[c]
   ring(4+2*i,knot,u,y,n,3,3,3.15,pearl,this.start)
  })
  return M.subarray(this.start*10)
 }
}
