import { redirect } from 'next/navigation';
import { BottomNav } from '@/components/BottomNav';
import { getCurrentUser } from '@/lib/auth';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const initial = (user.display_name ?? user.email).slice(0, 1).toUpperCase();

  return (
    <div className="safe-top mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-4">
      <header className="flex items-center justify-between py-3">
        <span className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-lg border border-gold/40 bg-gold/10 text-[11px] font-black tracking-widest text-gold">
            MD
          </span>
          <span className="text-base font-black tracking-tight">
            Millenni<span className="gold-text">Dex</span>
          </span>
        </span>
        <a
          href="/ajustes"
          className="grid h-9 w-9 place-items-center rounded-full border border-line bg-panel text-xs font-bold text-gold"
          aria-label="Ajustes da conta"
        >
          {initial}
        </a>
      </header>

      <main className="flex-1 pb-28">{children}</main>

      <BottomNav />
    </div>
  );
}
