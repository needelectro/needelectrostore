import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useERP } from '../services/erpStore';
import {
  TrendingUp, TrendingDown, Wallet, ShoppingCart, AlertTriangle, CalendarClock,
  Boxes, Users, Wrench, Receipt, Building, ShieldCheck, ArrowRight,
  ChevronRight, RefreshCw, BarChart3, Truck, PackageSearch,
  SlidersHorizontal, ArrowUp, ArrowDown, RotateCcw, Eye, EyeOff,
  Activity, DollarSign, Plus, X, BookOpen
} from 'lucide-react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend
} from 'recharts';

interface DashboardModuleProps {
  onNavigate: (module: string, targetId?: string) => void;
}

type PerfTimeframe = '7D' | '30D' | '3M' | '6M' | '1Y';
type OverviewTab = 'sales' | 'inventory' | 'finance' | 'operations';
type ActivityFilter = 'ALL' | 'SALE' | 'PURCHASE' | 'PAYMENT' | 'STOCK' | 'CUSTOMER' | 'SERVICE';
type WidgetId = 'quickActions' | 'businessOverview' | 'recentActivities';

interface DashboardLayoutPrefs {
  order: WidgetId[];
  hidden: WidgetId[];
}

const DEFAULT_WIDGET_ORDER: WidgetId[] = ['quickActions', 'businessOverview', 'recentActivities'];

const WIDGET_LABELS: Record<WidgetId, string> = {
  quickActions: 'Quick Actions',
  businessOverview: 'Business Overview & Analytics',
  recentActivities: 'Recent Activities',
};

function formatCompactBDT(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 10000000) return `${sign}৳${(abs / 10000000).toFixed(1)}Cr`;
  if (abs >= 100000) return `${sign}৳${(abs / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}৳${(abs / 1000).toFixed(1)}k`;
  return `${sign}৳${Math.round(abs).toLocaleString()}`;
}

export const DashboardModule: React.FC<DashboardModuleProps> = ({ onNavigate }) => {
  const {
    sales,
    emiAccounts,
    emiPayments,
    products,
    customers,
    suppliers,
    expenses,
    services,
    warrantyClaims,
    branches,
    selectedBranch,
    financialAccounts,
    purchases,
    inventoryTransactions,
    currentUser,
    hasPermission,
    refreshFromDatabase,
  } = useERP();

  const [perfTimeframe, setPerfTimeframe] = useState<PerfTimeframe>('7D');
  const [overviewTab, setOverviewTab] = useState<OverviewTab>('sales');
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('ALL');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [layoutPrefs, setLayoutPrefs] = useState<DashboardLayoutPrefs>({
    order: DEFAULT_WIDGET_ORDER,
    hidden: [],
  });

  // Restore per-user dashboard widget preferences
  useEffect(() => {
    if (!currentUser?.id || typeof window === 'undefined') return;
    try {
      const saved = localStorage.getItem(`ne_erp_dashboard_prefs_${currentUser.id}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed?.order)) {
          const validOrder = parsed.order.filter((id: string): id is WidgetId =>
            DEFAULT_WIDGET_ORDER.includes(id as WidgetId)
          );
          const missing = DEFAULT_WIDGET_ORDER.filter((id) => !validOrder.includes(id));
          setLayoutPrefs({
            order: [...validOrder, ...missing],
            hidden: Array.isArray(parsed.hidden) ? parsed.hidden : [],
          });
        }
      }
    } catch {}
  }, [currentUser?.id]);

  const saveLayoutPrefs = useCallback(
    (next: DashboardLayoutPrefs) => {
      setLayoutPrefs(next);
      if (currentUser?.id && typeof window !== 'undefined') {
        try {
          localStorage.setItem(`ne_erp_dashboard_prefs_${currentUser.id}`, JSON.stringify(next));
        } catch {}
      }
    },
    [currentUser?.id]
  );

  const toggleWidget = (id: WidgetId) => {
    const isHidden = layoutPrefs.hidden.includes(id);
    saveLayoutPrefs({
      ...layoutPrefs,
      hidden: isHidden ? layoutPrefs.hidden.filter((w) => w !== id) : [...layoutPrefs.hidden, id],
    });
  };

  const moveWidget = (id: WidgetId, dir: -1 | 1) => {
    const idx = layoutPrefs.order.indexOf(id);
    const nextIdx = idx + dir;
    if (idx < 0 || nextIdx < 0 || nextIdx >= layoutPrefs.order.length) return;
    const nextOrder = [...layoutPrefs.order];
    [nextOrder[idx], nextOrder[nextIdx]] = [nextOrder[nextIdx], nextOrder[idx]];
    saveLayoutPrefs({ ...layoutPrefs, order: nextOrder });
  };

  const restoreDefaultLayout = () => {
    saveLayoutPrefs({ order: DEFAULT_WIDGET_ORDER, hidden: [] });
  };

  const handleRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await refreshFromDatabase();
    } finally {
      setIsRefreshing(false);
    }
  };

  // Date helpers
  const todayDate = useMemo(() => new Date(), []);
  const todayStr = todayDate.toISOString().split('T')[0];
  const yesterdayStr = useMemo(() => {
    const d = new Date(todayDate);
    d.setDate(d.getDate() - 1);
    return d.toISOString().split('T')[0];
  }, [todayDate]);
  const currentMonth = todayStr.substring(0, 7);

  // Strict RBAC flags (respects roles, direct permissions, and revoked permissions)
  const canSales = hasPermission('sales') || hasPermission('pos');
  const canProducts = hasPermission('products');
  const canInventory = hasPermission('inventory') || hasPermission('products');
  const canPurchases = hasPermission('purchases');
  const canCustomers = hasPermission('customers');
  const canSuppliers = hasPermission('suppliers');
  const canEmi = hasPermission('emi');
  const canService = hasPermission('service');
  const canWarranty = hasPermission('warranty');
  const canCash = hasPermission('cash_management');
  const canAccounting = hasPermission('accounting');
  const canLedgers = hasPermission('ledgers');
  const canExpenses = hasPermission('expenses');
  const canReports = hasPermission('reports');
  const canViewProfit = hasPermission('dashboard.view_profit') || canAccounting || canReports;

  // Exclude cancelled/void sales from revenue metrics
  const validSales = useMemo(
    () => sales.filter((s) => s.status !== 'VOID' && s.status !== 'CANCELLED' && s.status !== 'REFUNDED'),
    [sales]
  );

  // 1. Today's & Yesterday's Sales
  const todaySalesList = useMemo(
    () => validSales.filter((s) => s.date === todayStr || s.createdAt?.startsWith(todayStr)),
    [validSales, todayStr]
  );
  const yesterdaySalesList = useMemo(
    () => validSales.filter((s) => s.date === yesterdayStr || s.createdAt?.startsWith(yesterdayStr)),
    [validSales, yesterdayStr]
  );

  const todaySales = useMemo(
    () => todaySalesList.reduce((sum, s) => sum + (Number(s.grandTotal) || 0), 0),
    [todaySalesList]
  );
  const todayCollected = useMemo(
    () => todaySalesList.reduce((sum, s) => sum + (Number(s.paidAmount) || 0), 0),
    [todaySalesList]
  );
  const yesterdaySales = useMemo(
    () => yesterdaySalesList.reduce((sum, s) => sum + (Number(s.grandTotal) || 0), 0),
    [yesterdaySalesList]
  );
  // Show comparison indicator ONLY when supported by actual yesterday data (> 0)
  const todaySalesDelta =
    yesterdaySales > 0 ? Math.round(((todaySales - yesterdaySales) / yesterdaySales) * 100) : null;

  // 2. Monthly Revenue, COGS, Expenses & Net Profit
  const monthSalesList = useMemo(
    () => validSales.filter((s) => s.date?.startsWith(currentMonth) || s.createdAt?.startsWith(currentMonth)),
    [validSales, currentMonth]
  );
  const monthSales = useMemo(
    () => monthSalesList.reduce((sum, s) => sum + (Number(s.grandTotal) || 0), 0),
    [monthSalesList]
  );
  const monthExpenses = useMemo(
    () => expenses.filter((e) => e.date?.startsWith(currentMonth)).reduce((sum, e) => sum + (Number(e.amount) || 0), 0),
    [expenses, currentMonth]
  );
  const monthCOGS = useMemo(() => {
    return monthSalesList.reduce((sum, s) => {
      return (
        sum +
        (s.items || []).reduce((iSum, item) => {
          const prod = products.find((p) => p.id === item.productId);
          const unitCost = Number(prod?.costPrice || prod?.purchasePrice || 0);
          return iSum + unitCost * Number(item.quantity || 1);
        }, 0)
      );
    }, 0);
  }, [monthSalesList, products]);
  const monthNetProfit = Math.round(monthSales - monthCOGS - monthExpenses);

  // 3. Inventory & Stock Valuation (Real DB values)
  const totalAvailableUnits = useMemo(
    () => products.reduce((sum, p) => sum + Math.max(0, Number(p.currentStock || 0)), 0),
    [products]
  );
  const outOfStockProducts = useMemo(
    () => products.filter((p) => Number(p.currentStock || 0) <= 0),
    [products]
  );
  const lowStockProducts = useMemo(
    () =>
      products.filter((p) => {
        const stock = Number(p.currentStock || 0);
        const min = Number(p.minStock || 5);
        return stock > 0 && stock <= min;
      }),
    [products]
  );
  const totalStockCostValue = useMemo(
    () =>
      products.reduce(
        (sum, p) => sum + Math.max(0, Number(p.currentStock || 0)) * Number(p.costPrice || p.purchasePrice || 0),
        0
      ),
    [products]
  );
  const totalStockRetailValue = useMemo(
    () =>
      products.reduce(
        (sum, p) => sum + Math.max(0, Number(p.currentStock || 0)) * Number(p.retailPrice || 0),
        0
      ),
    [products]
  );

  const inventoryByCategory = useMemo(() => {
    const map = new Map<string, { name: string; count: number; units: number; value: number }>();
    products.forEach((p) => {
      const cat = p.category || 'Other';
      const units = Math.max(0, Number(p.currentStock || 0));
      const val = units * Number(p.costPrice || p.purchasePrice || p.retailPrice || 0);
      const entry = map.get(cat) || { name: cat, count: 0, units: 0, value: 0 };
      entry.count += 1;
      entry.units += units;
      entry.value += val;
      map.set(cat, entry);
    });
    return Array.from(map.values())
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
  }, [products]);

  // 4. Receivables, Payables, Cash & EMI
  const customerDirectDue = useMemo(
    () => customers.reduce((sum, c) => sum + Math.max(0, Number(c.currentBalance || 0)), 0),
    [customers]
  );
  const activeEmiAccounts = useMemo(
    () => emiAccounts.filter((e) => e.status === 'ACTIVE'),
    [emiAccounts]
  );
  const totalPendingEmi = useMemo(
    () => activeEmiAccounts.reduce((sum, e) => sum + Math.max(0, Number(e.remainingBalance || 0)), 0),
    [activeEmiAccounts]
  );
  const customerOutstanding = Math.round(customerDirectDue + totalPendingEmi);

  const supplierPayables = useMemo(
    () => suppliers.reduce((sum, s) => sum + Math.max(0, Number(s.currentPayable || 0)), 0),
    [suppliers]
  );

  const totalCashBalance = useMemo(
    () => financialAccounts.reduce((sum, a) => sum + (Number(a.balance) || 0), 0),
    [financialAccounts]
  );
  const physicalCashBalance = useMemo(
    () => financialAccounts.filter((a) => a.type === 'CASH').reduce((sum, a) => sum + (Number(a.balance) || 0), 0),
    [financialAccounts]
  );
  const digitalBankBalance = useMemo(
    () => financialAccounts.filter((a) => a.type !== 'CASH').reduce((sum, a) => sum + (Number(a.balance) || 0), 0),
    [financialAccounts]
  );

  const paymentMethodBalances = useMemo(
    () => [
      { name: 'Physical Cash', amount: physicalCashBalance, color: '#10b981' },
      {
        name: 'bKash',
        amount: Number(financialAccounts.find((a) => a.name.toLowerCase().includes('bkash'))?.balance || 0),
        color: '#e11d48',
      },
      {
        name: 'Nagad',
        amount: Number(financialAccounts.find((a) => a.name.toLowerCase().includes('nagad'))?.balance || 0),
        color: '#ea580c',
      },
      {
        name: 'Bank Accounts',
        amount: financialAccounts.filter((a) => a.type === 'BANK').reduce((sum, a) => sum + (Number(a.balance) || 0), 0),
        color: '#008CFF',
      },
    ],
    [financialAccounts, physicalCashBalance]
  );

  // 5. Operational Alert Queues (Real DB records only)
  const overdueEmiAccounts = useMemo(
    () => emiAccounts.filter((e) => (e.installments || []).some((i) => i.status === 'OVERDUE')),
    [emiAccounts]
  );
  const dueTodayEmiAccounts = useMemo(
    () => emiAccounts.filter((e) => (e.installments || []).some((i) => i.status === 'DUE_TODAY' || (i.dueDate === todayStr && i.status !== 'PAID'))),
    [emiAccounts, todayStr]
  );
  const dueSalesList = useMemo(
    () =>
      validSales.filter(
        (s) => Number(s.dueAmount || 0) > 0 || Number(s.grandTotal || 0) - Number(s.paidAmount || 0) > 0.5
      ),
    [validSales]
  );
  const pendingPurchasesList = useMemo(
    () => (purchases || []).filter((p) => p.status === 'Draft' || p.status === 'Partially Paid' || Number(p.dueAmount || 0) > 0),
    [purchases]
  );
  const pendingServices = useMemo(
    () => services.filter((s) => s.status === 'Pending' || s.status === 'In Progress' || s.status === 'Assigned'),
    [services]
  );
  const pendingWarrantyClaims = useMemo(
    () => (warrantyClaims || []).filter((w) => w.status === 'PENDING' || w.status === 'IN_INSPECTION'),
    [warrantyClaims]
  );

  // 6. Business Overview Chart Series (Real Sales, Purchases, Expenses)
  const trendChartData = useMemo(() => {
    const days =
      perfTimeframe === '7D'
        ? 7
        : perfTimeframe === '30D'
        ? 30
        : perfTimeframe === '3M'
        ? 90
        : perfTimeframe === '6M'
        ? 180
        : 365;

    const bucketCount = days <= 30 ? days : days <= 90 ? 12 : 12;
    const stepDays = Math.max(1, Math.floor(days / bucketCount));
    const data: Array<{ label: string; sales: number; purchases: number; expenses: number }> = [];
    const now = new Date();

    if (days <= 30) {
      for (let i = days - 1; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(now.getDate() - i);
        const key = d.toISOString().split('T')[0];
        const label =
          days <= 7
            ? d.toLocaleDateString('en-US', { weekday: 'short' })
            : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

        const daySales = validSales
          .filter((s) => s.date === key || s.createdAt?.startsWith(key))
          .reduce((sum, s) => sum + (Number(s.grandTotal) || 0), 0);
        const dayPurchases = (purchases || [])
          .filter((p) => p.status !== 'Cancelled' && (p.date === key || p.createdAt?.startsWith(key)))
          .reduce((sum, p) => sum + (Number(p.total) || 0), 0);
        const dayExpenses = expenses
          .filter((e) => e.date === key)
          .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

        data.push({ label, sales: Math.round(daySales), purchases: Math.round(dayPurchases), expenses: Math.round(dayExpenses) });
      }
    } else {
      for (let i = bucketCount - 1; i >= 0; i--) {
        const end = new Date(now);
        end.setDate(now.getDate() - i * stepDays);
        const start = new Date(end);
        start.setDate(end.getDate() - stepDays + 1);
        const startKey = start.toISOString().split('T')[0];
        const endKey = end.toISOString().split('T')[0];
        const label = end.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

        const bucketSales = validSales
          .filter((s) => {
            const k = (s.date || s.createdAt || '').slice(0, 10);
            return k >= startKey && k <= endKey;
          })
          .reduce((sum, s) => sum + (Number(s.grandTotal) || 0), 0);
        const bucketPurchases = (purchases || [])
          .filter((p) => {
            const k = (p.date || p.createdAt || '').slice(0, 10);
            return p.status !== 'Cancelled' && k >= startKey && k <= endKey;
          })
          .reduce((sum, p) => sum + (Number(p.total) || 0), 0);
        const bucketExpenses = expenses
          .filter((e) => {
            const k = (e.date || '').slice(0, 10);
            return k >= startKey && k <= endKey;
          })
          .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

        data.push({
          label,
          sales: Math.round(bucketSales),
          purchases: Math.round(bucketPurchases),
          expenses: Math.round(bucketExpenses),
        });
      }
    }

    return data;
  }, [validSales, purchases, expenses, perfTimeframe]);

  // Branch summary (real branches + sales & cash per branch)
  const branchPerformance = useMemo(() => {
    return branches.map((b) => {
      const branchSalesTotal = validSales
        .filter((s) => s.branchId === b.id)
        .reduce((sum, s) => sum + (Number(s.grandTotal) || 0), 0);
      const branchCash = financialAccounts
        .filter((a) => (a as any).branchId === b.id || (!(a as any).branchId && b.id === branches[0]?.id))
        .reduce((sum, a) => sum + (Number(a.balance) || 0), 0);
      return {
        id: b.id,
        name: b.name,
        code: b.code,
        salesTotal: branchSalesTotal,
        cashBalance: branchCash,
      };
    });
  }, [branches, validSales, financialAccounts]);

  // 7. Priority Business Summary KPI Cards (8 primary + role-tailored fallbacks, strictly RBAC-filtered)
  const kpiCards = useMemo(() => {
    const candidates: Array<{
      id: string;
      label: string;
      value: string | number;
      subtext: string;
      delta?: number | null;
      target: string;
      icon: React.ComponentType<any>;
      allowed: boolean;
      alert?: boolean;
    }> = [
      {
        id: 'todaySales',
        label: "Today's Sales",
        value: `৳${Math.round(todaySales).toLocaleString()}`,
        subtext: todayCollected > 0 ? `Collected: ৳${Math.round(todayCollected).toLocaleString()}` : `Month: ${formatCompactBDT(monthSales)}`,
        delta: todaySalesDelta,
        target: 'sales',
        icon: TrendingUp,
        allowed: canSales || canAccounting,
      },
      {
        id: 'todayOrders',
        label: "Today's Orders / Invoices",
        value: todaySalesList.length,
        subtext: `${monthSalesList.length} invoices this month`,
        target: 'sales',
        icon: ShoppingCart,
        allowed: canSales,
      },
      {
        id: 'totalProducts',
        label: 'Total Products',
        value: products.length.toLocaleString(),
        subtext: `${outOfStockProducts.length} out of stock`,
        target: 'products',
        icon: PackageSearch,
        allowed: canProducts || canInventory,
      },
      {
        id: 'availableStock',
        label: 'Available Stock',
        value: totalAvailableUnits.toLocaleString(),
        subtext: totalStockCostValue > 0 ? `Valuation: ${formatCompactBDT(totalStockCostValue)}` : 'Units ready for sale',
        target: 'inventory',
        icon: Boxes,
        allowed: canInventory,
      },
      {
        id: 'lowStock',
        label: 'Low Stock Products',
        value: lowStockProducts.length + outOfStockProducts.length,
        subtext:
          outOfStockProducts.length > 0
            ? `${lowStockProducts.length} low · ${outOfStockProducts.length} out`
            : 'Below minimum threshold',
        target: 'inventory',
        icon: AlertTriangle,
        allowed: canInventory,
        alert: lowStockProducts.length + outOfStockProducts.length > 0,
      },
      {
        id: 'customerOutstanding',
        label: 'Customer Outstanding',
        value: `৳${customerOutstanding.toLocaleString()}`,
        subtext: totalPendingEmi > 0 ? `EMI: ${formatCompactBDT(totalPendingEmi)} · Due: ${formatCompactBDT(customerDirectDue)}` : 'Receivables pending',
        target: canLedgers ? 'ledgers' : canCustomers ? 'customers' : 'emi',
        icon: BookOpen,
        allowed: canLedgers || canCustomers || canEmi || canAccounting,
      },
      {
        id: 'cashPosition',
        label: 'Cash Position',
        value: `৳${Math.round(totalCashBalance).toLocaleString()}`,
        subtext: `Cash: ${formatCompactBDT(physicalCashBalance)} · Bank: ${formatCompactBDT(digitalBankBalance)}`,
        target: 'cash_management',
        icon: Wallet,
        allowed: canCash || canAccounting,
      },
      {
        id: 'monthlyNetProfit',
        label: 'Monthly Net Profit',
        value: `৳${monthNetProfit.toLocaleString()}`,
        subtext: `Rev ${formatCompactBDT(monthSales)} · Exp ${formatCompactBDT(monthExpenses)}`,
        target: canReports ? 'reports' : 'accounting',
        icon: DollarSign,
        allowed: canViewProfit,
      },
      // Specialized role fallbacks so Technicians / Service / Purchase staff always see relevant top metrics
      {
        id: 'pendingServices',
        label: 'Active Service Jobs',
        value: pendingServices.length,
        subtext: `${services.filter((s) => s.status === 'Completed').length} completed total`,
        target: 'service',
        icon: Wrench,
        allowed: canService,
      },
      {
        id: 'warrantyClaims',
        label: 'Pending Warranty Claims',
        value: pendingWarrantyClaims.length,
        subtext: `${(warrantyClaims || []).length} total claims`,
        target: 'warranty',
        icon: ShieldCheck,
        allowed: canWarranty,
      },
      {
        id: 'supplierPayables',
        label: 'Supplier Payables',
        value: `৳${Math.round(supplierPayables).toLocaleString()}`,
        subtext: `${suppliers.length} registered suppliers`,
        target: canSuppliers ? 'suppliers' : 'purchases',
        icon: Truck,
        allowed: canSuppliers || canPurchases,
      },
      {
        id: 'activeEmi',
        label: 'Active EMI Contracts',
        value: activeEmiAccounts.length,
        subtext: overdueEmiAccounts.length > 0 ? `${overdueEmiAccounts.length} overdue` : 'All schedules tracked',
        target: 'emi',
        icon: CalendarClock,
        allowed: canEmi,
        alert: overdueEmiAccounts.length > 0,
      },
    ];

    return candidates.filter((c) => c.allowed).slice(0, 8);
  }, [
    todaySales,
    todayCollected,
    monthSales,
    todaySalesDelta,
    todaySalesList.length,
    monthSalesList.length,
    products.length,
    outOfStockProducts.length,
    totalAvailableUnits,
    totalStockCostValue,
    lowStockProducts.length,
    customerOutstanding,
    totalPendingEmi,
    customerDirectDue,
    totalCashBalance,
    physicalCashBalance,
    digitalBankBalance,
    monthNetProfit,
    monthExpenses,
    pendingServices.length,
    services,
    pendingWarrantyClaims.length,
    warrantyClaims,
    supplierPayables,
    suppliers.length,
    activeEmiAccounts.length,
    overdueEmiAccounts.length,
    canSales,
    canAccounting,
    canProducts,
    canInventory,
    canLedgers,
    canCustomers,
    canEmi,
    canCash,
    canReports,
    canViewProfit,
    canService,
    canWarranty,
    canSuppliers,
    canPurchases,
  ]);

  // 8. Attention Required Alerts (ONLY non-zero real records, strictly RBAC-filtered)
  const attentionAlerts = useMemo(() => {
    const list: Array<{ id: string; label: string; count: number; detail: string; severity: 'high' | 'medium'; target: string }> = [];

    if (canInventory && outOfStockProducts.length > 0) {
      list.push({
        id: 'out-of-stock',
        label: 'Out-of-Stock Products',
        count: outOfStockProducts.length,
        detail: 'Zero stock remaining',
        severity: 'high',
        target: 'inventory',
      });
    }
    if (canInventory && lowStockProducts.length > 0) {
      list.push({
        id: 'low-stock',
        label: 'Low Stock Products',
        count: lowStockProducts.length,
        detail: 'Below minimum level',
        severity: 'medium',
        target: 'inventory',
      });
    }
    if (canSales && dueSalesList.length > 0) {
      list.push({
        id: 'due-invoices',
        label: 'Customer Invoices Due',
        count: dueSalesList.length,
        detail: `৳${Math.round(customerDirectDue).toLocaleString()} balance`,
        severity: 'medium',
        target: 'sales',
      });
    }
    if (canEmi && overdueEmiAccounts.length > 0) {
      list.push({
        id: 'overdue-emi',
        label: 'Overdue Payments (EMI)',
        count: overdueEmiAccounts.length,
        detail: 'Installments past due',
        severity: 'high',
        target: 'emi',
      });
    }
    if (canEmi && dueTodayEmiAccounts.length > 0) {
      list.push({
        id: 'due-today-emi',
        label: 'EMI Collection Due',
        count: dueTodayEmiAccounts.length,
        detail: 'Scheduled for today',
        severity: 'medium',
        target: 'emi',
      });
    }
    if (canPurchases && pendingPurchasesList.length > 0) {
      list.push({
        id: 'pending-purchases',
        label: 'Pending Purchase Inflow',
        count: pendingPurchasesList.length,
        detail: 'Draft or unpaid POs',
        severity: 'medium',
        target: 'purchases',
      });
    }
    if (canService && pendingServices.length > 0) {
      list.push({
        id: 'pending-services',
        label: 'Pending Service Requests',
        count: pendingServices.length,
        detail: 'Active workshop queue',
        severity: 'medium',
        target: 'service',
      });
    }
    if (canWarranty && pendingWarrantyClaims.length > 0) {
      list.push({
        id: 'pending-warranty',
        label: 'Pending Warranty Claims',
        count: pendingWarrantyClaims.length,
        detail: 'Awaiting resolution',
        severity: 'medium',
        target: 'warranty',
      });
    }

    return list;
  }, [
    canInventory,
    outOfStockProducts.length,
    lowStockProducts.length,
    canSales,
    dueSalesList.length,
    customerDirectDue,
    canEmi,
    overdueEmiAccounts.length,
    dueTodayEmiAccounts.length,
    canPurchases,
    pendingPurchasesList.length,
    canService,
    pendingServices.length,
    canWarranty,
    pendingWarrantyClaims.length,
  ]);

  // 9. Quick Actions (Compact, strictly permission-filtered)
  const quickActions = useMemo(() => {
    return [
      { id: 'pos', label: 'Create Sale', icon: ShoppingCart, primary: true, allowed: hasPermission('pos') },
      { id: 'customers', label: 'Add Customer', icon: Users, allowed: hasPermission('customers') },
      { id: 'products', label: 'Add Product', icon: Plus, allowed: hasPermission('products') },
      { id: 'purchases', label: 'Purchase Inflow', icon: Truck, allowed: hasPermission('purchases') },
      { id: 'emi', label: 'Collect EMI', icon: CalendarClock, allowed: hasPermission('emi') },
      { id: 'expenses', label: 'Add Expense', icon: Receipt, allowed: hasPermission('expenses') },
      { id: 'service', label: 'Create Service Request', icon: Wrench, allowed: hasPermission('service') },
    ].filter((a) => a.allowed);
  }, [hasPermission]);

  // 10. Available Business Overview Tabs (strictly permission-filtered)
  const overviewTabs = useMemo(() => {
    const tabs: Array<{ id: OverviewTab; label: string }> = [];
    if (canSales || canPurchases || canExpenses || canAccounting) {
      tabs.push({ id: 'sales', label: 'Sales & Purchases' });
    }
    if (canInventory || canProducts) {
      tabs.push({ id: 'inventory', label: 'Inventory & Valuation' });
    }
    if (canCash || canAccounting || canLedgers || canSuppliers) {
      tabs.push({ id: 'finance', label: 'Receivables & Payables' });
    }
    if (canService || hasPermission('branches') || canWarranty) {
      tabs.push({ id: 'operations', label: 'Branches & Services' });
    }
    return tabs;
  }, [canSales, canPurchases, canExpenses, canAccounting, canInventory, canProducts, canCash, canLedgers, canSuppliers, canService, hasPermission, canWarranty]);

  useEffect(() => {
    if (overviewTabs.length > 0 && !overviewTabs.some((t) => t.id === overviewTab)) {
      setOverviewTab(overviewTabs[0].id);
    }
  }, [overviewTabs, overviewTab]);

  // 11. Unified Permission-Filtered Recent Activities Feed
  const recentActivities = useMemo(() => {
    const items: Array<{
      id: string;
      type: Exclude<ActivityFilter, 'ALL'>;
      label: string;
      title: string;
      subtitle: string;
      date: string;
      amount?: number;
      target: string;
      targetId?: string;
    }> = [];

    if (canSales) {
      validSales.slice(0, 6).forEach((s) => {
        items.push({
          id: `sale-${s.id}`,
          type: 'SALE',
          label: 'Sale',
          title: `Invoice ${s.invoiceNumber}`,
          subtitle: `${s.customerName} · ${(s.items || []).length} item${(s.items || []).length === 1 ? '' : 's'}`,
          date: s.date || s.createdAt?.slice(0, 10) || '',
          amount: Number(s.grandTotal || 0),
          target: 'sales',
          targetId: s.id,
        });
      });
    }

    if (canPurchases) {
      (purchases || []).slice(0, 5).forEach((p) => {
        items.push({
          id: `po-${p.id}`,
          type: 'PURCHASE',
          label: 'Purchase',
          title: `PO ${p.invoiceNumber}`,
          subtitle: `${p.supplierName} · ${p.status}`,
          date: p.date || p.createdAt?.slice(0, 10) || '',
          amount: Number(p.total || 0),
          target: 'purchases',
          targetId: p.id,
        });
      });
    }

    if (canEmi) {
      emiPayments.slice(0, 4).forEach((p) => {
        items.push({
          id: `emi-${p.id}`,
          type: 'PAYMENT',
          label: 'EMI Payment',
          title: `Receipt ${p.receiptNumber}`,
          subtitle: `${p.customerName} · ${p.emiNumber}`,
          date: p.paymentDate || '',
          amount: Number(p.amount || 0),
          target: 'emi',
          targetId: p.emiAccountId,
        });
      });
    }

    if (canExpenses) {
      expenses.slice(0, 3).forEach((e) => {
        items.push({
          id: `exp-${e.id}`,
          type: 'PAYMENT',
          label: 'Expense',
          title: e.category || 'Expense',
          subtitle: e.description || e.voucherNumber,
          date: e.date || '',
          amount: Number(e.amount || 0),
          target: 'expenses',
        });
      });
    }

    if (canInventory) {
      (inventoryTransactions || []).slice(0, 4).forEach((tx) => {
        const sign = tx.quantity > 0 ? `+${tx.quantity}` : `${tx.quantity}`;
        items.push({
          id: `stk-${tx.id}`,
          type: 'STOCK',
          label: 'Stock',
          title: `${tx.productName} (${sign})`,
          subtitle: `${tx.type} · Closing: ${tx.closingStock}`,
          date: tx.date || '',
          target: 'inventory',
        });
      });
    }

    if (canCustomers) {
      customers.slice(0, 3).forEach((c) => {
        items.push({
          id: `cust-${c.id}`,
          type: 'CUSTOMER',
          label: 'Customer',
          title: c.name,
          subtitle: `${c.customerId} · ${c.phone}`,
          date: (c.createdAt || '').slice(0, 10),
          target: 'customers',
          targetId: c.id,
        });
      });
    }

    if (canService) {
      services.slice(0, 4).forEach((srv) => {
        items.push({
          id: `srv-${srv.id}`,
          type: 'SERVICE',
          label: 'Service',
          title: `${srv.jobCardNumber} · ${srv.deviceOrSite}`,
          subtitle: `${srv.customerName} · ${srv.status}`,
          date: srv.scheduledDate || (srv.createdAt || '').slice(0, 10),
          amount: Number(srv.totalBill || 0) || undefined,
          target: 'service',
          targetId: srv.id,
        });
      });
    }

    return items.sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 16);
  }, [
    canSales,
    validSales,
    canPurchases,
    purchases,
    canEmi,
    emiPayments,
    canExpenses,
    expenses,
    canInventory,
    inventoryTransactions,
    canCustomers,
    customers,
    canService,
    services,
  ]);

  const filteredActivities =
    activityFilter === 'ALL'
      ? recentActivities
      : recentActivities.filter((a) => a.type === activityFilter);

  const visibleWidgets = layoutPrefs.order.filter((id) => !layoutPrefs.hidden.includes(id));

  const renderWidget = (widgetId: WidgetId) => {
    if (widgetId === 'quickActions') {
      if (quickActions.length === 0) return null;
      return (
        <section key="quickActions" className="ne-dash-card" style={{ padding: '0.85rem 1rem' }} aria-label="Quick Actions">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.6rem' }}>
            <span style={{ fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>
              Quick Actions
            </span>
            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Authorized daily operations</span>
          </div>
          <div className="ne-dash-quick-grid">
            {quickActions.map((act) => {
              const Icon = act.icon;
              return (
                <button
                  key={act.id}
                  type="button"
                  onClick={() => onNavigate(act.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    padding: '0.55rem 0.7rem',
                    borderRadius: '9px',
                    border: act.primary ? '1px solid #008CFF' : '1px solid var(--border-color)',
                    background: act.primary ? '#008CFF' : 'var(--bg-card-muted)',
                    color: act.primary ? '#ffffff' : 'var(--text-primary)',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    textAlign: 'left',
                    minHeight: '40px',
                    transition: 'border-color 140ms ease, background 140ms ease',
                  }}
                >
                  <Icon size={15} color={act.primary ? '#ffffff' : '#008CFF'} style={{ flexShrink: 0 }} />
                  <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {act.label}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      );
    }

    if (widgetId === 'businessOverview') {
      if (overviewTabs.length === 0) return null;
      return (
        <section key="businessOverview" className="ne-dash-card" style={{ padding: '1rem 1.15rem' }} aria-label="Business Overview">
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.65rem',
              paddingBottom: '0.75rem',
              marginBottom: '0.85rem',
              borderBottom: '1px solid var(--border-subtle)',
            }}
          >
            <div>
              <h2 style={{ fontSize: '0.95rem', fontWeight: 800, margin: 0, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <BarChart3 size={16} color="#008CFF" />
                Business Overview
              </h2>
              <p style={{ fontSize: '0.74rem', color: 'var(--text-muted)', margin: '2px 0 0 0' }}>
                Trends, stock valuation, receivables, payables &amp; branch performance
              </p>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              {/* Overview Sub-Tabs */}
              <div style={{ display: 'flex', gap: '3px', background: 'var(--bg-card-muted)', padding: '3px', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                {overviewTabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setOverviewTab(t.id)}
                    style={{
                      padding: '0.3rem 0.65rem',
                      borderRadius: '6px',
                      border: 'none',
                      background: overviewTab === t.id ? 'var(--bg-card)' : 'transparent',
                      color: overviewTab === t.id ? 'var(--text-primary)' : 'var(--text-muted)',
                      fontWeight: overviewTab === t.id ? 700 : 600,
                      fontSize: '0.74rem',
                      cursor: 'pointer',
                      boxShadow: overviewTab === t.id ? 'var(--shadow-sm)' : 'none',
                    }}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {overviewTab === 'sales' && (
                <div style={{ display: 'flex', gap: '2px', background: 'var(--bg-card-muted)', padding: '3px', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                  {(['7D', '30D', '3M', '6M', '1Y'] as const).map((tf) => (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => setPerfTimeframe(tf)}
                      style={{
                        padding: '0.28rem 0.5rem',
                        borderRadius: '5px',
                        border: 'none',
                        background: perfTimeframe === tf ? '#008CFF' : 'transparent',
                        color: perfTimeframe === tf ? '#ffffff' : 'var(--text-muted)',
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      {tf}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* TAB 1: SALES, REVENUE & PURCHASES */}
          {overviewTab === 'sales' && (
            <div>
              <div style={{ height: '250px', width: '100%' }}>
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={trendChartData} margin={{ top: 8, right: 10, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="neSalesGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#008CFF" stopOpacity={0.25} />
                        <stop offset="95%" stopColor="#008CFF" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" vertical={false} />
                    <XAxis dataKey="label" stroke="var(--text-muted)" fontSize={11} tickLine={false} />
                    <YAxis
                      stroke="var(--text-muted)"
                      fontSize={11}
                      tickLine={false}
                      tickFormatter={(v) => formatCompactBDT(Number(v))}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-card)',
                        borderColor: 'var(--border-color)',
                        borderRadius: '10px',
                        fontSize: '0.78rem',
                      }}
                      formatter={(val: any) => [`৳${Number(val).toLocaleString()}`, '']}
                    />
                    <Legend wrapperStyle={{ fontSize: '0.75rem' }} />
                    {canSales && (
                      <Area
                        type="monotone"
                        dataKey="sales"
                        name="Sales Revenue"
                        stroke="#008CFF"
                        strokeWidth={2.2}
                        fill="url(#neSalesGrad)"
                      />
                    )}
                    {canPurchases && (
                      <Area
                        type="monotone"
                        dataKey="purchases"
                        name="Purchases"
                        stroke="#002B5B"
                        strokeWidth={1.8}
                        fillOpacity={0}
                      />
                    )}
                    {canExpenses && (
                      <Area
                        type="monotone"
                        dataKey="expenses"
                        name="Expenses"
                        stroke="#ef4444"
                        strokeWidth={1.5}
                        fillOpacity={0}
                      />
                    )}
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* TAB 2: INVENTORY DISTRIBUTION & STOCK VALUATION */}
          {overviewTab === 'inventory' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div className="ne-dash-overview-stats">
                <div style={{ background: 'var(--bg-card-muted)', padding: '0.7rem 0.85rem', borderRadius: '9px', border: '1px solid var(--border-subtle)' }}>
                  <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Cost Valuation</div>
                  <div style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)', marginTop: '2px' }}>
                    {formatCompactBDT(totalStockCostValue)}
                  </div>
                </div>
                <div style={{ background: 'var(--bg-card-muted)', padding: '0.7rem 0.85rem', borderRadius: '9px', border: '1px solid var(--border-subtle)' }}>
                  <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Retail Value</div>
                  <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#008CFF', marginTop: '2px' }}>
                    {formatCompactBDT(totalStockRetailValue)}
                  </div>
                </div>
                <div style={{ background: 'var(--bg-card-muted)', padding: '0.7rem 0.85rem', borderRadius: '9px', border: '1px solid var(--border-subtle)' }}>
                  <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Available Units</div>
                  <div style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)', marginTop: '2px' }}>
                    {totalAvailableUnits.toLocaleString()}
                  </div>
                </div>
                <div style={{ background: 'var(--bg-card-muted)', padding: '0.7rem 0.85rem', borderRadius: '9px', border: '1px solid var(--border-subtle)' }}>
                  <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Low / Out SKUs</div>
                  <div style={{ fontSize: '1.05rem', fontWeight: 800, color: lowStockProducts.length + outOfStockProducts.length > 0 ? '#d97706' : '#10b981', marginTop: '2px' }}>
                    {lowStockProducts.length} / {outOfStockProducts.length}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                {inventoryByCategory.map((cat) => {
                  const maxVal = Math.max(1, inventoryByCategory[0]?.value || 1);
                  const pct = Math.max(4, Math.round((cat.value / maxVal) * 100));
                  return (
                    <div key={cat.name}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', marginBottom: '3px', gap: '0.5rem' }}>
                        <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                          {cat.name} <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>({cat.count} SKUs)</span>
                        </span>
                        <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>
                          {cat.units.toLocaleString()} units · <strong>৳{Math.round(cat.value).toLocaleString()}</strong>
                        </span>
                      </div>
                      <div style={{ height: '7px', background: 'var(--bg-card-muted)', borderRadius: '999px', overflow: 'hidden' }}>
                        <div style={{ width: `${pct}%`, height: '100%', background: '#008CFF', borderRadius: '999px' }} />
                      </div>
                    </div>
                  );
                })}
                {inventoryByCategory.length === 0 && (
                  <div style={{ padding: '1.25rem', textAlign: 'center', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    No inventory products recorded yet.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: RECEIVABLES, PAYABLES & CASH LIQUIDITY */}
          {overviewTab === 'finance' && (
            <div className="ne-dash-two-col">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                <button
                  type="button"
                  onClick={() => onNavigate(canLedgers ? 'ledgers' : 'customers')}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '0.75rem 0.9rem',
                    borderRadius: '10px',
                    border: '1px solid var(--border-color)',
                    background: 'var(--bg-card-muted)',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)' }}>Outstanding Receivables</div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                      Direct Due ৳{Math.round(customerDirectDue).toLocaleString()} + EMI ৳{Math.round(totalPendingEmi).toLocaleString()}
                    </div>
                  </div>
                  <div style={{ fontSize: '0.95rem', fontWeight: 800, color: '#008CFF' }}>
                    ৳{customerOutstanding.toLocaleString()}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate(canSuppliers ? 'suppliers' : 'ledgers')}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '0.75rem 0.9rem',
                    borderRadius: '10px',
                    border: '1px solid var(--border-color)',
                    background: 'var(--bg-card-muted)',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)' }}>Outstanding Payables</div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                      Across {suppliers.length} registered suppliers
                    </div>
                  </div>
                  <div style={{ fontSize: '0.95rem', fontWeight: 800, color: supplierPayables > 0 ? '#d97706' : '#10b981' }}>
                    ৳{Math.round(supplierPayables).toLocaleString()}
                  </div>
                </button>
              </div>

              <div style={{ background: 'var(--bg-card-muted)', border: '1px solid var(--border-color)', borderRadius: '10px', padding: '0.75rem 0.9rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <span style={{ fontSize: '0.76rem', fontWeight: 800, color: 'var(--text-primary)' }}>Cash &amp; Bank Accounts</span>
                  {canCash && (
                    <button
                      type="button"
                      onClick={() => onNavigate('cash_management')}
                      style={{ background: 'none', border: 'none', color: '#008CFF', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}
                    >
                      Ledger →
                    </button>
                  )}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                  {paymentMethodBalances.map((m) => (
                    <div key={m.name} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem' }}>
                      <span style={{ color: 'var(--text-secondary)' }}>{m.name}</span>
                      <span style={{ fontWeight: 800, color: 'var(--text-primary)' }}>৳{Math.round(m.amount).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: BRANCH & SERVICE PERFORMANCE */}
          {overviewTab === 'operations' && (
            <div className="ne-dash-two-col">
              {/* Branch Performance */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <div style={{ fontSize: '0.74rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                  Branch Performance
                </div>
                {branchPerformance.map((b) => (
                  <div
                    key={b.id}
                    onClick={() => hasPermission('branches') && onNavigate('branches')}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '0.65rem 0.85rem',
                      borderRadius: '9px',
                      border: '1px solid var(--border-color)',
                      background: 'var(--bg-card-muted)',
                      cursor: hasPermission('branches') ? 'pointer' : 'default',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                        {b.name} <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>({b.code})</span>
                      </div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                        Cash Balance: ৳{Math.round(b.cashBalance).toLocaleString()}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#008CFF' }}>
                        ৳{Math.round(b.salesTotal).toLocaleString()}
                      </div>
                      <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)' }}>Total Sales</div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Service Performance */}
              {canService && (
                <div style={{ background: 'var(--bg-card-muted)', border: '1px solid var(--border-color)', borderRadius: '10px', padding: '0.8rem 0.9rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem' }}>
                    <span style={{ fontSize: '0.76rem', fontWeight: 800, color: 'var(--text-primary)' }}>Service &amp; Repair Queue</span>
                    <button
                      type="button"
                      onClick={() => onNavigate('service')}
                      style={{ background: 'none', border: 'none', color: '#008CFF', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}
                    >
                      Open →
                    </button>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem', textAlign: 'center' }}>
                    <div style={{ background: 'var(--bg-card)', padding: '0.6rem 0.4rem', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                      <div style={{ fontSize: '1.1rem', fontWeight: 900, color: '#d97706' }}>
                        {services.filter((s) => s.status === 'Pending').length}
                      </div>
                      <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Pending</div>
                    </div>
                    <div style={{ background: 'var(--bg-card)', padding: '0.6rem 0.4rem', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                      <div style={{ fontSize: '1.1rem', fontWeight: 900, color: '#008CFF' }}>
                        {services.filter((s) => s.status === 'In Progress' || s.status === 'Assigned').length}
                      </div>
                      <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Active</div>
                    </div>
                    <div style={{ background: 'var(--bg-card)', padding: '0.6rem 0.4rem', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                      <div style={{ fontSize: '1.1rem', fontWeight: 900, color: '#10b981' }}>
                        {services.filter((s) => s.status === 'Completed').length}
                      </div>
                      <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Completed</div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      );
    }

    if (widgetId === 'recentActivities') {
      const filters: Array<{ id: ActivityFilter; label: string }> = [
        { id: 'ALL', label: 'All' },
        ...(canSales ? [{ id: 'SALE' as const, label: 'Sales' }] : []),
        ...(canPurchases ? [{ id: 'PURCHASE' as const, label: 'Purchases' }] : []),
        ...(canEmi || canExpenses ? [{ id: 'PAYMENT' as const, label: 'Payments' }] : []),
        ...(canInventory ? [{ id: 'STOCK' as const, label: 'Stock' }] : []),
        ...(canCustomers ? [{ id: 'CUSTOMER' as const, label: 'Customers' }] : []),
        ...(canService ? [{ id: 'SERVICE' as const, label: 'Services' }] : []),
      ];

      return (
        <section key="recentActivities" className="ne-dash-card" style={{ overflow: 'hidden' }} aria-label="Recent Activities">
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.5rem',
              padding: '0.8rem 1rem',
              borderBottom: '1px solid var(--border-subtle)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Activity size={16} color="#008CFF" />
              <h2 style={{ fontSize: '0.92rem', fontWeight: 800, margin: 0, color: 'var(--text-primary)' }}>
                Recent Activities
              </h2>
            </div>

            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
              {filters.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setActivityFilter(f.id)}
                  style={{
                    padding: '0.22rem 0.55rem',
                    borderRadius: '6px',
                    border: '1px solid',
                    borderColor: activityFilter === f.id ? '#002B5B' : 'var(--border-color)',
                    background: activityFilter === f.id ? '#002B5B' : 'transparent',
                    color: activityFilter === f.id ? '#ffffff' : 'var(--text-secondary)',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredActivities.length === 0 ? (
            <div style={{ padding: '1.75rem 1rem', textAlign: 'center', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              No recent activities recorded for this filter.
            </div>
          ) : (
            <div>
              {filteredActivities.slice(0, 8).map((act) => (
                <div
                  key={act.id}
                  onClick={() => onNavigate(act.target, act.targetId)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.75rem',
                    padding: '0.68rem 1rem',
                    borderBottom: '1px solid var(--border-subtle)',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                      <span
                        style={{
                          fontSize: '0.65rem',
                          fontWeight: 800,
                          textTransform: 'uppercase',
                          padding: '1px 6px',
                          borderRadius: '5px',
                          background: 'rgba(0, 140, 255, 0.1)',
                          color: '#008CFF',
                          flexShrink: 0,
                        }}
                      >
                        {act.label}
                      </span>
                      <span
                        style={{
                          fontSize: '0.82rem',
                          fontWeight: 700,
                          color: 'var(--text-primary)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {act.title}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: '0.74rem',
                        color: 'var(--text-muted)',
                        marginTop: '2px',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {act.subtitle}
                    </div>
                  </div>

                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    {act.amount !== undefined && act.amount > 0 && (
                      <div style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                        ৳{Math.round(act.amount).toLocaleString()}
                      </div>
                    )}
                    <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{act.date || 'Recent'}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      );
    }

    return null;
  };

  return (
    <div className="ne-dash-root">
      {/* B. COMPACT WELCOME SECTION (Information-first, no oversized decorative banner) */}
      <section
        className="ne-dash-card"
        style={{
          padding: '0.9rem 1.15rem',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <h1 style={{ fontSize: '1.15rem', fontWeight: 900, margin: 0, color: 'var(--text-primary)', letterSpacing: '-0.015em' }}>
              Welcome to NEED ELECTRO ERP
            </h1>
            <span
              style={{
                fontSize: '0.65rem',
                fontWeight: 800,
                textTransform: 'uppercase',
                padding: '2px 7px',
                borderRadius: '6px',
                background: 'rgba(0, 140, 255, 0.1)',
                color: '#008CFF',
              }}
            >
              {currentUser?.role || 'STAFF'}
            </span>
          </div>
          <p
            style={{
              fontSize: '0.78rem',
              color: 'var(--text-muted)',
              margin: '3px 0 0 0',
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              flexWrap: 'wrap',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 600, color: 'var(--text-secondary)' }}>
              <Building size={13} color="#008CFF" />
              {selectedBranch.name} ({selectedBranch.code})
            </span>
            <span>·</span>
            <span>
              {todayDate.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
            </span>
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="btn btn-secondary btn-sm"
            style={{ height: '34px', fontSize: '0.76rem' }}
          >
            <RefreshCw size={14} className={isRefreshing ? 'animate-spin' : ''} />
            <span>{isRefreshing ? 'Syncing...' : 'Refresh'}</span>
          </button>

          <button
            type="button"
            onClick={() => setCustomizeOpen(!customizeOpen)}
            className="btn btn-secondary btn-sm"
            style={{
              height: '34px',
              fontSize: '0.76rem',
              background: customizeOpen ? '#002B5B' : undefined,
              color: customizeOpen ? '#ffffff' : undefined,
              borderColor: customizeOpen ? '#002B5B' : undefined,
            }}
          >
            <SlidersHorizontal size={14} />
            <span>Customize</span>
          </button>
        </div>
      </section>

      {/* H. DASHBOARD CUSTOMIZATION PANEL */}
      {customizeOpen && (
        <section
          className="ne-dash-card"
          style={{ padding: '0.9rem 1.1rem', borderColor: 'rgba(0, 140, 255, 0.35)' }}
          aria-label="Customize Dashboard"
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.65rem' }}>
            <div>
              <div style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--text-primary)' }}>Customize Dashboard Layout</div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                Reorder or show/hide optional sections. Operational alerts always remain visible.
              </div>
            </div>
            <div style={{ display: 'flex', gap: '0.4rem' }}>
              <button type="button" onClick={restoreDefaultLayout} className="btn btn-secondary btn-xs">
                <RotateCcw size={12} /> Restore Default
              </button>
              <button type="button" onClick={() => setCustomizeOpen(false)} className="btn btn-ghost btn-xs" aria-label="Close">
                <X size={14} />
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.5rem' }}>
            {layoutPrefs.order.map((wId, idx) => {
              const isHidden = layoutPrefs.hidden.includes(wId);
              return (
                <div
                  key={wId}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    padding: '0.45rem 0.65rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border-color)',
                    background: isHidden ? 'var(--bg-card-muted)' : 'rgba(0, 140, 255, 0.05)',
                    opacity: isHidden ? 0.65 : 1,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => toggleWidget(wId)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      color: 'var(--text-primary)',
                    }}
                  >
                    {isHidden ? <EyeOff size={14} color="var(--text-muted)" /> : <Eye size={14} color="#008CFF" />}
                    <span>{WIDGET_LABELS[wId]}</span>
                  </button>
                  <div style={{ display: 'flex', gap: '2px' }}>
                    <button
                      type="button"
                      onClick={() => moveWidget(wId, -1)}
                      disabled={idx === 0}
                      className="btn-icon-xs"
                      aria-label={`Move ${WIDGET_LABELS[wId]} up`}
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveWidget(wId, 1)}
                      disabled={idx === layoutPrefs.order.length - 1}
                      className="btn-icon-xs"
                      aria-label={`Move ${WIDGET_LABELS[wId]} down`}
                    >
                      <ArrowDown size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* C. PRIORITY BUSINESS SUMMARY (8 Clickable KPI Cards) */}
      {kpiCards.length > 0 && (
        <section className="ne-dash-kpi-grid" aria-label="Priority Business Summary">
          {kpiCards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => onNavigate(card.target)}
                className={`ne-dash-kpi-card ${card.alert ? 'is-alert' : ''}`}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', width: '100%' }}>
                  <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {card.label}
                  </span>
                  <span
                    style={{
                      width: '28px',
                      height: '28px',
                      borderRadius: '8px',
                      background: card.alert ? 'rgba(239, 68, 68, 0.1)' : 'rgba(0, 140, 255, 0.1)',
                      color: card.alert ? '#dc2626' : '#008CFF',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Icon size={15} />
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '0.4rem', width: '100%' }}>
                  <span style={{ fontSize: '1.22rem', fontWeight: 900, color: 'var(--text-primary)', lineHeight: 1.2 }}>
                    {card.value}
                  </span>
                  {card.delta !== undefined && card.delta !== null && (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '2px',
                        fontSize: '0.68rem',
                        fontWeight: 800,
                        padding: '1px 5px',
                        borderRadius: '5px',
                        background: card.delta >= 0 ? 'rgba(16,185,129,0.12)' : 'rgba(239,68,68,0.12)',
                        color: card.delta >= 0 ? '#059669' : '#dc2626',
                      }}
                    >
                      {card.delta >= 0 ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
                      {card.delta >= 0 ? `+${card.delta}%` : `${card.delta}%`}
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.35rem', width: '100%' }}>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {card.subtext}
                  </span>
                  <ChevronRight size={14} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                </div>
              </button>
            );
          })}
        </section>
      )}

      {/* E. ATTENTION REQUIRED (Always visible when active records exist — never shows empty alerts) */}
      {attentionAlerts.length > 0 && (
        <section
          className="ne-dash-card"
          style={{ padding: '0.75rem 1rem', borderColor: 'rgba(245, 158, 11, 0.4)' }}
          aria-label="Attention Required"
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
              <AlertTriangle size={15} color="#d97706" />
              <span style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                Attention Required
              </span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
              {attentionAlerts.map((alert) => {
                const isHigh = alert.severity === 'high';
                return (
                  <button
                    key={alert.id}
                    type="button"
                    onClick={() => onNavigate(alert.target)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                      padding: '0.32rem 0.65rem',
                      borderRadius: '8px',
                      border: `1px solid ${isHigh ? 'rgba(239,68,68,0.28)' : 'rgba(245,158,11,0.3)'}`,
                      background: isHigh ? 'rgba(239,68,68,0.08)' : 'rgba(245,158,11,0.08)',
                      color: isHigh ? '#dc2626' : '#b45309',
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                    title={alert.detail}
                  >
                    <span>{alert.label}</span>
                    <span
                      style={{
                        background: 'var(--bg-card)',
                        padding: '0 5px',
                        borderRadius: '5px',
                        fontSize: '0.7rem',
                        fontWeight: 900,
                      }}
                    >
                      {alert.count}
                    </span>
                    <ArrowRight size={12} />
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* CUSTOMIZABLE OPTIONAL SECTIONS (Quick Actions, Business Overview, Recent Activities) */}
      {visibleWidgets.map((wId) => renderWidget(wId))}
    </div>
  );
};
