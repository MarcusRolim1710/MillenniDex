'use server';

import { redirect } from 'next/navigation';
import { destroySession, createSession } from '@/lib/auth';
import { one, run } from '@/lib/db';
import { hashPassword, verifyPassword } from '@/lib/password';

export type AuthState = { error?: string } | null;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function registerAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const displayName = String(formData.get('name') ?? '').trim();
  const password = String(formData.get('password') ?? '');
  const confirm = String(formData.get('confirm') ?? '');

  if (!EMAIL_RE.test(email)) return { error: 'Informe um e-mail válido.' };
  if (displayName.length < 2) return { error: 'Digite seu nome (mínimo 2 letras).' };
  if (password.length < 6) return { error: 'A senha precisa ter ao menos 6 caracteres.' };
  if (password !== confirm) return { error: 'As senhas não conferem.' };

  const existing = await one<{ id: string }>('SELECT id FROM users WHERE email = ?', [email]);
  if (existing) return { error: 'Este e-mail já está cadastrado. Faça login.' };

  const id = crypto.randomUUID();
  await run(
    'INSERT INTO users (id, email, password_hash, username, display_name, created_at) VALUES (?, ?, ?, NULL, ?, ?)',
    [id, email, hashPassword(password), displayName, new Date().toISOString()],
  );

  await createSession(id);
  redirect('/inicio');
}

export async function loginAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const password = String(formData.get('password') ?? '');

  if (!email || !password) return { error: 'Preencha e-mail e senha.' };

  const user = await one<{ id: string; password_hash: string }>(
    'SELECT id, password_hash FROM users WHERE email = ?',
    [email],
  );
  if (!user || !verifyPassword(password, user.password_hash)) {
    return { error: 'E-mail ou senha inválidos.' };
  }

  await createSession(user.id);
  redirect('/inicio');
}

export async function logoutAction(): Promise<void> {
  await destroySession();
  redirect('/login');
}
