import {createReadStream} from 'node:fs'
const content={html:'text/html;charset=UTF-8',js:'application/javascript;charset=UTF-8',glb:'model/gltf-binary',jpg:'image/jpeg',png:'image/png'}
const routes=new Map(['index.html','game.js','camp.glb','Finn.glb','Eira.glb'].map(n=>['/'+n,'../Rehearsal/'+n]))
routes.set('/','../Rehearsal/index.html')
for(const model of ['Finn','Eira'])for(const file of ['BaseColor.jpg','Normal.png','ORM.jpg']){
 const id=model+'/'+file
 routes.set('/'+id,'../SourceArt/'+id)
}
export function serveLocal(req,res){
 const host='127.0.0.1:'+req.socket.localPort
 if(req.headers.host!==host||req.headers.origin&&req.headers.origin!=='http://'+host){res.writeHead(403);res.end();return true}
 if(req.method!=='GET'||req.url==='/health'||req.url.startsWith('/v1/'))return false
 const path=routes.get(req.url)
 if(!path){res.writeHead(404);res.end();return true}
 res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'")
 res.setHeader('Referrer-Policy','no-referrer')
 res.setHeader('Content-Type',content[path.split('.').at(-1)])
 createReadStream(new URL(path,import.meta.url)).on('error',()=>{res.writeHead(404);res.end()}).pipe(res)
 return true
}

