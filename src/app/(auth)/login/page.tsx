import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthForm } from '@/components/AuthForm';
import { getCurrentUser } from '@/lib/auth';
import { loginAction } from '../actions';

export const metadata: Metadata = { title: 'Entrar · MillenniDex' };

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect('/inicio');

  return <AuthForm mode="login" action={loginAction} />;
}
