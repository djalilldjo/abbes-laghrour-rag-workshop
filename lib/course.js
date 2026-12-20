import { randomUUID } from 'node:crypto';
import { get,put,del,BlobPreconditionFailedError } from '@vercel/blob';
import { readFile,mkdir,writeFile,rename,unlink } from 'node:fs/promises';
const local=process.env.LOCAL_WORKSHOP==='1'&&!process.env.VERCEL;
const settingsKey='certificate-settings';
const progressKey=id=>'progress-'+id;
const file=key=>'.local/'+key+'.json';
const path=key=>'workshop/'+key+'.json';
export const defaults={
  university:'Abbès Laghrour University, Khenchela', lab:'',
  title:'Build a PDF Chatbot with Retrieval-Augmented Generation',
  universityLogo:'',labLogo:'',signer1:'',role1:'',signer2:'',role2:''
};
async function read(key){
  if(local){
    try {return {data:JSON.parse(await readFile(file(key),'utf8'))};}
    catch(e){if(e.code!=='ENOENT')throw e;return {};}
  }
  const result=await get(path(key),{access:'private',useCache:false});
  if(!result)return {};
  return {data:await new Response(result.stream).json(),etag:result.blob.etag};
}
async function write(key,data,etag){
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
export async function removeProgress(id){
  const key=progressKey(id);
  if(!local)return del(path(key));
  try{await unlink(file(key));}catch(e){if(e.code!=='ENOENT')throw e;}
}
export function validateName(value){
  return typeof value==='string'&&value.trim().length>0&&value.length<=120&&!/[\p{Cc}\p{Cf}]/u.test(value);
}
function settings(input){
  const result={};
  for(const k of Object.keys(defaults)){
    const v=input?.[k];
    if(typeof v!=='string')return null;
    if(k.endsWith('Logo')){
      if(v && (v.length>195000||!/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(v)))return null;
    }else if(v && !validateName(v))return null;
    result[k]=v.trim();
  }
  if(!result.title||!result.university||(!result.signer1&&result.role1)||(!result.signer2&&result.role2))return null;
  return result;
}
export async function course(body,user,lessons,send,fail){
  const {action}=body;
  if(!user)return fail(403,'Please sign in again.');
  if(action==='settings'||action==='configure'){
    if(user.role!=='admin')return fail(403,'Administrator sign-in required.');
    const current=await read(settingsKey);
    if(action==='settings')return send(200,{config:current.data||defaults});
    const value=settings(body.config);
    if(!value)return fail(400,'Check the names, roles and logo sizes. A signer name is required for each title.');
    if(!await write(settingsKey,value,current.etag))return fail(409,'Settings changed. Reopen Settings and try again.');
    return send(200,{config:value});
  }
  if(user.role!=='student')return fail(403,'Only students earn a certificate. Use the preview in Settings.');
  const key=progressKey(user.id);
  const state=await read(key);
  const data=state.data||{completed:[]};
  const valid=new Set(lessons.map(l=>l.name));
  if(action==='progress'){
    if(!Array.isArray(body.completed)||body.completed.length>valid.size||body.completed.some(l=>!valid.has(l)))return fail(400,'Unknown lesson.');
    data.completed=[...new Set(body.completed)];
    if(data.completed.length===valid.size && !data.award){
      data.award={number:'RAG-'+randomUUID().slice(0,13).replace('-','').toUpperCase(),date:new Date().toISOString().slice(0,10)};
    }
    if(!await write(key,data,state.etag))return fail(409,'Progress changed in another tab. Reload to see the latest progress.');
  }
  const complete=data.award && [...valid].every(l=>data.completed.includes(l));
  if(action==='certificate'){
    if(!complete)return fail(409,'Complete all five lessons to unlock the certificate.');
    return send(200,{config:(await read(settingsKey)).data||defaults,award:{...data.award,name:user.fullName||user.username}});
  }
  return send(200,{completed:data.completed,initialized:!!state.data||action==='progress',ready:!!complete});
}
