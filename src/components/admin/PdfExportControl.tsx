import { useMemo, useState } from 'react';
import { Calendar, FileDown } from 'lucide-react';
import {
  getDefaultPdfFilter,
  getPeriodLabel,
  MONTH_NAMES,
  type PdfPeriodFilter,
  type PdfPeriodMode,
} from '../../services/pdfReportService';

interface PdfExportControlProps {
  title?: string;
  countForFilter: (filter: PdfPeriodFilter) => number;
  onExport: (filter: PdfPeriodFilter) => void;
}

export function PdfExportControl({
  title = 'Download PDF Report',
  countForFilter,
  onExport,
}: PdfExportControlProps) {
  const [filter, setFilter] = useState<PdfPeriodFilter>(() =>
    getDefaultPdfFilter()
  );

  const currentYear = new Date().getFullYear();
  const yearOptions = useMemo(() => {
    const years: number[] = [];
    for (let y = currentYear + 1; y >= currentYear - 5; y--) {
      years.push(y);
    }
    return years;
  }, [currentYear]);

  const matchingCount = countForFilter(filter);

  const modes: { id: PdfPeriodMode; label: string }[] = [
    { id: 'day', label: 'Day-wise' },
    { id: 'month', label: 'Monthly' },
    { id: 'year', label: 'Yearly' },
    { id: 'all', label: 'All' },
  ];

  return (
    <div className="p-3.5 sm:p-4 rounded-2xl border border-zinc-200 bg-white flex flex-col lg:flex-row lg:items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-900">
          <Calendar className="w-4 h-4 text-emerald-700 shrink-0" />
          {title}
        </span>

        {/* Period Mode Selector */}
        <div className="inline-flex items-center gap-1 p-1 bg-zinc-100 rounded-xl">
          {modes.map((m) => {
            const active = filter.mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setFilter((prev) => ({ ...prev, mode: m.id }))}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-white text-emerald-900 shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        {/* Dynamic Date / Month / Year Pickers */}
        {filter.mode === 'day' && (
          <input
            type="date"
            aria-label="Select day for PDF report"
            value={filter.date}
            onChange={(e) =>
              setFilter((prev) => ({ ...prev, date: e.target.value }))
            }
            className="px-3 py-1.5 min-h-[36px] text-xs font-mono bg-white border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
          />
        )}

        {filter.mode === 'month' && (
          <div className="inline-flex items-center gap-2">
            <select
              aria-label="Select month for PDF report"
              value={filter.month}
              onChange={(e) =>
                setFilter((prev) => ({
                  ...prev,
                  month: Number(e.target.value),
                }))
              }
              className="px-2.5 py-1.5 min-h-[36px] text-xs bg-white border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
            >
              {MONTH_NAMES.map((name, idx) => (
                <option key={name} value={idx + 1}>
                  {name}
                </option>
              ))}
            </select>
            <select
              aria-label="Select year for PDF report"
              value={filter.year}
              onChange={(e) =>
                setFilter((prev) => ({
                  ...prev,
                  year: Number(e.target.value),
                }))
              }
              className="px-2.5 py-1.5 min-h-[36px] text-xs font-mono bg-white border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        )}

        {filter.mode === 'year' && (
          <select
            aria-label="Select year for PDF report"
            value={filter.year}
            onChange={(e) =>
              setFilter((prev) => ({ ...prev, year: Number(e.target.value) }))
            }
            className="px-3 py-1.5 min-h-[36px] text-xs font-mono bg-white border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="flex items-center justify-between lg:justify-end gap-3">
        <span className="text-[11px] text-zinc-500">
          {getPeriodLabel(filter)} ·{' '}
          <strong className="font-mono text-zinc-800">{matchingCount}</strong>{' '}
          {matchingCount === 1 ? 'record' : 'records'}
        </span>
        <button
          type="button"
          onClick={() => onExport(filter)}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white bg-zinc-900 hover:bg-emerald-800 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <FileDown className="w-3.5 h-3.5" />
          Download PDF
        </button>
      </div>
    </div>
  );
}
