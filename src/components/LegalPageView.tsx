import { ArrowLeft, FileText, Mail, MapPin, Phone, ShieldCheck } from 'lucide-react';
import { resolveSiteSettings } from '../lib/defaultSiteSettings';
import type { AppSetting } from '../types/models';

interface LegalPageViewProps {
  type: 'privacy' | 'terms';
  appSetting: AppSetting | null;
  onBack: () => void;
  onSwitchType: (type: 'privacy' | 'terms') => void;
}

export function LegalPageView({
  type,
  appSetting,
  onBack,
  onSwitchType,
}: LegalPageViewProps) {
  const settings = resolveSiteSettings(appSetting);
  const isPrivacy = type === 'privacy';
  const title = isPrivacy ? 'Privacy Policy' : 'Terms & Conditions';
  const rawBody = isPrivacy
    ? settings.privacyPolicy
    : settings.termsAndConditions;

  const updatedLabel = appSetting?.updatedAt
    ? appSetting.updatedAt.toDate().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      })
    : 'Current Effective Policy';

  const blocks = rawBody
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-8">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-zinc-700 hover:text-emerald-800 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to {settings.brandName}
        </button>

        <div className="inline-flex items-center gap-1 p-1 bg-zinc-200/70 rounded-xl">
          <button
            type="button"
            onClick={() => onSwitchType('privacy')}
            className={`px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              isPrivacy
                ? 'bg-white text-zinc-950 shadow-xs'
                : 'text-zinc-600 hover:text-zinc-950'
            }`}
          >
            Privacy Policy
          </button>
          <button
            type="button"
            onClick={() => onSwitchType('terms')}
            className={`px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              !isPrivacy
                ? 'bg-white text-zinc-950 shadow-xs'
                : 'text-zinc-600 hover:text-zinc-950'
            }`}
          >
            Terms &amp; Conditions
          </button>
        </div>
      </div>

      <article className="bg-white border border-zinc-200 rounded-2xl overflow-hidden">
        <div className="px-6 sm:px-10 py-8 border-b border-zinc-200 bg-gradient-to-b from-emerald-50/45 to-white">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-800">
            {isPrivacy ? (
              <ShieldCheck className="w-4 h-4 shrink-0" />
            ) : (
              <FileText className="w-4 h-4 shrink-0" />
            )}
            <span>{settings.brandName} · Legal Information</span>
          </div>
          <h1 className="mt-2 text-2xl sm:text-4xl font-bold tracking-tight text-zinc-950">
            {title}
          </h1>
          <p className="mt-2 text-xs text-zinc-500">
            Last updated: {updatedLabel}
          </p>
        </div>

        <div className="px-6 sm:px-10 py-8 space-y-6">
          {blocks.map((block, index) => {
            const lines = block
              .split('\n')
              .map((l) => l.trim())
              .filter(Boolean);
            const firstLine = lines[0] || '';
            const restLines = lines.slice(1);
            const looksLikeHeading =
              /^\d+\.\s+/.test(firstLine) ||
              (firstLine.length <= 70 && restLines.length > 0 && !firstLine.endsWith('.'));

            if (looksLikeHeading) {
              return (
                <section key={index} className="space-y-2.5">
                  <h2 className="text-base sm:text-lg font-bold text-zinc-950">
                    {firstLine}
                  </h2>
                  <div className="space-y-1.5 text-sm text-zinc-700 leading-relaxed">
                    {restLines.map((line, i) =>
                      line.startsWith('- ') || line.startsWith('• ') ? (
                        <p key={i} className="pl-4 relative">
                          <span
                            aria-hidden="true"
                            className="absolute left-0 text-emerald-700 font-bold"
                          >
                            •
                          </span>
                          {line.replace(/^[-•]\s+/, '')}
                        </p>
                      ) : (
                        <p key={i}>{line}</p>
                      )
                    )}
                  </div>
                </section>
              );
            }

            return (
              <div
                key={index}
                className="space-y-1.5 text-sm text-zinc-700 leading-relaxed"
              >
                {lines.map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </div>
            );
          })}
        </div>

        {/* Contact Footer inside Legal Document */}
        <div className="px-6 sm:px-10 py-6 border-t border-zinc-200 bg-zinc-50">
          <p className="text-xs font-bold text-zinc-900">
            Questions or Support Contact — {settings.brandName}
          </p>
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-zinc-600">
            <div className="flex items-start gap-2">
              <Phone className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-zinc-900">Support Phone</p>
                <p>{settings.supportPhone}</p>
                {settings.whatsappNumber &&
                  settings.whatsappNumber !== settings.supportPhone && (
                    <p className="text-zinc-500">Alt: {settings.whatsappNumber}</p>
                  )}
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Mail className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-zinc-900">Support Email</p>
                <p className="break-all">{settings.supportEmail}</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <MapPin className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-zinc-900">Office Address</p>
                <p>{settings.officeAddress}</p>
              </div>
            </div>
          </div>
        </div>
      </article>
    </div>
  );
}
