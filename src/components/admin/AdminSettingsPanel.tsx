import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  UserCog,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { FIREBASE_META, IS_PERSISTENT_LOCAL_CACHE } from '../../lib/firebase';
import {
  DEFAULT_PRIVACY_POLICY,
  DEFAULT_TERMS_AND_CONDITIONS,
  resolveSiteSettings,
} from '../../lib/defaultSiteSettings';
import {
  saveSiteSettingsAdmin,
  sendAdminPasswordResetEmail,
  updateAdminEmailSecure,
  updateAdminPasswordSecure,
  updateAdminProfileDetails,
} from '../../services/bulkService';
import type { AdminProfile, AppSetting } from '../../types/models';

interface AdminSettingsPanelProps {
  appSetting: AppSetting | null;
  adminProfile: AdminProfile | null;
  collectionCounts?: {
    societies: number;
    customers: number;
    products: number;
    orders: number;
  };
  seeding?: boolean;
  onSeedCatalog?: () => Promise<void>;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

type SettingsTab = 'site' | 'account' | 'legal' | 'database';

export function AdminSettingsPanel({
  appSetting,
  adminProfile,
  collectionCounts,
  seeding = false,
  onSeedCatalog,
  onNotify,
}: AdminSettingsPanelProps) {
  const {
    firebaseUser,
    firebaseStatus,
    checkingConnection,
    refreshFirebaseStatus,
  } = useAuth();
  const [activeTab, setActiveTab] = useState<SettingsTab>('site');

  // --- Tab 1: Site & Contact Info ---
  const resolved = resolveSiteSettings(appSetting);
  const [brandName, setBrandName] = useState(resolved.brandName);
  const [tagline, setTagline] = useState(resolved.tagline);
  const [supportPhone, setSupportPhone] = useState(resolved.supportPhone);
  const [whatsappNumber, setWhatsappNumber] = useState(resolved.whatsappNumber);
  const [supportEmail, setSupportEmail] = useState(resolved.supportEmail);
  const [officeAddress, setOfficeAddress] = useState(resolved.officeAddress);
  const [codEnabled, setCodEnabled] = useState(resolved.codEnabled);
  const [freeDeliveryThreshold, setFreeDeliveryThreshold] = useState(
    String(resolved.freeDeliveryThreshold)
  );
  const [cancellationCutoffNote, setCancellationCutoffNote] = useState(
    resolved.cancellationCutoffNote
  );
  const [savingSite, setSavingSite] = useState(false);
  const [siteError, setSiteError] = useState<string | null>(null);

  // --- Tab 2: Admin Account, Login ID & Password ---
  const [adminName, setAdminName] = useState(
    adminProfile?.displayName || firebaseUser?.displayName || 'Operations Admin'
  );
  const [adminPhone, setAdminPhone] = useState(adminProfile?.phone || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPasswordForPwd, setCurrentPasswordForPwd] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);

  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [currentPasswordForEmail, setCurrentPasswordForEmail] = useState('');
  const [updatingEmail, setUpdatingEmail] = useState(false);
  const [accountFeedback, setAccountFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // --- Tab 3: Privacy Policy & Terms ---
  const [privacyPolicy, setPrivacyPolicy] = useState(resolved.privacyPolicy);
  const [termsAndConditions, setTermsAndConditions] = useState(
    resolved.termsAndConditions
  );
  const [savingLegal, setSavingLegal] = useState(false);
  const [legalError, setLegalError] = useState<string | null>(null);

  useEffect(() => {
    const next = resolveSiteSettings(appSetting);
    setBrandName(next.brandName);
    setTagline(next.tagline);
    setSupportPhone(next.supportPhone);
    setWhatsappNumber(next.whatsappNumber);
    setSupportEmail(next.supportEmail);
    setOfficeAddress(next.officeAddress);
    setCodEnabled(next.codEnabled);
    setFreeDeliveryThreshold(String(next.freeDeliveryThreshold));
    setCancellationCutoffNote(next.cancellationCutoffNote);
    setPrivacyPolicy(next.privacyPolicy);
    setTermsAndConditions(next.termsAndConditions);
  }, [appSetting]);

  useEffect(() => {
    if (adminProfile) {
      setAdminName(adminProfile.displayName || 'Operations Admin');
      setAdminPhone(adminProfile.phone || '');
    }
  }, [adminProfile]);

  const hasPasswordProvider = Boolean(
    firebaseUser?.providerData.some((p) => p.providerId === 'password')
  );
  const currentAdminEmail = adminProfile?.email || firebaseUser?.email || '';

  const handleSaveSiteSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSite(true);
    setSiteError(null);
    try {
      await saveSiteSettingsAdmin(
        {
          brandName,
          tagline,
          supportPhone,
          whatsappNumber,
          supportEmail,
          officeAddress,
          codEnabled,
          freeDeliveryThreshold: Number(freeDeliveryThreshold || 0),
          cancellationCutoffNote,
        },
        appSetting
      );
      onNotify('Site settings, contact numbers, and address updated live!');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to save site settings.';
      setSiteError(msg);
      onNotify(msg, 'error');
    } finally {
      setSavingSite(false);
    }
  };

  const handleSaveAdminProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setSavingProfile(true);
    setAccountFeedback(null);
    try {
      await updateAdminProfileDetails(firebaseUser.uid, {
        displayName: adminName,
        phone: adminPhone,
      });
      setAccountFeedback({
        type: 'success',
        text: 'Admin profile name and mobile number updated successfully.',
      });
      onNotify('Admin profile updated.');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to update Admin profile.';
      setAccountFeedback({ type: 'error', text: msg });
      onNotify(msg, 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setAccountFeedback(null);

    if (newPassword.length < 6) {
      setAccountFeedback({
        type: 'error',
        text: 'New password must be at least 6 characters long.',
      });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setAccountFeedback({
        type: 'error',
        text: 'New password and confirm password do not match.',
      });
      return;
    }

    setUpdatingPassword(true);
    try {
      const result = await updateAdminPasswordSecure(
        currentPasswordForPwd,
        newPassword
      );
      setCurrentPasswordForPwd('');
      setNewPassword('');
      setConfirmNewPassword('');
      const msg =
        result.mode === 'linked'
          ? 'Email/Password login enabled and password saved for your Admin account!'
          : 'Admin password updated successfully!';
      setAccountFeedback({ type: 'success', text: msg });
      onNotify(msg);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to update password.';
      setAccountFeedback({ type: 'error', text: msg });
      onNotify(msg, 'error');
    } finally {
      setUpdatingPassword(false);
    }
  };

  const handleSendResetEmail = async () => {
    if (!currentAdminEmail) return;
    setSendingReset(true);
    setAccountFeedback(null);
    try {
      await sendAdminPasswordResetEmail(currentAdminEmail);
      const msg = `Password reset / setup link sent to ${currentAdminEmail}. Check your inbox or spam folder.`;
      setAccountFeedback({ type: 'success', text: msg });
      onNotify(msg);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to send reset email.';
      setAccountFeedback({ type: 'error', text: msg });
      onNotify(msg, 'error');
    } finally {
      setSendingReset(false);
    }
  };

  const handleUpdateAdminEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setAccountFeedback(null);
    setUpdatingEmail(true);
    try {
      await updateAdminEmailSecure(currentPasswordForEmail, newAdminEmail);
      const msg = `Verification link sent to ${newAdminEmail.trim()}. Click the link in that email to complete updating your Admin Login ID.`;
      setAccountFeedback({ type: 'success', text: msg });
      onNotify(msg);
      setNewAdminEmail('');
      setCurrentPasswordForEmail('');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to update Admin email.';
      setAccountFeedback({ type: 'error', text: msg });
      onNotify(msg, 'error');
    } finally {
      setUpdatingEmail(false);
    }
  };

  const handleSaveLegalPages = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingLegal(true);
    setLegalError(null);
    try {
      await saveSiteSettingsAdmin(
        {
          privacyPolicy,
          termsAndConditions,
        },
        appSetting
      );
      onNotify(
        'Privacy Policy and Terms & Conditions updated live in the website footer!'
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to save legal pages.';
      setLegalError(msg);
      onNotify(msg, 'error');
    } finally {
      setSavingLegal(false);
    }
  };

  const tabs: { id: SettingsTab; label: string; icon: typeof Building2 }[] = [
    { id: 'site', label: 'Site, Contact & Address', icon: Building2 },
    { id: 'account', label: 'Admin ID & Password', icon: KeyRound },
    { id: 'legal', label: 'Privacy Policy & Terms', icon: FileText },
    { id: 'database', label: 'Database & Security', icon: Database },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Section Tabs */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-zinc-950">
              Platform &amp; Admin Settings
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Update site brand name, mobile/contact numbers, business address, Admin credentials, and website Privacy Policy &amp; Terms pages.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl shrink-0">
            <ShieldCheck className="w-3.5 h-3.5" />
            Live Sync Enabled
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-4">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-emerald-700 text-white'
                    : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ================================================================= */}
      {/* TAB 1: SITE BRAND, CONTACT NUMBERS, ADDRESS & ORDER POLICIES      */}
      {/* ================================================================= */}
      {activeTab === 'site' && (
        <form
          onSubmit={handleSaveSiteSettings}
          className="bg-white border border-zinc-200 rounded-2xl p-5 sm:p-6 space-y-6"
        >
          <div>
            <h3 className="text-base font-bold text-zinc-950">
              Site Identity &amp; Contact Information
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Changes appear immediately across the header, storefront, legal pages, and website footer.
            </p>
          </div>

          {siteError && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{siteError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Site / Brand Name *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                placeholder="e.g. Happiiz Bulk"
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-zinc-200 rounded-xl bg-white focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Site Tagline / Slogan
              </label>
              <input
                type="text"
                maxLength={160}
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="e.g. Buy Together. Save Together."
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-zinc-200 rounded-xl bg-white focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Primary Support Mobile / Phone Number *
              </label>
              <input
                type="tel"
                required
                maxLength={30}
                value={supportPhone}
                onChange={(e) => setSupportPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-zinc-200 rounded-xl bg-white focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                WhatsApp / Alternate Contact Number
              </label>
              <input
                type="tel"
                maxLength={30}
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                placeholder="+91 98450 11240"
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-zinc-200 rounded-xl bg-white focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Contact / Support Email Address
              </label>
              <input
                type="email"
                maxLength={160}
                value={supportEmail}
                onChange={(e) => setSupportEmail(e.target.value)}
                placeholder="support@happiizbulk.in"
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-zinc-200 rounded-xl bg-white focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Free Delivery Threshold (₹)
              </label>
              <input
                type="number"
                min={0}
                max={50000}
                value={freeDeliveryThreshold}
                onChange={(e) => setFreeDeliveryThreshold(e.target.value)}
                placeholder="0 for free delivery on all orders"
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-zinc-200 rounded-xl bg-white focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Business / Office Address
              </label>
              <textarea
                rows={2}
                maxLength={300}
                value={officeAddress}
                onChange={(e) => setOfficeAddress(e.target.value)}
                placeholder="Full office or distribution hub address shown in footer & legal pages"
                className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-xl bg-white focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700 resize-y"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Cancellation Policy Short Note
              </label>
              <textarea
                rows={2}
                maxLength={240}
                value={cancellationCutoffNote}
                onChange={(e) => setCancellationCutoffNote(e.target.value)}
                placeholder="Short policy note shown to customers about order cancellation."
                className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-xl bg-white focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700 resize-y"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-zinc-100">
            <label className="inline-flex items-center gap-2.5 text-sm font-medium text-zinc-800 cursor-pointer">
              <input
                type="checkbox"
                checked={codEnabled}
                onChange={(e) => setCodEnabled(e.target.checked)}
                className="w-4 h-4 rounded border-zinc-300 text-emerald-700 focus:ring-emerald-700"
              />
              <span>Enable 100% Cash on Delivery (COD) on Storefront</span>
            </label>

            <button
              type="submit"
              disabled={savingSite}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {savingSite ? 'Saving...' : 'Save Site Settings'}
            </button>
          </div>
        </form>
      )}

      {/* ================================================================= */}
      {/* TAB 2: ADMIN PROFILE, LOGIN ID & PASSWORD UPDATE                  */}
      {/* ================================================================= */}
      {activeTab === 'account' && (
        <div className="space-y-6">
          {accountFeedback && (
            <div
              className={`p-4 rounded-2xl border text-xs flex items-start gap-2.5 ${
                accountFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {accountFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              )}
              <span className="leading-relaxed">{accountFeedback.text}</span>
            </div>
          )}

          {/* 2A. Admin Name & Mobile Number */}
          <form
            onSubmit={handleSaveAdminProfile}
            className="bg-white border border-zinc-200 rounded-2xl p-5 sm:p-6 space-y-5"
          >
            <div className="flex items-center gap-2.5">
              <UserCog className="w-5 h-5 text-emerald-700 shrink-0" />
              <div>
                <h3 className="text-base font-bold text-zinc-950">
                  Admin Profile Details
                </h3>
                <p className="text-xs text-zinc-500">
                  Update your Admin display name and personal mobile number.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Current Admin Login Email ID
                </label>
                <input
                  type="text"
                  readOnly
                  value={currentAdminEmail}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-zinc-200 rounded-xl bg-zinc-50 text-zinc-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Admin Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  placeholder="Operations Admin"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-zinc-200 rounded-xl bg-white focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Admin Mobile Number
                </label>
                <input
                  type="tel"
                  maxLength={30}
                  value={adminPhone}
                  onChange={(e) => setAdminPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-zinc-200 rounded-xl bg-white focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {savingProfile ? 'Updating...' : 'Save Admin Profile'}
              </button>
            </div>
          </form>

          {/* 2B. Update Password */}
          <form
            onSubmit={handleUpdatePassword}
            className="bg-white border border-zinc-200 rounded-2xl p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <KeyRound className="w-5 h-5 text-emerald-700 shrink-0" />
                <div>
                  <h3 className="text-base font-bold text-zinc-950">
                    {hasPasswordProvider
                      ? 'Update Admin Password'
                      : 'Set Admin Login Password'}
                  </h3>
                  <p className="text-xs text-zinc-500">
                    {hasPasswordProvider
                      ? 'Verify your current password to set a new password immediately.'
                      : 'You signed in with Google. Set a password here to also log in directly with Email & Password.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowPasswords((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-600 hover:text-zinc-900 whitespace-nowrap cursor-pointer"
              >
                {showPasswords ? (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    Hide Passwords
                  </>
                ) : (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    Show Passwords
                  </>
                )}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {hasPasswordProvider && (
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Current Password *
                  </label>
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    required
                    value={currentPasswordForPwd}
                    onChange={(e) => setCurrentPasswordForPwd(e.target.value)}
                    placeholder="Enter current password"
                    autoComplete="current-password"
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-zinc-200 rounded-xl bg-white focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  New Password *
                </label>
                <input
                  type={showPasswords ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 6 characters"
                  autoComplete="new-password"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-zinc-200 rounded-xl bg-white focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Confirm New Password *
                </label>
                <input
                  type={showPasswords ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  autoComplete="new-password"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-zinc-200 rounded-xl bg-white focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-100">
              <button
                type="button"
                disabled={sendingReset}
                onClick={handleSendResetEmail}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] text-xs font-semibold text-zinc-800 bg-zinc-100 hover:bg-zinc-200 disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5" />
                {sendingReset
                  ? 'Sending Link...'
                  : 'Send Password Reset Email'}
              </button>

              <button
                type="submit"
                disabled={updatingPassword}
                className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-zinc-950 hover:bg-emerald-800 disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                {updatingPassword
                  ? 'Updating...'
                  : hasPasswordProvider
                    ? 'Update Password'
                    : 'Set Password'}
              </button>
            </div>
          </form>

          {/* 2C. Update Admin Login Email ID */}
          <form
            onSubmit={handleUpdateAdminEmail}
            className="bg-white border border-zinc-200 rounded-2xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center gap-2.5">
              <Mail className="w-5 h-5 text-emerald-700 shrink-0" />
              <div>
                <h3 className="text-base font-bold text-zinc-950">
                  Update Admin Login Email ID
                </h3>
                <p className="text-xs text-zinc-500">
                  A verification email will be sent to the new address. Your Admin access remains linked to your account UID once verified.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  New Admin Email ID *
                </label>
                <input
                  type="email"
                  required
                  value={newAdminEmail}
                  onChange={(e) => setNewAdminEmail(e.target.value)}
                  placeholder="newadmin@yourdomain.com"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-zinc-200 rounded-xl bg-white focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Current Password (Required for Verification) *
                </label>
                <input
                  type={showPasswords ? 'text' : 'password'}
                  required
                  value={currentPasswordForEmail}
                  onChange={(e) => setCurrentPasswordForEmail(e.target.value)}
                  placeholder="Enter current Admin password"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-zinc-200 rounded-xl bg-white focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={updatingEmail}
                className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] text-sm font-semibold text-emerald-950 bg-emerald-100 hover:bg-emerald-200 disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
              >
                <Mail className="w-4 h-4" />
                {updatingEmail
                  ? 'Sending Verification...'
                  : 'Send Email Change Verification'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: PRIVACY POLICY & TERMS AND CONDITIONS EDITOR               */}
      {/* ================================================================= */}
      {activeTab === 'legal' && (
        <form
          onSubmit={handleSaveLegalPages}
          className="bg-white border border-zinc-200 rounded-2xl p-5 sm:p-6 space-y-6"
        >
          <div>
            <h3 className="text-base font-bold text-zinc-950">
              Privacy Policy &amp; Terms and Conditions Pages
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              These pages appear in the bottom footer of your website and open directly when customers click them. Separate sections with a blank line.
            </p>
          </div>

          {legalError && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{legalError}</span>
            </div>
          )}

          {/* Privacy Policy Field */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <label className="text-xs font-bold text-zinc-800">
                Privacy Policy Content
              </label>
              <div className="flex items-center gap-3">
                <span className="text-[11px] font-mono text-zinc-400">
                  {privacyPolicy.length.toLocaleString()} / 15,000
                </span>
                <button
                  type="button"
                  onClick={() => setPrivacyPolicy(DEFAULT_PRIVACY_POLICY)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset Default
                </button>
              </div>
            </div>
            <textarea
              rows={10}
              maxLength={15000}
              value={privacyPolicy}
              onChange={(e) => setPrivacyPolicy(e.target.value)}
              className="w-full px-4 py-3 text-sm leading-relaxed border border-zinc-200 rounded-xl bg-white focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700 resize-y"
            />
          </div>

          {/* Terms & Conditions Field */}
          <div className="space-y-2 pt-2 border-t border-zinc-100">
            <div className="flex items-center justify-between gap-3">
              <label className="text-xs font-bold text-zinc-800">
                Terms &amp; Conditions Content
              </label>
              <div className="flex items-center gap-3">
                <span className="text-[11px] font-mono text-zinc-400">
                  {termsAndConditions.length.toLocaleString()} / 15,000
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setTermsAndConditions(DEFAULT_TERMS_AND_CONDITIONS)
                  }
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset Default
                </button>
              </div>
            </div>
            <textarea
              rows={10}
              maxLength={15000}
              value={termsAndConditions}
              onChange={(e) => setTermsAndConditions(e.target.value)}
              className="w-full px-4 py-3 text-sm leading-relaxed border border-zinc-200 rounded-xl bg-white focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700 resize-y"
            />
          </div>

          <div className="flex justify-end pt-2 border-t border-zinc-100">
            <button
              type="submit"
              disabled={savingLegal}
              className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {savingLegal ? 'Saving Legal Pages...' : 'Save Privacy Policy & Terms'}
            </button>
          </div>
        </form>
      )}

      {/* ================================================================= */}
      {/* TAB 4: DATABASE CONNECTION & LOCAL SECURITY STATUS                */}
      {/* ================================================================= */}
      {activeTab === 'database' && (
        <div className="bg-white border border-zinc-200 rounded-2xl p-5 sm:p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center justify-center shrink-0">
                <Database className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-zinc-950">
                  Live Firestore Database &amp; Local Secure Session
                </h3>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Encrypted HTTPS/TLS connection with automatic long-polling fallback, multi-tab IndexedDB local cache, and role-isolated Firebase Authentication.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={checkingConnection}
                onClick={async () => {
                  const res = await refreshFirebaseStatus();
                  onNotify(
                    res.connected
                      ? `Live Firestore verified (${res.latencyMs}ms · Encrypted TLS).`
                      : res.message,
                    res.connected ? 'success' : 'error'
                  );
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[42px] text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${checkingConnection ? 'animate-spin' : ''}`}
                />
                {checkingConnection ? 'Testing...' : 'Test Live Connection'}
              </button>
              {onSeedCatalog && (
                <button
                  type="button"
                  disabled={seeding}
                  onClick={onSeedCatalog}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[42px] text-xs font-semibold text-zinc-800 bg-zinc-100 hover:bg-zinc-200 disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Database className="w-3.5 h-3.5" />
                  {seeding ? 'Syncing...' : 'Sync Starter Catalog'}
                </button>
              )}
            </div>
          </div>

          {/* Connection Health Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl border border-zinc-200 bg-zinc-50/70">
              <p className="text-[11px] font-semibold text-zinc-500">
                Database Status
              </p>
              <p
                className={`mt-1 text-sm font-bold flex items-center gap-1.5 ${
                  firebaseStatus?.connected ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {firebaseStatus?.connected ? 'Connected Live' : 'Checking...'}
              </p>
              <p className="mt-1 text-[11px] font-mono text-zinc-500">
                Latency: {firebaseStatus?.latencyMs ?? '—'} ms ·{' '}
                {firebaseStatus?.checkedAt || 'Now'}
              </p>
            </div>

            <div className="p-4 rounded-xl border border-zinc-200 bg-zinc-50/70">
              <p className="text-[11px] font-semibold text-zinc-500">
                Local Login &amp; Session
              </p>
              <p className="mt-1 text-sm font-bold text-zinc-950 flex items-center gap-1.5">
                <Lock className="w-4 h-4 text-emerald-700 shrink-0" />
                Email/Password + Google
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">
                IndexedDB + LocalStorage encrypted token
              </p>
            </div>

            <div className="p-4 rounded-xl border border-zinc-200 bg-zinc-50/70">
              <p className="text-[11px] font-semibold text-zinc-500">
                Local Database Cache
              </p>
              <p className="mt-1 text-sm font-bold text-zinc-950">
                {IS_PERSISTENT_LOCAL_CACHE
                  ? 'IndexedDB Multi-Tab Active'
                  : 'Memory Cache Active'}
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">
                Auto long-polling fallback enabled
              </p>
            </div>

            <div className="p-4 rounded-xl border border-zinc-200 bg-zinc-50/70">
              <p className="text-[11px] font-semibold text-zinc-500">
                Security Rules Isolation
              </p>
              <p className="mt-1 text-sm font-bold text-emerald-800">
                RBAC Enforced
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">
                /admins isolated from /users PII
              </p>
            </div>
          </div>

          {/* Connection Metadata & Live Record Counts */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-zinc-100 text-xs">
            <div className="space-y-2">
              <p className="font-bold text-zinc-900">Firestore Connection Details</p>
              <div className="flex items-center justify-between py-1.5 border-b border-zinc-100">
                <span className="text-zinc-500">Firebase Project ID</span>
                <span className="font-mono font-semibold text-zinc-900">
                  {FIREBASE_META.projectId}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-zinc-100">
                <span className="text-zinc-500">Firestore Database ID</span>
                <span className="font-mono font-semibold text-zinc-900 truncate max-w-[230px]">
                  {FIREBASE_META.databaseId}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-zinc-100">
                <span className="text-zinc-500">Auth Domain</span>
                <span className="font-mono text-zinc-700 truncate max-w-[230px]">
                  {FIREBASE_META.authDomain}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <span className="text-zinc-500">Signed-In Providers</span>
                <span className="font-mono font-semibold text-emerald-800">
                  {firebaseUser?.providerData
                    .map((p) => p.providerId)
                    .join(', ') || 'Authenticated'}
                </span>
              </div>
            </div>

            {collectionCounts && (
              <div className="space-y-2">
                <p className="font-bold text-zinc-900">Live Synced Collections</p>
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="p-3 rounded-xl border border-zinc-200 bg-white">
                    <p className="text-[11px] text-zinc-500">Societies</p>
                    <p className="mt-0.5 text-lg font-mono font-bold text-zinc-950 tabular-nums">
                      {collectionCounts.societies}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl border border-zinc-200 bg-white">
                    <p className="text-[11px] text-zinc-500">Customers</p>
                    <p className="mt-0.5 text-lg font-mono font-bold text-zinc-950 tabular-nums">
                      {collectionCounts.customers}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl border border-zinc-200 bg-white">
                    <p className="text-[11px] text-zinc-500">Products</p>
                    <p className="mt-0.5 text-lg font-mono font-bold text-zinc-950 tabular-nums">
                      {collectionCounts.products}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl border border-zinc-200 bg-white">
                    <p className="text-[11px] text-zinc-500">Orders</p>
                    <p className="mt-0.5 text-lg font-mono font-bold text-zinc-950 tabular-nums">
                      {collectionCounts.orders}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
