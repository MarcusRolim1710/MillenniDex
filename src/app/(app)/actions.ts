'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { getPrinting, resolveScan } from '@/lib/catalog';
import { addItem, isCondition, removeItem, updateItem } from '@/lib/collection';
import { one, run } from '@/lib/db';
import { cardValue, getFx } from '@/lib/pricing';

export type ScanCardPayload = {
  id: string;
  name: string;
  type: string | null;
  attribute: string | null;
  race: string | null;
  level: number | null;
  atk: number | null;
  def: number | null;
  desc: string | null;
  archetype: string | null;
  image: string | null;
  banlist: string | null;
};

export type ScanPrintingPayload = {
  id: string;
  setName: string;
  setCode: string;
  rarity: string | null;
  releaseDate: string | null;
};

export type ResolveScanResult = {
  ok: boolean;
  error?: string;
  card?: ScanCardPayload;
  printing?: ScanPrintingPayload | null;
  printings?: ScanPrintingPayload[];
  conflict?: boolean;
  owned?: number;
  price?: { valueCents: number; sources: { label: string; brlCents: number }[] };
};

function toPrintingPayload(row: {
  id: string;
  set_name: string;
  set_code: string;
  rarity: string | null;
  release_date: string | null;
}): ScanPrintingPayload {
  return {
    id: row.id,
    setName: row.set_name,
    setCode: row.set_code,
    rarity: row.rarity,
    releaseDate: row.release_date,
  };
}

/** Resolve o texto lido pelo OCR (ou digitado) em uma carta do catálogo. */
export async function resolveScanAction(input: {
  passcode?: string | null;
  setcode?: string | null;
}): Promise<ResolveScanResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: 'Sessão expirada. Entre novamente.' };

  const resolution = await resolveScan(input);
  if (!resolution.card) {
    return {
      ok: false,
      error: 'Carta não encontrada no catálogo. Confira o código ou use a correção manual.',
    };
  }

  const fx = await getFx();
  const price = cardValue(resolution.card, fx);

  let owned = 0;
  if (resolution.printing) {
    const row = await one<{ total: number }>(
      `SELECT COALESCE(SUM(quantity), 0) AS total
         FROM collection_items
        WHERE user_id = ? AND printing_id = ? AND deleted_at IS NULL`,
      [user.id, resolution.printing.id],
    );
    owned = row?.total ?? 0;
  }

  return {
    ok: true,
    card: {
      id: resolution.card.id,
      name: resolution.card.name,
      type: resolution.card.type,
      attribute: resolution.card.attribute,
      race: resolution.card.race,
      level: resolution.card.level,
      atk: resolution.card.atk,
      def: resolution.card.def,
      desc: resolution.card.desc,
      archetype: resolution.card.archetype,
      image: resolution.card.image_url,
      banlist: resolution.card.banlist_tcg,
    },
    printing: resolution.printing ? toPrintingPayload(resolution.printing) : null,
    printings: resolution.printings.map(toPrintingPayload),
    conflict: resolution.conflict,
    owned,
    price: { valueCents: price.brlCents, sources: price.sources },
  };
}

export type AddScanResult = {
  ok: boolean;
  error?: string;
  quantity?: number;
  incremented?: boolean;
  cardId?: string;
};

/** Confirma a posse da carta escaneada e grava na coleção. */
export async function addScanAction(input: {
  cardId: string;
  printingId: string;
  condition: string;
  edition?: string | null;
  language?: string | null;
  purchasePriceCents?: number | null;
  verification?: 'auto' | 'corrigida';
  passcodeRaw?: string | null;
  setcodeRaw?: string | null;
  confidence?: number | null;
}): Promise<AddScanResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: 'Sessão expirada. Entre novamente.' };

  const printing = await getPrinting(input.printingId);
  if (!printing || printing.card_id !== input.cardId) {
    return { ok: false, error: 'Versão da carta inválida. Escaneie novamente.' };
  }
  if (!isCondition(input.condition)) {
    return { ok: false, error: 'Condição inválida.' };
  }

  const result = await addItem({
    userId: user.id,
    cardId: input.cardId,
    printingId: input.printingId,
    condition: input.condition,
    edition: input.edition ?? null,
    language: input.language ?? printing.lang_code,
    purchasePriceCents: input.purchasePriceCents ?? null,
    verification: input.verification ?? 'auto',
    passcodeRaw: input.passcodeRaw ?? null,
    setcodeRaw: input.setcodeRaw ?? null,
    confidence: input.confidence ?? null,
  });

  revalidatePath('/inicio');
  revalidatePath('/colecao');
  revalidatePath(`/carta/${input.cardId}`);

  return {
    ok: true,
    quantity: result.quantity,
    incremented: result.incremented,
    cardId: input.cardId,
  };
}

export async function updateItemAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const itemId = String(formData.get('itemId') ?? '');
  if (!itemId) return;

  const quantity = Number(formData.get('quantity') ?? 1);
  const condition = String(formData.get('condition') ?? 'NM');
  const editionRaw = String(formData.get('edition') ?? '');
  const purchaseRaw = String(formData.get('purchasePrice') ?? '').replace(',', '.');
  const purchaseValue = Number(purchaseRaw);

  await updateItem(user.id, itemId, {
    quantity: Number.isFinite(quantity) ? quantity : 1,
    condition,
    edition: editionRaw || null,
    purchasePriceCents:
      Number.isFinite(purchaseValue) && purchaseValue > 0 ? Math.round(purchaseValue * 100) : null,
  });

  revalidatePath('/', 'layout');
}

export async function removeItemAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const itemId = String(formData.get('itemId') ?? '');
  if (!itemId) return;

  await removeItem(user.id, itemId);
  revalidatePath('/', 'layout');
}

export async function updateProfileAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const displayName = String(formData.get('displayName') ?? '').trim().slice(0, 40);
  const username = String(formData.get('username') ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 24);

  if (displayName.length < 2) return;

  await run('UPDATE users SET display_name = ?, username = ? WHERE id = ?', [
    displayName,
    username || null,
    user.id,
  ]);

  revalidatePath('/', 'layout');
}
