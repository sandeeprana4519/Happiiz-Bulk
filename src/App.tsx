import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  LogOut,
  MapPin,
  Menu,
  MoreVertical,
  ShieldCheck,
  ShoppingBag,
  Truck,
  User as UserIcon,
  X,
} from 'lucide-react';
import { AuthModal } from './components/AuthModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GroupOrderDrawer } from './components/GroupOrderDrawer';
import { LegalPageView } from './components/LegalPageView';
import { MobileBottomNav } from './components/MobileBottomNav';
import {
  Navbar,
  type AppView,
  type PublicInfoModalType,
} from './components/Navbar';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OperationsView } from './components/OperationsView';
import { OrdersView } from './components/OrdersView';
import { ProfileView } from './components/ProfileView';
import { ProtectedRoute } from './components/ProtectedRoute';
import { StorefrontView } from './components/StorefrontView';
import { AuthProvider, useAuth, type AuthPortalMode } from './context/AuthContext';
import { resolveSiteSettings } from './lib/defaultSiteSettings';
import {
  db,
  handleFirestoreError,
  OperationType,
  SUPER_ADMIN_UID,
} from './lib/firebase';
import { resolveDeliveryCharge } from './services/bulkService';
import {
  INITIAL_PRODUCTS,
  INITIAL_SOCIETIES,
  seedInitialFirestoreData,
} from './lib/seedData';
import {
  PRODUCT_CATEGORIES,
  type AppSetting,
  type Category,
  type CustomerOrder,
  type DeliveryRecord,
  type GroupOrder,
  type Product,
  type Society,
  type TransactionRecord,
  type UserProfile,
  type WorkOrder,
} from './types/models';

const FALLBACK_SOCIETIES: Society[] = INITIAL_SOCIETIES.map((s) => ({
  ...s,
  active: true,
  createdAt: null,
  updatedAt: null,
}));

const FALLBACK_PRODUCTS: Product[] = INITIAL_PRODUCTS.map((p) => ({
  ...p,
  active: true,
  createdAt: null,
  updatedAt: null,
}));

const FALLBACK_CAMPAIGNS: GroupOrder[] = INITIAL_SOCIETIES.flatMap((soc) =>
  INITIAL_PRODUCTS.map((prod, idx) => {
    const presets = [65, 48, 37, 54, 29, 31];
    const currentOrders = presets[idx] ?? 30;
    const remainingOrders = Math.max(0, prod.minGroupTarget - currentOrders);
    return {
      groupOrderId: `grp_${soc.societyId.replace('soc_', '')}_${prod.productId.replace('prod_', '')}`,
      societyId: soc.societyId,
      societyName: soc.name,
      productId: prod.productId,
      productName: prod.name,
      productImage: prod.imageUrl,
      shortDescription: prod.shortDescription,
      dietaryType: prod.dietaryType,
      category: prod.category,
      unit: prod.unit,
      mrp: prod.mrp,
      bulkPrice: prod.bulkPrice,
      targetOrders: prod.minGroupTarget,
      currentOrders,
      remainingOrders,
      maxOrderQty: prod.maxOrderQty,
      maxCapacity: prod.minGroupTarget + 25,
      status: remainingOrders === 0 ? 'TARGET_REACHED' : 'ACTIVE',
      deliveryDateLabel: soc.deliverySchedule.split(',')[0] + ' · Gate Drop',
      lastOrderId: '',
      workOrderId: '',
      createdAt: null,
      updatedAt: null,
    };
  })
);

function HappiizBulkShell() {
  const {
    firebaseUser,
    profile,
    adminProfile,
    isAdmin,
    authReady,
    seedingCatalog,
    needsEmailVerification,
    authError,
    clearAuthError,
    refreshFirebaseStatus,
    logout,
  } = useAuth();

  const isActiveAdminSession = Boolean(
    authReady && firebaseUser && isAdmin && !needsEmailVerification
  );
  const isActiveCustomerSession = Boolean(
    authReady && firebaseUser && !isAdmin && !needsEmailVerification
  );

  const [activeView, setActiveView] = useState<AppView>('campaigns');
  const [societies, setSocieties] = useState<Society[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [campaigns, setCampaigns] = useState<GroupOrder[]>([]);
  const [appSetting, setAppSetting] = useState<AppSetting | null>(null);
  const [customerOrders, setCustomerOrders] = useState<CustomerOrder[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([]);

  // Strictly Admin-only collections (ONLY attached during Admin session)
  const [adminSocieties, setAdminSocieties] = useState<Society[]>([]);
  const [adminCustomers, setAdminCustomers] = useState<UserProfile[]>([]);
  const [adminProducts, setAdminProducts] = useState<Product[]>([]);
  const [adminCategories, setAdminCategories] = useState<Category[]>([]);
  const [adminCampaigns, setAdminCampaigns] = useState<GroupOrder[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [adminAllOrders, setAdminAllOrders] = useState<CustomerOrder[]>([]);
  const [adminAllTransactions, setAdminAllTransactions] = useState<TransactionRecord[]>([]);
  const [adminListenerError, setAdminListenerError] = useState<string | null>(null);

  const [catalogLoading, setCatalogLoading] = useState(true);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [manualSeeding, setManualSeeding] = useState(false);

  const [activeCampaignId, setActiveCampaignId] = useState<string | null>(null);
  const [memberDashboardOpen, setMemberDashboardOpen] = useState(false);
  const [publicQuickMenuOpen, setPublicQuickMenuOpen] = useState(false);
  const [publicInfoModal, setPublicInfoModal] =
    useState<PublicInfoModalType | null>(null);
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [authModalState, setAuthModalState] = useState<{
    open: boolean;
    portal: AuthPortalMode;
    mode: 'login' | 'signup';
  }>({ open: false, portal: 'customer', mode: 'login' });
  const [toast, setToast] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToast({ text, type });
  };

  const openAuthModal = (
    portal: AuthPortalMode = 'customer',
    mode: 'login' | 'signup' = 'login'
  ) => {
    setAuthModalState({ open: true, portal, mode });
  };

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  // Ensure logged-out visitors only access Public Home, Privacy Policy, or Terms pages
  useEffect(() => {
    if (
      authReady &&
      !firebaseUser &&
      !['campaigns', 'privacy', 'terms'].includes(activeView)
    ) {
      setActiveView('campaigns');
    }
  }, [authReady, firebaseUser, activeView]);

  // Hide browser scrollbar rail in logged-in Customer view (keeps touch/wheel scrolling smooth)
  useEffect(() => {
    const root = document.documentElement;
    if (isActiveCustomerSession) {
      root.classList.add('customer-no-scrollbar');
    } else {
      root.classList.remove('customer-no-scrollbar');
    }
    return () => {
      root.classList.remove('customer-no-scrollbar');
    };
  }, [isActiveCustomerSession]);

  // 0. Always-on live Platform Settings listener (used by both Admin Settings & Public/Customer Shell)
  useEffect(() => {
    if (!authReady) return;
    const unsubSettings = onSnapshot(
      doc(db, 'appSettings', 'platform'),
      (snap) => {
        if (snap.exists()) {
          setAppSetting(snap.data() as AppSetting);
        }
      },
      (err) => {
        console.warn('Settings listener notice:', err);
      }
    );
    return () => unsubSettings();
  }, [authReady]);

  const customerSocietyId = isActiveCustomerSession
    ? (profile?.societyId || '').trim()
    : '';
  const waitingForCustomerProfile = isActiveCustomerSession && profile === null;

  // 1. Public / Customer Catalog listeners (ONLY run when NOT in an Admin session)
  useEffect(() => {
    if (!authReady || isActiveAdminSession || waitingForCustomerProfile) {
      setSocieties([]);
      setProducts([]);
      setCategories([]);
      setCampaigns([]);
      setCatalogLoading(waitingForCustomerProfile);
      return;
    }

    setCatalogLoading(true);
    let societiesLoaded = false;
    let productsLoaded = false;
    let activeCampaignsLoaded = false;
    let reachedCampaignsLoaded = false;
    let fulfilledCampaignsLoaded = false;
    const campaignBuckets: Record<'ACTIVE' | 'TARGET_REACHED' | 'FULFILLED', GroupOrder[]> = {
      ACTIVE: [],
      TARGET_REACHED: [],
      FULFILLED: [],
    };
    const checkDone = () => {
      if (
        societiesLoaded &&
        productsLoaded &&
        activeCampaignsLoaded &&
        reachedCampaignsLoaded &&
        fulfilledCampaignsLoaded
      ) {
        setCatalogLoading(false);
      }
    };
    const syncMergedCampaigns = () => {
      const merged = [
        ...campaignBuckets.ACTIVE,
        ...campaignBuckets.TARGET_REACHED,
        ...campaignBuckets.FULFILLED,
      ];
      const byId = new Map<string, GroupOrder>();
      for (const item of merged) {
        byId.set(item.groupOrderId, item);
      }
      const list = Array.from(byId.values()).sort((a, b) => {
        if (a.status === 'ACTIVE' && b.status !== 'ACTIVE') return -1;
        if (a.status !== 'ACTIVE' && b.status === 'ACTIVE') return 1;
        return a.remainingOrders - b.remainingOrders;
      });
      setCampaigns(list);
    };

    const unsubSocieties = onSnapshot(
      query(collection(db, 'societies'), where('active', '==', true)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Society)
          .sort((a, b) => a.name.localeCompare(b.name));
        setSocieties(list);
        societiesLoaded = true;
        checkDone();
      },
      (err) => {
        societiesLoaded = true;
        checkDone();
        handleFirestoreError(err, OperationType.LIST, 'societies');
      }
    );

    const unsubCategories = onSnapshot(
      query(collection(db, 'categories'), where('active', '==', true)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Category)
          .sort((a, b) => a.name.localeCompare(b.name));
        setCategories(list);
      },
      (err) => {
        console.warn('Categories listener notice:', err);
      }
    );

    // Authenticated customer without an assigned societyId cannot query society-isolated collections
    if (isActiveCustomerSession && !customerSocietyId) {
      setProducts([]);
      setCampaigns([]);
      productsLoaded = true;
      activeCampaignsLoaded = true;
      reachedCampaignsLoaded = true;
      fulfilledCampaignsLoaded = true;
      checkDone();
      return () => {
        unsubSocieties();
        unsubCategories();
      };
    }

    // Security-rule-compatible queries:
    // - Authenticated customers strictly filter by their assigned societyId from /users/{uid}
    // - Logged-out visitors browse active public catalog
    const productsQuery = isActiveCustomerSession
      ? query(
          collection(db, 'products'),
          where('active', '==', true),
          where('societyId', '==', customerSocietyId)
        )
      : query(collection(db, 'products'), where('active', '==', true));

    const activeCampaignsQuery = isActiveCustomerSession
      ? query(
          collection(db, 'groupOrders'),
          where('societyId', '==', customerSocietyId),
          where('status', '==', 'ACTIVE')
        )
      : query(collection(db, 'groupOrders'), where('status', '==', 'ACTIVE'));

    const reachedCampaignsQuery = isActiveCustomerSession
      ? query(
          collection(db, 'groupOrders'),
          where('societyId', '==', customerSocietyId),
          where('status', '==', 'TARGET_REACHED')
        )
      : query(collection(db, 'groupOrders'), where('status', '==', 'TARGET_REACHED'));

    const fulfilledCampaignsQuery = isActiveCustomerSession
      ? query(
          collection(db, 'groupOrders'),
          where('societyId', '==', customerSocietyId),
          where('status', '==', 'FULFILLED')
        )
      : query(collection(db, 'groupOrders'), where('status', '==', 'FULFILLED'));

    const unsubProducts = onSnapshot(
      productsQuery,
      (snap) => {
        setProducts(snap.docs.map((d) => d.data() as Product));
        productsLoaded = true;
        checkDone();
      },
      (err) => {
        productsLoaded = true;
        checkDone();
        handleFirestoreError(err, OperationType.LIST, 'products');
      }
    );

    const unsubActiveCampaigns = onSnapshot(
      activeCampaignsQuery,
      (snap) => {
        campaignBuckets.ACTIVE = snap.docs.map((d) => d.data() as GroupOrder);
        syncMergedCampaigns();
        activeCampaignsLoaded = true;
        checkDone();
      },
      (err) => {
        activeCampaignsLoaded = true;
        checkDone();
        handleFirestoreError(err, OperationType.LIST, 'groupOrders');
      }
    );

    const unsubReachedCampaigns = onSnapshot(
      reachedCampaignsQuery,
      (snap) => {
        campaignBuckets.TARGET_REACHED = snap.docs.map((d) => d.data() as GroupOrder);
        syncMergedCampaigns();
        reachedCampaignsLoaded = true;
        checkDone();
      },
      (err) => {
        reachedCampaignsLoaded = true;
        checkDone();
        handleFirestoreError(err, OperationType.LIST, 'groupOrders');
      }
    );

    const unsubFulfilledCampaigns = onSnapshot(
      fulfilledCampaignsQuery,
      (snap) => {
        campaignBuckets.FULFILLED = snap.docs.map((d) => d.data() as GroupOrder);
        syncMergedCampaigns();
        fulfilledCampaignsLoaded = true;
        checkDone();
      },
      (err) => {
        fulfilledCampaignsLoaded = true;
        checkDone();
        handleFirestoreError(err, OperationType.LIST, 'groupOrders');
      }
    );

    return () => {
      unsubSocieties();
      unsubProducts();
      unsubActiveCampaigns();
      unsubReachedCampaigns();
      unsubFulfilledCampaigns();
      unsubCategories();
    };
  }, [
    authReady,
    isActiveAdminSession,
    isActiveCustomerSession,
    customerSocietyId,
    waitingForCustomerProfile,
  ]);

  // 2. Strictly Customer-Only personal orders/transactions/deliveries listeners
  useEffect(() => {
    if (!isActiveCustomerSession || !firebaseUser) {
      setCustomerOrders([]);
      setTransactions([]);
      setDeliveries([]);
      setOrdersLoading(false);
      return;
    }

    setOrdersLoading(true);
    const uid = firebaseUser.uid;

    const unsubOrders = onSnapshot(
      query(collection(db, 'customerOrders'), where('userId', '==', uid)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as CustomerOrder)
          .sort((a, b) => {
            const ta = a.createdAt ? a.createdAt.toMillis() : Date.now();
            const tb = b.createdAt ? b.createdAt.toMillis() : Date.now();
            return tb - ta;
          });
        setCustomerOrders(list);
        setOrdersLoading(false);
      },
      (err) => {
        setOrdersLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'customerOrders');
      }
    );

    const unsubTxns = onSnapshot(
      query(collection(db, 'transactions'), where('userId', '==', uid)),
      (snap) => {
        setTransactions(snap.docs.map((d) => d.data() as TransactionRecord));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'transactions')
    );

    const unsubDeliveries = onSnapshot(
      query(collection(db, 'deliveryRecords'), where('userId', '==', uid)),
      (snap) => {
        setDeliveries(snap.docs.map((d) => d.data() as DeliveryRecord));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'deliveryRecords')
    );

    return () => {
      unsubOrders();
      unsubTxns();
      unsubDeliveries();
    };
  }, [isActiveCustomerSession, firebaseUser]);

  // 3. Strictly Admin-Only operations listeners (NEVER run for Customers or Guests)
  useEffect(() => {
    if (!isActiveAdminSession || !firebaseUser) {
      setAdminSocieties([]);
      setAdminCustomers([]);
      setAdminProducts([]);
      setAdminCategories([]);
      setAdminCampaigns([]);
      setWorkOrders([]);
      setAdminAllOrders([]);
      setAdminAllTransactions([]);
      setAdminListenerError(null);
      return;
    }

    setAdminListenerError(null);

    const onAdminErr = (path: string) => (err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`Admin listener error (${path}):`, msg);
      setAdminListenerError(
        `Unable to load live "${path}" collection (${msg}). Verify you are signed in with the authorized Super Admin account and Firestore rules are deployed.`
      );
    };

    const unsubAdminSocieties = onSnapshot(
      collection(db, 'societies'),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Society)
          .sort((a, b) => a.name.localeCompare(b.name));
        setAdminSocieties(list);
      },
      onAdminErr('societies')
    );

    const unsubAdminCustomers = onSnapshot(
      collection(db, 'users'),
      (snap) => {
        // Strictly exclude the Super Admin UID from customer directory
        const list = snap.docs
          .map((d) => d.data() as UserProfile)
          .filter(
            (u) =>
              u.uid !== firebaseUser.uid &&
              u.uid !== SUPER_ADMIN_UID
          )
          .sort((a, b) => {
            const ta = a.createdAt ? a.createdAt.toMillis() : 0;
            const tb = b.createdAt ? b.createdAt.toMillis() : 0;
            return tb - ta;
          });
        setAdminCustomers(list);
      },
      onAdminErr('users')
    );

    const unsubAdminProducts = onSnapshot(
      collection(db, 'products'),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Product)
          .sort((a, b) => a.name.localeCompare(b.name));
        setAdminProducts(list);
      },
      onAdminErr('products')
    );

    const unsubAdminCampaigns = onSnapshot(
      collection(db, 'groupOrders'),
      (snap) => {
        setAdminCampaigns(snap.docs.map((d) => d.data() as GroupOrder));
      },
      onAdminErr('groupOrders')
    );

    const unsubWorkOrders = onSnapshot(
      collection(db, 'workOrders'),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as WorkOrder)
          .sort((a, b) => {
            const ta = a.createdAt ? a.createdAt.toMillis() : Date.now();
            const tb = b.createdAt ? b.createdAt.toMillis() : Date.now();
            return tb - ta;
          });
        setWorkOrders(list);
      },
      onAdminErr('workOrders')
    );

    const unsubAllOrders = onSnapshot(
      collection(db, 'customerOrders'),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as CustomerOrder)
          .sort((a, b) => {
            const ta = a.createdAt ? a.createdAt.toMillis() : Date.now();
            const tb = b.createdAt ? b.createdAt.toMillis() : Date.now();
            return tb - ta;
          });
        setAdminAllOrders(list);
      },
      onAdminErr('customerOrders')
    );

    const unsubAdminCategories = onSnapshot(
      collection(db, 'categories'),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Category)
          .sort((a, b) => a.name.localeCompare(b.name));
        setAdminCategories(list);
      },
      onAdminErr('categories')
    );

    const unsubAllTransactions = onSnapshot(
      collection(db, 'transactions'),
      (snap) => {
        setAdminAllTransactions(
          snap.docs.map((d) => d.data() as TransactionRecord)
        );
      },
      onAdminErr('transactions')
    );

    return () => {
      unsubAdminSocieties();
      unsubAdminCustomers();
      unsubAdminProducts();
      unsubAdminCategories();
      unsubAdminCampaigns();
      unsubWorkOrders();
      unsubAllOrders();
      unsubAllTransactions();
    };
  }, [isActiveAdminSession, firebaseUser]);

  // Show rich preview catalog only before initial Firestore seed is executed
  const isPreviewCatalog = !catalogLoading && societies.length === 0;
  const displaySocieties = isPreviewCatalog ? FALLBACK_SOCIETIES : societies;
  const displayProducts = isPreviewCatalog ? FALLBACK_PRODUCTS : products;
  const displayCampaigns = useMemo(() => {
    if (isPreviewCatalog) return FALLBACK_CAMPAIGNS;
    const activeSocietyMap = new Map(societies.map((s) => [s.societyId, s]));
    const activeProductMap = new Map(products.map((p) => [p.productId, p]));
    return campaigns
      .filter((c) => {
        if (!activeSocietyMap.has(c.societyId)) return false;
        const prod = activeProductMap.get(c.productId);
        if (!prod) return false;
        // Enforce strict society ownership when a product is assigned to a specific society
        if (prod.societyId && prod.societyId !== c.societyId) return false;
        return true;
      })
      .map((c) => {
        const soc = activeSocietyMap.get(c.societyId);
        const prod = activeProductMap.get(c.productId);
        return {
          ...c,
          deliveryCharge: resolveDeliveryCharge(
            prod?.deliveryCharge,
            soc?.deliveryCharge
          ),
        };
      });
  }, [isPreviewCatalog, societies, products, campaigns]);

  const effectiveSocietyId = useMemo(() => {
    if (isActiveCustomerSession) {
      return profile?.societyId || '';
    }
    return displaySocieties[0]?.societyId || '';
  }, [isActiveCustomerSession, profile?.societyId, displaySocieties]);

  const selectedSociety = useMemo(
    () => displaySocieties.find((s) => s.societyId === effectiveSocietyId) || null,
    [displaySocieties, effectiveSocietyId]
  );

  const activeCampaign = useMemo(
    () =>
      displayCampaigns.find((c) => c.groupOrderId === activeCampaignId) || null,
    [displayCampaigns, activeCampaignId]
  );

  const activeProduct = useMemo(() => {
    if (!activeCampaign) return null;
    return (
      displayProducts.find((p) => p.productId === activeCampaign.productId) ||
      null
    );
  }, [activeCampaign, displayProducts]);

  const handleManualSeed = async () => {
    setManualSeeding(true);
    try {
      await seedInitialFirestoreData();
      await refreshFirebaseStatus();
      showToast('Live Firestore catalog initialized with starter societies & staples.');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to seed catalog.',
        'error'
      );
    } finally {
      setManualSeeding(false);
    }
  };

  const siteSettings = useMemo(
    () => resolveSiteSettings(appSetting),
    [appSetting]
  );

  const navigateToView = (view: AppView) => {
    setActiveView(view);
    setMemberDashboardOpen(false);
    setPublicQuickMenuOpen(false);
    setPublicInfoModal(null);
    setCategoryMenuOpen(false);
    if (view === 'privacy' || view === 'terms') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const openPublicInfoModal = (modal: PublicInfoModalType) => {
    setPublicQuickMenuOpen(false);
    setCategoryMenuOpen(false);
    setPublicInfoModal(modal);
  };

  const customerCategoryTabs = useMemo(() => {
    const seen = new Set<string>(['all']);
    const list: string[] = ['All'];
    const pushUnique = (name: string) => {
      const clean = name.trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        list.push(clean);
      }
    };
    for (const c of PRODUCT_CATEGORIES) pushUnique(c);
    for (const cat of categories) {
      if (cat.active) pushUnique(cat.name);
    }
    const relevantCampaigns = isActiveCustomerSession
      ? profile?.societyId
        ? displayCampaigns.filter((c) => c.societyId === profile.societyId)
        : []
      : displayCampaigns;
    for (const camp of relevantCampaigns) pushUnique(camp.category);
    return list;
  }, [categories, displayCampaigns, isActiveCustomerSession, profile?.societyId]);

  // =========================================================================
  // STRICT PORTAL 1: DEDICATED ISOLATED ADMIN SHELL (ZERO CUSTOMER UI/DATA)
  // =========================================================================
  if (isActiveAdminSession) {
    return (
      <div className="min-h-screen flex flex-col bg-[#F7F8F5] text-stone-900 pb-16 lg:pb-0">
        {/* Isolated Admin-Only Header — Matching Deep Emerald-Gold Theme */}
        <header className="sticky top-0 z-40 bg-gradient-to-r from-[#043629] via-[#065F46] to-[#044533] text-white border-b border-emerald-400/20 shadow-sm">
          <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <img
                src="/logo.png"
                alt={siteSettings.brandName}
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg object-cover ring-1 ring-white/30 shadow-xs shrink-0"
              />
              <span className="font-display text-[15px] sm:text-lg font-bold tracking-tight truncate text-white">
                {siteSettings.brandName}
              </span>
              <span className="text-emerald-300/60" aria-hidden="true">
                |
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-300 truncate">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                Admin Portal
              </span>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <div className="hidden sm:block text-right">
                <p className="text-xs font-semibold text-white leading-tight">
                  {adminProfile?.displayName || firebaseUser?.displayName || 'Operations Admin'}
                </p>
                <p className="text-[11px] text-emerald-100/80 leading-tight">
                  {adminProfile?.email || firebaseUser?.email}
                </p>
              </div>
              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-bold text-[#043629] bg-amber-300 hover:bg-amber-200 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1">
          <OperationsView
            adminProfile={adminProfile}
            appSetting={appSetting}
            societies={adminSocieties}
            customers={adminCustomers}
            products={adminProducts}
            categories={adminCategories}
            campaigns={adminCampaigns}
            workOrders={workOrders}
            allOrders={adminAllOrders}
            allTransactions={adminAllTransactions}
            adminListenerError={adminListenerError}
            seeding={seedingCatalog || manualSeeding}
            onSeedCatalog={handleManualSeed}
            onNotify={(msg, type) => showToast(msg, type)}
          />
        </main>

        <OfflineIndicator />

        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-5 right-4 z-50 max-w-md bg-zinc-950 text-white px-4 py-3.5 rounded-2xl shadow-xl flex items-start gap-3 text-sm"
          >
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            )}
            <span className="leading-snug">{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              className="text-zinc-400 hover:text-white shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // STRICT PORTAL 2: DEDICATED CUSTOMER / PUBLIC SHELL (ZERO ADMIN DATA)
  // =========================================================================
  const activeOrderCount = customerOrders.filter(
    (o) => o.orderStatus !== 'CANCELLED'
  ).length;
  const totalCustomerSavings = customerOrders
    .filter((o) => o.orderStatus !== 'CANCELLED')
    .reduce((sum, o) => sum + o.savingsAmount, 0);

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8F5] text-stone-900 pb-16 md:pb-0">
      {/* Public Website Header when logged out; Clean Customer Panel bar when logged in — Exact matching Emerald-Gold theme */}
      {!isActiveCustomerSession ? (
        <Navbar
          activeView={activeView}
          onNavigate={navigateToView}
          onOpenAuth={openAuthModal}
          onOpenInfoModal={openPublicInfoModal}
          orderCount={activeOrderCount}
          brandName={siteSettings.brandName}
          categoryMenuOpen={categoryMenuOpen}
          selectedCategory={selectedCategory}
          onToggleCategoryMenu={() => {
            setPublicQuickMenuOpen(false);
            setPublicInfoModal(null);
            setCategoryMenuOpen((prev) => !prev);
          }}
          quickMenuOpen={publicQuickMenuOpen}
          onToggleQuickMenu={() => {
            setCategoryMenuOpen(false);
            setPublicInfoModal(null);
            setPublicQuickMenuOpen((prev) => !prev);
          }}
        />
      ) : (
        <div className="sticky top-0 z-40 bg-gradient-to-r from-[#043629] via-[#065F46] to-[#044533] text-white border-b border-emerald-400/20 shadow-sm">
          <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-2 sm:gap-4">
            <div className="flex items-center gap-4 sm:gap-6 min-w-0">
              <button
                type="button"
                onClick={() => navigateToView('campaigns')}
                className="inline-flex items-center gap-2 min-w-0 font-display text-[15px] sm:text-lg font-bold tracking-tight text-white hover:text-amber-200 transition-colors cursor-pointer"
              >
                <img
                  src="/logo.png"
                  alt={siteSettings.brandName}
                  className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg object-cover ring-1 ring-white/30 shadow-xs shrink-0"
                />
                <span className="truncate">{siteSettings.brandName}</span>
              </button>
              <nav
                aria-label="Customer panel navigation"
                className="hidden md:flex items-center gap-6 text-xs font-semibold text-emerald-100/85"
              >
                <button
                  type="button"
                  onClick={() => navigateToView('campaigns')}
                  className={`py-1.5 border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                    activeView === 'campaigns'
                      ? 'text-amber-300 border-amber-300'
                      : 'border-transparent hover:text-white'
                  }`}
                >
                  Group Deals
                </button>
                <button
                  type="button"
                  onClick={() => navigateToView('orders')}
                  className={`py-1.5 border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                    activeView === 'orders'
                      ? 'text-amber-300 border-amber-300'
                      : 'border-transparent hover:text-white'
                  }`}
                >
                  {activeOrderCount > 0
                    ? `My Orders (${activeOrderCount})`
                    : 'My Orders'}
                </button>
                <button
                  type="button"
                  onClick={() => navigateToView('profile')}
                  className={`py-1.5 border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                    activeView === 'profile'
                      ? 'text-amber-300 border-amber-300'
                      : 'border-transparent hover:text-white'
                  }`}
                >
                  My Profile
                </button>
              </nav>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* 3-Line Button to Open All Categories */}
              <button
                type="button"
                onClick={() => {
                  setMemberDashboardOpen(false);
                  setCategoryMenuOpen((prev) => !prev);
                }}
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

              {/* 3-Dot Button to Open Green Member Dashboard */}
              <button
                type="button"
                onClick={() => {
                  setCategoryMenuOpen(false);
                  setMemberDashboardOpen((prev) => !prev);
                }}
                aria-label="Member Dashboard"
                aria-expanded={memberDashboardOpen}
                title="Member Dashboard"
                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center border transition-colors cursor-pointer ${
                  memberDashboardOpen
                    ? 'bg-amber-400 text-[#043629] border-amber-300 shadow-xs'
                    : 'bg-white/15 text-white border-white/20 hover:bg-white/25'
                }`}
              >
                <MoreVertical className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setMemberDashboardOpen(false);
                  setCategoryMenuOpen(false);
                  void logout();
                }}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 min-h-[34px] sm:min-h-[36px] text-xs font-semibold text-white bg-white/15 hover:bg-white/25 border border-white/20 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Categories Menu Overlay — Opens when tapping the 3-line button (Public & Customer views) */}
      {categoryMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/50 backdrop-blur-[1px] flex items-start justify-center pt-14 px-2.5 sm:px-4"
          role="dialog"
          aria-modal="true"
          aria-label="All Categories"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCategoryMenuOpen(false);
          }}
        >
          <div className="w-full max-w-lg mt-2 rounded-2xl bg-white border border-stone-200 shadow-2xl overflow-hidden">
            <div className="px-4 py-3.5 bg-gradient-to-r from-[#043629] via-[#065F46] to-[#044533] text-white flex items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                  Shop by Category
                </p>
                <h2 className="font-display text-base font-bold leading-tight">
                  All Categories ({customerCategoryTabs.length})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCategoryMenuOpen(false)}
                aria-label="Close Categories"
                className="w-8 h-8 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 max-h-[70vh] overflow-y-auto grid grid-cols-2 gap-2">
              {customerCategoryTabs.map((cat) => {
                const isSelected = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(cat);
                      setCategoryMenuOpen(false);
                      if (activeView !== 'campaigns') {
                        setActiveView('campaigns');
                      }
                      if (!isActiveCustomerSession) {
                        requestAnimationFrame(() => {
                          const el = document.getElementById('live-deals');
                          if (el) {
                            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                          }
                        });
                      }
                    }}
                    className={`flex items-center justify-between gap-2 px-3 py-2.5 min-h-[42px] rounded-xl text-left text-xs font-semibold border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#065F46] text-white border-[#065F46] shadow-xs'
                        : 'bg-stone-50 text-stone-800 border-stone-200 hover:bg-emerald-50 hover:border-emerald-200 hover:text-[#052E24]'
                    }`}
                  >
                    <span className="truncate">{cat}</span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-amber-300 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Green Public Quick Menu Drawer — Exact Ditto Styling to Member Dashboard when tapping 3-dot button on main website */}
      {!isActiveCustomerSession && publicQuickMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/50 backdrop-blur-[1px] flex items-start justify-center pt-14 px-2.5 sm:px-4"
          role="dialog"
          aria-modal="true"
          aria-label="Platform Quick Menu"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPublicQuickMenuOpen(false);
          }}
        >
          <div className="w-full max-w-lg mt-2 rounded-2xl bg-gradient-to-br from-[#043629] via-[#065F46] to-[#044533] text-white border border-emerald-400/20 shadow-2xl overflow-hidden">
            <div className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                    Community Bulk Grocery
                  </p>
                  <h2 className="mt-0.5 font-display text-xl font-bold tracking-tight text-white leading-tight">
                    {siteSettings.brandName}
                  </h2>
                  <p className="mt-1 text-xs text-emerald-100/85 leading-relaxed">
                    {siteSettings.tagline}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPublicQuickMenuOpen(false)}
                  aria-label="Close Menu"
                  className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="mt-4 pt-4 border-t border-white/15 grid grid-cols-3 gap-2.5">
                <div className="p-2.5 rounded-xl bg-white/10 border border-white/10">
                  <p className="text-[10px] text-emerald-100/80">Live Deals</p>
                  <p className="font-mono text-base font-bold text-white tabular-nums mt-0.5">
                    {
                      new Set(
                        displayCampaigns
                          .filter((c) => c.status === 'ACTIVE')
                          .map((c) => c.productId)
                      ).size
                    }
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-white/10 border border-white/10">
                  <p className="text-[10px] text-emerald-100/80">Payment</p>
                  <p className="font-mono text-base font-bold text-amber-300 mt-0.5">
                    100% COD
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-white/10 border border-white/10">
                  <p className="text-[10px] text-emerald-100/80">Pricing</p>
                  <p className="font-mono text-base font-bold text-emerald-200 mt-0.5">
                    Wholesale
                  </p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setPublicQuickMenuOpen(false);
                    openAuthModal('customer', 'login');
                  }}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] text-xs sm:text-sm font-bold text-[#043629] bg-amber-300 hover:bg-amber-200 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                >
                  Customer Login
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPublicQuickMenuOpen(false);
                    openAuthModal('customer', 'signup');
                  }}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] text-xs sm:text-sm font-semibold text-white bg-white/15 hover:bg-white/25 border border-white/20 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                >
                  Register Free
                </button>
              </div>

              <div className="mt-3 pt-3 border-t border-white/15 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-100/90">
                <button
                  type="button"
                  onClick={() => openPublicInfoModal('about')}
                  className="hover:text-amber-300 font-semibold cursor-pointer"
                >
                  About Us
                </button>
                <button
                  type="button"
                  onClick={() => openPublicInfoModal('how-it-works')}
                  className="hover:text-amber-300 font-semibold cursor-pointer"
                >
                  How It Works
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPublicQuickMenuOpen(false);
                    openAuthModal('admin', 'login');
                  }}
                  className="hover:text-amber-300 font-semibold cursor-pointer"
                >
                  Admin Login
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Green Emerald Popups for "How It Works" & "About Us" (Never cluttering main page) */}
      {!isActiveCustomerSession && publicInfoModal && (
        <div
          className="fixed inset-0 z-50 bg-[#021D16]/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={
            publicInfoModal === 'how-it-works'
              ? 'How It Works'
              : `About ${siteSettings.brandName}`
          }
          onClick={(e) => {
            if (e.target === e.currentTarget) setPublicInfoModal(null);
          }}
        >
          <div className="w-full sm:max-w-lg max-h-[88vh] rounded-t-3xl sm:rounded-2xl bg-gradient-to-br from-[#043629] via-[#065F46] to-[#044533] text-white border border-emerald-400/25 shadow-2xl flex flex-col overflow-hidden">
            {/* Popup Header */}
            <div className="px-5 pt-4 pb-3.5 border-b border-white/15 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <p className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-amber-300">
                  {publicInfoModal === 'how-it-works'
                    ? 'Simple & Transparent'
                    : `About ${siteSettings.brandName}`}
                </p>
                <h2 className="mt-0.5 font-display text-lg sm:text-xl font-bold tracking-tight text-white leading-snug">
                  {publicInfoModal === 'how-it-works'
                    ? `How group buying works on ${siteSettings.brandName}`
                    : 'Freshly milled staples, straight from the source'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPublicInfoModal(null)}
                aria-label="Close dialog"
                className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Popup Scrollable Body */}
            <div className="p-5 overflow-y-auto space-y-3">
              {publicInfoModal === 'how-it-works' ? (
                <>
                  <div className="p-3.5 rounded-xl bg-white/10 border border-white/15 space-y-1">
                    <p className="font-mono text-xs font-bold text-amber-300">
                      01. Browse Live Group Deals
                    </p>
                    <p className="text-xs sm:text-sm text-emerald-50/90 leading-relaxed">
                      Explore fresh wholesale batches of rice, atta, oils, dals,
                      and daily pantry essentials with transparent MRP comparison
                      and live order progress.
                    </p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-white/10 border border-white/15 space-y-1">
                    <p className="font-mono text-xs font-bold text-amber-300">
                      02. Register &amp; Reserve with COD
                    </p>
                    <p className="text-xs sm:text-sm text-emerald-50/90 leading-relaxed">
                      Sign up with your Email ID and password in seconds, set up
                      your society profile, and book your quantity with zero
                      advance payment required.
                    </p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-white/10 border border-white/15 space-y-1">
                    <p className="font-mono text-xs font-bold text-amber-300">
                      03. Wholesale Dispatch &amp; Doorstep Savings
                    </p>
                    <p className="text-xs sm:text-sm text-emerald-50/90 leading-relaxed">
                      Once the batch target unlocks, freshly packed groceries
                      arrive at your doorstep — inspect your order and pay via
                      Cash or UPI on delivery.
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div className="p-3.5 rounded-xl bg-white/10 border border-white/15 space-y-2.5 text-xs sm:text-sm text-emerald-50/95 leading-relaxed">
                    <p>
                      Everyday kitchen staples like aged basmati rice,
                      whole-wheat chakki atta, cold-pressed cooking oils,
                      unpolished pulses, and A2 ghee pass through layers of
                      brokers, wholesalers, and supermarket shelves — quietly
                      adding <strong className="text-amber-300">20% to 30%</strong>{' '}
                      to every family&rsquo;s monthly grocery bill.
                    </p>
                    <p>
                      <strong className="text-amber-300">
                        {siteSettings.brandName}
                      </strong>{' '}
                      turns collective buying power into real household savings.
                      By pooling orders directly with trusted mills and
                      certified producers, we deliver fresh, lab-checked batches
                      straight to your doorstep at genuine wholesale prices —
                      with simple Cash on Delivery.
                    </p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-white/10 border border-white/15 space-y-1 text-xs text-emerald-100/90">
                    <p className="font-bold text-amber-300">
                      Contact &amp; Support
                    </p>
                    {siteSettings.officeAddress && (
                      <p className="leading-relaxed">
                        {siteSettings.officeAddress}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-x-4 gap-y-1 pt-0.5 text-white font-medium">
                      <span>Phone: {siteSettings.supportPhone}</span>
                      {siteSettings.supportEmail && (
                        <span>Email: {siteSettings.supportEmail}</span>
                      )}
                    </div>
                  </div>
                </>
              )}

              {/* Quick Actions Footer Inside Modal */}
              <div className="pt-2 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setPublicInfoModal(null);
                    openAuthModal('customer', 'signup');
                  }}
                  className="inline-flex items-center justify-center px-4 py-2.5 min-h-[42px] text-xs sm:text-sm font-bold text-[#043629] bg-amber-300 hover:bg-amber-200 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                >
                  Register Free
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPublicInfoModal(null);
                    openAuthModal('customer', 'login');
                  }}
                  className="inline-flex items-center justify-center px-4 py-2.5 min-h-[42px] text-xs sm:text-sm font-semibold text-white bg-white/15 hover:bg-white/25 border border-white/20 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                >
                  Customer Login
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Green Member Dashboard Drawer — Only opens when customer taps the 3-dot button */}
      {isActiveCustomerSession && memberDashboardOpen && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/50 backdrop-blur-[1px] flex items-start justify-center pt-14 px-2.5 sm:px-4"
          role="dialog"
          aria-modal="true"
          aria-label="Member Dashboard"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMemberDashboardOpen(false);
          }}
        >
          {(() => {
            const fullName = (profile?.displayName || '').trim();
            const firstName = fullName.split(/\s+/)[0] || 'Member';
            const parts = fullName.split(/\s+/).filter(Boolean);
            const initials =
              parts.length >= 2
                ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
                : parts.length === 1
                ? parts[0].slice(0, 2).toUpperCase()
                : 'MB';
            const hasSoc = Boolean(profile?.societyId && selectedSociety);
            const socDeliveryFee =
              typeof selectedSociety?.deliveryCharge === 'number' &&
              selectedSociety.deliveryCharge > 0
                ? selectedSociety.deliveryCharge
                : 0;
            const liveDealsCount = profile?.societyId
              ? displayCampaigns.filter(
                  (c) =>
                    c.status === 'ACTIVE' && c.societyId === profile.societyId
                ).length
              : 0;

            return (
              <div className="w-full max-w-2xl mt-2 rounded-2xl bg-[#052E24] text-white border border-emerald-800/80 shadow-2xl overflow-hidden">
                <div className="p-5 sm:p-6">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div
                        aria-hidden="true"
                        className="w-12 h-12 rounded-2xl bg-emerald-800/80 border border-emerald-700/70 flex items-center justify-center font-display text-base font-bold text-amber-200 shrink-0"
                      >
                        {initials}
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                          Member Dashboard · {siteSettings.brandName}
                        </p>
                        <h2 className="mt-0.5 font-display text-xl sm:text-2xl font-bold tracking-tight text-white leading-tight">
                          Welcome back, {firstName}
                        </h2>
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-emerald-100/85">
                          {hasSoc && selectedSociety ? (
                            <span className="inline-flex items-center gap-1.5 font-medium text-white">
                              <MapPin className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                              <span>
                                {selectedSociety.name}, {selectedSociety.city}
                                {(profile?.tower || profile?.flatNumber) && (
                                  <span className="text-emerald-200/85 font-normal">
                                    {' '}
                                    ·{' '}
                                    {[profile?.tower, profile?.flatNumber]
                                      .filter(Boolean)
                                      .join(', ')}
                                  </span>
                                )}
                              </span>
                            </span>
                          ) : (
                            <span>{profile?.email || firebaseUser?.email}</span>
                          )}

                          {hasSoc && selectedSociety?.deliverySchedule && (
                            <span className="inline-flex items-center gap-1.5 text-emerald-200/90">
                              <Calendar className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                              {selectedSociety.deliverySchedule}
                            </span>
                          )}

                          {hasSoc && (
                            <span className="inline-flex items-center gap-1.5 text-emerald-200/90">
                              <Truck className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                              {socDeliveryFee > 0
                                ? `Society Delivery ₹${socDeliveryFee}`
                                : 'Free Society Delivery'}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setMemberDashboardOpen(false)}
                      aria-label="Close Member Dashboard"
                      className="w-9 h-9 rounded-xl bg-emerald-900/80 hover:bg-emerald-800 text-emerald-100 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* 3-Column Live Personal Summary */}
                  <div className="mt-5 pt-4 border-t border-emerald-800/70 grid grid-cols-3 gap-3 sm:gap-5">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-emerald-200/80 truncate">
                        Live Deals
                      </p>
                      <p className="mt-0.5 font-mono text-xl font-bold text-white tabular-nums">
                        {liveDealsCount}
                      </p>
                    </div>
                    <div className="min-w-0 border-l border-emerald-800/70 pl-3 sm:pl-5">
                      <p className="text-[11px] font-medium text-emerald-200/80 truncate">
                        Active Orders
                      </p>
                      <p className="mt-0.5 font-mono text-xl font-bold text-white tabular-nums">
                        {activeOrderCount}
                      </p>
                    </div>
                    <div className="min-w-0 border-l border-emerald-800/70 pl-3 sm:pl-5">
                      <p className="text-[11px] font-medium text-emerald-200/80 truncate">
                        Total Saved
                      </p>
                      <p className="mt-0.5 font-mono text-xl font-bold text-amber-300 tabular-nums">
                        ₹{totalCustomerSavings.toLocaleString('en-IN')}
                      </p>
                    </div>
                  </div>

                  {/* Quick Actions (Strictly NO Change Society Button) */}
                  <div className="mt-5 grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => navigateToView('orders')}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] text-xs sm:text-sm font-semibold text-[#052E24] bg-white hover:bg-emerald-50 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <ShoppingBag className="w-4 h-4 text-[#065F46]" />
                      <span>
                        My Orders
                        {activeOrderCount > 0 ? ` (${activeOrderCount})` : ''}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateToView('profile')}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] text-xs sm:text-sm font-semibold text-white bg-emerald-900/80 hover:bg-emerald-800 border border-emerald-700/70 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <UserIcon className="w-4 h-4 text-amber-300" />
                      <span>My Profile</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {isActiveCustomerSession && profile?.accountStatus === 'BLOCKED' && (
        <div className="bg-red-50 border-b border-red-200 px-4 py-3">
          <div className="max-w-7xl mx-auto flex items-center gap-2.5 text-xs font-medium text-red-900">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>
              Your customer account has been restricted by Admin. You cannot place new group orders until your account is unblocked.
            </span>
          </div>
        </div>
      )}

      {authError && (
        <div className="bg-red-50 border-b border-red-200 px-4 py-3">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-4 text-xs text-red-800">
            <span className="inline-flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {authError}
            </span>
            <button
              type="button"
              onClick={clearAuthError}
              aria-label="Dismiss alert"
              className="p-1 hover:bg-red-100 rounded"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {activeView === 'campaigns' && (
          <StorefrontView
            isLoggedInCustomer={isActiveCustomerSession}
            customerProfile={profile}
            selectedSociety={selectedSociety}
            campaigns={displayCampaigns}
            categories={categories}
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
            loading={catalogLoading}
            isPreviewCatalog={isPreviewCatalog}
            appSetting={appSetting}
            onOpenAuth={openAuthModal}
            onSelectCampaign={(c) => setActiveCampaignId(c.groupOrderId)}
          />
        )}

        {activeView === 'orders' && (
          <ProtectedRoute
            sectionTitle="My Orders"
            sectionDescription="Sign in or register a Customer account to track your group-buying bookings, Cash on Delivery status, and cancellations."
            onOpenAuth={openAuthModal}
          >
            <OrdersView
              orders={customerOrders}
              campaigns={displayCampaigns}
              societies={displaySocieties}
              profile={profile}
              siteSettings={siteSettings}
              transactions={transactions}
              deliveries={deliveries}
              loading={ordersLoading}
              onBrowseDeals={() => navigateToView('campaigns')}
              onOrderCancelled={(msg) => showToast(msg)}
            />
          </ProtectedRoute>
        )}

        {activeView === 'profile' && (
          <ProtectedRoute
            sectionTitle="My Profile"
            sectionDescription="Sign in to view your registered profile details and update your mobile number or password."
            onOpenAuth={openAuthModal}
          >
            <ProfileView
              orderCount={activeOrderCount}
              totalSavings={totalCustomerSavings}
              onViewOrders={() => navigateToView('orders')}
              onSaved={(msg) => showToast(msg)}
            />
          </ProtectedRoute>
        )}

        {!isActiveCustomerSession &&
          (activeView === 'privacy' || activeView === 'terms') && (
            <LegalPageView
              type={activeView}
              appSetting={appSetting}
              onBack={() => navigateToView('campaigns')}
              onSwitchType={(nextType) => navigateToView(nextType)}
            />
          )}
      </main>

      {/* Public Footer ONLY when NOT logged in as Customer — Matching Emerald-Gold Theme */}
      {!isActiveCustomerSession && (
        <footer className="bg-gradient-to-r from-[#043629] via-[#065F46] to-[#044533] text-emerald-100 border-t border-emerald-400/20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-5 text-xs">
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
              <div className="space-y-1.5 max-w-md">
                <div>
                  <span className="font-display font-bold text-sm text-white">
                    {siteSettings.brandName}
                  </span>
                  <span className="mx-2 text-amber-300" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-emerald-100/90">{siteSettings.tagline}</span>
                </div>
                {siteSettings.officeAddress && (
                  <p className="text-emerald-100/80 leading-relaxed">
                    {siteSettings.officeAddress}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 text-emerald-50/90">
                  <span>Phone: {siteSettings.supportPhone}</span>
                  {siteSettings.whatsappNumber &&
                    siteSettings.whatsappNumber !== siteSettings.supportPhone && (
                      <span>Contact: {siteSettings.whatsappNumber}</span>
                    )}
                  {siteSettings.supportEmail && (
                    <span>Email: {siteSettings.supportEmail}</span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 font-semibold text-white">
                <button
                  type="button"
                  onClick={() => openAuthModal('customer', 'login')}
                  className="hover:text-amber-300 transition-colors cursor-pointer"
                >
                  Customer Login
                </button>
                <button
                  type="button"
                  onClick={() => openAuthModal('customer', 'signup')}
                  className="hover:text-amber-300 transition-colors cursor-pointer"
                >
                  Customer Registration
                </button>
                <button
                  type="button"
                  onClick={() => openAuthModal('admin', 'login')}
                  className="hover:text-amber-300 transition-colors cursor-pointer"
                >
                  Admin Login
                </button>
              </div>
            </div>

            <div className="pt-4 border-t border-white/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-emerald-100/80">
              <span>
                © {new Date().getFullYear()} {siteSettings.brandName}. All rights reserved.
              </span>
              <div className="flex flex-wrap items-center gap-5 font-medium text-emerald-50">
                <button
                  type="button"
                  onClick={() => navigateToView('privacy')}
                  className={`hover:text-amber-300 transition-colors cursor-pointer ${
                    activeView === 'privacy'
                      ? 'text-amber-300 underline font-semibold'
                      : ''
                  }`}
                >
                  Privacy Policy
                </button>
                <button
                  type="button"
                  onClick={() => navigateToView('terms')}
                  className={`hover:text-amber-300 transition-colors cursor-pointer ${
                    activeView === 'terms'
                      ? 'text-amber-300 underline font-semibold'
                      : ''
                  }`}
                >
                  Terms &amp; Conditions
                </button>
              </div>
            </div>
          </div>
        </footer>
      )}

      {/* Mobile Bottom Tab Bar — Matching Emerald-Gold Theme on both Public Website & Customer Panel */}
      <MobileBottomNav
        activeView={activeView}
        onNavigate={navigateToView}
        onOpenAuth={openAuthModal}
        onOpenHowItWorks={() => openPublicInfoModal('how-it-works')}
        orderCount={activeOrderCount}
      />

      {/* Modals & Drawers */}
      <AuthModal
        open={authModalState.open}
        initialPortal={authModalState.portal}
        initialMode={authModalState.mode}
        societies={isPreviewCatalog ? [] : displaySocieties}
        onClose={() => setAuthModalState((prev) => ({ ...prev, open: false }))}
        onAuthenticated={(_portal, userIsAdmin) => {
          if (userIsAdmin) {
            showToast('Signed in to isolated Admin Portal.');
          } else {
            setActiveView('campaigns');
            showToast('Welcome to your Customer Panel.');
          }
        }}
      />

      <GroupOrderDrawer
        campaign={activeCampaign}
        product={activeProduct}
        selectedSociety={selectedSociety}
        siteSettings={siteSettings}
        isPreviewCatalog={isPreviewCatalog}
        onClose={() => setActiveCampaignId(null)}
        onViewOrders={() => navigateToView('orders')}
        onViewProfile={() => navigateToView('profile')}
        onOpenAuth={openAuthModal}
        onOrderSuccess={(msg) => showToast(msg)}
      />

      <OfflineIndicator />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-5 right-4 z-50 max-w-md bg-zinc-950 text-white px-4 py-3.5 rounded-2xl shadow-xl flex items-start gap-3 text-sm"
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          )}
          <span className="leading-snug">{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="text-zinc-400 hover:text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <HappiizBulkShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
