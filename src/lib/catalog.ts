import { all, one } from './db';

export type CardRow = {
  id: string;
  name: string;
  name_pt: string | null;
  type: string | null;
  frame_type: string | null;
  race: string | null;
  attribute: string | null;
  level: number | null;
  atk: number | null;
  def: number | null;
  linkval: number | null;
  scale: number | null;
  archetype: string | null;
  desc: string | null;
  tcg_date: string | null;
  banlist_tcg: string | null;
  image_url: string | null;
  image_url_small: string | null;
  price_cm_eur_cents: number | null;
  price_tcg_usd_cents: number | null;
};

export type PrintingRow = {
  id: string;
  card_id: string;
  set_name: string;
  set_code: string;
  set_abbr: string;
  card_number: number;
  lang_code: string | null;
  rarity: string | null;
  rarity_code: string | null;
  release_date: string | null;
  price_usd_cents: number | null;
};

export type ParsedSetCode = { abbr: string; number: number; lang: string | null };

/**
 * Normaliza qualquer setcode para `abreviação + número`.
 * Cartas em português vêm `LOB-PT005`; o catálogo só lista `LOB-EN005`.
 */
export function normalizeSetCode(raw: string): ParsedSetCode | null {
  const clean = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
  const match = clean.match(/^([A-Z0-9]{2,5})-([A-Z]{2})?(\d{3,4})$/);
  if (!match) return null;
  return { abbr: match[1], lang: match[2] ?? null, number: Number(match[3]) };
}

export function parsePasscode(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  return digits.length === 8 ? digits : null;
}

export async function getCard(id: string): Promise<CardRow | null> {
  return one<CardRow>('SELECT * FROM cards WHERE id = ?', [id]);
}

export async function getPrintings(cardId: string): Promise<PrintingRow[]> {
  return all<PrintingRow>(
    `SELECT * FROM printings
      WHERE card_id = ?
      ORDER BY (price_usd_cents IS NULL), price_usd_cents DESC, release_date DESC, set_code`,
    [cardId],
  );
}

export async function getPrinting(id: string): Promise<PrintingRow | null> {
  return one<PrintingRow>('SELECT * FROM printings WHERE id = ?', [id]);
}

export type ScanResolution = {
  card: CardRow | null;
  printing: PrintingRow | null;
  printings: PrintingRow[];
  conflict: boolean;
};

/**
 * Resolve o que foi lido no scanner.
 * Ordem: setcode exato → setcode normalizado → passcode.
 */
export async function resolveScan(input: {
  passcode?: string | null;
  setcode?: string | null;
}): Promise<ScanResolution> {
  const passcode = input.passcode ? parsePasscode(input.passcode) : null;
  const rawSet = input.setcode?.trim().toUpperCase() || null;

  let printing: PrintingRow | null = null;
  if (rawSet) {
    printing = await one<PrintingRow>('SELECT * FROM printings WHERE set_code = ?', [rawSet]);
    if (!printing) {
      const parsed = normalizeSetCode(rawSet);
      if (parsed) {
        printing = await one<PrintingRow>(
          `SELECT * FROM printings
            WHERE set_abbr = ? AND card_number = ?
            ORDER BY (lang_code = 'EN') DESC, price_usd_cents DESC
            LIMIT 1`,
          [parsed.abbr, parsed.number],
        );
      }
    }
  }

  let card: CardRow | null = null;
  if (passcode) {
    card = await one<CardRow>('SELECT * FROM cards WHERE id = ?', [passcode]);
  }
  if (!card && printing) {
    card = await one<CardRow>('SELECT * FROM cards WHERE id = ?', [printing.card_id]);
  }

  const conflict = Boolean(passcode && printing && printing.card_id !== passcode);

  let printings: PrintingRow[] = [];
  if (card) printings = await getPrintings(card.id);

  return { card, printing, printings, conflict };
}

export async function searchCards(query: string, limit = 24): Promise<CardRow[]> {
  const term = query.trim();
  if (!term) return [];

  if (/^\d{8}$/.test(term)) {
    const exact = await getCard(term);
    return exact ? [exact] : [];
  }

  const like = `%${term.replace(/[%_]/g, '')}%`;
  return all<CardRow>(
    `SELECT * FROM cards
      WHERE name LIKE ? COLLATE NOCASE
      ORDER BY (archetype IS NOT NULL) DESC, name
      LIMIT ?`,
    [like, limit],
  );
}

export async function catalogStats(): Promise<{ cards: number; printings: number }> {
  const cards = await one<{ total: number }>('SELECT COUNT(*) AS total FROM cards');
  const printings = await one<{ total: number }>('SELECT COUNT(*) AS total FROM printings');
  return { cards: cards?.total ?? 0, printings: printings?.total ?? 0 };
}
