// Silk works offline after the first visit. Files with a version in the address
// (?v=…) never change: they come from the cache, and an older version of the same file
// is dropped. The page itself is asked from the network first, so a new release shows
// up on the next start; without a network the last saved page opens.
const CACHE='silk'
const PAGE=new URL('./',self.registration.scope).href
self.addEventListener('install',()=>self.skipWaiting())
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
self.addEventListener('message',e=>{if(Array.isArray(e.data?.cache))e.waitUntil(keep(e.data.cache))})
async function keep(list){
 const cache=await caches.open(CACHE)
 for(const href of list){
  const url=new URL(href,self.registration.scope)
  if(url.origin!==location.origin)continue
  const key=url.href===PAGE||url.pathname===new URL(PAGE).pathname+'index.html'?PAGE:url.href
  if(await cache.match(key))continue
  try{const res=await fetch(url,{cache:'no-cache'});if(res.ok)await store(cache,key,url,res)}catch{/* Offline already: the next visit tries again. */}
 }
}
async function store(cache,key,url,res){
 if(url.searchParams.has('v'))for(const k of await cache.keys())if(new URL(k.url).pathname===url.pathname)await cache.delete(k)
 await cache.put(key,res)
}
self.addEventListener('fetch',e=>{
 const r=e.request,url=new URL(r.url)
 if(r.method!=='GET'||url.origin!==location.origin)return
 e.respondWith(answer(r,url))
})
async function answer(r,url){
 const cache=await caches.open(CACHE)
 if(url.searchParams.has('v')){
  const hit=await cache.match(r)
  if(hit)return hit
  const res=await fetch(r)
  if(res.ok)await store(cache,r,url,res.clone())
  return res
 }
 const key=r.mode==='navigate'?PAGE:r
 try{
  const res=await fetch(r)
  if(res.ok)await cache.put(key,res.clone())
  return res
 }catch(err){
  const hit=await cache.match(key)
  if(hit)return hit
  throw err
 }
}
