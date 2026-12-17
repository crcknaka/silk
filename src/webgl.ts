import {Groom,fibers} from './groom'
import {Lighting} from './light'
import {Frame,Dynamics} from './physics'
import {N,V} from './base'
import type {Mesh} from './model'
import {COLS,ROWS} from './life'
const header=`#version 300 es
precision highp float;
precision highp sampler2D;
uniform vec4 u[11];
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
void main(){
 vec2 r=(col.xy*vec2(u[9].x,1.)+vec2(.11,-.28))*vec2(.88,.97);
 float a=exp(-dot(r,r)*1.44),w=u[9].z;
 vec3 key=mix(vec3(.306,.265,.236),vec3(.325,.364,.417),step(.5,w));
 vec3 base=mix(vec3(.105,.096,.102),vec3(.075,.084,.12),step(.5,w));
 base=mix(base+key*a,vec3(.23,.18,.19)+vec3(.43,.32,.26)*a,step(1.5,w));
 float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
 color=vec4(base+vec3((grain-.5)/192.),1.);
}`
const portraitShader=header+`
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 tint;
layout(location=3) in vec2 coord;
layout(location=4) in vec4 anim;
uniform sampler2D skirtTex;
out vec3 col;out vec2 uv;out vec2 light;flat out float mat;out float roots;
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
 if(anim.w>.5&&anim.w<1.5)pos+=anim.xyz*u[5].z;
 else if(anim.w>1.5&&anim.w<2.5){pos=anim.xyz+gaze(pos-anim.xyz);nor=gaze(nor);}
 else if(anim.w>2.5)pos+=skirtAt(anim.xy);
 float swell=1.4*smoothstep(250.,320.,pos.y)*(1.-smoothstep(470.,610.,pos.y))*u[8].w;
 float rise=1.2*smoothstep(236.,300.,pos.y)*(1.-smoothstep(560.,690.,pos.y))*u[8].w;
 if(tint.w<5.5)pos+=nor*swell-vec3(0.,rise,0.);
 float t=1.-smoothstep(205.,255.,pos.y),a=cos(u[5].w*t),b=sin(u[5].w*t),c=cos(u[10].x*t),d0=sin(u[10].x*t);
 mat3 rx=mat3(a,0.,-b,0.,1.,0.,b,0.,a)*mat3(1.,0.,0.,0.,c,d0,0.,-d0,c);
 vec3 pivot=vec3(0.,146.,0.),q=pivot+rx*(pos-pivot),n=rx*nor;
 vec3 l=u[3].xyz,v=u[2].xyz;
 float nd=dot(n,l),nh=dot(n,normalize(l+v)),nv=abs(dot(n,v)),rim=pow(clamp(1.-nv,0.,1.),3.);
 float d=.456+.61*max(0.,(nd+.31)/1.31)-.08*n.y,spec=pow(max(0.,nh),36.)*.125;
 if(tint.w<.5){
  d*=.98-.2*smoothstep(214.,236.,q.y)*(1.-.75*smoothstep(250.,320.,q.y));spec=.04*pow(max(0.,nh),24.)+.06*rim;
 }else if(tint.w<1.5){d=.57;spec=.007;}
 else if(tint.w<2.5){d=.45+.58*nd+.82*rim;spec=pow(abs(nh),12.);}
 else if(tint.w>3.5&&tint.w<4.5){spec=pow(max(0.,nh),94.)*.77+.047*rim;}
 else if(tint.w>5.5){d=.51+.6*max(0.,nd)+.49*rim;spec=.84*pow(abs(nh),22.);}
 else {d=.59+.57*max(0.,nd)-.47*n.y;spec=.10*rim+.10*pow(max(0.,nh),10.);}
 roots=(anim.w<.5&&tint.w<.5&&u[10].z>.5)?anim.x:0.;
 col=tint.rgb;uv=coord;light=vec2(d,spec)*u[3].w;mat=tint.w;
 gl_Position=project(q);
}`
const portraitFinish=header+`
uniform sampler2D atlas;
in vec3 col;in vec2 uv;in vec2 light;flat in float mat;in float roots;out vec4 color;
void main(){
 vec4 t=texture(atlas,uv);vec3 base=col;float alpha=1.;
 if(mat>.5&&mat<1.5){if(t.a<.04)discard;base=t.rgb/t.a;alpha=t.a;}
 else if((mat<2.5||(mat>3.5&&mat<4.5))&&t.a>.5)base=t.rgb/t.a;
 if(mat<.5)base*=vec3(1.10,1.,.926);else if(mat>3.5&&mat<4.5)base*=.86;
 color=vec4(mix(base*light.x+vec3(light.y),u[4].rgb*(.43+.17*light.x),clamp(roots,0.,1.)),alpha);
}`
const hairShader=header+`
layout(location=0) in vec4 A;
layout(location=1) in vec4 B;
uniform sampler2D dataTex;
out vec4 col;
void main(){
 int j=gl_VertexID/2,id=gl_InstanceID/int(u[4].w);
 vec4 p=texelFetch(dataTex,ivec2(2*j,id),0),s=texelFetch(dataTex,ivec2(2*j+1,id),0);
 float t=float(j)/63.,wet=p.w,frizz=1.-.85*wet,wave=sin(B.x+t*B.y*5.7),bend=cos(B.x+t*B.y*4.3);
 float amount=smoothstep(.0,.27,t),spread=(1.-.61*wet)*(2.7+4.4*amount)*(1.-.59*smoothstep(.69,1.,t));
 vec3 delta=vec3(A.x*spread+frizz*B.z*wave*(.25+amount*.75)+frizz*B.w*6.*t*t,
 B.w*1.35-A.y*2.*(1.-smoothstep(.17,.28,t)),A.y*spread+frizz*B.z*bend*(.25+amount*.75));
 float volume=u[10].z>.5?.57+.5*smoothstep(0.,.048,t):mix(.28,1.,smoothstep(0.,.079,t));
 vec4 clip=project(p.xyz+delta*volume);
 float edge=float(gl_VertexID%2)*2.-1.,fade=1.-smoothstep(A.w-.069,A.w,t);
 float taper=u[10].z>.5?.32+.68*smoothstep(0.,.031,t):1.;
 float radius=max(.54,u[5].y*.25)*(.55+.45*fade)*taper;
 vec2 normal=s.yx*inversesqrt(dot(s.xy,s.xy)+.0001);
 clip.xy+=normal*vec2(u[0].w,u[1].w)*(radius*edge/u[5].y);
 gl_Position=clip;
 vec3 light=(u[4].rgb*s.z*(1.+wave*.047)*mix(vec3(.94,.88,.86),vec3(1.04,1.02,1.),smoothstep(0.,.7,t))+vec3(1.031,.957,.882)*s.w*(1.+B.w*.14))*A.z*u[3].w;
 col=vec4(min(light,vec3(.76))+.237*(1.-exp(-max(light-.76,vec3(0.))/.237)),fade*(B.z>2.?.5:.97));
}`
const finish=header+`
in vec4 col;out vec4 color;
void main(){if(col.a<.02)discard;color=col;}`
export class SilkGL{
 name='WebGL 2';canvas:HTMLCanvasElement;gl:WebGL2RenderingContext;count=0;per=0
 programs:WebGLProgram[]=[];body:WebGLVertexArrayObject;hair:WebGLVertexArrayObject;buffer:WebGLBuffer;tex:WebGLTexture;skirt:WebGLTexture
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
  // Skirt particle offsets on unit 2.
  gl.activeTexture(gl.TEXTURE2);this.skirt=gl.createTexture()!;gl.bindTexture(gl.TEXTURE_2D,this.skirt)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,COLS,ROWS,0,gl.RGBA,gl.FLOAT,new Float32Array(COLS*ROWS*4))
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST)
  gl.useProgram(this.programs[1]);gl.uniform1i(gl.getUniformLocation(this.programs[1],'atlas'),1)
  gl.uniform1i(gl.getUniformLocation(this.programs[1],'skirtTex'),2)
  gl.activeTexture(gl.TEXTURE0)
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
   const len=index===0?40:44
   gl.uniform4fv(gl.getUniformLocation(p,'u[0]'),values.subarray(0,len))
  }
  gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);gl.clear(gl.DEPTH_BUFFER_BIT)
  use(0);gl.drawArrays(gl.TRIANGLES,0,3)
  gl.enable(gl.DEPTH_TEST);use(1);gl.bindVertexArray(this.body)
  if(gl.getContextAttributes()?.antialias)gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE)
  gl.drawElements(gl.TRIANGLES,this.indexCount,gl.UNSIGNED_INT,0);gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE)
  use(2);gl.bindVertexArray(this.hair);gl.uniform1i(gl.getUniformLocation(this.programs[2],'dataTex'),0)
  if(gl.getContextAttributes()?.antialias)gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE)
  else {gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA)}
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,N*2,this.count*this.per)
  gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);gl.bindVertexArray(null)
 }
}
