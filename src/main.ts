import {shades,lights,levels,PI,sin,cos,min,max,abs,hypot,sat,unit,camera,mix,V} from './base'
import {groom} from './groom'
import {frame,Frame} from './physics'
import {portrait,textures} from './model'
import {Life,Skirt} from './life'
import {Salon,defaults} from './salon'
import {Jewels} from './jewels'
import {bodyShell,scalpFit} from './contact'
import {SilkGPU} from './webgpu'
import {SilkGL} from './webgl'
import {SilkCPU} from './software'
import previews from './previews.json'

const $=<T extends HTMLElement=HTMLElement>(s:string)=>document.querySelector<T>(s)!
const buttons=(s:string)=>Array.from(document.querySelectorAll<HTMLButtonElement>(s))
const button=(s:string)=>$<HTMLButtonElement>(s)
const small=matchMedia('(max-width:760px)')
const touch=$('#touch'),brush=$('#brush'),studio=$('#studio'),message=$('#message'),hint=$('#tip'),guide=$<HTMLDialogElement>('#guide')
const rangeList=Array.from(document.querySelectorAll<HTMLInputElement>('input[type=range]'))
// Resolve values from range inputs only, even when the page also has SVG icons.
const sliders=new Map(rangeList.map(i=>[i.id,i]))
function input(id:string){
 const slider=sliders.get(id)
 if(!slider)throw new Error('Missing range input: '+id)
 return slider
}
function val(id:string){
 const slider=input(id),value=Number(slider.value)
 if(Number.isFinite(value))return value
 return Number(slider.defaultValue)||0
}
const mesh=portrait(),skirt=new Skirt(mesh),f=frame()
const skull=scalpFit(mesh),shell=bodyShell(mesh),jewels=new Jewels(mesh),settings={...defaults}
let salon:Salon|undefined,tie=0,shapeKey='',headX=0,headY=0,turnX=0,turnY=0,vx=0,vy=0
let life=new Life()
let engine:SilkGPU|SilkGL|SilkCPU
let canvas=$<HTMLCanvasElement>('#hair')
const vec=new Float32Array(44)
let wetFrame=0,width=0,height=0,ratio=1,scale=1,focusY=0,zoom=100,pan=0
let light=0,tone=2,style=1,quality=small.matches?0:1,auto=false,paused=false
let yaw=-.19,pitch=.076,aim:number|null=null,shake=-1
let hintId:number,toastId:number,dirty=true,rebuild=true,needsSize=true,sleep=0
let run=false,saving=false,gen=0
const levelsGL=[{g:144,f:36},{g:216,f:48},{g:288,f:58},{g:360,f:64}]
const levelsCPU=[{g:144,f:16},{g:144,f:23},{g:216,f:22},{g:216,f:30}]
const cuts=[{name:'Гладкие',cm:62,curl:4,vol:45,layers:.12},{name:'Волны',cm:56,curl:72,vol:64,layers:.32},{name:'Локоны',cm:49,curl:100,vol:87,layers:.52}]
const instructions=['Потяните прядь и отпустите','Ведите по волосам от корней к концам','Зажмите и ведите в сторону потока','Потяните, чтобы повернуть камеру',
 'Ведите в сторону или вверх и отпустите','Зажмите, чтобы намочить прядь',
 'Ведите в сторону потока, задержитесь для сушки','Нажмите на прядь или на заколку, чтобы снять её']
function wake(){sleep=0;dirty=true}
function press(b:Element,on:boolean){b.setAttribute('aria-pressed',String(on))}
function select(list:string,n:number){buttons(list).forEach((b,i)=>press(b,i===n))}
function icon(el:Element,ref:string){el.querySelector('use')!.setAttribute('href','#'+ref)}
function note(v:string){
 message.textContent=v;message.classList.add('visible')
 clearTimeout(toastId);toastId=window.setTimeout(()=>message.classList.remove('visible'),2150)
}
function tip(){
 $('#tip span').textContent=paused?'Пауза':instructions[f.tool]
 hint.style.opacity='1';clearTimeout(hintId)
 if(!paused)hintId=window.setTimeout(()=>hint.style.opacity='0',5200)
}
function label(i:HTMLInputElement){
 i.style.setProperty('--progress',((+i.value- +i.min)/(+i.max- +i.min))*100+'%')
 const s=i.id==='part'?(+i.value===0?'По центру':Math.abs(+i.value)+'% '+(+i.value<0?'влево':'вправо')):i.value+i.dataset.unit
 i.setAttribute('aria-valuetext',s);$<HTMLOutputElement>('output[for="'+i.id+'"]').value=s
}
function setValue(key:string,n:number){const i=input(key);i.value=String(n);label(i)}
function applyCut(i:number){
 style=i;const p=cuts[i];select('#looks button',i)
 setValue('length',p.cm);setValue('volume',p.vol);setValue('curl',p.curl);rebuild=true;wake()
}
function applyColor(i:number){tone=i;select('#swatches button',i);$('#tintName').textContent=shades[i][0];dirty=true}
function applyLight(i:number){light=i;select('#presets button',i);setValue('azimuth',0);dirty=true}
function applyQuality(i:number){quality=i;select('#quality button',i);rebuild=needsSize=true;wake()}
function tab(index:number){
 ;['groom','styling','lighting'].forEach((id,i)=>$('#'+id).hidden=i!==index)
 select('nav button',index)
}
function undoStroke(){
 if(salon?.undo()){updateStyle();note('Действие отменено')}
}
function updateStyle(accessories=false){
 if(!salon)return
 if(engine instanceof SilkGPU)engine.style(salon.g)
 if(accessories){
  const v=jewels.update(tie,salon.clips)
  if(!(engine instanceof SilkCPU))engine.jewels(v)
  const n=salon.clips.length
  $('#clipCount').textContent=n+' / 5'
  button('#undoPin').disabled=button('#clearPins').disabled=n===0
 }
 button('#undoStroke').disabled=salon.history.length===0
 const percent=Math.round(salon.wetness*100)
 if($('#wetValue').textContent!==percent+'%'){
  $('#wetValue').textContent=percent+'%'
  $('#moisture').style.setProperty('--wet',percent+'%')
 }
 wake()
}
function positions(){return engine instanceof SilkGPU?engine.sample:engine.sim.pos}
function pin(){
 if(!salon||!run)return
 note(salon.pin(positions(),f));updateStyle(true)
}
function setTie(n:number){
 tie=n;select('#ties button',n);input('part').disabled=!!n
 $('#partControl').hidden=!!n
 rebuild=true;wake()
}
function initButtons(){
 const mk=(parent:string,txt:string,click:()=>void)=>{
  const b=document.createElement('button');b.textContent=txt;b.addEventListener('click',click);$(parent).append(b);return b
 }
 cuts.forEach((v,i)=>{
  const b=mk('#looks',v.name,()=>applyCut(i))
  b.innerHTML='<span class="pic"><img alt="" src="'+previews[i]+'"><span class="badge"><svg class="icon"><use href="#check"/></svg></span></span>'+v.name
 })
 shades.forEach(([n,r,g,b],i)=>{
  const el=mk('#swatches','',()=>applyColor(i));el.title=n;el.setAttribute('aria-label',n)
  el.style.setProperty('--tint','rgb('+[r,g,b].join(',')+')')
 })
 lights.forEach((v,i)=>mk('#presets',v[0],()=>applyLight(i)))
 levels.forEach((v,i)=>mk('#quality',v.name,()=>applyQuality(i)))
 ;['locksTab','styleTab','lightTab'].forEach((id,i)=>$('#'+id).onclick=()=>tab(i))
 buttons('#ties button').forEach((b,i)=>{
  b.innerHTML='<span class="pic"><img alt="" src="'+previews[3+i]+'"></span>'+b.textContent
  b.onclick=()=>{if(i!==tie)setTie(i)}
 })
 $('#undoStroke').onclick=undoStroke
 $('#soak').onclick=()=>{salon?.checkpoint();salon?.soak(1);updateStyle()}
 $('#dry').onclick=()=>{salon?.checkpoint();salon?.soak(0);updateStyle()}
 $('#clearPins').onclick=()=>{salon?.clear();updateStyle(true)}
 $('#undoPin').onclick=()=>{salon?.detach(-1);updateStyle(true)}
 $('#unstyle').onclick=()=>{salon?.checkpoint();salon?.unstyle();updateStyle();note('Следы расчёски и фена убраны')}
 for(const i of rangeList)i.oninput=()=>{
  label(i)
  if(['length','volume','curl','part'].includes(i.id))rebuild=true
  if(i.id==='wind'&&paused)pause(false)
  wake()
 }
 buttons('[data-tool]').forEach((b,i)=>b.onclick=()=>choose(i))
 buttons('#angles button').forEach((b,i)=>b.onclick=()=>{
  orbit(false);aim=yaw+Math.atan2(sin(i*PI*.5-yaw),cos(i*PI*.5-yaw));pitch=.025;dirty=true
 })
 $('#turn').onclick=()=>orbit(!auto)
 $('#nod').onclick=()=>{if(paused)pause(false);shake=f.time;wake()}
 $('#pauseBtn').onclick=()=>pause(!paused)
 $('#resetBtn').onclick=()=>{reset();note('Исходные настройки восстановлены')}
 $('#focus').onclick=toggleFocus
 $('#in').onclick=()=>setZoom(zoom+15);$('#out').onclick=()=>setZoom(zoom-15)
 $('#actual').onclick=()=>{pan=0;setZoom(100)}
 $('#info').onclick=()=>{release();guide.showModal()}
 $('#done').onclick=()=>guide.close();guide.onclick=e=>{if(e.target===guide){
  const r=guide.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)guide.close()
 }}
 $('#photo').onclick=snapshot
}
function reset(){
 release();salon=undefined;shapeKey='';wetFrame=0;setTie(0);tab(0)
 f.time=f.spin=f.tilt=headX=headY=turnX=turnY=vx=vy=0;shake=-1;aim=null;orbit(false);skirt.reset();life=new Life()
 yaw=-.19;pitch=.076;pan=0;zoom=100;pause(false)
 rangeList.forEach(i=>{i.value=i.defaultValue;label(i)})
 applyCut(1);applyColor(2);applyLight(0);choose(0);applyQuality(quality);needsSize=true
}
function toggleFocus(){
 const active=studio.classList.toggle('focus')
 const b=$('#focus');press(b,active);icon(b,active?'collapse':'expand')
 b.title=(active?'Показать панель':'Скрыть панель')+' (F)';b.setAttribute('aria-label',b.title)
 if(small.matches)window.scrollTo(0,0)
 needsSize=true;dirty=true
}
function pause(value:boolean){
 paused=value;const b=$('#pauseBtn')
 if(paused){release();orbit(false)}
 icon(b,value?'play':'pause')
 b.title=(value?'Продолжить':'Пауза')+' (пробел)';b.setAttribute('aria-label',b.title);tip();dirty=true
}
function orbit(on:boolean){auto=on;aim=null;press($('#turn'),on);dirty=true}
function choose(i:number){
 release();f.tool=i
 icon(brush,['hand','comb','windIcon','orbit','headIcon','waterIcon','dryerIcon','pinIcon'][i])
 brush.dataset.mode=String(i)
 if(i===1||i>=5)tab(1)
 if(small.matches&&run)note(instructions[i])
 touch.classList.toggle('tool',i!==0&&i!==3);touch.classList.toggle('orbit',i===3)
 select('[data-tool]',i);tip()
}
function setZoom(next:number){zoom=Math.round(sat(next,75,275));if(zoom<=100)pan=0;dirty=true;framing()}
function framing(){
 const top=small.matches?min(54,height*.107):height*.077
 const bottom=small.matches?74:min(150,max(86,height*.162))
 const length=max(407,val('length')*(11.05+(tie?.25:0)+wetFrame*(.45+1.12*val('curl')/100)))
 const base=min((height-top-bottom)/length,width*.92/435)
 scale=max(.08,base*zoom/100)
 const natural=(height*.5-top)/max(.08,base)
 focusY=mix(natural,140,sat((zoom-100)/160))+pan
 $('#actual').textContent=zoom+'%';button('#out').disabled=zoom<=75;button('#in').disabled=zoom>=275
}
function resize(){
 const box=canvas.getBoundingClientRect()
 width=max(1,box.width);height=max(1,box.height)
 const cap=engine.name==='Canvas'?min(.99,720/height):min(levels[quality].s,engine.name==='WebGL 2'?1.7:2.2)
 ratio=min(3840/width,2800/height,cap)
 canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio)
 engine.resize();needsSize=false;framing();dirty=true
}
function reload(){
 const p=(engine.name==='WebGPU'?levels:engine.name==='WebGL 2'?levelsGL:levelsCPU)[quality]
 const g=groom(p.g,{cm:val('length'),volume:val('volume')/100,curl:val('curl')/100,layers:cuts[style].layers,tie,part:val('part')/100},skull,shell)
 const old=salon,key=[style,tie,val('length'),val('volume'),val('curl'),val('part')].join('/')
 salon=new Salon(g)
 if(old){
  if(old.clips.length&&key!==shapeKey)note('Форма изменилась, заколки сняты')
  salon.transfer(old,key===shapeKey)
 }
 shapeKey=key
 engine.load(g,p.f);updateStyle(true)
 $('#api').textContent=engine.name
 $('#details').textContent=engine.name+' · '+p.g.toLocaleString('ru')+' направляющих · '+(p.g*p.f).toLocaleString('ru')+' волосков · 64 точки на прядь'
 $('#stats').textContent=(p.g*p.f).toLocaleString('ru')+' волосков'
 framing();rebuild=false;wake()
}
function uniforms(){
 const scalePx=scale*ratio
 const a=lights[light],phi=val('azimuth')*PI/180
 const bx=a[1]*cos(phi)-a[3]*sin(phi),bz=a[1]*sin(phi)+a[3]*cos(phi)
 const sun=unit(bx*f.right[0]+bz*f.view[0],a[2]+bz*f.view[1],bx*f.right[2]+bz*f.view[2])
 const c=shades[tone]
 vec.set([...f.right,scalePx*2/canvas.width,...f.down,scalePx*2/canvas.height,...f.view,focusY,
   ...sun,a[4]*val('power')/100,c[1]/255,c[2]/255,c[3]/255,engine.per,
   engine.count,scalePx,0,f.spin,f.mouse[0],f.mouse[1],f.motion[0],f.motion[1],f.radius,f.tool,+f.grab,+f.fresh,
   f.time,f.stiffness,f.wind,life.pose.breath,width/height,life.pose.yaw,light,life.pose.pitch,f.tilt,f.power,tie,settings.heat])
 vec[22]=life.pose.blink
 return vec
}
let pointer:number|null=null,mode='',lastX=0,lastY=0,pinchDist=0,pinchZoom=0
const points=new Map<number,number[]>()
function hideRing(){brush.style.display='none'}
function release(){
 headX=headY=0;f.grab=f.fresh=false;f.mouse=[5000,5000,0];f.motion=[0,0,0];mode='';pointer=null;points.clear()
 touch.classList.remove('held');hideRing();wake()
}
function ring(x:number,y:number){
 if((!f.grab&&f.tool===0)||mode==='orbit'||mode==='pan'||f.tool===3){hideRing();return}
 const w=f.tool===0?22:f.tool===4||f.tool===7?48:sat(f.radius*scale*(f.tool===1?3.1:3.24),42,205)
 if(f.tool===1&&hypot(f.motion[0],f.motion[1])>.1)brush.style.setProperty('--teeth',Math.atan2(f.motion[1],f.motion[0])-Math.PI/2+'rad')
 if(f.tool===6)brush.style.setProperty('--direction',Math.atan2(f.motion[1],f.motion[0])+'rad')
 Object.assign(brush.style,{display:'flex',left:x+'px',top:y+'px',width:w+'px',height:w+'px'})
 brush.querySelector('svg')!.style.display=f.tool===0?'none':'block';brush.classList.toggle('on',f.grab)
}
function setMouse(x:number,y:number){
 f.mouse[0]=(x-width*.5)/scale+focusY*f.right[1]
 f.mouse[1]=(y-height*.5)/scale+focusY*f.down[1]
 f.radius=max(val('radius'),16/scale)
}
function distance(){const [a,b]=Array.from(points.values());return hypot(a[0]-b[0],a[1]-b[1])}
function local(e:PointerEvent){const r=touch.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]}
touch.oncontextmenu=e=>e.preventDefault()
touch.onpointerdown=e=>{
 if(!run)return
 e.preventDefault();touch.setPointerCapture(e.pointerId)
 const [x,y]=local(e);points.set(e.pointerId,[x,y])
 if(points.size>1){mode='pinch';f.grab=f.fresh=false;pinchDist=max(1,distance());pinchZoom=zoom;hideRing();return}
 pointer=e.pointerId
 const rx=(x-width*.5)/scale
 mode=e.shiftKey||e.button===1?'pan':e.button===2||f.tool===3||(f.tool===0&&abs(rx)>236)?'orbit':'handle'
 orbit(false)
 if(mode==='handle'){
  if(paused)pause(false)
  f.grab=f.fresh=true;setMouse(x,y)
  f.motion=(f.tool===2||f.tool===6)?[rx>0?-1:1,0,0]:[0,0,0]
  if(f.tool===4){headX=turnX;headY=turnY;shake=-1}
  if(f.tool===7){pin();f.grab=f.fresh=false}
  if(f.tool===1||f.tool===5||f.tool===6)salon?.checkpoint()
  if(f.tool===5&&salon?.paint(positions(),f,.045,settings))updateStyle()
  touch.classList.add('held')
 }else{f.mouse=[5000,5000,0];f.motion=[0,0,0]}
 hint.style.opacity='0';lastX=x;lastY=y;ring(x,y);wake()
}
touch.onpointermove=e=>{
 if(!run)return
 const [x,y]=local(e)
 if(points.has(e.pointerId))points.set(e.pointerId,[x,y])
 if(mode==='pinch'){if(points.size===2)setZoom(pinchZoom*distance()/pinchDist);return}
 if(pointer!==null&&pointer!==e.pointerId)return
 const dx=x-lastX,dy=y-lastY;lastX=x;lastY=y
 if(mode==='orbit'){yaw-=dx*.008;pitch=sat(pitch+dy*.005,-.51,.64);dirty=true;return}
 if(mode==='pan'){pan=sat(pan-dy/scale,-155,val('length')*8);framing();dirty=true;return}
 if(f.tool===3)return
 if(f.grab&&f.tool===4){
  headX=sat(headX+dx*.009,-.88,.88);headY=sat(headY+dy*.005*(f.view[2]>0?-1:1),-.29,.29)
 }else if(f.grab&&(f.tool===2||f.tool===6)){
  const d=hypot(dx,dy)
  if(d>.3)f.motion=unit(mix(f.motion[0],dx/d,.61),mix(f.motion[1],dy/d,.61),0)
 }else if(f.mouse[0]<4000){
  const s=hypot(dx,dy);if(s<280){f.motion=[sat(f.motion[0]+dx/scale*.57,-23,23),sat(f.motion[1]+dy/scale*.57,-23,23),0]}
 }
 setMouse(x,y);ring(x,y);if(!paused)wake()
}
for(const type of ['pointerup','pointercancel','lostpointercapture'])touch.addEventListener(type,e=>{
 const id=(e as PointerEvent).pointerId;if(points.has(id))release()
})
touch.onpointerleave=()=>{if(pointer===null)release()}
touch.addEventListener('wheel',e=>{
 if(e.ctrlKey||small.matches)return
 e.preventDefault();setZoom(zoom+(e.deltaY<0?8:-8))
},{passive:false})
window.addEventListener('blur',release)
window.addEventListener('resize',()=>needsSize=true)
new ResizeObserver(()=>needsSize=true).observe(touch)
document.addEventListener('keydown',e=>{
 if(guide.open||e.altKey||e.metaKey||e.ctrlKey)return
 if(e.key==='Escape'){release();if(studio.classList.contains('focus'))toggleFocus();return}
 if(e.target instanceof HTMLInputElement&&e.key.startsWith('Arrow'))return
 if(e.key.startsWith('Arrow')){
  orbit(false);yaw+=(Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft'))*.12
  pitch=sat(pitch+(Number(e.key==='ArrowUp')-Number(e.key==='ArrowDown'))*.065,-.51,.64)
  dirty=true;return
 }
 if(e.repeat)return
 if(e.code==='Space'&&!(e.target instanceof HTMLButtonElement&&e.target.matches(':focus-visible'))){e.preventDefault();pause(!paused)}
 if(e.code==='KeyZ'&&!f.grab)undoStroke()
 if(e.code==='KeyR')reset()
 if(e.code==='KeyF')toggleFocus()
 if(e.code==='KeyP'&&f.tool===0&&f.grab)pin()
 if(/^[1-8]$/.test(e.key))choose(+e.key-1)
})
function snapshot(){
 if(!run||saving)return
 saving=true
 try{
  engine.render(uniforms(),f)
  const copy=document.createElement('canvas')
  copy.height=canvas.height;copy.width=min(canvas.width,Math.round(canvas.height*.94))
  const ctx=copy.getContext('2d')!
  ctx.drawImage(canvas,-(canvas.width-copy.width)/2,0)
  copy.toBlob(b=>{
   if(!b){note('Не удалось создать снимок');return}
   const link=document.createElement('a');link.download='Silk-3.5.1-'+cuts[style].name+'-'+val('length')+'.png'
   link.href=URL.createObjectURL(b);document.body.append(link);link.click();link.remove()
   setTimeout(()=>URL.revokeObjectURL(link.href),30000);note('Снимок готов')
  })
 }finally{saving=false}
}
let time=0,acc=0,queued=0
let firstFrame=0,lastFrame=0,samples=0
function meter(now:number){
 if(now-lastFrame>500||!firstFrame){firstFrame=now;samples=0}
 lastFrame=now
 if(now-firstFrame>=750){
  const fps=Math.round(samples*1000/(now-firstFrame))
  $('#fps').textContent=fps+' FPS';firstFrame=now;samples=0
 }
 samples++
}
function tick(now:number){
 if(!run)return
 if(queued>1){requestAnimationFrame(tick);return}
 const dt=time?sat((now-time)/1000,0,.05):1/60;time=now
 try{
  if(needsSize)resize()
  if(rebuild)reload()
  // Ease the framing out as soaked waves relax, never under an active brush.
  if(!f.grab&&salon&&zoom===100&&abs(salon.wetness-wetFrame)>.003){
   wetFrame=mix(wetFrame,salon.wetness,paused?1:1-Math.exp(-dt*5))
   framing();dirty=true
  }
  if(auto&&!guide.open){yaw+=dt*.32;dirty=true}
  if(aim!==null){const d=aim-yaw;yaw+=d*(1-Math.exp(-dt*9));if(abs(d)<.003){yaw=aim;aim=null}dirty=true}
  Object.assign(f,camera(yaw,pitch))
  f.wind=val('wind')/100;f.stiffness=val('spring')/100
  f.radius=max(val('radius'),16/scale)
  settings.heat=val('heat')/100;settings.power=f.power=val('pressure')/100;settings.hold=val('hold')/100
  // The model is alive while the scene runs: the simulation no longer sleeps.
  if(!paused&&!guide.open){
   if(engine instanceof SilkGPU&&(f.tool===1||f.tool>=5||f.grab&&f.tool===0))engine.capture(now)
   if(salon?.paint(positions(),f,dt,settings))updateStyle()
   sleep+=dt;acc+=dt
   while(acc>=1/120){
    acc-=1/120;f.time+=1/120
    life.step(f,1/120)
    let nod=0
    if(shake>=0){
     const u=f.time-shake;nod=.58*sin(6.7*u)*sin(PI*min(1,u/1.76))
     if(u>=1.76)shake=-1
    }
    // A damped head joint leaves the lengths free to follow with inertia.
    const manual=f.grab&&f.tool===4
    const k=manual?345:99,c=manual?32:14
    vx+=((headX-turnX)*k-c*vx)/120;vy+=((headY-turnY)*k-c*vy)/120
    turnX+=vx/120;turnY+=vy/120
    f.spin=nod+life.pose.sway+turnX;f.tilt=turnY
    engine.step(uniforms(),f);skirt.step(f)
    if(!f.grab||(f.tool!==2&&f.tool!==6)){f.motion[0]*=.39;f.motion[1]*=.39}
    f.fresh=false;dirty=true
   }
  }
  if(dirty){
   engine.pose(skirt.disp,life.pose);engine.render(uniforms(),f);dirty=false;meter(now)
   if(engine instanceof SilkGPU){
    queued++;engine.device.queue.onSubmittedWorkDone().then(()=>queued--,()=>queued--)
   }
  }else if(lastFrame&&now-lastFrame>600){$('#fps').textContent='';lastFrame=firstFrame=0}
  requestAnimationFrame(tick)
 }catch(err){fallback(engine,err)}
}
function fallback(which:typeof engine,error:unknown){
 if(which!==engine||!run)return
 run=false;console.warn('Silk',error)
 if(engine instanceof SilkCPU){$('#loading').hidden=false;$('#loading p').textContent='Не удалось инициализировать сцену';return}
 start(engine instanceof SilkGPU?1:2)
}
async function start(index:number){
 const generation=++gen
 run=false
 const engines=[SilkGPU,SilkGL,SilkCPU] as const
 for(let k=index;k<engines.length;k++){
  const c=canvas.cloneNode(false) as HTMLCanvasElement
  canvas.replaceWith(c);canvas=c
  const next=engine=new engines[k](c) as typeof engine
  try{
   await textures(mesh)
   await next.init(mesh)
   if(gen!==generation)return
   if(next instanceof SilkGPU){
    next.device.lost.then(info=>fallback(next,info.message))
    next.device.addEventListener('uncapturederror',e=>fallback(next,e.error.message))
    next.device.pushErrorScope('validation')
   }else if(next instanceof SilkGL)c.addEventListener('webglcontextlost',()=>fallback(next,'WebGL lost'))
   resize();reload();Object.assign(f,camera(yaw,pitch))
   next.pose(skirt.disp,life.pose);next.render(uniforms(),f)
   if(next instanceof SilkGPU){
    const err=await next.device.popErrorScope();if(err)throw Error(err.message)
   }
   if(next instanceof SilkGL&&next.gl.getError()!==next.gl.NO_ERROR)throw Error('GL draw')
   if(gen!==generation)return
   time=acc=queued=firstFrame=lastFrame=0;run=true;$('#loading').hidden=true
   requestAnimationFrame(tick);return
  }catch(err){console.warn('Silk',next.name,err);if(next instanceof SilkGPU)next.device?.destroy()}
 }
 $('#loading p').textContent='Не удалось загрузить сцену'
}
initButtons();reset();start(location.hash==='#webgl'?1:location.hash==='#cpu'?2:0)
