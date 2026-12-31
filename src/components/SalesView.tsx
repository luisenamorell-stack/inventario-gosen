import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Product,
  SaleRecord,
  SaleItem,
  StoreSettings,
  UserSession,
  UserAccount,
  UserRole,
  POSFinanceStoreData,
  CreditPaymentAbone,
  PrinterPaperFormat,
  StoreWarehousesData,
  WarehouseLocation,
  LoyaltyCustomerProfile,
  LoyaltyProgramConfig,
  LoyaltyTransactionLog,
  InvoiceTemplateConfig,
  getEffectiveInvoiceTemplate,
  CreditContractData,
  SaleWarrantyInfo,
  isStoreCreditContractEnabled,
  isStoreWarrantyModuleEnabled,
  isGenericSystemAdminIssuer,
  resolveInvoiceIssuerName,
  doesSaleBelongToCollaborator,
  isCollaboratorRouteCollector,
  normalizeCollectorIdentifier,
  PriceCheckerCreditHandoff,
  PosQuotationRecord,
} from '../types';
import {
  getProductStockInWarehouse,
  getDefaultWarehousesForStore,
  saveStoreSettingsToFirestore,
  setCachedStoreSettings,
  belongsToCompany,
} from '../firebase/firestoreService';
import {
  PRINTER_FORMAT_OPTIONS,
  getPreferredPrinterFormat,
  setPreferredPrinterFormat,
  printHtmlDocument,
  buildSaleDocumentHtml,
  downloadSalePdf,
  buildSalesReportHtml,
  downloadSalesReportPdf,
  resolveCreditContractData,
  buildSaleAndCreditContractCombinedHtml,
  downloadCreditContractPdf,
  buildWarrantyCertificateHtml,
  downloadWarrantyCertificatePdf,
  downloadPosQuotationPdf,
  buildPosQuotationWhatsAppText,
} from '../utils/printPdfService';
import {
  getBridgeConfig,
  sendTicketToBridgeServer,
  printTicketDomElementWithFallbackCss,
} from '../utils/universalPrintBridge';
import { PrintFormatModal, PrinterConnectionManager } from './PrintFormatModal';
import { InvoiceTemplateEditor } from './InvoiceTemplateEditor';
import { CreditContractViewAndEditor } from './CreditContractModal';
import { AdaptiveImage } from './AdaptiveImage';
import { getProductColors, getProductColorStock, resolveColorSwatch } from '../utils/productColorUtils';
import {
  cleanCategoryName,
  matchesCategoryFilter,
  matchesProductSearch,
  normalizeSearchText,
  scoreProductSearchRelevance,
} from '../utils/productSearch';
import {
  ShoppingCart,
  BookmarkCheck,
  Search,
  Plus,
  Minus,
  Trash2,
  DollarSign,
  CreditCard,
  Building,
  CheckCircle2,
  Printer,
  History,
  AlertTriangle,
  RotateCcw,
  Receipt,
  User,
  Phone,
  FileText,
  Calendar,
  X,
  ArrowRight,
  TrendingUp,
  Package,
  Layers,
  Sparkles,
  Download,
  Percent,
  Check,
  Ban,
  Barcode,
  Tag,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  LayoutGrid,
  Copy,
  MessageCircle,
  Share2,
  ShieldCheck,
  Users,
  Wallet,
  FileSpreadsheet,
  Edit2,
  Lock,
  Boxes,
  Award,
  Gift,
  Star,
  UtensilsCrossed,
  Clock,
  Truck,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { ConfirmDialog } from './ConfirmDialog';
import { EditSaleModal, AdminCancelAuthModal } from './EditSaleModal';
import { playSound } from '../utils/audio';
import { PosProductGridSkeleton } from './SkeletonLoaders';
import { POSFinanceTabs } from './POSFinanceTabs';
import { SaveQuotationModal, POSQuotationsTab } from './POSQuotationsView';
import { LayawaysTab } from './LayawaysView';

export const WhatsAppIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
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

export type SalesSubTab =
  | 'pos'
  | 'quotations'
  | 'layaways'
  | 'warranty'
  | 'cash-register'
  | 'credits'
  | 'expenses'
  | 'loyalty'
  | 'history';

interface SalesViewProps {
  inventory: Product[];
  sales: SaleRecord[];
  allStoreSales?: SaleRecord[];
  storeSettings: StoreSettings;
  warehousesData?: StoreWarehousesData;
  userSession?: UserSession | null;
  users?: UserAccount[];
  isLoading?: boolean;
  initialSubTab?: SalesSubTab;
  onSubTabChange?: (subTab: SalesSubTab) => void;
  posFinanceData?: POSFinanceStoreData;
  onSavePOSFinanceData?: (updated: POSFinanceStoreData) => Promise<void>;
  onRecordCreditPayment?: (sale: SaleRecord, abone: CreditPaymentAbone) => Promise<SaleRecord>;
  onRecordSale: (saleData: Omit<SaleRecord, 'id'>) => Promise<SaleRecord | void>;
  onUpdateSale?: (originalSale: SaleRecord, updatedSale: SaleRecord) => Promise<void>;
  onCancelSale: (sale: SaleRecord) => Promise<void>;
  onDeleteSale?: (sale: SaleRecord) => Promise<void>;
  onSaveStoreSettings?: (settings: StoreSettings) => Promise<void>;
  onSaveUser?: (user: UserAccount) => Promise<void>;
  onSaveProduct?: (product: Product, oldCode?: string) => Promise<void>;
  onOpenRestaurant?: () => void;
  pendingCreditHandoff?: PriceCheckerCreditHandoff | null;
  onConsumeCreditHandoff?: () => void;
  showToast: (message: string, type: 'success' | 'error' | 'warning' | 'info') => void;
}

export const SalesView: React.FC<SalesViewProps> = ({
  inventory,
  sales,
  allStoreSales,
  storeSettings,
  warehousesData,
  userSession,
  users = [],
  isLoading = false,
  initialSubTab = 'pos',
  onSubTabChange,
  posFinanceData,
  onSavePOSFinanceData,
  onRecordCreditPayment,
  onRecordSale,
  onUpdateSale,
  onCancelSale,
  onDeleteSale,
  onSaveStoreSettings,
  onSaveUser,
  onSaveProduct,
  onOpenRestaurant,
  pendingCreditHandoff,
  onConsumeCreditHandoff,
  showToast,
}) => {
  // Resolve granular Collaborator POS permissions (real-time from users list or session)
  const isAdminUser = !userSession || userSession.role === 'admin';
  const matchedCollabAccount = useMemo(() => {
    if (isAdminUser || !userSession) return undefined;
    const sId = String(userSession.userId || '').trim().toLowerCase();
    const sUname = normalizeCollectorIdentifier(userSession.username);
    const sName = normalizeCollectorIdentifier(userSession.userName);
    return users.find((u) => {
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
  }, [isAdminUser, userSession, users]);

  const effectiveSalesPerms = matchedCollabAccount?.salesPermissions || userSession?.salesPermissions;
  const canCancelSales = isAdminUser || Boolean(effectiveSalesPerms?.canCancelSales);
  const canEditSales =
    isAdminUser ||
    (effectiveSalesPerms?.canEditSales !== undefined ? effectiveSalesPerms.canEditSales : true);
  const canViewCostsAndProfits =
    isAdminUser || Boolean(effectiveSalesPerms?.canViewCostsAndProfits);

  // Whether the logged-in collaborator has the Exclusive Route Collector panel enabled
  const isRouteCollectorCollab = useMemo(() => {
    return isCollaboratorRouteCollector(userSession, users, posFinanceData);
  }, [userSession, users, posFinanceData]);

  // Strict Collaborator Isolation: each collaborator ONLY sees their own sales (never global sales)
  const visibleSales = useMemo<SaleRecord[]>(() => {
    if (isAdminUser) return sales;
    return sales.filter((s) =>
      doesSaleBelongToCollaborator(s, userSession, matchedCollabAccount)
    );
  }, [sales, isAdminUser, userSession, matchedCollabAccount]);

  // For Cuentas por Cobrar / Panel de Cobrador de Ruta: Admin and authorized Route Collectors receive the store sales
  // (POSFinanceTabs applies the collector's 'all' vs 'assigned' route filter)
  const salesForCreditsView = useMemo<SaleRecord[]>(() => {
    if (isAdminUser || isRouteCollectorCollab) {
      return allStoreSales && allStoreSales.length > 0 ? allStoreSales : sales;
    }
    return visibleSales;
  }, [isAdminUser, isRouteCollectorCollab, allStoreSales, sales, visibleSales]);

  // Navigation between POS Terminal, Cash Register, Credits, Expenses and Sales History
  const [activeSubTab, setActiveSubTabState] = useState<SalesSubTab>(() =>
    !isAdminUser && isCollaboratorRouteCollector(userSession, users, posFinanceData)
      ? 'credits'
      : initialSubTab
  );
  const hasAutoOpenedCollectorTabRef = useRef<boolean>(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isMoreMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setIsMoreMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMoreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMoreMenuOpen]);

  const setActiveSubTab = (next: SalesSubTab) => {
    setActiveSubTabState(next);
    if (onSubTabChange) onSubTabChange(next);
  };

  useEffect(() => {
    if (initialSubTab) {
      setActiveSubTabState(initialSubTab);
      if (onSubTabChange) onSubTabChange(initialSubTab);
    }
  }, [initialSubTab]);

  // Auto-open the Route Collector panel once when a Route Collector collaborator logs in or gets assigned
  useEffect(() => {
    if (!isAdminUser && isRouteCollectorCollab && !hasAutoOpenedCollectorTabRef.current) {
      hasAutoOpenedCollectorTabRef.current = true;
      setActiveSubTabState('credits');
      if (onSubTabChange) onSubTabChange('credits');
    }
  }, [isAdminUser, isRouteCollectorCollab]);

  // Mobile / Tablet POS active view: 'catalog' | 'cart' | 'split' (split available on md+ tablets)
  const [mobilePosTab, setMobilePosTab] = useState<'catalog' | 'cart' | 'split'>(() =>
    typeof window !== 'undefined' && window.innerWidth >= 768 ? 'split' : 'catalog'
  );

  // ------------------ POS STATE ------------------
  const activeWarehouses = useMemo<WarehouseLocation[]>(() => {
    const list =
      warehousesData?.warehouses && warehousesData.warehouses.length > 0
        ? warehousesData.warehouses
        : getDefaultWarehousesForStore();
    const active = list.filter((w) => w.isActive !== false);
    return active.length > 0 ? active : list;
  }, [warehousesData]);

  const defaultMainWarehouse = useMemo<WarehouseLocation>(() => {
    return activeWarehouses.find((w) => w.isMainSalesFloor) || activeWarehouses[0];
  }, [activeWarehouses]);

  // Collaborator-specific warehouse billing permissions assigned by the Store Admin
  const assignedCollabWarehouseIds = useMemo<string[]>(() => {
    if (isAdminUser) return [];
    const raw =
      matchedCollabAccount?.allowedWarehouseIds ||
      effectiveSalesPerms?.allowedWarehouseIds ||
      userSession?.allowedWarehouseIds ||
      [];
    return Array.from(
      new Set(
        raw
          .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          .map((id) => id.trim())
      )
    );
  }, [isAdminUser, matchedCollabAccount, effectiveSalesPerms, userSession]);

  const allowedPosWarehouses = useMemo<WarehouseLocation[]>(() => {
    if (isAdminUser || assignedCollabWarehouseIds.length === 0) {
      return activeWarehouses;
    }
    const filtered = activeWarehouses.filter((w) => assignedCollabWarehouseIds.includes(w.id));
    return filtered.length > 0 ? filtered : activeWarehouses;
  }, [isAdminUser, assignedCollabWarehouseIds, activeWarehouses]);

  const isCollabWarehouseRestricted =
    !isAdminUser &&
    assignedCollabWarehouseIds.length > 0 &&
    allowedPosWarehouses.length < activeWarehouses.length;

  const defaultAllowedWarehouse = useMemo<WarehouseLocation>(() => {
    return (
      allowedPosWarehouses.find((w) => w.isMainSalesFloor) ||
      allowedPosWarehouses[0] ||
      defaultMainWarehouse
    );
  }, [allowedPosWarehouses, defaultMainWarehouse]);

  const companyKey = (storeSettings.companyId || 'gosen').toLowerCase();

  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(`stockmaster_pos_warehouse_${companyKey}`);
      if (saved) return saved;
    } catch {}
    return 'principal';
  });

  // Ensure selectedWarehouseId always points to an authorized active warehouse of the current store
  useEffect(() => {
    if (!allowedPosWarehouses.some((w) => w.id === selectedWarehouseId)) {
      const nextWhId = defaultAllowedWarehouse?.id || 'principal';
      setSelectedWarehouseId(nextWhId);
      try {
        localStorage.setItem(`stockmaster_pos_warehouse_${companyKey}`, nextWhId);
      } catch {}
    }
  }, [allowedPosWarehouses, selectedWarehouseId, defaultAllowedWarehouse, companyKey]);

  const selectedWarehouse = useMemo<WarehouseLocation>(() => {
    return (
      allowedPosWarehouses.find((w) => w.id === selectedWarehouseId) ||
      defaultAllowedWarehouse || {
        id: 'principal',
        code: 'PRINCIPAL',
        name: 'Tienda Principal (Sala de Ventas)',
        isMainSalesFloor: true,
        isActive: true,
        createdAt: Date.now(),
      }
    );
  }, [allowedPosWarehouses, selectedWarehouseId, defaultAllowedWarehouse]);

  const isWarehousesModuleEnabled = useMemo(() => {
    return !storeSettings.allowedModules || storeSettings.allowedModules.includes('warehouses');
  }, [storeSettings.allowedModules]);

  const canUseCreditContract = useMemo(() => {
    return isStoreCreditContractEnabled(storeSettings);
  }, [storeSettings]);

  const canUseWarrantyModule = useMemo(() => {
    return isStoreWarrantyModuleEnabled(storeSettings);
  }, [storeSettings]);

  // Helper to get available stock of a product in the currently selected POS warehouse
  const getPosWarehouseStock = (product: Product | undefined, whIdOverride?: string): number => {
    if (!product) return 0;
    if (!isWarehousesModuleEnabled) return Math.max(0, Math.round(Number(product.stock) || 0));
    const targetWhId = whIdOverride || selectedWarehouse.id;
    return getProductStockInWarehouse(product, targetWhId, activeWarehouses);
  };

  // Helper to find all other active warehouses where a product currently has stock > 0
  const getOtherWarehousesWithStock = (
    product: Product | undefined
  ): Array<{ warehouse: WarehouseLocation; stock: number }> => {
    if (!product || !isWarehousesModuleEnabled) return [];
    return activeWarehouses
      .filter((w) => w.id !== selectedWarehouse.id)
      .map((w) => ({
        warehouse: w,
        stock: getProductStockInWarehouse(product, w.id, activeWarehouses),
      }))
      .filter((entry) => entry.stock > 0);
  };

  const [cart, setCart] = useState<SaleItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [discountType, setDiscountType] = useState<'amount' | 'percent'>('amount');
  const [discountValue, setDiscountValue] = useState<string>('');
  const [applyTax, setApplyTax] = useState<boolean>(false); // 15% ISV Honduras optional
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'card' | 'transfer' | 'credit' | 'other'>('cash');
  const [cashGiven, setCashGiven] = useState<string>('');
  const [creditInitialDeposit, setCreditInitialDeposit] = useState<string>('');
  const [creditDueDate, setCreditDueDate] = useState<string>('');
  const [customerName, setCustomerName] = useState<string>('Consumidor Final');
  const [customerRtn, setCustomerRtn] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [customerAddressPos, setCustomerAddressPos] = useState<string>('');
  const [creditTotalPriceInput, setCreditTotalPriceInput] = useState<string>('');
  const [creditInstallmentsCount, setCreditInstallmentsCount] = useState<string>('6');
  const [creditCustomQuota, setCreditCustomQuota] = useState<string>('');
  const [creditArticleBrand, setCreditArticleBrand] = useState<string>('');
  const [creditArticleModel, setCreditArticleModel] = useState<string>('');
  const [creditPaymentFrequencyPos, setCreditPaymentFrequencyPos] = useState<
    'daily' | 'weekly' | 'biweekly' | 'monthly'
  >('weekly');
  const [creditAssignedCollectorPos, setCreditAssignedCollectorPos] = useState<string>('');
  const [posIncludeShipping, setPosIncludeShipping] = useState<boolean>(false);
  const [posShippingCostInput, setPosShippingCostInput] = useState<string>('');
  const [posShippingMarginMode, setPosShippingMarginMode] = useState<'amount' | 'percent'>('amount');
  const [posShippingMarginInput, setPosShippingMarginInput] = useState<string>('');
  const [posShippingApplyTo, setPosShippingApplyTo] = useState<'credit' | 'cash'>('credit');
  const [posShippingNotes, setPosShippingNotes] = useState<string>('');
  const lastConsumedCreditHandoffRef = useRef<string | null>(null);

  useEffect(() => {
    if (!pendingCreditHandoff) return;
    if (lastConsumedCreditHandoffRef.current === pendingCreditHandoff.id) return;
    lastConsumedCreditHandoffRef.current = pendingCreditHandoff.id;

    const prod = pendingCreditHandoff.product;
    let targetWh = selectedWarehouse;
    let availableStock = getPosWarehouseStock(prod, targetWh.id);
    if (availableStock <= 0) {
      const allowedOther = getOtherWarehousesWithStock(prod).find((loc) =>
        allowedPosWarehouses.some((w) => w.id === loc.warehouse.id)
      );
      if (allowedOther) {
        targetWh = allowedOther.warehouse;
        availableStock = allowedOther.stock;
        setSelectedWarehouseId(allowedOther.warehouse.id);
        try {
          localStorage.setItem(`stockmaster_pos_warehouse_${companyKey}`, allowedOther.warehouse.id);
        } catch {}
      } else if (!isWarehousesModuleEnabled) {
        availableStock = Math.max(0, Number(prod.stock) || 0);
      }
    }

    const basePrice = Number(prod.price) || 0;
    const assignedUnitDiscount = Math.min(basePrice, Math.max(0, Number(prod.discount) || 0));
    const effectiveCashUnitPrice = Math.max(
      0,
      Number((basePrice - assignedUnitDiscount).toFixed(2))
    );

    const stipulatedItem: SaleItem = {
      productId: prod.id,
      code: prod.code,
      name: prod.name,
      category: prod.category,
      size: prod.size,
      originalPrice: basePrice,
      cashPrice: effectiveCashUnitPrice,
      creditPrice: pendingCreditHandoff.creditTotal,
      unitDiscount: assignedUnitDiscount,
      price: effectiveCashUnitPrice,
      cost: Number(prod.cost) || 0,
      quantity: 1,
      subtotal: effectiveCashUnitPrice,
      warehouseId: targetWh.id,
      warehouseName: targetWh.name,
    };

    const daysOffset =
      pendingCreditHandoff.frequency === 'weekly'
        ? 7
        : pendingCreditHandoff.frequency === 'biweekly'
        ? 15
        : 30;
    const defaultNextDate = new Date(Date.now() + daysOffset * 86400000)
      .toISOString()
      .split('T')[0];

    setActiveSubTabState('pos');
    onSubTabChange?.('pos');
    setCart([stipulatedItem]);
    setDiscountType('amount');
    setDiscountValue('');
    setApplyTax(false);
    setPaymentMethod('credit');
    setCreditTotalPriceInput(pendingCreditHandoff.creditTotal.toFixed(2));
    setCreditInitialDeposit(pendingCreditHandoff.downPayment.toFixed(2));
    setCreditInstallmentsCount(String(pendingCreditHandoff.installments));
    setCreditPaymentFrequencyPos(pendingCreditHandoff.frequency);
    setCreditCustomQuota(pendingCreditHandoff.installmentAmount.toFixed(2));
    setCreditDueDate(defaultNextDate);
    if (pendingCreditHandoff.shippingEnabled && (pendingCreditHandoff.shippingCharge || 0) > 0) {
      setPosIncludeShipping(true);
      setPosShippingCostInput(
        (pendingCreditHandoff.shippingCost || 0) > 0
          ? Number(pendingCreditHandoff.shippingCost).toFixed(2)
          : ''
      );
      setPosShippingMarginMode('amount');
      setPosShippingMarginInput(
        (pendingCreditHandoff.shippingProfit || 0) > 0
          ? Number(pendingCreditHandoff.shippingProfit).toFixed(2)
          : ''
      );
      setPosShippingApplyTo(pendingCreditHandoff.shippingApplyTo === 'cash' ? 'cash' : 'credit');
      setPosShippingNotes('');
    } else {
      setPosIncludeShipping(false);
      setPosShippingCostInput('');
      setPosShippingMarginMode('amount');
      setPosShippingMarginInput('');
      setPosShippingApplyTo('credit');
      setPosShippingNotes('');
    }
    if (mobilePosTab === 'catalog') {
      setMobilePosTab('cart');
    }

    const freqLabel =
      pendingCreditHandoff.frequency === 'weekly'
        ? 'semanales'
        : pendingCreditHandoff.frequency === 'biweekly'
        ? 'quincenales'
        : 'mensuales';
    const handoffShippingText =
      pendingCreditHandoff.shippingEnabled && (pendingCreditHandoff.shippingCharge || 0) > 0
        ? ` · Envío L. ${Number(pendingCreditHandoff.shippingCharge).toFixed(2)} (${
            pendingCreditHandoff.shippingApplyTo === 'cash' ? 'al contado' : 'al crédito'
          })`
        : '';

    if (availableStock <= 0) {
      showToast(
        `"${prod.name}" cargado en POS al crédito (Total L. ${pendingCreditHandoff.creditTotal.toFixed(2)}${handoffShippingText}), pero aparece con stock 0 en bodega.`,
        'warning'
      );
    } else {
      showToast(
        `Plan al crédito cargado en POS: L. ${pendingCreditHandoff.creditTotal.toFixed(2)}${handoffShippingText} · Prima L. ${pendingCreditHandoff.downPayment.toFixed(2)} · ${pendingCreditHandoff.installments} cuotas ${freqLabel} de L. ${pendingCreditHandoff.installmentAmount.toFixed(2)}.`,
        'success'
      );
    }

    onConsumeCreditHandoff?.();
  }, [pendingCreditHandoff]);

  const [receiptModalTab, setReceiptModalTab] = useState<'both' | 'ticket' | 'contract'>('both');
  const [showInvoiceTemplateModal, setShowInvoiceTemplateModal] = useState<boolean>(false);
  const [draftInvoiceTemplate, setDraftInvoiceTemplate] = useState<InvoiceTemplateConfig>(() =>
    getEffectiveInvoiceTemplate(storeSettings)
  );
  const [draftReceiptFooterText, setDraftReceiptFooterText] = useState<string>(
    storeSettings.receiptFooterText !== undefined
      ? storeSettings.receiptFooterText
      : '¡Gracias por su compra! Vuelva pronto.'
  );
  const lastTemplateCompanyRef = useRef<string>(storeSettings.companyId || 'gosen');

  useEffect(() => {
    const activeSlug = storeSettings.companyId || 'gosen';
    if (lastTemplateCompanyRef.current !== activeSlug) {
      lastTemplateCompanyRef.current = activeSlug;
      setHasCustomIssuerTyped(false);
    }
    if (!showInvoiceTemplateModal) {
      setDraftInvoiceTemplate(getEffectiveInvoiceTemplate(storeSettings));
      setDraftReceiptFooterText(
        storeSettings.receiptFooterText !== undefined
          ? storeSettings.receiptFooterText
          : '¡Gracias por su compra! Vuelva pronto.'
      );
    }
  }, [storeSettings, showInvoiceTemplateModal]);

  const handleUpdateDraftTemplate = (nextTemplate: InvoiceTemplateConfig) => {
    const prevDefaultIssuer = (draftInvoiceTemplate.defaultIssuerName || '').trim();
    const nextDefaultIssuer = (nextTemplate.defaultIssuerName || '').trim();

    setDraftInvoiceTemplate(nextTemplate);

    if (nextDefaultIssuer !== prevDefaultIssuer) {
      setHasCustomIssuerTyped(false);
      setInvoiceIssuerName(
        resolveInvoiceIssuerName(userSession?.userName, nextDefaultIssuer, 'Administrador')
      );
      if (
        completedSale &&
        nextDefaultIssuer &&
        (isGenericSystemAdminIssuer(completedSale.cashier) ||
          (completedSale.cashier || '').trim() === prevDefaultIssuer)
      ) {
        const updatedSale: SaleRecord = {
          ...completedSale,
          cashier: nextDefaultIssuer,
        };
        setCompletedSale(updatedSale);
        if (onUpdateSale) {
          onUpdateSale(completedSale, updatedSale).catch(() => {});
        }
      }
    }

    const activeSlug = storeSettings.companyId || 'gosen';
    setCachedStoreSettings(
      {
        ...storeSettings,
        invoiceTemplate: nextTemplate,
        receiptFooterText: draftReceiptFooterText,
        updatedAt: Date.now(),
      },
      activeSlug
    );
  };

  const handleUpdateDraftFooter = (nextFooter: string) => {
    setDraftReceiptFooterText(nextFooter);
    const activeSlug = storeSettings.companyId || 'gosen';
    setCachedStoreSettings(
      {
        ...storeSettings,
        invoiceTemplate: draftInvoiceTemplate,
        receiptFooterText: nextFooter,
        updatedAt: Date.now(),
      },
      activeSlug
    );
  };

  const effectiveInvoiceTemplate = useMemo(
    () =>
      getEffectiveInvoiceTemplate({
        ...storeSettings,
        invoiceTemplate: draftInvoiceTemplate,
        receiptFooterText: draftReceiptFooterText,
      }),
    [storeSettings, draftInvoiceTemplate, draftReceiptFooterText]
  );

  const [invoiceIssuerName, setInvoiceIssuerName] = useState<string>(() =>
    resolveInvoiceIssuerName(
      userSession?.userName,
      getEffectiveInvoiceTemplate(storeSettings).defaultIssuerName,
      'Administrador'
    )
  );
  const [hasCustomIssuerTyped, setHasCustomIssuerTyped] = useState<boolean>(false);

  useEffect(() => {
    if (!hasCustomIssuerTyped) {
      setInvoiceIssuerName(
        resolveInvoiceIssuerName(
          userSession?.userName,
          effectiveInvoiceTemplate.defaultIssuerName,
          'Administrador'
        )
      );
    }
  }, [effectiveInvoiceTemplate.defaultIssuerName, userSession?.userName, hasCustomIssuerTyped]);

  const [saleNotes, setSaleNotes] = useState<string>('');
  const [isSubmittingSale, setIsSubmittingSale] = useState<boolean>(false);
  const [showSaveQuotationModal, setShowSaveQuotationModal] = useState<boolean>(false);
  const [isSavingQuotation, setIsSavingQuotation] = useState<boolean>(false);
  const [activeResumedQuotationId, setActiveResumedQuotationId] = useState<string | null>(null);
  const [activeResumedQuotationNumber, setActiveResumedQuotationNumber] = useState<string | null>(
    null
  );

  const quotationsList = useMemo<PosQuotationRecord[]>(
    () => posFinanceData?.quotations || [],
    [posFinanceData?.quotations]
  );

  const pendingQuotationsCount = useMemo(
    () => quotationsList.filter((q) => q.status === 'pending').length,
    [quotationsList]
  );

  // Product Warranty state in POS & Receipt Modal (applicable to any product / sale)
  const getDefaultWarrantyTermsForStore = () => {
    const fromTpl = (effectiveInvoiceTemplate.warrantyPolicyText || '').trim();
    if (fromTpl) return fromTpl;
    return 'Garantía válida únicamente por defectos de fabricación presentando esta factura o ticket original. Quedan excluidos daños por mal uso, golpes, humedad, caídas, instalaciones eléctricas defectuosas, alto/bajo voltaje o revisión por personal no autorizado.';
  };

  const [posIncludeWarranty, setPosIncludeWarranty] = useState<boolean>(false);
  const [posWarrantyDuration, setPosWarrantyDuration] = useState<string>('30 Días');
  const [posWarrantySerialNotes, setPosWarrantySerialNotes] = useState<string>('');
  const [posWarrantyTerms, setPosWarrantyTerms] = useState<string>('');
  const [showPosWarrantyDetails, setShowPosWarrantyDetails] = useState<boolean>(false);

  const handleSelectPosWarehouse = (newWhId: string) => {
    const targetWh = allowedPosWarehouses.find((w) => w.id === newWhId);
    if (!targetWh) {
      showToast(
        `Tu usuario no tiene autorización para facturar desde esa bodega. Bodega(s) autorizada(s): ${allowedPosWarehouses
          .map((w) => w.name)
          .join(', ')}.`,
        'warning'
      );
      return;
    }
    setSelectedWarehouseId(newWhId);
    try {
      localStorage.setItem(`stockmaster_pos_warehouse_${companyKey}`, newWhId);
    } catch {}

    // Preserve cart items that are already assigned to another warehouse; only validate legacy untagged items
    if (cart.length > 0) {
      let adjustedCount = 0;
      setCart((prevCart) => {
        const nextCart: SaleItem[] = [];
        for (const item of prevCart) {
          if (item.warehouseId && item.warehouseId !== newWhId) {
            nextCart.push(item);
            continue;
          }
          const prod = inventory.find((p) => p.code === item.code);
          const availInNewWh = getPosWarehouseStock(prod, newWhId);
          if (availInNewWh <= 0) {
            adjustedCount++;
            continue;
          }
          if (item.quantity > availInNewWh) {
            adjustedCount++;
            nextCart.push({
              ...item,
              warehouseId: newWhId,
              warehouseName: targetWh.name,
              quantity: availInNewWh,
              subtotal: Number((availInNewWh * item.price).toFixed(2)),
            });
          } else {
            nextCart.push({
              ...item,
              warehouseId: item.warehouseId || newWhId,
              warehouseName: item.warehouseName || targetWh.name,
            });
          }
        }
        return nextCart;
      });

      if (adjustedCount > 0) {
        showToast(
          `Catálogo cambiado a "${targetWh.name}". Se ajustaron ${adjustedCount} artículo(s) sin existencia en esa bodega.`,
          'warning'
        );
      } else {
        showToast(`Vendiendo desde: ${targetWh.name}`, 'info');
      }
    } else {
      showToast(`Bodega seleccionada para venta: ${targetWh.name}`, 'info');
    }
  };

  // Completed sale receipt modal
  const [completedSale, setCompletedSale] = useState<SaleRecord | null>(null);
  const [showReceiptModal, setShowReceiptModal] = useState<boolean>(false);
  const [receiptWhatsAppPhone, setReceiptWhatsAppPhone] = useState<string>('');
  const [receiptPrinterFormat, setReceiptPrinterFormat] = useState<PrinterPaperFormat>(() =>
    getPreferredPrinterFormat(storeSettings)
  );
  const [showSalesReportPrintModal, setShowSalesReportPrintModal] = useState<boolean>(false);

  // Debounced persistence for inline Receipt Modal edits (prevents overlapping Firestore writes on every keystroke)
  const pendingReceiptEditRef = useRef<{
    original: SaleRecord;
    updated: SaleRecord;
  } | null>(null);
  const pendingReceiptTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushReceiptSaleUpdate = async () => {
    if (pendingReceiptTimerRef.current) {
      clearTimeout(pendingReceiptTimerRef.current);
      pendingReceiptTimerRef.current = null;
    }
    const pending = pendingReceiptEditRef.current;
    pendingReceiptEditRef.current = null;
    if (pending && onUpdateSale) {
      await onUpdateSale(pending.original, pending.updated).catch(() => {});
    }
  };

  const queueReceiptSaleUpdate = (original: SaleRecord, updated: SaleRecord) => {
    if (pendingReceiptEditRef.current) {
      pendingReceiptEditRef.current.updated = updated;
    } else {
      pendingReceiptEditRef.current = { original, updated };
    }
    if (pendingReceiptTimerRef.current) {
      clearTimeout(pendingReceiptTimerRef.current);
    }
    pendingReceiptTimerRef.current = setTimeout(() => {
      flushReceiptSaleUpdate();
    }, 550);
  };

  useEffect(() => {
    return () => {
      if (pendingReceiptTimerRef.current) {
        clearTimeout(pendingReceiptTimerRef.current);
      }
    };
  }, []);

  // Sync WhatsApp phone whenever completedSale changes
  useEffect(() => {
    if (completedSale) {
      setReceiptWhatsAppPhone(completedSale.customerPhone || '');
      setReceiptPrinterFormat(getPreferredPrinterFormat(storeSettings));
    }
  }, [completedSale, storeSettings]);

  // ------------------ HISTORY STATE ------------------
  const [historySearch, setHistorySearch] = useState('');
  const [historyDateFilter, setHistoryDateFilter] = useState<
    'today' | 'yesterday' | 'today_yesterday' | 'week' | 'month' | 'all' | 'custom'
  >('all');
  const [historyYearFilter, setHistoryYearFilter] = useState<string>('all');
  const [historyMonthFilter, setHistoryMonthFilter] = useState<string>('all');
  const [historyDayFilter, setHistoryDayFilter] = useState<string>('all');
  const [historyExactDate, setHistoryExactDate] = useState<string>('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<'all' | 'completed' | 'cancelled'>('all');
  const [historyPaymentFilter, setHistoryPaymentFilter] = useState<'all' | 'cash' | 'card' | 'transfer' | 'credit'>('all');
  const [historySellerFilter, setHistorySellerFilter] = useState<'all' | 'admin' | 'collaborator'>('all');

  // Helper to resolve who made a sale (Name + Role: Administrador vs Colaborador)
  const getSaleSellerInfo = (
    sale: SaleRecord
  ): { name: string; role: UserRole; roleLabel: 'Administrador' | 'Colaborador' } => {
    const rawCashier = (sale.cashier || '').trim();
    const lowerCashier = rawCashier.toLowerCase();

    // Check if explicitly saved role exists
    let resolvedRole: UserRole | undefined =
      sale.cashierRole === 'admin' || sale.cashierRole === 'collaborator'
        ? sale.cashierRole
        : undefined;

    // If not explicitly saved on older records, check against registered users or standard admin labels
    if (!resolvedRole) {
      const matchedCollaborator = users.find(
        (u) =>
          u.name.trim().toLowerCase() === lowerCashier ||
          u.username.trim().toLowerCase() === lowerCashier
      );
      if (matchedCollaborator) {
        resolvedRole = matchedCollaborator.role || 'collaborator';
      } else if (
        !rawCashier ||
        lowerCashier === 'administrador' ||
        lowerCashier === 'admin' ||
        lowerCashier === 'caja principal' ||
        lowerCashier === 'cajero'
      ) {
        resolvedRole = 'admin';
      } else {
        resolvedRole = 'collaborator';
      }
    }

    const displayName = resolveInvoiceIssuerName(
      rawCashier,
      effectiveInvoiceTemplate.defaultIssuerName,
      resolvedRole === 'admin' ? 'Administrador' : 'Colaborador'
    );

    return {
      name: displayName,
      role: resolvedRole,
      roleLabel: resolvedRole === 'admin' ? 'Administrador' : 'Colaborador',
    };
  };

  const getFormattedSaleIssuer = (sale: SaleRecord): string => {
    return resolveInvoiceIssuerName(
      sale.cashier,
      effectiveInvoiceTemplate.defaultIssuerName,
      getSaleSellerInfo(sale).name
    );
  };

  // Cancel & Edit sale dialog state
  const [saleToCancel, setSaleToCancel] = useState<SaleRecord | null>(null);
  const [salePendingAdminAuth, setSalePendingAdminAuth] = useState<SaleRecord | null>(null);
  const [saleToEdit, setSaleToEdit] = useState<SaleRecord | null>(null);
  const [isCancelling, setIsCancelling] = useState<boolean>(false);

  const handleRequestCancelSale = (sale: SaleRecord) => {
    if (canCancelSales) {
      setSaleToCancel(sale);
    } else {
      setSalePendingAdminAuth(sale);
    }
  };

  // Printable receipt ref
  const receiptPrintRef = useRef<HTMLDivElement>(null);

  // Products belonging to the currently selected warehouse (when Warehouses module is active)
  const warehouseScopedInventory = useMemo(() => {
    if (!isWarehousesModuleEnabled) return inventory;
    return inventory.filter((p) => {
      const stockInWh = getProductStockInWarehouse(p, selectedWarehouse.id, activeWarehouses);
      if (stockInWh > 0) return true;
      // Also include if explicitly assigned a key in warehouseStocks for this non-main warehouse with stock > 0
      return false;
    });
  }, [inventory, isWarehousesModuleEnabled, selectedWarehouse.id, activeWarehouses]);

  // Available categories in the active warehouse (or full inventory if searching)
  const categories = useMemo(() => {
    const map = new Map<string, string>();
    const sourceList = isWarehousesModuleEnabled ? warehouseScopedInventory : inventory;
    sourceList.forEach((p) => {
      const cleaned = cleanCategoryName(p.category);
      if (cleaned) {
        const key = normalizeSearchText(cleaned);
        if (!map.has(key)) {
          map.set(key, cleaned);
        }
      }
    });
    return Array.from(map.values()).sort((a, b) =>
      a.localeCompare(b, 'es', { sensitivity: 'base' })
    );
  }, [inventory, warehouseScopedInventory, isWarehousesModuleEnabled]);

  // Filtered inventory catalog for POS:
  // - When NOT searching and Warehouses module is active: ONLY shows articles of the selected warehouse.
  // - When searching: searches across all articles so if an article is not in the selected warehouse, it tells the user exactly in which warehouse(s) it is available!
  const filteredCatalog = useMemo(() => {
    const raw = searchQuery.trim();
    if (!raw) {
      const baseList = isWarehousesModuleEnabled ? warehouseScopedInventory : inventory;
      return baseList.filter((item) => matchesCategoryFilter(item.category, selectedCategory));
    }

    // When searching, search across full inventory (respecting category if selected)
    const filtered = inventory.filter((item) => {
      if (selectedCategory !== 'all' && !matchesCategoryFilter(item.category, selectedCategory)) {
        return false;
      }
      return matchesProductSearch(item, raw);
    });

    return [...filtered].sort((a, b) => {
      // Prioritize items that DO have stock in the selected warehouse first
      const stockA = getPosWarehouseStock(a);
      const stockB = getPosWarehouseStock(b);
      if (stockA > 0 && stockB <= 0) return -1;
      if (stockB > 0 && stockA <= 0) return 1;

      const scoreA = scoreProductSearchRelevance(a, raw);
      const scoreB = scoreProductSearchRelevance(b, raw);
      if (scoreA !== scoreB) return scoreB - scoreA;
      return a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });
    });
  }, [
    inventory,
    warehouseScopedInventory,
    isWarehousesModuleEnabled,
    searchQuery,
    selectedCategory,
    selectedWarehouse.id,
    activeWarehouses,
  ]);

  // Fast O(1) Map for cart item counts to avoid O(N^2) scans during catalog render
  const cartQtyMap = useMemo(() => new Map(cart.map((it) => [it.code, it.quantity])), [cart]);

  // POS catalog display limit for silky smooth 60fps rendering with large inventories
  const [posDisplayLimit, setPosDisplayLimit] = useState<number>(36);

  useEffect(() => {
    setPosDisplayLimit(36);
  }, [selectedCategory, selectedWarehouse.id]);

  const displayedCatalog = useMemo(() => {
    if (searchQuery.trim()) {
      return filteredCatalog;
    }
    return filteredCatalog.slice(0, posDisplayLimit);
  }, [filteredCatalog, searchQuery, posDisplayLimit]);

  // Handle direct Enter in search bar (Barcode scanner instant scan or fast name/code entry)
  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const query = searchQuery.trim();
      if (!query) return;

      const cleanQuery = query.toLowerCase();
      const cleanRaw = cleanQuery.replace(/[-_\s]/g, '');

      const canFulfillMatch = (prod: Product | undefined) => {
        if (!prod) return false;
        if (getPosWarehouseStock(prod) > 0) return true;
        return getOtherWarehousesWithStock(prod).some((loc) =>
          allowedPosWarehouses.some((w) => w.id === loc.warehouse.id)
        );
      };

      // 1. Exact match by code or barcode
      const exactCodeMatch = inventory.find(
        (p) =>
          p.code.trim().toLowerCase() === cleanQuery ||
          p.code.trim().toLowerCase().replace(/[-_\s]/g, '') === cleanRaw
      );

      if (exactCodeMatch) {
        addToCart(exactCodeMatch);
        if (canFulfillMatch(exactCodeMatch)) {
          setSearchQuery('');
        }
        return;
      }

      // 2. Exact match by article name
      const exactNameMatch = inventory.find(
        (p) => p.name.trim().toLowerCase() === cleanQuery
      );

      if (exactNameMatch) {
        addToCart(exactNameMatch);
        if (canFulfillMatch(exactNameMatch)) {
          setSearchQuery('');
        }
        return;
      }

      // 3. If filtered results has exactly 1 matching product
      if (filteredCatalog.length === 1) {
        addToCart(filteredCatalog[0]);
        if (canFulfillMatch(filteredCatalog[0])) {
          setSearchQuery('');
        }
        return;
      }

      // 4. If filtered results has multiple matches, add the top match and inform cashier
      if (filteredCatalog.length > 1) {
        addToCart(filteredCatalog[0]);
        if (canFulfillMatch(filteredCatalog[0])) {
          showToast(
            `Agregado: "${filteredCatalog[0].name}" (${filteredCatalog.length} artículos encontrados para "${query}")`,
            'info'
          );
          setSearchQuery('');
        }
        return;
      }

      // 5. No matches found
      showToast(
        `No se encontró ningún artículo por nombre, código o código de barra: "${query}"`,
        'warning'
      );
    }
  };

  // Add product to cart with stock validation in the resolved warehouse & automatic per-article discount
  const addToCart = (product: Product) => {
    let targetWh = selectedWarehouse;
    let availableStock = getPosWarehouseStock(product, targetWh.id);
    const otherLocations = getOtherWarehousesWithStock(product);
    const allowedOtherLocations = otherLocations.filter((loc) =>
      allowedPosWarehouses.some((w) => w.id === loc.warehouse.id)
    );
    if (availableStock <= 0) {
      if (allowedOtherLocations.length > 0) {
        const bestAlt = allowedOtherLocations[0];
        targetWh = bestAlt.warehouse;
        availableStock = bestAlt.stock;
        if (cart.length === 0) {
          setSelectedWarehouseId(bestAlt.warehouse.id);
          try {
            localStorage.setItem(`stockmaster_pos_warehouse_${companyKey}`, bestAlt.warehouse.id);
          } catch {}
        }
        showToast(
          `Agregado "${product.name}" desde "${bestAlt.warehouse.name}" (${bestAlt.stock} uds disponibles).`,
          'info'
        );
      } else if (otherLocations.length > 0) {
        const otherText = otherLocations
          .map((loc) => `${loc.warehouse.name} (${loc.stock} uds)`)
          .join(', ');
        showToast(
          `El artículo "${product.name}" tiene existencia en ${otherText}, pero tu usuario solo está autorizado para facturar desde: ${allowedPosWarehouses
            .map((w) => w.name)
            .join(', ')}.`,
          'warning'
        );
        return;
      } else if (!isWarehousesModuleEnabled && (Number(product.stock) || 0) > 0) {
        availableStock = Number(product.stock) || 1;
      } else {
        showToast(`El producto "${product.name}" está agotado en todas las bodegas (Stock 0)`, 'error');
        return;
      }
    }

    const basePrice = Number(product.price) || 0;
    const assignedUnitDiscount = Math.min(
      basePrice,
      Math.max(0, Number(product.discount) || 0)
    );
    const effectiveUnitPrice = Math.max(0, Number((basePrice - assignedUnitDiscount).toFixed(2)));

    setCart((prevCart) => {
      const existingIndex = prevCart.findIndex((it) => it.code === product.code);
      if (existingIndex >= 0) {
        const existingItem = prevCart[existingIndex];
        const existingWhId = existingItem.warehouseId || targetWh.id;
        const existingWhName =
          existingItem.warehouseName ||
          activeWarehouses.find((w) => w.id === existingWhId)?.name ||
          targetWh.name;
        const existingWhStock = getPosWarehouseStock(product, existingWhId);
        const currentQty = existingItem.quantity;
        if (currentQty + 1 > existingWhStock) {
          showToast(
            `Stock máximo alcanzado en ${existingWhName} para "${product.name}". Disponible: ${existingWhStock}`,
            'warning'
          );
          return prevCart;
        }
        const updated = [...prevCart];
        const newQty = currentQty + 1;
        updated[existingIndex] = {
          ...existingItem,
          warehouseId: existingWhId,
          warehouseName: existingWhName,
          quantity: newQty,
          subtotal: Number((newQty * existingItem.price).toFixed(2)),
        };
        return updated;
      } else {
        const prodColors = getProductColors(product);
        const firstAvailableColor =
          prodColors.find((col) => {
            const cQty = getProductColorStock(product, col);
            return cQty === undefined || cQty > 0;
          }) || prodColors[0];
        return [
          ...prevCart,
          {
            productId: product.id,
            code: product.code,
            name: product.name,
            category: product.category,
            size: product.size,
            selectedColor: firstAvailableColor,
            originalPrice: basePrice,
            cashPrice: effectiveUnitPrice,
            creditPrice:
              product.creditPrice !== undefined && Number(product.creditPrice) > 0
                ? Number(product.creditPrice)
                : undefined,
            unitDiscount: assignedUnitDiscount,
            price: effectiveUnitPrice,
            cost: Number(product.cost) || 0,
            quantity: 1,
            subtotal: effectiveUnitPrice,
            warehouseId: targetWh.id,
            warehouseName: targetWh.name,
          },
        ];
      }
    });
  };

  const updateCartItemColor = (code: string, colorName: string) => {
    setCart((prev) =>
      prev.map((item) =>
        item.code === code ? { ...item, selectedColor: colorName || undefined } : item
      )
    );
  };

  // Update item quantity in cart (checks the item's own warehouse stock)
  const updateCartQuantity = (code: string, newQty: number) => {
    const product = inventory.find((p) => p.code === code);

    if (newQty <= 0) {
      removeFromCart(code);
      return;
    }

    setCart((prev) =>
      prev.map((item) => {
        if (item.code === code) {
          const itemWhId = item.warehouseId || selectedWarehouse.id;
          const itemWhName =
            item.warehouseName ||
            activeWarehouses.find((w) => w.id === itemWhId)?.name ||
            selectedWarehouse.name;
          const availableStock = product ? getPosWarehouseStock(product, itemWhId) : 9999;
          let finalQty = newQty;
          if (finalQty > availableStock) {
            showToast(
              `No puedes agregar más de ${availableStock} unidades disponibles en ${itemWhName}.`,
              'warning'
            );
            finalQty = Math.max(1, availableStock);
          }
          return {
            ...item,
            quantity: finalQty,
            subtotal: Number((finalQty * item.price).toFixed(2)),
          };
        }
        return item;
      })
    );
  };

  // Update per-unit price directly in the POS cart (essential when product base price is 0 or negotiated)
  const updateCartItemPrice = (code: string, rawPrice: number) => {
    const cleanPrice = Math.max(0, Number(rawPrice) || 0);
    setCart((prev) =>
      prev.map((item) => {
        if (item.code !== code) return item;
        const nextOrig =
          item.originalPrice !== undefined && Number(item.originalPrice) >= cleanPrice
            ? Number(item.originalPrice)
            : cleanPrice;
        const nextUnitDiscount =
          item.originalPrice !== undefined && Number(item.originalPrice) > cleanPrice
            ? Number((Number(item.originalPrice) - cleanPrice).toFixed(2))
            : 0;
        return {
          ...item,
          originalPrice: nextOrig,
          cashPrice: cleanPrice,
          unitDiscount: nextUnitDiscount,
          price: cleanPrice,
          subtotal: Number((cleanPrice * item.quantity).toFixed(2)),
        };
      })
    );
  };

  // Update per-unit discount for a specific item in the cart
  const updateCartItemDiscount = (code: string, rawDiscount: number) => {
    setCart((prev) =>
      prev.map((item) => {
        if (item.code === code) {
          const basePrice =
            item.originalPrice !== undefined ? Number(item.originalPrice) : Number(item.price) || 0;
          const clampedDiscount = Math.min(
            basePrice,
            Math.max(0, Number(rawDiscount) || 0)
          );
          const effectivePrice = Math.max(0, Number((basePrice - clampedDiscount).toFixed(2)));
          return {
            ...item,
            originalPrice: basePrice,
            cashPrice: effectivePrice,
            unitDiscount: clampedDiscount,
            price: effectivePrice,
            subtotal: Number((effectivePrice * item.quantity).toFixed(2)),
          };
        }
        return item;
      })
    );
  };

  // Generate a unique, human-readable warranty code for an individual article
  const generateUniqueWarrantyCode = (itemCode?: string, unitIndex?: number): string => {
    const cleanSku = String(itemCode || 'ART')
      .replace(/[^a-zA-Z0-9]/g, '')
      .toUpperCase()
      .slice(0, 4) || 'ART';
    const now = new Date();
    const datePart = `${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const randPart = Math.floor(1000 + Math.random() * 9000);
    const suffix = unitIndex !== undefined ? `-U${unitIndex + 1}` : '';
    return `GAR-${cleanSku}-${datePart}-${randPart}${suffix}`;
  };

  // Parse warranty duration label into days to calculate exact expiration and remaining days
  const parseWarrantyDurationDays = (durationLabel?: string): number => {
    const raw = String(durationLabel || '30 Días').trim().toLowerCase();
    const numMatch = raw.match(/(\d+)/);
    const num = numMatch ? parseInt(numMatch[1], 10) : 30;
    if (raw.includes('año') || raw.includes('ano') || raw.includes('year')) {
      return num * 365;
    }
    if (raw.includes('mes') || raw.includes('month')) {
      return num * 30;
    }
    if (raw.includes('semana') || raw.includes('week')) {
      return num * 7;
    }
    return num > 0 ? num : 30;
  };

  // Update individual article warranty fields inside the POS cart
  const updateCartItemWarranty = (
    code: string,
    updates: Partial<
      Pick<
        SaleItem,
        'hasWarranty' | 'warrantyCode' | 'warrantyCodes' | 'warrantyDuration' | 'warrantyNotes'
      >
    >
  ) => {
    const nextCart = cart.map((item) => {
      if (item.code !== code) return item;
      const nextItem: SaleItem = {
        ...item,
        ...updates,
      };
      if (updates.warrantyCodes) {
        const nonEmpty = updates.warrantyCodes.map((c) => c.trim()).filter(Boolean);
        nextItem.warrantyCode = nonEmpty.join(', ');
      }
      return nextItem;
    });
    setCart(nextCart);
    const anyItemHasWarranty = nextCart.some(
      (it) =>
        it.hasWarranty === true ||
        Boolean(it.warrantyCode && it.warrantyCode.trim()) ||
        Boolean(it.warrantyCodes && it.warrantyCodes.some((c) => c && c.trim()))
    );
    if (anyItemHasWarranty) {
      setPosIncludeWarranty(true);
    } else if (updates.hasWarranty === false) {
      setPosIncludeWarranty(false);
    }
  };

  // State for the dedicated "Consultar Garantía" module
  const [warrantyLookupQuery, setWarrantyLookupQuery] = useState('');
  const [warrantyStatusFilter, setWarrantyStatusFilter] = useState<
    'all' | 'active' | 'disabled' | 'expired' | 'all-sold'
  >('all');
  const [editingWarrantyItemKey, setEditingWarrantyItemKey] = useState<string | null>(null);
  const [draftItemWarrantyCode, setDraftItemWarrantyCode] = useState('');
  const [draftItemWarrantyDuration, setDraftItemWarrantyDuration] = useState('30 Días');
  const [draftItemWarrantyNotes, setDraftItemWarrantyNotes] = useState('');
  const [warrantyToDeactivate, setWarrantyToDeactivate] = useState<{
    sale: SaleRecord;
    itemIdx: number;
    itemName: string;
    warrantyCode: string;
  } | null>(null);
  const [warrantyDeactivateReason, setWarrantyDeactivateReason] = useState('');
  const [warrantyToDelete, setWarrantyToDelete] = useState<{
    sale: SaleRecord;
    itemIdx: number;
    itemName: string;
    warrantyCode: string;
  } | null>(null);
  const [isUpdatingWarrantyStatus, setIsUpdatingWarrantyStatus] = useState(false);

  const handleToggleItemWarrantyDisabled = async (
    sale: SaleRecord,
    itemIdx: number,
    disable: boolean,
    reason?: string
  ) => {
    if (!onUpdateSale) return;
    setIsUpdatingWarrantyStatus(true);
    try {
      const targetItem = sale.items[itemIdx];
      if (!targetItem) return;
      const nowMs = Date.now();
      const actor = userSession?.userName || 'Administrador';
      const fallbackDur =
        targetItem.warrantyDuration || sale.warrantyInfo?.durationLabel || '30 Días';

      const updatedItems: SaleItem[] = sale.items.map((it, idx) => {
        if (idx === itemIdx) {
          if (disable) {
            return {
              ...it,
              hasWarranty: true,
              warrantyDuration: fallbackDur,
              warrantyDisabled: true,
              warrantyDisabledAt: nowMs,
              warrantyDisabledBy: actor,
              warrantyDisabledReason: reason?.trim() || undefined,
            };
          }
          const {
            warrantyDisabled: _wd,
            warrantyDisabledAt: _wda,
            warrantyDisabledBy: _wdb,
            warrantyDisabledReason: _wdr,
            ...rest
          } = it;
          return {
            ...rest,
            hasWarranty: true,
            warrantyDuration: fallbackDur,
          };
        }
        // Materialize sibling items ONLY on legacy invoices that had zero explicit per-item warranty choices
        const saleHasExplicitItemChoice = (sale.items || []).some(
          (si) =>
            si.hasWarranty === true ||
            si.hasWarranty === false ||
            Boolean(si.warrantyCode && si.warrantyCode.trim()) ||
            Boolean(si.warrantyCodes && si.warrantyCodes.some((c) => c && c.trim()))
        );
        if (!saleHasExplicitItemChoice && sale.warrantyInfo?.enabled && it.hasWarranty !== false && !it.hasWarranty) {
          return {
            ...it,
            hasWarranty: true,
            warrantyDuration: it.warrantyDuration || sale.warrantyInfo.durationLabel || '30 Días',
          };
        }
        return it;
      });

      const updatedSale: SaleRecord = {
        ...sale,
        items: updatedItems,
        warrantyInfo: sale.warrantyInfo
          ? {
              ...sale.warrantyInfo,
              enabled: disable ? sale.warrantyInfo.enabled : true,
            }
          : {
              enabled: true,
              durationLabel: fallbackDur,
              coverageTerms: getDefaultWarrantyTermsForStore(),
            },
        lastEditedBy: actor,
        lastEditedAt: new Date().toLocaleString('es-HN'),
      };

      await onUpdateSale(sale, updatedSale);
      if (completedSale && completedSale.id === sale.id) {
        setCompletedSale(updatedSale);
      }
      showToast(
        disable
          ? `Garantía desactivada para "${targetItem.name}" en factura ${sale.saleNumber}.`
          : `Garantía reactivada para "${targetItem.name}" en factura ${sale.saleNumber}.`,
        disable ? 'warning' : 'success'
      );
    } catch (err: any) {
      showToast(`No se pudo actualizar la garantía: ${err?.message || err}`, 'error');
    } finally {
      setIsUpdatingWarrantyStatus(false);
    }
  };

  const handleDeleteItemWarranty = async (sale: SaleRecord, itemIdx: number) => {
    if (!onUpdateSale) return;
    setIsUpdatingWarrantyStatus(true);
    try {
      const targetItem = sale.items[itemIdx];
      if (!targetItem) return;
      const actor = userSession?.userName || 'Administrador';

      const updatedItems: SaleItem[] = sale.items.map((it, idx) => {
        if (idx === itemIdx) {
          const {
            warrantyCode: _wc,
            warrantyCodes: _wcs,
            warrantyDuration: _wdur,
            warrantyNotes: _wn,
            warrantyDisabled: _wd,
            warrantyDisabledAt: _wda,
            warrantyDisabledBy: _wdb,
            warrantyDisabledReason: _wdr,
            ...rest
          } = it;
          return {
            ...rest,
            hasWarranty: false,
          };
        }
        const saleHasExplicitItemChoice = (sale.items || []).some(
          (si) =>
            si.hasWarranty === true ||
            si.hasWarranty === false ||
            Boolean(si.warrantyCode && si.warrantyCode.trim()) ||
            Boolean(si.warrantyCodes && si.warrantyCodes.some((c) => c && c.trim()))
        );
        if (!saleHasExplicitItemChoice && sale.warrantyInfo?.enabled && it.hasWarranty !== false) {
          return {
            ...it,
            hasWarranty: true,
            warrantyDuration: it.warrantyDuration || sale.warrantyInfo.durationLabel || '30 Días',
          };
        }
        return it;
      });

      const remainingWarrantyItems = updatedItems.filter((it) => {
        if (it.hasWarranty === false) return false;
        return Boolean(
          it.hasWarranty ||
            (it.warrantyCode && it.warrantyCode.trim()) ||
            (it.warrantyCodes && it.warrantyCodes.some((c) => c && c.trim()))
        );
      });

      const rebuiltSerialNotes = remainingWarrantyItems
        .map((it) => {
          const cStr =
            it.warrantyCodes && it.warrantyCodes.filter(Boolean).length > 0
              ? it.warrantyCodes.filter(Boolean).join(', ')
              : it.warrantyCode || '';
          if (!cStr && !it.warrantyNotes) return '';
          return `${it.name}${cStr ? ` [Cód. Garantía: ${cStr}]` : ''}${
            it.warrantyNotes ? ` - ${it.warrantyNotes}` : ''
          }`;
        })
        .filter(Boolean)
        .join(' | ');

      const hasRemaining = remainingWarrantyItems.length > 0;
      const updatedSale: SaleRecord = {
        ...sale,
        items: updatedItems,
        warrantyInfo: {
          enabled: hasRemaining,
          durationLabel: sale.warrantyInfo?.durationLabel || '30 Días',
          coverageTerms: sale.warrantyInfo?.coverageTerms || getDefaultWarrantyTermsForStore(),
          serialOrModelNotes: hasRemaining ? rebuiltSerialNotes : '',
        },
        lastEditedBy: actor,
        lastEditedAt: new Date().toLocaleString('es-HN'),
      };

      await onUpdateSale(sale, updatedSale);
      if (completedSale && completedSale.id === sale.id) {
        setCompletedSale(updatedSale);
      }
      if (editingWarrantyItemKey === `${sale.id}__${itemIdx}`) {
        setEditingWarrantyItemKey(null);
      }
      showToast(
        `Garantía eliminada de "${targetItem.name}" (factura ${sale.saleNumber} conservada).`,
        'success'
      );
    } catch (err: any) {
      showToast(`No se pudo eliminar la garantía: ${err?.message || err}`, 'error');
    } finally {
      setIsUpdatingWarrantyStatus(false);
    }
  };

  // Update per-unit credit price for a specific item in the cart when selling on credit
  const updateCartItemCreditPrice = (code: string, rawCreditPrice: number) => {
    const cleanCredit = Math.max(0, Number(rawCreditPrice) || 0);
    setCart((prev) =>
      prev.map((item) => {
        if (item.code === code) {
          return {
            ...item,
            creditPrice: cleanCredit > 0 ? cleanCredit : undefined,
          };
        }
        return item;
      })
    );
    setCreditTotalPriceInput('');
  };

  // Remove single item from cart
  const removeFromCart = (code: string) => {
    setCart((prev) => prev.filter((item) => item.code !== code));
  };

  // Loyalty Program State in POS
  const [selectedLoyaltyCustomerId, setSelectedLoyaltyCustomerId] = useState<string>('');
  const [redeemLoyaltyPoints, setRedeemLoyaltyPoints] = useState<boolean>(false);
  const [showCustomerFieldsPos, setShowCustomerFieldsPos] = useState<boolean>(false);

  const loyaltyConfig: LoyaltyProgramConfig = useMemo(
    () => ({
      enabled: posFinanceData?.loyaltyConfig?.enabled !== false,
      amountPerPoint: Math.max(1, Number(posFinanceData?.loyaltyConfig?.amountPerPoint) || 100),
      pointsEarnedPerStep: Math.max(
        1,
        Number(posFinanceData?.loyaltyConfig?.pointsEarnedPerStep) || 1
      ),
      lempirasPerPointRedeem: Math.max(
        0.1,
        Number(posFinanceData?.loyaltyConfig?.lempirasPerPointRedeem) || 5
      ),
      minPointsToRedeem: Math.max(
        1,
        Number(posFinanceData?.loyaltyConfig?.minPointsToRedeem) || 5
      ),
      welcomeBonusPoints: Math.max(
        0,
        Number(posFinanceData?.loyaltyConfig?.welcomeBonusPoints) || 0
      ),
    }),
    [posFinanceData?.loyaltyConfig]
  );

  const loyaltyCustomers: LoyaltyCustomerProfile[] = useMemo(
    () => posFinanceData?.loyaltyCustomers || [],
    [posFinanceData?.loyaltyCustomers]
  );

  // Auto-match customer by selected ID, phone number, or exact name
  const matchedLoyaltyCustomer = useMemo(() => {
    if (!loyaltyConfig.enabled) return null;
    if (selectedLoyaltyCustomerId) {
      const byId = loyaltyCustomers.find((c) => c.id === selectedLoyaltyCustomerId);
      if (byId) return byId;
    }
    const cleanDigits = customerPhone.replace(/\D/g, '');
    if (cleanDigits.length >= 7) {
      const byPhone = loyaltyCustomers.find(
        (c) => c.phone.replace(/\D/g, '') === cleanDigits
      );
      if (byPhone) return byPhone;
    }
    const cleanName = customerName.trim().toLowerCase();
    if (cleanName && cleanName !== 'consumidor final') {
      const byName = loyaltyCustomers.find((c) => c.name.trim().toLowerCase() === cleanName);
      if (byName) return byName;
    }
    return null;
  }, [
    loyaltyConfig.enabled,
    selectedLoyaltyCustomerId,
    customerPhone,
    customerName,
    loyaltyCustomers,
  ]);

  // Clear entire cart
  const clearCart = () => {
    setCart([]);
    setDiscountValue('');
    setCashGiven('');
    setCreditInitialDeposit('');
    setCreditDueDate('');
    setCustomerName('Consumidor Final');
    setCustomerRtn('');
    setCustomerPhone('');
    setCustomerAddressPos('');
    setCreditTotalPriceInput('');
    setCreditInstallmentsCount('6');
    setCreditCustomQuota('');
    setCreditArticleBrand('');
    setCreditArticleModel('');
    setCreditPaymentFrequencyPos('weekly');
    setCreditAssignedCollectorPos('');
    setPosIncludeShipping(false);
    setPosShippingCostInput('');
    setPosShippingMarginMode('amount');
    setPosShippingMarginInput('');
    setPosShippingApplyTo('credit');
    setPosShippingNotes('');
    setSaleNotes('');
    setPosIncludeWarranty(false);
    setPosWarrantyDuration('30 Días');
    setPosWarrantySerialNotes('');
    setPosWarrantyTerms('');
    setShowPosWarrantyDetails(false);
    setSelectedLoyaltyCustomerId('');
    setRedeemLoyaltyPoints(false);
    setActiveResumedQuotationId(null);
    setActiveResumedQuotationNumber(null);
    setMobilePosTab('catalog');
  };

  // Calculations for current cart
  const cartGrossSubtotal = useMemo(() => {
    return cart.reduce(
      (sum, it) =>
        sum + (it.originalPrice !== undefined ? Number(it.originalPrice) : it.price) * it.quantity,
      0
    );
  }, [cart]);

  const cartItemsDiscountTotal = useMemo(() => {
    return cart.reduce((sum, it) => sum + (Number(it.unitDiscount) || 0) * it.quantity, 0);
  }, [cart]);

  const cartSubtotal = useMemo(() => {
    return cart.reduce((sum, it) => sum + it.subtotal, 0);
  }, [cart]);

  const manualDiscountAmount = useMemo(() => {
    const rawVal = Math.max(0, parseFloat(discountValue) || 0);
    if (rawVal <= 0 || cartSubtotal <= 0) return 0;
    if (discountType === 'percent') {
      const clampedPct = Math.min(100, rawVal);
      return (cartSubtotal * clampedPct) / 100;
    }
    return Math.min(cartSubtotal, rawVal);
  }, [cartSubtotal, discountValue, discountType]);

  // Loyalty points redemption calculation
  const loyaltyRedemptionCalc = useMemo(() => {
    if (
      !loyaltyConfig.enabled ||
      !matchedLoyaltyCustomer ||
      !redeemLoyaltyPoints ||
      matchedLoyaltyCustomer.currentPoints < loyaltyConfig.minPointsToRedeem
    ) {
      return { pointsRedeemed: 0, discountLps: 0 };
    }
    const remainingAfterManual = Math.max(0, cartSubtotal - manualDiscountAmount);
    if (remainingAfterManual <= 0) return { pointsRedeemed: 0, discountLps: 0 };

    const maxPointsNeeded = Math.ceil(
      remainingAfterManual / loyaltyConfig.lempirasPerPointRedeem
    );
    const pointsToUse = Math.min(matchedLoyaltyCustomer.currentPoints, maxPointsNeeded);
    const discountLps = Math.min(
      remainingAfterManual,
      pointsToUse * loyaltyConfig.lempirasPerPointRedeem
    );
    return { pointsRedeemed: pointsToUse, discountLps };
  }, [
    loyaltyConfig,
    matchedLoyaltyCustomer,
    redeemLoyaltyPoints,
    cartSubtotal,
    manualDiscountAmount,
  ]);

  const discountAmount = useMemo(() => {
    return Number(Math.min(cartSubtotal, manualDiscountAmount + loyaltyRedemptionCalc.discountLps).toFixed(2));
  }, [cartSubtotal, manualDiscountAmount, loyaltyRedemptionCalc.discountLps]);

  const subtotalAfterDiscount = useMemo(() => {
    return Number(Math.max(0, cartSubtotal - discountAmount).toFixed(2));
  }, [cartSubtotal, discountAmount]);

  const taxAmount = useMemo(() => {
    return applyTax ? Number((subtotalAfterDiscount * 0.15).toFixed(2)) : 0;
  }, [applyTax, subtotalAfterDiscount]);

  // Shipping / Freight & Fuel calculations
  const posShippingCost = useMemo(() => {
    if (!posIncludeShipping) return 0;
    return Number(Math.max(0, parseFloat(posShippingCostInput) || 0).toFixed(2));
  }, [posIncludeShipping, posShippingCostInput]);

  const posShippingProfit = useMemo(() => {
    if (!posIncludeShipping) return 0;
    const rawMargin = Math.max(0, parseFloat(posShippingMarginInput) || 0);
    if (posShippingMarginMode === 'percent') {
      return Number(((posShippingCost * rawMargin) / 100).toFixed(2));
    }
    return Number(rawMargin.toFixed(2));
  }, [posIncludeShipping, posShippingCost, posShippingMarginMode, posShippingMarginInput]);

  const posShippingCharge = useMemo(() => {
    if (!posIncludeShipping) return 0;
    return Number((posShippingCost + posShippingProfit).toFixed(2));
  }, [posIncludeShipping, posShippingCost, posShippingProfit]);

  const shippingAddedToCredit =
    paymentMethod === 'credit' && posIncludeShipping && posShippingApplyTo === 'credit'
      ? posShippingCharge
      : 0;
  const shippingPaidCashInCredit =
    paymentMethod === 'credit' && posIncludeShipping && posShippingApplyTo === 'cash'
      ? posShippingCharge
      : 0;

  const cartTotal = useMemo(() => {
    return Number((subtotalAfterDiscount + taxAmount + posShippingCharge).toFixed(2));
  }, [subtotalAfterDiscount, taxAmount, posShippingCharge]);

  // Default Credit Total from per-item creditPrice (if defined in inventory or edited in cart), discount, and 15% ISV
  const defaultCartCreditCalc = useMemo(() => {
    const rawCreditSub = Number(
      cart
        .reduce((sum, it) => {
          const liveProd = inventory.find((p) => p.code === it.code);
          const itemCreditUnit =
            it.creditPrice !== undefined && Number(it.creditPrice) > 0
              ? Number(it.creditPrice)
              : liveProd?.creditPrice !== undefined && Number(liveProd.creditPrice) > 0
              ? Number(liveProd.creditPrice)
              : it.price;
          return sum + itemCreditUnit * it.quantity;
        }, 0)
        .toFixed(2)
    );
    const appliedDisc = Number(Math.min(rawCreditSub, discountAmount).toFixed(2));
    const afterDisc = Number(Math.max(0, rawCreditSub - appliedDisc).toFixed(2));
    const creditTax = applyTax ? Number((afterDisc * 0.15).toFixed(2)) : 0;
    const total = Number((afterDisc + creditTax).toFixed(2));
    return { rawCreditSub, appliedDisc, creditTax, total };
  }, [cart, inventory, discountAmount, applyTax]);

  const defaultCartCreditTotal = defaultCartCreditCalc.total;

  // Merchandise credit total (before shipping)
  const baseCreditTotal = useMemo(() => {
    const parsedManual = parseFloat(creditTotalPriceInput);
    if (!Number.isNaN(parsedManual) && parsedManual > 0) {
      return Number(parsedManual.toFixed(2));
    }
    return defaultCartCreditTotal;
  }, [creditTotalPriceInput, defaultCartCreditTotal]);

  // Portion of credit invoice that is financed in installments (includes shipping only when Sumar al Crédito)
  const financedCreditBase = useMemo(() => {
    return Number((baseCreditTotal + shippingAddedToCredit).toFixed(2));
  }, [baseCreditTotal, shippingAddedToCredit]);

  // Grand total of the credit invoice (merchandise credit + shipping fee)
  const effectiveCreditTotal = useMemo(() => {
    return Number((baseCreditTotal + posShippingCharge).toFixed(2));
  }, [baseCreditTotal, posShippingCharge]);

  const activeCheckoutTotal = paymentMethod === 'credit' ? effectiveCreditTotal : cartTotal;

  // Points that will be earned on this sale
  const pointsEarnedOnCurrentCart = useMemo(() => {
    if (!loyaltyConfig.enabled || activeCheckoutTotal <= 0) return 0;
    const hasRealCustomer =
      Boolean(matchedLoyaltyCustomer) ||
      (customerName.trim() !== '' &&
        customerName.trim().toLowerCase() !== 'consumidor final') ||
      customerPhone.replace(/\D/g, '').length >= 7;
    if (!hasRealCustomer) return 0;
    return (
      Math.floor(activeCheckoutTotal / loyaltyConfig.amountPerPoint) * loyaltyConfig.pointsEarnedPerStep
    );
  }, [loyaltyConfig, activeCheckoutTotal, matchedLoyaltyCustomer, customerName, customerPhone]);

  const totalCartItemsCount = useMemo(() => {
    return cart.reduce((sum, it) => sum + it.quantity, 0);
  }, [cart]);

  // Cash change calculation
  const numericCashGiven = parseFloat(cashGiven) || 0;
  const cashChange = Math.max(0, numericCashGiven - cartTotal);
  const isCashInsufficient =
    paymentMethod === 'cash' && cart.length > 0 && numericCashGiven < cartTotal;

  // Process checkout & execute sale
  const handleCheckout = async () => {
    if (cart.length === 0) {
      playSound('error');
      showToast('El carrito está vacío. Agrega productos para vender.', 'warning');
      return;
    }

    const isCreditCheckout = paymentMethod === 'credit';
    const hasManualCreditOverride = !Number.isNaN(parseFloat(creditTotalPriceInput)) && parseFloat(creditTotalPriceInput) > 0;

    // Guard against accidentally invoicing items at L. 0.00 (common when a catalog SKU has price: 0)
    for (const item of cart) {
      const liveProduct = inventory.find((p) => p.code === item.code);
      const effectiveItemCredit =
        item.creditPrice !== undefined && Number(item.creditPrice) > 0
          ? Number(item.creditPrice)
          : liveProduct?.creditPrice !== undefined && Number(liveProduct.creditPrice) > 0
          ? Number(liveProduct.creditPrice)
          : Number(item.price) || 0;
      const effectiveUnitCheck = isCreditCheckout ? effectiveItemCredit : Number(item.price) || 0;
      if (effectiveUnitCheck <= 0 && (Number(item.unitDiscount) || 0) <= 0 && !(isCreditCheckout && hasManualCreditOverride)) {
        playSound('error');
        showToast(
          `El artículo "${item.name}" tiene precio L. 0.00. Ingresa el precio unitario en el ticket antes de facturar.`,
          'warning'
        );
        return;
      }
    }

    // Verify stock availability per item against its resolved allowed warehouse right before saving
    const resolvedCartItems: SaleItem[] = [];
    for (const item of cart) {
      const liveProduct = inventory.find((p) => p.code === item.code);
      const preferredWhId = item.warehouseId || selectedWarehouse.id;
      const preferredWh =
        allowedPosWarehouses.find((w) => w.id === preferredWhId) || selectedWarehouse;
      const currentStock = liveProduct
        ? getProductStockInWarehouse(liveProduct, preferredWh.id, activeWarehouses)
        : 0;
      if (item.quantity <= currentStock) {
        resolvedCartItems.push({
          ...item,
          warehouseId: preferredWh.id,
          warehouseName: preferredWh.name,
        });
      } else {
        const altWithStock = liveProduct
          ? activeWarehouses
              .filter((w) => allowedPosWarehouses.some((aw) => aw.id === w.id))
              .map((w) => ({
                warehouse: w,
                stock: getProductStockInWarehouse(liveProduct, w.id, activeWarehouses),
              }))
              .find((loc) => loc.stock >= item.quantity)
          : undefined;
        if (altWithStock) {
          resolvedCartItems.push({
            ...item,
            warehouseId: altWithStock.warehouse.id,
            warehouseName: altWithStock.warehouse.name,
          });
        } else if (!isWarehousesModuleEnabled && (Number(liveProduct?.stock) || 0) >= item.quantity) {
          resolvedCartItems.push({
            ...item,
            warehouseId: preferredWh.id,
            warehouseName: preferredWh.name,
          });
        } else {
          playSound('error');
          showToast(
            `Stock insuficiente en "${preferredWh.name}" para "${item.name}". Solo hay ${currentStock} unidades disponibles en tu bodega autorizada.`,
            'error'
          );
          return;
        }
      }
    }

    const distinctSaleWhNames = Array.from(
      new Set(resolvedCartItems.map((it) => it.warehouseName).filter(Boolean))
    ) as string[];
    const primarySaleWhId = resolvedCartItems[0]?.warehouseId || selectedWarehouse.id;
    const saleWarehouseDisplayName =
      distinctSaleWhNames.length > 1
        ? distinctSaleWhNames.join(' + ')
        : distinctSaleWhNames[0] || selectedWarehouse.name;

    if (paymentMethod === 'cash' && numericCashGiven + 0.001 < cartTotal) {
      playSound('error');
      showToast(
        `El efectivo recibido (L. ${numericCashGiven.toFixed(2)}) es menor que el total a pagar (L. ${cartTotal.toFixed(2)})`,
        'error'
      );
      return;
    }

    if (paymentMethod === 'credit') {
      const cleanCust = customerName.trim();
      if (!cleanCust || cleanCust.toLowerCase() === 'consumidor final') {
        playSound('error');
        showToast(
          'Para una venta al Crédito / Fiado debes ingresar el nombre real del cliente.',
          'warning'
        );
        return;
      }
    }

    // Play classic cash register sound ("Ka-Ching!") immediately on button press
    playSound('cash-register');

    setIsSubmittingSale(true);
    try {
      const now = new Date();
      const dateFormatted = now.toLocaleDateString('es-HN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
      const saleNumber = `VTA-${now.getFullYear().toString().slice(-2)}${(now.getMonth() + 1).toString().padStart(2, '0')}${now.getDate().toString().padStart(2, '0')}-${Math.floor(1000 + Math.random() * 9000)}`;

      const isCredit = paymentMethod === 'credit';
      const hasShipping = posIncludeShipping && posShippingCharge > 0;
      const appliedShippingFee = hasShipping ? posShippingCharge : 0;
      const appliedShippingCost = hasShipping ? posShippingCost : 0;
      const appliedShippingProfit = hasShipping ? posShippingProfit : 0;
      const appliedShippingMode: 'credit' | 'cash' | undefined = hasShipping
        ? isCredit
          ? posShippingApplyTo
          : 'cash'
        : undefined;
      const shippingUpfrontCash =
        isCredit && hasShipping && posShippingApplyTo === 'cash' ? appliedShippingFee : 0;
      const finalSaleTotal = isCredit ? effectiveCreditTotal : cartTotal;
      const initialDeposit = isCredit
        ? Number(
            Math.min(financedCreditBase, Math.max(0, parseFloat(creditInitialDeposit) || 0)).toFixed(2)
          )
        : 0;
      const totalUpfrontCreditPaid = isCredit
        ? Number((initialDeposit + shippingUpfrontCash).toFixed(2))
        : 0;
      const computedBalanceDue = isCredit
        ? Math.max(0, Number((finalSaleTotal - totalUpfrontCreditPaid).toFixed(2)))
        : 0;
      const initialPaymentsList: CreditPaymentAbone[] = [];
      if (isCredit && initialDeposit > 0) {
        initialPaymentsList.push({
          id: `abn_init_${Date.now()}`,
          amount: initialDeposit,
          paymentMethod: 'cash',
          timestamp: Date.now(),
          date: dateFormatted,
          receivedBy: userSession?.userName || 'Administrador',
          notes: 'Prima / Abono inicial en compra',
        });
      }
      if (isCredit && shippingUpfrontCash > 0) {
        initialPaymentsList.push({
          id: `abn_ship_${Date.now() + 1}`,
          amount: shippingUpfrontCash,
          paymentMethod: 'cash',
          timestamp: Date.now() + 1,
          date: dateFormatted,
          receivedBy: userSession?.userName || 'Administrador',
          notes: `Envío / Flete cobrado al contado${
            posShippingNotes.trim() ? ` (${posShippingNotes.trim()})` : ''
          }`,
        });
      }

      // Compute loyalty points update if applicable
      const cleanCustName = customerName.trim() || matchedLoyaltyCustomer?.name || 'Consumidor Final';
      const cleanCustPhone = customerPhone.trim() || matchedLoyaltyCustomer?.phone || '';
      const cleanCustRtn = customerRtn.trim() || matchedLoyaltyCustomer?.rtn || '';

      const isLoyaltyEligible =
        loyaltyConfig.enabled &&
        (Boolean(matchedLoyaltyCustomer) ||
          (cleanCustName.toLowerCase() !== 'consumidor final' && cleanCustPhone.replace(/\D/g, '').length >= 7));

      const ptsRedeemed = isLoyaltyEligible ? loyaltyRedemptionCalc.pointsRedeemed : 0;
      const ptsDiscountLps = isLoyaltyEligible ? loyaltyRedemptionCalc.discountLps : 0;
      const ptsEarned = isLoyaltyEligible
        ? Math.floor(finalSaleTotal / loyaltyConfig.amountPerPoint) * loyaltyConfig.pointsEarnedPerStep
        : 0;

      const prevPtsBalance = matchedLoyaltyCustomer
        ? Number(matchedLoyaltyCustomer.currentPoints) || 0
        : loyaltyConfig.welcomeBonusPoints || 0;
      const nextPtsBalance = isLoyaltyEligible
        ? Math.max(0, prevPtsBalance - ptsRedeemed + ptsEarned)
        : undefined;

      const targetLoyaltyId =
        matchedLoyaltyCustomer?.id ||
        (isLoyaltyEligible ? `vip_${Date.now()}` : undefined);

      const cleanCustAddress = customerAddressPos.trim();
      const parsedInstallments = Math.max(1, parseInt(creditInstallmentsCount, 10) || 6);
      const defaultQuota =
        parsedInstallments > 0
          ? Number((computedBalanceDue / parsedInstallments).toFixed(2))
          : computedBalanceDue;
      const effectiveQuota =
        parseFloat(creditCustomQuota) > 0 ? Number(parseFloat(creditCustomQuota).toFixed(2)) : defaultQuota;

      // Resolve line items & exact reconciled totals (avoiding cent-level rounding drift and preserving discount/ISV)
      const parsedManualCredit = parseFloat(creditTotalPriceInput);
      const usesManualCreditTotal = isCredit && !Number.isNaN(parsedManualCredit) && parsedManualCredit > 0;
      const merchandiseCreditTarget = baseCreditTotal;

      const finalItemsForSale: SaleItem[] = isCredit
        ? (() => {
            const baseCreditItems = resolvedCartItems.map((it) => {
              const liveProd = inventory.find((p) => p.code === it.code);
              const explicitCreditUnit =
                it.creditPrice !== undefined && Number(it.creditPrice) > 0
                  ? Number(it.creditPrice)
                  : liveProd?.creditPrice !== undefined && Number(liveProd.creditPrice) > 0
                  ? Number(liveProd.creditPrice)
                  : undefined;
              const baseUnit = explicitCreditUnit !== undefined ? explicitCreditUnit : it.price;
              return { it, baseUnit };
            });

            if (!usesManualCreditTotal) {
              return baseCreditItems.map(({ it, baseUnit }) => {
                const creditUnitPrice = Number(baseUnit.toFixed(2));
                const lineSub = Number((creditUnitPrice * it.quantity).toFixed(2));
                return {
                  ...it,
                  cashPrice: it.price,
                  creditPrice: creditUnitPrice,
                  price: creditUnitPrice,
                  subtotal: lineSub,
                };
              });
            }

            // Proportional scaling from base credit subtotals to manual merchandise credit total (excluding shipping)
            const baseSum = baseCreditItems.reduce(
              (acc, entry) => acc + entry.baseUnit * entry.it.quantity,
              0
            );
            const scaled = baseCreditItems.map(({ it, baseUnit }) => {
              const ratio = baseSum > 0 ? merchandiseCreditTarget / baseSum : 1;
              const scaledUnit =
                baseSum > 0
                  ? Number((baseUnit * ratio).toFixed(2))
                  : Number((merchandiseCreditTarget / Math.max(1, totalCartItemsCount)).toFixed(2));
              const lineSub = Number((scaledUnit * it.quantity).toFixed(2));
              return {
                ...it,
                cashPrice: it.price,
                creditPrice: scaledUnit,
                price: scaledUnit,
                subtotal: lineSub,
              };
            });

            const sumScaled = Number(scaled.reduce((s, x) => s + x.subtotal, 0).toFixed(2));
            const centDiff = Number((merchandiseCreditTarget - sumScaled).toFixed(2));
            if (Math.abs(centDiff) > 0 && scaled.length > 0) {
              const lastIdx = scaled.length - 1;
              const target = scaled[lastIdx];
              const nextLineSub = Math.max(0, Number((target.subtotal + centDiff).toFixed(2)));
              const nextUnit =
                target.quantity === 1
                  ? nextLineSub
                  : Number((nextLineSub / target.quantity).toFixed(2));
              scaled[lastIdx] = {
                ...target,
                creditPrice: nextUnit,
                price: nextUnit,
                subtotal: nextLineSub,
              };
            }
            return scaled;
          })()
        : resolvedCartItems;

      const finalDiscountForSale = isCredit
        ? usesManualCreditTotal
          ? 0
          : defaultCartCreditCalc.appliedDisc
        : Number(discountAmount.toFixed(2));

      const finalTaxForSale = isCredit
        ? usesManualCreditTotal
          ? 0
          : defaultCartCreditCalc.creditTax
        : Number(taxAmount.toFixed(2));

      const rawItemsSubtotal = Number(
        finalItemsForSale.reduce((sum, it) => sum + (Number(it.subtotal) || 0), 0).toFixed(2)
      );
      const reconciledTotal = isCredit
        ? finalSaleTotal
        : Number(
            Math.max(
              0,
              rawItemsSubtotal - finalDiscountForSale + finalTaxForSale + appliedShippingFee
            ).toFixed(2)
          );

      // Explicitly mark every line item as covered (true) or excluded (false) from warranty
      const itemsWithResolvedWarranty: SaleItem[] = finalItemsForSale.map((it) => {
        const hasCode =
          Boolean(it.warrantyCode && it.warrantyCode.trim()) ||
          Boolean(it.warrantyCodes && it.warrantyCodes.some((c) => c && c.trim()));
        const isCovered = it.hasWarranty !== false && (it.hasWarranty === true || hasCode);
        if (isCovered) {
          return {
            ...it,
            hasWarranty: true,
            warrantyDuration: it.warrantyDuration || posWarrantyDuration.trim() || '30 Días',
          };
        }
        return {
          ...it,
          hasWarranty: false,
        };
      });

      const itemsWithWarranty = itemsWithResolvedWarranty.filter((it) => it.hasWarranty === true);

      // Build temporary sale snapshot to resolve initial CreditContractData when paymentMethod === 'credit'
      const baseSaleData: Omit<SaleRecord, 'id'> = {
        saleNumber,
        timestamp: Date.now(),
        date: dateFormatted,
        items: itemsWithResolvedWarranty,
        totalItems: totalCartItemsCount,
        subtotal: rawItemsSubtotal,
        discount: finalDiscountForSale,
        tax: finalTaxForSale,
        shippingFee: hasShipping ? appliedShippingFee : undefined,
        shippingCost: hasShipping ? appliedShippingCost : undefined,
        shippingProfit: hasShipping ? appliedShippingProfit : undefined,
        shippingApplyTo: appliedShippingMode,
        shippingNotes: hasShipping && posShippingNotes.trim() ? posShippingNotes.trim() : undefined,
        total: reconciledTotal,
        cashPriceTotal: isCredit ? cartTotal : undefined,
        paymentMethod,
        amountPaid:
          paymentMethod === 'cash'
            ? Number(numericCashGiven.toFixed(2))
            : paymentMethod === 'credit'
            ? totalUpfrontCreditPaid
            : reconciledTotal,
        change: paymentMethod === 'cash' ? Number(Math.max(0, numericCashGiven - reconciledTotal).toFixed(2)) : 0,
        balanceDue: computedBalanceDue,
        creditStatus: isCredit ? (computedBalanceDue <= 0.01 ? 'paid' : 'pending') : 'paid',
        creditDueDate: isCredit && creditDueDate ? creditDueDate : undefined,
        creditPayments: initialPaymentsList,
        customerName: cleanCustName,
        customerRtn: cleanCustRtn || undefined,
        customerPhone: cleanCustPhone || undefined,
        customerAddress: cleanCustAddress || undefined,
        notes: saleNotes.trim() || undefined,
        status: 'completed',
        warehouseId: primarySaleWhId,
        warehouseName: saleWarehouseDisplayName,
        cashier: resolveInvoiceIssuerName(
          hasCustomIssuerTyped ? invoiceIssuerName : invoiceIssuerName || userSession?.userName,
          effectiveInvoiceTemplate.defaultIssuerName,
          userSession?.userName || 'Administrador'
        ),
        cashierRole: userSession?.role || 'admin',
        cashierUserId: userSession?.role === 'collaborator' ? userSession.userId : undefined,
        cashierUsername: userSession?.role === 'collaborator' ? userSession.username : undefined,
        loyaltyCustomerId: targetLoyaltyId,
        loyaltyPointsEarned: ptsEarned > 0 ? ptsEarned : undefined,
        loyaltyPointsRedeemed: ptsRedeemed > 0 ? ptsRedeemed : undefined,
        loyaltyDiscountAmount: ptsDiscountLps > 0 ? ptsDiscountLps : undefined,
        loyaltyPointsBalanceAfter: nextPtsBalance,
        warrantyInfo: (() => {
          if (itemsWithWarranty.length === 0) return undefined;
          const itemCodesSummary = itemsWithWarranty
            .map((it) => {
              const cStr =
                it.warrantyCodes && it.warrantyCodes.filter(Boolean).length > 0
                  ? it.warrantyCodes.filter(Boolean).join(', ')
                  : it.warrantyCode || '';
              return `${it.name}${cStr ? ` [Cód. Garantía: ${cStr}]` : ''}${
                it.warrantyDuration ? ` (${it.warrantyDuration})` : ''
              }${it.warrantyNotes ? ` - ${it.warrantyNotes}` : ''}`;
            })
            .join(' | ');
          const combinedSerialNotes = [
            posWarrantySerialNotes.trim(),
            itemCodesSummary,
            creditArticleBrand.trim() || creditArticleModel.trim()
              ? [creditArticleBrand.trim(), creditArticleModel.trim()].filter(Boolean).join(' • ')
              : '',
          ]
            .filter(Boolean)
            .join(' • ');
          const primaryDuration =
            itemsWithWarranty.find((it) => it.warrantyDuration)?.warrantyDuration ||
            posWarrantyDuration.trim() ||
            '30 Días';
          return {
            enabled: true,
            durationLabel: primaryDuration,
            serialOrModelNotes: combinedSerialNotes || undefined,
            coverageTerms: posWarrantyTerms.trim() || getDefaultWarrantyTermsForStore(),
          };
        })(),
      };

      let initialCreditContract: CreditContractData | undefined = undefined;
      if (isCredit) {
        const resolved = resolveCreditContractData(
          { id: 'temp', ...baseSaleData },
          storeSettings,
          {
            saleId: 'temp',
            numberOfInstallments: parsedInstallments,
            installmentAmount: effectiveQuota,
            nextPaymentDate: creditDueDate || undefined,
          },
          inventory
        );
        initialCreditContract = {
          ...resolved,
          creditTotalValue: finalSaleTotal,
          downPaymentValue: totalUpfrontCreditPaid,
          financedBalance: computedBalanceDue,
          customerAddress: cleanCustAddress || resolved.customerAddress,
          installationAddress: cleanCustAddress || resolved.installationAddress,
          articleBrand: creditArticleBrand.trim() || resolved.articleBrand,
          articleModel: creditArticleModel.trim() || resolved.articleModel,
          numberOfInstallments: parsedInstallments,
          termMonths: parsedInstallments,
          installmentValue: effectiveQuota,
          updatedAt: Date.now(),
        };
      }

      const saleData: Omit<SaleRecord, 'id'> = {
        ...baseSaleData,
        creditContract: initialCreditContract,
      };

      const result = await onRecordSale(saleData);

      const recorded: SaleRecord = (result as SaleRecord) || {
        id: Date.now().toString(),
        ...saleData,
      };

      // Update or auto-enroll Frequent Customer profile, Credit Contract Control Meta, and/or converted Quotation in POSFinanceStoreData
      if (
        (isLoyaltyEligible || isCredit || activeResumedQuotationId) &&
        onSavePOSFinanceData &&
        posFinanceData
      ) {
        const nowMs = Date.now();
        let updatedCustomersList: LoyaltyCustomerProfile[] = loyaltyCustomers;

        if (isLoyaltyEligible) {
          const newLogs: LoyaltyTransactionLog[] = [];
          let runningBal = matchedLoyaltyCustomer
            ? Number(matchedLoyaltyCustomer.currentPoints) || 0
            : 0;

          if (!matchedLoyaltyCustomer && loyaltyConfig.welcomeBonusPoints > 0) {
            runningBal += loyaltyConfig.welcomeBonusPoints;
            newLogs.push({
              id: `log_wel_${nowMs}`,
              timestamp: nowMs,
              dateFormatted,
              type: 'bonus',
              points: loyaltyConfig.welcomeBonusPoints,
              balanceAfter: runningBal,
              notes: 'Bono de bienvenida al inscribirse en caja',
              registeredBy: userSession?.userName || 'Administrador',
            });
          }

          if (ptsRedeemed > 0) {
            runningBal = Math.max(0, runningBal - ptsRedeemed);
            newLogs.push({
              id: `log_red_${nowMs}`,
              timestamp: nowMs,
              dateFormatted,
              type: 'redeem',
              points: -ptsRedeemed,
              balanceAfter: runningBal,
              saleNumber,
              saleTotal: reconciledTotal,
              discountApplied: ptsDiscountLps,
              notes: `Canje de ${ptsRedeemed} pts (-L. ${ptsDiscountLps.toFixed(2)}) en ${saleNumber}`,
              registeredBy: userSession?.userName || 'Administrador',
            });
          }

          if (ptsEarned > 0) {
            runningBal += ptsEarned;
            newLogs.push({
              id: `log_earn_${nowMs}`,
              timestamp: nowMs + 1,
              dateFormatted,
              type: 'earn',
              points: ptsEarned,
              balanceAfter: runningBal,
              saleNumber,
              saleTotal: reconciledTotal,
              notes: `Puntos ganados en compra ${saleNumber} (L. ${reconciledTotal.toFixed(2)})`,
              registeredBy: userSession?.userName || 'Administrador',
            });
          }

          if (matchedLoyaltyCustomer) {
            updatedCustomersList = loyaltyCustomers.map((c) =>
              c.id === matchedLoyaltyCustomer.id
                ? {
                    ...c,
                    name: cleanCustName || c.name,
                    phone: cleanCustPhone || c.phone,
                    rtn: cleanCustRtn || c.rtn,
                    currentPoints: runningBal,
                    totalPointsEarned: (c.totalPointsEarned || 0) + ptsEarned,
                    totalPointsRedeemed: (c.totalPointsRedeemed || 0) + ptsRedeemed,
                    totalPurchasesAmount: (c.totalPurchasesAmount || 0) + reconciledTotal,
                    purchasesCount: (c.purchasesCount || 0) + 1,
                    history: [...newLogs.reverse(), ...(c.history || [])].slice(0, 80),
                    updatedAt: nowMs,
                  }
                : c
            );
          } else {
            const nextCode = `VIP-${1001 + loyaltyCustomers.length}`;
            const newProfile: LoyaltyCustomerProfile = {
              id: targetLoyaltyId || `vip_${nowMs}`,
              code: nextCode,
              name: cleanCustName,
              phone: cleanCustPhone,
              rtn: cleanCustRtn || undefined,
              currentPoints: runningBal,
              totalPointsEarned:
                (loyaltyConfig.welcomeBonusPoints || 0) + ptsEarned,
              totalPointsRedeemed: ptsRedeemed,
              totalPurchasesAmount: reconciledTotal,
              purchasesCount: 1,
              history: newLogs.reverse(),
              createdAt: nowMs,
              updatedAt: nowMs,
            };
            updatedCustomersList = [newProfile, ...loyaltyCustomers];
          }
        }

        const nextControls = { ...(posFinanceData.creditAccountControls || {}) };
        let nextRouteConfig = posFinanceData.routeCollectorConfig;
        if (isCredit && initialCreditContract) {
          const cleanAssignedUname = normalizeCollectorIdentifier(creditAssignedCollectorPos);
          const matchedCollector = users.find(
            (u) =>
              u.role === 'collaborator' &&
              (normalizeCollectorIdentifier(u.username) === cleanAssignedUname ||
                normalizeCollectorIdentifier(u.name) === cleanAssignedUname)
          );
          nextControls[recorded.id] = {
            ...(nextControls[recorded.id] || {}),
            saleId: recorded.id,
            installmentAmount: initialCreditContract.installmentValue,
            numberOfInstallments: initialCreditContract.numberOfInstallments,
            nextPaymentDate: creditDueDate || initialCreditContract.firstPaymentDate,
            paymentFrequency: creditPaymentFrequencyPos || 'weekly',
            assignedCollectorId: matchedCollector?.id || undefined,
            assignedCollectorUsername:
              matchedCollector?.username || (cleanAssignedUname || undefined),
            assignedCollectorName: matchedCollector?.name || undefined,
            customerAddressOrRoute: cleanCustAddress || undefined,
            autoAdvanceNextDate: true,
            creditContract: initialCreditContract,
          };

          if (cleanAssignedUname) {
            const currentEnabled = new Set(
              (posFinanceData.routeCollectorConfig?.enabledCollectorUsernames || []).map((u) =>
                normalizeCollectorIdentifier(u)
              )
            );
            currentEnabled.add(
              normalizeCollectorIdentifier(matchedCollector?.username || cleanAssignedUname)
            );
            nextRouteConfig = {
              autoCalculateNextDateOnAbone:
                posFinanceData.routeCollectorConfig?.autoCalculateNextDateOnAbone !== false,
              defaultPaymentFrequency:
                posFinanceData.routeCollectorConfig?.defaultPaymentFrequency || 'weekly',
              upcomingAlertDays: posFinanceData.routeCollectorConfig?.upcomingAlertDays || 3,
              notifyAdminOnEveryAbone:
                posFinanceData.routeCollectorConfig?.notifyAdminOnEveryAbone !== false,
              notifyAdminOnReschedule:
                posFinanceData.routeCollectorConfig?.notifyAdminOnReschedule !== false,
              enabledCollectorUsernames: Array.from(currentEnabled),
            };

            if (matchedCollector && onSaveUser) {
              onSaveUser({
                ...matchedCollector,
                allowedTabs: matchedCollector.allowedTabs?.includes('sales')
                  ? matchedCollector.allowedTabs
                  : [...(matchedCollector.allowedTabs || []), 'sales'],
                salesPermissions: {
                  canEditSales:
                    matchedCollector.salesPermissions?.canEditSales !== undefined
                      ? matchedCollector.salesPermissions.canEditSales
                      : true,
                  canCancelSales: Boolean(matchedCollector.salesPermissions?.canCancelSales),
                  canViewCostsAndProfits: Boolean(
                    matchedCollector.salesPermissions?.canViewCostsAndProfits
                  ),
                  allowedWarehouseIds:
                    matchedCollector.salesPermissions?.allowedWarehouseIds ||
                    matchedCollector.allowedWarehouseIds,
                  isRouteCollector: true,
                  routeCollectorScope:
                    matchedCollector.salesPermissions?.routeCollectorScope || 'all',
                },
              }).catch(() => {});
            }
          }
        }

        const nextQuotations = activeResumedQuotationId
          ? (posFinanceData.quotations || []).map((q) =>
              q.id === activeResumedQuotationId
                ? {
                    ...q,
                    status: 'converted' as const,
                    convertedSaleId: recorded.id,
                    convertedSaleNumber: recorded.saleNumber,
                    convertedAt: nowMs,
                    updatedAt: nowMs,
                  }
                : q
            )
          : posFinanceData.quotations;

        try {
          await onSavePOSFinanceData({
            ...posFinanceData,
            loyaltyCustomers: updatedCustomersList,
            creditAccountControls: nextControls,
            ...(nextQuotations ? { quotations: nextQuotations } : {}),
            ...(nextRouteConfig ? { routeCollectorConfig: nextRouteConfig } : {}),
            updatedAt: nowMs,
          });
        } catch (posFinErr) {
          console.warn('Warning saving post-sale POS finance metadata:', posFinErr);
        }
      }

      setCompletedSale(recorded);
      setReceiptModalTab(isCredit && canUseCreditContract ? 'both' : 'ticket');
      setShowReceiptModal(true);
      clearCart();
      showToast(
        isCredit
          ? `¡Venta al Crédito ${saleNumber} registrada desde ${saleWarehouseDisplayName}! Saldo pendiente: L. ${computedBalanceDue.toFixed(2)}`
          : ptsEarned > 0 || ptsRedeemed > 0
          ? `¡Venta ${saleNumber} completada! ${
              ptsRedeemed > 0 ? `Canjeó ${ptsRedeemed} pts (-L. ${ptsDiscountLps.toFixed(2)}) • ` : ''
            }Cliente sumó +${ptsEarned} pts (Saldo: ${nextPtsBalance ?? 0} pts)`
          : `¡Venta ${saleNumber} registrada con éxito desde ${saleWarehouseDisplayName}!`,
        'success'
      );
    } catch (err: any) {
      console.error('Checkout error:', err);
      showToast(`Error al registrar la venta: ${err?.message || err}`, 'error');
    } finally {
      setIsSubmittingSale(false);
    }
  };

  // Print Receipt / Invoice handler (supports PC Bridge POST /imprimir from DOM capture + automatic fallback to window.print() with thermal CSS)
  const handlePrintReceipt = async (
    formatOverride?: PrinterPaperFormat,
    targetSaleOverride?: SaleRecord
  ) => {
    const saleToPrint = targetSaleOverride || completedSale;
    if (!saleToPrint) return;
    const fmt = formatOverride || receiptPrinterFormat;
    setPreferredPrinterFormat(fmt);
    const opt = PRINTER_FORMAT_OPTIONS.find((o) => o.id === fmt);
    const sellerStr = getFormattedSaleIssuer(saleToPrint);
    const effectiveSettingsForPrint: StoreSettings = {
      ...storeSettings,
      invoiceTemplate: effectiveInvoiceTemplate,
      receiptFooterText: draftReceiptFooterText,
    };

    // 1. Si hay un servidor puente en la PC de caja configurado y el contenedor del ticket está montado:
    const bridgeCfg = getBridgeConfig();
    if (bridgeCfg.enabled && bridgeCfg.pcIp && receiptPrintRef.current && !targetSaleOverride) {
      showToast(
        `Capturando ticket (${opt?.shortLabel || fmt}) y enviando a PC de Caja (${bridgeCfg.pcIp})...`,
        'info'
      );
      const bridgeResult = await sendTicketToBridgeServer({
        ticketElement: receiptPrintRef.current,
        format: fmt,
      });
      if (bridgeResult.ok) {
        showToast(
          `¡Ticket impreso en "${bridgeResult.printerName || 'PC de Caja'}" (${opt?.shortLabel || fmt})!`,
          'success'
        );
        return;
      }
      // Modo respaldo (Fallback): Si el celular o equipo no detecta la PC en la red local,
      // imprime directamente con window.print() aplicando las reglas CSS térmicas sobre el contenedor del ticket.
      showToast(
        'PC de caja no detectada en red local. Abriendo impresión directa de respaldo...',
        'warning'
      );
      if (fmt === '58mm' || fmt === '80mm') {
        printTicketDomElementWithFallbackCss(
          receiptPrintRef.current,
          fmt,
          `Factura ${saleToPrint.saleNumber}`
        );
        return;
      }
    }

    // 2. Impresión directa / Respaldo universal (Bluetooth/USB/Sistema window.print con reglas @page térmicas)
    const html = buildSaleDocumentHtml(saleToPrint, effectiveSettingsForPrint, fmt, sellerStr);
    printHtmlDocument(
      html,
      `Factura ${saleToPrint.saleNumber}`,
      fmt,
      effectiveSettingsForPrint,
      saleToPrint,
      sellerStr
    );
    showToast(
      `Enviando comprobante a impresora en formato ${opt?.shortLabel || fmt}...`,
      'info'
    );
  };

  // Direct PDF Download for a single sale invoice / ticket
  const handleDownloadSalePdf = async (formatOverride?: PrinterPaperFormat, targetSaleOverride?: SaleRecord) => {
    const saleToDownload = targetSaleOverride || completedSale;
    if (!saleToDownload) return;
    const fmt = formatOverride || receiptPrinterFormat;
    const sellerStr = getFormattedSaleIssuer(saleToDownload);
    const effectiveSettingsForPdf: StoreSettings = {
      ...storeSettings,
      invoiceTemplate: effectiveInvoiceTemplate,
      receiptFooterText: draftReceiptFooterText,
    };
    await downloadSalePdf(
      saleToDownload,
      effectiveSettingsForPdf,
      fmt,
      sellerStr
    );
    showToast(`PDF Ejecutivo de ${saleToDownload.saleNumber} descargado correctamente.`, 'success');
  };

  // Generate a formatted, professional digital ticket for WhatsApp
  const formatTicketMessage = (sale: SaleRecord): string => {
    const sName = (storeSettings.storeName || 'TIENDA GOSÉN').toUpperCase();
    const sTagline = storeSettings.tagline ? `_${storeSettings.tagline}_\n` : '';
    const sAddress = storeSettings.address ? `📍 ${storeSettings.address}\n` : '';
    const sPhone = storeSettings.phone ? `📞 Tel: ${storeSettings.phone}\n` : '';

    let text = `🧾 *${sName}*\n`;
    if (sTagline) text += `${sTagline}`;
    if (sAddress) text += `${sAddress}`;
    if (sPhone) text += `${sPhone}`;
    text += `━━━━━━━━━━━━━━━━━━━━━\n`;
    text += `📄 *TICKET DE COMPRA DIGITAL*\n`;
    text += `*N° Ticket:* ${sale.saleNumber}\n`;
    text += `*Fecha:* ${sale.date}\n`;
    text += `*Cliente:* ${sale.customerName || 'Consumidor Final'}\n`;
    if (sale.customerRtn) {
      text += `*RTN / DNI:* ${sale.customerRtn}\n`;
    }
    if (sale.customerPhone) {
      text += `*Teléfono:* ${sale.customerPhone}\n`;
    }
    if (effectiveInvoiceTemplate.showSellerName) {
      const issuerTag = effectiveInvoiceTemplate.issuerLabel || 'Atendido por';
      text += `*${issuerTag}:* ${getFormattedSaleIssuer(sale)}\n`;
    }
    if (sale.status === 'cancelled') {
      text += `\n⚠️ *VENTA ANULADA*\n`;
    }
    text += `━━━━━━━━━━━━━━━━━━━━━\n`;
    text += `🛍️ *PRODUCTOS:*\n`;

    const itemsDiscountSum = sale.items.reduce(
      (sum, it) => sum + (Number(it.unitDiscount) || 0) * it.quantity,
      0
    );

    sale.items.forEach((item) => {
      const sizeStr = item.size ? ` (Talla: ${item.size})` : '';
      const codeStr = item.code ? `Cód: ${item.code} • ` : '';
      const unitDisc = Number(item.unitDiscount) || 0;
      const origPrice =
        item.originalPrice !== undefined ? Number(item.originalPrice) : item.price + unitDisc;
      text += `• *${item.quantity}x* ${item.name}${sizeStr}\n`;
      if (unitDisc > 0) {
        text += `  ↳ ${codeStr}L. ${item.subtotal.toFixed(2)}  _(Antes L. ${origPrice.toFixed(2)} | Desc: -L. ${unitDisc.toFixed(2)} c/u → L. ${item.price.toFixed(2)} c/u)_\n`;
      } else {
        text += `  ↳ ${codeStr}L. ${item.subtotal.toFixed(2)}  _(L. ${item.price.toFixed(2)} c/u)_\n`;
      }
      const itemWCode =
        item.warrantyCodes && item.warrantyCodes.filter(Boolean).length > 0
          ? item.warrantyCodes.filter(Boolean).join(', ')
          : item.warrantyCode || '';
      if (itemWCode || item.hasWarranty) {
        text += `  🛡️ *Garantía${item.warrantyDuration ? ` (${item.warrantyDuration})` : ''}:* ${
          itemWCode ? `Cód. *${itemWCode}*` : 'Cubierto'
        }${item.warrantyNotes ? ` _(${item.warrantyNotes})_` : ''}\n`;
      }
    });

    text += `━━━━━━━━━━━━━━━━━━━━━\n`;
    if (itemsDiscountSum > 0) {
      text += `*Ahorro en artículos:* - L. ${itemsDiscountSum.toFixed(2)}\n`;
    }
    text += `*Subtotal:* L. ${sale.subtotal.toFixed(2)}\n`;
    if (sale.discount > 0) {
      text += `*Descuento adicional:* - L. ${sale.discount.toFixed(2)}\n`;
    }
    if (sale.tax > 0) {
      text += `*15% ISV:* L. ${sale.tax.toFixed(2)}\n`;
    }
    if ((Number(sale.shippingFee) || 0) > 0) {
      const shipTag =
        sale.paymentMethod === 'credit'
          ? sale.shippingApplyTo === 'cash'
            ? ' (cobrado al contado)'
            : ' (sumado al crédito)'
          : '';
      text += `🚚 *Envío / Flete${shipTag}:* L. ${(Number(sale.shippingFee) || 0).toFixed(2)}${
        sale.shippingNotes ? ` _(${sale.shippingNotes})_` : ''
      }\n`;
    }
    text += `*TOTAL FACTURA:* L. ${sale.total.toFixed(2)}\n`;
    text += `━━━━━━━━━━━━━━━━━━━━━\n`;
    text += `💳 *Método de pago:* ${
      sale.paymentMethod === 'cash'
        ? 'Efectivo'
        : sale.paymentMethod === 'card'
        ? 'Tarjeta'
        : sale.paymentMethod === 'transfer'
        ? 'Transferencia Bancaria'
        : sale.paymentMethod === 'credit'
        ? 'CRÉDITO / FIADO'
        : 'Otro'
    }\n`;

    if (sale.paymentMethod === 'cash' && sale.amountPaid) {
      text += `*Efectivo recibido:* L. ${sale.amountPaid.toFixed(2)}\n`;
      text += `*Cambio / Vuelto:* L. ${sale.change.toFixed(2)}\n`;
    } else if (sale.paymentMethod === 'credit') {
      const bal =
        sale.balanceDue !== undefined
          ? Number(sale.balanceDue)
          : Math.max(0, sale.total - (sale.amountPaid || 0));
      text += `*Abono / Prima Pagada:* L. ${(sale.amountPaid || 0).toFixed(2)}\n`;
      text += `📌 *SALDO PENDIENTE:* L. ${bal.toFixed(2)}\n`;
      if (sale.creditDueDate) {
        text += `⏰ *Fecha de Pago:* ${sale.creditDueDate}\n`;
      }
    }

    if (sale.notes) {
      text += `*Nota:* ${sale.notes}\n`;
    }

    if (
      (sale.loyaltyPointsEarned && sale.loyaltyPointsEarned > 0) ||
      (sale.loyaltyPointsRedeemed && sale.loyaltyPointsRedeemed > 0) ||
      sale.loyaltyPointsBalanceAfter !== undefined
    ) {
      text += `━━━━━━━━━━━━━━━━━━━━━\n`;
      text += `🏆 *PROGRAMA CLIENTE FRECUENTE:*\n`;
      if (sale.loyaltyPointsRedeemed && sale.loyaltyPointsRedeemed > 0) {
        text += `🎁 *Puntos Canjeados hoy:* -${sale.loyaltyPointsRedeemed} pts (-L. ${(
          sale.loyaltyDiscountAmount || 0
        ).toFixed(2)})\n`;
      }
      if (sale.loyaltyPointsEarned && sale.loyaltyPointsEarned > 0) {
        text += `⭐ *Puntos Ganados en esta compra:* +${sale.loyaltyPointsEarned} pts\n`;
      }
      if (sale.loyaltyPointsBalanceAfter !== undefined) {
        text += `💎 *Nuevo Saldo Acumulado:* *${sale.loyaltyPointsBalanceAfter} Puntos* _(Equivalente a L. ${(
          sale.loyaltyPointsBalanceAfter * loyaltyConfig.lempirasPerPointRedeem
        ).toFixed(2)})_\n`;
      }
    }

    if (sale.warrantyInfo?.enabled) {
      text += `━━━━━━━━━━━━━━━━━━━━━\n`;
      text += `🛡️ *CERTIFICADO DE GARANTÍA DE PRODUCTO*\n`;
      text += `⏱️ *Plazo de Garantía:* *${sale.warrantyInfo.durationLabel || '30 Días'}*\n`;
      if (sale.warrantyInfo.serialOrModelNotes) {
        text += `🔢 *Serie / Modelo:* ${sale.warrantyInfo.serialOrModelNotes}\n`;
      }
      text += `📋 *Cobertura:* ${
        sale.warrantyInfo.coverageTerms || getDefaultWarrantyTermsForStore()
      }\n`;
    }

    text += `━━━━━━━━━━━━━━━━━━━━━\n`;
    text += `✨ *¡Muchas gracias por su preferencia!*\n`;
    text += `Guarde este ticket para cualquier cambio o garantía.`;

    return text;
  };

  // Format a dedicated Product Warranty Certificate message for WhatsApp (works for any sale)
  const formatWarrantyOnlyWhatsAppMessage = (sale: SaleRecord): string => {
    const sName = (storeSettings.storeName || 'TIENDA GOSÉN').toUpperCase();
    const sAddress = storeSettings.address ? `📍 ${storeSettings.address}\n` : '';
    const sPhone = storeSettings.phone ? `📞 Tel: ${storeSettings.phone}\n` : '';
    const duration = sale.warrantyInfo?.durationLabel || posWarrantyDuration || '30 Días';
    const serialNotes = sale.warrantyInfo?.serialOrModelNotes || '';
    const terms =
      sale.warrantyInfo?.coverageTerms || getDefaultWarrantyTermsForStore();

    let msg = `🛡️ *CERTIFICADO DE GARANTÍA DE PRODUCTO*\n`;
    msg += `🏪 *${sName}*\n`;
    if (sAddress) msg += sAddress;
    if (sPhone) msg += sPhone;
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `🧾 *Factura / Ticket N°:* ${sale.saleNumber}\n`;
    msg += `📅 *Fecha de Compra:* ${sale.date}\n`;
    msg += `👤 *Cliente:* ${sale.customerName || 'Consumidor Final'}\n`;
    if (sale.customerRtn) msg += `🪪 *RTN / DNI:* ${sale.customerRtn}\n`;
    if (effectiveInvoiceTemplate.showSellerName) {
      const issuerTag = effectiveInvoiceTemplate.issuerLabel || 'Atendido por';
      msg += `👨‍💼 *${issuerTag}:* ${getFormattedSaleIssuer(sale)}\n`;
    }
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `⏱️ *PLAZO DE GARANTÍA:* *${duration.toUpperCase()}*\n`;
    if (serialNotes) {
      msg += `🔢 *Serie / Modelo:* ${serialNotes}\n`;
    }
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `🛍️ *ARTÍCULO(S) CUBIERTO(S):*\n`;
    const saleHasAnyExplicitWarrantyChoice = (sale.items || []).some(
      (si) =>
        si.hasWarranty === true ||
        si.hasWarranty === false ||
        Boolean(si.warrantyCode && si.warrantyCode.trim()) ||
        Boolean(si.warrantyCodes && si.warrantyCodes.some((c) => c && c.trim()))
    );
    (sale.items || []).forEach((it) => {
      const itemWCode =
        it.warrantyCodes && it.warrantyCodes.filter(Boolean).length > 0
          ? it.warrantyCodes.filter(Boolean).join(', ')
          : it.warrantyCode || '';
      const isItemCovered =
        it.hasWarranty !== false &&
        (it.hasWarranty === true ||
          Boolean(itemWCode) ||
          (!saleHasAnyExplicitWarrantyChoice && Boolean(sale.warrantyInfo?.enabled)));
      if (!isItemCovered && !it.warrantyDisabled) return;
      msg += `• *${it.quantity}x* ${it.name} _(Cód Art: ${it.code} • L. ${it.subtotal.toFixed(2)})_\n`;
      if (it.warrantyDisabled) {
        msg += `  ⛔ *GARANTÍA DESACTIVADA*${itemWCode ? ` _(Cód: ${itemWCode})_` : ''}${
          it.warrantyDisabledReason ? ` • _Motivo: ${it.warrantyDisabledReason}_` : ''
        }\n`;
      } else {
        msg += `  🛡️ *Código de Garantía:* *${itemWCode || 'Cubierto'}*${
          it.warrantyDuration ? ` • Plazo: *${it.warrantyDuration}*` : ''
        }${it.warrantyNotes ? ` • _${it.warrantyNotes}_` : ''}\n`;
      }
    });
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `📋 *CONDICIONES DE GARANTÍA:*\n`;
    msg += `${terms}\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `✅ _Para hacer efectiva su garantía, conserve este mensaje junto con su factura N° ${sale.saleNumber}._`;
    return msg;
  };

  // Send dedicated Product Warranty via WhatsApp
  const handleSendWarrantyWhatsApp = (saleRecord?: SaleRecord, customPhone?: string) => {
    const targetSale = saleRecord || completedSale;
    if (!targetSale) {
      showToast('No hay una venta seleccionada para enviar la garantía.', 'warning');
      return;
    }

    // Ensure warrantyInfo is enabled on the sale if the user clicks "Mandar Garantía"
    if (!targetSale.warrantyInfo?.enabled) {
      const autoWarranty: SaleWarrantyInfo = {
        enabled: true,
        durationLabel: targetSale.warrantyInfo?.durationLabel || '30 Días',
        serialOrModelNotes: targetSale.warrantyInfo?.serialOrModelNotes || '',
        coverageTerms:
          targetSale.warrantyInfo?.coverageTerms || getDefaultWarrantyTermsForStore(),
      };
      const updatedSale: SaleRecord = {
        ...targetSale,
        warrantyInfo: autoWarranty,
      };
      if (completedSale && completedSale.id === targetSale.id) {
        setCompletedSale(updatedSale);
      }
      if (onUpdateSale) {
        onUpdateSale(targetSale, updatedSale).catch(() => {});
      }
    }

    const message = formatWarrantyOnlyWhatsAppMessage(targetSale);
    const rawPhone = (
      customPhone !== undefined
        ? customPhone
        : receiptWhatsAppPhone || targetSale.customerPhone || ''
    ).trim();
    const cleanDigits = rawPhone.replace(/\D/g, '');
    const url =
      cleanDigits.length > 0
        ? `https://wa.me/${cleanDigits.length === 8 ? `504${cleanDigits}` : cleanDigits}?text=${encodeURIComponent(message)}`
        : `https://api.whatsapp.com/send?text=${encodeURIComponent(message)}`;

    window.open(url, '_blank', 'noopener,noreferrer');
    showToast('Abriendo WhatsApp con el Certificado de Garantía del producto...', 'success');
  };

  // Print standalone Warranty Certificate
  const handlePrintWarrantyCertificate = (
    formatOverride?: PrinterPaperFormat,
    targetSaleOverride?: SaleRecord
  ) => {
    const targetSale = targetSaleOverride || completedSale;
    if (!targetSale) return;
    const fmt = formatOverride || receiptPrinterFormat;
    const sellerStr = getFormattedSaleIssuer(targetSale);
    const html = buildWarrantyCertificateHtml(
      targetSale,
      {
        ...storeSettings,
        invoiceTemplate: effectiveInvoiceTemplate,
        receiptFooterText: draftReceiptFooterText,
      },
      fmt,
      sellerStr
    );
    printHtmlDocument(html, `Certificado de Garantía ${targetSale.saleNumber}`, fmt, storeSettings);
    showToast('Imprimiendo Certificado de Garantía...', 'info');
  };

  // Download Warranty Certificate PDF
  const handleDownloadWarrantyCertificatePdf = async (
    formatOverride?: PrinterPaperFormat,
    targetSaleOverride?: SaleRecord
  ) => {
    const targetSale = targetSaleOverride || completedSale;
    if (!targetSale) return;
    const fmt = formatOverride || receiptPrinterFormat;
    const sellerStr = getFormattedSaleIssuer(targetSale);
    await downloadWarrantyCertificatePdf(
      targetSale,
      {
        ...storeSettings,
        invoiceTemplate: effectiveInvoiceTemplate,
        receiptFooterText: draftReceiptFooterText,
      },
      fmt,
      sellerStr
    );
    showToast(`PDF de Factura + Garantía (${targetSale.saleNumber}) descargado.`, 'success');
  };

  // WhatsApp sender handler
  const handleSendTicketWhatsApp = (saleRecord?: SaleRecord, customPhone?: string) => {
    const targetSale = saleRecord || completedSale;
    if (!targetSale) {
      if (showToast) showToast('No hay una venta seleccionada para enviar.', 'warning');
      return;
    }

    const message = formatTicketMessage(targetSale);
    const rawPhone = (
      customPhone !== undefined ? customPhone : (receiptWhatsAppPhone || targetSale.customerPhone || '')
    ).trim();

    const cleanDigits = rawPhone.replace(/\D/g, '');

    let url = '';
    if (cleanDigits.length > 0) {
      // Default to Honduras (504) if 8 digits standard
      const finalPhone = cleanDigits.length === 8 ? `504${cleanDigits}` : cleanDigits;
      url = `https://wa.me/${finalPhone}?text=${encodeURIComponent(message)}`;
    } else {
      url = `https://api.whatsapp.com/send?text=${encodeURIComponent(message)}`;
    }

    window.open(url, '_blank', 'noopener,noreferrer');
    if (showToast) {
      showToast('Abriendo WhatsApp con el ticket de factura...', 'success');
    }
  };

  // Copy ticket text to clipboard handler
  const handleCopyTicketText = async (saleRecord?: SaleRecord) => {
    const targetSale = saleRecord || completedSale;
    if (!targetSale) return;
    try {
      const message = formatTicketMessage(targetSale);
      await navigator.clipboard.writeText(message);
      if (showToast) {
        showToast('¡Texto del ticket copiado al portapapeles!', 'success');
      }
    } catch {
      if (showToast) {
        showToast('No se pudo copiar al portapapeles.', 'error');
      }
    }
  };

  // ------------------ HISTORIAL FILTERING & METRICS ------------------
  const getHondurasDateStr = (ms: number): string => {
    try {
      return new Intl.DateTimeFormat('es-HN', {
        timeZone: 'America/Tegucigalpa',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).format(new Date(ms));
    } catch {
      const d = new Date(ms);
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      return `${dd}/${mm}/${d.getFullYear()}`;
    }
  };

  const getLocalDateStr = (ms: number): string => {
    const d = new Date(ms);
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    return `${dd}/${mm}/${d.getFullYear()}`;
  };

  const isSaleMatchingDay = (s: SaleRecord, targetHnDate: string, targetLocalDate: string, startMs: number, endMs: number): boolean => {
    const rawDatePrefix = (s.date || '').split(',')[0].trim();
    if (rawDatePrefix && (rawDatePrefix === targetHnDate || rawDatePrefix === targetLocalDate)) {
      return true;
    }
    if (s.timestamp) {
      const saleHnDate = getHondurasDateStr(s.timestamp);
      if (saleHnDate === targetHnDate) return true;
      if (s.timestamp >= startMs && s.timestamp < endMs) return true;
    }
    return false;
  };

  const MONTH_NAMES = [
    { value: '1', label: 'Enero', short: 'Ene' },
    { value: '2', label: 'Febrero', short: 'Feb' },
    { value: '3', label: 'Marzo', short: 'Mar' },
    { value: '4', label: 'Abril', short: 'Abr' },
    { value: '5', label: 'Mayo', short: 'May' },
    { value: '6', label: 'Junio', short: 'Jun' },
    { value: '7', label: 'Julio', short: 'Jul' },
    { value: '8', label: 'Agosto', short: 'Ago' },
    { value: '9', label: 'Septiembre', short: 'Sep' },
    { value: '10', label: 'Octubre', short: 'Oct' },
    { value: '11', label: 'Noviembre', short: 'Nov' },
    { value: '12', label: 'Diciembre', short: 'Dic' },
  ];

  // Extract Year, Month (1-12), Day (1-31), and YYYY-MM-DD in Honduras timezone or from sale.date
  const getSaleCalendarParts = (s: SaleRecord): { year: number; month: number; day: number; isoDate: string } => {
    const rawDatePrefix = (s.date || '').split(',')[0].trim();
    const dmyMatch = rawDatePrefix.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (dmyMatch) {
      const day = parseInt(dmyMatch[1], 10);
      const month = parseInt(dmyMatch[2], 10);
      const year = parseInt(dmyMatch[3], 10);
      const isoDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      return { year, month, day, isoDate };
    }
    const hnStr = getHondurasDateStr(s.timestamp || Date.now());
    const hnMatch = hnStr.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (hnMatch) {
      const day = parseInt(hnMatch[1], 10);
      const month = parseInt(hnMatch[2], 10);
      const year = parseInt(hnMatch[3], 10);
      const isoDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      return { year, month, day, isoDate };
    }
    const d = new Date(s.timestamp || Date.now());
    const year = d.getFullYear();
    const month = d.getMonth() + 1;
    const day = d.getDate();
    return {
      year,
      month,
      day,
      isoDate: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    };
  };

  // Available years dynamically computed from visibleSales + current year
  const availableSalesYears = useMemo(() => {
    const currentYr = new Date().getFullYear();
    const yearsSet = new Set<number>([currentYr, currentYr - 1]);
    visibleSales.forEach((s) => {
      const { year } = getSaleCalendarParts(s);
      if (year >= 2020 && year <= 2100) yearsSet.add(year);
    });
    return Array.from(yearsSet).sort((a, b) => b - a);
  }, [visibleSales]);

  // Count of sales per month (1..12) for the selected year (or all years)
  const monthSalesCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (let m = 1; m <= 12; m++) counts[String(m)] = 0;
    visibleSales.forEach((s) => {
      const parts = getSaleCalendarParts(s);
      if (historyYearFilter !== 'all' && String(parts.year) !== historyYearFilter) return;
      counts[String(parts.month)] = (counts[String(parts.month)] || 0) + 1;
    });
    return counts;
  }, [visibleSales, historyYearFilter]);

  const dateFilterCounts = useMemo(() => {
    const now = new Date();
    const nowMs = now.getTime();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const endOfToday = startOfToday + 24 * 60 * 60 * 1000;
    const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;

    const todayHn = getHondurasDateStr(nowMs);
    const yesterdayHn = getHondurasDateStr(nowMs - 24 * 60 * 60 * 1000);
    const todayLocal = getLocalDateStr(nowMs);
    const yesterdayLocal = getLocalDateStr(startOfYesterday);

    let todayCount = 0;
    let yesterdayCount = 0;

    visibleSales.forEach((s) => {
      if (isSaleMatchingDay(s, todayHn, todayLocal, startOfToday, endOfToday)) {
        todayCount++;
      } else if (isSaleMatchingDay(s, yesterdayHn, yesterdayLocal, startOfYesterday, startOfToday)) {
        yesterdayCount++;
      }
    });

    return {
      today: todayCount,
      yesterday: yesterdayCount,
      today_yesterday: todayCount + yesterdayCount,
      all: visibleSales.length,
    };
  }, [visibleSales]);

  const activePeriodLabel = useMemo(() => {
    if (historyDateFilter === 'today') return 'Hoy';
    if (historyDateFilter === 'yesterday') return 'Ayer';
    if (historyDateFilter === 'today_yesterday') return 'Hoy y Ayer';
    if (historyDateFilter === 'week') return 'Últimos 7 días';
    if (historyDateFilter === 'month') return 'Este mes';
    if (historyDateFilter === 'custom') {
      if (historyExactDate) {
        const [y, m, d] = historyExactDate.split('-');
        const mObj = MONTH_NAMES.find((item) => Number(item.value) === Number(m));
        return `Fecha: ${d} de ${mObj?.label || m} de ${y}`;
      }
      const parts: string[] = [];
      if (historyDayFilter !== 'all') parts.push(`Día ${historyDayFilter.padStart(2, '0')}`);
      if (historyMonthFilter !== 'all') {
        const mObj = MONTH_NAMES.find((item) => item.value === historyMonthFilter);
        parts.push(mObj?.label || `Mes ${historyMonthFilter}`);
      }
      if (historyYearFilter !== 'all') parts.push(historyYearFilter);
      return parts.length > 0 ? parts.join(' de ') : 'Filtro personalizado';
    }
    return 'Todo el historial';
  }, [historyDateFilter, historyExactDate, historyYearFilter, historyMonthFilter, historyDayFilter]);

  const filteredSalesHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const now = new Date();
    const nowMs = now.getTime();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const endOfToday = startOfToday + 24 * 60 * 60 * 1000;
    const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
    const startOfWeek = startOfToday - 7 * 24 * 60 * 60 * 1000;
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    const todayHn = getHondurasDateStr(nowMs);
    const yesterdayHn = getHondurasDateStr(nowMs - 24 * 60 * 60 * 1000);
    const todayLocal = getLocalDateStr(nowMs);
    const yesterdayLocal = getLocalDateStr(startOfYesterday);

    return visibleSales.filter((s) => {
      const isToday = isSaleMatchingDay(s, todayHn, todayLocal, startOfToday, endOfToday);
      const isYesterday = !isToday && isSaleMatchingDay(s, yesterdayHn, yesterdayLocal, startOfYesterday, startOfToday);

      // Date filter (when searching by text/number in q, search across all dates unless custom filter is set)
      if (!q || historyDateFilter === 'custom') {
        if (historyDateFilter === 'today' && !isToday) return false;
        if (historyDateFilter === 'yesterday' && !isYesterday) return false;
        if (historyDateFilter === 'today_yesterday' && !isToday && !isYesterday) return false;
        if (historyDateFilter === 'week' && !isToday && !isYesterday && s.timestamp < startOfWeek) return false;
        if (historyDateFilter === 'month' && !isToday && !isYesterday && s.timestamp < startOfMonth) return false;
        if (historyDateFilter === 'custom') {
          const cal = getSaleCalendarParts(s);
          if (historyExactDate && cal.isoDate !== historyExactDate) return false;
          if (historyYearFilter !== 'all' && String(cal.year) !== historyYearFilter) return false;
          if (historyMonthFilter !== 'all' && String(cal.month) !== historyMonthFilter) return false;
          if (historyDayFilter !== 'all' && String(cal.day) !== historyDayFilter) return false;
        }
      }

      // Status filter
      if (historyStatusFilter !== 'all' && s.status !== historyStatusFilter) return false;

      // Payment filter
      if (historyPaymentFilter !== 'all' && s.paymentMethod !== historyPaymentFilter) return false;

      const sellerInfo = getSaleSellerInfo(s);

      // Seller Role filter (only applicable to Admin; Collaborators already only see their own sales)
      if (isAdminUser && historySellerFilter !== 'all' && sellerInfo.role !== historySellerFilter)
        return false;

      // Search query (sale number, customer name, rtn, seller name/role, total amount, or item name/code)
      if (q) {
        const cleanAmountQuery = q.replace(/,/g, '');
        const matchesSaleNum = s.saleNumber.toLowerCase().includes(q);
        const matchesCustomer = (s.customerName || '').toLowerCase().includes(q);
        const matchesRtn = (s.customerRtn || '').toLowerCase().includes(q);
        const matchesPhone = (s.customerPhone || '').toLowerCase().includes(q);
        const matchesSeller =
          sellerInfo.name.toLowerCase().includes(q) ||
          sellerInfo.roleLabel.toLowerCase().includes(q);
        const matchesAmount =
          String(s.total).includes(cleanAmountQuery) ||
          s.total.toFixed(2).includes(cleanAmountQuery) ||
          String(s.subtotal).includes(cleanAmountQuery) ||
          (s.cashPriceTotal !== undefined && String(s.cashPriceTotal).includes(cleanAmountQuery));
        const matchesWarrantyNotes = (s.warrantyInfo?.serialOrModelNotes || '')
          .toLowerCase()
          .includes(q);
        const matchesItem = s.items.some(
          (it) =>
            it.name.toLowerCase().includes(q) ||
            it.code.toLowerCase().includes(q) ||
            (it.warrantyCode || '').toLowerCase().includes(q) ||
            (it.warrantyCodes || []).some((wc) => (wc || '').toLowerCase().includes(q)) ||
            (it.warrantyNotes || '').toLowerCase().includes(q) ||
            String(it.price).includes(cleanAmountQuery) ||
            String(it.subtotal).includes(cleanAmountQuery)
        );
        if (
          !matchesSaleNum &&
          !matchesCustomer &&
          !matchesRtn &&
          !matchesPhone &&
          !matchesSeller &&
          !matchesAmount &&
          !matchesWarrantyNotes &&
          !matchesItem
        )
          return false;
      }

      return true;
    }).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  }, [
    visibleSales,
    isAdminUser,
    users,
    historySearch,
    historyDateFilter,
    historyYearFilter,
    historyMonthFilter,
    historyDayFilter,
    historyExactDate,
    historyStatusFilter,
    historyPaymentFilter,
    historySellerFilter,
  ]);

  // Sales History Pagination State
  const [historyPage, setHistoryPage] = useState<number>(1);
  const HISTORY_PAGE_SIZE = 25;

  useEffect(() => {
    setHistoryPage(1);
  }, [
    historySearch,
    historyDateFilter,
    historyYearFilter,
    historyMonthFilter,
    historyDayFilter,
    historyExactDate,
    historyStatusFilter,
    historyPaymentFilter,
    historySellerFilter,
  ]);

  const totalHistoryPages = Math.max(1, Math.ceil(filteredSalesHistory.length / HISTORY_PAGE_SIZE));
  const paginatedSalesHistory = useMemo(() => {
    const start = (historyPage - 1) * HISTORY_PAGE_SIZE;
    return filteredSalesHistory.slice(start, start + HISTORY_PAGE_SIZE);
  }, [filteredSalesHistory, historyPage]);

  // Map of product code -> cost for fast O(1) fallback if an older sale item has cost=0
  const inventoryCostMap = useMemo(() => {
    const map = new Map<string, number>();
    inventory.forEach((p) => {
      map.set((p.code || '').trim().toLowerCase(), Number(p.cost) || 0);
    });
    return map;
  }, [inventory]);

  // Helper to compute exact cost, net revenue (excluding ISV), profit and margin for a single sale
  const getSaleFinancials = (sale: SaleRecord) => {
    const shippingRevenue = Number(sale.shippingFee) || 0;
    const shippingInternalCost = Number(sale.shippingCost) || 0;
    const netRevenue = Math.max(
      0,
      (Number(sale.subtotal) || Number(sale.total) || 0) -
        (Number(sale.discount) || 0) +
        shippingRevenue
    );
    let totalCost = shippingInternalCost;
    (sale.items || []).forEach((it) => {
      const unitCost =
        Number(it.cost) ||
        inventoryCostMap.get((it.code || '').trim().toLowerCase()) ||
        0;
      totalCost += unitCost * (Number(it.quantity) || 0);
    });
    const profit = netRevenue - totalCost;
    const marginPct = netRevenue > 0 ? (profit / netRevenue) * 100 : 0;
    return { netRevenue, totalCost, profit, marginPct };
  };

  // Overall statistics for sales
  const salesMetrics = useMemo(() => {
    const validSales = filteredSalesHistory.filter((s) => s.status === 'completed');
    const totalRevenue = validSales.reduce((sum, s) => sum + s.total, 0);
    const totalItemsSold = validSales.reduce((sum, s) => sum + s.totalItems, 0);
    const averageTicket = validSales.length > 0 ? totalRevenue / validSales.length : 0;

    let totalCost = 0;
    let totalNetRevenue = 0;
    validSales.forEach((s) => {
      const fin = getSaleFinancials(s);
      totalCost += fin.totalCost;
      totalNetRevenue += fin.netRevenue;
    });
    const estimatedProfit = totalNetRevenue - totalCost;
    const marginPct = totalNetRevenue > 0 ? (estimatedProfit / totalNetRevenue) * 100 : 0;

    return {
      count: validSales.length,
      revenue: totalRevenue,
      netRevenue: totalNetRevenue,
      totalCost,
      itemsSold: totalItemsSold,
      avgTicket: averageTicket,
      profit: estimatedProfit,
      marginPct,
      cancelledCount: filteredSalesHistory.filter((s) => s.status === 'cancelled').length,
    };
  }, [filteredSalesHistory, inventoryCostMap]);

  // Confirm Sale Cancellation
  const handleConfirmCancelSale = async () => {
    if (!saleToCancel) return;
    setIsCancelling(true);
    try {
      await onCancelSale(saleToCancel);
      showToast(
        `Venta ${saleToCancel.saleNumber} anulada. El stock de los artículos ha sido restaurado en el inventario.`,
        'success'
      );
      setSaleToCancel(null);
    } catch (err: any) {
      console.error('Cancel sale error:', err);
      showToast(`Error al anular la venta: ${err?.message || err}`, 'error');
    } finally {
      setIsCancelling(false);
    }
  };

  // Export Sales to organized Excel (.xlsx) (includes Cost, Profit & Margin)
  const handleExportCSV = () => {
    if (filteredSalesHistory.length === 0) {
      showToast('No hay ventas para exportar con los filtros seleccionados.', 'warning');
      return;
    }

    const storeTitle = (storeSettings.storeName || 'Tienda Gosén').toUpperCase();
    const emittedAt = new Date().toLocaleString('es-HN');

    const sheetAoA: (string | number)[][] = [
      [`${storeTitle} — REPORTE DETALLADO DE HISTORIAL DE VENTAS Y UTILIDADES`],
      [`Fecha de Emisión: ${emittedAt}   |   Total de Transacciones: ${filteredSalesHistory.length}`],
      [],
      [
        'N° VENTA',
        'FECHA',
        'HORA',
        'CLIENTE',
        'RTN / DNI',
        'VENDEDOR / USUARIO',
        'ROL VENDEDOR',
        'MÉTODO DE PAGO',
        'ARTÍCULOS (CANT)',
        'SUBTOTAL (L)',
        'DESCUENTO (L)',
        'ISV (L)',
        'TOTAL FACTURADO (L)',
        'COSTO TOTAL (L)',
        'GANANCIA NETA (L)',
        'MARGEN (%)',
        'EFECTIVO RECIBIDO (L)',
        'CAMBIO (L)',
        'ESTADO',
        'DETALLE DE PRODUCTOS VENDIDOS',
      ],
    ];

    filteredSalesHistory.forEach((s) => {
      const seller = getSaleSellerInfo(s);
      const fin = getSaleFinancials(s);
      let fechaPart = s.date || '-';
      let horaPart = '-';
      if (s.date && s.date.includes(',')) {
        const [d, t] = s.date.split(',');
        fechaPart = d.trim();
        horaPart = (t || '').trim() || '-';
      }

      const paymentLabel =
        s.paymentMethod === 'cash'
          ? 'Efectivo'
          : s.paymentMethod === 'card'
          ? 'Tarjeta POS'
          : s.paymentMethod === 'transfer'
          ? 'Transferencia'
          : s.paymentMethod === 'credit'
          ? 'Crédito Cliente'
          : s.paymentMethod;

      sheetAoA.push([
        s.saleNumber,
        fechaPart,
        horaPart,
        s.customerName || 'Consumidor Final',
        s.customerRtn || '-',
        seller.name,
        seller.roleLabel,
        paymentLabel,
        Number(s.totalItems) || 0,
        Number(s.subtotal.toFixed(2)),
        Number(s.discount.toFixed(2)),
        Number(s.tax.toFixed(2)),
        Number(s.total.toFixed(2)),
        s.status === 'completed' ? Number(fin.totalCost.toFixed(2)) : 0,
        s.status === 'completed' ? Number(fin.profit.toFixed(2)) : 0,
        s.status === 'completed' ? `${fin.marginPct.toFixed(1)}%` : '0%',
        Number((s.amountPaid || 0).toFixed(2)),
        Number((s.change || 0).toFixed(2)),
        s.status === 'completed' ? 'Completada' : 'Anulada',
        (s.items || []).map((it) => `${it.quantity}x ${it.name} (${it.code})`).join('   •   '),
      ]);
    });

    const worksheet = XLSX.utils.aoa_to_sheet(sheetAoA);

    worksheet['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 19 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 19 } },
    ];

    worksheet['!autofilter'] = {
      ref: `A4:T${sheetAoA.length}`,
    };

    worksheet['!cols'] = [
      { wch: 15 }, // N° VENTA
      { wch: 14 }, // FECHA
      { wch: 15 }, // HORA
      { wch: 24 }, // CLIENTE
      { wch: 16 }, // RTN / DNI
      { wch: 22 }, // VENDEDOR / USUARIO
      { wch: 16 }, // ROL VENDEDOR
      { wch: 18 }, // MÉTODO DE PAGO
      { wch: 16 }, // ARTÍCULOS (CANT)
      { wch: 15 }, // SUBTOTAL (L)
      { wch: 15 }, // DESCUENTO (L)
      { wch: 13 }, // ISV (L)
      { wch: 20 }, // TOTAL FACTURADO (L)
      { wch: 16 }, // COSTO TOTAL (L)
      { wch: 18 }, // GANANCIA NETA (L)
      { wch: 13 }, // MARGEN (%)
      { wch: 20 }, // EFECTIVO RECIBIDO (L)
      { wch: 14 }, // CAMBIO (L)
      { wch: 14 }, // ESTADO
      { wch: 58 }, // DETALLE DE PRODUCTOS VENDIDOS
    ];

    worksheet['!rows'] = [
      { hpt: 26 },
      { hpt: 20 },
      { hpt: 12 },
      { hpt: 26 },
      ...filteredSalesHistory.map(() => ({ hpt: 22 })),
    ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Historial Ventas');
    XLSX.writeFile(
      workbook,
      `Historial_Ventas_${new Date().toISOString().slice(0, 10)}.xlsx`
    );
    showToast('Excel (.xlsx) de ventas exportado con todas las columnas organizadas.', 'success');
  };

  // Compute next sequential COT-XXXX quotation number
  const getNextQuotationNumber = () => {
    let maxNum = 0;
    for (const q of quotationsList) {
      const m = String(q.quotationNumber || '').match(/(\d+)$/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxNum) maxNum = n;
      }
    }
    return `COT-${String(maxNum + 1).padStart(4, '0')}`;
  };

  const handleSaveCurrentCartAsQuotation = async (opts: {
    customerName: string;
    customerPhone: string;
    customerRtn: string;
    customerAddress: string;
    validDays: number;
    notes: string;
    afterAction: 'none' | 'pdf' | 'whatsapp';
    saveAsNew?: boolean;
  }) => {
    if (cart.length === 0) {
      showToast('El ticket está vacío. Agrega artículos antes de guardar en espera.', 'warning');
      return;
    }
    setIsSavingQuotation(true);
    try {
      const nowMs = Date.now();
      const dateFormatted = new Date(nowMs).toLocaleString('es-HN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
      const vDays = Math.max(1, Number(opts.validDays) || 7);
      const expiresAt = nowMs + vDays * 86400000;
      const validUntilDate = new Date(expiresAt).toISOString().slice(0, 10);

      const isUpdatingExisting = Boolean(activeResumedQuotationId && !opts.saveAsNew);
      const existingQuote = isUpdatingExisting
        ? quotationsList.find((q) => q.id === activeResumedQuotationId)
        : undefined;

      const quotationNumber = existingQuote
        ? existingQuote.quotationNumber
        : getNextQuotationNumber();
      const quotationId = existingQuote ? existingQuote.id : `cot_${nowMs}`;

      const isCreditMode = paymentMethod === 'credit';
      const normalizedPaymentMode: PosQuotationRecord['paymentMode'] = isCreditMode
        ? 'credit'
        : paymentMethod === 'card'
        ? 'card'
        : paymentMethod === 'transfer'
        ? 'transfer'
        : 'cash';

      const cTotal = isCreditMode ? Number(effectiveCreditTotal.toFixed(2)) : undefined;
      const cDown = isCreditMode
        ? Number(Math.min(effectiveCreditTotal, Math.max(0, parseFloat(creditInitialDeposit) || 0)).toFixed(2))
        : undefined;
      const cBalance =
        isCreditMode && cTotal !== undefined && cDown !== undefined
          ? Number(Math.max(0, cTotal - cDown).toFixed(2))
          : undefined;
      const cInstCount = isCreditMode
        ? Math.max(1, parseInt(creditInstallmentsCount, 10) || 6)
        : undefined;
      const parsedCustomQ = parseFloat(creditCustomQuota);
      const cQuotaAmt =
        isCreditMode && cBalance !== undefined && cInstCount
          ? Number(
              (parsedCustomQ > 0 ? parsedCustomQ : cBalance / cInstCount).toFixed(2)
            )
          : undefined;

      const record: PosQuotationRecord = {
        id: quotationId,
        companyId: storeSettings.companyId || 'gosen',
        quotationNumber,
        status: 'pending',
        createdAt: existingQuote ? existingQuote.createdAt : nowMs,
        updatedAt: nowMs,
        dateFormatted,
        expiresAt,
        validUntilDate,
        validDays: vDays,
        createdBy: invoiceIssuerName.trim() || userSession?.userName || 'Administrador',
        createdByUsername: userSession?.username || undefined,
        warehouseId: selectedWarehouse.id,
        warehouseName: selectedWarehouse.name,
        customerName: opts.customerName || 'Cliente por confirmar',
        customerPhone: opts.customerPhone || undefined,
        customerRtn: opts.customerRtn || undefined,
        customerAddress: opts.customerAddress || undefined,
        items: cart.map((it) => ({ ...it })),
        totalItems: totalCartItemsCount,
        subtotal: Number(cartSubtotal.toFixed(2)),
        discountType,
        discountValue: Number(discountValue) || 0,
        discountAmount: Number(discountAmount.toFixed(2)),
        applyTax,
        taxAmount: Number(taxAmount.toFixed(2)),
        cashTotal: Number(cartTotal.toFixed(2)),
        paymentMode: normalizedPaymentMode,
        creditTotal: cTotal,
        creditDownPayment: cDown,
        creditBalanceToFinance: cBalance,
        creditInstallments: cInstCount,
        creditInstallmentAmount: cQuotaAmt,
        creditFrequency: isCreditMode ? creditPaymentFrequencyPos : undefined,
        creditFirstPaymentDate: isCreditMode && creditDueDate ? creditDueDate : undefined,
        creditAssignedCollector:
          isCreditMode && creditAssignedCollectorPos ? creditAssignedCollectorPos : undefined,
        creditArticleBrand:
          isCreditMode && creditArticleBrand.trim() ? creditArticleBrand.trim() : undefined,
        creditArticleModel:
          isCreditMode && creditArticleModel.trim() ? creditArticleModel.trim() : undefined,
        includeWarranty: posIncludeWarranty,
        warrantyDuration: posIncludeWarranty ? posWarrantyDuration : undefined,
        warrantySerialNotes:
          posIncludeWarranty && posWarrantySerialNotes.trim()
            ? posWarrantySerialNotes.trim()
            : undefined,
        warrantyTerms:
          posIncludeWarranty && posWarrantyTerms.trim() ? posWarrantyTerms.trim() : undefined,
        notes: opts.notes || undefined,
      };

      const baseFinance: POSFinanceStoreData = posFinanceData || {
        companyId: storeSettings.companyId || 'gosen',
        shifts: [],
        expenses: [],
        creditAccountControls: {},
        quotations: [],
        updatedAt: nowMs,
      };

      const nextQuotations = existingQuote
        ? (baseFinance.quotations || []).map((q) => (q.id === record.id ? record : q))
        : [record, ...(baseFinance.quotations || [])];

      if (onSavePOSFinanceData) {
        await onSavePOSFinanceData({
          ...baseFinance,
          quotations: nextQuotations,
          updatedAt: nowMs,
        });
      }

      if (opts.afterAction === 'pdf') {
        await downloadPosQuotationPdf(record, storeSettings);
      } else if (opts.afterAction === 'whatsapp') {
        const text = buildPosQuotationWhatsAppText(record, storeSettings);
        const cleanDigits = (record.customerPhone || '').replace(/\D/g, '');
        const url =
          cleanDigits.length >= 8
            ? `https://api.whatsapp.com/send?phone=${
                cleanDigits.length === 8 ? `504${cleanDigits}` : cleanDigits
              }&text=${encodeURIComponent(text)}`
            : `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
        const link = document.createElement('a');
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }

      playSound('beep');
      setShowSaveQuotationModal(false);
      clearCart();
      showToast(
        isUpdatingExisting
          ? `Cotización ${record.quotationNumber} actualizada en espera.`
          : `Cotización ${record.quotationNumber} guardada en espera (sin afectar inventario).`,
        'success'
      );
    } catch (err: any) {
      showToast(`No se pudo guardar la cotización: ${err?.message || err}`, 'error');
    } finally {
      setIsSavingQuotation(false);
    }
  };

  const handleResumeQuotationInPos = (quote: PosQuotationRecord) => {
    const stockWarnings: string[] = [];
    const hydratedCart: SaleItem[] = (quote.items || []).map((it) => {
      const liveProd = inventory.find((p) => p.code === it.code);
      const targetWhId = it.warehouseId || selectedWarehouse.id;
      const avail = liveProd
        ? getPosWarehouseStock(liveProd, targetWhId)
        : 0;
      if (avail < it.quantity) {
        stockWarnings.push(`${it.name} (Cotizado: ${it.quantity}, Disp: ${avail})`);
      }
      return { ...it };
    });

    if (quote.warehouseId && allowedPosWarehouses.some((w) => w.id === quote.warehouseId)) {
      setSelectedWarehouseId(quote.warehouseId);
    }

    setCart(hydratedCart);
    setDiscountType(quote.discountType || 'amount');
    setDiscountValue(quote.discountValue > 0 ? String(quote.discountValue) : '');
    setApplyTax(Boolean(quote.applyTax));
    setCustomerName(quote.customerName || 'Consumidor Final');
    setCustomerPhone(quote.customerPhone || '');
    setCustomerRtn(quote.customerRtn || '');
    setCustomerAddressPos(quote.customerAddress || '');
    setShowCustomerFieldsPos(true);
    setSaleNotes(quote.notes || '');

    if (quote.paymentMode === 'credit') {
      setPaymentMethod('credit');
      setCreditTotalPriceInput(
        quote.creditTotal !== undefined && quote.creditTotal > 0
          ? Number(quote.creditTotal).toFixed(2)
          : ''
      );
      setCreditInitialDeposit(
        quote.creditDownPayment !== undefined && quote.creditDownPayment > 0
          ? Number(quote.creditDownPayment).toFixed(2)
          : ''
      );
      setCreditInstallmentsCount(String(quote.creditInstallments || 6));
      setCreditPaymentFrequencyPos(quote.creditFrequency || 'weekly');
      setCreditCustomQuota(
        quote.creditInstallmentAmount !== undefined && quote.creditInstallmentAmount > 0
          ? Number(quote.creditInstallmentAmount).toFixed(2)
          : ''
      );
      setCreditDueDate(quote.creditFirstPaymentDate || '');
      setCreditAssignedCollectorPos(quote.creditAssignedCollector || '');
      setCreditArticleBrand(quote.creditArticleBrand || '');
      setCreditArticleModel(quote.creditArticleModel || '');
    } else {
      setPaymentMethod(quote.paymentMode || 'cash');
      setCreditTotalPriceInput('');
      setCreditInitialDeposit('');
      setCreditCustomQuota('');
    }

    setPosIncludeWarranty(Boolean(quote.includeWarranty));
    if (quote.warrantyDuration) setPosWarrantyDuration(quote.warrantyDuration);
    setPosWarrantySerialNotes(quote.warrantySerialNotes || '');
    setPosWarrantyTerms(quote.warrantyTerms || '');

    if (quote.status === 'pending') {
      setActiveResumedQuotationId(quote.id);
      setActiveResumedQuotationNumber(quote.quotationNumber);
    } else {
      setActiveResumedQuotationId(null);
      setActiveResumedQuotationNumber(null);
    }

    setActiveSubTab('pos');
    setMobilePosTab('cart');
    playSound('click');

    if (stockWarnings.length > 0) {
      showToast(
        `${quote.quotationNumber} cargada en POS, pero revisa stock en: ${stockWarnings.join(', ')}.`,
        'warning'
      );
    } else {
      showToast(
        `${quote.quotationNumber} cargada en POS lista para ${
          quote.paymentMode === 'credit' ? 'registrar el crédito' : 'facturar'
        }.`,
        'success'
      );
    }
  };

  const handleCancelQuotation = async (quote: PosQuotationRecord) => {
    if (!onSavePOSFinanceData || !posFinanceData) return;
    const nowMs = Date.now();
    await onSavePOSFinanceData({
      ...posFinanceData,
      quotations: (posFinanceData.quotations || []).map((q) =>
        q.id === quote.id ? { ...q, status: 'cancelled', updatedAt: nowMs } : q
      ),
      updatedAt: nowMs,
    });
    if (activeResumedQuotationId === quote.id) {
      setActiveResumedQuotationId(null);
      setActiveResumedQuotationNumber(null);
    }
    showToast(`Cotización ${quote.quotationNumber} marcada como cancelada.`, 'info');
  };

  const handleDeleteQuotation = async (quote: PosQuotationRecord) => {
    if (!onSavePOSFinanceData || !posFinanceData) return;
    const nowMs = Date.now();
    await onSavePOSFinanceData({
      ...posFinanceData,
      quotations: (posFinanceData.quotations || []).filter((q) => q.id !== quote.id),
      updatedAt: nowMs,
    });
    if (activeResumedQuotationId === quote.id) {
      setActiveResumedQuotationId(null);
      setActiveResumedQuotationNumber(null);
    }
    showToast(`Cotización ${quote.quotationNumber} eliminada.`, 'info');
  };

  const activeLayawaysCount = useMemo(
    () =>
      (posFinanceData?.layaways || []).filter(
        (l) => l.status === 'active' || l.status === 'paid'
      ).length,
    [posFinanceData?.layaways]
  );

  const hasOpenShift = useMemo(
    () => (posFinanceData?.shifts || []).some((s) => s.status === 'open'),
    [posFinanceData?.shifts]
  );

  const pendingCreditsCount = useMemo(
    () =>
      salesForCreditsView.filter(
        (s) =>
          s.status === 'completed' &&
          (s.balanceDue ??
            (s.paymentMethod === 'credit' ? s.total - (s.amountPaid || 0) : 0)) > 0.01
      ).length,
    [salesForCreditsView]
  );

  const unreadCollectorAlertsCount = useMemo(
    () =>
      (posFinanceData?.routeCollectorAlerts || []).filter((a) => a.status === 'unread').length,
    [posFinanceData?.routeCollectorAlerts]
  );

  const activeWarrantyBadgeCount = useMemo(() => {
    if (!canUseWarrantyModule) return 0;
    return visibleSales.reduce((acc, s) => {
      const hasExplicitItemChoice = (s.items || []).some(
        (si) =>
          si.hasWarranty === true ||
          si.hasWarranty === false ||
          Boolean(si.warrantyCode && si.warrantyCode.trim()) ||
          Boolean(si.warrantyCodes && si.warrantyCodes.some((c) => c && c.trim()))
      );
      return (
        acc +
        (s.items || []).filter((it) => {
          if (it.hasWarranty === false || it.warrantyDisabled) return false;
          const hasCode =
            Boolean(it.warrantyCode && it.warrantyCode.trim()) ||
            Boolean(it.warrantyCodes && it.warrantyCodes.some((c) => c && c.trim()));
          return (
            it.hasWarranty === true ||
            hasCode ||
            (!hasExplicitItemChoice && Boolean(s.warrantyInfo?.enabled))
          );
        }).length
      );
    }, 0);
  }, [canUseWarrantyModule, visibleSales]);

  // For a Route Collector Collaborator, lock them directly into their Exclusive Route Collector Panel ('credits')
  // Regular POS collaborators can switch between 'pos', 'quotations', and 'layaways'
  const effectiveSubTab: SalesSubTab = !isAdminUser
    ? isRouteCollectorCollab
      ? 'credits'
      : activeSubTab === 'quotations'
      ? 'quotations'
      : activeSubTab === 'layaways'
      ? 'layaways'
      : 'pos'
    : activeSubTab === 'warranty' && !canUseWarrantyModule
    ? 'pos'
    : activeSubTab;

  const secondaryTabMeta: Partial<Record<SalesSubTab, { label: string; colorClass: string }>> = {
    quotations: { label: 'En Espera', colorClass: 'bg-amber-50 text-amber-900 border-amber-200' },
    layaways: { label: 'Apartados', colorClass: 'bg-violet-50 text-violet-900 border-violet-200' },
    'cash-register': { label: 'Caja / Arqueo', colorClass: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
    history: { label: 'Historial', colorClass: 'bg-slate-900 text-white border-slate-900' },
    credits: { label: 'Cuentas por Cobrar', colorClass: 'bg-amber-50 text-amber-900 border-amber-200' },
    loyalty: { label: 'Clientes VIP', colorClass: 'bg-amber-50 text-amber-900 border-amber-300' },
    warranty: { label: 'Garantías', colorClass: 'bg-teal-50 text-teal-800 border-teal-200' },
    expenses: { label: 'Gastos y Utilidad', colorClass: 'bg-rose-50 text-rose-800 border-rose-200' },
  };
  const activeSecondaryMeta = secondaryTabMeta[effectiveSubTab];

  const selectSubTabFromMenu = (tab: SalesSubTab) => {
    setActiveSubTab(tab);
    setIsMoreMenuOpen(false);
  };

  const hasPendingMenuActivity =
    unreadCollectorAlertsCount > 0 ||
    pendingQuotationsCount > 0 ||
    activeLayawaysCount > 0 ||
    (hasOpenShift && effectiveSubTab !== 'cash-register' && isAdminUser);

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 w-full bg-slate-100/80 overflow-hidden">
      {/* Ultra-clean Adaptive Top Bar — Vender + single grouped "Más funciones" menu */}
      {(isAdminUser || !isRouteCollectorCollab) && (
        <div className="bg-white border-b border-slate-200/90 shrink-0 shadow-2xs relative z-30">
          <div className="w-full max-w-[1680px] mx-auto px-3 sm:px-5 md:px-6 lg:px-8 h-14 flex items-center justify-between gap-2 sm:gap-3">
            {/* Left: Primary POS button + title / active section indicator */}
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              {effectiveSubTab === 'pos' ? (
                <button
                  type="button"
                  onClick={() => setActiveSubTab('pos')}
                  className="h-9 flex items-center gap-2 px-3 sm:px-3.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold shadow-xs cursor-pointer whitespace-nowrap shrink-0 active:scale-95 transition-all"
                >
                  <ShoppingCart className="w-4 h-4 shrink-0" />
                  <span>Vender</span>
                  {cart.length > 0 && (
                    <span className="bg-white text-emerald-800 text-[10px] font-black px-1.5 py-0.5 rounded-full shrink-0 leading-none">
                      {totalCartItemsCount}
                    </span>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveSubTab('pos')}
                  className="h-9 flex items-center gap-1.5 px-2.5 sm:px-3.5 rounded-xl bg-slate-100 hover:bg-emerald-50 text-slate-800 hover:text-emerald-800 border border-slate-200/80 hover:border-emerald-200 text-xs sm:text-sm font-bold cursor-pointer whitespace-nowrap shrink-0 active:scale-95 transition-all"
                >
                  <ChevronLeft className="w-4 h-4 shrink-0" />
                  <span>Vender</span>
                  {cart.length > 0 && (
                    <span className="bg-emerald-600 text-white text-[10px] font-black px-1.5 py-0.5 rounded-full shrink-0 leading-none">
                      {totalCartItemsCount}
                    </span>
                  )}
                </button>
              )}

              <div className="h-5 w-px bg-slate-200 shrink-0 hidden sm:block" aria-hidden="true" />

              {activeSecondaryMeta ? (
                <h1 className="text-xs sm:text-sm font-extrabold text-slate-900 tracking-tight truncate">
                  {activeSecondaryMeta.label}
                </h1>
              ) : (
                <h1 className="hidden sm:block text-sm font-bold text-slate-500 tracking-tight truncate">
                  Ventas &amp; Facturación
                </h1>
              )}
            </div>

            {/* Right: Single responsive "Más funciones" dropdown */}
            <div ref={moreMenuRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setIsMoreMenuOpen((prev) => !prev)}
                aria-haspopup="menu"
                aria-expanded={isMoreMenuOpen}
                className={`h-9 sm:h-10 flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 rounded-xl text-xs sm:text-sm font-bold border transition-all cursor-pointer whitespace-nowrap active:scale-95 ${
                  activeSecondaryMeta
                    ? `${activeSecondaryMeta.colorClass} shadow-xs`
                    : isMoreMenuOpen
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 hover:border-slate-300'
                }`}
              >
                <LayoutGrid className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Más funciones</span>
                <span className="sm:hidden">Funciones</span>
                {hasPendingMenuActivity && (
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      unreadCollectorAlertsCount > 0
                        ? 'bg-rose-500 animate-pulse'
                        : hasOpenShift && effectiveSubTab !== 'cash-register' && isAdminUser
                        ? 'bg-emerald-500'
                        : 'bg-amber-500'
                    }`}
                    title={
                      unreadCollectorAlertsCount > 0
                        ? 'Alertas de cobradores sin leer'
                        : hasOpenShift && isAdminUser
                        ? 'Caja abierta'
                        : 'Pendientes en Espera o Apartados'
                    }
                  />
                )}
                <ChevronDown
                  className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                    isMoreMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isMoreMenuOpen && (
                <div
                  role="menu"
                  aria-label="Más funciones de ventas"
                  className="absolute right-0 mt-2 w-[min(21rem,calc(100vw-1.5rem))] max-h-[calc(100vh-5rem)] overflow-y-auto overscroll-contain bg-white rounded-2xl border border-slate-200 shadow-xl shadow-slate-900/12 p-2 z-50 animate-tab-fade"
                >
                  {/* Operación Diaria */}
                  <div className="mb-1">
                    <div className="px-2.5 pt-1.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Operación diaria
                    </div>
                    <div className="space-y-0.5">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => selectSubTabFromMenu('pos')}
                        className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs font-semibold transition-colors cursor-pointer ${
                          effectiveSubTab === 'pos'
                            ? 'bg-emerald-50 text-emerald-900'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                            <ShoppingCart className="w-4 h-4" />
                          </span>
                          <span className="min-w-0">
                            <span className="block font-bold text-slate-900 truncate">
                              Vender (POS)
                            </span>
                            <span className="block text-[11px] font-normal text-slate-500 truncate">
                              Punto de venta y facturación
                            </span>
                          </span>
                        </span>
                        {cart.length > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 shrink-0">
                            {totalCartItemsCount}
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => selectSubTabFromMenu('quotations')}
                        className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs font-semibold transition-colors cursor-pointer ${
                          effectiveSubTab === 'quotations'
                            ? 'bg-amber-50 text-amber-900'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                            <Clock className="w-4 h-4" />
                          </span>
                          <span className="min-w-0">
                            <span className="block font-bold text-slate-900 truncate">
                              En Espera / Cotizaciones
                            </span>
                            <span className="block text-[11px] font-normal text-slate-500 truncate">
                              Retomar ventas y presupuestos
                            </span>
                          </span>
                        </span>
                        {pendingQuotationsCount > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 shrink-0">
                            {pendingQuotationsCount}
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => selectSubTabFromMenu('layaways')}
                        className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs font-semibold transition-colors cursor-pointer ${
                          effectiveSubTab === 'layaways'
                            ? 'bg-violet-50 text-violet-900'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-lg bg-violet-50 text-violet-600 flex items-center justify-center shrink-0">
                            <BookmarkCheck className="w-4 h-4" />
                          </span>
                          <span className="min-w-0">
                            <span className="block font-bold text-slate-900 truncate">
                              Apartados
                            </span>
                            <span className="block text-[11px] font-normal text-slate-500 truncate">
                              Planes de pago y contratos
                            </span>
                          </span>
                        </span>
                        {activeLayawaysCount > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-100 text-violet-900 shrink-0">
                            {activeLayawaysCount}
                          </span>
                        )}
                      </button>

                      {isAdminUser && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => selectSubTabFromMenu('cash-register')}
                          className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs font-semibold transition-colors cursor-pointer ${
                            effectiveSubTab === 'cash-register'
                              ? 'bg-emerald-50 text-emerald-900'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <span className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                              <Wallet className="w-4 h-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="block font-bold text-slate-900 truncate">
                                Caja / Arqueo
                              </span>
                              <span className="block text-[11px] font-normal text-slate-500 truncate">
                                {hasOpenShift ? 'Turno abierto ahora' : 'Abrir o cerrar caja'}
                              </span>
                            </span>
                          </span>
                          {hasOpenShift && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 shrink-0">
                              Abierta
                            </span>
                          )}
                        </button>
                      )}

                      {isAdminUser && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => selectSubTabFromMenu('history')}
                          className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs font-semibold transition-colors cursor-pointer ${
                            effectiveSubTab === 'history'
                              ? 'bg-slate-100 text-slate-900'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <span className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                              <History className="w-4 h-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="block font-bold text-slate-900 truncate">
                                Historial de Ventas
                              </span>
                              <span className="block text-[11px] font-normal text-slate-500 truncate">
                                Reimprimir, editar o exportar
                              </span>
                            </span>
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200/80 text-slate-700 shrink-0">
                            {visibleSales.length}
                          </span>
                        </button>
                      )}

                      {onOpenRestaurant && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setIsMoreMenuOpen(false);
                            onOpenRestaurant();
                          }}
                          className="w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs font-semibold text-slate-700 hover:bg-orange-50/70 transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <span className="w-8 h-8 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
                              <UtensilsCrossed className="w-4 h-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="block font-bold text-slate-900 truncate">
                                Mesas / Comandera
                              </span>
                              <span className="block text-[11px] font-normal text-slate-500 truncate">
                                Salón y cocina en vivo
                              </span>
                            </span>
                          </span>
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Clientes y cobros */}
                  {isAdminUser && (
                    <div className="mb-1 pt-1 border-t border-slate-100">
                      <div className="px-2.5 pt-1.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Clientes y cobros
                      </div>
                      <div className="space-y-0.5">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => selectSubTabFromMenu('credits')}
                          className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs font-semibold transition-colors cursor-pointer ${
                            effectiveSubTab === 'credits'
                              ? 'bg-amber-50 text-amber-900'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <span className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                              <Users className="w-4 h-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="block font-bold text-slate-900 truncate">
                                Cuentas por Cobrar
                              </span>
                              <span className="block text-[11px] font-normal text-slate-500 truncate">
                                Créditos, abonos y rutas
                              </span>
                            </span>
                          </span>
                          <span className="flex items-center gap-1 shrink-0">
                            {unreadCollectorAlertsCount > 0 && (
                              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-rose-600 text-white animate-pulse">
                                {unreadCollectorAlertsCount}
                              </span>
                            )}
                            {pendingCreditsCount > 0 && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900">
                                {pendingCreditsCount}
                              </span>
                            )}
                          </span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => selectSubTabFromMenu('loyalty')}
                          className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs font-semibold transition-colors cursor-pointer ${
                            effectiveSubTab === 'loyalty'
                              ? 'bg-amber-50 text-amber-950'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <span className="w-8 h-8 rounded-lg bg-yellow-50 text-amber-600 flex items-center justify-center shrink-0">
                              <Award className="w-4 h-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="block font-bold text-slate-900 truncate">
                                Clientes VIP / Puntos
                              </span>
                              <span className="block text-[11px] font-normal text-slate-500 truncate">
                                Fidelización y premios
                              </span>
                            </span>
                          </span>
                          {loyaltyCustomers.length > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 shrink-0">
                              {loyaltyCustomers.length}
                            </span>
                          )}
                        </button>

                        {canUseWarrantyModule && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => selectSubTabFromMenu('warranty')}
                            className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs font-semibold transition-colors cursor-pointer ${
                              effectiveSubTab === 'warranty'
                                ? 'bg-teal-50 text-teal-900'
                                : 'text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <span className="w-8 h-8 rounded-lg bg-teal-50 text-teal-600 flex items-center justify-center shrink-0">
                                <ShieldCheck className="w-4 h-4" />
                              </span>
                              <span className="min-w-0">
                                <span className="block font-bold text-slate-900 truncate">
                                  Consultar Garantías
                                </span>
                                <span className="block text-[11px] font-normal text-slate-500 truncate">
                                  Artículos cubiertos y reclamos
                                </span>
                              </span>
                            </span>
                            {activeWarrantyBadgeCount > 0 && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-100 text-teal-900 shrink-0">
                                {activeWarrantyBadgeCount}
                              </span>
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Finanzas */}
                  {canViewCostsAndProfits && (
                    <div className="pt-1 border-t border-slate-100">
                      <div className="px-2.5 pt-1.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Finanzas
                      </div>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => selectSubTabFromMenu('expenses')}
                        className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs font-semibold transition-colors cursor-pointer ${
                          effectiveSubTab === 'expenses'
                            ? 'bg-rose-50 text-rose-900'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                            <TrendingUp className="w-4 h-4" />
                          </span>
                          <span className="min-w-0">
                            <span className="block font-bold text-slate-900 truncate">
                              Gastos y Utilidad
                            </span>
                            <span className="block text-[11px] font-normal text-slate-500 truncate">
                              Egresos operativos y margen
                            </span>
                          </span>
                        </span>
                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div
        key={effectiveSubTab}
        className="flex-1 min-h-0 min-w-0 w-full flex flex-col overflow-hidden animate-tab-fade"
      >
      {effectiveSubTab === 'cash-register' ||
      effectiveSubTab === 'credits' ||
      effectiveSubTab === 'expenses' ||
      effectiveSubTab === 'loyalty' ? (
        <POSFinanceTabs
          mode={effectiveSubTab}
          inventory={inventory}
          sales={effectiveSubTab === 'credits' ? salesForCreditsView : visibleSales}
          storeSettings={storeSettings}
          userSession={userSession}
          users={users}
          posFinanceData={
            posFinanceData || {
              companyId: storeSettings.companyId || 'gosen',
              shifts: [],
              expenses: [],
              updatedAt: Date.now(),
            }
          }
          onSavePOSFinanceData={async (updated) => {
            if (onSavePOSFinanceData) await onSavePOSFinanceData(updated);
          }}
          onRecordCreditPayment={async (sale, abone) => {
            if (onRecordCreditPayment) return await onRecordCreditPayment(sale, abone);
            return sale;
          }}
          onRecordSale={onRecordSale}
          onUpdateSale={onUpdateSale}
          onDeleteSale={onDeleteSale}
          onSaveProduct={onSaveProduct}
          onSaveUser={onSaveUser}
          onViewSaleTicket={(sale) => {
            setCompletedSale(sale);
            setShowReceiptModal(true);
          }}
          showToast={showToast}
        />
      ) : effectiveSubTab === 'quotations' ? (
        <POSQuotationsTab
          quotations={quotationsList}
          storeSettings={storeSettings}
          onResumeInPos={handleResumeQuotationInPos}
          onCancelQuotation={handleCancelQuotation}
          onDeleteQuotation={handleDeleteQuotation}
          onGoToPos={() => {
            setActiveSubTab('pos');
            setMobilePosTab('catalog');
          }}
          showToast={showToast}
        />
      ) : effectiveSubTab === 'layaways' ? (
        <LayawaysTab
          inventory={inventory}
          storeSettings={storeSettings}
          userSession={userSession}
          posFinanceData={posFinanceData}
          onSavePOSFinanceData={onSavePOSFinanceData}
          onSaveProduct={onSaveProduct}
          showToast={showToast}
        />
      ) : effectiveSubTab === 'pos' ? (
        /* ==================== POS TERMINAL VIEW (CENTERED & SYMMETRICAL ON ANY SCREEN) ==================== */
        <div className="flex-1 min-h-0 w-full max-w-[1680px] mx-auto px-2.5 sm:px-5 lg:px-8 py-2 sm:py-3.5 flex flex-col md:flex-row items-stretch justify-center gap-3 lg:gap-5 overflow-hidden relative">
          {/* Mobile Segmented POS Switcher (< md) */}
          <div className="md:hidden w-full max-w-xl mx-auto p-1.5 bg-white border border-slate-200/90 rounded-2xl flex items-center justify-between gap-2 shrink-0 shadow-xs">
            <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl w-full">
              <button
                type="button"
                onClick={() => setMobilePosTab('catalog')}
                className={`flex-1 min-h-[40px] flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-extrabold transition-all cursor-pointer active:scale-95 ${
                  mobilePosTab === 'catalog' || mobilePosTab === 'split'
                    ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Tag className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Inventario ({filteredCatalog.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setMobilePosTab('cart')}
                className={`flex-1 min-h-[40px] flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-extrabold transition-all cursor-pointer active:scale-95 ${
                  mobilePosTab === 'cart'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ShoppingCart className="w-4 h-4 shrink-0" />
                <span>Zona de Ticket</span>
                {cart.length > 0 && (
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded-full font-black ${
                      mobilePosTab === 'cart'
                        ? 'bg-white text-emerald-700'
                        : 'bg-emerald-600 text-white ring-1 ring-white/60'
                    }`}
                  >
                    {totalCartItemsCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Left Column: Product Catalog & Search — Centered Card Container */}
          <div
            className={`flex-1 min-w-0 min-h-0 flex flex-col rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden relative ${
              mobilePosTab === 'cart' ? 'hidden md:flex' : 'flex'
            }`}
          >
            {/* Ultra-Compact Search + Warehouse + Categories Header */}
            <div className="px-3 py-2 sm:px-4 sm:py-2.5 bg-white border-b border-slate-200 space-y-2 shrink-0">
              {/* Row 1: Search Input + Compact Warehouse Selector on the same row */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Buscar artículo por nombre, código o escanear barra..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={handleSearchKeyDown}
                    className="w-full pl-10 pr-16 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white transition-all font-medium"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="absolute right-12 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
                      title="Limpiar búsqueda"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold uppercase tracking-wider text-emerald-800 bg-emerald-100 px-1.5 py-0.5 rounded border border-emerald-200">
                    Enter
                  </span>
                </div>

                {/* Compact Warehouse Selector Pill (Shown when Warehouses module is active) */}
                {isWarehousesModuleEnabled && (
                  <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-teal-50/90 border border-teal-200 shrink-0">
                    <Boxes className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                    <span className="text-[11px] font-bold text-teal-900 whitespace-nowrap">
                      {isCollabWarehouseRestricted && allowedPosWarehouses.length === 1
                        ? 'Bodega Asignada:'
                        : 'Bodega:'}
                    </span>
                    <select
                      value={selectedWarehouse.id}
                      onChange={(e) => handleSelectPosWarehouse(e.target.value)}
                      disabled={allowedPosWarehouses.length <= 1}
                      className={`bg-white border border-teal-300 rounded-lg px-2 py-0.5 text-xs font-extrabold text-teal-950 focus:outline-none focus:ring-1 focus:ring-teal-500 max-w-[190px] truncate ${
                        allowedPosWarehouses.length <= 1 ? 'cursor-default' : 'cursor-pointer'
                      }`}
                      title={
                        isCollabWarehouseRestricted
                          ? `Bodegas autorizadas para tu usuario: ${allowedPosWarehouses
                              .map((w) => w.name)
                              .join(', ')}`
                          : 'Seleccionar bodega para mostrar solo sus artículos'
                      }
                    >
                      {allowedPosWarehouses.map((wh) => (
                        <option key={wh.id} value={wh.id}>
                          {wh.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Row 2: Well-spaced Category Filter Buttons */}
              <div className="flex items-center gap-2 overflow-x-auto pb-0.5 text-xs scrollbar-none">
                <button
                  onClick={() => setSelectedCategory('all')}
                  className={`px-3.5 py-1.5 rounded-xl font-bold whitespace-nowrap transition-all cursor-pointer ${
                    selectedCategory === 'all'
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {isWarehousesModuleEnabled
                    ? `En ${selectedWarehouse.name} (${warehouseScopedInventory.length})`
                    : `Todos (${inventory.length})`}
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3.5 py-1.5 rounded-xl font-bold whitespace-nowrap transition-all cursor-pointer ${
                      selectedCategory === cat
                        ? 'bg-slate-900 text-white shadow-2xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Product Catalog Grid — Spacious & High Visibility */}
            <div className="flex-1 min-h-0 p-3 sm:p-4 overflow-y-auto scroll-container pb-28 md:pb-6">
              {isLoading ? (
                <PosProductGridSkeleton count={8} />
              ) : filteredCatalog.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-8 text-slate-400">
                  <Package className="w-12 h-12 mb-3 text-slate-300 stroke-1" />
                  <p className="font-semibold text-slate-600 text-base">
                    {searchQuery.trim()
                      ? 'No se encontraron productos para esa búsqueda'
                      : isWarehousesModuleEnabled
                      ? `No hay artículos con existencia en "${selectedWarehouse.name}"`
                      : 'No se encontraron productos'}
                  </p>
                  <p className="text-xs text-slate-400 mt-1 max-w-sm">
                    {searchQuery.trim()
                      ? 'Verifica el nombre, código o código de barra ingresado.'
                      : isWarehousesModuleEnabled
                      ? 'Cambia de bodega en el selector superior o escribe el nombre de cualquier artículo en el buscador para ver en qué otra bodega hay existencia.'
                      : 'Agrega productos al inventario para comenzar a vender.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3">
                    {displayedCatalog.map((product) => {
                      const stock = getPosWarehouseStock(product);
                      const otherLocations = getOtherWarehousesWithStock(product);
                      const otherWhStock = otherLocations.reduce((acc, loc) => acc + loc.stock, 0);
                      const isOutOfStock = stock <= 0;
                      const qtyInCart = cartQtyMap.get(product.code) || 0;
                      const basePrice = Number(product.price) || 0;
                      const itemDiscount = Math.min(
                        basePrice,
                        Math.max(0, Number(product.discount) || 0)
                      );
                      const hasDiscount = itemDiscount > 0;
                      const finalPrice = Math.max(0, basePrice - itemDiscount);

                      return (
                        <div
                          key={product.code}
                          onClick={() => addToCart(product)}
                          className={`group relative flex flex-col justify-between p-3 rounded-xl border bg-white transition-all text-left select-none ${
                            isOutOfStock
                              ? otherWhStock > 0
                                ? 'bg-amber-50/70 border-amber-300 shadow-xs cursor-pointer'
                                : 'opacity-60 bg-slate-100/70 border-slate-200 cursor-not-allowed'
                              : 'border-slate-200/90 hover:border-emerald-500 hover:shadow-md cursor-pointer hover:-translate-y-0.5'
                          }`}
                        >
                          {/* Top indicators */}
                          <div className="flex items-start justify-between gap-1 mb-2 flex-wrap">
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                isOutOfStock
                                  ? otherWhStock > 0
                                    ? 'bg-amber-200 text-amber-950 border border-amber-400'
                                    : 'bg-rose-100 text-rose-700'
                                  : stock <= 3
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {isOutOfStock
                                ? otherWhStock > 0
                                  ? `0 en ${selectedWarehouse.name}`
                                  : 'Agotado (0 uds)'
                                : `Stock: ${stock}`}
                            </span>

                            <div className="flex items-center gap-1 ml-auto">
                              {hasDiscount && (
                                <span className="text-[10px] font-extrabold bg-rose-500 text-white px-1.5 py-0.5 rounded-full shadow-2xs">
                                  {product.discountType === 'percent' && product.discountValue
                                    ? `-${product.discountValue}%`
                                    : `-L.${itemDiscount.toFixed(0)}`}
                                </span>
                              )}
                              {qtyInCart > 0 && (
                                <span className="text-[10px] font-bold bg-emerald-600 text-white px-1.5 py-0.5 rounded-full shadow-sm">
                                  {qtyInCart} en ticket
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Product Image / Icon */}
                          <div className="w-full h-28 sm:h-32 mb-2 bg-slate-50 rounded-xl flex items-center justify-center overflow-hidden border border-slate-100">
                            <AdaptiveImage
                              src={product.img}
                              secondarySrc={product.img2}
                              alt={product.name}
                              variant="product"
                              hoverScale
                              fallback={
                                <Package className="w-8 h-8 text-slate-300 group-hover:text-emerald-500 transition-colors" />
                              }
                            />
                          </div>

                          {/* Details */}
                          <div className="space-y-1.5 mb-2">
                            <h3
                              className="font-semibold text-slate-900 text-xs sm:text-sm line-clamp-2 leading-snug group-hover:text-emerald-700 transition-colors"
                              title={product.name}
                            >
                              {product.name}
                            </h3>
                            <div className="flex items-center justify-between text-[11px] text-slate-400">
                              <span className="font-mono">{product.code}</span>
                              {product.size && (
                                <span className="bg-slate-100 px-1.5 py-0.2 rounded text-slate-600 font-medium">
                                  {product.size}
                                </span>
                              )}
                            </div>
                            {getProductColors(product).length > 0 && (
                              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                {getProductColors(product).map((colName) => {
                                  const sw = resolveColorSwatch(colName);
                                  const colQty = getProductColorStock(product, colName);
                                  return (
                                    <span
                                      key={colName}
                                      className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded-full border text-[9px] font-bold ${
                                        colQty === 0
                                          ? 'bg-rose-50/80 border-rose-200 text-rose-700'
                                          : 'bg-slate-100 border-slate-200 text-slate-700'
                                      }`}
                                    >
                                      <span
                                        className="w-2 h-2 rounded-full shrink-0 border"
                                        style={{
                                          background: sw.hex,
                                          borderColor: sw.borderHex,
                                        }}
                                      />
                                      <span>{colName}</span>
                                      {colQty !== undefined && (
                                        <span className="font-black tabular-nums">({colQty})</span>
                                      )}
                                    </span>
                                  );
                                })}
                              </div>
                            )}

                            {/* Exact Warehouse Location Banner when item is not in selectedWarehouse */}
                            {isOutOfStock && otherLocations.length > 0 && (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="p-2 rounded-xl bg-amber-100/90 border border-amber-300 text-[11px] text-amber-950 space-y-1.5"
                              >
                                <div className="font-extrabold flex items-center gap-1 text-amber-900">
                                  <Boxes className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                                  <span>Disponible en otra bodega:</span>
                                </div>
                                <div className="space-y-1">
                                  {otherLocations.map((loc) => {
                                    const canSwitchToLoc = allowedPosWarehouses.some(
                                      (w) => w.id === loc.warehouse.id
                                    );
                                    return (
                                      <div
                                        key={loc.warehouse.id}
                                        className="flex items-center justify-between gap-1 bg-white/90 px-2 py-1 rounded-lg border border-amber-200"
                                      >
                                        <span className="font-bold text-slate-800 truncate">
                                          {loc.warehouse.name}:{' '}
                                          <strong className="text-emerald-700">
                                            {loc.stock} uds
                                          </strong>
                                        </span>
                                        {canSwitchToLoc ? (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              handleSelectPosWarehouse(loc.warehouse.id);
                                            }}
                                            className="px-2 py-0.5 rounded-md bg-teal-700 hover:bg-teal-800 text-white font-black text-[10px] shrink-0 cursor-pointer"
                                            title={`Cambiar a ${loc.warehouse.name} para vender este artículo`}
                                          >
                                            Ir a bodega
                                          </button>
                                        ) : (
                                          <span
                                            className="px-1.5 py-0.5 rounded-md bg-slate-200 text-slate-700 font-bold text-[9px] shrink-0"
                                            title="No tienes permiso para facturar desde esta bodega"
                                          >
                                            Sin permiso
                                          </span>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Price & Add Action */}
                          <div className="flex items-center justify-between pt-2 border-t border-slate-100 mt-auto">
                            <div>
                              <span className="text-[10px] text-slate-400 block -mb-0.5">
                                {hasDiscount ? 'Precio c/Desc.' : 'Precio'}
                              </span>
                              {hasDiscount ? (
                                <div className="flex flex-col leading-tight">
                                  <span className="text-[10px] text-slate-400 line-through font-mono">
                                    L. {basePrice.toFixed(2)}
                                  </span>
                                  <span className="font-extrabold text-sm sm:text-base text-emerald-700">
                                    L. {finalPrice.toFixed(2)}
                                  </span>
                                </div>
                              ) : basePrice <= 0 ? (
                                <span className="inline-block px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-extrabold text-[11px] border border-amber-300">
                                  Fijar precio
                                </span>
                              ) : (
                                <span className="font-bold text-sm sm:text-base text-emerald-700">
                                  L. {basePrice.toFixed(2)}
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              disabled={isOutOfStock}
                              className={`p-2 rounded-xl transition-colors ${
                                isOutOfStock
                                  ? 'bg-slate-200 text-slate-400'
                                  : 'bg-emerald-50 text-emerald-700 group-hover:bg-emerald-600 group-hover:text-white'
                              }`}
                              title={isOutOfStock ? 'Sin stock en esta bodega' : 'Agregar al ticket'}
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Load more products button */}
                  {!searchQuery.trim() && filteredCatalog.length > posDisplayLimit && (
                    <div className="text-center pt-2 pb-1">
                      <button
                        type="button"
                        onClick={() => setPosDisplayLimit((prev) => prev + 36)}
                        className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl border border-slate-200 transition-all cursor-pointer shadow-2xs"
                      >
                        Mostrar más productos ({filteredCatalog.length - posDisplayLimit} restantes)
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Floating Mobile Cart Pill Bar (< md phones) */}
            {cart.length > 0 && (
              <div className="md:hidden sticky bottom-3 mx-3 my-2 z-20 pb-1">
                <button
                  type="button"
                  onClick={() => setMobilePosTab('cart')}
                  className="w-full bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white p-3 rounded-2xl shadow-xl flex items-center justify-between transition-all cursor-pointer font-bold text-sm border-2 border-white/90"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-xl bg-emerald-800 text-white flex items-center justify-center text-xs font-black shrink-0 shadow-inner">
                      {totalCartItemsCount}
                    </span>
                    <div className="text-left min-w-0">
                      <div className="text-[10px] text-emerald-100 font-semibold leading-tight">
                        Total a cobrar
                      </div>
                      <div className="text-sm sm:text-base font-black truncate tabular-nums">
                        L. {cartTotal.toFixed(2)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs bg-white text-emerald-900 px-3.5 py-2 rounded-xl font-black shadow-sm shrink-0">
                    <span>Ir a Facturar</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </div>
                </button>
              </div>
            )}
          </div>

          {/* Right Column: Dedicated Ticket Zone — Centered on mobile/tablet, balanced fixed width on desktop */}
          <div
            className={`flex-1 min-h-0 w-full max-w-xl mx-auto md:mx-0 md:max-w-none md:flex-initial md:w-[375px] lg:w-[425px] xl:w-[455px] flex flex-col bg-white rounded-2xl border border-slate-200/90 shadow-md overflow-y-auto md:overflow-hidden scroll-container ${
              mobilePosTab === 'catalog' ? 'hidden md:flex' : 'flex'
            }`}
          >
            {/* Mobile Sticky Top Bar (< md phones): Back to Catalog + Quick Total */}
            <div className="md:hidden sticky top-0 z-20 px-3 py-2 bg-slate-900 text-white border-b border-slate-800 flex items-center justify-between gap-2 shrink-0 shadow-sm">
              <button
                type="button"
                onClick={() => setMobilePosTab('catalog')}
                className="text-xs font-extrabold text-emerald-300 hover:text-emerald-200 bg-white/10 px-2.5 py-1.5 rounded-xl flex items-center gap-1 cursor-pointer active:scale-95"
              >
                <ChevronLeft className="w-4 h-4 shrink-0" />
                <span>+ Productos</span>
              </button>

              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[11px] bg-emerald-500 text-slate-950 font-black px-2 py-0.5 rounded-full shrink-0">
                  {totalCartItemsCount} {totalCartItemsCount === 1 ? 'art.' : 'arts.'}
                </span>
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowSaveQuotationModal(true)}
                    className="px-2 py-1 rounded-lg bg-amber-400/25 text-amber-200 hover:bg-amber-400/40 text-xs font-bold flex items-center gap-1 cursor-pointer"
                    title="Dejar en espera / Cotizar"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>Espera</span>
                  </button>
                )}
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={clearCart}
                    className="p-1.5 rounded-lg bg-rose-500/25 text-rose-200 hover:bg-rose-500/40 text-xs font-bold flex items-center cursor-pointer"
                    title="Vaciar ticket"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Single-Row Slim Ticket Header (Visible on Desktop/Tablet md+) */}
            <div className="hidden md:flex px-3.5 py-2.5 border-b border-slate-200 bg-slate-900 text-white items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Receipt className="w-4 h-4 text-emerald-400 shrink-0" />
                <h2 className="font-extrabold text-sm truncate">Zona de Ticket</h2>
                <span className="text-[11px] bg-emerald-500 text-slate-950 font-black px-2 py-0.5 rounded-full shrink-0">
                  {totalCartItemsCount} {totalCartItemsCount === 1 ? 'art.' : 'arts.'}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[10px] font-bold bg-white/10 text-teal-200 px-2 py-1 rounded-lg border border-white/10 truncate max-w-[130px]">
                  {selectedWarehouse.name}
                </span>
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowSaveQuotationModal(true)}
                    className="px-2.5 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 text-amber-200 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                    title="Guardar factura en espera / cotización sin descontar stock"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>Espera</span>
                  </button>
                )}
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={clearCart}
                    className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                    title="Vaciar ticket"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Vaciar</span>
                  </button>
                )}
              </div>
            </div>

            {activeResumedQuotationNumber && (
              <div className="px-3.5 py-1.5 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-2 text-xs text-amber-950 shrink-0">
                <span className="font-semibold flex items-center gap-1.5 truncate">
                  <Clock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                  <span>
                    Retomando cotización <strong>{activeResumedQuotationNumber}</strong> — Al facturar se marcará como completada
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setActiveResumedQuotationId(null);
                    setActiveResumedQuotationNumber(null);
                  }}
                  className="text-amber-700 hover:text-amber-950 p-0.5 rounded cursor-pointer shrink-0"
                  title="Desvincular de cotización original"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* 1. DEDICATED TICKET ITEMS ZONE (Flows naturally on Android mobile so virtual keyboard never crushes checkout; scrolls independently on md+) */}
            <div className=" shrink-0 md:shrink md:flex-1 md:min-h-[160px] md:overflow-y-auto md:scroll-container p-2.5 sm:p-3 space-y-2 bg-slate-50/50">
              {cart.length === 0 ? (
                <div className="py-8 md:h-full md:min-h-[160px] flex flex-col items-center justify-center text-center px-4 text-slate-400">
                  <Receipt className="w-10 h-10 text-slate-300 mb-2 stroke-1" />
                  <p className="font-bold text-slate-700 text-sm">El ticket está vacío</p>
                  <p className="text-xs text-slate-400 mt-0.5 max-w-[240px]">
                    Toca cualquier producto del inventario o escanea su código para agregarlo aquí.
                  </p>
                </div>
              ) : (
                cart.map((item) => {
                  const productInStore = inventory.find((p) => p.code === item.code);
                  const itemWhId = item.warehouseId || selectedWarehouse.id;
                  const itemWhName =
                    item.warehouseName ||
                    activeWarehouses.find((w) => w.id === itemWhId)?.name ||
                    selectedWarehouse.name;
                  const maxStock = getPosWarehouseStock(productInStore, itemWhId);
                  const basePrice =
                    item.originalPrice !== undefined
                      ? Number(item.originalPrice)
                      : Number(item.price) || 0;
                  const unitDisc = Number(item.unitDiscount) || 0;

                  return (
                    <div
                      key={item.code}
                      className={`p-2.5 bg-white border rounded-xl shadow-2xs space-y-1.5 transition-all ${
                        item.price <= 0 && paymentMethod !== 'credit'
                          ? 'border-amber-400 bg-amber-50/30'
                          : 'border-slate-200/90 hover:border-emerald-400/70'
                      }`}
                    >
                      {/* Row 1: Product Name, SKU & Subtotal */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-slate-900 text-xs sm:text-sm leading-snug break-words">
                            {item.name}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 mt-0.5">
                            <span className="font-mono bg-slate-100 px-1.5 py-0.2 rounded text-[10px] text-slate-700">
                              {item.code}
                            </span>
                            {isWarehousesModuleEnabled && itemWhId !== selectedWarehouse.id && (
                              <span className="bg-teal-50 border border-teal-200 text-teal-800 px-1.5 py-0.2 rounded text-[9.5px] font-bold">
                                {itemWhName}
                              </span>
                            )}
                            {item.size && (
                              <span className="bg-slate-100 px-1.5 py-0.2 rounded text-[10px] font-semibold text-slate-700">
                                {item.size}
                              </span>
                            )}
                            {(() => {
                              const itemColors = productInStore ? getProductColors(productInStore) : [];
                              if (itemColors.length === 0) return null;
                              if (itemColors.length === 1) {
                                const sw = resolveColorSwatch(itemColors[0]);
                                return (
                                  <span className="inline-flex items-center gap-1 bg-slate-100 border border-slate-200 px-1.5 py-0.2 rounded text-[10px] font-semibold text-slate-700">
                                    <span
                                      className="w-2 h-2 rounded-full shrink-0 border"
                                      style={{ background: sw.hex, borderColor: sw.borderHex }}
                                    />
                                    <span>{itemColors[0]}</span>
                                  </span>
                                );
                              }
                              return (
                                <select
                                  value={item.selectedColor || itemColors[0]}
                                  onChange={(e) => updateCartItemColor(item.code, e.target.value)}
                                  className="bg-slate-100 border border-slate-200 rounded px-1.5 py-0.5 text-[10px] font-bold text-slate-700 outline-none focus:border-emerald-500 cursor-pointer"
                                  title="Color vendido"
                                >
                                  {itemColors.map((cName) => {
                                    const cQty = getProductColorStock(productInStore, cName);
                                    return (
                                      <option key={cName} value={cName}>
                                        {cName}
                                        {cQty !== undefined ? ` (${cQty})` : ''}
                                      </option>
                                    );
                                  })}
                                </select>
                              );
                            })()}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          {unitDisc > 0 && (
                            <span className="text-[10px] text-slate-400 line-through font-mono block">
                              L. {(basePrice * item.quantity).toFixed(2)}
                            </span>
                          )}
                          <span className="font-extrabold text-sm text-emerald-700 tabular-nums block">
                            L.{' '}
                            {(paymentMethod === 'credit' &&
                            ((item.creditPrice && item.creditPrice > 0) ||
                              (productInStore?.creditPrice && productInStore.creditPrice > 0))
                              ? (Number(item.creditPrice || productInStore?.creditPrice || item.price) *
                                item.quantity)
                              : item.subtotal
                            ).toFixed(2)}
                          </span>
                        </div>
                      </div>

                      {/* Row 2: Editable Unit Price + Unit Discount (or Credit Unit Price) + Quantity Controls */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          {paymentMethod === 'credit' ? (
                            <>
                              <DollarSign className="w-3 h-3 text-amber-600 shrink-0" />
                              <span className="text-amber-900 font-bold">Precio Créd. L:</span>
                              <input
                                type="number"
                                inputMode="decimal"
                                min="0"
                                step="any"
                                value={
                                  item.creditPrice !== undefined && item.creditPrice > 0
                                    ? item.creditPrice
                                    : productInStore?.creditPrice && productInStore.creditPrice > 0
                                    ? productInStore.creditPrice
                                    : ''
                                }
                                placeholder={item.price.toFixed(2)}
                                onChange={(e) =>
                                  updateCartItemCreditPrice(item.code, parseFloat(e.target.value) || 0)
                                }
                                className="w-22 px-2 py-0.5 bg-amber-50 border border-amber-300 rounded-md text-xs font-black text-amber-900 focus:outline-none focus:ring-1 focus:ring-amber-500 text-right tabular-nums"
                                title="Precio unitario de este artículo al Crédito / Fiado"
                              />
                            </>
                          ) : (
                            <>
                              <span className="text-slate-600 font-semibold">Precio L:</span>
                              <input
                                type="number"
                                inputMode="decimal"
                                min="0"
                                step="any"
                                value={item.price > 0 ? item.price : ''}
                                placeholder="0.00"
                                onChange={(e) =>
                                  updateCartItemPrice(item.code, parseFloat(e.target.value) || 0)
                                }
                                className={`w-20 px-2 py-0.5 rounded-md text-xs font-black text-right tabular-nums focus:outline-none focus:ring-1 ${
                                  item.price <= 0
                                    ? 'bg-amber-50 border-2 border-amber-400 text-amber-900 focus:ring-amber-500'
                                    : 'bg-emerald-50/70 border border-emerald-300 text-emerald-900 focus:ring-emerald-500'
                                }`}
                                title="Precio unitario de venta en Lempiras"
                              />
                              <Tag className="w-3 h-3 text-rose-500 shrink-0 ml-1" />
                              <span className="text-slate-500 font-medium">Desc:</span>
                              <input
                                type="number"
                                inputMode="decimal"
                                min="0"
                                max={basePrice}
                                step="any"
                                value={unitDisc > 0 ? unitDisc : ''}
                                placeholder="0"
                                onChange={(e) =>
                                  updateCartItemDiscount(item.code, parseFloat(e.target.value) || 0)
                                }
                                className="w-16 px-1.5 py-0.5 bg-slate-50 border border-slate-200 rounded-md text-xs font-bold text-rose-600 focus:outline-none focus:ring-1 focus:ring-rose-400 text-right tabular-nums"
                                title="Descuento por unidad en Lempiras"
                              />
                            </>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 sm:gap-2">
                          <div className="flex items-center gap-1 bg-slate-100 border border-slate-200 rounded-xl p-0.5">
                            <button
                              type="button"
                              onClick={() => updateCartQuantity(item.code, item.quantity - 1)}
                              className="w-7 h-7 flex items-center justify-center bg-white text-slate-700 hover:bg-slate-200 rounded-lg cursor-pointer shadow-2xs active:scale-95"
                              title="Restar 1"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <input
                              type="number"
                              inputMode="numeric"
                              min="1"
                              max={maxStock}
                              value={item.quantity}
                              onChange={(e) =>
                                updateCartQuantity(item.code, parseInt(e.target.value) || 1)
                              }
                              className="w-11 text-center text-xs font-extrabold text-slate-900 bg-transparent focus:outline-none tabular-nums"
                            />
                            <button
                              type="button"
                              onClick={() => updateCartQuantity(item.code, item.quantity + 1)}
                              disabled={item.quantity >= maxStock}
                              className="w-7 h-7 flex items-center justify-center bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40 rounded-lg cursor-pointer shadow-2xs active:scale-95"
                              title="Sumar 1"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => removeFromCart(item.code)}
                            className="w-7 h-7 flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                            title="Quitar artículo"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Row 3: Per-Article Individual Warranty Code & Duration */}
                      {canUseWarrantyModule && (
                      <div className="pt-1.5 border-t border-dashed border-slate-200/80">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const nextHasWarranty = !item.hasWarranty;
                              if (nextHasWarranty) {
                                const existingCodes =
                                  item.warrantyCodes && item.warrantyCodes.length > 0
                                    ? item.warrantyCodes
                                    : item.warrantyCode
                                    ? [item.warrantyCode]
                                    : [generateUniqueWarrantyCode(item.code, 0)];
                                updateCartItemWarranty(item.code, {
                                  hasWarranty: true,
                                  warrantyDuration: item.warrantyDuration || posWarrantyDuration || '30 Días',
                                  warrantyCodes: existingCodes,
                                  warrantyCode: existingCodes.filter(Boolean).join(', '),
                                });
                              } else {
                                updateCartItemWarranty(item.code, {
                                  hasWarranty: false,
                                  warrantyCode: '',
                                  warrantyCodes: [],
                                  warrantyNotes: '',
                                });
                              }
                            }}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                              item.hasWarranty
                                ? 'bg-teal-600 text-white shadow-2xs'
                                : 'bg-slate-100 hover:bg-teal-50 text-slate-700 hover:text-teal-800 border border-slate-200'
                            }`}
                          >
                            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {item.hasWarranty
                                ? `Con Garantía (${item.warrantyDuration || '30 Días'})`
                                : 'Sin garantía • Tocar para incluir'}
                            </span>
                          </button>

                          {item.hasWarranty && item.warrantyCode && (
                            <span className="font-mono text-[10px] font-black bg-teal-50 text-teal-900 border border-teal-300 px-2 py-0.5 rounded-md truncate max-w-[180px]">
                              Cód: {item.warrantyCode}
                            </span>
                          )}
                        </div>

                        {item.hasWarranty && (
                          <div className="mt-2 p-2.5 rounded-xl bg-teal-50/80 border border-teal-200 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[10px] font-extrabold uppercase text-teal-900">
                                🛡️ Código(s) de Garantía del Artículo
                              </span>
                              <div className="flex items-center gap-1.5">
                                <select
                                  value={item.warrantyDuration || '30 Días'}
                                  onChange={(e) =>
                                    updateCartItemWarranty(item.code, {
                                      hasWarranty: true,
                                      warrantyDuration: e.target.value,
                                    })
                                  }
                                  className="px-2 py-0.5 bg-white border border-teal-300 rounded-md text-[10.5px] font-black text-teal-900 focus:outline-none focus:ring-1 focus:ring-teal-500 cursor-pointer"
                                >
                                  <option value="15 Días">15 Días</option>
                                  <option value="30 Días">30 Días</option>
                                  <option value="2 Meses">2 Meses</option>
                                  <option value="3 Meses">3 Meses</option>
                                  <option value="6 Meses">6 Meses</option>
                                  <option value="1 Año">1 Año</option>
                                  <option value="2 Años">2 Años</option>
                                </select>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const generated = Array.from(
                                      { length: Math.max(1, item.quantity) },
                                      (_, idx) =>
                                        generateUniqueWarrantyCode(
                                          item.code,
                                          item.quantity > 1 ? idx : undefined
                                        )
                                    );
                                    updateCartItemWarranty(item.code, {
                                      hasWarranty: true,
                                      warrantyCodes: generated,
                                      warrantyCode: generated.join(', '),
                                    });
                                  }}
                                  className="px-2 py-0.5 bg-teal-600 hover:bg-teal-700 text-white rounded-md text-[10px] font-extrabold cursor-pointer shadow-2xs"
                                  title="Generar código único de garantía automáticamente"
                                >
                                  ⚡ Generar {item.quantity > 1 ? `(${item.quantity})` : 'Código'}
                                </button>
                              </div>
                            </div>

                            {item.quantity <= 1 ? (
                              <input
                                type="text"
                                value={item.warrantyCode || ''}
                                onChange={(e) =>
                                  updateCartItemWarranty(item.code, {
                                    hasWarranty: true,
                                    warrantyCode: e.target.value,
                                    warrantyCodes: e.target.value.trim() ? [e.target.value.trim()] : [],
                                  })
                                }
                                placeholder="Escribe o escanea el código de garantía de este artículo..."
                                className="w-full px-2.5 py-1.5 bg-white border border-teal-300 rounded-lg text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-teal-500"
                              />
                            ) : (
                              <div className="space-y-1.5">
                                <span className="text-[10px] text-teal-800 font-semibold block">
                                  Este artículo lleva {item.quantity} unidades. Ingresa el código de cada unidad individual:
                                </span>
                                {Array.from({ length: item.quantity }, (_, uIdx) => {
                                  const currentCodes =
                                    item.warrantyCodes && item.warrantyCodes.length > 0
                                      ? [...item.warrantyCodes]
                                      : (item.warrantyCode || '')
                                          .split(',')
                                          .map((s) => s.trim())
                                          .filter(Boolean);
                                  return (
                                    <div key={uIdx} className="flex items-center gap-1.5">
                                      <span className="text-[10px] font-black text-teal-900 w-16 shrink-0">
                                        Unidad #{uIdx + 1}:
                                      </span>
                                      <input
                                        type="text"
                                        value={currentCodes[uIdx] || ''}
                                        onChange={(e) => {
                                          const nextArr = Array.from(
                                            { length: item.quantity },
                                            (__, i) => currentCodes[i] || ''
                                          );
                                          nextArr[uIdx] = e.target.value;
                                          updateCartItemWarranty(item.code, {
                                            hasWarranty: true,
                                            warrantyCodes: nextArr,
                                            warrantyCode: nextArr.map((c) => c.trim()).filter(Boolean).join(', '),
                                          });
                                        }}
                                        placeholder={`Código de garantía Unidad #${uIdx + 1}...`}
                                        className="flex-1 px-2 py-1 bg-white border border-teal-300 rounded-lg text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-teal-500"
                                      />
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            <input
                              type="text"
                              value={item.warrantyNotes || ''}
                              onChange={(e) =>
                                updateCartItemWarranty(item.code, {
                                  hasWarranty: true,
                                  warrantyNotes: e.target.value,
                                })
                              }
                              placeholder="Serie / Modelo / IMEI o condición especial de este artículo (Opcional)"
                              className="w-full px-2.5 py-1 bg-white border border-teal-200 rounded-lg text-[11px] text-slate-700 focus:outline-none focus:ring-1 focus:ring-teal-500"
                            />
                          </div>
                        )}
                      </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* 2. CHECKOUT CONTROLS FOOTER (Flows naturally on Android mobile with extra bottom clearance; compact scrollable footer on md+) */}
            <div className="border-t border-slate-200 bg-white p-3 pb-6 md:pb-3 space-y-2.5 shrink-0 md:max-h-[54vh] md:overflow-y-auto md:scroll-container">
              {/* Compact Customer & VIP Selector Bar (1 line by default, expandable on click) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowCustomerFieldsPos((prev) => !prev)}
                    className={`flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-1.5 cursor-pointer transition-all ${
                      showCustomerFieldsPos ||
                      paymentMethod === 'credit' ||
                      (customerName.trim().toLowerCase() !== 'consumidor final' &&
                        customerName.trim() !== '')
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <User className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span className="truncate">
                        {customerName.trim() || 'Consumidor Final'}
                        {customerPhone ? ` • ${customerPhone}` : ''}
                      </span>
                    </span>
                    <span className="text-[10px] font-extrabold text-emerald-700 bg-white px-2 py-0.5 rounded-md border border-emerald-200 shrink-0">
                      {showCustomerFieldsPos || paymentMethod === 'credit' ? 'Ocultar' : 'Editar'}
                    </span>
                  </button>

                  {loyaltyConfig.enabled && loyaltyCustomers.length > 0 && (
                    <select
                      value={matchedLoyaltyCustomer?.id || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedLoyaltyCustomerId(val);
                        setRedeemLoyaltyPoints(false);
                        const found = loyaltyCustomers.find((c) => c.id === val);
                        if (found) {
                          setCustomerName(found.name);
                          setCustomerPhone(found.phone || '');
                          setCustomerRtn(found.rtn || '');
                        }
                      }}
                      className="max-w-[155px] px-2 py-1.5 rounded-xl bg-amber-50 border border-amber-300 text-[11px] font-extrabold text-amber-950 focus:outline-none focus:ring-1 focus:ring-amber-500 cursor-pointer truncate shrink-0"
                      title="Seleccionar Cliente Frecuente VIP"
                    >
                      <option value="">🏆 Cliente VIP ({loyaltyCustomers.length})</option>
                      {loyaltyCustomers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.currentPoints} pts)
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {/* Editable Invoice Generator / Issuer Bar in POS */}
                <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl">
                  <span className="text-[11px] font-bold text-slate-600 shrink-0">
                    {effectiveInvoiceTemplate.issuerLabel || 'Generado por'}:
                  </span>
                  <input
                    type="text"
                    value={invoiceIssuerName}
                    onChange={(e) => {
                      setHasCustomIssuerTyped(true);
                      setInvoiceIssuerName(e.target.value);
                    }}
                    placeholder="Nombre de quien genera la factura"
                    className="flex-1 min-w-0 bg-white px-2 py-1 rounded-lg border border-slate-200 focus:outline-none focus:ring-1 focus:ring-emerald-500 text-xs font-bold text-slate-800"
                  />
                </div>

                {/* Expandable Customer Inputs */}
                {(showCustomerFieldsPos || paymentMethod === 'credit') && (
                  <div className="p-2 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        placeholder="Nombre del Cliente *"
                        value={customerName}
                        onChange={(e) => {
                          setCustomerName(e.target.value);
                          if (selectedLoyaltyCustomerId) setSelectedLoyaltyCustomerId('');
                        }}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 text-xs font-semibold"
                      />
                      <input
                        type="text"
                        placeholder="Identidad / RTN"
                        value={customerRtn}
                        onChange={(e) => setCustomerRtn(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 font-mono text-xs"
                      />
                    </div>
                    <div className="relative">
                      <input
                        type="tel"
                        placeholder="WhatsApp / Teléfono para ticket y contrato"
                        value={customerPhone}
                        onChange={(e) => {
                          setCustomerPhone(e.target.value);
                          if (selectedLoyaltyCustomerId) setSelectedLoyaltyCustomerId('');
                        }}
                        className="w-full pl-7 pr-2.5 py-1.5 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 text-xs text-slate-800"
                      />
                      <WhatsAppIcon className="w-3.5 h-3.5 text-emerald-600 absolute left-2 top-2" />
                    </div>
                    {paymentMethod === 'credit' && (
                      <input
                        type="text"
                        placeholder="Domicilio / Dirección de instalación del cliente (Contrato)"
                        value={customerAddressPos}
                        onChange={(e) => setCustomerAddressPos(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-white border border-amber-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500 text-xs text-slate-800"
                      />
                    )}
                  </div>
                )}

                {/* Compact 1-Line VIP Loyalty Bar when matched */}
                {loyaltyConfig.enabled && matchedLoyaltyCustomer && (
                  <div className="px-2.5 py-1.5 rounded-xl bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Award className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="font-bold text-amber-300 truncate">
                        {matchedLoyaltyCustomer.currentPoints} pts disp.
                      </span>
                      <span className="text-emerald-300 font-semibold">
                        (+{pointsEarnedOnCurrentCart} hoy)
                      </span>
                    </div>

                    {matchedLoyaltyCustomer.currentPoints >= loyaltyConfig.minPointsToRedeem &&
                      cartSubtotal > 0 && (
                        <button
                          type="button"
                          onClick={() => setRedeemLoyaltyPoints(!redeemLoyaltyPoints)}
                          className={`px-2.5 py-1 rounded-lg font-black text-[10px] flex items-center gap-1 cursor-pointer transition-all ${
                            redeemLoyaltyPoints
                              ? 'bg-emerald-500 text-slate-950'
                              : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                          }`}
                        >
                          <Gift className="w-3 h-3 shrink-0" />
                          <span>
                            {redeemLoyaltyPoints
                              ? `✓ -L. ${loyaltyRedemptionCalc.discountLps.toFixed(2)}`
                              : `Canjear (-L. ${Math.min(
                                  cartSubtotal,
                                  matchedLoyaltyCustomer.currentPoints *
                                    loyaltyConfig.lempirasPerPointRedeem
                                ).toFixed(2)})`}
                          </span>
                        </button>
                      )}
                  </div>
                )}
              </div>

              {/* Well-spaced Payment Method Buttons */}
              <div className="grid grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => setPaymentMethod('cash')}
                  className={`py-2 px-2 rounded-xl text-xs font-extrabold border flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-95 ${
                    paymentMethod === 'cash'
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <DollarSign className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Efectivo</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentMethod('card')}
                  className={`py-2 px-2 rounded-xl text-xs font-extrabold border flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-95 ${
                    paymentMethod === 'card'
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Tarjeta</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentMethod('transfer')}
                  className={`py-2 px-2 rounded-xl text-xs font-extrabold border flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-95 ${
                    paymentMethod === 'transfer'
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <Building className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Transf.</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPaymentMethod('credit');
                    setShowCustomerFieldsPos(true);
                    if (customerName.trim().toLowerCase() === 'consumidor final') {
                      setCustomerName('');
                    }
                  }}
                  className={`py-2 px-2 rounded-xl text-xs font-extrabold border flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-95 ${
                    paymentMethod === 'credit'
                      ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                      : 'bg-amber-50/70 text-amber-900 border-amber-200 hover:bg-amber-100'
                  }`}
                >
                  <Users className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Fiado</span>
                </button>
              </div>

              {/* Compact Credit / Fiado Box + Contract Parameters */}
              {paymentMethod === 'credit' && cart.length > 0 && (
                <div className="p-2.5 bg-amber-50 border-2 border-amber-300 rounded-xl space-y-2 text-xs shadow-2xs">
                  <div className="flex items-center justify-between border-b border-amber-200/80 pb-1">
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-900 flex items-center gap-1">
                      <FileText className="w-3.5 h-3.5 text-amber-700" />
                      Cuenta Fiada • Precio al Crédito + Contrato
                    </span>
                    <span className="text-[10px] font-bold text-slate-600 bg-white px-2 py-0.5 rounded-md border border-amber-200">
                      Precio Contado: <strong>L. {cartTotal.toFixed(2)}</strong>
                    </span>
                  </div>

                  {/* Highlighted Financed Article Price Input (Precio al Crédito vs Contado) */}
                  <div className="p-2 bg-white border border-amber-300 rounded-xl space-y-1.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                      <div className="min-w-0">
                        <label className="block text-[11px] font-black text-amber-950 uppercase tracking-tight">
                          (A) Precio / Valor del Artículo al Crédito (L.) *
                        </label>
                        <span className="text-[10px] text-slate-500 block leading-tight">
                          Ingresa el valor financiado al crédito (distinto al precio de contado)
                        </span>
                      </div>
                      <div className="relative sm:w-44 shrink-0">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-amber-800 font-black text-xs pointer-events-none">
                          L.
                        </span>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.01"
                          min="0"
                          placeholder={defaultCartCreditTotal.toFixed(2)}
                          value={creditTotalPriceInput}
                          onChange={(e) => {
                            setCreditTotalPriceInput(e.target.value);
                            setCreditCustomQuota('');
                          }}
                          className="w-full pl-7 pr-2.5 py-1.5 bg-amber-50/70 border-2 border-amber-400 rounded-lg text-sm font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:bg-white tabular-nums"
                        />
                      </div>
                    </div>

                    {/* Quick Credit Price Markup Buttons over Cash Price */}
                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
                      <span className="text-[10px] font-bold text-slate-500 mr-0.5">
                        Calcular sobre contado:
                      </span>
                      {[15, 20, 25, 30, 40, 50].map((pct) => {
                        const calcVal = Number((cartTotal * (1 + pct / 100)).toFixed(2));
                        const isActive = Math.abs(effectiveCreditTotal - calcVal) < 0.05;
                        return (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => {
                              setCreditTotalPriceInput(calcVal.toFixed(2));
                              setCreditCustomQuota('');
                            }}
                            className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold border transition-all cursor-pointer ${
                              isActive
                                ? 'bg-amber-600 text-white border-amber-600'
                                : 'bg-amber-50/80 text-amber-900 border-amber-200 hover:bg-amber-100'
                            }`}
                          >
                            +{pct}% (L.{calcVal.toFixed(0)})
                          </button>
                        );
                      })}
                      {creditTotalPriceInput !== '' && (
                        <button
                          type="button"
                          onClick={() => {
                            setCreditTotalPriceInput('');
                            setCreditCustomQuota('');
                          }}
                          className="px-1.5 py-0.5 rounded-md text-[10px] font-bold text-slate-500 hover:text-rose-600 cursor-pointer ml-auto"
                        >
                          Restaurar
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    <div>
                      <label className="block text-[10px] font-bold text-amber-900 mb-0.5">
                        (B) Prima / Abono (L.)
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        enterKeyHint="done"
                        step="0.01"
                        min="0"
                        max={financedCreditBase}
                        placeholder="0.00"
                        value={creditInitialDeposit}
                        onChange={(e) => {
                          setCreditInitialDeposit(e.target.value);
                          setCreditCustomQuota('');
                        }}
                        className="w-full px-2 py-1 bg-white border border-amber-300 rounded-lg text-xs font-bold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-amber-900 mb-0.5">
                        (D) N° Cuotas (
                        {creditPaymentFrequencyPos === 'weekly'
                          ? 'Semanas'
                          : creditPaymentFrequencyPos === 'biweekly'
                          ? 'Quincenas'
                          : creditPaymentFrequencyPos === 'daily'
                          ? 'Días'
                          : 'Meses'}
                        )
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        enterKeyHint="done"
                        min="1"
                        max="60"
                        placeholder="6"
                        value={creditInstallmentsCount}
                        onChange={(e) => {
                          setCreditInstallmentsCount(e.target.value);
                          setCreditCustomQuota('');
                        }}
                        className="w-full px-2 py-1 bg-white border border-amber-300 rounded-lg text-xs font-bold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-amber-900 mb-0.5">
                        (C) Valor Cuota (L.)
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        enterKeyHint="done"
                        step="0.01"
                        min="0"
                        placeholder={(() => {
                          const fin = Math.max(
                            0,
                            financedCreditBase - (parseFloat(creditInitialDeposit) || 0)
                          );
                          const cnt = Math.max(1, parseInt(creditInstallmentsCount, 10) || 6);
                          return (fin / cnt).toFixed(2);
                        })()}
                        value={creditCustomQuota}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCreditCustomQuota(val);
                          const numQuota = parseFloat(val);
                          if (numQuota > 0) {
                            const cnt = Math.max(1, parseInt(creditInstallmentsCount, 10) || 6);
                            const prima = Math.max(0, parseFloat(creditInitialDeposit) || 0);
                            const impliedMerchTotal = Number(
                              Math.max(0, prima + numQuota * cnt - shippingAddedToCredit).toFixed(2)
                            );
                            setCreditTotalPriceInput(impliedMerchTotal.toFixed(2));
                          }
                        }}
                        className="w-full px-2 py-1 bg-white border border-amber-300 rounded-lg text-xs font-bold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-amber-900 mb-0.5">
                        Inicio / 1er Pago
                      </label>
                      <input
                        type="date"
                        value={creditDueDate}
                        onChange={(e) => setCreditDueDate(e.target.value)}
                        className="w-full px-2 py-1 bg-white border border-amber-300 rounded-lg text-xs text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <div>
                      <label className="block text-[10px] font-bold text-amber-900 mb-0.5">
                        Frecuencia Cobro
                      </label>
                      <select
                        value={creditPaymentFrequencyPos}
                        onChange={(e) =>
                          setCreditPaymentFrequencyPos(
                            e.target.value as 'daily' | 'weekly' | 'biweekly' | 'monthly'
                          )
                        }
                        className="w-full px-2 py-1 bg-white border border-amber-300 rounded-lg text-[11px] font-bold text-slate-900"
                      >
                        <option value="daily">Diario (+1d)</option>
                        <option value="weekly">Semanal (+7d)</option>
                        <option value="biweekly">Quincenal (+15d)</option>
                        <option value="monthly">Mensual (+30d)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-amber-900 mb-0.5">
                        Cobrador de Ruta
                      </label>
                      <select
                        value={creditAssignedCollectorPos}
                        onChange={(e) => setCreditAssignedCollectorPos(e.target.value)}
                        className="w-full px-2 py-1 bg-white border border-amber-300 rounded-lg text-[11px] font-bold text-slate-900"
                      >
                        <option value="">-- Sin asignar --</option>
                        {users
                          .filter(
                            (u) =>
                              u.role === 'collaborator' &&
                              belongsToCompany(u.companyId, storeSettings.companyId || 'gosen', u.id)
                          )
                          .map((col) => (
                            <option key={col.id} value={col.username}>
                              🛵 {col.name}
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      placeholder="Marca Artículo (Opcional, ej. Mabe)"
                      value={creditArticleBrand}
                      onChange={(e) => setCreditArticleBrand(e.target.value)}
                      className="w-full px-2 py-1 bg-white border border-amber-200 rounded-lg text-[11px] text-slate-800"
                    />
                    <input
                      type="text"
                      placeholder="Modelo / Serie (Opcional)"
                      value={creditArticleModel}
                      onChange={(e) => setCreditArticleModel(e.target.value)}
                      className="w-full px-2 py-1 bg-white border border-amber-200 rounded-lg text-[11px] text-slate-800"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-amber-950 pt-1 border-t border-amber-200/80">
                    <span>
                      (A) Valor Crédito:{' '}
                      <strong className="font-black text-slate-900">
                        L. {effectiveCreditTotal.toFixed(2)}
                      </strong>
                    </span>
                    <span>
                      (E) Saldo a Financiar:{' '}
                      <strong className="font-black text-rose-700">
                        L.{' '}
                        {Math.max(
                          0,
                          financedCreditBase - (parseFloat(creditInitialDeposit) || 0)
                        ).toFixed(2)}
                      </strong>
                    </span>
                    <span>
                      Cuota:{' '}
                      <strong className="font-black text-emerald-800">
                        L.{' '}
                        {(() => {
                          if (parseFloat(creditCustomQuota) > 0) {
                            return parseFloat(creditCustomQuota).toFixed(2);
                          }
                          const fin = Math.max(
                            0,
                            financedCreditBase - (parseFloat(creditInitialDeposit) || 0)
                          );
                          const cnt = Math.max(1, parseInt(creditInstallmentsCount, 10) || 6);
                          return (fin / cnt).toFixed(2);
                        })()}{' '}
                        × {Math.max(1, parseInt(creditInstallmentsCount, 10) || 6)}
                      </strong>
                    </span>
                    {shippingPaidCashInCredit > 0 && (
                      <span className="w-full text-[10.5px] font-extrabold text-sky-900 bg-sky-100/80 border border-sky-200 rounded-lg px-2 py-1 flex items-center justify-between">
                        <span>Cobro hoy al contado (Prima + Envío):</span>
                        <strong className="tabular-nums">
                          L.{' '}
                          {(
                            (parseFloat(creditInitialDeposit) || 0) +
                            shippingPaidCashInCredit
                          ).toFixed(2)}
                        </strong>
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Cash Received & Change Box — Ergonomic full-width input on Android mobile + 1-tap denomination buttons */}
              {paymentMethod === 'cash' && cart.length > 0 && (
                <div className="p-2.5 bg-emerald-50/90 border border-emerald-200 rounded-xl space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <div className="relative flex-1 min-w-0">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-emerald-800 font-extrabold text-xs pointer-events-none">
                        Efectivo L.
                      </span>
                      <input
                        type="number"
                        inputMode="decimal"
                        enterKeyHint="done"
                        step="0.01"
                        placeholder={cartTotal.toFixed(2)}
                        value={cashGiven}
                        onChange={(e) => setCashGiven(e.target.value)}
                        className="w-full pl-22 pr-3 py-2 bg-white border border-emerald-300 rounded-xl text-sm font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 tabular-nums"
                      />
                    </div>
                    <div className="grid grid-cols-4 sm:flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setCashGiven(cartTotal.toFixed(2))}
                        className="py-1.5 px-2 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold rounded-lg cursor-pointer active:scale-95 text-center shadow-2xs"
                      >
                        Exacto
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setCashGiven((Math.ceil(cartTotal / 100) * 100 || 100).toFixed(2))
                        }
                        className="py-1.5 px-2 bg-emerald-200/90 hover:bg-emerald-300 text-emerald-950 text-[11px] font-extrabold rounded-lg cursor-pointer active:scale-95 text-center"
                      >
                        L.100
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setCashGiven((Math.ceil(cartTotal / 200) * 200 || 200).toFixed(2))
                        }
                        className="py-1.5 px-2 bg-emerald-200/90 hover:bg-emerald-300 text-emerald-950 text-[11px] font-extrabold rounded-lg cursor-pointer active:scale-95 text-center"
                      >
                        L.200
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setCashGiven((Math.ceil(cartTotal / 500) * 500 || 500).toFixed(2))
                        }
                        className="py-1.5 px-2 bg-emerald-200/90 hover:bg-emerald-300 text-emerald-950 text-[11px] font-extrabold rounded-lg cursor-pointer active:scale-95 text-center"
                      >
                        L.500
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs px-1 pt-0.5 border-t border-emerald-200/60">
                    <span className="font-bold text-slate-700">Cambio / Vuelto:</span>
                    <span
                      className={`font-black text-xs sm:text-sm tabular-nums ${
                        isCashInsufficient ? 'text-rose-600' : 'text-emerald-800'
                      }`}
                    >
                      {isCashInsufficient
                        ? `Faltan L. ${(cartTotal - numericCashGiven).toFixed(2)}`
                        : `L. ${cashChange.toFixed(2)}`}
                    </span>
                  </div>
                </div>
              )}

              {/* Shipping / Freight & Fuel Option Bar (Available for cash, card, transfer & credit sales) */}
              {cart.length > 0 && (
                <div className="p-2.5 bg-sky-50/80 border border-sky-200 rounded-xl space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={posIncludeShipping}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setPosIncludeShipping(checked);
                          if (!checked) {
                            setPosShippingCostInput('');
                            setPosShippingMarginInput('');
                            setPosShippingNotes('');
                          }
                          if (paymentMethod === 'credit') {
                            setCreditCustomQuota('');
                          }
                        }}
                        className="w-4 h-4 rounded text-sky-600 focus:ring-sky-500 cursor-pointer"
                      />
                      <span className="text-xs font-extrabold text-sky-950 flex items-center gap-1">
                        <Truck className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                        <span>Con Envío / Flete y Combustible</span>
                      </span>
                    </label>

                    {posIncludeShipping && posShippingCharge > 0 && (
                      <span className="text-[11px] font-black text-sky-900 bg-white border border-sky-200 px-2 py-0.5 rounded-lg tabular-nums">
                        + L. {posShippingCharge.toFixed(2)}
                      </span>
                    )}
                  </div>

                  {posIncludeShipping && (
                    <div className="space-y-2 pt-1.5 border-t border-sky-200/70">
                      {paymentMethod === 'credit' && (
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-[10px] font-extrabold text-sky-900 uppercase tracking-wide">
                            Aplicar envío a:
                          </span>
                          <div className="inline-flex items-center bg-white p-0.5 rounded-lg border border-sky-200">
                            <button
                              type="button"
                              onClick={() => {
                                setPosShippingApplyTo('credit');
                                setCreditCustomQuota('');
                              }}
                              className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold transition-colors cursor-pointer ${
                                posShippingApplyTo === 'credit'
                                  ? 'bg-sky-600 text-white'
                                  : 'text-sky-900 hover:bg-sky-50'
                              }`}
                            >
                              Sumar al Crédito
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setPosShippingApplyTo('cash');
                                setCreditCustomQuota('');
                              }}
                              className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold transition-colors cursor-pointer ${
                                posShippingApplyTo === 'cash'
                                  ? 'bg-emerald-600 text-white'
                                  : 'text-sky-900 hover:bg-sky-50'
                              }`}
                            >
                              Cobrar al Contado
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-3 gap-1.5">
                        <div>
                          <label className="block text-[10px] font-bold text-sky-900 mb-0.5 truncate">
                            Costo Flete/Comb.
                          </label>
                          <input
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="any"
                            placeholder="0.00"
                            value={posShippingCostInput}
                            onChange={(e) => {
                              setPosShippingCostInput(e.target.value);
                              if (paymentMethod === 'credit') setCreditCustomQuota('');
                            }}
                            className="w-full px-2 py-1 bg-white border border-sky-300 rounded-lg text-xs font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-sky-500 tabular-nums"
                          />
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-0.5">
                            <label className="text-[10px] font-bold text-sky-900 truncate">
                              Margen
                            </label>
                            <div className="inline-flex items-center bg-white rounded border border-sky-200 overflow-hidden">
                              <button
                                type="button"
                                onClick={() => {
                                  if (posShippingMarginMode === 'percent') {
                                    setPosShippingMarginMode('amount');
                                    setPosShippingMarginInput(
                                      posShippingProfit > 0 ? posShippingProfit.toFixed(2) : ''
                                    );
                                  }
                                }}
                                className={`px-1 text-[9px] font-black cursor-pointer ${
                                  posShippingMarginMode === 'amount'
                                    ? 'bg-sky-700 text-white'
                                    : 'text-sky-700'
                                }`}
                              >
                                L.
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (posShippingMarginMode === 'amount') {
                                    setPosShippingMarginMode('percent');
                                    const pct =
                                      posShippingCost > 0
                                        ? (posShippingProfit / posShippingCost) * 100
                                        : 0;
                                    setPosShippingMarginInput(pct > 0 ? pct.toFixed(1) : '');
                                  }
                                }}
                                className={`px-1 text-[9px] font-black cursor-pointer ${
                                  posShippingMarginMode === 'percent'
                                    ? 'bg-sky-700 text-white'
                                    : 'text-sky-700'
                                }`}
                              >
                                %
                              </button>
                            </div>
                          </div>
                          <input
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="any"
                            placeholder="0"
                            value={posShippingMarginInput}
                            onChange={(e) => {
                              setPosShippingMarginInput(e.target.value);
                              if (paymentMethod === 'credit') setCreditCustomQuota('');
                            }}
                            className="w-full px-2 py-1 bg-white border border-sky-300 rounded-lg text-xs font-bold text-emerald-700 focus:outline-none focus:ring-1 focus:ring-sky-500 tabular-nums"
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-sky-900 mb-0.5 truncate">
                            Cobro Cliente (L.)
                          </label>
                          <input
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="any"
                            placeholder="0.00"
                            value={posShippingCharge > 0 ? String(posShippingCharge) : ''}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw === '') {
                                setPosShippingCostInput('');
                                setPosShippingMarginInput('');
                                if (paymentMethod === 'credit') setCreditCustomQuota('');
                                return;
                              }
                              const target = Math.max(0, parseFloat(raw) || 0);
                              setPosShippingMarginMode('amount');
                              if (target >= posShippingCost) {
                                const nextMargin = Number((target - posShippingCost).toFixed(2));
                                setPosShippingMarginInput(nextMargin > 0 ? String(nextMargin) : '');
                              } else {
                                setPosShippingCostInput(String(Number(target.toFixed(2))));
                                setPosShippingMarginInput('');
                              }
                              if (paymentMethod === 'credit') setCreditCustomQuota('');
                            }}
                            className="w-full px-2 py-1 bg-white border border-sky-400 rounded-lg text-xs font-black text-sky-950 focus:outline-none focus:ring-1 focus:ring-sky-500 tabular-nums"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <input
                          type="text"
                          placeholder="Destino / Ruta de envío (Opcional, ej. Col. Kennedy, Choloma)"
                          value={posShippingNotes}
                          onChange={(e) => setPosShippingNotes(e.target.value)}
                          className="flex-1 min-w-[160px] px-2 py-1 bg-white border border-sky-200 rounded-lg text-[11px] text-slate-800 focus:outline-none focus:ring-1 focus:ring-sky-500"
                        />
                        {posShippingCharge > 0 && (
                          <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-1 rounded-lg tabular-nums shrink-0">
                            Ganancia envío: L. {posShippingProfit.toFixed(2)}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Product Warranty Option Bar (Choose EXACT articles covered by warranty) */}
              {canUseWarrantyModule && (() => {
                const selectedWarrantyCount = cart.filter((it) => it.hasWarranty === true).length;
                const toggleAllCartWarranty = (enable: boolean) => {
                  setCart((prev) =>
                    prev.map((it) => {
                      if (enable) {
                        const existingCodes =
                          it.warrantyCodes && it.warrantyCodes.length > 0
                            ? it.warrantyCodes
                            : it.warrantyCode
                            ? [it.warrantyCode]
                            : [generateUniqueWarrantyCode(it.code, 0)];
                        return {
                          ...it,
                          hasWarranty: true,
                          warrantyDuration: it.warrantyDuration || posWarrantyDuration || '30 Días',
                          warrantyCodes: existingCodes,
                          warrantyCode: existingCodes.filter(Boolean).join(', '),
                        };
                      }
                      return {
                        ...it,
                        hasWarranty: false,
                        warrantyCode: '',
                        warrantyCodes: [],
                        warrantyNotes: '',
                      };
                    })
                  );
                  setPosIncludeWarranty(enable);
                  if (enable && !posWarrantyTerms) {
                    setPosWarrantyTerms(getDefaultWarrantyTermsForStore());
                  }
                };

                return (
                <div className="p-2 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <label className="flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={posIncludeWarranty}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setPosIncludeWarranty(checked);
                          if (checked) {
                            if (!posWarrantyTerms) {
                              setPosWarrantyTerms(getDefaultWarrantyTermsForStore());
                            }
                            if (cart.length > 0 && selectedWarrantyCount === 0) {
                              toggleAllCartWarranty(true);
                            }
                          } else {
                            toggleAllCartWarranty(false);
                          }
                        }}
                        className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                      />
                      <span className="text-xs font-extrabold text-emerald-950 flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>Incluir Garantía</span>
                        {cart.length > 0 && (
                          <span className="text-[10px] font-bold text-emerald-700 bg-white/80 border border-emerald-200 px-1.5 py-0.5 rounded-md">
                            {selectedWarrantyCount}/{cart.length} art.
                          </span>
                        )}
                      </span>
                    </label>

                    {posIncludeWarranty && (
                      <div className="flex items-center gap-1 ml-auto">
                        <select
                          value={posWarrantyDuration}
                          onChange={(e) => setPosWarrantyDuration(e.target.value)}
                          className="px-2 py-0.5 bg-white border border-emerald-300 rounded-lg text-[11px] font-black text-emerald-900 focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer"
                          title="Plazo de garantía del producto"
                        >
                          <option value="15 Días">15 Días</option>
                          <option value="30 Días">30 Días (1 Mes)</option>
                          <option value="2 Meses">2 Meses</option>
                          <option value="3 Meses">3 Meses</option>
                          <option value="6 Meses">6 Meses</option>
                          <option value="1 Año">1 Año (12 Meses)</option>
                          <option value="Según Artículo">Según Artículo</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => setShowPosWarrantyDetails((prev) => !prev)}
                          className="px-2 py-0.5 rounded-lg bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold cursor-pointer"
                        >
                          {showPosWarrantyDetails ? 'Ocultar' : 'Detalle'}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Per-article selection checklist */}
                  {posIncludeWarranty && cart.length > 0 && (
                    <div className="pt-1.5 border-t border-emerald-200/70 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[10px] font-bold text-emerald-900">
                        <span>Elige qué artículos entran en garantía:</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => toggleAllCartWarranty(true)}
                            className="px-1.5 py-0.5 rounded bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                          >
                            Todos
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleAllCartWarranty(false)}
                            className="px-1.5 py-0.5 rounded bg-white border border-slate-300 text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            Ninguno
                          </button>
                        </div>
                      </div>
                      <div className="max-h-28 overflow-y-auto space-y-1 pr-0.5">
                        {cart.map((it) => {
                          const checked = Boolean(it.hasWarranty);
                          return (
                            <label
                              key={`wcheck_${it.code}`}
                              className={`flex items-center justify-between gap-2 px-2 py-1 rounded-lg border text-[11px] cursor-pointer transition-colors ${
                                checked
                                  ? 'bg-white border-emerald-300 text-emerald-950 font-bold'
                                  : 'bg-slate-50/80 border-slate-200 text-slate-500'
                              }`}
                            >
                              <span className="flex items-center gap-1.5 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      const existingCodes =
                                        it.warrantyCodes && it.warrantyCodes.length > 0
                                          ? it.warrantyCodes
                                          : it.warrantyCode
                                          ? [it.warrantyCode]
                                          : [generateUniqueWarrantyCode(it.code, 0)];
                                      updateCartItemWarranty(it.code, {
                                        hasWarranty: true,
                                        warrantyDuration:
                                          it.warrantyDuration || posWarrantyDuration || '30 Días',
                                        warrantyCodes: existingCodes,
                                        warrantyCode: existingCodes.filter(Boolean).join(', '),
                                      });
                                    } else {
                                      updateCartItemWarranty(it.code, {
                                        hasWarranty: false,
                                        warrantyCode: '',
                                        warrantyCodes: [],
                                        warrantyNotes: '',
                                      });
                                    }
                                  }}
                                  className="w-3.5 h-3.5 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer shrink-0"
                                />
                                <span className="truncate">{it.name}</span>
                              </span>
                              <span className="text-[10px] font-bold shrink-0">
                                {checked ? 'Con garantía' : 'No aplica'}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {posIncludeWarranty && showPosWarrantyDetails && (
                    <div className="space-y-1.5 pt-1 border-t border-emerald-200/70">
                      <input
                        type="text"
                        placeholder="Serie / Modelo / IMEI / Detalle del artículo (Opcional)"
                        value={posWarrantySerialNotes}
                        onChange={(e) => setPosWarrantySerialNotes(e.target.value)}
                        className="w-full px-2 py-1 bg-white border border-emerald-200 rounded-lg text-[11px] text-slate-800 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                      />
                      <textarea
                        rows={2}
                        placeholder="Condiciones de cobertura de la garantía..."
                        value={posWarrantyTerms}
                        onChange={(e) => setPosWarrantyTerms(e.target.value)}
                        className="w-full px-2 py-1 bg-white border border-emerald-200 rounded-lg text-[11px] text-slate-700 focus:outline-none focus:ring-1 focus:ring-emerald-500 resize-none"
                      />
                    </div>
                  )}
                </div>
                );
              })()}

              {/* Compact Discount + ISV + Subtotal Row */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-1.5 border-t border-slate-100">
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-slate-700">Desc:</span>
                  <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setDiscountType('amount')}
                      className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer ${
                        discountType === 'amount'
                          ? 'bg-slate-800 text-white'
                          : 'text-slate-600'
                      }`}
                    >
                      L.
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiscountType('percent')}
                      className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer ${
                        discountType === 'percent'
                          ? 'bg-slate-800 text-white'
                          : 'text-slate-600'
                      }`}
                    >
                      %
                    </button>
                  </div>
                  <input
                    type="number"
                    inputMode="decimal"
                    enterKeyHint="done"
                    min="0"
                    max={discountType === 'percent' ? 100 : cartSubtotal || undefined}
                    step="any"
                    placeholder="0"
                    value={discountValue}
                    onChange={(e) => setDiscountValue(e.target.value)}
                    className="w-20 px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-emerald-500 tabular-nums"
                  />
                </div>

                <label className="flex items-center gap-1.5 cursor-pointer select-none font-semibold text-slate-700 py-1">
                  <input
                    type="checkbox"
                    checked={applyTax}
                    onChange={(e) => setApplyTax(e.target.checked)}
                    className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                  />
                  <span>+15% ISV</span>
                </label>

                <div className="text-right ml-auto">
                  {discountAmount > 0 && (
                    <span className="text-[11px] font-bold text-rose-600 mr-2 tabular-nums">
                      -L. {discountAmount.toFixed(2)}
                    </span>
                  )}
                  <span className="text-xs font-bold text-slate-700 tabular-nums">
                    Sub: L. {cartSubtotal.toFixed(2)}
                  </span>
                </div>
              </div>

              {/* Sticky Bottom Checkout Action + Hold/Quotation Button on Android Mobile so it is always reachable */}
              <div className="sticky bottom-0 z-20 bg-white pt-1.5 pb-1 md:static md:p-0 flex flex-col sm:flex-row items-stretch gap-2">
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowSaveQuotationModal(true)}
                    disabled={isSubmittingSale || isSavingQuotation}
                    className="py-2.5 px-3.5 rounded-2xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
                    title="Guardar como cotización o dejar factura en espera hasta que el cliente confirme"
                  >
                    <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                    <span className="whitespace-nowrap">
                      {activeResumedQuotationNumber ? 'Actualizar Espera' : 'En Espera / Cotizar'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleCheckout}
                  disabled={
                    cart.length === 0 ||
                    isSubmittingSale ||
                    (paymentMethod === 'cash' && isCashInsufficient)
                  }
                  className={`flex-1 min-h-[52px] py-3 px-4 rounded-2xl font-black text-sm sm:text-base flex items-center justify-between gap-2 transition-all shadow-lg cursor-pointer ${
                    cart.length === 0 ||
                    isSubmittingSale ||
                    (paymentMethod === 'cash' && isCashInsufficient)
                      ? 'bg-slate-300 text-slate-500 cursor-not-allowed shadow-none'
                      : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/25 active:scale-[0.99]'
                  }`}
                >
                  {isSubmittingSale ? (
                    <div className="w-full flex items-center justify-center gap-2">
                      <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin shrink-0" />
                      <span>Registrando venta...</span>
                    </div>
                  ) : (
                    <>
                      <span className="flex items-center gap-2">
                        <CheckCircle2 className="w-5 h-5 shrink-0" />
                        <span>
                          {paymentMethod === 'credit'
                            ? 'Registrar Crédito + Contrato'
                            : 'Cobrar y Facturar'}
                        </span>
                      </span>
                      <span className="text-base sm:text-lg font-black bg-black/20 px-3 py-1 rounded-xl tabular-nums">
                        L. {activeCheckoutTotal.toFixed(2)}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : effectiveSubTab === 'history' ? (
        /* ==================== SALES HISTORY VIEW (CENTERED MARGINS) ==================== */
        <div className="flex-1 min-h-0 h-full w-full overflow-y-auto scroll-container px-3 sm:px-6 lg:px-8 py-3 sm:py-5 pb-40 md:pb-24">
          <div className="w-full max-w-[1640px] mx-auto space-y-4 sm:space-y-5">
            {/* Top KPI Metrics Banner */}
          <div className={`grid grid-cols-2 ${canViewCostsAndProfits ? 'lg:grid-cols-5' : 'lg:grid-cols-4'} gap-2.5 sm:gap-3`}>
            <div className="p-3 sm:p-4 bg-white rounded-xl border border-slate-200 shadow-xs flex items-center justify-between gap-2 min-w-0">
              <div className="min-w-0">
                <span className="text-[11px] sm:text-xs text-slate-500 font-medium block truncate">Total Facturado</span>
                <span className="text-sm sm:text-xl font-extrabold text-emerald-700 block truncate">
                  L. {salesMetrics.revenue.toFixed(2)}
                </span>
                {canViewCostsAndProfits && (
                  <span className="text-[10px] text-slate-400 block truncate">
                    Costo: L. {salesMetrics.totalCost.toFixed(2)}
                  </span>
                )}
              </div>
              <div className="p-2 sm:p-2.5 bg-emerald-50 rounded-xl text-emerald-600 shrink-0 hidden sm:flex">
                <DollarSign className="w-5 h-5" />
              </div>
            </div>

            {/* Ganancia Neta Card (Hidden for collaborators unless authorized) */}
            {canViewCostsAndProfits && (
              <div className="p-3 sm:p-4 bg-white rounded-xl border border-slate-200 shadow-xs flex items-center justify-between gap-2 min-w-0">
                <div className="min-w-0">
                  <span className="text-[11px] sm:text-xs text-slate-500 font-medium block truncate">
                    Ganancia Neta
                  </span>
                  <span
                    className={`text-sm sm:text-xl font-extrabold block truncate ${
                      salesMetrics.profit >= 0 ? 'text-teal-700' : 'text-rose-600'
                    }`}
                  >
                    {salesMetrics.profit >= 0 ? '+' : ''}L. {salesMetrics.profit.toFixed(2)}
                  </span>
                  <span className="text-[10px] text-slate-400 block truncate">
                    Margen: {salesMetrics.marginPct.toFixed(1)}%
                  </span>
                </div>
                <div className="p-2 sm:p-2.5 bg-teal-50 rounded-xl text-teal-600 shrink-0 hidden sm:flex">
                  <TrendingUp className="w-5 h-5" />
                </div>
              </div>
            )}

            <div className="p-3 sm:p-4 bg-white rounded-xl border border-slate-200 shadow-xs flex items-center justify-between gap-2 min-w-0">
              <div className="min-w-0">
                <span className="text-[11px] sm:text-xs text-slate-500 font-medium block truncate">Ventas Completadas</span>
                <span className="text-sm sm:text-xl font-extrabold text-slate-900 block">
                  {salesMetrics.count}
                </span>
                {salesMetrics.cancelledCount > 0 && (
                  <span className="text-[10px] text-rose-500 block truncate">
                    ({salesMetrics.cancelledCount} anuladas)
                  </span>
                )}
              </div>
              <div className="p-2 sm:p-2.5 bg-blue-50 rounded-xl text-blue-600 shrink-0 hidden sm:flex">
                <Receipt className="w-5 h-5" />
              </div>
            </div>

            <div className="p-3 sm:p-4 bg-white rounded-xl border border-slate-200 shadow-xs flex items-center justify-between gap-2 min-w-0">
              <div className="min-w-0">
                <span className="text-[11px] sm:text-xs text-slate-500 font-medium block truncate">Unidades Vendidas</span>
                <span className="text-sm sm:text-xl font-extrabold text-slate-900 block">
                  {salesMetrics.itemsSold}
                </span>
              </div>
              <div className="p-2 sm:p-2.5 bg-purple-50 rounded-xl text-purple-600 shrink-0 hidden sm:flex">
                <Package className="w-5 h-5" />
              </div>
            </div>

            <div className="col-span-2 lg:col-span-1 p-3 sm:p-4 bg-white rounded-xl border border-slate-200 shadow-xs flex items-center justify-between gap-2 min-w-0">
              <div className="min-w-0">
                <span className="text-[11px] sm:text-xs text-slate-500 font-medium block truncate">Ticket Promedio</span>
                <span className="text-sm sm:text-xl font-extrabold text-slate-900 block truncate">
                  L. {salesMetrics.avgTicket.toFixed(2)}
                </span>
              </div>
              <div className="p-2 sm:p-2.5 bg-amber-50 rounded-xl text-amber-600 shrink-0 hidden sm:flex">
                <Percent className="w-5 h-5" />
              </div>
            </div>
          </div>

          {/* History Filters & Action Toolbar (Organized in 2 Clean Rows) */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-3.5">
            {/* Top Row: Search Box + Export Excel & Print/PDF Action Buttons */}
            <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
              {/* Search Box */}
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Buscar por N° de venta, cliente, vendedor o producto..."
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  className="w-full pl-10 pr-9 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                {historySearch && (
                  <button
                    type="button"
                    onClick={() => setHistorySearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Action Buttons: Export Excel (.xlsx) & Imprimir / PDF */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleExportCSV}
                  className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold rounded-xl transition-colors cursor-pointer shadow-2xs whitespace-nowrap"
                  title="Exportar historial de ventas a Excel (.xlsx) ordenado por columnas"
                >
                  <FileSpreadsheet className="w-4 h-4 shrink-0" />
                  <span>Exportar Excel (.xlsx)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (filteredSalesHistory.length === 0) {
                      showToast('No hay ventas en el filtro actual para imprimir o exportar.', 'warning');
                      return;
                    }
                    setShowSalesReportPrintModal(true);
                  }}
                  className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-bold rounded-xl transition-colors cursor-pointer shadow-2xs whitespace-nowrap"
                  title="Imprimir reporte de ventas en cualquier impresora o guardar como PDF"
                >
                  <Printer className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Imprimir / PDF</span>
                </button>
              </div>
            </div>

            {/* Bottom Row: Clean, Compact Date / Calendar / Year-Month-Day & Status Filters */}
            <div className="flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-2.5 pt-3 border-t border-slate-100 text-xs">
              {/* Left Group: Quick Shortcuts + Calendar & Year/Month/Day Selectors */}
              <div className="flex flex-wrap items-center gap-2">
                {/* Compact Quick Buttons */}
                <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 gap-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setHistoryDateFilter('today_yesterday');
                      setHistoryExactDate('');
                      setHistoryYearFilter('all');
                      setHistoryMonthFilter('all');
                      setHistoryDayFilter('all');
                    }}
                    className={`px-2.5 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                      historyDateFilter === 'today_yesterday'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Hoy y Ayer ({dateFilterCounts.today_yesterday})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHistoryDateFilter('today');
                      setHistoryExactDate('');
                      setHistoryYearFilter('all');
                      setHistoryMonthFilter('all');
                      setHistoryDayFilter('all');
                    }}
                    className={`px-2.5 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                      historyDateFilter === 'today'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Hoy ({dateFilterCounts.today})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHistoryDateFilter('yesterday');
                      setHistoryExactDate('');
                      setHistoryYearFilter('all');
                      setHistoryMonthFilter('all');
                      setHistoryDayFilter('all');
                    }}
                    className={`px-2.5 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                      historyDateFilter === 'yesterday'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Ayer ({dateFilterCounts.yesterday})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHistoryDateFilter('all');
                      setHistoryExactDate('');
                      setHistoryYearFilter('all');
                      setHistoryMonthFilter('all');
                      setHistoryDayFilter('all');
                    }}
                    className={`px-2.5 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                      historyDateFilter === 'all'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Todas ({dateFilterCounts.all})
                  </button>
                </div>

                {/* Unified Calendar + Year + Month (Ene-Dic) + Day Bar */}
                <div className="flex flex-wrap items-center gap-1.5 bg-slate-50 px-2 py-1 rounded-xl border border-slate-200">
                  {/* Direct Calendar Date Picker */}
                  <div className="relative flex items-center" title="Seleccionar fecha exacta en el calendario">
                    <Calendar className="w-3.5 h-3.5 text-emerald-600 mr-1.5 shrink-0 pointer-events-none" />
                    <input
                      type="date"
                      value={historyExactDate}
                      onChange={(e) => {
                        const val = e.target.value;
                        setHistoryExactDate(val);
                        if (val) {
                          const [y, m, d] = val.split('-');
                          setHistoryYearFilter(String(Number(y)));
                          setHistoryMonthFilter(String(Number(m)));
                          setHistoryDayFilter(String(Number(d)));
                          setHistoryDateFilter('custom');
                        } else {
                          setHistoryDayFilter('all');
                          if (historyYearFilter === 'all' && historyMonthFilter === 'all') {
                            setHistoryDateFilter('today_yesterday');
                          }
                        }
                      }}
                      className={`bg-white border rounded-lg px-2 py-1 text-xs font-bold focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer ${
                        historyExactDate
                          ? 'border-emerald-500 text-emerald-800 bg-emerald-50/40'
                          : 'border-slate-200 text-slate-700'
                      }`}
                    />
                  </div>

                  {/* Year Selector */}
                  <select
                    value={historyYearFilter}
                    onChange={(e) => {
                      const yr = e.target.value;
                      setHistoryYearFilter(yr);
                      setHistoryExactDate('');
                      if (yr === 'all' && historyMonthFilter === 'all' && historyDayFilter === 'all') {
                        setHistoryDateFilter('all');
                      } else {
                        setHistoryDateFilter('custom');
                      }
                    }}
                    className={`bg-white border rounded-lg px-2 py-1 text-xs font-bold focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer ${
                      historyDateFilter === 'custom' && historyYearFilter !== 'all'
                        ? 'border-emerald-500 text-emerald-800 bg-emerald-50/40'
                        : 'border-slate-200 text-slate-700'
                    }`}
                    title="Filtrar por Año"
                  >
                    <option value="all">Año: Todos</option>
                    {availableSalesYears.map((yr) => (
                      <option key={yr} value={String(yr)}>
                        Año {yr}
                      </option>
                    ))}
                  </select>

                  {/* Month Selector (Enero - Diciembre) */}
                  <select
                    value={historyMonthFilter}
                    onChange={(e) => {
                      const mo = e.target.value;
                      setHistoryMonthFilter(mo);
                      setHistoryExactDate('');
                      if (mo !== 'all' && historyYearFilter === 'all') {
                        setHistoryYearFilter(String(new Date().getFullYear()));
                      }
                      if (mo === 'all' && historyYearFilter === 'all' && historyDayFilter === 'all') {
                        setHistoryDateFilter('all');
                      } else {
                        setHistoryDateFilter('custom');
                      }
                    }}
                    className={`bg-white border rounded-lg px-2 py-1 text-xs font-bold focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer ${
                      historyDateFilter === 'custom' && historyMonthFilter !== 'all'
                        ? 'border-emerald-500 text-emerald-800 bg-emerald-50/40'
                        : 'border-slate-200 text-slate-700'
                    }`}
                    title="Filtrar por Mes (Enero a Diciembre)"
                  >
                    <option value="all">Mes: Todos (Ene - Dic)</option>
                    {MONTH_NAMES.map((m) => {
                      const count = monthSalesCounts[m.value] || 0;
                      return (
                        <option key={m.value} value={m.value}>
                          {m.value.padStart(2, '0')} - {m.label} ({count})
                        </option>
                      );
                    })}
                  </select>

                  {/* Day Selector (1 - 31) */}
                  <select
                    value={historyDayFilter}
                    onChange={(e) => {
                      const dy = e.target.value;
                      setHistoryDayFilter(dy);
                      setHistoryExactDate('');
                      if (dy !== 'all') {
                        if (historyYearFilter === 'all') {
                          setHistoryYearFilter(String(new Date().getFullYear()));
                        }
                        if (historyMonthFilter === 'all') {
                          setHistoryMonthFilter(String(new Date().getMonth() + 1));
                        }
                        setHistoryDateFilter('custom');
                      } else if (historyYearFilter === 'all' && historyMonthFilter === 'all') {
                        setHistoryDateFilter('all');
                      } else {
                        setHistoryDateFilter('custom');
                      }
                    }}
                    className={`bg-white border rounded-lg px-2 py-1 text-xs font-bold focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer ${
                      historyDateFilter === 'custom' && historyDayFilter !== 'all'
                        ? 'border-emerald-500 text-emerald-800 bg-emerald-50/40'
                        : 'border-slate-200 text-slate-700'
                    }`}
                    title="Filtrar por Día del mes"
                  >
                    <option value="all">Día: Todos</option>
                    {Array.from({ length: 31 }, (_, idx) => String(idx + 1)).map((d) => (
                      <option key={d} value={d}>
                        Día {d.padStart(2, '0')}
                      </option>
                    ))}
                  </select>

                  {/* Reset custom date filter button */}
                  {historyDateFilter === 'custom' && (
                    <button
                      type="button"
                      onClick={() => {
                        setHistoryDateFilter('today_yesterday');
                        setHistoryExactDate('');
                        setHistoryYearFilter('all');
                        setHistoryMonthFilter('all');
                        setHistoryDayFilter('all');
                      }}
                      className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold flex items-center gap-1 transition-colors cursor-pointer"
                      title="Quitar filtro de fecha personalizada"
                    >
                      <X className="w-3 h-3" />
                      <span>Limpiar</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Right Group: Seller & Status Dropdowns */}
              <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                {isAdminUser ? (
                  <select
                    value={historySellerFilter}
                    onChange={(e) => setHistorySellerFilter(e.target.value as any)}
                    className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-slate-700 font-bold focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer"
                    title="Filtrar por quién realizó la venta"
                  >
                    <option value="all">Vendedor: Todos</option>
                    <option value="admin">Administrador</option>
                    <option value="collaborator">Colaboradores</option>
                  </select>
                ) : (
                  <div
                    className="inline-flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 rounded-xl px-2.5 py-1.5 text-emerald-900 font-extrabold text-xs"
                    title="Solo visualizas las ventas facturadas por tu usuario"
                  >
                    <User className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="truncate max-w-[160px]">
                      Mis Ventas: {userSession?.userName || 'Colaborador'}
                    </span>
                  </div>
                )}

                <select
                  value={historyStatusFilter}
                  onChange={(e) => setHistoryStatusFilter(e.target.value as any)}
                  className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-slate-700 font-bold focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer"
                >
                  <option value="all">Estado: Todos</option>
                  <option value="completed">Completadas</option>
                  <option value="cancelled">Anuladas</option>
                </select>
              </div>
            </div>

            {/* Subtle Active Period Summary Pill when filtering by Calendar / Month / Year */}
            {historyDateFilter === 'custom' && (
              <div className="flex items-center justify-between px-3 py-1.5 bg-emerald-50/80 border border-emerald-200 rounded-xl text-xs text-emerald-900">
                <div className="flex items-center gap-2 font-bold">
                  <Calendar className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Mostrando ventas de: {activePeriodLabel}</span>
                </div>
                <span className="font-extrabold text-emerald-700">
                  {filteredSalesHistory.length} {filteredSalesHistory.length === 1 ? 'venta encontrada' : 'ventas encontradas'}
                </span>
              </div>
            )}
          </div>

          {/* Sales History Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs">
            {filteredSalesHistory.length === 0 ? (
              <div className="p-12 text-center text-slate-400">
                <Receipt className="w-12 h-12 mx-auto mb-2 text-slate-300 stroke-1" />
                <p className="font-semibold text-slate-700 text-base">No se encontraron ventas</p>
                <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                  No hay transacciones registradas que coincidan con los filtros seleccionados.
                </p>
              </div>
            ) : (
              <div>
                {/* Mobile Card List (< sm) */}
                <div className="sm:hidden p-2.5 space-y-2.5">
                  {paginatedSalesHistory.map((sale) => {
                    const isCancelled = sale.status === 'cancelled';
                    const sellerInfo = getSaleSellerInfo(sale);
                    const fin = getSaleFinancials(sale);
                    return (
                      <div
                        key={sale.id}
                        className={`p-3.5 rounded-xl border border-slate-200/90 shadow-2xs space-y-2.5 bg-white ${
                          isCancelled ? 'bg-rose-50/30 border-rose-200' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-xs text-slate-900 bg-slate-100 px-2 py-0.5 rounded">
                            {sale.saleNumber}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                              isCancelled ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {isCancelled ? 'Anulada' : 'Completada'}
                          </span>
                        </div>

                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="font-bold text-sm text-slate-800 break-words">
                              {sale.customerName || 'Consumidor Final'}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              {sale.date}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="text-[10px] text-slate-400 block">Total</span>
                            <span
                              className={`text-base font-black block ${
                                isCancelled ? 'line-through text-slate-400' : 'text-emerald-700'
                              }`}
                            >
                              L. {sale.total.toFixed(2)}
                            </span>
                            {!isCancelled && canViewCostsAndProfits && (
                              <span
                                className={`text-[10px] font-bold block ${
                                  fin.profit >= 0 ? 'text-teal-700' : 'text-rose-600'
                                }`}
                              >
                                Ganancia: {fin.profit >= 0 ? '+' : ''}L. {fin.profit.toFixed(2)} ({fin.marginPct.toFixed(0)}%)
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Seller / Cashier Info Row on Mobile */}
                        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-100 text-xs">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {sellerInfo.role === 'admin' ? (
                              <ShieldCheck className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            ) : (
                              <User className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                            )}
                            <span className="text-slate-500 text-[11px] shrink-0">Vendedor:</span>
                            <span className="font-bold text-slate-800 truncate">
                              {sellerInfo.name}
                            </span>
                          </div>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md border shrink-0 ${
                              sellerInfo.role === 'admin'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-indigo-50 text-indigo-800 border-indigo-200'
                            }`}
                          >
                            {sellerInfo.roleLabel}
                          </span>
                        </div>
                        {sale.warehouseName && (
                          <div className="flex items-center gap-1.5 text-[11px] font-bold text-teal-800 bg-teal-50/80 border border-teal-200/80 px-2.5 py-1 rounded-lg">
                            <Boxes className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                            <span>Bodega: {sale.warehouseName}</span>
                          </div>
                        )}

                        {/* Preview of sold items inside the mobile card */}
                        {sale.items && sale.items.length > 0 && (
                          <div className="bg-slate-50 rounded-lg p-2 border border-slate-100 space-y-1 text-[11px] text-slate-600">
                            {sale.items.map((it, idx) => (
                              <div key={idx} className="flex items-start justify-between gap-2">
                                <span className="break-words flex-1">
                                  <strong className="text-slate-800">{it.quantity}x</strong> {it.name}
                                  {it.size ? ` (${it.size})` : ''}
                                </span>
                                <span className="font-semibold text-slate-800 shrink-0">
                                  L. {it.subtotal.toFixed(2)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-500">
                          <span className="flex items-center gap-1 font-medium">
                            <Package className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>
                              {sale.totalItems} {sale.totalItems === 1 ? 'art.' : 'arts.'}
                            </span>
                            <span className="text-slate-300">·</span>
                            <span className="capitalize">
                              {sale.paymentMethod === 'cash'
                                ? 'Efectivo'
                                : sale.paymentMethod === 'card'
                                ? 'Tarjeta'
                                : sale.paymentMethod === 'credit'
                                ? 'Crédito'
                                : 'Transf.'}
                            </span>
                          </span>

                          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setCompletedSale(sale);
                                setReceiptModalTab(sale.paymentMethod === 'credit' ? 'both' : 'ticket');
                                setShowReceiptModal(true);
                              }}
                              className="min-h-[40px] px-3 py-2 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 shadow-2xs"
                            >
                              <Printer className="w-4 h-4 text-emerald-600 shrink-0" />
                              <span>{sale.paymentMethod === 'credit' ? 'Ticket + Contrato' : 'Ver Ticket'}</span>
                            </button>
                            {sale.paymentMethod === 'credit' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCompletedSale(sale);
                                  setReceiptModalTab('contract');
                                  setShowReceiptModal(true);
                                }}
                                className="min-h-[40px] px-3 py-2 text-xs font-bold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 shadow-2xs"
                              >
                                <FileText className="w-4 h-4 text-amber-700 shrink-0" />
                                <span>Contrato Crédito</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDownloadSalePdf('letter', sale)}
                              className="min-h-[40px] px-3 py-2 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 shadow-2xs"
                              title="Descargar factura en PDF"
                            >
                              <Download className="w-4 h-4 text-rose-600 shrink-0" />
                              <span>PDF Carta</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSendTicketWhatsApp(sale, sale.customerPhone)}
                              className="min-h-[40px] px-3 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition-colors active:scale-95 shadow-2xs col-span-2 sm:col-span-1"
                              title="Enviar ticket por WhatsApp"
                            >
                              <WhatsAppIcon className="w-4 h-4 fill-white shrink-0" />
                              <span>WhatsApp</span>
                            </button>
                            {canUseWarrantyModule && (
                              <button
                                type="button"
                                onClick={() => handleSendWarrantyWhatsApp(sale, sale.customerPhone)}
                                className="min-h-[40px] px-3 py-2 text-xs font-bold text-teal-900 bg-teal-50 hover:bg-teal-100 border border-teal-300 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 shadow-2xs col-span-2 sm:col-span-1"
                                title="Mandar Certificado de Garantía por WhatsApp"
                              >
                                <ShieldCheck className="w-4 h-4 text-teal-600 shrink-0" />
                                <span>Mandar Garantía</span>
                              </button>
                            )}
                            {!isCancelled && canEditSales && onUpdateSale && (
                              <button
                                type="button"
                                onClick={() => setSaleToEdit(sale)}
                                className="min-h-[40px] px-3 py-2 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 shadow-2xs"
                                title="Editar datos o artículos de la factura"
                              >
                                <Edit2 className="w-4 h-4 text-indigo-600 shrink-0" />
                                <span>Editar</span>
                              </button>
                            )}
                            {!isCancelled && (
                              <button
                                type="button"
                                onClick={() => handleRequestCancelSale(sale)}
                                className="min-h-[40px] px-3 py-2 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl cursor-pointer flex items-center justify-center gap-1.5 active:scale-95 shadow-2xs"
                                title={
                                  canCancelSales
                                    ? 'Anular venta y devolver stock'
                                    : 'Anular venta (Requiere clave de Administrador)'
                                }
                              >
                                {!canCancelSales ? (
                                  <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                ) : (
                                  <RotateCcw className="w-4 h-4 text-rose-600 shrink-0" />
                                )}
                                <span>Anular</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop / Tablet Table (>= sm) */}
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 text-[11px] uppercase tracking-wider font-semibold">
                    <tr>
                      <th className="py-3 px-4">N° Venta</th>
                      <th className="py-3 px-4">Fecha y Hora</th>
                      <th className="py-3 px-4">Cliente</th>
                      <th className="py-3 px-4">Vendedor / Usuario</th>
                      <th className="py-3 px-4">Artículos</th>
                      <th className="py-3 px-4">Método</th>
                      <th className="py-3 px-4 text-right">Total</th>
                      {canViewCostsAndProfits && (
                        <th className="py-3 px-4 text-right">Ganancia Neta</th>
                      )}
                      <th className="py-3 px-4 text-center">Estado</th>
                      <th className="py-3 px-4 text-center">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {paginatedSalesHistory.map((sale) => {
                      const isCancelled = sale.status === 'cancelled';
                      const sellerInfo = getSaleSellerInfo(sale);
                      const fin = getSaleFinancials(sale);

                      return (
                        <tr
                          key={sale.id}
                          className={`hover:bg-slate-50/80 transition-colors ${
                            isCancelled ? 'bg-rose-50/40 text-slate-400' : ''
                          }`}
                        >
                          <td className="py-3 px-4 font-mono font-bold text-slate-900">
                            <div>{sale.saleNumber}</div>
                            {sale.lastEditedBy && (
                              <div className="text-[10px] text-indigo-600 font-sans font-semibold">
                                ✏️ Editada
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                            {sale.date}
                          </td>
                          <td className="py-3 px-4 font-medium text-slate-900">
                            <div>{sale.customerName || 'Consumidor Final'}</div>
                            {sale.customerRtn && (
                              <div className="text-[10px] text-slate-400 font-mono">
                                RTN: {sale.customerRtn}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex flex-col items-start gap-1">
                              <span className="font-bold text-slate-900 flex items-center gap-1.5">
                                {sellerInfo.role === 'admin' ? (
                                  <ShieldCheck className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                ) : (
                                  <User className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                                )}
                                <span>{sellerInfo.name}</span>
                              </span>
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                  sellerInfo.role === 'admin'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                }`}
                              >
                                {sellerInfo.roleLabel}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex flex-col items-start gap-1">
                              <span className="inline-flex items-center gap-1 font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-full text-xs">
                                <Package className="w-3 h-3 text-slate-500" />
                                {sale.totalItems} {sale.totalItems === 1 ? 'ítem' : 'ítems'}
                              </span>
                              {sale.warehouseName && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-teal-800 bg-teal-50 border border-teal-200 px-1.5 py-0.5 rounded-md">
                                  <Boxes className="w-2.5 h-2.5 text-teal-600" />
                                  {sale.warehouseName}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <span className="capitalize text-slate-600">
                              {sale.paymentMethod === 'cash'
                                ? 'Efectivo'
                                : sale.paymentMethod === 'card'
                                ? 'Tarjeta'
                                : sale.paymentMethod === 'transfer'
                                ? 'Transferencia'
                                : sale.paymentMethod === 'credit'
                                ? 'Crédito'
                                : 'Otro'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-bold text-slate-900">
                            <span className={isCancelled ? 'line-through text-slate-400' : 'text-emerald-700'}>
                              L. {sale.total.toFixed(2)}
                            </span>
                          </td>
                          {canViewCostsAndProfits && (
                            <td className="py-3 px-4 text-right">
                              {isCancelled ? (
                                <span className="text-xs text-slate-400">—</span>
                              ) : (
                                <div className="flex flex-col items-end">
                                  <span
                                    className={`font-bold text-xs sm:text-sm ${
                                      fin.profit >= 0 ? 'text-teal-700' : 'text-rose-600'
                                    }`}
                                  >
                                    {fin.profit >= 0 ? '+' : ''}L. {fin.profit.toFixed(2)}
                                  </span>
                                  <span className="text-[10px] text-slate-400 font-mono">
                                    Costo: L. {fin.totalCost.toFixed(2)} ({fin.marginPct.toFixed(0)}%)
                                  </span>
                                </div>
                              )}
                            </td>
                          )}
                          <td className="py-3 px-4 text-center">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                isCancelled
                                  ? 'bg-rose-100 text-rose-700'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {isCancelled ? 'Anulada' : 'Completada'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-center">
                            <div className="flex items-center justify-center gap-1">
                              {/* View receipt / print modal */}
                              <button
                                type="button"
                                onClick={() => {
                                  setCompletedSale(sale);
                                  setReceiptModalTab(
                                    sale.paymentMethod === 'credit' && canUseCreditContract
                                      ? 'both'
                                      : 'ticket'
                                  );
                                  setShowReceiptModal(true);
                                }}
                                className="p-1.5 text-slate-600 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                                title={
                                  sale.paymentMethod === 'credit' && canUseCreditContract
                                    ? 'Ver Ticket + Contrato de Crédito'
                                    : 'Ver comprobante / Elegir Impresora'
                                }
                              >
                                <Printer className="w-4 h-4" />
                              </button>

                              {sale.paymentMethod === 'credit' && canUseCreditContract && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCompletedSale(sale);
                                    setReceiptModalTab('contract');
                                    setShowReceiptModal(true);
                                  }}
                                  className="p-1.5 text-amber-600 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition-colors cursor-pointer"
                                  title="Abrir Contrato de Arrendamiento con Reserva de Dominio"
                                >
                                  <FileText className="w-4 h-4" />
                                </button>
                              )}

                              {/* Direct PDF download */}
                              <button
                                type="button"
                                onClick={() => handleDownloadSalePdf('letter', sale)}
                                className="p-1.5 text-rose-600 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                                title="Descargar Factura en PDF (.pdf)"
                              >
                                <Download className="w-4 h-4" />
                              </button>

                              {/* WhatsApp direct send */}
                              <button
                                type="button"
                                onClick={() => handleSendTicketWhatsApp(sale, sale.customerPhone)}
                                className="p-1.5 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                                title="Enviar ticket por WhatsApp"
                              >
                                <WhatsAppIcon className="w-4 h-4 fill-emerald-600" />
                              </button>

                              {/* Send Product Warranty via WhatsApp */}
                              {canUseWarrantyModule && (
                                <button
                                  type="button"
                                  onClick={() => handleSendWarrantyWhatsApp(sale, sale.customerPhone)}
                                  className="p-1.5 text-teal-600 hover:text-teal-700 hover:bg-teal-50 rounded-lg transition-colors cursor-pointer"
                                  title="Mandar Garantía del Producto por WhatsApp"
                                >
                                  <ShieldCheck className="w-4 h-4" />
                                </button>
                              )}

                              {/* Edit sale button */}
                              {!isCancelled && canEditSales && onUpdateSale && (
                                <button
                                  type="button"
                                  onClick={() => setSaleToEdit(sale)}
                                  className="p-1.5 text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer"
                                  title="Editar datos o artículos de la factura"
                                >
                                  <Edit2 className="w-4 h-4" />
                                </button>
                              )}

                              {/* Cancel sale button (if not already cancelled) */}
                              {!isCancelled && (
                                <button
                                  type="button"
                                  onClick={() => handleRequestCancelSale(sale)}
                                  className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer flex items-center gap-0.5"
                                  title={
                                    canCancelSales
                                      ? 'Anular venta y devolver stock'
                                      : 'Anular venta (Requiere clave de Administrador)'
                                  }
                                >
                                  {!canCancelSales && <Lock className="w-3 h-3 text-amber-500" />}
                                  <RotateCcw className="w-4 h-4" />
                                </button>
                              )}

                              {/* Reactivate cancelled sale button */}
                              {isCancelled && canEditSales && onUpdateSale && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await onUpdateSale(sale, {
                                        ...sale,
                                        status: 'completed',
                                        lastEditedBy: userSession?.userName || 'Administrador',
                                        lastEditedAt: new Date().toLocaleString('es-HN'),
                                      });
                                      showToast(
                                        `Factura ${sale.saleNumber} reactivada correctamente.`,
                                        'success'
                                      );
                                    } catch {
                                      showToast('No se pudo reactivar la factura.', 'error');
                                    }
                                  }}
                                  className="px-2 py-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer flex items-center gap-1"
                                  title="Reactivar esta factura anulada"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Reactivar
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Sales History Pagination Controls Bar */}
              {totalHistoryPages > 1 && (
                <div className="p-3 sm:p-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600 rounded-b-xl">
                  <span>
                    Mostrando{' '}
                    <strong className="text-slate-900">
                      {(historyPage - 1) * HISTORY_PAGE_SIZE + 1}
                    </strong>{' '}
                    -{' '}
                    <strong className="text-slate-900">
                      {Math.min(historyPage * HISTORY_PAGE_SIZE, filteredSalesHistory.length)}
                    </strong>{' '}
                    de <strong className="text-slate-900">{filteredSalesHistory.length}</strong> ventas
                  </span>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={historyPage <= 1}
                      onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer shadow-2xs"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Anterior</span>
                    </button>

                    <span className="px-2 font-bold text-slate-800">
                      Página {historyPage} de {totalHistoryPages}
                    </span>

                    <button
                      type="button"
                      disabled={historyPage >= totalHistoryPages}
                      onClick={() => setHistoryPage((p) => Math.min(totalHistoryPages, p + 1))}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer shadow-2xs"
                    >
                      <span>Siguiente</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          </div>
          </div>
        </div>
      ) : (
        /* ==================== 2.5 CONSULTAR GARANTÍA POR CÓDIGO (INDIVIDUAL ARTICLE WARRANTY LOOKUP) ==================== */
        <div className="flex-1 min-h-0 h-full w-full overflow-y-auto scroll-container px-3 sm:px-6 lg:px-8 py-3 sm:py-5 pb-40 md:pb-24">
          <div className="w-full max-w-[1640px] mx-auto space-y-4 sm:space-y-5">
            {/* Header & Instant Warranty Code Search Bar */}
            <div className="bg-gradient-to-br from-teal-900 via-emerald-900 to-slate-900 text-white rounded-2xl p-4 sm:p-5 shadow-md border border-teal-700/50 space-y-3.5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-teal-500/20 border border-teal-400/30 text-teal-200 text-[11px] font-extrabold">
                    <ShieldCheck className="w-3.5 h-3.5 text-teal-300 shrink-0" />
                    <span>CONTROL DE GARANTÍAS POR ARTÍCULO INDIVIDUAL</span>
                  </div>
                  <h2 className="text-base sm:text-xl md:text-2xl font-black tracking-tight leading-tight">
                    Consultar Garantía y Factura de Origen por Código
                  </h2>
                  <p className="text-xs sm:text-sm text-teal-100/90 max-w-3xl leading-relaxed">
                    Cuando un cliente traiga un artículo dañado, ingresa o escanea aquí su{' '}
                    <strong className="text-white underline">Código de Garantía</strong> (o busca por N° de
                    Factura, Serie, SKU o Nombre del Cliente) para saber al instante de qué factura salió y
                    si su garantía sigue vigente.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveSubTab('pos')}
                    className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all"
                  >
                    <ShoppingCart className="w-4 h-4 text-teal-300" />
                    <span>Ir a Caja / POS</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveSubTab('history')}
                    className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all"
                  >
                    <History className="w-4 h-4 text-emerald-300" />
                    <span>Ver Historial</span>
                  </button>
                </div>
              </div>

              {/* Search Input Box & Filter Pills */}
              <div className="flex flex-col lg:flex-row gap-2.5">
                <div className="relative flex-1 min-w-0">
                  <Barcode className="w-5 h-5 text-teal-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={warrantyLookupQuery}
                    onChange={(e) => setWarrantyLookupQuery(e.target.value)}
                    placeholder="Escanea o escribe el CÓDIGO DE GARANTÍA (ej. GAR-...), N° de Factura, Serie, Artículo o Cliente..."
                    className="w-full pl-11 pr-10 py-2.5 sm:py-3 bg-white text-slate-900 rounded-xl text-xs sm:text-sm md:text-base font-bold placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-teal-400 shadow-inner"
                  />
                  {warrantyLookupQuery && (
                    <button
                      type="button"
                      onClick={() => setWarrantyLookupQuery('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                      title="Limpiar búsqueda"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 bg-slate-900/50 p-1 rounded-xl border border-white/15 overflow-x-auto no-scrollbar shrink-0">
                  {(
                    [
                      { id: 'all', label: '🛡️ Con Garantía' },
                      { id: 'active', label: '✅ Vigentes' },
                      { id: 'disabled', label: '⛔ Desactivadas' },
                      { id: 'expired', label: '❌ Vencidas' },
                      { id: 'all-sold', label: '📦 Todos los Artículos' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setWarrantyStatusFilter(f.id)}
                      className={`px-3 py-2 rounded-lg text-xs font-extrabold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                        warrantyStatusFilter === f.id
                          ? 'bg-teal-400 text-slate-950 shadow-2xs'
                          : 'text-teal-100 hover:bg-white/10'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Compute Flattened Individual Articles with Invoice Context */}
            {(() => {
              const nowMs = Date.now();
              const rawQuery = warrantyLookupQuery.trim().toLowerCase();

              const allArticleEntries = visibleSales.flatMap((sale) =>
                (sale.items || []).map((item, itemIdx) => {
                  const individualCodes =
                    item.warrantyCodes && item.warrantyCodes.filter(Boolean).length > 0
                      ? item.warrantyCodes.map((c) => c.trim()).filter(Boolean)
                      : item.warrantyCode
                      ? item.warrantyCode
                          .split(',')
                          .map((c) => c.trim())
                          .filter(Boolean)
                      : [];
                  const combinedCodeStr = individualCodes.join(', ') || item.warrantyCode || '';
                  const hasExplicitNoWarranty =
                    item.hasWarranty === false && !combinedCodeStr;
                  const saleHasExplicitItemChoice = (sale.items || []).some(
                    (si) =>
                      si.hasWarranty === true ||
                      si.hasWarranty === false ||
                      Boolean(si.warrantyCode && si.warrantyCode.trim()) ||
                      Boolean(si.warrantyCodes && si.warrantyCodes.some((c) => c && c.trim()))
                  );
                  const hasItemWarranty =
                    !hasExplicitNoWarranty &&
                    Boolean(
                      item.hasWarranty === true ||
                        combinedCodeStr ||
                        (!saleHasExplicitItemChoice && sale.warrantyInfo?.enabled)
                    );
                  const isWarrantyDisabled = Boolean(hasItemWarranty && item.warrantyDisabled);
                  const effectiveDurationLabel =
                    item.warrantyDuration ||
                    sale.warrantyInfo?.durationLabel ||
                    '30 Días';
                  const durationDays = parseWarrantyDurationDays(effectiveDurationLabel);
                  const saleStartMs = Number(sale.timestamp) || Date.now();
                  const expiryMs = saleStartMs + durationDays * 24 * 60 * 60 * 1000;
                  const diffDays = Math.ceil((expiryMs - nowMs) / (24 * 60 * 60 * 1000));
                  const isExpired = diffDays < 0;
                  const expiryDateFormatted = new Date(expiryMs).toLocaleDateString('es-HN', {
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                  });

                  const exactCodeMatch =
                    rawQuery.length > 0 &&
                    (combinedCodeStr.toLowerCase() === rawQuery ||
                      individualCodes.some((c) => c.toLowerCase() === rawQuery) ||
                      combinedCodeStr.toLowerCase().includes(rawQuery));

                  return {
                    key: `${sale.id}__${itemIdx}`,
                    sale,
                    item,
                    itemIdx,
                    individualCodes,
                    combinedCodeStr,
                    hasItemWarranty,
                    isWarrantyDisabled,
                    effectiveDurationLabel,
                    durationDays,
                    expiryMs,
                    diffDays,
                    isExpired,
                    expiryDateFormatted,
                    exactCodeMatch,
                  };
                })
              );

              const totalWithWarranty = allArticleEntries.filter((e) => e.hasItemWarranty).length;
              const totalActiveWarranty = allArticleEntries.filter(
                (e) =>
                  e.hasItemWarranty &&
                  !e.isWarrantyDisabled &&
                  !e.isExpired &&
                  e.sale.status !== 'cancelled'
              ).length;
              const totalDisabledWarranty = allArticleEntries.filter(
                (e) => e.hasItemWarranty && e.isWarrantyDisabled
              ).length;
              const totalExpiredWarranty = allArticleEntries.filter(
                (e) => e.hasItemWarranty && !e.isWarrantyDisabled && e.isExpired
              ).length;

              // If there are no items with warranty yet and filter is 'all', show all sold articles so the user can assign codes to any existing invoice item
              const showAllSoldWhenEmpty =
                warrantyStatusFilter === 'all-sold' ||
                (warrantyStatusFilter === 'all' && totalWithWarranty === 0);

              const filteredEntries = allArticleEntries
                .filter((entry) => {
                  if (!rawQuery && !showAllSoldWhenEmpty && !entry.hasItemWarranty) return false;

                  if (warrantyStatusFilter === 'active') {
                    if (
                      !entry.hasItemWarranty ||
                      entry.isWarrantyDisabled ||
                      entry.isExpired ||
                      entry.sale.status === 'cancelled'
                    )
                      return false;
                  } else if (warrantyStatusFilter === 'disabled') {
                    if (!entry.hasItemWarranty || !entry.isWarrantyDisabled) return false;
                  } else if (warrantyStatusFilter === 'expired') {
                    if (!entry.hasItemWarranty || entry.isWarrantyDisabled || !entry.isExpired)
                      return false;
                  }

                  if (!rawQuery) return true;

                  const s = entry.sale;
                  const it = entry.item;
                  const matchesWarrantyCode =
                    entry.combinedCodeStr.toLowerCase().includes(rawQuery) ||
                    entry.individualCodes.some((c) => c.toLowerCase().includes(rawQuery));
                  const matchesSerialNotes =
                    (it.warrantyNotes || '').toLowerCase().includes(rawQuery) ||
                    (s.warrantyInfo?.serialOrModelNotes || '').toLowerCase().includes(rawQuery);
                  const matchesSaleNumber = (s.saleNumber || '').toLowerCase().includes(rawQuery);
                  const matchesProduct =
                    (it.name || '').toLowerCase().includes(rawQuery) ||
                    (it.code || '').toLowerCase().includes(rawQuery);
                  const matchesCustomer =
                    (s.customerName || '').toLowerCase().includes(rawQuery) ||
                    (s.customerRtn || '').toLowerCase().includes(rawQuery) ||
                    (s.customerPhone || '').toLowerCase().includes(rawQuery);

                  return (
                    matchesWarrantyCode ||
                    matchesSerialNotes ||
                    matchesSaleNumber ||
                    matchesProduct ||
                    matchesCustomer
                  );
                })
                .sort((a, b) => {
                  if (a.exactCodeMatch !== b.exactCodeMatch) return a.exactCodeMatch ? -1 : 1;
                  if (a.hasItemWarranty !== b.hasItemWarranty) return a.hasItemWarranty ? -1 : 1;
                  return (Number(b.sale.timestamp) || 0) - (Number(a.sale.timestamp) || 0);
                });

              return (
                <>
                  {/* Summary KPI Cards — Clickable to filter */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3">
                    <button
                      type="button"
                      onClick={() => setWarrantyStatusFilter('all')}
                      className={`text-left bg-white border rounded-xl p-3 sm:p-3.5 shadow-2xs flex items-center justify-between cursor-pointer transition-all ${
                        warrantyStatusFilter === 'all'
                          ? 'border-teal-500 ring-2 ring-teal-500/20'
                          : 'border-slate-200 hover:border-teal-300'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="text-[10px] sm:text-[11px] font-bold uppercase text-slate-500 block truncate">
                          Con Garantía
                        </span>
                        <span className="text-lg sm:text-2xl font-black text-slate-900 tabular-nums">
                          {totalWithWarranty}
                        </span>
                      </div>
                      <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center shrink-0">
                        <ShieldCheck className="w-5 h-5" />
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setWarrantyStatusFilter('active')}
                      className={`text-left bg-white border rounded-xl p-3 sm:p-3.5 shadow-2xs flex items-center justify-between cursor-pointer transition-all ${
                        warrantyStatusFilter === 'active'
                          ? 'border-emerald-500 ring-2 ring-emerald-500/20'
                          : 'border-emerald-200 hover:border-emerald-400'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="text-[10px] sm:text-[11px] font-bold uppercase text-emerald-700 block truncate">
                          Vigentes Hoy
                        </span>
                        <span className="text-lg sm:text-2xl font-black text-emerald-700 tabular-nums">
                          {totalActiveWarranty}
                        </span>
                      </div>
                      <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-5 h-5" />
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setWarrantyStatusFilter('disabled')}
                      className={`text-left bg-white border rounded-xl p-3 sm:p-3.5 shadow-2xs flex items-center justify-between cursor-pointer transition-all ${
                        warrantyStatusFilter === 'disabled'
                          ? 'border-amber-500 ring-2 ring-amber-500/20'
                          : 'border-amber-200 hover:border-amber-400'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="text-[10px] sm:text-[11px] font-bold uppercase text-amber-700 block truncate">
                          Desactivadas
                        </span>
                        <span className="text-lg sm:text-2xl font-black text-amber-700 tabular-nums">
                          {totalDisabledWarranty}
                        </span>
                      </div>
                      <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                        <Ban className="w-5 h-5" />
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setWarrantyStatusFilter('expired')}
                      className={`text-left bg-white border rounded-xl p-3 sm:p-3.5 shadow-2xs flex items-center justify-between cursor-pointer transition-all ${
                        warrantyStatusFilter === 'expired'
                          ? 'border-rose-500 ring-2 ring-rose-500/20'
                          : 'border-rose-200 hover:border-rose-400'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="text-[10px] sm:text-[11px] font-bold uppercase text-rose-700 block truncate">
                          Vencidas
                        </span>
                        <span className="text-lg sm:text-2xl font-black text-rose-600 tabular-nums">
                          {totalExpiredWarranty}
                        </span>
                      </div>
                      <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                        <AlertTriangle className="w-5 h-5" />
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setWarrantyStatusFilter('all-sold')}
                      className={`col-span-2 sm:col-span-1 text-left bg-white border rounded-xl p-3 sm:p-3.5 shadow-2xs flex items-center justify-between cursor-pointer transition-all ${
                        warrantyStatusFilter === 'all-sold'
                          ? 'border-indigo-500 ring-2 ring-indigo-500/20'
                          : 'border-slate-200 hover:border-indigo-300'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="text-[10px] sm:text-[11px] font-bold uppercase text-indigo-700 block truncate">
                          Total Artículos Facturados
                        </span>
                        <span className="text-lg sm:text-2xl font-black text-indigo-700 tabular-nums">
                          {allArticleEntries.length}
                        </span>
                      </div>
                      <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                        <Package className="w-5 h-5" />
                      </div>
                    </button>
                  </div>

                  {/* Results List */}
                  {filteredEntries.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 text-center space-y-3">
                      <ShieldCheck className="w-12 h-12 text-slate-300 mx-auto" />
                      <h3 className="text-base font-black text-slate-800">
                        {rawQuery
                          ? `No se encontró ningún artículo o factura con "${warrantyLookupQuery}"`
                          : 'No hay artículos en este filtro'}
                      </h3>
                      <p className="text-xs text-slate-500 max-w-md mx-auto">
                        {rawQuery
                          ? 'Verifica el código de garantía, número de factura, código de producto o nombre del cliente.'
                          : 'Puedes ver todos los artículos vendidos y asignarles un código de garantía haciendo clic en el botón de abajo.'}
                      </p>
                      {allArticleEntries.length > 0 && warrantyStatusFilter !== 'all-sold' && (
                        <button
                          type="button"
                          onClick={() => {
                            setWarrantyLookupQuery('');
                            setWarrantyStatusFilter('all-sold');
                          }}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-extrabold cursor-pointer shadow-xs"
                        >
                          <Package className="w-4 h-4" />
                          <span>Ver Todos los Artículos Facturados ({allArticleEntries.length})</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {filteredEntries.slice(0, 60).map((entry) => {
                        const {
                          key,
                          sale,
                          item,
                          itemIdx,
                          combinedCodeStr,
                          hasItemWarranty,
                          isWarrantyDisabled,
                          effectiveDurationLabel,
                          diffDays,
                          isExpired,
                          expiryDateFormatted,
                          exactCodeMatch,
                        } = entry;
                        const isEditingThis = editingWarrantyItemKey === key;
                        const isCancelled = sale.status === 'cancelled';

                        return (
                          <div
                            key={key}
                            className={`bg-white rounded-2xl border transition-all shadow-xs overflow-hidden ${
                              exactCodeMatch
                                ? 'border-2 border-teal-500 ring-2 ring-teal-500/20'
                                : isCancelled
                                ? 'border-rose-200 opacity-75'
                                : isWarrantyDisabled
                                ? 'border-amber-300 bg-amber-50/20'
                                : hasItemWarranty && !isExpired
                                ? 'border-emerald-300'
                                : 'border-slate-200'
                            }`}
                          >
                            {/* Top Status Banner */}
                            <div
                              className={`px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b ${
                                isCancelled
                                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                                  : !hasItemWarranty
                                  ? 'bg-slate-100 border-slate-200 text-slate-700'
                                  : isWarrantyDisabled
                                  ? 'bg-amber-50 border-amber-200 text-amber-950'
                                  : isExpired
                                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                                  : 'bg-emerald-50/90 border-emerald-200 text-emerald-950'
                              }`}
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                {isCancelled ? (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-600 text-white text-xs font-black">
                                    🚫 FACTURA ANULADA
                                  </span>
                                ) : !hasItemWarranty ? (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-600 text-white text-xs font-black">
                                    ⚪ SIN GARANTÍA ASIGNADA
                                  </span>
                                ) : isWarrantyDisabled ? (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-600 text-white text-xs font-black">
                                    ⛔ GARANTÍA DESACTIVADA
                                    {item.warrantyDisabledReason
                                      ? ` • ${item.warrantyDisabledReason}`
                                      : ''}
                                  </span>
                                ) : isExpired ? (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-600 text-white text-xs font-black">
                                    ❌ GARANTÍA VENCIDA (Venció hace {Math.abs(diffDays)} días • {expiryDateFormatted})
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-xs font-black">
                                    ✅ GARANTÍA VIGENTE (Quedan {diffDays} días • Vence el {expiryDateFormatted})
                                  </span>
                                )}

                                {combinedCodeStr ? (
                                  <div
                                    className={`inline-flex items-center gap-1.5 bg-white border-2 px-2.5 py-0.5 rounded-lg font-mono text-xs sm:text-sm font-black shadow-2xs ${
                                      isWarrantyDisabled
                                        ? 'border-amber-400 text-amber-900 line-through decoration-amber-600/70'
                                        : 'border-teal-600 text-teal-950'
                                    }`}
                                  >
                                    <span>🛡️ CÓDIGO: {combinedCodeStr}</span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        navigator.clipboard?.writeText(combinedCodeStr);
                                        showToast(`Código "${combinedCodeStr}" copiado`, 'info');
                                      }}
                                      className="text-teal-600 hover:text-teal-800 p-0.5 cursor-pointer"
                                      title="Copiar Código de Garantía"
                                    >
                                      <Copy className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                ) : (
                                  <span className="text-xs font-bold text-slate-600">
                                    (Sin código individual — haz clic en &quot;Editar Código / Reclamo&quot; para asignarlo)
                                  </span>
                                )}
                              </div>

                              <div className="text-xs font-black text-slate-800 flex items-center gap-2">
                                <span className="bg-white/90 px-2.5 py-1 rounded-lg border border-slate-200 font-mono">
                                  🧾 Factura Origen: <strong className="text-emerald-800">{sale.saleNumber}</strong>
                                </span>
                              </div>
                            </div>

                            {/* Main Body: Left = Individual Article Info, Right = Invoice Origin Info */}
                            <div className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                              {/* Article & Warranty Details (7 cols) */}
                              <div className="lg:col-span-7 space-y-2.5">
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-teal-700 block">
                                      ARTÍCULO INDIVIDUAL FACTURADO
                                    </span>
                                    <h3 className="text-base sm:text-lg font-black text-slate-900 leading-snug">
                                      {item.quantity}x {item.name}
                                      {item.size ? ` (Talla: ${item.size})` : ''}
                                    </h3>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <span className="text-[10px] text-slate-500 font-bold block">
                                      VALOR ARTÍCULO
                                    </span>
                                    <span className="text-sm sm:text-base font-black text-emerald-700 tabular-nums">
                                      L. {item.subtotal.toFixed(2)}
                                    </span>
                                    {item.quantity > 1 && (
                                      <span className="text-[10px] text-slate-500 block">
                                        (L. {item.price.toFixed(2)} c/u)
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs bg-slate-50 p-2.5 rounded-xl border border-slate-200/80">
                                  <div>
                                    <span className="text-[10px] font-bold text-slate-500 block">
                                      CÓDIGO ARTÍCULO / SKU
                                    </span>
                                    <span className="font-mono font-black text-slate-900">
                                      {item.code || 'N/A'}
                                    </span>
                                  </div>
                                  <div>
                                    <span className="text-[10px] font-bold text-slate-500 block">
                                      PLAZO DE GARANTÍA
                                    </span>
                                    <span className="font-black text-teal-800">
                                      {hasItemWarranty ? effectiveDurationLabel : 'No asignado'}
                                    </span>
                                  </div>
                                  <div>
                                    <span className="text-[10px] font-bold text-slate-500 block">
                                      FECHA LÍMITE COBERTURA
                                    </span>
                                    <span className="font-bold text-slate-900">
                                      {hasItemWarranty ? expiryDateFormatted : '—'}
                                    </span>
                                  </div>
                                </div>

                                {(item.warrantyNotes || sale.warrantyInfo?.serialOrModelNotes) && (
                                  <div className="p-2.5 rounded-xl bg-amber-50/80 border border-amber-200 text-xs text-amber-950">
                                    <strong className="font-black uppercase text-[10px] text-amber-800 block">
                                      🔢 Serie / Modelo / Notas de Garantía o Reclamo:
                                    </strong>
                                    <span className="font-medium">
                                      {[item.warrantyNotes, sale.warrantyInfo?.serialOrModelNotes]
                                        .filter(Boolean)
                                        .join(' • ')}
                                    </span>
                                  </div>
                                )}
                              </div>

                              {/* Invoice Origin Card (5 cols) */}
                              <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2 text-xs">
                                <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                                  <span className="text-[10.5px] font-black uppercase text-slate-700 flex items-center gap-1">
                                    <Receipt className="w-3.5 h-3.5 text-emerald-600" />
                                    <span>DATOS DE LA FACTURA DE ORIGEN</span>
                                  </span>
                                  <span className="font-mono font-black text-emerald-800">
                                    {sale.saleNumber}
                                  </span>
                                </div>

                                <div className="grid grid-cols-2 gap-y-1.5 gap-x-2 text-[11.5px]">
                                  <div>
                                    <span className="text-slate-500 block text-[10px]">Fecha y Hora Compra:</span>
                                    <strong className="text-slate-900">{sale.date}</strong>
                                  </div>
                                  <div>
                                    <span className="text-slate-500 block text-[10px]">Cliente Facturado:</span>
                                    <strong className="text-slate-900">{sale.customerName || 'Consumidor Final'}</strong>
                                  </div>
                                  {sale.customerRtn && (
                                    <div>
                                      <span className="text-slate-500 block text-[10px]">RTN / Identidad:</span>
                                      <strong className="text-slate-800 font-mono">{sale.customerRtn}</strong>
                                    </div>
                                  )}
                                  {sale.customerPhone && (
                                    <div>
                                      <span className="text-slate-500 block text-[10px]">Teléfono / WhatsApp:</span>
                                      <strong className="text-emerald-700">{sale.customerPhone}</strong>
                                    </div>
                                  )}
                                  <div>
                                    <span className="text-slate-500 block text-[10px]">Bodega / Sucursal:</span>
                                    <strong className="text-slate-800">{sale.warehouseName || 'Tienda Principal'}</strong>
                                  </div>
                                  <div>
                                    <span className="text-slate-500 block text-[10px]">Vendedor / Cajero:</span>
                                    <strong className="text-slate-800">{getFormattedSaleIssuer(sale)}</strong>
                                  </div>
                                  <div>
                                    <span className="text-slate-500 block text-[10px]">Método de Pago:</span>
                                    <strong className="text-slate-800 capitalize">
                                      {sale.paymentMethod === 'cash'
                                        ? 'Contado (Efectivo)'
                                        : sale.paymentMethod === 'credit'
                                        ? 'Crédito / Fiado'
                                        : sale.paymentMethod === 'card'
                                        ? 'Tarjeta'
                                        : 'Transferencia'}
                                    </strong>
                                  </div>
                                  <div>
                                    <span className="text-slate-500 block text-[10px]">Total de la Factura:</span>
                                    <strong className="text-emerald-800 font-black">L. {sale.total.toFixed(2)}</strong>
                                  </div>
                                </div>
                              </div>
                            </div>

                            {/* Inline Editor for Warranty Code / Duration / Claim Notes */}
                            {isEditingThis && (
                              <div className="px-4 py-3 bg-teal-50/90 border-t border-teal-200 space-y-2.5">
                                <div className="flex items-center justify-between">
                                  <span className="text-xs font-black text-teal-950 uppercase">
                                    ✏️ Asignar / Editar Código de Garantía o Registrar Reclamo ({item.name})
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setEditingWarrantyItemKey(null)}
                                    className="text-xs text-slate-500 hover:text-slate-800 font-bold cursor-pointer"
                                  >
                                    Cancelar
                                  </button>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                                  <div className="sm:col-span-5">
                                    <label className="text-[10px] font-bold text-teal-900 uppercase block mb-1">
                                      Código de Garantía Individual
                                    </label>
                                    <div className="flex items-center gap-1.5">
                                      <input
                                        type="text"
                                        value={draftItemWarrantyCode}
                                        onChange={(e) => setDraftItemWarrantyCode(e.target.value)}
                                        placeholder="Ej. GAR-LAV-1115-4821"
                                        className="flex-1 px-2.5 py-1.5 bg-white border border-teal-300 rounded-lg text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-teal-500"
                                      />
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setDraftItemWarrantyCode(generateUniqueWarrantyCode(item.code))
                                        }
                                        className="px-2.5 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-[11px] font-extrabold cursor-pointer shrink-0"
                                      >
                                        ⚡ Generar
                                      </button>
                                    </div>
                                  </div>

                                  <div className="sm:col-span-3">
                                    <label className="text-[10px] font-bold text-teal-900 uppercase block mb-1">
                                      Plazo de Garantía
                                    </label>
                                    <select
                                      value={draftItemWarrantyDuration}
                                      onChange={(e) => setDraftItemWarrantyDuration(e.target.value)}
                                      className="w-full px-2.5 py-1.5 bg-white border border-teal-300 rounded-lg text-xs font-black text-teal-900 focus:outline-none focus:ring-1 focus:ring-teal-500"
                                    >
                                      <option value="15 Días">15 Días</option>
                                      <option value="30 Días">30 Días</option>
                                      <option value="2 Meses">2 Meses</option>
                                      <option value="3 Meses">3 Meses</option>
                                      <option value="6 Meses">6 Meses</option>
                                      <option value="1 Año">1 Año</option>
                                      <option value="2 Años">2 Años</option>
                                    </select>
                                  </div>

                                  <div className="sm:col-span-4">
                                    <label className="text-[10px] font-bold text-teal-900 uppercase block mb-1">
                                      Serie / Modelo / Historial de Reclamo
                                    </label>
                                    <input
                                      type="text"
                                      value={draftItemWarrantyNotes}
                                      onChange={(e) => setDraftItemWarrantyNotes(e.target.value)}
                                      placeholder="Ej. Serie #99812 - Recibido para revisión..."
                                      className="w-full px-2.5 py-1.5 bg-white border border-teal-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-teal-500"
                                    />
                                  </div>
                                </div>

                                <div className="flex justify-end gap-2 pt-1">
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const cleanCode = draftItemWarrantyCode.trim();
                                      const codesArr = cleanCode
                                        ? cleanCode.split(',').map((c) => c.trim()).filter(Boolean)
                                        : [];
                                      const updatedItems = sale.items.map((it, idx) => {
                                        if (idx !== itemIdx) return it;
                                        const {
                                          warrantyDisabled: _wd,
                                          warrantyDisabledAt: _wda,
                                          warrantyDisabledBy: _wdb,
                                          warrantyDisabledReason: _wdr,
                                          ...rest
                                        } = it;
                                        return {
                                          ...rest,
                                          hasWarranty: true,
                                          warrantyCode: cleanCode,
                                          warrantyCodes: codesArr,
                                          warrantyDuration: draftItemWarrantyDuration,
                                          warrantyNotes: draftItemWarrantyNotes.trim(),
                                        };
                                      });
                                      const updatedSale: SaleRecord = {
                                        ...sale,
                                        items: updatedItems,
                                        warrantyInfo: {
                                          enabled: true,
                                          durationLabel:
                                            sale.warrantyInfo?.durationLabel || draftItemWarrantyDuration,
                                          serialOrModelNotes:
                                            sale.warrantyInfo?.serialOrModelNotes ||
                                            (cleanCode ? `${item.name}: ${cleanCode}` : undefined),
                                          coverageTerms:
                                            sale.warrantyInfo?.coverageTerms ||
                                            getDefaultWarrantyTermsForStore(),
                                        },
                                      };
                                      if (onUpdateSale) {
                                        await onUpdateSale(sale, updatedSale);
                                      }
                                      setEditingWarrantyItemKey(null);
                                      showToast(
                                        `Garantía actualizada para "${item.name}" en factura ${sale.saleNumber}`,
                                        'success'
                                      );
                                    }}
                                    className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-xs"
                                  >
                                    <Check className="w-4 h-4" />
                                    <span>Guardar Garantía en Factura</span>
                                  </button>
                                </div>
                              </div>
                            )}

                            {/* Action Buttons Footer */}
                            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCompletedSale(sale);
                                    setReceiptModalTab('ticket');
                                    setShowReceiptModal(true);
                                  }}
                                  className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs"
                                >
                                  <Receipt className="w-3.5 h-3.5 text-emerald-400" />
                                  <span>Ver Factura Original ({sale.saleNumber})</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingWarrantyItemKey(isEditingThis ? null : key);
                                    setDraftItemWarrantyCode(
                                      combinedCodeStr || generateUniqueWarrantyCode(item.code)
                                    );
                                    setDraftItemWarrantyDuration(effectiveDurationLabel);
                                    setDraftItemWarrantyNotes(item.warrantyNotes || '');
                                  }}
                                  className="px-3 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-900 border border-teal-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Edit2 className="w-3.5 h-3.5 text-teal-700" />
                                  <span>Editar Código / Registrar Reclamo</span>
                                </button>

                                {hasItemWarranty && (
                                  <>
                                    {isWarrantyDisabled ? (
                                      <button
                                        type="button"
                                        disabled={isUpdatingWarrantyStatus}
                                        onClick={() =>
                                          handleToggleItemWarrantyDisabled(sale, itemIdx, false)
                                        }
                                        className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                        title="Reactivar la garantía de este artículo"
                                      >
                                        <RotateCcw className="w-3.5 h-3.5 text-emerald-600" />
                                        <span>Reactivar Garantía</span>
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={isUpdatingWarrantyStatus}
                                        onClick={() => {
                                          setWarrantyDeactivateReason('');
                                          setWarrantyToDeactivate({
                                            sale,
                                            itemIdx,
                                            itemName: item.name,
                                            warrantyCode: combinedCodeStr || 'Sin código',
                                          });
                                        }}
                                        className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                        title="Desactivar temporal o definitivamente esta garantía conservando su historial"
                                      >
                                        <Ban className="w-3.5 h-3.5 text-amber-700" />
                                        <span>Desactivar Garantía</span>
                                      </button>
                                    )}

                                    <button
                                      type="button"
                                      disabled={isUpdatingWarrantyStatus}
                                      onClick={() =>
                                        setWarrantyToDelete({
                                          sale,
                                          itemIdx,
                                          itemName: item.name,
                                          warrantyCode: combinedCodeStr || 'Sin código',
                                        })
                                      }
                                      className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                      title="Eliminar la garantía de este artículo (la factura se conserva intacta)"
                                    >
                                      <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                                      <span>Eliminar Garantía</span>
                                    </button>
                                  </>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isWarrantyDisabled) {
                                      showToast(
                                        'Esta garantía está desactivada. Reactívala si deseas enviarla por WhatsApp.',
                                        'warning'
                                      );
                                      return;
                                    }
                                    handleSendWarrantyWhatsApp(sale);
                                  }}
                                  className={`px-2.5 py-1.5 rounded-xl text-white text-xs font-bold flex items-center gap-1 cursor-pointer ${
                                    isWarrantyDisabled
                                      ? 'bg-slate-400 hover:bg-slate-500'
                                      : 'bg-emerald-600 hover:bg-emerald-700'
                                  }`}
                                >
                                  <WhatsAppIcon className="w-3.5 h-3.5 fill-white" />
                                  <span>WhatsApp Garantía</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isWarrantyDisabled) {
                                      showToast(
                                        'Esta garantía está desactivada. Reactívala si deseas imprimir su certificado.',
                                        'warning'
                                      );
                                      return;
                                    }
                                    handlePrintWarrantyCertificate(receiptPrinterFormat, sale);
                                  }}
                                  className={`px-2.5 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1 cursor-pointer ${
                                    isWarrantyDisabled
                                      ? 'bg-slate-100 text-slate-400 border-slate-200'
                                      : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-300'
                                  }`}
                                >
                                  <Printer className="w-3.5 h-3.5 text-teal-600" />
                                  <span>Imprimir Garantía</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}
      </div>

      {/* ==================== TICKET / RECEIPT + CREDIT CONTRACT MODAL ==================== */}
      {showReceiptModal && completedSale && (
        <div className="fixed inset-0 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 z-[120] animate-in fade-in duration-150">
          <div
            className={`bg-white rounded-2xl shadow-2xl w-full overflow-hidden flex flex-col max-h-[94dvh] sm:max-h-[92vh] transition-all ${
              completedSale.paymentMethod === 'credit' &&
              canUseCreditContract &&
              receiptModalTab !== 'ticket'
                ? 'max-w-5xl'
                : 'max-w-md'
            }`}
          >
            {/* Modal Header */}
            <div className="px-3.5 py-2.5 sm:px-4 sm:py-3 border-b border-slate-100 flex flex-wrap items-center justify-between bg-slate-50 shrink-0 gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold shrink-0">
                  ✓
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-slate-900 text-xs sm:text-sm truncate">
                    {completedSale.paymentMethod === 'credit' && canUseCreditContract
                      ? 'Ticket de Venta + Contrato de Crédito con Reserva de Dominio'
                      : 'Comprobante de Venta'}
                  </h3>
                  <span className="text-[11px] text-slate-500 font-mono block truncate">
                    {completedSale.saleNumber} • {completedSale.customerName || 'Consumidor Final'}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowInvoiceTemplateModal(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-bold transition-colors cursor-pointer"
                  title="Editar y personalizar la plantilla de la factura"
                >
                  <Edit2 className="w-3 h-3 text-emerald-600" />
                  <span>Editar Plantilla</span>
                </button>
                <button
                  onClick={() => setShowReceiptModal(false)}
                  className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Credit Sale Switcher Bar: Ticket + Contrato | Solo Ticket | Solo Contrato */}
            {completedSale.paymentMethod === 'credit' && canUseCreditContract && (
              <div className="px-3.5 py-2 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-amber-200">
                  {(
                    [
                      { id: 'both', label: '🧾 Ticket + 📜 Contrato (Ambos)' },
                      { id: 'ticket', label: '🧾 Solo Ticket' },
                      { id: 'contract', label: '📜 Solo Contrato de Crédito' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setReceiptModalTab(tab.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer ${
                        receiptModalTab === tab.id
                          ? 'bg-amber-600 text-white shadow-xs'
                          : 'text-amber-900 hover:bg-amber-100/60'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const html = buildSaleAndCreditContractCombinedHtml(
                        completedSale,
                        {
                          ...storeSettings,
                          invoiceTemplate: effectiveInvoiceTemplate,
                          receiptFooterText: draftReceiptFooterText,
                        },
                        receiptPrinterFormat,
                        getFormattedSaleIssuer(completedSale),
                        completedSale.creditContract,
                        posFinanceData?.creditAccountControls?.[completedSale.id],
                        inventory
                      );
                      printHtmlDocument(
                        html,
                        `Ticket y Contrato - ${completedSale.saleNumber}`,
                        receiptPrinterFormat,
                        storeSettings
                      );
                    }}
                    className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-white font-black text-[11px] flex items-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 shrink-0" />
                    <span>Imprimir Ticket + Contrato Juntos</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      downloadCreditContractPdf(
                        completedSale,
                        storeSettings,
                        completedSale.creditContract,
                        posFinanceData?.creditAccountControls?.[completedSale.id],
                        inventory
                      )
                    }
                    className="px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] flex items-center gap-1 shadow-xs cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    <span>PDF Contrato</span>
                  </button>
                </div>
              </div>
            )}

            {/* Printable Receipt & Credit Contract Body */}
            <div className="flex-1 min-h-0 overflow-y-auto scroll-container p-2.5 sm:p-5">
              <div
                className={
                  completedSale.paymentMethod === 'credit' &&
                  canUseCreditContract &&
                  receiptModalTab === 'both'
                    ? 'grid grid-cols-1 lg:grid-cols-12 gap-5 items-start'
                    : 'space-y-3'
                }
              >
                {/* LEFT / TICKET COLUMN */}
                {(completedSale.paymentMethod !== 'credit' ||
                  !canUseCreditContract ||
                  receiptModalTab !== 'contract') && (
                  <div
                    className={
                      completedSale.paymentMethod === 'credit' &&
                      canUseCreditContract &&
                      receiptModalTab === 'both'
                        ? 'lg:col-span-5 space-y-3'
                        : 'space-y-3'
                    }
                  >
                    <div
                      ref={receiptPrintRef}
                      className="p-3 sm:p-4 bg-white border border-dashed border-slate-300 rounded-xl font-mono text-xs text-slate-800 space-y-3 shadow-inner"
                    >
                {/* Store Branding Header */}
                <div className="text-center space-y-1 pb-2 border-b border-dashed border-slate-300">
                  {effectiveInvoiceTemplate.showLogo && (storeSettings.logoUrl || '/store-logo.jpg') && (
                    <div className="flex justify-center mb-1.5">
                      <img
                        src={storeSettings.logoUrl || '/store-logo.jpg'}
                        alt={storeSettings.storeName || 'Tienda Gosén'}
                        className="w-12 h-12 rounded-xl object-contain border border-slate-200 bg-white p-0.5 shadow-2xs"
                      />
                    </div>
                  )}
                  <h2 className="font-bold text-sm sm:text-base uppercase text-slate-900 break-words">
                    {storeSettings.storeName || 'Tienda Gosén'}
                  </h2>
                  {effectiveInvoiceTemplate.showTagline && storeSettings.tagline && (
                    <p className="text-[11px] text-slate-500 break-words">{storeSettings.tagline}</p>
                  )}
                  {effectiveInvoiceTemplate.showStoreRtn && storeSettings.storeRtn && (
                    <p className="text-[10px] font-bold text-slate-700">RTN: {storeSettings.storeRtn}</p>
                  )}
                  {storeSettings.address && (
                    <p className="text-[10px] text-slate-500 break-words">{storeSettings.address}</p>
                  )}
                  {storeSettings.phone && (
                    <p className="text-[10px] text-slate-500">Tel: {storeSettings.phone}</p>
                  )}
                  {effectiveInvoiceTemplate.headerCustomNote && (
                    <p className="text-[10px] font-bold text-emerald-800 break-words">
                      {effectiveInvoiceTemplate.headerCustomNote}
                    </p>
                  )}
                  {effectiveInvoiceTemplate.caiNumber && (
                    <p className="text-[9.5px] text-slate-600 break-all">
                      CAI: <span className="font-bold">{effectiveInvoiceTemplate.caiNumber}</span>
                    </p>
                  )}
                  {effectiveInvoiceTemplate.caiRange && (
                    <p className="text-[9px] text-slate-500 break-words">
                      Rango: {effectiveInvoiceTemplate.caiRange}
                    </p>
                  )}
                  {effectiveInvoiceTemplate.caiExpiryDate && (
                    <p className="text-[9px] text-slate-500">
                      Fecha Límite Emisión: {effectiveInvoiceTemplate.caiExpiryDate}
                    </p>
                  )}
                </div>

                {/* Ticket Meta */}
                <div className="text-[11px] space-y-1 pb-2 border-b border-dashed border-slate-300">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 shrink-0">Documento:</span>
                    <span className="font-bold text-right">
                      {completedSale.paymentMethod === 'credit'
                        ? effectiveInvoiceTemplate.creditDocumentTitle
                        : effectiveInvoiceTemplate.thermalDocumentTitle}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 shrink-0">N° Venta:</span>
                    <span className="font-bold text-right break-all">{completedSale.saleNumber}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 shrink-0">Fecha:</span>
                    <span className="text-right">{completedSale.date}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 shrink-0">Cliente:</span>
                    <span className="font-semibold text-right break-words">{completedSale.customerName || 'Consumidor Final'}</span>
                  </div>
                  {effectiveInvoiceTemplate.showCustomerRtn && completedSale.customerRtn && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 shrink-0">RTN/DNI:</span>
                      <span className="text-right break-all">{completedSale.customerRtn}</span>
                    </div>
                  )}
                  {effectiveInvoiceTemplate.showCustomerPhone && completedSale.customerPhone && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 shrink-0">Tel / WhatsApp:</span>
                      <span className="font-semibold text-emerald-800 text-right">{completedSale.customerPhone}</span>
                    </div>
                  )}
                  {effectiveInvoiceTemplate.showSellerName && (
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span className="text-slate-500 shrink-0">
                        {effectiveInvoiceTemplate.issuerLabel || 'Atendido por'}:
                      </span>
                      <input
                        type="text"
                        value={resolveInvoiceIssuerName(
                          completedSale.cashier,
                          effectiveInvoiceTemplate.defaultIssuerName,
                          'Administrador'
                        )}
                        onChange={(e) => {
                          const nextCashier = e.target.value;
                          const updated: SaleRecord = {
                            ...completedSale,
                            cashier: nextCashier,
                          };
                          setCompletedSale(updated);
                          queueReceiptSaleUpdate(completedSale, updated);
                        }}
                        onBlur={() => {
                          flushReceiptSaleUpdate();
                        }}
                        title="Haz clic para editar el nombre de quien genera esta factura"
                        className="font-bold text-right text-slate-900 bg-emerald-50/70 hover:bg-emerald-50 focus:bg-white border border-dashed border-emerald-300 focus:border-emerald-500 rounded px-1.5 py-0.5 text-[11px] focus:outline-none max-w-[190px]"
                      />
                    </div>
                  )}
                  {completedSale.status === 'cancelled' && (
                    <div className="text-center py-1 text-rose-600 font-bold border border-rose-300 rounded bg-rose-50 my-1">
                      *** VENTA ANULADA ***
                    </div>
                  )}
                </div>

                {/* Items Breakdown Table */}
                <div className="space-y-2 pb-2 border-b border-dashed border-slate-300">
                  <div className="flex justify-between text-[10px] font-bold uppercase text-slate-500 border-b pb-1 border-slate-200">
                    <span>Cant / Producto</span>
                    <span>Subtotal</span>
                  </div>
                  {completedSale.items.map((it, idx) => {
                    const unitDisc = Number(it.unitDiscount) || 0;
                    const origPrice =
                      it.originalPrice !== undefined
                        ? Number(it.originalPrice)
                        : it.price + unitDisc;
                    const itemWCode =
                      it.warrantyCodes && it.warrantyCodes.filter(Boolean).length > 0
                        ? it.warrantyCodes.filter(Boolean).join(', ')
                        : it.warrantyCode || '';
                    return (
                      <div key={idx} className="flex items-start justify-between gap-2 text-[11px]">
                        <div className="flex-1 min-w-0 break-words leading-snug">
                          <span className="font-bold text-slate-900">{it.quantity}x</span>{' '}
                          <span className="font-medium text-slate-800">{it.name}</span>
                          {it.size ? ` (Talla: ${it.size})` : ''}
                          <div className="text-[10px] text-slate-500">
                            {effectiveInvoiceTemplate.showItemCode ? `Código: ${it.code} • ` : ''}@ L. {it.price.toFixed(2)} c/u
                            {effectiveInvoiceTemplate.showItemDiscount && unitDisc > 0 && (
                              <span className="text-rose-600 font-semibold block">
                                (Antes L. {origPrice.toFixed(2)} | Desc: -L. {unitDisc.toFixed(2)} c/u)
                              </span>
                            )}
                          </div>
                          {it.warrantyDisabled ? (
                            <div className="mt-0.5 inline-flex flex-wrap items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-300 text-[9.5px] font-bold text-amber-900">
                              <span>⛔ Garantía Desactivada</span>
                              {itemWCode && <span className="font-mono">({itemWCode})</span>}
                              {it.warrantyDisabledReason && (
                                <span>• {it.warrantyDisabledReason}</span>
                              )}
                            </div>
                          ) : (
                            it.hasWarranty !== false &&
                            (itemWCode || it.hasWarranty) && (
                              <div className="mt-0.5 inline-flex flex-wrap items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-300 text-[9.5px] font-bold text-emerald-900">
                                <span>
                                  🛡️ Garantía{it.warrantyDuration ? ` (${it.warrantyDuration})` : ''}:
                                </span>
                                <span className="font-mono font-black">
                                  {itemWCode || 'Cubierto'}
                                </span>
                                {it.warrantyNotes && (
                                  <span className="text-emerald-700">• {it.warrantyNotes}</span>
                                )}
                              </div>
                            )
                          )}
                        </div>
                        <span className="font-bold text-slate-900 shrink-0">
                          L. {it.subtotal.toFixed(2)}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Financial Summary */}
                <div className="space-y-1 text-[11px]">
                  {(() => {
                    const itemsSaved = completedSale.items.reduce(
                      (sum, it) => sum + (Number(it.unitDiscount) || 0) * it.quantity,
                      0
                    );
                    return effectiveInvoiceTemplate.showItemDiscount && itemsSaved > 0 ? (
                      <div className="flex justify-between text-rose-600 font-semibold">
                        <span>Ahorro en artículos:</span>
                        <span>- L. {itemsSaved.toFixed(2)}</span>
                      </div>
                    ) : null;
                  })()}
                  <div className="flex justify-between">
                    <span>Subtotal:</span>
                    <span>L. {completedSale.subtotal.toFixed(2)}</span>
                  </div>
                  {completedSale.discount > 0 && (
                    <div className="flex justify-between text-rose-600">
                      <span>Descuento adicional:</span>
                      <span>- L. {completedSale.discount.toFixed(2)}</span>
                    </div>
                  )}
                  {completedSale.tax > 0 && (
                    <div className="flex justify-between">
                      <span>15% ISV:</span>
                      <span>L. {completedSale.tax.toFixed(2)}</span>
                    </div>
                  )}
                  {(Number(completedSale.shippingFee) || 0) > 0 && (
                    <div className="flex justify-between text-sky-800 font-semibold">
                      <span>
                        Envío / Flete
                        {completedSale.paymentMethod === 'credit'
                          ? completedSale.shippingApplyTo === 'cash'
                            ? ' (al contado)'
                            : ' (al crédito)'
                          : ''}
                        {completedSale.shippingNotes ? ` · ${completedSale.shippingNotes}` : ''}:
                      </span>
                      <span>L. {(Number(completedSale.shippingFee) || 0).toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-bold text-sm border-t border-dashed border-slate-300 pt-1.5 text-slate-900">
                    <span>
                      {completedSale.paymentMethod === 'credit'
                        ? 'VALOR TOTAL AL CRÉDITO:'
                        : 'TOTAL PAGADO:'}
                    </span>
                    <span className="text-emerald-800">L. {completedSale.total.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-[10px] text-slate-600 pt-1">
                    <span>Método de Pago:</span>
                    <span className="capitalize font-bold">
                      {completedSale.paymentMethod === 'cash'
                        ? 'Efectivo'
                        : completedSale.paymentMethod === 'card'
                        ? 'Tarjeta'
                        : completedSale.paymentMethod === 'credit'
                        ? 'Crédito / Fiado'
                        : 'Transferencia'}
                    </span>
                  </div>
                  {completedSale.paymentMethod === 'credit' && (
                    <div className="mt-1 p-2 rounded-lg bg-amber-50 border border-amber-200 space-y-0.5 text-[10.5px]">
                      <div className="flex justify-between">
                        <span className="text-amber-900 font-semibold">(B) Prima / Abono Inicial:</span>
                        <span className="font-bold text-emerald-800">
                          L. {(Number(completedSale.amountPaid) || 0).toFixed(2)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-amber-950 font-black">(E) Saldo a Financiar:</span>
                        <span className="font-black text-rose-700">
                          L.{' '}
                          {(
                            completedSale.balanceDue !== undefined
                              ? Number(completedSale.balanceDue)
                              : Math.max(
                                  0,
                                  Number(completedSale.total) - Number(completedSale.amountPaid || 0)
                                )
                          ).toFixed(2)}
                        </span>
                      </div>
                      {completedSale.creditContract && (
                        <div className="flex justify-between pt-0.5 border-t border-amber-200/70">
                          <span className="text-amber-900 font-semibold">Plan de Pago:</span>
                          <span className="font-bold text-slate-900">
                            {completedSale.creditContract.numberOfInstallments} cuotas de L.{' '}
                            {Number(completedSale.creditContract.installmentValue || 0).toFixed(2)}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                  {completedSale.paymentMethod === 'cash' && (
                    <>
                      <div className="flex justify-between text-[10px]">
                        <span>Efectivo Recibido:</span>
                        <span>L. {completedSale.amountPaid.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-[10px] font-bold text-emerald-800">
                        <span>Cambio / Vuelto:</span>
                        <span>L. {completedSale.change.toFixed(2)}</span>
                      </div>
                    </>
                  )}
                </div>

                {/* Product Warranty Certificate Box inside Printable Ticket */}
                {completedSale.warrantyInfo?.enabled && (
                  <div className="p-2.5 rounded-lg bg-emerald-50/90 border-2 border-emerald-600 text-[10px] text-slate-800 space-y-1">
                    <div className="font-black text-center uppercase text-emerald-950 flex items-center justify-center gap-1 border-b border-emerald-300 pb-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      <span>
                        CERTIFICADO DE GARANTÍA ({completedSale.warrantyInfo.durationLabel || '30 Días'})
                      </span>
                    </div>
                    {completedSale.warrantyInfo.serialOrModelNotes && (
                      <div className="font-bold text-slate-900">
                        Serie / Modelo: {completedSale.warrantyInfo.serialOrModelNotes}
                      </div>
                    )}
                    <p className="text-[9.5px] text-slate-700 leading-snug text-justify">
                      {completedSale.warrantyInfo.coverageTerms || getDefaultWarrantyTermsForStore()}
                    </p>
                  </div>
                )}

                {/* Warranty / Return Policy if configured and no custom warranty active */}
                {!completedSale.warrantyInfo?.enabled && effectiveInvoiceTemplate.warrantyPolicyText && (
                  <div className="text-center text-[9.5px] text-slate-600 pt-2 border-t border-dashed border-slate-300">
                    <p className="font-bold uppercase text-slate-800">
                      {effectiveInvoiceTemplate.warrantyTitle}:
                    </p>
                    <p>{effectiveInvoiceTemplate.warrantyPolicyText}</p>
                  </div>
                )}

                {/* Thank you message footer */}
                <div className="text-center text-[10px] text-slate-500 pt-2 border-t border-dashed border-slate-300">
                  {effectiveInvoiceTemplate.footerThankYouTitle && (
                    <p className="font-bold text-slate-800">
                      {effectiveInvoiceTemplate.footerThankYouTitle}
                    </p>
                  )}
                  <p>
                    {draftReceiptFooterText ||
                      storeSettings.receiptFooterText ||
                      'Conserve este ticket para cualquier cambio o reclamo.'}
                  </p>
                </div>
              </div>

              {/* Interactive Product Warranty Card (Toggle, Customize, Send via WhatsApp, Print & PDF for ANY Product) */}
              {canUseWarrantyModule && (
              <div className="bg-teal-50/90 border border-teal-300 rounded-xl p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={Boolean(completedSale.warrantyInfo?.enabled)}
                      onChange={(e) => {
                        const enabled = e.target.checked;
                        const nextWarranty: SaleWarrantyInfo = {
                          enabled,
                          durationLabel:
                            completedSale.warrantyInfo?.durationLabel || '30 Días',
                          serialOrModelNotes:
                            completedSale.warrantyInfo?.serialOrModelNotes || '',
                          coverageTerms:
                            completedSale.warrantyInfo?.coverageTerms ||
                            getDefaultWarrantyTermsForStore(),
                        };
                        const updatedSale: SaleRecord = {
                          ...completedSale,
                          warrantyInfo: nextWarranty,
                        };
                        setCompletedSale(updatedSale);
                        if (onUpdateSale) {
                          onUpdateSale(completedSale, updatedSale).catch(() => {});
                        }
                      }}
                      className="w-4 h-4 rounded text-teal-600 focus:ring-teal-500 cursor-pointer"
                    />
                    <span className="text-xs font-extrabold text-teal-950 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-teal-600 shrink-0" />
                      <span>Garantía del Producto en Ticket / Factura</span>
                    </span>
                  </label>

                  <select
                    value={completedSale.warrantyInfo?.durationLabel || '30 Días'}
                    onChange={(e) => {
                      const nextDuration = e.target.value;
                      const nextWarranty: SaleWarrantyInfo = {
                        enabled: true,
                        durationLabel: nextDuration,
                        serialOrModelNotes:
                          completedSale.warrantyInfo?.serialOrModelNotes || '',
                        coverageTerms:
                          completedSale.warrantyInfo?.coverageTerms ||
                          getDefaultWarrantyTermsForStore(),
                      };
                      const updatedSale: SaleRecord = {
                        ...completedSale,
                        warrantyInfo: nextWarranty,
                      };
                      setCompletedSale(updatedSale);
                      if (onUpdateSale) {
                        onUpdateSale(completedSale, updatedSale).catch(() => {});
                      }
                    }}
                    className="px-2 py-1 bg-white border border-teal-300 rounded-lg text-[11px] font-black text-teal-900 focus:outline-none focus:ring-1 focus:ring-teal-500 cursor-pointer"
                  >
                    <option value="15 Días">Plazo: 15 Días</option>
                    <option value="30 Días">Plazo: 30 Días</option>
                    <option value="2 Meses">Plazo: 2 Meses</option>
                    <option value="3 Meses">Plazo: 3 Meses</option>
                    <option value="6 Meses">Plazo: 6 Meses</option>
                    <option value="1 Año">Plazo: 1 Año</option>
                    <option value="Según Artículo">Según Artículo</option>
                  </select>
                </div>

                {completedSale.warrantyInfo?.enabled && (
                  <div className="space-y-2 pt-1.5 border-t border-teal-200/80">
                    {/* Per-Item Individual Warranty Code Assignment inside Invoice Modal */}
                    <div className="space-y-1.5 bg-white/90 p-2.5 rounded-xl border border-teal-200">
                      <div className="text-[10.5px] font-black uppercase text-teal-900 flex items-center justify-between">
                        <span>🛡️ Códigos de Garantía por Artículo Individual</span>
                        <span className="text-[10px] font-semibold text-teal-700">
                          Factura {completedSale.saleNumber}
                        </span>
                      </div>
                      <div className="space-y-2">
                        {completedSale.items.map((it, idx) => {
                          const currentWCode =
                            it.warrantyCodes && it.warrantyCodes.filter(Boolean).length > 0
                              ? it.warrantyCodes.filter(Boolean).join(', ')
                              : it.warrantyCode || '';
                          return (
                            <div
                              key={`${it.code}-${idx}`}
                              className="p-2 rounded-lg bg-teal-50/60 border border-teal-200/80 space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-bold text-slate-900 truncate">
                                  {it.quantity}x {it.name}{' '}
                                  <span className="font-mono text-[10px] text-slate-500">
                                    ({it.code})
                                  </span>
                                </span>
                                <select
                                  value={
                                    it.warrantyDuration ||
                                    completedSale.warrantyInfo?.durationLabel ||
                                    '30 Días'
                                  }
                                  onChange={(e) => {
                                    const nextDur = e.target.value;
                                    const nextItems = completedSale.items.map((item, i) =>
                                      i === idx
                                        ? {
                                            ...item,
                                            hasWarranty: true,
                                            warrantyDuration: nextDur,
                                          }
                                        : item
                                    );
                                    const updatedSale: SaleRecord = {
                                      ...completedSale,
                                      items: nextItems,
                                    };
                                    setCompletedSale(updatedSale);
                                    if (onUpdateSale) {
                                      onUpdateSale(completedSale, updatedSale).catch(() => {});
                                    }
                                  }}
                                  className="px-1.5 py-0.5 bg-white border border-teal-300 rounded text-[10px] font-black text-teal-900"
                                >
                                  <option value="15 Días">15 Días</option>
                                  <option value="30 Días">30 Días</option>
                                  <option value="2 Meses">2 Meses</option>
                                  <option value="3 Meses">3 Meses</option>
                                  <option value="6 Meses">6 Meses</option>
                                  <option value="1 Año">1 Año</option>
                                  <option value="2 Años">2 Años</option>
                                </select>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={currentWCode}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    const codesArr = val
                                      .split(',')
                                      .map((c) => c.trim())
                                      .filter(Boolean);
                                    const nextItems = completedSale.items.map((item, i) =>
                                      i === idx
                                        ? {
                                            ...item,
                                            hasWarranty: Boolean(val.trim()),
                                            warrantyCode: val,
                                            warrantyCodes: codesArr,
                                            warrantyDuration:
                                              item.warrantyDuration ||
                                              completedSale.warrantyInfo?.durationLabel ||
                                              '30 Días',
                                          }
                                        : item
                                    );
                                    const updatedSale: SaleRecord = {
                                      ...completedSale,
                                      items: nextItems,
                                    };
                                    setCompletedSale(updatedSale);
                                    queueReceiptSaleUpdate(completedSale, updatedSale);
                                  }}
                                  onBlur={() => {
                                    flushReceiptSaleUpdate();
                                  }}
                                  placeholder="Código de garantía de este artículo..."
                                  className="flex-1 px-2 py-1 bg-white border border-teal-300 rounded-md text-[11px] font-mono font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-teal-500"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    const generated = Array.from(
                                      { length: Math.max(1, it.quantity) },
                                      (_, uIdx) =>
                                        generateUniqueWarrantyCode(
                                          it.code,
                                          it.quantity > 1 ? uIdx : undefined
                                        )
                                    );
                                    const nextItems = completedSale.items.map((item, i) =>
                                      i === idx
                                        ? {
                                            ...item,
                                            hasWarranty: true,
                                            warrantyCodes: generated,
                                            warrantyCode: generated.join(', '),
                                            warrantyDuration:
                                              item.warrantyDuration ||
                                              completedSale.warrantyInfo?.durationLabel ||
                                              '30 Días',
                                          }
                                        : item
                                    );
                                    const updatedSale: SaleRecord = {
                                      ...completedSale,
                                      items: nextItems,
                                    };
                                    setCompletedSale(updatedSale);
                                    if (onUpdateSale) {
                                      onUpdateSale(completedSale, updatedSale).catch(() => {});
                                    }
                                  }}
                                  className="px-2 py-1 bg-teal-600 hover:bg-teal-700 text-white rounded-md text-[10px] font-extrabold cursor-pointer shrink-0"
                                  title="Generar código único de garantía para este artículo"
                                >
                                  ⚡ Generar
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <input
                      type="text"
                      placeholder="Serie / Modelo / IMEI general del producto (Opcional)"
                      value={completedSale.warrantyInfo?.serialOrModelNotes || ''}
                      onChange={(e) => {
                        const updatedSale: SaleRecord = {
                          ...completedSale,
                          warrantyInfo: {
                            enabled: true,
                            durationLabel:
                              completedSale.warrantyInfo?.durationLabel || '30 Días',
                            serialOrModelNotes: e.target.value,
                            coverageTerms:
                              completedSale.warrantyInfo?.coverageTerms ||
                              getDefaultWarrantyTermsForStore(),
                          },
                        };
                        setCompletedSale(updatedSale);
                        queueReceiptSaleUpdate(completedSale, updatedSale);
                      }}
                      onBlur={() => {
                        flushReceiptSaleUpdate();
                      }}
                      className="w-full px-2.5 py-1.5 bg-white border border-teal-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-teal-500"
                    />
                    <textarea
                      rows={2}
                      placeholder="Condiciones y cobertura de garantía..."
                      value={
                        completedSale.warrantyInfo?.coverageTerms ??
                        getDefaultWarrantyTermsForStore()
                      }
                      onChange={(e) => {
                        const updatedSale: SaleRecord = {
                          ...completedSale,
                          warrantyInfo: {
                            enabled: true,
                            durationLabel:
                              completedSale.warrantyInfo?.durationLabel || '30 Días',
                            serialOrModelNotes:
                              completedSale.warrantyInfo?.serialOrModelNotes || '',
                            coverageTerms: e.target.value,
                          },
                        };
                        setCompletedSale(updatedSale);
                        queueReceiptSaleUpdate(completedSale, updatedSale);
                      }}
                      onBlur={() => {
                        flushReceiptSaleUpdate();
                      }}
                      className="w-full px-2.5 py-1.5 bg-white border border-teal-200 rounded-lg text-[11px] text-slate-700 focus:outline-none focus:ring-1 focus:ring-teal-500 resize-none"
                    />
                  </div>
                )}

                <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => handleSendWarrantyWhatsApp(completedSale)}
                    className="py-1.5 px-2 bg-teal-600 hover:bg-teal-700 text-white font-bold text-[11px] rounded-lg flex items-center justify-center gap-1 cursor-pointer shadow-2xs"
                    title="Mandar Certificado de Garantía por WhatsApp"
                  >
                    <WhatsAppIcon className="w-3.5 h-3.5 fill-white shrink-0" />
                    <span className="truncate">Mandar Garantía</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePrintWarrantyCertificate(receiptPrinterFormat, completedSale)}
                    className="py-1.5 px-2 bg-slate-800 hover:bg-slate-900 text-white font-bold text-[11px] rounded-lg flex items-center justify-center gap-1 cursor-pointer shadow-2xs"
                    title="Imprimir Certificado de Garantía"
                  >
                    <Printer className="w-3.5 h-3.5 text-teal-300 shrink-0" />
                    <span className="truncate">Imprimir Garantía</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleDownloadWarrantyCertificatePdf(receiptPrinterFormat, completedSale)
                    }
                    className="py-1.5 px-2 bg-white hover:bg-teal-100 text-teal-900 border border-teal-300 font-bold text-[11px] rounded-lg flex items-center justify-center gap-1 cursor-pointer"
                    title="Descargar Factura con Certificado de Garantía en PDF"
                  >
                    <Download className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                    <span className="truncate">PDF Garantía</span>
                  </button>
                </div>
              </div>
              )}

              {/* WhatsApp Digital Ticket Card */}
              <div className="bg-emerald-50 border border-emerald-200/90 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
                    <WhatsAppIcon className="w-4 h-4 fill-emerald-600 shrink-0" />
                    <span>{canUseWarrantyModule ? 'Enviar Ticket y/o Garantía por WhatsApp' : 'Enviar Ticket por WhatsApp'}</span>
                  </span>
                  <span className="text-[10px] text-emerald-700 bg-emerald-100/90 px-2 py-0.5 rounded-full font-bold">
                    Directo
                  </span>
                </div>

                <div className="space-y-2">
                  <label className="block text-[11px] font-semibold text-emerald-900">
                    Número de teléfono / WhatsApp del cliente (opcional):
                  </label>
                  <div className="relative">
                    <input
                      type="tel"
                      placeholder="Ej. 9876-5432 o +504 9876-5432"
                      value={receiptWhatsAppPhone}
                      onChange={(e) => setReceiptWhatsAppPhone(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSendTicketWhatsApp();
                        }
                      }}
                      className="w-full pl-8 pr-3 py-2 bg-white border border-emerald-300 rounded-lg text-xs font-semibold text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <Phone className="w-3.5 h-3.5 text-emerald-600 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleSendTicketWhatsApp()}
                      className="flex-1 min-w-[130px] py-2 px-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg transition-all shadow-2xs flex items-center justify-center gap-1.5 cursor-pointer"
                      title="Abrir WhatsApp para enviar este ticket"
                    >
                      <WhatsAppIcon className="w-3.5 h-3.5 fill-white shrink-0" />
                      <span>Enviar Ticket</span>
                    </button>

                    {canUseWarrantyModule && (
                      <button
                        type="button"
                        onClick={() => handleSendWarrantyWhatsApp(completedSale)}
                        className="flex-1 min-w-[130px] py-2 px-2.5 bg-teal-700 hover:bg-teal-800 text-white font-bold text-xs rounded-lg transition-all shadow-2xs flex items-center justify-center gap-1.5 cursor-pointer"
                        title="Mandar Certificado de Garantía al WhatsApp del cliente"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 text-teal-200 shrink-0" />
                        <span>Mandar Garantía</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleCopyTicketText()}
                      className="py-2 px-2.5 bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1 shrink-0"
                      title="Copiar texto del ticket al portapapeles"
                    >
                      <Copy className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Copiar</span>
                    </button>
                  </div>
                </div>

                <p className="text-[10px] text-emerald-800/80 leading-tight">
                  💡 Si dejas el número en blanco, se abrirá tu WhatsApp para elegir cualquier contacto.
                </p>
              </div>
              {/* Direct Printer Connection + Format Selector inside Receipt Modal */}
              <PrinterConnectionManager
                storeSettings={storeSettings}
                selectedFormat={receiptPrinterFormat}
                onSelectFormat={(fmt) => {
                  setReceiptPrinterFormat(fmt);
                  setPreferredPrinterFormat(fmt);
                }}
                showToast={showToast}
                compact
              />

              {/* Compact Paper Format Selector inside Receipt Modal */}
              <div className="bg-slate-100 border border-slate-200 rounded-xl p-2 space-y-1.5">
                <span className="text-[11px] font-bold text-slate-600 px-1 block">
                  Formato de papel / PDF:
                </span>
                <div className="grid grid-cols-4 gap-1">
                  {PRINTER_FORMAT_OPTIONS.map((opt) => {
                    const active = receiptPrinterFormat === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setReceiptPrinterFormat(opt.id);
                          setPreferredPrinterFormat(opt.id);
                        }}
                        className={`py-1.5 px-2 rounded-lg text-[11px] font-bold text-center transition-all cursor-pointer truncate ${
                          active
                            ? 'bg-slate-900 text-white shadow-2xs'
                            : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {opt.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>
                  </div>
                )}

                {/* RIGHT / CREDIT CONTRACT COLUMN */}
                {completedSale.paymentMethod === 'credit' &&
                  canUseCreditContract &&
                  receiptModalTab !== 'ticket' && (
                  <div
                    className={
                      receiptModalTab === 'both' ? 'lg:col-span-7' : 'w-full'
                    }
                  >
                    <CreditContractViewAndEditor
                      sale={completedSale}
                      storeSettings={storeSettings}
                      controlMeta={posFinanceData?.creditAccountControls?.[completedSale.id]}
                      inventory={inventory}
                      compact={receiptModalTab === 'both'}
                      onSaveContract={async (updatedContract) => {
                        const newCreditTotal =
                          Number(updatedContract.creditTotalValue) > 0
                            ? Number(updatedContract.creditTotalValue)
                            : completedSale.total;
                        const newDownPayment =
                          updatedContract.downPaymentValue !== undefined
                            ? Math.max(0, Number(updatedContract.downPaymentValue))
                            : completedSale.amountPaid;
                        const newFinancedBalance =
                          updatedContract.financedBalance !== undefined
                            ? Math.max(0, Number(updatedContract.financedBalance))
                            : Math.max(0, Number((newCreditTotal - newDownPayment).toFixed(2)));

                        const ratio =
                          completedSale.subtotal > 0 ? newCreditTotal / completedSale.subtotal : 1;
                        const updatedItems = completedSale.items.map((it) => {
                          const newPrice = Number((it.price * ratio).toFixed(2));
                          return {
                            ...it,
                            creditPrice: newPrice,
                            price: newPrice,
                            subtotal: Number((newPrice * it.quantity).toFixed(2)),
                          };
                        });

                        const updatedSale: SaleRecord = {
                          ...completedSale,
                          items: updatedItems,
                          subtotal: newCreditTotal,
                          total: newCreditTotal,
                          amountPaid: newDownPayment,
                          balanceDue: newFinancedBalance,
                          customerName: updatedContract.customerName || completedSale.customerName,
                          customerRtn: updatedContract.customerIdentity || completedSale.customerRtn,
                          customerPhone: updatedContract.customerPhone || completedSale.customerPhone,
                          customerAddress: updatedContract.customerAddress || completedSale.customerAddress,
                          creditDueDate: updatedContract.firstPaymentDate || completedSale.creditDueDate,
                          creditContract: updatedContract,
                        };
                        setCompletedSale(updatedSale);
                        if (onUpdateSale) {
                          await onUpdateSale(completedSale, updatedSale).catch(() => {});
                        }
                        if (onSavePOSFinanceData && posFinanceData) {
                          const nextControls = { ...(posFinanceData.creditAccountControls || {}) };
                          nextControls[completedSale.id] = {
                            ...(nextControls[completedSale.id] || {}),
                            saleId: completedSale.id,
                            installmentAmount: updatedContract.installmentValue,
                            numberOfInstallments: updatedContract.numberOfInstallments,
                            nextPaymentDate: updatedContract.firstPaymentDate,
                            creditContract: updatedContract,
                          };
                          await onSavePOSFinanceData({
                            ...posFinanceData,
                            creditAccountControls: nextControls,
                            updatedAt: Date.now(),
                          });
                        }
                      }}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Modal Actions — Ergonomic 2x2 grid on Android mobile, row on desktop */}
            <div className="p-2.5 sm:p-3 bg-slate-50 border-t border-slate-200 grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={() => handleSendTicketWhatsApp()}
                className="sm:flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition-all"
                title="Enviar comprobante de venta por WhatsApp"
              >
                <WhatsAppIcon className="w-4 h-4 fill-white shrink-0" />
                <span className="truncate">WhatsApp</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  await flushReceiptSaleUpdate();
                  handleDownloadSalePdf(receiptPrinterFormat);
                }}
                className="py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-95 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs shrink-0"
                title="Descargar factura o ticket como archivo .PDF directo"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Guardar PDF</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  await flushReceiptSaleUpdate();
                  handlePrintReceipt(receiptPrinterFormat);
                }}
                className="py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-95 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs shrink-0"
                title="Imprimir en la impresora seleccionada"
              >
                <Printer className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="truncate">
                  Imprimir ({PRINTER_FORMAT_OPTIONS.find((o) => o.id === receiptPrinterFormat)?.shortLabel})
                </span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  await flushReceiptSaleUpdate();
                  setShowReceiptModal(false);
                }}
                className="py-2.5 px-3 rounded-xl bg-slate-200 hover:bg-slate-300 active:scale-95 text-slate-800 font-bold text-xs flex items-center justify-center cursor-pointer shrink-0"
              >
                Listo / Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MULTI-PRINTER & PDF MODAL FOR SALES REPORT ==================== */}
      <PrintFormatModal
        isOpen={showSalesReportPrintModal}
        onClose={() => setShowSalesReportPrintModal(false)}
        title="Reporte Ejecutivo de Ventas y Ganancias"
        subtitle={`${filteredSalesHistory.length} transacciones filtradas`}
        storeSettings={storeSettings}
        defaultFormat="letter"
        buildHtml={(fmt) =>
          buildSalesReportHtml(
            filteredSalesHistory,
            {
              periodLabel: activePeriodLabel,
              count: salesMetrics.count,
              itemsSold: salesMetrics.itemsSold,
              revenue: salesMetrics.revenue,
              totalCost: salesMetrics.totalCost,
              profit: salesMetrics.profit,
              marginPct: salesMetrics.marginPct,
            },
            storeSettings,
            fmt
          )
        }
        onDownloadPdf={() =>
          downloadSalesReportPdf(
            filteredSalesHistory,
            {
              periodLabel: activePeriodLabel,
              count: salesMetrics.count,
              itemsSold: salesMetrics.itemsSold,
              revenue: salesMetrics.revenue,
              totalCost: salesMetrics.totalCost,
              profit: salesMetrics.profit,
              marginPct: salesMetrics.marginPct,
            },
            storeSettings
          )
        }
        showToast={showToast}
      />

      {/* ==================== EDIT SALE MODAL ==================== */}
      <EditSaleModal
        isOpen={Boolean(saleToEdit)}
        sale={saleToEdit}
        inventory={inventory}
        storeSettings={storeSettings}
        isAdmin={isAdminUser}
        canCancelSales={canCancelSales}
        userName={userSession?.userName || 'Administrador'}
        onClose={() => setSaleToEdit(null)}
        onSaveEditedSale={async (orig, updated) => {
          if (onUpdateSale) {
            await onUpdateSale(orig, updated);
            showToast(`Factura ${updated.saleNumber} actualizada correctamente.`, 'success');
          }
        }}
        showToast={showToast}
      />

      {/* ==================== ADMIN AUTH MODAL FOR CANCELLING SALE ==================== */}
      <AdminCancelAuthModal
        isOpen={Boolean(salePendingAdminAuth)}
        sale={salePendingAdminAuth}
        storeSettings={storeSettings}
        onClose={() => setSalePendingAdminAuth(null)}
        onAuthorizedCancel={(authorizedSale) => {
          setSaleToCancel(authorizedSale);
        }}
        showToast={showToast}
      />

      {/* ==================== CONFIRM CANCEL SALE DIALOG ==================== */}
      <ConfirmDialog
        isOpen={Boolean(saleToCancel)}
        title="¿Anular Venta y Restaurar Stock?"
        message={`¿Estás seguro de anular la venta ${saleToCancel?.saleNumber}? Se repondrán las unidades vendidas (${saleToCancel?.totalItems} productos) automáticamente al inventario.`}
        confirmLabel={isCancelling ? 'Anulando...' : 'Sí, Anular Venta'}
        cancelLabel="No, Conservar"
        isDestructive={true}
        onConfirm={handleConfirmCancelSale}
        onCancel={() => setSaleToCancel(null)}
      />

      {/* ==================== MODAL DESACTIVAR GARANTÍA ==================== */}
      {warrantyToDeactivate && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 z-[145] animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                  <Ban className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-amber-950">
                    Desactivar Garantía
                  </h3>
                  <p className="text-[11px] font-semibold text-amber-800">
                    Factura {warrantyToDeactivate.sale.saleNumber} • Cód: {warrantyToDeactivate.warrantyCode}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setWarrantyToDeactivate(null)}
                className="p-1.5 rounded-lg text-amber-700 hover:bg-amber-100 cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5">
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                Se desactivará la garantía de{' '}
                <strong className="text-slate-900">{warrantyToDeactivate.itemName}</strong>{' '}
                conservando su código e historial en caso de que necesites reactivarla más adelante.
              </p>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase text-slate-600 block">
                  Motivo de desactivación (Opcional)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'Daño físico / Mal uso',
                    'Daño por humedad o voltaje',
                    'Intervención externa',
                    'Reemplazo ya entregado',
                    'Anulada por tienda',
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setWarrantyDeactivateReason(preset)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                        warrantyDeactivateReason === preset
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-slate-50 hover:bg-amber-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={warrantyDeactivateReason}
                  onChange={(e) => setWarrantyDeactivateReason(e.target.value)}
                  placeholder="Escribe un motivo personalizado si lo deseas..."
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isUpdatingWarrantyStatus}
                onClick={() => setWarrantyToDeactivate(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isUpdatingWarrantyStatus}
                onClick={async () => {
                  const target = warrantyToDeactivate;
                  setWarrantyToDeactivate(null);
                  await handleToggleItemWarrantyDisabled(
                    target.sale,
                    target.itemIdx,
                    true,
                    warrantyDeactivateReason
                  );
                }}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-50"
              >
                <Ban className="w-3.5 h-3.5" />
                <span>Sí, Desactivar Garantía</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== CONFIRM DELETE WARRANTY DIALOG ==================== */}
      <ConfirmDialog
        isOpen={Boolean(warrantyToDelete)}
        title="¿Eliminar Garantía del Artículo?"
        message={`¿Seguro que deseas eliminar permanentemente la garantía de "${warrantyToDelete?.itemName}" (${warrantyToDelete?.warrantyCode}) en la factura ${warrantyToDelete?.sale.saleNumber}? Se borrarán su código y plazo, pero la factura de venta se conservará intacta.`}
        confirmLabel={isUpdatingWarrantyStatus ? 'Eliminando...' : 'Sí, Eliminar Garantía'}
        cancelLabel="Conservar"
        isDestructive={true}
        onConfirm={async () => {
          if (warrantyToDelete) {
            const target = warrantyToDelete;
            setWarrantyToDelete(null);
            await handleDeleteItemWarranty(target.sale, target.itemIdx);
          }
        }}
        onCancel={() => setWarrantyToDelete(null)}
      />

      {/* ==================== MODAL EDITOR DE PLANTILLA DE FACTURAS Y TICKETS ==================== */}
      {showInvoiceTemplateModal && (
        <div className="fixed inset-0 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 z-[140] animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[92dvh] overflow-y-auto scroll-container">
            <InvoiceTemplateEditor
              storeName={storeSettings.storeName || 'Tienda Gosén'}
              tagline={storeSettings.tagline}
              logoUrl={storeSettings.logoUrl}
              phone={storeSettings.phone}
              address={storeSettings.address}
              storeRtn={storeSettings.storeRtn}
              receiptFooterText={draftReceiptFooterText}
              onChangeReceiptFooterText={handleUpdateDraftFooter}
              invoiceTemplate={draftInvoiceTemplate}
              onChangeInvoiceTemplate={handleUpdateDraftTemplate}
              bankAccountsCount={
                (storeSettings.bankAccounts || []).filter((b) => b.isActive !== false).length
              }
              onQuickSave={async (nextTemplate, nextFooter) => {
                handleUpdateDraftTemplate(nextTemplate);
                handleUpdateDraftFooter(nextFooter);
                const nextSettings: StoreSettings = {
                  ...storeSettings,
                  invoiceTemplate: nextTemplate,
                  receiptFooterText: nextFooter.trim(),
                  updatedAt: Date.now(),
                };
                if (onSaveStoreSettings) {
                  await onSaveStoreSettings(nextSettings);
                } else {
                  await saveStoreSettingsToFirestore(nextSettings);
                }
              }}
              showToast={showToast}
              isModal
              onCloseModal={() => {
                setShowInvoiceTemplateModal(false);
                const nextSettings: StoreSettings = {
                  ...storeSettings,
                  invoiceTemplate: draftInvoiceTemplate,
                  receiptFooterText: draftReceiptFooterText.trim(),
                  updatedAt: Date.now(),
                };
                if (onSaveStoreSettings) {
                  onSaveStoreSettings(nextSettings).catch(() => {});
                } else {
                  saveStoreSettingsToFirestore(nextSettings).catch(() => {});
                }
              }}
            />
          </div>
        </div>
      )}

      {/* ==================== MODAL GUARDAR COTIZACIÓN / FACTURA EN ESPERA ==================== */}
      {showSaveQuotationModal && (
        <SaveQuotationModal
          isOpen={showSaveQuotationModal}
          onClose={() => setShowSaveQuotationModal(false)}
          defaultCustomerName={customerName}
          defaultCustomerPhone={customerPhone}
          defaultCustomerRtn={customerRtn}
          defaultCustomerAddress={customerAddressPos}
          defaultNotes={saleNotes}
          itemsCount={totalCartItemsCount}
          paymentMode={
            paymentMethod === 'credit'
              ? 'credit'
              : paymentMethod === 'card'
              ? 'card'
              : paymentMethod === 'transfer'
              ? 'transfer'
              : 'cash'
          }
          cashTotal={cartTotal}
          creditTotal={effectiveCreditTotal}
          creditDownPayment={Math.min(
            effectiveCreditTotal,
            Math.max(0, parseFloat(creditInitialDeposit) || 0)
          )}
          creditInstallments={Math.max(1, parseInt(creditInstallmentsCount, 10) || 6)}
          creditInstallmentAmount={(() => {
            const parsedQ = parseFloat(creditCustomQuota);
            if (parsedQ > 0) return parsedQ;
            const fin = Math.max(
              0,
              effectiveCreditTotal -
                Math.min(
                  effectiveCreditTotal,
                  Math.max(0, parseFloat(creditInitialDeposit) || 0)
                )
            );
            const cnt = Math.max(1, parseInt(creditInstallmentsCount, 10) || 6);
            return fin / cnt;
          })()}
          creditFrequency={creditPaymentFrequencyPos}
          resumedQuotationNumber={activeResumedQuotationNumber}
          isSaving={isSavingQuotation}
          onSaveQuotation={handleSaveCurrentCartAsQuotation}
        />
      )}
    </div>
  );
};
