import {Groom,fibers} from './groom'
import {Lighting} from './light'
import {Frame,Dynamics} from './physics'
import {N,V} from './base'
const header=`#version 300 es
precision highp float;
precision highp sampler2D;
uniform vec4 u[10];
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
out vec4 col;
void main(){
 float a=cos(u[5].w),b=sin(u[5].w),t=1.-smoothstep(193.,232.,position.y);
 mat3 rx=mat3(a,0.,-b,0.,1.,0.,b,0.,a);
 vec3 q=mix(position,rx*position,t),n=mix(normal,rx*normal,t);
 vec3 l=u[3].xyz,v=u[2].xyz;
 float nd=dot(n,l),nh=dot(n,normalize(l+v)),nv=abs(dot(n,v)),rim=pow(clamp(1.-nv,0.,1.),3.);
 float d=.44+.66*max(0.,(nd+.22)/1.22)-.11*n.y,spec=pow(max(0.,nh),36.)*.125;
 if(tint.w<.5){
  d*=.92-.28*smoothstep(174.,217.,q.y)-.12*(1.-smoothstep(59.,106.,q.y));spec+=.14*rim;
 }else if(tint.w<1.5){d=.69;spec=.01;}
 else if(tint.w<2.5){d=.45+.58*nd+.82*rim;spec=pow(abs(nh),12.);}
 else {d=.59+.57*max(0.,nd)-.47*n.y;spec=.10*rim+.10*pow(max(0.,nh),10.);}
 col=vec4((tint.rgb*d+vec3(spec))*u[3].w,1.);
 gl_Position=project(q);
}`
const hairShader=header+`
layout(location=0) in vec4 A;
layout(location=1) in vec4 B;
uniform sampler2D dataTex;
out vec4 col;
void main(){
 int j=gl_VertexID/2,id=gl_InstanceID/int(u[4].w);
 vec4 p=texelFetch(dataTex,ivec2(2*j,id),0),s=texelFetch(dataTex,ivec2(2*j+1,id),0);
 float t=p.w,wave=sin(B.x+t*B.y*5.7),bend=cos(B.x+t*B.y*4.3);
 float amount=smoothstep(.0,.27,t),spread=(2.7+4.4*amount)*(1.-.59*smoothstep(.69,1.,t));
 vec3 delta=vec3(A.x*spread+B.z*wave*(.25+amount*.75)+B.w*6.*t*t,
 B.w*1.35-A.y*2.*(1.-smoothstep(.17,.28,t)),A.y*spread+B.z*bend*(.25+amount*.75));
 vec4 clip=project(p.xyz+delta);
 float edge=float(gl_VertexID%2)*2.-1.,fade=1.-smoothstep(A.w-.069,A.w,t);
 float radius=max(.54,u[5].y*.25)*(.55+.45*fade);
 vec2 normal=s.yx*inversesqrt(dot(s.xy,s.xy)+.0001);
 clip.xy+=normal*vec2(u[0].w,u[1].w)*(radius*edge/u[5].y);
 gl_Position=clip;
 vec3 light=(u[4].rgb*s.z*(1.+wave*.047)+vec3(1.031,.957,.882)*s.w*(1.+B.w*.14))*A.z*u[3].w;
 col=vec4(min(light,vec3(.76))+.237*(1.-exp(-max(light-.76,vec3(0.))/.237)),fade*(B.z>2.?.5:.97));
}`
const finish=header+`
in vec4 col;out vec4 color;
void main(){if(col.a<.02)discard;color=col;}`
export class SilkGL{
 name='WebGL 2';canvas:HTMLCanvasElement;gl:WebGL2RenderingContext;count=0;per=0
 programs:WebGLProgram[]=[];body:WebGLVertexArrayObject;hair:WebGLVertexArrayObject;buffer:WebGLBuffer;tex:WebGLTexture
 indexCount:number;sim:Dynamics;light:Lighting
 constructor(canvas:HTMLCanvasElement){this.canvas=canvas}
 init(mesh:{vertices:Float32Array,indices:Uint32Array}){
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
  this.programs=[program(background,paint),program(portraitShader,finish),program(hairShader,finish)]
  this.indexCount=mesh.indices.length
  this.body=gl.createVertexArray()!;gl.bindVertexArray(this.body)
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,mesh.vertices,gl.STATIC_DRAW)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,gl.STATIC_DRAW)
  for(let i=0;i<3;i++){gl.vertexAttribPointer(i,i===2?4:3,gl.FLOAT,false,40,12*i);gl.enableVertexAttribArray(i)}
  this.hair=gl.createVertexArray()!;gl.bindVertexArray(this.hair)
  this.buffer=gl.createBuffer()!;gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer)
  for(let i=0;i<2;i++){gl.vertexAttribPointer(i,4,gl.FLOAT,false,32,i*16);gl.vertexAttribDivisor(i,1);gl.enableVertexAttribArray(i)}
  gl.bindVertexArray(null)
  this.tex=gl.createTexture()!;gl.bindTexture(gl.TEXTURE_2D,this.tex)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST)
 }
 resize(){this.gl.viewport(0,0,this.canvas.width,this.canvas.height)}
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
   const len=index===0?40:24
   gl.uniform4fv(gl.getUniformLocation(p,'u[0]'),values.subarray(0,len))
  }
  gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);gl.clear(gl.DEPTH_BUFFER_BIT)
  use(0);gl.drawArrays(gl.TRIANGLES,0,3)
  gl.enable(gl.DEPTH_TEST);use(1);gl.bindVertexArray(this.body);gl.drawElements(gl.TRIANGLES,this.indexCount,gl.UNSIGNED_INT,0)
  use(2);gl.bindVertexArray(this.hair);gl.uniform1i(gl.getUniformLocation(this.programs[2],'dataTex'),0)
  if(gl.getContextAttributes()?.antialias)gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE)
  else {gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA)}
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,N*2,this.count*this.per)
  gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);gl.bindVertexArray(null)
 }
}
