import {PI, sin, cos, sqrt, abs, exp, max, min, pow, mix, ease, g, unit, sat,V} from './base'
// A parametric portrait. Each row describes height, cheek width, face and occiput.
const skull=[
 [5,1,1,2],[9,27,34,32],[17,43,51,48],[29,56,68,64],[46,67,81,77],
 [66,73,88,88],[86,76,91,94],[103,77,92,96],[122,75,89,95],[140,74,89,88],
 [157,70,88,82],[173,65,87,74],[185,61,86,60],[198,53,85,42],[209,41,85,11],
 [218,24,80,-30],[222,11,71,-48],[223,1,62,-60]]
const coat=[
 [221,51,52,54],[227,52,53,56],[246,53,52,56],[257,56,55,59],[264,68,59,61],
 [273,95,65,65],[284,129,72,72],[296,166,83,79],[309,187,94,83],
 [330,200,107,87],[367,208,122,89],[420,209,127,88],[493,206,113,83],
 [557,210,107,87],[660,218,122,89],[860,221,128,95],[1100,220,130,92]]
function section(table:number[][],y:number){
 let i=0
 while(i<table.length-2&&table[i+1][0]<y)i++
 const a=table[max(i-1,0)],b=table[i],c=table[i+1],d=table[min(i+2,table.length-1)]
 const dy=c[0]-b[0],t=sat((y-b[0])/dy)
 return [1,2,3].map(k=>mix(b[k],c[k],t*t*(3-2*t))+t*(1-t)*dy*((1-t)*(c[k]-a[k])/(c[0]-a[0])-t*(d[k]-b[k])/(d[0]-b[0])))
}
const mouth=(x:number)=>182.4+1.25*g(x,4.4)-1.9*g(x-20,5)-.55*g(x-9,6)
const eye=(x:number)=>126.2-.17*(x-31)-.012*(x-31)**2
const brow=(x:number)=>105+.019*(x-38)**2+.135*(x-35)
function sculpt(x:number,y:number){
 x=abs(x)
 const a=eye(x),b=mouth(x)
 return 5.2*g(x-38,25)*g(y-143,20)+4.8*g(x-32,26)*g(y-106,6)
 -7.5*g(x-31,19)*g(y-120,13)+5.6*g(x-31,15)*g(y-a+3,6)
 -.8*g(x-32,16)*g(y-a+9,1.5)-1.4*g(x-31,13)*g(y-a,.93)
 +4.6*g(x,15)*g(y-110,13)+13*g(x,9)*g(y-139,26)+13.9*g(x,9)*g(y-154,8.5)
 +8.5*g(x-10.7,5.1)*g(y-157.8,5.5)-3.4*g(x-7.7,3.8)*g(y-161,2.1)
 -1.6*g(x,3.1)*g(y-169,6)+2.1*g(x-4,2)*g(y-170,6)
 +5*g(x,21)*g(y-179,17)+4.9*g(x-5,10)*g(y-b+3,3.7)
 +5.5*g(x,14)*g(y-b-4,4)-2.4*g(x,16)*g(y-b,1.3)-2.9*g(x,14)*g(y-194.4,4.6)
 +5*g(x,16)*g(y-207,9)-1.9*g(x-20,4)*g(y-181,4)
}
function faceDepth(x:number,y:number){
 const [r,f,k]=section(skull,y)
 const t=sat(x/r,-1,1),c=sqrt(1-t*t)
 return (k-f)/2-(f+k)*.5*pow(c,.84)-sculpt(x,y)*ease(0,.55,c)
}
type Point=[number,number,number,number,number,number,number]
export function portrait(){
 const raw:number[]=[],tri:number[]=[]
 function patch(w:number,h:number,fn:(u:number,v:number)=>Point,wrap=false,flip=1){
  const first=raw.length/10
  for(let j=0;j<=h;j++)for(let i=0;i<=w;i++){
   const [x,y,z,r,g,b,m]=fn(i/w,j/h)
   raw.push(x,y,z,0,0,0,r/255,g/255,b/255,m)
   const k=first+j*(w+1)+i
   if(i&&j)tri.push(k-w-2,k-1,k,k-w-2,k,k-w-1)
  }
  for(let j=0;j<=h;j++)for(let i=0;i<=w;i++){
   const k=first+j*(w+1)+i,u=10*(k+(i===w?(wrap?1-w:0):1)),l=10*(k+(i===0?(wrap?w-1:0):-1))
   const a=10*(k+(j===0?0:-w-1)),b=10*(k+(j===h?0:w+1))
   const dx=raw[u]-raw[l],dy=raw[u+1]-raw[l+1],dz=raw[u+2]-raw[l+2]
   const ex=raw[b]-raw[a],ey=raw[b+1]-raw[a+1],ez=raw[b+2]-raw[a+2]
   const n=unit(ey*dz-ez*dy,ez*dx-ex*dz,ex*dy-ey*dx)
   for(let c=0;c<3;c++)raw[k*10+c+3]=n[c]*flip
  }
 }
 patch(208,196,(u,v)=>{
  const t=(u-.5)*2*PI,y=5+218*v
  const [radius,f,k]=section(skull,y),x=radius*sin(t),a=abs(x),c=cos(t)
  const z=c>0?faceDepth(x,y):(k-f)*.5-c*(k+f)*.5
  const front=ease(.15,.55,c),lip=mouth(a),dy=y-lip
  const lips=ease(21,17,a)*ease(1.13,.77,abs(dy)/(dy<0?3.8+2.55*g(a-5,4):6.5))*front
  const blush=g(a-42,19)*g(y-148,16)*front,shade=front*g(a-32,22)*g(y-120,10)
  const makeup=front*(.57*g(a-8,3.7)*g(y-161,1.8)+.39*g(a,16)*g(y-lip,1.1))
  const f1=1-makeup-.19*shade
  return [x,y,z,(220-29*lips+4*blush)*f1,(166-71*lips-20*blush)*f1,(133-39*lips-8*blush)*f1,0]
 },true)
 for(const sign of [-1,1]){
  // Eyebrow arches, closed eyelids, a tapered lash fringe and lip seam.
  for(let kind=0;kind<3;kind++){
   patch(48,6,(u,v)=>{
    const a=kind===0?12+43*u:kind===1?15+36*u:20*u
    const width=kind===0?4.7*pow(sin(PI*u),.47)*(1.27-u*.86):kind===1?(1.2+1.6*u)*pow(sin(PI*u),.45):1.24*(1-u*u)
    const y=(kind===0?brow(a):kind===1?eye(a):mouth(a))+(v-.5)*width
    const z=faceDepth(a,y)-.4-(kind===1?1.8:.7)*sin(PI*v)
    return [sign*a,y,z,kind===2?78:56,kind===2?32:34,26,1]
   },false,sign)
  }
  for(let j=0;j<21;j++)patch(2,5,(u,v)=>{
   const a=18+j*1.48+v*(j*.16),y=eye(18+j*1.48)+u*.27+v*(1.55-v*2.35)
   return [sign*(a+(u-.5)*.49*(1-v)),y,faceDepth(18+j*1.48,eye(18+j*1.48))-1.4-5*v,45,29,25,1]
  },false,sign)
  patch(32,26,(u,v)=>{
   const t=2*PI*u,q=.005+(PI-.01)*v
   return [sign*(73+10*sin(t)*sin(q)),139-26*cos(q),-1-14*cos(t)*sin(q)-5*cos(q),203,142,111,0]
  },true,sign)
  // Brushed gold hoops
  patch(48,10,(u,v)=>{
   const t=PI*2*u,a=2*PI*v,r=14+1.55*cos(a)
   return [sign*(78+sin(t)*r*.49+1.25*sin(a)),172-cos(t)*r,-6+sin(t)*r*.87-.77*sin(a),232,164,88,2]
  },true,sign)
 }
 patch(88,28,(u,v)=>{
  const t=PI*2*u,y=154+120*v,r=45+9*g(v, .3)+12*ease(.62,1,v)
  return [sin(t)*r,y,6-cos(t)*r*1.07,182,124,91,0]
 },true)
 // Ribbed, fitted black knit. Folds follow the shoulders and sleeve seams.
 patch(160,120,(u,v)=>{
  const t=PI*2*u,y=221+879*pow(v,1.65),[r,f,k]=section(coat,y)
  const a=sin(t),c=cos(t),x=r*a
  const rib=(1.74*sin(23*t+.019*y)+.98*cos(39*t-y*.031))*(.18+ease(275,361,y))+.65*sin(y*.46)*ease(269,230,y)
  const seam=g(abs(x)-144-10*cos(.014*y),4)*ease(321,390,y)
  const z=(k-f)*.5-c*((k+f)*.5+rib-12*seam)
  return [x,y+ease(295,221,y)*7*c*c,z,29,29,32,3]
 },true)
 return {vertices:new Float32Array(raw),indices:new Uint32Array(tri)}
}
