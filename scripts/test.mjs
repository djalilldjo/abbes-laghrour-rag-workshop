import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {configuration} from '../lib/passwords.js';

test('classroom permissions, password resets, notebook links and account removal',async()=>{
  const root=process.cwd();
  process.chdir(await mkdtemp(join(tmpdir(),'workshop-test-')));
  const pass=randomUUID(), password=randomUUID(), reset=randomUUID();
  process.env.LOCAL_WORKSHOP='1';
  process.env.WORKSHOP_CONFIG=JSON.stringify(await configuration(pass));
  const {default:api}=await import('../api/workshop.js');
  const request=async(body,cookie='',origin='http://localhost')=>{
    const req={headers:{host:'localhost',origin,cookie,'x-lab-action':'workshop','content-type':'application/json'},body,method:body?'POST':'GET'};
    const res={setHeader(k,v){if(k==='Set-Cookie')this.cookie=v.split(';')[0];},end(data){this.data=JSON.parse(data);}};
    await api(req,res);return res;
  };
  assert.equal((await request()).data.user,null);
  assert.equal((await request({action:'list'})).statusCode,403);
  assert.equal((await request({action:'login',username:'admin',password:pass},'','http://another.example')).statusCode,403);
  const admin=(await request({action:'login',username:'admin',password:pass})).cookie;
  const account={username:'student01',password};
  const create=await request({action:'create',...account},admin);
  const id=create.data.students[0].id;
  assert.equal(create.data.students[0].hash,undefined);
  assert.ok(!(await readFile('.local/users.json','utf8')).includes(password));
  assert.equal((await request({action:'create',...account},admin)).statusCode,409);
  assert.equal((await request({action:'login',username:account.username,password:pass})).statusCode,401);
  const login=await request({action:'login',...account});
  assert.equal(login.data.user.role,'student');
  const asStudent=action=>request(action,login.cookie);
  const steps=login.data.lessons.map(l=>l.name);
  assert.equal((await asStudent({action:'certificate'})).statusCode,409);
  assert.equal((await asStudent({action:'configure',config:{}})).statusCode,403);
  assert.equal((await asStudent({action:'progress',completed:['other']})).statusCode,400);
  assert.equal((await asStudent({action:'progress',completed:Array(5).fill(steps[0])})).data.ready,false);
  const cfg=(await request({action:'settings'},admin)).data.config;
  cfg.signer1='Workshop teacher';cfg.role1='Instructor';
  assert.equal((await request({action:'configure',config:cfg},admin)).statusCode,200);
  const decision=(decision,previous)=>request({action:'decide',id,decision,previous},admin);
  assert.equal((await decision('approved','pending')).statusCode,409);
  assert.equal((await asStudent({action:'progress',completed:steps,decision:'approved'})).data.status,'pending');
  assert.equal((await asStudent({action:'certificate'})).statusCode,409);
  assert.equal((await asStudent({action:'decide',id,decision:'approved',previous:'pending'})).statusCode,403);
  assert.equal((await asStudent({action:'reviews',ids:[id]})).statusCode,403);
  assert.equal((await request({action:'reviews',ids:[id]},admin)).data.items[0].status,'pending');
  assert.equal((await decision('declined','pending')).data.status,'declined');
  assert.equal((await decision('approved','pending')).statusCode,409);
  assert.equal((await asStudent({action:'certificate'})).statusCode,409);
  assert.equal((await decision('approved','declined')).data.status,'approved');
  assert.equal((await asStudent({action:'course'})).data.ready,true);
  const award=await asStudent({action:'certificate',name:'Untrusted'});
  assert.equal(award.data.award.name,account.username);
  assert.equal(award.data.config.role1,cfg.role1);
  await asStudent({action:'progress',completed:steps.slice(0,4)});
  assert.equal((await asStudent({action:'certificate'})).statusCode,409);
  await asStudent({action:'progress',completed:steps});
  assert.equal((await asStudent({action:'certificate'})).data.award.number,award.data.award.number);
  assert.equal((await decision('pending','approved')).data.status,'pending');
  assert.equal((await asStudent({action:'certificate'})).statusCode,409);
  assert.equal(login.data.lessons.length,5);
  for(const lesson of login.data.lessons) {
    assert.match(lesson.url,/^https:\/\/colab\.research\.google\.com\/github\//);
    assert.ok(lesson.url.endsWith('/public/'+lesson.file));
    const nb=JSON.parse(await readFile(join(root,'public',lesson.file)));
    if(lesson.name==='05-Build-a-Chatbot'){
      assert.equal(lesson.file,'05-Python-Chat.ipynb');
      assert.doesNotMatch(JSON.stringify(nb),/gradio|ipywidgets/i);
    }
    nb.cells.forEach((c,i)=>{
      if(c.cell_type==='code') {
        assert.equal(nb.cells[i-1].id,'guide-'+c.id);
        assert.ok(c.source.some(line=>line.trim().startsWith('#')));
      }
    });
  }
  for(const action of ['list','reset','delete','disable','enable','create','import'])assert.equal((await request({action,id,...account},login.cookie)).statusCode,403);
  const claim={username:'student02',fullName:'Test Student',password:randomUUID(),requestId:randomUUID()};
  const batch=rows=>request({action:'import',rows},admin);
  assert.equal((await batch([claim,{...claim,username:'admin',requestId:randomUUID()}])).statusCode,400);
  assert.equal((await batch([claim,claim])).statusCode,400);
  assert.equal((await batch([claim,{...claim,username:account.username,requestId:randomUUID()}])).statusCode,409);
  assert.equal((await request({action:'list'},admin)).data.students.length,1);
  const initial=await batch([claim]);
  assert.equal(initial.data.students.length,2);
  assert.equal(initial.data.students[1].fullName,claim.fullName);
  assert.deepEqual((await batch([claim])).data,initial.data);
  assert.equal((await batch([{...claim,requestId:randomUUID()}])).statusCode,409);
  assert.ok(!JSON.stringify(initial.data).includes(claim.password));
  assert.ok(!(await readFile('.local/users.json','utf8')).includes(claim.password));
  assert.equal((await request({action:'login',...claim})).statusCode,200);
  await request({action:'delete',id:initial.data.students[1].id},admin);
  await request({action:'reset',id,password:reset},admin);
  assert.equal((await request(undefined,login.cookie)).data.user,null);
  assert.equal((await request({action:'login',...account})).statusCode,401);
  const next=await request({action:'login',...account,password:reset});
  assert.ok(next.cookie);
  await request({action:'disable',id},admin);
  assert.equal((await request(undefined,next.cookie)).data.user,null);
  assert.equal((await request({action:'login',...account,password:reset})).statusCode,401);
  await request({action:'enable',id},admin);
  assert.equal((await request(undefined,next.cookie)).data.user,null);
  await request({action:'delete',id},admin);
  assert.deepEqual((await request({action:'list'},admin)).data.students,[]);
  process.chdir(root);
});
