import {rootShade} from './contact'
// The model and textures arrive from outside: fetched as files on the site
// (boot.ts), or embedded in the single-file build and the tests (embedded.ts).
export type Assets={data:Uint8Array,image:Uint8Array,fabric:Uint8Array}
let data:Uint8Array=new Uint8Array(0),image:Uint8Array=new Uint8Array(0),fabric:Uint8Array=new Uint8Array(0)
export function provide(a:Assets){({data,image,fabric}=a)}
// The portrait is a posed MPFB2 (MakeHuman, CC0) character, exported by tools/model.
// Units are millimetres, Y down, the face looks toward -Z. Each vertex holds position,
// normal, a colour baked from the atlas and a material: 0 skin, 1 alpha-tested card, 2 teeth,
// 3 cloth, 4 eyes, 5 skirt. Textured materials read the atlas through uvs.
// anim holds per-vertex motion data, by its w: 1 blink offset, 2 eye pivot, 3 skirt grid cell,
// 4 smile offset, 5 raised-brow offset. talk holds the offsets of parted and pressed lips. Material 7 is the shorts under the skirt.
export interface Mesh {vertices:Float32Array;indices:Uint32Array;uvs:Float32Array;anim:Float32Array;talk:Float32Array;atlas:ImageBitmap[]|null;fabric:ImageBitmap[]|null}
export function portrait():Mesh{
 const view=new DataView(data.buffer,data.byteOffset,data.byteLength)
 if(view.getUint32(0,true)!==0x4b4c4953)throw Error('Not a Silk model')
 const count=view.getUint32(8,true),size=view.getUint32(12,true)
 let at=data.byteOffset+16
 function take<T>(Kind:{new(b:ArrayBuffer):T},bytes:number){
  const part=new Kind(data.buffer.slice(at,at+bytes) as ArrayBuffer);at+=Math.ceil(bytes/4)*4;return part
 }
 const pos=take(Int16Array,count*6),nor=take(Int8Array,count*3),uv=take(Uint16Array,count*4),col=take(Uint8Array,count*4)
 const indices=take(Uint32Array,size*4)
 const anim=new Float32Array(count*4)
 if(view.getUint32(4,true)>=2){
  const moving=new DataView(data.buffer,at,4).getUint32(0,true);at+=4
  const ids=take(Uint32Array,moving*4),offsets=take(Int16Array,moving*6)
  ids.forEach((v,i)=>anim.set([offsets[i*3]/16,offsets[i*3+1]/16,offsets[i*3+2]/16,1],v*4))
 }
 // Version 3: smile (4) and raised brows (5). The lids keep the blink.
 if(view.getUint32(4,true)>=3)for(const kind of [4,5]){
  const moving=new DataView(data.buffer,at,4).getUint32(0,true);at+=4
  const ids=take(Uint32Array,moving*4),offsets=take(Int16Array,moving*6)
  ids.forEach((v,i)=>{
   const x=offsets[i*3]/16,y=offsets[i*3+1]/16,z=offsets[i*3+2]/16
   // Skin under the hair keeps still: its motion channel holds the follicles.
   const hidden=rootShade(pos[v*3]/16,pos[v*3+1]/16,pos[v*3+2]/16)>.02
   if(!hidden&&!anim[v*4+3]&&Math.hypot(x,y,z)>.25)anim.set([x,y,z,kind],v*4)
  })
 }
 // Version 4: parted lips and pressed lips, six floats per vertex.
 const talk=new Float32Array(count*6)
 if(view.getUint32(4,true)>=4)for(const slot of [0,3]){
  const moving=new DataView(data.buffer,at,4).getUint32(0,true);at+=4
  const ids=take(Uint32Array,moving*4),offsets=take(Int16Array,moving*6)
  ids.forEach((v,i)=>talk.set([offsets[i*3]/16,offsets[i*3+1]/16,offsets[i*3+2]/16],v*6+slot))
 }
 const vertices=new Float32Array(count*10),uvs=new Float32Array(count*2)
 for(let i=0;i<count;i++){
  const k=i*10
  for(let c=0;c<3;c++){vertices[k+c]=pos[i*3+c]/16;vertices[k+3+c]=nor[i*3+c]/127;vertices[k+6+c]=col[i*4+c]/255}
  vertices[k+9]=col[i*4+3]
  // Static skin vertices keep the follicle coverage in an unused motion channel.
  if(!vertices[k+9]&&!anim[4*i+3])anim[4*i]=rootShade(vertices[k],vertices[k+1],vertices[k+2])
  uvs[i*2]=uv[i*2]/65535;uvs[i*2+1]=uv[i*2+1]/65535
 }
 // Eyes turn around the centre of each eyeball.
 for(const side of [-1,1]){
  const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9]
  for(let i=0;i<count;i++)if(vertices[i*10+9]===4&&Math.sign(vertices[i*10])===side)for(let c=0;c<3;c++){
   lo[c]=Math.min(lo[c],vertices[i*10+c]);hi[c]=Math.max(hi[c],vertices[i*10+c])
  }
  for(let i=0;i<count;i++)if(vertices[i*10+9]===4&&Math.sign(vertices[i*10])===side)anim.set([(lo[0]+hi[0])/2,(lo[1]+hi[1])/2,(lo[2]+hi[2])/2,2],i*4)
 }
 return {vertices,indices,uvs,anim,talk,atlas:null,fabric:null}
}
// Centre (left side, x > 0) and radius of the eyeball, for the wet lid rim.
export function eyeball(mesh:Mesh){
 const V=mesh.vertices,A=mesh.anim;let c=[0,0,0],r=0,n=0
 for(let i=0;i<V.length/10;i++)if(V[i*10+9]===4&&V[i*10]>0){
  c=[A[i*4],A[i*4+1],A[i*4+2]];r+=Math.hypot(V[i*10]-c[0],V[i*10+1]-c[1],V[i*10+2]-c[2]);n++
 }
 return [c[0],c[1],c[2],n?r/n:0]
}
// Decodes the atlas, the fabric detail and their mip chains. Without image decoding
// (Node, old browsers) the renderers fall back to the baked vertex colours.
async function decode(bytes:Uint8Array){
 const first=await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>],{type:'image/webp'}),{premultiplyAlpha:'none'})
 const levels=[first];let w=first.width,h=first.height
 while(w>1||h>1){
  w=Math.max(1,w>>1);h=Math.max(1,h>>1)
  levels.push(await createImageBitmap(first,{resizeWidth:w,resizeHeight:h,resizeQuality:'high',premultiplyAlpha:'none'}))
 }
 return levels
}
export async function textures(mesh:Mesh){
 if(mesh.atlas||typeof createImageBitmap!=='function')return mesh
 try{[mesh.atlas,mesh.fabric]=await Promise.all([decode(image),decode(fabric)])}
 catch(err){console.warn('Silk','textures',err);mesh.atlas=mesh.fabric=null}
 return mesh
}
