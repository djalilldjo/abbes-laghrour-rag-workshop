const $ = id => document.getElementById(id);
import {configure,certificate} from './certificate.js';
import {registrationUI} from './registrations.js';
let state = {}, roster = [], editId, deleteId, timer;
function notify(text) {
  $('message').textContent=text;
  $('message').hidden=false;
  clearTimeout(timer);
  timer=setTimeout(()=>$('message').hidden=true,5000);
}
async function api(action,fields={}) {
  const options=action ? {method:'POST',headers:{'Content-Type':'application/json','X-Lab-Action':'workshop'},
    body:JSON.stringify({action,...fields})} : {};
  const response=await fetch('/api/workshop',{...options,cache:'no-store'});
  const data=await response.json().catch(()=>({error:'Service unavailable. Refresh and try again.'}));
  if(!response.ok){
    if(response.status===403 && state.user) showEntry();
    throw Error(data.error || 'Please try again.');
  }
  return data;
}
function switchView(view){
  for(const id of ['entry','admin','lessons']) $(id).hidden=id!==view;
  $('logout').hidden=view==='entry';
  $('switch').hidden=state.user?.role!=='admin';
  $('switch').textContent=view==='admin'?'View lessons':'Students';
  window.scrollTo(0,0);
}
function showEntry(){
  document.querySelectorAll('dialog[open]').forEach(d=>d.close());
  state={}; roster=[];
  registration.reset();
  $('rows').replaceChildren();$('cards').replaceChildren();$('login').reset();$('filter').value='';
  $('welcome').textContent='';$('login-error').textContent='';
  $('message').hidden=true; $('submit').disabled=false;
  conceal('password'); switchView('entry');
}
function conceal(id) {
  const btn=document.querySelector('[data-show="'+id+'"]');
  $(id).type='password'; btn.classList.remove('visible');btn.setAttribute('aria-label','Show password');
  if(id==='new-pass') btn.textContent='Show';
}
document.querySelectorAll('[data-show]').forEach(btn=>btn.onclick=()=>{
  const input=$(btn.dataset.show);
  if(input.type==='text') return conceal(input.id);
  input.type='text';btn.classList.add('visible');btn.setAttribute('aria-label','Hide password');
  if(input.id==='new-pass') btn.textContent='Hide';
});
$('help').onclick=()=>$('helper').showModal();
document.querySelectorAll('.close,.close-btn').forEach(btn=>btn.onclick=()=>btn.closest('dialog').close());
$('logout').onclick=async()=>{
  try {await api('logout');showEntry();}catch(err){notify(err.message);}
};
$('switch').onclick=()=> $('admin').hidden ? showAdmin() : showCourse();
async function enter(data) {
  if(data.changeRequired)return registration.changePassword();
  state=data;
  if(!data.user) return showEntry();
  registration.reset();
  $('login').reset();conceal('password');
  if(data.user.role==='admin') await showAdmin();
  else showCourse();
}
$('login').onsubmit=async event=>{
  event.preventDefault();
  $('submit').disabled=true;
  $('login-error').textContent='';
  try {
    await enter(await api('login',{username:$('user').value,password:$('password').value}));
  } catch(err){ $('login-error').textContent=err.message; }
  finally {$('submit').disabled=false;}
};
function elem(tag,cls,text) {
  const el=document.createElement(tag);if(cls) el.className=cls;
  if(text!==undefined) el.textContent=text;
  return el;
}
function button(text,click,cls){
  const btn=elem('button',cls,text);
  btn.onclick=click;return btn;
}
async function showAdmin(){
  switchView('admin');
  $('import').disabled=true;
  $('rows').textContent='Loading students…';
  try {
    const data=await api('list');
    if(state.user?.role!=='admin')return;
    registration.count(data.pending);
    roster=data.students;drawRoster();$('import').disabled=false;
  }
  catch(err){$('rows').replaceChildren(button('Refresh roster',showAdmin,'outline'));notify(err.message);}
}
function drawRoster(){
  const q=$('filter').value.toLowerCase().trim();
  const students=roster.filter(s=>s.username.includes(q)||s.fullName?.toLowerCase().includes(q)).sort((a,b)=>a.username.localeCompare(b.username,undefined,{numeric:true}));
  $('count').textContent='Class roster · '+roster.length;
  $('rows').replaceChildren();
  if(!students.length){
    const blank=elem('div','empty');
    blank.append(elem('h4','',roster.length?'No matches':'Add your first student'),
      elem('p','',roster.length?'Try a different name or username.':'Import an Excel list to create the class together, or choose Add student for one account.'));
    $('rows').append(blank);
  }
  for(const student of students) {
    const row=elem('div','person');
    const handle=elem('div','handle');
    const identity=elem('div','identity');
    if(student.fullName){
      const label=elem('bdi','',student.fullName);
      identity.append(label,elem('small','',student.username));
    }else identity.textContent=student.username;
    handle.append(identity);
    handle.append(elem('span',student.enabled?'pill':'pill off',student.enabled?'Active':'Disabled'));
    const actions=elem('div','actions');
    actions.append(button('Edit name',async()=>{
      const fullName=prompt('Student name to print on the certificate',student.fullName||student.username)?.trim();
      if(fullName)try{await modify('rename',{id:student.id,fullName});}catch(err){notify(err.message);}
    }),button('Reset password' ,()=>openEditor(student),'text'),
      button(student.enabled?'Disable':'Enable',async event=>{
        const btn=event.currentTarget;btn.disabled=true;
        try{await modify(student.enabled?'disable':'enable',{id:student.id});}
        catch(err){notify(err.message);}finally{btn.disabled=false;}
      }),
      button('Delete',()=>{
        deleteId=student.id;
        $('confirm-message').textContent='This will permanently remove '+student.username+' and any linked registration, and end their access to the dashboard.';
        $('confirm').showModal();
      },'remove'));
    row.append(handle,actions);$('rows').append(row);
  }
}
async function modify(action,fields){
  const result=await api(action,fields); roster=result.students;
  if(action==='create') $('filter').value='';
  drawRoster();
  notify(({create:'Account created for '+fields.username+'.',rename:'Certificate name saved.',reset:'Password reset.',delete:'Account removed.',enable:'Access enabled.',disable:'Access disabled.'})[action]);
}
$('filter').oninput=drawRoster;
$('import').onclick=async()=>{
  try {
    const {openImport}=await import('/import.js');
    if(state.user?.role!=='admin')return;
    openImport(roster,async rows=>{
      const result=await api('import',{rows});
      if(state.user?.role!=='admin')throw Error('Sign in again to continue.');
      roster=result.students;
      $('filter').value='';
      drawRoster();
    });
  }catch{notify('Could not open the Excel importer. Refresh and try again.');}
};
$('remove').onclick=async()=>{
  $('remove').disabled=true;
  try{await modify('delete',{id:deleteId});}catch(err){notify(err.message);}
  finally{$('remove').disabled=false;$('confirm').close();}
};
function openEditor(student){
  $('name-field').hidden=!!student;
  editId=student?.id;
  $('new-user').value=student?.username||'';
  $('new-user').disabled=!!student;
  $('save').textContent=student?'Save new password':'Create account';
  $('edit-title').textContent=student?'Reset password':'Add student';
  $('edit-error').textContent='';
  $('edit').showModal();
}
$('add').onclick=()=>openEditor();
$('edit').onclose=()=>{
  $('student-form').reset();$('new-pass').value='';conceal('new-pass');$('copy').textContent='Copy login';
};
$('generate').onclick=()=>{
  const bytes=crypto.getRandomValues(new Uint8Array(15));
  $('new-pass').value=btoa(String.fromCharCode(...bytes)).replaceAll('/','-').replaceAll('+','_');
  $('copy').textContent='Copy login';
};
$('student-form').oninput=()=>$('copy').textContent='Copy login';
$('copy').onclick=async()=>{
  if(!$('student-form').reportValidity())return;
  try{
    await navigator.clipboard.writeText(['RAG Lab',location.origin,'Username: '+$('new-user').value.trim().toLowerCase(),'Password: '+$('new-pass').value].join('\n'));
    $('copy').textContent='Copied ✓';
  }catch{$('edit-error').textContent='Select Show and copy the password manually.';}
};
$('student-form').onsubmit=async event=>{
  event.preventDefault();
  $('save').disabled=true;
  try{
    await modify(editId?'reset':'create',{id:editId,fullName:$('student-name').value.trim(),username:$('new-user').value.trim().toLowerCase(),password:$('new-pass').value});
    $('edit').close();
  }catch(err){$('edit-error').textContent=err.message;}
  finally{$('save').disabled=false;}
};
$('reviews').onclick=async()=>{
  try{
    const {reviewCertificates}=await import('./review.js');
    if(state.user?.role==='admin')await reviewCertificates(api);
  }catch(e){notify(e.message);}
};
$('settings').onclick=async()=>{
  try{await configure(api,notify);}catch(e){notify(e.message);}
};
$('open-chat').onclick=async()=>{
  try{const {openChat}=await import('./chat.js');await openChat();}catch(e){notify('Could not load the PDF viewer. Refresh and try again.');}
};
$('get-cert').onclick=async()=>{
  $('get-cert').disabled=true;
  try{await certificate(api);notify('Certificate downloaded.');}
  catch(e){notify(e.message);}
  finally{$('get-cert').disabled=false;}
};
async function showCourse(){
  switchView('lessons');
  $('cards').replaceChildren();$('get-cert').disabled=true;
  const student=state.user;
  const admin=student.role==='admin';
  $('welcome').textContent=admin?'Instructor preview':'Welcome, '+(student.fullName||student.username);
  $('sync').textContent=admin?'Preview only':'Loading progress…';
  let progress=new Set(), ready=false,status='incomplete';
  $('check-decision').hidden=true;
  $('get-cert').hidden=false;
  if(!admin){
    try{
      let saved=await api('course');
      if(!saved.initialized){
        const key='rag-lab-v1-'+student.id;
        let previous=[];
        try{previous=JSON.parse(localStorage.getItem(key)||'[]');}catch{}
        const completed=state.lessons.filter(l=>Array.isArray(previous)&&previous.includes(l.name)).map(l=>l.name);
        if(completed.length)saved=await api('progress',{completed});
      }
      if(state.user!==student)return;
      progress=new Set(saved.completed);ready=saved.ready;status=saved.status;
      $('sync').textContent='Saved to your account';
    }catch(e){
      if(state.user!==student)return;
      $('sync').textContent='Could not load progress';
      $('cards').append(button('Retry loading progress',showCourse,'outline'));notify(e.message);return;
    }
  }
  function refresh(){
    const count=progress.size;
    $('done').textContent=count+' of 5 complete';
    document.querySelector('.progress progress').value=count;
    const review=status==='pending'||status==='declined';
    $('get-cert').disabled=!ready;$('get-cert').hidden=review;
    $('check-decision').hidden=!review;
    $('award-title').textContent=ready?'Your certificate is ready':status==='pending'?'Awaiting instructor approval':
      status==='declined'?'Approval declined':'Finish all five lessons';
    $('award-note').textContent=admin?'Preview the certificate in Settings.':ready?
      'Approved for '+(student.fullName||student.username)+'. Ask your instructor to correct your name if needed.':
      status==='pending'?'Your checklist has been submitted. Your instructor must approve it before you can download the PDF.':
      status==='declined'?'Ask your instructor what to review. They can approve your work after you make corrections.':
      'Tick each lesson when you finish. After all five, your instructor reviews your checklist.';
  }
  $('check-decision').onclick=async()=>{
    $('check-decision').disabled=true;
    try{
      const saved=await api('course');
      if(state.user!==student)return;
      if(saved.completed.length!==progress.size)return await showCourse();
      ready=saved.ready;status=saved.status;refresh();
      notify(ready?'Your instructor approved the certificate.':status==='declined'?'Contact your instructor for a review.':'Your instructor has not approved the certificate yet.');
    }catch(e){notify(e.message);}
    finally{$('check-decision').disabled=false;}
  };
  for(const [i,lesson] of state.lessons.entries()){
    const row=elem('article','lesson');
    const number=elem('div','num',String(i+1).padStart(2,'0'));
    const info=elem('div');
    const meta=elem('div','meta');
    const check=elem('input');check.type='checkbox';check.checked=progress.has(lesson.name);
    check.setAttribute('aria-label','Complete lesson '+(i+1));
    const label=elem('label');label.append(check,'Completed');
    const update=()=>row.classList.toggle('complete',check.checked);
    check.onchange=async()=>{
      const old=new Set(progress);
      if(check.checked)progress.add(lesson.name);else progress.delete(lesson.name);
      update();
      if(admin){refresh();return;}
      const inputs=$('cards').querySelectorAll('input');
      inputs.forEach(c=>c.disabled=true);
      $('sync').textContent='Saving…';$('get-cert').disabled=true;
      try{
        const saved=await api('progress',{completed:[...progress]});
        if(state.user!==student)return;
        progress=new Set(saved.completed);ready=saved.ready;status=saved.status;
        $('sync').textContent='Saved to your account';
        if(status==='pending')notify('All five lessons complete. Sent for instructor approval.');
      }catch(e){
        if(state.user!==student)return;
        progress=old;check.checked=progress.has(lesson.name);update();
        $('sync').textContent='Change not saved';notify(e.message);
      }finally{
        inputs.forEach(c=>c.disabled=false);
        if(state.user===student)refresh();
      }
    };
    update();
    const file=lesson.file || 'lessons/'+lesson.name+'.ipynb';
    const download=elem('a','','Download .ipynb');download.href='/'+file;download.download=file.split('/').pop();
    meta.append(elem('span','',lesson.minutes+' min'),label,download);
    info.append(elem('h4','',lesson.title),elem('p','',lesson.summary),meta);
    const open=elem('a','primary','Open in Colab ↗');
    open.href=lesson.url;open.target='_blank';open.rel='noopener noreferrer';open.setAttribute('aria-label','Open lesson '+(i+1)+' in Colab');
    if(i===4){
      const alternatives=elem('div','inline-link','Other interfaces · ');
      for(const [label,path] of [['Notebook widgets','05-Inline-Chat.ipynb'],['Gradio','lessons/05-Build-a-Chatbot.ipynb']]){
        const link=elem('a','',label+' ↗');
        link.href='https://colab.research.google.com/github/djalilldjo/abbes-laghrour-rag-workshop/blob/main/public/'+path;
        link.target='_blank';link.rel='noopener noreferrer';
        if(alternatives.childElementCount)alternatives.append(' · ');
        alternatives.append(link);
      }
      info.append(alternatives);
    }
    row.append(number,info,open);$('cards').append(row);
  }
  refresh();
}
const registration=registrationUI({api,elem,enter,showAdmin,isAdmin:()=>state.user?.role==='admin'});
// A session check can finish after someone has already started typing.
api().then(data=>{
  if(data.user) return enter(data);
  $('submit').disabled=false;
}).catch(err=>{$('submit').disabled=false;$('login-error').textContent=err.message;});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
document.addEventListener('visibilitychange',async()=>{
  if(document.visibilityState!=='visible'||!state.user) return;
  try{const data=await api();if(data.user?.username!==state.user?.username)await enter(data);}catch{}
});
