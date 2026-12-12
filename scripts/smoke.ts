import { createHash } from 'node:crypto';
import { all, one, run } from '../src/lib/db';
import { hashPassword, verifyPassword } from '../src/lib/password';
import { catalogStats, resolveScan } from '../src/lib/catalog';
import { addItem, applyFilters, enrich, getCollection, removeItem, totals } from '../src/lib/collection';
import { getFx } from '../src/lib/pricing';
import { migrate } from './migrate-lib';
import { fetchJson, upsertCards, type YgoCard } from './seed-lib';

const results: { name: string; ok: boolean; detail: string }[] = [];

function check(name: string, ok: boolean, detail = ''): void {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${detail ? ` | ${detail}` : ''}`);
}

async function ensureSamples(): Promise<void> {
  const hasDarkMagician = await one<{ id: string }>('SELECT id FROM cards WHERE id = ?', ['46986414']);
  if (hasDarkMagician) return;
  const names = ['Blue-Eyes White Dragon', 'Dark Magician', 'Pot of Greed'];
  const url = `https://db.ygoprodeck.com/api/v7/cardinfo.php?name=${names.map(encodeURIComponent).join('|')}`;
  const json = (await fetchJson(url)) as { data: YgoCard[] };
  await upsertCards(json.data, new Map<string, string | null>());
  console.log(`[smoke] ${json.data.length} cartas de amostra importadas da API`);
}

await migrate();

const appliedStats = await catalogStats();
console.log(`[smoke] catálogo atual: ${appliedStats.cards} cartas / ${appliedStats.printings} impressões`);
check('schema aplicado', true, `${appliedStats.cards} cartas no catálogo`);

let resolution = await resolveScan({ setcode: 'LOB-EN005' });
if (!resolution.card) {
  await ensureSamples();
  resolution = await resolveScan({ setcode: 'LOB-EN005' });
}

check(
  'setcode LOB-EN005 resolve carta + impressão',
  Boolean(resolution.card && resolution.printing),
  resolution.card ? `${resolution.card.name} (${resolution.card.id})` : 'sem resultado',
);

if (!resolution.card || !resolution.printing) {
  console.error('Sem catálogo suficiente para continuar o smoke test.');
  process.exit(1);
}

const card = resolution.card;
const printing = resolution.printing;

const localized = await resolveScan({ setcode: 'LOB-PT005' });
check(
  'setcode localizado (LOB-PT005) normaliza para a mesma carta',
  localized.card?.id === card.id,
  `retornou ${localized.card?.id ?? 'nada'}`,
);

const byPasscode = await resolveScan({ passcode: card.id });
check('passcode resolve a mesma carta', byPasscode.card?.id === card.id, card.id);

const conflict = await resolveScan({ passcode: '89631139', setcode: 'LOB-EN005' });
if (card.id !== '89631139') {
  check('passcode divergente do setcode é sinalizado', conflict.conflict === true, `conflict=${conflict.conflict}`);
}

const userId = crypto.randomUUID();
const email = `smoke.${Date.now()}@millennidex.local`;
await run(
  'INSERT INTO users (id, email, password_hash, username, display_name, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  [userId, email, hashPassword('senha-de-teste'), 'smoke', 'Smoke Test', new Date().toISOString()],
);
check('usuário de teste criado', true, email);

const storedHash = hashPassword('segredo-de-teste');
check(
  'senha: hash scrypt valida certo e rejeita errado',
  verifyPassword('segredo-de-teste', storedHash) && !verifyPassword('senha-errada', storedHash),
);

const rawToken = `token-smoke-${Date.now()}`;
const tokenId = createHash('sha256').update(rawToken).digest('hex');
const expires = new Date(Date.now() + 60 * 60 * 1000).toISOString();
await run('INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)', [
  tokenId,
  userId,
  expires,
  new Date().toISOString(),
]);
const sessionRow = await one<{ id: string }>(
  `SELECT u.id FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.id = ? AND s.expires_at > ? LIMIT 1`,
  [tokenId, new Date().toISOString()],
);
check('sessão válida resolve o usuário', sessionRow?.id === userId, 'consulta igual à de getCurrentUser');

const expiredRow = await one<{ id: string }>(
  `SELECT u.id FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.id = ? AND s.expires_at > ? LIMIT 1`,
  [tokenId, new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString()],
);
check('sessão expirada é rejeitada', expiredRow === null);

const first = await addItem({
  userId,
  cardId: card.id,
  printingId: printing.id,
  condition: 'NM',
  language: 'EN',
  verification: 'auto',
  passcodeRaw: card.id,
  setcodeRaw: printing.set_code,
});
check('primeiro scan cria item quantidade 1', first.quantity === 1 && !first.incremented, `qty=${first.quantity}`);

const second = await addItem({
  userId,
  cardId: card.id,
  printingId: printing.id,
  condition: 'NM',
  language: 'EN',
  verification: 'corrigida',
  passcodeRaw: card.id,
  setcodeRaw: printing.set_code,
});
check('segundo scan incrementa a mesma linha', second.incremented && second.quantity === 2, `qty=${second.quantity}`);

const scanCount = await one<{ total: number }>('SELECT COUNT(*) AS total FROM scans WHERE user_id = ?', [userId]);
check('dois scans registrados na trilha', scanCount?.total === 2, `scans=${scanCount?.total}`);

const rows = await getCollection(userId);
const fx = await getFx();
const items = enrich(rows, fx);
const sum = totals(items);

check('coleção lista 1 impressão', items.length === 1, `itens=${items.length}`);
check('total de cópias = 2', sum.copies === 2, `copies=${sum.copies}`);
check('valor do acervo calculado', sum.valueCents >= 0, `valor=${sum.valueCents} centavos`);
check('cotação disponível', fx.usd > 0 && fx.eur > 0, `USD ${fx.usd} / EUR ${fx.eur} (${fx.source})`);

const filteredBySet = applyFilters(items, { set: card.id === '46986414' ? 'LOB' : items[0].set_abbr });
check('filtro por set funciona', filteredBySet.length === 1, `set=${items[0].set_abbr}`);

const filteredByText = applyFilters(items, { q: 'zzzz-inexistente' });
check('filtro por texto vazio retorna 0', filteredByText.length === 0, `itens=${filteredByText.length}`);

const sortedByPrice = applyFilters(items, { sort: 'price_desc' });
check('ordenação por preço executa', sortedByPrice.length === 1);

await removeItem(userId, first.itemId);
const afterRemove = await getCollection(userId);
check('remoção é soft delete', afterRemove.length === 0, `itens=${afterRemove.length}`);

const reAdded = await addItem({
  userId,
  cardId: card.id,
  printingId: printing.id,
  condition: 'NM',
  language: 'EN',
  verification: 'auto',
});
check('re-adicionar reativa a linha sem violar índice único', reAdded.quantity === 1, `qty=${reAdded.quantity}`);

// limpeza
await run('DELETE FROM scans WHERE user_id = ?', [userId]);
await run('DELETE FROM collection_items WHERE user_id = ?', [userId]);
await run('DELETE FROM sessions WHERE user_id = ?', [userId]);
await run('DELETE FROM users WHERE id = ?', [userId]);

const failed = results.filter((result) => !result.ok);
console.log(`\n[smoke] ${results.length - failed.length}/${results.length} verificações passaram`);
if (failed.length > 0) {
  console.error('[smoke] falhas:', failed.map((item) => item.name).join(', '));
  process.exit(1);
}
console.log('[smoke] OK');
