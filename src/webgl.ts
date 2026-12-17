import {Groom,fibers} from './groom'
import {Lighting} from './light'
import {Frame,Dynamics} from './physics'
import {N,V,min} from './base'
import {POOL,STYLE_W,Trim,packStyle} from './trim'
import type {Mesh} from './model'
import {COLS,ROWS} from './life'
const header=`#version 300 es
precision highp float;
precision highp sampler2D;
uniform vec4 u[14];
vec4 project(vec3 q){
 vec3 d=q-vec3(0.,u[2].w,0.);
 return vec4(dot(d,u[0].xyz)*u[0].w,-dot(d,u[1].xyz)*u[1].w,-dot(d,u[2].xyz)/1100.,1.);
}
`
const background=header+`
out vec4 col;
void main(){
 vec2 q=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
 gl_Position=vec4(q,.9999,1.);col=vec4(q,0.,1.);
}`
const paint=header+`
in vec4 col;out vec4 color;
float sdEll(vec3 p,vec3 r){float k0=length(p/r),k1=length(p/(r*r));return k0*(k0-1.)/max(k1,1e-4);}
float sdCap(vec3 p,vec3 a,vec3 b,float r){vec3 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);return length(pa-ba*h)-r;}
float figure(vec3 q){
 vec3 p=vec3(abs(q.x),q.y,q.z);
 float d=sdEll(q-vec3(0.,105.,10.),vec3(98.,128.,108.));
 d=min(d,sdCap(q,vec3(0.,190.,24.),vec3(0.,280.,24.),52.));
 d=min(d,sdEll(q-vec3(0.,400.,15.),vec3(190.,170.,105.)));
 d=min(d,sdEll(q-vec3(0.,640.,15.),vec3(140.,140.,90.)));
 d=min(d,sdEll(q-vec3(0.,820.,15.),vec3(178.,150.,105.)));
 d=min(d,sdCap(p,vec3(92.,900.,15.),vec3(80.,1700.,20.),68.));
 d=min(d,sdCap(p,vec3(178.,310.,20.),vec3(205.,640.,20.),45.));
 return min(d,sdCap(p,vec3(205.,640.,20.),vec3(225.,980.,20.),38.));
}
float backdrop(vec2 ndc){
 vec3 w=vec3(0.,u[2].w,0.)+u[0].xyz*(ndc.x/u[0].w)-u[1].xyz*(ndc.y/u[1].w)-u[2].xyz*380.;
 float res=1.,t=24.;
 for(int n=0;n<28;n++){
  float d=figure(w+u[3].xyz*t);res=min(res,4.*d/t);t+=clamp(d,12.,90.);
  if(res<0.||t>1500.)break;
 }
 return 1.-.36*(1.-smoothstep(0.,1.,res))*smoothstep(.05,.35,dot(u[3].xyz,u[2].xyz));
}
void main(){
 vec2 r=(col.xy*vec2(u[9].x,1.)+vec2(.11,-.28))*vec2(.88,.97);
 float a=exp(-dot(r,r)*1.44),w=u[9].z;
 vec3 key=mix(vec3(.306,.265,.236),vec3(.325,.364,.417),step(.5,w));
 vec3 base=mix(vec3(.105,.096,.102),vec3(.075,.084,.12),step(.5,w));
 base=mix(base+key*a,vec3(.23,.18,.19)+vec3(.43,.32,.26)*a,step(1.5,w));
 float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
 color=vec4(base*backdrop(col.xy)+vec3((grain-.5)/192.),1.);
}`
const portraitShader=header+`
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 tint;
layout(location=3) in vec2 coord;
layout(location=4) in vec4 anim;
layout(location=5) in vec3 parted;
layout(location=6) in vec3 pressed;
uniform sampler2D skirtTex;
out vec3 col;out vec2 uv;out vec2 light;flat out float mat;out float roots;out vec3 nrm;
vec3 skirtAt(vec2 g){
 float c0=floor(g.x),r0=min(floor(g.y),8.),fc=g.x-c0,fr=clamp(g.y-r0,0.,1.);
 int a=(int(c0)%32+32)%32,b=(a+1)%32,j=int(r0);
 vec3 top=mix(texelFetch(skirtTex,ivec2(a,j),0).xyz,texelFetch(skirtTex,ivec2(b,j),0).xyz,fc);
 vec3 bottom=mix(texelFetch(skirtTex,ivec2(a,j+1),0).xyz,texelFetch(skirtTex,ivec2(b,j+1),0).xyz,fc);
 return mix(top,bottom,fr);
}
vec3 gaze(vec3 d){
 float cy=cos(u[9].y),sy=sin(u[9].y),cp=cos(u[9].w),sp=sin(u[9].w);
 vec3 r=vec3(d.x*cy+d.z*sy,d.y,d.z*cy-d.x*sy);
 return vec3(r.x,r.y*cp-r.z*sp,r.y*sp+r.z*cp);
}
void main(){
 vec3 pos=position,nor=normal;
 pos+=parted*u[12].z+pressed*u[12].w;
 if(anim.w>.5&&anim.w<1.5)pos+=anim.xyz*u[5].z;
 else if(anim.w>1.5&&anim.w<2.5){pos=anim.xyz+gaze(pos-anim.xyz);nor=gaze(nor);}
 else if(anim.w>2.5&&anim.w<3.5)pos+=skirtAt(anim.xy);
 else if(anim.w>3.5&&anim.w<4.5)pos+=anim.xyz*u[11].x;
 else if(anim.w>4.5&&anim.w<5.5)pos+=anim.xyz*u[11].y;
 if(tint.w>2.5&&tint.w<3.5){
  float hem=u[12].x,wind=u[8].z,t=u[8].x;
  float w=max(smoothstep(hem-150.,hem,pos.y)*step(pos.y,hem+6.),.35*step(150.,abs(pos.x))*smoothstep(800.,960.,pos.y))*wind;
  pos+=nor*(w*(2.6+2.2*sin(t*5.1+pos.x*.05+pos.z*.03)))+vec3(1.2*w*(1.+sin(t*4.3+pos.x*.06)),-w*(.6+.6*sin(t*3.7+pos.x*.08)),0.);
 }
 pos.x+=u[11].z*smoothstep(380.,800.,pos.y)*(1.-smoothstep(800.,1688.,pos.y));
 float swell=1.4*smoothstep(250.,320.,pos.y)*(1.-smoothstep(470.,610.,pos.y))*u[8].w;
 float rise=1.2*smoothstep(236.,300.,pos.y)*(1.-smoothstep(560.,690.,pos.y))*u[8].w;
 if(tint.w<5.5||tint.w>6.5)pos+=nor*swell-vec3(0.,rise,0.);
 float t=1.-smoothstep(205.,255.,pos.y),a=cos(u[5].w*t),b=sin(u[5].w*t),c=cos(u[10].x*t),d0=sin(u[10].x*t);
 mat3 rx=mat3(a,0.,-b,0.,1.,0.,b,0.,a)*mat3(1.,0.,0.,0.,c,d0,0.,-d0,c);
 vec3 pivot=vec3(0.,146.,0.),q=pivot+rx*(pos-pivot),n=rx*nor;
 vec3 l=u[3].xyz,v=u[2].xyz;
 float nd=dot(n,l),nh=dot(n,normalize(l+v)),nv=abs(dot(n,v)),rim=pow(clamp(1.-nv,0.,1.),3.);
 float d=.456+.61*max(0.,(nd+.31)/1.31)-.08*n.y,spec=pow(max(0.,nh),36.)*.125;
 if(tint.w<.5){
  d=.98-.2*smoothstep(214.,236.,q.y)*(1.-.75*smoothstep(250.,320.,q.y));spec=0.;
  vec3 rel=position-vec3(sign(position.x)*u[13].x,u[13].y,u[13].z);
  spec=(1.-smoothstep(.4,2.2,abs(length(rel)-u[13].w-.3)))*smoothstep(1.5,3.5,rel.y)*step(rel.z,-1.)*(1.-smoothstep(9.,12.5,abs(rel.x)));
 }else if(tint.w<1.5){d=.57;spec=.007;}
 else if(tint.w<2.5){d=.62+.38*max(0.,nd);spec=.16*pow(max(0.,nh),40.);}
 else if(tint.w>3.5&&tint.w<4.5){spec=pow(max(0.,nh),94.)*.77+.047*rim;}
 else if(tint.w>5.5){d=.51+.6*max(0.,nd)+.49*rim;spec=.84*pow(abs(nh),22.);}
 else {d=1.;spec=0.;}
 roots=(anim.w<.5&&tint.w<.5)?anim.x*(u[10].z>.5?1.:.86):0.;
 col=tint.rgb;uv=coord;light=vec2(d,spec)*u[3].w;mat=tint.w;nrm=n;
 gl_Position=project(q);
}`
const portraitFinish=header+`
uniform sampler2D atlas;
uniform sampler2D fabricTex;
in vec3 col;in vec2 uv;in vec2 light;flat in float mat;in float roots;in vec3 nrm;out vec4 color;
uint mixBits(uint v){uint h=v^(v>>16u);h*=0x7feb352du;h^=h>>15u;h*=0x846ca68bu;return h^(h>>16u);}
float grainAt(vec2 p){
 vec2 i=floor(p),f=p-i,g=f*f*(3.-2.*f);uvec2 c=uvec2(ivec2(i)+4096);
 float a=float(mixBits(c.x*1973u+c.y*9277u)&255u),b=float(mixBits((c.x+1u)*1973u+c.y*9277u)&255u);
 float d=float(mixBits(c.x*1973u+(c.y+1u)*9277u)&255u),h=float(mixBits((c.x+1u)*1973u+(c.y+1u)*9277u)&255u);
 return mix(mix(a,b,g.x),mix(d,h,g.x),g.y)/255.-.5;
}
vec3 skinLight(vec3 base,vec3 nr,float k,float wet,float pore,vec2 slope){
 vec3 n=normalize(nr),l=u[3].xyz,v=u[2].xyz,m=normalize(n-slope.x*u[0].xyz-slope.y*u[1].xyz);
 vec3 w=vec3(.62,.40,.33),lam=vec3(mix(dot(n,l),dot(m,l),.6));
 vec3 key=pow(clamp((lam+w)/(1.+w),vec3(0.),vec3(1.)),vec3(1.35));
 vec3 sky=mix(vec3(.40,.345,.325),vec3(.53,.51,.50),.5-.5*n.y);
 float bounce=max(0.,dot(n,normalize(u[0].xyz*-sign(dot(l,u[0].xyz))+v*.9)))*.13;
 float nh=max(0.,dot(m,normalize(l+v))),nv=clamp(dot(n,v),0.,1.),rim=pow(1.-nv,4.);
 float spec=.050*pow(nh,14.)+.075*pow(nh,58.)*(1.+2.2*pore)+.07*rim+wet*(.10+.5*pow(nh,30.));
 return (base*(sky+bounce+.60*key)+vec3(1.,.95,.90)*spec)*k;
}
vec3 clothLight(vec3 base,vec3 nr,float v,vec2 slope,bool skirtCloth,float k){
 vec3 n=normalize(normalize(nr)-.9*(slope.x*u[0].xyz+slope.y*u[1].xyz)),l=u[3].xyz,w=u[2].xyz;
 float lam=dot(n,l),nh=max(0.,dot(n,normalize(l+w))),rim=pow(clamp(1.-abs(dot(n,w)),0.,1.),3.);
 float d=.59+.57*max(0.,lam)-.47*n.y;
 float sheen=(skirtCloth?.05*pow(nh,14.):.06*pow(nh,6.))*(1.+1.2*v);
 return (base*(1.+.45*v)*d+vec3(.10*rim+.10*pow(nh,10.)+sheen))*k;
}
void main(){
 vec4 t=texture(atlas,uv);vec3 base=col;float alpha=1.;
 bool skirtCloth=mat>4.5&&mat<5.5,cloth=(mat>2.5&&mat<3.5)||skirtCloth||mat>6.5;
 vec4 fab=texture(fabricTex,uv*(skirtCloth?11.:14.));
 float relief=(skirtCloth?fab.g:fab.r)-.5;
 vec2 slope=vec2(dFdx(relief),dFdy(relief));
 vec2 pq=uv*vec2(1050.,1312.),fw=fwidth(pq);
 float pore=(grainAt(pq)*.7+grainAt(pq*2.1)*.5)*(1.-smoothstep(.22,.7,max(fw.x,fw.y)));
 vec2 dp=clamp(vec2(dFdx(pore),-dFdy(pore))*.22,vec2(-.12),vec2(.12));
 if(mat>.5&&mat<1.5){if(t.a<.04)discard;base=t.rgb/t.a;alpha=t.a;}
 else if(mat<.5){if(t.a>.5)base=t.rgb;}
 else if(mat>3.5&&mat<4.5&&t.a>.5)base=t.rgb/t.a;
 if(mat>3.5&&mat<4.5){
  vec3 q=normalize(nrm);float side=clamp(dot(q,u[2].xyz),0.,1.);
  base*=(.50+.50*smoothstep(-.62,-.02,q.y))*mix(.55,1.,smoothstep(.35,.85,side))*vec3(1.,.975,.96);
 }
 float gloss=.13*clamp((1.-t.a)*4.5,0.,1.);
 vec3 shade=mat<.5?skinLight(base,nrm,light.x,light.y/max(light.x,1e-3)+gloss,pore,dp):base*light.x+vec3(light.y);
 if(cloth)shade=clothLight(base,nrm,relief,slope,skirtCloth,light.x);
 else if(mat>3.5&&mat<4.5){
  vec3 n=normalize(nrm),v=u[2].xyz,r=reflect(-v,n);
  vec3 box=normalize(v-u[1].xyz*.22-u[0].xyz*.2),win=normalize(v-u[1].xyz*.05+u[0].xyz*.3);
  shade+=vec3(.92,.94,1.)*(smoothstep(.975,.988,dot(r,box))+.3*smoothstep(.986,.994,dot(r,win)))*u[3].w;
 }
 color=vec4(mix(shade,u[4].rgb*(.43+.17*light.x),clamp(roots,0.,1.)),alpha);
}`
const hairShader=header+`
layout(location=0) in vec4 A;
layout(location=1) in vec4 B;
uniform sampler2D dataTex;uniform sampler2D styleTex;
out vec4 col;flat out uint seed;
uint mixBits(uint v){uint h=v^(v>>16u);h*=0x7feb352du;h^=h>>15u;h*=0x846ca68bu;return h^(h>>16u);}
void main(){
 int j=gl_VertexID/2,id=gl_InstanceID/int(u[4].w);
 vec4 trim=texelFetch(styleTex,ivec2(128,id),0);
 float share=(trim.r*255.*256.+trim.g*255.)/65535.;bool cut=share<.9995,fringe=trim.a>.5,tied=u[10].z>.5&&!fringe;
 float end=cut?share*(1.-(1.-A.w)*.3):1.,at=min(float(j),end*63.),part=fract(at);int k=int(at),k1=min(63,k+1);
 vec4 p=mix(texelFetch(dataTex,ivec2(2*k,id),0),texelFetch(dataTex,ivec2(2*k1,id),0),part);
 vec4 s=mix(texelFetch(dataTex,ivec2(2*k+1,id),0),texelFetch(dataTex,ivec2(2*k1+1,id),0),part);
 float t=at/63.,band=trim.b>0.?abs(t-55.5/63.):9.,woven=trim.b>0.?smoothstep(.2,.3,t):0.,wet=p.w,frizz=1.-.85*wet,wave=sin(B.x+t*B.y*5.7),bend=cos(B.x+t*B.y*4.3);
 float amount=smoothstep(.0,.27,t),spread=(1.-.61*wet*(tied?smoothstep(.2,.32,t):1.))*(2.7+4.4*amount)*(1.-.59*smoothstep(.69,1.,t))*mix(1.,.5,woven)*(.35+.65*smoothstep(.02,.07,band))*(fringe?.8:1.);
 vec3 delta=vec3(A.x*spread+frizz*B.z*wave*(.25+amount*.75)+frizz*B.w*6.*t*t,
 B.w*1.35-A.y*2.*(1.-smoothstep(.17,.28,t)),A.y*spread+frizz*B.z*bend*(.25+amount*.75));
 uint hf=mixBits(uint(gl_InstanceID)*747796405u+11u);seed=hf;float a=float(hf>>8u)*(6.2832/16777216.);
 float fly=(float(hf&4095u)/4096.<u[12].y*.07?1.:0.)*(1.-wet);
 vec3 stray=fly*vec3(cos(a),-.35*abs(sin(a*1.7)),sin(a))*(15.*t*t+3.*t);
 float volume=tied?.57+.5*smoothstep(0.,.048,t):mix(.28,1.,smoothstep(0.,.079,t));
 vec4 clip=project(p.xyz+delta*volume+stray);
 float edge=float(gl_VertexID%2)*2.-1.,fade=cut?1.-.45*smoothstep(end-.02,end,t):1.-smoothstep(A.w-.069,A.w,t);
 float birth=tied?smoothstep(0.,.02+.06*float(hf>>20u)/4096.,t):1.,taper=tied?.32+.68*smoothstep(0.,.045,t):1.;
 float radius=max(.54,u[5].y*.25)*(.55+.45*fade)*taper*(1.-.35*fly);
 vec2 normal=s.yx*inversesqrt(dot(s.xy,s.xy)+.0001);
 clip.xy+=normal*vec2(u[0].w,u[1].w)*(radius*edge/u[5].y);
 gl_Position=clip;
 float hg=float(mixBits(uint(id)*2246822519u+7u)&4095u)/4096.;
 float streak=(hg<u[11].w*.45?1.:0.)*smoothstep(.08,.5,t)+u[11].w*.3*smoothstep(.35,1.,t);
 vec3 dye=mix(u[4].rgb,min(u[4].rgb*1.9+vec3(.2,.15,.08),vec3(.95,.85,.7)),clamp(streak,0.,1.)*.8);
 vec4 paint=texelFetch(styleTex,ivec2(k,id),0);
 float sh=mix(texelFetch(styleTex,ivec2(64+k,id),0).r,texelFetch(styleTex,ivec2(64+k1,id),0).r,part)*1.275;
 dye=mix(dye,paint.rgb,paint.a*((hf&15u)==0u?.45:1.));
 if(band<.029)dye=vec3(.83,.60,.31);
 s.z*=sh;s.w*=sh*sh;
 vec3 light=(dye*s.z*(1.+wave*.047)*mix(vec3(.94,.88,.86),vec3(1.04,1.02,1.),smoothstep(0.,.7,t))+vec3(1.031,.957,.882)*s.w*(1.+B.w*.14))*A.z*u[3].w;
 col=vec4(min(light,vec3(.76))+.237*(1.-exp(-max(light-.76,vec3(0.))/.237)),birth*fade*(B.z>2.?.5:.97)*(1.-.45*fly));
}`
const finish=header+`
in vec4 col;flat in uint seed;out vec4 color;
uint mixBits(uint v){uint h=v^(v>>16u);h*=0x7feb352du;h^=h>>15u;h*=0x846ca68bu;return h^(h>>16u);}
// Stochastic transparency: every fibre drops its own random pixels, so translucent
// fibres add up to a fine grain instead of the fixed grid of alpha to coverage.
void main(){
 if(col.a<.95){
  uvec2 p=uvec2(gl_FragCoord.xy);uint h=mixBits(seed^mixBits(p.x*1973u+p.y*9277u));
  if(float(h&4095u)/4096.>=col.a)discard;
 }
 color=vec4(col.rgb,1.);
}`
export class SilkGL{
 name='WebGL 2';canvas:HTMLCanvasElement;gl:WebGL2RenderingContext;count=0;per=0
 programs:WebGLProgram[]=[];body:WebGLVertexArrayObject;hair:WebGLVertexArrayObject;buffer:WebGLBuffer;tex:WebGLTexture;skirt:WebGLTexture
 styleTex:WebGLTexture;fallStyle:WebGLTexture;fallTex:WebGLTexture;falling=0
 bodyBuffer:WebGLBuffer;bodyBytes:number
 indexCount:number;sim:Dynamics;light:Lighting
 constructor(canvas:HTMLCanvasElement){this.canvas=canvas}
 init(mesh:Mesh){
  const gl=this.gl=this.canvas.getContext('webgl2',{alpha:false,antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'})!
  if(!gl)throw Error('WebGL 2 unavailable')
  function program(vs:string,fs:string){
   const p=gl.createProgram()!
   for(const [type,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]] as const){
    const sh=gl.createShader(type)!
    gl.shaderSource(sh,src);gl.compileShader(sh)
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh)||'GLSL error')
    gl.attachShader(p,sh);gl.deleteShader(sh)
   }
   gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p)||'GLSL link')
   return p
  }
  this.programs=[program(background,paint),program(portraitShader,portraitFinish),program(hairShader,finish)]
  this.indexCount=mesh.indices.length
  this.body=gl.createVertexArray()!;gl.bindVertexArray(this.body)
  this.bodyBytes=mesh.vertices.byteLength;this.bodyBuffer=gl.createBuffer()!
  gl.bindBuffer(gl.ARRAY_BUFFER,this.bodyBuffer);gl.bufferData(gl.ARRAY_BUFFER,mesh.vertices,gl.DYNAMIC_DRAW)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,gl.STATIC_DRAW)
  for(let i=0;i<3;i++){gl.vertexAttribPointer(i,i===2?4:3,gl.FLOAT,false,40,12*i);gl.enableVertexAttribArray(i)}
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,mesh.uvs,gl.STATIC_DRAW)
  gl.vertexAttribPointer(3,2,gl.FLOAT,false,8,0);gl.enableVertexAttribArray(3)
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,mesh.anim,gl.STATIC_DRAW)
  gl.vertexAttribPointer(4,4,gl.FLOAT,false,16,0);gl.enableVertexAttribArray(4)
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,mesh.talk,gl.STATIC_DRAW)
  for(const i of [0,1]){gl.vertexAttribPointer(5+i,3,gl.FLOAT,false,24,12*i);gl.enableVertexAttribArray(5+i)}
  this.hair=gl.createVertexArray()!;gl.bindVertexArray(this.hair)
  this.buffer=gl.createBuffer()!;gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer)
  for(let i=0;i<2;i++){gl.vertexAttribPointer(i,4,gl.FLOAT,false,32,i*16);gl.vertexAttribDivisor(i,1);gl.enableVertexAttribArray(i)}
  gl.bindVertexArray(null)
  // Skin atlas on unit 1. A transparent texel selects the baked vertex colours.
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture())
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false)
  if(mesh.atlas){
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,mesh.atlas[0]);gl.generateMipmap(gl.TEXTURE_2D)
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
  }else{
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4))
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
  }
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
  // Fabric relief on unit 3, repeated over the suit.
  gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture())
  if(mesh.fabric){
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,mesh.fabric[0]);gl.generateMipmap(gl.TEXTURE_2D)
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
  }else{
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([128,128,128,255]))
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
  }
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT)
  // Skirt particle offsets on unit 2.
  gl.activeTexture(gl.TEXTURE2);this.skirt=gl.createTexture()!;gl.bindTexture(gl.TEXTURE_2D,this.skirt)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,COLS,ROWS,0,gl.RGBA,gl.FLOAT,new Float32Array(COLS*ROWS*4))
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST)
  gl.useProgram(this.programs[1]);gl.uniform1i(gl.getUniformLocation(this.programs[1],'atlas'),1)
  gl.uniform1i(gl.getUniformLocation(this.programs[1],'skirtTex'),2)
  gl.uniform1i(gl.getUniformLocation(this.programs[1],'fabricTex'),3)
  gl.activeTexture(gl.TEXTURE0)
  // Dye, shade and haircut on unit 4; falling ends have their own pair of textures.
  const nearest=()=>{gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST)}
  const texture=()=>{const t=gl.createTexture()!;gl.bindTexture(gl.TEXTURE_2D,t);nearest();return t}
  this.styleTex=texture();this.fallStyle=texture();this.fallTex=texture()
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,N*2,POOL,0,gl.RGBA,gl.FLOAT,null)
  this.tex=gl.createTexture()!;gl.bindTexture(gl.TEXTURE_2D,this.tex)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST)
 }
 jewels(v:Float32Array){
  const gl=this.gl
  gl.bindBuffer(gl.ARRAY_BUFFER,this.bodyBuffer)
  gl.bufferSubData(gl.ARRAY_BUFFER,this.bodyBytes-v.byteLength,v)
 }
 resize(){this.gl.viewport(0,0,this.canvas.width,this.canvas.height)}
 pose(skirt:Float32Array,_?:unknown){
  const gl=this.gl
  gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,this.skirt)
  gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,COLS,ROWS,gl.RGBA,gl.FLOAT,skirt)
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.tex)
 }
 load(g:Groom,per:number){
  this.sim=new Dynamics(g);this.light=new Lighting(g.count)
  this.count=g.count;this.per=per
  const gl=this.gl,data=fibers(g.count,per)
  for(let i=0;i<data.length;i+=8)data[i+2]*=g.attrs[4*Math.floor(i/(8*per))+1]
  gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,N*2,g.count,0,gl.RGBA,gl.FLOAT,null)
 }
 private bytes(target:WebGLTexture,data:Uint8Array,rows:number){
  const gl=this.gl
  gl.bindTexture(gl.TEXTURE_2D,target)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,STYLE_W,rows,0,gl.RGBA,gl.UNSIGNED_BYTE,data)
  gl.bindTexture(gl.TEXTURE_2D,this.tex)
 }
 style(g:Groom){this.bytes(this.styleTex,packStyle(g,g.count),g.count)}
 fall(trim:Trim,nodes:Float32Array|null){
  const gl=this.gl
  this.falling=nodes?min(trim.count,this.count):0
  if(!nodes||!this.falling)return
  if(trim.changed){this.bytes(this.fallStyle,packStyle({tint:trim.tint,shade:trim.shade,cut:trim.cut,attrs:trim.attrs,band:0},POOL),POOL);trim.changed=false}
  gl.bindTexture(gl.TEXTURE_2D,this.fallTex)
  gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,N*2,this.falling,gl.RGBA,gl.FLOAT,nodes)
  gl.bindTexture(gl.TEXTURE_2D,this.tex)
 }
 step(_:Float32Array,f:Frame){this.sim.step(f)}
 render(values:Float32Array,f:Frame){
  const gl=this.gl
  const data=this.light.update(this.sim.groom,this.sim.pos,Array.from(values.slice(12,15)) as V,f.view)
  for(let i=0;i<data.length;i+=8){
   const x=data[i+4],y=data[i+5],j=(i/8)%64
   const l=j?i-8:i,r=j===63?i:i+8,dx=data[r]-data[l],dy=data[r+1]-data[l+1],dz=data[r+2]-data[l+2]
   const inv=1/Math.sqrt(dx*dx+dy*dy+dz*dz+.0001)
   data[i+4]=(dx*f.right[0]+dz*f.right[2])*inv
   data[i+5]=(dx*f.down[0]+dy*f.down[1]+dz*f.down[2])*inv
  }
  gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,N*2,this.count,gl.RGBA,gl.FLOAT,data)
  const use=(index:number)=>{
   const p=this.programs[index];gl.useProgram(p)
   const len=index===0?40:56
   gl.uniform4fv(gl.getUniformLocation(p,'u[0]'),values.subarray(0,len))
  }
  gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);gl.clear(gl.DEPTH_BUFFER_BIT)
  use(0);gl.drawArrays(gl.TRIANGLES,0,3)
  gl.enable(gl.DEPTH_TEST);use(1);gl.bindVertexArray(this.body)
  if(gl.getContextAttributes()?.antialias)gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE)
  gl.drawElements(gl.TRIANGLES,this.indexCount,gl.UNSIGNED_INT,0);gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE)
  use(2);gl.bindVertexArray(this.hair);gl.uniform1i(gl.getUniformLocation(this.programs[2],'dataTex'),0)
  const strands=(data:WebGLTexture,style:WebGLTexture,n:number)=>{
   gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,style);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,data)
   gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,N*2,n*this.per)
  }
  gl.uniform1i(gl.getUniformLocation(this.programs[2],'styleTex'),4)
  strands(this.tex,this.styleTex,this.count)
  if(this.falling)strands(this.fallTex,this.fallStyle,this.falling)
  gl.bindTexture(gl.TEXTURE_2D,this.tex)
  gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);gl.bindVertexArray(null)
 }
}
