import { get, put, BlobPreconditionFailedError } from '@vercel/blob';
import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';

const path = 'workshop/roster-v1.json';
const local = process.env.LOCAL_WORKSHOP === '1' && !process.env.VERCEL;
export async function load() {
  if (local) {
    try { return { users: JSON.parse(await readFile('.local/users.json', 'utf8')) }; }
    catch (err) { if (err.code !== 'ENOENT') throw err; return {users: []}; }
  }
  const file = await get(path, {access: 'private', useCache: false});
  if (!file) return {users: []};
  return {users: await new Response(file.stream).json(), etag: file.blob.etag};
}

export async function save({users, etag}) {
  if (local) {
    await mkdir('.local', {recursive:true});
    await writeFile('.local/users.tmp', JSON.stringify(users), {mode:0o600});
    await rename('.local/users.tmp', '.local/users.json');
    return true;
  }
  try {
    await put(path, JSON.stringify(users), {
      access: 'private', addRandomSuffix: false, contentType:'application/json',
      ...(etag ? {ifMatch:etag, allowOverwrite:true} : {allowOverwrite:false})
    });
    return true;
  } catch (err) {
    if (err instanceof BlobPreconditionFailedError || err.message.includes('already exists')) return false;
    throw err;
  }
}
