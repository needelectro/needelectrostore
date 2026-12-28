import React, { useState } from 'react';
import { Sale, SystemSettings } from '../../types';
import { Printer, X, Receipt, Download, Loader2 } from 'lucide-react';
import { NeedElectroLogo } from '../NeedElectroLogo';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { useERP } from '../../services/erpStore';
import { getInvoiceItemSpecs, formatWarrantyInfo, isLaptopItem } from '../../services/invoiceSpecsHelper';

interface A4InvoicePrintProps {
  sale: Sale;
  settings: SystemSettings;
  onClose: () => void;
  onSwitchToThermal?: () => void;
}

const safeArray = <T,>(val: any): T[] => {
  if (Array.isArray(val)) return val;
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      return [];
    }
  }
  return [];
};

export const A4InvoicePrint: React.FC<A4InvoicePrintProps> = ({ sale, settings, onClose, onSwitchToThermal }) => {
  const { products } = useERP();
  if (!sale) return null;

  const handlePrint = () => {
    window.print();
  };

  React.useEffect(() => {
    document.body.classList.add('is-printing-invoice');
    return () => {
      document.body.classList.remove('is-printing-invoice');
    };
  }, []);

  const rawDate = sale.createdAt || sale.date || new Date();
  const parsedDate = new Date(rawDate);
  const formattedDate = isNaN(parsedDate.getTime())
    ? new Date().toLocaleString('en-GB')
    : parsedDate.toLocaleString('en-GB', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });

  const safeSettings = settings || ({} as Partial<SystemSettings>);
  const items = safeArray<any>(sale.items);
  const payments = safeArray<any>(sale.payments);

  const subtotal = Number(sale.subtotal || 0);
  const overallDiscount = Number(sale.overallDiscount || 0);
  const vatAmount = Number(sale.vatAmount || 0);
  const vatPercent = Number(sale.vatPercent || 0);
  const grandTotal = Number(sale.grandTotal || (subtotal - overallDiscount + vatAmount));
  const paidAmount = Number(sale.paidAmount || 0);
  const dueAmount = Number(sale.dueAmount !== undefined ? sale.dueAmount : Math.max(0, grandTotal - paidAmount));

  // Ensure payment breakdown amounts accurately reflect the actual paidAmount
  let paymentMethodsText = paidAmount > 0 ? 'Direct Cash' : 'Unpaid (Due)';
  if (paidAmount <= 0) {
    paymentMethodsText = 'Unpaid (Due)';
  } else if (payments.length === 1) {
    const singleMethod = payments[0].method || 'Cash';
    const effectiveAmount = paidAmount > 0 ? paidAmount : Number(payments[0].amount || 0);
    paymentMethodsText = `${singleMethod} (৳${effectiveAmount.toLocaleString()})`;
  } else if (payments.length > 1) {
    const paymentsSum = payments.reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0);
    const diff = paidAmount - paymentsSum;
    paymentMethodsText = payments.map((p: any, idx: number) => {
      const adjustedAmount = idx === 0 ? Number(p.amount || 0) + diff : Number(p.amount || 0);
      return `${p.method || 'Payment'} (৳${adjustedAmount.toLocaleString()})`;
    }).join(', ');
  } else if (paidAmount > 0) {
    paymentMethodsText = `Cash (৳${paidAmount.toLocaleString()})`;
  }

  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);

  const handleDownloadPDF = async () => {
    const element = document.getElementById('printable-a4-invoice');
    if (!element) return;

    setIsGeneratingPDF(true);
    try {
      const canvas = await html2canvas(element, {
        scale: 2, // Crisp 300 DPI equivalent
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff',
        scrollX: 0,
        scrollY: 0,
        onclone: (clonedDoc) => {
          const clonedElement = clonedDoc.getElementById('printable-a4-invoice');
          if (clonedElement) {
            clonedElement.style.boxShadow = 'none';
            clonedElement.style.borderRadius = '0';
            clonedElement.style.margin = '0 auto';
            clonedElement.style.width = '210mm';
            clonedElement.style.maxWidth = '210mm';
          }
        },
      });

      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
        compress: true,
      });

      const pdfWidth = 210;
      const pdfHeight = 297;
      const imgProps = pdf.getImageProperties(imgData);
      const calculatedHeight = (imgProps.height * pdfWidth) / imgProps.width;

      if (calculatedHeight <= pdfHeight) {
        pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, calculatedHeight, undefined, 'FAST');
      } else {
        let heightLeft = calculatedHeight;
        let position = 0;

        pdf.addImage(imgData, 'PNG', 0, position, pdfWidth, calculatedHeight, undefined, 'FAST');
        heightLeft -= pdfHeight;

        while (heightLeft > 1) {
          position -= pdfHeight;
          pdf.addPage();
          pdf.addImage(imgData, 'PNG', 0, position, pdfWidth, calculatedHeight, undefined, 'FAST');
          heightLeft -= pdfHeight;
        }
      }

      const safeInvoiceNumber = (sale.invoiceNumber || 'INV-DRAFT').replace(/[^a-zA-Z0-9-_]/g, '_');
      pdf.save(`NEED-ELECTRO-Invoice-${safeInvoiceNumber}.pdf`);
    } catch (error) {
      console.error('Failed to generate PDF:', error);
      alert('Failed to generate PDF directly. Please use the Print / Save PDF option.');
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  return (
    <div className="modal-overlay print-active-modal" style={{ zIndex: 9999 }}>
      <div className="modal-content modal-content-xl">
        <div className="modal-header no-print">
          <div className="modal-title" style={{ fontWeight: 700, fontSize: '1.1rem' }}>
            <Printer size={20} className="text-primary" />
            Official A4 Invoice Preview — {sale.invoiceNumber || 'INV-DRAFT'}
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <button 
              className="btn btn-success btn-sm" 
              onClick={handleDownloadPDF} 
              disabled={isGeneratingPDF}
              style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
              title="Directly download high-quality A4 PDF invoice"
            >
              {isGeneratingPDF ? (
                <>
                  <Loader2 size={16} className="animate-spin" /> Generating PDF...
                </>
              ) : (
                <>
                  <Download size={16} /> Download PDF
                </>
              )}
            </button>
            <button className="btn btn-primary btn-sm" onClick={handlePrint} style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              <Printer size={16} /> Print / Save PDF
            </button>
            {onSwitchToThermal && (
              <button 
                className="btn btn-secondary btn-sm" 
                onClick={onSwitchToThermal}
                title="Switch to 80mm Thermal Receipt format"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
              >
                <Receipt size={15} /> 80mm Receipt
              </button>
            )}
            <button className="btn btn-secondary btn-sm" onClick={onClose} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              <X size={16} /> Close
            </button>
          </div>
        </div>

        <div className="modal-body a4-preview-body">
          {/* Printable Sheet */}
          <div className="a4-print-document" id="printable-a4-invoice">
            {/* Watermark Background — Full Page Logo */}
            <div 
              className="a4-watermark-overlay" 
              aria-hidden="true"
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                width: '100%',
                height: '100%',
                pointerEvents: 'none',
                zIndex: 0,
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                userSelect: 'none'
              }}
            >
              <img 
                src="/logo-transparent.png" 
                alt="NEED ELECTRO Watermark" 
                style={{ width: '55%', height: 'auto', display: 'block', opacity: 0.10 }}
              />
            </div>

            {/* Header */}
            <div className="a4-header" style={{ position: 'relative', zIndex: 1 }}>
              <div className="a4-logo-group">
                <NeedElectroLogo 
                  variant="master-image"
                  size="lg" 
                  theme="light" 
                  showSisterConcern={false} 
                />

                <div className="a4-company-details">
                  <p><strong>Main Branch Moulvibazar:</strong> {safeSettings.address || 'MR Plaza, Shop No: 4, Kusumbag, Moulvibazar, Sylhet, Bangladesh'}</p>
                  <p>Hotline: <strong>{safeSettings.phone || '+880 1733-983752'}</strong> | Email: <strong>info.needelectro@gmail.com</strong></p>
                </div>
              </div>

              <div className="a4-invoice-meta">
                <div className="a4-invoice-badge">
                  {sale.saleType === 'EMI' ? 'EMI INVOICE' : 'TAX INVOICE'}
                </div>
                <div className="a4-meta-table">
                  <p><strong>Invoice No:</strong> {sale.invoiceNumber}</p>
                  <p><strong>Date & Time:</strong> {formattedDate}</p>
                  <p><strong>Salesperson:</strong> {sale.salespersonName || 'Amdadur Rahman'}</p>
                  {sale.emiAccountId && <p><strong style={{ color: '#0284c7' }}>EMI Account:</strong> Linked</p>}
                </div>
              </div>
            </div>

            {/* Bill To Info */}
            <div className="a4-party-details" style={{ position: 'relative', zIndex: 1 }}>
              <div className="a4-bill-to">
                <h4>Customer Information (ক্রেতার বিবরণ)</h4>
                <p style={{ fontSize: '13px', fontWeight: 800, color: '#000000', margin: '2px 0' }}>{sale.customerName || 'Walking Customer'}</p>
                <p>Phone: <strong>{sale.customerPhone || 'N/A'}</strong></p>
                <p>Address: <strong>{sale.customerAddress || (sale as any).customer?.address || 'Moulvibazar, Sylhet'}</strong></p>
                <p>Account Status: <strong>Registered Commercial Customer</strong></p>
              </div>
              <div className="a4-bill-to" style={{ maxWidth: '300px' }}>
                <h4>Payment Mode & Status</h4>
                <p>Sale Type: <strong>{sale.saleType || 'REGULAR'} SALE</strong></p>
                <p>Payment Method: <strong>{paymentMethodsText}</strong></p>
                <p>Payment Status: <strong style={{ color: dueAmount === 0 ? '#16a34a' : '#c2410c' }}>{dueAmount === 0 ? 'FULLY PAID' : `DUE: ৳${dueAmount.toLocaleString()}`}</strong></p>
              </div>
            </div>

            {/* Products Table */}
            <table className="a4-items-table" style={{ position: 'relative', zIndex: 1 }}>
              <thead>
                <tr>
                  <th style={{ width: '5%', textAlign: 'center' }}>#</th>
                  <th style={{ width: '47%' }}>Item Description & Serial / IMEI</th>
                  <th style={{ width: '12%', textAlign: 'center' }}>Warranty</th>
                  <th style={{ width: '8%', textAlign: 'center' }}>Qty</th>
                  <th style={{ width: '14%', textAlign: 'right' }}>Unit Price</th>
                  <th style={{ width: '14%', textAlign: 'right' }}>Total (৳)</th>
                </tr>
              </thead>
              <tbody>
                {items.length > 0 ? (
                  items.map((item: any, idx: number) => {
                    let itemSerials: string[] = [];
                    if (Array.isArray(item.serialNumbers) && item.serialNumbers.length > 0) {
                      itemSerials = item.serialNumbers;
                    } else if (typeof item.serialNumbers === 'string' && item.serialNumbers.trim()) {
                      itemSerials = item.serialNumbers.split(',').map((s: string) => s.trim()).filter(Boolean);
                    } else if (Array.isArray(item.serials) && item.serials.length > 0) {
                      itemSerials = item.serials;
                    } else if (typeof item.serials === 'string' && item.serials.trim()) {
                      itemSerials = item.serials.split(',').map((s: string) => s.trim()).filter(Boolean);
                    } else if (item.serialNumber && typeof item.serialNumber === 'string' && item.serialNumber.trim()) {
                      itemSerials = [item.serialNumber.trim()];
                    } else if (item.serial && typeof item.serial === 'string' && item.serial.trim()) {
                      itemSerials = [item.serial.trim()];
                    }

                    const itemPrice = Number(item.unitPrice || item.price || item.rate || 0);
                    const itemQty = Number(item.quantity || item.qty || 1);
                    const itemTotal = Number(item.total || (itemPrice * itemQty) - Number(item.discount || 0));
                    const itemName = item.productName || item.name || item.title || 'Product Item';

                    const specs = getInvoiceItemSpecs(item, products);
                    const isLaptop = isLaptopItem(item, item.product || products?.find(p => p.id === item.productId || p.sku === item.sku));
                    const warrantyInfo = formatWarrantyInfo(item.warrantyMonths, sale.date || sale.createdAt);

                    return (
                      <tr key={item.id || idx}>
                        <td style={{ textAlign: 'center', fontWeight: 700 }}>{idx + 1}</td>
                        <td>
                          <div style={{ fontWeight: 700, color: '#000000', fontSize: '11.5px' }}>{itemName}</div>
                          <div style={{ fontSize: '10px', color: '#1e293b', marginTop: '1px' }}>
                            SKU: <strong>{item.sku || 'N/A'}</strong> | Category: <strong>{item.category || 'General'}</strong>
                          </div>

                          {/* Laptop & Device Product Specifications Section */}
                          {specs.length > 0 && (
                            <div style={{
                              marginTop: '4px',
                              padding: '4px 8px',
                              background: '#f8fafc',
                              border: '1px solid #cbd5e1',
                              borderRadius: '4px',
                              fontSize: '9.5px',
                              lineHeight: '1.4'
                            }}>
                              <div style={{
                                display: 'grid',
                                gridTemplateColumns: specs.length > 2 ? 'repeat(2, 1fr)' : '1fr',
                                gap: '2px 10px'
                              }}>
                                {specs.map((s, sIdx) => (
                                  <div key={sIdx} style={{ display: 'flex', alignItems: 'baseline', gap: '5px' }}>
                                    <span style={{ fontWeight: 800, color: '#002b5b', minWidth: '62px', fontSize: '8.5px', textTransform: 'uppercase', letterSpacing: '0.02em' }}>
                                      {s.label}:
                                    </span>
                                    <span style={{ color: '#0f172a', fontWeight: 600 }}>
                                      {s.value}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {itemSerials.length > 0 && (
                            <div style={{ marginTop: '3px', fontSize: '10.5px', color: '#002b5b', display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                              <span style={{ fontWeight: 800, background: '#e0f2fe', color: '#0369a1', padding: '1px 5px', borderRadius: '3px', fontSize: '9.5px', letterSpacing: '0.03em' }}>
                                S/N:
                              </span>
                              <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#0f172a' }}>
                                {itemSerials.join(', ')}
                              </span>
                            </div>
                          )}
                        </td>
                        <td style={{ textAlign: 'center', fontWeight: 600, fontSize: '10.5px' }}>
                          <div style={{ fontWeight: 700, color: '#0f172a' }}>{warrantyInfo.durationText}</div>
                          {warrantyInfo.expiryText && (
                            <div style={{ fontSize: '9px', color: '#0369a1', marginTop: '2px', fontWeight: 600 }}>
                              Until: {warrantyInfo.expiryText}
                            </div>
                          )}
                        </td>
                        <td style={{ textAlign: 'center', fontWeight: 700 }}>{itemQty}</td>
                        <td style={{ textAlign: 'right', fontWeight: 600 }}>৳{itemPrice.toLocaleString()}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>৳{itemTotal.toLocaleString()}</td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '16px', color: '#64748b' }}>
                      Invoice details recorded. No line items attached.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>

            {/* Summary & Totals */}
            <div className="a4-totals-section" style={{ position: 'relative', zIndex: 1 }}>
              <div style={{ flex: 1, fontSize: '10px', color: '#1e293b', lineHeight: '1.4', paddingRight: '12px' }}>
                <h5 style={{ fontWeight: 800, textTransform: 'uppercase', marginBottom: '4px', color: '#000000', fontSize: '10.5px', letterSpacing: '0.02em' }}>
                  NEED ELECTRO WARRANTY TERMS
                </h5>
                <ol style={{ paddingLeft: '14px', margin: 0, fontSize: '9px', lineHeight: '1.38', color: '#0f172a' }}>
                  <li>Warranty is valid only with the original invoice.</li>
                  <li>Warranty covers manufacturing defects only.</li>
                  <li>Physical damage, liquid damage, burn damage, and accidental damage are not covered.</li>
                  <li>Warranty will be void if the product is repaired or modified by unauthorized persons.</li>
                  <li>Broken or removed warranty stickers/seals will void the warranty.</li>
                  <li>Software issues, viruses, and data loss are not covered.</li>
                  <li>Warranty service may include repair or replacement subject to product inspection.</li>
                  <li>NEED ELECTRO reserves the right to accept or reject any warranty claim after technical assessment.</li>
                  <li>Customer will pay delivery fee of warrenty support.</li>
                </ol>
                <div style={{ marginTop: '5px', fontWeight: 800, fontSize: '10px', color: '#000000' }}>
                  Thank you for choosing NEED ELECTRO.
                </div>
              </div>

              <div style={{ width: '250px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', borderBottom: '1px solid #cbd5e1' }}>
                  <span>Subtotal:</span>
                  <strong>৳{subtotal.toLocaleString()}</strong>
                </div>
                {overallDiscount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', borderBottom: '1px solid #cbd5e1' }}>
                    <span>Discount:</span>
                    <strong style={{ color: '#dc2626' }}>-৳{overallDiscount.toLocaleString()}</strong>
                  </div>
                )}
                {vatAmount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', borderBottom: '1px solid #cbd5e1' }}>
                    <span>VAT ({vatPercent}%):</span>
                    <span>৳{vatAmount.toLocaleString()}</span>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 8px', background: '#f8fafc', borderTop: '2px solid #0284c7', borderBottom: '2px solid #0284c7', fontSize: '14px', fontWeight: 800, color: '#002B5B' }}>
                  <span>Grand Total:</span>
                  <span>৳{grandTotal.toLocaleString()}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0' }}>
                  <span>Paid Amount:</span>
                  <strong>৳{paidAmount.toLocaleString()}</strong>
                </div>
                {dueAmount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', color: '#c2410c', fontWeight: 800 }}>
                    <span>Due Balance:</span>
                    <strong>৳{dueAmount.toLocaleString()}</strong>
                  </div>
                )}
              </div>
            </div>

            {/* Signature Blocks */}
            <div className="a4-signatures" style={{ position: 'relative', zIndex: 1 }}>
              <div className="a4-signature-box">
                Customer Signature
              </div>
              <div className="a4-signature-box">
                Prepared By: {sale.salespersonName || 'Amdadur Rahman'}
              </div>
              <div className="a4-signature-box">
                Authorized NEED ELECTRO
              </div>
            </div>

            {/* Thank you footnote & Services List from Business Card */}
            <div style={{ position: 'relative', zIndex: 1, marginTop: '18px', paddingTop: '8px', borderTop: '1px dashed #94a3b8', textAlign: 'center', fontSize: '10px', color: '#1e293b' }}>
              <div style={{ fontWeight: 800, color: '#0284c7', marginBottom: '3px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Our Core Services (আমাদের সেবাসমূহ)
              </div>
              <div style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: '6px 14px', color: '#000000', fontWeight: 600 }}>
                <span>💻 Laptops, Computers, CCTV, Computer Accessories</span>
                <span>📱 Mobile App & Website Development</span>
                <span>🏠 Complete electrical work of the house</span>
                <span>💡 Safe and modern smart electric solutions</span>
                <span>📹 CCTV camera installation and setup services</span>
              </div>
              <div style={{ marginTop: '5px', color: '#334155', fontSize: '9.5px', fontWeight: 600 }}>
                MR Plaza, Shop No: 4, Kusumbag, Moulvibazar • Hotline: 01733-983752 • Email: info.needelectro@gmail.com
              </div>
              
              {/* Mandatory Software Development Credit */}
              <div 
                className="a4-software-dev-credit"
                style={{
                  marginTop: '8px',
                  paddingTop: '6px',
                  borderTop: '1px dashed #cbd5e1',
                  textAlign: 'center',
                  fontSize: '10.5px',
                  fontWeight: 700,
                  color: '#64748b',
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase'
                }}
              >
                Software Developed By AMDADS GROUP
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
