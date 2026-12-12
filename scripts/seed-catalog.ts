import { run } from '../src/lib/db';
import { migrate } from './migrate-lib';
import { fetchJson, upsertCards, type SetDateMap, type YgoCard } from './seed-lib';

const args = process.argv.slice(2);

function argValue(name: string, fallback: string): string {
  const found = args.find((item) => item.startsWith(`--${name}=`));
  return found ? found.split('=').slice(1).join('=') : fallback;
}

const pageSize = Math.max(1, Number(argValue('num', '500')));
const maxPages = Number(argValue('pages', '0')) || Number.POSITIVE_INFINITY;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

console.log(`[seed] banco: ${process.env.TURSO_DATABASE_URL || 'file:local.db'}`);
const applied = await migrate();
console.log(`[seed] schema ok (${applied} comandos)`);

const setDates: SetDateMap = new Map();
try {
  const sets = (await fetchJson('https://db.ygoprodeck.com/api/v7/cardsets.php')) as {
    set_name: string;
    tcg_date?: string;
  }[];
  for (const set of sets) setDates.set(set.set_name, set.tcg_date ?? null);
  console.log(`[seed] ${sets.length} sets com data de lançamento`);
} catch (error) {
  console.warn('[seed] não foi possível carregar datas dos sets:', (error as Error).message);
}

let offset = 0;
let page = 0;
let totalCards = 0;
let totalPrintings = 0;

while (page < maxPages) {
  const url = `https://db.ygoprodeck.com/api/v7/cardinfo.php?num=${pageSize}&offset=${offset}`;
  const json = (await fetchJson(url)) as {
    data?: YgoCard[];
    meta?: { total_rows?: number };
    error?: string;
  };

  if (json.error) throw new Error(json.error);
  const data = json.data ?? [];
  if (data.length === 0) break;

  const result = await upsertCards(data, setDates);
  totalCards += result.cards;
  totalPrintings += result.printings;
  page += 1;
  offset += data.length;

  console.log(
    `[seed] página ${page} · +${result.cards} cartas · +${result.printings} impressões · acumulado ${totalCards}`,
  );

  const totalRows = json.meta?.total_rows;
  if (typeof totalRows === 'number' && offset >= totalRows) break;
  await sleep(250);
}

await run(
  `UPDATE cards
      SET tcg_date = (SELECT MIN(release_date) FROM printings WHERE printings.card_id = cards.id)
    WHERE tcg_date IS NULL`,
);

await run(
  `INSERT INTO meta (key, value) VALUES ('catalog_last_sync', ?)
   ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  [new Date().toISOString()],
);

console.log(`[seed] concluído: ${totalCards} cartas e ${totalPrintings} impressões processadas`);
