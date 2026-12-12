'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import type { AuthState } from '@/app/(auth)/actions';

type Props = {
  mode: 'login' | 'register';
  action: (state: AuthState, formData: FormData) => Promise<AuthState>;
};

const inputClass =
  'w-full rounded-xl border border-line bg-panel px-4 py-3 text-[15px] text-white outline-none transition placeholder:text-muted/60 focus:border-gold/60 focus:ring-2 focus:ring-gold/15';

export function AuthForm({ mode, action }: Props) {
  const [state, formAction, pending] = useActionState(action, null);
  const isRegister = mode === 'register';

  return (
    <form action={formAction} className="panel rounded-2xl p-6 shadow-2xl shadow-black/40">
      <h1 className="text-2xl font-bold tracking-tight">
        {isRegister ? 'Criar minha coleção' : 'Bem-vindo de volta'}
      </h1>
      <p className="mt-1 mb-6 text-sm text-muted">
        {isRegister
          ? 'Sua conta guarda o acervo, os preços e o histórico de scans.'
          : 'Entre para ver o valor atualizado do seu acervo.'}
      </p>

      <div className="space-y-4">
        {isRegister && (
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-muted">Seu nome</span>
            <input
              name="name"
              className={inputClass}
              placeholder="Joey Wheeler"
              autoComplete="name"
              required
            />
          </label>
        )}

        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-muted">E-mail</span>
          <input
            name="email"
            type="email"
            className={inputClass}
            placeholder="voce@email.com"
            autoComplete="email"
            inputMode="email"
            required
          />
        </label>

        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-muted">Senha</span>
          <input
            name="password"
            type="password"
            className={inputClass}
            placeholder="••••••••"
            autoComplete={isRegister ? 'new-password' : 'current-password'}
            minLength={6}
            required
          />
        </label>

        {isRegister && (
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-muted">Confirmar senha</span>
            <input
              name="confirm"
              type="password"
              className={inputClass}
              placeholder="••••••••"
              autoComplete="new-password"
              minLength={6}
              required
            />
          </label>
        )}
      </div>

      {state?.error && (
        <p className="mt-4 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="mt-6 w-full rounded-xl bg-gold px-4 py-3 text-sm font-bold text-ink transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending ? 'Aguarde…' : isRegister ? 'Criar coleção' : 'Entrar'}
      </button>

      <p className="mt-5 text-center text-sm text-muted">
        {isRegister ? 'Já tem conta?' : 'Ainda não tem conta?'}{' '}
        <Link href={isRegister ? '/login' : '/register'} className="font-semibold text-gold hover:underline">
          {isRegister ? 'Entrar' : 'Criar agora'}
        </Link>
      </p>
    </form>
  );
}
