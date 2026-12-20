import './vendor/fflate-0.8.4.js';

// Read only the text needed for the first worksheet, entirely in this browser.
const { unzipSync,zipSync,strToU8,strFromU8 }=self.fflate;
const children=(node,type)=>Array.from(node.getElementsByTagNameNS('*',type));
const key=s=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const fieldNames=[
  ['full name','student name','students names','student names','name','names','student','students','nom complet','nom et prénom','nom prénom','prénom et nom','prénom nom','nom de l’étudiant','الاسم الكامل','الاسم واللقب','اللقب والاسم','اسم الطالب'],
  ['first name','given name','prénom','prénoms','الاسم','اسم'],
  ['last name','family name','surname','nom','اللقب','لقب']
].map(items=>new Set(items.map(key)));
function parseXML(files,path){
  if(!files[path])throw Error('Open the file in Excel and save it as an unprotected .xlsx workbook.');
  const source=strFromU8(files[path]);
  if(/<!DOCTYPE|<!ENTITY/i.test(source))throw Error('This file contains unsupported XML.');
  const doc=new DOMParser().parseFromString(source,'application/xml');
  if(children(doc,'parsererror').length)throw Error('This sheet could not be read. Try the template.');
  return doc;
}
const getText=node=>children(node,'t').map(x=>x.textContent).join('');
const clean=s=>s.normalize('NFC').trim().replace(/\s+/g,' ');
function worksheet(bytes){
  let size=0;
  const files=unzipSync(bytes,{filter:entry=>{
    if(!/^xl\/(workbook\.xml|_rels\/workbook\.xml.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(entry.name))return false;
    size+=entry.originalSize;
    if(size>16*1024*1024)throw Error('Save just the student names in a smaller workbook.');
    return true;
  }});
  const book=parseXML(files,'xl/workbook.xml');
  const sheet=children(book,'sheet')[0];
  if(!sheet || ['hidden','veryHidden'].includes(sheet.getAttribute('state')))throw Error('Make the first worksheet visible before uploading.');
  const id=Array.from(sheet.attributes).find(a=>a.localName==='id')?.value;
  const rels=parseXML(files,'xl/_rels/workbook.xml.rels');
  const target=children(rels,'Relationship').find(x=>x.getAttribute('Id')===id)?.getAttribute('Target')||'';
  const path=target.startsWith('/')?target.slice(1):'xl/'+target.replace(/^\.\//,'');
  if(!/^xl\/worksheets\/[^/]+\.xml$/.test(path))throw Error('The first tab must be a worksheet.');
  const shared=files['xl/sharedStrings.xml']?children(parseXML(files,'xl/sharedStrings.xml'),'si').map(getText):[];
  const rows=[];
  const xml=parseXML(files,path);
  for(const row of children(xml,'row')){
    if(['1','true'].includes(row.getAttribute('hidden')))continue;
    const values=new Map();
    for(const c of children(row,'c')){
      const col=c.getAttribute('r')?.match(/^[A-Z]+/)?.[0];
      if(!col)continue;
      const type=c.getAttribute('t'),raw=children(c,'v')[0]?.textContent||'';
      const value=children(c,'f').length||type==='e'?null:
        type==='s'?shared[Number(raw)]:type==='inlineStr'?getText(c):raw;
      if(value===null||value?.trim())values.set(col,value===null?null:clean(value));
    }
    if(values.size)rows.push({num:Number(row.getAttribute('r'))||rows.length+1,values});
  }
  return rows;
}
export async function readNames(file){
  if(!/\.xlsx$/i.test(file.name)||file.size>5*1024*1024)throw Error('Choose a .xlsx file up to 5 MB. Save older .xls files as .xlsx first.');
  const rows=worksheet(new Uint8Array(await file.arrayBuffer()));
  if(!rows.length)throw Error('The first worksheet is empty.');
  const header=rows[0].values;
  const [full,first,last]=fieldNames.map(set=>[...header].find(([,v])=>v&&set.has(key(v)))?.[0]);
  let columns=full?[full]:[first,last].filter(Boolean);
  if(columns.length)rows.shift();
  else if(header.size===1 && rows.every(r=>r.values.size===1))columns=[...header.keys()];
  else throw Error('Use a Full name column or First name and Last name columns on the first row.');
  const list=[];
  for(const row of rows){
    const parts=columns.map(c=>row.values.get(c));
    if(parts.every(v=>v===undefined))continue;
    const name=parts.filter(Boolean).join(' ');
    const error=parts.includes(null)?'Use plain text instead of a formula or error.':
      name.length>120?'Shorten to 120 characters.':
      !/\p{L}/u.test(name)||/^[=+@-]|[\p{Cc}\p{Cf}]/u.test(name)?'Check the name.':'';
    list.push({num:row.num,fullName:name.slice(0,120),error});
  }
  if(!list.length)throw Error('Add one name per row below the header, then save the workbook.');
  if(list.length>1000)throw Error('Split the class into files of up to 1,000 names each.');
  return list;
}
export function preview(list,roster){
  const handles=new Set(['admin',...roster.map(x=>x.username)]);
  const existing=new Set(roster.filter(s=>s.fullName).map(s=>key(s.fullName)));
  const seen=new Set();
  for(const row of list){
    if(row.error)continue;
    const id=key(row.fullName);
    row.warning=existing.has(id)?'Name already on roster':seen.has(id)?'Repeated name in file':'';
    row.selected=!existing.has(id);
    seen.add(id);
    const latin=row.fullName.normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').replace(/[^a-z0-9]+/g,'.').replace(/^\.+|\.+$/g,'');
    const base=latin.length>=3 && /[a-z]/.test(latin)?latin.slice(0,26).replace(/\.$/,''):'student';
    let username=base;
    for(let n=2;handles.has(username);n++)username=base+'.'+n;
    handles.add(username);
    row.username=username;
  }
  return list;
}

// Export new, literal text cells. Source formulas, links and formatting never enter the download.
function escapeText(value){
  return value.replace(/_x[0-9a-f]{4}_/gi,m=>'_x005F_'+m.slice(1)).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
}
export function excelFile(accounts){
  const records=[['Full name','Username','Password','Workshop URL','Source row'],
    ...accounts.map(a=>[a.fullName,a.username,a.password,location.origin,a.num])];
  const sheetRows=records.map((values,i)=>{
    const cells=values.map((value,j)=>{
      const address=String.fromCharCode(65+j)+(i+1);
      if(typeof value==='number')return '<c r="'+address+'"><v>'+value+'</v></c>';
      return '<c r="'+address+'" t="inlineStr" s="'+(i===0?1:2)+'"><is><t>'+escapeText(value)+'</t></is></c>';
    });
    return '<row r="'+(i+1)+'" ht="'+(i===0?26:values[0].length>39?45:20)+'" customHeight="1">'+cells.join('')+'</row>';
  }).join('');
  const main='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const relationships=entries=>'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
    entries.map(([type,target],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/'+type+'" Target="'+target+'"/>').join('')+'</Relationships>';
  const style='<styleSheet xmlns="'+main+'">'+
    '<fonts count="2"><font><sz val="10"/><name val="Helvetica Neue"/></font><font><b/><sz val="10"/><color rgb="FF28245E"/><name val="Helvetica Neue"/></font></fonts>'+
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE7E5FF"/><bgColor indexed="64"/></patternFill></fill></fills>'+
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'+
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
    '<cellXfs count="3"><xf xfId="0" numFmtId="0" fontId="0" fillId="0" borderId="0"/>'+
    '<xf xfId="0" numFmtId="0" fontId="1" fillId="2" borderId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'+
    '<xf xfId="0" numFmtId="49" fontId="0" fillId="0" borderId="0" applyAlignment="1" applyNumberFormat="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf></cellXfs>'+
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  const cols=[44,36,30,50,17].map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('');
  const sheet='<worksheet xmlns="'+main+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'+
    '<cols>'+cols+'</cols><sheetData>'+sheetRows+'</sheetData><autoFilter ref="A1:E'+records.length+'"/></worksheet>';
  const types='<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+
    [['workbook','sheet.main'],['worksheets/sheet1','worksheet'],['styles','styles']].map(([name,type])=>'<Override PartName="/xl/'+name+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.'+type+'+xml"/>').join('')+'</Types>';
  const encode=xml=>strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+xml);
  const content=zipSync({
    '[Content_Types].xml':encode(types),
    '_rels/.rels':encode(relationships([['officeDocument','xl/workbook.xml']])),
    'xl/workbook.xml':encode('<workbook xmlns="'+main+'" xmlns:r="'+rel+'"><sheets><sheet name="Student logins" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    'xl/_rels/workbook.xml.rels':encode(relationships([['worksheet','worksheets/sheet1.xml'],['styles','styles.xml']])),
    'xl/styles.xml':encode(style),
    'xl/worksheets/sheet1.xml':encode(sheet)
  });
  return new Blob([content],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
