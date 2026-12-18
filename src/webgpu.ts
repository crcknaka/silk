import simulation from './compute.wgsl'
import scene from './scene.wgsl'
import {gridSize} from './physics'
import {fibers,Groom} from './groom'
import {N} from './base'
import {POOL,Trim,packTint,type Styled} from './trim'
import type {Mesh} from './model'
import {COLS,ROWS} from './life'
// Fixed-size uniforms, packed in vec4s. The salon samples guide positions asynchronously only while needed.
export class SilkGPU{
 name='WebGPU'
 canvas:HTMLCanvasElement;device:GPUDevice;ctx:GPUCanvasContext;format:GPUTextureFormat
 uniform:GPUBuffer;fallAttr:GPUBuffer;fallNode:GPUBuffer;fallSet:GPUBindGroup;falling=0;simLayout:GPUBindGroupLayout;drawLayout:GPUBindGroupLayout
 steps:Record<string,GPUComputePipeline>={}
 stages:GPURenderPipeline[]=[]
 vertices:GPUBuffer;uvs:GPUBuffer;anim:GPUBuffer;talk:GPUBuffer;skirt:GPUBuffer;indices:GPUBuffer;texSet:GPUBindGroup;indexCount=0;per=0;count=0;grid:GPUBuffer;nearest:GPUBuffer
 dynamic:GPUBuffer[]=[]; strands:GPUBuffer; simSet:GPUBindGroup; drawSet:GPUBindGroup
 position:GPUBuffer;restGPU:GPUBuffer;attrGPU:GPUBuffer;readback:GPUBuffer
 sample:Float32Array;busy=false;sampledAt=-1000
 color:GPUTexture; depth:GPUTexture
 constructor(c:HTMLCanvasElement){this.canvas=c}
 alloc(size:number,usage:number,src?:ArrayBufferView){
  const b=this.device.createBuffer({size,usage:usage|GPUBufferUsage.COPY_DST})
  if(src)this.device.queue.writeBuffer(b,0,src as Float32Array<ArrayBuffer>)
  return b
 }
 async init(mesh:Mesh){
  if(!navigator.gpu)throw Error('WebGPU unavailable')
  const adapter=await navigator.gpu.requestAdapter({powerPreference:'high-performance'})
  if(!adapter)throw Error('No WebGPU device')
  const d=this.device=await adapter.requestDevice()
  this.ctx=this.canvas.getContext('webgpu')!
  this.format=navigator.gpu.getPreferredCanvasFormat()
  this.ctx.configure({device:d,format:this.format,alphaMode:'opaque'})
  d.pushErrorScope('validation')
  const C=GPUShaderStage.COMPUTE,V=GPUShaderStage.VERTEX,P=GPUShaderStage.FRAGMENT
  this.uniform=this.alloc(224,GPUBufferUsage.UNIFORM)
  this.vertices=this.alloc(mesh.vertices.byteLength,GPUBufferUsage.VERTEX,mesh.vertices)
  this.uvs=this.alloc(mesh.uvs.byteLength,GPUBufferUsage.VERTEX,mesh.uvs)
  this.anim=this.alloc(mesh.anim.byteLength,GPUBufferUsage.VERTEX,mesh.anim)
  this.talk=this.alloc(mesh.talk.byteLength,GPUBufferUsage.VERTEX,mesh.talk)
  this.skirt=this.alloc(COLS*ROWS*16,GPUBufferUsage.STORAGE)
  this.indices=this.alloc(mesh.indices.byteLength,GPUBufferUsage.INDEX,mesh.indices)
  // Skin atlas with a prepared mip chain. A transparent texel selects the baked colours.
  const levels=mesh.atlas,size=levels?[levels[0].width,levels[0].height]:[1,1]
  const atlas=d.createTexture({size,format:'rgba8unorm',mipLevelCount:levels?levels.length:1,
   usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT})
  if(levels)levels.forEach((source,mipLevel)=>d.queue.copyExternalImageToTexture({source},{texture:atlas,mipLevel},[source.width,source.height]))
  else d.queue.writeTexture({texture:atlas},new Uint8Array(4),{bytesPerRow:4},[1,1])
  // Fabric relief, repeated over the suit. A mid-grey texel means no relief.
  const weave=mesh.fabric,fsize=weave?[weave[0].width,weave[0].height]:[1,1]
  const fabric=d.createTexture({size:fsize,format:'rgba8unorm',mipLevelCount:weave?weave.length:1,
   usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT})
  if(weave)weave.forEach((source,mipLevel)=>d.queue.copyExternalImageToTexture({source},{texture:fabric,mipLevel},[source.width,source.height]))
  else d.queue.writeTexture({texture:fabric},new Uint8Array([128,128,128,255]),{bytesPerRow:4},[1,1])
  const texLayout=d.createBindGroupLayout({entries:[
   {binding:0,visibility:P,texture:{}},{binding:1,visibility:P,sampler:{}},{binding:2,visibility:V,buffer:{type:'read-only-storage'}},
   {binding:3,visibility:P,texture:{}},{binding:4,visibility:P,sampler:{}}]})
  const repeat=d.createSampler({magFilter:'linear',minFilter:'linear',mipmapFilter:'linear',maxAnisotropy:8,addressModeU:'repeat',addressModeV:'repeat'})
  const sampler=d.createSampler({magFilter:'linear',minFilter:'linear',mipmapFilter:'linear',maxAnisotropy:4})
  this.texSet=d.createBindGroup({layout:texLayout,entries:[{binding:0,resource:atlas.createView()},{binding:1,resource:sampler},{binding:2,resource:{buffer:this.skirt}},
   {binding:3,resource:fabric.createView()},{binding:4,resource:repeat}]})
  this.indexCount=mesh.indices.length
  this.grid=this.alloc(gridSize*16,GPUBufferUsage.STORAGE)
  this.nearest=this.alloc(16,GPUBufferUsage.STORAGE)
  const layout=(types:GPUBufferBindingType[],flag:number)=>d.createBindGroupLayout({
   entries:types.map((type,binding)=>({binding,visibility:binding===0?flag:flag&~P,buffer:{type}}))
  })
  const r='read-only-storage',s='storage'
  this.simLayout=layout(['uniform',r,r,s,s,s,s,s,s],C)
  this.drawLayout=layout(['uniform',r,r,r],V|P)
  const cm=d.createShaderModule({label:'Dynamics',code:simulation}),rm=d.createShaderModule({label:'Silk',code:scene})
  for(const module of [cm,rm]){
   if(module.getCompilationInfo){
    const info=await module.getCompilationInfo()
    for(const msg of info.messages)if(msg.type==='error')throw Error('WGSL '+msg.lineNum+': '+msg.message)
   }
  }
  const sim=d.createPipelineLayout({bindGroupLayouts:[this.simLayout]}),draw=d.createPipelineLayout({bindGroupLayouts:[this.drawLayout]})
  const textured=d.createPipelineLayout({bindGroupLayouts:[this.drawLayout,texLayout]})
  for(const entryPoint of ['gather','selectHair','integrate','constrain','illuminate']){
   this.steps[entryPoint]=d.createComputePipeline({layout:sim,compute:{module:cm,entryPoint}})
  }
  const body:GPUVertexBufferLayout={arrayStride:40,attributes:[
   {shaderLocation:0,format:'float32x3',offset:0},{shaderLocation:1,format:'float32x3',offset:12},{shaderLocation:2,format:'float32x4',offset:24}
  ]}
  const coords:GPUVertexBufferLayout={arrayStride:8,attributes:[{shaderLocation:3,format:'float32x2',offset:0}]}
  const motion:GPUVertexBufferLayout={arrayStride:16,attributes:[{shaderLocation:4,format:'float32x4',offset:0}]}
  const mouth:GPUVertexBufferLayout={arrayStride:24,attributes:[{shaderLocation:5,format:'float32x3',offset:0},{shaderLocation:6,format:'float32x3',offset:12}]}
  const fibre:GPUVertexBufferLayout={arrayStride:32,stepMode:'instance',attributes:[
   {shaderLocation:0,format:'float32x4',offset:0},{shaderLocation:1,format:'float32x4',offset:16}
  ]}
  this.stages=['bg','skin','fibre'].map((entryPoint,i)=>d.createRenderPipeline({
   label:entryPoint,layout:i===1?textured:draw,
   vertex:{module:rm,entryPoint,buffers:i===0?[]:i===1?[body,coords,motion,mouth]:[fibre]},
   fragment:{module:rm,entryPoint:['paint','solid','strandColor'][i],targets:[{format:this.format,writeMask:7}]},
   primitive:{topology:i===2?'triangle-strip':'triangle-list'},
   depthStencil:{depthWriteEnabled:i>0,depthCompare:i?'less':'always',format:'depth24plus'},
   multisample:{count:4,alphaToCoverageEnabled:i===1}
  }))
  const error=await d.popErrorScope()
  if(error)throw Error(error.message)
 }
 load(g:Groom,per:number){
  this.dynamic.forEach(b=>b.destroy());this.dynamic=[]
  const alloc=(bytes:number,src?:Float32Array,mode:number=GPUBufferUsage.STORAGE)=>{
   const b=this.alloc(bytes,mode,src);this.dynamic.push(b);return b
  }
  this.count=g.count;this.per=per
  const size=g.rest.byteLength
  const rest=this.restGPU=alloc(size,g.rest),bytes=(g.count*51+97*193)*16,attr=this.attrGPU=alloc(bytes,g.attrs)
  if(g.shell)this.device.queue.writeBuffer(attr,g.count*18*16,g.shell as Float32Array<ArrayBuffer>)
  this.sample=g.rest.slice()
  this.readback=alloc(size,undefined,GPUBufferUsage.MAP_READ)
  // The solver keeps compaction in the w of a node, so the live buffers start
  // from the rest shape with that slot cleared instead of a segment length.
  const start=g.rest.slice()
  for(let k=3;k<start.length;k+=4)start[k]=0
  const pos=this.position=alloc(size,start,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),old=alloc(size,start),hit=alloc(g.count*16),node=alloc(size*2)
  const strands=fibers(g.count,per)
  this.strands=alloc(strands.byteLength,strands,GPUBufferUsage.VERTEX)
  const group=(layout:GPUBindGroupLayout,items:GPUBuffer[])=>this.device.createBindGroup({layout,entries:items.map((buffer,binding)=>({binding,resource:{buffer}}))})
  this.simSet=group(this.simLayout,[this.uniform,rest,attr,pos,old,this.grid,hit,this.nearest,node])
  this.drawSet=group(this.drawLayout,[this.uniform,node,attr,this.grid])
  this.fallAttr=alloc(bytes);this.fallNode=alloc(POOL*N*32);this.falling=0
  this.fallSet=group(this.drawLayout,[this.uniform,this.fallNode,this.fallAttr,this.grid])
 }
 // Dye, shade, haircut and the band of a braid, after the body atlas.
 private look(to:GPUBuffer,g:Styled,n:number){
  const q=this.device.queue,base=(this.count*18+97*193)*16,size=this.count*256
  const trim=new Float32Array(n*4)
  for(let i=0;i<n;i++){trim[i*4]=g.cut[i];trim[i*4+1]=g.attrs[i*4]>1.5?0:g.band}
  q.writeBuffer(to,base,packTint(g.tint,new Float32Array(n*N)) as Float32Array<ArrayBuffer>)
  q.writeBuffer(to,base+size,g.shade as Float32Array<ArrayBuffer>,0,n*N)
  q.writeBuffer(to,base+size*2,trim)
 }
 fall(trim:Trim,nodes:Float32Array|null){
  const q=this.device.queue
  this.falling=nodes?Math.min(trim.count,this.count):0
  if(!nodes||!this.falling)return
  if(trim.changed){
   const n=Math.min(POOL,this.count);trim.changed=false
   q.writeBuffer(this.fallAttr,0,trim.attrs as Float32Array<ArrayBuffer>,0,n*4)
   this.look(this.fallAttr,{tint:trim.tint,shade:trim.shade,cut:trim.cut,attrs:trim.attrs,band:0},n)
  }
  q.writeBuffer(this.fallNode,0,nodes as Float32Array<ArrayBuffer>,0,this.falling*N*8)
 }
 style(g:Groom){
  const q=this.device.queue
  q.writeBuffer(this.restGPU,0,g.rest as Float32Array<ArrayBuffer>)
  q.writeBuffer(this.attrGPU,g.count*16,g.pins as Float32Array<ArrayBuffer>)
  q.writeBuffer(this.attrGPU,g.count*32,g.wet as Float32Array<ArrayBuffer>)
  this.look(this.attrGPU,g,g.count)
 }
 jewels(v:Float32Array){
  this.device.queue.writeBuffer(this.vertices,this.vertices.size-v.byteLength,v as Float32Array<ArrayBuffer>)
 }
 capture(now:number){
  if(this.busy||now-this.sampledAt<40||typeof GPUMapMode==='undefined')return
  const b=this.readback,d=this.device,enc=d.createCommandEncoder()
  this.busy=true;this.sampledAt=now
  enc.copyBufferToBuffer(this.position,0,b,0,this.sample.byteLength)
  d.queue.submit([enc.finish()])
  b.mapAsync(GPUMapMode.READ).then(()=>{
   if(this.readback===b)this.sample.set(new Float32Array(b.getMappedRange()))
   b.unmap()
  }).catch(()=>{/* A quality change or device loss invalidates the previous sample. */})
    .finally(()=>{this.busy=false})
 }
 pose(skirt:Float32Array,_?:unknown){this.device.queue.writeBuffer(this.skirt,0,skirt as Float32Array<ArrayBuffer>)}
 resize(){
  const size=[this.canvas.width,this.canvas.height]
  this.depth?.destroy();this.color?.destroy()
  const make=(format:GPUTextureFormat)=>this.device.createTexture({size,format,sampleCount:4,usage:GPUTextureUsage.RENDER_ATTACHMENT})
  this.depth=make('depth24plus');this.color=make(this.format)
 }
 run(enc:GPUCommandEncoder,names:string[]){
  const pass=enc.beginComputePass()
  pass.setBindGroup(0,this.simSet)
  for(const key of names){
   pass.setPipeline(this.steps[key])
   pass.dispatchWorkgroups(key==='constrain'||key==='selectHair'?Math.ceil(this.count/32):this.count)
  }
  pass.end()
 }
 step(values:Float32Array){
  const d=this.device
  d.queue.writeBuffer(this.uniform,0,values as Float32Array<ArrayBuffer>)
  const enc=d.createCommandEncoder()
  enc.clearBuffer(this.grid)
  const pick=values[31]>0&&values[29]===0&&values[30]===1
  if(pick)enc.clearBuffer(this.nearest)
  this.run(enc,pick?['gather','selectHair','integrate','constrain']:['gather','integrate','constrain'])
  d.queue.submit([enc.finish()])
 }
 render(values:Float32Array){
  const d=this.device
  d.queue.writeBuffer(this.uniform,0,values as Float32Array<ArrayBuffer>)
  const enc=d.createCommandEncoder()
  enc.clearBuffer(this.grid)
  this.run(enc,['gather','illuminate'])
  const pass=enc.beginRenderPass({
   colorAttachments:[{view:this.color.createView(),resolveTarget:this.ctx.getCurrentTexture().createView(),
    loadOp:'clear',storeOp:'discard',clearValue:[0,0,0,1]}],
   depthStencilAttachment:{view:this.depth.createView(),depthLoadOp:'clear',depthClearValue:1,depthStoreOp:'discard'}
  })
  pass.setBindGroup(0,this.drawSet)
  pass.setPipeline(this.stages[0]);pass.draw(3)
  pass.setPipeline(this.stages[1]);pass.setBindGroup(1,this.texSet);pass.setVertexBuffer(0,this.vertices);pass.setVertexBuffer(1,this.uvs);pass.setVertexBuffer(2,this.anim);pass.setVertexBuffer(3,this.talk);pass.setIndexBuffer(this.indices,'uint32');pass.drawIndexed(this.indexCount)
  pass.setPipeline(this.stages[2]);pass.setVertexBuffer(0,this.strands);pass.draw(N*2,this.count*this.per)
  if(this.falling){pass.setBindGroup(0,this.fallSet);pass.draw(N*2,this.falling*this.per)}
  pass.end();d.queue.submit([enc.finish()])
 }
}
