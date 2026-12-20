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

// Checklist updates and instructor decisions share one versioned record per student.
// The public response never includes another student's record or an internal key.
function reviewState(data, lessons){
  const count=lessons.filter(l=>data?.completed?.includes(l.name)).length;
  const status=count<lessons.length?'incomplete':
    data.decision==='approved'&&data.award?'approved':
    data.decision==='declined'?'declined':'pending';
  return {count,status,number:status==='approved'?data.award.number:undefined};
}
export async function review(body, db, lessons, send, fail){
  const {action,id,ids,decision}=body;
  if(action==='reviews'){
    if(!Array.isArray(ids)||ids.length>20||ids.some(v=>typeof v!=='string'))return fail(400,'Select at most 20 students at a time.');
    const accounts=db.users.filter(x=>ids.includes(x.id));
    const items=await Promise.all(accounts.map(async x=>({
      id:x.id,enabled:x.enabled,username:x.username,fullName:x.fullName,
      ...reviewState((await read(progressKey(x.id))).data,lessons)
    })));
    return send(200,{items});
  }
  const target=db.users.find(student=>student.id===id);
  if(!target)return fail(404,'Student not found. Refresh the list.');
  if(!target.enabled)return fail(409,'The student account is disabled.');
  if(!['approved','declined','pending'].includes(decision))return fail(400,'Choose an approval decision.');
  const key=progressKey(target.id);
  const {data,etag}=await read(key);
  const current=reviewState(data,lessons);
  if(current.status==='incomplete')return fail(409,'The student must complete all five lessons first.');
  if(body.previous!==current.status)return fail(409,'The decision changed. Refresh the list before continuing.');
  data.decision=decision;
  data.reviewedAt=new Date().toISOString();
  if(decision==='approved'){
    if(current.status!=='approved')data.award={number:'RAG-'+randomUUID().slice(0,13).replace('-','').toUpperCase(),date:data.reviewedAt.slice(0,10)};
  } else delete data.award;
  if(!await write(key,data,etag))return fail(409,'Progress changed. Refresh the list and retry.');
  return send(200,reviewState(data,lessons));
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
    if(!await write(key,data,state.etag))return fail(409,'Progress changed in another tab. Reload to see the latest progress.');
  }
  const {status}=reviewState(data,lessons);
  if(action==='certificate'){
    if(status!=='approved')return fail(409,status==='incomplete'?'Complete all five lessons first.':'Your instructor must approve this certificate before you can download it.');
    return send(200,{config:(await read(settingsKey)).data||defaults,award:{...data.award,name:user.fullName||user.username}});
  }
  return send(200,{completed:data.completed,initialized:!!state.data||action==='progress',status,ready:status==='approved'});
}
