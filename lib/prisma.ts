// NEED ELECTRO ERP — Dual-Runtime Prisma Client
// Cloudflare Workers: Prisma WASM + @prisma/adapter-pg + Hyperdrive (per-request scoped)
// Node.js / Vercel: Standard PrismaClient singleton (rollback-safe)

import { PrismaClient as NodePrismaClient } from '@prisma/client';
import { PrismaClient as WasmPrismaClient } from '@prisma/client/wasm';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { getCloudflareContext } from '@opennextjs/cloudflare';

type AnyPrismaClient = NodePrismaClient;

const globalForPrisma = globalThis as unknown as {
  prisma: AnyPrismaClient | undefined;
};

// WeakMap keyed by each Cloudflare Worker request's ExecutionContext
// Prevents cross-request TCP socket sharing while reusing one client per request
const requestClients = new WeakMap<object, AnyPrismaClient>();

function isCloudflareWorkersRuntime(): boolean {
  return (
    process.env.CLOUDFLARE_WORKERS === 'true' ||
    typeof (globalThis as any).WebSocketPair !== 'undefined'
  );
}

function createWorkersPrismaClient(hyperdriveConnectionString?: string): AnyPrismaClient {
  const connectionString = hyperdriveConnectionString || process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('Database connection string is not configured in Cloudflare Worker.');
  }

  const poolConfig: any = {
    connectionString,
    max: 1,
  };
  if (!hyperdriveConnectionString) {
    poolConfig.ssl = { rejectUnauthorized: false };
  }

  const pool = new Pool(poolConfig);
  const adapter = new PrismaPg(pool);

  return new WasmPrismaClient({
    adapter,
    log: ['error'],
  }) as unknown as AnyPrismaClient;
}

function getClientForCurrentContext(): AnyPrismaClient {
  if (isCloudflareWorkersRuntime()) {
    try {
      const { ctx, env } = getCloudflareContext();
      const hyperdriveUrl = (env as any)?.HYPERDRIVE?.connectionString as string | undefined;
      if (ctx) {
        let client = requestClients.get(ctx);
        if (!client) {
          client = createWorkersPrismaClient(hyperdriveUrl);
          requestClients.set(ctx, client);
        }
        return client;
      }
      return createWorkersPrismaClient(hyperdriveUrl);
    } catch {
      return createWorkersPrismaClient();
    }
  }

  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = new NodePrismaClient({
      log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
    });
  }
  return globalForPrisma.prisma;
}

export const prisma: AnyPrismaClient = new Proxy({} as AnyPrismaClient, {
  get(_target, prop, receiver) {
    const client = getClientForCurrentContext();
    const value = Reflect.get(client as object, prop, receiver);
    return typeof value === 'function' ? value.bind(client) : value;
  },
});

export default prisma;
