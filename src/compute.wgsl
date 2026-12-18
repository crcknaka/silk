struct Params {
 right:vec4f, down:vec4f, view:vec4f, sun:vec4f, dye:vec4f, info:vec4f,
 mouse:vec4f, act:vec4f, sim:vec4f, screen:vec4f, salon:vec4f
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

// Packed guide properties, pin data, saturation (64 scalars each), body depth atlas.
fn wetAt(k:u32)->f32{return attrs[2u*u32(e.info.x)+k/4u][k%4u];}
// Haircut and dye follow the body atlas: dye, shade, then cut per guide.
fn cutAt(a:u32)->f32{return attrs[50u*u32(e.info.x)+18721u+a].x;}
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
 nodes[k].p=p[k];let x=p[k].xyz;
 if(f32(k%64u)>cutAt(k/64u)*63.+1.){return;}
 // Nodes of a fringe and a braid sit closer together: fewer of them carry mass.
 if((attrs[k/64u].x>1.5 && k%4u!=0u) || (e.salon.z>2.5 && k%2u!=0u)){return;}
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
 for(var j=select(5u,16u,e.salon.z>.5);j<=min(63u,u32(ceil(cutAt(a)*63.)));j++){
  let x=p[64u*a+j].xyz;let r=viewPoint(x)-e.mouse.xy;
  let d=dot(r,r);
  if(d<best){best=d;hit=vec4f(f32(j),r,dot(x,e.view.xyz));}
 }
 hits[a]=hit;
 if(hit.x>0.){atomicMax(&nearHit,i32(1000.+hit.w));}
}
fn rotateHead(q:vec3f)->vec3f{
 let a=cos(e.info.w);let b=sin(e.info.w);
 let u=e.salon.x;let y=q.y-146.;let z=sin(u)*y+cos(u)*q.z;
 return vec3f(q.x*a+z*b,146.+y*cos(u)-q.z*sin(u),z*a-q.x*b);
}
fn goalAt(k:u32)->vec3f{
 let anchor=select(1.-smoothstep(15.,33.,f32(k%64u)),1.,attrs[k/64u].x>1.5);
 return mix(rest[k].xyz,rotateHead(rest[k].xyz),anchor);
}
const weave=array<i32,8>(-504,-72,-14,-2,2,14,72,504);
// Hair gives under load. Mass piled above, a tool pressing down and water all
// pack a strand; the spring of its shape weakens, the clump packs tighter and the
// strand sags, then it recovers over about two seconds. Compaction lives in the
// unused w of every node. Mirrors squash in physics.ts.
const squashWeight=1.2;const squashWater=.3;
const squashHand=1.;const squashComb=.55;const squashAir=.25;const squashDryer=.35;
const squashAttack=.18;const squashRelease=.004;
const squashSpring=.3;const squashPack=.35;const squashSag=.07;const squashSqueeze=.1;
@compute @workgroup_size(64)
fn integrate(@builtin(global_invocation_id) id:vec3u){
 let k=id.x;let a=k/64u;let j=k%64u;
 if(a>=u32(e.info.x)){return;}
 let t=(f32(j)-15.)/48.;let moist=wetAt(k);let dryer=e.act.z>.5 && e.act.y==6.;
 let fringe=attrs[a].x>1.5;let braid=e.salon.z>2.5;
 let anchor=select(1.-smoothstep(15.,33.,f32(j)),.45,fringe);let lock=1.-smoothstep(4.,23.,f32(j));
 let targetP=goalAt(k);
 // The constraint sweep reads the rotated goal, not the bind-pose curvature.
 nodes[k].light=vec4f(targetP,0.);
 if(j<select(4u,16u,e.salon.z>.5)){p[k]=vec4f(targetP,0.);old[k]=p[k];return;}
 let q=p[k].xyz;let give=p[k].w;let h=index3(q);let m=max(1.,mass(h));
 let vel=vec3f(f32(atomicLoad(&grid[h].x)),f32(atomicLoad(&grid[h].y)),f32(atomicLoad(&grid[h].z)))/(128.*m);
 let time=e.sim.x;let elastic=e.sim.y;let wind=e.sim.z;
 let compact=min(1.,attrs[a].x);let stiff=(.00055+.013*compact+.0027*elastic+.052*anchor*anchor+.46*lock*lock+.0025*(1.-t)*(1.-t))*(1.-squashSpring*give);
 let phase=select(attrs[a].z,0.,braid && !fringe);
 let burst=wind*(.79+.18*sin(time*2.7)+.16*sin(time*4.06))*(.92+.19*sin(phase*1.7+time*2.2));
 let flow=(burst+.16*wind*sin(time*4.5-q.y*.022+phase))*select(smoothstep(121.,406.,q.y),.3*t,fringe)*(1.-.46*moist);
 let friction=select(.0,.082+.09*moist,m>1.);
 var v=(q-old[k].xyz)*(.976-.053*compact-.014*elastic-.013*moist-.46*lock-friction)+vel*friction+(targetP-q)*stiff;
 v+=vec3f(flow*.86+.004*sin(phase+time*2.1),(.072+.102*moist)*(1.-.39*compact)+squashSag*give-.22*abs(flow),flow*.14);
 // Packed hair settles against the head instead of standing off it. The body
 // axis is enough of a direction; surface keeps the node out of the skin.
 v-=vec3f(q.x,0.,q.z-10.)*(squashSqueeze*give*inverseSqrt(q.x*q.x+(q.z-10.)*(q.z-10.)+.0001));
 let pressure=vec3f(mass(h-1u)-mass(h+1u),0.,mass(h-3072u)-mass(h+3072u));
 if(!braid){v+=clamp(pressure*(9.36/e.info.x),vec3f(-.029),vec3f(.029));}
 var drift=vec3f(0.);
 // Read the same frozen positions for both neighbours to avoid inter-thread hazards.
 let spacing=(6.4-3.1*moist)*(1.-squashPack*give);
 if(braid && !fringe){
  // A braid moves as one body. Every guide keeps its place among its neighbours,
  // in a frame that turns with the braid.
  let lo=64u*a+max(j,3u)-3u;let hi=64u*a+min(63u,j+3u);
  let was=normalize(goalAt(hi)-goalAt(lo));let now=nodes[hi].p.xyz-nodes[lo].p.xyz;
  let is=now*inverseSqrt(dot(now,now)+.0001);let axis=cross(was,is);let turn=1./(1.2+dot(was,is));
  for(var b=0u;b<8u;b++){
   let h0=i32(k)+weave[b]*64;
   if(h0>=0 && h0<64*i32(e.info.x)){
    let n=u32(h0);
    if(attrs[n/64u].x<=1.5){
     let o=goalAt(n)-targetP;let u=cross(axis,o);
     drift+=.118*(nodes[n].p.xyz-q-o-u-turn*cross(axis,u));
    }
   }
  }
 }else{for(var d=-4608;d<=4608;d+=9216){
  let h0=i32(k)+d;
  if(h0>=0 && h0<64*i32(e.info.x)){
   let diff=q-nodes[u32(h0)].p.xyz;let ds=dot(diff,diff);
   if(ds<spacing*spacing){v+=diff*(.072*(spacing*inverseSqrt(.04+ds)-1.));}
  }
 }}
 let r=viewPoint(q)-e.mouse.xy;
 let air=e.act.z>.5 && e.act.y==2.;
 let comb=e.act.z>.5 && e.act.y==1.;
 let along=select(0.,clamp(dot(r,e.mouse.zw),0.,187.),dryer);
 let radius=select(select(select(e.act.x,e.act.x*1.55,comb),181.,air),e.act.x*1.42+along*.36,dryer);
 let loc=r-e.mouse.zw*along;let d=dot(loc,loc);
 var press=0.;
 if(d<radius*radius && (e.act.y<=2. || dryer)){
  let x=1.-d/(radius*radius);
  var impulse=e.mouse.zw*select(.12,.29,comb);
  if(comb && length(e.mouse.zw)>.04){
   let side=normalize(vec2f(e.mouse.w,-e.mouse.z));let across=dot(r,side);
   let pitch=max(5.,e.act.x*.22);
   impulse+=side*(round(across/pitch)*pitch-across)*.145*min(1.,length(e.mouse.zw));
  }
  if(air){impulse=e.mouse.zw*1.65+r*1.5*inverseSqrt(d+100.)-vec2f(0.,.52);}
  if(dryer){impulse=(e.mouse.zw-vec2f(0.,.12))*(e.salon.y*1.38*(1.-.59*along/187.)*(1.-.38*moist));}
  let f1=x*x*(1.-lock);
  if(e.act.z>.5){press=f1*select(select(select(squashHand,squashDryer,dryer),squashComb,comb),squashAir,air);}
  v+=toWorld(impulse)*f1;
 }
 // Weight presses from the cell above and the one over it. Y goes down, so a
 // row of cells is 48 away.
 let load=clamp(squashWeight*(mass(h-48u)+mass(h-96u))/e.info.x+press+squashWater*moist,0.,1.);
 let packed=give+(load-give)*select(squashRelease,squashAttack,load>give);
 old[k]=vec4f(q+drift,0.);p[k]=vec4f(q+drift+v*min(1.,(12.-8.*compact)*inverseSqrt(dot(v,v)+.0001)),packed);
}
fn surface(q:vec3f,face:f32)->vec3f {
 var s=q;
 if(s.y<244.){
  let a=cos(e.info.w);let b=sin(e.info.w);let cT=cos(e.salon.x);let sT=sin(e.salon.x);
  let y=s.y-146.;let z=s.z*a+s.x*b;
  s=vec3f(s.x*a-s.z*b,146.+y*cT+z*sT,z*cT-y*sT);
  if(s.y<234.){
  let centre=vec3f(0.,110.,4.);
  let c=(s-centre)/vec3f(82.,112.,90.);
  s=centre+(s-centre)*max(1.,inverseSqrt(dot(c,c)+.00001));
  if(s.y>126. && s.z<0. && abs(s.x)<21.){
   s.z=min(s.z,-110.+.07*s.x*s.x+.027*(s.y-151.)*(s.y-151.));
  }
  }
  if(abs(s.x)>58. && s.y>112. && s.y<172.){
   let yz=(s.yz-vec2f(142.,20.))/vec2f(30.,20.);
   let f=dot(yz,yz);
   if(f<1.){s.x=sign(s.x)*max(abs(s.x),68.+12.*sqrt(1.-f));}
  }
  if(abs(s.x)<64. && s.y>95. && s.y<212.){
   let g=attrs[18u*u32(e.info.x)+u32(round(s.x/5.+48.))+97u*u32(round(s.y/5.))];
   if(g.z>.5 && s.z>g.x && s.z<g.y && min(g.y-s.z,s.z-g.x)<18.){
    s.z=select(g.x,g.y,g.y-s.z<s.z-g.x);
   }
  }
  s=rotateHead(s);
 }
 if(s.y>195. && s.y<300.){
  let v=s.xz-vec2f(0.,26.);
  let t=max(1.,52.*inverseSqrt(dot(v,v)+.0001));
  s=vec3f(s.x*t,s.y,26.+v.y*t);
 }
 if(abs(s.x)<239. && s.y>=212. && s.y<955.){
  let g=attrs[18u*u32(e.info.x)+u32(round(s.x/5.+48.))+97u*u32(round(s.y/5.))];
  if(g.z>.5 && s.z>g.x && s.z<g.y){
   if(s.y>245.){s.z=select(g.x,g.y,(s.z>=g.x+12.) && (s.z>g.y-12. || face>0.));}
   else if(min(g.y-s.z,s.z-g.x)<18.){s.z=select(g.x,g.y,g.y-s.z<s.z-g.x);}
  }
 }
 return s;
}
@compute @workgroup_size(32)
fn constrain(@builtin(global_invocation_id) id:vec3u){
 let a=id.x;if(a>=u32(e.info.x)){return;}
 let start=a*64u;let s=e.sim.y;let first=select(4u,16u,e.salon.z>.5);
 var lambda:array<f32,64>;
 let coeff=.008+.03*(1.-s);
 let hit=hits[a];
 let holding=e.act.y==0. && e.act.z>.5 && hit.x>=f32(first) && (hit.w+1050.>=f32(atomicLoad(&nearHit)));
 let at=start+u32(hit.x);
 let pull=(.23+.77*(1.-smoothstep(0.,e.act.x,length(hit.yz))))*smoothstep(f32(first)-1.,20.,hit.x);
 let pin=attrs[u32(e.info.x)+a];
 let goal=mix(pin.yzw,rotateHead(pin.yzw),1.-smoothstep(205.,255.,pin.z));
 for(var sweep=0u;sweep<5u;sweep++){
  if(pin.x>=16.){let key=start+u32(pin.x);p[key]=vec4f(mix(p[key].xyz,goal,.82),p[key].w);}
  if(holding){
   let d=toWorld(e.mouse.xy+hit.yz)+e.view.xyz*(hit.w+26.)-p[at].xyz;
   p[at]+=vec4f(d*(pull*min(.56,5.*inverseSqrt(dot(d,d)+.01))),0.);
  }
  for(var n=first;n<64u;n++){
   let j=select(n,63u+first-n,(sweep&1u)!=0u);
   let k=start+j;
   if((sweep&1u)==0u && j<63u){
    let delta=(p[k-1u].xyz+p[k+1u].xyz-2.*p[k].xyz-(nodes[k-1u].light.xyz+nodes[k+1u].light.xyz-2.*nodes[k].light.xyz))*(.085+.123*s);
    p[k]+=vec4f(delta,0.);
    if(j>first){p[k-1u]-=vec4f(.5*delta,0.);}
    p[k+1u]-=vec4f(.5*delta,0.);
   }
   let delta=p[k].xyz-p[k-1u].xyz;
   let r=sqrt(dot(delta,delta)+.0001);
   let dl=(r-rest[k].w-coeff*lambda[j])/(select(2.,1.,j==first)+coeff);
   lambda[j]+=dl;
   let shift=vec4f(delta*(dl/r),0.);
   p[k]-=shift;
   if(j>first){p[k-1u]+=shift;}
   if((sweep==2u || sweep==4u) && nodes[k].light.y>80.){p[k]=vec4f(surface(p[k].xyz,attrs[a].w),p[k].w);}
  }
 }
 for(var j=first;j<64u;j++){
  let k=start+j;let d=p[k].xyz-p[k-1u].xyz;
  let ratio=rest[k].w*1.028*inverseSqrt(dot(d,d)+.0001);
  if(ratio<1.){p[k]=vec4f(p[k-1u].xyz+d*ratio,p[k].w);}
 }
}
// Two longitudinal lobes, tinted forward scattering and volumetric extinction.
@compute @workgroup_size(64)
fn illuminate(@builtin(global_invocation_id) id:vec3u){
 let k=id.x;if(k>=u32(e.info.x)*64u){return;}
 let j=k%64u;
 let prev=p[select(k-1u,k,j==0u)].xyz;let next=p[select(k+1u,k,j==63u)].xyz;
 let w=select(.186,0.,j==0u || j==63u || (j==15u && e.salon.z>.5));
 let q=p[k].xyz+w*(next+prev-2.*p[k].xyz);
 let l=e.sun.xyz;let v=e.view.xyz;
 let broad=p[k+min(2u,63u-j)].xyz-p[k-min(2u,j)].xyz;
 let dir=(next-prev)*.628+.186*broad;
 let t=dir*inverseSqrt(dot(dir,dir)+.000001);
 var tau=0.;
 for(var n=0u;n<9u;n++){tau+=density(q+l*(11.+16.*f32(n)));}
 let key=exp(-tau*20.16/e.info.x);
 let f=dot(t,normalize(v+l));let b=dot(t,normalize(.37*v-vec3f(l.x,.26,l.z)));
 let rim=smoothstep(.63,1.,abs(q.x*v.z-q.z*v.x)/146.);
 let n=dot(vec3f(q.x,-max(108.-q.y,0.),q.z),l)/148.;
 let wet=wetAt(k);let root=.65+.35*smoothstep(0.,13.,f32(j));
 let lit=key*(.76+.24*clamp(n+.26,0.,1.));
 let glow=exp(-10.*(f+.18)*(f+.18));
 let d=root*(1.-.36*wet)*(.28+.62*lit+.24*glow*lit+.17*rim+.14*exp(-b*b*9.));
 let spec=root*(1.+.44*wet)*((.32*exp(-(49.+48.*wet)*(f-.075)*(f-.075))+.07*glow)*lit+(.039+.15*rim)*exp(-22.*(b+.1)*(b+.1))+.028*rim*rim);
 nodes[k].p=vec4f(q,wet);
 nodes[k].light=vec4f(dot(t,e.right.xyz),dot(t,e.down.xyz),d,spec);
}
