import { useMemo, useState } from 'react';
import {
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  MapPin,
  Package,
  Search,
} from 'lucide-react';
import {
  confirmCodCollectionAndDelivery,
  getSocietyGoogleMapsUrl,
} from '../../services/bulkService';
import {
  exportPendingOrdersProductWisePdf,
  exportPendingOrdersSocietyWisePdf,
  resolveOrderDeliverySchedule,
  type ResolvedDeliveryInfo,
} from '../../services/pdfReportService';
import type {
  CustomerOrder,
  GroupOrder,
  Society,
} from '../../types/models';

interface AdminPendingOrdersPanelProps {
  orders: CustomerOrder[];
  societies: Society[];
  campaigns: GroupOrder[];
  adminDisplayName: string;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

type PendingViewMode = 'society' | 'product';

interface EnrichedPendingOrder {
  order: CustomerOrder;
  delivery: ResolvedDeliveryInfo;
  society: Society | undefined;
}

export function AdminPendingOrdersPanel({
  orders,
  societies,
  campaigns,
  adminDisplayName,
  onNotify,
}: AdminPendingOrdersPanelProps) {
  const [viewMode, setViewMode] = useState<PendingViewMode>('society');
  const [societyFilter, setSocietyFilter] = useState<string>('ALL');
  const [productFilter, setProductFilter] = useState<string>('ALL');
  const [dateFilter, setDateFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  const societyMap = useMemo(
    () => new Map(societies.map((s) => [s.societyId, s])),
    [societies]
  );
  const campaignMap = useMemo(
    () => new Map(campaigns.map((c) => [c.groupOrderId, c])),
    [campaigns]
  );

  const allPendingEnriched = useMemo<EnrichedPendingOrder[]>(() => {
    return orders
      .filter(
        (o) => o.orderStatus !== 'DELIVERED' && o.orderStatus !== 'CANCELLED'
      )
      .map((order) => ({
        order,
        delivery: resolveOrderDeliverySchedule(order, societyMap, campaignMap),
        society: societyMap.get(order.societyId),
      }))
      .sort((a, b) =>
        a.delivery.deliveryDateIso.localeCompare(b.delivery.deliveryDateIso)
      );
  }, [orders, societyMap, campaignMap]);

  const productOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of allPendingEnriched) {
      map.set(item.order.productId, item.order.productName);
    }
    return Array.from(map.entries())
      .map(([productId, productName]) => ({ productId, productName }))
      .sort((a, b) => a.productName.localeCompare(b.productName));
  }, [allPendingEnriched]);

  const deliveryDateOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of allPendingEnriched) {
      map.set(item.delivery.deliveryDateIso, item.delivery.deliveryDateLabel);
    }
    return Array.from(map.entries())
      .map(([iso, label]) => ({ iso, label }))
      .sort((a, b) => a.iso.localeCompare(b.iso));
  }, [allPendingEnriched]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allPendingEnriched.filter(({ order, delivery }) => {
      if (societyFilter !== 'ALL' && order.societyId !== societyFilter) {
        return false;
      }
      if (productFilter !== 'ALL' && order.productId !== productFilter) {
        return false;
      }
      if (dateFilter !== 'ALL' && delivery.deliveryDateIso !== dateFilter) {
        return false;
      }
      if (!q) return true;
      return (
        order.orderId.toLowerCase().includes(q) ||
        order.customerName.toLowerCase().includes(q) ||
        order.customerPhone.toLowerCase().includes(q) ||
        order.flatNumber.toLowerCase().includes(q) ||
        order.societyName.toLowerCase().includes(q) ||
        order.productName.toLowerCase().includes(q) ||
        delivery.deliveryDateLabel.toLowerCase().includes(q)
      );
    });
  }, [allPendingEnriched, societyFilter, productFilter, dateFilter, search]);

  const filteredOrdersOnly = useMemo(
    () => filteredItems.map((item) => item.order),
    [filteredItems]
  );

  const summaryStats = useMemo(() => {
    const totalPacks = filteredItems.reduce(
      (sum, i) => sum + i.order.quantity,
      0
    );
    const totalCod = filteredItems.reduce(
      (sum, i) => sum + i.order.totalAmount,
      0
    );
    const societyCount = new Set(filteredItems.map((i) => i.order.societyId))
      .size;
    const productCount = new Set(filteredItems.map((i) => i.order.productId))
      .size;
    return {
      ordersCount: filteredItems.length,
      totalPacks,
      totalCod,
      societyCount,
      productCount,
    };
  }, [filteredItems]);

  // Society-Wise Grouping
  const societyGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        societyId: string;
        societyName: string;
        society: Society | undefined;
        items: EnrichedPendingOrder[];
        totalPacks: number;
        totalCod: number;
        deliveryDates: Map<string, { label: string; slot: string }>;
        productTotals: Map<
          string,
          {
            productId: string;
            productName: string;
            unit: string;
            qty: number;
            cod: number;
            deliveryDateLabel: string;
            deliveryDateIso: string;
          }
        >;
      }
    >();

    for (const item of filteredItems) {
      const sid = item.order.societyId;
      let group = map.get(sid);
      if (!group) {
        group = {
          societyId: sid,
          societyName: item.order.societyName,
          society: item.society,
          items: [],
          totalPacks: 0,
          totalCod: 0,
          deliveryDates: new Map(),
          productTotals: new Map(),
        };
        map.set(sid, group);
      }
      group.items.push(item);
      group.totalPacks += item.order.quantity;
      group.totalCod += item.order.totalAmount;
      group.deliveryDates.set(item.delivery.deliveryDateIso, {
        label: item.delivery.deliveryDateLabel,
        slot: item.delivery.timeSlotLabel || item.delivery.scheduleLabel,
      });

      const pKey = `${item.order.productId}__${item.delivery.deliveryDateIso}`;
      const existingProd = group.productTotals.get(pKey);
      if (existingProd) {
        existingProd.qty += item.order.quantity;
        existingProd.cod += item.order.totalAmount;
      } else {
        group.productTotals.set(pKey, {
          productId: item.order.productId,
          productName: item.order.productName,
          unit: item.order.unit,
          qty: item.order.quantity,
          cod: item.order.totalAmount,
          deliveryDateLabel: item.delivery.deliveryDateLabel,
          deliveryDateIso: item.delivery.deliveryDateIso,
        });
      }
    }

    return Array.from(map.values())
      .map((g) => ({
        ...g,
        datesList: Array.from(g.deliveryDates.entries())
          .sort((a, b) => a[0].localeCompare(b[0]))
          .map(([, val]) => val),
        productsList: Array.from(g.productTotals.values()).sort(
          (a, b) =>
            a.deliveryDateIso.localeCompare(b.deliveryDateIso) ||
            a.productName.localeCompare(b.productName)
        ),
      }))
      .sort((a, b) => a.societyName.localeCompare(b.societyName));
  }, [filteredItems]);

  // Product-Wise Grouping
  const productGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        productId: string;
        productName: string;
        unit: string;
        items: EnrichedPendingOrder[];
        totalPacks: number;
        totalCod: number;
        societyDeliveries: Map<
          string,
          {
            societyId: string;
            societyName: string;
            deliveryDateIso: string;
            deliveryDateLabel: string;
            timeSlotLabel: string;
            ordersCount: number;
            qty: number;
            cod: number;
          }
        >;
      }
    >();

    for (const item of filteredItems) {
      const pid = item.order.productId;
      let group = map.get(pid);
      if (!group) {
        group = {
          productId: pid,
          productName: item.order.productName,
          unit: item.order.unit,
          items: [],
          totalPacks: 0,
          totalCod: 0,
          societyDeliveries: new Map(),
        };
        map.set(pid, group);
      }
      group.items.push(item);
      group.totalPacks += item.order.quantity;
      group.totalCod += item.order.totalAmount;

      const sKey = `${item.order.societyId}__${item.delivery.deliveryDateIso}`;
      const existingSoc = group.societyDeliveries.get(sKey);
      if (existingSoc) {
        existingSoc.ordersCount += 1;
        existingSoc.qty += item.order.quantity;
        existingSoc.cod += item.order.totalAmount;
      } else {
        group.societyDeliveries.set(sKey, {
          societyId: item.order.societyId,
          societyName: item.order.societyName,
          deliveryDateIso: item.delivery.deliveryDateIso,
          deliveryDateLabel: item.delivery.deliveryDateLabel,
          timeSlotLabel: item.delivery.timeSlotLabel || item.delivery.scheduleLabel,
          ordersCount: 1,
          qty: item.order.quantity,
          cod: item.order.totalAmount,
        });
      }
    }

    return Array.from(map.values())
      .map((g) => ({
        ...g,
        deliveriesList: Array.from(g.societyDeliveries.values()).sort(
          (a, b) =>
            a.deliveryDateIso.localeCompare(b.deliveryDateIso) ||
            a.societyName.localeCompare(b.societyName)
        ),
      }))
      .sort((a, b) => b.totalPacks - a.totalPacks);
  }, [filteredItems]);

  const activeScopeLabel = useMemo(() => {
    const parts: string[] = [];
    if (societyFilter !== 'ALL') {
      const soc = societyMap.get(societyFilter);
      if (soc) parts.push(soc.name);
    }
    if (productFilter !== 'ALL') {
      const prod = productOptions.find((p) => p.productId === productFilter);
      if (prod) parts.push(prod.productName);
    }
    if (dateFilter !== 'ALL') {
      const dt = deliveryDateOptions.find((d) => d.iso === dateFilter);
      if (dt) parts.push(`Delivery ${dt.label}`);
    }
    return parts.length > 0 ? parts.join(' · ') : 'All Pending Orders';
  }, [
    societyFilter,
    productFilter,
    dateFilter,
    societyMap,
    productOptions,
    deliveryDateOptions,
  ]);

  const handleMarkDelivered = async (order: CustomerOrder) => {
    setBusyOrderId(order.orderId);
    try {
      await confirmCodCollectionAndDelivery(order.orderId, adminDisplayName);
      onNotify(
        `Order ${order.orderId} marked Delivered & ₹${order.totalAmount.toLocaleString('en-IN')} COD collected.`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to mark order delivered.',
        'error'
      );
    } finally {
      setBusyOrderId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header & Dual PDF Actions */}
      <div className="p-5 sm:p-6 rounded-2xl border border-zinc-200 bg-white flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-800">
            <Clock className="w-4 h-4 shrink-0" />
            <span>Live Dispatch Queue · Society &amp; Product Delivery Planner</span>
          </div>
          <h2 className="mt-1 text-xl font-bold text-zinc-950">
            Pending Orders
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Every incoming customer order appears here live with its scheduled society delivery date. View society-wise or product-wise and download dispatch PDFs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={filteredOrdersOnly.length === 0}
            onClick={() => {
              const count = exportPendingOrdersSocietyWisePdf(
                filteredOrdersOnly,
                societies,
                campaigns,
                activeScopeLabel
              );
              onNotify(
                `Downloaded Society-Wise Pending Orders PDF (${count} orders).`
              );
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[42px] text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-45 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Society-Wise PDF
          </button>
          <button
            type="button"
            disabled={filteredOrdersOnly.length === 0}
            onClick={() => {
              const count = exportPendingOrdersProductWisePdf(
                filteredOrdersOnly,
                societies,
                campaigns,
                activeScopeLabel
              );
              onNotify(
                `Downloaded Product-Wise Pending Orders PDF (${count} orders).`
              );
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[42px] text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-45 border border-emerald-200 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Product-Wise PDF
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl border border-zinc-200 bg-white">
          <p className="text-xs text-zinc-500">Pending Orders</p>
          <p className="mt-1 font-mono text-2xl font-bold text-amber-700 tabular-nums">
            {summaryStats.ordersCount}
          </p>
          <p className="text-[11px] text-zinc-500 mt-0.5">
            Awaiting doorstep delivery
          </p>
        </div>
        <div className="p-4 rounded-2xl border border-zinc-200 bg-white">
          <p className="text-xs text-zinc-500">Total Packs to Deliver</p>
          <p className="mt-1 font-mono text-2xl font-bold text-zinc-950 tabular-nums">
            {summaryStats.totalPacks.toLocaleString('en-IN')}
          </p>
          <p className="text-[11px] text-zinc-500 mt-0.5">
            Across {summaryStats.productCount} products
          </p>
        </div>
        <div className="p-4 rounded-2xl border border-zinc-200 bg-white">
          <p className="text-xs text-zinc-500">Societies Scheduled</p>
          <p className="mt-1 font-mono text-2xl font-bold text-zinc-950 tabular-nums">
            {summaryStats.societyCount}
          </p>
          <p className="text-[11px] text-zinc-500 mt-0.5">
            With active pending deliveries
          </p>
        </div>
        <div className="p-4 rounded-2xl border border-zinc-200 bg-white">
          <p className="text-xs text-zinc-500">Pending COD to Collect</p>
          <p className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            ₹{summaryStats.totalCod.toLocaleString('en-IN')}
          </p>
          <p className="text-[11px] text-zinc-500 mt-0.5">
            Cash / UPI on delivery
          </p>
        </div>
      </div>

      {/* View Switcher + Filters */}
      <div className="p-4 sm:p-5 rounded-2xl border border-zinc-200 bg-white space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Society-Wise vs Product-Wise Mode Toggle */}
          <div className="inline-flex p-1 rounded-xl bg-zinc-100 border border-zinc-200 self-start">
            <button
              type="button"
              onClick={() => setViewMode('society')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'society'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'text-zinc-700 hover:text-zinc-950'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              Society-Wise ({societyGroups.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('product')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'product'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'text-zinc-700 hover:text-zinc-950'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              Product-Wise ({productGroups.length})
            </button>
          </div>

          {(societyFilter !== 'ALL' ||
            productFilter !== 'ALL' ||
            dateFilter !== 'ALL' ||
            search.trim() !== '') && (
            <button
              type="button"
              onClick={() => {
                setSocietyFilter('ALL');
                setProductFilter('ALL');
                setDateFilter('ALL');
                setSearch('');
              }}
              className="text-xs font-semibold text-emerald-700 hover:underline self-start sm:self-auto cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer, flat, product..."
              className="w-full pl-9 pr-3 py-2 min-h-[40px] text-xs border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700 focus:outline-none"
            />
          </div>

          <select
            value={societyFilter}
            onChange={(e) => setSocietyFilter(e.target.value)}
            aria-label="Filter pending orders by society"
            className="w-full px-3 py-2 min-h-[40px] text-xs border border-zinc-200 rounded-xl bg-white focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700 focus:outline-none"
          >
            <option value="ALL">All Societies</option>
            {societies.map((s) => (
              <option key={s.societyId} value={s.societyId}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            value={productFilter}
            onChange={(e) => setProductFilter(e.target.value)}
            aria-label="Filter pending orders by product"
            className="w-full px-3 py-2 min-h-[40px] text-xs border border-zinc-200 rounded-xl bg-white focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700 focus:outline-none"
          >
            <option value="ALL">All Products</option>
            {productOptions.map((p) => (
              <option key={p.productId} value={p.productId}>
                {p.productName}
              </option>
            ))}
          </select>

          <select
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Filter pending orders by delivery date"
            className="w-full px-3 py-2 min-h-[40px] text-xs border border-zinc-200 rounded-xl bg-white focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700 focus:outline-none"
          >
            <option value="ALL">All Delivery Dates</option>
            {deliveryDateOptions.map((d) => (
              <option key={d.iso} value={d.iso}>
                Deliver on: {d.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Empty State */}
      {filteredItems.length === 0 ? (
        <div className="p-10 rounded-2xl border border-zinc-200 bg-white text-center">
          <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto mb-2.5" />
          <p className="text-sm font-bold text-zinc-900">
            No Pending Orders Found
          </p>
          <p className="text-xs text-zinc-500 mt-1 max-w-md mx-auto">
            {allPendingEnriched.length === 0
              ? 'All incoming orders have been delivered! As soon as any customer places a new group order, it will appear here immediately with its society delivery date.'
              : 'No pending orders match your selected filters. Try resetting the filters above.'}
          </p>
        </div>
      ) : viewMode === 'society' ? (
        /* ==================== SOCIETY-WISE VIEW ==================== */
        <div className="space-y-5">
          {societyGroups.map((group) => (
            <div
              key={group.societyId}
              className="border border-zinc-200 rounded-2xl bg-white overflow-hidden"
            >
              {/* Society Card Header */}
              <div className="p-4 sm:p-5 bg-zinc-50 border-b border-zinc-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Building2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    {group.society?.societyCode && (
                      <span className="font-mono text-[11px] font-bold text-emerald-800 bg-emerald-100/80 px-2 py-0.5 rounded">
                        {group.society.societyCode}
                      </span>
                    )}
                    <h3 className="text-base font-bold text-zinc-950">
                      {group.societyName}
                    </h3>
                    {group.society && (
                      <a
                        href={getSocietyGoogleMapsUrl(group.society)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        Maps
                      </a>
                    )}
                  </div>

                  {/* Scheduled Delivery Date Strip */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                    {group.datesList.map((d) => (
                      <span
                        key={`${d.label}-${d.slot}`}
                        className="inline-flex items-center gap-1.5 font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg"
                      >
                        <CalendarClock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        Deliver on: {d.label}
                        {d.slot && (
                          <span className="font-normal text-emerald-800">
                            · {d.slot}
                          </span>
                        )}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <div className="text-right">
                    <p className="text-[11px] text-zinc-500">
                      {group.items.length} orders · {group.totalPacks} packs
                    </p>
                    <p className="font-mono text-sm font-bold text-zinc-950 tabular-nums">
                      COD ₹{group.totalCod.toLocaleString('en-IN')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const count = exportPendingOrdersSocietyWisePdf(
                        group.items.map((i) => i.order),
                        societies,
                        campaigns,
                        group.societyName
                      );
                      onNotify(
                        `Downloaded Pending Orders PDF for ${group.societyName} (${count} orders).`
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-900 bg-white hover:bg-emerald-50 border border-emerald-200 rounded-xl whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-700" />
                    Society PDF
                  </button>
                </div>
              </div>

              {/* Society Product Packing Summary Row */}
              <div className="px-4 sm:px-5 py-3 bg-emerald-50/40 border-b border-zinc-100">
                <p className="text-[11px] font-bold uppercase tracking-wide text-zinc-500 mb-2">
                  Products to Deliver in {group.societyName}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {group.productsList.map((p) => (
                    <div
                      key={`${p.productId}-${p.deliveryDateIso}`}
                      className="p-2.5 rounded-xl bg-white border border-zinc-200 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-zinc-950 truncate">
                          {p.productName}
                        </p>
                        <p className="text-[11px] text-emerald-800 font-medium mt-0.5">
                          Deliver: {p.deliveryDateLabel} · {p.unit}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono font-bold text-emerald-800 tabular-nums">
                          {p.qty} packs
                        </p>
                        <p className="font-mono text-[11px] text-zinc-500 tabular-nums">
                          ₹{p.cod.toLocaleString('en-IN')}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Flat-by-Flat Pending Orders Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-500">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">Deliver On</th>
                      <th className="py-2.5 px-4 font-semibold">Product &amp; Pack</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Qty</th>
                      <th className="py-2.5 px-4 font-semibold">Tower / Flat</th>
                      <th className="py-2.5 px-4 font-semibold">Customer &amp; Mobile</th>
                      <th className="py-2.5 px-4 font-semibold">Booked On</th>
                      <th className="py-2.5 px-4 font-semibold text-right">COD Payable</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {group.items.map(({ order, delivery }) => (
                      <tr key={order.orderId} className="hover:bg-zinc-50/70">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="font-semibold text-emerald-800">
                            {delivery.deliveryDateLabel}
                          </span>
                          {delivery.timeSlotLabel && (
                            <p className="text-[11px] text-zinc-500">
                              {delivery.timeSlotLabel}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-zinc-950">
                            {order.productName}
                          </p>
                          <p className="text-[11px] text-zinc-500">
                            {order.unit}
                            {order.couponCode
                              ? ` · Coupon ${order.couponCode} (−₹${order.discountAmount || 0})`
                              : ''}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-zinc-950 tabular-nums">
                          {order.quantity}
                        </td>
                        <td className="py-3 px-4 font-medium text-zinc-900">
                          {order.flatNumber}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-zinc-900">
                            {order.customerName}
                          </p>
                          <p className="font-mono text-[11px] text-zinc-500">
                            {order.customerPhone}
                          </p>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-zinc-600">
                          {delivery.orderDateLabel}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-zinc-950 tabular-nums">
                          ₹{order.totalAmount.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            disabled={busyOrderId === order.orderId}
                            onClick={() => void handleMarkDelivered(order)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            {busyOrderId === order.orderId
                              ? 'Saving...'
                              : 'Mark Delivered'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* ==================== PRODUCT-WISE VIEW ==================== */
        <div className="space-y-5">
          {productGroups.map((group) => (
            <div
              key={group.productId}
              className="border border-zinc-200 rounded-2xl bg-white overflow-hidden"
            >
              {/* Product Card Header */}
              <div className="p-4 sm:p-5 bg-zinc-50 border-b border-zinc-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Package className="w-4 h-4 text-emerald-700 shrink-0" />
                    <h3 className="text-base font-bold text-zinc-950">
                      {group.productName}
                    </h3>
                    <span className="text-xs font-medium text-zinc-600 bg-white border border-zinc-200 px-2 py-0.5 rounded-md">
                      {group.unit}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-500 mt-1">
                    Scheduled across{' '}
                    <strong className="text-zinc-900">
                      {new Set(group.items.map((i) => i.order.societyId)).size}
                    </strong>{' '}
                    {new Set(group.items.map((i) => i.order.societyId)).size === 1
                      ? 'society'
                      : 'societies'}{' '}
                    ·{' '}
                    <strong className="text-emerald-800">
                      {group.totalPacks} total packs
                    </strong>{' '}
                    to procure &amp; deliver
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <div className="text-right">
                    <p className="text-[11px] text-zinc-500">
                      {group.items.length} pending orders
                    </p>
                    <p className="font-mono text-sm font-bold text-zinc-950 tabular-nums">
                      COD ₹{group.totalCod.toLocaleString('en-IN')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const count = exportPendingOrdersProductWisePdf(
                        group.items.map((i) => i.order),
                        societies,
                        campaigns,
                        group.productName
                      );
                      onNotify(
                        `Downloaded Pending Orders PDF for ${group.productName} (${count} orders).`
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-900 bg-white hover:bg-emerald-50 border border-emerald-200 rounded-xl whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-700" />
                    Product PDF
                  </button>
                </div>
              </div>

              {/* Society & Delivery Date Breakdown for this Product */}
              <div className="px-4 sm:px-5 py-3 bg-emerald-50/40 border-b border-zinc-100">
                <p className="text-[11px] font-bold uppercase tracking-wide text-zinc-500 mb-2">
                  Society Delivery Schedule for {group.productName}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {group.deliveriesList.map((d) => (
                    <div
                      key={`${d.societyId}-${d.deliveryDateIso}`}
                      className="p-2.5 rounded-xl bg-white border border-zinc-200 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-zinc-950 truncate">
                          {d.societyName}
                        </p>
                        <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 mt-0.5">
                          <CalendarClock className="w-3 h-3 shrink-0" />
                          {d.deliveryDateLabel}
                        </p>
                        {d.timeSlotLabel && (
                          <p className="text-[11px] text-zinc-500 truncate">
                            {d.timeSlotLabel}
                          </p>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono font-bold text-emerald-800 tabular-nums">
                          {d.qty} packs
                        </p>
                        <p className="font-mono text-[11px] text-zinc-500 tabular-nums">
                          {d.ordersCount} ord · ₹{d.cod.toLocaleString('en-IN')}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Detailed Orders Table for this Product */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-500">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">Deliver On</th>
                      <th className="py-2.5 px-4 font-semibold">Society</th>
                      <th className="py-2.5 px-4 font-semibold">Tower / Flat</th>
                      <th className="py-2.5 px-4 font-semibold">Customer &amp; Mobile</th>
                      <th className="py-2.5 px-4 font-semibold">Booked On</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Qty</th>
                      <th className="py-2.5 px-4 font-semibold text-right">COD Payable</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {group.items.map(({ order, delivery }) => (
                      <tr key={order.orderId} className="hover:bg-zinc-50/70">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="font-semibold text-emerald-800">
                            {delivery.deliveryDateLabel}
                          </span>
                          {delivery.timeSlotLabel && (
                            <p className="text-[11px] text-zinc-500">
                              {delivery.timeSlotLabel}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 font-semibold text-zinc-950">
                          {order.societyName}
                        </td>
                        <td className="py-3 px-4 font-medium text-zinc-900">
                          {order.flatNumber}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-zinc-900">
                            {order.customerName}
                          </p>
                          <p className="font-mono text-[11px] text-zinc-500">
                            {order.customerPhone}
                          </p>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-zinc-600">
                          {delivery.orderDateLabel}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-zinc-950 tabular-nums">
                          {order.quantity}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-zinc-950 tabular-nums">
                          ₹{order.totalAmount.toLocaleString('en-IN')}
                          {order.couponCode && (
                            <p className="font-sans text-[10px] font-medium text-emerald-700">
                              {order.couponCode} (−₹{order.discountAmount || 0})
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            disabled={busyOrderId === order.orderId}
                            onClick={() => void handleMarkDelivered(order)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            {busyOrderId === order.orderId
                              ? 'Saving...'
                              : 'Mark Delivered'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
