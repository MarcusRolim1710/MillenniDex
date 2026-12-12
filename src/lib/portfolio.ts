import { all, newId, run } from './db';

export type PortfolioSnapshot = {
  value_cents: number;
  cost_cents: number;
  captured_at: string;
};

export async function recordPortfolioSnapshot(
  userId: string,
  valueCents: number,
  costCents: number,
  capturedAt = new Date().toISOString(),
): Promise<void> {
  await run(
    'INSERT INTO portfolio_snapshots (id, user_id, value_cents, cost_cents, captured_at) VALUES (?, ?, ?, ?, ?)',
    [newId(), userId, valueCents, costCents, capturedAt],
  );
}

export async function getPortfolioHistory(userId: string, limit = 120): Promise<PortfolioSnapshot[]> {
  return all<PortfolioSnapshot>(
    `SELECT value_cents, cost_cents, captured_at
       FROM portfolio_snapshots
      WHERE user_id = ?
      ORDER BY captured_at DESC
      LIMIT ?`,
    [userId, limit],
  );
}

export type Variation = { deltaCents: number; percent: number; since: string };

/**
 * Compara o valor atual com o snapshot mais recente anterior ao corte (7/30 dias).
 * Sem histórico suficiente, retorna null — a UI não inventa variação.
 */
export function variation(
  history: PortfolioSnapshot[],
  currentValueCents: number,
  days: number,
): Variation | null {
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  const baseline = history.find((entry) => new Date(entry.captured_at).getTime() <= cutoff);
  if (!baseline || baseline.value_cents <= 0) return null;

  const deltaCents = currentValueCents - baseline.value_cents;
  return {
    deltaCents,
    percent: (deltaCents / baseline.value_cents) * 100,
    since: baseline.captured_at,
  };
}
