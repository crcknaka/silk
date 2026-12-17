import {shades,dyes,lights,levels,PI,sin,cos,min,max,abs,hypot,sat,unit,camera,mix,V} from './base'
import {groom} from './groom'
import {frame,Frame} from './physics'
import {portrait,textures,eyeball} from './model'
import {Life,Skirt,blouseHem} from './life'
import {Salon,defaults,localPoint} from './salon'
import {Jewels} from './jewels'
import {Trim} from './trim'
import {Sound} from './sound'
import {capture,encode,decode,restore,type Hair} from './look'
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
const mesh=portrait(),skirt=new Skirt(mesh),f=frame(),hem=blouseHem(mesh),eye=eyeball(mesh)
const skull=scalpFit(mesh),shell=bodyShell(mesh),jewels=new Jewels(mesh),settings={...defaults}
const trim=new Trim(),sound=new Sound()
let salon:Salon|undefined,tie=0,bang=0,dye=4,ironMode=1,cutFrom=[0,0],shapeKey='',headX=0,headY=0,turnX=0,turnY=0,vx=0,vy=0
let life=new Life(hem)
let engine:SilkGPU|SilkGL|SilkCPU
let canvas=$<HTMLCanvasElement>('#hair')
const vec=new Float32Array(56)
let dyn=1,hz=0,calm=0,hold=0,tried:[number,number]|null=null,wetFrame=0,width=0,height=0,ratio=1,scale=1,focusY=0,zoom=100,pan=0
let light=0,tone=2,style=1,quality=small.matches?0:1,auto=false,paused=false
let yaw=-.19,pitch=.076,aim:number|null=null,shake=-1
let hintId:number,toastId:number,dirty=true,rebuild=true,needsSize=true,sleep=0
let run=false,saving=false,gen=0
const levelsGL=[{g:144,f:36},{g:216,f:48},{g:288,f:58},{g:360,f:64}]
const levelsCPU=[{g:144,f:16},{g:144,f:23},{g:216,f:22},{g:216,f:30}]
const cuts=[{name:'Гладкие',cm:62,curl:4,vol:45,layers:.12},{name:'Волны',cm:56,curl:72,vol:64,layers:.32},{name:'Локоны',cm:49,curl:100,vol:87,layers:.52}]
const instructions=['Потяните прядь и отпустите','Ведите по волосам от корней к концам','Зажмите и ведите в сторону потока','Потяните, чтобы повернуть камеру',
 'Ведите в сторону или вверх и отпустите','Зажмите, чтобы намочить прядь',
 'Ведите в сторону потока, задержитесь для сушки','Нажмите на прядь или на заколку, чтобы снять её',
 'Проведите поперёк прядей, чтобы отрезать концы','Ведите по волосам, чтобы нанести краску','Ведите по пряди или задержитесь на ней']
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
 style=i;remember();salon?.regrow();const p=cuts[i];select('#looks button',i)
 setValue('length',p.cm);setValue('volume',p.vol);setValue('curl',p.curl);rebuild=true;wake()
}
function applyColor(i:number){tone=i;remember();select('#swatches button',i);$('#tintName').textContent=shades[i][0];dirty=true}
function applyLight(i:number){light=i;remember();select('#presets button',i);setValue('azimuth',0);dirty=true}
function applyQuality(i:number){quality=i;select('#quality button',i);rebuild=needsSize=true;wake()}
function tab(index:number){
 ;['groom','styling','lighting'].forEach((id,i)=>$('#'+id).hidden=i!==index)
 select('nav button',index)
}
function undoStroke(){
 if(salon?.undo()){updateStyle();remember();note('Действие отменено')}
}
function updateStyle(accessories=false){
 if(!salon)return
 engine.style(salon.g)
 button('#regrow').disabled=!salon.trimmed;button('#washDye').disabled=!salon.dyed
 if(accessories){
  showJewels()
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
// Clips on the head and those falling with cut ends. The falling ones are moved into
// the portrait's space, which the renderers turn with the head.
let airborne=false
function showJewels(){
 if(!salon)return
 const falling=trim.carried().map(c=>{
  const centre=localPoint(c.centre,f),at=(v:V)=>{const b=localPoint([c.centre[0]+v[0],c.centre[1]+v[1],c.centre[2]+v[2]],f);return [b[0]-centre[0],b[1]-centre[1],b[2]-centre[2]] as V}
  return {centre,along:at(c.along),normal:at(c.normal)}
 })
 airborne=falling.length>0
 const v=jewels.update(tie,salon.clips,falling)
 if(!(engine instanceof SilkCPU))engine.jewels(v)
}
function positions(){return engine instanceof SilkGPU?engine.sample:engine.sim.pos}
function pin(){
 if(!salon||!run)return
 const before=salon.clips.length
 note(salon.pin(positions(),f));updateStyle(true)
 if(salon.clips.length!==before){sound.clip(salon.clips.length<before);buzz(12)}
}
function setTie(n:number){
 tie=n;remember();select('#ties button',n);input('part').disabled=!!n
 $('#partControl').hidden=!!n
 rebuild=true;wake()
}
function setBang(n:number){bang=n;remember();select('#bangs button',n);rebuild=true;wake()}
function setDye(n:number){
 dye=n;select('#dyes button',n);$('#dyeName').textContent=dyes[n]?.[0]??'Смыть'
 const c=dyes[n];brush.style.setProperty('--dye',c?'rgb('+c.slice(1).join(',')+')':'#f6f2ec')
}
function dyeColour(){const c=dyes[dye];return c?[c[1],c[2],c[3]]:null}
function tint(part:'roots'|'ends'|null){
 if(!salon)return
 salon.checkpoint();salon.tone(part,dyeColour());updateStyle();remember()
 note(part?(dye<dyes.length?'Краска нанесена: ':'Краска смыта: ')+(part==='roots'?'корни':'концы'):'Краска смыта')
}
function buzz(ms:number){if(sound.on&&matchMedia('(pointer:coarse)').matches)navigator.vibrate?.(ms)}
function setSound(on:boolean){
 sound.toggle(on);const b=$('#sound')
 icon(b,on?'soundOn':'soundOff');press(b,on);b.title=(on?'Выключить звук':'Включить звук')+' (M)';b.setAttribute('aria-label',b.title)
 try{localStorage.setItem('silk-sound',on?'1':'0')}catch{/* Storage can be blocked: the choice lasts for the session. */}
}
// The scissors cut along the path of the pointer, the ends fall.
function snip(to:number[]){
 if(!salon)return
 const ends=salon.snip(positions(),f,cutFrom,to);cutFrom=to
 if((ends.length||f.fresh)&&sound.snip(ends.length/90)){
  if(ends.length)buzz(9)
  brush.classList.remove('snip');void brush.offsetWidth;brush.classList.add('snip')
 }
 if(ends.length){
  life.shock=min(1,life.shock+.25);trim.add(ends,salon.g.count);updateStyle(salon.dropped>0);remember()
  if(salon.dropped){sound.clip(true);note(salon.dropped>1?'Заколки упали вместе с прядями':'Заколка упала вместе с прядью')}
 }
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
 dyes.forEach(([n,r,g,b],i)=>{
  const el=mk('#dyes','',()=>{setDye(i);choose(9)});el.title=n;el.setAttribute('aria-label',n)
  el.style.setProperty('--tint','rgb('+[r,g,b].join(',')+')')
 })
 const wash=mk('#dyes','',()=>{setDye(dyes.length);choose(9)});wash.className='wash';wash.title='Смыть';wash.setAttribute('aria-label','Смыть краску кистью')
 setDye(dye)
 ;['Нет','Прямая','Шторка','Набок'].forEach((v,i)=>mk('#bangs',v,()=>{if(i!==bang)setBang(i)}))
 buttons('#irons button').forEach((b,i)=>b.onclick=()=>{ironMode=i?-1:1;select('#irons button',i);$('#ironName').textContent=i?'Прямые пряди':'Локоны';choose(10)})
 $('#dyeRoots').onclick=()=>tint('roots');$('#dyeEnds').onclick=()=>tint('ends');$('#washDye').onclick=()=>tint(null)
 $('#regrow').onclick=()=>{salon?.checkpoint();salon?.regrow();updateStyle();remember();note('Волосы снова полной длины')}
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
 $('#unstyle').onclick=()=>{salon?.checkpoint();salon?.unstyle();updateStyle();note('Следы расчёски, фена и плойки убраны')}
 for(const i of rangeList)i.oninput=()=>{
  label(i);remember()
  if(i.id==='length'&&salon?.trimmed){salon.regrow();remember()}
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
 $('#resetBtn').onclick=()=>{reset();writeLook();note('Исходные настройки восстановлены')}
 $('#focus').onclick=fullscreen
 $('#install').onclick=install
 appInfo()
 $('#sound').onclick=()=>{setSound(!sound.on);sound.wake();sound.tap()}
 let quiet=false;try{quiet=localStorage.getItem('silk-sound')==='0'}catch{/* Same as above. */}
 setSound(!quiet)
 $('#in').onclick=()=>setZoom(zoom+15);$('#out').onclick=()=>setZoom(zoom-15)
 $('#actual').onclick=()=>{pan=0;setZoom(100)}
 $('#info').onclick=()=>{release();guide.showModal()}
 $('#done').onclick=()=>guide.close();guide.onclick=e=>{if(e.target===guide){
  const r=guide.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)guide.close()
 }}
 $('#photo').onclick=snapshot
 $('#share').onclick=()=>{
  const ready=writeLook().then(()=>location.href)
  const done=()=>note('Ссылка на образ скопирована'),fail=()=>note('Скопируйте адрес из строки браузера')
  // A clipboard item can wait for the address: Safari keeps the click's permission then.
  const C=navigator.clipboard,Item=(globalThis as any).ClipboardItem
  if(C?.write&&Item)C.write([new Item({'text/plain':ready.then(t=>new Blob([t],{type:'text/plain'}))})]).then(done,()=>ready.then(t=>C.writeText(t)).then(done,fail))
  else if(C)ready.then(t=>C.writeText(t)).then(done,fail);else fail()
 }
}
// The look lives in the address: form, colour, tie, fringe, light, the sliders that
// differ from their defaults, the haircut and the dye. Wetness, combing and clips stay
// in the session.
const lookSliders=['length','volume','curl','part','highlights','flyaways','spring','wind','power','azimuth']
let lookTimer=0,lookReady=false,lookGen=0,hairLink:Hair|null=null
function remember(){if(lookReady){clearTimeout(lookTimer);lookTimer=window.setTimeout(writeLook,400)}}
async function writeLook(){
 clearTimeout(lookTimer)
 if(typeof history==='undefined'||!history.replaceState)return
 const q=new URLSearchParams(),my=++lookGen
 if(style!==1)q.set('s',String(style));if(tone!==2)q.set('c',String(tone));if(tie)q.set('t',String(tie));if(bang)q.set('b',String(bang));if(light)q.set('l',String(light))
 for(const id of lookSliders){const i=input(id);if(i.value!==i.defaultValue)q.set(id,i.value)}
 const hair=salon&&(salon.trimmed||salon.dyed)?await encode(capture(salon.g)):''
 if(my!==lookGen)return
 if(hair)q.set('h',hair)
 const text=q.toString()
 history.replaceState(null,'',location.pathname+(text?'?'+text:'')+location.hash)
}
function readLook(){
 const q=new URLSearchParams(location.search||'')
 const pick=(k:string,n:number)=>{const v=Number(q.get(k));return q.has(k)&&Number.isInteger(v)&&v>=0&&v<n?v:-1}
 const s=pick('s',cuts.length),c=pick('c',shades.length),t=pick('t',5),b=pick('b',4),l=pick('l',lights.length)
 if(s>=0)applyCut(s);if(c>=0)applyColor(c);if(t>=0)setTie(t);if(b>=0)setBang(b);if(l>=0)applyLight(l)
 for(const id of lookSliders)if(q.has(id)){
  const i=input(id),v=Number(q.get(id))
  if(Number.isFinite(v)){i.value=String(sat(v,+i.min,+i.max));label(i)}
 }
 if(q.has('h'))decode(q.get('h')!).then(hair=>{
  if(!hair)return
  if(salon){restore(salon.g,hair);updateStyle()}else hairLink=hair
 })
 rebuild=true;lookReady=true
}
function reset(){
 release();salon=undefined;hairLink=null;shapeKey='';wetFrame=0;trim.clear();setTie(0);setBang(0);setDye(4);tab(0)
 f.time=f.spin=f.tilt=headX=headY=turnX=turnY=vx=vy=0;shake=-1;aim=null;orbit(false);skirt.reset();life=new Life(hem)
 yaw=-.19;pitch=.076;pan=0;zoom=100;pause(false)
 rangeList.forEach(i=>{i.value=i.defaultValue;label(i)})
 applyCut(1);applyColor(2);applyLight(0);choose(0);applyQuality(quality);needsSize=true
}
function toggleFocus(){
 const active=studio.classList.toggle('focus')
 const b=$('#focus');press(b,active);icon(b,active?'collapse':'expand')
 b.title=(active?'Выйти из полного экрана':'Во весь экран')+' (F)';b.setAttribute('aria-label',b.title)
 if(small.matches)window.scrollTo(0,0)
 needsSize=true;dirty=true
}
// Full screen: the panel hides and, where the browser allows it, the page covers the
// whole screen. iPhone Safari has no such API: there the app from the home screen does it.
const root=document.documentElement as (HTMLElement&{webkitRequestFullscreen?:()=>void})|undefined
const doc=document as Document&{webkitFullscreenElement?:Element;webkitExitFullscreen?:()=>void}
const apple=/iPhone|iPad|iPod/.test(navigator.userAgent??'')||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
const app=matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches||!!(navigator as {standalone?:boolean}).standalone
let offer:(Event&{prompt:()=>Promise<void>;userChoice:Promise<unknown>})|null=null,hinted=false
const isFull=()=>!!(doc.fullscreenElement||doc.webkitFullscreenElement)
function fullscreen(){
 const on=!studio.classList.contains('focus')
 toggleFocus()
 if(app)return
 try{
  if(on&&!isFull()&&root?.requestFullscreen)root.requestFullscreen({navigationUI:'hide'}).catch(()=>{})
  else if(on&&!isFull()&&root?.webkitRequestFullscreen)root.webkitRequestFullscreen()
  else if(!on&&isFull())doc.exitFullscreen?doc.exitFullscreen().catch(()=>{}):doc.webkitExitFullscreen?.()
 }catch{/* The browser refused: the panel is hidden all the same. */}
 if(on&&apple&&small.matches&&!root?.requestFullscreen&&!hinted){hinted=true;note('Без панелей Safari: Поделиться → На экран «Домой»')}
}
for(const type of ['fullscreenchange','webkitfullscreenchange'])document.addEventListener(type,()=>{
 if(!isFull()&&studio.classList.contains('focus'))toggleFocus()
})
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();offer=e as typeof offer;button('#install').hidden=false})
window.addEventListener('appinstalled',()=>{offer=null;button('#install').hidden=true;note('Silk установлен')})
async function install(){
 if(!offer)return
 await offer.prompt();await offer.userChoice.catch(()=>{});offer=null;button('#install').hidden=true
}
function appInfo(){
 const text=$('#appText')
 if(app)text.textContent='Silk открыт как приложение. Кнопка с уголками прячет панель настроек.'
 else if(apple)text.textContent='Кнопка с уголками прячет панель. Чтобы открыть Silk без панелей Safari и без интернета: Поделиться → На экран «Домой».'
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
 icon(brush,['hand','comb','windIcon','orbit','headIcon','waterIcon','dryerIcon','pinIcon','scissorsIcon','paintIcon','ironIcon'][i])
 brush.dataset.mode=String(i)
 if(i===8||i===9)tab(0);else if(i===1||i>=5)tab(1)
 $('#dyeing').hidden=i!==9;$('#ironing').hidden=i!==10
 if(small.matches&&run)note(instructions[i])
 touch.classList.toggle('tool',i!==0&&i!==3);touch.classList.toggle('orbit',i===3)
 select('[data-tool]',i);tip()
}
function setZoom(next:number){zoom=Math.round(sat(next,75,275));if(zoom<=100)pan=0;dirty=true;framing()}
function framing(){
 const top=small.matches?min(54,height*.107):height*.077
 const bottom=small.matches?108:min(150,max(86,height*.162))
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
 ratio=min(3840/width,2800/height,cap)*(engine.name==='Canvas'?1:dyn)
 canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio)
 engine.resize();needsSize=false;framing();dirty=true
}
function reload(){
 const p=(engine.name==='WebGPU'?levels:engine.name==='WebGL 2'?levelsGL:levelsCPU)[quality]
 const g=groom(p.g,{cm:val('length'),volume:val('volume')/100,curl:val('curl')/100,layers:cuts[style].layers,tie,bang,part:val('part')/100},skull,shell)
 const old=salon,key=[style,tie,bang,val('length'),val('volume'),val('curl'),val('part')].join('/')
 salon=new Salon(g)
 if(hairLink&&!old){restore(g,hairLink);hairLink=null}
 if(old){
  if(old.clips.length&&key!==shapeKey)note('Форма изменилась, заколки сняты')
  salon.transfer(old,key===shapeKey)
 }
 shapeKey=key
 engine.load(g,p.f);trim.changed=true;skirt.cover(g.rest);updateStyle(true)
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
 vec.set([life.pose.smile,life.pose.brow,life.pose.shift,val('highlights')/100,hem,val('flyaways')/100,life.pose.part,life.pose.purse,...eye],44)
 return vec
}
let pace=0,moved=0
let pointer:number|null=null,mode='',lastX=0,lastY=0,pinchDist=0,pinchZoom=0
const points=new Map<number,number[]>()
function hideRing(){brush.style.display='none'}
function release(){
 if(f.grab&&f.tool===0)sound.release(pace)
 headX=headY=0;f.grab=f.fresh=false;f.mouse=[5000,5000,0];f.motion=[0,0,0];mode='';pointer=null;points.clear()
 touch.classList.remove('held');hideRing();wake()
}
function ring(x:number,y:number){
 if((!f.grab&&f.tool===0)||mode==='orbit'||mode==='pan'||f.tool===3){hideRing();return}
 const w=f.tool===0?22:f.tool===4||f.tool===7||f.tool===8?48:f.tool>=9?max(24,f.radius*scale*2):sat(f.radius*scale*(f.tool===1?3.1:3.24),42,205)
 if(f.tool===1&&hypot(f.motion[0],f.motion[1])>.1)brush.style.setProperty('--teeth',Math.atan2(f.motion[1],f.motion[0])-Math.PI/2+'rad')
 if(f.tool===6)brush.style.setProperty('--direction',Math.atan2(f.motion[1],f.motion[0])+'rad')
 Object.assign(brush.style,{display:'flex',left:x+'px',top:y+'px',width:w+'px',height:w+'px'})
 brush.querySelector('svg')!.style.display=f.tool===0?'none':'block';brush.classList.toggle('on',f.grab)
}
function setMouse(x:number,y:number){
 f.mouse[0]=(x-width*.5)/scale+focusY*f.right[1]
 f.mouse[1]=(y-height*.5)/scale+focusY*f.down[1]
 f.radius=brushSize()
}
function brushSize(){return f.tool===9?max(val('dab'),9/scale):f.tool===10?max(val('radius')*.6,9/scale):max(val('radius'),16/scale)}
function distance(){const [a,b]=Array.from(points.values());return hypot(a[0]-b[0],a[1]-b[1])}
function local(e:PointerEvent){const r=touch.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]}
// She follows the pointer over the whole window, the panel included. A finger is
// watched for a moment after it lifts.
let watchOff=0
window.addEventListener('pointermove',watch);window.addEventListener('pointerdown',watch)
window.addEventListener('pointerup',e=>{if((e as PointerEvent).pointerType==='touch')watchOff=window.setTimeout(()=>life.watch.on=false,1800)})
document.documentElement?.addEventListener('pointerleave',()=>life.watch.on=false)
function watch(e:PointerEvent){
 clearTimeout(watchOff)
 const r=touch.getBoundingClientRect()
 life.watch.x=(e.clientX-r.left-width*.5)/scale;life.watch.y=(e.clientY-r.top-height*.5)/scale+focusY;life.watch.on=true
}
touch.oncontextmenu=e=>e.preventDefault()
touch.onpointerdown=e=>{
 if(!run)return
 e.preventDefault();touch.setPointerCapture(e.pointerId);sound.wake()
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
  if(f.tool===1||f.tool===5||f.tool===6||f.tool>=8)salon?.checkpoint()
  if(f.tool===5)sound.pump()
  if(f.tool===0)sound.grabHair()
  if(f.tool===10)sound.clamp()
  if(f.tool===8){cutFrom=[f.mouse[0]-9,f.mouse[1]];snip([f.mouse[0]+9,f.mouse[1]]);cutFrom=[f.mouse[0],f.mouse[1]]}
  if(f.tool===9&&salon?.dye(positions(),f,.03,dyeColour())){updateStyle();remember()}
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
 const dx=x-lastX,dy=y-lastY;lastX=x;lastY=y;moved+=hypot(dx,dy)/scale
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
 if(f.grab&&f.tool===8&&hypot(f.mouse[0]-cutFrom[0],f.mouse[1]-cutFrom[1])>2)snip([f.mouse[0],f.mouse[1]])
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
 if(e.code==='KeyR'){reset();writeLook()}
 if(e.code==='KeyF')toggleFocus()
 if(e.code==='KeyM'){setSound(!sound.on);sound.wake();sound.tap()}
 if(e.code==='KeyP'&&f.tool===0&&f.grab)pin()
 if(/^[0-9]$/.test(e.key))choose((+e.key+9)%10)
 if(e.key==='-')choose(10)
 if(e.code==='BracketLeft'||e.code==='BracketRight'){
  const i=input(f.tool===9?'dab':'radius');i.value=String(+i.value+(e.code==='BracketLeft'?-4:4));label(i)
 }
})
function snapshot(){
 if(!run||saving)return
 saving=true
 try{
  if(dyn<1){dyn=1;calm=0;tried=null;resize()}
  engine.render(uniforms(),f)
  const copy=document.createElement('canvas')
  copy.height=canvas.height;copy.width=min(canvas.width,Math.round(canvas.height*.94))
  const ctx=copy.getContext('2d')!
  ctx.drawImage(canvas,-(canvas.width-copy.width)/2,0)
  copy.toBlob(b=>{
   if(!b){note('Не удалось создать снимок');return}
   const link=document.createElement('a');link.download='Silk-3.9-'+cuts[style].name+'-'+val('length')+'.png'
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
  // Dynamic resolution: render fewer pixels while the frame rate is well below
  // the display refresh, then return to full resolution when there is headroom.
  // A step down that does not raise the frame rate is undone: the limit is elsewhere.
  hz=max(hz,fps)
  if(tried){const [was,before]=tried;tried=null;if(fps<before*1.08){dyn=was;hold=20;needsSize=true;return}}
  if(hold>0)hold--
  else if(fps<.72*hz&&dyn>.62){tried=[dyn,fps];dyn=max(.62,dyn*.86);calm=0;needsSize=true}
  else if(fps>=.94*hz&&dyn<1&&++calm>=3){dyn=min(1,dyn*1.08);calm=0;needsSize=true}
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
  pace=mix(pace,moved/dt/120,1-Math.exp(-dt*16));moved=0
  sound.update({tool:f.tool,grab:f.grab&&!paused,speed:pace,power:settings.power,heat:settings.heat,pan:f.mouse[0]<4000?f.mouse[0]/260:0,wet:salon?.wetness??0},dt)
  if(auto&&!guide.open){yaw+=dt*.32;dirty=true}
  if(aim!==null){const d=aim-yaw;yaw+=d*(1-Math.exp(-dt*9));if(abs(d)<.003){yaw=aim;aim=null}dirty=true}
  Object.assign(f,camera(yaw,pitch))
  f.wind=val('wind')/100;f.stiffness=val('spring')/100
  f.radius=brushSize()
  settings.heat=val('heat')/100;settings.power=f.power=val('pressure')/100;settings.hold=val('hold')/100
  // The model is alive while the scene runs: the simulation no longer sleeps.
  if(!paused&&!guide.open){
   if(engine instanceof SilkGPU&&(f.tool===1||f.tool>=5||f.grab&&f.tool===0))engine.capture(now)
   if(salon?.paint(positions(),f,dt,settings))updateStyle()
   if(f.grab&&f.tool===9&&salon?.dye(positions(),f,dt,dyeColour())){updateStyle();remember()}
   if(f.grab&&f.tool===10&&salon?.iron(positions(),f,dt,ironMode))updateStyle()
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
    f.spin=nod+life.pose.sway+life.pose.turn+turnX;f.tilt=turnY+life.pose.nod
    // The skirt picks first; while it is held the hair is not grabbed.
    skirt.step(f)
    const grab=f.grab;if(skirt.held>=0)f.grab=false
    engine.step(uniforms(),f);f.grab=grab
    if(trim.count)trim.step(shell)
    if(trim.clips.length||airborne)showJewels()
    if(!f.grab||(f.tool!==2&&f.tool!==6)){f.motion[0]*=.39;f.motion[1]*=.39}
    f.fresh=false;dirty=true
   }
  }
  if(dirty){
   const u=uniforms()
   engine.fall(trim,trim.count?trim.light(f.right,f.down,f.view,[u[12],u[13],u[14]]):null)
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
initButtons();reset();readLook();start(location.hash==='#webgl'?1:location.hash==='#cpu'?2:0)
