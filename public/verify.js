const byId=id=>document.getElementById(id);
const record=document.querySelector('.record');
let revision=0;
function render(state,title,explanation,details){
  record.dataset.state=state;
  byId('status').textContent=title;
  byId('explanation').textContent=explanation;
  byId('holder').textContent=details?.name||'';
  byId('number').textContent=details?.number||'';
  byId('details').hidden=!details;
  byId('again').disabled=state==='loading';
  document.title=title+' · Certificate verification · RAG Lab';
}
async function check(){
  const request=++revision;
  const code=location.hash.slice(1);
  if(!code||code==='preview'){
    render('invalid','Not approved',code==='preview'?'This sample shows the certificate design. Only an issued certificate can be verified.':'Scan the QR code on an issued workshop certificate.');
    return;
  }
  render('loading','Checking…','Checking the current workshop record.');
  try{
    const response=await fetch('/api/workshop',{
      method:'POST',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(15000),
      headers:{'Content-Type':'application/json','X-Lab-Action':'workshop'},
      body:JSON.stringify({action:'verify',code})
    });
    if(!response.ok)throw Error();
    const result=await response.json();
    if(request!==revision)return;
    if(result.approved===true && result.name && result.number){
      render('approved','Approved','The instructor approved this certificate. Compare the name and number with the printed copy.',result);
    }else if(result.approved===false){
      render('invalid','Not approved','No currently approved certificate matches this code. Contact the workshop instructor if you need help.');
    }else throw Error();
  }catch{
    if(request===revision)render('error','Unable to verify','We could not reach the workshop records. Please check your connection and try again.');
  }
}
byId('again').onclick=check;
window.addEventListener('hashchange',check);
window.addEventListener('pageshow',e=>{if(e.persisted)check();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});
check();