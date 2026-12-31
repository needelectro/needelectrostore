import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  Database,
  Search,
  RefreshCw,
  Trash2,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Lock,
  Archive,
  Download,
  History,
  Layers,
  ChevronLeft,
  ChevronRight,
  X,
  CheckSquare,
  Square,
  FileWarning,
  ArrowRight,
  ArrowLeft,
  Info,
  Loader2,
} from 'lucide-react';
import { useERP } from '../../services/erpStore';
import { api } from '../../services/api';
import type {
  SelectiveDeletionModuleMeta,
  NormalizedSelectableRecord,
  SelectionMap,
  DeletionPreviewReport,
  DeletionExecutionReport,
  DeletionHistoryItem,
  ModuleCategoryKey,
} from '../../../lib/selectiveDeletion/types';

const CONFIRMATION_PHRASE = 'PERMANENTLY DELETE SELECTED DATA';

const CATEGORY_ORDER: { key: ModuleCategoryKey; label: string }[] = [
  { key: 'business_inventory', label: 'Business & Inventory' },
  { key: 'sales_customers', label: 'Sales & Customers' },
  { key: 'purchases_suppliers', label: 'Purchases & Suppliers' },
  { key: 'finance_accounts', label: 'Finance & Accounts' },
  { key: 'service_operations', label: 'Service & Operations' },
  { key: 'website_content', label: 'Website & Content' },
  { key: 'system_data', label: 'System Data' },
];

type WorkflowStep = 'select' | 'preview' | 'confirm' | 'report';
type CenterView = 'workflow' | 'history';

export const SelectiveDeletionCenter: React.FC = () => {
  const { currentUser, addToast, refreshFromDatabase } = useERP();
  const isSuperAdmin = currentUser?.role === 'SUPER_ADMIN';

  const [view, setView] = useState<CenterView>('workflow');
  const [step, setStep] = useState<WorkflowStep>('select');

  // Module registry state
  const [modules, setModules] = useState<SelectiveDeletionModuleMeta[]>([]);
  const [loadingModules, setLoadingModules] = useState(false);
  const [moduleSearch, setModuleSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState<'all' | 'eligible' | 'protected'>('all');
  const [selectingModuleKey, setSelectingModuleKey] = useState<string | null>(null);
  const [selectingAllEligible, setSelectingAllEligible] = useState(false);

  // Selection map: exact moduleKey -> recordIds[]
  const [selection, setSelection] = useState<SelectionMap>({});

  // Individual record viewer state
  const [activeModuleKey, setActiveModuleKey] = useState<string | null>(null);
  const [records, setRecords] = useState<NormalizedSelectableRecord[]>([]);
  const [recordsTotal, setRecordsTotal] = useState(0);
  const [recordsPage, setRecordsPage] = useState(1);
  const [recordsPageSize, setRecordsPageSize] = useState(25);
  const [recordsSearch, setRecordsSearch] = useState('');
  const [recordsStatusFilter, setRecordsStatusFilter] = useState('ALL');
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [selectingFiltered, setSelectingFiltered] = useState(false);

  // Preview state
  const [previewReport, setPreviewReport] = useState<DeletionPreviewReport | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [archivingRecordId, setArchivingRecordId] = useState<string | null>(null);

  // Confirmation modal/step state
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [confirmationPhrase, setConfirmationPhrase] = useState('');
  const [finalAckChecked, setFinalAckChecked] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [executionError, setExecutionError] = useState<string | null>(null);
  const [executionProgressText, setExecutionProgressText] = useState('');

  // Final execution report state
  const [executionReport, setExecutionReport] = useState<DeletionExecutionReport | null>(null);

  // Deletion audit history state
  const [history, setHistory] = useState<DeletionHistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);

  const loadModules = useCallback(async () => {
    if (!isSuperAdmin) return;
    setLoadingModules(true);
    try {
      const res = await api.selectiveDeletion.getModules();
      if (res.success && Array.isArray(res.data)) {
        setModules(res.data);
      }
    } catch (err: any) {
      addToast('error', 'Load Failed', err?.message || 'Could not fetch ERP data modules.');
    } finally {
      setLoadingModules(false);
    }
  }, [isSuperAdmin, addToast]);

  const loadHistory = useCallback(async () => {
    if (!isSuperAdmin) return;
    setLoadingHistory(true);
    try {
      const res = await api.selectiveDeletion.getHistory(false);
      if (res.success && Array.isArray(res.data)) {
        setHistory(res.data);
      }
    } catch (err: any) {
      addToast('error', 'History Load Failed', err?.message || 'Could not load deletion history.');
    } finally {
      setLoadingHistory(false);
    }
  }, [isSuperAdmin, addToast]);

  useEffect(() => {
    loadModules();
  }, [loadModules]);

  useEffect(() => {
    if (view === 'history') {
      loadHistory();
    }
  }, [view, loadHistory]);

  const loadModuleRecords = useCallback(
    async (modKey: string, page = 1, pageSize = recordsPageSize, search = recordsSearch, status = recordsStatusFilter) => {
      setLoadingRecords(true);
      try {
        const res = await api.selectiveDeletion.getRecords({
          module: modKey,
          page,
          pageSize,
          search,
          status,
        });
        if (res.success) {
          setRecords(res.data || []);
          setRecordsTotal(res.total || 0);
          setRecordsPage(res.page || page);
        }
      } catch (err: any) {
        addToast('error', 'Records Load Failed', err?.message || 'Could not fetch module records.');
      } finally {
        setLoadingRecords(false);
      }
    },
    [recordsPageSize, recordsSearch, recordsStatusFilter, addToast]
  );

  useEffect(() => {
    if (activeModuleKey) {
      const t = setTimeout(() => {
        loadModuleRecords(activeModuleKey, 1, recordsPageSize, recordsSearch, recordsStatusFilter);
      }, 220);
      return () => clearTimeout(t);
    }
  }, [activeModuleKey, recordsSearch, recordsStatusFilter, recordsPageSize, loadModuleRecords]);

  // Helper that mutates selection and ALWAYS invalidates any prior preview/confirmation
  const updateSelectionSafe = useCallback((updater: (prev: SelectionMap) => SelectionMap) => {
    setSelection((prev) => {
      const next = updater(prev);
      // Clean empty keys
      const cleaned: SelectionMap = {};
      for (const [k, ids] of Object.entries(next)) {
        const uniq = Array.from(new Set(ids.filter(Boolean)));
        if (uniq.length > 0) cleaned[k] = uniq;
      }
      return cleaned;
    });
    // Section 9: Any modification invalidates previous preview & approval
    setPreviewReport(null);
    setPreviewError(null);
    setPassword('');
    setConfirmationPhrase('');
    setFinalAckChecked(false);
    setExecutionError(null);
  }, []);

  const moduleMap = useMemo(() => new Map(modules.map((m) => [m.key, m])), [modules]);

  const activeModuleMeta = activeModuleKey ? moduleMap.get(activeModuleKey) || null : null;

  const totalSelectedCount = useMemo(
    () => Object.values(selection).reduce((sum, arr) => sum + arr.length, 0),
    [selection]
  );

  const selectedModulesList = useMemo(
    () =>
      Object.entries(selection)
        .filter(([, ids]) => ids.length > 0)
        .map(([key, ids]) => ({
          key,
          ids,
          meta: moduleMap.get(key),
        })),
    [selection, moduleMap]
  );

  const selectedProtectedCount = useMemo(
    () =>
      selectedModulesList.reduce(
        (sum, item) => sum + (item.meta?.isProtected ? item.ids.length : 0),
        0
      ),
    [selectedModulesList]
  );

  // Module-level Select All Records (explicit action)
  const handleSelectAllInModule = async (mod: SelectiveDeletionModuleMeta) => {
    if (mod.isProtected) {
      addToast('warning', 'Protected Module', mod.protectionReason || `${mod.name} is protected business history.`);
      return;
    }
    if (mod.totalCount === 0) {
      addToast('info', 'Empty Module', `${mod.name} currently has 0 records.`);
      return;
    }
    setSelectingModuleKey(mod.key);
    try {
      const res = await api.selectiveDeletion.getRecords({
        module: mod.key,
        page: 1,
        pageSize: 1,
        allIds: true,
      });
      const ids = res.allIds || [];
      updateSelectionSafe((prev) => ({
        ...prev,
        [mod.key]: ids,
      }));
      addToast('info', 'Added to Deletion Batch', `Selected ${ids.length} record(s) from ${mod.name}. Nothing has been deleted.`);
    } catch (err: any) {
      addToast('error', 'Selection Error', err?.message || `Failed to fetch IDs for ${mod.name}.`);
    } finally {
      setSelectingModuleKey(null);
    }
  };

  const handleToggleModuleCheckbox = async (mod: SelectiveDeletionModuleMeta) => {
    const existing = selection[mod.key] || [];
    if (existing.length > 0) {
      updateSelectionSafe((prev) => {
        const next = { ...prev };
        delete next[mod.key];
        return next;
      });
      return;
    }
    await handleSelectAllInModule(mod);
  };

  const handleSelectAllEligibleModules = async () => {
    const eligibleMods = modules.filter((m) => !m.isProtected && m.totalCount > 0);
    if (eligibleMods.length === 0) {
      addToast('info', 'No Eligible Records', 'No eligible modules currently contain records.');
      return;
    }
    setSelectingAllEligible(true);
    try {
      const results = await Promise.all(
        eligibleMods.map(async (m) => {
          const res = await api.selectiveDeletion.getRecords({
            module: m.key,
            page: 1,
            pageSize: 1,
            allIds: true,
          });
          return { key: m.key, ids: res.allIds || [] };
        })
      );
      updateSelectionSafe((prev) => {
        const next = { ...prev };
        for (const r of results) {
          if (r.ids.length > 0) next[r.key] = r.ids;
        }
        return next;
      });
      addToast('info', 'Eligible Modules Selected', `Added ${eligibleMods.length} eligible module(s) to the review batch.`);
    } catch (err: any) {
      addToast('error', 'Selection Failed', err?.message || 'Failed to select eligible modules.');
    } finally {
      setSelectingAllEligible(false);
    }
  };

  const handleClearAllSelections = () => {
    updateSelectionSafe(() => ({}));
    setStep('select');
  };

  const handleRemoveModuleFromBatch = (modKey: string) => {
    updateSelectionSafe((prev) => {
      const next = { ...prev };
      delete next[modKey];
      return next;
    });
  };

  const handleRemoveSingleRecordFromBatch = (modKey: string, recordId: string) => {
    updateSelectionSafe((prev) => ({
      ...prev,
      [modKey]: (prev[modKey] || []).filter((id) => id !== recordId),
    }));
  };

  // Individual record table selection helpers
  const handleToggleSingleRecord = (modKey: string, recordId: string) => {
    updateSelectionSafe((prev) => {
      const cur = prev[modKey] || [];
      const exists = cur.includes(recordId);
      return {
        ...prev,
        [modKey]: exists ? cur.filter((id) => id !== recordId) : [...cur, recordId],
      };
    });
  };

  const handleSelectCurrentPage = () => {
    if (!activeModuleKey || activeModuleMeta?.isProtected) return;
    const pageIds = records.map((r) => r.id);
    if (pageIds.length === 0) return;
    updateSelectionSafe((prev) => ({
      ...prev,
      [activeModuleKey]: Array.from(new Set([...(prev[activeModuleKey] || []), ...pageIds])),
    }));
  };

  const handleSelectAllFilteredRecords = async () => {
    if (!activeModuleKey || activeModuleMeta?.isProtected) return;
    setSelectingFiltered(true);
    try {
      const res = await api.selectiveDeletion.getRecords({
        module: activeModuleKey,
        search: recordsSearch,
        status: recordsStatusFilter,
        page: 1,
        pageSize: 1,
        allIds: true,
      });
      const ids = res.allIds || [];
      updateSelectionSafe((prev) => ({
        ...prev,
        [activeModuleKey]: Array.from(new Set([...(prev[activeModuleKey] || []), ...ids])),
      }));
      addToast('info', 'Filtered Records Selected', `Added ${ids.length} filtered record(s) to selection.`);
    } catch (err: any) {
      addToast('error', 'Filter Selection Failed', err?.message || 'Could not select filtered records.');
    } finally {
      setSelectingFiltered(false);
    }
  };

  // Step 2: Generate Impact Preview
  const handleGeneratePreview = async () => {
    if (totalSelectedCount === 0) {
      addToast('warning', 'Empty Selection', 'Select at least one record before previewing deletion impact.');
      return;
    }
    setLoadingPreview(true);
    setPreviewError(null);
    try {
      const res = await api.selectiveDeletion.preview(selection);
      if (res.success && res.data) {
        setPreviewReport(res.data);
        setStep('preview');
      } else {
        setPreviewError('Failed to generate preview report.');
      }
    } catch (err: any) {
      setPreviewError(err?.message || 'Preview generation failed.');
      addToast('error', 'Preview Failed', err?.message || 'Could not generate impact preview.');
    } finally {
      setLoadingPreview(false);
    }
  };

  // Safe non-destructive archive/deactivate alternative for blocked records
  const handleRunSafeArchive = async (moduleKey: string, recordId: string) => {
    setArchivingRecordId(recordId);
    try {
      const res = await api.selectiveDeletion.runSafeAction(moduleKey, recordId);
      if (res.success) {
        addToast('success', 'Safely Archived', res.message);
        // Remove archived record from deletion batch and re-preview if others remain
        const nextSelection: SelectionMap = {};
        for (const [k, ids] of Object.entries(selection)) {
          const filtered = k === moduleKey ? ids.filter((id) => id !== recordId) : ids;
          if (filtered.length > 0) nextSelection[k] = filtered;
        }
        updateSelectionSafe(() => nextSelection);
        await loadModules();
        if (Object.keys(nextSelection).length > 0) {
          const nextPrev = await api.selectiveDeletion.preview(nextSelection);
          if (nextPrev.success && nextPrev.data) {
            setPreviewReport(nextPrev.data);
          }
        } else {
          setStep('select');
        }
      }
    } catch (err: any) {
      addToast('error', 'Archive Failed', err?.message || 'Could not archive record.');
    } finally {
      setArchivingRecordId(null);
    }
  };

  // Step 3 -> Step 4: Execute Permanent Deletion
  const handleExecuteDeletion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!previewReport || executing) return;

    if (!password.trim()) {
      setExecutionError('Please enter your current Super Admin password.');
      return;
    }
    if (confirmationPhrase.trim() !== CONFIRMATION_PHRASE) {
      setExecutionError(`You must type "${CONFIRMATION_PHRASE}" exactly.`);
      return;
    }
    if (!finalAckChecked) {
      setExecutionError('Please check the final acknowledgement box to proceed.');
      return;
    }

    setExecuting(true);
    setExecutionError(null);
    setExecutionProgressText('Verifying Super Admin credentials, rechecking dependencies, and creating verified SHA-256 backup...');

    try {
      const res = await api.selectiveDeletion.execute({
        batchId: previewReport.batchId,
        approvalToken: previewReport.approvalToken,
        scopeHash: previewReport.scopeHash,
        selection,
        password,
        confirmationPhrase: confirmationPhrase.trim(),
      });

      if (res.data) {
        setExecutionReport(res.data);
        setStep('report');
        setSelection({});
        setPreviewReport(null);
        setPassword('');
        setConfirmationPhrase('');
        setFinalAckChecked(false);
        await Promise.all([loadModules(), refreshFromDatabase()]);

        if (res.data.completeSuccess) {
          addToast('success', 'Selective Deletion Completed', `Deleted ${res.data.counts.deletedCount} record(s). Verified backup saved.`);
        } else if (res.data.status === 'PARTIAL') {
          addToast('warning', 'Partial Completion', `Deleted ${res.data.counts.deletedCount}, Blocked ${res.data.counts.blockedCount}, Failed ${res.data.counts.failedCount}. Review execution report.`);
        } else {
          addToast('error', 'Deletion Blocked / Failed', res.error || 'No records were deleted. See report details.');
        }
      } else {
        setExecutionError(res.error || 'Execution did not return a report.');
      }
    } catch (err: any) {
      setExecutionError(err?.message || 'Execution rejected by server.');
      addToast('error', 'Execution Blocked', err?.message || 'Selective permanent deletion failed.');
    } finally {
      setExecuting(false);
      setExecutionProgressText('');
    }
  };

  // Filtered modules by category
  const filteredModulesByCategory = useMemo(() => {
    const q = moduleSearch.trim().toLowerCase();
    return CATEGORY_ORDER.map((cat) => {
      const items = modules.filter((m) => {
        if (m.category !== cat.key) return false;
        if (moduleFilter === 'eligible' && m.isProtected) return false;
        if (moduleFilter === 'protected' && !m.isProtected) return false;
        if (!q) return true;
        return (
          m.name.toLowerCase().includes(q) ||
          m.tableName.toLowerCase().includes(q) ||
          m.description.toLowerCase().includes(q)
        );
      });
      return { ...cat, items };
    }).filter((g) => g.items.length > 0);
  }, [modules, moduleSearch, moduleFilter]);

  if (!isSuperAdmin) {
    return (
      <div
        className="card"
        style={{
          padding: '2.5rem 1.5rem',
          textAlign: 'center',
          border: '1px solid rgba(239, 68, 68, 0.35)',
          background: 'var(--glass-surface)',
        }}
      >
        <Lock size={42} color="#EF4444" style={{ margin: '0 auto 1rem' }} />
        <h3 style={{ margin: '0 0 0.5rem', fontSize: '1.2rem', fontWeight: 800, color: '#002B5B' }}>
          Super Admin Exclusive Clearance Required
        </h3>
        <p style={{ margin: 0, color: 'var(--text-secondary)', maxWidth: '520px', marginInline: 'auto', fontSize: '0.88rem' }}>
          Platform Data Management → Selective Permanent Deletion is restricted exclusively to verified Super Administrators and is enforced on the backend API and PostgreSQL RLS layer.
        </p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', width: '100%' }}>
      {/* ===================================================================== */}
      {/* HEADER BANNER — Light Glassmorphism + Brand #008CFF / #002B5B */}
      {/* ===================================================================== */}
      <div
        className="card"
        style={{
          padding: '1.25rem 1.5rem',
          background: 'linear-gradient(135deg, rgba(0, 43, 91, 0.96) 0%, rgba(0, 88, 168, 0.92) 100%)',
          border: '1px solid rgba(0, 140, 255, 0.35)',
          borderRadius: '16px',
          color: '#FFFFFF',
          boxShadow: '0 10px 30px rgba(0, 43, 91, 0.14)',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.9rem' }}>
            <div
              style={{
                width: '46px',
                height: '46px',
                borderRadius: '12px',
                background: 'rgba(239, 68, 68, 0.22)',
                border: '1px solid rgba(248, 113, 113, 0.5)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <ShieldAlert size={24} color="#FCA5A5" />
            </div>
            <div>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#93C5FD' }}>
                Platform Data Management → Selective Permanent Deletion
              </div>
              <h2 style={{ margin: '0.15rem 0 0.3rem', fontSize: '1.3rem', fontWeight: 800, color: '#FFFFFF' }}>
                Custom Selective Permanent Data Deletion System
              </h2>
              <p style={{ margin: 0, fontSize: '0.82rem', color: 'rgba(255,255,255,0.84)', maxWidth: '720px' }}>
                Select exact modules or individual eligible records to permanently remove. Protected financial history is never wiped, verified SHA-256 backups are mandatory before execution, and unselected records remain untouched.
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.6rem' }}>
            <button
              type="button"
              onClick={() => setView('workflow')}
              style={{
                padding: '0.5rem 0.9rem',
                borderRadius: '10px',
                border: '1px solid rgba(255,255,255,0.28)',
                background: view === 'workflow' ? '#008CFF' : 'rgba(255,255,255,0.1)',
                color: '#FFFFFF',
                fontWeight: 700,
                fontSize: '0.8rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
              }}
            >
              <Layers size={15} />
              Selective Deletion
            </button>
            <button
              type="button"
              onClick={() => setView('history')}
              style={{
                padding: '0.5rem 0.9rem',
                borderRadius: '10px',
                border: '1px solid rgba(255,255,255,0.28)',
                background: view === 'history' ? '#008CFF' : 'rgba(255,255,255,0.1)',
                color: '#FFFFFF',
                fontWeight: 700,
                fontSize: '0.8rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
              }}
            >
              <History size={15} />
              Deletion Audit History
            </button>
            <button
              type="button"
              onClick={() => (view === 'workflow' ? loadModules() : loadHistory())}
              disabled={loadingModules || loadingHistory}
              style={{
                padding: '0.5rem 0.85rem',
                borderRadius: '10px',
                border: '1px solid rgba(255,255,255,0.22)',
                background: 'rgba(255,255,255,0.12)',
                color: '#FFFFFF',
                fontWeight: 600,
                fontSize: '0.8rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
              }}
            >
              <RefreshCw size={14} className={loadingModules || loadingHistory ? 'spin-animation' : ''} />
              Sync Live Counts
            </button>
          </div>
        </div>

        {/* 4-Step Progress Bar (Workflow view only) */}
        {view === 'workflow' && (
          <div
            style={{
              marginTop: '1.1rem',
              paddingTop: '0.9rem',
              borderTop: '1px solid rgba(255,255,255,0.16)',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
              gap: '0.6rem',
            }}
          >
            {[
              { id: 'select', num: '01', label: 'Select Modules & Records' },
              { id: 'preview', num: '02', label: 'Impact & Dependency Preview' },
              { id: 'confirm', num: '03', label: 'Super Admin Confirmation' },
              { id: 'report', num: '04', label: 'Backup & Execution Report' },
            ].map((s) => {
              const isCurrent = step === s.id;
              return (
                <div
                  key={s.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.55rem',
                    padding: '0.45rem 0.75rem',
                    borderRadius: '10px',
                    background: isCurrent ? 'rgba(0, 140, 255, 0.35)' : 'rgba(255,255,255,0.08)',
                    border: isCurrent ? '1px solid #60A5FA' : '1px solid rgba(255,255,255,0.12)',
                  }}
                >
                  <span
                    style={{
                      width: '24px',
                      height: '24px',
                      borderRadius: '999px',
                      background: isCurrent ? '#008CFF' : 'rgba(255,255,255,0.18)',
                      color: '#FFFFFF',
                      fontSize: '0.72rem',
                      fontWeight: 800,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {s.num}
                  </span>
                  <span style={{ fontSize: '0.78rem', fontWeight: isCurrent ? 700 : 500, color: '#FFFFFF' }}>
                    {s.label}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* VIEW A: PROTECTED DELETION AUDIT HISTORY */}
      {/* ===================================================================== */}
      {view === 'history' && (
        <div
          className="card"
          style={{
            padding: '1.25rem',
            background: 'var(--glass-surface, #FFFFFF)',
            border: '1px solid var(--glass-border-outer, #E2E8F0)',
            borderRadius: '15px',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', marginBottom: '1rem' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: 'var(--brand-navy, #002B5B)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <History size={18} color="#008CFF" />
                Protected Selective Deletion Audit History
              </h3>
              <p style={{ margin: '0.2rem 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Immutable compliance log protected by PostgreSQL triggers & Supabase RLS. Ordinary admins cannot view, modify, or delete these entries.
              </p>
            </div>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                padding: '0.3rem 0.7rem',
                borderRadius: '999px',
                background: 'rgba(0, 140, 255, 0.1)',
                color: '#002B5B',
                border: '1px solid rgba(0, 140, 255, 0.25)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
              }}
            >
              <Lock size={12} /> IMMUTABLE AUDIT VAULT
            </span>
          </div>

          {loadingHistory ? (
            <div style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
              <Loader2 size={24} className="spin-animation" style={{ margin: '0 auto 0.5rem' }} />
              Loading deletion history...
            </div>
          ) : history.length === 0 ? (
            <div style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)', background: '#F4F6F8', borderRadius: '12px' }}>
              No executed selective permanent deletion batches recorded yet.
            </div>
          ) : (
            <div className="table-container" style={{ overflowX: 'auto' }}>
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Batch ID</th>
                    <th>Super Admin</th>
                    <th>Date & Time</th>
                    <th>Selected Modules</th>
                    <th>Counts (Del / Blk / Fail)</th>
                    <th>Verified Backup</th>
                    <th>Status</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((item) => {
                    const counts = item.recordCounts || {};
                    const isExpanded = expandedHistoryId === item.id;
                    const statusColor =
                      item.status === 'COMPLETED'
                        ? { bg: 'rgba(16, 185, 129, 0.12)', text: '#047857' }
                        : item.status === 'PARTIAL'
                          ? { bg: 'rgba(245, 158, 11, 0.15)', text: '#B45309' }
                          : { bg: 'rgba(239, 68, 68, 0.12)', text: '#B91C1C' };

                    return (
                      <React.Fragment key={item.id}>
                        <tr>
                          <td style={{ fontFamily: 'monospace', fontWeight: 700, color: '#002B5B' }}>{item.batchId}</td>
                          <td>
                            <div style={{ fontWeight: 700, fontSize: '0.82rem' }}>{item.superAdminName}</div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{item.superAdminId}</div>
                          </td>
                          <td style={{ fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                            {new Date(item.completedAt || item.executedAt || item.createdAt).toLocaleString()}
                          </td>
                          <td style={{ fontSize: '0.78rem', maxWidth: '220px' }}>
                            {Array.isArray(item.selectedModules) ? item.selectedModules.join(', ') : '—'}
                          </td>
                          <td style={{ fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                            <strong style={{ color: '#047857' }}>{counts.deletedCount ?? 0}</strong> /{' '}
                            <strong style={{ color: '#B45309' }}>{counts.blockedCount ?? 0}</strong> /{' '}
                            <strong style={{ color: '#B91C1C' }}>{counts.failedCount ?? 0}</strong>
                          </td>
                          <td>
                            {item.backupVerified && item.backupReference ? (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() =>
                                  api.selectiveDeletion
                                    .downloadBackup(item.batchId, item.backupReference || undefined)
                                    .catch((e) => addToast('error', 'Download Failed', e.message))
                                }
                                style={{ fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                              >
                                <Download size={12} /> JSON Backup
                              </button>
                            ) : (
                              <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>None</span>
                            )}
                          </td>
                          <td>
                            <span
                              style={{
                                display: 'inline-block',
                                padding: '0.2rem 0.6rem',
                                borderRadius: '999px',
                                fontSize: '0.72rem',
                                fontWeight: 800,
                                background: statusColor.bg,
                                color: statusColor.text,
                              }}
                            >
                              {item.status}
                            </span>
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => setExpandedHistoryId(isExpanded ? null : item.id)}
                            >
                              {isExpanded ? 'Hide' : 'Inspect'}
                            </button>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr>
                            <td colSpan={8} style={{ background: '#F8FAFC', padding: '1rem' }}>
                              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem', fontSize: '0.78rem' }}>
                                <div>
                                  <div style={{ fontWeight: 700, color: '#002B5B', marginBottom: '0.35rem' }}>Backup Verification</div>
                                  <div>Reference: <code>{item.backupReference || '—'}</code></div>
                                  <div>SHA-256: <code style={{ wordBreak: 'break-all' }}>{item.backupChecksum || '—'}</code></div>
                                  <div>Verified: <strong>{item.backupVerified ? 'YES' : 'NO'}</strong></div>
                                </div>
                                <div>
                                  <div style={{ fontWeight: 700, color: '#002B5B', marginBottom: '0.35rem' }}>Failure / Block Notes</div>
                                  {Array.isArray(item.failureReasons) && item.failureReasons.length > 0 ? (
                                    <ul style={{ margin: 0, paddingLeft: '1.1rem', color: '#B91C1C' }}>
                                      {item.failureReasons.slice(0, 10).map((r, idx) => (
                                        <li key={idx}>{r}</li>
                                      ))}
                                    </ul>
                                  ) : (
                                    <span style={{ color: '#047857' }}>No execution failures recorded.</span>
                                  )}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* VIEW B: STEP 1 — DATA SELECTION INTERFACE + CUSTOM DELETION BATCH */}
      {/* ===================================================================== */}
      {view === 'workflow' && step === 'select' && (
        <div className="sd-workspace-grid">
          {/* MAIN SELECTION WORKSPACE */}
          <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            {/* Search & Global Module Toolbar */}
            <div
              className="card"
              style={{
                padding: '1rem 1.15rem',
                background: 'var(--glass-surface, #FFFFFF)',
                border: '1px solid var(--glass-border-outer, #E2E8F0)',
                borderRadius: '14px',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
              }}
            >
              <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: '380px' }}>
                <Search size={15} style={{ position: 'absolute', left: '11px', top: '11px', color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  className="form-input"
                  value={moduleSearch}
                  onChange={(e) => setModuleSearch(e.target.value)}
                  placeholder="Search ERP modules or database tables..."
                  style={{ paddingLeft: '34px', width: '100%', fontSize: '0.84rem' }}
                />
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', alignItems: 'center' }}>
                {(['all', 'eligible', 'protected'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setModuleFilter(f)}
                    style={{
                      padding: '0.4rem 0.75rem',
                      borderRadius: '8px',
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: '1px solid',
                      borderColor: moduleFilter === f ? '#008CFF' : 'var(--border-color)',
                      background: moduleFilter === f ? 'rgba(0, 140, 255, 0.12)' : '#FFFFFF',
                      color: moduleFilter === f ? '#002B5B' : 'var(--text-secondary)',
                    }}
                  >
                    {f === 'all' ? 'All Modules' : f === 'eligible' ? 'Eligible Only' : 'Protected History'}
                  </button>
                ))}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleSelectAllEligibleModules}
                  disabled={selectingAllEligible || loadingModules}
                  style={{ fontSize: '0.76rem' }}
                >
                  {selectingAllEligible ? 'Selecting…' : 'Select All Eligible Modules'}
                </button>
                {totalSelectedCount > 0 && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={handleClearAllSelections}
                    style={{ fontSize: '0.76rem', color: '#DC2626' }}
                  >
                    Clear All
                  </button>
                )}
              </div>
            </div>

            {/* INDIVIDUAL RECORD SELECTION DRAWER / TABLE (When a module is opened) */}
            {activeModuleMeta && (
              <div
                className="card"
                style={{
                  padding: '1.15rem',
                  background: '#FFFFFF',
                  border: '2px solid #008CFF',
                  borderRadius: '15px',
                  boxShadow: '0 8px 28px rgba(0, 140, 255, 0.12)',
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', marginBottom: '0.9rem' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 800, color: '#002B5B' }}>
                        {activeModuleMeta.name} — Individual Record Selection
                      </h3>
                      <span style={{ fontSize: '0.72rem', fontFamily: 'monospace', padding: '2px 7px', borderRadius: '6px', background: '#F4F6F8', color: '#002B5B' }}>
                        {activeModuleMeta.tableName}
                      </span>
                      <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: 'rgba(0, 140, 255, 0.12)', color: '#008CFF' }}>
                        {(selection[activeModuleMeta.key] || []).length} selected
                      </span>
                    </div>
                    <p style={{ margin: '0.25rem 0 0', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                      {activeModuleMeta.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setActiveModuleKey(null)}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                  >
                    <X size={14} /> Close Records View
                  </button>
                </div>

                {activeModuleMeta.isProtected && (
                  <div
                    style={{
                      padding: '0.75rem 1rem',
                      borderRadius: '10px',
                      background: 'rgba(245, 158, 11, 0.12)',
                      border: '1px solid rgba(245, 158, 11, 0.35)',
                      color: '#92400E',
                      fontSize: '0.8rem',
                      marginBottom: '0.9rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.6rem',
                    }}
                  >
                    <Lock size={16} style={{ flexShrink: 0 }} />
                    <span>
                      <strong>Protected Business History:</strong> {activeModuleMeta.protectionReason} Records are shown read-only for inspection.
                    </span>
                  </div>
                )}

                {/* Search, Filter & Explicit Selection Controls */}
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.65rem', marginBottom: '0.85rem' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', flex: '1 1 260px' }}>
                    <div style={{ position: 'relative', flex: '1 1 200px', maxWidth: '320px' }}>
                      <Search size={14} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--text-muted)' }} />
                      <input
                        type="text"
                        className="form-input"
                        value={recordsSearch}
                        onChange={(e) => setRecordsSearch(e.target.value)}
                        placeholder={`Search ${activeModuleMeta.name} by name, ID, SKU, ref...`}
                        style={{ paddingLeft: '32px', width: '100%', fontSize: '0.82rem' }}
                      />
                    </div>
                    {activeModuleMeta.supportsStatusFilter && (
                      <select
                        className="form-input"
                        value={recordsStatusFilter}
                        onChange={(e) => setRecordsStatusFilter(e.target.value)}
                        style={{ width: 'auto', fontSize: '0.8rem' }}
                      >
                        <option value="ALL">All Statuses</option>
                        <option value="ACTIVE">ACTIVE</option>
                        <option value="DRAFT">DRAFT</option>
                        <option value="PENDING">PENDING</option>
                        <option value="CANCELLED">CANCELLED</option>
                        <option value="DISCONTINUED">DISCONTINUED</option>
                        <option value="SUSPENDED">SUSPENDED</option>
                        <option value="COMPLETED">COMPLETED</option>
                      </select>
                    )}
                  </div>

                  {!activeModuleMeta.isProtected && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={handleSelectCurrentPage} disabled={records.length === 0}>
                        Select Current Page ({records.length})
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={handleSelectAllFilteredRecords}
                        disabled={selectingFiltered || recordsTotal === 0}
                      >
                        {selectingFiltered ? 'Selecting…' : `Select All Filtered (${recordsTotal})`}
                      </button>
                      {(selection[activeModuleMeta.key]?.length || 0) > 0 && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => handleRemoveModuleFromBatch(activeModuleMeta.key)}
                          style={{ color: '#DC2626' }}
                        >
                          Clear Module Selection
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Records Data Table */}
                <div className="table-container" style={{ maxHeight: '380px', overflowY: 'auto' }}>
                  <table className="erp-table">
                    <thead>
                      <tr>
                        <th style={{ width: '44px', textAlign: 'center' }}>Sel</th>
                        <th>Record Name</th>
                        <th>Record ID</th>
                        <th>SKU / Ref</th>
                        <th>Created Date</th>
                        <th>Status</th>
                        <th>Identifying Information</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loadingRecords ? (
                        <tr>
                          <td colSpan={7} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)' }}>
                            Loading live database records…
                          </td>
                        </tr>
                      ) : records.length === 0 ? (
                        <tr>
                          <td colSpan={7} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                            No records found in {activeModuleMeta.name} matching your filter.
                          </td>
                        </tr>
                      ) : (
                        records.map((rec) => {
                          const isChecked = (selection[activeModuleMeta.key] || []).includes(rec.id);
                          return (
                            <tr
                              key={rec.id}
                              onClick={() => !activeModuleMeta.isProtected && handleToggleSingleRecord(activeModuleMeta.key, rec.id)}
                              style={{
                                cursor: activeModuleMeta.isProtected ? 'default' : 'pointer',
                                background: isChecked ? 'rgba(0, 140, 255, 0.07)' : undefined,
                              }}
                            >
                              <td style={{ textAlign: 'center' }}>
                                {activeModuleMeta.isProtected ? (
                                  <Lock size={14} color="#D97706" />
                                ) : isChecked ? (
                                  <CheckSquare size={16} color="#008CFF" />
                                ) : (
                                  <Square size={16} color="#94A3B8" />
                                )}
                              </td>
                              <td style={{ fontWeight: 700, fontSize: '0.82rem', color: '#002B5B' }}>{rec.name}</td>
                              <td style={{ fontFamily: 'monospace', fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                                {rec.id}
                              </td>
                              <td style={{ fontFamily: 'monospace', fontSize: '0.76rem', color: '#008CFF', fontWeight: 600 }}>
                                {rec.reference || '—'}
                              </td>
                              <td style={{ fontSize: '0.76rem', whiteSpace: 'nowrap' }}>
                                {rec.createdAt ? new Date(rec.createdAt).toLocaleDateString() : '—'}
                              </td>
                              <td>
                                <span className="badge badge-info" style={{ fontSize: '0.7rem' }}>
                                  {rec.status}
                                </span>
                              </td>
                              <td style={{ fontSize: '0.77rem', color: 'var(--text-secondary)' }}>
                                {rec.identifyingInfo}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pagination */}
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.6rem', marginTop: '0.75rem', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  <div>
                    Showing page <strong>{recordsPage}</strong> of <strong>{Math.max(1, Math.ceil(recordsTotal / recordsPageSize))}</strong> ({recordsTotal} total matching records)
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={recordsPage <= 1 || loadingRecords}
                      onClick={() => loadModuleRecords(activeModuleMeta.key, recordsPage - 1)}
                    >
                      <ChevronLeft size={14} /> Prev
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={recordsPage * recordsPageSize >= recordsTotal || loadingRecords}
                      onClick={() => loadModuleRecords(activeModuleMeta.key, recordsPage + 1)}
                    >
                      Next <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* GROUPED MODULE CARDS */}
            {loadingModules && modules.length === 0 ? (
              <div className="card" style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                <Loader2 size={24} className="spin-animation" style={{ margin: '0 auto 0.5rem' }} />
                Inspecting live ERP database modules…
              </div>
            ) : (
              filteredModulesByCategory.map((group) => (
                <div key={group.key} style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <h3 style={{ margin: 0, fontSize: '0.92rem', fontWeight: 800, color: '#002B5B', letterSpacing: '0.02em' }}>
                      {group.label}
                    </h3>
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      {group.items.length} database table{group.items.length === 1 ? '' : 's'}
                    </span>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(265px, 1fr))',
                      gap: '0.75rem',
                    }}
                  >
                    {group.items.map((mod) => {
                      const selCount = (selection[mod.key] || []).length;
                      const isSelected = selCount > 0;
                      const isViewing = activeModuleKey === mod.key;

                      return (
                        <div
                          key={mod.key}
                          className="card"
                          style={{
                            padding: '0.95rem 1rem',
                            borderRadius: '13px',
                            background: isSelected
                              ? 'linear-gradient(180deg, rgba(0, 140, 255, 0.07) 0%, #FFFFFF 100%)'
                              : mod.isProtected
                                ? '#F8FAFC'
                                : '#FFFFFF',
                            border: isViewing
                              ? '2px solid #008CFF'
                              : isSelected
                                ? '1.5px solid #008CFF'
                                : mod.isProtected
                                  ? '1px solid #E2E8F0'
                                  : '1px solid var(--glass-border-outer, #E2E8F0)',
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'space-between',
                            gap: '0.7rem',
                          }}
                        >
                          <div>
                            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.5rem' }}>
                              <label
                                style={{
                                  display: 'flex',
                                  alignItems: 'flex-start',
                                  gap: '0.5rem',
                                  cursor: mod.isProtected ? 'not-allowed' : 'pointer',
                                  flex: 1,
                                }}
                              >
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  disabled={mod.isProtected || mod.totalCount === 0 || selectingModuleKey === mod.key}
                                  onChange={() => handleToggleModuleCheckbox(mod)}
                                  style={{ marginTop: '3px', width: '16px', height: '16px', accentColor: '#008CFF' }}
                                />
                                <div>
                                  <div style={{ fontWeight: 800, fontSize: '0.88rem', color: '#002B5B', lineHeight: 1.25 }}>
                                    {mod.name}
                                  </div>
                                  <div style={{ fontSize: '0.7rem', fontFamily: 'monospace', color: 'var(--text-muted)', marginTop: '2px' }}>
                                    {mod.tableName}
                                  </div>
                                </div>
                              </label>

                              <span
                                style={{
                                  fontSize: '0.72rem',
                                  fontWeight: 800,
                                  padding: '2px 8px',
                                  borderRadius: '999px',
                                  background: mod.isProtected ? 'rgba(245, 158, 11, 0.14)' : '#F4F6F8',
                                  color: mod.isProtected ? '#B45309' : '#002B5B',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {mod.totalCount.toLocaleString()} rec
                              </span>
                            </div>

                            <p style={{ margin: '0.5rem 0 0', fontSize: '0.75rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                              {mod.description}
                            </p>
                          </div>

                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.72rem' }}>
                              {mod.isProtected ? (
                                <span style={{ color: '#B45309', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                                  <Lock size={12} /> Protected ({mod.alternativeAction || 'AUDIT'})
                                </span>
                              ) : isSelected ? (
                                <span style={{ color: '#008CFF', fontWeight: 800 }}>
                                  {selCount} of {mod.totalCount} selected
                                </span>
                              ) : (
                                <span style={{ color: 'var(--text-muted)' }}>0 selected</span>
                              )}
                            </div>

                            <div style={{ display: 'flex', gap: '0.45rem' }}>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => {
                                  setRecordsSearch('');
                                  setRecordsStatusFilter('ALL');
                                  setRecordsPage(1);
                                  setActiveModuleKey(mod.key);
                                }}
                                style={{ flex: 1, fontSize: '0.74rem', padding: '0.35rem 0.5rem' }}
                              >
                                View Records
                              </button>
                              {!mod.isProtected && (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  disabled={mod.totalCount === 0 || selectingModuleKey === mod.key}
                                  onClick={() => handleSelectAllInModule(mod)}
                                  style={{
                                    flex: 1,
                                    fontSize: '0.74rem',
                                    padding: '0.35rem 0.5rem',
                                    background: isSelected ? 'rgba(0, 140, 255, 0.12)' : '#F4F6F8',
                                    color: '#002B5B',
                                    border: '1px solid rgba(0, 43, 91, 0.14)',
                                    fontWeight: 700,
                                  }}
                                >
                                  {selectingModuleKey === mod.key ? 'Loading…' : 'Select All'}
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* RIGHT STICKY PANEL: CUSTOM DELETION BATCH */}
          <div
            className="card"
            style={{
              position: 'sticky',
              top: '72px',
              padding: '1.15rem',
              borderRadius: '15px',
              background: '#FFFFFF',
              border: totalSelectedCount > 0 ? '1.5px solid rgba(239, 68, 68, 0.45)' : '1px solid var(--glass-border-outer, #E2E8F0)',
              boxShadow: '0 8px 24px rgba(0, 43, 91, 0.06)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.9rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 800, color: '#002B5B', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <Database size={17} color="#008CFF" />
                Custom Deletion Batch
              </h3>
              <span
                style={{
                  fontSize: '0.74rem',
                  fontWeight: 800,
                  padding: '2px 9px',
                  borderRadius: '999px',
                  background: totalSelectedCount > 0 ? 'rgba(239, 68, 68, 0.12)' : '#F4F6F8',
                  color: totalSelectedCount > 0 ? '#DC2626' : 'var(--text-secondary)',
                }}
              >
                {totalSelectedCount} selected
              </span>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '0.55rem',
                padding: '0.7rem',
                borderRadius: '10px',
                background: '#F4F6F8',
              }}
            >
              <div>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>Selected Modules</div>
                <div style={{ fontSize: '1.1rem', fontWeight: 800, color: '#002B5B' }}>{selectedModulesList.length}</div>
              </div>
              <div>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>Protected in Batch</div>
                <div style={{ fontSize: '1.1rem', fontWeight: 800, color: selectedProtectedCount > 0 ? '#D97706' : '#10B981' }}>
                  {selectedProtectedCount}
                </div>
              </div>
            </div>

            {selectedModulesList.length === 0 ? (
              <div style={{ padding: '1.25rem 0.75rem', textAlign: 'center', fontSize: '0.8rem', color: 'var(--text-muted)', border: '1px dashed #CBD5E1', borderRadius: '10px' }}>
                No records selected yet. Check any eligible module or click <strong>View Records</strong> to pick individual rows.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', maxHeight: '280px', overflowY: 'auto' }}>
                {selectedModulesList.map(({ key, ids, meta }) => (
                  <div
                    key={key}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.5rem',
                      padding: '0.55rem 0.7rem',
                      borderRadius: '9px',
                      background: '#F8FAFC',
                      border: '1px solid #E2E8F0',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: '0.82rem', color: '#002B5B', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {meta?.name || key}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: '#008CFF', fontWeight: 700 }}>
                        {ids.length} selected
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => handleRemoveModuleFromBatch(key)}
                      title="Remove from Selection"
                      style={{ color: '#DC2626', padding: '0.25rem 0.45rem', fontSize: '0.72rem' }}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}

            {previewError && (
              <div style={{ padding: '0.65rem', borderRadius: '9px', background: 'rgba(239, 68, 68, 0.1)', color: '#B91C1C', fontSize: '0.78rem' }}>
                {previewError}
              </div>
            )}

            <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'flex-start', gap: '0.4rem' }}>
              <Info size={14} color="#008CFF" style={{ flexShrink: 0, marginTop: '2px' }} />
              <span>
                Only selected eligible records will be evaluated. Dependencies & protected financial records are automatically checked in the next step.
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-primary"
                disabled={totalSelectedCount === 0 || loadingPreview}
                onClick={handleGeneratePreview}
                style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem', fontWeight: 700 }}
              >
                {loadingPreview ? <Loader2 size={16} className="spin-animation" /> : <ArrowRight size={16} />}
                {loadingPreview ? 'Analyzing Dependencies…' : 'Review & Preview Deletion'}
              </button>
              {totalSelectedCount > 0 && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleClearAllSelections}
                  style={{ width: '100%' }}
                >
                  Clear Selection
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* VIEW B: STEP 2 — DELETION IMPACT & DEPENDENCY PREVIEW */}
      {/* ===================================================================== */}
      {view === 'workflow' && step === 'preview' && previewReport && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* KPI Summary Strip */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '0.75rem' }}>
            {[
              { label: 'Total Selected', value: previewReport.totals.totalSelectedRecords, color: '#002B5B', bg: '#FFFFFF' },
              { label: 'Eligible to Delete', value: previewReport.totals.eligibleCount, color: '#DC2626', bg: 'rgba(239, 68, 68, 0.06)' },
              { label: 'Blocked / Protected', value: previewReport.totals.blockedCount, color: '#B45309', bg: 'rgba(245, 158, 11, 0.08)' },
              { label: 'Unchanged in Modules', value: previewReport.totals.totalUnchangedInSelectedModules, color: '#047857', bg: 'rgba(16, 185, 129, 0.07)' },
              {
                label: 'Est. Financial / Stock Impact',
                value: `৳${previewReport.totals.totalFinancialImpact.toLocaleString()} (${previewReport.totals.totalInventoryUnitsImpact} units)`,
                color: '#008CFF',
                bg: 'rgba(0, 140, 255, 0.06)',
              },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="card"
                style={{ padding: '0.9rem 1rem', borderRadius: '13px', background: kpi.bg, border: '1px solid var(--border-color)' }}
              >
                <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>{kpi.label}</div>
                <div style={{ fontSize: '1.15rem', fontWeight: 800, color: kpi.color, marginTop: '0.2rem' }}>{kpi.value}</div>
              </div>
            ))}
          </div>

          {/* Warnings */}
          {previewReport.warnings.length > 0 && (
            <div
              className="card"
              style={{
                padding: '0.9rem 1.15rem',
                borderRadius: '13px',
                background: 'rgba(245, 158, 11, 0.09)',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                color: '#92400E',
                fontSize: '0.82rem',
              }}
            >
              <div style={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.35rem' }}>
                <AlertTriangle size={16} /> Impact & Dependency Notices (Batch {previewReport.batchId})
              </div>
              <ul style={{ margin: 0, paddingLeft: '1.2rem' }}>
                {previewReport.warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Module-Wise Breakdown Table */}
          <div className="card" style={{ padding: '1.15rem', borderRadius: '14px', background: '#FFFFFF' }}>
            <h3 style={{ margin: '0 0 0.75rem', fontSize: '0.96rem', fontWeight: 800, color: '#002B5B' }}>
              Module-Wise Deletion Impact Breakdown
            </h3>
            <div className="table-container" style={{ overflowX: 'auto' }}>
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Module</th>
                    <th>Selected</th>
                    <th>Eligible for Permanent Deletion</th>
                    <th>Blocked by Dependencies / Protection</th>
                    <th>Unchanged in DB</th>
                    <th>Est. Financial Impact</th>
                  </tr>
                </thead>
                <tbody>
                  {previewReport.moduleSummaries.map((m) => (
                    <tr key={m.moduleKey}>
                      <td>
                        <div style={{ fontWeight: 700, color: '#002B5B' }}>{m.moduleName}</div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{m.categoryLabel}</div>
                      </td>
                      <td><strong>{m.selectedCount}</strong></td>
                      <td style={{ color: '#DC2626', fontWeight: 800 }}>{m.eligibleCount}</td>
                      <td style={{ color: '#B45309', fontWeight: 700 }}>{m.blockedCount}</td>
                      <td style={{ color: '#047857', fontWeight: 700 }}>{m.unchangedCount}</td>
                      <td>৳{m.financialImpact.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Blocked Records & Dependency Panel */}
          {previewReport.blockedRecords.length > 0 && (
            <div
              className="card"
              style={{
                padding: '1.15rem',
                borderRadius: '14px',
                background: '#FFFFFF',
                border: '1.5px solid rgba(245, 158, 11, 0.45)',
              }}
            >
              <h3 style={{ margin: '0 0 0.35rem', fontSize: '0.96rem', fontWeight: 800, color: '#92400E', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <FileWarning size={18} />
                Blocked & Protected Records ({previewReport.blockedRecords.length}) — Will Remain Untouched
              </h3>
              <p style={{ margin: '0 0 0.85rem', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                These records cannot be permanently deleted because they have active dependencies or are protected business/financial history. Related records are never silently cascaded.
              </p>
              <div className="table-container" style={{ maxHeight: '300px', overflowY: 'auto' }}>
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>Module</th>
                      <th>Record</th>
                      <th>Ref / ID</th>
                      <th>Blocking Reason(s)</th>
                      <th>Safe Alternative</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewReport.blockedRecords.map((b) => (
                      <tr key={`${b.moduleKey}-${b.recordId}`}>
                        <td style={{ fontWeight: 700, fontSize: '0.78rem' }}>{b.moduleName}</td>
                        <td style={{ fontWeight: 700, color: '#002B5B', fontSize: '0.8rem' }}>{b.recordName}</td>
                        <td style={{ fontFamily: 'monospace', fontSize: '0.74rem' }}>{b.reference}</td>
                        <td style={{ fontSize: '0.78rem', color: '#B91C1C' }}>{b.reasons.join('; ')}</td>
                        <td>
                          {b.canRunSafeArchive ? (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={archivingRecordId === b.recordId}
                              onClick={() => handleRunSafeArchive(b.moduleKey, b.recordId)}
                              style={{ fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                            >
                              <Archive size={12} />
                              {archivingRecordId === b.recordId
                                ? 'Archiving…'
                                : b.moduleKey === 'products'
                                  ? 'Archive / Discontinue'
                                  : 'Suspend Profile'}
                            </button>
                          ) : (
                            <span style={{ fontSize: '0.74rem', color: '#002B5B', fontWeight: 600 }}>
                              {b.alternativeLabel || b.alternativeAction || 'Retain for compliance'}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Eligible Records List */}
          <div
            className="card"
            style={{
              padding: '1.15rem',
              borderRadius: '14px',
              background: '#FFFFFF',
              border: '1.5px solid rgba(239, 68, 68, 0.35)',
            }}
          >
            <h3 style={{ margin: '0 0 0.75rem', fontSize: '0.96rem', fontWeight: 800, color: '#B91C1C', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Trash2 size={17} />
              Exact Eligible Records Approved for Permanent Deletion ({previewReport.eligibleRecords.length})
            </h3>

            {previewReport.eligibleRecords.length === 0 ? (
              <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-secondary)', background: '#F8FAFC', borderRadius: '10px' }}>
                Zero selected records are eligible for permanent deletion. Use the safe archive/void/cancel alternatives above or modify your selection.
              </div>
            ) : (
              <div className="table-container" style={{ maxHeight: '300px', overflowY: 'auto' }}>
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>Module</th>
                      <th>Record Name</th>
                      <th>Record ID</th>
                      <th>Reference</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewReport.eligibleRecords.map((e) => (
                      <tr key={`${e.moduleKey}-${e.recordId}`}>
                        <td style={{ fontWeight: 700, fontSize: '0.78rem' }}>{e.moduleName}</td>
                        <td style={{ fontWeight: 700, color: '#002B5B', fontSize: '0.8rem' }}>{e.recordName}</td>
                        <td style={{ fontFamily: 'monospace', fontSize: '0.73rem' }}>{e.recordId}</td>
                        <td style={{ fontFamily: 'monospace', fontSize: '0.75rem', color: '#008CFF' }}>{e.reference}</td>
                        <td><span className="badge badge-danger" style={{ fontSize: '0.68rem' }}>ELIGIBLE</span></td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ fontSize: '0.72rem' }}
                            onClick={() => {
                              handleRemoveSingleRecordFromBatch(e.moduleKey, e.recordId);
                              setStep('select');
                            }}
                          >
                            Exclude
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Preview Footer Actions */}
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setStep('select')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
            >
              <ArrowLeft size={16} /> Back to Selection
            </button>

            <button
              type="button"
              className="btn btn-danger"
              disabled={previewReport.totals.eligibleCount === 0}
              onClick={() => {
                setExecutionError(null);
                setStep('confirm');
              }}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontWeight: 800 }}
            >
              Continue to Final Super Admin Confirmation ({previewReport.totals.eligibleCount} Eligible)
              <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* VIEW B: STEP 3 — FINAL 5-PART SUPER ADMIN CONFIRMATION */}
      {/* ===================================================================== */}
      {view === 'workflow' && step === 'confirm' && previewReport && (
        <form
          onSubmit={handleExecuteDeletion}
          className="card"
          style={{
            padding: '1.5rem',
            borderRadius: '16px',
            background: '#FFFFFF',
            border: '2px solid rgba(220, 38, 38, 0.55)',
            boxShadow: '0 14px 40px rgba(220, 38, 38, 0.1)',
            maxWidth: '820px',
            margin: '0 auto',
            width: '100%',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.15rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', borderBottom: '1px solid #FEE2E2', paddingBottom: '0.9rem' }}>
            <div style={{ width: '42px', height: '42px', borderRadius: '11px', background: 'rgba(239, 68, 68, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <ShieldAlert size={22} color="#DC2626" />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 800, color: '#991B1B' }}>
                Final Super Admin Permanent Deletion Confirmation
              </h3>
              <p style={{ margin: '0.15rem 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Batch ID: <code>{previewReport.batchId}</code> · Preview expires at {new Date(previewReport.expiresAt).toLocaleTimeString()}
              </p>
            </div>
          </div>

          {/* Step 2: Final Selected Record Summary */}
          <div style={{ padding: '1rem', borderRadius: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
            <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#002B5B', marginBottom: '0.5rem' }}>
              FINAL APPROVED DELETION SCOPE
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.65rem', fontSize: '0.82rem' }}>
              <div>Eligible to Delete: <strong style={{ color: '#DC2626' }}>{previewReport.totals.eligibleCount}</strong></div>
              <div>Protected / Blocked (Untouched): <strong style={{ color: '#B45309' }}>{previewReport.totals.blockedCount}</strong></div>
              <div>Selected Modules: <strong>{previewReport.moduleSummaries.map((m) => m.moduleName).join(', ')}</strong></div>
            </div>
          </div>

          {/* Step 4: Final Warning & Honest Recovery Notice */}
          <div style={{ padding: '1rem', borderRadius: '12px', background: 'rgba(239, 68, 68, 0.06)', border: '1px solid rgba(239, 68, 68, 0.35)', fontSize: '0.82rem', color: '#7F1D1D', lineHeight: 1.55 }}>
            <div style={{ fontWeight: 800, marginBottom: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <AlertTriangle size={16} color="#DC2626" /> CRITICAL WARNING & RECOVERY DISCLOSURE
            </div>
            <ul style={{ margin: 0, paddingLeft: '1.2rem' }}>
              <li><strong>{previewReport.totals.eligibleCount}</strong> eligible record(s) will be permanently removed from active application database tables.</li>
              <li><strong>{previewReport.totals.blockedCount}</strong> protected/dependent record(s) and all unselected records will remain completely untouched.</li>
              <li><strong>Pre-Deletion Verified Backup:</strong> Before any record is deleted, the server will create and verify (SHA-256) an independent recoverable JSON snapshot. If backup creation or verification fails, permanent deletion will be automatically blocked.</li>
              <li><strong>Recovery Policy:</strong> Deleted rows are removed from active ERP tables, while the verified pre-deletion backup remains recoverable subject to organization retention and Super Admin access policies.</li>
            </ul>
          </div>

          {/* Step 1: Current Super Admin Password */}
          <div>
            <label className="form-label" style={{ fontWeight: 700, color: '#002B5B' }}>
              1. Re-enter Current Super Admin Password ({currentUser.email})
            </label>
            <div style={{ position: 'relative' }}>
              <input
                type={showPassword ? 'text' : 'password'}
                className="form-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your current Super Admin password"
                autoComplete="current-password"
                required
                disabled={executing}
                style={{ width: '100%', paddingRight: '42px' }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                style={{
                  position: 'absolute',
                  right: '8px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                  color: 'var(--text-muted)',
                }}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {/* Step 3: Manual Confirmation Phrase */}
          <div>
            <label className="form-label" style={{ fontWeight: 700, color: '#002B5B' }}>
              2. Type the exact confirmation phrase: <code style={{ color: '#DC2626', background: '#FEF2F2', padding: '2px 6px', borderRadius: '5px' }}>{CONFIRMATION_PHRASE}</code>
            </label>
            <input
              type="text"
              className="form-input"
              value={confirmationPhrase}
              onChange={(e) => setConfirmationPhrase(e.target.value)}
              placeholder={CONFIRMATION_PHRASE}
              required
              disabled={executing}
              style={{
                width: '100%',
                fontFamily: 'monospace',
                fontWeight: 700,
                borderColor: confirmationPhrase === CONFIRMATION_PHRASE ? '#10B981' : undefined,
              }}
            />
          </div>

          {/* Step 5: Explicit Final Checkbox */}
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.6rem', cursor: 'pointer', fontSize: '0.82rem', color: '#002B5B' }}>
            <input
              type="checkbox"
              checked={finalAckChecked}
              onChange={(e) => setFinalAckChecked(e.target.checked)}
              disabled={executing}
              style={{ marginTop: '3px', width: '16px', height: '16px', accentColor: '#DC2626' }}
            />
            <span>
              I confirm that I have reviewed the deletion impact preview for batch <strong>{previewReport.batchId}</strong> and explicitly authorize permanent deletion of the <strong>{previewReport.totals.eligibleCount}</strong> eligible record(s) after verified backup creation.
            </span>
          </label>

          {executing && (
            <div style={{ padding: '0.85rem 1rem', borderRadius: '10px', background: 'rgba(0, 140, 255, 0.08)', border: '1px solid rgba(0, 140, 255, 0.3)', color: '#002B5B', display: 'flex', alignItems: 'center', gap: '0.65rem', fontSize: '0.82rem', fontWeight: 600 }}>
              <Loader2 size={18} className="spin-animation" color="#008CFF" />
              <span>{executionProgressText}</span>
            </div>
          )}

          {executionError && (
            <div style={{ padding: '0.8rem 1rem', borderRadius: '10px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.35)', color: '#B91C1C', fontSize: '0.82rem', fontWeight: 600 }}>
              {executionError}
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '0.75rem', paddingTop: '0.5rem' }}>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={executing}
              onClick={() => setStep('preview')}
            >
              ← Return to Preview
            </button>

            <button
              type="submit"
              className="btn btn-danger"
              disabled={
                executing ||
                !password.trim() ||
                confirmationPhrase.trim() !== CONFIRMATION_PHRASE ||
                !finalAckChecked
              }
              style={{ fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
            >
              {executing ? <Loader2 size={16} className="spin-animation" /> : <Trash2 size={16} />}
              {executing ? 'Executing Verified Deletion…' : 'Execute Permanent Deletion'}
            </button>
          </div>
        </form>
      )}

      {/* ===================================================================== */}
      {/* VIEW B: STEP 4 — FINAL EXECUTION REPORT */}
      {/* ===================================================================== */}
      {view === 'workflow' && step === 'report' && executionReport && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div
            className="card"
            style={{
              padding: '1.35rem',
              borderRadius: '15px',
              background: '#FFFFFF',
              border:
                executionReport.completeSuccess
                  ? '2px solid #10B981'
                  : executionReport.status === 'PARTIAL'
                    ? '2px solid #F59E0B'
                    : '2px solid #EF4444',
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', marginBottom: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
                {executionReport.completeSuccess ? (
                  <CheckCircle2 size={28} color="#10B981" />
                ) : executionReport.status === 'PARTIAL' ? (
                  <AlertTriangle size={28} color="#D97706" />
                ) : (
                  <XCircle size={28} color="#DC2626" />
                )}
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: '#002B5B' }}>
                    Selective Deletion Execution Report — {executionReport.status}
                  </h3>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    Batch ID: <code>{executionReport.batchId}</code> · Executed by {executionReport.superAdmin.name} · {new Date(executionReport.completedAt).toLocaleString()}
                  </div>
                </div>
              </div>

              {executionReport.backup.verified && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() =>
                    api.selectiveDeletion
                      .downloadBackup(executionReport.batchId, executionReport.backup.filename)
                      .catch((e) => addToast('error', 'Download Failed', e.message))
                  }
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                >
                  <Download size={14} /> Download Verified Backup JSON
                </button>
              )}
            </div>

            {/* Execution Counts */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.65rem', marginBottom: '1rem' }}>
              <div style={{ padding: '0.75rem', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.1)' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#047857' }}>SUCCESSFULLY DELETED</div>
                <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#047857' }}>{executionReport.counts.deletedCount}</div>
              </div>
              <div style={{ padding: '0.75rem', borderRadius: '10px', background: 'rgba(245, 158, 11, 0.1)' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#B45309' }}>BLOCKED (UNTOUCHED)</div>
                <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#B45309' }}>{executionReport.counts.blockedCount}</div>
              </div>
              <div style={{ padding: '0.75rem', borderRadius: '10px', background: 'rgba(239, 68, 68, 0.1)' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#B91C1C' }}>FAILED</div>
                <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#B91C1C' }}>{executionReport.counts.failedCount}</div>
              </div>
              <div style={{ padding: '0.75rem', borderRadius: '10px', background: '#F4F6F8' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#002B5B' }}>BACKUP VERIFIED</div>
                <div style={{ fontSize: '1.05rem', fontWeight: 800, color: executionReport.backup.verified ? '#047857' : '#DC2626' }}>
                  {executionReport.backup.verified ? 'YES (SHA-256)' : 'NO'}
                </div>
              </div>
            </div>

            {/* Backup & Recovery Notice */}
            <div style={{ padding: '0.85rem 1rem', borderRadius: '10px', background: '#F8FAFC', border: '1px solid #E2E8F0', fontSize: '0.78rem', color: '#002B5B', lineHeight: 1.5 }}>
              <div><strong>Recovery & Backup Reference:</strong> {executionReport.recoveryNotice}</div>
              {executionReport.backup.checksumSha256 && (
                <div style={{ marginTop: '0.3rem', fontFamily: 'monospace', fontSize: '0.72rem', color: 'var(--text-secondary)', wordBreak: 'break-all' }}>
                  SHA-256: {executionReport.backup.checksumSha256} · Size: {executionReport.backup.sizeBytes} bytes
                </div>
              )}
            </div>

            {/* Failure Reasons */}
            {executionReport.failureReasons.length > 0 && (
              <div style={{ marginTop: '0.9rem', padding: '0.85rem 1rem', borderRadius: '10px', background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.3)', fontSize: '0.8rem', color: '#991B1B' }}>
                <strong>Failure / Block Reasons:</strong>
                <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.2rem' }}>
                  {executionReport.failureReasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Detailed Outcome Tables */}
            {(executionReport.deletedRecords.length > 0 || executionReport.blockedRecords.length > 0 || executionReport.failedRecords.length > 0) && (
              <div className="table-container" style={{ marginTop: '1rem', maxHeight: '320px', overflowY: 'auto' }}>
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>Status</th>
                      <th>Module</th>
                      <th>Record Name</th>
                      <th>Record ID</th>
                      <th>Reason / Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      ...executionReport.deletedRecords,
                      ...executionReport.blockedRecords,
                      ...executionReport.failedRecords,
                    ].map((rec) => (
                      <tr key={`${rec.status}-${rec.moduleKey}-${rec.recordId}`}>
                        <td>
                          <span
                            className={`badge ${
                              rec.status === 'DELETED'
                                ? 'badge-success'
                                : rec.status === 'BLOCKED'
                                  ? 'badge-warning'
                                  : 'badge-danger'
                            }`}
                            style={{ fontSize: '0.68rem' }}
                          >
                            {rec.status}
                          </span>
                        </td>
                        <td style={{ fontWeight: 700, fontSize: '0.78rem' }}>{rec.moduleName}</td>
                        <td style={{ fontWeight: 600, fontSize: '0.8rem' }}>{rec.recordName}</td>
                        <td style={{ fontFamily: 'monospace', fontSize: '0.73rem' }}>{rec.recordId}</td>
                        <td style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>{rec.reason || 'Permanently removed from active table'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '0.75rem', marginTop: '1.1rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setExecutionReport(null);
                  setStep('select');
                  loadModules();
                }}
              >
                Start New Selective Deletion
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setView('history')}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
              >
                <ShieldCheck size={15} /> View Deletion Audit History
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
