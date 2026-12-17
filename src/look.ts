import {N,min,max} from './base'
import type {Groom} from './groom'
// Haircut and dye in the share link. The cut is kept per guide; the dye per lock (72
// locks, fringe apart) at 16 points along it, 6 bits per channel. The bytes are
// compressed when the browser can, and written in base64url.
export type Hair={cut:Uint8Array|null;tint:Uint8Array|null}
const LOCKS=72,BUNDLES=LOCKS*2,SAMPLES=16,RAW=128
const sample=(s:number)=>Math.round(s*(N-1)/(SAMPLES-1))
async function squeeze(bytes:Uint8Array,how:'compress'|'decompress'){
 const Kind=how==='compress'?globalThis.CompressionStream:globalThis.DecompressionStream
 if(!Kind)return null
 const stream=new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new Kind('deflate-raw'))
 return new Uint8Array(await new Response(stream).arrayBuffer())
}
function base64(bytes:Uint8Array){
 let s='';for(const b of bytes)s+=String.fromCharCode(b)
 return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
}
function unbase64(text:string){
 const s=atob(text.replace(/-/g,'+').replace(/_/g,'/'))
 return Uint8Array.from(s,c=>c.charCodeAt(0))
}
export function capture(g:Groom):Hair{
 const cut=g.cut.some(v=>v<1)?Uint8Array.from(g.cut,v=>Math.round(v*255)):null
 let tint:Uint8Array|null=null
 for(let k=3;k<g.tint.length;k+=4)if(g.tint[k]){tint=new Uint8Array(BUNDLES*SAMPLES*3);break}
 if(tint){
  // Colour weighted by strength; strength halfway between the mean and the strongest
  // guide, so a stroke over the front layer of a lock still reads after the trip.
  const sum=new Float32Array(BUNDLES*SAMPLES*5)
  for(let i=0;i<g.count;i++){
   const b=(i%LOCKS)*2+(g.attrs[4*i]>1.5?1:0)
   for(let s=0;s<SAMPLES;s++){
    const k=(i*N+sample(s))*4,a=g.tint[k+3]/255,o=(b*SAMPLES+s)*5
    sum[o]+=g.tint[k]*a;sum[o+1]+=g.tint[k+1]*a;sum[o+2]+=g.tint[k+2]*a;sum[o+3]+=a;sum[o+4]=max(sum[o+4],a)
   }
  }
  const guides=new Float32Array(BUNDLES)
  for(let i=0;i<g.count;i++)guides[(i%LOCKS)*2+(g.attrs[4*i]>1.5?1:0)]++
  for(let q=0;q<BUNDLES*SAMPLES;q++){
   const o=q*5,a=sum[o+3];if(!a)continue
   const strength=(a/guides[q/SAMPLES|0]+sum[o+4])/2
   const r=sum[o]/a>>2,gr=sum[o+1]/a>>2,bl=sum[o+2]/a>>2,al=min(63,Math.round(strength*63))
   const v=r<<18|gr<<12|bl<<6|al
   tint[q*3]=v>>16;tint[q*3+1]=v>>8&255;tint[q*3+2]=v&255
  }
 }
 return {cut,tint}
}
export async function encode(hair:Hair){
 if(!hair.cut&&!hair.tint)return ''
 const parts:Uint8Array[]=[Uint8Array.of(1,(hair.cut?1:0)|(hair.tint?2:0))]
 if(hair.cut)parts.push(Uint8Array.of(hair.cut.length&255,hair.cut.length>>8),hair.cut)
 if(hair.tint)parts.push(hair.tint)
 const bytes=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let at=0
 for(const p of parts){bytes.set(p,at);at+=p.length}
 const packed=await squeeze(bytes,'compress').catch(()=>null)
 return packed?base64(packed):base64(Uint8Array.of(RAW,...bytes))
}
export async function decode(text:string):Promise<Hair|null>{
 try{
  let bytes=unbase64(text)
  if(bytes[0]===RAW)bytes=bytes.subarray(1)
  else{const open=await squeeze(bytes,'decompress');if(!open)return null;bytes=open}
  if(bytes[0]!==1)return null
  let at=2,cut:Uint8Array|null=null,tint:Uint8Array|null=null
  if(bytes[1]&1){const n=bytes[at]|bytes[at+1]<<8;at+=2;cut=bytes.slice(at,at+n);at+=n;if(cut.length!==n||!n)return null}
  if(bytes[1]&2){tint=bytes.slice(at,at+BUNDLES*SAMPLES*3);if(tint.length!==BUNDLES*SAMPLES*3)return null}
  return {cut,tint}
 }catch{return null}
}
// Guides past the stored count take the guide of the same lock: counts are multiples of 72.
export function restore(g:Groom,hair:Hair){
 if(hair.cut)for(let i=0;i<g.count;i++)g.cut[i]=Math.max(18/63,hair.cut[i%hair.cut.length]/255)
 if(hair.tint){
  const T=hair.tint,at=(q:number)=>T[q*3]<<16|T[q*3+1]<<8|T[q*3+2]
  for(let i=0;i<g.count;i++){
   const b=(i%LOCKS)*2+(g.attrs[4*i]>1.5?1:0)
   for(let j=0;j<N;j++){
    const x=j*(SAMPLES-1)/(N-1),s=Math.floor(x),f=x-s,s1=min(SAMPLES-1,s+1)
    const v0=at(b*SAMPLES+s),v1=at(b*SAMPLES+s1),a0=(v0&63)/63,a1=(v1&63)/63,a=a0+(a1-a0)*f,k=(i*N+j)*4
    if(a<.01){g.tint.fill(0,k,k+4);continue}
    for(let c=0;c<3;c++){
     const sh=18-6*c,c0=(v0>>sh&63)*4.05,c1=(v1>>sh&63)*4.05
     g.tint[k+c]=Math.round((c0*a0*(1-f)+c1*a1*f)/(a0*(1-f)+a1*f))
    }
    g.tint[k+3]=Math.round(a*255)
   }
  }
 }
}
