import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { SignJWT, jwtVerify } from 'jose';
import { hash, matches } from '../lib/passwords.js';
import { load, save } from '../lib/store.js';
import { readCode } from '../lib/verification.js';
import { course,validateName,removeProgress,review,verify } from '../lib/course.js';
import { register,handleApplications,applications,reserved } from '../lib/registrations.js';
import { configureSender } from '../lib/mailer.js';

const lessons = [
  ['01-Call-an-LLM','Call a language model','Ask NVIDIA a question and find the reply in the JSON.',10],
  ['02-Split-a-PDF','Read and split a PDF','Turn the university handbook into eight overlapping passages.',12],
  ['03-Search-with-FAISS','Search with embeddings','Use MiniLM and FAISS to find related passages by meaning.',13],
  ['04-Answer-with-Sources','Answer with sources','Give the model evidence and check its page citations.',10],
  // Keep the existing progress ID when changing the default notebook.
  ['05-Build-a-Chatbot','Chat with your PDF','Ask questions directly in Python and check the matching pages.',15,'05-Python-Chat.ipynb']
].map(([name,title,summary,minutes,file='lessons/'+name+'.ipynb'])=>({
  name,title,summary,minutes,file,
  url:'https://colab.research.google.com/github/djalilldjo/abbes-laghrour-rag-workshop/blob/main/public/'+file
}));
const cookieName = process.env.VERCEL ? '__Host-rag' : 'lab';
const lifetime = 8 * 60 * 60;
const issuer = 'khenchela-rag-lab';
const recent = new Map();
function tooMany(key,limit=8) {
  const now = Date.now();
  if(recent.size > 5000) for (const [k,v] of recent) if(v.until < now) recent.delete(k);
  let entry = recent.get(key);
  if (!entry || entry.until < now) {
    entry = {until:now + 60000, count:0};
    recent.set(key,entry);
  }
  return ++entry.count > limit;
}
function record(users, username) {
  return users.find(user => user.username === username);
}
async function authenticate(req, key) {
  const cookie = (req.headers.cookie || '').split(/;\s*/).find(v=>v.startsWith(cookieName+'='));
  if(!cookie) return null;
  try {
    const {payload} = await jwtVerify(cookie.slice(cookieName.length+1), key, {algorithms:['HS256'],issuer});
    if(payload.sub==='admin' && payload.role==='admin') return {username:'admin',role:'admin'};
    const user = record((await load()).users,payload.sub);
    if(user?.enabled && user.rev===payload.rev) return {username:user.username,role:'student',id:user.id,fullName:user.fullName};
  } catch (err) {
    if (!err.code?.startsWith('ERR_J')) throw err;
  }
  return null;
}
const validName = name => /^[a-z0-9][a-z0-9_.-]{2,31}$/.test(name) && name !== 'admin';
const validPassword = password => password.length>=12 && password.length<=128 && password.trim().length>=12;
const roster = db => db.users.map(({username,enabled,id,fullName})=>({username,enabled,id,fullName}));

// Validate a whole batch before writing. Each client keeps its request IDs
// until the download is complete, so a lost response can be retried safely.
async function importStudents(db, rows, fail, send) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 12)
    return fail(400,'Send between 1 and 12 students per batch.');
  const handles=new Set(), requests=new Set(), additions=[];
  for (const row of rows) {
    const {fullName,username,password,requestId}=row || {};
    if (typeof fullName!=='string' || !fullName.trim() || fullName.length>120 ||
        !/\p{L}/u.test(fullName) || /^[=+@-]/.test(fullName.trim()) || /[\p{Cc}\p{Cf}]/u.test(fullName) ||
        typeof username!=='string' || !validName(username) ||
        typeof password!=='string' || !validPassword(password) ||
        typeof requestId!=='string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(requestId))
      return fail(400,'Check the names and usernames in the preview.');
    if(reserved(db,username)) return fail(409,'A registration is using that username. Refresh the roster and retry.');
    if(handles.has(username) || requests.has(requestId)) return fail(400,'Duplicate account in this batch.');
    handles.add(username);requests.add(requestId);
    const existing=db.users.find(u=>u.username===username || u.requestId===requestId);
    if(existing) {
      if(existing.requestId!==requestId || existing.username!==username ||
         existing.fullName!==fullName || !existing.enabled || !(await matches(password,existing.hash)))
        return fail(409,'The roster has changed. Save any completed logins and reopen the file to refresh usernames.');
    } else additions.push(row);
  }
  // Sequential hashing bounds peak memory, regardless of class size.
  for (const {username,fullName,password,requestId} of additions) {
    db.users.push({username,fullName,requestId,id:randomUUID(),enabled:true,
      rev:randomUUID(),hash:await hash(password)});
  }
  if(additions.length && !await save(db)) return fail(409,'Someone else updated the roster. Retry this batch.');
  return send(200,{students:roster(db)});
}

export default async function workshop(req, res) {
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.setHeader('Cache-Control','private, no-store');
  const send = (status,body) => { res.statusCode=status; res.end(JSON.stringify(body)); };
  const fail = (status,error) => send(status,{error});
  const setCookie = value => res.setHeader('Set-Cookie',cookieName+'='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+(value?lifetime:0)+(process.env.VERCEL?'; Secure':''));
  try {
    const config=JSON.parse(process.env.WORKSHOP_CONFIG || '{}');
    if(!config.admin || !config.signingKey) return fail(503,'Workshop sign-in is not configured.');
    const key=Buffer.from(config.signingKey,'hex');
    if(req.method==='GET'){
      const user=await authenticate(req,key);
      return send(200,user ? {user,lessons} : {user:null});
    }
    if(req.method!=='POST') return fail(405,'Use GET or POST.');
    const origin=req.headers.origin;
    if(!origin || origin !== (process.env.VERCEL?'https://':'http://')+req.headers.host ||
       req.headers['x-lab-action']!=='workshop' ||
       !/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')) return fail(403,'Reopen the workshop and try again.');
    if(Number(req.headers['content-length'])>(req.body?.action==='configure'?410000:16384)) return fail(413,'Request too large.');
    const {action,username:name,password:pass,id}=req.body||{};
    const username=typeof name==='string'?name.trim().toLowerCase():'';
    const password=typeof pass==='string'?pass:'';
    if(action==='logout') {setCookie('');return send(200,{ok:true});}
    const ip=req.headers['x-vercel-forwarded-for']||req.socket?.remoteAddress||'local';
    if(action==='register'){
      if(tooMany('register|'+ip,90))return fail(429,'Please wait a minute before registering again.');
      return await register(req.body,send,fail);
    }
    if(action==='login') {
      if((!validName(username)&&username!=='admin')||password.length>128||!password) return fail(401,'Check your username and password.');
      if(tooMany(ip+'|'+username)) return fail(429,'Wait one minute before trying again.');
      const admin=username==='admin';
      const db=admin ? null : await load();
      let student=admin ? null : record(db.users,username);
      const ok=await matches(password,student?.hash||config.admin);
      if(!ok || (!admin && !student?.enabled)) return fail(401,'Check your username and password.');
      if(student?.temporaryUntil){
        if(student.temporaryUntil<=Date.now())return fail(401,'The temporary password expired. Ask your instructor for another invitation.');
        const next=req.body.newPassword;
        if(next===undefined)return send(200,{changeRequired:true});
        if(typeof next!=='string'||!validPassword(next)||next===password)
          return fail(400,'Choose a different password of 12 to 128 characters.');
        // Other students may be changing their passwords at the same time.
        // Retry unrelated writes, but never replace an instructor's reset.
        const previous=student.rev,newHash=await hash(next);
        let current=db;
        for(let attempt=0;;attempt++){
          student=record(current.users,username);
          if(!student?.enabled||student.rev!==previous||!(student.temporaryUntil>Date.now()))
            return fail(409,'Your account changed. Return to sign in and use your latest login details.');
          student.hash=newHash;
          student.rev=randomUUID();
          delete student.temporaryUntil;
          if(await save(current))break;
          if(attempt>=6)return fail(409,'The roster is busy. Please submit your new password again.');
          await wait(50+Math.random()*160*(attempt+1));
          current=await load();
        }
      }
      const user=admin?{username,role:'admin'}:{username,role:'student',id:student.id,fullName:student.fullName};
      const token=await new SignJWT({role:user.role,rev:student?.rev}).setProtectedHeader({alg:'HS256'})
        .setSubject(username).setIssuer(issuer).setIssuedAt().setExpirationTime('8h').sign(key);
      setCookie(token);
      return send(200,{user,lessons});
    }
    if(action==='verify'){
      const ref=await readCode(key,req.body.code);
      return send(200,ref?await verify(ref,await load(),lessons):{approved:false});
    }
    const actor=await authenticate(req,key);
    if(['settings','configure','course','progress','certificate'].includes(action))
      return await course(req.body,actor,lessons,send,fail,key);
    if(actor?.role!=='admin') return fail(403,'Administrator sign-in required.');
    if(['connectGmail','disconnectGmail'].includes(action))return await configureSender(req.body,key,send,fail);
    const db=await load();
    if(['registrations','invite','removeRegistration'].includes(action))
      return await handleApplications(req.body,db,key,send,fail);
    if(action==='reviews'||action==='decide')return await review(req.body,db,lessons,send,fail);
    if(action==='list') return send(200,{students:roster(db),pending:applications(db).filter(r=>['pending','failed','expired','interrupted'].includes(r.status)).length});
    if(action==='import') return await importStudents(db,req.body.rows,fail,send);
    if(action==='create'||action==='reset'){
      if(!validPassword(password)) return fail(400,'Choose a password of 12 to 128 characters.');
    }
    if(action==='create') {
      if(!validName(username)) return fail(400,'Use 3–32 letters, numbers, dots, dashes or underscores. Start with a letter or number. The name admin is reserved.');
      if(record(db.users,username)||reserved(db,username)) return fail(409,'That username is already taken.');
      const fullName=req.body.fullName||'';
      if(fullName&&!validateName(fullName))return fail(400,'Check the certificate name.');
      db.users.push({username,fullName:fullName.trim(),id:randomUUID(),enabled:true,rev:randomUUID(),hash:await hash(password)});
    } else {
      const student=db.users.find(user=>user.id===id);
      if(!student) return fail(404,'Student not found. Refresh the roster.');
      const registration=db.registrations.find(r=>r.id===id);
      if(registration?.delivery && Date.now()-registration.delivery.time<120000)
        return fail(409,'An invitation is being sent. Please wait before editing this account.');
      if(registration)delete registration.delivery;
      if(action==='rename'){
        if(!validateName(req.body.fullName))return fail(400,'Enter a certificate name.');
        student.fullName=req.body.fullName.trim();
      }
      else if(action==='reset') {student.hash=await hash(password);delete student.temporaryUntil;}
      else if(action==='disable'||action==='enable') student.enabled=action==='enable';
      else if(action==='delete') {
        db.users=db.users.filter(user=>user.id!==id);
        db.registrations=db.registrations.filter(r=>r.id!==id);
      }
      else return fail(400,'Unknown action.');
      if(action!=='rename')student.rev=randomUUID();
    }
    if(!await save(db)) return fail(409,'The roster changed. Refresh and retry.');
    if(action==='delete')await removeProgress(id).catch(()=>console.error('Progress cleanup failed.'));
    return send(200,{students:roster(db)});
  } catch (err) {
    console.error('Workshop request failed',err.name,err.code||'');
    return fail(503,'The workshop service is unavailable. Please try again shortly.');
  }
}
