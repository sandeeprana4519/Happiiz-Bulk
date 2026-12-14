import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Clock,
  Download,
  FolderPlus,
  LayoutDashboard,
  MapPin,
  Package,
  ReceiptIndianRupee,
  RefreshCw,
  Settings,
  ShieldCheck,
  Truck,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  downloadPaymentsReportCsv,
  getSocietyGoogleMapsUrl,
  hasExplicitDeliveryCharge,
} from '../services/bulkService';
import {
  exportDeliveryDispatchPdf,
  exportProductEarningsPdf,
} from '../services/pdfReportService';
import type {
  AdminProfile,
  AppSetting,
  Category,
  CustomerOrder,
  GroupOrder,
  Product,
  Society,
  TransactionRecord,
  UserProfile,
  WorkOrder,
} from '../types/models';
import { AdminCategoriesPanel } from './admin/AdminCategoriesPanel';
import { AdminCustomersPanel } from './admin/AdminCustomersPanel';
import { AdminDeliveryChargesPanel } from './admin/AdminDeliveryChargesPanel';
import { AdminPaymentsPanel } from './admin/AdminPaymentsPanel';
import { AdminPendingOrdersPanel } from './admin/AdminPendingOrdersPanel';
import { AdminProductsPanel } from './admin/AdminProductsPanel';
import { AdminSettingsPanel } from './admin/AdminSettingsPanel';
import { AdminSocietiesPanel } from './admin/AdminSocietiesPanel';

interface OperationsViewProps {
  adminProfile: AdminProfile | null;
  appSetting: AppSetting | null;
  societies: Society[];
  customers: UserProfile[];
  products: Product[];
  categories: Category[];
  campaigns: GroupOrder[];
  workOrders: WorkOrder[];
  allOrders: CustomerOrder[];
  allTransactions: TransactionRecord[];
  adminListenerError: string | null;
  seeding: boolean;
  onSeedCatalog: () => Promise<void>;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

type AdminSection =
  | 'dashboard'
  | 'pendingOrders'
  | 'deliveryCharges'
  | 'societies'
  | 'customers'
  | 'products'
  | 'categories'
  | 'payments'
  | 'settings';

export function OperationsView({
  adminProfile,
  appSetting,
  societies,
  customers,
  products,
  categories,
  campaigns,
  workOrders,
  allOrders,
  allTransactions,
  adminListenerError,
  seeding,
  onSeedCatalog,
  onNotify,
}: OperationsViewProps) {
  const { firebaseUser } = useAuth();
  const [section, setSection] = useState<AdminSection>('dashboard');

  const metrics = useMemo(() => {
    const collectedRevenue = allOrders
      .filter((o) => o.paymentStatus === 'COLLECTED')
      .reduce((sum, o) => sum + o.totalAmount, 0);
    const pendingCod = allOrders
      .filter((o) => o.paymentStatus === 'PENDING' && o.orderStatus !== 'CANCELLED')
      .reduce((sum, o) => sum + o.totalAmount, 0);
    const activeOrdersCount = allOrders.filter(
      (o) => o.orderStatus !== 'CANCELLED'
    ).length;
    const pendingOrdersCount = allOrders.filter(
      (o) => o.orderStatus !== 'DELIVERED' && o.orderStatus !== 'CANCELLED'
    ).length;
    const deliveredOrdersCount = allOrders.filter(
      (o) => o.orderStatus === 'DELIVERED'
    ).length;
    const activeSocietiesCount = societies.filter((s) => s.active).length;
    const configuredDeliveryRules =
      products.filter((p) => hasExplicitDeliveryCharge(p.deliveryCharge)).length +
      societies.filter((s) => hasExplicitDeliveryCharge(s.deliveryCharge) && s.deliveryCharge > 0).length;

    return {
      collectedRevenue,
      pendingCod,
      activeOrdersCount,
      pendingOrdersCount,
      deliveredOrdersCount,
      activeSocietiesCount,
      configuredDeliveryRules,
    };
  }, [allOrders, societies, products]);

  const societyBreakdown = useMemo(() => {
    return societies.map((soc) => {
      const socOrders = allOrders.filter(
        (o) => o.societyId === soc.societyId && o.orderStatus !== 'CANCELLED'
      );
      const pendingCount = socOrders.filter(
        (o) => o.orderStatus !== 'DELIVERED'
      ).length;
      const collected = socOrders
        .filter((o) => o.paymentStatus === 'COLLECTED')
        .reduce((sum, o) => sum + o.totalAmount, 0);
      const pending = socOrders
        .filter((o) => o.paymentStatus === 'PENDING')
        .reduce((sum, o) => sum + o.totalAmount, 0);
      const totalQty = socOrders.reduce((sum, o) => sum + o.quantity, 0);
      const residentsCount = customers.filter(
        (u) => u.societyId === soc.societyId
      ).length;
      return {
        society: soc,
        orders: socOrders,
        ordersCount: socOrders.length,
        pendingCount,
        totalQty,
        collected,
        pending,
        totalEarnings: collected + pending,
        residentsCount,
      };
    });
  }, [societies, allOrders, customers]);

  const productBreakdown = useMemo(() => {
    const map = new Map<
      string,
      {
        productId: string;
        productName: string;
        unit: string;
        societies: Set<string>;
        orders: CustomerOrder[];
        ordersCount: number;
        totalQty: number;
        collected: number;
        pending: number;
      }
    >();

    for (const o of allOrders) {
      if (o.orderStatus === 'CANCELLED') continue;
      const existing = map.get(o.productId);
      if (existing) {
        existing.societies.add(o.societyName);
        existing.orders.push(o);
        existing.ordersCount += 1;
        existing.totalQty += o.quantity;
        if (o.paymentStatus === 'COLLECTED') existing.collected += o.totalAmount;
        else existing.pending += o.totalAmount;
      } else {
        map.set(o.productId, {
          productId: o.productId,
          productName: o.productName,
          unit: o.unit,
          societies: new Set([o.societyName]),
          orders: [o],
          ordersCount: 1,
          totalQty: o.quantity,
          collected: o.paymentStatus === 'COLLECTED' ? o.totalAmount : 0,
          pending: o.paymentStatus === 'COLLECTED' ? 0 : o.totalAmount,
        });
      }
    }

    return Array.from(map.values())
      .map((r) => ({
        ...r,
        societiesCount: r.societies.size,
        totalEarnings: r.collected + r.pending,
      }))
      .sort((a, b) => b.totalEarnings - a.totalEarnings);
  }, [allOrders]);

  const navItems: {
    id: AdminSection;
    label: string;
    shortLabel: string;
    icon: typeof LayoutDashboard;
    count?: number;
  }[] = [
    { id: 'dashboard', label: 'Dashboard', shortLabel: 'Dashboard', icon: LayoutDashboard },
    {
      id: 'pendingOrders',
      label: 'Pending Orders',
      shortLabel: 'Pending',
      icon: Clock,
      count: metrics.pendingOrdersCount,
    },
    {
      id: 'deliveryCharges',
      label: 'Delivery Charges',
      shortLabel: 'Delivery Fee',
      icon: Truck,
      count: metrics.configuredDeliveryRules || undefined,
    },
    {
      id: 'societies',
      label: 'Sites & Societies',
      shortLabel: 'Societies',
      icon: Building2,
      count: societies.length,
    },
    {
      id: 'customers',
      label: 'Customers',
      shortLabel: 'Customers',
      icon: Users,
      count: customers.length,
    },
    {
      id: 'products',
      label: 'Products',
      shortLabel: 'Products',
      icon: Package,
      count: products.length,
    },
    {
      id: 'categories',
      label: 'Categories',
      shortLabel: 'Categories',
      icon: FolderPlus,
      count: categories.length,
    },
    {
      id: 'payments',
      label: 'Payments & Reports',
      shortLabel: 'Payments',
      icon: ReceiptIndianRupee,
      count: allOrders.length,
    },
    { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
  ];

  const selectAdminSection = (next: AdminSection) => {
    setSection(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const brandLabel = appSetting?.brandName?.trim() || 'Happiiz Bulk';

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-3.5 sm:py-6">
      {/* Compact Emerald-Gold Admin Control Banner */}
      <div className="p-3.5 sm:p-5 rounded-2xl bg-gradient-to-br from-[#043629] via-[#065F46] to-[#044533] text-white border border-emerald-400/20 shadow-sm mb-4 sm:mb-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {brandLabel} · {adminProfile?.displayName || 'Super Admin'}
            </span>
          </div>
          <h1 className="mt-1 font-display text-lg sm:text-2xl font-bold tracking-tight text-white leading-tight">
            Operations Control Center
          </h1>
          <p className="mt-0.5 text-[11.5px] sm:text-xs text-emerald-100/80 max-w-2xl leading-relaxed">
            Manage society orders, delivery fees, dispatch sheets, and live earnings from one screen.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => selectAdminSection('pendingOrders')}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] text-[11.5px] sm:text-xs font-bold text-[#043629] bg-amber-300 hover:bg-amber-200 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            <Clock className="w-3.5 h-3.5 shrink-0" />
            Pending ({metrics.pendingOrdersCount})
          </button>
          <button
            type="button"
            onClick={() => selectAdminSection('deliveryCharges')}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] text-[11.5px] sm:text-xs font-semibold text-[#043629] bg-white hover:bg-emerald-50 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            <Truck className="w-3.5 h-3.5 shrink-0" />
            Delivery Fee
          </button>
          <button
            type="button"
            onClick={() => {
              downloadPaymentsReportCsv(allOrders, allTransactions);
              onNotify(`Downloaded payments & earnings CSV (${allOrders.length} orders).`);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] text-[11.5px] sm:text-xs font-semibold text-white bg-white/15 hover:bg-white/25 border border-white/20 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            Earnings CSV
          </button>
          <button
            type="button"
            disabled={seeding}
            onClick={onSeedCatalog}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] text-[11.5px] sm:text-xs font-semibold text-white bg-white/15 hover:bg-white/25 disabled:opacity-60 border border-white/20 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${seeding ? 'animate-spin' : ''}`} />
            {seeding ? 'Syncing...' : 'Sync Data'}
          </button>
        </div>
      </div>

      {adminListenerError && (
        <div className="mb-4 p-3.5 rounded-2xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-800">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{adminListenerError}</span>
        </div>
      )}

      {/* Mobile 3x3 Clean Stacked Navigation Grid (Zero horizontal clipping, 1-tap access to all 9 modules) */}
      <nav
        aria-label="Admin mobile sections"
        className="lg:hidden grid grid-cols-3 gap-1.5 mb-4"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`relative flex flex-col items-center justify-center gap-1 px-2 py-2.5 min-h-[56px] rounded-xl text-[11px] font-semibold border transition-all cursor-pointer ${
                active
                  ? 'bg-gradient-to-br from-[#043629] to-[#065F46] text-white border-[#065F46] shadow-xs'
                  : 'bg-white text-stone-700 border-stone-200 hover:border-emerald-300 hover:text-[#043629]'
              }`}
            >
              <div className="flex items-center gap-1">
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    active ? 'text-amber-300' : 'text-[#065F46]'
                  }`}
                />
                {item.count !== undefined && (
                  <span
                    className={`font-mono text-[10px] font-bold px-1.5 py-0.2 rounded-full tabular-nums ${
                      active
                        ? 'bg-amber-300 text-[#043629]'
                        : item.id === 'pendingOrders' && item.count > 0
                        ? 'bg-amber-100 text-amber-900'
                        : 'bg-stone-100 text-stone-600'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </div>
              <span className="leading-tight text-center truncate max-w-full">
                {item.shortLabel}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Desktop Sidebar (248px) + Clean Content Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-[248px_1fr] gap-5 sm:gap-6 items-start">
        <aside
          aria-label="Admin portal sections"
          className="hidden lg:block sticky top-20 border border-stone-200 rounded-2xl bg-white p-3 space-y-1 shadow-2xs"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 min-h-[42px] rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-[#043629] to-[#065F46] text-white shadow-xs'
                    : 'text-zinc-700 hover:bg-emerald-50/70 hover:text-[#043629]'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 truncate">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-amber-300' : 'text-[#065F46]'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      active ? 'text-amber-200 font-bold' : 'text-zinc-400'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </aside>

        {/* Active Admin Module */}
        <div className="min-w-0">
          {section === 'dashboard' && (
            <div className="space-y-4 sm:space-y-5">
              {/* Guided Seed Notice if Firestore has no societies yet */}
              {societies.length === 0 && (
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-emerald-950">
                      Initialize Starter Catalog &amp; Societies
                    </p>
                    <p className="text-xs text-emerald-900/80 mt-0.5">
                      Populate starter societies, bulk grocery products, and live campaigns in one click, or manage sites inside Sites &amp; Societies.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={seeding}
                    onClick={onSeedCatalog}
                    className="px-4 py-2.5 min-h-[40px] text-xs font-semibold text-white bg-[#065F46] hover:bg-[#043629] disabled:opacity-60 rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {seeding ? 'Initializing...' : 'Initialize Starter Data'}
                  </button>
                </div>
              )}

              {/* Compact 2-Per-Row Colorful Executive KPI Grid on Mobile (4-col on XL Desktop) */}
              <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4">
                <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl border border-emerald-200/90 bg-gradient-to-br from-emerald-50/80 to-white flex flex-col justify-between shadow-2xs">
                  <div>
                    <p className="text-[11px] font-semibold text-emerald-900">
                      Collected Earnings
                    </p>
                    <p className="mt-1 font-mono text-lg sm:text-2xl font-bold text-[#065F46] tabular-nums">
                      ₹{metrics.collectedRevenue.toLocaleString('en-IN')}
                    </p>
                  </div>
                  <p className="mt-2 pt-2 border-t border-emerald-100 text-[10.5px] sm:text-xs text-stone-600 tabular-nums">
                    Pending COD: ₹{metrics.pendingCod.toLocaleString('en-IN')}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => selectAdminSection('pendingOrders')}
                  className="text-left p-3 sm:p-4 rounded-xl sm:rounded-2xl border border-amber-200/90 bg-gradient-to-br from-amber-50/90 to-white flex flex-col justify-between shadow-2xs hover:border-amber-300 transition-colors cursor-pointer"
                >
                  <div>
                    <p className="text-[11px] font-semibold text-amber-900">
                      Pending Orders
                    </p>
                    <p className="mt-1 font-mono text-lg sm:text-2xl font-bold text-amber-700 tabular-nums">
                      {metrics.pendingOrdersCount}
                    </p>
                  </div>
                  <span className="mt-2 pt-2 border-t border-amber-200/60 inline-flex items-center justify-between text-[10.5px] sm:text-xs font-semibold text-[#065F46]">
                    <span className="truncate">Open Queue</span>
                    <ArrowRight className="w-3 h-3 shrink-0" />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => selectAdminSection('customers')}
                  className="text-left p-3 sm:p-4 rounded-xl sm:rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/70 to-white flex flex-col justify-between shadow-2xs hover:border-indigo-300 transition-colors cursor-pointer"
                >
                  <div>
                    <p className="text-[11px] font-semibold text-indigo-950">
                      Customers
                    </p>
                    <p className="mt-1 font-mono text-lg sm:text-2xl font-bold text-indigo-900 tabular-nums">
                      {customers.length}
                    </p>
                  </div>
                  <span className="mt-2 pt-2 border-t border-indigo-100 inline-flex items-center justify-between text-[10.5px] sm:text-xs font-semibold text-indigo-700">
                    <span className="truncate">
                      {metrics.deliveredOrdersCount} delivered
                    </span>
                    <ArrowRight className="w-3 h-3 shrink-0" />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => selectAdminSection('societies')}
                  className="text-left p-3 sm:p-4 rounded-xl sm:rounded-2xl border border-teal-200/80 bg-gradient-to-br from-teal-50/70 to-white flex flex-col justify-between shadow-2xs hover:border-teal-300 transition-colors cursor-pointer"
                >
                  <div>
                    <p className="text-[11px] font-semibold text-teal-950">
                      Societies · Products
                    </p>
                    <p className="mt-1 font-mono text-lg sm:text-2xl font-bold text-teal-900 tabular-nums">
                      {metrics.activeSocietiesCount} · {products.length}
                    </p>
                  </div>
                  <span className="mt-2 pt-2 border-t border-teal-100 text-[10.5px] sm:text-xs text-stone-600 tabular-nums truncate">
                    {metrics.configuredDeliveryRules} delivery fee rules
                  </span>
                </button>
              </div>

              {/* Compact 2-Per-Row Quick-Action Operations Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
                <button
                  type="button"
                  onClick={() => selectAdminSection('pendingOrders')}
                  className="p-3 sm:p-4 rounded-xl sm:rounded-2xl border border-stone-200 bg-white hover:border-emerald-600/50 text-left transition-colors cursor-pointer group shadow-2xs"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center">
                      <Clock className="w-3.5 h-3.5" />
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-zinc-400 group-hover:text-emerald-800 transition-colors" />
                  </div>
                  <p className="mt-2 text-xs sm:text-sm font-bold text-zinc-950 leading-snug">
                    Pending Orders
                  </p>
                  <p className="text-[10.5px] sm:text-xs text-zinc-500 mt-0.5 line-clamp-2">
                    Society &amp; product queue with dispatch PDFs.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => selectAdminSection('deliveryCharges')}
                  className="p-3 sm:p-4 rounded-xl sm:rounded-2xl border border-stone-200 bg-white hover:border-emerald-600/50 text-left transition-colors cursor-pointer group shadow-2xs"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center">
                      <Truck className="w-3.5 h-3.5" />
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-zinc-400 group-hover:text-emerald-800 transition-colors" />
                  </div>
                  <p className="mt-2 text-xs sm:text-sm font-bold text-zinc-950 leading-snug">
                    Delivery Charges
                  </p>
                  <p className="text-[10.5px] sm:text-xs text-zinc-500 mt-0.5 line-clamp-2">
                    Product-wise &amp; society-wise delivery fees.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => selectAdminSection('societies')}
                  className="p-3 sm:p-4 rounded-xl sm:rounded-2xl border border-stone-200 bg-white hover:border-emerald-600/50 text-left transition-colors cursor-pointer group shadow-2xs"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-7 h-7 rounded-lg bg-teal-100 text-teal-800 flex items-center justify-center">
                      <Building2 className="w-3.5 h-3.5" />
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-zinc-400 group-hover:text-emerald-800 transition-colors" />
                  </div>
                  <p className="mt-2 text-xs sm:text-sm font-bold text-zinc-950 leading-snug">
                    Sites &amp; Societies
                  </p>
                  <p className="text-[10.5px] sm:text-xs text-zinc-500 mt-0.5 line-clamp-2">
                    Manage societies, slots &amp; Google Maps pins.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => selectAdminSection('products')}
                  className="p-3 sm:p-4 rounded-xl sm:rounded-2xl border border-stone-200 bg-white hover:border-emerald-600/50 text-left transition-colors cursor-pointer group shadow-2xs"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-800 flex items-center justify-center">
                      <Package className="w-3.5 h-3.5" />
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-zinc-400 group-hover:text-emerald-800 transition-colors" />
                  </div>
                  <p className="mt-2 text-xs sm:text-sm font-bold text-zinc-950 leading-snug">
                    Products &amp; Rates
                  </p>
                  <p className="text-[10.5px] sm:text-xs text-zinc-500 mt-0.5 line-clamp-2">
                    Photos, MRP, wholesale prices &amp; stock.
                  </p>
                </button>
              </div>

              {/* Society-Wise Orders & Earnings Breakdown (Line-by-Line Cards on Mobile + Table on Desktop) */}
              <div className="border border-emerald-200/80 rounded-2xl bg-white overflow-hidden shadow-2xs">
                <div className="px-3.5 sm:px-5 py-3 sm:py-3.5 bg-emerald-50/75 border-b border-emerald-100 flex flex-wrap items-center justify-between gap-2.5">
                  <div>
                    <h2 className="text-sm sm:text-base font-bold text-[#052E24]">
                      Orders &amp; Earnings by Society
                    </h2>
                    <p className="text-[11px] sm:text-xs text-stone-600 mt-0.5">
                      Society-wise orders, delivery fees, earnings &amp; dispatch PDFs.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const count = exportDeliveryDispatchPdf(
                          allOrders,
                          'All Societies'
                        );
                        onNotify(
                          `Downloaded All Societies Delivery PDF (${count} orders).`
                        );
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold text-white bg-[#065F46] hover:bg-[#043629] rounded-lg whitespace-nowrap cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      All PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => selectAdminSection('payments')}
                      className="text-[11px] sm:text-xs font-bold text-[#065F46] hover:underline whitespace-nowrap cursor-pointer"
                    >
                      Ledger →
                    </button>
                  </div>
                </div>

                {societyBreakdown.length === 0 ? (
                  <div className="p-6 text-center text-xs text-zinc-500">
                    No societies configured yet. Open Societies to enroll your first society.
                  </div>
                ) : (
                  <>
                    {/* Mobile Line-by-Line Readable Cards */}
                    <div className="md:hidden divide-y divide-stone-100">
                      {societyBreakdown.map((row) => (
                        <div key={row.society.societyId} className="p-3.5 space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-[#052E24] leading-snug break-words">
                                {row.society.name}
                              </p>
                              <p className="text-[11px] text-stone-500 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                <span className="font-mono text-stone-600">
                                  {row.society.societyCode}
                                </span>
                                <span>·</span>
                                <span>
                                  {[row.society.area, row.society.city]
                                    .filter(Boolean)
                                    .join(', ')}
                                </span>
                                <span>·</span>
                                <span>{row.residentsCount} residents</span>
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <a
                                href={getSocietyGoogleMapsUrl(row.society)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg"
                              >
                                <MapPin className="w-3 h-3" />
                                Map
                              </a>
                              <button
                                type="button"
                                disabled={row.ordersCount === 0}
                                onClick={() => {
                                  const count = exportDeliveryDispatchPdf(
                                    row.orders,
                                    row.society.name
                                  );
                                  onNotify(
                                    `Downloaded Delivery PDF for ${row.society.name} (${count} orders).`
                                  );
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-white bg-[#065F46] disabled:opacity-40 rounded-lg cursor-pointer"
                              >
                                <Download className="w-3 h-3" />
                                PDF
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-1.5 text-center">
                            <div className="p-2 rounded-lg bg-stone-50 border border-stone-100">
                              <p className="text-[10px] text-stone-500">Orders (Qty)</p>
                              <p className="font-mono text-xs font-bold text-stone-900 tabular-nums mt-0.5">
                                {row.ordersCount} ({row.totalQty})
                              </p>
                            </div>
                            <div className="p-2 rounded-lg bg-emerald-50/70 border border-emerald-100">
                              <p className="text-[10px] text-emerald-800">Collected</p>
                              <p className="font-mono text-xs font-bold text-emerald-800 tabular-nums mt-0.5">
                                ₹{row.collected.toLocaleString('en-IN')}
                              </p>
                            </div>
                            <div className="p-2 rounded-lg bg-amber-50/70 border border-amber-100">
                              <p className="text-[10px] text-amber-800">Pending COD</p>
                              <p className="font-mono text-xs font-bold text-amber-800 tabular-nums mt-0.5">
                                ₹{row.pending.toLocaleString('en-IN')}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center justify-between text-xs pt-1 border-t border-stone-100">
                            <span className="text-stone-500">
                              Delivery Fee:{' '}
                              <strong
                                className={
                                  (row.society.deliveryCharge || 0) > 0
                                    ? 'text-amber-800'
                                    : 'text-emerald-700'
                                }
                              >
                                {(row.society.deliveryCharge || 0) > 0
                                  ? `₹${row.society.deliveryCharge}`
                                  : 'Free'}
                              </strong>
                            </span>
                            <span className="font-semibold text-stone-700">
                              Total:{' '}
                              <strong className="font-mono text-sm text-[#052E24] tabular-nums">
                                ₹{row.totalEarnings.toLocaleString('en-IN')}
                              </strong>
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Desktop Full Table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-stone-50 border-b border-stone-200 text-xs text-zinc-500">
                          <tr>
                            <th className="py-3 px-4 font-semibold">Society / Site</th>
                            <th className="py-3 px-4 font-semibold text-right">Delivery Fee</th>
                            <th className="py-3 px-4 font-semibold text-right">Orders (Qty)</th>
                            <th className="py-3 px-4 font-semibold text-right">Collected (₹)</th>
                            <th className="py-3 px-4 font-semibold text-right">Pending COD (₹)</th>
                            <th className="py-3 px-4 font-semibold text-right">Total Earnings (₹)</th>
                            <th className="py-3 px-4 font-semibold text-right">Sheet</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100">
                          {societyBreakdown.map((row) => (
                            <tr key={row.society.societyId} className="hover:bg-stone-50/70">
                              <td className="py-3 px-4">
                                <p className="font-semibold text-zinc-950">
                                  {row.society.name}
                                </p>
                                <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-zinc-500">
                                  <span className="font-mono text-zinc-600">
                                    {row.society.societyCode}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    {[row.society.area, row.society.city]
                                      .filter(Boolean)
                                      .join(', ')}
                                    {' · '}
                                    {row.residentsCount} residents
                                  </span>
                                  <a
                                    href={getSocietyGoogleMapsUrl(row.society)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-emerald-800 font-semibold hover:underline"
                                  >
                                    <MapPin className="w-3 h-3" />
                                    Maps
                                  </a>
                                </div>
                              </td>
                              <td className="py-3 px-4 font-mono text-right text-xs tabular-nums">
                                {(row.society.deliveryCharge || 0) > 0 ? (
                                  <span className="font-semibold text-amber-800">
                                    ₹{row.society.deliveryCharge}
                                  </span>
                                ) : (
                                  <span className="text-emerald-700">Free</span>
                                )}
                              </td>
                              <td className="py-3 px-4 font-mono text-right text-xs font-semibold text-zinc-950 tabular-nums">
                                {row.ordersCount}{' '}
                                <span className="text-zinc-500 font-normal">
                                  ({row.totalQty})
                                </span>
                              </td>
                              <td className="py-3 px-4 font-mono text-right text-xs font-semibold text-emerald-700 tabular-nums">
                                ₹{row.collected.toLocaleString('en-IN')}
                              </td>
                              <td className="py-3 px-4 font-mono text-right text-xs text-amber-800 tabular-nums">
                                ₹{row.pending.toLocaleString('en-IN')}
                              </td>
                              <td className="py-3 px-4 font-mono text-right text-xs font-bold text-zinc-950 tabular-nums">
                                ₹{row.totalEarnings.toLocaleString('en-IN')}
                              </td>
                              <td className="py-3 px-4 text-right">
                                <button
                                  type="button"
                                  disabled={row.ordersCount === 0}
                                  onClick={() => {
                                    const count = exportDeliveryDispatchPdf(
                                      row.orders,
                                      row.society.name
                                    );
                                    onNotify(
                                      `Downloaded Delivery PDF for ${row.society.name} (${count} orders).`
                                    );
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-40 border border-emerald-200 rounded-lg whitespace-nowrap cursor-pointer"
                                >
                                  <Download className="w-3 h-3" />
                                  PDF
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>

              {/* Product-Wise Orders & Earnings Breakdown (Line-by-Line Cards on Mobile + Table on Desktop) */}
              <div className="border border-indigo-200/80 rounded-2xl bg-white overflow-hidden shadow-2xs">
                <div className="px-3.5 sm:px-5 py-3 sm:py-3.5 bg-indigo-50/75 border-b border-indigo-100 flex flex-wrap items-center justify-between gap-2.5">
                  <div>
                    <h2 className="text-sm sm:text-base font-bold text-indigo-950">
                      Orders &amp; Earnings by Product
                    </h2>
                    <p className="text-[11px] sm:text-xs text-stone-600 mt-0.5">
                      Product-wise pack volume, earnings &amp; dispatch sheets.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const count = exportProductEarningsPdf(
                        allOrders,
                        'All Societies'
                      );
                      onNotify(
                        `Downloaded Product-Wise Earnings PDF (${count} products).`
                      );
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    Product PDF
                  </button>
                </div>

                {productBreakdown.length === 0 ? (
                  <div className="p-6 text-center text-xs text-zinc-500">
                    No customer orders placed yet. Product-wise orders and earnings will populate automatically as orders arrive.
                  </div>
                ) : (
                  <>
                    {/* Mobile Line-by-Line Readable Cards */}
                    <div className="md:hidden divide-y divide-stone-100">
                      {productBreakdown.map((row) => (
                        <div key={row.productId} className="p-3.5 space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-[#052E24] leading-snug break-words">
                                {row.productName}
                              </p>
                              <p className="text-[11px] text-stone-500 mt-0.5">
                                {row.unit} · {row.societiesCount}{' '}
                                {row.societiesCount === 1 ? 'society' : 'societies'}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                const count = exportDeliveryDispatchPdf(
                                  row.orders,
                                  row.productName
                                );
                                onNotify(
                                  `Downloaded Delivery PDF for ${row.productName} (${count} orders).`
                                );
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-white bg-[#065F46] rounded-lg shrink-0 cursor-pointer"
                            >
                              <Download className="w-3 h-3" />
                              PDF
                            </button>
                          </div>

                          <div className="grid grid-cols-3 gap-1.5 text-center">
                            <div className="p-2 rounded-lg bg-stone-50 border border-stone-100">
                              <p className="text-[10px] text-stone-500">Orders / Packs</p>
                              <p className="font-mono text-xs font-bold text-stone-900 tabular-nums mt-0.5">
                                {row.ordersCount} ({row.totalQty})
                              </p>
                            </div>
                            <div className="p-2 rounded-lg bg-emerald-50/70 border border-emerald-100">
                              <p className="text-[10px] text-emerald-800">Collected</p>
                              <p className="font-mono text-xs font-bold text-emerald-800 tabular-nums mt-0.5">
                                ₹{row.collected.toLocaleString('en-IN')}
                              </p>
                            </div>
                            <div className="p-2 rounded-lg bg-amber-50/70 border border-amber-100">
                              <p className="text-[10px] text-amber-800">Pending COD</p>
                              <p className="font-mono text-xs font-bold text-amber-800 tabular-nums mt-0.5">
                                ₹{row.pending.toLocaleString('en-IN')}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center justify-between text-xs pt-1 border-t border-stone-100">
                            <span className="text-stone-500">Total Product Earnings</span>
                            <strong className="font-mono text-sm text-[#052E24] tabular-nums">
                              ₹{row.totalEarnings.toLocaleString('en-IN')}
                            </strong>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Desktop Full Table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-stone-50 border-b border-stone-200 text-xs text-zinc-500">
                          <tr>
                            <th className="py-3 px-4 font-semibold">Product</th>
                            <th className="py-3 px-4 font-semibold text-right">Societies</th>
                            <th className="py-3 px-4 font-semibold text-right">Orders (Qty)</th>
                            <th className="py-3 px-4 font-semibold text-right">Collected (₹)</th>
                            <th className="py-3 px-4 font-semibold text-right">Pending COD (₹)</th>
                            <th className="py-3 px-4 font-semibold text-right">Total Earnings (₹)</th>
                            <th className="py-3 px-4 font-semibold text-right">Sheet</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100">
                          {productBreakdown.map((row) => (
                            <tr key={row.productId} className="hover:bg-stone-50/70">
                              <td className="py-3 px-4">
                                <p className="font-semibold text-zinc-950">
                                  {row.productName}
                                </p>
                                <p className="text-xs text-zinc-500">{row.unit}</p>
                              </td>
                              <td className="py-3 px-4 font-mono text-right text-xs text-zinc-700 tabular-nums">
                                {row.societiesCount}
                              </td>
                              <td className="py-3 px-4 font-mono text-right text-xs font-semibold text-zinc-950 tabular-nums">
                                {row.ordersCount}{' '}
                                <span className="text-emerald-800 font-bold">
                                  ({row.totalQty} packs)
                                </span>
                              </td>
                              <td className="py-3 px-4 font-mono text-right text-xs font-semibold text-emerald-700 tabular-nums">
                                ₹{row.collected.toLocaleString('en-IN')}
                              </td>
                              <td className="py-3 px-4 font-mono text-right text-xs text-amber-800 tabular-nums">
                                ₹{row.pending.toLocaleString('en-IN')}
                              </td>
                              <td className="py-3 px-4 font-mono text-right text-xs font-bold text-zinc-950 tabular-nums">
                                ₹{row.totalEarnings.toLocaleString('en-IN')}
                              </td>
                              <td className="py-3 px-4 text-right">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const count = exportDeliveryDispatchPdf(
                                      row.orders,
                                      row.productName
                                    );
                                    onNotify(
                                      `Downloaded Delivery PDF for ${row.productName} (${count} orders).`
                                    );
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg whitespace-nowrap cursor-pointer"
                                >
                                  <Download className="w-3 h-3" />
                                  PDF
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {section === 'pendingOrders' && (
            <AdminPendingOrdersPanel
              orders={allOrders}
              societies={societies}
              campaigns={campaigns}
              adminDisplayName={
                adminProfile?.displayName ||
                firebaseUser?.displayName ||
                'Operations Admin'
              }
              onNotify={onNotify}
            />
          )}

          {section === 'deliveryCharges' && (
            <AdminDeliveryChargesPanel
              societies={societies}
              products={products}
              campaigns={campaigns}
              onNotify={onNotify}
            />
          )}

          {section === 'societies' && (
            <AdminSocietiesPanel
              societies={societies}
              products={products}
              orders={allOrders}
              onNotify={onNotify}
            />
          )}

          {section === 'customers' && (
            <AdminCustomersPanel
              customers={customers}
              societies={societies}
              orders={allOrders}
              onNotify={onNotify}
            />
          )}

          {section === 'products' && (
            <AdminProductsPanel
              products={products}
              societies={societies}
              categories={categories}
              campaigns={campaigns}
              onNotify={onNotify}
            />
          )}

          {section === 'categories' && (
            <AdminCategoriesPanel
              categories={categories}
              products={products}
              onNotify={onNotify}
            />
          )}

          {section === 'payments' && (
            <AdminPaymentsPanel
              orders={allOrders}
              transactions={allTransactions}
              societies={societies}
              campaigns={campaigns}
              workOrders={workOrders}
              adminDisplayName={
                adminProfile?.displayName ||
                firebaseUser?.displayName ||
                'Operations Admin'
              }
              onNotify={onNotify}
            />
          )}

          {section === 'settings' && (
            <AdminSettingsPanel
              appSetting={appSetting}
              adminProfile={adminProfile}
              collectionCounts={{
                societies: societies.length,
                customers: customers.length,
                products: products.length,
                orders: allOrders.length,
              }}
              seeding={seeding}
              onSeedCatalog={onSeedCatalog}
              onNotify={onNotify}
            />
          )}
        </div>
      </div>

      {/* Matching Emerald-Gold Admin Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Admin mobile quick navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-gradient-to-r from-[#043629] via-[#065F46] to-[#044533] border-t border-emerald-400/20 pb-safe shadow-[0_-8px_24px_-12px_rgba(4,54,41,0.38)]"
      >
        <div className="grid grid-cols-4 h-[62px] px-1">
          {(
            [
              { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
              {
                id: 'pendingOrders',
                label: 'Pending',
                icon: Clock,
                badge: metrics.pendingOrdersCount > 0 ? metrics.pendingOrdersCount : undefined,
              },
              { id: 'products', label: 'Products', icon: Package },
              { id: 'payments', label: 'Earnings', icon: ReceiptIndianRupee },
            ] as {
              id: AdminSection;
              label: string;
              icon: typeof LayoutDashboard;
              badge?: number;
            }[]
          ).map((tab) => {
            const Icon = tab.icon;
            const isActive = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => selectAdminSection(tab.id)}
                className={`relative flex flex-col items-center justify-center min-h-[44px] my-1 rounded-xl transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-white/12 text-amber-300'
                    : 'text-emerald-100/80 hover:text-white hover:bg-white/5'
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1 inset-x-5 h-[3px] bg-amber-300 rounded-b-full"
                  />
                )}
                <div className="relative">
                  <Icon
                    className="w-4 h-4 sm:w-5 sm:h-5"
                    strokeWidth={isActive ? 2.4 : 1.9}
                  />
                  {tab.badge !== undefined && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-400 text-[#043629] text-[10px] font-extrabold flex items-center justify-center tabular-nums shadow-xs">
                      {tab.badge}
                    </span>
                  )}
                </div>
                <span
                  className={`text-[10.5px] tracking-tight mt-0.5 whitespace-nowrap ${
                    isActive ? 'font-bold text-amber-200' : 'font-medium text-emerald-50/90'
                  }`}
                >
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
