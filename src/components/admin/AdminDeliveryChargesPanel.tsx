import { useEffect, useState } from 'react';
import { Building2, Check, Package, RotateCcw, Search, Truck } from 'lucide-react';
import {
  hasExplicitDeliveryCharge,
  resolveDeliveryCharge,
  updateProductDeliveryChargeAdmin,
  updateSocietyDeliveryChargeAdmin,
} from '../../services/bulkService';
import type { GroupOrder, Product, Society } from '../../types/models';

interface AdminDeliveryChargesPanelProps {
  societies: Society[];
  products: Product[];
  campaigns: GroupOrder[];
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

type ChargeTab = 'product' | 'society';

export function AdminDeliveryChargesPanel({
  societies,
  products,
  campaigns,
  onNotify,
}: AdminDeliveryChargesPanelProps) {
  const [tab, setTab] = useState<ChargeTab>('product');
  const [search, setSearch] = useState('');
  const [productDrafts, setProductDrafts] = useState<Record<string, string>>({});
  const [societyDrafts, setSocietyDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const societyMap = new Map(societies.map((s) => [s.societyId, s]));

  useEffect(() => {
    const nextProd: Record<string, string> = {};
    for (const p of products) {
      nextProd[p.productId] = hasExplicitDeliveryCharge(p.deliveryCharge)
        ? String(p.deliveryCharge)
        : '';
    }
    setProductDrafts(nextProd);
  }, [products]);

  useEffect(() => {
    const nextSoc: Record<string, string> = {};
    for (const s of societies) {
      nextSoc[s.societyId] = hasExplicitDeliveryCharge(s.deliveryCharge)
        ? String(s.deliveryCharge)
        : '0';
    }
    setSocietyDrafts(nextSoc);
  }, [societies]);

  const q = search.trim().toLowerCase();

  const filteredProducts = products.filter(
    (p) =>
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.unit.toLowerCase().includes(q)
  );

  const filteredSocieties = societies.filter(
    (s) =>
      !q ||
      s.name.toLowerCase().includes(q) ||
      s.city.toLowerCase().includes(q) ||
      s.area.toLowerCase().includes(q) ||
      (s.societyCode || '').toLowerCase().includes(q)
  );

  const overriddenProductsCount = products.filter((p) =>
    hasExplicitDeliveryCharge(p.deliveryCharge)
  ).length;
  const paidSocietiesCount = societies.filter(
    (s) => hasExplicitDeliveryCharge(s.deliveryCharge) && s.deliveryCharge > 0
  ).length;

  const handleSaveProductCharge = async (
    product: Product,
    overrideRaw?: string
  ) => {
    const raw = (overrideRaw ?? productDrafts[product.productId] ?? '').trim();
    const nextFee: number | null =
      raw === ''
        ? null
        : Math.max(0, Math.round((Number(raw) || 0) * 100) / 100);

    setSavingId(product.productId);
    try {
      const synced = await updateProductDeliveryChargeAdmin(
        product.productId,
        nextFee,
        societies,
        campaigns
      );
      if (nextFee === null) {
        onNotify(
          `Cleared product delivery override for "${product.name}" — now inherits its Society rate (${synced} live deal${synced === 1 ? '' : 's'} synced).`
        );
      } else if (nextFee === 0) {
        onNotify(
          `Set explicit Free Delivery (₹0) override for "${product.name}" — overrides Society rate (${synced} live deal${synced === 1 ? '' : 's'} synced).`
        );
      } else {
        onNotify(
          `Set ₹${nextFee} product delivery charge for "${product.name}" (${synced} live deal${synced === 1 ? '' : 's'} synced).`
        );
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to save product delivery charge.',
        'error'
      );
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveSocietyCharge = async (society: Society) => {
    const raw = (societyDrafts[society.societyId] ?? '0').trim();
    const fee = Math.max(0, Math.round((Number(raw || '0') || 0) * 100) / 100);
    setSavingId(society.societyId);
    try {
      const synced = await updateSocietyDeliveryChargeAdmin(
        society.societyId,
        fee,
        products,
        campaigns
      );
      onNotify(
        fee > 0
          ? `Set ₹${fee} delivery charge for "${society.name}" (synced across ${synced} live deals).`
          : `Set Free delivery (₹0) for "${society.name}" (product-specific overrides still apply).`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to save society delivery charge.',
        'error'
      );
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="p-5 sm:p-6 rounded-2xl border border-stone-200 bg-white">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-emerald-800 inline-flex items-center gap-1.5">
              <Truck className="w-3.5 h-3.5" />
              Billing &amp; Dispatch Pricing
            </p>
            <h2 className="mt-1 text-xl font-bold text-zinc-950">
              Delivery Charges (Product-Wise &amp; Society-Wise)
            </h2>
            <p className="text-xs text-zinc-600 mt-1 max-w-2xl leading-relaxed">
              Precedence: if a product has an explicit delivery charge (including explicit ₹0 for Free Delivery), that product rate applies. Leave a product&rsquo;s charge blank to inherit its Society&rsquo;s delivery charge (or ₹0 if neither is set).
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs shrink-0">
            <div className="px-3.5 py-2 rounded-xl bg-stone-50 border border-stone-200">
              <span className="text-zinc-500">Product Overrides:</span>{' '}
              <strong className="font-mono text-zinc-950 tabular-nums">
                {overriddenProductsCount} active
              </strong>
            </div>
            <div className="px-3.5 py-2 rounded-xl bg-stone-50 border border-stone-200">
              <span className="text-zinc-500">Society Rates:</span>{' '}
              <strong className="font-mono text-zinc-950 tabular-nums">
                {paidSocietiesCount} active
              </strong>
            </div>
          </div>
        </div>
      </div>

      {/* Mode Tabs & Search */}
      <div className="p-4 sm:p-5 rounded-2xl border border-stone-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-xl bg-stone-100 border border-stone-200 self-start">
          <button
            type="button"
            onClick={() => setTab('product')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'product'
                ? 'bg-emerald-800 text-white shadow-xs'
                : 'text-zinc-700 hover:text-zinc-950'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            Product-Wise ({products.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('society')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'society'
                ? 'bg-emerald-800 text-white shadow-xs'
                : 'text-zinc-700 hover:text-zinc-950'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            Society-Wise ({societies.length})
          </button>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              tab === 'product'
                ? 'Search product name or category...'
                : 'Search society name or city...'
            }
            className="w-full pl-9 pr-3 py-2 min-h-[40px] text-xs border border-stone-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700 focus:outline-none"
          />
        </div>
      </div>

      {/* Tables */}
      {tab === 'product' ? (
        <div className="border border-stone-200 rounded-2xl bg-white overflow-hidden">
          <div className="overflow-x-auto">
            {filteredProducts.length === 0 ? (
              <div className="p-10 text-center text-xs text-zinc-500">
                No products found matching your search.
              </div>
            ) : (
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-stone-50 border-b border-stone-200 text-xs text-zinc-500">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Product</th>
                    <th className="py-3 px-4 font-semibold">Category · Pack</th>
                    <th className="py-3 px-4 font-semibold text-right">Bulk Rate</th>
                    <th className="py-3 px-4 font-semibold">Effective Delivery Fee</th>
                    <th className="py-3 px-4 font-semibold text-right">Override (₹ / blank = Society)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {filteredProducts.map((product) => {
                    const hasOverride = hasExplicitDeliveryCharge(product.deliveryCharge);
                    const storedStr = hasOverride ? String(product.deliveryCharge) : '';
                    const draftVal = productDrafts[product.productId] ?? '';
                    const isDirty = draftVal.trim() !== storedStr;
                    const linkedSoc = product.societyId
                      ? societyMap.get(product.societyId)
                      : undefined;
                    const effectiveFee = resolveDeliveryCharge(
                      product.deliveryCharge,
                      linkedSoc?.deliveryCharge
                    );
                    return (
                      <tr key={product.productId} className="hover:bg-stone-50/60">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-zinc-950">
                            {product.name}
                          </p>
                          {linkedSoc && (
                            <p className="text-[11px] text-zinc-500">
                              {linkedSoc.name}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-zinc-600">
                          {product.category} · {product.unit}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-zinc-900 tabular-nums">
                          ₹{product.bulkPrice.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          {hasOverride ? (
                            product.deliveryCharge === 0 ? (
                              <span className="font-semibold text-emerald-700">
                                Free (Explicit ₹0 Override)
                              </span>
                            ) : (
                              <span className="font-mono font-semibold text-amber-800 tabular-nums">
                                ₹{effectiveFee.toLocaleString('en-IN')} / order (Product Override)
                              </span>
                            )
                          ) : effectiveFee > 0 ? (
                            <span className="font-mono font-medium text-zinc-700 tabular-nums">
                              ₹{effectiveFee.toLocaleString('en-IN')} (Society Rate)
                            </span>
                          ) : (
                            <span className="text-emerald-700 font-medium">
                              Free (Society Rate)
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-2">
                            <div className="relative w-32">
                              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-zinc-400 font-mono">
                                ₹
                              </span>
                              <input
                                type="number"
                                min={0}
                                max={10000}
                                step="1"
                                placeholder="Society"
                                value={draftVal}
                                onChange={(e) =>
                                  setProductDrafts((prev) => ({
                                    ...prev,
                                    [product.productId]: e.target.value,
                                  }))
                                }
                                aria-label={`Delivery charge for ${product.name}`}
                                className="w-full pl-6 pr-2.5 py-1.5 min-h-[36px] text-xs font-mono border border-stone-200 rounded-lg focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700 focus:outline-none text-right placeholder:font-sans placeholder:text-zinc-400"
                              />
                            </div>
                            <button
                              type="button"
                              disabled={savingId === product.productId}
                              onClick={() => void handleSaveProductCharge(product)}
                              className={`inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                                isDirty
                                  ? 'bg-emerald-800 text-white hover:bg-emerald-900'
                                  : 'bg-stone-100 text-zinc-700 hover:bg-stone-200'
                              }`}
                            >
                              <Check className="w-3.5 h-3.5" />
                              {savingId === product.productId ? 'Saving...' : 'Save'}
                            </button>
                            {hasOverride && (
                              <button
                                type="button"
                                disabled={savingId === product.productId}
                                onClick={() => {
                                  setProductDrafts((prev) => ({
                                    ...prev,
                                    [product.productId]: '',
                                  }));
                                  void handleSaveProductCharge(product, '');
                                }}
                                title="Clear product override and inherit Society delivery charge"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] text-xs font-medium text-zinc-600 bg-white border border-stone-200 hover:bg-stone-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                                Society
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : (
        <div className="border border-stone-200 rounded-2xl bg-white overflow-hidden">
          <div className="overflow-x-auto">
            {filteredSocieties.length === 0 ? (
              <div className="p-10 text-center text-xs text-zinc-500">
                No residential societies found matching your search.
              </div>
            ) : (
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-stone-50 border-b border-stone-200 text-xs text-zinc-500">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Society</th>
                    <th className="py-3 px-4 font-semibold">Location &amp; Schedule</th>
                    <th className="py-3 px-4 font-semibold">Active Deals</th>
                    <th className="py-3 px-4 font-semibold">Current Society Fee</th>
                    <th className="py-3 px-4 font-semibold text-right">Set Charge (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {filteredSocieties.map((society) => {
                    const currentFee = Number(society.deliveryCharge || 0);
                    const draftVal = societyDrafts[society.societyId] ?? '0';
                    const isDirty = Number(draftVal || 0) !== currentFee;
                    const dealCount = campaigns.filter(
                      (c) => c.societyId === society.societyId
                    ).length;
                    const overriddenCount = products.filter(
                      (p) =>
                        p.societyId === society.societyId &&
                        hasExplicitDeliveryCharge(p.deliveryCharge) &&
                        resolveDeliveryCharge(p.deliveryCharge, currentFee) !==
                          currentFee
                    ).length;
                    return (
                      <tr key={society.societyId} className="hover:bg-stone-50/60">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-zinc-950">
                            {society.name}
                          </p>
                          <p className="font-mono text-[11px] text-zinc-500">
                            {society.societyCode}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs text-zinc-600">
                          <p>
                            {[society.area, society.city].filter(Boolean).join(', ')}
                          </p>
                          <p className="text-[11px] text-zinc-500 mt-0.5">
                            {society.deliverySchedule}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs text-zinc-600 tabular-nums">
                          <span>{dealCount} deals</span>
                          {overriddenCount > 0 && (
                            <p className="text-[11px] text-zinc-500">
                              {overriddenCount} product override(s)
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          {currentFee > 0 ? (
                            <span className="font-mono font-semibold text-amber-800 tabular-nums">
                              ₹{currentFee.toLocaleString('en-IN')} / order
                            </span>
                          ) : (
                            <span className="text-emerald-700 font-medium">
                              Free (₹0)
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-2">
                            <div className="relative w-28">
                              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-zinc-400 font-mono">
                                ₹
                              </span>
                              <input
                                type="number"
                                min={0}
                                max={10000}
                                step="1"
                                value={draftVal}
                                onChange={(e) =>
                                  setSocietyDrafts((prev) => ({
                                    ...prev,
                                    [society.societyId]: e.target.value,
                                  }))
                                }
                                aria-label={`Delivery charge for ${society.name}`}
                                className="w-full pl-6 pr-2.5 py-1.5 min-h-[36px] text-xs font-mono border border-stone-200 rounded-lg focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700 focus:outline-none text-right"
                              />
                            </div>
                            <button
                              type="button"
                              disabled={savingId === society.societyId}
                              onClick={() => void handleSaveSocietyCharge(society)}
                              className={`inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                                isDirty
                                  ? 'bg-emerald-800 text-white hover:bg-emerald-900'
                                  : 'bg-stone-100 text-zinc-700 hover:bg-stone-200'
                              }`}
                            >
                              <Check className="w-3.5 h-3.5" />
                              {savingId === society.societyId ? 'Saving...' : 'Save'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
