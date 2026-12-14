import { useState } from 'react';
import { Package } from 'lucide-react';
import { resolveDeliveryCharge } from '../services/bulkService';
import type { GroupOrder, Product, Society } from '../types/models';
import { DietaryBadge } from './DietaryBadge';

interface CampaignCardProps {
  campaign: GroupOrder;
  product?: Product | null;
  society?: Society | null;
  isGuestView?: boolean;
  onSelect: (campaign: GroupOrder) => void;
}

export function CampaignCard({
  campaign,
  product = null,
  society = null,
  isGuestView = false,
  onSelect,
}: CampaignCardProps) {
  const [imgError, setImgError] = useState(false);

  const progressPct = Math.min(
    100,
    Math.round((campaign.currentOrders / Math.max(1, campaign.targetOrders)) * 100)
  );
  const savings = Math.max(0, campaign.mrp - campaign.bulkPrice);
  const discountPct = Math.round((savings / Math.max(1, campaign.mrp)) * 100);
  const deliveryFee = product
    ? resolveDeliveryCharge(product.deliveryCharge, society?.deliveryCharge)
    : resolveDeliveryCharge(campaign.deliveryCharge, society?.deliveryCharge);
  const isTargetReached = campaign.status !== 'ACTIVE';
  const isNearlyFull = !isTargetReached && campaign.remainingOrders <= 5;

  return (
    <article
      onClick={() => onSelect(campaign)}
      className="group bg-white border border-stone-200/90 rounded-xl sm:rounded-2xl overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-800/35 hover:shadow-[0_12px_28px_-14px_rgba(5,46,36,0.22)] cursor-pointer"
    >
      {/* Compact Square Product Image */}
      <div className="aspect-square w-full bg-stone-100 overflow-hidden relative">
        {!imgError ? (
          <img
            src={campaign.productImage}
            alt={campaign.productName}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-stone-100 text-stone-400 p-2">
            <Package className="w-5 h-5 sm:w-7 sm:h-7 mb-1" />
            <span className="text-[9px] sm:text-xs font-medium text-center line-clamp-2">
              {campaign.productName}
            </span>
          </div>
        )}

        {/* Dietary indicator in top-left */}
        <div className="absolute top-1.5 left-1.5 bg-white/90 rounded p-0.5 shadow-2xs scale-75 sm:scale-90 origin-top-left">
          <DietaryBadge type={campaign.dietaryType || 'VEG'} />
        </div>

        {/* Measured Bottom Contrast Scrim */}
        <div className="absolute inset-x-0 bottom-0 h-9 sm:h-12 bg-gradient-to-t from-black/80 via-black/35 to-transparent flex items-end justify-between px-1.5 sm:px-2.5 pb-1 sm:pb-2 text-white">
          <span className="text-[9px] sm:text-[11px] font-bold tabular-nums tracking-tight truncate">
            {isTargetReached ? 'Unlocked' : `${discountPct}% OFF`}
          </span>
          <span className="font-mono text-[9px] sm:text-[11px] font-semibold text-amber-200 tabular-nums shrink-0">
            {progressPct}%
          </span>
        </div>
      </div>

      {/* Compact Card Body */}
      <div className="p-2 sm:p-3 flex-1 flex flex-col">
        {/* Product Name */}
        <h3 className="text-[11px] sm:text-[13px] font-bold text-[#052E24] leading-tight line-clamp-2 min-h-[27px] sm:min-h-[34px] group-hover:text-[#065F46] transition-colors">
          {campaign.productName}
        </h3>

        {/* Unit & Delivery Fee Line */}
        <p className="mt-0.5 text-[9.5px] sm:text-[11px] text-stone-500 truncate">
          <span className="font-medium text-stone-700">{campaign.unit}</span>
          <span aria-hidden="true"> · </span>
          <span className={deliveryFee > 0 ? 'text-stone-600' : 'text-emerald-700 font-medium'}>
            {deliveryFee > 0 ? `+₹${deliveryFee} del` : 'Free del'}
          </span>
        </p>

        {/* Pricing Baseline */}
        <div className="mt-1.5 flex items-baseline gap-1 sm:gap-1.5 flex-wrap">
          <span className="font-mono text-xs sm:text-base font-bold text-stone-950 tabular-nums leading-none">
            ₹{campaign.bulkPrice}
          </span>
          <span className="font-mono text-[9.5px] sm:text-xs text-stone-400 line-through tabular-nums leading-none">
            ₹{campaign.mrp}
          </span>
        </div>

        {/* Slim Group Progress Bar */}
        <div className="mt-auto pt-2">
          <div className="w-full h-1 sm:h-1.5 bg-stone-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-transform duration-300 origin-left ${
                isNearlyFull ? 'bg-amber-600' : 'bg-[#065F46]'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="mt-1 flex items-center justify-between gap-1 text-[9px] sm:text-[10.5px] tabular-nums">
            <span className="font-semibold text-stone-700 truncate">
              {campaign.currentOrders}/{campaign.targetOrders}
            </span>
            <span
              className={`font-semibold truncate ${
                isTargetReached
                  ? 'text-emerald-800'
                  : isNearlyFull
                  ? 'text-amber-700'
                  : 'text-stone-500'
              }`}
            >
              {isTargetReached
                ? 'Full'
                : `${campaign.remainingOrders} left`}
            </span>
          </div>
        </div>

        {/* Compact Primary Action Button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSelect(campaign);
          }}
          className={`mt-2 w-full py-1.5 sm:py-2 px-1.5 sm:px-3 min-h-[30px] sm:min-h-[36px] text-[10px] sm:text-xs font-semibold rounded-lg sm:rounded-xl transition-all whitespace-nowrap truncate cursor-pointer active:scale-[0.98] ${
            isTargetReached
              ? 'bg-stone-100 text-stone-700 hover:bg-stone-200'
              : 'bg-[#065F46] text-white hover:bg-[#052E24]'
          }`}
        >
          {isTargetReached
            ? 'View Deal'
            : isGuestView
            ? 'View & Join'
            : 'Join Deal'}
        </button>
      </div>
    </article>
  );
}

