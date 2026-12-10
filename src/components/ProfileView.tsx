import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  Phone,
  ShoppingBag,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  updateCustomerPasswordSecure,
  updateCustomerPhoneOnly,
} from '../services/bulkService';
import { PWAInstallButton } from './PWAInstallButton';

interface ProfileViewProps {
  orderCount: number;
  totalSavings: number;
  onViewOrders: () => void;
  onSaved: (message: string) => void;
}

function splitLegacyTowerAndFlat(
  tower?: string,
  flatNumber?: string
): { towerDisplay: string; flatDisplay: string } {
  const cleanTower = (tower || '').trim();
  const cleanFlat = (flatNumber || '').trim();
  if (cleanTower) {
    return {
      towerDisplay: cleanTower,
      flatDisplay: cleanFlat || '—',
    };
  }
  if (cleanFlat.includes(',')) {
    const parts = cleanFlat.split(',').map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      return {
        towerDisplay: parts[0],
        flatDisplay: parts.slice(1).join(', '),
      };
    }
  }
  return {
    towerDisplay: '—',
    flatDisplay: cleanFlat || '—',
  };
}

export function ProfileView({
  orderCount,
  totalSavings,
  onViewOrders,
  onSaved,
}: ProfileViewProps) {
  const { firebaseUser, profile, logout } = useAuth();

  // Editable Mobile Number
  const [phone, setPhone] = useState('');
  const [savingPhone, setSavingPhone] = useState(false);
  const [phoneFeedback, setPhoneFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Editable Password
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (profile) {
      setPhone(profile.phone || '');
    }
  }, [profile]);

  const { towerDisplay, flatDisplay } = splitLegacyTowerAndFlat(
    profile?.tower,
    profile?.flatNumber
  );

  const handleUpdatePhone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;

    setSavingPhone(true);
    setPhoneFeedback(null);

    try {
      await updateCustomerPhoneOnly(firebaseUser.uid, phone);
      const msg = 'Mobile number updated successfully.';
      setPhoneFeedback({ type: 'success', text: msg });
      onSaved(msg);
    } catch (err) {
      let friendly = 'Unable to update mobile number.';
      if (err instanceof Error) {
        try {
          const parsed = JSON.parse(err.message);
          friendly = parsed.error || err.message;
        } catch {
          friendly = err.message;
        }
      }
      setPhoneFeedback({ type: 'error', text: friendly });
    } finally {
      setSavingPhone(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordFeedback(null);

    if (newPassword.length < 6) {
      setPasswordFeedback({
        type: 'error',
        text: 'New password must be at least 6 characters long.',
      });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordFeedback({
        type: 'error',
        text: 'New password and Confirm Password do not match.',
      });
      return;
    }

    setSavingPassword(true);
    try {
      await updateCustomerPasswordSecure(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      const msg = 'Password updated successfully.';
      setPasswordFeedback({ type: 'success', text: msg });
      onSaved(msg);
    } catch (err) {
      setPasswordFeedback({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'Unable to update password.',
      });
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <section className="max-w-3xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-3.5 sm:space-y-4">
      {/* Compact Colorful Profile Hero Card (Top Actions + Full Unclipped Identity + Stats) */}
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-[#043629] via-[#065F46] to-[#044533] text-white shadow-sm space-y-3.5">
        {/* Top Row: My Profile Label + Install App & Sign Out Buttons */}
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/15">
          <span className="text-xs font-bold tracking-wide text-amber-300 whitespace-nowrap">
            My Profile
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <PWAInstallButton
              variant="compact"
              compactClassName="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 min-h-[32px] text-[11px] font-semibold text-[#043629] bg-amber-300 hover:bg-amber-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            />
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 min-h-[32px] text-[11px] font-semibold text-white bg-white/15 hover:bg-white/25 border border-white/20 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        {/* Full-Width User Identity Row (Zero Cut-off on Mobile) */}
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-amber-300/20 border border-amber-300/40 text-amber-200 flex items-center justify-center shrink-0">
            <UserIcon className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1 space-y-0.5">
            <h1 className="font-display text-lg sm:text-xl font-bold text-white leading-snug break-words">
              {profile?.displayName || firebaseUser?.displayName || 'Customer'}
            </h1>
            <p className="text-xs text-emerald-100/90 break-all leading-snug">
              {profile?.email || firebaseUser?.email}
            </p>
          </div>
        </div>

        {/* Compact 3-Column Colorful Summary Strip */}
        <div className="pt-3 border-t border-white/15 grid grid-cols-3 gap-2 sm:gap-4">
          <button
            type="button"
            onClick={onViewOrders}
            className="text-left p-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 transition-colors cursor-pointer"
          >
            <p className="text-[10px] text-emerald-100/80 flex items-center justify-between">
              <span>Orders</span>
              <ArrowRight className="w-3 h-3 text-amber-300" />
            </p>
            <p className="font-mono text-base sm:text-lg font-bold text-white tabular-nums mt-0.5 flex items-center gap-1">
              <ShoppingBag className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              {orderCount}
            </p>
          </button>

          <div className="p-2 rounded-xl bg-white/10 border border-white/10">
            <p className="text-[10px] text-emerald-100/80">Total Saved</p>
            <p className="font-mono text-base sm:text-lg font-bold text-amber-300 tabular-nums mt-0.5">
              ₹{totalSavings.toLocaleString('en-IN')}
            </p>
          </div>

          <div className="p-2 rounded-xl bg-white/10 border border-white/10 min-w-0">
            <p className="text-[10px] text-emerald-100/80">Society</p>
            <p className="text-xs sm:text-sm font-semibold text-emerald-100 leading-tight break-words mt-1">
              {profile?.societyName || '—'}
            </p>
          </div>
        </div>
      </div>

      {/* Line-by-Line Locked Registration Details (Zero Cut-off, Easy to Read) */}
      <div className="rounded-2xl border border-indigo-200/80 bg-white overflow-hidden shadow-2xs">
        <div className="px-3.5 py-2.5 sm:px-4 bg-indigo-50/80 border-b border-indigo-100 flex items-center justify-between gap-2">
          <h2 className="text-xs sm:text-sm font-bold text-indigo-950">
            Registered Residence Details
          </h2>
          <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-indigo-700 bg-white px-2 py-0.5 rounded-md border border-indigo-200/80 shrink-0">
            <Lock className="w-3 h-3" />
            Fixed
          </span>
        </div>

        <dl className="divide-y divide-stone-100">
          <div className="px-3.5 py-2.5 sm:px-4 flex flex-col gap-0.5">
            <dt className="text-[10.5px] font-semibold text-stone-500">
              Full Name
            </dt>
            <dd className="text-sm font-semibold text-stone-900 break-words">
              {profile?.displayName || firebaseUser?.displayName || '—'}
            </dd>
          </div>

          <div className="px-3.5 py-2.5 sm:px-4 flex flex-col gap-0.5">
            <dt className="text-[10.5px] font-semibold text-stone-500">
              Email ID
            </dt>
            <dd className="text-sm font-medium text-stone-800 break-all">
              {profile?.email || firebaseUser?.email || '—'}
            </dd>
          </div>

          <div className="px-3.5 py-2.5 sm:px-4 flex flex-col gap-0.5">
            <dt className="text-[10.5px] font-semibold text-stone-500">
              Residential Society
            </dt>
            <dd className="text-sm font-semibold text-stone-900 break-words">
              {profile?.societyName || 'Not Assigned'}
            </dd>
          </div>

          <div className="px-3.5 py-2.5 sm:px-4 flex flex-col gap-0.5">
            <dt className="text-[10.5px] font-semibold text-stone-500">
              Tower
            </dt>
            <dd className="text-sm font-medium text-stone-800 break-words">
              {towerDisplay}
            </dd>
          </div>

          <div className="px-3.5 py-2.5 sm:px-4 flex flex-col gap-0.5">
            <dt className="text-[10.5px] font-semibold text-stone-500">
              Flat Number
            </dt>
            <dd className="text-sm font-medium text-stone-800 break-words">
              {flatDisplay}
            </dd>
          </div>
        </dl>
      </div>

      {/* Compact Editable Mobile Number Card (Teal/Emerald Accent) */}
      <form
        onSubmit={handleUpdatePhone}
        className="rounded-2xl border border-teal-200/80 bg-white overflow-hidden shadow-2xs"
      >
        <div className="px-3.5 py-2.5 sm:px-4 bg-teal-50/80 border-b border-teal-100 flex items-center gap-2">
          <Phone className="w-3.5 h-3.5 text-teal-700 shrink-0" />
          <h2 className="text-xs sm:text-sm font-bold text-teal-950">
            Update Mobile Number
          </h2>
        </div>

        <div className="p-3.5 sm:p-4 space-y-2.5">
          <div className="flex gap-2">
            <input
              id="profile-phone"
              type="tel"
              required
              maxLength={20}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
              className="flex-1 min-w-0 px-3 py-1.5 min-h-[38px] text-xs sm:text-sm border border-stone-200 rounded-xl bg-white focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
            />
            <button
              type="submit"
              disabled={savingPhone}
              className="px-3.5 py-1.5 min-h-[38px] text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {savingPhone ? 'Saving...' : 'Update'}
            </button>
          </div>

          {phoneFeedback && (
            <div
              className={`p-2.5 rounded-xl border text-xs flex items-start gap-2 ${
                phoneFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {phoneFeedback.type === 'success' ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
              )}
              <span>{phoneFeedback.text}</span>
            </div>
          )}
        </div>
      </form>

      {/* Compact Editable Password Card (Warm Amber Accent) */}
      <form
        onSubmit={handleUpdatePassword}
        className="rounded-2xl border border-amber-200/80 bg-white overflow-hidden shadow-2xs"
      >
        <div className="px-3.5 py-2.5 sm:px-4 bg-amber-50/80 border-b border-amber-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="w-3.5 h-3.5 text-amber-700 shrink-0" />
            <h2 className="text-xs sm:text-sm font-bold text-amber-950">
              Update Password
            </h2>
          </div>

          <button
            type="button"
            onClick={() => setShowPasswords((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-900 hover:text-amber-700 cursor-pointer"
          >
            {showPasswords ? (
              <>
                <EyeOff className="w-3.5 h-3.5" />
                Hide
              </>
            ) : (
              <>
                <Eye className="w-3.5 h-3.5" />
                Show
              </>
            )}
          </button>
        </div>

        <div className="p-3.5 sm:p-4 space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label
                htmlFor="cust-curr-pwd"
                className="block text-[10.5px] font-semibold text-stone-600 mb-0.5"
              >
                Current Password *
              </label>
              <input
                id="cust-curr-pwd"
                type={showPasswords ? 'text' : 'password'}
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Current password"
                autoComplete="current-password"
                className="w-full px-3 py-1.5 min-h-[38px] text-xs sm:text-sm border border-stone-200 rounded-xl focus:border-amber-600 focus:ring-1 focus:ring-amber-600"
              />
            </div>

            <div className="grid grid-cols-2 sm:contents gap-2.5">
              <div>
                <label
                  htmlFor="cust-new-pwd"
                  className="block text-[10.5px] font-semibold text-stone-600 mb-0.5"
                >
                  New Password *
                </label>
                <input
                  id="cust-new-pwd"
                  type={showPasswords ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 6 chars"
                  autoComplete="new-password"
                  className="w-full px-3 py-1.5 min-h-[38px] text-xs sm:text-sm border border-stone-200 rounded-xl focus:border-amber-600 focus:ring-1 focus:ring-amber-600"
                />
              </div>

              <div>
                <label
                  htmlFor="cust-confirm-pwd"
                  className="block text-[10.5px] font-semibold text-stone-600 mb-0.5"
                >
                  Confirm *
                </label>
                <input
                  id="cust-confirm-pwd"
                  type={showPasswords ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder="Re-enter"
                  autoComplete="new-password"
                  className="w-full px-3 py-1.5 min-h-[38px] text-xs sm:text-sm border border-stone-200 rounded-xl focus:border-amber-600 focus:ring-1 focus:ring-amber-600"
                />
              </div>
            </div>
          </div>

          {passwordFeedback && (
            <div
              className={`p-2.5 rounded-xl border text-xs flex items-start gap-2 ${
                passwordFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {passwordFeedback.type === 'success' ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
              )}
              <span>{passwordFeedback.text}</span>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingPassword}
              className="px-4 py-2 min-h-[38px] text-xs sm:text-sm font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              {savingPassword ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
