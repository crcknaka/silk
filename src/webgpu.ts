import simulation from './compute.wgsl'
import scene from './scene.wgsl'
import {gridSize} from './physics'
import {fibers,Groom} from './groom'
import {N} from './base'
// Fixed-size uniforms, packed in vec4s. All strand data stays on the GPU between frames.
export class SilkGPU{
 name='WebGPU'
 canvas:HTMLCanvasElement;device:GPUDevice;ctx:GPUCanvasContext;format:GPUTextureFormat
 uniform:GPUBuffer;simLayout:GPUBindGroupLayout;drawLayout:GPUBindGroupLayout
 steps:Record<string,GPUComputePipeline>={}
 stages:GPURenderPipeline[]=[]
 vertices:GPUBuffer;indices:GPUBuffer;indexCount=0;per=0;count=0;grid:GPUBuffer;nearest:GPUBuffer
 dynamic:GPUBuffer[]=[]; strands:GPUBuffer; simSet:GPUBindGroup; drawSet:GPUBindGroup
 color:GPUTexture; depth:GPUTexture
 constructor(c:HTMLCanvasElement){this.canvas=c}
 alloc(size:number,usage:number,src?:ArrayBufferView){
  const b=this.device.createBuffer({size,usage:usage|GPUBufferUsage.COPY_DST})
  if(src)this.device.queue.writeBuffer(b,0,src as Float32Array<ArrayBuffer>)
  return b
 }
 async init(mesh:{vertices:Float32Array,indices:Uint32Array}){
  if(!navigator.gpu)throw Error('WebGPU unavailable')
  const adapter=await navigator.gpu.requestAdapter({powerPreference:'high-performance'})
  if(!adapter)throw Error('No WebGPU device')
  const d=this.device=await adapter.requestDevice()
  this.ctx=this.canvas.getContext('webgpu')!
  this.format=navigator.gpu.getPreferredCanvasFormat()
  this.ctx.configure({device:d,format:this.format,alphaMode:'opaque'})
  d.pushErrorScope('validation')
  const C=GPUShaderStage.COMPUTE,V=GPUShaderStage.VERTEX,P=GPUShaderStage.FRAGMENT
  this.uniform=this.alloc(160,GPUBufferUsage.UNIFORM)
  this.vertices=this.alloc(mesh.vertices.byteLength,GPUBufferUsage.VERTEX,mesh.vertices)
  this.indices=this.alloc(mesh.indices.byteLength,GPUBufferUsage.INDEX,mesh.indices)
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
  for(const entryPoint of ['gather','selectHair','integrate','constrain','illuminate']){
   this.steps[entryPoint]=d.createComputePipeline({layout:sim,compute:{module:cm,entryPoint}})
  }
  const body:GPUVertexBufferLayout={arrayStride:40,attributes:[
   {shaderLocation:0,format:'float32x3',offset:0},{shaderLocation:1,format:'float32x3',offset:12},{shaderLocation:2,format:'float32x4',offset:24}
  ]}
  const fibre:GPUVertexBufferLayout={arrayStride:32,stepMode:'instance',attributes:[
   {shaderLocation:0,format:'float32x4',offset:0},{shaderLocation:1,format:'float32x4',offset:16}
  ]}
  this.stages=['bg','skin','fibre'].map((entryPoint,i)=>d.createRenderPipeline({
   label:entryPoint,layout:draw,
   vertex:{module:rm,entryPoint,buffers:i===0?[]:[i===1?body:fibre]},
   fragment:{module:rm,entryPoint:['paint','solid','strandColor'][i],targets:[{format:this.format,writeMask:7}]},
   primitive:{topology:i===2?'triangle-strip':'triangle-list'},
   depthStencil:{depthWriteEnabled:i>0,depthCompare:i?'less':'always',format:'depth24plus'},
   multisample:{count:4,alphaToCoverageEnabled:i===2}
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
  const rest=alloc(size,g.rest),attr=alloc(g.attrs.byteLength,g.attrs)
  const pos=alloc(size,g.rest),old=alloc(size,g.rest),hit=alloc(g.count*16),node=alloc(size*2)
  const strands=fibers(g.count,per)
  this.strands=alloc(strands.byteLength,strands,GPUBufferUsage.VERTEX)
  const group=(layout:GPUBindGroupLayout,items:GPUBuffer[])=>this.device.createBindGroup({layout,entries:items.map((buffer,binding)=>({binding,resource:{buffer}}))})
  this.simSet=group(this.simLayout,[this.uniform,rest,attr,pos,old,this.grid,hit,this.nearest,node])
  this.drawSet=group(this.drawLayout,[this.uniform,node,attr,this.grid])
 }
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
  pass.setPipeline(this.stages[1]);pass.setVertexBuffer(0,this.vertices);pass.setIndexBuffer(this.indices,'uint32');pass.drawIndexed(this.indexCount)
  pass.setPipeline(this.stages[2]);pass.setVertexBuffer(0,this.strands);pass.draw(N*2,this.count*this.per)
  pass.end();d.queue.submit([enc.finish()])
 }
}
