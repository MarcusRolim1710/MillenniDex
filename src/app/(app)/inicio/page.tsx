import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CardTile } from '@/components/CardTile';
import { getCurrentUser } from '@/lib/auth';
import { catalogStats } from '@/lib/catalog';
import { enrich, getCollection, totals } from '@/lib/collection';
import { formatBRL, formatDate, formatPercent } from '@/lib/format';
import { getPortfolioHistory, variation } from '@/lib/portfolio';
import { getFx } from '@/lib/pricing';

export default async function InicioPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const rows = await getCollection(user.id);
  const fx = await getFx();
  const items = enrich(rows, fx);
  const summary = totals(items);

  const top = [...items].sort((a, b) => b.valueCents - a.valueCents).slice(0, 5);
  const recent = items.slice(0, 6);
  const stats = await catalogStats();
  const history = await getPortfolioHistory(user.id);
  const variation7 = variation(history, summary.valueCents, 7);
  const variation30 = variation(history, summary.valueCents, 30);

  const firstName = (user.display_name ?? user.email).split(' ')[0];
  const today = formatDate(new Date().toISOString());

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.18em] text-muted">{today}</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">Olá, {firstName}</h1>
      </div>

      <section className="relative overflow-hidden rounded-2xl border border-gold/25 bg-gradient-to-br from-gold/15 via-panel to-panel p-5">
        <div className="absolute -right-10 -top-12 h-36 w-36 rounded-full bg-gold/10 blur-2xl" />
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold/80">
          Valor estimado do acervo
        </p>
        <p className="mt-1 text-4xl font-black tracking-tight text-white">{formatBRL(summary.valueCents)}</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted">
          <span>
            <strong className="text-white">{summary.copies}</strong> cartas
          </span>
          <span>
            <strong className="text-white">{summary.uniquePrintings}</strong> versões
          </span>
          <span>
            <strong className="text-white">{summary.uniqueCards}</strong> cartas distintas
          </span>
          {summary.costCents > 0 && (
            <span className={summary.profitCents >= 0 ? 'text-ok' : 'text-danger'}>
              {summary.profitCents >= 0 ? '+' : '−'}
              {formatBRL(Math.abs(summary.profitCents))} sobre o custo
            </span>
          )}
        </div>
        <p className="mt-3 text-[10px] text-muted/70">
          Média Cardmarket + TCGPlayer · câmbio USD {fx.usd.toFixed(2)} / EUR {fx.eur.toFixed(2)} (
          {fx.source === 'live' ? 'ao vivo' : fx.source === 'stored' ? 'em cache' : 'estimado'})
        </p>
        {(variation7 || variation30) && (
          <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
            {variation7 && (
              <span
                className={`rounded-md px-2 py-0.5 ${
                  variation7.deltaCents >= 0 ? 'bg-ok/10 text-ok' : 'bg-danger/10 text-danger'
                }`}
              >
                7d {formatBRL(Math.abs(variation7.deltaCents))} ({formatPercent(variation7.percent)})
              </span>
            )}
            {variation30 && (
              <span
                className={`rounded-md px-2 py-0.5 ${
                  variation30.deltaCents >= 0 ? 'bg-ok/10 text-ok' : 'bg-danger/10 text-danger'
                }`}
              >
                30d {formatBRL(Math.abs(variation30.deltaCents))} ({formatPercent(variation30.percent)})
              </span>
            )}
          </div>
        )}
      </section>

      <div className="grid grid-cols-2 gap-3">
        <Link
          href="/escanear"
          className="flex items-center justify-between rounded-xl bg-gold px-4 py-3.5 text-sm font-bold text-ink transition hover:brightness-110"
        >
          Escanear carta
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M4 8V6a2 2 0 0 1 2-2h2M20 8V6a2 2 0 0 0-2-2h-2M4 16v2a2 2 0 0 0 2 2h2M20 16v2a2 2 0 0 1-2 2h-2" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        </Link>
        <Link
          href="/colecao"
          className="flex items-center justify-between rounded-xl border border-line bg-panel px-4 py-3.5 text-sm font-semibold text-white transition hover:border-gold/40"
        >
          Ver coleção
          <svg viewBox="0 0 24 24" className="h-5 w-5 text-muted" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="m9 18 6-6-6-6" />
          </svg>
        </Link>
      </div>

      {stats.cards === 0 && (
        <p className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-xs text-danger">
          O catálogo está vazio. Rode <code className="font-mono">npm run db:seed</code> para baixar as
          cartas.
        </p>
      )}

      {items.length === 0 ? (
        <section className="panel rounded-2xl p-6 text-center">
          <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full border border-gold/30 bg-gold/10 text-gold">
            <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.7">
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <path d="M7 9h4M7 13h6" />
              <circle cx="17" cy="12" r="2.5" />
            </svg>
          </div>
          <h2 className="text-lg font-bold">Sua coleção começa com um scan</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm text-muted">
            Aponte a câmera para o código impresso no canto inferior esquerdo da carta. Apenas cartas
            escaneadas entram no acervo.
          </p>
          <Link
            href="/escanear"
            className="mt-5 inline-block rounded-xl bg-gold px-6 py-3 text-sm font-bold text-ink transition hover:brightness-110"
          >
            Escanear minha primeira carta
          </Link>
        </section>
      ) : (
        <>
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">Mais valiosas</h2>
              <Link href="/colecao?sort=price_desc" className="text-xs font-medium text-gold hover:underline">
                ver todas
              </Link>
            </div>
            <div className="panel divide-y divide-line/70 overflow-hidden rounded-xl">
              {top.map((item) => (
                <Link
                  key={item.id}
                  href={`/carta/${item.card_id}`}
                  className="flex items-center gap-3 px-3 py-2.5 transition hover:bg-panel-2/60"
                >
                  <span className="h-14 w-10 shrink-0 overflow-hidden rounded-md border border-line bg-panel-2">
                    {item.image_url_small || item.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.image_url_small ?? item.image_url ?? ''}
                        alt={item.name}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-white/90">{item.name}</span>
                    <span className="block truncate text-[11px] text-muted">
                      {item.set_code} · {item.rarity ?? '—'}
                      {item.quantity > 1 ? ` · ×${item.quantity}` : ''}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm font-semibold text-gold">{formatBRL(item.valueCents)}</span>
                </Link>
              ))}
            </div>
          </section>

          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">Adicionadas recentemente</h2>
              <Link href="/colecao" className="text-xs font-medium text-gold hover:underline">
                ver coleção
              </Link>
            </div>
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
              {recent.map((item) => (
                <CardTile
                  key={item.id}
                  href={`/carta/${item.card_id}`}
                  name={item.name}
                  image={item.image_url}
                  subtitle={item.set_code}
                  price={formatBRL(item.valueCents)}
                  quantity={item.quantity}
                />
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
