import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CardTile } from '@/components/CardTile';
import { FilterBar } from '@/components/FilterBar';
import { getCurrentUser } from '@/lib/auth';
import { applyFilters, enrich, getCollection, totals, type CollectionFilters } from '@/lib/collection';
import { formatBRL, plural } from '@/lib/format';
import { getFx } from '@/lib/pricing';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function value(params: Record<string, string | string[] | undefined>, key: string): string {
  const raw = params[key];
  return Array.isArray(raw) ? (raw[0] ?? '') : (raw ?? '');
}

function unique(values: (string | null)[]): string[] {
  return [...new Set(values.filter((item): item is string => Boolean(item)))].sort();
}

export default async function ColecaoPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const params = await searchParams;
  const filters: CollectionFilters = {
    q: value(params, 'q'),
    set: value(params, 'set'),
    rarity: value(params, 'rarity'),
    type: value(params, 'type'),
    attribute: value(params, 'attribute'),
    condition: value(params, 'condition'),
    level: value(params, 'level'),
    priceMin: value(params, 'priceMin'),
    priceMax: value(params, 'priceMax'),
    sort: value(params, 'sort') || 'recent',
  };

  const rows = await getCollection(user.id);
  const fx = await getFx();
  const all = enrich(rows, fx);
  const filtered = applyFilters(all, filters);
  const summary = totals(filtered);
  const hasFilter = Boolean(
    filters.q || filters.set || filters.rarity || filters.type || filters.attribute || filters.condition || filters.level || filters.priceMin || filters.priceMax,
  );

  const sets = unique(all.map((item) => item.set_abbr)).map((set) => ({ value: set, label: set }));
  const rarities = unique(all.map((item) => item.rarity)).map((rarity) => ({ value: rarity, label: rarity }));
  const types = unique(all.map((item) => item.type)).map((type) => ({ value: type, label: type }));
  const attributes = unique(all.map((item) => item.attribute)).map((attribute) => ({
    value: attribute,
    label: attribute,
  }));
  const conditions = unique(all.map((item) => item.condition)).map((condition) => ({
    value: condition,
    label: condition,
  }));

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Minha coleção</h1>
          <p className="text-xs text-muted">
            {plural(summary.copies, 'carta', 'cartas')} · {plural(summary.uniquePrintings, 'versão', 'versões')}
            {hasFilter ? ' (filtrado)' : ''}
          </p>
        </div>
        <div className="text-right">
          <p className="text-[10px] uppercase tracking-wider text-muted">Valor</p>
          <p className="text-lg font-bold text-gold">{formatBRL(summary.valueCents)}</p>
        </div>
      </div>

      <FilterBar sets={sets} rarities={rarities} types={types} attributes={attributes} conditions={conditions} initial={{
        q: filters.q ?? '',
        set: filters.set ?? '',
        rarity: filters.rarity ?? '',
        type: filters.type ?? '',
        attribute: filters.attribute ?? '',
        condition: filters.condition ?? '',
        level: filters.level ?? '',
        priceMin: filters.priceMin ?? '',
        priceMax: filters.priceMax ?? '',
        sort: filters.sort ?? 'recent',
      }} />

      {filtered.length === 0 ? (
        <div className="panel rounded-2xl p-8 text-center">
          <h2 className="text-base font-semibold">
            {hasFilter ? 'Nenhuma carta com esses filtros' : 'Nenhuma carta escaneada ainda'}
          </h2>
          <p className="mx-auto mt-2 max-w-xs text-sm text-muted">
            {hasFilter
              ? 'Ajuste ou limpe os filtros para ver sua coleção completa.'
              : 'Use o scanner para registrar suas cartas. Cada scan comprova a posse.'}
          </p>
          <div className="mt-5 flex justify-center gap-2">
            {hasFilter ? (
              <Link href="/colecao" className="rounded-lg border border-line px-4 py-2 text-sm font-medium">
                Limpar filtros
              </Link>
            ) : null}
            <Link href="/escanear" className="rounded-lg bg-gold px-4 py-2 text-sm font-bold text-ink">
              Escanear carta
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
          {filtered.map((item) => (
            <CardTile
              key={item.id}
              href={`/carta/${item.card_id}`}
              name={item.name}
              image={item.image_url}
              subtitle={`${item.set_code} · ${item.rarity ?? '—'}`}
              price={formatBRL(item.valueCents)}
              quantity={item.quantity}
            />
          ))}
        </div>
      )}
    </div>
  );
}
