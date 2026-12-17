struct Params {
 right:vec4f, down:vec4f, view:vec4f, sun:vec4f, dye:vec4f, info:vec4f,
 mouse:vec4f, act:vec4f, sim:vec4f, screen:vec4f, salon:vec4f,
 // face: smile, brows, hip shift in mm, highlights. more: blouse hem y, flyaways.
 face:vec4f, more:vec4f,
 // eye: centre of the left eyeball (x mirrored) and its radius.
 eye:vec4f
}
struct Cell { x:atomic<i32>, y:atomic<i32>, z:atomic<i32>, mass:atomic<i32> }
struct Node { p:vec4f, light:vec4f }
@group(0) @binding(0) var<uniform> e:Params;
@group(0) @binding(1) var<storage,read> nodes:array<Node>;
@group(0) @binding(2) var<storage,read> attrs:array<vec4f>;
@group(0) @binding(3) var<storage,read> cells:array<vec4i>;
struct Film { @builtin(position) clip:vec4f, @location(0) col:vec4f, @location(1) @interpolate(flat) seed:u32 }
fn project(q:vec3f)->vec4f{
 let x=q-vec3f(0.,e.view.w,0.);
 return vec4f(dot(x,e.right.xyz)*e.right.w,-dot(x,e.down.xyz)*e.down.w,.5-dot(x,e.view.xyz)/2200.,1.);
}
@vertex fn bg(@builtin(vertex_index) idx:u32)->Film{
 let corners=array<vec2f,3>(vec2f(-1.,-1.),vec2f(3.,-1.),vec2f(-1.,3.));
 let q=corners[idx];return Film(vec4f(q,.9999,1.),vec4f(q,0.,1.),0u);
}
// Studio backdrop 380 mm behind the figure, facing the camera. A rough body made
// of ellipsoids and capsules casts a soft shadow on it from the key light.
fn sdEll(p:vec3f,r:vec3f)->f32{let k0=length(p/r);let k1=length(p/(r*r));return k0*(k0-1.)/max(k1,1e-4);}
fn sdCap(p:vec3f,a:vec3f,b:vec3f,r:f32)->f32{let pa=p-a;let ba=b-a;let h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);return length(pa-ba*h)-r;}
fn figure(q:vec3f)->f32{
 let p=vec3f(abs(q.x),q.y,q.z);
 var d=sdEll(q-vec3f(0.,105.,10.),vec3f(98.,128.,108.));
 d=min(d,sdCap(q,vec3f(0.,190.,24.),vec3f(0.,280.,24.),52.));
 d=min(d,sdEll(q-vec3f(0.,400.,15.),vec3f(190.,170.,105.)));
 d=min(d,sdEll(q-vec3f(0.,640.,15.),vec3f(140.,140.,90.)));
 d=min(d,sdEll(q-vec3f(0.,820.,15.),vec3f(178.,150.,105.)));
 d=min(d,sdCap(p,vec3f(92.,900.,15.),vec3f(80.,1700.,20.),68.));
 d=min(d,sdCap(p,vec3f(178.,310.,20.),vec3f(205.,640.,20.),45.));
 return min(d,sdCap(p,vec3f(205.,640.,20.),vec3f(225.,980.,20.),38.));
}
fn backdrop(ndc:vec2f)->f32{
 let w=vec3f(0.,e.view.w,0.)+e.right.xyz*(ndc.x/e.right.w)-e.down.xyz*(ndc.y/e.down.w)-e.view.xyz*380.;
 var res=1.;var t=24.;
 for(var n=0;n<28;n++){
  let d=figure(w+e.sun.xyz*t);res=min(res,4.*d/t);t+=clamp(d,12.,90.);
  if(res<0.||t>1500.){break;}
 }
 return 1.-.36*(1.-smoothstep(0.,1.,res))*smoothstep(.05,.35,dot(e.sun.xyz,e.view.xyz));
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
 return vec4f(base*backdrop(i.col.xy)+vec3f((grain-.5)/192.),1.);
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
@group(1) @binding(3) var fabricTex:texture_2d<f32>;
@group(1) @binding(4) var fabricSampler:sampler;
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
 @location(2) light:vec2f, @location(3) @interpolate(flat) mat:f32, @location(4) roots:f32, @location(5) nrm:vec3f }
@vertex fn skin(@location(0) rest:vec3f,@location(1) bind:vec3f,@location(2) color:vec4f,@location(3) uv:vec2f,@location(4) anim:vec4f,
 @location(5) parted:vec3f,@location(6) pressed:vec3f)->Body{
 // Blink morph, eye rotation, skirt and breathing, then the head turn.
 var pos=rest;var nor=bind;
 pos+=parted*e.more.z+pressed*e.more.w;
 if(anim.w>.5&&anim.w<1.5){pos+=anim.xyz*e.info.z;}
 else if(anim.w>1.5&&anim.w<2.5){pos=anim.xyz+gaze(pos-anim.xyz);nor=gaze(nor);}
 else if(anim.w>2.5&&anim.w<3.5){pos+=skirtAt(anim.xy);}
 else if(anim.w>3.5&&anim.w<4.5){pos+=anim.xyz*e.face.x;}
 else if(anim.w>4.5&&anim.w<5.5){pos+=anim.xyz*e.face.y;}
 // Blouse hem and cuffs flutter in the wind.
 if(color.w>2.5&&color.w<3.5){
  let hem=e.more.x;let wind=e.sim.z;let t=e.sim.x;
  let w=max(smoothstep(hem-150.,hem,pos.y)*step(pos.y,hem+6.),.35*step(150.,abs(pos.x))*smoothstep(800.,960.,pos.y))*wind;
  // Mostly outward along the normal, so the skirt band underneath never shows through.
  pos+=nor*(w*(2.6+2.2*sin(t*5.1+pos.x*.05+pos.z*.03)))+vec3f(1.2*w*(1.+sin(t*4.3+pos.x*.06)),-w*(.6+.6*sin(t*3.7+pos.x*.08)),0.);
 }
 // Weight shift: the hips move sideways, the feet and the head stay.
 pos.x+=e.face.z*smoothstep(380.,800.,pos.y)*(1.-smoothstep(800.,1688.,pos.y));
 let swell=1.4*smoothstep(250.,320.,pos.y)*(1.-smoothstep(470.,610.,pos.y))*e.sim.w;
 let rise=1.2*smoothstep(236.,300.,pos.y)*(1.-smoothstep(560.,690.,pos.y))*e.sim.w;
 if(color.w<5.5||color.w>6.5){pos+=nor*swell-vec3f(0.,rise,0.);}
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
  // Skin is lit per pixel in solid(); only the neck occlusion is kept here.
  d=.98-.2*smoothstep(214.,236.,q.y)*(1.-.75*smoothstep(250.,320.,q.y));spec=0.;
  // Wet rim of the lower lid, where the skin meets the front of the eyeball.
  let rel=rest-vec3f(sign(rest.x)*e.eye.x,e.eye.y,e.eye.z);
  spec=(1.-smoothstep(.4,2.2,abs(length(rel)-e.eye.w-.3)))*smoothstep(1.5,3.5,rel.y)*step(rel.z,-1.)*(1.-smoothstep(9.,12.5,abs(rel.x)));
 }else if(color.w<1.5){d=.57;spec=.007;}
 // Teeth: soft light inside the mouth, a small wet highlight on the enamel.
 else if(color.w<2.5){d=.62+.38*max(0.,lam);spec=.16*pow(max(0.,nh),40.);}
 else if(color.w>3.5&&color.w<4.5){spec=pow(max(0.,nh),94.)*.77+.047*rim;}
 else if(color.w>5.5){d=.51+.6*max(0.,lam)+.49*rim;spec=.84*pow(abs(nh),22.);}
 else {d=1.;spec=0.;}// cloth: lit per pixel with the fabric relief
 let k=(.66+.34*shadow(q))*e.sun.w;
 // Follicles darken the scalp: fully under a tie, partly at a loose parting.
 let roots=select(0.,anim.x*select(.86,1.,e.salon.z>.5),anim.w<.5 && color.w<.5);
 return Body(project(q),color.rgb,uv,vec2f(d,spec)*k,color.w,roots,n);
}
// Skin: the light wraps further around in red than in green and blue, which is
// what scattering does. Over it lie a soft sheen, a narrow highlight and pores.
fn grainAt(p:vec2f)->f32{
 let i=floor(p);let f=p-i;let g=f*f*(3.-2.*f);let c=vec2u(vec2i(i)+4096);
 let a=f32(mixBits(c.x*1973u+c.y*9277u)&255u);let b=f32(mixBits((c.x+1u)*1973u+c.y*9277u)&255u);
 let d=f32(mixBits(c.x*1973u+(c.y+1u)*9277u)&255u);let h=f32(mixBits((c.x+1u)*1973u+(c.y+1u)*9277u)&255u);
 return mix(mix(a,b,g.x),mix(d,h,g.x),g.y)/255.-.5;
}
fn skinLight(base:vec3f,nrm:vec3f,k:f32,wet:f32,pore:f32,slope:vec2f)->vec3f{
 let n=normalize(nrm);let l=e.sun.xyz;let v=e.view.xyz;
 let m=normalize(n-slope.x*e.right.xyz-slope.y*e.down.xyz);
 let w=vec3f(.62,.40,.33);let lam=vec3f(mix(dot(n,l),dot(m,l),.6));
 let key=pow(clamp((lam+w)/(1.+w),vec3f(0.),vec3f(1.)),vec3f(1.35));
 let sky=mix(vec3f(.40,.345,.325),vec3f(.53,.51,.50),.5-.5*n.y);
 let bounce=max(0.,dot(n,normalize(e.right.xyz*-sign(dot(l,e.right.xyz))+v*.9)))*.13;
 let nh=max(0.,dot(m,normalize(l+v)));let nv=clamp(dot(n,v),0.,1.);let rim=pow(1.-nv,4.);
 let spec=.050*pow(nh,14.)+.075*pow(nh,58.)*(1.+2.2*pore)+.07*rim+wet*(.10+.5*pow(nh,30.));
 return (base*(sky+bounce+.60*key)+vec3f(1.,.95,.90)*spec)*k;
}
// Cloth: crepe on the blouse, twill on the skirt. The relief tilts the normal
// through its screen-space slope and slightly varies the fibre colour.
fn clothLight(base:vec3f,nrm:vec3f,v:f32,slope:vec2f,skirtCloth:bool,k:f32)->vec3f{
 let n=normalize(normalize(nrm)-.9*(slope.x*e.right.xyz+slope.y*e.down.xyz));
 let l=e.sun.xyz;let w=e.view.xyz;
 let lam=dot(n,l);let nh=max(0.,dot(n,normalize(l+w)));let rim=pow(clamp(1.-abs(dot(n,w)),0.,1.),3.);
 let d=.59+.57*max(0.,lam)-.47*n.y;
 let sheen=select(.06*pow(nh,6.),.05*pow(nh,14.),skirtCloth)*(1.+1.2*v);
 return (base*(1.+.45*v)*d+vec3f(.10*rim+.10*pow(nh,10.)+sheen))*k;
}
// Brows and lashes are cards: their alpha becomes MSAA coverage.
@fragment fn solid(i:Body)->@location(0) vec4f{
 let t=textureSample(atlas,atlasSampler,i.uv);
 let skirtCloth=i.mat>4.5&&i.mat<5.5;let cloth=(i.mat>2.5&&i.mat<3.5)||skirtCloth||i.mat>6.5;
 let fab=textureSample(fabricTex,fabricSampler,i.uv*select(14.,11.,skirtCloth));
 let relief=select(fab.r,fab.g,skirtCloth)-.5;
 let slope=vec2f(dpdx(relief),dpdy(relief));
 // Pores fade out before they become smaller than a pixel.
 let pq=i.uv*vec2f(1050.,1312.);let fw=fwidth(pq);
 let pore=(grainAt(pq)*.7+grainAt(pq*2.1)*.5)*(1.-smoothstep(.22,.7,max(fw.x,fw.y)));
 let dp=clamp(vec2f(dpdx(pore),dpdy(pore))*.22,vec2f(-.12),vec2f(.12));
 var base=i.col;var alpha=1.;
 if(i.mat>.5&&i.mat<1.5){if(t.a<.04){discard;}base=t.rgb/t.a;alpha=t.a;}
 else if(i.mat<.5){if(t.a>.5){base=t.rgb;}}
 else if(i.mat>3.5&&i.mat<4.5){if(t.a>.5){base=t.rgb/t.a;}}
 if(i.mat>3.5&&i.mat<4.5){
  // The upper lid shades the top of the eyeball; its edges sink into the socket.
  let q=normalize(i.nrm);let side=clamp(dot(q,e.view.xyz),0.,1.);
  base*=(.50+.50*smoothstep(-.62,-.02,q.y))*mix(.55,1.,smoothstep(.35,.85,side))*vec3f(1.,.975,.96);
 }
 // The atlas keeps the gloss of the lips in its alpha.
 let gloss=.13*clamp((1.-t.a)*4.5,0.,1.);
 var shade=base*i.light.x+vec3f(i.light.y);
 if(i.mat<.5){shade=skinLight(base,i.nrm,i.light.x,i.light.y/max(i.light.x,1e-3)+gloss,pore,vec2f(dp.x,dp.y));}
 else if(cloth){shade=clothLight(base,i.nrm,relief,slope,skirtCloth,i.light.x);}
 else if(i.mat>3.5&&i.mat<4.5){
  // Catchlights: a studio softbox and a faint window reflected in the cornea.
  let n=normalize(i.nrm);let v=e.view.xyz;let r=reflect(-v,n);
  let box=normalize(v-e.down.xyz*.22-e.right.xyz*.2);let win=normalize(v-e.down.xyz*.05+e.right.xyz*.3);
  shade+=vec3f(.92,.94,1.)*(smoothstep(.975,.988,dot(r,box))+.3*smoothstep(.986,.994,dot(r,win)))*e.sun.w;
 }
 return vec4f(mix(shade,e.dye.rgb*(.43+.17*i.light.x),clamp(i.roots,0.,1.)),alpha);
}
// Dye of a node: r, g, b and strength, 6 bits each.
fn dyeAt(k:u32)->vec4f{
 let v=u32(attrs[18u*u32(e.info.x)+18721u+k/4u][k%4u]);
 return vec4f(vec4u(v>>18u,v>>12u,v>>6u,v)&vec4u(63u))/63.;
}
fn shadeAt(k:u32)->f32{return attrs[34u*u32(e.info.x)+18721u+k/4u][k%4u];}
@vertex fn fibre(@builtin(vertex_index) vi:u32,@builtin(instance_index) strand:u32,
 @location(0) A:vec4f,@location(1) B:vec4f)->Film{
 let j=vi/2u;let id=strand/u32(e.dye.w);
 // A haircut stops the strand between two nodes, with blunter ends than growth.
 let trim=attrs[50u*u32(e.info.x)+18721u+id];let cut=trim.x<.9995;let fringe=attrs[id].x>1.5;
 let end=select(1.,trim.x*(1.-(1.-A.w)*.3),cut);
 let at=min(f32(j),end*63.);let k=id*64u+u32(at);let k1=id*64u+min(63u,u32(at)+1u);let part=fract(at);
 let p=mix(nodes[k].p,nodes[k1].p,part);let s=mix(nodes[k].light,nodes[k1].light,part);
 let t=at/63.;let wet=p.w;let wave=sin(B.x+t*B.y*5.7);let bend=cos(B.x+t*B.y*4.3);
 let amount=smoothstep(0.,.27,t);
 let tied=e.salon.z>.5 && !fringe;
 let band=select(9.,abs(t-trim.y),trim.y>0.);
 let woven=select(0.,1.,trim.y>0.)*smoothstep(.2,.3,t);
 // Over the scalp of a tied style the fibres keep their width when wet: no bald patch.
 let spread=(1.-.61*wet*select(1.,smoothstep(.2,.32,t),tied))*(2.7+4.4*amount)*(1.-.59*smoothstep(.69,1.,t))*mix(1.,.5,woven)*(.35+.65*smoothstep(.02,.07,band))*select(1.,.8,fringe);
 let frizz=1.-.85*wet;let delta=vec3f(A.x*spread+frizz*B.z*wave*(.25+amount*.75)+frizz*B.w*6.*t*t,
   B.w*1.35-A.y*2.*(1.-smoothstep(.17,.28,t)),A.y*spread+frizz*B.z*bend*(.25+amount*.75));
 // Flyaways: a few fibres leave the strand toward the tips.
 let hf=mixBits(strand*747796405u+11u);let a=f32(hf>>8u)*(6.2832/16777216.);
 let fly=select(0.,1.,f32(hf&4095u)/4096.<e.more.y*.07)*(1.-wet);
 let stray=fly*vec3f(cos(a),-.35*abs(sin(a*1.7)),sin(a))*(15.*t*t+3.*t);
 let rootWidth=mix(.28,1.,smoothstep(0.,.079,t));
 let volume=select(rootWidth,.57+.5*smoothstep(0.,.048,t),tied);
 var clip=project(p.xyz+delta*volume+stray);
 let edge=f32(vi%2u)*2.-1.;
 // Combed-back hair starts thin and at uneven heights, as a real hairline does.
 let birth=select(1.,smoothstep(0.,.02+.06*f32(hf>>20u)/4096.,t),tied);
 let fade=select(1.-smoothstep(A.w-.069,A.w,t),1.-.45*smoothstep(end-.02,end,t),cut);
 let taper=select(1.,.32+.68*smoothstep(0.,.045,t),tied);
 let radius=max(.39,e.info.y*.19)*(.52+.48*fade)*taper*(1.-.35*fly);
 let normal=vec2f(s.y,s.x)*inverseSqrt(dot(s.xy,s.xy)+.0001);
 let shift=normal*vec2f(e.right.w,e.down.w)*(radius*edge/e.info.y);
 clip+=vec4f(shift,0.,0.);
 let value=A.z*attrs[id].y;
 // Highlights: whole guides lighten, more toward the tips (balayage).
 let hg=f32(mixBits(id*2246822519u+7u)&4095u)/4096.;
 let streak=select(0.,1.,hg<e.face.w*.45)*smoothstep(.08,.5,t)+e.face.w*.3*smoothstep(.35,1.,t);
 var dye=mix(e.dye.rgb,min(e.dye.rgb*1.9+vec3f(.2,.15,.08),vec3f(.95,.85,.7)),clamp(streak,0.,1.)*.8);
 let paint=dyeAt(k);let sh=mix(shadeAt(k),shadeAt(k1),part);
 // A few fibres of a dyed strand stay natural.
 dye=mix(dye,paint.rgb,paint.a*select(1.,.45,(hf&15u)==0u));
 if(band<.029){dye=vec3f(.83,.60,.31);}
 let diff=s.z*sh*(1.+wave*.047);
 let highlight=s.w*sh*sh*(1.+B.w*.14);
 let col=(dye*diff*mix(vec3f(.94,.88,.86),vec3f(1.04,1.02,1.),smoothstep(0.,.7,t))+vec3f(1.031,.957,.882)*highlight)*value*e.sun.w;
 let rgb=min(col,vec3f(.76))+.237*(vec3f(1.)-exp(-max(col-vec3f(.76),vec3f(0.))/.237));
 return Film(clip,vec4f(rgb,birth*fade*select(.96,.50,B.z>2.)*(1.-.45*fly)),strand*2654435761u);
}
struct Strand { @location(0) col:vec4f, @builtin(sample_mask) mask:u32 }
fn mixBits(v:u32)->u32{var h=v^(v>>16u);h*=0x7feb352du;h^=h>>15u;h*=0x846ca68bu;return h^(h>>16u);}
// Stochastic coverage: every fibre picks its own samples, so overlapping
// translucent fibres add up instead of repeating one fixed screen-door pattern.
@fragment fn strandColor(i:Film)->Strand{
 let p=vec2u(i.clip.xy);
 let h=mixBits(i.seed^mixBits(p.x*1973u+p.y*9277u));
 let k=u32(floor(clamp(i.col.a,0.,1.)*4.+f32(h&1023u)/1024.));
 if(k==0u){discard;}
 let r=(h>>10u)&3u;let bits=(1u<<k)-1u;
 return Strand(vec4f(i.col.rgb,1.),((bits<<r)|(bits>>(4u-r)))&15u);
}
