import { all, run } from './db';
import { enrich, getCollection, totals } from './collection';
import { recordPortfolioSnapshot } from './portfolio';
import { getFx, snapshotCard, type Fx } from './pricing';

const API = 'https://db.ygoprodeck.com/api/v7/cardinfo.php';

type ApiCard = {
  id: number;
  card_prices?: { cardmarket_price?: string; tcgplayer_price?: string }[];
  card_sets?: { set_code?: string; set_price?: string }[];
};

function toCents(value: string | undefined): number | null {
  if (!value) return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.round(parsed * 100);
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Atualiza preços apenas das cartas que existem em alguma coleção.
 * Respeita o limite de 20 req/s da YGOPRODeck usando lotes de 20 cartas.
 */
export async function refreshPrices(): Promise<{
  fx: Fx;
  cards: number;
  printings: number;
  snapshots: number;
  failures: number;
  portfolios: number;
}> {
  const fx = await getFx(true);
  const rows = await all<{ card_id: string }>(
    'SELECT DISTINCT card_id FROM collection_items WHERE deleted_at IS NULL',
  );
  const ids = rows.map((row) => row.card_id);

  const capturedAt = new Date().toISOString();
  let cards = 0;
  let printings = 0;
  let snapshots = 0;
  let failures = 0;

  for (const group of chunk(ids, 20)) {
    try {
      const response = await fetch(`${API}?id=${group.join(',')}`, {
        headers: { 'User-Agent': 'MillenniDex/0.1' },
        signal: AbortSignal.timeout(30000),
      });
      if (!response.ok) {
        failures += 1;
        continue;
      }
      const json = (await response.json()) as { data?: ApiCard[]; error?: string };
      if (json.error) {
        failures += 1;
        continue;
      }

      for (const card of json.data ?? []) {
        const prices = card.card_prices?.[0];
        const cm = toCents(prices?.cardmarket_price);
        const tcg = toCents(prices?.tcgplayer_price);

        await run(
          'UPDATE cards SET price_cm_eur_cents = ?, price_tcg_usd_cents = ?, fetched_at = ? WHERE id = ?',
          [cm, tcg, capturedAt, String(card.id)],
        );

        await snapshotCard(
          { id: String(card.id), price_cm_eur_cents: cm, price_tcg_usd_cents: tcg },
          capturedAt,
        );
        if (cm || tcg) snapshots += 1;

        for (const set of card.card_sets ?? []) {
          const price = toCents(set.set_price);
          if (!set.set_code || price === null) continue;
          await run('UPDATE printings SET price_usd_cents = ? WHERE set_code = ?', [
            price,
            set.set_code.toUpperCase(),
          ]);
          printings += 1;
        }
        cards += 1;
      }
    } catch {
      failures += 1;
    }
    await sleep(120);
  }

  // Fecha o dia com o valor do acervo de cada usuário (base para a variação 7d/30d).
  const users = await all<{ user_id: string }>(
    'SELECT DISTINCT user_id FROM collection_items WHERE deleted_at IS NULL',
  );
  let portfolios = 0;
  for (const { user_id } of users) {
    const rows = await getCollection(user_id);
    const summary = totals(enrich(rows, fx));
    await recordPortfolioSnapshot(user_id, summary.valueCents, summary.costCents, capturedAt);
    portfolios += 1;
  }

  return { fx, cards, printings, snapshots, failures, portfolios };
}
