// NEED ELECTRO ERP — Custom Selective Permanent Data Deletion Types

export type ModuleCategoryKey =
  | 'business_inventory'
  | 'sales_customers'
  | 'purchases_suppliers'
  | 'finance_accounts'
  | 'service_operations'
  | 'website_content'
  | 'system_data';

export type SafeAlternativeAction =
  | 'ARCHIVE'
  | 'DEACTIVATE'
  | 'SUSPEND'
  | 'VOID'
  | 'CANCEL'
  | 'REVERSE'
  | 'RETAIN_FOR_AUDIT';

export interface SelectiveDeletionModuleMeta {
  key: string;
  name: string;
  tableName: string;
  category: ModuleCategoryKey;
  categoryLabel: string;
  description: string;
  totalCount: number;
  isProtected: boolean;
  protectionReason?: string;
  alternativeAction?: SafeAlternativeAction;
  supportsSafeArchive?: boolean;
  supportsStatusFilter?: boolean;
}

export interface NormalizedSelectableRecord {
  id: string;
  moduleKey: string;
  name: string;
  reference: string;
  createdAt: string | null;
  status: string;
  identifyingInfo: string;
  amountValue?: number;
  isProtectedModule: boolean;
}

export type SelectionMap = Record<string, string[]>;

export interface RecordDependencyCheck {
  recordId: string;
  moduleKey: string;
  moduleName: string;
  recordName: string;
  reference: string;
  status: string;
  eligible: boolean;
  isProtectedRecord: boolean;
  reasons: string[];
  dependencyCount: number;
  alternativeAction?: SafeAlternativeAction;
  alternativeLabel?: string;
  canRunSafeArchive?: boolean;
  financialImpact?: number;
  inventoryUnitsImpact?: number;
}

export interface ModulePreviewSummary {
  moduleKey: string;
  moduleName: string;
  tableName: string;
  categoryLabel: string;
  totalInDatabase: number;
  selectedCount: number;
  eligibleCount: number;
  blockedCount: number;
  protectedCount: number;
  missingCount: number;
  unchangedCount: number;
  financialImpact: number;
  inventoryUnitsImpact: number;
  isProtectedModule: boolean;
}

export interface DeletionPreviewReport {
  batchId: string;
  approvalToken: string;
  scopeHash: string;
  expiresAt: string;
  generatedAt: string;
  totals: {
    selectedModulesCount: number;
    totalSelectedRecords: number;
    eligibleCount: number;
    blockedCount: number;
    protectedCount: number;
    missingCount: number;
    totalUnchangedInSelectedModules: number;
    totalFinancialImpact: number;
    totalInventoryUnitsImpact: number;
  };
  moduleSummaries: ModulePreviewSummary[];
  eligibleRecords: RecordDependencyCheck[];
  blockedRecords: RecordDependencyCheck[];
  missingRecordIds: Array<{ moduleKey: string; recordId: string }>;
  warnings: string[];
}

export interface VerifiedBackupResult {
  success: boolean;
  backupId?: string;
  batchId: string;
  filename?: string;
  storageProvider?: 'SUPABASE_STORAGE' | 'POSTGRES_VAULT';
  storagePath?: string | null;
  checksumSha256?: string;
  sizeBytes?: number;
  recordCount?: number;
  verified: boolean;
  verifiedAt?: string;
  error?: string;
}

export interface ExecutionRecordOutcome {
  moduleKey: string;
  moduleName: string;
  recordId: string;
  recordName: string;
  reference: string;
  status: 'DELETED' | 'BLOCKED' | 'FAILED';
  reason?: string;
}

export interface DeletionExecutionReport {
  batchId: string;
  status: 'COMPLETED' | 'PARTIAL' | 'FAILED' | 'BLOCKED';
  completeSuccess: boolean;
  executedAt: string;
  completedAt: string;
  superAdmin: {
    id: string;
    name: string;
    email: string;
  };
  backup: VerifiedBackupResult;
  counts: {
    totalSelected: number;
    eligibleAtExecution: number;
    deletedCount: number;
    blockedCount: number;
    failedCount: number;
  };
  perModule: Record<
    string,
    {
      moduleName: string;
      selected: number;
      deleted: number;
      blocked: number;
      failed: number;
    }
  >;
  deletedRecords: ExecutionRecordOutcome[];
  blockedRecords: ExecutionRecordOutcome[];
  failedRecords: ExecutionRecordOutcome[];
  failureReasons: string[];
  recoveryNotice: string;
}

export interface DeletionHistoryItem {
  id: string;
  batchId: string;
  superAdminId: string;
  superAdminName: string;
  superAdminEmail: string;
  selectedModules: string[];
  recordCounts: any;
  backupId: string | null;
  backupReference: string | null;
  backupChecksum: string | null;
  backupVerified: boolean;
  status: string;
  resultSummary: any;
  failureReasons: string[] | null;
  createdAt: string;
  executedAt: string | null;
  completedAt: string | null;
}
