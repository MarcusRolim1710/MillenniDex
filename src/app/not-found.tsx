import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gold">404</p>
      <h1 className="mt-2 text-2xl font-bold">Carta não encontrada</h1>
      <p className="mt-2 max-w-sm text-sm text-muted">
        Esse passcode não existe no catálogo local. Sincronize o catálogo ou escaneie a carta novamente.
      </p>
      <div className="mt-6 flex gap-2">
        <Link href="/colecao" className="rounded-xl border border-line px-4 py-2.5 text-sm font-medium">
          Ir para a coleção
        </Link>
        <Link href="/escanear" className="rounded-xl bg-gold px-4 py-2.5 text-sm font-bold text-ink">
          Escanear
        </Link>
      </div>
    </div>
  );
}
