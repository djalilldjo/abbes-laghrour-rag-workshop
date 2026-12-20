const $=id=>document.getElementById(id);
const imageKeys=['universityLogo','labLogo'];
const getImage=async url=>{
  const img=new Image();img.src=url;
  await img.decode();
  return img;
};
async function loadLogo(file){
  if(!file||!['image/png','image/jpeg'].includes(file.type)||file.size>5*1024*1024)
    throw Error('Choose a PNG or JPG up to 5 MB.');
  const image=await createImageBitmap(file);
  try{

    const canvas=document.createElement('canvas');
    for(const limit of [420,300,200,150]){
      const factor=Math.min(1,limit/Math.max(image.width,image.height));
      canvas.width=Math.max(1,Math.round(image.width*factor));canvas.height=Math.max(1,Math.round(image.height*factor));
      canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
      const data=canvas.toDataURL('image/png');
      if(data.length<195000)return data;
    }
    throw Error('Try a smaller logo.');
  }finally{image.close();}
}

// The browser shapes the text, including Arabic and accented names, before export.
async function draw(config,award,scale=1){
  const canvas=document.createElement('canvas');
  const w=1680,h=1188;
  canvas.width=w*scale;canvas.height=h*scale;
  const c=canvas.getContext('2d');c.scale(scale,scale);
  const ink='#132445',accent='#265f62',gold='#ac833c',gray='#52637a';
  await Promise.all([document.fonts.load('700 34px Space'),document.fonts.load('600 32px Manrope')]);
  function line(x,y,x2,y2,color,width=2){
    c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.strokeStyle=color;c.lineWidth=width;c.stroke();
  }
  function text(value,x,y,size,max,color=ink,font='Manrope',weight=600){
    if(!value)return;
    c.font=weight+' '+size+'px '+font+', Arial, sans-serif';
    c.textAlign='center';c.textBaseline='middle';c.fillStyle=color;
    const natural=c.measureText(value).width;
    if(natural>max)c.font=weight+' '+Math.max(18,Math.floor(size*max/natural))+'px '+font+', Arial, sans-serif';
    c.fillText(value,x,y,max);
  }
  c.fillStyle='#fffdf7';c.fillRect(0,0,w,h);
  c.fillStyle=ink;c.fillRect(0,0,28,h);c.fillRect(w-28,0,28,h);
  c.strokeStyle=gold;c.lineWidth=2;c.strokeRect(55,48,w-110,h-96);
  for(const x of [55,w-55])for(const y of [48,h-48]){
    const dx=x<840?1:-1,dy=y<594?1:-1;
    line(x,y,x+dx*115,y,accent,7);line(x,y,x,y+dy*110,accent,7);
    c.save();c.translate(x+dx*23,y+dy*23);c.rotate(Math.PI/4);c.fillStyle=gold;c.fillRect(-8,-8,16,16);c.restore();
  }
  await Promise.all(imageKeys.map(async(key,i)=>{
    if(!config[key])return;
    const img=await getImage(config[key]);const ratio=Math.min(174/img.width,138/img.height);
    const iw=img.width*ratio,ih=img.height*ratio;
    c.drawImage(img,(i?1460:220)-iw/2,165-ih/2,iw,ih);
  }));
  text(config.university,840,config.lab?136:159,36,1020,ink,'Space',700);
  text(config.lab,840,189,28,1000,accent);
  line(548,255,799,255,gold);line(881,255,1132,255,gold);
  c.fillStyle=accent;
  for(let i=0;i<3;i++){
    const y=239+12*i;
    c.beginPath();c.moveTo(818,y);c.lineTo(840,y+10);c.lineTo(862,y);c.lineTo(862,y+7);c.lineTo(840,y+17);c.lineTo(818,y+7);c.fill();
  }
  text('Certificate of Completion',840,366,96,1410,ink,'Georgia',500);
  text('This certificate is awarded to',840,472,31,1160,gray);
  text(award.name,840,577,78,1370,accent,'Georgia',700);
  line(340,645,1340,645,'#d6c5a3');
  text('for completing all five lessons with instructor approval',840,703,30,1250,gray);
  text(config.title,840,782,46,1420,ink,'Space',700);
  const signers=[[config.signer1,config.role1],[config.signer2,config.role2]].filter(([n])=>n);
  if(!signers.length)text('RAG Lab workshop',840,953,30,1050,accent,'Space',700);
  signers.forEach(([name,role],i)=>{
    const x=signers.length===1?840:(i===0?496:1184);
    line(x-225,920,x+225,920,accent);
    text(name,x,958,30,600,ink,'Manrope',750);text(role,x,1000,24,600,gray);
  });
  const date=new Date(award.date+'T00:00:00Z').toLocaleDateString('en-GB',{year:'numeric',month:'long',day:'numeric',timeZone:'UTC'});
  line(140,1045,1540,1045,'#d9cba9');
  text('Issued '+date,375,1090,23,525,gray);
  text('RAG LAB',840,1090,25,260,accent,'Space',700);
  text(award.number,1305,1090,23,525,gray,'Space');
  return canvas;
}
export async function configure(api,notify){
  const {config}=await api('settings');
  const modal=$('config'),form=$('config-form');
  form.reset();$('setting-error').textContent='';
  const getValues=()=>Object.assign({},config,Object.fromEntries(new FormData(form)));
  let version=0,waiting=0;
  async function preview(){
    const request=++version;
    for(const k of imageKeys)$('clear-'+k).hidden=!config[k];
    const result=await draw(getValues(),{number:'PREVIEW',name:'Student Name',date:new Date().toISOString().slice(0,10)});
    if(request!==version)return;
    const canvas=$('sample-cert');canvas.width=result.width;canvas.height=result.height;
    canvas.getContext('2d').drawImage(result,0,0);
  }
  for(const [k,value] of Object.entries(config)){
    if(!imageKeys.includes(k))$(k==='title'?'cert-title':k).value=value;
  }
  for(const k of imageKeys){
    $(k).onchange=async()=>{
      if(!$(k).files.length)return;
      $('save-settings').disabled=true;waiting++;
      try{config[k]=await loadLogo($(k).files[0]);$('setting-error').textContent='';await preview();}
      catch(e){$(k).value='';$('setting-error').textContent=e.message;}
      finally{$('save-settings').disabled=--waiting>0;}
    };
    $('clear-'+k).onclick=()=>{config[k]='';$(k).value='';preview();};
  }
  form.oninput=e=>{if(e.target.type!=='file')preview();};
  form.onsubmit=async e=>{
    e.preventDefault();if(waiting)return;
    $('save-settings').disabled=true;
    try{await api('configure',{config:getValues()});modal.close();notify('Certificate settings saved.');}
    catch(error){$('setting-error').textContent=error.message;}
    finally{$('save-settings').disabled=false;}
  };
  $('save-settings').disabled=false;
  modal.showModal();modal.scrollTop=0;
  await preview();
}
export async function certificate(api){
  const {config,award}=await api('certificate');
  await import('./vendor/pdf-lib.min.js');
  const pageImage=await draw(config,award,2);
  const pdf=await window.PDFLib.PDFDocument.create();
  pdf.setTitle('Workshop certificate · '+award.name);pdf.setSubject(config.title);
  const image=await pdf.embedJpg(pageImage.toDataURL('image/jpeg',0.96));
  const page=pdf.addPage([842,595]);
  page.drawImage(image,{x:0,y:0,width:842,height:595});
  const url=URL.createObjectURL(new Blob([await pdf.save()],{type:'application/pdf'}));
  const a=document.createElement('a');a.href=url;a.download='Certificate-'+award.number+'.pdf';
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
