import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

const buildPoolConfig = (): PoolConfig => {
  const databaseUrl = process.env['DATABASE_URL']?.trim();
  if (databaseUrl) {
    let isLocal = false;
    try {
      const parsed = new URL(databaseUrl);
      isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    } catch {
      isLocal = false;
    }

    const disableSsl = isLocal || process.env['DB_SSL'] === 'false';
    const sslCa = process.env['DB_SSL_CA']?.replace(/\\n/g, '\n');
    const strictReject =
      Boolean(sslCa) || process.env['DB_SSL_REJECT_UNAUTHORIZED'] === 'true';

    return {
      connectionString: databaseUrl,
      ssl: disableSsl
        ? false
        : {
            rejectUnauthorized: strictReject,
            ...(sslCa ? { ca: sslCa } : {}),
          },
      max: process.env['VERCEL'] ? 5 : 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 15000,
    };
  }

  return {
    host: process.env['SQL_HOST'],
    user: process.env['SQL_USER'],
    password: process.env['SQL_PASSWORD'],
    database: process.env['SQL_DB_NAME'],
    max: 10,
    connectionTimeoutMillis: 15000,
  };
};

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(buildPoolConfig());

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
