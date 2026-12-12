import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  LogIn,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth, type AuthPortalMode } from '../context/AuthContext';
import type { Society } from '../types/models';

interface AuthModalProps {
  open: boolean;
  initialPortal?: AuthPortalMode;
  initialMode?: 'login' | 'signup';
  societies: Society[];
  onClose: () => void;
  onAuthenticated: (portal: AuthPortalMode, isAdmin: boolean) => void;
}

export function AuthModal({
  open,
  initialPortal = 'customer',
  initialMode = 'login',
  societies,
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const {
    signingIn,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
  } = useAuth();

  const [portal, setPortal] = useState<AuthPortalMode>(initialPortal);
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [showPassword, setShowPassword] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [tower, setTower] = useState('');
  const [flatNumber, setFlatNumber] = useState('');
  const [societyId, setSocietyId] = useState('');

  const [localError, setLocalError] = useState<string | null>(null);
  const [localSuccess, setLocalSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setPortal(initialPortal);
      setMode(initialPortal === 'admin' ? 'login' : initialMode);
      setLocalError(null);
      setLocalSuccess(null);
      setConfirmPassword('');
    }
  }, [open, initialPortal, initialMode]);

  if (!open) return null;

  const isAdminPortal = portal === 'admin';
  const isSignup = mode === 'signup' && !isAdminPortal;

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setLocalSuccess(null);

    if (mode === 'signup' && !isAdminPortal) {
      if (password !== confirmPassword) {
        setLocalError('Password and Confirm Password do not match.');
        return;
      }
      if (societies.length > 0 && !societyId) {
        setLocalError('Please select your Residential Society to complete registration.');
        return;
      }
      const selectedSociety = societies.find((s) => s.societyId === societyId);
      const res = await signUpWithEmail({
        displayName,
        email,
        password,
        phone,
        tower,
        flatNumber,
        societyId: selectedSociety?.societyId || '',
        societyName: selectedSociety?.name || '',
      });
      if (!res.ok) {
        setLocalError(res.error || 'Could not complete registration.');
        return;
      }
      onAuthenticated('customer', false);
      onClose();
      return;
    }

    const res = await signInWithEmail(email, password, portal);
    if (!res.ok) {
      setLocalError(res.error || 'Unable to sign in.');
      return;
    }
    if (res.error) {
      setLocalSuccess(res.error);
      return;
    }
    if (isAdminPortal && !res.isAdmin) {
      setLocalError(
        'This account does not have Admin access. Please use Customer Login.'
      );
      return;
    }
    onAuthenticated(
      isAdminPortal && res.isAdmin ? 'admin' : 'customer',
      res.isAdmin
    );
    onClose();
  };

  const handleForgotPassword = async () => {
    if (!email.trim()) {
      setLocalError(
        'Enter your registered Email ID first, then click Forgot password.'
      );
      return;
    }
    setLocalError(null);
    const res = await sendPasswordReset(email);
    if (res.ok) {
      setLocalSuccess('Password reset link sent to your email inbox.');
    } else {
      setLocalError(res.error || 'Unable to send reset email.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#021D16]/70 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-gradient-to-b from-emerald-50/80 via-white to-amber-50/50 w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl border border-emerald-300/60">
        {/* Vibrant Emerald-Gold Header */}
        <div className="px-5 sm:px-6 pt-4 pb-4 bg-gradient-to-r from-[#043629] via-[#065F46] to-[#044533] text-white border-b border-emerald-400/20">
          <div className="w-10 h-1 bg-white/30 rounded-full mx-auto mb-3 sm:hidden" />

          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src="/logo.png"
                alt="Happiiz Bulk"
                className="w-10 h-10 rounded-xl object-cover ring-1 ring-white/30 shadow-xs shrink-0"
              />
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300 mb-0.5">
                  {isAdminPortal ? (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>Authorized Admin Access</span>
                    </>
                  ) : isSignup ? (
                    <>
                      <UserPlus className="w-3.5 h-3.5 shrink-0" />
                      <span>Join Community Bulk Savings</span>
                    </>
                  ) : (
                    <>
                      <LogIn className="w-3.5 h-3.5 shrink-0" />
                      <span>Welcome Back</span>
                    </>
                  )}
                </div>
                <h2
                  id="auth-modal-title"
                  className="font-display text-lg sm:text-xl font-bold tracking-tight text-white"
                >
                  {isAdminPortal
                    ? 'Admin Portal Login'
                    : isSignup
                    ? 'Customer Registration'
                    : 'Customer Login'}
                </h2>
                <p className="text-xs mt-0.5 text-emerald-100/85">
                  {isAdminPortal
                    ? 'Sign in with your authorized Admin Email ID & Password'
                    : isSignup
                    ? 'Register with your Email ID, Password, Society, Tower & Flat'
                    : 'Sign in with your registered Email ID & Password'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close sign in dialog"
              className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Colorful Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-4">
          {/* Colorful Customer Login / New Registration Switcher */}
          {!isAdminPortal && (
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-emerald-100/80 border border-emerald-200/90">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setLocalError(null);
                  setLocalSuccess(null);
                }}
                className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs sm:text-sm font-bold rounded-lg transition-all cursor-pointer ${
                  mode === 'login'
                    ? 'bg-gradient-to-r from-[#043629] to-[#065F46] text-white shadow-sm'
                    : 'text-[#052E24] hover:bg-white/70'
                }`}
              >
                <LogIn className="w-3.5 h-3.5" />
                Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setLocalError(null);
                  setLocalSuccess(null);
                }}
                className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs sm:text-sm font-bold rounded-lg transition-all cursor-pointer ${
                  mode === 'signup'
                    ? 'bg-gradient-to-r from-amber-500 to-amber-600 text-white shadow-sm'
                    : 'text-[#052E24] hover:bg-white/70'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                New Registration
              </button>
            </div>
          )}

          {/* Email ID & Password Form */}
          <form onSubmit={handleEmailSubmit} className="space-y-3.5">
            {isSignup && (
              <div>
                <label
                  htmlFor="auth-name"
                  className="block text-xs font-bold text-[#052E24] mb-1"
                >
                  Full Name *
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  maxLength={100}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-white border border-emerald-200 rounded-xl text-stone-900 placeholder:text-stone-400 focus:border-[#065F46] focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-bold text-[#052E24] mb-1"
              >
                {isAdminPortal
                  ? 'Authorized Admin Email ID *'
                  : isSignup
                  ? 'Email ID (Your Login ID) *'
                  : 'Email ID *'}
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={
                  isAdminPortal ? 'admin@happiiz.com' : 'yourname@example.com'
                }
                className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-white border border-emerald-200 rounded-xl text-stone-900 placeholder:text-stone-400 focus:border-[#065F46] focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-bold text-[#052E24]"
                >
                  {isSignup ? 'Create Password *' : 'Password *'}
                </label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={handleForgotPassword}
                    className="text-xs font-semibold text-amber-700 hover:text-amber-800 hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full pl-3.5 pr-11 py-2.5 min-h-[42px] text-sm bg-white border border-emerald-200 rounded-xl text-stone-900 placeholder:text-stone-400 focus:border-[#065F46] focus:ring-2 focus:ring-emerald-600/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-emerald-700/70 hover:text-[#052E24] cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {isSignup && (
              <>
                <div>
                  <label
                    htmlFor="auth-confirm-password"
                    className="block text-xs font-bold text-[#052E24] mb-1"
                  >
                    Confirm Password *
                  </label>
                  <input
                    id="auth-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-white border border-emerald-200 rounded-xl text-stone-900 placeholder:text-stone-400 focus:border-[#065F46] focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="auth-phone"
                    className="block text-xs font-bold text-[#052E24] mb-1"
                  >
                    Mobile Number *
                  </label>
                  <input
                    id="auth-phone"
                    type="tel"
                    required
                    maxLength={20}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="e.g. +91 98765 43210"
                    className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-white border border-emerald-200 rounded-xl text-stone-900 placeholder:text-stone-400 focus:border-[#065F46] focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="auth-tower"
                      className="block text-xs font-bold text-[#052E24] mb-1"
                    >
                      Tower *
                    </label>
                    <input
                      id="auth-tower"
                      type="text"
                      required
                      maxLength={40}
                      value={tower}
                      onChange={(e) => setTower(e.target.value)}
                      placeholder="e.g. Tower B"
                      className="w-full px-3 py-2.5 min-h-[42px] text-sm bg-white border border-emerald-200 rounded-xl text-stone-900 placeholder:text-stone-400 focus:border-[#065F46] focus:ring-2 focus:ring-emerald-600/20"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="auth-flat"
                      className="block text-xs font-bold text-[#052E24] mb-1"
                    >
                      Flat Number *
                    </label>
                    <input
                      id="auth-flat"
                      type="text"
                      required
                      maxLength={40}
                      value={flatNumber}
                      onChange={(e) => setFlatNumber(e.target.value)}
                      placeholder="e.g. 1204"
                      className="w-full px-3 py-2.5 min-h-[42px] text-sm bg-white border border-emerald-200 rounded-xl text-stone-900 placeholder:text-stone-400 focus:border-[#065F46] focus:ring-2 focus:ring-emerald-600/20"
                    />
                  </div>
                </div>

                {societies.length > 0 && (
                  <div>
                    <label
                      htmlFor="auth-society"
                      className="block text-xs font-bold text-[#052E24] mb-1"
                    >
                      Residential Society *
                    </label>
                    <select
                      id="auth-society"
                      required
                      value={societyId}
                      onChange={(e) => setSocietyId(e.target.value)}
                      className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-white border border-emerald-200 rounded-xl text-stone-900 focus:border-[#065F46] focus:ring-2 focus:ring-emerald-600/20"
                    >
                      <option value="">Select your residential society</option>
                      {societies.map((s) => (
                        <option key={s.societyId} value={s.societyId}>
                          {s.name} — {s.area}, {s.city}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1.5 text-[11px] text-emerald-900/75 bg-amber-50/80 border border-amber-200/80 rounded-lg px-2.5 py-1.5">
                      Society, Tower &amp; Flat are fixed once registered. Mobile number &amp; password can be updated anytime in My Profile.
                    </p>
                  </div>
                )}
              </>
            )}

            {localError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-xs text-rose-800 leading-relaxed">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                <span>{localError}</span>
              </div>
            )}

            {localSuccess && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-2.5 text-xs text-emerald-900 leading-relaxed">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>{localSuccess}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={signingIn}
              className={`w-full py-3 px-4 min-h-[46px] text-sm font-bold text-white rounded-xl shadow-md transition-all cursor-pointer active:scale-[0.99] disabled:opacity-60 ${
                isSignup
                  ? 'bg-gradient-to-r from-amber-500 via-amber-600 to-orange-500 hover:brightness-105'
                  : 'bg-gradient-to-r from-[#043629] via-[#065F46] to-[#044533] hover:brightness-110'
              }`}
            >
              {signingIn
                ? 'Please wait...'
                : isAdminPortal
                ? 'Sign In to Admin Portal'
                : isSignup
                ? 'Complete Registration'
                : 'Login to My Account'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
