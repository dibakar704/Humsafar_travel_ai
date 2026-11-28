import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {processPlan,mapResponse} from './src/planner.js';
const root=resolve('public');
const portArg=process.argv.indexOf('--port');
const port=Number(process.env.PORT||(portArg>=0?process.argv[portArg+1]:5173));
const types={'.html':'text/html','.css':'text/css','.js':'text/javascript','.jpg':'image/jpeg','.json':'application/json','.png':'image/png','.webp':'image/webp'};
http.createServer(async(req,res)=>{
 try{const url=new URL(req.url,'http://localhost');let response;
 if(url.pathname==='/api/plan'){let chunks=[];for await(const part of req)chunks.push(part);response=await processPlan(new Request(url,{method:req.method,body:['GET','HEAD'].includes(req.method)?undefined:Buffer.concat(chunks)}),process.env)}
 else if(url.pathname==='/api/map')response=mapResponse(new Request(url),process.env);
 else{let file=resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));if(!file.startsWith(root+sep))throw Error();response=new Response(await readFile(file),{headers:{'Content-Type':types[extname(file)]||'application/octet-stream'}})}
 res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()))
 }catch{res.writeHead(404);res.end('Not found')}
}).listen(port,'0.0.0.0',()=>console.log('HumsafarAI listening on port '+port));
