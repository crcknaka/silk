struct Params {
 right:vec4f, down:vec4f, view:vec4f, sun:vec4f, dye:vec4f, info:vec4f,
 mouse:vec4f, act:vec4f, sim:vec4f, screen:vec4f
}
struct Cell { x:atomic<i32>, y:atomic<i32>, z:atomic<i32>, mass:atomic<i32> }
struct Node { p:vec4f, light:vec4f }
@group(0) @binding(0) var<uniform> e:Params;
@group(0) @binding(1) var<storage,read> rest:array<vec4f>;
@group(0) @binding(2) var<storage,read> attrs:array<vec4f>;
@group(0) @binding(3) var<storage,read_write> p:array<vec4f>;
@group(0) @binding(4) var<storage,read_write> old:array<vec4f>;
@group(0) @binding(5) var<storage,read_write> grid:array<Cell>;
@group(0) @binding(6) var<storage,read_write> hits:array<vec4f>;
@group(0) @binding(7) var<storage,read_write> nearHit:atomic<i32>;
@group(0) @binding(8) var<storage,read_write> nodes:array<Node>;

fn cellPos(q:vec3f)->vec3f {
 return clamp(q/16.+vec3f(24,4,24),vec3f(1.),vec3f(46.999,62.999,46.999));
}
fn index3(q:vec3f)->u32 {
 let xyz=vec3u(cellPos(q)); return xyz.x+48u*(xyz.y+64u*xyz.z);
}
fn mass(i:u32)->f32{return f32(atomicLoad(&grid[i].mass));}
fn density(q:vec3f)->f32{
 let centre=q-vec3f(8.);let i=index3(centre);let f=fract(cellPos(centre));
 let lo=mix(mix(mass(i),mass(i+1u),f.x),mix(mass(i+48u),mass(i+49u),f.x),f.y);
 let top=i+3072u;
 let hi=mix(mass(top),mass(top+1u),f.x);
 let side=mix(mass(top+48u),mass(top+49u),f.x);
 return mix(lo,mix(hi,side,f.y),f.z);
}
fn viewPoint(q:vec3f)->vec2f{return vec2f(dot(q,e.right.xyz),dot(q,e.down.xyz));}
fn toWorld(q:vec2f)->vec3f{return q.x*e.right.xyz+q.y*e.down.xyz;}
@compute @workgroup_size(64)
fn gather(@builtin(global_invocation_id) id:vec3u) {
 let k=id.x;
 if(k>=u32(e.info.x)*64u){return;}
 let x=p[k].xyz;
 let i=index3(x);
 let vel=vec3i(round((x-old[k].xyz)*128.));
 atomicAdd(&grid[i].x,vel.x);atomicAdd(&grid[i].y,vel.y);atomicAdd(&grid[i].z,vel.z);
 atomicAdd(&grid[i].mass,1);
}
@compute @workgroup_size(32)
fn selectHair(@builtin(global_invocation_id) id:vec3u){
 let a=id.x;
 if(a>=u32(e.info.x)){return;}
 var best=e.act.x*e.act.x;var hit=vec4f(0.);
 for(var j=5u;j<64u;j++){
  let x=p[64u*a+j].xyz;let r=viewPoint(x)-e.mouse.xy;
  let d=dot(r,r);
  if(d<best){best=d;hit=vec4f(f32(j),r,dot(x,e.view.xyz));}
 }
 hits[a]=hit;
 if(hit.x>0.){atomicMax(&nearHit,i32(1000.+hit.w));}
}
fn rotateHead(q:vec3f)->vec3f{
 let a=cos(e.info.w);let b=sin(e.info.w);
 return vec3f(q.x*a+q.z*b,q.y,q.z*a-q.x*b);
}
@compute @workgroup_size(64)
fn integrate(@builtin(global_invocation_id) id:vec3u){
 let k=id.x;let a=k/64u;let j=k%64u;
 if(a>=u32(e.info.x)){return;}
 let t=(f32(j)-15.)/48.;let angle=e.info.w;
 let anchor=1.-smoothstep(10.,30.,f32(j));
 let targetP=mix(rest[k].xyz,rotateHead(rest[k].xyz),anchor);
 if(j<=15u){
  let root=rotateHead(rest[k].xyz);
  if(j<4u){p[k]=vec4f(root,1.);old[k]=p[k];return;}
  let q=p[k].xyz;
  let r=select(e.act.x*1.65,140.,e.act.y==2.);
  let delta=viewPoint(q)-e.mouse.xy;
  let t1=clamp(1.-dot(delta,delta)/(r*r),0.,1.);
  var force=e.mouse.zw*t1*t1*select(.18,.62,e.act.y==2.);
  let hit=hits[a];
  if(e.act.y==0. && e.act.z>.5 && hit.x>0. && hit.x<16. && hit.w+1050.>=f32(atomicLoad(&nearHit))){
   let pull=.23+.77*(1.-smoothstep(0.,e.act.x,length(hit.yz)));
   force+=clamp(hit.yz-delta,vec2f(-29.),vec2f(29.))*pull*(1.-smoothstep(0.,7.,abs(hit.x-f32(j))))*.16;
  }
  let drift=.7*(q-root)+.66*(q-old[k].xyz)+toWorld(force);
  let mag=min(1.,f32(j-3u)*.95*inverseSqrt(dot(drift,drift)+.00001));
  old[k]=p[k];p[k]=vec4f(root+mag*drift,1.);return;
 }
 let q=p[k].xyz;let h=index3(q);let m=max(1.,mass(h));
 let vel=vec3f(f32(atomicLoad(&grid[h].x)),f32(atomicLoad(&grid[h].y)),f32(atomicLoad(&grid[h].z)))/(128.*m);
 let time=e.sim.x;let elastic=e.sim.y;let wind=e.sim.z;
 let stiff=.00055+.0027*elastic+.065*anchor*anchor+.0025*(1.-t)*(1.-t);
 let phase=attrs[a].z;
 let burst=wind*(.79+.18*sin(time*2.7)+.16*sin(time*4.06))*(.92+.19*sin(phase*1.7+time*2.2));
 let flow=(burst+.16*wind*sin(time*4.5-q.y*.022+phase))*smoothstep(121.,406.,q.y);
 let friction=select(.0,.064,m>1.);
 var v=(q-old[k].xyz)*(.974-.014*elastic-friction)+vel*friction+(targetP-q)*stiff;
 v+=vec3f(flow*.86+.004*sin(phase+time*2.1),.072-.22*abs(flow),flow*.14);
 let pressure=vec3f(mass(h-1u)-mass(h+1u),0.,mass(h-3072u)-mass(h+3072u));
 v+=clamp(pressure*(9.36/e.info.x),vec3f(-.029),vec3f(.029));
 let r=viewPoint(q)-e.mouse.xy;
 let air=e.act.z>.5 && e.act.y==2.;
 let comb=e.act.z>.5 && e.act.y==1.;
 let radius=select(select(e.act.x,e.act.x*1.7,comb),181.,air);
 let d=dot(r,r);
 if(d<radius*radius){
  let x=1.-d/(radius*radius);
  var impulse=e.mouse.zw*select(.12,.39,comb);
  if(comb){impulse+=vec2f(clamp(r.x*.025,-.55,.55),.12);}
  if(air){impulse=e.mouse.zw*1.65+r*1.5*inverseSqrt(d+100.)-vec2f(0.,.52);}
  v+=toWorld(impulse)*(x*x);
 }
 old[k]=p[k];p[k]=vec4f(q+v*min(1.,12.*inverseSqrt(dot(v,v)+.0001)),1.);
}
fn surface(q:vec3f,face:f32)->vec3f {
 var s=q;
 if(s.y<234.){
  let centre=vec3f(0.,110.,4.);
  let c=(s-centre)/vec3f(82.,112.,90.);
  s=centre+(s-centre)*max(1.,inverseSqrt(dot(c,c)+.00001));
  if(s.y>126. && s.z<0. && abs(s.x)<21.){
   s.z=min(s.z,-110.+.07*s.x*s.x+.027*(s.y-151.)*(s.y-151.));
  }
 }
 if(s.y>195. && s.y<300.){
  let v=s.xz-vec2f(0.,26.);
  let t=max(1.,52.*inverseSqrt(dot(v,v)+.0001));
  s=vec3f(s.x*t,s.y,26.+v.y*t);
 }
 if(s.y>245. && abs(s.x)<225.){
  let w=smoothstep(249.+abs(s.x)*.25,317.+abs(s.x)*.24,s.y)*sqrt(max(0.,1.-s.x*s.x/50625.));
  let back=(108.+14.*smoothstep(290.,400.,s.y))*w;
  let front=-(38.+64.*smoothstep(300.,480.,s.y))*w;
  if(s.z>front && s.z<back){s.z=select(front,back,face>0.);}
 }
 return s;
}
@compute @workgroup_size(32)
fn constrain(@builtin(global_invocation_id) id:vec3u){
 let a=id.x;if(a>=u32(e.info.x)){return;}
 let start=a*64u;let s=e.sim.y;
 var lambda:array<f32,64>;
 let coeff=.008+.03*(1.-s);
 let hit=hits[a];
 let holding=e.act.y==0. && e.act.z>.5 && hit.x>=16. && (hit.w+1050.>=f32(atomicLoad(&nearHit)));
 let at=start+u32(hit.x);
 let pull=.23+.77*(1.-smoothstep(0.,e.act.x,length(hit.yz)));
 for(var sweep=0u;sweep<5u;sweep++){
  if(holding){
   let d=toWorld(e.mouse.xy+hit.yz)+e.view.xyz*(hit.w+26.)-p[at].xyz;
   p[at]+=vec4f(d*(pull*min(.56,5.*inverseSqrt(dot(d,d)+.01))),0.);
  }
  for(var n=16u;n<64u;n++){
   let j=select(n,79u-n,(sweep&1u)!=0u);
   let k=start+j;
   if((sweep&1u)==0u && j<63u){
    let delta=(p[k-1u].xyz+p[k+1u].xyz-2.*p[k].xyz-(rest[k-1u].xyz+rest[k+1u].xyz-2.*rest[k].xyz))*(.085+.123*s);
    p[k]+=vec4f(delta,0.);
    if(j>16u){p[k-1u]-=vec4f(.5*delta,0.);}
    p[k+1u]-=vec4f(.5*delta,0.);
   }
   let delta=p[k].xyz-p[k-1u].xyz;
   let r=sqrt(dot(delta,delta)+.0001);
   let dl=(r-rest[k].w-coeff*lambda[j])/(select(2.,1.,j==16u)+coeff);
   lambda[j]+=dl;
   let shift=vec4f(delta*(dl/r),0.);
   p[k]-=shift;
   if(j>16u){p[k-1u]+=shift;}
   if(sweep==2u || sweep==4u){p[k]=vec4f(surface(p[k].xyz,attrs[a].w),1.);}
  }
 }
 for(var j=16u;j<64u;j++){
  let k=start+j;let d=p[k].xyz-p[k-1u].xyz;
  let ratio=rest[k].w*1.028*inverseSqrt(dot(d,d)+.0001);
  if(ratio<1.){p[k]=vec4f(p[k-1u].xyz+d*ratio,1.);}
 }
}
// Two longitudinal lobes, tinted forward scattering and volumetric extinction.
@compute @workgroup_size(64)
fn illuminate(@builtin(global_invocation_id) id:vec3u){
 let k=id.x;if(k>=u32(e.info.x)*64u){return;}
 let j=k%64u;let q=p[k].xyz;
 let l=e.sun.xyz;let v=e.view.xyz;
 let dir=p[select(k+1u,k,j==63u)].xyz-p[select(k-1u,k,j==0u)].xyz;
 let t=dir*inverseSqrt(dot(dir,dir)+.000001);
 var tau=0.;
 for(var n=0u;n<9u;n++){tau+=density(q+l*(11.+16.*f32(n)));}
 let key=exp(-tau*20.16/e.info.x);
 let f=dot(t,normalize(v+l));let b=dot(t,normalize(.37*v-vec3f(l.x,.26,l.z)));
 let rim=smoothstep(.63,1.,abs(q.x*v.z-q.z*v.x)/146.);
 let n=dot(vec3f(q.x,-max(108.-q.y,0.),q.z),l)/148.;
 let root=.71+.29*smoothstep(0.,10.,f32(j));
 let lit=key*(.76+.24*clamp(n+.26,0.,1.));
 let glow=exp(-10.*(f+.18)*(f+.18));
 let d=root*(.29+.63*lit+.23*glow*lit+.11*rim+.12*exp(-b*b*9.));
 let spec=root*((.31*exp(-42.*(f-.075)*(f-.075))+.07*glow)*lit+(.029+.11*rim)*exp(-17.*(b+.1)*(b+.1))+.028*rim*rim);
 nodes[k].p=vec4f(q,f32(j)/63.);
 nodes[k].light=vec4f(dot(t,e.right.xyz),dot(t,e.down.xyz),d,spec);
}
