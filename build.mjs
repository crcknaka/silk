import {createHash} from 'node:crypto'
import {build} from 'esbuild'
import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises'
await mkdir('dist/assets',{recursive:true})
const html=await readFile('index.html','utf8'),css=await readFile('studio.css','utf8')
const hash=b=>createHash('sha256').update(b).digest('hex').slice(0,10)
// The site loads the model and textures as separate files: a code change does
// not make visitors download them again.
const assets={}
for(const name of ['girl.bin','girl.webp','fabric.webp']){
 const bytes=await readFile('src/assets/'+name);assets[name]=hash(bytes)
 await writeFile('dist/assets/'+name,bytes)
}
const common={format:'iife',target:'es2022',bundle:true,loader:{'.wgsl':'text','.bin':'binary','.webp':'binary'}}
await build({...common,entryPoints:['src/boot.ts'],define:{SILK_ASSETS:JSON.stringify(assets)},outfile:'dist/app.js'})
await copyFile('studio.css','dist/studio.css')
const code=await readFile('dist/app.js','utf8')
const version=hash(code+css)
await writeFile('dist/index.html',html.replace('href="studio.css"','href="studio.css?v='+version+'"').replace('src="app.js"','src="app.js?v='+version+'"'))
// Single-file build with everything inside, for opening without a server.
const single=(await build({...common,entryPoints:['src/standalone.ts'],write:false})).outputFiles[0].text
await writeFile('Silk-3.7.html',html.replace('<link rel="stylesheet" href="studio.css">',()=>'<style>'+css+'</style>')
 .replace('<script src="app.js"></script>',()=>'<script>'+single.replaceAll('</script','<\\/script')+'</script>'))
