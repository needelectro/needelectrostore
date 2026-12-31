import React, { useState, useMemo } from 'react';
import {
  X,
  Save,
  Plus,
  Trash2,
  Search,
  AlertTriangle,
  CheckCircle2,
  Lock,
  Package,
  User,
  ReceiptText,
  ArrowRight,
  Loader2,
} from 'lucide-react';
import { useERP } from '../../services/erpStore';
import type { Sale } from '../../types';
import {
  calculateInvoiceTotals,
  computeProductStockDeltas,
  type EditableSaleItemInput,
} from '../../../lib/salesManagement';

interface EditSaleModalProps {
  sale: Sale;
  onClose: () => void;
  onSaved: () => void;
}

export const EditSaleModal: React.FC<EditSaleModalProps> = ({ sale, onClose, onSaved }) => {
  const {
    products,
    customers,
    branches,
    users,
    serials,
    currentUser,
    updateSale,
    refreshFromDatabase,
    addToast,
  } = useERP();

  const canEditDate =
    currentUser?.role === 'SUPER_ADMIN' || currentUser?.role === 'ADMIN';

  const [customerId, setCustomerId] = useState(sale.customerId);
  const [customerName, setCustomerName] = useState(sale.customerName);
  const [customerPhone, setCustomerPhone] = useState(sale.customerPhone);
  const [customerType, setCustomerType] = useState(sale.customerType || 'RETAIL');
  const [billingAddress, setBillingAddress] = useState(sale.billingAddress || sale.customerAddress || '');
  const [shippingAddress, setShippingAddress] = useState(sale.shippingAddress || sale.billingAddress || '');

  const [branchId, setBranchId] = useState(sale.branchId);
  const [date, setDate] = useState(sale.date ? String(sale.date).slice(0, 10) : new Date().toISOString().slice(0, 10));
  const [salespersonName, setSalespersonName] = useState(sale.salespersonName || currentUser?.name || '');
  const [preferredPaymentMethod, setPreferredPaymentMethod] = useState(
    (sale.metadata as any)?.preferredPaymentMethod || sale.payments?.[0]?.method || 'Cash'
  );
  const [deliveryInfo, setDeliveryInfo] = useState((sale.metadata as any)?.deliveryInfo || '');
  const [notes, setNotes] = useState(sale.notes || '');

  const [overallDiscount, setOverallDiscount] = useState<number>(Number(sale.overallDiscount || 0));
  const [vatPercent, setVatPercent] = useState<number>(Number(sale.vatPercent || 0));
  const [deliveryCharge, setDeliveryCharge] = useState<number>(Number(sale.deliveryCharge || 0));
  const [serviceCharge, setServiceCharge] = useState<number>(Number(sale.serviceCharge || 0));
  const [otherCharges, setOtherCharges] = useState<number>(Number(sale.otherCharges || 0));

  const [items, setItems] = useState<EditableSaleItemInput[]>(() =>
    (sale.items || []).map((i) => ({
      id: i.id,
      productId: i.productId || null,
      productName: i.productName,
      sku: i.sku,
      category: i.category,
      quantity: Number(i.quantity || 1),
      unitPrice: Number(i.unitPrice || 0),
      discount: Number(i.discount || 0),
      warrantyMonths: Number(i.warrantyMonths || 0),
      isSerialized: Boolean(i.isSerialized),
      serialNumbers: Array.isArray(i.serialNumbers) ? [...i.serialNumbers] : [],
      description: i.description || '',
      taxPercent: Number(i.taxPercent || 0),
    }))
  );

  const [productSearch, setProductSearch] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Live automatic calculations
  const calc = useMemo(
    () =>
      calculateInvoiceTotals({
        items,
        overallDiscount,
        vatPercent,
        deliveryCharge,
        serviceCharge,
        otherCharges,
        paidAmount: Number(sale.paidAmount || 0),
        refundedAmount: Number(sale.refundedAmount || 0),
        customerCreditAmount: Number(sale.customerCreditAmount || 0),
      }),
    [items, overallDiscount, vatPercent, deliveryCharge, serviceCharge, otherCharges, sale]
  );

  // Live net stock deltas compared to original sale
  const stockDeltas = useMemo(
    () => computeProductStockDeltas(sale.items || [], calc.normalizedItems),
    [sale.items, calc.normalizedItems]
  );

  // Validate stock availability for positive deltas
  const stockShortages = useMemo(() => {
    return stockDeltas
      .filter((d) => d.delta > 0)
      .map((d) => {
        const prod = products.find((p) => p.id === d.productId);
        const available = prod ? Number(prod.currentStock || 0) : 0;
        return {
          ...d,
          available,
          short: available < d.delta,
        };
      })
      .filter((d) => d.short);
  }, [stockDeltas, products]);

  // Searchable catalog products to add
  const searchableProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.brand || '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [products, productSearch]);

  const handleSelectCustomer = (newCustId: string) => {
    setCustomerId(newCustId);
    const found = customers.find((c) => c.id === newCustId);
    if (found) {
      setCustomerName(found.name);
      setCustomerPhone(found.phone);
      setBillingAddress(found.address || '');
      if (!shippingAddress) setShippingAddress(found.address || '');
    }
  };

  const handleAddProduct = (prod: any) => {
    setItems((prev) => {
      const idx = prev.findIndex((i) => i.productId === prod.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + 1 };
        return copy;
      }
      return [
        ...prev,
        {
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          category: prod.category || 'General',
          quantity: 1,
          unitPrice: Number(prod.retailPrice || 0),
          discount: 0,
          warrantyMonths: Number(prod.warrantyPeriodMonths || 0),
          isSerialized: Boolean(prod.isSerialized),
          serialNumbers: [],
        },
      ];
    });
    setProductSearch('');
  };

  const handleUpdateItem = (index: number, patch: Partial<EditableSaleItemInput>) => {
    setItems((prev) => prev.map((it, idx) => (idx === index ? { ...it, ...patch } : it)));
  };

  const handleRemoveItem = (index: number) => {
    setItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleAddSerialToItem = (index: number, sn: string) => {
    const clean = sn.trim();
    if (!clean) return;
    setItems((prev) =>
      prev.map((it, idx) => {
        if (idx !== index) return it;
        const cur = it.serialNumbers || [];
        if (cur.includes(clean)) return it;
        return { ...it, isSerialized: true, serialNumbers: [...cur, clean] };
      })
    );
  };

  const handleRemoveSerialFromItem = (index: number, sn: string) => {
    setItems((prev) =>
      prev.map((it, idx) => {
        if (idx !== index) return it;
        return { ...it, serialNumbers: (it.serialNumbers || []).filter((s) => s !== sn) };
      })
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);

    if (items.length === 0) {
      setSaveError('Invoice must include at least one product item.');
      return;
    }
    if (!reason.trim()) {
      setSaveError('Please enter a clear reason for modifying this sale.');
      return;
    }
    if (stockShortages.length > 0) {
      setSaveError(
        `Insufficient stock for: ${stockShortages
          .map((s) => `${s.productName} (need +${s.delta}, available ${s.available})`)
          .join(', ')}.`
      );
      return;
    }

    const oldTotal = Number(sale.grandTotal || 0);
    const confirmLines = [
      `Confirm editing Invoice ${sale.invoiceNumber}?`,
      ``,
      `Previous Total: ৳${oldTotal.toLocaleString()}`,
      `Revised Total: ৳${calc.grandTotal.toLocaleString()}`,
      `Preserved Paid: ৳${Number(sale.paidAmount || 0).toLocaleString()}`,
      calc.excessPaidAmount > 0
        ? `Excess Payment Detected: ৳${calc.excessPaidAmount.toLocaleString()} (payments preserved; no auto-refund)`
        : `Revised Due: ৳${calc.dueAmount.toLocaleString()}`,
      `Stock Adjustments: ${stockDeltas.length} product(s)`,
      `Reason: ${reason.trim()}`,
    ];

    if (!window.confirm(confirmLines.join('\n'))) {
      return;
    }

    setSaving(true);
    try {
      const res = await updateSale(sale.id, {
        expectedVersion: sale.version || 1,
        customerId,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerType,
        billingAddress: billingAddress.trim(),
        shippingAddress: shippingAddress.trim(),
        branchId,
        ...(canEditDate ? { date } : {}),
        salespersonName: salespersonName.trim(),
        preferredPaymentMethod,
        deliveryInfo: deliveryInfo.trim(),
        notes: notes.trim(),
        overallDiscount,
        vatPercent,
        deliveryCharge,
        serviceCharge,
        otherCharges,
        items: calc.normalizedItems,
        reason: reason.trim(),
      } as any);

      if (res.success) {
        onSaved();
        onClose();
      } else {
        setSaveError(res.error || 'Failed to save changes.');
        if ((res.error || '').toLowerCase().includes('concurrency') || (res.error || '').toLowerCase().includes('modified by')) {
          await refreshFromDatabase();
        }
      }
    } catch (err: any) {
      setSaveError(err?.message || 'Unexpected error saving invoice.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-overlay"
      onClick={() => !saving && onClose()}
      style={{ zIndex: 9998, padding: '0.75rem' }}
    >
      <div
        className="modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '980px',
          maxHeight: '94dvh',
          display: 'flex',
          flexDirection: 'column',
          borderRadius: '16px',
          overflow: 'hidden',
          background: '#FFFFFF',
          border: '1.5px solid rgba(0, 140, 255, 0.35)',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '1rem 1.35rem',
            background: 'linear-gradient(135deg, #002B5B 0%, #0058A8 100%)',
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <ReceiptText size={20} color="#7DD3FC" />
            <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 800, color: '#FFFFFF' }}>
              Edit Sale — {sale.invoiceNumber}
            </h3>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                fontSize: '0.7rem',
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: '999px',
                background: 'rgba(255,255,255,0.16)',
                color: '#E0F2FE',
              }}
            >
              <Lock size={11} /> Invoice # Immutable · v{sale.version || 1}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            disabled={saving}
            style={{ color: '#FFFFFF' }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Body */}
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
          <div style={{ padding: '1.15rem 1.35rem', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            {/* 1. Customer & Invoice Metadata */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '0.9rem' }}>
              <div style={{ padding: '0.9rem', borderRadius: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                <div style={{ fontWeight: 800, fontSize: '0.82rem', color: '#002B5B', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <User size={15} color="#008CFF" /> Customer Information
                </div>
                <div>
                  <label className="form-label" style={{ fontSize: '0.74rem' }}>Select Registered Customer</label>
                  <select
                    className="form-input"
                    value={customerId}
                    onChange={(e) => handleSelectCustomer(e.target.value)}
                    style={{ width: '100%', fontSize: '0.82rem' }}
                  >
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.phone})
                      </option>
                    ))}
                  </select>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.55rem' }}>
                  <div>
                    <label className="form-label" style={{ fontSize: '0.74rem' }}>Customer Name *</label>
                    <input type="text" className="form-input" required value={customerName} onChange={(e) => setCustomerName(e.target.value)} style={{ width: '100%', fontSize: '0.82rem' }} />
                  </div>
                  <div>
                    <label className="form-label" style={{ fontSize: '0.74rem' }}>Phone *</label>
                    <input type="text" className="form-input" required value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} style={{ width: '100%', fontSize: '0.82rem' }} />
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.55rem' }}>
                  <div>
                    <label className="form-label" style={{ fontSize: '0.74rem' }}>Customer Type</label>
                    <select className="form-input" value={customerType} onChange={(e) => setCustomerType(e.target.value)} style={{ width: '100%', fontSize: '0.82rem' }}>
                      <option value="RETAIL">Retail</option>
                      <option value="CORPORATE">Corporate</option>
                      <option value="WHOLESALE">Wholesale</option>
                      <option value="RESELLER">Reseller</option>
                    </select>
                  </div>
                  <div>
                    <label className="form-label" style={{ fontSize: '0.74rem' }}>Address</label>
                    <input type="text" className="form-input" value={billingAddress} onChange={(e) => setBillingAddress(e.target.value)} placeholder="Customer address" style={{ width: '100%', fontSize: '0.82rem' }} />
                  </div>
                </div>
              </div>

              <div style={{ padding: '0.9rem', borderRadius: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                <div style={{ fontWeight: 800, fontSize: '0.82rem', color: '#002B5B', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <ReceiptText size={15} color="#008CFF" /> Invoice & Delivery Metadata
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.55rem' }}>
                  <div>
                    <label className="form-label" style={{ fontSize: '0.74rem' }}>Invoice Date {!canEditDate && '(Locked)'}</label>
                    <input type="date" className="form-input" value={date} disabled={!canEditDate} onChange={(e) => setDate(e.target.value)} style={{ width: '100%', fontSize: '0.82rem' }} />
                  </div>
                  <div>
                    <label className="form-label" style={{ fontSize: '0.74rem' }}>Branch</label>
                    <select className="form-input" value={branchId} onChange={(e) => setBranchId(e.target.value)} style={{ width: '100%', fontSize: '0.82rem' }}>
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>{b.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.55rem' }}>
                  <div>
                    <label className="form-label" style={{ fontSize: '0.74rem' }}>Salesperson</label>
                    <input
                      type="text"
                      list="ne-salesperson-list"
                      className="form-input"
                      value={salespersonName}
                      onChange={(e) => setSalespersonName(e.target.value)}
                      style={{ width: '100%', fontSize: '0.82rem' }}
                    />
                    <datalist id="ne-salesperson-list">
                      {users.map((u) => <option key={u.id} value={u.name} />)}
                    </datalist>
                  </div>
                  <div>
                    <label className="form-label" style={{ fontSize: '0.74rem' }}>Payment Method Label</label>
                    <select className="form-input" value={preferredPaymentMethod} onChange={(e) => setPreferredPaymentMethod(e.target.value)} style={{ width: '100%', fontSize: '0.82rem' }}>
                      <option value="Cash">Cash</option>
                      <option value="bKash">bKash</option>
                      <option value="Nagad">Nagad</option>
                      <option value="Bank">Bank Transfer</option>
                      <option value="Card">Card</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="form-label" style={{ fontSize: '0.74rem' }}>Delivery Information / Shipping Address</label>
                  <input type="text" className="form-input" value={deliveryInfo || shippingAddress} onChange={(e) => { setDeliveryInfo(e.target.value); setShippingAddress(e.target.value); }} placeholder="Courier / pickup / delivery address" style={{ width: '100%', fontSize: '0.82rem' }} />
                </div>
              </div>
            </div>

            {/* 2. Product Items Editor (POS-Style) */}
            <div style={{ padding: '0.95rem', borderRadius: '12px', background: '#FFFFFF', border: '1.5px solid #E2E8F0' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.65rem', marginBottom: '0.75rem' }}>
                <div style={{ fontWeight: 800, fontSize: '0.86rem', color: '#002B5B', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <Package size={16} color="#008CFF" /> Invoice Products & Serial Numbers ({items.length})
                </div>

                {/* Add Product Search */}
                <div style={{ position: 'relative', flex: '1 1 250px', maxWidth: '380px' }}>
                  <Search size={14} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    className="form-input"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Add product by name, SKU, or brand..."
                    style={{ paddingLeft: '32px', width: '100%', fontSize: '0.8rem' }}
                  />
                  {searchableProducts.length > 0 && (
                    <div
                      style={{
                        position: 'absolute',
                        top: '100%',
                        left: 0,
                        right: 0,
                        zIndex: 40,
                        background: '#FFFFFF',
                        border: '1px solid #CBD5E1',
                        borderRadius: '10px',
                        boxShadow: '0 14px 32px rgba(0,43,91,0.18)',
                        marginTop: '4px',
                        maxHeight: '240px',
                        overflowY: 'auto',
                      }}
                    >
                      {searchableProducts.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => handleAddProduct(p)}
                          style={{
                            width: '100%',
                            textAlign: 'left',
                            padding: '0.55rem 0.75rem',
                            border: 'none',
                            borderBottom: '1px solid #F1F5F9',
                            background: '#FFFFFF',
                            cursor: 'pointer',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '0.5rem',
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: 700, fontSize: '0.8rem', color: '#002B5B' }}>{p.name}</div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>SKU: {p.sku} · Stock: {p.currentStock}</div>
                          </div>
                          <span style={{ fontWeight: 800, fontSize: '0.78rem', color: '#008CFF', whiteSpace: 'nowrap' }}>
                            + ৳{Number(p.retailPrice).toLocaleString()}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Editable Line Items */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                {items.map((item, idx) => {
                  const prod = products.find((p) => p.id === item.productId);
                  const lineTotal = Math.max(0, Number(item.unitPrice) * Number(item.quantity) - Number(item.discount || 0));
                  const availSerials = serials.filter(
                    (s) =>
                      s.productId === item.productId &&
                      (s.status === 'AVAILABLE' || s.saleInvoiceId === sale.id) &&
                      !(item.serialNumbers || []).includes(s.serialNumber)
                  );

                  return (
                    <div
                      key={`${item.productId || 'custom'}-${idx}`}
                      style={{
                        padding: '0.75rem',
                        borderRadius: '10px',
                        background: '#F8FAFC',
                        border: '1px solid #E2E8F0',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.55rem',
                      }}
                    >
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: '0.55rem', alignItems: 'end' }}>
                        <div style={{ gridColumn: 'span 2 / span 2' }}>
                          <div style={{ fontWeight: 800, fontSize: '0.84rem', color: '#002B5B' }}>{item.productName}</div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            SKU: {item.sku} {prod ? `· Catalog Stock: ${prod.currentStock}` : ''}
                          </div>
                        </div>

                        <div>
                          <label style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)' }}>Qty</label>
                          <input
                            type="number"
                            min={1}
                            className="form-input"
                            value={item.quantity}
                            onChange={(e) => handleUpdateItem(idx, { quantity: Math.max(1, Number(e.target.value || 1)) })}
                            style={{ width: '100%', fontSize: '0.82rem', fontWeight: 700 }}
                          />
                        </div>

                        <div>
                          <label style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)' }}>Unit Price (৳)</label>
                          <input
                            type="number"
                            min={0}
                            className="form-input"
                            value={item.unitPrice}
                            onChange={(e) => handleUpdateItem(idx, { unitPrice: Math.max(0, Number(e.target.value || 0)) })}
                            style={{ width: '100%', fontSize: '0.82rem' }}
                          />
                        </div>

                        <div>
                          <label style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)' }}>Item Discount (৳)</label>
                          <input
                            type="number"
                            min={0}
                            className="form-input"
                            value={item.discount || 0}
                            onChange={(e) => handleUpdateItem(idx, { discount: Math.max(0, Number(e.target.value || 0)) })}
                            style={{ width: '100%', fontSize: '0.82rem' }}
                          />
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                          <div>
                            <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Line Total</div>
                            <div style={{ fontWeight: 800, color: '#002B5B', fontSize: '0.88rem' }}>৳{lineTotal.toLocaleString()}</div>
                          </div>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => handleRemoveItem(idx)}
                            title="Remove product from invoice"
                            style={{ color: '#DC2626', padding: '0.3rem' }}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>

                      {/* Serial Number Editor for Serialized Products */}
                      {(item.isSerialized || prod?.isSerialized || (item.serialNumbers && item.serialNumbers.length > 0)) && (
                        <div style={{ paddingTop: '0.45rem', borderTop: '1px dashed #CBD5E1', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.45rem', fontSize: '0.74rem' }}>
                          <span style={{ fontWeight: 700, color: '#002B5B' }}>
                            Serials ({(item.serialNumbers || []).length}/{item.quantity}):
                          </span>
                          {(item.serialNumbers || []).map((sn) => (
                            <span
                              key={sn}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                padding: '2px 7px',
                                borderRadius: '6px',
                                background: 'rgba(0, 140, 255, 0.12)',
                                color: '#002B5B',
                                fontFamily: 'monospace',
                                fontWeight: 700,
                              }}
                            >
                              {sn}
                              <button
                                type="button"
                                onClick={() => handleRemoveSerialFromItem(idx, sn)}
                                style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#DC2626', padding: 0, display: 'inline-flex' }}
                              >
                                <X size={12} />
                              </button>
                            </span>
                          ))}

                          {availSerials.length > 0 && (item.serialNumbers || []).length < item.quantity && (
                            <select
                              className="form-input"
                              defaultValue=""
                              onChange={(e) => {
                                if (e.target.value) {
                                  handleAddSerialToItem(idx, e.target.value);
                                  e.target.value = '';
                                }
                              }}
                              style={{ width: 'auto', fontSize: '0.72rem', padding: '0.2rem 0.5rem' }}
                            >
                              <option value="">+ Assign available serial...</option>
                              {availSerials.map((s) => (
                                <option key={s.id} value={s.serialNumber}>
                                  {s.serialNumber}
                                </option>
                              ))}
                            </select>
                          )}

                          {(item.serialNumbers || []).length < item.quantity && (
                            <input
                              type="text"
                              placeholder="+ Type serial & press Enter"
                              className="form-input"
                              style={{ width: '175px', fontSize: '0.72rem', padding: '0.2rem 0.45rem' }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  const val = (e.currentTarget.value || '').trim();
                                  if (val) {
                                    handleAddSerialToItem(idx, val);
                                    e.currentTarget.value = '';
                                  }
                                }
                              }}
                            />
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 3. Charges, Discounts, VAT & Live Calculation Preview */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '0.9rem' }}>
              <div style={{ padding: '0.9rem', borderRadius: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                <div style={{ fontWeight: 800, fontSize: '0.82rem', color: '#002B5B' }}>Discounts, VAT & Additional Charges</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.55rem' }}>
                  <div>
                    <label className="form-label" style={{ fontSize: '0.72rem' }}>Overall Discount (৳)</label>
                    <input type="number" min={0} className="form-input" value={overallDiscount} onChange={(e) => setOverallDiscount(Math.max(0, Number(e.target.value || 0)))} style={{ width: '100%' }} />
                  </div>
                  <div>
                    <label className="form-label" style={{ fontSize: '0.72rem' }}>VAT / Tax (%)</label>
                    <input type="number" min={0} max={100} step="0.5" className="form-input" value={vatPercent} onChange={(e) => setVatPercent(Math.max(0, Number(e.target.value || 0)))} style={{ width: '100%' }} />
                  </div>
                  <div>
                    <label className="form-label" style={{ fontSize: '0.72rem' }}>Delivery Charge (৳)</label>
                    <input type="number" min={0} className="form-input" value={deliveryCharge} onChange={(e) => setDeliveryCharge(Math.max(0, Number(e.target.value || 0)))} style={{ width: '100%' }} />
                  </div>
                  <div>
                    <label className="form-label" style={{ fontSize: '0.72rem' }}>Service / Other Charges (৳)</label>
                    <input type="number" min={0} className="form-input" value={serviceCharge + otherCharges} onChange={(e) => { setServiceCharge(Math.max(0, Number(e.target.value || 0))); setOtherCharges(0); }} style={{ width: '100%' }} />
                  </div>
                </div>
                <div>
                  <label className="form-label" style={{ fontSize: '0.72rem' }}>Notes / Remarks</label>
                  <textarea rows={2} className="form-input" value={notes} onChange={(e) => setNotes(e.target.value)} style={{ width: '100%', fontSize: '0.8rem' }} />
                </div>
              </div>

              {/* Live Calculation & Stock Delta Preview */}
              <div style={{ padding: '0.95rem', borderRadius: '12px', background: 'linear-gradient(180deg, rgba(0,140,255,0.06) 0%, #FFFFFF 100%)', border: '1.5px solid rgba(0,140,255,0.3)', display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.82rem' }}>
                <div style={{ fontWeight: 800, color: '#002B5B', marginBottom: '0.2rem' }}>Live Calculation Preview</div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Subtotal:</span>
                  <strong>৳{calc.subtotal.toLocaleString()}</strong>
                </div>
                {calc.overallDiscount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#DC2626' }}>
                    <span>Overall Discount:</span>
                    <strong>-৳{calc.overallDiscount.toLocaleString()}</strong>
                  </div>
                )}
                {calc.vatAmount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>VAT ({calc.vatPercent}%):</span>
                    <strong>+৳{calc.vatAmount.toLocaleString()}</strong>
                  </div>
                )}
                {calc.deliveryCharge + calc.serviceCharge + calc.otherCharges > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Additional Charges:</span>
                    <strong>+৳{(calc.deliveryCharge + calc.serviceCharge + calc.otherCharges).toLocaleString()}</strong>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.45rem 0', borderTop: '1.5px solid #CBD5E1', borderBottom: '1.5px solid #CBD5E1', fontSize: '0.96rem', fontWeight: 900, color: '#002B5B' }}>
                  <span>Revised Grand Total:</span>
                  <span>
                    <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', marginRight: '6px', textDecoration: 'line-through' }}>
                      ৳{Number(sale.grandTotal).toLocaleString()}
                    </span>
                    ৳{calc.grandTotal.toLocaleString()}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#047857', fontWeight: 700 }}>
                  <span>Preserved Net Paid:</span>
                  <span>৳{calc.netPaidAmount.toLocaleString()}</span>
                </div>
                {calc.excessPaidAmount > 0 ? (
                  <div style={{ padding: '0.5rem 0.65rem', borderRadius: '8px', background: 'rgba(245, 158, 11, 0.14)', border: '1px solid rgba(245, 158, 11, 0.4)', color: '#92400E', fontSize: '0.76rem', fontWeight: 700 }}>
                    Excess Customer Payment: ৳{calc.excessPaidAmount.toLocaleString()} — existing payments are preserved (no auto-refund). You can issue a Refund or Customer Credit from Payment History after saving.
                  </div>
                ) : (
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: calc.dueAmount > 0 ? '#D97706' : '#047857', fontWeight: 800 }}>
                    <span>Remaining Due:</span>
                    <span>৳{calc.dueAmount.toLocaleString()}</span>
                  </div>
                )}

                {stockDeltas.length > 0 && (
                  <div style={{ marginTop: '0.35rem', paddingTop: '0.45rem', borderTop: '1px dashed #CBD5E1', fontSize: '0.74rem' }}>
                    <div style={{ fontWeight: 800, color: '#002B5B', marginBottom: '0.2rem' }}>Automatic Stock Sync Preview:</div>
                    {stockDeltas.map((d) => (
                      <div key={d.productId} style={{ display: 'flex', justifyContent: 'space-between', color: d.delta > 0 ? '#DC2626' : '#047857' }}>
                        <span>{d.productName} ({d.previousQty} <ArrowRight size={10} style={{ display: 'inline' }} /> {d.updatedQty})</span>
                        <strong>{d.delta > 0 ? `-${d.delta} stock` : `+${Math.abs(d.delta)} returned`}</strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* 4. Mandatory Modification Reason */}
            <div style={{ padding: '0.9rem', borderRadius: '12px', background: 'rgba(245, 158, 11, 0.08)', border: '1px solid rgba(245, 158, 11, 0.35)' }}>
              <label className="form-label" style={{ fontWeight: 800, color: '#92400E', fontSize: '0.8rem' }}>
                Reason for Modification (Mandatory for Immutable Audit Trail) *
              </label>
              <input
                type="text"
                required
                className="form-input"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Corrected product quantity from 2 to 1 per customer request"
                style={{ width: '100%', background: '#FFFFFF' }}
              />
            </div>

            {stockShortages.length > 0 && (
              <div style={{ padding: '0.75rem 1rem', borderRadius: '10px', background: 'rgba(239, 68, 68, 0.1)', color: '#B91C1C', fontSize: '0.8rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <AlertTriangle size={16} />
                Insufficient inventory stock for additional quantity: {stockShortages.map((s) => `${s.productName} (Available ${s.available}, Need +${s.delta})`).join(', ')}.
              </div>
            )}

            {saveError && (
              <div style={{ padding: '0.75rem 1rem', borderRadius: '10px', background: 'rgba(239, 68, 68, 0.1)', color: '#B91C1C', fontSize: '0.82rem', fontWeight: 700 }}>
                {saveError}
              </div>
            )}
          </div>

          {/* Footer */}
          <div style={{ padding: '0.95rem 1.35rem', borderTop: '1px solid #E2E8F0', background: '#F8FAFC', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.65rem' }}>
            <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <CheckCircle2 size={14} color="#10B981" /> Atomic stock, serial & ledger sync enabled
            </span>
            <div style={{ display: 'flex', gap: '0.6rem' }}>
              <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={saving || items.length === 0 || !reason.trim() || stockShortages.length > 0}
                style={{ fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
              >
                {saving ? <Loader2 size={15} className="spin-animation" /> : <Save size={15} />}
                {saving ? 'Applying Changes…' : 'Save Changes'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
