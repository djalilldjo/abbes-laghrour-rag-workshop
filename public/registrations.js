const $=id=>document.getElementById(id);
const labels={pending:'Pending',sending:'Sending',sent:'Sent',failed:'Failed',expired:'Expired',interrupted:'Interrupted',disabled:'Disabled'};
const actionable=item=>['pending','failed','expired','interrupted'].includes(item.status);

export function registrationUI({api,elem,enter,showAdmin,isAdmin}){
  const dialog=$('applications'),gmail=$('gmail');
  let items=[],sender='',busy=false,version=0;
  const selected=new Set();
  const show=id=>{
    for(const part of ['register','login','reg-done','first-login'])$(part).hidden=part!==id;
  };
  const reset=()=>{
    $('register').reset();$('first-login').reset();$('login').reset();
    $('reg-error').textContent=$('change-error').textContent=$('login-error').textContent='';
    show(location.hash==='#register'?'register':'login');
    if(gmail.open)gmail.close();
    if(dialog.open)dialog.close();
    $('reg-summary').textContent='Choose who receives a login by email.';
  };
  window.addEventListener('hashchange',()=>{if(!$('entry').hidden)reset();});
  reset();
  $('register').onsubmit=async e=>{
    e.preventDefault();
    $('reg-submit').disabled=true;
    $('reg-error').textContent='';
    try{
      await api('register',{fullName:$('reg-name').value,email:$('reg-email').value,website:$('reg-site').value});
      if(!$('register').hidden){
        $('register').reset();show('reg-done');$('reg-done').focus();
      }
    }catch(err){$('reg-error').textContent=err.message;}
    finally{$('reg-submit').disabled=false;}
  };
  $('cancel-change').onclick=reset;
  $('first-login').onsubmit=async e=>{
    e.preventDefault();
    const next=$('replace-pass').value;
    const error=$('change-error');
    if(next!==$('confirm-pass').value){error.textContent='The passwords must match.';return;}
    error.textContent='';$('change-pass').disabled=true;
    try{
      const result=await api('login',{username:$('user').value,password:$('password').value,newPassword:next});
      await enter(result);
    }catch(err){error.textContent=err.message;}
    finally{$('change-pass').disabled=false;}
  };
  function count(n){
    $('reg-summary').textContent=n?n+' awaiting review. Select students to send their logins.':'No requests awaiting review. View registrations or connect Gmail.';
  }
  const visible=()=>{
    const q=$('reg-search').value.trim().toLowerCase(),f=$('reg-filter').value;
    return items.filter(r=>(f==='all'||r.status===f||(f==='retry'&&actionable(r)&&r.status!=='pending'))&&
      (r.fullName+' '+r.email).toLowerCase().includes(q));
  };
  function controls(){
    const choices=visible().filter(actionable);
    $('reg-all').checked=choices.length>0&&selected.size===choices.length;
    $('reg-all').indeterminate=selected.size>0&&selected.size<choices.length;
    $('reg-all').disabled=busy||!choices.length;
    $('reg-count').textContent=selected.size+' selected · '+visible().length+' shown';
    $('send-invites').disabled=busy||!sender||!selected.size;
    $('send-invites').textContent=selected.size?'Approve and email ('+selected.size+')':'Approve and email';
    for(const id of ['reg-search','reg-filter','reg-refresh','sender-settings'])$(id).disabled=busy;
    dialog.querySelector('.close').disabled=busy;
    $('sender-settings').textContent=sender?'Manage Gmail':'Connect Gmail';
    $('sender-status').textContent=sender?'Sending from '+sender:'Connect Gmail to send individual logins.';
  }
  function render(){
    const list=$('reg-list');
    list.replaceChildren();
    const shown=visible();
    if(!shown.length)list.append(elem('p','empty',items.length?'No matching registrations.':'No registrations yet. Share your registration link with students.'));
    for(const r of shown){
      const row=elem('div','applicant');
      const label=elem('label'),check=elem('input');
      check.type='checkbox';check.checked=selected.has(r.id);
      check.disabled=busy||!actionable(r);
      check.onchange=()=>{if(check.checked)selected.add(r.id);else selected.delete(r.id);controls();};
      const identity=elem('span','reg-identity');
      identity.append(elem('bdi','',r.fullName),elem('small','',r.email));
      const time=new Date(r.sentAt||r.registeredAt).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
      identity.append(elem('small','',r.username?'@'+r.username+' · '+time:'Registered '+time));
      label.append(check,identity);
      const status=elem('div','reg-state');
      status.append(elem('span','pill '+(r.status==='sent'?'':r.status==='pending'?'pending':r.status==='disabled'?'incomplete':'declined'),labels[r.status]));
      if(!r.username&&actionable(r)){
        const remove=elem('button','text','Remove');
        remove.disabled=busy;
        remove.onclick=async()=>{
          if(!confirm('Remove the request from '+r.email+'? No email will be sent.'))return;
          await process([r],true);
        };
        status.append(remove);
      }
      row.append(label,status);list.append(row);
    }
    controls();
  }
  async function load(){
    const current=++version;
    busy=true;selected.clear();items=[];controls();
    $('reg-list').textContent='Loading registrations…';
    $('review-reg-error').textContent='';
    try{
      const data=await api('registrations');
      if(current!==version||!isAdmin())return;
      items=data.items.reverse();sender=data.sender;
      count(items.filter(actionable).length);
    }catch(err){if(current===version)$('review-reg-error').textContent=err.message;}
    finally{if(current===version){busy=false;render();}}
  }
  async function process(rows,remove=false){
    if(busy||!rows.length)return;
    busy=true;render();
    const current=version;
    const errors=[];
    let sent=0;
    $('review-reg-error').textContent='';
    // Sequential requests avoid SMTP bursts and let each success stand on its own.
    for(const r of rows){
      if(!isAdmin()||current!==version)return;
      $('reg-progress').textContent=remove?'Removing request…':'Sending '+(sent+errors.length+1)+' of '+rows.length+'…';
      try{
        await api(remove?'removeRegistration':'invite',{id:r.id,revision:r.revision});
        sent++;
      }catch(err){errors.push(r.email+' — '+err.message);}
    }
    if(current!==version||!isAdmin())return;
    $('reg-progress').textContent=remove?(sent?'Registration removed.':''):'Gmail accepted '+sent+' of '+rows.length+' invitations.';
    await load();
    if(errors.length&&dialog.open)$('review-reg-error').textContent=errors.slice(0,3).join(' ');
    if(isAdmin())await showAdmin();
  }
  $('send-invites').onclick=async()=>{
    const rows=visible().filter(r=>selected.has(r.id)&&actionable(r));
    if(!sender||!rows.length)return;
    const recipients=rows.slice(0,5).map(r=>r.email).join('\n')+(rows.length>5?'\n… and '+(rows.length-5)+' more':'');
    if(confirm('Approve '+rows.length+' and email a separate login to each selected student?\n\n'+recipients+'\n\nTemporary passwords expire in seven days.'))await process(rows);
  };
  $('reg-all').onchange=()=>{
    selected.clear();if($('reg-all').checked)visible().filter(actionable).forEach(r=>selected.add(r.id));render();
  };
  $('reg-search').oninput=$('reg-filter').onchange=()=>{selected.clear();render();};
  $('reg-refresh').onclick=()=>{$('reg-progress').textContent='';load();};
  $('copy-registration').onclick=async()=>{
    const url=location.origin+'/#register';
    try{await navigator.clipboard.writeText(url);$('reg-progress').textContent='Registration link copied.';}
    catch{$('reg-progress').textContent=url;}
  };
  $('open-registrations').onclick=()=>{
    $('reg-search').value='';$('reg-filter').value='all';
    dialog.showModal();load();
  };
  dialog.oncancel=e=>{if(busy)e.preventDefault();};
  dialog.onclose=()=>{
    version++;busy=false;items=[];selected.clear();sender='';
    $('reg-list').replaceChildren();$('reg-search').value='';
    $('sender-status').textContent=$('reg-progress').textContent=$('review-reg-error').textContent='';
  };
  $('sender-settings').onclick=()=>{
    $('gmail-from').value=sender;$('gmail-disconnect').hidden=!sender;
    $('gmail-error').textContent='';gmail.showModal();
  };
  gmail.onclose=()=>$('gmail-form').reset();
  async function configure(disconnect){
    $('gmail-error').textContent='';
    $('gmail-save').disabled=$('gmail-disconnect').disabled=true;
    $('gmail-save').textContent=disconnect?'Disconnecting…':'Checking Gmail…';
    try{
      const result=await api(disconnect?'disconnectGmail':'connectGmail',disconnect?{}:{
        email:$('gmail-from').value,appPassword:$('gmail-secret').value
      });
      if(!isAdmin()||!dialog.open)return;
      sender=result.sender;gmail.close();controls();
      $('reg-progress').textContent=sender?'Gmail verified. Select students to send invitations.':'Gmail disconnected. You can revoke the app password in Google.';
    }catch(err){$('gmail-error').textContent=err.message;}
    finally{
      $('gmail-secret').value='';$('gmail-save').textContent='Verify and save';
      $('gmail-save').disabled=$('gmail-disconnect').disabled=false;
    }
  }
  $('gmail-form').onsubmit=e=>{e.preventDefault();configure(false);};
  $('gmail-disconnect').onclick=()=>{if(confirm('Disconnect this Gmail sender?'))configure(true);};
  return {reset,count,changePassword(){show('first-login');$('replace-pass').focus();}};
}
