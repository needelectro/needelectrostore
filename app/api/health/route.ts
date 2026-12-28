// NEED ELECTRO ERP — Lightweight On-Demand Health Check API
// Pure on-demand check with zero background keep-alive timers, zero SMS alerts, and <1ms CPU.
import { NextResponse } from 'next/server';
import { withPgClient } from '@/lib/pgDirect';

export const dynamic = 'force-dynamic';

export async function GET() {
  const start = Date.now();
  const timestamp = new Date().toISOString();

  try {
    await withPgClient(async (client) => {
      await client.query('SELECT 1 AS ping');
    });

    return NextResponse.json(
      {
        status: 'ok',
        database: 'reachable',
        timestamp,
        latencyMs: Date.now() - start,
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate',
          'X-Robots-Tag': 'noindex, nofollow',
        },
      }
    );
  } catch {
    return NextResponse.json(
      {
        status: 'degraded',
        database: 'unreachable',
        timestamp,
        latencyMs: Date.now() - start,
      },
      {
        status: 503,
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate',
          'X-Robots-Tag': 'noindex, nofollow',
        },
      }
    );
  }
}

export async function HEAD() {
  const start = Date.now();
  try {
    await withPgClient(async (client) => {
      await client.query('SELECT 1 AS ping');
    });
    return new NextResponse(null, {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, no-cache',
        'X-Database-Status': 'reachable',
        'X-Response-Time-Ms': String(Date.now() - start),
      },
    });
  } catch {
    return new NextResponse(null, {
      status: 503,
      headers: {
        'Cache-Control': 'no-store, no-cache',
        'X-Database-Status': 'unreachable',
        'X-Response-Time-Ms': String(Date.now() - start),
      },
    });
  }
}
