import { useMemo, useState } from 'react';
import { Check, ExternalLink, MapPin, Search } from 'lucide-react';
import { getSocietyGoogleMapsUrl } from '../services/bulkService';
import type { GroupOrder, Society } from '../types/models';

interface SocietiesViewProps {
  societies: Society[];
  campaigns: GroupOrder[];
  selectedSocietyId: string;
  saving: boolean;
  onSelectSociety: (society: Society) => Promise<void> | void;
  onGoToCampaigns: () => void;
}

export function SocietiesView({
  societies,
  campaigns,
  selectedSocietyId,
  saving,
  onSelectSociety,
  onGoToCampaigns,
}: SocietiesViewProps) {
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return societies;
    return societies.filter(
      (s) =>
        (s.societyCode || '').toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.area.toLowerCase().includes(q) ||
        s.city.toLowerCase().includes(q) ||
        (s.district || '').toLowerCase().includes(q) ||
        (s.state || '').toLowerCase().includes(q) ||
        s.pincode.includes(q)
    );
  }, [societies, search]);

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
        <div className="max-w-2xl">
          <h1 className="text-3xl font-bold tracking-tight text-zinc-950">
            Enrolled Residential Societies
          </h1>
          <p className="mt-2 text-sm text-zinc-600 leading-relaxed">
            Choose your apartment community to view society-exclusive bulk offers and active group-buying campaigns. Customers can only join campaigns belonging to their registered society.
          </p>
        </div>

        <div className="relative w-full md:w-80 shrink-0">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by society, locality, or pincode..."
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-zinc-200 rounded-lg text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="border border-zinc-200 rounded-xl p-12 text-center bg-zinc-50">
          <p className="text-base font-semibold text-zinc-900">
            No societies match &ldquo;{search}&rdquo;
          </p>
          <p className="text-sm text-zinc-600 mt-1">
            Try searching by city (Bengaluru, Gurugram, Mumbai) or clear the filter.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filtered.map((society) => {
            const socCampaigns = campaigns.filter(
              (c) => c.societyId === society.societyId
            );
            const activeCampaigns = socCampaigns.filter(
              (c) => c.status === 'ACTIVE'
            ).length;
            const pooledOrders = socCampaigns.reduce(
              (sum, c) => sum + c.currentOrders,
              0
            );
            const isSelected = society.societyId === selectedSocietyId;

            return (
              <div
                key={society.societyId}
                className={`p-6 rounded-xl border transition-colors ${
                  isSelected
                    ? 'border-emerald-700 bg-emerald-50/30'
                    : 'border-zinc-200 bg-white hover:border-zinc-300'
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                      {society.societyCode && (
                        <span className="font-mono font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                          {society.societyCode}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-zinc-400" />
                        {[society.area, society.city, society.district, society.state]
                          .filter(Boolean)
                          .join(', ')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {society.pincode}
                      </span>
                    </div>
                    <h2 className="mt-1.5 text-xl font-bold text-zinc-950">
                      {society.name}
                    </h2>
                  </div>

                  {isSelected && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
                      <Check className="w-4 h-4" />
                      Your Society
                    </span>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600">
                  <span>Delivery Schedule: {society.deliverySchedule}</span>
                  <a
                    href={getSocietyGoogleMapsUrl(society)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline whitespace-nowrap"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    Open in Google Maps
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                <div className="mt-5 pt-4 border-t border-zinc-200/80 flex items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-600 tabular-nums">
                    <span>
                      <strong className="text-zinc-900">{activeCampaigns}</strong> active deals
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      <strong className="text-zinc-900">
                        {pooledOrders.toLocaleString('en-IN')}
                      </strong>{' '}
                      orders pooled
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {society.totalTowers ? (
                        <>
                          <strong className="text-zinc-900">{society.totalTowers}</strong> towers ·{' '}
                        </>
                      ) : null}
                      <strong className="text-zinc-900">
                        {society.totalUnits.toLocaleString('en-IN')}
                      </strong>{' '}
                      flats
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={saving}
                    onClick={async () => {
                      await onSelectSociety(society);
                      onGoToCampaigns();
                    }}
                    className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                        : 'bg-zinc-900 text-white hover:bg-zinc-800'
                    }`}
                  >
                    {isSelected ? 'View Deals' : 'Select Society'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
