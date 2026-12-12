import Link from 'next/link';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-5 py-10">
      <Link href="/" className="mb-8 flex items-center gap-3">
        <span className="grid h-11 w-11 place-items-center rounded-xl border border-gold/40 bg-gold/10 text-sm font-black tracking-widest text-gold">
          MD
        </span>
        <span className="text-xl font-black tracking-tight">
          Millenni<span className="gold-text">Dex</span>
        </span>
      </Link>
      <div className="w-full max-w-sm">{children}</div>
      <p className="mt-8 max-w-xs text-center text-[11px] leading-relaxed text-muted">
        Projeto pessoal de colecionador. Não afiliado à Konami. Dados de cartas via YGOPRODeck.
      </p>
    </div>
  );
}
