import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
export async function hash(password, salt = randomBytes(16).toString('hex')) {
  const digest = await derive(password, salt, 32, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 });
  return salt + '.' + digest.toString('hex');
}

export async function matches(password, record) {
  const candidate = await hash(password, record.split('.')[0]);
  return candidate.length === record.length && timingSafeEqual(Buffer.from(candidate), Buffer.from(record));
}

export function configuration(password) {
  return hash(password).then(admin => ({admin, signingKey: randomBytes(32).toString('hex')}));
}
