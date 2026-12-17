struct Params {
 right:vec4f, down:vec4f, view:vec4f, sun:vec4f, dye:vec4f, info:vec4f,
 mouse:vec4f, act:vec4f, sim:vec4f, screen:vec4f, salon:vec4f
}
struct Cell { x:atomic<i32>, y:atomic<i32>, z:atomic<i32>, mass:atomic<i32> }
struct Node { p:vec4f, light:vec4f }
@group(0) @binding(0) var<uniform> e:Params;
@group(0) @binding(1) var<storage,read> nodes:array<Node>;
@group(0) @binding(2) var<storage,read> attrs:array<vec4f>;
@group(0) @binding(3) var<storage,read> cells:array<vec4i>;
struct Film { @builtin(position) clip:vec4f, @location(0) col:vec4f }
fn project(q:vec3f)->vec4f{
 let x=q-vec3f(0.,e.view.w,0.);
 return vec4f(dot(x,e.right.xyz)*e.right.w,-dot(x,e.down.xyz)*e.down.w,.5-dot(x,e.view.xyz)/2200.,1.);
}
@vertex fn bg(@builtin(vertex_index) idx:u32)->Film{
 let corners=array<vec2f,3>(vec2f(-1.,-1.),vec2f(3.,-1.),vec2f(-1.,3.));
 let q=corners[idx];return Film(vec4f(q,.9999,1.),vec4f(q,0.,1.));
}
@fragment fn paint(i:Film)->@location(0) vec4f{
 let q=i.col.xy*vec2f(e.screen.x,1.);
 let r=(q+vec2f(.11,-.28))*vec2f(.88,.97);
 let a=exp(-dot(r,r)*1.44);
 let w=e.screen.z;
 let key=mix(vec3f(.306,.265,.236),vec3f(.325,.364,.417),step(.5,w));
 let dark=mix(vec3f(.105,.096,.102),vec3f(.075,.084,.12),step(.5,w));
 let base=mix(dark+key*a,vec3f(.23,.18,.19)+vec3f(.43,.32,.26)*a,step(1.5,w));
 let grain=fract(52.982*fract(dot(i.clip.xy,vec2f(.06711,.005837))));
 return vec4f(base+vec3f((grain-.5)/192.),1.);
}
fn cellPos(q:vec3f)->vec3f {
 return clamp(q/16.+vec3f(24,4,24),vec3f(1.),vec3f(46.999,62.999,46.999));
}
fn index3(q:vec3f)->u32 {
 let xyz=vec3u(cellPos(q)); return xyz.x+48u*(xyz.y+64u*xyz.z);
}
fn mass(i:u32)->f32{return f32(cells[i].w);}
fn density(q:vec3f)->f32{
 let centre=q-vec3f(8.);let i=index3(centre);let f=fract(cellPos(centre));
 let lo=mix(mix(mass(i),mass(i+1u),f.x),mix(mass(i+48u),mass(i+49u),f.x),f.y);
 let top=i+3072u;
 let hi=mix(mass(top),mass(top+1u),f.x);
 let side=mix(mass(top+48u),mass(top+49u),f.x);
 return mix(lo,mix(hi,side,f.y),f.z);
}
fn shadow(q:vec3f)->f32{
 var tau=0.;
 for(var n=1u;n<=8u;n++){tau+=density(q+e.sun.xyz*(15.*f32(n)));}
 return exp(-tau*19./e.info.x);
}
@group(1) @binding(0) var atlas:texture_2d<f32>;
@group(1) @binding(1) var atlasSampler:sampler;
@group(1) @binding(2) var<storage,read> skirt:array<vec4f>;
// Skirt particle offsets on a 32 x 10 ring grid, sampled bilinearly.
fn skirtAt(g:vec2f)->vec3f{
 let c0=floor(g.x);let r0=min(floor(g.y),8.);let fc=g.x-c0;let fr=clamp(g.y-r0,0.,1.);
 let a=u32((i32(c0)%32+32)%32);let b=(a+1u)%32u;let j=u32(r0);
 let top=mix(skirt[j*32u+a].xyz,skirt[j*32u+b].xyz,fc);
 let bottom=mix(skirt[(j+1u)*32u+a].xyz,skirt[(j+1u)*32u+b].xyz,fc);
 return mix(top,bottom,fr);
}
fn gaze(d:vec3f)->vec3f{
 let cy=cos(e.screen.y);let sy=sin(e.screen.y);let cp=cos(e.screen.w);let sp=sin(e.screen.w);
 let r=vec3f(d.x*cy+d.z*sy,d.y,d.z*cy-d.x*sy);
 return vec3f(r.x,r.y*cp-r.z*sp,r.y*sp+r.z*cp);
}
struct Body { @builtin(position) clip:vec4f, @location(0) col:vec3f, @location(1) uv:vec2f,
 @location(2) light:vec2f, @location(3) @interpolate(flat) mat:f32, @location(4) roots:f32 }
@vertex fn skin(@location(0) rest:vec3f,@location(1) bind:vec3f,@location(2) color:vec4f,@location(3) uv:vec2f,@location(4) anim:vec4f)->Body{
 // Blink morph, eye rotation, skirt and breathing, then the head turn.
 var pos=rest;var nor=bind;
 if(anim.w>.5&&anim.w<1.5){pos+=anim.xyz*e.info.z;}
 else if(anim.w>1.5&&anim.w<2.5){pos=anim.xyz+gaze(pos-anim.xyz);nor=gaze(nor);}
 else if(anim.w>2.5){pos+=skirtAt(anim.xy);}
 let swell=1.4*smoothstep(250.,320.,pos.y)*(1.-smoothstep(470.,610.,pos.y))*e.sim.w;
 let rise=1.2*smoothstep(236.,300.,pos.y)*(1.-smoothstep(560.,690.,pos.y))*e.sim.w;
 if(color.w<5.5){pos+=nor*swell-vec3f(0.,rise,0.);}
 let t=1.-smoothstep(205.,255.,pos.y);
 let bs=sin(t*e.info.w);let bc=cos(t*e.info.w);let st=sin(t*e.salon.x);let ct=cos(t*e.salon.x);
 let x=mat3x3f(vec3f(bc,0.,-bs),vec3f(0.,1.,0.),vec3f(bs,0.,bc))*
  mat3x3f(vec3f(1.,0.,0.),vec3f(0.,ct,st),vec3f(0.,-st,ct));
 let pivot=vec3f(0.,146.,0.);
 let q=pivot+x*(pos-pivot);
 let n=x*nor;
 let l=e.sun.xyz;let v=e.view.xyz;
 let lam=dot(n,l);
 let nh=dot(n,normalize(l+v));let nv=abs(dot(n,v));
 let rim=pow(clamp(1.-nv,0.,1.),3.);
 var d=.456+.61*max(0.,(lam+.31)/1.31)-.08*n.y;
 var spec=pow(max(0.,nh),36.)*.125;
 if(color.w<.5){
  d*=.98-.2*smoothstep(214.,236.,q.y)*(1.-.75*smoothstep(250.,320.,q.y));spec=.04*pow(max(0.,nh),24.)+.06*rim;
 }else if(color.w<1.5){d=.57;spec=.007;}
 else if(color.w<2.5){d=.45+.58*lam+.82*rim;spec=pow(abs(nh),12.);}
 else if(color.w>3.5&&color.w<4.5){spec=pow(max(0.,nh),94.)*.77+.047*rim;}
 else if(color.w>5.5){d=.51+.6*max(0.,lam)+.49*rim;spec=.84*pow(abs(nh),22.);}
 else {d=.59+.57*max(0.,lam)-.47*n.y;spec=.10*rim+.10*pow(max(0.,nh),10.);}
 let k=(.66+.34*shadow(q))*e.sun.w;
 let roots=select(0.,anim.x,anim.w<.5 && color.w<.5 && e.salon.z>.5);
 return Body(project(q),color.rgb,uv,vec2f(d,spec)*k,color.w,roots);
}
// Brows and lashes are cards: their alpha becomes MSAA coverage.
@fragment fn solid(i:Body)->@location(0) vec4f{
 let t=textureSample(atlas,atlasSampler,i.uv);
 var base=i.col;var alpha=1.;
 if(i.mat>.5&&i.mat<1.5){if(t.a<.04){discard;}base=t.rgb/t.a;alpha=t.a;}
 else if(i.mat<2.5||(i.mat>3.5&&i.mat<4.5)){if(t.a>.5){base=t.rgb/t.a;}}
 if(i.mat<.5){base*=vec3f(1.10,1.,.926);}else if(i.mat>3.5&&i.mat<4.5){base*=.86;}
 let shade=base*i.light.x+vec3f(i.light.y);
 return vec4f(mix(shade,e.dye.rgb*(.43+.17*i.light.x),clamp(i.roots,0.,1.)),alpha);
}
@vertex fn fibre(@builtin(vertex_index) vi:u32,@builtin(instance_index) strand:u32,
 @location(0) A:vec4f,@location(1) B:vec4f)->Film{
 let j=vi/2u;let id=strand/u32(e.dye.w);
 let k=id*64u+j;let p=nodes[k].p;let s=nodes[k].light;
 let t=f32(j)/63.;let wet=p.w;let wave=sin(B.x+t*B.y*5.7);let bend=cos(B.x+t*B.y*4.3);
 let amount=smoothstep(0.,.27,t);
 let spread=(1.-.61*wet)*(2.7+4.4*amount)*(1.-.59*smoothstep(.69,1.,t));
 let frizz=1.-.85*wet;let delta=vec3f(A.x*spread+frizz*B.z*wave*(.25+amount*.75)+frizz*B.w*6.*t*t,
   B.w*1.35-A.y*2.*(1.-smoothstep(.17,.28,t)),A.y*spread+frizz*B.z*bend*(.25+amount*.75));
 let rootWidth=mix(.28,1.,smoothstep(0.,.079,t));
 let volume=select(rootWidth,.57+.5*smoothstep(0.,.048,t),e.salon.z>.5);
 var clip=project(p.xyz+delta*volume);
 let edge=f32(vi%2u)*2.-1.;
 let fade=1.-smoothstep(A.w-.069,A.w,t);
 let taper=select(1.,.32+.68*smoothstep(0.,.031,t),e.salon.z>.5);
 let radius=max(.39,e.info.y*.19)*(.52+.48*fade)*taper;
 let normal=vec2f(s.y,s.x)*inverseSqrt(dot(s.xy,s.xy)+.0001);
 let shift=normal*vec2f(e.right.w,e.down.w)*(radius*edge/e.info.y);
 clip+=vec4f(shift,0.,0.);
 let value=A.z*attrs[id].y;
 let dye=e.dye.rgb;
 let diff=s.z*(1.+wave*.047);
 let highlight=s.w*(1.+B.w*.14);
 let col=(dye*diff*mix(vec3f(.94,.88,.86),vec3f(1.04,1.02,1.),smoothstep(0.,.7,t))+vec3f(1.031,.957,.882)*highlight)*value*e.sun.w;
 let rgb=min(col,vec3f(.76))+.237*(vec3f(1.)-exp(-max(col-vec3f(.76),vec3f(0.))/.237));
 return Film(clip,vec4f(rgb,fade*select(.96,.50,B.z>2.)));
}
@fragment fn strandColor(i:Film)->@location(0) vec4f{return i.col;}
