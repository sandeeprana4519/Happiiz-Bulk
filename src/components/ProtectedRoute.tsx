import React, { useState } from 'react';
import { Lock, LogIn, MailCheck, RefreshCw, ShieldCheck } from 'lucide-react';
import { useAuth, type AuthPortalMode } from '../context/AuthContext';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requireAdmin?: boolean;
  sectionTitle: string;
  sectionDescription: string;
  onOpenAuth: (portal: AuthPortalMode, mode?: 'login' | 'signup') => void;
}

export function ProtectedRoute({
  children,
  requireAdmin = false,
  sectionTitle,
  sectionDescription,
  onOpenAuth,
}: ProtectedRouteProps) {
  const {
    firebaseUser,
    isAdmin,
    authReady,
    needsEmailVerification,
    resendVerificationEmail,
    refreshVerificationState,
  } = useAuth();
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!authReady) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-20 text-center">
        <div className="h-5 w-40 bg-zinc-200/70 rounded-lg mx-auto mb-3 animate-pulse" />
        <div className="h-4 w-64 bg-zinc-200/60 rounded-lg mx-auto animate-pulse" />
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <section className="max-w-xl mx-auto px-4 sm:px-6 py-16 sm:py-20">
        <div className="border border-zinc-200 rounded-2xl p-8 bg-white shadow-xs text-center">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto mb-5">
            {requireAdmin ? (
              <ShieldCheck className="w-6 h-6" />
            ) : (
              <Lock className="w-5 h-5" />
            )}
          </div>
          <h2 className="text-2xl font-bold text-zinc-950 mb-2">
            {requireAdmin
              ? 'Admin Operations Login Required'
              : `Sign in to view ${sectionTitle}`}
          </h2>
          <p className="text-sm text-zinc-600 leading-relaxed mb-7">
            {sectionDescription}
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onOpenAuth(requireAdmin ? 'admin' : 'customer', 'login')}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              {requireAdmin ? 'Open Admin Login' : 'Sign In'}
            </button>
            {!requireAdmin && (
              <button
                type="button"
                onClick={() => onOpenAuth('customer', 'signup')}
                className="w-full sm:w-auto inline-flex items-center justify-center px-6 py-3 min-h-[44px] text-sm font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
              >
                Create Account
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  if (needsEmailVerification) {
    return (
      <section className="max-w-xl mx-auto px-4 sm:px-6 py-16">
        <div className="border border-amber-200 rounded-2xl p-8 bg-white shadow-xs text-center">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center mx-auto mb-5">
            <MailCheck className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-bold text-zinc-950 mb-2">
            Verify Your Email to Continue
          </h2>
          <p className="text-sm text-zinc-600 leading-relaxed mb-6">
            We sent a verification link to <strong>{firebaseUser.email}</strong>. Click the link in your inbox, then tap Refresh below to unlock ordering and profile saving.
          </p>
          {statusMsg && (
            <p className="text-xs font-medium text-emerald-800 bg-emerald-50 rounded-xl py-2.5 px-4 mb-5">
              {statusMsg}
            </p>
          )}
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const verified = await refreshVerificationState();
                setBusy(false);
                if (!verified) {
                  setStatusMsg('Still waiting for email verification. Check spam folder or resend.');
                }
              }}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
              I&rsquo;ve Verified — Refresh
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const res = await resendVerificationEmail();
                setBusy(false);
                setStatusMsg(
                  res.ok
                    ? 'Fresh verification link sent to your inbox.'
                    : res.error || 'Could not resend right now.'
                );
              }}
              className="inline-flex items-center justify-center px-5 py-3 min-h-[44px] text-sm font-semibold text-zinc-800 bg-zinc-100 hover:bg-zinc-200 rounded-xl cursor-pointer"
            >
              Resend Link
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (requireAdmin && !isAdmin) {
    return (
      <section className="max-w-xl mx-auto px-4 sm:px-6 py-16 sm:py-20">
        <div className="border border-zinc-200 rounded-2xl p-8 bg-white shadow-xs text-center">
          <div className="w-12 h-12 rounded-2xl bg-zinc-100 text-zinc-700 flex items-center justify-center mx-auto mb-5">
            <Lock className="w-5 h-5" />
          </div>
          <h2 className="text-2xl font-bold text-zinc-950 mb-2">
            Admin Portal Access Restricted
          </h2>
          <p className="text-sm text-zinc-600 leading-relaxed mb-6">
            You are signed in as <strong>{firebaseUser.email}</strong> (Customer Account). Purchase Work Orders, COD confirmations, and catalog pricing are restricted to verified Operations Admin accounts.
          </p>
          <button
            type="button"
            onClick={() => onOpenAuth('admin', 'login')}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] text-sm font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-xl transition-colors cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            Switch to Admin Account
          </button>
        </div>
      </section>
    );
  }

  return <>{children}</>;
}
