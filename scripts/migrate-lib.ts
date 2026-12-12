import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { db } from '../src/lib/db';

function splitStatements(sql: string): string[] {
  return sql
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((statement) => statement.trim())
    .filter(Boolean);
}

export async function migrate(): Promise<number> {
  const sql = readFileSync(resolve(process.cwd(), 'src/db/schema.sql'), 'utf8');
  const statements = splitStatements(sql);

  for (const statement of statements) {
    await db.execute(statement);
  }

  try {
    await db.execute('PRAGMA journal_mode = WAL');
  } catch {
    // Turso remoto pode não permitir PRAGMA; o arquivo local permite.
  }

  return statements.length;
}
