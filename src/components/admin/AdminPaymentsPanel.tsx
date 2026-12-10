import { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Lock,
  Package,
  ReceiptIndianRupee,
  Truck,
} from 'lucide-react';
import {
  confirmCodCollectionAndDelivery,
  downloadPaymentsReportCsv,
  generateWorkOrderForCampaign,
} from '../../services/bulkService';
import {
  exportDeliveryDispatchPdf,
  exportPaymentsPdf,
  exportProductEarningsPdf,
  getPeriodLabel,
  matchesPdfPeriod,
} from '../../services/pdfReportService';
import type {
  CustomerOrder,
  GroupOrder,
  Society,
  TransactionRecord,
  WorkOrder,
} from '../../types/models';
import { PdfExportControl } from './PdfExportControl';

interface AdminPaymentsPanelProps {
  orders: CustomerOrder[];
  transactions: TransactionRecord[];
  societies: Society[];
  campaigns: GroupOrder[];
  workOrders: WorkOrder[];
  adminDisplayName: string;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

type PaymentsSubView = 'payments' | 'delivery' | 'products' | 'workOrders';

export function AdminPaymentsPanel({
  orders,
  transactions,
  societies,
  campaigns,
  workOrders,
  adminDisplayName,
  onNotify,
}: AdminPaymentsPanelProps) {
  const [societyFilter, setSocietyFilter] = useState('ALL');
  const [productFilter, setProductFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'PENDING' | 'COLLECTED' | 'VOIDED'
  >('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [subView, setSubView] = useState<PaymentsSubView>('payments');

  // Unique product options present in orders
  const productOptions = useMemo(() => {
    const map = new Map<string, { productId: string; name: string; unit: string }>();
    orders.forEach((o) => {
      if (!map.has(o.productId)) {
        map.set(o.productId, {
          productId: o.productId,
          name: o.productName,
          unit: o.unit,
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [orders]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (societyFilter !== 'ALL' && o.societyId !== societyFilter) return false;
      if (productFilter !== 'ALL' && o.productId !== productFilter) return false;
      if (statusFilter !== 'ALL' && o.paymentStatus !== statusFilter) return false;
      return true;
    });
  }, [orders, societyFilter, productFilter, statusFilter]);

  const stats = useMemo(() => {
    const active = filteredOrders.filter((o) => o.orderStatus !== 'CANCELLED');
    const collected = active
      .filter((o) => o.paymentStatus === 'COLLECTED')
      .reduce((sum, o) => sum + o.totalAmount, 0);
    const pending = active
      .filter((o) => o.paymentStatus === 'PENDING')
      .reduce((sum, o) => sum + o.totalAmount, 0);
    const totalEarnings = collected + pending;
    const totalPacks = active.reduce((sum, o) => sum + o.quantity, 0);
    return {
      collected,
      pending,
      totalEarnings,
      activeOrdersCount: active.length,
      totalPacks,
    };
  }, [filteredOrders]);

  // Society-wise -> Product-wise grouped delivery breakdown
  const societyDeliveryGroups = useMemo(() => {
    const socMap = new Map<
      string,
      {
        societyId: string;
        societyName: string;
        orders: CustomerOrder[];
        totalPacks: number;
        collected: number;
        pending: number;
        products: Map<
          string,
          {
            productId: string;
            productName: string;
            unit: string;
            ordersCount: number;
            totalQty: number;
            collected: number;
            pending: number;
          }
        >;
      }
    >();

    for (const o of filteredOrders) {
      if (o.orderStatus === 'CANCELLED') continue;
      let socGroup = socMap.get(o.societyId);
      if (!socGroup) {
        socGroup = {
          societyId: o.societyId,
          societyName: o.societyName,
          orders: [],
          totalPacks: 0,
          collected: 0,
          pending: 0,
          products: new Map(),
        };
        socMap.set(o.societyId, socGroup);
      }

      socGroup.orders.push(o);
      socGroup.totalPacks += o.quantity;
      if (o.paymentStatus === 'COLLECTED') socGroup.collected += o.totalAmount;
      else socGroup.pending += o.totalAmount;

      const prod = socGroup.products.get(o.productId);
      if (prod) {
        prod.ordersCount += 1;
        prod.totalQty += o.quantity;
        if (o.paymentStatus === 'COLLECTED') prod.collected += o.totalAmount;
        else prod.pending += o.totalAmount;
      } else {
        socGroup.products.set(o.productId, {
          productId: o.productId,
          productName: o.productName,
          unit: o.unit,
          ordersCount: 1,
          totalQty: o.quantity,
          collected: o.paymentStatus === 'COLLECTED' ? o.totalAmount : 0,
          pending: o.paymentStatus === 'COLLECTED' ? 0 : o.totalAmount,
        });
      }
    }

    return Array.from(socMap.values())
      .map((g) => ({
        ...g,
        productList: Array.from(g.products.values()).sort(
          (a, b) => b.totalQty - a.totalQty
        ),
      }))
      .sort((a, b) => a.societyName.localeCompare(b.societyName));
  }, [filteredOrders]);

  // Product-wise earnings summary
  const productEarningsRows = useMemo(() => {
    const map = new Map<
      string,
      {
        productId: string;
        productName: string;
        unit: string;
        societies: Set<string>;
        ordersCount: number;
        totalQty: number;
        collected: number;
        pending: number;
        savings: number;
        orders: CustomerOrder[];
      }
    >();

    for (const o of filteredOrders) {
      if (o.orderStatus === 'CANCELLED') continue;
      const cur = map.get(o.productId);
      if (cur) {
        cur.societies.add(o.societyName);
        cur.ordersCount += 1;
        cur.totalQty += o.quantity;
        cur.savings += o.savingsAmount;
        cur.orders.push(o);
        if (o.paymentStatus === 'COLLECTED') cur.collected += o.totalAmount;
        else cur.pending += o.totalAmount;
      } else {
        map.set(o.productId, {
          productId: o.productId,
          productName: o.productName,
          unit: o.unit,
          societies: new Set([o.societyName]),
          ordersCount: 1,
          totalQty: o.quantity,
          collected: o.paymentStatus === 'COLLECTED' ? o.totalAmount : 0,
          pending: o.paymentStatus === 'COLLECTED' ? 0 : o.totalAmount,
          savings: o.savingsAmount,
          orders: [o],
        });
      }
    }

    return Array.from(map.values()).sort(
      (a, b) => b.collected + b.pending - (a.collected + a.pending)
    );
  }, [filteredOrders]);

  const targetReachedWithoutWo = campaigns.filter(
    (c) =>
      c.currentOrders >= c.targetOrders &&
      !workOrders.some((wo) => wo.groupOrderId === c.groupOrderId)
  );

  const activeScopeLabel = useMemo(() => {
    const parts: string[] = [];
    if (societyFilter !== 'ALL') {
      const soc = societies.find((s) => s.societyId === societyFilter);
      if (soc) parts.push(soc.name);
    }
    if (productFilter !== 'ALL') {
      const prod = productOptions.find((p) => p.productId === productFilter);
      if (prod) parts.push(prod.name);
    }
    return parts.length > 0 ? parts.join(' · ') : 'All Societies & Products';
  }, [societyFilter, productFilter, societies, productOptions]);

  const handleConfirmCod = async (order: CustomerOrder) => {
    setBusyId(order.orderId);
    try {
      await confirmCodCollectionAndDelivery(order.orderId, adminDisplayName);
      onNotify(
        `Confirmed delivery & ₹${order.totalAmount.toLocaleString('en-IN')} COD earnings for ${order.societyName}.`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to confirm COD collection.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleGenerateWo = async (groupOrderId: string) => {
    setBusyId(groupOrderId);
    try {
      const wo = await generateWorkOrderForCampaign(groupOrderId);
      onNotify(
        `Work Order ${wo.workOrderId} created with status PENDING (vendor dispatch held for Phase 2).`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to create Work Order.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadCsv = () => {
    downloadPaymentsReportCsv(filteredOrders, transactions);
    onNotify(
      `Downloaded orders & earnings CSV (${filteredOrders.length} orders · ${activeScopeLabel}).`
    );
  };

  const handleDownloadDeliverySheet = (
    subsetOrders: CustomerOrder[] = filteredOrders,
    label: string = activeScopeLabel
  ) => {
    const count = exportDeliveryDispatchPdf(subsetOrders, label);
    onNotify(
      `Downloaded Delivery Dispatch PDF (${count} ${count === 1 ? 'order' : 'orders'} · ${label}).`
    );
  };

  const handleDownloadProductEarningsPdf = () => {
    const count = exportProductEarningsPdf(filteredOrders, activeScopeLabel);
    onNotify(
      `Downloaded Product-Wise Earnings PDF (${count} products · ${activeScopeLabel}).`
    );
  };

  return (
    <div className="space-y-5">
      {/* Header & Quick Downloads */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-zinc-950 tracking-tight">
            Orders, Delivery Sheets &amp; Earnings
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            View Society-wise &amp; Product-wise orders and earnings, confirm COD deliveries, and download dispatch PDFs or CSV.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleDownloadDeliverySheet()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            <Truck className="w-4 h-4" />
            Download Delivery PDF
          </button>
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 min-h-[42px] text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4" />
            CSV
          </button>
        </div>
      </div>

      {/* Day / Month / Year PDF Export */}
      <PdfExportControl
        title="Payments PDF Report"
        countForFilter={(f) =>
          filteredOrders.filter((o) => matchesPdfPeriod(o.createdAt, f)).length
        }
        onExport={(f) => {
          const count = exportPaymentsPdf(filteredOrders, transactions, f);
          onNotify(
            `Downloaded Payments PDF (${count} ${count === 1 ? 'order' : 'orders'} · ${getPeriodLabel(f)}).`
          );
        }}
      />

      {/* Compact Colorful Earnings KPI Strip (2-per-row on mobile, 4-col on desktop) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/70 to-white">
          <p className="text-[11px] font-semibold text-indigo-950">Total Earnings</p>
          <p className="mt-1 font-mono text-lg sm:text-2xl font-bold text-indigo-950 tabular-nums">
            ₹{stats.totalEarnings.toLocaleString('en-IN')}
          </p>
          <p className="mt-0.5 text-[10.5px] text-stone-500 truncate">
            {activeScopeLabel}
          </p>
        </div>
        <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl border border-emerald-200/90 bg-gradient-to-br from-emerald-50/80 to-white">
          <p className="text-[11px] font-semibold text-emerald-900">Collected (COD)</p>
          <p className="mt-1 font-mono text-lg sm:text-2xl font-bold text-[#065F46] tabular-nums">
            ₹{stats.collected.toLocaleString('en-IN')}
          </p>
          <p className="mt-0.5 text-[10.5px] text-stone-500">Delivered &amp; settled</p>
        </div>
        <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl border border-amber-200/90 bg-gradient-to-br from-amber-50/80 to-white">
          <p className="text-[11px] font-semibold text-amber-900">Pending COD</p>
          <p className="mt-1 font-mono text-lg sm:text-2xl font-bold text-amber-800 tabular-nums">
            ₹{stats.pending.toLocaleString('en-IN')}
          </p>
          <p className="mt-0.5 text-[10.5px] text-stone-500">To collect on delivery</p>
        </div>
        <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl border border-teal-200/80 bg-gradient-to-br from-teal-50/70 to-white">
          <p className="text-[11px] font-semibold text-teal-950">Orders &amp; Packs</p>
          <p className="mt-1 font-mono text-lg sm:text-2xl font-bold text-teal-900 tabular-nums">
            {stats.activeOrdersCount}{' '}
            <span className="text-xs font-semibold text-teal-700">
              ({stats.totalPacks} qty)
            </span>
          </p>
          <p className="mt-0.5 text-[10.5px] text-stone-500">Excluding cancelled</p>
        </div>
      </div>

      {/* Sub-view Switch (2x2 clean grid on mobile, inline on desktop) + Filters */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="grid grid-cols-2 sm:flex sm:items-center gap-1.5 p-1.5 bg-emerald-50/80 border border-emerald-200/70 rounded-xl w-full xl:w-fit">
          <button
            type="button"
            onClick={() => setSubView('payments')}
            className={`px-3 py-2 min-h-[38px] text-[11.5px] sm:text-xs font-semibold rounded-lg transition-colors text-center cursor-pointer ${
              subView === 'payments'
                ? 'bg-gradient-to-r from-[#043629] to-[#065F46] text-white shadow-xs'
                : 'text-stone-700 hover:bg-white/80'
            }`}
          >
            All Orders ({filteredOrders.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('delivery')}
            className={`px-3 py-2 min-h-[38px] text-[11.5px] sm:text-xs font-semibold rounded-lg transition-colors text-center cursor-pointer ${
              subView === 'delivery'
                ? 'bg-gradient-to-r from-[#043629] to-[#065F46] text-white shadow-xs'
                : 'text-stone-700 hover:bg-white/80'
            }`}
          >
            Society × Product ({societyDeliveryGroups.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('products')}
            className={`px-3 py-2 min-h-[38px] text-[11.5px] sm:text-xs font-semibold rounded-lg transition-colors text-center cursor-pointer ${
              subView === 'products'
                ? 'bg-gradient-to-r from-[#043629] to-[#065F46] text-white shadow-xs'
                : 'text-stone-700 hover:bg-white/80'
            }`}
          >
            Product Earnings ({productEarningsRows.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('workOrders')}
            className={`px-3 py-2 min-h-[38px] text-[11.5px] sm:text-xs font-semibold rounded-lg transition-colors text-center cursor-pointer ${
              subView === 'workOrders'
                ? 'bg-gradient-to-r from-[#043629] to-[#065F46] text-white shadow-xs'
                : 'text-stone-700 hover:bg-white/80'
            }`}
          >
            Work Orders ({workOrders.length})
          </button>
        </div>

        {subView !== 'workOrders' && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by society"
              value={societyFilter}
              onChange={(e) => setSocietyFilter(e.target.value)}
              className="px-3 py-2 min-h-[40px] text-xs bg-white border border-zinc-200 rounded-xl"
            >
              <option value="ALL">All Societies</option>
              {societies.map((s) => (
                <option key={s.societyId} value={s.societyId}>
                  {s.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by product"
              value={productFilter}
              onChange={(e) => setProductFilter(e.target.value)}
              className="px-3 py-2 min-h-[40px] text-xs bg-white border border-zinc-200 rounded-xl max-w-[200px]"
            >
              <option value="ALL">All Products</option>
              {productOptions.map((p) => (
                <option key={p.productId} value={p.productId}>
                  {p.name} ({p.unit})
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by payment status"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(
                  e.target.value as 'ALL' | 'PENDING' | 'COLLECTED' | 'VOIDED'
                )
              }
              className="px-3 py-2 min-h-[40px] text-xs bg-white border border-zinc-200 rounded-xl"
            >
              <option value="ALL">All Payment States</option>
              <option value="PENDING">Pending COD</option>
              <option value="COLLECTED">Collected</option>
              <option value="VOIDED">Voided / Cancelled</option>
            </select>
          </div>
        )}
      </div>

      {/* VIEW 1: Flat-by-Flat Orders & COD Ledger */}
      {subView === 'payments' && (
        <div className="border border-zinc-200 rounded-2xl bg-white overflow-hidden">
          {filteredOrders.length === 0 ? (
            <div className="p-12 text-center">
              <ReceiptIndianRupee className="w-8 h-8 text-zinc-300 mx-auto mb-3" />
              <p className="text-sm font-semibold text-zinc-900">
                No order records match this filter
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                Whenever customers book a society group deal, their order, society origin, product details, and COD earnings appear here live.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-zinc-100">
              {filteredOrders.map((order) => (
                <div
                  key={order.orderId}
                  className="p-4 hover:bg-zinc-50/70 transition-colors flex flex-col gap-3"
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-zinc-950">
                          {order.orderId}
                        </span>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
                            order.paymentStatus === 'COLLECTED'
                              ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                              : order.paymentStatus === 'VOIDED'
                              ? 'text-zinc-500 bg-zinc-100 border-zinc-200'
                              : 'text-amber-900 bg-amber-50 border-amber-200'
                          }`}
                        >
                          {order.paymentStatus} · {order.orderStatus}
                        </span>
                        <span className="text-[11px] text-zinc-500">
                          {order.createdAt
                            ? order.createdAt.toDate().toLocaleDateString('en-IN', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : 'Just now'}
                        </span>
                      </div>

                      <p className="text-xs font-bold text-emerald-900">
                        {order.societyName}{' '}
                        <span className="font-normal text-zinc-700">
                          · {order.customerName} ({order.flatNumber}) · {order.customerPhone}
                        </span>
                      </p>

                      <p className="text-xs text-zinc-700">
                        <span className="font-semibold text-zinc-900">
                          {order.quantity} × {order.productName}
                        </span>{' '}
                        ({order.unit})
                        {order.couponCode && (
                          <span className="ml-2 font-mono text-[11px] text-emerald-700">
                            Coupon: {order.couponCode} (−₹{order.discountAmount || 0})
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center justify-between lg:justify-end gap-4 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-zinc-100">
                      <div className="text-left lg:text-right">
                        <p className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                          COD Amount
                        </p>
                        <p className="font-mono text-base font-bold text-zinc-950 tabular-nums">
                          ₹{order.totalAmount.toLocaleString('en-IN')}
                        </p>
                      </div>

                      {order.orderStatus === 'CONFIRMED' &&
                      order.paymentStatus === 'PENDING' ? (
                        <button
                          type="button"
                          disabled={busyId === order.orderId}
                          onClick={() => handleConfirmCod(order)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {busyId === order.orderId
                            ? 'Confirming...'
                            : 'Collect COD'}
                        </button>
                      ) : (
                        <span className="px-3 py-1.5 text-xs font-medium text-zinc-500 bg-zinc-100 rounded-lg">
                          {order.paymentStatus === 'COLLECTED'
                            ? 'Delivered & Paid'
                            : 'Closed'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: Society-Wise x Product-Wise Delivery Dispatch View */}
      {subView === 'delivery' && (
        <div className="space-y-4">
          {societyDeliveryGroups.length === 0 ? (
            <div className="border border-zinc-200 rounded-2xl p-12 text-center bg-white">
              <Building2 className="w-8 h-8 text-zinc-300 mx-auto mb-3" />
              <p className="text-sm font-semibold text-zinc-900">
                No active delivery orders found
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                Active orders will be grouped society-wise and product-wise here for easy packing and delivery download.
              </p>
            </div>
          ) : (
            societyDeliveryGroups.map((socGroup) => (
              <div
                key={socGroup.societyId}
                className="border border-zinc-200 rounded-2xl bg-white overflow-hidden"
              >
                <div className="px-5 py-4 bg-zinc-50 border-b border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-emerald-700 shrink-0" />
                      <h3 className="text-sm sm:text-base font-bold text-zinc-950">
                        {socGroup.societyName}
                      </h3>
                    </div>
                    <p className="text-xs text-zinc-600 mt-0.5 tabular-nums">
                      {socGroup.orders.length} active orders · {socGroup.totalPacks} total packs · Total Earnings:{' '}
                      <strong className="text-zinc-950">
                        ₹{(socGroup.collected + socGroup.pending).toLocaleString('en-IN')}
                      </strong>{' '}
                      (Collected: ₹{socGroup.collected.toLocaleString('en-IN')} · Pending COD: ₹
                      {socGroup.pending.toLocaleString('en-IN')})
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        handleDownloadDeliverySheet(
                          socGroup.orders,
                          socGroup.societyName
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl whitespace-nowrap cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download Delivery PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        downloadPaymentsReportCsv(socGroup.orders, transactions);
                        onNotify(
                          `Downloaded CSV for ${socGroup.societyName} (${socGroup.orders.length} orders).`
                        );
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold text-zinc-700 bg-white hover:bg-zinc-100 border border-zinc-200 rounded-xl whitespace-nowrap cursor-pointer"
                    >
                      CSV
                    </button>
                  </div>
                </div>

                {/* Product Breakdown inside this Society */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="bg-white border-b border-zinc-200 text-xs text-zinc-500">
                      <tr>
                        <th className="py-2.5 px-4 font-semibold">Product</th>
                        <th className="py-2.5 px-4 font-semibold text-right">Orders</th>
                        <th className="py-2.5 px-4 font-semibold text-right">Total Qty to Deliver</th>
                        <th className="py-2.5 px-4 font-semibold text-right">Collected (₹)</th>
                        <th className="py-2.5 px-4 font-semibold text-right">Pending COD (₹)</th>
                        <th className="py-2.5 px-4 font-semibold text-right">Total Earnings (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {socGroup.productList.map((prod) => (
                        <tr key={prod.productId} className="hover:bg-zinc-50/70">
                          <td className="py-2.5 px-4">
                            <p className="font-semibold text-zinc-900">
                              {prod.productName}
                            </p>
                            <p className="text-[11px] text-zinc-500">{prod.unit}</p>
                          </td>
                          <td className="py-2.5 px-4 font-mono text-right text-zinc-700 tabular-nums">
                            {prod.ordersCount}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-right font-bold text-emerald-800 tabular-nums">
                            {prod.totalQty}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-right text-emerald-700 font-semibold tabular-nums">
                            ₹{prod.collected.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-right text-amber-800 tabular-nums">
                            ₹{prod.pending.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-right font-bold text-zinc-950 tabular-nums">
                            ₹{(prod.collected + prod.pending).toLocaleString('en-IN')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* VIEW 3: Product-Wise Orders & Earnings Table */}
      {subView === 'products' && (
        <div className="border border-zinc-200 rounded-2xl bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-zinc-950">
                Product-Wise Orders &amp; Earnings
              </h3>
              <p className="text-xs text-zinc-500 mt-0.5">
                Complete product-by-product quantity ordered, societies covered, collected revenue, and pending COD.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadProductEarningsPdf}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download Product Earnings PDF
            </button>
          </div>

          {productEarningsRows.length === 0 ? (
            <div className="p-12 text-center">
              <Package className="w-8 h-8 text-zinc-300 mx-auto mb-3" />
              <p className="text-sm font-semibold text-zinc-900">
                No product orders yet
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                Product-wise orders and earnings will appear here automatically as customers book group deals.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-zinc-50 border-b border-zinc-200 text-xs text-zinc-500">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Product</th>
                    <th className="py-3 px-4 font-semibold text-right">Societies</th>
                    <th className="py-3 px-4 font-semibold text-right">Orders</th>
                    <th className="py-3 px-4 font-semibold text-right">Total Qty</th>
                    <th className="py-3 px-4 font-semibold text-right">Collected (₹)</th>
                    <th className="py-3 px-4 font-semibold text-right">Pending COD (₹)</th>
                    <th className="py-3 px-4 font-semibold text-right">Total Earnings (₹)</th>
                    <th className="py-3 px-4 font-semibold text-right">Dispatch</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {productEarningsRows.map((row) => (
                    <tr key={row.productId} className="hover:bg-zinc-50/70">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-zinc-950">
                          {row.productName}
                        </p>
                        <p className="text-[11px] text-zinc-500">{row.unit}</p>
                      </td>
                      <td className="py-3 px-4 font-mono text-right text-zinc-700 tabular-nums">
                        {row.societies.size}
                      </td>
                      <td className="py-3 px-4 font-mono text-right text-zinc-700 tabular-nums">
                        {row.ordersCount}
                      </td>
                      <td className="py-3 px-4 font-mono text-right font-bold text-emerald-800 tabular-nums">
                        {row.totalQty}
                      </td>
                      <td className="py-3 px-4 font-mono text-right font-semibold text-emerald-700 tabular-nums">
                        ₹{row.collected.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-4 font-mono text-right text-amber-800 tabular-nums">
                        ₹{row.pending.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-4 font-mono text-right font-bold text-zinc-950 tabular-nums">
                        ₹{(row.collected + row.pending).toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            handleDownloadDeliverySheet(
                              row.orders,
                              row.productName
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg whitespace-nowrap cursor-pointer"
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
          )}
        </div>
      )}

      {/* VIEW 4: Purchase Work Orders */}
      {subView === 'workOrders' && (
        <div className="space-y-5">
          <div className="p-4 rounded-2xl bg-white border border-zinc-200 flex items-start gap-3 text-xs text-zinc-700">
            <Lock className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong className="text-zinc-900">Phase 1 Procurement Lock:</strong>{' '}
              Purchase Work Orders are generated with deterministic ID{' '}
              <span className="font-mono">WO_&lt;campaignId&gt;</span> and status{' '}
              <span className="font-mono font-semibold">PENDING</span> once a society reaches its group target.
            </p>
          </div>

          {targetReachedWithoutWo.length > 0 && (
            <div className="border border-emerald-200 rounded-2xl p-5 bg-emerald-50/50 space-y-3">
              <h3 className="text-sm font-semibold text-emerald-950">
                Campaigns Ready for Work Order Generation
              </h3>
              <div className="divide-y divide-emerald-200/70">
                {targetReachedWithoutWo.map((c) => (
                  <div
                    key={c.groupOrderId}
                    className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-zinc-900">
                        {c.productName} · {c.societyName}
                      </p>
                      <p className="text-xs text-zinc-600 tabular-nums">
                        {c.currentOrders} / {c.targetOrders} orders · ₹
                        {(c.currentOrders * c.bulkPrice).toLocaleString('en-IN')}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busyId === c.groupOrderId}
                      onClick={() => handleGenerateWo(c.groupOrderId)}
                      className="px-4 py-2 min-h-[40px] text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-xl whitespace-nowrap cursor-pointer"
                    >
                      {busyId === c.groupOrderId
                        ? 'Generating...'
                        : 'Generate PENDING Work Order'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {workOrders.length === 0 ? (
            <div className="border border-zinc-200 rounded-2xl p-12 text-center bg-white">
              <ClipboardCheck className="w-8 h-8 text-zinc-300 mx-auto mb-3" />
              <p className="text-sm font-semibold text-zinc-900">
                No Purchase Work Orders generated yet
              </p>
              <p className="text-xs text-zinc-500 mt-1 max-w-md mx-auto">
                When any society campaign hits 100% target volume, its unique PENDING Work Order appears here automatically.
              </p>
            </div>
          ) : (
            <div className="border border-zinc-200 rounded-2xl overflow-x-auto bg-white">
              <table className="w-full text-left text-sm">
                <thead className="bg-zinc-50 border-b border-zinc-200 text-xs text-zinc-500">
                  <tr>
                    <th className="py-3.5 px-4 font-semibold">Work Order ID</th>
                    <th className="py-3.5 px-4 font-semibold">Society &amp; Product</th>
                    <th className="py-3.5 px-4 font-semibold text-right">Qty</th>
                    <th className="py-3.5 px-4 font-semibold text-right">Total Value</th>
                    <th className="py-3.5 px-4 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {workOrders.map((wo) => (
                    <tr key={wo.workOrderId} className="hover:bg-zinc-50/70">
                      <td className="py-3.5 px-4 font-mono text-xs font-semibold text-zinc-900 whitespace-nowrap">
                        {wo.workOrderId}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-zinc-900">
                          {wo.productName}
                        </p>
                        <p className="text-xs text-zinc-500">
                          {wo.societyName} · {wo.unit}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-right font-semibold tabular-nums text-zinc-900">
                        {wo.totalQuantity}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-right font-semibold tabular-nums text-zinc-900">
                        ₹{wo.estimatedTotalValue.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        <span className="font-semibold text-amber-800">
                          {wo.status}
                        </span>
                        <span className="block text-zinc-500">
                          {wo.vendorDispatchLocked
                            ? 'Dispatch locked (Phase 2)'
                            : 'Ready'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
