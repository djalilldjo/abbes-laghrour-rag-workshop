const $=id=>document.getElementById(id);
const example='How many individual reading rooms does the Central Library have?';
const stop=new Set('a an the at of is was in to does can how on me do did could where which what about many tell are and with for have has who i my when that'.split(' '));
const words=s=>new Set((s.normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').match(/[\p{L}\p{N}]+/gu)||[]).filter(w=>!stop.has(w)).map(w=>w.length>4?w.replace(/s$/,''):w));
function search(q,parts){
  const terms=words(q);
  const hits=parts.map(p=>{
    let score=0;
    for(const w of terms)if(p.tokens.has(w))score++;
    return {...p,score};
  }).sort((a,b)=>b.score-a.score || a.text.length-b.text.length);
  const first=hits[0];
  const unsupported=!first||first.score<Math.max(1,Math.ceil(terms.size*0.45)) ||
    (/what time/i.test(q)&&!/\b(?:\d{1,2}[:h.]\d{2}|\d{1,2}\s*[ap]\.?m|noon|midnight)\b/i.test(first.text));
  if(unsupported)return 'I couldn’t verify that in the text. Try a different question or check the original PDF.';
  return 'Page '+first.page+' · Closest quote\n“'+first.text+'”';
}
export async function openChat(){
  const modal=$('pdf-chat'),status=$('chat-status'),log=$('conversation'),file=$('chat-file');
  if(modal.open)return;
  let parts=[],serial=0;
  const reset=()=>{log.replaceChildren();$('query').value='';};
  function say(text,cls){
    const el=document.createElement('p');el.className=cls;el.textContent=text;
    log.append(el);log.scrollTop=log.scrollHeight;
  }
  async function prepare(upload){
    const current=++serial;
    reset();parts=[];$('ask').disabled=true;$('try-question').hidden=!!upload;
    status.textContent='Reading PDF…';
    let reader;
    try{
      if(upload?.size>10*1024*1024)throw Error('Choose a PDF smaller than 10 MB.');
      const pdfjs=await import('./vendor/pdf.min.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc='/vendor/pdf.worker.min.mjs';
      const data=upload?await upload.arrayBuffer():await (await fetch('/Abbes-Laghrour-Handbook.pdf')).arrayBuffer();
      reader=await pdfjs.getDocument({data,isEvalSupported:false,useWasm:false,disableFontFace:true}).promise;
      if(reader.numPages>150)throw Error('Use a PDF with up to 150 pages.');
      const next=[];
      for(let page=1;page<=reader.numPages;page++){
        if(current!==serial)return;
        const source=await reader.getPage(page);
        const content=await source.getTextContent();
        const lines=content.items.map(x=>x.str||'').join(' ').replace(/\s+/g,' ').trim();
        for(const text of lines.split(/(?<=[.!?؟])\s+/u)){
          const chunks=text.match(/.{1,550}(?:\s|$)|.{1,550}/gu)||[];
          for(const chunk of chunks)if(chunk.trim())next.push({page,text:chunk.trim(),tokens:words(chunk)});
        }
        source.cleanup();
      }
      if(!next.length)throw Error('Choose a PDF with selectable text.');
      if(current!==serial)return;
      parts=next;
      status.textContent=(upload?.name||'University handbook')+' · '+reader.numPages+' page(s) ready';
      $('ask').disabled=false;
      if(!upload)$('query').value=example;
      say('Ask a question using words from the PDF. Check the quoted sentence for evidence.','reply');
    }catch(error){
      if(current===serial)status.textContent=/^(Choose |Use a PDF)/.test(error.message)?error.message:'Could not read this file. Try an unprotected PDF with selectable text.';
    }finally{if(reader)await reader.destroy();}
  }
  $('chat-form').onsubmit=e=>{
    e.preventDefault();
    const q=$('query').value.trim();if(!q||!parts.length)return;
    say(q,'question');say(search(q,parts),'reply');$('query').value='';$('query').focus();
  };
  $('try-question').onclick=()=>{$('query').value=example;$('query').focus();};
  $('use-book').onclick=()=>{file.value='';prepare();};
  file.onchange=()=>{if(file.files[0])prepare(file.files[0]);};
  $('reset-messages').onclick=reset;
  modal.onclose=()=>{serial++;parts=[];file.value='';reset();status.textContent='';};
  modal.showModal();await prepare();
}
