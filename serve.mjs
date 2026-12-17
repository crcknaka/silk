import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
const files={'/index.html':'text/html; charset=utf-8','/app.js':'text/javascript; charset=utf-8','/studio.css':'text/css; charset=utf-8',
 '/assets/girl.bin':'application/octet-stream','/assets/girl.webp':'image/webp','/assets/fabric.webp':'image/webp'}
const port=Number(process.env.PORT)||5194
createServer(async(req,res)=>{
 let path=new URL(req.url,'http://localhost').pathname
 if(path==='/')path='/index.html'
 if(!Object.hasOwn(files,path)){res.writeHead(404);res.end();return}
 try{
  const body=await readFile(new URL('./dist'+path,import.meta.url))
  res.writeHead(200,{'Content-Type':files[path],'Content-Length':body.length,'Cache-Control':'no-cache'});res.end(body)
 }catch{res.writeHead(500);res.end('Run npm run build first')}
}).listen(port,'127.0.0.1',()=>console.log('Silk 3.6    http://127.0.0.1:'+port+'/'))
