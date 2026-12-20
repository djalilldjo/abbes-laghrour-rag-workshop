import qrcode from './vendor/qrcode-2.0.4.js';

// A fragment keeps the code out of request URLs. The verifier sends it only
// to this workshop's API. Preview certificates never reference a student.
function checkURL(award){
  const url=new URL('/verify.html',location.origin);
  url.hash=award.code||'preview';
  return url.href;
}
function paintCode(c,award,x,y,size){
  const qr=qrcode(0,'M');
  qr.addData(checkURL(award),'Byte');
  qr.make();
  const modules=qr.getModuleCount();
  // Four white modules on each edge, with all cells snapped to pixel boundaries.
  const pixel=c.getTransform().a;
  const edge=i=>Math.round((i+4)*size*pixel/(modules+8))/pixel;
  c.fillStyle='#fff';c.fillRect(x,y,size,size);
  c.fillStyle='#081213';
  for(let r=0;r<modules;r++)for(let col=0;col<modules;col++){
    if(qr.isDark(r,col))c.fillRect(x+edge(col),y+edge(r),edge(col+1)-edge(col),edge(r+1)-edge(r));
  }
}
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

// Draw a high-resolution page using the same layout for preview and export.
async function draw(config,award,scale=1){
  const canvas=document.createElement('canvas');
  const w=1680,h=1188;
  canvas.width=w*scale;canvas.height=h*scale;
  const c=canvas.getContext('2d');c.scale(scale,scale);
  const ink='#151e20',grey='#485657',lime='#8ecc17',forest='#236b47';
  const left=110, span=1090;
  await Promise.all(['800 78px Manrope','600 30px Manrope','700 34px Space','500 27px Space'].map(font=>document.fonts.load(font)));
  function line(x,y,x2,y2,color,width=2){
    c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.strokeStyle=color;c.lineWidth=width;c.stroke();
  }
  function rect(x,y,width,height,color){
    c.fillStyle=color;c.fillRect(x,y,width,height);
  }
  // Fit names and workshop titles to the printable area without splitting words.
  function text(value,x,y,size,max,{color=ink,font='Manrope',weight=600,rows=1,spacing=0,wrapAt=size}={}){
    if(!value)return;
    const str=value.trim().replace(/\s+/g,' ');
    c.save();
    c.textAlign='left';c.textBaseline='middle';c.fillStyle=color;
    c.direction=/^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(str)?'rtl':'ltr';
    if(c.direction==='ltr')c.letterSpacing=spacing+'px';
    let lines=[str];
    function measure(s){return c.measureText(s).width;}
    for(;size>=18;size--){
      c.font=weight+' '+size+'px '+font+', Arial, sans-serif';
      if(measure(str)<=max)break;
      if(rows===2 && size<=wrapAt){
        const words=str.split(' ');
        let best=Infinity;
        for(let i=1;i<words.length;i++){
          const a=words.slice(0,i).join(' '),b=words.slice(i).join(' ');
          const widths=[measure(a),measure(b)];
          if(Math.max(...widths)<=max && Math.abs(widths[0]-widths[1])<best){
            lines=[a,b];best=Math.abs(widths[0]-widths[1]);
          }
        }
        if(lines.length===2)break;
      }
    }
    lines.forEach((s,i)=>c.fillText(s,x,y+(i-(lines.length-1)/2)*size*1.24,max));
    c.restore();
  }
  function label(value,x,y){
    text(value,x,y,20,410,{weight:700,color:grey,font:'Space',spacing:2.2});
  }
  // A folded, finely ruled ribbon gives the university workshop its own visual mark.
  rect(0,0,w,h,'#fff');
  c.save();
  for(let y=0;y<h;y+=22){
    for(let x=1166;x<w;x+=22){
      const alpha=Math.min(1,(x-1166)/350)*.24;
      c.fillStyle='rgba(54,115,82,'+alpha+')';
      c.beginPath();c.arc(x,y,1.65,0,Math.PI*2);c.fill();
    }
  }
  const wash=c.createLinearGradient(1230,520,w,900);
  wash.addColorStop(0,'#f8fde9');wash.addColorStop(1,'#d7f591');
  c.fillStyle=wash;c.beginPath();c.moveTo(w,190);
  c.bezierCurveTo(1320,480,1640,870,965,h);c.lineTo(w,h);c.fill();
  // Interpolate the control points, so the lines cross in a smooth twist.
  const sweep=c.createLinearGradient(1240,h,1650,45);
  sweep.addColorStop(0,'#255947');sweep.addColorStop(.34,'#47993d');
  sweep.addColorStop(.64,'#9ad923');sweep.addColorStop(1,'#d6f163');
  for(let i=0;i<=110;i++){
    const t=i/110;
    c.beginPath();c.moveTo(1720+250*t,-110+520*t);
    c.bezierCurveTo(1190-150*t,420+185*t,1810+240*t,695+150*t,900+760*t,1240);
    c.strokeStyle=sweep;c.lineWidth=2.2;c.stroke();
  }
  for(let i=0;i<=64;i++){
    const t=i/64;
    c.beginPath();c.moveTo(1115+670*t,1200);
    c.bezierCurveTo(1450+155*t,800+200*t,1220+350*t,740+260*t,1740,485+520*t);
    c.strokeStyle='rgba(27,97,69,'+(0.23+t*.46)+')';c.lineWidth=1.6;c.stroke();
  }
  c.restore();

  // The configured university and lab are the issuing organizations.
  let cursor=left;
  for(const k of imageKeys){
    if(!config[k])continue;
    const img=await getImage(config[k]),ratio=Math.min(146/img.width,104/img.height);
    const width=img.width*ratio,height=img.height*ratio;
    c.drawImage(img,cursor,120-height/2,width,height);
    cursor+=width+26;
  }
  if(cursor>left){
    line(cursor,76,cursor,164,'#d7dfda');cursor+=29;
  }
  text(config.university,cursor,config.lab?97:120,34,1180-cursor,{weight:800});
  text(config.lab,cursor,145,26,1180-cursor,{color:grey,weight:600});
  // Small stacked pages reference the dashboard mark without a third-party logo.
  c.save();c.translate(1262,92);
  for(let j=2;j>=0;j--){
    c.beginPath();c.moveTo(0,14+j*13);c.lineTo(26,j*13);c.lineTo(52,14+j*13);c.lineTo(26,28+j*13);
    c.closePath();c.fillStyle=[lime,'#509444',ink][j];c.fill();
  }
  c.restore();
  text('RAG LAB',1332,120,33,164,{font:'Space',weight:700,spacing:1});

  rect(0,224,23,116,lime);
  text('Certificate of Completion',left-3,279,85,1180,{weight:800,spacing:-2.3});
  text('This certificate is awarded to',left,400,32,span,{color:grey,weight:500});
  text(award.name,left-2,501,76,span,{weight:750,rows:2,wrapAt:54,color:forest});
  text('for successfully completing the five-part workshop',left,609,32,span,{color:grey,weight:500});
  text(config.title,left,700,48,span,{weight:800,rows:2});
  const signers=[[config.signer1,config.role1],[config.signer2,config.role2]].filter(([n])=>n);
  const issued=new Date(award.date+'T00:00:00Z').toLocaleDateString('en-GB',{year:'numeric',month:'long',day:'numeric',timeZone:'UTC'});
  // Leave actual signature space above each instructor's printed details.
  signers.forEach(([name,role],i)=>{
    const x=left+540*i;
    line(x,830,x+455,830,'#82938a',1.6);
    text(name,x,864,28,480,{weight:800});
    text(role,x,901,23,480,{weight:500,color:grey});
  });
  const bottom=1030;
  line(left,941,1085,941,'#d5ded9',1.5);
  label('ISSUE DATE',left,bottom);
  text(issued,left,bottom+43,27,312,{weight:700});
  label('CERTIFICATE ID',465,bottom);
  text(award.number,465,bottom+43,27,320,{font:'Space',weight:700});
  paintCode(c,award,805,950,190);
  text('Scan to verify',836,1151,19,228,{weight:700,color:forest,font:'Space'});

  return canvas;
}

export async function configure(api,notify){
  const {config,revision}=await api('settings');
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
    try{await api('configure',{config:getValues(),revision});modal.close();notify('Certificate settings saved.');}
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
  // Keep verification accessible when reading the PDF on the same phone.
  const link=pdf.context.obj({
    Type:'Annot',Subtype:'Link',Rect:[398,9,505,121],Border:[0,0,0],
    A:{Type:'Action',S:'URI',URI:window.PDFLib.PDFString.of(checkURL(award))}
  });
  page.node.addAnnot(pdf.context.register(link));
  const url=URL.createObjectURL(new Blob([await pdf.save()],{type:'application/pdf'}));
  const a=document.createElement('a');a.href=url;a.download='Certificate-'+award.number+'.pdf';
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
