'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

type Option = { value: string; label: string };

type Props = {
  sets: Option[];
  rarities: Option[];
  types: Option[];
  attributes: Option[];
  conditions: Option[];
  initial: Record<string, string>;
};

const control =
  'w-full rounded-lg border border-line bg-panel px-3 py-2 text-[13px] text-white outline-none focus:border-gold/50';

export function FilterBar({ sets, rarities, types, attributes, conditions, initial }: Props) {
  const router = useRouter();

  function submit(form: HTMLFormElement) {
    const data = new FormData(form);
    const params = new URLSearchParams();
    for (const [key, value] of data.entries()) {
      if (typeof value === 'string' && value.trim()) params.set(key, value.trim());
    }
    const query = params.toString();
    router.push(query ? `/colecao?${query}` : '/colecao');
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit(event.currentTarget);
      }}
      onChange={(event) => {
        const target = event.target as HTMLElement;
        if (target.tagName === 'SELECT') submit(event.currentTarget);
      }}
      className="panel space-y-2.5 rounded-xl p-3"
    >
      <div className="flex gap-2">
        <input
          name="q"
          defaultValue={initial.q ?? ''}
          placeholder="Buscar por nome ou código do set"
          className={control}
          inputMode="search"
        />
        <button
          type="submit"
          className="shrink-0 rounded-lg border border-gold/40 bg-gold/10 px-3 text-xs font-semibold text-gold"
        >
          Buscar
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5">
        <select name="set" defaultValue={initial.set ?? ''} className={control} aria-label="Set">
          <option value="">Todos os sets</option>
          {sets.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>

        <select name="rarity" defaultValue={initial.rarity ?? ''} className={control} aria-label="Raridade">
          <option value="">Toda raridade</option>
          {rarities.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>

        <select name="type" defaultValue={initial.type ?? ''} className={control} aria-label="Tipo">
          <option value="">Todo tipo</option>
          {types.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>

        <select name="attribute" defaultValue={initial.attribute ?? ''} className={control} aria-label="Atributo">
          <option value="">Todo atributo</option>
          {attributes.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>

        <select name="condition" defaultValue={initial.condition ?? ''} className={control} aria-label="Condição">
          <option value="">Toda condição</option>
          {conditions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>

        <select name="level" defaultValue={initial.level ?? ''} className={control} aria-label="Nível">
          <option value="">Todo nível</option>
          {Array.from({ length: 12 }, (_, index) => index + 1).map((level) => (
            <option key={level} value={level}>
              Nível {level}
            </option>
          ))}
        </select>

        <select name="sort" defaultValue={initial.sort ?? 'recent'} className={control} aria-label="Ordenar">
          <option value="recent">Mais recentes</option>
          <option value="price_desc">Maior preço</option>
          <option value="price_asc">Menor preço</option>
          <option value="name">Nome A–Z</option>
          <option value="release_desc">Lançamento</option>
        </select>
      </div>

      <div className="flex items-center gap-2">
        <input
          name="priceMin"
          defaultValue={initial.priceMin ?? ''}
          placeholder="Preço mín. (R$)"
          className={control}
          inputMode="decimal"
        />
        <input
          name="priceMax"
          defaultValue={initial.priceMax ?? ''}
          placeholder="Preço máx. (R$)"
          className={control}
          inputMode="decimal"
        />
        <Link
          href="/colecao"
          className="shrink-0 rounded-lg border border-line px-3 py-2 text-xs font-medium text-muted hover:text-white"
        >
          Limpar
        </Link>
      </div>
    </form>
  );
}
