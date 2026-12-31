import React, { useState, useEffect, useRef, useCallback, Suspense } from 'react';
import {
  Product,
  Supplier,
  AuditHistoryRecord,
  ActiveTab,
  ToastMessage,
  StoreSettings,
  SaleRecord,
  PurchaseInvoice,
  UserAccount,
  ActivityLogRecord,
  UserSession,
  CompanyTenant,
  ALL_COMPANY_MODULES,
  resolveCompanyAllowedModules,
  SaaSGlobalConfig,
  POSFinanceStoreData,
  CreditPaymentAbone,
  StoreWarehousesData,
  RestaurantStoreData,
  RechargesStoreData,
  resolveInvoiceIssuerName,
  doesSaleBelongToCollaborator,
  isCollaboratorRouteCollector,
  normalizeCollectorIdentifier,
  doesCreditAccountBelongToCollector,
  isStoreCreditCalculatorEnabled,
  PriceCheckerCreditHandoff,
} from './types';
import { INITIAL_INVENTORY, INITIAL_SUPPLIERS, INITIAL_AUDIT_HISTORY } from './data/mockData';
import { Sidebar } from './components/Sidebar';
import { SaaSLandingPage } from './components/SaaSLandingPage';
import { ToastContainer } from './components/ToastContainer';
import { LoginView } from './components/LoginView';
import { SalesView, type SalesSubTab } from './components/SalesView';
import { RestaurantView } from './components/RestaurantView';
import { DashboardView } from './components/DashboardView';
import { InventoryView } from './components/InventoryView';
import { WarehousesView } from './components/WarehousesView';
import { AuditView } from './components/AuditView';
import { PriceCheckerTab } from './components/PriceCheckerTab';
import { SuppliersView } from './components/SuppliersView';
import { OnlineSalesView } from './components/OnlineSalesView';
import { RechargesView } from './components/RechargesView';
import { PurchasesView } from './components/PurchasesView';
import { StoreSettingsView } from './components/StoreSettingsView';
import { DigitalCatalogView } from './components/DigitalCatalogView';
import { PublicCatalogView } from './components/PublicCatalogView';
import { UserManagementView } from './components/UserManagementView';
import { ActivityLogView } from './components/ActivityLogView';
import { CompaniesSaaSView } from './components/CompaniesSaaSView';

const WhatsAppIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    width="24"
    height="24"
    stroke="currentColor"
    strokeWidth="0"
    fill="currentColor"
    className={className}
    aria-hidden="true"
  >
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
  </svg>
);

function getDaysUntilBilling(nextBillingDate?: string): number | null {
  if (!nextBillingDate || !nextBillingDate.trim()) return null;
  const parts = nextBillingDate.trim().split('-');
  if (parts.length !== 3) return null;
  const year = Number(parts[0]);
  const month = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  if (isNaN(year) || isNaN(month) || isNaN(day)) return null;
  const target = new Date(year, month, day, 23, 59, 59);
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
  const diffMs = target.getTime() - todayStart.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

function formatShortDateEs(dateStr?: string): string {
  if (!dateStr) return 'Sin fecha';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const m = Number(parts[1]) - 1;
  return `${parts[2]}/${months[m] || parts[1]}/${parts[0]}`;
}
import {
  getActiveCompanyId,
  setActiveCompanyId,
  normalizeCompanySlug,
  canonicalizeCompanySlug,
  resolveCompanySlugFromInput,
  getScopedDocId,
  getCachedInventory,
  setCachedInventory,
  getCachedSuppliers,
  setCachedSuppliers,
  getCachedSales,
  setCachedSales,
  getCachedPurchases,
  setCachedPurchases,
  getCachedAuditHistory,
  setCachedAuditHistory,
  getCachedUsers,
  setCachedUsers,
  getCachedStoreSettings,
  setCachedStoreSettings,
  getCachedCompanies,
  setCachedCompanies,
  DEFAULT_GOSEN_COMPANY,
  fetchCompaniesOnce,
  subscribeToCompaniesRealtime,
  saveCompanyToFirestore,
  deleteCompanyFromFirestore,
  getCachedSaaSGlobalConfig,
  fetchSaaSGlobalConfigOnce,
  subscribeToSaaSGlobalConfig,
  saveSaaSGlobalConfigToFirestore,
  fetchInventorySmart,
  loadInventoryFromIndexedDB,
  subscribeToInventory,
  fetchStoreSettingsOnce,
  subscribeToStoreSettings,
  fetchSuppliersOnce,
  subscribeToSuppliers,
  fetchSalesOnce,
  subscribeToSales,
  fetchPurchasesOnce,
  subscribeToPurchases,
  fetchAuditHistoryOnce,
  subscribeToAuditHistory,
  fetchUsersOnce,
  subscribeToUsers,
  fetchActivityLogsOnce,
  saveStoreSettingsToFirestore,
  DEFAULT_STORE_SETTINGS,
  saveProductToFirestore,
  recordLocalProductSave,
  recordLocalProductDelete,
  bulkSaveProductsToFirestore,
  deleteProductFromFirestore,
  saveSupplierToFirestore,
  deleteSupplierFromFirestore,
  applyAuditChangesToFirestore,
  recordSaleInFirestore,
  findMatchingInventoryProductForSaleItem,
  recordCreditPaymentInFirestore,
  updateSaleInFirestore,
  cancelSaleInFirestore,
  deleteSaleAccountInFirestore,
  recordPurchaseInFirestore,
  cancelPurchaseInFirestore,
  saveUserToFirestore,
  deleteUserFromFirestore,
  logActivityInFirestore,
  getCachedPOSFinanceData,
  fetchPOSFinanceDataOnce,
  subscribeToPOSFinanceData,
  savePOSFinanceDataToFirestore,
  mergePOSFinanceObjects,
  mergeInventoryUnion,
  mergeSalesUnion,
  mergePurchasesUnion,
  mergeSuppliersUnion,
  mergeAuditHistoryUnion,
  getCachedStoreWarehouses,
  fetchStoreWarehousesOnce,
  subscribeToStoreWarehouses,
  saveStoreWarehousesToFirestore,
  getDefaultWarehousesForStore,
  applyWarehouseStockDelta,
  getCachedRestaurantData,
  fetchRestaurantDataOnce,
  subscribeToRestaurantData,
  saveRestaurantDataToFirestore,
  getCachedRechargesData,
  fetchRechargesDataOnce,
  subscribeToRechargesData,
  saveRechargesDataToFirestore,
  seedInitialDataIfEmpty,
  pingFirestore,
  fetchBackendSyncStatus,
  subscribeToBackendSyncStream,
  fetchAuthoritativeHubSnapshot,
  getSyncClientId,
  resetFirestoreQuotaState,
  pushProductSaveToBackendHub,
  setBackendSessionAuthenticated,
  getAuthHeaders,
  setAuthToken,
  fetchPublicCatalogFast,
  fetchSyncStateFromCloud,
  getLocalCloudSyncStamps,
  setLocalCloudSyncStamps,
  fetchInventoryDeltaFromCloud,
  fetchSalesDeltaFromCloud,
  fetchRecentSalesFromCloudRest,
  fetchPOSFinanceFromCloudRest,
  fetchStoreWarehousesFromCloudRest,
  fetchStoreSettingsFromCloudRest,
  clearLegacyOfflineQueues,
  HASHED_PASSWORD_MASK,
  isMaskedOrHashedPassword,
} from './firebase/firestoreService';
import { applyColorStockDelta } from './utils/productColorUtils';
import {
  Database,
  Wifi,
  WifiOff,
  RefreshCw,
  CheckCircle2,
  Clock,
  Store,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
  Settings,
  PieChart,
  List,
  ShoppingCart,
  FileText,
  Download,
  Globe,
  Users,
  Activity,
  User,
  ShieldCheck,
  Tag,
  ClipboardCheck,
  Truck,
  LayoutGrid,
  Package,
  Building2,
  Lock,
  AlertTriangle,
  ArrowLeft,
  Megaphone,
  Navigation,
  UtensilsCrossed,
  X
} from 'lucide-react';
import { ConfirmDialog } from './components/ConfirmDialog';
import { PWAInstallPrompt } from './components/PWAInstallPrompt';
import { SplashScreen, isHoliday2027SeasonActive } from './components/SplashScreen';
import { WhatsNewModal } from './components/WhatsNewModal';
import { syncDynamicPwaBranding } from './utils/dynamicPwaManifest';

export const App: React.FC = () => {
  // Active Multi-Tenant Company Slug (defaults to 'gosen' or ?empresa= URL param)
  const [activeCompanyId, setActiveCompanyIdState] = useState<string>(() => getActiveCompanyId());
  const [companies, setCompanies] = useState<CompanyTenant[]>(() => {
    const cached = getCachedCompanies();
    return cached && cached.length > 0 ? cached : [DEFAULT_GOSEN_COMPANY];
  });
  const [saasGlobalConfig, setSaasGlobalConfig] = useState<SaaSGlobalConfig>(() =>
    getCachedSaaSGlobalConfig()
  );
  const [dismissedAnnouncements, setDismissedAnnouncements] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('stockmaster_dismissed_saas_announcements');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [sessionSnoozedAnnouncements, setSessionSnoozedAnnouncements] = useState<string[]>([]);
  const [manualOpenAnnouncementId, setManualOpenAnnouncementId] = useState<string | null>(null);
  const [expiryBannerDismissedToday, setExpiryBannerDismissedToday] = useState<boolean>(false);

  // Public Customer Catalog Mode Detection (?catalogo=1 or /catalogo/<slug>)
  const [isPublicCatalogMode, setIsPublicCatalogMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const search = window.location.search.toLowerCase();
    const hash = window.location.hash.toLowerCase();
    const pathname = window.location.pathname.toLowerCase();
    return (
      search.includes('catalogo') ||
      search.includes('catalog') ||
      hash.includes('catalogo') ||
      hash.includes('catalog') ||
      pathname.startsWith('/catalogo') ||
      pathname.startsWith('/catalog')
    );
  });

  // Dedicated SaaS Owner Console Link Detection (?saas=1)
  const [isSaaSPortalUrl, setIsSaaSPortalUrl] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return params.get('saas') === '1' || params.get('saas') === 'true' || params.get('panel') === 'saas';
  });

  // Official Commercial Sales & Demo Landing Page Detection (Root domain https://miapphn.online without ?empresa= or ?saas=1, or with ?ventas=1)
  const [isSalesLandingMode, setIsSalesLandingMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    const hash = window.location.hash.toLowerCase();
    const pathname = window.location.pathname.toLowerCase();
    if (
      params.get('ventas') === '1' ||
      params.get('landing') === '1' ||
      params.get('demo') === '1'
    ) {
      return true;
    }
    // If the user already has an active saved session on this device, open the app directly instead of the landing page
    try {
      const savedSessionRaw =
        localStorage.getItem('stockmaster_user_session') ||
        sessionStorage.getItem('stockmaster_user_session');
      if (savedSessionRaw) {
        const parsedSess = JSON.parse(savedSessionRaw);
        if (parsedSess && (parsedSess.userId || parsedSess.companyId || parsedSess.role)) {
          return false;
        }
      }
    } catch {}

    const hasCompanyParam = Boolean(
      params.get('empresa') ||
        params.get('tienda') ||
        params.get('cliente') ||
        /^\/(?:catalogo|catalog|tienda)\/[^/?#]+/i.test(pathname)
    );
    const hasCatalogParam =
      window.location.search.toLowerCase().includes('catalogo') ||
      window.location.search.toLowerCase().includes('catalog') ||
      hash.includes('catalogo') ||
      hash.includes('catalog') ||
      pathname.startsWith('/catalogo') ||
      pathname.startsWith('/catalog');
    const hasSaaSParam =
      params.get('saas') === '1' ||
      params.get('saas') === 'true' ||
      params.get('panel') === 'saas';

    return !hasCompanyParam && !hasCatalogParam && !hasSaaSParam;
  });

  const [isAdminPreviewMode, setIsAdminPreviewMode] = useState<boolean>(false);
  const [adminPreviewCategory, setAdminPreviewCategory] = useState<string | null>(null);
  const [adminPreviewOnlyInStock, setAdminPreviewOnlyInStock] = useState<boolean>(false);
  const [catalogUsesLazyImages, setCatalogUsesLazyImages] = useState<boolean>(false);
  const [catalogReloadNonce, setCatalogReloadNonce] = useState<number>(0);

  // Application Data State — Initialized immediately from localStorage cache (0 reads on paint)
  const [inventory, setInventory] = useState<Product[]>(() => {
    const slug = getActiveCompanyId();
    const cached = getCachedInventory(slug);
    if (cached && cached.length > 0) return cached;
    return slug === 'gosen' ? INITIAL_INVENTORY : [];
  });
  const [suppliers, setSuppliers] = useState<Supplier[]>(() => {
    const slug = getActiveCompanyId();
    const cached = getCachedSuppliers(slug);
    if (cached && cached.length > 0) return cached;
    return slug === 'gosen' ? INITIAL_SUPPLIERS : [];
  });
  const [auditHistory, setAuditHistory] = useState<AuditHistoryRecord[]>(() => {
    const slug = getActiveCompanyId();
    const cached = getCachedAuditHistory(slug);
    if (cached && cached.length > 0) return cached;
    return slug === 'gosen' ? INITIAL_AUDIT_HISTORY : [];
  });
  const [sales, setSales] = useState<SaleRecord[]>(() => getCachedSales(getActiveCompanyId()) || []);
  const [purchases, setPurchases] = useState<PurchaseInvoice[]>(() => getCachedPurchases(getActiveCompanyId()) || []);
  const [users, setUsers] = useState<UserAccount[]>(() => getCachedUsers(getActiveCompanyId()) || []);
  const [activityLogs, setActivityLogs] = useState<ActivityLogRecord[]>([]);
  const [posFinanceData, setPosFinanceData] = useState<POSFinanceStoreData>(() =>
    getCachedPOSFinanceData(getActiveCompanyId())
  );
  const [warehousesData, setWarehousesData] = useState<StoreWarehousesData>(() =>
    getCachedStoreWarehouses(getActiveCompanyId())
  );
  const [restaurantData, setRestaurantData] = useState<RestaurantStoreData>(() =>
    getCachedRestaurantData(getActiveCompanyId())
  );
  const [rechargesData, setRechargesData] = useState<RechargesStoreData>(() =>
    getCachedRechargesData(getActiveCompanyId())
  );
  const [salesSubTab, setSalesSubTab] = useState<SalesSubTab>('pos');
  const [pendingPriceCheckerCreditHandoff, setPendingPriceCheckerCreditHandoff] =
    useState<PriceCheckerCreditHandoff | null>(null);

  // Track which secondary collections have been synced during this browser session
  const loadedModulesRef = useRef<Record<string, boolean>>({});
  const lastVisibilityCheckRef = useRef<number>(Date.now());

  // Store Branding & Profile State
  const [storeSettings, setStoreSettings] = useState<StoreSettings>(() => {
    const slug = getActiveCompanyId();
    const cached = getCachedStoreSettings(slug);
    if (cached) return cached;
    return slug === 'gosen'
      ? DEFAULT_STORE_SETTINGS
      : {
          companyId: slug,
          storeName: slug.toUpperCase(),
          tagline: 'Control de Inventario y Ventas',
          logoUrl: '',
          phone: '',
          address: '',
          accessPassword: 'ADMIN2026',
          allowedModules: [...ALL_COMPANY_MODULES],
          enableDeliveryDvolada: false,
        };
  });

  // User Session & Authentication State (Persisted permanently in localStorage until explicit logout)
  const [userSession, setUserSession] = useState<UserSession | null>(() => {
    try {
      const localSess = localStorage.getItem('stockmaster_user_session');
      const sessionSess = sessionStorage.getItem('stockmaster_user_session');
      const raw = localSess || sessionSess;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (!parsed.companyId) parsed.companyId = 'gosen';
        parsed.isSuperAdmin = Boolean(parsed.role === 'admin' && parsed.isSuperAdmin === true);

        if (typeof window !== 'undefined') {
          const params = new URLSearchParams(window.location.search);
          const urlSaaS =
            params.get('saas') === '1' ||
            params.get('saas') === 'true' ||
            params.get('panel') === 'saas';
          const urlCompany =
            params.get('empresa') || params.get('tienda') || params.get('cliente');

          // If opening the dedicated SaaS Console URL (?saas=1), require a SuperAdmin session
          if (urlSaaS && !parsed.isSuperAdmin) {
            return null;
          }

          // If opening a specific store link (?empresa=<slug>), never auto-login into a different store's session
          if (urlCompany) {
            const targetSlug = normalizeCompanySlug(urlCompany);
            const sessionSlug = normalizeCompanySlug(parsed.companyId);
            if (!parsed.isSuperAdmin && sessionSlug !== targetSlug) {
              return null;
            }
          }
        }

        // Ensure permanent storage in localStorage so closing the browser/app never loses the session
        try {
          localStorage.setItem('stockmaster_user_session', JSON.stringify(parsed));
          sessionStorage.setItem('stockmaster_user_session', JSON.stringify(parsed));
        } catch {}

        return parsed;
      }
    } catch {}
    return null;
  });

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return userSession !== null;
  });
  const [sessionVerified, setSessionVerified] = useState<boolean>(false);
  const lastAuthActionAtRef = useRef<number>(0);

  // Verify HttpOnly cookie or Bearer session token against backend on mount (mobile-safe cross-context)
  useEffect(() => {
    let active = true;
    const verifyCookieSession = async () => {
      const checkStartedAt = Date.now();
      try {
        const res = await fetch('/api/auth/session', {
          credentials: 'include',
          headers: getAuthHeaders(),
        });
        const contentType = String(res.headers.get('content-type') || '').toLowerCase();
        if (!res.ok || !contentType.includes('application/json')) {
          return;
        }
        const data = await res.json().catch(() => null);
        if (!active || !data || typeof data.authenticated !== 'boolean' || lastAuthActionAtRef.current > checkStartedAt) return;

        if (data.authenticated && data.session) {
          if (data.authToken) {
            setAuthToken(String(data.authToken));
          }
          setBackendSessionAuthenticated(true);
          const serverSess = data.session;
          setUserSession((prev) => {
            const params =
              typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
            const urlSaaS = Boolean(
              params &&
                (params.get('saas') === '1' ||
                  params.get('saas') === 'true' ||
                  params.get('panel') === 'saas')
            );
            const urlCompany =
              params?.get('empresa') || params?.get('tienda') || params?.get('cliente');

            if (urlSaaS && !serverSess.isSuperAdmin) {
              return null;
            }
            if (urlCompany && !serverSess.isSuperAdmin) {
              const targetSlug = normalizeCompanySlug(urlCompany);
              if (normalizeCompanySlug(serverSess.companyId) !== targetSlug) {
                return null;
              }
            }

            if (!prev) {
              const restored: UserSession = {
                userId: serverSess.userId,
                companyId: serverSess.companyId,
                companyName: serverSess.isSuperAdmin
                  ? 'Panel Central SaaS'
                  : serverSess.companyId.toUpperCase(),
                isSuperAdmin: Boolean(serverSess.isSuperAdmin),
                isStandaloneSaaS: Boolean(serverSess.isSuperAdmin),
                userName: serverSess.userName || 'Usuario',
                username: serverSess.username || 'user',
                role: serverSess.role === 'admin' ? 'admin' : 'collaborator',
                allowedTabs: serverSess.isSuperAdmin
                  ? [
                      'companies',
                      'dashboard',
                      'inventory',
                      'warehouses',
                      'sales',
                      'purchases',
                      'audit',
                      'price-checker',
                      'suppliers',
                      'settings',
                      'catalog',
                      'users',
                      'activity',
                    ]
                  : serverSess.role === 'admin'
                  ? [
                      'dashboard',
                      'inventory',
                      'warehouses',
                      'sales',
                      'purchases',
                      'audit',
                      'price-checker',
                      'suppliers',
                      'settings',
                      'catalog',
                      'users',
                      'activity',
                    ]
                  : ['sales', 'inventory', 'price-checker', 'catalog'],
              };
              try {
                localStorage.setItem('stockmaster_user_session', JSON.stringify(restored));
                sessionStorage.setItem('stockmaster_user_session', JSON.stringify(restored));
              } catch {}
              setIsAuthenticated(true);
              return restored;
            }

            const reconciled: UserSession = {
              ...prev,
              companyId: serverSess.isSuperAdmin ? prev.companyId : serverSess.companyId,
              isSuperAdmin: Boolean(serverSess.isSuperAdmin),
              role: serverSess.role === 'admin' ? 'admin' : 'collaborator',
            };
            try {
              localStorage.setItem('stockmaster_user_session', JSON.stringify(reconciled));
              sessionStorage.setItem('stockmaster_user_session', JSON.stringify(reconciled));
            } catch {}
            setIsAuthenticated(true);
            return reconciled;
          });
        } else if (data.authenticated === false) {
          // Keep existing local session open permanently until the user explicitly clicks "Cerrar Sesión"
          setBackendSessionAuthenticated(false);
        }
      } catch {
        // Keep cached UI state only if server unreachable
      } finally {
        if (active) setSessionVerified(true);
      }
    };
    verifyCookieSession();
    return () => {
      active = false;
    };
  }, []);

  // Connection & Sync State
  const [isFirebaseConnected, setIsFirebaseConnected] = useState<boolean>(false);
  const [isConnecting, setIsConnecting] = useState<boolean>(() => {
    const cached = getCachedInventory(getActiveCompanyId());
    return !(cached && cached.length > 0);
  });
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncTime, setLastSyncTime] = useState<Date | null>(null);
  const [pingLatency, setPingLatency] = useState<number | null>(null);
  const [isPinging, setIsPinging] = useState<boolean>(false);

  // Startup Splash Screen State (features Christmas & New Year 2027 animation in season)
  const holidaySplashActive = isHoliday2027SeasonActive();
  const [showSplash, setShowSplash] = useState<boolean>(() => {
    const visitKey = isHoliday2027SeasonActive()
      ? 'stockmaster_splash_2027_shown'
      : 'stockmaster_visited';
    if (typeof window !== 'undefined' && sessionStorage.getItem(visitKey)) {
      return false;
    }
    return true;
  });
  const [isSplashExiting, setIsSplashExiting] = useState<boolean>(false);
  const [splashDurationMs, setSplashDurationMs] = useState<number>(
    holidaySplashActive ? 6500 : 950
  );
  const [isSkeletonTransition, setIsSkeletonTransition] = useState<boolean>(() => {
    const cached = getCachedInventory(getActiveCompanyId());
    return !(cached && cached.length > 0);
  });

  const [splashWelcomeUser, setSplashWelcomeUser] = useState<string | null>(null);
  const [splashWelcomeRole, setSplashWelcomeRole] = useState<'admin' | 'collaborator' | null>(null);
  const splashTimersRef = useRef<{ exit?: ReturnType<typeof setTimeout>; hide?: ReturnType<typeof setTimeout> }>({});

  // Sync dynamic multi-tenant PWA manifest, Apple Touch Icon, favicon, title, and ?empresa= URL parameter
  useEffect(() => {
    syncDynamicPwaBranding(activeCompanyId, storeSettings, {
      isPublicCatalogMode,
      isSalesLandingMode,
    }).catch((err) => {
      console.warn('Error syncing dynamic PWA branding:', err);
    });
  }, [
    activeCompanyId,
    storeSettings.storeName,
    storeSettings.tagline,
    storeSettings.logoUrl,
    isPublicCatalogMode,
    isSalesLandingMode,
  ]);

  const handleSkipSplash = () => {
    if (splashTimersRef.current.exit) clearTimeout(splashTimersRef.current.exit);
    if (splashTimersRef.current.hide) clearTimeout(splashTimersRef.current.hide);
    setIsSplashExiting(true);
    splashTimersRef.current.hide = setTimeout(() => {
      setShowSplash(false);
      setIsSkeletonTransition(false);
      setSplashWelcomeUser(null);
      setSplashWelcomeRole(null);
    }, 280);
  };

  useEffect(() => {
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('stockmaster_visited', '1');
      if (isHoliday2027SeasonActive()) {
        sessionStorage.setItem('stockmaster_splash_2027_shown', '1');
      }
    }
    const totalMs = isHoliday2027SeasonActive() ? 6500 : 950;
    const exitAtMs = isHoliday2027SeasonActive() ? 5950 : 650;
    setSplashDurationMs(totalMs);

    splashTimersRef.current.exit = setTimeout(() => {
      setIsSplashExiting(true);
    }, exitAtMs);
    splashTimersRef.current.hide = setTimeout(() => {
      setShowSplash(false);
      setIsSkeletonTransition(false);
    }, totalMs);
    return () => {
      if (splashTimersRef.current.exit) clearTimeout(splashTimersRef.current.exit);
      if (splashTimersRef.current.hide) clearTimeout(splashTimersRef.current.hide);
    };
  }, []);

  const triggerBriefSplash = (durationMs = 1150, welcomeSession?: UserSession) => {
    if (splashTimersRef.current.exit) clearTimeout(splashTimersRef.current.exit);
    if (splashTimersRef.current.hide) clearTimeout(splashTimersRef.current.hide);

    const effectiveDuration = isHoliday2027SeasonActive()
      ? Math.max(durationMs, 2800)
      : durationMs;
    setSplashDurationMs(effectiveDuration);

    if (welcomeSession) {
      setSplashWelcomeUser(welcomeSession.userName);
      setSplashWelcomeRole(welcomeSession.role);
    } else {
      setSplashWelcomeUser(null);
      setSplashWelcomeRole(null);
    }

    setIsSplashExiting(false);
    setShowSplash(true);

    splashTimersRef.current.exit = setTimeout(() => {
      setIsSplashExiting(true);
    }, Math.max(300, effectiveDuration - 400));

    splashTimersRef.current.hide = setTimeout(() => {
      setShowSplash(false);
      setIsSkeletonTransition(false);
      setSplashWelcomeUser(null);
      setSplashWelcomeRole(null);
    }, effectiveDuration);
  };

  const isInventoryLoading = isConnecting || isSkeletonTransition;

  const [showResetConfirm, setShowResetConfirm] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Triggers for modals from shortcuts
  const [openProductModalTrigger, setOpenProductModalTrigger] = useState<boolean>(false);
  const [openSupplierModalTrigger, setOpenSupplierModalTrigger] = useState<boolean>(false);
  const [inventorySearchQuery, setInventorySearchQuery] = useState<string>('');

  const handleDismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, type: 'success' | 'error' | 'warning' | 'info' = 'info') => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const newToast: ToastMessage = {
        id,
        message,
        type,
      };
      setToasts((prev) => {
        const filtered = prev.filter((t) => t.message !== message);
        return [...filtered.slice(-2), newToast];
      });
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3400);
    },
    []
  );


  // Switch active company context (from LoginView or from Super Admin panel)
  const handleSelectCompanyContext = useCallback((companySlug: string) => {
    const resolved = resolveCompanySlugFromInput(companySlug, companies);
    const cleanSlug = setActiveCompanyId(resolved);
    setActiveCompanyIdState(cleanSlug);
    loadedModulesRef.current = {};

    // Hydrate immediate local cache for the selected company
    const cachedSettings = getCachedStoreSettings(cleanSlug);
    if (cachedSettings) {
      setStoreSettings(cachedSettings);
    } else {
      const compObj = companies.find(
        (c) =>
          c.slug.toLowerCase() === cleanSlug.toLowerCase() ||
          canonicalizeCompanySlug(c.slug) === canonicalizeCompanySlug(cleanSlug) ||
          normalizeCompanySlug(c.slug) === normalizeCompanySlug(cleanSlug)
      );
      setStoreSettings(
        cleanSlug === 'gosen'
          ? DEFAULT_STORE_SETTINGS
          : {
              companyId: cleanSlug,
              storeName: compObj?.name || cleanSlug.toUpperCase(),
              tagline: compObj?.tagline || 'Control de Inventario y Ventas',
              logoUrl: compObj?.logoUrl || '',
              phone: compObj?.phone || '',
              address: compObj?.address || '',
              accessPassword: compObj?.adminPassword || 'ADMIN2026',
              allowedModules: resolveCompanyAllowedModules(compObj?.allowedModules, {
                enableOnlineSales: compObj?.enableOnlineSales,
                enableRestaurantModule: compObj?.enableRestaurantModule,
                enableRechargesModule: compObj?.enableRechargesModule,
              }),
              enableOnlineSales: compObj?.enableOnlineSales,
              enableRestaurantModule: compObj?.enableRestaurantModule,
              enableRechargesModule: compObj?.enableRechargesModule,
              enableDeliveryDvolada: compObj?.enableDeliveryDvolada ?? false,
              enableCreditContract: compObj?.enableCreditContract ?? false,
              enableDigitalSignature:
                compObj?.enableDigitalSignature ?? compObj?.enableCreditContract ?? false,
              enableWarrantyModule: compObj?.enableWarrantyModule ?? false,
              enableCreditCalculator: compObj?.enableCreditCalculator ?? false,
            }
      );
    }

    const cachedInv = getCachedInventory(cleanSlug);
    setInventory(cachedInv || (cleanSlug === 'gosen' ? INITIAL_INVENTORY : []));
    setSuppliers(getCachedSuppliers(cleanSlug) || (cleanSlug === 'gosen' ? INITIAL_SUPPLIERS : []));
    setSales(getCachedSales(cleanSlug) || []);
    setPurchases(getCachedPurchases(cleanSlug) || []);
    setAuditHistory(getCachedAuditHistory(cleanSlug) || []);
    setUsers(getCachedUsers(cleanSlug) || []);
    setPosFinanceData(getCachedPOSFinanceData(cleanSlug));
    setWarehousesData(getCachedStoreWarehouses(cleanSlug));
    setRestaurantData(getCachedRestaurantData(cleanSlug));
    setRechargesData(getCachedRechargesData(cleanSlug));
    setActivityLogs([]);
  }, [companies]);

  // Auth Handlers — Fluid login animation over instant background workspace mount
  const handleLoginSuccess = (session: UserSession, remember: boolean) => {
    lastAuthActionAtRef.current = Date.now();
    const sessionCompany = resolveCompanySlugFromInput(session.companyId || activeCompanyId || 'gosen', companies);
    if (sessionCompany !== activeCompanyId) {
      handleSelectCompanyContext(sessionCompany);
    }

    triggerBriefSplash(1150, session);
    setUserSession(session);
    setIsAuthenticated(true);

    try {
      localStorage.setItem('stockmaster_user_session', JSON.stringify(session));
      sessionStorage.setItem('stockmaster_user_session', JSON.stringify(session));
    } catch {}

    const compObj = companies.find(
      (c) =>
        c.slug.toLowerCase() === sessionCompany.toLowerCase() ||
        canonicalizeCompanySlug(c.slug) === canonicalizeCompanySlug(sessionCompany) ||
        normalizeCompanySlug(c.slug) === normalizeCompanySlug(sessionCompany)
    );
    const compAllowed =
      compObj?.allowedModules && compObj.allowedModules.length > 0
        ? compObj.allowedModules
        : ALL_COMPANY_MODULES;

    if (session.role !== 'admin') {
      const isCollabCollector = isCollaboratorRouteCollector(session, users, posFinanceData);
      if (isCollabCollector || session.salesPermissions?.isRouteCollector) {
        setSalesSubTab('credits');
        setActiveTab('sales');
      } else {
        const validCollabTabs = (
          session.allowedTabs || ['sales', 'inventory', 'price-checker']
        ).filter((t) => compAllowed.includes(t));
        const firstAllowed =
          validCollabTabs.length > 0 ? validCollabTabs[0] : compAllowed[0] || 'sales';
        setActiveTab(firstAllowed);
      }
    } else if (session.isSuperAdmin) {
      setActiveTab('companies');
    } else {
      const firstAdminTab = compAllowed.includes('dashboard') ? 'dashboard' : compAllowed[0] || 'sales';
      setActiveTab(firstAdminTab);
    }

    if (!session.isSuperAdmin) {
      logActivityInFirestore(
        {
          companyId: sessionCompany,
          userName: session.userName,
          userRole: session.role,
          action: `Inició sesión en la plataforma (${session.role === 'admin' ? 'Administrador' : 'Colaborador'})`,
          module: 'users',
        },
        sessionCompany
      );
    }

    showToast(`¡Bienvenido ${session.userName}!`, 'success');
  };

  const handleUnlockSuperAdmin = async (masterKeyInput: string): Promise<boolean> => {
    try {
      const res = await fetch('/api/auth/unlock-saas', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ masterKey: masterKeyInput.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        return false;
      }
      if (data?.authToken) {
        setAuthToken(String(data.authToken));
      }
    } catch {
      return false;
    }

    setUserSession((prev) => {
      if (!prev) return prev;
      const updated: UserSession = {
        ...prev,
        isSuperAdmin: true,
        isStandaloneSaaS: true,
        userName: 'Administrador SaaS',
        allowedTabs: Array.from(new Set([...(prev.allowedTabs || []), 'companies'])) as ActiveTab[],
      };
      try {
        localStorage.setItem('stockmaster_user_session', JSON.stringify(updated));
        sessionStorage.setItem('stockmaster_user_session', JSON.stringify(updated));
      } catch {}
      return updated;
    });

    setActiveTab('companies');
    showToast('Consola Central SaaS abierta', 'success');
    return true;
  };

  const handleLockSuperAdmin = async () => {
    try {
      const res = await fetch('/api/auth/lock-saas', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => null);
      if (data?.authToken) {
        setAuthToken(String(data.authToken));
      }
    } catch {}
    try {
      localStorage.removeItem('stockmaster_saas_owner_unlocked');
    } catch {}

    // Always return the owner to Tienda Gosén when exiting the SaaS console
    handleSelectCompanyContext('gosen');

    setUserSession((prev) => {
      if (!prev) return prev;
      const updated: UserSession = {
        ...prev,
        companyId: 'gosen',
        companyName: 'Tienda Gosén',
        isSuperAdmin: false,
        isStandaloneSaaS: false,
        userName: 'Administrador Gosén',
        allowedTabs: (prev.allowedTabs || []).filter((t) => t !== 'companies'),
      };
      try {
        localStorage.setItem('stockmaster_user_session', JSON.stringify(updated));
        sessionStorage.setItem('stockmaster_user_session', JSON.stringify(updated));
      } catch {}
      return updated;
    });

    if (activeTab === 'companies') {
      setActiveTab('dashboard');
    }
    showToast('Panel SaaS cerrado. Has vuelto a Tienda Gosén.', 'info');
  };

  const handleLogout = async () => {
    lastAuthActionAtRef.current = Date.now();
    const wasSuperAdmin = Boolean(userSession?.isSuperAdmin);
    if (userSession && !wasSuperAdmin) {
      logActivityInFirestore(
        {
          companyId: activeCompanyId,
          userName: userSession.userName,
          userRole: userSession.role,
          action: 'Cerró sesión del sistema',
          module: 'users',
        },
        activeCompanyId
      );
    }

    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
    } catch {}
    setBackendSessionAuthenticated(false);

    setUserSession(null);
    setIsAuthenticated(false);
    setAuthToken(null);
    try {
      localStorage.removeItem('stockmaster_user_session');
      sessionStorage.removeItem('stockmaster_user_session');
      localStorage.removeItem('stockmaster_saas_owner_unlocked');
      const params = new URLSearchParams(window.location.search);
      const urlCompany = params.get('empresa') || params.get('tienda') || params.get('cliente');
      if (!urlCompany && wasSuperAdmin) {
        handleSelectCompanyContext('gosen');
      }
    } catch {}
    showToast('Sesión cerrada correctamente', 'info');
  };

  // Safe Navigation Handler enforcing SaaS company permissions + RBAC permissions
  const handleTabChange = (targetTab: ActiveTab) => {
    if (!userSession) return;

    if (targetTab !== 'companies') {
      const activeComp = companies.find(
        (c) => normalizeCompanySlug(c.slug) === normalizeCompanySlug(activeCompanyId)
      );
      const rawCompModules =
        activeComp?.allowedModules && activeComp.allowedModules.length > 0
          ? activeComp.allowedModules
          : storeSettings.allowedModules && storeSettings.allowedModules.length > 0
          ? storeSettings.allowedModules
          : ALL_COMPANY_MODULES;
      const isOnlineSalesOff =
        activeComp?.enableOnlineSales === false ||
        storeSettings.enableOnlineSales === false ||
        !rawCompModules.includes('online-sales');
      const compModules = resolveCompanyAllowedModules(rawCompModules, {
        enableOnlineSales: !isOnlineSalesOff,
        enableRestaurantModule:
          activeComp?.enableRestaurantModule ?? storeSettings.enableRestaurantModule,
        enableRechargesModule:
          activeComp?.enableRechargesModule ?? storeSettings.enableRechargesModule,
      });

      if (!compModules.includes(targetTab)) {
        showToast('Esta función no está incluida o habilitada en el plan de tu tienda.', 'warning');
        return;
      }
    }

    if (userSession.role !== 'admin') {
      const isCollabCollector = isCollaboratorRouteCollector(userSession, users, posFinanceData);
      const baseAllowed = userSession.allowedTabs || ['sales', 'inventory', 'price-checker'];
      const allowed =
        isCollabCollector && !baseAllowed.includes('sales')
          ? ([...baseAllowed, 'sales'] as ActiveTab[])
          : baseAllowed;
      if (!allowed.includes(targetTab)) {
        showToast('No tienes permiso para ingresar a este módulo. Contacta a tu Administrador.', 'warning');
        return;
      }
    }

    setActiveTab(targetTab);
    if (targetTab === 'inventory') setInventorySearchQuery('');
  };

  // Sidebar Collapsible and Mobile Drawer State
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('stockmaster_sidebar_collapsed');
      if (saved !== null) return saved === 'true';
      return typeof window !== 'undefined' && window.innerWidth < 1024;
    } catch {
      return false;
    }
  });
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);
  const [isInstallPromptOpen, setIsInstallPromptOpen] = useState<boolean>(false);

  const toggleSidebarCollapse = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('stockmaster_sidebar_collapsed', String(next));
      } catch {}
      return next;
    });
  };

  // Close mobile drawer on Escape key press
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isMobileMenuOpen) {
        setIsMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileMenuOpen]);

  // Prevent iOS Safari on iPhone from scrolling the window and pushing the top header off-screen
  useEffect(() => {
    const resetIosScroll = () => {
      if (window.scrollY !== 0 || document.documentElement.scrollTop !== 0 || document.body.scrollTop !== 0) {
        window.scrollTo(0, 0);
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;
      }
    };

    resetIosScroll();
    const handleFocusOut = () => {
      setTimeout(resetIosScroll, 50);
    };

    window.addEventListener('focusout', handleFocusOut);
    window.addEventListener('orientationchange', resetIosScroll);
    return () => {
      window.removeEventListener('focusout', handleFocusOut);
      window.removeEventListener('orientationchange', resetIosScroll);
    };
  }, [isAuthenticated, activeTab]);

  // 1. Smart Initial Load: Authenticated Store Settings + Inventory Sync + Companies Directory (or Safe Public Catalog)
  useEffect(() => {
    let isMounted = true;

    if (isSalesLandingMode && !isPublicCatalogMode) {
      fetchSaaSGlobalConfigOnce()
        .then((cfg) => {
          if (isMounted) {
            setSaasGlobalConfig(cfg);
            setIsConnecting(false);
          }
        })
        .catch(() => {
          if (isMounted) setIsConnecting(false);
        });
      return () => {
        isMounted = false;
      };
    }

    if (!sessionVerified && !isPublicCatalogMode) {
      return () => {
        isMounted = false;
      };
    }

    // Unauthenticated Login screen: only load SaaS global branding config without calling protected /api/cloud-sync/* endpoints
    if (!isAuthenticated && !isPublicCatalogMode) {
      fetchSaaSGlobalConfigOnce()
        .then((cfg) => {
          if (isMounted) {
            setSaasGlobalConfig(cfg);
            setIsConnecting(false);
          }
        })
        .catch(() => {
          if (isMounted) setIsConnecting(false);
        });
      return () => {
        isMounted = false;
      };
    }

    const initCoreData = async () => {
      setIsSyncing(true);
      try {
        if (isPublicCatalogMode) {
          const [fastCatalogRes, globalCfgRes] = await Promise.allSettled([
            fetchPublicCatalogFast(activeCompanyId),
            fetchSaaSGlobalConfigOnce(),
          ]);
          if (!isMounted) return;

          if (fastCatalogRes.status === 'fulfilled' && fastCatalogRes.value) {
            const { storeSettings: publicSettings, items, usesLazyFirestoreImages } = fastCatalogRes.value;
            setStoreSettings(publicSettings);
            setCachedStoreSettings(publicSettings, activeCompanyId);
            setCatalogUsesLazyImages(Boolean(usesLazyFirestoreImages));
            setInventory(items);
          }
          if (globalCfgRes.status === 'fulfilled' && globalCfgRes.value) {
            setSaasGlobalConfig(globalCfgRes.value);
          }
          setIsFirebaseConnected(true);
          setIsConnecting(false);
          setIsSkeletonTransition(false);
          setLastSyncTime(new Date());
          return;
        }

        // Hydrate full inventory (including large base64 images and tombstones) from IndexedDB immediately
        loadInventoryFromIndexedDB(activeCompanyId)
          .then((idbItems) => {
            if (isMounted && idbItems && idbItems.length > 0) {
              setInventory((prev) => mergeInventoryUnion(prev, idbItems));
            }
          })
          .catch(() => {});

        if (!isPublicCatalogMode && activeCompanyId === 'gosen') {
          await seedInitialDataIfEmpty('gosen');
        }

        const [settings, invResult, companiesList, globalCfg] = await Promise.all([
          fetchStoreSettingsOnce(activeCompanyId),
          fetchInventorySmart(false, activeCompanyId),
          fetchCompaniesOnce(false),
          fetchSaaSGlobalConfigOnce(),
        ]);

        if (!isMounted) return;
        const matchedTenant = companiesList.find(
          (c) => normalizeCompanySlug(c.slug) === normalizeCompanySlug(activeCompanyId)
        );
        const syncedSettings: StoreSettings = matchedTenant
          ? {
              ...settings,
              allowedModules: resolveCompanyAllowedModules(
                matchedTenant.allowedModules && matchedTenant.allowedModules.length > 0
                  ? matchedTenant.allowedModules
                  : settings.allowedModules,
                {
                  enableOnlineSales:
                    matchedTenant.enableOnlineSales !== undefined
                      ? matchedTenant.enableOnlineSales
                      : settings.enableOnlineSales,
                  enableRestaurantModule:
                    matchedTenant.enableRestaurantModule !== undefined
                      ? matchedTenant.enableRestaurantModule
                      : settings.enableRestaurantModule,
                  enableRechargesModule:
                    matchedTenant.enableRechargesModule !== undefined
                      ? matchedTenant.enableRechargesModule
                      : settings.enableRechargesModule,
                }
              ),
              enableOnlineSales:
                matchedTenant.enableOnlineSales !== undefined
                  ? matchedTenant.enableOnlineSales
                  : settings.enableOnlineSales,
              enableRestaurantModule:
                matchedTenant.enableRestaurantModule !== undefined
                  ? matchedTenant.enableRestaurantModule
                  : settings.enableRestaurantModule,
              enableRechargesModule:
                matchedTenant.enableRechargesModule !== undefined
                  ? matchedTenant.enableRechargesModule
                  : settings.enableRechargesModule,
              enableDeliveryDvolada:
                matchedTenant.enableDeliveryDvolada !== undefined
                  ? matchedTenant.enableDeliveryDvolada
                  : settings.enableDeliveryDvolada,
              enableCreditContract:
                matchedTenant.enableCreditContract !== undefined
                  ? matchedTenant.enableCreditContract
                  : settings.enableCreditContract,
              enableDigitalSignature:
                matchedTenant.enableDigitalSignature !== undefined
                  ? matchedTenant.enableDigitalSignature
                  : settings.enableDigitalSignature,
              enableWarrantyModule:
                matchedTenant.enableWarrantyModule !== undefined
                  ? matchedTenant.enableWarrantyModule
                  : settings.enableWarrantyModule,
              enableCreditCalculator:
                matchedTenant.enableCreditCalculator !== undefined
                  ? matchedTenant.enableCreditCalculator
                  : settings.enableCreditCalculator,
              maxProducts: matchedTenant.maxProducts ?? settings.maxProducts ?? 0,
              maxUsers: matchedTenant.maxUsers ?? settings.maxUsers ?? 0,
            }
          : settings;
        setStoreSettings(syncedSettings);
        setCachedStoreSettings(syncedSettings, activeCompanyId);
        if (invResult.items.length > 0) {
          setInventory(invResult.items);
        }
        setCompanies(companiesList);
        setSaasGlobalConfig(globalCfg);
        setIsFirebaseConnected(true);
        setIsConnecting(false);
        setLastSyncTime(new Date());
      } catch (err) {
        console.error('Error loading core data:', err);
        if (isMounted) {
          setIsFirebaseConnected(false);
          setIsConnecting(false);
        }
      } finally {
        if (isMounted) {
          setTimeout(() => setIsSyncing(false), 400);
        }
      }
    };

    initCoreData();

    return () => {
      isMounted = false;
    };
  }, [isPublicCatalogMode, isSalesLandingMode, activeCompanyId, isAuthenticated, sessionVerified, catalogReloadNonce]);

  // 1b. Real-Time Subscription to Companies Directory & SaaS Global Config
  // Only subscribe to store-specific POS collections when authenticated (never open heavy 100MB+ realtime streams for public catalog visitors)
  useEffect(() => {
    if (isPublicCatalogMode || isSalesLandingMode || !isAuthenticated) {
      return;
    }

    const unsubscribeComps = subscribeToCompaniesRealtime((liveCompanies) => {
      setCompanies(liveCompanies);
      const myTenant = liveCompanies.find(
        (c) => normalizeCompanySlug(c.slug) === normalizeCompanySlug(activeCompanyId)
      );
      if (myTenant) {
        setStoreSettings((prev) => {
          const baseMods =
            myTenant.allowedModules && myTenant.allowedModules.length > 0
              ? myTenant.allowedModules
              : prev.allowedModules || [...ALL_COMPANY_MODULES];
          const isOnlineEnabled =
            myTenant.enableOnlineSales !== undefined
              ? Boolean(myTenant.enableOnlineSales)
              : baseMods.includes('online-sales');
          const isRestaurantEnabled =
            myTenant.enableRestaurantModule !== undefined
              ? Boolean(myTenant.enableRestaurantModule)
              : prev.enableRestaurantModule;
          const isRechargesEnabled =
            myTenant.enableRechargesModule !== undefined
              ? Boolean(myTenant.enableRechargesModule)
              : prev.enableRechargesModule;
          const effectiveMods = resolveCompanyAllowedModules(baseMods, {
            enableOnlineSales: isOnlineEnabled,
            enableRestaurantModule: isRestaurantEnabled,
            enableRechargesModule: isRechargesEnabled,
          });

          const updated: StoreSettings = {
            ...prev,
            allowedModules: effectiveMods,
            enableOnlineSales: isOnlineEnabled,
            enableRestaurantModule: isRestaurantEnabled,
            enableRechargesModule: isRechargesEnabled,
            enableDeliveryDvolada:
              myTenant.enableDeliveryDvolada !== undefined
                ? myTenant.enableDeliveryDvolada
                : prev.enableDeliveryDvolada ?? activeCompanyId === 'gosen',
            enableCreditContract:
              myTenant.enableCreditContract !== undefined
                ? myTenant.enableCreditContract
                : prev.enableCreditContract,
            enableDigitalSignature:
              myTenant.enableDigitalSignature !== undefined
                ? myTenant.enableDigitalSignature
                : prev.enableDigitalSignature,
            enableWarrantyModule:
              myTenant.enableWarrantyModule !== undefined
                ? myTenant.enableWarrantyModule
                : prev.enableWarrantyModule,
            enableCreditCalculator:
              myTenant.enableCreditCalculator !== undefined
                ? myTenant.enableCreditCalculator
                : prev.enableCreditCalculator,
            maxProducts: myTenant.maxProducts ?? prev.maxProducts ?? 0,
            maxUsers: myTenant.maxUsers ?? prev.maxUsers ?? 0,
          };
          setCachedStoreSettings(updated, activeCompanyId);
          return updated;
        });
      }
    });

    const unsubscribeSettings = subscribeToStoreSettings(
      (liveSettings) => {
        setStoreSettings((prev) => {
          const updated: StoreSettings = {
            ...prev,
            ...liveSettings,
          };
          setCachedStoreSettings(updated, activeCompanyId);
          return updated;
        });
      },
      undefined,
      activeCompanyId
    );

    const unsubscribeGlobal = subscribeToSaaSGlobalConfig((liveCfg) => {
      setSaasGlobalConfig(liveCfg);
    });

    let unsubscribeSales: (() => void) | undefined;
    let unsubscribePosFinance: (() => void) | undefined;
    let unsubscribeWarehouses: (() => void) | undefined;
    let unsubscribeRestaurant: (() => void) | undefined;
    let unsubscribeRecharges: (() => void) | undefined;
    let unsubscribeInventory: (() => void) | undefined;
    let unsubscribeUsers: (() => void) | undefined;
    let unsubscribePurchases: (() => void) | undefined;
    let unsubscribeSuppliers: (() => void) | undefined;
    let unsubscribeAuditHistory: (() => void) | undefined;

    // Subscribe to real-time inventory & POS collections only when authenticated (never in public catalog mode)
    if (isAuthenticated && !isPublicCatalogMode) {
      unsubscribeInventory = subscribeToInventory(
        (liveInventory) => {
          setInventory(liveInventory);
        },
        (err) => {
          console.warn('Inventory realtime listener warning:', err);
        },
        activeCompanyId
      );
    }

    if (isAuthenticated && !isPublicCatalogMode) {
      // Immediately load sales, posFinanceData, auditHistory, and users regardless of initial activeTab so Dashboard & Route Collector are always complete
      fetchSalesOnce(false, activeCompanyId).then(setSales).catch(() => {});
      fetchPOSFinanceDataOnce(activeCompanyId)
        .then((freshFinance) =>
          setPosFinanceData((prev) => mergePOSFinanceObjects(activeCompanyId, prev, freshFinance))
        )
        .catch(() => {});
      fetchAuditHistoryOnce(false, activeCompanyId)
        .then((freshAudit) => setAuditHistory((prev) => mergeAuditHistoryUnion(prev, freshAudit)))
        .catch(() => {});
      fetchUsersOnce(false, activeCompanyId).then(setUsers).catch(() => {});
      fetchRestaurantDataOnce(activeCompanyId).then(setRestaurantData).catch(() => {});
      fetchRechargesDataOnce(activeCompanyId).then(setRechargesData).catch(() => {});

      unsubscribeSales = subscribeToSales(
        (liveSales) => {
          setSales(liveSales);
        },
        (err) => {
          console.warn('Sales realtime listener warning:', err);
        },
        activeCompanyId
      );

      unsubscribePosFinance = subscribeToPOSFinanceData(
        (liveFinance) => {
          setPosFinanceData((prev) => mergePOSFinanceObjects(activeCompanyId, prev, liveFinance));
        },
        activeCompanyId
      );

      unsubscribeAuditHistory = subscribeToAuditHistory(
        (liveAudit) => {
          setAuditHistory((prev) => mergeAuditHistoryUnion(prev, liveAudit));
        },
        (err) => {
          console.warn('Audit history realtime listener warning:', err);
        },
        activeCompanyId
      );

      unsubscribeWarehouses = subscribeToStoreWarehouses(
        (liveWarehouses) => {
          setWarehousesData(liveWarehouses);
        },
        activeCompanyId
      );

      unsubscribeRestaurant = subscribeToRestaurantData(
        (liveRestaurant) => {
          setRestaurantData(liveRestaurant);
        },
        activeCompanyId
      );

      unsubscribeRecharges = subscribeToRechargesData(
        (liveRecharges) => {
          setRechargesData(liveRecharges);
        },
        activeCompanyId
      );

      unsubscribeUsers = subscribeToUsers(
        (liveUsers) => {
          setUsers(liveUsers);
        },
        (err) => {
          console.warn('Users realtime listener warning:', err);
        },
        activeCompanyId
      );

      unsubscribePurchases = subscribeToPurchases(
        (livePurchases) => {
          setPurchases(livePurchases);
        },
        (err) => {
          console.warn('Purchases realtime listener warning:', err);
        },
        activeCompanyId
      );

      unsubscribeSuppliers = subscribeToSuppliers(
        (liveSuppliers) => {
          setSuppliers(liveSuppliers);
        },
        (err) => {
          console.warn('Suppliers realtime listener warning:', err);
        },
        activeCompanyId
      );
    }

    return () => {
      unsubscribeComps();
      unsubscribeSettings();
      unsubscribeGlobal();
      if (unsubscribeInventory) unsubscribeInventory();
      if (unsubscribeSales) unsubscribeSales();
      if (unsubscribePosFinance) unsubscribePosFinance();
      if (unsubscribeAuditHistory) unsubscribeAuditHistory();
      if (unsubscribeWarehouses) unsubscribeWarehouses();
      if (unsubscribeRestaurant) unsubscribeRestaurant();
      if (unsubscribeRecharges) unsubscribeRecharges();
      if (unsubscribeUsers) unsubscribeUsers();
      if (unsubscribePurchases) unsubscribePurchases();
      if (unsubscribeSuppliers) unsubscribeSuppliers();
    };
  }, [activeCompanyId, isPublicCatalogMode, isSalesLandingMode, isAuthenticated]);

  // 2. Lazy-Load Secondary Collections Based on Active Tab & Active Company
  useEffect(() => {
    if (isPublicCatalogMode || !isAuthenticated) return;

    const loadTabDependencies = async () => {
      try {
        const keySuffix = `_${activeCompanyId}`;
        if (activeTab === 'dashboard') {
          if (!loadedModulesRef.current[`sales${keySuffix}`]) {
            loadedModulesRef.current[`sales${keySuffix}`] = true;
            fetchSalesOnce(false, activeCompanyId).then(setSales).catch(console.warn);
          }
          if (!loadedModulesRef.current[`posfinance${keySuffix}`]) {
            loadedModulesRef.current[`posfinance${keySuffix}`] = true;
            fetchPOSFinanceDataOnce(activeCompanyId).then(setPosFinanceData).catch(console.warn);
          }
          if (!loadedModulesRef.current[`audit${keySuffix}`]) {
            loadedModulesRef.current[`audit${keySuffix}`] = true;
            fetchAuditHistoryOnce(false, activeCompanyId).then(setAuditHistory).catch(console.warn);
          }
          if (!loadedModulesRef.current[`users${keySuffix}`]) {
            loadedModulesRef.current[`users${keySuffix}`] = true;
            fetchUsersOnce(false, activeCompanyId).then(setUsers).catch(console.warn);
          }
        } else if (activeTab === 'sales' || activeTab === 'online-sales' || activeTab === 'restaurant') {
          if (!loadedModulesRef.current[`sales${keySuffix}`]) {
            loadedModulesRef.current[`sales${keySuffix}`] = true;
            fetchSalesOnce(false, activeCompanyId).then(setSales).catch(console.warn);
          }
          if (!loadedModulesRef.current[`posfinance${keySuffix}`]) {
            loadedModulesRef.current[`posfinance${keySuffix}`] = true;
            fetchPOSFinanceDataOnce(activeCompanyId).then(setPosFinanceData).catch(console.warn);
          }
          if (!loadedModulesRef.current[`warehouses${keySuffix}`]) {
            loadedModulesRef.current[`warehouses${keySuffix}`] = true;
            fetchStoreWarehousesOnce(activeCompanyId).then(setWarehousesData).catch(console.warn);
          }
          if (!loadedModulesRef.current[`users${keySuffix}`]) {
            loadedModulesRef.current[`users${keySuffix}`] = true;
            fetchUsersOnce(false, activeCompanyId).then(setUsers).catch(console.warn);
          }
          if (activeTab === 'restaurant' && !loadedModulesRef.current[`restaurant${keySuffix}`]) {
            loadedModulesRef.current[`restaurant${keySuffix}`] = true;
            fetchRestaurantDataOnce(activeCompanyId).then(setRestaurantData).catch(console.warn);
          }
        } else if (activeTab === 'recharges') {
          if (!loadedModulesRef.current[`recharges${keySuffix}`]) {
            loadedModulesRef.current[`recharges${keySuffix}`] = true;
            fetchRechargesDataOnce(activeCompanyId).then(setRechargesData).catch(console.warn);
          }
        } else if (activeTab === 'inventory') {
          if (!loadedModulesRef.current[`suppliers${keySuffix}`]) {
            loadedModulesRef.current[`suppliers${keySuffix}`] = true;
            fetchSuppliersOnce(false, activeCompanyId).then(setSuppliers).catch(console.warn);
          }
          if (!loadedModulesRef.current[`warehouses${keySuffix}`]) {
            loadedModulesRef.current[`warehouses${keySuffix}`] = true;
            fetchStoreWarehousesOnce(activeCompanyId).then(setWarehousesData).catch(console.warn);
          }
        } else if (activeTab === 'warehouses') {
          if (!loadedModulesRef.current[`warehouses${keySuffix}`]) {
            loadedModulesRef.current[`warehouses${keySuffix}`] = true;
            fetchStoreWarehousesOnce(activeCompanyId).then(setWarehousesData).catch(console.warn);
          }
          if (!loadedModulesRef.current[`suppliers${keySuffix}`]) {
            loadedModulesRef.current[`suppliers${keySuffix}`] = true;
            fetchSuppliersOnce(false, activeCompanyId).then(setSuppliers).catch(console.warn);
          }
        } else if (activeTab === 'price-checker') {
          if (!loadedModulesRef.current[`warehouses${keySuffix}`]) {
            loadedModulesRef.current[`warehouses${keySuffix}`] = true;
            fetchStoreWarehousesOnce(activeCompanyId).then(setWarehousesData).catch(console.warn);
          }
          // Fast delta check so any code newly created/edited on PC appears immediately on Android
          fetchSyncStateFromCloud(activeCompanyId)
            .then(async (meta) => {
              if (!meta || !meta.updatedAt || meta.updatedAt <= lastCloudInventoryTsRef.current) {
                return;
              }
              const sinceTs =
                lastCloudInventoryTsRef.current > 0
                  ? lastCloudInventoryTsRef.current - 15_000
                  : Date.now() - 15 * 60 * 1000;
              const delta = await fetchInventoryDeltaFromCloud(sinceTs, activeCompanyId);
              lastCloudInventoryTsRef.current = Math.max(
                lastCloudInventoryTsRef.current,
                meta.updatedAt
              );
              if (!delta) return;
              if (delta.needsFullRefresh) {
                const full = await fetchInventorySmart(true, activeCompanyId);
                if (full.items.length > 0) setInventory(full.items);
                return;
              }
              const delSet = new Set<string>();
              if (meta.lastDeletedCode && (meta.lastDeletedAt || 0) >= sinceTs) {
                delSet.add(meta.lastDeletedCode.trim().toLowerCase());
              }
              if (delta.items.length > 0 || delSet.size > 0) {
                setInventory((prev) => {
                  const merged = mergeInventoryUnion(prev, delta.items, delSet);
                  setCachedInventory(merged, meta.updatedAt, activeCompanyId);
                  return merged;
                });
                setLastSyncTime(new Date());
              }
            })
            .catch(() => {});
        } else if (activeTab === 'purchases') {
          if (!loadedModulesRef.current[`purchases${keySuffix}`]) {
            loadedModulesRef.current[`purchases${keySuffix}`] = true;
            fetchPurchasesOnce(false, activeCompanyId).then(setPurchases).catch(console.warn);
          }
          if (!loadedModulesRef.current[`suppliers${keySuffix}`]) {
            loadedModulesRef.current[`suppliers${keySuffix}`] = true;
            fetchSuppliersOnce(false, activeCompanyId).then(setSuppliers).catch(console.warn);
          }
        } else if (activeTab === 'audit') {
          if (!loadedModulesRef.current[`suppliers${keySuffix}`]) {
            loadedModulesRef.current[`suppliers${keySuffix}`] = true;
            fetchSuppliersOnce(false, activeCompanyId).then(setSuppliers).catch(console.warn);
          }
          if (!loadedModulesRef.current[`audit${keySuffix}`]) {
            loadedModulesRef.current[`audit${keySuffix}`] = true;
            fetchAuditHistoryOnce(false, activeCompanyId).then(setAuditHistory).catch(console.warn);
          }
        } else if (activeTab === 'suppliers') {
          if (!loadedModulesRef.current[`suppliers${keySuffix}`]) {
            loadedModulesRef.current[`suppliers${keySuffix}`] = true;
            fetchSuppliersOnce(false, activeCompanyId).then(setSuppliers).catch(console.warn);
          }
        } else if (activeTab === 'users') {
          if (!loadedModulesRef.current[`users${keySuffix}`]) {
            loadedModulesRef.current[`users${keySuffix}`] = true;
            fetchUsersOnce(false, activeCompanyId).then(setUsers).catch(console.warn);
          }
          if (!loadedModulesRef.current[`warehouses${keySuffix}`]) {
            loadedModulesRef.current[`warehouses${keySuffix}`] = true;
            fetchStoreWarehousesOnce(activeCompanyId).then(setWarehousesData).catch(console.warn);
          }
        } else if (activeTab === 'activity') {
          if (!loadedModulesRef.current[`activity${keySuffix}`]) {
            loadedModulesRef.current[`activity${keySuffix}`] = true;
            fetchActivityLogsOnce(activeCompanyId).then(setActivityLogs).catch(console.warn);
          }
        } else if (activeTab === 'companies') {
          if (!loadedModulesRef.current['companies_all']) {
            loadedModulesRef.current['companies_all'] = true;
            fetchCompaniesOnce(true).then(setCompanies).catch(console.warn);
          }
        }
      } catch (err) {
        console.warn('Lazy module load warning:', err);
      }
    };

    loadTabDependencies();
  }, [activeTab, isAuthenticated, isPublicCatalogMode, activeCompanyId]);

  // 4. Instant Real-Time Multi-Device Sync (SSE Push <150ms + Firestore Delta Sync for Android/Vercel + Focus/Online Recovery)
  const lastHubUpdatedAtRef = useRef<number>(0);
  const lastCloudInventoryTsRef = useRef<number>(0);
  useEffect(() => {
    if ((isSalesLandingMode && !isPublicCatalogMode) || !isAuthenticated || !sessionVerified) {
      return;
    }

    let isMounted = true;
    let pullInFlight = false;
    let cloudDeltaInFlight = false;
    let queuedScopes: Set<string> | null = null;
    const myClientId = getSyncClientId();
    lastHubUpdatedAtRef.current = 0;
    lastCloudInventoryTsRef.current = 0;

    const applyAuthoritativeSnapshot = async (scopes?: string[]) => {
      if (!isMounted) return;
      if (pullInFlight) {
        if (!scopes || scopes.length === 0) {
          queuedScopes = new Set(); // empty set signals full pull
        } else if (queuedScopes === null) {
          queuedScopes = new Set(scopes);
        } else if (queuedScopes.size > 0) {
          scopes.forEach((s) => queuedScopes!.add(s));
        }
        return;
      }

      pullInFlight = true;
      try {
        const snap = await fetchAuthoritativeHubSnapshot(activeCompanyId, scopes);
        if (!isMounted || !snap?.ok) return;
        const srvTs = Number(snap.updatedAt || 0);
        if (srvTs > lastHubUpdatedAtRef.current) {
          lastHubUpdatedAtRef.current = srvTs;
        }
        const scopeSet = new Set(Array.isArray(scopes) ? scopes : []);

        const delCodesSet = new Set<string>(
          [...(snap.explicitDeletedCodes || []), ...(snap.deletedCodes || [])]
            .map((c) => String(c || '').trim().toLowerCase())
            .filter(Boolean)
        );
        const delIdsSet = new Set<string>(
          (snap.deletedIds || []).map((id) => String(id || '').trim()).filter(Boolean)
        );
        const delSalesSet = new Set<string>(
          (snap.deletedSaleIds || []).map((id) => String(id || '').trim()).filter(Boolean)
        );
        const delPurchasesSet = new Set<string>(
          (snap.deletedPurchaseIds || []).map((id) => String(id || '').trim()).filter(Boolean)
        );
        const delSuppliersSet = new Set<string>(
          (snap.deletedSupplierIds || []).map((id) => String(id || '').trim()).filter(Boolean)
        );

        const isCloudAuthoritative = Boolean(snap.hydratedFromCloud);

        if (
          srvTs > 0 &&
          Array.isArray(snap.inventory) &&
          (snap.inventory.length > 0 ||
            scopeSet.has('inventory') ||
            (snap.explicitDeletedCodes?.length || 0) > 0)
        ) {
          setInventory((prev) =>
            mergeInventoryUnion(prev, snap.inventory || [], delCodesSet, delIdsSet)
          );
        }
        if (
          srvTs > 0 &&
          Array.isArray(snap.sales) &&
          (snap.sales.length > 0 ||
            scopeSet.has('sales') ||
            (snap.deletedSaleIds?.length || 0) > 0)
        ) {
          // Always union existing state with server snapshot (removing only explicit delSalesSet)
          // so a stale snapshot from another instance NEVER wipes out sales created on Mobile or PC.
          setSales((prev) => mergeSalesUnion(prev, snap.sales || [], delSalesSet));
        }
        if (snap.posFinance) {
          setPosFinanceData((prev) =>
            mergePOSFinanceObjects(activeCompanyId, prev, snap.posFinance)
          );
        }
        if (
          srvTs > 0 &&
          Array.isArray(snap.auditHistory) &&
          (snap.auditHistory.length > 0 || scopeSet.has('auditHistory'))
        ) {
          if (isCloudAuthoritative) {
            setAuditHistory(snap.auditHistory);
          } else {
            setAuditHistory((prev) => mergeAuditHistoryUnion(prev, snap.auditHistory || []));
          }
        }
        if (snap.warehouses) {
          setWarehousesData(snap.warehouses);
        }
        if (
          srvTs > 0 &&
          Array.isArray(snap.purchases) &&
          (snap.purchases.length > 0 ||
            scopeSet.has('purchases') ||
            (snap.deletedPurchaseIds?.length || 0) > 0)
        ) {
          if (isCloudAuthoritative) {
            setPurchases(snap.purchases);
          } else {
            setPurchases((prev) =>
              mergePurchasesUnion(prev, snap.purchases || [], delPurchasesSet)
            );
          }
        }
        if (
          srvTs > 0 &&
          Array.isArray(snap.suppliers) &&
          (snap.suppliers.length > 0 ||
            scopeSet.has('suppliers') ||
            (snap.deletedSupplierIds?.length || 0) > 0)
        ) {
          if (isCloudAuthoritative) {
            setSuppliers(snap.suppliers);
          } else {
            setSuppliers((prev) =>
              mergeSuppliersUnion(prev, snap.suppliers || [], delSuppliersSet)
            );
          }
        }
        if (snap.settings) {
          setStoreSettings((prev) => {
            const nextSettings = { ...prev, ...snap.settings };
            setCachedStoreSettings(nextSettings, activeCompanyId);
            return nextSettings;
          });
        }
        if (Array.isArray(snap.users) && snap.users.length > 0) {
          setUsers(snap.users);
        }
        if (snap.restaurant) {
          setRestaurantData(snap.restaurant);
        }
        if (snap.recharges) {
          setRechargesData(snap.recharges);
        }
        if (Array.isArray(snap.companies) && snap.companies.length > 0) {
          setCompanies(snap.companies);
        }
        setIsFirebaseConnected(true);
        setLastSyncTime(new Date());
      } catch {
      } finally {
        pullInFlight = false;
        if (isMounted && queuedScopes !== null) {
          const nextScopes = queuedScopes.size > 0 ? Array.from(queuedScopes) : undefined;
          queuedScopes = null;
          applyAuthoritativeSnapshot(nextScopes);
        }
      }
    };

    const syncAllCloudScopesDelta = async (forceCheckRecent = false) => {
      if (!isMounted || cloudDeltaInFlight) return;
      cloudDeltaInFlight = true;
      try {
        const meta = await fetchSyncStateFromCloud(activeCompanyId);
        if (!isMounted || !meta) return;

        const localStamps = getLocalCloudSyncStamps(activeCompanyId);
        const nowMs = Date.now();
        const remoteInvTs = Number(meta.inventoryUpdatedAt || meta.updatedAt || 0);
        const remoteSalesTs = Number(meta.salesUpdatedAt || 0);
        const remoteFinanceTs = Number(meta.posFinanceUpdatedAt || 0);
        const remotePurchasesTs = Number(meta.purchasesUpdatedAt || 0);
        const remoteSuppliersTs = Number(meta.suppliersUpdatedAt || 0);
        const remoteWarehousesTs = Number(meta.warehousesUpdatedAt || 0);
        const remoteSettingsTs = Number(meta.settingsUpdatedAt || 0);
        const remoteUsersTs = Number(meta.usersUpdatedAt || 0);

        const localInvTs = Math.max(
          Number(localStamps.inventoryUpdatedAt || 0),
          lastCloudInventoryTsRef.current
        );
        const localSalesTs = Number(localStamps.salesUpdatedAt || 0);
        const localFinanceTs = Number(localStamps.posFinanceUpdatedAt || 0);
        const localPurchasesTs = Number(localStamps.purchasesUpdatedAt || 0);
        const localSuppliersTs = Number(localStamps.suppliersUpdatedAt || 0);
        const localWarehousesTs = Number(localStamps.warehousesUpdatedAt || 0);
        const localSettingsTs = Number(localStamps.settingsUpdatedAt || 0);
        const localUsersTs = Number(localStamps.usersUpdatedAt || 0);

        const tasks: Promise<void>[] = [];
        const stampPatch: Record<string, number> = {};
        let anyUpdated = false;

        // 1. Inventory delta (PC <-> Mobile instant product & stock sync)
        if ((remoteInvTs > 0 && remoteInvTs > localInvTs) || forceCheckRecent) {
          tasks.push(
            (async () => {
              const sinceTs =
                localInvTs > 0
                  ? Math.max(1, localInvTs - 20_000)
                  : nowMs - 24 * 60 * 60 * 1000;
              const delta = await fetchInventoryDeltaFromCloud(sinceTs, activeCompanyId);
              if (!isMounted) return;
              const effectiveInvTs =
                remoteInvTs > 0 ? Math.max(remoteInvTs, localInvTs) : localInvTs;
              if (effectiveInvTs > 0) {
                lastCloudInventoryTsRef.current = effectiveInvTs;
                stampPatch.inventoryUpdatedAt = effectiveInvTs;
              }
              if (!delta) return;
              if (delta.needsFullRefresh) {
                const full = await fetchInventorySmart(true, activeCompanyId);
                if (isMounted && full.items.length > 0) {
                  setInventory(full.items);
                  anyUpdated = true;
                }
                return;
              }
              const delSet = new Set<string>();
              if (meta.lastDeletedCode && (meta.lastDeletedAt || 0) >= sinceTs) {
                delSet.add(meta.lastDeletedCode.trim().toLowerCase());
              }
              if (delta.items.length > 0 || delSet.size > 0) {
                setInventory((prev) => {
                  const merged = mergeInventoryUnion(prev, delta.items, delSet);
                  setCachedInventory(merged, effectiveInvTs, activeCompanyId);
                  return merged;
                });
                anyUpdated = true;
              }
            })()
          );
        }

        // 2. Sales, Credits, Abonos & Finiquitos delta (PC <-> Mobile instant sync)
        if ((remoteSalesTs > 0 && remoteSalesTs > localSalesTs) || forceCheckRecent) {
          tasks.push(
            (async () => {
              const sinceTs =
                localSalesTs > 0
                  ? Math.max(1, localSalesTs - 60_000)
                  : nowMs - 48 * 60 * 60 * 1000;
              const [delta, recentRestSales] = await Promise.all([
                fetchSalesDeltaFromCloud(sinceTs, activeCompanyId),
                forceCheckRecent
                  ? fetchRecentSalesFromCloudRest(activeCompanyId, 120)
                  : Promise.resolve(null),
              ]);
              if (!isMounted) return;
              // Advance local sales stamp only to the remote server stamp (never ahead to local nowMs)
              // so offline/recovered mobile sales with slightly earlier timestamps are never skipped.
              if (remoteSalesTs > 0) {
                stampPatch.salesUpdatedAt = Math.max(remoteSalesTs, localSalesTs);
              }
              if (delta?.needsFullRefresh) {
                const fullSales = await fetchSalesOnce(true, activeCompanyId);
                if (isMounted && fullSales.length > 0) {
                  setSales((prev) => mergeSalesUnion(prev, fullSales, new Set()));
                  anyUpdated = true;
                }
                return;
              }
              const delSalesSet = new Set<string>();
              if (meta.lastDeletedSaleId && (meta.lastDeletedSaleAt || 0) >= sinceTs) {
                delSalesSet.add(meta.lastDeletedSaleId.trim());
              }
              const incomingSales = mergeSalesUnion(
                delta?.sales || [],
                recentRestSales || [],
                delSalesSet
              );
              if (incomingSales.length > 0 || delSalesSet.size > 0) {
                setSales((prev) => {
                  const merged = mergeSalesUnion(prev, incomingSales, delSalesSet);
                  setCachedSales(merged, activeCompanyId);
                  return merged;
                });
                anyUpdated = true;
              }
            })()
          );
        }

        // 3. POS Finance (Caja, Gastos, Cobradores, Cotizaciones, Lealtad — 1-read REST GET)
        if ((remoteFinanceTs > 0 && remoteFinanceTs > localFinanceTs) || forceCheckRecent) {
          tasks.push(
            (async () => {
              const freshFinance = await fetchPOSFinanceFromCloudRest(activeCompanyId);
              if (!isMounted) return;
              if (remoteFinanceTs > 0) {
                stampPatch.posFinanceUpdatedAt = Math.max(remoteFinanceTs, localFinanceTs);
              }
              if (freshFinance) {
                setPosFinanceData((prev) =>
                  mergePOSFinanceObjects(activeCompanyId, prev, freshFinance)
                );
                anyUpdated = true;
              }
            })()
          );
        }

        // 4. Warehouses / Bodegas (1-read REST GET)
        if (remoteWarehousesTs > 0 && remoteWarehousesTs > localWarehousesTs) {
          tasks.push(
            (async () => {
              const freshWh = await fetchStoreWarehousesFromCloudRest(activeCompanyId);
              if (!isMounted) return;
              stampPatch.warehousesUpdatedAt = Math.max(remoteWarehousesTs, localWarehousesTs, nowMs);
              if (freshWh) {
                setWarehousesData(freshWh);
                anyUpdated = true;
              }
            })()
          );
        }

        // 5. Store Settings (1-read REST GET)
        if (remoteSettingsTs > 0 && remoteSettingsTs > localSettingsTs) {
          tasks.push(
            (async () => {
              const freshSet = await fetchStoreSettingsFromCloudRest(activeCompanyId);
              if (!isMounted) return;
              stampPatch.settingsUpdatedAt = Math.max(remoteSettingsTs, localSettingsTs, nowMs);
              if (freshSet) {
                setStoreSettings((prev) => {
                  const nextSettings = { ...prev, ...freshSet };
                  setCachedStoreSettings(nextSettings, activeCompanyId);
                  return nextSettings;
                });
                anyUpdated = true;
              }
            })()
          );
        }

        // 6. Purchases, Suppliers & Users (only pulled when their remote stamp actually advanced)
        if (remotePurchasesTs > 0 && remotePurchasesTs > localPurchasesTs) {
          tasks.push(
            (async () => {
              const freshPurchases = await fetchPurchasesOnce(true, activeCompanyId);
              if (!isMounted) return;
              stampPatch.purchasesUpdatedAt = Math.max(remotePurchasesTs, localPurchasesTs, nowMs);
              setPurchases(freshPurchases);
              anyUpdated = true;
            })()
          );
        }
        if (remoteSuppliersTs > 0 && remoteSuppliersTs > localSuppliersTs) {
          tasks.push(
            (async () => {
              const freshSuppliers = await fetchSuppliersOnce(true, activeCompanyId);
              if (!isMounted) return;
              stampPatch.suppliersUpdatedAt = Math.max(remoteSuppliersTs, localSuppliersTs, nowMs);
              setSuppliers(freshSuppliers);
              anyUpdated = true;
            })()
          );
        }
        if (remoteUsersTs > 0 && remoteUsersTs > localUsersTs) {
          tasks.push(
            (async () => {
              const freshUsers = await fetchUsersOnce(true, activeCompanyId);
              if (!isMounted) return;
              stampPatch.usersUpdatedAt = Math.max(remoteUsersTs, localUsersTs, nowMs);
              setUsers(freshUsers);
              anyUpdated = true;
            })()
          );
        }

        if (tasks.length > 0) {
          await Promise.allSettled(tasks);
          if (isMounted) {
            if (Object.keys(stampPatch).length > 0) {
              stampPatch.updatedAt = Math.max(meta.updatedAt || 0, nowMs);
              setLocalCloudSyncStamps(stampPatch, activeCompanyId);
            }
            if (anyUpdated) {
              setIsFirebaseConnected(true);
              setLastSyncTime(new Date());
            }
          }
        }
      } catch {
      } finally {
        cloudDeltaInFlight = false;
      }
    };

    const checkHubUpdates = async (force = false) => {
      try {
        const status = await fetchBackendSyncStatus(activeCompanyId);
        if (isMounted && status?.ok) {
          const serverTs = Number(status.updatedAt || 0);
          if (force || (serverTs > 0 && serverTs > lastHubUpdatedAtRef.current)) {
            lastHubUpdatedAtRef.current = Math.max(lastHubUpdatedAtRef.current, serverTs);
            await applyAuthoritativeSnapshot();
          }
        }
      } catch {}
      // Always also verify 1-read Firestore REST multi-scope sync_state (guarantees Mobile <-> PC sync even across separate servers/PWAs)
      await syncAllCloudScopesDelta(force);
    };

    // 1. Open instant SSE real-time push stream (sub-second sync between PC & Mobile on same server)
    const unsubscribeStream = subscribeToBackendSyncStream(activeCompanyId, (event) => {
      if (!isMounted) return;
      if (event.type === 'connected') {
        if (event.updatedAt > lastHubUpdatedAtRef.current) {
          lastHubUpdatedAtRef.current = event.updatedAt;
          applyAuthoritativeSnapshot();
        }
        return;
      }
      if (event.type === 'sync') {
        if (event.updatedAt > lastHubUpdatedAtRef.current) {
          lastHubUpdatedAtRef.current = event.updatedAt;
        }
        if (event.sourceClientId && event.sourceClientId === myClientId) {
          return;
        }
        applyAuthoritativeSnapshot(event.scopes);
      }
    });

    // 2. Purge any legacy local offline queues once on boot, then pull fresh cloud state immediately
    clearLegacyOfflineQueues(activeCompanyId);
    applyAuthoritativeSnapshot();
    syncAllCloudScopesDelta(true);

    // 3. Fast 1-read online heartbeat every 4s while visible (1-4s Mobile <-> PC sync across networks & instances)
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        checkHubUpdates(false);
      }
    }, 4000);

    // 4. Instant wake-up sync when returning to the app on Mobile / switching tabs / bfcache pageshow / reconnecting internet
    const triggerMobileResumeSync = () => {
      lastVisibilityCheckRef.current = Date.now();
      applyAuthoritativeSnapshot();
      syncAllCloudScopesDelta(true);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        triggerMobileResumeSync();
      }
    };

    const handlePageShow = () => {
      triggerMobileResumeSync();
    };

    const handleWindowFocus = () => {
      const now = Date.now();
      if (now - lastVisibilityCheckRef.current > 1500) {
        lastVisibilityCheckRef.current = now;
        checkHubUpdates(true);
      }
    };

    const handleOnline = () => {
      resetFirestoreQuotaState();
      triggerMobileResumeSync();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('focus', handleWindowFocus);
    window.addEventListener('online', handleOnline);

    return () => {
      isMounted = false;
      unsubscribeStream();
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('focus', handleWindowFocus);
      window.removeEventListener('online', handleOnline);
    };
  }, [activeCompanyId, isSalesLandingMode, isPublicCatalogMode, isAuthenticated, sessionVerified]);

  // Live-sync active collaborator session when Admin updates their permissions or Route Collector assignment
  const prevRouteCollectorStatusRef = useRef<boolean>(false);
  useEffect(() => {
    if (!userSession || userSession.role === 'admin') {
      prevRouteCollectorStatusRef.current = false;
      return;
    }

    const sId = String(userSession.userId || '').trim().toLowerCase();
    const sUname = normalizeCollectorIdentifier(userSession.username);
    const sName = normalizeCollectorIdentifier(userSession.userName);

    const matchedUser = users.find((u) => {
      const uId = String(u.id || '').trim().toLowerCase();
      const uUname = normalizeCollectorIdentifier(u.username);
      const uName = normalizeCollectorIdentifier(u.name);
      if (sId && uId && (uId === sId || uId.endsWith(`__${sId}`) || sId.endsWith(`__${uId}`))) {
        return true;
      }
      if (sUname && uUname === sUname) return true;
      if (sName && (uName === sName || uUname === sName)) return true;
      return false;
    });

    const isCollectorNow = isCollaboratorRouteCollector(userSession, users, posFinanceData);
    const wasCollectorBefore = prevRouteCollectorStatusRef.current;
    prevRouteCollectorStatusRef.current = isCollectorNow;

    if (isCollectorNow && !wasCollectorBefore) {
      setSalesSubTab('credits');
      setActiveTab('sales');
    }

    const baseTabs: ActiveTab[] =
      matchedUser?.allowedTabs && matchedUser.allowedTabs.length > 0
        ? matchedUser.allowedTabs
        : userSession.allowedTabs || ['sales', 'inventory', 'price-checker'];
    const nextAllowedTabs: ActiveTab[] =
      isCollectorNow && !baseTabs.includes('sales') ? ['sales', ...baseTabs] : baseTabs;

    const nextSalesPerms = {
      canEditSales:
        matchedUser?.salesPermissions?.canEditSales ??
        userSession.salesPermissions?.canEditSales ??
        true,
      canCancelSales: Boolean(
        matchedUser?.salesPermissions?.canCancelSales ??
          userSession.salesPermissions?.canCancelSales
      ),
      canViewCostsAndProfits: Boolean(
        matchedUser?.salesPermissions?.canViewCostsAndProfits ??
          userSession.salesPermissions?.canViewCostsAndProfits
      ),
      canUseCreditCalculator: Boolean(
        matchedUser?.salesPermissions?.canUseCreditCalculator ??
          userSession.salesPermissions?.canUseCreditCalculator
      ),
      canViewPriceCheckerCost: Boolean(
        matchedUser?.salesPermissions?.canViewPriceCheckerCost ??
          userSession.salesPermissions?.canViewPriceCheckerCost
      ),
      allowedWarehouseIds:
        matchedUser?.salesPermissions?.allowedWarehouseIds ||
        matchedUser?.allowedWarehouseIds ||
        userSession.salesPermissions?.allowedWarehouseIds ||
        userSession.allowedWarehouseIds,
      isRouteCollector: isCollectorNow,
      routeCollectorScope:
        matchedUser?.salesPermissions?.routeCollectorScope ||
        userSession.salesPermissions?.routeCollectorScope ||
        'all',
    };

    const tabsChanged =
      JSON.stringify(nextAllowedTabs) !== JSON.stringify(userSession.allowedTabs || []);
    const permsChanged =
      Boolean(userSession.salesPermissions?.isRouteCollector) !== isCollectorNow ||
      userSession.salesPermissions?.routeCollectorScope !== nextSalesPerms.routeCollectorScope ||
      Boolean(userSession.salesPermissions?.canUseCreditCalculator) !==
        nextSalesPerms.canUseCreditCalculator ||
      Boolean(userSession.salesPermissions?.canViewPriceCheckerCost) !==
        nextSalesPerms.canViewPriceCheckerCost ||
      Boolean(userSession.salesPermissions?.canViewCostsAndProfits) !==
        nextSalesPerms.canViewCostsAndProfits ||
      Boolean(userSession.salesPermissions?.canCancelSales) !== nextSalesPerms.canCancelSales ||
      (userSession.salesPermissions?.canEditSales ?? true) !== nextSalesPerms.canEditSales;

    if (tabsChanged || permsChanged) {
      const updatedSession: UserSession = {
        ...userSession,
        userId: matchedUser?.id || userSession.userId,
        username: matchedUser?.username || userSession.username,
        allowedTabs: nextAllowedTabs,
        salesPermissions: nextSalesPerms,
      };
      setUserSession(updatedSession);
      try {
        localStorage.setItem('stockmaster_user_session', JSON.stringify(updatedSession));
        sessionStorage.setItem('stockmaster_user_session', JSON.stringify(updatedSession));
      } catch {}
    }
  }, [userSession, users, posFinanceData]);

  // Manual Cloud Sync Button Handler (Full Mobile <-> PC Bidirectional Cloud Reconciliation)
  const handleManualSync = useCallback(async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    try {
      // Step 0: Reset any transient quota flag and clear legacy offline queues
      resetFirestoreQuotaState();
      clearLegacyOfflineQueues(activeCompanyId);

      // Step 1: Force full server-side Firestore reconciliation FIRST so tombstones & updateTimeMs are exact
      const reconciledSnap = await fetchAuthoritativeHubSnapshot(
        activeCompanyId,
        undefined,
        true
      ).catch(() => null);

      // Step 2: Refresh all Firestore collections directly from server + REST (bypassing stale mobile cache)
      const [
        invResult,
        settings,
        restSettings,
        freshWarehouses,
        restWarehouses,
        freshSuppliers,
        freshPurchases,
        freshSales,
        restRecentSales,
        freshPosFinance,
        restPosFinance,
        freshAudit,
        freshUsers,
        freshRestaurant,
        freshRecharges,
      ] = await Promise.all([
        fetchInventorySmart(true, activeCompanyId),
        fetchStoreSettingsOnce(activeCompanyId),
        fetchStoreSettingsFromCloudRest(activeCompanyId),
        fetchStoreWarehousesOnce(activeCompanyId),
        fetchStoreWarehousesFromCloudRest(activeCompanyId),
        fetchSuppliersOnce(true, activeCompanyId),
        fetchPurchasesOnce(true, activeCompanyId),
        fetchSalesOnce(true, activeCompanyId),
        fetchRecentSalesFromCloudRest(activeCompanyId, 150),
        fetchPOSFinanceDataOnce(activeCompanyId),
        fetchPOSFinanceFromCloudRest(activeCompanyId),
        fetchAuditHistoryOnce(true, activeCompanyId),
        fetchUsersOnce(true, activeCompanyId),
        fetchRestaurantDataOnce(activeCompanyId),
        fetchRechargesDataOnce(activeCompanyId),
      ]);

      const delCodesSet = new Set<string>(
        [...(reconciledSnap?.explicitDeletedCodes || []), ...(reconciledSnap?.deletedCodes || [])]
          .map((c) => String(c || '').trim().toLowerCase())
          .filter(Boolean)
      );
      const delIdsSet = new Set<string>(
        (reconciledSnap?.deletedIds || []).map((id) => String(id || '').trim()).filter(Boolean)
      );
      const delSalesSet = new Set<string>(
        (reconciledSnap?.deletedSaleIds || []).map((id) => String(id || '').trim()).filter(Boolean)
      );
      const delPurchasesSet = new Set<string>(
        (reconciledSnap?.deletedPurchaseIds || [])
          .map((id) => String(id || '').trim())
          .filter(Boolean)
      );
      const delSuppliersSet = new Set<string>(
        (reconciledSnap?.deletedSupplierIds || [])
          .map((id) => String(id || '').trim())
          .filter(Boolean)
      );

      const mergedInv =
        reconciledSnap?.hydratedFromCloud &&
        Array.isArray(reconciledSnap.inventory) &&
        reconciledSnap.inventory.length > 0 &&
        invResult.fromCache
          ? reconciledSnap.inventory
          : reconciledSnap?.hydratedFromCloud &&
            Array.isArray(reconciledSnap.inventory) &&
            reconciledSnap.inventory.length > 0
          ? mergeInventoryUnion(
              invResult.items || [],
              reconciledSnap.inventory,
              delCodesSet,
              delIdsSet
            )
          : mergeInventoryUnion(
              reconciledSnap?.inventory || [],
              invResult.items || [],
              delCodesSet,
              delIdsSet
            );
      const mergedSalesBase = mergeSalesUnion(
        reconciledSnap?.sales || [],
        freshSales || [],
        delSalesSet
      );
      const mergedSales = mergeSalesUnion(mergedSalesBase, restRecentSales || [], delSalesSet);
      const mergedFinanceBase = mergePOSFinanceObjects(
        activeCompanyId,
        reconciledSnap?.posFinance || null,
        freshPosFinance
      );
      const mergedFinance = mergePOSFinanceObjects(
        activeCompanyId,
        mergedFinanceBase,
        restPosFinance
      );
      const mergedAudit =
        reconciledSnap?.hydratedFromCloud && Array.isArray(reconciledSnap.auditHistory)
          ? reconciledSnap.auditHistory
          : mergeAuditHistoryUnion(reconciledSnap?.auditHistory || [], freshAudit || []);
      const mergedPurchases =
        reconciledSnap?.hydratedFromCloud && Array.isArray(reconciledSnap.purchases)
          ? reconciledSnap.purchases
          : mergePurchasesUnion(reconciledSnap?.purchases || [], freshPurchases || [], delPurchasesSet);
      const mergedSuppliers =
        reconciledSnap?.hydratedFromCloud && Array.isArray(reconciledSnap.suppliers)
          ? reconciledSnap.suppliers
          : mergeSuppliersUnion(reconciledSnap?.suppliers || [], freshSuppliers || [], delSuppliersSet);

      const mergedSettings = restSettings ? { ...settings, ...restSettings } : settings;
      const mergedWarehouses =
        restWarehouses && (restWarehouses.updatedAt || 0) >= (freshWarehouses.updatedAt || 0)
          ? restWarehouses
          : freshWarehouses;

      setInventory(mergedInv);
      setStoreSettings(mergedSettings);
      setCachedStoreSettings(mergedSettings, activeCompanyId);
      setWarehousesData(mergedWarehouses);
      setSuppliers(mergedSuppliers);
      setPurchases(mergedPurchases);
      setSales(mergedSales);
      setCachedSales(mergedSales, activeCompanyId);
      setPosFinanceData(mergedFinance);
      setAuditHistory(mergedAudit);
      setUsers(freshUsers);
      setRestaurantData(freshRestaurant);
      setRechargesData(freshRecharges);

      const syncNow = Date.now();
      setLocalCloudSyncStamps(
        {
          updatedAt: syncNow,
          inventoryUpdatedAt: syncNow,
          salesUpdatedAt: syncNow,
          posFinanceUpdatedAt: syncNow,
          purchasesUpdatedAt: syncNow,
          suppliersUpdatedAt: syncNow,
          warehousesUpdatedAt: syncNow,
          settingsUpdatedAt: syncNow,
          usersUpdatedAt: syncNow,
        },
        activeCompanyId
      );

      if (activeTab === 'activity') {
        const freshLogs = await fetchActivityLogsOnce(activeCompanyId);
        setActivityLogs(freshLogs);
      } else if (activeTab === 'companies') {
        const freshCompanies = await fetchCompaniesOnce(true);
        setCompanies(freshCompanies);
      }

      setIsFirebaseConnected(!invResult.quotaExceeded);
      setLastSyncTime(new Date());
      if (invResult.quotaExceeded) {
        showToast(
          `Cambios locales recuperados (${mergedInv.length} artículos). Cuota diaria de lectura en nube agotada temporalmente.`,
          'warning'
        );
      } else {
        showToast(
          `Sincronizado Móvil ↔ PC (${mergedInv.length} artículos, ${mergedSales.length} ventas)`,
          'success'
        );
      }
    } catch (err: any) {
      console.error('Manual sync error:', err);
      showToast('No se pudo sincronizar con la nube. Usando datos en caché.', 'warning');
    } finally {
      setTimeout(() => setIsSyncing(false), 400);
    }
  }, [activeTab, isSyncing, activeCompanyId]);

  // Save Store Settings
  const handleSaveStoreSettings = async (newSettings: StoreSettings) => {
    setIsSyncing(true);
    const enrichedSettings: StoreSettings = { ...newSettings, companyId: activeCompanyId };
    const maskedSettings: StoreSettings = {
      ...enrichedSettings,
      accessPassword: enrichedSettings.accessPassword ? HASHED_PASSWORD_MASK : '',
    };
    setStoreSettings(maskedSettings);
    setCachedStoreSettings(maskedSettings, activeCompanyId);

    try {
      await saveStoreSettingsToFirestore(enrichedSettings, activeCompanyId);
      setCompanies((prev) => {
        const next = prev.map((c) =>
          c.slug === activeCompanyId
            ? {
                ...c,
                name: enrichedSettings.storeName || c.name,
                adminPassword: HASHED_PASSWORD_MASK,
                logoUrl: enrichedSettings.logoUrl,
                phone: enrichedSettings.phone || c.phone,
                tagline: enrichedSettings.tagline || c.tagline,
                address: enrichedSettings.address || c.address,
              }
            : c
        );
        setCachedCompanies(next);
        return next;
      });
      setLastSyncTime(new Date());

      logActivityInFirestore(
        {
          companyId: activeCompanyId,
          userName: userSession?.userName || 'Administrador',
          userRole: userSession?.role || 'admin',
          action: 'Actualizó la configuración general de la tienda',
          module: 'settings',
        },
        activeCompanyId
      );
    } finally {
      setIsSyncing(false);
    }
  };

  // Multi-Company SaaS Handlers (Create/Update/Delete/Switch Client Company)
  const handleSaveCompany = async (companyPayload: CompanyTenant) => {
    setIsSyncing(true);
    try {
      const saved = await saveCompanyToFirestore(companyPayload);
      const maskedSaved: CompanyTenant = {
        ...saved,
        adminPassword: HASHED_PASSWORD_MASK,
      };
      setCompanies((prev) => {
        const idx = prev.findIndex((c) => c.slug === maskedSaved.slug);
        const next =
          idx >= 0 ? prev.map((c, i) => (i === idx ? maskedSaved : c)) : [maskedSaved, ...prev];
        setCachedCompanies(next);
        return next;
      });

      if (maskedSaved.slug === activeCompanyId) {
        setStoreSettings((prev) => ({
          ...prev,
          companyId: maskedSaved.slug,
          storeName: maskedSaved.name,
          tagline: maskedSaved.tagline || prev.tagline,
          logoUrl: maskedSaved.logoUrl ?? prev.logoUrl,
          phone: maskedSaved.phone || prev.phone,
          address: maskedSaved.address || prev.address,
          accessPassword: isMaskedOrHashedPassword(prev.accessPassword)
            ? prev.accessPassword
            : HASHED_PASSWORD_MASK,
          allowedModules: resolveCompanyAllowedModules(
            saved.allowedModules || prev.allowedModules,
            {
              enableOnlineSales:
                saved.enableOnlineSales !== undefined
                  ? saved.enableOnlineSales
                  : (saved.allowedModules || prev.allowedModules || ALL_COMPANY_MODULES).includes('online-sales'),
              enableRestaurantModule:
                saved.enableRestaurantModule !== undefined
                  ? saved.enableRestaurantModule
                  : prev.enableRestaurantModule,
              enableRechargesModule:
                saved.enableRechargesModule !== undefined
                  ? saved.enableRechargesModule
                  : prev.enableRechargesModule,
            }
          ),
          enableOnlineSales:
            saved.enableOnlineSales !== undefined
              ? saved.enableOnlineSales
              : (saved.allowedModules || prev.allowedModules || ALL_COMPANY_MODULES).includes('online-sales'),
          enableRestaurantModule:
            saved.enableRestaurantModule !== undefined
              ? saved.enableRestaurantModule
              : prev.enableRestaurantModule,
          enableRechargesModule:
            saved.enableRechargesModule !== undefined
              ? saved.enableRechargesModule
              : prev.enableRechargesModule,
          enableDeliveryDvolada:
            saved.enableDeliveryDvolada !== undefined
              ? saved.enableDeliveryDvolada
              : prev.enableDeliveryDvolada ?? saved.slug === 'gosen',
          enableCreditContract:
            saved.enableCreditContract !== undefined
              ? saved.enableCreditContract
              : prev.enableCreditContract,
          enableDigitalSignature:
            saved.enableDigitalSignature !== undefined
              ? saved.enableDigitalSignature
              : prev.enableDigitalSignature,
          enableWarrantyModule:
            saved.enableWarrantyModule !== undefined
              ? saved.enableWarrantyModule
              : prev.enableWarrantyModule,
          enableCreditCalculator:
            saved.enableCreditCalculator !== undefined
              ? saved.enableCreditCalculator
              : prev.enableCreditCalculator,
          maxProducts: saved.maxProducts ?? prev.maxProducts ?? 0,
          maxUsers: saved.maxUsers ?? prev.maxUsers ?? 0,
        }));
      }
      setLastSyncTime(new Date());
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSaveSaaSGlobalConfig = async (cfg: SaaSGlobalConfig) => {
    setIsSyncing(true);
    try {
      const saved = await saveSaaSGlobalConfigToFirestore(cfg);
      setSaasGlobalConfig(saved);
      setLastSyncTime(new Date());
    } finally {
      setIsSyncing(false);
    }
  };

  const handleDismissAnnouncement = (annId: string) => {
    setDismissedAnnouncements((prev) => {
      const next = Array.from(new Set([...prev, annId]));
      try {
        localStorage.setItem('stockmaster_dismissed_saas_announcements', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const handleDeleteCompany = async (slugToDelete: string) => {
    setIsSyncing(true);
    try {
      await deleteCompanyFromFirestore(slugToDelete);
      setCompanies((prev) => {
        const next = prev.filter((c) => c.slug !== slugToDelete);
        setCachedCompanies(next);
        return next;
      });
      if (activeCompanyId === slugToDelete) {
        handleSelectCompanyContext('gosen');
      }
      showToast(`Cliente "${slugToDelete}" eliminado`, 'info');
    } catch (err: any) {
      showToast(err?.message || 'Error al eliminar cliente', 'error');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSwitchCompanyWorkspace = async (targetSlug: string) => {
    const clean = normalizeCompanySlug(targetSlug);
    try {
      const res = await fetch('/api/auth/switch-company', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ companyId: clean }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast('Solo el SuperAdmin autenticado puede cambiar de empresa.', 'error');
        return;
      }
      if (data?.authToken) {
        setAuthToken(String(data.authToken));
      }
    } catch {
      showToast('Error al sincronizar el cambio de empresa con el servidor.', 'error');
      return;
    }

    handleSelectCompanyContext(clean);
    const targetObj = companies.find((c) => c.slug === clean);
    setUserSession((prev) => {
      if (!prev) return prev;
      const updated: UserSession = {
        ...prev,
        companyId: clean,
        companyName: targetObj?.name || clean.toUpperCase(),
        isStandaloneSaaS: false,
      };
      try {
        localStorage.setItem('stockmaster_user_session', JSON.stringify(updated));
        sessionStorage.setItem('stockmaster_user_session', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    setActiveTab('dashboard');
    showToast(
      `Inspeccionando tienda: ${targetObj?.name || clean.toUpperCase()}`,
      'success'
    );
  };

  const handleReturnToSaaSPortal = () => {
    setUserSession((prev) => {
      if (!prev) return prev;
      const updated: UserSession = {
        ...prev,
        isSuperAdmin: true,
        isStandaloneSaaS: true,
      };
      try {
        localStorage.setItem('stockmaster_user_session', JSON.stringify(updated));
        sessionStorage.setItem('stockmaster_user_session', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    setActiveTab('companies');
  };

  // Test Firestore Connection
  const handleTestConnection = async () => {
    setIsPinging(true);
    try {
      const result = await pingFirestore();
      if (result.ok) {
        setPingLatency(result.latencyMs);
        setIsFirebaseConnected(true);
        setLastSyncTime(new Date());
        showToast(`Conexión con Firestore activa (${result.latencyMs}ms)`, 'success');
      } else {
        setIsFirebaseConnected(false);
        showToast(`Error al conectar con Firestore: ${result.error || 'Desconocido'}`, 'error');
      }
    } catch (e: any) {
      setIsFirebaseConnected(false);
      showToast(`Fallo de conexión: ${e?.message || e}`, 'error');
    } finally {
      setIsPinging(false);
    }
  };

  // Inventory Handlers (Optimistic local + cache update, 0 collection re-reads)
  const handleSaveProduct = async (
    product: Product,
    oldCode?: string,
    options?: { explicitClearImg?: boolean; explicitClearImg2?: boolean }
  ) => {
    const cleanOld = (oldCode || product.code || '').trim().toLowerCase();
    const cleanNew = (product.code || '').trim().toLowerCase();
    const isExisting = inventory.some(
      (p) =>
        (product.id && p.id === product.id) ||
        p.code.trim().toLowerCase() === cleanOld ||
        p.code.trim().toLowerCase() === cleanNew
    );
    const activeComp = companies.find(
      (c) =>
        c.slug.toLowerCase() === activeCompanyId.toLowerCase() ||
        canonicalizeCompanySlug(c.slug) === canonicalizeCompanySlug(activeCompanyId) ||
        normalizeCompanySlug(c.slug) === normalizeCompanySlug(activeCompanyId)
    );
    const effectiveMaxProducts = activeComp?.maxProducts || storeSettings.maxProducts || 0;
    if (!isExisting && effectiveMaxProducts > 0 && inventory.length >= effectiveMaxProducts) {
      showToast(
        `Límite de tu plan alcanzado (${inventory.length}/${effectiveMaxProducts} productos). Contacta al Administrador SaaS para ampliar tu plan.`,
        'warning'
      );
      return;
    }

    setIsSyncing(true);
    try {
      const existingMatch = inventory.find(
        (p) =>
          (product.id && p.id === product.id) ||
          (cleanOld && p.code.trim().toLowerCase() === cleanOld) ||
          p.code.trim().toLowerCase() === cleanNew
      );
      const effectiveOldCode = (oldCode || existingMatch?.code || '').trim();
      const preservedImg =
        (product.img || '').trim() ||
        (!options?.explicitClearImg ? (existingMatch?.img || '').trim() : '');
      const preservedImg2 =
        (product.img2 || '').trim() ||
        (!options?.explicitClearImg2 ? (existingMatch?.img2 || '').trim() : '');

      const normalizedProduct: Product = {
        ...product,
        id: getScopedDocId(product.code, activeCompanyId),
        companyId: activeCompanyId,
        code: product.code.trim(),
        name: product.name.trim(),
        category: (product.category || 'Otros').trim(),
        supplier: (product.supplier || '').trim(),
        img: preservedImg,
        img2: preservedImg2 || undefined,
      };

      // Record local upsert and tombstone old SKU BEFORE updating cache so old SKU is never re-merged
      recordLocalProductSave(normalizedProduct, effectiveOldCode || undefined, activeCompanyId);

      setInventory((prev) => {
        let replaced = false;
        const next: Product[] = [];
        const seenCodes = new Set<string>();
        const cleanEffectiveOld = effectiveOldCode.toLowerCase();

        for (const p of prev) {
          const pCode = (p.code || '').trim().toLowerCase();
          const isTarget =
            (product.id && p.id && p.id === product.id) ||
            (cleanOld && pCode === cleanOld) ||
            (cleanEffectiveOld && pCode === cleanEffectiveOld) ||
            pCode === cleanNew;

          if (isTarget) {
            if (!replaced) {
              next.push(normalizedProduct);
              seenCodes.add(cleanNew);
              replaced = true;
            }
          } else if (!seenCodes.has(pCode)) {
            next.push(p);
            seenCodes.add(pCode);
          }
        }

        if (!replaced) {
          next.unshift(normalizedProduct);
        }

        setCachedInventory(next, Date.now(), activeCompanyId);
        return next;
      });

      await saveProductToFirestore(
        normalizedProduct,
        effectiveOldCode || undefined,
        activeCompanyId,
        options
      );
      setLastSyncTime(new Date());

      logActivityInFirestore(
        {
          userName: userSession?.userName || 'Usuario',
          userRole: userSession?.role || 'collaborator',
          action: `Guardó producto "${product.name}" (${product.code})`,
          module: 'inventory',
          details: `Stock: ${product.stock}, Precio: L. ${product.price.toFixed(2)}`,
        },
        activeCompanyId
      );

      showToast(`"${product.name}" guardado y sincronizado`, 'success');
    } catch (err: any) {
      console.error('Error saving product:', err);
      showToast(
        'No se pudo sincronizar en la nube (intenta guardar de nuevo): ' + (err.message || 'desconocido'),
        'error'
      );
    } finally {
      setTimeout(() => setIsSyncing(false), 400);
    }
  };

  const handleBulkSaveProducts = async (
    productsToSave: Product[],
    newSuppliers: Supplier[],
    summary: {
      createdCount: number;
      updatedCount: number;
      totalUnitsProcessed: number;
      mode: 'add' | 'replace';
      targetWarehouseId?: string;
      targetWarehouseName?: string;
    }
  ) => {
    const activeComp = companies.find(
      (c) => normalizeCompanySlug(c.slug) === normalizeCompanySlug(activeCompanyId)
    );
    const effectiveMaxProducts = activeComp?.maxProducts || storeSettings.maxProducts || 0;
    if (effectiveMaxProducts > 0 && inventory.length + summary.createdCount > effectiveMaxProducts) {
      showToast(
        `Esta carga supera el límite de tu plan (${effectiveMaxProducts} productos máx). Tienes ${inventory.length} registrados e intentas crear ${summary.createdCount} nuevos.`,
        'warning'
      );
      throw new Error('Límite de plan excedido');
    }

    setIsSyncing(true);
    try {
      const normalizedProducts = productsToSave.map((p) => ({
        ...p,
        id: getScopedDocId(p.code, activeCompanyId),
        companyId: activeCompanyId,
      }));

      // Optimistic local state & cache update
      if (newSuppliers.length > 0) {
        setSuppliers((prev) => {
          const nextSup = [...prev, ...newSuppliers];
          setCachedSuppliers(nextSup, activeCompanyId);
          return nextSup;
        });
      }

      setInventory((prev) => {
        const map = new Map<string, Product>();
        prev.forEach((p) => map.set(p.code.trim().toLowerCase(), p));
        normalizedProducts.forEach((p) => map.set(p.code.trim().toLowerCase(), p));
        const nextInv = Array.from(map.values());
        setCachedInventory(nextInv, Date.now(), activeCompanyId);
        return nextInv;
      });

      await bulkSaveProductsToFirestore(normalizedProducts, newSuppliers, activeCompanyId);
      setLastSyncTime(new Date());

      const whLabel = summary.targetWarehouseName
        ? ` en Bodega: "${summary.targetWarehouseName}"`
        : '';

      logActivityInFirestore(
        {
          companyId: activeCompanyId,
          userName: userSession?.userName || 'Usuario',
          userRole: userSession?.role || 'admin',
          action: `Carga masiva Excel (${productsToSave.length} artículos procesados)${whLabel}`,
          module: 'inventory',
          details: `Bodega Destino: ${summary.targetWarehouseName || 'Tienda Principal'} | Nuevos: ${
            summary.createdCount
          }, Actualizados: ${summary.updatedCount}, Modo: ${
            summary.mode === 'add' ? 'Sumar al stock' : 'Reemplazar stock'
          }`,
        },
        activeCompanyId
      );

      showToast(
        `¡Carga masiva exitosa${whLabel}! ${summary.createdCount} nuevos y ${summary.updatedCount} actualizados en Firebase.`,
        'success'
      );
    } catch (err: any) {
      console.error('Error in bulk save:', err);
      showToast('Error en carga masiva: ' + (err.message || 'desconocido'), 'error');
      throw err;
    } finally {
      setTimeout(() => setIsSyncing(false), 400);
    }
  };

  const handleDeleteProduct = async (id: string) => {
    setIsSyncing(true);
    try {
      const cleanTargetId = (id || '').trim();
      const itemToDelete = inventory.find(
        (p) => p.id === cleanTargetId || p.code.toLowerCase() === cleanTargetId.toLowerCase()
      );
      const code = itemToDelete?.code || (id.includes('__') ? id.split('__').slice(1).join('__') : id);

      // Record tombstone BEFORE updating cache so setCachedInventory does not resurrect deleted item from upserts
      recordLocalProductDelete(cleanTargetId, code, activeCompanyId);

      setInventory((prev) => {
        const next = prev.filter(
          (p) =>
            p.id !== cleanTargetId &&
            (!code || p.code.toLowerCase() !== code.toLowerCase())
        );
        setCachedInventory(next, Date.now(), activeCompanyId);
        return next;
      });

      await deleteProductFromFirestore(cleanTargetId, code, activeCompanyId);
      setLastSyncTime(new Date());

      logActivityInFirestore(
        {
          companyId: activeCompanyId,
          userName: userSession?.userName || 'Usuario',
          userRole: userSession?.role || 'admin',
          action: `Eliminó el producto "${itemToDelete?.name || id}" (${code || ''})`,
          module: 'inventory',
        },
        activeCompanyId
      );

      showToast('Artículo eliminado correctamente', 'info');
    } catch (err: any) {
      console.error('Error deleting product:', err);
      showToast('Error al eliminar: ' + (err.message || 'desconocido'), 'error');
    } finally {
      setTimeout(() => setIsSyncing(false), 400);
    }
  };

  // Supplier Handlers
  const handleSaveSupplier = async (supplier: Supplier, oldName?: string) => {
    setIsSyncing(true);
    try {
      const enrichedSupplier: Supplier = { ...supplier, companyId: activeCompanyId };
      setSuppliers((prev) => {
        const index = prev.findIndex((s) => s.id === enrichedSupplier.id);
        const next =
          index >= 0 ? prev.map((s, i) => (i === index ? enrichedSupplier : s)) : [...prev, enrichedSupplier];
        setCachedSuppliers(next, activeCompanyId);
        return next;
      });

      if (oldName && oldName !== enrichedSupplier.name) {
        setInventory((prev) => {
          const nextInv = prev.map((item) =>
            item.supplier === oldName ? { ...item, supplier: enrichedSupplier.name.trim() } : item
          );
          setCachedInventory(nextInv, Date.now(), activeCompanyId);
          return nextInv;
        });
      }

      await saveSupplierToFirestore(enrichedSupplier, oldName, inventory, activeCompanyId);
      setLastSyncTime(new Date());

      logActivityInFirestore(
        {
          companyId: activeCompanyId,
          userName: userSession?.userName || 'Usuario',
          userRole: userSession?.role || 'collaborator',
          action: `Guardó proveedor "${enrichedSupplier.name}"`,
          module: 'suppliers',
        },
        activeCompanyId
      );

      showToast('Proveedor guardado y sincronizado', 'success');
    } catch (err: any) {
      console.error('Error saving supplier:', err);
      showToast('Error al guardar proveedor: ' + (err.message || 'desconocido'), 'error');
    } finally {
      setTimeout(() => setIsSyncing(false), 400);
    }
  };

  const handleDeleteSupplier = async (id: string) => {
    setIsSyncing(true);
    try {
      const supToDelete = suppliers.find((s) => s.id === id);
      setSuppliers((prev) => {
        const next = prev.filter((s) => s.id !== id);
        setCachedSuppliers(next, activeCompanyId);
        return next;
      });
      await deleteSupplierFromFirestore(id, supToDelete?.name, activeCompanyId);
      setLastSyncTime(new Date());

      logActivityInFirestore(
        {
          companyId: activeCompanyId,
          userName: userSession?.userName || 'Usuario',
          userRole: userSession?.role || 'admin',
          action: `Eliminó el proveedor "${supToDelete?.name || id}"`,
          module: 'suppliers',
        },
        activeCompanyId
      );

      showToast('Proveedor eliminado', 'info');
    } catch (err: any) {
      console.error('Error deleting supplier:', err);
      showToast('Error al eliminar proveedor: ' + (err.message || 'desconocido'), 'error');
    } finally {
      setTimeout(() => setIsSyncing(false), 400);
    }
  };

  // Audit Changes
  const handleApplyAuditChanges = async (
    updatedInventory: Product[],
    historyRecord: AuditHistoryRecord,
    auditedCodes?: string[]
  ) => {
    setIsSyncing(true);
    try {
      setInventory(updatedInventory);
      setCachedInventory(updatedInventory, Date.now(), activeCompanyId);
      setAuditHistory((prev) => {
        const next = [...prev, historyRecord];
        setCachedAuditHistory(next, activeCompanyId);
        return next;
      });

      await applyAuditChangesToFirestore(updatedInventory, historyRecord, auditedCodes, activeCompanyId);
      setLastSyncTime(new Date());

      logActivityInFirestore(
        {
          companyId: activeCompanyId,
          userName: userSession?.userName || 'Usuario',
          userRole: userSession?.role || 'collaborator',
          action: `Aplicó auditoría de stock (${historyRecord.scope || 'General'})`,
          module: 'audit',
          details: `Coincidencias: ${historyRecord.match}, Faltantes: ${historyRecord.missing}, Sobrantes: ${historyRecord.extra}`,
        },
        activeCompanyId
      );

      showToast('¡Ajustes de inventario de auditoría aplicados correctamente!', 'success');
    } catch (err: any) {
      console.error('Error applying audit changes:', err);
      showToast('Error al sincronizar auditoría: ' + (err.message || 'desconocido'), 'error');
    } finally {
      setTimeout(() => setIsSyncing(false), 400);
    }
  };

  const handleFilterInventoryByCode = (code: string) => {
    setInventorySearchQuery(code);
    handleTabChange('inventory');
  };

  // Sales Handlers (Direct local stock deduction + cache update, idempotent against onSnapshot races)
  const handleRecordSale = async (saleData: Omit<SaleRecord, 'id'>) => {
    setIsSyncing(true);
    try {
      const activeCashier = resolveInvoiceIssuerName(
        saleData.cashier || userSession?.userName,
        storeSettings.invoiceTemplate?.defaultIssuerName,
        userSession?.userName || 'Administrador'
      );
      const activeCashierRole =
        userSession?.role ||
        saleData.cashierRole ||
        (activeCashier.toLowerCase().includes('admin') ? 'admin' : 'collaborator');
      const payload = {
        ...saleData,
        cashier: activeCashier,
        cashierRole: activeCashierRole,
        cashierUserId:
          saleData.cashierUserId ||
          (userSession?.role === 'collaborator' ? userSession.userId : undefined),
        cashierUsername:
          saleData.cashierUsername ||
          (userSession?.role === 'collaborator' ? userSession.username : undefined),
      };

      // Pre-compute target updated products from the pre-await inventory snapshot so onSnapshot cannot double-deduct
      const baseInventory = inventory;
      const workingByCode = new Map<string, Product>();
      baseInventory.forEach((p) => workingByCode.set(p.code.trim().toLowerCase(), p));
      const updatedByCode = new Map<string, Product>();
      const updatedById = new Map<string, Product>();
      const nowStockTs = Date.now();

      if (!saleData.skipInventoryDeduction && !saleData.isHistoricalPreApp) {
        for (const soldItem of saleData.items || []) {
          const currentProd = findMatchingInventoryProductForSaleItem(
            baseInventory,
            soldItem,
            activeCompanyId,
            workingByCode
          );
          if (!currentProd) continue;

          const canonicalKey = currentProd.code.trim().toLowerCase();
          const itemTargetWhId = soldItem.warehouseId || saleData.warehouseId;
          const { newStock, newWarehouseStocks } = applyWarehouseStockDelta(
            currentProd,
            -(Number(soldItem.quantity) || 1),
            itemTargetWhId,
            warehousesData.warehouses
          );
          const newColorStocks = applyColorStockDelta(
            currentProd,
            soldItem.selectedColor,
            -(Number(soldItem.quantity) || 1)
          );
          const updatedProd: Product = {
            ...currentProd,
            stock: newStock,
            ...(newWarehouseStocks ? { warehouseStocks: newWarehouseStocks } : {}),
            ...(newColorStocks ? { colorStocks: newColorStocks } : {}),
            updatedAt: nowStockTs,
          };
          workingByCode.set(canonicalKey, updatedProd);
          updatedByCode.set(canonicalKey, updatedProd);
          if (updatedProd.id) {
            updatedById.set(updatedProd.id, updatedProd);
          }
        }
      }

      if (updatedByCode.size > 0) {
        updatedByCode.forEach((updatedProd) => {
          recordLocalProductSave(updatedProd, updatedProd.code, activeCompanyId);
        });

        // Update local inventory stock & warehouseStocks & cache IMMEDIATELY before awaiting network
        setInventory((prev) => {
          const nextInv = prev.map((prod) => {
            const key = prod.code.trim().toLowerCase();
            return updatedByCode.get(key) || (prod.id ? updatedById.get(prod.id) : undefined) || prod;
          });
          setCachedInventory(nextInv, nowStockTs, activeCompanyId);
          return nextInv;
        });
      }

      const recorded = await recordSaleInFirestore(payload, baseInventory, activeCompanyId);

      if (updatedByCode.size > 0) {
        setInventory((prev) => {
          const nextInv = prev.map((prod) => {
            const key = prod.code.trim().toLowerCase();
            return updatedByCode.get(key) || (prod.id ? updatedById.get(prod.id) : undefined) || prod;
          });
          setCachedInventory(nextInv, Date.now(), activeCompanyId);
          return nextInv;
        });
      }

      // Prepend sale to local sales state & cache (deduplicated with real-time listener)
      setSales((prev) => {
        const nextSales = [recorded, ...prev.filter((s) => s.id !== recorded.id)];
        setCachedSales(nextSales, activeCompanyId);
        return nextSales;
      });

      setLastSyncTime(new Date());

      logActivityInFirestore({
        userName: activeCashier,
        userRole: userSession?.role || 'collaborator',
        action: `Registró Venta N° ${saleData.saleNumber} (${saleData.totalItems} ítems)${saleData.warehouseName ? ` desde ${saleData.warehouseName}` : ''}`,
        module: 'sales',
        details: `Total: L. ${saleData.total.toFixed(2)} (${saleData.paymentMethod.toUpperCase()}) - Cliente: ${saleData.customerName || 'Consumidor Final'}${saleData.warehouseName ? ` - Bodega: ${saleData.warehouseName}` : ''}`,
      }, activeCompanyId);

      return recorded;
    } finally {
      setIsSyncing(false);
    }
  };

  const handleCancelSale = async (sale: SaleRecord) => {
    setIsSyncing(true);
    try {
      // Pre-compute restored stock unless sale skipped inventory deduction (e.g. pre-app historical account)
      const baseInventory = inventory;
      const workingByCode = new Map<string, Product>();
      baseInventory.forEach((p) => workingByCode.set(p.code.trim().toLowerCase(), p));
      const updatedByCode = new Map<string, Product>();

      const nowCancelTs = Date.now();
      if (!sale.skipInventoryDeduction && !sale.isHistoricalPreApp) {
        for (const soldItem of sale.items || []) {
          const currentProd = findMatchingInventoryProductForSaleItem(
            baseInventory,
            soldItem,
            activeCompanyId,
            workingByCode
          );
          if (!currentProd) continue;

          const canonicalKey = currentProd.code.trim().toLowerCase();
          const itemTargetWhId = soldItem.warehouseId || sale.warehouseId;
          const { newStock, newWarehouseStocks } = applyWarehouseStockDelta(
            currentProd,
            Number(soldItem.quantity) || 1,
            itemTargetWhId,
            warehousesData.warehouses
          );
          const newColorStocks = applyColorStockDelta(
            currentProd,
            soldItem.selectedColor,
            Number(soldItem.quantity) || 1
          );
          const updatedProd: Product = {
            ...currentProd,
            stock: newStock,
            ...(newWarehouseStocks ? { warehouseStocks: newWarehouseStocks } : {}),
            ...(newColorStocks ? { colorStocks: newColorStocks } : {}),
            updatedAt: nowCancelTs,
          };
          workingByCode.set(canonicalKey, updatedProd);
          updatedByCode.set(canonicalKey, updatedProd);
        }
      }

      if (updatedByCode.size > 0) {
        updatedByCode.forEach((updatedProd) => {
          recordLocalProductSave(updatedProd, updatedProd.code, activeCompanyId);
        });
        setInventory((prev) => {
          const nextInv = prev.map((prod) => {
            const key = prod.code.trim().toLowerCase();
            return updatedByCode.get(key) || prod;
          });
          setCachedInventory(nextInv, nowCancelTs, activeCompanyId);
          return nextInv;
        });
      }

      await cancelSaleInFirestore(sale, baseInventory, activeCompanyId);

      if (updatedByCode.size > 0) {
        updatedByCode.forEach((updatedProd) => {
          pushProductSaveToBackendHub(updatedProd, updatedProd.code, activeCompanyId).catch(() => {});
        });
      }

      setSales((prev) => {
        const nextSales = prev.map((s) => (s.id === sale.id ? { ...s, status: 'cancelled' as const } : s));
        setCachedSales(nextSales, activeCompanyId);
        return nextSales;
      });

      setLastSyncTime(new Date());

      logActivityInFirestore({
        userName: userSession?.userName || 'Usuario',
        userRole: userSession?.role || 'admin',
        action: `Anuló la Venta N° ${sale.saleNumber}`,
        module: 'sales',
        details: `Total devuelto al stock: L. ${sale.total.toFixed(2)}${sale.warehouseName ? ` (${sale.warehouseName})` : ''}`,
      }, activeCompanyId);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleDeleteSale = async (sale: SaleRecord) => {
    if (userSession && userSession.role !== 'admin') {
      showToast('Solo el Administrador puede eliminar cuentas por cobrar.', 'error');
      return;
    }
    setIsSyncing(true);
    try {
      const baseInventory = inventory;
      const workingByCode = new Map<string, Product>();
      baseInventory.forEach((p) => workingByCode.set(p.code.trim().toLowerCase(), p));
      const updatedByCode = new Map<string, Product>();

      const nowDelTs = Date.now();
      if (sale.status !== 'cancelled' && !sale.skipInventoryDeduction && !sale.isHistoricalPreApp) {
        for (const soldItem of sale.items || []) {
          const currentProd = findMatchingInventoryProductForSaleItem(
            baseInventory,
            soldItem,
            activeCompanyId,
            workingByCode
          );
          if (!currentProd) continue;

          const canonicalKey = currentProd.code.trim().toLowerCase();
          const itemTargetWhId = soldItem.warehouseId || sale.warehouseId;
          const { newStock, newWarehouseStocks } = applyWarehouseStockDelta(
            currentProd,
            Number(soldItem.quantity) || 1,
            itemTargetWhId,
            warehousesData.warehouses
          );
          const newColorStocks = applyColorStockDelta(
            currentProd,
            soldItem.selectedColor,
            Number(soldItem.quantity) || 1
          );
          const updatedProd: Product = {
            ...currentProd,
            stock: newStock,
            ...(newWarehouseStocks ? { warehouseStocks: newWarehouseStocks } : {}),
            ...(newColorStocks ? { colorStocks: newColorStocks } : {}),
            updatedAt: nowDelTs,
          };
          workingByCode.set(canonicalKey, updatedProd);
          updatedByCode.set(canonicalKey, updatedProd);
        }
      }

      if (updatedByCode.size > 0) {
        updatedByCode.forEach((updatedProd) => {
          recordLocalProductSave(updatedProd, updatedProd.code, activeCompanyId);
        });

        setInventory((prev) => {
          const nextInv = prev.map((prod) => {
            const key = prod.code.trim().toLowerCase();
            return updatedByCode.get(key) || prod;
          });
          setCachedInventory(nextInv, nowDelTs, activeCompanyId);
          return nextInv;
        });
      }

      await deleteSaleAccountInFirestore(sale, baseInventory, activeCompanyId);

      if (updatedByCode.size > 0) {
        updatedByCode.forEach((updatedProd) => {
          pushProductSaveToBackendHub(updatedProd, updatedProd.code, activeCompanyId).catch(() => {});
        });
      }

      setSales((prev) => {
        const nextSales = prev.filter((s) => s.id !== sale.id);
        setCachedSales(nextSales, activeCompanyId);
        return nextSales;
      });

      if (
        posFinanceData.creditAccountControls?.[sale.id] ||
        (posFinanceData.routeCollectorAlerts || []).some((a) => a.saleId === sale.id)
      ) {
        const nextControls = { ...(posFinanceData.creditAccountControls || {}) };
        delete nextControls[sale.id];
        const nextAlerts = (posFinanceData.routeCollectorAlerts || []).filter(
          (a) => a.saleId !== sale.id
        );
        await handleSavePOSFinanceData({
          ...posFinanceData,
          creditAccountControls: nextControls,
          routeCollectorAlerts: nextAlerts,
          updatedAt: Date.now(),
        });
      }

      setLastSyncTime(new Date());

      logActivityInFirestore({
        userName: userSession?.userName || 'Administrador',
        userRole: userSession?.role || 'admin',
        action: `Eliminó Cuenta/Venta N° ${sale.saleNumber}`,
        module: 'sales',
        details: `Cliente: ${sale.customerName || 'Cliente'} - Total: L. ${sale.total.toFixed(2)}`,
      }, activeCompanyId);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleUpdateSale = async (originalSale: SaleRecord, updatedSale: SaleRecord) => {
    setIsSyncing(true);
    try {
      const baseInventory = inventory;
      const savedSale = await updateSaleInFirestore(originalSale, updatedSale, baseInventory, activeCompanyId);

      // Update local inventory stock per (code, warehouseId, selectedColor) if item quantities or status changed
      const deltaByCodeAndWh = new Map<
        string,
        { codeKey: string; warehouseId?: string; selectedColor?: string; delta: number }
      >();
      const addWhDelta = (
        codeKey: string,
        whId: string | undefined,
        qtyDelta: number,
        selectedColor?: string
      ) => {
        const cleanCol = selectedColor ? selectedColor.trim() : '';
        const mapKey = `${codeKey}__${whId || '__default__'}__${cleanCol.toLowerCase()}`;
        const prev = deltaByCodeAndWh.get(mapKey);
        if (prev) {
          prev.delta += qtyDelta;
        } else {
          deltaByCodeAndWh.set(mapKey, {
            codeKey,
            warehouseId: whId,
            selectedColor: cleanCol || undefined,
            delta: qtyDelta,
          });
        }
      };

      if (
        originalSale.status !== 'cancelled' &&
        !originalSale.skipInventoryDeduction &&
        !originalSale.isHistoricalPreApp
      ) {
        for (const it of originalSale.items || []) {
          const k = it.code.trim().toLowerCase();
          if (k) {
            addWhDelta(
              k,
              it.warehouseId || originalSale.warehouseId,
              Number(it.quantity) || 0,
              it.selectedColor
            );
          }
        }
      }

      if (
        savedSale.status !== 'cancelled' &&
        !savedSale.skipInventoryDeduction &&
        !originalSale.skipInventoryDeduction &&
        !savedSale.isHistoricalPreApp &&
        !originalSale.isHistoricalPreApp
      ) {
        for (const it of savedSale.items || []) {
          const k = it.code.trim().toLowerCase();
          if (k) {
            addWhDelta(
              k,
              it.warehouseId || updatedSale.warehouseId || originalSale.warehouseId,
              -(Number(it.quantity) || 0),
              it.selectedColor
            );
          }
        }
      }

      const workingByCode = new Map<string, Product>();
      baseInventory.forEach((p) => workingByCode.set(p.code.trim().toLowerCase(), p));
      const updatedByCode = new Map<string, Product>();

      for (const entry of deltaByCodeAndWh.values()) {
        if (entry.delta === 0) continue;
        const prod = workingByCode.get(entry.codeKey);
        if (!prod) continue;
        const { newStock, newWarehouseStocks } = applyWarehouseStockDelta(
          prod,
          entry.delta,
          entry.warehouseId,
          warehousesData.warehouses
        );
        const newColorStocks = applyColorStockDelta(
          prod,
          entry.selectedColor,
          entry.delta
        );
        const updatedProd: Product = {
          ...prod,
          stock: newStock,
          ...(newWarehouseStocks ? { warehouseStocks: newWarehouseStocks } : {}),
          ...(newColorStocks ? { colorStocks: newColorStocks } : {}),
          updatedAt: Date.now(),
        };
        workingByCode.set(entry.codeKey, updatedProd);
        updatedByCode.set(entry.codeKey, updatedProd);
      }

      updatedByCode.forEach((updatedProd) => {
        recordLocalProductSave(updatedProd, updatedProd.code, activeCompanyId);
        pushProductSaveToBackendHub(updatedProd, updatedProd.code, activeCompanyId).catch(() => {});
      });

      setInventory((prev) => {
        const nextInv = prev.map((prod) => {
          const k = prod.code.trim().toLowerCase();
          return updatedByCode.get(k) || prod;
        });
        setCachedInventory(nextInv, Date.now(), activeCompanyId);
        return nextInv;
      });

      setSales((prev) => {
        const nextSales = prev.map((s) => (s.id === originalSale.id ? savedSale : s));
        setCachedSales(nextSales, activeCompanyId);
        return nextSales;
      });

      setLastSyncTime(new Date());

      logActivityInFirestore(
        {
          userName: savedSale.lastEditedBy || userSession?.userName || 'Usuario',
          userRole: userSession?.role || 'admin',
          action: `Editó la Venta N° ${savedSale.saleNumber}`,
          module: 'sales',
          details: `Cliente: ${savedSale.customerName || 'Consumidor Final'} • Total Anterior: L. ${originalSale.total.toFixed(2)} → Nuevo Total: L. ${savedSale.total.toFixed(2)}`,
        },
        activeCompanyId
      );
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSavePOSFinanceData = async (nextData: POSFinanceStoreData) => {
    setIsSyncing(true);
    try {
      const saved = await savePOSFinanceDataToFirestore(nextData, activeCompanyId);
      setPosFinanceData(saved);
      setLastSyncTime(new Date());
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSaveWarehousesData = async (nextData: StoreWarehousesData) => {
    setIsSyncing(true);
    try {
      const saved = await saveStoreWarehousesToFirestore(nextData, activeCompanyId);
      setWarehousesData(saved);
      setLastSyncTime(new Date());
    } finally {
      setIsSyncing(false);
    }
  };

  const handleBulkSaveWarehouseProducts = async (productsToSave: Product[]) => {
    setIsSyncing(true);
    try {
      const normalizedProducts = productsToSave.map((p) => ({
        ...p,
        id: getScopedDocId(p.code, activeCompanyId),
        companyId: activeCompanyId,
      }));

      setInventory((prev) => {
        const map = new Map<string, Product>();
        prev.forEach((p) => map.set(p.code.trim().toLowerCase(), p));
        normalizedProducts.forEach((p) => map.set(p.code.trim().toLowerCase(), p));
        const nextInv = Array.from(map.values());
        setCachedInventory(nextInv, Date.now(), activeCompanyId);
        return nextInv;
      });

      await bulkSaveProductsToFirestore(normalizedProducts, [], activeCompanyId);
      setLastSyncTime(new Date());
    } finally {
      setIsSyncing(false);
    }
  };

  const handleLogWarehouseActivity = (action: string, details?: string) => {
    logActivityInFirestore(
      {
        companyId: activeCompanyId,
        userName: userSession?.userName || 'Administrador',
        userRole: userSession?.role || 'admin',
        action,
        module: 'warehouses',
        details,
      },
      activeCompanyId
    );
  };

  const handleSaveRestaurantData = async (nextData: RestaurantStoreData) => {
    setIsSyncing(true);
    try {
      const saved = await saveRestaurantDataToFirestore(nextData, activeCompanyId);
      setRestaurantData(saved);
      setLastSyncTime(new Date());
      return saved;
    } finally {
      setIsSyncing(false);
    }
  };

  const handleLogRestaurantActivity = (action: string, details?: string) => {
    logActivityInFirestore(
      {
        companyId: activeCompanyId,
        userName: userSession?.userName || 'Usuario',
        userRole: userSession?.role || 'collaborator',
        action,
        module: 'restaurant',
        details,
      },
      activeCompanyId
    );
  };

  const handleSaveRechargesData = async (nextData: RechargesStoreData) => {
    setIsSyncing(true);
    try {
      const saved = await saveRechargesDataToFirestore(nextData, activeCompanyId);
      setRechargesData(saved);
      setLastSyncTime(new Date());
      return saved;
    } finally {
      setIsSyncing(false);
    }
  };

  const handleLogRechargesActivity = (action: string, details?: string) => {
    logActivityInFirestore(
      {
        companyId: activeCompanyId,
        userName: userSession?.userName || 'Usuario',
        userRole: userSession?.role || 'collaborator',
        action,
        module: 'recharges',
        details,
      },
      activeCompanyId
    );
  };

  const handleRecordCreditPayment = async (sale: SaleRecord, abone: CreditPaymentAbone) => {
    setIsSyncing(true);
    try {
      const updatedSale = await recordCreditPaymentInFirestore(sale, abone, activeCompanyId);
      setSales((prev) => {
        const nextSales = prev.map((s) => (s.id === sale.id ? updatedSale : s));
        setCachedSales(nextSales, activeCompanyId);
        return nextSales;
      });
      setLastSyncTime(new Date());

      logActivityInFirestore({
        userName: userSession?.userName || abone.receivedBy || 'Usuario',
        userRole: userSession?.role || 'collaborator',
        action: `Registró abono a Venta N° ${sale.saleNumber} (${sale.customerName || 'Cliente'})`,
        module: 'sales',
        details: `Abono: L. ${abone.amount.toFixed(2)} (${abone.paymentMethod.toUpperCase()}) - Restante: L. ${(updatedSale.balanceDue || 0).toFixed(2)}`,
      }, activeCompanyId);

      return updatedSale;
    } finally {
      setIsSyncing(false);
    }
  };

  // Supplier Purchases Handlers (Idempotent local stock addition + warehouseStocks + cache update)
  const handleRecordPurchase = async (purchaseData: Omit<PurchaseInvoice, 'id'>) => {
    setIsSyncing(true);
    try {
      const activeUser = resolveInvoiceIssuerName(
        purchaseData.receivedBy || userSession?.userName,
        storeSettings.invoiceTemplate?.defaultIssuerName,
        userSession?.userName || 'Usuario'
      );
      const payload = {
        ...purchaseData,
        receivedBy: activeUser,
      };

      const activeWhList =
        Array.isArray(warehousesData.warehouses) && warehousesData.warehouses.length > 0
          ? warehousesData.warehouses
          : getDefaultWarehousesForStore();
      const targetWhId =
        purchaseData.warehouseId ||
        (activeWhList.find((w) => w.isMainSalesFloor) || activeWhList[0])?.id ||
        'principal';

      // Capture pre-await inventory snapshot and compute deterministic updated Products ONCE
      // so that if Firestore's real-time onSnapshot fires during await recordPurchaseInFirestore,
      // setInventory will NOT add addedQty a second time!
      const baseInventory = inventory;
      const workingByCode = new Map<string, Product>();
      baseInventory.forEach((p) => workingByCode.set(p.code.trim().toLowerCase(), p));
      const updatedByCode = new Map<string, { prod: Product; oldCode?: string }>();

      purchaseData.items.forEach((item) => {
        const key = (item.code || '').trim().toLowerCase();
        if (!key) return;
        const existing =
          workingByCode.get(key) ||
          baseInventory.find((p) => p.id && item.productId && p.id === item.productId);
        const addedQty = Math.max(0, Math.round(Number(item.quantity) || 0));

        if (existing) {
          const { newStock, newWarehouseStocks } = applyWarehouseStockDelta(
            existing,
            addedQty,
            targetWhId,
            activeWhList
          );
          const updatedProd: Product = {
            ...existing,
            stock: newStock,
            ...(newWarehouseStocks ? { warehouseStocks: newWarehouseStocks } : {}),
            cost: Number(item.cost) || existing.cost,
            price: item.salePrice && item.salePrice > 0 ? Number(item.salePrice) : existing.price,
            supplier: existing.supplier || purchaseData.supplierName,
          };
          workingByCode.set(key, updatedProd);
          updatedByCode.set(key, { prod: updatedProd, oldCode: existing.code });
        } else {
          const initialWhStocks: Record<string, number> = {};
          activeWhList.forEach((w) => {
            initialWhStocks[w.id] = w.id === targetWhId ? addedQty : 0;
          });
          const newProd: Product = {
            id: getScopedDocId(item.code.trim(), activeCompanyId),
            companyId: activeCompanyId,
            code: item.code.trim(),
            name: item.name.trim(),
            category: item.category?.trim() || 'General',
            size: item.size?.trim() || '',
            supplier: purchaseData.supplierName.trim(),
            cost: Number(item.cost) || 0,
            price:
              item.salePrice && item.salePrice > 0
                ? Number(item.salePrice)
                : (Number(item.cost) || 0) * 1.35,
            stock: addedQty,
            warehouseStocks: initialWhStocks,
            img: '',
          };
          workingByCode.set(key, newProd);
          updatedByCode.set(key, { prod: newProd, oldCode: undefined });
        }
      });

      const recorded = await recordPurchaseInFirestore(payload, baseInventory, activeCompanyId);

      // Record in local pending cache and push to Backend Hub ONCE with the deterministic product values
      updatedByCode.forEach(({ prod, oldCode }) => {
        recordLocalProductSave(prod, oldCode, activeCompanyId);
        pushProductSaveToBackendHub(prod, oldCode, activeCompanyId).catch(() => {});
      });

      setInventory((prev) => {
        const map = new Map<string, Product>();
        prev.forEach((p) => map.set(p.code.trim().toLowerCase(), p));
        updatedByCode.forEach(({ prod }, key) => {
          map.set(key, prod);
        });
        const nextInv = Array.from(map.values());
        setCachedInventory(nextInv, Date.now(), activeCompanyId);
        return nextInv;
      });

      setPurchases((prev) => {
        const nextPurchases = [recorded, ...prev.filter((p) => p.id !== recorded.id)];
        setCachedPurchases(nextPurchases, activeCompanyId);
        return nextPurchases;
      });

      setLastSyncTime(new Date());

      logActivityInFirestore(
        {
          companyId: activeCompanyId,
          userName: activeUser,
          userRole: userSession?.role || 'collaborator',
          action: `Registró compra/factura N° ${purchaseData.invoiceNumber} de ${purchaseData.supplierName}${purchaseData.warehouseName ? ` ➔ Bodega: ${purchaseData.warehouseName}` : ''}`,
          module: 'purchases',
          details: `Bodega Destino: ${purchaseData.warehouseName || 'Principal'} | Total: L. ${purchaseData.total.toFixed(2)} (${purchaseData.totalItems} ítems agregados a stock)`,
        },
        activeCompanyId
      );

      return recorded;
    } finally {
      setIsSyncing(false);
    }
  };

  const handleCancelPurchase = async (purchase: PurchaseInvoice) => {
    setIsSyncing(true);
    try {
      const activeWhList =
        Array.isArray(warehousesData.warehouses) && warehousesData.warehouses.length > 0
          ? warehousesData.warehouses
          : getDefaultWarehousesForStore();
      const targetWhId =
        purchase.warehouseId ||
        (activeWhList.find((w) => w.isMainSalesFloor) || activeWhList[0])?.id ||
        'principal';

      const baseInventory = inventory;
      const workingByCode = new Map<string, Product>();
      baseInventory.forEach((p) => workingByCode.set(p.code.trim().toLowerCase(), p));
      const updatedByCode = new Map<string, Product>();

      for (const purchasedItem of purchase.items || []) {
        const key = (purchasedItem.code || '').trim().toLowerCase();
        if (!key) continue;
        const currentProd =
          workingByCode.get(key) ||
          baseInventory.find((p) => p.id && purchasedItem.productId && p.id === purchasedItem.productId);
        if (!currentProd) continue;

        const deductQty = Math.max(0, Math.round(Number(purchasedItem.quantity) || 0));
        const { newStock, newWarehouseStocks } = applyWarehouseStockDelta(
          currentProd,
          -deductQty,
          targetWhId,
          activeWhList
        );
        const updatedProd: Product = {
          ...currentProd,
          stock: newStock,
          ...(newWarehouseStocks ? { warehouseStocks: newWarehouseStocks } : {}),
        };
        workingByCode.set(key, updatedProd);
        updatedByCode.set(key, updatedProd);
      }

      await cancelPurchaseInFirestore(purchase, baseInventory, activeCompanyId);

      updatedByCode.forEach((updatedProd) => {
        recordLocalProductSave(updatedProd, updatedProd.code, activeCompanyId);
        pushProductSaveToBackendHub(updatedProd, updatedProd.code, activeCompanyId).catch(() => {});
      });

      setInventory((prev) => {
        const nextInv = prev.map((prod) => {
          const key = prod.code.trim().toLowerCase();
          return updatedByCode.get(key) || prod;
        });
        setCachedInventory(nextInv, Date.now(), activeCompanyId);
        return nextInv;
      });

      setPurchases((prev) => {
        const nextPurchases = prev.map((p) =>
          p.id === purchase.id ? { ...p, status: 'cancelled' as const } : p
        );
        setCachedPurchases(nextPurchases, activeCompanyId);
        return nextPurchases;
      });

      setLastSyncTime(new Date());

      logActivityInFirestore(
        {
          companyId: activeCompanyId,
          userName: userSession?.userName || 'Usuario',
          userRole: userSession?.role || 'admin',
          action: `Anuló la factura de compra N° ${purchase.invoiceNumber}${purchase.warehouseName ? ` (${purchase.warehouseName})` : ''}`,
          module: 'purchases',
        },
        activeCompanyId
      );
    } finally {
      setIsSyncing(false);
    }
  };

  // Users & Collaborators Handlers
  const handleSaveUser = async (userPayload: UserAccount) => {
    setIsSyncing(true);
    try {
      const userId = userPayload.id || `usr_${Date.now()}`;
      const normalizedUser: UserAccount = {
        ...userPayload,
        id: userId,
        companyId: activeCompanyId,
      };

      setUsers((prev) => {
        const idx = prev.findIndex(
          (u) =>
            u.id === userId ||
            u.username.trim().toLowerCase() === normalizedUser.username.trim().toLowerCase()
        );
        const next =
          idx >= 0
            ? prev.map((u, i) => (i === idx ? normalizedUser : u))
            : [...prev, normalizedUser];
        setCachedUsers(next, activeCompanyId);
        return next;
      });

      await saveUserToFirestore(normalizedUser, activeCompanyId);
      setLastSyncTime(new Date());

      logActivityInFirestore(
        {
          userName: userSession?.userName || 'Administrador',
          userRole: 'admin',
          action: `Guardó colaborador "${userPayload.name}" (@${userPayload.username})`,
          module: 'users',
          details: `Permisos: ${userPayload.allowedTabs.join(', ')}`,
        },
        activeCompanyId
      );
    } finally {
      setIsSyncing(false);
    }
  };

  const handleDeleteUser = async (userId: string) => {
    setIsSyncing(true);
    try {
      setUsers((prev) => {
        const next = prev.filter((u) => u.id !== userId);
        setCachedUsers(next, activeCompanyId);
        return next;
      });

      await deleteUserFromFirestore(userId, activeCompanyId);
      setLastSyncTime(new Date());

      logActivityInFirestore(
        {
          userName: userSession?.userName || 'Administrador',
          userRole: 'admin',
          action: `Eliminó al colaborador con ID ${userId}`,
          module: 'users',
        },
        activeCompanyId
      );
    } finally {
      setIsSyncing(false);
    }
  };

  // Public Catalog View (?catalogo=1) or Admin Preview
  if (isPublicCatalogMode || isAdminPreviewMode) {
    return (
      <div className="fixed inset-0 w-full h-full overflow-y-auto bg-slate-50 scroll-smooth">
        {showSplash && (
          <SplashScreen
            storeSettings={storeSettings}
            companyId={activeCompanyId}
            isExiting={isSplashExiting}
            onSkip={handleSkipSplash}
            durationMs={splashDurationMs}
          />
        )}
        <Suspense
          fallback={
            <div className="w-full h-full flex items-center justify-center bg-slate-50 text-slate-500 text-sm font-bold">
              Cargando catálogo...
            </div>
          }
        >
          <PublicCatalogView
            inventory={inventory}
            storeSettings={storeSettings}
            isLoading={isInventoryLoading}
            isAdminPreview={isAdminPreviewMode}
            initialCategory={isAdminPreviewMode ? adminPreviewCategory : undefined}
            initialOnlyInStock={isAdminPreviewMode ? adminPreviewOnlyInStock : undefined}
            lazyLoadImages={catalogUsesLazyImages && !isAdminPreviewMode}
            onRetryLoad={() => {
              setIsConnecting(true);
              setCatalogReloadNonce((n) => n + 1);
            }}
            onBackToAdmin={() => {
              setIsAdminPreviewMode(false);
              setAdminPreviewCategory(null);
              setAdminPreviewOnlyInStock(false);
            }}
          />
        </Suspense>
      </div>
    );
  }

  // Official Commercial Sales & Demo Portal on Root Domain (https://miapphn.online)
  if (isSalesLandingMode) {
    return (
      <div className="fixed inset-0 w-full h-full overflow-y-auto bg-slate-950">
        {showSplash && (
          <SplashScreen
            storeSettings={storeSettings}
            companyId={activeCompanyId}
            isSaaSAdmin={false}
            isExiting={isSplashExiting}
            onSkip={handleSkipSplash}
            durationMs={splashDurationMs}
          />
        )}
        <ToastContainer toasts={toasts} onDismiss={handleDismissToast} />
        <SaaSLandingPage
          saasGlobalConfig={saasGlobalConfig}
          hasActiveSession={Boolean(isAuthenticated && userSession)}
          activeSessionLabel={
            userSession?.isSuperAdmin
              ? 'Consola SaaS'
              : userSession?.companyName || storeSettings.storeName || activeCompanyId.toUpperCase()
          }
          onResumeSession={() => {
            setIsSalesLandingMode(false);
          }}
          onEnterClientStore={(companySlug) => {
            const cleanSlug = normalizeCompanySlug(companySlug);
            setIsSaaSPortalUrl(false);
            setIsSalesLandingMode(false);
            handleSelectCompanyContext(cleanSlug);
            if (
              userSession &&
              (userSession.isStandaloneSaaS ||
                normalizeCompanySlug(userSession.companyId) !== cleanSlug)
            ) {
              setIsAuthenticated(false);
              setUserSession(null);
            }
            try {
              const url = new URL(window.location.href);
              url.searchParams.delete('ventas');
              url.searchParams.delete('landing');
              url.searchParams.delete('demo');
              url.searchParams.delete('saas');
              url.searchParams.set('empresa', cleanSlug);
              window.history.replaceState({}, '', url.toString());
            } catch {}
          }}
          onOpenClientLogin={() => {
            setIsSaaSPortalUrl(false);
            setIsSalesLandingMode(false);
            if (!userSession) {
              setIsAuthenticated(false);
            } else {
              setIsAuthenticated(true);
            }
            try {
              const url = new URL(window.location.href);
              url.searchParams.delete('ventas');
              url.searchParams.delete('landing');
              url.searchParams.delete('demo');
              url.searchParams.delete('saas');
              window.history.replaceState({}, '', url.toString());
            } catch {}
          }}
          onOpenSaaSConsole={() => {
            setIsSaaSPortalUrl(true);
            setIsSalesLandingMode(false);
            if (!userSession?.isSuperAdmin) {
              setIsAuthenticated(false);
              setUserSession(null);
            }
            try {
              const url = new URL(window.location.href);
              url.searchParams.delete('ventas');
              url.searchParams.delete('landing');
              url.searchParams.delete('demo');
              url.searchParams.delete('empresa');
              url.searchParams.set('saas', '1');
              window.history.replaceState({}, '', url.toString());
            } catch {}
          }}
          showToast={showToast}
        />
      </div>
    );
  }

  // Login Screen if not authenticated
  if (!isAuthenticated || !userSession) {
    return (
      <div className="fixed inset-0 w-full h-full overflow-y-auto overscroll-contain bg-slate-950 pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]">
        {showSplash && (
          <SplashScreen
            storeSettings={storeSettings}
            companyId={activeCompanyId}
            isSaaSAdmin={isSaaSPortalUrl}
            isExiting={isSplashExiting}
            onSkip={handleSkipSplash}
            durationMs={splashDurationMs}
          />
        )}
        <ToastContainer toasts={toasts} onDismiss={handleDismissToast} />
        <LoginView
          storeSettings={storeSettings}
          users={users}
          companies={companies}
          activeCompanyId={activeCompanyId}
          isSaaSPortalMode={isSaaSPortalUrl}
          onSelectCompany={handleSelectCompanyContext}
          onLoginSuccess={handleLoginSuccess}
          onBackToLanding={() => {
            setIsSaaSPortalUrl(false);
            setIsSalesLandingMode(true);
          }}
        />
      </div>
    );
  }

  const isSuperAdminSession = Boolean(
    userSession.role === 'admin' && userSession.isSuperAdmin === true
  );

  const activeCompanyTenant = companies.find(
    (c) => normalizeCompanySlug(c.slug) === normalizeCompanySlug(activeCompanyId)
  );

  // Compute Upcoming Subscription Expiry & Auto-Suspension after Grace Period for this Store
  const daysUntilBilling = getDaysUntilBilling(activeCompanyTenant?.nextBillingDate);
  const warningDaysThreshold = saasGlobalConfig.expiryWarningDays || 5;
  const gracePeriodDays = saasGlobalConfig.gracePeriodDays ?? 3;
  const isAutoSuspendEnabled = saasGlobalConfig.autoSuspendOverdue !== false;

  const isAutoSuspendedByGrace = Boolean(
    isAutoSuspendEnabled &&
      activeCompanyTenant &&
      activeCompanyTenant.autoSuspend !== false &&
      activeCompanyTenant.slug !== 'gosen' &&
      activeCompanyTenant.plan !== 'vitalicio' &&
      daysUntilBilling !== null &&
      daysUntilBilling < -gracePeriodDays
  );

  const handleSendPaymentVoucherToSaaSAdmin = () => {
    const storeTitle = storeSettings.storeName || activeCompanyTenant?.name || activeCompanyId;
    const amountStr = Number(activeCompanyTenant?.price || 0).toLocaleString('es-HN', {
      minimumFractionDigits: 2,
    });
    const dueStr = formatShortDateEs(activeCompanyTenant?.nextBillingDate);
    const msg =
      `👋 Hola Administrador SaaS, envío el comprobante de pago de renovación para nuestra tienda:\n\n` +
      `• *Tienda:* ${storeTitle} (Código: \`${activeCompanyId}\`)\n` +
      `• *Fecha de Corte:* ${dueStr}\n` +
      `• *Monto del Plan:* L. ${amountStr}\n\n` +
      `Adjunto imagen del comprobante para actualizar nuestra fecha de corte y reactivar el servicio. ¡Gracias!`;

    const cleanPhone = (saasGlobalConfig.saasAdminPhone || '').replace(/\D/g, '');
    const waUrl = cleanPhone
      ? `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encodeURIComponent(msg)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  // REAL-TIME MORA LOCK SCREEN: If a client is in arrears ('suspended' or past grace period) and is NOT the SaaS Super-Admin, block the app immediately!
  if (
    !isSuperAdminSession &&
    activeCompanyTenant &&
    (activeCompanyTenant.status === 'suspended' || isAutoSuspendedByGrace)
  ) {
    const saasBanks = saasGlobalConfig.bankAccounts || [];
    return (
      <div className="fixed inset-0 w-full h-full bg-slate-950 text-white flex flex-col items-center justify-center p-4 sm:p-6 overflow-y-auto select-none z-[999]">
        <ToastContainer toasts={toasts} onDismiss={handleDismissToast} />
        <div className="w-full max-w-lg bg-slate-900 border border-rose-500/40 rounded-3xl p-5 sm:p-7 shadow-2xl text-center space-y-4 my-auto">
          <div className="w-14 h-14 rounded-2xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400 mx-auto">
            <Lock className="w-7 h-7" />
          </div>

          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/20 border border-rose-500/30 text-rose-300 text-[11px] font-black uppercase tracking-wider">
              <AlertTriangle className="w-3.5 h-3.5" /> Cuenta en Mora • Acceso Deshabilitado
            </span>
            <h1 className="text-xl sm:text-2xl font-black text-white">
              {activeCompanyTenant.name}
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              El servicio de tu aplicación se encuentra temporalmente{' '}
              <strong>suspendido por mora o pago pendiente de renovación</strong>.
            </p>
            <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-500/30 text-xs text-rose-200 font-semibold">
              {activeCompanyTenant.moraReason ||
                (isAutoSuspendedByGrace
                  ? `Corte automático: Fecha de pago vencida (${formatShortDateEs(
                      activeCompanyTenant.nextBillingDate
                    )})`
                  : 'Renovación pendiente de pago')}
              {activeCompanyTenant.price > 0 && (
                <span className="block mt-1 text-emerald-300 font-black">
                  Cuota de Renovación: L.{' '}
                  {Number(activeCompanyTenant.price).toLocaleString('es-HN', {
                    minimumFractionDigits: 2,
                  })}
                </span>
              )}
            </div>
          </div>

          {/* SaaS Owner Bank Accounts for Immediate Transfer */}
          {saasBanks.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-slate-950/90 border border-emerald-500/30 text-left space-y-2">
              <div className="text-[11px] font-black uppercase tracking-wider text-emerald-400">
                💳 Cuentas Autorizadas para Realizar tu Pago:
              </div>
              <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                {saasBanks.map((bank) => (
                  <div
                    key={bank.id}
                    className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-black text-white truncate">
                        {bank.bankName}{' '}
                        <span className="text-[10px] font-bold text-slate-400">
                          ({bank.accountType})
                        </span>
                      </div>
                      <div className="font-mono font-black text-emerald-400 text-xs">
                        {bank.accountNumber}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate">
                        Titular: {bank.holderName}
                        {bank.identidadOrRtn ? ` • ${bank.identidadOrRtn}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(bank.accountNumber);
                        showToast(`Cuenta ${bank.accountNumber} copiada`, 'success');
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 font-extrabold text-[10px] shrink-0 cursor-pointer"
                    >
                      Copiar N°
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="p-3 rounded-2xl bg-slate-950/80 border border-slate-800 text-xs text-slate-400 space-y-1 text-left">
            <p className="font-bold text-slate-200">✅ Tu información está 100% segura</p>
            <p>
              Todo tu inventario, ventas y configuraciones están resguardados. Envía tu comprobante de pago por WhatsApp para reactivar tu cuenta al instante.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={handleSendPaymentVoucherToSaaSAdmin}
              className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs sm:text-sm transition-all cursor-pointer flex items-center justify-center gap-2 shadow-lg"
            >
              <WhatsAppIcon className="w-4 h-4" />
              <span>Enviar Comprobante por WhatsApp</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-extrabold text-xs sm:text-sm transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              <span>Salir</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // STANDALONE SAAS SUPER-ADMIN PORTAL (Completely separate from Tienda Gosén and other stores)
  if (isSuperAdminSession && userSession.isStandaloneSaaS !== false) {
    return (
      <div className="fixed inset-0 w-full h-full flex flex-col overflow-hidden bg-slate-100 text-slate-800">
        {showSplash && (
          <SplashScreen
            storeSettings={storeSettings}
            companyId={activeCompanyId}
            isSaaSAdmin={true}
            isExiting={isSplashExiting}
            welcomeUser={splashWelcomeUser}
            welcomeRole={splashWelcomeRole}
            onSkip={handleSkipSplash}
            durationMs={splashDurationMs}
          />
        )}
        <ToastContainer toasts={toasts} onDismiss={handleDismissToast} />
        <Suspense
          fallback={
            <div className="w-full h-full flex items-center justify-center bg-slate-950 text-emerald-400 text-sm font-bold">
              Cargando Consola Central SaaS...
            </div>
          }
        >
          <CompaniesSaaSView
            companies={companies}
            activeCompanyId={activeCompanyId}
            saasGlobalConfig={saasGlobalConfig}
            onSaveCompany={handleSaveCompany}
            onDeleteCompany={handleDeleteCompany}
            onSwitchCompany={handleSwitchCompanyWorkspace}
            onSaveSaaSGlobalConfig={handleSaveSaaSGlobalConfig}
            onLogout={handleLogout}
            onRefreshCompanies={async () => {
              const fresh = await fetchCompaniesOnce(true);
              setCompanies(fresh);
              showToast('Lista de clientes sincronizada desde la nube', 'success');
            }}
            onOpenSalesLanding={() => setIsSalesLandingMode(true)}
            isStandalonePortal={true}
            showToast={showToast}
          />
        </Suspense>
      </div>
    );
  }

  // Compute SaaS-level allowed modules and plan limits for the active client company
  const rawCompanyAllowedModules: ActiveTab[] =
    activeCompanyTenant?.allowedModules && activeCompanyTenant.allowedModules.length > 0
      ? activeCompanyTenant.allowedModules
      : storeSettings.allowedModules && storeSettings.allowedModules.length > 0
      ? storeSettings.allowedModules
      : ALL_COMPANY_MODULES;

  const isOnlineSalesDisabledForCompany =
    activeCompanyTenant?.enableOnlineSales === false ||
    storeSettings.enableOnlineSales === false ||
    (activeCompanyTenant?.allowedModules &&
      activeCompanyTenant.allowedModules.length > 0 &&
      !activeCompanyTenant.allowedModules.includes('online-sales')) ||
    (storeSettings.allowedModules &&
      storeSettings.allowedModules.length > 0 &&
      !storeSettings.allowedModules.includes('online-sales'));

  const effectiveRestaurantFlag =
    activeCompanyTenant?.enableRestaurantModule !== undefined
      ? activeCompanyTenant.enableRestaurantModule
      : storeSettings.enableRestaurantModule;

  const effectiveRechargesFlag =
    activeCompanyTenant?.enableRechargesModule !== undefined
      ? activeCompanyTenant.enableRechargesModule
      : storeSettings.enableRechargesModule;

  const companyAllowedModules: ActiveTab[] = resolveCompanyAllowedModules(
    rawCompanyAllowedModules,
    {
      enableOnlineSales: !isOnlineSalesDisabledForCompany,
      enableRestaurantModule: effectiveRestaurantFlag,
      enableRechargesModule: effectiveRechargesFlag,
    }
  );

  const companyMaxProducts: number =
    activeCompanyTenant?.maxProducts ?? storeSettings.maxProducts ?? 0;
  const companyMaxUsers: number =
    activeCompanyTenant?.maxUsers ?? storeSettings.maxUsers ?? 0;

  const showExpiryWarningBanner =
    !expiryBannerDismissedToday &&
    activeCompanyTenant &&
    activeCompanyTenant.plan !== 'vitalicio' &&
    daysUntilBilling !== null &&
    daysUntilBilling <= warningDaysThreshold;

  // Compute Active SaaS Announcements targeting 'all' or this specific store
  const visibleAnnouncements = (saasGlobalConfig.announcements || []).filter(
    (ann) =>
      ann.isActive &&
      (ann.targetCompanySlug === 'all' ||
        normalizeCompanySlug(ann.targetCompanySlug) === normalizeCompanySlug(activeCompanyId)) &&
      !dismissedAnnouncements.includes(ann.id)
  );
  const visibleBannerAnnouncements = visibleAnnouncements.filter(
    (ann) => ann.displayMode !== 'animated-modal'
  );
  const manualOpenAnnouncement = manualOpenAnnouncementId
    ? (saasGlobalConfig.announcements || []).find((a) => a.id === manualOpenAnnouncementId) || null
    : null;
  const activeAnimatedAnnouncement =
    manualOpenAnnouncement ||
    (!isSuperAdminSession && !showSplash
      ? visibleAnnouncements.find(
          (ann) =>
            ann.displayMode === 'animated-modal' &&
            !sessionSnoozedAnnouncements.includes(ann.id)
        ) || null
      : null);

  const isCurrentUserRouteCollector = isCollaboratorRouteCollector(
    userSession,
    users,
    posFinanceData
  );

  // Filter navigation & bottom nav items based on SaaS company permissions + collaborator allowedTabs
  const baseRoleTabs: ActiveTab[] =
    userSession.role === 'admin'
      ? ALL_COMPANY_MODULES
      : (() => {
          const rawTabs = userSession.allowedTabs || ['sales', 'inventory', 'price-checker'];
          if (isCurrentUserRouteCollector && !rawTabs.includes('sales')) {
            return ['sales', ...rawTabs] as ActiveTab[];
          }
          return rawTabs;
        })();

  const allowedTabsList: ActiveTab[] = isSuperAdminSession
    ? companyAllowedModules
    : baseRoleTabs.filter((tab) => companyAllowedModules.includes(tab));

  const storeHasCreditCalculator = isStoreCreditCalculatorEnabled(storeSettings, activeCompanyTenant);
  const matchedCollabForCreditCalc =
    userSession.role === 'admin'
      ? undefined
      : users.find(
          (u) =>
            (userSession.userId && u.id === userSession.userId) ||
            (userSession.username &&
              u.username.trim().toLowerCase() === userSession.username.trim().toLowerCase())
        );
  const canUsePriceCheckerCreditCalc = Boolean(
    storeHasCreditCalculator &&
      (isSuperAdminSession ||
        userSession.role === 'admin' ||
        matchedCollabForCreditCalc?.salesPermissions?.canUseCreditCalculator ||
        userSession.salesPermissions?.canUseCreditCalculator)
  );
  const canViewPriceCheckerCost = Boolean(
    isSuperAdminSession ||
      userSession.role === 'admin' ||
      matchedCollabForCreditCalc?.salesPermissions?.canViewPriceCheckerCost ||
      userSession.salesPermissions?.canViewPriceCheckerCost
  );

  // If the current activeTab was disabled by the SaaS Administrator, switch to the first allowed module
  const activeTabToRender: ActiveTab =
    activeTab === 'companies' && isSuperAdminSession
      ? 'companies'
      : allowedTabsList.includes(activeTab)
      ? activeTab
      : allowedTabsList[0] || 'sales';

  const handleOpenRouteCollectorPanel = () => {
    setSalesSubTab('credits');
    setActiveTab('sales');
  };

  const pendingRouteAccountsCount = sales.filter((s) => {
    if (s.status !== 'completed') return false;
    const bal =
      s.balanceDue !== undefined
        ? Number(s.balanceDue)
        : s.paymentMethod === 'credit'
        ? Number(s.total) - (Number(s.amountPaid) || 0)
        : 0;
    if (bal <= 0.01) return false;
    if (userSession.role !== 'admin' && isCurrentUserRouteCollector) {
      const meta = posFinanceData.creditAccountControls?.[s.id];
      const matchedU = users.find(
        (u) =>
          normalizeCollectorIdentifier(u.username) ===
          normalizeCollectorIdentifier(userSession.username)
      );
      if (matchedU?.salesPermissions?.routeCollectorScope === 'assigned') {
        const anyAssignedToMe = sales.some((saleItem) =>
          doesCreditAccountBelongToCollector(
            posFinanceData.creditAccountControls?.[saleItem.id],
            userSession,
            matchedU
          )
        );
        if (anyAssignedToMe) {
          return doesCreditAccountBelongToCollector(meta, userSession, matchedU);
        }
      }
    }
    return true;
  }).length;

  return (
    <div className="fixed inset-0 w-full h-full flex flex-col md:flex-row overflow-hidden text-slate-800 bg-slate-50">
      {showSplash && (
        <SplashScreen
          storeSettings={storeSettings}
          companyId={activeCompanyId}
          isSaaSAdmin={false}
          isExiting={isSplashExiting}
          welcomeUser={splashWelcomeUser}
          welcomeRole={splashWelcomeRole}
          onSkip={handleSkipSplash}
          durationMs={splashDurationMs}
        />
      )}
      {/* Toast notifications */}
      <ToastContainer toasts={toasts} onDismiss={handleDismissToast} />

      {/* Main Sidebar */}
      <Sidebar
        activeTab={activeTabToRender}
        onTabChange={(tab) => {
          if (tab === 'sales' && isCurrentUserRouteCollector && activeTabToRender !== 'sales') {
            setSalesSubTab('credits');
          }
          handleTabChange(tab);
        }}
        onResetData={() => setShowResetConfirm(true)}
        storeSettings={storeSettings}
        userSession={userSession}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapse}
        isMobileOpen={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
        onLogout={handleLogout}
        onOpenInstallPrompt={() => setIsInstallPromptOpen(true)}
        onUnlockSuperAdmin={handleUnlockSuperAdmin}
        onLockSuperAdmin={handleLockSuperAdmin}
        companyAllowedModules={companyAllowedModules}
        isRouteCollector={isCurrentUserRouteCollector}
        isRouteCollectorPanelActive={activeTabToRender === 'sales' && salesSubTab === 'credits'}
        pendingRouteAccountsCount={pendingRouteAccountsCount}
        onOpenRouteCollectorPanel={handleOpenRouteCollectorPanel}
      />

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col min-h-0 min-w-0 w-full h-full overflow-hidden relative bg-slate-50 transition-all duration-350 ease-in-out">
        {/* Top Floating Banner ONLY when SaaS Owner is inspecting a client's store */}
        {isSuperAdminSession && (
          <div className="bg-slate-950 text-white px-3 sm:px-4 py-2 flex items-center justify-between gap-2 border-b border-teal-500/30 shrink-0 z-40">
            <div className="flex items-center gap-2 text-xs min-w-0">
              <span className="px-2 py-0.5 rounded bg-teal-500/20 text-teal-300 border border-teal-500/40 font-black text-[10px] uppercase shrink-0">
                Modo Inspector SaaS
              </span>
              <span className="truncate text-slate-300">
                Viendo tienda: <strong className="text-white">{storeSettings.storeName || activeCompanyId.toUpperCase()}</strong>
              </span>
              <span className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 text-emerald-400 border border-emerald-500/30 font-bold text-[10px] shrink-0">
                🔒 Modo Invisible (No deja rastro en Movimientos)
              </span>
            </div>
            <button
              type="button"
              onClick={handleReturnToSaaSPortal}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-extrabold text-xs transition-all cursor-pointer shrink-0 shadow-xs"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Volver a mi Panel Central SaaS</span>
            </button>
          </div>
        )}

        {/* Automatic Upcoming Subscription Expiry Warning Banner (Visible to Store when <= warningDaysThreshold) */}
        {showExpiryWarningBanner && daysUntilBilling !== null && (
          <div
            className={`px-3 sm:px-4 py-2 flex items-center justify-between gap-2 border-b shrink-0 z-35 text-xs ${
              daysUntilBilling < 0
                ? 'bg-rose-600 text-white border-rose-700'
                : 'bg-amber-500 text-slate-950 border-amber-600/40'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Clock className="w-4 h-4 shrink-0" />
              <span className="font-bold truncate">
                {daysUntilBilling < 0
                  ? `⚠️ Tu fecha de corte venció el ${formatShortDateEs(
                      activeCompanyTenant?.nextBillingDate
                    )}. Te quedan ${Math.max(
                      0,
                      gracePeriodDays - Math.abs(daysUntilBilling)
                    )} día(s) de gracia antes del bloqueo automático.`
                  : daysUntilBilling === 0
                  ? `⚠️ Tu suscripción vence HOY (${formatShortDateEs(
                      activeCompanyTenant?.nextBillingDate
                    )}). Realiza tu pago para evitar suspensión.`
                  : `🔔 Tu suscripción vence el ${formatShortDateEs(
                      activeCompanyTenant?.nextBillingDate
                    )} (en ${daysUntilBilling} ${
                      daysUntilBilling === 1 ? 'día' : 'días'
                    }). Realiza tu pago para evitar suspensión.`}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {(saasGlobalConfig.bankAccounts || []).length > 0 && (
                <span className="hidden xl:inline text-[11px] font-bold opacity-95 mr-1">
                  🏦 {saasGlobalConfig.bankAccounts?.[0]?.bankName}:{' '}
                  <code className="font-mono font-black">
                    {saasGlobalConfig.bankAccounts?.[0]?.accountNumber}
                  </code>
                </span>
              )}
              <button
                type="button"
                onClick={handleSendPaymentVoucherToSaaSAdmin}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-extrabold text-[11px] transition-all cursor-pointer shadow-2xs ${
                  daysUntilBilling < 0
                    ? 'bg-white text-rose-700 hover:bg-rose-50'
                    : 'bg-slate-950 text-white hover:bg-slate-800'
                }`}
              >
                <WhatsAppIcon className="w-3.5 h-3.5 text-emerald-400" />
                <span>Enviar Comprobante</span>
              </button>
              <button
                type="button"
                onClick={() => setExpiryBannerDismissedToday(true)}
                className="p-1 rounded hover:bg-black/10 cursor-pointer"
                title="Ocultar aviso por ahora"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Global / Targeted SaaS Admin Announcement Banner */}
        {visibleBannerAnnouncements.map((ann) => (
          <div
            key={ann.id}
            className={`px-3 sm:px-4 py-2 flex items-center justify-between gap-2 border-b shrink-0 z-35 text-xs ${
              ann.type === 'warning'
                ? 'bg-rose-50 text-rose-950 border-rose-200'
                : ann.type === 'promo'
                ? 'bg-indigo-900 text-white border-indigo-800'
                : 'bg-teal-900 text-white border-teal-800'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Megaphone className="w-4 h-4 shrink-0 text-amber-400" />
              <div className="min-w-0 truncate">
                <strong className="font-black mr-1.5">{ann.title}:</strong>
                <span className="opacity-95">{ann.message}</span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {ann.type === 'update' && (
                <button
                  type="button"
                  onClick={() => setManualOpenAnnouncementId(ann.id)}
                  className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-[11px] shrink-0 cursor-pointer"
                >
                  Ver
                </button>
              )}
              <button
                type="button"
                onClick={() => handleDismissAnnouncement(ann.id)}
                className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 font-extrabold text-[11px] shrink-0 cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>
        ))}

        {/* Animated "What's New" SaaS Broadcast Modal for Clients */}
        {activeAnimatedAnnouncement && (
          <WhatsNewModal
            announcement={activeAnimatedAnnouncement}
            brandName={saasGlobalConfig.saasBrandName || 'MIAPPHN'}
            onDismiss={() => {
              setManualOpenAnnouncementId(null);
              handleDismissAnnouncement(activeAnimatedAnnouncement.id);
            }}
            onRemindLater={() => {
              setManualOpenAnnouncementId(null);
              setSessionSnoozedAnnouncements((prev) =>
                prev.includes(activeAnimatedAnnouncement.id)
                  ? prev
                  : [...prev, activeAnimatedAnnouncement.id]
              );
            }}
          />
        )}

        {/* Top Header - Compact & Responsive Mobile Layout */}
        <header className="w-full max-w-full overflow-hidden bg-white text-slate-800 px-3 sm:px-4 py-2 sm:py-2.5 flex items-center justify-between border-b border-slate-200/80 shadow-xs shrink-0 gap-2 z-30">
          {/* Left: Mobile/Desktop Sidebar Toggles + Store Branding */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 overflow-hidden">
            {/* Mobile Drawer Hamburger Button */}
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(true)}
              className="md:hidden inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2.5 sm:px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-95 text-white transition-all cursor-pointer shadow-xs shrink-0 text-xs font-bold"
              aria-label="Abrir menú de navegación"
              title="Abrir menú"
            >
              <Menu className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="hidden sm:inline">Menú</span>
            </button>

            {/* Desktop Collapse / Expand Toggle Button */}
            <button
              type="button"
              onClick={toggleSidebarCollapse}
              className="hidden md:inline-flex items-center justify-center min-h-[40px] min-w-[40px] p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 transition-colors cursor-pointer border border-slate-200/80 shrink-0"
              title={isSidebarCollapsed ? "Expandir barra lateral" : "Contraer barra lateral"}
              aria-label="Alternar barra lateral"
            >
              {isSidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4 text-emerald-600" />
              ) : (
                <PanelLeftClose className="w-4 h-4 text-slate-600" />
              )}
            </button>

            {/* Store brand / Title */}
            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1 overflow-hidden">
              {storeSettings.logoUrl ? (
                <div className="h-8 sm:h-9 min-w-8 max-w-[84px] sm:max-w-[140px] rounded-lg px-1 py-0.5 shrink-0 flex items-center justify-center overflow-hidden bg-white border border-slate-200/80 shadow-2xs">
                  <img
                    src={storeSettings.logoUrl}
                    alt={storeSettings.storeName || activeCompanyId.toUpperCase()}
                    className="max-h-full max-w-full w-auto h-auto object-contain rounded-sm"
                  />
                </div>
              ) : (
                <Store className="w-5 h-5 text-emerald-600 shrink-0" />
              )}
              <span className="font-extrabold text-slate-900 text-sm sm:text-base tracking-tight truncate block">
                {storeSettings.storeName || activeCompanyId.toUpperCase()}
              </span>
            </div>
          </div>

          {/* Right Controls: Route Collector Quick Button, Manual Cloud Sync Button, User Profile Badge, Install App & Logout */}
          <div className="flex items-center gap-1.5 sm:gap-2 text-slate-600 shrink-0">
            {userSession?.role !== 'admin' && isCurrentUserRouteCollector && (
              <button
                type="button"
                onClick={handleOpenRouteCollectorPanel}
                title="Abrir Panel Exclusivo de Cobrador de Ruta y Cuentas por Cobrar"
                className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2.5 sm:px-3.5 py-2 rounded-xl text-xs font-extrabold border transition-all cursor-pointer shrink-0 shadow-xs active:scale-95 ${
                  activeTabToRender === 'sales' && salesSubTab === 'credits'
                    ? 'bg-amber-500 text-slate-950 border-amber-600 ring-2 ring-amber-300'
                    : 'bg-amber-50 hover:bg-amber-100 text-amber-950 border-amber-300'
                }`}
              >
                <span className="text-sm leading-none">🛵</span>
                <span className="hidden xs:inline sm:inline">Panel Cobrador</span>
                {pendingRouteAccountsCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-slate-900 text-amber-300 text-[10px] font-black leading-none">
                    {pendingRouteAccountsCount}
                  </span>
                )}
              </button>
            )}

            {allowedTabsList.includes('restaurant') && (
              <button
                type="button"
                onClick={() => handleTabChange('restaurant')}
                title="Abrir Restaurante, Mesas y Comandera de Cocina"
                className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2.5 sm:px-3.5 py-2 rounded-xl text-xs font-extrabold border transition-all cursor-pointer shrink-0 shadow-xs active:scale-95 ${
                  activeTabToRender === 'restaurant'
                    ? 'bg-orange-600 text-white border-orange-700 ring-2 ring-orange-200'
                    : 'bg-orange-50 hover:bg-orange-100 text-orange-900 border-orange-300'
                }`}
              >
                <UtensilsCrossed className="w-4 h-4 shrink-0" />
                <span className="sm:hidden">Mesas</span>
                <span className="hidden sm:inline">Mesas / Comandera</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleManualSync}
              disabled={isSyncing}
              title="Sincronizar cambios recientes desde la nube (Modo ahorro de lecturas activo)"
              className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer shrink-0 ${
                isSyncing
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 border-slate-200/80 hover:border-emerald-200 active:scale-95'
              }`}
            >
              <RefreshCw className={`w-4 h-4 text-emerald-600 shrink-0 ${isSyncing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{isSyncing ? 'Sincronizando...' : 'Sincronizar'}</span>
            </button>

            {userSession && (
              <div
                className="flex items-center justify-center gap-1.5 min-h-[40px] px-2.5 sm:px-3 py-2 rounded-xl bg-slate-100 border border-slate-200/80 text-xs font-bold shrink-0"
                title={`${userSession.userName} (${userSession.role === 'admin' ? 'Admin' : isCurrentUserRouteCollector ? 'Cobrador de Ruta' : 'Colaborador'})`}
              >
                {userSession.role === 'admin' ? (
                  <ShieldCheck className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-amber-600 shrink-0" />
                ) : (
                  <User className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-emerald-600 shrink-0" />
                )}
                <span className="hidden sm:inline text-slate-900 truncate max-w-[120px]">
                  {userSession.userName}
                </span>
                <span className="hidden md:inline text-[10px] text-slate-500 uppercase font-mono">
                  ({userSession.role === 'admin' ? 'Admin' : isCurrentUserRouteCollector ? '🛵 Cobrador' : 'Colaborador'})
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={() => setIsInstallPromptOpen(true)}
              title="Instalar aplicación móvil o de escritorio"
              className="hidden lg:inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 transition-colors text-xs font-bold border border-emerald-200 cursor-pointer shrink-0"
            >
              <Download className="w-4 h-4 text-emerald-600" />
              <span>Instalar App</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              title="Cerrar sesión del sistema"
              aria-label="Cerrar sesión"
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2.5 sm:px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 active:scale-95 text-rose-700 transition-all text-xs font-bold border border-rose-200 cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-rose-600 shrink-0" />
              <span className="hidden sm:inline">Salir</span>
            </button>
          </div>
        </header>

        {/* Tab Views Container — Reserves exact 64px on mobile for the fixed bottom bar */}
        <div className="flex-1 min-h-0 min-w-0 w-full flex flex-col overflow-hidden relative pb-[64px] md:pb-0">
          <Suspense
            fallback={
              <div className="flex-1 w-full h-full flex items-center justify-center bg-slate-50 text-slate-500 text-xs font-bold animate-tab-fade">
                Cargando módulo...
              </div>
            }
          >
            <div
              key={activeTabToRender}
              className="flex-1 min-h-0 min-w-0 w-full flex flex-col overflow-hidden animate-tab-fade"
            >
            {(() => {
              const matchedCollabForSession =
                userSession && userSession.role === 'collaborator'
                  ? users.find(
                      (u) =>
                        u.id === userSession.userId ||
                        normalizeCollectorIdentifier(u.username) ===
                          normalizeCollectorIdentifier(userSession.username) ||
                        normalizeCollectorIdentifier(u.name) ===
                          normalizeCollectorIdentifier(userSession.userName)
                    )
                  : undefined;

              const visibleSalesForSession =
                !userSession || userSession.role === 'admin'
                  ? sales
                  : sales.filter((s) =>
                      doesSaleBelongToCollaborator(s, userSession, matchedCollabForSession)
                    );

              return (
                <>
                  {activeTabToRender === 'dashboard' && allowedTabsList.includes('dashboard') && (
                    <DashboardView
                      inventory={inventory}
                      auditHistory={auditHistory}
                      sales={visibleSalesForSession}
                      expenses={posFinanceData.expenses}
                      isLoading={isInventoryLoading}
                      canViewCosts={
                        !userSession ||
                        userSession.role === 'admin' ||
                        Boolean(
                          matchedCollabForSession?.salesPermissions?.canViewCostsAndProfits ??
                            userSession.salesPermissions?.canViewCostsAndProfits
                        )
                      }
                      onOpenNewProduct={() => {
                        handleTabChange('inventory');
                        setOpenProductModalTrigger(true);
                      }}
                      onStartAudit={() => handleTabChange('audit')}
                      onNavigateToSales={() => {
                        setSalesSubTab('pos');
                        handleTabChange('sales');
                      }}
                      onNavigateToPurchases={() => handleTabChange('purchases')}
                      onNavigateToExpenses={() => {
                        setSalesSubTab('expenses');
                        handleTabChange('sales');
                      }}
                      onNavigateToCredits={() => {
                        setSalesSubTab('credits');
                        handleTabChange('sales');
                      }}
                      onFilterInventoryByCode={handleFilterInventoryByCode}
                      onNavigateToAudit={() => handleTabChange('audit')}
                    />
                  )}

                  {activeTabToRender === 'sales' && allowedTabsList.includes('sales') && (
                    <SalesView
                      inventory={inventory}
                      sales={visibleSalesForSession}
                      allStoreSales={sales}
                      storeSettings={storeSettings}
                      warehousesData={warehousesData}
                      userSession={userSession}
                      users={users}
                      isLoading={isInventoryLoading}
                      initialSubTab={salesSubTab}
                      onSubTabChange={setSalesSubTab}
                      posFinanceData={posFinanceData}
                      onRecordSale={handleRecordSale}
                      onUpdateSale={handleUpdateSale}
                      onCancelSale={handleCancelSale}
                      onDeleteSale={handleDeleteSale}
                      onSavePOSFinanceData={handleSavePOSFinanceData}
                      onRecordCreditPayment={handleRecordCreditPayment}
                      onSaveStoreSettings={handleSaveStoreSettings}
                      onSaveUser={handleSaveUser}
                      onSaveProduct={handleSaveProduct}
                      onOpenRestaurant={
                        allowedTabsList.includes('restaurant')
                          ? () => handleTabChange('restaurant')
                          : undefined
                      }
                      pendingCreditHandoff={pendingPriceCheckerCreditHandoff}
                      onConsumeCreditHandoff={() => setPendingPriceCheckerCreditHandoff(null)}
                      showToast={showToast}
                    />
                  )}

                  {activeTabToRender === 'online-sales' &&
                    allowedTabsList.includes('online-sales') && (
                      <OnlineSalesView
                        inventory={inventory}
                        sales={visibleSalesForSession}
                        storeSettings={storeSettings}
                        warehousesData={warehousesData}
                        userSession={userSession}
                        posFinanceData={posFinanceData}
                        onRecordSale={handleRecordSale}
                        onUpdateSale={handleUpdateSale}
                        onCancelSale={handleCancelSale}
                        onSavePOSFinanceData={handleSavePOSFinanceData}
                        showToast={showToast}
                      />
                    )}

                  {activeTabToRender === 'restaurant' &&
                    allowedTabsList.includes('restaurant') && (
                      <RestaurantView
                        inventory={inventory}
                        sales={sales}
                        storeSettings={storeSettings}
                        warehousesData={warehousesData}
                        userSession={userSession}
                        restaurantData={restaurantData}
                        onSaveRestaurantData={handleSaveRestaurantData}
                        onRecordSale={handleRecordSale}
                        onRecordActivity={handleLogRestaurantActivity}
                        onNavigateToPOS={() => {
                          setSalesSubTab('pos');
                          handleTabChange('sales');
                        }}
                        showToast={showToast}
                      />
                    )}

                  {activeTabToRender === 'recharges' &&
                    allowedTabsList.includes('recharges') && (
                      <RechargesView
                        rechargesData={rechargesData}
                        storeSettings={storeSettings}
                        userSession={userSession}
                        onSaveRechargesData={handleSaveRechargesData}
                        onRecordActivity={handleLogRechargesActivity}
                        showToast={showToast}
                      />
                    )}
                </>
              );
            })()}

            {activeTabToRender === 'inventory' && allowedTabsList.includes('inventory') && (
              <InventoryView
                inventory={inventory}
                suppliers={suppliers}
                storeSettings={storeSettings}
                warehousesData={warehousesData}
                isLoading={isInventoryLoading}
                initialSearchCode={inventorySearchQuery}
                onClearInitialSearch={() => setInventorySearchQuery('')}
                maxProducts={companyMaxProducts}
                saasAdminPhone={saasGlobalConfig.saasAdminPhone}
                onSaveProduct={handleSaveProduct}
                onBulkSaveProducts={handleBulkSaveProducts}
                onDeleteProduct={handleDeleteProduct}
                onOpenSupplierModal={() => {
                  handleTabChange('suppliers');
                  setOpenSupplierModalTrigger(true);
                }}
                showModalInitially={openProductModalTrigger}
                onCloseInitialModal={() => setOpenProductModalTrigger(false)}
                showToast={showToast}
              />
            )}

            {activeTabToRender === 'warehouses' && allowedTabsList.includes('warehouses') && (
              <WarehousesView
                inventory={inventory}
                suppliers={suppliers}
                warehousesData={warehousesData}
                storeSettings={storeSettings}
                userSession={userSession}
                onSaveWarehousesData={handleSaveWarehousesData}
                onBulkSaveProducts={handleBulkSaveWarehouseProducts}
                onBulkImportWithSummary={handleBulkSaveProducts}
                onSaveProduct={handleSaveProduct}
                onRecordActivity={handleLogWarehouseActivity}
                showToast={showToast}
              />
            )}

            {activeTabToRender === 'price-checker' && allowedTabsList.includes('price-checker') && (
              <PriceCheckerTab
                inventory={inventory}
                warehousesData={warehousesData}
                storeSettings={storeSettings}
                companyId={activeCompanyId}
                hasWarehousesModule={companyAllowedModules.includes('warehouses')}
                canUseCreditCalculator={canUsePriceCheckerCreditCalc}
                canViewCostPrice={canViewPriceCheckerCost}
                canSendToPos={isSuperAdminSession || allowedTabsList.includes('sales')}
                onProductFoundInCloud={(cloudProd) => {
                  setInventory((prev) => {
                    const merged = mergeInventoryUnion(prev, [cloudProd]);
                    setCachedInventory(merged, Date.now(), activeCompanyId);
                    return merged;
                  });
                  setLastSyncTime(new Date());
                }}
                onSendToPosCredit={(handoff) => {
                  setPendingPriceCheckerCreditHandoff(handoff);
                  setSalesSubTab('pos');
                  handleTabChange('sales');
                }}
                showToast={showToast}
              />
            )}

            {activeTabToRender === 'catalog' && allowedTabsList.includes('catalog') && (
              <DigitalCatalogView
                storeSettings={storeSettings}
                inventory={inventory}
                userSession={userSession}
                activeCompanyId={activeCompanyId}
                customDomain={saasGlobalConfig.customDomain}
                onSaveSettings={handleSaveStoreSettings}
                onOpenPreview={(opts) => {
                  setAdminPreviewCategory(opts?.category || null);
                  setAdminPreviewOnlyInStock(Boolean(opts?.onlyInStock));
                  setIsAdminPreviewMode(true);
                }}
                showToast={showToast}
              />
            )}

            {activeTabToRender === 'purchases' && allowedTabsList.includes('purchases') && (
              <PurchasesView
                suppliers={suppliers}
                inventory={inventory}
                purchases={purchases}
                storeSettings={storeSettings}
                warehousesData={warehousesData}
                onRecordPurchase={handleRecordPurchase}
                onCancelPurchase={handleCancelPurchase}
                onSaveSupplier={handleSaveSupplier}
                onSaveStoreSettings={handleSaveStoreSettings}
                showToast={showToast}
              />
            )}

            {activeTabToRender === 'audit' && allowedTabsList.includes('audit') && (
              <AuditView
                inventory={inventory}
                suppliers={suppliers}
                onApplyAuditChanges={handleApplyAuditChanges}
                showToast={showToast}
                storeSettings={storeSettings}
              />
            )}

            {activeTabToRender === 'suppliers' && allowedTabsList.includes('suppliers') && (
              <SuppliersView
                suppliers={suppliers}
                inventory={inventory}
                onSaveSupplier={handleSaveSupplier}
                onDeleteSupplier={handleDeleteSupplier}
                showModalInitially={openSupplierModalTrigger}
                onCloseInitialModal={() => setOpenSupplierModalTrigger(false)}
              />
            )}

            {activeTabToRender === 'users' && allowedTabsList.includes('users') && (
              <UserManagementView
                users={users}
                storeSettings={storeSettings}
                warehousesData={warehousesData}
                companyAllowedModules={companyAllowedModules}
                storeHasCreditCalculator={storeHasCreditCalculator}
                maxUsers={companyMaxUsers}
                onSaveUser={handleSaveUser}
                onDeleteUser={handleDeleteUser}
                showToast={showToast}
              />
            )}

            {activeTabToRender === 'activity' && allowedTabsList.includes('activity') && (
              <ActivityLogView
                logs={activityLogs}
                storeSettings={storeSettings}
                showToast={showToast}
              />
            )}

            {activeTabToRender === 'settings' && allowedTabsList.includes('settings') && (
              <StoreSettingsView
                currentSettings={storeSettings}
                onSaveSettings={handleSaveStoreSettings}
                showToast={showToast}
                isFirebaseConnected={isFirebaseConnected}
                lastSyncTime={lastSyncTime}
                pingLatency={pingLatency}
                onTestConnection={handleTestConnection}
                isPinging={isPinging}
                inventoryCount={inventory.length}
                suppliersCount={suppliers.length}
                auditHistoryCount={auditHistory.length}
                salesCount={sales.length}
                purchasesCount={purchases.length}
                onResetData={() => setShowResetConfirm(true)}
                onOpenInstallPrompt={() => setIsInstallPromptOpen(true)}
              />
            )}

            {activeTabToRender === 'companies' && isSuperAdminSession && (
              <CompaniesSaaSView
                companies={companies}
                activeCompanyId={activeCompanyId}
                saasGlobalConfig={saasGlobalConfig}
                onSaveCompany={handleSaveCompany}
                onDeleteCompany={handleDeleteCompany}
                onSwitchCompany={handleSwitchCompanyWorkspace}
                onSaveSaaSGlobalConfig={handleSaveSaaSGlobalConfig}
                onLockSuperAdmin={handleLockSuperAdmin}
                onOpenSalesLanding={() => setIsSalesLandingMode(true)}
                showToast={showToast}
              />
            )}
            </div>
          </Suspense>
        </div>

        {/* Mobile Bottom Navigation Dock (< md) — Fixed 64px height, safe-area-inset padding, vertically centered */}
        <nav
          aria-label="Navegación rápida móvil"
          className="md:hidden fixed bottom-0 left-0 right-0 w-full h-[64px] z-30 bg-white border-t border-slate-200 px-1.5 flex items-center justify-center shadow-[0_-4px_16px_rgba(15,23,42,0.08)] select-none pb-[env(safe-area-inset-bottom,0px)]"
        >
          <div className="grid grid-cols-5 items-center w-full max-w-md mx-auto h-full">
            {/* 1. Left Outer: INICIO (Dashboard) */}
            <button
              type="button"
              onClick={() => handleTabChange('dashboard')}
              className={`flex flex-col items-center justify-center h-12 px-1 rounded-xl transition-all cursor-pointer ${
                activeTab === 'dashboard'
                  ? 'bg-emerald-50/90 text-emerald-700 border border-emerald-200/80 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800 hover:bg-slate-50 active:scale-95'
              } ${!allowedTabsList.includes('dashboard') ? 'opacity-45' : ''}`}
            >
              <LayoutGrid className="w-5 h-5 stroke-[2.2] shrink-0" />
              <span className="text-[9px] font-extrabold tracking-wide uppercase mt-1 leading-none whitespace-nowrap">
                INICIO
              </span>
            </button>

            {/* 2. Left Inner: INVENTARIO (Inventory) */}
            <button
              type="button"
              onClick={() => handleTabChange('inventory')}
              className={`flex flex-col items-center justify-center h-12 px-1 rounded-xl transition-all cursor-pointer ${
                activeTab === 'inventory'
                  ? 'bg-emerald-50/90 text-emerald-700 border border-emerald-200/80 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800 hover:bg-slate-50 active:scale-95'
              } ${!allowedTabsList.includes('inventory') ? 'opacity-45' : ''}`}
            >
              <Package className="w-5 h-5 stroke-[2.1] shrink-0" />
              <span className="text-[8.5px] sm:text-[9px] font-extrabold tracking-tight uppercase mt-1 leading-none whitespace-nowrap">
                INVENTARIO
              </span>
            </button>

            {/* 3. Center Raised Action: VENTAS POS (Sales) */}
            <div
              className={`flex flex-col items-center justify-center relative z-10 transition-all ${
                activeTab === 'sales' ? 'mt-0' : '-mt-4'
              }`}
            >
              <button
                type="button"
                onClick={() => handleTabChange('sales')}
                className={`group flex flex-col items-center justify-center focus:outline-none cursor-pointer ${
                  !allowedTabsList.includes('sales') ? 'opacity-50' : ''
                }`}
              >
                {/* Raised Emerald Circle with White Bezel */}
                <div
                  className={`rounded-full flex items-center justify-center border-white transition-all duration-200 group-active:scale-95 ${
                    activeTab === 'sales'
                      ? 'w-9 h-9 border-2 bg-emerald-600 shadow-[0_2px_10px_rgba(5,150,105,0.35)] ring-2 ring-emerald-500/40'
                      : 'w-11 h-11 border-[3px] bg-emerald-600 hover:bg-emerald-700 shadow-[0_4px_12px_rgba(15,23,42,0.18)] ring-1 ring-slate-200'
                  }`}
                >
                  <ShoppingCart className="w-4 h-4 text-white stroke-[2.3] shrink-0" />
                </div>

                {/* Stadium Pill Label */}
                <div
                  className={`mt-0.5 px-2 py-0.5 rounded-full border transition-all shadow-2xs flex items-center justify-center ${
                    activeTab === 'sales'
                      ? 'bg-emerald-700 border-emerald-600 text-white'
                      : 'bg-slate-800 border-slate-700 text-white'
                  }`}
                >
                  <span className="text-[8px] font-black tracking-wider uppercase whitespace-nowrap leading-none">
                    VENTAS POS
                  </span>
                </div>
              </button>
            </div>

            {/* 4. Right Inner: CONSULTAR PRECIO (Price Checker) */}
            <button
              type="button"
              onClick={() => handleTabChange('price-checker')}
              className={`flex flex-col items-center justify-center h-12 px-0.5 rounded-xl transition-all cursor-pointer ${
                activeTab === 'price-checker'
                  ? 'bg-emerald-50/90 text-emerald-700 border border-emerald-200/80 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800 hover:bg-slate-50 active:scale-95'
              } ${!allowedTabsList.includes('price-checker') ? 'opacity-45' : ''}`}
            >
              {/* Barcode Scanner Icon */}
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-5 h-5 shrink-0"
              >
                <path d="M3 7V5a2 2 0 0 1 2-2h2" />
                <path d="M17 3h2a2 2 0 0 1 2 2v2" />
                <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
                <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
                <line x1="8" y1="7" x2="8" y2="17" />
                <line x1="12" y1="7" x2="12" y2="17" />
                <line x1="16" y1="7" x2="16" y2="17" />
              </svg>
              <span className="text-[7.5px] sm:text-[8.5px] font-extrabold tracking-tighter uppercase mt-1 leading-none whitespace-nowrap">
                PRECIOS
              </span>
            </button>

            {/* 5. Right Outer: RUTA DE COBRO (for Route Collectors) OR CONTEO (Audit) */}
            {isCurrentUserRouteCollector ? (
              <button
                type="button"
                onClick={handleOpenRouteCollectorPanel}
                className={`flex flex-col items-center justify-center h-12 px-1 rounded-xl transition-all cursor-pointer relative ${
                  activeTab === 'sales' && salesSubTab === 'credits'
                    ? 'bg-amber-500 text-slate-950 border border-amber-600 shadow-xs'
                    : 'bg-amber-50 text-amber-900 border border-amber-300 hover:bg-amber-100 active:scale-95'
                }`}
              >
                <Navigation className="w-5 h-5 stroke-[2.2] shrink-0" />
                <span className="text-[8px] font-black tracking-tight uppercase mt-1 leading-none whitespace-nowrap">
                  🛵 RUTA COBRO
                </span>
                {pendingRouteAccountsCount > 0 && (
                  <span className="absolute -top-1 right-1 px-1.5 py-0.2 rounded-full bg-slate-950 text-amber-300 text-[9px] font-black">
                    {pendingRouteAccountsCount}
                  </span>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleTabChange('audit')}
                className={`flex flex-col items-center justify-center h-12 px-1 rounded-xl transition-all cursor-pointer ${
                  activeTab === 'audit'
                    ? 'bg-emerald-50/90 text-emerald-700 border border-emerald-200/80 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800 hover:bg-slate-50 active:scale-95'
                } ${!allowedTabsList.includes('audit') ? 'opacity-45' : ''}`}
              >
                <ClipboardCheck className="w-5 h-5 stroke-[2.1] shrink-0" />
                <span className="text-[9px] font-extrabold tracking-wide uppercase mt-1 leading-none whitespace-nowrap">
                  CONTEO
                </span>
              </button>
            )}
          </div>
        </nav>
      </main>

      {/* PWA Install Drawer Prompt */}
      <PWAInstallPrompt
        isOpen={isInstallPromptOpen}
        onClose={() => setIsInstallPromptOpen(false)}
        storeSettings={storeSettings}
      />
    </div>
  );
};

export default App;
