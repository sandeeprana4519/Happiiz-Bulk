import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Download,
  Package,
  ShoppingBag,
  XCircle,
} from 'lucide-react';
import type { ResolvedSiteSettings } from '../lib/defaultSiteSettings';
import { cancelCustomerOrderTransaction } from '../services/bulkService';
import { downloadCustomerOrderInvoicePdf } from '../services/invoiceService';
import type {
  CustomerOrder,
  DeliveryRecord,
  GroupOrder,
  Society,
  TransactionRecord,
  UserProfile,
} from '../types/models';

interface OrdersViewProps {
  orders: CustomerOrder[];
  campaigns: GroupOrder[];
  societies: Society[];
  profile: UserProfile | null;
  siteSettings: ResolvedSiteSettings;
  transactions: TransactionRecord[];
  deliveries: DeliveryRecord[];
  loading: boolean;
  onBrowseDeals: () => void;
  onOrderCancelled: (message: string) => void;
}

type StatusFilter = 'ALL' | 'CONFIRMED' | 'DELIVERED' | 'CANCELLED';

function formatBookingDate(order: CustomerOrder): string {
  if (!order.createdAt) return 'Just now';
  try {
    return order.createdAt.toDate().toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Recent';
  }
}

export function OrdersView({
  orders,
  campaigns,
  societies,
  profile,
  siteSettings,
  transactions,
  deliveries,
  loading,
  onBrowseDeals,
  onOrderCancelled,
}: OrdersViewProps) {
  const [filter, setFilter] = useState<StatusFilter>('ALL');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const campaignMap = useMemo(() => {
    const map = new Map<string, GroupOrder>();
    campaigns.forEach((c) => map.set(c.groupOrderId, c));
    return map;
  }, [campaigns]);

  const societyMap = useMemo(() => {
    const map = new Map<string, Society>();
    societies.forEach((s) => map.set(s.societyId, s));
    return map;
  }, [societies]);

  const txnMap = useMemo(() => {
    const map = new Map<string, TransactionRecord>();
    transactions.forEach((t) => map.set(t.transactionId, t));
    return map;
  }, [transactions]);

  const deliveryMap = useMemo(() => {
    const map = new Map<string, DeliveryRecord>();
    deliveries.forEach((d) => map.set(d.orderId, d));
    return map;
  }, [deliveries]);

  const handleDownloadOrderInvoice = (order: CustomerOrder) => {
    const campaign = campaignMap.get(order.groupOrderId);
    const society = societyMap.get(order.societyId);
    const deliverySchedule =
      society?.deliverySchedule?.trim() ||
      campaign?.deliveryDateLabel ||
      'Scheduled Society Gate Drop';
    const orderDate = order.createdAt ? order.createdAt.toDate() : new Date();
    const paymentStatusLabel =
      order.paymentStatus === 'COLLECTED'
        ? 'Paid & Collected'
        : order.paymentStatus === 'VOIDED'
        ? 'Voided (Cancelled)'
        : 'Payable on Delivery';
    const derivedMrp =
      campaign?.mrp ??
      Math.round(
        order.unitPrice +
          Math.max(
            0,
            (order.savingsAmount - (order.discountAmount || 0)) /
              Math.max(1, order.quantity)
          )
      );

    downloadCustomerOrderInvoicePdf({
      orderId: order.orderId,
      transactionId: order.transactionId,
      orderDate,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      societyName: order.societyName,
      tower: profile?.tower,
      flatNumber: order.flatNumber,
      productName: order.productName,
      unit: order.unit,
      quantity: order.quantity,
      mrp: derivedMrp,
      unitPrice: order.unitPrice,
      discountAmount: order.discountAmount || 0,
      deliveryCharge: order.deliveryCharge || 0,
      couponCode: order.couponCode || undefined,
      totalAmount: order.totalAmount,
      savingsAmount: order.savingsAmount,
      paymentMethod:
        order.paymentMethod === 'COD'
          ? 'Cash on Delivery (COD)'
          : order.paymentMethod,
      paymentStatus: paymentStatusLabel,
      orderStatus: order.orderStatus,
      deliverySchedule,
      siteSettings,
    });
  };

  const filteredOrders = useMemo(() => {
    if (filter === 'ALL') return orders;
    return orders.filter((o) => o.orderStatus === filter);
  }, [orders, filter]);

  const totalSavings = useMemo(
    () =>
      orders
        .filter((o) => o.orderStatus !== 'CANCELLED')
        .reduce((sum, o) => sum + o.savingsAmount, 0),
    [orders]
  );

  const handleCancel = async (order: CustomerOrder) => {
    setCancellingId(order.orderId);
    setErrorMsg(null);
    try {
      await cancelCustomerOrderTransaction(order.orderId);
      onOrderCancelled(`Order ${order.orderId} cancelled and removed from the group pool.`);
    } catch (err) {
      let friendly = 'Could not cancel order.';
      if (err instanceof Error) {
        try {
          const parsed = JSON.parse(err.message);
          friendly = parsed.error || err.message;
        } catch {
          friendly = err.message;
        }
      }
      setErrorMsg(friendly);
    } finally {
      setCancellingId(null);
    }
  };

  const counts = useMemo(
    () => ({
      ALL: orders.length,
      CONFIRMED: orders.filter((o) => o.orderStatus === 'CONFIRMED').length,
      DELIVERED: orders.filter((o) => o.orderStatus === 'DELIVERED').length,
      CANCELLED: orders.filter((o) => o.orderStatus === 'CANCELLED').length,
    }),
    [orders]
  );

  const filterTabs: {
    id: StatusFilter;
    label: string;
    activeClass: string;
    inactiveClass: string;
  }[] = [
    {
      id: 'ALL',
      label: 'All Orders',
      activeClass: 'bg-[#052E24] text-white border-[#052E24] shadow-xs',
      inactiveClass: 'bg-emerald-50/80 text-emerald-950 border-emerald-200 hover:bg-emerald-100',
    },
    {
      id: 'CONFIRMED',
      label: 'Confirmed',
      activeClass: 'bg-indigo-600 text-white border-indigo-600 shadow-xs',
      inactiveClass: 'bg-indigo-50/80 text-indigo-900 border-indigo-200 hover:bg-indigo-100',
    },
    {
      id: 'DELIVERED',
      label: 'Delivered',
      activeClass: 'bg-teal-600 text-white border-teal-600 shadow-xs',
      inactiveClass: 'bg-teal-50/80 text-teal-900 border-teal-200 hover:bg-teal-100',
    },
    {
      id: 'CANCELLED',
      label: 'Cancelled',
      activeClass: 'bg-rose-600 text-white border-rose-600 shadow-xs',
      inactiveClass: 'bg-rose-50/80 text-rose-900 border-rose-200 hover:bg-rose-100',
    },
  ];

  return (
    <section className="max-w-6xl mx-auto px-2.5 sm:px-6 lg:px-8 py-4 sm:py-7">
      {/* Compact Stylish Colored Header */}
      <div className="p-3.5 sm:p-5 rounded-2xl bg-gradient-to-r from-[#052E24] via-[#064E3B] to-[#065F46] text-white flex items-center justify-between gap-3 mb-3.5 sm:mb-5 shadow-xs">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white/15 border border-white/15 flex items-center justify-center shrink-0">
            <ShoppingBag className="w-4 h-4 sm:w-5 sm:h-5 text-amber-300" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-base sm:text-xl font-bold tracking-tight text-white leading-tight">
              My Orders
            </h1>
            <p className="text-[11px] sm:text-xs text-emerald-100/85 truncate">
              {orders.length} total bookings · Cash on Delivery
            </p>
          </div>
        </div>

        {totalSavings > 0 && (
          <div className="text-right shrink-0 bg-white/10 border border-white/15 rounded-xl px-2.5 py-1.5 sm:px-3.5 sm:py-2">
            <p className="text-[9.5px] sm:text-[11px] text-emerald-100/80 leading-tight">
              Total Saved
            </p>
            <p className="font-mono text-sm sm:text-lg font-bold text-amber-300 tabular-nums leading-tight mt-0.5">
              ₹{totalSavings.toLocaleString('en-IN')}
            </p>
          </div>
        )}
      </div>

      {/* 2-Row Colorful Status Filter Grid (2x2 on Mobile, 4-Across on Desktop) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4 sm:mb-5">
        {filterTabs.map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`flex items-center justify-between gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold rounded-xl border transition-all cursor-pointer ${
                active ? tab.activeClass : tab.inactiveClass
              }`}
            >
              <span className="truncate">{tab.label}</span>
              <span
                className={`font-mono text-[11px] px-1.5 py-0.5 rounded-md tabular-nums ${
                  active ? 'bg-white/20 text-white' : 'bg-white/80 text-current'
                }`}
              >
                {counts[tab.id]}
              </span>
            </button>
          );
        })}
      </div>

      {errorMsg && (
        <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2 text-xs text-red-800">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="border border-stone-200 rounded-xl p-3 bg-white animate-pulse space-y-2.5"
            >
              <div className="h-3 w-20 bg-stone-100 rounded" />
              <div className="flex gap-2">
                <div className="w-11 h-11 bg-stone-100 rounded-lg shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3 w-full bg-stone-100 rounded" />
                  <div className="h-3 w-2/3 bg-stone-100 rounded" />
                </div>
              </div>
              <div className="h-7 w-full bg-stone-100 rounded-lg" />
            </div>
          ))}
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="border border-stone-200 rounded-2xl p-8 sm:p-12 text-center bg-white">
          <ShoppingBag className="w-7 h-7 text-emerald-700 mx-auto mb-2.5" />
          <h2 className="text-base font-semibold text-[#052E24]">
            {filter === 'ALL'
              ? 'No group orders placed yet'
              : `No ${filter.toLowerCase()} orders`}
          </h2>
          <p className="text-xs sm:text-sm text-stone-600 mt-1 max-w-md mx-auto">
            Join an active staple deal in your residential society to lock in wholesale rates with Cash on Delivery.
          </p>
          <button
            type="button"
            onClick={onBrowseDeals}
            className="mt-4 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#065F46] hover:bg-[#052E24] rounded-xl transition-colors cursor-pointer"
          >
            Explore Group Deals
          </button>
        </div>
      ) : (
        /* Compact 2-Orders-Per-Row Mobile Grid */
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4 items-start">
          {filteredOrders.map((order) => {
            const campaign = campaignMap.get(order.groupOrderId);
            const txn = txnMap.get(order.transactionId);
            const delivery = deliveryMap.get(order.orderId);
            const isExpanded = expandedId === order.orderId;
            const canCancel =
              order.orderStatus === 'CONFIRMED' &&
              (!campaign || campaign.status === 'ACTIVE');

            const statusBannerClass =
              order.orderStatus === 'CANCELLED'
                ? 'bg-rose-50 border-b border-rose-100 text-rose-800'
                : order.orderStatus === 'DELIVERED'
                ? 'bg-teal-50 border-b border-teal-100 text-teal-800'
                : order.orderStatus === 'PACKED' ||
                  order.orderStatus === 'OUT_FOR_DELIVERY'
                ? 'bg-amber-50 border-b border-amber-100 text-amber-800'
                : 'bg-indigo-50 border-b border-indigo-100 text-indigo-800';

            const shortDate = order.createdAt
              ? order.createdAt.toDate().toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                })
              : 'Today';

            return (
              <article
                key={order.orderId}
                className={`border border-stone-200 rounded-xl sm:rounded-2xl bg-white overflow-hidden flex flex-col shadow-2xs transition-all ${
                  isExpanded ? 'col-span-2 lg:col-span-3 ring-1 ring-emerald-700/30' : ''
                }`}
              >
                {/* Colorful Compact Top Status Strip */}
                <div
                  className={`px-2.5 py-1.5 sm:px-3.5 sm:py-2 flex items-center justify-between gap-1 text-[10px] sm:text-xs font-bold ${statusBannerClass}`}
                >
                  <span className="truncate uppercase tracking-wide">
                    {order.orderStatus.replace(/_/g, ' ')}
                  </span>
                  <span className="font-mono font-medium opacity-80 shrink-0">
                    {shortDate}
                  </span>
                </div>

                {/* Compact Order Card Body */}
                <div className="p-2.5 sm:p-3.5 flex-1 flex flex-col">
                  <div className="flex items-start gap-2 sm:gap-3 min-w-0">
                    <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-lg overflow-hidden bg-stone-100 border border-stone-200 shrink-0 flex items-center justify-center">
                      {order.productImage ? (
                        <img
                          src={order.productImage}
                          alt={order.productName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Package className="w-4 h-4 text-stone-400" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <h3 className="text-[11.5px] sm:text-sm font-bold text-[#052E24] leading-tight line-clamp-2 min-h-[28px] sm:min-h-[36px]">
                        {order.productName}
                      </h3>
                      <p className="mt-0.5 text-[10px] sm:text-xs text-stone-500 truncate tabular-nums">
                        Qty <strong className="text-stone-800">{order.quantity}</strong> × ₹
                        {order.unitPrice}
                      </p>
                    </div>
                  </div>

                  {/* Compact Price & Savings Strip */}
                  <div className="mt-2.5 pt-2 border-t border-stone-100 flex items-baseline justify-between gap-1 flex-wrap">
                    <span className="font-mono text-sm sm:text-base font-bold text-stone-950 tabular-nums">
                      ₹{order.totalAmount.toLocaleString('en-IN')}
                    </span>
                    <span className="text-[10px] sm:text-xs font-semibold text-emerald-700 tabular-nums truncate">
                      Saved ₹{order.savingsAmount.toLocaleString('en-IN')}
                    </span>
                  </div>

                  <p className="mt-1 text-[9.5px] sm:text-[11px] text-stone-500 truncate">
                    {order.paymentMethod} ·{' '}
                    {order.paymentStatus === 'PENDING'
                      ? 'Pay at Delivery'
                      : order.paymentStatus === 'COLLECTED'
                      ? 'Paid'
                      : 'Voided'}
                    {(order.deliveryCharge || 0) > 0
                      ? ` · Del ₹${order.deliveryCharge}`
                      : ''}
                  </p>

                  {/* Compact Action Buttons */}
                  <div className="mt-2.5 pt-1 flex items-center gap-1.5">
                    {order.orderStatus !== 'CANCELLED' && (
                      <button
                        type="button"
                        onClick={() => handleDownloadOrderInvoice(order)}
                        className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 min-h-[32px] text-[10.5px] sm:text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Download className="w-3 h-3 shrink-0" />
                        <span>Bill</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedId(isExpanded ? null : order.orderId)
                      }
                      className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 min-h-[32px] text-[10.5px] sm:text-xs font-semibold text-stone-700 bg-stone-50 hover:bg-stone-100 border border-stone-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <span>{isExpanded ? 'Hide' : 'Details'}</span>
                      {isExpanded ? (
                        <ChevronUp className="w-3 h-3 shrink-0" />
                      ) : (
                        <ChevronDown className="w-3 h-3 shrink-0" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Expandable Full Order Details */}
                {isExpanded && (
                  <div className="px-3.5 sm:px-5 pb-4 pt-3.5 border-t border-stone-200 bg-stone-50/80 space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div className="p-2.5 rounded-xl bg-white border border-stone-200">
                        <p className="text-[11px] text-stone-500">Order &amp; COD Status</p>
                        <p className="mt-0.5 font-semibold text-stone-900">
                          {(txn?.codCollectionStatus || order.codCollectionStatus).replace(
                            /_/g,
                            ' '
                          )}
                        </p>
                        <p className="mt-0.5 font-mono text-[10.5px] text-stone-500 truncate">
                          ID: {order.orderId} · {formatBookingDate(order)}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white border border-stone-200">
                        <p className="text-[11px] text-stone-500">Group Progress</p>
                        <p className="mt-0.5 font-semibold text-stone-900 tabular-nums">
                          {campaign
                            ? `${campaign.currentOrders} / ${campaign.targetOrders} orders (${campaign.status.replace(/_/g, ' ')})`
                            : 'Synced with campaign'}
                        </p>
                        <p className="mt-0.5 text-[11px] text-emerald-700 font-medium">
                          {campaign?.deliveryDateLabel || 'Scheduled society drop'}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white border border-stone-200">
                        <p className="text-[11px] text-stone-500">Delivery Recipient</p>
                        <p className="mt-0.5 font-semibold text-stone-900">
                          {order.customerName} · {order.flatNumber}
                        </p>
                        <p className="mt-0.5 text-[11px] text-stone-500">
                          {order.societyName} · {order.customerPhone}
                          {delivery ? ` · ${delivery.deliveryStatus}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <p className="text-[11px] text-stone-500 max-w-xl">
                        {order.orderStatus === 'CANCELLED'
                          ? 'This order was cancelled and its Cash on Delivery obligation has been voided.'
                          : order.orderStatus === 'DELIVERED'
                          ? 'Delivered to your flat and Cash on Delivery collection confirmed.'
                          : canCancel
                          ? 'Free cancellation is open because your society campaign is still collecting orders.'
                          : 'Cancellation is locked because this society campaign reached 100% target and entered procurement.'}
                      </p>

                      {canCancel && (
                        <button
                          type="button"
                          disabled={cancellingId === order.orderId}
                          onClick={() => handleCancel(order)}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-rose-700 bg-white border border-rose-200 hover:bg-rose-50 disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          {cancellingId === order.orderId
                            ? 'Cancelling...'
                            : 'Cancel Order'}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

