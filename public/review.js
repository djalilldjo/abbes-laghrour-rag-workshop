const $=id=>document.getElementById(id);
const descriptions={incomplete:'In progress',pending:'Awaiting approval',approved:'Approved',declined:'Declined'};
const order={pending:0,declined:1,approved:2,incomplete:3};
function el(tag,cls,text){
  const node=document.createElement(tag);node.className=cls;node.textContent=text;return node;
}
export async function reviewCertificates(api){
  const modal=$('review'),list=$('review-list'),filter=$('review-filter'),search=$('find-review');
  if(modal.open)return;
  let students=[],busy=false,cancelled=false;
  function render(){
    const q=search.value.toLowerCase().trim();
    const visible=students.filter(s=>(filter.value==='all'||s.status===filter.value)&&
      (s.username+' '+(s.fullName||'')).toLowerCase().includes(q));
    visible.sort((a,b)=>order[a.status]-order[b.status]||a.username.localeCompare(b.username));
    $('review-summary').textContent=students.filter(s=>s.status==='pending'&&s.enabled).length+' awaiting approval · '+students.length+' students';
    list.replaceChildren();
    if(!visible.length)list.append(el('p','empty','No students match this view.'));
    for(const student of visible){
      const row=el('div','review-person','');
      const person=el('div','review-identity','');
      person.append(el('bdi','',student.fullName||student.username),el('small','',student.username+' · '+student.count+'/5 lessons'));
      const status=el('span','pill '+student.status,student.enabled?descriptions[student.status]:'Disabled');
      const buttons=el('div','review-buttons','');
      function action(title,value){
        const btn=el('button',value==='approved'?'primary':'outline',title);
        btn.disabled=busy;
        btn.onclick=async()=>{
          if(busy||!confirm(title+' for '+(student.fullName||student.username)+' ('+student.username+')?'))return;
          busy=true;btn.disabled=true;$('review-reload').disabled=true;$('review-error').textContent='';
          try{
            const result=await api('decide',{id:student.id,previous:student.status,decision:value});
            Object.assign(student,result);
          }catch(e){if(!cancelled)$('review-error').textContent=e.message;}
          finally{busy=false;if(!cancelled){$('review-reload').disabled=false;render();}}
        };
        buttons.append(btn);
      }
      if(student.enabled&&student.count===5){
        if(student.status==='approved'){
          person.append(el('small','',student.number));action('Withdraw approval','pending');
        }else {
          if(student.status==='pending')action('Decline','declined');
          action('Approve','approved');
        }
      }
      row.append(person,status,buttons);list.append(row);
    }
  }
  async function refresh(){
    if(busy)return;
    busy=true;students=[];list.replaceChildren();$('review-reload').disabled=true;
    $('review-summary').textContent='Loading the class…';$('review-error').textContent='';
    try{
      const accounts=(await api('list')).students;
      for(let i=0;i<accounts.length;i+=20){
        if(cancelled)return;
        const result=await api('reviews',{ids:accounts.slice(i,i+20).map(x=>x.id)});
        if(cancelled)return;
        students.push(...result.items);
        $('review-summary').textContent='Checked '+students.length+' of '+accounts.length+' students';
      }
    }catch(e){if(!cancelled)$('review-error').textContent=e.message;}
    finally{busy=false;if(!cancelled){$('review-reload').disabled=false;render();}}
  }
  search.value='';filter.value='all';
  search.oninput=filter.onchange=()=>{if(!busy)render();};
  $('review-reload').onclick=refresh;
  modal.onclose=()=>{if(!modal.open){cancelled=true;students=[];list.replaceChildren();}};
  modal.showModal();await refresh();
}
