import { hkdfSync } from 'node:crypto';
import { CompactEncrypt, compactDecrypt } from 'jose';

// Separate these long-lived verification links from login tokens.
// A link contains no name and is never sufficient to log in or grant approval.
function linkKey(key) {
  return new Uint8Array(hkdfSync('sha256',key,'','rag-lab/certificate-verification/v1',32));
}

export async function verificationCode(key,id,number) {
  return new CompactEncrypt(Buffer.from(id+'|'+number))
    .setProtectedHeader({alg:'dir',enc:'A256GCM'}).encrypt(linkKey(key));
}

export async function readCode(key,code) {
  if(typeof code!=='string'||code.length>300||!/^[-_a-zA-Z0-9]+\.\.[-_a-zA-Z0-9]+\.[-_a-zA-Z0-9]+\.[-_a-zA-Z0-9]+$/.test(code))return null;
  try {
    const {plaintext}=await compactDecrypt(code,linkKey(key),{
      keyManagementAlgorithms:['dir'],contentEncryptionAlgorithms:['A256GCM']
    });
    const [id,number]=Buffer.from(plaintext).toString().split('|');
    if(/^[a-f0-9-]{36}$/.test(id)&&/^RAG-[A-F0-9]{12}$/.test(number))return {id,number};
  } catch {
    // An invalid or modified link does not identify any student.
  }
  return null;
}