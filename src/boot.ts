import {provide} from './model'
// Site build: the model and textures are separate cacheable files, loaded in
// parallel with a progress line on the loading screen.
declare const SILK_ASSETS:Record<string,string>
const names=['girl.bin','girl.webp','fabric.webp'],got=names.map(()=>0),total=names.map(()=>0)
const line=document.querySelector('#loading p')
function show(){
 const all=total.reduce((a,b)=>a+b,0)
 if(line&&all)line.textContent='Загрузка модели '+Math.min(99,Math.round(100*got.reduce((a,b)=>a+b,0)/all))+' %'
}
async function load(name:string,i:number){
 const res=await fetch('assets/'+name+'?v='+SILK_ASSETS[name])
 if(!res.ok||!res.body)throw Error(name+' '+res.status)
 total[i]=Number(res.headers.get('content-length'))||0
 const reader=res.body.getReader(),parts:Uint8Array[]=[]
 for(;;){const {done,value}=await reader.read();if(done)break;parts.push(value);got[i]+=value.length;show()}
 const out=new Uint8Array(got[i]);let at=0;for(const p of parts){out.set(p,at);at+=p.length}
 return out
}
// Installed app and offline start: the service worker caches what the page loads.
// The first visit is not served by the worker yet: it is handed the list of files.
if(navigator.serviceWorker&&(location.protocol==='https:'||['localhost','127.0.0.1'].includes(location.hostname))){
 const files=['./',...names.map(n=>'assets/'+n+'?v='+SILK_ASSETS[n]),
  ...Array.from(document.querySelectorAll('script[src],link[href]'),e=>e.getAttribute('src')??e.getAttribute('href')??'').filter(u=>u&&!u.startsWith('data:'))]
 navigator.serviceWorker.register('sw.js').then(()=>navigator.serviceWorker.ready).then(r=>r.active?.postMessage({cache:files}))
  .catch(err=>console.warn('Silk','offline',err))
}
Promise.all(names.map(load)).then(([data,image,fabric])=>{
 if(line)line.textContent='Подготовка прядей…'
 provide({data,image,fabric});return import('./main')
}).catch(err=>{console.error('Silk',err);if(line)line.textContent='Не удалось загрузить модель'})
