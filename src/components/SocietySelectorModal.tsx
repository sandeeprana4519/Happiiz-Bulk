import { useMemo, useState } from 'react';
import { Check, MapPin, Search, X } from 'lucide-react';
import type { Society } from '../types/models';

interface SocietySelectorModalProps {
  open: boolean;
  onClose: () => void;
  societies: Society[];
  selectedSocietyId: string;
  saving: boolean;
  onSelectSociety: (society: Society) => Promise<void> | void;
}

export function SocietySelectorModal({
  open,
  onClose,
  societies,
  selectedSocietyId,
  saving,
  onSelectSociety,
}: SocietySelectorModalProps) {
  const [queryText, setQueryText] = useState('');

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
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
  }, [societies, queryText]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="society-modal-title"
    >
      <div className="bg-white rounded-xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden border border-zinc-200 shadow-xl">
        <div className="px-6 py-5 border-b border-zinc-200 flex items-center justify-between gap-4">
          <div>
            <h2 id="society-modal-title" className="text-xl font-bold text-zinc-900">
              Select Your Residential Society
            </h2>
            <p className="text-sm text-zinc-500 mt-0.5">
              Group-buying pools and gate deliveries are locked strictly to your society.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close society selector"
            className="w-10 h-10 rounded-lg flex items-center justify-center text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-4 border-b border-zinc-100 bg-zinc-50/70">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Search by society name, locality, city, or 6-digit pincode..."
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-zinc-200 rounded-lg text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
            />
          </div>
        </div>

        <div className="p-6 overflow-y-auto divide-y divide-zinc-100">
          {filtered.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm font-medium text-zinc-900">
                No matching societies found
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                Try searching for Prestige Lakeside, DLF Cyber Greens, Hiranandani, or Sobha.
              </p>
            </div>
          ) : (
            filtered.map((society) => {
              const isSelected = society.societyId === selectedSocietyId;
              return (
                <button
                  key={society.societyId}
                  type="button"
                  disabled={saving}
                  onClick={async () => {
                    await onSelectSociety(society);
                    onClose();
                  }}
                  className={`w-full text-left py-4 first:pt-0 last:pb-0 flex items-start justify-between gap-4 group transition-colors cursor-pointer ${
                    saving ? 'opacity-60' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {society.societyCode && (
                        <span className="font-mono text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                          {society.societyCode}
                        </span>
                      )}
                      <span className="text-base font-semibold text-zinc-900 group-hover:text-emerald-800 transition-colors">
                        {society.name}
                      </span>
                      {isSelected && (
                        <span className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" />
                          Selected
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-zinc-400" />
                        {[society.area, society.city, society.district, society.state]
                          .filter(Boolean)
                          .join(', ')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{society.pincode}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {society.totalTowers ? `${society.totalTowers} towers · ` : ''}
                        {society.totalUnits.toLocaleString('en-IN')} flats
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-zinc-500">
                      Delivery: {society.deliverySchedule}
                    </p>
                  </div>
                  <span className="shrink-0 mt-1 px-3.5 py-2 text-xs font-semibold rounded-lg border border-zinc-200 text-zinc-700 group-hover:border-emerald-700 group-hover:text-emerald-800 whitespace-nowrap">
                    {isSelected ? 'Active' : 'Select'}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
