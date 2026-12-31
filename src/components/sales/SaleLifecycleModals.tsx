import React, { useState, useEffect } from 'react';
import {
  X,
  Trash2,
  Ban,
  History,
  CreditCard,
  AlertTriangle,
  ShieldAlert,
  CheckCircle2,
  RotateCcw,
  Loader2,
  DollarSign,
} from 'lucide-react';
import { useERP } from '../../services/erpStore';
import { api } from '../../services/api';
import type { Sale } from '../../types';

/* ============================================================================
   1. DELETE SALE MODAL (Option A: Soft Delete Default | Option B: Permanent)
   ============================================================================ */
interface DeleteSaleModalProps {
  sale: Sale;
  canPermanentDelete: boolean;
  onClose: () => void;
  onCompleted: () => void;
}

export const DeleteSaleModal: React.FC<DeleteSaleModalProps> = ({
  sale,
  canPermanentDelete,
  onClose,
  onCompleted,
}) => {
  const { deleteSale } = useERP();
  const [mode, setMode] = useState<'SOFT' | 'PERMANENT'>('SOFT');
  const [reason, setReason] = useState('');
  const [restoreStock, setRestoreStock] = useState(true);
  const [confirmationPhrase, setConfirmationPhrase] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const paid = Number(sale.paidAmount || 0);
  const due = Number(sale.dueAmount || 0);
  const hasFinancialHistory = paid > 0 || (sale.payments?.length || 0) > 0 || Boolean(sale.emiAccountId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!reason.trim()) {
      setErrorMsg('Please provide a deletion reason.');
      return;
    }
    if (mode === 'PERMANENT' && confirmationPhrase.trim() !== sale.invoiceNumber) {
      setErrorMsg(`Type "${sale.invoiceNumber}" to confirm permanent deletion.`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await deleteSale(sale.id, {
        mode,
        reason: reason.trim(),
        restoreStock,
        confirmationPhrase: confirmationPhrase.trim(),
        expectedVersion: sale.version || 1,
      });
      if (res.success) {
        onCompleted();
        onClose();
      } else {
        setErrorMsg(res.error || 'Failed to delete sale.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={() => !submitting && onClose()} style={{ zIndex: 9999, padding: '1rem' }}>
      <div
        className="modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{ width: '100%', maxWidth: '640px', maxHeight: '92dvh', overflowY: 'auto', borderRadius: '16px', background: '#FFFFFF', border: '2px solid rgba(239, 68, 68, 0.45)' }}
      >
        <div style={{ padding: '1rem 1.35rem', background: '#991B1B', color: '#FFFFFF', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Trash2 size={18} />
            <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#FFFFFF' }}>
              Delete Sale — {sale.invoiceNumber}
            </h3>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} style={{ color: '#FFFFFF' }}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ padding: '1.25rem 1.35rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Full Impact Summary Box */}
          <div style={{ padding: '0.9rem', borderRadius: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0', fontSize: '0.82rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
              <div>Invoice #: <strong>{sale.invoiceNumber}</strong></div>
              <div>Customer: <strong>{sale.customerName}</strong></div>
              <div>Invoice Total: <strong>৳{Number(sale.grandTotal).toLocaleString()}</strong></div>
              <div>Total Paid: <strong style={{ color: '#047857' }}>৳{paid.toLocaleString()}</strong></div>
              <div>Outstanding Due: <strong style={{ color: '#D97706' }}>৳{due.toLocaleString()}</strong></div>
              <div>Items Included: <strong>{(sale.items || []).reduce((s, i) => s + i.quantity, 0)} unit(s)</strong></div>
            </div>
            <div style={{ paddingTop: '0.45rem', borderTop: '1px dashed #CBD5E1', fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
              <strong>Products:</strong> {(sale.items || []).map((i) => `${i.productName} ×${i.quantity}`).join(', ') || '—'}
            </div>
            <div style={{ fontSize: '0.76rem', color: '#002B5B' }}>
              <strong>Stock Impact:</strong> {restoreStock ? 'Sold quantities & serials will be returned to AVAILABLE inventory.' : 'Inventory will NOT be modified (items kept unreturned).'}
            </div>
            <div style={{ fontSize: '0.76rem', color: '#002B5B' }}>
              <strong>Payment Impact:</strong> Existing payment records (৳{paid.toLocaleString()}) are <strong>preserved</strong> (never auto-deleted or auto-refunded). Unpaid due (৳{due.toLocaleString()}) will be reversed from customer balance.
            </div>
          </div>

          {/* Workflow Selector */}
          <div style={{ display: 'grid', gridTemplateColumns: canPermanentDelete ? '1fr 1fr' : '1fr', gap: '0.65rem' }}>
            <button
              type="button"
              onClick={() => setMode('SOFT')}
              style={{
                padding: '0.75rem',
                borderRadius: '10px',
                textAlign: 'left',
                cursor: 'pointer',
                border: mode === 'SOFT' ? '2px solid #008CFF' : '1px solid #CBD5E1',
                background: mode === 'SOFT' ? 'rgba(0, 140, 255, 0.08)' : '#FFFFFF',
              }}
            >
              <div style={{ fontWeight: 800, fontSize: '0.82rem', color: '#002B5B' }}>Option A: Soft Delete (Recommended)</div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                Hides from active sales, preserves audit & payment history, can be restored later.
              </div>
            </button>

            {canPermanentDelete && (
              <button
                type="button"
                onClick={() => setMode('PERMANENT')}
                style={{
                  padding: '0.75rem',
                  borderRadius: '10px',
                  textAlign: 'left',
                  cursor: 'pointer',
                  border: mode === 'PERMANENT' ? '2px solid #DC2626' : '1px solid #CBD5E1',
                  background: mode === 'PERMANENT' ? 'rgba(239, 68, 68, 0.08)' : '#FFFFFF',
                }}
              >
                <div style={{ fontWeight: 800, fontSize: '0.82rem', color: '#B91C1C' }}>Option B: Permanent Delete</div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  Restricted. Blocked automatically if payments, refunds, EMI, or ledger entries exist.
                </div>
              </button>
            )}
          </div>

          {mode === 'SOFT' && (
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.82rem', fontWeight: 600, color: '#002B5B', cursor: 'pointer' }}>
              <input type="checkbox" checked={restoreStock} onChange={(e) => setRestoreStock(e.target.checked)} />
              Restore products & serial numbers back to available stock (if physically returned/resalable)
            </label>
          )}

          {mode === 'PERMANENT' && hasFinancialHistory && (
            <div style={{ padding: '0.75rem', borderRadius: '10px', background: 'rgba(245, 158, 11, 0.14)', border: '1px solid rgba(245, 158, 11, 0.45)', color: '#92400E', fontSize: '0.78rem', fontWeight: 600, display: 'flex', gap: '0.5rem' }}>
              <ShieldAlert size={18} style={{ flexShrink: 0 }} />
              <span>
                This invoice has payment or EMI history (৳{paid.toLocaleString()}). Permanent deletion will be blocked by the server for financial retention compliance — use <strong>Soft Delete</strong> or <strong>Cancel Sale</strong> instead.
              </span>
            </div>
          )}

          <div>
            <label className="form-label" style={{ fontWeight: 700, fontSize: '0.8rem' }}>Deletion Reason *</label>
            <textarea
              rows={2}
              required
              className="form-input"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why this sale is being deleted..."
              style={{ width: '100%' }}
            />
          </div>

          {mode === 'PERMANENT' && (
            <div>
              <label className="form-label" style={{ fontWeight: 700, fontSize: '0.8rem', color: '#B91C1C' }}>
                Second Confirmation — Type <code>{sale.invoiceNumber}</code> to confirm permanent deletion:
              </label>
              <input
                type="text"
                required
                className="form-input"
                value={confirmationPhrase}
                onChange={(e) => setConfirmationPhrase(e.target.value)}
                placeholder={sale.invoiceNumber}
                style={{ width: '100%', fontFamily: 'monospace', fontWeight: 700 }}
              />
            </div>
          )}

          {errorMsg && (
            <div style={{ padding: '0.7rem 0.9rem', borderRadius: '9px', background: 'rgba(239, 68, 68, 0.1)', color: '#B91C1C', fontSize: '0.8rem', fontWeight: 600 }}>
              {errorMsg}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', borderTop: '1px solid #E2E8F0', paddingTop: '0.85rem' }}>
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>Cancel</button>
            <button
              type="submit"
              className="btn btn-danger"
              disabled={submitting || !reason.trim() || (mode === 'PERMANENT' && confirmationPhrase.trim() !== sale.invoiceNumber)}
              style={{ fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
            >
              {submitting ? <Loader2 size={15} className="spin-animation" /> : <Trash2 size={15} />}
              {mode === 'PERMANENT' ? 'Confirm Permanent Delete' : 'Confirm Soft Delete'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ============================================================================
   2. CANCEL SALE MODAL
   ============================================================================ */
interface CancelSaleModalProps {
  sale: Sale;
  onClose: () => void;
  onCompleted: () => void;
}

export const CancelSaleModal: React.FC<CancelSaleModalProps> = ({ sale, onClose, onCompleted }) => {
  const { cancelSale } = useERP();
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) {
      setErr('Cancellation reason is required.');
      return;
    }
    setSubmitting(true);
    setErr(null);
    const res = await cancelSale(sale.id, reason.trim(), sale.version || 1);
    setSubmitting(false);
    if (res.success) {
      onCompleted();
      onClose();
    } else {
      setErr(res.error || 'Failed to cancel sale.');
    }
  };

  return (
    <div className="modal-overlay" onClick={() => !submitting && onClose()} style={{ zIndex: 9999, padding: '1rem' }}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: '540px', borderRadius: '16px', background: '#FFFFFF', border: '2px solid #F59E0B' }}>
        <div style={{ padding: '1rem 1.25rem', background: '#92400E', color: '#FFFFFF', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Ban size={18} />
            <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#FFFFFF' }}>
              Cancel Sale — {sale.invoiceNumber}
            </h3>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} style={{ color: '#FFFFFF' }}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ padding: '1.2rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          <div style={{ padding: '0.85rem', borderRadius: '10px', background: '#FFFBEB', border: '1px solid #FDE68A', fontSize: '0.8rem', color: '#78350F', lineHeight: 1.5 }}>
            <div><strong>Customer:</strong> {sale.customerName} · <strong>Total:</strong> ৳{Number(sale.grandTotal).toLocaleString()}</div>
            <div>• Status will change to <strong>CANCELLED</strong> and be excluded from active revenue.</div>
            <div>• All sold product quantities & serial numbers will be reversed back to stock.</div>
            <div>• Payment history (<strong>৳{Number(sale.paidAmount || 0).toLocaleString()}</strong>) is preserved and NOT auto-refunded; you may record an explicit refund or customer credit afterward.</div>
          </div>

          <div>
            <label className="form-label" style={{ fontWeight: 700, fontSize: '0.8rem' }}>Cancellation Reason *</label>
            <textarea rows={3} required className="form-input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Customer cancelled order before dispatch" style={{ width: '100%' }} />
          </div>

          {err && <div style={{ color: '#B91C1C', fontSize: '0.8rem', fontWeight: 600 }}>{err}</div>}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>Close</button>
            <button type="submit" className="btn btn-warning" disabled={submitting || !reason.trim()} style={{ fontWeight: 800 }}>
              {submitting ? 'Cancelling…' : 'Confirm Cancel Sale'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ============================================================================
   3. ACTIVITY HISTORY + PAYMENT & REFUND/CREDIT HISTORY MODAL
   ============================================================================ */
interface SaleHistoryAndPaymentsModalProps {
  sale: Sale;
  initialTab: 'ACTIVITY' | 'PAYMENTS';
  canManagePayments: boolean;
  onClose: () => void;
  onUpdated: () => void;
}

export const SaleHistoryAndPaymentsModal: React.FC<SaleHistoryAndPaymentsModalProps> = ({
  sale,
  initialTab,
  canManagePayments,
  onClose,
  onUpdated,
}) => {
  const { financialAccounts, refundOrCreditSale } = useERP();
  const [tab, setTab] = useState<'ACTIVITY' | 'PAYMENTS'>(initialTab);
  const [loading, setLoading] = useState(true);
  const [historyData, setHistoryData] = useState<any>(null);

  // Explicit Refund / Customer Credit Form (only shown when excessPaidAmount > 0)
  const [actionType, setActionType] = useState<'REFUND' | 'CUSTOMER_CREDIT'>('REFUND');
  const [adjAmount, setAdjAmount] = useState<number>(Number(sale.excessPaidAmount || 0));
  const [adjMethod, setAdjMethod] = useState('Cash');
  const [adjAccountId, setAdjAccountId] = useState(financialAccounts[0]?.id || 'acc-1');
  const [adjReason, setAdjReason] = useState('');
  const [processingAdj, setProcessingAdj] = useState(false);

  const loadHistory = async () => {
    setLoading(true);
    try {
      const res = await api.sales.getHistory(sale.id);
      if (res.success) {
        setHistoryData(res.data);
        const latestExcess = Number(res.data?.sale?.excessPaidAmount ?? sale.excessPaidAmount ?? 0);
        setAdjAmount(latestExcess);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, [sale.id]);

  const liveSale: Sale = historyData?.sale || sale;
  const excessAvailable = Number(liveSale.excessPaidAmount || 0);

  const handleRecordAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjReason.trim() || adjAmount <= 0) return;
    setProcessingAdj(true);
    const res = await refundOrCreditSale(liveSale.id, {
      actionType,
      amount: adjAmount,
      paymentMethod: adjMethod,
      accountId: adjAccountId,
      reason: adjReason.trim(),
    });
    setProcessingAdj(false);
    if (res.success) {
      setAdjReason('');
      await loadHistory();
      onUpdated();
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose} style={{ zIndex: 9999, padding: '1rem' }}>
      <div
        className="modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{ width: '100%', maxWidth: '820px', maxHeight: '92dvh', display: 'flex', flexDirection: 'column', borderRadius: '16px', background: '#FFFFFF', overflow: 'hidden' }}
      >
        {/* Header */}
        <div style={{ padding: '1rem 1.35rem', background: '#002B5B', color: '#FFFFFF', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#FFFFFF' }}>
              Invoice {sale.invoiceNumber} — Audit & Financial History
            </h3>
            <div style={{ fontSize: '0.75rem', color: '#BAE6FD' }}>
              {sale.customerName} · Immutable Audit Trail
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} style={{ color: '#FFFFFF' }}>
            <X size={18} />
          </button>
        </div>

        {/* Tabs */}
        <div style={{ display: 'flex', gap: '0.5rem', padding: '0.75rem 1.35rem', borderBottom: '1px solid #E2E8F0', background: '#F8FAFC' }}>
          <button type="button" className={`btn btn-sm ${tab === 'ACTIVITY' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('ACTIVITY')}>
            <History size={14} /> Activity & Edit History
          </button>
          <button type="button" className={`btn btn-sm ${tab === 'PAYMENTS' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('PAYMENTS')}>
            <CreditCard size={14} /> Payment & Refund History
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: '1.15rem 1.35rem', overflowY: 'auto', flex: 1 }}>
          {loading ? (
            <div style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
              <Loader2 size={24} className="spin-animation" style={{ margin: '0 auto 0.5rem' }} />
              Loading immutable audit trail…
            </div>
          ) : tab === 'ACTIVITY' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              {(historyData?.activityLogs || []).length === 0 && (historyData?.legacyAuditLogs || []).length === 0 ? (
                <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', background: '#F8FAFC', borderRadius: '10px' }}>
                  No edit, cancel, or deletion events recorded for this invoice yet.
                </div>
              ) : (
                <>
                  {(historyData?.activityLogs || []).map((log: any) => (
                    <div key={log.id} style={{ padding: '0.9rem 1rem', borderRadius: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0', fontSize: '0.8rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.45rem' }}>
                        <span className="badge badge-info" style={{ fontWeight: 800 }}>{log.action.replace(/_/g, ' ')}</span>
                        <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                          {new Date(log.createdAt).toLocaleString()} · By <strong>{log.performedByName}</strong> ({log.performedByRole || 'Staff'})
                        </span>
                      </div>
                      {log.reason && (
                        <div style={{ marginBottom: '0.4rem', color: '#002B5B' }}>
                          <strong>Reason:</strong> {log.reason}
                        </div>
                      )}
                      {log.previousTotal !== null && log.revisedTotal !== null && (
                        <div style={{ marginBottom: '0.4rem' }}>
                          <strong>Invoice Total:</strong> ৳{Number(log.previousTotal).toLocaleString()} → <strong>৳{Number(log.revisedTotal).toLocaleString()}</strong>
                        </div>
                      )}
                      {log.stockAdjustments && (
                        <div style={{ fontSize: '0.75rem', color: '#047857', marginBottom: '0.3rem' }}>
                          <strong>Stock Adjustments:</strong>{' '}
                          {Array.isArray(log.stockAdjustments)
                            ? log.stockAdjustments.map((a: any) => `${a.productName}: ${a.returned ? `+${a.returned} returned` : a.deducted ? `-${a.deducted} deducted` : ''}`).join(', ') || 'None'
                            : Array.isArray(log.stockAdjustments.products) && log.stockAdjustments.products.length > 0
                              ? log.stockAdjustments.products.map((p: any) => `${p.productName} (${p.previousQty}→${p.updatedQty}, ${p.action})`).join(', ')
                              : 'No stock change'}
                        </div>
                      )}
                      {log.paymentAdjustments && (
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                          <strong>Payment Summary:</strong> {JSON.stringify(log.paymentAdjustments)}
                        </div>
                      )}
                    </div>
                  ))}
                  {(historyData?.legacyAuditLogs || []).map((a: any) => (
                    <div key={a.id} style={{ padding: '0.7rem 0.9rem', borderRadius: '10px', background: '#FFFFFF', border: '1px solid #F1F5F9', fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                      <strong style={{ color: '#002B5B' }}>{a.action}</strong> — {a.details}{' '}
                      <span style={{ color: 'var(--text-muted)' }}>({new Date(a.timestamp).toLocaleString()} · {a.userName})</span>
                    </div>
                  ))}
                </>
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {/* Financial Reconciliation Strip */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.6rem' }}>
                {[
                  { label: 'Original Sale', value: `৳${Number(liveSale.originalGrandTotal ?? liveSale.grandTotal).toLocaleString()}`, color: '#64748B' },
                  { label: 'Revised Sale', value: `৳${Number(liveSale.grandTotal).toLocaleString()}`, color: '#002B5B' },
                  { label: 'Total Paid', value: `৳${Number(liveSale.paidAmount).toLocaleString()}`, color: '#047857' },
                  { label: 'Refunded / Credit', value: `৳${(Number(liveSale.refundedAmount || 0) + Number(liveSale.customerCreditAmount || 0)).toLocaleString()}`, color: '#008CFF' },
                  { label: 'Remaining Due', value: `৳${Number(liveSale.dueAmount).toLocaleString()}`, color: '#D97706' },
                  { label: 'Excess Paid', value: `৳${excessAvailable.toLocaleString()}`, color: excessAvailable > 0 ? '#DC2626' : '#64748B' },
                ].map((c) => (
                  <div key={c.label} style={{ padding: '0.65rem 0.75rem', borderRadius: '10px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                    <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>{c.label}</div>
                    <div style={{ fontSize: '1rem', fontWeight: 800, color: c.color }}>{c.value}</div>
                  </div>
                ))}
              </div>

              {/* Explicit Refund or Customer Credit Form when Excess Payment Exists */}
              {excessAvailable > 0 && canManagePayments && (
                <form onSubmit={handleRecordAdjustment} style={{ padding: '0.95rem', borderRadius: '12px', background: 'rgba(245, 158, 11, 0.09)', border: '1px solid rgba(245, 158, 11, 0.4)', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                  <div style={{ fontWeight: 800, fontSize: '0.84rem', color: '#92400E', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <DollarSign size={16} /> Customer Excess Payment: ৳{excessAvailable.toLocaleString()} — Record Refund or Store Credit
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.55rem' }}>
                    <select className="form-input" value={actionType} onChange={(e) => setActionType(e.target.value as any)}>
                      <option value="REFUND">Record Cash/Bank Refund</option>
                      <option value="CUSTOMER_CREDIT">Issue Customer Credit</option>
                    </select>
                    <input type="number" min={1} max={excessAvailable} required className="form-input" value={adjAmount} onChange={(e) => setAdjAmount(Number(e.target.value))} placeholder="Amount (৳)" />
                    {actionType === 'REFUND' && (
                      <>
                        <select className="form-input" value={adjMethod} onChange={(e) => setAdjMethod(e.target.value)}>
                          <option value="Cash">Cash</option>
                          <option value="bKash">bKash</option>
                          <option value="Nagad">Nagad</option>
                          <option value="Bank">Bank</option>
                        </select>
                        <select className="form-input" value={adjAccountId} onChange={(e) => setAdjAccountId(e.target.value)}>
                          {financialAccounts.map((a) => (
                            <option key={a.id} value={a.id}>{a.name}</option>
                          ))}
                        </select>
                      </>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
                    <input type="text" required className="form-input" value={adjReason} onChange={(e) => setAdjReason(e.target.value)} placeholder="Reason for refund / customer credit..." style={{ flex: 1 }} />
                    <button type="submit" className="btn btn-primary btn-sm" disabled={processingAdj || !adjReason.trim()} style={{ fontWeight: 700 }}>
                      {processingAdj ? 'Recording…' : actionType === 'REFUND' ? `Record Refund ৳${adjAmount.toLocaleString()}` : `Credit ৳${adjAmount.toLocaleString()}`}
                    </button>
                  </div>
                </form>
              )}

              {/* Payment & Refund Transactions Table */}
              <div className="table-container">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Type / Method</th>
                      <th>Reference</th>
                      <th style={{ textAlign: 'right' }}>Amount (৳)</th>
                      <th>Notes / Recorded By</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(historyData?.payments || []).length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--text-muted)' }}>
                          No payment records on this invoice.
                        </td>
                      </tr>
                    ) : (
                      (historyData?.payments || []).map((p: any, idx: number) => (
                        <tr key={idx}>
                          <td style={{ fontSize: '0.78rem' }}>{p.date ? new Date(p.date).toLocaleString() : liveSale.date}</td>
                          <td style={{ fontWeight: 700, fontSize: '0.8rem' }}>
                            {p.type ? `${p.type} (${p.method})` : p.method || 'Cash'}
                          </td>
                          <td style={{ fontFamily: 'monospace', fontSize: '0.76rem' }}>{p.ref || '—'}</td>
                          <td style={{ textAlign: 'right', fontWeight: 800, color: Number(p.amount) < 0 ? '#DC2626' : '#047857' }}>
                            {Number(p.amount) < 0 ? `-৳${Math.abs(Number(p.amount)).toLocaleString()}` : `৳${Number(p.amount).toLocaleString()}`}
                          </td>
                          <td style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                            {p.notes || p.collectedBy || p.recordedBy || '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
