const $ = id => document.getElementById(id);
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
  state=data;
  if(!data.user) return showEntry();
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
  try { roster=(await api('list')).students;drawRoster();$('import').disabled=false; }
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
    actions.append(button('Reset password',()=>openEditor(student),'text'),
      button(student.enabled?'Disable':'Enable',async event=>{
        const btn=event.currentTarget;btn.disabled=true;
        try{await modify(student.enabled?'disable':'enable',{id:student.id});}
        catch(err){notify(err.message);}finally{btn.disabled=false;}
      }),
      button('Delete',()=>{
        deleteId=student.id;
        $('confirm-message').textContent='This will permanently remove '+student.username+' and end their access to the dashboard.';
        $('confirm').showModal();
      },'remove'));
    row.append(handle,actions);$('rows').append(row);
  }
}
async function modify(action,fields){
  const result=await api(action,fields); roster=result.students;
  if(action==='create') $('filter').value='';
  drawRoster();
  notify(({create:'Account created for '+fields.username+'.',reset:'Password reset.',delete:'Account removed.',enable:'Access enabled.',disable:'Access disabled.'})[action]);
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
    await modify(editId?'reset':'create',{id:editId,username:$('new-user').value.trim().toLowerCase(),password:$('new-pass').value});
    $('edit').close();
  }catch(err){$('edit-error').textContent=err.message;}
  finally{$('save').disabled=false;}
};
function showCourse(){
  switchView('lessons');
  const key='rag-lab-v1-'+(state.user.id||'preview');
  let progress=new Set();
  try{progress=new Set(JSON.parse(localStorage.getItem(key)||'[]'));}catch{}
  function refresh(){
    const count=state.lessons.filter(s=>progress.has(s.name)).length;
    $('done').textContent=count+' of 5 complete';
    document.querySelector('progress').value=count;
  }
  $('welcome').textContent=state.user.role==='admin'?'Instructor preview':'Welcome, '+state.user.username;
  $('cards').replaceChildren();
  for(const [i,lesson] of state.lessons.entries()){
    const row=elem('article','lesson');
    const number=elem('div','num',String(i+1).padStart(2,'0'));
    const info=elem('div');
    const meta=elem('div','meta');
    const check=elem('input');check.type='checkbox';check.checked=progress.has(lesson.name);
    check.setAttribute('aria-label','Complete lesson '+(i+1));
    const label=elem('label');label.append(check,'Completed');
    const update=()=>row.classList.toggle('complete',check.checked);
    check.onchange=()=>{
      if(check.checked) progress.add(lesson.name);else progress.delete(lesson.name);
      try{localStorage.setItem(key,JSON.stringify([...progress]));}catch{notify('This browser cannot save progress.');}
      update();refresh();
    };
    update();
    const download=elem('a','','Download .ipynb');download.href='/lessons/'+lesson.name+'.ipynb';download.download=lesson.name+'.ipynb';
    meta.append(elem('span','',lesson.minutes+' min'),label,download);
    info.append(elem('h4','',lesson.title),elem('p','',lesson.summary),meta);
    const open=elem('a','primary','Open in Colab ↗');
    open.href=lesson.url;open.target='_blank';open.rel='noopener noreferrer';open.setAttribute('aria-label','Open lesson '+(i+1)+' in Colab');
    row.append(number,info,open);$('cards').append(row);
  }
  refresh();
}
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
