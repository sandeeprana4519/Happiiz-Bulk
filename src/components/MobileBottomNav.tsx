import { Info, LogIn, ShoppingBag, Store, User } from 'lucide-react';
import { useAuth, type AuthPortalMode } from '../context/AuthContext';
import type { AppView } from './Navbar';

interface MobileBottomNavProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  onOpenAuth: (portal: AuthPortalMode, mode?: 'login' | 'signup') => void;
  onOpenHowItWorks?: () => void;
  orderCount: number;
}

export function MobileBottomNav({
  activeView,
  onNavigate,
  onOpenAuth,
  onOpenHowItWorks,
  orderCount,
}: MobileBottomNavProps) {
  const { firebaseUser } = useAuth();

  const scrollToPublicSection = (sectionId: string) => {
    onNavigate('campaigns');
    requestAnimationFrame(() => {
      const el = document.getElementById(sectionId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  };

  if (!firebaseUser) {
    return (
      <nav
        aria-label="Public mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-gradient-to-r from-[#043629] via-[#065F46] to-[#044533] border-t border-emerald-400/20 pb-safe shadow-[0_-8px_24px_-12px_rgba(4,54,41,0.38)]"
      >
        <div className="grid grid-cols-3 h-[62px] px-1.5">
          <button
            type="button"
            onClick={() => scrollToPublicSection('live-deals')}
            className={`relative flex flex-col items-center justify-center min-h-[44px] my-1 rounded-xl transition-colors cursor-pointer ${
              activeView === 'campaigns'
                ? 'bg-white/12 text-amber-300'
                : 'text-emerald-100/80 hover:text-white hover:bg-white/5'
            }`}
          >
            {activeView === 'campaigns' && (
              <span
                aria-hidden="true"
                className="absolute -top-1 inset-x-7 h-[3px] bg-amber-300 rounded-b-full"
              />
            )}
            <Store
              className="w-5 h-5"
              strokeWidth={activeView === 'campaigns' ? 2.4 : 1.9}
            />
            <span
              className={`text-[11px] tracking-tight mt-0.5 whitespace-nowrap ${
                activeView === 'campaigns'
                  ? 'font-bold text-amber-200'
                  : 'font-medium text-emerald-50/90'
              }`}
            >
              Group Deals
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenHowItWorks?.()}
            className="relative flex flex-col items-center justify-center min-h-[44px] my-1 rounded-xl text-emerald-100/80 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
          >
            <Info className="w-5 h-5" strokeWidth={1.9} />
            <span className="text-[11px] tracking-tight mt-0.5 whitespace-nowrap font-medium text-emerald-50/90">
              How It Works
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenAuth('customer', 'login')}
            className="relative flex flex-col items-center justify-center min-h-[44px] my-1 rounded-xl text-amber-200 hover:text-amber-100 hover:bg-white/10 transition-colors cursor-pointer"
          >
            <LogIn className="w-5 h-5" strokeWidth={2.2} />
            <span className="text-[11px] tracking-tight mt-0.5 whitespace-nowrap font-bold text-amber-200">
              Login / Join
            </span>
          </button>
        </div>
      </nav>
    );
  }

  const tabs: {
    id: AppView;
    label: string;
    icon: typeof Store;
    badge?: number;
  }[] = [
    { id: 'campaigns', label: 'Group Deals', icon: Store },
    {
      id: 'orders',
      label: 'My Orders',
      icon: ShoppingBag,
      badge: orderCount > 0 ? orderCount : undefined,
    },
    { id: 'profile', label: 'My Profile', icon: User },
  ];

  return (
    <nav
      aria-label="Customer mobile navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-gradient-to-r from-[#043629] via-[#065F46] to-[#044533] border-t border-emerald-400/20 pb-safe shadow-[0_-8px_24px_-12px_rgba(4,54,41,0.38)]"
    >
      <div className="grid grid-cols-3 h-[62px] px-1.5">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeView === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onNavigate(tab.id)}
              className={`relative flex flex-col items-center justify-center min-h-[44px] my-1 rounded-xl transition-colors cursor-pointer ${
                isActive
                  ? 'bg-white/12 text-amber-300'
                  : 'text-emerald-100/80 hover:text-white hover:bg-white/5'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute -top-1 inset-x-7 h-[3px] bg-amber-300 rounded-b-full"
                />
              )}
              <div className="relative">
                <Icon
                  className="w-5 h-5"
                  strokeWidth={isActive ? 2.4 : 1.9}
                />
                {tab.badge !== undefined && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-400 text-[#043629] text-[10px] font-extrabold flex items-center justify-center tabular-nums shadow-xs">
                    {tab.badge}
                  </span>
                )}
              </div>
              <span
                className={`text-[11px] tracking-tight mt-0.5 whitespace-nowrap ${
                  isActive ? 'font-bold text-amber-200' : 'font-medium text-emerald-50/90'
                }`}
              >
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
