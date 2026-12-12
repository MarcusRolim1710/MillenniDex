import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { one, run } from './db';

const SESSION_COOKIE = 'md_session';
const SESSION_DAYS = 30;

export type SessionUser = {
  id: string;
  email: string;
  display_name: string | null;
  username: string | null;
  created_at: string;
};

function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function createSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString('hex');
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);

  await run('INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)', [
    tokenHash(token),
    userId,
    expires.toISOString(),
    now.toISOString(),
  ]);

  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  return one<SessionUser>(
    `SELECT u.id, u.email, u.display_name, u.username, u.created_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
      WHERE s.id = ? AND s.expires_at > ?
      LIMIT 1`,
    [tokenHash(token), new Date().toISOString()],
  );
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await run('DELETE FROM sessions WHERE id = ?', [tokenHash(token)]);
  }
  jar.delete(SESSION_COOKIE);
}
