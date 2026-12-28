import { NextResponse } from 'next/server';
import pkg from '../../../package.json';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(
    {
      appName: 'NEED ELECTRO',
      service: pkg.name || 'need-electro-erp',
      version: pkg.version || '1.0.0',
      commitSha: process.env.NEXT_PUBLIC_GIT_SHA || 'local',
      deployedAt: process.env.NEXT_PUBLIC_DEPLOYED_AT || new Date().toISOString(),
      environment: process.env.NEXT_PUBLIC_DEPLOY_ENV || process.env.NODE_ENV || 'production',
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    }
  );
}
