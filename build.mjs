import {build} from 'esbuild'
import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises'
await mkdir('dist',{recursive:true})
const html=await readFile('index.html','utf8'),css=await readFile('studio.css','utf8')
await build({entryPoints:['src/main.ts'],format:'iife',target:'es2022',bundle:true,loader:{'.wgsl':'text','.bin':'binary','.webp':'binary'},outfile:'dist/app.js'})
await copyFile('studio.css','dist/studio.css')
await writeFile('dist/index.html',html)
const code=await readFile('dist/app.js','utf8')
await writeFile('Silk-2.html',html.replace('<link rel="stylesheet" href="studio.css">',()=>'<style>'+css+'</style>')
 .replace('<script src="app.js"></script>',()=>'<script>'+code.replaceAll('</script','<\\/script')+'</script>'))
