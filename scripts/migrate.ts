import { migrate } from './migrate-lib';

const count = await migrate();
console.log(`[migrate] ${count} comandos aplicados em ${process.env.TURSO_DATABASE_URL || 'file:local.db'}`);
