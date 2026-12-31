// NEED ELECTRO ERP — Custom Selective Permanent Data Deletion Engine
// Server-side validation, dependency verification, scope immutability,
// verified pre-deletion backup, controlled batching, concurrency protection & audit logging.
import crypto from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { verifyPasswordAsync, type AuthenticatedUser } from '@/lib/auth';
import {
  CATEGORY_LABELS,
  SELECTIVE_DELETION_MODULES,
  getModuleDefinition,
  type ModuleDefinition,
} from './registry';
import { createAndVerifyPreDeletionBackup } from './backup';
import type {
  DeletionExecutionReport,
  DeletionPreviewReport,
  ExecutionRecordOutcome,
  ModulePreviewSummary,
  RecordDependencyCheck,
  SelectionMap,
  SelectiveDeletionModuleMeta,
  VerifiedBackupResult,
} from './types';

export const CONFIRMATION_PHRASE = 'PERMANENTLY DELETE SELECTED DATA';
export const PREVIEW_TTL_MS = 15 * 60 * 1000; // 15 minutes
export const EXECUTION_CHUNK_SIZE = 50;
const CONCURRENCY_ADVISORY_LOCK_KEY = 88421901;

/**
 * Normalize selection map: trim IDs, deduplicate, sort deterministically, omit empty modules.
 */
export function normalizeSelection(raw: SelectionMap | null | undefined): SelectionMap {
  const normalized: SelectionMap = {};
  if (!raw || typeof raw !== 'object') return normalized;

  const sortedKeys = Object.keys(raw).sort();
  for (const key of sortedKeys) {
    const arr = raw[key];
    if (!Array.isArray(arr)) continue;
    const uniqueSorted = Array.from(
      new Set(
        arr
          .map((id) => (typeof id === 'string' ? id.trim() : ''))
          .filter((id) => id.length > 0)
      )
    ).sort();
    if (uniqueSorted.length > 0) {
      normalized[key] = uniqueSorted;
    }
  }
  return normalized;
}

/**
 * Deterministic SHA-256 fingerprint of an exact selection scope.
 * Any modification to selected modules or record IDs changes this hash and invalidates prior approval.
 */
export function computeScopeHash(selection: SelectionMap): string {
  const normalized = normalizeSelection(selection);
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(normalized))
    .digest('hex');
}

export function generateBatchId(): string {
  const now = new Date();
  const ymd = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(now.getUTCDate()).padStart(2, '0')}`;
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `DEL-${ymd}-${rand}`;
}

export function generateApprovalToken(): string {
  return 'sdapr_' + crypto.randomBytes(24).toString('hex');
}

/**
 * Dynamically fetch all real supported modules with live record counts from PostgreSQL.
 */
export async function listModulesWithLiveCounts(): Promise<SelectiveDeletionModuleMeta[]> {
  const counts = await Promise.all(
    SELECTIVE_DELETION_MODULES.map(async (mod) => {
      try {
        return await mod.count();
      } catch (err) {
        console.warn(`Count failed for module ${mod.key}:`, err);
        return 0;
      }
    })
  );

  return SELECTIVE_DELETION_MODULES.map((mod, idx) => ({
    key: mod.key,
    name: mod.name,
    tableName: mod.tableName,
    category: mod.category,
    categoryLabel: CATEGORY_LABELS[mod.category],
    description: mod.description,
    totalCount: counts[idx],
    isProtected: mod.isProtected,
    protectionReason: mod.protectionReason,
    alternativeAction: mod.alternativeAction,
    supportsSafeArchive: Boolean(mod.supportsSafeArchive),
    supportsStatusFilter: Boolean(mod.supportsStatusFilter),
  }));
}

/**
 * Generate a detailed, server-persisted impact preview for the exact selected modules & record IDs.
 */
export async function generateDeletionPreview(
  rawSelection: SelectionMap,
  admin: AuthenticatedUser,
  meta: { ipAddress?: string | null; userAgent?: string | null }
): Promise<DeletionPreviewReport> {
  const selection = normalizeSelection(rawSelection);
  const selectedKeys = Object.keys(selection);

  if (selectedKeys.length === 0) {
    throw new Error('Select at least one record before generating a deletion preview.');
  }

  for (const key of selectedKeys) {
    if (!getModuleDefinition(key)) {
      throw new Error(`Unsupported or unknown module selected: "${key}".`);
    }
  }

  const moduleSummaries: ModulePreviewSummary[] = [];
  const eligibleRecords: RecordDependencyCheck[] = [];
  const blockedRecords: RecordDependencyCheck[] = [];
  const missingRecordIds: Array<{ moduleKey: string; recordId: string }> = [];
  const warnings: string[] = [];

  let totalSelectedRecords = 0;
  let totalUnchangedInSelectedModules = 0;
  let totalFinancialImpact = 0;
  let totalInventoryUnitsImpact = 0;

  for (const key of selectedKeys) {
    const mod = getModuleDefinition(key) as ModuleDefinition;
    const ids = selection[key];
    totalSelectedRecords += ids.length;

    const [totalInDatabase, evalResult] = await Promise.all([
      mod.count(),
      mod.evaluateDependencies(ids),
    ]);

    const modEligible = evalResult.checks.filter((c) => c.eligible);
    const modBlocked = evalResult.checks.filter((c) => !c.eligible);
    const modProtected = modBlocked.filter((c) => c.isProtectedRecord);
    const modFinancial = modEligible.reduce((s, r) => s + Number(r.financialImpact || 0), 0);
    const modInventory = modEligible.reduce((s, r) => s + Number(r.inventoryUnitsImpact || 0), 0);
    const unchangedCount = Math.max(0, totalInDatabase - modEligible.length);

    totalUnchangedInSelectedModules += unchangedCount;
    totalFinancialImpact += modFinancial;
    totalInventoryUnitsImpact += modInventory;

    eligibleRecords.push(...modEligible);
    blockedRecords.push(...modBlocked);
    for (const missingId of evalResult.missingIds) {
      missingRecordIds.push({ moduleKey: key, recordId: missingId });
    }

    moduleSummaries.push({
      moduleKey: mod.key,
      moduleName: mod.name,
      tableName: mod.tableName,
      categoryLabel: CATEGORY_LABELS[mod.category],
      totalInDatabase,
      selectedCount: ids.length,
      eligibleCount: modEligible.length,
      blockedCount: modBlocked.length,
      protectedCount: modProtected.length,
      missingCount: evalResult.missingIds.length,
      unchangedCount,
      financialImpact: modFinancial,
      inventoryUnitsImpact: modInventory,
      isProtectedModule: mod.isProtected,
    });

    if (mod.isProtected) {
      warnings.push(`${mod.name}: Protected business history — ${mod.protectionReason}`);
    }
  }

  if (blockedRecords.length > 0) {
    warnings.push(
      `${blockedRecords.length} selected record(s) are blocked by dependencies or compliance protection and will NOT be deleted.`
    );
  }
  if (missingRecordIds.length > 0) {
    warnings.push(
      `${missingRecordIds.length} selected record ID(s) no longer exist in the database.`
    );
  }
  if (totalInventoryUnitsImpact > 0) {
    warnings.push(
      `Eligible deletion scope removes ${totalInventoryUnitsImpact} stock unit(s) valued at ৳${totalFinancialImpact.toLocaleString()}.`
    );
  }

  const batchId = generateBatchId();
  const approvalToken = generateApprovalToken();
  const scopeHash = computeScopeHash(selection);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + PREVIEW_TTL_MS);

  const countsPayload = {
    selectedModulesCount: selectedKeys.length,
    totalSelectedRecords,
    eligibleCount: eligibleRecords.length,
    blockedCount: blockedRecords.length,
    protectedCount: blockedRecords.filter((r) => r.isProtectedRecord).length,
    missingCount: missingRecordIds.length,
    totalUnchangedInSelectedModules,
    totalFinancialImpact,
    totalInventoryUnitsImpact,
  };

  await prisma.selectiveDeletionBatch.create({
    data: {
      id: 'sdb-' + Date.now() + '-' + crypto.randomBytes(4).toString('hex'),
      batchId,
      approvalToken,
      scopeHash,
      superAdminId: admin.id,
      superAdminName: admin.name,
      superAdminEmail: admin.email,
      selectedModules: selectedKeys,
      selectedRecordIds: selection,
      recordCounts: countsPayload,
      status: 'PREVIEWED',
      ipAddress: meta.ipAddress || null,
      userAgent: meta.userAgent || null,
      expiresAt,
    },
  });

  return {
    batchId,
    approvalToken,
    scopeHash,
    expiresAt: expiresAt.toISOString(),
    generatedAt: now.toISOString(),
    totals: countsPayload,
    moduleSummaries,
    eligibleRecords,
    blockedRecords,
    missingRecordIds,
    warnings,
  };
}

export interface ExecuteDeletionInput {
  batchId: string;
  approvalToken: string;
  scopeHash: string;
  selection: SelectionMap;
  password: string;
  confirmationPhrase: string;
}

export interface ExecuteDeletionError extends Error {
  httpStatus?: number;
  code?: string;
}

function makeExecError(message: string, httpStatus: number, code: string): ExecuteDeletionError {
  const err = new Error(message) as ExecuteDeletionError;
  err.httpStatus = httpStatus;
  err.code = code;
  return err;
}

/**
 * Execute an approved selective permanent deletion batch with:
 * 1) Password reconfirmation + exact phrase check
 * 2) Immutable approval token + scopeHash check + expiry check
 * 3) Duplicate & concurrent execution prevention
 * 4) Fresh dependency recheck immediately before deletion
 * 5) Mandatory verified pre-deletion backup (fails closed if backup fails)
 * 6) Controlled batch deletion inside safe transactions (no truncate, no unsafe cascades)
 * 7) Protected immutable deletion audit history
 */
export async function executeDeletionBatch(
  input: ExecuteDeletionInput,
  admin: AuthenticatedUser,
  meta: { ipAddress?: string | null; userAgent?: string | null },
  overrides?: {
    backupFn?: typeof createAndVerifyPreDeletionBackup;
    deleteOneOverride?: (mod: ModuleDefinition, id: string) => Promise<void>;
  }
): Promise<DeletionExecutionReport> {
  // 1. Validate confirmation phrase verbatim
  if ((input.confirmationPhrase || '').trim() !== CONFIRMATION_PHRASE) {
    throw makeExecError(
      `Confirmation phrase must exactly match: "${CONFIRMATION_PHRASE}".`,
      400,
      'INVALID_CONFIRMATION_PHRASE'
    );
  }

  // 2. Validate current Super Admin password reconfirmation
  if (!input.password || typeof input.password !== 'string') {
    throw makeExecError('Current Super Admin password is required.', 400, 'PASSWORD_REQUIRED');
  }

  const dbAdmin = await prisma.user.findUnique({
    where: { id: admin.id },
    select: { id: true, role: true, status: true, active: true, passwordHash: true },
  });

  if (!dbAdmin || dbAdmin.role !== 'SUPER_ADMIN' || !dbAdmin.active || dbAdmin.status !== 'ACTIVE') {
    throw makeExecError('Super Admin authorization could not be verified.', 403, 'UNAUTHORIZED');
  }

  const passwordValid = await verifyPasswordAsync(input.password, dbAdmin.passwordHash);
  if (!passwordValid) {
    throw makeExecError('Incorrect Super Admin password. Deletion aborted.', 401, 'INVALID_PASSWORD');
  }

  // 3. Validate batch & approval token + scope immutability
  if (!input.batchId || !input.approvalToken) {
    throw makeExecError('Valid preview batch ID and approval token are required.', 400, 'MISSING_APPROVAL');
  }

  const batch = await prisma.selectiveDeletionBatch.findUnique({
    where: { batchId: input.batchId },
  });

  if (!batch || batch.approvalToken !== input.approvalToken) {
    throw makeExecError('Approval token is invalid or does not match this deletion batch.', 404, 'INVALID_APPROVAL');
  }

  if (batch.superAdminId !== admin.id) {
    throw makeExecError('This deletion preview was created by a different Super Admin.', 403, 'ADMIN_MISMATCH');
  }

  if (batch.status !== 'PREVIEWED') {
    throw makeExecError(
      `Duplicate or already-processed batch rejected (current status: ${batch.status}). Generate a fresh preview.`,
      409,
      'DUPLICATE_EXECUTION'
    );
  }

  if (batch.expiresAt.getTime() < Date.now()) {
    await prisma.selectiveDeletionBatch.update({
      where: { id: batch.id },
      data: {
        status: 'BLOCKED',
        failureReasons: ['Preview approval expired before execution.'],
        completedAt: new Date(),
      },
    });
    throw makeExecError('Deletion preview has expired. Please run a fresh preview.', 409, 'PREVIEW_EXPIRED');
  }

  const normalizedSelection = normalizeSelection(input.selection);
  const recomputedHash = computeScopeHash(normalizedSelection);
  if (recomputedHash !== batch.scopeHash || (input.scopeHash && input.scopeHash !== batch.scopeHash)) {
    throw makeExecError(
      'Selected records or scope changed after preview approval. Previous confirmation has been invalidated; please generate a new preview.',
      409,
      'SCOPE_MODIFIED'
    );
  }

  // 4. Prevent concurrent deletion conflicts using advisory lock + atomic status transition
  const activeOther = await prisma.selectiveDeletionBatch.findFirst({
    where: { status: 'EXECUTING', id: { not: batch.id } },
    select: { batchId: true },
  });
  if (activeOther) {
    throw makeExecError(
      `Another selective deletion batch (${activeOther.batchId}) is currently executing. Wait for it to finish.`,
      409,
      'CONCURRENT_EXECUTION'
    );
  }

  const lockRows = await prisma.$queryRaw<Array<{ locked: boolean }>>`
    SELECT pg_try_advisory_lock(${CONCURRENCY_ADVISORY_LOCK_KEY}) AS locked
  `;
  const lockAcquired = Boolean(lockRows?.[0]?.locked);
  if (!lockAcquired) {
    throw makeExecError(
      'Another selective deletion operation currently holds the execution lock. Please retry shortly.',
      409,
      'LOCK_BUSY'
    );
  }

  const executedAt = new Date();

  try {
    // Atomic claim: prevents race condition with duplicate simultaneous POST requests
    const claimed = await prisma.selectiveDeletionBatch.updateMany({
      where: {
        id: batch.id,
        status: 'PREVIEWED',
        approvalToken: input.approvalToken,
      },
      data: {
        status: 'EXECUTING',
        executedAt,
        ipAddress: meta.ipAddress || batch.ipAddress,
        userAgent: meta.userAgent || batch.userAgent,
      },
    });

    if (claimed.count === 0) {
      throw makeExecError('Duplicate deletion request blocked: batch already claimed.', 409, 'DUPLICATE_EXECUTION');
    }

    // 5. Re-validate EVERY selected module & record ID and recheck dependencies LIVE
    const selectedKeys = Object.keys(normalizedSelection);
    const eligibleByModule: Record<string, RecordDependencyCheck[]> = {};
    const blockedRecords: ExecutionRecordOutcome[] = [];
    const failedRecords: ExecutionRecordOutcome[] = [];
    const deletedRecords: ExecutionRecordOutcome[] = [];
    const failureReasons: string[] = [];
    const perModule: DeletionExecutionReport['perModule'] = {};

    let totalSelected = 0;
    let eligibleAtExecution = 0;

    for (const key of selectedKeys) {
      const mod = getModuleDefinition(key);
      const ids = normalizedSelection[key];
      totalSelected += ids.length;

      if (!mod) {
        failureReasons.push(`Unsupported module "${key}" skipped.`);
        for (const id of ids) {
          failedRecords.push({
            moduleKey: key,
            moduleName: key,
            recordId: id,
            recordName: id,
            reference: id,
            status: 'FAILED',
            reason: 'Unsupported module key',
          });
        }
        continue;
      }

      perModule[key] = {
        moduleName: mod.name,
        selected: ids.length,
        deleted: 0,
        blocked: 0,
        failed: 0,
      };

      const { checks, missingIds } = await mod.evaluateDependencies(ids);

      eligibleByModule[key] = [];
      for (const chk of checks) {
        if (chk.eligible && !mod.isProtected) {
          eligibleByModule[key].push(chk);
          eligibleAtExecution += 1;
        } else {
          perModule[key].blocked += 1;
          blockedRecords.push({
            moduleKey: mod.key,
            moduleName: mod.name,
            recordId: chk.recordId,
            recordName: chk.recordName,
            reference: chk.reference,
            status: 'BLOCKED',
            reason: chk.reasons.join('; ') || mod.protectionReason || 'Protected record',
          });
        }
      }

      for (const mid of missingIds) {
        perModule[key].failed += 1;
        const msg = `Record ${mid} in ${mod.name} no longer exists.`;
        failureReasons.push(msg);
        failedRecords.push({
          moduleKey: mod.key,
          moduleName: mod.name,
          recordId: mid,
          recordName: mid,
          reference: mid,
          status: 'FAILED',
          reason: 'Record not found at execution time',
        });
      }
    }

    // If zero records are eligible, do not proceed with deletion
    if (eligibleAtExecution === 0) {
      const completedAt = new Date();
      const reason = 'No eligible records remain after live dependency & protection recheck. Zero records were deleted.';
      failureReasons.push(reason);

      const report: DeletionExecutionReport = {
        batchId: batch.batchId,
        status: 'BLOCKED',
        completeSuccess: false,
        executedAt: executedAt.toISOString(),
        completedAt: completedAt.toISOString(),
        superAdmin: { id: admin.id, name: admin.name, email: admin.email },
        backup: {
          success: false,
          batchId: batch.batchId,
          verified: false,
          error: 'Skipped because zero records were eligible for deletion.',
        },
        counts: {
          totalSelected,
          eligibleAtExecution: 0,
          deletedCount: 0,
          blockedCount: blockedRecords.length,
          failedCount: failedRecords.length,
        },
        perModule,
        deletedRecords: [],
        blockedRecords,
        failedRecords,
        failureReasons,
        recoveryNotice: 'No active records were modified or deleted.',
      };

      await prisma.selectiveDeletionBatch.update({
        where: { id: batch.id },
        data: {
          status: 'BLOCKED',
          recordCounts: report.counts,
          resultSummary: report as any,
          failureReasons,
          completedAt,
        },
      });

      return report;
    }

    // 6. Mandatory Verified Pre-Deletion Backup BEFORE touching any active records
    const recordsByModuleForBackup: Record<string, Array<{ id: string; raw: any }>> = {};
    for (const key of Object.keys(eligibleByModule)) {
      const mod = getModuleDefinition(key)!;
      const eligibleIds = eligibleByModule[key].map((c) => c.recordId);
      if (eligibleIds.length > 0) {
        recordsByModuleForBackup[key] = await mod.fetchRawByIds(eligibleIds);
      }
    }

    const backupFn = overrides?.backupFn || createAndVerifyPreDeletionBackup;
    const backupResult: VerifiedBackupResult = await backupFn({
      batchId: batch.batchId,
      superAdmin: { id: admin.id, name: admin.name, email: admin.email },
      recordsByModule: recordsByModuleForBackup,
    });

    if (!backupResult.success || !backupResult.verified) {
      const completedAt = new Date();
      const backupErr = `Pre-deletion backup creation/verification failed: ${backupResult.error || 'Unknown backup error'}. Permanent deletion was blocked and ZERO records were deleted.`;
      failureReasons.push(backupErr);

      const blockedReport: DeletionExecutionReport = {
        batchId: batch.batchId,
        status: 'BLOCKED',
        completeSuccess: false,
        executedAt: executedAt.toISOString(),
        completedAt: completedAt.toISOString(),
        superAdmin: { id: admin.id, name: admin.name, email: admin.email },
        backup: backupResult,
        counts: {
          totalSelected,
          eligibleAtExecution,
          deletedCount: 0,
          blockedCount: blockedRecords.length,
          failedCount: failedRecords.length,
        },
        perModule,
        deletedRecords: [],
        blockedRecords,
        failedRecords,
        failureReasons,
        recoveryNotice: 'Deletion was aborted before modifying any active database records because backup verification failed.',
      };

      await prisma.selectiveDeletionBatch.update({
        where: { id: batch.id },
        data: {
          status: 'BLOCKED',
          backupId: backupResult.backupId || null,
          backupReference: backupResult.filename || null,
          backupChecksum: backupResult.checksumSha256 || null,
          backupVerified: false,
          recordCounts: blockedReport.counts,
          resultSummary: blockedReport as any,
          failureReasons,
          completedAt,
        },
      });

      return blockedReport;
    }

    // 7. Controlled Chunked Execution — ONLY approved eligible record IDs, zero TRUNCATE, zero unsafe cascades
    for (const key of Object.keys(eligibleByModule)) {
      const mod = getModuleDefinition(key)!;
      const items = eligibleByModule[key];

      for (let i = 0; i < items.length; i += EXECUTION_CHUNK_SIZE) {
        const chunk = items.slice(i, i + EXECUTION_CHUNK_SIZE);

        for (const item of chunk) {
          try {
            if (overrides?.deleteOneOverride) {
              await overrides.deleteOneOverride(mod, item.recordId);
            } else {
              await prisma.$transaction(async (tx) => {
                await mod.deleteOne(tx, item.recordId);
              });
            }

            perModule[key].deleted += 1;
            deletedRecords.push({
              moduleKey: mod.key,
              moduleName: mod.name,
              recordId: item.recordId,
              recordName: item.recordName,
              reference: item.reference,
              status: 'DELETED',
            });
          } catch (delErr: any) {
            perModule[key].failed += 1;
            const cleanReason =
              delErr?.code === 'P2003'
                ? 'Blocked by live database foreign-key constraint'
                : delErr?.code === 'P2025'
                  ? 'Record was already removed'
                  : delErr?.message || 'Unexpected deletion failure';
            failureReasons.push(`${mod.name} (${item.reference || item.recordId}): ${cleanReason}`);
            failedRecords.push({
              moduleKey: mod.key,
              moduleName: mod.name,
              recordId: item.recordId,
              recordName: item.recordName,
              reference: item.reference,
              status: 'FAILED',
              reason: cleanReason,
            });
          }
        }
      }
    }

    // 8. Honest final status determination — NEVER report COMPLETED if any record failed
    const completedAt = new Date();
    let finalStatus: DeletionExecutionReport['status'];
    let completeSuccess = false;

    if (deletedRecords.length > 0 && failedRecords.length === 0 && blockedRecords.length === 0) {
      finalStatus = 'COMPLETED';
      completeSuccess = true;
    } else if (deletedRecords.length > 0) {
      finalStatus = 'PARTIAL';
      completeSuccess = false;
    } else {
      finalStatus = 'FAILED';
      completeSuccess = false;
    }

    const report: DeletionExecutionReport = {
      batchId: batch.batchId,
      status: finalStatus,
      completeSuccess,
      executedAt: executedAt.toISOString(),
      completedAt: completedAt.toISOString(),
      superAdmin: { id: admin.id, name: admin.name, email: admin.email },
      backup: backupResult,
      counts: {
        totalSelected,
        eligibleAtExecution,
        deletedCount: deletedRecords.length,
        blockedCount: blockedRecords.length,
        failedCount: failedRecords.length,
      },
      perModule,
      deletedRecords,
      blockedRecords,
      failedRecords,
      failureReasons,
      recoveryNotice: `Deleted records have been permanently removed from active application tables. A verified pre-deletion backup (${backupResult.filename}, SHA-256: ${backupResult.checksumSha256?.slice(0, 16)}…) is stored independently in ${backupResult.storageProvider} and remains recoverable subject to organization retention and access policies.`,
    };

    // 9. Persist immutable Deletion Audit History + Standard Audit Log
    await prisma.selectiveDeletionBatch.update({
      where: { id: batch.id },
      data: {
        status: finalStatus,
        backupId: backupResult.backupId || null,
        backupReference: backupResult.filename || null,
        backupChecksum: backupResult.checksumSha256 || null,
        backupVerified: true,
        recordCounts: report.counts,
        resultSummary: report as any,
        failureReasons: failureReasons.length > 0 ? failureReasons : [],
        completedAt,
      },
    });

    await prisma.auditLog.create({
      data: {
        id: 'audit-sdel-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex'),
        userId: admin.id,
        userName: admin.name,
        action: 'SELECTIVE_PERMANENT_DELETION',
        module: 'PLATFORM_DATA_MANAGEMENT',
        recordId: batch.batchId,
        details: `Super Admin ${admin.name} executed Selective Deletion Batch ${batch.batchId} (${finalStatus}): Deleted ${deletedRecords.length}, Blocked ${blockedRecords.length}, Failed ${failedRecords.length}. Modules: ${selectedKeys.join(', ')}. Verified Backup: ${backupResult.filename}`,
        ipAddress: meta.ipAddress || null,
      },
    });

    return report;
  } finally {
    await prisma.$queryRaw`SELECT pg_advisory_unlock(${CONCURRENCY_ADVISORY_LOCK_KEY})`.catch(() => {});
  }
}
