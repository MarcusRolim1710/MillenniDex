import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { SubmitButton } from '@/components/SubmitButton';
import { getCurrentUser } from '@/lib/auth';
import { getCard, getPrintings } from '@/lib/catalog';
import { CONDITIONS, CONDITION_LABELS, enrich, getCollection, type Condition } from '@/lib/collection';
import { formatBRL, formatDate, formatUSD } from '@/lib/format';
import { cardValue, getFx } from '@/lib/pricing';
import { removeItemAction, updateItemAction } from '../../actions';

const field =
  'mt-1 w-full rounded-lg border border-line bg-panel px-2.5 py-2 text-[13px] text-white outline-none focus:border-gold/50';

export default async function CardPage({ params }: { params: Promise<{ passcode: string }> }) {
  const { passcode } = await params;
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const card = await getCard(passcode);
  if (!card) notFound();

  const [printings, rows, fx] = await Promise.all([getPrintings(card.id), getCollection(user.id), getFx()]);
  const mine = enrich(rows, fx).filter((item) => item.card_id === card.id);
  const price = cardValue(card, fx);
  const ownedCopies = mine.reduce((sum, item) => sum + item.quantity, 0);
  const ownedValue = mine.reduce((sum, item) => sum + item.valueCents * item.quantity, 0);
  const ownedPrintings = new Set(mine.map((item) => item.printing_id));

  return (
    <div className="space-y-5">
      <Link href="/colecao" className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-white">
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="m15 18-6-6 6-6" />
        </svg>
        Coleção
      </Link>

      <div className="grid gap-5 md:grid-cols-[240px_1fr]">
        <div className="mx-auto w-44 md:mx-0 md:w-full">
          <div className="overflow-hidden rounded-xl border border-line bg-panel-2 shadow-2xl shadow-black/50">
            {card.image_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={card.image_url} alt={card.name} className="h-full w-full object-cover" />
            ) : (
              <div className="grid aspect-[59/86] place-items-center text-xs text-muted">sem imagem</div>
            )}
          </div>
          <p className="mt-2 text-center text-[10px] text-muted">passcode {card.id}</p>
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">{card.name}</h1>
            {card.banlist_tcg && (
              <span className="rounded-md border border-danger/40 bg-danger/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-danger">
                {card.banlist_tcg}
              </span>
            )}
          </div>

          <p className="mt-1 text-xs text-muted">
            {[card.type, card.race, card.attribute].filter(Boolean).join(' · ')}
            {card.level ? ` · Nível ${card.level}` : ''}
            {card.archetype ? ` · ${card.archetype}` : ''}
          </p>

          <div className="mt-3 flex gap-4 text-sm">
            {typeof card.atk === 'number' && (
              <span className="rounded-lg border border-line bg-panel px-3 py-1.5">
                <span className="text-[10px] uppercase text-muted">ATK</span>{' '}
                <strong className="text-white">{card.atk}</strong>
              </span>
            )}
            {typeof card.def === 'number' && (
              <span className="rounded-lg border border-line bg-panel px-3 py-1.5">
                <span className="text-[10px] uppercase text-muted">DEF</span>{' '}
                <strong className="text-white">{card.def}</strong>
              </span>
            )}
            {typeof card.linkval === 'number' && (
              <span className="rounded-lg border border-line bg-panel px-3 py-1.5">
                <span className="text-[10px] uppercase text-muted">LINK</span>{' '}
                <strong className="text-white">{card.linkval}</strong>
              </span>
            )}
          </div>

          {card.desc && (
            <p className="mt-4 whitespace-pre-line rounded-xl border border-line bg-panel/70 p-3 text-[13px] leading-relaxed text-white/80">
              {card.desc}
            </p>
          )}

          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-gold/25 bg-gold/8 px-4 py-3">
              <p className="text-[10px] uppercase tracking-wider text-gold/80">Preço de mercado</p>
              <p className="text-xl font-bold text-white">{formatBRL(price.brlCents)}</p>
              <p className="mt-0.5 text-[10px] text-muted">
                {price.sources.map((source) => `${source.label} ${formatBRL(source.brlCents)}`).join(' · ') ||
                  'sem preço disponível'}
              </p>
            </div>
            <div className="rounded-xl border border-line bg-panel px-4 py-3">
              <p className="text-[10px] uppercase tracking-wider text-muted">No seu acervo</p>
              <p className="text-xl font-bold text-white">{ownedCopies}</p>
              <p className="mt-0.5 text-[10px] text-muted">
                {ownedCopies > 0 ? `${formatBRL(ownedValue)} em ${mine.length} versão(ões)` : 'você ainda não tem esta carta'}
              </p>
            </div>
          </div>

          {ownedCopies === 0 && (
            <Link
              href="/escanear"
              className="mt-4 inline-block rounded-xl bg-gold px-5 py-2.5 text-sm font-bold text-ink transition hover:brightness-110"
            >
              Escanear esta carta
            </Link>
          )}
        </div>
      </div>

      {mine.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">Suas cópias</h2>
          {mine.map((item) => (
            <div key={item.id} className="panel space-y-3 rounded-xl p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-white/90">
                  {item.set_code} · {item.rarity ?? '—'} · {item.condition}
                  {item.edition ? ` · ${item.edition === '1st' ? '1ª ed.' : 'unlimited'}` : ''}
                </span>
                <span className="font-semibold text-gold">
                  {formatBRL(item.valueCents * item.quantity)} ({item.quantity}×)
                </span>
              </div>

              {item.purchase_price_cents != null && (
                <p className="text-[11px] text-muted">
                  pago {formatBRL(item.purchase_price_cents)}
                  <span className={item.valueCents >= item.purchase_price_cents ? 'text-ok' : 'text-danger'}>
                    {' '}
                    · {item.valueCents >= item.purchase_price_cents ? '+' : '−'}
                    {formatBRL(Math.abs(item.valueCents - item.purchase_price_cents))} por unidade
                  </span>
                </p>
              )}

              <form action={updateItemAction} className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                <input type="hidden" name="itemId" value={item.id} />
                <label className="text-[11px] text-muted">
                  Qtd
                  <input name="quantity" type="number" min={1} max={999} defaultValue={item.quantity} className={field} />
                </label>
                <label className="text-[11px] text-muted">
                  Condição
                  <select name="condition" defaultValue={item.condition} className={field}>
                    {CONDITIONS.map((condition) => (
                      <option key={condition} value={condition}>
                        {condition} — {CONDITION_LABELS[condition as Condition]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-[11px] text-muted">
                  Edição
                  <select name="edition" defaultValue={item.edition ?? ''} className={field}>
                    <option value="">—</option>
                    <option value="1st">1ª edição</option>
                    <option value="unlimited">Unlimited</option>
                  </select>
                </label>
                <label className="text-[11px] text-muted">
                  Pago (R$)
                  <input
                    name="purchasePrice"
                    inputMode="decimal"
                    placeholder="0,00"
                    defaultValue={
                      item.purchase_price_cents ? (item.purchase_price_cents / 100).toFixed(2).replace('.', ',') : ''
                    }
                    className={field}
                  />
                </label>
                <div className="flex items-end">
                  <SubmitButton className="w-full rounded-lg bg-gold/90 px-3 py-2 text-xs font-bold text-ink transition hover:brightness-110 disabled:opacity-60">
                    Salvar
                  </SubmitButton>
                </div>
              </form>

              <form action={removeItemAction} className="flex justify-end">
                <input type="hidden" name="itemId" value={item.id} />
                <SubmitButton
                  confirmMessage="Remover esta carta da sua coleção?"
                  className="rounded-lg border border-danger/30 px-3 py-1.5 text-[11px] font-medium text-danger hover:bg-danger/10"
                >
                  Remover
                </SubmitButton>
              </form>
            </div>
          ))}
        </section>
      )}

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-muted">
          Versões no catálogo ({printings.length})
        </h2>
        <div className="panel max-h-80 divide-y divide-line/70 overflow-auto rounded-xl">
          {printings.map((printing) => {
            const brl = printing.price_usd_cents ? printing.price_usd_cents * fx.usd : null;
            const owned = ownedPrintings.has(printing.id);
            return (
              <div key={printing.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-medium text-white/90">
                    {printing.set_code}
                    {owned && (
                      <span className="ml-2 rounded bg-ok/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-ok">
                        sua
                      </span>
                    )}
                  </p>
                  <p className="truncate text-[11px] text-muted">
                    {printing.set_name} · {printing.rarity ?? '—'} · {formatDate(printing.release_date)}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-semibold text-gold">{brl ? formatBRL(Math.round(brl)) : '—'}</p>
                  {printing.price_usd_cents ? (
                    <p className="text-[10px] text-muted">{formatUSD(printing.price_usd_cents)}</p>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
