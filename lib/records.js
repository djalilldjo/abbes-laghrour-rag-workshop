import { randomUUID } from 'node:crypto';
import { readPrivateBlob } from './private-blob.js';

import { put,del,BlobPreconditionFailedError } from '@vercel/blob';
import { readFile,mkdir,writeFile,rename,unlink } from 'node:fs/promises';
const local=process.env.LOCAL_WORKSHOP==='1'&&!process.env.VERCEL;
const file=key=>'.local/'+key+'.json';
const path=key=>'workshop/'+key+'.json';
export async function read(key){
  if(local){
    try {return {data:JSON.parse(await readFile(file(key),'utf8'))};}
    catch(e){if(e.code!=='ENOENT')throw e;return {};}
  }
  return (await readPrivateBlob(path(key)))||{};
}
export async function write(key,data,etag){
  if(local){
    await mkdir('.local',{recursive:true});
    const tmp=file(key)+'.'+randomUUID()+'.tmp';
    await writeFile(tmp,JSON.stringify(data),{mode:0o600});
    await rename(tmp,file(key));
    return true;
  }
  try{
    await put(path(key),JSON.stringify(data),{
      access:'private',addRandomSuffix:false,contentType:'application/json',
      ...(etag?{allowOverwrite:true,ifMatch:etag}:{allowOverwrite:false})
    });
    return true;
  }catch(e){
    if(e instanceof BlobPreconditionFailedError || e.message.includes('already exists'))return false;
    throw e;
  }
}
export async function remove(key){
  if(!local)return del(path(key));
  try{await unlink(file(key));}catch(e){if(e.code!=='ENOENT')throw e;}
}
