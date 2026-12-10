import { useState } from 'react';
import {
  AlertCircle,
  Ban,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Pencil,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  deleteCustomerAdmin,
  sendCustomerPasswordResetAdmin,
  updateCustomerAdmin,
  updateCustomerStatusAdmin,
} from '../../services/bulkService';
import {
  exportCustomersPdf,
  getPeriodLabel,
  matchesPdfPeriod,
} from '../../services/pdfReportService';
import type {
  CustomerAccountStatus,
  CustomerOrder,
  Society,
  UserProfile,
} from '../../types/models';
import { PdfExportControl } from './PdfExportControl';

interface AdminCustomersPanelProps {
  customers: UserProfile[];
  societies: Society[];
  orders: CustomerOrder[];
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

export function AdminCustomersPanel({
  customers,
  societies,
  orders,
  onNotify,
}: AdminCustomersPanelProps) {
  const [search, setSearch] = useState('');
  const [societyFilter, setSocietyFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | CustomerAccountStatus>('ALL');
  const [editingCustomer, setEditingCustomer] = useState<UserProfile | null>(null);
  const [editForm, setEditForm] = useState({
    displayName: '',
    phone: '',
    flatNumber: '',
    societyId: '',
  });
  const [saving, setSaving] = useState(false);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const openEdit = (customer: UserProfile) => {
    setEditingCustomer(customer);
    setEditForm({
      displayName: customer.displayName || '',
      phone: customer.phone || '',
      flatNumber: customer.flatNumber || '',
      societyId: customer.societyId || '',
    });
    setFormError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCustomer) return;
    setSaving(true);
    setFormError(null);
    try {
      const selectedSociety = societies.find((s) => s.societyId === editForm.societyId);
      await updateCustomerAdmin(editingCustomer.uid, {
        displayName: editForm.displayName,
        phone: editForm.phone,
        flatNumber: editForm.flatNumber,
        societyId: selectedSociety?.societyId || '',
        societyName: selectedSociety?.name || '',
      });
      setEditingCustomer(null);
      onNotify(`Updated customer profile for ${editForm.displayName}.`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to update customer.');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordReset = async (customer: UserProfile) => {
    setBusyUid(customer.uid);
    try {
      await sendCustomerPasswordResetAdmin(customer.email);
      onNotify(`Password reset link sent to ${customer.email}.`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to send password reset email.',
        'error'
      );
    } finally {
      setBusyUid(null);
    }
  };

  const handleChangeStatus = async (
    customer: UserProfile,
    nextStatus: CustomerAccountStatus
  ) => {
    setBusyUid(customer.uid);
    try {
      await updateCustomerStatusAdmin(customer.uid, nextStatus);
      const msg =
        nextStatus === 'BLOCKED'
          ? `Blocked customer "${customer.displayName}". They cannot place new orders.`
          : nextStatus === 'HIDDEN'
          ? `Hidden customer "${customer.displayName}" from active list.`
          : `Restored "${customer.displayName}" to Active status.`;
      onNotify(msg);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to update customer status.',
        'error'
      );
    } finally {
      setBusyUid(null);
    }
  };

  const handleDeleteCustomer = async (customer: UserProfile) => {
    setBusyUid(customer.uid);
    try {
      await deleteCustomerAdmin(customer.uid);
      setConfirmDeleteUid(null);
      onNotify(`Permanently removed customer "${customer.displayName}".`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Could not delete customer.',
        'error'
      );
    } finally {
      setBusyUid(null);
    }
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify(`Copied ${label} to clipboard.`);
    } catch {
      onNotify(`Unable to copy ${label}.`, 'error');
    }
  };

  const activeCount = customers.filter(
    (c) => (c.accountStatus || 'ACTIVE') === 'ACTIVE'
  ).length;
  const hiddenCount = customers.filter(
    (c) => c.accountStatus === 'HIDDEN'
  ).length;
  const blockedCount = customers.filter(
    (c) => c.accountStatus === 'BLOCKED'
  ).length;

  const filtered = customers.filter((c) => {
    const acctStatus: CustomerAccountStatus = c.accountStatus || 'ACTIVE';
    if (statusFilter !== 'ALL' && acctStatus !== statusFilter) return false;
    if (societyFilter !== 'ALL' && c.societyId !== societyFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.displayName.toLowerCase().includes(q) ||
      c.email.toLowerCase().includes(q) ||
      c.uid.toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q) ||
      c.societyName.toLowerCase().includes(q) ||
      c.flatNumber.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-zinc-950 tracking-tight">
            Customers Directory ({customers.length})
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Block, hide, edit, or permanently remove customers, send password resets, and export Day / Month / Year PDF reports.
          </p>
        </div>
      </div>

      {/* Day / Month / Year PDF Export */}
      <PdfExportControl
        title="Customers PDF Report"
        countForFilter={(f) =>
          customers.filter((c) => matchesPdfPeriod(c.createdAt, f)).length
        }
        onExport={(f) => {
          const count = exportCustomersPdf(customers, orders, f);
          onNotify(
            `Downloaded Customers PDF (${count} ${count === 1 ? 'customer' : 'customers'} · ${getPeriodLabel(f)}).`
          );
        }}
      />

      {/* Security Note on Encrypted Passwords */}
      <div className="p-3.5 rounded-2xl bg-white border border-zinc-200 flex items-start gap-3 text-xs text-zinc-700">
        <ShieldAlert className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="text-zinc-950">Firebase Auth Security:</strong>{' '}
          Blocked customers are prevented from placing new group orders by Firestore Security Rules. Use{' '}
          <strong className="text-zinc-900">Reset Pass</strong> to email a secure password reset link.
        </p>
      </div>

      {/* Filters Row */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, email, UID, phone or flat..."
              className="w-full pl-10 pr-4 py-2.5 min-h-[44px] text-sm bg-white border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
            />
          </div>
          <select
            value={societyFilter}
            onChange={(e) => setSocietyFilter(e.target.value)}
            className="px-3.5 py-2.5 min-h-[44px] text-sm bg-white border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
          >
            <option value="ALL">All Societies ({customers.length})</option>
            {societies.map((s) => (
              <option key={s.societyId} value={s.societyId}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        {/* Status Filter Tabs */}
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-zinc-200/60 rounded-xl w-fit">
          {(
            [
              { id: 'ALL', label: `All (${customers.length})` },
              { id: 'ACTIVE', label: `Active (${activeCount})` },
              { id: 'HIDDEN', label: `Hidden (${hiddenCount})` },
              { id: 'BLOCKED', label: `Blocked (${blockedCount})` },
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

      {/* Zero-Cutoff Responsive Single-Screen Customers List */}
      <div className="border border-zinc-200 rounded-2xl bg-white overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <Users className="w-8 h-8 text-zinc-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-zinc-900">
              No customers match this filter
            </p>
            <p className="text-xs text-zinc-500 mt-1">
              Registered customers appear automatically as soon as residents sign in or create an account.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-zinc-100">
            {filtered.map((c) => {
              const userOrders = orders.filter(
                (o) => o.userId === c.uid && o.orderStatus !== 'CANCELLED'
              );
              const spend = userOrders.reduce((sum, o) => sum + o.totalAmount, 0);
              const isConfirming = confirmDeleteUid === c.uid;
              const isBusy = busyUid === c.uid;
              const acctStatus: CustomerAccountStatus = c.accountStatus || 'ACTIVE';
              const isBlocked = acctStatus === 'BLOCKED';
              const isHidden = acctStatus === 'HIDDEN';

              return (
                <div
                  key={c.uid}
                  className={`p-4 transition-colors ${
                    isBlocked
                      ? 'bg-red-50/40 hover:bg-red-50/70'
                      : isHidden
                      ? 'bg-zinc-50/80 hover:bg-zinc-100/60'
                      : 'bg-white hover:bg-zinc-50/70'
                  }`}
                >
                  <div className="flex flex-col gap-3">
                    {/* Top Row: Customer Info + Society & Orders Summary */}
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-zinc-950">
                            {c.displayName}
                          </p>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
                              isBlocked
                                ? 'text-red-800 bg-red-50 border-red-200'
                                : isHidden
                                ? 'text-amber-900 bg-amber-50 border-amber-200'
                                : 'text-emerald-800 bg-emerald-50 border-emerald-200'
                            }`}
                          >
                            {isBlocked
                              ? 'Blocked'
                              : isHidden
                              ? 'Hidden'
                              : 'Active'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-600">
                          <span className="truncate">{c.email}</span>
                          {c.phone && (
                            <>
                              <span aria-hidden="true" className="text-zinc-300">
                                ·
                              </span>
                              <span className="font-mono text-zinc-700">{c.phone}</span>
                            </>
                          )}
                          <span aria-hidden="true" className="text-zinc-300">
                            ·
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-500">
                            UID: {c.uid.slice(0, 12)}…
                            <button
                              type="button"
                              onClick={() => handleCopy(c.uid, 'Customer UID')}
                              aria-label="Copy Customer UID"
                              className="p-0.5 text-zinc-400 hover:text-zinc-800 cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                            </button>
                          </span>
                        </div>
                      </div>

                      {/* Right Metrics Strip */}
                      <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:w-[330px] shrink-0 bg-zinc-50/90 border border-zinc-200/80 rounded-xl p-2.5">
                        <div className="min-w-0">
                          <p className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                            Society &amp; Flat
                          </p>
                          <p className="text-xs font-semibold text-zinc-900 truncate mt-0.5">
                            {c.societyName || 'Not set'}
                          </p>
                          <p className="text-[11px] text-zinc-500 truncate">
                            {c.flatNumber ? `Flat: ${c.flatNumber}` : 'No flat'}
                          </p>
                        </div>

                        <div>
                          <p className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                            Orders
                          </p>
                          <p className="font-mono text-sm font-bold text-zinc-900 tabular-nums mt-0.5">
                            {userOrders.length}
                          </p>
                          <p className="text-[11px] text-zinc-500">Placed</p>
                        </div>

                        <div>
                          <p className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                            Total Spend
                          </p>
                          <p className="font-mono text-sm font-bold text-emerald-700 tabular-nums mt-0.5">
                            ₹{spend.toLocaleString('en-IN')}
                          </p>
                          <p className="text-[11px] text-zinc-500">COD</p>
                        </div>
                      </div>
                    </div>

                    {/* Bottom Action Bar: Block, Hide, Reset Pass, Edit, Delete Permanently */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-zinc-100">
                      <span className="text-[11px] text-zinc-500">
                        {isBlocked
                          ? 'Blocked from placing orders — click Unblock to restore'
                          : isHidden
                          ? 'Hidden from active view — click Show to restore'
                          : 'Active resident account'}
                      </span>

                      {isConfirming ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-medium text-red-700">
                            Remove permanently?
                          </span>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDeleteCustomer(c)}
                            className="px-3 py-1.5 min-h-[34px] text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg cursor-pointer"
                          >
                            {isBusy ? 'Removing...' : 'Confirm Permanent Delete'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteUid(null)}
                            className="px-3 py-1.5 min-h-[34px] text-xs font-medium text-zinc-600 bg-zinc-100 hover:bg-zinc-200 rounded-lg cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleChangeStatus(
                                c,
                                isBlocked ? 'ACTIVE' : 'BLOCKED'
                              )
                            }
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg border transition-colors cursor-pointer disabled:opacity-60 ${
                              isBlocked
                                ? 'text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border-emerald-200'
                                : 'text-red-800 bg-red-50 hover:bg-red-100 border-red-200'
                            }`}
                          >
                            {isBlocked ? (
                              <>
                                <ShieldCheck className="w-3.5 h-3.5" />
                                Unblock
                              </>
                            ) : (
                              <>
                                <Ban className="w-3.5 h-3.5" />
                                Block
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleChangeStatus(
                                c,
                                isHidden ? 'ACTIVE' : 'HIDDEN'
                              )
                            }
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg border transition-colors cursor-pointer disabled:opacity-60 ${
                              isHidden
                                ? 'text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border-emerald-200'
                                : 'text-amber-900 bg-amber-50 hover:bg-amber-100 border-amber-200'
                            }`}
                          >
                            {isHidden ? (
                              <>
                                <Eye className="w-3.5 h-3.5" />
                                Show
                              </>
                            ) : (
                              <>
                                <EyeOff className="w-3.5 h-3.5" />
                                Hide
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handlePasswordReset(c)}
                            title="Send password reset link to customer email"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-lg cursor-pointer disabled:opacity-60"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            Reset Pass
                          </button>

                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-lg cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Edit
                          </button>

                          <button
                            type="button"
                            onClick={() => setConfirmDeleteUid(c.uid)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete Permanently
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

      {/* Edit Customer Modal */}
      {editingCustomer && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/55 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl overflow-hidden border border-zinc-200 shadow-2xl">
            <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-zinc-950">Edit Customer</h3>
                <p className="text-xs text-zinc-500 mt-0.5">{editingCustomer.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingCustomer(null)}
                aria-label="Close dialog"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-zinc-500 hover:bg-zinc-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={editForm.displayName}
                  onChange={(e) =>
                    setEditForm({ ...editForm, displayName: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Residential Society
                </label>
                <select
                  value={editForm.societyId}
                  onChange={(e) =>
                    setEditForm({ ...editForm, societyId: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-white border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                >
                  <option value="">No society assigned</option>
                  {societies.map((s) => (
                    <option key={s.societyId} value={s.societyId}>
                      {s.name} ({s.area})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Tower &amp; Flat
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={editForm.flatNumber}
                    onChange={(e) =>
                      setEditForm({ ...editForm, flatNumber: e.target.value })
                    }
                    placeholder="Tower B, 1204"
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    maxLength={20}
                    value={editForm.phone}
                    onChange={(e) =>
                      setEditForm({ ...editForm, phone: e.target.value })
                    }
                    placeholder="98765 43210"
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                  />
                </div>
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
                  onClick={() => setEditingCustomer(null)}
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
                  {saving ? 'Saving...' : 'Save Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
