import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {randomBytes} from 'node:crypto';
import {configuration} from '../lib/passwords.js';

if (process.env.VERCEL) throw Error('Local development only');
process.env.LOCAL_WORKSHOP='1';
const supplied=process.env.LOCAL_ADMIN_PASSWORD;
const password=supplied||randomBytes(18).toString('base64url');
process.env.WORKSHOP_CONFIG=JSON.stringify(await configuration(password));
const {default: handler}=await import('../api/workshop.js');
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.svg':'image/svg+xml','.pdf':'application/pdf','.woff2':'font/woff2','.ipynb':'application/octet-stream','.zip':'application/zip'};
const root=resolve('public');
const {headers}=JSON.parse(await readFile('vercel.json','utf8'));
const server=createServer(async(req,res)=>{
  try{
    for(const {key,value} of headers[0].headers) res.setHeader(key,value);
    const url=new URL(req.url,'http://localhost');
    if(url.pathname==='/api/workshop'){
      let data='';
      req.setEncoding('utf8');
      for await (const part of req){ data+=part;if(data.length>410000)throw Error('too large');}
      req.body=data?JSON.parse(data):{};
      return await handler(req,res);
    }
    const file=resolve(root,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)));
    if(!file.startsWith(root+sep)) throw Error('not found');
    const content=await readFile(file);
    res.setHeader('content-type',extname(file)==='.mjs'?'text/javascript':types[extname(file)]||'text/plain');
    res.end(content);
  }catch {res.statusCode=404;res.end('Not found');}
});
server.listen(Number(process.env.PORT||3000),'127.0.0.1',()=>{
  console.log('Local workshop http://127.0.0.1:'+server.address().port);
  if(!supplied)console.log('Local admin password for this session only', password);
});
