/**
 * Conta de demonstração para desenvolvimento local.
 * NÃO usar em produção: roda sobre o banco configurado em TURSO_DATABASE_URL.
 *
 *   npm run demo
 *
 * Cria demo@millennidex.local / demo123456 com cartas clássicas no acervo.
 */
import { createHash, randomBytes } from 'node:crypto';
import { all, one, run } from '../src/lib/db';
import { hashPassword } from '../src/lib/password';
import { addItem } from '../src/lib/collection';
import { migrate } from './migrate-lib';

const EMAIL = 'demo@millennidex.local';
const PASSWORD = 'demo123456';

const NAMES = [
  'Blue-Eyes White Dragon',
  'Dark Magician',
  'Red-Eyes Black Dragon',
  'Exodia the Forbidden One',
  'Summoned Skull',
  'Time Wizard',
  'Pot of Greed',
  'Mirror Force',
  'Monster Reborn',
  'Dark Hole',
  'Cyber Dragon',
  'Elemental HERO Neos',
  'Stardust Dragon',
  'Black Luster Soldier',
  'Jinzo',
  'Change of Heart',
  'Sangan',
  'Kuriboh',
  'Buster Blader',
  'Dark Paladin',
];

await migrate();

const existing = await one<{ id: string }>('SELECT id FROM users WHERE email = ?', [EMAIL]);
let userId = existing?.id;

if (!userId) {
  userId = crypto.randomUUID();
  await run(
    'INSERT INTO users (id, email, password_hash, username, display_name, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [userId, EMAIL, hashPassword(PASSWORD), 'demo', 'Colecionador Demo', new Date().toISOString()],
  );
  console.log(`[demo] usuário criado: ${EMAIL} / ${PASSWORD}`);
} else {
  console.log(`[demo] usuário já existente: ${EMAIL}`);
}

if (process.argv.includes('--reset')) {
  await run('DELETE FROM scans WHERE user_id = ?', [userId]);
  await run('DELETE FROM collection_items WHERE user_id = ?', [userId]);
  console.log('[demo] acervo anterior removido (--reset)');
}

const owned = await one<{ total: number }>(
  'SELECT COUNT(*) AS total FROM collection_items WHERE user_id = ? AND deleted_at IS NULL',
  [userId],
);

if ((owned?.total ?? 0) === 0) {
  let added = 0;
  for (const name of NAMES) {
    const card = await one<{ id: string; name: string }>(
      'SELECT id, name FROM cards WHERE name = ? COLLATE NOCASE LIMIT 1',
      [name],
    );
    if (!card) continue;

    // Versão mais acessível: representa uma coleção real, não um acervo de luxo.
    const printing = await one<{ id: string }>(
      `SELECT id FROM printings
        WHERE card_id = ? AND price_usd_cents IS NOT NULL AND price_usd_cents > 0
        ORDER BY price_usd_cents ASC
        LIMIT 1`,
      [card.id],
    );
    if (!printing) continue;

    const priceRow = await one<{ price_usd_cents: number | null }>(
      'SELECT price_usd_cents FROM printings WHERE id = ?',
      [printing.id],
    );
    const cents = priceRow?.price_usd_cents ?? 0;
    const paid = cents > 0 ? Math.round(cents * 0.8) : 900;

    await addItem({
      userId,
      cardId: card.id,
      printingId: printing.id,
      condition: 'NM',
      edition: added % 4 === 0 ? '1st' : null,
      language: 'EN',
      purchasePriceCents: paid,
      verification: 'auto',
      passcodeRaw: card.id,
    });

    if (added % 7 === 0) {
      await addItem({
        userId,
        cardId: card.id,
        printingId: printing.id,
        condition: 'NM',
        language: 'EN',
        verification: 'auto',
      });
    }
    added += 1;
  }
  console.log(`[demo] ${added} cartas adicionadas ao acervo`);
}

const token = randomBytes(32).toString('hex');
const hash = createHash('sha256').update(token).digest('hex');
const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
await run('DELETE FROM sessions WHERE user_id = ?', [userId]);
await run('INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)', [
  hash,
  userId,
  expires,
  new Date().toISOString(),
]);

const summary = await all<{ name: string; qty: number }>(
  `SELECT c.name, SUM(ci.quantity) AS qty
     FROM collection_items ci JOIN cards c ON c.id = ci.card_id
    WHERE ci.user_id = ? AND ci.deleted_at IS NULL
    GROUP BY c.id ORDER BY qty DESC LIMIT 5`,
  [userId],
);

console.log('[demo] top do acervo:', summary.map((row) => `${row.name} (${row.qty})`).join(', '));
console.log(`[demo] cookie de sessão (7 dias): md_session=${token}`);
