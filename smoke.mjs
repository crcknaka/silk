// Exercise the packaged UI in Node. Canvas uses the real software rasterizer.
// The graphics APIs are test doubles for command validation, not shader compilers.
import vm from 'node:vm'
import fs from 'node:fs'
import {strict as assert} from 'node:assert'
const html=fs.readFileSync(new URL('Silk-3.9.html',import.meta.url),'utf8')
const source=html.match(/<script>([\s\S]*?)<\/script>/)[1]
assert(html.includes('id="touch"'))
assert(!html.includes('<script src='))
assert(!html.includes('rel="stylesheet"'))
// The first matching ID wins in a browser. Do not silently let a later input
// replace an earlier SVG symbol in the test DOM.
const ids=new Set()
for(const m of html.split('<script>')[0].matchAll(/<[^<>]+\sid="([^"]+)"[^<>]*>/g)){
 assert(!ids.has(m[1]),'Duplicate DOM id: '+m[1])
 ids.add(m[1])
}
for(const m of html.matchAll(/<use href="#([^"]+)"/g))assert(ids.has(m[1]),'Unknown icon: '+m[1])
// The site build (dist) fetches the model and textures as separate files.
const site=fs.readFileSync(new URL('dist/app.js',import.meta.url),'utf8')
for(const [mode,fromSite] of [['Canvas',false],['WebGL 2',false],['WebGPU',false],['WebGPU',true]]){
 const fetched=[]
 async function fetch(url){
  fetched.push(url)
  const name=String(url).match(/^assets\/([\w.]+)\?v=\w+$/)?.[1]
  if(!name)return new Response(null,{status:404})
  const bytes=fs.readFileSync(new URL('dist/assets/'+name,import.meta.url))
  return new Response(bytes,{headers:{'content-length':String(bytes.length)}})
 }
 const nodes={},tools=[],events=[],errors=[]
 let rendered=0,maxFibres=0,raf,compute=0,shot=0,lastImage
 const mobile=mode==='Canvas'
 const record=(n,num)=>{
  assert(n===128&&num>0);maxFibres=Math.max(maxFibres,num);rendered++
 }
 const fake=obj=>new Proxy(obj,{get:(t,k)=>k==='then'?undefined:t[k]??(()=>({}))})
 const gl=fake({
  getError:()=>0,NO_ERROR:0,getShaderParameter:()=>true,getProgramParameter:()=>true,
  getContextAttributes:()=>({antialias:true}),
  texSubImage2D:(...a)=>assert(a.at(-1).every(Number.isFinite)),
  drawArraysInstanced:(m,f,n,num)=>record(n,num)
 })
 const pass=fake({draw:(n,count)=>{if(count)record(n,count)},dispatchWorkgroups:n=>{assert(n>=1);compute++}})
 const gpu=fake({
  queue:fake({writeBuffer:(b,o,v)=>{assert(b.size>=v.byteLength+o);if(v.length===44)assert(v.every(Number.isFinite))},onSubmittedWorkDone:()=>Promise.resolve()}),
  createBuffer:b=>fake(b),createTexture:()=>fake({}),createCommandEncoder:()=>fake({beginComputePass:()=>pass,beginRenderPass:()=>pass}),
  createShaderModule:()=>({}),lost:new Promise(()=>{}),popErrorScope:()=>Promise.resolve(null)
 })
 const webgpu=fake({getCurrentTexture:()=>fake({})})
 class Element {
  constructor(){
   this.style={setProperty(){}};this.dataset={};this.handlers={};this.children=[];this.data={}
   const classes=new Set()
   this.classList={add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k),toggle(k){if(classes.has(k))return !classes.delete(k);classes.add(k);return true}}
  }
  getBoundingClientRect(){return {width:mobile?365:890,height:mobile?510:760,left:0,top:0}}
  addEventListener(k,f){this.handlers[k]=f}
  setAttribute(k,v){this.data[k]=v}
  querySelector(k){return this[k]??=new Element()}
  replaceWith(c){nodes['#hair']=c}
  cloneNode(){return new Element()}
  append(el){this.children.push(el)}
  setPointerCapture(){}
  click(){(this.onclick??this.handlers.click)?.()}
  remove(){}
  toBlob(fn){shot++;fn(new Blob(['test']))}
  getContext(k){
   if(k==='webgl2')return mode==='WebGL 2'?gl:null
   if(k==='webgpu')return mode==='WebGPU'?webgpu:null
   return {createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(image){
    lastImage=image.data;assert(image.data.some((x,i)=>i%4!==3&&x>135));rendered++
   },drawImage(){}}
  }
 }
 const ranges=[]
 for(const m of html.matchAll(/<[^<>]+\sid="([A-Za-z0-9]+)"[^<>]*>/g)){
  const el=new Element();el.id=m[1];nodes['#'+el.id]??=el
  for(const name of ['min','max','value','data-unit']){
   const v=m[0].match(new RegExp(name+'="([^"]*)"'))
   if(v)if(name==='data-unit')el.dataset.unit=v[1];else el[name]=v[1]
  }
  if(m[0].includes('type="range"')){el.defaultValue=el.value;ranges.push(el);nodes['output[for="'+m[1]+'"]']=new Element()}
 }
 for(let i=0;i<11;i++)tools.push(new Element())
 nodes['#tip span']=new Element()
 nodes['#loading p']=new Element()
 nodes['#angles'].children=[new Element(),new Element(),new Element()]
 nodes['#ties'].children=Array.from({length:5},()=>new Element())
 nodes['#irons'].children=[new Element(),new Element()]
 nodes.nav=new Element();nodes.nav.children=[nodes['#locksTab'],nodes['#styleTab'],nodes['#lightTab']]
 const doc={
  querySelector(sel){assert(nodes[sel],sel);return nodes[sel]},
  querySelectorAll(sel){return sel==='input[type=range]'?ranges:sel==='[data-tool]'?tools:nodes[sel.split(' ')[0]].children},
  addEventListener(k,fn){events[k]=fn},createElement:()=>new Element(),body:new Element()
 }
 const ctx=vm.createContext({
  document:doc,window:{addEventListener(){},setTimeout(){},scrollTo(){}},matchMedia:()=>({matches:mobile}),
  location:{hash:mode==='WebGL 2'?'#webgl':'',search:mode==='WebGL 2'?'?s=2&c=4&b=2&highlights=60&length=40':'',pathname:'/'},URLSearchParams,
  navigator:mode==='WebGPU'?{gpu:{requestAdapter:async()=>({requestDevice:async()=>gpu}),getPreferredCanvasFormat:()=>'bgra8unorm'}}:{},
  ResizeObserver:class{observe(){}},GPUShaderStage:{COMPUTE:4,VERTEX:1,FRAGMENT:2},
  GPUBufferUsage:{COPY_DST:8,UNIFORM:64,STORAGE:128,VERTEX:32,INDEX:16},GPUTextureUsage:{RENDER_ATTACHMENT:16},
  requestAnimationFrame:fn=>{raf=fn},URL,Blob,fetch,Response,setTimeout(){},clearTimeout(){},
  console:{warn:(...a)=>errors.push(a.map(String).join(' '))}
 })
 vm.runInContext(fromSite?site:source,ctx,{filename:fromSite?'app.js':'Silk-3.9.bundle.js'})
 for(let n=0;n<(fromSite?40:1);n++)await new Promise(resolve=>setImmediate(resolve))
 if(fromSite){
  assert.deepEqual(fetched.map(u=>u.split('?')[0]),['assets/girl.bin','assets/girl.webp','assets/fabric.webp'])
  console.log('Site build loads',fetched.length,'asset files')
 }
 assert.equal(nodes['#api'].textContent,mode,errors.join(' / '))
 assert(nodes['#loading'].hidden)
 assert.equal(ranges.length,15)
 let now=0
 async function tick(){
  raf(now+=16.67);await Promise.resolve()
  assert.equal(nodes['#api'].textContent,mode,errors.join(' / '))
 }
 await tick()
 if(mode==='WebGL 2'){
  // A look from the address: curls, colour 4, highlights and a shorter length.
  assert.equal(Number(nodes['#length'].value),40);assert.equal(Number(nodes['#highlights'].value),60)
  assert.equal(nodes['#tintName'].textContent!=='',true)
  console.log('Look restored from the address')
 }
 if(mode==='Canvas'){
  assert.equal(Number(nodes['#length'].value),56)
  // 365 × 510 viewport, 0.99 pixel ratio rounded by the app. In the default
  // back view the coat and background are neutral below the shoulders.
  const w=nodes['#hair'].width,h=nodes['#hair'].height
  function assertLongHair(){
   let chestnut=0
   for(let y=Math.floor(h*.64);y<Math.floor(h*.81);y++)for(let x=0;x<w;x++){
    const k=(y*w+x)*4
    if(lastImage[k]>lastImage[k+2]+18)chestnut++
   }
   assert(chestnut>w*h*.008,'56 cm hair vanished below the shoulders: '+chestnut)
  }
  assertLongHair()
  for(let n=0;n<6;n++)await tick()
  assertLongHair()
  const wind=nodes['#wind']
  wind.value='20';wind.oninput();await tick();assertLongHair()
  wind.value='0';wind.oninput();await tick();assertLongHair()
  console.log('56 cm back view retains hair below shoulders after stepping and changing wind')
 }
 const t=nodes['#touch']
 for(let i=0;i<4;i++){
  nodes['#looks'].children[i%3].click();nodes['#swatches'].children[i+2].click()
  nodes['#quality'].children[i].click()
  tools[i].click();await tick()
  const e={button:0,pointerId:1,clientX:mobile?172:435,clientY:mobile?268:420,preventDefault(){}}
  t.onpointerdown(e);await tick();t.onpointermove({...e,clientX:e.clientX+47});await tick();t.handlers.pointerup(e);await tick()
 }
 nodes['#styleTab'].click();assert(!nodes['#styling'].hidden)
 nodes['#soak'].click();assert.equal(nodes['#wetValue'].textContent,'100%')
 nodes['#undoStroke'].click();assert.equal(nodes['#wetValue'].textContent,'0%')
 nodes['#soak'].click()
 for(const i of [4,5,6,7,1]){
  tools[i].click();await tick()
  const e={button:0,pointerId:1,clientX:mobile?172:435,clientY:mobile?235:365,preventDefault(){}}
  t.onpointerdown(e);await tick();t.onpointermove({...e,clientX:e.clientX+37,clientY:e.clientY-15});await tick();t.handlers.pointerup(e);await tick()
 }
 for(const i of [1,2,3,0,1]){nodes['#bangs'].children[i%4].click();await tick()}
 for(const i of [1,2,3,4,0]){
  nodes['#ties'].children[i].click();await tick();assert.equal(nodes['#part'].disabled,!!i)
 }
 // Scissors cut, the dye brush paints, both can be undone.
 nodes['#bangs'].children[0].click();nodes['#actual'].click();await tick()
 const stroke=async tool=>{
  tools[tool].click();await tick()
  const e={button:0,pointerId:1,clientX:mobile?120:300,clientY:mobile?230:400,preventDefault(){}}
  t.onpointerdown(e);await tick()
  for(let n=1;n<9;n++){t.onpointermove({...e,clientX:e.clientX+n*(mobile?16:36)});await tick()}
  t.handlers.pointerup(e);await tick()
 }
 await stroke(8);assert(!nodes['#regrow'].disabled,'scissors cut');nodes['#regrow'].click();assert(nodes['#regrow'].disabled)
 await stroke(9);assert(!nodes['#washDye'].disabled,'brush paints');assert(!nodes['#dyeing'].hidden)
 nodes['#dyes'].children[6].click();nodes['#dyeRoots'].click();nodes['#dyeEnds'].click();await tick();nodes['#washDye'].click();assert(nodes['#washDye'].disabled)
 nodes['#undoStroke'].click();assert(!nodes['#washDye'].disabled)
 // The iron curls, then straightens; the panel shows its modes.
 await stroke(10);assert(!nodes['#ironing'].hidden);nodes['#irons'].children[1].click();await tick();await stroke(10)
 tools[0].click();await tick();assert(nodes['#ironing'].hidden)
 for(const id of ['unstyle','clearPins','dry'])nodes['#'+id].click()
 assert.equal(nodes['#wetValue'].textContent,'0%')
 for(const i of ranges){i.value=i.max;i.oninput();await tick()}
 nodes['#lightTab'].click();assert(nodes['#groom'].hidden)
 for(const i of nodes['#presets'].children){i.click();await tick()}
 for(const id of ['nod','turn','in','out','actual','pauseBtn','pauseBtn','resetBtn','focus','focus','photo']){
  nodes['#'+id].click();await tick()
 }
 assert.equal(shot,1)
 assert(rendered>28)
 if(mode==='WebGPU'){assert.equal(maxFibres,122400);assert(compute>100)}
 if(mode==='WebGL 2')assert.equal(maxFibres,23040)
 if(mode!=='Canvas')assert.equal(errors.length,0)
 console.log(mode,rendered,'renders. UI flow OK',mode==='Canvas'?'(fallback)': '(mock graphics API)')
}
