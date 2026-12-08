import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const base = new URL('./',import.meta.url);
const snapshot = JSON.parse(await readFile(new URL('api-data.json',base),'utf8'));
const files: Record<string,string> = {'/':'index.html','/index.html':'index.html','/app.js':'app.js','/style.css':'style.css'};
const mime: Record<string,string> = {'index.html':'text/html; charset=utf-8','app.js':'text/javascript; charset=utf-8','style.css':'text/css; charset=utf-8'};
createServer(async(req,res)=>{
 const path=new URL(req.url||'/', 'http://localhost').pathname;
 const json=(data:unknown,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
 if(req.method!=='GET')return json({error:'Read-only demo'},405);
 if(path==='/api/v1/boards')return json(snapshot.boards.map((slug:string)=>({slug})));
 const id=path.match(/^\/api\/v1\/threads\/(\d+)$/);
 if(id){const thread=snapshot.posts.find((p:{id:number})=>p.id===Number(id[1]));return thread?json({thread,posts:thread.replies}):json({error:'Thread not found'},404);}
 if(files[path]){res.writeHead(200,{'Content-Type':mime[files[path]]});res.end(await readFile(new URL(files[path],base)));return;}
 json({error:'Not found'},404);
}).listen(3000,'127.0.0.1',()=>console.log('IIT Board demo: http://localhost:3000'));
