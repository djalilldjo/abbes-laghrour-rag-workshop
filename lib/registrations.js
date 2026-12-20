import {randomBytes,randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {load,save} from './store.js';
import {validateName} from './course.js';
import {hash} from './passwords.js';
import {address,getSender,inviteByEmail} from './mailer.js';

const week=7*24*3600*1000;
const reservation=120000;
const changed='Registrations changed. Refresh the list and try again.';
const ready=new Set(['pending','failed','interrupted','expired']);
export function reserved(db,username){
  return db.registrations.some(r=>r.delivery?.username===username);
}
function status(r,student){
  if(r.delivery)return Date.now()-r.delivery.time<reservation?'sending':'interrupted';
  if(r.sentAt){
    if(!student?.enabled)return 'disabled';
    if(student.temporaryUntil && student.temporaryUntil<=Date.now())return 'expired';
    return 'sent';
  }
  return r.failed?'failed':'pending';
}
export function applications(db){
  const accounts=new Map(db.users.map(s=>[s.id,s]));
  return db.registrations.map(r=>{
    const student=accounts.get(r.id);
    return {id:r.id,fullName:r.fullName,email:r.email,registeredAt:r.registeredAt,
      username:student?.username,status:status(r,student),revision:r.revision,sentAt:r.sentAt};
  });
}

export async function register(body,send,fail){
  const email=address(body.email);
  if(!email||!validateName(body.fullName)||!/\p{L}/u.test(body.fullName)||/^[=+@-]/.test(body.fullName.trim()))
    return fail(400,'Enter your full name and a valid email address.');
  const fullName=body.fullName.trim().replace(/\s+/g,' ');
  // Do not disclose whether a given address is registered, or allow a public edit.
  const ok=()=>send(200,{received:true});
  if(body.website)return ok();
  for(let i=0;i<6;i++){
    const db=await load();
    if(db.registrations.some(r=>r.email===email))return ok();
    if(db.registrations.length>=2000)return fail(429,'Registration is full. Contact the instructor.');
    db.registrations.push({fullName,email,id:randomUUID(),revision:randomUUID(),registeredAt:Date.now()});
    if(await save(db))return ok();
    await wait(40+Math.random()*100*(i+1));
  }
  return fail(409,'Many students are registering. Please submit again.');
}

function availableName(db,fullName){
  const base=fullName.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
    .replace(/[^a-z0-9]+/g,'.').slice(0,25).replace(/^\.+|\.+$/g,'');
  const root=base.length<3||base==='admin'?'student':base;
  let username=root;
  for(let i=2;db.users.some(u=>u.username===username)||reserved(db,username);i++)username=root+i;
  return username;
}

// Only this reservation can complete the account. A concurrent admin cannot
// trigger another email, and a failed send never creates an active login.
async function finish(id,token,credentials){
  for(let i=0;i<8;i++){
    const db=await load();
    const row=db.registrations.find(r=>r.id===id);
    if(row?.delivery?.token!==token)return false;
    const {username}=row.delivery;
    delete row.delivery;
    row.revision=randomUUID();
    if(credentials){
      let account=db.users.find(u=>u.id===id);
      if(!account){
        account={id,username,fullName:row.fullName,enabled:true};
        db.users.push(account);
      }
      Object.assign(account,credentials);
      row.sentAt=Date.now();
      delete row.failed;
    }else row.failed=true;
    if(await save(db))return true;
    await wait(80+Math.random()*120*(i+1));
  }
  return false;
}

export async function handleApplications(body,db,key,send,fail){
  if(body.action==='registrations'){
    const sender=(await getSender(key))?.user||'';
    return send(200,{items:applications(db),sender});
  }
  const row=db.registrations.find(r=>r.id===body.id);
  if(!row||row.revision!==body.revision)return fail(409,changed);
  const student=db.users.find(u=>u.id===row.id);
  const state=status(row,student);
  if(!ready.has(state))return fail(409,'This registration cannot be processed again. Refresh the list.');
  if(body.action==='removeRegistration'){
    if(student)return fail(409,'Remove existing accounts from the class roster.');
    db.registrations=db.registrations.filter(r=>r!==row);
    if(!await save(db))return fail(409,changed);
    return send(200,{ok:true});
  }
  const auth=await getSender(key);
  if(!auth)return fail(409,'Connect a Gmail account before sending invitations.');
  const token=randomUUID();
  const username=student?.username||row.delivery?.username||availableName(db,row.fullName);
  row.delivery={username,time:Date.now(),token};
  row.revision=randomUUID();
  if(!await save(db))return fail(409,changed);
  const password=randomBytes(15).toString('base64url');
  const credentials={rev:randomUUID(),hash:await hash(password),temporaryUntil:Date.now()+week};
  try{await inviteByEmail(auth,row.email,username,password);}
  catch{
    await finish(row.id,token,null);
    return fail(502,'Gmail did not confirm sending. Check your sender settings and retry the failed invitation.');
  }
  if(!await finish(row.id,token,credentials))
    return fail(503,'Gmail accepted the message but the account could not be saved. Refresh and retry after two minutes.');
  return send(200,{sent:true,username});
}
