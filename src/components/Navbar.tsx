import { LogIn, Menu, MoreVertical } from 'lucide-react';
import { useAuth, type AuthPortalMode } from '../context/AuthContext';

export type AppView = 'campaigns' | 'orders' | 'profile' | 'privacy' | 'terms';

export type PublicInfoModalType = 'how-it-works' | 'about';

interface NavbarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  onOpenAuth: (portal: AuthPortalMode, mode?: 'login' | 'signup') => void;
  onOpenInfoModal?: (modal: PublicInfoModalType) => void;
  orderCount: number;
  brandName?: string;
  categoryMenuOpen?: boolean;
  selectedCategory?: string;
  onToggleCategoryMenu?: () => void;
  quickMenuOpen?: boolean;
  onToggleQuickMenu?: () => void;
}

export function Navbar({
  activeView,
  onNavigate,
  onOpenAuth,
  onOpenInfoModal,
  orderCount,
  brandName = 'Happiiz Bulk',
  categoryMenuOpen = false,
  selectedCategory = 'All',
  onToggleCategoryMenu,
  quickMenuOpen = false,
  onToggleQuickMenu,
}: NavbarProps) {
  const { firebaseUser, profile, logout } = useAuth();
  const isLoggedInCustomer = Boolean(firebaseUser);

  const customerNavItems: { id: AppView; label: string }[] = [
    { id: 'campaigns', label: 'Group Deals' },
    {
      id: 'orders',
      label: orderCount > 0 ? `My Orders (${orderCount})` : 'My Orders',
    },
    { id: 'profile', label: 'My Profile' },
  ];

  const scrollToSection = (sectionId: string) => {
    onNavigate('campaigns');
    requestAnimationFrame(() => {
      const el = document.getElementById(sectionId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  };

  return (
    <header className="sticky top-0 z-40 bg-gradient-to-r from-[#043629] via-[#065F46] to-[#044533] text-white border-b border-emerald-400/20 shadow-sm">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-2 sm:gap-6">
        {/* Zone 1: Single-line Brand Wordmark */}
        <div className="flex items-center gap-4 sm:gap-6 min-w-0">
          <button
            type="button"
            onClick={() => {
              onNavigate('campaigns');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="inline-flex items-center gap-2 min-w-0 font-display text-[15px] sm:text-lg font-bold tracking-tight text-white hover:text-amber-200 transition-colors cursor-pointer"
          >
            <img
              src="/logo.png"
              alt={brandName}
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg object-cover ring-1 ring-white/30 shadow-xs shrink-0"
            />
            <span className="truncate">{brandName}</span>
          </button>

          {/* Zone 2: Clean Single-Line Desktop Navigation Links */}
          {isLoggedInCustomer ? (
            <nav
              aria-label="Customer navigation"
              className="hidden md:flex items-center gap-6 text-xs font-semibold text-emerald-100/85"
            >
              {customerNavItems.map((item) => {
                const isActive = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.id)}
                    className={`py-1.5 transition-colors whitespace-nowrap shrink-0 border-b-2 cursor-pointer ${
                      isActive
                        ? 'text-amber-300 border-amber-300'
                        : 'border-transparent hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>
          ) : (
            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center gap-6 text-xs font-semibold text-emerald-100/85"
            >
              <button
                type="button"
                onClick={() => scrollToSection('live-deals')}
                className="py-1.5 border-b-2 border-transparent hover:text-white hover:border-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Group Deals
              </button>
              <button
                type="button"
                onClick={() => onOpenInfoModal?.('about')}
                className="py-1.5 border-b-2 border-transparent hover:text-white hover:border-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                About Us
              </button>
              <button
                type="button"
                onClick={() => onOpenInfoModal?.('how-it-works')}
                className="py-1.5 border-b-2 border-transparent hover:text-white hover:border-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                How It Works
              </button>
            </nav>
          )}
        </div>

        {/* Zone 3: Exact Ditto Actions (3-Line Categories + 3-Dot Quick Panel + Login) */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {!isLoggedInCustomer && onToggleCategoryMenu && (
            <button
              type="button"
              onClick={onToggleCategoryMenu}
              aria-label="Browse Categories"
              aria-expanded={categoryMenuOpen}
              title="Categories"
              className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center border transition-colors cursor-pointer relative ${
                categoryMenuOpen || selectedCategory !== 'All'
                  ? 'bg-amber-400 text-[#043629] border-amber-300 shadow-xs'
                  : 'bg-white/15 text-white border-white/20 hover:bg-white/25'
              }`}
            >
              <Menu className="w-4 h-4" />
              {selectedCategory !== 'All' && !categoryMenuOpen && (
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-white border-2 border-[#043629]" />
              )}
            </button>
          )}

          {!isLoggedInCustomer && onToggleQuickMenu && (
            <button
              type="button"
              onClick={onToggleQuickMenu}
              aria-label="Platform Info & Menu"
              aria-expanded={quickMenuOpen}
              title="Quick Menu"
              className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center border transition-colors cursor-pointer ${
                quickMenuOpen
                  ? 'bg-amber-400 text-[#043629] border-amber-300 shadow-xs'
                  : 'bg-white/15 text-white border-white/20 hover:bg-white/25'
              }`}
            >
              <MoreVertical className="w-4 h-4" />
            </button>
          )}

          {isLoggedInCustomer ? (
            <button
              type="button"
              onClick={logout}
              className="px-3 py-2 min-h-[36px] text-xs font-semibold text-white bg-white/15 hover:bg-white/25 border border-white/20 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title={profile?.email || firebaseUser?.email || undefined}
            >
              Sign Out
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuth('customer', 'login')}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 min-h-[34px] sm:min-h-[36px] text-xs font-bold text-[#043629] bg-amber-300 hover:bg-amber-200 border border-amber-200 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Login</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
