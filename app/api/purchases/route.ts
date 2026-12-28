// NEED ELECTRO ERP — Purchase Procurement Route Handler (Ultra-Fast Atomic PostgreSQL Transaction)
// Uses direct pg over Hyperdrive to stay well under Cloudflare Workers Free 10ms CPU limit.
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, hasPermission } from '@/lib/auth';
import { withPgClient, withPgTransaction } from '@/lib/pgDirect';
import type { Client } from 'pg';

export const dynamic = 'force-dynamic';

function mapPurchaseRow(row: any, items: any[]) {
  return {
    id: row.id,
    invoiceNumber: row.invoice_number,
    supplierId: row.supplier_id,
    supplierName: row.supplier_name,
    branchId: row.branch_id,
    date: row.date instanceof Date ? row.date.toISOString().split('T')[0] : String(row.date).split('T')[0],
    status: row.status,
    subtotal: Number(row.subtotal || 0),
    discount: Number(row.discount || 0),
    tax: Number(row.tax || 0),
    total: Number(row.total || 0),
    paidAmount: Number(row.paid_amount || 0),
    dueAmount: Number(row.due_amount || 0),
    paymentMethod: row.payment_method,
    notes: row.notes,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    items: items.map((it) => ({
      id: it.id,
      purchaseId: it.purchase_id,
      productId: it.product_id,
      productName: it.product_name,
      quantity: Number(it.quantity || 0),
      costPrice: Number(it.cost_price || 0),
      subtotal: Number(it.subtotal || 0),
      serialNumbers: Array.isArray(it.serial_numbers) ? it.serial_numbers : [],
    })),
  };
}

async function resolveFinancialAccountPg(
  client: Client,
  accountId?: string | null,
  paymentMethod?: string | null
) {
  if (accountId) {
    const explicit = await client.query(
      `SELECT id, name, type, balance FROM financial_accounts WHERE id = $1 LIMIT 1`,
      [accountId]
    );
    if (explicit.rows[0]) return explicit.rows[0];
  }

  const allRes = await client.query(
    `SELECT id, name, type, balance FROM financial_accounts WHERE is_active = true ORDER BY name ASC`
  );
  const accounts = allRes.rows;
  if (accounts.length === 0) return null;

  const method = (paymentMethod || 'cash').toLowerCase().trim();
  if (method.includes('bkash')) {
    const match = accounts.find((a) => a.id.includes('bkash') || a.name.toLowerCase().includes('bkash'));
    if (match) return match;
  }
  if (method.includes('nagad')) {
    const match = accounts.find((a) => a.id.includes('nagad') || a.name.toLowerCase().includes('nagad'));
    if (match) return match;
  }
  if (method.includes('rocket')) {
    const match = accounts.find((a) => a.id.includes('rocket') || a.name.toLowerCase().includes('rocket'));
    if (match) return match;
  }
  if (
    method.includes('bank') ||
    method.includes('card') ||
    method.includes('cheque') ||
    method.includes('ebl') ||
    method.includes('pubali')
  ) {
    const match = accounts.find((a) => a.type === 'BANK');
    if (match) return match;
  }

  return accounts.find((a) => a.id === 'acc-1' || a.type === 'CASH') || accounts[0];
}

export async function GET(req: NextRequest) {
  const user = await requireAuth(req);
  if (user instanceof NextResponse) return user;

  try {
    const purchases = await withPgClient(async (client) => {
      const purRes = await client.query(
        `SELECT * FROM purchases ORDER BY date DESC, created_at DESC LIMIT 200`
      );
      if (purRes.rows.length === 0) return [];

      const ids = purRes.rows.map((r) => r.id);
      const itemsRes = await client.query(
        `SELECT * FROM purchase_items WHERE purchase_id = ANY($1::text[])`,
        [ids]
      );

      const itemsByPurchase = new Map<string, any[]>();
      for (const it of itemsRes.rows) {
        const list = itemsByPurchase.get(it.purchase_id) || [];
        list.push(it);
        itemsByPurchase.set(it.purchase_id, list);
      }

      return purRes.rows.map((row) => mapPurchaseRow(row, itemsByPurchase.get(row.id) || []));
    });

    return NextResponse.json(
      { success: true, data: purchases },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    console.error('Purchases list error:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const user = await requireAuth(req);
  if (user instanceof NextResponse) return user;

  if (!hasPermission(user, 'purchases', 'create') && user.role !== 'SUPER_ADMIN') {
    return NextResponse.json({ success: false, error: 'Access denied to purchase creation' }, { status: 403 });
  }

  try {
    const payload = await req.json();
    const {
      supplierId,
      supplierName,
      branchId,
      items,
      discount,
      tax,
      paidAmount,
      paymentMethod,
      notes,
      accountId,
      depositAccountId,
    } = payload;

    if (!supplierId || !items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Supplier and at least one product item are required.' },
        { status: 400 }
      );
    }

    // Validate all line items server-side
    const normalizedItems: Array<{
      productId: string;
      productName: string;
      quantity: number;
      costPrice: number;
      serialNumbers: string[];
    }> = [];

    for (const rawItem of items) {
      const qty = Math.floor(Number(rawItem.quantity || 0));
      const cost = Number(rawItem.costPrice || 0);
      if (!rawItem.productId) {
        return NextResponse.json({ success: false, error: 'Each purchase item must have a valid product.' }, { status: 400 });
      }
      if (!Number.isFinite(qty) || qty <= 0) {
        return NextResponse.json({ success: false, error: 'Purchase item quantity must be greater than 0.' }, { status: 400 });
      }
      if (!Number.isFinite(cost) || cost < 0) {
        return NextResponse.json({ success: false, error: 'Purchase unit cost cannot be negative.' }, { status: 400 });
      }

      const rawSerials = Array.isArray(rawItem.serialNumbers)
        ? rawItem.serialNumbers
        : Array.isArray(rawItem.serials)
        ? rawItem.serials
        : [];
      const cleanSerials = rawSerials
        .map((s: any) => (typeof s === 'string' ? s.trim() : ''))
        .filter(Boolean);

      normalizedItems.push({
        productId: String(rawItem.productId),
        productName: String(rawItem.productName || ''),
        quantity: qty,
        costPrice: cost,
        serialNumbers: cleanSerials,
      });
    }

    // Authoritative server-side total calculation
    const calculatedSubtotal = normalizedItems.reduce(
      (sum, it) => sum + it.costPrice * it.quantity,
      0
    );
    const calculatedDiscount = Math.max(0, Number(discount || 0));
    const calculatedTax = Math.max(0, Number(tax || 0));
    const finalTotal = Math.max(0, calculatedSubtotal - calculatedDiscount + calculatedTax);
    const finalPaid = Math.min(finalTotal, Math.max(0, Number(paidAmount || 0)));
    const finalDue = Math.max(0, finalTotal - finalPaid);
    const purchaseStatus =
      finalDue === 0 ? 'Paid' : finalPaid > 0 ? 'Partially Paid' : 'Due';

    const now = new Date();
    const nowMs = now.getTime();
    const randSuffix = Math.random().toString(36).substring(2, 6);
    const purchaseId = `pur-${nowMs}-${randSuffix}`;
    const invoiceNumber = `PUR-INV-${String(nowMs).slice(-6)}-${randSuffix.toUpperCase()}`;

    const result = await withPgTransaction(async (client) => {
      // Verify supplier exists
      const supRes = await client.query(
        `SELECT id, name, company, current_payable FROM suppliers WHERE id = $1 LIMIT 1`,
        [supplierId]
      );
      const supplierRow = supRes.rows[0];
      if (!supplierRow) {
        throw new Error('Selected supplier does not exist.');
      }
      const finalSupplierName = supplierName || supplierRow.company || supplierRow.name;

      // Resolve valid branchId (fallback to user's branch or first active branch)
      let resolvedBranchId = branchId || user.branchId || 'branch-main-1';
      const branchRes = await client.query(
        `SELECT id FROM branches WHERE id = $1 LIMIT 1`,
        [resolvedBranchId]
      );
      if (!branchRes.rows[0]) {
        const firstBranch = await client.query(
          `SELECT id FROM branches ORDER BY is_warehouse ASC, created_at ASC LIMIT 1`
        );
        if (!firstBranch.rows[0]) {
          throw new Error('No branch or warehouse configured in database.');
        }
        resolvedBranchId = firstBranch.rows[0].id;
      }

      // Duplicate submission protection (identical supplier + total within last 15 seconds)
      const dupCheck = await client.query(
        `
        SELECT p.*
        FROM purchases p
        WHERE p.supplier_id = $1
          AND p.total = $2
          AND p.paid_amount = $3
          AND p.created_at >= NOW() - INTERVAL '15 seconds'
        ORDER BY p.created_at DESC
        LIMIT 1
        `,
        [supplierId, finalTotal, finalPaid]
      );
      if (dupCheck.rows[0]) {
        const dupItems = await client.query(
          `SELECT * FROM purchase_items WHERE purchase_id = $1`,
          [dupCheck.rows[0].id]
        );
        return { purchase: mapPurchaseRow(dupCheck.rows[0], dupItems.rows), isDuplicate: true };
      }

      // 1. Create Purchase Record
      const purInsert = await client.query(
        `
        INSERT INTO purchases (
          id, invoice_number, supplier_id, supplier_name, branch_id,
          date, status, subtotal, discount, tax, total,
          paid_amount, due_amount, payment_method, notes, created_at
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
        RETURNING *
        `,
        [
          purchaseId,
          invoiceNumber,
          supplierId,
          finalSupplierName,
          resolvedBranchId,
          now,
          purchaseStatus,
          calculatedSubtotal,
          calculatedDiscount,
          calculatedTax,
          finalTotal,
          finalPaid,
          finalDue,
          paymentMethod || 'Cash',
          notes || null,
          now,
        ]
      );
      const createdPurchase = purInsert.rows[0];
      const createdItems: any[] = [];

      // 2. Create Purchase Items & Atomically Increment Stock + Record Movements
      for (let i = 0; i < normalizedItems.length; i++) {
        const item = normalizedItems[i];
        const prodRes = await client.query(
          `SELECT id, name, current_stock, is_serialized FROM products WHERE id = $1 FOR UPDATE`,
          [item.productId]
        );
        const product = prodRes.rows[0];
        if (!product) {
          throw new Error(`Product not found for ID: ${item.productId}`);
        }

        const prodName = item.productName || product.name;
        const itemSubtotal = item.costPrice * item.quantity;
        const itemId = `pitem-${nowMs}-${i}-${Math.random().toString(36).substring(2, 6)}`;

        const piInsert = await client.query(
          `
          INSERT INTO purchase_items (
            id, purchase_id, product_id, product_name, quantity, cost_price, subtotal, serial_numbers
          )
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)
          RETURNING *
          `,
          [
            itemId,
            purchaseId,
            product.id,
            prodName,
            item.quantity,
            item.costPrice,
            itemSubtotal,
            JSON.stringify(item.serialNumbers),
          ]
        );
        createdItems.push(piInsert.rows[0]);

        const openingStock = Number(product.current_stock || 0);
        const closingStock = openingStock + item.quantity;

        // Increment Product Stock and update latest cost & purchase prices
        await client.query(
          `
          UPDATE products
          SET current_stock = $1,
              cost_price = $2,
              purchase_price = $2,
              status = CASE WHEN status = 'OUT_OF_STOCK' THEN 'ACTIVE' ELSE status END,
              updated_at = $3
          WHERE id = $4
          `,
          [closingStock, item.costPrice, now, product.id]
        );

        // Insert/Update Serials if serialized and serials supplied
        if (product.is_serialized && item.serialNumbers.length > 0) {
          for (let sIdx = 0; sIdx < item.serialNumbers.length; sIdx++) {
            const sn = item.serialNumbers[sIdx];
            const snId = `sn-${nowMs}-${i}-${sIdx}-${Math.random().toString(36).substring(2, 5)}`;
            await client.query(
              `
              INSERT INTO product_serials (
                id, serial_number, product_id, branch_id, status,
                purchase_id, purchase_date, supplier_id, purchase_cost
              )
              VALUES ($1,$2,$3,$4,'AVAILABLE',$5,$6,$7,$8)
              ON CONFLICT (serial_number) DO UPDATE SET
                status = 'AVAILABLE',
                purchase_id = EXCLUDED.purchase_id,
                purchase_date = EXCLUDED.purchase_date,
                supplier_id = EXCLUDED.supplier_id,
                purchase_cost = EXCLUDED.purchase_cost,
                branch_id = EXCLUDED.branch_id
              `,
              [snId, sn, product.id, resolvedBranchId, purchaseId, now, supplierId, item.costPrice]
            );
          }
        }

        // Record Inventory Stock Inflow Movement
        const itxId = `itx-${nowMs}-${i}-${Math.random().toString(36).substring(2, 5)}`;
        const itxNum = `ITX-PUR-${String(nowMs).slice(-6)}-${i + 1}-${Math.random().toString(36).substring(2, 4).toUpperCase()}`;
        await client.query(
          `
          INSERT INTO inventory_transactions (
            id, transaction_number, date, type, product_id, product_name,
            branch_id, quantity, unit_cost, total_value, opening_stock, closing_stock,
            reference_type, reference_id, serial_numbers, notes, created_by
          )
          VALUES ($1,$2,$3,'PURCHASE_IN',$4,$5,$6,$7,$8,$9,$10,$11,'PURCHASE',$12,$13::jsonb,$14,$15)
          `,
          [
            itxId,
            itxNum,
            now,
            product.id,
            prodName,
            resolvedBranchId,
            item.quantity,
            item.costPrice,
            itemSubtotal,
            openingStock,
            closingStock,
            purchaseId,
            JSON.stringify(item.serialNumbers),
            `Purchased on invoice ${invoiceNumber}`,
            user.name,
          ]
        );
      }

      // 3. Update Supplier Payable Balance & Supplier Ledger Entry if Due > 0
      if (finalDue > 0) {
        const supUpdate = await client.query(
          `
          UPDATE suppliers
          SET current_payable = current_payable + $1
          WHERE id = $2
          RETURNING current_payable
          `,
          [finalDue, supplierId]
        );
        const newRunningPayable = Number(supUpdate.rows[0]?.current_payable ?? finalDue);

        await client.query(
          `
          INSERT INTO ledger_entries (
            id, date, party_type, party_id, reference_type, reference_number,
            description, debit, credit, running_balance, status,
            payment_method, performed_by, related_transaction_id, created_at
          )
          VALUES ($1,$2,'SUPPLIER',$3,'PURCHASE',$4,$5,0,$6,$7,'COMPLETED',$8,$9,$10,$2)
          `,
          [
            `led-sup-${nowMs}-${randSuffix}`,
            now,
            supplierId,
            invoiceNumber,
            `Payable for purchase invoice ${invoiceNumber} (Total: ৳${finalTotal}, Paid: ৳${finalPaid})`,
            finalDue,
            newRunningPayable,
            paymentMethod || 'Credit',
            user.name,
            purchaseId,
          ]
        );
      }

      // 4. Record Outflow & Deduct Financial Account ONLY for actual paidAmount > 0 (respecting credit purchases)
      if (finalPaid > 0) {
        const account = await resolveFinancialAccountPg(
          client,
          accountId || depositAccountId,
          paymentMethod || 'Cash'
        );
        if (account) {
          const accUpdate = await client.query(
            `
            UPDATE financial_accounts
            SET balance = balance - $1
            WHERE id = $2
            RETURNING balance
            `,
            [finalPaid, account.id]
          );
          const updatedAccBalance = Number(accUpdate.rows[0]?.balance ?? 0);

          await client.query(
            `
            INSERT INTO ledger_entries (
              id, date, party_type, party_id, reference_type, reference_number,
              description, debit, credit, running_balance, status,
              payment_method, performed_by, related_transaction_id, created_at
            )
            VALUES ($1,$2,'ACCOUNT',$3,'PURCHASE',$4,$5,0,$6,$7,'COMPLETED',$8,$9,$10,$2)
            `,
            [
              `led-acc-${nowMs}-${randSuffix}`,
              now,
              account.id,
              invoiceNumber,
              `Product Purchase [${invoiceNumber}] payment to ${finalSupplierName}`,
              finalPaid,
              updatedAccBalance,
              paymentMethod || (account.type === 'CASH' ? 'Cash' : account.type),
              user.name,
              purchaseId,
            ]
          );
        }
      }

      // 5. Audit Log
      await client.query(
        `
        INSERT INTO audit_logs (id, timestamp, user_id, user_name, action, module, record_id, details)
        VALUES ($1,$2,$3,$4,'PURCHASE_CREATED','PURCHASES',$5,$6)
        `,
        [
          `audit-${nowMs}-${randSuffix}`,
          now,
          user.id,
          user.name,
          purchaseId,
          `Purchase ${invoiceNumber} created from ${finalSupplierName}. Total: ৳${finalTotal}, Paid: ৳${finalPaid}, Due: ৳${finalDue}`,
        ]
      );

      return { purchase: mapPurchaseRow(createdPurchase, createdItems), isDuplicate: false };
    });

    return NextResponse.json({
      success: true,
      message: result.isDuplicate
        ? 'Duplicate purchase request prevented — existing record returned.'
        : 'Purchase created successfully and inventory updated.',
      purchase: result.purchase,
      isDuplicate: result.isDuplicate,
    });
  } catch (err: any) {
    console.error('Purchase creation error:', err);
    return NextResponse.json({ success: false, error: err.message || 'Purchase creation failed.' }, { status: 500 });
  }
}
