import { all, newId, one, run } from './db';
import { printingValue, type Fx, type PriceSource } from './pricing';

export const CONDITIONS = ['NM', 'LP', 'MP', 'HP', 'DMG'] as const;
export type Condition = (typeof CONDITIONS)[number];

export const CONDITION_LABELS: Record<Condition, string> = {
  NM: 'Near Mint',
  LP: 'Lightly Played',
  MP: 'Moderately Played',
  HP: 'Heavily Played',
  DMG: 'Damaged',
};

export function isCondition(value: string): value is Condition {
  return (CONDITIONS as readonly string[]).includes(value);
}

export type CollectionRow = {
  id: string;
  quantity: number;
  condition: string;
  edition: string | null;
  language: string | null;
  purchase_price_cents: number | null;
  acquired_at: string | null;
  notes: string | null;
  created_at: string;
  card_id: string;
  name: string;
  type: string | null;
  attribute: string | null;
  race: string | null;
  level: number | null;
  archetype: string | null;
  image_url: string | null;
  image_url_small: string | null;
  price_cm_eur_cents: number | null;
  price_tcg_usd_cents: number | null;
  printing_id: string;
  set_name: string;
  set_code: string;
  set_abbr: string;
  card_number: number;
  rarity: string | null;
  release_date: string | null;
  price_usd_cents: number | null;
};

export async function getCollection(userId: string): Promise<CollectionRow[]> {
  return all<CollectionRow>(
    `SELECT ci.id, ci.quantity, ci.condition, ci.edition, ci.language,
            ci.purchase_price_cents, ci.acquired_at, ci.notes, ci.created_at,
            c.id AS card_id, c.name, c.type, c.attribute, c.race, c.level, c.archetype,
            c.image_url, c.image_url_small,
            c.price_cm_eur_cents, c.price_tcg_usd_cents,
            p.id AS printing_id, p.set_name, p.set_code, p.set_abbr, p.card_number,
            p.rarity, p.release_date, p.price_usd_cents
       FROM collection_items ci
       JOIN cards c ON c.id = ci.card_id
       JOIN printings p ON p.id = ci.printing_id
      WHERE ci.user_id = ? AND ci.deleted_at IS NULL
      ORDER BY ci.created_at DESC`,
    [userId],
  );
}

export type EnrichedItem = CollectionRow & {
  valueCents: number;
  sources: PriceSource[];
  costCents: number | null;
};

export function enrich(items: CollectionRow[], fx: Fx): EnrichedItem[] {
  return items.map((item) => {
    const valuation = printingValue(item, item, fx);
    return {
      ...item,
      valueCents: valuation.brlCents,
      sources: valuation.sources,
      costCents: item.purchase_price_cents,
    };
  });
}

export type CollectionTotals = {
  copies: number;
  uniquePrintings: number;
  uniqueCards: number;
  valueCents: number;
  costCents: number;
  profitCents: number;
};

export function totals(items: EnrichedItem[]): CollectionTotals {
  const cards = new Set<string>();
  let copies = 0;
  let valueCents = 0;
  let costCents = 0;

  for (const item of items) {
    copies += item.quantity;
    cards.add(item.card_id);
    valueCents += item.valueCents * item.quantity;
    if (item.costCents) costCents += item.costCents * item.quantity;
  }

  return {
    copies,
    uniquePrintings: items.length,
    uniqueCards: cards.size,
    valueCents,
    costCents,
    profitCents: valueCents - costCents,
  };
}

export type CollectionFilters = {
  q?: string;
  set?: string;
  rarity?: string;
  type?: string;
  attribute?: string;
  condition?: string;
  level?: string;
  priceMin?: string;
  priceMax?: string;
  sort?: string;
};

function toCents(value?: string): number | null {
  if (!value) return null;
  const parsed = Number(value.replace(',', '.'));
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.round(parsed * 100);
}

export function applyFilters(items: EnrichedItem[], filters: CollectionFilters): EnrichedItem[] {
  const q = filters.q?.trim().toLowerCase();
  const priceMin = toCents(filters.priceMin);
  const priceMax = toCents(filters.priceMax);
  const level = filters.level ? Number(filters.level) : null;

  const filtered = items.filter((item) => {
    if (q && !item.name.toLowerCase().includes(q) && !item.set_code.toLowerCase().includes(q)) return false;
    if (filters.set && item.set_abbr !== filters.set) return false;
    if (filters.rarity && item.rarity !== filters.rarity) return false;
    if (filters.type && item.type !== filters.type) return false;
    if (filters.attribute && item.attribute !== filters.attribute) return false;
    if (filters.condition && item.condition !== filters.condition) return false;
    if (level !== null && item.level !== level) return false;
    const unitPrice = item.valueCents;
    if (priceMin !== null && unitPrice < priceMin) return false;
    if (priceMax !== null && unitPrice > priceMax) return false;
    return true;
  });

  const sort = filters.sort ?? 'recent';
  const sorted = [...filtered];
  if (sort === 'price_desc') sorted.sort((a, b) => b.valueCents - a.valueCents);
  else if (sort === 'price_asc') sorted.sort((a, b) => a.valueCents - b.valueCents);
  else if (sort === 'name') sorted.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  else if (sort === 'release_desc') {
    sorted.sort((a, b) => (a.release_date ?? '').localeCompare(b.release_date ?? '') * -1);
  }
  return sorted;
}

export type AddItemInput = {
  userId: string;
  cardId: string;
  printingId: string;
  condition: string;
  edition?: string | null;
  language?: string | null;
  purchasePriceCents?: number | null;
  quantity?: number;
  verification?: 'auto' | 'corrigida';
  passcodeRaw?: string | null;
  setcodeRaw?: string | null;
  confidence?: number | null;
};

export type AddItemResult = {
  itemId: string;
  quantity: number;
  incremented: boolean;
};

/**
 * Adiciona uma carta escaneada.
 * Se já existir a mesma impressão/condição/edição/idioma, incrementa a quantidade.
 * Uma linha em `scans` é sempre registrada (trilha de auditoria).
 */
export async function addItem(input: AddItemInput): Promise<AddItemResult> {
  const quantity = Math.max(1, Math.trunc(input.quantity ?? 1));
  const condition = isCondition(input.condition) ? input.condition : 'NM';
  const edition = input.edition || null;
  const language = input.language || null;
  const now = new Date().toISOString();

  const existing = await one<{ id: string; quantity: number; deleted_at: string | null }>(
    `SELECT id, quantity, deleted_at FROM collection_items
      WHERE user_id = ? AND printing_id = ? AND condition = ?
        AND IFNULL(edition, '') = IFNULL(?, '')
        AND IFNULL(language, '') = IFNULL(?, '')
      LIMIT 1`,
    [input.userId, input.printingId, condition, edition, language],
  );

  let itemId: string;
  let finalQuantity: number;
  let incremented = false;

  if (existing) {
    itemId = existing.id;
    if (existing.deleted_at) {
      finalQuantity = quantity;
      await run(
        `UPDATE collection_items
            SET quantity = ?, deleted_at = NULL, updated_at = ?,
                purchase_price_cents = COALESCE(?, purchase_price_cents)
          WHERE id = ?`,
        [finalQuantity, now, input.purchasePriceCents ?? null, itemId],
      );
    } else {
      finalQuantity = existing.quantity + quantity;
      incremented = true;
      await run(
        `UPDATE collection_items
            SET quantity = ?, updated_at = ?,
                purchase_price_cents = COALESCE(?, purchase_price_cents)
          WHERE id = ?`,
        [finalQuantity, now, input.purchasePriceCents ?? null, itemId],
      );
    }
  } else {
    itemId = newId();
    finalQuantity = quantity;
    await run(
      `INSERT INTO collection_items
        (id, user_id, card_id, printing_id, quantity, condition, edition, language,
         purchase_price_cents, acquired_at, notes, created_at, updated_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, NULL)`,
      [
        itemId,
        input.userId,
        input.cardId,
        input.printingId,
        finalQuantity,
        condition,
        edition,
        language,
        input.purchasePriceCents ?? null,
        now,
        now,
        now,
      ],
    );
  }

  await run(
    `INSERT INTO scans (id, user_id, item_id, passcode_raw, setcode_raw, confidence, verification, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newId(),
      input.userId,
      itemId,
      input.passcodeRaw ?? null,
      input.setcodeRaw ?? null,
      input.confidence ?? null,
      input.verification ?? 'auto',
      now,
    ],
  );

  return { itemId, quantity: finalQuantity, incremented };
}

export async function updateItem(
  userId: string,
  itemId: string,
  patch: { quantity?: number; condition?: string; edition?: string | null; language?: string | null; purchasePriceCents?: number | null },
): Promise<void> {
  const current = await one<CollectionRow>(
    'SELECT * FROM collection_items WHERE id = ? AND user_id = ? AND deleted_at IS NULL',
    [itemId, userId],
  );
  if (!current) throw new Error('Carta não encontrada na sua coleção.');

  const quantity = Math.max(1, Math.trunc(patch.quantity ?? current.quantity));
  const condition = patch.condition && isCondition(patch.condition) ? patch.condition : current.condition;
  const edition = patch.edition === undefined ? current.edition : patch.edition || null;
  const language = patch.language === undefined ? current.language : patch.language || null;
  const purchasePrice =
    patch.purchasePriceCents === undefined ? current.purchase_price_cents : patch.purchasePriceCents;

  await run(
    `UPDATE collection_items
        SET quantity = ?, condition = ?, edition = ?, language = ?, purchase_price_cents = ?, updated_at = ?
      WHERE id = ? AND user_id = ?`,
    [quantity, condition, edition, language, purchasePrice, new Date().toISOString(), itemId, userId],
  );
}

export async function removeItem(userId: string, itemId: string): Promise<void> {
  await run(
    'UPDATE collection_items SET deleted_at = ?, updated_at = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL',
    [new Date().toISOString(), new Date().toISOString(), itemId, userId],
  );
}

export async function countScans(userId: string): Promise<number> {
  const row = await one<{ total: number }>('SELECT COUNT(*) AS total FROM scans WHERE user_id = ?', [userId]);
  return row?.total ?? 0;
}
