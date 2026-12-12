import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthForm } from '@/components/AuthForm';
import { getCurrentUser } from '@/lib/auth';
import { registerAction } from '../actions';

export const metadata: Metadata = { title: 'Criar conta · MillenniDex' };

export default async function RegisterPage() {
  const user = await getCurrentUser();
  if (user) redirect('/inicio');

  return <AuthForm mode="register" action={registerAction} />;
}
