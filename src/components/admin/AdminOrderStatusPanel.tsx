import { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ClipboardList,
  Download,
  FileDown,
  Package,
  Phone,
  Search,
  Truck,
} from 'lucide-react';
import {
  confirmCodCollectionAndDelivery,
  updateCustomerOrderStatusAdmin,
} from '../../services/bulkService';
import {
  exportDeliveryDispatchPdf,
  exportOrderStatusPdf,
  exportProductEarningsPdf,
} from '../../services/pdfReportService';
import type {
  CustomerOrder,
  OrderStatus,
  Product,
  Society,
} from '../../types/models';

interface AdminOrderStatusPanelProps {
  orders: CustomerOrder[];
  societies: Society[];
  products: Product[];
  adminDisplayName: string;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

type OrderViewMode = 'society' | 'product' | 'all';

function formatOrderDate(order: CustomerOrder): string {
  try {
    const dt = order.createdAt?.toDate();
    if (!dt) return 'Just now';
    return dt.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Recent';
  }
}

function getStatusBadgeClasses(status: OrderStatus): string {
  switch (status) {
    case 'DELIVERED':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'OUT_FOR_DELIVERY':
      return 'bg-blue-50 text-blue-800 border-blue-200';
    case 'PACKED':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'CANCELLED':
      return 'bg-red-50 text-red-800 border-red-200';
    default:
      return 'bg-zinc-100 text-zinc-800 border-zinc-200';
  }
}

export function AdminOrderStatusPanel({
  orders,
  societies,
  products,
  adminDisplayName,
  onNotify,
}: AdminOrderStatusPanelProps) {
  const [viewMode, setViewMode] = useState<OrderViewMode>('society');
  const [societyFilter, setSocietyFilter] = useState<string>('ALL');
  const [productFilter, setProductFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | OrderStatus>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const productOptions = useMemo(() => {
    const map = new Map<string, { productId: string; name: string }>();
    for (const p of products) {
      map.set(p.productId, { productId: p.productId, name: p.name });
    }
    for (const o of orders) {
      if (!map.has(o.productId)) {
        map.set(o.productId, { productId: o.productId, name: o.productName });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [products, orders]);

  const societyOptions = useMemo(() => {
    const map = new Map<string, { societyId: string; name: string }>();
    for (const s of societies) {
      map.set(s.societyId, { societyId: s.societyId, name: s.name });
    }
    for (const o of orders) {
      if (!map.has(o.societyId)) {
        map.set(o.societyId, { societyId: o.societyId, name: o.societyName });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [societies, orders]);

  const filteredOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return orders.filter((o) => {
      if (societyFilter !== 'ALL' && o.societyId !== societyFilter) return false;
      if (productFilter !== 'ALL' && o.productId !== productFilter) return false;
      if (statusFilter !== 'ALL' && o.orderStatus !== statusFilter) return false;
      if (q) {
        const hay = [
          o.orderId,
          o.customerName,
          o.customerPhone,
          o.flatNumber,
          o.societyName,
          o.productName,
          o.couponCode || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, societyFilter, productFilter, statusFilter, searchTerm]);

  const summary = useMemo(() => {
    const nonCancelled = filteredOrders.filter((o) => o.orderStatus !== 'CANCELLED');
    const pendingDelivery = nonCancelled.filter((o) => o.orderStatus !== 'DELIVERED');
    const delivered = nonCancelled.filter((o) => o.orderStatus === 'DELIVERED');
    const totalPacks = nonCancelled.reduce((s, o) => s + o.quantity, 0);
    const totalValue = nonCancelled.reduce((s, o) => s + o.totalAmount, 0);
    const collectedValue = nonCancelled
      .filter((o) => o.paymentStatus === 'COLLECTED')
      .reduce((s, o) => s + o.totalAmount, 0);
    return {
      totalCount: filteredOrders.length,
      pendingCount: pendingDelivery.length,
      deliveredCount: delivered.length,
      totalPacks,
      totalValue,
      collectedValue,
    };
  }, [filteredOrders]);

  const societyGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        societyId: string;
        societyName: string;
        orders: CustomerOrder[];
        totalQty: number;
        totalValue: number;
        pendingCount: number;
        deliveredCount: number;
      }
    >();
    for (const o of filteredOrders) {
      const existing = map.get(o.societyId);
      const isCancelled = o.orderStatus === 'CANCELLED';
      const isDelivered = o.orderStatus === 'DELIVERED';
      if (existing) {
        existing.orders.push(o);
        if (!isCancelled) {
          existing.totalQty += o.quantity;
          existing.totalValue += o.totalAmount;
          if (isDelivered) existing.deliveredCount += 1;
          else existing.pendingCount += 1;
        }
      } else {
        map.set(o.societyId, {
          societyId: o.societyId,
          societyName: o.societyName,
          orders: [o],
          totalQty: isCancelled ? 0 : o.quantity,
          totalValue: isCancelled ? 0 : o.totalAmount,
          pendingCount: !isCancelled && !isDelivered ? 1 : 0,
          deliveredCount: isDelivered ? 1 : 0,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.totalValue - a.totalValue);
  }, [filteredOrders]);

  const productGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        productId: string;
        productName: string;
        unit: string;
        societies: Set<string>;
        orders: CustomerOrder[];
        totalQty: number;
        totalValue: number;
        pendingCount: number;
        deliveredCount: number;
      }
    >();
    for (const o of filteredOrders) {
      const existing = map.get(o.productId);
      const isCancelled = o.orderStatus === 'CANCELLED';
      const isDelivered = o.orderStatus === 'DELIVERED';
      if (existing) {
        existing.societies.add(o.societyName);
        existing.orders.push(o);
        if (!isCancelled) {
          existing.totalQty += o.quantity;
          existing.totalValue += o.totalAmount;
          if (isDelivered) existing.deliveredCount += 1;
          else existing.pendingCount += 1;
        }
      } else {
        map.set(o.productId, {
          productId: o.productId,
          productName: o.productName,
          unit: o.unit,
          societies: new Set([o.societyName]),
          orders: [o],
          totalQty: isCancelled ? 0 : o.quantity,
          totalValue: isCancelled ? 0 : o.totalAmount,
          pendingCount: !isCancelled && !isDelivered ? 1 : 0,
          deliveredCount: isDelivered ? 1 : 0,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.totalQty - a.totalQty);
  }, [filteredOrders]);

  const activeScopeLabel = useMemo(() => {
    const parts: string[] = [];
    if (societyFilter !== 'ALL') {
      const soc = societyOptions.find((s) => s.societyId === societyFilter);
      if (soc) parts.push(soc.name);
    }
    if (productFilter !== 'ALL') {
      const prod = productOptions.find((p) => p.productId === productFilter);
      if (prod) parts.push(prod.name);
    }
    if (statusFilter !== 'ALL') {
      parts.push(statusFilter.replace(/_/g, ' '));
    }
    return parts.length > 0 ? parts.join(' · ') : 'All Societies & Products';
  }, [societyFilter, productFilter, statusFilter, societyOptions, productOptions]);

  const handleStatusChange = async (
    order: CustomerOrder,
    nextStatus: 'CONFIRMED' | 'PACKED' | 'OUT_FOR_DELIVERY'
  ) => {
    setBusyId(order.orderId);
    try {
      await updateCustomerOrderStatusAdmin(order.orderId, nextStatus);
      onNotify(
        `Order ${order.orderId} (${order.customerName}) updated to ${nextStatus.replace(/_/g, ' ')}.`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to update order status.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkDelivered = async (order: CustomerOrder) => {
    setBusyId(order.orderId);
    try {
      await confirmCodCollectionAndDelivery(order.orderId, adminDisplayName);
      onNotify(
        `Delivered & collected ₹${order.totalAmount.toLocaleString('en-IN')} from ${order.customerName} (${order.societyName}).`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to mark order delivered.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const renderOrderActionCell = (order: CustomerOrder) => {
    if (order.orderStatus === 'CANCELLED') {
      return <span className="text-[11px] text-zinc-400">Cancelled</span>;
    }
    if (order.orderStatus === 'DELIVERED') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
          <CheckCircle2 className="w-3.5 h-3.5" />
          Completed
        </span>
      );
    }

    const isBusy = busyId === order.orderId;
    return (
      <div className="flex flex-wrap items-center justify-end gap-1.5">
        <select
          aria-label={`Update status for ${order.orderId}`}
          disabled={isBusy}
          value={order.orderStatus}
          onChange={(e) => {
            const val = e.target.value as
              | 'CONFIRMED'
              | 'PACKED'
              | 'OUT_FOR_DELIVERY';
            void handleStatusChange(order, val);
          }}
          className="px-2 py-1 text-[11px] font-medium bg-white border border-zinc-200 rounded-lg focus:border-emerald-700 focus:outline-none cursor-pointer"
        >
          <option value="CONFIRMED">Confirmed</option>
          <option value="PACKED">Packed</option>
          <option value="OUT_FOR_DELIVERY">Out for Delivery</option>
        </select>
        <button
          type="button"
          disabled={isBusy}
          onClick={() => void handleMarkDelivered(order)}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
        >
          <Truck className="w-3 h-3" />
          {isBusy ? 'Saving...' : 'Deliver'}
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header + Primary PDF Downloads */}
      <div className="p-5 rounded-2xl border border-zinc-200 bg-white flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
            <ClipboardList className="w-4 h-4" />
            <span>Live Order Status &amp; Dispatch Tracker</span>
          </div>
          <h2 className="mt-1 text-lg sm:text-xl font-bold text-zinc-950">
            Customer Orders — Society-Wise &amp; Product-Wise
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Track every incoming customer order, check who ordered which product in each society, update delivery status, and export PDF sheets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={filteredOrders.length === 0}
            onClick={() => {
              const count = exportOrderStatusPdf(filteredOrders, {
                scopeLabel: activeScopeLabel,
                groupBy: viewMode,
              });
              onNotify(
                `Downloaded Order Status PDF (${count} orders · ${activeScopeLabel}).`
              );
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-xl whitespace-nowrap cursor-pointer"
          >
            <FileDown className="w-4 h-4" />
            Download Order Status PDF
          </button>
          <button
            type="button"
            disabled={filteredOrders.length === 0}
            onClick={() => {
              const count = exportDeliveryDispatchPdf(
                filteredOrders,
                activeScopeLabel
              );
              onNotify(
                `Downloaded Society Delivery Dispatch PDF (${count} active orders).`
              );
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 border border-emerald-200 rounded-xl whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Delivery Sheet PDF
          </button>
          <button
            type="button"
            disabled={filteredOrders.length === 0}
            onClick={() => {
              const count = exportProductEarningsPdf(
                filteredOrders,
                activeScopeLabel
              );
              onNotify(
                `Downloaded Product-Wise Summary PDF (${count} products).`
              );
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] text-xs font-semibold text-zinc-800 bg-zinc-100 hover:bg-zinc-200 disabled:opacity-50 rounded-xl whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Product Summary PDF
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl border border-zinc-200 bg-white">
          <p className="text-xs text-zinc-500">Matching Orders</p>
          <p className="mt-1 font-mono text-2xl font-bold text-zinc-950 tabular-nums">
            {summary.totalCount}
          </p>
          <p className="mt-0.5 text-[11px] text-zinc-500 tabular-nums">
            {summary.totalPacks} total packs ordered
          </p>
        </div>
        <div className="p-4 rounded-2xl border border-zinc-200 bg-white">
          <p className="text-xs text-zinc-500">Pending Delivery</p>
          <p className="mt-1 font-mono text-2xl font-bold text-amber-700 tabular-nums">
            {summary.pendingCount}
          </p>
          <p className="mt-0.5 text-[11px] text-zinc-500">
            Confirmed / Packed / Out
          </p>
        </div>
        <div className="p-4 rounded-2xl border border-zinc-200 bg-white">
          <p className="text-xs text-zinc-500">Delivered Orders</p>
          <p className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            {summary.deliveredCount}
          </p>
          <p className="mt-0.5 text-[11px] text-zinc-500 tabular-nums">
            Collected ₹{summary.collectedValue.toLocaleString('en-IN')}
          </p>
        </div>
        <div className="p-4 rounded-2xl border border-zinc-200 bg-white">
          <p className="text-xs text-zinc-500">Total Order Value</p>
          <p className="mt-1 font-mono text-2xl font-bold text-zinc-950 tabular-nums">
            ₹{summary.totalValue.toLocaleString('en-IN')}
          </p>
          <p className="mt-0.5 text-[11px] text-zinc-500">
            Excludes cancelled orders
          </p>
        </div>
      </div>

      {/* View Switcher + Filters */}
      <div className="p-4 rounded-2xl border border-zinc-200 bg-white space-y-3.5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Group View Tabs */}
          <div className="inline-flex items-center gap-1 p-1 bg-zinc-100 rounded-xl w-fit">
            <button
              type="button"
              onClick={() => setViewMode('society')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                viewMode === 'society'
                  ? 'bg-white text-emerald-900 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              Society-Wise ({societyGroups.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('product')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                viewMode === 'product'
                  ? 'bg-white text-emerald-900 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              Product-Wise ({productGroups.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('all')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                viewMode === 'all'
                  ? 'bg-white text-emerald-900 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              All Orders ({filteredOrders.length})
            </button>
          </div>

          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search customer, phone, flat, product..."
              className="w-full pl-9 pr-3.5 py-2 min-h-[40px] text-xs border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">
              Filter by Society
            </label>
            <select
              value={societyFilter}
              onChange={(e) => setSocietyFilter(e.target.value)}
              className="w-full px-3 py-2 min-h-[40px] text-xs bg-white border border-zinc-200 rounded-xl focus:border-emerald-700 focus:outline-none"
            >
              <option value="ALL">All Societies ({societyOptions.length})</option>
              {societyOptions.map((s) => (
                <option key={s.societyId} value={s.societyId}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">
              Filter by Product
            </label>
            <select
              value={productFilter}
              onChange={(e) => setProductFilter(e.target.value)}
              className="w-full px-3 py-2 min-h-[40px] text-xs bg-white border border-zinc-200 rounded-xl focus:border-emerald-700 focus:outline-none"
            >
              <option value="ALL">All Products ({productOptions.length})</option>
              {productOptions.map((p) => (
                <option key={p.productId} value={p.productId}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">
              Filter by Order Status
            </label>
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'ALL' | OrderStatus)
              }
              className="w-full px-3 py-2 min-h-[40px] text-xs bg-white border border-zinc-200 rounded-xl focus:border-emerald-700 focus:outline-none"
            >
              <option value="ALL">All Statuses</option>
              <option value="CONFIRMED">Confirmed</option>
              <option value="PACKED">Packed</option>
              <option value="OUT_FOR_DELIVERY">Out for Delivery</option>
              <option value="DELIVERED">Delivered</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>
        </div>
      </div>

      {/* Empty State */}
      {filteredOrders.length === 0 ? (
        <div className="p-12 rounded-2xl border border-zinc-200 bg-white text-center">
          <ClipboardList className="w-8 h-8 text-zinc-400 mx-auto mb-2.5" />
          <h3 className="text-sm font-bold text-zinc-900">
            No customer orders match the selected filter
          </h3>
          <p className="text-xs text-zinc-500 mt-1">
            When customers book group orders, they will appear here live with society, product, and delivery details.
          </p>
        </div>
      ) : viewMode === 'society' ? (
        /* SOCIETY-WISE VIEW */
        <div className="space-y-4">
          {societyGroups.map((group) => (
            <div
              key={group.societyId}
              className="border border-zinc-200 rounded-2xl bg-white overflow-hidden"
            >
              <div className="px-5 py-4 bg-zinc-50 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    <h3 className="text-sm sm:text-base font-bold text-zinc-950">
                      {group.societyName}
                    </h3>
                  </div>
                  <p className="text-xs text-zinc-600 mt-0.5 tabular-nums">
                    {group.orders.length} orders · {group.totalQty} packs · Pending:{' '}
                    <strong className="text-amber-700">{group.pendingCount}</strong> · Delivered:{' '}
                    <strong className="text-emerald-700">{group.deliveredCount}</strong> · Value:{' '}
                    <strong className="font-mono text-zinc-950">
                      ₹{group.totalValue.toLocaleString('en-IN')}
                    </strong>
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const count = exportOrderStatusPdf(group.orders, {
                        scopeLabel: group.societyName,
                        groupBy: 'society',
                      });
                      onNotify(
                        `Downloaded Order Status PDF for ${group.societyName} (${count} orders).`
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    Society PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const count = exportDeliveryDispatchPdf(
                        group.orders,
                        group.societyName
                      );
                      onNotify(
                        `Downloaded Delivery Sheet PDF for ${group.societyName} (${count} orders).`
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Dispatch PDF
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-white border-b border-zinc-200 text-xs text-zinc-500">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">Customer &amp; Flat</th>
                      <th className="py-2.5 px-4 font-semibold">Product &amp; Qty</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Payable (₹)</th>
                      <th className="py-2.5 px-4 font-semibold">Status</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {group.orders.map((order) => (
                      <tr key={order.orderId} className="hover:bg-zinc-50/70">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-zinc-950">
                            {order.customerName}
                          </p>
                          <p className="text-xs text-zinc-500 flex items-center gap-1.5 mt-0.5">
                            <span className="font-medium text-zinc-700">
                              {order.flatNumber}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-0.5 font-mono">
                              <Phone className="w-3 h-3" />
                              {order.customerPhone}
                            </span>
                          </p>
                          <p className="text-[11px] font-mono text-zinc-400 mt-0.5">
                            {order.orderId} · {formatOrderDate(order)}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-zinc-900">
                            {order.productName}
                          </p>
                          <p className="text-xs text-zinc-500 tabular-nums">
                            Qty: <strong className="text-zinc-900">{order.quantity}</strong> × ₹
                            {order.unitPrice} ({order.unit})
                          </p>
                          {order.couponCode && (order.discountAmount || 0) > 0 && (
                            <p className="text-[11px] font-semibold text-emerald-700 mt-0.5">
                              Coupon {order.couponCode} (−₹
                              {(order.discountAmount || 0).toLocaleString('en-IN')})
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          <p className="font-bold text-zinc-950">
                            ₹{order.totalAmount.toLocaleString('en-IN')}
                          </p>
                          <p className="text-[11px] text-zinc-500">
                            {order.paymentStatus === 'COLLECTED'
                              ? 'Paid'
                              : order.paymentStatus === 'VOIDED'
                              ? 'Voided'
                              : 'COD Pending'}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-block px-2 py-0.5 text-[11px] font-semibold border rounded-md whitespace-nowrap ${getStatusBadgeClasses(
                              order.orderStatus
                            )}`}
                          >
                            {order.orderStatus.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {renderOrderActionCell(order)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      ) : viewMode === 'product' ? (
        /* PRODUCT-WISE VIEW */
        <div className="space-y-4">
          {productGroups.map((group) => (
            <div
              key={group.productId}
              className="border border-zinc-200 rounded-2xl bg-white overflow-hidden"
            >
              <div className="px-5 py-4 bg-zinc-50 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Package className="w-4 h-4 text-emerald-700 shrink-0" />
                    <h3 className="text-sm sm:text-base font-bold text-zinc-950">
                      {group.productName}{' '}
                      <span className="text-xs font-normal text-zinc-500">
                        ({group.unit})
                      </span>
                    </h3>
                  </div>
                  <p className="text-xs text-zinc-600 mt-0.5 tabular-nums">
                    {group.orders.length} orders ·{' '}
                    <strong className="text-emerald-800">{group.totalQty} packs</strong> ·{' '}
                    {group.societies.size}{' '}
                    {group.societies.size === 1 ? 'society' : 'societies'} · Value:{' '}
                    <strong className="font-mono text-zinc-950">
                      ₹{group.totalValue.toLocaleString('en-IN')}
                    </strong>
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const count = exportOrderStatusPdf(group.orders, {
                        scopeLabel: group.productName,
                        groupBy: 'product',
                      });
                      onNotify(
                        `Downloaded Product Order Status PDF for ${group.productName} (${count} orders).`
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    Product PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const count = exportDeliveryDispatchPdf(
                        group.orders,
                        group.productName
                      );
                      onNotify(
                        `Downloaded Delivery Sheet PDF for ${group.productName} (${count} orders).`
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Dispatch PDF
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-white border-b border-zinc-200 text-xs text-zinc-500">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">Society &amp; Flat</th>
                      <th className="py-2.5 px-4 font-semibold">Customer &amp; Phone</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Qty</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Payable (₹)</th>
                      <th className="py-2.5 px-4 font-semibold">Status</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {group.orders.map((order) => (
                      <tr key={order.orderId} className="hover:bg-zinc-50/70">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-zinc-950">
                            {order.societyName}
                          </p>
                          <p className="text-xs text-zinc-600">{order.flatNumber}</p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-zinc-900">
                            {order.customerName}
                          </p>
                          <p className="text-xs font-mono text-zinc-500">
                            {order.customerPhone} · {formatOrderDate(order)}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-zinc-950 tabular-nums">
                          {order.quantity}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          <p className="font-bold text-zinc-950">
                            ₹{order.totalAmount.toLocaleString('en-IN')}
                          </p>
                          {order.couponCode && (order.discountAmount || 0) > 0 && (
                            <p className="text-[11px] font-sans font-semibold text-emerald-700">
                              {order.couponCode} (−₹{order.discountAmount})
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-block px-2 py-0.5 text-[11px] font-semibold border rounded-md whitespace-nowrap ${getStatusBadgeClasses(
                              order.orderStatus
                            )}`}
                          >
                            {order.orderStatus.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {renderOrderActionCell(order)}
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
        /* ALL ORDERS FLAT LIST */
        <div className="border border-zinc-200 rounded-2xl bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-zinc-50 border-b border-zinc-200 text-xs text-zinc-500">
                <tr>
                  <th className="py-3 px-4 font-semibold">Customer &amp; Date</th>
                  <th className="py-3 px-4 font-semibold">Society &amp; Flat</th>
                  <th className="py-3 px-4 font-semibold">Product &amp; Qty</th>
                  <th className="py-3 px-4 font-semibold text-right">Payable (₹)</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {filteredOrders.map((order) => (
                  <tr key={order.orderId} className="hover:bg-zinc-50/70">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-zinc-950">
                        {order.customerName}
                      </p>
                      <p className="text-xs font-mono text-zinc-500">
                        {order.customerPhone}
                      </p>
                      <p className="text-[11px] text-zinc-400">
                        {formatOrderDate(order)}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-zinc-900">
                        {order.societyName}
                      </p>
                      <p className="text-xs text-zinc-500">{order.flatNumber}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-zinc-900">
                        {order.productName}
                      </p>
                      <p className="text-xs text-zinc-500 tabular-nums">
                        Qty: <strong className="text-zinc-900">{order.quantity}</strong> × ₹
                        {order.unitPrice} ({order.unit})
                      </p>
                      {order.couponCode && (order.discountAmount || 0) > 0 && (
                        <p className="text-[11px] font-semibold text-emerald-700">
                          Coupon {order.couponCode} (−₹{order.discountAmount})
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      <p className="font-bold text-zinc-950">
                        ₹{order.totalAmount.toLocaleString('en-IN')}
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        {order.paymentStatus === 'COLLECTED'
                          ? 'Paid'
                          : order.paymentStatus === 'VOIDED'
                          ? 'Voided'
                          : 'COD Pending'}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-block px-2 py-0.5 text-[11px] font-semibold border rounded-md whitespace-nowrap ${getStatusBadgeClasses(
                          order.orderStatus
                        )}`}
                      >
                        {order.orderStatus.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {renderOrderActionCell(order)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
