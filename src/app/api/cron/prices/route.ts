import { NextResponse } from 'next/server';
import { refreshPrices } from '@/lib/refresh';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Cron diário de preços.
 * Protegido por CRON_SECRET, aceito em três formas:
 *   - header `x-cron-secret` (manual/curl)
 *   - `?secret=` (manual)
 *   - `Authorization: Bearer <CRON_SECRET>` (enviado pela Vercel Cron)
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get('authorization');
  const bearer = authorization?.startsWith('Bearer ') ? authorization.slice(7) : null;
  const provided =
    request.headers.get('x-cron-secret') ?? bearer ?? new URL(request.url).searchParams.get('secret');

  if (secret && provided !== secret) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  if (!secret && process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: 'CRON_SECRET não configurado' }, { status: 500 });
  }

  try {
    const result = await refreshPrices();
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return NextResponse.json({ ok: false, error: (error as Error).message }, { status: 500 });
  }
}
