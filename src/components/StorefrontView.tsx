import { useMemo, useState } from 'react';
import { ArrowRight, Search, X } from 'lucide-react';
import type { AuthPortalMode } from '../context/AuthContext';
import { resolveSiteSettings } from '../lib/defaultSiteSettings';
import {
  PRODUCT_CATEGORIES,
  type AppSetting,
  type Category,
  type GroupOrder,
  type Society,
  type UserProfile,
} from '../types/models';
import { CampaignCard } from './CampaignCard';
import { PWAInstallButton } from './PWAInstallButton';

interface StorefrontViewProps {
  isLoggedInCustomer: boolean;
  customerProfile: UserProfile | null;
  selectedSociety: Society | null;
  campaigns: GroupOrder[];
  categories?: Category[];
  selectedCategory?: string;
  onSelectCategory?: (category: string) => void;
  loading: boolean;
  isPreviewCatalog: boolean;
  appSetting: AppSetting | null;
  onOpenAuth: (portal: AuthPortalMode, mode?: 'login' | 'signup') => void;
  onSelectCampaign: (campaign: GroupOrder) => void;
}

export function StorefrontView({
  isLoggedInCustomer,
  customerProfile,
  selectedSociety,
  campaigns,
  categories = [],
  selectedCategory: controlledCategory,
  onSelectCategory,
  loading,
  isPreviewCatalog,
  appSetting,
  onOpenAuth,
  onSelectCampaign,
}: StorefrontViewProps) {
  const [internalCategory, setInternalCategory] = useState<string>('All');
  const selectedCategory = controlledCategory ?? internalCategory;
  const setSelectedCategory = (cat: string) => {
    if (onSelectCategory) onSelectCategory(cat);
    else setInternalCategory(cat);
  };
  const [searchQuery, setSearchQuery] = useState('');

  // Logged-in customers strictly see ONLY products registered for their own society.
  // Public Home Page visitors (logged out) can browse all active products across societies.
  const visibleDeals = useMemo(() => {
    if (isLoggedInCustomer) {
      const registeredSocietyId = customerProfile?.societyId || '';
      if (!registeredSocietyId) return [];
      return campaigns.filter((c) => c.societyId === registeredSocietyId);
    }

    const bestByProduct = new Map<string, GroupOrder>();
    for (const camp of campaigns) {
      const existing = bestByProduct.get(camp.productId);
      if (!existing) {
        bestByProduct.set(camp.productId, camp);
        continue;
      }
      if (existing.status !== 'ACTIVE' && camp.status === 'ACTIVE') {
        bestByProduct.set(camp.productId, camp);
      } else if (
        existing.status === camp.status &&
        camp.currentOrders > existing.currentOrders
      ) {
        bestByProduct.set(camp.productId, camp);
      }
    }
    return Array.from(bestByProduct.values());
  }, [campaigns, isLoggedInCustomer, customerProfile?.societyId]);

  const categoryTabs = useMemo(() => {
    const seen = new Set<string>(['all']);
    const list: string[] = ['All'];
    const pushUnique = (name: string) => {
      const clean = name.trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        list.push(clean);
      }
    };
    for (const c of PRODUCT_CATEGORIES) pushUnique(c);
    for (const cat of categories) {
      if (cat.active) pushUnique(cat.name);
    }
    for (const camp of visibleDeals) pushUnique(camp.category);
    return list;
  }, [categories, visibleDeals]);

  const filteredDeals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visibleDeals.filter((c) => {
      const matchesCat =
        selectedCategory === 'All' || c.category === selectedCategory;
      const matchesSearch =
        !q ||
        c.productName.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.unit.toLowerCase().includes(q) ||
        (c.shortDescription || '').toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });
  }, [visibleDeals, selectedCategory, searchQuery]);

  const siteSettings = useMemo(
    () => resolveSiteSettings(appSetting),
    [appSetting]
  );

  const hasCustomerSociety = Boolean(
    isLoggedInCustomer && customerProfile?.societyId && selectedSociety
  );

  return (
    <div>
      {/* =================================================================== */}
      {/* SECTION 1: COMPACT UNIQUE PUBLIC BANNER (ONLY FOR LOGGED-OUT VIEW)  */}
      {/* (Spotlight product image, 4-stat bar, About & How It Works removed  */}
      {/*  from main page — About & How It Works open cleanly in green modals)*/}
      {/* =================================================================== */}
      {!isLoggedInCustomer && (
        <section className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 pt-3 sm:pt-5">
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#043629] via-[#065F46] to-[#054A37] text-white p-4 sm:p-6 border border-emerald-400/20 shadow-sm">
            {/* Subtle Golden Accent Glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-12 -right-12 w-40 h-40 rounded-full bg-amber-300/15 blur-2xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-14 -left-10 w-36 h-36 rounded-full bg-emerald-300/10 blur-2xl"
            />

            <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5 sm:gap-5">
              <div className="min-w-0 max-w-2xl">
                <p className="text-[10.5px] sm:text-xs font-bold uppercase tracking-[0.14em] text-amber-300">
                  Community Bulk Grocery Platform
                </p>
                <h1 className="mt-1 font-display text-xl sm:text-3xl font-bold tracking-tight text-white leading-snug">
                  {siteSettings.tagline}
                </h1>
                <p className="mt-1.5 text-xs sm:text-sm text-emerald-100/85 leading-relaxed">
                  Direct-from-mill wholesale pricing on daily kitchen staples —
                  rice, atta, oils, dals &amp; pure ghee with{' '}
                  {appSetting?.codEnabled !== false
                    ? '100% Cash on Delivery'
                    : 'verified bulk dispatch'}
                  .
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <a
                  href="#live-deals"
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[38px] text-xs font-bold text-[#043629] bg-amber-300 hover:bg-amber-200 rounded-xl shadow-xs transition-all whitespace-nowrap active:scale-[0.98]"
                >
                  Explore Deals
                  <ArrowRight className="w-3.5 h-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => onOpenAuth('customer', 'signup')}
                  className="inline-flex items-center justify-center px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white bg-white/15 hover:bg-white/25 border border-white/20 rounded-xl transition-colors whitespace-nowrap cursor-pointer active:scale-[0.98]"
                >
                  Register Free
                </button>
                <PWAInstallButton
                  variant="compact"
                  compactClassName="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold text-amber-200 bg-white/10 hover:bg-white/20 border border-amber-300/30 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                />
              </div>
            </div>

            <div className="relative mt-3 pt-2.5 border-t border-white/15 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-emerald-100/80">
              <span>Direct from verified mills</span>
              <span aria-hidden="true" className="text-amber-300">
                ·
              </span>
              <span>
                {appSetting?.codEnabled !== false
                  ? 'Zero advance payment'
                  : 'Verified bulk dispatch'}
              </span>
              <span aria-hidden="true" className="text-amber-300">
                ·
              </span>
              <span>Free cancellation before batch locks</span>
            </div>
          </div>
        </section>
      )}

      {/* =================================================================== */}
      {/* SECTION 2: LIVE GROUP DEALS COLLECTION (3-COLUMN MOBILE GRID)       */}
      {/* =================================================================== */}
      <section
        id="live-deals"
        className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 pt-3.5 sm:pt-5 pb-8 sm:pb-12"
      >
        {isPreviewCatalog && (
          <div className="mb-4 sm:mb-6 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200/80 text-xs text-[#052E24] leading-relaxed">
            Showing starter wholesale catalog preview. Live community deals sync
            automatically as soon as Admin publishes catalog batches.
          </div>
        )}

        {/* Unified Clean Group Deals Header + Search (Categories open via top 3-line menu) */}
        <div className="mb-3 sm:mb-5">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5 min-w-0">
              {isLoggedInCustomer ? (
                <h1 className="font-display text-sm sm:text-lg font-bold tracking-tight text-[#052E24] truncate">
                  {selectedCategory === 'All' ? 'Group Deals' : selectedCategory}
                </h1>
              ) : (
                <h2 className="font-display text-base sm:text-xl font-bold tracking-tight text-[#052E24] truncate">
                  {selectedCategory === 'All'
                    ? 'Live Group Deals'
                    : selectedCategory}
                </h2>
              )}
              <span className="font-mono text-[11px] sm:text-xs text-stone-500 tabular-nums shrink-0">
                ({filteredDeals.length})
              </span>
              {selectedCategory !== 'All' && (
                <button
                  type="button"
                  onClick={() => setSelectedCategory('All')}
                  aria-label="Clear category filter"
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-900 bg-emerald-100 hover:bg-emerald-200 rounded-md cursor-pointer shrink-0"
                >
                  <X className="w-2.5 h-2.5" />
                  All
                </button>
              )}
            </div>

            <div className="relative w-44 sm:w-64 shrink-0">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search products..."
                className="w-full pl-8 pr-3 py-1.5 min-h-[34px] sm:min-h-[38px] text-xs bg-white border border-stone-200 rounded-lg sm:rounded-xl text-stone-900 placeholder:text-stone-400 focus:border-[#065F46] focus:ring-1 focus:ring-[#065F46]"
              />
            </div>
          </div>

          {/* Desktop-only clean category tabs for public visitors; mobile uses the top 3-line menu cleanly */}
          {!isLoggedInCustomer && (
            <div className="hidden md:flex items-center gap-2 flex-wrap mt-3.5">
              {categoryTabs.map((cat) => {
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3.5 py-1.5 min-h-[34px] text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                      active
                        ? 'bg-[#065F46] text-white border-[#065F46] shadow-xs'
                        : 'bg-white text-stone-600 border-stone-200 hover:border-emerald-300 hover:text-[#052E24]'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Compact 3-Column Mobile Product Grid (3 on mobile, 4 on tablet, 5 on desktop) */}
        {loading ? (
          <div className="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-4">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className="border border-stone-200 rounded-xl sm:rounded-2xl overflow-hidden bg-white animate-pulse"
              >
                <div className="aspect-square bg-stone-100" />
                <div className="p-2 sm:p-3 space-y-2">
                  <div className="h-3 w-4/5 bg-stone-100 rounded" />
                  <div className="h-2.5 w-3/5 bg-stone-100 rounded" />
                  <div className="h-4 w-1/2 bg-stone-100 rounded" />
                  <div className="h-1.5 w-full bg-stone-100 rounded-full" />
                  <div className="h-7 sm:h-9 w-full bg-stone-100 rounded-lg" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredDeals.length === 0 ? (
          <div className="border border-stone-200 rounded-2xl p-8 sm:p-12 text-center bg-white">
            {isLoggedInCustomer && visibleDeals.length === 0 ? (
              <>
                <h3 className="text-base sm:text-lg font-semibold text-[#052E24]">
                  No products listed for{' '}
                  {selectedSociety?.name ||
                    customerProfile?.societyName ||
                    'your society'}{' '}
                  yet
                </h3>
                <p className="text-xs sm:text-sm text-stone-600 mt-1.5 max-w-md mx-auto">
                  Only products listed exclusively for your registered society appear here. New bulk grocery deals will show up automatically as soon as they are added for your society.
                </p>
              </>
            ) : (
              <>
                <h3 className="text-base sm:text-lg font-semibold text-[#052E24]">
                  No matching deals found
                </h3>
                <p className="text-xs sm:text-sm text-stone-600 mt-1">
                  Clear your search filter or switch to All categories to view all
                  running bulk deals.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory('All');
                    setSearchQuery('');
                  }}
                  className="mt-4 px-4 py-2.5 min-h-[42px] text-xs sm:text-sm font-semibold text-white bg-[#065F46] hover:bg-[#052E24] rounded-xl transition-colors cursor-pointer"
                >
                  Show All Deals
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-4">
            {filteredDeals.map((campaign) => (
              <CampaignCard
                key={campaign.groupOrderId}
                campaign={campaign}
                isGuestView={!hasCustomerSociety}
                onSelect={onSelectCampaign}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
