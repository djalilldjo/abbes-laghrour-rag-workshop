import {get,head} from '@vercel/blob';

// Compressed reads can return a weak tag. The storage API requires the
// original strong ETag for ifMatch, including when a logo makes JSON large.
export async function readPrivateBlob(path) {
  const file=await get(path,{
    access:'private',useCache:false,headers:{'Accept-Encoding':'identity'}
  });
  if(!file)return null;
  const data=await new Response(file.stream).json();
  let etag=file.blob.etag;
  if(etag?.startsWith('W/')){
    // If an intermediary compressed this response anyway, accept metadata
    // only when it describes the same content version we actually read.
    const metadata=await head(path);
    if(metadata.etag!==etag.slice(2))throw Error('Blob changed during read');
    etag=metadata.etag;
  }
  if(!etag)throw Error('Missing storage revision');
  return {data,etag};
}