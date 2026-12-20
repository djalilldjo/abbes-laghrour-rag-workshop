import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import nodemailer from 'nodemailer';
import {configuration} from '../lib/passwords.js';

test('registration, private Gmail delivery, retries and first sign-in',async t=>{
  process.chdir(await mkdtemp(join(tmpdir(),'registration-test-')));
  process.env.LOCAL_WORKSHOP='1';
  const adminPassword=randomUUID();
  const config=await configuration(adminPassword);
  process.env.WORKSHOP_CONFIG=JSON.stringify(config);
  const {default:api}=await import('../api/workshop.js');
  const {load,save}=await import('../lib/store.js');
  const calls=[];
  const secret='abcdefghijklmnop';
  let bounce=false;
  t.mock.method(nodemailer,'createTransport',options=>{
    assert.equal(options.host,'smtp.gmail.com');
    assert.equal(options.secure,true);
    return {
      async verify(){if(options.auth.pass!==secret)throw Object.assign(Error('private'),{code:'EAUTH'});},
      async sendMail(message){
        assert.equal(options.auth.pass,secret);
        if(bounce)throw Error('private');
        calls.push(message);
        return {accepted:[message.to[0].address]};
      }
    };
  });
  async function request(action,body={},cookie=''){
    const req={method:'POST',headers:{cookie,origin:'http://localhost',host:'localhost','content-type':'application/json','x-lab-action':'workshop'},body:{action,...body}};
    const res={setHeader(k,v){if(k==='Set-Cookie')this.cookie=v.split(';')[0];},end(data){this.data=JSON.parse(data);}};
    await api(req,res);
    return res;
  }
  await mkdir('.local');
  await writeFile('.local/users.json',JSON.stringify([{username:'existing',id:randomUUID(),hash:config.admin,enabled:true,rev:randomUUID()}]));
  const admin=(await request('login',{username:'admin',password:adminPassword})).cookie;
  const asAdmin=(action,body)=>request(action,body,admin);
  const list=async()=>(await asAdmin('registrations')).data.items;
  const users=async()=>(await asAdmin('list')).data.students;
  const first={fullName:'Lina B.',email:'Lina@example.org'},second={fullName:'Lina B.',email:'other@example.org'};
  for(const action of ['registrations','invite','connectGmail','disconnectGmail','removeRegistration'])
    assert.equal((await request(action)).statusCode,403);
  for(const email of ['x@y','a..b@example.org','a@example.org\r\nbcc:other@example.org','test@example.org,other@example.org'])
    assert.equal((await request('register',{...first,email})).statusCode,400);
  const responses=await Promise.all([first,second,{...first,email:'lina@example.org'}].map(r=>request('register',r)));
  for(const response of responses)assert.deepEqual(response.data,{received:true});
  assert.equal((await users()).length,1);
  let entries=await list();
  assert.equal(entries.length,2);
  const selected=entries.find(r=>r.email==='lina@example.org');
  assert.equal((await asAdmin('invite',selected)).statusCode,409);
  const email='teacher@example.org';
  assert.equal((await asAdmin('connectGmail',{email,appPassword:'wrongwrongwrong1'})).statusCode,422);
  assert.deepEqual((await asAdmin('connectGmail',{email,appPassword:'abcd efgh ijkl mnop'})).data,{sender:email});
  assert.ok(!(await readFile('.local/gmail-sender.json','utf8')).includes(secret));
  assert.equal(calls.length,0);
  const invites=await Promise.all([1,2].map(()=>asAdmin('invite',{...selected,email:'fake@example.org'})));
  assert.deepEqual(invites.map(r=>r.statusCode).sort(),[200,409]);
  assert.equal(calls.length,1);
  assert.equal(calls[0].to.length,1);
  assert.equal(calls[0].to[0].address,'lina@example.org');
  const username=calls[0].text.match(/Username: (\S+)/)[1],password=calls[0].text.match(/Temporary password: (\S+)/)[1];
  assert.ok(!(await readFile('.local/users.json','utf8')).includes(password));
  assert.ok(!JSON.stringify(invites).includes(password));
  assert.equal((await users()).length,2);
  assert.equal((await list()).find(r=>r.id!==selected.id).status,'pending');
  const initial=await request('login',{username,password});
  assert.equal(initial.data.changeRequired,true);assert.equal(initial.cookie,undefined);
  const next=randomUUID();
  const session=await request('login',{username,password,newPassword:next});
  assert.equal(session.data.user.fullName,first.fullName);
  assert.equal((await request('login',{username,password})).statusCode,401);
  assert.equal((await request('login',{username,password:next})).statusCode,200);
  for(const action of ['registrations','invite','connectGmail','disconnectGmail','removeRegistration'])
    assert.equal((await request(action,{},session.cookie)).statusCode,403);
  const other=async()=>(await list()).find(r=>r.id!==selected.id);
  bounce=true;
  assert.equal((await asAdmin('invite',await other())).statusCode,502);
  assert.equal((await other()).status,'failed');
  assert.equal((await users()).length,2);
  bounce=false;
  assert.equal((await asAdmin('invite',await other())).statusCode,200);
  assert.equal(calls.length,2);
  assert.notEqual((await other()).username,username);
  const db=await load();
  db.users.find(u=>u.id!==selected.id&&u.temporaryUntil).temporaryUntil=1;
  await save(db);
  assert.equal((await other()).status,'expired');
  assert.equal((await asAdmin('invite',await other())).statusCode,200);
  assert.equal((await users()).length,3);
  assert.equal(calls.length,3);
  assert.equal((await asAdmin('delete',{id:selected.id})).statusCode,200);
  assert.equal((await list()).length,1);
  await request('register',{fullName:'أمل أحمد',email:'other2@example.org'});
  const remove=(await list()).find(r=>r.status==='pending');
  assert.equal((await asAdmin('removeRegistration',remove)).statusCode,200);
  assert.equal((await list()).length,1);
  await asAdmin('disconnectGmail');
  assert.equal((await asAdmin('registrations')).data.sender,'');
});
