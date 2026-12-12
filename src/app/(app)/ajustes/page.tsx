import { redirect } from 'next/navigation';
import { logoutAction } from '@/app/(auth)/actions';
import { SubmitButton } from '@/components/SubmitButton';
import { getCurrentUser } from '@/lib/auth';
import { catalogStats } from '@/lib/catalog';
import { countScans } from '@/lib/collection';
import { one } from '@/lib/db';
import { formatDate } from '@/lib/format';
import { getFx } from '@/lib/pricing';
import { updateProfileAction } from '../actions';

const field =
  'mt-1 w-full rounded-lg border border-line bg-panel px-3 py-2 text-[13px] text-white outline-none focus:border-gold/50';

export default async function AjustesPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const [scans, stats, lastSync, fx] = await Promise.all([
    countScans(user.id),
    catalogStats(),
    one<{ value: string }>("SELECT value FROM meta WHERE key = 'catalog_last_sync'"),
    getFx(),
  ]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Ajustes</h1>
        <p className="text-xs text-muted">Conta, catálogo e informações do app.</p>
      </div>

      <section className="panel rounded-xl p-4">
        <h2 className="text-sm font-semibold text-white">Perfil</h2>
        <form action={updateProfileAction} className="mt-3 space-y-3">
          <label className="block text-[11px] text-muted">
            Nome
            <input
              name="displayName"
              defaultValue={user.display_name ?? ''}
              maxLength={40}
              className={field}
              required
            />
          </label>
          <label className="block text-[11px] text-muted">
            Usuário público (opcional)
            <input
              name="username"
              defaultValue={user.username ?? ''}
              placeholder="seu_apelido"
              className={field}
            />
          </label>
          <label className="block text-[11px] text-muted">
            E-mail
            <input value={user.email} readOnly className={`${field} opacity-60`} />
          </label>
          <SubmitButton className="rounded-lg bg-gold/90 px-4 py-2 text-xs font-bold text-ink transition hover:brightness-110 disabled:opacity-60">
            Salvar perfil
          </SubmitButton>
        </form>
      </section>

      <section className="grid grid-cols-2 gap-3">
        <div className="panel rounded-xl px-4 py-3">
          <p className="text-[10px] uppercase tracking-wider text-muted">Scans registrados</p>
          <p className="text-xl font-bold text-white">{scans}</p>
        </div>
        <div className="panel rounded-xl px-4 py-3">
          <p className="text-[10px] uppercase tracking-wider text-muted">Cartas no catálogo</p>
          <p className="text-xl font-bold text-white">{stats.cards.toLocaleString('pt-BR')}</p>
        </div>
        <div className="panel rounded-xl px-4 py-3">
          <p className="text-[10px] uppercase tracking-wider text-muted">Impressões</p>
          <p className="text-xl font-bold text-white">{stats.printings.toLocaleString('pt-BR')}</p>
        </div>
        <div className="panel rounded-xl px-4 py-3">
          <p className="text-[10px] uppercase tracking-wider text-muted">Última sincronização</p>
          <p className="text-sm font-semibold text-white">
            {lastSync?.value ? formatDate(lastSync.value.slice(0, 10)) : 'nunca'}
          </p>
        </div>
      </section>

      <section className="panel rounded-xl p-4">
        <h2 className="text-sm font-semibold text-white">Cotação usada no acervo</h2>
        <div className="mt-2 grid grid-cols-2 gap-3 text-sm">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted">USD → BRL</p>
            <p className="font-semibold text-white">R$ {fx.usd.toFixed(4)}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted">EUR → BRL</p>
            <p className="font-semibold text-white">R$ {fx.eur.toFixed(4)}</p>
          </div>
        </div>
        <p className="mt-2 text-[10px] text-muted">
          Fonte: {fx.source === 'live' ? 'AwesomeAPI (ao vivo)' : fx.source === 'stored' ? 'cache do banco' : 'valor estimado'} ·{' '}
          {formatDate(fx.date)}
        </p>
      </section>

      <section className="panel rounded-xl p-4">
        <h2 className="text-sm font-semibold text-white">Sessão</h2>
        <form action={logoutAction} className="mt-3">
          <SubmitButton
            confirmMessage="Sair da conta neste aparelho?"
            className="rounded-lg border border-danger/30 px-4 py-2 text-xs font-semibold text-danger hover:bg-danger/10"
          >
            Sair da conta
          </SubmitButton>
        </form>
      </section>

      <section className="space-y-2 text-[11px] leading-relaxed text-muted">
        <p>
          <strong className="text-white/80">MillenniDex v0.1.0</strong> — projeto pessoal de colecionador.
          Dados e imagens de cartas via YGOPRODeck. Não afiliado à Konami.
        </p>
        <p>
          O acervo é registrado apenas por scan da carta física. A identificação por OCR pode ser
          corrigida manualmente antes da confirmação.
        </p>
      </section>
    </div>
  );
}
