import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../env';

const win = () => Math.floor(Date.now() / 60000);
const sign = (p: string) => createHmac('sha256', env.QR_SECRET).update(p).digest('base64url');

export function makeQr(checkpost_id: string) {
  const w = win();
  const p = Buffer.from(`${checkpost_id}|${w}`).toString('base64url');
  return {
    qr_token: `${p}.${sign(p)}`,
    expires_at: new Date((w + 1) * 60000).toISOString(),
  };
}

export function readQr(token: string): string | null {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [p, s] = parts;
  if (!p || !s) return null;
  const good = Buffer.from(sign(p));
  const got = Buffer.from(s);
  if (got.length !== good.length || !timingSafeEqual(got, good)) return null;
  const decoded = Buffer.from(p, 'base64url').toString().split('|');
  if (decoded.length !== 2) return null;
  const [checkpost_id, w] = decoded;
  const windowNum = Number(w);
  if (!checkpost_id || !w || !Number.isInteger(windowNum)) return null;
  const diff = win() - windowNum;
  return diff >= 0 && diff <= 1 ? checkpost_id : null; // 1 window grace
}
