import { db } from '../src/lib/db';

export type YgoCard = {
  id: number;
  name: string;
  type?: string;
  frameType?: string;
  desc?: string;
  atk?: number;
  def?: number;
  level?: number;
  linkval?: number;
  scale?: number;
  race?: string;
  attribute?: string;
  archetype?: string;
  banlist_info?: { ban_tcg?: string };
  card_images?: { image_url?: string; image_url_small?: string }[];
  card_prices?: {
    cardmarket_price?: string;
    tcgplayer_price?: string;
    ebay_price?: string;
    amazon_price?: string;
  }[];
  card_sets?: {
    set_name?: string;
    set_code?: string;
    set_rarity?: string;
    set_rarity_code?: string;
    set_price?: string;
  }[];
};

function toCents(value: string | undefined): number | null {
  if (!value) return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.round(parsed * 100);
}

function parseSetCode(code: string | undefined): { abbr: string; number: number } | null {
  if (!code) return null;
  const match = code.toUpperCase().match(/^([A-Z0-9]{2,5})-([A-Z]{2})?(\d{3,4})$/);
  if (!match) return null;
  return { abbr: match[1], number: Number(match[3]) };
}

export type SetDateMap = Map<string, string | null>;

/** Grava cartas + impressões em lote. Idempotente (upsert). */
export async function upsertCards(cards: YgoCard[], setDates: SetDateMap): Promise<{ cards: number; printings: number }> {
  const now = new Date().toISOString();
  const statements: { sql: string; args: (string | number | null)[] }[] = [];
  let printingCount = 0;

  for (const card of cards) {
    const image = card.card_images?.[0];
    const prices = card.card_prices?.[0];

    statements.push({
      sql: `INSERT INTO cards
        (id, name, name_pt, type, frame_type, race, attribute, level, atk, def, linkval, scale,
         archetype, "desc", tcg_date, banlist_tcg, image_url, image_url_small,
         price_cm_eur_cents, price_tcg_usd_cents, fetched_at)
        VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name, type = excluded.type, frame_type = excluded.frame_type,
          race = excluded.race, attribute = excluded.attribute, level = excluded.level,
          atk = excluded.atk, def = excluded.def, linkval = excluded.linkval, scale = excluded.scale,
          archetype = excluded.archetype, "desc" = excluded."desc",
          banlist_tcg = excluded.banlist_tcg, image_url = excluded.image_url,
          image_url_small = excluded.image_url_small,
          price_cm_eur_cents = excluded.price_cm_eur_cents,
          price_tcg_usd_cents = excluded.price_tcg_usd_cents,
          fetched_at = excluded.fetched_at`,
      args: [
        String(card.id),
        card.name,
        card.type ?? null,
        card.frameType ?? null,
        card.race ?? null,
        card.attribute ?? null,
        card.level ?? null,
        card.atk ?? null,
        card.def ?? null,
        card.linkval ?? null,
        card.scale ?? null,
        card.archetype ?? null,
        card.desc ?? null,
        card.banlist_info?.ban_tcg ?? null,
        image?.image_url ?? null,
        image?.image_url_small ?? null,
        toCents(prices?.cardmarket_price),
        toCents(prices?.tcgplayer_price),
        now,
      ],
    });

    for (const set of card.card_sets ?? []) {
      const parsed = parseSetCode(set.set_code);
      if (!parsed || !set.set_code) continue;
      const setCode = set.set_code.toUpperCase();
      statements.push({
        sql: `INSERT INTO printings
          (id, card_id, set_name, set_code, set_abbr, card_number, lang_code, rarity, rarity_code, release_date, price_usd_cents)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(set_code) DO UPDATE SET
            set_name = excluded.set_name, rarity = excluded.rarity,
            rarity_code = excluded.rarity_code, release_date = excluded.release_date,
            price_usd_cents = excluded.price_usd_cents`,
        args: [
          setCode,
          String(card.id),
          set.set_name ?? 'Set desconhecido',
          setCode,
          parsed.abbr,
          parsed.number,
          setCode.split('-')[1]?.slice(0, 2) ?? 'EN',
          set.set_rarity ?? null,
          set.set_rarity_code ?? null,
          set.set_name ? (setDates.get(set.set_name) ?? null) : null,
          toCents(set.set_price),
        ],
      });
      printingCount += 1;
    }
  }

  const chunkSize = 200;
  for (let index = 0; index < statements.length; index += chunkSize) {
    await db.batch(statements.slice(index, index + chunkSize), 'write');
  }

  return { cards: cards.length, printings: printingCount };
}

export async function fetchJson(url: string, attempt = 0): Promise<unknown> {
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': 'MillenniDex/0.1 (personal collection app)' },
      signal: AbortSignal.timeout(45000),
    });
    if (response.status === 429 || response.status >= 500) {
      throw new Error(`HTTP ${response.status}`);
    }
    if (!response.ok) {
      const body = await response.text();
      throw new Error(`HTTP ${response.status}: ${body.slice(0, 200)}`);
    }
    return response.json();
  } catch (error) {
    if (attempt < 4) {
      await new Promise((resolve) => setTimeout(resolve, 1200 * (attempt + 1)));
      return fetchJson(url, attempt + 1);
    }
    throw error;
  }
}
