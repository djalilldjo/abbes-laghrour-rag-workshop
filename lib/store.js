import { readPrivateBlob } from './private-blob.js';
import { put, BlobPreconditionFailedError } from '@vercel/blob';
import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

const path = 'workshop/roster-v1.json';
const local = process.env.LOCAL_WORKSHOP === '1' && !process.env.VERCEL;
// Older workshops store just the user array. Keep it readable and commit
// invitation state and account creation together under a single revision.
function unpack(data,etag) {
  const {users,registrations}=Array.isArray(data)?{users:data,registrations:[]}:data;
  if(!Array.isArray(users)||!Array.isArray(registrations))throw Error('Invalid roster');
  return {users,registrations,etag};
}
export async function load() {
  if (local) {
    try { const raw=await readFile('.local/users.json','utf8'); return unpack(JSON.parse(raw),raw); }
    catch (err) { if (err.code !== 'ENOENT') throw err; return unpack([]); }
  }
  const file = await readPrivateBlob(path);
  return unpack(file?.data??[],file?.etag);
}

let localTail=Promise.resolve();
export async function save({users, registrations=[], etag}) {
  const data=JSON.stringify(registrations.length?{users,registrations}:users);
  if (local) {
    const commit=localTail.then(async()=>{
      if((await load()).etag!==etag)return false;
      await mkdir('.local', {recursive:true});
      const tmp='.local/'+randomUUID()+'.tmp';
      await writeFile(tmp,data,{mode:0o600});
      await rename(tmp,'.local/users.json');
      return true;
    });
    localTail=commit.catch(()=>{});
    return commit;
  }
  try {
    await put(path, data, {
      access: 'private', addRandomSuffix: false, contentType:'application/json',
      ...(etag ? {ifMatch:etag, allowOverwrite:true} : {allowOverwrite:false})
    });
    return true;
  } catch (err) {
    if (err instanceof BlobPreconditionFailedError || err.message.includes('already exists')) return false;
    throw err;
  }
}
