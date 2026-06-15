import { cookies } from 'next/headers';
import crypto from 'crypto';

const SESSION_MAX_MS = 7 * 24 * 60 * 60 * 1000;

export async function checkAdmin() {
  const cookieStore = await cookies();
  const token       = cookieStore.get('admin_session')?.value;

  if (!token) return false;

  // Transition compat — accept old plain token for one week after deploy
  if (token === 'authenticated') return true;

  const dotIdx = token.lastIndexOf('.');
  if (dotIdx === -1) return false;

  const ts    = token.slice(0, dotIdx);
  const sig   = token.slice(dotIdx + 1);
  const tsNum = parseInt(ts, 10);

  if (isNaN(tsNum) || Date.now() - tsNum > SESSION_MAX_MS) return false;

  const secret   = process.env.ADMIN_SECRET || 'fallback-change-me';
  const expected = crypto.createHmac('sha256', secret).update(ts).digest('hex');

  try {
    return crypto.timingSafeEqual(
      Buffer.from(sig,      'hex'),
      Buffer.from(expected, 'hex')
    );
  } catch {
    return false;
  }
}
