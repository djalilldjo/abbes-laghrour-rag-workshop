import nodemailer from 'nodemailer';
import { hkdfSync } from 'node:crypto';
import { CompactEncrypt, compactDecrypt } from 'jose';
import { read, write } from './records.js';

const record='gmail-sender';
const portal='https://khenchela-rag-lab.vercel.app/';
const mailKey=key=>new Uint8Array(hkdfSync('sha256',key,'rag-lab','gmail-sender-v1',32));

export function address(value) {
  if(typeof value!=='string'||value.length>254||/[\r\n]/.test(value))return '';
  const email=value.trim().toLowerCase();
  const [local,domain,...extra]=email.split('@');
  if(extra.length||!domain||local.length>64||!domain.includes('.')||
    !/^[a-z0-9_+.'%!-]+$/.test(local)||local.startsWith('.')||local.endsWith('.')||local.includes('..')||
    !domain.split('.').every(s=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(s))||
    !/^[a-z]{2,63}$/.test(domain.split('.').at(-1)))return '';
  return email;
}

function transport(auth){
  return nodemailer.createTransport({
    host:'smtp.gmail.com',port:465,secure:true,auth,
    connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000,
    disableFileAccess:true,disableUrlAccess:true
  });
}
export async function getSender(key){
  const {data}=await read(record);
  if(!data?.sealed)return null;
  try{
    const {plaintext}=await compactDecrypt(data.sealed,mailKey(key),{
      keyManagementAlgorithms:['dir'],contentEncryptionAlgorithms:['A256GCM']
    });
    return JSON.parse(Buffer.from(plaintext).toString('utf8'));
  }catch{return null;}
}
export async function configureSender(body,key,send,fail){
  const {etag}=await read(record);
  let sealed=null,user='';
  if(body.action==='connectGmail'){
    user=address(body.email);
    const pass=typeof body.appPassword==='string'?body.appPassword.replaceAll(' ',''):'';
    if(!user||!/^[a-zA-Z0-9]{16}$/.test(pass))return fail(400,'Enter your Google email and 16-character app password.');
    const auth={user,pass};
    // Authenticate against Gmail without sending a message or exposing its diagnostics.
    try{await transport(auth).verify();}
    catch(e){
      return fail(422,e.code==='EAUTH'?'Google rejected the login. Check the address and use a new Google app password.':'Could not reach Gmail. Check your connection and try again.');
    }
    sealed=await new CompactEncrypt(Buffer.from(JSON.stringify(auth)))
      .setProtectedHeader({alg:'dir',enc:'A256GCM'}).encrypt(mailKey(key));
  }
  if(!await write(record,{sealed},etag))return fail(409,'Sender changed. Refresh registrations and retry.');
  return send(200,{sender:user});
}

export async function inviteByEmail(auth,email,username,password){
  const delivery=await transport(auth).sendMail({
    from:{name:'RAG Lab',address:auth.user},to:[{address:email,name:''}],
    subject:'Your Abbès Laghrour University RAG workshop login',
    text:[
      'Your instructor has approved your place in the RAG workshop.',
      '', 'Open '+portal, '', 'Username: '+username,'Temporary password: '+password,'',
      'Sign in within 7 days and choose a new password. Please keep these details private.',
      'Once signed in, choose Open in Colab to start the first lesson.', '',
      'If you did not register, please reply to the instructor and ignore these details.',
      'RAG Lab'
    ].join('\n')
  });
  if(delivery.accepted?.length!==1)throw Error('Email not accepted');
}
