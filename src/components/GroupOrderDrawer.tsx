import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Download,
  Lock,
  Mail,
  Minus,
  Package,
  Phone,
  Plus,
  ShieldCheck,
  Truck,
  X,
} from 'lucide-react';
import { useAuth, type AuthPortalMode } from '../context/AuthContext';
import type { ResolvedSiteSettings } from '../lib/defaultSiteSettings';
import {
  generateIdempotencyKey,
  placeGroupOrderTransaction,
  resolveDeliveryCharge,
  type PlaceOrderResult,
} from '../services/bulkService';
import {
  downloadCustomerOrderInvoicePdf,
  splitResidenceParts,
} from '../services/invoiceService';
import type { GroupOrder, Product, Society } from '../types/models';
import { DietaryBadge } from './DietaryBadge';

interface GroupOrderDrawerProps {
  campaign: GroupOrder | null;
  product: Product | null;
  selectedSociety?: Society | null;
  siteSettings: ResolvedSiteSettings;
  isPreviewCatalog: boolean;
  onClose: () => void;
  onViewOrders: () => void;
  onViewProfile?: () => void;
  onOpenAuth: (portal: AuthPortalMode, mode?: 'login' | 'signup') => void;
  onOrderSuccess: (message: string) => void;
}

export function GroupOrderDrawer({
  campaign,
  product,
  selectedSociety = null,
  siteSettings,
  isPreviewCatalog,
  onClose,
  onViewOrders,
  onViewProfile,
  onOpenAuth,
  onOrderSuccess,
}: GroupOrderDrawerProps) {
  const { firebaseUser, profile, isAdmin, needsEmailVerification } = useAuth();

  const [quantity, setQuantity] = useState(1);
  const [idempotencyKey, setIdempotencyKey] = useState(() =>
    generateIdempotencyKey()
  );
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{
    result: PlaceOrderResult;
    bookedAt: Date;
    bookedQty: number;
    bookedUnitPrice: number;
    bookedMrp: number;
  } | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [activeImgIndex, setActiveImgIndex] = useState(0);

  useEffect(() => {
    if (campaign) {
      setQuantity(1);
      setError(null);
      setReceipt(null);
      setImgFailed(false);
      setActiveImgIndex(0);
      submittingRef.current = false;
      setIdempotencyKey(generateIdempotencyKey());
    }
  }, [campaign?.groupOrderId]);

  if (!campaign) return null;

  // Strictly locked delivery details derived directly from customer's registered profile
  const lockedCustomerName = (
    profile?.displayName ||
    firebaseUser?.displayName ||
    ''
  ).trim();
  const lockedCustomerPhone = (profile?.phone || '').trim();
  const lockedSocietyName = (
    profile?.societyName ||
    campaign.societyName ||
    ''
  ).trim();
  const residence = splitResidenceParts(profile?.tower, profile?.flatNumber);
  const lockedTower = residence.tower;
  const lockedFlat = residence.flat;
  const lockedCombinedFlat =
    residence.combined !== '-' ? residence.combined : lockedFlat;
  const isPhoneMissing = lockedCustomerPhone.length < 6;

  const deliveryScheduleText =
    selectedSociety?.deliverySchedule?.trim() ||
    campaign.deliveryDateLabel ||
    'Scheduled Society Gate Drop';

  const galleryImages =
    product?.imageUrls && product.imageUrls.length > 0
      ? product.imageUrls
      : [campaign.productImage];
  const currentImage = galleryImages[activeImgIndex] || campaign.productImage;

  const progressPct = Math.min(
    100,
    Math.round(
      (campaign.currentOrders / Math.max(1, campaign.targetOrders)) * 100
    )
  );
  const slotsAvailable = Math.max(
    0,
    campaign.maxCapacity - campaign.currentOrders
  );
  const maxSelectableQty = Math.max(
    1,
    Math.min(campaign.maxOrderQty, slotsAvailable)
  );
  const unitSavings = Math.max(0, campaign.mrp - campaign.bulkPrice);
  const lineSubtotal = campaign.bulkPrice * quantity;
  const deliveryCharge = product
    ? resolveDeliveryCharge(product.deliveryCharge, selectedSociety?.deliveryCharge)
    : resolveDeliveryCharge(campaign.deliveryCharge, selectedSociety?.deliveryCharge);
  const lineTotal =
    Math.round((lineSubtotal + deliveryCharge) * 100) / 100;
  const lineSavings = Math.round(unitSavings * quantity * 100) / 100;
  const isSocietyMismatch =
    Boolean(profile?.societyId) && profile?.societyId !== campaign.societyId;
  const isClosed = campaign.status !== 'ACTIVE' || slotsAvailable === 0;

  const handleDownloadInvoice = () => {
    if (!receipt) return;
    downloadCustomerOrderInvoicePdf({
      orderId: receipt.result.orderId,
      transactionId: receipt.result.transactionId,
      orderDate: receipt.bookedAt,
      customerName: lockedCustomerName || 'Resident',
      customerPhone: lockedCustomerPhone || '-',
      societyName: lockedSocietyName || campaign.societyName,
      tower: lockedTower !== '-' ? lockedTower : '',
      flatNumber: lockedFlat !== '-' ? lockedFlat : lockedCombinedFlat,
      productName: campaign.productName,
      unit: campaign.unit,
      quantity: receipt.bookedQty,
      mrp: receipt.bookedMrp,
      unitPrice: receipt.bookedUnitPrice,
      discountAmount: 0,
      deliveryCharge: receipt.result.deliveryCharge || 0,
      totalAmount: receipt.result.totalAmount,
      savingsAmount: receipt.result.savingsAmount,
      paymentMethod: 'Cash on Delivery (COD)',
      paymentStatus: 'Payable on Delivery',
      orderStatus: 'CONFIRMED',
      deliverySchedule: deliveryScheduleText,
      siteSettings,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || submittingRef.current || receipt) return;

    if (isPhoneMissing) {
      setError(
        'Your registered Mobile Number is missing. Please update your Mobile Number in My Profile first.'
      );
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setError(null);

    try {
      const res = await placeGroupOrderTransaction({
        userId: firebaseUser.uid,
        customerName: lockedCustomerName || 'Resident',
        customerPhone: lockedCustomerPhone,
        flatNumber: lockedCombinedFlat || 'Flat',
        groupOrderId: campaign.groupOrderId,
        quantity,
        idempotencyKey,
        isAdmin,
      });

      setReceipt({
        result: res,
        bookedAt: new Date(),
        bookedQty: quantity,
        bookedUnitPrice: campaign.bulkPrice,
        bookedMrp: campaign.mrp,
      });
      onOrderSuccess(
        res.targetReached
          ? `Order confirmed! ${campaign.productName} reached 100% society target.`
          : `Order confirmed for ${quantity} × ${campaign.productName} (COD ₹${res.totalAmount}).`
      );
    } catch (err) {
      let friendly = 'Unable to complete booking. Please try again.';
      if (err instanceof Error) {
        try {
          const parsed = JSON.parse(err.message);
          friendly = parsed.error || err.message;
        } catch {
          friendly = err.message;
        }
      }
      setError(friendly);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-zinc-950/60 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-product-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white w-full max-w-2xl max-h-[92vh] rounded-2xl flex flex-col border border-zinc-200 shadow-2xl overflow-hidden my-auto">
        {/* Centered Modal Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-zinc-200 flex items-center justify-between gap-4 shrink-0 bg-white">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-zinc-500">
              <DietaryBadge
                type={campaign.dietaryType || product?.dietaryType || 'VEG'}
                showLabel
              />
              <span aria-hidden="true">·</span>
              <span className="truncate">
                {firebaseUser && profile?.societyId
                  ? `${lockedSocietyName} · ${campaign.category}`
                  : `Group Deal · ${campaign.category}`}
              </span>
            </div>
            <h2
              id="modal-product-title"
              className="mt-0.5 text-base sm:text-lg font-bold text-zinc-950 truncate"
            >
              {receipt ? 'Order Confirmed & Invoice Ready' : campaign.productName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close group order modal"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5">
          {receipt ? (
            <div className="space-y-5">
              {/* Success Banner */}
              <div className="p-4 sm:p-5 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-base font-bold text-emerald-950">
                      Order Booked Successfully (Cash on Delivery)
                    </h3>
                    <p className="text-xs text-emerald-900/80 mt-0.5 leading-relaxed">
                      Your order is confirmed for {lockedSocietyName}. Download and save your invoice below.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadInvoice}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                >
                  <Download className="w-4 h-4" />
                  Download Invoice (PDF)
                </button>
              </div>

              {receipt.result.targetReached && (
                <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200 text-xs text-zinc-800">
                  <p className="font-semibold text-emerald-800">
                    Group Target Unlocked (100%)
                  </p>
                  <p className="text-zinc-600 mt-0.5 leading-relaxed">
                    This campaign has reached its target volume and is locked for society procurement and dispatch.
                  </p>
                </div>
              )}

              {/* Printable-style Order & Delivery Summary */}
              <div className="rounded-2xl border border-zinc-200 overflow-hidden">
                <div className="px-4 py-3 bg-zinc-50 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-zinc-800">
                    Order Invoice Summary
                  </span>
                  <span className="font-mono font-semibold text-emerald-800">
                    {receipt.result.orderId}
                  </span>
                </div>

                <div className="px-4 divide-y divide-zinc-100 text-xs sm:text-sm">
                  <div className="py-2.5 flex justify-between gap-4">
                    <span className="text-zinc-500">Product &amp; Quantity</span>
                    <span className="font-semibold text-zinc-950 text-right">
                      {receipt.bookedQty} × {campaign.productName} ({campaign.unit})
                    </span>
                  </div>
                  <div className="py-2.5 flex justify-between gap-4">
                    <span className="text-zinc-500">Customer Name &amp; Mobile</span>
                    <span className="font-medium text-zinc-900 text-right">
                      {lockedCustomerName} · {lockedCustomerPhone}
                    </span>
                  </div>
                  <div className="py-2.5 flex justify-between gap-4">
                    <span className="text-zinc-500">Delivery Address</span>
                    <span className="font-medium text-zinc-900 text-right">
                      {lockedTower !== '-' ? `Tower ${lockedTower}, ` : ''}
                      Flat {lockedFlat}, {lockedSocietyName}
                    </span>
                  </div>
                  <div className="py-2.5 flex justify-between gap-4">
                    <span className="text-zinc-500 inline-flex items-center gap-1.5">
                      <CalendarClock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      Estimated Delivery
                    </span>
                    <span className="font-semibold text-emerald-800 text-right">
                      {deliveryScheduleText}
                    </span>
                  </div>
                  <div className="py-2.5 flex justify-between gap-4">
                    <span className="text-zinc-500">Payment Method</span>
                    <span className="font-medium text-zinc-900 text-right">
                      Cash on Delivery (Cash / UPI at Doorstep)
                    </span>
                  </div>
                  <div className="py-2.5 flex justify-between gap-4">
                    <span className="text-zinc-500">Items Rate</span>
                    <span className="font-mono font-medium text-zinc-900 tabular-nums">
                      ₹{(receipt.bookedUnitPrice * receipt.bookedQty).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="py-2.5 flex justify-between gap-4">
                    <span className="text-zinc-500">Delivery Charge</span>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        (receipt.result.deliveryCharge || 0) > 0
                          ? 'text-zinc-900'
                          : 'text-emerald-700'
                      }`}
                    >
                      {(receipt.result.deliveryCharge || 0) > 0
                        ? `+₹${receipt.result.deliveryCharge.toLocaleString('en-IN')}`
                        : 'Free'}
                    </span>
                  </div>
                  <div className="py-2.5 flex justify-between gap-4">
                    <span className="text-zinc-500">Total Savings vs MRP</span>
                    <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                      Saved ₹{receipt.result.savingsAmount.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="py-3 flex justify-between items-center gap-4 bg-emerald-50/50 -mx-4 px-4">
                    <span className="font-bold text-zinc-950">
                      Amount Payable on Delivery
                    </span>
                    <span className="font-mono text-lg font-bold text-emerald-900 tabular-nums">
                      ₹{receipt.result.totalAmount.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Support Contact Card (also included at bottom of downloaded Invoice PDF) */}
              <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200 space-y-2 text-xs">
                <p className="font-bold text-zinc-900">
                  Need Help? Customer Support Contact
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-zinc-700">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Phone className="w-3.5 h-3.5 text-emerald-700" />
                    {siteSettings.supportPhone}
                  </span>
                  {siteSettings.whatsappNumber &&
                    siteSettings.whatsappNumber !== siteSettings.supportPhone && (
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <Phone className="w-3.5 h-3.5 text-emerald-700" />
                        WhatsApp: {siteSettings.whatsappNumber}
                      </span>
                    )}
                  {siteSettings.supportEmail && (
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <Mail className="w-3.5 h-3.5 text-emerald-700" />
                      {siteSettings.supportEmail}
                    </span>
                  )}
                </div>
                {siteSettings.officeAddress && (
                  <p className="text-[11px] text-zinc-500 leading-relaxed">
                    {siteSettings.officeAddress}
                  </p>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleDownloadInvoice}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Download Invoice
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onViewOrders();
                  }}
                  className="px-5 py-3 min-h-[44px] text-sm font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                >
                  My Orders
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-3 min-h-[44px] text-sm font-medium text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Compact Product Overview Row (Small Image + Key Details) */}
              <div className="p-4 rounded-2xl bg-zinc-50 border border-zinc-200 flex flex-col sm:flex-row gap-4 items-start">
                <div className="flex flex-row sm:flex-col items-center gap-2 shrink-0">
                  <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden bg-white border border-zinc-200 shrink-0">
                    {!imgFailed ? (
                      <img
                        src={currentImage}
                        alt={campaign.productName}
                        referrerPolicy="no-referrer"
                        onError={() => setImgFailed(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-zinc-400 p-2">
                        <Package className="w-6 h-6" />
                      </div>
                    )}
                  </div>

                  {galleryImages.length > 1 && (
                    <div className="flex flex-wrap sm:justify-center gap-1.5 max-w-[104px]">
                      {galleryImages.slice(0, 4).map((imgUrl, idx) => (
                        <button
                          key={`${idx}-${imgUrl.slice(0, 16)}`}
                          type="button"
                          onClick={() => {
                            setActiveImgIndex(idx);
                            setImgFailed(false);
                          }}
                          aria-label={`View photo ${idx + 1}`}
                          className={`w-6 h-6 rounded-md overflow-hidden border transition-all cursor-pointer ${
                            activeImgIndex === idx
                              ? 'border-emerald-700 ring-1 ring-emerald-700'
                              : 'border-zinc-200 opacity-70 hover:opacity-100'
                          }`}
                        >
                          <img
                            src={imgUrl}
                            alt={`${campaign.productName} ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex-1 min-w-0 w-full">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="flex items-baseline gap-2">
                      <span className="font-mono text-2xl font-bold text-zinc-950 tabular-nums">
                        ₹{campaign.bulkPrice}
                      </span>
                      <span className="font-mono text-xs text-zinc-400 line-through tabular-nums">
                        ₹{campaign.mrp}
                      </span>
                      <span className="text-xs font-semibold text-emerald-700 tabular-nums">
                        Save ₹{unitSavings} / {campaign.unit}
                      </span>
                    </div>
                    <span className="text-xs font-medium text-zinc-600 bg-white border border-zinc-200 px-2 py-0.5 rounded-md">
                      {campaign.unit}
                    </span>
                  </div>

                  {(campaign.shortDescription ||
                    product?.shortDescription ||
                    product?.description) && (
                    <p className="mt-1.5 text-xs text-zinc-600 leading-relaxed line-clamp-2">
                      {campaign.shortDescription ||
                        product?.shortDescription ||
                        product?.description}
                    </p>
                  )}

                  {/* Compact Progress & Delivery Strip */}
                  <div className="mt-3 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span className="text-zinc-800 tabular-nums">
                        {campaign.currentOrders} / {campaign.targetOrders} orders booked
                      </span>
                      <span className="text-emerald-700 tabular-nums">
                        {campaign.remainingOrders > 0
                          ? `${campaign.remainingOrders} left to unlock`
                          : 'Target Reached'}
                      </span>
                    </div>
                    <div className="w-full h-2 bg-zinc-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-700 rounded-full transition-all duration-300"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px] text-zinc-600">
                      <span className="inline-flex items-center gap-1">
                        <Truck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        <span>
                          {firebaseUser && profile?.societyId
                            ? deliveryScheduleText
                            : 'Direct Wholesale Dispatch'}
                        </span>
                      </span>
                      <span className="font-semibold text-emerald-700">
                        Cash on Delivery
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Auth / Preview / Society Gate / Checkout Form */}
              {!firebaseUser ? (
                <div className="p-5 rounded-2xl bg-zinc-50 border border-zinc-200 space-y-3">
                  <p className="text-sm font-bold text-zinc-950">
                    Login or register to join this Group Deal
                  </p>
                  <p className="text-xs text-zinc-600 leading-relaxed">
                    Sign in with your Email ID &amp; Password — or complete free registration — to reserve this wholesale deal with Cash on Delivery.
                  </p>
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenAuth('customer', 'login')}
                      className="px-4 py-3 min-h-[44px] text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl transition-colors cursor-pointer"
                    >
                      Customer Login
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenAuth('customer', 'signup')}
                      className="px-4 py-3 min-h-[44px] text-xs font-semibold text-emerald-900 bg-white border border-emerald-200 hover:bg-emerald-50 rounded-xl transition-colors cursor-pointer"
                    >
                      New Registration
                    </button>
                  </div>
                </div>
              ) : needsEmailVerification ? (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200">
                  <p className="text-sm font-semibold text-amber-950">
                    Email Verification Needed
                  </p>
                  <p className="text-xs text-amber-900/85 mt-1 leading-relaxed">
                    Please verify your email link first to place live Cash on Delivery orders.
                  </p>
                </div>
              ) : profile?.accountStatus === 'BLOCKED' ? (
                <div className="p-4 rounded-2xl bg-red-50 border border-red-200">
                  <p className="text-sm font-semibold text-red-950">
                    Account Restricted by Admin
                  </p>
                  <p className="text-xs text-red-900/85 mt-1 leading-relaxed">
                    Your account has been blocked by Admin and cannot place new group orders. Please contact support for assistance.
                  </p>
                </div>
              ) : !profile?.societyId ? (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-1.5">
                  <p className="text-sm font-semibold text-amber-950">
                    Residential Society Not Linked
                  </p>
                  <p className="text-xs text-amber-900/85 leading-relaxed">
                    Your account does not have a registered residential society yet. Please contact support to assign your society before placing COD orders.
                  </p>
                </div>
              ) : isPreviewCatalog ? (
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200">
                  <p className="text-sm font-semibold text-emerald-950">
                    Catalog Initialization Pending
                  </p>
                  <p className="text-xs text-emerald-900/85 mt-1 leading-relaxed">
                    The Admin account needs to initialize the live catalog once before live bookings open.
                  </p>
                </div>
              ) : isClosed ? (
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200">
                  <p className="text-sm font-semibold text-emerald-950">
                    Campaign Target Reached
                  </p>
                  <p className="text-xs text-emerald-900/80 mt-1 leading-relaxed">
                    This batch has reached its target volume and is locked for society procurement.
                  </p>
                </div>
              ) : isSocietyMismatch ? (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200">
                  <p className="text-sm font-semibold text-amber-950">
                    Different Residential Society
                  </p>
                  <p className="text-xs text-amber-900/85 mt-1 leading-relaxed">
                    Your account is registered to{' '}
                    <strong>{profile?.societyName}</strong>. Only deals for your registered society can be booked.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  {/* Quantity Selector */}
                  <div className="flex items-center justify-between px-4 py-3 rounded-xl border border-zinc-200 bg-white">
                    <div>
                      <p className="text-sm font-semibold text-zinc-900">
                        Select Quantity
                      </p>
                      <p className="text-xs text-zinc-500">
                        Pack size: {campaign.unit} · Max {maxSelectableQty} per order
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        disabled={quantity <= 1}
                        onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                        aria-label="Decrease quantity"
                        className="w-10 h-10 rounded-xl border border-zinc-200 flex items-center justify-center text-zinc-700 hover:bg-zinc-50 disabled:opacity-40 cursor-pointer"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="w-8 text-center font-mono text-base font-bold tabular-nums text-zinc-950">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        disabled={quantity >= maxSelectableQty}
                        onClick={() =>
                          setQuantity((q) => Math.min(maxSelectableQty, q + 1))
                        }
                        aria-label="Increase quantity"
                        className="w-10 h-10 rounded-xl border border-zinc-200 flex items-center justify-center text-zinc-700 hover:bg-zinc-50 disabled:opacity-40 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Strictly Locked Auto-Filled Delivery Details from Registered Profile */}
                  <div className="p-4 rounded-2xl border border-zinc-200 bg-zinc-50/70 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-zinc-700">
                        Registered Delivery Details
                      </h3>
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-500">
                        <Lock className="w-3 h-3" />
                        Auto-filled · Locked
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-500 mb-1">
                          Full Name
                        </label>
                        <input
                          type="text"
                          readOnly
                          tabIndex={-1}
                          value={lockedCustomerName || '—'}
                          className="w-full px-3 py-2 text-xs sm:text-sm font-medium text-zinc-800 bg-zinc-100 border border-zinc-200 rounded-lg cursor-not-allowed focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-500 mb-1">
                          Mobile Number
                        </label>
                        <input
                          type="text"
                          readOnly
                          tabIndex={-1}
                          value={lockedCustomerPhone || 'Not added'}
                          className="w-full px-3 py-2 text-xs sm:text-sm font-medium text-zinc-800 bg-zinc-100 border border-zinc-200 rounded-lg cursor-not-allowed focus:outline-none"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-zinc-500 mb-1">
                          Residential Society
                        </label>
                        <input
                          type="text"
                          readOnly
                          tabIndex={-1}
                          value={lockedSocietyName || '—'}
                          className="w-full px-3 py-2 text-xs sm:text-sm font-medium text-zinc-800 bg-zinc-100 border border-zinc-200 rounded-lg cursor-not-allowed focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-500 mb-1">
                          Tower
                        </label>
                        <input
                          type="text"
                          readOnly
                          tabIndex={-1}
                          value={lockedTower}
                          className="w-full px-3 py-2 text-xs sm:text-sm font-medium text-zinc-800 bg-zinc-100 border border-zinc-200 rounded-lg cursor-not-allowed focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-500 mb-1">
                          Flat Number
                        </label>
                        <input
                          type="text"
                          readOnly
                          tabIndex={-1}
                          value={lockedFlat}
                          className="w-full px-3 py-2 text-xs sm:text-sm font-medium text-zinc-800 bg-zinc-100 border border-zinc-200 rounded-lg cursor-not-allowed focus:outline-none"
                        />
                      </div>
                    </div>

                    {isPhoneMissing && (
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-3 text-xs text-amber-900">
                        <span>
                          Mobile number is required in your profile before booking.
                        </span>
                        {onViewProfile && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onViewProfile();
                            }}
                            className="font-semibold text-emerald-800 underline whitespace-nowrap cursor-pointer"
                          >
                            Update in My Profile
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Price & Delivery Summary */}
                  <div className="p-4 rounded-2xl bg-zinc-50 border border-zinc-200 space-y-1.5 text-xs sm:text-sm">
                    <div className="flex items-center justify-between text-zinc-600">
                      <span>Estimated Delivery</span>
                      <span className="font-semibold text-zinc-900 text-right">
                        {deliveryScheduleText}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-zinc-600">
                      <span>Payment Method</span>
                      <span className="font-semibold text-zinc-900">
                        Cash on Delivery (COD)
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-zinc-600">
                      <span>
                        Items Rate ({quantity} × ₹{campaign.bulkPrice.toLocaleString('en-IN')})
                      </span>
                      <span className="font-mono font-semibold text-zinc-900 tabular-nums">
                        ₹{lineSubtotal.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-zinc-600">
                      <span>
                        {deliveryCharge > 0
                          ? 'Delivery Charge'
                          : 'Society Bulk Drop Delivery'}
                      </span>
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          deliveryCharge > 0 ? 'text-zinc-900' : 'text-emerald-700'
                        }`}
                      >
                        {deliveryCharge > 0
                          ? `+₹${deliveryCharge.toLocaleString('en-IN')}`
                          : 'Free'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-zinc-600">
                      <span>Total Savings vs MRP</span>
                      <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                        −₹{lineSavings.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="pt-2 mt-1 border-t border-zinc-200 flex items-center justify-between">
                      <span className="font-bold text-zinc-900">
                        Payable at Delivery
                      </span>
                      <span className="font-mono text-lg font-bold text-zinc-950 tabular-nums">
                        ₹{lineTotal.toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>

                  {error && (
                    <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-800">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || isPhoneMissing}
                    className="w-full px-6 py-3.5 min-h-[46px] text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-xl transition-all cursor-pointer active:scale-[0.99]"
                  >
                    {submitting
                      ? 'Confirming Group Order...'
                      : `Confirm Group Order · Pay ₹${lineTotal.toLocaleString('en-IN')} on Delivery`}
                  </button>

                  <p className="text-[11px] text-zinc-500 flex items-center justify-center gap-1.5 text-center">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    Instant downloadable invoice after booking · Free cancellation until target locks
                  </p>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
