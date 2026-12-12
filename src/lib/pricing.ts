import { all, one, run } from './db';
import type { CardRow, PrintingRow } from './catalog';

export type Fx = {
  usd: number;
  eur: number;
  date: string;
  source: 'live' | 'stored' | 'fallback';
};

const FALLBACK_USD = 5.45;
const FALLBACK_EUR = 5.85;
const FX_URL = 'https://economia.awesomeapi.com.br/json/last/USD-BRL,EUR-BRL';

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

type FxRow = { pair: string; rate: number; date: string };

async function readStored(): Promise<FxRow[]> {
  return all<FxRow>('SELECT pair, rate, date FROM fx_rates ORDER BY date DESC LIMIT 16');
}

function pickLatest(rows: FxRow[], pair: string): FxRow | undefined {
  return rows
    .filter((row) => row.pair === pair)
    .sort((a, b) => (a.date < b.date ? 1 : -1))[0];
}

async function fetchLive(): Promise<{ usd: number; eur: number } | null> {
  const envUsd = Number(process.env.FX_USD_BRL);
  const envEur = Number(process.env.FX_EUR_BRL);
  if (envUsd > 0 && envEur > 0) {
    return { usd: envUsd, eur: envEur };
  }

  try {
    const response = await fetch(FX_URL, {
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) return null;
    const json = (await response.json()) as Record<string, { bid?: string }>;
    const usd = Number(json.USDBRL?.bid);
    const eur = Number(json.EURBRL?.bid);
    if (!(usd > 0) || !(eur > 0)) return null;
    return { usd, eur };
  } catch {
    return null;
  }
}

async function saveRate(pair: string, rate: number, date: string): Promise<void> {
  await run(
    `INSERT INTO fx_rates (pair, rate, date) VALUES (?, ?, ?)
     ON CONFLICT(pair, date) DO UPDATE SET rate = excluded.rate`,
    [pair, rate, date],
  );
}

/** Cotação do dia. Usa cache do banco, tenta a API e cai para constante se tudo falhar. */
export async function getFx(force = false): Promise<Fx> {
  const stored = await readStored();
  const usdRow = pickLatest(stored, 'USD/BRL');
  const eurRow = pickLatest(stored, 'EUR/BRL');
  const date = today();

  if (!force && usdRow && eurRow && usdRow.date === date && eurRow.date === date) {
    return { usd: usdRow.rate, eur: eurRow.rate, date, source: 'stored' };
  }

  const live = await fetchLive();
  if (live) {
    await saveRate('USD/BRL', live.usd, date);
    await saveRate('EUR/BRL', live.eur, date);
    return { ...live, date, source: 'live' };
  }

  if (usdRow && eurRow) {
    return { usd: usdRow.rate, eur: eurRow.rate, date: usdRow.date, source: 'stored' };
  }

  return { usd: FALLBACK_USD, eur: FALLBACK_EUR, date, source: 'fallback' };
}

export type PriceSource = { label: string; brlCents: number };
export type Valuation = { brlCents: number; sources: PriceSource[] };

/**
 * Média entre Cardmarket (EUR) e TCGPlayer (USD), ambas convertidas para BRL.
 * Fontes sem preço são ignoradas; se nenhuma tiver, o valor é 0.
 */
export function cardValue(card: Pick<CardRow, 'price_cm_eur_cents' | 'price_tcg_usd_cents'>, fx: Fx): Valuation {
  const sources: PriceSource[] = [];
  if (card.price_cm_eur_cents && card.price_cm_eur_cents > 0) {
    sources.push({ label: 'Cardmarket', brlCents: Math.round(card.price_cm_eur_cents * fx.eur) });
  }
  if (card.price_tcg_usd_cents && card.price_tcg_usd_cents > 0) {
    sources.push({ label: 'TCGPlayer', brlCents: Math.round(card.price_tcg_usd_cents * fx.usd) });
  }
  const brlCents = sources.length
    ? Math.round(sources.reduce((sum, item) => sum + item.brlCents, 0) / sources.length)
    : 0;
  return { brlCents, sources };
}

/**
 * Valor de uma impressão específica.
 * A API só informa preço por impressão via TCGPlayer (`set_price`); o Cardmarket
 * é informado no nível da carta. Logo: usa o preço da versão quando existir e,
 * se não existir, cai para a média do card.
 */
export function printingValue(
  printing: Pick<PrintingRow, 'price_usd_cents'>,
  card: Pick<CardRow, 'price_cm_eur_cents' | 'price_tcg_usd_cents'>,
  fx: Fx,
): Valuation {
  if (printing.price_usd_cents && printing.price_usd_cents > 0) {
    return {
      brlCents: Math.round(printing.price_usd_cents * fx.usd),
      sources: [{ label: 'TCGPlayer (versão)', brlCents: Math.round(printing.price_usd_cents * fx.usd) }],
    };
  }
  return cardValue(card, fx);
}

/** Grava snapshots de preço (usado pelo cron) para manter o histórico. */
export async function snapshotCard(
  card: Pick<CardRow, 'id' | 'price_cm_eur_cents' | 'price_tcg_usd_cents'>,
  capturedAt = new Date().toISOString(),
): Promise<void> {
  if (card.price_cm_eur_cents && card.price_cm_eur_cents > 0) {
    await run(
      'INSERT INTO price_snapshots (id, card_id, printing_id, source, price_cents, currency, captured_at) VALUES (?, ?, NULL, ?, ?, ?, ?)',
      [crypto.randomUUID(), card.id, 'cardmarket', card.price_cm_eur_cents, 'EUR', capturedAt],
    );
  }
  if (card.price_tcg_usd_cents && card.price_tcg_usd_cents > 0) {
    await run(
      'INSERT INTO price_snapshots (id, card_id, printing_id, source, price_cents, currency, captured_at) VALUES (?, ?, NULL, ?, ?, ?, ?)',
      [crypto.randomUUID(), card.id, 'tcgplayer', card.price_tcg_usd_cents, 'USD', capturedAt],
    );
  }
}

export async function latestSnapshot(cardId: string, source: string): Promise<{ price_cents: number; captured_at: string } | null> {
  return one<{ price_cents: number; captured_at: string }>(
    'SELECT price_cents, captured_at FROM price_snapshots WHERE card_id = ? AND source = ? ORDER BY captured_at DESC LIMIT 1',
    [cardId, source],
  );
}
