import {createHash} from 'node:crypto'
import {build} from 'esbuild'
import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises'
await mkdir('dist/assets',{recursive:true});await mkdir('dist/icons',{recursive:true})
const release=JSON.parse(await readFile('package.json','utf8')).version.split('.').slice(0,2).join('.')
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
// Installable app: manifest, icons and the offline service worker.
for(const name of ['manifest.webmanifest','sw.js'])await copyFile(name,'dist/'+name)
for(const name of ['icon-192.png','icon-512.png','icon-maskable.png','apple-touch-icon.png'])await copyFile('icons/'+name,'dist/icons/'+name)
const code=await readFile('dist/app.js','utf8')
const version=hash(code+css)
await writeFile('dist/index.html',html.replace('href="studio.css"','href="studio.css?v='+version+'"').replace('src="app.js"','src="app.js?v='+version+'"'))
// Single-file build with everything inside, for opening without a server.
const single=(await build({...common,entryPoints:['src/standalone.ts'],write:false})).outputFiles[0].text
// A file opened from disk cannot be installed: the manifest and icon links go.
await writeFile('Silk-'+release+'.html',html.replace(/<link rel="(manifest|apple-touch-icon)"[^>]*>\n/g,'').replace('<link rel="stylesheet" href="studio.css">',()=>'<style>'+css+'</style>')
 .replace('<script src="app.js"></script>',()=>'<script>'+single.replaceAll('</script','<\\/script')+'</script>'))
