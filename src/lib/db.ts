import { createClient, type Client, type InArgs } from '@libsql/client';

const globalForDb = globalThis as unknown as { __millennidexDb?: Client };

/**
 * Conexão única com o banco.
 * - Desenvolvimento: `file:local.db` (padrão, sem configuração).
 * - Produção: TURSO_DATABASE_URL + TURSO_AUTH_TOKEN.
 */
export const db: Client =
  globalForDb.__millennidexDb ??
  createClient({
    url: process.env.TURSO_DATABASE_URL || 'file:local.db',
    authToken: process.env.TURSO_AUTH_TOKEN || undefined,
  });

if (!globalForDb.__millennidexDb) globalForDb.__millennidexDb = db;

export async function all<T>(sql: string, args: InArgs = []): Promise<T[]> {
  const result = await db.execute({ sql, args });
  return result.rows as unknown as T[];
}

export async function one<T>(sql: string, args: InArgs = []): Promise<T | null> {
  const rows = await all<T>(sql, args);
  return rows[0] ?? null;
}

export async function run(sql: string, args: InArgs = []) {
  return db.execute({ sql, args });
}

export function newId(): string {
  return crypto.randomUUID();
}
