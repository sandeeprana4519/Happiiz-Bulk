import { useState } from 'react';
import { Download, MoreVertical, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'hero' | 'compact' | 'banner';
  compactClassName?: string;
}

export function PWAInstallButton({
  variant = 'hero',
  compactClassName,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Automatically suppress once running in standalone installed mode
  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      {variant === 'banner' ? (
        <div className="p-4 sm:p-5 rounded-2xl bg-emerald-950 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-emerald-800/80 flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5 text-emerald-200" />
            </div>
            <div>
              <p className="text-sm font-semibold text-white">
                Install Happiiz Bulk App on your Phone
              </p>
              <p className="text-xs text-emerald-100/80 mt-0.5 leading-relaxed">
                Launch straight from your home screen with offline catalog caching and full-screen app navigation.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClick}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-emerald-950 bg-white hover:bg-emerald-50 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]"
          >
            <Download className="w-4 h-4" />
            {isInstallable ? 'Install App' : 'How to Install'}
          </button>
        </div>
      ) : variant === 'compact' ? (
        <button
          type="button"
          onClick={handleClick}
          className={
            compactClassName ||
            'inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer'
          }
        >
          <Download className="w-3.5 h-3.5" />
          Install App
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] text-sm font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl transition-colors whitespace-nowrap cursor-pointer active:scale-[0.98]"
        >
          <Download className="w-4 h-4" />
          {isInstallable ? 'Download App' : 'Install Mobile App'}
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div className="bg-white rounded-t-3xl sm:rounded-2xl max-w-md w-full p-6 sm:p-7 shadow-2xl border border-zinc-200">
            <div className="w-10 h-1.5 bg-zinc-200 rounded-full mx-auto mb-4 sm:hidden" />
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="Happiiz Bulk App Icon"
                  className="w-12 h-12 rounded-xl shadow-xs"
                />
                <div>
                  <h3
                    id="pwa-guide-title"
                    className="text-lg font-bold text-zinc-950"
                  >
                    Install Happiiz Bulk
                  </h3>
                  <p className="text-xs text-zinc-500">
                    Use like a native mobile application
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install guide"
                className="w-10 h-10 rounded-xl flex items-center justify-center text-zinc-500 hover:bg-zinc-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-5 space-y-3 text-sm text-zinc-700">
                <li className="flex items-start gap-3">
                  <span className="font-mono text-xs font-bold text-emerald-800 bg-emerald-50 w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    Tap the{' '}
                    <span className="inline-flex items-center gap-1 font-semibold text-zinc-900">
                      <Share className="w-3.5 h-3.5" /> Share
                    </span>{' '}
                    button in Safari&rsquo;s toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="font-mono text-xs font-bold text-emerald-800 bg-emerald-50 w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Scroll down and tap{' '}
                    <strong className="text-zinc-900">Add to Home Screen</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="font-mono text-xs font-bold text-emerald-800 bg-emerald-50 w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>
                    Tap <strong className="text-zinc-900">Add</strong> to launch
                    Happiiz Bulk full-screen from your home screen.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="mt-5 space-y-3 text-sm text-zinc-700">
                <li className="flex items-start gap-3">
                  <span className="font-mono text-xs font-bold text-emerald-800 bg-emerald-50 w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    Open this website in{' '}
                    <strong className="text-zinc-900">Google Chrome</strong> on your phone or computer.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="font-mono text-xs font-bold text-emerald-800 bg-emerald-50 w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Tap the{' '}
                    <span className="inline-flex items-center gap-0.5 font-semibold text-zinc-900">
                      <MoreVertical className="w-3.5 h-3.5" /> three dots (⋮)
                    </span>{' '}
                    menu at the top-right corner of Chrome.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="font-mono text-xs font-bold text-emerald-800 bg-emerald-50 w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>
                    Tap{' '}
                    <strong className="text-zinc-900">
                      Install app
                    </strong>{' '}
                    or{' '}
                    <strong className="text-zinc-900">
                      Add to Home screen
                    </strong>{' '}
                    and confirm <strong className="text-zinc-900">Install</strong>.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full py-3 min-h-[44px] text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl transition-colors cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
