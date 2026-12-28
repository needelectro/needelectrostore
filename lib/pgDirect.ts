// NEED ELECTRO ERP — Ultra-Lightweight Direct PostgreSQL Helper for Cloudflare Workers Free
// Bypasses heavy Prisma WASM DMMF initialization (~8-15ms CPU) on hot API endpoints
// so requests complete in <1ms CPU under Cloudflare Workers Free 10ms CPU limit.
import { Client } from 'pg';
import { getCloudflareContext } from '@opennextjs/cloudflare';

function resolveConnectionConfig(): { connectionString: string; isHyperdrive: boolean } {
  let hyperdriveUrl: string | undefined;
  try {
    const { env } = getCloudflareContext();
    hyperdriveUrl = (env as any)?.HYPERDRIVE?.connectionString as string | undefined;
  } catch {
    // Running outside Cloudflare Workers (local Node.js / build)
  }

  if (hyperdriveUrl) {
    return { connectionString: hyperdriveUrl, isHyperdrive: true };
  }

  const fallback = process.env.DATABASE_URL;
  if (!fallback) {
    throw new Error('Database connection string is not configured.');
  }
  return { connectionString: fallback, isHyperdrive: false };
}

export async function withPgClient<T>(fn: (client: Client) => Promise<T>): Promise<T> {
  const { connectionString, isHyperdrive } = resolveConnectionConfig();
  const client = new Client({
    connectionString,
    ...(isHyperdrive ? {} : { ssl: { rejectUnauthorized: false } }),
  });

  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end().catch(() => {});
  }
}

export async function withPgTransaction<T>(fn: (client: Client) => Promise<T>): Promise<T> {
  return withPgClient(async (client) => {
    await client.query('BEGIN');
    try {
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    }
  });
}
