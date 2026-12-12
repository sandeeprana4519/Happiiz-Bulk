import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  MapPin,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  createSocietyAdmin,
  deleteSocietyAdmin,
  getNextSocietyCode,
  getSocietyGoogleMapsUrl,
  updateSocietyAdmin,
  type CreateSocietyInput,
} from '../../services/bulkService';
import {
  exportSocietiesPdf,
  getPeriodLabel,
  matchesPdfPeriod,
} from '../../services/pdfReportService';
import type { CustomerOrder, Product, Society } from '../../types/models';
import { PdfExportControl } from './PdfExportControl';

interface AdminSocietiesPanelProps {
  societies: Society[];
  products: Product[];
  orders: CustomerOrder[];
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

const EMPTY_FORM: CreateSocietyInput = {
  name: '',
  area: '',
  city: '',
  district: '',
  state: '',
  pincode: '',
  totalTowers: 4,
  totalUnits: 500,
  deliverySchedule: 'Every Wednesday & Saturday, 7:00 AM – 11:00 AM',
  mapLocationUrl: '',
  active: true,
};

export function AdminSocietiesPanel({
  societies,
  products,
  orders,
  onNotify,
}: AdminSocietiesPanelProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'HIDDEN'>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSociety, setEditingSociety] = useState<Society | null>(null);
  const [form, setForm] = useState<CreateSocietyInput>(EMPTY_FORM);
  const [autoLaunchCampaigns, setAutoLaunchCampaigns] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const nextSocietyCode = useMemo(
    () => getNextSocietyCode(societies),
    [societies]
  );

  const openCreateModal = () => {
    setEditingSociety(null);
    setForm(EMPTY_FORM);
    setAutoLaunchCampaigns(true);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (soc: Society) => {
    setEditingSociety(soc);
    setForm({
      name: soc.name,
      area: soc.area,
      city: soc.city,
      district: soc.district || soc.city,
      state: soc.state || '',
      pincode: soc.pincode,
      totalTowers: soc.totalTowers || 1,
      totalUnits: soc.totalUnits,
      deliverySchedule: soc.deliverySchedule,
      mapLocationUrl: soc.mapLocationUrl || '',
      active: soc.active,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      if (editingSociety) {
        await updateSocietyAdmin(
          editingSociety.societyId,
          form,
          editingSociety.societyCode
        );
        onNotify(`Updated society "${form.name}".`);
      } else {
        const created = await createSocietyAdmin(
          form,
          autoLaunchCampaigns ? products : []
        );
        onNotify(
          `Created society "${created.name}" (${created.societyCode})${
            autoLaunchCampaigns && products.length > 0
              ? ' and launched live group deals.'
              : '.'
          }`
        );
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save society.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (soc: Society) => {
    setBusyId(soc.societyId);
    try {
      await updateSocietyAdmin(
        soc.societyId,
        {
          name: soc.name,
          area: soc.area,
          city: soc.city,
          district: soc.district || soc.city,
          state: soc.state || 'India',
          pincode: soc.pincode,
          totalTowers: soc.totalTowers || 1,
          totalUnits: soc.totalUnits,
          deliverySchedule: soc.deliverySchedule,
          mapLocationUrl: soc.mapLocationUrl || '',
          active: !soc.active,
        },
        soc.societyCode
      );
      onNotify(
        !soc.active
          ? `Society "${soc.name}" is now visible to customers.`
          : `Society "${soc.name}" is now hidden from customers.`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Could not update society status.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (soc: Society) => {
    setBusyId(soc.societyId);
    try {
      await deleteSocietyAdmin(soc.societyId);
      setConfirmDeleteId(null);
      onNotify(`Deleted society "${soc.name}".`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Could not delete society.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const activeCount = societies.filter((s) => s.active).length;
  const hiddenCount = societies.length - activeCount;

  const filtered = societies.filter((s) => {
    if (statusFilter === 'ACTIVE' && !s.active) return false;
    if (statusFilter === 'HIDDEN' && s.active) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (s.societyCode || '').toLowerCase().includes(q) ||
      s.name.toLowerCase().includes(q) ||
      s.area.toLowerCase().includes(q) ||
      s.city.toLowerCase().includes(q) ||
      (s.district || '').toLowerCase().includes(q) ||
      (s.state || '').toLowerCase().includes(q) ||
      s.pincode.includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-zinc-950 tracking-tight">
            Sites &amp; Societies ({societies.length})
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Create, hide/show, edit, or delete residential societies with HSC codes, Google Maps navigation, and PDF reports.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Create a New Society
        </button>
      </div>

      {/* Day / Month / Year PDF Export */}
      <PdfExportControl
        title="Societies PDF Report"
        countForFilter={(f) =>
          societies.filter((s) => matchesPdfPeriod(s.createdAt, f)).length
        }
        onExport={(f) => {
          const count = exportSocietiesPdf(societies, orders, f);
          onNotify(
            `Downloaded Societies PDF (${count} ${count === 1 ? 'society' : 'societies'} · ${getPeriodLabel(f)}).`
          );
        }}
      />

      {/* Search + Status Filter Tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by HSC code, name, area, city, district, state or pincode..."
            className="w-full pl-10 pr-4 py-2.5 min-h-[44px] text-sm bg-white border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
          />
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-zinc-200/60 rounded-xl w-fit">
          {(
            [
              { id: 'ALL', label: `All (${societies.length})` },
              { id: 'ACTIVE', label: `Active (${activeCount})` },
              { id: 'HIDDEN', label: `Hidden (${hiddenCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-white text-zinc-950 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Zero-Cutoff Responsive Single-Screen Societies List */}
      <div className="border border-zinc-200 rounded-2xl bg-white overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <Building2 className="w-8 h-8 text-zinc-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-zinc-900">
              No residential societies found
            </p>
            <p className="text-xs text-zinc-500 mt-1">
              Click &ldquo;Create a New Society&rdquo; to enroll a society or switch your filter tab.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-zinc-100">
            {filtered.map((soc) => {
              const socOrders = orders.filter(
                (o) =>
                  o.societyId === soc.societyId && o.orderStatus !== 'CANCELLED'
              );
              const socRevenue = socOrders.reduce(
                (acc, o) => acc + o.totalAmount,
                0
              );
              const isConfirming = confirmDeleteId === soc.societyId;
              const isBusy = busyId === soc.societyId;
              const fullAddress = [soc.area, soc.city, soc.district, soc.state]
                .filter(Boolean)
                .join(', ');

              return (
                <div
                  key={soc.societyId}
                  className={`p-4 transition-colors ${
                    soc.active
                      ? 'bg-white hover:bg-zinc-50/70'
                      : 'bg-zinc-50/80 hover:bg-zinc-100/60'
                  }`}
                >
                  <div className="flex flex-col gap-3">
                    {/* Top Row: Identity + Address + Metrics */}
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                            {soc.societyCode || 'HSC'}
                          </span>
                          <p
                            className={`text-sm font-bold ${
                              soc.active
                                ? 'text-zinc-950'
                                : 'text-zinc-500 line-through'
                            }`}
                          >
                            {soc.name}
                          </p>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
                              soc.active
                                ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                                : 'text-amber-900 bg-amber-50 border-amber-200'
                            }`}
                          >
                            {soc.active ? 'Active' : 'Hidden from Customers'}
                          </span>
                        </div>

                        <p className="text-xs text-zinc-700">
                          {fullAddress} ·{' '}
                          <span className="font-mono">{soc.pincode}</span>
                        </p>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                          <span className="text-zinc-500">
                            {soc.deliverySchedule}
                          </span>
                          <a
                            href={getSocietyGoogleMapsUrl(soc)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-900 hover:underline"
                          >
                            <MapPin className="w-3.5 h-3.5 shrink-0" />
                            Google Maps
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        </div>
                      </div>

                      {/* Right Metrics Strip */}
                      <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:w-[300px] shrink-0 bg-zinc-50/90 border border-zinc-200/80 rounded-xl p-2.5">
                        <div>
                          <p className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                            Towers / Flats
                          </p>
                          <p className="font-mono text-xs font-bold text-zinc-900 mt-0.5 tabular-nums">
                            {soc.totalTowers ? `${soc.totalTowers} Twr` : '—'}
                          </p>
                          <p className="text-[11px] font-mono text-zinc-500 tabular-nums">
                            {soc.totalUnits.toLocaleString('en-IN')} Flats
                          </p>
                        </div>

                        <div>
                          <p className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                            Orders
                          </p>
                          <p className="font-mono text-sm font-bold text-zinc-900 tabular-nums mt-0.5">
                            {socOrders.length}
                          </p>
                          <p className="text-[11px] text-zinc-500">Active</p>
                        </div>

                        <div>
                          <p className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                            Revenue
                          </p>
                          <p className="font-mono text-sm font-bold text-emerald-700 tabular-nums mt-0.5">
                            ₹{socRevenue.toLocaleString('en-IN')}
                          </p>
                          <p className="text-[11px] text-zinc-500">Total</p>
                        </div>
                      </div>
                    </div>

                    {/* Bottom Action Bar: Hide/Show Society, Edit, Delete */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-zinc-100">
                      <span className="text-[11px] text-zinc-500">
                        {soc.active
                          ? 'Visible to residents for group orders'
                          : 'Hidden — residents cannot browse or join deals for this society'}
                      </span>

                      {isConfirming ? (
                        <div className="inline-flex items-center gap-2">
                          <span className="text-xs font-medium text-red-700">
                            Delete society?
                          </span>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDelete(soc)}
                            className="px-3 py-1.5 min-h-[34px] text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg cursor-pointer"
                          >
                            {isBusy ? 'Deleting...' : 'Confirm Delete'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-3 py-1.5 min-h-[34px] text-xs font-medium text-zinc-600 bg-zinc-100 hover:bg-zinc-200 rounded-lg cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleActive(soc)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg border transition-colors cursor-pointer disabled:opacity-60 ${
                              soc.active
                                ? 'text-amber-900 bg-amber-50 hover:bg-amber-100 border-amber-200'
                                : 'text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border-emerald-200'
                            }`}
                          >
                            {soc.active ? (
                              <>
                                <EyeOff className="w-3.5 h-3.5" />
                                Hide Society
                              </>
                            ) : (
                              <>
                                <Eye className="w-3.5 h-3.5" />
                                Show Society
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => openEditModal(soc)}
                            aria-label={`Edit ${soc.name}`}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] text-xs font-semibold text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-lg cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Edit
                          </button>

                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(soc.societyId)}
                            aria-label={`Delete ${soc.name}`}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create / Edit Society Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/55 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white w-full sm:max-w-xl rounded-t-3xl sm:rounded-2xl max-h-[92vh] flex flex-col overflow-hidden border border-zinc-200 shadow-2xl">
            <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-zinc-950">
                  {editingSociety ? 'Edit Society' : 'Create a New Society'}
                </h3>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Society Code is auto-generated sequentially ({editingSociety?.societyCode || nextSocietyCode}).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close dialog"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-zinc-500 hover:bg-zinc-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Society Code (Auto)
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={editingSociety?.societyCode || nextSocietyCode}
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono font-bold text-emerald-900 bg-emerald-50/70 border border-emerald-200 rounded-xl cursor-not-allowed"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Society Name
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. Brigade Cornerstone Utopia"
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Area / Locality
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    value={form.area}
                    onChange={(e) => setForm({ ...form, area: e.target.value })}
                    placeholder="e.g. Varthur Road"
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    City
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    placeholder="e.g. Bengaluru"
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    District
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={form.district}
                    onChange={(e) => setForm({ ...form, district: e.target.value })}
                    placeholder="e.g. Bengaluru Urban"
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    State
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={form.state}
                    onChange={(e) => setForm({ ...form, state: e.target.value })}
                    placeholder="e.g. Karnataka"
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    6-Digit Pincode
                  </label>
                  <input
                    type="text"
                    required
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={form.pincode}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        pincode: e.target.value.replace(/[^0-9]/g, '').slice(0, 6),
                      })
                    }
                    placeholder="560066"
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Total Towers
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={500}
                    value={form.totalTowers}
                    onChange={(e) =>
                      setForm({ ...form, totalTowers: Number(e.target.value) })
                    }
                    placeholder="e.g. 12"
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Total Flats
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={50000}
                    value={form.totalUnits}
                    onChange={(e) =>
                      setForm({ ...form, totalUnits: Number(e.target.value) })
                    }
                    placeholder="e.g. 500"
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Delivery Schedule
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={form.deliverySchedule}
                  onChange={(e) =>
                    setForm({ ...form, deliverySchedule: e.target.value })
                  }
                  placeholder="Every Wednesday & Saturday, 7:00 AM – 11:00 AM"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-semibold text-zinc-700">
                    Society Google Maps Location (Link or Coordinates)
                  </label>
                  {(form.mapLocationUrl || form.name) && (
                    <a
                      href={getSocietyGoogleMapsUrl(form)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline"
                    >
                      <MapPin className="w-3 h-3" />
                      Open Map
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                <input
                  type="text"
                  maxLength={500}
                  value={form.mapLocationUrl}
                  onChange={(e) =>
                    setForm({ ...form, mapLocationUrl: e.target.value })
                  }
                  placeholder="Paste Google Maps share link (https://maps.app.goo.gl/...) or lat, lng"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                />
              </div>

              <div className="space-y-2.5 pt-1">
                <label className="flex items-center gap-2.5 text-xs font-medium text-zinc-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.active}
                    onChange={(e) => setForm({ ...form, active: e.target.checked })}
                    className="w-4 h-4 accent-emerald-700 rounded"
                  />
                  Society is active and visible to residents
                </label>

                {!editingSociety &&
                  products.filter((p) => p.active && !p.societyId).length > 0 && (
                    <label className="flex items-center gap-2.5 text-xs font-medium text-zinc-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoLaunchCampaigns}
                        onChange={(e) => setAutoLaunchCampaigns(e.target.checked)}
                        className="w-4 h-4 accent-emerald-700 rounded"
                      />
                      Auto-launch active group-buying campaigns for{' '}
                      {products.filter((p) => p.active && !p.societyId).length}{' '}
                      unassigned active products
                    </label>
                  )}
              </div>

              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2 text-xs text-red-800">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 min-h-[44px] text-xs font-semibold text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 min-h-[44px] text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-xl cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  {saving
                    ? 'Saving...'
                    : editingSociety
                    ? 'Save Changes'
                    : 'Create Society'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
