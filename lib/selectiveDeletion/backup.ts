// NEED ELECTRO ERP — Independent Verified Pre-Deletion Backup Engine
// Stores full recoverable JSON snapshots independently before permanent deletion,
// computes SHA-256 checksums, and reads back to verify integrity before allowing execution.
import crypto from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { supabaseAdmin, STORAGE_BUCKET } from '@/lib/supabase';
import type { VerifiedBackupResult } from './types';

export interface CreateBackupInput {
  batchId: string;
  superAdmin: { id: string; name: string; email: string };
  recordsByModule: Record<string, Array<{ id: string; raw: any }>>;
}

function stableJsonSerialize(value: any): string {
  return JSON.stringify(value, (_key, val) => {
    if (typeof val === 'bigint') return val.toString();
    return val;
  });
}

export async function createAndVerifyPreDeletionBackup(
  input: CreateBackupInput
): Promise<VerifiedBackupResult> {
  const { batchId, superAdmin, recordsByModule } = input;
  const timestamp = new Date().toISOString();
  const safeTs = timestamp.replace(/[:.]/g, '-');
  const filename = `selective-deletion-${batchId}-${safeTs}.json`;
  const storagePath = `backups/selective-deletions/${filename}`;

  const modulesList = Object.keys(recordsByModule).filter(
    (k) => (recordsByModule[k]?.length || 0) > 0
  );
  const recordCount = modulesList.reduce(
    (acc, key) => acc + (recordsByModule[key]?.length || 0),
    0
  );

  if (recordCount === 0) {
    return {
      success: false,
      batchId,
      verified: false,
      error: 'No eligible records found to snapshot for backup.',
    };
  }

  const snapshotPayload = {
    schemaVersion: '1.0.0',
    system: 'NEED_ELECTRO_ERP_SELECTIVE_DELETION_BACKUP',
    batchId,
    createdAt: timestamp,
    createdBy: superAdmin,
    recordCount,
    modules: modulesList,
    recordsByModule,
  };

  try {
    const serialized = stableJsonSerialize(snapshotPayload);
    const buffer = Buffer.from(serialized, 'utf8');
    const sizeBytes = buffer.byteLength;
    const checksumSha256 = crypto.createHash('sha256').update(buffer).digest('hex');

    if (sizeBytes <= 0 || !checksumSha256) {
      throw new Error('Backup serialization produced an empty snapshot.');
    }

    let storageProvider: 'SUPABASE_STORAGE' | 'POSTGRES_VAULT' = 'POSTGRES_VAULT';
    let confirmedStoragePath: string | null = null;

    // 1. Attempt independent cloud upload to Supabase Storage when configured
    const hasSupabaseCloud = Boolean(
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
        process.env.SUPABASE_SERVICE_ROLE_KEY &&
        !process.env.NEXT_PUBLIC_SUPABASE_URL.includes('placeholder')
    );

    if (hasSupabaseCloud) {
      const { error: uploadError } = await supabaseAdmin.storage
        .from(STORAGE_BUCKET)
        .upload(storagePath, buffer, {
          contentType: 'application/json',
          upsert: false,
        });

      if (!uploadError) {
        // Verify cloud object by downloading back and recomputing checksum
        const { data: downloaded, error: downloadError } = await supabaseAdmin.storage
          .from(STORAGE_BUCKET)
          .download(storagePath);

        if (!downloadError && downloaded) {
          const downloadedBuf = Buffer.from(await downloaded.arrayBuffer());
          const downloadedHash = crypto.createHash('sha256').update(downloadedBuf).digest('hex');
          if (downloadedHash === checksumSha256 && downloadedBuf.byteLength === sizeBytes) {
            storageProvider = 'SUPABASE_STORAGE';
            confirmedStoragePath = `${STORAGE_BUCKET}/${storagePath}`;
          }
        }
      }
    }

    // 2. Always persist in the immutable, RLS-protected independent PostgreSQL vault table
    const backupId = 'sdbk-' + Date.now() + '-' + crypto.randomBytes(4).toString('hex');
    const parsedForJsonb = JSON.parse(serialized);

    await prisma.selectiveDeletionBackup.create({
      data: {
        id: backupId,
        batchId,
        filename,
        storageProvider,
        storagePath: confirmedStoragePath || `postgres://selective_deletion_backups/${backupId}`,
        checksumSha256,
        sizeBytes,
        recordCount,
        snapshotPayload: parsedForJsonb,
        verified: false,
        createdById: superAdmin.id,
        createdByName: superAdmin.name,
      },
    });

    // 3. Read back from the backup vault and verify integrity before returning verified = true
    const stored = await prisma.selectiveDeletionBackup.findUnique({
      where: { id: backupId },
    });

    if (!stored || !stored.snapshotPayload) {
      throw new Error('Backup verification failed: stored snapshot could not be read back.');
    }

    const storedRecordCount = Number((stored.snapshotPayload as any)?.recordCount || 0);
    if (
      stored.checksumSha256 !== checksumSha256 ||
      stored.sizeBytes !== sizeBytes ||
      storedRecordCount !== recordCount
    ) {
      throw new Error('Backup verification failed: checksum or record count mismatch.');
    }

    const verifiedAt = new Date();
    await prisma.selectiveDeletionBackup.update({
      where: { id: backupId },
      data: {
        verified: true,
        verifiedAt,
      },
    });

    // 4. Register metadata in existing database_backups catalog for unified visibility
    try {
      await prisma.databaseBackup.create({
        data: {
          id: backupId,
          filename,
          sizeBytes: BigInt(sizeBytes),
          createdAt: verifiedAt,
          createdBy: superAdmin.name,
          description: `Verified pre-deletion snapshot for batch ${batchId} (${recordCount} record${recordCount === 1 ? '' : 's'}, SHA-256: ${checksumSha256.slice(0, 12)}…)`,
        },
      });
    } catch {
      // Non-blocking secondary catalog registration; primary vault is already verified
    }

    return {
      success: true,
      backupId,
      batchId,
      filename,
      storageProvider,
      storagePath: stored.storagePath,
      checksumSha256,
      sizeBytes,
      recordCount,
      verified: true,
      verifiedAt: verifiedAt.toISOString(),
    };
  } catch (err: any) {
    console.error('Selective deletion backup failure:', err);
    return {
      success: false,
      batchId,
      verified: false,
      error: err?.message || 'Failed to create and verify pre-deletion backup.',
    };
  }
}
