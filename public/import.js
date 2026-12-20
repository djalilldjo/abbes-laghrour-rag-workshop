import {readNames,preview,excelFile} from './roster.js';

const el=id=>document.getElementById('bulk'+(id?'-'+id:''));
function password(){
  const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(20)),n=>alphabet[n & 31]).join('');
}
export function openImport(roster,saveBatch){
  const modal=el(),file=el('file'),create=el('create'),download=el('download'),all=el('all');
  if(modal.open)return;
  let list=[],busy=false,pending=[],done=[],readId=0;
  const set=(id,txt)=>el(id).textContent=txt;
  const close=()=>{
    if(busy)return;
    if(done.length&&!confirm('Have you saved the Excel file? Closing removes the generated passwords from this page.'))return;
    modal.close();
    release();
  };
  function clear(){
    list=[];file.value='';file.disabled=false;
    el('body').replaceChildren();el('source').hidden=false;
    for(const id of ['preview','progress','download','create'])el(id).hidden=true;
    set('title','Import students');set('exit','Cancel');set('status','');set('error','');
    set('info','Your browser reads the workbook. Review the names before saving accounts.');
    el('close').disabled=el('exit').disabled=false;
    el('close').onclick=el('exit').onclick=close;
  }
  clear();
  modal.oncancel=e=>{e.preventDefault();close();};
  const warn=e=>{if(busy||done.length){e.preventDefault();e.returnValue=true;}};
  window.addEventListener('beforeunload',warn);
  function release(){
    window.removeEventListener('beforeunload',warn);
    readId++;pending=[];done=[];clear();
    file.onchange=all.onchange=create.onclick=download.onclick=modal.onclose=modal.oncancel=null;
    el('exit').onclick=el('close').onclick=null;
  }
  modal.onclose=()=>{if(!modal.open)release();};
  function count(){
    const n=list.filter(x=>x.selected).length;
    const valid=list.filter(x=>!x.error).length;
    all.checked=n>0&&n===valid;all.indeterminate=n>0&&n<valid;all.disabled=!valid;
    set('summary',n+' of '+list.length+' selected');
    create.disabled=!n;create.hidden=false;
    set('create','Create '+n+(n===1?' account':' accounts'));
  }
  function draw(){
    const body=el('body');body.replaceChildren();
    for(const row of list){
      const tr=document.createElement('tr');
      const cell=value=>{const td=document.createElement('td');td.textContent=value;tr.append(td);return td;};
      const check=document.createElement('input');check.type='checkbox';check.checked=!!row.selected;
      check.disabled=!!row.error;check.setAttribute('aria-label','Include row '+row.num);
      check.onchange=()=>{row.selected=check.checked;count();};
      cell('').append(check);cell(row.num);
      const name=cell(''),label=document.createElement('bdi');
      label.textContent=row.fullName;name.append(label);
      if(row.warning||row.error){
        const badge=document.createElement('small');badge.textContent=row.error||row.warning;
        if(row.error)badge.className='invalid';
        name.append(badge);
      }
      cell(row.username||'—');body.append(tr);
    }
    count();el('preview').hidden=false;
    set('info','Repeated names get different usernames. Names already in your roster start unchecked. Existing accounts stay unchanged. The download includes only newly created logins.');
  }
  all.onchange=()=>{for(const row of list)if(!row.error)row.selected=all.checked;draw();};
  file.onchange=async()=>{
    const serial=++readId;
    el('preview').hidden=create.hidden=true;
    set('error','');set('status','');
    if(!file.files.length)return;
    try {
      const rows=await readNames(file.files[0]);
      if(serial!==readId||!modal.open)return;
      list=preview(rows,roster);draw();
    }catch(err){
      if(serial!==readId)return;
      set('error',err.message?.match(/^(Choose|Add |The first|Use |Make |Save |Split |Open |This )/)?err.message:'Cannot read this file. Save it as an unprotected .xlsx workbook and try again.');
    }
  };
  function saveFile(){
    if(!done.length)return;
    const url=URL.createObjectURL(excelFile(done));
    const a=document.createElement('a');a.href=url;
    a.download='RAG-Lab-Logins-'+new Date().toISOString().slice(0,19).replace(/[:T]/g,'-')+'.xlsx';
    document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  download.onclick=saveFile;
  create.onclick=async()=>{
    if(busy)return;
    if(!pending.length)pending=list.filter(r=>r.selected).map(({username,fullName,num})=>({
      username,fullName,num,password:password(),requestId:crypto.randomUUID()
    }));
    if(!pending.length)return;
    busy=true;el('exit').disabled=el('close').disabled=true;
    el('source').hidden=el('preview').hidden=create.hidden=download.hidden=true;
    el('progress').hidden=false;
    set('title','Creating accounts');set('error','');
    set('info','Keep this window open. The Excel download starts when all selected accounts are saved.');
    const bar=el('progress').querySelector('progress');bar.max=pending.length+done.length;
    try{
      while(pending.length){
        bar.value=done.length;set('status',done.length+' of '+bar.max+' accounts saved');
        const batch=pending.slice(0,12);
        await saveBatch(batch.map(({num,...entry})=>entry));
        if(!modal.open)return;
        done.push(...pending.splice(0,batch.length));
      }
      bar.value=done.length;
      set('title','Student logins ready');
      set('status',done.length+(done.length===1?' account created.':' accounts created.')+' Check your downloads or use Download Excel again.');
      set('exit','Done');
      saveFile();
    }catch(err){
      set('title',pending.length?'Import paused':'Download ready');
      set('error',err.message);
      set('status',done.length+' accounts confirmed. '+(pending.length?'Retry to finish this import.':'Use Download Excel to save the file.'));
      set('create','Retry');create.hidden=!pending.length;
    }finally{
      busy=false;el('exit').disabled=el('close').disabled=false;
      download.hidden=!done.length;
      if(done.length)set('info','This file contains passwords. Share only each student’s own login. Save the file before closing this window. Lost passwords must be reset.');
      else set('info','You can retry, or close this window and check the roster.');
    }
  };
  modal.showModal();
}
