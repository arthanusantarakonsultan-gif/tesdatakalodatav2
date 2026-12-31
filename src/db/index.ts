import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.ts';

const { Pool } = pg;

export type AppDb = NodePgDatabase<typeof schema>;

let poolInstance: pg.Pool | null = null;
let dbInstance: AppDb | null = null;

function createPool(): pg.Pool {
  const host = process.env.SQL_HOST || '127.0.0.1';
  const user = process.env.SQL_USER;
  const password = process.env.SQL_PASSWORD;
  const database = process.env.SQL_DB_NAME;

  if (!user || !password || !database) {
    throw new Error('Konfigurasi Cloud SQL belum lengkap (SQL_USER / SQL_PASSWORD / SQL_DB_NAME).');
  }

  return new Pool({
    host,
    port: 5432,
    user,
    password,
    database,
    ssl: false,
    max: 15,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
}

export function isSqlConfigured(): boolean {
  return Boolean(process.env.SQL_USER && process.env.SQL_PASSWORD && process.env.SQL_DB_NAME);
}

export function getPool(): pg.Pool {
  if (!poolInstance) {
    poolInstance = createPool();
    poolInstance.on('error', (err) => {
      console.error('[cloudsql] pool idle client error:', err.message);
    });
  }
  return poolInstance;
}

export function getDb(): AppDb {
  if (!dbInstance) {
    dbInstance = drizzle(getPool(), { schema });
  }
  return dbInstance;
}

/**
 * Formats a safe user-facing error without leaking SQL internals, credentials, or stack traces.
 */
export function sanitizeDbError(error: unknown, fallback = 'Operasi database gagal diproses.'): Error {
  const err = error as { code?: string; cause?: { code?: string }; message?: string } | null;
  const pgCode = err?.code || err?.cause?.code || '';
  if (pgCode === '23505') return new Error('Data dengan ID atau nilai unik tersebut sudah ada.', { cause: error });
  if (pgCode === '23503') return new Error('Referensi data terkait tidak ditemukan.', { cause: error });
  if (pgCode === '22P02') return new Error('Format nilai input tidak valid.', { cause: error });
  if (pgCode === '57P01' || pgCode === 'ECONNREFUSED') {
    return new Error('Koneksi database sedang tidak tersedia. Silakan coba lagi.', { cause: error });
  }
  return new Error(fallback, { cause: error });
}
